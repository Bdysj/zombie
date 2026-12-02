import assert from 'node:assert/strict';
import test from 'node:test';
import {Duel} from '../duel.js';
import {YETI,YETI_STARS,YETI_VERDICT} from '../yeti-skill.js';
import {EFFECTS,attackRate,statusOf} from '../statuses.js';

const FRAME=1/60,EPS=1e-8;
const close=(a,b)=>assert.ok(Math.abs(a-b)<EPS);
const advance=(b,time)=>{for(let i=0;i<600&&b.time+EPS<time;i++)b.step(FRAME);assert.ok(b.time+EPS>=time);};
const setup=(star,col=6)=>{const b=new Duel({team:'zombies',starter:false,ai:false}),u=b.addUnit('zombies',YETI,star,4,col);u.damage=100;b.start();return {b,u};};
const plant=(b,lane,col,extra={})=>Object.assign(b.addUnit('plants','pea',1,lane,col),{hp:10000,maxHp:10000,damage:0,range:0,abilityId:'bite',speed:0,...extra});

for(const [star,total,cooldown,duration] of [[1,200,5,1.2],[2,400,9,2.2],[3,700,15,3.2],[4,1200,25,5.2]]){
 test('yeti '+star+' star resolves the configured damage budget',()=>{
  const {b,u}=setup(star),focus=plant(b,4,4),side=plant(b,3,4),far=plant(b,1,4);
  b.step(FRAME);const c=u.yetiCast;assert.ok(c);close(c.end-c.start,duration);advance(b,c.end);
  close(focus.maxHp-focus.hp,total);if(star>=2)close(side.maxHp-side.hp,total);else assert.equal(side.hp,side.maxHp);assert.equal(far.hp,far.maxHp);
  assert.equal(u.yetiCast,undefined);close(u.yetiReadyAt-b.time,cooldown);
  if(star===1){assert.ok(statusOf(focus,'stun',b.time));assert.ok(statusOf(focus,'slow',b.time));}
  if(star>=2){
   const spec=YETI_STARS[star-1],boost=statusOf(u,'frenzy',b.time);
   close(boost.moveRate,spec.boost.moveRate);close(boost.until-b.time,spec.boost.time);
   close(b.damage(u),u.damage*(1+(spec.boost.attack??0)));
   close(statusOf(focus,'corrosion',b.time).defenseReduction,spec.armor);
  }
  if(star>=3)assert.ok(statusOf(focus,'freeze',b.time));
  if(star===3){const reduction=statusOf(u,'damageReduction',b.time);close(reduction.reduction,.4);close(reduction.until-c.start,5);}
  if(star===4){const barrier=statusOf(u,'barrier',b.time);close(barrier.capacity,u.maxHp*.8);close(barrier.until-b.time,8);}
 });
}
test('five star yeti budgets each damage phase and executes existing plants in the same frame at 7.4 seconds',()=>{
 const {b,u}=setup(5),boss=plant(b,0,0,{invulnerable:true,shield:30000}),weak=plant(b,8,2,{hp:.2}),normal=plant(b,4,3),small=plant(b,4,2,{hp:11});
 b.applyStatus(boss,EFFECTS.damageReduction(20,{reduction:1}));b.applyStatus(boss,EFFECTS.barrier(20,{capacity:50000}));
 b.step(FRAME);const c=u.yetiCast;assert.ok(boss.finaleLock);
 const late=plant(b,7,2);
 const priorDeaths=b.events.filter(e=>e.type==='plantDeath').length;b.hit(weak,1000,{source:u.id,execute:true,vanished:true,commitFinale:true,feedback:'otherVerdict'});assert.equal(weak.hp,1);
 const verdictAt=c.start+YETI_VERDICT;advance(b,verdictAt-FRAME);
 assert.equal(boss.hp,boss.maxHp);assert.equal(normal.hp,normal.maxHp-100);assert.equal(small.hp,1);
 for(const [index,amount] of [20,30,50].entries())close(c.phaseDamage[index][normal.id],amount);
 assert.equal(b.events.filter(e=>e.type==='plantDeath').length,priorDeaths);assert.ok(!b.events.some(e=>e.type==='yetiVerdict'));
 advance(b,verdictAt);const deaths=b.events.filter(e=>e.type==='plantDeath');
 assert.equal(deaths.length,4);for(const e of deaths)close(e.at,verdictAt);
 const verdict=b.events.find(e=>e.type==='yetiVerdict');close(verdict.referenceDamage,2000);
 const low=verdict.targets.find(t=>t.id===small.id);close(low.preDamage,10);close(low.finalDamage,1990);
 const number=b.events.find(e=>e.type==='damageNumber'&&e.feedback==='yetiVerdict'&&e.id===small.id);
 close(number.damageAmount,1);
 assert.equal(late.hp,late.maxHp);
 advance(b,c.end);assert.equal(attackRate(u,b.time),2.5);
 const ward=statusOf(u,'barrier',b.time);close(ward.capacity,u.maxHp*1.5);close(ward.until-b.time,10);
 const boost=statusOf(u,'frenzy',b.time);close(boost.moveRate,1.5);close(boost.until-b.time,8);
 assert.equal(b.damage(u),u.damage*3);close(u.yetiReadyAt-b.time,60);assert.equal(u.col,6);
});
test('interrupting yeti releases the lock and retains normal damage behavior',()=>{
 const {b,u}=setup(5),held=plant(b,4,2,{hp:2}),other=plant(b,4,1);b.step(FRAME);const c=u.yetiCast;b.hit(held,100,{source:u.id});assert.equal(held.hp,1);b.applyStatus(u,EFFECTS.stun(1));assert.equal(u.yetiCast,undefined);assert.equal(held.hp,0);assert.equal(other.finaleLock,undefined);advance(b,c.end);assert.ok(!b.events.some(e=>e.type==='yetiVerdict'));
});
test('yeti retreat remains a one-time native behavior',()=>{
 const {b,u}=setup(1,4),target=plant(b,4,4);u.hp=u.maxHp*.49;advance(b,.1);assert.equal(u.knockFlight?.kind,'almanacRetreat');advance(b,1.3);assert.equal(u.knockFlight,undefined);assert.equal(b.units.filter(x=>x.type===YETI).length,1);assert.equal(b.events.filter(e=>e.type==='almanacRetreatLaunch').length,1);assert.ok(target.hp<target.maxHp);
});
