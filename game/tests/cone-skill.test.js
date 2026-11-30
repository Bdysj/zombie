import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES,cellX} from '../config.js';
import {BalanceRules} from '../balance.js';
import {CONE,CONE_STARS} from '../cone-skill.js';
import {EFFECTS,statusOf} from '../statuses.js';

const advance=(b,time)=>{while(b.time<time-1e-8)b.step(Math.min(.01,time-b.time));};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} ≈ ${b}`);
const damage=u=>u.maxHp-u.hp;
const cues=(b,cue)=>b.events.filter(event=>event.kind===CONE&&event.cue===cue);
function fixture(star,balance){
  const b=new Duel({starter:false,ai:false,balance}),u=b.addUnit('zombies',CONE,star,4,5);
  u.speed=0;b.start();
  return {b,u,s:CONE_STARS[star-1],begin(){b.step(.01);assert.equal(u.meleeCast?.kind,CONE);return u.meleeCast.started;}};
}
function plant(b,lane,col,options={}){
  return Object.assign(b.addUnit('plants','pea',1,lane,col),{speed:0,damage:0,abilityId:'bite',range:0,hp:10000,maxHp:10000,...options});
}

test('all five conehead skills are accessible in the library preview without a combat draft',()=>{
  for(let star=1;star<=5;star++){
    const b=new Duel({starter:false,ai:false});b.configureLab({kind:CONE,star,catalog:'zombies'});b.step(.01);
    assert.equal(b.demoHost.meleeCast?.star,star);
  }
});

test('headbutt deals 200%, uses the shared stun, and does not restore lost front armor',()=>{
  const {b,u,s,begin}=fixture(1),target=plant(b,4,4);
  b.hit(u,u.shield+10,{front:true,source:target.id});
  assert.equal(u.shield,0);
  assert.ok(b.events.some(e=>e.type==='shieldBreak'&&e.unitType===CONE));
  const start=begin();
  advance(b,start+s.impact-.02);near(damage(target),0);
  advance(b,start+s.impact);near(damage(target),u.damage*2);near(statusOf(target,'stun',b.time).until-b.time,.5);
  advance(b,start+s.duration);assert.equal(u.shield,0);near(u.meleeReadyAt-b.time,5);
});

test('the throw bounces up to five times without exceeding 400% even at maximum critical and direct damage',()=>{
  const {b,u,s,begin}=fixture(2,new BalanceRules({criticalRate:100,directScale:3}));
  const target=plant(b,4,1),otherLane=plant(b,3,3),rear=plant(b,4,6),x=u.x;
  const start=begin();advance(b,start+s.duration);
  assert.equal(cues(b,'coneBounce').length,5);
  near(damage(target),u.damage*4);near(damage(otherLane)+damage(rear),0);
  near(u.x,x);near(u.meleeReadyAt-b.time,9);
});

test('the blockade pulses four times and gives only in-range allies the shared 30% reduction',()=>{
  const {b,u,s,begin}=fixture(3),inside=plant(b,3,4),side=plant(b,2,4),far=plant(b,4,1);
  const ally=b.addUnit('zombies','normal',1,5,5),other=b.addUnit('zombies','normal',1,6,5);
  for(const friend of [ally,other])Object.assign(friend,{speed:0,meleeReadyAt:100});
  const start=begin();advance(b,start+s.deploy);
  near(statusOf(inside,'attackSlow',b.time).attackRate,.35);
  near(statusOf(ally,'damageReduction',b.time).until-b.time,4);
  near(statusOf(ally,'damageReduction',b.time).reduction,.30);
  assert.equal(statusOf(other,'damageReduction',b.time),undefined);
  advance(b,start+s.duration);
  near(damage(inside),u.damage*7);near(damage(side)+damage(far),0);
  assert.equal(cues(b,'conePulse').length,4);near(u.meleeReadyAt-b.time,15);
});

test('the road drill stops legally and caps grind, six crossings and core at 1200% even with criticals',()=>{
  const {b,u,s,begin}=fixture(4,new BalanceRules({criticalRate:100,directScale:3})),wall=plant(b,4,3),rear=plant(b,4,1),x=u.x;
  const start=begin();advance(b,start+s.hits[2]);
  assert.ok(u.x<x&&u.x>wall.x);near(damage(wall),u.damage*5.1);near(damage(rear),0);
  const stop=u.x,oldWall=wall.x;
  advance(b,start+s.brake);
  assert.equal(cues(b,'coneGrind').length,5);
  assert.equal(cues(b,'coneCross').length,6);
  assert.equal(new Set(cues(b,'coneCross').map(e=>e.lane)).size,6);
  near(damage(wall),u.damage*10.9);
  advance(b,start+s.finish);
  near(damage(wall),u.damage*12);near(damage(rear),0);
  near(statusOf(wall,'stun',b.time).until-b.time,2);
  near(statusOf(wall,'corrosion',b.time).defenseReduction,.50);
  advance(b,start+s.duration);
  near(wall.x,oldWall-.5*RULES.cell);near(u.x,stop);near(u.meleeReadyAt-b.time,22);near(s.duration,3.5);
});

test('the construction cast bombards the board in three visual waves and executes the locked forward rows at 5.3s',()=>{
  const {b,u,s,begin}=fixture(5),fragile=plant(b,3,2,{hp:12}),boss=plant(b,5,1,{invulnerable:true}),side=plant(b,2,2),rear=plant(b,4,6);
  const edge=plant(b,4,0),x=u.x;
  b.applyStatus(boss,EFFECTS.barrier(10,{capacity:1000}));
  const start=begin();b.hit(fragile,150,{source:u.id,execute:true});
  near(fragile.hp,1);
  const late=plant(b,5,3);
  advance(b,start+s.judge-.01);
  const bombs=cues(b,'coneBomb');
  assert.equal(bombs.length,32);assert.equal(cues(b,'coneImpact').length,1);
  assert.deepEqual([0,1,2].map(row=>bombs.filter(e=>e.wave===row).length),[13,12,7]);
  assert.equal(new Set(bombs.map(bomb=>bomb.prop)).size,7);
  assert.ok(bombs.some(event=>Math.abs(event.lane-u.lane)>1));
  assert.ok(bombs.every(event=>event.at>=start+s.bombard&&event.at<start+s.fuse));
  assert.equal(cues(b,'coneVerdict').length,0);near(fragile.hp,1);near(boss.hp,boss.maxHp);
  advance(b,start+s.judge);
  assert.equal(cues(b,'coneVerdict').length,1);
  assert.deepEqual([fragile.hp,boss.hp,edge.hp],[0,0,0]);
  assert.deepEqual([side.hp,rear.hp,late.hp],[10000,10000,10000]);
  for(const death of b.events.filter(event=>event.type==='plantDeath'))near(death.at,start+5.3);
  advance(b,start+s.duration);near(u.x,x);near(u.meleeReadyAt-b.time,55);near(s.duration,6.2);
  near(s.drop-s.hold,.3);
});

test('an interrupted drill releases the targets and settles only genuine external damage',()=>{
  const {b,u,begin}=fixture(5),lethal=plant(b,4,3,{hp:7}),wounded=plant(b,4,1,{hp:1.2}),alive=plant(b,3,2);
  const start=begin();b.hit(lethal,10,{source:u.id});b.hit(wounded,.7,{source:u.id});
  advance(b,start+3);
  assert.equal(lethal.hp,1);assert.equal(wounded.hp,1);
  b.applyStatus(u,EFFECTS.stun(1));assert.equal(u.meleeCast,undefined);
  assert.equal(lethal.hp,0);near(wounded.hp,.5);
  assert.equal(alive.finaleLock,undefined);assert.equal(alive.x,cellX(2));
  advance(b,start+5);
  assert.equal(cues(b,'coneVerdict').length,0);
});
