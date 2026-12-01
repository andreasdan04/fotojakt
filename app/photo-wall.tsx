'use client';

import {useEffect,useState} from 'react';
import {MessageCircle,Settings2} from 'lucide-react';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {WALL_EARLY_VERSION,WALL_INTERACTION_VERSION} from '@/lib/wall-version';
import StableImage from './stable-image';
import PublicWallDiscussion from './public-wall-discussion';
import SharePhoto from './share-photo';

type Preferences={mode:'private'|'public';chosen:boolean;version:string;profile?:string|null;earlySharing?:boolean};
type PublicPhoto={id:string;username:string;profile:string;title?:string|null;day?:string|null;elapsed?:number|null;interactive?:boolean;active?:boolean;mine?:boolean};
type PendingPhoto={id:string;title:string;day:string;end:number;elapsed:number};
type Page<T>={items:T[];next:string|null};
type PublicPage=Page<PublicPhoto>&{signedIn:boolean;account?:{username:string}|null;ownPending?:PendingPhoto[];nextCloseAt?:number};
type HiddenAuthor={id:string;username:string|null};

async function request<T=unknown>(url='/api/photo-wall',signal?:AbortSignal,body?:object){
 const response=await fetch(url,{cache:'no-store',signal,...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const payload=await response.json() as T&{error?:string};
 if(!response.ok)throw Error(payload?.error||'Kunne ikke hente bildeveggen.');
 return payload as T;
}
function ErrorText({error}:{error:string}){return error?<p role="alert" className="error">{error}</p>:null}

function useWallPreferences(active=true){
 const [prefs,setPrefs]=useState<Preferences|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[key,setKey]=useState(0);
 useEffect(()=>{
  if(!active)return;
  const controller=new AbortController();
  request<Preferences>('/api/photo-wall?preferences=1',controller.signal)
   .then(v=>{if(!controller.signal.aborted){setPrefs(v);setError('')}})
   .catch(e=>{if(!controller.signal.aborted)setError(e.message)});
  const updated=()=>setKey(i=>i+1);
  window.addEventListener('wall-preferences-updated',updated);
  return()=>{controller.abort();window.removeEventListener('wall-preferences-updated',updated)};
 },[active,key]);
 async function change(mode:Preferences['mode'],confirmed=false){
  setError('');setBusy(true);
  try{
   const value=await request<Preferences>(undefined,undefined,{action:'privacy',mode,version:WALL_INTERACTION_VERSION,confirmed});
   setPrefs(value);window.dispatchEvent(new Event('wall-preferences-updated'));
  }catch(e:any){setError(e.message)}finally{setBusy(false)}
 }
 return {prefs,setPrefs,error,busy,change,retry:()=>setKey(i=>i+1)};
}
function Choices({mode,busy,change}:{mode?:Preferences['mode'];busy:boolean;change:(mode:Preferences['mode'],confirmed?:boolean)=>Promise<void>}){
 const [confirm,setConfirm]=useState(false),[agree,setAgree]=useState(false);
 return confirm?<div className="space-y-3">
  <h3>Gjøre hele bildehistorikken offentlig?</h3>
  <p>Alle kan se brukernavnet ditt, jaktord, jaktdato, tiden du brukte og jaktbildene. Nye bilder kommer automatisk med når jakten er avsluttet. Innloggede kan kommentere og reagere offentlig. Bildene må kunne vises trygt og kan ikke være slettet, utløpt eller skjult av teamet. Andre kan ta kopier.</p>
  <label className="settings-check"><input type="checkbox" checked={agree} onChange={e=>setAgree(e.target.checked)} disabled={busy}/>Jeg vil vise profilen, gamle og nye jaktbilder og jakttid offentlig. Jeg har avklart at jeg kan dele bildene.</label>
  <div className="flex flex-wrap gap-2"><button type="button" className="primary" disabled={!agree||busy} onClick={async()=>{await change('public',true)}}>Bekreft offentlig profil</button>
   <button type="button" className="button" disabled={busy} onClick={()=>{setConfirm(false);setAgree(false)}}>Tilbake</button></div>
 </div>:<div className="flex flex-wrap gap-2">
  <button type="button" className="primary" disabled={busy||mode==='private'} onClick={()=>void change('private')}>Velg privat</button>
  <button type="button" className="button" disabled={busy||mode==='public'} onClick={()=>setConfirm(true)}>Velg offentlig</button>
 </div>;
}
function ChoiceDescription(){return <><p><strong>Privat:</strong> Venner og medlemmer i felles grupper kan se profilen og bildene dine der. Andre innloggede kan finne brukernavnet ditt for å legge deg til.</p><p><strong>Offentlig:</strong> Alle kan se brukernavnet og profilens bildehistorikk, også uten konto. Det gjelder tidligere bilder og nye bilder fra avsluttede jakter. Bildene kan kopieres av andre. På den offentlige feeden vises også jaktord, dato, tid brukt og nye offentlige kommentarer og reaksjoner.</p></>}
export function WallPrivacyNotice({ready=true}:{ready?:boolean}){
 const {prefs,error,busy,change}=useWallPreferences(ready);
 const [canOpen,setCanOpen]=useState(false);
 useEffect(()=>{
  if(!ready||!prefs||prefs.chosen){setCanOpen(false);return;}
  // Wait for the existing retention/season notice rather than stacking two
  // focus traps. Once this dialog opens, it owns focus until there is a choice.
  const check=()=>{
   if(document.querySelector('[role="dialog"][data-state="open"]'))return;
   observer.disconnect();setCanOpen(true);
  };
  const observer=new MutationObserver(check);
  observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-state']});
  check();return()=>observer.disconnect();
 },[ready,prefs?.chosen]);
 return <Dialog open={ready&&canOpen&&!!prefs&&!prefs.chosen}>
  <DialogContent showCloseButton={false} className="!max-w-md max-h-[92dvh] overflow-y-auto" onEscapeKeyDown={e=>e.preventDefault()} onPointerDownOutside={e=>e.preventDefault()}>
   <DialogTitle>Hvem kan se bildene dine?</DialogTitle>
   <DialogDescription>Velg hvem som skal se profilen og bildehistorikken din. Privat er standard.</DialogDescription>
   <ChoiceDescription/>
   <ErrorText error={error}/>
   <Choices busy={busy} change={change}/>
   <p className="muted">Du kan bytte når som helst under Bilder → Offentlig → Min deling.</p>
  </DialogContent>
 </Dialog>;
}

function OwnWall({onChange}:{onChange:()=>void}){
 const {prefs,setPrefs,error:prefError,busy:prefBusy,change,retry}=useWallPreferences();
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [hidden,setHidden]=useState<HiddenAuthor[]|null>(null);
 async function changeEarly(enabled:boolean){
  setError('');setBusy(true);
  try{
   setPrefs(await request<Preferences>(undefined,undefined,{action:'early-sharing',enabled,version:WALL_EARLY_VERSION}));
   onChange();
  }catch(e:any){setError(e.message)}finally{setBusy(false)}
 }
 async function loadHidden(){
  try{setHidden((await request<{items:HiddenAuthor[]}>('/api/photo-wall?hidden=1')).items)}
  catch(e:any){setError(e.message)}
 }
 async function unhide(id:string){
  setError('');setBusy(true);
  try{await request(undefined,undefined,{action:'unhide',id});await loadHidden();onChange()}
  catch(e:any){setError(e.message)}finally{setBusy(false)}
 }
 return <section className="panel space-y-3" aria-label="Administrer egen deling">
  <h3>Min deling</h3>
  <ChoiceDescription/>
  <ErrorText error={prefError}/>
  {!prefs&&prefError&&<button type="button" className="button" onClick={retry}>Prøv igjen</button>}
  {prefs&&<><p>Nå: <strong>{prefs.mode==='public'?'Offentlig profil og bildehistorikk':'Privat'}</strong></p>
   {prefs.mode==='public'&&prefs.profile&&<a className="button" href={'/bildevegg?bruker='+encodeURIComponent(prefs.profile)}>Åpne din offentlige profil</a>}
   {prefs.mode==='public'&&!prefs.chosen&&<p>Profilen din viser allerede bilder. Bekreft på nytt hvis du også vil vise jakttid og åpne for kommentarer og reaksjoner.</p>}
   <Choices key={prefs.mode+String(prefs.chosen)} mode={prefs.chosen?prefs.mode:undefined} busy={prefBusy||busy} change={async(mode,confirmed)=>{
    if(mode==='private'&&prefs.mode==='public'&&!window.confirm('Skjul profilen og alle bildene dine fra den offentlige bildeveggen? Dette sletter ingen bilder.'))return;
    await change(mode,confirmed);onChange();
   }}/></>}
  {prefs?.mode==='public'&&prefs.chosen&&<div className="profile-settings">
   <h4>Del under pågående jakt</h4>
   <p>Hvis du slår på dette, kan innloggede deltakere som har levert i samme jakt se bildet og jakttiden din før jakten er ferdig. Uten dette vises bildet offentlig først etter jaktslutt. Valget gjelder også pågående jakt.</p>
   <button type="button" className="button" disabled={busy||prefBusy} onClick={()=>{if(prefs.earlySharing||window.confirm('Del innlevering og jakttid under pågående jakt med deltakere som allerede har levert?'))void changeEarly(!prefs.earlySharing)}}>{prefs.earlySharing?'Slå av deling under jakt':'Slå på deling under jakt'}</button>
  </div>}
  <p className="muted">Hvor lenge bilder lagres, velger du separat under Profil → Innstillinger → Personvern → Bildelagring.</p>
  <ErrorText error={error}/>
  <details onToggle={e=>{if(e.currentTarget.open&&!hidden)void loadHidden()}}>
   <summary>Skjulte brukere på veggen</summary>
   {hidden?.length===0&&<p>Du har ikke skjult noen.</p>}
   {hidden?.map(u=><div key={u.id} className="flex flex-wrap items-center gap-2"><span>@{u.username||'bruker'}</span><button type="button" className="button" disabled={busy} onClick={()=>unhide(u.id)}>Vis igjen</button></div>)}
  </details>
 </section>;
}

function displayElapsed(ms:number){
 const n=Math.max(0,ms),h=Math.floor(n/3600000),m=Math.floor(n/60000)%60,s=Math.floor(n/1000)%60;
 return (h?h+':':'')+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+'.'+String(Math.floor(n%1000)).padStart(3,'0');
}
function displayDay(day:string|null|undefined){
 if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day))return '';
 const n=new Date(day+'T12:00:00Z');return Number.isNaN(n.getTime())?'':new Intl.DateTimeFormat('nb-NO',{dateStyle:'medium',timeZone:'Europe/Oslo'}).format(n);
}

