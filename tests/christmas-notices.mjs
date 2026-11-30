import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {activeChristmasNotice} from '../lib/christmas-notice-times.ts';
const noticeAt=s=>activeChristmasNotice(Date.parse(s))?.key;
assert.equal(noticeAt('2026-11-28T17:42:59Z'),undefined);
assert.equal(noticeAt('2026-11-28T17:43:00Z'),'christmas-2026-announcement');
assert.equal(noticeAt('2026-11-29T10:00:00Z'),undefined);
assert.equal(noticeAt('2026-11-30T16:59:59Z'),undefined);
assert.equal(noticeAt('2026-11-30T17:00:00Z'),'christmas-2026-reminder');
assert.equal(noticeAt('2026-11-30T23:00:00Z'),undefined);
const current=activeChristmasNotice();
if(!current){console.log('PASS: Oslo announcement/reminder boundaries (live-window integration not run outside campaign dates).');process.exit(0)}
const require=createRequire(import.meta.url),wr=createRequire(require.resolve('wrangler/package.json')),{Miniflare,Response:MFResponse}=wr('miniflare');
const deliveries=[];
const mf=new Miniflare({modules:(await readdir('dist/server',{recursive:true})).filter(p=>p.endsWith('.js')).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:path.resolve('dist/server',p)})),modulesRoot:path.resolve('dist/server'),compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],cf:false,bindings:{CHRISTMAS_ALBUM_ID:'test-2026-christmas'},outboundService:async req=>{assert.equal(new URL(req.url).host,'exp.host');deliveries.push(await req.json());return new MFResponse('{"data":{"status":"ok"}}',{status:200})}});
try{
 const db=await mf.getD1Database('DB');
 for(const f of (await readdir('drizzle')).filter(p=>p.endsWith('.sql')).sort())for(const s of(await readFile('drizzle/'+f,'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(s).run();
 const album='test-2026-christmas',start=Date.parse('2026-12-01T05:00:00Z');
 await db.prepare("INSERT INTO seasons(id,name,start) VALUES(?,'Julejakten',?)").bind(album,start).run();
 await db.prepare("INSERT INTO challenges(id,season,title,start,end,duration,created,daily,day,slot) VALUES('first',?,'First',?,?,1000,1,1,'2026-12-01',1)").bind(album,start,start+3600000).run();
 for(const [id,status] of [['on','approved'],['pending','pending'],['off','approved'],['blocked','blocked']]){
  await db.prepare("INSERT INTO members(id,name,email,status,joined,approved) VALUES(?,?, '',?,1,1)").bind(id,id,status).run();
  await db.prepare("INSERT INTO push_subscriptions(id,user,provider,endpoint,p256dh,auth,created,updated) VALUES(?,?,'expo',?,'','',?,?)").bind(id,id,'ExpoPushToken['+id+'abcdefghijk]',Date.now(),Date.now()).run();
 }
 await db.prepare("INSERT INTO settings(key,value) VALUES('push_disabled:off','1'),('privacy:on','{\"pushPreview\":true}')").run();
 const endpoint='https://test.invalid/api/hunt';
 await Promise.all([mf.dispatchFetch(endpoint),mf.dispatchFetch(endpoint)]);
 let accepted=[];
 for(let i=0;i<30;i++){
  accepted=(await db.prepare("SELECT subscription FROM push_deliveries WHERE kind=? AND status='sent' ORDER BY subscription").bind(current.key).all()).results;
  if(accepted.length===2)break;
  await new Promise(r=>setTimeout(r,100));
 }
 assert.deepEqual(accepted.map(r=>r.subscription),['on','pending']);
 assert.deepEqual(deliveries.map(d=>d.to).sort(),['ExpoPushToken[onabcdefghijk]','ExpoPushToken[pendingabcdefghijk]']);
 assert.equal(deliveries.find(d=>d.to.includes('[on')).title,current.title);
 assert.equal(deliveries.find(d=>d.to.includes('[pending')).title,'Foto Jakt');
 await db.prepare("UPDATE settings SET value='0' WHERE key=?").bind('push-campaign-lock:'+current.key).run();
 await mf.dispatchFetch(endpoint);
 await new Promise(r=>setTimeout(r,200));assert.equal(deliveries.length,2);
 console.log('PASS: Oslo windows, fixed push via deployed Worker entry, eligible even while closed or pending, opt-out and blocked respected, privacy previews and deduplication.');
}finally{await mf.dispose()}
