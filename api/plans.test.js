import test from 'node:test';
import assert from 'node:assert/strict';
import {writePlan} from './plans.js';
function database(existing,active=true) {
 const writes=[];
 const db={doc:path=>path,runTransaction:fn=>fn({
  get:async ref=>ref.startsWith('teachers/')?{exists:true,data:()=>({active,directoryId:'t_me'})}:ref.startsWith('teacher_directory/')?{exists:true,data:()=>({authUid:'me',name:'Učitel',active:true})}:ref.startsWith('plans/')?{exists:!!existing,data:()=>existing}:{exists:false,data:()=>undefined},
  create:(...args)=>writes.push(['create',...args]),update:(...args)=>writes.push(['update',...args]),set:(...args)=>writes.push(['set',...args])
 })};
 return {db,writes};
}
for(const program of ['it','kb','gym'])test(program+' vlastnictví, nový plán a konflikty',async()=>{
 const input={program,plan:{id:'u123',custom:true},revision:1};
 for(const [old,active,message]of [
  [{ownerUids:['other'],revision:1},true,'forbidden'],
  [{ownerUids:['me','co-teacher'],revision:1},true,'forbidden'],
  [{ownerUids:['me'],revision:2},true,'conflict'],
  [{ownerUids:['me'],revision:1},false,'forbidden']]){
  const {db,writes}=database(old,active);
  await assert.rejects(writePlan(db,{uid:'me'},input),new RegExp(message));assert.equal(writes.length,0);
 }
 const {db,writes}=database({ownerUids:['me'],revision:1});
 assert.deepEqual(await writePlan(db,{uid:'me'},input),{revision:2});
 assert.equal(writes[0][2].ownerUids,undefined);
 const fresh=database(null);
 await writePlan(fresh.db,{uid:'me'},{...input,revision:0,ownerUids:['other']});
 assert.deepEqual(fresh.writes[0][2].ownerUids,['me']);
 assert.equal(fresh.writes[0][2].responsibleTeacherId,'t_me');
 const subject=fresh.writes.find(w=>w[1].startsWith('subject_catalog/'));
 assert.deepEqual(subject[2].teachingTeacherIds,['t_me']);assert.equal(subject[2].responsibleTeacherId,'t_me');
 assert.equal(subject[2].planKey,program+'_u123');assert.equal(fresh.writes[0][2].subjectId,subject[1].split('/')[1]);
});

test('Správce upraví cizí plán pouze s aktivním profilem',async()=>{
 for(const active of [true,false]) {
  const writes=[];
  const db={doc:path=>path,runTransaction:fn=>fn({get:async ref=>ref.startsWith('teachers/')?{exists:true,data:()=>({active,role:'admin'})}:{exists:true,data:()=>({ownerUids:['other'],revision:4})},update:(...args)=>writes.push(args)})};
  const request={program:'gym',plan:{id:'u123',custom:true},revision:4};
  if(active){assert.deepEqual(await writePlan(db,{uid:'admin'},request),{revision:5});assert.equal(writes.length,1);}
  else {await assert.rejects(writePlan(db,{uid:'admin'},request),/forbidden/);assert.equal(writes.length,0);}
 }
});

import {createPlansHandler} from './plans.js';
import {readFile} from 'node:fs/promises';
const sample=JSON.parse(await readFile(new URL('../plans.json',import.meta.url)))[0];
test('Veřejné API vrací pouze zveřejněné plány bez UID a oprávnění k úpravám',async()=>{
 const previous=process.env.FIRESTORE_PLANS_ENABLED,oldOrigin=process.env.PLANOVNA_ORIGIN;
 process.env.FIRESTORE_PLANS_ENABLED='true';process.env.PLANOVNA_ORIGIN='https://planovna.example';
 try {
  let profile={active:true,role:'teacher'},directoryUid='private-uid';
  const handler=createPlansHandler(()=>({
   auth:{verifyIdToken:async token=>{if(token==='invalid')throw Error('invalid');return {uid:'teacher',email:'teacher@ssps.cz',email_verified:true,firebase:{sign_in_provider:'password'}};}},
   db:{doc:()=>({get:async()=>({data:()=>profile})}),collection:name=>({get:async()=>({docs:name==='plans'?[{id:'p',data:()=>({...sample,subjectId:'s_public',ownerUids:['secret-owner'],privateMetadata:'hidden'})}]:name==='subject_catalog'?[{id:'s_public',data:()=>({name:'Testovací předmět (seminář)',responsibleTeacherId:'t_private',teachingTeacherIds:['t_private'],revision:7,privateField:'hidden'})}]:[{id:'t_private',data:()=>({name:'Testovací garant',email:'private@ssps.cz',authUid:directoryUid})}]})})}
  }),async db=>{
   const [plans,subjects,teachers]=await Promise.all(['plans','subject_catalog','teacher_directory'].map(n=>db.collection(n).get()));
   return {records:plans.docs.map(d=>d.data()),subjects:new Map(subjects.docs.map(d=>[d.id,d.data()])),teachers:new Map(teachers.docs.map(d=>[d.id,d.data()]))};
  });
  async function invoke(method,cookie){const result={headers:{},setHeader(k,v){this.headers[k]=v;},status(s){this.code=s;return this;},json(data){this.data=data;return this;}};await handler({method,headers:{...(cookie?{cookie:'planovna_session='+cookie}:{}),origin:'https://planovna.example'}},result);return result;}
  for(const cookie of [undefined,'invalid']){
   const response=await invoke('GET',cookie);assert.equal(response.code,200);assert.equal(response.data.role,'visitor');assert.equal(response.data.uid,undefined);
   assert.deepEqual(Object.keys(response.data.records[0]).sort(),['canEdit','plan','program','revision','subjectInfo']);assert.equal(response.data.records[0].canEdit,false);assert.deepEqual(response.data.records[0].subjectInfo,{name:'Testovací předmět (seminář)',responsibleTeacherName:'Testovací garant',flags:{seminar:true,mvop:false}});assert(!JSON.stringify(response.data).includes('private@ssps.cz'));assert(!JSON.stringify(response.data).includes('private-uid'));
   assert.equal((await invoke('PUT',cookie)).code,401);
  }
  const teacher=await invoke('GET','valid');assert.equal(teacher.data.role,'teacher');assert.equal(teacher.data.records[0].canEdit,false);assert.equal(teacher.data.records[0].ownerUids,undefined);
  directoryUid='teacher';const teaching=await invoke('GET','valid');assert.equal(teaching.data.records[0].isTaught,true);assert.equal(teaching.data.records[0].isGuarantor,false);assert.equal(teaching.data.records[0].canEdit,false);directoryUid='private-uid';
  profile={active:true,role:'admin'};const admin=await invoke('GET','valid');assert.equal(admin.data.role,'admin');assert.equal(admin.data.records[0].canEdit,true);assert.deepEqual(admin.data.records[0].ownerUids,['secret-owner']);
  profile={active:false,role:'admin'};const disabled=await invoke('GET','valid');assert.equal(disabled.data.role,'visitor');assert.equal(disabled.data.records[0].canEdit,false);assert.equal((await invoke('PUT','valid')).code,403);
 } finally {
  if(previous===undefined)delete process.env.FIRESTORE_PLANS_ENABLED;else process.env.FIRESTORE_PLANS_ENABLED=previous;
  if(oldOrigin===undefined)delete process.env.PLANOVNA_ORIGIN;else process.env.PLANOVNA_ORIGIN=oldOrigin;
 }
});
