import {currentUser} from '@/lib/auth';
import {publicWallMedia} from '@/lib/photo-wall';
import {wrap} from '@/lib/server';
export const dynamic='force-dynamic';
export const GET=wrap(async(_request,ctx)=>{
 const {id}=await ctx.params,viewer=await currentUser();
 const file=await publicWallMedia(id,viewer?.userId||null);
 return new Response(file.body,{headers:{
  'Content-Type':'image/jpeg','Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, noimageindex','Content-Security-Policy':"default-src 'none'",'Cross-Origin-Resource-Policy':'same-origin'
 }});
});
