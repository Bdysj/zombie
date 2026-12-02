import * as T from './three.js';
import {laneZ,seededRandom} from './config.js';
import {POGO,POGO_STARS,POGO_VERDICT,POGO_NORMAL_HEIGHT} from './pogo-skill.js';
import {AirInstances,AirRibbon,airborneShatter} from './balloon-air.js';
import {PogoMachines,MechanicalInstances,BLUE,VIOLET,PINK,STEEL,GOLD,INK,WHITE} from './pogo-machines.js';
import {TAU,ease,part,envelope,elastic,mix,pogoMotion,ghostMotion} from './pogo-motion.js';
import {stageTopOffset} from './stage-effects.js';

export const POGO_QUALITY={
 full:{platforms:28,balls:240,gears:90,springs:170,sparks:440,steam:47,trail:72,ghostTrails:32},
 light:{platforms:20,balls:132,gears:47,springs:90,sparks:232,steam:28,trail:50,ghostTrails:18},
 still:{platforms:12,balls:66,gears:24,springs:44,sparks:116,steam:16,trail:32,ghostTrails:8}
};
const PALETTE=[PINK,BLUE,GOLD,0xe9d1ff,0x7a97be,VIOLET,0x989084,0x97a960,0xfcd1ab,WHITE];
const vector=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const upperDiscBounds=new T.Box3(vector(-5.05,-.19,-5.05),vector(5.05,.20,5.05));
const springCoreBounds=new T.Box3(vector(-1.12,-1.12,-1.12),vector(1.12,1.12,1.12));
const railBounds=new T.Box3(vector(-4.39,-.10,-3.32),vector(4.39,4.24,3.32));
const springStageZ=center=>laneZ(T.MathUtils.clamp(center,3.45,5.25));
const jitter=t=>Math.sin(t*8.79+Math.cos(t*4.36+4.1)*5.2);

