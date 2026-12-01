import {all,bucket,db,fail,one,run} from './server';
import {expiredPhotoCondition} from './photo-retention';
import {photoJournalKey,retainedPhotoFile} from './photo-access';
import {WALL_VERSION,WALL_INTERACTION_VERSION,WALL_EARLY_VERSION} from './wall-version';
import {chatWords,findChatWords} from './chat-word-filter';
import {stripImageMetadata} from './image-privacy';

const POST='wall-post:', CHOICE='wall-choice:', HIDDEN='wall-hide:', MODERATED='wall-moderated:';
const PAGE=18;
const COMMENT='wall-comment:', REACTION='wall-reaction:', REPORT='wall-report:';
const EMOJIS=['❤️','👍','😂','👏','🔥','📸'];
const COMMENT_LIMIT=120, REACTION_LIMIT=250;
const osloDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Oslo',year:'numeric',month:'2-digit',day:'2-digit'});
const safeHandle=/^[a-z0-9_.]{3,30}$/;
const safeProfile=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const safeId=/^[a-zA-Z0-9_-]{1,100}$/;

export function wallId(value:unknown){
 if(typeof value!=='string'||!safeId.test(value))fail('Bildet eller kontoen er utilgjengelig.',404);
 return value;
}

export async function wallPreferences(user:string){
 const value=await one('SELECT value FROM settings WHERE key=?',CHOICE+user);
 if(!value)return {mode:'private',chosen:false,version:WALL_INTERACTION_VERSION,profile:null} as const;
 let stored:any;
 try{stored=JSON.parse(value.value)}catch{fail('Delingsvalget kunne ikke leses.',503)}
 const publicChosen=stored?.mode==='public'&&stored?.confirmed===true&&safeProfile.test(stored?.profile||'');
 const archive=publicChosen&&[WALL_VERSION,WALL_INTERACTION_VERSION].includes(stored?.version);
 const chosen=(archive&&stored?.version===WALL_INTERACTION_VERSION)||(stored?.mode==='private'&&[WALL_VERSION,WALL_INTERACTION_VERSION].includes(stored?.version));
 return {mode:archive?'public':'private',chosen,version:WALL_INTERACTION_VERSION,profile:archive?stored.profile:null,chosenAt:archive||chosen?stored.chosenAt||null:null,...(stored.earlyVersion===WALL_EARLY_VERSION&&archive&&chosen?{earlySharing:true}:{})} as const;
}

export async function setWallPreferences(user:string,mode:unknown,version:unknown,confirmed?:unknown){
 if((mode!=='public'&&mode!=='private')||(mode==='public'&&version!==WALL_INTERACTION_VERSION))fail('Oppdater Foto Jakt og velg privat eller offentlig deling.');
 if(mode==='public'){
  if(confirmed!==true)fail('Bekreft at den offentlige kontoen deler bildearkivet og jaktinformasjon med alle.');
  const account=await one("SELECT username FROM members WHERE id=? AND status='approved'",user);
  if(!safeHandle.test(account?.username||''))fail('Velg et brukernavn før du gjør kontoen offentlig.');
 }
 const d=db(),profile=crypto.randomUUID();
 await d.batch([
  d.prepare("INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=json_set(excluded.value,'$.profile',COALESCE(json_extract(settings.value,'$.profile'),json_extract(excluded.value,'$.profile')))").bind(CHOICE+user,JSON.stringify({mode,version:WALL_INTERACTION_VERSION,confirmed:mode==='public',profile,chosenAt:Date.now()})),
  // Previous release required individual shares. Its settings never grant
  // whole-archive access; remove the obsolete markers when the actor chooses.
  d.prepare("DELETE FROM settings WHERE key IN(SELECT 'wall-post:'||id FROM submissions WHERE user=?)").bind(user)
 ]);
 return wallPreferences(user);
}

