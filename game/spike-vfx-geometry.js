import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';

export const TAU=Math.PI*2;
export const v=(x,y,z)=>new T.Vector3(x,y,z);
export const clamp=n=>Math.max(0,Math.min(1,n));
export const ease=n=>{const t=clamp(n);return t*t*(3-2*t);};
export const rise=(t,a,b)=>ease((t-a)/(b-a));
export const pulse=(t,a,b,c)=>rise(t,a,b)*(1-rise(t,b,c));
export const between=(a,b,t)=>a+(b-a)*t;
export const polar=(x,y,z,r,angle)=>v(x+r*Math.cos(angle),y,z+r*Math.sin(angle));
export const close=(a,b,t)=>a.clone().lerp(b,t);
export const BOARD={left:cellX(0)-.8,right:cellX(RULES.cols-1)+.8,depth:laneZ(RULES.lanes-1)+.58};
export const QUALITY={
 full:{particles:2800,burst:44,needles:336,detail:1,rain:144},
 light:{particles:1400,burst:25,needles:228,detail:.72,rain:84},
 still:{particles:650,burst:11,needles:128,detail:.52,rain:38}
};

export function castSites(c,s){
 const rng=seededRandom(c.id*751+312),rock=c.kind.endsWith('spikerock');
 const z=laneZ(c.lane),count=c.star===4?(s.buds??s.pillars):32;
 const rows=adjacentRows(c.lane),columns=Math.ceil(count/rows.length);
 return Array.from({length:count},(_,i)=>{
  const dz=c.star===4?laneZ(rows[i%rows.length]):
   (i%2?1:-1)*(BOARD.depth-.18+rng()*.66);
  const x=c.star===4?between(BOARD.left+.52,BOARD.right-.52,(Math.floor(i/rows.length)+.30+rng()*.42)/columns):
   between(BOARD.left-.58,BOARD.right+.58,(Math.floor(i/2)+rng())/16);
  return {x,z:c.star>=4?dz+(rng()-.5)*.58:z+(rng()-.5)*RULES.laneGap,
   size:.72+rng()*(rock?.85:.75),angle:rng()*TAU,delay:rng(),value:rng()};
 });
}

export function adjacentRows(lane){
 return [lane-1,lane,lane+1].filter(row=>row>=0&&row<RULES.lanes);
}

export function bladeGeometry(){
 const vertices=[0,1,0],indices=[];
 const sides=6;
 for(const [y,r,rotation] of [[0,.46,0],[.29,.61,.34],[.67,.32,.12]]){
  for(let i=0;i<sides;i++){
   const a=i*TAU/sides+rotation,k=i%2?.68:1;
   vertices.push(Math.cos(a)*r*k,y+(i%3-1)*.047,Math.sin(a)*r*k);
  }
 }
 for(let i=0;i<sides;i++){
  for(let row=0;row<2;row++){
   const a=1+row*sides+i,b=1+row*sides+(i+1)%sides;
   indices.push(a,a+sides,b,b,a+sides,b+sides);
  }
  indices.push(1+2*sides+i,0,1+2*sides+(i+1)%sides);
  if(i>0&&i<sides-1)indices.push(1,1+i,2+i);
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 g.setIndex(indices);
 const faceted=g.toNonIndexed();
 faceted.computeVertexNormals();g.dispose();
 return faceted;
}

export function groundMaterial(rock){
 return new T.ShaderMaterial({
  uniforms:{energy:{value:0},age:{value:0},wave:{value:0},
   tint:{value:new T.Color(rock?0xff8732:0x8ddc45)},
   soil:{value:new T.Color(rock?0x322323:0x392620)}},
  transparent:true,depthWrite:false,side:T.DoubleSide,
  vertexShader:`
   varying vec2 tex;
   uniform float age, wave;
   void main(){
    tex=uv;
    vec2 p=uv*2.-1.;
    float radius=length(p);
    float mask=1.-smoothstep(.57,1.,radius);
    float hill=sin(23.*radius-age*10.+p.y*2.)*.5+.5;
    vec3 q=position;
    q.z+=mask*wave*hill*hill*(.3+.4*sin(p.x*13.+p.y*9.));
    gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);
   }`,
  fragmentShader:`
   varying vec2 tex;
   uniform float energy,age,wave;
   uniform vec3 tint,soil;
   float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
   }
   void main(){
    vec2 p=tex*2.-1.;
    float n=noise(p*8.)*.64+noise(p*25.)*.36;
    float r=length(p*(.89+n*.28));
    float edge=(1.-smoothstep(.50,.99,r))*(1.-smoothstep(.76,1.,max(abs(p.x),abs(p.y))));
    float vein=pow(1.-abs(sin(16.*r+8.*n+p.x*3.)),8.);
    float ripple=pow(.5+.5*sin(21.*r-age*10.+n*3.),12.);
    float light=clamp(vein*(.25+.25*sin(age*9.+n*12.))+ripple*wave*.85,0.,1.);
    gl_FragColor=vec4(mix(soil,tint,light),energy*edge*(.32+n*.39+light*.25));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
}

function networkCurve(x,z,bx,bz,seed){
 const nodes=Array.from({length:7},(_,i)=>{
  const t=i/6,edge=Math.sin(t*Math.PI);
  return v(between(x,bx,t)+Math.cos(i*1.7+seed)*.33*edge,
   .104+.031*edge,between(z,bz,t)+Math.sin(i*1.8+seed)*.42*edge);
 });
 return new T.CatmullRomCurve3(nodes);
}

export function buildNetworks(entry,c,rock,bloom){
 const group=new T.Group();
 const material=new T.MeshBasicMaterial({color:rock?0xffae48:0xadf465,transparent:true,depthWrite:false,toneMapped:false});
 const clock={value:0},growth={value:0};
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{clock,growth});
  shader.vertexShader='varying float pathUv;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npathUv=uv.x;');
  shader.fragmentShader='varying float pathUv;uniform float clock,growth;\n'+shader.fragmentShader.replace(
   '#include <color_fragment>',`#include <color_fragment>
   float reveal=smoothstep(-.045,.065,growth-pathUv);
   float glow=.23+.77*pow(.5+.5*sin(pathUv*28.-clock*10.),4.);
   diffuseColor.a*=reveal*glow;`);
 };
 const z=laneZ(c.lane),start=v(c.x,.1,z);
 const tips=c.star===5?entry.sites.filter((_,i)=>i%2===0).map((s,i)=>v(s.x,.1,(i%5-2)*BOARD.depth/2)):
  entry.sites.map(s=>v(s.x,.1,s.z));
 for(const [i,tip] of tips.entries()){
  const main=networkCurve(start.x,start.z,tip.x,tip.z,i);
  const fork=main.getPoint(.55);
  const paths=[main,networkCurve(fork.x,fork.z,tip.x+(i%2?1:-1)*.83,tip.z+.64*Math.sin(i*2.34),i+16)];
  for(const [j,path] of paths.entries()){
   const parent=new T.Mesh(new T.TubeGeometry(path,17,j?.025:.053,5,false),material);
   parent.renderOrder=1;
   bloom.mark(parent);group.add(parent);
  }
 }
 entry.root.add(group);
 return {group,clock,growth,material,dispose(){
  group.traverse(o=>o.geometry?.dispose());
  material.dispose();
 }};
}
