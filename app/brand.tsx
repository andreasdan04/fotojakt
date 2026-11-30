import {Ribbon} from 'lucide-react';

export default function Brand({app=false}:{app?:boolean}={}) {
  return <a className="brand" href={app?"/app":"/"}>
    <img className="brand-logo" src="/icons/icon-fj-192.png" width={46} height={46} alt=""/>
    <span>Foto Jakt<small>VENNER OG GRUPPER</small></span>
    <span className="brand-ribbon" role="img" aria-label="Rosa sløyfe" title="Rosa sløyfe · oktober 2026">
      <Ribbon aria-hidden="true"/>
    </span>
  </a>;
}
