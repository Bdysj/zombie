import assert from 'node:assert/strict';
import test from 'node:test';
import {abilityInfo} from '../abilities.js';
import {Duel} from '../duel.js';
import {RULES,cellX} from '../config.js';
import {PUFF_SHROOM,SPLIT_PEA} from '../plant-skill-projectiles.js';
import {SPLIT_STARS,splitBeamMeeting,splitCoreHoldAt,splitFinaleAt} from '../split-pea-skill.js';
import {PUFF_STARS,puffFinaleAt} from '../puff-shroom-skill.js';
import {statusOf} from '../statuses.js';

const FRAME=1/60;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const advance=(b,to)=>{while(b.time+1e-8<to)b.step(FRAME);};
function fixture(kind,star,lane=4,col=3){
  const b=new Duel({ai:false,starter:false});
  const u=b.addUnit('plants',kind,star,lane,col);
  u.cooldown=1000;
  b.start();
  return {b,u};
}
function zombie(b,lane,col){
  const z=b.addUnit('zombies','normal',1,lane,col);
  return Object.assign(z,{hp:1e4,maxHp:1e4,speed:0,range:0,cooldown:1000});
}
const hits=(b,target,feedback)=>b.events.filter(e=>e.type==='hit'&&e.id===target.id&&e.feedback===feedback);

test('each skill profile has a distinct skill name and configured duration and cooldown',()=>{
  for(const [kind,stars] of [[SPLIT_PEA,SPLIT_STARS],[PUFF_SHROOM,PUFF_STARS]]){
    assert.equal(new Set(stars.map((_,i)=>abilityInfo(kind,i+1).name)).size,5);
    for(const [i,s] of stars.entries()){
      const {b,u}=fixture(kind,i+1);
      zombie(b,4,4);
      advance(b,FRAME);
      near(u.skill.end-u.skill.start,s.duration);
      near((u.splitReadyAt??u.puffReadyAt)-u.skill.end,s.cooldown);
    }
  }
});

test('returning peas cross the board and hit the same unit once per leg with the configured power',()=>{
  const {b,u}=fixture(SPLIT_PEA,2);
  const left=zombie(b,4,1),right=zombie(b,4,5),other=zombie(b,3,4);
  advance(b,1.75);
  assert.equal(b.events.filter(e=>e.type==='splitTurn').length,2);
  for(const target of [left,right]){
    const direct=hits(b,target,'splitShot');
    assert.equal(direct.length,3);
    for(const [i,event] of direct.entries())near(event.damageAmount,(i===0?1.5:2)*u.damage);
    assert.ok(b.events.some(e=>e.type==='splitPushLaunch'&&e.id===target.id));
  }
  assert.equal(other.hp,other.maxHp);
});

test('three distinct rear traps persist for 15 seconds and trigger a bound homing follow-up',()=>{
  const {b,u}=fixture(SPLIT_PEA,3);
  zombie(b,4,6);
  const target=zombie(b,3,6);
  advance(b,1.24);
  const traps=b.plantFields.filter(f=>f.type==='splitTrap');
  assert.equal(traps.length,3);
  assert.equal(new Set(traps.map(f=>f.x)).size,3);
  for(const trap of traps){near(trap.end-trap.armed,15);assert.ok(trap.x<u.x);}
  const trap=traps[0];
  Object.assign(target,{x:trap.x,lane:trap.lane});
  advance(b,2.0);
  assert.equal(b.plantFields.filter(f=>f.type==='splitTrap').length,2);
  near(hits(b,target,'splitMine')[0].damageAmount,u.damage*2.5);
  near(hits(b,target,'splitShot')[0].damageAmount,u.damage*1.5);
  assert.ok(statusOf(target,'bind',b.time));
  u.splitReadyAt=1000;
  advance(b,Math.max(...traps.map(f=>f.end)));
  assert.equal(b.plantFields.length,0);
});

test('a rear-row corner still provides three distinct in-bounds trap positions',()=>{
  const {b,u}=fixture(SPLIT_PEA,3,0,0);
  zombie(b,0,5);
  advance(b,1.24);
  const traps=b.plantFields.filter(f=>f.type==='splitTrap');
  assert.equal(traps.length,3);
  assert.equal(new Set(traps.map(f=>f.lane)).size,3);
  assert.ok(traps.every(trap=>trap.x<u.x&&trap.x>=cellX(0)-RULES.cell*.5));
});

