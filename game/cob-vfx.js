import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';
import {COB,COB_STARS,COB_VERDICT,cobArea} from './cob-skill.js';
import {TAU,StageBursts,captureStageFragments,fieldMesh,luminous,releaseStage,updateStageFragments} from './stage-effects.js';
import {makeGlow} from './visuals.js';

const point=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const vector=p=>point(p.x,p.y,p.z);
const up=point(0,1);
const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>{const p=clamp(x);return p*p*(3-2*p);};
const mix=T.MathUtils.lerp;
const GOLD=0xffcd59,WHITE=0xfff1c4,FIRE=0xff602c,RED=0xf44b35;
const palette={olive:0x556047,steel:0x9caca8,shadow:0x343b36,brass:0xd0a652,glass:0x325d45,
 kernel:0xffb923,husk:0x6d8239,white:WHITE,flame:FIRE,blue:0x8defff, green:0xb3e968};
const bright=new Set(['white','flame','blue','green']);
const pos=(node,x,y,z)=>{node.position.set(x,y,z);return node;};

const groundFragment=`
 uniform vec2 nearEdge,farEdge; uniform float mode,seed;
 void main(){
  vec2 p=q*2.-1.; float r=length(p);
  float wobble=sin(atan(p.y,p.x)*7.+seed)*.046+sin(atan(p.y,p.x)*13.-seed)*.025;
  vec2 edge=min(p-nearEdge,farEdge-p);
  float clipped=smoothstep(0.,.13,min(edge.x,edge.y));
  float haze=(1.-smoothstep(.03,1.,r+wobble));
  float rim=pow(max(0.,1.-abs(r+wobble-.72)*6.),2.);
  float fault=pow(max(0.,1.-abs(sin(atan(p.y,p.x)*11.+r*8.+sin(r*19.+seed)*.36))*9.),2.)*haze;
  float a=mix(haze*.30+rim*.26,haze*.38+fault*.56,mode)*clipped;
  gl_FragColor=vec4(mix(tint,tint*vec3(.58,.31,.19),r),a*alpha);
 }`;
const cloudFragment=`
 uniform float seed;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){
  vec2 i=floor(p),f=fract(p),h=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),h.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),h.x),h.y);
 }
 void main(){
  vec2 p=q*2.-1.; float r=length(p);
  vec2 at=p*4.+vec2(seed,t*.9); float n=noise(at)*.65+noise(at*2.1+t)*.35;
  float a=(1.-smoothstep(.15,1.,r+(n-.5)*.42))*(.36+n*.61);
  gl_FragColor=vec4(tint*(.61+.48*n),a*alpha);
 }`;

class AimMark{
 constructor(world){
  this.root=new T.Group();
  world.scene.add(this.root);
  this.control=fieldMesh(new T.PlaneGeometry(2,2),groundFragment,{extra:{
   nearEdge:{value:new T.Vector2(-1,-1)},farEdge:{value:new T.Vector2(1,1)},mode:{value:0},seed:{value:4}
  },color:RED});
  this.control.rotation.x=-Math.PI/2;
  this.root.add(this.control);
  this.rings=Array.from({length:3},(_,i)=>{
   const geometry=new T.TorusGeometry(.30+.17*i,i===1?.019:.012,6,48,TAU*(i===1?1:.80));
   const ring=new T.Mesh(geometry,luminous(i===1?GOLD:RED,.9));
   this.root.add(ring);
   return ring;
  });
  const segments=[];
  for(let i=0;i<32;i++){
   const a=i*TAU/32,w=i%4===0?.82:.72;
   segments.push(point(Math.cos(a)*w,0,Math.sin(a)*w),point(Math.cos(a)*.65,0,Math.sin(a)*.65));
   if(i%8===0)segments.push(point(Math.cos(a)*.25,0,Math.sin(a)*.25),point(Math.cos(a)*.055,0,Math.sin(a)*.055));
  }
  this.lines=new T.LineSegments(new T.BufferGeometry().setFromPoints(segments),luminous(WHITE,.93));
  this.root.add(this.lines);
  this.root.visible=false;
 }

 draw(aim,area,t,{alpha=1,size=1,height=.14,showArea=true,steady=false}={}){
  this.root.visible=Boolean(aim&&alpha>.01);
  if(!this.root.visible)return;
  this.root.position.set(aim.x,.12,aim.z);
  const left=area.left-aim.x,right=area.right-aim.x,near=area.near-aim.z,far=area.far-aim.z;
  const dx=Math.max(-left,right),dz=Math.max(-near,far);
  const uniforms=this.control.material.uniforms;
  uniforms.nearEdge.value.set(left/dx,-far/dz);
  uniforms.farEdge.value.set(right/dx,-near/dz);
  uniforms.alpha.value=alpha;
  this.control.scale.set(dx,dz,1);
  this.control.visible=showArea;
  const turn=steady?0:t*1.12;
  this.rings.forEach((ring,i)=>{
   ring.rotation.set(-Math.PI/2,0,turn*(i%2?-1:1)+i*2.1);
   ring.position.y=height+i*.035;
   ring.scale.setScalar(size*(1+Math.sin(turn*2+i)*.044));
   ring.material.opacity=alpha*(.88-i*.11);
  });
  this.lines.position.y=height+.018;
  this.lines.scale.setScalar(size);
  this.lines.material.opacity=alpha;
 }

 dispose(){releaseStage(this.root);}
}

