import assert from 'node:assert/strict';
import {test} from 'node:test';
import {holidayTheme} from '../lib/holiday-theme.ts';
import {huntPoints,rank} from '../lib/scoring.ts';

test('seasonal boundaries use Norwegian local time, including the year change',()=>{
 for(const [time,theme] of [
  ['2026-11-27T22:59:59Z','none'],['2026-11-27T23:00:00Z','christmas'],
  ['2026-11-28T17:38:59Z','christmas'],['2026-12-01T00:00:00Z','christmas'],
  ['2026-12-27T22:59:59Z','christmas'],['2026-12-27T23:00:00Z','new-year'],
  ['2026-12-31T23:00:00Z','new-year'],['2027-01-02T22:59:59Z','new-year'],
  ['2027-01-02T23:00:00Z','none'],['2027-12-01T12:00:00Z','christmas'],
 ]) assert.equal(holidayTheme(Date.parse(time)),theme,time);
});
test('new regular hunts earn no bonus, historical scores and lightning stay intact',()=>{
 const end=Date.parse('2026-11-28T17:00:00Z');
 const hunts=[{id:'old',start:end-100,end,daily:1},{id:'new',start:end,end:end+100,daily:1},{id:'lightning:example',start:end,end:end+100,daily:0}];
 const members=['a','b','c'].map(id=>({id,approved:0,name:id}));
 const photos=hunts.flatMap(c=>[{id:c.id+'a',challenge:c.id,user:'a',valid:1,elapsed:12,submitted:c.start+20,bonus_points:2},{id:c.id+'b',challenge:c.id,user:'b',valid:1,elapsed:20,submitted:c.start+22,bonus_points:2},{id:c.id+'c',challenge:c.id,user:'c',valid:0,elapsed:1,submitted:c.start+2,bonus_points:2}]);
 assert.deepEqual(rank(hunts,photos,members,end+200).map(r=>[r.id,r.points,r.wins]),[['a',25,2],['b',17,0],['c',0,0]]);
 assert.equal(huntPoints(hunts[1],0,photos[3]),10);
 assert.equal(huntPoints(hunts[2],0,photos[6]),3);
 assert.equal(huntPoints(hunts[2],1,photos[7]),1);
 assert.equal(rank(hunts,photos,members,end+50)[0].points,12);
});
