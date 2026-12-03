import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';
import {clampBoardLane} from './board-occupancy.js';
import {FINAL_ROSTER,PINK,ARCADE,LADDER,CATAPULT,GIANT,MECH,ROSTER_VERDICT,ROSTER_HOLD,inRosterHold,
 CATAPULT_FINALE_RELEASES,CATAPULT_FINALE_LANDINGS} from './final-roster-cards.js';
import {rosterStageCue,rosterLaunchCues} from './final-roster-skill.js';
import {RosterGeometry,ROSTER_PALETTES,ROSTER_PROPS,SilkRibbon,actorSocket,catapultOrigin,progress} from './final-roster-props.js';

const PI=Math.PI,TAU=2*PI;
const lightLevel={full:1,light:.54,still:.19};
const waves={
 [PINK]:[[1.65,.82],[2.35,.73],[3.72,.90]],
 [ARCADE]:[[1.52,.71],[2.38,.74],[3.65,.72]],
 [LADDER]:[[1.45,.63],[2.17,.92],[3.63,1.20]],
 [GIANT]:[[1.47,1.07],[2.24,1.20],[3.25,1.36],[5.48,1.64],[5.68,1.81]],
 [MECH]:[[3.09,.82],[3.64,.95],[4.12,1.08],[4.86,1.23]]
};
const arcadeCues={recordCyan:0,recordPink:1,recordGold:2};
const laneAtZ=z=>z/RULES.laneGap+(RULES.lanes-1)/2;
const lockStyleOf=kind=>kind===PINK?1:kind===ARCADE?2:kind===CATAPULT?3:kind===LADDER?4:kind===MECH?5:0;

export function finalRosterCinematic(b,reduced){
 let dim=0,zoom=0,quiet=false,clearNumbers=false;
 for(const unit of b.units){
  const c=unit.rosterCast;
  if(c?.star!==5)continue;
  const spec=FINAL_ROSTER[c.kind][4],age=b.time-c.start;
  const active=progress(age,.25,1.6)*(1-progress(age,spec.verdict+.25,spec.duration));
  const wind=progress(age,1.1,2.4)*(1-progress(age,spec.verdict+.1,spec.duration));
  dim=Math.max(dim,active*(reduced?.035:.115));
  if([LADDER,CATAPULT,GIANT,MECH].includes(c.kind)){
   const upperMargin=.132*T.MathUtils.smoothstep(2.4-c.lane,0,2.4);
   zoom=Math.max(zoom,wind*Math.max(reduced?0:.068,upperMargin));
  }
  quiet||=inRosterHold(spec,age);
  clearNumbers||=age>=spec.verdict-.075&&age<spec.verdict+.48;
 }
 return {dim,zoom,quiet,clearNumbers:clearNumbers||quiet};
}

class ParticlePool{
 constructor(world,limit,geometry,{solid=false,opacity=1}={}){
  this.scene=world.scene;this.limit=limit;this.bits=[];this.color=new T.Color();
  const material=new T.MeshBasicMaterial({color:0xffffff,transparent:!solid||opacity<1,opacity,
   depthWrite:solid,blending:solid?T.NormalBlending:T.AdditiveBlending,toneMapped:solid});
  this.cloud=new T.InstancedMesh(geometry,material,limit);
  this.cloud.instanceMatrix.setUsage(T.DynamicDrawUsage);
  this.cloud.frustumCulled=false;this.cloud.count=0;
  if(!solid)world.bloom.mark(this.cloud);
  this.scene.add(this.cloud);this.stamp=new T.Object3D();
 }
 add(data){
  if(this.bits.length>=this.limit)return;
  this.bits.push(data);
 }
 update(now){
  let draw=0,alive=0;
  const {stamp,cloud}=this;
  for(const p of this.bits){
   const age=now-p.at;
   if(age>=p.life)continue;
   this.bits[alive++]=p;
   if(age<0)continue;
   const fade=1-age/p.life;
   const drag=age/(1+age*p.drag);
   stamp.position.set(p.x+p.dx*drag,Math.max(.065,p.y+p.dy*age-p.gravity*age*age*.5),p.z+p.dz*drag);
   const size=p.size*Math.min(1,fade*2.5);
   stamp.scale.set(size*p.stretch,size*(p.drag>2?1.5:1),size);
   stamp.rotation.set(p.spin*age+p.skew,p.angle+age*p.spin,p.angle*.6-age*p.spin*.45);
   stamp.updateMatrix();
   cloud.setMatrixAt(draw,stamp.matrix);
   cloud.setColorAt(draw,this.color.setHex(p.color).multiplyScalar(Math.min(1,fade*2.8)));
   draw++;
  }
  this.bits.length=alive;cloud.count=draw;cloud.instanceMatrix.needsUpdate=true;
  if(cloud.instanceColor)cloud.instanceColor.needsUpdate=true;
 }
 clear(){this.bits.length=0;this.cloud.count=0;}
 dispose(){this.scene.remove(this.cloud);this.cloud.geometry.dispose();this.cloud.material.dispose();}
}

