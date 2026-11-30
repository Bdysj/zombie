import test from 'node:test';
import assert from 'node:assert/strict';
import {POTATO_MINE,RULES,cellX} from '../config.js';
import {Duel} from '../duel.js';
import {statusOf} from '../statuses.js';

const tick=1/120;
function until(b,time){while(b.time+1e-8<time)b.step(tick);}
function field(star){
  const b=new Duel({starter:false,ai:false});
  const mine=b.addUnit('plants',POTATO_MINE,star,4,1);
  b.start();
  return {b,mine};
}
function dummy(b,lane,col,team='zombies'){
  const u=b.addUnit(team,team==='plants'?'nut':'normal',1,lane,col);
  Object.assign(u,{hp:8500,maxHp:8500,speed:0,range:0,damage:0,cooldown:60});
  return u;
}

test('one-star mine ignites only on a grounded same-cell target and damages that cell after a full second',()=>{
  const {b,mine}=field(1);
  const neighbor=dummy(b,4,2),high=dummy(b,4,1);
  b.applyStatus(high,{kind:'weightless',duration:10});
  until(b,.18);
  assert.equal(mine.skill,undefined);
  const stepped=dummy(b,4,1);
  until(b,.25);
  const fuse=mine.skill;
  assert.equal(fuse.until-fuse.start,1);
  until(b,fuse.until-tick);
  assert.equal(stepped.hp,8500);
  until(b,fuse.until);
  assert.equal(stepped.hp,8500-mine.damage*5);
  assert.equal(high.hp,8500);
  assert.equal(neighbor.hp,8500);
  assert.equal(mine.hp,0);
  assert.equal(b.events.filter(e=>e.type==='potatoBlast').length,1);
});

test('two-star scatter plants three unique independently triggered mines',()=>{
  const {b}=field(2);
  dummy(b,4,1);
  b.rng=()=>.25;
  until(b,1.15);
  const clones=b.potatoClones;
  assert.equal(clones.length,3);
  assert.equal(new Set(clones.map(clone=>clone.lane+':'+clone.col)).size,3);
  const [first]=clones,target=dummy(b,first.lane,first.col);
  until(b,first.landAt+tick);
  assert.ok(first.detonateAt>first.landAt);
  until(b,first.detonateAt);
  assert.equal(b.potatoClones.length,2);
  assert.ok(target.hp<8500);
});

test('three stars chase across lanes and repeat the three-mine scatter',()=>{
  const {b,mine}=field(3);
  dummy(b,6,5);
  until(b,.35);
  assert.ok(mine.x>cellX(1)&&mine.lane>4&&mine.lane<6);
  assert.equal(mine.skill,undefined);
  until(b,4);
  assert.equal(mine.hp,0);
  assert.equal(b.potatoClones.length,3);
});

test('four stars cover every cell with one clone and detonate in a single wave after three seconds of charge',()=>{
  const {b}=field(4);
  const contact=dummy(b,4,1),far=dummy(b,8,6);
  const friendly=dummy(b,5,1,'plants'),alreadyStunned=dummy(b,3,1,'plants');
  until(b,1.2);
  const {chargeAt,detonateAt}=b.potatoClones[0];
  assert.equal(b.potatoClones.length,RULES.lanes*RULES.cols);
  assert.equal(new Set(b.potatoClones.map(c=>c.lane+':'+c.col)).size,RULES.lanes*RULES.cols);
  assert.ok(b.potatoClones.every(c=>c.detonateAt===detonateAt));
  assert.equal(detonateAt-chargeAt,3);
  until(b,detonateAt-tick);
  b.applyStatus(alreadyStunned,{kind:'stun',duration:.5,source:800});
  const untilBefore=statusOf(alreadyStunned,'stun',b.time).until;
  assert.equal(far.hp,8500);
  until(b,detonateAt);
  const [wave]=b.events.filter(e=>e.type==='potatoChain');
  assert.equal(wave.cells.length,63);
  assert.equal(b.potatoClones.length,0);
  assert.ok(far.hp<8500&&contact.hp<far.hp);
  assert.equal(statusOf(far,'stun',b.time),undefined);
  const stun=statusOf(friendly,'stun',b.time);
  assert.ok(Math.abs(stun.until-stun.started-1)<1e-8);
  assert.equal(statusOf(alreadyStunned,'stun',b.time).until,untilBefore);
});

test('five stars start in an empty field and stun survivors of both factions for ten seconds',()=>{
  const {b,mine}=field(5);
  until(b,1);
  assert.equal(mine.skill.until-mine.skill.start,5);
  until(b,mine.skill.until-tick);
  assert.equal(b.events.some(e=>e.type==='potatoQuake'),false);
  until(b,mine.skill.until);
  assert.ok(b.events.some(e=>e.type==='potatoQuake'));

  const withTargets=field(5),battle=withTargets.b;
  const friend=dummy(battle,1,0,'plants'),foe=dummy(battle,8,6);
  until(battle,5.1);
  assert.equal(friend.hp,8500);
  assert.ok(foe.hp<8500&&foe.hp>0);
  for(const unit of [friend,foe]){
    const stun=statusOf(unit,'stun',battle.time);
    assert.ok(Math.abs(stun.until-stun.started-10)<1e-8);
  }
});
