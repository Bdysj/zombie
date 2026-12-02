import * as T from './three.js';
import {TAU,fieldMesh} from './stage-effects.js';
import {seededRandom} from './config.js';
import {AirRibbon} from './balloon-air.js';

export const CYAN=0x83f5da,WHITE=0xeaf9ff,RED=0xff244d,DEEP=0x234e79,GOLD=0xffe4a0;
export const POLAR_QUALITY={
 full:{snow:260,ice:185,fur:88,rage:124,flame:116,earth:112,space:87,wind:66,slabs:38,ribbon:38},
 light:{snow:138,ice:112,fur:49,rage:70,flame:71,earth:74,space:48,wind:36,slabs:26,ribbon:27},
 still:{snow:63,ice:52,fur:22,rage:32,flame:34,earth:32,space:22,wind:18,slabs:16,ribbon:19}
};
export const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
export const p=(t,a,b)=>T.MathUtils.clamp((t-a)/(b-a),0,1);
export const ease=(t,a,b)=>T.MathUtils.smoothstep(t,a,b);
export const crest=(t,a,b,c)=>ease(t,a,b)*(1-ease(t,b,c));
export function node(root,geometry,material){
 const mesh=new T.Mesh(geometry,material);root.add(mesh);return mesh;
}
export function group(root){
 const g=new T.Group();root.add(g);return g;
}

const shaderNoise='float hash(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}'+
 'float noise(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}';

export function iceSkin(color=0x558fc1){
 const t={value:0},stress={value:0};
 const material=new T.MeshPhysicalMaterial({color,metalness:.24,roughness:.25,clearcoat:.83,clearcoatRoughness:.13,
  transparent:true,opacity:.87,side:T.FrontSide,emissive:0x164578,emissiveIntensity:.39});
 material.onBeforeCompile=shader=>{
  shader.uniforms.frostTime=t;shader.uniforms.frostStress=stress;
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float frostTime,frostStress; varying vec3 iceLocal,iceEye;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\niceLocal=position; iceEye=normalize(-(modelViewMatrix*vec4(position,1.)).xyz); transformed+=normal*frostStress*.021*sin(position.y*18.+position.x*9.+frostTime*6.);');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
   '#include <common>\nvarying vec3 iceLocal,iceEye;uniform float frostTime,frostStress;'+shaderNoise)
   .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n'+
    'vec3 pt=iceLocal*9.;float seam=exp(-abs(sin(pt.x+sin(pt.z*1.45+pt.y)*.66+sin(pt.y*2.+pt.x*.1)*.37))*23.);'+
    'float vein=seam*smoothstep(.23,.69,noise(pt.yz));'+
    'float pulse=.63+.37*sin(frostTime*6.4+pt.y*.57);'+
    'float edge=pow(1.-abs(dot(normalize(vNormal),normalize(iceEye))),2.1);'+
    'totalEmissiveRadiance+=vec3(.15,.43,.67)*edge+vec3(1.55,.038,.15)*vein*frostStress*pulse;');
 };
 material.customProgramCacheKey=()=> 'yeti-ice-skin';
 return {material,stress,t};
}

