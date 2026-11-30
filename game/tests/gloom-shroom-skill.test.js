import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {cellX} from '../config.js';
import {gloomPhase,gloomTargetPose,GLOOM_STARS} from '../gloom-shroom-skill.js';
import {GLOOM_SHROOM} from '../plant-skill-projectiles.js';
import {EFFECTS,defenseFactor,isAirborne,statusOf} from '../statuses.js';

const FRAME=1/60;
function until(b,to){while(b.time+1e-8<to)b.step(FRAME);}
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} != ${expected}`);
const hits=(b,t,feedback)=>b.events.filter(e=>e.type==='hit'&&e.id===t.id&&e.feedback===feedback);
const total=(b,t,feedback)=>hits(b,t,feedback).reduce((sum,e)=>sum+e.damageAmount,0);
function fixture(star,balance){
  const b=new Duel({starter:false,ai:false,balance}),u=b.addUnit('plants',GLOOM_SHROOM,star,4,3);
  u.cooldown=99;b.start();
  return {b,u};
}
function enemy(b,lane,col,kind='normal'){
  const t=b.addUnit('zombies',kind,1,lane,col);
  Object.assign(t,{hp:99999,maxHp:99999,speed:0,damage:0,range:0,cooldown:99,meleeReadyAt:99,abilityId:'bite'});
  return t;
}

test('two eight-direction waves spread to adjacent diagonal and rear tiles within 1.5 cells',()=>{
  const {b,u}=fixture(1);
  const inRange=[enemy(b,4,2),enemy(b,3,4),enemy(b,5,2)];
  const beyond=enemy(b,4,5);
  until(b,.31);
  assert.ok(inRange.every(t=>t.hp===t.maxHp));
  until(b,.98);
  assert.equal(b.events.filter(e=>e.type==='gloomWave').length,2);
  for(const t of inRange){
    assert.equal(hits(b,t,'gloomWave').length,2);
    close(t.maxHp-t.hp,u.damage*2);
  }
  assert.equal(beyond.hp,beyond.maxHp);
  close(u.gloomReadyAt,FRAME+6);
});

test('toxic revolution caps direct fog at 100%, poison at 150% and the finisher at 150%',()=>{
  const {b,u}=fixture(2,{directScale:3,poisonScale:4,criticalRate:100});
  const t=enemy(b,4,4),past=enemy(b,7,3);
  until(b,.62);
  assert.ok(statusOf(t,'poison',b.time));
  close(b.statuses.movementFactor(t),.75);
  until(b,FRAME+3.62);
  close(total(b,t,'gloomFog'),u.damage);
  close(total(b,t,'gloomPoison'),u.damage*1.5);
  close(total(b,t,'gloomToxicBlast'),u.damage*1.5);
  close(t.maxHp-t.hp,u.damage*4);
  assert.equal(past.hp,past.maxHp);
  close(u.gloomReadyAt,FRAME+11.5);
});

test('three resonances attach one orb per victim and shatter for 700% total and 1.5 seconds of stun',()=>{
  const {b,u}=fixture(3),t=enemy(b,2,4),beyond=enemy(b,0,3);
  until(b,2.45);
  assert.equal(hits(b,t,'gloomWave').length,3);
  assert.deepEqual(u.skill.oscillators,[t.id]);
  const last=hits(b,t,'gloomWave').at(-1);
  close(statusOf(t,'blind',b.time).until-last.at,3);
  until(b,2.62);
  const burst=hits(b,t,'gloomResonanceBlast')[0];
  close(burst.damageAmount,u.damage*2.5);
  close(t.maxHp-t.hp,u.damage*7);
  close(statusOf(t,'stun',b.time).until-burst.at,1.5);
  assert.equal(beyond.hp,beyond.maxHp);
  close(u.gloomReadyAt,FRAME+18);
});

test('storm, eight bombs and implosion spend distinct damage budgets and never escape their three rows',()=>{
  const {b,u}=fixture(4),center=enemy(b,4,3),off=enemy(b,6,3);
  until(b,3.82);
  assert.equal(hits(b,center,'gloomStorm').length,6);
  assert.equal(hits(b,center,'gloomBomb').length,8);
  close(total(b,center,'gloomStorm'),u.damage*6);
  close(total(b,center,'gloomBomb'),u.damage*4);
  close(total(b,center,'gloomImplosion'),u.damage*2);
  close(center.maxHp-center.hp,u.damage*12);
  close(defenseFactor(center,b.time),.5);
  assert.ok(statusOf(center,'bind',b.time));
  assert.equal(off.hp,off.maxHp);
  close(u.gloomReadyAt,FRAME+26);
});

test('last pressure wave commits all original targets at exactly 5.3 seconds and leaves new arrivals untouched',()=>{
  const {b,u}=fixture(5),boss=enemy(b,0,0,'classic-dr-zomboss'),held=enemy(b,8,5);
  boss.invulnerable=true;boss.shield=boss.classicWard=1e7;
  b.applyStatus(boss,EFFECTS.barrier(9,{capacity:1e7}));
  b.applyStatus(boss,EFFECTS.lastStand(9));
  until(b,FRAME);
  const rite=b.gloomRites[0],late=enemy(b,6,5);
  assert.deepEqual(rite.targets.map(t=>t.id),[boss.id,held.id]);
  b.hit(held,held.hp+1,{source:u.id,execute:true,vanished:true});
  assert.equal(held.hp,1);
  until(b,rite.start+4.55);
  const s=GLOOM_STARS[4],frozen=gloomTargetPose(rite.targets[1],4.51);
  close(s.release-s.hold,.3);
  assert.deepEqual(frozen,gloomTargetPose(rite.targets[1],4.79));
  assert.match(gloomPhase(4.65),/停顿/);
  assert.ok(isAirborne(held,b.time)&&frozen.y>.65);
  assert.deepEqual([held.x,held.lane,held.col],[rite.targets[1].x,rite.targets[1].lane,rite.targets[1].col]);
  until(b,rite.verdict-FRAME);
  assert.equal(held.hp,1);
  assert.equal(boss.hp,boss.maxHp);
  assert.ok(!b.events.some(e=>e.type==='death'));
  until(b,rite.verdict);
  const dead=b.events.filter(e=>e.type==='death'&&e.gloomCrystallized);
  assert.deepEqual(dead.map(e=>e.id),[boss.id,held.id]);
  for(const event of dead)close(event.at-rite.start,5.3);
  assert.equal(late.hp,late.maxHp);
  assert.equal(u.skill.kind,GLOOM_SHROOM);
  until(b,rite.end);
  assert.equal(u.skill,null);
  assert.equal(u.x,cellX(3));
  close(u.gloomReadyAt-rite.end,60);
});

test('interrupting the pressure field restores a sub-one target and settles a held lethal attack once',()=>{
  const {b,u}=fixture(5),held=enemy(b,2,3),healthy=enemy(b,7,1);
  healthy.hp=.48;
  until(b,3);
  assert.equal(healthy.hp,1);
  b.hit(held,held.hp+1,{source:u.id,execute:true,vanished:true});
  assert.equal(held.hp,1);
  b.applyStatus(u,EFFECTS.stun(1));
  assert.equal(held.hp,0);
  close(healthy.hp,.48);
  assert.ok(!healthy.finaleLock&&!isAirborne(healthy,b.time));
  assert.ok(!statusOf(healthy,'gloomLock',b.time));
  until(b,5.5);
  assert.equal(b.events.filter(e=>e.type==='death'&&e.id===held.id).length,1);
  assert.ok(!b.events.some(e=>e.type==='gloomVerdict'));
});
