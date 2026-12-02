import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES,cellX} from '../config.js';
import {AMBER_NUT,TALL_NUT,FORTRESS_STARS,amberPlateSpeed,fortressTargetPose} from '../nut-fortress-skill.js';
import {EFFECTS,defenseFactor,isAirborne,statusOf} from '../statuses.js';

const FRAME=1/60;
function until(b,to){while(b.time+1e-8<to)b.step(FRAME);}
const close=(a,v)=>assert.ok(Math.abs(a-v)<1e-7,`${a} != ${v}`);
const hits=(b,t,feedback)=>b.events.filter(e=>e.type==='hit'&&e.id===t.id&&e.feedback===feedback);
const sum=(b,t,feedback)=>hits(b,t,feedback).reduce((amount,e)=>amount+e.damageAmount,0);
function fixture(kind,star,balance){
  const b=new Duel({starter:false,ai:false,balance}),u=b.addUnit('plants',kind,star,4,2);
  u.cooldown=99;b.start();return {b,u};
}
function inert(b,team,kind,lane,col){
  const u=b.addUnit(team,kind,1,lane,col);
  Object.assign(u,{speed:0,damage:0,cooldown:99,meleeReadyAt:99});
  if(team==='zombies'){u.hp=u.maxHp=99999;u.range=0;}
  return u;
}
const enemy=(b,lane,col,kind='normal')=>inert(b,'zombies',kind,lane,col);

for(const kind of [AMBER_NUT,TALL_NUT]){
  test(kind+' star one pulses with 200% skill power and offers 30% reduction',()=>{
    const {b,u}=fixture(kind,1),near=enemy(b,4,3),far=enemy(b,4,4);
    const s=FORTRESS_STARS[kind][0];
    until(b,FRAME+s.hit-FRAME);
    assert.equal(near.hp,near.maxHp);
    until(b,FRAME+s.hit+.04);
    close(sum(b,near,'fortressPulse'),u.damage*2);
    assert.equal(far.hp,far.maxHp);
    close(b.statuses.damageFactor(u,b.time),.7);
    if(kind===TALL_NUT)close(statusOf(near,'stun',b.time).until-hits(b,near,'fortressPulse')[0].at,1);
    close(u.fortressReadyAt,FRAME+s.duration+5);
  });
}

test('four amber shields are capped per target and grant a 20% temporary ward',()=>{
  const {b,u}=fixture(AMBER_NUT,2),near=enemy(b,4,2),far=enemy(b,7,4);
  until(b,FRAME);
  const guard=statusOf(u,'barrier',b.time);
  close(guard.capacity,u.maxHp*.2);
  close(guard.until-guard.started,5);
  b.hit(u,12,{source:near.id,damageMode:'fixed'});
  assert.equal(b.events.find(e=>e.type==='fortressBlock'&&e.id===u.id).at,b.time);
  until(b,1.95);
  assert.equal(hits(b,near,'amberShield').length,3);
  const s=FORTRESS_STARS[AMBER_NUT][1];
  for(const [type,travel] of [['fortressShieldLaunch',0],['fortressShieldReturn',s.travel]]){
    const cues=b.events.filter(e=>e.type===type);
    assert.equal(cues.length,s.count);
    for(const [index,cue] of cues.entries()){
      assert.equal(cue.index,index);
      assert.ok(Math.abs(cue.at-u.skill.start-s.launch-index*s.spacing-travel)<FRAME+1e-8);
    }
  }
  close(near.maxHp-near.hp,u.damage*4);
  assert.equal(far.hp,far.maxHp);
});

test('amber resonance only reflects its own absorbed damage and caps reflection plus pulses at 700%',()=>{
  const {b,u}=fixture(AMBER_NUT,3,{directScale:2,criticalRate:100});
  const attacker=enemy(b,4,3),ally=inert(b,'plants','pea',5,2),off=inert(b,'plants','pea',8,2);
  b.applyStatus(ally,EFFECTS.barrier(7,{capacity:20,source:ally.id}));
  until(b,FRAME);
  const linked=ally.statuses.find(s=>s.feedback==='amberLink');
  close(linked.capacity,ally.maxHp*.3);
  assert.ok(!statusOf(off,'barrier',b.time));
  b.hit(ally,10,{source:attacker.id,damageMode:'fixed'});
  until(b,.12);
  assert.equal(hits(b,attacker,'amberReflect').length,0);
  b.hit(u,400,{source:attacker.id,damageMode:'fixed'});
  b.hit(ally,260,{source:attacker.id,damageMode:'fixed'});
  until(b,2.57);
  close(sum(b,attacker,'amberReflect'),u.damage*3);
  close(sum(b,attacker,'amberResonance'),u.damage*4);
  close(attacker.maxHp-attacker.hp,u.damage*7);
});

