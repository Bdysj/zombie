import * as T from './three.js';
import {laneZ} from './config.js';
import {AirRibbon} from './balloon-air.js';
import {TAU,StageBursts,captureStageFragments,luminous,releaseStage,updateStageFragments} from './stage-effects.js';
import {YETI,YETI_STARS,YETI_VERDICT,YETI_HOLD} from './yeti-skill.js';
import {CYAN,RED,WHITE,GOLD,POLAR_QUALITY,PolarParticles,V,clawTrails,coldFlame,crest,crystal,drawClaw,drawFlame,ease,group,iceSkin,node,p,snowField,surface} from './yeti-glacier.js';
import {GlacierYeti,clawSocket,polarPose,poseWeapon,weaponMesh} from './yeti-rig.js';
import {GlacialGround} from './yeti-terrain.js';

const fade=(t,a,b)=>1-ease(t,a,b);
const floorY=.15;
const holdYeti=(star,age)=>star===5&&age>=YETI_HOLD&&age<YETI_VERDICT;

class PolarStage{
 constructor(world,cast,q){
  this.world=world;this.cast=cast;this.q=q;
  this.root=group(world.scene);
  this.rig=new GlacierYeti(this.root,q,cast,world);
  this.stance=group(this.root);
  this.props=[clawSocket(this.stance),clawSocket(this.stance)];
  this.horns=[-1,1].map(side=>{
   const {material}=iceSkin(0x629fcf),root=group(this.stance);
   const spike=node(root,crystal(side+33,7),material);
   spike.rotation.z=side*.28;return root;
  });
  this.preHeart=node(this.stance,crystal(53,6),luminous(RED,.86));
  world.bloom.mark(this.preHeart);
  this.trails=clawTrails(this.root,q);
  this.second=clawTrails(this.root,q);
  this.jaw=new AirRibbon(RED,q.ribbon);this.root.add(this.jaw);
  this.frost=snowField(this.root);
  this.nearFlame=coldFlame(this.root,0x51ddee);
  this.eyes=[-1,1].map(()=>node(this.stance,crystal(33,5),luminous(RED,.84)));
  this.rushSpikes=Array.from({length:15},(_,i)=>node(this.root,crystal(81+i*13,5+i%3),iceSkin(i%3?0x71bee0:0x2c5d91).material));
  if(cast.star>=4){
   this.ground=new GlacialGround(this.root,world,cast,q);
   this.arms=Array.from({length:cast.star===4?1:2},(_,i)=>weaponMesh(this.root,92+i*31,cast.star===5));
  }
  this.marks=new Map();
  this.markSkin=cast.star===5?iceSkin(0xabebf1):null;
  this.scratch=V();
 }
 markers(b,t){
  const {cast:c}=this;
  const live=new Set();
  for(const target of c.rite.targets){
   if(!b.units.some(u=>u.id===target.id&&u.finaleLock?.rite===c.rite.id))continue;
   let mark=this.marks.get(target.id);
   if(!mark){
    const g=group(this.root);g.position.set(target.x,floorY,laneZ(target.lane));const mist=snowField(g,0x60dbeb);
    const claws=Array.from({length:5},(_,i)=>node(g,crystal(919+i*19,5),this.markSkin.material));
    const rune=node(g,new T.TorusGeometry(.39,.013,5,28,Math.PI*1.64).rotateX(-Math.PI/2),luminous(RED,.53));
    rune.rotateY(.88+target.id*.72);
    mark={g,mist,claws,rune};this.marks.set(target.id,mark);
   }
   live.add(target.id);
   const power=ease(t,.02,.62),closing=ease(t,7.10,YETI_VERDICT);
   const {g,mist,claws,rune}=mark;
   g.visible=power>.01;
   mist.scale.set(.76+power*.10,.70+power*.10,1);surface(mist,t,power*(.41+closing*.30));
   rune.material.opacity=power*(.43+.15*Math.sin(t*4+target.id));rune.scale.setScalar(1+.24*closing);
   claws.forEach((mesh,i)=>{
    const a=(i-2)*.65+target.id*.11,arc=.65-closing*.31;
    const grow=crest(t,6.98+i*.019,7.18+i*.019,7.48);
    mesh.visible=grow>.006;
    mesh.position.set(Math.cos(a)*arc,.17+closing*.28,Math.sin(a)*arc);
    mesh.scale.set(.10,.34*grow+.20*closing,.091);mesh.rotation.set(-Math.sin(a)*closing*.91,i*.4,Math.cos(a)*closing*.91);
   });
  }
  for(const [id,{g,claws}] of this.marks)if(!live.has(id)){
   // The caster owns the shared crystal material until the end of the scene.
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
  this.rig.update(t,pose,this.ground?.banks);
  if(c.rite)this.markers(b,t);
  const actor=world.actors.entries.get(c.source);
  this.actor=actor;
  if(actor?.sprite.visible){
   this.original={visible:actor.sprite.visible,position:actor.sprite.position.clone(),quaternion:actor.sprite.quaternion.clone(),scale:actor.sprite.scale.clone()};
   actor.sprite.visible=!this.rig.root.visible;
   if(actor.sprite.visible){
    actor.sprite.position.x+=pose.x-c.x;
    actor.sprite.position.z+=pose.z-laneZ(c.lane);
    actor.sprite.position.y+=pose.lift-pose.crouch*.23;
    actor.sprite.rotateZ((world.mirrored?-1:1)*-c.direction*pose.lean*.57);
    actor.sprite.rotateY(pose.turn);
    actor.sprite.scale.y*=1-.35*pose.crouch;
   }
  }
  const charge=ease(t,0,.21)*fade(t,s.duration-.25,s.duration),base=V(pose.x,.57+pose.lift-pose.crouch*.16,pose.z);
  const heartbeat=1+.24*Math.sin(t*19)**4;
  this.stance.visible=!this.rig.root.visible;
  this.stance.position.copy(base);
  this.preHeart.visible=c.star===5&&t<.95;
  this.preHeart.position.set(-c.direction*.03,.17,.24);this.preHeart.scale.setScalar(.15*heartbeat*ease(t,.09,.41));
  this.preHeart.rotation.set(.27,t*.61,.23);
  for(const [i,claw] of this.props.entries()){
   const side=i?1:-1,whip=i?pose.right:pose.left;
   claw.g.visible=charge>.003;
   claw.g.position.set(c.direction*(.26+whip*.44),.03+(i?1:-1)*.13+.28*whip,side*.10+.15);
   claw.g.rotation.set(side*.25,c.direction===-1?Math.PI:0,c.direction*side*.58*whip);
   claw.g.scale.setScalar(charge*(.72+.58*whip));claw.ice.t.value=t;claw.ice.stress.value=.67+whip*1.32;
  }
  const shoulder=c.star===2?charge:0;
  this.horns.forEach((horn,i)=>{
   const side=i?1:-1;
   horn.visible=shoulder>.01;horn.position.set(-c.direction*.07,.21+shoulder*.17,.21+side*.16);
   horn.rotation.z=-c.direction*(.63+pose.arm*.36);
   horn.scale.set(.14*shoulder,.28*shoulder,.17*shoulder);
  });
  this.eyes.forEach((eye,i)=>{
   eye.position.set(c.direction*.23+.055*i,.30+.04*i,.19+.025*i);
   eye.scale.set(.038*charge,.021*charge,.029*charge);eye.visible=charge>.04;
  });
  const rel=c.star===2?(pose.impact+.36)*charge:0;
  this.jaw.trace((u,v)=>v.set(base.x+c.direction*(.21-u*1.33),base.y+.35+Math.sin(u*TAU+t*10)*.07,base.z+.24-u*.089),.037,rel*.74,t,.63);
  const groundR=c.star>=4?2.42:1.09;
  this.frost.position.set(base.x,floorY+.003,base.z);this.frost.scale.set(groundR+pose.impact*.85,groundR*.71,1);
  surface(this.frost,t,charge*(.21+pose.impact*.67));
  const preFlame=c.star>=4?crest(t,.09,.54,.98):0;
  this.nearFlame.group.position.set(base.x,.27+pose.lift,base.z-.28);this.nearFlame.group.rotation.z=1.21;
  drawFlame(this.nearFlame,t,preFlame,.72,.91);
  this.rushSpikes.forEach((spike,i)=>{
   const wave=i%5,dash=Math.floor(i/5),when=[.43,.98,1.54][dash]+wave*.046;
   const grow=c.star===2?crest(t,when,when+.10,when+.49):0;
   spike.visible=grow>.015;
   spike.position.set(c.x+c.direction*(.26+wave*.80+dash*.29),.11+grow*.31,laneZ(c.lane)+(dash-1)*.55+Math.sin(wave*.70)*.17);
   spike.rotation.set(.13*wave,1.2*i,-c.direction*(.63+grow*.45));spike.scale.set(.15+wave*.034,.58*grow,.14+wave*.036);
  });
  const ending=c.star===5?crest(t,7.28,YETI_VERDICT,7.84):0;
  const large=this.rig.root.visible;
  const origin=V(c.star===5&&ending>0?c.stageX-c.direction*1.8:pose.x,large?1.33+pose.lift*.49:.61+pose.lift,pose.z);
  const swipe=pose.impact*(large?.87:.93);
  const strength=Math.max(swipe,ending);
  this.trails.forEach((trail,i)=>drawClaw(trail,t,strength*(.92-i*.072),origin,c.direction,i,large?1.8:1,large));
  this.second.forEach((trail,i)=>drawClaw(trail,t,Math.max(ending,pose.right*(c.star>=4?.65:0)),origin.clone().add(V(c.direction*.91,.13,-.41)),
   -c.direction,i,large?1.52:.92,large));
  if(this.arms)this.weapons(t,pose);
 }
 weapons(t,pose){
  const {cast:c,rig}=this,five=c.star===5;
  const assemble=five?ease(t,4.16,4.49):ease(t,1.89,2.29);
  const shatter=five?p(t,5.40,5.83):p(t,3.04,3.44);
  const power=(five?ease(t,4.15,4.30)*fade(t,5.49,5.96):ease(t,1.90,2.10)*fade(t,3.15,3.58));
  const gripPose=p(t,five?4.18:1.90,five?4.58:2.30);
  this.arms.forEach((arm,i)=>{
   const angle=five?(i?1:-1):-c.direction,m=arm.g;
   const wrist=rig.hands[i].getWorldPosition(this.scratch);
   this.root.worldToLocal(wrist);
   m.position.set(wrist.x,Math.max(.46,wrist.y)+shatter*.75,wrist.z);
   const arc=Math.sin(gripPose*Math.PI)*.53;
   const inertia=(i?pose.right:pose.left);
   const offset=crest(t,five?4.51:2.28,five?4.75:2.55,five?5.05:2.91);
   m.rotation.set(.13+arc*.17-inertia*.32,angle*.27+c.direction*inertia*.33,
    angle*(1.49+arc+inertia*.42-offset*.54)-shatter*2.3);
   m.scale.setScalar(five?1.40+assemble*1.25:1.05+assemble*1.72);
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
  if(this.markSkin)this.markSkin.material.dispose();
  releaseStage(this.root);
 }
}

export function yetiCinematic(b,reduced){
 const unit=b.units.find(u=>u.yetiCast?.star>=4);
 if(!unit)return null;
 const {star,start}=unit.yetiCast,age=b.time-start,quiet=holdYeti(star,age);
 const t=quiet?YETI_HOLD:age;
 const moment=star===5?crest(t,.57,1.28,1.88)+crest(t,2.98,3.32,4.22)*.63+crest(t,5.43,6.45,7.57):
  crest(t,.21,.89,1.73)+crest(t,1.86,2.39,3.12)*.69+crest(t,4.08,4.53,5.07);
 const dark=(star===5?.34:.16)*ease(t,.02,.84)*fade(t,star===5?7.79:4.89,star===5?8.8:5.2);
 return {dim:dark,zoom:reduced?0:moment*(star===5?.20:.108),rise:reduced?0:moment*(star===5?.98:.49),
  lower:reduced?0:moment*(star===5?1.64:.78),quiet};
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
   base:0x6199b9,light:0xe8ffff,color:0x97f5ff,accent:0xe0f9b4,crystal:true,immediateShatter:true,reduced:this.world.reduced,burstScale:1.30});
 }
 event(e){
  if(!e.type?.startsWith('yeti'))return;
  const cast=this.entries.get(e.castId)?.cast;
  const x=cast&&e.star>=4?cast.stageX:e.x,z=laneZ(e.lane),focus=V(x,.17,z);
  const pool=this.particles,n=(base)=>Math.max(4,Math.round(base*this.quality.ribbon/POLAR_QUALITY.full.ribbon));
  const spray=(kind,origin,count,extra={})=>pool.emit(kind,e.at,origin,{n:n(count),...extra});
  if(e.type==='yetiStart'){
   spray('snow',focus,e.star>=4?39:16,{force:1.5,lift:1.8});spray('fur',focus,27,{size:.12});
   spray('rage',V(e.x,.65,z),e.star>=4?35:15,{force:.80,life:.58});
   this.world.effects.yetiTone(e.star>=4?'start':'hit');return;
  }
  if(e.type==='yetiStage'){
   const dramatic=e.star>=4;
   spray('ice',focus,dramatic?38:15,{force:2.2,lift:2.8,life:.92,size:.14});
   spray('flame',V(x,.39,z),dramatic?23:8,{force:2.0,lift:2.25,life:.65,dir:e.direction});
   if(dramatic){
    spray('earth',focus,17,{force:1.8,lift:3.8,size:.16,life:1.04});
    spray('space',focus,19,{force:1.83,lift:2.1,size:.097,life:1.1});
    this.world.effects.yetiTone(e.index===1?'roar':'crack');
   }
   return;
  }
  if(e.type==='yetiImpact'){
   const pose=cast?polarPose(cast,e.age):null;
   const origin=pose?V(pose.x,.17+pose.lift*.43,pose.z):focus;
   const heavy=['slam','fracture','grasp','cross','axe','blade'].includes(e.cue);
   spray('ice',origin,heavy?36:17,{force:heavy?2.3:1.65,lift:heavy?4.0:2.7,life:.84,dir:e.direction});
   spray('snow',origin,heavy?32:16,{force:2.1,lift:3.3,size:.15});
   spray(heavy?'earth':'fur',origin,heavy?19:13,{force:2.4,lift:3.1,life:.82,size:.13});
   spray(e.cue==='breath'?'flame':'wind',origin,heavy?12:7,{force:1.7,lift:1.82,life:.45,dir:e.direction,size:.12});
   if(e.cue==='slam')this.bursts.spawn({...e,x:origin.x},{color:CYAN,count:n(21),radius:1.23+e.star*.24,life:.68,rings:true,blades:true});
   for(const target of e.targets){this.jolts.set(target.id,e.at);spray('ice',V(target.x,.48,laneZ(target.lane)),5,{life:.43,force:1.4,lift:2.1});}
   this.world.effects.yetiTone(heavy?'crack':'hit');
   this.world.effects.shake=Math.max(this.world.effects.shake,this.world.reduced?.012:e.cue==='slam'&&e.star>=4?.092:.036);
   return;
  }
  if(e.type==='yetiVerdict'){
   const impact=V(x,.21,z);
   spray('ice',impact,72,{force:6.0,lift:6.0,life:1.27,size:.20});spray('earth',impact,36,{force:5.0,lift:6.2,life:1.20,size:.26});
   spray('rage',impact,44,{force:4.5,lift:4.9,life:.8,size:.10});spray('space',impact,44,{force:4.5,lift:5.3,life:1.13,size:.14});
   for(const target of e.targets){
    const point=V(target.x,.31,laneZ(target.lane));
    spray('ice',point,11,{force:1.87,lift:4.6,life:.79});spray('snow',point,7,{force:2.0,lift:3.5,life:.78});
   }
   this.world.effects.yetiTone('roar');this.world.effects.yetiTone('crack');
   this.world.effects.shake=Math.max(this.world.effects.shake,this.world.reduced?.01:.165);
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
   const drag=stage?crest(t,1.8,2.51,3.02)*.09+crest(t,6.55,7.28,7.40)*.12:0;
   const recoil=age<.25?Math.sin(age*31)*Math.max(0,1-age/.25)*.13:0;
   this.posed.set(actor.sprite,[actor.sprite.position.clone(),actor.sprite.quaternion.clone()]);
   const strength=this.world.reduced?.39:1;
   actor.sprite.position.y+=drag*strength*.65;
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
