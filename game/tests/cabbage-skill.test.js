import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {cellX} from '../config.js';
import {CABBAGE,CABBAGE_STARS,CABBAGE_VERDICT,cabbageInfo} from '../cabbage-skill.js';
import {attackRate,defenseFactor,EFFECTS,statusOf} from '../statuses.js';

const FRAME=1/120;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
function advance(b,end){
  while(b.time+1e-8<end)b.step(Math.min(FRAME,end-b.time));
}
function fixture(star){
  const b=new Duel({starter:false,ai:false,balance:{criticalRate:0,regularCriticalRate:0}});
  const u=b.addUnit('plants',CABBAGE,star,4,1);
  b.start();return {b,u};
}
function zombie(b,lane,col,type='normal'){
  const t=b.addUnit('zombies',type,1,lane,col);
  Object.assign(t,{hp:1e4,maxHp:1e4,speed:0,range:0,damage:0,cooldown:100,meleeReadyAt:100});
  return t;
}
const recorded=(b,t,feedback)=>b.events.filter(e=>e.id===t.id&&e.feedback===feedback&&['hit','damageNumber'].includes(e.type))
  .reduce((sum,e)=>sum+e.damageAmount,0);

for(const [star,cap] of [[1,2],[2,4],[3,7],[4,12]])test('cabbage rank '+star+' schedules each hit, caps overlap and stays in its rows',()=>{
  const {b,u}=fixture(star),primary=zombie(b,4,5),adjacent=zombie(b,5,5),outside=zombie(b,6,5);
  const s=CABBAGE_STARS[star-1];
  assert.equal(cabbageInfo(star).name,s.name);
  advance(b,FRAME);
  const cast=u.skill;
  advance(b,cast.start+cast.beats[0][0]-FRAME);
  assert.equal(primary.hp,primary.maxHp);
  advance(b,cast.start+cast.beats[0][0]);
  close(recorded(b,primary,'cabbageSkill'),u.damage*cast.beats[0][1]);
  advance(b,cast.start+s.duration);
  close(recorded(b,primary,'cabbageSkill'),cap*u.damage);
  close(recorded(b,adjacent,'cabbageSkill'),star>1?cap*u.damage:0);
  close(recorded(b,outside,'cabbageSkill'),0);
  close(defenseFactor(primary,b.time),1-(s.armor??0));
  assert.ok(statusOf(primary,'stun',b.time));
  if(s.haste){
    close(attackRate(u,b.time),1+s.haste);
    close(statusOf(u,'frenzy',b.time).until-b.time,s.buff);
  }
  close(u.cabbageReadyAt,cast.end+s.cooldown);
  close(u.x,cellX(1));
});

test('cabbage verdict uses actual early damage under the three caps, keeps one HP and executes once',()=>{
  const {b,u}=fixture(5),s=CABBAGE_STARS[4];
  const boss=zombie(b,0,5,'classic-dr-zomboss'),held=zombie(b,8,5),guard=zombie(b,3,6,'classic-buckethead');
  const weak=zombie(b,2,5);
  guard.hp=400;held.hp=weak.hp=3;boss.invulnerable=true;
  b.applyStatus(guard,EFFECTS.barrier(20,{capacity:500}));
  b.applyStatus(guard,EFFECTS.damageReduction(20,{reduction:.8}));
  b.applyStatus(guard,EFFECTS.lastStand(20));
  advance(b,FRAME);
  const c=u.skill,late=zombie(b,5,6);
  const hpGuard=guard.hp;
  assert.ok(!late.finaleLock);
  close(s.fall-s.hold,.3);
  b.hit(held,90,{source:u.id,execute:true,commitFinale:true,vanished:true});
  assert.equal(held.hp,1);
  for(const [at,cap] of [[3.40,.20],[4.60,.50],[5.57,1]]){
    advance(b,c.start+at);
    close(recorded(b,guard,'cabbagePrelude'),c.power*cap);
    close(c.contacts[guard.id].actual,c.power*cap);
    close(guard.hp,hpGuard-c.power*cap);
    assert.equal(held.hp,1);
    assert.equal(weak.hp,1);
    assert.equal(b.events.filter(e=>e.type==='death').length,0);
  }
  assert.equal(statusOf(guard,'barrier',b.time).capacity,500);
  assert.equal(late.hp,late.maxHp);
  advance(b,c.start+s.verdict-FRAME);
  assert.ok(boss.hp>0&&c.resolved!==true);
  advance(b,c.start+s.verdict);
  const verdict=b.events.find(e=>e.type===CABBAGE_VERDICT);
  close(verdict.at-c.start,7);
  close(verdict.victims.find(t=>t.id===boss.id).requested,boss.maxHp);
  close(verdict.victims.find(t=>t.id===weak.id).requested,c.power*20-2);
  close(recorded(b,weak,CABBAGE_VERDICT),1);
  assert.deepEqual(b.events.filter(e=>e.type==='death').map(e=>e.id).sort(),[boss,held,guard,weak].map(t=>t.id).sort());
  assert.equal(late.hp,late.maxHp);

  const basic=zombie(b,4,4);
  advance(b,c.end);
  close(attackRate(u,b.time),2.5);
  close(u.cabbageBoostUntil-b.time,8);
  advance(b,c.end+1.35);
  const shot=b.events.find(e=>e.type==='cabbageImpact'&&e.style==='jade');
  assert.ok(shot);
  assert.ok(basic.hp<=basic.maxHp-u.damage*2+1e-7);
});

test('cabbage interruption retains real damage and settles deferred lethals',()=>{
  const {b,u}=fixture(5),low=zombie(b,4,3),high=zombie(b,7,5);
  low.hp=1.5;
  advance(b,FRAME);
  const cast=u.skill;
  advance(b,cast.start+3);
  const damaged=high.hp;
  assert.ok(damaged<high.maxHp&&low.hp===1);
  b.applyStatus(u,EFFECTS.stun(1));
  assert.equal(low.hp,0);
  assert.equal(high.hp,damaged);
  assert.ok(!high.finaleLock);
  advance(b,cast.start+7.2);
  assert.ok(!b.events.some(e=>e.type===CABBAGE_VERDICT));
});
