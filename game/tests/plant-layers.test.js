import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {priceFor} from '../config.js';
import {FLOWER_POT,PLANTERN,LILY_PAD,ARMOR_PLANT,plantSlot} from '../plant-layers.js';
import {SUPPORT_SPECS,isIlluminated} from '../support-plants.js';
import {EFFECTS,attackRate,statusOf} from '../statuses.js';
import {pumpkinCompanion} from '../pumpkin-skill.js';

const FRAME=1/120;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const make=options=>new Duel({starter:false,ai:false,...options,balance:{criticalRate:0,regularCriticalRate:0}});
function advance(b,end){
  while(b.time+1e-8<end)b.step(Math.min(FRAME,end-b.time));
}
function place(b,kind,star,lane=4,col=1){
  b.economy.plants=500;
  b.shops.plants[0]={unit:kind,star};
  const result=b.place('plants',0,lane,col);
  return result.ok?b.units.find(u=>u.id===result.id):result;
}
function enemy(b,lane,col,kind='normal'){
  const u=b.addUnit('zombies',kind,1,lane,col);
  Object.assign(u,{hp:30000,maxHp:30000,damage:0,speed:0,range:0,cooldown:99,meleeReadyAt:99});
  return u;
}
function inert(b,kind,star,lane,col){
  const u=b.addUnit('plants',kind,star,lane,col);
  Object.assign(u,{cooldown:99,damage:0,cabbageReadyAt:Infinity,pumpkinReadyAt:Infinity});
  return u;
}

test('a tile holds four independently mergeable layers and follows health ratio when a base changes',()=>{
  const b=make(),main=place(b,'pea',5),armor=place(b,ARMOR_PLANT,5),native=main.maxHp;
  main.hp=native*.41;
  const lamp=place(b,PLANTERN,3),pot=place(b,FLOWER_POT,4);
  assert.deepEqual(Object.values(b.plantSlots(4,1)).map(u=>u.id),[pot,main,lamp,armor].map(u=>u.id));
  close(main.maxHp,native*1.35);close(main.hp,main.maxHp*.41);
  assert.equal(pumpkinCompanion(b,armor),main);
  assert.equal(pumpkinCompanion(b,lamp),null);
  assert.equal(place(b,LILY_PAD,4).ok,false);
  assert.equal(place(b,'frost',5).ok,false);
  assert.equal(place(b,'pea',5).ok,false);
  assert.equal(place(b,PLANTERN,3).id,lamp.id);assert.equal(lamp.star,4);
  assert.equal(place(b,FLOWER_POT,4).id,pot.id);assert.equal(pot.star,5);
  close(main.maxHp,native*1.5);close(main.hp,main.maxHp*.41);
  assert.equal(b.shovel('plants',pot.id,'main').ok,false);
  assert.equal(b.shovel('plants',pot.id,'base').ok,true);
  close(main.maxHp,native);close(main.hp,native*.41);
  assert.equal(b.shovel('plants',main.id,'main').ok,true);
  assert.deepEqual(Object.values(b.plantSlots(4,1)).map(u=>u?.id),[undefined,undefined,lamp.id,armor.id]);
});

test('laying base first and dragging a support leaves every other slot independent',()=>{
  const b=make(),pot=place(b,FLOWER_POT,2),lamp=place(b,PLANTERN,2),armor=place(b,ARMOR_PLANT,2);
  const main=place(b,'pea',2),other=place(b,'frost',2,4,2);
  const total=main.maxHp;
  assert.equal(b.move('plants',lamp.id,4,2).ok,true);
  assert.deepEqual(Object.values(b.plantSlots(4,1)).map(u=>u?.id),[pot,main,null,armor].map(u=>u?.id));
  assert.equal(b.plantSlots(4,2).support,lamp);
  assert.equal(main.maxHp,total);
  assert.equal(b.move('plants',other.id,4,1).ok,true);
  assert.equal(b.plantSlots(4,1).main,other);
  assert.equal(b.plantSlots(4,1).armor,armor);
});

