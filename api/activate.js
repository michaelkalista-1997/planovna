import {services,identity} from '../auth/server.js';
import {activateTeacher} from '../auth/self-enrollment.js';

export function createActivateHandler(getServices=services,activate=activateTeacher){
 return async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const reply=(status,data)=>res.status(status).json(data);
  if(req.method!=='POST')return reply(405,{error:'Nepovolená metoda.'});
  if(req.headers.origin!==process.env.PLANOVNA_ORIGIN)return reply(403,{error:'Nepovolený původ.'});
  try{
   const {auth,db}=getServices();let user;
   try{user=await identity(req,auth);}catch{return reply(401,{error:'Přihlaste se ověřeným školním účtem.'});}
   return reply(200,await activate(db,user));
  }
  catch(error){return reply(error.message==='forbidden'?401:error.message==='conflict'?409:503,{error:error.message==='conflict'?'Účet je propojen s jiným kontaktem. Obraťte se na správce.':'Aktivace účtu se nezdařila. Zkuste to později.'});}
 };
}
export default createActivateHandler();
