'use client';

import {useEffect,useState} from 'react';

const emojis=['❤️','👍','😂','👏','🔥','📸'];
const reactionsLabel=['Hjerte','Liker','Latter','Applaus','Ild','Kamera'];
type Comment={id:string;text:string;username:string;mine:boolean;canDelete?:boolean};
type Discussion={comments:Comment[];reactions:{emoji:string;count:number;mine:boolean}[];canPost:boolean};

export default function PublicWallDiscussion({id,signedIn,active=false}:{id:string;signedIn:boolean;active?:boolean}){
 const [data,setData]=useState<Discussion|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [draft,setDraft]=useState(''),[report,setReport]=useState(''),[reason,setReason]=useState(''),[message,setMessage]=useState(''),[retry,setRetry]=useState(0);
 async function load(signal?:AbortSignal){
  const r=await fetch('/api/photo-wall?interactions='+encodeURIComponent(id),{cache:'no-store',signal}),
   x=await r.json() as Discussion&{error?:string};
  if(!r.ok)throw Error(x.error||'Kunne ikke hente kommentarfeltet.');
  if(!signal?.aborted)setData(x);
 }
 useEffect(()=>{const c=new AbortController();setError('');load(c.signal).catch(e=>{if(!c.signal.aborted)setError(e.message)});return()=>c.abort()},[id,retry]);
 async function act(action:string,fields:object,after?:()=>void){
  if(busy)return;setBusy(true);setError('');setMessage('');
  try{
   const r=await fetch('/api/photo-wall',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,action,...fields})}),j=await r.json() as {error?:string};
   if(!r.ok)throw Error(j.error||'Kunne ikke lagre.');
   after?.();await load();
  }catch(e){setError(e instanceof Error?e.message:'Kunne ikke lagre.')}finally{setBusy(false)}
 }
 return <section className="photo-social space-y-3" aria-label="Offentlig kommentarfelt">
  <h3>Reaksjoner og kommentarer</h3>
  {error&&<p role="alert" className="error">{error}</p>}
  {message&&<p role="status">{message}</p>}
  {!data?(error?<button type="button" className="button" onClick={()=>setRetry(n=>n+1)}>Prøv igjen</button>:<p role="status">Laster kommentarfeltet …</p>):<>
   <div className="flex flex-wrap gap-2" aria-label="Reaksjoner">
    {emojis.map((emoji,i)=>{const item=data.reactions.find(r=>r.emoji===emoji);return data.canPost||item?.count||item?.mine?<button type="button" className={'button '+(item?.mine?'reacted':'')} key={emoji} aria-label={reactionsLabel[i]+(item?.count?' · '+item.count:'')} aria-pressed={!!item?.mine} disabled={busy||(!data.canPost&&!item?.mine)} onClick={()=>act('reaction',{emoji:item?.mine?null:emoji})}>{emoji}{item?.count?' '+item.count:''}</button>:null})}
   </div>
   {!data.comments.length&&<p className="muted">Ingen kommentarer ennå.</p>}
   {data.comments.map(c=><article className="comment-card space-y-2" key={c.id}>
    <strong>@{c.username}</strong><p className="break-words whitespace-pre-wrap">{c.text}</p>
    <div className="flex flex-wrap gap-2">
     {(c.mine||c.canDelete)&&<button type="button" className="button" disabled={busy} onClick={()=>{if(window.confirm('Slette denne offentlige kommentaren?'))void act('delete-comment',{comment:c.id})}}>Slett kommentar</button>}
     {signedIn&&!c.mine&&<button type="button" className="button" disabled={busy} onClick={()=>{setReport(c.id);setReason('')}}>Rapporter</button>}
    </div>
    {report===c.id&&<form className="space-y-2" onSubmit={e=>{e.preventDefault();void act('report-comment',{comment:c.id,reason},()=>{setReport('');setReason('');setMessage('Kommentaren er rapportert.')})}}>
     <label className="field">Hvorfor rapporterer du kommentaren?<textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={180} required/></label>
     <button type="submit" className="primary" disabled={busy||!reason.trim()}>Send rapport</button> <button type="button" className="button" disabled={busy} onClick={()=>setReport('')}>Avbryt</button>
    </form>}
   </article>)}
   {data.canPost?<form className="space-y-2" onSubmit={e=>{e.preventDefault();void act('comment',{text:draft,public:true},()=>setDraft(''))}}>
    <label className="field">Skriv en offentlig kommentar<textarea rows={2} maxLength={400} value={draft} onChange={e=>setDraft(e.target.value)} required/></label>
    <p className="muted">{active?'Bare deltakere som kan se bildet, kan lese kommentaren nå. Etter jakten kan alle se den og brukernavnet ditt.':'Alle kan se kommentaren og brukernavnet ditt.'} Det gjør ikke profilen eller bildene dine offentlige.</p>
    <button type="submit" className="primary" disabled={busy||!draft.trim()}>Publiser kommentar</button>
   </form>:<p className="muted">{signedIn?'Velg et brukernavn i Foto Jakt for å kommentere.':<>Alle kan lese. <a className="underline" href="/app">Logg inn i Foto Jakt</a> for å kommentere eller reagere.</>}</p>}
  </>}
 </section>;
}
