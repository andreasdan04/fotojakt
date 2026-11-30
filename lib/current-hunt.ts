import {osloDay} from './hunt-times';

type Album={id:string;name?:string;start:number;end?:number|null;last_day?:string|null;running?:number};
type Hunt={id:string;start:number|null;end:number|null;lightning?:number};

export const albumTimelineQuery=`
 SELECT a.*, EXISTS (
  SELECT 1 FROM challenges c
  WHERE c.season=a.id AND c.start<=? AND c.end>?
 ) running FROM seasons a ORDER BY a.start DESC, a.id ASC
`;

export function selectHuntAlbum<T extends Album>(albums:T[],now:number,requested?:string|null){
 const day=osloDay(now);
 const started=albums.filter(a=>a.start<=now);
 const open=started.filter(a=>a.end==null||a.end>now);
 const current=open.find(a=>a.running)||open.find(a=>!a.last_day||a.last_day>=day)||null;
 return {current,selected:albums.find(a=>a.id===requested)||current||started[0]||null};
}

export function defaultHuntId(hunts:Hunt[],now:number){
 const started=hunts.filter(h=>h.start!=null&&h.start<=now).sort((a,b)=>b.start!-a.start!||a.id.localeCompare(b.id));
 const running=started.filter(h=>h.end!=null&&h.end>now);
 return (running.find(h=>!h.lightning)||running[0]||started[0])?.id||'';
}
