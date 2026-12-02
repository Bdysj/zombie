import assert from 'node:assert/strict';
import test from 'node:test';
import {Duel} from '../duel.js';
import {EFFECTS,attackRate,statusOf} from '../statuses.js';
import {GARLIC,GARLIC_BASE,GARLIC_STARS,GARLIC_VERDICT} from '../garlic-skill.js';
import {RULES,cellX} from '../config.js';
import {lockFinale,releaseFinale} from '../finale-lock.js';

const FRAME=1/60,EPS=1e-8;
const close=(a,b)=>assert.ok(Math.abs(a-b)<EPS,`expected ${b}, received ${a}`);
function reach(b,time){
 while((b.phase==='prep'?b.garlicTime:b.time)+EPS<time)b.step(Math.min(FRAME,time-(b.phase==='prep'?b.garlicTime:b.time)));
}
const match=()=>new Duel({ai:false,starter:false});
function enemy(b,lane,col,kind='normal',extra={}){
 return Object.assign(b.addUnit('zombies',kind,1,lane,col),{hp:10000,maxHp:10000,speed:0,damage:0,range:0,cooldown:100,...extra});
}
function plant(b,star,lane=4,col=1){
 b.shops.plants[0]={unit:GARLIC,star};
 const placed=b.place('plants',0,lane,col);
 assert.ok(placed.ok,placed.message);
 return b.units.find(u=>u.id===placed.id);
}

test('successful deployment creates one independent cast and failed deployment spends nothing',()=>{
 const b=match();
 b.start();
 b.shops.plants[0]={unit:GARLIC,star:1};
 const before=b.economy.plants;
 const farCol=RULES.cols-1;
 assert.equal(b.place('plants',0,4,RULES.cols).ok,false);
 assert.equal(b.economy.plants,before);
 assert.deepEqual(b.garlicCasts,[]);
 const u=plant(b,1,4,farCol),cast=b.garlicCasts[0];
 assert.equal(cast.start,b.time);
 assert.equal(cast.x,cellX(farCol));
 assert.equal(b.move('plants',u.id,2,2).ok,false);
 const saved=JSON.parse(JSON.stringify(b.snapshot('plants')));
 assert.equal(saved.garlicCasts[0].id,cast.id);
 reach(b,2.5);
 assert.equal(b.events.filter(e=>e.type==='garlicStart').length,1);
 assert.equal(b.events.filter(e=>e.type==='garlicSpent').length,1);
 assert.equal(b.garlicCasts.length,0);
 const replacement=plant(b,1);
 assert.notEqual(replacement.id,u.id);
});

test('prep placement starts once on entering combat',()=>{
 const b=match(),u=plant(b,2);
 b.step(4);
 assert.equal(b.phase,'prep');
 assert.equal(b.garlicCasts.length,0);
 assert.equal(b.events.filter(e=>e.type==='garlicSpent').length,1);
 b.start();
 assert.equal(b.events.filter(e=>e.type==='garlicStart').length,1);
 assert.ok(!b.units.includes(u));
});

test('garlic reroutes ground zombies once, reserves legal adjacent cells, and leaves flyers on their original lanes',()=>{
 const b=match();
 b.start();
 const u=plant(b,2);
 const redirect=enemy(b,4,1,'normal',{x:cellX(1)+.72});
 enemy(b,3,1);
 const flyer=enemy(b,4,0,'classic-balloon-zombie');
 const blocked=enemy(b,4,2);
 enemy(b,3,2);enemy(b,5,2);
 reach(b,.87);
 assert.equal(redirect.knockFlight?.toLane,5);
 assert.equal(blocked.knockFlight,undefined);
 assert.equal(flyer.knockFlight,undefined);
 assert.equal(statusOf(redirect,'fear',b.time).until-statusOf(redirect,'fear',b.time).started,1.5);
 close(attackRate(redirect,b.time),.7);
 reach(b,2.1);
 assert.equal(flyer.lane,4);
 assert.equal(redirect.lane,5);
 assert.equal(b.events.filter(e=>e.type==='garlicFleeLaunch'&&e.id===redirect.id&&e.source===u.id).length,1);
});

for(const [star,limit] of [[1,2],[2,4],[3,7],[4,12]]){
 test(`star ${star} keeps fixed damage and effects within its configured area`,()=>{
  const b=match();
  b.start();
  const inside=enemy(b,4,star===4?6:2),outside=enemy(b,6,2);
  b.applyStatus(inside,EFFECTS.bind(12));
  const u=plant(b,star),cast=b.garlicCasts[0],s=GARLIC_STARS[star-1];
  u.damage=99999;
  reach(b,(s.contact??s.beats[0])+.017);
  const hit=b.events.find(e=>e.type==='hit'&&e.source===u.id&&e.id===inside.id);
  assert.ok(hit);
  const control=statusOf(inside,star===1?'stun':'fear',b.time);
  close(control.until-control.started,s.fear??s.stun);
  reach(b,s.duration);
  close(inside.maxHp-inside.hp,limit*GARLIC_BASE);
  assert.equal(outside.hp,outside.maxHp);
  close(cast.hits[inside.id],limit*GARLIC_BASE);
  assert.ok(!b.units.includes(u));
  if(star!==1){
   const slow=statusOf(inside,'attackSlow',b.time);
   close(slow.attackRate,s.slow);close(slow.until-slow.started,s.slowTime);
  }
  if(star===2)assert.equal(b.events.filter(e=>e.style==='clove').length,6);
 });
}

