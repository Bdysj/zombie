import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES,cellX} from '../config.js';
import {BACKUP_DANCER,DANCE} from '../backup-dancer-skill.js';
import {DOLPHIN_RIDER,DOLPHIN,dolphinMounted} from '../dolphin-skill.js';
import {DANCE_KING,KING,concertPlatform,kingBand} from '../dance-king-skill.js';
import {kingPose} from '../rider-and-king-pose.js';
import {EFFECTS,attackRate,defenseFactor,statusOf} from '../statuses.js';

const frame=1/100;
const equal=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ≈ ${b}`);
function advance(b,time){while(b.time+1e-8<time)b.step(Math.min(frame,time-b.time));}
function match(type,star,col=5,lane=4){
  const b=new Duel({starter:false,ai:false});
  const u=b.addUnit('zombies',type,star,lane,col);
  u.speed=0;b.start();
  return {b,u};
}
function inert(b,team,name,lane,col){
  const u=b.addUnit(team,name,1,lane,col);
  Object.assign(u,{hp:10000,maxHp:10000,speed:0,cooldown:70});
  return u;
}
const plant=(b,lane,col,name='pea')=>inert(b,'plants',name,lane,col);
const ally=(b,lane,col)=>inert(b,'zombies','normal',lane,col);
const damage=u=>u.maxHp-u.hp;
const calls=(b,owner)=>b.units.filter(unit=>unit.hp>0&&unit.reserveSummoner===owner.id);

test('mount vaults only once, splashes on landing, then stays safely beyond the first legal plant',()=>{
  const {b,u}=match(DOLPHIN_RIDER,1,5),target=plant(b,4,4);
  b.step(frame);
  const cast=u.dolphinCast,spec=DOLPHIN[1];
  assert.equal(cast.landing.col,3);
  assert.ok(b.placementBlockers(target,4,3).includes(u));
  advance(b,cast.start+spec.land-frame);
  equal(damage(target),0);
  assert.equal(u.dolphinAirborne,true);
  advance(b,cast.start+spec.land);
  equal(damage(target),u.damage*spec.power);
  advance(b,cast.start+spec.duration+.03);
  equal(u.x,cellX(3));
  assert.equal(dolphinMounted(u),false);
  const later=plant(b,4,2);later.x=u.x-.64;
  advance(b,b.time+.10);
  assert.ok(damage(later)>0);
  assert.equal(b.events.filter(e=>e.type==='dolphinLand').length,1);
});

test('tall-nuts and blocked landing tiles prevent the one-time leap',()=>{
  for(const barrier of ['classic-tallnut','pea']){
    const {b,u}=match(DOLPHIN_RIDER,1,5);
    plant(b,4,4,barrier);
    if(barrier==='pea')plant(b,4,3);
    b.step(frame);
    assert.equal(u.dolphinCast,undefined);
    assert.equal(u.dolphinLeapUsed,undefined);
  }
});

test('the crescent physically crosses three tiles, applies shared corrosion and keeps its rider in place',()=>{
  const {b,u}=match(DOLPHIN_RIDER,2),front=plant(b,4,4),rear=plant(b,4,2,'classic-tallnut'),far=plant(b,4,1),side=plant(b,5,4);
  b.step(frame);
  const {start}=u.dolphinCast,spec=DOLPHIN[2];
  advance(b,start+spec.fire+.04);
  equal(damage(front),0);
  advance(b,start+spec.duration);
  equal(damage(front),u.damage*2);
  equal(damage(rear),u.damage*2*.8);
  equal(damage(far)+damage(side),0);
  equal(defenseFactor(rear,b.time),.8);
  const original=rear.hp;b.hit(rear,100,{source:u.id});equal(original-rear.hp,84);
  equal(u.dolphinReadyAt-b.time,8);
  equal(u.x,cellX(5));
});

test('the two-cell dive evades ground bolts only and emerges before the first grounded blocker',()=>{
  const {b,u}=match(DOLPHIN_RIDER,3),obstacle=plant(b,4,3),spec=DOLPHIN[3];
  b.step(frame);
  const {start}=u.dolphinCast;
  advance(b,start+.38);
  assert.equal(u.dolphinSubmerged,true);
  const attack=b.attackContext(obstacle);
  b.launch(obstacle,u,'bolt',attack,{damage:26});
  b.launch(obstacle,u,'lob',attack,{damage:26});
  advance(b,start+1.25);
  equal(damage(u),26);
  assert.ok(u.x>obstacle.x&&cellX(5)-u.x<RULES.cell*2);
  advance(b,start+spec.contact);
  equal(damage(obstacle),u.damage*3);
  equal(statusOf(obstacle,'stun',b.time).until-b.time,2);
  assert.equal(u.dolphinSubmerged,false);
  const x=u.x;
  advance(b,start+spec.duration);
  equal(u.x,x);
  equal(u.dolphinReadyAt-b.time,12);
});

test('the tide advances four cells in three separate three-row waves and boosts friendly walk speed',()=>{
  const {b,u}=match(DOLPHIN_RIDER,4),a=plant(b,4,4),reach=plant(b,5,1),outside=plant(b,6,4),tooFar=plant(b,3,0),friend=ally(b,3,4);
  b.step(frame);
  const {start}=u.dolphinCast,spec=DOLPHIN[4];
  advance(b,start+spec.duration);
  equal(damage(a),u.damage*3);
  equal(damage(reach),u.damage*3);
  equal(damage(outside)+damage(tooFar),0);
  equal(attackRate(reach,b.time),.70);
  equal(b.statuses.movementFactor(friend),1.30);
  equal(u.x,cellX(5));
  equal(u.dolphinReadyAt-b.time,18);
  assert.equal(b.events.filter(e=>e.type==='dolphinWave').length,3);
});

test('four phantom impacts precede a three-row five-cell slam, timed statuses and a persistent three-second vortex',()=>{
  const {b,u}=match(DOLPHIN_RIDER,5,6),inland=plant(b,4,5),edge=plant(b,5,1),far=plant(b,4,0),off=plant(b,6,4);
  b.step(frame);
  const {start}=u.dolphinCast,spec=DOLPHIN[5];
  advance(b,start+spec.slam-.02);
  assert.equal(b.events.filter(e=>e.type==='dolphinPhantomHit').length,4);
  const before=damage(edge);
  advance(b,start+spec.slam);
  equal(damage(edge)-before,u.damage*4);
  equal(statusOf(edge,'stun',b.time).until-b.time,2);
  equal(statusOf(edge,'freeze',b.time).until-b.time,3);
  const after=damage(inland);
  advance(b,start+spec.duration);
  assert.ok(b.snapshot('zombies').dolphinWater.some(item=>item.kind==='vortex'));
  equal(u.x,cellX(6));assert.equal(dolphinMounted(u),true);
  equal(u.dolphinReadyAt-b.time,30);
  advance(b,start+spec.slam+spec.vortex.duration+.02);
  equal(damage(inland)-after,u.damage*1.5);
  equal(damage(far)+damage(off),0);
  assert.equal(b.dolphinWater.length,0);
});

test('the king summons four one-star cardinal guards and only replaces the missing slot',()=>{
  const {b,u}=match(DANCE_KING,1,4),spec=KING[1];
  b.step(frame);
  const {start}=u.kingCast;
  advance(b,start+spec.duration);
  let lineup=calls(b,u);
  assert.deepEqual(lineup.map(z=>[z.star,z.lane,z.col]),[[1,4,3],[1,3,4],[1,4,5],[1,5,4]]);
  const fallen=lineup[1],survivors=lineup.filter(z=>z!==fallen);
  equal(u.kingSummonReadyAt-b.time,15);
  b.hit(fallen,fallen.hp,{execute:true});
  advance(b,u.kingSummonReadyAt+spec.duration+.03);
  lineup=calls(b,u);
  assert.equal(lineup.length,4);
  assert.ok(survivors.every(z=>lineup.includes(z)));
  const replacement=lineup.find(z=>!survivors.includes(z));
  assert.equal(replacement.kingGuardSlot,fallen.kingGuardSlot);
  assert.notEqual(replacement.id,fallen.id);
});

test('command raises actual movement and attack rate for the three nearby rows, within a three-cell radius',()=>{
  const {b,u}=match(DANCE_KING,2,4),side=ally(b,3,3),distant=ally(b,4,0),outside=ally(b,2,4);
  b.step(frame);
  const {start}=u.kingCast,spec=KING[2];
  advance(b,start+spec.command);
  const effect=statusOf(side,'frenzy',b.time);
  equal(effect.until-b.time,6);
  equal(attackRate(side,b.time),1.4);
  equal(b.statuses.movementFactor(side),1.3);
  equal(attackRate(outside,b.time)+attackRate(distant,b.time),2);
  advance(b,start+spec.duration);
  equal(u.kingReadyAt-b.time,12);
  equal(u.x,cellX(4));
});

test('disco hits four times half a second apart and stops attack and active abilities without touching the fourth row',()=>{
  const {b,u}=match(DANCE_KING,3),inside=plant(b,5,1),far=plant(b,6,1),spec=KING[3];
  b.step(frame);
  const {start}=u.kingCast;
  inside.skill={kind:'nut'};
  advance(b,start+spec.hits[0]);
  assert.equal(b.canAttack(inside),false);
  assert.equal(inside.skill,null);
  advance(b,start+spec.duration);
  equal(damage(inside),u.damage*2.4);
  equal(damage(far),0);
  const pulses=b.events.filter(e=>e.type==='kingDisco');
  assert.equal(pulses.length,4);
  equal(pulses[3].at-pulses[0].at,1.5);
  equal(statusOf(inside,'daze',b.time).until-pulses[3].at,3);
});

test('revival is restricted to its own fallen guards and restores the exact sampled position with timed shield and power',()=>{
  const {b,u}=match(DANCE_KING,4,4);
  advance(b,1.60);
  assert.equal(calls(b,u).length,4);
  const victim=calls(b,u)[0];victim.x+=.15;
  const graveX=victim.x,guardSlot=victim.kingGuardSlot;
  const foreign=ally(b,6,6);b.hit(foreign,foreign.hp,{execute:true});
  b.hit(victim,victim.hp,{execute:true});
  const target=plant(b,4,2),spec=KING[4];
  b.step(frame);
  const {start}=u.kingCast;
  assert.deepEqual(u.kingCast.targets.map(t=>t.slot),[guardSlot]);
  advance(b,start+spec.revive);
  const restored=calls(b,u).find(z=>z.kingGuardSlot===guardSlot);
  equal(restored.x,graveX);
  equal(restored.hp,restored.maxHp*.60);
  equal(b.damage(restored),restored.damage*1.50);
  const shield=statusOf(restored,'barrier',b.time);
  equal(shield.capacity,restored.maxHp*.20);
  equal(shield.until-b.time,6);
  const health=restored.hp;b.hit(restored,10);equal(restored.hp,health);equal(shield.capacity,restored.maxHp*.20-10);
  const blast=b.events.find(e=>e.type==='hit'&&e.id===target.id&&e.source===u.id);
  equal(blast.damageAmount,u.damage*1.5);
});

test('concert keeps the global audience alive until ball impact, bypassing all defenses on the verdict',()=>{
  const {b,u}=match(DANCE_KING,5,4),stage=plant(b,6,2),outside=plant(b,7,2),globalFriend=ally(b,8,1),spec=KING[5];
  outside.invulnerable=true;
  outside.shield=1e6;
  b.applyStatus(outside,EFFECTS.barrier(10,{capacity:1e6}));
  b.step(frame);
  const {start}=u.kingCast;
  assert.deepEqual(u.kingCast.rows,[2,3,4,5,6]);
  assert.deepEqual(kingBand(0,2),[0,1,2,3,4]);
  assert.ok(stage.finaleLock&&outside.finaleLock);
  advance(b,start+spec.blast-.02);
  equal(damage(stage),0);equal(damage(outside),0);
  b.hit(stage,1e6,{front:false});
  assert.equal(stage.hp,1);assert.equal(outside.hp,outside.maxHp);
  advance(b,start+spec.blast);
  assert.equal(stage.hp,0);assert.equal(outside.hp,0);
  const deaths=b.events.filter(event=>event.meleeVerdict==='kingVerdict');
  assert.equal(deaths.length,2);
  equal(deaths[0].at,deaths[1].at);
  equal(attackRate(globalFriend,b.time),1.5);
  equal(b.damage(globalFriend),globalFriend.damage*1.5);
  equal(b.statuses.movementFactor(globalFriend),1.3);
  advance(b,start+spec.duration);
  equal(u.x,cellX(4));equal(u.kingReadyAt-b.time,35);
});

test('the kings defeat clears pending plants and lets previously delayed lethal damage settle',()=>{
  const {b,u}=match(DANCE_KING,5,4),stage=plant(b,4,2),outside=plant(b,8,2);
  advance(b,.25);
  assert.ok(stage.finaleLock&&outside.finaleLock);
  b.hit(stage,1e6,{front:false});
  assert.equal(stage.hp,1);
  b.hit(u,u.hp,{execute:true});
  assert.equal(stage.hp,0);
  assert.equal(outside.hp,outside.maxHp);
  assert.equal(outside.finaleLock,undefined);
  advance(b,4.8);
  assert.ok(!b.events.some(e=>e.type==='judgmentVerdict'));
});

test('backup dancer leaves a clear beat between the last column fading and the bow',()=>{
  const {show,duration}=DANCE[5];
  assert.ok(show.orbit<show.orbitEnd&&show.fuseGap>0);
  assert.ok(show.orbitEnd+(show.mirrors-1)*show.fuseGap+show.fuseDuration<=show.leap);
  assert.ok(show.columns>.2);
  assert.ok(show.bow>show.land+show.columns*2+show.columnFade);
  assert.ok(show.bowPeak<show.bowHold&&show.bowHold<duration);
});

test('the concert holds the raised stage through impact and starts the salute after the fifth column fades',()=>{
  const spec=KING[5],cue=spec.concert,unit={kingCast:{star:5,start:0}};
  const columnEnd=spec.blast+cue.columnDelay+cue.columnGap*4+cue.columnLife;
  assert.ok(spec.drop<spec.blast&&cue.columnDelay>0&&cue.columnGap>0);
  assert.ok(cue.bow>Math.max(columnEnd,spec.blast+cue.impactLife)+.02);
  equal(concertPlatform(spec.drop).deck,concertPlatform(cue.bowHold).deck);
  assert.ok(concertPlatform(spec.duration).deck<concertPlatform(cue.bowHold).deck);
  assert.equal(kingPose(unit,columnEnd).salute,0);
  const pose=kingPose(unit,cue.bowReady);
  assert.equal(pose.action,'summon');
  assert.ok(pose.frame>.95);
  equal(pose.salute,1);
  equal(pose.lift,0);
  equal(pose.platformLift+.08,concertPlatform(cue.bowReady).deck);
});
