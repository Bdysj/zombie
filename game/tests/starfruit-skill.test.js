import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {cellX} from '../config.js';
import {STARFRUIT} from '../plant-skill-projectiles.js';
import {STAR_DIRECTIONS,STAR_STARS,starVisualPose} from '../starfruit-skill.js';
import {EFFECTS,defenseFactor,isAirborne,statusOf} from '../statuses.js';

const FRAME=1/60;
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} != ${expected}`);
const hits=(b,t,feedback)=>b.events.filter(e=>e.type==='hit'&&e.id===t.id&&e.feedback===feedback);
function advance(b,time){while(b.time+1e-8<time)b.step(FRAME);}
function fixture(star,balance){
  const b=new Duel({starter:false,ai:false,balance});
  const u=b.addUnit('plants',STARFRUIT,star,4,1);
  u.cooldown=99;b.start();
  return {b,u};
}
function inert(b,lane,col,kind='normal'){
  const t=b.addUnit('zombies',kind,1,lane,col);
  Object.assign(t,{hp:99999,maxHp:99999,speed:0,damage:0,range:0,cooldown:99,abilityId:'bite'});
  return t;
}

test('enhanced volleys fire twice in the native directions, cap overlapping hits, and yield to ordinary shots',()=>{
  const {b,u}=fixture(1),target=inert(b,4,1);
  inert(b,4,0);
  advance(b,FRAME+.28);
  const shots=b.projectiles.filter(s=>s.style==='starScatter');
  assert.equal(shots.length,5);
  for(const shot of shots){
    const [x,z]=STAR_DIRECTIONS[shot.axis];
    assert.deepEqual([Math.sign(shot.vx),Math.sign(shot.vz)],[Math.sign(x),Math.sign(z)]);
  }
  advance(b,FRAME+1.02);
  assert.equal(b.events.filter(e=>e.type==='starScatter').length,2);
  assert.equal(hits(b,target,'starScatter').length,2);
  close(target.maxHp-target.hp,u.damage*2);
  close(u.starReadyAt,FRAME+6);
  u.cooldown=0;
  advance(b,1.1);
  assert.ok(b.events.some(e=>e.type==='classicPlantAction'&&e.id===u.id));
  assert.equal(b.events.filter(e=>e.type==='starScatter').length,2);
});

test('orbiting blades cap repeat damage and apply 20% corrosion for three seconds',()=>{
  const {b,u}=fixture(2),inner=inert(b,2,3),outer=inert(b,0,6);
  advance(b,FRAME+2);
  const damage=inner.maxHp-inner.hp,lastHit=hits(b,inner,'starBlade').at(-1);
  assert.equal(hits(b,inner,'starBlade').length,4);
  close(damage,u.damage*4);
  close(defenseFactor(inner,b.time),.8);
  close(statusOf(inner,'corrosion',b.time).until-lastHit.at,3);
  assert.equal(outer.hp,outer.maxHp);
  close(u.starReadyAt,FRAME+10);
});

test('twelve meteors stay in their three lanes and count the full burn within the 700% damage cap',()=>{
  const {b,u}=fixture(3,{directScale:2,criticalRate:100,burnScale:3});
  const near=inert(b,4,3),outside=inert(b,6,3);
  advance(b,FRAME+2.5);
  assert.equal(b.events.filter(e=>e.type==='starMeteorLand').length,12);
  assert.ok(statusOf(near,'burn',b.time));
  assert.ok(statusOf(near,'stun',b.time));
  assert.equal(outside.hp,outside.maxHp);
  advance(b,FRAME+5.5);
  close(hits(b,near,'starMeteor').reduce((sum,e)=>sum+e.damageAmount,0),u.damage*6);
  close(near.maxHp-near.hp,u.damage*7);
  close(u.starReadyAt,FRAME+14.5);
});

test('the rotating pentagram reserves 800% for sweeps and 400% for its full-board finisher',()=>{
  const {b,u}=fixture(4),center=inert(b,4,3),edge=inert(b,8,6);
  advance(b,FRAME+3.40);
  assert.equal(hits(b,center,'starSweep').length,8);
  close(hits(b,center,'starSweep').reduce((sum,e)=>sum+e.damageAmount,0),u.damage*8);
  for(const t of [center,edge]){
    close(hits(b,t,'starArrayBlast')[0].damageAmount,u.damage*4);
    assert.ok(t.maxHp-t.hp<=u.damage*12+1e-7);
    close(defenseFactor(t,b.time),.6);
    assert.ok(statusOf(t,'bind',b.time));
  }
  close(center.maxHp-center.hp,u.damage*12);
  advance(b,FRAME+3.5);
  assert.equal(u.skill,null);
  assert.equal(u.x,cellX(1));
  close(u.starReadyAt,FRAME+23.5);
});

test('the 5.2 second verdict preserves current targets until their simultaneous execution',()=>{
  const {b,u}=fixture(5),boss=inert(b,0,6,'classic-dr-zomboss'),held=inert(b,7,4);
  const edge=inert(b,1,6);
  const ally=b.addUnit('plants','pea',1,0,1);
  ally.cooldown=99;
  Object.assign(boss,{invulnerable:true,shield:1e7,classicWard:1e7});
  b.applyStatus(boss,EFFECTS.barrier(9,{capacity:1e7}));
  b.applyStatus(boss,EFFECTS.lastStand(9));
  advance(b,FRAME);
  const rite=b.starRites[0],locked=[boss,held,edge];
  assert.deepEqual(rite.targets.map(t=>t.id),locked.map(t=>t.id));
  const late=inert(b,6,5);
  b.hit(held,held.hp*2,{source:u.id,execute:true,vanished:true});
  assert.equal(held.hp,1);
  advance(b,rite.start+3.4);
  assert.ok(locked.every(t=>isAirborne(t,b.time)));
  assert.notEqual(starVisualPose(rite,rite.targets[0],b.time).y,0);
  for(const [i,t] of locked.entries()){
    const {x,lane,col}=rite.targets[i];
    assert.deepEqual([t.x,t.lane,t.col],[x,lane,col]);
  }
  advance(b,rite.verdict-FRAME);
  assert.ok(locked.every(t=>b.units.includes(t)&&t.hp>0));
  assert.ok(!b.events.some(e=>e.type==='death'&&locked.some(t=>t.id===e.id)));
  advance(b,rite.verdict);
  const deaths=b.events.filter(e=>e.type==='death'&&e.starCrystallized);
  assert.deepEqual(deaths.map(e=>e.id),locked.map(t=>t.id));
  for(const e of deaths)close(e.at-rite.start,5.2);
  const verdict=b.events.find(e=>e.type==='starVerdict');
  close(verdict.theoreticalDamage,u.damage*STAR_STARS[4].limit);
  assert.ok(b.units.includes(late)&&b.units.includes(ally));
  assert.equal(u.skill.kind,STARFRUIT);
  advance(b,rite.end);
  assert.equal(u.skill,null);
  assert.equal(u.x,cellX(1));
  close(u.starReadyAt-rite.end,60);
});

test('interrupting the Starfruit restores ordinary control and settles held lethal damage once',()=>{
  const {b,u}=fixture(5),doomed=inert(b,2,4),survivor=inert(b,6,5);
  const ally=b.addUnit('plants','pea',1,0,0);ally.cooldown=99;
  advance(b,3);
  b.hit(doomed,doomed.hp+1,{source:ally.id,execute:true,vanished:true});
  assert.equal(doomed.hp,1);
  b.applyStatus(u,EFFECTS.stun(1));
  assert.equal(doomed.hp,0);
  assert.ok(!survivor.finaleLock&&!statusOf(survivor,'starLock',b.time)&&b.canAttack(survivor));
  assert.ok(!isAirborne(survivor,b.time));
  assert.equal(survivor.hp,survivor.maxHp);
  advance(b,6);
  assert.equal(b.events.filter(e=>e.type==='death'&&e.id===doomed.id).length,1);
  assert.ok(!b.events.some(e=>e.type==='starVerdict'));
});
