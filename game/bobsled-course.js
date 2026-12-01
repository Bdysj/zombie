import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';
import {sledEase} from './bobsled-model.js';
import {labelTexture} from './visuals.js';

const V=(x,y,z)=>new T.Vector3(x,y,z);
const TAU=2*Math.PI;
const mix=T.MathUtils.lerp;
const glow=(color,opacity=1)=>new T.MeshBasicMaterial({color,transparent:opacity<1,opacity,
 depthWrite:opacity===1,toneMapped:false});
const steel=color=>new T.MeshStandardMaterial({color,metalness:.36,roughness:.43});
export const sledLerp=(t,a,b)=>T.MathUtils.clamp((t-a)/(b-a),0,1);

export function relayPaths(c){
 const z=laneZ(c.lane),end=c.impactX,hit=laneZ(c.impactLane),dir=c.direction;
 return [0,1,2,3].map(i=>new T.CatmullRomCurve3([
  V(c.x,.14,z),V(mix(c.x,end,.31),[.16,.21,.58,1.42][i],z+[0,1.12,-.75,.74][i]),
  V(mix(c.x,end,.71),[.18,.22,1.78,2.87][i],hit+[.05,1.31,-.91,.74][i]),
  V(end,.21,hit),V(end+dir*.47,.36,hit+[.34,-.53,.58,-.8][i]),
  V(mix(c.x,end,.51),.56,z+[-.25,.76,-.70,.48][i]),V(c.x,.23,z)
 ]));
}

function coursePath(x,z,d,i,five){
 const offset=(i-Math.floor((five?5:3)/2));
 const rise=five?.32*(i%3):.17*(i%3);
 const section=(i%2?.35:-.27)+offset*(five?.35:.23);
 const loop=[];
 for(let j=0;j<=12;j++){
  const a=j/12*TAU;
  loop.push(V(x+d*(section+.3+Math.sin(a)*(five?1.23:.84)+j*.23),
   .55+rise+(1-Math.cos(a))*(five?1.25:.94),
   z+offset*(five?1.66:1.03)+j*.024+(five?.36:.24)*Math.sin(a+.75)));
 }
 return new T.CatmullRomCurve3([V(x-d*.93,.24+rise,z+offset*(five?1.69:1.16)),...loop,
  V(x+d*4.26,.54+rise,z+offset*1.27+.45*(i%2?1:-1)),
  V(x+d*5.2,.86+rise,z+offset*1.63),V(x+d*6.05,(five?2.63:1.88)+rise,z+offset*1.52)]);
}

const leg=(x,y,z,rx=0,ry=0,rz=0)=>({x,y,z,rx,ry,rz});

