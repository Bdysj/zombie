import * as T from './three.js';
import {BLOOM_RELEASE_FRAME,THREEPEATER,eyeDuration,hasClosedEyes,mouthEnvelope,mouthProfile,mouthPulse,releaseAge,swellOffset} from './shooter-mouth.js';
import {shooterFrame} from './shooter-frames.js';
import {threepeaterHeadPose} from './threepeater-skill.js';
import {PUFF_SHROOM,SEA_SHROOM,SPLIT_PEA} from './plant-skill-projectiles.js';
import {SPLIT_STARS} from './split-pea-skill.js';
import {PUFF_STARS} from './puff-shroom-skill.js';

// Lip anchors in the 240 × 136 atlas tiles, measured at the tip of each nozzle frame.
const SEA_LIPS={
  idle:[[138.5,72.5],[138.5,72.5],[137.5,68.5],[137.5,68.5],[137.5,69],[137.5,69.5],[138.5,69.5],
    [138.5,69.5],[138.5,69.5],[138.5,69.5],[138.5,69.5],[138.5,69.5],[139.5,70.5],[139.5,70.5],
    [138.5,69],[138.5,69],[138.5,69],[138.5,69.5],[138.5,72.5],[138.5,72.5],[138.5,72.5],[137.5,67.5],
    [138.5,71.5],[138.5,71],[139.5,71]],
  attack:[[138.5,72.5],[138.5,72.5],[134.5,68],[134.5,70.5],[132.5,69.5],[132.5,69.5],[132.5,69.5],[132.5,70],
    [132.5,70],[132.5,69.5],[134.5,77],[134.5,77],[137.5,77.5],[137.5,77.5],[140.5,78],[138.5,77.5],
    [138.5,77.5],[137.5,77],[137.5,77],[135.5,76],[135.5,75.5],[135.5,74],[138.5,72.5],[138.5,72.5]]
};

function normalizedMouth(sprite,kind,reverse,lane){
  const profile=mouthProfile(kind,reverse,sprite.userData.staged,lane);
  if(!profile)return null;
  const bottom=sprite.userData.mouthCut??0;
  const frame=sprite.userData.spriteFrame;
  if(kind==='bloom'&&frame?.clip==='completed-bloom-attack'&&frame.index===BLOOM_RELEASE_FRAME)
    return {...profile,lip:158/240,y:1-69/136};
  const lip=kind===SEA_SHROOM&&frame?.clip.startsWith(`completed-${SEA_SHROOM}-`)?
    SEA_LIPS[frame.clip.endsWith('-idle')?'idle':'attack'][frame.index]:null;
  if(lip)return {...profile,lip:lip[0]/240,y:(1-lip[1]/136-bottom)/(1-bottom)};
  return {...profile,y:(profile.y-bottom)/(1-bottom),height:(profile.height??0)/(1-bottom)};
}

function bounds(sprite){
  if(!sprite.geometry.boundingBox)sprite.geometry.computeBoundingBox();
  return sprite.geometry.boundingBox;
}

function sourceFor(entry,kind){
  const head=entry.frostPose?.head;
  if(kind==='frost'&&(head?.visible||head?.mouthMesh?.visible))return head;
  return entry.ghostKind===kind?entry.ghost:entry.data?.kind===kind?entry.sprite:null;
}

function createMesh(entry,source){
  const geometry=new T.PlaneGeometry(1,1,34,25);
  const material=source.material.clone();
  material.onBeforeCompile=source.material.onBeforeCompile;
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  mesh.mouthGrid=geometry.getAttribute('uv').array.slice();
  entry.root.add(mesh);
  (entry.mouthMeshes??=[]).push(mesh);
  source.mouthMesh=mesh;
  return mesh;
}

function warpHead(u,v,heads){
  let x=u,y=v,depth=0;
  for(const {profile,pose,weight,head,width=.13} of heads){
    const dx=u-profile.inner,dy=v-profile.y;
    const influence=(1-T.MathUtils.smoothstep(Math.hypot(dx/width,dy/.147),.25,1))*weight;
    if(influence<=0)continue;
    const cos=Math.cos(pose.roll),sin=Math.sin(pose.roll);
    x+=(pose.x+dx*(Math.cos(pose.yaw)*cos-1)-dy*sin*.57)*influence;
    y+=(pose.y+dx*sin*1.7+dy*(cos-1))*influence;
    depth+=-head*Math.max(0,dx+.015)*Math.sin(pose.yaw)*influence;
  }
  return {x,y,depth};
}

