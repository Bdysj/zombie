import test from 'node:test';
import assert from 'node:assert/strict';
import {CACTUS,CACTUS_RELEASE_FRAME,cactusAttackFrame,cactusWoundTint} from '../cactus-skill.js';
import {Duel} from '../duel.js';

const FRAME=1/120;
const shots=b=>b.events.filter(e=>e.type==='fire'&&e.kind===CACTUS);
function advance(b,seconds){
  for(let i=0;i<Math.round(seconds/FRAME);i++)b.step(FRAME);
}
function advanceTo(b,time){advance(b,time-b.time);}
function fixture(star){
  const b=new Duel({starter:false,ai:false}),cactus=b.addUnit('plants',CACTUS,star,4,1);
  b.start();
  return {b,cactus};
}
function target(b,lane,col){
  const unit=b.addUnit('zombies','normal',1,lane,col);
  Object.assign(unit,{hp:40000,maxHp:40000,damage:0,speed:0,range:0,cooldown:90});
  return unit;
}

test('two-star cactus shoots randomized forward needles exactly three times per second',()=>{
  const {b}=fixture(2);
  target(b,4,4);
  const rolls=[0,.18,.37,.88,.9,.53];
  b.rng=()=>rolls.shift()??.5;
  const directions=new Map();
  for(let i=0;i<120;i++){
    b.step(FRAME);
    for(const shot of b.projectiles)directions.set(shot.id,[shot.vx,shot.vz]);
  }
  assert.equal(shots(b).length,3);
  for(let i=1;i<3;i++)assert.ok(Math.abs(shots(b)[i].at-shots(b)[i-1].at-1/3)<1e-8);
  assert.equal(new Set([...directions.values()].map(([,z])=>z)).size,3);
  assert.ok([...directions.values()].every(([x])=>x>0));
});

test('three-star cactus arcs between vertical targets and applies six independently stacking bleeds per visit',()=>{
  const {b,cactus}=fixture(3);
  const units=[target(b,4,3),target(b,6,3),target(b,8,3)];
  const contacts=new Map(units.map(unit=>[unit.id,new Set()]));
  advance(b,FRAME);
  assert.equal(cactus.cooldown,6);
  cactus.cooldown=90;
  let visitedArc=false,initial;
  for(let i=0;i<1200;i++){
    b.step(FRAME);
    const shot=b.projectiles.find(needle=>needle.id===shots(b)[0]?.id);
    if(shot?.targetId===units[1].id&&shot.leg?.phase==='turn'&&shot.passes===0){
      initial??={x:shot.leg.from.x,direction:Math.sign(shot.leg.p1.x-shot.leg.from.x)};
      if((shot.x-initial.x)*initial.direction>.25)visitedArc=true;
    }
    for(const unit of units)for(const bleed of unit.statuses.filter(status=>status.kind==='bleed')){
      assert.ok(Math.abs(bleed.until-bleed.started-4)<1e-8);
      contacts.get(unit.id).add(bleed.started);
    }
    if(b.events.some(event=>event.type==='cactusShatter'&&event.id===shots(b)[0]?.id))break;
  }
  assert.ok(visitedArc);
  assert.ok(b.events.some(event=>event.type==='cactusShatter'&&event.id===shots(b)[0].id));
  assert.ok([...contacts.values()].every(hits=>hits.size===6));
});

test('four-star cactus releases three independent needles and revisits its only available target',()=>{
  const {b}=fixture(4);
  const unit=target(b,4,3);
  advance(b,.94);
  assert.equal(shots(b).length,3);
  assert.ok(shots(b).every((shot,i,all)=>i===0||shot.at>all[i-1].at));
  const first=b.projectiles.find(shot=>shot.id===shots(b)[0].id);
  advance(b,3);
  assert.ok(first.visits.includes(unit.id));
  assert.ok(unit.statuses.filter(status=>status.kind==='bleed').length>6);
  advance(b,4.4);
  assert.equal(shots(b).length,4);
  assert.ok(Math.abs(shots(b)[3].at-shots(b)[0].at-8)<1e-8);
});

test('a giant needle alternates when only two targets are available',()=>{
  const {b}=fixture(3);
  const a=target(b,4,3),second=target(b,6,3);
  advance(b,.28);
  const needle=b.projectiles[0];
  advance(b,5.15);
  assert.deepEqual(needle.visits,[a.id,second.id]);
  assert.equal(needle.targetId,a.id);
});

test('five-star rays share a line, skip units behind and drain gradually to 10 HP or ashes',()=>{
  const {b,cactus}=fixture(5);
  const first=target(b,4,2),overlap=target(b,4,4),side=target(b,6,1),behind=target(b,4,0);
  b.rng=()=>.4;
  advance(b,2);
  const charge=cactus.cactusCast;
  assert.equal(charge.releaseAt-charge.start,4);
  assert.equal(shots(b).length,0);
  assert.equal(cactusAttackFrame(cactus,b.time),11);
  advanceTo(b,charge.releaseAt-FRAME);
  assert.equal(shots(b).length,0);
  assert.ok(cactusAttackFrame(cactus,b.time)<CACTUS_RELEASE_FRAME);
  advance(b,FRAME);
  assert.equal(shots(b).length,2);
  assert.ok(Math.abs(shots(b)[0].at-charge.releaseAt)<1e-8);
  assert.equal(cactusAttackFrame(cactus,b.time),CACTUS_RELEASE_FRAME);
  assert.ok(b.projectiles.every(shot=>Math.hypot(shot.vx,shot.vz)===15&&shot.t===0));
  advance(b,.4);
  assert.ok([first,overlap,side].every(unit=>unit.cactusWound&&unit.hp===unit.maxHp));
  assert.equal(behind.cactusWound,undefined);
  assert.equal(first.cactusWound.execute,false);
  assert.ok(cactusWoundTint(first.cactusWound,b.time+1.5)>.3);
  advanceTo(b,first.cactusWound.drainAt+.54);
  assert.ok(first.hp<first.maxHp&&first.hp>10);
  advanceTo(b,overlap.cactusWound.restoreAt+.04);
  assert.ok([first,overlap,side].every(unit=>unit.hp===10));
  assert.ok(cactusWoundTint(first.cactusWound,b.time)>.95);
  advance(b,2);
  assert.equal(first.cactusWound,undefined);
  assert.equal(behind.hp,behind.maxHp);

  const execution=fixture(5).b,victim=target(execution,4,3);
  execution.rng=()=>.3999;
  advance(execution,7.52);
  assert.ok(victim.hp>0&&victim.hp<victim.maxHp);
  assert.equal(cactusWoundTint(victim.cactusWound,execution.time),1);
  advance(execution,.7);
  assert.equal(victim.hp,0);
  assert.equal(execution.events.filter(event=>event.type==='death'&&event.id===victim.id&&event.cactusAsh).length,1);
});
