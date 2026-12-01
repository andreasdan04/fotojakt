import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {seedStaffAcceptance} from './helpers/staff.mjs';

const require=createRequire(import.meta.url),{Miniflare}=createRequire(require.resolve('wrangler/package.json'))('miniflare');
const root=path.resolve('dist/server');
const modules=(await readdir(root,{recursive:true})).filter(x=>x.endsWith('.js')).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0)
 .map(x=>({type:'ESModule',path:path.join(root,x)}));
const mf=new Miniflare({modules,modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],cf:false});
const W='2026-11-29.3',now=Date.now(),hash=v=>createHash('sha256').update(v).digest('hex');
const base='https://test.invalid',api='/api/photo-wall';
const media=id=>api+'/media/'+id;
const interactions=id=>api+'?interactions='+id;
const comment=(id,text='Fint bilde!')=>({action:'comment',id,text,public:true});
const request=(url,who,body,headers={})=>mf.dispatchFetch(base+url,{
 method:body?'POST':'GET',
 headers:{...(who?{cookie:'hunt_login='+who+'; hunt_admin=admin-'+who}:{}),...(body?{'Content-Type':'application/json',origin:base}:{}),...headers},
 ...(body?{body:JSON.stringify(body)}:{})
});
const payload=async(url=api,who,body)=>{const r=await request(url,who,body);assert.equal(r.status,200,await r.clone().text());return r.json()};
const status=async(expected,url,who,body,headers)=>{const r=await request(url,who,body,headers);assert.equal(r.status,expected,await r.clone().text());return r;};
const privacy=(mode='public')=>({action:'privacy',mode,version:W,confirmed:mode==='public'});
// Fixture metadata segments precede the scan. Preserve the JPEG pixel stream while removing those segments.
const dirty=await readFile(new URL('./fixtures/metadata.jpg',import.meta.url));
let pos=2;const segments=[dirty.subarray(0,2)];
while(pos<dirty.length&&dirty[pos]===255&&dirty[pos+1]!==218){
 const marker=dirty[pos+1],end=pos+2+dirty.readUInt16BE(pos+2);
 if(!(marker>=224&&marker<=239)&&marker!==254)segments.push(dirty.subarray(pos,end));
 pos=end;
}
const clean=Buffer.concat([...segments,dirty.subarray(pos,dirty.indexOf(Buffer.from([255,217]),pos)+2)]);
assert(clean.length<dirty.length,'fixture actually contains metadata');
try{
 const db=await mf.getD1Database('DB'),bucket=await mf.getR2Bucket('BUCKET');
 for(const file of (await readdir('drizzle')).filter(x=>x.endsWith('.sql')).sort())for(const sql of(await readFile('drizzle/'+file,'utf8')).split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean))await db.prepare(sql).run();
 const run=(sql,...args)=>db.prepare(sql).bind(...args).run();
 const one=(sql,...args)=>db.prepare(sql).bind(...args).first();
 for(const [id,username,role] of [['owner','owner',1],['alice','alice.visor',0],['friend','friend',0],['group','group',0],['outside','outside',0],['pending','pending',0]]){
  await run("INSERT INTO members(id,username,name,email,status,joined,approved,admin) VALUES(?,?,?,?,'approved',1,1,?)",id,username,id+' PERSONVERN',id+'@secret.invalid',role);
  await run('INSERT INTO login_sessions(token,user,expires) VALUES(?,?,?)',hash(id),id,now+86400000);
 }
 await run("INSERT INTO settings(key,value) VALUES('owner','owner')");
 await run("INSERT INTO sessions(token,user,expires) VALUES(?,?,?)",hash('admin-owner'),'owner',now+86400000);
 await seedStaffAcceptance(db,'owner',now);
 await run("INSERT INTO settings(key,value) VALUES('profile:alice',?)",JSON.stringify({bio:'BIO HEMMELIG',showFriendCount:true}));
 await run("INSERT INTO friendships(a,b,requester,status,created) VALUES('alice','friend','alice','accepted',?),('alice','pending','pending','pending',?)",now,now);
 await run("INSERT INTO groups(id,name,owner,created) VALUES('g1','Hemmelig gruppe','alice',?)",now);
 await run("INSERT INTO group_members(group_id,user,joined) VALUES('g1','alice',?),('g1','group',?)",now,now);
 await run("INSERT INTO seasons(id,name,start,end) VALUES('season','Sesong',?,?)",now-86400000*150,now-100);
 for(const [id,end] of [['one',now-10000],['two',now-8000],['dirty',now-6000],['expired',now-86400000*100+3600000],['active',now+3600000]]){
  await run("INSERT INTO challenges(id,season,title,details,start,end,duration,created,daily) VALUES(?,'season','Jaktord hemmelig','test',?,?,3600000,?,1)",id,end-3600000,end,end-3600000);
  const key='photos/private-key-'+id;
  await run("INSERT INTO submissions(id,challenge,user,key,submitted,elapsed,valid,caption) VALUES(?,?,'alice',?,?,1234,1,'BILDETEKST HEMMELIG')",id,id,key,id==='expired'?now-86400000*100:now-120000);
  await bucket.put(key,id==='dirty'?dirty:clean);
  if(id!=='dirty')await run('INSERT INTO settings(key,value) VALUES(?,?)','metadata-cleaned:'+key,String(now));
 }
 await run("INSERT INTO avatars(user,key,updated) VALUES('alice','avatars/alice',?)",now);
 await bucket.put('avatars/alice',clean);
 await run("INSERT INTO comments(id,submission,user,body,created) VALUES('cm','one','alice','KOMMENTAR HEMMELIG',?)",now);

 const page=await status(200,'/bildevegg');const html=await page.text();
 assert.match(html,/offentlig bildevegg/i);assert.match(html,/noindex/);
 assert.deepEqual((await payload()).items,[]);
 await status(401,api+'?mine=1');await status(401,api+'?preferences=1');await status(401,api,undefined,privacy());
 await status(404,media('one'));await status(401,'/api/photo/one');
 for(const who of ['friend','group']){assert.equal((await payload('/api/hunt?profile=alice',who)).profile.name,'alice PERSONVERN');await status(200,'/api/photo/one',who);await status(200,'/api/avatar/alice',who);}
 for(const who of ['outside','pending']){
  const profile=await payload('/api/hunt?profile=alice',who);
  assert.equal(profile.profile.name,'alice.visor');assert.equal(profile.profile.settings,null);assert.equal(profile.profile.avatarVersion,null);assert.deepEqual(profile.photos,[]);assert.deepEqual(profile.badges,[]);assert.equal(profile.achievements,null);
  await status(403,'/api/photo/one',who);await status(404,'/api/avatar/alice',who);
 }
 assert.equal((await payload('/api/social?q=PERSONVERN','outside')).users.length,0);
 assert.deepEqual((await payload('/api/social?q=alice.visor','outside')).users,[{id:'alice',name:'alice.visor',username:'alice.visor',avatarVersion:null}]);
 const pending=(await payload('/api/social','pending')).friends.find(f=>f.id==='alice');assert.equal(pending.name,'alice.visor');assert.equal(pending.avatarVersion,null);

 const previousProfile='12345678-1234-4234-8234-123456789abc';
 assert.deepEqual(await payload(api+'?preferences=1','alice'),{mode:'private',chosen:false,version:W,profile:null});
 await status(403,api,'alice',privacy(),{origin:'https://untrusted.invalid'});
 await run("INSERT INTO settings(key,value) VALUES('wall-choice:alice',?),('wall-post:one',?)",JSON.stringify({mode:'public',profile:previousProfile,version:'2026-11-29.1',chosenAt:now}),JSON.stringify({photoKey:'photos/private-key-one',publishedAt:now}));
 assert.equal((await payload(api+'?preferences=1','alice')).chosen,false,'a previous version requires renewed choice');
 assert.deepEqual((await payload()).items,[],'former per-photo consent does not expose the existing archive');
 assert.equal((await payload(api+'?bruker='+previousProfile)).account,null);
 await status(404,media('one'));
 await status(400,api,'alice',{...privacy(),version:'2026-11-29.1'});
 await status(400,api,'alice',{...privacy(),confirmed:false});
 assert.deepEqual((await payload()).items,[]);
 // Archive-only consent must not widen to titles, elapsed, or UGC.
 await run("UPDATE settings SET value=? WHERE key='wall-choice:alice'",JSON.stringify({mode:'public',profile:previousProfile,version:'2026-11-29.2',chosenAt:now,confirmed:true}));
 const older=await payload(api+'?preferences=1','alice');
 assert.equal(older.mode,'public');assert.equal(older.chosen,false);assert.equal(older.version,W);
 const archived=(await payload()).items.find(x=>x.id==='one');
 assert.deepEqual(Object.keys(archived).sort(),['id','interactive','profile','username']);
 assert.equal(archived.interactive,false);
 assert.deepEqual(await payload(interactions('one'),'outside'),{comments:[],reactions:[],canPost:false});
 await status(409,api,'outside',comment('one'));
 await status(400,api,'alice',{...privacy(),version:'2026-11-29.2'});
 const saved=await payload(api,'alice',privacy());
 assert.equal(saved.mode,'public');assert.equal(saved.chosen,true);assert.equal(saved.profile,previousProfile);
 assert.equal((await payload(api+'?preferences=1','alice')).chosen,true,'choice persists across a fresh request');
 assert.deepEqual((await payload()).items.map(x=>x.id).sort(),['expired','one','two'],'all safe retained photos from closed hunts appear without individual publishing');
 assert.equal(await one("SELECT value FROM settings WHERE key='wall-post:one'"),null,'legacy per-image marker retired');
 await status(410,api+'?mine=1','outside');await status(410,api,'alice',{action:'publish',id:'dirty'});
 await status(404,media('active'));await status(404,media('dirty'));
 const inApp=api+'?view=app';
 const ownPreview=(await payload(inApp,'alice')).ownPending;
 assert.deepEqual(ownPreview.map(({id})=>id),['active'],'only own valid submission appears while the hunt is active');
 assert.equal(ownPreview[0].title,'Jaktord hemmelig');
 assert.equal(ownPreview[0].elapsed,1234);
 for(const who of ['friend','group','outside']) {
  const preview=(await payload(inApp,who)).ownPending;
  assert.deepEqual(preview,[]);
 }
 assert.equal((await payload(inApp)).ownPending,undefined);
 assert.equal((await payload(api+'?view=app&bruker='+saved.profile,'alice')).ownPending,undefined);
 await status(200,'/api/photo/active','alice');
 await status(404,media('active'),'alice');await status(404,media('active'),'friend');
 const early={action:'early-sharing',enabled:true,version:'2026-12-01.1'};
 await status(401,api,undefined,early);
 await status(409,api,'outside',early);
 await status(400,api,'alice',{...early,version:'old'});
 // Submission receipt unlocks this hunt only and doesn't require a public viewer profile.
 await run("INSERT INTO submissions(id,challenge,user,key,submitted,elapsed,valid) VALUES('viewer-receipt','active','friend','photos/test-viewer',?,2222,1)",now);
 assert(!(await payload(inApp,'friend')).items.some(x=>x.id==='active'),'legacy public consent waits until close');
 assert.equal((await payload(api,'alice',early)).earlySharing,true);
 const unlocked=(await payload(inApp,'friend')).items.find(x=>x.id==='active');
 assert.equal(unlocked.active,true);assert.equal(unlocked.interactive,true);
 assert.equal(unlocked.mine,undefined);
 assert.equal((await payload(inApp,'alice')).items.find(x=>x.id==='active').mine,true);
 assert((await payload(api+'?bruker='+saved.profile,'friend')).items.some(x=>x.id==='active'));
 assert(!(await payload(inApp,'group')).items.some(x=>x.id==='active'));
 assert(!(await payload()).items.some(x=>x.id==='active'));
 assert.equal((await payload(inApp,'group')).nextCloseAt,now+3600000);
 assert.deepEqual(Buffer.from(await (await status(200,media('active'),'friend')).arrayBuffer()),clean);
 await status(404,media('active'),'group');await status(404,media('active'));
 assert.equal((await payload(interactions('active'),'friend')).canPost,true);
 await payload(api,'friend',comment('active','Syntetisk tidlig kommentar'));
 await payload(api,'friend',{action:'reaction',id:'active',emoji:'📸'});
 const earlyThread=await payload(interactions('active'),'alice');
 assert.equal(earlyThread.comments[0].text,'Syntetisk tidlig kommentar');
 assert.equal(earlyThread.comments[0].canDelete,true);
 assert.deepEqual(earlyThread.reactions,[{emoji:'📸',count:1,mine:false}]);
 await status(404,interactions('active'),'group');await status(404,interactions('active'));
 await status(409,api,'group',comment('active'));await status(401,api,undefined,comment('active'));
 await status(409,api,'group',{action:'reaction',id:'active',emoji:'📸'});
 await status(409,api,'group',{action:'report-comment',id:'active',comment:earlyThread.comments[0].id,reason:'Skal sperres'});
 assert.equal((await payload(api,'alice',{...early,enabled:false})).earlySharing,undefined);
 await status(404,media('active'),'friend');
 await status(404,interactions('active'),'friend');
 await status(409,api,'friend',comment('active'));
 await run("DELETE FROM submissions WHERE id='viewer-receipt'");

 await run("UPDATE challenges SET start=?,end=? WHERE id='active'",now-7200000,now-1000);
 assert.deepEqual((await payload(inApp,'alice')).ownPending,[]);
 assert((await payload()).items.some(x=>x.id==='active'));
 await status(200,media('active'));
 assert.equal((await payload(interactions('active'))).comments[0].text,'Syntetisk tidlig kommentar');
 assert.deepEqual((await payload(interactions('active'))).reactions,[{emoji:'📸',count:1,mine:false}]);
 await run("UPDATE challenges SET start=?,end=? WHERE id='active'",now,now+3600000);

 const list=await payload(api+'?bruker='+saved.profile),row=list.items.find(x=>x.id==='one');
 assert.deepEqual(Object.keys(row).sort(),['day','elapsed','id','interactive','profile','title','username']);
 assert.equal(row.title,'Jaktord hemmelig');assert.equal(row.elapsed,1234);assert.equal(row.interactive,true);assert.match(row.day,/^\d{4}-\d{2}-\d{2}$/);
 assert.deepEqual(list.account,{username:'alice.visor',profile:previousProfile});
 assert.equal(row.username,'alice.visor');assert.equal(row.id,'one');
 assert.match(row.profile,/^[a-f0-9-]{36}$/);
 await status(404,api+'?bruker=alice.visor');
 const reader=await payload(api,'friend',privacy());
 assert.deepEqual(await payload(api+'?bruker='+reader.profile),{account:{username:'friend',profile:reader.profile},items:[],next:null,signedIn:false},'public account is visible by link even without pictures');

 let image=await status(200,media('one'));
 assert.match(image.headers.get('cache-control'),/no-store/);
 assert.match(image.headers.get('x-robots-tag'),/noimageindex/);
 assert.deepEqual(Buffer.from(await image.arrayBuffer()),clean);
 await status(403,'/api/photo/one','outside');
 assert.deepEqual(await payload(interactions('one')),{comments:[],reactions:[],canPost:false},'private comments must never reach the public wall');
 assert.equal((await payload(interactions('one'),'outside')).canPost,true,'a private account can choose to comment in public');
 await status(401,api,undefined,comment('one'));
 await status(400,api,'outside',{...comment('one'),public:false});
 await status(409,api,'outside',comment('active'));
 await status(400,api,'outside',comment('one','a'.repeat(401)));
 await payload(api,'outside',comment('one'));
 const initial=await payload(interactions('one'));
 assert.deepEqual(initial.comments,[{id:initial.comments[0].id,text:'Fint bilde!',username:'outside',mine:false,canDelete:false}]);
 const cid=initial.comments[0].id;
 assert.equal((await payload(interactions('one'),'outside')).comments[0].mine,true);
 assert.equal((await payload(interactions('one'),'alice')).comments[0].canDelete,true);
 const deleteComment={action:'delete-comment',id:'one',comment:cid};
 await status(404,api,'friend',deleteComment);
 const reportComment={action:'report-comment',id:'one',comment:cid,reason:'Syntetisk kommentar'};
 await status(409,api,'outside',reportComment);
 await payload(api,'friend',reportComment);
 const report=(await one("SELECT id,status FROM photo_admin_reports WHERE submission='one' AND reporter='friend'"));
 assert.equal(report.status,'open');
 const reference=JSON.parse((await one("SELECT value FROM settings WHERE key=?",'wall-report:'+report.id)).value);
 assert.equal(reference.comment,cid);
 await status(403,'/api/photo-reports','outside');
 const staffReport=(await payload('/api/photo-reports','owner')).reports.find(x=>x.reportId===report.id);
 assert.equal(staffReport.wallComment,cid);assert.equal(staffReport.wallCommentText,'Fint bilde!');
 for(const privateField of ['caption','note','details','start','user'])assert(!Object.hasOwn(staffReport,privateField));
 await payload(api,'alice',deleteComment);
 assert.deepEqual((await payload(interactions('one'))).comments,[]);
 assert.equal((await one("SELECT status FROM photo_admin_reports WHERE id=?",report.id)).status,'resolved');
 await payload(api,'outside',comment('two','Syntetisk moderering'));
 const staffComment=(await payload(interactions('two'))).comments[0].id;
 await status(403,api,'outside',{action:'moderate-comment',id:'two',comment:staffComment});
 await payload(api,'owner',{action:'moderate-comment',id:'two',comment:staffComment});
 assert.deepEqual((await payload(interactions('two'))).comments,[]);
 await status(400,api,'outside',{action:'reaction',id:'one',emoji:'X'});
 await payload(api,'outside',{action:'reaction',id:'one',emoji:'❤️'});
 await payload(api,'outside',{action:'reaction',id:'one',emoji:'👍'});
 await payload(api,'friend',{action:'reaction',id:'one',emoji:'👍'});
 assert.deepEqual((await payload(interactions('one'))).reactions,[{emoji:'👍',count:2,mine:false}]);
 assert.deepEqual((await payload(interactions('one'),'outside')).reactions,[{emoji:'👍',count:2,mine:true}]);
 await payload(api,'outside',{action:'reaction',id:'one',emoji:null});
 assert.deepEqual((await payload(interactions('one'))).reactions,[{emoji:'👍',count:1,mine:false}]);
 assert.equal(await one("SELECT count(*) n FROM comments WHERE submission='one'").then(r=>r.n),1);
 assert.equal(await one("SELECT count(*) n FROM reactions WHERE submission='one'").then(r=>r.n),0);
 await payload(api,'outside',{action:'report',id:'one',reason:'Brudd på personvern'});
 assert.match((await one("SELECT reason FROM photo_admin_reports WHERE submission='one' AND reporter='outside'")).reason,/Offentlig bildevegg/);
 await status(409,api,'outside',{action:'report',id:'one',reason:'Duplikat'});
 await status(403,api,'outside',{action:'moderate',id:'one'});
 await payload(api,'outside',{action:'hide',id:'one'});
 assert.deepEqual((await payload(api,'outside')).items,[]);
 assert.equal((await payload(api+'?bruker='+saved.profile,'outside')).account,null);
 await status(404,media('one'),'outside');
 await status(200,media('one'));
 const hidden=(await payload(api+'?hidden=1','outside')).items;
 assert.equal(hidden[0].username,'alice.visor');
 await payload(api,'outside',{action:'unhide',id:hidden[0].id});
 await status(200,media('one'),'outside');
 await payload(api,'owner',{action:'moderate',id:'one'});
 assert.equal((await one("SELECT status FROM photo_admin_reports WHERE submission='one' AND reporter='outside'")).status,'resolved');
 await status(404,media('one'));
 assert.deepEqual(await one("SELECT valid,elapsed FROM submissions WHERE id='one'"),{valid:1,elapsed:1234},'public moderation must not change private scores');
 await status(200,'/api/photo/one','friend');

 await run("UPDATE members SET status='blocked' WHERE id='alice'");
 await status(404,media('two'));assert.deepEqual((await payload()).items,[]);
 await run("UPDATE members SET status='approved' WHERE id='alice'");
 await payload(api,'outside',comment('two','Skal kunne fjernes selv når bildet er privat.'));
 const ownDelete=(await payload(interactions('two'),'outside')).comments[0].id;
 await payload(api,'outside',{action:'reaction',id:'two',emoji:'📸'});
 await payload(api,'alice',{...privacy('private'),version:'2026-11-29.1'});
 await status(404,interactions('two'),'outside');
 await payload(api,'outside',{action:'delete-comment',id:'two',comment:ownDelete});
 await payload(api,'outside',{action:'reaction',id:'two',emoji:null});
 assert.equal((await payload(api+'?preferences=1','alice')).mode,'private');
 await status(404,media('two'));assert.deepEqual((await payload()).items,[]);
 assert.equal((await payload(api+'?bruker='+saved.profile)).account,null);
 await payload(api,'alice',privacy());await status(200,media('two'));
 assert.deepEqual((await payload(interactions('two'))).comments,[]);assert.deepEqual((await payload(interactions('two'))).reactions,[]);
 await status(404,media('one'),'friend');
 await run("UPDATE submissions SET valid=0 WHERE id='two'");
 await status(404,media('two'));assert(!(await payload()).items.some(x=>x.id==='two'));
 await run("UPDATE submissions SET valid=1 WHERE id='two'");
 await status(200,media('two'));
 await status(200,media('expired'));
 await run("INSERT INTO settings(key,value) VALUES('photo-retention:alice',?)",JSON.stringify({mode:'90-days'}));
 await status(404,media('expired'));assert(!(await payload()).items.some(x=>x.id==='expired'));
 // Reproduce old uploads without a marker: public reads and other people's
 // repair requests must not expose them, and privacy choices still win.
 const repair={action:'refresh-archive'};
 await status(401,api,undefined,repair);
 assert.deepEqual(await payload(api,'outside',repair),{recovered:0,more:false});
 await status(404,media('dirty'));
 await payload(api,'alice',privacy('private'));
 assert.deepEqual(await payload(api,'alice',repair),{recovered:0,more:false});
 await payload(api,'alice',privacy());
 assert.deepEqual(await payload(api,'alice',repair),{recovered:1,more:false});
 assert.deepEqual(await payload(api,'alice',repair),{recovered:0,more:false});
 const repaired=await status(200,media('dirty'));
 assert.deepEqual(Buffer.from(await repaired.arrayBuffer()),clean);
 assert.deepEqual(Buffer.from(await (await bucket.get('photos/private-key-dirty')).arrayBuffer()),clean);
 await status(404,media('active'));await status(404,media('one'),'friend');
 assert.deepEqual(await one("SELECT valid,elapsed FROM submissions WHERE id='dirty'"),{valid:1,elapsed:1234});
 // API deletion takes effect for listing, bytes and public interactions, not score.
 await payload(api,'outside',comment('two','Blir slettet med bildet'));
 await payload(api,'outside',{action:'reaction',id:'two',emoji:'🔥'});
 const deletingComment=(await payload(interactions('two'))).comments[0].id;
 await payload(api,'pending',{action:'report-comment',id:'two',comment:deletingComment,reason:'Syntetisk sletterapport'});
 await payload('/api/privacy','alice',{action:'delete-photo',id:'two',confirm:true});
 await status(404,media('two'));
 assert.equal((await one("SELECT count(*) n FROM settings WHERE key GLOB 'wall-comment:two:*' OR key GLOB 'wall-reaction:two:*' OR (key GLOB 'wall-report:*' AND json_extract(value,'$.photo')='two')")).n,0);
 assert.deepEqual(await one("SELECT key,valid,elapsed FROM submissions WHERE id='two'"),{key:'',valid:1,elapsed:1234});
 // Opaque pagination never exposes precise archived submission/capture dates.
 for(let i=0;i<20;i++){
  const id='page-'+i,key='photos/'+id;
  await run("INSERT INTO challenges(id,season,title,details,start,end,duration,created,daily) SELECT ?,season,title,details,start,end,duration,created,daily FROM challenges WHERE id='one'",id);
  await run("INSERT INTO submissions(id,challenge,user,key,submitted,elapsed,valid) VALUES(?,?,'alice',?,?,1234,1)",id,id,key,now-60000+i);
  await run("INSERT INTO settings(key,value) VALUES(?,?)",'metadata-cleaned:'+key,String(now));
 }
 const first=await payload(api+'?bruker='+saved.profile);
 assert.equal(first.items.length,18);assert.equal(first.next,'page-2');
 const second=await payload(api+'?bruker='+saved.profile+'&before='+first.next);
 assert.deepEqual(second.items.map(x=>x.id),['page-1','page-0','dirty']);
 assert.equal(second.next,null);
 console.log('PASS: public wall route/robots, private-by-default choice and scoped discovery, group/friend bytes, separate archived and interactive consent, public timer and segregated comment/reaction CRUD, scoped moderation, reporting/hiding/staff moderation, revoke/block/retention/deletion without changing scores.');
}finally{await mf.dispose()}
