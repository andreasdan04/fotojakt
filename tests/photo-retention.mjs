import {createRequire} from 'node:module';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const require=createRequire(import.meta.url),wr=createRequire(require.resolve('wrangler/package.json')),{Miniflare}=wr('miniflare');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex'),day=86400000,now=Date.now(),version='2026-10-10.3';
const mf=new Miniflare({modules:(await readdir('dist/server',{recursive:true})).filter(p=>p.endsWith('.js')).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:path.resolve('dist/server',p)})),modulesRoot:path.resolve('dist/server'),compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_PIN:'2468'},cf:false,unsafeTriggerHandlers:true,outboundService:async()=>{throw Error('Unexpected outbound transfer')}});
try{
 const db=await mf.getD1Database('DB'),bucket=await mf.getR2Bucket('BUCKET');
 for(const file of(await readdir('drizzle')).filter(x=>x.endsWith('.sql')).sort())for(const sql of(await readFile('drizzle/'+file,'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
 const tokens={};for(const id of ['alice','bob','legacy','bulk']){const token='native-session-for-'+id+'-123456789';tokens[id]=token;await db.prepare("INSERT INTO members(id,name,email,status,joined,approved,admin) VALUES(?,?,?,'approved',1,1,0)").bind(id,id,'').run();await db.prepare('INSERT INTO login_sessions(token,user,expires) VALUES(?,?,?)').bind(hash(token),id,now+day).run();const salt='salt-'+id,key=await crypto.webcrypto.subtle.importKey('raw',Buffer.from('123456'),'PBKDF2',false,['deriveBits']),bits=await crypto.webcrypto.subtle.deriveBits({name:'PBKDF2',salt:Buffer.from(salt),iterations:100000,hash:'SHA-256'},key,256);await db.prepare('INSERT INTO local_accounts(user,login,salt,hash) VALUES(?,?,?,?)').bind(id,id,salt,Buffer.from(bits).toString('hex')).run();}
 await db.prepare("INSERT INTO seasons(id,name,start) VALUES('s','Synthetic',1)").run();
 const jpeg=await readFile('tests/fixtures/metadata.jpg');
 async function seed(id,user,age){await db.prepare('INSERT OR IGNORE INTO challenges(id,season,title,start,end,duration,created) VALUES(?,?,?,?,?,?,?)').bind(id,'s','Synthetic',1,2,1,1).run();await db.prepare('INSERT INTO submissions(id,challenge,user,key,submitted,elapsed) VALUES(?,?,?,?,?,1234)').bind(id,id,user,'photos/'+id,now-age*day).run();await bucket.put('photos/'+id,jpeg);}
 for(const [id,user,age] of [['a-old','alice',120],['a-new','alice',10],['b-old','bob',200],['legacy-old','legacy',181],['legacy-new','legacy',179]])await seed(id,user,age);
 await db.prepare("INSERT INTO bonus_reviews(submission,status,reason,updated) VALUES('a-old','approved','Synthetic decision',?)").bind(now).run();
 await db.prepare("INSERT INTO comments(id,submission,user,body,created) VALUES('comment','a-old','bob','Synthetic',?)").bind(now).run();
 await db.prepare("INSERT INTO chat_messages(id,room,user,body,created,shared_photo) VALUES('share','public','alice','',?,'a-old')").bind(now).run();
 const req=(user,url,body,origin)=>mf.dispatchFetch('https://test.invalid'+url,{method:body?'POST':'GET',headers:{...(user?{Authorization:'Bearer '+tokens[user]}:{}),...(body?{'Content-Type':'application/json'}:{}),...(origin?{origin}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const status=async user=>(await(await req(user,'/api/privacy')).json()).photoRetention;
 const choose=async(user,mode,extra={})=>{const s=await status(user);return req(user,'/api/privacy',{action:'photo-retention',mode,version,expectedRevision:s.revision,confirmExpiredCount:s.expiredCount,...extra})};
 const alice=await status('alice');assert.equal(alice.mode,'unanswered');assert.equal(alice.days,180);assert.equal(alice.chosen,false);assert.equal(alice.expiredCount,1);
 assert.equal((await req('alice','/api/privacy',{action:'photo-notice-seen'})).status,200);assert.equal((await status('alice')).noticeSeen,true);assert.equal((await status('alice')).chosen,false,'notice seen is never consent');
 assert.equal((await req(null,'/api/privacy',{action:'photo-retention',mode:'long-term',version})).status,401);
 assert.equal((await choose('alice','long-term',{version:'old'})).status,400);
 assert.equal((await req('alice','/api/privacy',{action:'photo-retention',mode:'long-term',version,expectedRevision:''},'https://evil.invalid')).status,403);
 assert.equal((await choose('alice','long-term',{user:'bob'})).status,200);assert.equal((await status('bob')).mode,'unanswered');
 const accepted=await status('alice');assert.equal(accepted.privacyNoticeSeen,false,'the new notice is pending even with earlier consent');assert.equal(accepted.nextDeletionAt,null);assert.equal(accepted.version,version);assert(accepted.recordedAt>=now);assert(accepted.revision);
 assert.equal((await choose('alice','90-days',{confirmExpiredCount:0})).status,409,'destruction requires fresh preview');
 assert.equal((await req(null,'/api/privacy',{action:'photo-notice-seen',version:'2026-11-29.3'})).status,401);
 assert.equal((await req('alice','/api/privacy',{action:'photo-notice-seen',version:'old'})).status,200);assert.equal((await status('alice')).privacyNoticeSeen,false);
 assert.equal((await req('alice','/api/privacy',{action:'photo-notice-seen',version:'2026-11-29.3'})).status,200);const aliceSeen=await status('alice');assert.equal(aliceSeen.privacyNoticeSeen,true);assert.equal(aliceSeen.revision,accepted.revision,'dismissal does not change retention');
 assert.equal((await choose('bob','long-term',{noticeVersion:'2026-11-29.3'})).status,200);assert.equal((await status('bob')).privacyNoticeSeen,true,'explicit confirmation records the notice');
 assert.equal((await req('legacy','/api/privacy',{action:'photo-notice-seen',version:'2026-11-29.3'})).status,200);assert.equal((await status('legacy')).chosen,false,'dismissal without previous choice is not consent or refusal');

 await db.prepare("INSERT INTO settings(key,value) VALUES('photo-retention:legacy',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify({renewedAt:now-170*day})).run();
 const tick=async()=>{await db.prepare("DELETE FROM settings WHERE key='privacy-cleanup'").run();const r=await mf.dispatchFetch('http://localhost/cdn-cgi/handler/scheduled?cron=17+*+*+*+*');assert.equal(r.status,200);};
 await tick();assert(await bucket.get('photos/a-old'));assert(await bucket.get('photos/b-old'),'long-term is protected');assert(await bucket.get('photos/legacy-old'),'legacy renewal is respected');
 assert.equal((await choose('alice','90-days')).status,200);
 assert.equal((await status('alice')).privacyNoticeSeen,true,'changing retention afterward preserves notice acknowledgement');
 const ledger=await db.prepare("SELECT key,elapsed,valid FROM submissions WHERE id='a-old'").first();assert.deepEqual(ledger,{key:'',elapsed:1234,valid:1});assert.equal((await db.prepare("SELECT status FROM bonus_reviews WHERE submission='a-old'").first()).status,'approved','bonus points retained');
 assert.equal(await bucket.get('photos/a-old'),null);assert(await bucket.get('photos/a-new'));assert.equal(await db.prepare("SELECT id FROM comments WHERE id='comment'").first(),null);assert.equal((await db.prepare("SELECT shared_photo FROM chat_messages WHERE id='share'").first()).shared_photo,null);
 assert.equal((await req('alice','/api/photo/a-old')).status,404);assert.equal((await req('alice','/api/chat/photo/share')).status,404);
 assert.equal((await req('alice','/api/privacy',{action:'photo-retention',mode:'long-term',version,expectedRevision:accepted.revision})).status,409,'stale consent cannot overwrite withdrawal');
 const history=await db.prepare("SELECT value FROM settings WHERE key LIKE 'photo-consent:alice:%'").all();assert.equal(history.results.length,2);assert(history.results.every(r=>JSON.parse(r.value).consentText.length>100));
 // Two stale clients cannot both overwrite the current choice.
 const raceStatus=await status('bob'),raceBody={action:'photo-retention',mode:'long-term',version,expectedRevision:raceStatus.revision};
 const race=await Promise.all([req('bob','/api/privacy',raceBody),req('bob','/api/privacy',raceBody)]);assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 // Simulate restoring an old DB row and media object: journal blocks access and replay removes it.
 assert(await bucket.get('privacy-erased/'+hash('photos/a-old')));
 await db.prepare("UPDATE submissions SET key='photos/a-old' WHERE id='a-old'").run();await bucket.put('photos/a-old',jpeg);
 assert.equal((await choose('alice','long-term')).status,200);
 assert.equal((await req('alice','/api/photo/a-old')).status,404,'restored media stays denied even after renewed consent');
 await tick();assert.equal(await bucket.get('photos/a-old'),null);assert.equal((await db.prepare("SELECT key FROM submissions WHERE id='a-old'").first()).key,'');
 // Bulk job is bounded, authenticated, durable and prevents access to queued media.
 for(let i=0;i<53;i++)await seed('bulk-'+String(i).padStart(2,'0'),'bulk',2);
 assert.equal((await req('alice','/api/privacy',{action:'delete-photo',id:'b-old',confirm:true})).status,404);
 assert.equal((await req('bulk','/api/privacy',{action:'delete-all-photos',pin:'000000',confirm:'SLETT BILDER'})).status,403);
 const deleted=await req('bulk','/api/privacy',{action:'delete-all-photos',pin:'123456',confirm:'SLETT BILDER'});assert.equal(deleted.status,200,JSON.stringify(await deleted.clone().json()));
 const pending=await status('bulk');assert.equal(pending.deletionRequest.pending,3);assert.equal((await req('bulk','/api/photo/bulk-52')).status,404);
 await tick();assert.equal((await status('bulk')).count,0);assert.equal((await db.prepare("SELECT COUNT(*) n FROM submissions WHERE user='bulk'").first()).n,53);
 assert.equal((await choose('alice','90-days')).status,200);await db.prepare("UPDATE submissions SET submitted=? WHERE id='a-new'").bind(now-91*day).run();await tick();assert.equal(await bucket.get('photos/a-new'),null);assert(await bucket.get('photos/b-old'));
 const list=await(await req('alice','/api/privacy?photos=1')).json();assert.equal(list.photos.length,0);
 assert.equal((await req('alice','/api/privacy',{action:'renew-photos',accept:true})).status,409,'old clients cannot revive old policy');
 // The owner's existing login can reauthenticate even without a player PIN account.
 tokens.owner='owner-native-session-1234567890';await db.prepare("INSERT INTO members(id,name,email,status,joined,approved,admin) VALUES('owner','Owner','','approved',1,1,1)").run();
 await db.prepare('INSERT INTO login_sessions(token,user,expires) VALUES(?,?,?)').bind(hash(tokens.owner),'owner',now+day).run();await db.prepare("INSERT INTO settings(key,value) VALUES('owner','owner')").run();
 assert.equal((await req('owner','/api/privacy',{action:'delete-all-photos',pin:'0000',confirm:'SLETT BILDER'})).status,403);
 assert.equal((await req('owner','/api/privacy',{action:'delete-all-photos',pin:'2468',confirm:'SLETT BILDER'})).status,200);
 console.log('PASS: native authorization, consent history/CAS, legacy migration, 90-day/indefinite retention, PIN bulk queue, media erasure, score/bonus preservation and restore protection');
}finally{await mf.dispose()}