export async function setEarlyWallSharing(user:string,enabled:unknown,version:unknown){
 if(typeof enabled!=='boolean'||(enabled&&version!==WALL_EARLY_VERSION))fail('Bekreft gjeldende valg for deling under jakt.');
 if(enabled){
  const updated=await run(`UPDATE settings SET value=json_set(value,'$.earlyVersion',?,'$.earlyChosenAt',?) WHERE key=?
   AND json_extract(value,'$.mode')='public' AND json_extract(value,'$.version')=? AND json_type(value,'$.confirmed')='true'`,
   WALL_EARLY_VERSION,Date.now(),CHOICE+user,WALL_INTERACTION_VERSION);
  if(!updated.meta.changes)fail('Velg og bekreft offentlig profil først.',409);
 }else{
  await run("UPDATE settings SET value=json_remove(value,'$.earlyVersion','$.earlyChosenAt') WHERE key=?",CHOICE+user);
 }
 return wallPreferences(user);
}

// The same account and picture predicates guard listing, byte access and
// reporting. A v57.1 profile opted in to per-photo sharing, not a public archive.
const hasPublicProfile=`json_extract(w.value,'$.mode')='public' AND json_extract(w.value,'$.version') IN ('${WALL_VERSION}','${WALL_INTERACTION_VERSION}') AND json_type(w.value,'$.confirmed')='true' AND length(json_extract(w.value,'$.profile'))=36 AND m.status='approved' AND m.username IS NOT NULL AND length(m.username) BETWEEN 3 AND 30 AND m.username NOT GLOB '*[^a-z0-9_.]*'`;
const accountsFrom=" FROM settings w JOIN members m ON m.id=substr(w.key,13)";
const publicFrom=" FROM submissions s JOIN members m ON m.id=s.user JOIN settings w ON w.key='wall-choice:'||s.user JOIN challenges c ON c.id=s.challenge";
const retained=(now:number)=>`s.key!='' AND NOT (${expiredPhotoCondition(now,'s')})`;
const baseEligibility=(now:number)=>`${hasPublicProfile} AND s.valid=1 AND c.start>0 AND c.start<=${now} AND ${retained(now)} AND NOT EXISTS(SELECT 1 FROM settings WHERE key='wall-moderated:'||s.id)`;
const eligibleForWall=(now:number)=>`${baseEligibility(now)} AND c.end<=${now}`;
const metadataChecked="EXISTS(SELECT 1 FROM settings WHERE key='metadata-cleaned:'||s.key)";
const publicWhere=(now:number)=>`${eligibleForWall(now)} AND ${metadataChecked}`;
const mayShareEarly=`json_extract(w.value,'$.version')='${WALL_INTERACTION_VERSION}' AND json_extract(w.value,'$.earlyVersion')='${WALL_EARLY_VERSION}'`;
// Unlock only the same hunt once a currently approved viewer has submitted.
const viewerWhere=(now:number,viewer:string|null)=>viewer
 ?`${baseEligibility(now)} AND ${metadataChecked} AND (c.end<=${now} OR (${mayShareEarly}
  AND EXISTS(SELECT 1 FROM submissions own JOIN members participant ON participant.id=own.user AND participant.status='approved' WHERE own.challenge=s.challenge AND own.user=?)))`
 :publicWhere(now);
const repairBatch=6;

