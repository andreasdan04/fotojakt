import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
const source=await readFile('app/hunt.tsx','utf8');
const start=source.indexOf('const refresh=useCallback(async(force=false)=>');
const end=source.indexOf('},[season]);',start)+'},[season]);'.length;
const pending=[],applied=[];
let receipts={c:{user:'owner',revision:0,elapsed:23583,token:'token'}},clock=0;
const context={AbortController,Promise,Object,Number,season:'',selectionRef:{current:''},viewGeneration:{current:0},flight:{current:null},serverClock:{current:{}},clockSynced:{current:false},
 useCallback:fn=>fn,fetch:(url,options)=>new Promise(resolve=>pending.push({url,options,resolve})),syncDisplayClock:now=>({server:now}),clockNow:c=>c.server,
 setClock:now=>{clock=now},setCamera:fn=>fn(null),setData:data=>applied.push(data),setDeliveredPhotos:fn=>{receipts=fn(receipts)},setLoadedSelection:()=>{},setErr:()=>{}};
vm.createContext(context);vm.runInContext(ts.transpileModule(source.slice(start,end)+';globalThis.refresh=refresh;',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,context);
const old=context.refresh();assert.equal(pending.length,1);
context.viewGeneration.current++;const fresh=context.refresh(true);
assert.equal(pending.length,2,'accepted upload starts fresh read immediately without waiting for old poll');assert.equal(pending[0].options.signal.aborted,true);
const deduplicated=context.refresh();assert.equal(pending.length,2,'ordinary poll shares fresh request');
pending[1].resolve(Response.json({user:{id:'owner'},now:300,challenges:[{id:'c',revision:0,own:{id:'token',elapsed:23583}}]}));await fresh;await deduplicated;
pending[0].resolve(Response.json({user:{id:'owner'},now:100,challenges:[{id:'c',revision:0,own:null}]}));await old;
assert.equal(applied.length,1,'late pre-upload poll cannot erase confirmed own photo');assert.equal(clock,300);assert.deepEqual(receipts,{});
receipts={c:{user:'owner',revision:0,elapsed:23583,token:'token'}};const incomplete=context.refresh();pending[2].resolve(Response.json({user:{id:'owner'},now:310,challenges:[{id:'c',revision:0,own:null}]}));await incomplete;assert.equal(receipts.c.elapsed,23583,'confirmation survives a fresh but not yet complete gallery');
const replaced=context.refresh();pending[3].resolve(Response.json({user:{id:'owner'},now:320,challenges:[{id:'c',revision:1,own:null}]}));await replaced;assert.deepEqual(receipts,{},'new revision invalidates old confirmation');
assert(source.includes('complete={()=>{setCamera(null);openDeliveredPictures(camera.id)}}'),'camera completion never waits for a gallery fetch');
assert(source.includes('Bildet er levert. Henter bildene …'),'confirmed upload cannot show a false locked-gallery message while fetching');
assert(source.includes('confirmed?.elapsed??c.own?.elapsed??pending?.elapsed'),'confirmed elapsed bridges local queue cleanup');
receipts={c:{user:'owner',revision:0,elapsed:23583,token:'new-token'}};const previous=context.refresh();pending[4].resolve(Response.json({user:{id:'owner'},now:330,challenges:[{id:'c',revision:0,own:{id:'old-token',elapsed:10000}}]}));await previous;assert.equal(receipts.c.elapsed,23583,'extra delivery receipt waits for its new submission rather than prior photo');
console.log('PASS: stale-poll cancellation and ordering, fresh-read deduplication, receipt reconciliation, immediate camera completion and confirmed gallery-loading state.');
