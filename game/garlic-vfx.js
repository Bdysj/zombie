import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {GARLIC_STARS,GARLIC_VERDICT,garlicEase as ease} from './garlic-skill.js';
import {CREAM,JADE,PLATINUM,SULFUR,GarlicGas,GarlicRefraction,odorField} from './garlic-gas.js';
import {TAU,StageBursts,captureStageFragments,fieldMesh,luminous,releaseStage,updateStageFragments} from './stage-effects.js';
import {labelTexture,makeGlow} from './visuals.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const loc=(raw,y=.16)=>V(raw.x,y,laneZ(raw.lane));
const unit=(x)=>Math.max(0,Math.min(1,x));
const PI=Math.PI;
const mix=T.MathUtils.lerp;
const GREEN=0x68784c,MINT=0xd2dc89;
const Y=V(0,1);
const CENTER=V(cellX((RULES.cols-1)/2),.18,0);
const swirl=(t,a,r,rise)=>V(Math.cos(t+a)*r,rise,Math.sin(t+a)*r);
const bow=(from,to,p,lift,bend=0)=>{
 const q=from.clone().lerp(to,p),arc=Math.sin(PI*p);
 q.y+=arc*lift;q.z+=arc*bend;return q;
};

function cloveShape(){
 const profile=[[0,0],[.20,.025],[.30,.13],[.31,.29],[.28,.46],[.21,.62],[.13,.79],[.061,.97],[0,1.05]];
 const geo=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),18);
 const positions=geo.getAttribute('position');
 for(let i=0;i<positions.count;i++){
  const y=positions.getY(i);
  positions.setX(i,positions.getX(i)+.17*y*y);
  positions.setZ(i,positions.getZ(i)*.80);
 }
 geo.computeVertexNormals();
 return geo;
}

function starShape(){
 const outline=new T.Shape();
 for(let i=0;i<10;i++){
  const a=i*TAU/10+PI/2,r=i%2?.41:1;
  if(i===0)outline.moveTo(Math.cos(a)*r,Math.sin(a)*r);
  else outline.lineTo(Math.cos(a)*r,Math.sin(a)*r);
 }
 outline.closePath();return new T.ShapeGeometry(outline);
}

class Stage{
 constructor(fx){
  this.fx=fx;
  this.root=new T.Group();
  this.nodes=new Map();
  fx.world.scene.add(this.root);
 }

 use(key,create){
  if(!this.nodes.has(key)){
   const node=create();
   this.root.add(node);this.nodes.set(key,node);
  }
  const node=this.nodes.get(key);node.visible=true;return node;
 }
 part(group,shape,color,at,scale){
  const mesh=new T.Mesh(this.fx.geometry[shape],this.fx.material[color]);
  mesh.position.copy(at);mesh.scale.copy(scale);group.add(mesh);
  if(color==='lights')this.fx.world.bloom.mark(mesh);
  return mesh;
 }
 leaf(key,p,scale,t,opening=0,transparent=false){
  const mesh=this.use(key,()=>new T.Mesh(this.fx.geometry.clove,this.fx.material[transparent?'skin':'ivory']));
  mesh.position.copy(p);
  mesh.scale.set(scale*(1+.12*Math.sin(t*8)),scale*(1-.05*Math.sin(t*9)),scale);
  mesh.rotation.set(.25*Math.sin(t*2)+opening*.48,t,-opening*1.33);
  return mesh;
 }
 lamp(key,at,size,color,alpha){
  const mesh=this.use(key,()=>makeGlow(this.fx.world.glow,color));
  mesh.position.copy(at);mesh.scale.set(size,size,1);mesh.material.opacity=alpha;
  this.fx.world.bloom.mark(mesh);return mesh;
 }
 ground(key,at,rx,rz,alpha,t,seed,stripe=0){
  const floor=this.use(key,odorField);
  floor.position.set(at.x,.133,at.z);
  floor.scale.set(rx,rz,1);
  const u=floor.material.uniforms;
  u.alpha.value=alpha;u.t.value=t;u.seed.value=seed;u.kind.value=stripe;
 }
 ring(key,at,radius,color,alpha,tilt=.0){
  const wave=this.use(key,()=>new T.Mesh(this.fx.geometry.ring,luminous(color,1)));
  wave.position.copy(at);
  wave.rotation.set(PI/2+tilt,0,tilt*.35);
  wave.scale.setScalar(radius);
  wave.material.opacity=alpha;
  this.fx.world.bloom.mark(wave);return wave;
 }

