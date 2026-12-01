import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {BalanceRules} from '../balance.js';
import {RULES,cellX} from '../config.js';
import {abilityInfo} from '../abilities.js';
import {SPIKE_PLANTS,SPIKE_STARS,SPIKEWEED,SPIKEROCK} from '../spike-skills.js';
import {attackRate,statusOf} from '../statuses.js';

const dt=1/120;
const advance=(b,seconds)=>{for(let i=0;i<Math.round(seconds/dt);i++)b.step(dt);};
const until=(b,t)=>{while(b.time+dt/2<t)b.step(dt);};
const approx=(value,want)=>assert.ok(Math.abs(value-want)<1e-6,`${value} ≠ ${want}`);
function duel(kind,star,balance){
 const b=new Duel({starter:false,ai:false,balance});
 b.start();
 const caster=b.addUnit('plants',kind,star,4,3);
 caster.cooldown=100;
 return [b,caster];
}
function victim(b,lane,col,type='normal',star=1){
 const u=b.addUnit('zombies',type,star,lane,col);
 Object.assign(u,{hp:20000,maxHp:20000,cooldown:100,speed:0,damage:0});
 return u;
}

for(const kind of SPIKE_PLANTS){
 test(kind+' uses the configured range, armor break, damage budgets and cooldown for ranks one through four',()=>{
  const balance=new BalanceRules({attackBase:30,directScale:3,criticalRate:100,bleedScale:10});
  for(let star=1;star<=4;star++){
   const [b,u]=duel(kind,star,balance),s=SPIKE_STARS[kind][star-1];
   const inside=victim(b,star>=3?3:4,4),rear=victim(b,4,2);
   const outside=victim(b,star>=3?1:2,4),air=victim(b,4,4);
   b.applyStatus(air,{kind:'weightless',duration:20});
   b.applyStatus(u,{kind:'afterimage',duration:10});
   advance(b,dt);
   const c=u.skill;
   assert.equal(c.star,star);
   assert.equal(abilityInfo(kind,star,balance).name,s.name);
   assert.equal(b.move('plants',u.id,5,2).ok,false);
   assert.equal(u.spikeReadyAt,c.start+s.cooldown);
   until(b,c.end+(s.bleed??0)+.06);
   const budget=balance.attackValue(s.base)*[2,4,7,12][star-1];
   approx(inside.maxHp-inside.hp,budget);
   approx(rear.maxHp-rear.hp,budget);
   approx(outside.maxHp-outside.hp,0);
   approx(air.maxHp-air.hp,0);
   assert.equal(b.events.filter(e=>e.type==='spikeStart').length,1);
   assert.ok(b.events.some(e=>e.type==='statusStart'&&e.status==='corrosion'&&e.id===inside.id));
   assert.deepEqual([u.x,u.lane,u.col],[cellX(3),4,3]);
  }
 });

 test(kind+' protects all original targets until the synchronous verdict and applies its recovery buff',()=>{
  const [b,u]=duel(kind,5),s=SPIKE_STARS[kind][4];
  const boss=victim(b,0,6,'classic-dr-zomboss',5),other=victim(b,RULES.lanes-1,0,'shield');
  other.hp=.4;
  advance(b,dt);
  const c=u.skill;
  assert.equal(other.hp,1);
  assert.equal(c.targets.length,2);
  assert.equal(b.canMove(boss),false);
  assert.ok(!b.canAttack(boss));
  b.applyStatus(boss,{kind:'barrier',capacity:99999,duration:20});
  b.applyStatus(boss,{kind:'damageReduction',reduction:.99,duration:20});
  b.hit(other,500,{execute:true,commitFinale:true,vanished:true,source:u.id,feedback:'anotherVerdict'});
  const late=victim(b,4,5);
  until(b,c.start+s.verdict-dt);
  assert.equal(other.hp,1);
  assert.ok(boss.hp>0);
  assert.equal(b.events.filter(e=>e.type==='death').length,0);
  until(b,c.start+s.verdict);
  assert.equal(boss.hp,0);
  assert.equal(other.hp,0);
  assert.equal(late.hp,late.maxHp);
  const deaths=b.events.filter(e=>e.type==='death');
  assert.equal(deaths.length,2);
  for(const e of deaths)approx(e.at,c.start+s.verdict);
  assert.equal(u.skill,c);
  until(b,c.end);
  assert.equal(u.skill,null);
  if(kind===SPIKEWEED){
   assert.equal(attackRate(u,b.time),3);
   approx(statusOf(u,'frenzy',b.time).until,b.time+8);
  }else{
   const shield=statusOf(u,'barrier',b.time);
   approx(shield.capacity,u.maxHp*1.5);
   approx(shield.until,b.time+10);
  }
 });

 test(kind+' releases deferred lethal damage and unlocks surviving targets when interrupted',()=>{
  const [b,u]=duel(kind,5),a=victim(b,4,5),d=victim(b,2,4);
  advance(b,dt);
  b.hit(a,a.hp+500,{source:u.id});
  b.applyStatus(u,{kind:'stun',duration:2});
  assert.equal(u.skill,null);
  assert.equal(a.hp,0);
  assert.equal(d.hp,d.maxHp);
  assert.equal(d.finaleLock,undefined);
  assert.equal(statusOf(d,'corrosion',b.time),undefined);
  assert.equal(b.canMove(d),true);
  assert.equal(b.events.filter(e=>e.type==='spikeVerdict').length,0);
  assert.equal(b.events.filter(e=>e.type==='death'&&e.id===a.id).length,1);
 });
}

test('Iron counterattack and returning spears share the sevenfold damage cap',()=>{
 const [b,u]=duel(SPIKEROCK,3),s=SPIKE_STARS[SPIKEROCK][2],a=victim(b,4,4);
 advance(b,dt);
 const start=u.skill.start;
 b.hit(u,500,{source:a.id,sourceTeam:'zombies'});
 approx(u.maxHp-u.hp,200);
 advance(b,.18);
 assert.ok(b.events.some(e=>e.type==='spikeReflect'&&e.targets[0].id===a.id));
 until(b,start+s.duration+.1);
 approx(a.maxHp-a.hp,s.base*7);
 assert.equal(b.statuses.damageFactor(u,b.time),.40);
 until(b,start+s.buffTime+.1);
 assert.equal(b.statuses.damageFactor(u,b.time),1);
});

test('Thorn seeds spread from initial hosts to new nearby targets',()=>{
 const [b,u]=duel(SPIKEWEED,3);
 const t=victim(b,4,4);
 advance(b,.76);
 assert.ok(u.skill.infected.includes(t.id));
 const late=victim(b,5,4);
 advance(b,.42);
 assert.ok(u.skill.links.some(link=>link.from.id===t.id&&link.to.id===late.id));
 assert.equal(b.statuses.movementFactor(late),.60);
});