test('the split whirlwind applies twelve quarter-second ticks, corrosion and the ending shockwave inside three cells',()=>{
  const {b,u}=fixture(SPLIT_PEA,4);
  const target=zombie(b,6,4),outside=zombie(b,8,4);
  advance(b,3.05);
  assert.equal(hits(b,target,'splitSweep').length,12);
  near(hits(b,target,'splitFinale')[0].damageAmount,u.damage*2.5);
  assert.equal(statusOf(target,'corrosion',b.time).defenseReduction,.25);
  assert.equal(outside.hp,outside.maxHp);
  assert.equal(u.x,cellX(3));
});

test('inward beams pull only along the firing lane, and the collision explosion reaches three rows',()=>{
  const {b,u}=fixture(SPLIT_PEA,5);
  const front=zombie(b,4,5),rear=zombie(b,4,0),side=zombie(b,5,6),outside=zombie(b,6,6);
  advance(b,FRAME);
  const spec=SPLIT_STARS[4],start=u.skill.start;
  advance(b,start+splitFinaleAt(spec)-FRAME);
  assert.ok(front.x<cellX(5));
  assert.ok(rear.x>cellX(0));
  assert.ok(hits(b,front,'splitSweep').length>0);
  assert.equal(hits(b,side,'splitSweep').length,0);
  advance(b,start+5);
  for(const target of [front,rear,side]){
    near(hits(b,target,'splitFinale')[0].damageAmount,u.damage*6);
    assert.ok(statusOf(target,'stun',b.time));
  }
  assert.equal(outside.hp,outside.maxHp);
  assert.equal(u.x,cellX(3));
  assert.equal(u.skill,null);
});

test('linked beam pushes slide inward without tile snaps and the black-gold hold precedes explosion damage',()=>{
  const {b,u}=fixture(SPLIT_PEA,5);
  const left=[zombie(b,4,0),zombie(b,4,1)],right=[zombie(b,4,6),zombie(b,4,5)];
  advance(b,FRAME);
  const start=u.skill.start,s=SPLIT_STARS[4],meeting=splitBeamMeeting(s),hold=splitCoreHoldAt(s);
  assert.ok(meeting<hold);
  near(splitFinaleAt(s)-hold,.30);
  const units=[...left,...right];
  const startDistances=units.map(z=>Math.abs(z.x-u.x)),distances=startDistances.slice();
  while(b.time+FRAME<start+splitFinaleAt(s)){
    b.step(FRAME);
    for(const [i,z] of units.entries()){
      const d=Math.abs(z.x-u.x);
      assert.ok(d<=distances[i]+1e-8,'a target should never snap away from the center');
      distances[i]=d;
    }
  }
  assert.ok(distances.every((d,i)=>startDistances[i]-d>RULES.cell*.7));
  assert.equal(left[1].col,u.col);
  assert.equal(right[1].col,u.col);
  assert.ok(left[1].x-left[0].x>=.419&&right[0].x-right[1].x>=.419);
  assert.ok(!b.events.some(e=>e.type==='splitFinale'));
  advance(b,start+splitFinaleAt(s)+FRAME);
  assert.equal(b.events.filter(e=>e.type==='splitFinale').length,1);
  assert.ok(units.every(z=>hits(b,z,'splitFinale').length===1));
});

test('opposing slides leave enough space when the center cell is empty',()=>{
  const {b,u}=fixture(SPLIT_PEA,5,4,0);
  const left=zombie(b,4,2),right=zombie(b,4,4);
  advance(b,3.9);
  assert.ok(left.x>cellX(2)&&right.x<cellX(4));
  assert.ok(right.x-left.x>=.419);
  assert.ok(left.col===3||right.col===3);
  assert.equal(u.x,cellX(0));
});

test('five fog seconds deliver exactly ten poison ticks and reduce movement only in the forward cone',()=>{
  const {b,u}=fixture(PUFF_SHROOM,2,4,2);
  const center=zombie(b,4,3),edge=zombie(b,5,4),behind=zombie(b,4,1),out=zombie(b,7,5);
  advance(b,.66);
  near(b.statuses.movementFactor(center),.8);
  near(b.statuses.movementFactor(edge),.8);
  for(const target of [behind,out])near(b.statuses.movementFactor(target),1);
  advance(b,5.58);
  for(const target of [center,edge]){
    assert.equal(hits(b,target,'puffFog').length,10);
    near(target.hp,target.maxHp-u.damage*.4*10);
    near(b.statuses.movementFactor(target),1);
  }
  for(const target of [behind,out])assert.equal(target.hp,target.maxHp);
});

