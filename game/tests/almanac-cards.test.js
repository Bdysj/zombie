import assert from 'node:assert/strict';
import test from 'node:test';
import {ALMANAC_PLANTS,ALMANAC_ZOMBIES} from '../almanac-cards.js';
import {Duel,ZOMBIES} from '../duel.js';
import {PLANTS,cellX,priceFor} from '../config.js';
import {isAirborne,statusOf} from '../statuses.js';
import {COB_SKILL_POWER} from '../cob-skill.js';

function advance(battle,seconds){
 for(let frame=0;frame<Math.round(seconds*60);frame++)battle.step(1/60);
}

function draft(team,kind){
 const battle=new Duel({team,starter:false,ai:false});
 const pool=Object.keys(team==='plants'?PLANTS:ZOMBIES);
 const roll=(pool.indexOf(kind)+.5)/pool.length;
 let draw=0;
 battle.rng=()=>draw++%2?roll:.1;
 assert.equal(battle.refresh(team).ok,true);
 const col=team==='plants'?1:4;
 assert.equal(battle.snapshot(team).shops[team][0].unit,kind);
 const placement=battle.place(team,0,4,col);
 assert.ok(placement.ok);
 assert.equal(battle.economy[team],30-2-priceFor(1));
 const unit=battle.units.find(u=>u.id===placement.id);
 assert.equal(unit.kind??unit.type,kind);
 assert.equal(battle.start(),true);
 return [battle,unit];
}

function idle(b,team,kind,lane,col,x=cellX(col)){
 return Object.assign(b.addUnit(team,kind,1,lane,col),{x,speed:0,cooldown:100,hp:1500,maxHp:1500});
}

function retire(b,u){
 if(u.hp>0)b.hit(u,u.hp,{execute:true});
 advance(b,.05);
 assert.ok(!b.units.includes(u));
 assert.equal(b.events.filter(e=>e.id===u.id&&e.type===(u.kind?'plantDeath':'death')).length,1);
}

function acted(b,u,kind){
 assert.ok(b.events.some(e=>e.id===u.id&&e.kind===kind&&e.type==='attack'),kind);
}

