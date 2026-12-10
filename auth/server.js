import {getApps,initializeApp,cert} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {allowedTeacher} from './policy.js';
export function services() {
  const app=getApps()[0]||initializeApp({credential:cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),projectId:'planovna-a6290'});
  return {auth:getAuth(app),db:getFirestore(app)};
}
export async function identity(req,auth) {
  const token=(req.headers.cookie||'').split(/;\s*/).find(x=>x.startsWith('planovna_session='))?.slice(17);
  const user=await auth.verifyIdToken(token||'',true);
  if(!allowedTeacher(user))throw Error('forbidden');
  return user;
}
export const isAdmin=profile=>profile?.active===true&&profile.role==='admin';
