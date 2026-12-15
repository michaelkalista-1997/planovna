import {subjectFlags} from './subject-flags.js';
import {topicStatusForPlan} from './topic-status.js';
import {validateRecord} from './plans.js';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {isAdmin} from './server.js';
import {parseTeachingCsv,matchTeachingPlans} from './teaching-csv.js';

export class RegistryError extends Error {constructor(message,status=422){super(message);this.status=status;}}
const fail=(message,status=422)=>{throw new RegistryError(message,status);};
const conflict=()=>fail('Evidence se mezitím změnila. Obnovte přehled a změnu zopakujte.',409);
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,24);
const key=s=>typeof s==='string'&&/^[a-z0-9_-]{1,100}$/.test(s);
const validPlan=s=>typeof s==='string'&&/^(it|kb|gym)_([0-8]|u[0-9a-f-]{36})$/.test(s);
const fresh=p=>p+'_'+randomBytes(12).toString('hex');
const stamp=()=>new Date().toISOString();
function closed(v,fields){if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!fields.includes(k)))fail('Požadavek obsahuje neplatná pole.');}
function text(v,max,required=false){if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)||required&&!v.trim())fail('Zkontrolujte vyplněné údaje.');return v.trim();}
function rev(v){if(!Number.isSafeInteger(v)||v<0)fail('Chybí platná revize záznamu.');return v;}
function emailAddress(v){const e=text(v,254).toLowerCase();if(e&&!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@ssps\.cz$/i.test(e))fail('Použijte e-mail s přesnou doménou @ssps.cz.');return e;}
function schoolYear(v){text(v,9);if(v&&(!/^\d{4}\/\d{4}$/.test(v)||Number(v.slice(5))!==Number(v.slice(0,4))+1))fail('Školní rok zadejte například 2026/2027.');return v;}
async function admin(db,user,tx){const r=db.doc('teachers/'+user.uid);if(!isAdmin((await(tx?tx.get(r):r.get())).data()))fail('Vyžadována aktivní role správce.',403);}
function teacherView(doc){const d=doc.data();return{id:doc.id,name:d.name,email:d.email||'',authUid:d.authUid||null,revision:d.revision,active:d.active!==false,invitationStatus:d.invitationStatus||null,invitedAt:d.invitedAt||null,invitationAttemptAt:d.invitationAttemptAt||null};}
function subjectView(doc){const d=doc.data();return{id:doc.id,name:d.name,program:d.program,grade:d.grade,year:d.year||'',code:d.code||'',classes:d.classes||[],candidateTeacherIds:d.candidateTeacherIds||[],flags:subjectFlags(d),teachingTeacherIds:Array.isArray(d.teachingTeacherIds)?d.teachingTeacherIds:null,responsibleTeacherId:d.responsibleTeacherId||null,planKey:d.planKey||null,revision:d.revision};}
function fromPlan(r,teachers=[]){const p=r.plan,k=r.program+'_'+p.id,t=r.ownerUids?.length===1?teachers.find(t=>t.authUid===r.ownerUids[0]):null;return{id:'plan_'+k,name:p.name,program:r.program,grade:p.grade,year:p.year||'',code:p.code||'',classes:[],candidateTeacherIds:[],teachingTeacherIds:null,responsibleTeacherId:t?.id||null,planKey:k,revision:0};}
function audit(db,tx,user,action,values){tx.create(db.collection('registry_history').doc(),{action,actorUid:user.uid,at:stamp(),...values});}