test('layered placement shares a tile with an enemy and merges only the matching friendly slot',()=>{
  const b=make({fullBoard:true}),lane=4,col=6;
  const pot=place(b,FLOWER_POT,1,lane,col),body=place(b,'pea',1,lane,col);
  const support=place(b,PLANTERN,1,lane,col),armor=place(b,ARMOR_PLANT,1,lane,col);
  assert.deepEqual(b.plantSlots(lane,col),{base:pot,main:body,support,armor});
  const coins=b.economy.zombies;
  assert.equal(b.place('zombies',0,lane,col).ok,true);
  assert.equal(b.economy.zombies,coins-priceFor(1));
  assert.equal(place(b,'pea',1,lane,col),body);
  assert.equal(body.star,2);assert.equal(pot.star,1);assert.equal(armor.star,1);
  assert.equal(b.move('plants',support.id,lane,0).ok,true);
  assert.deepEqual(b.plantSlots(lane,col),{base:pot,main:body,support:null,armor});
  b.shovel('plants',pot.id,'base');
  assert.equal(body.potHealthBonus,0);
  assert.equal(pumpkinCompanion(b,armor),null);
  b.step(1.5);
  assert.equal(pumpkinCompanion(b,armor),body);
});

test('water and roof need matching bases, allow one second to recover and drop unsupported units only',()=>{
  const terrain=Array.from({length:9},()=>Array(7).fill('land'));
  terrain[4][1]='water';terrain[5][1]='roof';
  const b=make({plantTerrain:terrain});
  assert.equal(place(b,'pea',1).ok,false);
  assert.equal(place(b,PLANTERN,1).ok,false);
  assert.equal(place(b,FLOWER_POT,1).ok,false);
  const lily=place(b,LILY_PAD,1),waterPlant=place(b,'pea',1),lamp=place(b,PLANTERN,1);
  assert.equal(place(b,LILY_PAD,1,5,1).ok,false);
  const pot=place(b,FLOWER_POT,1,5,1),roofPlant=place(b,'pea',1,5,1);
  b.start();
  b.shovel('plants',lily.id,'base');
  b.shovel('plants',pot.id,'base');
  advance(b,.98);
  assert.ok(waterPlant.hp>0&&roofPlant.hp>0&&lamp.hp>0);
  assert.equal(b.events.filter(e=>e.type==='plantSupportLost').length,3);
  place(b,LILY_PAD,1);
  advance(b,1.02);
  assert.ok(waterPlant.hp>0&&lamp.hp>0);
  assert.equal(roofPlant.hp,0);
  assert.equal(waterPlant.supportLostAt,undefined);
});

test('a ward absorbs before pumpkin armor and never redirects the hit into base or support',()=>{
  const b=make(),body=place(b,'pea',1),pot=place(b,FLOWER_POT,1),lamp=place(b,PLANTERN,1),shell=place(b,ARMOR_PLANT,1);
  const zombie=enemy(b,4,2);
  b.applyStatus(body,EFFECTS.barrier(5,{capacity:40,source:'flower-pot',feedback:'soilWard'}));
  const hp=body.hp,armor=shell.hp;
  b.hit(body,90,{source:zombie.id,damageMode:'fixed'});
  close(shell.hp,armor-50);close(body.hp,hp);assert.equal(pot.hp,pot.maxHp);assert.equal(lamp.hp,lamp.maxHp);
});

test('star-one Plantern cleanses and reveals nearby units, buffs its row, and caps impact plus burn at 200%',()=>{
  const b=make(),lamp=place(b,PLANTERN,1),body=inert(b,'pea',1,4,1),off=inert(b,'pea',1,3,1);
  const zombie=enemy(b,4,2);
  b.applyStatus(body,EFFECTS.blind(12));b.applyStatus(off,EFFECTS.blind(12));
  b.start();
  advance(b,.1);
  assert.ok(!statusOf(body,'blind',b.time)&&!statusOf(off,'blind',b.time));
  assert.ok(isIlluminated(b,zombie));
  const cast=lamp.skill;
  advance(b,cast.start+1.7);
  close(zombie.maxHp-zombie.hp,cast.power*2);
  close(attackRate(body,b.time),1.10);close(attackRate(off,b.time),1);
  close(statusOf(body,'planternLight',b.time).until,cast.end+4);
});

