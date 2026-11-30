import {one,bucket,fail} from './server';
import {digest} from './auth';
import {expiredPhotoCondition} from './photo-retention';
export async function photoJournalKey(key:string){return 'privacy-erased/'+await digest(key)}
export async function retainedPhotoFile(key:string){
 if(!key)fail('Bildet er slettet. Konkurranseresultatet er bevart.',404);
 if(await one("SELECT key FROM settings WHERE key LIKE 'deleted-photo:%' AND value=? LIMIT 1",key))fail('Bildet er slettet.',404);
 const s=await one(`SELECT id FROM submissions WHERE key=? AND (${expiredPhotoCondition(Date.now())})`,key);
 if(s||await bucket().head(await photoJournalKey(key)))fail('Bildet er slettet eller venter på sletting.',404);
 return bucket().get(key);
}
