import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {BUCKET,BUCKET_STARS,bucketProgress as p} from './bucket-skill.js';
import {smooth} from './melee-visuals.js';
import {MechanicalKingdom} from './bucket-kingdom-vfx.js';
import {AMBER,BLUE,FIRE,ICE,STEEL,METAL_QUALITY,METAL_MOTION,LiquidTube,MetalParticles,batch,field,mesh,metal,metalCracks,
  ring3D,setField,setPose,showBatch,steelBucket,steelEnvironment} from './bucket-metal.js';
import {StageBursts,TAU,captureStageFragments,column,luminous,releaseStage,updateStageFragments} from './stage-effects.js';
import {makeGlow} from './visuals.js';

const mix=T.MathUtils.lerp;
const crest=(t,a,b,c)=>smooth(t,a,b)*(1-smooth(t,b,c));

export function bucketPose(u,time){
  const cast=u.meleeCast;
  if(!cast)return null;
  const age=time-cast.started,s=BUCKET_STARS[cast.star-1];
  if(cast.star===1){
    const back=crest(age,.015,.26,.38),attack=crest(age,.29,s.impact,.71);
    const reach=Math.max(.05,Math.abs((cast.headbuttX??cast.x)-cast.x)-.52);
    return {action:'idle',frame:.16,pivot:.06,fullRoll:true,facingRoll:true,roll:-.27*back+.54*attack,
      shift:reach*attack-.09*back,lift:-.047*back,squat:.13*back+.07*attack};
  }
  if(cast.star===2){
    const charge=crest(age,.03,.56,s.launch+.25),recoil=crest(age,s.launch,s.launch+.20,s.duration);
    return {action:'attack',frame:.21+.43*charge+.26*recoil,roll:-.29*charge+.26*recoil,lift:.13*charge};
  }
  if(cast.star===3){
    const active=smooth(age,.06,.39)*(1-smooth(age,2.69,s.duration));
    const punch=s.hits.reduce((peak,i)=>Math.max(peak,crest(age,i-.19,i,i+.27)),0);
    return {action:'attack',frame:.17+.60*punch,coat:active*.93,flow:age,roll:.35*punch,lift:-.11*punch,shift:.24*punch};
  }
  if(cast.star===4){
    const forge=crest(age,.02,.57,.93),hammer=crest(age,2.70,s.hammer,3.69);
    const heat=smooth(age,.34,1.05)*(1-smooth(age,3.54,s.duration));
    return {action:'attack',frame:.16+.55*Math.max(forge,hammer),coat:-heat*.89,flow:age,
      roll:.45*forge+.51*hammer,lift:-.21*(forge+hammer),squat:.34*hammer+.25*forge,shift:.16*hammer};
  }
  const lift=smooth(age,.08,s.levitate)*(1-smooth(age,s.recall,s.catchAt));
  const brace=crest(age,s.awaken-.28,s.awaken+.31,s.converge),clap=crest(age,s.hold,s.collision,s.recall);
  const catchWeight=crest(age,s.catchAt-.06,s.catchAt+.065,s.duration);
  return {action:'attack',frame:.12+.26*lift+.46*Math.max(brace,clap)+.41*catchWeight,coat:lift*.86,
    flow:Math.min(age,age>=s.collision?age:s.hold),lift:lift*1.34-.17*catchWeight,roll:-.17*lift+.30*clap-.35*catchWeight,
    shift:clap*.14,squat:catchWeight*.28};
}

function makeFist(env,root){
  const group=new T.Group();root.add(group);
  const palm=metal(env,0x8bb2d4,.16),accent=metal(env,STEEL,.14);
  mesh(group,new T.SphereGeometry(.50,18,11).scale(1.14,.72,.86),palm);
  for(let i=0;i<4;i++)mesh(group,new T.SphereGeometry(.172,12,8).scale(1.13,.83,1.05),accent,.39,.12,(i-1.5)*.208);
  mesh(group,new T.SphereGeometry(.224,12,8),palm,.29,-.16,.35);
  mesh(group,new T.CylinderGeometry(.27,.45,.42,14).rotateZ(Math.PI/2),accent,-.36,0,0);
  return group;
}