 flow(key,from,to,density,alpha,t,power=1,helix=false){
  if(alpha<.006)return;
  const length=from.distanceTo(to);
  if(length<.03)return;
  const node=this.use(key,()=>{
   const curve=new T.CatmullRomCurve3(Array.from({length:9},(_,i)=>{
    const q=i/8,a=q*TAU*(helix?2.1:1),r=Math.sin(PI*q)*(helix?.35:.23);
    return V(Math.cos(a)*r,q,Math.sin(a)*r);
   }));
   const shape=new T.TubeGeometry(curve,28,helix?.029:.042,6,false);
   const material=luminous(helix?CREAM:JADE,.38,T.NormalBlending);
   const m=new T.Mesh(shape,material);m.userData.curve=curve;
   this.fx.world.bloom.mark(m);return m;
  });
  node.position.copy(from);
  node.quaternion.setFromUnitVectors(Y,to.clone().sub(from).normalize());
  node.scale.set(power,length,power);
  node.material.opacity=alpha*(helix?.43:.34);
  node.updateMatrix();
  const particles=3+Math.round(density*(helix?11:6));
  for(let i=0;i<particles;i++){
   const q=(t*(helix?.63:.94)+i/particles+(i%3)*.03)%1;
   const p=node.userData.curve.getPoint(q).applyMatrix4(node.matrix);
   if(i%3===0)this.fx.gas.bubble(p,.075+power*.046,alpha*.68,t+i);
   else this.fx.gas.mist(p,power*(.19+q*.17),power*.145,alpha*.49,i*.73,.67,t*.77+i);
  }
 }
 gust(key,from,to,t,alpha,density,force=1){
  if(alpha<=0)return;
  this.flow(key,from,to,density,alpha,t,force,true);
  const steps=3+Math.round(density*8);
  for(let i=0;i<steps;i++){
   const q=i/(steps-1),a=t*6+q*TAU;
   const center=bow(from,to,q,.33*force).add(swirl(a,i*(.4+q*.14),(.09+q*.32)*force,.10*Math.sin(a)));
   this.fx.gas.mist(center,force*(.19+q*.46),force*(.18+q*.32),alpha*(.65-q*.21),i+from.x,.45+q*.40,a);
   if(i%3===0)this.fx.gas.light(center,.14+q*.15,1,a);
  }
 }

