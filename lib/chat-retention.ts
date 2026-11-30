import {fail,one,run} from './server';

const settingKey = (user:string) => 'chat-retention:'+user;
export const CHAT_RETENTION_VERSION = '2026-11-29.1';
export const CHAT_DEFAULT_MS = 90 * 86_400_000;

export async function chatRetention(user:string){
 const row=await one('SELECT value FROM settings WHERE key=?',settingKey(user));
 const since=Number(row?.value);
 return {enabled:Number.isSafeInteger(since)&&since>0,since:Number.isSafeInteger(since)&&since>0?since:null,version:CHAT_RETENTION_VERSION};
}
export async function setChatRetention(user:string,body:any,now=Date.now()){
 if(body.version!==CHAT_RETENTION_VERSION||typeof body.enabled!=='boolean'||body.confirm!==true)fail('Les og bekreft lagringsvalget.');
 if(body.enabled){
  await run('INSERT OR IGNORE INTO settings(key,value) VALUES (?,?)',settingKey(user),String(now));
 }else{
  await run('DELETE FROM settings WHERE key=?',settingKey(user));
 }
 return {ok:true,chatRetention:await chatRetention(user)};
}
// Scope is the sender's NEW private messages and group messages. Keep this
// check in the deletion batch as well as the selection, to avoid racing opt-in.
export const expiredChatCondition = `created<? AND (
 (room NOT LIKE 'dm:%' AND NOT EXISTS(SELECT 1 FROM groups WHERE id=chat_messages.room)) OR
 room='public' OR room LIKE 'staff:%' OR
 NOT EXISTS(SELECT 1 FROM settings
   WHERE key='chat-retention:'||chat_messages.user AND CAST(value AS INTEGER)>0
   AND CAST(value AS INTEGER)<=chat_messages.created)
)`;
