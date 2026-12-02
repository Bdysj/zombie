import * as T from './three.js';
import {RULES,laneZ} from './config.js';
import {clampBoardLane} from './board-occupancy.js';
import {PINK,ARCADE,LADDER,CATAPULT,GIANT,MECH,ROSTER_HOLD,CATAPULT_FINALE_RELEASES,LADDER_FINALE_LANDINGS,MECH_FINALE_PINS} from './final-roster-cards.js';

export const ROSTER_PALETTES={
 [PINK]:[0xfa2d82,0xffabd9,0xf8f2ff,0x6c1948],
 [ARCADE]:[0x43edf6,0xfe428d,0xffcb54,0x291b54],
 [LADDER]:[0xff9c43,0xffdf91,0xf7f1cd,0x584030],
 [CATAPULT]:[0xf29445,0xffd5a3,0xffedd0,0x565c39],
 [GIANT]:[0xc97b39,0xffb761,0xffe2ac,0x503329],
 [MECH]:[0xff792e,0x51cbff,0xfff1d9,0x303f5b]
};
export const progress=(age,from,to)=>T.MathUtils.clamp((age-from)/(to-from),0,1);
const smooth=(age,start,end)=>{const f=progress(age,start,end);return f*f*(3-2*f);};
const ease=(age,start,end)=>progress(age,start,end)**2.45;
const PI=Math.PI;

