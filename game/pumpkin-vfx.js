import * as T from './three.js';
import {RULES,laneZ,seededRandom} from './config.js';
import {PUMPKIN,PUMPKIN_ARMOR,pumpkinSpec} from './pumpkin-skill.js';
import {pumpkinGeometry,pumpkinGround,pumpkinMaterials} from './pumpkin-materials.js';
import {QUALITY,TAU,GROUND,bounds,center,xyz,clip,ease,grow,pulse,polar} from './pumpkin-layout.js';
import {drawHarvest,drawHalloween} from './pumpkin-worlds.js';

const PARTS={
 body:['body','pumpkin'],redBody:['body','emberRind'],plate:['plate','pumpkinSkin'],
 armor:['shell','goldenArmor'],echo:['shell','spectralArmor'],echoPlate:['plate','spectralArmor'],
 eyes:['eye','bright'],jadeEyes:['eye','flame'],whiteEyes:['eye','platinum'],blackEyes:['eye','shadow'],
 nose:['nose','bright'],darkNose:['nose','shadow'],mouth:['mouth','bright'],jadeMouth:['mouth','flame'],
 whiteMouth:['mouth','platinum'],blackMouth:['mouth','shadow'],
 stem:['tube','vine'],vine:['tube','vine'],gold:['tube','brass'],wick:['tube','wax'],pillar:['block','dark'],
 window:['block','bright'],soulWindow:['block','flame'],trim:['block','brass'],roof:['roof','fresco'],
 tire:['wheel','emberRind'],rim:['wheel','brass'],magicRing:['wheel','violet'],
 shadowBat:['bat','shadow'],spectralBat:['bat','flame'],starBat:['bat','violet'],leaf:['leaf','leaf'],
 chip:['pebble','pumpkinSkin'],seed:['pebble','spark'],ash:['pebble','violet'],glass:['pebble','spectralArmor'],
 fire:['shard','bright'],spirit:['shard','flame'],starlight:['shard','platinum'],spell:['shard','violet'],
 moon:['moon','moon'],halo:['moon','crescent'],mist:['pebble','smoke'],ghost:['ghost','soul']
};
const GLOW=new Set(['eyes','jadeEyes','whiteEyes','nose','whiteMouth','jadeMouth','fire','spirit','starlight','window','soulWindow']);
const MOTES=['chip','seed','spirit','ash','shadowBat','leaf','glass','wick','fire','starlight'];
const UP=xyz(0,1,0);

function sitesAround(c,n,wide){
 const r=seededRandom(c.id*429+7),span=c.star>=4?bounds.right-bounds.left:Math.min(6.2,(pumpkinSpec(c).cols??3)*2.3);
 const mid=c.star>=4?center:c.x,depth=wide?bounds.depth:1.42,lane=wide?0:laneZ(c.lane);
 return Array.from({length:n},(_,i)=>{
  const a=i*TAU/n+.23,scatter=.82+r()*.29;
  return {x:mid+Math.cos(a)*span*.48*scatter,z:lane+Math.sin(a)*depth*scatter,size:.64+r()*.52,
   a,seed:r(),y:.65+r()*2.3};
 });
}

function fieldSize(c){
 const s=pumpkinSpec(c);
 if(c.star===5)return [center,0,(bounds.right-bounds.left)*1.44,bounds.depth*2.8];
 if(c.star===4)return [center,laneZ(c.lane),(bounds.right-bounds.left)*1.35,RULES.laneGap*4.3];
 return [c.x,laneZ(c.lane),RULES.cell*(2*s.cols+1.55),RULES.laneGap*(2*s.rows+1.9)];
}

