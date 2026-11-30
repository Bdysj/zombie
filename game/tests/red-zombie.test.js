import test from 'node:test';
import assert from 'node:assert/strict';
import {RED_ZOMBIE,cellX} from '../config.js';
import {Duel} from '../duel.js';
import {isAirborne,statusOf} from '../statuses.js';
import {redAscendHeight,redSunlight} from '../red-zombie-skill.js';

const dt=1/120;

function advanceTo(battle,time){
 for(let i=Math.ceil((time-battle.time-1e-8)/dt);i>0;i--)battle.step(dt);
}

function fixture(star){
 const battle=new Duel({starter:false,ai:false});
 const caster=battle.addUnit('zombies',RED_ZOMBIE,star,4,5);
 caster.speed=0;
 battle.start();
 return {battle,caster};
}

function dummy(battle,lane,col,team='plants'){
 const unit=battle.addUnit(team,team==='plants'?'pea':'shell',1,lane,col);
 Object.assign(unit,{hp:5000,maxHp:5000,speed:0,damage:0,range:0,abilityId:'bite'});
 return unit;
}

function nearby(battle,caster){
 const target=dummy(battle,caster.lane,caster.col-1);
 target.x=caster.x-.75;
 return target;
}

test('red normal punches independently stack same-source bleed and each stack expires after two seconds',()=>{
 const {battle,caster}=fixture(1);
 const target=nearby(battle,caster);
 advanceTo(battle,dt);
 const bleed=target.statuses[0];
 assert.equal(bleed.kind,'bleed');
 assert.equal(bleed.until,battle.time+2);
 assert.equal(target.hp,target.maxHp-caster.damage);
 advanceTo(battle,1.1);
 assert.equal(target.statuses.filter(s=>s.kind==='bleed'&&s.source===caster.id).length,2);
 const newBleed=target.statuses[1];
 assert.ok(newBleed.until>bleed.until&&newBleed.stacked);
 target.x=cellX(0);
 advanceTo(battle,bleed.until+.1);
 assert.deepEqual(target.statuses,[newBleed]);
 advanceTo(battle,newBleed.until);
 assert.equal(target.statuses.length,0);
 const expected=target.maxHp-2*caster.damage-4*bleed.damagePerSecond;
 assert.ok(Math.abs(target.hp-expected)<1e-8);
});

test('red blink visits subsequent targets from behind and cools down after each hit by rank',()=>{
 for(const star of [2,3]){
  const {battle,caster}=fixture(star);
  const targets=[dummy(battle,4,3),dummy(battle,3,2),dummy(battle,2,2)];
  const seen=[];
  advanceTo(battle,dt);
  for(let index=0;index<targets.length;index++){
   const cast=caster.redFlash;
   const victim=targets.find(target=>target.id===cast.target);
   assert.equal(caster.lane,victim.lane);
   assert.equal(caster.col,victim.col-1);
   assert.equal(caster.direction,Math.sign(victim.x-caster.x));
   assert.equal(victim.hp,5000);
   seen.push(victim.id);
   advanceTo(battle,cast.hitAt);
   assert.equal(caster.direction,Math.sign(victim.x-caster.x));
   assert.ok(victim.hp<5000);
   const bleed=statusOf(victim,'bleed',battle.time);
   assert.equal(bleed.until,battle.time+2);
   assert.equal(statusOf(victim,'burn',battle.time)?.until,star===3?battle.time+2:undefined);
   const ready=caster.redReadyAt;
   assert.ok(Math.abs(ready-battle.time-(star===2?1:.8))<1e-8);
   advanceTo(battle,ready-dt);
   assert.equal(caster.redFlash,undefined);
   advanceTo(battle,ready);
  }
  assert.equal(new Set(seen).size,3);
 }
});