function makeDragon(world,env,root){
  const scales=metal(env,0xa7402c,.21,1),joints=metal(env,0x593e44,.39,1),plates=metal(env,0xe6562c,.29,1);
  const seam=metalCracks(scales,true);
  const group=new T.Group();root.add(group);
  const spine=batch(root,new T.IcosahedronGeometry(1,1).scale(1.25,.69,.67),scales,METAL_QUALITY.full.dragon);
  const fins=batch(root,new T.ConeGeometry(.21,.71,5),plates,METAL_QUALITY.full.dragon);
  const jaw=new T.Group();jaw.position.set(.18,-.14,0);group.add(jaw);
  mesh(group,new T.IcosahedronGeometry(.59,1).scale(1.31,.57,.68),scales);
  mesh(group,new T.DodecahedronGeometry(.44,0).scale(1.25,.41,.53),plates,.43,-.06,0);
  mesh(jaw,new T.BoxGeometry(.81,.15,.48),joints,.32,-.04,0);
  for(const sign of [-1,1]){
    const horn=mesh(group,new T.ConeGeometry(.13,.61,7),plates,-.34,.37,.28*sign);horn.rotation.z=.62;
    const eye=mesh(group,new T.SphereGeometry(.074,12,8),luminous(ICE,.98),.33,.12,.34*sign);world.bloom.mark(eye);
    for(let i=0;i<3;i++)mesh(jaw,new T.ConeGeometry(.052,.14,5),plates,.27+i*.16,.08,.17*sign);
  }
  const steam=makeGlow(world.glow,0xffdec6,.76,.43);steam.position.set(.80,-.12,0);group.add(steam);
  return {group,spine,fins,jaw,seam,pose:new T.Object3D()};
}

function makeHammer(env,root){
  const hammer=new T.Group();root.add(hammer);
  const metalBody=metal(env,0x995543,.22,1),seam=metalCracks(metalBody,true),bands=metal(env,0xe3a162,.27,1);
  const box=(w,h,d,x=0,y=0,z=0,mat=metalBody)=>mesh(hammer,new T.BoxGeometry(w,h,d),mat,x,y,z);
  box(2.40,.69,.98);box(.31,.83,1.09,-1.13,0,0,bands);box(.31,.83,1.09,1.13,0,0,bands);
  box(1.56,.11,1.10,0,.25,0,bands);box(1.56,.11,1.10,0,-.25,0,bands);
  mesh(hammer,new T.CylinderGeometry(.17,.13,2.32,10),metalBody,0,1.20,0);
  for(const x of [-.81,.81])for(const z of [-.51,.51])mesh(hammer,new T.IcosahedronGeometry(.19,0),bands,x,0,z);
  return {hammer,seam};
}

export class BucketVFX{
  constructor(world){
    this.world=world;this.env=steelEnvironment();this.entries=new Map();this.shards=[];this.drop=[];
    this.bursts=new StageBursts(world);this.head=new T.Vector3();this.contact=new T.Vector3();this.headbutts=[];this.screen=null;
  }
  quality(){return METAL_QUALITY[this.world.reduced?'still':this.world.quality]??METAL_QUALITY.full;}
  create(cast){
    const root=new T.Group(),env=this.env,q=this.quality(),helmet=steelBucket(env,root);
    this.world.scene.add(root);
    const entry={root,helmet,id:cast.id,cloud:new MetalParticles(this.world,env,root,METAL_QUALITY.full.particles,cast.id*127+4123)};
    if(cast.star<=3){
      entry.rings=Array.from({length:3},(_,i)=>ring3D(root,i%2?STEEL:BLUE,.72+i*.24));
      for(const ring of entry.rings)this.world.bloom.mark(ring);
      if(cast.star===3){
        entry.arms=Array.from({length:2},()=>new LiquidTube(root,env,{detail:q.tube}));
        entry.fist=makeFist(env,root);
      }
    }
    if(cast.star===4){
      entry.lava=field(root,'molten',true);entry.vortex=field(root,'spiral',true);
      entry.dragons=cast.rows.map(()=>makeDragon(this.world,env,root));
      entry.hammer=makeHammer(env,root);
      entry.waves=Array.from({length:3},(_,i)=>ring3D(root,i%2?FIRE:AMBER,1,.037));
      entry.jets=Array.from({length:7},(_,i)=>{const node=column(i%2?FIRE:AMBER,.28,1.48+i%3*.61);root.add(node);return node;});
      for(const item of [...entry.waves,...entry.jets])this.world.bloom.mark(item);
    }
    if(cast.star===5)entry.kingdom=new MechanicalKingdom(this.world,env,root,cast,q);
    return entry;
  }

