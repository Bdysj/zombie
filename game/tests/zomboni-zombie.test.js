import test from 'node:test';
import assert from 'node:assert/strict';
import {ZOMBONI_ZOMBIE,cellX} from '../config.js';
import {Duel} from '../duel.js';
import {EFFECTS,statusOf} from '../statuses.js';

const dt=1/120;

function advance(b,until){
 for(let i=Math.ceil((until-b.time-1e-8)/dt);i>0;i--)b.step(dt);
}

function until(b,condition,limit=6){
 const end=b.time+limit;
 while(!condition()&&b.time<end)b.step(dt);
 assert.ok(condition(),'timed out waiting for the next skill phase');
}

function fixture(star){
 const b=new Duel({starter:false,ai:false});
 const u=b.addUnit('zombies',ZOMBONI_ZOMBIE,star,4,5);
 b.start();
 return {b,u};
}

function target(b,lane,col,team='plants'){
 const unit=b.addUnit(team,team==='plants'?'pea':'shell',1,lane,col);
 Object.assign(unit,{hp:6000,maxHp:6000,damage:0,range:0,speed:0,abilityId:'bite'});
 return unit;
}

test('two-star Zomboni lays a field whose 90 percent slow is based on ground contact',()=>{
 const {b,u}=fixture(2);
 target(b,4,2);
 advance(b,.18);
 const ice=b.statusFields.find(field=>field.lane===4&&field.col===5);
 assert.ok(ice);
 assert.equal(ice.source,u.id);
 assert.equal(b.statuses.movementFactor(u),1);
 const walker=target(b,4,5,'zombies');
 walker.speed=1;
 const x=walker.x;
 assert.deepEqual(b.statuses.fieldKinds(walker),['slow']);
 assert.equal(b.statuses.movementFactor(walker),.1);
 assert.equal(statusOf(walker,'slow',b.time),undefined);
 b.walkToward(walker,{x:x-3},.5);
 assert.ok(Math.abs(x-walker.x-.05)<1e-8);
 b.applyStatus(walker,EFFECTS.weightless(1));
 assert.equal(b.statuses.movementFactor(walker),1);
 b.statuses.remove(walker,'weightless',null);
 walker.x=cellX(6);
 assert.equal(b.statuses.movementFactor(walker),1);
 assert.ok(b.snapshot('zombies').statusFields.some(field=>field===ice));
 u.hp=0;
 b.time=ice.until-.01;
 advance(b,ice.until+.1);
 assert.equal(b.statusFields.some(field=>field===ice),false);
});

test('third-star crush freezes only the struck target for two seconds using the shared status manager',()=>{
 const {b,u}=fixture(3);
 const victim=target(b,4,4),outside=target(b,3,4);
 until(b,()=>victim.hp<victim.maxHp);
 const freeze=statusOf(victim,'freeze',b.time);
 assert.equal(freeze.source,u.id);
 assert.equal(freeze.until,b.time+2);
 assert.equal(b.canAttack(victim),false);
 assert.equal(outside.hp,outside.maxHp);
 assert.equal(statusOf(outside,'freeze',b.time),undefined);
});

test('fourth-star rush sweeps the lane once and launches survivors',()=>{
 const {b,u}=fixture(4);
 const a=target(b,4,3),c=target(b,4,1),other=target(b,3,2);
 advance(b,dt);
 assert.equal(u.zomboniCast.phase,'rush');
 assert.ok(b.arrangeLocked(u));
 until(b,()=>a.knockFlight);
 assert.equal(a.knockFlight.kind,'zomboniKnock');
 assert.ok(a.knockFlight.airborne);
 until(b,()=>!u.zomboniCast);
 const hits=b.events.filter(e=>e.type==='zomboniCrash').map(e=>e.id);
 assert.deepEqual(hits,[a.id,c.id]);
 assert.equal(other.hp,other.maxHp);
 assert.ok(u.zomboniReadyAt>b.time);
});

test('fifth-star revs in place, drifts across three rows, then fills and freezes the scoop area',()=>{
 const {b,u}=fixture(5);
 const sweep=[3,4,5].map(lane=>target(b,lane,3));
 const snow=target(b,4,0),out=target(b,2,3);
 b.rng=()=>.75;
 const origin={x:u.x,lane:u.lane};
 advance(b,dt);
 const cast=u.zomboniCast;
 assert.equal(cast.phase,'rev');
 assert.deepEqual(cast.rows,[3,4,5]);
 advance(b,.53);
 assert.equal(u.x,origin.x);
 assert.equal(u.lane,origin.lane);
 until(b,()=>cast.phase==='rush');
 until(b,()=>Math.abs(u.lane-origin.lane)>.45);
 until(b,()=>cast.phase==='brake');
 const hits=b.events.filter(e=>e.type==='zomboniCrash').map(e=>e.id);
 assert.deepEqual(new Set(hits),new Set(sweep.map(unit=>unit.id)));
 assert.ok(b.events.some(e=>e.type==='zomboniKnockLaunch'&&e.toLane!==e.lane));
 assert.equal(snow.hp,snow.maxHp);
 until(b,()=>cast.phase==='settle');
 const parkedX=u.x,parkedLane=u.lane;
 advance(b,cast.end-dt);
 assert.equal(u.x,parkedX);
 assert.equal(u.lane,parkedLane);
 assert.equal(b.zomboniSnow.length,0);
 until(b,()=>b.zomboniSnow.length>0);
 assert.ok(b.events.some(e=>e.type==='zomboniBrake'));
 assert.ok(b.events.some(e=>e.type==='zomboniScoop'));
 assert.equal(b.statusFields.filter(f=>f.source===u.id).length,21);
 assert.equal(statusOf(snow,'freeze',b.time),undefined);
 until(b,()=>statusOf(snow,'freeze',b.time));
 const freeze=statusOf(snow,'freeze',b.time);
 assert.equal(freeze.source,u.id);
 assert.equal(freeze.until,b.time+3);
 assert.equal(out.hp,out.maxHp);
 assert.equal(statusOf(out,'freeze',b.time),undefined);
});

test('fifth-star side hits roll ring-out once per target with a strict 30 percent threshold',()=>{
 for(const [roll,ejected] of [[.299,true],[.30,false]]){
  const {b,u}=fixture(5);
  const victim=target(b,4,3);
  b.rng=()=>roll;
  until(b,()=>b.events.some(event=>event.type==='zomboniCrash'));
  assert.equal(b.zomboniRingouts.length,ejected?1:0);
  if(ejected){
   assert.equal(victim.hp,0);
   assert.ok(b.zomboniRingouts[0].ice);
   assert.ok(b.events.some(event=>event.id===victim.id&&event.type==='plantDeath'&&event.vanished));
  }else assert.ok(victim.hp>0&&victim.knockFlight);
 }
});

test('snow uses actual projectile contact and leaves a unit on the same tile untouched if the particle misses',()=>{
 const {b,u}=fixture(1);
 u.speed=0;
 const hit=target(b,4,3),miss=target(b,5,3);
 miss.lane=4.44;
 assert.equal(Math.round(miss.lane),Math.round(hit.lane));
 const start=b.time,landAt=start+.5;
 b.zomboniSnow.push({id:b.nextId++,source:u.id,attack:b.attackContext(u),start,landAt,
  fromX:cellX(4),fromLane:4,x:hit.x,lane:4,col:3,spread:0});
 until(b,()=>statusOf(hit,'freeze',b.time));
 assert.equal(statusOf(hit,'freeze',b.time).until,b.time+3);
 assert.equal(statusOf(miss,'freeze',b.time),undefined);
 assert.equal(b.zomboniSnow.length,0);
});
