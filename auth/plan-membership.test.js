import test from 'node:test';
import assert from 'node:assert/strict';
import {planMembership,isGuarantor} from './plan-membership.js';
test('teaching membership does not grant edit permission; one guarantor is independent of the roster',()=>{
 const teachers=new Map([['t_a',{authUid:'a'}],['t_b',{authUid:'b'}]]),record={ownerUids:['a']},subject={teachingTeacherIds:['t_b']};
 assert.deepEqual(planMembership(record,subject,teachers,'b'),{isTaught:true,isGuarantor:false});
 assert.deepEqual(planMembership(record,subject,teachers,'a'),{isTaught:false,isGuarantor:true});
 assert.deepEqual(planMembership(record,subject,teachers,'c'),{isTaught:false,isGuarantor:false});
 assert.deepEqual(planMembership(record,null,teachers,'b'),{isTaught:false,isGuarantor:false});
 assert.equal(isGuarantor({ownerUids:['a','b']},'b'),false);
 assert.equal(isGuarantor({},'a'),false);
});
