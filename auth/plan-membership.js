// ownerUids is maintained exclusively by server-side registry operations.
export function isGuarantor(record,uid){
 return Boolean(uid&&record?.ownerUids?.length===1&&record.ownerUids[0]===uid);
}
export function planMembership(record,subject,teachers,uid){
 const isResponsible=isGuarantor(record,uid);
 const isTaught=Boolean(uid&&subject?.teachingTeacherIds?.some(id=>teachers.get(id)?.authUid===uid));
 return {isTaught,isGuarantor:isResponsible};
}
