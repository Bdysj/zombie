import {laneZ} from './config.js';
import {clampBoardX,clampBoardZ,footprintRadius} from './board-occupancy.js';
import {clampArenaPoint} from './arena-layout.js';

const LIFT_TIME=.13;
const LAND_TIME=.28;
const easeOut=t=>1-(1-t)**3;
const mix=(from,to,t)=>from+(to-from)*t;

export class UnitDrag {
  begin(unit, point, free=false,arena) {
    const x=unit.x,z=laneZ(unit.lane);
    const radius=footprintRadius(unit);
    return this.active={id:unit.id,x,z,toX:x,toZ:z,lift:0,age:0,phase:'carry',radius,free,arena,
      offsetX:free?0:x-point.x,offsetZ:free?0:z-point.z,height:.68+radius*.24};
  }

  follow(state, point) {
    if(this.active!==state||state.phase!=='carry'||!point)return;
    if(state.free){
      const {x,z}=clampArenaPoint(point.x,point.z,0,state.arena);
      state.toX=x;state.toZ=z;return;
    }
    state.toX=clampBoardX(point.x+state.offsetX,state.radius);
    state.toZ=clampBoardZ(point.z+state.offsetZ,state.radius);
  }

  deploy(unit,point,free=false,arena) {
    const state=this.begin(unit,point,free,arena);
    const start=free?point:{x:clampBoardX(point.x,state.radius),z:clampBoardZ(point.z,state.radius)};
    this.land(state,{x:start.x,z:start.z,lift:state.height*.8});
  }

  land(state,start) {
    if(this.active!==state||state.phase==='land')return;
    state.start=start??(state.age>0?{x:state.x,z:state.z,lift:state.lift}:
      {x:state.toX,z:state.toZ,lift:state.height*.32});
    state.phase='land';
    state.age=0;
  }

  clear() {this.active=null;}

  pose(battle, actors, dt, reduced) {
    const state=this.active;
    if(!state)return;
    const unit=battle.units.find(u=>u.id===state.id&&u.hp>0);
    const actor=actors.entries.get(state.id);
    if(!unit){this.clear();return;}
    if(!actor)return;
    if(state.phase==='carry'&&(unit.team!==battle.playerTeam||!battle.canArrange()||
      battle.arrangeLocked(unit)||!battle.canMove(unit)))this.land(state);
    state.age+=dt;
    const {root,shadow}=actor;
    let squash=1;
    if(state.phase==='land'){
      const t=reduced?1:Math.min(1,state.age/LAND_TIME);
      if(t===1){this.clear();return;}
      state.x=mix(state.start.x,root.position.x,easeOut(t));
      state.z=mix(state.start.z,root.position.z,easeOut(t));
      state.lift=state.start.lift*Math.max(0,1-(t/.66)**2);
      if(t>.62&&!battle.soloArena)squash=1-.12*Math.sin((t-.62)/.38*Math.PI);
    }else{
      const tracking=reduced?1:1-Math.exp(-34*dt);
      state.x=mix(state.x,state.toX,tracking);
      state.z=mix(state.z,state.toZ,tracking);
      state.lift=state.height*(reduced ? .72 : easeOut(Math.min(1,state.age/LIFT_TIME)));
    }

    // Apply the pose only while drawing, so combat anchors and stopped poses stay on the board.
    const {x,y,z}=root.position,scaleY=root.scale.y;
    const shadowY=shadow.position.y,opacity=shadow.material.opacity;
    root.position.set(state.x,y+state.lift,state.z);
    root.scale.y=scaleY*squash;
    shadow.position.y=(shadowY*scaleY-state.lift)/root.scale.y;
    shadow.material.opacity=opacity*(1-.45*state.lift/state.height);
    return ()=>{
      root.position.set(x,y,z);
      root.scale.y=scaleY;
      shadow.position.y=shadowY;
      shadow.material.opacity=opacity;
      root.updateMatrixWorld(true);
    };
  }
}
