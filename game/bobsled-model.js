import * as T from './three.js';
import {laneZ} from './config.js';
import {basicMeleePose} from './melee-basic.js';

export const sledEase=(t,from,to)=>T.MathUtils.smoothstep(t,from,to);
const mix=T.MathUtils.lerp;
const TAU=Math.PI*2;
const zero={x:0,y:0,z:0,yaw:0,pitch:0,bank:0,push:0,tuck:0,impact:0,cheer:0,boost:0};
const arc=(a,start,end)=>Math.sin(Math.PI*T.MathUtils.clamp((a-start)/(end-start),0,1));
const recoil=(t,at)=>{
 const age=t-at;
 return age<0||age>.4?0:Math.cos(age*24)*Math.exp(-age*9);
};

export function sledHeroPose(c,t){
 const p={...zero},z=laneZ(c.lane),dx=(c.impactX-c.x)*c.direction;
 const tuck=(start,end)=>sledEase(t,start,end);
 p.push=1-tuck(.10,.32);
 p.boost=tuck(.13,.25);
 if(c.star===1){
  p.x=-.39*arc(t,.02,.25)+(dx-.88)*tuck(.21,.57)*(1-tuck(.66,1));
  p.impact=recoil(t,.57);p.pitch=.26*p.impact;p.y=.09*Math.abs(p.impact);
  p.tuck=tuck(.14,.29)*(1-tuck(.7,1));p.boost*=1-tuck(.57,.91);
 }else if(c.star===2){
  const drift=tuck(.28,1.38),lunge=tuck(1.38,1.62);
  p.x=((dx-.76)*(.66*drift+.34*lunge))*(1-tuck(1.68,2));
  p.z=arc(t,.28,1.38)*.88*(c.lane>=4?-1:1);
  p.yaw=TAU*drift;p.bank=arc(t,.28,1.38)*.33;
  p.impact=recoil(t,1.62);p.pitch=.19*p.impact;
  p.tuck=tuck(.1,.34)*(1-tuck(1.73,2));p.boost*=1-tuck(1.63,1.95);
 }else if(c.star===3){
  p.tuck=.77*arc(t,.06,3);
  p.x=Math.min(1.5,Math.max(0,dx-.7))*arc(t,.3,3);
  p.bank=.2*Math.sin(t*7)*arc(t,.1,2.65);p.impact=recoil(t,2.68);
  p.boost*=1-tuck(2.7,3);
 }else if(c.star===4){
  p.tuck=.87*arc(t,.3,4.5);
  p.x=1.45*arc(t,.35,4.5);
  p.y=1.6*arc(t,3.3,4.35);p.pitch=-.6*arc(t,3.31,3.9)+.35*arc(t,3.9,4.25);
  p.bank=.27*Math.sin(t*7)*arc(t,.65,3.28);p.impact=recoil(t,4.18);
  p.boost*=1-tuck(4.18,4.47);
 }else{
  const travel=tuck(2.3,2.85),jump=tuck(5,5.5),plunge=tuck(5.8,6.42),returning=tuck(6.56,6.92);
  p.push=.30*(1-tuck(.13,.78));
  p.x=mix((1.52*travel-.9*tuck(3.8,4.9))*(1-jump)+.94*jump,(dx-.36),plunge)*(1-returning);
  p.y=(.39*arc(t,2.28,3.5)+3.15*jump)*(1-plunge);
  p.z=((laneZ(4)-z)*.22)*jump*(1-plunge)+.65*arc(t,6.7,7.43);
  p.pitch=-.45*arc(t,5,5.5)+.48*arc(t,5.8,6.46)+.19*recoil(t,6.45);
  p.yaw=Math.PI*tuck(6.7,7.07)*(1-tuck(7.27,7.5));
  p.bank=.16*Math.sin(t*14)*arc(t,2.25,5.22)+.28*arc(t,6.7,7.22);
  p.tuck=.9*tuck(.18,.87)*(1-tuck(6.63,6.9));
  p.impact=recoil(t,6.45);
  p.cheer=tuck(6.89,7.09)*(1-tuck(7.31,7.5));p.boost=tuck(.12,.65)*(1-tuck(6.52,6.8));
 }
 p.x*=c.direction;
 return p;
}