export async function listRegistry(db,catalog){
 const [td,sd,pd]=catalog?[await db.collection('teacher_directory').get(),null,null]:await Promise.all([db.collection('teacher_directory').get(),db.collection('subject_catalog').get(),db.collection('plans').get()]);
 const teachers=td.docs.map(teacherView),subjects=catalog?[...catalog.subjects].map(([id,data])=>subjectView({id,data:()=>data})):sd.docs.map(subjectView),linked=new Set(subjects.map(s=>s.planKey).filter(Boolean)),records=catalog?catalog.records:pd.docs.map(d=>d.data());
 for(const r of records)if(!linked.has(r.program+'_'+r.plan.id)&&!subjects.some(s=>s.id==='plan_'+r.program+'_'+r.plan.id))subjects.push(fromPlan(r,teachers));
 return{teachers:teachers.sort((a,b)=>a.name.localeCompare(b.name,'cs')),subjects:subjects.sort((a,b)=>a.program.localeCompare(b.program)||a.grade-b.grade||a.name.localeCompare(b.name,'cs')),
 plans:records.map(r=>({key:r.program+'_'+r.plan.id,program:r.program,id:r.plan.id,name:r.plan.name,grade:r.plan.grade,year:r.plan.year||'',ownerUids:r.ownerUids||[],topicStatus:topicStatusForPlan(r.plan)}))};
}
async function accountByEmail(auth,email){
 if(!email)return null;
 try{const a=await auth.getUserByEmail(email);if(a.disabled)fail('Účet je ve Firebase zablokovaný. Nejprve prověřte jeho stav.',409);if(a.providerData?.length&&!a.providerData.some(p=>p.providerId==='password'))fail('Účet musí používat přihlášení e-mailem a heslem.');return a;}
 catch(e){if(e.code==='auth/user-not-found')return null;throw e;}
}
async function assignedPlans(db,tx,teacherId){
 const docs=await tx.get(db.collection('subject_catalog').where('responsibleTeacherId','==',teacherId));
 if(docs.docs.length>200)fail('Příliš mnoho přiřazení pro jednu operaci. Kontaktujte správce nasazení.',409);
 const result=[];
 for(const doc of docs.docs){const s={id:doc.id,...doc.data()};if(s.planKey){const ref=db.doc('plans/'+s.planKey);result.push({s,ref,doc:await tx.get(ref)});}}
 return result;
}
function writeBindings(db,tx,teacherId,uid,plans){
 for(const {s,ref,doc} of plans){if(!doc.exists||doc.data().subjectId!==s.id)conflict();tx.update(ref,{ownerUids:uid?[uid]:[],responsibleTeacherId:teacherId});}
 if(uid)tx.set(db.doc('teachers/'+uid),{active:true,directoryId:teacherId},{merge:true});
}
export async function saveTeacher(db,auth,user,args){
 closed(args,['id','name','email','revision']);
 const name=text(args.name,160,true),email=emailAddress(args.email),expected=rev(args.revision),teacherId=args.id??fresh('t');
 if(!key(teacherId))fail('Neplatný identifikátor učitele.');
 await admin(db,user);const account=await accountByEmail(auth,email),ref=db.doc('teacher_directory/'+teacherId);
 await db.runTransaction(async tx=>{
  await admin(db,user,tx);const before=(await tx.get(ref)).data();if((before?.revision??0)!==expected)conflict();
  if(before?.authUid&&before.email!==email)fail('E-mail připojeného účtu nelze přepsat. Změňte odpovědnou osobu u předmětů.',409);
  if(before?.invitationStatus==='sending'&&Date.now()-Date.parse(before.invitationAttemptAt)<600000)fail('Pozvánka se právě odesílá. Vyčkejte na dokončení.',409);
  const uid=before?.authUid||account?.uid||null;
  if(before?.authUid&&account?.uid!==before.authUid)fail('Připojený účet změnil e-mail nebo již neexistuje. Prověřte jej ve Firebase.',409);
  const er=email?db.doc('teacher_email_keys/'+hash(email)):null,eo=er?(await tx.get(er)).data():null;
  if(eo?.teacherId&&eo.teacherId!==teacherId)fail('Tento e-mail už patří jinému učiteli v evidenci.',409);
  const ur=uid?db.doc('teacher_uid_links/'+hash(uid)):null,uo=ur?(await tx.get(ur)).data():null;
  if(uo?.teacherId&&uo.teacherId!==teacherId)fail('Tento účet už je připojený k jinému učiteli.',409);
  const plans=await assignedPlans(db,tx,teacherId);
  tx.set(ref,{...(before||{}),name,email,authUid:uid,active:before?.active!==false,revision:expected+1,updatedAt:stamp()});
  if(before?.email&&before.email!==email)tx.set(db.doc('teacher_email_keys/'+hash(before.email)),{teacherId:null});
  if(er)tx.set(er,{teacherId});if(ur)tx.set(ur,{teacherId});writeBindings(db,tx,teacherId,uid,plans);audit(db,tx,user,'saveTeacher',{teacherId});
 });
 return{teacher:teacherView(await ref.get())};
}
export async function saveSubject(db,user,args){
 closed(args,['id','revision','name','program','grade','year','code','classes','responsibleTeacherId','planKey','flags']);
 const subjectId=args.id??fresh('s'),expected=rev(args.revision);
 if(!key(subjectId)||!['it','kb','gym'].includes(args.program)||!Number.isInteger(args.grade)||args.grade<1||args.grade>4)fail('Zkontrolujte obor a ročník předmětu.');
 const name=text(args.name,160,true),code=text(args.code,40),year=schoolYear(args.year);
 if(!Array.isArray(args.classes)||args.classes.length>50)fail('Neplatný seznam tříd.');const classes=[...new Set(args.classes.map(c=>text(c,32,true)))];
 if(args.responsibleTeacherId!==null&&!key(args.responsibleTeacherId)||args.planKey!==null&&!validPlan(args.planKey))fail('Vyberte jednoho učitele a platnou kartu předmětu.');
 const ref=db.doc('subject_catalog/'+subjectId);
 await db.runTransaction(async tx=>{
  await admin(db,user,tx);let before=(await tx.get(ref)).data();
  if(!before&&subjectId.startsWith('plan_')){const k=subjectId.slice(5);if(!validPlan(k))fail('Neplatná karta předmětu.');const record=(await tx.get(db.doc('plans/'+k))).data();if(!record)conflict();before=fromPlan(record);}
  if((before?.revision??0)!==expected)conflict();
  const teacher=args.responsibleTeacherId?(await tx.get(db.doc('teacher_directory/'+args.responsibleTeacherId))).data():null;
  if(args.responsibleTeacherId&&(!teacher||teacher.active===false))fail('Vybraný učitel není v aktivní evidenci.');
  const old=before?.planKey||null,next=args.planKey,keys=[...new Set([old,next].filter(Boolean))],links=new Map(),plans=new Map();
  for(const k of keys){links.set(k,(await tx.get(db.doc('subject_plan_links/'+k))).data());plans.set(k,await tx.get(db.doc('plans/'+k)));}
  if(next){const p=plans.get(next).data();if(!p)fail('Vybraná karta již neexistuje.',409);
   if(p.program!==args.program||p.plan.grade!==args.grade||year&&p.plan.year&&p.plan.year!==year)fail('Karta musí odpovídat oboru, ročníku a školnímu roku předmětu.');
   if(links.get(next)?.subjectId&&links.get(next).subjectId!==subjectId||p.subjectId&&p.subjectId!==subjectId)fail('Tato karta už patří jinému předmětu v evidenci.',409);}
  if(old&&old!==next&&plans.get(old).data()?.subjectId&&plans.get(old).data().subjectId!==subjectId)conflict();
  const flags=args.flags===undefined?subjectFlags(before||{name}):checkedFlags(args.flags);
  tx.set(ref,{name,flags,code,program:args.program,grade:args.grade,year,classes,candidateTeacherIds:before?.candidateTeacherIds||[],...(Array.isArray(before?.teachingTeacherIds)?{teachingTeacherIds:before.teachingTeacherIds,teachingSource:before.teachingSource||'csv'}:{}),responsibleTeacherId:args.responsibleTeacherId,planKey:next,revision:expected+1,updatedAt:stamp()});
  if(old&&old!==next){if(plans.get(old).exists)tx.update(db.doc('plans/'+old),{ownerUids:[],subjectId:null,responsibleTeacherId:null});tx.set(db.doc('subject_plan_links/'+old),{subjectId:null});}
  if(next){tx.set(db.doc('subject_plan_links/'+next),{subjectId});tx.update(db.doc('plans/'+next),{subjectId,responsibleTeacherId:args.responsibleTeacherId,ownerUids:teacher?.authUid?[teacher.authUid]:[]});}
  audit(db,tx,user,'saveSubject',{subjectId,previousTeacherId:before?.responsibleTeacherId||null,responsibleTeacherId:args.responsibleTeacherId});
 });
 return{subject:subjectView(await ref.get())};
}

