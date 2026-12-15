// Shared by the inline editor and its checks; authorization remains on the server.
export function subjectState(subject,teacher){
 if(!subject.responsibleTeacherId)return {key:'missing-teacher',label:'Chybí učitel'};
 if(!subject.planKey)return {key:'missing-plan',label:'Bez karty'};
 if(!teacher?.authUid||teacher.active===false)return {key:'waiting-account',label:'Čeká na účet'};
 return {key:'ready',label:'Připraveno'};
}
export function subjectPlanOptions(subject,subjects,plans){
 return plans.filter(p=>p.program===subject.program&&p.grade===subject.grade&&(!subject.year||!p.year||p.year===subject.year))
  .map(p=>({...p,claimedBy:subjects.find(s=>s.revision>0&&s.id!==subject.id&&s.planKey===p.key)?.name||null}));
}
export function subjectAssignmentPayload(subject,teacherId,planKey){
 return {action:'saveSubject',id:subject.id,revision:subject.revision,name:subject.name,program:subject.program,grade:subject.grade,
  year:subject.year||'',code:subject.code||'',classes:[...(subject.classes||[])],responsibleTeacherId:teacherId||null,planKey:planKey||null};
}
