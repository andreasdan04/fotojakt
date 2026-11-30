import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve('vite'))('esbuild');
const dir=await mkdtemp(tmpdir()+'/foto-diagnostics-');
await build({entryPoints:['lib/diagnostics.ts'],outdir:dir,bundle:true,platform:'node',format:'esm'});
const {withRequestDiagnostics,diagnosticDatabase,diagnosticBinding,diagnosticOperation,withScheduledDiagnostics,reportRecoveredFailure,DIAGNOSTICS_RELEASE}=await import(dir+'/diagnostics.js');
const logs=[],original=console.error;console.error=(...args)=>logs.push(args);
const req=(path='/api/hunt',options)=>new Request('https://test.invalid'+path,options);
const parsed=()=>logs.map(args=>{assert.equal(args.length,1);assert.equal(typeof args[0],'string');return JSON.parse(args[0])});
const reset=()=>{logs.length=0};
test.after(async()=>{console.error=original;await rm(dir,{recursive:true,force:true})});

test('unexpected failures are correlated and redact all free text and request values',async()=>{
 reset();const secret='SECRET_MEMBER_PHOTO_PIN_123456';
 const error=Object.assign(new Error('D1_ERROR: '+secret),{code:secret,name:secret,sql:'SELECT '+secret,body:secret,user:secret});
 error.stack=`${secret}\n    at ${secret} (https://private.invalid/${secret}.js?token=${secret}:31:7)\n    at eval (${secret}:15:9)`;
 error.cause=Object.assign(Error('SQLITE_BUSY: '+secret),{code:'SQLITE_BUSY'});error.cause.cause=error;
 const request=req('/api/photo/'+secret+'?token='+secret,{method:'POST',headers:{cookie:secret,authorization:'Bearer '+secret,'x-request-id':secret},body:secret});
 const response=await withRequestDiagnostics(async()=>{throw error})(request,{});const body=await response.json();
 assert.equal(response.status,500);assert.equal(body.error,'Noe gikk galt. Prøv igjen om litt.');
 assert.match(body.requestId,/^[a-f0-9-]{36}$/);assert.equal(response.headers.get('X-Fotojakt-Request-Id'),body.requestId);
 const [log]=parsed();assert.equal(log.release,DIAGNOSTICS_RELEASE);assert.equal(log.requestId,body.requestId);
 assert.equal(log.route,'/api/photo/[id]');assert.equal(log.method,'POST');assert.equal(log.status,500);
 assert.equal(log.exception.type,'UnknownError');assert.equal(log.exception.code,'D1_ERROR');
 assert.deepEqual(log.exception.causes,[{type:'Error',code:'SQLITE_BUSY'}]);
 assert.deepEqual(log.exception.frames,[],'unverified custom stack headers are discarded');
 assert(!JSON.stringify(log).includes(secret));assert(!JSON.stringify(log).includes('private.invalid'));
});

test('normal responses and expected 4xx preserve behavior without error noise',async()=>{
 reset();const success=await withRequestDiagnostics(async()=>Response.json({ok:true},{headers:{'Set-Cookie':'session=test; HttpOnly','Cache-Control':'no-store'}}))(req(),{});
 assert.equal(success.status,200);assert.deepEqual(await success.json(),{ok:true});assert.equal(success.headers.get('Set-Cookie'),'session=test; HttpOnly');assert.equal(success.headers.get('Cache-Control'),'no-store');
 const bad=await withRequestDiagnostics(async()=>{throw Object.assign(Error('Logg inn først.'),{status:401})})(req('/api/auth'),{});
 assert.equal(bad.status,401);assert.deepEqual(await bad.json(),{error:'Logg inn først.'});assert.equal(logs.length,0);
});

test('null, primitive, malformed status and hostile getters cannot break error handling',async()=>{
 for(const error of [null,undefined,'secret',5,{status:700,message:'secret'},new Proxy({},{get(){throw Error('getter secret')}})]){
  reset();const response=await withRequestDiagnostics(async()=>{throw error})(req('/arbitrary-secret?password=secret'),{});
  assert.equal(response.status,500);assert.equal((await response.json()).error,'Noe gikk galt. Prøv igjen om litt.');assert.equal(parsed()[0].route,'unknown');assert(!JSON.stringify(logs).includes('secret'));
 }
});

