import {one,run,db,fail} from './server';
import {pinHash,limit} from './auth';
export const PRIVACY_VERSION='2026-10-10.3';
export async function privacySettings(user:string){const row=await one('SELECT value FROM settings WHERE key=?','privacy:'+user);let v:any={};if(row){try{v=JSON.parse(row.value);if(!v||typeof v!=='object'||Array.isArray(v))throw Error('invalid')}catch{fail('Personvernvalgene kunne ikke leses. Prøv igjen eller kontakt Andreas.',503)}}return {analyticsChosen:typeof v.analytics==='boolean',analytics:v.analytics===true,pushPreview:v.pushPreview===true,version:PRIVACY_VERSION};}
export async function verifyPrivacyPin(req:Request,user:string,pin:any){await limit(req,'privacy:'+user,6);const a=await one('SELECT salt,hash FROM local_accounts WHERE user=?',user);if(!a||typeof pin!=='string'||!/^\d{6}$/.test(pin))fail('Bekreft med din personlige PIN.',403);const actual=await pinHash(pin,a.salt);let diff=0;for(let i=0;i<64;i++)diff|=actual.charCodeAt(i)^a.hash.charCodeAt(i);if(diff)fail('Feil PIN.',403);}
export async function setPrivacy(user:string,b:any){const previous=await privacySettings(user);if(typeof b.analytics!=='boolean'||typeof b.pushPreview!=='boolean')fail('Ugyldig personvernvalg.');const value={analytics:b.analytics,pushPreview:b.pushPreview,version:PRIVACY_VERSION,updated:Date.now()};const d=db();await d.batch([d.prepare('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('privacy:'+user,JSON.stringify(value)),...(!b.analytics?[d.prepare('DELETE FROM usage_daily WHERE user=?').bind(user),d.prepare('DELETE FROM usage_activity WHERE user=?').bind(user)]:[])]);return {...value,previous:undefined};}

export async function auditPrivacyRead(actor:string,action:string,ids:string[]){await run('INSERT INTO settings(key,value) VALUES (?,?)','privacy-audit:'+Date.now()+':'+crypto.randomUUID(),JSON.stringify({actor,action,ids,created:Date.now()}));}

// Reauthenticate photo erasure using this account's existing login method.
export async function verifyPhotoErasureIdentity(req:Request,user:string,body:any){
 if(await one('SELECT user FROM local_accounts WHERE user=?',user))return verifyPrivacyPin(req,user,body.pin);
 await limit(req,'privacy:'+user,6);
 const {verifyAdminPassword}=await import('./admin-auth');
 if(await verifyAdminPassword(user,body.pin,body.code))return;
 const owner=(await one("SELECT value FROM settings WHERE key='owner'"))?.value;
 const {env}=await import('cloudflare:workers');const configured=(env as any).ADMIN_PIN;
 if(owner!==user||!configured||typeof body.pin!=='string'||body.pin!==String(configured))fail('Bekreft med din egen PIN eller administratorinnlogging.',403);
}