const sections=[
 [-1.21,.22,.04,.22],[-.99,.44,0,.42],[-.62,.48,-.02,.44],[.31,.48,0,.42],
 [.75,.40,.015,.42],[1.02,.29,.045,.37],[1.20,.17,.095,.30],[1.26,.03,.14,.25]
];

function hullGeometry(){
 const coords=[],indices=[];
 for(const [x,w,bottom,top] of sections)coords.push(
  x,top,-w,x,top-.10,-w*1.02,x,bottom,-w*.68,x,bottom,w*.68,x,top-.10,w*1.02,x,top,w,
  x,top-.09,w*.74,x,bottom+.06,w*.55,x,bottom+.06,-w*.55,x,top-.09,-w*.74);
 for(let i=1;i<sections.length;i++)for(let j=0;j<10;j++){
  const a=(i-1)*10+j,b=(i-1)*10+(j+1)%10,c=10+a,d=10+b;
  indices.push(a,b,c,b,d,c);
 }
 for(let j=1;j<9;j++)indices.push(0,j+1,j,70,70+j,71+j);
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(coords,3));geometry.setIndex(indices);geometry.computeVertexNormals();
 return geometry;
}

function material(color,options={}){
 return new T.MeshStandardMaterial({color,roughness:.62,...options});
}

