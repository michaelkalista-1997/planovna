import {createHash,randomBytes} from 'node:crypto';
import {sendPasswordSetupEmail} from './invitation-mail.js';
import {publishRegistryChange,invalidateCatalog} from './catalog.js';

export const schoolEmail=value=>typeof value==='string'&&value.length<=254&&
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@ssps\.cz$/i.test(value.trim())?value.trim().toLowerCase():null;
const hash=value=>createHash('sha256').update(value).digest('hex').slice(0,24);

// The public link creates an account with an unknown random password. The only
// way to finish setup is the Firebase link delivered to the school mailbox.
export async function requestJoin(db,auth,email,send=sendPasswordSetupEmail,now=Date.now){
 const time=now(),hour=Math.floor(time/3600000),bucket=db.doc('registry_limits/self_join'),
  address=db.doc('registry_limits/self_join_'+hash(email));
 let allowed=false;
 await db.runTransaction(async tx=>{
  const global=(await tx.get(bucket)).data(),personal=(await tx.get(address)).data();
  const count=global?.hour===hour?global.count:0;
  if(count>=30||personal?.last&&time-personal.last<600000)return;
  tx.set(bucket,{hour,count:count+1});tx.set(address,{last:time});allowed=true;
 });
 if(!allowed)return;
 let account;
 try{account=await auth.getUserByEmail(email);}catch(error){if(error.code!=='auth/user-not-found')throw error;}
 if(!account){
  try{account=await auth.createUser({email,emailVerified:false,password:randomBytes(32).toString('base64url')});}
  catch(error){if(error.code!=='auth/email-already-exists')throw error;account=await auth.getUserByEmail(email);}
 }
 if(account.disabled||account.providerData?.length&&!account.providerData.some(provider=>provider.providerId==='password'))return;
 await send(auth,email,process.env.PLANOVNA_ORIGIN,fetch,'/login.html?invitation=join');
}

// Called only after Firebase has verified ownership of the @ssps.cz mailbox.
// A school address alone does not establish that its owner is a teacher:
// only an existing admin-maintained roster email can activate a profile.
export async function activateTeacher(db,user,{publish=publishRegistryChange}={}){
 const email=schoolEmail(user.email);
 if(!email||user.email_verified!==true||user.firebase?.sign_in_provider!=='password')throw Error('forbidden');
 const profileRef=db.doc('teachers/'+user.uid),emailRef=db.doc('teacher_email_keys/'+hash(email)),uidRef=db.doc('teacher_uid_links/'+hash(user.uid));
 let teacherId,changed=false,active=false;
 await db.runTransaction(async tx=>{
  const profile=(await tx.get(profileRef)).data(),byEmail=(await tx.get(emailRef)).data(),byUid=(await tx.get(uidRef)).data();
  if(profile?.active===false&&profile.pendingEmail!==email)throw Error('conflict');
  teacherId=byEmail?.teacherId||byUid?.teacherId||null;
  if(!teacherId){
   if(profile?.active===true){active=true;return;}
   tx.set(profileRef,{active:false,pendingEmail:email},{merge:true});
   return;
  }
  if(byUid?.teacherId&&byUid.teacherId!==teacherId||profile?.directoryId&&profile.directoryId!==teacherId)throw Error('conflict');
  const teacherRef=db.doc('teacher_directory/'+teacherId),teacher=(await tx.get(teacherRef)).data();
  if(teacher&&(teacher.email!==email||teacher.authUid&&teacher.authUid!==user.uid||teacher.active===false))throw Error('conflict');
  if(profile?.active===true&&profile.directoryId===teacherId&&teacher?.authUid===user.uid){active=true;return;}
  const subjects=await tx.get(db.collection('subject_catalog').where('responsibleTeacherId','==',teacherId));
  if(subjects.docs.length>200)throw Error('too-many-subjects');
  const plans=[];
  for(const doc of subjects.docs)if(doc.data().planKey){
   const ref=db.doc('plans/'+doc.data().planKey),record=await tx.get(ref);
   if(!record.exists||record.data().subjectId!==doc.id)throw Error('conflict');
   plans.push(ref);
  }
  if(!teacher)throw Error('conflict');
  if(teacher.authUid!==user.uid)tx.update(teacherRef,{authUid:user.uid,revision:(teacher.revision||0)+1,updatedAt:new Date().toISOString()});
  tx.set(emailRef,{teacherId});tx.set(uidRef,{teacherId});
  tx.set(profileRef,{active:true,directoryId:teacherId,pendingEmail:null},{merge:true});
  for(const ref of plans)tx.update(ref,{ownerUids:[user.uid],responsibleTeacherId:teacherId});
  changed=true;active=true;
 });
 if(changed)try{await publish(db,{teacherId});}catch{await invalidateCatalog(db).catch(()=>{});}
 return{active};
}
