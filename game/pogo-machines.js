import * as T from './three.js';
import {airMaterial} from './balloon-air.js';
import {TAU} from './pogo-motion.js';

export const STEEL=0x9caeca,INK=0x202539,BRASS=0xcb7c42,GOLD=0xffc577,BLUE=0x57bdff,
 VIOLET=0xab81ff,PINK=0xff50a4,WHITE=0xffead5;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);

class CoilPath extends T.Curve{
 constructor(turns){super();this.turns=turns;}
 getPoint(t,out=V()){return out.set(Math.cos(t*TAU*this.turns),t,Math.sin(t*TAU*this.turns));}
}

function coilGeometry(turns,length,wire,sides){
 const g=new T.TubeGeometry(new CoilPath(turns),length,wire,sides,false);
 const uv=g.attributes.uv,t=new Float32Array(uv.count);
 for(let i=0;i<t.length;i++)t[i]=uv.getX(i);
 g.setAttribute('coilT',new T.BufferAttribute(t,1));
 return g;
}

function gearGeometry(){
 const gear=new T.Shape(),teeth=16;
 for(let k=0;k<teeth*4;k++){
  const a=k/(teeth*4)*TAU,r=k%4===0||k%4===3?.81:1;
  if(k===0)gear.moveTo(r,0);else gear.lineTo(Math.cos(a)*r,Math.sin(a)*r);
 }
 gear.closePath();
 const hole=new T.Path();hole.absarc(0,0,.50,0,TAU,true);gear.holes.push(hole);
 return new T.ExtrudeGeometry(gear,{depth:.105,steps:1,bevelEnabled:true,bevelSegments:1,bevelSize:.026,bevelThickness:.028,curveSegments:16});
}

const SURGE=`
float hash(vec2 p){return fract(sin(dot(p,vec2(31.492,75.15)))*43758.5453);}
float fog(vec2 p){vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+vec2(1)),f.x),f.y);}
`;

