import * as T from './three.js';

const noise=`
float hash21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float rockNoise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),
            mix(hash21(i+vec2(0.,1.)),hash21(i+vec2(1.,1.)),f.x),f.y);
}`;

export function excavationMaterial(mode=0,color=0xffba58){
 return new T.ShaderMaterial({
  uniforms:{clock:{value:0},alpha:{value:0},heat:{value:0},style:{value:mode},color:{value:new T.Color(color)}},
  side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false,
  vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
   uniform float clock,alpha,heat,style;uniform vec3 color;varying vec2 vUv;
   ${noise}
   void main(){
    vec2 p=vUv*2.-1.;
    float h=rockNoise(p*7.+vec2(clock*.32,0.)),fine=rockNoise(p*22.);
    float r=length(p)+.17*(h-.47)+.06*(fine-.5);
    float a=atan(p.y,p.x),edge=1.-smoothstep(.63,1.,r);
    float ridge=exp(-abs(r-.64+.052*sin(a*7.))*23.);
    float bands=pow(.5+.5*cos(r*45.-clock*4.+fine*2.),5.);
    float seam=pow(max(0.,sin(a*5.+h*4.)),10.)*pow(max(0.,sin(r*6.8+h*.8)),1.4);
    float opacity;vec3 tint;
    if(style<.5){
     opacity=edge*(.21+.63*h)*smoothstep(.03,.44,1.-r);
     tint=mix(vec3(.11,.052,.022),color,clamp(ridge*.42+seam*.39+heat*.22,0.,1.));
    }else if(style<1.5){
     opacity=edge*(.57+ridge*.42);
     tint=mix(vec3(.011,.008,.007),vec3(.27,.115,.036),max(0.,r-.07)*.56+fine*.16);
     tint=mix(tint,color,clamp(ridge*(.29+heat*.43)+seam*.19+bands*.16*heat,0.,1.));
    }else if(style<2.5){
     opacity=edge*(ridge+.19*seam)*(.62+.47*h);
     tint=mix(color,vec3(1.,.84,.63),ridge*.56);
    }else if(style<3.5){
     float spread=.15+.81*vUv.x;
     float stream=exp(-pow(abs(p.y)/(spread*.58),1.8));
     float fringe=exp(-pow(abs(p.y)/spread,7.));
     opacity=stream*fringe*pow(1.-vUv.x,.68)*smoothstep(0.,.07,vUv.x)*(.53+.47*h);
     tint=mix(color,vec3(1.,.87,.55),stream*.31);
    }else if(style<4.5){
     vec2 flow=p+vec2(heat*clock*.125,0.);
     float strata=pow(max(0.,sin(flow.y*25.-sin(flow.x*6.+h*2.)*1.6+fine*.9)),9.);
     float fault=exp(-abs(sin(flow.x*13.+flow.y*4.+rockNoise(p*8.)*2.6))*14.);
     tint=mix(vec3(.018,.013,.013),vec3(.16,.072,.032),h*.64+fine*.26);
     tint+=color*(strata*.07+fault*(.14+heat*.33));
     opacity=edge*(.78+.24*h);
    }else{
     float arc=abs(length(vec2(p.x-.13,p.y))-.64);
     float crescent=exp(-arc*arc/(.003+.018*smoothstep(-.15,.58,p.x)));
     crescent*=smoothstep(-.28,.22,p.x)*(1.-smoothstep(.79,.98,p.x));
     opacity=crescent*edge*(.48+.52*h);
     tint=mix(color,vec3(1.,.96,.71),exp(-arc*arc*360.)*.79);
    }
    gl_FragColor=vec4(tint,opacity*alpha);
    #include <colorspace_fragment>
   }`
 });
}

export function buildGroundMask(world){
 const volume={value:new T.Vector4()},motion={value:new T.Vector4()};
 const items=[];
 const adapt=(object,layer)=>{
  if(!object.material)return;
  const material=object.material,oldCompile=material.onBeforeCompile,oldKey=material.customProgramCacheKey;
  const cache=oldKey.call(material),transparent=material.transparent,depthWrite=material.depthWrite;
  material.onBeforeCompile=function(shader,renderer){
   oldCompile.call(this,shader,renderer);
   shader.uniforms.mineArea=volume;
   shader.uniforms.mineMotion=motion;
   shader.uniforms.mineLayer={value:layer};
   shader.vertexShader='varying vec3 mineWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
    '#include <project_vertex>\n mineWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
   shader.fragmentShader=`varying vec3 mineWorld;uniform vec4 mineArea,mineMotion;uniform float mineLayer; ${noise}\n`+
    shader.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
    float mineOpacity=1.;
    if(mineArea.a>.001){
     vec2 q=vec2(mineWorld.x*mineMotion.w,mineWorld.z)-mineArea.xy;
     float grain=rockNoise(q*4.)*.67+rockNoise(q*12.)*.33;
     float radius=length(q/vec2(6.46,5.48)*mineArea.z)+(grain-.52)*.18;
     float margin=1.-smoothstep(.72,1.03,radius);
     float seams=pow(.5+.5*sin(q.y*3.3+grain*2.8+q.x*.82),4.);
     float cut=mineArea.a*margin*(.67+seams*.32);
     float front=smoothstep(-1.0,.95,mineMotion.x-q.x*mineMotion.y+(grain-.48)*.95);
     cut=max(cut,mineMotion.z*front*margin*(.79+.23*seams));
     float below=1.-smoothstep(.46,1.02,radius);
     cut=max(cut,mineLayer*mineArea.a*below*(1.36+.59*seams));
     mineOpacity=1.-clamp(cut,0.,1.);
     if(mineOpacity<.018)discard;
    }`).replace('#include <opaque_fragment>','#include <opaque_fragment>\n gl_FragColor.a*=mineOpacity;');
  };
  material.customProgramCacheKey=()=>cache+'|diggerCutaway';
  material.needsUpdate=true;
  items.push({material,oldCompile,oldKey,transparent,depthWrite});
 };
 world.turf.traverse(o=>adapt(o,0));
 world.foundation.traverse(o=>adapt(o,1));
 adapt(world.ground,1.2);
 let active=false;
 const enable=on=>{
  if(active===on)return;
  active=on;
  for(const {material,transparent,depthWrite} of items){
   material.transparent=on||transparent;material.depthWrite=!on&&depthWrite;material.needsUpdate=true;
  }
 };
 return {
  volume,motion,enable,
  reset(){enable(false);volume.value.set(0,0,0,0);motion.value.set(0,0,0,0);},
  dispose(){
   enable(false);
   for(const {material,oldCompile,oldKey} of items){
    material.onBeforeCompile=oldCompile;material.customProgramCacheKey=oldKey;material.needsUpdate=true;
   }
  }
 };
}

