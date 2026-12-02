import * as T from './three.js';
import {YETI_STARS,YETI_HOLD,YETI_VERDICT} from './yeti-skill.js';
import {clampBoardX} from './board-occupancy.js';
import {laneZ,seededRandom} from './config.js';
import {TAU,luminous,stageTopOffset} from './stage-effects.js';
import {AirRibbon} from './balloon-air.js';
import {CYAN,RED,WHITE,GOLD,V,clawTrails,coldFlame,crest,crystal,drawFlame,ease,group,iceSkin,node,p,snowField,surface} from './yeti-glacier.js';

const up=V(0,1,0),bell=t=>Math.sin(Math.PI*t);
const giantBounds=new T.Box3(V(-1.32,-.12,-.93),V(1.32,2.86,.96));
const bodyMaterial=(color,light)=>new T.MeshStandardMaterial({color,roughness:.82,metalness:.04,emissive:light,emissiveIntensity:.31});
const proportion=(node,x,y,z,sx,sy,sz)=>{node.position.set(x,y,z);node.scale.set(sx,sy,sz);return node;};

export function polarPose(c,t){
 const s=YETI_STARS[c.star-1],star=c.star;
 const blows=s.hits.map(hit=>crest(t,hit.at-.18,hit.at,hit.at+.15));
 const impact=Math.max(...blows),left=Math.max(0,...blows.filter((_,i)=>i%2===0)),right=Math.max(0,...blows.filter((_,i)=>i%2===1));
 let x=c.x,z=laneZ(c.lane),lift=0,lean=0,turn=0,size=1,crouch=0,arm=0;
 if(star===1){
  x+=c.direction*.42*impact;lean=.24*left-.24*right;
  crouch=crest(t,.75,.9,1.14)*.24;arm=impact;
 }else if(star===2){
  const first=bell(p(t,.36,.95)),second=bell(p(t,.91,1.49)),last=bell(p(t,1.43,2.15));
  x=clampBoardX(c.x+c.direction*(first*2.1+second*2.85+last*3.28));
  z+=(first-second)*.73;lift=1.22*crest(t,1.42,1.66,1.89);lean=.35*first-.36*second+.82*last;
  turn=TAU*ease(t,1.52,1.89);crouch=.4*(1-ease(t,.33,.49)+impact*.56);arm=impact;
 }else if(star===3){
  size=T.MathUtils.lerp(1,s.growth,ease(t,.13,.72)*(1-ease(t,2.99,s.duration)));
  x=clampBoardX(c.x+c.direction*(.98*left+.65*right));
  z+=(left-right)*.48;lift=.80*crest(t,2.38,2.60,2.80)+.33*crest(t,.66,.8,.94);
  lean=(left-right)*.25;crouch=.26*crest(t,.04,.37,.60);arm=impact;
 }else if(star===4){
  size=T.MathUtils.lerp(1,s.growth,ease(t,.08,.78)*(1-ease(t,4.89,s.duration)));
  const rush=crest(t,.79,1.07,1.30)+crest(t,1.26,1.56,1.85);
  x=T.MathUtils.lerp(c.x,c.stageX+c.direction*.55,ease(t,.84,1.11)*(1-ease(t,4.91,s.duration)));
  x=clampBoardX(x+c.direction*rush*.67);z+=(crest(t,.85,1.04,1.28)-crest(t,1.28,1.49,1.77))*.95;
  lift=1.79*crest(t,4.14,4.55,4.84);lean=.53*rush+(left-right)*.22;
  turn=TAU*ease(t,2.71,2.91)*.93;crouch=.44*crest(t,0,.28,.76)+.27*rush;
  arm=Math.max(impact,crest(t,1.81,2.16,2.38),crest(t,4.14,4.61,4.90));
 }else{
  const [a,b,d]=s.growth;
  size=(1+(a-1)*ease(t,.8,1.27)+(b-a)*ease(t,2.98,3.37)+(d-b)*ease(t,5.45,6.17));
  size=T.MathUtils.lerp(size,1,ease(t,7.61,s.duration));
  const rush=crest(t,.95,1.26,1.44)+crest(t,1.42,1.62,1.85);
  x=T.MathUtils.lerp(c.x,c.stageX,ease(t,.91,1.15)*(1-ease(t,7.75,s.duration)))+c.direction*rush*1.84;
  z+=(crest(t,.92,1.10,1.39)-crest(t,1.35,1.57,1.82))*.92;
  lift=crest(t,2.96,3.22,3.65)*1.20+crest(t,7.05,7.28,7.47)*1.4;
  lean=(left-right)*.28+crest(t,1.8,2.12,2.46)*.45;
  crouch=.55*crest(t,0,.53,.89)+.30*rush;
  arm=Math.max(impact,crest(t,1.72,2.27,2.72),crest(t,6.02,6.73,7.00),crest(t,7.11,7.41,7.73));
 }
 return {x,z,lift,lean,turn,size,crouch,arm,left,right,impact};
}

