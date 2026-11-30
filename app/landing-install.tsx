'use client';

import {useEffect,useState} from 'react';
import {installedAppDestination} from '@/lib/pwa-entry';
type InstallPrompt=Event & {prompt:()=>Promise<void>,userChoice:Promise<{outcome:string}>};
export default function LandingInstall(){
 const [prompt,setPrompt]=useState<InstallPrompt|null>(null);
 useEffect(()=>{
  const standalone=window.matchMedia('(display-mode: standalone)').matches||Boolean((navigator as Navigator&{standalone?:boolean}).standalone);
  const destination=installedAppDestination(standalone,location.search,location.hash);
  if(destination){location.replace(destination);return;}
  if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{});
  const available=(event:Event)=>{event.preventDefault();setPrompt(event as InstallPrompt)};
  const installed=()=>setPrompt(null);
  window.addEventListener('beforeinstallprompt',available);
  window.addEventListener('appinstalled',installed);
  return()=>{window.removeEventListener('beforeinstallprompt',available);window.removeEventListener('appinstalled',installed)};
 },[]);
 if(!prompt)return null;
 return <button className="fj-landing-button fj-landing-secondary" onClick={async()=>{await prompt.prompt();await prompt.userChoice;setPrompt(null)}}>Installer Foto Jakt</button>;
}
