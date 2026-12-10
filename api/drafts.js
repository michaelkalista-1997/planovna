import {services,identity} from '../auth/server.js';
import {work,saveDraft,reviewDraft,DraftError} from '../auth/drafts-server.js';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 const reply=(status,data)=>res.status(status).json(data);
 if(process.env.FIRESTORE_PLANS_ENABLED!=='true')return reply(503,{error:'Návrhy nejsou nyní dostupné.'});
 if(!['GET','POST','PUT'].includes(req.method))return reply(405,{error:'Nepovolená metoda.'});
 if(req.method!=='GET'&&(req.headers.origin!==process.env.PLANOVNA_ORIGIN||!req.headers['content-type']?.startsWith('application/json')))return reply(403,{error:'Rozhodnutí potvrďte přímo v Plánovně.'});
 try {
  const {db,auth}=services();let user;
  try{user=await identity(req,auth);}catch{return reply(401,{error:'Přihlaste se ověřeným školním účtem.'});}
  if(req.method==='GET')return reply(200,await work(db,user));
  if(JSON.stringify(req.body).length>400000)return reply(413,{error:'Návrh je příliš rozsáhlý.'});
  return reply(200,await (req.method==='POST'?reviewDraft(db,user,req.body):saveDraft(db,user,req.body)));
 }catch(error){return reply(error instanceof DraftError?error.status:503,{error:error instanceof DraftError?error.message:'Návrhy nyní nejsou dostupné.'});}
}