export function crystal(seed=1,sides=6,{pointed=true}={}){
 const rng=seededRandom(seed),positions=[];
 const rim=Array.from({length:sides},(_,i)=>{
  const a=i*TAU/sides+(rng()-.5)*.21,r=.72+rng()*.29;return V(r*Math.cos(a),0,r*Math.sin(a));
 });
 const bottom=rim.map(r=>V(r.x*.48,-.61+rng()*.19,r.z*.48));
 const top=rim.map(r=>V(r.x*(pointed?.76:.84)+.13,.31+rng()*.49,r.z*.71));
 const tip=V(.17,pointed?1.18:.65,.11),foot=V(0,-.70,0);
 const face=(a,b,c)=>positions.push(...a.toArray(),...b.toArray(),...c.toArray());
 for(let i=0;i<sides;i++){
  const j=(i+1)%sides;
  face(bottom[i],rim[i],rim[j]);face(bottom[i],rim[j],bottom[j]);
  face(rim[i],top[i],top[j]);face(rim[i],top[j],rim[j]);face(top[i],tip,top[j]);face(bottom[j],foot,bottom[i]);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.computeVertexNormals();return g;
}
export function glacialSlab(seed,{scale=1}={}){
 const rng=seededRandom(seed),positions=[],colors=[],n=9;
 const upper=Array.from({length:n},(_,i)=>{
  const a=i*TAU/n+(rng()-.5)*.23,r=(.74+.27*rng())*scale;
  return V(Math.cos(a)*r,.09+rng()*.26,Math.sin(a)*r);
 });
 const middle=upper.map(q=>V(q.x*.94,q.y-.23-rng()*.13,q.z*.92));
 const floor=upper.map(q=>V(q.x*(.54+rng()*.29)+.10,q.y-.56-rng()*.29,q.z*(.55+rng()*.25)-.09));
 const snow=new T.Color(0xace7ec),ice=new T.Color(0x396799),rock=new T.Color(0x2b3747),vein=new T.Color(0x715e98);
 const face=(a,b,c,color,factor=1)=>{
  positions.push(...a.toArray(),...b.toArray(),...c.toArray());
  for(let i=0;i<3;i++)colors.push(color.r*factor,color.g*factor,color.b*factor);
 };
 const peak=V(.16,.39,.10);
 for(let i=0;i<n;i++){
  const j=(i+1)%n;
  face(peak,upper[j],upper[i],snow,.71+rng()*.28);
  face(upper[i],upper[j],middle[j],ice);face(upper[i],middle[j],middle[i],i%3?ice:vein,.70+rng()*.28);
  face(middle[i],middle[j],floor[j],rock);face(middle[i],floor[j],floor[i],i%2?rock:ice,.75);
  face(floor[i],floor[j],V(0,-.75,0),rock);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}
export function snowField(root,color=0x7cdeef){
 const m=fieldMesh(new T.PlaneGeometry(2,2),shaderNoise+
  'void main(){vec2 v=q*2.-1.;float a=atan(v.y,v.x),r=length(v);float n=noise(v*10.+vec2(t*.52,-t*.31));'+
  'float edge=1.-smoothstep(.42,.92,r+.16*(n-.4)+.049*sin(a*11.));'+
  'float curl=pow(.5+.5*sin(r*29.-t*4.+n*4.+sin(a*3.)),5.);'+
  'gl_FragColor=vec4(mix(tint,vec3(.92,.99,1.),curl*.65),max(0.,alpha*edge*(.24+n*.53+curl*.34)));}',
  {color,blending:T.NormalBlending});
 m.rotation.x=-Math.PI/2;root.add(m);return m;
}
export function surface(m,t,alpha){
 m.visible=alpha>.003;
 m.material.uniforms.t.value=t;m.material.uniforms.alpha.value=Math.max(0,alpha);
}
export function river(root){
 const m=fieldMesh(new T.PlaneGeometry(2,2),shaderNoise+
  'void main(){vec2 v=q*2.-1.;float n=noise(vec2(q.x*15.-t*1.25,q.y*26.));'+
  'float edge=1.-smoothstep(.58,1.,length(v)+n*.1);'+
  'float current=pow(.5+.5*sin(q.x*42.+q.y*23.-t*8.+n*6.),6.);'+
  'float seam=pow(max(0.,1.-abs(sin(q.x*11.+q.y*44.+n*5.-t*3.))),9.);'+
  'vec3 color=mix(vec3(.025,.061,.15),vec3(.074,.33,.52),current);color+=seam*vec3(.39,.015,.07);'+
  'gl_FragColor=vec4(color,alpha*edge*(.51+.39*n+.09*current));}',{blending:T.NormalBlending});
 m.rotation.x=-Math.PI/2;root.add(m);return m;
}

export function coldFlame(root,color=CYAN){
 const uniforms={t:{value:0},alpha:{value:0},tint:{value:new T.Color(color)}};
 const material=new T.ShaderMaterial({uniforms,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,
  vertexShader:'varying vec2 q;uniform float t;void main(){q=uv;vec3 pt=position;float envelope=sin(uv.x*3.14159);'+
   'pt.yz*=.83+.17*sin(uv.x*24.-t*12.+uv.y*6.283);pt.z+=envelope*.12*sin(uv.x*18.-t*8.);'+
   'gl_Position=projectionMatrix*modelViewMatrix*vec4(pt,1.);}',
  fragmentShader:shaderNoise+'varying vec2 q;uniform float t,alpha;uniform vec3 tint;void main(){'+
   'float n=noise(vec2(q.x*13.-t*2.8,q.y*8.+q.x*2.));'+
   'float flame=pow(.5+.5*sin(q.x*36.-t*15.+q.y*6.283+n*6.),4.);'+
   'float edge=smoothstep(0.,.10,q.x+n*.048)*(1.-smoothstep(.71,1.,q.x+n*.075));'+
   'float vapour=smoothstep(.18,.78,n);vec3 col=mix(tint,vec3(.84,1.,.99),flame*.82);'+
   'gl_FragColor=vec4(col,alpha*edge*(.17+.47*vapour+.36*flame));}'});
 const g=group(root);
 for(let i=0;i<3;i++){
  const points=Array.from({length:25},(_,k)=>{
   const u=k/24,a=u*TAU*1.77+i*TAU/3,rad=.11+u*.32;
   return V(u*2.6,Math.cos(a)*rad-u*.21,Math.sin(a)*rad);
  });
  node(g,new T.TubeGeometry(new T.CatmullRomCurve3(points),30,.15+i*.04,8),material);
 }
 return {group:g,uniforms};
}
export function drawFlame(flame,t,alpha,length,width=1){
 flame.group.visible=alpha>.007;
 flame.uniforms.t.value=t;flame.uniforms.alpha.value=alpha;
 flame.group.scale.set(length,width,width);
}

export function drawClaw(ribbon,t,alpha,origin,side,index,width,big){
 const n=index-2;
 ribbon.trace((u,point)=>{
  const a=-1.17+u*2.64,spread=.18*n,reach=big?2.52:1.08;
  return point.set(origin.x+side*(u*reach+Math.sin(a)*.52+n*.16),
   origin.y+(Math.sin(a)*.79+.16*n)*width,origin.z+(Math.cos(a)*.46+spread)*width);
 },width*(big?.068:.054),alpha,t,big?.68:.22);
}
export const clawTrails=(root,q,count=5)=>{
 const trails=Array.from({length:count},(_,i)=>new AirRibbon(i%4===0?0xa3e8ff:CYAN,q.ribbon));
 for(const trail of trails)root.add(trail);return trails;
};

function snowflake(){
 const shape=new T.Shape();
 for(let i=0;i<24;i++){
  const a=i*TAU/24,r=[1,.25,.47,.25][i%4],x=Math.cos(a)*r,y=Math.sin(a)*r;
  if(i===0)shape.moveTo(x,y);else shape.lineTo(x,y);
 }
 shape.closePath();return new T.ShapeGeometry(shape);
}

function particlePresets(){
 const ice=iceSkin(0x83b8d5).material,clay=new T.MeshStandardMaterial({color:0x607089,roughness:.96});
 const glow=(color,opacity)=>new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,side:T.DoubleSide,toneMapped:false});
 return {
  snow:[snowflake(),glow(WHITE,.64)],ice:[crystal(91,6),ice],
  fur:[new T.TetrahedronGeometry(1),glow(0xd7fcff,.69)],rage:[new T.TetrahedronGeometry(1),glow(RED,.82)],
  flame:[new T.ConeGeometry(.58,2.4,5,1,true),glow(CYAN,.46)],earth:[glacialSlab(75),clay],
  space:[new T.TetrahedronGeometry(1),glow(0xc393ff,.56)],wind:[new T.TorusGeometry(.84,.074,5,15,2.9),glow(0x9af5ff,.42)]
 };
}

