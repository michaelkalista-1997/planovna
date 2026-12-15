import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateRecord} from './plans.js';
import {allowedTeacher} from './policy.js';
const records=JSON.parse(await readFile(new URL('../plans.json',import.meta.url)));
test('Stávající export projde validací',()=>{records.forEach(validateRecord);});
test('Původní IT karta může mít po přepracování více témat s určeným pololetím',()=>{
 const record=structuredClone(records.find(item=>item.program==='it'&&item.plan.id===0));
 record.plan.id=7;record.plan.grade=3;
 record.plan.rows=Array.from({length:18},(_,index)=>({term:index<9?0:1,title:'Téma '+index,activity:'',skill:'',hours:2,study:0}));
 assert.equal(validateRecord(record).plan.rows.length,18);
 const malformed=structuredClone(record);
 delete malformed.plan.rows[17].term;
 assert.throws(()=>validateRecord(malformed));
});
test('HTML a nesprávné typy v ročníku, ID a hodinách jsou odmítnuté',()=>{
 for(const field of ['grade','id','hours','study'])for(const bad of ['<img src=x onerror=alert(1)>','1',null,{},-1,Infinity]){
  const record=structuredClone(records[0]);
  if(field==='grade'||field==='id')record.plan[field]=bad;
  else {if(!record.plan.rows.length)continue;record.plan.rows[0][field]=bad;}
  assert.throws(()=>validateRecord(record),field);
 }
});
test('Vyžaduje ověřenou přesnou doménu a heslové přihlášení',()=>{
 const good={email:'Ucitel@SSPS.CZ',email_verified:true,firebase:{sign_in_provider:'password'}};
 assert.equal(allowedTeacher(good),true);
 for(const email of ['a@ssps.cz.example.org','a@dept.ssps.cz','a@other@ssps.cz','a@gmail.com'])assert.equal(allowedTeacher({...good,email}),false);
 assert.equal(allowedTeacher({...good,email_verified:false}),false);
 assert.equal(allowedTeacher({...good,firebase:{sign_in_provider:'google.com'}}),false);
});