// Older upload versions stripped EXIF but didn't record the check. Repair
// only the signed-in member's already opted-in archive; never trust bytes
// solely because they were uploaded by an older client.
export async function refreshOwnWall(user:string,now=Date.now()){
 const rows=await all(`SELECT s.id,s.key${publicFrom} WHERE s.user=? AND ${eligibleForWall(now)} AND NOT ${metadataChecked}
  AND NOT EXISTS(SELECT 1 FROM settings WHERE key='metadata-retry:'||s.key AND CAST(value AS INTEGER)>?)
  ORDER BY s.submitted DESC,s.id DESC LIMIT ?`,user,now,repairBatch+1);
 let recovered=0;
 const storage=bucket();
 for(const {id,key} of rows.slice(0,repairBatch)){
  try{
   const journal=await photoJournalKey(key);
   const file=await retainedPhotoFile(key);
   if(!file||file.size>6*1024*1024)throw Error('Unavailable image');
   const original=await file.arrayBuffer();
   const sanitized=stripImageMetadata(original,'image/jpeg');
   // The sanitizer preserves the JPEG scan and only removes segments/trailing
   // data. If its length changed, replace only the same still-existing object.
   if(sanitized.length!==original.byteLength){
    if(await storage.head(journal))continue;
    const replaced=await storage.put(key,sanitized,{onlyIf:{etagMatches:file.etag},httpMetadata:{contentType:'image/jpeg'}});
    if(!replaced)continue;
   }
   if(await storage.head(journal))continue;
   const result=await run(`INSERT OR IGNORE INTO settings(key,value) SELECT ?,? WHERE EXISTS(
    SELECT 1${publicFrom} WHERE s.id=? AND s.user=? AND s.key=? AND ${eligibleForWall(Date.now())})`,'metadata-cleaned:'+key,String(now),id,user,key);
   recovered+=result.meta.changes;
  }catch{
   await run(`INSERT INTO settings(key,value) SELECT ?,? WHERE EXISTS(
    SELECT 1${publicFrom} WHERE s.id=? AND s.user=? AND s.key=? AND ${eligibleForWall(Date.now())})
    ON CONFLICT(key) DO UPDATE SET value=excluded.value`,'metadata-retry:'+key,String(now+86400000),id,user,key);
  }
 }
 return {recovered,more:rows.length>repairBatch};
}
const notHidden="NOT EXISTS(SELECT 1 FROM settings hidden WHERE hidden.key='wall-hide:'||?||':'||m.id)";
const publicProfile="m.username,json_extract(w.value,'$.profile') profile";
const interactionConsent=`json_extract(w.value,'$.version')='${WALL_INTERACTION_VERSION}'`;
const publicFacing=({id,username,profile,interactive,active,title,start,elapsed,mine}:any)=>interactive||active?
 {id,username,profile,interactive:!!interactive,title:String(title??''),day:osloDay.format(start),elapsed:Math.max(0,Number(elapsed)||0),...(active?{active:true}:{}),...(mine?{mine:true}:{})}:
 {id,username,profile,interactive:false,...(mine?{mine:true}:{})};

// Author-only preview is still available when sharing during the hunt is off.
export async function ownPendingWall(user:string,now=Date.now()){
 const rows=await all(`SELECT s.id,c.title,c.start,c.end,s.elapsed${publicFrom}
  WHERE s.user=? AND ${hasPublicProfile} AND s.valid=1 AND c.start>0 AND c.start<=? AND c.end>?
   AND ${retained(now)} AND NOT EXISTS(SELECT 1 FROM settings WHERE key='wall-moderated:'||s.id)
  ORDER BY c.start DESC,s.id DESC LIMIT 10`,user,now,now);
 return rows.map(({id,title,start,end,elapsed})=>({id,title,day:osloDay.format(start),end,elapsed}));
}