 vessel(key,at,scale,t,pressure,density){
  const item=this.use(key,()=>{
   const group=new T.Group();
   this.part(group,'cap','roots',V(0,.14),V(.72,.23,.69));
   this.part(group,'sphere','shell',V(0,.86),V(.57,.86,.54));
   this.part(group,'cap','stem',V(0,1.66),V(.29,.32,.27));
   this.part(group,'band','gold',V(0,.94),V(.60,.60,.60));
   this.part(group,'band','stem',V(0,.44),V(.51,.51,.51));
   for(let i=0;i<4;i++){
    const a=i*TAU/4;
    const rib=this.part(group,'clove','stem',swirl(a,0,.42,.24),V(.68,.85,.52));
    rib.rotation.y=-a;rib.rotation.z=.46;
   }
   return group;
  });
  item.position.copy(at);
  const strain=1+pressure*(.22+.09*Math.sin(t*31));
  item.scale.set(scale*strain,scale/Math.sqrt(strain),scale*strain);
  const count=3+Math.round(density*7);
  for(let i=0;i<count;i++){
   const rate=(i*.217+t*(.50+.55*pressure))%1;
   const q=at.clone().add(swirl(i*2.39996+t*2,0,scale*(.06+.26*Math.sin(rate*PI)),scale*(.35+rate*1.1)));
   this.fx.gas.bubble(q,scale*(.08+rate*.21),.80,i+rate);
   if(i%2===0)this.fx.gas.mist(q,scale*.28,scale*.33,.74,i*.65,.54,rate*5);
  }
  const nozzle=at.clone().add(V(0,1.63*scale,0));
  this.lamp(key+'warm',nozzle,scale*(.51+pressure*.89),JADE,.35+pressure*.40);
  return nozzle;
 }
 fan(key,at,scale,angle,tilt){
  const group=this.use(key,()=>{
   const root=new T.Group(),rotor=new T.Group();
   this.part(root,'cap','stem',V(0,.14),V(.43,.93,.43));
   this.part(root,'sphere','gold',V(0,.58),V(.26,.27,.23));
   rotor.position.set(0,.61,.21);root.add(rotor);root.userData.rotor=rotor;
   for(let i=0;i<5;i++){
    const arm=new T.Group();rotor.add(arm);arm.rotation.z=i*TAU/5;
    this.part(arm,'clove',i%2?'ivory':'stem',V(0,.10),V(.56,.67,.53));
   }
   return root;
  });
  group.position.copy(at);group.scale.setScalar(scale);group.rotation.y=tilt;
  group.userData.rotor.rotation.z=angle;
 }
 face(key,at,t,alpha,direction,strong){
  if(alpha<.012)return;
  const face=this.use(key,()=>{
   const group=new T.Group(),hands=[];
   const warning=new T.Sprite(new T.SpriteMaterial({map:this.fx.warning,transparent:true,depthWrite:false,toneMapped:false}));
   warning.position.set(.06,.43,0);warning.scale.set(.56,.56,1);group.add(warning);
   const eyes=[];
   for(const dir of [-1,1]){
    const palm=new T.Group(),skin=this.fx.material.limbs;
    const hand=new T.Mesh(this.fx.geometry.sphere,skin);hand.scale.set(.13,.085,.045);palm.add(hand);
    for(let i=0;i<3;i++){
     const digit=new T.Mesh(this.fx.geometry.sphere,skin);
     digit.position.set(dir*(.035+i*.035),.056-i*.022,0);
     digit.scale.set(.040,.079,.043);digit.rotation.z=dir*.56;palm.add(digit);
    }
    group.add(palm);hands.push(palm);
    const star=new T.Mesh(this.fx.geometry.star,luminous(SULFUR,.9));
    group.add(star);eyes.push(star);
   }
   group.userData={hands,eyes,warning};group.renderOrder=9;return group;
  });
  face.position.copy(at);face.quaternion.copy(this.fx.world.camera.quaternion);
  face.scale.setScalar(.72+alpha*.39);
  const {hands,eyes,warning}=face.userData;
  warning.material.opacity=alpha*(.64+.36*Math.sin(t*12)**2);
  for(let i=0;i<2;i++){
   const sign=i===0?-1:1;
   hands[i].position.set(direction*.11+sign*(.08+.06*(1-alpha)),Math.sin(t*25+i)*.027-.055,.035+i*.014);
   hands[i].rotation.z=sign*(.66+.42*Math.sin(t*19))-.24*direction;
   hands[i].visible=strong||alpha>.47;
   eyes[i].position.set(sign*.10+direction*.07,.14,.05);
   eyes[i].rotation.z=t*(i%2?-8:9);eyes[i].scale.setScalar((.045+alpha*.032)*(1+.17*Math.sin(t*13+i)));
   eyes[i].material.opacity=alpha*.9;
  }
 }

 hide(){for(const node of this.nodes.values())node.visible=false;}
 dispose(){
  this.root.removeFromParent();
  const geometry=new Set(),materials=new Set();
  this.root.traverse(node=>{
   if(node.geometry&&!this.fx.sharedGeometry.has(node.geometry))geometry.add(node.geometry);
   if(node.material&&!this.fx.sharedMaterial.has(node.material))materials.add(node.material);
  });
  for(const g of geometry)g.dispose();
  for(const m of materials)m.dispose();
 }
}

export class GarlicVFX{
 constructor(world){
  this.world=world;
  this.gas=new GarlicGas(world);
  this.refraction=new GarlicRefraction();
  this.bursts=new StageBursts(world);
  this.shards=[];
  this.casts=new Map();
  this.pulses=new Map();
  this.warning=labelTexture('！','#ff6d52',52);
  this.geometry={clove:cloveShape(),sphere:new T.SphereGeometry(1,16,12),
   cap:new T.CylinderGeometry(.56,.68,1,12),band:new T.TorusGeometry(1,.052,6,32).rotateX(PI/2),
   ring:new T.TorusGeometry(1,.019,6,48),star:starShape()};
  this.material={
   ivory:new T.MeshPhysicalMaterial({color:CREAM,roughness:.43,clearcoat:.26,emissive:0x4a4021,emissiveIntensity:.34}),
   skin:new T.MeshPhysicalMaterial({color:PLATINUM,roughness:.32,transparent:true,opacity:.38,depthWrite:false,side:T.DoubleSide}),
   roots:new T.MeshStandardMaterial({color:0x7d8b4c,roughness:.80}),
   stem:new T.MeshStandardMaterial({color:GREEN,roughness:.62,metalness:.13}),
   gold:new T.MeshStandardMaterial({color:0xd7c984,roughness:.46,metalness:.28}),
   lights:new T.MeshBasicMaterial({color:PLATINUM,toneMapped:false}),
   limbs:new T.MeshStandardMaterial({color:0x859267,roughness:.78,depthWrite:false}),
   shell:fieldMesh(this.geometry.sphere,`
    void main(){
     float wave=sin(q.y*51.+t*2.2+sin(q.x*28.)*2.2);
     float curve=pow(sin(q.x*3.14159),.6)*(1.-.42*pow(abs(q.y-.5)*2.,1.5));
     gl_FragColor=vec4(mix(vec3(.48,.69,.27),vec3(.95,.86,.56),.55+wave*.24),alpha*(.21+curve*.43+wave*.14));
    }`,{color:JADE,alpha:.53,blending:T.NormalBlending}).material
  };
  this.sharedGeometry=new Set(Object.values(this.geometry));
  this.sharedMaterial=new Set(Object.values(this.material));
 }

