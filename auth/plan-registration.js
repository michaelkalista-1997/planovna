import {subjectFlags} from './subject-flags.js';

// Read everything before the caller queues any transaction writes. Registration
// and plan creation commit together, including when approving a new AI draft.
export async function preparePlanRegistration(db,tx,uid,profile,program,plan){
 const directoryId=profile?.directoryId;
 if(!directoryId||profile.active!==true)throw new Error('unlinked-teacher');
 const person=(await tx.get(db.doc('teacher_directory/'+directoryId))).data();
 if(!person||person.authUid!==uid||person.active===false)throw new Error('unlinked-teacher');
 const key=program+'_'+plan.id,subjectId='plan_'+key;
 const subjectRef=db.doc('subject_catalog/'+subjectId),linkRef=db.doc('subject_plan_links/'+key);
 const subject=await tx.get(subjectRef),link=await tx.get(linkRef);
 if(subject.exists||link.exists&&link.data()?.subjectId)throw new Error('conflict');
 const metadata={subjectId,responsibleTeacherId:directoryId,ownerUids:[uid]};
 return {metadata,commit(){
  tx.create(subjectRef,{name:plan.name,program,grade:plan.grade,year:plan.year||'',code:plan.code||'',classes:[],
   flags:subjectFlags(plan),candidateTeacherIds:[],teachingTeacherIds:[directoryId],teachingSource:'creator',
   responsibleTeacherId:directoryId,planKey:key,revision:1,source:'creator',updatedAt:new Date().toISOString()});
  tx.set(linkRef,{subjectId});
 }};
}
