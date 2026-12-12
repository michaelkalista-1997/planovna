import {readFile} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import {validateRecord} from './plans.js';
import {subjectInfoForPlan} from './registry-server.js';

const path='server_cache/catalog';
const schema=1;
const pick=(data,keys)=>Object.fromEntries(keys.filter(k=>data[k]!==undefined).map(k=>[k,data[k]]));
const planData=data=>({...validateRecord(pick(data,['program','plan','revision'])),...pick(data,['subjectId','responsibleTeacherId','ownerUids'])});
const subjectData=data=>pick(data,['name','program','grade','revision','responsibleTeacherId','teachingTeacherIds','flags']);
const teacherData=data=>pick(data,['name','authUid','active']);
const decode=data=>JSON.parse(gunzipSync(data.payload,{maxOutputLength:64*1024*1024}).toString('utf8'));
const unpack=data=>{const raw=decode(data);return {records:raw.records,subjects:new Map(Object.entries(raw.subjects)),teachers:new Map(Object.entries(raw.teachers))};};
function packed(records,subjects,teachers){
 const updatedAt=new Date().toISOString(),payload=gzipSync(JSON.stringify({records,subjects,teachers}));
 if(payload.byteLength>900000)throw Error('catalog-too-large');
 return {schema,payload,updatedAt};
}

// One server-only document replaces a scan of all three collections per visit.
// Contacts/e-mails are never copied here and never returned by the public API.
export async function refreshCatalog(db){
 return db.runTransaction(async tx=>{
  const ref=db.doc(path);await tx.get(ref);
  const plans=await tx.get(db.collection('plans')),subjects=await tx.get(db.collection('subject_catalog')),teachers=await tx.get(db.collection('teacher_directory'));
  const data=packed(plans.docs.map(d=>planData(d.data())),Object.fromEntries(subjects.docs.map(d=>[d.id,subjectData(d.data())])),Object.fromEntries(teachers.docs.map(d=>[d.id,teacherData(d.data())])));
  tx.set(ref,data);return unpack(data);
 });
}
export async function readCatalog(db){
 const cached=(await db.doc(path).get()).data();
 return cached?.schema===schema&&cached.payload?unpack(cached):refreshCatalog(db);
}
export async function publishPlan(db,program,id){
 return db.runTransaction(async tx=>{
  const ref=db.doc(path),cached=(await tx.get(ref)).data();
  if(cached?.schema!==schema||!cached.payload)return false;
  const source=(await tx.get(db.doc('plans/'+program+'_'+id))).data();if(!source)return false;
  const record=planData(source),subject=record.subjectId?(await tx.get(db.doc('subject_catalog/'+record.subjectId))).data():null;
  const teacher=subject?.responsibleTeacherId?(await tx.get(db.doc('teacher_directory/'+subject.responsibleTeacherId))).data():null;
  const next=decode(cached);const index=next.records.findIndex(r=>r.program===program&&r.plan.id===id);
  if(index<0)next.records.push(record);else next.records[index]=record;
  if(subject)next.subjects[record.subjectId]=subjectData(subject);
  if(teacher)next.teachers[subject.responsibleTeacherId]=teacherData(teacher);
  tx.set(ref,packed(next.records,next.subjects,next.teachers));return true;
 });
}
export function publicCatalog(catalog){
 return {role:'visitor',records:catalog.records.map(record=>({program:record.program,plan:record.plan,revision:record.revision,
  subjectInfo:subjectInfoForPlan(record,catalog.subjects,catalog.teachers),canEdit:false}))};
}
export async function backupCatalog(){
 const records=JSON.parse(await readFile(new URL('../plans.json',import.meta.url),'utf8')).map(validateRecord);
 return {role:'visitor',degraded:true,message:'Živá databáze je dočasně nedostupná. Zobrazuje se starší záložní kopie, která nemusí obsahovat všechny plány a poslední změny. Úpravy jsou dočasně vypnuté.',
  records:records.map(r=>({program:r.program,plan:r.plan,revision:r.revision,subjectInfo:null,canEdit:false}))};
}
export async function publishSavedPlan(db,program,id){
 try{if(!await publishPlan(db,program,id))await refreshCatalog(db);return true;}
 catch{console.error('catalog_publish_failed');await invalidateCatalog(db);return false;}
}
export async function invalidateCatalog(db){
 try{await db.doc(path).set({schema:0},{merge:true});}catch{console.error('catalog_invalidate_failed');}
}
