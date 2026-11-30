import test from 'node:test';
import assert from 'node:assert/strict';
import {Group, Object3D} from '../three.js';
import {RULES,cellX,laneZ} from '../config.js';
import {UnitDrag} from '../unit-drag.js';

function fixture(){
  const unit={id:1,team:'plants',x:-3,lane:3,hp:100};
  const root=new Group(),shadow=new Object3D();
  root.position.set(unit.x,.08,laneZ(unit.lane));
  shadow.position.y=.035;
  shadow.material={opacity:.3};
  root.add(shadow);
  const actors={entries:new Map([[unit.id,{root,shadow}]])};
  const battle={playerTeam:unit.team,units:[unit],canArrange:()=>true,arrangeLocked:()=>false,canMove:()=>true};
  return {unit,root,shadow,actors,battle,drag:new UnitDrag()};
}

test('carrying lifts the drawn actor, leaves the shadow grounded and restores combat coordinates',()=>{
  const {unit,root,shadow,actors,battle,drag}=fixture();
  const start=root.position.toArray();
  const pose=drag.begin(unit,{x:unit.x,z:laneZ(unit.lane)});
  drag.follow(pose,{x:-1,z:0});
  const restore=drag.pose(battle,actors,.13,false);
  assert.ok(root.position.x>-1.1&&root.position.y>.7);
  assert.ok(Math.abs(root.position.y+shadow.position.y-.115)<1e-8);
  assert.deepEqual([unit.x,unit.lane],[-3,3]);
  restore();
  assert.deepEqual(root.position.toArray(),start);
  assert.equal(shadow.material.opacity,.3);
});

test('a cancelled or rejected drag lands at the current authoritative position',()=>{
  const {unit,root,actors,battle,drag}=fixture();
  const pose=drag.begin(unit,{x:unit.x,z:laneZ(unit.lane)});
  drag.follow(pose,{x:1,z:0});
  drag.pose(battle,actors,.13,false)();
  battle.canArrange=()=>false;
  const restore=drag.pose(battle,actors,.19,false);
  assert.equal(pose.phase,'land');
  assert.equal(pose.lift,0);
  assert.ok(root.scale.y<1);
  restore();
  drag.pose(battle,actors,.1,false);
  assert.equal(drag.active,null);
  assert.equal(root.position.x,unit.x);
  drag.begin(unit,{x:unit.x,z:laneZ(unit.lane)});
  drag.pose(battle,actors,0,true);
  assert.equal(drag.active,null);
});

test('carrying a large unit to either corner keeps its full footprint on the board',()=>{
  const {unit,root,actors,battle,drag}=fixture();
  Object.assign(unit,{type:'charger',star:5});
  const state=drag.begin(unit,{x:unit.x,z:laneZ(unit.lane)});
  for(const [point,lane,col] of [[-100,1,1],[100,RULES.lanes-2,RULES.cols-2]]){
    drag.follow(state,{x:point,z:point});
    const restore=drag.pose(battle,actors,.13,true);
    assert.ok(Math.abs(root.position.x-cellX(col))<1e-8);
    assert.ok(Math.abs(root.position.z-laneZ(lane))<1e-8);
    restore();
  }
});
