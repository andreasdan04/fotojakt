import type {Metadata} from 'next';
import Brand from '../brand';
import PublicPhotoWall from '../photo-wall';

export const metadata:Metadata={
 title:'Bildeveggen – Foto Jakt',
 description:'Jaktbilder fra kontoer som har valgt å være offentlige.',
 robots:{index:false,follow:false,googleBot:{index:false,follow:false,noimageindex:true}},
};
export default async function WallPage({searchParams}:{searchParams:Promise<{bruker?:string|string[]}>}){
 const {bruker}=await searchParams;
 return <main className="shell">
  <header><Brand/><a className="button" href="/app">Åpne Foto Jakt</a></header>
  <div className="content"><PublicPhotoWall initialProfile={typeof bruker==='string'&&/^[a-f0-9-]{36}$/.test(bruker)?bruker:null}/></div>
 </main>;
}
