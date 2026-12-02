import * as T from './three.js';
import {laneZ,seededRandom} from './config.js';
import {DIGGER,DIGGER_STARS,DIGGER_STILL_AT,DIGGER_VERDICT} from './digger-skill.js';
import {diggerClip,diggerPose} from './digger-pose.js';
import {DIGGER_MOTION,DIGGER_QUALITY,MineParticles,buildGroundMask} from './digger-materials.js';
import {MineModels,TAU,addMask,ease,lerp,norm,peak,v} from './digger-machinery.js';
import {MineStage} from './digger-mine.js';

const base=.11,earth=0xba6f39;
const rockClock=age=>age<=DIGGER_STILL_AT?age:age<6?DIGGER_STILL_AT:age-(6-DIGGER_STILL_AT);
const VFX_IMPACT_FADE=.64;
const MOTION_BUDGET=.06;
const MARK_COLORS=[0xffc363,0xc27740,0xbd8c52,0xffe1ac];

function pick(models,parent,pale=false){
 const g=new T.Group();parent.add(g);
 models.piece(g,'cylinder',pale?'copper':'brown',0,.30,0,.032,.72,.032);
 models.piece(g,'cylinder',pale?'warm':'iron',0,.56,0,.039,.13,.039);
 for(const side of [-1,1]){
  models.piece(g,'box',pale?'warm':'iron',side*.13,.64,0,.29,.080,.089).rotation.z=-side*.20;
  const thorn=models.piece(g,'cone',pale?'orange':'iron',side*.285,.603,0,.051,.185,.051);
  thorn.rotation.z=side*-Math.PI*.68;
 }
 models.piece(g,'cylinder','gunmetal',0,.034,0,.046,.104,.046);
 return g;
}

