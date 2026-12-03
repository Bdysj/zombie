import * as T from './three.js';
import {TAU,fieldMesh} from './stage-effects.js';
import {seededRandom} from './config.js';
import {AirRibbon} from './balloon-air.js';

export const CYAN=0x7cf2ff,ICE_BLUE=0x3ea8e8,WHITE=0xeefaff,RED=0xff355e,DEEP=0x16385e,GOLD=0xffe4a0,VIOLET=0x9c82ff;
export const POLAR_QUALITY={
 full:{snow:220,ice:170,fur:72,rage:96,flame:96,earth:88,space:80,wind:60,slabs:26,ribbon:34},
 light:{snow:120,ice:96,fur:42,rage:56,flame:56,earth:52,space:44,wind:32,slabs:18,ribbon:24},
 still:{snow:56,ice:46,fur:20,rage:26,flame:28,earth:24,space:20,wind:16,slabs:12,ribbon:16}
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

export function iceSkin(color=0x66c6f0,{opacity=.84,emissive=0x18558c}={}){
 const t={value:0},stress={value:0};
 const material=new T.MeshPhysicalMaterial({color,metalness:.18,roughness:.16,clearcoat:.92,clearcoatRoughness:.09,
  transparent:true,opacity,side:T.FrontSide,emissive,emissiveIntensity:.48});
 material.onBeforeCompile=shader=>{
  shader.uniforms.frostTime=t;shader.uniforms.frostStress=stress;
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float frostTime,frostStress; varying vec3 iceLocal,iceEye;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\niceLocal=position; iceEye=normalize(-(modelViewMatrix*vec4(position,1.)).xyz); transformed+=normal*frostStress*.014*sin(position.y*16.+position.x*8.+frostTime*5.);');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
   '#include <common>\nvarying vec3 iceLocal,iceEye;uniform float frostTime,frostStress;'+shaderNoise)
   .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n'+
    'vec3 pt=iceLocal*8.;float seam=exp(-abs(sin(pt.x+sin(pt.z*1.4+pt.y)*.62+sin(pt.y*2.+pt.x*.15)*.34))*20.);'+
    'float vein=seam*smoothstep(.26,.72,noise(pt.yz));'+
    'float pulse=.66+.34*sin(frostTime*5.5+pt.y*.65);'+
    'float edge=pow(1.-abs(dot(normalize(vNormal),normalize(iceEye))),2.2);'+
    'totalEmissiveRadiance+=vec3(.24,.68,.95)*edge*1.25+mix(vec3(.26,.85,1.),vec3(1.,.26,.45),clamp(frostStress*.28,0.,1.))*vein*frostStress*pulse*.85;');
 };
 material.customProgramCacheKey=()=>'yeti-ice-skin-v2';
 return {material,stress,t};
}

