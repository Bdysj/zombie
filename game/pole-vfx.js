import * as T from './three.js';
import {POLE_ZOMBIE,cellX,laneZ} from './config.js';
import {SWORD_RELEASE,poleProgress,poleShotPosition,swordThrowWrist} from './pole-zombie-skill.js';
import {makeGlow} from './visuals.js';

const UP=new T.Vector3(0,1,0);
const AIM=Math.PI/4;
const POLE_LENGTH=1.50;
const lerp=T.MathUtils.lerp;
const smooth=T.MathUtils.smoothstep;

function bladeGeometry(){
  const blade=new T.Shape();
  blade.moveTo(-.055,-.17);
  blade.lineTo(-.077,.31);
  blade.lineTo(0,.50);
  blade.lineTo(.077,.31);
  blade.lineTo(.055,-.17);
  blade.closePath();
  return new T.ExtrudeGeometry(blade,{depth:.021,bevelThickness:.008,bevelSize:.008,bevelSegments:1,steps:1});
}

function mesh(geometry,color){
  return new T.Mesh(geometry,new T.MeshBasicMaterial({color,transparent:true,depthWrite:false,toneMapped:false}));
}

function opacity(group,amount){
  group.visible=amount>.01;
  for(const part of group.children)part.material.opacity=amount;
}

export class PoleVFX{
  constructor(world){
    this.world=world;
    this.entries=new Map();
    this.shaft=new T.CylinderGeometry(.045,.037,.94,8);
    this.cap=new T.CylinderGeometry(.057,.050,.089,8);
    this.band=new T.CylinderGeometry(.054,.054,.084,8);
    this.grip=new T.CylinderGeometry(.047,.047,.23,7);
    this.blade=bladeGeometry();
    this.guard=new T.BoxGeometry(.29,.036,.085);
    this.arm=new T.CylinderGeometry(.044,.052,1,7);
    this.hand=new T.SphereGeometry(.068,8,6);
    this.eye=new T.SphereGeometry(.025,8,6);
    this.axis=new T.Vector3();
    this.tip=new T.Vector3();
    this.shoulder=new T.Vector3();
    this.wrist=new T.Vector3();
    this.elbow=new T.Vector3();
  }

  entry(key){
    let entry=this.entries.get(key);
    if(!entry){
      const root=new T.Group(),pole=new T.Group(),sword=new T.Group();
      const shaft=mesh(this.shaft,0xffae36);
      const top=mesh(this.cap,0xffefaa),bottom=mesh(this.cap,0xffefaa);
      const upperBand=mesh(this.band,0xee582f),lowerBand=mesh(this.band,0xee582f);
      top.position.y=.465;bottom.position.y=-.465;
      upperBand.position.y=.366;lowerBand.position.y=-.366;
      pole.add(shaft,top,bottom,upperBand,lowerBand);
      const steel=mesh(this.blade,0xbdedff),guard=mesh(this.guard,0xffcc81),grip=mesh(this.grip,0x694939);
      guard.position.y=-.17;grip.position.y=-SWORD_RELEASE.hilt;
      sword.add(steel,guard,grip);
      const glow=makeGlow(this.world.glow,0x8cdfff,.85,.5);
      const arm=mesh(this.arm,0x82965d),hand=mesh(this.hand,0x9ba870),eyes=new T.Group();
      const forearm=mesh(this.arm,0x8d9e67);
      const near=mesh(this.eye,0xffe3a0),far=mesh(this.eye,0xffe3a0);
      near.position.set(-.034,.02,.01);far.position.set(.03,-.014,.01);
      eyes.add(near,far);
      root.add(pole,sword);
      this.world.scene.add(root,glow,arm,forearm,hand,eyes);
      root.renderOrder=6;
      arm.renderOrder=4;
      forearm.renderOrder=5;
      hand.renderOrder=7;
      eyes.renderOrder=5;
      entry={root,pole,sword,glow,arm,forearm,hand,eyes};
      this.entries.set(key,entry);
    }
    return entry;
  }

  prop(entry,x,y,z,direction,length,morph,alpha){
    entry.root.visible=alpha>.01;
    entry.root.position.set(x,y,z);
    entry.root.quaternion.setFromUnitVectors(UP,direction);
    entry.root.scale.set(1,length,1);
    opacity(entry.pole,(1-morph)*alpha);
    opacity(entry.sword,morph*alpha);
    entry.glow.visible=false;
    entry.arm.visible=false;
    entry.forearm.visible=false;
    entry.hand.visible=false;
    entry.eyes.visible=false;
  }

