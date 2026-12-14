import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {requestJoin,activateTeacher,schoolEmail} from './self-enrollment.js';
import {createJoinHandler} from '../api/join.js';
import {createActivateHandler} from '../api/activate.js';

const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,24);
function memory(){
 const records=new Map(),reads=[];
 const snap=path=>({id:path.split('/').at(-1),exists:records.has(path),data:()=>structuredClone(records.get(path))});
 const db={doc:path=>({path,get:async()=>snap(path),set:async(value)=>records.set(path,structuredClone(value))}),
  collection:name=>({where:(field,op,value)=>({path:name,field,value})}),
  runTransaction:async callback=>{
   const writes=[];const tx={get:async target=>{
    assert.equal(writes.length,0,'Firestore reads precede writes');reads.push(target.path);
    return target.field?{docs:[...records].filter(([key,data])=>key.startsWith(target.path+'/')&&data[target.field]===target.value).map(([key])=>snap(key))}:snap(target.path);
   }};
   for(const action of ['set','create','update'])tx[action]=(ref,value,options)=>writes.push({action,ref,value,options});
   const result=await callback(tx);
   for(const {action,ref,value,options} of writes){
    if(action==='create')assert(!records.has(ref.path));
    if(action==='update')assert(records.has(ref.path));
    records.set(ref.path,action==='update'||options?.merge?{...records.get(ref.path),...structuredClone(value)}:structuredClone(value));
   }
   return result;
  }};
 return{db,records,reads};
}
function response(){return{statusCode:0,headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}};}

test('sdílený odkaz založí pouze školní účet a omezuje opakované e-maily',async()=>{
 const f=memory(),accounts=new Map(),sent=[];
 const auth={getUserByEmail:async email=>{if(!accounts.has(email))throw Object.assign(Error('missing'),{code:'auth/user-not-found'});return accounts.get(email);},
  createUser:async user=>{accounts.set(user.email,{...user,uid:'u',providerData:[{providerId:'password'}]});return accounts.get(user.email);}};
 assert.equal(schoolEmail(' NAME@SSPS.CZ '),'name@ssps.cz');
 assert.equal(schoolEmail('name@ssps.cz.evil'),null);
 const send=async(_auth,email,_origin,_fetch,path)=>{sent.push({email,path});};
 await requestJoin(f.db,auth,'name@ssps.cz',send,()=>1800000000000);
 await requestJoin(f.db,auth,'name@ssps.cz',send,()=>1800000000000);
 assert.equal(sent.length,1);assert.equal(sent[0].path,'/login.html?invitation=join');
 assert.equal(accounts.get('name@ssps.cz').emailVerified,false);
 assert(accounts.get('name@ssps.cz').password.length>=32);
 assert.equal(f.records.size,2);
});

test('ověřený učitel se propojí výhradně podle e-mailu a získá jen své plány',async()=>{
 const f=memory(),email='garant@ssps.cz',teacherId='t_existing',uid='verified';
 f.records.set('teacher_email_keys/'+hash(email),{teacherId});
 f.records.set('teacher_directory/'+teacherId,{name:'Garant',email,authUid:null,active:true,revision:1});
 f.records.set('subject_catalog/s1',{responsibleTeacherId:teacherId,planKey:'it_1'});
 f.records.set('plans/it_1',{subjectId:'s1',ownerUids:[]});
 f.records.set('subject_catalog/s2',{responsibleTeacherId:'other',planKey:'it_2'});
 f.records.set('plans/it_2',{subjectId:'s2',ownerUids:['other']});
 const published=[];const user={uid,email,email_verified:true,firebase:{sign_in_provider:'password'}};
 assert.deepEqual(await activateTeacher(f.db,user,{publish:async(_db,args)=>published.push(args)}),{active:true});
 assert.deepEqual(f.records.get('plans/it_1').ownerUids,[uid]);
 assert.deepEqual(f.records.get('plans/it_2').ownerUids,['other']);
 assert.deepEqual(f.records.get('teachers/'+uid),{active:true,directoryId:teacherId,pendingEmail:null});
 assert.equal(f.records.get('teacher_directory/'+teacherId).authUid,uid);
 assert.deepEqual(published,[{teacherId}]);
 await activateTeacher(f.db,user,{publish:async()=>assert.fail('Already active')});
 assert.equal(published.length,1);
 await assert.rejects(activateTeacher(f.db,{...user,uid:'forged'},{publish:async()=>{}}),/conflict/);
  f.records.set('teachers/'+uid,{active:false,directoryId:teacherId,pendingEmail:null});
  await assert.rejects(activateTeacher(f.db,user,{publish:async()=>{}}),/conflict/);
  assert.equal(f.records.get('teachers/'+uid).active,false);
});

test('ověřená školní adresa mimo evidenci nezíská učitelská oprávnění',async()=>{
 const f=memory(),user={uid:'new',email:'new@ssps.cz',email_verified:true,firebase:{sign_in_provider:'password'}};
 await assert.rejects(activateTeacher(f.db,{...user,email_verified:false},{publish:async()=>{}}),/forbidden/);
 assert.deepEqual(await activateTeacher(f.db,user,{publish:async()=>assert.fail('Pending account cannot publish')}),{active:false});
 assert.deepEqual(f.records.get('teachers/new'),{active:false,pendingEmail:user.email});
 assert.deepEqual([...f.records.keys()].filter(k=>k.startsWith('teacher_directory/')),[]);
 assert.deepEqual([...f.records.keys()].filter(k=>k.startsWith('plans/')),[]);
});

test('veřejné API odmítá cizí doménu a účty neprozrazuje',async()=>{
 const old=process.env.PLANOVNA_ORIGIN;process.env.PLANOVNA_ORIGIN='https://planovna.example';
 try{
  const calls=[],handler=createJoinHandler(()=>({db:{},auth:{}}),async(_db,_auth,email)=>calls.push(email));
  for(const [email,status] of [['x@outside.example',422],['x@ssps.cz',200]]){
   const res=response();await handler({method:'POST',headers:{origin:process.env.PLANOVNA_ORIGIN,'content-type':'application/json'},body:{email}},res);
   assert.equal(res.statusCode,status);
  }
  assert.deepEqual(calls,['x@ssps.cz']);
  const res=response();await handler({method:'POST',headers:{origin:'https://evil.example','content-type':'application/json'},body:{email:'x@ssps.cz'}},res);
  assert.equal(res.statusCode,403);
  const protectedHandler=createActivateHandler(()=>({auth:{verifyIdToken:async()=>{throw Error('invalid');}},db:{}}));
  const denied=response();await protectedHandler({method:'POST',headers:{origin:process.env.PLANOVNA_ORIGIN}},denied);
  assert.equal(denied.statusCode,401);
 }finally{if(old===undefined)delete process.env.PLANOVNA_ORIGIN;else process.env.PLANOVNA_ORIGIN=old;}
});
