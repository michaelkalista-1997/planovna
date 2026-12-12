import {initializeApp,cert} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {getAuth} from 'firebase-admin/auth';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {validateRecord} from '../auth/plans.js';
initializeApp({credential:cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),projectId:'planovna-a6290'});
const db=getFirestore(),[action,...args]=process.argv.slice(2);
if(action==='import') {
  const records=JSON.parse(await readFile(args[0]||'plans.json','utf8')).map(validateRecord);
  const sources=await Promise.all(['skill-data.js','source.js','plans.js'].map(name=>readFile(new URL('../'+name,import.meta.url),'utf8')));
  const defaults=vm.runInNewContext(sources.join('\n')+'\n;seed');
  const keys=new Set(records.map(r=>r.program+'/'+r.plan.id));
  for(const plan of defaults)if(!keys.has('it/'+plan.id))records.push(validateRecord({program:'it',plan,revision:1}));
  for(const record of records)await db.runTransaction(async tx=>{
    const ref=db.doc('plans/'+record.program+'_'+record.plan.id);
    if(!(await tx.get(ref)).exists)tx.create(ref,{program:record.program,plan:record.plan,revision:record.revision||1,ownerUids:[]});
  });
  console.log('Import dokončen. Existující plány zachovány.');
} else if(action==='teacher') {
  const user=await getAuth().getUserByEmail(args[0]);
  if(!/^[^@\s]+@ssps\.cz$/i.test(user.email))throw new Error('Vyžadována školní adresa.');
  await db.doc('teachers/'+user.uid).set({active:args[1]!=='disable'});
  console.log('Učitelský účet aktualizován.');
} else if(action==='assign') {
  const [program,id,...emails]=args;
  if(!['it','kb','gym'].includes(program)||!/^([0-8]|u[0-9a-f-]{36})$/.test(id))throw new Error('Neplatný předmět.');
  const owners=[];
  for(const email of emails){const user=await getAuth().getUserByEmail(email);if(!/^[^@\s]+@ssps\.cz$/i.test(user.email))throw new Error('Vyžadována školní adresa.');owners.push(user.uid);}
  await db.doc('plans/'+program+'_'+id).update({ownerUids:owners});
  console.log('Odpovědní učitelé aktualizováni.');
} else throw new Error('Použijte import [soubor], teacher email [disable] nebo assign obor id email...');
