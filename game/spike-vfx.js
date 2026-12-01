import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';
import {statusOf} from './statuses.js';
import {SPIKE_PLANTS,SPIKEROCK,SPIKEWEED,spikeHold,spikeSpec} from './spike-skills.js';
import {BOARD,QUALITY,TAU,between,bladeGeometry,buildNetworks,castSites,clamp,ease,groundMaterial,polar,pulse,rise,v} from './spike-vfx-geometry.js';
import {drawThorns, thornCage} from './thorn-vfx.js';
import {drawBedrock, bedrockCage} from './bedrock-vfx.js';

const GROUND=.09;
const AXIS=v(0,1,0);
const MAX_INSTANCES=6144;
const COLORS={
 vine:[0x486125,0x182a0b,.76,.05], rind:[0x557e29,0x202d05,.48,.09],
 thorn:[0x74aa28,0x6cbd10,.38,.08], hook:[0x892f40,0x7a1326,.43,.18],
 leaf:[0x387217,0xa97104,.42,.11], bark:[0x67432a,0x27150b,.95,.03],
 rock:[0x272630,0x4a242d,.31,.63], steel:[0x95969f,0x443437,.24,.78],
 gold:[0xab7533,0x7f2e09,.32,.66], crystal:[0x424150,0x492018,.32,.59]
};
const LIGHTS={sap:0xc1f562,white:0xf3ffd2,seam:0xff822e,platinum:0xffe5ac,red:0xd95956};
const LIGHT_MATERIALS=new Set(Object.keys(LIGHTS));
const SHAPES={
 vine:'tube',rind:'shard',thorn:'cone',hook:'cone',leaf:'leaf',bark:'shard',resin:'shard',
 rock:'blade',steel:'blade',gold:'shard',crystal:'shard',sap:'cone',white:'cone',seam:'cone',platinum:'cone',red:'cone',
 soil:'shard',steam:'shard',soilRock:'shard',ember:'shard',dust:'shard',pollen:'shard',silvery:'shard'
};
const FX_PARTICLES={
 thorn:['leaf','thorn','soil','sap','pollen','bark','hook'],
 rock:['soilRock','silvery','ember','dust','crystal','steam','gold']
};

function standard([color,emissive,roughness,metalness]){
 return new T.MeshStandardMaterial({color,emissive,emissiveIntensity:.38,roughness,metalness});
}

function groundShape(c){
 if(c.star===5)return [(BOARD.left+BOARD.right)/2,0,(BOARD.right-BOARD.left)*1.38,BOARD.depth*2.65];
 if(c.star===4)return [(BOARD.left+BOARD.right)/2,laneZ(c.lane),(BOARD.right-BOARD.left)*1.23,RULES.laneGap*4.5];
 const s=spikeSpec(c);
 return [c.x,laneZ(c.lane),Math.min(12,RULES.cell*(2*s.cells+1)),RULES.laneGap*(s.rows?4:2.15)];
}

function makeBlade(cone){
 const geo=cone?new T.ConeGeometry(.48,1,5):new T.CylinderGeometry(.31,.51,1,6);
 geo.translate(0,.5,0);
 return geo;
}

export class SpikeVFX{
 constructor(world){
  this.world=world;
  this.root=new T.Group();
  world.scene.add(this.root);
  this.entries=new Map();
  this.pool=[];
  this.active=[];
  this.silhouettes=[];
  this.batches=new Map();
  this.rng=seededRandom(403);
  this.transform=new T.Object3D();
  this.axis=v(0,0,0);
  this.geometries={
   tube:makeBlade(false),cone:makeBlade(true),blade:bladeGeometry(),shard:new T.IcosahedronGeometry(1,0),
   leaf:new T.OctahedronGeometry(1),ground:new T.PlaneGeometry(1,1,40,29)
  };
  this.materials=Object.fromEntries(Object.entries(COLORS).map(([k,s])=>[k,standard(s)]));
  this.materials.resin=new T.MeshPhysicalMaterial({color:0xa6d552,emissive:0x65b755,emissiveIntensity:.38,
   roughness:.22,metalness:.03,clearcoat:.9,transparent:true,opacity:.60,depthWrite:false});
  for(const [k,color] of Object.entries(LIGHTS))this.materials[k]=new T.MeshBasicMaterial({color,toneMapped:false});
  for(const [k,color] of Object.entries({soil:0x6b4c2e,steam:0xc4bcab,soilRock:0x51454b,ember:0xe85b24,dust:0x80716e,pollen:0xd5eb80,silvery:0xc1d0d8})){
   this.materials[k]=['steam','dust','pollen'].includes(k)?
    new T.MeshBasicMaterial({color,transparent:true,opacity:.31,depthWrite:false}):
    standard([color,k==='ember'?0xfc5d27:color,.59,k==='silvery'?.85:.08]);
  }
 }

