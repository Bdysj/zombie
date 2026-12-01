import * as T from './three.js';
import {AirRibbon} from './balloon-air.js';
import {laneZ,seededRandom} from './config.js';
import {YETI} from './yeti-skill.js';

const TAU=Math.PI*2;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const ease=(t,a,b)=>T.MathUtils.smoothstep(t,a,b);
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const standard=(color,options={})=>new T.MeshStandardMaterial({color,roughness:.72,...options});
const glow=(color,opacity=1)=>new T.MeshBasicMaterial({color,transparent:opacity<1,opacity,depthWrite:false,toneMapped:false,side:T.DoubleSide});
const add=(parent,geometry,material,x=0,y=0,z=0,sx=1,sy=sx,sz=sx)=>{
 const mesh=new T.Mesh(geometry,material);
 mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);parent.add(mesh);return mesh;
};
const polar=(radius,angle,y=0)=>V(Math.cos(angle)*radius,y,Math.sin(angle)*radius);

function iceMat(color,opacity=.8){
 return new T.MeshStandardMaterial({color,transparent:true,opacity,roughness:.22,metalness:.18,emissive:color,emissiveIntensity:.42});
}
function auroraMaterial(){
 return new T.ShaderMaterial({
  uniforms:{clock:{value:0},alpha:{value:.7},tint:{value:new T.Color(0x72f6d0)}},
  transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
  vertexShader:'varying vec2 st;uniform float clock;void main(){st=uv;vec3 p=position;p.z+=sin(uv.x*8.+clock*2.)*.08;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
  fragmentShader:'varying vec2 st;uniform float clock,alpha;uniform vec3 tint;float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}void main(){float n=hash(st*19.+clock*.1);float edge=smoothstep(0.,.28,st.y)*(1.-smoothstep(.72,1.,st.y));float wave=.5+.5*sin(st.x*24.+clock*3.+n*4.);vec3 col=mix(tint,vec3(.69,.35,1.),st.x*.76);gl_FragColor=vec4(col,edge*(.32+wave*.42)*alpha);}'
 });
}

class YetiParticles{
 constructor(world){
  this.world=world;this.rng=seededRandom(911);this.dummy=new T.Object3D();
  const defs={
   snow:[new T.IcosahedronGeometry(1,0),glow(0xeaf8ff,.62),900],
   ice:[new T.OctahedronGeometry(1,0),standard(0xa6eaff,{transparent:true,opacity:.74,emissive:0x3488aa,emissiveIntensity:.42}),520],
   fur:[new T.TetrahedronGeometry(1,0),standard(0xf3fbff,{roughness:.94}),360],
   aurora:[new T.PlaneGeometry(2,2),auroraMaterial(),300],
   claw:[new T.BoxGeometry(1,1,1),glow(0x76eaff,.66),240],
   rock:[new T.DodecahedronGeometry(1,0),standard(0x67849a,{roughness:.9}),360],
   bone:[new T.TetrahedronGeometry(1,0),standard(0xd9f4ff,{transparent:true,opacity:.78,emissive:0x6b8ed0,emissiveIntensity:.5}),280],
   shard:[new T.ConeGeometry(.45,1,6),standard(0xb8edff,{transparent:true,opacity:.72,emissive:0x4e9ccc,emissiveIntensity:.45}),300]
  };
  this.pools={};
  for(const [kind,[geometry,material,capacity]] of Object.entries(defs)){
   const mesh=new T.InstancedMesh(geometry,material,capacity);
   mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
   if(['aurora','claw','bone'].includes(kind))world.bloom.mark(mesh);
   world.scene.add(mesh);this.pools[kind]={mesh,items:[],capacity};
  }
 }
 emit(kind,p,time,count,{direction=0,force=1,lift=1,spread=1,life=.8,size=1}={}){
  const pool=this.pools[kind];if(!pool)return;
  for(let i=0;i<count&&pool.items.length<pool.capacity;i++){
   const angle=this.rng()*TAU;
   pool.items.push({
    x:p.x+(this.rng()-.5)*.2,y:p.y+this.rng()*.16,z:p.z+(this.rng()-.5)*.3,
    vx:direction*force+Math.cos(angle)*force*spread*this.rng(),
    vy:(.25+this.rng()*2.1)*lift,vz:Math.sin(angle)*force*spread,
    at:time,life:life*(.68+.62*this.rng()),size:(.035+.09*this.rng())*size,
    spin:(this.rng()-.5)*15
   });
  }
 }
 update(now){
  const dummy=this.dummy;
  for(const [kind,pool] of Object.entries(this.pools)){
   let write=0;
   for(const item of pool.items){
    const age=now-item.at;if(age>=item.life)continue;
    const gravity=kind==='snow'?.35:kind==='aurora'?-.12:1.55;
    dummy.position.set(item.x+item.vx*age,Math.max(.06,item.y+item.vy*age-gravity*age*age),item.z+item.vz*age);
    dummy.rotation.set(age*item.spin,item.spin*age,item.spin*age*.4);
    const left=1-age/item.life;const scale=item.size*Math.min(1,left*2.4);
    dummy.scale.set(scale*(kind==='claw'?4:kind==='shard'?1.3:1),scale*(kind==='claw'?.2:1),scale*(kind==='ice'?1.4:1));
    dummy.updateMatrix();pool.mesh.setMatrixAt(write++,dummy.matrix);pool.items[write-1]=item;
   }
   pool.items.length=write;pool.mesh.count=write;
   if(write)pool.mesh.instanceMatrix.needsUpdate=true;
   if(kind==='aurora')pool.mesh.material.uniforms.clock.value=now;
  }
 }
 clear(){for(const pool of Object.values(this.pools)){pool.items=[];pool.mesh.count=0;}}
 dispose(){for(const pool of Object.values(this.pools)){pool.mesh.removeFromParent();pool.mesh.geometry.dispose();pool.mesh.material.dispose();}}
}