 get glowing(){return this.casts.size>0||this.pulses.size>0||this.shards.length>0;}
 capture(e){
  if(e.type!==GARLIC_VERDICT)return;
  captureStageFragments(this.world,e,this.shards,this.bursts,{
   base:0x677954,light:PLATINUM,color:CREAM,accent:JADE,reduced:this.world.reduced,
   crystal:true,immediateShatter:true,burstScale:.80
  });
 }
 event(e,density){
  if(e.type!==GARLIC_VERDICT&&e.type!=='garlicBeat'&&e.type!=='garlicSpent')return;
  const mark=e.type===GARLIC_VERDICT;
  const leave=e.type==='garlicSpent';
  const key=e.type+'/'+e.id+'/'+(e.index??0);
  if(this.pulses.has(key))return;
  const style=mark?'finish':leave?'spent':e.style;
  this.pulses.set(key,{e:{...e,style},view:new Stage(this)});
  const origins=e.contacts??(mark?e.victims??[]:[e]);
  const count=style==='pressure'?84:mark?24:style==='spent'?93:38;
  const force=style==='pressure'?3.0:mark?2.1:2.0;
  for(const spot of origins)this.gas.burst({...e,index:(spot.id??0)+(e.index??0)},loc(spot,.35),Math.ceil(count*density),force,.86);
  if(mark)this.gas.burst(e,CENTER.clone().add(V(0,2.6)),Math.ceil(210*density),4.0,1.35,true);
 }

 head(b,id,fallback){
  const actor=this.world.actors.entries.get(id);
  const target=b.units.find(u=>u.id===id);
  if(actor?.root.visible&&target)return actor.root.position.clone().add(V(.10*target.direction,actor.height*.78,.10));
  return loc(fallback,1.03);
 }
 reaction(b,view,id,fallback,t,alpha,density,finale=false){
  if(alpha<.008)return;
  const head=this.head(b,id,fallback);
  const actor=this.world.actors.entries.get(id);
  if(actor?.root.visible){
   const sway=(this.world.reduced?.34:1)*alpha;
   const direction=actor.data?.direction??-1;
   actor.sprite.rotateZ((Math.sin(t*17+id)*.11-.14*direction)*sway);
   actor.sprite.position.x+=sway*Math.sin(t*39+id)*.035;
   view.face('face'+id,head.clone().add(V(0,.018,.092)),t+id*.19,alpha,direction,finale);
  }
  const a=t*4+id*.51,shell=.23+alpha*.20;
  for(let i=0;i<2;i++){
   const place=head.clone().add(V(Math.sin(a+i*PI)*.09,.06-i*.085,.06));
   view.ring('breath'+id+'-'+i,place,shell*(1+i*.31),i===0?JADE:PLATINUM,alpha*(.61-i*.22),Math.sin(a+i)*.43);
  }
  const n=3+Math.ceil(density*7);
  for(let i=0;i<n;i++){
   const p=(t*.63+i/n)%1;
   const q=head.clone().add(swirl(a,i*1.46,shell*(.45+p),p*.47-.19));
   this.gas.bubble(q,.050+p*.056,alpha*(1-p*.70),i+a);
   if(i%3===0)this.gas.mist(q,.27,.16,alpha*.33,i+id,.41,a);
  }
 }