export class SledModels{
 constructor(world){
  this.world=world;
  this.box=new T.BoxGeometry(1,1,1);this.ball=new T.SphereGeometry(1,12,8);
  this.tube=new T.CylinderGeometry(1,1,1,10);
  this.shell=hullGeometry();
  this.runner=new T.TubeGeometry(new T.CatmullRomCurve3([
   new T.Vector3(-1.06,.06,0),new T.Vector3(-.84,.025,0),new T.Vector3(-.24,.02,0),new T.Vector3(.56,.02,0),
   new T.Vector3(.94,.045,0),new T.Vector3(1.14,.18,0),new T.Vector3(1.17,.29,0)
  ]),20,.039,6,false);
  this.rim=Array.from({length:2},(_,i)=>new T.TubeGeometry(new T.CatmullRomCurve3(sections.map(([x,w,,top])=>
   new T.Vector3(x,top+.005,(i===0?-1:1)*w))),20,.023,6,false));
  this.mat={
   red:material(0xc62535,{metalness:.25,side:T.DoubleSide}),white:material(0xe9f6ff),silver:material(0xa9d3e6,{metalness:.7,roughness:.26}),
   navy:material(0x19304a),skin:material(0x94ae59),skinDark:material(0x657942),mouth:material(0x372630),teeth:material(0xf3e8be),
   pupil:material(0x203138),visor:material(0x437a9b,{metalness:.35}),gold:material(0xf7ba47,{metalness:.61,roughness:.28}),
   jet:new T.MeshBasicMaterial({color:0x9deeff,toneMapped:false}),
   pick:new T.MeshBasicMaterial({colorWrite:false,depthWrite:false})
  };
 }
 mesh(parent,geometry,mat,x,y,z,sx=1,sy=sx,sz=sx){
  const node=new T.Mesh(geometry,mat);
  node.position.set(x,y,z);node.scale.set(sx,sy,sz);parent.add(node);
  return node;
 }
 rider(){
  const {box,ball,mat}=this;
  const body=new T.Group(),torso=new T.Group();
  body.add(torso);
  const part=(g,m,x,y,z,...scale)=>this.mesh(torso,g,mat[m],x,y,z,...scale);
  part(ball,'red',-.015,.145,0,.147,.209,.165);
  part(box,'white',.004,.13,0,.236,.068,.336).rotation.z=.10;
  part(ball,'navy',-.02,-.035,0,.12,.123,.14);
  const skull=new T.Group();skull.position.set(.02,.354,0);torso.add(skull);
  const head=(m,x,y,z,...scale)=>this.mesh(skull,ball,mat[m],x,y,z,...scale);
  head('skin',.025,.05,0,.156,.158,.153);
  head('mouth',.105,-.036,.005,.094,.052,.127);
  head('skinDark',.096,-.07,0,.099,.056,.112);
  for(const side of [-1,1]){
   head('white',.094,.055,side*.125,.076,.071,.057);
   head('pupil',.131,.057,side*.168,.026,.035,.020);
   head('skin',.002,.021,side*.142,.042,.047,.021);
   this.mesh(skull,box,mat.teeth,.172,-.029,side*.037,.028,.024,.032);
  }
  head('red',-.018,.147,0,.185,.123,.169);
  head('white',-.017,.159,0,.175,.118,.042);
  head('visor',.081,.122,0,.124,.031,.155);
  const arms=[],legs=[];
  for(const side of [-1,1]){
   const arm=new T.Group(),elbow=new T.Group(),leg=new T.Group();
   arm.position.set(.015,.237,side*.155);torso.add(arm);
   this.mesh(arm,ball,mat.red,0,-.074,0,.059,.120,.064);
   elbow.position.y=-.165;arm.add(elbow);
   this.mesh(elbow,ball,mat.white,0,-.056,0,.052,.087,.057);
   this.mesh(elbow,ball,mat.skin,.018,-.139,0,.064,.053,.053);
   leg.position.set(.015,-.043,side*.081);body.add(leg);
   this.mesh(leg,ball,mat.navy,0,-.095,0,.061,.149,.064);
   this.mesh(leg,ball,mat.silver,.055,-.236,0,.098,.051,.068);
   arms.push({arm,elbow,side});legs.push(leg);
  }
  return {body,torso,skull,arms,legs};
 }
 racer(){
  const {box,ball,tube,mat}=this;
  const root=new T.Group(),rack=new T.Group(),hull=new T.Group();
  root.add(rack);rack.add(hull);
  this.mesh(hull,this.shell,mat.red,0,.10,0);
  this.mesh(hull,box,mat.navy,-.16,.275,0,1.72,.095,.57);
  for(const [i,side] of [-1,1].entries()){
   this.mesh(hull,this.rim[i],mat.white,0,.104,0);
   this.mesh(hull,this.runner,mat.silver,0,0,side*.34);
   for(const x of [-.71,.12,.73])this.mesh(hull,box,mat.silver,x,.098,side*.325,.075,.16,.04);
   for(let i=0;i<3;i++){
    const badge=this.mesh(hull,box,i===1?mat.red:mat.white,.63+i*.10,.319,side*(.447-i*.036),.095,.124,.024);
    badge.rotation.set(0,side*.32,-.22);
   }
  }
  this.mesh(hull,ball,mat.silver,1.15,.27,0,.114,.069,.193);
  this.world.bloom.mark(this.mesh(hull,ball,mat.jet,1.21,.27,0,.064,.033,.067));
  const crew=Array.from({length:4},()=>this.rider()),jets=[];
  for(const rider of crew)rack.add(rider.body);
  for(const x of [-.72,-.31])for(const z of [-.29,.29]){
   const jet=new T.Group();hull.add(jet);jet.position.set(x,.151,z);
   this.mesh(jet,tube,mat.silver,0,0,0,.095,.16,.095).rotation.z=Math.PI/2;
   const rotor=this.mesh(jet,box,mat.jet,-.094,0,0,.025,.14,.031);
   const flame=this.mesh(jet,ball,mat.jet,-.17,0,0,.20,.039,.039);
   this.world.bloom.mark(rotor);this.world.bloom.mark(flame);jets.push({jet,rotor,flame});
  }
  const collider=this.mesh(rack,box,mat.pick,0,.54,0,2.47,1.18,.88);
  return {root,rack,hull,crew,jets,collider};
 }
 pose(r,u,time,base,phaseTime=time){
  const c=u.sledCast,age=c?Math.max(0,phaseTime-c.start):0;
  const p=c?sledHeroPose(c,age):zero;
  const crewTime=c?.star===5&&age>=5.5&&age<5.8?c.start+5.5:time;
  const basic=basicMeleePose(u.basicMelee,time);
  const walking=u.mode==='walk',biting=basic||u.reserveActionAt!==undefined&&time-u.reserveActionAt<.38;
  const disbanded=u.sledDisbanded&&!c;
  const push=c?p.push:walking&&!u.sledOnIce&&!disbanded?1:0;
  const active=c||walking||biting;
  r.root.position.copy(base);
  r.root.position.x+=p.x;r.root.position.y+=p.y;r.root.position.z+=p.z;
  if(basic){
   const swing=u.basicMelee;
   r.root.position.x+=swing.aimX*basic.reach;
   r.root.position.z+=swing.aimZ*basic.reach;
  }
  r.root.rotation.y=(u.direction<0?Math.PI:0)+p.yaw;
  r.rack.rotation.set(p.bank,0,p.pitch-(basic?.drive??0)*.09);
  r.rack.position.y=-.019*Math.sin(time*22)*(walking&&u.sledOnIce?1:0);
  const breakAt=u.sledDisbandedAt??time-.44;
  const breakup=disbanded?sledEase(time,breakAt,breakAt+.42):0;
  r.hull.visible=breakup<.996;
  r.hull.position.set(-breakup*.48,.23*Math.sin(breakup*Math.PI),breakup*.42);
  r.hull.rotation.set(breakup*.76,breakup*.42,breakup*.21);
  const count=u.sledMembers??4;
  for(const [i,{body,torso,skull,arms,legs}] of r.crew.entries()){
   body.visible=i<count;
   const gait=(active?crewTime:time*.29)*14-i*.39;
   const stride=(disbanded&&walking?1:push)*Math.sin(gait);
   const strideY=Math.abs(stride)*.035;
   const pusher=push*(c?.7:i===count-1?1:0);
   const seated=(1-breakup)*(1-pusher);
   const chomp=biting&&i<2?arc(time-u.reserveActionAt,0,.38):0;
   body.position.set(.65-i*.43-pusher*.27,.23+seated*.21+strideY+.03*Math.sin(gait)*p.tuck,
    mix(pusher*(i%2===0?.28:-.28),i%2===0?.24:-.32,breakup));
   torso.rotation.set(-p.bank*.77,0,-pusher*.59-p.tuck*.65-p.impact*.41-chomp*.68+.045*Math.sin(gait));
   skull.rotation.set(p.bank*.55,0,.21*p.tuck+.12*Math.sin(gait+.7)*p.tuck);
   for(const [index,{arm,elbow,side}] of arms.entries()){
    arm.rotation.set(-side*(.12+p.cheer*.18),0,mix(.56+.42*pusher+.20*stride*(index?1:-1),Math.PI*.97,p.cheer));
    arm.scale.y=1+p.cheer*.44;
    elbow.rotation.z=.54+p.tuck*.25-p.cheer*.24;
    legs[index].rotation.z=.87*seated+stride*.68*(index?1:-1);
   }
  }
  for(const {jet,rotor,flame} of r.jets){
   jet.visible=p.boost>.04;
   rotor.rotation.x=time*35;
   flame.scale.set((.18+.29*p.boost)*(.9+.1*Math.sin(time*54)),.052,.052);
  }
  return p;
 }
 trophy(){
  const cup=new T.Group(),{box,tube,ball,mat}=this;
  this.mesh(cup,tube,mat.gold,0,.29,0,.18,.20,.18);
  this.mesh(cup,tube,mat.gold,0,.115,0,.054,.22,.054);
  this.mesh(cup,box,mat.navy,0,.028,0,.29,.057,.24);
  this.mesh(cup,ball,mat.gold,0,.39,0,.185,.029,.185);
  const handle=new T.TorusGeometry(.095,.019,5,15);
  for(const side of [-1,1])this.world.bloom.mark(this.mesh(cup,handle,mat.gold,side*.194,.294,0,1,.80,1));
  cup.userData.handle=handle;
  return cup;
 }
 dispose(){
  for(const geometry of [this.box,this.ball,this.tube,this.shell,this.runner,...this.rim])geometry.dispose();
  for(const value of Object.values(this.mat))value.dispose();
 }
}