function goldSilhouette(map){
 return new T.ShaderMaterial({
  uniforms:{atlas:{value:map},age:{value:0},alpha:{value:1}},transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,
  vertexShader:`varying vec2 vUv;varying vec2 local;void main(){
    vUv=uv;local=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`uniform sampler2D atlas;uniform float age,alpha;varying vec2 vUv,local;
   void main(){
    vec4 s=texture2D(atlas,vUv);
    if(s.a<.08)discard;
    float edges=pow(.5+.5*sin(local.x*35.+local.y*38.+sin(local.y*18.)*2.),16.);
    float fissure=exp(-abs(sin(local.y*19.-local.x*16.+sin(local.x*26.)*.42))*17.);
    if(fissure*(.34+.66*age)>.28)discard;
    float facet=.33+.63*dot(s.rgb,vec3(.29,.56,.15));
    vec3 gold=vec3(1.,.50,.14)*facet+vec3(.86,.65,.33)*edges*.59;
    gl_FragColor=vec4(gold,s.a*alpha);
    #include <colorspace_fragment>
   }`
 });
}

export class DiggerVFX{
 constructor(world){
  this.world=world;
  this.models=new MineModels(world);this.mask=buildGroundMask(world);this.particles=new MineParticles(world);
  this.entries=new Map();this.actors=new Map();this.transients=[];this.gold=[];this.jolts=new Map();this.joltRestore=[];
  this.rng=seededRandom(847);this.particleDelay=0;
 }
 get q(){return DIGGER_QUALITY[this.world.reduced?0:this.world.quality==='full'?2:1];}
 get glowing(){return this.entries.size>0;}
 director(b){
  const shots=b.units.map(u=>u.diggerCast).filter(c=>c?.star===5);
  const c=shots.sort((a,c)=>c.start-a.start||c.id-a.id)[0];
  if(!c)return null;
  const age=b.time-c.start,open=peak(age,.24,1.02,7.02,7.91);
  const sink=peak(age,5.26,6.76,6.92,7.65);
  return {c,age,open,sink,front:lerp(-7.6,7.8,ease(age,6.00,6.81)),
   zoom:this.world.reduced?.10*open:.18*open+.07*sink,
   dim:(this.world.reduced?.18:.32)*open,hold:age>=DIGGER_STILL_AT&&age<6};
 }
 readGround(state){
  if(!state){this.mask.reset();return;}
  const {c,open,sink,front}=state;
  this.mask.enable(open>.01);
  this.mask.volume.value.set(0,laneZ(4),1,.52*open);
  this.mask.motion.value.set(front,c.direction,.96*sink,this.world.mirrored?-1:1);
 }
 capture(event){
  if(event.type!=='diggerVerdict')return;
  for(const mark of event.targets){
   const actor=this.world.actors.entries.get(mark.id),source=actor?.sprite;
   if(!source?.material.map)continue;
   const mesh=new T.Mesh(source.geometry.clone(),goldSilhouette(source.material.map));
   mesh.scale.copy(source.scale);mesh.position.set(mark.x,.08,laneZ(mark.lane));
   mesh.position.add(source.position);
   mesh.quaternion.copy(source.quaternion);
   mesh.renderOrder=10;this.world.scene.add(mesh);this.world.bloom.mark(mesh);
   this.gold.push({mesh,x:mesh.position.x,y:mesh.position.y,z:mesh.position.z,start:event.at,id:mark.id});
  }
 }
 create(c){
  const group=new T.Group();this.world.scene.add(group);
  const entry={cast:c,group,at:c.start,beams:[],burrow:[],crystals:[],ghosts:[]};
  if(c.star>=4)entry.mine=new MineStage(this.world,this.models,c,this.q);
  if(c.star===2)for(let i=0;i<2;i++){
   const primary=c.targets[0],d=i%2?1:-1;
   const endX=primary.x+d*.52,z=laneZ(c.lane);
   const curve=new T.CatmullRomCurve3([v(c.x,base,z),v(lerp(c.x,endX,.33),base,z+d*.48),
    v(lerp(c.x,endX,.71),base,z+d*.23),v(endX,base,z+d*.055)]);
   const head=addMask(this.models,group,0,earth,0,base,0,1,1);
   const slits=Array.from({length:8},()=>addMask(this.models,group,0,earth,0,base,0,1,1));
   const shaft=addMask(this.models,group,1,0xd49046,endX,base,z,.59,.44);
   entry.burrow.push({curve,head,slits,shaft,d});
  }
  if(c.star===3||c.star===5){
   for(let i=0;i<3;i++){
    const ray=addMask(this.models,group,3,i===1?0xffcb6a:0xffe0a0,0,base,0,1,1);
    ray.rotation.set(-Math.PI/2,0,0);entry.beams.push(ray);
   }
   if(c.star===5)entry.scan=addMask(this.models,group,2,0xffd589,0,base,laneZ(4),7,5.6);
  }
  if(c.star===3){
   const hits=DIGGER_STARS[2].hits;
   for(const [i,[at]] of hits.entries()){
    const target=c.targets[i%c.targets.length];
    const d=i%2?1:-1,z=laneZ(target.lane);
    const x=target.x+(i%4-1.5)*.18;
    const path=new T.CatmullRomCurve3([v(c.x,base,laneZ(c.lane)),v(lerp(c.x,x,.38),base,z+d*.47),v(x,base,z)]);
    const root=new T.Group();group.add(root);
    const ore=this.models.piece(root,'ore',i%4===0?'azurite':'glass',0,.31,0,.22,.46,.23);
    this.models.piece(root,'ore','gold',-.19,.16,-.14,.15,.24,.15).rotation.z=.66;
    this.models.piece(root,'ore','copper',.19,.17,.09,.15,.23,.15).rotation.z=-.59;
    const scar=addMask(this.models,group,1,0xd99246,x,base,z,.36,.31);
    entry.crystals.push({root,ore,path,scar,at,i});
   }
  }
  this.entries.set(c.id,entry);
  return entry;
 }
 actor(id){
  if(this.actors.has(id))return this.actors.get(id);
  const root=new T.Group();this.world.scene.add(root);
  const original=pick(this.models,root),energy=pick(this.models,root,true);
  const beacon=this.models.piece(root,'orb','white',0,0,0,.10,.078,.082);
  const lens=addMask(this.models,root,3,0xffbd53,0,0,0,1,1);lens.rotation.set(0,0,0);
  const grip=Array.from({length:2},(_,i)=>{
   const arm=new T.Group();root.add(arm);
   const sleeve=this.models.piece(arm,'cylinder','sleeve',0,0,0,.068,.18,.069);
   const elbow=this.models.piece(arm,'orb','sleeve',0,0,0,.076,.076,.071);
   const forearm=this.models.piece(arm,'cylinder','fingers',0,0,0,.047,.18,.051);
   const hand=this.models.piece(arm,'orb','fingers',0,0,0,.065,.068,.064);
   return {arm,sleeve,elbow,forearm,hand,i};
  });
  const rig={root,original,energy,beacon,lens,grip,trailAt:-10};
  this.actors.set(id,rig);return rig;
 }
 setter(node,t,alpha,heat=0){
  const {uniforms:u}=node.material;
  u.clock.value=t;u.alpha.value=alpha;u.heat.value=heat;node.visible=alpha>.002;
 }
 spray(key,p,at,count,params={}){
  this.particles.emit(key,p,at-this.particleDelay,Math.max(1,Math.round(this.q.particles*count)),this.rng,params);
 }
 mark(p,t,{mode=2,life=.53,w=1,h=.82,opacity=.87,heat=.5,angle=0,tilt=-Math.PI/2,color=0xf4a353,flow=0}={}){
  if(this.transients.length>=165)return;
  const node=addMask(this.models,this.world.scene,mode,color,p.x,p.y,p.z,w,h);
  node.rotation.set(tilt,0,angle);
  this.transients.push({node,t,life,w,h,opacity,heat,flow});
 }
 hit(p,time,d,star,strong=true){
  const size=star>=4?1.35:star===3?.91:1;
  this.mark(p,time,{w:size*(strong?1.14:.69),h:size*.68,flow:d*.31,opacity:strong?.93:.62});
  this.spray('earth',p,time,strong?23:8,{force:1.45,scatter:1.18,direction:d,size});
  this.spray('mineral',p,time,strong?24:8,{force:1.44,lift:1.18,direction:d,life:1.02,size:size*.93});
  this.spray('spark',p,time,strong?19:7,{force:1.52,lift:1.22,direction:d,life:.61,size:size*.85});
  this.spray('coal',p,time,strong?15:5,{force:.94,scatter:1.61,lift:1.1,size:size*.76});
  this.spray('dust',p,time,strong?14:4,{lift:.54,force:.73,direction:d,size:size*1.63,life:.94});
  if(star<=2)this.spray('leaf',p,time,strong?9:5,{force:.91,lift:1.14,direction:d,life:.78,size:.89});
 }
 event(e,now){
  if((!e.type.startsWith('digger')&&e.type!=='almanacTunnelLaunch')||now-e.at>.65)return;
  const {type,star,x,lane,direction:d=1,at}=e,effects=this.world.effects,p=v(x,base,laneZ(lane));
  if(type==='diggerStart')effects.mineTone(star>=4?'launch':'lift');
  else if(type==='diggerStrike'){
   const primary=e.targets[0];
   this.hit(primary?v(primary.x,base,laneZ(primary.lane)):p,at,d,star);
   for(const mark of e.targets.slice(1))this.hit(v(mark.x,base,laneZ(mark.lane)),at,d,star,false);
   if(star===1||star===2){
    const slashX=star===1?x+d*.66:primary?.x??x;
    for(const side of star===2?[-1,1]:[1]){
     this.mark(v(slashX+side*.16,.37,laneZ(lane)+side*.082),at,{mode:5,w:1.56,h:.96,flow:d*.37,angle:(d<0?Math.PI:0)+side*(e.index%2?.61:-.61),
      tilt:-.93,color:e.index%2?0xffaf51:0xffdc87});
    }
   }
   effects.mineTone(star===4?'hammer':star===3?'ore':'strike');
   effects.shake=Math.max(effects.shake,star===4?.086:star===3?.028:.04);
  }else if(type==='diggerEmerge'||type==='diggerDisarmed'||type==='almanacTunnelLaunch'){
   this.mark(p,at,{mode:1,w:.67,h:.60,life:.79,color:earth,heat:.42});
   this.hit(p,at,d,2,true);
   if(type==='diggerDisarmed'){
    this.spray('bolt',p.clone().add(v(0,.50,0)),at,9,{force:1.23,lift:1.49,direction:-d,life:.87,size:1.14});
    effects.mineTone('strike');
   }
  }else if(type==='diggerStage'&&star===5){
   if(e.index===2)effects.mineTone('engine');
   if(e.index===3)effects.mineTone('launch');
   if(e.index===5)effects.mineTone('collapse');
  }else if(type==='diggerJolt'){
   for(const unit of e.targets){
    this.jolts.set(unit.id,at);
    const q=v(unit.x,.52,laneZ(unit.lane));
    this.spray('mineral',q,at,6,{direction:d,force:.93,scatter:.58,size:.48,life:.59});
    this.spray('spark',q,at,6,{direction:d,force:1.0,scatter:.85,life:.32,size:.51});
   }
  }else if(type==='diggerVerdict'){
   for(const unit of e.targets){
    const q=v(unit.x,.53,laneZ(unit.lane));
    this.spray('mineral',q,at,36,{force:1.12,scatter:1.36,size:.99,life:1.08,sink:true,lift:1.7,floor:-1.4});
    this.spray('leaf',q,at,15,{force:.80,scatter:.86,size:.84,sink:true,life:.87,floor:-1.12});
    this.spray('earth',q,at,16,{force:.81,scatter:.91,size:1.20,life:1.14,sink:true,lift:1.15,floor:-1.3});
    this.mark(q.setY(base),at,{mode:1,w:1.62,h:1.28,life:1.16,heat:1.4,opacity:1});
   }
   effects.shake=Math.max(effects.shake,this.world.reduced?0:.18);
   effects.mineTone('collapse');
  }
 }
 poseRig(u,actor,b){
  const p=diggerPose(u,b.time);
  if(!actor||!p||!u.diggerCast&&u.knockFlight?.kind!=='almanacTunnel')return;
  const r=this.actor(u.id),c=u.diggerCast,age=c?b.time-c.start:0;
  r.root.visible=actor.root.visible&&actor.sprite.visible;
  r.root.position.copy(actor.root.position);
  r.root.position.x+=actor.sprite.position.x;
  r.root.position.z+=actor.sprite.position.z;
  r.root.position.y+=actor.sprite.position.y+.23;
  r.root.rotation.y=0;
  const glow=c?.star>=3?peak(age,.06,.18,c.star===5?7.71:2.12,c.star===5?7.97:2.88):.36;
  const blink=c?.star===5&&age>7.42?Math.cos((age-7.42)*TAU*4.1)>.2?1:.27:1;
  const bright=(.38+glow*.70)*blink;
  r.beacon.visible=!!c&&p.depth<.60;
  r.beacon.position.set(u.direction*.25,.77,.075);
  r.beacon.scale.set(.091*bright,.075*bright,.083*bright);
  const tool=u.diggerPickLost?r.energy:r.original,other=u.diggerPickLost?r.original:r.energy;
  other.visible=false;
  tool.visible=Boolean(p?.axe)&&p.depth<.62;
  tool.position.set(u.direction*.13,.29,.14);
  tool.rotation.set(.10,.25,(p.pick??0)*u.direction);
  for(const {arm,sleeve,elbow,forearm,hand,i} of r.grip){
   arm.visible=tool.visible;
   if(!arm.visible)continue;
   const direction=u.direction,shoulder=v(direction*(i?.04:-.07),.53-i*.036,.15+i*.045);
   const wrist=v(0,.19+i*.135,0).applyQuaternion(tool.quaternion).add(tool.position);
   wrist.z+=i*.029;
   const joint=shoulder.clone().lerp(wrist,.54).add(v(-direction*.085,-.095,.04+i*.052));
   const move=(mesh,from,to)=>{
    const delta=to.clone().sub(from);
    mesh.position.copy(from).lerp(to,.5);mesh.scale.y=delta.length();
    mesh.quaternion.setFromUnitVectors(v(0,1,0),delta.normalize());
   };
   move(sleeve,shoulder,joint);move(forearm,joint,wrist);
   elbow.position.copy(joint);hand.position.copy(wrist);
  }
  r.lens.position.set(u.direction*.39,.71,.14);
  r.lens.rotation.set(Math.PI*.07,u.direction>0?0:Math.PI,-.23);
  r.lens.scale.set(.48+glow*.82,.137+glow*.20,1);
  this.setter(r.lens,age,(r.beacon.visible?1:0)*.61*bright,glow);
  if(u.knockFlight?.kind==='almanacTunnel'&&b.time-r.trailAt>.078){
   r.trailAt=b.time;
   const q=v(u.x,base,laneZ(u.lane));
   this.mark(q,b.time,{mode:0,life:.60,w:.50,h:.29,flow:u.direction*.19,opacity:.73,color:earth});
   this.spray('earth',q,b.time,9,{force:.78,direction:-u.direction,life:.55,size:.74});
  }
  return r;
 }
 ghost(entry,r,i,age,actor,u){
  let ghost=entry.ghosts[i];
  if(!ghost){
   const root=new T.Group();entry.group.add(root);
   const mesh=new T.Mesh(actor.sprite.geometry.clone(),new T.MeshBasicMaterial({
    map:actor.sprite.material.map,transparent:true,depthWrite:false,alphaTest:.03,color:0xe6b06c,side:T.DoubleSide
   }));
   root.add(mesh);
   ghost={root,mesh,axe:pick(this.models,root,true)};
   entry.ghosts[i]=ghost;
  }
  const alpha=peak(age,.75+i*.05,.96+i*.035,1.33+i*.06,1.68+i*.065);
  const swing=ease(age,.88+i*.06,1.10+i*.04);
  const height=.80*alpha;
  const at=r.curve.getPoint(1),toward=-r.d;
  ghost.root.position.set(at.x,.08-(1-alpha)*.83,laneZ(entry.cast.lane)+r.d*.11);
  ghost.root.visible=alpha>.01;
  const pose=ghost.mesh;
  pose.quaternion.copy(this.world.camera.quaternion);
  pose.rotateZ(toward*(1-2*swing)*.17*(this.world.mirrored?-1:1));
  pose.scale.set(Math.abs(actor.sprite.scale.x)*-toward,actor.sprite.scale.y,1);
  pose.position.y=-.31+(height-.46)*.21;
  pose.material.opacity=alpha*.79;
  this.world.actors.frame(pose,diggerClip('bare-idle'),(i+2)*75);
  ghost.axe.visible=alpha>.15;
  ghost.axe.position.set(toward*.24,.25,.08);
  ghost.axe.rotation.z=toward*lerp(-1.8,1.45,swing);
  if(u.diggerPickLost)pose.material.color.setHex(0xffc16f);
 }
 choreography(entry,c,u,actor,age,b){
  const motion=c.star===5?rockClock(age):age;
  const d=c.direction,z=laneZ(c.lane);
  if(c.star===2){
   for(const [i,r] of entry.burrow.entries()){
    const pace=ease(age,.25,.90),ageFade=peak(age,.20,.52,.88,1.36);
    const head=r.curve.getPoint(pace);
    r.head.position.set(head.x,base,head.z);
    r.head.scale.set(.76,.37,1);this.setter(r.head,motion,ageFade,1);
    for(const [k,scar] of r.slits.entries()){
     const q=r.curve.getPoint(Math.max(0,pace-(k+1)*.083));
     scar.position.copy(q);scar.position.y+=k*.002;
     scar.scale.set(.54,.33,1);
     this.setter(scar,motion,ageFade*(1-(k+1)/10),.54);
    }
    this.setter(r.shaft,motion,peak(age,.70,.98,1.60,1.90)*.95,.91);
    if(actor?.sprite.material.map)this.ghost(entry,r,i,age,actor,u);
   }
  }
  if(c.star===3||c.star===5){
   for(const [i,beam] of entry.beams.entries()){
    const global=c.star===5,offset=i*(global?.088:.17);
    const amp=global?peak(age,.12+offset,.39+offset,.81+offset,1.15+offset):
     peak(age,.03+offset,.15+offset,.31+offset,.66+offset);
    const theta=d<0?Math.PI:0;
    const angle=theta+(global?(i-1)*.36:i*TAU/3)+Math.sin(age*6)*.44;
    beam.rotation.set(-Math.PI/2,angle,0,'YXZ');
    const reach=(global?3.18:1.81)+amp*(global?1.32:.68);
    beam.position.set(c.x+Math.cos(beam.rotation.y)*reach,base+.030+i*.012,z-Math.sin(beam.rotation.y)*reach);
    beam.scale.set(reach,global?1.73:.77,1);
    this.setter(beam,motion,amp*(global?.92:.75),amp);
   }
   if(entry.scan){
    const s=.10+ease(age,.26,.88)*.98;
    entry.scan.scale.set(7.1*s,5.63*s,1);
    this.setter(entry.scan,motion,peak(age,.28,.48,.90,1.29),1);
   }
  }
  for(const {root,ore,path,scar,at,i} of entry.crystals){
   const slide=ease(age,.63+i*.019,at-.02),grow=ease(age,at-.32,at);
   const blast=ease(age,at,at+.24),show=peak(age,.65+i*.02,.91+i*.026,at+.04,at+.35);
   path.getPoint(slide,root.position);
   root.position.y=.11+grow*.25-blast*.09;
   root.scale.setScalar((.38+grow*.87)*(1-.63*blast));
   root.rotation.y=motion*1.82+i;
   ore.rotation.set(.21*blast,age*2.17,.14+blast*.75);
   root.visible=show>.025;
   scar.position.copy(root.position).y=.11;
   this.setter(scar,motion,show*.67,blast*.73+.23);
  }
  if(entry.mine)entry.mine.run(age,motion,this.q);
  if(b.time-entry.at>MOTION_BUDGET&&!(c.star===5&&age>=DIGGER_STILL_AT&&age<6)){
   this.ambient(entry,age,b.time);entry.at=b.time;
  }
 }
 ambient(entry,age,time){
  const c=entry.cast,d=c.direction,z=laneZ(c.lane),primary=c.targets[0],p=v(c.x,base,z);
  if(c.star===2){
   for(const r of entry.burrow)if(age>.25&&age<1.6){
    const q=r.curve.getPoint(ease(age,.25,.88));
    this.spray('earth',q,time,10,{force:1.22,direction:d,scatter:.75,life:.58,size:.9});
    this.spray('dust',q,time,6,{force:.48,lift:.32,scatter:.68,life:.55,size:1.3});
   }
   return;
  }
  if(c.star===3&&age>.63){
   const q=entry.crystals[Math.min(11,Math.floor((age-.63)/.18))]?.root.position??p;
   this.spray('mineral',q,time,6,{force:.94,lift:1.36,life:.76,size:.76});
   this.spray('coal',q,time,5,{force:.70,direction:d,life:.63,size:.77});
   return;
  }
  if(!entry.mine)return;
  if(age>=(c.star===5?1.0:.58)&&age<(c.star===5?6.6:4.42)){
   for(const tip of entry.mine.tips.slice(0,Math.min(entry.mine.tipCount,this.world.quality==='full'?5:3))){
    this.spray('spark',tip,time,7,{force:1.67,lift:.77,direction:-d,life:.52,size:.78});
    this.spray('mineral',tip,time,5,{force:.91,lift:.88,direction:-d,life:.72,size:.85});
    if(age>2.2)this.spray('coal',tip,time,4,{force:.73,lift:.50,life:.98,size:.81});
   }
  }
  if(c.star===4&&age>=3.78){
   const train=entry.mine.train.root.position.clone().setY(base);
   this.spray('steam',train,time,12,{force:.91,direction:-d,scatter:1.28,life:1.02,size:2});
   if(age>4.37&&primary)this.spray('rail',v(primary.x,.19,laneZ(primary.lane)),time,12,{force:1.47,lift:1.73,life:.97,size:1.19});
  }
  if(c.star!==5)return;
  if(age>2.23&&age<5.7){
   const engine=entry.mine.engine.root.position.clone().setY(.24);
   this.spray('steam',engine,time,16,{force:.67,scatter:1.16,life:1.39,size:1.68});
   this.spray('earth',engine,time,13,{force:1.63,scatter:1.34,lift:1.36,life:.84,size:1.23});
   this.spray('spark',engine,time,12,{force:1.38,scatter:.96,direction:d,life:.78,size:.79});
  }
  if(age>6.03&&age<7.22){
   const front=lerp(-5.52,5.53,ease(age,6.03,6.81))*d;
   const count=this.world.reduced?3:5;
   for(let i=0;i<count;i++){
    const depth=laneZ((i+.43)*8/count),q=v(front+(this.rng()-.5)*1.14,base,depth);
    this.spray('mineral',q,time,12,{force:1.24,lift:1.4,scatter:1.24,direction:d,life:1.09,size:1.10});
    this.spray('lava',q,time,this.q.lava,{force:.62,lift:2.39,scatter:.84,direction:d,life:1.07,size:.88});
    this.spray('rail',q,time,7,{force:1.24,lift:1.67,scatter:1.2,direction:d,life:1.20,size:1.26});
    this.spray('bolt',q,time,5,{force:1.15,lift:1.52,scatter:1.8,direction:d,life:1.13,size:1.01});
    this.spray('steam',q,time,10,{force:.68,lift:1.26,direction:d,life:1.37,size:2.21});
    this.spray('dust',q,time,9,{force:.87,lift:.50,direction:d,life:1.26,size:2.14});
    this.mark(q,time,{mode:1,life:.78,w:2.00,h:1.31,flow:d*.71,heat:1.22,opacity:.67,color:0xe78242});
   }
  }
  if(age>7.25){
   p.y=1.17;
   this.spray('mineral',p,time,8,{force:.39,direction:d,life:.83,size:.65});
   this.spray('earth',p,time,10,{force:.62,direction:d,life:.85,size:.63});
   this.spray('spark',p,time,7,{force:.47,direction:d,life:.62,size:.68});
  }
 }
 update(b,events,director=this.director(b)){
  if(b.phase==='finished'){this.clear();return;}
  this.readGround(director);
  const previous=this.lastTime??b.time;
  if(director&&b.time>previous){
   const start=director.c.start;
   const hold=Math.min(b.time,start+6)-Math.max(previous,start+DIGGER_STILL_AT);
   this.particleDelay+=Math.max(0,hold)*(1-DIGGER_MOTION.stillFactor);
   if(director.hold&&!this.wasQuiet)this.world.effects.mineTone('hold');
  }
  this.wasQuiet=Boolean(director?.hold);this.lastTime=b.time;
  for(const e of events)this.event(e,b.time);
  const casts=new Set(),rigs=new Set();
  for(const u of b.units){
   if(u.type!==DIGGER||u.hp<=0)continue;
   const actor=this.world.actors.entries.get(u.id);
   if(this.poseRig(u,actor,b))rigs.add(u.id);
   const c=u.diggerCast;
   if(!c)continue;
   casts.add(c.id);
   const entry=this.entries.get(c.id)??this.create(c);
   entry.cast=c;
   this.choreography(entry,c,u,actor,b.time-c.start,b);
  }
  for(const [id,rig] of this.actors)if(!rigs.has(id)){
   rig.root.removeFromParent();rig.lens.material.dispose();this.actors.delete(id);
  }
  for(const [id,entry] of this.entries)if(!casts.has(id)){this.removeEntry(entry);this.entries.delete(id);}
  for(const [id,at] of this.jolts){
   const actor=this.world.actors.entries.get(id),age=b.time-at;
   if(!actor||age>.23||actor.data.finaleLock?.mark!=='diggerVerdict'){this.jolts.delete(id);continue;}
   const strength=(1-age/.23)*Math.sin(age*52);
   this.joltRestore.push({node:actor.sprite,x:actor.sprite.position.x,q:actor.sprite.quaternion.clone(),color:actor.sprite.material.color.clone()});
   actor.sprite.position.x+=strength*.088;
   actor.sprite.rotateZ(strength*(this.world.reduced?.06:.13));
   actor.sprite.material.color.lerp(new T.Color(MARK_COLORS[id%4]),(1-age/.23)*.54);
  }
  this.gold=this.gold.filter(s=>{
   const age=b.time-s.start,p=norm(age,0,VFX_IMPACT_FADE),m=s.mesh;
   if(p===1){m.removeFromParent();m.material.dispose();m.geometry.dispose();return false;}
   m.material.uniforms.age.value=p;m.material.uniforms.alpha.value=1-p*p;
   m.position.set(s.x+Math.sin(p*TAU*1.1+s.id)*p*.19,s.y-p*p*1.41,s.z+Math.cos(p*TAU*1.1+s.id)*p*.16);
   m.quaternion.copy(this.world.camera.quaternion);m.rotateZ(.63*p*(s.id%2?-1:1));
   return true;
  });
  this.particles.update(b.time-this.particleDelay);
  this.transients=this.transients.filter(e=>{
   const p=norm(b.time,e.t,e.t+e.life),s=.54+.71*p;
   if(p===1){e.node.removeFromParent();e.node.material.dispose();return false;}
   e.node.scale.set(e.w*s,e.h*s,1);
   e.node.position.x=(e.node.userData.x??=e.node.position.x)+e.flow*p;
   this.setter(e.node,b.time,e.opacity*(1-p)**1.32,e.heat);return true;
  });
 }
 restore(){
  for(const {node,x,q,color} of this.joltRestore){node.position.x=x;node.quaternion.copy(q);node.material.color.copy(color);}
  this.joltRestore.length=0;
 }
 removeEntry(entry){
  entry.mine?.dispose();entry.group.removeFromParent();
  entry.group.traverse(node=>{if(node.userData.disposable)node.material.dispose();});
  for(const {mesh} of entry.ghosts){mesh.geometry.dispose();mesh.material.dispose();}
 }
 clear(){
  this.restore();
  for(const e of this.entries.values())this.removeEntry(e);
  for(const r of this.actors.values()){r.root.removeFromParent();r.lens.material.dispose();}
  for(const {node} of this.transients){node.removeFromParent();node.material.dispose();}
  for(const {mesh} of this.gold){mesh.removeFromParent();mesh.material.dispose();mesh.geometry.dispose();}
  this.entries.clear();this.actors.clear();this.jolts.clear();this.transients=[];this.gold=[];
  this.mask.reset();this.particles.clear();this.lastTime=undefined;this.particleDelay=0;this.wasQuiet=false;
 }
 dispose(){this.clear();this.particles.dispose();this.models.dispose();this.mask.dispose();}
}