const plantCases={
 'cabbage-pult'(b,u){
  u.cabbageReadyAt=Infinity;
  const front=idle(b,'zombies','normal',4,2),rear=idle(b,'zombies','normal',4,4);
  advance(b,1.35);
  assert.equal(front.hp,front.maxHp);
  assert.equal(rear.hp,rear.maxHp-u.damage);
 },
 'kernel-pult'(b,u){
  const target=idle(b,'zombies','normal',4,3);
  advance(b,5.8);
  const shots=b.events.filter(e=>e.type==='fire'&&e.source===u.id);
  assert.equal(shots.length,3);
  assert.deepEqual(shots.map(s=>Boolean(s.butter)),[false,false,true]);
  assert.ok(statusOf(target,'stun',b.time));
 },
 'melon-pult':checkSplash,
 'winter-melon':checkSplash,
 'cob-cannon'(b,u){
  const lonely=idle(b,'zombies','normal',4,2),anchor=idle(b,'zombies','normal',4,5);
  const clustered=idle(b,'zombies','normal',5,5);
  advance(b,.95);
  assert.equal(u.skill,undefined);
  assert.equal(b.castCob('plants',{id:u.id,lane:4,col:5}).ok,true);
  assert.equal(b.move('plants',u.id,4,0).ok,false);
  advance(b,1.5);
  assert.equal(anchor.hp,anchor.maxHp-2*COB_SKILL_POWER);
  assert.equal(clustered.hp,clustered.maxHp-2*COB_SKILL_POWER);
  assert.equal(lonely.hp,lonely.maxHp);
 },
 cattail(b,u){
  const nearby=idle(b,'zombies','normal',4,2);
  const flyer=idle(b,'zombies','classic-balloon-zombie',6,3);
  advance(b,1.35);
  assert.ok(isAirborne(flyer,b.time));
  assert.equal(nearby.hp,nearby.maxHp);
  assert.equal(flyer.hp,flyer.maxHp-48);
  assert.equal(b.events.filter(e=>e.type==='plantOffenseImpact'&&e.target===flyer.id).length,2);
 },
 'magnet-shroom'(b,u){
  const armored=idle(b,'zombies','classic-buckethead',5,2);
  const cone=idle(b,'zombies','classic-conehead',4,2);
  const distant=idle(b,'zombies','classic-buckethead',4,5);
  advance(b,.33);
  assert.equal(armored.shield,0);
  assert.equal(armored.hp,armored.maxHp);
  assert.equal(cone.shield,ZOMBIES['classic-conehead'].shield);
  assert.equal(distant.shield,ZOMBIES['classic-buckethead'].shield);
 },
 'umbrella-leaf'(b,u){
  const ally=idle(b,'plants','pea',4,0);
  const shooter=idle(b,'zombies','classic-catapult-zombie',4,4);
  advance(b,1.8);
  assert.equal(ally.hp,ally.maxHp);
  assert.ok(b.events.some(e=>e.type==='specialPlantIntercept'&&e.id===u.id&&e.point.x===ally.x));
  shooter.cooldown=0;
  advance(b,1.8);
  assert.equal(ally.hp,ally.maxHp-shooter.damage);
 },
 marigold(b,u){
  const coins=b.economy.plants;
  advance(b,.4);
  assert.equal(b.economy.plants,coins+1);
  assert.equal(b.events.filter(e=>e.id===u.id&&e.type==='almanacGold').length,1);
  const enemy=idle(b,'zombies','normal',4,3);
  b.time=480.01;u.cooldown=0;
  advance(b,.1);
  assert.equal(b.economy.plants,coins+1);
  assert.ok(b.units.includes(enemy));
 },
 'gold-magnet'(b,u){
  const ally=idle(b,'plants','pea',4,0),near=idle(b,'zombies','normal',5,2);
  const far=idle(b,'zombies','normal',8,6),other=idle(b,'zombies','normal',4,3);
  const coins=b.economy.plants;
  b.hit(far,far.hp,{execute:true,source:ally.id});
  assert.equal(b.economy.plants,coins);
  b.hit(near,near.hp,{execute:true,source:ally.id});
  b.hit(other,other.hp,{execute:true,source:ally.id});
  assert.equal(b.economy.plants,coins+1);
  assert.equal(b.events.filter(e=>e.id===u.id&&e.type==='almanacGold').length,1);
 },
 imitater(b,u){
  const ally=idle(b,'plants','classic-cabbage-pult',3,1);
  const enemy=idle(b,'zombies','normal',4,3);
  u.hp=u.maxHp/2;
  advance(b,.95);
  assert.equal(u.kind,'classic-imitater');
  assert.equal(u.abilityId,'classic-imitater');
  assert.deepEqual(u.skill.samples,[{id:ally.id,kind:ally.kind}]);
  assert.equal(u.hp,u.maxHp/2);
  assert.equal(u.star,1);
  advance(b,1.35);
  assert.equal(enemy.hp,enemy.maxHp-44);
  const [original,body]=draft('plants','classic-imitater');
  retire(original,body);
 },
};

function checkSplash(b,u){
 u.melonReadyAt=Infinity;
 const anchor=idle(b,'zombies','normal',4,3),side=idle(b,'zombies','normal',5,3);
 const outside=idle(b,'zombies','normal',6,3);
 advance(b,1.35);
 assert.equal(anchor.hp,anchor.maxHp-u.damage);
 assert.equal(side.hp,side.maxHp-u.damage*.7);
 assert.equal(outside.hp,outside.maxHp);
 if(u.kind==='classic-winter-melon')assert.ok(side.slowUntil>b.time);
}

for(const kind of Object.keys(ALMANAC_PLANTS)){
 test(kind+' draws, deploys, resolves its own skill and leaves the battle',()=>{
  const [b,u]=draft('plants',kind);
  plantCases[kind.slice(8)](b,u);
  acted(b,u,kind);
  retire(b,u);
 });
}

