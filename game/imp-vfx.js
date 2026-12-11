import * as T from './three.js';
import {IMP_ZOMBIE,PLANTS,laneZ} from './config.js';
import {impProgress} from './imp-zombie-skill.js';
import {copyBand} from './sprite-band.js';
import {makeGlow,ring} from './visuals.js';

const {lerp,smoothstep}=T.MathUtils;
const GOLD=0xffcf68,HEAT=0xff4038;
const TORN_LIFE=.95;

function clawGeometry(){
  const shape=new T.Shape();
  shape.moveTo(-1.06,-.32);
  shape.quadraticCurveTo(-.04,-.16,.92,.42);
  shape.quadraticCurveTo(.25,-.29,-1.06,-.32);
  return new T.ShapeGeometry(shape);
}

function flat(geometry,color){
  return new T.Mesh(geometry,new T.MeshBasicMaterial({
    color,transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide
  }));
}

export class ImpVFX{
  constructor(world){
    this.world=world;
    this.actors=new Map();
    this.tears=new Map();
    this.claw=clawGeometry();
    this.streak=new T.PlaneGeometry(1,.045);
  }

  makeActor(unit){
    const root=new T.Group();
    const hot=unit.star===5;
    const color=hot?HEAT:GOLD;
    const glow=makeGlow(this.world.glow,color,hot?2.4:1.45,.6);
    const base=ring(color,hot?.57:.36,.034);
    const trail=Array.from({length:7},(_,i)=>flat(this.streak,i%2?color:0xffebbf));
    const sparks=Array.from({length:10},(_,i)=>makeGlow(this.world.glow,i%3?color:0xfff2ae,.17,.66));
    const coils=[0,1,2].map(i=>ring(i===2?0xce583f:0x60314a,.31+i*.075,.035));
    root.add(base,glow,...sparks,...coils);
    this.world.scene.add(root,...trail);
    const entry={root,glow,base,trail,sparks,coils};
    this.actors.set(unit.id,entry);
    return entry;
  }

  showActor(entry,unit,actor,time,reduced){
    const action=unit.impAction,hot=unit.star===5;
    const dash=action?.kind==='dash',ride=action?.kind==='ride';
    const motion=action&&(dash||action.kind==='leap');
    const target=ride&&this.world.actors.entries.get(action.target);
    const {root,glow,base,trail,sparks,coils}=entry;
    root.position.copy(actor.root.position);
    glow.position.y=hot?.40:.37;
    glow.material.opacity=hot?.52+.14*Math.sin(time*12):ride?0:motion?.56:.32;
    base.position.y=.04;
    base.visible=hot||dash;
    base.scale.setScalar(1+.11*Math.sin(time*11));
    base.material.opacity=hot?.85:.67;

    for(const [i,spark] of sparks.entries()){
      const phase=(i*.18+time*(hot?1.38:.78))%1,angle=i*2.449+time*3.6;
      spark.position.set(Math.cos(angle)*(.23+phase*.42),.12+phase*(hot?1.36:1),Math.sin(angle)*.31);
      spark.material.opacity=ride?0:reduced?.18:Math.sin(phase*Math.PI)*(hot?.85:.57);
    }
    for(const [i,coil] of coils.entries()){
      coil.visible=Boolean(target);
      if(!target)continue;
      coil.position.copy(target.root.position).sub(root.position);
      coil.position.y+=target.height*.48+i*.14;
      coil.rotation.set(-Math.PI/2+Math.sin(time*8+i)*.20,i*.21,time*3+i);
      coil.material.opacity=.65+.22*Math.sin(time*8+i);
    }
    for(const [i,line] of trail.entries()){
      line.visible=Boolean(motion)&&(!reduced||i<3);
      if(!line.visible)continue;
      const dx=action.fromX-unit.x,dz=laneZ(action.fromLane)-laneZ(unit.lane);
      const offset=.10+i*.095;
      const heading=dx||-unit.direction*.4;
      line.position.set(root.position.x+heading*offset,root.position.y+.16+i*.046,root.position.z+dz*offset+.04+i*.038);
      line.quaternion.copy(this.world.camera.quaternion);
      line.rotateZ(Math.atan2(-dz*.42,Math.abs(heading)));
      line.scale.x=(hot?1.35:.96)*(1-i*.085);
      line.material.opacity=(hot?.8:.68)*(1-i*.105);
      line.renderOrder=6;
    }
  }

