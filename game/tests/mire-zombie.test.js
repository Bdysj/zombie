import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {MIRE_ZOMBIE,cellX} from '../config.js';
import {mireDepth} from '../mire-zombie-skill.js';
import {startKnock} from '../knock-motion.js';
import {statusOf} from '../statuses.js';

const dt=1/120;
function to(battle,time){
 const steps=Math.ceil((time-battle.time-1e-8)/dt);
 for(let i=0;i<steps;i++)battle.step(dt);
}
function fixture(star){
 const battle=new Duel({starter:false,ai:false});
 const caster=battle.addUnit('zombies',MIRE_ZOMBIE,star,4,5);
 caster.speed=0;
 battle.start();
 return {battle,caster};
}
function dummy(battle,lane,col,team='plants',key='pea'){
 const unit=battle.addUnit(team,key,1,lane,col);
 Object.assign(unit,{damage:0,speed:0,range:0,abilityId:'bite',hp:5000,maxHp:5000});
 return unit;
}

test('one-star bites normally and two-star applies two seconds of blind and poison',()=>{
 for(const star of [1,2]){
  const {battle,caster}=fixture(star);
  const target=dummy(battle,4,4);
  target.x=caster.x-.75;
  battle.step(dt);
  assert.equal(target.hp,target.maxHp-caster.damage);
  const blind=statusOf(target,'blind',battle.time);
  const poison=statusOf(target,'poison',battle.time);
  if(star===1){assert.equal(blind,undefined);assert.equal(poison,undefined);}
  else{
   assert.equal(blind.until,blind.started+2);
   assert.equal(poison.until,poison.started+2);
   assert.equal(poison.damagePerSecond,caster.damage*.2);
   assert.equal(battle.attackContext(target).targetTeam,target.team);
   target.x=cellX(2);
   to(battle,2.03);
   assert.equal(statusOf(target,'poison',battle.time),undefined);
   assert.equal(statusOf(target,'blind',battle.time),undefined);
   assert.ok(Math.abs(target.hp-(target.maxHp-caster.damage*1.4))<1e-8);
  }
 }
});

test('three-star pool sinks targets to their waist over three seconds, then strikes and stuns',()=>{
 const {battle,caster}=fixture(3);
 const target=dummy(battle,4,4),outside=dummy(battle,5,4);
 battle.step(dt);
 const [pool]=battle.mires;
 assert.equal(pool.finishAt-pool.start,3);
 assert.equal(caster.mireReadyAt,pool.finishAt+5);
 to(battle,pool.start+1.5);
 assert.ok(Math.abs(mireDepth(target,battle.time)-.25)<1e-8);
 assert.equal(target.hp,target.maxHp);
 assert.equal(statusOf(target,'stun',battle.time),undefined);
 to(battle,pool.finishAt);
 assert.ok(Math.abs(mireDepth(target,battle.time)-.5)<1e-8);
 assert.equal(target.hp,target.maxHp-caster.damage*1.5);
 assert.equal(statusOf(target,'stun',battle.time).until,battle.time+1);
 assert.equal(outside.hp,outside.maxHp);
 assert.equal(outside.mireSink,undefined);
 to(battle,caster.mireReadyAt-dt);
 assert.equal(battle.mires.length,0);
 battle.step(dt);
 assert.equal(battle.mires.length,1);
});

test('four-star rolls independently and swallowing skips shields and ordinary death effects',()=>{
 const {battle}=fixture(4);
 const victim=dummy(battle,4,4,'plants','nut');
 const survivor=dummy(battle,4,3);
 const rolls=[.199,.2];
 battle.rng=()=>rolls.shift();
 battle.applyStatus(victim,{kind:'lastStand',duration:8});
 battle.step(dt);
 const [pool]=battle.mires;
 assert.equal(victim.mireSink.execute,true);
 assert.equal(survivor.mireSink.execute,false);
 to(battle,pool.finishAt);
 assert.equal(victim.hp,0);
 assert.ok(!battle.units.includes(victim));
 assert.ok(statusOf(survivor,'stun',battle.time));
 assert.equal(battle.events.find(event=>event.id===victim.id&&event.type==='plantDeath').swallowed,true);
 assert.equal(battle.events.some(event=>event.id===victim.id&&event.type==='hit'),false);
});