export const DIGGER_QUALITY=[
 {particles:.27,carts:24,fragments:28,railSamples:14,lava:9},
 {particles:.60,carts:32,fragments:48,railSamples:22,lava:16},
 {particles:1,carts:42,fragments:75,railSamples:34,lava:26}
];

export const DIGGER_MOTION=Object.freeze({
 railSpeed:1.3,pistonSpeed:7.4,gearSpeed:17,drillSpeed:8.2,conveyorSpeed:1.8,stillFactor:.12,shieldDiameter:25,undergroundProjection:.22
});

const material=(color,options={})=>new T.MeshStandardMaterial({color,roughness:.67,...options});

export class MineParticles{
 constructor(world){
  this.world=world;this.dummy=new T.Object3D();
  const makeGlow=color=>new T.MeshBasicMaterial({color,toneMapped:false,depthWrite:false,transparent:true,opacity:.89});
  const dictionaries={
   coal:[new T.DodecahedronGeometry(1,0),material(0x272427,{roughness:.95}),385],
   earth:[new T.IcosahedronGeometry(1,0),material(0x845333),545],
   mineral:[new T.OctahedronGeometry(1,0),material(0xffb844,{metalness:.26,roughness:.21,emissive:0x955313,
    emissiveIntensity:.53,transparent:true,opacity:.85,depthWrite:false}),635],
   spark:[new T.BoxGeometry(1,1,1),makeGlow(0xffcd7a),650],
   lava:[new T.OctahedronGeometry(1,0),makeGlow(0xFF782C),475],
   bolt:[new T.BoxGeometry(1,1,1),material(0xaba29a,{metalness:.67,roughness:.31}),290],
   rail:[new T.BoxGeometry(1,1,1),material(0x6b6259,{metalness:.69,roughness:.36}),250],
   leaf:[new T.SphereGeometry(1,7,4),material(0xa0ac42),170],
   dust:[new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({color:0xad7151,map:world.glow,transparent:true,opacity:.39,
    depthWrite:false,toneMapped:false,side:T.DoubleSide}),540],
   steam:[new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({color:0xeee2d1,map:world.glow,transparent:true,opacity:.40,
    depthWrite:false,toneMapped:false,side:T.DoubleSide}),385]
  };
  this.pools=Object.fromEntries(Object.entries(dictionaries).map(([key,[geometry,material,capacity]])=>{
   const node=new T.InstancedMesh(geometry,material,capacity);
   node.frustumCulled=false;node.count=0;node.instanceMatrix.setUsage(T.DynamicDrawUsage);
   node.renderOrder=key==='steam'||key==='dust'?6:7;
   if(['spark','lava'].includes(key))world.bloom.mark(node);
   world.scene.add(node);
   return [key,{node,used:0,items:Array.from({length:capacity},()=>({}))}];
  }));
 }
 emit(kind,p,time,count,rng,{direction=0,force=1,floor=.09,lift=1,size=1,life=.8,scatter=1,sink=false}={}){
  const pool=this.pools[kind];
  for(let i=0;i<count&&pool.used<pool.items.length;i++){
   const q=pool.items[pool.used++],a=rng()*Math.PI*2;
   q.x=p.x+(rng()-.5)*.17;q.y=p.y+rng()*.13;q.z=p.z+(rng()-.5)*.21;
   q.vx=(direction*1.35+Math.cos(a)*rng()*scatter)*force;
   q.vy=(sink?-.45:.29+rng()*2.32)*lift;q.vz=Math.sin(a)*(rng()+.34)*scatter*force;
   q.size=(.030+rng()*.079)*size;q.at=time;q.life=life*(.68+.59*rng());
   q.spin=(rng()-.5)*14;q.seed=a;q.floor=floor;q.sink=sink;
  }
 }
 update(time){
  const o=this.dummy;
  for(const [kind,pool] of Object.entries(this.pools)){
   const air=kind==='steam'||kind==='dust',hot=kind==='spark'||kind==='lava';
   for(let i=0;i<pool.used;){
    const p=pool.items[i],t=time-p.at;
    if(t>=p.life){pool.items[i]=pool.items[--pool.used];pool.items[pool.used]=p;continue;}
    const age=Math.max(0,t),remaining=1-age/p.life;
    const orbit=p.sink?(1-remaining)*Math.PI*3:p.seed+age;
    o.position.set(p.x+p.vx*age+(p.sink?Math.cos(orbit)*remaining*.36:0),
     Math.max(p.floor,p.y+p.vy*age-(air?.05:hot?1.5:2.45)*age*age),
     p.z+p.vz*age+(p.sink?Math.sin(orbit)*remaining*.36:0));
    if(air){o.quaternion.copy(this.world.camera.quaternion);o.rotateZ(p.seed+age*p.spin*.22);}
    else o.rotation.set(age*p.spin,p.seed+age*p.spin*.68,hot?Math.atan2(p.vy-3*age,p.vx):p.seed+age*p.spin);
    const k=p.size*(air?(1+age*2.6)*Math.min(1,remaining*1.7):Math.min(1,remaining*2.5));
    o.scale.set(k*(kind==='rail'?5:hot?3.1:air?2.6:1.28),k*(kind==='rail'?.43:hot?.25:kind==='leaf'?.27:1),k*(kind==='mineral'?1.4:1));
    o.updateMatrix();pool.node.setMatrixAt(i++,o.matrix);
   }
   pool.node.count=pool.used;
   if(pool.used)pool.node.instanceMatrix.needsUpdate=true;
  }
 }
 clear(){for(const pool of Object.values(this.pools))pool.node.count=pool.used=0;}
 dispose(){for(const {node} of Object.values(this.pools)){
  node.removeFromParent();node.geometry.dispose();node.material.dispose();node.dispose();
 }}
}