export function crystal(seed=1,sides=6,{pointed=true}={}){
 const rng=seededRandom(seed),positions=[];
 const rim=Array.from({length:sides},(_,i)=>{
  const a=i*TAU/sides+(rng()-.5)*.18,r=.68+rng()*.26;return V(r*Math.cos(a),0,r*Math.sin(a));
 });
 const bottom=rim.map(r=>V(r.x*.46,-.56+rng()*.16,r.z*.46));
 const top=rim.map(r=>V(r.x*(pointed?.72:.82)+.09,.36+rng()*.44,r.z*.68));
 const tip=V(.12,pointed?1.24:.68,.08),foot=V(0,-.66,0);
 const face=(a,b,c)=>positions.push(...a.toArray(),...b.toArray(),...c.toArray());
 for(let i=0;i<sides;i++){
  const j=(i+1)%sides;
  face(bottom[i],rim[i],rim[j]);face(bottom[i],rim[j],bottom[j]);
  face(rim[i],top[i],top[j]);face(rim[i],top[j],rim[j]);face(top[i],tip,top[j]);face(bottom[j],foot,bottom[i]);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.computeVertexNormals();return g;
}

export function glacialSlab(seed,{scale=1}={}){
 const rng=seededRandom(seed),positions=[],colors=[],n=8;
 const upper=Array.from({length:n},(_,i)=>{
  const a=i*TAU/n+(rng()-.5)*.2,r=(.72+.26*rng())*scale;
  return V(Math.cos(a)*r,.16+rng()*.34,Math.sin(a)*r);
 });
 const middle=upper.map(q=>V(q.x*.94,q.y-.24-rng()*.12,q.z*.92));
 const floor=upper.map(q=>V(q.x*(.56+rng()*.24),.02-rng()*.24,q.z*(.56+rng()*.22)));
 const snow=new T.Color(0xcff7ff),ice=new T.Color(0x4ca6df),deep=new T.Color(0x1f4978),vein=new T.Color(0x88e8ff);
 const face=(a,b,c,color,factor=1)=>{
  positions.push(...a.toArray(),...b.toArray(),...c.toArray());
  for(let i=0;i<3;i++)colors.push(color.r*factor,color.g*factor,color.b*factor);
 };
 const peak=V(.10,.62,.06);
 for(let i=0;i<n;i++){
  const j=(i+1)%n;
  face(peak,upper[j],upper[i],snow,.82+rng()*.18);
  face(upper[i],upper[j],middle[j],ice,.88);face(upper[i],middle[j],middle[i],i%3?ice:vein,.82+rng()*.18);
  face(middle[i],middle[j],floor[j],deep,.88);face(middle[i],floor[j],floor[i],i%2?deep:ice,.80);
  face(floor[i],floor[j],V(0,-.35,0),deep,.72);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}

// Sculpted curved claw-slash / axe-cleave crescent blade with razor leading edge & claw streaks.
export function slashArc(root,{color=CYAN,core=WHITE,outer=1.65,inner=.68,span=Math.PI*1.12,streaks=4}={}){
 const seg=28,positions=[],uvs=[],indices=[];
 for(let i=0;i<=seg;i++){
  const u=i/seg,a=-span*.5+u*span;
  const taper=Math.sin(u*Math.PI);
  const rOut=outer*(.76+.24*taper),rIn=T.MathUtils.lerp(rOut-.04,inner,taper**.65);
  const c=Math.cos(a),s=Math.sin(a),cup=Math.sin(u*Math.PI)*.14;
  positions.push(c*rIn,cup,s*rIn,c*rOut,0,s*rOut);
  uvs.push(u,0,u,1);
  if(i<seg){const k=i*2;indices.push(k,k+1,k+2,k+2,k+1,k+3);}
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
 g.setIndex(indices);
 const m=fieldMesh(g,shaderNoise+`
  uniform float sweep,streakCount;uniform vec3 coreTint;
  void main(){
   float n=noise(vec2(q.x*18.-t*8.,q.y*11.));
   float front=smoothstep(sweep-.72,sweep-.06,q.x)*(1.-smoothstep(sweep-.04,sweep+.06,q.x));
   float blade=smoothstep(0.,.22,q.y)*pow(q.y,.55);
   float edge=pow(q.y,4.2);
   float claw=pow(.5+.5*sin(q.y*streakCount*6.28318+n*2.2),3.2);
   float endFade=sin(q.x*3.14159);
   vec3 col=mix(tint,coreTint,clamp(edge*.85+claw*.45,0.,1.));
   float a=alpha*front*endFade*(blade*(.36+.58*claw)+edge*.95)*(.72+.28*n);
   gl_FragColor=vec4(col,clamp(a,0.,1.));
  }`,{color,extra:{sweep:{value:0},streakCount:{value:streaks},coreTint:{value:new T.Color(core)}}});
 m.visible=false;m.renderOrder=7;root.add(m);return m;
}
export function poseSlash(mesh,t,progress,alpha){
 mesh.visible=alpha>.005&&progress>0&&progress<1.35;
 if(!mesh.visible)return;
 mesh.material.uniforms.t.value=t;
 mesh.material.uniforms.sweep.value=progress;
 mesh.material.uniforms.alpha.value=alpha;
}

// Radial jagged frost impact crater with branching fracture veins & snow mist.
export function frostCrater(root,color=CYAN){
 const m=fieldMesh(new T.PlaneGeometry(2,2),shaderNoise+`
  uniform float burst;
  void main(){
   vec2 v=q*2.-1.;float a=atan(v.y,v.x),r=length(v);
   float n=noise(v*9.+vec2(t*.4,-t*.3));
   float edge=1.-smoothstep(.28,.96,r+.14*(n-.45)+.05*sin(a*9.));
   float crack=pow(max(0.,1.-abs(sin(a*7.+sin(r*14.+a*2.)*.65+n*1.3))),14.)*(1.-smoothstep(.15,.92,r));
   float ring=exp(-pow((r-(.18+burst*.72))*15.,2.))*smoothstep(.04,.22,r);
   float core=exp(-r*r*9.);
   vec3 col=mix(tint,vec3(.92,.99,1.),clamp(crack*.8+ring*.65+core*.5,0.,1.));
   float aOut=alpha*edge*(.14+.72*crack+.62*ring+.35*core*(1.-burst*.5));
   gl_FragColor=vec4(col,max(0.,aOut));
  }`,{color,extra:{burst:{value:0}}});
 m.rotation.x=-Math.PI/2;m.renderOrder=-3;m.visible=false;root.add(m);return m;
}
export function poseCrater(m,t,burst,alpha){
 m.visible=alpha>.004;
 if(!m.visible)return;
 m.material.uniforms.t.value=t;
 m.material.uniforms.burst.value=burst;
 m.material.uniforms.alpha.value=alpha;
}

export function snowField(root,color=0x78e8ff){
 const m=fieldMesh(new T.PlaneGeometry(2,2),shaderNoise+
  'void main(){vec2 v=q*2.-1.;float a=atan(v.y,v.x),r=length(v);float n=noise(v*9.+vec2(t*.48,-t*.28));'+
  'float edge=1.-smoothstep(.36,.94,r+.18*(n-.45)+.045*sin(a*9.));'+
  'float branch=pow(max(0.,1.-abs(sin(a*6.+sin(r*12.+a*3.)*.55))),10.)*(1.-r*.55);'+
  'float curl=pow(.5+.5*sin(r*24.-t*3.8+n*3.5),4.);'+
  'gl_FragColor=vec4(mix(tint,vec3(.93,.99,1.),curl*.55+branch*.5),max(0.,alpha*edge*(.16+n*.36+curl*.28+branch*.38)));}',
  {color,blending:T.AdditiveBlending});
 m.rotation.x=-Math.PI/2;m.renderOrder=-5;root.add(m);return m;
}
export function surface(m,t,alpha){
 m.visible=alpha>.003;
 m.material.uniforms.t.value=t;m.material.uniforms.alpha.value=Math.max(0,alpha);
}
export function river(root){
 const m=fieldMesh(new T.PlaneGeometry(2,2),shaderNoise+
  'void main(){vec2 v=q*2.-1.;float n=noise(vec2(q.x*14.-t*1.15,q.y*22.));'+
  'float edge=1.-smoothstep(.42,.98,max(abs(v.x)*.92,abs(v.y)*1.05)+n*.14);'+
  'float current=pow(.5+.5*sin(q.x*38.+q.y*19.-t*7.+n*5.),5.);'+
  'float seam=pow(max(0.,1.-abs(sin(q.x*12.+q.y*34.+n*4.-t*2.8))),11.);'+
  'vec3 color=mix(vec3(.04,.16,.34),vec3(.24,.78,.96),current);color+=seam*vec3(.72,.96,1.);'+
  'gl_FragColor=vec4(color,alpha*edge*(.22+.36*n+.32*current+.44*seam));}',{blending:T.AdditiveBlending});
 m.rotation.x=-Math.PI/2;m.renderOrder=-4;root.add(m);return m;
}

export function coldFlame(root,color=CYAN){
 const uniforms={t:{value:0},alpha:{value:0},tint:{value:new T.Color(color)}};
 const material=new T.ShaderMaterial({uniforms,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,
  vertexShader:'varying vec2 q;uniform float t;void main(){q=uv;vec3 pt=position;float envelope=sin(uv.x*3.14159);'+
   'pt.yz*=.84+.16*sin(uv.x*22.-t*12.+uv.y*6.283);pt.z+=envelope*.10*sin(uv.x*16.-t*8.);'+
   'gl_Position=projectionMatrix*modelViewMatrix*vec4(pt,1.);}',
  fragmentShader:shaderNoise+'varying vec2 q;uniform float t,alpha;uniform vec3 tint;void main(){'+
   'float n=noise(vec2(q.x*12.-t*3.2,q.y*8.+q.x*2.));'+
   'float flame=pow(.5+.5*sin(q.x*34.-t*15.+q.y*6.283+n*5.5),4.);'+
   'float edge=smoothstep(0.,.11,q.x+n*.045)*(1.-smoothstep(.70,1.,q.x+n*.075));'+
   'float vapour=smoothstep(.16,.78,n);vec3 col=mix(tint,vec3(.88,1.,1.),flame*.85);'+
   'gl_FragColor=vec4(col,alpha*edge*(.18+.46*vapour+.40*flame));}'});
 const g=group(root);
 for(let i=0;i<3;i++){
  const points=Array.from({length:21},(_,k)=>{
   const u=k/20,a=u*TAU*1.65+i*TAU/3,rad=.09+u*.28;
   return V(u*2.4,Math.cos(a)*rad-u*.16,Math.sin(a)*rad);
  });
  node(g,new T.TubeGeometry(new T.CatmullRomCurve3(points),24,.13+i*.035,7),material);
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
  const a=-1.15+u*2.58,spread=.18*n,reach=big?2.45:1.15;
  return point.set(origin.x+side*(u*reach+Math.sin(a)*.46+n*.14),
   origin.y+(Math.sin(a)*.74+.14*n)*width,origin.z+(Math.cos(a)*.44+spread)*width);
 },width*(big?.062:.048),alpha,t,big?.68:.24);
}
export const clawTrails=(root,q,count=4)=>{
 const trails=Array.from({length:count},(_,i)=>new AirRibbon(i%2===0?0xb6f5ff:CYAN,q.ribbon));
 for(const trail of trails)root.add(trail);return trails;
};

function snowflake(){
 const shape=new T.Shape();
 for(let i=0;i<24;i++){
  const a=i*TAU/24,r=[1,.24,.48,.24][i%4],x=Math.cos(a)*r,y=Math.sin(a)*r;
  if(i===0)shape.moveTo(x,y);else shape.lineTo(x,y);
 }
 shape.closePath();return new T.ShapeGeometry(shape);
}

function particlePresets(){
 const ice=iceSkin(0x8be2ff,{opacity:.9}).material;
 const clay=new T.MeshStandardMaterial({color:0x4b749e,roughness:.75,emissive:0x132b4d,emissiveIntensity:.35});
 const glow=(color,opacity)=>new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false});
 return {
  snow:[snowflake(),glow(WHITE,.72)],ice:[crystal(91,6),ice],
  fur:[new T.OctahedronGeometry(1,0),glow(0xd7fcff,.65)],rage:[new T.OctahedronGeometry(1,0),glow(0xff4a72,.78)],
  flame:[new T.ConeGeometry(.52,2.2,5,1,true),glow(CYAN,.52)],earth:[glacialSlab(75,{scale:.75}),clay],
  space:[new T.OctahedronGeometry(1,0),glow(0xb496ff,.64)],wind:[new T.TorusGeometry(.82,.068,5,14,2.8),glow(0x9af5ff,.46)]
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
   const a=rng()*TAU,velocity=(.45+rng())*force;
   items.push({at,x:point.x+(rng()-.5)*.34,y:point.y+rng()*.20,z:point.z+(rng()-.5)*.34,
    vx:Math.cos(a)*velocity+dir*force*.55,vy:(.30+rng())*lift,vz:Math.sin(a)*velocity*.68,
    size:size*(.38+rng()*.74),life:life*(.52+.68*rng()),spin:rng()*9-4.5,a});
  }
 }
 update(t){
  for(const [kind,bin] of Object.entries(this.bins)){
   const gravity=kind==='earth'?9.2:kind==='ice'?6.4:2.0;
   let i=0;
   bin.items=bin.items.filter(v=>t-v.at<v.life);
   for(const v of bin.items){
    const age=t-v.at;
    if(age<0)continue;
    const raw=v.y+v.vy*age-gravity*age*age;
    const rebound=raw<.09?Math.max(0,Math.sin(Math.min(1,-raw*.5)*Math.PI)*.32):0;
    const o=this.o,s=v.size*(1-(age/v.life)**1.65);
    // Keep particles cleanly within board bounds so no stray orb leaks onto the bottom border.
    const x=T.MathUtils.clamp(v.x+v.vx*age,-7.2,7.2);
    const z=T.MathUtils.clamp(v.z+v.vz*age,-5.1,5.1);
    o.position.set(x,Math.max(.09,raw)+rebound,z);
    o.rotation.set(v.a+age*v.spin,age*v.spin*1.3,v.a*.7+age*4);
    o.scale.set(s*(kind==='wind'?1.9:1),s*(kind==='ice'||kind==='flame'?1.85:1),s);
    o.updateMatrix();bin.mesh.setMatrixAt(i++,o.matrix);
   }
   bin.mesh.count=i;bin.mesh.instanceMatrix.needsUpdate=true;
  }
 }
}
