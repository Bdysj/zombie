import * as T from './three.js';
import {seededRandom} from './config.js';
import {fieldMesh} from './stage-effects.js';

export const CREAM=0xfff3d5,JADE=0xbdd866,SULFUR=0xd3c545,PLATINUM=0xfffae4;
const palette=[CREAM,0xa9c760,SULFUR,PLATINUM,0x9fe2b4,0xd7b8ef];
const vector=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const noise=`
 float hash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
 float noise3(vec3 p){
  vec3 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  float a=mix(mix(hash(cell),hash(cell+vec3(1,0,0)),f.x),mix(hash(cell+vec3(0,1,0)),hash(cell+vec3(1,1,0)),f.x),f.y);
  float b=mix(mix(hash(cell+vec3(0,0,1)),hash(cell+vec3(1,0,1)),f.x),mix(hash(cell+vec3(0,1,1)),hash(cell+vec3(1,1,1)),f.x),f.y);
  return mix(a,b,f.z);
 }
 float layers(vec3 p){return noise3(p)*.55+noise3(p*2.14)*.30+noise3(p*4.67)*.15;}
`;

const volumeVertex=`
 attribute vec3 aroma; varying vec3 local,face,view,style;
 void main(){
  vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
  local=position;view=normalize(-p.xyz);face=normalize(mat3(modelViewMatrix*instanceMatrix)*normal);style=aroma;
  gl_Position=projectionMatrix*p;
 }`;
const mistFragment=`
 varying vec3 local,face,view,style;uniform float time;
 ${noise}
 void main(){
  float rim=max(0.,dot(normalize(face),normalize(view)));
  vec3 at=local*2.8+style.y+vec3(time*.17,-time*.38,time*.19);
  float swirl=layers(at+vec3(sin(at.y*1.52),0.,cos(at.x*2.2))*.47);
  float blend=smoothstep(.24,.77,swirl);
  vec3 mul=mix(vec3(.70,.83,.32),vec3(1.,.96,.76),clamp(style.z+blend*.38,0.,1.));
  float a=pow(rim,1.32)*smoothstep(.17,.64,swirl)*style.x;
  gl_FragColor=vec4(mul*(.61+blend*.34),a);
 }`;
const glassFragment=`
 varying vec3 local,face,view,style;uniform float time;
 void main(){
  float edge=pow(1.-abs(dot(normalize(face),normalize(view))),2.75);
  float band=local.x*6.+local.y*9.-time*1.8+style.y;
  vec3 thinFilm=.66+.34*cos(band+vec3(.15,2.07,4.31));
  float shine=pow(max(0.,dot(normalize(local),normalize(vec3(-.38,.73,.49)))),37.);
  vec3 tint=mix(vec3(.77,.91,.58),thinFilm,.65)+shine*.48;
  gl_FragColor=vec4(tint,style.x*(edge*.88+shine*.66+.045));
 }`;

export function odorField(){
 const mesh=fieldMesh(new T.PlaneGeometry(2,2),`
  uniform float seed,kind;${noise}
  void main(){
   vec2 p=q*2.-1.;float d=length(p);
   float n=layers(vec3(p*3.3+seed,t*.48));
   float r=d+(n-.49)*.25;
   float edge=1.-smoothstep(.30,1.,r);
   float stripe=pow(max(0.,1.-abs(r-fract(t*.75)*.8)*11.),2.);
   float flow=.6+.4*sin(atan(p.y,p.x)*8.+r*11.-t*5.5);
   gl_FragColor=vec4(mix(tint,vec3(.99,.96,.66),stripe*.43),alpha*edge*(.29+n*.53+kind*stripe*flow*.57));
  }`,
  {color:0xa6cd5f,extra:{seed:{value:0},kind:{value:0}},blending:T.NormalBlending});
 mesh.rotation.x=-Math.PI/2;
 return mesh;
}