 shortCast(b,view,c,s,age,density){
  const root=loc(c,.74);
  const fade=1-ease((age-s.duration+.35)/.35);
  view.ground('scent',root,c.star===1?2.42:c.star===2?2.65:4.14,c.star===1?.61:1.87,.64*fade*ease(age/.27),age,c.id,.73);
  if(c.star===1)for(const [i,at] of s.beats.entries()){
   const elapsed=age-at;
   const reach=ease((elapsed+.03)/.36);
   if(elapsed<-.03||elapsed>.46)continue;
   const destination=root.clone().add(V(c.direction*(i===1?-1:1)*2.15*reach,-.39+.18*i,(i===2?.60:-.28)*reach));
   view.gust('jet'+i,root,destination,age,(1-ease(elapsed/.46))*.81,density,1.05);
  }
  if(c.star===2)for(const [i,f] of c.cloves.entries()){
   if(age<f.launch||age>=f.burst)continue;
   const point=loc(f,.15),p=unit((age-f.launch)/(f.land-f.launch));
   const at=bow(root,point,p,1.19+(i%3)*.22);
   const load=ease((age-f.land)/(f.burst-f.land));
   view.leaf('arcClove'+i,at,.88+load*.58,age*(i%2?-13:13)+i,load*.31);
   view.gust('cloveSteam'+i,at,at.clone().add(swirl(age*9,i,.53+load*.53,.20+load*.63)),age,
    (.42+load*.38)*fade,density,.76);
  }
  if(c.star!==3)return;
  for(const [i,f] of c.bubbles.entries()){
   if(age<f.from||age>=f.at)continue;
   const end=f.id?this.head(b,f.id,f):loc(f,.78);
   const p=unit((age-f.from)/(f.at-f.from));
   const at=bow(root,end,p,.45+i%4*.13,Math.sin(i)*.53);
   this.gas.bubble(at,.17+i%3*.039,.91,i+age*3);
   this.gas.mist(at,.24,.16,.41,i,.42,age*3);
  }
  for(const [i,link] of c.links.entries()){
   const p=(b.time-link.at)/.54;
   if(p<0||p>1)continue;
   const from=this.head(b,link.from,{x:link.fromX,lane:link.fromLane}),to=this.head(b,link.to,link);
   view.flow('infection'+i,from,to,density,1-ease(p),age,1.06,true);
  }
 }

 positions(c,five,count){
  return Array.from({length:count},(_,i)=>{
   if(!five){
    const x=cellX(.72+i%3*2.35),row=i<3?-1:1;
    const lane=Math.max(0,Math.min(RULES.lanes-1,c.fieldLane+row*.90));
    return V(x,.13,laneZ(lane));
   }
   const a=(i+.41)*TAU/count;
   return V(CENTER.x+Math.cos(a)*(4.45+i%3*.26),.14,Math.sin(a)*(3.96+i%2*.36));
  });
 }