const zombieCases={
 'bobsled-team'(b,u,target){
  target.abilityId='bite';
  advance(b,.63);
  assert.equal(b.events.filter(e=>e.type==='hit'&&e.source===u.id).length,1);
  assert.ok(Math.abs(target.hp-(target.maxHp-u.damage*2))<1e-7);
 },
 'balloon-zombie'(b,u,target){
  target.x=cellX(1);
  const spike=idle(b,'plants','classic-spikerock',4,3,u.x-.74);
  spike.cooldown=0;
  advance(b,.08);
  assert.ok(isAirborne(u,b.time));
  assert.equal(u.hp,u.maxHp);
  const cast=u.balloonCast;
  assert.ok(cast);
  advance(b,cast.end-b.time-2/60);
  target.x=u.x-.74;
  advance(b,1/60);
  assert.equal(u.balloonCast,cast);
  assert.ok(isAirborne(u,b.time));
  advance(b,1/60);
  assert.equal(u.balloonCast,undefined);
  assert.ok(!isAirborne(u,b.time));
 },
 'digger-zombie':checkRoute('almanacTunnel',0,false),
 'pogo-zombie':checkRoute('almanacPogo',2,true),
 'ladder-zombie':checkRoute('almanacLadder',2,true),
 'zombie-yeti'(b,u){
  u.hp=u.maxHp*.49;
  advance(b,.08);
  assert.equal(u.knockFlight?.kind,'almanacRetreat');
  advance(b,.42);
  assert.equal(u.col,5);
 },
 'bungee-zombie'(b,u,target){
  target.fortressReadyAt=Infinity;
  advance(b,.95);
  assert.equal(target.hp,target.maxHp-u.damage*2);
  assert.equal(target.col,3);
  assert.ok(u.hp>0);
  advance(b,.4);
  assert.equal(u.hp,0);
 },
 'catapult-zombie'(b,u,target){
  const far=idle(b,'plants','nut',4,0);
  advance(b,1.7);
  assert.equal(target.hp,target.maxHp);
  assert.equal(far.hp,far.maxHp-u.damage*2);
 },
 gargantuar(b,u,target){
  const side=idle(b,'plants','pea',5,3,target.x);
  advance(b,.80);
  assert.equal(target.hp,target.maxHp-u.damage*2);
  assert.equal(side.hp,side.maxHp-u.damage*.8);
  assert.ok(statusOf(side,'stun',b.time));
 },
 'dr-zomboss'(b,u,target){
  const side=idle(b,'plants','pea',5,3,target.x);
  advance(b,1.33);
  assert.equal(side.hp,side.maxHp);
  assert.ok(target.hp<target.maxHp-u.damage*1.7);
  assert.ok(statusOf(target,'burn',b.time));
 },
};

function checkRoute(motion,col,airborne){
 return (b,u,target)=>{
  if(u.type==='classic-ladder-zombie'){
   b.hit(u,15,{source:target.id,shieldFace:'front'});
   assert.equal(u.shield,55);
   u.rosterReadyAt=Infinity;
  }
  u.x=target.x+.76;
  advance(b,.12);
  assert.equal(u.knockFlight?.kind,motion);
  assert.equal(isAirborne(u,b.time),airborne);
  advance(b,.65);
  assert.equal(u.col,col);
  if(motion==='almanacLadder')assert.equal(u.shield,0);
 };
}

for(const kind of Object.keys(ALMANAC_ZOMBIES)){
 test(kind+' draws, deploys, resolves its own skill and leaves the battle',()=>{
  const [b,u]=draft('zombies',kind);
  const route=['classic-digger-zombie','classic-pogo-zombie','classic-ladder-zombie'].includes(kind);
  const target=idle(b,'plants',['classic-gargantuar','classic-dr-zomboss'].includes(kind)?'pea':'nut',4,3,route?cellX(3):u.x-.75);
  zombieCases[kind.slice(8)](b,u,target);
  acted(b,u,kind);
  retire(b,u);
 });
}
