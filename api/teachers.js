import {services,identity,isAdmin} from '../auth/server.js';
export default async function handler(req,res) {
 res.setHeader('Cache-Control','no-store');
 const reply=(status,data)=>res.status(status).json(data);
 if(!['GET','POST'].includes(req.method))return reply(405,{error:'Nepovolená metoda.'});
 if(req.method==='POST'&&req.headers.origin!==process.env.PLANOVNA_ORIGIN)return reply(403,{error:'Nepovolený původ.'});
 try {
  const {db,auth}=services();let user;
  try {user=await identity(req,auth);}catch{return reply(401,{error:'Přihlaste se ověřeným školním účtem.'});}
  const adminRef=db.doc('teachers/'+user.uid);
  if(!isAdmin((await adminRef.get()).data()))return reply(403,{error:'Vyžadována role správce.'});
  if(req.method==='GET') {
   const docs=await db.collection('teachers').get();const teachers=[];
   for(const doc of docs.docs){const account=await auth.getUser(doc.id).catch(()=>null);if(account)teachers.push({uid:doc.id,email:account.email,active:doc.data().active===true});}
   return reply(200,{teachers});
  }
  const {program,id,emails,expectedOwnerUids}=req.body||{};
  if(!['it','kb','gym'].includes(program)||!/^([0-8]|u[0-9a-f-]{36})$/.test(String(id))||!Array.isArray(emails)||emails.length>30||!emails.every(e=>typeof e==='string'&&/^[^@\s]+@ssps\.cz$/i.test(e))||!Array.isArray(expectedOwnerUids)||!expectedOwnerUids.every(x=>typeof x==='string'))return reply(422,{error:'Zkontrolujte předmět a školní e-maily.'});
  const owners=[];
  for(const email of new Set(emails.map(e=>e.toLowerCase()))){const account=await auth.getUserByEmail(email).catch(()=>null);if(!account||account.disabled)return reply(422,{error:'Účet '+email+' nejdřív založte ve Firebase Authentication.'});owners.push(account.uid);}
  const ref=db.doc('plans/'+program+'_'+id);
  await db.runTransaction(async tx=>{
   const admin=await tx.get(adminRef),plan=await tx.get(ref);
   if(!isAdmin(admin.data()))throw Error('forbidden');
   if(!plan.exists)throw Error('conflict');
   const before=[...(plan.data().ownerUids||[])].sort(),expected=[...expectedOwnerUids].sort();
   if(JSON.stringify(before)!==JSON.stringify(expected))throw Error('conflict');
   tx.update(ref,{ownerUids:owners});
   for(const uid of owners)tx.set(db.doc('teachers/'+uid),{active:true},{merge:true});
  });
  return reply(200,{ownerUids:owners});
 }catch(e){return reply(e.message==='conflict'?409:e.message==='forbidden'?403:503,{error:e.message==='conflict'?'Přiřazení se mezitím změnilo. Obnovte stránku.':'Změnu se nepodařilo uložit.'});}
}