class CobParticles{
 constructor(world){
  this.scene=world.scene;
  this.dummy=new T.Object3D();
  this.colors=new Map();
  this.live=[];
  this.pools=[
   new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({roughness:.67,metalness:.36}),1200),
   new T.InstancedMesh(new T.SphereGeometry(1,7,5),new T.MeshBasicMaterial(),900),
   new T.InstancedMesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({
    map:world.glow,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false
   }),900)
  ];
  for(const mesh of this.pools){
   mesh.count=0;
   mesh.frustumCulled=false;
   mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
   this.scene.add(mesh);
  }
 }

 burst(e,count,radius,force,life,mode='ground'){
  const rng=seededRandom(e.id*761+e.index*2911+Math.round(e.at*560));
  const colors=[0xffbc39,0xfff0be,0xd78954,0x464544,0xff6e30,0x41352d,0xfdebaf,0xffa336,0xa76335,0xffecbb];
  for(let i=0;i<count&&this.live.length<2400;i++){
   const type=i%colors.length,angle=rng()*TAU,spread=.20+rng()*.8;
   const speed=force*spread,fall=mode==='fall',height=fall?1.5+rng()*3:e.y;
   this.live.push({owner:e.id,start:e.at,life:life*(.55+rng()*.45),x:e.x+(rng()-.5)*radius,y:height,
    z:e.z+(rng()-.5)*radius,vx:Math.cos(angle)*speed,vz:Math.sin(angle)*speed,vy:fall?-.55-rng()*1.5:.50+speed*(.34+rng()*.88),
    size:(.025+rng()*.085)*Math.sqrt(radius),type,gravity:fall?2.8:mode==='jet'?4.1:7.8,color:colors[type]});
  }
 }

 glow(at,scale,color,rotation){
  const pool=this.pools[2],i=pool.count;
  if(i>=900||scale<.004)return;
  this.dummy.position.copy(at);
  this.dummy.quaternion.copy(this.camera.quaternion);
  this.dummy.rotateZ(rotation);
  this.dummy.scale.set(scale,scale*.78,1);
  this.write(pool,color);
 }

 plate(at,scale,color,angle){
  const pool=this.pools[0];
  if(pool.count>=1200||scale<.004)return;
  this.dummy.position.copy(at);
  this.dummy.rotation.set(angle*.66,angle,angle*.35);
  this.dummy.scale.set(scale,scale*.22,scale*.74);
  this.write(pool,color);
 }

 reset(camera){this.camera=camera;for(const pool of this.pools)pool.count=0;}

 write(pool,color){
  if(!this.colors.has(color))this.colors.set(color,new T.Color(color));
  this.dummy.updateMatrix();
  pool.setMatrixAt(pool.count,this.dummy.matrix);
  pool.setColorAt(pool.count,this.colors.get(color));
  pool.count++;
 }

 update(time){
  this.live=this.live.filter(p=>{
   const age=time-p.start;
   if(age<0)return true;
   const q=age/p.life;
   if(q>=1)return false;
   const scale=p.size*(1-q)**.54,y=p.y+p.vy*age-p.gravity*age*age*.5;
   if(y<.15&&q>.22)return false;
   const at=point(p.x+p.vx*age,Math.max(.15,y),p.z+p.vz*age);
   if([4,6,9].includes(p.type)){this.glow(at,scale*3.6,p.color,age*2);return true;}
   const rounded=p.type<=1||p.type===7,pool=this.pools[Number(rounded)];
   if(pool.count>=(rounded?900:1200))return true;
   this.dummy.position.copy(at);
   this.dummy.rotation.set(age*6+p.vx,age*8+p.vz,age*4+p.vy);
   this.dummy.scale.set(scale*(p.type===2?2.9:1),scale*(p.type===3?.38:1.20),scale*(p.type===3?1.65:.89));
   this.write(pool,p.color);
   return true;
  });
  for(const pool of this.pools){pool.instanceMatrix.needsUpdate=true;if(pool.instanceColor)pool.instanceColor.needsUpdate=true;}
 }

 clear(){this.live=[];for(const item of this.pools)item.count=0;}
 dispose(){for(const item of this.pools){this.scene.remove(item);item.geometry.dispose();item.material.dispose();item.dispose();}}
}

class CobStage{
 constructor(vfx,aim=true){
  this.vfx=vfx;
  this.root=new T.Group();
  this.nodes=new Map();
  this.mark=aim?new AimMark(vfx.world):null;
  vfx.world.scene.add(this.root);
 }

 get(key,make,parent=this.root){
  if(!this.nodes.has(key)){const node=make();parent.add(node);this.nodes.set(key,node);}
  const node=this.nodes.get(key);node.visible=true;return node;
 }

 part(parent,shape,material,x,y,z,sx,sy,sz){
  const mesh=new T.Mesh(this.vfx.geometry[shape],this.vfx.material[material]);
  pos(mesh,x,y,z).scale.set(sx,sy,sz);
  parent.add(mesh);
  if(bright.has(material))this.vfx.world.bloom.mark(mesh);
  return mesh;
 }

 glow(key,at,width,color,alpha){
  const g=this.get(key,()=>makeGlow(this.vfx.world.glow,color));
  g.position.copy(at);g.scale.set(width,width,1);g.material.opacity=alpha;
  this.vfx.world.bloom.mark(g);
  return g;
 }

 cloud(key,at,width,height,color,alpha,t,seed=0){
  const c=this.get(key,()=>fieldMesh(new T.PlaneGeometry(2,2),cloudFragment,{
   color,extra:{seed:{value:seed}},blending:T.NormalBlending
  }));
  c.position.copy(at);c.scale.set(width,height,1);c.quaternion.copy(this.vfx.world.camera.quaternion);
  c.material.uniforms.t.value=t;c.material.uniforms.alpha.value=alpha;
  return c;
 }

 ring(key,at,size,color,width,alpha){
  const ring=this.get(key,()=>new T.Mesh(new T.TorusGeometry(1,width,6,44),luminous(color,1)));
  ring.rotation.x=-Math.PI/2;
  ring.position.copy(at);ring.scale.setScalar(size);ring.material.opacity=alpha;
  this.vfx.world.bloom.mark(ring);
  return ring;
 }

 beam(key,from,to,radius,color,alpha){
  const m=this.get(key,()=>{
   const mesh=new T.Mesh(this.vfx.geometry.cylinder,luminous(color,1));mesh.userData.borrowedGeometry=true;
   this.vfx.world.bloom.mark(mesh);return mesh;
  });
  const dir=to.clone().sub(from);
  m.position.copy(from).addScaledVector(dir,.5);
  m.quaternion.setFromUnitVectors(up,dir.clone().normalize());
  m.scale.set(radius,dir.length(),radius);m.material.opacity=alpha;
  return m;
 }

 flare(key,at,t,size,density){
  const flash=1-ease(t/.22);
  this.glow(key+'fire',at,size*(.52+t*4.5),FIRE,flash*.85);
  this.glow(key+'white',at,size*(.27+t*1.5),WHITE,flash);
  const rings=1+Math.round(density*2);
  for(let i=0;i<rings;i++)this.ring(key+'pressure'+i,at,.16+t*(1.8+i*.53),i===0?WHITE:GOLD,.019,
   flash*(.53-i*.08));
 }

