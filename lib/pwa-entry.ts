// Keep the installed icon and legacy group-invite bookmarks in the game.
export function installedAppDestination(standalone:boolean,search:string,hash:string) {
 return standalone||new URLSearchParams(hash.slice(1)).has('join')?'/app'+search+hash:null;
}
