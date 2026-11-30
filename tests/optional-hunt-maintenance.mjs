// Synthetic failure injection only. No production requests or credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve('vite'))('esbuild');
const dir=await mkdtemp(tmpdir()+'/foto-maintenance-');
await build({stdin:{contents:"export * from './lib/optional-hunt-maintenance';export * from './lib/diagnostics';",resolveDir:process.cwd(),loader:'ts'},outfile:dir+'/test.mjs',bundle:true,platform:'node',format:'esm'});
const {refreshDescriptionsForRead,withRequestDiagnostics,diagnosticOperation,diagnosticDatabase}=await import(dir+'/test.mjs');
const logs=[],original=console.error;
console.error=(...args)=>logs.push(args);
test.after(async()=>{console.error=original;await rm(dir,{recursive:true,force:true})});
const request=()=>new Request('https://test.invalid/api/hunt');
const existing={id:'synthetic-hunt',details:'Ta bilde av en kopp.',started:1234,revision:7};

test('optional description read failure preserves existing data and correlated logging',async()=>{
 logs.length=0;
 const secret='PRIVATE_SQL_VALUE';
 const error=new Error('D1_ERROR: '+secret,{cause:new Error('no such column: '+secret)});
 const db=diagnosticDatabase({prepare(){return {all:async()=>{throw error}}}});
 const response=await withRequestDiagnostics(async()=>{
  await refreshDescriptionsForRead(async()=>{await db.prepare().all()});
  return Response.json(existing);
 })(request(),{});
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),existing);
 assert.equal(logs.length,1);
 const log=JSON.parse(logs[0][0]);
 assert.equal(log.event,'fotojakt.maintenance_failed');
 assert.equal(log.requestId,response.headers.get('X-Fotojakt-Request-Id'));
 assert.equal(log.operation,'hunt.word_descriptions');
 assert.equal(log.dbPhase,'all');
 assert(!JSON.stringify(log).includes(secret));
 assert.notEqual(log.status,500,'recovered maintenance is not a failed HTTP response');
});

test('successful enrichment runs once and produces no false error',async()=>{
 logs.length=0;let calls=0;
 await refreshDescriptionsForRead(async()=>{calls++});
 assert.equal(calls,1);assert.equal(logs.length,0);
});

test('mandatory report settlement still fails closed with its own phase',async()=>{
 logs.length=0;
 const db=diagnosticDatabase({batch:async()=>{throw Error('D1_ERROR: synthetic')}});
 const response=await withRequestDiagnostics(async()=>{
  await refreshDescriptionsForRead(async()=>{throw Error('D1_ERROR: optional')});
  await diagnosticOperation('hunt.reports',()=>db.batch([]));
  return Response.json(existing);
 })(request(),{});
 assert.equal(response.status,500);
 const events=logs.map(x=>JSON.parse(x[0]));
 assert.equal(events.length,2);
 assert.equal(events[1].event,'fotojakt.request_failed');
 assert.equal(events[1].operation,'hunt.reports');
 assert.equal(events[1].dbPhase,'batch');
});

test('GET opts into enrichment fallback without weakening explicit start or scheduler',async()=>{
 const route=await readFile('app/api/hunt/route.ts','utf8');
 assert.equal((route.match(/refreshDescriptionsForRead\(\(\)=>ensureWordDescriptions\(now\)\)/g)||[]).length,1);
 assert(route.includes("diagnosticOperation('hunt.reports',()=>settleReports(now))"));
 assert(route.includes('await ensureWordDescriptions();const result=await startDaily'));
 const scheduler=await readFile('lib/push.ts','utf8');
 assert(scheduler.includes('await ensureWordDescriptions(now)'));
 assert(!scheduler.includes('refreshDescriptionsForRead'));
});