  socket(u){
    const headbutt=u.meleeCast?.star===1;
    const actor=this.world.actors.entries.get(u.id),head=this.head.set(-.087,headbutt?1.012:.86,.045);
    if(actor){this.world.scene.worldToLocal(actor.sprite.localToWorld(head));if(!headbutt)head.y+=.18;}
    else head.set(u.x,1.14,laneZ(u.lane));
    return head;
  }

  drawClose(e,u,cast,s,age,q,head){
    const {helmet,rings}=e,d=cast.direction,z=laneZ(cast.lane);
    const hit=cast.star===1?crest(age,s.impact-.12,s.impact,s.duration):0;
    const sweep=cast.star===2?s.hits.reduce((peak,t)=>Math.max(peak,crest(age,t-.024,t+.055,t+.22)),0):0;
    const revolt=cast.star===2?smooth(age,.08,s.launch):0;
    helmet.group.position.copy(head);helmet.group.rotation.set(.06,revolt*(s.turns??0)*TAU*q.flash,-d*.68*hit);
    helmet.group.scale.set(1+.12*hit,1-.23*hit,1+.12*hit);
    helmet.seams.t.value=age;helmet.seams.charge.value=.38+hit*.95+revolt*.43;
    if(cast.star===1)for(const ring of rings){
      ring.position.set(head.x+d*.24,head.y,z);ring.rotation.set(.03,Math.PI/2,.32);
      ring.scale.setScalar(.34+hit*.69);ring.visible=hit>.007;ring.material.opacity=hit*.55*q.flash;
    }
    const ringPower=cast.star===2?crest(age,.06,.64,1.81):hit*.69;
    if(cast.star!==1)rings.forEach((ring,i)=>{
      ring.visible=ringPower>.006;ring.position.set(cast.x+d*sweep*i*.41,.38+i*.31,z);
      ring.rotation.set(Math.PI/2+.21*Math.sin(age*12+i),.24*i,age*METAL_MOTION.rainRings[i]);
      ring.scale.setScalar(.61+ringPower*.48+sweep*.56);ring.material.opacity=ringPower*(.78-i*.11)*q.flash;
    });
    if(cast.star===3){this.drawLiquid(e,cast,s,age,q);return;}
    const density=cast.star===2?Math.ceil(q.particles*.50):Math.ceil(q.particles*.15);
    e.cloud.render(density,(v,pose,i)=>{
      const cue=cast.star===1?s.impact:s.hits[i%s.hits.length],flight=p(age,cue,cue+(s.pierceTime??.34)+.04);
      const active=cast.star===2?ringPower*(1-flight*.78)+sweep*.43:hit;
      if(active<.021)return false;
      const a=v.a+age*METAL_MOTION.rainSpin[i%2],r=(.42+v.r*.62)*(1-flight);
      const reach=cast.star===2?s.reach*RULES.cell*flight:flight*.55;
      pose.position.set((cast.star===1?head.x:cast.x)+d*(reach+Math.cos(a)*r),
        (cast.star===1?head.y-.18:.33)+v.lift*(cast.star===1?.32:.97)+Math.sin(a)*r*.26,z+Math.sin(a)*r*.58);
      pose.rotation.set(a+.2,flight*13+a,a*.5);pose.scale.setScalar(v.size*active*1.06);
      if(cast.star===2)pose.scale.x*=mix(1,3.35,flight);
      return true;
    });
  }

