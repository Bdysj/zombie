import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {POTATO_MINE,RULES,cellX,laneZ} from '../config.js';
import {REPEATER,REPEATER_HIT_LIMIT,REPEATER_RADIUS} from '../repeater-skill.js';
import {statusOf} from '../statuses.js';

const FRAME=1/60;
function advance(b,until){while(b.time+1e-8<until)b.step(FRAME);}
function unit(b,lane,col){
  return Object.assign(b.addUnit('zombies','normal',1,lane,col),{hp:9000,maxHp:9000,speed:0,range:0,damage:0,cooldown:60});
}
function fixture(star){
  const b=new Duel({starter:false,ai:false}),p=b.addUnit('plants',REPEATER,star,4,2);
  b.start();
  return {b,p};
}

test('the two mouths releases are separate and the second directional shot aims behind',()=>{
  const {b,p}=fixture(2);
  const front=unit(b,4,3),behind=unit(b,5,1);
  advance(b,.14);
  assert.equal(b.events.filter(e=>e.type==='mouthRelease').length,0);
  advance(b,.84);
  const shots=b.events.filter(e=>e.type==='fire'&&e.source===p.id);
  assert.deepEqual(shots.map(s=>s.targetId),[front.id,behind.id]);
  assert.deepEqual(b.events.filter(e=>e.type==='mouthRelease').map(e=>e.direction),[1,-1]);
  assert.ok(front.hp<front.maxHp&&behind.hp<behind.maxHp);
});

test('two-star repeater merges from the shop during regular fire, while a split pea names the mismatch',()=>{
  const {b,p}=fixture(2);
  const tile={lane:p.lane,col:p.col};
  const split=b.addUnit('plants','classic-split-pea',2,5,2);
  unit(b,4,3);
  b.shops.plants[0]={unit:REPEATER,star:2};
  const coins=b.economy.plants;
  const blocked=b.place('plants',0,split.lane,split.col);
  assert.deepEqual(blocked,{ok:false,message:'地块上是 2 星裂荚射手，不能与双发射手合并'});
  assert.equal(b.economy.plants,coins);
  assert.equal(b.shops.plants[0].unit,REPEATER);
  assert.equal(split.star,2);

  advance(b,.05);
  assert.ok(p.repeaterFollow);
  const launched=b.projectiles.find(shot=>shot.source===p.id);
  assert.ok(launched);
  assert.equal(b.placementPreview('plants',0,tile.lane,tile.col).q,p);
  assert.deepEqual(b.place('plants',0,tile.lane,tile.col),{ok:true,id:p.id});
  assert.equal(p.star,3);
  assert.equal(p.repeaterFollow,undefined);
  assert.ok(b.projectiles.includes(launched));
  assert.equal(b.economy.plants,coins-5);
  assert.equal(b.events.filter(e=>e.type==='merge'&&e.id===p.id).length,1);
});

test('the merge preview identifies a matching unit that is still rebuilding',()=>{
  const {b,p}=fixture(2);
  b.shops.plants[0]={unit:REPEATER,star:2};
  p.rebirthLeft=.65;
  assert.deepEqual(b.placementPreview('plants',0,p.lane,p.col),{ok:false,message:'正在升星，重塑完成后可再次合并'});
  advance(b,.7);
  assert.equal(b.placementPreview('plants',0,p.lane,p.col).q,p);
});

test('repeater movement leaves a three-second trap on the vacated tile and applies shared bind on entry',()=>{
  const {b,p}=fixture(3);
  unit(b,4,5);
  b.rng=()=>0;
  advance(b,.72);
  assert.equal(b.repeaterVines.length,1);
  const [vine]=b.repeaterVines;
  assert.deepEqual([vine.lane,vine.col],[4,2]);
  assert.deepEqual([p.lane,p.col],[0,0]);
  const crossing=unit(b,4,2);
  advance(b,.88);
  const status=statusOf(crossing,'bind',b.time);
  assert.ok(status&&Math.abs(status.until-status.started-1.5)<1e-8);
  assert.equal(b.canMove(crossing),false);
  assert.ok(Math.abs(vine.until-vine.start-3)<1e-8);
  assert.equal(b.repeaterVines.length,1);
});

test('a successful fourth-star hit plants a real three-star mine in the target cell',()=>{
  for(const [roll,expected] of [[.099,1],[.10,0]]){
    const {b}=fixture(4);
    const target=unit(b,4,3);
    b.rng=()=>roll;
    advance(b,.62);
    const mines=b.units.filter(u=>u.kind===POTATO_MINE);
    assert.equal(mines.length,expected);
    if(expected)assert.deepEqual([mines[0].star,mines[0].lane,mines[0].x],[3,4,target.x]);
  }
});

test('five stars charge, teleport into the group, reflect peas and withdraw to a free cell',()=>{
  const {b,p}=fixture(5);
  const enemies=[[3,4],[4,4],[5,4],[4,5]].map(([lane,col])=>unit(b,lane,col));
  advance(b,.5);
  const chargeEnd=p.skill.until;
  assert.equal(p.skill.phase,'charge');
  assert.ok(Math.abs(chargeEnd-p.skill.start-2)<1e-8);
  assert.equal(p.x,cellX(2));
  advance(b,chargeEnd);
  const storm=p.skill;
  assert.equal(storm.phase,'active');
  assert.ok(p.x>=cellX(3));
  assert.ok(storm.peas.length>70);
  assert.equal(storm.until-storm.start,5);
  advance(b,storm.start+.78);
  assert.ok(storm.sparks.length>0);
  assert.ok(storm.peas.every(pea=>pea.y>=0&&Math.hypot(pea.x,pea.y,pea.z)<=REPEATER_RADIUS+1e-8));
  advance(b,storm.until);
  assert.equal(p.skill,null);
  assert.equal(p.cooldown,20);
  assert.equal(b.placementBlockers(p,p.lane,p.col).length,0);
  assert.ok(enemies.some(enemy=>enemy.hp<enemy.maxHp));
});

