import test from 'node:test';
import assert from 'node:assert/strict';
import {UMBER_MUSHROOM, cellX} from '../config.js';
import {Duel} from '../duel.js';
import {statusOf} from '../statuses.js';
import {umberPosition} from '../umber-mushroom-skill.js';

const STEP = 1/100;
const advance = (battle,seconds) => {
  for (let frame=0;frame<Math.round(seconds/STEP);frame++)battle.step(STEP);
};
const ofType = (battle,type) => battle.events.filter(event=>event.type===type);
function match(star) {
  const battle=new Duel({ai:false,starter:false});
  const caster=battle.addUnit('plants',UMBER_MUSHROOM,star,4,1);
  battle.start();
  return {battle,caster};
}
function dummy(battle,lane,col) {
  const target=battle.addUnit('zombies','shell',1,lane,col);
  Object.assign(target,{damage:0,speed:0,range:0,hp:5000,maxHp:5000});
  return target;
}

test('one-star mushroom deals one normal hit to a nearby enemy',()=>{
  const {battle,caster}=match(1);
  const target=dummy(battle,4,2);
  const far=dummy(battle,4,4);
  advance(battle,.30);
  assert.equal(target.hp,target.maxHp);
  advance(battle,.31);
  assert.equal(target.hp,target.maxHp-caster.damage);
  assert.equal(target.knockFlight.toX,cellX(0));
  advance(battle,.1);
  assert.equal(target.col,0);
  assert.equal(far.hp,far.maxHp);
  assert.deepEqual(target.statuses,[]);
  assert.equal(ofType(battle,'umberSwing').length,1);
});

test('two-star mushroom holds one target, strikes and bleeds for five seconds, then cools down',()=>{
  const {battle,caster}=match(2);
  const target=dummy(battle,4,2);
  const other=dummy(battle,4,2);
  advance(battle,.20);
  assert.equal(target.grabbedBy,caster.id);
  assert.equal(other.grabbedBy,undefined);
  assert.equal(battle.move('zombies',target.id,4,4).ok,false);
  assert.equal(statusOf(target,'bleed',battle.time),undefined);
  advance(battle,.15);
  assert.equal(target.hp,target.maxHp-caster.damage);
  const bleed=statusOf(target,'bleed',battle.time);
  assert.equal(bleed.until,bleed.started+5);
  assert.equal(target.grabbedBy,undefined);
  assert.equal(target.knockFlight.toX,cellX(0));
  assert.equal(other.hp,other.maxHp);
  advance(battle,.25);
  assert.equal(target.grabbedBy,undefined);
  const remaining=bleed.started+4-battle.time;
  assert.ok(Math.abs(caster.cooldown-remaining)<1e-8);
  advance(battle,remaining-.01);
  assert.equal(ofType(battle,'skillStart').length,1);
  advance(battle,.01);
  assert.equal(ofType(battle,'skillStart').length,2);
  battle.cancelSkill(caster);
  advance(battle,1);
  assert.equal(statusOf(target,'bleed',battle.time),undefined);
  assert.ok(Math.abs(target.hp-(target.maxHp-caster.damage*2))<1e-8);
});

test('death or stun of the grabber releases its target immediately',()=>{
  for(const stop of ['death','stun']){
    const {battle,caster}=match(2);
    const target=dummy(battle,4,2);
    advance(battle,.2);
    assert.equal(target.grabbedBy,caster.id);
    if(stop==='death')battle.hit(caster,caster.hp);
    else battle.applyStatus(caster,{kind:'stun',duration:1});
    assert.equal(target.grabbedBy,undefined);
    assert.equal(caster.skill,null);
    assert.equal(target.hp,target.maxHp);
  }
});

test('three to five stars move behind one target and always critically hit',()=>{
  for(const star of [3,4,5]){
    const {battle,caster}=match(star);
    const target=dummy(battle,5,4);
    const far=dummy(battle,8,5);
    battle.rng=()=>{throw new Error('The backstab must not roll a critical chance');};
    advance(battle,.18);
    const mid=umberPosition(caster.skill,battle.time);
    assert.ok(mid.x>cellX(1)&&mid.x<cellX(5));
    assert.equal(caster.x,cellX(1));
    advance(battle,.18);
    assert.deepEqual([caster.lane,caster.col,caster.x,caster.direction],[5,5,cellX(5),target.direction]);
    assert.equal(target.knockFlight.toX,cellX(6));
    assert.equal(target.hp,target.maxHp-caster.damage*(star===5?4:2));
    assert.equal(far.hp,far.maxHp);
    const impact=ofType(battle,'hit').find(event=>event.id===target.id);
    assert.equal(impact.critical,true);
    const blind=statusOf(target,'blind',battle.time),bleed=statusOf(target,'bleed',battle.time);
    if(star>=4){
      assert.equal(blind.until,impact.at+3);
      assert.equal(battle.attackContext(target).targetTeam,target.team);
    }else assert.equal(blind,undefined);
    if(star===5){
      assert.equal(bleed.until,impact.at+5);
      assert.equal(bleed.damagePerSecond,caster.damage*2*.2);
    }else assert.equal(bleed,undefined);
  }
});

test('backstab rechecks the rear landing and an occupied square cancels the move and hit',()=>{
  const {battle,caster}=match(4);
  const target=dummy(battle,4,3);
  advance(battle,.18);
  assert.equal(caster.skill.landing.col,4);
  dummy(battle,4,4);
  advance(battle,.2);
  assert.equal(caster.col,1);
  assert.equal(target.hp,target.maxHp);
  assert.deepEqual(target.statuses,[]);
  assert.equal(ofType(battle,'umberBackstab').length,0);
});

test('an enchanted zombie throws a plant into an open rear cell',()=>{
  const battle=new Duel({ai:false,starter:false});
  const caster=battle.addUnit('zombies','shell',1,4,5);
  dummy(battle,4,6);
  const plant=battle.addUnit('plants','nut',1,4,4);
  plant.damage=0;
  assert.equal(battle.enchant('zombies',caster.id,UMBER_MUSHROOM).ok,true);
  battle.start();
  advance(battle,.45);
  const thrown=ofType(battle,'umberThrowLaunch')[0];
  assert.equal(thrown.id,plant.id);
  assert.deepEqual([thrown.toLane,thrown.toCol],[3,6]);
  advance(battle,.3);
  assert.deepEqual([plant.lane,plant.col],[3,6]);
});

test('board-edge hits knock down in place and lethal attacks still emit the throw',()=>{
  const {battle,caster}=match(1);
  caster.col=0;
  caster.x=cellX(0);
  const target=dummy(battle,4,1);
  target.hp=1;
  advance(battle,.45);
  const thrown=ofType(battle,'umberThrowLaunch')[0];
  assert.equal(target.hp,0);
  assert.deepEqual([thrown.id,thrown.toLane,thrown.toCol],[target.id,4,1]);
  assert.ok(battle.events.findIndex(event=>event.type==='death')<battle.events.indexOf(thrown));
});
