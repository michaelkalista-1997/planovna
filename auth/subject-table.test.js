import {test} from 'node:test';
import assert from 'node:assert/strict';
import {subjectState,subjectPlanOptions,subjectAssignmentPayload} from './subject-table.js';
const subject={id:'s_example',name:'Zkušební předmět',program:'it',grade:2,year:'2026/2027',code:'TEST',classes:['2.A'],revision:4,responsibleTeacherId:'t_a',planKey:'it_1'};
test('table states distinguish missing teacher, missing card, account readiness and inactivity',()=>{
 assert.equal(subjectState({...subject,responsibleTeacherId:null},null).key,'missing-teacher');
 assert.equal(subjectState({...subject,planKey:null},{authUid:'a'}).key,'missing-plan');
 assert.equal(subjectState(subject,{}).key,'waiting-account');
 assert.equal(subjectState(subject,{authUid:'a',active:false}).key,'waiting-account');
 assert.equal(subjectState(subject,{authUid:'a',active:true}).key,'ready');
});
test('card selection is scoped to program, grade and known school year',()=>{
 const plans=[{key:'it_1',program:'it',grade:2,year:'2026/2027'}, {key:'it_2',program:'it',grade:2,year:''}, {key:'it_3',program:'it',grade:2,year:'2027/2028'}, {key:'kb_1',program:'kb',grade:2,year:'2026/2027'}, {key:'it_4',program:'it',grade:1,year:'2026/2027'}];
 assert.deepEqual(subjectPlanOptions(subject,[],plans).map(p=>p.key),['it_1','it_2']);
});
test('real reservations are marked, own cards and virtual placeholders remain selectable',()=>{
 const plans=[1,2,3].map(n=>({key:'it_'+n,program:'it',grade:2}));
 const subjects=[subject,{id:'s_other',revision:1,planKey:'it_2',name:'Jiný předmět'},{id:'plan_it_3',revision:0,planKey:'it_3',name:'Náhled'}];
 assert.deepEqual(subjectPlanOptions(subject,subjects,plans).map(p=>p.claimedBy),[null,'Jiný předmět',null]);
});
test('inline update preserves subject metadata and optimistic revision, sends only permitted fields',()=>{
 const input={...subject,ownerUids:['forged'],candidateTeacherIds:['t_a']};
 const payload=subjectAssignmentPayload(input,'t_b','it_2');
 assert.deepEqual(payload,{action:'saveSubject',id:subject.id,revision:4,name:subject.name,program:'it',grade:2,year:subject.year,code:'TEST',classes:['2.A'],responsibleTeacherId:'t_b',planKey:'it_2'});
 payload.classes.push('2.B');assert.deepEqual(input.classes,['2.A']);
 assert.equal(subjectAssignmentPayload(subject,'','').responsibleTeacherId,null);
 assert.equal(subjectAssignmentPayload(subject,'','').planKey,null);
});
