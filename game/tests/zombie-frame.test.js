import assert from 'node:assert/strict';
import {test} from 'node:test';
import {frameKinds,frameLanes,frameSchedule} from './fixtures/zombie-frame-fixture.js';

test('zombie skills make contact and locked finishes resolve on one tick at both board edges',()=>{
 const failures=[];
 for(const kind of frameKinds)for(const lane of frameLanes)for(const star of [1,2,3,4,5]){
  const {contacts,terminal,lockedIds,deathFrames,early}=frameSchedule(kind,star,lane);
  const key=`${kind}, star ${star}, lane ${lane}`;
  if(!contacts.length)failures.push(`${key} recorded no contact`);
  if(star!==5||!lockedIds.length)continue;
  if(!terminal?.locked){failures.push(`${key} recorded no verdict for its locked targets`);continue;}
  if(early.length||lockedIds.some(id=>deathFrames[id]!==terminal.tick))failures.push(`${key} split its verdict across different ticks`);
 }
 assert.deepEqual(failures,[]);
});
