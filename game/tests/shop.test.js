import assert from 'node:assert/strict';
import test from 'node:test';
import {Duel,MATCH} from '../duel.js';
import {Rooms} from '../rooms.js';
import {nextLevelCost,rollShopStar,shopOdds} from '../shop-rules.js';

const expectedOdds=[
 [100,0,0,0,0],
 [100,0,0,0,0],
 [75,25,0,0,0],
 [55,30,15,0,0],
 [45,33,20,2,0],
 [30,40,25,5,0],
 [16,30,43,10,1],
 [15,20,35,25,5],
 [10,15,25,35,15],
 [5,10,20,40,25],
];

test('every shop level draws its configured star distribution including zero-probability tiers',()=>{
 for(const [index,expected] of expectedOdds.entries()){
  const level=index+1,counts=[0,0,0,0,0];
  for(let roll=0;roll<100;roll++)counts[rollShopStar(level,roll/100)-1]++;
  assert.deepEqual(shopOdds(level),expected,`level ${level} odds`);
  assert.deepEqual(counts,expected,`level ${level} rolls`);
 }
 assert.deepEqual(shopOdds(0),expectedOdds[0]);
});

test('match income can pay all ten sequential level costs before deployment closes',()=>{
 const b=new Duel({ai:false,starter:false});
 b.start();
 b.step(410);
 assert.equal(b.economy.plants,1670);
 assert.equal(b.rush,false);
 const costs=[10,20,40,80,120,160,240,280,320,400];
 for(const [index,cost] of costs.entries()){
  assert.equal(nextLevelCost(b.levels.plants),cost);
  const before=b.economy.plants;
  assert.deepEqual(b.upgradeLevel('plants'),{ok:true,level:index+1});
  assert.equal(b.economy.plants,before-cost);
 }
 assert.equal(b.economy.plants,0);
 assert.equal(b.upgradeLevel('plants').ok,false);
 assert.equal(b.levels.zombies,0);
 assert.equal(b.economy.zombies,1670);
});

test('upgrading preserves the current cards while slot refills and paid refresh draw from the new odds',()=>{
 const b=new Duel({ai:false,starter:false});
 b.rng=()=>.95;
 const initial=b.shops.plants.slice();
 assert.ok(b.upgradeLevel('plants').ok&&b.upgradeLevel('plants').ok);
 assert.equal(b.upgradeLevel('plants').ok,false);
 assert.deepEqual(b.shops.plants,initial);
 b.start();
 b.step(15);
 assert.ok(b.upgradeLevel('plants').ok);
 assert.deepEqual(b.shops.plants,initial);
 assert.ok(b.place('plants',0,4,1).ok);
 assert.equal(b.shops.plants[0].star,2);
 assert.deepEqual(b.shops.plants.slice(1),initial.slice(1));
 const coins=b.economy.plants;
 assert.ok(b.refresh('plants').ok);
 assert.equal(b.economy.plants,coins-MATCH.refreshCost);
 assert.deepEqual(b.shops.plants.map(card=>card.star),[2,2,2,2]);
});

test('room upgrades are charged to the authenticated seat and synchronized to both clients',()=>{
 const rooms=new Rooms(()=>0),a=rooms.create(),b=rooms.join(a.code);
 const initial=rooms.action(a.code,a.token,{type:'start'}).state;
 const {result,state}=rooms.action(a.code,a.token,{type:'upgradeLevel',team:'zombies',level:10});
 assert.deepEqual(result,{ok:true,level:2,popCap:4});
 assert.deepEqual(state.levels,{plants:2,zombies:1});
 assert.deepEqual(state.economy,{plants:12,zombies:16});
 assert.deepEqual(state.shops.plants,initial.shops.plants);
 const {r,seat}=rooms.member(a.code,b.token),other=rooms.state(r,seat);
 assert.deepEqual(other.levels,state.levels);
 assert.equal(other.shops.plants,undefined);
 assert.equal(other.shops.zombies.length,4);
});
