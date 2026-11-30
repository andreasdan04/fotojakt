// Keep bonus points already awarded for hunts completed before v56.
// New hunts (including hunts still open at the cutoff) use placement only.
const BONUS_CUTOFF = Date.parse('2026-11-28T18:00:00+01:00');
export function huntPoints(challenge: any, place: number, submission?: any) {
  if (place < 0) return 0;
  if (challenge.id.startsWith('lightning:')) return place === 0 ? 3 : 1;
  const legacyBonus = challenge.end <= BONUS_CUTOFF ? (submission?.bonus_points || 0) : 0;
  return ([10, 7, 5, 3, 2][place] || 1) + legacyBonus;
}

export function rank(challenges: any[], submissions: any[], members: any[], now: number) {
  const orderedHunts = challenges.filter(c => c.start && c.start <= now).sort((a,b)=>a.start-b.start);
  const byHunt = new Map<string, any[]>();
  for (const s of submissions) {
    if (!s.valid) continue;
    if (!byHunt.has(s.challenge)) byHunt.set(s.challenge, []);
    byHunt.get(s.challenge)!.push(s);
  }
  const hunts = orderedHunts.map(c => {
    const order = new Map<string, {s: any, place: number}>();
    (byHunt.get(c.id) || []).sort((a,b)=>a.elapsed-b.elapsed||a.submitted-b.submitted||a.id.localeCompare(b.id))
      .forEach((s,place)=>{ if(!order.has(s.user)) order.set(s.user,{s,place}); });
    return {c, order, lightning: c.id.startsWith('lightning:')};
  });
  return members.map(m => {
    let points=0,wins=0,done=0,missed=0,streak=0,best=0,total=0;
    for (const {c,order,lightning} of hunts) {
      if (!(c.daily ? m.approved < c.end : m.approved <= c.start)) continue;
      const entry=order.get(m.id);
      if (entry) {
        const elapsed=entry.s.elapsed;
        done++; total+=elapsed; best=best?Math.min(best,elapsed):elapsed;
      }
      if (c.end > now) continue;
      if (entry) points += huntPoints(c,entry.place,entry.s);
      if (lightning) continue;
      if (entry) { streak++; if(entry.place===0) wins++; }
      else { missed++; streak=0; }
    }
    return {id:m.id,name:m.name,points,wins,done,missed,streak,best,average:done?Math.round(total/done):0};
  }).sort((a,b)=>b.points-a.points||b.wins-a.wins||a.average-b.average);
}
