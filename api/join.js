import {services} from '../auth/server.js';
import {requestJoin,schoolEmail} from '../auth/self-enrollment.js';

export function createJoinHandler(getServices=services,join=requestJoin){
 return async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const reply=(status,data)=>res.status(status).json(data);
  if(req.method!=='POST')return reply(405,{error:'Nepovolená metoda.'});
  if(req.headers.origin!==process.env.PLANOVNA_ORIGIN)return reply(403,{error:'Nepovolený původ.'});
  if((req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/json')return reply(415,{error:'Vyžadován formát JSON.'});
  if(Number(req.headers['content-length']||0)>1024||JSON.stringify(req.body??{}).length>1024)return reply(413,{error:'Požadavek je příliš velký.'});
  const body=req.body;
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==1||!Object.hasOwn(body,'email'))return reply(422,{error:'Zadejte školní e-mail.'});
  const email=schoolEmail(body.email);
  if(!email)return reply(422,{error:'Zadejte e-mail s doménou @ssps.cz.'});
  try{const {db,auth}=getServices();await join(db,auth,email);return reply(200,{message:'Pokud je školní schránka dostupná, přijde do ní odkaz pro nastavení hesla. Po přihlášení e-mail ještě ověřte.'});}
  catch{return reply(503,{error:'Odkaz se teď nepodařilo odeslat. Zkuste to později.'});}
 };
}
export default createJoinHandler();