test('five-star floods both sides, consumes targets four seconds after full coverage and resurfaces',()=>{
 const {battle,caster}=fixture(5);
 const origin={x:caster.x,lane:caster.lane,col:caster.col};
 const front=dummy(battle,4,2),corner=dummy(battle,8,0);
 const ally=dummy(battle,0,6,'zombies','shield');
 battle.step(dt);
 const cast=caster.mireCast;
 assert.ok(cast.full);
 assert.ok(Math.abs(cast.spreadAt-cast.dropAt-.5)<1e-8);
 assert.ok(Math.abs(cast.finishAt-cast.coveredAt-4)<1e-8);
 assert.equal(caster.mireReadyAt,cast.end+15);
 assert.equal(mireDepth(caster,battle.time),0);
 startKnock(battle,front,caster,{lane:3,col:4},{kind:'test'});
 assert.equal(caster.knockFlight,undefined);
 to(battle,cast.dropAt+.25);
 assert.ok(Math.abs(mireDepth(caster,battle.time)-.5)<.03);
 to(battle,cast.spreadAt+.2);
 assert.equal(mireDepth(caster,battle.time),1);
 assert.equal(battle.hit(caster,10000),false);
 assert.ok([front,corner,ally].every(unit=>!unit.mireSink));
 to(battle,cast.coveredAt+.02);
 assert.ok([front,corner,ally].every(unit=>unit.mireSink?.full));
 assert.equal(battle.canAttack(front),false);
 assert.equal(battle.move('zombies',ally.id,1,6).ok,false);
 const reinforcement=dummy(battle,2,1);
 to(battle,cast.coveredAt+2);
 assert.ok(mireDepth(front,battle.time)>.5&&mireDepth(front,battle.time)<.65);
 to(battle,cast.submergedAt+.03);
 assert.ok([front,corner,ally,reinforcement].every(unit=>unit.hp>0&&mireDepth(unit,battle.time)===1));
 assert.equal(mireDepth(caster,battle.time),1);
 assert.equal(battle.events.some(event=>event.swallowed||event.type==='mireEmerge'),false);
 to(battle,cast.finishAt-dt);
 assert.ok([front,corner,ally,reinforcement].every(unit=>unit.hp>0&&unit.mireSink.id===cast.id));
 battle.step(dt);
 assert.deepEqual(battle.units,[caster]);
 assert.equal(battle.events.filter(event=>event.swallowed).length,4);
 const emerged=battle.events.find(event=>event.type==='mireEmerge');
 assert.deepEqual({x:emerged.x,lane:emerged.lane},{x:origin.x,lane:origin.lane});
 assert.ok(battle.events.indexOf(emerged)>battle.events.findLastIndex(event=>event.swallowed));
 to(battle,cast.end);
 assert.equal(mireDepth(caster,battle.time),0);
 assert.equal(caster.mireCast,undefined);
 assert.deepEqual({x:caster.x,lane:caster.lane,col:caster.col},origin);
 assert.equal(battle.mires.length,0);
});

test('a rush clear waits for the mire caster to finish resurfacing',()=>{
 const {battle,caster}=fixture(5);
 dummy(battle,4,2);
 battle.time=480;
 battle.step(dt);
 const zone=caster.mireCast;
 to(battle,zone.finishAt+.2);
 assert.equal(battle.phase,'combat');
 assert.ok(caster.mireCast);
 to(battle,zone.end);
 assert.equal(caster.mireCast,undefined);
 assert.equal(battle.winner,'zombies');
});
