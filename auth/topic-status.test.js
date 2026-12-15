import test from 'node:test';
import assert from 'node:assert/strict';
import {topicStatusForPlan as status} from './topic-status.js';
const topic=term=>({term,title:'Téma',hours:2});
test('empty plans and missing cards are red even with semester headings or hours alone',()=>{
 for(const p of [null,{}, {custom:true,rows:[],terms:['První','Druhé']},{custom:true,rows:[{term:0,title:'  ',hours:10}]}])assert.equal(status(p).key,'empty');
});
test('both custom semesters must contain named topics with valid hours; all saved rows count',()=>{
 const full={custom:true,rows:[topic(0),topic(1)]};assert.equal(status(full).key,'complete');
 for(const rows of [[topic(0)],[topic(1)],[topic(0),{...topic(1),title:''}],[topic(0),{...topic(1),hours:0}],[topic(0),{...topic(1),hours:'2'}],[...full.rows,{...topic(1),title:''}],[...full.rows,topic(2)]])assert.equal(status({custom:true,rows}).key,'partial');
 assert.deepEqual(full.rows,[topic(0),topic(1)]);
});
test('original IT cards use the existing four-row semester split without custom term fields',()=>{
 const rows=Array.from({length:8},()=>({title:'Téma',hours:2}));assert.equal(status({rows}).key,'complete');
 assert.equal(status({rows:rows.slice(0,4)}).key,'partial');
 assert.equal(status({rows:rows.map((r,i)=>i===6?{...r,title:''}:r)}).key,'partial');
 assert.match(status({rows}).description,/1\. pololetí 4, 2\. pololetí 4/);
});
test('přepracovaná původní IT karta používá explicitní pololetí i při 18 tématech',()=>{
 const rows=Array.from({length:18},(_,index)=>topic(index<9?0:1));
 assert.equal(status({custom:false,rows}).key,'complete');
 assert.match(status({custom:false,rows}).description,/1\. pololetí 9, 2\. pololetí 9/);
 assert.equal(status({custom:false,rows:rows.map((row,index)=>index<9?{...row,term:0}:{...row,term:0})}).key,'partial');
});
