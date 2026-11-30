'use client';
import {useEffect,useRef,useState} from 'react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
export function TitleLabel({data,id,title}:any){const text=title??data?.titles?.[id];return text?<small className="player-title">{text}</small>:null}
export function GameNotices({game,busy,act,user}:any){
 const [open,setOpen]=useState<any>(null),seen=useRef(new Set<string>());
 useEffect(()=>{if(!open){const notice=game?.notices?.find((n:any)=>!seen.current.has(user+':'+n.id));if(notice)setOpen(notice)}},[game,open,user]);
 const close=async()=>{if(!open)return;if(await act({action:'game-seen',id:open.id},'')){seen.current.add(user+':'+open.id);setOpen(null)}};
 return <Dialog open={!!open} onOpenChange={v=>{if(!v&&!busy)close()}}><DialogContent className="!max-w-md"><DialogTitle>{open?.title||'Ny bragd'}</DialogTitle><DialogDescription>{open?.description}</DialogDescription><button className="primary" disabled={busy} onClick={close}>Rått! 🎉</button></DialogContent></Dialog>
}
export function GameProfile({game,data,busy,act}:any){if(!game)return null;return <section className="panel game-profile"><h3>👑 Dine titler</h3><label className="field">Aktiv tittel<select value={game.active||''} disabled={busy} onChange={e=>act({action:'active-title',id:e.target.value},'Tittelen er oppdatert')}><option value="">Ingen tittel</option>{game.titles.filter((t:any)=>t.earned).map((t:any)=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label><p className="muted">Vises på profilen, i kommentarer og poengtavlen.</p><details><summary>Se alle titlene</summary><div className="earned-badges">{game.titles.map((t:any)=><div className={'earned-badge '+(!t.earned?'achievement-locked':'')} key={t.id}><div><strong>{t.earned?'':'🔒 '}{t.title}</strong><small>{t.description}</small></div></div>)}</div></details><h3>🔒 Hemmelige achievements</h3><div className="earned-badges">{game.secrets.map((s:any)=><div className={'earned-badge '+(!s.earned?'achievement-locked':'')} key={s.id}><span className="medal-icon">{s.earned?'🏆':'🔒'}</span><div><strong>{s.title}</strong>{s.earned&&<small>{s.description}</small>}</div></div>)}</div></section>}

export function LightningPanel({data,clock}:any){return <>{(data.lightningWarning||[]).map((w:any)=><section className="panel lightning-panel" key={w.id}><h3>⚡ Lynjakt om {Math.max(1,Math.ceil((w.start-clock)/60000))} minutter!</h3><p>20 minutter fra felles start. Ordet kommer når jakten åpner. Push er frivillig.</p></section>)}</>}