function capWarp(u,v,amount){
  const cap=T.MathUtils.smoothstep(v,.26,.62)*amount;
  return {x:u+(u-.50)*cap*.76,y:v+(v-.36)*cap*.37,depth:0};
}
export class MouthPose{
  replacementTextures=new Map();

  replacement(source,kind){
    const frame=source.userData.spriteFrame;
    if(!frame||!source.userData.staged||!source.material.map?.image)return null;
    const canvas=shooterFrame(source.material.map.image,frame,kind);
    if(!this.replacementTextures.has(canvas)){
      const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
      this.replacementTextures.set(canvas,texture);
    }
    return this.replacementTextures.get(canvas);
  }
  dispose(){for(const texture of this.replacementTextures.values())texture.dispose();this.replacementTextures.clear();}
  hide(entry){for(const mesh of entry.mouthMeshes??[]){mesh.visible=false;mesh.heads=null;mesh.cap=0;}}

  remove(entry,source){
    const mesh=source.mouthMesh;
    if(!mesh)return;
    entry.root.remove(mesh);
    entry.mouthMeshes=entry.mouthMeshes.filter(part=>part!==mesh);
    mesh.geometry.dispose();mesh.material.dispose();
  }

  apply(entry,entity,shots,time,reduced){
    const kind=entity.abilityId;
    const source=sourceFor(entry,kind);
    if(!source?.visible||!entry.root.visible||entry.mireCut.value>0)return;
    const pulses=[];
    const charge=entity.skill?.kind==='frost'&&entity.skill.phase==='charge'?entity.skill:null;
    const trio=entity.skill?.kind===THREEPEATER&&source.userData.staged;
    const split=entity.skill?.kind===SPLIT_PEA&&source.userData.staged;
    const puff=entity.skill?.kind===PUFF_SHROOM&&source.userData.staged;
    const age=releaseAge(entity,time);
    const face=hasClosedEyes(kind),eye=face&&age>=0&&age<eyeDuration(entity);
    const clean=kind==='bloom'&&source.userData.spriteFrame?.clip==='completed-bloom-attack';
    for(const shot of shots??[]){
      const profile=normalizedMouth(source,kind,shot.direction!==entity.direction,Math.round(shot.lane-shot.startLane));
      if(profile?.span)pulses.push({...profile,...mouthPulse(profile,(time-shot.mouthFrom)/(shot.mouthUntil-shot.mouthFrom))});
    }
    if(charge){
      const profile=normalizedMouth(source,kind,false);
      if(profile)pulses.push({...profile,...mouthPulse(profile,(time-charge.start)/(charge.releaseAt-charge.start))});
    }
    const pressure=Math.max(0,...pulses.map(pulse=>pulse.amount));
    if(pressure<=.005&&!eye&&!clean&&!trio&&!split&&!puff)return;
    const mesh=source.mouthMesh??createMesh(entry,source);
    const {min,max}=bounds(source),uv=source.geometry.attributes.uv;
    const positions=mesh.geometry.attributes.position,texture=mesh.geometry.attributes.uv;
    const weight=reduced?.38:1;
    const cast=entity.skill;
    let heads=null,cap=0;
    if(trio)heads=[-1,0,1].map(head=>({head,weight,profile:normalizedMouth(source,kind,false,head),
      pose:threepeaterHeadPose(cast,head,time)}));
    if(split){
      const t=time-cast.start,s=SPLIT_STARS[cast.star-1];
      heads=[1,-1].map((head,index)=>{
        const profile=normalizedMouth(source,kind,head<0);
        const charge=t<s.charge?Math.sin(t/s.charge*Math.PI*.5):0;
        const since=time-cast.releases[index];
        const kick=since>=0&&since<.16?Math.sin(since/.16*Math.PI):0;
        const sweep=cast.star===4?1-Math.min(1,Math.max(0,(t-2.8)/.2)):0;
        return {head,profile,weight,width:.10,pose:{x:head*(kick*.061-charge*.049+sweep*.038),
          y:kick*.022+Math.sin(t*7+index)*sweep*.012,roll:head*sweep*.07,yaw:0}};
      });
    }
    if(puff){
      const s=PUFF_STARS[cast.star-1],t=time-cast.start,since=time-cast.release;
      const charge=T.MathUtils.smoothstep(t,0,s.charge)*(1-T.MathUtils.smoothstep(t,s.charge,s.charge+.24));
      const recoil=since>=0&&since<.20?Math.sin(since/.20*Math.PI):0;
      const press=cast.star===4&&t<s.charge?(.5-.5*Math.cos(t/s.charge*6*Math.PI)):.75*charge;
      cap=weight*(cast.star===2?Math.min(.65,.62*charge+recoil*.32):press*.30+recoil*.31);
    }
    const bottom=source.userData.mouthCut??0,replacement=eye||clean?this.replacement(source,kind):null;
    const thrust=eye?Math.sin((.13+.87*age/eyeDuration(entity))*Math.PI):0;
    for(let i=0;i<positions.count;i++){
      const u=mesh.mouthGrid[i*2],v=mesh.mouthGrid[i*2+1];
      let x=u,y=v;
      for(const pulse of pulses){
        const vertical=v-pulse.y;
        if(Math.abs(vertical)>=pulse.height)continue;
        const width=mouthEnvelope(u,pulse,pulse.span)*weight;
        const edge=1-Math.abs(vertical)/pulse.height;
        y+=swellOffset(vertical,pulse.height,width)*(face?1.12:1);
        x+=(u-pulse.x)*edge*width*.44;
      }
      if(face){
        const head=T.MathUtils.smoothstep(bottom+v*(1-bottom),.52,.72);
        x+=head*(thrust*.055-pressure*.026)*weight;
        y+=head*((v-.62)*pressure*.075-thrust*.019)*weight;
      }
      const warp=heads?warpHead(x,y,heads):cap?capWarp(x,y,cap):null;
      positions.setXYZ(i,T.MathUtils.lerp(min.x,max.x,warp?.x??x),T.MathUtils.lerp(min.y,max.y,warp?.y??y),warp?.depth??0);
      if(replacement)texture.setXY(i,u,bottom+(1-bottom)*v);
      else texture.setXY(i,T.MathUtils.lerp(uv.getX(0),uv.getX(1),u),T.MathUtils.lerp(uv.getY(2),uv.getY(0),v));
    }
    positions.needsUpdate=texture.needsUpdate=true;
    mesh.position.copy(source.position);mesh.quaternion.copy(source.quaternion);mesh.scale.copy(source.scale);
    mesh.material.map=replacement??source.material.map;
    mesh.material.color.copy(source.material.color);mesh.material.opacity=source.material.opacity;
    mesh.renderOrder=source.renderOrder;
    mesh.shotOffset=(thrust*.055-pressure*.026)*weight;
    mesh.heads=heads;
    mesh.cap=cap;
    mesh.visible=true;source.visible=false;
  }

  socket(entry,kind,direction,progress,lane=0){
    const sprite=sourceFor(entry,kind);
    if(!sprite)return null;
    const profile=normalizedMouth(sprite,kind,direction!==undefined&&direction!==entry.data.direction,lane);
    if(!profile)return null;
    const {min,max}=bounds(sprite);
    const pulse=progress===undefined?{x:profile.lip,y:profile.y}:mouthPulse(profile,progress);
    if(progress===undefined&&sprite.mouthMesh?.visible&&hasClosedEyes(kind))pulse.x+=sprite.mouthMesh.shotOffset??0;
    const heads=sprite.mouthMesh?.visible&&sprite.mouthMesh.heads;
    const cap=sprite.mouthMesh?.visible&&sprite.mouthMesh.cap;
    const warp=heads?warpHead(pulse.x,pulse.y,heads):cap?capWarp(pulse.x,pulse.y,cap):null;
    return sprite.localToWorld(new T.Vector3(T.MathUtils.lerp(min.x,max.x,warp?.x??pulse.x),
      T.MathUtils.lerp(min.y,max.y,warp?.y??pulse.y),.035+(warp?.depth??0)));
  }
}
