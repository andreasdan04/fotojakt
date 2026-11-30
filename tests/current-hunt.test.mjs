import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

const mod=(code)=>'data:text/javascript;base64,'+Buffer.from(ts.transpile(code,{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64');
const time=mod(await readFile('lib/hunt-times.ts','utf8'));
const {osloTime}=await import(time);
const {selectHuntAlbum,defaultHuntId}=await import(mod((await readFile('lib/current-hunt.ts','utf8')).replace("'./hunt-times'",JSON.stringify(time))));
const day='2026-11-30', next='2026-12-01', now=osloTime(day,15);

test('a newly created and future album cannot replace a running hunt',()=>{
 const future={id:'future',start:osloTime(next,6),last_day:next,running:0};
 const empty={id:'empty',start:osloTime(day,14),running:0};
 const current={id:'current',start:osloTime(day,6),last_day:day,running:1};
 assert.equal(selectHuntAlbum([future,empty,current],now).selected?.id,'current');
 assert.equal(selectHuntAlbum([future,empty,current],now,'future').current?.id,'current');
 assert.equal(selectHuntAlbum([future,empty,current],now,'future').selected?.id,'future');
});
test('between albums the latest past album is available but the future album is never default',()=>{
 const future={id:'future',start:osloTime(next,6),last_day:next};
 const past={id:'past',start:osloTime(day,6),last_day:day};
 const before=osloTime(next,5);
 assert.deepEqual(selectHuntAlbum([future,past],before),{current:null,selected:past});
 assert.deepEqual(selectHuntAlbum([future],before),{current:null,selected:null});
 assert.equal(selectHuntAlbum([future,past],future.start).current?.id,'future');
});
test('default hunt uses window not input order or review access',()=>{
 const morning={id:'am',start:osloTime(day,6),end:osloTime(day,17)};
 const afternoon={id:'pm',start:osloTime(day,14),end:osloTime(next,0)};
 const future={id:'future',start:osloTime(next,6),end:osloTime(next,17)};
 const lightning={id:'lightning',start:osloTime(day,15),end:osloTime(day,16),lightning:1};
 assert.equal(defaultHuntId([future,lightning,morning,afternoon],now),'pm');
 assert.equal(defaultHuntId([future,morning,afternoon],osloTime(day,13)),'am');
 assert.equal(defaultHuntId([future],now),'');
});
