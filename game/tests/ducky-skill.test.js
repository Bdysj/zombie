import test from 'node:test';
import assert from 'node:assert/strict';
import {BalanceRules} from '../balance.js';
import {Duel} from '../duel.js';
import {DUCKY,DUCKY_STARS,waterRows} from '../ducky-skill.js';
import {EFFECTS,isAirborne,statusOf} from '../statuses.js';

const until=(b,t)=>{while(b.time<t-1e-8)b.step(Math.min(.01,t-b.time));};
const eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-6, a+' ≈ '+b);
const lost=u=>u.maxHp-u.hp;
const cues=(b,cue)=>b.events.filter(e=>e.kind===DUCKY&&e.cue===cue);
const balance=new BalanceRules({criticalRate:100,directScale:3,statusScale:2});

function setup(star,options={}){
  const b=new Duel({starter:false,ai:false,balance,...options}),u=b.addUnit('zombies',DUCKY,star,4,5);
  u.speed=0;b.start();
  return {b,u,s:DUCKY_STARS[star-1],start(){
    b.step(.01);
    assert.equal(u.meleeCast?.kind,DUCKY);
    return u.meleeCast.started;
  }};
}
function plant(b,lane,col,other={}){
  const u=b.addUnit('plants','pea',1,lane,col);
  return Object.assign(u,{speed:0,damage:0,range:0,abilityId:'bite',hp:10000,maxHp:10000,...other});
}

test('all five ducky-tube ranks play their own preview',()=>{
  for(let star=1;star<=5;star++){
    const b=new Duel({starter:false,ai:false});
    b.configureLab({kind:DUCKY,star,catalog:'zombies'});b.step(.01);
    assert.equal(b.demoHost.meleeCast?.star,star);
  }
});

test('inflated ducky ring collides once for 200% with half a second of stun',()=>{
  const {b,u,s,start}=setup(1),target=plant(b,4,4),side=plant(b,3,4);
  const x=u.x,t=start();
  until(b,t+s.impact-.01);eq(lost(target),0);
  until(b,t+s.impact);eq(lost(target),u.damage*2);eq(lost(side),0);
  eq(statusOf(target,'stun',b.time).until-b.time,.5);
  until(b,t+s.duration);eq(u.x,x);eq(u.meleeReadyAt-b.time,5);
});

test('six sliding ducks collide independently in their own lane, capped at 400%',()=>{
  const {b,u,s,start}=setup(2),target=plant(b,4,1),far=plant(b,4,0),otherLane=plant(b,3,2);
  const t=start();
  until(b,t+s.launch);eq(lost(target),0);
  eq(statusOf(u,'moveHaste',b.time).moveRate,.30);eq(statusOf(u,'moveHaste',b.time).until-b.time,3);
  until(b,t+s.duration);eq(lost(target),u.damage*4);
  eq(lost(far)+lost(otherLane),0);
  assert.deepEqual(cues(b,'duckSplash').map(e=>e.index),[0,1,2,3,4,5]);
  eq(u.meleeReadyAt-b.time,9);
});

test('three pressure bursts and a landing cap at 700%, with a temporary shared damage reduction and bind',()=>{
  const {b,u,s,start}=setup(3),one=plant(b,3,2),two=plant(b,4,2),three=plant(b,5,2),outside=plant(b,6,2);
  const t=start(),hp=u.hp,x=u.x;
  b.hit(u,100,{source:one.id,damageMode:'fixed'});eq(hp-u.hp,70);
  until(b,t+s.land-.01);[one,two,three].forEach(target=>eq(lost(target),u.damage*4.5));
  until(b,t+s.land);[one,two,three].forEach(target=>{
    eq(lost(target),u.damage*7);eq(statusOf(target,'bind',b.time).until-b.time,2);
  });
  eq(lost(outside),0);assert.equal(cues(b,'duckPressure').length,3);
  until(b,t+s.duration);assert.equal(statusOf(u,'damageReduction',b.time),undefined);eq(u.meleeReadyAt-b.time,15);eq(u.x,x);
});

test('the drift, rolling wheel and final splash cap at 1200% and obey configured water lanes',()=>{
  assert.deepEqual(waterRows(setup(4).b),[3,4,5]);
  const {b,u,s,start}=setup(4,{waterLanes:[0,4,8,8,-1,14]});
  const edge=plant(b,0,0),far=plant(b,8,0),other=plant(b,3,0);
  const t=start(),x=u.x;
  until(b,t+s.wheel);eq(lost(edge),u.damage*5);
  until(b,t+s.impact-.01);eq(lost(edge),u.damage*9);
  until(b,t+s.impact);eq(lost(edge),u.damage*12);eq(lost(far),u.damage*12);eq(lost(other),0);
  eq(statusOf(edge,'stun',b.time).until-b.time,2);eq(statusOf(edge,'corrosion',b.time).defenseReduction,.40);
  assert.ok(statusOf(edge,'wet',b.time));
  until(b,t+s.duration);eq(u.meleeReadyAt-b.time,25);eq(u.x,x);
});

test('the water park holds all original targets at one HP and executes them together at 6.1s',()=>{
  const {b,u,s,start}=setup(5),fragile=plant(b,0,0,{hp:.8}),boss=plant(b,8,6,{invulnerable:true}),other=plant(b,3,4);
  b.applyStatus(boss,EFFECTS.barrier(30,{capacity:60000}));
  const x=u.x,t=start(),late=plant(b,6,1);eq(fragile.hp,1);
  assert.ok(b.canAttack(other));b.hit(fragile,900,{source:u.id,execute:true});eq(fragile.hp,1);
  until(b,t+s.park);assert.equal(b.canAttack(other),false);assert.ok(isAirborne(other,b.time));
  assert.ok(statusOf(other,'wet',b.time));assert.ok(statusOf(other,'buoyancy',b.time));
  until(b,t+s.judge-.01);assert.equal(cues(b,'duckVerdict').length,0);assert.ok(b.units.includes(fragile));eq(fragile.hp,1);
  eq(cues(b,'duckSluice')[0].at-cues(b,'duckStretch')[0].at,.3);
  until(b,t+s.judge);
  assert.deepEqual([fragile.hp,boss.hp,other.hp,late.hp],[0,0,0,late.maxHp]);
  eq(cues(b,'duckVerdict')[0].at-t,6.1);
  const deaths=b.events.filter(e=>e.type==='plantDeath');
  assert.equal(deaths.length,3);deaths.forEach(e=>eq(e.at,t+6.1));
  until(b,t+s.duration);eq(u.x,x);eq(u.meleeReadyAt-b.time,60);
});

test('an interrupted water park restores controls and removes only its own wet status',()=>{
  const {b,u,start}=setup(5),held=plant(b,4,3,{hp:8}),restored=plant(b,6,3);
  b.applyStatus(restored,EFFECTS.wet(20,{source:5000}));
  const t=start();b.hit(held,100,{source:u.id});
  until(b,t+4.09);assert.equal(b.canAttack(restored),false);
  b.applyStatus(u,EFFECTS.stun(1));
  assert.equal(u.meleeCast,undefined);assert.equal(restored.finaleLock,undefined);
  assert.ok(b.canAttack(restored));assert.ok(!isAirborne(restored,b.time));
  assert.deepEqual(restored.statuses.filter(s=>s.kind==='wet').map(s=>s.source),[5000]);eq(held.hp,0);
  until(b,t+7.1);assert.equal(cues(b,'duckVerdict').length,0);
});
