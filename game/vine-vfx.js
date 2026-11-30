import * as T from './three.js';
import {SNAPPING_VINE,cellX,laneZ} from './config.js';
import {copyBand} from './sprite-band.js';
import {VINE_GATHER_STEP,VINE_GATHER_TRAVEL} from './vine-skill.js';
import {makeGlow,ring} from './visuals.js';

export const VINE_IDLE=`${SNAPPING_VINE}-idle`,VINE_ATTACK=`${SNAPPING_VINE}-attack`;
const CUT=.48;
const PIVOT=new T.Vector3(.045,CUT,0);
const MOUTH=new T.Vector3(.33-PIVOT.x,.69-CUT,0);
const {lerp}=T.MathUtils;
const clamp=t=>T.MathUtils.clamp(t,0,1);

export function vineAttackProgress(skill,time){
  if(!skill)return null;
  if(skill.star<4)return clamp((time-skill.start)/(skill.until-skill.start));
  if(!skill.fired)return .24*clamp((time-skill.start)/(skill.actionAt-skill.start));
  return .24+.76*clamp((time-skill.actionAt)/(skill.until-skill.actionAt));
}

export class VinePose{
  constructor(actors){this.actors=actors;}
  apply(entry,skill,time){
    const source=entry.ghostKind===SNAPPING_VINE?entry.ghost:entry.data?.kind===SNAPPING_VINE?entry.sprite:null;
    if(!skill||skill.star===1||!source?.visible||!entry.root.visible||entry.mireCut.value>0){
      if(entry.vinePose)entry.vinePose.head.visible=entry.vinePose.stem.visible=false;
      return;
    }
    if(!entry.vinePose){
      const stem=this.actors.plane(VINE_ATTACK),head=this.actors.plane(VINE_ATTACK);
      stem.geometry.scale(1,CUT,1);
      head.geometry.scale(1,1-CUT,1);
      head.geometry.translate(-PIVOT.x,0,0);
      entry.root.add(stem,head);
      entry.vinePose={stem,head};
    }
    const {stem,head}=entry.vinePose;
    copyBand(source,stem,0,CUT);
    copyBand(source,head,CUT,1);
    const before=time<skill.actionAt;
    const wind=clamp((time-skill.start)/((skill.actionAt-skill.start)*.68));
    const close=clamp((skill.until-time)/.24);
    const peak=skill.star===3?1.78:skill.star===2?1.56:1.38;
    const size=1+(peak-1)*(before?wind:close);
    head.position.copy(PIVOT).multiply(source.scale).applyQuaternion(source.quaternion).add(source.position);
    head.scale.x*=size;
    head.scale.y*=size;
    head.rotateZ(skill.direction*(before?.12:-.065));
    stem.renderOrder=source.renderOrder;
    head.renderOrder=source.renderOrder+1;
    source.visible=false;
  }
  socket(entry){const head=entry.vinePose?.head;return head?.visible?head.localToWorld(MOUTH.clone()):null;}
}

// Small stylized parts share geometry and materials across both skills.
const PART_STYLE={
  leftArm:[0xa3b988,.095,.30,.11,.45],rightArm:[0x889b6c,.09,.29,.1,-.38],
  leftLeg:[0x57698b,.12,.36,.13,-.28],rightLeg:[0x6c7296,.13,.34,.14,.34],
  hand:[0xc8c796,.17,.13,.11,.25],boot:[0x755867,.21,.12,.12,-.3],
  shoulder:[0xc59b6b,.23,.17,.18,.54],hide:[0x805b8b,.21,.2,.14,-.55]
};

export class VineVFX{
  constructor(world){
    this.world=world;
    this.castParts=new Map();
    this.rollers=new Map();
    this.charges=new Map();
    this.swallowed=new Set();
    this.partGeometry=new T.BoxGeometry(2,2,2);
    this.bodyGeometry=new T.IcosahedronGeometry(1,1);
    this.eyeGeometry=new T.SphereGeometry(1,9,6);
    this.materials=new Map();
  }