export async function inviteTeacher(db,auth,user,args,sendInvite,{now=Date.now}={}){
 closed(args,['id','revision']);if(!key(args.id))fail('Neplatný učitel.');
 const expected=rev(args.revision),ref=db.doc('teacher_directory/'+args.id),attempt=randomUUID(),time=now();let email,name;
 await db.runTransaction(async tx=>{
  await admin(db,user,tx);const t=(await tx.get(ref)).data();if(!t||(t.revision??0)!==expected)conflict();
  email=emailAddress(t.email||'');name=t.name;if(!email)fail('Nejprve k učiteli uložte školní e-mail.');if(t.active===false)fail('Učitel není aktivní.',409);
  const elapsed=time-Date.parse(t.invitationAttemptAt||'');if(Number.isFinite(elapsed)&&elapsed<60000||t.invitationStatus==='sending'&&elapsed<600000)fail('Pozvánka už byla odeslána nebo se právě odesílá. Zkuste to později.',429);
  const lr=db.doc('registry_limits/invites'),limit=(await tx.get(lr)).data(),bucket=Math.floor(time/3600000),count=limit?.bucket===bucket?limit.count:0;
  if(count>=30)fail('Byl dosažen hodinový limit 30 pozvánek. Zkuste to později.',429);
  tx.set(lr,{bucket,count:count+1});tx.update(ref,{invitationStatus:'sending',invitationAttemptAt:new Date(time).toISOString(),invitationAttemptId:attempt,revision:expected+1});audit(db,tx,user,'inviteRequested',{teacherId:args.id});
 });
 try{
  let a=await accountByEmail(auth,email);
  if(!a){try{a=await auth.createUser({email,displayName:name,emailVerified:false,password:randomBytes(32).toString('base64url')});}catch(e){if(e.code!=='auth/email-already-exists')throw e;a=await accountByEmail(auth,email);}}
  if(!a)fail('Účet se nepodařilo připojit.',503);
  await db.runTransaction(async tx=>{
   await admin(db,user,tx);const t=(await tx.get(ref)).data();if(t?.invitationAttemptId!==attempt||t.email!==email||t.authUid&&t.authUid!==a.uid)conflict();
   const ur=db.doc('teacher_uid_links/'+hash(a.uid)),uo=(await tx.get(ur)).data(),er=db.doc('teacher_email_keys/'+hash(email)),eo=(await tx.get(er)).data();
   if(uo?.teacherId&&uo.teacherId!==args.id||eo?.teacherId&&eo.teacherId!==args.id)fail('Účet je již propojený s jiným učitelem.',409);
   const plans=await assignedPlans(db,tx,args.id);tx.set(ur,{teacherId:args.id});tx.set(er,{teacherId:args.id});tx.update(ref,{authUid:a.uid});writeBindings(db,tx,args.id,a.uid,plans);
  });
  await admin(db,user);await sendInvite(email);
  await db.runTransaction(async tx=>{await admin(db,user,tx);const t=(await tx.get(ref)).data();if(t?.invitationAttemptId!==attempt)conflict();tx.update(ref,{invitationStatus:'sent',invitedAt:stamp(),revision:t.revision+1});audit(db,tx,user,'inviteSent',{teacherId:args.id});});
  return{teacher:teacherView(await ref.get()),message:'Firebase přijal e-mail pro nastavení hesla k odeslání. Učitel se poté přihlásí do Plánovny a případně ověří školní adresu.'};
 }catch(error){
  await db.runTransaction(async tx=>{await admin(db,user,tx);const t=(await tx.get(ref)).data();if(t?.invitationAttemptId===attempt)tx.update(ref,{invitationStatus:'failed',revision:t.revision+1});}).catch(()=>{});
  if(error instanceof RegistryError)throw error;
  throw new RegistryError('Pozvánku se nepodařilo odeslat. Uložený účet a přiřazení zůstaly zachované. Obnovte přehled a zkuste pozvánku znovu.',503);
 }
}

