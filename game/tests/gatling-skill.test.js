import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {GATLING,gatlingRoundPosition} from '../gatling-skill.js';
import {EFFECTS,statusOf} from '../statuses.js';
import {shieldValue} from '../shield-zombie-skill.js';

const dt=1/120;
function advance(b,time){
  while(b.time<time-1e-8)b.step(dt);
}

function match(star){
  const b=new Duel({starter:false,ai:false});
  const shooter=b.addUnit('plants',GATLING,star,4,1);
  b.start();
  return {b,shooter};
}

function enemy(b,lane,col,type='normal'){
  const unit=b.addUnit('zombies',type,1,lane,col);
  Object.assign(unit,{hp:9000,maxHp:9000,speed:0,damage:0,range:0,cooldown:90});
  return unit;
}

const shots=(b,shooter)=>b.events.filter(e=>e.type==='fire'&&e.source===shooter.id);

test('one- and two-star Gatlings fire four distinct rounds per 1.5- or .6-second cycle',()=>{
  for(const [star,interval] of [[1,1.5],[2,.6]]){
    const {b,shooter}=match(star);
    enemy(b,4,3);
    b.step(dt);
    const start=b.time;
    assert.equal(shots(b,shooter).length,1);
    advance(b,start+.35);
    assert.equal(new Set(shots(b,shooter).map(round=>round.id)).size,4);
    advance(b,start+interval-dt);
    assert.equal(shots(b,shooter).length,4);
    advance(b,start+interval);
    assert.equal(shots(b,shooter).length,5);
  }
});

test('three-star peas physically cross a shielded unit and hit the next unit once each',()=>{
  const {b,shooter}=match(3);
  const target=enemy(b,4,3,'shield');
  const rear=enemy(b,4,4);
  const guard=shieldValue(target,'front');
  assert.ok(guard>0);
  b.applyStatus(target,EFFECTS.lastStand(.57));
  advance(b,.56);
  assert.equal(target.hp,target.maxHp);
  assert.equal(shieldValue(target,'front'),guard);
  const burst=shots(b,shooter);
  assert.equal(burst.length,4);
  assert.ok(burst.every(round=>Array.isArray(round.hitIds)));
  advance(b,.59);
  shooter.cooldown=10;
  advance(b,1.1);
  const expectedDamage=unit=>{
    const hits=b.events.filter(e=>e.type==='hit'&&e.id===unit.id).flatMap(e=>e.damageParts??[e])
      .filter(e=>e.source===shooter.id);
    assert.equal(hits.length,4);
    return hits.reduce((total,hit)=>total+b.damage(shooter)*(hit.critical?b.balance.config.criticalMultiplier:1),0);
  };
  assert.equal(target.hp,target.maxHp);
  assert.equal(shieldValue(target,'front'),guard-expectedDamage(target));
  assert.equal(rear.hp,rear.maxHp-expectedDamage(rear));
});

test('four-star Gatling rotates once per second, fires piercing rounds for five seconds and rests three',()=>{
  const {b,shooter}=match(4);
  const front=enemy(b,4,3,'shield'),rear=enemy(b,4,4);
  const guard=shieldValue(front,'front');
  b.step(dt);
  const spin=shooter.skill;
  const firstRound=b.projectiles.find(round=>round.source===shooter.id&&round.vx===10.8&&round.vz===0);
  assert.ok(firstRound);
  assert.equal(spin.end-spin.start,5);
  for(const index of [0,5,10,15,20]){
    advance(b,spin.start+index/20);
    const angle=index/20*Math.PI*2;
    assert.ok(b.projectiles.some(round=>Array.isArray(round.hitIds)&&
      Math.abs(round.vx-10.8*Math.cos(angle))<1e-8&&Math.abs(round.vz-10.8*Math.sin(angle))<1e-8));
  }
  assert.deepEqual(firstRound.hitIds,[front.id,rear.id]);
  assert.ok(shieldValue(front,'front')<guard);
  assert.ok(rear.hp<rear.maxHp);
  assert.equal(spin.sent,21);
  advance(b,spin.end);
  assert.equal(spin.sent,100);
  assert.equal(shooter.skill,undefined);
  advance(b,spin.end+3-dt);
  assert.equal(shooter.skill,undefined);
  advance(b,spin.end+3);
  assert.equal(shooter.skill.mode,'spin');
});

test('five-star suspension, three-row time stop, piercing volley and collapse resolve in order',()=>{
  const {b,shooter}=match(5);
  const main=enemy(b,4,3),rear=enemy(b,4,5),nearby=enemy(b,3,3),outside=enemy(b,2,3);
  const ally=b.addUnit('plants','pea',1,5,3);
  ally.cooldown=100;
  b.step(dt);
  const field=b.gatlingFields[0];
  assert.equal(b.snapshot('plants').gatlingFields[0],field);
  assert.equal(field.main,main.id);
  assert.deepEqual(field.rows,[3,4,5]);
  assert.equal(field.rounds.length,60);
  assert.deepEqual(field.rows.map(lane=>field.rounds.filter(round=>round.lane===lane).length),[20,20,20]);
  advance(b,field.freezeAt);
  for(const target of [main,rear,nearby]){
    const stop=statusOf(target,'timeStop',b.time);
    assert.ok(Math.abs(stop.until-b.time-.5)<1e-8);
    assert.equal(b.canMove(target),false);
    assert.equal(b.canAttack(target),false);
    assert.equal(statusOf(target,'freeze',b.time),undefined);
  }
  for(const target of [outside,ally])assert.equal(statusOf(target,'timeStop',b.time),undefined);
  const held=field.rounds.map(round=>gatlingRoundPosition(field,round,b.time));
  advance(b,field.releaseAt-dt);
  assert.deepEqual(field.rounds.map(round=>gatlingRoundPosition(field,round,b.time)),held);
  assert.equal(main.hp,main.maxHp);
  advance(b,field.releaseAt);
  assert.equal(field.released,true);
  assert.equal(statusOf(main,'timeStop',b.time),undefined);
  assert.equal(b.canMove(main),true);
  assert.equal(b.canAttack(main),true);
  assert.ok(field.rounds.every(round=>Number.isFinite(round.vx)));
  advance(b,field.convergeAt);
  assert.equal(field.converging,true);
  assert.equal(field.collapsed,undefined);
  assert.equal(statusOf(main,'stun',b.time),undefined);
  advance(b,field.collapseAt-dt);
  assert.ok(field.rounds.some(round=>round.hitIds.includes(main.id)&&round.hitIds.includes(rear.id)));
  const before=[main.hp,nearby.hp,rear.hp];
  advance(b,field.collapseAt);
  assert.ok(before[0]-main.hp>=field.damage*6.5-1e-8);
  assert.ok(before[1]-nearby.hp>=field.damage*4.5-1e-8);
  assert.ok(before[2]-rear.hp<field.damage*4.5);
  for(const target of [main,nearby])assert.ok(Math.abs(statusOf(target,'stun',b.time).until-b.time-1)<1e-8);
  assert.equal(outside.hp,outside.maxHp);
  assert.equal(statusOf(outside,'stun',b.time),undefined);
  advance(b,field.end);
  assert.equal(shooter.skill,undefined);
  assert.equal(b.gatlingFields.length,0);
  assert.equal(shots(b,shooter).length,1);
});