test('the fourth star still covers three full lanes when planted at the board edge',()=>{
 const b=match();
 b.start();
 const near=enemy(b,2,6),far=enemy(b,3,3);
 b.applyStatus(near,EFFECTS.bind(10));
 plant(b,4,0,1);
 reach(b,4.5);
 close(near.maxHp-near.hp,12*GARLIC_BASE);
 assert.equal(far.hp,far.maxHp);
});

test('third star sends twelve bubbles and passes the mark to a nearby later arrival only inside its area',()=>{
 const b=match();
 b.start();
 const initial=enemy(b,4,2);
 b.applyStatus(initial,EFFECTS.bind(6));
 plant(b,3);
 reach(b,.82);
 const cast=b.garlicCasts[0];
 assert.equal(cast.bubbles.length,12);
 close(initial.maxHp-initial.hp,3*GARLIC_BASE);
 const arrival=enemy(b,3,2),outside=enemy(b,2,2);
 b.applyStatus(arrival,EFFECTS.bind(6));
 reach(b,1.19);
 assert.deepEqual(cast.links.map(link=>[link.from,link.to]),[[initial.id,arrival.id]]);
 reach(b,2.72);
 close(arrival.maxHp-arrival.hp,7*GARLIC_BASE);
 assert.equal(outside.hp,outside.maxHp);
});

test('a lost garlic body leaves its cast running to the original scheduled end',()=>{
 const b=match();
 b.start();
 const t=enemy(b,4,2);
 b.applyStatus(t,EFFECTS.bind(5));
 const u=plant(b,4);
 b.hit(u,u.hp,{source:t.id,execute:true});
 assert.equal(u.hp,0);
 reach(b,4.4);
 assert.equal(b.garlicCasts.length,1);
 close(t.maxHp-t.hp,12*GARLIC_BASE);
 reach(b,4.5);
 assert.equal(b.garlicCasts.length,0);
 assert.equal(b.events.filter(e=>e.type==='plantDeath'&&e.id===u.id).length,1);
});

test('fifth star claims current targets through other finishers, executes at 6.5 seconds and vacates at 7.5',()=>{
 const b=match();
 b.start();
 const boss=enemy(b,0,5,'classic-dr-zomboss',{invulnerable:true,shield:10000});
 const frail=enemy(b,6,6,'normal',{hp:.17}),overlap=enemy(b,1,6);
 const former={id:b.nextId++,source:20,team:'plants',mark:'otherFinale',minimumHealth:true};
 lockFinale(b,former,[overlap]);
 b.applyStatus(boss,EFFECTS.barrier(12,{capacity:20000}));
 const u=plant(b,5),cast=b.garlicCasts[0];
 assert.equal(frail.hp,1);
 assert.ok(!b.canAttack(boss));
 releaseFinale(b,former,{feedback:'otherFinale'});
 assert.equal(overlap.hp,overlap.maxHp);
 b.hit(frail,900000,{source:u.id,commitFinale:true,execute:true,feedback:'doomConsume',vanished:true});
 assert.equal(frail.hp,1);
 const newcomer=enemy(b,8,4);
 reach(b,6.5-FRAME);
 assert.equal(b.events.filter(e=>e.type==='death').length,0);
 assert.equal(overlap.finaleLock.rite,cast.id);
 reach(b,6.5);
 assert.equal(b.events.find(e=>e.type===GARLIC_VERDICT).victims.length,3);
 for(const t of [boss,frail,overlap])assert.equal(t.hp,0);
 assert.equal(newcomer.hp,newcomer.maxHp);
 assert.equal(newcomer.finaleLock,undefined);
 assert.ok(b.units.includes(u));
 assert.equal(b.placementBlockers({team:'plants'},4,1).length,1);
 reach(b,7.5);
 close(b.events.find(e=>e.type==='garlicSpent').at,7.5);
 assert.ok(!b.units.includes(u));
 assert.equal(b.garlicCasts.length,0);
 assert.equal(b.placementBlockers({team:'plants'},4,1).length,0);
});

test('garlic planted during prep starts immediately, advances on the prep clock, and never repeats at combat start',()=>{
 const b=match();
 const u=plant(b,1);
 const cast=b.garlicCasts[0];
 close(cast.start,0);
 assert.equal(b.phase,'prep');
 reach(b,.45);
 assert.equal(b.events.filter(e=>e.type==='garlicStart').length,1);
 assert.equal(b.events.filter(e=>e.type==='garlicSpent').length,0);
 assert.ok(b.garlicCasts.includes(cast));
 b.start();
 assert.equal(b.garlicCasts.filter(item=>item.id===cast.id).length,1);
 assert.equal(b.events.filter(e=>e.type==='garlicStart').length,1);
 reach(b,1.02);
 assert.equal(b.events.filter(e=>e.type==='garlicSpent').length,1);
 assert.equal(b.garlicCasts.length,0);
 assert.equal(b.units.includes(u),false);
});
