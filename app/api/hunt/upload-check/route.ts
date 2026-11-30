import {member,one,json,wrap,str} from '@/lib/server';
export const dynamic='force-dynamic';
// Only the queue owner and current revision are needed before transmitting a
// private photo. Do not run gallery, leaderboard or maintenance work here.
export const GET=wrap(async(req:Request)=>{
 const m=await member(),id=str(new URL(req.url).searchParams.get('challenge'),100);
 const challenge=await one('SELECT c.id,c.revision FROM challenges c WHERE c.id=? AND c.start<=?',id,Date.now());
 return json({user:{id:m.id},challenges:challenge?[challenge]:[]});
});