const BEAST_KINDS=['wolf','bear','mammoth','leopard','eagle','yeti'];
const BEAST_COLORS=[0xe9fbff,0xd4f2ff,0xc7e8f4,0xe8e4ff,0xbff7ed,0xf4f8ff];

function beast(models,parent,kind,index){
 const root=new T.Group();root.userData={kind,index};
 const fur=models.furMat.clone();fur.color.setHex(BEAST_COLORS[index%BEAST_COLORS.length]);parent.add(root);
 add(root,models.fur,fur,0,.76,0,.55,.78,.42);
 add(root,models.head,fur,.34,1.3,0,.42,.4,.35);
 add(root,models.fist,fur,.55,.78,.31,.2,.29,.22);
 add(root,models.fist,fur,.55,.78,-.31,.2,.29,.22);
 if(kind==='mammoth'){
  add(root,models.tusk,models.boneMat,.56,1.16,.23,.14,.14,.34);
  add(root,models.tusk,models.boneMat,.56,1.16,-.23,.14,.14,.34);
 }
 if(kind==='eagle'){
  add(root,models.wing,models.iceMat,0,1.02,.46,.66,.12,.28);
  add(root,models.wing,models.iceMat,0,1.02,-.46,.66,.12,.28);
 }
 const eye=glow(kind==='leopard'?0xd6a5ff:0xa9edff);
 add(root,models.eye,eye,.62,1.39,.13,.06,.05,.035);
 add(root,models.eye,eye,.62,1.39,-.13,.06,.05,.035);
 root.userData.materials=[fur,eye];
 return root;
}

function god(models,parent){
 const root=new T.Group();root.userData.materials=[];root.userData.geometries=[];
 const bone=models.godBoneMat.clone();const armor=models.godArmorMat.clone();root.userData.materials.push(bone,armor);
 const spineCurve=new T.CatmullRomCurve3([V(0,.2,0),V(0,1.3,0),V(0,2.5,0),V(0,3.35,0)]);
 const spine=new T.Mesh(new T.TubeGeometry(spineCurve,22,.11,6,false),bone);root.add(spine);root.userData.geometries.push(spine.geometry);
 add(root,models.godCore,armor,0,1.84,0,1.06,1.62,.7);
 add(root,models.head,armor,0,3.45,0,.82,.72,.68);
 add(root,models.fist,armor,-1.16,1.48,0,.55,.88,.62);
 add(root,models.fist,armor,1.16,1.48,0,.55,.88,.62);
 add(root,models.fist,bone,-1.5,.45,0,.7,.48,.72);
 add(root,models.fist,bone,1.5,.45,0,.7,.48,.72);
 for(let i=-2;i<=2;i++)add(root,models.spike,models.iceMat,i*.46,2.7+Math.abs(i)*.08,.28,.16,.7,.16);
 add(root,models.eye,glow(0xfff2bc),.27,3.55,.57,.11,.08,.04);
 add(root,models.eye,glow(0xfff2bc),-.27,3.55,.57,.11,.08,.04);
 root.userData.god=true;parent.add(root);return root;
}

