import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {BalanceRules} from '../balance.js';
import {abilityInfo} from '../abilities.js';
import {PUMPKIN,PUMPKIN_ARMOR,PUMPKIN_STARS,PUMPKIN_VERDICT,pumpkinCompanion} from '../pumpkin-skill.js';
import {statusOf} from '../statuses.js';

const dt=1/120;
function until(b,time){while(b.time+dt/2<time)b.step(dt);}
function approx(a,b){assert.ok(Math.abs(a-b)<1e-6,`${a} ≠ ${b}`);}
function duel(star,balance){
 const b=new Duel({starter:false,ai:false,balance});
 const shell=b.addUnit('plants',PUMPKIN,star,4,1);
 const host=plant(b,4,1),ally=plant(b,5,2),remote=plant(b,0,6);
 b.start();
 return {b,shell,host,ally,remote};
}
function plant(b,row,col){
 const u=b.addUnit('plants','pea',1,row,col);
 u.cooldown=100;
 return u;
}
function enemy(b,row=4,col=2,type='normal'){
 const u=b.addUnit('zombies',type,1,row,col);
 Object.assign(u,{hp:10000,maxHp:10000,speed:0,damage:0,cooldown:100,meleeReadyAt:100});
 return u;
}
const ward=u=>u.statuses.find(a=>a.feedback===PUMPKIN_ARMOR);

test('Pumpkin can be planted before or after its host, and its layer merges and moves independently',()=>{
 const b=new Duel({starter:false,ai:false});
 b.economy.plants=100;
 const place=(unit,star,row,col)=>{
  b.shops.plants[0]={unit,star};return b.place('plants',0,row,col);
 };
 const first=place('pea',1,4,1),over=place(PUMPKIN,1,4,1);
 const other=place(PUMPKIN,1,5,0),behind=place('classic-tallnut',1,5,0);
 assert.ok(first.ok&&over.ok&&other.ok&&behind.ok);
 assert.ok(!place(PUMPKIN,2,4,1).ok);
 assert.ok(!place('nut',1,4,1).ok);
 const merge=place(PUMPKIN,1,4,1);
 assert.equal(merge.id,over.id);
 const a=b.units.find(u=>u.id===first.id),p=b.units.find(u=>u.id===over.id);
 assert.equal(a.star,1);assert.equal(p.star,2);
 assert.equal(pumpkinCompanion(b,a),null);
 b.step(1.5);
 assert.equal(pumpkinCompanion(b,a),p);
 assert.ok(b.move('plants',a.id,5,2).ok);
 assert.equal(p.col,1);
 assert.ok(b.move('plants',p.id,5,2).ok);
 assert.equal(pumpkinCompanion(b,a),p);
});

test('Incoming damage consumes the temporary ward, then independent shell health and then host health',()=>{
 const {b,shell,host}=duel(1),t=enemy(b);
 b.step(dt);
 const armor=ward(host),limit=host.maxHp*.20;
 assert.ok(armor);assert.equal(armor.capacity,limit);
 const context=b.attackContext(t,true);
 assert.ok(b.targets(context).includes(host));
 assert.ok(!b.targets(context).includes(shell));
 b.hit(host,limit/2,{source:t.id});
 assert.equal(ward(host).capacity,limit/2);
 assert.equal(shell.hp,shell.maxHp);assert.equal(host.hp,host.maxHp);
 b.hit(host,limit/2+shell.hp+31,{source:t.id});
 assert.ok(!ward(host));
 assert.equal(shell.hp,0);assert.equal(host.hp,host.maxHp-31);
 assert.equal(b.events.filter(e=>e.type==='plantDeath').length,1);
 assert.equal(shell.skill,null);
});

