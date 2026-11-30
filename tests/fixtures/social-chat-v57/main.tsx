import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import Social from '../../../app/social';
import Discussion from '../../../app/discussion';
import '../../../app/globals.css';
const user={id:'fixture-a',name:'Alex',status:'approved'}
function Fixture(){
 const [room,setRoom]=useState(''),[chat,setChat]=useState(false);
 useEffect(()=>{function open(e:Event){setRoom((e as CustomEvent).detail.room);setChat(true)}window.addEventListener('open-chat',open);return()=>window.removeEventListener('open-chat',open)},[]);
 return <main style={{padding:12}}><button onClick={()=>{setRoom('');setChat(!chat)}}>{chat?'Vis venner':'Vis chat'}</button>{chat?<Discussion initialRoom={room} user={user} onProfile={()=>{}} onGroups={()=>setChat(false)}/>:<Social user={user} onProfile={()=>{}}/>}</main>
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