function segment(n,from,to,radius){
 n.position.copy(from).lerp(to,.50);const axis=to.clone().sub(from);
 const length=axis.length();
 n.scale.set(radius,Math.max(.02,length*.52),radius);
 if(length>.001)n.quaternion.setFromUnitVectors(up,axis.multiplyScalar(1/length));
}

export class GlacierYeti {
 constructor(root,q,cast,world){
  const g=this.root=group(root);this.cast=cast;this.world=world;this.q=q;
  const fur=bodyMaterial(0x9cc2d6,0x284366),dark=bodyMaterial(0x374f74,0x192e53),face=bodyMaterial(0xa5b6c1,0x255269);
  this.ice=iceSkin(0x7cc6df);this.plates=iceSkin(0x3e729b);this.clear=iceSkin(0x90caef);
  this.clear.material.opacity=.66;
  const faceted=new T.IcosahedronGeometry(1,1);
  this.body=group(g);this.chest=proportion(node(this.body,faceted,fur),0,1.23,0,.57,.80,.40);
  proportion(node(this.body,faceted,dark),0,.66,.01,.44,.39,.31);
  const faceG=this.face=group(this.body);faceG.position.set(0,1.94,.10);
  proportion(node(faceG,faceted,fur),0,.13,-.06,.43,.45,.34);
  proportion(node(faceG,faceted,face),0,-.018,.18,.339,.32,.21);
  const tuft=crystal(519,5);
  for(let k=0;k<11;k++){
   const a=k*TAU/11,side=Math.sign(Math.cos(a))||1;
   const whisker=proportion(node(faceG,tuft,fur),Math.cos(a)*.35,-.02+Math.sin(a)*.34,
    .12-.20*Math.abs(Math.sin(a)),.081,.166+.083*Math.abs(Math.cos(a)),.070);
   whisker.rotation.set(.43+Math.sin(a)*.62,side*.21,-a+Math.PI*.56);
  }
  const maw=this.maw=proportion(node(faceG,faceted,new T.MeshBasicMaterial({color:0x131c31})),0,-.15,.29,.275,.106,.098);
  for(let i=0;i<7;i++) {
   const fang=node(faceG,crystal(i+71,5),bodyMaterial(WHITE,0x497894));fang.position.set((i-3)*.071,-.11,.359);
   fang.scale.set(.037,.066+(i%2)*.028,.035);fang.rotation.z=Math.PI+(i-3)*.061;
  }
  this.eyes=[-1,1].map(side=>{
   const eye=group(faceG);eye.position.set(side*.142,.070,.343);eye.rotation.z=side*.24;
   proportion(node(eye,faceted,luminous(RED,.94)),0,0,0,.116,.041,.033);
   const pupil=proportion(node(eye,faceted,luminous(GOLD,.81)),side*.019,.004,.018,.021,.019,.013);
   world.bloom.mark(pupil);return eye;
  });
  this.heart=node(this.body,crystal(755,7),luminous(RED,.93));
  this.heart.position.set(0,1.36,.392);world.bloom.mark(this.heart);
  this.armor=[];
  const mount=(parent,seed,x,y,z,sx,sy,sz,rx,rz,layer)=>{
   const m=node(parent,crystal(seed,5+seed%3),layer===2?this.clear.material:layer===1?this.ice.material:this.plates.material);
   return {m,x,y,z,sx,sy,sz,rx,rz,layer,seed};
  };
  for(let i=0;i<9;i++){
   const side=i%2===0?-1:1,row=Math.floor(i/2);
   this.armor.push(mount(this.body,i+41,side*(.11+row*.06),.85+row*.18,.39-row*.037,.18+row*.036,.15+row*.031,.15,.24,side*.41,0));
  }
  this.spines=[];
  for(let i=0;i<15;i++){
   const layer=Math.floor(i/5),j=i%5;
   const spine=mount(this.body,i+821,(j-2)*(.19+layer*.03),1.45+.13*j+.13*layer,-.26-layer*.04,
    .131+layer*.04,.29+j*.076+layer*.092,.129+layer*.02,-.64-layer*.18,(j-2)*-.24,layer);
   this.spines.push(spine);
  }
  this.limbs=[-1,1].map(side=>{
   const top=node(this.body,faceted,fur),shin=node(this.body,faceted,dark),foot=node(this.body,faceted,face);
   const upper=node(this.body,faceted,fur),fore=node(this.body,faceted,dark),hand=group(this.body);
   const palm=proportion(node(hand,faceted,this.plates.material),0,.02,0,.24,.19,.22);
   const talons=[];
   for(let k=0;k<5;k++){
    const talon=mount(hand,114+k+side*3,(k-2)*.079,-.225,.02,.044,.15+(2-Math.abs(k-2))*.032,.062,.32,(k-2)*.14,1);
    talons.push(talon);
   }
   for(let k=0;k<4;k++)this.armor.push(mount(hand,630+k+side,.05+(k%2-.5)*.23,.02+(k-1.5)*.097,.179,
    .126,.135,.102,-.31,(k-1.7)*.31,1));
   const shoulder=mount(this.body,722+side,.67*side,1.59,.04,.29,.31,.29,-.16,-side*.42,0);this.armor.push(shoulder);
   return {side,top,shin,foot,upper,fore,hand,palm,talons,shoulder,elbowMount:node(this.body,crystal(217+side,5),this.ice.material)};
  });
  this.aurora=Array.from({length:5},(_,i)=>{const r=new AirRibbon(i%2?0xb282ff:CYAN,q.ribbon);this.body.add(r);return r;});
  this.eyeTrail=clawTrails(this.body,q,2);
  this.breath=coldFlame(root);
  this.hands=this.limbs.map(({hand})=>hand);
  this.flames=[coldFlame(this.body,CYAN),coldFlame(this.body,0x7295ff),coldFlame(this.body,GOLD)];
  this.tmp=V();this.height=2.5;
 }

