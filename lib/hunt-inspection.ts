import {one,run,db,fail,str} from './server';
import {requireHuntReview} from './hunt-review';
import {type Reviewer} from './judging';
const key=(actor:Reviewer,challenge:string)=>'hunt-inspection:'+actor.userId+':'+challenge;
export async function inspectionAccess(actor:Reviewer,challenge:string,now=Date.now()){
 const row=await one('SELECT value FROM settings WHERE key=?',key(actor,challenge));
 if(!row)return null;
 try{const grant=JSON.parse(row.value);return grant.expires>now&&grant.session===actor.sessionToken&&grant.role===actor.role?{expires:grant.expires}:null}catch{return null}
}
export async function requireInspection(actor:Reviewer,challenge:string){
 const access=await inspectionAccess(actor,challenge);if(!access)fail('Oppgi formål i innleveringspanelet før du åpner bilder. Innsyn varer i 10 minutter.',403);return access;
}
export async function openInspection(actor:Reviewer,challengeValue:unknown,reasonValue:unknown){
 const challenge=str(challengeValue,100),reason=str(reasonValue,240),now=Date.now();
 if(reason.length<10)fail('Beskriv kontrollformålet med minst 10 tegn.');
 await requireHuntReview(challenge,actor.userId,now);
 const expires=now+600000;
 // Bind to the current authenticated staff session and role; never store raw cookies.
 const d=db();await d.batch([
 d.prepare('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key(actor,challenge),JSON.stringify({session:actor.sessionToken,role:actor.role,expires})),
 d.prepare('INSERT INTO settings(key,value) VALUES (?,?)').bind('privacy-audit:'+now+':'+crypto.randomUUID(),JSON.stringify({actor:actor.userId,action:'hunt-inspection-open',challenge,reason,created:now}))]);
 return {ok:true,expires};
}
export async function closeInspection(actor:Reviewer,challengeValue:unknown){await run('DELETE FROM settings WHERE key=?',key(actor,str(challengeValue,100)));return {ok:true};}
