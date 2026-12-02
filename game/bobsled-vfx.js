import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';
import {BOBSLED} from './bobsled-skill.js';
import {SledModels,sledEase} from './bobsled-model.js';
import {SledCourse,sledLerp} from './bobsled-course.js';
import {SledParticles,pressureCone,snowBillows,snowMask} from './bobsled-snow.js';
import {statusOf} from './statuses.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const mix=T.MathUtils.lerp,TAU=Math.PI*2;
const COUNT=[0,0,4,12,54],FLEET=[32,42,54];
const BITS=[0xe94258,0x75d6fd,0xfbf6e7,0xf4b94e,0x75cfac];
const wordTiming=[.52,1.04,1.58,2.16];
const power=t=>t*t*(2.2-1.2*t);
const ageOf=(cast,b)=>Math.max(0,b.time-cast.start);

function raceTime(age){
 if(age<5.5)return age;
 if(age<5.8)return 5.5+(age-5.5)*.17;
 return 5.551+(age-5.8)*1.3557;
}

function skaterPoint(f,i,t,out){
 const c=f.cast,z=laneZ(c.center),d=c.direction;
 if(c.star===3){
  const hit=wordTiming[i],start=i?wordTiming[i-1]-.08:0;
  if(t<start||t>2.62)return 0;
  const exitEnd=Math.min(2.60,hit+.73);
  const until=t<hit?.5*sledEase(t,start,hit):.5+.5*sledEase(t,hit,exitEnd);
  f.course.paths[i].getPoint(until,out);
  if(t>exitEnd){
   out.x-=d*arc(t,exitEnd,2.66)*(.43+i*.12);
   out.y+=arc(t,exitEnd,2.66)*.20;
   out.z+=(i-1.5)*arc(t,exitEnd,2.66)*.35;
  }
  return (.49+.03*i)*sledEase(t,start,start+.13)*(1-sledEase(t,2.34,2.62));
 }
 if(c.star===4){
  const lane=i%3,slot=Math.floor(i/3),path=f.course.paths[lane];
  const depart=2+slot*.079+lane*.05;
  if(t<.8||t>4.45)return 0;
  if(t<depart){
   const t0=power(sledLerp(t,.8,depart));
   const stagger=slot*.19*(1-t0)+.093*Math.sin(t*5.2+slot+lane)*Math.sin(t0*Math.PI);
   path.getPoint(T.MathUtils.clamp(t0+stagger,0,1),out);
  }else if(t<3.31){
   const q=sledLerp(t,depart,2.92+slot*.052),start=path.points.at(-1),side=(lane-1)*RULES.laneGap;
   out.set(mix(start.x,c.impactX+d*(slot-.6)*.6,power(q)),
    mix(start.y,.12,q)+Math.sin(q*Math.PI)*(.31+slot*.31),
    mix(start.z,z+side,q)+Math.sin(q*TAU+lane)*q*(1-q)*1.95);
  }else{
   const orbit=sledEase(t,3.56,3.89),dive=sledLerp(t,3.9,4.20+slot*.025),a=i/12*TAU+(t-3.3)*3.7;
   const launch=f.course.launch.getPoint(sledLerp(t,3.3,3.74),out);
   const join=sledEase(t,3.31,3.52);
   launch.x=mix(c.impactX+d*(slot-.6)*.6,launch.x,join);
   launch.y=mix(.12,launch.y,join);
   launch.z=mix(z+(lane-1)*RULES.laneGap,launch.z+(lane-1)*.63,join);
   const norm=1-dive;
   const ringX=c.impactX-d*1.10+1.53*Math.cos(a),ringZ=z+1.78*Math.sin(a);
   out.set(mix(mix(launch.x,ringX,orbit),c.impactX+d*(slot-1.1)*.58,power(dive)),
    mix(mix(launch.y,3.0+.60*Math.cos(a),orbit),.11,power(dive)),
    mix(mix(launch.z,ringZ,orbit),z+(lane-1)*1.14+slot*.12,power(dive))+norm*.14*Math.sin(a));
  }
  return (.37+slot*.065)*sledEase(t,.8,.95)*(1-sledEase(t,4.20,4.45));
 }
 const span=(i%9)-4,file=Math.floor(i/9),path=f.course.paths[i%5];
 const launch=2.25+file*.068+i%4*.027;
 if(t<1.36+file*.08||t>6.68)return 0;
 const origin=cellX(d<0?RULES.cols-1:0),finish=cellX(d<0?0:RULES.cols-1);
 const phase=t>5.5?raceTime(t):t;
 if(t<launch){
  const q=sledEase(t,1.36+file*.08,launch);
  path.getPoint(.02+q*(.10+file*.085),out);out.x-=d*file*.23;out.z+=span*.19;
 }else if(t<3.8){
  const q=sledLerp(t,launch,3.82+file*.033);
   const entry=.12+file*.085;
  path.getPoint(mix(entry,1,power(q)),out);
  out.y+=.21+file*.15*Math.sin(q*Math.PI);out.z+=span*.13*Math.sin(q*TAU)+file*.052;
 }else if(t<5){
  const q=sledLerp(t,3.8,5),y=Math.sin(q*Math.PI);
  path.getPoint(mix(.12+file*.085,1,power(sledLerp(3.8,launch,3.82+file*.033))),out);
  out.x=mix(out.x,origin-d*file*.13,q)+d*Math.sin(q*TAU)*(.7+file*.13);
  out.y=mix(out.y,.26,q)+y*(.55+file*.26);
  out.z=mix(out.z,span*1.03,q)+y*Math.sin(i+q*4)*.64;
 }else{
  const rise=sledEase(phase,5,5.53),dive=sledLerp(phase,5.57,6.40-file*.005),finishLine=power(dive);
  const shift=file*.31;
  out.x=mix(mix(origin-d*file*.13,origin+d*(2.9-shift),rise),finish+d*(.52-shift*.50),finishLine);
  out.y=mix(.26+rise*(2.43+file*.25+(4-Math.abs(span))*.12),.10,finishLine);
  out.z=span*1.14+(file%2===0?.12:-.13)*rise+Math.sin(i)*.23*Math.sin(dive*Math.PI);
 }
 return (.31+file*.031)*sledEase(t,1.36+file*.08,1.75+file*.06)*(1-sledEase(t,6.44,6.68));
}