test('D1 proxy preserves native receivers, binding, batch statements and session results',async()=>{
 reset();const statements=new WeakSet();const database={
  prepare(sql){assert.equal(this,database);const statement={bind(...args){assert(statements.has(this));const bound={first:async function(){assert.equal(this,bound);return {value:args[0]}},run:async function(){assert.equal(this,bound);return {meta:{changes:1}}}};statements.add(bound);return bound}};statements.add(statement);return statement},
  batch:async function(values){assert.equal(this,database);for(const value of values)assert(statements.has(value));return values.map(()=>({success:true}))},
  withSession(){assert.equal(this,database);return {getBookmark(){return 'local-test-bookmark'}}},
 };
 const db=diagnosticDatabase(database);assert.equal(db,diagnosticDatabase(database));
 const statement=db.prepare('SELECT ?').bind('value');assert.deepEqual(await statement.first(),{value:'value'});assert.deepEqual(await statement.run(),{meta:{changes:1}});
 assert.deepEqual(await db.batch([statement]),[{success:true}]);assert.equal(db.withSession().getBookmark(),'local-test-bookmark');assert.equal(logs.length,0);
});

test('failed database phases and safe operation names survive unwinding',async()=>{
 for(const phase of ['prepare','bind','first','all','run','raw','batch','exec','session']){
  reset();const fail=()=>{throw Object.assign(Error('D1_ERROR: SQL with private bind values'),{cause:Error('SQLITE_BUSY')})};
  const db=diagnosticDatabase({prepare:phase==='prepare'?fail:()=>({bind:phase==='bind'?fail:()=>({[phase]:async()=>fail()})}),batch:async()=>fail(),exec:fail,withSession:fail});
  const work=()=>phase==='batch'?db.batch([]):phase==='exec'?db.exec('secret'):phase==='session'?db.withSession():phase==='prepare'?db.prepare('secret'):phase==='bind'?db.prepare('secret').bind('secret'):db.prepare('secret').bind('secret')[phase]();
  const response=await withRequestDiagnostics(async()=>diagnosticOperation('hunt.repair_upload',async()=>{await work();return Response.json({ok:true})}))(req(),{});
  assert.equal(response.status,500);const [log]=parsed();assert.equal(log.operation,'hunt.repair_upload');assert.equal(log.dbPhase,phase);assert(!JSON.stringify(log).includes('private bind'));
 }
 reset();await withRequestDiagnostics(async()=>diagnosticBinding(()=>{throw Error('missing binding')}))(req(),{});assert.equal(parsed()[0].dbPhase,'binding');
});

test('overlapping requests and recovered operations do not cross-contaminate context',async()=>{
 reset();let release;const gate=new Promise(r=>release=r);
 const first=withRequestDiagnostics(async()=>diagnosticOperation('hunt.ensure_games',async()=>{await gate;throw Error('first')}))(req('/api/hunt?private=one'),{});
 const second=await withRequestDiagnostics(async()=>{try{await diagnosticOperation('hunt.profile',async()=>{throw Error('recovered')})}catch{};release();throw Error('second')})(req('/api/privacy?private=two'),{});
 const a=await first;const results=parsed();assert.equal(results.length,2);const logA=results.find(x=>x.requestId===a.headers.get('X-Fotojakt-Request-Id'));const logB=results.find(x=>x.requestId===second.headers.get('X-Fotojakt-Request-Id'));
 assert.equal(logA.route,'/api/hunt');assert.equal(logA.operation,'hunt.ensure_games');assert.equal(logB.route,'/api/privacy');assert.equal(logB.operation,'request.handler');assert.notEqual(logA.requestId,logB.requestId);
});

test('direct 5xx, readonly response headers and scheduled failures are safe',async()=>{
 reset();const response=await withRequestDiagnostics(async()=>Response.json({error:'unavailable'},{status:503}))(req(),{});assert.equal(response.status,503);assert.equal(parsed()[0].status,503);
 const redirect=await withRequestDiagnostics(async()=>Response.redirect('https://test.invalid/',302))(req(),{});assert.equal(redirect.status,302);assert(redirect.headers.has('X-Fotojakt-Request-Id'));
 reset();await withScheduledDiagnostics(async()=>{throw Object.assign(Error('do not log my path'),{cause:Error('SQLITE_LOCKED')})});assert.equal(parsed()[0].route,'scheduled');assert.equal(parsed()[0].operation,'retention.scheduled');assert(!JSON.stringify(logs).includes('my path'));
});

test('stack, cause and exception output remain bounded; logger failure is harmless',async()=>{
 reset();const error=Error('bounded test');error.stack='Error: bounded test\n'+('    at private (private.js:15:16)\n'.repeat(10000));let cursor=error;for(let i=0;i<20;i++){cursor.cause=Error('secret');cursor=cursor.cause}
 await withRequestDiagnostics(async()=>{throw error})(req(),{});const log=parsed()[0];assert.equal(log.exception.frames.length,6);assert.equal(log.exception.causes.length,3);assert(JSON.stringify(log).length<2000);
 console.error=()=>{throw Error('logging unavailable')};try{const response=await withRequestDiagnostics(async()=>{throw error})(req(),{});assert.equal(response.status,500)}finally{console.error=(...args)=>logs.push(args)}
});