 factory(view,c,s,t,density,five){
  const age=t;
  const steps=s.phases;
  const fade=1-ease((t-(five?6.67:4.07))/(five?.83:.43));
  const clock=five&&t>=s.hold&&t<s.release?s.hold:t-(five&&t>=s.release?s.release-s.hold:0);
  const grow=ease((t-(five?.62:.01))/(five?.91:.79))*fade;
  const open=ease((age-(five?s.release:3.50))/(five?.77:.56));
  const ferment=ease((age-.85)/1.23);
  const center=five?CENTER.clone():loc({x:mix(c.x,CENTER.x,.60),lane:c.fieldLane},.16);
  const core=center.clone().add(V(0,five?2.02:1.07));
  const charge=five?ease((age-4.72)/.82):ease((age-3.22)/.57);
  view.ground('factoryFog',center,five?6.8:6.1,five?5.9:2.12,fade*(.38+.66*grow),clock,c.id,1);
  view.ground('crownFog',center,five?4.2:3.6,five?4.1:1.9,fade*grow*.69,-clock,c.id+7,1);
  if(grow<.007)return;
  const tankCount=s.tanks,tanks=this.positions(c,five,tankCount),nozzles=[];
  for(const [i,p] of tanks.entries()){
   const unfolding=ease((age-(five?.77:.21)-i%5*.047)/.47);
   const steam=ease((age-(five?5.56:3.45)-i%8*.043)/.54);
   const scale=grow*unfolding*(five?.65+i%3*.135:.76+i%3*.115)*(1-steam*.27);
   const nozzle=view.vessel('vat'+i,p,scale,clock+i*.13,charge*(1-.62*steam),density);
   nozzles.push(nozzle);
   if(age>steps[0]&&scale>.025){
    const vapour=1+.44*Math.sin(i+clock*5)+(five?1.46:1.10)*steam;
    const vent=nozzle.clone().add(swirl((i*.49+clock*.82),0,steam*.81,vapour*grow));
    view.gust('stack'+i,nozzle,vent,clock,(.45+steam*.33)*fade,density*.62,scale*.92);
   }
   if(age>steps[0]&&scale>.13){
    view.flow('mainPipe'+i,core,nozzle,density*.62,fade*ferment*.88,clock+i*.07,five?1.15:.93,false);
   }
  }

  const cloves=s.cloves;
  for(let i=0;i<cloves;i++){
   const a=i*2.39996+clock*(five?.38:.24),rate=i/cloves;
   const low=(i%4)*.23+.48;
   const x=five?Math.cos(a)*(2.45+rate*1.6):Math.cos(a)*(2.0+rate*2.6);
   const z=five?Math.sin(a)*(1.7+rate*1.7):Math.sin(a)*1.19;
   const at=center.clone().add(V(x*(1+open*.27),low+(five?.67:0)+Math.sin(clock*3+i)*.26,z*(1+open*.35)));
   const formed=ease((age-(five?.85:.1)-i%7*.037)/.64);
   at.lerp(loc(c,.83),1-formed);
   const strain=1+charge*.25+Math.sin(clock*6+i)*.17;
   view.leaf('outer'+i,at,grow*formed*strain*(five?.78:.77)*(1-open*.32),clock*(i%2?-3:2.8)+i,open*.52);
   const puff=at.clone().add(swirl(clock*4,i,.22,.23+open*.24));
   this.gas.mist(puff,.30*grow+.29*charge,.36*grow,.84*fade*formed,.15*i,.61,clock+i);
   this.gas.bubble(puff,.123*grow*(1+charge),fade*.68,i*3+clock);
   if(age>steps[0]&&(i%2===0||five&&age>3.5)){
    const root=nozzles[i%nozzles.length];
    view.flow('garlicPipe'+i,root,at,density*.46,fade*(.42+.37*charge)*formed,clock+i*.06,.65+charge*.26,i%4===0);
   }
   if(open>.08){
    const hit=at.clone().add(swirl(a,.14,(five?2.72:1.47)*open,.34+.89*open));
    view.gust('petalJet'+i,at,hit,clock,fade*open*.68,density*.48,.61+open*.58);
    if(i%2===0)view.leaf('shellPeel'+i,at.clone().add(swirl(a,i,open*.41,open*.22)),grow*formed*.57,
     -clock*4+i,open*.69,true);
   }
  }

  if(five)this.grove(view,c,s,age,clock,density,center,core,grow,fade,charge,open);
  else{
   const p=unit((age-.76)/3.77);
   for(let i=0;i<5;i++){
    const a=i*TAU/5,from=center.clone().add(swirl(a,0,.58,.33));
    const to=center.clone().add(V(Math.cos(a)*4.8*p,1.2+.83*p,Math.sin(a)*1.59));
    view.gust('cyclone'+i,from,to,clock,fade*ferment*.62,density,1.14);
   }
   view.lamp('overload',core,.81+charge*2.11,JADE,.45*fade*charge);
  }
 }

