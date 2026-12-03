import * as T from './three.js';
import {laneZ} from './config.js';
import {TAU,StageBursts,captureStageFragments,luminous,releaseStage,updateStageFragments} from './stage-effects.js';
import {YETI,YETI_STARS,YETI_VERDICT,YETI_HOLD} from './yeti-skill.js';
import {CYAN,ICE_BLUE,RED,WHITE,VIOLET,POLAR_QUALITY,PolarParticles,V,coldFlame,crest,crystal,drawFlame,ease,frostCrater,group,iceSkin,node,p,poseCrater,poseSlash,slashArc,snowField,surface} from './yeti-glacier.js';
import {GlacierYeti,polarPose,poseWeapon,weaponMesh} from './yeti-rig.js';
import {GlacialGround} from './yeti-terrain.js';

const fade=(t,a,b)=>1-ease(t,a,b);
const floorY=.145;
const holdYeti=(star,age)=>star===5&&age>=YETI_HOLD&&age<YETI_VERDICT;

class PolarStage{
 constructor(world,cast,q){
  this.world=world;this.cast=cast;this.q=q;
  this.root=group(world.scene);
  this.rig=new GlacierYeti(this.root,q,cast,world);
  this.frost=snowField(this.root,0x7ce8ff);
  this.crater=frostCrater(this.root,CYAN);
  this.nearFlame=coldFlame(this.root,CYAN);

  // Bespoke volumetric claw-slash & axe-cleave crescents (distinct orientations per hit!)
  this.slashes=[
   slashArc(this.root,{color:CYAN,core:WHITE,outer:1.85,inner:.80,span:Math.PI*1.08,streaks:4}),
   slashArc(this.root,{color:0xa6f4ff,core:WHITE,outer:1.95,inner:.78,span:Math.PI*1.12,streaks:4}),
   slashArc(this.root,{color:ICE_BLUE,core:CYAN,outer:2.45,inner:1.15,span:Math.PI*1.22,streaks:5})
  ];
  this.slashes.forEach(s=>world.bloom.mark(s));

  // Seamless frost-vortex burst ring for 3★–5★ sprite-to-3D transformation
  this.morphBurst=frostCrater(this.root,0xa8f6ff);

  // 2★ Permafrost charge ridge spines & sprite speed afterimages
  this.rushSpikes=cast.star===2?Array.from({length:12},(_,i)=>node(this.root,crystal(81+i*13,5+i%2),iceSkin(i%2?0x7ee2ff:0x3c86bd).material)):[];
  this.ghosts=[];

  if(cast.star>=4){
   this.ground=new GlacialGround(this.root,world,cast,q);
   this.arms=Array.from({length:cast.star===4?1:2},(_,i)=>weaponMesh(this.root,92+i*31,cast.star===5));
  }
  this.marks=new Map();
  this.markSkin=cast.star===5?iceSkin(0xaef2ff,{opacity:.82}):null;
  this.scratch=V();
  this.lastGhostAt=-1;
 }