 coat(part,t,amount,loss){
  const {m,x,y,z,sx,sy,sz,rx,rz,seed}=part;
  m.visible=amount>.023;
  m.position.set(x*(1+loss*.34),y+loss*.14,z+loss*.33);
  m.rotation.set(rx+loss*.52,seed*.71+loss*3.3,rz+loss*(x<0?-1:1)*1.42);
  m.scale.set(Math.max(.002,sx*amount),Math.max(.002,sy*amount),Math.max(.002,sz*amount));
 }

 update(t,pose,banks){
  const c=this.cast,star=c.star,size=pose.size,huge=star===5?ease(t,5.45,6.2)*(1-ease(t,7.7,8.8)):0;
  const detailed=star>=3&&(size>1.56||huge>.01);
  this.root.visible=detailed;
  if(!detailed){this.breath.group.visible=false;return;}
  const scale=size*1.12/this.height;
  // The battle camera is orthographic. Compress the monsters' projected depth so the head
  // and claws share the frame with the plants, while later stages still loom behind the field.
  const framing=1/(1+Math.max(0,size-3)*.084);
  const visual=scale*framing/(1+1.48*huge);
  const low=T.MathUtils.lerp(Math.min(.79,Math.max(0,size-3)*.153),.24,huge);
  const z=T.MathUtils.lerp(pose.z,T.MathUtils.clamp(pose.z,laneZ(3.25),laneZ(4.75)),huge)-huge*.62;
  this.root.position.set(pose.x,.058+pose.lift*(1-.46*huge)-low,z);
  this.root.scale.set(visual*(1+huge*.14),visual,visual*(1-huge*.17));
  const direction=c.direction;
  const pivot=(star===4?pose.turn*.22:pose.turn)+direction*.24*pose.impact;
  this.body.rotation.set(pose.crouch*.56,direction*(Math.PI*.29-huge*.53)+pivot,-pose.lean*.54);
  if(star===5)this.root.position.y-=stageTopOffset(this.world.camera,this.body,giantBounds,.86);
  this.chest.scale.set(.57+huge*.14,.80-.18*pose.crouch,.40+huge*.13);
  const frenzy=star===5?ease(t,.52,1.01)*(1-ease(t,8.01,8.8)):ease(t,.1,.52);
  const fade=1-ease(t,YETI_STARS[star-1].duration-.5,YETI_STARS[star-1].duration);
  const shattered=star===3?Math.max(crest(t,1.72,1.89,2.1),crest(t,2.07,2.22,2.49),crest(t,2.71,2.86,3.16)):
   star===4?crest(t,4.83,4.93,5.19):Math.max(crest(t,5.37,5.55,5.80),crest(t,7.49,7.75,8.65));
  [...this.armor,...this.spines].forEach((part,i)=>{
   const layer=part.layer,progress=ease(t,.16+(i%9)*.048,.48+(i%9)*.071);
   const additional=layer===2?(star===5?ease(t,3.0,3.43):star===4?.88:0):1;
   const loss=shattered*(.43+(i%4)*.13);
   this.coat(part,t,progress*additional*fade*(1-loss)*(1+huge*.32),loss);
  });
  const pulse=(.64+.36*Math.sin(t*(8+huge*7))**2);
  this.heart.visible=star===5;
  this.heart.scale.setScalar((.134+huge*.119)*pulse);
  this.face.rotation.set(-.26*pose.impact-.13*huge,0,.07*Math.sin(t*8));
  this.maw.scale.y=.097+pose.impact*.13+huge*.08;
  const width=Math.max(0,1-huge*.34);
  const finalClaw=star===5?crest(t,7.18,7.40,7.68):0;
  const grapple=star===5?crest(t,6.07,6.64,7.00):0;
  const weapon=star===4?crest(t,1.78,2.59,3.13):star===5?crest(t,4.2,4.91,5.52):0;
  const floorDrive=star===4?crest(t,4.51,4.84,5.03):star===5?crest(t,6.91,7.41,7.51):0;
  this.limbs.forEach((limb,i)=>{
   const {side,upper,fore,hand,top,shin,foot,talons,palm,shoulder,elbowMount}=limb;
   const strike=i===0?pose.left:pose.right;
   const cycling=Math.sin(t*(star===4?19:14)+i*Math.PI)*pose.crouch;
   const hip=V(side*.30,.69,0),knee=V(side*.33,.36+cycling*.14,.11+cycling*.24),toe=V(side*.38,.074,.20-cycling*.24);
   segment(top,hip,knee,.23);segment(shin,knee,toe,.18);
   foot.position.copy(toe);foot.scale.set(.21,.102,.30);
   const arm=V(side*(.58+huge*.14),1.57-pose.crouch*.48,.028);
   const length=(.41+.31*strike+.56*grapple+.50*huge);
   const elbow=V(side*(.79+.24*weapon+.46*grapple),1.02+.31*strike+.48*grapple,.10+length*.19);
   const wrist=V(side*(.75+.61*grapple+.48*huge+.27*weapon)*(1-.55*finalClaw),.63+(.91-.58*weapon)*strike+weapon*.34+grapple*.60+huge*1.15-floorDrive*.51,
    .13+length*.87+finalClaw*.28+floorDrive*.17);
   if(banks&&grapple>.015){
    const grip=banks[i].holdPoint.getWorldPosition(this.tmp);
    this.body.worldToLocal(grip);
    wrist.lerp(grip,Math.min(1,grapple*1.68));
    elbow.lerp(arm.clone().lerp(wrist,.47).add(V(side*.35,.11,.23)),grapple*.95);
   }
   segment(upper,arm,elbow,.23+.057*huge);segment(fore,elbow,wrist,.24+.112*huge+floorDrive*.06);
   hand.position.copy(wrist);hand.rotation.set(-.39*strike-floorDrive*.66,.35*side-1.3*side*finalClaw,
    -side*(.14+.41*weapon-.62*grapple+.68*finalClaw));
   palm.scale.set(.24+floorDrive*.14+huge*.04,.19+floorDrive*.13,.22+floorDrive*.13);
   elbowMount.position.copy(elbow);elbowMount.scale.set(.21,.26,.20).multiplyScalar(fade*(.65+huge*.34));
   elbowMount.rotation.set(-.19+frenzy*.71,i*.8,side*.26);
   shoulder.m.position.copy(arm);shoulder.m.position.y+=.09;
   talons.forEach((part,k)=>this.coat(part,t,(1+strike*.23+huge*.46)*fade*ease(t,.19+k*.035,.55+k*.04)*(1-shattered*.55),shattered));
  });
  for(const skin of [this.ice,this.plates,this.clear]){
   skin.t.value=t;skin.stress.value=(.5+2.9*huge+frenzy+pose.impact*.64)*fade;
  }
  this.eyes.forEach((eye,i)=>{eye.scale.set(1.02+huge*.79+i*.035,.81+pulse*.19,1);});
  const focus=star===5?ease(t,YETI_HOLD-.23,YETI_HOLD)*(1-ease(t,YETI_VERDICT+.12,YETI_VERDICT+.52)):0;
  this.eyeTrail.forEach((r,i)=>r.trace((u,v)=>v.set((i?1:-1)*(.12+u*.45),2.05+.11*u*Math.sin(t*16-u*22),.43+u*.21),
   .027+huge*.024,huge*.65*fade,t,.83));
  this.aurora.forEach((r,i)=>r.trace((u,v)=>v.set((i-2)*.19+Math.sin(t*8-u*9+i)*.13*u,1.87+u*.53+.12*u*Math.sin(u*13+t*5),-.19-u*.57),.041+huge*.08,huge*(.82-.40*focus)*fade,t,.92));
  this.flames.forEach((f,i)=>{
   f.group.position.set((i-1)*.39,1.61+i*.11,-.31);f.group.rotation.set(i*.18,-.31+i*.23,1.41);
   drawFlame(f,t*1.3,fade*(star===4?ease(t,2.95,3.29):ease(t,5.4,6.15))*.58,.34+.15*huge,.45+huge*.15);
  });
  const breathing=star===5?Math.max(.31*crest(t,1.01,1.38,1.75),.71*crest(t,3.49,3.74,4.01),crest(t,6.94,7.15,7.39)):.41*crest(t,.51,.94,1.18);
  if(breathing>.007){
   this.maw.getWorldPosition(this.tmp);
   this.root.parent.worldToLocal(this.tmp);
   this.breath.group.position.copy(this.tmp);this.breath.group.rotation.set(0,direction===1?.085:Math.PI+.085,-direction*.20);
   drawFlame(this.breath,t,breathing*fade*(1-.68*focus),1+huge*(2.8-.94*focus),width+huge*(1.40-.80*focus));
  }else this.breath.group.visible=false;
 }
}