class Stage{
 constructor(world,models,cast,quality){
  this.world=world;this.models=models;this.cast=cast;this.quality=quality;this.star=cast.star;this.five=cast.star===5;
  this.root=new T.Group();world.scene.add(this.root);this.ownedGeometry=[];this.ownedMaterials=[];
  this.icebergs=[];this.beasts=[];this.tracks=[];this.aurora=[];this.rails=[];this.totems=[];
  const centerZ=laneZ(cast.lane);
  const icebergCount=cast.star>=4?6:cast.star===3?3:0;
  for(let i=0;i<icebergCount;i++)this.addIceberg(i,centerZ);
  const beastCount=cast.star===5?12:cast.star>=3?6:0;
  for(let i=0;i<beastCount;i++)this.beasts.push(beast(models,this.root,BEAST_KINDS[i%6],i));
  const trackCount=cast.star>=3?6:cast.star===2?2:0;
  for(let i=0;i<trackCount;i++)this.addTrack(i,centerZ);
  if(cast.star>=4)for(let i=0;i<3;i++)this.addRail(i,centerZ);
  if(this.five)for(let i=0;i<3;i++)this.addAurora(i);
  if(cast.star>=4)this.addTotems(centerZ);
  this.fog=add(this.root,models.fog,glow(this.five?0x263c78:0x5d8db3,0),0,2.4,centerZ-2.8,7,5,1);
  this.night=add(this.root,models.night,glow(0x132454,0),0,2.7,centerZ-4.4,9,5,1);
  this.god=this.five?god(models,this.root):null;
  for(const beastModel of this.beasts)beastModel.visible=false;
  this.night.renderOrder=-2;this.fog.renderOrder=-1;
 }
 ownGeometry(geometry){this.ownedGeometry.push(geometry);return geometry;}
 ownMaterial(material){this.ownedMaterials.push(material);return material;}
 addIceberg(index,centerZ){
  const root=new T.Group();const angle=index*Math.PI/3;const radius=5.2-(index%2)*.45;
  root.position.copy(polar(radius,angle,0));root.position.z+=centerZ;
  const ice=add(root,this.models.rock,this.models.iceMat,0,1.08,0,1.35,.85,.82);
  const snow=add(root,this.models.rock,this.models.snowMat,.02,1.72,.02,1.42,.54,.92);
  const bonePath=new T.CatmullRomCurve3([V(-.4,.25,0),V(-.12,1.0,.08),V(.18,1.63,-.04),V(.48,2.2,.08)]);
  const boneMat=this.ownMaterial(this.models.boneMat.clone());
  const bone=add(root,this.ownGeometry(new T.TubeGeometry(bonePath,14,.07,5,false)),boneMat,.2,0,.06,1,1,1);
  const crack=add(root,this.models.arc,this.models.crackMat,0,1.35,.42,1.05,.74,1);
  crack.rotation.x=-Math.PI/2;
  this.icebergs.push({root,ice,snow,bone,crack,index,angle,base:root.position.clone()});this.root.add(root);
 }
 addTrack(index,centerZ){
  const color=index%2?0x85ddff:0xb99aff;const ribbon=new AirRibbon(color,this.quality===2?46:this.quality===1?30:18);
  this.root.add(ribbon);this.tracks.push({ribbon,index,centerZ,phase:index*.7});
 }
 addAurora(index){
  const ribbon=new AirRibbon(index%2?0x6ee7cf:0xa98bff,this.quality===2?64:this.quality===1?40:24);
  this.root.add(ribbon);this.aurora.push({ribbon,index});
 }
 addRail(index,centerZ){
  const points=Array.from({length:7},(_,i)=>V(-5.8+i*1.9,.5+Math.sin(i*.9+index)*(.35+index*.12),centerZ-2.9+index*2.8));
  const curve=new T.CatmullRomCurve3(points);
  const material=this.ownMaterial(new T.ShaderMaterial({
   uniforms:{clock:{value:0},alpha:{value:0},tint:{value:new T.Color(index%2?0x7acfff:0xb58cff)}},
   transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
   vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'varying vec2 st;uniform float clock,alpha;uniform vec3 tint;void main(){float wave=.5+.5*sin(st.x*30.-clock*5.);float edge=1.-abs(st.y*2.-1.);gl_FragColor=vec4(tint*(.42+wave*.55),edge*alpha);}'
  }));
  const mesh=add(this.root,this.ownedGeometry(new T.TubeGeometry(curve,32,.055,6,false)),material);
  this.rails.push(mesh);
 }
 addTotems(centerZ){
  for(let i=0;i<8;i++){
   const root=new T.Group();root.position.set((i%2?1:-1)*(4.2+(i%3)*.36),.8,centerZ+(i%4-1.5)*2.1);
   add(root,this.models.column,this.models.columnMat,0,0,0,.25,1.2,.25);
   add(root,this.models.eye,glow(i%2?0x7ff3dc:0xb996ff),0,1.55,0,.13,.13,.13);
   root.visible=false;this.totems.push(root);this.root.add(root);
  }
 }
 update(age,quality){
  const c=this.cast,star=c.star,five=this.five;
  const life=five?8.5:star===4?5:star===3?3.2:star===2?2.2:1.2;
  const fade=1-ease(age,five?7.3:life-.42,life);
  this.night.material.opacity=(five?.56:star>=4?.18:0)*ease(age,0,.8)*fade;
  this.fog.material.opacity=(five?.34:star>=3?.22:0)*ease(age,0,.9)*fade;
  for(const iceberg of this.icebergs){
   const rise=star===5?ease(age,.8,2.2):ease(age,0,.8);
   const migrate=star>=4?ease(age,3,4.4):0;
   iceberg.root.visible=rise*fade>.015;
   iceberg.root.position.copy(iceberg.base);iceberg.root.position.y=-(1-rise)*1.4;
   iceberg.root.position.x+=Math.sin(age*1.9+iceberg.index)*migrate*.42;
   iceberg.root.rotation.z=Math.sin(age*2.2+iceberg.index)*migrate*.18;
   iceberg.ice.material.opacity=.3+.48*rise;iceberg.snow.material.opacity=.18+.78*rise;
   iceberg.bone.material.opacity=(star===5?ease(age,2.2,3.2):ease(age,.8,1.7))*fade*.95;
   iceberg.crack.material.opacity=ease(age,.8,1.8)*fade*.85;
  }
  for(const [i,totem] of this.totems.entries()){
   const show=star===5?ease(age,.8,2.2):ease(age,0,.8);const fall=ease(age,6.5+i*.03,7.5);
   totem.visible=show*fade>.02;totem.rotation.z=fall*(i%2?-.65:.65);totem.position.y=.8+fall*.7;
  }
  const active=star===5?quality===2?12:quality===1?8:5:quality===2?6:quality===1?4:3;
  for(const [i,model] of this.beasts.entries()){
   const kind=model.userData.kind;const born=five?2.2+i*.045:star===4?.8+i*.045:.66+i*.05;
   const enter=ease(age,born,born+.38);const vanish=1-ease(age,five?6.35:star===4?4.15:2.85,life);
   model.visible=i<active&&enter*vanish>.025;
   const lane=i%5-2;const z=laneZ(c.center??c.lane)+lane*.63;const travel=ease(age,born,Math.min(born+1.35,five?6.55:life));
   const ground=kind==='eagle'?1.8+Math.sin(age*8+i)*.18:kind==='mammoth'?.24:kind==='bear'?.3:.18+Math.sin(age*8+i)*.05;
   model.position.set(c.direction*(.65+4.8*travel)-(i%3)*c.direction*.62,ground,z);
   if(kind==='eagle')model.position.z+=Math.sin(age*3+i)*.4;
   model.rotation.y=c.direction<0?Math.PI:0;model.rotation.z=(kind==='eagle'?.18:Math.sin(age*9+i)*.09)*(i%2?1:-1);
   model.rotation.x=kind==='mammoth'?Math.sin(age*5+i)*.06:0;model.scale.setScalar((five?1.05:.86)*enter*(kind==='eagle'?1.15:1));
   for(const material of model.userData.materials)if(material.transparent)material.opacity=clamp(enter*vanish);
  }
  for(const track of this.tracks){
   const show=star===2?ease(age,.65,1.15):star===3?ease(age,.25,.85):ease(age,0,.9);const alpha=show*fade*(star===5?.7:1);
   const direction=c.direction;
   track.ribbon.trace(t=>{const x=c.x+direction*(t*6.8-3.4)+Math.sin(t*TAU+track.phase+age*4)*.18;const y=.08+Math.sin(t*TAU*2+age*5+track.phase)*.04;const z=track.centerZ+(track.index%3-1)*.55+Math.sin(t*TAU+age*3)*.08;return V(x,y,z);},.035+alpha*.08,alpha,this.world.visualTime,star>=4?.8:.35);
  }
  for(const [i,ribbon] of this.aurora.entries()){
   const show=ease(age,3.6,4.8);const alpha=show*fade*.82;const direction=c.direction;
   ribbon.ribbon.trace(t=>V(direction*(t*7-3.5),3.2+Math.sin(t*TAU*1.5+age*2+i)*.52,i%2?1.6:-1.6+t*.8),.08+alpha*.16,alpha,this.world.visualTime,1);
  }
  for(const rail of this.rails){
   const show=star===5?ease(age,.8,2.2):ease(age,0,.8);rail.material.uniforms.alpha.value=show*fade*.7;rail.material.uniforms.clock.value=this.world.visualTime;rail.rotation.z=star>=4?Math.sin(age*1.7)*.04:0;
  }
  if(this.god){
   const reconstruct=ease(age,4.8,5.8),show=reconstruct*(1-ease(age,7.3,8.5));
   this.god.visible=show>.015;this.god.position.set(c.direction*(4.9-show*2.8),.05,laneZ(c.lane)-3.2);
   this.god.rotation.y=c.direction<0?Math.PI:0;this.god.rotation.z=Math.sin(age*1.7)*.04;this.god.scale.setScalar(1.3+show*1.7);
   for(const material of this.god.userData.materials)material.opacity=show;
  }
 }
 dispose(){
  this.root.removeFromParent();for(const geometry of this.ownedGeometry)geometry.dispose();for(const material of this.ownedMaterials)material.dispose();
  for(const model of this.beasts)for(const material of model.userData.materials)material.dispose();
  if(this.god)for(const material of this.god.userData.materials)material.dispose();
 }
}