  material(color){
    if(!this.materials.has(color))this.materials.set(color,new T.MeshStandardMaterial({color,roughness:.78}));
    return this.materials.get(color);
  }

  part(key){
    const [color,x,y,z,angle]=PART_STYLE[key];
    const piece=new T.Mesh(this.partGeometry,this.material(color));
    piece.scale.set(x,y,z);
    piece.rotation.z=angle;
    return piece;
  }

  mouth(source,x,lane){return this.world.actors.socket(source)??new T.Vector3(x,.82,laneZ(lane));}

  castPiece(key,part,origin,live,withTrail=false){
    live.add(key);
    let entry=this.castParts.get(key);
    if(!entry){
      const node=this.part(part);
      this.world.scene.add(node);
      const trail=withTrail?makeGlow(this.world.glow,0xc8ed76,.55,.65):null;
      if(trail)this.world.scene.add(trail);
      entry={node,origin,trail};this.castParts.set(key,entry);
    }
    return entry;
  }

  showShot(shot,time,live){
    if(time<shot.start)return;
    const {node,origin}=this.castPiece(`shot:${shot.id}`,shot.part,this.mouth(shot.source,shot.fromX,shot.fromLane),live);
    const t=clamp((time-shot.start)/(shot.until-shot.start));
    node.position.set(lerp(origin.x,shot.toX,t),lerp(origin.y,.58,t)+Math.sin(t*Math.PI)*.34,lerp(origin.z,laneZ(shot.lane),Math.min(1,t*9)));
    node.rotation.x=t*Math.PI*3;
  }

  showSeeds(roller,time,live){
    for(const [index,seed] of roller.seeds.entries()){
      if(time<seed.start)continue;
      const {node,origin}=this.castPiece(`seed:${roller.id}:${seed.index}`,seed.part,this.mouth(roller.source,seed.fromX,seed.fromLane),live);
      const flight=clamp((time-seed.start)/(seed.until-seed.start));
      const gather=clamp((time-roller.gatherAt-index*VINE_GATHER_STEP)/VINE_GATHER_TRAVEL);
      const x=lerp(lerp(origin.x,seed.x,flight),roller.x,gather);
      const z=lerp(lerp(origin.z,laneZ(seed.lane),flight),laneZ(roller.lane),gather);
      const y=lerp(origin.y,.15,flight)+Math.sin(flight*Math.PI)*1.42+gather*(.20+index*.08);
      node.position.set(x,y,z);
      node.rotation.x=flight*Math.PI*3+gather*Math.PI*5;
      node.rotation.z=gather*Math.PI*3;
    }
  }

  showIncoming(roller,time,live){
    for(const piece of roller.incoming){
      if(time<piece.start)continue;
      const {node,trail}=this.castPiece(`absorb:${piece.id}`,piece.part,null,live,true);
      const t=clamp((time-piece.start)/(piece.until-piece.start));
      const curve=progress=>new T.Vector3(lerp(piece.x,roller.x,progress),.57+Math.sin(progress*Math.PI)*1.03,
        lerp(laneZ(piece.lane),laneZ(roller.lane),progress));
      node.position.copy(curve(t));node.rotation.x=t*Math.PI*3;
      trail.position.copy(curve(Math.max(0,t-.18)));
      trail.scale.setScalar(.44+Math.sin(t*Math.PI)*.4);
      trail.material.opacity=.34+Math.sin(t*Math.PI)*.42;
    }
  }

