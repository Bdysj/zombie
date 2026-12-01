import * as T from './three.js';

const softNoise=`
 float hash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
 float noise(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
 }`;

export function snowMask(color,mode=0){
 return new T.ShaderMaterial({
  uniforms:{color:{value:new T.Color(color)},alpha:{value:1},clock:{value:0},mode:{value:mode}},
  transparent:true,depthWrite:false,side:T.DoubleSide,
  vertexShader:`varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform vec3 color;uniform float alpha,clock,mode;varying vec2 vUv;${softNoise}
   void main(){
    vec2 p=vUv*2.-1.;
    float n=noise(vec3(p*4.5,clock*.4))*.66+noise(vec3(p*12.,5.+clock*.6))*.34;
    float radius=length(p),edge=1.-smoothstep(.58,1.,radius);
    float core=1.-smoothstep(.09,.91,radius+(n-.46)*.24);
    float crescent=1.-smoothstep(.055,.23,abs(length(vec2(p.x-.27,p.y))-.68+(n-.5)*.17));
    crescent*=smoothstep(-.48,.26,p.x);
    float ring=1.-smoothstep(.025,.18,abs(radius-.72+(n-.5)*.14));
    float mask=mode<.5?core:mode<1.5?crescent:ring;
    vec3 tint=color*(.72+n*.66);
    if(mode>2.5){
     vec3 spectrum=.60+.40*cos((radius*2.7+vec3(.0,.33,.67))*6.28318);
     tint=mix(tint,spectrum,.58);
     mask*=smoothstep(-.25,.54,p.y);
    }
    gl_FragColor=vec4(tint,mask*edge*(.3+n*.86)*alpha);
    #include <colorspace_fragment>
   }`
 });
}

export function snowBillows(){
 return new T.ShaderMaterial({
  uniforms:{time:{value:0},fade:{value:0}},
  transparent:true,depthWrite:false,
  vertexShader:`varying vec3 local,viewNormal,viewDir,instanceCenter;
   void main(){
    local=position;
    vec4 v=modelViewMatrix*instanceMatrix*vec4(position,1.);
    instanceCenter=instanceMatrix[3].xyz;
    viewNormal=normalize(normalMatrix*mat3(instanceMatrix)*normal);viewDir=normalize(-v.xyz);
    gl_Position=projectionMatrix*v;
   }`,
  fragmentShader:`uniform float time,fade;varying vec3 local,viewNormal,viewDir,instanceCenter;${softNoise}
   void main(){
    vec3 q=local*3.9+instanceCenter*.69+vec3(time*.47,0.,0.);
    float n=noise(q)*.66+noise(q*2.58)*.34;
    float face=abs(dot(normalize(viewNormal),normalize(viewDir)));
    float edge=smoothstep(.02,.71,face+(n-.56)*.22);
    vec3 blue=vec3(.24,.49,.71),snow=vec3(.91,.97,1.);
    float light=clamp(.29+.49*n+.25*normalize(viewNormal).y,0.,1.);
    gl_FragColor=vec4(mix(blue,snow,light),fade*edge*(.23+n*.52));
    #include <colorspace_fragment>
   }`
 });
}

