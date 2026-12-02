import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES,cellX} from '../config.js';
import {BLOOM_STARS,bloomBand,fireworkSplashDelay} from '../bloom-skill.js';
import {EFFECTS,statusOf} from '../statuses.js';

const frame=1/60,eps=1e-8;
const run=(b,end)=>{while(b.time<end-eps)b.step(frame);};
const equal=(a,c)=>assert.ok(Math.abs(a-c)<1e-6,`${a} ≠ ${c}`);
const loss=u=>u.maxHp-u.hp;
function fixture(star,options={},lane=4){
  const b=new Duel({ai:false,starter:false,...options}),u=b.addUnit('plants','bloom',star,lane,2);
  b.start();
  return {b,u};
}
function victim(b,u,d,lane=u.lane,kind='normal'){
  const z=b.addUnit('zombies',kind,1,lane,4);
  Object.assign(z,{x:u.x+d*RULES.cell,hp:10000,maxHp:10000,abilityId:'bite',speed:0,damage:0,range:0});
  return z;
}

test('toxic bomb detonates on contact, applies a single capped 3s poison, and leaves the shooter in place',()=>{
  const {b,u}=fixture(1,{balance:{directScale:8,poisonScale:5,criticalRate:100}});
  const z=victim(b,u,2),side=victim(b,u,2,5),far=victim(b,u,3.9),s=BLOOM_STARS[0],x=u.x;
  b.applyStatus(u,EFFECTS.afterimage(8));
  b.applyStatus(u,EFFECTS.frenzy(8,{attackBonus:90}));
  b.step(frame);
  const {start}=u.skill;
  run(b,start+.96);
  equal(loss(z),u.damage*s.limit*(1-s.poisonShare));
  const poison=statusOf(z,'poison',b.time);
  equal(poison.until-poison.started,3);
  run(b,start+4.1);
  for(const victim of [z,side])equal(loss(victim),u.damage*s.limit);
  equal(loss(far),0);
  assert.equal(b.events.filter(e=>e.cue==='bomb').length,1);
  const launch=b.events.find(e=>e.cue==='launch'),impact=b.events.find(e=>e.cue==='bomb');
  assert.ok(Math.abs(launch.at-start-s.launch)<frame+eps);
  assert.ok(launch.at<impact.at);
  assert.equal(b.events.find(e=>e.type==='statusStart'&&e.feedback==='bloomPoison').at,impact.at);
  assert.equal(b.events.filter(e=>e.type==='echoStrike').length,0);
  equal(u.x,x);
  equal(u.bloomReadyAt-start,6);
});

test('the split bomb produces eight staggered hits and never stacks its own poison past the cap',()=>{
  const {b,u}=fixture(2,{balance:{directScale:9,statusScale:3,poisonScale:5,criticalRate:100}});
  u.col=1;u.x=cellX(1);
  const z=victim(b,u,1.14),outside=victim(b,u,2,6),far=victim(b,u,4.2),s=BLOOM_STARS[1];
  b.step(frame);
  const {start}=u.skill;
  run(b,start+1.8);
  assert.equal(statusOf(z,'corrosion',b.time).defenseReduction,.2);
  const poison=statusOf(z,'poison',b.time);
  equal(poison.until-poison.started,5);
  run(b,start+7);
  const children=b.events.filter(e=>e.cue==='child');
  const landings=b.events.filter(e=>e.cue==='land');
  assert.ok(Math.abs(b.events.find(e=>e.cue==='split').at-start-s.split)<frame+eps);
  assert.equal(landings.length,children.length);
  assert.ok(landings.every((e,i)=>e.index===children[i].index&&Math.abs(children[i].at-e.at-s.bounce)<frame+eps));
  assert.deepEqual(children.map(e=>e.index),[0,1,2,3,4,5,6,7]);
  assert.equal(new Set(children.map(e=>e.at)).size,8);
  equal(loss(z),u.damage*s.limit);
  for(const t of [outside,far])equal(loss(t),0);
  assert.ok(s.limit>BLOOM_STARS[0].limit);
  equal(u.bloomReadyAt-start,12);
});