function stormFixture(){
  const {b,p}=fixture(5);
  unit(b,4,4);
  advance(b,2.05);
  b.applyStatus(p,{kind:'bind',duration:6});
  b.drain();
  return {b,p,storm:p.skill};
}

test('storm removes 20% of current HP on each of the first nineteen contacts and executes after the twentieth',()=>{
  const {b,p,storm}=stormFixture();
  const first=unit(b,p.lane,p.col),second=unit(b,p.lane,p.col);
  const miss=unit(b,p.lane+1,p.col);
  first.classicWard=5000;
  const flying=(y,z)=>({x:-.55,y,z,vx:22,vy:0,vz:0});
  storm.peas=[flying(.8,0),flying(3,laneZ(miss.lane)-laneZ(p.lane))];
  advance(b,b.time+FRAME);
  assert.equal(first.hp,7200);
  assert.equal(second.hp,7200);
  assert.equal(miss.hp,9000);
  assert.equal(first.classicWard,5000);
  const [initial]=storm.peas;
  initial.x=-.55;
  advance(b,b.time+FRAME);
  assert.equal(first.hp,7200);
  assert.equal(storm.hitCounts[first.id],1);
  storm.peas=Array.from({length:REPEATER_HIT_LIMIT-2},()=>flying(.8,0));
  advance(b,b.time+FRAME);
  for(const target of [first,second]){
    assert.equal(storm.hitCounts[target.id],19);
    assert.ok(Math.abs(target.hp-9000*.8**19)<1e-8);
    assert.equal(target.repeaterExecution,undefined);
  }
  storm.peas=Array.from({length:7},()=>flying(.8,0));
  advance(b,b.time+FRAME);
  for(const target of [first,second]){
    assert.equal(storm.hitCounts[target.id],20);
    assert.equal(target.hp,1);
    assert.equal(target.repeaterExecution.source,p.id);
    assert.equal(target.repeaterExecution.until,b.time+1);
  }
  const executeAt=first.repeaterExecution.until;
  advance(b,executeAt-FRAME);
  assert.ok([first,second].every(target=>target.hp===1&&b.units.includes(target)));
  advance(b,executeAt);
  assert.ok([first,second].every(target=>target.hp===0&&!b.units.includes(target)));
  assert.deepEqual(b.events.filter(e=>e.type==='repeaterExecute').map(e=>e.id),[first.id,second.id]);
  assert.equal(first.classicWard,5000);
  assert.equal(miss.hp,9000);
});

test('storm pebbles preserve their higher speed and generate distinct floor and inward wall ricochets',()=>{
  const {b,storm}=stormFixture();
  assert.equal(REPEATER_RADIUS,4*RULES.cell);
  assert.ok(storm.peas.every(p=>Math.hypot(p.vx,p.vy,p.vz)>=16-1e-8));
  storm.sparks=[];
  storm.peas=[
    {x:.9,y:.04,z:-.1,vx:5,vy:-20,vz:4},
    {x:Math.sqrt(REPEATER_RADIUS**2-.4**2)-.04,y:.4,z:0,vx:21,vy:0,vz:2},
  ];
  advance(b,b.time+FRAME);
  const floor=storm.sparks.find(s=>s.surface==='floor'),wall=storm.sparks.find(s=>s.surface==='wall');
  assert.ok(floor&&wall&&floor.dy>=.44);
  assert.ok(wall.nx*wall.dx+wall.ny*wall.dy+wall.nz*wall.dz>=.30-1e-8);
  assert.ok(storm.peas.every(p=>p.y>=0&&Math.hypot(p.x,p.y,p.z)<=REPEATER_RADIUS+1e-8));
});

test('the final fractional hit marks the target for a one-second execution that survives the end of the dome',()=>{
  const {b,p,storm}=stormFixture();
  const target=unit(b,p.lane,p.col);
  target.hp=1.15;
  storm.peas=[];
  advance(b,storm.until-.2);
  storm.peas=[{x:-.55,y:.8,z:0,vx:22,vy:0,vz:0}];
  advance(b,b.time+FRAME);
  assert.ok(Math.abs(target.hp-.92)<1e-8);
  assert.equal(storm.hitCounts[target.id],1);
  const mark=target.repeaterExecution;
  assert.equal(mark.source,p.id);
  assert.ok(Math.abs(mark.until-b.time-1)<1e-8);
  b.hit(target,10,{source:p.id,damageMode:'fixed'});
  assert.ok(target.hp>0);
  advance(b,mark.until-FRAME);
  assert.equal(p.skill,null);
  assert.ok(b.units.includes(target));
  assert.ok(!b.events.some(e=>e.type==='repeaterExecute'&&e.id===target.id));
  advance(b,mark.until);
  assert.equal(target.hp,0);
  assert.equal(b.events.filter(e=>e.type==='repeaterExecute'&&e.id===target.id).length,1);
  assert.equal(b.events.filter(e=>e.type==='death'&&e.id===target.id).length,1);
});
