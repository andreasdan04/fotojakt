import {all,one,run} from './server';
import {notificationsEnabled} from './social-push';
import {sendPush,pushConfigured} from './push';
import {CHRISTMAS_ALBUM} from './christmas-hunts';
import {activeChristmasNotice} from './christmas-notice-times';

export async function dispatchChristmasNotice(){
 const now=Date.now(), notice=activeChristmasNotice(now);
 if(!notice||!CHRISTMAS_ALBUM)return;
 const first=await one("SELECT c.id FROM challenges c JOIN seasons s ON s.id=c.season WHERE c.season=? AND c.day='2026-12-01' AND c.daily=1 AND c.slot=1 AND c.start>? AND s.end IS NULL",CHRISTMAS_ALBUM,now);
 if(!first)return;
 const lockKey='push-campaign-lock:'+notice.key,lease=String(now+90000);
 const lock=await run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(value AS INTEGER)<?",lockKey,lease,now);
 if(!lock.meta.changes)return;
 try{
  const subs=await all(`SELECT p.* FROM push_subscriptions p JOIN members m ON m.id=p.user
    LEFT JOIN push_deliveries d ON d.id=p.id||':'||?
    WHERE m.status IN ('approved','pending') AND (p.provider='expo' OR ?=1)
    AND NOT EXISTS(SELECT 1 FROM settings s WHERE s.key='push_disabled:'||p.user AND s.value='1')
    AND (d.id IS NULL OR (d.status='pending' AND d.attempts<5 AND d.next_attempt<=?))
    ORDER BY p.created,p.id LIMIT 20`,notice.key,pushConfigured()?1:0,now);
  let accepted=0, expired=0, retry=0, skipped=0;
  for(let i=0;i<subs.length;i+=4)await Promise.all(subs.slice(i,i+4).map(async(sub:any)=>{
   const id=sub.id+':'+notice.key;
   await run("INSERT OR IGNORE INTO push_deliveries(id,subscription,challenge,kind,created) VALUES(?,?,?,?,?)",id,sub.id,first.id,notice.key,now);
   if(Date.now()>=notice.expires || !await notificationsEnabled(sub.user) || !await one("SELECT p.id FROM push_subscriptions p JOIN members m ON m.id=p.user WHERE p.id=? AND p.user=? AND m.status IN ('approved','pending')",sub.id,sub.user)){
    skipped++;await run("UPDATE push_deliveries SET status='skipped' WHERE id=?",id);return;
   }
   try{
    const status=await sendPush(sub,{title:notice.title,body:notice.body,tag:notice.key,url:'/',kind:notice.key,expires:notice.expires},Math.ceil((notice.expires-Date.now())/1000));
    if(status===404||status===410){expired++;await run("UPDATE push_deliveries SET status='expired',last_status=? WHERE id=?",status,id);await run('DELETE FROM push_subscriptions WHERE id=? AND user=?',sub.id,sub.user);return;}
    if(status>=200 && status<300){accepted++;await run("UPDATE push_deliveries SET status='sent',sent=?,attempts=attempts+1,last_status=? WHERE id=?",Date.now(),status,id);return;}
    retry++;await run("UPDATE push_deliveries SET attempts=attempts+1,last_status=?,next_attempt=? WHERE id=?",status,Date.now()+60000,id);
   }catch{retry++;await run("UPDATE push_deliveries SET attempts=attempts+1,next_attempt=? WHERE id=?",Date.now()+60000,id);}
  }));
  if(subs.length)console.info(JSON.stringify({event:'fotojakt.christmas_push',campaign:notice.key,accepted,expired,retry,skipped}));
 }finally{await run("UPDATE settings SET value=? WHERE key=? AND value=?",String(Date.now()+15000),lockKey,lease);}
}