test('the migrated firework keeps its 63-cell footprint, 3s field, refresh semantics, and measured 120% total',()=>{
  const {b,u}=fixture(3),z=victim(b,u,2,8,'shield');
  z.shield=0;
  run(b,.51);
  assert.equal(b.projectiles[0].mode,'firework');
  run(b,1.3);
  const zone=b.zones[0],impact=b.events.find(e=>e.type==='toxicFirework');
  assert.ok(zone.global&&zone.cells.length===63);
  equal(zone.until-impact.at,3);
  const later=victim(b,u,2,0);
  run(b,1.66);
  assert.ok(statusOf(later,'poison',b.time));
  assert.equal(z.poisons.length,1);
  const landing=impact.at+fireworkSplashDelay();
  run(b,landing-frame);
  assert.ok(!b.events.some(e=>e.type==='toxicSplash'));
  run(b,7.5);
  const splashes=b.events.filter(e=>e.type==='toxicSplash');
  assert.equal(splashes.length,1);
  assert.equal(splashes[0].id,zone.id);
  assert.ok(splashes[0].at>=landing-eps&&splashes[0].at<landing+frame+eps);
  equal(loss(z),u.damage*1.2);
  assert.ok(loss(z)>u.damage*BLOOM_STARS[1].limit);
});

test('the edge field keeps three full rows, chains all twelve pods and caps the poisoned target at 1200%',()=>{
  const {b,u}=fixture(4,{balance:{directScale:8,criticalRate:100,statusScale:4}},0);
  const z=victim(b,u,1.4,1),edge=victim(b,u,-1,2),out=victim(b,u,1.4,3),s=BLOOM_STARS[3],origin=[u.x,u.lane,u.col];
  b.step(frame);
  const {start}=u.skill;
  assert.deepEqual(bloomBand(0),[0,1,2]);
  assert.deepEqual(bloomBand(8),[6,7,8]);
  run(b,start+3.61);
  assert.equal(statusOf(z,'corrosion',b.time).defenseReduction,.5);
  assert.equal(statusOf(z,'weakness',b.time).attackReduction,.3);
  const poison=statusOf(z,'poison',b.time);
  equal(poison.until-poison.started,6);
  run(b,start+10.6);
  assert.equal(b.events.filter(e=>e.cue==='pod').length,12);
  assert.equal(b.events.filter(e=>e.cue==='grow').length,12);
  assert.equal(b.events.filter(e=>e.cue==='network').length,1);
  equal(loss(z),u.damage*12);
  assert.ok(loss(edge)>0);equal(loss(out),0);
  assert.deepEqual([u.x,u.lane,u.col],origin);
  equal(u.bloomReadyAt-start,29.5);
});

test('spore judgment keeps every locked enemy alive until 6s and bypasses Boss immunity and wards together',()=>{
  const {b,u}=fixture(5),p=victim(b,u,2),boss=victim(b,u,-.6,8,'classic-gargantuar'),s=BLOOM_STARS[4];
  boss.shield=boss.classicWard=1e9;boss.invulnerable=true;
  b.applyStatus(boss,EFFECTS.barrier(15,{capacity:1e9}));
  b.applyStatus(boss,EFFECTS.damageReduction(15,{reduction:1}));
  b.applyStatus(boss,EFFECTS.lastStand(15));
  b.step(frame);
  const {start}=u.skill;
  assert.equal(b.canMove(p),false);
  assert.ok(!b.canAttack(p));
  assert.ok(p.finaleLock&&boss.finaleLock);
  assert.equal(b.move('plants',u.id,4,0).ok,false);
  b.hit(p,1e8,{front:false});
  assert.equal(p.hp,1);
  run(b,start+s.verdict-frame);
  assert.equal(b.zombies.length,2);
  assert.equal(b.events.filter(e=>e.type==='death').length,0);
  run(b,start+s.verdict);
  const deaths=b.events.filter(e=>e.meleeVerdict==='bloomVerdict');
  assert.deepEqual(deaths.map(e=>e.id),[p.id,boss.id]);
  for(const e of deaths)equal(e.at-start,s.verdict);
  run(b,start+s.duration);
  assert.equal(u.skill,null);
  equal(u.bloomReadyAt-start,67);
});

test('stasis pauses the verdict and a later interruption resolves deferred lethal damage only once',()=>{
  const {b,u}=fixture(5),p=victim(b,u,3),q=victim(b,u,3.3,5);
  run(b,.4);
  const original=u.skill.start;
  b.hit(p,1e8,{front:false});
  b.applyStatus(u,EFFECTS.timeStop(.5));
  run(b,original+6.1);
  assert.equal(p.hp,1);assert.ok(q.finaleLock);
  b.applyStatus(u,EFFECTS.stun(8));
  assert.equal(p.hp,0);assert.equal(q.finaleLock,undefined);
  assert.equal(q.hp,q.maxHp);
  run(b,7.3);
  assert.equal(b.events.filter(e=>e.cue==='verdict').length,0);
  assert.equal(b.events.filter(e=>e.type==='death'&&e.id===p.id).length,1);
});
