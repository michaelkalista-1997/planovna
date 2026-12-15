import {randomUUID} from 'node:crypto';
import {validateRecord} from './plans.js';
import {isAdmin} from './server.js';
import {isGuarantor} from './plan-membership.js';
import {preparePlanRegistration} from './plan-registration.js';

export class DraftError extends Error {
 constructor(message,status=422){super(message);this.status=status;}
}
const programs=new Set(['it','kb','gym']);
const planKeys=new Set(['id','custom','allowEmptyTerms','grade','name','code','type','summary','link','year','date','approval','weekly','terms','rows','skillRevision','contentRevision']);
const rowKeys=new Set(['term','title','hours','study','activity','skill','courseIds']);
const conflict=()=>new DraftError('Plán, návrh nebo jeho přiřazení se mezitím změnily. Obnovte přehled.',409);
export function canWork(profile,uid,record){return profile?.active===true&&(isAdmin(profile)||isGuarantor(record,uid));}
function permittedDraft(profile,uid,draft,record){
 return profile?.active===true&&(isAdmin(profile)||(draft.baseRevision===0?draft.authorUid===uid:canWork(profile,uid,record)));
}
function checkedPlan(input,program,id){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!planKeys.has(k)))throw new DraftError('Neplatná pole plánu.');
 const plan=structuredClone(input);
 plan.id=id;plan.custom=typeof id==='string';
 for(const field of ['code','summary','link','year','date','approval'])plan[field]??='';
 plan.type??='work';plan.skillRevision=1;plan.contentRevision=1;
 if(!Array.isArray(plan.rows))throw new DraftError('Doplňte témata a obě pololetí.');
 for(const row of plan.rows){
  if(!row||Object.keys(row).some(k=>!rowKeys.has(k)))throw new DraftError('Neplatná pole tématu.');
  row.activity??='';row.skill??='';row.study??=0;
 }
 try{return validateRecord({program,plan,revision:0}).plan;}
 catch{throw new DraftError('Zkontrolujte název, ročník, témata, hodiny a obě pololetí.');}
}
function draftInput(args){
 if(!args||!programs.has(args.program)||!Number.isSafeInteger(args.baseRevision)||args.baseRevision<0)throw new DraftError('Neplatný obor nebo výchozí revize.');
 if(args.id!==undefined&&(!/^[a-f0-9-]{36}$/.test(args.id)||!Number.isSafeInteger(args.revision)||args.revision<1))throw new DraftError('Neplatná revize návrhu.');
 if(!args.plan||typeof args.plan!=='object')throw new DraftError('Chybí plán.');
}

export async function work(db,user){
 const profile=(await db.doc('teachers/'+user.uid).get()).data();
 if(profile?.active!==true)throw new DraftError('Učitelský účet není aktivní.',403);
 const planQuery=isAdmin(profile)?db.collection('plans'):db.collection('plans').where('ownerUids','array-contains',user.uid);
 const [planDocs,draftDocs]=await Promise.all([planQuery.get(),db.collection('plan_drafts').where('status','==','pending').get()]);
 const plans=planDocs.docs.map(d=>d.data()).filter(r=>canWork(profile,user.uid,r));
 const planMap=new Map(plans.map(r=>[r.program+'_'+r.plan.id,r]));
 const drafts=draftDocs.docs.map(doc=>({id:doc.id,...doc.data()}))
  .filter(d=>permittedDraft(profile,user.uid,d,planMap.get(d.program+'_'+d.plan.id)))
  .map(d=>({...d,current:planMap.get(d.program+'_'+d.plan.id)?.plan??null}));
 return {role:isAdmin(profile)?'admin':'teacher',plans,drafts};
}

