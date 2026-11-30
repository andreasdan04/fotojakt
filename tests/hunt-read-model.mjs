import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {gzipSync} from 'node:zlib';
import {readFile} from 'node:fs/promises';
import {huntGroupsQuery,shapeHuntGroups,indexByChallenge} from '../lib/hunt-read-model.ts';

const db=new DatabaseSync(':memory:');
db.exec(`CREATE TABLE groups(id TEXT PRIMARY KEY,name TEXT);
CREATE TABLE members(id TEXT PRIMARY KEY,status TEXT);
CREATE TABLE group_members(group_id TEXT,user TEXT,PRIMARY KEY(group_id,user));
INSERT INTO groups VALUES ('own-a','Alpha'),('own-b','Beta'),('outsider','Gamma'),('no-approved','Older');
INSERT INTO members VALUES ('a','approved'),('b','approved'),('pending','pending'),('blocked','blocked');
INSERT INTO group_members VALUES
('own-a','a'),('own-a','b'),('own-a','pending'),('own-b','a'),('own-b','blocked'),
('outsider','b'),('no-approved','pending'),('no-approved','blocked');`);

function oldGroups(user){
 let bindings=0;
 const groups=db.prepare('SELECT g.id,g.name FROM groups g JOIN group_members gm ON gm.group_id=g.id WHERE gm.user=? ORDER BY g.name').all(user);bindings++;
 for(const g of groups){g.members=db.prepare("SELECT gm.user FROM group_members gm JOIN members m ON m.id=gm.user WHERE gm.group_id=? AND m.status='approved'").all(g.id).map(x=>x.user);bindings++;}
 return {bindings,groups:groups.map(g=>({...g,members:g.members.sort()}))};
}
for(const user of ['a','b','pending','blocked','unknown']){
 const next=shapeHuntGroups(db.prepare(huntGroupsQuery).all(user)).map(g=>({...g,members:g.members.sort()}));
 assert.deepEqual(next,oldGroups(user).groups);
}
assert.equal(oldGroups('a').bindings,3);
assert.deepEqual(shapeHuntGroups(db.prepare(huntGroupsQuery).all('a')).map(g=>[g.id,g.members.length]),[['own-a',2],['own-b',1]]);

const submissions=Array.from({length:48*22},(_,i)=>({challenge:String(Math.floor(i/22)),user:'player-'+i%22,id:String(i),key:i%7?'photo':null,points:i%3}));
const challenges=Array.from({length:48},(_,i)=>String(i));
const approvedFriends=new Set(['player-2','player-9']);
function tally(lookup){return challenges.map(id=>lookup(id).filter(row=>row.key&&approvedFriends.has(row.user)).map(row=>row.id))}
const baseline=()=>tally(id=>submissions.filter(row=>row.challenge===id));
const improved=()=>{const index=indexByChallenge(submissions);return tally(id=>index.get(id)||[])};
assert.deepEqual(improved(),baseline());
const priorChecks=challenges.length*submissions.length, indexedChecks=submissions.length;
for(let i=0;i<100;i++){baseline();improved();}
function median(fn){
 const samples=[];
 for(let i=0;i<9;i++){const t=performance.now();for(let j=0;j<200;j++)fn();samples.push((performance.now()-t)/200)}
 return samples.sort((a,b)=>a-b)[4];
}
const client=new URL('../dist/client/',import.meta.url);
const manifest=JSON.parse(await readFile(new URL('.vite/manifest.json',client),'utf8'));
const hunt=await readFile(new URL(manifest['app/hunt.tsx'].file,client));
console.log(`PASS: approved/blocked/pending/outsider group visibility unchanged; two groups: 3 D1 calls → 1. Challenge lookup candidates: ${priorChecks} → ${indexedChecks}; local synthetic median: ${median(baseline).toFixed(3)}ms → ${median(improved).toFixed(3)}ms. Built Hunt chunk: ${Math.round(hunt.length/1024)} KiB raw / ${Math.round(gzipSync(hunt).length/1024)} KiB gzip. Not iPhone latency.`);