export class PogoVFX{
 constructor(world){
  this.world=world;this.machines=new PogoMachines();
  this.casts=new Map();this.equipped=new Map();this.bursts=[];this.loose=[];this.hidden=new Set();this.posed=new Map();
  this.point={};this.replay={};
 }
 get quality(){return POGO_QUALITY[this.world.reduced?'still':this.world.quality];}
 get glowing(){return this.casts.size>0;}
 cinematic(b){
  let state=null;
  for(const u of b.units){
   const c=u.pogoCast;
   if(!c||c.star<4||state?.star>c.star)continue;
   const t=b.time-c.start,five=c.star===5;
   state={star:c.star,clock:t,style:1,
    amount:(five?.94:.62)*envelope(t,.05,1.24,five?6.92:4.06,five?7.8:4.5),
    horizon:(five?.76:.35)*envelope(t,.37,1.74,five?6.67:3.76,five?7.59:4.43),
    impact:this.world.reduced?0:part(t,five?6.65:4.03,five?7.25:4.49),
    compression:this.world.reduced?0:five?envelope(t,4.78,5.7,5.98,6.15):envelope(t,3.50,3.85,3.98,4.12)*.43,
    lookUp:this.world.reduced?0:(five?.53:.30)*envelope(t,.54,1.39,five?6.12:3.83,five?7.4:4.46),
    zoom:this.world.reduced?0:(five?.17:.105)*envelope(t,.35,1.32,five?7.04:4.14,five?7.8:4.5),
    resolution:this.world.reduced?.66:this.world.quality==='light'?.82:1,quiet:five&&t>=5.7&&t<6};
  }
  return state;
 }
 create(c){
  const q=this.quality,root=new T.Group(),major=c.star>=4,five=c.star===5;
  this.world.scene.add(root);
  const rand=seededRandom(615+c.id*177),random=Array.from({length:470},()=>Array.from({length:6},rand));
  const trails=Array.from({length:major?40:c.star===3?13:7},(_,i)=>{
   const r=new AirRibbon(i%3===0?BLUE:i%3===1?PINK:GOLD,q.trail);
   root.add(r);this.world.bloom.mark(r);return r;
  });
  const fields=Array.from({length:major?11:c.star===3?6:3},(_,i)=>this.machines.field(root,i%2?BLUE:PINK));
  const sparks=new AirInstances(new T.PlaneGeometry(2,2),'shard',major?q.sparks:90);
  const steam=new AirInstances(new T.PlaneGeometry(2,2),'cloud',major?q.steam:13);
  const balls=new MechanicalInstances(this.machines.geometry.sphere,five?q.balls:major?Math.min(52,q.balls):1);
  const gears=new MechanicalInstances(this.machines.geometry.gear,major?q.gears:20);
  const springs=new MechanicalInstances(this.machines.geometry.spare,major?q.springs:10);
  const pebbles=new MechanicalInstances(this.machines.geometry.point,major?Math.min(q.sparks,225):48,false);
  const arcs=new MechanicalInstances(this.machines.geometry.arc,major?36:1);
  root.add(steam,sparks,balls,gears,springs,pebbles,arcs);steam.renderOrder=3;sparks.renderOrder=8;
  const e={c,root,random,trails,fields,sparks,steam,balls,gears,springs,pebbles,arcs,echoes:[],targets:new Map(),
   prop:this.machines.spring(root),energy:this.machines.spring(root,true),ghostBase:null};
  e.shock=this.machines.ground(root);
  if(major){
   const m=this.machines;
   e.platforms=Array.from({length:five?q.platforms:12},(_,i)=>m.platform(root,i));
   e.bumpers=Array.from({length:five?8:6},(_,i)=>m.bumper(root,i));
   e.towers=Array.from({length:five?5:0},(_,i)=>m.tower(root,i));
   e.rings=Array.from({length:five?9:5},(_,i)=>m.part(root,'torus',i%2?PINK:BLUE,0,0,0,.7,.7,.5,i%2?PINK:BLUE));
   e.pendulums=Array.from({length:five?3:2},(_,i)=>m.pendulum(root,i));
   e.rails=Array.from({length:five?2:1},(_,i)=>m.rail(root,i));
   e.launchers=Array.from({length:2},(_,i)=>m.disc(root,five?4.45:1.62,i?BLUE:PINK));
   e.cage=Array.from({length:five?18:5},(_,i)=>{
    const coil=m.coil(root);coil.diameter.value=five?.91:.72;
    if(i===0)this.world.bloom.mark(coil.mesh);return coil;
   });
   e.giant=m.coil(root,true);e.giant.diameter.value=2.85;
   this.world.bloom.mark(e.giant.mesh);
   const core=m.part(root,'sphere',0xb1a0d4,0,0,0,1,1,1);
   m.flatRing(core,GOLD,0,0,0,1.05,GOLD);
   m.part(core,'torus',BLUE,0,0,0,1.05,1.05,1.05,BLUE);
   m.part(core,'torus',INK,0,0,0,1.045,1.045,.45).rotateY(Math.PI/2);
   e.core=core;
   e.big=null;
  }
  this.casts.set(c.id,e);
  return e;
 }
 removeCast(id){
  const e=this.casts.get(id);
  for(const batch of [e.sparks,e.steam,e.balls,e.gears,e.springs,e.pebbles,e.arcs]){
   batch.dispose();batch.material.dispose();
  }
  e.sparks.geometry.dispose();e.steam.geometry.dispose();
  for(const trace of e.trails){trace.geometry.dispose();trace.material.dispose();}
  this.machines.disposeNode(e.root);
  this.casts.delete(id);
 }
 attachBody(parent,source,ghost){
  const material=new T.MeshBasicMaterial({map:source.material.map,transparent:true,alphaTest:.05,depthWrite:false,
   side:T.DoubleSide,toneMapped:false,color:ghost?0xc7beff:0xffffff,fog:false});
  const light={value:0},shatterCut={value:0};
  material.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,{pogoTint:light,shatterCut});
   shader.fragmentShader='uniform float pogoTint,shatterCut;\n'+shader.fragmentShader.replace('#include <map_fragment>',
    `#include <map_fragment>\n${airborneShatter}\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.65,1.),pogoTint);`);
  };
  material.customProgramCacheKey=()=> 'pogo-spectral-body';
  const sprite=new T.Mesh(source.geometry.clone(),material);
  sprite.userData.disposeMaterial=true;sprite.userData.disposeGeometry=true;
  sprite.renderOrder=ghost?5:6;parent.add(sprite);
  return {sprite,light,shatterCut};
 }
 copyBody(body,template){
  const {sprite}=body;
  sprite.material.map=template.material.map;
  const uv=sprite.geometry.attributes.uv;uv.copy(template.geometry.attributes.uv);uv.needsUpdate=true;
 }
 native(u,actor,b){
  const active=u.type===POGO&&!u.pogoCast&&!u.pogoDisarmed&&actor?.sprite.visible;
  const current=this.equipped.get(u.id);
  if(!active){
   if(current&&u.pogoDisarmed){
    this.machines.disposeNode(current.root);this.equipped.delete(u.id);
   }else if(current)current.root.visible=false;
   return;
  }
  const s=current??this.machines.spring(this.world.scene);
  if(!current)this.equipped.set(u.id,s);
  const move=u.mode==='walk'||u.mode==='idle';
  const t=b.time,beat=.5+.5*Math.sin(t*(u.mode==='walk'?14:11)+u.id);
  const flight=u.knockFlight?.kind==='almanacPogo'?u.knockFlight:null;
  const progress=flight?part(t,flight.started,flight.until):0;
  const load=flight?.78+Math.sin(Math.PI*progress)*.37:move?.62+beat*.39:.61;
  const hop=flight?4*progress*(1-progress)*POGO_NORMAL_HEIGHT:move?beat**2*.118:0;
  const h=this.machines.setSpring(s,load,(beat-.5)*.58,0);
  s.root.visible=true;s.root.position.set(actor.root.position.x,actor.root.position.y+hop+.115,actor.root.position.z);
  this.remember(actor.sprite);
  actor.sprite.position.y+=h+hop+.025;
  if(!this.world.reduced)actor.sprite.rotateZ(.08*(beat-.5));
 }
 remember(sprite){
  if(!this.posed.has(sprite))this.posed.set(sprite,[sprite.position.clone(),sprite.quaternion.clone(),sprite.scale.clone()]);
 }
 restore(){
  for(const [sprite,[position,rotation,scale]] of this.posed){
   sprite.position.copy(position);sprite.quaternion.copy(rotation);sprite.scale.copy(scale);
  }
  this.posed.clear();
  for(const sprite of this.hidden)sprite.visible=true;
  this.hidden.clear();
 }
 clear(){
  this.restore();
  for(const id of this.casts.keys())this.removeCast(id);
  for(const spring of this.equipped.values())this.machines.disposeNode(spring.root);
  this.equipped.clear();
  for(const burst of this.bursts)this.machines.disposeNode(burst.mesh);
  for(const loose of this.loose)this.machines.disposeNode(loose.spring.root);
  this.bursts=[];this.loose=[];
 }
 dispose(){this.clear();this.machines.dispose();}
 update(b,events){
  const ids=new Set(),live=new Set(b.units.map(u=>u.id));
  for(const u of b.units){
   if(u.type!==POGO)continue;
   const actor=this.world.actors.entries.get(u.id);
   this.native(u,actor,b);
   const c=u.pogoCast;
   if(!c)continue;
   ids.add(c.id);
   const e=this.casts.get(c.id)??this.create(c);
   e.c=c;
   const t=Math.max(0,b.time-c.start);
   this.pose(e,u,actor,t);
   this.avatars(e,actor,t);
   if(c.star>=4)this.stage(e,t);
   if(c.star===5)this.plants(e,b,t);
   this.flow(e,t);this.particles(e,t);
  }
  for(const id of this.casts.keys())if(!ids.has(id))this.removeCast(id);
  for(const [id,spring] of this.equipped)if(!live.has(id)){
   this.machines.disposeNode(spring.root);this.equipped.delete(id);
  }
  this.events(events,b.time);
 }
 pose(e,u,actor,t){
  const c=e.c,p=pogoMotion(c,t,this.point);
  const before=actor?.sprite;
  if(before?.visible){
   const original=e.ghostBase??={position:vector(),quaternion:new T.Quaternion(),scale:vector()};
   original.position.copy(before.position);original.quaternion.copy(before.quaternion);original.scale.copy(before.scale);
  }
  const spring=u.pogoDisarmed?e.energy:e.prop;
  e.prop.root.visible=!u.pogoDisarmed;e.energy.root.visible=u.pogoDisarmed;
  const heat=(c.star>=4?.55:.19)*(1-ease(t,POGO_STARS[c.star-1].duration-.40,POGO_STARS[c.star-1].duration))+
   .74*(1-p.spring)*envelope(t,0,.13,6.09,6.32);
  const h=this.machines.setSpring(spring,p.spring,p.bend,Math.max(0,heat));
  spring.root.position.set(p.x,p.y+.115,p.z);
  spring.root.rotation.set(Math.sin(t*4)*.08,0,-p.roll);
  if(!before?.visible)return;
  this.remember(before);
  const roll=p.roll-(this.world.reduced?.19*Math.sin(p.roll):0);
  before.position.x+=p.x-c.x+Math.sin(-p.roll)*(h+.19);
  before.position.y+=p.y+(h+.032)*Math.cos(p.roll);
  before.position.z+=p.z-laneZ(c.lane);
  before.rotateZ(roll*(this.world.mirrored?1:-1));
  before.scale.y*=.86+.14*p.spring;
  before.scale.x*=1+.17*(1-p.spring);
 }
 avatars(e,actor,t){
  const c=e.c,star=c.star,s=actor?.sprite,base=e.ghostBase;
  if(star<3||!base||!s)return;
  const five=star===5,four=star===4,count=five?32:four?12:6;
  while(e.echoes.length<count){
   const root=new T.Group();e.root.add(root);
   e.echoes.push({root,body:this.attachBody(root,s,true),spring:this.machines.spring(root,true)});
  }
  for(const [i,ghost] of e.echoes.entries()){
   const enter=(five?2.30:four?.80:.51),exit=five?6.78:four?3.75:2.64;
   const opacity=envelope(t,enter+i*.004,enter+.15+i*.004,exit,exit+.18);
   ghost.root.visible=opacity>.003;
   if(!ghost.root.visible)continue;
   const p=ghostMotion(c,t,i,e.random[i],this.point);
   const strength=five?.69:four?.59:.74,scale=five?.64+i%5*.057:four?.68+i%3*.07:.82;
   const h=this.machines.setSpring(ghost.spring,p.spring,p.bend,.48);
   ghost.root.position.set(p.x,p.y+.115,p.z);
   ghost.root.scale.setScalar(scale*mix(.78,1,opacity));
   ghost.spring.root.rotation.z=-(this.world.mirrored?-1:1)*p.roll;
   const {sprite,light}=ghost.body;
   this.copyBody(ghost.body,s);
   sprite.position.copy(base.position);
   sprite.position.y+=(h+.025)*Math.cos(p.roll);
   sprite.position.x+=Math.sin(p.roll)*h*.65;
   sprite.quaternion.copy(base.quaternion);sprite.rotateZ(p.roll*(this.world.mirrored?1:-1));
   sprite.scale.copy(base.scale);
   sprite.material.opacity=strength*opacity;
   light.value=.40+.38*(i%3)/2;
  }
  if(star<4)return;
  if(!e.big){
   const root=new T.Group();e.root.add(root);
   const body=this.attachBody(root,s,true);
   body.sprite.material.depthTest=false;body.sprite.renderOrder=10;
   e.big={root,body,spring:this.machines.spring(root,true)};
  }
  const {root,body,spring}=e.big;
  const begin=five?6.02:3.52,hit=five?POGO_VERDICT:4.13,up=begin+(five?.27:.26);
  const alpha=envelope(t,begin,begin+.18,hit,hit+(five?.32:.24));
  root.visible=alpha>.002;
  if(root.visible){
   const apex=ease(t,begin,up),fall=part(t,up,hit)**2.45,roll=part(t,begin,hit-.095)*TAU*3;
   const y=apex*(1-fall)*(five?3.15:4.4);
   const z=five?mix(springStageZ(c.center)+.62,laneZ(c.center)+1.30,fall):laneZ(c.center)+.47;
   root.position.set(c.focus.x+.41*(1-fall)*Math.sin(t*19),.12+y,z);
   root.scale.setScalar((five?2.12:2.02)*mix(.80,1.25,fall));
   const h=this.machines.setSpring(spring,1+.49*apex*(1-fall)-.68*ease(t,hit-.04,hit+.06),.45*Math.sin(t*32),.98);
   spring.root.rotation.z=-(this.world.mirrored?-1:1)*roll;
   this.copyBody(body,s);
   const sprite=body.sprite;
   sprite.position.copy(base.position);
   sprite.position.y+=(h+.03)*Math.cos(roll);
   sprite.position.x+=Math.sin(roll)*h*.7;
   sprite.quaternion.copy(base.quaternion);sprite.rotateZ(roll*(this.world.mirrored?1:-1));
   sprite.scale.copy(base.scale);
   if(five){
    const geometry=sprite.geometry;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    root.position.y-=stageTopOffset(this.world.camera,sprite,geometry.boundingBox,.86);
   }
   sprite.material.opacity=alpha*.99;body.light.value=.31;
  }
 }
 stage(e,t){
  const {c}=e,five=c.star===5;
  const edge=five?Math.abs(c.center-4)/4:0;
  const z=five?springStageZ(c.center):laneZ(c.center);
  const time=five?Math.min(t,5.7):t;
  const show=five?envelope(t,.97,1.96,7.14,7.8):envelope(t,.01,.77,4.13,4.50);
  const change=five?ease(t,3.8,4.30)*(1-ease(t,5.07,5.65)):0;
  const compress=five?ease(t,4.92,5.7):ease(t,3.50,3.95);
  const release=five?part(t,6,7.07):part(t,4.13,4.57);
  const rebound=five?envelope(t,6,6.13,6.28,6.77):envelope(t,4.07,4.18,4.22,4.51);
  const heat=(compress*.82+rebound*.73)*(1-release*.56);
  for(const [i,asset] of e.platforms.entries()){
   const [r,a,h,d,k]=e.random[i+68],theta=i*2.399963+time*(five?.27:.48);
   const line=i%3-1,station=Math.floor(i/3)-1.5;
   const radius=2.3+4.06*r;
   const baseX=five?Math.cos(theta)*radius:station*3.21;
   const baseZ=five?Math.sin(theta)*radius*.72:line*1.29+d*.21;
   const baseY=five?1.03+(i%5)*.62+baseZ*.40:.13+h*.36;
   const fold=compress*(five?.69:.95),rise=change*(1.1+h*1.63);
   const shatter=release**.75;
   asset.root.visible=show>.001&&(!five||i<this.quality.platforms);
   asset.root.position.set(mix(baseX,Math.cos(theta)*1.12,fold)+Math.cos(theta)*shatter*(3.1+r*3.39),
    mix(baseY+rise,i%6*.12+.19,fold)-(1-show)*.92+rebound*(1+h*.46)-shatter**2*(2.35+h*2.4),
    z+mix(baseZ,Math.sin(theta)*1.02,fold)+Math.sin(theta)*shatter*4.63);
   asset.root.rotation.set(change*(i%2?Math.PI:Math.PI/2)+shatter*(i%2?5:-5),theta*.71+release*3.8,
    .13*Math.sin(time*7+i)+shatter*(i%2?3:-2));
   asset.root.scale.setScalar(show*(five?.57+r*.40:1)*(1-release*.38));
   const oscillate=.5+.5*Math.sin(time*(3.2+time*.99)*Math.PI+i*1.17);
   this.machines.stroke(asset,.17+(.22+oscillate*.37)*(1-compress)+rebound*.48,
    .37*Math.sin(time*6+i)+shatter,heat+oscillate*.46,time);
  }
  for(const [i,b] of e.bumpers.entries()){
   const a=i/e.bumpers.length*TAU+(time*envelope(t,five?1.3:2.1,five?1.83:2.66,6.15,7.08))*(five?1.1:1.58);
   const r=mix(five?5.78:4.47,five?2.9:1.42,compress)+release*4.5;
   const zz=Math.sin(a)*r*(five?.65:.48);
   b.position.set(Math.cos(a)*r,1.67+i%4*.66+zz*.39+change*.87-release**1.45*4.3,z+zz);
   b.scale.setScalar(show*(1-release*.57)*(five?1.07:.97));
   b.rotation.set(.35*Math.sin(time*8+i)+change*Math.PI+release*10,.69*Math.cos(a)+release*i,
    a+time*1.75+release*6);
   b.visible=show>.003;
  }
  for(const [i,p] of e.pendulums.entries()){
   const sign=i%2?1:-1,angle=(time*(five?3.8:5.9)+i*2.38);
   const swing=Math.sin(angle)*(five?.85:.50)+change*.75;
   p.root.position.set(sign*(3.90-i*.36)*(1-.54*compress)+release*4.4*sign,
    3.56+i*.83+change*.77-release**2*5.5,z+1.10+i*.48);
   p.root.rotation.set(.13*Math.sin(time*4)+release*3.9,sign*.22+.21*Math.cos(time*10)+release*6,
    swing+release*TAU*sign);
   p.root.scale.setScalar(show*(five?1:.74)*(1-release*.66));
   p.beam.scale.y=2.25*(1-compress*.18)*(1+rebound*.35);
   p.weight.scale.set(.54*(1+compress*.29),.54*(1-compress*.41),.54*(1+compress*.29));
   p.root.visible=show>.001;
  }
  for(const [i,tower] of e.towers.entries()){
   const a=i*TAU/5+.48,r=mix(5.03,2.36,compress)+release*4.3;
   tower.root.position.set(Math.cos(a)*r,1.2+i%3*.62+Math.sin(a)*.73+change*1.2-release*release*4.3,z+Math.sin(a)*r*.78);
   tower.root.rotation.set(change*(i%2?Math.PI:Math.PI/2)+release*i,.38*Math.sin(time*1.7)+release*7,
    .03*Math.cos(time*9)+release*TAU*(i%2?1:-1));
   tower.root.scale.setScalar(show*(1-release*.65)*(i===0?1.28:.91));
   tower.lift.position.y=1.44+.26*Math.sin(time*8+i);
   this.machines.stroke(tower.drive,.32+.55*(.5+.5*Math.sin(time*7+i))*(1-compress),.44*change,heat,time);
   tower.root.visible=show>.001;
  }
  for(const [i,ring] of e.rings.entries()){
   const a=i*TAU/e.rings.length+time*.86,r=mix(5.03,1.65,compress)+release*3.8,zz=Math.sin(a)*r*.68;
   ring.position.set(Math.cos(a)*r,2.07+.17*i+zz*.25+change*.84-release**1.65*4.3,z+zz);
   ring.rotation.set(.67*Math.sin(a)+change*1.61+release*5,a+.45*Math.sin(time*2.8)+release*5,time*(2+i*.44));
   ring.scale.setScalar(show*(.71+i%3*.22)*(1-compress*.31)*(1-release));
   ring.visible=show>.003&&release<.46+i*.028;
  }
  for(const [i,rail] of e.rails.entries()){
   rail.position.set(0,(five?.38:0)+i*.33+change*.82+rebound*1.08-release*3.4,z);
   rail.scale.set(show*(1-.48*compress)+rebound*.29,show*(1-.74*compress)+rebound*.71,show*(1-.47*compress)+rebound*.29);
   rail.rotation.set(change*.61+release*1.64,time*(i?-.18:.16)+release*.81,change*.14+release*.69);
   rail.visible=show>.002;
   if(five&&rail.visible){
    rail.scale.y*=.82;
    rail.position.y-=stageTopOffset(this.world.camera,rail,railBounds,.95);
   }
  }
  const coreShow=five?envelope(t,1.19,1.99,6.76,7.24):envelope(t,2.16,2.96,4.14,4.39);
  const coreRadius=five?.41+compress*.61+rebound*.30:.26+coreShow*.58;
  const coreY=five?1.68+change*1.22+rebound*1.24:1.1+2.54*Math.sin(part(t,2.2,4.13)*Math.PI);
  e.core.visible=coreShow>.001;
  e.core.position.set(.48*Math.sin(time*5)*(1-compress),coreY,z+.28);
  if(!five&&e.big?.root.visible&&t>=3.55&&t<=4.13){
   e.core.position.copy(e.big.root.position);
   e.core.position.z+=.91;e.core.position.y+=.16;
  }
  e.core.rotation.set(time*3.87,time*6.2,time*4.2);
  e.core.scale.set(coreRadius*coreShow*(1+.30*compress),coreRadius*coreShow*(1-.40*compress),coreRadius*coreShow);
  if(five&&e.core.visible)e.core.position.y-=stageTopOffset(this.world.camera,e.core,springCoreBounds,.85);
  const discShow=five?envelope(t,4.66,5.22,6.81,7.52):envelope(t,3.37,3.61,4.13,4.46);
  let top=five?mix(3.82,2.78,compress)+rebound*1.50-release*.61:mix(2.51,1.30,compress)+rebound*1.48;
  const bottom=five?mix(-.38,.19,compress)-rebound+.24*release:.13;
  for(const [i,disc] of e.launchers.entries()){
   const {root}=disc;
   root.visible=discShow>.001;
   const shift=five?release*release*(i?-2.27:1.74):0;
   root.position.set(five?.15+shift:0,i?top:bottom,z+shift*.23);
   root.rotation.set(release*(five?.61:.32)*(i?1:-1),time*(i?1:-1)*.76+release*.35,
    .030*Math.sin(time*43)*compress+release*(i?1:-1)*.28);
   const size=i&&five?.81-.12*edge:1-.14*edge;
   root.scale.setScalar(discShow*(1-release*.30)*size);
   if(i&&five&&root.visible){
    top-=stageTopOffset(this.world.camera,root,upperDiscBounds,.87);
    root.position.y=top;
   }
  }
  for(const [i,coil] of e.cage.entries()){
   const a=i/e.cage.length*TAU+time*.74,r=five?3.50:1.05;
   coil.mesh.visible=discShow>.001&&i<Math.min(e.cage.length,Math.ceil(this.quality.platforms*.75));
   coil.mesh.position.set(Math.cos(a)*r,Math.max(-.15,bottom),z+Math.sin(a)*r);
   coil.mesh.rotation.z=.12*Math.sin(a)*compress+.42*Math.sin(a)*release;
   coil.state.set(Math.max(.05,(top-bottom)*discShow),.19+rebound*.12,
    (compress*.22+rebound*.74)*Math.sin(a*3+time*7),heat);
  }
  const ancient=five?envelope(t,1.15,2.15,6.95,7.57):discShow;
  const tall=five?Math.min(mix(3.36,2.20,compress)+rebound*1.52,Math.max(.7,top-.20)):
   mix(.74,1.76,ease(t,3.47,3.77))-.67*compress+rebound*2.87;
  e.giant.mesh.visible=ancient>.001;
  e.giant.mesh.position.set(0,five?mix(1.04,.30,compress):.22,z);
  e.giant.mesh.rotation.y=-time*1.46+release*3.2;
  e.giant.state.set(tall*ancient,(five?1.22:1.02)*ancient*(1+.13*compress),.34*compress*Math.sin(time*40)+rebound*.28,heat+.22*ancient);
 }
 field(mesh,x,z,r,opacity,time,pressure=0){
  mesh.visible=opacity>.005;mesh.position.set(x,.15,z);mesh.scale.set(r,r*.84,1);
  const u=mesh.material.uniforms;
  u.alpha.value=opacity;u.clock.value=time;u.stress.value=pressure;
 }
 flow(e,t){
  const {c,trails,fields}=e,z=laneZ(c.center),five=c.star===5,major=c.star>=4;
  const now=five?Math.min(t,5.7):t;
  const impact=five?POGO_VERDICT:major?4.13:POGO_STARS[c.star-1].hits.at(-1)[0];
  const phase=part(t,impact,impact+(five?.82:.42));
  const straight=envelope(t,0,.11,impact,impact+.24);
  for(let i=0;i<3;i++){
   const r=trails[i];
   const begin=now-(major?.28:.20);
   r.trace((p,out)=>{
    const clock=mix(begin,now,p),m=pogoMotion(c,Math.max(0,clock),this.replay);
    const angle=p*TAU*2+i*TAU/3-clock*9,spiral=.18+i*.09;
    out.set(m.x+Math.cos(angle)*spiral,m.y+.31+Math.sin(angle)*spiral,m.z+Math.cos(angle+1.45)*spiral*.69);
   },.051+i*.019,straight*(i===0?.89:.56),now,.44);
  }
  const ghostCount=e.echoes.length;
  for(let i=3;i<trails.length;i++){
   const trail=trails[i],index=i-3;
   if(index<ghostCount&&index<this.quality.ghostTrails){
    const enter=five?2.3:c.star===4?.80:.51,exit=five?6.98:c.star===4?3.84:2.78;
    const strength=envelope(t,enter,enter+.24,exit,exit+.16);
    const clock=t<6?now:t;
    trail.trace((p,out)=>{
     const point=ghostMotion(c,Math.max(0,clock-(1-p)*.225),index,e.random[index],this.replay);
     const helix=p*TAU+i;
     out.set(point.x+Math.cos(helix)*.14,point.y+.21+Math.sin(helix)*.15,point.z+Math.cos(helix+1.1)*.15);
    },.039+index%3*.014,strength*(five?.57:.74),clock,.36);
    continue;
   }
   if(index<ghostCount){trail.visible=false;continue;}
   if(major&&i>=trails.length-4){
    const j=i-(trails.length-4),wave=part(t,impact-.41+j*.058,impact+.24+j*.04);
    const active=Math.sin(wave*Math.PI);
    trail.trace((p,out)=>{
     const angle=p*TAU+j*.43+t*3.8,r=(.29+wave*(five?4.71:3.97))*(.92+.08*Math.sin(angle*7));
     out.set(Math.cos(angle)*r,(1-wave)**2*(five?4.61:2.83)+j*.18+.13*Math.sin(angle*3),z+Math.sin(angle)*r*.66);
    },.12+j*.023,active*.70,t,.14);
    continue;
   }
   const branch=index-ghostCount,angle=branch*2.399963;
   const release=envelope(t,five?6:impact-.12,five?6.19:impact+.055,impact+.13,impact+.48);
   const accel=major?envelope(t,five?.28:.20,five?1.53:.76,five?5.89:3.93,five?6.03:4.16):straight;
   const height=(five?4.8:major?2.63:1.48);
   trail.trace((p,out)=>{
    if(major&&branch%3===0){
     const spin=angle+p*TAU*2.3-now*5.7,extend=(five?5.2:2.58)*(release?1+phase:.83);
     const r=(five?1.05:1.21)+p*(.61+release*1.36),h=.17+p*extend+release*1.31;
     out.set(Math.cos(spin)*r,h,z+Math.sin(spin)*r*.71);
    }else{
     const phi=angle+p*TAU*(major?.89:1.42)+now*(i%2?2.4:-2.2);
     const grain=Math.sin(p*134+i*34.02+now*8)*.07;
     const radius=(major?2.97+branch%4*.69:.38+branch*.36)*(1+release*.54);
     const spread=major?0:mix(c.x,c.focus.x,ease(t,impact-.28,impact+.025));
     out.set(spread+Math.cos(phi)*radius+grain,major?.16+p*height+grain:height*.28+Math.sin(phi)*.29+grain,
      z+Math.sin(phi)*radius*(major?.69:.81));
    }
   },major?.051+(branch%2)*.041:.029,accel*.48+release*.94,now,.52);
  }
  for(const [i,field] of fields.entries()){
   const releaseStart=impact+(i%4)*.026;
   const q=part(t,releaseStart,releaseStart+(major?.67:.32));
   const orbit=(i/fields.length)*TAU;
   const stretch=part(t,0,major?1.62:.24);
   const p=c.landings?.[i%c.landings.length]??c.targets[i%c.targets.length];
   const k=envelope(t,.02,.19,major?3.32:.27,major?5.97:.60);
   const xx=major?(q?0:Math.cos(orbit)*(1.4+i%3*1.88)):p.x;
   const zz=major?z+(q?(i-3)*.57:Math.sin(orbit)*(five?3.4:1.66)):laneZ(p.lane);
   this.field(field,xx,zz,q?(.43+q*(major?7.4:1.48)):(.59+stretch*(major?1.86:.58)),
    q?Math.sin(q*Math.PI)*(major?1.43:.75):k*(major?.43:.36),now+i*.16,1-q);
  }
  const ground=e.shock;
  const sign=part(t,impact-.072,impact+(major?.66:.29));
  ground.visible=sign>0&&sign<1;
  ground.position.set(major?0:c.focus.x,.174,major?z:laneZ(c.focus.lane));
  ground.scale.set(major?9.06:2.32,major?6.52:1.91,1);
  ground.material.uniforms.wave.value=sign*1.21;
  ground.material.uniforms.strength.value=Math.sin(sign*Math.PI)**.56*(major?1.44:.96);
  ground.material.uniforms.clock.value=t;
 }
 plants(e,b,t){
  const units=new Map(b.units.map(u=>[u.id,u])),c=e.c;
  const time=Math.min(t,5.7),ripple=c.joltAt===undefined?0:envelope(t,c.joltAt-.008,c.joltAt+.025,c.joltAt+.056,c.joltAt+.23);
  for(const [i,mark] of c.rite.targets.entries()){
   const source=this.world.actors.entries.get(mark.id)?.sprite;
   const locked=units.get(mark.id)?.finaleLock?.rite===c.id;
   let copy=e.targets.get(mark.id);
   if(!copy&&locked&&source?.visible){
    const root=new T.Group();e.root.add(root);
    const body=this.attachBody(root,source,false);
    const seal=this.machines.field(e.root,i%2?BLUE:VIOLET);
    const coil=new AirRibbon(i%2?BLUE:VIOLET,33);
    coil.userData.disposeGeometry=true;coil.userData.disposeMaterial=true;e.root.add(coil);
    copy={root,body,seal,coil};e.targets.set(mark.id,copy);
   }
   if(!copy)continue;
   const {root,body,seal,coil}=copy;
   const phase=i*.97,z=laneZ(mark.lane),hold=envelope(t,2.28,2.65,6.32,POGO_VERDICT);
   const fall=part(t,6.48,POGO_VERDICT),ash=part(t,POGO_VERDICT,7.29),broken=c.executed&&t+1e-8>=POGO_VERDICT;
   const bounce=.23+.24*Math.abs(Math.sin(time*11+phase))+
    .81*envelope(t,3.8,4.30,5.37,5.69)*Math.pow(Math.abs(Math.sin(time*4.82+phase)),1.23);
   const y=hold*(bounce+ripple*.37)*(1-fall);
   root.visible=locked&&hold>.012||broken&&ash<1;
   root.position.set(mark.x+.095*Math.sin(time*9+phase)*hold+ash*Math.cos(phase)*.79,
    .11+y+4*ash*(1-ash)*1.18,z+ash*Math.sin(phase)*.84);
   this.field(seal,mark.x,z,.76+hold*.38,.73*envelope(t,.11,.49,6.80,6.97),time+phase,fall);
   coil.trace((p,out)=>{
    const angle=p*TAU*2.76+phase+time*5.3;
    const radius=(.56+.10*Math.sin(angle+time*4))*(1-.35*fall)+ash*1.35;
    out.set(root.position.x+Math.cos(angle)*radius,.15+y*.58+p*(1.23+y*.41)+ash*1.19,root.position.z+Math.sin(angle)*radius*.74);
   },.044+.028*ripple,(hold+Math.sin(ash*Math.PI)*.69)*.92,time,.54);
   if(root.visible&&locked&&source?.visible){
    this.copyBody(body,source);
    body.sprite.position.copy(source.position);body.sprite.quaternion.copy(source.quaternion);
    body.sprite.scale.copy(source.scale);
    body.sprite.rotateZ(.23*Math.sin(time*10+phase)*hold+ripple*.14*Math.sin(t*30+phase));
    this.hidden.add(source);source.visible=false;
   }
   body.light.value=Math.max(ripple*.58,ease(t,6.69,6.83));
   body.shatterCut.value=broken?.12+.88*ash:0;
   body.sprite.material.opacity=1-ash;
  }
 }
 particles(e,t){
  const {c,random,balls,gears,springs,pebbles,sparks,steam,arcs}=e;
  const major=c.star>=4,five=c.star===5,z=laneZ(c.center),q=this.quality;
  const now=five?Math.min(t,5.7):t,release=five?6:4.13,land=five?POGO_VERDICT:POGO_STARS[c.star-1].hits.at(-1)[0];
  const faint=1-ease(t,five?7.19:land+.16,five?7.8:POGO_STARS[c.star-1].duration+.28);
  const tension=major?(five?ease(t,4.93,5.7):ease(t,3.48,4.0)):0;
  const reversal=five?envelope(t,3.8,4.16,4.67,5.4):0;
  const wake=five?envelope(t,.12,.59,5.88,6.22):envelope(t,0,.19,land,land+.2);
  const high=five?ease(t,1.1,2.34):ease(t,.35,.95);
  for(const batch of [balls,gears,springs,pebbles,sparks,steam,arcs])batch.count=0;
  const ballCount=major?Math.min(balls.limit,q.balls,five?Infinity:this.world.reduced?34:52):0;
  for(let i=0;i<ballCount;i++){
   const [r,a,h,s,d,k]=random[i];
   const theta=a*TAU+now*(i%2?-1.07:1.26),radius=(.74+r*(major?6.9:1.63))*(1-.67*tension);
   const p=now*(major?1.55+now*.42:2.78)+s*2.31,bounce=p-Math.floor(p);
   const ballistic=4*bounce*(1-bounce);
   const blast=major?part(t,release+k*.24,release+.83+k*.39):0;
   const wide=radius+blast*(4.2+r*7.0),spin=theta+a*blast*2.7;
   const long=(major?(i%6===0?.17:.053):.050)+s*(major?.16:.052);
   const alpha=major?(five?ease(t,1.40+h*.48,2.18+h*.52):ease(t,.43+h*.51,1.31+h*.46)):
    envelope(t,land-.08,land+.085,land+.16,land+.44);
   if(!alpha)continue;
   const stageHeight=(.20+d*.66+ballistic*(.74+high*2.56*h)+reversal*(1.12+h*2.09))*(1-.49*tension);
   const y=stageHeight+blast*(1.15+h*8.32-blast*5.49);
   const baseX=major?0:c.focus.x,baseZ=major?z:laneZ(c.focus.lane);
   const v=long*alpha*faint*(1-blast*.69);
   balls.put(baseX+Math.cos(spin)*wide,y,baseZ+Math.sin(spin)*wide*(five?.70:.45),
    v*(1+.29*tension),v*(1-.54*tension*(1-blast)),v*(1+.18*tension),i%7===0?GOLD:i%6===0?0x6e72af:STEEL,
    now*8+i,now*7+k,now*10+d);
  }
  for(let i=0;i<Math.min(gears.limit,q.gears);i++){
   const [r,a,h,s,k,d]=random[(i+103)%random.length];
   const burst=part(t,release+a*.24,release+.62+k*.51),fade=major?(burst>0?Math.sin(burst*Math.PI)**.52:high*.58):wake*.30;
   const angle=a*TAU+now*1.56+r*burst*4,radius=(1.16+(major?5.84:1.26)*r)*(1-.51*tension)+burst*5.1;
   const scale=(.033+s*.134)*fade*faint;
   gears.put((major?0:c.focus.x)+Math.cos(angle)*radius,.17+(h*2.62+burst*4.38)*(1-.31*tension)-burst*burst*3.71,
    z+Math.sin(angle)*radius*.69,scale,scale,scale,i%4?0xb18a6b:0x91a6d1,now*7+i+burst*13,h*3+burst*6,now*7+burst*4);
  }
  for(let i=0;i<Math.min(springs.limit,q.springs);i++){
   const [r,a,h,d,s,k]=random[(i+180)%random.length];
   const impact=major?release:land;
   const flight=part(t,impact+r*.25,impact+(major?.99:.36)+h*.24);
   const visual=five?Math.sin(flight*Math.PI)**.67:major?Math.sin(flight*Math.PI)*.65: Math.sin(flight*Math.PI)*.50;
   const stageFade=major&&i%3===0?envelope(t,1.28,2.65,5.69,5.99)*.41:0;
   const theta=a*TAU+now*(i%2?1.58:-1.62)+flight*3;
   const distance=(.39+d*(major?3.65:1.23))*(1-.43*tension)+flight*(1.30+h*(major?7.1:2.1));
   const scale=(.028+s*.083)*(stageFade+visual)*faint;
   springs.put((major?0:c.focus.x)+Math.cos(theta)*distance,.22+.84*h+4*flight*(1-flight)*h*(major?4.20:1.0),
    z+Math.sin(theta)*distance*.67,scale,scale*(.60+Math.abs(elastic(flight,19,1))*3.7),scale,
    i%4===0?0xedb379:0xb6bad3,now*10+k+flight*6,now*9+r,now*12+s+flight*17);
  }
  if(major)for(let i=0;i<Math.min(arcs.limit,this.world.reduced?13:36);i++){
   const ring=i%9,lag=i/36*.23;
   const p=part(t,release+lag,release+.66+lag);
   const size=.35*Math.sin(p*Math.PI);
   const phase=ring/9*TAU+i*.72+now*.86;
   const radius=1.69+4.2*p;
   arcs.put(Math.cos(phase)*radius,.94+ring*.28+p*4.02-p*p*3.27,z+Math.sin(phase)*radius*.68,
    size,size,size,i%2?BLUE:PINK,p*8,phase+p*TAU,now+phase*2.9);
  }
  const hits=POGO_STARS[c.star-1].hits??[[2.53],[3.14],[4.11],[6.00],[POGO_VERDICT]];
  const fragments=Math.min(sparks.limit,q.sparks);
  for(let i=0;i<fragments;i++){
   const [r,a,h,s,k,d]=random[(i+26)%random.length],angle=a*TAU;
   const point=c.landings?.[i%c.landings.length]??c.targets[(i*7+2)%c.targets.length];
   const index=i%hits.length,hit=hits[index][0];
   const origin=i%7===0&&major?c.focus:point;
   const shock=major&&i%4!==0&&t>=release;
   const at=shock?(i%3===0?land:release)+h*.21:hit+s*.052;
   const phase=part(t,at,at+(major?.50:.25)+k*.42);
   const fly=phase>0&&phase<1;
   if(fly){
    const range=(.45+r*(major?6.55:2.07))*phase,mid=Math.sin(phase*Math.PI);
    const x=origin.x+Math.cos(angle+phase)*range,zz=laneZ(origin.lane)+Math.sin(angle+phase)*range*.74;
    const y=.17+mid*(.52+h*(major?4.16:1.05))+Math.max(0,phase-.55)*h*.55;
    const size=(.023+Math.pow(d,1.5)*(major?.116:.087))*(1-.70*phase);
    if(i%4===1&&pebbles.count<pebbles.limit){
     pebbles.put(x,y,zz,size*1.18,size*.72,size*.91,i%8?0x918777:0x9ca69b,phase*11+a,phase*8+d,angle);
    }
    sparks.put(x,y,zz,size*(i%3===0?4.9:1.37),size*(i%3===0?.69:1.49),1,
     PALETTE[i%PALETTE.length],(1-phase)**.73*(.60+.35*h),angle+phase*10,s+phase*11,angle+phase*7);
   }else if(major&&i<fragments*.47){
    const drift=(.8+r*6.3)*(1-.54*tension),spiral=angle+now*(i%2?-1.49:1.65),size=.014+d*.052;
    const y=.15+((s+now*.27)%1)*(1.56+high*h*3.32)+reversal*(.55+h*1.72);
    sparks.put(Math.cos(spiral)*drift,y,z+Math.sin(spiral)*drift*.74,size*(i%3===0?3.1:1),size,1,
     PALETTE[i%PALETTE.length],wake*(.22+.66*k),spiral,now*8+i,h+now*4);
   }
  }
  for(let i=0;i<Math.min(steam.limit,q.steam);i++){
   const [r,a,h,s,k,d]=random[(i+196)%random.length];
   const angle=a*TAU,burst=part(t,(major?release:land)+k*.15,(major?release+.71:land+.31)+s*.39);
   const pulse=Math.sin(burst*Math.PI);
   const center=major||!c.landings?c.focus:c.landings[i%c.landings.length];
   const distance=major?(1.44+6.09*r)*(1-.69*tension)+burst*5.62:r*.51+burst*1.16;
   const cy=major?.31+((now*.39+s)%1)*(.49+h*2.07+reversal*2.08)+pulse*(.67+h*2.22):
    .22+burst*(.35+h*.68);
   const size=(major?.60+h*1.21:.33+h*.57)*(1+burst*1.04);
   const opacity=major?(wake*(.23+.19*tension)+pulse*.60):pulse*.81;
   steam.put(center.x+Math.cos(angle)*distance,cy,laneZ(center.lane)+Math.sin(angle)*distance*.69,
    size*(1+s*.38),size*(.38+h*.29),1,i%3===0?0xa4a5d0:WHITE,opacity*faint,-.583,0,jitter(now+i)*.26);
  }
  for(const batch of [balls,gears,springs,pebbles,sparks,steam,arcs])batch.flush(now);
 }
 events(events,time){
  const cap=this.world.reduced?34:72;
  for(const event of events){
   if(event.type==='pogoDisarmed'){
    const spring=this.machines.spring(this.world.scene);
    this.loose.push({spring,event});
   }
   if(!['pogoImpact','pogoVerdict','almanacPogoLand'].includes(event.type))continue;
   const main=event.type==='pogoVerdict'||event.final;
   const locations=[event,...(event.targets??[])];
   for(const [i,p] of locations.entries()){
    if(this.bursts.length>=cap)break;
    const mesh=this.machines.field(this.world.scene,i%2?BLUE:i===0?GOLD:VIOLET);
    this.bursts.push({mesh,x:p.x,z:laneZ(p.lane),at:event.at,main:main&&i===0,star:event.star??1});
   }
  }
  this.bursts=this.bursts.filter(({mesh,x,z,at,main,star})=>{
   const life=main&&star>=4?.71:.42,rate=part(time,at,at+life);
   if(rate>=1){this.machines.disposeNode(mesh);return false;}
   const r=.23+Math.sqrt(rate)*(main?(star>=4?5.9:1.85):1.01);
   this.field(mesh,x,z,r,(1-rate)**1.4*(main?1.34:.91),time,1-rate);
   return true;
  });
  this.loose=this.loose.filter(({spring,event})=>{
   const a=part(time,event.at,event.at+.54);
   if(a>=1){this.machines.disposeNode(spring.root);return false;}
   const p=a*a;
   spring.root.position.set(mix(event.x,event.toX,p),.32+4*a*(1-a)*1.12,mix(laneZ(event.lane),laneZ(event.toLane),p));
   spring.root.rotation.set(a*8,0,-a*TAU*2);
   spring.root.scale.setScalar(1-ease(a,.76,1));
   this.machines.setSpring(spring,1+elastic(a,25,2)*.42,.47*elastic(a,17,2),.49);
   return true;
  });
 }
}
