export const FOTO_JAKT_FACEBOOK = 'https://www.facebook.com/share/1HVjwGzTVU/?mibextid=wwXIfr';

export default function FacebookLink({className='button'}:{className?:string}){
 return <a className={className} href={FOTO_JAKT_FACEBOOK} target="_blank" rel="noopener noreferrer">
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="currentColor"><path d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.77-3.89 1.1 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12Z"/></svg>
  Følg Foto Jakt på Facebook
 </a>;
}
