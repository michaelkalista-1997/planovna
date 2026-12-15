export function inferSubjectFlags(name=''){
 const text=String(name).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 return {seminar:/(^|[^a-z])seminar([^a-z]|$)/.test(text),mvop:/(^|[^a-z])(vopm|mvop)([^a-z]|$)/.test(text)};
}
export function subjectFlags(subject){
 return subject?.flags&&typeof subject.flags==='object'?{seminar:subject.flags.seminar===true,mvop:subject.flags.mvop===true}:inferSubjectFlags(subject?.name);
}