test('depleting a linked barrier preserves a different shield from the same caster',()=>{
  const {b,u}=fixture(AMBER_NUT,3),attacker=enemy(b,4,3),ally=inert(b,'plants','pea',5,2);
  until(b,FRAME);
  const linked=ally.statuses.find(s=>s.feedback==='amberLink');
  b.applyStatus(ally,EFFECTS.barrier(5,{capacity:20,source:linked.source}));
  b.hit(ally,linked.capacity+10,{source:attacker.id,damageMode:'fixed'});
  assert.ok(!ally.statuses.includes(linked));
  close(ally.statuses.find(s=>s.kind==='barrier').capacity,10);
  assert.equal(ally.hp,ally.maxHp);
});

test('the rotating amber bastion deals at most 1200% across three rows and buffs friendly lanes',()=>{
  const {b,u}=fixture(AMBER_NUT,4),near=enemy(b,3,5),far=enemy(b,6,4);
  const ally=inert(b,'plants','pea',5,6),off=inert(b,'plants','pea',6,6);
  until(b,4.23);
  close(sum(b,near,'amberVolley'),u.damage*6);
  close(sum(b,near,'amberForms'),u.damage*3);
  close(sum(b,near,'amberFortress'),u.damage*3);
  assert.ok(near.knockFlight&&statusOf(near,'stun',b.time));
  assert.equal(far.hp,far.maxHp);
  close(b.statuses.damageFactor(ally,b.time),.4);
  assert.equal(b.statuses.damageFactor(off,b.time),1);
  assert.equal(b.events.filter(e=>e.type==='fortressShieldLand').length,12);
  assert.deepEqual(b.events.filter(e=>e.type==='fortressFormation').map(e=>e.stage),[1,2]);
});

test('stone ridge shoots five columns forward and knocks targets airborne',()=>{
  const {b,u}=fixture(TALL_NUT,2),near=enemy(b,4,3),side=enemy(b,3,3),rear=enemy(b,4,1);
  until(b,.60);
  assert.ok(isAirborne(near,b.time)&&near.knockFlight.kind==='ridgeLift');
  until(b,1.63);
  assert.equal(b.events.filter(e=>e.type==='fortressPillar').length,5);
  assert.ok(near.maxHp-near.hp>0&&near.maxHp-near.hp<=u.damage*4);
  assert.equal(side.hp,side.maxHp);
  assert.equal(rear.hp,rear.maxHp);
});

test('earth wall blocks charger dashes and late entrants while normal movement remains available',()=>{
  const {b,u}=fixture(TALL_NUT,3),attacker=enemy(b,4,5,'charger'),off=enemy(b,6,3);
  attacker.chargeReadyAt=1;
  until(b,1.15);
  assert.equal(b.blocksMobility(attacker),true);
  assert.ok(b.canMove(attacker)&&!attacker.charge);
  assert.equal(b.blocksMobility(off),false);
  close(b.statuses.damageFactor(u,b.time),.4);
  const late=enemy(b,5,5,'charger');
  until(b,2.43);
  assert.ok(b.blocksMobility(late)&&!late.charge);
  close(sum(b,attacker,'foundationWave'),u.damage*7);
  const foundation=b.plantFields.find(f=>f.type==='stoneFoundation');
  close(statusOf(attacker,'foundation',b.time).until,foundation.end);
  close(foundation.end-foundation.start,5);
  assert.equal(off.hp,off.maxHp);
});

test('earth wall cuts off a conehead rush that started before the wall rose',()=>{
  const {b}=fixture(TALL_NUT,3),cone=b.addUnit('zombies','classic-conehead',4,4,5);
  cone.speed=0;
  const originalX=cone.x;
  until(b,.61);
  assert.ok(cone.meleeCast?.rushing&&cone.x<originalX);
  until(b,.72);
  assert.ok(!cone.meleeCast&&b.blocksMobility(cone)&&b.canMove(cone));
  const stoppedX=cone.x;
  until(b,1.2);
  close(cone.x,stoppedX);
});

test('twelve stone pillars, four volleys and three mountains reach 1200% together',()=>{
  const {b,u}=fixture(TALL_NUT,4),near=enemy(b,5,5),off=enemy(b,6,5);
  until(b,4.26);
  assert.equal(b.events.filter(e=>e.type==='fortressPillar').length,12);
  assert.equal(b.events.filter(e=>e.type==='fortressPeak').length,3);
  close(near.maxHp-near.hp,u.damage*12);
  close(defenseFactor(near,b.time),.5);
  close(b.statuses.movementFactor(near),.5);
  assert.equal(off.hp,off.maxHp);
  close(statusOf(u,'barrier',b.time).capacity,u.maxHp*.8);
  close(u.fortressReadyAt,FRAME+29.5);
});