export class PogoMachines{
 constructor(){
  this.geometry={
   box:new T.BoxGeometry(1,1,1),shaft:new T.CylinderGeometry(1,1,1,16),cap:new T.CylinderGeometry(.86,1,1,8),
   torus:new T.TorusGeometry(1,.047,8,48),arc:new T.TorusGeometry(1,.066,5,12,TAU*.226),point:new T.IcosahedronGeometry(1,0),sphere:new T.SphereGeometry(1,16,10),
   gear:gearGeometry(),field:new T.PlaneGeometry(2,2),ground:new T.PlaneGeometry(2,2,68,48),
   coil:coilGeometry(4,96,.073,7),towerCoil:coilGeometry(8,180,.057,8),spare:coilGeometry(2,20,.103,4)
  };
  this.materials=new Map();
 }
 material(color,emission=0,metal=true){
  const key=[color,emission,metal].join(':');
  if(!this.materials.has(key))this.materials.set(key,new T.MeshStandardMaterial({
   color,metalness:metal?.69:.10,roughness:metal?.28:.49,
   emissive:emission||0x12152a,emissiveIntensity:emission?.76:.24
  }));
  return this.materials.get(key);
 }
 part(parent,shape,color,x,y,z,sx,sy,sz,emission=0){
  const mesh=new T.Mesh(this.geometry[shape],this.material(color,emission));
  mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);parent.add(mesh);
  return mesh;
 }
 flatRing(parent,color,x,y,z,r,emission=0){
  const ring=this.part(parent,'torus',color,x,y,z,r,r,r,emission);
  ring.rotation.x=-Math.PI/2;
  return ring;
 }
 coil(parent,tower=false,temporary=false){
  const turns=tower?8:4,style=temporary?0x9d7aff:0x91a2c6;
  const material=this.material(style).clone();
  const state={value:new T.Vector4(1,.24,0,0)};
  const diameter={value:1};
  material.onBeforeCompile=shader=>{
   shader.uniforms.pogoState=state;
   shader.uniforms.pogoGauge=diameter;
   shader.vertexShader='attribute float coilT; uniform vec4 pogoState; uniform float pogoGauge; varying float springSegment;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
    springSegment=coilT;
    float a=coilT*${(turns*TAU).toFixed(7)};
    vec3 axis=vec3(cos(a),coilT,sin(a));
    float w=sin(coilT*3.14159)*pogoState.z;
    float twist=a+coilT*coilT*pogoState.z*1.4;
    vec3 wire=(position-axis)*pogoGauge;
    transformed=vec3(cos(twist)*pogoState.y+w,coilT*pogoState.x,sin(twist)*pogoState.y-w*.46)+wire;`);
   shader.fragmentShader='uniform vec4 pogoState; varying float springSegment;\n'+shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
    float bands=pow(.52+.48*sin(springSegment*89.+pogoState.z*4.),2.8);
    totalEmissiveRadiance+=mix(vec3(.11,.045,.49),vec3(1.,.24,.022),min(1.,pogoState.w))
      *(${temporary?'.23':'.025'}+pogoState.w*(.20+.78*bands));`);
  };
  material.customProgramCacheKey=()=>`pogo-coil-${turns}-${temporary}`;
  const mesh=new T.Mesh(tower?this.geometry.towerCoil:this.geometry.coil,material);
  mesh.frustumCulled=false;mesh.userData.disposeMaterial=true;parent.add(mesh);
  return {mesh,state:state.value,diameter};
 }
 spring(parent,temporary=false){
  const root=new T.Group();parent.add(root);
  const coil=this.coil(root,false,temporary);
  const pedal=this.part(root,'cap',temporary?0x8765ba:INK,0,.37,0,.24,.086,.20,temporary?0x502771:0);
  const foot=this.part(root,'cap',STEEL,0,.023,0,.18,.060,.17);
  const rim=this.flatRing(root,temporary?VIOLET:BLUE,0,.04,0,.17,temporary?VIOLET:0x35488d);
  return {root,coil,pedal,foot,rim};
 }
 setSpring(spring,extension,bend,heat){
  const h=.34*Math.max(.14,extension);
  spring.coil.state.set(h,.135+.024*(1-extension),bend*.14,heat);
  spring.coil.diameter.value=.34;
  spring.pedal.position.set(0,h+.034,0);
  spring.pedal.rotation.z=-bend*.45;
  spring.rim.scale.setScalar(.168*(1+heat*.25));
  return h;
 }
 platform(parent,index){
  const root=new T.Group();parent.add(root);
  const trim=index%3===0?PINK:index%3===1?BLUE:GOLD;
  this.part(root,'cap',INK,0,-.062,0,.61,.23,.61);
  this.flatRing(root,BRASS,0,.029,0,.55);
  const coil=this.coil(root);coil.mesh.position.y=.061;
  const head=new T.Group();root.add(head);
  this.part(head,'cap',STEEL,0,.069,0,.51,.14,.51);
  this.part(head,'shaft',INK,0,.144,0,.40,.028,.40);
  this.flatRing(head,trim,0,.162,0,.37,trim);
  this.part(head,'cap',0xd2cdf0,0,.148,0,.17,.036,.17);
  const rams=[],pins=[];
  for(let i=0;i<3;i++){
   const a=i*TAU/3+.42,x=.43*Math.cos(a),z=.43*Math.sin(a);
   this.part(root,'shaft',0x665772,x,.14,z,.056,.22,.056);
   rams.push(this.part(root,'shaft',STEEL,x,.27,z,.032,.29,.032));
   pins.push(this.part(head,'gear',BRASS,x,.165,z,.085,.085,.085));
   pins.at(-1).rotation.x=-Math.PI/2;
  }
  return {root,coil,head,rams,pins};
 }
 stroke(asset,extension,bend,heat,time){
  const top=Math.max(.14,extension);
  asset.head.position.y=top+.062;
  asset.head.rotation.z=bend*.17;
  asset.coil.state.set(top,.28,bend*.19,heat);
  asset.coil.diameter.value=.69;
  for(const ram of asset.rams){ram.position.y=top*.51+.053;ram.scale.y=top;}
  for(const [i,pin] of asset.pins.entries())pin.rotation.z=time*(i%2?-1:1)*6;
 }
 bumper(parent,index){
  const root=new T.Group();parent.add(root);
  const accent=index%2?PINK:BLUE;
  const face=this.part(root,'cap',INK,0,0,0,.69,.16,.69);
  face.rotation.x=Math.PI/2;
  this.part(root,'gear',BRASS,0,0,-.052,.72,.72,.72);
  this.part(root,'torus',accent,0,0,.083,.52,.52,.60,accent);
  this.part(root,'shaft',0x454963,0,0,.12,.29,.18,.29).rotation.x=Math.PI/2;
  this.part(root,'cap',STEEL,0,0,.22,.18,.09,.18).rotation.x=Math.PI/2;
  for(const s of [-1,1])this.part(root,'box',STEEL,.51*s,-.28,.018,.17,.37,.13).rotation.z=.59*s;
  return root;
 }
 pendulum(parent,i){
  const root=new T.Group();parent.add(root);
  const beam=this.part(root,'box',INK,0,-1.12,0,.11,2.25,.14);
  this.part(root,'box',BRASS,0,-1.12,.077,.046,2.05,.030);
  this.part(root,'gear',STEEL,0,0,.06,.32,.32,.88);
  const weight=this.part(root,'sphere',i%2?0x7557a3:0x6c81b5,0,-2.20,0,.54,.54,.54);
  this.flatRing(root,i%2?PINK:BLUE,0,-2.20,0,.54,i%2?PINK:BLUE);
  this.part(root,'torus',BRASS,0,-2.2,0,.53,.53,.53);
  return {root,beam,weight};
 }
 tower(parent,i){
  const root=new T.Group();parent.add(root);
  const drive=this.platform(root,i);
  this.part(root,'cap',INK,0,1.49,0,.51,.20,.51);
  for(let j=0;j<4;j++){
   const a=j*TAU/4;
   this.part(root,'box',STEEL,Math.cos(a)*.51,.71,Math.sin(a)*.51,.065,1.5,.065);
  }
  const lift=this.flatRing(root,i%2?PINK:BLUE,0,1.65,0,.53,i%2?PINK:BLUE);
  return {root,drive,lift};
 }
 disc(parent,radius,accent){
  const root=new T.Group();parent.add(root);
  const band=this.flatRing(root,BRASS,0,0,0,radius);
  this.flatRing(root,accent,0,.045,0,radius*.92,accent);
  this.flatRing(root,INK,0,-.08,0,radius*1.05);
  for(let i=0;i<16;i++){
   const theta=i/16*TAU,x=Math.cos(theta),z=Math.sin(theta);
   const pad=this.part(root,'box',i%2?0x373d56:0x566074,x*radius,-.040,z*radius,radius*.32,.13,radius*.20);
   pad.rotation.y=-theta+Math.PI/2;
   const tooth=this.part(root,'box',BRASS,x*radius*1.08,.033,z*radius*1.08,radius*.112,.13,radius*.13);
   tooth.rotation.y=-theta;
   if(i%2) this.part(root,'cap',STEEL,x*radius*.96,.091,z*radius*.96,radius*.054,.062,radius*.054);
  }
  return {root,band};
 }
 rail(parent,index){
  const root=new T.Group();parent.add(root);
  const phase=index*.19,points=Array.from({length:40},(_,i)=>{
   const f=i/39,a=f*TAU*1.41+phase;
   return V(Math.cos(a)*(4.2-f*.9),.14+f*3.85,Math.sin(a)*3.15);
  });
  const curve=new T.CatmullRomCurve3(points);
  for(const [side,color] of [[-.12,INK],[.12,BRASS]]){
   const path=new T.CatmullRomCurve3(points.map(p=>p.clone().add(V(0,side,0))));
   const m=new T.Mesh(new T.TubeGeometry(path,82,side<0?.071:.046,5,false),this.material(color));
   m.userData.disposeGeometry=true;root.add(m);
  }
  for(let i=0;i<18;i++){
   const p=curve.getPoint(i/17);
   this.part(root,'box',i%3===1?0x8a537a:STEEL,p.x,p.y,p.z,.22,.27,.12);
  }
  return root;
 }
 field(parent,color){
  const mesh=new T.Mesh(this.geometry.field,airMaterial('field',color,0));
  mesh.rotation.x=-Math.PI/2;mesh.position.y=.145;mesh.renderOrder=1;
  mesh.userData.disposeMaterial=true;parent.add(mesh);return mesh;
 }
 ground(parent){
  const mat=new T.ShaderMaterial({
   uniforms:{wave:{value:0},strength:{value:0},clock:{value:0}},
   transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
   vertexShader:`varying vec2 st;uniform float wave,strength,clock;
    void main(){
     st=uv*2.-1.;float r=length(st),shell=r-wave;
     vec3 p=position;p.z+=sin(shell*28.)*exp(-shell*shell*36.)*.26*strength;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
   fragmentShader:`varying vec2 st;uniform float wave,strength,clock;${SURGE}
    void main(){
     float a=atan(st.y,st.x),n=fog(st*13.+clock*.45);
     float d=length(st)+(n-.5)*.032,w=d-wave;
     float edge=(1.-smoothstep(.69,1.,d))*(.55+.45*n);
     float rings=pow(.5+.5*cos(w*57.+sin(a*7.)*.4),7.)*exp(-w*w*40.);
     float front=exp(-w*w*260.);
     vec3 c=mix(vec3(.16,.16,.85),vec3(1.,.52,.11),clamp(.9-front*.8+n*.48,0.,1.));
     gl_FragColor=vec4(c,(rings*.75+front*.28)*edge*strength);
     #include <colorspace_fragment>
    }`
  });
  const mesh=new T.Mesh(this.geometry.ground,mat);
  mesh.rotation.x=-Math.PI/2;mesh.renderOrder=2;
  mesh.userData.disposeMaterial=true;parent.add(mesh);return mesh;
 }
 disposeNode(root){
  root.removeFromParent();
  root.traverse(o=>{
   if(o.userData.disposeMaterial)o.material.dispose();
   if(o.userData.disposeGeometry)o.geometry.dispose();
  });
 }
 dispose(){
  for(const geometry of Object.values(this.geometry))geometry.dispose();
  for(const material of this.materials.values())material.dispose();
 }
}

export class MechanicalInstances extends T.InstancedMesh{
 constructor(geometry,capacity,metal=true){
  super(geometry,new T.MeshStandardMaterial({color:0xffffff,metalness:metal?.57:.06,roughness:.38,
   emissive:0x262143,emissiveIntensity:.25}),capacity);
  this.limit=capacity;this.count=0;this.dummy=new T.Object3D();this.tint=new T.Color();
  this.setColorAt(0,this.tint);
  this.instanceMatrix.setUsage(T.DynamicDrawUsage);this.frustumCulled=false;
 }
 put(x,y,z,sx,sy,sz,color,rx=0,ry=0,rz=0){
  if(this.count>=this.limit||sx<.002||sy<.002)return;
  this.dummy.position.set(x,y,z);this.dummy.rotation.set(rx,ry,rz);this.dummy.scale.set(sx,sy,sz);
  this.dummy.updateMatrix();this.setMatrixAt(this.count,this.dummy.matrix);
  this.setColorAt(this.count++,this.tint.set(color));
 }
 flush(){this.instanceMatrix.needsUpdate=true;this.instanceColor.needsUpdate=true;}
}
