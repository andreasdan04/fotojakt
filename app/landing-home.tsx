import Brand from './brand';
import FacebookLink from './facebook-link';
import LandingInstall from './landing-install';
import {landingPhotos} from './landing-gallery';
import {ChristmasTrim} from './seasonal-theme';

function Viewfinder(){
 return <svg className="fj-viewfinder" viewBox="0 0 620 530" role="img" aria-label="Illustrasjon av fjell og nordlys gjennom en kamerasøker" preserveAspectRatio="xMidYMid slice">
 <defs>
  <linearGradient id="fj-sky" x2="0" y2="1"><stop stopColor="#101a3d"/><stop offset="1" stopColor="#397897"/></linearGradient>
  <linearGradient id="fj-sea" x2="0" y2="1"><stop stopColor="#21475f"/><stop offset="1" stopColor="#0d1a33"/></linearGradient>
  <linearGradient id="fj-ribbon"><stop stopColor="#54d3ba" stopOpacity="0"/><stop offset=".48" stopColor="#8de6c7"/><stop offset="1" stopColor="#97aafc" stopOpacity="0"/></linearGradient>
  <filter id="fj-glow"><feGaussianBlur stdDeviation="11"/></filter>
 </defs>
 <rect width="620" height="530" fill="url(#fj-sky)"/>
 <path d="M-55 250C120 220 129 49 294 120s145 25 381-85" fill="none" stroke="url(#fj-ribbon)" strokeWidth="32" filter="url(#fj-glow)" opacity=".75"/>
 <path d="M-55 250C120 220 129 49 294 120s145 25 381-85" fill="none" stroke="url(#fj-ribbon)" strokeWidth="3" opacity=".65"/>
 <g fill="#d9eee8" opacity=".78"><circle cx="72" cy="77" r="1.5"/><circle cx="127" cy="111" r="1"/><circle cx="215" cy="55" r="1.3"/><circle cx="346" cy="82" r="1"/><circle cx="390" cy="38" r="1.6"/><circle cx="476" cy="98" r="1"/><circle cx="548" cy="134" r="1.4"/></g>
 <path d="M0 370 116 227 153 260 227 164 282 239 302 220 414 348 487 298 620 364V530H0Z" fill="#203751"/>
 <path d="m152 260 75-96 55 75-27-14-24-17-19 24-17-3-24 23Z" fill="#aecbd4"/>
 <path d="m273 284 101-100 89 83 42-35 115 124v174H0v-142l105-61 73 7Z" fill="#142740"/>
 <path d="m315 241 59-57 56 51-30-10-14 1-13-20-23 26-11-3Z" fill="#88aabc"/>
 <path d="M0 402c109-17 224 14 324-2s172-32 296-7v137H0Z" fill="url(#fj-sea)"/>
 <path d="M63 427h154m120 11h88m-152 47h111m-273-27h61m289-39h93" stroke="#83b1b3" strokeOpacity=".24" strokeWidth="2" strokeLinecap="round"/>
 <g stroke="#e1f3ed" strokeOpacity=".8" strokeWidth="2" fill="none"><path d="M46 99V46h53m422 0h53v53M46 431v53h53m422 0h53v-53"/><path d="M300 265h20m-10-10v20" strokeOpacity=".45"/></g>
 <circle cx="542" cy="472" r="4" fill="#d9ffe9"/>
 </svg>;
}