  drawLiquid(e,cast,s,age,q){
    const x=cast.x,z=laneZ(cast.lane),d=cast.direction;
    const extend=smooth(age,.14,.46)*(1-smooth(age,s.merge,2.27)),join=crest(age,s.merge,2.22,2.76);
    const fist=crest(age,2.12,s.hits.at(-1),2.93);
    const motion=s.hits.slice(0,3).reduce((value,t,i)=>value+crest(age,t-.27,t,t+.27)*(i%2?-.94:.94),0);
    for(const [i,arm] of e.arms.entries()){
      const sign=i===0?-1:1;
      arm.update((t,point)=>point.set(x+d*(.25+(2.7+motion*sign*.55)*t*extend+join*t*1.16),
        .71+Math.sin(t*Math.PI)*(extend*.88+join*.43)+Math.sin(age*METAL_MOTION.tendrilFlow+t*8+i)*t*.21*t,
        z+sign*(.19+t*1.19*extend)+motion*t*.66),t=>.15+Math.sin(t*Math.PI*.89)*.21,age,Math.max(extend,join*.71));
    }
    e.fist.visible=fist>.02;e.fist.position.set(x+d*(1.37+fist*1.50),.40+Math.sin(p(age,2.06,2.43)*Math.PI)*1.68,z);
    e.fist.scale.setScalar(.50+fist*1.33);e.fist.rotation.set(.39*age,cast.direction>0?0:Math.PI,-d*(1-fist)*.77);
    e.cloud.render(q.particles*.52,(v,pose)=>{
      const vigor=Math.max(extend,fist);
      if(vigor<.02)return false;
      const a=v.a+age*8,t=(v.lift+age*.83)%1;
      pose.position.set(x+d*(.3+t*3),.23+Math.abs(Math.sin(a))*v.r*.74,z+Math.cos(a)*v.r*(.5+t));
      pose.rotation.set(a,t*8,a);pose.scale.set(v.size*(.6+t)*vigor,v.size*(1+t*.71)*vigor,v.size*vigor);return true;
    });
  }