 rocket(key,s,t,density){
  if(t<s.start||t>=s.end)return;
  const p=clamp((t-s.start)/(s.end-s.start));
  const speed=s.style==='orbital'?p*p:s.style==='drill'&&s.height===0?ease(p):p;
  const trace=this.get(key+'trace',()=>{
   const from=vector(s.from),to=vector(s.to);
   const curve=new T.CatmullRomCurve3(Array.from({length:7},(_,i)=>{
    const q=i/6;
    const at=from.clone().lerp(to,q);
    at.y+=4*q*(1-q)*s.height;
    const swirl=s.turn??0;
    at.x+=Math.sin(q*TAU*1.35)*Math.sin(q*Math.PI)*swirl;
    at.z+=Math.cos(q*TAU*1.35)*Math.sin(q*Math.PI)*swirl*.77;
    if(s.rise&&i===1){at.x=from.x;at.z=from.z;at.y=from.y+s.rise;}
    return at;
   }));
   const steps=30,sides=5;
   const m=new T.Mesh(new T.TubeGeometry(curve,steps,s.size*.066,sides,false),luminous(s.style==='orbital'?WHITE:0xff9970,.5));
   const verts=[];
   for(let i=0;i<=steps;i++){
    const p=i/steps,at=curve.getPoint(p),tangent=curve.getTangent(p);
    const normal=point(tangent.z,.30,-tangent.x).normalize().multiplyScalar(s.size*(.25-p*.11));
    verts.push(...at.clone().add(normal).toArray(),...at.clone().sub(normal).toArray());
   }
   const geo=new T.BufferGeometry();
   geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
   const indices=[];
   for(let i=0;i<steps;i++){const k=i*2;indices.push(k,k+1,k+2,k+2,k+1,k+3);}
   geo.setIndex(indices);
   const ribbon=new T.Mesh(geo,luminous(s.style==='orbital'?0xc3f5ff:0xff6d25,.20));
   m.add(ribbon);m.userData={curve,steps,sides,ribbon};
   this.vfx.world.bloom.mark(m);
   return m;
  });
  const {curve,steps,sides,ribbon}=trace.userData;
  const end=Math.floor(speed*steps),first=Math.max(0,end-(s.style==='orbital'?28:12));
  trace.geometry.setDrawRange(first*sides*6,(end-first)*sides*6);
  ribbon.geometry.setDrawRange(first*6,(end-first)*6);
  const at=curve.getPoint(speed);
  const group=this.get(key+'rocket',()=>this.makeRocket(s.style));
  group.position.copy(at);group.quaternion.setFromUnitVectors(up,curve.getTangent(speed).normalize());
  if(s.style==='drill'||s.turn)group.rotateY((s.style==='drill'?28:12)*(t-s.start));
  group.scale.setScalar(s.size);
  const tail=curve.getPoint(Math.max(0,speed-.027));
  this.glow(key+'plume',tail,s.size*4.3,s.style==='orbital'?WHITE:FIRE,.73);
  const count=Math.round(density*(s.style==='orbital'?26:11));
  for(let i=1;i<=count;i++){
   const q=speed-i*.012;
   if(q<=0)break;
   const steam=curve.getPoint(q);
   const turn=i*.78+t*7;
   const radius=i*.008+s.size*.085;
   steam.x+=Math.sin(turn)*radius;steam.z+=Math.cos(turn)*radius;
   this.vfx.particles.glow(steam,s.size*.99*(1-i/(count+1)),[FIRE,0xffe9c1,0xa59b87][i%3],turn);
  }

  if(s.style==='orbital'||s.style==='super'){
   for(let i=0;i<3;i++){
    const front=curve.getPoint(Math.max(0,speed-.12*(i+1)));
    this.ring(key+'mach'+i,front,s.size*(.76+i*.38),i%2?GOLD:WHITE,.028,.62-p*.25);
   }
  }
 }

 makeRocket(style){
  const group=new T.Group();
  const missile=style==='missile'||style==='cluster';
  const metal=style==='drill'||style==='super'||style==='orbital'||missile;
  const energy=style==='energy'||style==='orbital';
  this.part(group,'sphere',energy?'white':'kernel',0,0,0,.59,1.19,.59);
  for(let row=0;row<5;row++)for(let i=0;i<(style==='missile'?2:6);i++){
   const a=i*TAU/(style==='missile'?2:6)+row*.28,r=Math.sqrt(1-((row-2)*.39)**2)*.59;
   const grain=this.part(group,'sphere',energy?'brass':'kernel',Math.cos(a)*r,(row-2)*.30,Math.sin(a)*r,.17,.18,.17);
   grain.rotation.y=-a;
  }
  for(let i=0;i<3;i++){
   const a=i*TAU/3;
   const fin=this.part(group,'box',metal?'steel':'husk',Math.cos(a)*.44,-.44,Math.sin(a)*.44,.46,.66,.15);
   fin.rotation.set(0,-a,.21);
  }
  if(metal)this.part(group,'cylinder','steel',0,-.82,0,.62,.22,.62);
  if(style==='drill'||style==='orbital'){
   this.part(group,'cone',style==='drill'?'steel':'white',0,1.06,0,.63,1.30,.63);
   for(let i=0;i<3;i++)this.part(group,'torus','brass',0,.68+i*.23,0,.54-i*.1,.65,.54-i*.1);
  }
  this.part(group,'cone',energy?'blue':'flame',0,-1.1,0,.32,.82,.32).rotation.z=Math.PI;
  return group;
 }

 machine(key,at,scale,heading,t,kind){
  const root=this.get(key,()=>this.makeMachine(kind));
  root.position.copy(at);
  root.rotation.y=heading;
  root.scale.setScalar(Math.max(.002,scale));
  const {lid,head,drive}=root.userData;
  lid?.forEach((panel,i)=>{
   panel.position.x=(i?1:-1)*(.21+ease(t/.27)*.39);
   panel.rotation.z=(i?1:-1)*ease(t/.27)*.64;
  });
  if(head){
   head.rotation.y=kind==='radar'?t*4.9:Math.sin(t*3.7)*.18;
   head.rotation.z=kind==='rack'?Math.sin(t*6.6)*.095:0;
   if(kind==='loader'){
    head.rotation.z=Math.sin(t*6.2)*.49;
    drive.rotation.z=-.47+Math.cos(t*6.2)*.57;
   }
  }
  if(kind==='rail')drive.children.forEach((cargo,i)=>{cargo.position.x=((t*.98+i/3)%1)*2.3-1.15;});
  return root;
 }