 grove(view,c,s,age,clock,density,center,core,grow,fade,charge,open){
  const tower=Math.cbrt(25);
  const squash=1-charge*(.17+.10*Math.sin(clock*24)**2)+open*.18;
  const stem=view.use('treeStem',()=>new T.Mesh(this.geometry.clove,this.material.stem));
  stem.position.copy(center);stem.scale.set(1.67*grow,2.81*grow*squash,1.73*grow);
  stem.rotation.z=Math.sin(clock*3.4)*.057;
  for(let i=0;i<21;i++){
   const a=i*2.39996,layer=Math.floor(i/7),r=(.81+layer*.26)*(1+open*.82);
   const at=core.clone().add(swirl(a+clock*.49,0,r*grow,-.82+layer*.43-open*.37));
   const clove=view.leaf('tree'+i,at,tower*grow*(.33+layer*.075)*squash,clock*.84+a,open*.98+layer*.24);
   clove.rotation.z+=Math.sin(a)*.44;
   if(i%2===0)view.leaf('treeSkin'+i,at.clone().add(swirl(a,0,.22+open*.43,.08)),tower*grow*.46,
    -clock*.35+a,open*.78+layer*.28,true);
  }
  for(const [j,f] of this.positions(c,true,s.fans).entries()){
   f.y+=.32;
   const angle=(clock-s.hold)*(age<s.release?10:-20)+s.hold*10+j*1.4;
   view.fan('fan'+j,f,grow*(1.12+j%2*.24),angle,j*.64);
   if(age>=2){
    const to=f.clone().lerp(core,.42).add(V(0,1.76+open,.34));
    view.gust('windmill'+j,f.clone().add(V(0,.60,0)),to,clock,fade*(.54+.28*open),density,.71);
   }
  }
  const coreGlow=ease((age-1.7)/1.3)*fade*(.42+.58*charge);
  const seed=core.clone().add(V(0,.72+open*.15,.15));
  view.lamp('soul',seed,(2.6+charge*2.4)*grow,PLATINUM,coreGlow*.72);
  this.gas.bubble(seed,(.37+charge*.79)*grow,(.51+charge*.42)*fade,c.id);
  for(let i=0;i<6;i++){
   const a=clock*(2.1+i*.27)+i*1.57;
   const p=seed.clone().add(swirl(a,0,(1.09+i*.28)*grow,i*.18-.56));
   this.gas.mist(p,grow*(.67+i*.08),grow*.81,fade*.64,c.id+i,.64,a);
   this.gas.light(p,.39+charge*.67,i+4,a);
  }
  if(age>=3.5){
   const veil=ease((age-3.50)/.88);
   const count=10+Math.round(density*14);
   for(let i=0;i<count;i++){
    const a=i*TAU/count+clock*.29,r=(.49+i%4*.19)*(5.06+open*.49);
    const p=center.clone().add(swirl(a,0,r,2.12+Math.sin(i*3+clock*.5)*.64-open*.72));
    this.gas.mist(p,1.43+open*.65,.55+veil*.47,veil*fade*.64,c.id+i*.47,.84,a);
    if(i%2===0)this.gas.bubble(p,.18+charge*.12,veil*fade*.66,i+clock*.9);
   }
  }
  if(age>=s.release){
   const q=unit((age-s.release)/(s.verdict-s.release));
   for(let i=0;i<9;i++){
    const a=i*TAU/9+.23,reach=1.72+q*4.84;
    const from=core.clone().add(swirl(a,0,.72,.06));
    const end=center.clone().add(swirl(a,0,reach,1.38+Math.sin(PI*q)*1.32-q*1.05));
    view.gust('bloomRay'+i,from,end,clock,fade*(.44+.36*Math.sin(q*PI)),density,1.06+q*.65);
   }
   for(let i=0;i<Math.round(118*density);i++){
    const p=unit((age-s.release-(i%11)*.023)/1.70),a=i*2.39996;
    if(p<=0||p>=1)continue;
    const at=core.clone().add(swirl(a,0,.55+p*(3.1+i%7*.34),.82-i%4*.33+Math.sin(PI*p)*2.59-2.78*p*p));
    if(i%3===0)this.gas.bubble(at,.13+i%7*.038,(1-p)*fade*.90,c.id+i);
    else this.gas.flake(at,(.12+i%4*.034)*(1-p)*fade,i%5,a+tumble(i,clock));
   }
  }
 }