  drawMolten(e,cast,s,age,q,head){
    const x=cast.stageX,z=laneZ(cast.rows[1]),d=cast.direction;
    const boil=smooth(age,.03,s.forge)*(1-smooth(age,s.hammer,s.duration));
    const open=smooth(age,s.forge-.16,s.forge+.26),twist=smooth(age,s.weave,s.weave+.66);
    const fusion=smooth(age,2.44,2.99),vigor=open*(1-fusion);
    const pulse=crest(age,s.hammer-.001,s.hammer+.07,s.duration);
    e.helmet.group.position.copy(head);e.helmet.seams.t.value=age;e.helmet.seams.charge.value=1.29*boil;
    e.helmet.outer.color.setHex(0x9faeba).lerp(new T.Color(0xff732b),boil*.89);
    e.helmet.outer.roughness=.20+smooth(age,s.hammer,s.duration)*.48;
    setField(e.lava,x,.151,z,6.0,2.55,age,boil*.92+pulse*.24);
    setField(e.vortex,cast.x,.157,laneZ(cast.lane),3.08+twist*1.35,2.14,age,boil*.77);
    const pass=Math.max(0,s.passes.findLastIndex(([at])=>age>=at));
    const [start,end]=s.passes[pass],next=s.passes[pass+1];
    const turn=next?p(age,end,next[0]):0,travel=age>end&&next?1-turn:p(age,start,end);
    const loop=Math.sin(turn*Math.PI);
    const edge=cellX(d>0?0:RULES.cols-1),finish=cellX(d>0?RULES.cols-1:0);
    for(const [i,dragon] of e.dragons.entries()){
      const {group,pose,spine,fins}=dragon,lane=laneZ(cast.rows[i]);
      const flight=mix(edge,finish,travel)+d*(i-1)*METAL_MOTION.dragonSpacing*Math.sin(travel*Math.PI);
      const a=(i*TAU/3+twist*TAU*1.67);
      const hx=mix(flight,x+Math.cos(a)*1.81*(1-fusion),twist),hy=mix(.68+twist*(1.65+i*.41)+loop*.87,3.45,fusion),
        hz=mix(lane,z+Math.sin(a)*1.68*(1-fusion),twist)+(i-1)*loop*.23;
      group.visible=vigor>.025;group.position.set(hx,hy,hz);
      group.rotation.set(twist*.6,(cast.direction>0?0:Math.PI)+loop*Math.PI*.81,.28*Math.sin(age*17+i));group.scale.setScalar(.73+vigor*.62);
      dragon.jaw.rotation.z=-.37-.29*Math.sin(age*METAL_MOTION.dragonBite+i);dragon.seam.charge.value=1.18*boil;dragon.seam.t.value=age;
      const count=group.visible?q.dragon:0;
      for(let j=0;j<count;j++){
        const f=(j+1)/count,helix=age*METAL_MOTION.dragonFlow-f*9+i;
        pose.position.set(hx-d*f*3.66*(1-twist)+twist*Math.sin(helix)*f,hy+Math.sin(helix)*(.31+twist*.57)*f,
          hz+Math.cos(helix)*(.35+twist*.59)*f);
        pose.rotation.set(helix*.81,2.82*f,Math.sin(helix)*.66);pose.scale.setScalar((.44-f*.29)*vigor);
        setPose(spine,j,pose);pose.position.y+=.29*vigor;pose.scale.setScalar((.58-f*.30)*vigor);setPose(fins,j,pose);
      }
      showBatch(spine,count);showBatch(fins,count);
    }
    const {hammer,seam}=e.hammer,fall=p(age,2.93,s.hammer)**1.95;
    const heft=fusion*(1-smooth(age,3.49,s.duration));
    hammer.visible=heft>.01;hammer.position.set(x,mix(3.40,.39,fall),z);
    hammer.scale.setScalar(heft*1.57);hammer.rotation.set(.15*(1-fall),.26+(1-fall)*.73,-.48*(1-fall));
    seam.t.value=age;seam.charge.value=1.9*heft;
    for(const [i,ring] of e.waves.entries()){
      const at=s.hammer+i*.093,reach=p(age,at,s.duration);
      ring.visible=age>=at;ring.rotation.x=Math.PI/2;ring.position.set(x,.17+i*.02,z);
      ring.scale.set(.21+reach*(4.9+i*.33),.24+reach*2.63,1);ring.material.opacity=age>=at?(1-reach)**1.7*.90*q.flash:0;
    }
    e.jets.forEach((jet,i)=>{
      const at=s.hammer+i*.039;jet.position.set(x+(i-3)*.92,.74,z+(i%3-1)*.89);
      jet.material.uniforms.t.value=age;jet.material.uniforms.alpha.value=crest(age,at,at+.07,s.duration)*.88*q.flash;
    });
    e.cloud.render(q.particles*.92,(v,pose,i)=>{
      const t=(v.lift+age*1.14)%1,a=v.a+twist*TAU,vector=pulse*3.35;
      const strength=Math.max(boil,pulse)*(1-smooth(age,3.72,s.duration));
      if(strength<.01)return false;
      const near=cast.rows[i%3];
      const pouring=twist*(1-p(age,s.hammer,s.hammer+.03)),orbit=(.35+v.r*2.23)*(1-fusion*.82);
      pose.position.set(mix(mix(edge,finish,t)+Math.cos(a)*vector,x+Math.cos(a)*orbit,pouring),
        mix(.16+Math.sin(t*Math.PI)*(v.kind===7?1.84:.62+vector),1.2+fusion*2.15+v.lift*.41,pouring),
        mix(laneZ(near)+Math.sin(a)*v.r,z+Math.sin(a)*orbit*.73,pouring));
      pose.rotation.set(a,age*8+i,t*10);pose.scale.setScalar(v.size*(v.kind===7?3.5:1.55)*strength);return true;
    });
  }

  event(e){
    const reduced=this.world.reduced||this.world.quality==='light';
    if(e.type==='shieldBreak'&&e.unitType===BUCKET){
      const root=new T.Group();this.world.scene.add(root);
      this.drop.push({root,bucket:steelBucket(this.env,root),at:e.at,x:e.x,lane:e.lane,direction:e.direction});return;
    }
    if(e.type!=='meleeSkill'||e.kind!==BUCKET)return;
    if(e.cue==='bucketHeadbutt'){this.headbutts.push(e);return;}
    if(e.cue==='bucketVerdict'){
      captureStageFragments(this.world,e,this.shards,this.bursts,{base:0x718fac,light:0xe5faff,color:ICE,reduced,crystal:true,immediateShatter:true});return;
    }
    if(e.cue==='bucketEnthrall'){
      for(const target of e.victims){const actor=this.world.actors.entries.get(target.id);
        if(actor)actor.meleeContact={at:e.at,metal:true,direction:e.direction,pose:e.cue};}
      return;
    }
    if(e.cue==='contact'){
      const actor=this.world.actors.entries.get(e.targetId);
      if(actor)actor.meleeContact={at:e.at,metal:true,direction:e.direction,pose:e.impact};
      if(e.impact==='bucketDragon'||e.impact==='bucketPierce')this.bursts.spawn(e,{color:e.impact==='bucketDragon'?AMBER:ICE,
        count:reduced?2:5,radius:.65,life:.31,rings:false,blades:true});
      return;
    }
    const burst={bucketFist:[ICE,2.65,.53,35],bucketForge:[FIRE,2.65,.47,24],bucketJoin:[ICE,1.31,.42,20],
      bucketHammer:[AMBER,5.14,.71,64],bucketCollision:[ICE,5.86,.65,76]}[e.cue];
    if(!burst)return;
    const [color,radius,life,count]=burst;
    this.bursts.spawn(e,{color,radius,life,count:reduced?Math.ceil(count*.34):count,dirt:e.star===4,blades:true,
      lightning:!reduced&&e.star>=3,rings:e.star<=3,height:e.cue==='bucketJoin'?1.13:.14,jet:e.cue==='bucketHammer'?3.15:0});
  }