test('flower-pot keeps buffs independent and shortens a ready deadline once with no pot-to-pot loops',()=>{
  const b=make(),low=place(b,FLOWER_POT,2,4,1),high=place(b,FLOWER_POT,3,4,2),body=inert(b,'pea',1,4,1);
  body.hp=body.maxHp*.4;body.cabbageReadyAt=24;
  b.start();
  advance(b,FRAME);
  const s1=SUPPORT_SPECS[FLOWER_POT][1],s2=SUPPORT_SPECS[FLOWER_POT][2];
  const l=low.skill,h=high.skill;
  advance(b,l.start+s1.times[0]);
  close(body.cabbageReadyAt,b.time+(24-b.time)*.9);
  const after=body.cabbageReadyAt;
  advance(b,h.start+s2.times[0]);
  close(body.cabbageReadyAt,b.time+(after-b.time)*(.85/.9));
  close(body.hp,body.maxHp*.65);
  assert.equal(body.statuses.filter(s=>s.kind==='barrier').length,1);
  close(statusOf(body,'barrier',b.time).capacity,body.maxHp*.30);
  close(low.supportReadyAt,l.end+9);close(high.supportReadyAt,h.end+15);
});

test('light buffs overlap by maximum, not sum',()=>{
  const b=make();
  place(b,PLANTERN,2,4,1);place(b,PLANTERN,4,4,2);
  const body=b.addUnit('plants','pea',1,4,1),native=body.damage;
  body.cooldown=99;b.start();advance(b,1.6);
  close(attackRate(body,b.time),1.5);
  close(b.damage(body),native*1.25);
});

test('concurrent ultimates hold a Boss alive, execute only once and grant both ally buffs independently',()=>{
  const b=make(),pot=place(b,FLOWER_POT,5),lamp=place(b,PLANTERN,5),body=inert(b,'pea',1,4,1);
  const boss=enemy(b,8,6,'classic-dr-zomboss'),injured=enemy(b,1,6);
  boss.invulnerable=true;injured.hp=70;
  b.start();advance(b,FRAME);
  const p=pot.skill,l=lamp.skill,late=enemy(b,2,6);
  assert.equal(boss.finaleLock.supportClaims.length,2);
  const before=body.maxHp*.4;body.hp=before;
  b.hit(injured,100,{source:lamp.id,execute:true,commitFinale:true,vanished:true});
  assert.equal(injured.hp,1);
  advance(b,l.start+7.1-FRAME);
  assert.ok(boss.hp>0&&injured.hp===1);
  assert.equal(b.events.filter(e=>e.type==='death').length,0);
  close(l.hits.reduce((s,beat)=>s+Number(beat.phase===0),0),2);
  advance(b,l.start+7.1);
  assert.equal(boss.hp,0);
  assert.equal(b.events.filter(e=>e.type==='death').length,2);
  assert.equal(b.events.find(e=>e.type==='planternVerdict').victims.length,2);
  advance(b,p.start+7.2);
  assert.equal(b.events.filter(e=>e.type==='death').length,2);
  assert.equal(b.events.find(e=>e.type==='soilVerdict').victims.length,0);
  assert.equal(late.hp,late.maxHp);assert.ok(!late.finaleLock);
  close(body.hp,before+body.maxHp*.40);
  close(statusOf(body,'barrier',b.time).capacity,body.maxHp);
  close(attackRate(body,b.time),1.8);
  assert.equal(plantSlot(lamp),'support');assert.equal(plantSlot(pot),'base');
});

test('canceling one support finale hands off its held lethal hit to the other lock',()=>{
  const b=make(),pot=place(b,FLOWER_POT,5),lamp=place(b,PLANTERN,5),target=enemy(b,5,6);
  b.start();advance(b,FRAME);
  b.hit(target,target.hp,{source:lamp.id,execute:true,vanished:true});
  b.applyStatus(pot,EFFECTS.stun(1));
  assert.equal(target.finaleLock.rite,lamp.skill.id);
  assert.equal(target.hp,1);
  b.applyStatus(lamp,EFFECTS.stun(1));
  assert.equal(target.hp,0);
  assert.equal(b.events.filter(e=>e.type==='death').length,1);
});
