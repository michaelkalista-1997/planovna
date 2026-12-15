import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inferSubjectFlags,subjectFlags} from './subject-flags.js';
test('source course markers distinguish regular, seminar and both VOPM/MVOP spellings',()=>{
 assert.deepEqual(inferSubjectFlags('Hardware'),{seminar:false,mvop:false});
 for(const name of ['Web (seminář)','Seminář strategických her','SEMINAR'])assert.equal(inferSubjectFlags(name).seminar,true);
 for(const name of ['VOPM – Robotika','MVOP – Robotika'])assert.deepEqual(inferSubjectFlags(name),{seminar:false,mvop:true});
 assert.deepEqual(inferSubjectFlags('VOPM (seminář)'),{seminar:true,mvop:true});
 assert.equal(subjectFlags({name:'Seminář',flags:{seminar:false,mvop:false}}).seminar,false);
});