const shaderVertex=`varying vec2 tex;
void main(){tex=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const fieldShader=`varying vec2 tex;uniform vec3 tint;uniform float strength;uniform float age;uniform float style;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 f=fract(p);f=f*f*(3.-2.*f);vec2 i=floor(p);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){
 vec2 p=tex*2.-1.;float r=length(p);float n=noise(p*4.+age*.17);
 float mask=pow(max(0.,1.-smoothstep(.12,.99,r+(n-.5)*.26)),1.65);
 float wave=.5+.5*sin(r*26.-age*10.+n*5.);
 float seam=pow(max(0.,1.-abs(sin(atan(p.y,p.x)*8.+n*2.))),12.);
 float cloth=pow(.5+.5*sin(p.y*46.+p.x*9.-age*5.),9.);
 float trace=mix(seam,cloth,style);
 gl_FragColor=vec4(tint*(.44+trace*.68+wave*.17),mask*(.27+trace*.61+wave*.2)*strength);
}`;
const scanShader=`varying vec2 tex;uniform vec3 tint;uniform float strength;uniform float age;
void main(){
 vec2 p=tex*2.-1.;float edge=1.-smoothstep(.35,1.,max(abs(p.x),abs(p.y)));
 float beam=pow(.5+.5*sin(p.y*60.-age*9.),6.);
 float sweep=pow(max(0.,1.-abs(p.y-sin(age*2.)*.8)*3.),4.);
 gl_FragColor=vec4(tint,edge*strength*(.13+beam*.25+sweep*.67));
}`;
const columnShader=`varying vec2 tex;uniform vec3 tint;uniform float strength;uniform float age;
void main(){
 vec2 p=tex*2.-1.;float rim=pow(max(0.,1.-abs(p.x)),3.);
 float taper=pow(max(0.,1.-tex.y),.75);
 float wave=.68+.32*sin(p.y*29.-age*21.+p.x*6.);
 gl_FragColor=vec4(tint*(.75+rim*.45),rim*taper*wave*strength);
}`;

export class RosterGeometry{
 constructor(world){
  this.world=world;
  this.box=new T.BoxGeometry(1,1,1);
  this.rock=new T.DodecahedronGeometry(.65,0);
  this.bar=new T.CylinderGeometry(.045,.045,1,7);
  this.hub=new T.CylinderGeometry(.5,.5,1,18);
  this.hook=new T.TorusGeometry(.5,.075,8,28);
  this.half=new T.TorusGeometry(1,.028,5,40,Math.PI*1.48);
  this.sphere=new T.IcosahedronGeometry(.58,2);
  this.ground=new T.PlaneGeometry(2,2);
  this.decal=new T.PlaneGeometry(2,2,14,8);
  this.axis=new T.Vector3(0,1,0);
  this.vector=new T.Vector3();
  this.materials=new Map();
 }
 material(color,style='metal'){
  const name=style+color;
  if(!this.materials.has(name)){
   const mat=style==='glow'?new T.MeshBasicMaterial({color,toneMapped:false}):
    new T.MeshStandardMaterial({color,roughness:style==='rock'?.84:.28,metalness:style==='rock'?.06:.72,
     emissive:color,emissiveIntensity:style==='rock'?.065:.27});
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
  obj.position.copy(a).addScaledVector(this.vector,.5);
  obj.scale.y=this.vector.length();
  obj.quaternion.setFromUnitVectors(this.axis,this.vector.normalize());
  const width=obj.userData.thickness*scale;
  obj.scale.x=width;obj.scale.z=width;
 }
 field(parent,color,cloth=false){
  const material=new T.ShaderMaterial({uniforms:{tint:{value:new T.Color(color)},strength:{value:0},
   age:{value:0},style:{value:cloth?1:0}},vertexShader:shaderVertex,fragmentShader:fieldShader,
   transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending});
  const ground=new T.Mesh(this.ground,material);
  ground.rotation.x=-PI/2;ground.position.y=.048;
  ground.userData.ownMaterial=true;parent.add(ground);
  return ground;
 }
 banner(parent,color){
  const obj=this.field(parent,color,true);
  obj.rotation.set(0,0,0);
  obj.geometry=this.decal;
  return obj;
 }
 screen(parent,color,shader){
  const material=new T.ShaderMaterial({uniforms:{tint:{value:new T.Color(color)},strength:{value:0},age:{value:0}},
   vertexShader:shaderVertex,fragmentShader:shader==='column'?columnShader:scanShader,
   transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending});
  const mesh=new T.Mesh(this.ground,material);
  mesh.userData.ownMaterial=true;
  parent.add(mesh);this.world.bloom.mark(mesh);
  return mesh;
 }
 dispose(){
  for(const g of [this.box,this.rock,this.bar,this.hub,this.hook,this.half,this.sphere,this.ground,this.decal])g.dispose();
  for(const m of this.materials.values())m.dispose();
 }
}

const group=parent=>{const g=new T.Group();parent.add(g);return g;};
const vec=(x,y,z)=>new T.Vector3(x,y,z);
const socket=(parent,x,y,z)=>{const point=new T.Object3D();point.position.set(x,y,z);parent.add(point);return point;};
const groundY=.08;

// Pixel positions in the 240×136 source frames, transformed with the rendered sprite.
const actorSockets={
 [PINK]:{hand:{idle:[100,75]}},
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

export function buildScissor(a,parent,colors){
 const root=group(parent);
 const hinge=a.mesh(root,a.hub,colors[0],0,.025,0,.34,.12,.34);
 const blades=[-1,1].map(side=>{
  const g=group(root);
  g.rotation.z=side*.55;
  const knife=a.block(g,colors[2],-1.10,0,0,2.26,.115,.17);
  knife.rotation.y=side*.035;
  a.block(g,colors[1],-1.04,.064,0,2.12,.026,.065,'glow');
  const tip=a.mesh(g,a.rock,colors[2],-2.2,.001,0,.40,.105,.15);
  tip.rotation.y=side*.27;
  a.mesh(g,a.hook,colors[0],.61,0,0,.71,.46,.6);
  return g;
 });
 return {root,hinge,blades};
}

function shuttle(a,parent,colors){
 const node=group(parent);
 a.mesh(node,a.rock,colors[2],0,0,0,.39,.11,.17);
 a.mesh(node,a.hook,colors[0],0,.015,0,.27,.19,.22);
 a.block(node,colors[1],-.24,0,0,.46,.028,.035,'glow');
 return node;
}

function pinkBuild(a,root,c){
 const colors=c.colors;
 return {shuttles:Array.from({length:c.star===1?0:c.star>=4?6:4},()=>shuttle(a,root,colors)),
  lines:Array.from({length:6},()=>Array.from({length:5},()=>a.beam(root,colors[0],.46,'glow'))),
  screens:c.star===5?[a.banner(root,colors[0]),a.banner(root,colors[1])]:[],
  scissors:Array.from({length:c.star===5?2:c.star>=3?1:0},()=>buildScissor(a,root,colors))};
}

function pinkUpdate(a,c,p,time){
 const st=c.star,full=st===5,close=full?4.6:st===4?2.7:1.8;
 const cut=full?5.2:st===4?3.32:2.2;
 const draw=smooth(time,.12,full?2.6:.79);
 const retract=smooth(time,cut+.13,c.duration-.08);
 const distance=c.maxX-c.x;
 const width=(c.rows.at(-1)===undefined?0:Math.max(...c.rows)-Math.min(...c.rows))*RULES.laneGap;
 const z=laneZ(c.lane),wave=full?Math.min(time,4.3):time;
 const hand=c.hand;
 for(const [i,node] of p.shuttles.entries()){
  const side=i%2?1:-1;
  const start=1+(i>>1);
  const swing=st>=3?Math.sin(wave*5.7+i*1.9):Math.sin(wave*2.75);
  const share=st===2?.5+.49*Math.sin(progress(time,0,1.8)*PI):
   .26+.23*start+swing*.095;
  node.position.set(c.x+distance*share*draw*(1-retract),.3+draw*(.065+.24*start+Math.max(0,swing)*.14),
   z+side*(width*.43+.37)*draw*(1-retract));
  if(st===2)node.position.z=z+side*.11*draw;
  node.rotation.set(swing*.48,-side*wave*1.1,swing*.5);
  node.scale.setScalar((st===1?.25:st===2?.55:1)*draw*(1-retract));
 }
 const current=p.shuttles.filter(n=>n.scale.x>.035);
 for(const [i,parts] of p.lines.entries()){
  for(const line of parts)line.visible=i<current.length&&st>=2;
  if(parts[0].visible){
   const start=i%2===0||st===2?hand:current[(i+2)%current.length].position;
   const end=current[i].position;
   let previous=start;
   for(const [j,line] of parts.entries()){
    const t=(j+1)/parts.length;
    const next=start.clone().lerp(end,t);
    next.y+=Math.sin(t*PI)*(.16*Math.sin(wave*6.5-i*.2)-.27*(1-draw));
    next.z+=Math.sin(t*PI)*.12*Math.cos(wave*4.5+i);
    a.connect(line,previous,next,1-retract*.95);
    previous=next;
   }
  }
 }
 for(const [i,screen] of p.screens.entries()){
  screen.position.set(c.x+distance*.51,1.15+i*.93,z+(i===0?-.52:.42));
  screen.rotation.set(i===0?-.34:.65,Math.sin(wave*2.6)*.12, i===0?.18:-.21);
  screen.scale.set(Math.max(.1,Math.abs(distance)*(.57+i*.04)*draw),(.73+i*.15)*draw,1);
  screen.material.uniforms.age.value=wave;
  screen.material.uniforms.strength.value=(i?.32:.48)*draw*(1-retract);
 }
 for(const [i,part] of p.scissors.entries()){
  const entrance=smooth(time,full?2.7:close,full?4.3:cut-.12);
  const shear=ease(time,close,cut);
  part.root.position.set(c.focus.x+(1-shear)*(i===0?1:-1)*Math.abs(distance)*.35,1.34-entrance*.67,z+(i===0?-1:1)*(1-shear)*.72);
  part.root.rotation.set(-.55+i*.94,i===0?0:PI,-.46*(1-entrance));
  part.root.scale.setScalar(entrance*(full?1.72:1.06)*(1-retract));
  part.blades.forEach((n,j)=>{n.rotation.z=(j===0?-1:1)*(.72*(1-shear)+.04);});
 }
}

function tileComb(a,root,palette,reverse){
 const node=group(root),chips=[];
 for(let i=0;i<18;i++){
  const color=palette[(i+reverse)%3];
  chips.push(a.block(node,color,0,0,0,.23+(i%3)*.11,.15+(i%4)*.12,.13,'glow'));
 }
 const rail=a.beam(node,palette[reverse],1.24,'glow');
 return {node,chips,rail};
}

function arcadeBuild(a,root,c){
 const combs=Array.from({length:c.star>=3?2:1},(_,i)=>tileComb(a,root,c.colors,i));
 if(c.star===5)combs.forEach((comb,i)=>{comb.screen=a.screen(comb.node,c.colors[i],'scan');});
 return {combs};
}

function arcadeUpdate(a,c,p,time){
 const full=c.star===5,cut=full?5.1:c.duration-.5;
 const clock=full?Math.min(time,4.2)+Math.max(0,time-4.5):time;
 const z=laneZ(c.lane),span=c.maxX-c.x;
 for(const [i,{node,chips,rail,screen}] of p.combs.entries()){
  const heads=full?smooth(clock,.8,2.5):smooth(clock,.13,.55);
  const catchUp=smooth(time,full?4.5:cut-.26,cut);
  const fade=1-smooth(time,cut+.10,c.duration);
  const slide=full?.48:Math.sin(clock*6)*.28+.36;
  const sweep=full?(i===0?slide-.4:slide+.48):i===0?slide:1-slide;
  node.position.set(T.MathUtils.lerp(c.x+span*sweep*heads,c.focus.x,catchUp),
   (i===0?.40:1.42)*heads,z);
  node.scale.setScalar(Math.max(.001,heads*fade));
  for(const [j,n] of chips.entries()){
   const beats=Math.floor(clock*(full?12:9));
   const flicker=(j*71+beats*13+i*81)%31/31;
   const row=j%6-2.5;
   n.position.set((flicker-.5)*(1.15-catchUp*.75),((j>>2)%4)*.19, row*.50);
   n.visible=(j+beats)%7!==0||time>cut;
  }
  a.connect(rail,vec(-.1,.17,-1.9),vec(.11,.17,1.9));
  if(screen){
   screen.rotation.y=PI/2;
   screen.scale.set(2.27,1.06,1);
   screen.material.uniforms.age.value=clock;
   screen.material.uniforms.strength.value=.49*fade;
  }
 }
}

function ladder(a,root,colors,rungs){
 const node=group(root),length=rungs*.36,metal=colors[3];
 for(const side of [-1,1])a.block(node,metal,0,.018,side*.37,length,.10,.11);
 for(let j=0;j<rungs;j++){
  const x=(j+.5)*.36-length/2;
  a.block(node,colors[1],x,0,0,.105,.085,.81);
  if(j%2===0)for(const side of [-1,1])a.block(node,colors[2],x,.095,side*.37,.055,.045,.055,'glow');
 }
 for(const x of [-length/2,length/2])a.mesh(node,a.hook,colors[0],x,.09,0,.33,.26,.32);
 const feet=[socket(node,-length/2,-.035,0),socket(node,length/2,-.035,0)];
 return {node,feet,ends:[vec(),vec()],contact:vec()};
}

function ladderBuild(a,root,c){
 const full=c.star===5,colors=c.colors;
 const lanes=full&&c.rows.length>3?[c.rows[0],...c.rows.slice(-2)]:c.rows;
 const spans=Array.from({length:full?lanes.length*3:c.star>=3?lanes.length:1},(_,i)=>ladder(a,root,colors,full?7:5+i%2));
 if(full)spans.forEach((span,i)=>{span.landing=LADDER_FINALE_LANDINGS[i%3];});
 const posts=full?spans.map(()=>a.beam(root,colors[3],2.2)):[];
 const cables=full?posts.map(()=>a.beam(root,colors[0],.60,'glow')):[];
 return {spans,posts,cables,lanes,inset:Math.max(0,1.65-Math.min(...lanes))};
}

function ladderUpdate(a,c,p,time){
 const full=c.star===5,span=c.maxX-c.x;
 for(const [i,{node:bridge,feet,ends,contact,landing:bridgeLanding}] of p.spans.entries()){
  const lane=full?p.lanes[Math.floor(i/3)]:p.lanes[i%p.lanes.length],depth=full?i%3:i;
  const stage=full?depth*.29+Math.abs(lane-c.lane)*.09:depth*.12;
  const open=smooth(time,full?.86+stage:.1+stage,full?2+stage:.72+stage);
  const landing=bridgeLanding??(c.star>=3?c.spec.hits.at(-1).at+stage*.12:c.spec.hits[0].at);
  const fall=ease(time,full?4.8+depth*.18:c.star===4?2.63+stage*.25:c.star===3?1.9+stage:.24,landing);
  const fade=full?smooth(time,5.92+(2-depth)*.12,6.63):smooth(time,c.duration-.43,c.duration-.05);
  const distance=full?(depth+.5)/3:c.star>=3?.36+.13*depth:.12;
  const z=laneZ(full?lane+p.inset*(1-fall):lane);
  bridge.position.set(T.MathUtils.lerp(c.hand.x,c.x+span*distance,open*(1-fade)),
   T.MathUtils.lerp(c.hand.y,.14+(full?1.43:1.35)*(1-fall),open*(1-fade)),
   T.MathUtils.lerp(c.hand.z,z,open*(1-fade)));
  const vault=c.star===2?Math.sin(PI*progress(time,.49,1.19)):0;
  const sweep=c.star===1?Math.sin(PI*progress(time,.28,.78))*.91:0;
  const twist=full?(lane-c.lane)*.06+(.19-depth*.17)*(1-fall):0;
  bridge.rotation.set(twist,(lane-c.lane)*.10+sweep*c.direction,
   c.direction*(.64*(1-open)+((full?.57:.84)-depth*.12)*(1-fall)*open+vault*.3));
  bridge.scale.setScalar((full?.79:c.star>=3?.9:.78)*(1-.8*fade));
  feet.forEach((foot,index)=>c.root.worldToLocal(foot.getWorldPosition(ends[index])));
  const low=ends[ends[0].y<=ends[1].y?0:1];
  const correction=Math.max(0,groundY-low.y)-fall*(1-fade)*Math.max(0,low.y-groundY);
  bridge.position.y+=correction;
  contact.copy(low);contact.y+=correction;
  if(full){
   const x=c.x+span*(depth+.16)/3,y=.14+open*(1-fade)*(1.98-fall*.90);
   a.connect(p.posts[i],vec(x,.08,z),vec(x,y,z));
   const hinge=ends[0].y>ends[1].y?ends[0]:ends[1];
   hinge.y+=correction;
   a.connect(p.cables[i],vec(x,y,z),hinge,.65+fall*.45);
  }
 }
}

function trebuchet(a,root,colors){
 const base=group(root);
 const pivot=group(base);
 for(const side of [-1,1]){
  const z=side*.36;
  a.block(base,colors[3],0,.15,z,1.42,.20,.12);
  for(const sign of [-1,1]){
   const strut=a.block(base,colors[3],sign*.39,.58,z,.12,1,.14);
   strut.rotation.z=sign*.58;
  }
 }
 a.mesh(base,a.hub,colors[1],0,1.06,0,.22,.84,.22).rotation.x=PI/2;
 pivot.position.set(0,1.06,0);
 a.block(pivot,colors[3],.36,0,0,1.47,.15,.17);
 a.mesh(pivot,a.rock,colors[2],-.45,-.14,0,.32,.40,.36,'rock');
 a.block(pivot,colors[0],1.04,0,0,.38,.10,.39);
 for(let i=0;i<3;i++)a.block(pivot,colors[1],.05+i*.32,.093,0,.20,.026,.08,'glow');
 return {base,pivot,tray:socket(pivot,1.04,.15,0)};
}

function catapultBuild(a,root,c){
 const rigs=Array.from({length:c.star===5?4:c.star===4?c.rows.length:1},()=>trebuchet(a,root,c.colors));
 const chief=c.star===5?a.mesh(root,a.rock,c.colors[3],0,0,0,1,1,1,'rock'):null;
 if(chief){
  for(const [y,x,z] of [[.17,.41,.19],[-.13,-.43,-.20],[.39,.1,-.13]]){
   const plate=a.block(chief,c.colors[1],x,y,z,.075,.14,.55,'glow');
   plate.rotation.y=1.7+y;
  }
 }
 return {rigs,chief};
}

function poseCatapultRig(c,rig,i,time){
 const full=c.star===5;
 const unfold=smooth(time,full?1+i*.16:0,full?1.73+i*.19:.27);
 const retreat=smooth(time,c.duration-.67+i*.05,c.duration);
 const lane=full?clampBoardLane(Math.max(2.7,c.lane)+(i%2?1:-1)*(1+i*.38)):c.rows[i];
 const x=c.x-c.direction*(full?1.15+(i>>1)*.81:i*.33);
 rig.base.position.set(x,.08-(1-unfold)*1.1,laneZ(lane));
 rig.base.rotation.y=c.direction<0?PI:0;
 rig.base.scale.setScalar(unfold*(1-retreat)*(full?.94+i*.13:c.star===4?.8:.63));
 const releases=full?[CATAPULT_FINALE_RELEASES[i]]:c.releaseTimes;
 let pitch=-.42;
 for(const at of releases){
  const release=smooth(time,at-.09,at+.08);
  pitch-=.49*smooth(time,at-.48,at-.09)*(1-release);
  pitch+=1.63*release*(1-smooth(time,at+.08,at+.45));
 }
 rig.pivot.rotation.z=T.MathUtils.clamp(pitch,-1.02,1.31);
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
 if(p.chief){
  const t=ease(time,release,c.spec.impact);
  const up=smooth(time,3.85,4.8);
  const fade=1-smooth(time,c.spec.impact,c.spec.impact+.2);
  const origin=p.chiefOrigin;
  p.chief.visible=time>=3.85&&fade>.001;
  p.chief.position.set(T.MathUtils.lerp(origin.x,c.focus.x,t),T.MathUtils.lerp(.50,origin.y,up)*(1-t)+.67*t+Math.sin(t*PI)*1.9,
   T.MathUtils.lerp(origin.z,laneZ(c.focus.lane),t));
  p.chief.rotation.set(-t*1.6,.65-t*2.9,t*.52);
  p.chief.scale.set(1.25*up*fade,1.02*up*fade,1.12*up*fade);
 }
}

function cliff(a,root,colors,i){
 const node=group(root),slope=(i%3-1)*.19;
 for(let j=0;j<4;j++){
  const rock=a.mesh(node,a.rock,j===1?colors[0]:colors[3],j*.45-.44,j*.12,.06*j,1.06,.63+j*.093,.75,'rock');
  rock.rotation.set(-.37+j*.13,slope+j*.30,slope-.1*j);
  const edge=a.block(node,j%2?colors[1]:colors[0],j*.43-.30,.25+j*.14,.30,.64,.04,.063,'glow');
  edge.rotation.z=slope;
 }
 return node;
}

function giantBuild(a,root,c){
 const full=c.star===5;
 const cliffs=Array.from({length:full?12:c.star===4?7:3},(_,i)=>cliff(a,root,c.colors,i));
 const hammer=group(root);
 for(const j of [-1,1])a.mesh(hammer,a.rock,c.colors[j===1?0:3],j*.56,0,0,1.03,.82,.83,'rock');
 a.block(hammer,c.colors[1],.14,.17,.56,1.65,.055,.10,'glow');
 const grip=a.beam(root,c.colors[3],2.6);
 return {cliffs,hammer,grip,striker:socket(hammer,0,-.49,0),contact:vec(),
  strikes:c.spec.hits.filter(hit=>hit.cue.startsWith('hammer'))};
}

function giantUpdate(a,c,p,time){
 const full=c.star===5,span=c.maxX-c.x;
 const hold=c.spec.hold;
 const clock=full?Math.min(time,hold)+Math.max(0,time-hold-ROSTER_HOLD):time;
 const s=Math.min(c.rows.length-1,1);
 for(const [i,w] of p.cliffs.entries()){
  const side=i%2?1:-1;
  const stagger=i*.039+(side>0?.36:0);
  const rise=smooth(clock,full?1+stagger:.46+stagger,full?2.54+stagger:1.3+stagger);
  const press=ease(time,full?4.8+stagger*.38:c.duration-.88,full?5.66+stagger*.24:c.duration-.25);
  const fade=1-smooth(time,full?6.06:c.duration-.37,c.duration);
  const forward=full?.14+.145*Math.floor(i/2):.16+.115*i+press*.09;
  const lane=full?Math.max(1.68,clampBoardLane(Math.max(3.45,c.lane)+side*(1.58+.075*i)*(1-press*.60))):c.rows[i%(s+1)];
  const z=laneZ(lane);
  const height=full?(side>0?.81:1.05):.63;
  w.position.set(c.x+span*forward,.08+rise*(1-press)*height-.37*(1-rise),z);
  w.scale.setScalar(Math.max(.001,rise*fade*(full?.55+i*.023:.62)));
  w.rotation.set(side*(.86-rise*.88+press*.58),(side*.17)+i*.12,-side*(1-rise)*.63);
 }
 const stroke=full?null:p.strikes.reduce((best,next)=>
  !best||Math.abs(time-next.at)<Math.abs(time-best.at)?next:best,null);
 const hit=stroke?.at??c.spec.impact;
 const charge=smooth(clock,full?2.9:hit-.52,full?4.15:hit-.21);
 const drop=ease(time,full?4.8:hit-.21,hit);
 const recover=smooth(time,hit+.08,Math.min(c.duration-.05,hit+.45));
 const hand=c.hand,aim=full?c.focus:c.aim;
 const landing=vec(aim.x,full||c.star!==2?groundY:stroke.cue==='hammerHigh'?1.02:.34,laneZ(aim.lane));
 const reach=drop*(1-recover);
 const offsetZ=full?Math.max(.45,laneZ(3.50)-hand.z):0;
 const tip=hand.clone().add(vec(c.direction*charge*.56,charge*(full?1.56:1.12),charge*offsetZ)).lerp(landing,reach);
 p.hammer.position.copy(tip);
 p.hammer.rotation.set(0,charge*.47,(-charge*.75+drop*.83)*c.direction);
 p.hammer.scale.setScalar((full?1.02:c.star>=3?.58:.38)*(1-.55*recover));
 const offset=c.root.worldToLocal(p.striker.getWorldPosition(p.contact)).sub(tip);
 p.hammer.position.sub(offset);
 p.contact.copy(tip);
 a.connect(p.grip,hand,p.hammer.position,1-recover*.8);
}

function piston(a,root,colors){
 const node=group(root),upper=a.beam(node,colors[3],4),lower=a.beam(node,colors[2],2.8);
 const coolant=a.beam(node,colors[1],1.1,'glow'),heat=a.beam(node,colors[0],1.1,'glow');
 const fist=group(node);
 a.block(fist,colors[3],0,0,0,.31,.38,.33);
 for(const side of [-1,1])a.block(fist,colors[2],side*.25,-.12,0,.12,.42,.28);
 return {upper,lower,coolant,heat,fist};
}

function furnace(a,parent,color,metal){
 const node=group(parent);
 a.mesh(node,a.hub,metal,0,0,0,.82,1.28,.82);
 const rotor=group(node);
 a.mesh(rotor,a.hook,color,0,0,.37,.91,.91,1,'glow');
 a.mesh(rotor,a.sphere,color,0,0,.40,.49,.49,.39,'glow');
 for(let i=0;i<8;i++){
  const tooth=a.block(rotor,metal,0,0,.37,.16,.31,.12);
  tooth.rotation.z=PI*i/4;
  tooth.position.x=Math.sin(-tooth.rotation.z)*.50;
  tooth.position.y=Math.cos(tooth.rotation.z)*.50;
 }
 return {node,rotor,outlet:socket(node,0,0,.55)};
}

function mechBuild(a,root,c){
 const arms=[piston(a,root,c.colors),piston(a,root,c.colors)];
 const tanks=[furnace(a,root,c.colors[1],c.colors[3]),furnace(a,root,c.colors[0],c.colors[3])];
 const pylons=Array.from({length:c.star===5?3:1},()=>{
  const pillar=group(root);
  a.mesh(pillar,a.hub,c.colors[3],0,.74,0,.36,1.55,.36);
  a.mesh(pillar,a.rock,c.colors[2],0,.1,0,.32,.55,.32,'metal');
  for(let i=0;i<4;i++)a.mesh(pillar,a.hook,c.colors[i%2],0,.37+i*.29,0,.44,.44,.52,'glow').rotation.x=PI/2;
  return pillar;
 });
 const feet=Array.from({length:4},()=>a.beam(root,c.colors[3],2.7));
 return {arms,tanks,pylons,feet,cap:socket(pylons.at(-1),0,1.515,0),contact:vec()};
}

function mechUpdate(a,c,p,time){
 const full=c.star===5,z=laneZ(c.lane),destination=c.focus.x;
 const hold=c.spec.hold;
 const clock=full?Math.min(time,hold)+Math.max(0,time-hold-ROSTER_HOLD):time;
 const open=smooth(time,.10,full?2.12:.72);
 const recover=smooth(time,full?7.08:c.duration-.50,c.duration);
 const width=full?1.20:.62,scale=open*(1-recover);
 const peak=full?c.spec.impact:c.spec.hits.at(-1).at;
 const pin=ease(time,full?5.8:peak-.30,peak);
 for(const [i,pillar] of p.pylons.entries()){
  const start=full?MECH_FINALE_PINS[i]:.62;
  const down=ease(time,start,start+.49),pull=smooth(time,c.duration-.78+i*.04,c.duration-.12);
  const main=i===p.pylons.length-1;
  pillar.position.set(main?destination:T.MathUtils.lerp(c.x,c.maxX,i===0?.25:.81),
   .30+(1-down)*1.55-(main?pin*.22:0)+pull*.82,main?laneZ(c.focus.lane):z+(i===0?-1:1)*.78);
  pillar.scale.setScalar((time>=start?1-pull:0)*(full?(main?.96:.68):.46));
 }
 const cap=c.root.worldToLocal(p.cap.getWorldPosition(p.contact));
 const tankZ=full?Math.max(z,laneZ(3.25)):z;
 const upperLane=full?Math.max(0,2-c.lane)/2:0;
 const ready=full?smooth(time,4.2,5.24):.55;
 for(const [i,tank] of p.tanks.entries()){
  const side=i===0?-1:1;
  tank.node.position.set(c.x-c.direction*(.62+open*.25),.88+open*(full?1.22:.79),tankZ+side*width);
  tank.node.rotation.x=PI*.5;
  tank.node.scale.setScalar(scale*(full?1.28:.57));
  tank.rotor.rotation.z=clock*(i===0?3:-3.8)+pin*4;
  const arm=p.arms[i];
  const fore=c.muzzle.clone().add(vec(-c.direction*.43,.16-upperLane*.44,side*.35+upperLane*.38));
  const tip=fore.clone().lerp(cap,ready);
  tip.z+=side*T.MathUtils.lerp(.57,.16,ready);
  tip.y+=.40*(1-ready)+.28*(1-pin);
  if(c.star===3){
   const hit=c.spec.hits[i].at;
   const punch=ease(time,hit-.23,hit)*(1-smooth(time,hit+.04,hit+.27));
   tip.lerp(vec(c.aim.x,.84,laneZ(c.aim.lane)+side*.12),punch);
  }
  const elbow=fore.clone().lerp(tip,.5).add(vec(0,.28-upperLane*.14,side*(.25+width*.28)));
  a.connect(arm.upper,fore,elbow,scale);a.connect(arm.lower,elbow,tip,scale);
  const outlet=c.root.worldToLocal(tank.outlet.getWorldPosition(vec()));
  a.connect(arm.coolant,outlet,elbow,scale*(i===0?1.6:.3));
  a.connect(arm.heat,elbow,tip,scale*(i===1?1.6:.3));
  arm.fist.position.copy(tip);arm.fist.scale.setScalar(scale*(full?1.3:.6));
 }
 for(const [i,foot] of p.feet.entries()){
  const side=i%2===0?-1:1;
  const extend=smooth(time,i*.15,.50+i*.15);
  a.connect(foot,vec(c.x+c.direction*(i<2?-.32:.36),.8,z+side*.44),
   vec(c.x+c.direction*(i<2?-1.10:.69),groundY+(1-extend)*.59,z+side*.94),scale);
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
