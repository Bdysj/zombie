import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES} from '../config.js';
import {EFFECTS,statusOf} from '../statuses.js';
import {SHIELD_STARS} from '../shield-zombie-skill.js';

const run=(b,t)=>{for(let i=0;i<Math.round(t*60);i++)b.step(1/60);};
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} ≠ ${expected}`);
function fixture(star,balance){
  const b=new Duel({ai:false,starter:false,balance}),z=b.addUnit('zombies','shield',star,4,5);
  z.speed=0;
  b.start();
  return {b,z};
}
function plant(b,z,distance=1,lane=z.lane,kind='pea'){
  const p=b.addUnit('plants',kind,1,lane,3);
  Object.assign(p,{x:z.x-distance*RULES.cell,hp:12000,maxHp:12000,abilityId:'bite',range:0,damage:0});
  return p;
}

test('all tiers carry the original front guard with no rear or overhead durability',()=>{
  for(let star=1;star<=5;star++){
    const {b,z}=fixture(star);
    b.hit(z,25,{shieldFace:'rear'});b.hit(z,15,{shieldFace:'top'});b.hit(z,42,{shieldFace:'front'});
    assert.equal(z.shield,138);
    assert.equal(z.hp,z.maxHp-40);
  }
});

test('shield bash deals 200%, applies stun once, and cools down after recovery',()=>{
  const {b,z}=fixture(1),p=plant(b,z),outside=plant(b,z,1.1),origin=z.x;
  run(b,.60);
  const {started}=z.meleeCast;
  near(p.maxHp-p.hp,z.damage*2);
  assert.equal(outside.hp,outside.maxHp);
  const stun=statusOf(p,'stun',b.time); near(stun.until-stun.started,SHIELD_STARS[0].stun);
  run(b,.45);
  assert.equal(z.meleeCast,undefined);
  assert.equal(z.x,origin);
  near(z.meleeReadyAt-started,6);
});

test('boomerang hits every same-lane target at most once per direction, disables the held guard, and returns',()=>{
  const {b,z}=fixture(2,{directScale:3,criticalRate:100}),p=plant(b,z,1.18),q=plant(b,z,2.4),other=plant(b,z,1,3);
  run(b,.50);
  const shield=z.shield;
  b.hit(z,20,{damageMode:'fixed'});
  assert.equal(z.shield,shield);
  run(b,1.56);
  for(const t of [p,q]){
    near(t.maxHp-t.hp,z.damage*4);
    const hits=b.events.filter(e=>e.id===t.id&&e.feedback==='shieldSkill'&&e.type==='hit');
    assert.equal(hits.length,2);
    near(hits[0].damageAmount,z.damage*1.5);
    near(hits[1].damageAmount,z.damage*2.5);
    assert.ok(statusOf(t,'corrosion',b.time));
  }
  assert.equal(other.hp,other.maxHp);
  assert.equal(b.events.filter(e=>e.cue==='catch').length,1);
  b.hit(z,20,{damageMode:'fixed'});
  assert.equal(z.shield,shield-20);
});

test('reflection absorbs ordinary projectiles, mitigates direct hits, and caps its fan including stored energy',()=>{
  const {b,z}=fixture(3,{directScale:1.4,criticalRate:100}),p=plant(b,z,2),side=plant(b,z,2.5,3),outside=plant(b,z,2,7);
  run(b,.12);
  const shot={kind:'pea',mode:'bolt',source:p.id,team:'plants',damage:1000,direction:1,lane:z.lane};
  b.impact(shot,z);
  assert.equal(z.hp,z.maxHp);assert.equal(z.shield,z.initialShield);
  b.hit(z,100,{front:false,damageMode:'fixed'});
  near(z.maxHp-z.hp,20);
  run(b,2.56);
  for(const t of [p,side]){
    near(t.maxHp-t.hp,z.damage*7);
    const corrosion=statusOf(t,'corrosion',b.time);
    assert.equal(corrosion.defenseReduction,.30);
    near(corrosion.until-corrosion.started,4);
  }
  assert.equal(outside.hp,outside.maxHp);
  b.hit(z,100,{front:false,damageMode:'fixed'});
  near(z.maxHp-z.hp,120);
});

test('fortress resolves three charges plus its finisher across three lanes and grants nearby allies a timed buff',()=>{
  const {b,z}=fixture(4,{directScale:2,criticalRate:100}),origin=z.x;
  const targets=[3,4,5].map(lane=>plant(b,z,2,lane)),other=plant(b,z,2,2);
  const ally=b.addUnit('zombies','shell',1,5,4),far=b.addUnit('zombies','shell',1,6,4);
  ally.speed=far.speed=0;
  ally.meleeReadyAt=far.meleeReadyAt=Infinity;
  b.applyStatus(z,EFFECTS.afterimage(5));
  run(b,.05);
  b.hit(ally,50,{front:false,damageMode:'fixed'});
  near(ally.maxHp-ally.hp,20);
  assert.equal(statusOf(far,'damageReduction',b.time),undefined);
  run(b,3.82);
  for(const t of targets){
    near(t.maxHp-t.hp,z.damage*12);
    assert.equal(b.events.filter(e=>e.id===t.id&&e.type==='hit').length,4);
    assert.equal(statusOf(t,'corrosion',b.time).defenseReduction,.50);
    near(statusOf(t,'stun',b.time).until-statusOf(t,'stun',b.time).started,2);
  }
  assert.equal(other.hp,other.maxHp);
  run(b,2.37);
  assert.equal(statusOf(ally,'damageReduction',b.time),undefined);
  assert.equal(z.x,origin);
});

test('steel judgment holds the whole board through lethal damage and ignores every defense on the same tick',()=>{
  const {b,z}=fixture(5),x=z.x;
  const p=plant(b,z,2.8,0),q=plant(b,z,-1,8,'nut');
  q.shield=q.classicWard=1e7;q.invulnerable=true;
  b.applyStatus(q,EFFECTS.damageReduction(12,{reduction:1}));
  b.applyStatus(q,EFFECTS.barrier(12,{capacity:1e7}));
  b.applyStatus(q,EFFECTS.lastStand(12));
  run(b,.04);
  const started=z.meleeCast.started;
  b.hit(p,p.hp+10,{front:false});
  assert.equal(p.hp,1);
  run(b,5.51);
  assert.equal(b.plants.length,2);
  assert.ok(p.finaleLock&&q.finaleLock&&q.hp>0);
  run(b,.20);
  const deaths=b.events.filter(e=>e.type==='plantDeath');
  assert.equal(deaths.length,2);
  assert.deepEqual(new Set(deaths.map(e=>e.meleeVerdict)),new Set(['steelVerdict']));
  for(const e of deaths)near(e.at-started,5.6);
  assert.equal(statusOf(z,'barrier',b.time),undefined);
  run(b,.9);
  assert.equal(z.x,x);
  const barrier=statusOf(z,'barrier',b.time);
  assert.equal(barrier.capacity,z.maxHp);
  near(barrier.until-barrier.started,8);
  near(z.meleeReadyAt-started,66.5);
});

test('interrupting steel judgment clears marks and releases an already incurred lethal hit',()=>{
  const {b,z}=fixture(5),p=plant(b,z,2),q=plant(b,z,2,5);
  run(b,.4);
  b.hit(p,p.hp+10,{front:false});
  b.applyStatus(z,EFFECTS.stun(1));
  assert.equal(p.hp,0);
  assert.equal(p.finaleLock,undefined);
  assert.equal(q.finaleLock,undefined);
  assert.equal(z.meleeCast,undefined);
  run(b,7);
  assert.equal(b.events.filter(e=>e.cue==='verdict').length,0);
  assert.equal(statusOf(z,'barrier',b.time),undefined);
});

test('reflection still outdamages the boomerang without absorbed shots',()=>{
  const {b,z}=fixture(3),p=plant(b,z,2);
  run(b,2.65);
  near(p.maxHp-p.hp,z.damage*5);
});

test('steel finale waits on preexisting locks and preserves the one-point floor through stasis',()=>{
  const {b,z}=fixture(5),p=plant(b,z,2),q=plant(b,z,3,7);
  p.finaleLock={rite:-1};
  run(b,.10);
  assert.equal(z.meleeCast,undefined);
  delete p.finaleLock;
  p.hp=.6;
  run(b,.10);
  near(p.hp,1);
  b.hit(p,.2,{front:false,damageMode:'fixed'});
  near(p.hp,1);
  b.applyStatus(z,EFFECTS.timeStop(.5));
  run(b,5.55);
  assert.ok(q.finaleLock&&q.hp>0);
  b.applyStatus(z,EFFECTS.freeze(1));
  assert.equal(p.finaleLock,undefined);
  near(p.hp,.4);
});
