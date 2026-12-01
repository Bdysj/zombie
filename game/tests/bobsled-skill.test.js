import assert from 'node:assert/strict';
import test from 'node:test';
import {BOBSLED,BOBSLED_STARS} from '../bobsled-skill.js';
import {cellX} from '../config.js';
import {Duel} from '../duel.js';
import {EFFECTS,statusOf} from '../statuses.js';

const FRAME=1/60,EPS=1e-8;
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<EPS,`expected ${expected}, received ${actual}`);
function reach(b,time){
 while(b.time+EPS<time)b.step(FRAME);
}
function duel(star,lane=4,col=6){
 const b=new Duel({ai:false,starter:false,team:'zombies'});
 const u=b.addUnit('zombies',BOBSLED,star,lane,col);
 b.start();
 return {b,u};
}
function dummy(b,lane,col,stats={}){
 return Object.assign(b.addUnit('plants','pea',1,lane,col),{hp:10000,maxHp:10000,damage:0,range:0,abilityId:'bite',...stats});
}

for(const [star,total,duration,cooldown,move,times] of [
 [1,2,1,5,1.3,[2]],[2,4,2,9,1.6,[2.5,1.5]],[3,7,3,15,2,[1.5,1.5,1.5,1.5,1]],
 [4,12,4.5,25,2.5,[4,5,3]],
]){
 test(`sled ${star} resolves each hit in range, then applies its stated haste and cooldown`,()=>{
  const {b,u}=duel(star),inside=dummy(b,4,4),otherRow=dummy(b,5,4),out=dummy(b,6,4),edge=dummy(b,4,0);
  b.step(FRAME);
  const cast=u.sledCast;
  close(cast.end-cast.start,duration);
  reach(b,cast.end-FRAME);
  const attacks=b.events.filter(e=>e.type==='hit'&&e.id===inside.id);
  assert.deepEqual(attacks.map(e=>Math.round(e.damageAmount/u.damage*100)),times.map(t=>t*100));
  assert.ok(Math.abs(inside.hp-(inside.maxHp-total*u.damage))<EPS);
  assert.ok(Math.abs(otherRow.hp-(otherRow.maxHp-(star===1?0:total*u.damage)))<EPS);
  assert.equal(out.hp,out.maxHp);
  assert.ok(Math.abs(edge.hp-(edge.maxHp-(star===4?total*u.damage:0)))<EPS);
  assert.deepEqual(b.statusFields,[]);
  if(star===1)close(statusOf(inside,'stun',attacks[0].at).until-attacks[0].at,.5);
  if(star===2){
   assert.equal(statusOf(inside,'slow',attacks[0].at).speedFactor,.7);
   close(statusOf(inside,'stun',attacks[1].at).until-attacks[1].at,1);
  }
  if(star>=3){
   const opposition=star===3?.30:.50;
   assert.equal(statusOf(inside,'corrosion',b.time).defenseReduction,opposition);
   close(statusOf(inside,'freeze',b.time).until-attacks.at(-1).at,star===3?2:3);
  }
  assert.equal(u.x,cellX(6));
  reach(b,cast.end);
  assert.equal(u.sledCast,undefined);
  close(u.sledReadyAt-b.time,cooldown);
  assert.equal(b.statuses.movementFactor(u),move);
  close(statusOf(u,'moveHaste',b.time).until-b.time,star+2);
 });
}

