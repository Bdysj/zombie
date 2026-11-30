import test from 'node:test';
import assert from 'node:assert/strict';
import {IMP_ZOMBIE,cellX} from '../config.js';
import {Duel} from '../duel.js';
import {isAirborne,statusOf} from '../statuses.js';

const dt=1/120;

function advance(b,time){
 for(let n=Math.ceil((time-b.time-1e-8)/dt);n>0;n--)b.step(dt);
}

function fixture(star){
 const b=new Duel({starter:false,ai:false});
 const imp=b.addUnit('zombies',IMP_ZOMBIE,star,4,5);
 imp.speed=0;
 b.start();
 return {b,imp};
}

function dummy(b,lane,col,team='plants'){
 const unit=b.addUnit(team,team==='plants'?'pea':'shell',1,lane,col);
 Object.assign(unit,{hp:5000,maxHp:5000,speed:0,damage:0,range:0,abilityId:'bite'});
 return unit;
}

test('two-star imp charges in its lane once, then bites in place with three-second bleed',()=>{
 const {b,imp}=fixture(2);
 const target=dummy(b,4,2),other=dummy(b,3,5);
 advance(b,dt);
 const dash=imp.impAction;
 assert.equal(dash.kind,'dash');
 assert.equal(dash.target,target.id);
 assert.equal(dash.toLane,4);
 assert.equal(target.hp,target.maxHp);
 advance(b,dash.start+(dash.end-dash.start)*.5);
 assert.ok(imp.x<dash.fromX&&imp.x>dash.toX);
 advance(b,dash.end);
 assert.equal(target.hp,target.maxHp-imp.damage);
 assert.equal(other.hp,other.maxHp);
 assert.equal(statusOf(target,'bleed',b.time).until,b.time+3);
 advance(b,b.time+1.15);
 assert.equal(imp.impAction,undefined);
 assert.equal(b.events.filter(e=>e.type==='impDash').length,1);
 assert.ok(target.hp<target.maxHp-2*imp.damage);
});

test('three-star imp banks incoming damage for six seconds from its first attack only',()=>{
 const {b,imp}=fixture(3);
 const target=dummy(b,4,4);
 target.x=imp.x-.75;
 advance(b,dt);
 const stance=statusOf(imp,'lastStand',b.time);
 assert.equal(stance.until,b.time+6);
 assert.ok(Math.abs(stance.attackBonus-imp.damage*.4)<1e-8);
 assert.ok(statusOf(target,'bleed',b.time));
 const before=imp.hp;
 b.hit(imp,30,{front:false});
 assert.equal(imp.hp,before);
 assert.equal(stance.deferred,30);
 advance(b,stance.until);
 assert.equal(imp.hp,before-30);
 assert.equal(statusOf(imp,'lastStand',b.time),undefined);
 advance(b,b.time+1.1);
 assert.equal(b.events.filter(e=>e.type==='impStand').length,1);
});

test('four-star imp rides for three seconds, follows movement and jumps directly to another head',()=>{
 const {b,imp}=fixture(4);
 const first=dummy(b,4,4),second=dummy(b,2,2);
 advance(b,dt);
 const leap=imp.impAction;
 assert.equal(leap.target,first.id);
 assert.equal(leap.kind,'leap');
 assert.ok(isAirborne(imp,b.time));
 assert.ok(b.arrangeLocked(imp));
 assert.ok(b.placementBlockers(first,4,5).includes(imp));
 advance(b,leap.end);
 const ride=imp.impAction;
 assert.equal(ride.kind,'ride');
 assert.ok(Math.abs(ride.end-ride.start-3)<1e-8);
 assert.equal(imp.x,first.x);
 advance(b,ride.nextBite);
 const until=b.time+4;
 for(const kind of ['bleed','blind','burn']){
  const effect=statusOf(first,kind,b.time);
  assert.equal(effect.until,until);
  assert.equal(effect.source,imp.id);
  assert.equal(statusOf(imp,kind,b.time),undefined);
 }
 first.x+=.1;
 advance(b,b.time+dt);
 assert.equal(imp.x,first.x);
 advance(b,ride.end);
 assert.equal(ride.bites,3);
 assert.equal(imp.impAction.kind,'leap');
 assert.equal(imp.impAction.fromTarget,first.id);
 assert.equal(imp.impAction.target,second.id);
 assert.ok(['bleed','blind','burn'].every(kind=>statusOf(first,kind,b.time)));
 const arrive=imp.impAction.end;
 advance(b,arrive);
 assert.equal(imp.lane,second.lane);
 assert.equal(imp.impAction.kind,'ride');
 b.applyStatus(imp,{kind:'freeze',duration:1});
 advance(b,b.time+dt);
 assert.equal(imp.impAction,undefined);
 assert.equal(isAirborne(imp,b.time),false);
 assert.notEqual(imp.x,second.x);
 advance(b,until);
 assert.ok(['bleed','blind','burn'].every(kind=>!statusOf(first,kind,b.time)));
});

test('five-star imp dashes to the nearest enemy across lanes and tears it through last stand',()=>{
 const {b,imp}=fixture(5);
 const far=dummy(b,4,1),near=dummy(b,5,4);
 const ally=dummy(b,4,6,'zombies');
 b.applyStatus(near,{kind:'lastStand',duration:10});
 advance(b,dt);
 const dash=imp.impAction;
 assert.equal(dash.kind,'dash');
 assert.equal(dash.target,near.id);
 assert.equal(dash.toLane,5);
 advance(b,dash.end);
 const tear=imp.impAction;
 assert.equal(tear.kind,'tear');
 assert.equal(near.hp,near.maxHp);
 advance(b,tear.hitAt);
 assert.equal(near.hp,0);
 assert.equal(far.hp,far.maxHp);
 assert.equal(ally.hp,ally.maxHp);
 assert.ok(b.events.some(e=>e.type==='impTear'&&e.id===near.id));
 assert.ok(b.events.some(e=>e.type==='plantDeath'&&e.id===near.id&&e.vanished));
 assert.ok(b.impTornUntil>b.time);
});

test('five-star imp tears an already adjacent target without moving away to charge',()=>{
 const {b,imp}=fixture(5);
 const target=dummy(b,4,4);
 target.x=cellX(5)-.73;
 advance(b,dt);
 assert.equal(imp.impAction.kind,'tear');
 assert.equal(imp.x,cellX(5));
 advance(b,imp.impAction.hitAt);
 assert.equal(target.hp,0);
 assert.equal(b.events.some(e=>e.type==='impDash'),false);
});
