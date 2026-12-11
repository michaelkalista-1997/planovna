import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {work,saveDraft,reviewDraft} from './drafts-server.js';
function memory(){
 const data=new Map();
 const snapshot=ref=>({id:ref.split('/').pop(),exists:data.has(ref),data:()=>structuredClone(data.get(ref))});
 const db={doc:path=>({path,get:async()=>snapshot(path)}),collection:name=>{
  const query=(field,value)=>({get:async()=>({docs:[...data.keys()].filter(k=>k.startsWith(name+'/')&&k.split('/').length===2).filter(k=>!field||(Array.isArray(data.get(k)[field])?data.get(k)[field].includes(value):data.get(k)[field]===value)).map(snapshot)})});
  return {...query(),doc:()=>db.doc(name+'/'+randomUUID()),where:(field,op,value)=>query(field,value)};
 },runTransaction:async fn=>{
  const mutations=[];
  const result=await fn({get:async ref=>{assert.equal(mutations.length,0,'Firestore reads precede writes');return snapshot(ref.path);},set:(ref,value)=>mutations.push(()=>data.set(ref.path,structuredClone(value))),create:(ref,value)=>mutations.push(()=>{assert(!data.has(ref.path));data.set(ref.path,structuredClone(value));}),update:(ref,value)=>mutations.push(()=>{assert(data.has(ref.path));data.set(ref.path,{...data.get(ref.path),...structuredClone(value)});})});
  mutations.forEach(f=>f());return result;
 }};
 return {db,data};
}
const topic=term=>({term,title:'Ověřitelná činnost',hours:2,study:0,activity:'Zkouška',skill:'[Učení]'});
const plan=(name='Zkušební předmět')=>({custom:true,grade:2,name,code:'TEST',type:'work',summary:'',link:'',year:'2026/2027',date:'',approval:'',weekly:'2',terms:['První','Druhé'],rows:[topic(0),topic(1)]});
for(const program of ['it','kb','gym'])test(program+' návrhy, vlastnictví, schválení a správce',async()=>{
 const {db,data}=memory(),a={uid:'a'},b={uid:'b'},admin={uid:'admin'};
 data.set('teachers/a',{active:true,directoryId:'t_a'});data.set('teacher_directory/t_a',{authUid:'a',active:true,name:'Učitel A'});data.set('teachers/b',{active:true});data.set('teachers/admin',{active:true,role:'admin'});
 const original={...plan(),id:'u'+randomUUID()};const key='plans/'+program+'_'+original.id;
 data.set(key,{program,plan:original,revision:1,ownerUids:['a']});
 await assert.rejects(saveDraft(db,b,{program,plan:original,baseRevision:1}),e=>e.status===403);
 const draft=await saveDraft(db,a,{program,plan:{...original,summary:'Návrh od AI'},baseRevision:1});
 assert.equal(data.get(key).plan.summary,'');assert.equal((await work(db,b)).drafts.length,0);
 await assert.rejects(reviewDraft(db,b,{...draft,action:'approve'}),e=>e.status===403);
 data.get(key).ownerUids=['b'];
 await assert.rejects(reviewDraft(db,a,{...draft,action:'approve'}),e=>e.status===403);
 data.get(key).ownerUids=['a'];
 await reviewDraft(db,admin,{...draft,action:'approve'});
 assert.equal(data.get(key).plan.summary,'Návrh od AI');assert.equal(data.get(key).revision,2);
 assert.equal([...data.keys()].filter(k=>k.startsWith('plan_history/')).length,1);
 await assert.rejects(reviewDraft(db,a,{...draft,action:'approve'}),e=>e.status===409);
 const stale=await saveDraft(db,a,{program,plan:original,baseRevision:2});
 data.get(key).revision=3;
 await assert.rejects(reviewDraft(db,a,{...stale,action:'approve'}),e=>e.status===409);
 await reviewDraft(db,a,{...stale,action:'discard'});
 const fresh=await saveDraft(db,a,{program,plan:plan('Nový od AI'),baseRevision:0});
 assert.equal((await work(db,b)).drafts.length,0);
 assert.equal([...data.keys()].filter(k=>k.startsWith('plans/')).length,1);
 await assert.rejects(reviewDraft(db,b,{...fresh,action:'approve'}),e=>e.status===403);
 await reviewDraft(db,admin,{...fresh,action:'approve'});
 const added=[...data.values()].find(r=>r.plan?.name==='Nový od AI'&&r.ownerUids);
 assert.deepEqual(added.ownerUids,['a']);
 assert.equal(added.responsibleTeacherId,'t_a');
 const subject=data.get('subject_catalog/'+added.subjectId);
 assert.deepEqual(subject.teachingTeacherIds,['t_a']);assert.equal(subject.responsibleTeacherId,'t_a');
 assert.equal(data.get('subject_plan_links/'+program+'_'+added.plan.id).subjectId,added.subjectId);
 const disallowed=plan();disallowed.ownerUids=['b'];
 await assert.rejects(saveDraft(db,a,{program,plan:disallowed,baseRevision:0}));
 data.get('teachers/a').active=false;
 await assert.rejects(work(db,a),e=>e.status===403);
});
