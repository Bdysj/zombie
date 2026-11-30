import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {WOODLAND_MUSHROOM, cellX} from '../config.js';
import {WOODLAND_STARS,woodlandPosition} from '../woodland-mushroom-skill.js';
import {EFFECTS,attackRate,statusOf} from '../statuses.js';
import {woodlandShade} from '../woodland-mushroom-vfx.js';

const STEP = 1 / 120;
function advance(battle, seconds) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) battle.step(STEP);
}

function match(star, col = 1) {
  const battle = new Duel({ai:false,starter:false});
  const caster = battle.addUnit('plants',WOODLAND_MUSHROOM,star,4,col);
  battle.start();
  return {battle,caster};
}

function dummy(battle, lane, col, type = 'shell') {
  const unit = battle.addUnit('zombies',type,1,lane,col);
  unit.hp = unit.maxHp = 5000;
  unit.speed = unit.damage = unit.range = 0;
  return unit;
}

const events = (battle,type) => battle.events.filter(event => event.type === type);


const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} expected ${expected}`);
const loss=target=>target.maxHp-target.hp;

test('five opening crescents hit only the forward row and grant three seconds of 1.5x ordinary speed',()=>{
  const {battle,caster}=match(1,2);
  const near=dummy(battle,4,3),far=dummy(battle,4,5),rear=dummy(battle,4,1),side=dummy(battle,5,3);
  advance(battle,.19);
  assert.equal(loss(near),0);
  advance(battle,.62);
  close(loss(near),2*caster.damage);
  close(loss(far),2*caster.damage);
  close(loss(rear)+loss(side),0);
  const cuts=events(battle,'woodlandBlade'),finish=events(battle,'woodlandFinish');
  assert.equal(cuts.length+finish.length,5);
  close(statusOf(near,'corrosion',battle.time).defenseReduction,.1);
  close(attackRate(caster,battle.time),1.5);
  close(caster.woodlandBoost.until-battle.time,3);
  close(caster.woodlandReadyAt-battle.time,5);
});

test('four shadow doubles make exactly eight cuts against the focus, with a rear final strike',()=>{
  const {battle,caster}=match(2,1);
  const focus=dummy(battle,5,2,'normal'),other=dummy(battle,3,4),outside=dummy(battle,6,2);
  const start={x:caster.x,lane:caster.lane,col:caster.col};
  advance(battle,1.51);
  const hits=battle.events.filter(e=>e.type==='hit'&&e.id===focus.id);
  assert.equal(hits.length,8);
  assert.equal(hits.at(-1).feedback,'woodlandFinisher');
  const s=WOODLAND_STARS[1];
  close(loss(focus),s.limit*caster.damage);
  assert.ok(s.limit<WOODLAND_STARS[2].limit);
  close(loss(other)+loss(outside),0);
  close(statusOf(focus,'corrosion',battle.time).defenseReduction,.25);
  close(attackRate(caster,battle.time),2);
  assert.deepEqual({x:caster.x,lane:caster.lane,col:caster.col},start);
});

test('the migrated route retains its movement time and applies the 3x ordinary-speed bonus after its last mark',()=>{
  const {battle,caster}=match(3);
  const target=dummy(battle,4,2);
  battle.rng=()=>.95;
  advance(battle,STEP);
  assert.ok(caster.skill.motion);
  assert.ok(woodlandPosition(caster.skill,caster.skill.motion.end).x>target.x);
  advance(battle,.40);
  const due=target.woodlandMarks[0].dueAt;
  close(attackRate(caster,battle.time),1);
  advance(battle,due-battle.time+.013);
  close(loss(target),caster.damage*4);
  close(attackRate(caster,battle.time),3);
  close(caster.woodlandReadyAt-due,4);
});

test('overclock covers three complete rows with 24 attacks, finisher and reserved bleeding under balance multipliers',()=>{
  const battle=new Duel({starter:false,ai:false,balance:{directScale:2,criticalRate:100,bleedScale:4}});
  const caster=battle.addUnit('plants',WOODLAND_MUSHROOM,4,0,2);
  const target=dummy(battle,2,6),behind=dummy(battle,1,0),off=dummy(battle,3,5);
  battle.start();
  advance(battle,3.35);
  close(loss(target),caster.damage*8.4);
  close(loss(behind),caster.damage*8.4);
  close(loss(off),0);
  assert.equal(events(battle,'woodlandBlade').length,24);
  advance(battle,.9);
  assert.equal(events(battle,'woodlandFinish').length,1);
  close(attackRate(caster,battle.time),4);
  const bleed=statusOf(target,'bleed',battle.time);
  close(bleed.until-bleed.started,3);
  close(statusOf(target,'corrosion',battle.time).defenseReduction,.5);
  advance(battle,3.6);
  close(loss(target),caster.damage*12);
  close(loss(behind),caster.damage*12);
});

test('ordinary attack intervals get strictly shorter at all five star ranks and a 500% bonus is sixfold',()=>{
  const intervals=[];
  for(let star=1;star<=5;star++){
    const {battle,caster}=match(star,2),target=dummy(battle,4,3);
    battle.rng=()=>.88;
    if(star===5){
      advance(battle,6.23);
      assert.equal(target.hp,0);
      dummy(battle,4,3);
    }
    advance(battle,star===4?6.5:star===5?2:4.12);
    const attacks=events(battle,'woodlandBasicHit').map(e=>e.at);
    assert.ok(attacks.length>=2,`star ${star}: ${attacks}`);
    const expected=caster.interval/(1+WOODLAND_STARS[star-1].haste);
    assert.ok(Math.abs(attacks[1]-attacks[0]-expected)<STEP*1.1);
    intervals.push(attacks[1]-attacks[0]);
  }
  assert.ok(intervals.every((seconds,i)=>i===0||seconds<intervals[i-1]));
});

test('locked Boss and other enemies live through the visual cuts, then die together at 5.3 seconds',()=>{
  const {battle,caster}=match(5);
  const boss=dummy(battle,0,6,'classic-dr-zomboss'),near=dummy(battle,4,2),ordinary=dummy(battle,7,4);
  boss.hp=boss.maxHp=800000;
  boss.invulnerable=true;boss.shield=1e9;
  battle.applyStatus(boss,EFFECTS.barrier(20,{capacity:1e9}));
  battle.applyStatus(boss,EFFECTS.damageReduction(20,{reduction:.8}));
  advance(battle,STEP);
  const start=caster.skill.start,origin={x:caster.x,lane:caster.lane,col:caster.col};
  const arrival=dummy(battle,8,5);
  battle.hit(near,near.hp*10);
  assert.equal(near.hp,1);
  advance(battle,5.29);
  assert.ok(boss.hp>0&&near.hp===1&&ordinary.hp>0&&arrival.hp>0);
  assert.equal(events(battle,'death').length,0);
  assert.equal(events(battle,'woodlandBlade').length,0);
  advance(battle,.02);
  const [verdict]=events(battle,'woodlandVerdict');
  close(verdict.at-start,5.3);
  assert.ok([boss,near,ordinary].every(u=>u.hp===0));
  assert.ok(arrival.hp>0);
  assert.deepEqual([...new Set(events(battle,'death').map(e=>e.at))],[verdict.at]);
  advance(battle,.89);
  close(attackRate(caster,battle.time),6);
  close(caster.woodlandBoost.until-battle.time,8);
  close(caster.woodlandReadyAt-battle.time,60);
  assert.deepEqual({x:caster.x,lane:caster.lane,col:caster.col},origin);
});

test('interrupting the pending execution restores combat and settles only deferred lethal damage',()=>{
  const {battle,caster}=match(5);
  const near=dummy(battle,4,2),surviving=dummy(battle,2,5);
  advance(battle,1.1);
  battle.hit(near,9000);
  assert.equal(near.hp,1);
  battle.applyStatus(caster,EFFECTS.stun(2));
  assert.equal(near.hp,0);
  assert.equal(surviving.finaleLock,undefined);
  assert.ok(battle.canAttack(surviving));
  assert.equal(statusOf(surviving,'corrosion',battle.time),undefined);
  advance(battle,6);
  assert.equal(events(battle,'woodlandVerdict').length,0);
  assert.equal(events(battle,'death').filter(e=>e.id===near.id).length,1);
});

test('migrated three-star visits only captured targets, returns, then darkens and resolves in visit order', () => {
  const {battle,caster}=match(3);
  const origin={x:caster.x,lane:caster.lane};
  const far=dummy(battle,0,6),near=dummy(battle,4,2),middle=dummy(battle,5,3);
  const rolls=[.2499,.25,.9];
  battle.rng=()=>rolls.shift();
  advance(battle,STEP);
  const arrival=dummy(battle,4,3);
  advance(battle,.48);
  assert.equal(events(battle,'woodlandPass').length,3);
  assert.equal(events(battle,'woodlandReturn').length,0);
  assert.ok([far,near,middle].every(target=>!target.woodlandMarks));
  advance(battle,.25);
  const visits=events(battle,'woodlandPass');
  assert.deepEqual(visits.map(e=>e.targetId),[near.id,middle.id,far.id]);
  assert.deepEqual({x:caster.x,lane:caster.lane},origin);
  const returned=events(battle,'woodlandReturn')[0];
  assert.deepEqual({x:returned.x,lane:returned.lane},origin);
  const marks=[near,middle,far].map(target=>target.woodlandMarks[0]);
  assert.equal(marks[0].start,returned.at);
  assert.ok(marks[0].start<marks[1].start&&marks[1].start<marks[2].start);
  advance(battle,1.8);
  assert.equal(events(battle,'woodlandCross').length,0);
  advance(battle,1);
  const crosses=events(battle,'woodlandCross');
  assert.deepEqual(crosses.map(e=>e.id),[near.id,middle.id,far.id]);
  assert.deepEqual(crosses.map(e=>e.execute),[true,false,false]);
  assert.equal(near.hp,0);
  assert.equal(middle.hp,5000-caster.damage*4);
  assert.equal(far.hp,5000-caster.damage*4);
  assert.ok([near,middle,far].every(target=>!target.knockFlight));
  assert.equal(arrival.hp,5000);
  assert.equal(rolls.length,0);
});