test('sled five locks all current plants, then executes them together through every defense',()=>{
 const {b,u}=duel(5);
 const boss=dummy(b,0,0,{invulnerable:true,hp:50000,maxHp:50000,shield:3000});
 const fragile=dummy(b,8,2,{hp:.4,maxHp:300});
 const lastStand=dummy(b,1,4,{hp:10,maxHp:300});
 const ally=b.addUnit('zombies','normal',1,4,2);
 Object.assign(ally,{damage:0,speed:0});
 b.applyStatus(boss,EFFECTS.barrier(10,{capacity:50000}));
 b.applyStatus(boss,EFFECTS.damageReduction(10,{reduction:1}));
 b.applyStatus(lastStand,EFFECTS.lastStand(10));
 b.step(FRAME);
 const c=u.sledCast;
 for(const plant of [boss,fragile,lastStand])assert.equal(plant.finaleLock?.rite,c.id);
 assert.equal(fragile.hp,1);
 assert.ok(!b.canAttack(boss)&&!b.canMove(boss));
 b.hit(fragile,2000,{source:u.id,execute:true,commitFinale:true,vanished:true});
 assert.equal(fragile.hp,1);
 const late=dummy(b,7,0);
 const verdictAt=c.start+6.5;
 reach(b,verdictAt-FRAME);
 assert.ok(!b.events.some(e=>e.type==='plantDeath'||e.type==='sledVerdict'));
 assert.equal(fragile.hp,1);
 const snapshot=JSON.parse(JSON.stringify(b.snapshot('zombies')));
 assert.equal(snapshot.units.find(s=>s.id===u.id).sledCast.start,c.start);
 reach(b,verdictAt);
 const verdicts=b.events.filter(e=>e.type==='sledVerdict');
 const deaths=b.events.filter(e=>e.type==='plantDeath');
 assert.equal(verdicts.length,1);
 close(verdicts[0].at,verdictAt);
 assert.deepEqual(deaths.map(e=>e.id),[boss.id,fragile.id,lastStand.id]);
 for(const death of deaths)close(death.at,verdictAt);
 assert.equal(late.hp,late.maxHp);
 assert.equal(ally.hp,ally.maxHp);
 assert.equal(b.units.filter(v=>v.type===BOBSLED).length,1);
 reach(b,c.end);
 assert.equal(u.sledCast,undefined);
 assert.equal(b.statuses.movementFactor(u),3);
 close(statusOf(u,'moveHaste',b.time).until-b.time,8);
 close(u.sledReadyAt-b.time,60);
 assert.equal(u.x,cellX(6));
});

test('interrupted sled verdict removes marks and releases deferred lethal damage exactly once',()=>{
 const {b,u}=duel(5),held=dummy(b,0,1,{hp:3}),protectedPlant=dummy(b,8,2,{hp:.3});
 b.step(FRAME);
 b.hit(held,100,{source:u.id,execute:true});
 assert.equal(held.hp,1);
 assert.equal(protectedPlant.hp,1);
 b.applyStatus(u,EFFECTS.stun(1));
 assert.equal(u.sledCast,undefined);
 assert.equal(held.hp,0);
 assert.equal(protectedPlant.hp,.3);
 assert.ok(!protectedPlant.finaleLock&&!statusOf(protectedPlant,'warMark',b.time));
 assert.equal(b.events.filter(e=>e.type==='plantDeath'&&e.id===held.id).length,1);
 assert.equal(b.events.filter(e=>e.type==='sledVerdict').length,0);
 b.hit(protectedPlant,.4);
 assert.equal(protectedPlant.hp,0);
 reach(b,BOBSLED_STARS[4].duration);
 assert.equal(b.events.filter(e=>e.type==='plantDeath'&&e.id===held.id).length,1);
});

test('sled crew losses persist through healing and disband after leaving a real ice field',()=>{
 const {b,u}=duel(1,4,5),target=dummy(b,4,2);
 b.statuses.field('slow',[{lane:4,col:5}],{source:101,duration:20});
 u.sledReadyAt=Infinity;
 b.step(FRAME);
 assert.equal(u.sledOnIce,true);
 assert.equal(b.statuses.movementFactor(u),1);
 b.hit(u,u.maxHp*.30,{damageMode:'fixed'});
 assert.equal(u.sledMembers,3);
 u.hp=u.maxHp;
 reach(b,2);
 assert.equal(u.sledMembers,3);
 assert.equal(u.sledDisbanded,true);
 assert.equal(b.events.filter(e=>e.type==='sledDisband').length,1);
 u.sledReadyAt=0;
 reach(b,9);
 assert.ok(target.hp<target.maxHp);
 assert.equal(b.events.filter(e=>e.type==='sledStart').length,0);
 assert.equal(b.units.filter(v=>v.type===BOBSLED).length,1);
});