  showRoller(roller,time){
    let entry=this.rollers.get(roller.id);
    if(!entry){
      const root=new T.Group(),spin=new T.Group();
      const body=new T.Mesh(this.bodyGeometry,this.material(0x596743));
      spin.add(body);
      for(const side of [-1,1]){
        const eye=new T.Mesh(this.eyeGeometry,this.material(0xd6ef9b));
        eye.scale.set(.18,.21,.10);eye.position.set(side*.31,.30,.85);spin.add(eye);
        const pupil=new T.Mesh(this.eyeGeometry,this.material(0x263322));
        pupil.scale.set(.078,.105,.054);pupil.position.set(side*.31+.036,.27,.939);spin.add(pupil);
      }
      root.add(spin);this.world.scene.add(root);
      entry={root,spin,body,parts:[]};this.rollers.set(roller.id,entry);
    }
    const {root,spin,parts,body}=entry;
    const size=.43+.025*roller.parts.length;
    if(roller.phase==='break'){this.showBreak(entry,roller,time);return;}
    const crush=roller.crush?clamp((time-roller.crush.start)/(roller.crush.until-roller.crush.start)):0;
    const jump=this.world.reduced?0:Math.sin(crush*Math.PI)*.75;
    const pulse=roller.fullUntil&&!this.world.reduced?.05*Math.sin(time*13):0;
    root.position.set(roller.x,size+jump,laneZ(roller.lane));
    root.rotation.y=-(roller.heading??0);
    spin.scale.set(size*(1+pulse),size*(1+pulse+jump*.23),size*(1+pulse));
    spin.rotation.z=-roller.angle;
    body.material=this.material(roller.fullUntil?0x9b6028:0x596743);
    for(let index=parts.length;index<roller.parts.length;index++){
      const part=this.part(roller.parts[index]);
      const a=index*2.39996,y=((index*7)%19)/11-.72,r=Math.sqrt(1-y*y);
      part.position.set(Math.cos(a)*r,y,Math.sin(a)*r);
      part.rotation.set(a,a*.7,y);
      parts.push(part);spin.add(part);
    }
  }

  showBreak(entry,roller,time){
    const {root,spin}=entry;
    root.rotation.y=0;spin.visible=false;
    root.position.set(roller.x,.37,laneZ(roller.lane));
    if(!entry.debris){
      entry.debris=roller.parts.map((key,index)=>{
        const mesh=this.part(key),angle=index*2.39996;
        mesh.material=mesh.material.clone();mesh.material.transparent=true;mesh.material.depthWrite=false;
        root.add(mesh);
        return {mesh,angle,scale:mesh.scale.clone(),speed:.62+(index%7)*.32};
      });
    }
    const t=clamp((time-roller.breakAt)/(roller.removeAt-roller.breakAt));
    for(const {mesh,angle,scale,speed} of entry.debris){
      const distance=.22+t*speed;
      mesh.position.set(Math.cos(angle)*distance,Math.max(-.31,Math.sin(t*Math.PI)*speed*.51-t*.38),Math.sin(angle)*distance);
      mesh.rotation.x=angle+t*4;mesh.scale.copy(scale).multiplyScalar(1-t*.84);
      mesh.material.opacity=(1-t)*(1-t);
    }
  }

  removePart({node,trail}){this.world.scene.remove(node);if(trail){this.world.scene.remove(trail);trail.material.dispose();}}
  removeRoller(entry){this.world.scene.remove(entry.root);for(const {mesh} of entry.debris??[])mesh.material.dispose();}

  showCharge(unit,time){
    let effect=this.charges.get(unit.id);
    if(!effect){
      const root=new T.Group(),halo=ring(0xb7e66c,.5,.028),glow=makeGlow(this.world.glow,0xd4f996);
      root.add(halo,glow);this.world.scene.add(root);
      effect={root,halo,glow};this.charges.set(unit.id,effect);
    }
    const {root,halo,glow}=effect;
    const t=clamp((time-unit.skill.start)/(unit.skill.actionAt-unit.skill.start));
    root.position.set(unit.x,.12,laneZ(unit.lane));
    glow.position.copy(this.mouth(unit.id,unit.x,unit.lane)).sub(root.position);
    glow.scale.setScalar(.36+t*.89);glow.material.opacity=.25+t*.53;
    halo.scale.setScalar(1.45-t*.63);halo.material.opacity=.37+t*.42;
  }