export default function PublicPhotoWall({app=false,initialProfile=null}:{app?:boolean;initialProfile?:string|null}){
 const [profile,setProfile]=useState<string|null>(initialProfile),[page,setPage]=useState<PublicPage|null>(null);
 const [preview,setPreview]=useState<PendingPhoto|null>(null),[discussion,setDiscussion]=useState<string|null>(null);
 const [signedIn,setSignedIn]=useState(false),[selected,setSelected]=useState<PublicPhoto|null>(null),[report,setReport]=useState(false),[reason,setReason]=useState('');
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[manage,setManage]=useState(false),[revision,setRevision]=useState(0);
 const query='/api/photo-wall'+(profile?'?bruker='+encodeURIComponent(profile):app?'?view=app':'');
 const closes=page?.nextCloseAt??Infinity;
 useEffect(()=>{
  if(!Number.isFinite(closes))return;
  const timer=setTimeout(()=>{setPreview(null);setRevision(n=>n+1)},Math.max(250,Math.min(2147480000,closes-Date.now()+750)));
  return()=>clearTimeout(timer);
 },[closes]);
 useEffect(()=>{
  const controller=new AbortController();setPage(null);setError('');
  (async()=>{
   const initial=await request<PublicPage>(query,controller.signal);
   if(controller.signal.aborted)return;
   setPage(initial);setSignedIn(initial.signedIn);
   if(!app||!initial.signedIn||profile)return;
   // Paint the feed and start priority photos before archive maintenance.
   await new Promise(resolve=>setTimeout(resolve,900));
   let recovered=0;
   try{
    for(let batch=0;batch<4&&!controller.signal.aborted;batch++){
     const result=await request<{recovered:number;more:boolean}>(undefined,controller.signal,{action:'refresh-archive'});
     recovered+=result.recovered;
     if(!result.more)break;
    }
   }catch{/* The existing feed remains usable during a repair failure. */}
   if(recovered&&!controller.signal.aborted){
    const updated=await request<PublicPage>(query,controller.signal);
    if(!controller.signal.aborted)setPage(updated);
   }
  })().catch(e=>{if(!controller.signal.aborted)setError(e.message)});
  return()=>controller.abort();
 },[app,profile,query,revision]);
 async function more(){
  if(!page?.next||busy)return;setBusy(true);setError('');
  try{const next=await request<PublicPage>(query+(query.includes('?')?'&':'?')+'before='+encodeURIComponent(page.next));setPage(old=>({...next,ownPending:old?.ownPending,nextCloseAt:old?.nextCloseAt,items:[...old?.items||[],...next.items]}))}
  catch(e:any){setError(e.message)}finally{setBusy(false)}
 }
 function openPhoto(photo:PublicPhoto){setSelected(photo);setReason('');setReport(false);setError('')}
 async function act(action:'report'|'hide'){
  if(!selected||busy)return;
  setBusy(true);setError('');setMessage('');
  try{await request(undefined,undefined,{action,id:selected.id,reason});setSelected(null);setReport(false);setReason('');
   setMessage(action==='report'?'Bildet er rapportert.':'Kontoen er skjult på din bildevegg.');
   if(action==='hide')setRevision(n=>n+1);
  }catch(e:any){setError(e.message)}finally{setBusy(false)}
 }
 const sections:{key:string;items:PublicPhoto[]}[]=[];
 for(const photo of page?.items||[]){
  const key=JSON.stringify([photo.day??null,photo.title??null,!!photo.active]);
  const last=sections.at(-1);
  if(last?.key===key)last.items.push(photo);else sections.push({key,items:[photo]});
 }
 return <section className="feed-wrap public-wall" aria-label="Offentlige bilder">
  <div className="feed-toolbar public-wall-toolbar">
   <h2>{profile&&page?.account?'@'+page.account.username:'Offentlig bildevegg'}</h2>
   {app&&<button type="button" className="button compact-filter" aria-expanded={manage} onClick={()=>setManage(v=>!v)}><Settings2 size={16} aria-hidden="true"/> Min deling</button>}
   {profile&&<button type="button" className="button" onClick={()=>{setDiscussion(null);setProfile(null)}}>Hele bildeveggen</button>}
  </div>
  <p className="feed-selection public-wall-note">Lever i samme jakt for å se bilder som er delt under jakten. Resten vises etter jaktslutt.{!app&&<> <a className="underline" href="/personvern">Kontakt Foto Jakt</a> om noe bør tas ned.</>}</p>
  {manage&&<OwnWall onChange={()=>setRevision(n=>n+1)}/>}
  {!selected&&<ErrorText error={error}/>}
  {!!message&&<p role="status">{message}</p>}
  {!page&&!error&&<p role="status" className="feed-selection">Laster offentlige bilder …</p>}
  {!page&&error&&<button type="button" className="button" onClick={()=>setRevision(n=>n+1)}>Prøv igjen</button>}
  {page?.ownPending?.filter(photo=>!page.items.some(item=>item.id===photo.id)).map((photo,index)=><section className="feed-day" key={photo.id}>
   <div className="day-divider"><span>{displayDay(photo.day)}</span><h3>{photo.title} <span className="hunt-status hunt-status-active">Pågår</span></h3><p>Din innlevering er ikke delt på Offentlig ennå.</p></div>
   <article className="photo feed-post">
    <div className="post-header"><strong>Mitt bilde</strong><span className="hunt-status hunt-status-complete">Bare synlig for deg her</span></div>
    <button type="button" className="post-image block w-full cursor-zoom-in" onClick={()=>setPreview(photo)} aria-label="Åpne min innlevering">
     <StableImage src={'/api/photo/'+encodeURIComponent(photo.id)} alt="Min innlevering" loading={index===0?'eager':'lazy'} fetchPriority={index===0?'high':'auto'} decoding="async"/>
     <span className="photo-labels"><span className="photo-time" aria-label="Tid brukt">{displayElapsed(photo.elapsed)}</span></span>
    </button>
   </article>
  </section>)}
  {page?.items.length===0&&<p className="panel">{profile?'Ingen offentlige bilder fra denne kontoen.':'Ingen offentlige bilder å vise ennå.'}</p>}
  {sections.map(({key,items},sectionIndex)=><section className="feed-day" key={key+':'+items[0].id}>
   <div className="day-divider">{items[0].day&&<span>{displayDay(items[0].day)}</span>}<h3>{items[0].title||'Tidligere jakter'} {items[0].active&&<span className="hunt-status hunt-status-active">Pågår</span>}</h3></div>
   <div className="feed-posts">{items.map((photo,index)=><article key={photo.id} className="photo feed-post">
    <div className="post-header"><a className="post-author no-underline" href={'/bildevegg?bruker='+encodeURIComponent(photo.profile)} onClick={e=>{if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();setDiscussion(null);setProfile(photo.profile)}}}>
     <span className="avatar" aria-hidden="true">{photo.username.slice(0,1).toUpperCase()}</span><span><strong>@{photo.username}</strong><small>Offentlig · Foto Jakt</small></span>
    </a></div>
    <button type="button" className="post-image block w-full cursor-zoom-in" onClick={()=>openPhoto(photo)} aria-label={'Åpne bildet til @'+photo.username+' i stor visning'}>
     <StableImage src={'/api/photo-wall/media/'+encodeURIComponent(photo.id)} alt={'Offentlig bilde fra @'+photo.username} loading={sectionIndex===0&&index===0?'eager':'lazy'} fetchPriority={sectionIndex===0&&index===0&&!page?.ownPending?.length?'high':'auto'} decoding="async"/>
     {photo.elapsed!=null&&<span className="photo-labels"><span className="photo-time" aria-label="Tid brukt">{displayElapsed(photo.elapsed)}</span></span>}
    </button>
    <div className="photo-body space-y-3">
     <div className="flex flex-wrap items-center gap-2">
      {photo.interactive&&<button type="button" className="button" aria-expanded={discussion===photo.id} onClick={()=>setDiscussion(old=>old===photo.id?null:photo.id)}><MessageCircle size={16} aria-hidden="true"/> Kommentarer og reaksjoner</button>}
      {app&&photo.mine&&!photo.active&&<SharePhoto photo={{id:photo.id,name:'chat'}}/>}
     </div>
     {photo.interactive&&discussion===photo.id&&selected?.id!==photo.id&&<PublicWallDiscussion key={photo.id} id={photo.id} signedIn={signedIn} active={photo.active}/>}
    </div>
   </article>)}</div>
  </section>)}
  {page?.next&&<div className="feed-toolbar"><button type="button" className="button" disabled={busy} onClick={more}>Vis flere bilder</button></div>}
  <Dialog open={!!preview} onOpenChange={v=>{if(!v)setPreview(null)}}>
   <DialogContent className="!max-w-lg max-h-[92dvh] overflow-y-auto">
    <DialogTitle>Min innlevering</DialogTitle>
    <DialogDescription>Bare du ser bildet her nå. Sjekk deling under Bilder → Offentlig → Min deling.</DialogDescription>
    {preview&&<img src={'/api/photo/'+encodeURIComponent(preview.id)} alt="Min innlevering i stor visning" className="max-h-[55dvh] w-full object-contain"/>}
   </DialogContent>
  </Dialog>
  <Dialog open={!!selected} onOpenChange={v=>{if(!v&&!busy){setSelected(null);setError('')}}}>
   <DialogContent className="!max-w-lg max-h-[92dvh] overflow-y-auto">
    <DialogTitle>Bilde fra @{selected?.username}</DialogTitle>
    <DialogDescription>{selected?.elapsed!=null?displayElapsed(selected.elapsed)+' · ':''}{selected?.active?'Delt med deltakere som har levert.':'Delt fra en offentlig profil.'}</DialogDescription>
    {selected&&<img src={'/api/photo-wall/media/'+encodeURIComponent(selected.id)} alt={'Offentlig bilde fra @'+selected.username} className="max-h-[55dvh] w-full object-contain"/>}
    <ErrorText error={error}/>
    {selected?.interactive&&<PublicWallDiscussion key={selected.id} id={selected.id} signedIn={signedIn} active={selected.active}/>}
    {signedIn?<div className="space-y-2">
     {report?<form className="space-y-2" onSubmit={e=>{e.preventDefault();void act('report')}}>
      <label className="field">Hvorfor rapporterer du dette bildet?<textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={240} required/></label>
      <button type="submit" className="primary" disabled={busy||!reason.trim()}>Send rapport</button>
     </form>:<div className="flex flex-wrap gap-2"><button type="button" className="button" onClick={()=>setReport(true)}>Rapporter bildet</button><button type="button" className="button" onClick={()=>act('hide')} disabled={busy}>Skjul på min vegg</button></div>}
    </div>:<a className="underline" href="/personvern">Rapporter bildet til Foto Jakt</a>}
   </DialogContent>
  </Dialog>
 </section>;
}