export class GarlicGas{
 constructor(world){
  this.world=world;
  this.dummy=new T.Object3D();
  this.pool=[
   this.volume(520,mistFragment),
   this.volume(640,glassFragment),
   this.solid(1440,new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({roughness:.44,metalness:.20})),
   this.solid(700,new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map:world.glow,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,toneMapped:false,color:0xffffff}))
  ];
  this.colors=palette.map(color=>new T.Color(color));
  this.live=[];
 }

 solid(count,shape,material){
  const mesh=new T.InstancedMesh(shape,material,count);
  mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  this.world.scene.add(mesh);
  return mesh;
 }

 volume(count,fragmentShader){
  const geometry=new T.SphereGeometry(1,16,10);
  const data=new T.InstancedBufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('aroma',data);
  const mesh=this.solid(count,geometry,new T.ShaderMaterial({vertexShader:volumeVertex,fragmentShader,
   uniforms:{time:{value:0}},depthWrite:false,transparent:true,toneMapped:false}));
  mesh.renderOrder=2;
  return mesh;
 }

 reset(time){
  for(const mesh of this.pool){
   mesh.count=0;
   if(mesh.material.uniforms)mesh.material.uniforms.time.value=time;
  }
 }
 set(mesh,at,sx,sy,sz,turn,billboard=false){
  if(mesh.count>=mesh.instanceMatrix.count||Math.max(sx,sy,sz)<.004)return false;
  const d=this.dummy;
  d.position.copy(at);
  if(billboard){d.quaternion.copy(this.world.camera.quaternion);d.rotateZ(turn);}
  else d.rotation.set(turn*.62,turn,turn*.35);
  d.scale.set(sx,sy,sz);d.updateMatrix();mesh.setMatrixAt(mesh.count,d.matrix);
  return true;
 }
 mist(at,width,height,alpha,seed,cream=.5,turn=0){
  const mesh=this.pool[0];
  if(alpha<=.005||!this.set(mesh,at,width,height,width*.78,turn))return;
  mesh.geometry.getAttribute('aroma').setXYZ(mesh.count++,alpha,seed,cream);
 }
 bubble(at,size,alpha,seed){
  const mesh=this.pool[1];
  if(alpha<=.005||!this.set(mesh,at,size,size,size,seed))return;
  mesh.geometry.getAttribute('aroma').setXYZ(mesh.count++,alpha,seed,1);
 }
 flake(at,size,kind,angle){
  const mesh=this.pool[2],peel=kind===0||kind===3;
  if(!this.set(mesh,at,size*(peel?2.2:.88),size*(peel?.26:1.65),size*(peel?1.19:.88),angle))return;
  mesh.setColorAt(mesh.count++,this.colors[kind%this.colors.length]);
 }
 light(at,size,kind,turn){
  const mesh=this.pool[3];
  if(!this.set(mesh,at,size,size*.79,1,turn,true))return;
  mesh.setColorAt(mesh.count++,this.colors[kind%this.colors.length]);
 }

 burst(event,at,count,force,life,floating=false){
  const rng=seededRandom(event.id*3571+Math.round(event.at*1121)+(event.index??0)*2857);
  for(let i=0;i<count&&this.live.length<2250;i++){
   const a=rng()*Math.PI*2,speed=(.28+rng()*.72)*force,p=floating?rng()*1.9:0;
   this.live.push({x:at.x+(rng()-.5)*p,y:at.y+p,z:at.z+(rng()-.5)*p,start:event.at,
    life:life*(.5+rng()*.5),vx:Math.cos(a)*speed,vz:Math.sin(a)*speed*.91,
    vy:floating?-.21-rng()*.8:.5+rng()*force*.70,size:.023+rng()*.1,
    kind:i%12,phase:a,drag:floating?1.3:3.9});
  }
 }
 update(time){
  const next=[];
  for(const p of this.live){
   const age=time-p.start,t=age/p.life;
   if(t>=1)continue;
   next.push(p);
   if(t<0)continue;
   const wave=Math.sin(p.phase+age*8),height=Math.max(.18,p.y+p.vy*age-p.drag*age*age*.5);
   const at=vector(p.x+p.vx*age+wave*.14,height,p.z+p.vz*age+wave*.11);
   const size=p.size*(1-t)**.68;
   if(p.kind<3||p.kind===10)this.bubble(at,size*1.7,(1-t)*.89,p.phase+age);
   else if(p.kind<6)this.light(at,size*3,p.kind,age*3);
   else this.flake(at,size,p.kind%6,p.phase+age*4);
  }
  this.live=next;
  for(const mesh of this.pool){
   if(mesh.count===0)continue;
   mesh.instanceMatrix.needsUpdate=true;
   if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
   const attr=mesh.geometry.getAttribute('aroma');if(attr)attr.needsUpdate=true;
  }
 }
 clear(){this.live=[];this.reset(0);}
 dispose(){for(const mesh of this.pool){mesh.removeFromParent();mesh.material.dispose();mesh.geometry.dispose();mesh.dispose();}}
}

// The expanding pressure front bends the rendered scene around the original aroma source.
export class GarlicRefraction{
 constructor(){
  this.size=new T.Vector2();
  this.target=new T.WebGLRenderTarget(1,1,{minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  this.scene=new T.Scene();this.camera=new T.Camera();
  this.mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   uniforms:{image:{value:this.target.texture},center:{value:new T.Vector2()},aspect:{value:1},phase:{value:0},power:{value:0}},
   depthWrite:false,depthTest:false,
   vertexShader:'varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}',
   fragmentShader:`
    uniform sampler2D image;uniform vec2 center;uniform float aspect,phase,power;varying vec2 q;
    void main(){
     vec2 d=q-center,m=d*vec2(aspect,1.);
     float r=length(m),f=r-phase*1.83;
     float wave=sin(f*92.+sin(atan(m.y,m.x)*11.))*exp(-f*f*184.)*.022*power;
     vec3 color=texture2D(image,clamp(q+d*wave/max(.034,r),.001,.999)).rgb;
     color+=vec3(.67,.85,.30)*exp(-f*f*210.)*.055*power;
     gl_FragColor=vec4(color,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`
  }));
  this.mesh.frustumCulled=false;this.scene.add(this.mesh);
 }
 render(renderer,scene,camera,at,age,power){
  renderer.getDrawingBufferSize(this.size);
  const {x:w,y:h}=this.size;
  if(w!==this.target.width||h!==this.target.height)this.target.setSize(w,h);
  const q=at.clone().applyMatrix4(scene.matrixWorld).project(camera);
  const u=this.mesh.material.uniforms;
  u.center.value.set(q.x*.5+.5,q.y*.5+.5);u.aspect.value=w/Math.max(1,h);u.phase.value=age;u.power.value=power;
  try{renderer.setRenderTarget(this.target);renderer.render(scene,camera);}
  finally{renderer.setRenderTarget(null);}
  renderer.render(this.scene,this.camera);
 }
 dispose(){this.target.dispose();this.mesh.geometry.dispose();this.mesh.material.dispose();}
}
