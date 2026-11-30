const date=(value:string)=>Date.parse(value);
export const CHRISTMAS_NOTICES = [
 { key:'christmas-2026-announcement', due:date('2026-11-28T18:43:00+01:00'), expires:date('2026-11-29T00:00:00+01:00'), title:'🎄 Julejakten starter 1. desember!', body:'Gjør kameraet klart. Første jakt åpner 1. desember kl. 06.00.' },
 { key:'christmas-2026-reminder', due:date('2026-11-30T18:00:00+01:00'), expires:date('2026-12-01T00:00:00+01:00'), title:'🎅 Julejakten starter i morgen!', body:'Første jakt åpner 1. desember kl. 06.00. Bli med fra Foto Jakt.' },
] as const;
export function activeChristmasNotice(now=Date.now()){
 return CHRISTMAS_NOTICES.find(n=>now>=n.due&&now<n.expires);
}