export class PumpkinVFX{
 constructor(world){
  this.world=world;
  this.root=new T.Group();world.scene.add(this.root);
  this.geos=pumpkinGeometry();this.mats=pumpkinMaterials();
  this.batches=new Map();this.entries=new Map();
  this.particles=[];this.pool=[];this.cracks=[];this.souls=[];
  this.rng=seededRandom(727);
  this.item=new T.Object3D();this.axis=xyz(0,0,0);
 }
 get quality(){return QUALITY[this.world.reduced?'still':this.world.quality]??QUALITY.full;}
 get glowing(){return this.entries.size||this.souls.length||this.cracks.length||this.particles.length||
  [...this.batches.values()].some(m=>m.count&&m.userData.pumpkinArmor);}
 batch(kind){
  if(this.batches.has(kind))return this.batches.get(kind);
  const [geo,mat]=PARTS[kind],mesh=new T.InstancedMesh(this.geos[geo],this.mats[mat],3200);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count=0;mesh.frustumCulled=false;
  if(GLOW.has(kind))this.world.bloom.mark(mesh);
  if(kind==='armor'){mesh.renderOrder=3;mesh.userData.pumpkinArmor=true;}
  this.root.add(mesh);this.batches.set(kind,mesh);
  return mesh;
 }
 write(kind){
  const m=this.batch(kind);
  if(m.count>=m.instanceMatrix.count)return;
  this.item.updateMatrix();m.setMatrixAt(m.count++,this.item.matrix);
 }
 stamp(kind,p,x,y=x,z=x,rx=0,ry=0,rz=0){
  if(Math.min(x,y,z)<.003)return;
  this.item.position.copy(p);
  this.item.rotation.set(rx,ry,rz);
  this.item.scale.set(x,y,z);
  this.write(kind);
 }
 rod(kind,a,b,w,depth=w){
  const axis=this.axis.subVectors(b,a),length=axis.length();
  if(length<.017||w<.005)return;
  this.item.position.copy(a);
  this.item.quaternion.setFromUnitVectors(UP,axis.multiplyScalar(1/length));
  this.item.scale.set(w,length,depth);
  this.write(kind);
 }
 chain(kind,points,size){
  for(let i=1;i<points.length;i++)this.rod(kind,points[i-1],points[i],size);
 }
 lantern(p,r,{style='gold',jaw=.38,roll=0,pump=.65,unfold=0,ghost=false,flat=false}={}){
  if(r<.018)return;
  const body=r*(1+unfold*.15),x=p.x,y=p.y,z=p.z;
  if(!flat)this.stamp(ghost?'ghost':style==='dark'?'redBody':'body',p,body,.73*r,body*.77,0,roll*.17,roll*.09);
  const faceZ=z+(flat?.06:.77*r*(1+unfold*.14));
  const eye=style==='white'?'whiteEyes':style==='jade'?'jadeEyes':style==='dark'?'blackEyes':'eyes';
  const lips=style==='white'?'whiteMouth':style==='jade'?'jadeMouth':style==='dark'?'blackMouth':'mouth';
  for(const side of [-1,1]){
   const pos=xyz(x+side*.34*r,y+.28*r,faceZ-.016);
   const w=r*.22,h=r*(.19+.06*pump);
   if(style!=='dark')this.stamp('blackEyes',xyz(pos.x,pos.y,pos.z-.011),w*1.23,h*1.22,r*.12,-.25,0,side*.21);
   this.stamp(eye,pos,w,h,r*.10,-.25,0,side*.21);
  }
  if(style!=='dark'||flat)this.stamp(style==='dark'?'darkNose':'nose',xyz(x,y+.02*r,faceZ+.018),.093*r,.086*r,.08*r,-.24);
  const m=xyz(x,y-(.22+.08*jaw)*r,faceZ+.018);
  if(style!=='dark')this.stamp('blackMouth',xyz(m.x,m.y,m.z-.012),r*.65,r*(.25+.34*jaw),r*.10,-.29);
  this.stamp(lips,m,r*.61,r*(.063+.43*jaw),r*.10,-.29);
  if(!flat)this.rod('stem',xyz(x,y+.60*r,z),xyz(x+r*.15,y+r*.95,z-r*.07),r*.20);
  if(unfold>0)for(let j=0;j<8;j++){
   const a=j*TAU/8+roll;
   this.stamp('plate',polar(x,y-.07*r,z,r*(.91+unfold*.53),a),r*.60,r*.71,r*.55,unfold*.44,a+1.55,unfold*.32);
  }
 }
 candle(p,r,style='fire',tilt=0){
  if(r<.012)return;
  this.rod('gold',p,xyz(p.x+r*.09,p.y+r*.40,p.z),r*.41);
  const stem=xyz(p.x+r*.09,p.y+r*.37,p.z),top=xyz(p.x+r*(.12+tilt*.3),p.y+r*1.08,p.z);
  this.rod('wick',stem,top,r*.34);
  this.rod(style,top,xyz(top.x+r*(.13+tilt*.44),p.y+r*1.62,top.z+r*.08),r*.23);
 }
 flame(p,h,style='spirit',tilt=.15){
  const tip=xyz(p.x+h*tilt,p.y+h,p.z+.12*h);
  this.rod(style,p,tip,h*.29);
  this.rod('starlight',p,xyz(p.x+h*tilt*.68,p.y+h*.73,p.z+.07*h),h*.12);
 }
 makeEntry(c){
  const root=new T.Group();this.root.add(root);
  const terrain=new T.Mesh(this.geos.ground,pumpkinGround(c.star>=3?0xa660d4:0xffa34f));
  const [x,z,w,d]=fieldSize(c);
  terrain.position.set(x,GROUND,z);terrain.rotation.x=-Math.PI/2;terrain.scale.set(w,d,1);
  root.add(terrain);
  const s=pumpkinSpec(c),sites=sitesAround(c,s.lanterns??s.plates??8,c.star===5);
  const vines=[];
  if(c.star>=3){
   const tips=c.star===5?[...sites.filter((_,i)=>i%3===1),...c.targets,...c.guards]:sites;
   const origin=xyz(c.x,GROUND+.03,laneZ(c.lane));
   for(const [i,tip] of tips.entries()){
    const dest=xyz(tip.x,GROUND+.014,tip.z??laneZ(tip.lane));
    const nodes=[origin];
    for(let k=1;k<8;k++){
     const t=k/8,shim=Math.sin(t*Math.PI)*.45;
     nodes.push(origin.clone().lerp(dest,t).add(xyz(Math.sin(k*1.5+i)*shim,.035*shim,Math.cos(k*1.1+i)*shim)));
    }
    nodes.push(dest);
    const path=new T.CatmullRomCurve3(nodes);
    const m=new T.Mesh(new T.TubeGeometry(path,22,c.star===3?.027:.047,5,false),this.mats.vine);
    m.geometry.setDrawRange(0,0);root.add(m);vines.push({m,path,length:m.geometry.index.count});
   }
  }
  const entry={root,terrain,vines,sites};
  this.entries.set(c.id,entry);
  return entry;
 }
 clearEntry(id,e){
  this.root.remove(e.root);
  e.terrain.material.dispose();
  for(const {m} of e.vines)m.geometry.dispose();
  this.entries.delete(id);
 }
 quiet(b){
  return b.units.some(u=>u.skill?.kind===PUMPKIN&&u.skill.star===5&&
   b.time-u.skill.start>=pumpkinSpec(u.skill).hold&&b.time-u.skill.start<pumpkinSpec(u.skill).release);
 }
 dim(b){
  let value=0;
  for(const u of b.units){
   const c=u.skill;
   if(c?.kind!==PUMPKIN||c.star!==5)continue;
   const a=b.time-c.start,s=pumpkinSpec(c);
   value=Math.max(value,(a>=s.hold&&a<s.release?.60:.40)*grow(a,0,.80)*(1-grow(a,7.2,s.duration)));
  }
  return value;
 }
 guardSize(u){
  const e=this.world.actors.entries.get(u.id);
  const w=Math.abs(e?.sprite.scale.x??1),h=e?.height??.90;
  return {p:xyz(u.x,.28+h*.14,laneZ(u.lane)+.035),w:Math.max(.36,Math.min(w*.39,h*.7+.29)),
   h:Math.max(.30,h*.54),d:Math.max(.29,Math.min(w*.27,.63))};
 }
 armor(u,b){
  const armor=u.statuses?.find(a=>a.feedback===PUMPKIN_ARMOR&&a.kind==='barrier'&&a.until>b.time);
  if(!armor)return;
  const {p,w,h,d}=this.guardSize(u);
  const scale=grow(b.time-armor.started,-.06,.20)*(1-grow(b.time,armor.until-.48,armor.until));
  this.stamp('armor',p,w*scale,h*scale,d*scale,0,.08,0);
  const light=clip(armor.capacity/(armor.maximum??armor.capacity));
  if(light>.04){
   const a=(b.time*.68+u.id)*1.2;
   this.stamp('seed',xyz(p.x+w*.89*Math.cos(a),p.y+h*.51,p.z+d*.90*Math.sin(a)),.065*scale,.084*scale,.028*scale,0,a,.22);
  }
 }
 puff(p,at,count,big=false,to){
  const r=this.rng;
  for(let i=0;i<count&&this.particles.length<this.quality.particles;i++){
   const o=this.pool.pop()??{};
   const a=r()*TAU,speed=(big?1.32:1)*(.18+r()*3.0);
   Object.assign(o,{x:p.x,y:p.y,z:p.z,at,dest:to,dx:Math.cos(a)*speed,dz:Math.sin(a)*speed,dy:.50+r()*3.8,
    life:.30+r()*(big?1.04:.54),size:.025+r()*(big?.089:.064),angle:a,kind:MOTES[i%MOTES.length]});
   this.particles.push(o);
  }
 }
 event(e){
  if(e.kind!==PUMPKIN||!e.type.startsWith('pumpkin'))return;
  const fx=this.world.effects,z=laneZ(e.lane),p=xyz(e.x,.20,z),count=this.quality.burst;
  switch(e.type){
   case 'pumpkinStart':
    fx.pumpkinAudio('start');
    this.puff(p,e.at,count);
    break;
   case 'pumpkinBlock':{
    const u=this.world.actors.entries.get(e.id)?.data;
    const h=u?this.guardSize(u):{w:.51,h:.65,d:.43,p};
    const top=e.face==='top',rear=e.face==='rear';
    const impact=xyz(e.x+e.direction*h.w*(top?.19:.82),h.p.y+h.h*(top?.81:.16),z+h.d*(rear?-.17:.63));
    this.cracks.push({impact,at:e.at,angle:e.direction,life:.54});
    this.puff(impact,e.at,count*.53);
    break;
   }
   case 'pumpkinBeat':
    fx.pumpkinAudio(e.hold?'hold':e.release?'fire':'beat');
    if(!e.hold)this.puff(p,e.at,count);
    if(e.release)fx.shake=Math.max(fx.shake,.17);
    break;
   case 'pumpkinHit':case 'pumpkinReflect':case 'pumpkinHaunt':
    if(e.type!=='pumpkinHaunt')fx.pumpkinAudio(e.type==='pumpkinReflect'?'block':'hit');
    for(const t of e.targets)this.puff(xyz(t.x,.50,laneZ(t.lane)),e.at,count*(e.type==='pumpkinHaunt'?.37:.88));
    break;
   case 'pumpkinVerdict':
    fx.pumpkinAudio('verdict');fx.shake=Math.max(fx.shake,.35);
    for(const [i,t] of e.targets.entries()){
     const ally=e.guards[i%e.guards.length];
     const to=ally?xyz(ally.x,.49,laneZ(ally.lane)):p;
     this.puff(xyz(t.x,.76,laneZ(t.lane)),e.at,count*2,true,to);
    }
    break;
  }
 }
 capture(e){
  if(e.type!=='pumpkinVerdict')return;
  this.root.updateWorldMatrix(true,false);
  const inverse=this.root.matrixWorld.clone().invert();
  for(const t of e.targets){
   const sprite=this.world.actors.entries.get(t.id)?.sprite;
   if(!sprite?.material.map)continue;
   sprite.updateWorldMatrix(true,false);
   const mesh=new T.Mesh(sprite.geometry.clone(),new T.MeshBasicMaterial({map:sprite.material.map,color:0xa2ffc8,
    transparent:true,alphaTest:.1,depthWrite:false,side:T.DoubleSide,toneMapped:false}));
   inverse.clone().multiply(sprite.matrixWorld).decompose(mesh.position,mesh.quaternion,mesh.scale);
   this.root.add(mesh);this.world.bloom.mark(mesh);
   this.souls.push({mesh,at:e.at,p:mesh.position.clone(),scale:mesh.scale.clone()});
  }
 }
 removeSoul(o){
  this.root.remove(o.mesh);o.mesh.geometry.dispose();o.mesh.material.dispose();
 }
 animate(time){
  let live=0;
  for(const o of this.particles){
   const age=Math.max(0,time-o.at),remain=1-age/o.life;
   if(remain<=0||live>=this.quality.particles){this.pool.push(o);continue;}
   this.particles[live++]=o;
   const p=xyz(o.x+o.dx*age,o.y+o.dy*age-4.1*age*age,o.z+o.dz*age);
   if(o.dest){
    p.y=Math.max(GROUND+.14,o.y+o.dy*age*.51-2.2*age*age);
    p.lerp(o.dest,grow(age/o.life,.18,.96));
   }
   if(p.y<=GROUND)continue;
   const w=o.size*(.16+.84*ease(remain));
   this.stamp(o.dest&&o.kind==='chip'?'spirit':o.kind,p,w,w*(o.dest?2.2:1.5),w*.73,age*7,o.angle+age*9,age*4);
  }
  this.particles.length=live;
  this.cracks=this.cracks.filter(c=>{
   const age=time-c.at,fade=1-clip(age/c.life);
   if(fade<=0)return false;
   for(let k=0;k<5;k++){
    const angle=k*TAU/5+.25;
    const start=c.impact.clone().add(xyz(c.angle*.045*age,0,.028));
    const branch=start.clone().add(xyz(Math.cos(angle)*(.10+age*.36),Math.sin(angle)*(.11+age*.38),.07+age*.15));
    this.rod('starlight',start,branch,(.02+fade*.026)*fade);
    const tip=branch.clone().add(xyz(Math.cos(angle+.39)*.11,Math.sin(angle+.39)*.14,.035));
    this.rod('fire',branch,tip,.037*fade);
   }
   this.stamp('magicRing',c.impact,.11+age*.73,.11+age*.65,.045*fade,.19,0,0);
   return true;
  });
  this.souls=this.souls.filter(o=>{
   const t=clip((time-o.at)/.62);
   if(t>=1){this.removeSoul(o);return false;}
   o.mesh.position.copy(o.p).add(xyz(0,.48*t,-.19*t));
   o.mesh.scale.copy(o.scale).multiplyScalar(1-t*.70);
   o.mesh.material.opacity=.88*(1-t);
   return true;
  });
 }
 update(b){
  const live=new Set();
  for(const m of this.batches.values())m.count=0;
  for(const mat of Object.values(this.mats))if(mat.uniforms?.time)mat.uniforms.time.value=b.time;
  for(const u of b.units){
   this.armor(u,b);
   const c=u.skill;
   if(c?.kind!==PUMPKIN)continue;
   live.add(c.id);
   const entry=this.entries.get(c.id)??this.makeEntry(c);
   const s=pumpkinSpec(c),age=Math.max(0,b.time-c.start);
   const hold=c.star===5&&age>=s.hold&&age<s.release,time=hold?s.hold:age;
   const fade=1-grow(age,c.star===5?7.2:s.duration-.43,s.duration);
   const flash=c.star===5?pulse(age,s.release-.03,s.release+.29,7.24):s.stages.reduce((n,stage)=>
    Math.max(n,...stage.hits.map(a=>pulse(age,a-.08,a+.054,a+.22))),0);
   const terrain=entry.terrain.material.uniforms;
   terrain.power.value=fade*(hold?.10:.38+flash*.44)*grow(age,-.04,.34);
   terrain.time.value=time;terrain.rings.value=time*(c.star<=2?1.5:1.01);
   const charge=clip(Math.log1p(c.blocked)/7);
   for(const [i,{m,path,length}] of entry.vines.entries()){
    const reveal=grow(age,.10,.78+((i*.62)%1)*.43)*fade;
    m.geometry.setDrawRange(0,Math.floor(length*reveal/3)*3);
    const spread=((time*(.75+charge*.77)+i*.387)%1)*reveal;
    if(reveal>.04&&!hold){
     const at=path.getPoint(spread),tip=path.getPoint(Math.min(.999,spread+.085));
     this.rod(age>=6?'starlight':'fire',at,tip,(.035+charge*.031+flash*.037)*fade);
    }
   }
   const ctx={fx:this,b,c,u,s,entry,age,time,hold,fade,flash,charge,quality:this.quality};
   if(c.star===5)drawHalloween(ctx);
   else drawHarvest(ctx);
  }
  for(const [id,e] of this.entries)if(!live.has(id))this.clearEntry(id,e);
  this.animate(b.time);
  for(const m of this.batches.values())if(m.count)m.instanceMatrix.needsUpdate=true;
 }
 clear(){
  for(const [id,e] of this.entries)this.clearEntry(id,e);
  for(const o of this.souls)this.removeSoul(o);
  this.souls.length=this.cracks.length=0;
  this.pool.push(...this.particles);this.particles.length=0;
  for(const m of this.batches.values())m.count=0;
 }
 dispose(){
  this.clear();this.world.scene.remove(this.root);
  for(const m of this.batches.values())m.dispose();
  for(const g of Object.values(this.geos))g.dispose();
  for(const m of Object.values(this.mats))m.dispose();
 }
}
