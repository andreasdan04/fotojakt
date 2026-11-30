import fs from 'node:fs';
import assert from 'node:assert/strict';
import ts from 'typescript';
const queued=new Map([['deleted-photo:p','photos/p']]),objects=new Map([['photos/p','image']]),journal=new Map(),calls=[];
let failure='journal';
const store={async put(key,value){calls.push('journal');if(failure==='journal')throw Error('synthetic storage outage');journal.set(key,value)},async delete(key){calls.push('delete');if(failure==='delete')throw Error('synthetic deletion outage');objects.delete(key)}};
const database={
 prepare(sql){
  return {bind(...args){
   return {async run(){
    if(sql.startsWith('DELETE FROM settings'))queued.delete(args[0]);
    return {meta:{changes:1}};
   }};
  }};
 }
};
const server={all:async()=>[...queued].map(([key,value])=>({key,value})),bucket:()=>store,db:()=>database};
const mod={exports:{}};
new Function('require','module','exports',ts.transpileModule(fs.readFileSync('lib/deletion.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>id==='./server'?server:id==='./photo-access'?{photoJournalKey:async key=>'journal/'+key}:{},mod,mod.exports);
await mod.exports.cleanDeletedPhotos();assert(queued.size);assert(objects.has('photos/p'));assert.equal(calls.filter(x=>x==='delete').length,0,'never delete without an independent journal');
failure='delete';await mod.exports.cleanDeletedPhotos();assert(queued.size);assert(objects.has('photos/p'));assert(journal.size,'erasure barrier survives failed file deletion');
failure=null;await mod.exports.cleanDeletedPhotos();assert.equal(queued.size,0);assert.equal(objects.size,0);assert.equal(journal.size,1,'successful retry keeps the restoration barrier');
console.log('PASS: durable file queue, journal-before-delete, storage failure and successful idempotent retry');
