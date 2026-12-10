import test from 'node:test';
import assert from 'node:assert/strict';
import {writePlan} from './plans.js';
function database(existing,active=true) {
 const writes=[];
 const db={doc:path=>path,runTransaction:fn=>fn({
  get:async ref=>ref.startsWith('teachers/')?{exists:true,data:()=>({active})}:{exists:!!existing,data:()=>existing},
  create:(...args)=>writes.push(['create',...args]),update:(...args)=>writes.push(['update',...args])
 })};
 return {db,writes};
}
for(const program of ['it','kb','gym'])test(program+' vlastnictví, nový plán a konflikty',async()=>{
 const input={program,plan:{id:'u123',custom:true},revision:1};
 for(const [old,active,message]of [
  [{ownerUids:['other'],revision:1},true,'forbidden'],
  [{ownerUids:['me'],revision:2},true,'conflict'],
  [{ownerUids:['me'],revision:1},false,'forbidden']]){
  const {db,writes}=database(old,active);
  await assert.rejects(writePlan(db,{uid:'me'},input),new RegExp(message));assert.equal(writes.length,0);
 }
 const {db,writes}=database({ownerUids:['me','co-teacher'],revision:1});
 assert.deepEqual(await writePlan(db,{uid:'me'},input),{revision:2});
 assert.equal(writes[0][2].ownerUids,undefined);
 const fresh=database(null);
 await writePlan(fresh.db,{uid:'me'},{...input,revision:0,ownerUids:['other']});
 assert.deepEqual(fresh.writes[0][2].ownerUids,['me']);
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
