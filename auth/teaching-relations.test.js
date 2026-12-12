import {test} from 'node:test';
import assert from 'node:assert/strict';
import {subjectsTaughtBy,subjectTeachingTeachers} from './teaching-relations.js';
test('secondary teaching and responsibility are independent relations in both directions',()=>{
 const subjects=[{id:'one',responsibleTeacherId:'a',teachingTeacherIds:['a','b']},{id:'two',responsibleTeacherId:'b',teachingTeacherIds:['a']},{id:'three',responsibleTeacherId:'b',candidateTeacherIds:['b'],teachingTeacherIds:null}];
 assert.deepEqual(subjectsTaughtBy(subjects,'b').map(s=>s.id),['one']);
 assert.deepEqual(subjectsTaughtBy(subjects,'a').map(s=>s.id),['one','two']);
 assert.deepEqual(subjectTeachingTeachers(subjects[2],[{id:'b',name:'B'}]),[]);
 assert.deepEqual(subjectTeachingTeachers({...subjects[0],teachingTeacherIds:['a','b','b']},[{id:'a',name:'A'},{id:'b',name:'B'}]).map(t=>t.name),['A','B']);
});