export function clawSocket(root){
 const g=group(root),ice=iceSkin();
 const fore=node(g,crystal(127,7),ice.material),claws=Array.from({length:5},(_,i)=>{
  const m=node(g,crystal(811+i,5),ice.material);m.position.set(.13+i*.035,0,(i-2)*.046);
  m.rotation.z=-1.27+(i-2)*.14;m.scale.set(.045,.13+(2-Math.abs(i-2))*.038,.038);return m;
 });
 fore.rotation.z=-Math.PI/2;fore.scale.set(.15,.24,.132);
 return {g,ice,claws};
}

export function weaponMesh(root,seed,doubleBlade=false){
 const g=group(root),rock=bodyMaterial(0x364a64,0x273b63),ice=iceSkin(0x80d8ea),n=doubleBlade?7:5;
 const haft=node(g,new T.CylinderGeometry(.071,.101,1.6,7),rock);haft.position.y=.55;
 const outline=doubleBlade?[[0,.30],[.47,.72],[.37,1.08],[.49,1.47],[.21,1.92],[-.13,1.77],[-.31,1.38],[-.235,.72]]:
  [[-.20,.80],[.10,.88],[.48,.59],[.72,.75],[.84,1.15],[.69,1.65],[.39,1.52],[.07,1.44],[-.26,1.17]];
 const shape=new T.Shape();
 outline.forEach(([x,y],i)=>{if(i)shape.lineTo(x,y);else shape.moveTo(x,y);});shape.closePath();
 const bevel=new T.ExtrudeGeometry(shape,{depth:.18,bevelEnabled:true,bevelSize:.050,bevelThickness:.057,bevelSegments:2,steps:1}).translate(0,0,-.090);
 const blade=node(g,bevel,ice.material),edge=node(g,new T.TubeGeometry(
  new T.CatmullRomCurve3(outline.slice(2,6).map(([x,y])=>V(x,y,.132))),15,.022,6),luminous(0xa3ffff,.77));
 const shell=[];for(let k=0;k<n;k++){
  const m=node(g,crystal(seed+k,5+k%3),ice.material);const side=k%2===0?-1:1;
  const f=k/Math.max(1,n-1),x=doubleBlade?side*.15+Math.sin(f*Math.PI)*.26:side*(.18+f*.36);
  const y=doubleBlade?.83+f*.81:.89+(k%3)*.19;
  const shape=V(.11+f*.11,.34-f*.11,.11+(.053*(k%2)));
  m.position.set(x,y,0);m.rotation.z=side*(doubleBlade?.27:.88);
  shell.push({m,x,y,shape,side,k});
 }
 return {g,ice,shell,haft,blade,edge};
}
export function poseWeapon(weapon,t,alpha,assembly,shatter){
 weapon.g.visible=alpha>.007;
 weapon.ice.t.value=t;weapon.ice.stress.value=.85+1.3*shatter;
 weapon.haft.visible=assembly>.32&&shatter<.82;
 for(const mesh of [weapon.blade,weapon.edge]){
  mesh.visible=assembly>.29&&shatter<.84;
  mesh.scale.set(assembly*(1-shatter*.37),assembly*(1-shatter*.39),1+shatter*.56);
 }
 weapon.edge.material.opacity=alpha*(1-shatter)*.86;
 for(const {m,x,y,shape,side,k} of weapon.shell){
  m.position.set(x*(.43+.57*assembly)+shatter*side*(.28+k*.18),y*(.59+.41*assembly)-shatter*shatter*k*.16,shatter*side*.68);
  m.rotation.z=side*(.35+.44*assembly+shatter*2.8);
  m.scale.copy(shape).multiplyScalar((.56+.44*assembly)*alpha*(1-shatter*.86));
 }
}