export async function publicWall(user:string|null,q:string|null,before:string|null,now=Date.now()){
 if(q!==null&&!safeProfile.test(q))fail('Fant ikke denne profilen.',404);
 if(before!==null)wallId(before);
 const account=q?await one(`SELECT ${publicProfile}${accountsFrom} WHERE w.key GLOB 'wall-choice:*' AND json_extract(w.value,'$.profile')=? AND ${hasPublicProfile} AND ${notHidden}`,q,user??''):null;
 if(q&&!account)return {items:[],next:null,account:null};
 // A photo ID is the cursor; do not expose its precise capture/submission
 // time or internal storage path. Read the cursor row only if still public.
 let after:any=null;
 if(before){
  after=await one(`SELECT s.id,s.submitted${publicFrom} WHERE s.id=? AND ${viewerWhere(now,user)} AND ${notHidden} ${q?"AND json_extract(w.value,'$.profile')=?":''}`,before,...(user?[user]:[]),user??'',...(q?[q]:[]));
  if(!after)return {items:[],next:null,account};
 }
 const rows=await all(`SELECT s.id,${publicProfile},(${interactionConsent}) interactive,c.end>${now} active,s.user=? mine,
  CASE WHEN ${interactionConsent} THEN c.title END title,CASE WHEN ${interactionConsent} THEN c.start END start,
  CASE WHEN ${interactionConsent} THEN s.elapsed END elapsed${publicFrom} WHERE ${viewerWhere(now,user)} AND ${notHidden}
  ${q?"AND json_extract(w.value,'$.profile')=?":''} ${after?"AND (s.submitted<? OR (s.submitted=? AND s.id<?))":''}
  ORDER BY s.submitted DESC,s.id DESC LIMIT ?`,user??'',...(user?[user]:[]),user??'',...(q?[q]:[]),...(after?[after.submitted,after.submitted,after.id]:[]),PAGE+1);
 return {items:rows.slice(0,PAGE).map(publicFacing),next:rows.length>PAGE?rows[PAGE-1].id:null,account};
}
export async function visiblePublicPhoto(id:string,viewer:string|null,now=Date.now()){
 const row=await one(`SELECT s.id,s.user,s.key,(${interactionConsent}) interactive${publicFrom} WHERE s.id=? AND ${viewerWhere(now,viewer)} AND ${notHidden}`,wallId(id),...(viewer?[viewer]:[]),viewer??'');
 if(!row)fail('Bildet er ikke offentlig tilgjengelig.',404);
 return row;
}
export async function publicWallMedia(id:string,viewer:string|null){
 const photo=await visiblePublicPhoto(id,viewer),file=await retainedPhotoFile(photo.key);
 if(!file)fail('Bildet er ikke offentlig tilgjengelig.',404);
 if((await visiblePublicPhoto(id,viewer)).key!==photo.key)fail('Bildet er ikke offentlig tilgjengelig.',404);
 return file;
}
export async function reportWallPhoto(user:string,id:string,reason:string){
 const post=await visiblePublicPhoto(id,user);
 if(post.user===user)fail('Du kan ikke rapportere ditt eget bilde.',403);
 const saved=await run('INSERT OR IGNORE INTO photo_admin_reports(id,submission,reporter,reason,created) VALUES(?,?,?,?,?)',crypto.randomUUID(),post.id,user,'Offentlig bildevegg: '+reason,Date.now());
 if(!saved.meta.changes)fail('Du har allerede rapportert dette bildet.',409);
}
export async function hideWallAuthor(user:string,id:string){
 const post=await visiblePublicPhoto(id,user);
 if(post.user===user)fail('Du kan ikke skjule din egen konto.',403);
 await run('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)',HIDDEN+user+':'+post.user,post.user);
}
export async function unhideWallAuthor(user:string,id:string){
 await run('DELETE FROM settings WHERE key=?',HIDDEN+user+':'+wallId(id));
}
export async function hiddenWallAuthors(user:string){
 const prefix=HIDDEN+user+':';
 return all('SELECT m.id,m.username FROM settings s JOIN members m ON m.id=s.value WHERE substr(s.key,1,length(?))=? ORDER BY m.username',prefix,prefix);
}

export async function moderateWallPhoto(id:string){
 const d=db(),photo=wallId(id);
 // Public moderation only: keep the private submission, time and score intact.
 await d.batch([
  d.prepare("INSERT OR IGNORE INTO settings(key,value) SELECT ?,? WHERE EXISTS(SELECT 1 FROM submissions WHERE id=?)").bind(MODERATED+photo,String(Date.now()),photo),
  d.prepare("DELETE FROM settings WHERE key=?").bind(POST+photo),
  d.prepare("UPDATE photo_admin_reports SET status='resolved',resolved_at=? WHERE submission=? AND status='open' AND reason LIKE 'Offentlig bildevegg: %'").bind(Date.now(),photo)
 ]);
}
export async function exportWallChoices(user:string){
 const preferences=await wallPreferences(user);
 const posts=preferences.mode==='public'?await all(`SELECT s.id${publicFrom} WHERE s.user=? AND ${publicWhere(Date.now())}`,user):[];
 const comments=await all("SELECT key,json_extract(value,'$.text') text,CAST(json_extract(value,'$.created') AS INTEGER) created FROM settings WHERE key GLOB 'wall-comment:*' AND json_extract(value,'$.user')=?",user);
 const reactions=await all("SELECT key,json_extract(value,'$.emoji') emoji FROM settings WHERE key GLOB 'wall-reaction:*' AND json_extract(value,'$.user')=?",user);
 return {preferences,posts,comments,reactions,hiddenAuthors:await hiddenWallAuthors(user)};
}

