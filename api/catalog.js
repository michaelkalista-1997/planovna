import {services} from '../auth/server.js';
import {readCatalog,publicCatalog,backupCatalog,boundedRead} from '../auth/catalog.js';
export function createCatalogHandler(getServices=services){return async function handler(req,res){
 if(!['GET','HEAD'].includes(req.method))return res.status(405).json({error:'Nepovolená metoda.'});
 let result;
 try{const db=getServices().db;result=publicCatalog(await boundedRead(db,()=>readCatalog(db)));}
 catch{result=await backupCatalog();}
 // This endpoint always returns public records, regardless of cookies.
 res.setHeader('Cache-Control','public, max-age=30');
 res.setHeader('Vercel-CDN-Cache-Control',result.degraded?'public, s-maxage=30':'public, s-maxage=60, stale-while-revalidate=300');
 return res.status(200).json(result);
};}
export default createCatalogHandler();