 spawnDashGhost(actor,t){
  const sprite=actor?.sprite;
  if(!sprite?.material.map||this.ghosts.length>=6)return;
  const mat=new T.MeshBasicMaterial({map:sprite.material.map,color:CYAN,transparent:true,opacity:.48,
   alphaTest:.05,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
  const mesh=new T.Mesh(sprite.geometry.clone(),mat);
  mesh.position.copy(actor.root.position).add(sprite.position);
  mesh.quaternion.copy(sprite.quaternion);
  mesh.scale.copy(sprite.scale);
  this.root.add(mesh);
  this.ghosts.push({mesh,mat,at:t});
 }

 markers(b,t){
  const {cast:c}=this;
  const live=new Set();
  for(const target of c.rite.targets){
   if(!b.units.some(u=>u.id===target.id&&u.finaleLock?.rite===c.rite.id))continue;
   let mark=this.marks.get(target.id);
   if(!mark){
    const g=group(this.root);g.position.set(target.x,floorY,laneZ(target.lane));
    const mist=snowField(g,0x70e8ff);
    const claws=Array.from({length:4},(_,i)=>node(g,crystal(919+i*19,5),this.markSkin.material));
    const rune=node(g,new T.TorusGeometry(.42,.014,5,28,Math.PI*1.65).rotateX(-Math.PI/2),luminous(0xa4f4ff,.58));
    rune.rotateY(.8+target.id*.7);
    mark={g,mist,claws,rune};this.marks.set(target.id,mark);
   }
   live.add(target.id);
   const power=ease(t,.05,.65),closing=ease(t,7.08,YETI_VERDICT);
   const {g,mist,claws,rune}=mark;
   g.visible=power>.01;
   mist.scale.set(.68+power*.12,.62+power*.12,1);surface(mist,t,power*(.36+closing*.34));
   rune.rotation.y+=.018;
   rune.material.opacity=power*(.44+.16*Math.sin(t*4+target.id));rune.scale.setScalar(1+.22*closing);
   claws.forEach((mesh,i)=>{
    const a=i*TAU/4+target.id*.35,arc=.58-closing*.26;
    const grow=crest(t,6.92+i*.02,7.14+i*.02,7.48);
    mesh.visible=grow>.008;
    mesh.position.set(Math.cos(a)*arc,.14+closing*.22,Math.sin(a)*arc);
    mesh.scale.set(.085,.30*grow+.18*closing,.08);
    mesh.rotation.set(-Math.sin(a)*closing*.82,i*.5,Math.cos(a)*closing*.82);
   });
  }
  for(const [id,{g,claws}] of this.marks)if(!live.has(id)){
   for(const shard of claws){shard.removeFromParent();shard.geometry.dispose();}
   releaseStage(g);this.marks.delete(id);
  }
 }

 update(b,age){
  const {cast:c,world}=this,s=YETI_STARS[c.star-1];
  const t=holdYeti(c.star,age)?YETI_HOLD:age;
  const pose=polarPose(c,t);
  this.pose=pose;
  this.ground?.update(t,pose);
  this.rig.update(t,pose);
  if(c.rite)this.markers(b,t);

  const actor=world.actors.entries.get(c.source);
  this.actor=actor;
  if(actor?.sprite.visible){
   this.original={visible:actor.sprite.visible,position:actor.sprite.position.clone(),quaternion:actor.sprite.quaternion.clone(),scale:actor.sprite.scale.clone()};
   actor.sprite.visible=!this.rig.root.visible;
   if(actor.sprite.visible){
    actor.sprite.position.x+=pose.x-c.x;
    actor.sprite.position.z+=pose.z-laneZ(c.lane);
    actor.sprite.position.y+=pose.lift;
    actor.sprite.rotateZ((world.mirrored?-1:1)*-c.direction*pose.lean*.48);
    // Volume-preserving squash & bottom-padding anchor lock (30/136) for 2D Yeti sprite!
    const sy=T.MathUtils.clamp(1-.28*pose.crouch,.72,1.25),sx=1/Math.sqrt(sy);
    actor.sprite.position.y-=actor.sprite.scale.y*(sy-1)*(30/136);
    actor.sprite.scale.y*=sy;actor.sprite.scale.x*=sx;
    if(c.star===2&&t>.40&&t<1.52&&t-this.lastGhostAt>.14){
     this.lastGhostAt=t;this.spawnDashGhost(actor,t);
    }
   }
  }
  // Fade 2★ dash afterimages
  this.ghosts=this.ghosts.filter(g=>{
   const ageG=t-g.at;
   if(ageG<0||ageG>.42){g.mesh.removeFromParent();g.mesh.geometry.dispose();g.mat.dispose();return false;}
   g.mat.opacity=.46*(1-ageG/.42);return true;
  });

  const charge=ease(t,0,.18)*fade(t,s.duration-.22,s.duration);
  const base=V(pose.x,.56+pose.lift-pose.crouch*.12,pose.z);

  // Subtle frost carpet under caster
  const groundR=c.star>=4?2.35:c.star===3?1.85:1.15;
  this.frost.position.set(base.x,floorY,base.z);
  this.frost.scale.set(groundR+pose.impact*.65,groundR*.68,1);
  surface(this.frost,t,charge*(.26+pose.impact*.48));

  // Seamless transformation frost-vortex burst when 3★–5★ morphs into 3D Glacier Beast
  const morphPeak=c.star>=3?crest(t,.22,.46,.82)+crest(t,s.duration-.55,s.duration-.28,s.duration):0;
  this.morphBurst.position.set(pose.x,floorY+.012,pose.z);
  this.morphBurst.scale.setScalar(1.65+morphPeak*.85);
  poseCrater(this.morphBurst,t,morphPeak,morphPeak*.72);

  // 4★–5★ initial cold-flame surge
  const preFlame=c.star>=4?crest(t,.10,.52,.96):0;
  this.nearFlame.group.position.set(base.x,.30+pose.lift,base.z-.22);
  this.nearFlame.group.rotation.z=1.18;
  drawFlame(this.nearFlame,t,preFlame,.68,.84);

  // 2★ Permafrost surge spikes along S-curve charge
  this.rushSpikes.forEach((spike,i)=>{
   const wave=i%4,dash=Math.floor(i/4),when=[.44,.98,1.52][dash]+wave*.055;
   const grow=crest(t,when,when+.10,when+.46);
   spike.visible=grow>.015;
   const side=dash===0?-.55:dash===1?.55:0;
   spike.position.set(c.x+c.direction*(.35+wave*.88+dash*.22),.10+grow*.28,laneZ(c.lane)+side+Math.sin(wave*.9)*.22);
   spike.rotation.set(.14*wave,1.1*i,-c.direction*(.52+grow*.42));
   spike.scale.set(.15+wave*.03,.54*grow,.14+wave*.03);
  });

  // Bespoke, distinct slash crescents & impact craters per star tier!
  const dir=c.direction,flipY=dir<0?Math.PI:0;
  if(c.star===1){
   // Hit 0 (.28): Left horizontal wide frost sweep
   const p0=p(t,.16,.52),a0=crest(t,.16,.28,.54);
   this.slashes[0].position.set(pose.x+dir*.55,.55,pose.z);
   this.slashes[0].rotation.set(.22,flipY,-.14);
   this.slashes[0].scale.setScalar(1.05);
   poseSlash(this.slashes[0],t,p0*1.18,a0*.94);
   // Hit 1 (.58): Right steep upward diagonal uppercut slash
   const p1=p(t,.46,.82),a1=crest(t,.46,.58,.84);
   this.slashes[1].position.set(pose.x+dir*.62,.70,pose.z);
   this.slashes[1].rotation.set(1.12,flipY,dir*.42);
   this.slashes[1].scale.setScalar(1.08);
   poseSlash(this.slashes[1],t,p1*1.18,a1*.96);
   // Hit 2 (.96): Double-fist ground slam frost crater
   const p2=p(t,.90,1.20),a2=crest(t,.90,.96,1.20);
   this.slashes[2].visible=false;
   this.crater.position.set(pose.x+dir*.65,floorY+.01,pose.z);
   this.crater.scale.setScalar(1.85);
   poseCrater(this.crater,t,p2,a2*.92);
  }else if(c.star===2){
   const p0=p(t,.46,.90),a0=crest(t,.46,.62,.92);
   const p1=p(t,.98,1.42),a1=crest(t,.98,1.13,1.44);
   this.slashes[0].position.set(pose.x+dir*.45,.52,pose.z);
   this.slashes[0].rotation.set(.18,flipY,.20);this.slashes[0].scale.setScalar(1.22);
   poseSlash(this.slashes[0],t,p0*1.18,a0*.88);
   this.slashes[1].position.set(pose.x+dir*.45,.52,pose.z);
   this.slashes[1].rotation.set(-.22,flipY,-.20);this.slashes[1].scale.setScalar(1.28);
   poseSlash(this.slashes[1],t,p1*1.18,a1*.88);
   this.slashes[2].visible=false;
   const pSlam=p(t,1.82,2.20),aSlam=crest(t,1.82,1.90,2.20);
   this.crater.position.set(pose.x+dir*.40,floorY+.01,pose.z);
   this.crater.scale.setScalar(2.45);
   poseCrater(this.crater,t,pSlam,aSlam*.94);
  }else if(c.star===3){
   const p0=p(t,.76,1.16),a0=crest(t,.76,.88,1.16);
   const p1=p(t,1.14,1.56),a1=crest(t,1.14,1.26,1.56);
   const p2=p(t,1.50,1.90),a2=crest(t,1.50,1.62,1.90);
   this.slashes[0].position.set(pose.x+dir*.72,.78,pose.z);
   this.slashes[0].rotation.set(.25,flipY,-.18);this.slashes[0].scale.setScalar(1.42);
   poseSlash(this.slashes[0],t,p0*1.18,a0*.92);
   this.slashes[1].position.set(pose.x+dir*.78,.86,pose.z);
   this.slashes[1].rotation.set(1.05,flipY,dir*.38);this.slashes[1].scale.setScalar(1.48);
   poseSlash(this.slashes[1],t,p1*1.18,a1*.92);
   this.slashes[2].position.set(pose.x+dir*.68,.64,pose.z);
   this.slashes[2].rotation.set(.12,flipY,.28);this.slashes[2].scale.setScalar(1.38);
   poseSlash(this.slashes[2],t,p2*1.18,a2*.86);
   const pStomp=p(t,2.74,3.18),aStomp=crest(t,2.74,2.82,3.18);
   this.crater.position.set(pose.x+dir*.35,floorY+.01,pose.z);
   this.crater.scale.setScalar(3.1);
   poseCrater(this.crater,t,pStomp,aStomp*.96);
  }else{
   // 4★ Greataxe cleaves & 5★ Dual-Cleaver slashes
   const times=c.star===4?[2.38,2.62,2.87]:[4.57,4.81,5.00];
   times.forEach((at,i)=>{
    const prog=p(t,at-.14,at+.24),alpha=crest(t,at-.14,at,at+.26);
    this.slashes[i].position.set(pose.x+dir*(c.star===5?.85:.95),c.star===5?1.35:1.05,pose.z);
    this.slashes[i].rotation.set(i===1?1.02:.24*(i-1),flipY+(i===1?.22:0),(i-1)*.38);
    this.slashes[i].scale.setScalar(c.star===5?2.25:1.85);
    poseSlash(this.slashes[i],t,prog*1.18,alpha*.96);
   });
   const pCrater=c.star===4?p(t,4.78,5.18):p(t,5.24,5.72);
   const aCrater=c.star===4?crest(t,4.78,4.86,5.18):crest(t,5.24,5.34,5.72);
   this.crater.position.set(pose.x+dir*.55,floorY+.01,pose.z);
   this.crater.scale.setScalar(c.star===5?3.6:2.9);
   poseCrater(this.crater,t,pCrater,aCrater*.92);
  }
  if(this.arms)this.weapons(t,pose);
 }

 weapons(t,pose){
  const {cast:c,rig}=this,five=c.star===5;
  const assemble=five?ease(t,4.16,4.48):ease(t,1.88,2.28);
  const shatter=five?p(t,5.38,5.82):p(t,3.04,3.42);
  const power=(five?ease(t,4.14,4.30)*fade(t,5.48,5.94):ease(t,1.88,2.08)*fade(t,3.14,3.56));
  const gripPose=p(t,five?4.18:1.90,five?4.56:2.30);
  this.arms.forEach((arm,i)=>{
   const handIdx=five?i:1;
   const angle=five?(i?1:-1):-c.direction,m=arm.g;
   const wrist=rig.hands[handIdx].getWorldPosition(this.scratch);
   this.root.worldToLocal(wrist);
   m.position.set(wrist.x,Math.max(.44,wrist.y)+shatter*.45,wrist.z);
   const arc=Math.sin(gripPose*Math.PI)*.48;
   const inertia=i?pose.right:pose.left;
   m.rotation.set(.12+arc*.16-inertia*.35,angle*.28+c.direction*pose.twist*.65,
    angle*(1.22+arc+inertia*.45)-shatter*1.6);
   m.scale.setScalar(five?.86+assemble*.68:.84+assemble*.82);
   poseWeapon(arm,t,power,assemble,shatter);
  });
 }

 restore(){
  if(!this.original)return;
  const sprite=this.actor.sprite,pose=this.original;
  sprite.visible=pose.visible;sprite.position.copy(pose.position);sprite.scale.copy(pose.scale);sprite.quaternion.copy(pose.quaternion);
  this.original=null;
 }

 dispose(){
  this.restore();
  for(const g of this.ghosts){g.mesh.removeFromParent();g.mesh.geometry.dispose();g.mat.dispose();}
  this.ghosts.length=0;
  if(this.markSkin)this.markSkin.material.dispose();
  releaseStage(this.root);
 }
}

export function yetiCinematic(b,reduced){
 const unit=b.units.find(u=>u.yetiCast?.star>=4);
 if(!unit)return null;
 const {star,start}=unit.yetiCast,age=b.time-start,quiet=holdYeti(star,age);
 const t=quiet?YETI_HOLD:age;
 const moment=star===5?crest(t,.56,1.26,1.88)+crest(t,2.98,3.34,4.22)*.56+crest(t,5.42,6.42,7.55):
  crest(t,.22,.88,1.72)+crest(t,1.86,2.38,3.12)*.58+crest(t,4.08,4.52,5.06);
 const dark=(star===5?.28:.14)*ease(t,.04,.82)*fade(t,star===5?7.78:4.88,star===5?8.8:5.2);
 return {dim:dark,zoom:reduced?0:moment*(star===5?.15:.088),rise:reduced?0:moment*(star===5?.64:.34),
  lower:reduced?0:moment*(star===5?.92:.48),quiet};
}

export class YetiVFX{
 constructor(world){
  this.world=world;this.entries=new Map();this.shards=[];this.posed=new Map();this.jolts=new Map();
  this.particleRoot=group(world.scene);this.bursts=new StageBursts(world);
  this.quality=null;this.particles=null;
 }
 get glowing(){return this.entries.size>0||this.shards.length>0;}
 selectQuality(){
  const q=POLAR_QUALITY[this.world.reduced?'still':this.world.quality]??POLAR_QUALITY.full;
  if(this.quality!==q){
   releaseStage(this.particleRoot);
   this.particleRoot=group(this.world.scene);this.particles=new PolarParticles(this.particleRoot,q);this.quality=q;
  }
  return q;
 }
 capture(event){
  if(event.type!=='yetiVerdict')return;
  captureStageFragments(this.world,{...event,victims:event.targets??[]},this.shards,this.bursts,{
   base:0x58a2d4,light:0xe8ffff,color:0x97f5ff,accent:0xb89cff,crystal:true,immediateShatter:true,reduced:this.world.reduced,burstScale:1.25});
 }
 event(e){
  if(!e.type?.startsWith('yeti'))return;
  const cast=this.entries.get(e.castId)?.cast;
  const x=cast&&e.star>=4?cast.stageX:e.x,z=laneZ(e.lane),focus=V(x,.18,z);
  const pool=this.particles,n=(base)=>Math.max(4,Math.round(base*this.quality.ribbon/POLAR_QUALITY.full.ribbon));
  const spray=(kind,origin,count,extra={})=>pool.emit(kind,e.at,origin,{n:n(count),...extra});
  if(e.type==='yetiStart'){
   spray('snow',focus,e.star>=4?34:16,{force:1.4,lift:1.8});spray('ice',focus,16,{force:1.2,lift:2.0,size:.10});
   if(e.star>=3)spray('rage',V(e.x,.62,z),e.star>=4?22:10,{force:.72,life:.48});
   this.world.effects.yetiTone(e.star>=4?'start':'hit');return;
  }
  if(e.type==='yetiStage'){
   const dramatic=e.star>=4;
   spray('ice',focus,dramatic?32:14,{force:2.0,lift:2.6,life:.85,size:.13});
   spray('flame',V(x,.38,z),dramatic?18:8,{force:1.8,lift:2.0,life:.60,dir:e.direction});
   if(dramatic){
    spray('earth',focus,14,{force:1.6,lift:3.2,size:.14,life:.92});
    spray('space',focus,16,{force:1.7,lift:2.0,size:.095,life:.98});
    this.world.effects.yetiTone(e.index===1?'roar':'crack');
   }
   return;
  }
  if(e.type==='yetiImpact'){
   const pose=cast?polarPose(cast,e.age):null;
   const origin=pose?V(pose.x+e.direction*.45,.20+pose.lift*.35,pose.z):focus;
   const heavy=['slam','fracture','grasp','cross','axe','blade'].includes(e.cue);
   spray('ice',origin,heavy?30:16,{force:heavy?2.2:1.6,lift:heavy?3.6:2.4,life:.80,dir:e.direction});
   spray('snow',origin,heavy?26:14,{force:1.9,lift:2.8,size:.13});
   spray(heavy?'earth':'fur',origin,heavy?14:10,{force:2.0,lift:2.7,life:.76,size:.12});
   spray(e.cue==='breath'?'flame':'wind',origin,heavy?10:6,{force:1.6,lift:1.7,life:.44,dir:e.direction,size:.11});
   if(e.cue==='slam'||e.cue==='fracture')this.bursts.spawn({...e,x:origin.x},{color:CYAN,count:n(18),radius:1.15+e.star*.22,life:.62,rings:false,blades:true});
   for(const target of e.targets){
    this.jolts.set(target.id,e.at);
    spray('ice',V(target.x,.48,laneZ(target.lane)),6,{life:.45,force:1.4,lift:2.2});
   }
   this.world.effects.yetiTone(heavy?'crack':'hit');
   this.world.effects.shake=Math.max(this.world.effects.shake,this.world.reduced?.012:e.cue==='slam'&&e.star>=4?.086:.034);
   return;
  }
  if(e.type==='yetiVerdict'){
   const impact=V(x,.22,z);
   spray('ice',impact,60,{force:4.8,lift:5.2,life:1.18,size:.18});
   spray('snow',impact,48,{force:4.4,lift:4.2,life:1.10,size:.16});
   spray('space',impact,38,{force:3.8,lift:4.6,life:1.06,size:.13});
   for(const target of e.targets){
    const pt=V(target.x,.34,laneZ(target.lane));
    spray('ice',pt,12,{force:1.8,lift:4.2,life:.76});spray('snow',pt,8,{force:1.8,lift:3.2,life:.74});
   }
   this.world.effects.yetiTone('roar');this.world.effects.yetiTone('crack');
   this.world.effects.shake=Math.max(this.world.effects.shake,this.world.reduced?.01:.15);
  }
 }
 update(b,events){
  this.restore();
  const q=this.selectQuality(),active=new Set();
  for(const u of b.units){
   const c=u.yetiCast;if(u.type!==YETI||u.hp<=0||!c)continue;
   active.add(c.id);
   let stage=this.entries.get(c.id);
   if(stage&&stage.q!==q){stage.dispose();stage=null;}
   if(!stage){stage=new PolarStage(this.world,c,q);this.entries.set(c.id,stage);}
   stage.update(b,b.time-c.start);
  }
  for(const [id,stage] of this.entries)if(!active.has(id)){stage.dispose();this.entries.delete(id);}
  for(const event of events)this.event(event);
  for(const u of b.units){
   const actor=this.world.actors.entries.get(u.id),at=this.jolts.get(u.id),age=b.time-at;
   const stage=u.finaleLock&&this.entries.get(u.finaleLock.rite);
   if(!actor?.sprite.visible||(!stage&&!(age<.25)))continue;
   const t=stage?b.time-stage.cast.start:0;
   const drag=stage?crest(t,1.8,2.50,3.00)*.08+crest(t,6.55,7.26,7.40)*.10:0;
   const recoil=age<.25?Math.sin(age*31)*Math.max(0,1-age/.25)*.12:0;
   this.posed.set(actor.sprite,[actor.sprite.position.clone(),actor.sprite.quaternion.clone()]);
   const strength=this.world.reduced?.38:1;
   actor.sprite.position.y+=drag*strength*.55;
   actor.sprite.rotateZ((drag*Math.sin(u.id+t*13)+recoil)*strength);
  }
  for(const [id,at] of this.jolts)if(b.time-at>.26)this.jolts.delete(id);
  this.particles.update(b.time);this.bursts.update(b.time);this.shards=updateStageFragments(this.shards,b.time);
 }
 restore(){
  for(const [sprite,[position,quaternion]] of this.posed){sprite.position.copy(position);sprite.quaternion.copy(quaternion);}
  this.posed.clear();
  for(const stage of this.entries.values())stage.restore();
 }
 clear(){
  this.restore();
  for(const stage of this.entries.values())stage.dispose();
  for(const {root} of this.shards)releaseStage(root);
  this.entries.clear();this.jolts.clear();this.shards=[];this.bursts.clear();
  releaseStage(this.particleRoot);this.particleRoot=group(this.world.scene);this.quality=null;this.particles=null;
 }
 dispose(){this.clear();this.particleRoot.removeFromParent();this.bursts.dispose();}
}