export function pressureCone(){
 return new T.ShaderMaterial({
  uniforms:{alpha:{value:0},clock:{value:0}},
  side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform float alpha,clock;varying vec2 vUv;${softNoise}
   void main(){
    float n=noise(vec3(vUv*vec2(25.,10.),clock*1.8));
    float band=pow(.5+.5*cos((vUv.y*7.+n*.31+clock*2.5)*6.28),3.);
    float contour=smoothstep(.01,.22,vUv.y)*(1.-smoothstep(.68,.99,vUv.y));
    gl_FragColor=vec4(.53,.83,1.,alpha*contour*(.13+band*.41)*(n*.7+.3));
   }`
 });
}

function flakeGeometry(){
 const data=[];
 for(let i=0;i<6;i++){
  const angle=i*Math.PI/3;
  const arm=(x,y)=>[x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle),0];
  for(const [x,y,w,h] of [[.04,0,.86,.083],[.48,.105,.29,.055],[.48,-.105,.29,.055]]){
   const a=arm(x,y-h),b=arm(x+w,y-h*.55),c=arm(x+w,y+h*.55),d=arm(x,y+h);
   data.push(...a,...b,...c,...a,...c,...d);
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(data,3));g.computeVertexNormals();
 return g;
}

const tint=(color,opacity=1)=>new T.MeshBasicMaterial({color,transparent:opacity<1,opacity,
 depthWrite:opacity===1,side:T.DoubleSide,toneMapped:false});

export class SledParticles {
 constructor(world){
  this.world=world;this.pools={};this.dummy=new T.Object3D();
  const ice=new T.MeshPhysicalMaterial({color:0xabe5ff,metalness:.18,roughness:.15,transparent:true,
   opacity:.76,depthWrite:false,flatShading:true,emissive:0x2b78ad,emissiveIntensity:.35});
  const confetti=tint(0xffffff);
  const specs={
   ice:[new T.OctahedronGeometry(1,0),ice,860],
   snow:[flakeGeometry(),tint(0xdcf5ff,.77),540],
   powder:[new T.IcosahedronGeometry(1,0),tint(0xeafaff,.44),650],
   spark:[new T.BoxGeometry(1,1,1),tint(0xffd58a),220],
   streak:[new T.BoxGeometry(1,1,1),tint(0xffffff,.68),250],
   ribbon:[new T.PlaneGeometry(1,1,3,1),confetti,380],
   debris:[new T.BoxGeometry(1,1,1),tint(0x7496b4),190],
   medal:[new T.CylinderGeometry(1,1,.21,12),tint(0xffc451),45],
   leaf:[new T.SphereGeometry(1,6,4),tint(0xb5df67),180],
  };
  for(const [key,[geo,mat,capacity]] of Object.entries(specs)){
   const mesh=new T.InstancedMesh(geo,mat,capacity);
   mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;mesh.count=0;
   mesh.renderOrder=key==='powder'?5:8;
   if(key==='spark'||key==='medal'||key==='streak')world.bloom.mark(mesh);
   world.scene.add(mesh);
   this.pools[key]={mesh,particles:Array.from({length:capacity},()=>({color:new T.Color()})),live:0};
  }
 }
 spray(kind,p,at,rng,{count=1,direction=1,power=1,spread=1,life=.65,size=1,lift=1,fall=false,colors}={}){
  const pool=this.pools[kind];
  for(let i=0;i<count&&pool.live<pool.particles.length;i++){
   const v=pool.particles[pool.live++],azimuth=(rng()-.5)*2.7;
   v.x=p.x+(rng()-.5)*.18;v.y=p.y+rng()*.2;v.z=p.z+(rng()-.5)*.42*spread;
   v.vx=direction*(.45+rng()*3.4)*power;
   v.vy=(fall?-.2:.2+rng()*1.7)*lift;v.vz=Math.sin(azimuth)*spread*(.3+rng()*2.2);
   v.spin=(rng()-.5)*18;v.phase=rng()*6.28;v.at=at;
   v.life=life*(.67+rng()*.69);v.size=(.039+rng()*.085)*size;
   if(colors)v.color.setHex(colors[i%colors.length]);
   else v.color.setRGB(1,1,1);
  }
 }
 update(now){
  const obj=this.dummy;
  for(const [key,pool] of Object.entries(this.pools)){
   const {mesh,particles}=pool;
   for(let i=0;i<pool.live;){
    const p=particles[i];
    if(now-p.at<p.life){i++;continue;}
    particles[i]=particles[--pool.live];particles[pool.live]=p;
   }
   for(let i=0;i<pool.live;i++){
    const p=particles[i],t=Math.max(0,now-p.at);
    const size=p.size*Math.max(.04,Math.min(1,(1-t/p.life)*2.25)),snow=key==='snow',spark=key==='spark',streak=key==='streak';
    const g=streak?.03:snow?.14:key==='powder'?.85:2.4;
    obj.position.set(p.x+p.vx*t,Math.max(.08,p.y+p.vy*t-g*t*t*.5),p.z+p.vz*t+.20*Math.sin(3*t+p.phase)*t);
    obj.rotation.set(p.phase+p.spin*t*.79,p.spin*t,p.phase+p.spin*t*.63);
    obj.scale.set(size*(streak?8.4:spark?3.9:key==='ribbon'?1.75:1),size*(streak?.18:spark?.24:key==='leaf'?.25:1),size*(streak?.28:key==='ice'?1.50:1));
    if(spark||streak)obj.rotation.set(0,streak?-Math.atan2(p.vz,p.vx):0,Math.atan2(p.vy-g*t,p.vx));
    obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,p.color);
   }
   mesh.count=pool.live;
   if(pool.live){
    mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
   }
  }
 }
 clear(){for(const p of Object.values(this.pools))p.mesh.count=p.live=0;}
 dispose(){
  for(const {mesh} of Object.values(this.pools)){
   mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();mesh.dispose();
  }
 }
}
