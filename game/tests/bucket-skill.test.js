import test from 'node:test';
import assert from 'node:assert/strict';
import {BalanceRules} from '../balance.js';
import {BUCKET,BUCKET_STARS} from '../bucket-skill.js';
import {cellX} from '../config.js';
import {Duel} from '../duel.js';
import {EFFECTS,statusOf} from '../statuses.js';

const until=(b,t)=>{while(b.time<t-1e-8)b.step(Math.min(.01,t-b.time));};
const eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ≈ ${b}`);
const lost=u=>u.maxHp-u.hp;
const events=(b,cue)=>b.events.filter(e=>e.kind===BUCKET&&e.cue===cue);
function setup(star,balance,lane=4){
  const b=new Duel({starter:false,ai:false,balance}),u=b.addUnit('zombies',BUCKET,star,lane,5);
  u.speed=0;b.start();
  return {b,u,s:BUCKET_STARS[star-1],start(){b.step(.01);assert.equal(u.meleeCast?.kind,BUCKET);return u.meleeCast.started;}};
}
function plant(b,lane,col,extra={}){
  const u=b.addUnit('plants','pea',1,lane,col);
  return Object.assign(u,{speed:0,damage:0,range:0,abilityId:'bite',hp:10000,maxHp:10000,...extra});
}
const overpowered=new BalanceRules({criticalRate:100,directScale:3,statusScale:2,burnScale:3});

test('all five buckethead ranks start their skill in the library',()=>{
  for(let star=1;star<=5;star++){
    const b=new Duel({starter:false,ai:false});b.configureLab({kind:BUCKET,star,catalog:'zombies'});b.step(.01);
    assert.equal(b.demoHost.meleeCast?.star,star);
  }
});

test('steel headbutt takes 0.8 seconds, does double damage and stuns while leaving broken armor depleted',()=>{
  const {b,u,s,start}=setup(1),victim=plant(b,4,4);
  b.hit(u,u.shield+23,{front:true,source:victim.id});
  assert.equal(u.shield,0);
  const t=start();until(b,t+s.impact-.01);eq(lost(victim),0);
  until(b,t+s.impact);eq(lost(victim),u.damage*2);eq(statusOf(victim,'stun',b.time).until-b.time,1);
  until(b,t+s.duration);eq(u.meleeReadyAt-b.time,5);assert.equal(u.shield,0);
});

test('magnetic iron rain pierces same-row targets up to four cells, with independent shock and corrosion',()=>{
  const {b,u,s,start}=setup(2,overpowered),near=plant(b,4,4),edge=plant(b,4,1),side=plant(b,5,4),back=plant(b,4,6),far=plant(b,4,0);
  const t=start();until(b,t+s.duration);
  for(const victim of [near,edge]){
    eq(lost(victim),u.damage*4);eq(statusOf(victim,'shock',b.time).attackRate,.15);
    eq(statusOf(victim,'corrosion',b.time).defenseReduction,.20);
  }
  eq(lost(side)+lost(back)+lost(far),0);assert.equal(events(b,'bucketRain').length,4);eq(u.meleeReadyAt-b.time,9);
});

test('liquid armor halves incoming damage during the four-pulse attack and caps damage at 700%',()=>{
  const {b,u,s,start}=setup(3,overpowered),front=plant(b,3,3),edge=plant(b,5,2),out=plant(b,4,1),rear=plant(b,4,6);
  const t=start(),hp=u.hp;
  b.hit(u,100,{source:front.id,front:false,damageMode:'fixed'});eq(hp-u.hp,50);
  until(b,t+s.duration);
  for(const victim of [front,edge]){eq(lost(victim),u.damage*7);eq(statusOf(victim,'corrosion',b.time).defenseReduction,.30);}
  assert.equal(events(b,'bucketTendril').length,3);assert.equal(events(b,'bucketFist').length,1);
  eq(lost(out)+lost(rear),0);eq(u.meleeReadyAt-b.time,15);assert.equal(statusOf(u,'damageReduction',b.time),undefined);
});

test('the molten dragons cover three complete lanes, with hammer and scaled burn sharing the 1200% cap',()=>{
  const {b,u,s,start}=setup(4,overpowered,0),wall=plant(b,2,0),rear=plant(b,0,6),out=plant(b,3,3),x=u.x;
  const t=start();until(b,t+s.weave);
  eq(lost(wall),u.damage*7.5);eq(lost(rear),u.damage*7.5);eq(lost(out),0);
  until(b,t+s.hammer);
  eq(lost(wall),u.damage*11.25);eq(statusOf(wall,'burn',b.time).until-b.time,5);
  eq(statusOf(wall,'corrosion',b.time).defenseReduction,.50);eq(statusOf(wall,'stun',b.time).until-b.time,2);
  until(b,t+s.duration);eq(u.meleeReadyAt-b.time,25);eq(u.x,x);
  until(b,t+s.hammer+s.burn);
  eq(lost(wall),u.damage*12);eq(lost(rear),u.damage*12);eq(lost(out),0);
});

test('the iron kingdom locks all rows, commits once at 6.3 seconds, and gives a separate 8-second full-health shield',()=>{
  const {b,u,s,start}=setup(5),fragile=plant(b,0,0,{hp:.8}),boss=plant(b,8,6,{invulnerable:true}),third=plant(b,5,1);
  u.shield=0;b.applyStatus(boss,EFFECTS.barrier(30,{capacity:60000}));
  const t=start();const late=plant(b,6,1);eq(fragile.hp,1);
  assert.ok(b.canAttack(third));until(b,t+s.awaken);assert.equal(b.canAttack(third),false);
  b.hit(fragile,900,{source:u.id,execute:true});eq(fragile.hp,1);
  until(b,t+s.judge-.01);
  eq(boss.hp,boss.maxHp);assert.equal(events(b,'bucketCollision').length,1);assert.equal(events(b,'bucketVerdict').length,0);
  until(b,t+s.judge);
  assert.deepEqual([fragile.hp,boss.hp,third.hp,late.hp],[0,0,0,late.maxHp]);
  for(const death of b.events.filter(e=>e.type==='plantDeath'))eq(death.at,t+6.3);
  assert.equal(statusOf(u,'barrier',b.time),undefined);
  until(b,t+s.duration);
  const shield=statusOf(u,'barrier',b.time);eq(shield.capacity,u.maxHp);eq(shield.until-b.time,8);
  eq(u.x,cellX(5));eq(u.shield,0);eq(u.meleeReadyAt-b.time,60);
});

test('interrupting magnetic imprisonment releases targets and does not grant the caster a finishing shield',()=>{
  const {b,u,start}=setup(5),lethal=plant(b,4,3,{hp:8}),fraction=plant(b,0,0,{hp:1.2}),restored=plant(b,5,1);
  const t=start();b.hit(lethal,10,{source:u.id});b.hit(fraction,.68,{source:u.id});
  until(b,t+4);assert.equal(b.canAttack(restored),false);
  b.applyStatus(u,EFFECTS.stun(1));
  assert.equal(u.meleeCast,undefined);assert.equal(restored.finaleLock,undefined);assert.ok(b.canAttack(restored));
  assert.equal(lethal.hp,0);eq(fraction.hp,.52);
  until(b,t+7.65);assert.equal(events(b,'bucketVerdict').length,0);assert.equal(statusOf(u,'barrier',b.time),undefined);
});