async function importPreview(db,user,args){
 closed(args,['csv','year']);await admin(db,user);let parsed;
 try{parsed=parseTeachingCsv(args.csv,{year:args.year});}catch(e){throw new RegistryError(e.message||'CSV nelze načíst.');}
 const records=(await db.collection('plans').get()).docs.map(d=>d.data()).filter(r=>!r.plan.year||r.plan.year===args.year);return{parsed,matches:matchTeachingPlans(parsed.subjects,records)};
}
export async function previewTeachingImport(db,user,args){
 const {parsed,matches}=await importPreview(db,user,args),names=new Map(parsed.teachers.map(t=>[t.key,t.name]));
 return{teacherCount:parsed.teachers.length,subjectCount:parsed.subjects.length,matchedPlans:matches.size,
  ambiguous:parsed.subjects.filter(s=>!s.responsibleTeacherKey&&s.candidateTeacherKeys.length>1).map(s=>({name:s.name,program:s.program,grade:s.grade,candidates:s.candidateTeacherKeys.map(k=>names.get(k))})),
  unlinked:parsed.subjects.filter(s=>!matches.has(s.key)).map(s=>({name:s.name,grade:s.grade,program:s.program})),warnings:parsed.warnings};
}
export async function importTeachingCsv(db,user,args){
 const {parsed,matches}=await importPreview(db,user,args);if(parsed.subjects.length>300||parsed.teachers.length>200)fail('Import je příliš rozsáhlý. Rozdělte CSV na menší části.');
 let addedTeachers=0,addedSubjects=0,preserved=0;
 await db.runTransaction(async tx=>{
  await admin(db,user,tx);const teachers=new Map(),subjects=new Map(),plans=new Map(),links=new Map();
  for(const t of parsed.teachers)teachers.set(t.key,(await tx.get(db.doc('teacher_directory/'+t.key))).data());
  for(const s of parsed.subjects){const p=matches.get(s.key),sid=p?'plan_'+p:s.key;subjects.set(s.key,{sid,before:(await tx.get(db.doc('subject_catalog/'+sid))).data()});if(p){plans.set(p,await tx.get(db.doc('plans/'+p)));links.set(p,(await tx.get(db.doc('subject_plan_links/'+p))).data());}}
  const writes=parsed.teachers.filter(t=>!teachers.get(t.key)).length+parsed.subjects.reduce((n,s)=>n+(subjects.get(s.key).before?(Array.isArray(subjects.get(s.key).before.teachingTeacherIds)?0:1):1+(matches.has(s.key)?2:0)),0)+1;
  if(writes>450)fail('Import vyžaduje příliš mnoho zápisů. Rozdělte CSV na menší části.');
  // Reset counters because Firestore can retry the transaction callback.
  addedTeachers=0;addedSubjects=0;preserved=0;
  for(const t of parsed.teachers)if(!teachers.get(t.key)){tx.create(db.doc('teacher_directory/'+t.key),{name:t.name,email:'',authUid:null,active:true,revision:1,source:'csv',updatedAt:stamp()});addedTeachers++;}
  for(const s of parsed.subjects){const {sid,before}=subjects.get(s.key),p=matches.get(s.key)||null;if(before){if(!Array.isArray(before.teachingTeacherIds))tx.update(db.doc('subject_catalog/'+sid),{teachingTeacherIds:s.teachingTeacherKeys,teachingSource:'csv',revision:before.revision+1,updatedAt:stamp()});preserved++;continue;}
   if(p&&(!plans.get(p)?.exists||links.get(p)?.subjectId&&links.get(p).subjectId!==sid))conflict();
   const owned=p&&plans.get(p).data().ownerUids?.length>0,responsible=owned?null:s.responsibleTeacherKey||null,t=teachers.get(responsible);
   tx.create(db.doc('subject_catalog/'+sid),{name:s.name,code:s.code,program:s.program,grade:s.grade,year:s.year,classes:s.classes,flags:subjectFlags(s),candidateTeacherIds:s.candidateTeacherKeys,teachingTeacherIds:s.teachingTeacherKeys,teachingSource:'csv',responsibleTeacherId:responsible,planKey:p,revision:1,source:'csv',updatedAt:stamp()});
   if(p){tx.set(db.doc('subject_plan_links/'+p),{subjectId:sid});tx.update(db.doc('plans/'+p),{subjectId:sid,responsibleTeacherId:responsible,...(!owned?{ownerUids:t?.authUid?[t.authUid]:[]}: {})});}addedSubjects++;
  }
  audit(db,tx,user,'importCsv',{addedTeachers,addedSubjects,preserved});
 });
 return{addedTeachers,addedSubjects,preserved,message:`Import dokončen. Noví učitelé: ${addedTeachers}, nové předměty: ${addedSubjects}. Existující záznamy zachovány: ${preserved}. Pozvánky nebyly odeslány.`};
}

