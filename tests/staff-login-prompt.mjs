import {createRequire} from 'node:module';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const require=createRequire(import.meta.url);
const wr=createRequire(require.resolve('wrangler/package.json'));
const {Miniflare}=wr('miniflare');
const root=path.resolve('dist/server');
const modules=(await readdir(root,{recursive:true})).filter(p=>p.endsWith('.js')).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:path.join(root,p)}));
const syntheticKey='12345678901234567890',syntheticSecret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const password='synthetic staff password',salt='synthetic-local-staff-test';
function totp(){
 const bytes=Buffer.alloc(8);
 bytes.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const mac=crypto.createHmac('sha1',syntheticKey).update(bytes).digest(),offset=mac[19]&15;
 return String((mac.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}

for(const staffCodeRequired of [false,true]){
 const bindings=staffCodeRequired?{ADMIN_TOTP_SECRET:syntheticSecret}:{};
 const mf=new Miniflare({modules,modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],cf:false,bindings});
 try{
  for(const url of ['/admin','/app','/?source=app']){
   const r=await mf.dispatchFetch('https://test.invalid'+url);
   assert.equal(r.status,200,url);
   const html=await r.text();
   assert.match(html,new RegExp('staffCodeRequired[^:]*:'+staffCodeRequired),url+' receives the intended Boolean');
   assert(!html.includes(syntheticSecret),url+' never serializes the secret');
  }
  const db=await mf.getD1Database('DB');
  for(const file of(await readdir('drizzle')).filter(x=>x.endsWith('.sql')).sort())for(const sql of(await readFile('drizzle/'+file,'utf8')).split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean))await db.prepare(sql).run();
  await db.prepare("INSERT INTO members(id,name,email,status,joined,approved,admin) VALUES('owner','Test Owner','','approved',1,1,1),('player','Test Player','','approved',1,1,0)").run();
  await db.prepare("INSERT INTO settings(key,value) VALUES('owner','owner'),('admin-credential:owner',?)").bind(JSON.stringify({salt,hash:crypto.pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex')})).run();
  await db.prepare("INSERT INTO local_accounts(user,login,salt,hash) VALUES('player','player',?,?)").bind(salt,crypto.pbkdf2Sync('123456',salt,100000,32,'sha256').toString('hex')).run();
  const auth=(body)=>mf.dispatchFetch('https://test.invalid/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  for(const ownerAction of [{action:'pin',pin:password},{action:'login',name:'test owner',pin:password}]){
   assert.equal((await auth({...ownerAction,pin:'incorrect test password',code:totp()})).status,403);
   let response=await auth(ownerAction);
   if(staffCodeRequired){
    assert.equal(response.status,403,'personal password still requires configured TOTP');
    await response.text();
    response=await auth({...ownerAction,code:totp()});
   }
   assert.equal(response.status,200,'valid staff credentials accepted');
   const cookies=response.headers.get('set-cookie');
   assert.match(cookies,/hunt_admin=[\w-]+; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800/);
   const jar=cookies.match(/hunt_(?:login|admin)=[^;]+/g).join('; ');
   const unsigned=await mf.dispatchFetch('https://test.invalid/api/admin-access',{headers:{cookie:jar}});
   assert.equal(unsigned.status,200);
   assert.equal((await unsigned.json()).accepted,false);
   assert.equal((await mf.dispatchFetch('https://test.invalid/api/judging',{headers:{cookie:jar}})).status,403,'unsigned owner cannot access judging');
  }
  const member=await auth({action:'login',name:'player',pin:'123456'});
  assert.equal(member.status,200);
  const ordinary=member.headers.get('set-cookie').match(/hunt_login=[^;]+/)[0];
  assert.equal((await mf.dispatchFetch('https://test.invalid/api/admin-access',{headers:{cookie:ordinary}})).status,403);
 }finally{await mf.dispose()}
}
console.log('PASS: dynamic staff-code visibility state on all entry routes, MFA preserved when active, individual credentials, secure privileged sessions and staff-only authorization.');