export default function LandingHome(){
 const hero=landingPhotos[0];
 return <main className="fj-landing">
  <header className="fj-landing-nav">
   <Brand/>
   <nav aria-label="Forsidemeny"><a className="fj-landing-nav-link" href="#slik-spiller-du">Slik spiller du</a><a className="fj-landing-nav-link" href="#hjemskjerm">Installer</a><a className="fj-landing-button fj-landing-primary fj-landing-small" href="/app">Åpne appen</a></nav>
  </header>
  <section className="fj-landing-hero" aria-labelledby="landing-title">
   <div className="fj-landing-intro">
    <p className="fj-landing-kicker">En fotojakt for venner og familie</p>
    <h1 id="landing-title">Se det vanlige <span>med nye øyne.</span></h1>
    <p>Et jaktord, et kamera og et motiv du kanskje går forbi hver dag. Ta bildet, se hva de andre fant, og samle poeng underveis.</p>
    <div className="fj-landing-actions"><a className="fj-landing-button fj-landing-primary" href="/app">Åpne Foto Jakt</a><a className="fj-landing-button fj-landing-secondary" href="#hjemskjerm">Legg til på hjemskjermen</a></div>
    <p className="fj-landing-note">Spill i private grupper. Du velger selv om du vil ha varsler. <a className="underline" href="/bildevegg">Se den offentlige bildeveggen</a>.</p>
   </div>
   <figure className="fj-landing-figure" aria-label={hero?'Foto fra Andreas':'Illustrert kamerasøker'}>
    {hero?<img src={hero.src} srcSet={hero.srcSet} sizes="(max-width: 740px) 90vw, 510px" alt={hero.alt} width={620} height={530} fetchPriority="high" style={{objectPosition:hero.position}}/>:<Viewfinder/>}
    <figcaption><span>FOTO JAKT</span><span>{hero?.caption??'Illustrasjon'}</span></figcaption>
   </figure>
  </section>
  <section className="fj-landing-how" id="slik-spiller-du" aria-labelledby="play-title">
   <div><p className="fj-landing-kicker">Slik spiller du</p><h2 id="play-title">Fra ord til bilde</h2></div>
   <ol><li><span>01</span><div><h3>Åpne dagens jakt</h3><p>Start når du er klar. Da vises ordet, og din tid begynner.</p></div></li><li><span>02</span><div><h3>Finn motivet</h3><p>Ta et nytt bilde som viser ordet. Se deg rundt hjemme, på jobb eller i nærmiljøet.</p></div></li><li><span>03</span><div><h3>Lever og sammenlign</h3><p>Se hvordan vennene dine tolket ordet, og følg poengtavla.</p></div></li></ol>
  </section>
  {landingPhotos.length>1&&<section className="fj-landing-photo-row" aria-label="Bilder fra Andreas">{landingPhotos.slice(1).map(photo=><figure key={photo.src}><img src={photo.src} alt={photo.alt} loading="lazy" width={480} height={360} style={{objectPosition:photo.position}}/><figcaption>{photo.caption}</figcaption></figure>)}</section>}
  <section className="fj-landing-how" aria-labelledby="facebook-title">
   <div><p className="fj-landing-kicker">Følg oss</p><h2 id="facebook-title">Foto Jakt på Facebook</h2></div>
   <div><p>Få med deg nyheter fra Foto Jakt og når nye fotojakter starter.</p><div className="fj-landing-actions"><FacebookLink className="fj-landing-button fj-landing-secondary"/></div></div>
  </section>
  <section className="fj-landing-install holiday-trim-host" id="hjemskjerm" aria-labelledby="install-title">
   <ChristmasTrim/>
   <div><p className="fj-landing-kicker">Rett inn i appen</p><h2 id="install-title">Foto Jakt på hjemskjermen</h2><p>Bruk appikonet til å åpne spillet direkte, uten å gå via forsiden.</p><div className="fj-landing-actions"><a className="fj-landing-button fj-landing-primary" href="/app">Gå til appen</a><LandingInstall/></div></div>
   <dl><div><dt>iPhone og iPad</dt><dd>Åpne <strong>appen</strong> i Safari, trykk <strong>Del</strong>, så <strong>Legg til på Hjem-skjerm</strong>. Velg <strong>Åpne som nettapp</strong> hvis valget vises.</dd></div><div><dt>Android</dt><dd>Åpne appen i Chrome, trykk på menyen og velg <strong>Installer app</strong> eller <strong>Legg til på startskjermen</strong>.</dd></div></dl>
  </section>
 </main>;
}
