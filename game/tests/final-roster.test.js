import assert from 'node:assert/strict';
import test from 'node:test';
import {Duel} from '../duel.js';
import {cellX} from '../config.js';
import {BalanceRules} from '../balance.js';
import {EFFECTS,statusOf} from '../statuses.js';
import {FINAL_ROSTER,PINK,ARCADE,LADDER,CATAPULT,GIANT,MECH,ROSTER_VERDICT} from '../final-roster-cards.js';

function advance(b,seconds){
 for(let t=0;t+1e-8<seconds;t+=1/60)b.step(Math.min(1/60,seconds-t));
}
function place(b,kind,lane,col,star=1){
 const team=Object.hasOwn(FINAL_ROSTER,kind)||kind==='normal'?'zombies':'plants';
 return Object.assign(b.addUnit(team,kind,star,lane,col),{cooldown:40,speed:0,hp:10000,maxHp:10000});
}
function fixture(kind,star,opts={}){
 const b=new Duel({team:'zombies',starter:false,ai:false,balance:opts.balance});
 const u=place(b,kind,opts.lane??4,opts.col??6,star);
 b.start();
 return {b,u};
}
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} ≠ ${expected}`);

for(const [kind,ranks] of Object.entries(FINAL_ROSTER)){
 test(kind+' previews every rank and resolves its pinned timeline',()=>{
  for(const [i,s] of ranks.entries()){
   const b=new Duel({starter:false,ai:false});
   b.configureLab({kind,star:i+1,catalog:'zombies'});
   const u=b.demoHost;
   advance(b,.04);
   const cast=u.rosterCast;
   assert.ok(cast,kind+' '+(i+1));
   advance(b,s.duration+.10);
   const find=type=>b.events.filter(e=>e.type===type&&e.castId===cast.id);
   assert.equal(find('rosterStart').length,1);
   assert.equal(find('rosterEnd').length,1);
   assert.equal(find('rosterCancel').length,0);
   if(i===4){
    assert.ok(find(ROSTER_VERDICT)[0].targets.length);
    close(find(ROSTER_VERDICT)[0].at-cast.start,s.verdict);
    assert.ok(find(ROSTER_VERDICT)[0].shake>0);
   }else{
    assert.equal(find('rosterImpact').length,s.hits.length);
    assert.ok(find('rosterContact').length);
   }
   close(u.rosterReadyAt,find('rosterEnd')[0].at+s.cooldown);
  }
 });
}

test('standard strikes sum to each rank cap even with global criticals and afterimages',()=>{
 const balance=new BalanceRules({criticalRate:100,criticalMultiplier:3,directScale:1.4,burnScale:4});
 for(const kind of [PINK,ARCADE,LADDER,GIANT,MECH]){
  for(let star=1;star<=4;star++){
   const {b,u}=fixture(kind,star,{balance});
   const target=place(b,'pea',4,5);
   b.criticalRandom=()=>0;
   b.applyStatus(u,EFFECTS.afterimage(20,{damagePerSecond:1}));
   const spec=FINAL_ROSTER[kind][star-1];
   advance(b,1/60);
   const cast=u.rosterCast;
   assert.ok(cast);
   const remaining=kind===MECH&&star<3?6.1:spec.duration;
   advance(b,remaining);
   const budget=[2,4,7,12][star-1]*u.damage;
   close(cast.damaged.get(target.id),budget);
   close(target.maxHp-target.hp,budget);
   assert.ok(target.maxHp-target.hp<=budget+1e-7);
   assert.ok(!b.events.some(e=>e.type==='echoStrike'));
  }
 }
});

test('catapult targets the farthest cell and the second rebound keeps the skill damage cap reachable',()=>{
 const {b,u}=fixture(CATAPULT,3);
 const far=place(b,'pea',4,0),middle=place(b,'pea',4,1),near=place(b,'pea',4,5),third=place(b,'pea',5,1);
 advance(b,3.2);
 assert.deepEqual(b.events.filter(e=>e.type==='rosterImpact').map(e=>[e.lane,e.x]),[[4,cellX(0)],[4,cellX(1)],[5,cellX(1)]]);
 close(middle.maxHp-middle.hp,7*u.damage);
 close(far.maxHp-far.hp,5*u.damage);
 close(third.maxHp-third.hp,4*u.damage);
 close(near.hp,near.maxHp);
 assert.ok(statusOf(middle,'stun',b.time));
});

test('ladder shares its one crossing with the armor and rebounds from a tall obstacle',()=>{
 for(const obstacle of ['pea','classic-tallnut']){
  const {b,u}=fixture(LADDER,2);
  place(b,obstacle,4,4);
  advance(b,1.50);
  assert.equal(u.col,obstacle==='pea'?3:6);
  assert.equal(u.direction,obstacle==='pea'?1:-1);
  assert.equal(u.shield,obstacle==='pea'?0:70);
 }
});

test('five-star range, invulnerable boss execution, and delayed external lethal damage',()=>{
 for(const [kind,safe] of [[PINK,true],[ARCADE,true],[LADDER,true],[CATAPULT,false],[GIANT,true],[MECH,false]]){
  const {b,u}=fixture(kind,5);
  const target=place(b,'pea',4,4),edge=place(b,'pea',0,0);
  target.shield=10000;target.invulnerable=true;
  advance(b,1/60);
  const cast=u.rosterCast;
  const spec=FINAL_ROSTER[kind][4];
  assert.equal(target.finaleLock?.rite,cast.id);
  assert.equal(Boolean(edge.finaleLock),!safe);
  target.invulnerable=false;
  b.hit(target,100000,{execute:true,commitFinale:true,feedback:'otherVerdict'});
  assert.equal(target.hp,1);
  target.invulnerable=true;
  advance(b,spec.verdict-.02);
  assert.equal(target.hp,1);
  advance(b,.03);
  assert.equal(Boolean(b.units.includes(edge)),safe);
  assert.equal(target.hp,0);
  assert.equal(b.events.filter(e=>e.type==='plantDeath'&&e.id===target.id).length,1);
 }
});

test('interrupting an execution releases all marks and settles pending fatal damage once',()=>{
 const {b,u}=fixture(MECH,5);
 const pending=place(b,'pea',4,3),survivor=place(b,'pea',3,3);
 advance(b,.1);
 b.hit(pending,100000,{execute:true});
 assert.equal(pending.hp,1);
 b.applyStatus(u,EFFECTS.stun(1));
 assert.equal(u.rosterCast,undefined);
 assert.equal(survivor.finaleLock,undefined);
 assert.equal(pending.hp,0);
 assert.equal(b.events.filter(e=>e.type==='plantDeath'&&e.id===pending.id).length,1);
 assert.equal(b.events.filter(e=>e.type===ROSTER_VERDICT).length,0);
});

test('active casts lock manual arrangement until the cast finishes',()=>{
 for(const [kind,ranks] of Object.entries(FINAL_ROSTER)){
  for(const star of [4,5]){
   const {b,u}=fixture(kind,star);
   place(b,'pea',4,5);
   advance(b,.04);
   assert.ok(u.rosterCast,kind);
   const previousCoin=b.economy.zombies;
   b.shops.zombies[0]={unit:kind,star};
   assert.equal(b.move('zombies',u.id,3,5).ok,false,kind);
   assert.equal(b.enchant('zombies',u.id,'pea').ok,false,kind);
   if(star===4)assert.equal(b.place('zombies',0,u.lane,u.col).ok,false,kind);
   assert.equal(b.economy.zombies,previousCoin);
   advance(b,ranks[star-1].duration);
   assert.equal(b.move('zombies',u.id,3,5).ok,true,kind);
  }
 }
});
