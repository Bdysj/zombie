import * as T from './three.js';
import {RULES,laneZ} from './config.js';
import {clampBoardLane} from './board-occupancy.js';
import {PINK,ARCADE,LADDER,CATAPULT,GIANT,MECH,ROSTER_HOLD,CATAPULT_FINALE_RELEASES,LADDER_FINALE_LANDINGS,MECH_FINALE_PINS} from './final-roster-cards.js';

export const ROSTER_PALETTES={
 [PINK]:[0xfb3b8c,0xffb7df,0xfff3fb,0x6e1a4a],
 [ARCADE]:[0x3df0ff,0xff4694,0xffd058,0x24194d],
 [LADDER]:[0xffa640,0xffe49e,0xf4f4ec,0x5a4534],
 [CATAPULT]:[0xf0933b,0xffd79e,0xfff0d4,0x495334],
 [GIANT]:[0xd4833b,0xffbf66,0xffe5b4,0x463a32],
 [MECH]:[0xff7a29,0x52d4ff,0xfff4de,0x364359]
};
export const progress=(age,from,to)=>T.MathUtils.clamp((age-from)/(to-from),0,1);
const smooth=(age,start,end)=>{const f=progress(age,start,end);return f*f*(3-2*f);};
const ease=(age,start,end)=>progress(age,start,end)**2.35;
const PI=Math.PI,TAU=PI*2;

