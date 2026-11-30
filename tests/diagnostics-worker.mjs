// Real built Worker, synthetic local-only D1; no production requests or credentials.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
const require=createRequire(import.meta.url),wr=createRequire(require.resolve('wrangler/package.json')),{Miniflare,Log,LogLevel}=wr('miniflare');
const messages=[];class CaptureLog extends Log{constructor(){super(LogLevel.NONE)}log(...args){messages.push(args.join(' '))}error(...args){messages.push(args.join(' '))}warn(...args){messages.push(args.join(' '))}info(...args){messages.push(args.join(' '))}}
const mf=new Miniflare({modules:(await readdir('dist/server',{recursive:true})).filter(p=>p.endsWith('.js')).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:path.resolve('dist/server',p)})),modulesRoot:path.resolve('dist/server'),compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],cf:false,log:new CaptureLog(),handleRuntimeStdio(stdout,stderr){for(const stream of [stdout,stderr])stream.on('data',chunk=>messages.push(String(chunk)))}});
try{
 // No schema deliberately induces a local D1 failure in the existing repair read.
 const failed=await mf.dispatchFetch('https://test.invalid/api/hunt?profile=PRIVATE_QUERY_SENTINEL',{headers:{'x-request-id':'PRIVATE_HEADER_SENTINEL','authorization':'PRIVATE_AUTH_SENTINEL'}});
 assert.equal(failed.status,500);const body=await failed.json();assert.equal(body.error,'Noe gikk galt. Prøv igjen om litt.');assert.match(body.requestId,/^[a-f0-9-]{36}$/);assert.equal(failed.headers.get('X-Fotojakt-Request-Id'),body.requestId);
 // Console output from the Worker is captured separately from runtime startup logs.
 await new Promise(resolve=>setTimeout(resolve,50));
 const event=messages.join('').split('\n').map(x=>{const i=x.indexOf('{"event":"fotojakt.request_failed"');if(i<0)return null;try{return JSON.parse(x.slice(i))}catch{return null}}).find(Boolean);
 assert(event,'the built Worker must emit the structured diagnostic event');assert.equal(event.requestId,body.requestId);assert.equal(event.route,'/api/hunt');assert.equal(event.operation,'hunt.repair_upload');assert.equal(event.dbPhase,'first');assert.equal(event.exception.code,'D1_ERROR');assert(!JSON.stringify(event).includes('PRIVATE_'));assert(!JSON.stringify(event).includes('SELECT'));assert(!JSON.stringify(event).includes('no such table'));
 const db=await mf.getD1Database('DB');for(const migration of(await readdir('drizzle')).filter(p=>p.endsWith('.sql')).sort())for(const stmt of(await readFile('drizzle/'+migration,'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(stmt).run();
 const healthy=await mf.dispatchFetch('https://test.invalid/api/hunt');assert.equal(healthy.status,200);assert.deepEqual(await healthy.json(),{user:null});assert(healthy.headers.has('X-Fotojakt-Request-Id'));assert.notEqual(healthy.headers.get('X-Fotojakt-Request-Id'),body.requestId);
 const denied=await mf.dispatchFetch('https://test.invalid/api/hunt/upload-check?challenge=PRIVATE_QUERY_SENTINEL');assert.equal(denied.status,401);assert.deepEqual(await denied.json(),{error:'Logg inn først.'});
 console.log('PASS: isolated built Worker 500 correlation, allowlisted D1/operation diagnostics, privacy redaction, 200 recovery and 401 behavior.');
}finally{await mf.dispose()}
