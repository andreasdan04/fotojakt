import {env} from 'cloudflare:workers';
import {all, db, one} from './server';

const config=env as {CHRISTMAS_ALBUM_ID?:string;CHRISTMAS_MOTIFS_JSON?:string};
export const CHRISTMAS_ALBUM=config.CHRISTMAS_ALBUM_ID?.trim()||'';
const FIRST_DAY = '2026-12-01', LAST_DAY = '2026-12-24';
const APPLIED_KEY = 'christmas-hunts:2026:v1';
let motifs: string[][]=[];
try {
 const plan:unknown=JSON.parse(config.CHRISTMAS_MOTIFS_JSON||'null');
 if(Array.isArray(plan)&&plan.length===24&&plan.every(row=>Array.isArray(row)&&row.length===2&&row.every(word=>typeof word==='string'&&word.trim()&&word.length<=80)))motifs=plan;
}catch{}
export function christmasMotif(day:string, slot:number) {
 if(day<FIRST_DAY || day>LAST_DAY || (slot!==1&&slot!==2))return null;
 const title=motifs[Number(day.slice(-2))-1]?.[slot-1];
 return title?{title,details:`Ta bilde av «${title.toLocaleLowerCase('nb-NO')}» som du har hjemme eller finner der du er, for eksempel på jobb.`}:null;
}

// A one-off, idempotent update of this already scheduled album. No edits to
// hunts that have opened, or any writes to starts, uploads, deadlines or scores.
export async function applyChristmasHunts(now=Date.now()){
 if(!CHRISTMAS_ALBUM||motifs.length!==24||now>=Date.parse('2026-12-25T00:00:00+01:00') || await one('SELECT 1 FROM settings WHERE key=?',APPLIED_KEY))return;
 const rows=await all('SELECT c.id,c.day,c.slot,c.start FROM challenges c JOIN seasons s ON s.id=c.season WHERE c.season=? AND c.daily=1 AND c.day BETWEEN ? AND ? AND c.slot IN (1,2) AND s.end IS NULL',CHRISTMAS_ALBUM,FIRST_DAY,LAST_DAY);
 if(rows.length!==48)return;
 const d=db();
 const q=rows.flatMap((r:any)=>{
  const motif=christmasMotif(r.day,r.slot);
  if(!motif||r.start<=now)return [];
  return [d.prepare(`UPDATE challenges SET title=?,details=? WHERE id=? AND season=? AND start>? AND NOT EXISTS(SELECT 1 FROM settings WHERE key=?) AND NOT EXISTS(SELECT 1 FROM starts WHERE challenge=?) AND NOT EXISTS(SELECT 1 FROM submissions WHERE challenge=?) AND season IN(SELECT id FROM seasons WHERE end IS NULL)`)
    .bind(motif.title,motif.details,r.id,CHRISTMAS_ALBUM,now,APPLIED_KEY,r.id,r.id)];
 });
 q.push(d.prepare("INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)").bind(APPLIED_KEY,String(now)));
 await d.batch(q);
}
