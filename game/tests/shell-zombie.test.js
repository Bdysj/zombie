import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES,laneZ} from '../config.js';
import {SHELL_STARS,shellRollPosition,shellRows} from '../shell-zombie-skill.js';
import {EFFECTS,statusOf} from '../statuses.js';

const dt=1/60,eps=1e-8;
const run=(b,until)=>{while(b.time<until-eps)b.step(dt);};
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} ≠ ${expected}`);
function fixture(star,options={},lane=4){
  const b=new Duel({starter:false,ai:false,...options});
  const u=b.addUnit('zombies','shell',star,lane,5);
  u.speed=0;
  b.start();
  return {b,u};
}
function plant(b,u,distance=1,lane=u.lane,kind='pea'){
  const target=b.addUnit('plants',kind,1,lane,2);
  Object.assign(target,{x:u.x-distance*RULES.cell,hp:20000,maxHp:20000,abilityId:'bite',range:0,damage:0});
  return target;
}
const damageIs=(target,amount)=>close(target.maxHp-target.hp,amount);

test('the shell swing hits once for 200% and recovers its original battle position',()=>{
  const {b,u}=fixture(1,{balance:{directScale:3,criticalRate:100}}),origin=u.x;
  const p=plant(b,u,.91),q=plant(b,u,1.08),side=plant(b,u,.6,5);
  b.step(dt);
  const {started}=u.meleeCast,s=SHELL_STARS[0];
  run(b,started+s.hits[0]-.03);
  damageIs(p,0);
  run(b,started+s.duration);
  damageIs(p,u.damage*2);
  for(const target of [q,side])damageIs(target,0);
  close(u.x,origin);
  close(u.meleeReadyAt-started,6);
  assert.equal(u.meleeCast,undefined);
});

test('the rolling shell can reach four cells, bounces off the first plant and returns without a second hit',()=>{
  const {b,u}=fixture(2),side=plant(b,u,.8,3),behind=plant(b,u,-.3),p=plant(b,u,4),outside=plant(b,u,4.04);
  b.step(dt);
  const cast=u.meleeCast,s=SHELL_STARS[1];
  run(b,cast.started+1.2);
  damageIs(p,u.damage*4);
  const stun=statusOf(p,'stun',b.time);
  close(stun.until-stun.started,s.stun);
  assert.equal(cast.bounce.hit,true);
  assert.ok(shellRollPosition(cast,cast.bounce.at+.20).y>.46);
  assert.equal(shellRollPosition(cast,s.catchAt).returning,true);
  run(b,cast.started+s.duration);
  damageIs(p,u.damage*4);
  for(const target of [side,behind,outside])damageIs(target,0);
  assert.equal(b.events.filter(e=>e.cue==='shellBounce').length,1);
  assert.equal(b.events.filter(e=>e.cue==='shellCatch').length,1);
  close(u.meleeReadyAt-cast.started,11);
});

test('the shell counter mitigates damage and divides a capped store over three rings',()=>{
  const {b,u}=fixture(3,{balance:{directScale:3,criticalRate:100}}),s=SHELL_STARS[2];
  const p=plant(b,u,1),side=plant(b,u,1.46,6),outside=plant(b,u,1.55,6);
  b.step(dt);
  const {started}=u.meleeCast;
  b.hit(u,800,{source:p.id,damageMode:'fixed',front:false});
  close(u.maxHp-u.hp,160);
  close(u.meleeCast.stored,u.damage*2);
  run(b,started+2.72);
  for(const t of [p,side]){
    damageIs(t,u.damage*7);
    assert.equal(b.events.filter(e=>e.id===t.id&&e.type==='hit'&&e.feedback==='shellSkill').length,3);
    const armor=statusOf(t,'corrosion',b.time);
    assert.equal(armor.defenseReduction,.3);
    close(armor.until-armor.started,s.armorTime);
  }
  damageIs(outside,0);
  b.hit(u,50,{source:p.id,damageMode:'fixed',front:false});
  close(u.maxHp-u.hp,210);
});

test('the storm only pulls launched projectiles in its vortex and deals 1200% in three rows',()=>{
  const {b,u}=fixture(4,{balance:{directScale:3,criticalRate:100}}),s=SHELL_STARS[3],origin=u.x;
  const targets=[plant(b,u,4,3),plant(b,u,-1,4),plant(b,u,2,5)],outside=plant(b,u,1,2);
  b.step(dt);
  const {started}=u.meleeCast;
  run(b,started+s.spinStart+.09);
  const shot=(id,lane,x,prepare=false)=>({
    id,source:targets[0].id,mode:'bolt',t:0,startX:x,x,lane,z:laneZ(lane),team:'plants',direction:1,
    attack:b.attackContext(targets[0]),damage:2,kind:'pea',star:1,
    ...(prepare&&{mouthFrom:b.time,mouthUntil:b.time+.18})
  });
  b.projectiles.push(shot(900,4,u.x-1.5),shot(901,2,u.x-1.5),shot(902,4,u.x-5),shot(903,4,u.x-1.5,true));
  b.step(dt);
  assert.deepEqual(b.projectiles.map(p=>p.id),[901,902,903]);
  assert.equal(b.events.filter(e=>e.cue==='shellPull').length,1);
  run(b,started+s.hits.at(-1)+.1);
  for(const target of targets){
    damageIs(target,u.damage*12);
    const hits=b.events.filter(e=>e.type==='hit'&&e.id===target.id);
    assert.equal(hits.length,5);
    close(hits.at(-1).damageAmount,u.damage*4);
    const stun=statusOf(target,'stun',b.time),armor=statusOf(target,'corrosion',b.time);
    close(stun.until-stun.started,2);
    assert.equal(armor.defenseReduction,.5);
  }
  damageIs(outside,0);
  run(b,started+s.duration);
  close(u.x,origin);
  close(u.meleeReadyAt-started,26);
});

test('earth judgment covers three full edge rows, holds plants until 5.4s and never mutates the layout',()=>{
  const {b,u}=fixture(5,{},0),s=SHELL_STARS[4],origin=[u.x,u.lane,u.col];
  const p=plant(b,u,5,0),q=plant(b,u,-.35,2,'nut'),r=plant(b,u,0,1);
  const outside=plant(b,u,1,3);
  const outsideCell=[outside.x,outside.lane,outside.col];
  q.invulnerable=true;
  q.classicWard=q.shield=1e7;
  b.applyStatus(q,EFFECTS.barrier(12,{capacity:1e7}));
  b.applyStatus(q,EFFECTS.damageReduction(12,{reduction:1}));
  b.step(dt);
  const {started}=u.meleeCast;
  assert.deepEqual(shellRows(0),[0,1,2]);
  assert.deepEqual(shellRows(8),[6,7,8]);
  assert.ok([p,q,r].every(t=>t.finaleLock));
  assert.equal(outside.finaleLock,undefined);
  assert.equal(b.move('plants',r.id,1,0).ok,false);
  b.hit(p,1e7,{front:false});
  assert.equal(p.hp,1);
  run(b,started+s.judge-dt);
  assert.ok([p,q,r].every(t=>t.hp>0));
  assert.equal(b.events.filter(e=>e.type==='plantDeath').length,0);
  run(b,started+s.judge);
  const deaths=b.events.filter(e=>e.meleeVerdict==='earthVerdict');
  assert.deepEqual(deaths.map(e=>e.id),[p.id,q.id,r.id]);
  for(const e of deaths)close(e.at-started,5.4);
  run(b,started+s.duration);
  assert.deepEqual([u.x,u.lane,u.col],origin);
  assert.deepEqual([outside.x,outside.lane,outside.col],outsideCell);
  damageIs(outside,0);
  close(u.meleeReadyAt-started,56);
});

test('interrupting a shell finale releases deferred lethal damage and leaves other plants alive',()=>{
  const {b,u}=fixture(5),p=plant(b,u,3),q=plant(b,u,1,5);
  run(b,1.1);
  b.hit(p,1e7,{front:false});
  assert.equal(p.hp,1);
  b.applyStatus(u,EFFECTS.stun(10));
  assert.equal(p.hp,0);
  assert.equal(q.finaleLock,undefined);
  assert.equal(q.hp,q.maxHp);
  run(b,6.1);
  assert.ok(!b.events.some(e=>e.meleeVerdict==='earthVerdict'));
});