test('multiline error messages cannot smuggle private digits as stack coordinates',async()=>{
 reset();const error=Error('unexpected input\n    at private-input (user-data:123456:654321)');
 await withRequestDiagnostics(async()=>{throw error})(req(),{});const [log]=parsed();
 assert(!JSON.stringify(log).includes('123456'));assert(!JSON.stringify(log).includes('654321'));
 assert(log.exception.frames.length>0,'actual native callsite coordinates remain useful');
 reset();const huge=Error('x'.repeat(100000)+'\n    at data (user:123456:654321)');
 await withRequestDiagnostics(async()=>{throw huge})(req(),{});assert.deepEqual(parsed()[0].exception.frames,[]);
});


test('D1 reasons classify nested causes without emitting database identifiers or message text',async()=>{
 const secret='PRIVATE_TABLE_MEMBER_TOKEN_987654';
 const cases=[
  ['no such table: '+secret,'D1_MISSING_TABLE'],
  ['no such column: '+secret,'D1_MISSING_COLUMN'],
  ['table '+secret+' has no column named '+secret,'D1_MISSING_COLUMN'],
  ['Wrong number of parameter bindings for SQL query '+secret,'D1_BINDING_MISMATCH'],
  ['bind or column index out of range: '+secret,'D1_BINDING_MISMATCH'],
  ['UNIQUE constraint failed: '+secret,'D1_CONSTRAINT'],
  ['FOREIGN KEY constraint failed '+secret,'D1_CONSTRAINT'],
  ['Too many SQL queries: '+secret,'D1_QUERY_LIMIT'],
  ['too many SQL variables '+secret,'D1_QUERY_LIMIT'],
  ['D1 DB is overloaded. '+secret,'D1_OVERLOADED'],
  ['Internal error while starting up D1 DB storage caused object to be reset. '+secret,'D1_STORAGE_RESET'],
  ['D1 DB storage operation exceeded timeout which caused object to be reset. '+secret,'D1_STORAGE_RESET'],
  ['D1 DB reset because its code was updated. '+secret,'D1_STORAGE_RESET'],
  ['Network connection lost. '+secret,'NETWORK_CONNECTION_LOST'],
 ];
 for(const [message,reason] of cases){
  reset();const error=new Error('D1_ERROR: request failed '+secret,{cause:new Error(message)});
  await withRequestDiagnostics(async()=>{throw error})(req(),{});const [log]=parsed();
  assert.equal(log.exception.code,'D1_ERROR');assert.equal(log.exception.causes[0].reason,reason,message);
  assert(!JSON.stringify(log).includes(secret));assert(!JSON.stringify(log).includes(message));
 }
 reset();const unknown=Object.assign(Error('D1_ERROR: unrecognized secret '+secret),{reason:secret,detail:secret});
 await withRequestDiagnostics(async()=>{throw unknown})(req(),{});
 assert.equal(parsed()[0].exception.reason,undefined);assert(!JSON.stringify(logs).includes(secret));
 reset();await withRequestDiagnostics(async()=>{throw Error('D1_ERROR: '+ 'x'.repeat(1100)+' no such table: '+secret)})(req(),{});
 assert.equal(parsed()[0].exception.reason,undefined,'classification scans only a bounded prefix');
});

test('recovered maintenance logs operation and phase without pretending response failed',async()=>{
 reset();const failure=new Error('D1_ERROR: private query',{cause:Error('no such table: private_table')});
 const db=diagnosticDatabase({prepare(){return {all:async()=>{throw failure}}}});
 const response=await withRequestDiagnostics(async()=>{
  try{await diagnosticOperation('hunt.word_descriptions',()=>db.prepare().all())}catch(error){reportRecoveredFailure(error)}
  return Response.json({ok:true});
 })(req(),{});
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{ok:true});
 const [log]=parsed();assert.equal(log.event,'fotojakt.maintenance_failed');assert.equal(log.recovered,true);
 assert.equal(log.status,undefined);assert.equal(log.operation,'hunt.word_descriptions');assert.equal(log.dbPhase,'all');
 assert.equal(log.exception.causes[0].reason,'D1_MISSING_TABLE');assert(!JSON.stringify(log).includes('private'));
 assert.equal(log.requestId,response.headers.get('X-Fotojakt-Request-Id'));
 reset();reportRecoveredFailure(failure);assert.equal(logs.length,0,'no context does not invent a request');
 console.error=()=>{throw Error('logger failed')};try{await withRequestDiagnostics(async()=>{reportRecoveredFailure(failure);return Response.json({ok:true})})(req(),{})}finally{console.error=(...args)=>logs.push(args)}
});