 get quality(){return QUALITY[this.world.reduced?'still':this.world.quality]??QUALITY.full;}
 get glowing(){return this.entries.size>0||this.active.length>0||this.silhouettes.length>0;}

 batch(kind){
  if(this.batches.has(kind))return this.batches.get(kind);
  const mesh=new T.InstancedMesh(this.geometries[SHAPES[kind]],this.materials[kind],MAX_INSTANCES);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count=0;mesh.frustumCulled=false;
  if(LIGHT_MATERIALS.has(kind))this.world.bloom.mark(mesh);
  this.root.add(mesh);this.batches.set(kind,mesh);
  return mesh;
 }

 write(kind){
  const mesh=this.batch(kind);
  if(mesh.count>=MAX_INSTANCES)return;
  this.transform.updateMatrix();
  mesh.setMatrixAt(mesh.count++,this.transform.matrix);
 }

 rod(kind,a,b,width,depth=width){
  const dir=this.axis.subVectors(b,a),length=dir.length();
  if(length<.013||width<.006)return;
  this.transform.position.copy(a);
  this.transform.quaternion.setFromUnitVectors(AXIS,dir.multiplyScalar(1/length));
  this.transform.scale.set(width,length,depth);
  this.write(kind);
 }

 fragment(kind,p,w,h=w,d=w,rot=0,tilt=0){
  if(w<.005)return;
  this.transform.position.copy(p);
  this.transform.rotation.set(tilt,rot,rot*.83);
  this.transform.scale.set(w,h,d);
  this.write(kind);
 }

 blade(rock,a,b,w,light=0){
  if(w<.009)return;
  if(rock){
   this.rod('rock',a,b,w,w*.76);
   if(light>0){
    const shift=v(w*.21,0,w*.26);
    this.rod(light>1?'platinum':'seam',closeOffset(a,b,.17,shift),closeOffset(a,b,.89,shift),w*.12);
    if(light>1)this.rod('steel',closeOffset(a,b,.10,shift.multiplyScalar(-1.45)),b,w*.29,w*.085);
   }
  }else{
   this.rod('thorn',a,b,w);
   if(light>0)this.rod(light>1?'white':'sap',a,b,w*(light>1?.43:.23));
  }
 }

 trail(kind,points,width){
  for(let i=1;i<points.length;i++)this.rod(kind,points[i-1],points[i],width*(1-.57*i/points.length));
 }

 makeEntry(c){
  const root=new T.Group(),rock=c.kind===SPIKEROCK,sites=castSites(c,spikeSpec(c)),material=groundMaterial(rock);
  this.root.add(root);
  const terrain=new T.Mesh(this.geometries.ground,material);
  const [x,z,w,d]=groundShape(c);
  terrain.rotation.x=-Math.PI/2;terrain.position.set(x,GROUND+.004,z);terrain.scale.set(w,d,1);
  root.add(terrain);
  const entry={root,terrain,material,rock,sites,recent:new Map()};
  if(c.star>=4)entry.network=buildNetworks(entry,c,rock,this.world.bloom);
  this.entries.set(c.id,entry);
  return entry;
 }

 removeEntry(id,entry){
  this.root.remove(entry.root);
  entry.material.dispose();
  entry.network?.dispose();
  this.entries.delete(id);
 }

 quiet(b){
  return b.units.some(u=>SPIKE_PLANTS.includes(u.skill?.kind)&&spikeHold(u.skill,b.time-u.skill.start));
 }

 dim(b){
  let value=0;
  for(const u of b.units){
   const c=u.skill;
   if(c?.star!==5||!SPIKE_PLANTS.includes(c.kind))continue;
   const s=spikeSpec(c),t=b.time-c.start;
   value=Math.max(value,(c.kind===SPIKEROCK?.42:.34)*rise(t,0,1)*(1-rise(t,s.retreat,s.duration)));
  }
  return value;
 }

 burst(rock,x,y,z,count,at,big=false,dir=0){
  const colors=FX_PARTICLES[rock?'rock':'thorn'],r=this.rng;
  for(let i=0;i<count;i++){
   if(this.active.length>=this.quality.particles)break;
   const p=this.pool.pop()??{};
   const a=dir+(r()-.5)*(dir?2.5:TAU),velocity=(.5+r()*3.7)*(big?1.35:1);
   Object.assign(p,{kind:colors[i%colors.length],x:x+(r()-.5)*.32,y,z:z+(r()-.5)*.32,at,
    dx:Math.cos(a)*velocity,dz:Math.sin(a)*velocity,dy:(.8+r()*4.8)*(big?1.32:1),
    life:.26+r()*(big?1.14:.59),w:(.019+r()*.10)*(big?1.35:1),rot:r()*TAU,rock});
   this.active.push(p);
  }
 }