test('red blink skips blocked rear cells and third-star bleed and burn both stack when revisiting',()=>{
 const {battle,caster}=fixture(3);
 const blocked=dummy(battle,4,3),free=dummy(battle,6,4);
 dummy(battle,4,2,'zombies');
 advanceTo(battle,dt);
 assert.equal(caster.redFlash.target,free.id);
 const first=caster.redFlash;
 advanceTo(battle,first.hitAt);
 advanceTo(battle,caster.redReadyAt);
 advanceTo(battle,caster.redFlash.hitAt);
 for(const kind of ['bleed','burn'])assert.equal(free.statuses.filter(s=>s.kind===kind).length,2);
 assert.equal(blocked.hp,blocked.maxHp);
});

test('fourth-star punch executes and launches its target below 70 percent and otherwise deals 40 percent max HP',()=>{
 for(const [roll,health,remaining,ringout] of [[.699,100,0,true],[.7,100,60,false],[.95,30,0,false]]){
  const {battle,caster}=fixture(4);
  const target=nearby(battle,caster);
  Object.assign(target,{maxHp:100,hp:health});
  battle.rng=()=>roll;
  advanceTo(battle,dt);
  const punch=caster.redPunch;
  assert.equal(target.hp,health);
  advanceTo(battle,punch.hitAt);
  assert.equal(target.hp,remaining);
  assert.equal(battle.redRingouts.length,ringout?1:0);
  if(ringout){
   assert.equal(battle.redRingouts[0].id,target.id);
   assert.equal(battle.snapshot('zombies').redRingouts.length,1);
   advanceTo(battle,battle.redRingouts[0].until);
   assert.equal(battle.redRingouts.length,0);
  }
 }
});

test('fifth-star red freezes all other units and delivers twenty spaced hits with a per-target execution roll',()=>{
 const {battle,caster}=fixture(5);
 const enemy=nearby(battle,caster);
 const doomed=dummy(battle,1,2);
 const ally=dummy(battle,8,5,'zombies');
 const protectedUnit=dummy(battle,3,2);
 protectedUnit.invulnerable=true;
 const rolls=[.5,.49,.51,.9];
 battle.rng=()=>rolls.shift()??.9;
 const origin=[caster.x,caster.lane,caster.col];
 advanceTo(battle,dt);
 const cast=caster.redAscend;
 assert.ok(Math.abs(cast.strikeAt-cast.start-3)<1e-8);
 assert.ok(Math.abs(cast.end-cast.strikeAt-3)<1e-8);
 assert.equal(battle.canMove(caster),false);
 assert.equal(isAirborne(caster,battle.time),true);
 for(const unit of [enemy,doomed,ally]){
  assert.equal(statusOf(unit,'freeze',battle.time).until,cast.end);
  assert.ok(statusOf(unit,'bleed',battle.time));
 }
 assert.equal(caster.statuses.length,0);
 assert.equal(protectedUnit.statuses.length,0);
 assert.ok(redAscendHeight(cast,cast.start+2)>redAscendHeight(cast,cast.start+1));
 advanceTo(battle,cast.strikeAt-dt);
 assert.equal(cast.pulse,0);
 assert.equal(redSunlight(cast,battle.time),0);
 advanceTo(battle,cast.strikeAt+.2);
 assert.ok(cast.pulse>0&&redSunlight(cast,battle.time)>.7);
 advanceTo(battle,cast.end);
 assert.equal(cast.pulse,20);
 const hits=battle.events.filter(event=>event.type==='redSunHit');
 assert.equal(hits.filter(event=>event.id===enemy.id).length,20);
 assert.equal(hits.filter(event=>event.id===ally.id).length,20);
 assert.deepEqual(hits.filter(event=>event.execute).map(event=>[event.id,event.pulse]),[[doomed.id,10]]);
 assert.equal(doomed.hp,0);
 assert.equal(protectedUnit.hp,protectedUnit.maxHp);
 advanceTo(battle,cast.landAt);
 assert.deepEqual([caster.x,caster.lane,caster.col],origin);
 assert.equal(caster.redAscend,undefined);
 assert.equal(isAirborne(caster,battle.time),false);
 assert.equal(caster.redReadyAt,cast.landAt+20);
 assert.ok(statusOf(enemy,'bleed',battle.time));
});