export class SledCourse {
 constructor(world,models,cast){
  this.world=world;this.models=models;this.cast=cast;this.star=cast.star;
  this.root=new T.Group();world.scene.add(this.root);
  this.owned=new Set();this.trackParts=[];this.gates=[];this.flags=[];this.wheels=[];this.gondolas=[];this.mountains=[];this.fans=[];
  this.colors={
   track:this.own(new T.ShaderMaterial({
    uniforms:{time:{value:0},brightness:{value:1}},
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`varying vec2 vUv;varying vec3 n;void main(){vUv=uv;n=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float time,brightness;varying vec2 vUv;varying vec3 n;void main(){
      float current=pow(.5+.5*cos(vUv.x*100.-time*16.+sin(vUv.y*27.)*.9),5.);
      float edge=pow(1.-abs(n.z),2.4);
      float facets=step(.52,fract(vUv.x*31.+floor(vUv.y*10.)*.41));
      vec3 c=mix(vec3(.075,.42,.68),vec3(.71,.95,1.),edge*.61+current*.36+facets*.08);
      gl_FragColor=vec4(c*(.70+current*.45)*brightness,.35+edge*.24+current*.16);
      #include <colorspace_fragment>
    }`
   })),
   red:this.own(steel(0xc63247)),white:this.own(steel(0xf5fbff)),steel:this.own(steel(0x416178)),
   blue:this.own(glow(0x8ce6ff)),signal:this.own(glow(0xff414c)),gold:this.own(glow(0xffd574)),
   mountain:this.own(new T.MeshStandardMaterial({color:0x7798b5,roughness:.91,flatShading:true})),
   cap:this.own(new T.MeshStandardMaterial({color:0xe3f5ff,roughness:.79,flatShading:true})),
  };
  const c=cast,z=laneZ(c.center),five=c.star===5,x=five?cellX(c.direction<0?RULES.cols-1:0):c.x;
  this.paths=c.star===3?relayPaths(c):Array.from({length:five?5:3},(_,i)=>coursePath(x,z,c.direction,i,five));
  if(c.star===3){
   this.track(this.paths[2],.10,.28,5,0,.05,.64);
   this.flagAt(V(mix(c.x,c.impactX,.52),.15,laneZ(c.impactLane)-.88),false);
   return;
  }
  for(const [i,path] of this.paths.entries()){
   this.track(path,five?.18:.154,five?.42:.31,five?8:6,i);
   for(let j=0;j<(five?6:4);j++)this.accelerator(path,.14+j*(five?.128:.214),i+j);
   for(let j=0;j<3;j++){
    const p=path.getPoint(.17+j*.32),t=path.getTangent(.17+j*.32);
    p.z+=(j%2===0?1:-1)*.53;
    this.flagAt(p,j===2);
    if(j!==0)this.obstacle(p,t,i+j);
   }
  }
  this.launch=new T.CatmullRomCurve3([
   V(x-c.direction*.67,.12,z),V(x+c.direction*.48,.34,z),V(x+c.direction*1.42,.76,z-.29),
   V(x+c.direction*2.19,1.57,z-.38),V(x+c.direction*3.85,3.42,z-.14),V(x+c.direction*4.83,4.49,z+.27)
  ]);
  this.ramp=[];
  for(let i=0;i<(five?5:3);i++){
   const offset=(i-(five?2:1))*(five?.90:.59);
   const path=new T.CatmullRomCurve3(this.launch.points.map((v,j)=>V(v.x,v.y+Math.abs(offset)*j*.065,v.z+offset)));
   const first=this.trackParts.length;
   this.track(path,.16,five?.44:.29,5,i);
   this.ramp.push(...this.trackParts.splice(first));
  }
  if(five)this.arena(x,z,c.direction);
 }
 own(item){this.owned.add(item);return item;}
 node(parent,g,m,p,s){
  const out=this.models.mesh(parent,g,m,p.x,p.y,p.z,s[0],s[1],s[2]);
  return out;
 }
 block(parent,key,x,y,z,sx,sy,sz){
  return this.node(parent,this.models.box,this.colors[key],{x,y,z},[sx,sy,sz]);
 }
 track(path,tubeWidth,railGap,count,track,from=0,to=1){
  for(let i=0;i<count;i++){
   const a=mix(from,to,i/count),b=mix(from,to,(i+1)/count),pivot=path.getPoint((a+b)*.5);
   const group=new T.Group();group.position.copy(pivot);this.root.add(group);
   for(const side of [-1,0,1]){
    const points=Array.from({length:9},(_,j)=>{
     const p=path.getPoint(mix(a,b,j/8)).sub(pivot);
     p.z+=side*railGap;p.y+=side===0?0:.10;return p;
    });
    const curve=new T.CatmullRomCurve3(points);
    const g=this.own(new T.TubeGeometry(curve,12,side===0?tubeWidth:.037,6,false));
    if(side===0)g.scale(1,.72,1);
    const rail=this.node(group,g,side===0?this.colors.track:this.colors.blue,V(0,0,0),[1,1,1]);
    if(side!==0)this.world.bloom.mark(rail);
   }
   const ties=new T.InstancedMesh(this.models.box,this.colors.white,3);
   const posts=new T.InstancedMesh(this.models.box,this.colors.steel,4);
   const placement=new T.Object3D();
   for(let j=0;j<3;j++){
    const q=path.getPoint(mix(a,b,(j+.18)/3)).sub(pivot);
    placement.position.set(q.x,q.y-.045,q.z);placement.scale.set(.091,.068,railGap*2.11);
    placement.updateMatrix();ties.setMatrixAt(j,placement.matrix);
    if(j===1)continue;
    for(const [si,side] of [-1,1].entries()){
     placement.position.set(q.x,q.y+.044,q.z+side*railGap);placement.scale.set(.037,.168,.045);
     placement.updateMatrix();posts.setMatrixAt(j+si,placement.matrix);
    }
   }
   group.add(ties,posts);this.own(ties);this.own(posts);
   this.trackParts.push({group,pivot,i,track,gate:a,posts});
  }
 }
 accelerator(path,at,index){
  const p=path.getPoint(at),dir=path.getTangent(at),root=new T.Group(),ring=new T.Group();
  root.position.copy(p).y+=.35;root.quaternion.setFromUnitVectors(V(0,0,1),dir.normalize());
  const g=this.own(new T.TorusGeometry(.45,.036,6,18));
  ring.add(new T.Mesh(g,this.colors.steel));
  for(let i=0;i<8;i++){
   const a=i/8*TAU;
   this.world.bloom.mark(this.block(ring,i%2?'blue':'signal',Math.cos(a)*.45,Math.sin(a)*.45,0,.09,.09,.063));
  }
  root.add(ring);this.root.add(root);
  this.gates.push({root,ring,p:root.position.clone(),at,index});
 }
 flagAt(p,big){
  const root=new T.Group(),cloth=new T.Group();
  root.position.copy(p);this.root.add(root);root.add(cloth);
  const scale=big?1.58:1;
  this.block(root,'steel',0,.36*scale,0,.028,.77*scale,.029);
  cloth.position.y=.71*scale;
  for(let i=0;i<4;i++)for(let j=0;j<2;j++){
   const square=this.block(cloth,(i+j)%2===0?'red':'white',(-.085-i*.101)*scale,-j*.087*scale,0,.102*scale,.088*scale,.018);
   square.userData.phase=i*.5;
  }
  this.flags.push({root,cloth,p:p.clone(),index:this.flags.length});
 }
 obstacle(p,t,index){
  const root=new T.Group(),wheel=new T.Group(),g=this.own(new T.TorusGeometry(.31,.052,6,10));
  root.position.copy(p).y+=.31;
  root.quaternion.setFromUnitVectors(V(0,0,1),t.normalize());root.add(wheel);this.root.add(root);
  wheel.add(new T.Mesh(g,this.colors.steel));
  for(let i=0;i<5;i++){
   const a=i/5*TAU;
   const blade=this.block(wheel,i%2?'blue':'white',Math.cos(a)*.21,Math.sin(a)*.21,0,.39,.07,.063);
   blade.rotation.z=a;
  }
  this.wheels.push({root,wheel,p:root.position.clone(),index});
 }
 mountain(p,w,h,d,rng){
  const root=new T.Group(),n=9,levels=[0,.42,.66,.84,1],rings=[];
  for(const [j,l] of levels.entries()){
   rings.push(Array.from({length:n},(_,i)=>{
    const a=i/n*TAU,r=(1-l)*(.81+rng()*.34);
    return V(xShift(j)+Math.cos(a)*w*r,h*(l+(j>0&&j<4?(rng()-.5)*.13:0)),Math.sin(a)*d*r);
   }));
  }
  function xShift(j){return j*.15;}
  for(let j=0;j<4;j++){
   const coords=[];
   for(let i=0;i<n;i++){
    const k=(i+1)%n;
    for(const v of [rings[j][i],rings[j][k],rings[j+1][i],rings[j][k],rings[j+1][k],rings[j+1][i]])coords.push(v.x,v.y,v.z);
   }
   const g=this.own(new T.BufferGeometry());g.setAttribute('position',new T.Float32BufferAttribute(coords,3));g.computeVertexNormals();
   const mat=j>=2?this.colors.cap:this.colors.mountain;mat.side=T.DoubleSide;
   root.add(new T.Mesh(g,mat));
  }
  root.position.copy(p);this.root.add(root);
  this.mountains.push({root,p,index:this.mountains.length,h,caps:root.children.slice(2)});
 }
 arena(x,z,d){
  const rand=seededRandom(this.cast.id*43);
  for(let i=0;i<7;i++){
   this.mountain(V(x-d*(2.6-i*1.57),-.43,-4.79-.43*(i%2)),1.37+rand()*.82,1.19+rand()*2.11,.85+rand()*.59,rand);
  }
  for(const [i,side] of [-1,1].entries()){
   this.mountain(V(x+d*(.95+i*2.65),.89,-3.98+i*.69),.79,1.06,.83,rand);
   this.flagAt(V(x+d*(1.10+i*3.93),.18,laneZ(side>0?7.9:.45)),true);
  }
  this.cable=new T.CatmullRomCurve3([V(x-d*.97,4.04,-4.55),V(x+d*1.36,3.60,-4.38),
   V(x+d*4.16,3.53,-4.26),V(x+d*6.39,4.53,-4.11)]);
  const cord=this.own(new T.TubeGeometry(this.cable,45,.029,5,false));
  this.cableMesh=new T.Mesh(cord,this.colors.steel);this.root.add(this.cableMesh);
  for(let i=0;i<4;i++){
   const root=new T.Group();this.root.add(root);
   this.block(root,'steel',0,-.22,0,.052,.46,.052);
   this.block(root,'red',0,-.56,0,.47,.39,.31);
   this.block(root,'blue',0,-.52,0,.40,.17,.32);
   this.block(root,'white',0,-.35,0,.50,.07,.33);
   this.gondolas.push({root,index:i});
  }
  for(let i=0;i<3;i++){
   const fan=new T.Group(),root=new T.Group();this.root.add(root);root.add(fan);
   root.position.set(x+d*(.72+i*2.29),.64,i%2===0?-3.63:3.75);
   this.block(root,'steel',0,-.25,0,.16,.50,.21);
   this.block(root,'red',0,-.49,0,.45,.18,.36);
   const ring=this.own(new T.TorusGeometry(.27,.040,6,19));
   fan.add(new T.Mesh(ring,this.colors.white));
   for(let j=0;j<3;j++){
    const a=j/3*TAU;
    const blade=this.block(fan,'blue',Math.cos(a)*.12,Math.sin(a)*.12,0,.26,.067,.05);
    blade.rotation.z=a;
   }
   this.fans.push({root,fan});
  }
  this.finish=new T.Group();this.root.add(this.finish);
  const end=cellX(d<0?0:RULES.cols-1)+d*.27;
  this.finish.position.set(end,0,0);this.finish.rotation.y=d*Math.PI/2;
  this.finishPieces=[];
  for(const side of [-1,1]){
   const pillar=new T.Group();this.finish.add(pillar);pillar.position.x=side*4.5;
   for(let i=0;i<9;i++)this.block(pillar,i%2?'white':'red',0,.12+i*.215,0,.20,.214,.30);
   this.finishPieces.push({node:pillar,pose:leg(side*4.5,0,0)});
  }
  for(let i=0;i<19;i++){
   const x=(i-9)*.48,g=this.block(this.finish,i%2?'white':'red',x,2.01,0,.48,.18,.22);
   this.finishPieces.push({node:g,pose:leg(x,2.01,0)});
  }
  const sign=this.addLabel('FINISH',2.23,.32);
  sign.position.set(end,2.31,0);
  this.finishSign=sign;
  this.signal=new T.Group();this.root.add(this.signal);
  this.signal.position.set(x-d*.55,2.12,z-1.55);
  this.block(this.signal,'steel',0,0,0,1.54,.45,.23);
  this.lights=[];
  for(let i=0;i<3;i++){
   const m=this.own(glow(0x70343b));
   this.lights.push(this.node(this.signal,this.models.ball,m,V((i-1)*.44,0,.125),[.135,.135,.077]));
   this.world.bloom.mark(this.lights[i]);
  }
  this.clock=this.addLabel('3   2   1',1.21,.29);
  this.clock.position.set(x-d*.55,2.52,z-1.55);
  this.clockMaps=Array.from({length:4},(_,i)=>this.own(labelTexture(['3','2','1','GO!'][i],'#e8faff',60)));
  this.finishClock=this.addLabel('FINAL LAP',2,.29);
  this.finishClock.position.set(end,2.65,.01);
  this.finishClockMaps=[this.own(labelTexture('FINAL LAP','#e8faff',54)),this.own(labelTexture('00:00 · GO!','#fff1b3',54))];
 }
 addLabel(text,w,h){
  const map=this.own(labelTexture(text,'#f7faff',54));
  const sprite=new T.Sprite(this.own(new T.SpriteMaterial({map,depthWrite:false,toneMapped:false})));
  sprite.scale.set(w,h,1);this.root.add(sprite);return sprite;
 }
 scatter(item,t,mult=1){
  const {group,pivot,i,track}=item;
  const drift=(i%2?1:-1)*(i*.13+.2)*mult;
  group.position.copy(pivot);group.position.x+=this.cast.direction*t*(i*.49+.8)*mult;
  group.position.y+=t*(.7+i*.19)-t*t*(2.6+track*.4);
  group.position.z+=t*drift;
  group.rotation.set(t*drift*2.1,t*(i%3-1)*.92,t*1.1);
  group.scale.setScalar(Math.max(.03,1-t*.96));
 }
 update(age,quality,motionTime=age){
  const five=this.star===5,appearing=five?1:.02,end=five?7.5:this.star===4?4.5:3;
  this.colors.track.uniforms.time.value=motionTime;
  this.colors.track.uniforms.brightness.value=1+Math.max(0,Math.sin(age*33))*.28*sledEase(age,3.78,4.03)*(1-sledEase(age,5.1,5.3));
  const grow=sledEase(age,appearing,appearing+.65);
  for(const item of this.trackParts){
   const {group,pivot,gate,i,track,posts}=item;
   posts.visible=quality>0||i%2===0;
   const startDrop=five?3.82+i*.112+track*.091:3.49+i*.078;
   const show=sledEase(age,appearing+gate*.27,appearing+gate*.27+.35);
   group.visible=show>.014&&age<end;
   if(age<startDrop){
    group.position.copy(pivot).y-=(1-show)*.51;group.rotation.set(0,0,0);group.scale.setScalar(Math.max(.02,show));
   }else this.scatter(item,sledLerp(age,startDrop,startDrop+(five?2.72:.97)));
  }
  for(const [i,item] of (this.ramp??[]).entries()){
   const {group,pivot,posts}=item;
   posts.visible=quality>0||i%2===0;
   const start=five?5:3.29,show=sledEase(age,start+i%5*.028,start+.35+i%5*.028);
   group.visible=show>.02&&age<end;
   if(age<(five?5.95:4.03)){
    group.position.copy(pivot).y-=(1-show)*1.12;group.scale.setScalar(Math.max(.02,show));group.rotation.z=(1-show)*.21;
   }else this.scatter(item,sledLerp(age,(five?5.95:4.03)+i%5*.034,end),1.8);
  }
  const collapse=sledLerp(age,five?3.8:2.7,end-.12);
  for(const item of [...this.gates,...this.flags,...this.wheels]){
   const {root,ring,cloth,wheel,p,index}=item;
   const d=sledEase(collapse,index%5*.09,.83+index%5*.04);
   const scale=(this.star===3?sledEase(age,.65,1.07)*(1-sledEase(age,2.24,2.98)):grow)*(1-d);
   root.visible=scale>.02&&(quality>0||index%2===0);
   root.position.copy(p).y+=(d*.66-d*d*2);
   root.position.x+=this.cast.direction*d*(1+index%5*.43);
   root.scale.setScalar(Math.max(.02,scale));
   if(ring)ring.rotation.z=motionTime*(2.1+index%4)+d*3;
   if(wheel)wheel.rotation.z=motionTime*(9+index%4)+d*4;
   if(cloth)for(const square of cloth.children){
    const angle=motionTime*9-square.userData.phase*1.9;
    square.position.z=Math.sin(angle)*.049;
    square.rotation.y=Math.cos(angle)*.24+d*2;
   }
  }
  if(!five)return;
  const fade=1-sledEase(age,6.68,7.49);
  this.cableMesh.visible=grow>.09&&age<5.45;
  for(const {root,p,index,h,caps} of this.mountains){
   const appear=sledEase(age,index*.043,1.08+index*.034);
   root.visible=appear*fade>.02;root.scale.setScalar(Math.max(.02,appear*fade));
   root.position.copy(p);root.position.y-=h*(1-appear)*.75;
   root.rotation.z=Math.sin(motionTime*31+index)*.041*sledEase(age,3.72,3.87)*fade;
   for(const [i,cap] of caps.entries()){
    const split=sledLerp(age,3.81+index*.07+i*.06,5.65+index*.051);
    cap.position.x=this.cast.direction*split*(.37+i*.64);
    cap.position.y=split*.46-split*split*(1.35+i*.24);
    cap.position.z=split*(.39+i*.26);
    cap.rotation.z=split*(.2+i*.33);
    cap.visible=split<.995;
   }
  }
  for(const {root,index} of this.gondolas){
   const det=3.87+index*.22,u=sledLerp(age,det,6.51),t=((Math.min(age,det)*.34+index*.244)%1+1)%1;
   this.cable.getPoint(t,root.position);
   root.position.x+=this.cast.direction*u*(2+index*.70);root.position.y+=u*.7-u*u*3.8;root.position.z+=u*(1.28+index*.28);
   const skid=sledLerp(age,6.39,6.79);
   root.position.x+=this.cast.direction*skid*.85;root.position.y=Math.max(.21,root.position.y);
   root.rotation.set(u*(3+index*.7)+skid*3,u*2,.12*Math.sin(motionTime*7+index)+u*6+skid*2.8);
   root.scale.setScalar(Math.max(.01,grow*fade));root.visible=grow*fade>.04;
  }
  for(const {root,fan} of this.fans){
   root.scale.setScalar(Math.max(.01,grow*fade));root.visible=grow*fade>.03;fan.rotation.z=motionTime*(age>=3.8?19:7);
  }
  const signalFade=sledEase(age,.16,.58)*(1-sledEase(age,2.54,2.89));
  this.signal.visible=this.clock.visible=signalFade>.03;
  this.signal.scale.setScalar(Math.max(.04,signalFade));this.clock.material.opacity=signalFade;
  const step=age>=2.3?3:age>=1.69?2:age>=.97?1:0;
  this.clock.material.map=this.clockMaps[step];
  for(const [i,m] of this.lights.entries())m.material.color.setHex(step===3?0x90f9ff:i<=step?0xff5360:0x6c3649);
  const door=sledEase(age,1.02,1.84),bust=sledLerp(age,6.4,7.02);
  this.finish.visible=door>.02&&bust<1;
  this.finish.scale.setScalar(Math.max(.02,door));
  this.finishSign.visible=this.finishClock.visible=this.finish.visible;
  this.finishSign.material.opacity=this.finishClock.material.opacity=door*(1-bust);
  this.finishClock.material.map=this.finishClockMaps[age>=5.5?1:0];
  for(const [i,{node,pose}] of this.finishPieces.entries()){
   node.position.set(pose.x+bust*(i%3-1)*.45,Math.max(.04,pose.y+bust*(1.7+i%3*.3)-bust*bust*3.5),pose.z+bust*(2.2+i%4*.49));
   node.rotation.set(bust*(i%3+1),bust*.8*(i%2?1:-1),bust*(i%3-1)*2);
  }
 }
 dispose(){
  this.root.removeFromParent();
  for(const value of this.owned)value.dispose();
 }
}
