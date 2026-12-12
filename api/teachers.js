export const maxDuration=300;
import {services,identity,isAdmin} from '../auth/server.js';
import {sendPasswordSetupEmail} from '../auth/invitation-mail.js';
import {readCatalog,refreshCatalog,publishRegistryChange,invalidateCatalog} from '../auth/catalog.js';
import {RegistryError,listRegistry,saveTeacher,saveSubject,inviteTeacher,previewTeachingImport,importTeachingCsv,setSubjectFlags,synchronizeSubjectCards} from '../auth/registry-server.js';
export function createTeachersHandler(getServices=services,sendEmail=sendPasswordSetupEmail){
 return async function handler(req,res){
  let publicationDb;
  res.setHeader('Cache-Control','no-store');const reply=async(status,data)=>{
   if(status===200&&req.method==='POST'&&publicationDb&&['setSubjectFlags','syncSubjectCards','saveTeacher','saveSubject','inviteTeacher','importCsv'].includes(req.body?.action)){
    try{
     const action=req.body.action;
     const updated=action==='saveSubject'||action==='setSubjectFlags'?await publishRegistryChange(publicationDb,{subjectId:data.subject?.id||req.body.id}):
      action==='saveTeacher'||action==='inviteTeacher'?await publishRegistryChange(publicationDb,{teacherId:data.teacher.id}):false;
     if(!updated)await refreshCatalog(publicationDb);
    }catch{await invalidateCatalog(publicationDb);data.publicationWarning='Změna je uložená, ale zveřejnění katalogu se nepodařilo. Zkuste obnovit přehled později.';}
   }
   return res.status(status).json(data);
  };
  if(!['GET','POST'].includes(req.method))return reply(405,{error:'Nepovolená metoda.'});
  if(req.method==='POST'){
   if(req.headers.origin!==process.env.PLANOVNA_ORIGIN)return reply(403,{error:'Nepovolený původ.'});
   if((req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/json')return reply(415,{error:'Vyžadován formát JSON.'});
   if(Number(req.headers['content-length']||0)>400000||JSON.stringify(req.body??{}).length>400000)return reply(413,{error:'Import je příliš velký.'});
  }
  try{
   const {db,auth}=getServices();publicationDb=db;let user;
   try{user=await identity(req,auth);}catch{return reply(401,{error:'Přihlaste se ověřeným školním účtem.'});}
   if(!isAdmin((await db.doc('teachers/'+user.uid).get()).data()))return reply(403,{error:'Vyžadována role správce.'});
   if(req.method==='GET')return reply(200,await listRegistry(db,await readCatalog(db)));
   const {action,...args}=req.body||{};
   switch(action){
    case 'setSubjectFlags':return reply(200,await setSubjectFlags(db,user,args));
    case 'syncSubjectCards':if(Object.keys(args).length)return reply(422,{error:'Neplatná pole požadavku.'});return reply(200,await synchronizeSubjectCards(db,user));
    case 'saveTeacher':return reply(200,await saveTeacher(db,auth,user,args));
    case 'saveSubject':return reply(200,await saveSubject(db,user,args));
    case 'inviteTeacher':return reply(200,await inviteTeacher(db,auth,user,args,email=>sendEmail(auth,email)));
    case 'previewImport':return reply(200,await previewTeachingImport(db,user,args));
    case 'importCsv':return reply(200,await importTeachingCsv(db,user,args));
    default:return reply(422,{error:'Neznámá operace evidence. Obnovte stránku.'});
   }
  }catch(e){return reply(e instanceof RegistryError?e.status:503,{error:e instanceof RegistryError?e.message:'Evidenci se nepodařilo načíst nebo uložit. Zkuste to později.'});}
 };
}
export default createTeachersHandler();
