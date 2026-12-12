import {subjectInfoForPlan} from '../auth/registry-server.js';
import {services,isAdmin} from '../auth/server.js';
import {allowedTeacher} from '../auth/policy.js';
import {validateRecord} from '../auth/plans.js';
import {isGuarantor,planMembership} from '../auth/plan-membership.js';
import {preparePlanRegistration} from '../auth/plan-registration.js';
import {readCatalog,backupCatalog,publishSavedPlan,boundedRead} from '../auth/catalog.js';
export function createPlansHandler(getServices=services,loadCatalog=readCatalog) {
  return async function handler(req,res) {
    res.setHeader('Cache-Control','no-store');
    const reply=(status,data)=>res.status(status).json(data);
    if(!['GET','PUT'].includes(req.method))return reply(405,{error:'Nepovolená metoda.'});
    if(process.env.FIRESTORE_PLANS_ENABLED!=='true')return req.method==='GET'?reply(200,{enabled:false}):reply(503,{error:'Ukládání plánů zatím není nakonfigurováno.'});
    if(req.method==='PUT'&&req.headers.origin!==process.env.PLANOVNA_ORIGIN)return reply(403,{error:'Nepovolený původ požadavku.'});
    try {
      const {auth,db}=getServices();
      const token=(req.headers.cookie||'').split(/;\s*/).find(x=>x.startsWith('planovna_session='))?.slice(17);
      let user=null,profile=null;
      if(token) {
        try {const candidate=await auth.verifyIdToken(token,true);if(allowedTeacher(candidate))user=candidate;} catch {}
      }
      if(user)profile=(await (req.method==='GET'?boundedRead(db,()=>db.doc('teachers/'+user.uid).get()):db.doc('teachers/'+user.uid).get())).data();
      const active=profile?.active===true;
      const admin=active&&isAdmin(profile);
      if(req.method==='GET') {
        const {records,subjects,teachers}=await boundedRead(db,()=>loadCatalog(db));
        return reply(200,{...(active?{uid:user.uid}:{}),role:admin?'admin':active?'teacher':'visitor',records:records.map(data=>{
          const record=validateRecord(data);
          return {program:record.program,plan:record.plan,revision:record.revision,subjectInfo:subjectInfoForPlan(data,subjects,teachers,admin),
            ...(active&&!admin?planMembership(data,subjects.get(data.subjectId),teachers,user.uid):{}),
            ...(admin?{ownerUids:data.ownerUids||[]}:{}),canEdit:active&&(admin||isGuarantor(data,user.uid))};
        })});
      }
      if(!user)return reply(401,{error:'Přihlaste se ověřeným školním účtem.'});
      if(!active)return reply(403,{error:'Správce musí aktivovat učitelský účet.'});
      let input;
      try {input=validateRecord(req.body);}catch{return reply(422,{error:'Zkontrolujte údaje, ročník, identifikátor a hodiny plánu.'});}
      const {program,plan,revision}=input;
      const result=await writePlan(db,user,input);
      const published=await publishSavedPlan(db,program,plan.id);
      return reply(200,{...result,published});
    }catch(e){
      if(req.method==='GET')return reply(200,await backupCatalog());
      return reply(e.message==='forbidden'||e.message==='unlinked-teacher'?403:e.message==='conflict'?409:503,{error:e.message==='forbidden'?'Tento předmět může upravit pouze garant nebo správce.':e.message==='unlinked-teacher'?'Správce musí nejprve propojit váš účet s evidencí učitelů.':e.message==='conflict'?'Plán se mezitím změnil. Obnovte stránku.':'Živá databáze je dočasně nedostupná. Změny nebyly uloženy. Zkuste to později.'});
    }
  }
}
export default createPlansHandler();

export async function writePlan(db,user,{program,plan,revision}) {
  const ref=db.doc("plans/"+program+"_"+plan.id);
  return db.runTransaction(async tx=>{
      const teacher=await tx.get(db.doc('teachers/'+user.uid));
      const old=await tx.get(ref);
      if(!teacher.exists||teacher.data().active!==true)throw new Error('forbidden');
      if(old.exists) {
        if(!isAdmin(teacher.data())&&!isGuarantor(old.data(),user.uid))throw new Error('forbidden');
        if(old.data().revision!==revision)throw new Error('conflict');
        tx.update(ref,{plan,revision:revision+1});
      } else {
        if(revision!==0||plan.custom!==true)throw new Error('conflict');
        const registration=await preparePlanRegistration(db,tx,user.uid,teacher.data(),program,plan);
        tx.create(ref,{program,plan,revision:1,...registration.metadata});
        registration.commit();
      }
      return {revision:revision+1};
  });
}