export class PolarParticles{
 constructor(root,quality){
  this.bins={};this.o=new T.Object3D();
  for(const [kind,[geometry,material]] of Object.entries(particlePresets())){
   const capacity=quality[kind],mesh=new T.InstancedMesh(geometry,material,capacity);
   mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;mesh.count=0;root.add(mesh);
   this.bins[kind]={mesh,items:[],capacity};
  }
  this.random=seededRandom(3187);
 }
 emit(kind,at,point,{n=20,force=1.4,lift=2.6,size=.1,life=.75,dir=0}={}){
  const {items,capacity}=this.bins[kind],rng=this.random;
  for(let i=0;i<Math.min(n,capacity);i++){
   if(items.length>=capacity)items.shift();
   const a=rng()*TAU,velocity=(.47+rng())*force;
   items.push({at,x:point.x+(rng()-.5)*.34,y:point.y+rng()*.21,z:point.z+(rng()-.5)*.36,
    vx:Math.cos(a)*velocity+dir*force*.58,vy:(.29+rng())*lift,vz:Math.sin(a)*velocity*.79,
    size:size*(.38+rng()*.79),life:life*(.53+.73*rng()),spin:rng()*9-3,a});
  }
 }
 update(t){
  for(const [kind,bin] of Object.entries(this.bins)){
   const gravity=kind==='earth'?9:kind==='ice'?6:1.7;
   let i=0;
   bin.items=bin.items.filter(v=>t-v.at<v.life);
   for(const v of bin.items){
    const age=t-v.at;
    if(age<0)continue;
    const raw=v.y+v.vy*age-gravity*age*age;
    const rebound=raw<.08?Math.max(0,Math.sin(Math.min(1,-raw*.53)*Math.PI)*.38):0;
    const o=this.o,s=v.size*(1-(age/v.life)**1.69);
    o.position.set(v.x+v.vx*age,Math.max(.08,raw)+rebound,v.z+v.vz*age);
    o.rotation.set(v.a+age*v.spin,age*v.spin*1.35,v.a*.72+age*4);
    o.scale.set(s*(kind==='wind'?2:1),s*(kind==='ice'||kind==='flame'?1.83:1),s);
    o.updateMatrix();bin.mesh.setMatrixAt(i++,o.matrix);
   }
   bin.mesh.count=i;bin.mesh.instanceMatrix.needsUpdate=true;
  }
 }
}