  capture(event){
    if(event.type!=='impTear'||this.tears.has(event.id))return;
    const actor=this.world.actors.entries.get(event.id);
    const sprite=actor?.sprite??this.fallbackSprite(event);
    const group=new T.Group();
    const strips=Array.from({length:5},(_,i)=>{
      const low=i*.20,high=low+.20;
      const geometry=new T.PlaneGeometry(1,.20).translate(0,(low+high)*.5,0);
      const part=flat(geometry,sprite?0xffffff:HEAT);
      if(sprite){
        part.material.map=sprite.material.map;
        refreshAtlasSource(part);
        part.material.alphaTest=.045;
        copyBand(sprite,part,low,high);
      }
      part.quaternion.identity();
      return part;
    });
    if(sprite&&!actor){sprite.geometry.dispose();sprite.material.dispose();}
    const strokes=[0,1,2].map(i=>{
      const arc=flat(this.claw,i===1?0xfff1ba:i===2?0x851b39:HEAT);
      arc.renderOrder=10+i;
      return arc;
    });
    group.add(...strips,...strokes);
    const flare=makeGlow(this.world.glow,0xff5d3b,2.9,.75);
    this.world.scene.add(group,flare);
    this.tears.set(event.id,{event,group,strips,strokes,flare});
  }

  fallbackSprite(event){
    const actors=this.world.actors;
    const expected=event.plant?PLANTS[event.plant]?.clip:event.zombie+'-idle';
    const clip=actors.meta[expected]?expected:event.plant?'bloom':'normal-walk';
    if(!actors.meta[clip])return null;
    const sprite=actors.plane(clip,event.plant?1:1.1);
    sprite.scale.x*=event.plant?event.facing:-event.facing;
    actors.frame(sprite,clip,0);
    return sprite;
  }

  showTear(entry,t,reduced){
    const {event,group,strokes,strips,flare}=entry;
    group.position.set(event.x,.71,laneZ(event.lane));
    group.quaternion.copy(this.world.camera.quaternion);
    flare.position.copy(group.position);
    flare.material.opacity=.8*(1-smoothstep(t,0,.56));
    for(const [i,arc] of strokes.entries()){
      const motion=smoothstep(t,i*.065,.24+i*.07);
      const size=lerp(.75,2.23,motion)*(reduced?.75:1);
      arc.scale.set(size,size,1);
      arc.position.set((i-1)*.19,(i-1)*.20,.16+i*.012);
      arc.rotation.z=(i%2?-.85:.46)+motion*(i%2?-.46:.47);
      arc.material.opacity=(i===2?.63:1)*motion*(1-smoothstep(t,.21+i*.04,.69+i*.06));
    }
    for(const [i,part] of strips.entries()){
      const launch=(reduced?.35:1)*Math.sin(Math.PI*t*.78);
      const side=i%2?1:-1;
      part.position.set(side*launch*(.85+i*.13),-.5*part.scale.y+launch*(.54+i*.13)-t*t*.70,-.04+i*.014);
      part.rotation.z=side*launch*(1.3+i*.33);
      part.material.opacity=1-smoothstep(t,.29,1);
    }
  }

  update(b,reduced){
    const active=new Set();
    for(const unit of b.zombies){
      const actor=this.world.actors.entries.get(unit.id);
      if(unit.type!==IMP_ZOMBIE||!actor?.root.visible||!(unit.impAction||unit.star===5||unit.statuses?.some(s=>s.kind==='lastStand')))continue;
      active.add(unit.id);
      this.showActor(this.actors.get(unit.id)??this.makeActor(unit),unit,actor,b.time,reduced);
    }
    for(const [id,entry] of this.actors)if(!active.has(id))this.removeActor(id,entry);
    for(const [id,entry] of this.tears){
      const t=impProgress(b.time,entry.event.at,entry.event.at+TORN_LIFE);
      if(t>=1)this.removeTear(id,entry);
      else this.showTear(entry,t,reduced);
    }
  }

  removeActor(id,entry){
    this.world.scene.remove(entry.root,...entry.trail);
    entry.root.traverse(mesh=>mesh.material?.dispose());
    for(const mesh of entry.trail)mesh.material.dispose();
    for(const ring of [entry.base,...entry.coils])ring.geometry.dispose();
    this.actors.delete(id);
  }

  removeTear(id,entry){
    this.world.scene.remove(entry.group,entry.flare);
    entry.group.traverse(mesh=>mesh.material?.dispose());
    for(const piece of entry.strips)piece.geometry.dispose();
    entry.flare.material.dispose();
    this.tears.delete(id);
  }

  clear(){
    for(const [id,entry] of this.actors)this.removeActor(id,entry);
    for(const [id,entry] of this.tears)this.removeTear(id,entry);
  }

  dispose(){
    this.clear();
    this.claw.dispose();
    this.streak.dispose();
  }
}
import {refreshAtlasSource} from './atlas-sources.js';