// Add only the teaching roster to existing subjects. Never reassign a guarantor,
// recreate a subject, activate accounts or change any plan ownership.
export async function backfillTeachingAssignments(db,user,{csv,year}) {
 await admin(db,user);
 let parsed;try{parsed=parseTeachingCsv(csv,{year});}catch(e){throw new RegistryError(e.message);}
 const signature=s=>JSON.stringify([s.program,s.grade,s.year||'',(s.code||'').trim().toLowerCase()]);
 const source=new Map();
 for(const subject of parsed.subjects){const k=signature(subject);source.set(k,source.has(k)?null:subject);}
 let updated=0,preserved=0,unmatched=0;
 await db.runTransaction(async tx=>{
  await admin(db,user,tx);
  const subjects=await tx.get(db.collection('subject_catalog'));
  const teachers=await tx.get(db.collection('teacher_directory'));
  const known=new Set(teachers.docs.map(d=>d.id));
  const changes=[];updated=0;preserved=0;unmatched=0;
  for(const doc of subjects.docs){
   const before=doc.data();if(Array.isArray(before.teachingTeacherIds)){preserved++;continue;}
   const match=source.get(signature(before));if(!match){unmatched++;continue;}
   if(match.teachingTeacherKeys.some(id=>!known.has(id)))fail('Některý vyučující chybí v evidenci. Nejdříve doplňte kontakt.',409);
   changes.push({id:doc.id,revision:before.revision,ids:match.teachingTeacherKeys});
  }
  if(changes.length>450)fail('Doplňování je příliš rozsáhlé pro jednu operaci.');
  for(const change of changes)tx.update(db.doc('subject_catalog/'+change.id),{teachingTeacherIds:change.ids,teachingSource:'csv',revision:change.revision+1,updatedAt:stamp()});
  updated=changes.length;if(updated)audit(db,tx,user,'backfillTeachingAssignments',{updated,preserved,unmatched});
 });
 return {updated,preserved,unmatched};
}