test('a parasitized death spreads only once and marks up to three nearest enemies',()=>{
  const {b,u}=fixture(PUFF_SHROOM,3);
  const root=zombie(b,4,4);
  advance(b,1.31);
  assert.equal(hits(b,root,'puffShot').length,3);
  near(statusOf(root,'poison',b.time).damagePerSecond,u.damage*.60);
  const next=[zombie(b,3,4),zombie(b,5,4),zombie(b,4,5),zombie(b,3,5)];
  b.hit(root,root.hp,{execute:true});
  advance(b,b.time+FRAME);
  assert.ok(b.events.some(e=>e.type==='puffBurst'&&e.id===root.id));
  assert.equal(next.filter(t=>t.puffInfections?.[0]?.generation===1).length,3);
  const later=zombie(b,2,4);
  b.hit(next[0],next[0].hp,{execute:true});
  advance(b,b.time+FRAME);
  assert.ok(!later.puffInfections?.length);
});

test('six clones can grow even in the corner, fire independently, and all burst together after six seconds',()=>{
  const {b,u}=fixture(PUFF_SHROOM,4,0,0);
  const target=zombie(b,0,2);
  const friend=b.addUnit('plants','pea',1,0,1);
  friend.cooldown=1000;
  advance(b,1.41);
  const clones=b.plantFields.filter(f=>f.type==='puffClone');
  assert.equal(clones.length,6);
  assert.equal(new Set(clones.map(f=>`${f.x},${f.lane}`)).size,6);
  assert.ok(clones.some(f=>f.x===friend.x&&f.lane===friend.lane));
  assert.ok(b.projectiles.some(shot=>shot.clone&&shot.damage===u.damage*.50));
  for(const field of clones)near(field.end-field.start,6);
  const expire=clones[0].end;
  advance(b,expire);
  assert.equal(b.plantFields.length,0);
  assert.equal(new Set(b.events.filter(e=>e.type==='puffBurst'&&e.star===4).map(e=>e.at)).size,1);
  assert.equal(b.events.filter(e=>e.type==='puffBurst'&&e.star===4).length,6);
  assert.ok(hits(b,target,'puffDeath').length);
  assert.ok(statusOf(target,'corrosion',b.time));
  assert.equal(u.x,cellX(0));
});

test('deep rain hits the entire board, shares one fifth of direct health loss once, and detonates all marked targets',()=>{
  const {b,u}=fixture(PUFF_SHROOM,5);
  const targets=[zombie(b,0,0),zombie(b,4,3),zombie(b,8,6)];
  advance(b,2.05);
  assert.ok(targets.every(t=>t.puffInfections?.[0]?.star===5));
  const initial=targets.map(t=>t.hp);
  b.hit(targets[0],100,{source:u.id,shieldFace:null});
  near(initial[0]-targets[0].hp,100);
  for(const i of [1,2])near(initial[i]-targets[i].hp,10);
  const shares=b.events.filter(e=>e.type==='hit'&&e.feedback==='puffShared'&&Math.abs(e.at-b.time)<1e-8);
  assert.equal(shares.length,2);
  advance(b,u.skill.start+puffFinaleAt(PUFF_STARS[4])+FRAME);
  for(const t of targets){
    assert.equal(hits(b,t,'puffRain').length,8);
    near(hits(b,t,'puffFinale')[0].damageAmount,u.damage*4);
    assert.equal(statusOf(t,'weakness',b.time).attackReduction,.20);
    assert.equal(statusOf(t,'corrosion',b.time).defenseReduction,.25);
  }
  advance(b,5.05);
  assert.equal(u.skill,null);
  assert.equal(u.col,3);
});

test('a chain through already-marked zombies stops dealing splash damage after two additional waves',()=>{
  const {b,u}=fixture(PUFF_SHROOM,5);
  const line=[0,1,2,3,4].map(col=>zombie(b,4,col));
  line.forEach((target,i)=>{target.x=cellX(0)+i*RULES.cell;});
  advance(b,2.02);
  for(const target of line)target.hp=1;
  b.hit(line[0],1,{execute:true});
  advance(b,b.time+FRAME);
  assert.deepEqual(line.map(t=>t.hp),[0,0,0,0,1]);
  assert.deepEqual(b.events.filter(e=>e.type==='puffBurst').map(e=>e.depth),[0,1,2,3]);
});
