import * as T from './three.js';
import {DOOM_SHROOM,RULES,cellX,laneZ} from './config.js';
import {DoomBlastVFX} from './doom-blast-vfx.js';
import {DoomCataclysmVFX} from './doom-cataclysm-vfx.js';
import {doomGround} from './doom-cataclysm-materials.js';
import {makeGlow,ring} from './visuals.js';

export const DOOM_IDLE=`${DOOM_SHROOM}-idle`,DOOM_ATTACK=`${DOOM_SHROOM}-attack`;
const clamp=t=>T.MathUtils.clamp(t,0,1);

function craterTexture(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  const gradient=ctx.createRadialGradient(126,134,20,128,128,127);
  for(const [at,color] of [[0,'#080709'],[.53,'#101013'],[.68,'#211414'],[.75,'#4f3124'],[.83,'#261917'],[.90,'#6c5031'],[.96,'#251411c5'],[1,'#30241d00']])gradient.addColorStop(at,color);
  ctx.fillStyle=gradient;ctx.fillRect(0,0,256,256);
  for(let i=0;i<15;i++){
    const angle=i*2.39996;
    ctx.strokeStyle=i%3===0?'#e29a504b':'#2e1d1966';ctx.lineWidth=i%3===0?1.3:2.5;
    ctx.beginPath();
    for(let j=0;j<5;j++){
      const t=j/4,r=75+t*(35+i%6),a=angle+Math.sin(t*14+i)*.045;
      const x=128+Math.cos(a)*r,y=128+Math.sin(a)*r;
      if(!j)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.stroke();
  }
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

function removeGroup(scene,group){
  scene.remove(group);
  group.traverse(node=>{if(!node.isSprite)node.geometry?.dispose();node.material?.dispose();});
}

export class DoomVFX{
  constructor(world){
    this.world=world;
    this.craters=new Map();this.charges=new Map();
    this.texture=craterTexture();
    this.blast=new DoomBlastVFX(world);
    this.cataclysm=new DoomCataclysmVFX(world);
  }

  point(node,x,lane,y){node.position.set(x,y,laneZ(lane));}

  displayCrater(crater,time){
    let node=this.craters.get(crater.id);
    if(!node){
      if(crater.scorched){
        node=doomGround(new T.PlaneGeometry(2,2),'scorch');
        node.scale.set(RULES.cell*.68,RULES.laneGap*.68,1);
      }else{
        const geometry=new T.PlaneGeometry(RULES.cell*.96,RULES.laneGap*.98).rotateX(-Math.PI/2);
        node=new T.Mesh(geometry,new T.MeshBasicMaterial({map:this.texture,transparent:true,depthWrite:false,toneMapped:false,fog:false}));
      }
      this.point(node,cellX(crater.col),crater.lane,.153);
      this.world.scene.add(node);this.craters.set(crater.id,node);
    }
    const opacity=clamp((crater.until-time)/.58);
    if(crater.scorched){
      const u=node.material.uniforms;
      u.age.value=time-crater.start;u.heat.value=opacity;u.strength.value=opacity*.89;
    }else node.material.opacity=opacity;
  }

  displayCharge(id,x,lane,start,until,time,ignite=false){
    let entry=this.charges.get(id);
    if(!entry){
      const root=new T.Group();
      const halo=ring(0xf8a261,.57,.035),inner=ring(0xff653b,.4,.021);
      const light=makeGlow(this.world.glow,0xffae61);
      halo.position.y=.06;inner.position.y=.09;light.position.y=.48;root.add(halo,inner,light);
      this.world.scene.add(root);entry={root,halo,inner,light};this.charges.set(id,entry);
    }
    const t=clamp((time-start)/(until-start)),pulse=this.world.reduced?0:.16*Math.sin(t*(5+10*t)*Math.PI);
    const {root,halo,inner,light}=entry;
    this.point(root,x,lane,.092);
    halo.scale.setScalar(1+t*.68+pulse);inner.scale.setScalar(.8+t*.62);
    halo.material.opacity=.45+t*.54;inner.material.opacity=.4+t*.55;
    light.material.color.setHex(ignite?0xff432d:0xffa054);
    light.material.opacity=ignite?.85:.18+t*.61;
    light.scale.setScalar(ignite?2.04:1.1+t*.97+pulse);
  }

  event(e){
    const events=this.world.effects;
    this.cataclysm.event(e);
    if(e.type==='doomDetonate'){
      events.tone('boom');
      if(!this.world.reduced)events.shake=Math.max(events.shake,.10);
    }else if(e.type==='doomWipe'){
      if(!this.world.reduced)events.shake=Math.max(events.shake,.26);
    }
  }

  captureShatter(event,battle){
    if(event.type==='doomWipe'){this.blast.captureShatter(event);return;}
    const fracture=event.type==='doomBurst'&&event.cue==='fracture';
    if(!fracture&&!event.doomAsh)return;
    const origin=battle.doomCasts?.find(cast=>cast.source===(fracture?event.id:event.doomSource));
    this.blast.captureShatter({...event,x:origin?.x??event.x,lane:origin?.lane??event.lane,victims:[event]},true);
  }

  prune(map,live){
    for(const [id,entry] of map)if(!live.has(id)){removeGroup(this.world.scene,entry.root??entry);map.delete(id);}
  }

  update(b){
    const chargeIds=new Set(),craterIds=new Set();
    for(const unit of b.units){
      if(unit.star!==5||unit.skill?.kind!==DOOM_SHROOM)continue;
      chargeIds.add(unit.id);
      this.displayCharge(unit.id,unit.x,unit.lane,unit.skill.start,unit.skill.until,b.time,unit.skill.phase!=='charge');
    }
    for(const crater of b.doomCraters)if(!crater.full){craterIds.add(crater.id);this.displayCrater(crater,b.time);}
    this.prune(this.craters,craterIds);this.prune(this.charges,chargeIds);
    this.blast.update(b);this.cataclysm.update(b);
  }

  clear(){
    for(const map of [this.craters,this.charges]){for(const entry of map.values())removeGroup(this.world.scene,entry.root??entry);map.clear();}
    this.blast.clear();this.cataclysm.clear();
  }

  dispose(){this.clear();this.texture.dispose();this.blast.dispose();this.cataclysm.dispose();}
}
