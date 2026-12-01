import {PRIVACY_NOTICE_VERSION} from './privacy-notice-version';
import {one,all,run,db,fail} from './server';
import {erasePhotoMedia,cleanDeletedPhotos} from './deletion';
export const PHOTO_DAYS=90;
export const PHOTO_WARNING_DAYS=14;
export const PHOTO_CONSENT_VERSION='2026-10-10.3';
export const PHOTO_CONSENT_TEXT='Jeg samtykker frivillig til at Foto Jakt bevarer mine jaktbilder og bildehistorikk, med visning i eksisterende feed, profil og grupper og tilknyttede sosiale interaksjoner, uten fast sluttdato så lenge formålet består. Jeg kan slette bilder og trekke samtykket tilbake i Personvern. Nei påvirker ikke deltakelse eller funksjoner; bilder slettes da 90 dager etter innlevering. Poeng og nødvendige resultatdata behandles separat.';
const DAY=86400000;
export async function photoRetention(user:string,now=Date.now()){
 const row=await one('SELECT value FROM settings WHERE key=?','photo-retention:'+user);
 let v:any={};try{if(row)v=JSON.parse(row.value);if(!v||typeof v!=='object')throw Error();}catch{fail('Bildelagringsvalget kunne ikke leses.',503)}
 const mode=v.mode==='long-term'||v.mode==='90-days'?v.mode:'unanswered';
 const renewedAt=Number(v.renewedAt)||0;
 const photos=await one("SELECT COUNT(*) count,MIN(submitted) oldest,SUM(CASE WHEN submitted<=? THEN 1 ELSE 0 END) expiredCount FROM submissions WHERE user=? AND key!=''",now-PHOTO_DAYS*DAY,user);
 const days=mode==='unanswered'?180:PHOTO_DAYS;
 const nextDeletionAt=mode==='long-term'||!photos.count?null:(mode==='unanswered'?Math.max(Number(photos.oldest),renewedAt):Number(photos.oldest))+days*DAY;
 const request=await one('SELECT value FROM settings WHERE key=?','photo-erase-all:'+user);
 const requestedAt=request?Number(request.value):null;
 const pending=requestedAt?(await one("SELECT COUNT(*) n FROM submissions WHERE user=? AND key!='' AND submitted<=?",user,requestedAt)).n:0;
 return {mode,chosen:mode!=='unanswered',count:photos.count,expiredCount:photos.expiredCount||0,renewedAt,nextDeletionAt,days,warningDays:PHOTO_WARNING_DAYS,due:false,noticeSeen:v.noticeSeen===true,privacyNoticeSeen:v.privacyNoticeVersion===PRIVACY_NOTICE_VERSION,recordedAt:v.recordedAt||null,version:v.version||null,consentVersion:PHOTO_CONSENT_VERSION,consentText:PHOTO_CONSENT_TEXT,revision:v.revision||'',deletionRequest:requestedAt?{requestedAt,pending}:null};
}
export async function markPhotoNoticeSeen(user:string,version?:unknown){
 const key='photo-retention:'+user;
 if(version===PRIVACY_NOTICE_VERSION){
  await run("INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=json_set(settings.value,'$.noticeSeen',json('true'),'$.privacyNoticeVersion',?)",key,JSON.stringify({noticeSeen:true,privacyNoticeVersion:version}),version);
 }else{
  await run("INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=json_set(settings.value,'$.noticeSeen',json('true'))",key,JSON.stringify({noticeSeen:true}));
 }
 return {ok:true};
}
export async function setPhotoRetention(user:string,body:any,now=Date.now()){
 if(!['long-term','90-days'].includes(body.mode)||body.version!==PHOTO_CONSENT_VERSION)fail('Les gjeldende tekst og velg et lagringsalternativ.');
 const current=await photoRetention(user,now);
 if(body.expectedRevision!==current.revision)fail('Valget er endret på en annen enhet. Oppdater og prøv igjen.',409);
 if(body.mode==='90-days'&&current.expiredCount>0&&body.confirmExpiredCount!==current.expiredCount)fail(`${current.expiredCount} bilder er eldre enn 90 dager. Oppdater oversikten og bekreft slettingen.`,409);
 const revision=crypto.randomUUID(),value={mode:body.mode,noticeSeen:true,recordedAt:now,version:PHOTO_CONSENT_VERSION,consentText:PHOTO_CONSENT_TEXT,revision,renewedAt:current.renewedAt,...(body.noticeVersion===PRIVACY_NOTICE_VERSION?{privacyNoticeVersion:PRIVACY_NOTICE_VERSION}:{})};
 const d=db();
 const result=await d.batch([
 d.prepare("INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=json_patch(excluded.value,json_object('privacyNoticeVersion',COALESCE(json_extract(excluded.value,'$.privacyNoticeVersion'),json_extract(settings.value,'$.privacyNoticeVersion')))) WHERE COALESCE(json_extract(settings.value,'$.revision'),'')=?").bind('photo-retention:'+user,JSON.stringify(value),current.revision),
 d.prepare("INSERT INTO settings(key,value) SELECT ?,? WHERE EXISTS(SELECT 1 FROM settings WHERE key=? AND json_extract(value,'$.revision')=?)").bind('photo-consent:'+user+':'+revision,JSON.stringify({...value,previousMode:current.mode}),'photo-retention:'+user,revision)
 ]);
 if(!result[0].meta.changes)fail('Valget ble endret samtidig. Oppdater og prøv igjen.',409);
 if(body.mode==='90-days')try{await purgeUserPhotos(user,now)}catch{console.error('Photo choice saved; scheduled cleanup will retry')}
 return {ok:true,photoRetention:await photoRetention(user,now)};
}
export function expiredPhotoCondition(now:number,row:'submissions'|'s'='submissions'){
 if(!Number.isSafeInteger(now))throw Error('Invalid retention clock');
 const mode=`COALESCE((SELECT json_extract(value,'$.mode') FROM settings WHERE key='photo-retention:'||${row}.user),'unanswered')`;
 return `${row}.key!='' AND (EXISTS(SELECT 1 FROM settings WHERE key='photo-erase-all:'||${row}.user AND ${row}.submitted<=CAST(value AS INTEGER)) OR (${mode}='90-days' AND ${row}.submitted<=${now-90*DAY}) OR (${mode}='unanswered' AND ${row}.submitted<=${now-180*DAY} AND COALESCE((SELECT json_extract(value,'$.renewedAt') FROM settings WHERE key='photo-retention:'||${row}.user),0)<=${now-180*DAY}))`;
}
export async function purgeUserPhotos(user:string,now=Date.now()){
 const condition=expiredPhotoCondition(now),rows=await all(`SELECT id FROM submissions WHERE user=? AND (${condition}) ORDER BY submitted LIMIT 50`,user);
 for(const row of rows)await erasePhotoMedia(row.id,condition);
 await cleanDeletedPhotos();
}
export async function requestAllPhotoDeletion(user:string,now=Date.now()){
 await run('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value','photo-erase-all:'+user,String(now));
 try{await purgeUserPhotos(user,now)}catch{console.error('Photo erasure requested; scheduled cleanup will retry')}return {ok:true,photoRetention:await photoRetention(user,now)};
}
// Older clients cannot silently renew the superseded consent text.
export async function renewPhotos(){fail('Lagringsvalgene er oppdatert. Åpne Profil → Innstillinger → Personvern.',409)}