  armSegment(part,start,end){
    part.position.copy(start).lerp(end,.5);
    this.tip.subVectors(end,start);
    part.scale.y=this.tip.length();
    if(this.tip.lengthSq()>1e-8)part.quaternion.setFromUnitVectors(UP,this.tip.normalize());
  }

  hold(entry,unit,actor,time,reduced){
    const cast=unit.poleCast;
    const prep=cast&&!cast.launched;
    const returning=cast?.mode===3&&cast.launched&&!cast.caught;
    const direction=cast?.direction??unit.direction;
    const raise=prep?smooth(time,cast.start,cast.launchAt):0;
    const charge=prep&&cast.mode===5;
    const throwing=cast?.mode===5&&time<cast.launchAt+.38;
    const aiming=prep&&cast.mode===4;
    const bite=unit.poleAttackAt===undefined?0:Math.sin(Math.PI*poleProgress(time,unit.poleAttackAt,unit.poleAttackAt+.8))*.10;
    let reach=.25+bite,height=.65+actor.sprite.position.y,depth=.13,angle=.38,length=POLE_LENGTH,morph=0,show=1;
    const receive=returning?poleProgress(time,cast.outAt,cast.catchAt)**3:0;
    if(prep){
      reach=lerp(.25,.33,raise);
      height=lerp(height,1.09,raise);
      angle=lerp(angle,aiming?AIM:.47,raise);
    }
    if(throwing){
      ({reach,height,angle,morph}=swordThrowWrist(cast,time));
      depth=SWORD_RELEASE.depth;
      length=lerp(POLE_LENGTH,SWORD_RELEASE.length,morph);
      if(!charge)show=0;
    }else if(returning){
      reach=.55-.22*receive;
      height=.73+.36*receive;
      show=0;
    }else if(cast?.caught){
      const settle=smooth(time,cast.catchAt,cast.end);
      reach=lerp(.33,reach,settle);
      height=lerp(1.09,height,settle);
      angle=lerp(.47,angle,settle);
    }else if(unit.poleThrowAt!==undefined){
      if(unit.star===2){
        const refilling=prep&&cast.start<unit.poleReadyAt+.14;
        const start=refilling?cast.start:unit.poleReadyAt;
        show=smooth(time,start,refilling?cast.launchAt-.08:start+.36);
      }else if(!prep&&unit.star>=4){
        const start=unit.poleThrowAt+(unit.star===5?SWORD_RELEASE.ascent:.21);
        show=smooth(time,start,start+.32);
      }
    }
    const gripX=actor.root.position.x+direction*reach,gripY=actor.root.position.y+height;
    const gripZ=actor.root.position.z+depth;
    this.axis.set(direction*Math.cos(angle),Math.sin(angle),0);
    this.prop(entry,gripX,gripY,gripZ,this.axis,length,morph,show);
    entry.sword.scale.y=lerp(.56,1,morph);
    entry.sword.position.y=SWORD_RELEASE.hilt*entry.sword.scale.y;
    if(charge&&morph>0){
      entry.glow.visible=true;
      entry.glow.position.set(gripX+this.axis.x*.86,gripY+this.axis.y*.86,gripZ);
      entry.glow.material.opacity=.32*morph;
      entry.glow.scale.setScalar(.40+morph*.44);
    }
    actor.sprite.updateMatrix();
    this.shoulder.set(.015,.68,0).applyMatrix4(actor.sprite.matrix).add(actor.root.position);
    this.shoulder.z=gripZ-.035;
    this.wrist.set(gripX,gripY,gripZ);
    const {arm,forearm,hand}=entry;
    arm.visible=hand.visible=throwing||returning||prep||show>.14;
    forearm.visible=throwing;
    hand.position.copy(this.wrist);
    hand.scale.set(.85,1,.82);
    if(throwing){
      const reach=Math.hypot(gripX-this.shoulder.x,gripY-this.shoulder.y);
      const bend=Math.min(.25,Math.max(.04,.30-reach*.27));
      this.elbow.copy(this.shoulder).lerp(this.wrist,.48);
      this.elbow.x-=direction*bend*.60;
      this.elbow.y-=bend;
      this.armSegment(arm,this.shoulder,this.elbow);
      this.armSegment(forearm,this.elbow,this.wrist);
    }else this.armSegment(arm,this.shoulder,this.wrist);
    if(aiming){
      const eyes=entry.eyes;
      eyes.visible=true;
      eyes.position.set(actor.root.position.x+direction*.12,actor.root.position.y+actor.height*.84,actor.root.position.z+.12);
      eyes.quaternion.copy(this.world.camera.quaternion);
      eyes.rotateZ((this.world.mirrored?-direction:direction)*AIM);
      eyes.scale.setScalar(reduced?1:.8+raise*.32);
    }
  }