 event(e){
  if(!SPIKE_PLANTS.includes(e.kind)||!e.type.startsWith('spike'))return;
  const current=this.entries.get(e.cast);
  if(current&&['spikeHit','spikeInfect'].includes(e.type))for(const mark of e.targets)current.recent.set(mark.id,mark);
  const rock=e.kind===SPIKEROCK,quality=this.quality,effects=this.world.effects;
  if(e.type==='spikeCancel')return;
  if(e.type==='spikeStart'){
   this.burst(rock,e.x,.12,laneZ(e.lane),quality.burst,e.at);
   effects.spikeAudio(rock,'rise');
  }else if(e.type==='spikeVerdict'){
   effects.shake=Math.max(effects.shake,rock?.45:.32);
   effects.spikeAudio(rock,'verdict');
   for(const t of e.targets)this.burst(rock,t.x,.74,laneZ(t.lane),quality.burst*2,e.at,true,(t.id%6)*.71+.1);
  }else if(e.type==='spikeBeat'){
   effects.spikeAudio(rock,e.hold?'hold':e.clash?'clash':'rise');
   if(e.hold)return;
   if(e.clash)effects.shake=Math.max(effects.shake,rock?.32:.19);
   const wide=e.star===5,sites=wide?9:6;
   for(let i=0;i<sites;i++){
    const x=between(BOARD.left,BOARD.right,(i+.25)/sites);
    this.burst(rock,x,.12,wide?laneZ(i%RULES.lanes):laneZ(e.lane)+(i%3-1)*.98,quality.burst,e.at,e.clash);
   }
  }else if(['spikeHit','spikeReflect','spikeInfect','spikeLockHit'].includes(e.type)){
   effects.spikeAudio(rock,e.type==='spikeInfect'?'rise':'hit');
   if(e.type==='spikeHit'&&rock)effects.shake=Math.max(effects.shake,e.star>=3?.13:.055);
   for(const t of e.targets)this.burst(rock,t.x,.14,laneZ(t.lane),quality.burst*(e.type==='spikeLockHit'?.43:1),e.at);
  }
 }

 capture(e){
  if(e.type!=='spikeVerdict')return;
  const rock=e.kind===SPIKEROCK;
  this.root.updateWorldMatrix(true,false);
  const local=new T.Matrix4().copy(this.root.matrixWorld).invert();
  const pose=new T.Matrix4();
  for(const t of e.targets){
   const sprite=this.world.actors.entries.get(t.id)?.sprite;
   if(!sprite?.material.map)continue;
   const material=new T.MeshBasicMaterial({map:sprite.material.map,alphaTest:.08,color:rock?0xffc58d:0xb8ff6c,
    opacity:.92,transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide});
   // The actor atlas is shared, while each sprite owns its current frame UVs.
   const node=new T.Mesh(sprite.geometry.clone(),material);
   sprite.updateWorldMatrix(true,false);
   pose.multiplyMatrices(local,sprite.matrixWorld).decompose(node.position,node.quaternion,node.scale);
   const position=node.position.clone(),scale=node.scale.clone();
   this.root.add(node);this.world.bloom.mark(node);
   this.silhouettes.push({node,position,scale,at:e.at,rock,id:t.id});
  }
 }

 removeSilhouette(s){
  this.root.remove(s.node);
  s.node.geometry.dispose();s.node.material.dispose();
 }

 animateParticles(time){
  let live=0;
  for(const p of this.active){
   const t=Math.max(0,time-p.at),fade=1-t/p.life;
   if(fade<=0||live>=this.quality.particles){this.pool.push(p);continue;}
   this.active[live++]=p;
   const y=p.y+p.dy*t-(p.rock?7.5:4.5)*t*t;
   if(y<GROUND)continue;
   const w=p.w*ease(fade),streak=['thorn','hook','sap','ember','silvery'].includes(p.kind);
   this.fragment(p.kind,v(p.x+p.dx*t,y,p.z+p.dz*t),w,w*(streak?3.2:1),w*.69,p.rot+t*13,t*11);
  }
  this.active.length=live;
  this.silhouettes=this.silhouettes.filter(s=>{
   const t=time-s.at,d=clamp(t/(s.rock?.39:.57));
   if(d>=1){this.removeSilhouette(s);return false;}
   s.node.position.copy(s.position);
   s.node.position.x+=Math.sin(s.id*2)*d*(s.rock?.3:.62);
   s.node.position.y+=(s.rock?-.29:.82)*d;
   s.node.scale.copy(s.scale).multiplyScalar(1-d*.42);
   s.node.material.opacity=(1-d)*.79;
   return true;
  });
 }