const shaderVertex=`varying vec2 tex;
void main(){tex=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

// Custom organic radial ground decal: tectonic cracks (0), flowing silk weave (1), pixel bracket (2), calibration reticle (3), rivet seal (4), cryo-thermal grid (5)
const fieldShader=`varying vec2 tex;uniform vec3 tint;uniform float strength;uniform float age;uniform float style;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 f=fract(p);f=f*f*(3.-2.*f);vec2 i=floor(p);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){
 vec2 p=tex*2.-1.;float r=length(p);float a=atan(p.y,p.x);float n=noise(p*5.+age*.22);
 float mask=pow(max(0.,1.-smoothstep(.18,.98,r+(n-.5)*.22)),1.5);
 float alpha=0.;vec3 col=tint;
 if(style<.5){
  // Tectonic cracks & dust ring
  float crack=pow(max(0.,1.-abs(sin(a*7.+sin(r*13.+a*2.)*.65+n*1.5))),14.);
  float wave=exp(-abs(r-fract(age*.75))*14.)*.45;
  alpha=mask*(.18+crack*.75+wave);col=tint*(.7+crack*.55);
 }else if(style<1.5){
  // Peach-rose silk & thread knot
  float weave=pow(.5+.5*sin(p.y*34.+sin(p.x*9.-age*3.)*2.2),5.);
  float knot=exp(-abs(r-.52-.07*sin(a*4.+age*2.))*18.);
  alpha=mask*(.15+weave*.38+knot*.78);col=mix(tint,vec3(1.,.88,.96),knot*.7);
 }else if(style<2.5){
  // Crisp arcade pixel corner selection bracket + subtle dithered scan tile
  vec2 q=abs(p);float box=step(.68,max(q.x,q.y))*step(max(q.x,q.y),.92);
  float corner=step(.28,min(q.x,q.y));
  float blink=.70+.30*step(.5,fract(age*4.5));
  float scan=.55+.45*step(.5,fract(tex.y*12.-age*2.));
  float fill=step(max(q.x,q.y),.66)*.16*scan;
  alpha=(box*corner*blink+fill)*1.0;col=mix(tint,vec3(1.),box*corner*.45);
 }else if(style<3.5){
  // Catapult amber calibration reticle + fracture cross
  float ring1=exp(-abs(r-.66)*22.);float ring2=exp(-abs(r-.32)*24.);
  float crossLine=(exp(-abs(p.x)*26.)+exp(-abs(p.y)*26.))*step(r,.85);
  alpha=mask*(.12+ring1*.85+ring2*.65+crossLine*.55);col=mix(tint,vec3(1.,.92,.72),ring1*.6);
 }else if(style<4.5){
  // Ladder rivet construction seal
  float rim=exp(-abs(r-.68)*20.);
  float rivets=pow(max(0.,cos(a*6.)),16.)*exp(-abs(r-.68)*12.);
  alpha=mask*(.14+rim*.62+rivets*.9);col=mix(tint,vec3(1.,.95,.76),rivets*.8);
 }else{
  // Mech cryo-thermal energy grid
  vec2 grid=abs(fract(p*4.-.5)-.5);float line=exp(-min(grid.x,grid.y)*24.);
  float pulse=.55+.45*sin(r*18.-age*9.);
  alpha=mask*(.16+line*.65*pulse);col=mix(tint,vec3(.75,.95,1.),line*.5);
 }
 gl_FragColor=vec4(col,clamp(alpha*strength,0.,1.));
}`;

// Flowing translucent silk curtain / arcade CRT scroll screen / plasma column
const scanShader=`varying vec2 tex;uniform vec3 tint;uniform float strength;uniform float age;
void main(){
 vec2 p=tex*2.-1.;
 float edge=(1.-smoothstep(.68,1.,abs(p.x)))*(1.-smoothstep(.72,1.,abs(p.y)));
 float scan=step(.44,fract(tex.y*28.-age*2.8));
 float bar=exp(-abs(tex.y-fract(age*.65))*10.);
 float grid=step(.86,fract(tex.x*10.))*step(.4,fract(tex.y*10.));
 float border=step(.84,abs(p.x));
 float a=edge*(.22+.32*scan+.58*bar+.25*grid)+border*.85;
 gl_FragColor=vec4(mix(tint,vec3(1.),bar*.5+border*.35),clamp(a*strength,0.,1.));
}`;

const silkCurtainShader=`varying vec2 tex;uniform vec3 tint;uniform float strength;uniform float age;
void main(){
 vec2 p=tex*2.-1.;
 float edge=(1.-smoothstep(.52,1.,abs(p.x)))*(1.-smoothstep(.42,1.,abs(p.y)));
 float fold=.5+.5*sin(tex.x*16.+sin(tex.y*8.-age*3.2)*1.6-age*2.4);
 float hem=exp(-abs(abs(p.y)-.74)*14.);
 float sheen=pow(fold,3.5);
 vec3 col=mix(tint,vec3(1.,.92,.97),sheen*.55+hem*.75);
 gl_FragColor=vec4(col,edge*(.14+sheen*.34+hem*.55)*strength);
}`;

const columnShader=`varying vec2 tex;uniform vec3 tint;uniform float strength;uniform float age;
void main(){
 vec2 p=tex*2.-1.;float rim=pow(max(0.,1.-abs(p.x)),2.6);
 float taper=pow(max(0.,1.-tex.y),.70);
 float wave=.65+.35*sin(p.y*28.-age*20.+p.x*5.);
 gl_FragColor=vec4(mix(tint,vec3(1.),rim*.42),rim*taper*wave*strength);
}`;

// Custom curved silk ribbon strip with silver metallic edge sheen
function buildRibbonGeo(segs=14){
 const g=new T.BufferGeometry();
 const pos=new Float32Array((segs+1)*2*3);
 const uvs=new Float32Array((segs+1)*2*2);
 const idx=[];
 for(let i=0;i<=segs;i++){
  const u=i/segs;
  uvs[i*4]=u;uvs[i*4+1]=0;uvs[i*4+2]=u;uvs[i*4+3]=1;
  if(i<segs){const k=i*2;idx.push(k,k+1,k+2,k+2,k+1,k+3);}
 }
 g.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
 g.setAttribute('uv',new T.BufferAttribute(uvs,2));
 g.setIndex(idx);
 return {g,segs};
}

export class SilkRibbon{
 constructor(parent,color,edgeColor=0xffffff,segs=14){
  const {g}=buildRibbonGeo(segs);
  this.segs=segs;
  this.mat=new T.ShaderMaterial({
   uniforms:{tint:{value:new T.Color(color)},edge:{value:new T.Color(edgeColor)},alpha:{value:0},age:{value:0}},
   vertexShader:shaderVertex,
   fragmentShader:`varying vec2 tex;uniform vec3 tint,edge;uniform float alpha,age;
    void main(){
     float rim=pow(abs(tex.y*2.-1.),3.2);
     float end=sin(tex.x*3.14159);
     float shimmer=.75+.25*sin(tex.x*22.-age*12.);
     vec3 col=mix(tint,edge,rim*.85);
     gl_FragColor=vec4(col*shimmer,alpha*pow(end,.45)*(.58+.42*rim));
    }`,
   transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false
  });
  this.mesh=new T.Mesh(g,this.mat);
  this.mesh.frustumCulled=false;this.mesh.userData.ownMaterial=true;this.mesh.userData.ownGeo=true;
  parent.add(this.mesh);
  this.a=new T.Vector3();this.b=new T.Vector3();this.side=new T.Vector3();
 }
 update(pts,width,alpha,age){
  this.mesh.visible=alpha>.005&&pts.length>=2;
  if(!this.mesh.visible)return;
  const pos=this.mesh.geometry.attributes.position;
  const n=Math.min(this.segs+1,pts.length);
  for(let i=0;i<n;i++){
   const p=pts[i],prev=pts[Math.max(0,i-1)],next=pts[Math.min(n-1,i+1)];
   this.a.subVectors(next,prev);
   this.side.set(-this.a.z,.18,this.a.x).normalize();
   const taper=Math.sin(i/(n-1)*PI),w=width*(.35+.65*taper);
   pos.setXYZ(i*2,p.x+this.side.x*w,p.y+this.side.y*w,p.z+this.side.z*w);
   pos.setXYZ(i*2+1,p.x-this.side.x*w,p.y-this.side.y*w,p.z-this.side.z*w);
  }
  pos.needsUpdate=true;
  this.mesh.geometry.setDrawRange(0,(n-1)*6);
  this.mat.uniforms.alpha.value=alpha;
  this.mat.uniforms.age.value=age;
 }
}

// Sculpted curved scissor blade geometry (elegant tapered shear blade with pointed tip)
function shearBladeGeo(){
 const s=new T.Shape();
 s.moveTo(.16,-.06);
 s.quadraticCurveTo(-.75,-.16,-2.28,-.02);
 s.lineTo(-2.46,.04);
 s.quadraticCurveTo(-1.15,.22,.16,.11);
 s.closePath();
 const g=new T.ExtrudeGeometry(s,{depth:.065,bevelEnabled:true,bevelThickness:.022,bevelSize:.024,bevelSegments:1,curveSegments:8});
 g.translate(0,0,-.032);
 return g;
}

// Sculpted beveled basalt monolith weapon for Gargantuar
function monolithGeo(){
 const g=new T.CylinderGeometry(.34,.42,1.65,6,3);
 const pos=g.attributes.position;
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
  const bump=1+Math.sin(y*7+x*5)*.11+Math.cos(z*9-y*4)*.07;
  pos.setXYZ(i,x*bump*1.08,y,z*bump*.88);
 }
 g.computeVertexNormals();
 return g;
}

// Sculpted layered tectonic earth-and-turf wedge for Gargantuar cliffs
function tectonicWedgeGeo(seed){
 const g=new T.BoxGeometry(1.18,.74,.78,3,3,2);
 const pos=g.attributes.position;
 const colors=new Float32Array(pos.count*3);
 const turf=new T.Color(0x528842),soil=new T.Color(0x5b4232),rock=new T.Color(0x3a3638),seam=new T.Color(0xe69442);
 const c=new T.Color();
 for(let i=0;i<pos.count;i++){
  let x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
  const n=Math.sin(x*5.1+seed)*Math.cos(z*6.3+seed*.7);
  const taper=y>0?.86:1.08;
  x*=taper;z*=taper;
  y+=n*.11+(x>0?.06:-.05);
  pos.setXYZ(i,x,y,z);
  if(y>.22)c.copy(turf);
  else if(y>-.02)c.copy(soil);
  else c.copy(Math.abs(n)>.58?seam:rock);
  colors[i*3]=c.r;colors[i*3+1]=c.g;colors[i*3+2]=c.b;
 }
 g.setAttribute('color',new T.BufferAttribute(colors,3));
 g.computeVertexNormals();
 return g;
}

export class RosterGeometry{
 constructor(world){
  this.world=world;
  this.box=new T.BoxGeometry(1,1,1);
  this.rock=new T.DodecahedronGeometry(.62,0);
  this.bar=new T.CylinderGeometry(.042,.042,1,7);
  this.hub=new T.CylinderGeometry(.5,.5,1,16);
  this.hook=new T.TorusGeometry(.5,.075,8,26);
  this.half=new T.TorusGeometry(1,.028,5,36,Math.PI*1.45);
  this.sphere=new T.IcosahedronGeometry(.56,2);
  this.ground=new T.PlaneGeometry(2,2);
  this.decal=new T.PlaneGeometry(2,2,14,8);
  this.shear=shearBladeGeo();
  this.monolith=monolithGeo();
  this.wedges=[tectonicWedgeGeo(1.3),tectonicWedgeGeo(3.7),tectonicWedgeGeo(6.1)];
  this.axis=new T.Vector3(0,1,0);
  this.vector=new T.Vector3();
  this.materials=new Map();
 }
 material(color,style='metal'){
  const name=style+color;
  if(!this.materials.has(name)){
   const mat=style==='glow'?new T.MeshBasicMaterial({color,toneMapped:false}):
    style==='vertex'?new T.MeshStandardMaterial({vertexColors:true,roughness:.84,metalness:.06,emissive:0x331d0c,emissiveIntensity:.14}):
    style==='wood'?new T.MeshStandardMaterial({color,roughness:.76,metalness:.08,emissive:color,emissiveIntensity:.07}):
    new T.MeshStandardMaterial({color,roughness:style==='rock'?.82:.26,metalness:style==='rock'?.08:.76,
     emissive:color,emissiveIntensity:style==='rock'?.07:.24});
   this.materials.set(name,mat);
  }
  return this.materials.get(name);
 }
 mesh(parent,geo,color,x=0,y=0,z=0,sx=1,sy=sx,sz=sx,style='metal'){
  const o=new T.Mesh(geo,this.material(color,style));
  o.position.set(x,y,z);o.scale.set(sx,sy,sz);parent.add(o);
  if(style==='glow')this.world.bloom.mark(o);
  return o;
 }
 block(parent,color,x,y,z,sx,sy,sz,style){
  return this.mesh(parent,this.box,color,x,y,z,sx,sy,sz,style);
 }
 beam(parent,color,thickness=1,style='metal'){
  const obj=this.mesh(parent,this.bar,color,0,0,0,thickness,1,thickness,style);
  obj.userData.thickness=thickness;
  return obj;
 }
 connect(obj,a,b,scale=1){
  this.vector.subVectors(b,a);
  const len=this.vector.length();
  obj.position.copy(a).addScaledVector(this.vector,.5);
  obj.scale.y=Math.max(.001,len);
  if(len>.0001)obj.quaternion.setFromUnitVectors(this.axis,this.vector.multiplyScalar(1/len));
  const width=obj.userData.thickness*scale;
  obj.scale.x=width;obj.scale.z=width;
 }
 field(parent,color,style=0){
  const s=typeof style==='boolean'?(style?1:0):style;
  const material=new T.ShaderMaterial({uniforms:{tint:{value:new T.Color(color)},strength:{value:0},
   age:{value:0},style:{value:s}},vertexShader:shaderVertex,fragmentShader:fieldShader,
   transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false});
  const ground=new T.Mesh(this.ground,material);
  ground.rotation.x=-PI/2;ground.position.y=.052;
  ground.userData.ownMaterial=true;parent.add(ground);
  return ground;
 }
 banner(parent,color){
  const material=new T.ShaderMaterial({uniforms:{tint:{value:new T.Color(color)},strength:{value:0},age:{value:0}},
   vertexShader:shaderVertex,fragmentShader:silkCurtainShader,
   transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false});
  const obj=new T.Mesh(this.decal,material);
  obj.userData.ownMaterial=true;parent.add(obj);
  return obj;
 }
 screen(parent,color,shader){
  const material=new T.ShaderMaterial({uniforms:{tint:{value:new T.Color(color)},strength:{value:0},age:{value:0}},
   vertexShader:shaderVertex,fragmentShader:shader==='column'?columnShader:scanShader,
   transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false});
  const mesh=new T.Mesh(this.ground,material);
  mesh.userData.ownMaterial=true;
  parent.add(mesh);this.world.bloom.mark(mesh);
  return mesh;
 }
 dispose(){
  for(const g of [this.box,this.rock,this.bar,this.hub,this.hook,this.half,this.sphere,this.ground,this.decal,this.shear,this.monolith,...this.wedges])g.dispose();
  for(const m of this.materials.values())m.dispose();
 }
}

const group=parent=>{const g=new T.Group();parent.add(g);return g;};
const vec=(x,y,z)=>new T.Vector3(x,y,z);
const socket=(parent,x,y,z)=>{const point=new T.Object3D();point.position.set(x,y,z);parent.add(point);return point;};
const groundY=.08;

// Verified pixel coordinates in each sprite's actual source frame dimensions!
// PINK is 98×112 (hands at front x≈34..42, y≈50..82); LADDER/GIANT/MECH are 240×136.
const actorSockets={
 [PINK]:{hand:{idle:[36,76],attack:[[0,34,74],[2,42,50],[4,36,82],[7,36,78]]}},
 [LADDER]:{hand:{idle:[101,68],attack:[[0,101,68],[2,99,52],[4,101,47],[6,89,43],[8,99,47],[11,105,71]]}},
 [GIANT]:{hand:{idle:[122,78],attack:[[0,122,78],[5,105,57],[10,103,44],[16,107,32],[19,105,36],
  [21,98,87],[24,96,87],[27,95,87],[30,106,79],[32,122,78]]}},
 [MECH]:{muzzle:{idle:[96,57],attack:[[0,96,57],[4,90,62],[9,88,65],[14,85,66],[20,85,63],
  [25,85,62],[29,88,59],[34,88,58],[39,96,57]]}}
};

export function actorSocket(world,id,kind,name,out){
 const sprite=world.actors.entries.get(id)?.sprite,frame=sprite?.userData.spriteFrame;
 const track=actorSockets[kind][name];
 if(!sprite)return null;
 let [x,y]=track.idle;
 if(track.attack&&frame?.clip.endsWith('-attack')){
  const index=track.attack.findIndex(([n])=>n>=frame.index);
  const end=index<0?track.attack.length-1:index;
  const [n,ax,ay]=track.attack[Math.max(0,end-1)];
  const [m,bx,by]=track.attack[end];
  const f=n===m?0:progress(frame.index,n,m);
  x=T.MathUtils.lerp(ax,bx,f);y=T.MathUtils.lerp(ay,by,f);
 }
 const meta=frame&&world.actors.meta[frame.clip];
 out.set((x-(meta?.cropX??0))/(frame?.width??240)-.5,1-(y-(meta?.cropY??0))/(frame?.height??136),0);
 return world.scene.worldToLocal(sprite.localToWorld(out));
}

// =========================================================================
// 1. 粉发僵尸 (PINK) — Ornate Spools, Flowing Satin Ribbons, Curved Silver Shears
// =========================================================================
export function buildScissor(a,parent,colors){
 const root=group(parent);
 const hinge=a.mesh(root,a.hub,colors[0],0,.02,0,.28,.11,.28);
 a.mesh(root,a.hook,colors[1],0,.06,0,.32,.32,.32,'glow').rotation.x=PI/2;
 const blades=[-1,1].map(side=>{
  const g=group(root);
  g.rotation.z=side*.55;
  const blade=a.mesh(g,a.shear,colors[2],0,0,0,1,side,1,'metal');
  blade.rotation.y=side*.03;
  // Gleaming razor silver-pink cutting edge
  a.block(g,colors[1],-1.18,side*.045,.038,2.10,.028,.024,'glow');
  // Ornate loop handle
  a.mesh(g,a.hook,colors[0],.56,-side*.12,0,.58,.44,.48);
  return g;
 });
 return {root,hinge,blades};
}

function shuttle(a,parent,colors,tallSpindle=false){
 const node=group(parent);
 if(tallSpindle){
  // Standing corner spindle (5★)
  a.mesh(node,a.hub,0xdbe2f0,0,.48,0,.22,.96,.22,'metal');
  a.mesh(node,a.hub,colors[0],0,.48,0,.30,.56,.30,'glow');
  for(const y of [.08,.88])a.mesh(node,a.hub,0xeef2fa,0,y,0,.44,.07,.44,'metal');
  a.mesh(node,a.hook,colors[1],0,.96,0,.28,.28,.28,'glow').rotation.x=PI/2;
 }else{
  // Silver metallic thread bobbin / flying shuttle
  a.mesh(node,a.hub,colors[0],0,0,0,.22,.44,.22,'glow').rotation.z=PI/2;
  for(const x of [-.22,.22])a.mesh(node,a.hub,0xe6ecf8,x,0,0,.34,.05,.34,'metal').rotation.z=PI/2;
  a.mesh(node,a.rock,0xf6f8ff,-.34,0,0,.28,.12,.12,'metal');
  a.mesh(node,a.rock,0xf6f8ff,.34,0,0,.28,.12,.12,'metal');
 }
 return node;
}

function pinkBuild(a,root,c){
 const colors=c.colors;
 const shuttleCount=c.star===1?0:c.star===2?1:c.star===3?4:c.star===4?6:4;
 const ribbonCount=c.star===1?0:c.star===2?2:c.star===3?4:6;
 return {
  shuttles:Array.from({length:shuttleCount},()=>shuttle(a,root,colors,c.star===5)),
  ribbons:Array.from({length:ribbonCount},(_,i)=>new SilkRibbon(root,i%2?colors[1]:colors[0],0xffffff,14)),
  screens:c.star===5?[a.banner(root,colors[0]),a.banner(root,colors[1])]:[],
  scissors:Array.from({length:c.star===5?2:c.star>=3?1:0},()=>buildScissor(a,root,colors))
 };
}

function pinkUpdate(a,c,p,time){
 const st=c.star,full=st===5,close=full?4.6:st===4?2.7:1.85;
 const cut=full?5.2:st===4?3.32:2.20;
 const draw=smooth(time,.08,full?2.4:.65);
 const retract=smooth(time,cut+.12,c.duration-.06);
 const distance=c.maxX-c.x;
 const width=(c.rows.at(-1)===undefined?0:Math.max(...c.rows)-Math.min(...c.rows))*RULES.laneGap;
 const z=laneZ(c.lane),wave=full?Math.min(time,4.3):time;
 const hand=c.hand;

 if(st===2&&p.shuttles[0]){
  // 2★ 回缎斩: Single grounded spool ahead; ribbon sweeps wide arc out, goes slack, then snaps back low with silver edge!
  const spool=p.shuttles[0];
  const outF=smooth(time,.08,.66),slack=smooth(time,.66,.95)*(1-smooth(time,.95,1.27)),ret=smooth(time,.95,1.27);
  const spX=c.x+distance*.86;
  spool.position.set(spX,.14,z);spool.rotation.set(0,wave*5,PI/2);
  spool.scale.setScalar(.82*smooth(time,.06,.30)*(1-retract));
  const ptsOut=[],ptsBack=[];
  for(let k=0;k<=14;k++){
   const f=k/14,end=hand.clone().lerp(spool.position,f*outF);
   end.y+=Math.sin(f*PI)*(.52*(1-slack)-.22*slack);
   end.z+=Math.sin(f*PI)*.58*(1-ret*.65);
   ptsOut.push(end);
   const back=spool.position.clone().lerp(hand,f*ret);
   back.y=.18+Math.sin(f*PI)*.14;
   back.z-=Math.sin(f*PI)*.30;
   ptsBack.push(back);
  }
  p.ribbons[0].update(ptsOut,.11,.82*(1-ret*.65)*(1-retract),wave);
  p.ribbons[1].update(ptsBack,.075,ret>.02?.95*(1-retract):0,wave*1.6);
  return;
 }

 for(const [i,node] of p.shuttles.entries()){
  const side=i%2?1:-1;
  if(full){
   // 5★ 4 corner standing spindles framing the 3-lane court
   const colShare=i<2?.18:.92;
   const rise=smooth(time,i*.16,.65+i*.16);
   node.position.set(c.x+distance*colShare,.08-(1-rise)*.7,z+side*(width*.54+.45));
   node.rotation.set(0,wave*2.2*side,0);
   node.scale.setScalar(rise*(1-retract)*.92);
  }else{
   const tier=1+(i>>1);
   const swing=Math.sin(wave*5.4+i*1.85);
   const share=.24+.24*tier+swing*.11;
   node.position.set(c.x+distance*share*draw*(1-retract),.24+draw*(.10+.28*tier+Math.max(0,swing)*.16),
    z+side*(width*.46+.36)*draw*(1-retract));
   node.rotation.set(swing*.42,-side*wave*3.2,swing*.45);
   node.scale.setScalar((st===3?.78:.88)*draw*(1-retract));
  }
 }

 const current=p.shuttles.filter(n=>n.scale.x>.03);
 for(const [i,rib] of p.ribbons.entries()){
  if(!current.length||st<3){rib.update([],0,0,wave);continue;}
  const from=i%2===0?hand:current[i%current.length].position;
  const to=current[(i+1+(i%2))%current.length].position;
  const pts=[];
  for(let k=0;k<=14;k++){
   const f=k/14,pt=from.clone().lerp(to,f);
   const arch=Math.sin(f*PI);
   pt.y+=arch*(.22*Math.sin(wave*5.5+i*1.3)+.14*(i%3)-.22*(1-draw));
   pt.z+=arch*.24*Math.cos(wave*4.2+i*1.7);
   pts.push(pt);
  }
  rib.update(pts,full?.095:.082,.78*draw*(1-retract),wave);
 }

 for(const [i,screen] of p.screens.entries()){
  const unfold=smooth(time,1.05+i*.35,2.55+i*.25);
  screen.position.set(c.x+distance*.52,1.18+i*.82,z+(i===0?-.78:.78));
  screen.rotation.set(i===0?-.28:.36,Math.sin(wave*2.2)*.10,i===0?.12:-.12);
  screen.scale.set(Math.max(.1,Math.abs(distance)*(.54+i*.06)*unfold),(.68+i*.12)*unfold,1);
  screen.material.uniforms.age.value=wave;
  screen.material.uniforms.strength.value=(i?.36:.46)*unfold*(1-retract);
 }

 for(const [i,part] of p.scissors.entries()){
  const entrance=smooth(time,full?2.72:close-.25,full?4.25:cut-.14);
  const shear=ease(time,close,cut);
  const side=i===0?-1:1;
  part.root.position.set(c.focus.x+(1-shear)*side*Math.abs(distance)*.34,1.28-entrance*.52,z+side*(1-shear)*.75);
  part.root.rotation.set(-.45+i*.78,i===0?0:PI,-.38*(1-entrance));
  part.root.scale.setScalar(entrance*(full?1.52:1.05)*(1-retract));
  part.blades.forEach((n,j)=>{n.rotation.z=(j===0?-1:1)*(.68*(1-shear)+.03);});
 }
}

// =========================================================================
// 2. 复古像素僵尸 (ARCADE) — Pixel Portals, CRT Parallax Scroll Frames (NO box piles on 1–2★!)
// =========================================================================
function arcadeFrame(a,root,color,accent){
 const node=group(root),bars=[];
 // Sleek retro arcade CRT scroll curtain: angled hologram wall + sweeping floor scan-band so both read boldly from overhead camera!
 const screen=a.screen(node,color,'scan');
 screen.rotation.set(0,PI/2,0);
 const floorBand=a.screen(node,color,'scan');
 floorBand.rotation.set(-PI/2,0,0);
 const topRail=a.block(node,accent,0,1.45,0,.11,.12,2.75,'glow');
 const botRail=a.block(node,color,0,.12,0,.11,.10,2.75,'glow');
 for(let i=0;i<6;i++){
  const side=i<3?-1:1,row=i%3;
  bars.push(a.block(node,i%2?color:accent,0,.32+row*.44,side*1.36,.12,.22,.14,'glow'));
 }
 return {node,screen,floorBand,topRail,botRail,bars};
}

function arcadeBuild(a,root,c){
 // 1★–3★ use sprite channel clones & pixel sparks (no giant hovering block piles!); 4★ uses twin portals; 5★ uses dual parallax CRT scroll curtains.
 const count=c.star>=4?2:0;
 const frames=Array.from({length:count},(_,i)=>arcadeFrame(a,root,c.colors[i],c.colors[2]));
 return {frames};
}

function arcadeUpdate(a,c,p,time){
 if(!p.frames.length)return;
 const full=c.star===5,cut=full?5.1:3.06;
 const clock=full?Math.min(time,4.2)+Math.max(0,time-4.5):time;
 const z=laneZ(c.lane),span=c.maxX-c.x;
 for(const [i,f] of p.frames.entries()){
  const enter=full?smooth(clock,.95,2.45):smooth(clock,.75,1.25);
  const align=smooth(time,full?4.50:2.70,cut);
  const fade=1-smooth(time,cut+.12,c.duration);
  const side=i===0?-1:1;
  if(full){
   // Red scroll advances from front, cyan scroll sweeps back from far side, aligning cleanly at focus!
   const startX=i===0?c.x+span*.12:c.x+span*.92;
   const sweepX=T.MathUtils.lerp(startX,c.focus.x+side*(1-align)*2.1,enter);
   f.node.position.set(T.MathUtils.lerp(sweepX,c.focus.x,align),i===0?.08:.26,z);
   f.screen.scale.set(2.65,1.02,1);
   f.screen.position.set(0,.78,0);
   f.screen.rotation.set(0,PI/2,side*.32);
   f.floorBand.scale.set(1.15,2.75,1);
   f.floorBand.position.set(-side*.58,.08,0);
  }else{
   // 4★ Twin blue & orange pixel portals facing each other across the lane
   f.node.position.set(c.focus.x+side*(1.85-align*1.45),.08,z+side*.42*(1-align));
   f.screen.scale.set(1.65,.78,1);
   f.screen.position.set(0,.76,0);
   f.screen.rotation.set(0,PI/2,side*.28);
   f.floorBand.scale.set(.75,1.65,1);
   f.floorBand.position.set(-side*.36,.06,0);
  }
  f.node.scale.setScalar(Math.max(.001,enter*fade));
  f.screen.material.uniforms.age.value=clock;
  f.screen.material.uniforms.strength.value=(full?.78:.64)*enter*fade;
  f.floorBand.material.uniforms.age.value=clock*1.2;
  f.floorBand.material.uniforms.strength.value=(full?.58:.45)*enter*fade;
  // Stepped pixel border flicker
  const stepBeat=Math.floor(clock*10);
  f.bars.forEach((b,j)=>{b.visible=(j+stepBeat)%5!==0||align>.8;});
 }
}

// =========================================================================
// 3. 扶梯僵尸 (LADDER) — Weathered Wood & Galvanized Steel Truss Bridges + Amber Beacons
// =========================================================================
function ladder(a,root,colors,rungs){
 const node=group(root),length=rungs*.36;
 // Galvanized steel rails + weathered wood rungs + amber construction beacons
 for(const side of [-1,1]){
  a.block(node,0x8b959e,0,.02,side*.36,length,.095,.09,'metal');
  a.block(node,0x49535c,0,-.025,side*.36,length*.96,.035,.11,'metal');
 }
 for(let j=0;j<rungs;j++){
  const x=(j+.5)*.36-length/2;
  a.block(node,0xa67c52,x,0,0,.09,.075,.72,'wood');
  // Diagonal steel cross-brace between pairs of rungs for truss bridge look
  if(j%2===0&&j+1<rungs){
   const brace=a.block(node,0x737e88,x+.18,.01,0,.38,.032,.04,'metal');
   brace.rotation.y=.65;
  }
  if(j===0||j===rungs-1)for(const side of [-1,1]){
   a.mesh(node,a.sphere,colors[0],x,.10,side*.36,.075,.075,.075,'glow');
  }
 }
 for(const x of [-length/2,length/2]){
  a.mesh(node,a.hook,0xbac4cc,x,.08,0,.30,.24,.28,'metal');
 }
 const feet=[socket(node,-length/2,-.035,0),socket(node,length/2,-.035,0)];
 return {node,feet,ends:[vec(),vec()],contact:vec()};
}

function ladderBuild(a,root,c){
 const full=c.star===5,colors=c.colors;
 const lanes=full&&c.rows.length>3?[c.rows[0],...c.rows.slice(-2)]:c.rows;
 const spans=Array.from({length:full?lanes.length*3:c.star>=3?lanes.length:1},(_,i)=>ladder(a,root,colors,full?7:5+i%2));
 if(full)spans.forEach((span,i)=>{span.landing=LADDER_FINALE_LANDINGS[i%3];});
 const posts=full?spans.map(()=>a.beam(root,0x646e78,2.2,'metal')):[];
 const cables=full?posts.map(()=>a.beam(root,colors[0],.58,'glow')):[];
 return {spans,posts,cables,lanes,inset:Math.max(0,1.65-Math.min(...lanes))};
}

function ladderUpdate(a,c,p,time){
 const full=c.star===5,span=c.maxX-c.x;
 for(const [i,{node:bridge,feet,ends,contact,landing:bridgeLanding}] of p.spans.entries()){
  const lane=full?p.lanes[Math.floor(i/3)]:p.lanes[i%p.lanes.length],depth=full?i%3:i;
  const stage=full?depth*.29+Math.abs(lane-c.lane)*.09:depth*.12;
  const open=smooth(time,full?.86+stage:.08+stage,full?2.0+stage:.65+stage);
  const landing=bridgeLanding??(c.star>=3?c.spec.hits.at(-1).at+stage*.10:c.spec.hits[0].at);
  const fall=ease(time,full?4.8+depth*.18:c.star===4?2.62+stage*.22:c.star===3?1.90+stage:.22,landing);
  const fade=full?smooth(time,5.92+(2-depth)*.12,6.63):smooth(time,c.duration-.40,c.duration-.05);
  const distance=full?(depth+.5)/3:c.star>=3?.36+.13*depth:.15;
  const z=laneZ(full?lane+p.inset*(1-fall):lane);
  bridge.position.set(T.MathUtils.lerp(c.hand.x,c.x+span*distance,open*(1-fade)),
   T.MathUtils.lerp(c.hand.y,.14+(full?1.38:1.22)*(1-fall),open*(1-fade)),
   T.MathUtils.lerp(c.hand.z,z,open*(1-fade)));
  const vault=c.star===2?Math.sin(PI*progress(time,.48,1.19)):0;
  const sweep=c.star===1?Math.sin(PI*progress(time,.26,.78))*.96:0;
  const twist=full?(lane-c.lane)*.06+(.18-depth*.16)*(1-fall):0;
  bridge.rotation.set(twist,(lane-c.lane)*.10+sweep*c.direction,
   c.direction*(.62*(1-open)+((full?.55:.82)-depth*.11)*(1-fall)*open+vault*.32));
  bridge.scale.setScalar((full?.79:c.star>=3?.88:.78)*(1-.82*fade));
  feet.forEach((foot,index)=>c.root.worldToLocal(foot.getWorldPosition(ends[index])));
  const low=ends[ends[0].y<=ends[1].y?0:1];
  const correction=Math.max(0,groundY-low.y)-fall*(1-fade)*Math.max(0,low.y-groundY);
  bridge.position.y+=correction;
  contact.copy(low);contact.y+=correction;
  if(full){
   const x=c.x+span*(depth+.16)/3,y=.14+open*(1-fade)*(1.92-fall*.88);
   a.connect(p.posts[i],vec(x,.08,z),vec(x,y,z));
   const hinge=ends[0].y>ends[1].y?ends[0]:ends[1];
   hinge.y+=correction;
   a.connect(p.cables[i],vec(x,y,z),hinge,.65+fall*.45);
  }
 }
}

// =========================================================================
// 4. 投石车僵尸 (CATAPULT) — Sculpted Siege Counterweight Towers (Hidden frame on 1–3★ so rocks launch from Catapult itself!)
// =========================================================================
function trebuchet(a,root,colors,showFrame){
 const base=group(root);
 const frame=group(base);
 const pivot=group(base);
 frame.visible=showFrame;
 if(showFrame){
  // Dark olive armored timber A-frame + bronze axle + counterweight stone box
  for(const side of [-1,1]){
   const z=side*.38;
   a.block(frame,0x3c4a2e,0,.14,z,1.50,.18,.13,'wood');
   a.mesh(frame,a.hub,0xb87a3d,-.55,.14,z+.06*side,.28,.08,.28,'metal').rotation.x=PI/2;
   a.mesh(frame,a.hub,0xb87a3d,.55,.14,z+.06*side,.28,.08,.28,'metal').rotation.x=PI/2;
   for(const sign of [-1,1]){
    const strut=a.block(frame,0x495a38,sign*.36,.58,z,.12,1.02,.13,'wood');
    strut.rotation.z=sign*.52;
   }
  }
  a.mesh(frame,a.hub,0xc88d42,0,1.04,0,.20,.88,.20,'metal').rotation.x=PI/2;
  a.block(pivot,0x5a4632,.36,0,0,1.48,.13,.14,'wood');
  // Suspended counterweight basket
  a.block(pivot,0x3b4430,-.46,-.16,0,.38,.36,.38,'metal');
  a.mesh(pivot,a.rock,colors[0],-.46,-.06,0,.28,.24,.28,'rock');
  // Throwing scoop cup + amber launch strips
  a.block(pivot,0x8b6b45,1.04,0,0,.40,.10,.42,'wood');
  a.block(pivot,colors[1],1.04,.07,0,.32,.035,.34,'glow');
 }
 pivot.position.set(0,showFrame?1.04:.72,0);
 return {base,frame,pivot,tray:socket(pivot,showFrame?1.04:.18,showFrame?.15:.12,0)};
}

function catapultBuild(a,root,c){
 const showFrame=c.star>=4;
 const rigs=Array.from({length:c.star===5?4:c.star===4?c.rows.length:1},()=>trebuchet(a,root,c.colors,showFrame));
 const chief=c.star===5?group(root):null;
 if(chief){
  // Massive faceted siege boulder with glowing amber fracture veins
  a.mesh(chief,a.rock,0x4a4c44,0,0,0,1.05,.96,1.02,'rock');
  for(const [y,x,z,ry] of [[.20,.40,.20,1.2],[-.14,-.42,-.18,2.4],[.38,.08,-.16,.6]]){
   const seam=a.block(chief,c.colors[0],x,y,z,.09,.12,.68,'glow');
   seam.rotation.set(.3,ry,.4);
  }
 }
 // Calibration reticle for 2★ and deep crater decal for 5★
 const reticle=c.star===2||c.star===5?a.field(root,c.colors[0],3):null;
 return {rigs,chief,reticle};
}

function poseCatapultRig(c,rig,i,time){
 const full=c.star===5;
 if(c.star<4){
  // Anchor cleanly at Catapult's own basket so launch matches <2px with zero extra boxy rig!
  rig.base.position.set(c.x+c.direction*.14,.08,laneZ(c.lane));
  rig.base.rotation.y=c.direction<0?PI:0;
  rig.base.scale.setScalar(1);
  rig.pivot.rotation.z=0;
  return;
 }
 const unfold=smooth(time,full?1+i*.16:0,full?1.72+i*.18:.32);
 const retreat=smooth(time,c.duration-.66+i*.05,c.duration);
 const lane=full?clampBoardLane(Math.max(2.6,c.lane)+(i%2?1:-1)*(1+i*.38)):c.rows[i];
 const x=c.x-c.direction*(full?1.15+(i>>1)*.80:i*.34);
 rig.base.position.set(x,.08-(1-unfold)*1.05,laneZ(lane));
 rig.base.rotation.y=c.direction<0?PI:0;
 rig.base.scale.setScalar(unfold*(1-retreat)*(full?.92+i*.12:.78));
 const releases=full?[CATAPULT_FINALE_RELEASES[i]]:c.releaseTimes;
 let pitch=-.42;
 for(const at of releases){
  const release=smooth(time,at-.09,at+.08);
  pitch-=.48*smooth(time,at-.46,at-.09)*(1-release);
  pitch+=1.60*release*(1-smooth(time,at+.08,at+.44));
 }
 rig.pivot.rotation.z=T.MathUtils.clamp(pitch,-1.0,1.28);
}

export function catapultOrigin(c,rigIndex,time,out){
 const rig=c.props.rigs[rigIndex];
 poseCatapultRig(c,rig,rigIndex,time);
 return c.root.worldToLocal(rig.tray.getWorldPosition(out));
}

function catapultUpdate(a,c,p,time){
 const release=CATAPULT_FINALE_RELEASES.at(-1);
 if(p.chief&&!p.chiefOrigin)p.chiefOrigin=catapultOrigin(c,3,release,vec());
 p.rigs.forEach((rig,i)=>poseCatapultRig(c,rig,i,time));
 if(p.reticle){
  const target=c.star===5?c.focus:c.aim;
  p.reticle.position.set(target.x,.06,laneZ(target.lane));
  const show=c.star===5?smooth(time,2.4,3.4)*(1-smooth(time,6.0,6.6)):smooth(time,.75,.90)*(1-smooth(time,1.76,2.05));
  p.reticle.scale.setScalar(c.star===5?1.55+smooth(time,3.2,4.6)*.85:1.15);
  p.reticle.material.uniforms.age.value=time;
  p.reticle.material.uniforms.strength.value=show*.85;
 }
 if(p.chief){
  const t=ease(time,release,c.spec.impact);
  const up=smooth(time,3.85,4.78);
  const fade=1-smooth(time,c.spec.impact,c.spec.impact+.22);
  const origin=p.chiefOrigin;
  p.chief.visible=time>=3.85&&fade>.001;
  p.chief.position.set(T.MathUtils.lerp(origin.x,c.focus.x,t),T.MathUtils.lerp(.48,origin.y,up)*(1-t)+.64*t+Math.sin(t*PI)*1.95,
   T.MathUtils.lerp(origin.z,laneZ(c.focus.lane),t));
  p.chief.rotation.set(-t*1.8,.65-t*3.1,t*.55);
  p.chief.scale.set(1.22*up*fade,1.04*up*fade,1.10*up*fade);
 }
}

// =========================================================================
// 5. 巨人僵尸 (GIANT) — Sculpted Basalt Monolith Weapon + Layered Turf-and-Basalt Tectonic Cliffs
// =========================================================================
function cliff(a,root,colors,i){
 const node=group(root);
 // Layered grass-topped tectonic earth wedge + basalt crag + glowing amber fault line
 const main=a.mesh(node,a.wedges[i%3],0xffffff,0,.22,0,1.08,.96,1.02,'vertex');
 main.rotation.y=(i%3-1)*.22;
 const sub=a.mesh(node,a.wedges[(i+1)%3],0xffffff,.42,.08,-.12,.68,.64,.72,'vertex');
 sub.rotation.set(.12,.55,-.18);
 const vein=a.block(node,colors[1],0,.06,.34,.92,.042,.05,'glow');
 vein.rotation.z=(i%2?1:-1)*.14;
 return node;
}

function giantBuild(a,root,c){
 const full=c.star===5;
 const cliffs=Array.from({length:full?10:c.star===4?6:c.star===3?4:0},(_,i)=>cliff(a,root,c.colors,i));
 const hammer=group(root);
 // Sculpted hexagonal basalt monolith war-pillar with iron binding bands & glowing amber crack seams
 const head=a.mesh(hammer,a.monolith,0x55524f,0,0,0,.92,.72,.82,'rock');
 head.rotation.z=PI/2;
 for(const x of [-.42,.42])a.mesh(hammer,a.hub,0x2f343c,x,0,0,.78,.14,.78,'metal').rotation.z=PI/2;
 a.block(hammer,c.colors[1],0,.12,.38,1.24,.048,.06,'glow');
 a.block(hammer,c.colors[0],0,-.10,.36,1.08,.038,.05,'glow');
 const grip=a.beam(root,0x504237,2.4,'wood');
 return {cliffs,hammer,grip,striker:socket(hammer,0,-.44,0),contact:vec(),
  strikes:c.spec.hits.filter(hit=>hit.cue.startsWith('hammer'))};
}

function giantUpdate(a,c,p,time){
 const full=c.star===5,span=c.maxX-c.x;
 const hold=c.spec.hold;
 const clock=full?Math.min(time,hold)+Math.max(0,time-hold-ROSTER_HOLD):time;
 const s=Math.min(c.rows.length-1,1);
 for(const [i,w] of p.cliffs.entries()){
  const side=i%2?1:-1;
  const pair=Math.floor(i/2);
  const stagger=pair*.075+(side>0?.34:0);
  const rise=smooth(clock,full?1.0+stagger:.46+stagger,full?2.45+stagger:1.25+stagger);
  const press=ease(time,full?4.80+pair*.05:c.duration-.86,full?5.66+pair*.04:c.duration-.24);
  const fade=1-smooth(time,full?6.08:c.duration-.36,c.duration);
  const forward=full?.16+.165*pair:.18+.135*i+press*.08;
  const lane=full?Math.max(1.55,clampBoardLane(Math.max(3.45,c.lane)+side*(1.68+.06*pair)*(1-press*.58))):c.rows[i%(s+1)];
  const z=laneZ(lane);
  const height=full?(side>0?.72:.92):.54;
  w.position.set(c.x+span*forward,.04+rise*(1-press)*height-.42*(1-rise),z);
  w.scale.setScalar(Math.max(.001,rise*fade*(full?.58+pair*.035:.62)));
  w.rotation.set(side*(.68-rise*.68+press*.44),side*.16+pair*.10,-side*(1-rise)*.46);
 }
 const stroke=full?null:p.strikes.reduce((best,next)=>
  !best||Math.abs(time-next.at)<Math.abs(time-best.at)?next:best,null);
 const hit=stroke?.at??c.spec.impact;
 const charge=smooth(clock,full?2.90:hit-.50,full?4.18:hit-.20);
 const drop=ease(time,full?4.80:hit-.20,hit);
 const recover=smooth(time,hit+.08,Math.min(c.duration-.05,hit+.44));
 const hand=c.hand,aim=full?c.focus:c.aim;
 const landing=vec(aim.x,full||c.star!==2?groundY:stroke?.cue==='hammerHigh'?1.00:.32,laneZ(aim.lane));
 const reach=drop*(1-recover);
 const offsetZ=full?Math.max(.38,laneZ(3.50)-hand.z):0;
 // Raise hammer cleanly up & forward so it never overlaps Gargantuar's face awkwardly!
 const tip=hand.clone().add(vec(c.direction*(.22+charge*.68),charge*(full?1.52:1.10),charge*offsetZ)).lerp(landing,reach);
 p.hammer.position.copy(tip);
 p.hammer.rotation.set(0,charge*.40,(-charge*.72+drop*.80)*c.direction);
 p.hammer.scale.setScalar((full?.94:c.star>=3?.56:.40)*(1-.55*recover));
 const offset=c.root.worldToLocal(p.striker.getWorldPosition(p.contact)).sub(tip);
 p.hammer.position.sub(offset);
 p.contact.copy(tip);
 a.connect(p.grip,hand,p.hammer.position,1-recover*.8);
}

// =========================================================================
// 6. 僵王博士及僵王机甲 (MECH) — Armored Dark-Gold Steel Reactors, Hydraulic Arms, Pylons (Hidden on 1–2★!)
// =========================================================================
function piston(a,root,colors){
 const node=group(root);
 const upper=a.beam(node,0x3f4c5e,3.8,'metal'),lower=a.beam(node,0x949ea8,2.6,'metal');
 const coolant=a.beam(node,colors[1],1.15,'glow'),heat=a.beam(node,colors[0],1.15,'glow');
 const fist=group(node);
 // Armored mechanical grapple claw fist with glowing core knuckles
 a.block(fist,0x495463,0,0,0,.36,.36,.36,'metal');
 a.block(fist,0xd1a24f,0,.16,0,.38,.08,.38,'metal');
 for(const side of [-1,1])a.block(fist,0x8a95a3,side*.24,-.16,0,.12,.42,.26,'metal');
 a.block(fist,colors[1],0,-.06,.20,.22,.08,.06,'glow');
 return {node,upper,lower,coolant,heat,fist};
}

function furnace(a,parent,color,metal){
 const node=group(parent);
 // Industrial armored cylindrical core with brass collar rings & glowing plasma rotor
 a.mesh(node,a.hub,metal,0,0,0,.82,1.26,.82,'metal');
 for(const y of [-.48,.48])a.mesh(node,a.hub,0xc89b46,0,y,0,.92,.14,.92,'metal');
 const rotor=group(node);
 a.mesh(rotor,a.hook,color,0,0,.40,.88,.88,.95,'glow');
 a.mesh(rotor,a.sphere,color,0,0,.42,.46,.46,.36,'glow');
 for(let i=0;i<6;i++){
  const tooth=a.block(rotor,0x2c3648,0,0,.40,.14,.30,.12,'metal');
  tooth.rotation.z=PI*i/3;
  tooth.position.x=Math.sin(-tooth.rotation.z)*.48;
  tooth.position.y=Math.cos(tooth.rotation.z)*.48;
 }
 return {node,rotor,outlet:socket(node,0,0,.55)};
}

function mechBuild(a,root,c){
 const heavy=c.star>=3;
 const arms=[piston(a,root,c.colors),piston(a,root,c.colors)];
 const tanks=[furnace(a,root,c.colors[1],0x33425c),furnace(a,root,c.colors[0],0x52342c)];
 const pylons=Array.from({length:c.star===5?3:1},()=>{
  const pillar=group(root);
  a.mesh(pillar,a.hub,0x3d4859,0,.74,0,.34,1.52,.34,'metal');
  a.mesh(pillar,a.hub,0xc89b46,0,1.44,0,.48,.16,.48,'metal');
  a.mesh(pillar,a.rock,0x85909e,0,.10,0,.32,.52,.32,'metal');
  for(let i=0;i<4;i++)a.mesh(pillar,a.hook,c.colors[i%2],0,.34+i*.30,0,.44,.44,.48,'glow').rotation.x=PI/2;
  return pillar;
 });
 const feet=Array.from({length:4},()=>a.beam(root,0x4c5869,2.6,'metal'));
 // 1★–2★ sleek furnace muzzle charge core
 const muzzleCore=c.star<=2?a.mesh(root,a.sphere,c.colors[0],0,0,0,.28,.28,.28,'glow'):null;
 if(!heavy){
  arms.forEach(arm=>{arm.node.visible=false;});
  tanks.forEach(t=>{t.node.visible=false;});
  pylons.forEach(py=>{py.visible=false;});
  feet.forEach(f=>{f.visible=false;});
 }
 return {arms,tanks,pylons,feet,muzzleCore,cap:socket(pylons.at(-1),0,1.515,0),contact:vec()};
}

function mechUpdate(a,c,p,time){
 if(c.star<=2){
  if(p.muzzleCore){
   const charge=c.star===1?smooth(time,.08,.44)*(1-smooth(time,.45,.66)):
    Math.max(smooth(time,.08,.35)*(1-smooth(time,.36,.58)),smooth(time,.72,1.01)*(1-smooth(time,1.02,1.25)));
   p.muzzleCore.visible=charge>.02;
   p.muzzleCore.position.copy(c.muzzle);
   p.muzzleCore.scale.setScalar(.22+charge*.42);
   p.muzzleCore.rotation.set(time*5,time*7,0);
  }
  return;
 }
 const full=c.star===5,z=laneZ(c.lane),destination=c.focus.x;
 const hold=c.spec.hold;
 const clock=full?Math.min(time,hold)+Math.max(0,time-hold-ROSTER_HOLD):time;
 const open=smooth(time,.10,full?2.05:.68);
 const recover=smooth(time,full?7.08:c.duration-.48,c.duration);
 const width=full?1.18:.62,scale=open*(1-recover);
 const peak=full?c.spec.impact:c.spec.hits.at(-1).at;
 const pin=ease(time,full?5.80:peak-.30,peak);
 for(const [i,pillar] of p.pylons.entries()){
  const start=full?MECH_FINALE_PINS[i]:.60;
  const down=ease(time,start,start+.48),pull=smooth(time,c.duration-.78+i*.04,c.duration-.12);
  const main=i===p.pylons.length-1;
  pillar.visible=full||c.star===4;
  pillar.position.set(main?destination:T.MathUtils.lerp(c.x,c.maxX,i===0?.26:.80),
   .30+(1-down)*1.52-(main?pin*.22:0)+pull*.80,main?laneZ(c.focus.lane):z+(i===0?-1:1)*.78);
  pillar.scale.setScalar((time>=start?1-pull:0)*(full?(main?.96:.68):.46));
 }
 const cap=c.root.worldToLocal(p.cap.getWorldPosition(p.contact));
 const tankZ=full?Math.max(z,laneZ(3.25)):z;
 const upperLane=full?Math.max(0,2-c.lane)/2:0;
 const ready=full?smooth(time,4.20,5.22):.55;
 for(const [i,tank] of p.tanks.entries()){
  const side=i===0?-1:1;
  tank.node.position.set(c.x-c.direction*(.62+open*.24),.88+open*(full?1.18:.76),tankZ+side*width);
  tank.node.rotation.x=PI*.5;
  tank.node.scale.setScalar(scale*(full?1.24:.58));
  tank.rotor.rotation.z=clock*(i===0?3.2:-3.8)+pin*4.2;
  const arm=p.arms[i];
  const fore=c.muzzle.clone().add(vec(-c.direction*.42,.16-upperLane*.44,side*.35+upperLane*.38));
  const tip=fore.clone().lerp(cap,ready);
  tip.z+=side*T.MathUtils.lerp(.56,.15,ready);
  tip.y+=.38*(1-ready)+.26*(1-pin);
  if(c.star===3){
   const hit=c.spec.hits[i].at;
   const punch=ease(time,hit-.22,hit)*(1-smooth(time,hit+.04,hit+.26));
   tip.lerp(vec(c.aim.x,.82,laneZ(c.aim.lane)+side*.12),punch);
  }
  const elbow=fore.clone().lerp(tip,.5).add(vec(0,.28-upperLane*.14,side*(.26+width*.26)));
  a.connect(arm.upper,fore,elbow,scale);a.connect(arm.lower,elbow,tip,scale);
  const outlet=c.root.worldToLocal(tank.outlet.getWorldPosition(vec()));
  a.connect(arm.coolant,outlet,elbow,scale*(i===0?1.6:.3));
  a.connect(arm.heat,elbow,tip,scale*(i===1?1.6:.3));
  arm.fist.position.copy(tip);arm.fist.scale.setScalar(scale*(full?1.26:.62));
 }
 for(const [i,foot] of p.feet.entries()){
  const side=i%2===0?-1:1;
  const extend=smooth(time,i*.14,.48+i*.14);
  a.connect(foot,vec(c.x+c.direction*(i<2?-.32:.36),.78,z+side*.42),
   vec(c.x+c.direction*(i<2?-1.08:.68),groundY+(1-extend)*.58,z+side*.92),scale);
 }
}

export const ROSTER_PROPS={
 [PINK]:[pinkBuild,pinkUpdate],
 [ARCADE]:[arcadeBuild,arcadeUpdate],
 [LADDER]:[ladderBuild,ladderUpdate],
 [CATAPULT]:[catapultBuild,catapultUpdate],
 [GIANT]:[giantBuild,giantUpdate],
 [MECH]:[mechBuild,mechUpdate]
};
