import * as T from './three.js';
import {copyBand} from './sprite-band.js';

const CUT = .49;
const PIVOT = new T.Vector3(-.045,CUT,0);

export class FrostPose{
  constructor(actors){this.actors=actors;}

  apply(entry,entity,time,allowed){
    const charge=entity.skill?.kind==='frost'?entity.skill:null;
    const spray=entity.star===4&&entity.frostSpray;
    const active=entity.abilityId==='frost'&&allowed&&(charge||spray);
    const source=entry.ghostKind==='frost'?entry.ghost:entity.kind==='frost'?entry.sprite:null;
    if(!active||!source?.visible||!entry.root.visible||entry.mireCut.value>0){
      if(entry.frostPose)entry.frostPose.head.visible=entry.frostPose.stem.visible=false;
      return;
    }
    if(!entry.frostPose){
      const stem=this.actors.plane('frost'),head=this.actors.plane('frost');
      stem.geometry.scale(1,CUT,1);
      head.geometry.scale(1,1-CUT,1);
      head.geometry.translate(-PIVOT.x,0,0);
      stem.material.toneMapped=head.material.toneMapped=source.material.toneMapped;
      entry.root.add(stem,head);
      entry.frostPose={stem,head};
      head.userData.mouthCut=CUT;
    }
    const {stem,head}=entry.frostPose;
    const direction=spray?.direction??entity.direction;
    if(spray)source.scale.x=Math.abs(source.scale.x)*direction;
    copyBand(source,stem,0,CUT);
    copyBand(source,head,CUT,1);
    head.userData.staged=source.userData.staged;
    head.userData.spriteFrame=source.userData.spriteFrame;
    for(const part of [stem,head]){
      part.material.map=source.material.map;
      if(part.material.onBeforeCompile!==source.material.onBeforeCompile){
        part.material.onBeforeCompile=source.material.onBeforeCompile;
        part.material.needsUpdate=true;
      }
    }
    const exhale=charge?.phase==='exhale';
    const progress=charge?T.MathUtils.clamp(exhale?(time-charge.exhaleAt)/(charge.finishAt-charge.exhaleAt):(time-charge.start)/(charge.releaseAt-charge.start),0,1):0;
    stem.renderOrder=source.renderOrder;
    head.renderOrder=source.renderOrder+1;
    head.position.copy(PIVOT).multiply(source.scale).applyQuaternion(source.quaternion).add(source.position);
    head.rotateZ(direction*(spray?Math.PI/4:exhale?.30*(1-progress):.09+progress*.21));
    if(exhale){
      head.position.x+=direction*Math.sin(progress*Math.PI)*.21;
      head.scale.x*=1+Math.sin(progress*Math.PI)*.23;
    }else if(charge)head.scale.multiplyScalar(1+progress*.09);
    source.visible=false;
  }
}