for(const kind of [AMBER_NUT,TALL_NUT]){
  test(kind+' fifth-star verdict preserves old targets including Boss until the exact terminal frame',()=>{
    const {b,u}=fixture(kind,5),boss=enemy(b,0,6,'classic-dr-zomboss'),held=enemy(b,8,5);
    boss.invulnerable=true;boss.shield=boss.classicWard=1e7;
    b.applyStatus(boss,EFFECTS.barrier(10,{capacity:1e7}));
    b.applyStatus(boss,EFFECTS.lastStand(10));
    const ally=inert(b,'plants','pea',4,1);
    ally.hp=ally.maxHp*.4;
    until(b,FRAME);
    const rite=b.fortressRites[0],s=FORTRESS_STARS[kind][4],late=enemy(b,6,4);
    close(s.fall-s.hold,.3);
    assert.deepEqual(rite.targets.map(m=>m.id),[boss.id,held.id]);
    b.hit(held,held.hp+1,{source:u.id,execute:true,vanished:true});
    assert.equal(held.hp,1);
    until(b,2.7);
    if(kind===AMBER_NUT){
      b.hit(ally,55,{source:boss.id,damageMode:'fixed'});
      close(ally.hp,ally.maxHp*.4);
      assert.equal(rite.absorbed,55);
      assert.ok(b.canAttack(held));
    }else{
      assert.ok(!b.canAttack(held)&&isAirborne(held,b.time));
      close(statusOf(u,'barrier',b.time).capacity,u.maxHp*1.5);
    }
    assert.deepEqual(fortressTargetPose(rite,rite.targets[1],s.hold+.02),fortressTargetPose(rite,rite.targets[1],s.fall-.02));
    until(b,rite.verdict-FRAME);
    assert.equal(held.hp,1);
    assert.equal(boss.hp,boss.maxHp);
    assert.equal(b.events.some(e=>e.type==='death'),false);
    assert.deepEqual([held.x,held.lane,held.col],[rite.targets[1].x,rite.targets[1].lane,rite.targets[1].col]);
    until(b,rite.verdict);
    const deaths=b.events.filter(e=>e.type==='death'&&e.fortressVerdict===s.feedback);
    assert.deepEqual(deaths.map(e=>e.id),[boss.id,held.id]);
    for(const e of deaths)close(e.at-rite.start,s.verdict);
    assert.equal(late.hp,late.maxHp);
    if(kind===AMBER_NUT){
      close(ally.hp,ally.maxHp*.70);
      const guard=statusOf(ally,'barrier',b.time);
      close(guard.capacity,ally.maxHp*.50);
      close(guard.until-guard.started,10);
      const landings=b.events.filter(e=>e.type==='fortressRiteLand');
      assert.equal(landings.length,3);
      const arrivals=Array.from({length:s.plates},(_,i)=>rite.start+s.fall+(s.verdict-s.fall)/amberPlateSpeed(i));
      for(const event of landings){
        assert.ok(arrivals.some(at=>event.at>=at-1e-8&&event.at<at+FRAME+1e-8));
        assert.ok(event.at<rite.verdict);
      }
      assert.ok(b.events.filter(e=>e.type==='fortressRenew').every(e=>Math.abs(e.at-rite.verdict)<1e-8));
    }
    until(b,rite.end);
    const recalls=b.events.filter(e=>e.type==='fortressRecall');
    if(kind===AMBER_NUT){
      assert.equal(recalls.length,1);
      close(recalls[0].at-rite.start,s.rest);
    }else assert.equal(recalls.length,0);
    assert.equal(u.x,cellX(2));
    assert.equal(u.skill,null);
  });
}

test('interrupted stone judgment releases targets and settles deferred lethal damage',()=>{
  const {b,u}=fixture(TALL_NUT,5),held=enemy(b,2,4),free=enemy(b,6,4);
  until(b,3.0);
  b.hit(held,held.hp+1,{source:u.id,execute:true,vanished:true});
  assert.equal(held.hp,1);
  b.applyStatus(u,EFFECTS.stun(1));
  assert.equal(held.hp,0);
  assert.ok(b.canAttack(free)&&!free.finaleLock);
  until(b,6.7);
  assert.ok(!b.events.some(e=>e.type==='fortressVerdict'));
  assert.equal(b.events.filter(e=>e.type==='death'&&e.id===held.id).length,1);
});
