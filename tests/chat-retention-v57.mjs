import {createRequire} from 'node:module';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{Miniflare}=createRequire(require.resolve('wrangler/package.json'))('miniflare');
const root=path.resolve('dist/server');
const mf=new Miniflare({modules:(await readdir(root,{recursive:true})).filter(p=>p.endsWith('.js')).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:path.join(root,p)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],cf:false,unsafeTriggerHandlers:true,outboundService:async()=>{throw Error('Unexpected outbound request')}});
try{
 const db=await mf.getD1Database('DB'),bucket=await mf.getR2Bucket('BUCKET');
 for(const file of(await readdir('drizzle')).filter(x=>x.endsWith('.sql')).sort())for(const sql of(await readFile('drizzle/'+file,'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
 async function req(url,body,token){return mf.dispatchFetch('https://test.invalid'+url,{method:body?'POST':'GET',headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})})}
 const register=await req('/api/auth',{action:'register',name:'Synthetic Player',username:'synthetic',pin:'123456',installed:true,ageConfirmed:true,privacyVersion:'2026-10-06.1',client:'native'});
 assert.equal(register.status,200);
 const {token}=await register.json(),u=await db.prepare("SELECT id FROM members WHERE username='synthetic'").first();
 await db.prepare("UPDATE members SET approved=1,status='approved' WHERE id=?").bind(u.id).run();
 const choice=enabled=>({action:'chat-retention',enabled,confirm:true,version:'2026-11-29.1'});
 let status=(await(await req('/api/privacy',null,token)).json()).chatRetention;assert.equal(status.enabled,false);
 assert.equal((await req('/api/privacy',choice(true))).status,401);
 assert.equal((await req('/api/privacy',{...choice(true),confirm:false},token)).status,400);
 const on=await req('/api/privacy',choice(true),token);assert.equal(on.status,200);status=(await on.json()).chatRetention;assert.equal(status.enabled,true);assert(status.since>0);
 assert.equal((await(await req('/api/privacy',choice(true),token)).json()).chatRetention.since,status.since);
 const old=Date.now()-100*86400000;
 await db.prepare('UPDATE settings SET value=? WHERE key=?').bind(String(old), 'chat-retention:'+u.id).run();
 const other='different-player';
 await db.prepare("INSERT INTO members(id,name,email,username,joined,approved,status) VALUES(?,?,?,?,?,1,'approved')").bind(other,'Another Player','other@synthetic.invalid','different',old-1).run();
 await db.prepare("INSERT INTO groups(id,name,owner,created) VALUES('group-1','Synthetic group',?,?)").bind(u.id,old-1).run();
 const keep=['new-dm','new-group','recent'],expired=['old-dm','public-post','staff-post','other-sender'];
 for(const [id,room,user,created] of [
  ['new-dm','dm:'+u.id+':'+other,u.id,old+1000],['new-group','group-1',u.id,old+1000],['old-dm','dm:'+u.id+':'+other,u.id,old-1000],
  ['public-post','public',u.id,old+1000],['staff-post','staff:judges',u.id,old+1000],['other-sender','group-1',other,old+1000],['recent','public',u.id,Date.now()]
 ]){
  await db.prepare("INSERT INTO chat_messages(id,room,user,body,created) VALUES(?,?,?,'Synthetic text',?)").bind(id,room,user,created).run();
  await db.prepare("INSERT INTO chat_attachments(id,room,user,message,key,name,mime,size,digest,created) VALUES(?,?,?,?,?,'synthetic.jpg','image/jpeg',3,'test-digest',?)").bind('a-'+id,room,user,id,'chat/'+id,created).run();
  await bucket.put('chat/'+id,new Uint8Array([1,2,3]));
  // No need for legacy metadata cleanup in this retention test.
  await db.prepare('INSERT INTO settings(key,value) VALUES (?,?)').bind('metadata-cleaned:chat/'+id,'1').run();
 }
 async function tick(){const r=await mf.dispatchFetch('http://localhost/cdn-cgi/handler/scheduled?cron=17+*+*+*+*');assert.equal(r.status,200,await r.clone().text());}
 async function exists(id,expected){assert.equal(Boolean(await db.prepare('SELECT 1 FROM chat_messages WHERE id=?').bind(id).first()),expected,id+' message');assert.equal(Boolean(await db.prepare('SELECT 1 FROM chat_attachments WHERE message=?').bind(id).first()),expected,id+' attachment');assert.equal(Boolean(await bucket.head('chat/'+id)),expected,id+' bytes');}
 await tick();
 for(const id of keep)await exists(id,true);
 for(const id of expired)await exists(id,false);
 assert.equal((await req('/api/privacy',choice(false),token)).status,200);
 await db.prepare("DELETE FROM settings WHERE key='privacy-cleanup'").run();
 await tick();await exists('new-dm',false);await exists('new-group',false);await exists('recent',true);
 assert.equal((await(await req('/api/privacy',null,token)).json()).chatRetention.enabled,false);
 console.log('Chat retention: explicit opt-in, sender/room/date scope, withdrawal, and attachment deletion verified');
}finally{await mf.dispose()}