const publicInteraction=(now:number,user:string)=>`EXISTS(SELECT 1${publicFrom} WHERE s.id=? AND ${viewerWhere(now,user)} AND ${interactionConsent} AND ${notHidden})`;
const approvedHandle="m.status='approved' AND m.username IS NOT NULL AND length(m.username) BETWEEN 3 AND 30 AND m.username NOT GLOB '*[^a-z0-9_.]*'";
const acWithHandle="EXISTS(SELECT 1 FROM members m WHERE m.id=? AND "+approvedHandle+")";

export async function wallInteractions(photoId:string,viewer:string|null){
 const post=await visiblePublicPhoto(photoId,viewer);
 if(!post.interactive)return {comments:[],reactions:[],canPost:false};
 const commentPrefix=COMMENT+post.id+':',reactionPrefix=REACTION+post.id+':';
 const [comments,reactions,actor]=await Promise.all([
  all(`SELECT substr(entry.key,?) id,m.username,json_extract(entry.value,'$.text') text,m.id=? mine
   FROM settings entry JOIN members m ON m.id=json_extract(entry.value,'$.user')
   WHERE entry.key GLOB ? AND ${approvedHandle} AND ${notHidden}
   ORDER BY CAST(json_extract(entry.value,'$.created') AS INTEGER),entry.key LIMIT ?`,commentPrefix.length+1,viewer||'',commentPrefix+'*',viewer||'',COMMENT_LIMIT),
  all(`SELECT json_extract(entry.value,'$.emoji') emoji,COUNT(*) count,MAX(m.id=?) mine
   FROM settings entry JOIN members m ON m.id=json_extract(entry.value,'$.user')
   WHERE entry.key GLOB ? AND m.status='approved'
   GROUP BY 1`,viewer||'',reactionPrefix+'*'),
  viewer?one(`SELECT m.id FROM members m WHERE m.id=? AND ${approvedHandle}`,viewer):null,
 ]);
 // Withdrawal or moderation while these independent queries were in flight
 // must not authorize their payload from a now-invisible or archived photo.
 if(!(await visiblePublicPhoto(photoId,viewer)).interactive)return {comments:[],reactions:[],canPost:false};
 return {
  comments:comments.map(({id,username,text,mine}:{id:string;username:string;text:string;mine:number})=>({id,username,text,mine:!!mine,canDelete:!!mine||viewer===post.user})),
  reactions:reactions.filter((x:{emoji:string})=>EMOJIS.includes(x.emoji)).map(({emoji,count,mine}:{emoji:string;count:number;mine:number})=>({emoji,count,mine:!!mine})),
  canPost:!!actor,
 };
}
export async function addWallComment(photoId:string,user:string,text:string,publicConfirmed:unknown){
 if(publicConfirmed!==true)fail('Bekreft at kommentaren og brukernavnet blir offentlige.');
 if(findChatWords(text,await chatWords()).length)fail('Kommentaren inneholder ord eller fraser som ikke er tillatt.');
 const id=wallId(photoId),prefix=COMMENT+id+':',fresh=Date.now();
 const saved=await run(`INSERT INTO settings(key,value) SELECT ?,?
  WHERE ${publicInteraction(fresh,user)} AND ${acWithHandle}
  AND (SELECT count(*) FROM settings used WHERE used.key GLOB ?)<?`,
  prefix+crypto.randomUUID(),JSON.stringify({photo:id,user,text,created:fresh}),id,user,user,user,prefix+'*',COMMENT_LIMIT);
 if(!saved.meta.changes)fail('Kommentaren kunne ikke lagres. Bildet må fortsatt være offentlig, du trenger et brukernavn og kommentarfeltet kan være fullt.',409);
}
export async function setWallReaction(photoId:string,user:string,emoji:unknown){
 const id=wallId(photoId),prefix=REACTION+id+':',key=prefix+user;
 if(emoji===null){await run('DELETE FROM settings WHERE key=?',key);return;}
 if(typeof emoji!=='string'||!EMOJIS.includes(emoji))fail('Velg en gyldig reaksjon.');
 const saved=await run(`INSERT INTO settings(key,value) SELECT ?,?
  WHERE ${publicInteraction(Date.now(),user)} AND ${acWithHandle}
  AND (EXISTS(SELECT 1 FROM settings previous WHERE previous.key=?) OR (SELECT count(*) FROM settings used WHERE used.key GLOB ?)<?)
  ON CONFLICT(key) DO UPDATE SET value=excluded.value`,key,JSON.stringify({photo:id,user,emoji}),id,user,user,user,key,prefix+'*',REACTION_LIMIT);
 if(!saved.meta.changes)fail('Reaksjonen kunne ikke lagres. Bildet må fortsatt være offentlig og du trenger et brukernavn.',409);
}
function wallCommentKey(photoId:string,commentId:string){
 if(typeof commentId!=='string'||!safeProfile.test(commentId))fail('Kommentaren er utilgjengelig.',404);
 return COMMENT+wallId(photoId)+':'+commentId;
}
export async function deleteWallComment(photoId:string,commentId:string,user:string|null){
 const d=db(),key=wallCommentKey(photoId,commentId),check=user===null?'':" AND (json_extract(value,'$.user')=? OR EXISTS(SELECT 1 FROM submissions owner WHERE owner.id=? AND owner.user=?))",author=user===null?[]:[user,photoId,user];
 const result=await d.batch([
  d.prepare(`UPDATE photo_admin_reports SET status='resolved',resolved_at=? WHERE submission=? AND status='open'
   AND id IN(SELECT substr(wr.key,13) FROM settings wr WHERE wr.key GLOB 'wall-report:*' AND json_extract(wr.value,'$.photo')=? AND json_extract(wr.value,'$.comment')=?)
   AND EXISTS(SELECT 1 FROM settings WHERE key=?${check})`).bind(Date.now(),photoId,photoId,commentId,key,...author),
  d.prepare(`DELETE FROM settings WHERE key=?${check}`).bind(key,...author)
 ]);
 if(!result[1].meta.changes)fail('Kommentaren finnes ikke, eller du kan ikke slette den.',404);
}
export async function reportWallComment(photoId:string,commentId:string,user:string,reason:string){
 const d=db(),key=wallCommentKey(photoId,commentId),report=crypto.randomUUID(),now=Date.now();
 const result=await d.batch([
  d.prepare(`INSERT OR IGNORE INTO photo_admin_reports(id,submission,reporter,reason,created) SELECT ?,?,?,?,?
   WHERE ${publicInteraction(now,user)} AND EXISTS(SELECT 1 FROM settings entry JOIN members m ON m.id=json_extract(entry.value,'$.user')
    WHERE entry.key=? AND m.id!=? AND ${approvedHandle} AND ${notHidden})`)
   .bind(report,photoId,user,'Offentlig bildekommentar: '+reason,now,photoId,user,user,key,user,user),
  d.prepare("INSERT INTO settings(key,value) SELECT ?,? WHERE EXISTS(SELECT 1 FROM photo_admin_reports WHERE id=?)").bind(REPORT+report,JSON.stringify({comment:commentId,photo:photoId,reporter:user}),report),
 ]);
 if(!result[0].meta.changes)fail('Kunne ikke rapportere. Kommentaren kan være utilgjengelig, din egen eller allerede rapportert.',409);
}