 paintBuff(u,time){
  const armor=u.abilityId===SPIKEROCK&&statusOf(u,'barrier',time);
  const haste=u.abilityId===SPIKEWEED&&statusOf(u,'frenzy',time);
  if(armor?.feedback==='spikeArmor'){
   const sustain=clamp((armor.until-time)/.66)*clamp(armor.capacity/(u.maxHp*.14));
   for(let i=0;i<8;i++){
    const a=i*TAU/8+.38;
    const p=polar(u.x,.16,laneZ(u.lane),.43,a);
    this.fragment('crystal',p,.17*sustain,.12*sustain,.20*sustain,a);
    this.rod('seam',p,polar(u.x,.27,laneZ(u.lane),.56,a+.25),.060*sustain);
   }
  }
  if(haste?.feedback==='thornHaste'){
   const fade=1-rise(time-haste.started,0,1.24);
   if(fade<=0)return;
   for(let i=0;i<7;i++){
    const a=i*TAU/7+time*4.1,z=laneZ(u.lane);
    this.rod('sap',polar(u.x,.14,z,.27,a),polar(u.x,.18,z,.79,a-.38),.076*fade);
   }
  }
 }

 update(b){
  const live=new Set();
  for(const batch of this.batches.values())batch.count=0;
  for(const u of b.units){
   const c=u.skill;
   if(!SPIKE_PLANTS.includes(c?.kind)){this.paintBuff(u,b.time);continue;}
   live.add(c.id);
   const s=spikeSpec(c),entry=this.entries.get(c.id)??this.makeEntry(c);
   const age=Math.max(0,b.time-c.start),end=1-rise(age,s.retreat??s.duration-.48,s.duration);
   const hold=spikeHold(c,age),motion=hold?s.strike-.3:age;
   const visibleMarks=c.star===5?null:new Map(c.targets.map(mark=>[mark.id,mark]));
   if(visibleMarks)for(const [id,mark] of entry.recent)visibleMarks.set(id,mark);
   const marks=c.star===5?c.targets:[...visibleMarks.values()].map(t=>{
    const unit=b.units.find(target=>target.id===t.id);
    return unit?{...t,x:unit.x,lane:unit.lane}:t;
   });
   const ignition=rise(age,0,c.star===5?1:.32),impact=c.star===5?pulse(age,s.strike-.04,s.strike+.22,s.retreat+.14):s.hits.reduce((max,t)=>
    Math.max(max,pulse(age,t-.04,t+.10,t+.42)),0);
   const t=entry.material.uniforms;
   t.energy.value=end*(.24+ignition*.33+impact*.42);
   t.wave.value=end*(ignition*(c.star>=4?.13:.052)+impact*(entry.rock?.42:.21));
   t.age.value=motion;
   if(entry.network){
    entry.network.growth.value=rise(age,0,c.star===5?1.34:.83)*1.09;
    entry.network.clock.value=motion;
    entry.network.material.opacity=(.55+impact*.45)*end;
   }
   const context={fx:this,c,s,age,hold,motion,end,entry,marks,impact,quality:this.quality,b};
   if(entry.rock)drawBedrock(context);
   else drawThorns(context);
   if(c.star===5&&age<s.verdict){
    for(const mark of marks)(entry.rock?bedrockCage:thornCage)(context,mark);
   }
  }
  for(const [id,entry] of this.entries)if(!live.has(id))this.removeEntry(id,entry);
  this.animateParticles(b.time);
  for(const batch of this.batches.values())if(batch.count)batch.instanceMatrix.needsUpdate=true;
 }

 clear(){
  for(const [id,entry] of this.entries)this.removeEntry(id,entry);
  for(const s of this.silhouettes)this.removeSilhouette(s);
  this.silhouettes.length=0;
  while(this.active.length)this.pool.push(this.active.pop());
  for(const batch of this.batches.values())batch.count=0;
 }

 dispose(){
  this.clear();
  this.world.scene.remove(this.root);
  for(const batch of this.batches.values())batch.dispose();
  for(const g of Object.values(this.geometries))g.dispose();
  for(const m of Object.values(this.materials))m.dispose();
 }
}

function closeOffset(a,b,t,offset){
 return a.clone().lerp(b,t).add(offset);
}