function arc(t,a,b){return Math.sin(Math.PI*sledLerp(t,a,b));}

class SledFleet {
 constructor(world,models,cast,course){
  this.world=world;this.cast=cast;this.course=course;
  this.capacity=COUNT[cast.star-1];
  this.group=new T.Group();world.scene.add(this.group);
  this.dummy=new T.Object3D();this.head=V();this.next=V();this.tx=V();this.ty=V();this.tz=V();this.basis=new T.Matrix4();this.partMatrix=new T.Matrix4();
  this.meshes=[
   this.batch(models.shell,0x80cef7,.89,1),this.batch(models.runner,0xafeeff,.88,2),
   this.batch(models.box,0xf44759,.88,2),this.batch(models.ball,0x316d94,.90,4),
   this.batch(models.ball,0xc3e7f0,.93,4),this.batch(models.ball,0xf75c69,.93,4)
  ];
  const strips=(this.capacity)*17*2,storage=new Float32Array(strips*18),uv=new Float32Array(strips*12);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(storage,3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('uv',new T.BufferAttribute(uv,2).setUsage(T.DynamicDrawUsage));
  const mat=new T.ShaderMaterial({
   transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false,
   uniforms:{intensity:{value:cast.star===5?.36:.58}},
   vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`uniform float intensity;varying vec2 vUv;void main(){
    float side=abs(vUv.y)*2.-1.,soft=pow(max(0.,1.-abs(side)),1.65),fade=pow(1.-vUv.x,1.6);
    vec3 c=vUv.y<0.?vec3(1.,.085,.20):vec3(.21,.77,1.);
    gl_FragColor=vec4(mix(c,vec3(.94,.98,1.),soft*.25),soft*fade*intensity);
   }`
  });
  this.trails=new T.Mesh(g,mat);this.trails.frustumCulled=false;this.trails.renderOrder=7;
  this.group.add(this.trails);world.bloom.mark(this.trails);
  this.left=V();this.right=V();this.lastLeft=V();this.lastRight=V();this.tangent=V();this.sample=V();this.edge=V();
 }
 batch(geo,color,alpha,ratio){
  const material=new T.MeshBasicMaterial({color,opacity:alpha,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false});
  const mesh=new T.InstancedMesh(geo,material,this.capacity*ratio);
  mesh.count=0;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;mesh.renderOrder=6;
  this.group.add(mesh);return mesh;
 }
 pose(index,object,x,y,z,sx=1,sy=sx,sz=sx){
  object.position.set(x,y,z);object.scale.set(sx,sy,sz);object.updateMatrix();
  const m=this.meshes[index];m.setMatrixAt(m.count++,this.partMatrix.multiplyMatrices(this.dummy.matrix,object.matrix));
 }
 update(t,quality,members){
  if(this.lastTime===t&&this.lastQuality===quality&&this.lastMembers===members)return;
  this.lastTime=t;this.lastQuality=quality;this.lastMembers=members;
  const n=this.cast.star===5?FLEET[quality]:this.capacity;
  const dummy=this.dummy,object=this.object??=new T.Object3D();
  const direction=this.cast.direction;
  const matrix=this.trails.geometry.attributes.position,uv=this.trails.geometry.attributes.uv,points=quality===2?17:quality===1?12:8;
  let vertices=0;
  for(const m of this.meshes)m.count=0;
  for(let i=0;i<n;i++){
   const size=skaterPoint(this,i,t,this.head);
   if(size<=.007)continue;
   if(!skaterPoint(this,i,t+.017,this.next))this.next.copy(this.head).x+=direction*.14;
   this.tx.subVectors(this.next,this.head);
   if(this.tx.lengthSq()<.000001)this.tx.set(direction,0,0);
   this.tx.normalize();
   const aerial=this.cast.star>=4&&(t<2.3||t>2.7&&t<3.8);
   if(aerial)this.ty.crossVectors(this.tz.set(0,0,direction),this.tx).normalize();
   else this.ty.crossVectors(this.tz.crossVectors(this.tx,this.ty.set(0,1,0)).normalize(),this.tx).normalize();
   if(this.ty.lengthSq()<.1)this.ty.set(0,0,1);
   this.tz.crossVectors(this.tx,this.ty).normalize();
   dummy.quaternion.setFromRotationMatrix(this.basis.makeBasis(this.tx,this.ty,this.tz));
   dummy.rotateX(Math.sin(i*.9+t*9)*(aerial?.36:.10));
   dummy.position.copy(this.head);dummy.scale.setScalar(size);dummy.updateMatrix();
   this.pose(0,object,0,.09,0);
   for(const side of [-1,1]){
    this.pose(1,object,0,0,side*.34);
    this.pose(2,object,.07,.37,side*.39,1.48,.055,.10);
   }
   for(let member=0;member<members;member++){
    const x=.66-member*.44;
    this.pose(3,object,x,.48,0,.16,.17,.16);
    this.pose(4,object,x+.040,.665,0,.14,.14,.136);
    this.pose(5,object,x+.014,.735,0,.152,.095,.147);
   }
   for(const side of [-1,1]){
    const span=(this.cast.star===5?.43:.28)*(quality===0?.83:1);
    for(let j=0;j<=points;j++){
     const frac=j/points,s=t-span*frac;
     if(!skaterPoint(this,i,s,this.sample))break;
     skaterPoint(this,i,s+.013,this.edge);
     this.tangent.subVectors(this.edge,this.sample);
     if(this.tangent.lengthSq()<1e-5)this.tangent.set(direction,0,0);
     this.tangent.normalize();
     this.edge.set(-this.tangent.z,.25,this.tangent.x).normalize();
     const width=(this.cast.star===5?.065+size*.12:.105+size*.16)*(1-frac*.73);
     this.sample.addScaledVector(this.edge,side*size*.57);this.sample.y+=size*.22;
     this.left.copy(this.sample).addScaledVector(this.edge,width);
     this.right.copy(this.sample).addScaledVector(this.edge,-width);
     if(j>0){
      const uvSide=side>0?0:-1;
      for(const [p,u,v] of [[this.lastLeft,(j-1)/points,0],[this.lastRight,(j-1)/points,1],[this.left,frac,0],
       [this.left,frac,0],[this.lastRight,(j-1)/points,1],[this.right,frac,1]]){
       matrix.setXYZ(vertices,p.x,p.y,p.z);uv.setXY(vertices++,u,uvSide===0?v:-v);
      }
     }
     this.lastLeft.copy(this.left);this.lastRight.copy(this.right);
    }
   }
  }
  this.trails.geometry.setDrawRange(0,vertices);matrix.needsUpdate=uv.needsUpdate=vertices>0;
  for(const m of this.meshes)if(m.count)m.instanceMatrix.needsUpdate=true;
 }
 dispose(){
  this.group.removeFromParent();
  for(const m of this.meshes){m.material.dispose();m.dispose();}
  this.trails.geometry.dispose();this.trails.material.dispose();
 }
}

export class BobsledVFX{
 constructor(world){
  this.world=world;this.models=new SledModels(world);this.particles=new SledParticles(world);
  this.rigs=new Map();this.casts=new Map();this.jolts=new Map();this.decals=[];
  this.rng=seededRandom(581);this.plane=new T.PlaneGeometry(2,2);
  this.cloudGeo=new T.SphereGeometry(1,12,8);this.coneGeo=new T.ConeGeometry(1,1,28,5,true);
  this.dummy=new T.Object3D();this.live=new Set();this.particleDelay=0;
 }
 get glowing(){return this.casts.size>0;}
 get quality(){return this.world.reduced?0:this.world.quality==='full'?2:1;}
 get gain(){return [ .26,.56,1 ][this.quality];}
 collider(id){const rig=this.rigs.get(id);return rig?.root.visible?rig.collider:null;}
 cast(c){
  const state={cast:c,at:c.start-1,trailAt:c.start-.05};
  if(c.star>=3){
   state.course=new SledCourse(this.world,this.models,c);
   state.fleet=new SledFleet(this.world,this.models,c,state.course);
  }
  if(c.star===5){
   state.halo=new T.Mesh(this.plane,snowMask(0xdff8ff,3));
   state.halo.position.set(c.x+c.direction*2.56,2.35,laneZ(c.center)-1.28);
   state.halo.scale.set(1.95,1.12,1);state.halo.renderOrder=3;
   this.world.scene.add(state.halo);
   state.cloud=new T.InstancedMesh(this.cloudGeo,snowBillows(),156);
   state.cloud.instanceMatrix.setUsage(T.DynamicDrawUsage);state.cloud.frustumCulled=false;state.cloud.count=0;state.cloud.renderOrder=4;
   state.cone=new T.Mesh(this.coneGeo,pressureCone());state.cone.renderOrder=7;state.cone.visible=false;
   this.world.scene.add(state.cloud,state.cone);
   this.world.bloom.mark(state.cone);
   state.trophy=this.models.trophy();state.trophy.visible=false;this.world.scene.add(state.trophy);
   state.sky=new T.Group();this.world.scene.add(state.sky);
   state.skyMat=new T.MeshBasicMaterial({color:0x7dcbef,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide});
   for(let i=0;i<7;i++){
    const r=new T.Group();state.sky.add(r);
    this.models.mesh(r,this.models.shell,state.skyMat,0,0,0);
    for(let j=0;j<4;j++)this.models.mesh(r,this.models.ball,state.skyMat,.64-j*.43,.59,.0,.15,.22,.14);
    r.position.set((i-3)*1.14,1.44+Math.sin(i/6*Math.PI)*.83,laneZ(0)-.19+(i%2)*.72);
    r.rotation.y=c.direction===1?-.09:Math.PI+.09;r.scale.setScalar((i%3===0?.67:1.08));
    r.traverse(node=>{node.renderOrder=2;});
   }
  }
  this.casts.set(c.id,state);return state;
 }
 mask(p,at,{color=0xbfeaff,mode=0,x=1,z=x,life=.55,opacity=.66,flow=0,rotation=0,elevate=0,growth=.6,vertical=false}={}){
  if(this.decals.length>140)return;
  const mesh=new T.Mesh(this.plane,snowMask(color,mode));
  mesh.position.copy(p);mesh.position.y+=elevate;mesh.renderOrder=mode===2?7:3;
  mesh.rotation.set(vertical?0:-Math.PI/2,rotation,0,'YXZ');
  this.world.scene.add(mesh);this.decals.push({mesh,at,x,z,life,opacity,flow,rotation,growth});
 }
 spray(key,p,at,count,options={}){
  this.particles.spray(key,p,at-this.particleDelay,this.rng,{...options,count:Math.max(1,Math.round(this.gain*count))});
 }
 wake(p,at,d,strong=false){
  this.spray('powder',p,at,strong?14:6,{direction:-d,power:1.05,life:.51,size:strong?1.12:.82});
  this.spray('snow',p,at,6,{direction:-d,spread:.67,life:.78,size:.52});
  if(strong)this.spray('ice',p,at,5,{direction:-d,life:.52,size:.54});
  if(p.y<.42)this.mask(p,at,{x:.68,z:.27,life:.58,opacity:strong?.46:.25,growth:.68,flow:-d*.20});
 }
 hit(p,at,d,star,index,primary){
  const width=primary?1.42:1.02,heavy=star>=4;
  this.mask(p,at,{color:0xe6faff,mode:2,x:width,z:.61*width,life:.47,flow:d*.32,growth:1.16,opacity:.82});
  this.mask(p,at,{color:0xeffbff,x:width*1.28,z:.52*width,life:.62,flow:d*.50,growth:.98,opacity:.68});
  this.spray('ice',p,at,primary?29:9,{direction:d,power:heavy?1.35:1.05,spread:.93,lift:1.42,life:.92,size:.83});
  this.spray('powder',p,at,primary?24:8,{direction:d,power:1.2,spread:1.04,life:.68,size:1.34});
  this.spray('spark',p,at,primary?14:4,{direction:-d,power:1.7,spread:.83,lift:.85,life:.39,size:.54});
  if(heavy){
   this.spray('debris',p,at,primary?14:4,{direction:d,power:1.18,spread:1,lift:1.65,life:1.1,size:.94});
   this.spray('ribbon',p,at,primary?21:5,{direction:d,spread:1.16,life:1.08,size:.72,colors:BITS});
   if(primary&&index===2)this.spray('medal',p,at,12,{direction:d,power:.60,spread:1.35,lift:1.65,life:.95,size:.78});
  }
  if(star===2&&index===0&&primary)for(const side of [-1,1]){
   const q=p.clone();q.z+=side*.48;
   this.mask(q,at,{mode:1,x:1.73,z:1.28,rotation:d*side*Math.PI*.42,flow:d*.86,life:.82,growth:.92,opacity:.98});
  }
  if(star===3&&index===4&&primary)for(const side of [-1,1]){
   this.mask(p,at,{x:2.64,z:.23,rotation:side*Math.PI*.5,life:.66,opacity:1,growth:1.05});
   this.mask(p,at,{x:2.64,z:.23,life:.66,opacity:1,growth:1.05});
  }
 }
 event(e,time){
  const {type,at,direction:d,x,lane,star,index}=e;
  if(!type.startsWith('sled'))return;
  if(time-at>.65)return;
  const effects=this.world.effects,p=V(x,.11,laneZ(lane));
  if(type==='sledImpact'){
   this.hit(p,at,d,star,index,true);
   for(const mark of e.targets)if(Math.abs(x-mark.x)>.19||mark.lane!==lane)
    this.hit(V(mark.x,.13,laneZ(mark.lane)),at,d,star,index,false);
   effects.shake=Math.max(effects.shake,(star===4?.084:.033)*(this.quality===2?1:.42));
   effects.sledAudio('hit',star===4);
  }else if(type==='sledJolt'){
   for(const mark of e.targets){
    this.jolts.set(mark.id,at);
    const center=V(mark.x,.46,laneZ(mark.lane));
    this.spray('ice',center,at,6,{direction:d,power:.74,spread:.63,life:.58,size:.64});
    if(index%3===0)this.spray('spark',center,at,5,{direction:d,power:1.18,life:.45,size:.56});
   }
  }else if(type==='sledVerdict'){
   for(const mark of e.targets){
    const center=V(mark.x,.52,laneZ(mark.lane));
    this.spray('ice',center,at,33,{direction:d,power:1.65,spread:1.42,lift:2.25,size:.89,life:1.23});
    this.spray('leaf',center,at,12,{direction:d,power:1.95,spread:1.05,lift:2.25,size:.86,life:1.03});
    this.spray('powder',center,at,19,{direction:d,power:1.23,spread:1.25,lift:1.35,size:1.03,life:.88});
    center.y=.11;this.mask(center,at,{mode:2,x:2.00,z:.98,growth:1.22,opacity:.92,life:.65,flow:d*.81});
   }
   const finish=cellX(d<0?0:RULES.cols-1);
   for(let row=0;row<RULES.lanes;row++){
    const q=V(finish,1.35,laneZ(row));
    this.spray('ribbon',q,at,27,{direction:d,power:.95,spread:1.5,life:1.26,size:1.17,colors:BITS});
    this.spray('spark',q,at,12,{direction:-d,power:1.6,spread:1.1,life:.72,size:.91});
   }
   effects.shake=Math.max(effects.shake,this.quality===2?.17:.075);
   effects.sledAudio('avalanche',true);
  }else if(type==='sledStart')effects.sledAudio('start',star>=4);
  else if(type==='sledStage'){
   if(star===5){
    if(index===2)effects.sledAudio('sonic',true);
    if(index===3)effects.sledAudio('avalanche',false);
    if(index===5)effects.sledAudio('sonic',true);
    if(index===6)effects.sledAudio('win');
   }
   if(star===4&&index>=2){
    effects.sledAudio('sonic');
    p.y=index===3?1.82:1.01;
    this.mask(p,at,{mode:2,x:1.44,z:1.07,rotation:d*Math.PI/2,flow:d*2.4,opacity:.74,life:.82,growth:.95,vertical:true});
   }
  }else if(type==='sledCrewLost'||type==='sledDisband'){
   this.spray('debris',p,at,5,{direction:-d,life:.53,lift:.93,size:.79});
   this.wake(p,at,d,true);
  }
 }
 driftFrozen(b){
  for(const [id,at] of this.jolts){
   const age=b.time-at,e=this.world.actors.entries.get(id);
   if(age>.24||!e||e.data.finaleLock?.mark!=='sledVerdict'){this.jolts.delete(id);continue;}
   const pulse=(1-age/.24)*Math.sin(age*54);
   e.sprite.rotateZ(pulse*(this.quality===0?.07:.17));
   e.sprite.position.x+=pulse*.06;e.sprite.material.color.lerp(new T.Color(0xa6ddff),.47*(1-age/.24));
  }
 }
 avalanche(state,age){
  const {cast:c,cloud,cone,trophy,halo}=state,d=c.direction,from=cellX(d<0?6:0),to=cellX(d<0?0:6);
  const refraction=sledEase(age,1.21,1.81)*(1-sledEase(age,2.81,3.64));
  halo.visible=refraction>.02;
  halo.quaternion.copy(this.world.camera.quaternion);
  halo.material.uniforms.alpha.value=refraction*.41;halo.material.uniforms.clock.value=age;
  const entry=sledEase(age,3.8,4.78),settle=1-sledEase(age,6.62,7.49);
  const pause=age>=5.5&&age<=5.8,flow=raceTime(age);
  const advance=.32*sledEase(flow,3.8,5.53)+.68*power(sledLerp(flow,5.58,6.42));
  const face=mix(from-d*1.40,to+d*.40,advance);
  const obj=this.dummy,width=entry*(.38+.62*sledEase(age,4.13,5.31));
  const cols=this.quality===2?13:this.quality===1?10:8,tiers=this.quality===0?3:4,bands=this.quality===2?3:2;
  let count=0;
  for(let k=0;k<bands;k++)for(let j=0;j<tiers;j++)for(let i=0;i<cols;i++){
   const z=(i/(cols-1)-.5)*10.9,seed=i*1.876+j*3.155+k*1.41,r=flow*(2.13+j*.31)+seed;
   const sx=(.72+.29*k+.13*j+.18*Math.sin(seed))*width;
   const sy=(.53+.12*j+.24*Math.cos(seed*.71))*width;
   const wave=d*(1.1*Math.cos(z*.32)*entry+(j+1)*.27*Math.sin(r));
   obj.position.set(face+wave-d*(k*.90+j*.18),.21+settle*(j*.45+k*.17+.32*Math.cos(r)),z+Math.sin(r*.83)*.28);
   obj.rotation.set(r*.45,r*.18,d*r);
   obj.scale.set(sx*(1.50+.29*Math.sin(r)),sy*(1+.32*Math.sin(r*.79))*settle,(.75+.1*k)*width);
   obj.updateMatrix();cloud.setMatrixAt(count++,obj.matrix);
  }
  cloud.count=entry*settle>.015?count:0;cloud.instanceMatrix.needsUpdate=cloud.count>0;
  const reveal=sledEase(age,6.08,6.36)*(1-sledEase(age,6.54,6.94));
  cloud.material.uniforms.fade.value=.71*entry*settle*(1-.60*reveal);
  cloud.material.uniforms.time.value=flow;
  const ahead=sledEase(age,2.27,2.57)*(1-sledEase(age,3.58,3.89));
  const finish=sledEase(age,5.80,6.01)*(1-sledEase(age,6.42,6.65));
  const amp=Math.max(ahead,finish);
  cone.visible=amp>.01;
  cone.position.set(finish>ahead?face+d*1.64:mix(c.x,to,.23+.25*sledLerp(age,2.3,3.8)),finish>ahead?.92:1.91,0);
  cone.rotation.z=-d*Math.PI/2;
  cone.scale.set(.91+finish*1.61,3.15+finish*2.38,1.04+finish*2.01);
  cone.material.uniforms.alpha.value=amp*.65;cone.material.uniforms.clock.value=flow;
  const prize=sledEase(age,6.83,7.08)*(1-sledEase(age,7.31,7.49));
  trophy.visible=prize>.02;
  trophy.position.set(c.x,.90+prize*.60,laneZ(c.lane));
  trophy.rotation.y=age*3.24;trophy.scale.setScalar(prize*(.75+.27*Math.sin(age*12)));
  const silhouette=sledEase(age,6.1,6.31)*(1-sledEase(age,6.48,6.73));
  state.skyMat.opacity=.45*silhouette;
  state.sky.visible=silhouette>.02;
  state.sky.position.x=d*(age-6.4)*2.3;
  return {face,entry,settle,pause};
 }
 emitAtmosphere(state,age,b,u){
  const {cast:c}=state,t=b.time;
  if(t-state.trailAt<(this.quality===2?.054:this.quality===1?.078:.123)||t===state.at)return;
  state.trailAt=t;
  const root=this.rigs.get(u.id).root;
  const p=V(root.position.x-c.direction*.81,.115+Math.max(0,root.position.y-.08),root.position.z);
  if(age<c.end-c.start-.18)this.wake(p,t,c.direction,c.star>=3);
  if(c.star===4){
   if(age>.78&&age<4.39){
    const layer=state.course.paths;
    for(const [j,path] of layer.entries()){
     const q=path.getPoint(((age*.59+j*.29)%1));
     this.spray('ice',q,t,6,{direction:c.direction,fall:true,power:.51,spread:.67,life:.96,size:.80});
     if(age>2.60)this.spray('debris',q,t,4,{direction:c.direction,fall:true,power:.64,spread:1.1,life:1.12,size:.69});
    }
   }
   return;
  }
  if(c.star!==5)return;
  if(age>=5.5&&age<5.8&&!state.holdSound){
   state.holdSound=true;this.world.effects.sledAudio('hold');
  }
  const {face,entry,settle,pause}=state.snow;
  const origin=cellX(c.direction<0?RULES.cols-1:0);
  for(let i=0;i<3;i++){
   const p=V(mix(origin,0,this.rng()),2.1+this.rng()*2.65,laneZ((this.rng()*.94+.03)*8));
   this.spray('snow',p,t,8,{direction:c.direction,power:pause?.02:.54,spread:.85,life:1.65,size:.64,fall:true});
  }
  if(age>=2.3&&age<3.74&&Math.floor(age*5)>Math.floor((age-.08)*5)){
   const mark=V(mix(origin,0,(age-2.3)/1.44),1.55,0);
   this.mask(mark,t,{mode:2,x:2.1,z:1.42,rotation:c.direction*Math.PI/2,flow:c.direction*2,opacity:.86,life:.74,growth:1.08,vertical:true});
  }
  if(age>3.82&&age<5.12){
   for(const {root} of state.course.fans){
    const exhaust=root.position.clone();
    this.spray('powder',exhaust,t,15,{direction:c.direction,power:.68,spread:1.35,lift:1.4,life:1.31,size:1.42});
   }
   if(this.quality>0&&Math.floor(age*7)!==Math.floor((age-.075)*7)){
    const part=state.course.gates[(Math.floor(age*19)%state.course.gates.length)];
    this.spray('streak',part.root.position,t,8,{direction:c.direction,power:.55,spread:.83,lift:1.2,life:.25,size:.5,colors:[0x75befa,0xbdf8ff,0xe8ffff]});
   }
  }
  if(entry*settle>.18&&!pause){
   for(let i=0;i<5;i++){
    const z=(i-2)*2.07+.44*(this.rng()-.5),q=V(face-c.direction*(.23+this.rng()*.53),.21+this.rng()*1.31,z);
    this.spray('ice',q,t,10,{direction:c.direction,power:.93,spread:.66,lift:1.42,life:1.08,size:1.09});
    this.spray('powder',q,t,13,{direction:c.direction,power:1.35,spread:1.20,life:.73,size:1.47});
    this.spray('debris',q,t,3,{direction:c.direction,power:.96,spread:.64,lift:1.14,life:1.19,size:1.11});
    if(age>5.81&&age<6.62){
     q.y=.10;
     this.mask(q,t,{mode:1,x:1.82,z:1.34,life:.61,growth:1.05,opacity:.83,flow:c.direction*1.6,rotation:c.direction*Math.PI*.37});
    }
   }
  }
  if(age>=6.47&&age<=6.73){
   for(let i=0;i<4;i++){
    const air=V(c.direction*(this.rng()*2-1),2+this.rng()*1.19,laneZ(.1+this.rng()));
    this.spray('streak',air,t,12,{direction:c.direction,power:2.14,spread:1.3,life:.71,size:1.06,colors:[0x72bcff,0xc5ebff,0x54caff]});
   }
  }
  if(age>6.64){
   const p=V(c.x,.26+this.rng()*1.8,laneZ(c.lane)+(this.rng()-.5)*2.4);
   this.spray('ribbon',p,t,12,{direction:c.direction,spread:1.09,power:.36,life:.72,size:.71,colors:BITS});
   this.spray('medal',p,t,5,{direction:c.direction,power:.51,spread:.50,life:.78,size:1.02});
  }
 }
 update(b,events){
  const active=this.live;active.clear();
  const previous=this.lastTime??b.time;
  const hold=b.units.find(u=>u.sledCast?.star===5)?.sledCast;
  if(hold&&previous<b.time){
   const overlap=Math.min(b.time,hold.start+5.8)-Math.max(previous,hold.start+5.5);
   this.particleDelay+=Math.max(0,overlap)*.83;
  }
  this.lastTime=b.time;
  if(b.phase==='finished'){
   this.particles.clear();
   for(const {mesh} of this.decals){mesh.removeFromParent();mesh.material.dispose();}
   this.decals=[];
  }else for(const e of events)this.event(e,b.time);
  for(const u of b.units){
   if(u.type!==BOBSLED||u.hp<=0)continue;
   const actor=this.world.actors.entries.get(u.id);
   if(!actor)continue;
   let r=this.rigs.get(u.id);
   if(!r){r=this.models.racer();this.world.scene.add(r.root);this.rigs.set(u.id,r);}
   r.root.visible=actor.root.visible&&!u.jackRetreat&&!u.vineSwallow;
   actor.sprite.visible=false;
   const stop=statusOf(u,'timeStop',b.time);
   const time=stop?Math.max(stop.started,r.poseTime??0):b.time;
   if(!stop)r.poseTime=b.time;
   const pose=this.models.pose(r,u,time,actor.root.position);
   const rally=pose.y+pose.cheer*.18;
   actor.bars.position.set(pose.x,actor.height+.18+rally,pose.z);
   actor.level.position.set(pose.x,actor.height+.36+rally,pose.z);
   actor.shadow.position.x=pose.x;actor.shadow.position.z=pose.z;
   r.root.updateMatrixWorld();
   if(!u.sledCast||b.phase==='finished'){
    if(b.phase!=='finished'&&u.sledOnIce&&u.mode==='walk'&&!u.sledDisbanded&&b.time>(r.trailAt??0)){
     r.trailAt=b.time+.16;this.wake(V(u.x-u.direction*.57,.112,laneZ(u.lane)),b.time,u.direction);
    }
    continue;
   }
   const c=u.sledCast,age=ageOf(c,b),state=this.casts.get(c.id)??this.cast(c);
   state.cast=c;active.add(c.id);
   state.course?.update(age,this.quality,c.star===5?raceTime(age):age);state.fleet?.update(age,this.quality,u.sledMembers??4);
   if(c.star===5)state.snow=this.avalanche(state,age);
   this.emitAtmosphere(state,age,b,u);state.at=b.time;
  }
  for(const [id,r] of this.rigs)if(!b.units.some(u=>u.id===id&&u.hp>0)){r.root.removeFromParent();this.rigs.delete(id);}
  for(const [id,state] of this.casts)if(!active.has(id)){this.removeCast(state);this.casts.delete(id);}
  this.driftFrozen(b);
  this.particles.update(b.time-this.particleDelay);
  this.decals=this.decals.filter(s=>{
   const t=(b.time-s.at)/s.life;
   if(t>=1){s.mesh.removeFromParent();s.mesh.material.dispose();return false;}
   const size=.58+s.growth*Math.max(0,t)**.68;
   s.mesh.scale.set(s.x*size,s.z*size,1);
   s.mesh.material.uniforms.alpha.value=s.opacity*(1-t)**1.27;
   s.mesh.material.uniforms.clock.value=b.time;
   const origin=s.mesh.userData.origin??=s.mesh.position.x;
   s.mesh.position.x=origin+s.flow*t;
   return true;
  });
 }
 quiet(b){return b.units.some(u=>u.sledCast?.star===5&&ageOf(u.sledCast,b)>=5.5&&ageOf(u.sledCast,b)<5.8);}
 removeCast(state){
  state.course?.dispose();state.fleet?.dispose();
  if(state.halo){state.halo.removeFromParent();state.halo.material.dispose();}
  if(state.cloud){state.cloud.removeFromParent();state.cloud.material.dispose();state.cloud.dispose();}
  if(state.cone){state.cone.removeFromParent();state.cone.material.dispose();}
  if(state.trophy){state.trophy.removeFromParent();state.trophy.userData.handle.dispose();}
  if(state.sky){state.sky.removeFromParent();state.skyMat.dispose();}
 }
 clear(){
  for(const r of this.rigs.values())r.root.removeFromParent();
  for(const state of this.casts.values())this.removeCast(state);
  for(const {mesh} of this.decals){mesh.removeFromParent();mesh.material.dispose();}
  this.particles.clear();this.lastTime=undefined;this.particleDelay=0;this.rigs.clear();this.casts.clear();this.jolts.clear();this.decals=[];
 }
 dispose(){this.clear();this.models.dispose();this.particles.dispose();this.plane.dispose();this.cloudGeo.dispose();this.coneGeo.dispose();}
}
