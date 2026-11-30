import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES,cellX} from '../config.js';
import {CHOMPER} from '../plant-skill-projectiles.js';
import {CHOMP_STARS,chompVisualPose} from '../chomper-skill.js';
import {EFFECTS,defenseFactor,isAirborne,statusOf} from '../statuses.js';

const FRAME=1/60;
function advance(b,time){while(b.time+1e-8<time)b.step(FRAME);}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const hits=(b,t,feedback)=>b.events.filter(e=>e.type==='hit'&&e.id===t.id&&e.feedback===feedback);

function fixture(star,balance){
  const b=new Duel({starter:false,ai:false,balance}),u=b.addUnit('plants',CHOMPER,star,4,1);
  u.cooldown=99;b.start();
  return {b,u};
}
function enemy(b,lane,col,type='normal'){
  const t=b.addUnit('zombies',type,1,lane,col);
  Object.assign(t,{hp:99999,maxHp:99999,speed:0,damage:0,range:0,cooldown:99,meleeReadyAt:99,abilityId:'bite'});
  return t;
}

test('the first bite lands on closure for 200%, stuns, and leaves other lanes and airborne targets untouched',()=>{
  const {b,u}=fixture(1),near=enemy(b,4,2),other=enemy(b,5,2),air=enemy(b,4,1),edge=enemy(b,4,3);
  air.x+=.55;b.applyStatus(air,EFFECTS.weightless(2));
  advance(b,.40);
  assert.equal(near.hp,near.maxHp);
  advance(b,.52);
  close(near.maxHp-near.hp,u.damage*2);
  const hit=hits(b,near,'chompBite')[0];
  close(statusOf(near,'stun',b.time).until-hit.at,.5);
  for(const t of [other,air,edge])assert.equal(t.hp,t.maxHp);
  close(u.chompReadyAt,FRAME+6);
});

test('the tongue pulls its single target, bites for 300%, binds for two seconds, and throws it away',()=>{
  const {b,u}=fixture(2),target=enemy(b,4,4),offLane=enemy(b,3,3);
  advance(b,.80);
  assert.equal(target.knockFlight?.kind,'chompPull');
  assert.ok(target.x<cellX(4)&&target.x>u.x);
  close(hits(b,target,'chompWhip')[0].damageAmount,u.damage);
  advance(b,1.13);
  const hit=hits(b,target,'chompBite')[0];
  close(hit.damageAmount,u.damage*3);
  close(target.maxHp-target.hp,u.damage*4);
  close(statusOf(target,'bind',b.time).until-hit.at,2);
  advance(b,1.64);
  assert.ok(target.x>u.x+RULES.cell*1.55);
  assert.equal(offLane.hp,offLane.maxHp);
  close(u.chompReadyAt,FRAME+10.8);
});

test('three acid streams and overlapping pools cap 300% impact plus 400% damage over time',()=>{
  const {b,u}=fixture(3,{directScale:3,criticalRate:100,poisonScale:2});
  const targets=[3,4,5].map(lane=>enemy(b,lane,4));
  const outside=enemy(b,6,4);
  advance(b,1.82);
  assert.equal(b.plantFields.filter(f=>f.type==='chompAcid').length,3);
  assert.equal(b.events.filter(e=>e.type==='chompAcidLand').length,3);
  for(const t of targets){
    close(hits(b,t,'chompAcid')[0].damageAmount,u.damage*3);
    close(defenseFactor(t,b.time),.6);
    close(b.statuses.movementFactor(t),.7);
  }
  advance(b,5.78);
  for(const t of targets)close(t.maxHp-t.hp,u.damage*7);
  assert.equal(outside.hp,outside.maxHp);
  close(u.chompReadyAt,FRAME+CHOMP_STARS[2].duration+15);
});

test('four chain bites and one finisher deal up to 1200% in the forward three rows',()=>{
  const {b,u}=fixture(4),target=enemy(b,5,5),rear=enemy(b,4,0),offLane=enemy(b,6,4);
  advance(b,3.05);
  assert.equal(hits(b,target,'chompChain').length,4);
  close(target.maxHp-target.hp,u.damage*8);
  advance(b,3.20);
  close(hits(b,target,'chompChainFinal')[0].damageAmount,u.damage*4);
  close(target.maxHp-target.hp,u.damage*12);
  close(defenseFactor(target,b.time),.5);
  assert.ok(statusOf(target,'bind',b.time));
  assert.equal(rear.hp,rear.maxHp);
  assert.equal(offLane.hp,offLane.maxHp);
  advance(b,3.52);
  assert.equal(u.skill,null);
  assert.equal(u.x,cellX(1));
  close(u.chompReadyAt,FRAME+25.5);
});

test('the fifth-star jaw holds the scene for .3 seconds and executes only the locked roster at 5.2 seconds',()=>{
  const {b,u}=fixture(5),boss=enemy(b,0,6,'classic-dr-zomboss'),held=enemy(b,8,4);
  boss.invulnerable=true;boss.shield=1e7;boss.classicWard=1e7;
  b.applyStatus(boss,EFFECTS.barrier(9,{capacity:1e7}));
  b.applyStatus(boss,EFFECTS.lastStand(9));
  advance(b,FRAME);
  const rite=b.chompRites[0];
  const late=enemy(b,7,5);
  b.hit(held,held.hp+.1,{source:u.id,execute:true,vanished:true});
  assert.equal(held.hp,1);
  advance(b,rite.start+4.53);
  assert.ok(isAirborne(held,b.time));
  assert.notEqual(chompVisualPose(rite,rite.targets[1],b.time).x,held.x);
  assert.deepEqual(chompVisualPose(rite,rite.targets[1],rite.start+4.51),chompVisualPose(rite,rite.targets[1],rite.start+4.79));
  assert.deepEqual([held.x,held.lane,held.col],[rite.targets[1].x,rite.targets[1].lane,rite.targets[1].col]);
  advance(b,rite.verdict-FRAME);
  assert.equal(boss.hp,boss.maxHp);
  assert.equal(held.hp,1);
  assert.ok(!b.events.some(e=>e.type==='death'));
  advance(b,rite.verdict);
  const deaths=b.events.filter(e=>e.type==='death'&&e.chompShattered);
  assert.deepEqual(deaths.map(e=>e.id),[boss.id,held.id]);
  for(const death of deaths)close(death.at-rite.start,5.2);
  assert.equal(late.hp,late.maxHp);
  assert.ok(!late.finaleLock);
  assert.equal(u.skill.kind,CHOMPER);
  advance(b,rite.end);
  assert.equal(u.skill,null);
  assert.equal(u.x,cellX(1));
  close(u.chompReadyAt-rite.end,60);
});

test('interrupting the jaws settles a held lethal hit and restores each surviving target',()=>{
  const {b,u}=fixture(5),held=enemy(b,6,4),survivor=enemy(b,8,5);
  survivor.hp=.42;
  advance(b,3.2);
  assert.equal(survivor.hp,1);
  b.hit(held,held.hp+1,{source:u.id,execute:true,vanished:true});
  assert.equal(held.hp,1);
  b.applyStatus(u,EFFECTS.stun(1));
  assert.equal(held.hp,0);
  close(survivor.hp,.42);
  assert.ok(!statusOf(survivor,'chompLock',b.time)&&b.canAttack(survivor));
  assert.ok(!isAirborne(survivor,b.time));
  advance(b,5.4);
  assert.equal(b.events.filter(e=>e.type==='death'&&e.id===held.id).length,1);
  assert.ok(!b.events.some(e=>e.type==='chompVerdict'));
});