  removeCharge({root,halo,glow}){this.world.scene.remove(root);halo.geometry.dispose();halo.material.dispose();glow.material.dispose();}

  event(event){
    const {effects}=this.world;
    if(event.type==='vineRollHit'){
      for(const {lane,col} of event.cells)effects.pulse(cellX(col),lane,event.heavy?0xffc879:0xb0db72,.63,.25);
      if(event.heavy){
        effects.flash(event.x,event.lane,0xffe2a0,3.8);
        effects.pulse(event.x,event.lane,0xff9d49,3.4,.56);
        effects.burst(event.x,event.lane,0xffcc76,38,2.1);
        effects.tone('boom');
        if(event.execute)effects.number(event.x,event.lane,'重砸','#fff0ae');
        if(!this.world.reduced)effects.shake=Math.max(effects.shake,.13);
      }
    }else if(event.type==='vineFull'||event.type==='vineBreak'||event.type==='vineAbsorb'){
      const strong=event.type!=='vineAbsorb';
      effects.burst(event.x,event.lane,strong?0xffc785:0xcce989,strong?23:5,strong?1.35:.48);
      if(strong)effects.pulse(event.x,event.lane,0xffce77,1.7,.36);
    }else if(event.type==='vineAssemble'||event.type==='vineSpit'||event.type==='vineEat'||event.type==='vineFragmentHit'){
      effects.burst(event.x,event.lane,event.type==='vineFragmentHit'?0xaf78df:0xbdd683,9,.6);
    }
  }

  update(b){
    const {actors}=this.world;
    const liveParts=new Set(),liveRollers=new Set(),swallowed=new Set(),charging=new Set();
    for(const shot of b.vineFragments??[])this.showShot(shot,b.time,liveParts);
    for(const roller of b.vineRollers??[]){
      if(roller.seeds)this.showSeeds(roller,b.time,liveParts);
      else{liveRollers.add(roller.id);this.showRoller(roller,b.time);this.showIncoming(roller,b.time,liveParts);}
    }
    for(const [key,entry] of this.castParts)if(!liveParts.has(key)){this.removePart(entry);this.castParts.delete(key);}
    for(const [id,entry] of this.rollers)if(!liveRollers.has(id)){this.removeRoller(entry);this.rollers.delete(id);}
    for(const unit of b.units??[]){
      if(unit.skill?.kind===SNAPPING_VINE&&unit.skill.star>=4&&!unit.skill.fired){
        charging.add(unit.id);this.showCharge(unit,b.time);
      }
      const state=unit.vineSwallow,entry=actors.entries.get(unit.id);
      if(!state||!entry)continue;
      swallowed.add(unit.id);
      const source=actors.entries.get(state.source);
      const t=clamp((b.time-state.start)/(state.until-state.start)),toward=t*t*(3-2*t);
      const mouth=this.mouth(state.source,source?.data?.x??unit.x,source?.data?.lane??unit.lane);
      entry.root.position.lerp(mouth,toward);
      entry.root.scale.setScalar(Math.max(.02,1-toward*.98));
      entry.bars.visible=entry.level.visible=false;
    }
    for(const [id,effect] of this.charges)if(!charging.has(id)){this.removeCharge(effect);this.charges.delete(id);}
    for(const id of this.swallowed)if(!swallowed.has(id))actors.entries.get(id)?.root.scale.setScalar(1);
    this.swallowed=swallowed;
  }

  clear(){
    for(const entry of this.castParts.values())this.removePart(entry);
    for(const entry of this.rollers.values())this.removeRoller(entry);
    for(const effect of this.charges.values())this.removeCharge(effect);
    this.castParts.clear();this.rollers.clear();this.charges.clear();this.swallowed.clear();
  }

  dispose(){
    this.clear();
    this.partGeometry.dispose();this.bodyGeometry.dispose();this.eyeGeometry.dispose();
    for(const material of this.materials.values())material.dispose();
  }
}
