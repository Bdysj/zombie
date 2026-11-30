import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {cellX,laneZ} from '../config.js';
import {SEA_SHROOM} from '../plant-skill-projectiles.js';
import {SEA_STARS,seaVisualPose} from '../sea-shroom-skill.js';
import {EFFECTS,defenseFactor,statusOf} from '../statuses.js';

const FRAME=1/60;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
function advance(b,time){while(b.time+1e-8<time)b.step(FRAME);}
function fixture(star){
  const b=new Duel({starter:false,ai:false});
  const u=b.addUnit('plants',SEA_SHROOM,star,4,1);
  u.cooldown=99;b.start();
  return {b,u};
}
function inert(b,lane,col,kind='normal'){
  const target=b.addUnit('zombies',kind,1,lane,col);
  Object.assign(target,{hp:99999,maxHp:99999,speed:0,damage:0,cooldown:90,range:0,abilityId:'bite'});
  return target;
}
const hits=(b,u,feedback)=>b.events.filter(e=>e.type==='hit'&&e.id===u.id&&e.feedback===feedback);

test('Sea-shroom releases five water bubbles within one second and keeps the attack in its three-cell lane',()=>{
  const {b,u}=fixture(1),near=inert(b,4,2),far=inert(b,4,5),offset=inert(b,5,2);
  advance(b,1.12);
  assert.equal(b.events.filter(e=>e.type==='plantSkillMuzzle'&&e.id===u.id).length,5);
  assert.equal(hits(b,near,'seaBubble').length,5);
  close(near.hp,near.maxHp-5*u.damage);
  assert.equal(far.hp,far.maxHp);
  assert.equal(offset.hp,offset.maxHp);
  close(u.seaReadyAt,FRAME+6);
});

test('three jellies each shock for four seconds and release a stunning burst',()=>{
  const {b,u}=fixture(2),target=inert(b,4,2),elsewhere=inert(b,0,5);
  advance(b,.87);
  const jellies=b.plantFields.filter(f=>f.type==='seaJelly');
  assert.equal(jellies.length,3);
  for(const jelly of jellies)close(jelly.end-jelly.wake,4);
  advance(b,4.74);
  const damage=hits(b,target,'seaZap');
  assert.equal(damage.length,48);
  for(const hit of damage)close(hit.damageAmount,u.damage*.3);
  assert.equal(hits(b,target,'seaJellyBlast').length,3);
  assert.ok(statusOf(target,'shock',b.time));
  assert.ok(statusOf(target,'stun',b.time));
  assert.equal(elsewhere.hp,elsewhere.maxHp);
  assert.equal(b.plantFields.length,0);
});

test('high-pressure stream ticks ten times, shreds armor and pushes along one lane',()=>{
  const {b,u}=fixture(3),target=inert(b,4,3),side=inert(b,5,3),rear=inert(b,4,0);
  advance(b,3.10);
  const damage=hits(b,target,'seaPressure');
  assert.equal(damage.length,10);
  for(const [i,hit] of damage.entries()){
    close(hit.damageAmount,u.damage);
    if(i)close(hit.at-damage[i-1].at,.25);
  }
  close(defenseFactor(target,b.time),.70);
  assert.ok(target.x>cellX(4));
  assert.equal(target.lane,4);
  assert.equal(side.hp,side.maxHp);
  assert.equal(rear.hp,rear.maxHp);
});

test('the maw captures up to eight, closes before the pressure blast, then launches survivors across its three rows',()=>{
  const {b,u}=fixture(4);
  const enemies=Array.from({length:9},(_,i)=>inert(b,3+i%3,3+Math.floor(i/3)));
  const outside=inert(b,6,4);
  advance(b,1.38);
  const chosen=u.skill.grabbed.slice();
  assert.equal(chosen.length,8);
  assert.equal(enemies.filter(t=>statusOf(t,'bind',b.time)).length,8);
  advance(b,2.38);
  assert.equal(enemies.filter(t=>hits(b,t,'seaMawBite').length).length,8);
  assert.ok(enemies.every(t=>!hits(b,t,'seaMawBlast').length));
  advance(b,2.79);
  assert.ok(enemies.every(t=>hits(b,t,'seaMawBlast').length===1&&t.knockFlight?.kind==='seaMawLift'));
  assert.equal(outside.hp,outside.maxHp);
  advance(b,3.55);
  assert.equal(u.x,cellX(1));
  assert.ok(enemies.every(t=>Number.isInteger(t.lane)));
});

