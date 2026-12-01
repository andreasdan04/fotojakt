import {one,bucket,fail} from './server';
import {digest} from './auth';
import {expiredPhotoCondition} from './photo-retention';
export async function photoJournalKey(key:string){return 'privacy-erased/'+await digest(key)}
export async function retainedPhotoFile(key:string){
 if(!key)fail('Bildet er slettet. Konkurranseresultatet er bevart.',404);
 const journal=await photoJournalKey(key),store=bucket();
 const [removed,erased,file]=await Promise.all([
  one(`SELECT 1 FROM settings WHERE key LIKE 'deleted-photo:%' AND value=?
    UNION ALL SELECT 1 FROM submissions WHERE key=? AND (${expiredPhotoCondition(Date.now())}) LIMIT 1`,key,key),
  store.head(journal),store.get(key)
 ]);
 if(removed||erased){
  if(file)await file.body.cancel();
  fail('Bildet er slettet eller venter på sletting.',404);
 }
 return file;
}