function checkedFlags(flags){
 closed(flags,['seminar','mvop']);
 if(typeof flags.seminar!=='boolean'||typeof flags.mvop!=='boolean')fail('Příznaky předmětu musí být zaškrtnutí ano/ne.');
 return {seminar:flags.seminar,mvop:flags.mvop};
}
export async function setSubjectFlags(db,user,args){
 closed(args,['id','revision','seminar','mvop']);
 if(!key(args.id))fail('Neplatný předmět.');
 const flags=checkedFlags({seminar:args.seminar,mvop:args.mvop}),expected=rev(args.revision),ref=db.doc('subject_catalog/'+args.id);
 return db.runTransaction(async tx=>{
  await admin(db,user,tx);const before=(await tx.get(ref)).data();
  if(!before||before.revision!==expected)conflict();
  tx.update(ref,{flags,revision:expected+1,updatedAt:stamp()});audit(db,tx,user,'setSubjectFlags',{subjectId:args.id,flags});
  return {flags,revision:expected+1};
 });
}
export function subjectInfoForPlan(record,subjects,teachers,administrator=false){
 const subject=subjects.get(record.subjectId);
 if(!subject)return null;
 const person=teachers.get(subject.responsibleTeacherId);
 return {name:subject.name,responsibleTeacherName:person?.name||null,flags:subjectFlags(subject),
  ...(administrator?{id:record.subjectId,revision:subject.revision}:{})};
}
function emptySubjectPlan(subject,planId){
 return validateRecord({program:subject.program,revision:1,plan:{id:planId,custom:true,allowEmptyTerms:true,grade:subject.grade,name:subject.name,code:subject.code||subject.program.toUpperCase(),
  type:'work',summary:'',link:'',year:subject.year||'',date:'',approval:'',weekly:'',terms:['',''],rows:[]}}).plan;
}
export async function synchronizeSubjectCards(db,user,{dryRun=false}={}){
 await admin(db,user);const registry=await listRegistry(db);
 const totals={createdPlans:0,linkedSubjects:0,updatedOwners:0,initializedFlags:0,unchanged:0};
 async function syncOne(source){
  const proposedId='u'+randomUUID();
  const result=await db.runTransaction(async tx=>{
   await admin(db,user,tx);
   const ref=db.doc('subject_catalog/'+source.id),snapshot=await tx.get(ref);
   const subject=snapshot.exists?snapshot.data():source;
   const k=subject.planKey||subject.program+'_'+proposedId,planRef=db.doc('plans/'+k),planSnap=await tx.get(planRef);
   const linkRef=db.doc('subject_plan_links/'+k),link=(await tx.get(linkRef)).data();
   const person=subject.responsibleTeacherId?(await tx.get(db.doc('teacher_directory/'+subject.responsibleTeacherId))).data():null;
   if(subject.responsibleTeacherId&&!person)fail('Odpovědný učitel chybí v evidenci.',409);
   if(link?.subjectId&&link.subjectId!==source.id)conflict();
   if(planSnap.exists&&planSnap.data().subjectId&&planSnap.data().subjectId!==source.id)conflict();
   if(subject.planKey&&!planSnap.exists)fail('Propojená karta chybí. Opravte přiřazení předmětu.',409);
   if(!subject.planKey&&planSnap.exists)conflict();
   const flags=subjectFlags(subject),owners=person?.authUid?[person.authUid]:[];
   const prior=planSnap.data();
   const created=!planSnap.exists,ownerChanged=!created&&JSON.stringify([...(prior.ownerUids||[])].sort())!==JSON.stringify(owners);
   const initialized=!subject.flags,linked=!snapshot.exists||!subject.planKey;
   const planChanged=created||ownerChanged||prior.subjectId!==source.id||prior.responsibleTeacherId!==(subject.responsibleTeacherId||null);
   const counts={createdPlans:Number(created),linkedSubjects:Number(linked),updatedOwners:Number(ownerChanged),initializedFlags:Number(initialized),unchanged:Number(!planChanged&&!initialized&&!linked)};
   if(dryRun)return counts;
   if(!snapshot.exists){
    const {id,...fields}=subject;
    tx.create(ref,{...fields,flags,planKey:k,revision:1,updatedAt:stamp()});
   }else if(initialized||linked)tx.update(ref,{flags,planKey:k,revision:subject.revision+1,updatedAt:stamp()});
   if(!link?.subjectId)tx.set(linkRef,{subjectId:source.id});
   const metadata={subjectId:source.id,responsibleTeacherId:subject.responsibleTeacherId||null,ownerUids:owners};
   if(created)tx.create(planRef,{program:subject.program,plan:emptySubjectPlan(subject,proposedId),revision:1,...metadata});
   else if(planChanged)tx.update(planRef,metadata);
   if(planChanged||initialized||linked)audit(db,tx,user,'synchronizeSubjectCard',{subjectId:source.id,planKey:k,created});
   return counts;
  });
  return result;
 }
 // Bound concurrency while keeping each subject/card relationship transactional.
 for(let offset=0;offset<registry.subjects.length;offset+=8){
  const results=await Promise.all(registry.subjects.slice(offset,offset+8).map(syncOne));
  for(const result of results)for(const name of Object.keys(totals))totals[name]+=result[name];
 }
 return {...totals,message:`Karty propojeny. Nové plány: ${totals.createdPlans}, doplněná propojení: ${totals.linkedSubjects}.`};
}