test('the fifth-star verdict commits once at five seconds, including Boss and ignoring all defenses',()=>{
  const {b,u}=fixture(5);
  const boss=inert(b,0,6,'classic-dr-zomboss'),held=inert(b,8,4),edge=inert(b,1,6);
  boss.shield=1e7;boss.classicWard=1e7;
  boss.invulnerable=true;
  b.applyStatus(boss,EFFECTS.barrier(9,{capacity:1e7}));
  b.applyStatus(boss,EFFECTS.lastStand(9));
  advance(b,FRAME);
  const rite=b.seaRites[0];
  assert.deepEqual(rite.targets.map(t=>t.id),[boss.id,held.id,edge.id]);
  assert.ok(!b.canMove(held)&&!b.canAttack(held));
  assert.equal(b.merge(held,null),false);
  const late=inert(b,7,5);
  const ally=b.addUnit('plants','pea',1,8,1);ally.cooldown=99;
  b.hit(held,held.hp*2,{source:ally.id,armorPiercing:true});
  assert.equal(held.hp,1);
  const snapshot=JSON.parse(JSON.stringify(b.snapshot('plants')));
  assert.equal(snapshot.seaRites[0].targets.length,3);
  const transformed=seaVisualPose(rite,rite.targets[1],rite.start+3.9);
  assert.ok(Math.abs(transformed.x-held.x)>.1&&Math.abs(transformed.z-laneZ(held.lane))>.1);
  advance(b,rite.start+4.95);
  assert.equal(held.hp,1);
  assert.equal(boss.hp,boss.maxHp);
  assert.equal(edge.hp,edge.maxHp);
  assert.ok(!b.events.some(e=>e.type==='death'&&e.id===held.id));
  for(const mark of rite.targets){
    const target=b.units.find(t=>t.id===mark.id);
    assert.deepEqual([target.x,target.lane,target.col],[mark.x,mark.lane,mark.col]);
  }
  advance(b,rite.end);
  assert.equal(b.events.filter(e=>e.type==='seaRiteVerdict').length,1);
  const deaths=b.events.filter(e=>e.type==='death'&&e.seaCrystallized);
  assert.deepEqual(deaths.map(e=>e.id),rite.targets.map(t=>t.id));
  assert.equal(new Set(deaths.map(e=>e.at)).size,1);
  close(deaths[0].at-rite.start,5);
  for(const survivor of [late,ally])assert.ok(b.units.includes(survivor)&&!survivor.finaleLock);
  close(u.seaReadyAt-rite.end,60);
  assert.equal(u.x,cellX(1));
});

test('interrupting the ritual settles the earlier attack once and releases the other targets',()=>{
  const {b,u}=fixture(5);
  const doomed=inert(b,2,4),survivor=inert(b,6,5);
  const ally=b.addUnit('plants','pea',1,0,0);ally.cooldown=100;
  advance(b,1.3);
  const accepted=b.hit(doomed,doomed.hp*2,{source:ally.id,execute:true,vanished:true,feedback:'otherExecute'});
  assert.equal(accepted,false);
  assert.equal(doomed.hp,1);
  const partial=517;
  b.hit(survivor,partial,{source:ally.id,armorPiercing:true});
  b.applyStatus(u,EFFECTS.stun(1));
  assert.equal(doomed.hp,0);
  assert.equal(survivor.hp,survivor.maxHp-partial);
  assert.ok(!survivor.finaleLock&&!statusOf(survivor,'deepLock',b.time)&&b.canAttack(survivor));
  assert.equal(b.events.filter(e=>e.type==='seaRiteCancel').length,1);
  advance(b,5.2);
  assert.equal(b.events.filter(e=>e.type==='death'&&e.id===doomed.id).length,1);
  assert.ok(!b.events.some(e=>e.type==='seaRiteVerdict'));
});

test('death of the caster releases all ritual locks immediately',()=>{
  const {b,u}=fixture(5),doomed=inert(b,1,4),survivor=inert(b,7,3);
  advance(b,2);
  b.hit(doomed,doomed.hp+1,{armorPiercing:true});
  assert.equal(doomed.hp,1);
  b.hit(u,u.hp+1,{source:survivor.id,execute:true,vanished:true});
  assert.equal(doomed.hp,0);
  assert.equal(survivor.hp,survivor.maxHp);
  assert.ok(!survivor.finaleLock);
});