for(const star of [1,2,3,4]){
 test(`Rank ${star} starts its own shield and bounds damage including reflection`,()=>{
  const balance=new BalanceRules({attackBase:30,directScale:3,criticalRate:100});
  const {b,shell,host,ally,remote}=duel(star,balance),t=enemy(b),extra=enemy(b,5,2);
  const s=PUMPKIN_STARS[star-1];
  b.step(dt);
  const c=shell.skill,issued=ward(host);
  assert.equal(c.star,star);
  assert.equal(abilityInfo(PUMPKIN,star,balance).name,s.name);
  assert.ok(!b.move('plants',shell.id,6,1).ok);
  approx(shell.pumpkinReadyAt,c.start+s.cooldown);
  approx(issued.capacity,host.maxHp*s.shield);
  approx(issued.until,c.end+s.after);
  assert.equal(Boolean(ward(ally)),star>=2);
  assert.equal(ward(remote),undefined);
  const spent=issued.capacity*.57;
  b.hit(host,spent,{source:t.id,damageMode:'fixed'});
  const left=issued.capacity;
  until(b,c.end+dt);
  assert.equal(shell.skill,null);
  approx(ward(host).capacity,left);
  approx(t.maxHp-t.hp,balance.attackValue(s.base)*[2,4,7,12][star-1]);
  approx(extra.maxHp-extra.hp,star>1?t.maxHp-t.hp:0);
  assert.ok(b.events.some(e=>e.type==='pumpkinReflect'));
  if(s.stun)assert.ok(statusOf(t,'stun',b.time));
  if(s.fear)assert.equal(statusOf(t,'corrosion',b.time).defenseReduction,s.armor);
  assert.equal(shell.damage,0);
  until(b,c.end+s.after+.02);
  assert.equal(ward(host),undefined);
 });
}

test('Overlapping Pumpkin wards share one capacity slot and never add their values',()=>{
 const {b,host}=duel(2),t=enemy(b);
 const other=b.addUnit('plants',PUMPKIN,3,4,0);
 b.step(dt);
 assert.equal(host.statuses.filter(a=>a.feedback===PUMPKIN_ARMOR).length,1);
 assert.equal(ward(host).capacity,host.maxHp*.50);
 assert.equal(ward(host).source,other.id);
 b.hit(host,10,{source:t.id,damageMode:'fixed'});
 const amount=ward(host).capacity;
 until(b,3.1);
 assert.equal(ward(host).capacity,amount);
});

test('The seventh-second verdict bypasses Boss defenses, excludes new enemies and retains the remaining wards',()=>{
 const {b,shell,host,ally,remote}=duel(5);
 const boss=enemy(b,0,6,'classic-dr-zomboss'),weak=enemy(b,4,0,'shield');
 weak.hp=.4;
 b.applyStatus(boss,{kind:'barrier',capacity:3e4,duration:20});
 b.applyStatus(boss,{kind:'damageReduction',reduction:.99,duration:20});
 b.step(dt);
 const c=shell.skill;
 for(const p of [shell,host,ally,remote])assert.equal(ward(p).capacity,p.maxHp);
 assert.equal(weak.hp,1);
 assert.equal(boss.finaleLock.mark,PUMPKIN_VERDICT);
 assert.ok(!b.canMove(boss)&&!b.canAttack(boss));
 b.hit(weak,500,{source:host.id,execute:true,commitFinale:true,vanished:true,feedback:'otherVerdict'});
 b.hit(host,70,{source:boss.id,damageMode:'fixed'});
 const late=enemy(b,8,6);
 until(b,c.start+7-dt);
 assert.equal(weak.hp,1);assert.equal(boss.hp,boss.maxHp);
 until(b,c.start+7);
 const deaths=b.events.filter(e=>e.type==='death');
 assert.equal(deaths.length,2);
 for(const e of deaths)approx(e.at,c.start+7);
 assert.equal(late.hp,late.maxHp);
 until(b,c.end+dt);
 assert.equal(ward(host).capacity,host.maxHp-70);
 approx(ward(host).until,c.end+10);
});

test('Destroying the Pumpkin cancels judgment, settles deferred deaths and preserves the spent ward',()=>{
 const {b,shell,host}=duel(5),weak=enemy(b),safe=enemy(b,5,0);
 b.step(dt);
 b.hit(host,50,{source:weak.id});
 b.hit(weak,weak.hp+20,{source:host.id});
 b.hit(shell,10e3,{source:safe.id,execute:true});
 assert.equal(weak.hp,0);
 assert.equal(safe.finaleLock,undefined);
 assert.equal(shell.hp,0);assert.equal(shell.skill,null);
 assert.equal(ward(host).capacity,host.maxHp-50);
 approx(ward(host).until,b.time+10);
 assert.equal(b.events.filter(e=>e.type==='pumpkinVerdict').length,0);
});
