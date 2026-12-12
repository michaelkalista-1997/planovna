export function subjectsTaughtBy(subjects,teacherId){
 return subjects.filter(s=>Array.isArray(s.teachingTeacherIds)&&s.teachingTeacherIds.includes(teacherId));
}
export function subjectTeachingTeachers(subject,teachers){
 const index=new Map(teachers.map(t=>[t.id,t]));
 return [...new Set(subject.teachingTeacherIds||[])].map(id=>index.get(id)||{id,name:'Kontakt vyučujícího není dostupný',missing:true});
}
