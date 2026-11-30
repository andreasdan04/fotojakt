import {createRequire} from 'node:module';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const require=createRequire(import.meta.url),wr=createRequire(require.resolve('wrangler/package.json')),{Miniflare}=wr('miniflare');
const mf=new Miniflare({modules:(await readdir('dist/server',{recursive:true})).filter(p=>p.endsWith('.js')).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:path.resolve('dist/server',p)})),modulesRoot:path.resolve('dist/server'),compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],cf:false,bindings:{CHRISTMAS_ALBUM_ID:'test-2026-christmas',CHRISTMAS_MOTIFS_JSON:JSON.stringify(Array.from({length:24},(_,i)=>['Prøvemotiv '+(i+1)+' A','Prøvemotiv '+(i+1)+' B']))},outboundService:()=>{throw Error('Christmas plan does not require an external request')}});
try{
 const db=await mf.getD1Database('DB');
 for(const f of (await readdir('drizzle')).filter(p=>p.endsWith('.sql')).sort())for(const s of(await readFile('drizzle/'+f,'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(s).run();
 const album='test-2026-christmas';
 await db.prepare("INSERT INTO seasons(id,name,start,daily,first_day,last_day) VALUES(?,'Julejakten',?,1,'2026-12-01','2026-12-24'),('other','Another album',?,1,'2026-11-20','2026-11-20')").bind(album,Date.parse('2026-12-01T05:00:00Z'),Date.now()-3600000).run();
 for(let n=1;n<=24;n++)for(const slot of [1,2]){
  const day='2026-12-'+String(n).padStart(2,'0'), start=Date.parse(day+(slot===1?'T05:00:00Z':'T13:00:00Z')),end=Date.parse(day+(slot===1?'T16:00:00Z':'T23:00:00Z'));
  await db.prepare('INSERT INTO challenges(id,season,title,details,start,end,duration,created,daily,day,slot,revision) VALUES(?,?,?,?,?,?,?,?,1,?,?,7)').bind(day+'-'+slot,album,'Old '+n+' '+slot,'Old hint',start,end,end-start,1,day,slot).run();
 }
 await db.prepare("INSERT INTO challenges(id,season,title,details,start,end,duration,created,daily,day,slot) VALUES('unrelated','other','Other album word','Other hint',11,22,11,1,1,'2026-11-20',1)").run();
 await db.prepare("INSERT INTO challenges(id,season,title,details,start,end,duration,created,day) VALUES('lightning:test',?,'Unchanged lightning','Lightning hint',11,22,11,1,'2026-12-24')").bind(album).run();
 await db.prepare("INSERT INTO starts(challenge,user,started) VALUES('2026-12-02-1','player',1)").run();
 const datesQ='SELECT id,start,end,duration,revision FROM challenges ORDER BY id';
 const timings=(await db.prepare(datesQ).all()).results;
 const endpoint='https://test.invalid/api/hunt';
 const anon=await mf.dispatchFetch(endpoint);
 assert.equal(anon.status,200);assert.deepEqual(await anon.json(),{user:null});
 const actual=(await db.prepare('SELECT id,title,details FROM challenges ORDER BY id').all()).results;
 const title=id=>actual.find(r=>r.id===id)?.title;
 if(Date.now()<Date.parse('2026-12-01T05:00:00Z')){
  assert.equal(title('2026-12-01-1'),'Prøvemotiv 1 A');assert.equal(title('2026-12-02-1'),'Old 2 1','an existing attempt forbids updating a hunt');
  assert.equal(title('2026-12-24-1'),'Prøvemotiv 24 A');assert.equal(title('2026-12-24-2'),'Prøvemotiv 24 B');
  assert.equal(new Set(actual.filter(r=>r.id.startsWith('2026-12')).map(r=>r.title)).size,48);
  await db.prepare("UPDATE challenges SET title='Owner override' WHERE id='2026-12-23-1'").run();
  await mf.dispatchFetch(endpoint);
  assert.equal((await db.prepare("SELECT title FROM challenges WHERE id='2026-12-23-1'").first()).title,'Owner override','apply happens only once');
 }
 assert.equal(title('unrelated'),'Other album word');assert.equal(title('lightning:test'),'Unchanged lightning');
 assert.deepEqual((await db.prepare(datesQ).all()).results,timings,'no time or revision changes');
 await db.prepare("INSERT INTO members(id,name,email,status,joined,approved) VALUES('player','Player','','approved',1,1)").run();
 await db.prepare('INSERT INTO login_sessions(token,user,expires) VALUES(?,?,?)').bind(createHash('sha256').update('player').digest('hex'),'player',Date.now()+3600000).run();
 const signed=await mf.dispatchFetch(endpoint+'?season='+album,{headers:{cookie:'hunt_login=player'}});
 assert.equal(signed.status,200);const json=await signed.text();
 if(Date.now()<Date.parse('2026-12-24T05:00:00Z')){assert(!json.includes('Prøvemotiv 24 A'));assert(!json.includes('Prøvemotiv 24 B'))}
 console.log('PASS: existing Christmas album only, synthetic Christmas Eve, unchanged slots/Lightning, existing attempts protected, no future word leak or external request.');
}finally{await mf.dispose()}
