import {getApps,initializeApp,cert} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {allowedTeacher} from '../auth/policy.js';
import {validateRecord} from '../auth/plans.js';
function services() {
  const app=getApps()[0]||initializeApp({credential:cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),projectId:'planovna-a6290'});
  return {auth:getAuth(app),db:getFirestore(app)};
}
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  const reply=(status,data)=>res.status(status).json(data);
  if(!['GET','PUT'].includes(req.method))return reply(405,{error:'Nepovolená metoda.'});
  if(process.env.FIRESTORE_PLANS_ENABLED!=='true')return req.method==='GET'?reply(200,{enabled:false}):reply(503,{error:'Ukládání plánů zatím není nakonfigurováno.'});
  if(req.method==='PUT'&&req.headers.origin!==process.env.PLANOVNA_ORIGIN)return reply(403,{error:'Nepovolený původ požadavku.'});
  try {
    const {auth,db}=services();
    const token=(req.headers.cookie||'').split(/;\s*/).find(x=>x.startsWith('planovna_session='))?.slice(17);
    let user;
    try {user=await auth.verifyIdToken(token||'',true);}catch{return reply(401,{error:'Přihlášení vypršelo.'});}
    if(!allowedTeacher(user))return reply(403,{error:'Použijte ověřený školní e-mail @ssps.cz.'});
    const profile=await db.doc('teachers/'+user.uid).get();
    if(!profile.exists||profile.data().active!==true)return reply(403,{error:'Správce musí aktivovat učitelský účet.'});
    if(req.method==='GET') {
      const docs=await db.collection('plans').get();
      return reply(200,{uid:user.uid,records:docs.docs.map(d=>{
        const data=d.data();
        return {...validateRecord(data),canEdit:data.ownerUids?.includes(user.uid)===true};
      })});
    }
    let input;
    try {input=validateRecord(req.body);}catch{return reply(422,{error:'Zkontrolujte údaje, ročník, identifikátor a hodiny plánu.'});}
    const {program,plan,revision}=input;
    const result=await writePlan(db,user,input);
    return reply(200,result);
  }catch(e){return reply(e.message==='forbidden'?403:e.message==='conflict'?409:503,{error:e.message==='forbidden'?'Tento předmět nemáte přiřazený.':e.message==='conflict'?'Plán se mezitím změnil. Obnovte stránku.':'Databáze nyní není dostupná.'});}
}

export async function writePlan(db,user,{program,plan,revision}) {
  const ref=db.doc("plans/"+program+"_"+plan.id);
  return db.runTransaction(async tx=>{
      const teacher=await tx.get(db.doc('teachers/'+user.uid));
      const old=await tx.get(ref);
      if(!teacher.exists||teacher.data().active!==true)throw new Error('forbidden');
      if(old.exists) {
        if(!old.data().ownerUids?.includes(user.uid))throw new Error('forbidden');
        if(old.data().revision!==revision)throw new Error('conflict');
        tx.update(ref,{plan,revision:revision+1});
      } else {
        if(revision!==0||plan.custom!==true)throw new Error('conflict');
        tx.create(ref,{program,plan,revision:1,ownerUids:[user.uid]});
      }
      return {revision:revision+1};
  });
}
