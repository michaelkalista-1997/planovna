import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readCatalog,refreshCatalog,publishPlan,publishRegistryChange,publicCatalog,backupCatalog,boundedRead} from './catalog.js';
import {createCatalogHandler} from '../api/catalog.js';
import {createPlansHandler} from '../api/plans.js';
const sample=JSON.parse(await readFile(new URL('../plans.json',import.meta.url)))[0];
function fixture(){
 const records=new Map([['plans/'+sample.program+'_'+sample.plan.id,{...sample,subjectId:'s',ownerUids:['owner-secret'],privateMetadata:'hidden'}],
  ['subject_catalog/s',{name:'Test',program:sample.program,grade:sample.plan.grade,planKey:sample.program+'_'+sample.plan.id,revision:1,responsibleTeacherId:'t',teachingTeacherIds:['t'],flags:{seminar:false,mvop:true},privateMetadata:'hidden'}],
  ['teacher_directory/t',{name:'Učitel',authUid:'owner-secret',email:'private@ssps.cz',active:true}]]);
 const stats={reads:0,scans:0},copy=v=>structuredClone(v),snap=ref=>({id:ref.path.split('/').at(-1),exists:records.has(ref.path),data:()=>copy(records.get(ref.path))});
 const query=ref=>{stats.scans++;return {docs:[...records.keys()].filter(k=>k.startsWith(ref.path+'/')).filter(k=>!ref.filter||records.get(k)[ref.filter[0]]===ref.filter[1]).map(path=>snap({path}))};};
 const db={doc:path=>({path,get:async()=>{stats.reads++;return snap({path});}}),collection:path=>({path,query:true,where:(field,op,value)=>({path,query:true,filter:[field,value]}),get:async()=>query({path})}),runTransaction:async fn=>{
  const writes=[];const tx={get:async ref=>{assert.equal(writes.length,0);if(ref.query)return query(ref);stats.reads++;return snap(ref);},set:(ref,value)=>writes.push(()=>records.set(ref.path,copy(value)))};
  const result=await fn(tx);writes.forEach(fn=>fn());return result;
 }};
 return {db,records,stats};
}
test('a cold catalog scans once, then every read uses one compressed document; no contacts in publication',async()=>{
 const f=fixture();const first=await readCatalog(f.db);assert.equal(f.stats.scans,3);
 assert.equal(first.teachers.get('t').email,undefined);assert.equal(first.records[0].privateMetadata,undefined);
 const publicData=publicCatalog(first);assert.equal(publicData.records[0].canEdit,false);assert.equal(publicData.records[0].subjectInfo.responsibleTeacherName,'Učitel');
 assert(!JSON.stringify(publicData).includes('owner-secret'));assert(!JSON.stringify(publicData).includes('private@ssps.cz'));
 f.stats.reads=f.stats.scans=0;assert.deepEqual(publicCatalog(await readCatalog(f.db)),publicData);assert.equal(f.stats.reads,1);assert.equal(f.stats.scans,0);
 assert(f.records.get('server_cache/catalog').payload.byteLength<1000000);
});
test('a saved plan publishes incrementally without scanning all records; registry refresh updates teacher and flags',async()=>{
 const f=fixture();await refreshCatalog(f.db);f.stats.scans=0;
 const original=f.records.get('plans/'+sample.program+'_'+sample.plan.id);original.plan.name='Změněný plán';original.revision++;
 await publishPlan(f.db,sample.program,sample.plan.id);assert.equal(f.stats.scans,0);let data=publicCatalog(await readCatalog(f.db));assert.equal(data.records[0].plan.name,'Změněný plán');
 f.records.get('teacher_directory/t').name='Nové jméno';f.records.get('subject_catalog/s').flags.mvop=false;
 await refreshCatalog(f.db);data=publicCatalog(await readCatalog(f.db));assert.equal(data.records[0].subjectInfo.responsibleTeacherName,'Nové jméno');assert.equal(data.records[0].subjectInfo.flags.mvop,false);
});
test('quota exhaustion returns an explicit read-only backup for public and signed-in GETs',async()=>{
 const error=Object.assign(new Error('quota exceeded secret'),{code:8});
 const db={doc:()=>({get:async()=>{throw error;}})};
 const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(data){this.data=data;return this;}});
 const publicHandler=createCatalogHandler(()=>({db}));const pub=response();await publicHandler({method:'GET',headers:{cookie:'planovna_session=admin'}},pub);
 assert.equal(pub.code,200);assert.equal(pub.data.role,'visitor');assert.equal(pub.data.degraded,true);assert(pub.data.records.every(r=>r.canEdit===false&&!r.ownerUids));assert(!JSON.stringify(pub.data).includes('secret'));
 assert(pub.headers['Vercel-CDN-Cache-Control'].includes('s-maxage=30'));
 const prev=process.env.FIRESTORE_PLANS_ENABLED;process.env.FIRESTORE_PLANS_ENABLED='true';
 try{const signed=createPlansHandler(()=>({db,auth:{verifyIdToken:async()=>({uid:'admin',email:'admin@ssps.cz',email_verified:true,firebase:{sign_in_provider:'password'}})}}));const res=response();await signed({method:'GET',headers:{cookie:'planovna_session=admin'}},res);assert.equal(res.code,200);assert.equal(res.data.degraded,true);assert(res.data.records.every(r=>!r.canEdit));assert.equal(res.data.uid,undefined);assert.equal(res.headers['Cache-Control'],'no-store');}
 finally{if(prev===undefined)delete process.env.FIRESTORE_PLANS_ENABLED;else process.env.FIRESTORE_PLANS_ENABLED=prev;}
 assert((await backupCatalog()).records.length>0);
});
test('registry changes publish only affected subjects, owners and names without full catalog scans',async()=>{
 const f=fixture();await refreshCatalog(f.db);f.stats.scans=0;
 f.records.get('teacher_directory/t').name='Přejmenovaný učitel';f.records.get('teacher_directory/t').authUid='new-owner';
 f.records.get('plans/'+sample.program+'_'+sample.plan.id).ownerUids=['new-owner'];
 assert.equal(await publishRegistryChange(f.db,{teacherId:'t'}),true);assert.equal(f.stats.scans,1);
 let catalog=await readCatalog(f.db);assert.deepEqual(catalog.records[0].ownerUids,['new-owner']);assert.equal(publicCatalog(catalog).records[0].subjectInfo.responsibleTeacherName,'Přejmenovaný učitel');
 f.records.get('subject_catalog/s').flags.mvop=false;f.stats.scans=0;
 await publishRegistryChange(f.db,{subjectId:'s'});assert.equal(f.stats.scans,0);catalog=await readCatalog(f.db);assert.equal(publicCatalog(catalog).records[0].subjectInfo.flags.mvop,false);
});
test('slow reads fail over promptly and cooldown prevents retry storms',async()=>{
 const db={};let calls=0;
 await assert.rejects(boundedRead(db,()=>{calls++;return new Promise(()=>{});},{timeoutMs:15}),/database-timeout/);
 await assert.rejects(boundedRead(db,()=>{calls++;return 'unexpected';}),/database-cooldown/);assert.equal(calls,1);
 assert.equal(await boundedRead({},async()=>42),42);
});
