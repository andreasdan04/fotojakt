import {currentUser,limit} from '@/lib/auth';
import {member,admin,origin,wrap,json,fail,str,one} from '@/lib/server';
import {wallPreferences,setWallPreferences,setEarlyWallSharing,publicWall,ownPendingWall,refreshOwnWall,reportWallPhoto,hideWallAuthor,unhideWallAuthor,hiddenWallAuthors,moderateWallPhoto,wallInteractions,addWallComment,deleteWallComment,setWallReaction,reportWallComment} from '@/lib/photo-wall';

export const dynamic='force-dynamic';
export const GET=wrap(async(req:Request)=>{
 const q=new URL(req.url).searchParams;
 if(q.get('preferences')==='1')return json(await wallPreferences((await member()).id));
 if(q.get('mine')==='1'){await member();fail('Individuell deling er erstattet av kontovalget.',410);}
 if(q.get('hidden')==='1')return json({items:await hiddenWallAuthors((await member()).id)});
 const u=await currentUser(),viewer=u?await one("SELECT id FROM members WHERE id=? AND status='approved'",u.userId):null;
 const interaction=q.get('interactions');
 if(interaction!==null)return json(await wallInteractions(interaction,viewer?.id||null));
 const profile=q.get('bruker'),before=q.get('before'),now=Date.now();
 const appWall=q.get('view')==='app'&&!profile&&!before;
 const [page,ownPending,closing]=await Promise.all([
  publicWall(viewer?.id||null,profile,before,now),
  viewer&&appWall?ownPendingWall(viewer.id,now):null,
  appWall?one('SELECT MIN(end) end FROM challenges WHERE start>0 AND start<=? AND end>?',now,now):null
 ]);
 return json({...page,signedIn:!!viewer,...(ownPending?{ownPending}:{}),...(closing?.end?{nextCloseAt:Number(closing.end)}:{})});
});
export const POST=wrap(async(req:Request)=>{
 origin(req);
 if(!req.headers.get('content-type')?.startsWith('application/json'))fail('Bruk JSON.');
 if(Number(req.headers.get('content-length')||0)>4096)fail('Forespørselen er for stor.',413);
 const m=await member(),b=await req.json() as any;
 if(b?.action==='early-sharing'&&b.enabled===false)return json(await setEarlyWallSharing(m.id,false,b.version));
 if(b?.action==='privacy'&&b.mode==='private')return json(await setWallPreferences(m.id,b.mode,b.version));
 if(b?.action==='unpublish'||b?.action==='publish')fail('Oppdater appen. Velg privat for å fjerne bildene dine fra veggen.',410);
 // Withdrawal and own deletion must still work after a rate cap or unpublish.
 if(b?.action==='delete-comment'){await deleteWallComment(b.id,b.comment,m.id);return json({ok:true})}
 if(b?.action==='reaction'&&b.emoji===null){await setWallReaction(b.id,m.id,null);return json({ok:true})}
 await limit(req,'photo-wall:'+m.id,75);
 switch(b?.action){
  case 'early-sharing':return json(await setEarlyWallSharing(m.id,b.enabled,b.version));
  case 'refresh-archive':await limit(req,'wall-archive-refresh:'+m.id,12);return json(await refreshOwnWall(m.id));
  case 'comment':await limit(req,'wall-comment:'+m.id,12);await addWallComment(b.id,m.id,str(b.text,400),b.public);break;
  case 'reaction':await setWallReaction(b.id,m.id,b.emoji);break;
  case 'report-comment':await limit(req,'wall-report:'+m.id,10);await reportWallComment(b.id,b.comment,m.id,str(b.reason,240));break;
  case 'moderate-comment':await admin(req);await deleteWallComment(b.id,b.comment,null);break;
  case 'moderate':await admin(req);await moderateWallPhoto(b.id);break;
  case 'privacy':return json(await setWallPreferences(m.id,b.mode,b.version,b.confirmed));
  case 'report':await reportWallPhoto(m.id,b.id,str(b.reason,240));break;
  case 'hide':await hideWallAuthor(m.id,b.id);break;
  case 'unhide':await unhideWallAuthor(m.id,b.id);break;
  default:fail('Ukjent handling.');
 }
 return json({ok:true});
});