// Curved slash crescent blade geometry for crisp claw/scissor/hammer sweeps
function makeSlashGeo(outer=1.25,inner=.58,span=PI*1.05){
 const seg=20,pos=[],uv=[],idx=[];
 for(let i=0;i<=seg;i++){
  const u=i/seg,a=-span*.5+u*span,t=Math.sin(u*PI);
  const ro=outer*(.76+.24*t),ri=T.MathUtils.lerp(ro-.04,inner,t**.7);
  pos.push(Math.cos(a)*ri,.08*t,Math.sin(a)*ri,Math.cos(a)*ro,0,Math.sin(a)*ro);
  uv.push(u,0,u,1);
  if(i<seg){const k=i*2;idx.push(k,k+1,k+2,k+2,k+1,k+3);}
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.setIndex(idx);return g;
}

export class FinalRosterVFX{
 constructor(world){
  this.world=world;this.a=new RosterGeometry(world);this.casts=new Map();this.frags=[];
  this.random=seededRandom(91112);
  this.slashGeo=makeSlashGeo();
  this.sparks=new ParticlePool(world,1550,new T.OctahedronGeometry(1,0));
  this.debris=new ParticlePool(world,1060,new T.DodecahedronGeometry(1,0),{solid:true});
  this.dust=new ParticlePool(world,480,new T.IcosahedronGeometry(1,1),{solid:true,opacity:.24});
  this.pixels=new ParticlePool(world,860,new T.BoxGeometry(1,1,1),{solid:true});
 }
 get detail(){return Math.min(this.world.reduced?.23:1,lightLevel[this.world.quality]??1);}
 get glowing(){return this.casts.size>0||this.frags.length>0||this.sparks.cloud.count>0;}

 spray(kind,x,lane,now,n,{height=.19,power=1,spread=.26,form='strike',direction=1,tint}={}){
  const random=this.random,colors=ROSTER_PALETTES[kind];
  n=Math.round(n*this.detail);
  for(let i=0;i<n;i++){
   const grit=[CATAPULT,GIANT,LADDER].includes(kind);
   const dust=i%5===0&&grit,chunk=i%4===0&&grit;
   const pool=kind===ARCADE?this.pixels:dust?this.dust:chunk||i%7===2?this.debris:this.sparks;
   const a=i/n*TAU+random()*.4,velocity=(.55+random()*1.9)*power;
   const spreadX=(random()-.5)*spread;
   const dr=form==='shatter'?.3:form==='sweep'?.85:form==='front'?1.55:0;
   pool.add({x:x+spreadX,y:height+(random()-.5)*spread*.75,z:laneZ(lane)+(random()-.5)*spread,
    dx:(Math.cos(a)+direction*dr)*velocity,dy:(dust?.28:form==='shatter'?.74:1.14)+random()*velocity*(dust?.55:1.45),
    dz:Math.sin(a)*velocity*.85,gravity:dust?.74:chunk?8.9:5,drag:dust?2.6:form==='sweep'?.27:.45,
    color:tint??colors[dust?3:i%3],size:dust?.088+random()*.12:chunk?.036+random()*.075:.024+random()*.046,
    at:now,life:dust?.88+random()*.52:.29+random()*.50+(form==='shatter'?.30:0),
    stretch:kind===PINK?2.6:i%6===2?2.1:1,angle:a,skew:random()*PI,spin:(random()-.5)*18});
  }
 }

 // Character-specific impact burst (replaces generic "two torus circles" with bespoke geometry!)
 ring(c,x,lane,now,size=.9,life=.56,cue='ground'){
  const root=new T.Group();
  root.position.set(x,.072,laneZ(lane));
  this.world.scene.add(root);
  const mats=[];
  const style=lockStyleOf(c.kind);
  const flare=this.a.field(root,c.colors[cue==='iceRound'?1:0],style);
  mats.push(flare.material);

  if(c.kind===ARCADE){
   // Crisp white arcade pixel cross-flash (+) or 8-direction pixel starburst!
   const arms=cue==='frameJoin'?8:2;
   const bars=[];
   for(let i=0;i<arms;i++){
    const mat=new T.MeshBasicMaterial({color:i%2?c.colors[0]:0xffffff,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
    const bar=new T.Mesh(this.a.box,mat);
    bar.position.y=.48;bar.rotation.y=i*PI/arms;
    bar.scale.set(size*1.2,.09,.09);
    root.add(bar);this.world.bloom.mark(bar);mats.push(mat);bars.push(bar);
   }
   this.frags.push({root,flare,bars,mats,from:now,life:Math.min(.42,life),size,cue:'pixelFlash'});
   return;
  }

  if(c.kind===PINK||cue==='slash'||cue==='hammerLow'||cue==='hammerHigh'){
   // Sculpted glowing crescent slash wave (wide/narrow tilt based on cue!)
   const mat=new T.ShaderMaterial({
    uniforms:{tint:{value:new T.Color(c.colors[0])},core:{value:new T.Color(c.colors[2])},p:{value:0},alpha:{value:1}},
    vertexShader:`varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;uniform vec3 tint,core;uniform float p,alpha;
     void main(){
      float front=smoothstep(p-.7,p-.05,q.x)*(1.-smoothstep(p-.02,p+.08,q.x));
      float blade=pow(q.y,.75)*sin(q.x*3.14159);
      float edge=pow(q.y,4.);
      gl_FragColor=vec4(mix(tint,core,edge*.85),alpha*front*(blade*.75+edge));
     }`,
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false
   });
   const slash=new T.Mesh(this.slashGeo,mat);
   slash.position.y=cue==='hammerHigh'?1.05:cue==='clawUp'?.56:.44;
   const flipY=c.direction<0?PI:0;
   slash.rotation.set(cue==='clawUp'?1.05:cue==='clawDown'?-.92:.18,flipY,cue==='scissor'?.52:0);
   slash.scale.setScalar(size*(cue==='clawDown'?.85:1.15));
   root.add(slash);this.world.bloom.mark(slash);mats.push(mat);
   this.frags.push({root,flare,slash,mats,from:now,life:Math.min(.48,life),size,cue:'crescent'});
   return;
  }

  // Heavy ground shockwave + radial dust/cryo-thermal burst
  const lines=Array.from({length:this.detail>.5?2:1},(_,i)=>{
   const material=new T.MeshBasicMaterial({color:c.colors[cue==='iceRound'?1:i%2],transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
   const mesh=new T.Mesh(this.a.half,material);
   mesh.rotation.set(-PI/2,0,i*PI*.82);
   root.add(mesh);this.world.bloom.mark(mesh);mats.push(material);return mesh;
  });
  this.frags.push({root,lines,flare,mats,from:now,life,size,cue});
 }

 column(c,x,lane,now,index){
  const root=new T.Group(),warm=index%2===0;
  root.position.set(x,0,laneZ(lane));
  const columns=[
   this.a.screen(root,c.colors[warm?0:1],'column'),
   this.a.screen(root,c.colors[warm?1:2],'column')
  ];
  columns[1].rotation.y=PI/2;
  this.world.scene.add(root);
  this.frags.push({root,columns,mats:columns.map(n=>n.material),from:now,life:.61,
   size:c.kind===MECH?2.95:1.70,cue:'column'});
 }

 // Sleek tapered energy/silk/plasma ribbon trail instead of 8 rigid cylinders!
 contactTrail(c,e,now){
  let start=c.hand?.clone()??new T.Vector3(c.x+c.direction*.32,.65,laneZ(c.lane));
  if(c.kind===MECH){
   const side=e.cue==='pistonRight'||e.cue==='hotSpray'?1:0;
   start=e.cue.startsWith('piston')?c.props.arms[side].fist.position.clone():
    e.cue.endsWith('Spray')&&c.props.tanks[side].node.visible?
     c.root.worldToLocal(c.props.tanks[side].outlet.getWorldPosition(new T.Vector3())):c.muzzle.clone();
  }
  const end=new T.Vector3(e.x,.62,laneZ(e.lane)),root=new T.Group();
  const rise=e.cue==='clawDown'?.62:e.cue==='clawUp'?-.36:e.cue==='hotSpray'?1.25:e.cue==='coldSpray'?-.28:.24;
  const color=e.cue==='coldSpray'||e.cue==='iceRound'?0x6ce8ff:c.colors[e.cue==='clawUp'||e.cue==='scissor'?1:0];
  const edge=e.cue==='steamBurst'?0x6ce8ff:0xffffff;
  const rib=new SilkRibbon(root,color,edge,12);
  const pts=[];
  for(let i=0;i<=12;i++){
   const f=i/12,pt=start.clone().lerp(end,f);
   pt.y+=Math.sin(f*PI)*rise;
   pt.z+=Math.sin(f*PI)*(e.index%2===0?-.24:.28);
   pts.push(pt);
  }
  rib.update(pts,e.cue==='steamBurst'?.26:c.kind===PINK?.14:.11,1,now);
  this.world.bloom.mark(rib.mesh);
  this.world.scene.add(root);
  this.frags.push({root,ribbon:rib,mats:[rib.mat],geos:[rib.mesh.geometry],from:now,life:c.kind===PINK||e.cue==='steamBurst'?.40:.28});
 }

 captureSilhouette(c,target){
  const actor=this.world.actors.entries.get(target.id),sprite=actor?.sprite;
  const uv=sprite?.geometry.attributes.uv,map=sprite?.material.map;
  if(!uv||!map)return;
  c.silhouettes.set(target.id,{
   x:actor.root.position.x+sprite.position.x,y:actor.root.position.y+sprite.position.y,z:actor.root.position.z,
   width:sprite.scale.x,height:sprite.scale.y,map,left:uv.getX(0),right:uv.getX(1),top:uv.getY(0),bottom:uv.getY(2)
  });
 }

 scatterSilhouette(c,target,now){
  const source=c.silhouettes.get(target.id);
  if(!source)return;
  const size=this.detail>.5?3:2,pieces=[];
  const root=new T.Group();
  const tint=c.kind===ARCADE?0xd8e0e8:c.colors[2];
  const material=new T.MeshBasicMaterial({map:source.map,color:tint,
   side:T.DoubleSide,alphaTest:.06,transparent:true,opacity:1,depthWrite:false,toneMapped:false});
  for(let row=0;row<size;row++)for(let col=0;col<size;col++){
   const geo=new T.PlaneGeometry(Math.abs(source.width)/size,source.height/size);
   const uv=geo.attributes.uv;
   const u0=T.MathUtils.lerp(source.left,source.right,col/size);
   const u1=T.MathUtils.lerp(source.left,source.right,(col+1)/size);
   const v0=T.MathUtils.lerp(source.bottom,source.top,row/size);
   const v1=T.MathUtils.lerp(source.bottom,source.top,(row+1)/size);
   uv.setXY(0,u0,v1);uv.setXY(1,u1,v1);uv.setXY(2,u0,v0);uv.setXY(3,u1,v0);
   const piece=new T.Mesh(geo,material);
   piece.scale.set(source.width<0?-.95:.95,.95,1);
   root.add(piece);
   pieces.push({piece,x:(col+.5)/size-.5,y:(row+.5)/size,
    dx:(col-(size-1)/2)*(c.kind===ARCADE?1.35:.69)+(this.random()-.5)*.6,
    dy:.65+row*.52+this.random(),spin:c.kind===ARCADE?0:(this.random()-.5)*6});
  }
  this.world.scene.add(root);
  this.frags.push({root,pieces,source,arcade:c.kind===ARCADE,mats:[material],from:now,life:.62,size:1});
 }

 removeFrag(f){
  f.root.removeFromParent();
  for(const m of f.mats)m.dispose();
  for(const g of f.geos??[])g.dispose();
  for(const chip of f.pieces??[])chip.piece.geometry.dispose();
 }
 removeCast(c){
  this.world.scene.remove(c.root);
  c.root.traverse(node=>{
   if(node.userData.ownMaterial)node.material.dispose();
   if(node.userData.ownGeo)node.geometry.dispose();
  });
  for(const ghost of c.ghosts){
   ghost.node.geometry.dispose();
   ghost.material.dispose();
  }
  this.casts.delete(c.castId);
 }

 make(cue,{age=0,committed=false}={}){
  if(this.casts.has(cue.castId))return;
  const {kind,star}=cue,spec=FINAL_ROSTER[kind][star-1],colors=ROSTER_PALETTES[kind];
  const root=new T.Group();this.world.scene.add(root);
  const c={...cue,spec,colors,root,projectiles:new Map(),locks:[],ghosts:[],silhouettes:new Map(),impacts:[],wave:0};
  if(kind===CATAPULT)c.releaseTimes=spec.hits.filter(hit=>hit.arc&&!hit.bounce).map(hit=>hit.arc[0]);
  else if(kind===MECH)c.muzzle=new T.Vector3();
  else if(kind!==ARCADE)c.hand=new T.Vector3();
  const radius=Math.abs(cue.maxX-cue.x);
  const field=this.a.field(root,colors[0],lockStyleOf(kind));
  const fieldSpan=spec.all||kind===GIANT&&star===5?RULES.cell*(RULES.cols-1):Math.max(1.05,radius);
  const range=Math.max(...cue.rows)-Math.min(...cue.rows);
  field.position.set(spec.all||kind===GIANT&&star===5?cellX((RULES.cols-1)/2):(cue.x+cue.maxX)/2,.052,
   laneZ((Math.max(...cue.rows)+Math.min(...cue.rows))/2));
  field.scale.set(fieldSpan*.57+.16,range*RULES.laneGap*.64+.78,1);
  c.field=field;
  c.props=ROSTER_PROPS[kind][0](this.a,root,c);
  if(star===5){
   if(committed)c.finaleAt=c.at+spec.verdict;
   else for(const mark of cue.targets){
    const n=this.a.field(root,colors[kind===ARCADE?0:1],lockStyleOf(kind));
    n.position.set(mark.x,.074,laneZ(mark.lane));n.scale.set(kind===ARCADE?.82:.62,kind===ARCADE?.66:.48,1);
    c.locks.push(n);
    this.captureSilhouette(c,mark);
   }
   if(kind===CATAPULT)this.seedVolley(c,age);
   else if(kind===LADDER)for(const span of c.props.spans)span.landed=span.landing<age;
   c.wave=waves[kind]?.filter(([at])=>at<age).length??0;
  }
  this.casts.set(c.castId,c);
 }

 copyGhost(c,event,now){
  const source=this.world.actors.entries.get(c.id);
  if(!source?.sprite.material.map)return;
  const sprite=source.sprite;
  const step=arcadeCues[event.cue]??0;
  const tint=c.colors[step];
  const mat=new T.MeshBasicMaterial({map:sprite.material.map,color:tint,transparent:true,opacity:.78,
   alphaTest:.05,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
  const ghost=new T.Mesh(sprite.geometry.clone(),mat);
  ghost.position.set(event.x,.14+sprite.position.y+(step===2?.46:step===1?.18:0),laneZ(event.lane));
  ghost.quaternion.copy(sprite.quaternion);
  ghost.scale.copy(sprite.scale);
  c.root.add(ghost);
  c.ghosts.push({node:ghost,material:mat,at:now,baseScale:sprite.scale.clone(),step});
 }

 launch(c,e){
  if(c.projectiles.has(e.index))return;
  const isIce=e.cue==='iceRound',isFire=e.cue==='fireOrb';
  const color=isIce?0x6ce8ff:isFire?0xff6d26:c.colors[e.cue==='stoneLow'?1:0];
  const shot=new T.Group();
  c.root.add(shot);
  if(isFire){
   // Swirling molten furnace fireball with blazing core & flare aura
   this.a.mesh(shot,this.a.sphere,0xfff0b8,0,0,0,.44,.44,.44,'glow');
   this.a.mesh(shot,this.a.rock,0xff5a1a,0,0,0,.62,.62,.62,'glow');
  }else if(isIce){
   // Sharp faceted cryo crystal round
   this.a.mesh(shot,this.a.rock,0x84eeff,0,0,0,.58,.46,.58,'glow');
   this.a.mesh(shot,this.a.sphere,0xe8fcff,0,0,0,.32,.32,.32,'glow');
  }else{
   // Sculpted weathered siege boulder with subtle amber impact streak
   this.a.mesh(shot,this.a.rock,0x6e6a5c,0,0,0,.58,.52,.56,'rock');
   this.a.block(shot,c.colors[1],0,.12,.32,.56,.07,.07,'glow');
  }
  shot.visible=false;
  c.projectiles.set(e.index,{...e,shot,color,last:-1});
 }

 seedVolley(c,age){
  for(let wave=0;wave<3;wave++){
   for(let i=0;i<7;i++){
    const a=i*TAU/7+.36*wave;
    const from=CATAPULT_FINALE_RELEASES[wave]+i*.033;
    const until=CATAPULT_FINALE_LANDINGS[wave]+i*.047;
    if(until<age)continue;
    const end={x:c.focus.x+Math.cos(a)*(2.25-.45*wave),lane:clampBoardLane(c.focus.lane+Math.sin(a)*(3.1-.59*wave))};
    this.launch(c,{index:'volley'+wave+'-'+i,cue:wave===0?'stoneLow':'stoneHigh',rig:wave,end,from,until,
     arc:[1.35,2.2,3.1][wave],small:wave<2,staged:true});
   }
  }
 }

 soundPosition({castId,index},anchor){
  const c=this.casts.get(castId);
  if(!c)return;
  const point=anchor==='launch'?c.projectiles.get(index)?.origin??c.muzzle:
   anchor==='span'?c.props.spans[index]?.contact:
   anchor==='catapult'?index===3?c.props.chiefOrigin:c.projectiles.get('volley'+index+'-0')?.origin:null;
  if(point)return {x:point.x,lane:laneAtZ(point.z)};
 }

 impact(c,e,now){
  const strong=e.index===c.spec.hits.length-1,end=strong&&c.star>=3;
  const cue=e.cue??'ground';
  const contact=c.kind===GIANT&&cue.startsWith('hammer')?c.props.contact:
   c.kind===LADDER&&(cue==='bridgeDrop'||cue==='setLadder'||cue==='ladderSweep')?c.props.spans[0].contact:null;
  const x=contact?.x??e.x,lane=contact?laneAtZ(contact.z):e.lane;
  const isRanged=c.kind===CATAPULT||c.kind===MECH;
  const count=(end?82:42)+(c.star-1)*10;
  const arches=(c.kind===PINK||c.kind===LADDER)&&!cue.includes('bridge');
  if(e.sites){
   for(const [key,projectile] of c.projectiles){
    if(projectile.parentIndex!==e.index)continue;
    projectile.shot.removeFromParent();c.projectiles.delete(key);
   }
   for(const site of e.sites){
    this.spray(c.kind,site.x,site.lane,now,site.intercepted?24:count,
     {height:site.intercepted?1.14:.19,power:site.intercepted?.62:1.33});
    if(!site.intercepted)this.ring(c,site.x,site.lane,now,end?2.15:1.14,end?.73:.50,cue);
   }
   return;
  }
  if(e.intercepted){
   this.spray(c.kind,x,lane,now,24,{height:1.15,power:.63,form:'strike',tint:0xbae8ac});
   const intercepted=c.projectiles.get(e.index);
   intercepted?.shot.removeFromParent();c.projectiles.delete(e.index);
   return;
  }
  if(arches||c.kind===ARCADE||c.kind===MECH&&!c.projectiles.has(e.index)&&!e.sites)
   this.contactTrail(c,e,now);
  // 2★ Mech steam cloud when hot cannon hits chilled column!
  if(c.kind===MECH&&c.star===2&&cue==='fireOrb'){
   this.spray(MECH,x,lane,now,42,{height:.45,power:1.25,spread:.65,tint:0xdff7ff});
  }
  this.spray(c.kind,x,lane,now,count,{height:contact?.y??(arches?.60:c.kind===ARCADE?.45:.21),power:end?1.45:.95,
   form:arches?'sweep':'strike',direction:c.direction,tint:cue==='iceRound'||cue==='coldSpray'?0x88e8ff:undefined});
  this.ring(c,x,lane,now,end?1.88:.78+(.14*c.star),end?.70:.44,arches?'slash':cue);
  if(c.star>=3&&!isRanged)for(const row of c.rows){
   if(row===lane)continue;
   this.spray(c.kind,x,row,now,end?24:14,{height:.44,form:'sweep',direction:c.direction});
  }
  if(c.kind===ARCADE&&cue.startsWith('record')){
   const step=arcadeCues[cue]??0;
   for(let i=0;i<(c.star>=3?2:1);i++)this.copyGhost(c,{
    x:e.x-c.direction*(.40+step*.46+i*.38),lane:e.lane+(c.star>=3?(i?1:-1):0)*.72,cue},now);
  }
  if(isRanged){
   const projectile=c.projectiles.get(e.index);
   if(projectile){projectile.shot.removeFromParent();c.projectiles.delete(e.index);}
  }
 }

 event(e){
  if(!e.type.startsWith('roster'))return;
  if(e.type==='rosterStart'){this.make(e);return;}
  const c=this.casts.get(e.castId);
  if(!c)return;
  const now=e.at;
  if(e.type==='rosterCancel'||e.type==='rosterEnd'){this.removeCast(c);return;}
  if(e.type==='rosterLaunch'){this.launch(c,e);return;}
  if(e.type==='rosterImpact'){c.impacts.push(e);return;}
  if(e.type==='rosterContact'){
   this.spray(c.kind,e.x,e.lane,now,c.star<3?18:24,{height:.56,spread:.42,power:.58,form:'shatter'});
   return;
  }
  if(e.type==='rosterGroundHit'){
   this.ring(c,e.x,e.lane,now,2.85,.91);
   this.spray(c.kind,e.x,e.lane,now,176,{height:.30,power:1.75,spread:.78,form:'front',direction:c.direction});
   if(c.kind===MECH||c.kind===GIANT)for(const [index,row] of c.rows.entries()){
    const at=now+index*(c.kind===MECH?.049:.12);
    const x=e.x+(c.kind===MECH?(index%2===0?.94:-1.24):c.direction*(index-.65)*.91);
    this.column(c,x,row,at,index);
    this.ring(c,x,row,at,1.35,.65);
    this.spray(c.kind,x,row,at,58,{height:.24,power:.92,form:'front',direction:c.direction});
   }
   return;
  }
  if(e.type===ROSTER_VERDICT){
   c.finaleAt=now;
   this.ring(c,e.x,e.lane,now,c.spec.all?6.2:4.6,.83,c.kind===ARCADE?'frameJoin':'ground');
   this.ring(c,e.x,e.lane,now+.10,c.spec.all?5.6:4.0,1.02);
   for(const [i,row] of e.rows.entries()){
    const stamp=now+i*.058;
    const x=c.spec.all?e.x+(i%2===0?-.86:1.04):e.x;
    this.ring(c,x,row,stamp,c.spec.all?2.8:1.8,.68);
    this.spray(c.kind,x,row,stamp,c.kind===MECH?74:60,{height:.18,power:1.12,spread:.74,form:'front',direction:c.direction});
   }
   for(const t of e.targets){
    const height=this.world.actors.entries.get(t.id)?.height??1;
    this.scatterSilhouette(c,t,now);
    this.spray(c.kind,t.x,t.lane,now+.06,25,{height:height*.46,spread:height*.66,power:1.15,form:'shatter'});
   }
  }
 }

 update(b,events=[]){
  const now=b.time;
  const starts=new Set(events.filter(e=>e.type==='rosterStart').map(e=>e.castId));
  const casters=new Map();
  for(const u of b.units){
   const cast=u.rosterCast;
   if(!cast)continue;
   casters.set(cast.id,u);
   if(!this.casts.has(cast.id)&&!starts.has(cast.id))
    this.make(rosterStageCue(cast),{age:now-cast.start,committed:cast.committed});
  }
  for(const event of events)this.event(event);
  for(const c of this.casts.values()){
   const u=casters.get(c.castId);
   if(!u){this.removeCast(c);continue;}
   const state=u.rosterCast;
   if(state.committed&&c.finaleAt===undefined)c.finaleAt=c.at+c.spec.verdict;
   const age=now-c.at;
   const hold=c.spec.hold??Infinity;
   const lockPulse=Math.min(hold,age)+Math.max(0,age-hold-ROSTER_HOLD);
   const active=Math.min(1,age*3.1)*Math.min(1,(c.spec.duration-age)*3.1);
   c.field.material.uniforms.strength.value=(c.star===5?.55:.42)*active*(this.world.reduced?.68:1)*this.world.flashScale;
   c.field.material.uniforms.age.value=lockPulse;
   for(const mark of c.locks){
    mark.material.uniforms.age.value=lockPulse;
    mark.material.uniforms.strength.value=(c.finaleAt===undefined?.74*active:Math.max(0,.38-(now-c.finaleAt)*2))*this.world.flashScale;
   }
   if(c.star===5&&c.finaleAt===undefined)for(const target of c.targets)this.captureSilhouette(c,target);
   if(c.hand&&!actorSocket(this.world,c.id,c.kind,'hand',c.hand))c.hand.set(u.x,.7,laneZ(u.lane));
   if(c.muzzle&&!actorSocket(this.world,c.id,c.kind,'muzzle',c.muzzle))c.muzzle.set(u.x,.75,laneZ(u.lane));
   for(const shot of state.projectiles){
    if(shot.resolved||age+1e-8<shot.from)continue;
    if(shot.sites){
     for(const cue of rosterLaunchCues(state,shot))this.launch(c,cue);
    }else this.launch(c,shot);
   }
   for(const p of c.projectiles.values()){
    if(age+1e-8<p.from)continue;
    if(p.origin){
     if(c.kind===MECH&&age<=p.from+1e-8)p.origin.copy(c.muzzle);
     continue;
    }
    p.origin=p.bounce?new T.Vector3(p.start.x,.13,laneZ(p.start.lane)):
     c.kind===CATAPULT?catapultOrigin(c,p.rig??0,p.from,new T.Vector3()):c.muzzle.clone();
   }
   const poseAge=inRosterHold(c.spec,age)?hold:age;
   ROSTER_PROPS[c.kind][1](this.a,c,c.props,poseAge);
   for(const event of c.impacts)this.impact(c,event,event.at);
   c.impacts.length=0;
   if(c.kind===LADDER&&c.star===5)for(const span of c.props.spans){
    if(span.landed||age+1e-8<span.landing)continue;
    span.landed=true;
    const {x,y,z}=span.contact,lane=laneAtZ(z),at=c.at+span.landing;
    this.ring(c,x,lane,at,.86,.56);
    this.spray(c.kind,x,lane,at,30,{height:y,power:.96,spread:.38,form:'front',direction:c.direction});
   }
   if(c.kind===CATAPULT&&c.star===5&&age>CATAPULT_FINALE_RELEASES.at(-1)&&age<c.spec.impact&&age>(c.chiefTrail??0)+.048){
    const stone=c.props.chief.position;
    this.spray(c.kind,stone.x,c.focus.lane,now,19,{height:stone.y,spread:.82,power:.60,direction:-c.direction,tint:0xee973d});
    c.chiefTrail=age;
   }
   for(const [index,p] of c.projectiles){
    p.shot.visible=age+1e-8>=p.from;
    if(!p.shot.visible)continue;
    const f=progress(age,p.from,p.until);
    if(f>=1||!p.staged&&state.projectiles.some(shot=>shot.index===(p.parentIndex??index)&&shot.resolved)){
     p.shot.removeFromParent();c.projectiles.delete(index);
     if(p.staged)this.impact(c,{x:p.end.x,lane:p.end.lane,cue:p.cue,index:-1},now);
     continue;
    }
    const {x:ox,y:oy,z:oz}=p.origin;
    const x=T.MathUtils.lerp(ox,p.end.x,f),z=T.MathUtils.lerp(oz,laneZ(p.end.lane),f);
    const y=T.MathUtils.lerp(oy,.16,f)+Math.sin(f*PI)*p.arc;
    p.shot.position.set(x,y,z);
    p.shot.rotation.set(f*7,c.direction*f*5.6,f*8);
    // Squash-on-bounce compression for Catapult 3★ bouncing boulders!
    const bounceSquash=p.bounce&&(f<.12||f>.88)?1-.28*Math.sin(Math.min(f,1-f)/.12*PI):1;
    const baseS=p.small?.30:p.cue==='stoneLow'?.36:p.cue==='chiefStone'?.72:.52;
    p.shot.scale.set(baseS/Math.sqrt(bounceSquash),baseS*bounceSquash,baseS/Math.sqrt(bounceSquash));
    if(f>0&&age>p.last+.052&&this.detail>.20){
     this.spray(c.kind,x,laneAtZ(z),now,8,{height:y,spread:.20,power:.22,tint:p.color});
     p.last=age;
    }
   }
   const stamps=waves[c.kind];
   while(c.star===5&&stamps?.[c.wave]?.[0]<=poseAge){
    const [at,weight]=stamps[c.wave++];
    for(const [i,row] of c.rows.entries()){
     const offset=(row-c.lane)*.135;
     const x=c.focus.x+c.direction*(c.wave%3-1)*weight*.72+offset;
     this.spray(c.kind,x,row,c.at+at,Math.round(28*weight),{height:.24+weight*.22,spread:.56,
      power:weight*.72,form:'sweep',direction:c.direction});
     if(i%2===0)this.ring(c,x,row,c.at+at,weight,.63+.12*weight);
     if(c.kind===ARCADE)this.copyGhost(c,{x,lane:row,cue:['recordCyan','recordPink','recordGold'][c.wave%3]},now);
    }
   }
   // Retro Pixel Zombie afterimages collapse horizontally into thin CRT scanlines as they fade!
   for(const ghost of c.ghosts){
    const q=Math.min(1,(now-ghost.at)/.62);
    ghost.material.opacity=.74*(1-q);
    if(q>.62){
     const fold=(q-.62)/.38;
     ghost.node.scale.set(ghost.baseScale.x*(1+fold*1.4),ghost.baseScale.y*Math.max(.04,1-fold*.96),1);
    }
   }
   c.ghosts=c.ghosts.filter(ghost=>{
    if(ghost.material.opacity>0)return true;
    ghost.node.removeFromParent();ghost.node.geometry.dispose();ghost.material.dispose();return false;
   });
  }
  this.frags=this.frags.filter(f=>{
   const t=(now-f.from)/f.life;
   f.root.visible=t>=0;
   if(t>=1){this.removeFrag(f);return false;}
   if(t<0)return true;
   if(f.ribbon){
    f.ribbon.mat.uniforms.alpha.value=(1-t)**1.25*this.world.flashScale;
    return true;
   }
   if(f.pieces){
    const flight=(t+.04)*f.life;
    const strength=this.world.reduced?.56:1;
    const up=new T.Vector3(0,1,0).applyQuaternion(this.world.camera.quaternion);
    const across=new T.Vector3(1,0,0).applyQuaternion(this.world.camera.quaternion);
    for(const {piece,x,y,dx,dy,spin} of f.pieces){
     const driftX=f.arcade?dx*flight*strength*(t>.35?2.4:1):dx*flight*strength;
     piece.position.set(f.source.x+driftX,f.source.y+dy*flight*strength-4*flight*flight,f.source.z);
     piece.position.addScaledVector(across,x*f.source.width).addScaledVector(up,y*f.source.height);
     piece.quaternion.copy(this.world.camera.quaternion);
     piece.rotateZ(spin*flight*strength);
    }
    f.mats[0].opacity=Math.min(1,2.2*(1-t));
    return true;
   }
   if(f.columns){
    const grow=Math.min(1,t*5.7);
    for(const [i,column] of f.columns.entries()){
     const y=f.size*grow*(1-i*.15)*(this.world.reduced?.63:1);
     column.scale.set(.29+i*.15+t*.19,y*.56,1);
     column.position.y=y*.56;
     column.material.uniforms.age.value=t;
     column.material.uniforms.strength.value=(1-t)**1.25*(this.world.reduced?.30:.58)*this.world.flashScale;
    }
    return true;
   }
   if(f.cue==='pixelFlash'){
    f.flare.scale.setScalar(.3+f.size*Math.sqrt(t));
    f.flare.material.uniforms.age.value=t*2;
    f.flare.material.uniforms.strength.value=(1-t)*.65*this.world.flashScale;
    for(const bar of f.bars){
     bar.scale.x=f.size*(.6+t*1.2);
     bar.material.opacity=(1-t)**1.2*this.world.flashScale;
    }
    return true;
   }
   if(f.cue==='crescent'){
    f.flare.scale.setScalar(.25+f.size*Math.sqrt(t));
    f.flare.material.uniforms.age.value=t*1.5;
    f.flare.material.uniforms.strength.value=(1-t)*.48*this.world.flashScale;
    f.slash.material.uniforms.p.value=t*1.22;
    f.slash.material.uniforms.alpha.value=(1-t)**1.15*this.world.flashScale;
    return true;
   }
   const scale=.14+f.size*Math.sqrt(t);
   f.flare.scale.set(scale*1.22,scale*.78,1);
   f.flare.material.uniforms.age.value=t*1.25;
   f.flare.material.uniforms.strength.value=(1-t)*.56*this.world.flashScale;
   for(const [i,node] of (f.lines??[]).entries()){
    node.scale.set(scale*(1-i*.11),scale*(.82-i*.05),1);
    node.position.y=.04+i*.10*(1-t);
    node.rotation.z+=this.world.reduced?0:.025*(i%2?-1:1);
    node.material.opacity=(1-t)**1.25*(i===0?.78:.42)*this.world.flashScale;
   }
   return true;
  });
  for(const pool of [this.sparks,this.debris,this.dust,this.pixels])pool.update(now);
 }
 clear(){
  for(const c of this.casts.values())this.removeCast(c);
  for(const f of this.frags)this.removeFrag(f);
  this.frags.length=0;
  for(const pool of [this.sparks,this.debris,this.dust,this.pixels])pool.clear();
 }
 dispose(){this.clear();this.slashGeo.dispose();this.a.dispose();for(const pool of [this.sparks,this.debris,this.dust,this.pixels])pool.dispose();}
}