export class YetiVFX{
 constructor(world){
  this.world=world;
  this.models={
   fur:new T.IcosahedronGeometry(1,1),head:new T.SphereGeometry(1,12,8),fist:new T.SphereGeometry(1,10,7),eye:new T.SphereGeometry(1,8,5),
   rock:new T.DodecahedronGeometry(1,0),tusk:new T.ConeGeometry(1,5,6),wing:new T.BoxGeometry(1,1,1),spike:new T.ConeGeometry(1,1.8,6),
   godCore:new T.IcosahedronGeometry(1,1),arc:new T.CircleGeometry(1,32),column:new T.CylinderGeometry(1,1,1,8),fog:new T.PlaneGeometry(2,2),night:new T.PlaneGeometry(2,2),
   furMat:standard(0xeaf7ff,{roughness:.93}),snowMat:standard(0xf8fcff,{roughness:.96}),iceMat:iceMat(0x9edfff,.72),rockMat:standard(0x506b86,{roughness:.92,emissive:0x1d2c43,emissiveIntensity:.28}),
   boneMat:standard(0xd9f4ff,{roughness:.38,emissive:0x6b8ed0,emissiveIntensity:.48}),godBoneMat:standard(0xc9edff,{transparent:true,opacity:.9,roughness:.3,emissive:0x5c8ad0,emissiveIntensity:.7}),
   godArmorMat:standard(0xf1fbff,{transparent:true,opacity:.9,roughness:.24,metalness:.24,emissive:0x5a9cc5,emissiveIntensity:.6}),columnMat:standard(0x7699be,{metalness:.38,roughness:.42,emissive:0x1d5a85,emissiveIntensity:.48}),crackMat:glow(0x8ceeff,.58)
  };
  this.particles=new YetiParticles(world);this.entries=new Map();this.jolts=new Map();this.posed=new Map();
 }
 get glowing(){return this.entries.size>0;}
 event(event){
  if(!event.type?.startsWith('yeti'))return;
  const point=V(event.x,.12,laneZ(event.lane));
  if(event.type==='yetiStart'){
   this.particles.emit('snow',point,event.at,event.star>=4?34:12,{force:.6,lift:1.2,spread:1.7});
   this.particles.emit('aurora',point,event.at,event.star>=4?18:5,{force:.08,lift:.2,spread:2.6,life:1.7,size:event.star>=4?2.8:1.4});
   this.world.effects.yetiTone(event.star>=4?'start':'hit');return;
  }
  if(event.type==='yetiStage'){
   const count=event.star===5?24:12;this.particles.emit(event.index>=2?'bone':'rock',point,event.at,count,{force:1.2,lift:1.5,spread:2,life:1.1});
   if(event.index>=3)this.particles.emit('aurora',V(event.x,1.8,laneZ(event.lane)),event.at,18,{force:.1,lift:.4,spread:2.8,life:1.4,size:1.8});return;
  }
  if(event.type==='yetiImpact'){
   this.particles.emit('ice',point,event.at,22,{force:1.3,lift:1.2,spread:1.1});this.particles.emit('snow',point,event.at,28,{force:1,lift:1.4,size:1.2});
   this.particles.emit('claw',point,event.at,event.star>=4?9:4,{direction:event.direction,force:1.8,lift:.6,spread:1.4,life:.35,size:.9});
   this.world.effects.yetiTone(event.star>=4?'roar':'hit');this.world.effects.shake=Math.max(this.world.effects.shake,event.star>=4?.09:.03);return;
  }
  if(event.type==='yetiVerdict'){
   for(const mark of event.targets??[]){const target=V(mark.x,.38,laneZ(mark.lane));this.particles.emit('ice',target,event.at,34,{force:1.5,lift:2,spread:1.2,size:1.1});this.particles.emit('snow',target,event.at,32,{force:1,lift:1.9,spread:1.3,size:1.3});this.particles.emit('aurora',target,event.at,6,{force:.05,lift:.1,spread:1.2,life:1.1,size:1.8});}
   this.particles.emit('shard',point,event.at,event.star===5?120:32,{force:2,lift:2,spread:2.8,life:1.3,size:1.2});this.world.effects.yetiTone('roar');this.world.effects.shake=Math.max(this.world.effects.shake,.18);return;
  }
  if(event.type==='yetiJolt')for(const mark of event.targets??[])this.jolts.set(mark.id,event.at);
 }
 update(b,events){
  for(const [sprite,[position,quaternion]] of this.posed){sprite.position.copy(position);sprite.quaternion.copy(quaternion);}
  this.posed.clear();for(const event of events)this.event(event);
  const live=new Set();
  for(const unit of b.units){
   if(unit.type!==YETI||unit.hp<=0||!unit.yetiCast)continue;
   const cast=unit.yetiCast;live.add(cast.id);const entry=this.entries.get(cast.id)??this.create(cast);
   entry.stage.update(b.time-cast.start,this.world.reduced?0:this.world.quality==='full'?2:1);
  }
  for(const [id,entry] of this.entries)if(!live.has(id)){entry.stage.dispose();this.entries.delete(id);}
  for(const [id,at] of this.jolts){
   const actor=this.world.actors.entries.get(id),age=b.time-at;if(!actor||age>.24){this.jolts.delete(id);continue;}
   const strength=(1-age/.24)*Math.sin(age*48);this.posed.set(actor.sprite,[actor.sprite.position.clone(),actor.sprite.quaternion.clone()]);
   actor.sprite.position.x+=strength*.07;actor.sprite.rotateZ(strength*.12);
  }
  this.particles.update(b.time);
 }
 create(cast){const stage=new Stage(this.world,this.models,cast,this.world.quality==='full'?2:this.world.quality==='light'?1:0);const entry={stage};this.entries.set(cast.id,entry);return entry;}
 clear(){
  for(const [sprite,[position,quaternion]] of this.posed){sprite.position.copy(position);sprite.quaternion.copy(quaternion);}
  this.posed.clear();for(const entry of this.entries.values())entry.stage.dispose();this.entries.clear();this.jolts.clear();this.particles.clear();
 }
 dispose(){this.clear();this.particles.dispose();for(const geometry of Object.values(this.models))if(geometry?.dispose)geometry.dispose();}
}
