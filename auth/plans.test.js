import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateRecord} from './plans.js';
import {allowedTeacher} from './policy.js';
const records=JSON.parse(await readFile(new URL('../plans.json',import.meta.url)));
test('Stávající export projde validací',()=>{records.forEach(validateRecord);});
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