 makeMachine(kind){
  const root=new T.Group();
  const kit=(shape,mat,x,y,z,sx,sy,sz)=>this.part(root,shape,mat,x,y,z,sx,sy,sz);
  const hull=(x,y,z,sx,sy,sz)=>kit('box','olive',x,y,z,sx,sy,sz);
  if(kind==='silo'){
   kit('cylinder','shadow',0,.12,0,1.38,.24,1.38);
   kit('cylinder','olive',0,.31,0,1.16,.24,1.16);
   kit('torus','brass',0,.44,0,.49,.66,.49);
   kit('cylinder','green',0,.32,0,.61,.15,.61);
   const lid=[-.21,.21].map(x=>hull(x,.49,0,.41,.16,.81));
   root.userData.lid=lid;
   for(let i=0;i<4;i++){
    const a=i*TAU/4;
    kit('box','steel',Math.cos(a)*.66,.17,Math.sin(a)*.66,.28,.20,.28);
   }
  }else if(kind==='rack'){
   hull(0,.16,0,1.23,.30,.95);
   for(const z of [-.47,.47])kit('box','shadow',0,.14,z,1.20,.27,.18);
   const head=new T.Group();root.add(pos(head,-.05,.38,0));
   this.part(head,'box','steel',0,.22,0,.86,.29,.81).rotation.z=.37;
   for(let i=0;i<6;i++){
    const z=(i%3-1)*.21,y=.24+Math.floor(i/3)*.19;
    this.part(head,'cylinder','shadow',.12,y,z,.16,.82,.16).rotation.z=-1.15;
    this.part(head,'cylinder','brass',.42,y+.13,z,.15,.07,.15).rotation.z=-1.15;
   }
   root.userData.head=head;
  }else if(kind==='radar'){
   hull(0,.13,0,.96,.26,.90);
   kit('cylinder','steel',0,.57,0,.24,.74,.24);
   const head=new T.Group();root.add(pos(head,0,1.02,0));
   this.part(head,'sphere','olive',0,0,0,.54,.17,.39).rotation.x=.55;
   this.part(head,'torus','green',0,.08,0,.39,.74,.31).rotation.x=.45;
   this.part(head,'cylinder','steel',0,.19,0,.085,.44,.085).rotation.z=.45;
   root.userData.head=head;
  }else if(kind==='rail'){
   for(const z of [-.20,.20])kit('box','steel',0,.29,z,2.48,.084,.10);
   for(let i=0;i<8;i++)hull(-1.13+i*.32,.12,0,.16,.26,.65);
   const drive=new T.Group();root.add(drive);
   for(let i=0;i<3;i++){
    const item=new T.Group();drive.add(pos(item,0,.40,0));
    this.part(item,'box','shadow',0,0,0,.45,.10,.50);
    this.part(item,'sphere','kernel',0,.13,0,.23,.11,.12);
   }
   root.userData.drive=drive;
  }else if(kind==='loader'){
   hull(0,.15,0,1.08,.28,.82);
   kit('cylinder','shadow',0,.35,0,.59,.30,.59);
   const head=new T.Group(),drive=new T.Group();
   root.add(pos(head,0,.43,0));head.add(pos(drive,0,.58,0));
   this.part(head,'box','olive',0,.31,0,.22,.67,.23);
   this.part(head,'cylinder','steel',.17,.28,0,.09,.50,.09);
   this.part(drive,'box','steel',0,.24,0,.17,.55,.19);
   this.part(drive,'sphere','kernel',0,.51,0,.19,.19,.16);
   root.userData.head=head;root.userData.drive=drive;
  }else{
   const fleet=kind==='fleet',w=fleet?2.6:1.18;
   kit('sphere','shadow',0,0,0,w,.31,.38+(fleet?.13:0));
   kit('box','olive',.04,.05,0,w*1.73,.28,.67);
   kit('sphere','glass',w*.48,.14,0,w*.35,.18,.34);
   for(const z of [-1,1]){
    kit('box','steel',-.08,-.03,z*.44,w*.92,.15,.44);
    kit('cylinder','brass',-.18,-.19,z*.50,.34,.29,.34);
    kit('cone','flame',-.18,-.36,z*.50,.22,.51,.22).rotation.z=Math.PI;
    if(fleet)for(let i=0;i<3;i++)kit('box','green',-.9+i*.40,.04,z*.61,.27,.083,.047);
   }
   const head=new T.Group();root.add(pos(head,0,.23,0));
   for(const z of [-.12,.12])this.part(head,'cylinder','shadow',.11,0,z,.13,.66,.13).rotation.z=-Math.PI/2;
   root.userData.head=head;
  }
  return root;
 }

 hide(){if(this.mark)this.mark.root.visible=false;for(const node of this.nodes.values())node.visible=false;}
 dispose(){this.mark?.dispose();this.root.removeFromParent();}
}

