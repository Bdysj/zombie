import test from 'node:test';
import assert from 'node:assert/strict';
import {RULES,cellX,laneZ} from '../config.js';
import {Duel} from '../duel.js';
import {SNORKEL,SNORKEL_SKILLS,snorkelBlastAt,snorkelDecoys,snorkelProjectileStep} from '../snorkel-skill.js';
import {EFFECTS,attackRate,isAirborne,normalAccuracy,statusOf} from '../statuses.js';

const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} ≈ ${expected}`);
const lost=target=>target.maxHp-target.hp;
function advance(b,end){
  while(b.time<end-1e-8)b.step(Math.min(.01,end-b.time));
}
function plant(b,lane,col,kind='pea'){
  const u=b.addUnit('plants',kind,1,lane,col);
  Object.assign(u,{hp:10000,maxHp:10000,speed:0,cooldown:100});
  return u;
}
function setup(star,col=5,lane=4){
  const b=new Duel({starter:false,ai:false}),u=b.addUnit('zombies',SNORKEL,star,lane,col);
  u.speed=0;
  b.start();
  return {b,u};
}
function bolt(b,source,{x=source.x,lane=source.lane,mode='bolt',speed=9.5}={}){
  const shot={id:b.nextId++,source:source.id,team:source.team,attack:b.attackContext(source),
    kind:'pea',mode,x,z:laneZ(lane),lane,direction:source.direction,startX:x,t:0,duration:1,damage:20,speed};
  b.projectiles.push(shot);
  return shot;
}

test('a freeze can cancel a Snorkel cast between two projectiles in the same tick',()=>{
  const {b,u}=setup(4),shooter=plant(b,4,3);
  b.step(.01);
  assert.equal(u.snorkelCast?.star,4);
  b.rng=()=>0;
  const ice=bolt(b,shooter,{x:u.x-.2});
  Object.assign(ice,{kind:'frost',star:1});
  bolt(b,shooter,{x:u.x-.2});
  b.stepShots(.02);
  assert.equal(u.snorkelCast,undefined);
  assert.ok(statusOf(u,'freeze',b.time));
  near(lost(u),40);
  assert.equal(b.projectiles.length,0);
});

test('one-star swims to the near side, resurfaces once for double damage and resumes biting on cooldown',()=>{
  const {b,u}=setup(1),target=plant(b,4,4),spec=SNORKEL_SKILLS[1];
  b.step(.01);
  const {start}=u.snorkelCast;
  advance(b,start+spec.surface-.02);
  assert.ok(u.reserveSubmerged&&u.x<cellX(5)&&u.x>target.x);
  near(lost(target),0);
  advance(b,start+spec.hit);
  near(lost(target),u.damage*2);
  assert.equal(u.reserveSubmerged,false);
  advance(b,start+spec.duration);
  near(u.snorkelReadyAt-b.time,6);
  assert.equal(u.snorkelCast,undefined);
  advance(b,start+spec.hit+u.interval+.04);
  near(lost(target),u.damage*3);
});

test('three physical bubbles stop at the first plant and refresh shared suffocation without locking skills',()=>{
  const {b,u}=setup(2),target=plant(b,4,3),rear=plant(b,4,2),side=plant(b,3,3),spec=SNORKEL_SKILLS[2];
  b.step(.01);
  const {start}=u.snorkelCast;
  advance(b,start+spec.shots[0]+.03);
  near(lost(target),0);
  assert.equal(b.snorkelWater.length,1);
  advance(b,start+spec.duration);
  near(lost(target),u.damage*4.5);
  near(lost(rear)+lost(side),0);
  assert.equal(b.events.filter(event=>event.type==='snorkelWrap').length,3);
  assert.equal(u.reserveSubmerged,true);
  const effect=statusOf(target,'suffocation',b.time);
  near(effect.until-b.events.filter(event=>event.type==='snorkelWrap').at(-1).at,2);
  assert.equal(b.canAttack(target),true);
  assert.equal(b.canBasicAttack(target),false);
  const before=b.projectiles.length;
  b.launch(target,u,'bolt');
  assert.equal(b.projectiles.length,before);
  b.launch(target,u,'firework');
  assert.equal(b.projectiles.length,before+1);
  advance(b,effect.until);
  assert.equal(b.canBasicAttack(target),true);
  near(u.snorkelReadyAt-(start+spec.duration),10);
});

test('ghost dive makes three distinct legal decoys, dodges ordinary bullets and stops in front of the obstruction',()=>{
  const {b,u}=setup(3),target=plant(b,4,3,'classic-tallnut'),shooter=plant(b,4,0),spec=SNORKEL_SKILLS[3];
  target.fortressReadyAt=Infinity;
  b.step(.01);
  const {start}=u.snorkelCast;
  advance(b,start+.76);
  assert.equal(u.snorkelSubmerged,true);
  const decoys=snorkelDecoys(b,b.attackContext(shooter));
  assert.equal(new Set(decoys.map(d=>d.lane)).size,3);
  const decoy=decoys.find(target=>target.lane===3);
  const redirect=bolt(b,shooter,{x:decoy.x-.1,lane:3});
  b.stepShots(.02);
  assert.ok(redirect.done&&!decoy.decoy.active);
  decoys.find(target=>target.lane===4).decoy.active=false;
  const direct=bolt(b,shooter,{x:u.x-.18});
  b.stepShots(.04);
  near(lost(u),0);
  assert.ok(!direct.done);
  b.projectiles=[];
  const normalLob=bolt(b,shooter,{mode:'lob'});
  Object.assign(normalLob,{normalAttack:true,targetId:u.id,targetX:u.x,t:.99});
  b.stepShots(.04);
  near(lost(u),0);
  const lob=bolt(b,shooter,{mode:'lob'});
  Object.assign(lob,{targetId:u.id,targetX:u.x,t:.99});
  b.stepShots(.04);
  near(lost(u),20);
  advance(b,start+spec.hit);
  near(lost(target),u.damage*3*.8);
  assert.ok(u.x>target.x&&cellX(5)-u.x<=2*RULES.cell);
  assert.equal(u.snorkelSubmerged,false);
  const blind=statusOf(target,'blind',b.time);
  near(blind.until-b.time,4);
  near(normalAccuracy(target,b.time),.5);
  assert.equal(b.attackContext(target).targetTeam,'zombies');
  b.rng=()=>.60;
  b.launch(target,u,'bolt');
  assert.equal(b.projectiles.at(-1).missed,true);
  b.rng=()=>.30;
  b.launch(target,u,'bolt');
  assert.equal(b.projectiles.at(-1).missed,undefined);
  const x=u.x;
  advance(b,start+spec.duration);
  assert.equal(u.x,x);
  near(u.snorkelReadyAt-b.time,15);
});

test('tall-nut ground shock interrupts ghost dive before the ambush',()=>{
  const {b,u}=setup(3),target=plant(b,4,3,'classic-tallnut'),spec=SNORKEL_SKILLS[3];
  b.step(.01);
  const {start}=u.snorkelCast;
  advance(b,start+.76);
  assert.equal(u.snorkelSubmerged,true);
  advance(b,start+spec.hit);
  assert.equal(u.snorkelCast,undefined);
  assert.equal(u.snorkelSubmerged,undefined);
  assert.equal(statusOf(u,'stun',b.time)?.source,target.id);
  assert.ok(b.events.some(event=>event.id===u.id&&event.feedback==='fortressPulse'&&event.amount>0));
  near(lost(target),0);
  assert.ok(u.x>target.x&&u.snorkelReadyAt>b.time);
});

test('negative pressure rolls once per eligible shot, sweeps three forward lanes and explodes within its range',()=>{
  const {b,u}=setup(4),close=plant(b,4,4),nearEnd=plant(b,5,2),off=plant(b,6,2),outside=plant(b,4,1),back=plant(b,4,6);
  const spec=SNORKEL_SKILLS[4];
  b.step(.01);
  const {start}=u.snorkelCast;
  advance(b,start+.89);
  const shots=[bolt(b,close,{x:u.x-.58}),bolt(b,close,{x:u.x-.58}),bolt(b,close,{x:u.x-.58,mode:'lob'})];
  let rolls=0;
  b.rng=()=>[.49,.50][rolls++];
  shots.forEach(shot=>snorkelProjectileStep(b,shot,.01));
  assert.deepEqual(shots.map(shot=>Boolean(shot.done)),[true,false,false]);
  snorkelProjectileStep(b,shots[1],.01);
  assert.equal(rolls,2);
  b.projectiles=[];
  advance(b,start+spec.duration);
  near(lost(close),u.damage*3.5);
  near(lost(nearEnd),u.damage*5.5);
  near(lost(off)+lost(outside)+lost(back),0);
  near(attackRate(nearEnd,b.time),.70);
  near(u.x,cellX(5));
  near(u.snorkelReadyAt-b.time,20);
});

test('abyss covers full rows, halves opposing bullets, lifts only the model and blasts after a 0.3-second hold',()=>{
  const {b,u}=setup(5),targets=[plant(b,3,0),plant(b,4,6),plant(b,5,1)],outside=plant(b,6,3);
  const spec=SNORKEL_SKILLS[5];
  b.step(.01);
  const {start}=u.snorkelCast;
  advance(b,start+spec.field+.04);
  for(const target of targets)near(attackRate(target,b.time),.6);
  near(attackRate(outside,b.time),1);
  const inArea=bolt(b,targets[0],{x:cellX(0)+.40,lane:3}),other=bolt(b,outside),lob=bolt(b,targets[0],{mode:'lob'});
  near(snorkelProjectileStep(b,inArea,.10),.05);
  near(snorkelProjectileStep(b,other,.10),.10);
  near(snorkelProjectileStep(b,lob,.10),.10);
  Object.assign(lob,{normalAttack:true,targetX:u.x});
  near(snorkelProjectileStep(b,lob,.10),.05);
  b.projectiles=[];
  advance(b,start+spec.jets[0]+spec.jetSpacing*2+.01);
  for(const target of targets){
    near(lost(target),u.damage);
    assert.ok(target.snorkelLift&&!isAirborne(target,b.time));
  }
  const tiles=targets.map(({x,lane,col})=>({x,lane,col}));
  advance(b,start+spec.collapse+.17);
  targets.forEach(target=>near(lost(target),u.damage*4));
  assert.equal(b.events.filter(event=>event.type==='snorkelJet').length,12);
  assert.equal(b.events.some(event=>event.type==='snorkelBlast'),false);
  advance(b,start+snorkelBlastAt(spec));
  for(const target of targets){
    near(lost(target),u.damage*10);
    near(statusOf(target,'stun',b.time).until-b.time,2);
    near(statusOf(target,'suffocation',b.time).until-b.time,3);
    near(statusOf(target,'corrosion',b.time).until-b.time,5);
  }
  near(lost(outside),0);
  assert.deepEqual(targets.map(({x,lane,col})=>({x,lane,col})),tiles);
  advance(b,start+spec.duration);
  near(u.x,cellX(5));
  near(u.snorkelReadyAt-b.time,35);
  for(const target of targets)near(attackRate(target,b.time),1);
});

test('interrupting a field removes only its own modifier and leaves already released bubbles in flight',()=>{
  const {b,u}=setup(5),target=plant(b,4,3);
  b.step(.01);
  advance(b,u.snorkelCast.start+SNORKEL_SKILLS[5].field+.05);
  b.applyStatus(target,EFFECTS.attackSlow(4,{source:1000,attackRate:.20}));
  b.hit(u,u.hp,{execute:true});
  near(attackRate(target,b.time),.8);
  assert.equal(u.snorkelCast,undefined);

  const next=setup(2),enemy=plant(next.b,4,3);
  next.b.step(.01);
  advance(next.b,next.u.snorkelCast.start+.24);
  next.b.applyStatus(next.u,EFFECTS.stun(2));
  assert.equal(next.u.snorkelCast,undefined);
  assert.equal(next.b.snorkelWater.length,1);
  advance(next.b,1.2);
  near(lost(enemy),next.u.damage*1.5);
});

test('an outer-lane cast uses the three nearest real lanes for its entire field',()=>{
  const {b,u}=setup(5,5,0),secondNeighbor=plant(b,2,0),outside=plant(b,3,2);
  b.step(.01);
  const {start,domainLane}=u.snorkelCast;
  assert.equal(domainLane,1);
  advance(b,start+SNORKEL_SKILLS[5].field+.01);
  near(attackRate(secondNeighbor,b.time),.6);
  near(attackRate(outside,b.time),1);
});
