import test from 'node:test';
import assert from 'node:assert/strict';
import {IMP_ZOMBIE,ZOMBONI_ZOMBIE,priceFor} from '../config.js';
import {Duel,ZOMBIES} from '../duel.js';

function drawAndPlace(battle,type,lane){
  const pool=Object.keys(ZOMBIES);
  const draw=(pool.indexOf(type)+.5)/pool.length;
  let roll=0;
  battle.rng=()=>roll++%2===0?.1:draw;
  const coins=battle.economy.zombies;

  assert.equal(battle.refresh('zombies').ok,true);
  assert.equal(battle.economy.zombies,coins-2);
  assert.equal(battle.snapshot('zombies').shops.zombies[0].unit,type);
  const placed=battle.place('zombies',0,lane,4);
  assert.equal(placed.ok,true);
  assert.equal(battle.economy.zombies,coins-2-priceFor(1));

  const unit=battle.zombies.find(z=>z.id===placed.id);
  assert.equal(unit.type,type);
  assert.equal(unit.mode,'idle');
  return unit;
}

function step(battle,seconds){
  for(let frame=0;frame<Math.round(seconds*60);frame++)battle.step(1/60);
}

function target(battle,lane,col){
  const plant=battle.addUnit('plants','pea',1,lane,col);
  plant.cooldown=30;
  return plant;
}

function assertDeath(battle,unit,source){
  assert.equal(battle.hit(unit,unit.hp,{source:source.id}),true);
  battle.step(1/60);
  assert.equal(battle.units.some(u=>u.id===unit.id),false);
  assert.ok(battle.events.some(e=>e.type==='death'&&e.id===unit.id));
}

test('Imp draws, deploys, approaches and bites only a plant within melee reach',()=>{
  const battle=new Duel({team:'zombies',ai:false,starter:false});
  const imp=drawAndPlace(battle,IMP_ZOMBIE,4);
  const plant=target(battle,4,2);
  const neighbor=target(battle,3,2);
  const start=imp.x;

  assert.equal(imp.nativeAbility,'bite');
  assert.equal(battle.start(),true);
  step(battle,1);
  assert.equal(imp.mode,'walk');
  assert.ok(imp.x<start);
  assert.equal(plant.hp,plant.maxHp);
  step(battle,2.5);
  assert.equal(plant.hp,plant.maxHp-imp.damage);
  assert.equal(neighbor.hp,neighbor.maxHp);
  assert.equal(battle.events.filter(e=>e.type==='attack'&&e.id===imp.id).length,1);
  assert.ok(imp.impAttackAt>1);
  assertDeath(battle,imp,plant);
});

test('Zomboni draws, deploys and crushes each grounded plant once while driving through its lane',()=>{
  const battle=new Duel({team:'zombies',ai:false,starter:false});
  const vehicle=drawAndPlace(battle,ZOMBONI_ZOMBIE,4);
  const first=target(battle,4,2);
  const next=target(battle,4,1);
  const airborne=target(battle,4,0);
  const neighbor=target(battle,3,2);
  first.hp=vehicle.damage;
  battle.applyStatus(airborne,{kind:'weightless',duration:20});
  battle.applyStatus(vehicle,{kind:'stun',duration:1});
  const start=vehicle.x;

  assert.equal(vehicle.nativeAbility,'crush');
  assert.equal(battle.start(),true);
  step(battle,.75);
  assert.equal(vehicle.x,start);
  assert.equal(vehicle.mode,'idle');
  step(battle,8.3);
  const hits=battle.events.filter(e=>e.type==='zomboniCrush'&&e.source===vehicle.id);
  assert.deepEqual(hits.map(e=>e.id),[first.id,next.id]);
  assert.equal(first.hp,0);
  assert.ok(battle.events.some(e=>e.type==='plantDeath'&&e.id===first.id));
  assert.equal(next.hp,next.maxHp-vehicle.damage);
  assert.equal(airborne.hp,airborne.maxHp);
  assert.equal(neighbor.hp,neighbor.maxHp);
  assert.ok(vehicle.x<next.x);
  assertDeath(battle,vehicle,next);
});
