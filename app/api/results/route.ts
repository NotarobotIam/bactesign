import {env} from 'cloudflare:workers';import {validateCultureMedium} from '../../../lib/culture-media';import {getCurrentUser,signInRequired} from '../../../lib/current-user';
import {EIS_METHOD,validateResult} from '../../../lib/result-shape';
export async function GET(req:Request){const user=await getCurrentUser(req);if(!user)return signInRequired();try {const r=await env.DB!.prepare('SELECT id, created, payload FROM results WHERE user_id = ? ORDER BY created DESC LIMIT 500').bind(user.id).all();return Response.json(r.results.map((x:any)=>({...JSON.parse(x.payload),id:x.id,created:x.created})));}catch{return Response.json({error:'Database unavailable'},{status:503});}}
export async function POST(req:Request){
  const user=await getCurrentUser(req);if(!user)return signInRequired();
  try{
    const p:any=await req.json();
    const mediumError=validateCultureMedium(p);if(mediumError)return Response.json({error:mediumError},{status:400});
    const shapeError=validateResult(p);if(shapeError)return Response.json({error:shapeError},{status:400});
    const id=crypto.randomUUID(),created=new Date().toISOString();
    // An impedance reading names no molecule, so nothing is added to the library for it.
    if(p.method===EIS_METHOD){
      await env.DB!.prepare('INSERT INTO results (id,created,payload,user_id) VALUES (?,?,?,?)').bind(id,created,JSON.stringify(p),user.id).run();
      return Response.json({id,created,...p});
    }
    const moleculeName=p.molecule.trim();
    const moleculeRecord={name:moleculeName,kind:p.kind||'Other',stage:'Testing',identifier:'',target:'',source:'',notes:'Created from a reviewed plate analysis.'};
    await env.DB!.batch([
      env.DB!.prepare('INSERT INTO results (id,created,payload,user_id) VALUES (?,?,?,?)').bind(id,created,JSON.stringify(p),user.id),
      env.DB!.prepare('INSERT OR IGNORE INTO molecules (id,name_key,created,updated,payload) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),moleculeName.toLowerCase().replace(/\s+/g,' '),created,created,JSON.stringify(moleculeRecord)),
    ]);
    return Response.json({id,created,...p});
  }catch{return Response.json({error:'Could not save result'},{status:503});}
}