export async function saveDraft(db,user,args){
 draftInput(args);
 const id=args.id??randomUUID(),ref=db.doc('plan_drafts/'+id);
 let targetId=args.plan.id;
 if(!args.id&&args.baseRevision===0){
  if(targetId!==undefined)throw new DraftError('Identifikátor nového předmětu přiděluje server.');
  targetId='u'+randomUUID();
 }
 if(!(Number.isInteger(targetId)&&targetId>=0&&targetId<=8)&&!(typeof targetId==='string'&&/^u[0-9a-f-]{36}$/.test(targetId)))throw new DraftError('Neplatný identifikátor předmětu.');
 const plan=checkedPlan(args.plan,args.program,targetId);
 return db.runTransaction(async tx=>{
  const profile=(await tx.get(db.doc('teachers/'+user.uid))).data();
  const oldDraft=(await tx.get(ref)).data();
  const current=(await tx.get(db.doc('plans/'+args.program+'_'+targetId))).data();
  if(profile?.active!==true)throw new DraftError('Učitelský účet není aktivní.',403);
  if(args.id){
   if(!oldDraft||oldDraft.status!=='pending'||oldDraft.revision!==args.revision||oldDraft.program!==args.program||oldDraft.plan.id!==targetId||oldDraft.baseRevision!==args.baseRevision)throw conflict();
   if(!permittedDraft(profile,user.uid,oldDraft,current))throw new DraftError('Návrh nemáte přiřazený.',403);
  }
  if(args.baseRevision>0){
   if(!current||!canWork(profile,user.uid,current))throw new DraftError('Tento předmět nemáte přiřazený.',403);
   if(current.revision!==args.baseRevision)throw conflict();

  }else if(current)throw conflict();
  const revision=(oldDraft?.revision??0)+1;
  const record={program:args.program,plan,baseRevision:args.baseRevision,revision,status:'pending',authorUid:oldDraft?.authorUid??user.uid,
   updatedBy:user.uid,createdAt:oldDraft?.createdAt??new Date().toISOString(),updatedAt:new Date().toISOString()};
  if(args.id)tx.set(ref,record);else tx.create(ref,record);
  return {id,revision};
 });
}

export async function reviewDraft(db,user,args){
 if(!args||!['approve','discard'].includes(args.action)||typeof args.id!=='string'||!/^[a-f0-9-]{36}$/.test(args.id)||!Number.isSafeInteger(args.revision)||args.revision<1)throw new DraftError('Neplatné rozhodnutí.');
 const ref=db.doc('plan_drafts/'+args.id),history=db.collection('plan_history').doc();
 return db.runTransaction(async tx=>{
  const profile=(await tx.get(db.doc('teachers/'+user.uid))).data();
  const draft=(await tx.get(ref)).data();
  if(!draft||draft.status!=='pending'||draft.revision!==args.revision)throw conflict();
  const planRef=db.doc('plans/'+draft.program+'_'+draft.plan.id),current=(await tx.get(planRef)).data();
  if(!permittedDraft(profile,user.uid,draft,current))throw new DraftError('Tento návrh nemůžete schválit.',403);
  const stamp={reviewerUid:user.uid,reviewedAt:new Date().toISOString(),revision:draft.revision+1};
  if(args.action==='discard'){tx.update(ref,{...stamp,status:'discarded'});return {discarded:true};}
  if((current?.revision??0)!==draft.baseRevision)throw conflict();
  const plan=checkedPlan(args.plan??draft.plan,draft.program,draft.plan.id);
  if(args.plan?.id!==undefined&&args.plan.id!==draft.plan.id)throw new DraftError('Identifikátor předmětu nelze změnit.');
  let registration;
  if(!current){
   const authorProfile=draft.authorUid===user.uid?profile:(await tx.get(db.doc('teachers/'+draft.authorUid))).data();
   try{registration=await preparePlanRegistration(db,tx,draft.authorUid,authorProfile,draft.program,plan);}
   catch(e){throw new DraftError(e.message==='conflict'?'Předmět již existuje. Obnovte přehled.':'Autor návrhu musí mít aktivní účet propojený s evidencí učitelů.',e.message==='conflict'?409:403);}
  }
  const record={program:draft.program,plan,revision:draft.baseRevision+1,...(registration?registration.metadata:{ownerUids:current.ownerUids})};
  if(current)tx.update(planRef,{plan,revision:record.revision});else {tx.create(planRef,record);registration.commit();}
  tx.create(history,{draftId:args.id,authorUid:draft.authorUid,reviewerUid:user.uid,approvedAt:stamp.reviewedAt,previous:current??null,approved:record});
  tx.update(ref,{...stamp,status:'approved',plan});
  return {approved:true,revision:record.revision};
 });
}