class CobRefraction{
 constructor(){
  this.target=new T.WebGLRenderTarget(1,1,{minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  this.scene=new T.Scene();
  this.camera=new T.Camera();
  this.size=new T.Vector2();
  this.material=new T.ShaderMaterial({
   uniforms:{battle:{value:this.target.texture},center:{value:new T.Vector2()},aspect:{value:1},time:{value:0}},
   depthWrite:false,depthTest:false,
   vertexShader:`varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:`
    varying vec2 tex;uniform sampler2D battle;uniform vec2 center;uniform float aspect,time;
    void main(){
     vec2 dir=tex-center; vec2 metric=dir*vec2(aspect,1.);
     float r=length(metric);
     float wave=r-time*1.86;
     float front=exp(-wave*wave*280.);
     float ripple=front*sin(wave*47.)*.022*exp(-time*1.7);
     float heat=sin(metric.y*151.-time*29.+sin(metric.x*51.))*.009*exp(-r*6.-time*1.35);
     vec2 sampleAt=clamp(tex+dir*(ripple+heat)/max(r,.025),.001,.999);
     vec3 scene=texture2D(battle,sampleAt).rgb;
     float flash=exp(-time*17.-r*12.);
     gl_FragColor=vec4(scene+vec3(1.,.69,.39)*(flash*.58+front*.048),1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`
  });
  this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.material);
  this.quad.frustumCulled=false;
  this.scene.add(this.quad);
 }

 render(renderer,scene,camera,aim,age){
  renderer.getDrawingBufferSize(this.size);
  const {x:width,y:height}=this.size;
  if(this.target.width!==width||this.target.height!==height)this.target.setSize(width,height);
  const screen=point(aim.x,.18,aim.z).applyMatrix4(scene.matrixWorld).project(camera);
  this.material.uniforms.center.value.set((screen.x+1)*.5,(screen.y+1)*.5);
  this.material.uniforms.aspect.value=width/Math.max(1,height);
  this.material.uniforms.time.value=age;
  try{
   renderer.setRenderTarget(this.target);
   renderer.render(scene,camera);
  }finally{renderer.setRenderTarget(null);}
  renderer.render(this.scene,this.camera);
 }

 dispose(){this.target.dispose();this.quad.geometry.dispose();this.material.dispose();}
}

export class CobVFX{
 constructor(world){
  this.world=world;
  this.aim=new AimMark(world);
  this.casts=new Map();
  this.impacts=new Map();
  this.fragments=[];
  this.bursts=new StageBursts(world);
  this.particles=new CobParticles(world);
  this.refraction=new CobRefraction();
  this.geometry={
   box:new T.BoxGeometry(1,1,1),cylinder:new T.CylinderGeometry(.5,.5,1,12),
   cone:new T.ConeGeometry(.57,1,12),sphere:new T.SphereGeometry(1,12,8),
   torus:new T.TorusGeometry(1,.10,6,28).rotateX(Math.PI/2)
  };
  this.material=Object.fromEntries(Object.entries(palette).map(([name,color])=>[name,
   bright.has(name)?new T.MeshBasicMaterial({color,toneMapped:false}):
    new T.MeshStandardMaterial({color,roughness:name==='steel'?.36:.64,metalness:['steel','brass','shadow'].includes(name)?.72:.19})]));
  this.sharedGeometries=new Set(Object.values(this.geometry));
  this.sharedMaterials=new Set(Object.values(this.material));
 }

 get glowing(){return this.aim.root.visible||this.casts.size>0||this.impacts.size>0||this.fragments.length>0;}

 preview(aim,star){
  this.previewAim=aim;
  this.previewArea=aim?cobArea(star,aim):null;
 }

 capture(e){
  if(e.type!=='cobVerdict')return;
  captureStageFragments(this.world,e,this.fragments,this.bursts,
   {base:0x262728,light:0xfff8d4,color:WHITE,accent:GOLD,reduced:this.world.reduced,crystal:true,burstScale:.93,immediateShatter:true});
 }

 event(e,density){
  if(e.type==='cobCancel'){
   this.particles.live=this.particles.live.filter(part=>part.owner!==e.id);
   for(const [key,impact] of this.impacts)if(impact.event.id===e.id){this.release(impact.view);this.impacts.delete(key);}
   return;
  }
  if(!['cobBlast','cobVerdict','cobLaunch'].includes(e.type))return;
  const large=['final','orbital','secondary'].includes(e.style)||e.type==='cobVerdict';
  const event={...e,index:e.index??0,y:e.y??.19,style:e.type==='cobVerdict'?'verdict':e.style};
  if(e.type==='cobLaunch'){
   const muzzle=this.world.actors.atlasSocket(e.source,COB,108,29);
   if(muzzle)Object.assign(event,{x:muzzle.x,y:muzzle.y,z:muzzle.z});
  }
  const key=e.id+'-'+e.at+'-'+event.index+'-'+event.style;
  this.impacts.set(key,{event,view:new CobStage(this,false)});
  if(event.style==='pressure')return;
  const selectedRadius=event.area?Math.max((event.area.right-event.area.left)/2,(event.area.far-event.area.near)/2):5.8;
  const radius=event.style==='verdict'?selectedRadius:large?2.3:1.03;
  const count=event.style==='verdict'?Math.ceil(390*density):Math.ceil((large?110:30)*density);
  this.particles.burst(event,count,radius,large?7.4:2.8,large?1.25:.76,event.style==='pillar'?'jet':'ground');
  if(large&&event.star>=4)this.particles.burst(event,Math.ceil(145*density),radius*1.5,2.8,1.85,'fall');
 }

 release(view){
  view.dispose();
  const materials=new Set(),geometry=new Set();
  view.root.traverse(node=>{
   if(node.geometry&&!this.sharedGeometries.has(node.geometry))geometry.add(node.geometry);
   if(node.material&&!this.sharedMaterials.has(node.material))materials.add(node.material);
  });
  for(const item of geometry)item.dispose();
  for(const item of materials)item.dispose();
 }

 muzzle(cast,shot){
  const socket=this.world.actors.atlasSocket(cast.source,COB,108,29);
  return socket?{...shot,from:{x:socket.x,y:socket.y,z:socket.z}}:shot;
 }

 support(view,cast,age,density){
  const five=cast.star===5,center=point(cast.aim.x,.14,cast.aim.z);
  const arm=five?.8:0,launch=five?2:.8;
  const fade=1-ease((age-(five?7:4.43))/(five?1:.37)),grow=ease((age-arm)/(launch-arm))*fade;
  const stance=ease(age/.68)*fade;
  const base=point(cast.x,.11,laneZ(cast.lane));
  const xCenter=cellX((RULES.cols-1)/2);
  const siloN=five?12:6,silos=[],racks=[],ships=[];
  const bounds=five?5.68:4.85;
  for(let i=0;i<siloN;i++){
   const k=i%(siloN/2),row=i<siloN/2?-1:1;
   const x=five?xCenter-5.31+k*2.12:Math.max(-5.2,Math.min(5.2,cast.x+(k-1)*1.23+row*.46));
   const z=five?row*bounds:Math.max(-bounds,Math.min(bounds,base.z+row*1.17+(k-1)*.16));
   const at=point(x,.12,z);
   silos.push(at);
   if(grow>0)view.machine('silo'+i,at,grow*(five?.88:.69),0,Math.max(0,age-launch+(i%3)*.045),'silo');
   const flare=1-clamp((age-launch-(i%3)*.05)/.55);
   if(flare>0&&flare<=1&&age>=launch+(i%3)*.05){
    const flame=at.clone().add(point(0,.45+flare*.57,0));
    view.glow('siloIgnition'+i,flame,(five?1.9:1.4)*flare,FIRE,flare*.81);
    view.glow('siloCore'+i,flame,(five?1.05:.72)*flare,WHITE,flare);
    view.cloud('siloSmoke'+i,flame.clone().add(point(0,.8,0)),.47+(1-flare)*.60,.75,0xbbaba0,flare*.62,age,i);
   }
  }
  const rackN=five?8:4;
  for(let i=0;i<rackN;i++){
   const at=five?point((i<4?-1:1)*5.6,.13,((i%4)-1.5)*2.18):
    point(base.x+(i<2?-1:1)*2.23,.1,base.z+(i%2?-1:1)*.81);
   racks.push(at);
   if(grow>0)view.machine('rack'+i,at,grow*(five?.95:.74),Math.atan2(at.z-center.z,center.x-at.x),age,'rack');
  }

  if(grow>0){
   view.machine('loader',base.clone().add(point(-cast.direction*.98,0,.47)),grow*1.29,0,age,'loader');
   view.machine('rail',base.clone().add(point(-cast.direction*1.56,0,-.57)),grow*.88,0,age,'rail');
   if(five)view.machine('radar',point(xCenter,.17,-5.32),grow*1.32,.11,age,'radar');
   if(five&&age>1.15&&age<3.61){
    const p=clamp((age-1.15)/2.46),transport=point(mix(-6.4,5.7,p),2.7+Math.sin(p*Math.PI)*.23,-4.10);
    view.machine('transport',transport,ease(p/.22)*(1-ease((p-.77)/.23))*.68,0,age,'fleet');
   }
   const loading=five?ease((age-4.79)/.26)*(1-ease((age-5.06)/.17)):ease((age-3.50)/.32)*(1-ease((age-3.86)/.13));
   if(loading>0){
    const size=(five?.40:.78)*loading;
    const cargo=view.get('heavyCargo',()=>view.makeRocket(five?'energy':'super'));
    cargo.position.copy(base).add(point(-cast.direction*(1.08-loading*.63),.72+loading*.31,.19));
    cargo.scale.setScalar(size);cargo.rotation.z=-Math.PI*.35*cast.direction;
   }
  }

  const airStart=five?2.38:2.18,airFade=five?1-ease((age-3.50)/1.05):1-ease((age-3.53)/.28);
  const arrival=ease((age-airStart)/.43)*airFade;
  for(let i=0;i<4;i++){
   const a=(i+.3)*TAU/4+(age-airStart)*(five?.52:1.91);
   const flightRadius=(five?4.5:3.0)+3.5*(1-arrival);
   const at=center.clone().add(point(Math.cos(a)*flightRadius,(five?3.25:1.65)+i*(five?.24:.15)+Math.sin(a)*.27,
    Math.sin(a)*flightRadius*.57+(five?.6:0)));
   ships.push(at);
   if(arrival>.01){
    view.machine('ship'+i,at,arrival*(five?1.06:.68),-a+Math.PI*.5,age,five?'fleet':'gunship');
    if(five&&age>2.5&&age<3.55){
     const drone=at.clone().lerp(center,(age*2.8+i/4)%1*.49);
     drone.y-=.52;
     view.machine('drone'+i,drone,arrival*.52,a-Math.PI*.3,age,'gunship');
    }
   }
  }

  const missileBeats=cast.beats.filter(beat=>beat.style==='salvo'||beat.style==='cross');
  for(const [i,beat] of missileBeats.entries()){
   const cross=beat.style==='cross';
   for(let j=0;j<(five?3:2);j++){
    const at=(cross?ships:j===1?racks:silos)[(i+j)% (cross?ships.length:j===1?racks.length:silos.length)];
    const start=Math.max(cross?2.21:launch,beat.at-(cross?.43:.73)+j*.036);
    const end=beat.at+j*.035;
    if(age<start||age>=end)continue;
    const land=vector(beat.to).add(point(j*.11,0,j*.16)).lerp(center,j*.045);
    view.rocket('salvo'+i+'-'+j,{from:at.clone().add(point(0,cross?0:.52)),to:land,start,end,
     height:cross?.04:j===0?2.95:j===1?.31:1.69,rise:!cross&&j===0?1.41:0,
     turn:cross?.08:j===1?.12:.60,style:'missile',size:cross?.103:five?.19:.142},age,density*.66);
   }
  }
  if(five){
   for(let i=0;i<16;i++){
    const start=3.34+i*.034,end=4.43+i*.012;
    if(age<start||age>=end)continue;
    const at=silos[i%silos.length].clone().add(point(0,.52,0));
    const sky=point(center.x+(i%4-1.5)*.8,7.25+i%4*.38,center.z+(i%3-1)*.75);
    view.rocket('return'+i,{from:at,to:sky,start,end,height:.24,rise:1,
     turn:.46,style:'missile',size:.15},age,density*.72);
   }
   this.orbit(view,cast,age,density);
  }

  if(fade>0&&(age<.82||age>=arm)){
   const pulse=(.65+.35*Math.sin(age*9)**2)*fade;
   for(let i=0;i<4;i++){
    const a=i*TAU/4+.41;
    const foot=base.clone().add(point(Math.cos(a)*1.36*stance,0,Math.sin(a)*.86*stance));
    if(stance>.025){
     const joint=base.clone().add(point(Math.cos(a)*.52,.33,Math.sin(a)*.37));
     view.beam('hydraulics'+i,joint,foot,.15,0xbcb492,pulse*.84);
     view.ring('pad'+i,foot,.23*stance,GOLD,.035,pulse*.65);
     const plate=view.get('armor'+i,()=>{
      const mesh=new T.Mesh(this.geometry.box,this.material[i%2?'olive':'steel']);return mesh;
     });
     plate.position.copy(joint).lerp(foot,.28);
     plate.rotation.set(0,-a,.22*(i%2?1:-1));
     plate.scale.set(.56*stance,.14,.33*stance);
    }
    if(five&&!cast.resolved&&age<6.13){
     const source=point(center.x+Math.cos(a)*5.8,1.0+i*.66,center.z+Math.sin(a)*4.1);
     view.beam('guide'+i,source,center,.012,RED,(1-ease((age-5.89)/.25))*(.32+.3*pulse));
    }
   }
   view.ring('chassis',base,1.12*fade,GOLD,.014,.45*pulse);
  }
 }

 orbit(view,cast,age,density){
  if(age<3.38)return;
  const center=point(cast.aim.x,.18,cast.aim.z),assemble=ease((age-3.50)/1.3);
  const dissolve=ease((age-7.0)/.84),opacity=1-dissolve,headAt=vector(cast.shots[1].from);
  const recoil=ease((age-5.8)/.13)*(1-ease((age-6.03)/.42));
  const at=headAt.clone().add(point(0,.70+recoil*.62,.08));
  const device=view.get('orbitalCannon',()=>this.makeOrbit(view));
  device.position.copy(at);
  device.scale.setScalar(Math.max(.002,.91*opacity));
  const {rings,plates,core,engines}=device.userData;
  const charge=ease((age-4.81)/.76),steady=age>=5.5&&age<5.8;
  const flicker=steady?1:.76+.24*Math.sin(age*38)**2;
  core.scale.set(charge*.39+.10,charge*.55+.14,charge*.39+.10);
  for(let i=0;i<rings.length;i++){
   const phase=steady?5.5:age;
   const ring=rings[i];
   ring.position.y=mix(2.59-i*.95,1.13-i*.37,assemble);
   ring.scale.setScalar(Math.max(.015,assemble*(.61+i*.071+charge*.13)));
   ring.rotation.y=phase*(i%2?-3.2:3.2)+i*.54;
   ring.visible=age>3.45+i*.115;
   if(age>4.81+i*.08&&i<5){
    view.ring('acceleratorLight'+i,at.clone().add(point(0,ring.position.y,0)),.57+i*.083,WHITE,.022,charge*flicker*opacity);
   }
  }
  const count=plates.length;
  for(let i=0;i<count;i++){
   const a=i*TAU/count,scatter=(1-assemble)*5.2+recoil*.78+dissolve*5;
   const plate=plates[i];
   plate.position.set(Math.cos(a)*(.83+scatter),Math.sin(a*2+tumble(i,age))*(1-assemble)*2+.38+(i%3)*.22,
    Math.sin(a)*(.83+scatter));
   plate.rotation.set((1-assemble)*age*3+dissolve*i*.67,-a,charge*.28+recoil*.37);
  }
  if(age<4.80||age>5.81){
   const streamCount=Math.ceil(205*density);
   for(let i=0;i<streamCount;i++){
    const sweep=age<4.80?(age-3.48-(i%13)*.027)/1.0:(age-5.82-i%11*.022)/1.9;
    if(sweep<=0||sweep>=1)continue;
    const a=i*2.39996+age*.66,rad=age<4.80?4.8*(1-ease(sweep)):6.0*sweep;
    const p=at.clone().add(point(Math.cos(a)*(rad+.56),Math.sin(a*3)*rad*.22+sweep*.47,
     Math.sin(a)*(rad+.43)*.82));
    if(age>5.81)p.y-=sweep*sweep*3.5;
    this.particles.plate(p,(.039+i%6*.019)*Math.sin(sweep*Math.PI),[0x828a7e,0xcb9258,0x535f4f,0xd5b591][i%4],a*2);
   }
  }
  for(let i=0;i<engines.length;i++)engines[i].rotation.y=age*(i%2?-3:3);
  const throat=at.clone().add(point(0,-.94,0));
  const buildup=charge*opacity*(1-ease((age-5.84)/.24));
  view.glow('feedHalo',throat,1.85+charge*4.2,WHITE,buildup*.94);
  for(let i=0;i<3;i++){
   const r=.57+i*.30;
   const a=age*(i%2?-8:7);
   for(let j=0;j<Math.round(21*density);j++){
    const theta=a+j*.52;
    this.particles.glow(throat.clone().add(point(Math.cos(theta)*r,-.25-j*.037,Math.sin(theta)*r)),
     .19*buildup,j%3===0?0xbceeff:WHITE,theta);
   }
  }
  if(charge>.38&&age<5.83){
   for(let i=0;i<Math.ceil(5*density);i++){
    const theta=i*TAU/5+(steady?5.5:age)*3.7;
    let from=throat.clone().add(point(Math.cos(theta)*.13,0,Math.sin(theta)*.13));
    for(let n=1;n<=4;n++){
     const radius=n*.24,ripple=theta+Math.sin(age*24+i+n*2)*.27;
     const to=throat.clone().add(point(Math.cos(ripple)*radius,-n*.12,Math.sin(ripple)*radius));
     view.beam('arc'+i+'-'+n,from,to,.021,0xc2f3ff,buildup*(1-n*.14));
     from=to;
    }
   }
  }
  for(let i=0;i<Math.round(9*density);i++){
   const a=i*TAU/9,atCloud=at.clone().add(point(Math.cos(a)*(1.8+assemble*1.57),-1.40+Math.sin(a)*.45,Math.sin(a)*2));
   view.cloud('skyHaze'+i,atCloud,1.47,.52,0xa8a094,opacity*.51,age,i);
  }
  if(age>=5.80&&age<6.36){
   const flash=1-ease((age-6.08)/.28);
   view.beam('penetration',headAt,center,.071+flash*.38,WHITE,flash*.83);
   view.beam('plasmaShaft',headAt,center,.46,0xffa14e,flash*.24);
  }
 }

 makeOrbit(view){
  const root=new T.Group();
  const hull=new T.Group();root.add(hull);
  view.part(hull,'cylinder','shadow',0,.12,0,1.40,2.20,1.40);
  view.part(hull,'cylinder','steel',0,-.68,0,1.29,.54,1.29);
  view.part(hull,'cylinder','shadow',0,-.964,0,1.09,.065,1.09);
  const barrel=view.part(hull,'torus','brass',0,-.92,0,.57,.84,.57);
  barrel.rotation.y=.2;
  const core=view.part(hull,'sphere','white',0,-.95,0,.08,.10,.08);
  for(let k=0;k<12;k++){
   const a=k*TAU/12;
   view.part(hull,'cylinder',k%2?'blue':'steel',Math.cos(a)*.66,.16,Math.sin(a)*.66,.116,1.28,.116);
  }
  const rings=Array.from({length:6},(_,i)=>{
   const unit=new T.Group();root.add(unit);
   view.part(unit,'torus',i%2?'steel':'brass',0,0,0,1,.77,1);
   for(let k=0;k<8;k++){
    const theta=k*TAU/8;
    view.part(unit,'box',i%2?'green':'white',Math.cos(theta),0,Math.sin(theta),.13,.13,.13);
   }
   return unit;
  });
  const plates=Array.from({length:12},(_,i)=>view.part(root,'box',i%3===1?'steel':'olive',0,0,0,.30,.88,.32));
  const engines=Array.from({length:4},(_,i)=>{
   const theta=i*TAU/4,engine=new T.Group();
   root.add(pos(engine,Math.cos(theta)*1.37,.39,Math.sin(theta)*1.37));
   view.part(engine,'cylinder','olive',0,0,0,.46,.56,.46);
   view.part(engine,'cylinder','brass',0,-.27,0,.43,.11,.43);
   view.part(engine,'cone','blue',0,-.47,0,.23,.52,.23).rotation.z=Math.PI;
   return engine;
  });
  for(const side of [-1,1]){
   view.part(hull,'box','steel',side*1.25,.65,0,1.39,.075,.10);
   for(let i=0;i<4;i++)for(let j=0;j<2;j++){
    view.part(hull,'box','glass',side*(1.76+i*.30),.63,(j-.5)*.36,.28,.07,.34);
   }
  }
  root.userData={rings,plates,core,engines};
  return root;
 }

 blast(view,e,t,density){
  const style=e.style,center=vector(e),strong=['final','orbital','secondary','verdict'].includes(style);
  const size=style==='verdict'?4.1:style==='orbital'?2.1:style==='final'?1.82:style==='secondary'?1.48:
   style==='heavy'?1.14:style==='launch'?.72:.59;
  const life=strong?1.64:.68,fade=1-ease(t/life),burst=1-ease(t/.38);
  if(style==='split'||style==='launch'){view.flare(style,center,t,size,density);return;}
  if(style==='pressure'){
   for(let i=0;i<3;i++){
    const q=clamp((t-i*.035)/.38);
    if(q<=0||q>=1)continue;
    view.ring('advance'+i,center.clone().add(point(0,.06+i*.13,0)),.25+q*16,i===1?GOLD:WHITE,.009,
     (1-q*.72)*(.95-i*.16));
   }
   return;
  }
  const scuff=view.get('ground',()=>fieldMesh(new T.PlaneGeometry(2,2),groundFragment,{
   color:style==='drill'||strong?0xff4e22:0xdf8425,extra:{
    nearEdge:{value:new T.Vector2(-1,-1)},farEdge:{value:new T.Vector2(1,1)},
    mode:{value:style==='drill'||strong?1:0},seed:{value:e.index+5}
   }
  }));
  scuff.rotation.x=-Math.PI/2;
  scuff.position.set(center.x,.128,center.z);
  scuff.scale.set(size*(.72+t*1.29),size*(.65+t*.98),1);
  scuff.material.uniforms.alpha.value=fade*.82;
  view.glow('core',center.clone().add(point(0,.17+t*.75,0)),size*(1.0+t*2.86),WHITE,burst*.90);
  view.glow('fire',center.clone().add(point(0,.20+t*.72,0)),size*(1.82+t*2.61),FIRE,fade*.76);
  const levels=strong?3:2;
  for(let i=0;i<levels;i++){
   const q=clamp((t-i*.062)/(strong?.73:.48));
   if(!q)continue;
   const radius=.07+q*(strong?size*3.45:size*2.27);
   view.ring('pressure'+i,center.clone().add(point(0,i*(.09+t*.32),0)),radius,i%2?GOLD:WHITE,
    (strong?.010:.022)/(1+i*.23),(1-q)**1.35*(.86-i*.18));
  }
  if(style==='pillar'||style==='drill'||style==='orbital'){
   const height=(style==='orbital'?5.9:style==='pillar'?2.2:1.48)*(1-ease(t/.64));
   view.beam('jetCore',center,center.clone().add(point(0,height,0)),size*.17,WHITE,fade*.80);
   view.beam('jetFlame',center,center.clone().add(point(0,height*.85,0)),size*.4,FIRE,fade*.34);
  }
  if(strong||style==='heavy'||style==='salvo'||style==='cross'){
   const columns=strong?3:1,count=Math.max(3,Math.ceil((strong?13:5)*density));
   for(let i=0;i<count;i++){
    const angle=i*TAU/count+t*(i%2?.50:-.61);
    const lift=.31+Math.pow(t,.67)*(strong?2.99:1.41)+(i%columns)*.27;
    const radius=(strong?.24+t*.83:t*.53)*size;
    const cloudAt=center.clone().add(point(Math.cos(angle)*radius,lift,Math.sin(angle)*radius*.64));
    const width=size*(.44+t*.57);
    view.cloud('smoke'+i,cloudAt,width,width*.69,i%3===0?0xb95424:0x302827,fade*(.72-i%3*.08),t,e.index+i*.73);
    if(strong&&i%2===0){
     const ember=cloudAt.clone().add(point(0,.18,.12));
     view.glow('smokeFire'+i,ember,width*1.72,i%4===0?FIRE:GOLD,fade*burst*.48);
    }
   }
   if(strong){
    for(let i=0;i<3;i++){
     const stem=center.clone().add(point(Math.sin(t*3+i)*.16,.30+t*(1.35+i*.99),0));
     const width=size*(.21+t*.22);
     view.cloud('stem'+i,stem,width,width*1.29,i===2?0x82421f:0x382b26,fade*.75,t,5+i);
    }
    for(let i=0;i<3;i++){
     const rock=center.clone().add(point(0,.10+i*.14,0));
     const q=clamp((t-i*.061)/.78);
     view.cloud('rockDust'+i,rock,size*(.61+q*1.85),size*(.19+q*.24),0x6a5144,fade*.55,t,8+i);
    }
   }
  }
 }

 drawCast(view,cast,b,density){
  view.hide();
  const s=COB_STARS[cast.star-1],age=b.time-cast.start,center=point(cast.aim.x,.15,cast.aim.z);
  const lock=ease(age/.46),fade=1-ease((age-(cast.star===5?5.78:s.duration-.32))/.27);
  view.mark.draw(cast.aim,cast.area,age,{alpha:(.7+lock*.25)*fade,
   size:(cast.star===5?2.55:cast.star===4?1.33:1.0)*(1-lock*.49)+.38,
   height:cast.star>=4?.25:.10,showArea:true,steady:this.world.reduced});
  const release=s.release;
  if(age>=release-.53&&age<release){
   const charge=ease((age-release+.53)/.53),mouth=point(cast.x-.14*cast.direction,.78+charge*.67,laneZ(cast.lane)+.12);
   view.glow('loading',mouth,1.0+charge*(cast.star>=4?2.2:.76),GOLD,charge*.74);
   for(let i=0;i<(cast.star>=4?3:1);i++){
    view.ring('energy'+i,mouth.clone().add(point(0,i*.11,0)),(.26+charge*.39)*(1+i*.22),i?GOLD:WHITE,.024,charge*(.78-i*.14));
   }
  }
  for(const [i,shot] of cast.shots.entries()){
   if(age<shot.start||age>=shot.end)continue;
   view.shots??=new Map();
   if(!view.shots.has(i))view.shots.set(i,i===0?this.muzzle(cast,shot):shot);
   view.rocket('primary'+i,view.shots.get(i),age,density);
  }
  if(cast.star===3&&age>=1.39&&age<2.98){
   const q=ease((age-1.39)/1.35);
   for(let i=0;i<8;i++){
    const a=i*TAU/8,to=cast.beats[1+i].to;
    const end=vector(to).lerp(center,1-q);
    view.beam('fracture'+i,center.clone().add(point(0,.035,0)),end.clone().add(point(Math.cos(a)*.3,.04,0)),
     .012,0xfc5a23,.60);
   }
  }
  if(cast.star>=4)this.support(view,cast,age,density);
 }

 update(b,events){
  const quality=this.world.quality,density=this.world.reduced||quality==='still'?.20:quality==='light'?.52:1;
  this.particles.reset(this.world.camera);
  this.aim.draw(this.previewAim,this.previewArea,this.world.visualTime,{steady:this.world.reduced});
  for(const e of events)this.event(e,density);
  const live=new Set();
  this.cinematic=null;
  for(const u of b.units){
   const cast=u.skill;
   if(cast?.kind!==COB)continue;
   live.add(cast.id);
   if(!this.casts.has(cast.id))this.casts.set(cast.id,new CobStage(this));
   this.drawCast(this.casts.get(cast.id),cast,b,density);
   if(cast.star===5){
    const age=b.time-cast.start;
    if(!this.cinematic||Math.abs(age-COB_VERDICT)<Math.abs(this.cinematic.age-COB_VERDICT))
     this.cinematic={age,aim:cast.aim};
   }
  }
  for(const [id,view] of this.casts)if(!live.has(id)){this.release(view);this.casts.delete(id);}
  for(const [key,{event,view}] of this.impacts){
   const age=b.time-event.at,life=event.star>=4?1.65:1.34;
   if(age>=life){this.release(view);this.impacts.delete(key);}
   else if(age>=0){view.hide();this.blast(view,event,age,density);}
  }
  this.fragments=updateStageFragments(this.fragments,b.time);
  this.bursts.update(b.time,this.world.reduced);
  this.particles.update(b.time);
 }

 render(renderer,scene,camera){
  if(this.world.reduced||this.world.quality!=='full'||!this.cinematic)return false;
  const {aim,age}=this.cinematic;
  if(age<6.09||age>6.98)return false;
  this.refraction.render(renderer,scene,camera,aim,age-6.09);
  return true;
 }

 clear(){
  this.preview(null,0);
  this.aim.root.visible=false;
  this.cinematic=null;
  for(const view of this.casts.values())this.release(view);
  for(const {view} of this.impacts.values())this.release(view);
  for(const fragment of this.fragments)releaseStage(fragment.root);
  this.casts.clear();this.impacts.clear();this.fragments=[];
  this.bursts.clear();this.particles.clear();
 }

 dispose(){
  this.clear();this.aim.dispose();this.particles.dispose();this.bursts.dispose();this.refraction.dispose();
  for(const item of [...this.sharedGeometries,...this.sharedMaterials])item.dispose();
 }
}

function tumble(i,t){return Math.sin(i*.67+t*2.11);}