  update(b){
    const active=new Set(),q=this.quality();this.screen=null;
    for(const u of b.units){
      const cast=u.meleeCast;
      if(cast?.kind!==BUCKET)continue;
      let e=this.entries.get(u.id);
      if(e?.id!==cast.id){if(e)releaseStage(e.root);e=this.create(cast);this.entries.set(u.id,e);}
      const age=b.time-cast.started,s=BUCKET_STARS[cast.star-1],head=this.socket(u);
      active.add(u.id);
      if(cast.star<=3)this.drawClose(e,u,cast,s,age,q,head);
      if(cast.star===4)this.drawMolten(e,cast,s,age,q,head);
      if(cast.star===5)e.kingdom.update(e,cast,s,age,q,head);
      const cue=cast.star===4?s.hammer:cast.star===5?s.collision+.094:Infinity;
      if(age>=cue&&age<cue+.29){
        const pulse=(1-p(age,cue,cue+.29))*.94;
        if(!this.screen||pulse>this.screen.pulse)this.screen={id:u.id,pulse,gray:0,hold:false,x:cast.stageX,y:1.16,lane:cast.rows?.[1]??cast.stageLane};
      }
    }
    for(const [id,e] of this.entries)if(!active.has(id)){releaseStage(e.root);this.entries.delete(id);}
    for(const e of this.headbutts){
      const bucket=this.entries.get(e.id)?.helmet.group;
      const point=this.contact.set(e.direction*.25,.08,0);
      if(bucket)this.world.scene.worldToLocal(bucket.localToWorld(point));else point.set(e.x,.91,laneZ(e.lane));
      const contactX=T.MathUtils.lerp(point.x,e.x-e.direction*.10,.27);
      this.bursts.spawn({...e,x:contactX},{color:ICE,radius:.92,life:.39,count:Math.round(20*q.flash),height:point.y,rings:false,blades:true});
      this.bursts.spawn({...e,x:contactX},{color:0x9ac965,radius:.69,life:.31,count:Math.round(8*q.flash),height:point.y,rings:false,blades:true});
    }
    this.headbutts.length=0;
    this.drop=this.drop.filter(({root,bucket,at,x,lane,direction})=>{
      const t=p(b.time,at,at+.66);
      if(t>=1){releaseStage(root);return false;}
      bucket.group.position.set(x-direction*t*.76,.30+.81*(1-t)+Math.sin(Math.PI*t)*.32,laneZ(lane)+t*.47);
      bucket.group.rotation.set(.37+t*4,.48+t*3,t*3.44);return true;
    });
    this.shards=updateStageFragments(this.shards,b.time);this.bursts.update(b.time,q.flash<.6);
  }
  quiet(b){
    const s=BUCKET_STARS[4];
    return b.units.some(u=>u.meleeCast?.kind===BUCKET&&u.meleeCast.star===5&&
      b.time-u.meleeCast.started>=s.hold&&b.time-u.meleeCast.started<s.collision);
  }
  get lit(){return this.entries.size||this.drop.length||this.shards.length||this.bursts.live.length;}
  clear(){
    for(const item of [...this.entries.values(),...this.drop,...this.shards])releaseStage(item.root);
    this.entries.clear();this.drop=[];this.shards=[];this.headbutts.length=0;this.bursts.clear();this.screen=null;
  }
  dispose(){this.clear();this.bursts.dispose();this.env.dispose();}
}