  shot(entry,shot,time,reduced){
    const pose=poleShotPosition(shot,time);
    const sword=shot.kind==='sword',sky=shot.kind==='sky';
    const faded=pose.ground?1-smooth(time,shot.fadeAt??shot.landAt,shot.until):1;
    const length=sword?1.10:sky?SWORD_RELEASE.length:POLE_LENGTH;
    if(shot.kind==='line'){
      this.axis.set(shot.direction,pose.ground?-.72:.035-pose.progress**4*.48,0);
    }else if(sky){
      const angle=lerp(SWORD_RELEASE.angle,1.52,pose.progress);
      this.axis.set(shot.direction*Math.cos(angle),Math.sin(angle),0);
    }else{
      const angle=shot.azimuth+(shot.skew>0?Math.PI:0);
      this.axis.set(Math.cos(angle)*shot.lean,-1,Math.sin(angle)*shot.lean);
      if(shot.kind==='split'&&pose.progress<.55)this.axis.y=1-pose.progress*3;
    }
    this.axis.normalize();
    this.tip.set(pose.x,pose.y,laneZ(pose.lane));
    if(shot.kind==='line'){
      this.tip.x+=shot.direction*.33*(1-pose.progress);
      this.tip.z+=.13*(1-pose.progress);
    }
    if(sword){
      this.tip.addScaledVector(this.axis,-length*.53);
      if(pose.ground)this.tip.y-=.10*smooth(time,shot.landAt,shot.landAt+.13);
    }else if(pose.ground)this.tip.addScaledVector(this.axis,-length*.36);
    this.prop(entry,this.tip.x,this.tip.y,this.tip.z,this.axis,length,sword||sky?1:0,faded);
    const returning=shot.kind==='line'&&shot.catchAt&&time>=shot.landAt;
    if(returning||sky||sword&&!pose.ground&&!reduced){
      entry.glow.visible=true;
      entry.glow.position.copy(this.tip).addScaledVector(this.axis,-.30);
      entry.glow.material.opacity=returning?.77:sky?.62:.42;
      entry.glow.scale.setScalar(returning||sky?.81:.51);
    }
  }

  update(battle,reduced){
    const live=new Set();
    for(const unit of battle.zombies){
      const actor=this.world.actors.entries.get(unit.id);
      if(unit.type!==POLE_ZOMBIE||!actor?.root.visible||!actor.sprite.visible||actor.sprite.material.opacity<.15)continue;
      const key='hold-'+unit.id;
      live.add(key);this.hold(this.entry(key),unit,actor,battle.time,reduced);
    }
    for(const shot of battle.poleShots??[]){
      if(battle.time+1e-8<shot.start||shot.kind==='sky'&&battle.time>=shot.start+SWORD_RELEASE.ascent)continue;
      const key='shot-'+shot.id;
      live.add(key);this.shot(this.entry(key),shot,battle.time,reduced);
    }
    for(const key of this.entries.keys())if(!live.has(key))this.remove(key);
  }

  remove(key){
    const {root,glow,arm,forearm,hand,eyes}=this.entries.get(key);
    this.world.scene.remove(root,glow,arm,forearm,hand,eyes);
    for(const group of [root,glow,arm,forearm,hand,eyes])group.traverse(part=>part.material?.dispose());
    this.entries.delete(key);
  }

  clear(){for(const key of this.entries.keys())this.remove(key);}
  dispose(){
    this.clear();
    for(const geometry of [this.shaft,this.cap,this.band,this.grip,this.blade,this.guard,this.arm,this.hand,this.eye])geometry.dispose();
  }
}