 drawCast(b,c,view,density){
  view.hide();
  const s=GARLIC_STARS[c.star-1],age=b.time-c.start;
  if(c.star<4)this.shortCast(b,view,c,s,age,density);
  else this.factory(view,c,s,age,density,c.star===5);
  if(c.star===5){
   if(c.resolved)return;
   const hold=age>=s.hold&&age<s.release;
   const clock=hold?s.hold:age;
   const alpha=ease(age/.48)*(.60+.40*ease((age-s.release)/.57));
   const net=ease((age-3.52)/.80),charge=ease((age-4.72)/.76),resolution=ease((age-s.release)/(.90));
   const core=CENTER.clone().add(V(0,2.33));
   for(const f of c.targets){
    const head=this.head(b,f.id,f);
    this.reaction(b,view,f.id,f,clock,alpha,density,true);
    if(net>.008){
     const sack=head.clone().add(V(0,.42+.05*Math.sin(clock*5+f.id),0));
     this.gas.bubble(sack,(.23+charge*.45)*(1-resolution*.55),net*.91,f.id);
     view.flow('headLink'+f.id,core,sack,density*.42,net*(.35+resolution*.56),clock+f.id*.071,.71,resolution>.16);
    }
   }
  }else{
   for(const [id,r] of Object.entries(c.reactions)){
    const t=b.units.find(u=>u.id===Number(id));
    if(!t||t.hp<=0)continue;
    const p=b.time-r.start,left=r.end-b.time;
    const haze=c.star===3&&!c.resolved?.77:0;
    const alpha=Math.max(haze,ease(p/.16)*ease(left/.53));
    this.reaction(b,view,t.id,t,age,alpha,density,false);
   }
  }
 }
 pulse(view,e,t,density){
  view.hide();
  const duration=e.style==='finish'?1.08:e.style==='pressure'?.94:.70;
  const progress=unit(t/duration),fade=1-ease(progress);
  const origins=e.contacts??(e.style==='finish'?e.victims??[]:[e]);
  for(const [i,to] of origins.entries()){
   const center=loc(to,.17),radius=e.style==='pressure'?2.97:e.style==='clove'?1.36:1.12;
   const stretch=e.style==='finish'?1.32:1;
   const at=center.clone().add(V(0,.17+progress*.59,0));
   view.ground('residue'+i,center,(.49+progress*radius)*stretch,.55+progress*radius*.69,fade*.84,t,i+e.id,1);
   for(let n=0;n<(e.style==='pressure'?3:2);n++){
    const q=unit((t-n*.035)/duration);
    if(q<=0||q>=1)continue;
    const position=at.clone().add(V(0,n*.13,0));
    view.ring('wave'+i+'-'+n,position,(.19+q*radius*1.49)*(n*.25+1),n?JADE:CREAM,fade*(.76-n*.21),Math.sin(i+n)*.21);
   }
   const count=Math.max(3,Math.round((e.style==='pressure'?14:8)*density));
   for(let n=0;n<count;n++){
    const a=n*2.39996+t*(n%2?3.7:-2.9),r=(.25+progress*.65)*radius;
    const cloud=at.clone().add(swirl(a,0,r*(.34+n%4*.22),n%3*.16+progress*n*.065));
    this.gas.mist(cloud,(.38+progress*.67)*stretch,.22+progress*.67,fade*.83,e.id+n*i*.19,.63,a);
    if(n%2===0)this.gas.bubble(cloud,(.09+progress*.21)*fade,fade*.74,i+n);
   }
   view.lamp('gasFlash'+i,at,.69+progress*1.78,JADE,fade*.43);
  }
  if(e.style==='finish'){
   const line=1-ease((t-.14)/.84);
   for(let n=0;n<3;n++){
    const root=CENTER.clone().add(V(0,.15+n*.32,0));
    view.ring('finishWave'+n,root,Math.max(.05,(t-n*.05)*12.8),n%2?JADE:PLATINUM,line*(.77-n*.15),n*.13);
   }
  }
 }

 update(b,events){
  const density=this.world.reduced?.22:this.world.quality==='light'?.55:1;
  const finale=b.garlicCasts?.find(c=>c.star===5);
  const spec=GARLIC_STARS[4];
  const hold=finale&&b.time-finale.start>=spec.hold&&b.time-finale.start<spec.release;
  this.gas.reset(hold?finale.start+spec.hold:b.time);
  for(const event of events)this.event(event,density);
  const live=new Set();
  this.pressure=null;
  for(const c of b.garlicCasts??[]){
   live.add(c.id);
   if(!this.casts.has(c.id))this.casts.set(c.id,new Stage(this));
   this.drawCast(b,c,this.casts.get(c.id),density);
   const age=b.garlicTime-c.start;
   const start=c.star===5?spec.release:c.star===4?3.73:Infinity;
   if(age>=start&&age<start+.92)this.pressure={at:c.star===5?CENTER:loc(c),age:age-start,power:c.star===5?1:.67};
  }
  for(const [key,cast] of this.casts)if(!live.has(key)){cast.dispose();this.casts.delete(key);}
  for(const [key,{e,view}] of this.pulses){
   const age=b.garlicTime-e.at;
   if(age>=(e.style==='finish'?1.08:e.style==='pressure'?.94:.70)){view.dispose();this.pulses.delete(key);}
   else if(age>=0)this.pulse(view,e,age,density);
  }
  this.shards=updateStageFragments(this.shards,b.time);
  this.bursts.update(b.time,this.world.reduced);
  this.gas.update(b.time);
 }
 render(renderer,scene,camera){
  if(!this.pressure||this.world.reduced||this.world.quality!=='full')return false;
  const {at,age,power}=this.pressure;
  this.refraction.render(renderer,scene,camera,at,age,power);
  return true;
 }
 clear(){
  this.pressure=null;
  for(const cast of this.casts.values())cast.dispose();
  for(const {view} of this.pulses.values())view.dispose();
  for(const {root} of this.shards)releaseStage(root);
  this.casts.clear();this.pulses.clear();this.shards=[];this.gas.clear();this.bursts.clear();
 }
 dispose(){
  this.clear();this.gas.dispose();this.bursts.dispose();this.refraction.dispose();this.warning.dispose();
  for(const g of this.sharedGeometry)g.dispose();
  for(const m of this.sharedMaterial)m.dispose();
 }
}
function tumble(i,time){return time*(i%2?-3.3:4.9)+i*.74;}
