import assert from 'node:assert/strict';
import test from 'node:test';
import {Duel} from '../duel.js';
import {RULES,SNAPPING_VINE} from '../config.js';
import {statusOf} from '../statuses.js';

const STEP=1/120;
const advance=(b,seconds)=>{for(let i=0;i<Math.round(seconds/STEP);i++)b.step(STEP);};
const events=(b,type)=>b.events.filter(e=>e.type===type);
const close=(a,c)=>assert.ok(Math.abs(a-c)<1e-8,`${a} expected ${c}`);

function field(star,lane=4,col=1){
  const battle=new Duel({starter:false,ai:false});
  const caster=battle.addUnit('plants',SNAPPING_VINE,star,lane,col);
  battle.start();
  return {battle,caster};
}

function enemy(b,lane,col,hp=3000){
  const unit=b.addUnit('zombies','shell',1,lane,col);
  unit.hp=unit.maxHp=hp;unit.damage=unit.speed=unit.range=0;
  return unit;
}

test('bite starts in melee range and deals one normal hit on the snap',()=>{
  const {battle,caster}=field(1);
  const near=enemy(battle,4,2),far=enemy(battle,4,3),adjacent=enemy(battle,5,2);
  advance(battle,.46);
  assert.equal(near.hp,3000);
  advance(battle,.16);
  assert.equal(near.hp,3000-caster.damage);
  assert.equal(far.hp,3000);
  assert.equal(adjacent.hp,3000);
  assert.equal(events(battle,'vineSnap').length,1);
});

test('two-star bite uses the exact 20% threshold and waits for the swallow animation',()=>{
  for(const roll of [.1999,.2]){
    const {battle,caster}=field(2);
    const target=enemy(battle,4,2);
    battle.rng=()=>roll;
    advance(battle,.61);
    if(roll>=.2){assert.equal(target.hp,3000-caster.damage);assert.equal(target.vineSwallow,undefined);continue;}
    assert.equal(target.hp,3000);
    assert.equal(battle.canMove(target),false);
    assert.equal(battle.canAttack(target),false);
    assert.equal(target.vineSwallow.source,caster.id);
    assert.equal(events(battle,'vineEat').length,0);
    advance(battle,.27);
    assert.equal(target.hp,0);
    assert.equal(events(battle,'death')[0].swallowed,true);
    assert.equal(events(battle,'vineEat').length,1);
  }
});

test('three-star bite checks all nine forward cells and rolls 30% independently',()=>{
  const {battle,caster}=field(3);
  const inRange=[3,4,5].flatMap(lane=>[2,3,4].map(col=>enemy(battle,lane,col)));
  const outside=[enemy(battle,2,2),enemy(battle,4,5),enemy(battle,4,0)];
  let rolls=0;
  battle.rng=()=>++rolls%2?.2999:.3;
  advance(battle,.88);
  assert.equal(rolls,9);
  assert.equal(events(battle,'vineEat').length,5);
  assert.ok(inRange.every((unit,index)=>Math.abs(unit.hp-(index%2?3000-caster.damage:0))<1e-8));
  assert.ok(outside.every(unit=>unit.hp===3000));
});

test('two rows launch after one second and consecutive hits extend poison and stun',()=>{
  const {battle,caster}=field(4);
  const main=enemy(battle,4,2),above=enemy(battle,3,3),outside=enemy(battle,6,2);
  battle.rng=()=>.9;
  advance(battle,.99);
  assert.equal(battle.vineFragments.length,0);
  advance(battle,.13);
  assert.equal(battle.vineFragments.length,6);
  assert.deepEqual([...new Set(battle.vineFragments.map(shot=>shot.lane))],[4,3]);
  advance(battle,.73);
  for(const unit of [main,above]){
    assert.equal(events(battle,'vineFragmentHit').filter(e=>e.id===unit.id).length,3);
    for(const [status,duration] of [['poison',9],['stun',3]]){
      const applied=statusOf(unit,status,battle.time);
      close(applied.until-applied.started,duration);
    }
  }
  assert.equal(outside.hp,3000);
  assert.ok(caster.cooldown>5.6&&caster.cooldown<6);
  advance(battle,5.6);
  assert.equal(events(battle,'vineSpit').length,1);
});

test('five distinct seeds gather slowly; collected parts arrive before the ten-second heavy roll',()=>{
  const {battle,caster}=field(5);
  const victims=[enemy(battle,1,2,1),enemy(battle,2,5),enemy(battle,3,3),enemy(battle,4,3),enemy(battle,5,5),enemy(battle,7,2),enemy(battle,8,6)];
  battle.rng=()=>.01;
  advance(battle,1.12);
  const [roller]=battle.vineRollers;
  assert.equal(new Set(roller.seeds.map(seed=>seed.part)).size,5);
  assert.equal(new Set(roller.seeds.map(seed=>`${seed.x}:${seed.lane}`)).size,5);
  const distances=roller.seeds.map(seed=>Math.hypot(seed.x-roller.x,(seed.lane-roller.lane)*RULES.laneGap));
  assert.deepEqual(distances,[...distances].sort((a,c)=>a-c));
  assert.equal(roller.parts.length,0);
  assert.ok(roller.rollAt-Math.max(...roller.seeds.map(seed=>seed.until))>2.5);
  advance(battle,roller.gatherAt-battle.time+.05);
  assert.equal(roller.phase,'gather');
  assert.equal(events(battle,'vineRollHit').length,0);
  advance(battle,roller.rollAt-battle.time+.05);
  assert.equal(roller.phase,'roll');
  assert.equal(roller.parts.length,5);
  while(!roller.incoming.length&&battle.time<14)advance(battle,STEP);
  assert.ok(roller.incoming.length>0);
  assert.equal(roller.parts.length,5);
  const arrival=roller.incoming[0].until;
  advance(battle,arrival-battle.time+.05);
  assert.ok(roller.parts.length>5);
  while(roller.parts.length<20&&battle.time<38)advance(battle,.1);
  assert.equal(roller.parts.length,20);
  assert.equal(events(battle,'death').length,0);
  assert.equal(victims[0].hp,1);
  assert.equal(events(battle,'vineAbsorb').length,15);
  assert.ok(victims.every(unit=>(unit.vineLostParts?.length??0)<=4));
  const impacts=events(battle,'vineRollHit');
  assert.ok(impacts.every(e=>new Set(e.cells.map(cell=>`${cell.lane}:${cell.col}`)).size===4));
  assert.ok(new Set(impacts.map(e=>e.targetId)).size>=4);
  close(roller.fullUntil-roller.fullAt,10);
  advance(battle,5);
  assert.ok(events(battle,'vineRollHit').filter(e=>e.execute).length>=2);
  assert.equal(events(battle,'vineAbsorb').length,15);
  assert.equal(roller.phase,'roll');
  assert.equal(battle.vineRollers.length,1);
  advance(battle,roller.fullUntil-battle.time+.04);
  assert.equal(roller.phase,'break');
  close(caster.vineReadyAt-roller.breakAt,10);
  advance(battle,1.1);
  assert.equal(battle.vineRollers.length,0);
  enemy(battle,4,3);
  advance(battle,caster.vineReadyAt-battle.time-.1);
  assert.equal(caster.skill,null);
  advance(battle,.2);
  assert.equal(caster.skill.kind,SNAPPING_VINE);
});
