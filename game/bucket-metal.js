import * as T from './three.js';
import {seededRandom} from './config.js';
import {TAU,fieldMesh,luminous} from './stage-effects.js';

export const STEEL=0xc2deef,BLUE=0x6cbbff,ICE=0xe8f9ff,AMBER=0xffab64,FIRE=0xf34d25;
export const METAL_QUALITY={
  full:{particles:298,dragon:20,tube:30,orbit:72,links:11,facets:30,flash:1},
  light:{particles:172,dragon:15,tube:22,orbit:45,links:8,facets:22,flash:.73},
  still:{particles:83,dragon:11,tube:15,orbit:27,links:6,facets:16,flash:.47}
};
export const METAL_MOTION={
  rainRings:[6,-8,10],rainSpin:[8,-11],tendrilFlow:9,dragonFlow:11,dragonBite:27,dragonSpacing:.70,
  forgeSpindle:[2.5,4.8],gearSpin:[2.5,3.9],bucketDust:[3.14,-2.96],armorySpin:4.13,
  chainOrbit:.97,planetSpin:2.7,planetTilt:1.81,tornadoSpin:8
};

export function steelEnvironment(){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=128;
  const ctx=canvas.getContext('2d'),sky=ctx.createLinearGradient(0,0,0,128);
  for(const [y,color] of [[0,'#324362'],[.26,'#718eb5'],[.45,'#f4faff'],[.51,'#33445b'],[.68,'#222b32'],[1,'#040b15']])sky.addColorStop(y,color);
  ctx.fillStyle=sky;ctx.fillRect(0,0,256,128);
  for(const [x,width,color] of [[17,10,'#e9f7ff'],[46,24,'#4778a7'],[122,18,'#f9e0bf'],[198,32,'#accce9'],[232,9,'#fa8653']]){
    const panel=ctx.createLinearGradient(x,0,x+width,0);
    panel.addColorStop(0,'#00000000');panel.addColorStop(.52,color);panel.addColorStop(1,'#00000000');
    ctx.fillStyle=panel;ctx.fillRect(x,13,width,82);
  }
  const texture=new T.CanvasTexture(canvas);texture.mapping=T.EquirectangularReflectionMapping;texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

export function metal(env,color=STEEL,roughness=.24,heat=0){
  return new T.MeshStandardMaterial({color,metalness:.87,roughness,envMap:env,envMapIntensity:1.63,
    emissive:heat?FIRE:0x48698d,emissiveIntensity:heat?.37:.12});
}

export function metalCracks(material,hot=false){
  const t={value:0},charge={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.ironTime=t;shader.uniforms.ironHeat=charge;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 ironLocal;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nironLocal=position;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 ironLocal;uniform float ironTime,ironHeat;`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec3 coord=ironLocal*18.;
        float seam=sin(coord.x+sin(coord.y*2.23+coord.z*.72)*.51+cos(coord.z*2.3)*.38);
        float crack=exp(-abs(seam)*24.)*(.61+.39*sin(coord.y+coord.z*1.83+ironTime*3.));
        totalEmissiveRadiance+=${hot?'vec3(1.55,.27,.047)':'vec3(.22,.58,1.43)'}*crack*ironHeat;`);
  };
  material.customProgramCacheKey=()=>hot?'bucket-molten-seams':'bucket-magnetic-seams';
  return {t,charge};
}

export function mesh(root,geometry,material,x=0,y=0,z=0){
  const part=new T.Mesh(geometry,material);part.position.set(x,y,z);root.add(part);return part;
}

export function ring3D(root,color,radius,width=.023){
  return mesh(root,new T.TorusGeometry(radius,width,6,72),luminous(color,0));
}

export function steelBucket(env,root){
  const group=new T.Group();root.add(group);
  const outer=metal(env,0x91a8bf,.22),seams=metalCracks(outer);
  const bore=metal(env,0x647589,.31),rim=metal(env,0xc6deeb,.20);
  const points=[[0,-.26],[.245,-.26],[.252,-.235],[.275,-.06],[.321,.266],[.325,.29],[.312,.300],
    [.294,.285],[.294,.255],[.25,-.191],[0,-.191]].map(([x,y])=>new T.Vector2(x,y));
  mesh(group,new T.LatheGeometry(points,28),outer);
  mesh(group,new T.TorusGeometry(.316,.021,7,36).rotateX(Math.PI/2),rim,0,.275);
  mesh(group,new T.TorusGeometry(.251,.014,6,36).rotateX(Math.PI/2),rim,0,-.218);
  const handle=mesh(group,new T.TorusGeometry(.322,.015,6,30,Math.PI*1.06),bore,0,.115,.015);
  handle.rotation.set(.27,.12,Math.PI);
  return {group,outer,seams};
}

export function gearGeometry(teeth,root=.47,outer=.63,depth=.16){
  const shape=new T.Shape();
  for(let i=0;i<teeth*4;i++){
    const a=i/(teeth*4)*TAU,r=i%4===0||i%4===3?root:outer;
    const x=Math.cos(a)*r,y=Math.sin(a)*r;
    if(i===0)shape.moveTo(x,y);else shape.lineTo(x,y);
  }
  shape.closePath();const hole=new T.Path();hole.absarc(0,0,root*.38,0,TAU,true);shape.holes.push(hole);
  return new T.ExtrudeGeometry(shape,{depth,steps:1,bevelEnabled:true,bevelSegments:1,bevelSize:.032,bevelThickness:.025,curveSegments:16})
    .translate(0,0,-depth*.5);
}

export function field(root,style,hot=false){
  const pattern={
    molten:`float vein=exp(-abs(sin(a*7.+r*26.+n*2.4))*28.)*(.22+.78*smoothstep(.25,.58,n));
      float bubble=pow(.5+.5*sin(n*15.+r*18.-t*5.),12.); float band=pow(.5+.5*sin(r*26.-t*5.+n*4.),6.);
      float value=.48*n+.59*vein+.23*bubble+.21*band;`,
    magnetic:`float line=exp(-abs(sin(r*24.+sin(a*2.)*3.+n*2.-t*3.4))*25.);
      float spike=exp(-abs(sin(a*8.+r*6.+n))*27.);float value=.54*line+.21*spike+.38*n;`,
    spiral:`float curl=pow(.5+.5*sin(a*7.+r*27.+n*2.1+t*7.),10.);
      float value=.76*curl+.41*n;`,
    haze:`float value=pow(n,1.6)*.86;`
  }[style];
  const color=hot?FIRE:style==='haze'?0x253754:BLUE;
  const surface=fieldMesh(new T.PlaneGeometry(2,2),`void main(){
    vec2 v=(q-.5)*2.;float r=length(v),a=atan(v.y,v.x);
    float n=.53+.26*sin(v.x*29.+v.y*22.-t*2.)+.19*sin(v.y*47.-v.x*39.+t*.8);
    float fade=1.-smoothstep(.27,.90+.08*n,r);
    ${pattern}
    vec3 shade=mix(tint,${hot?'vec3(1.,.71,.26)':'vec3(.62,.84,1.)'},pow(clamp(value,0.,1.),3.));
    gl_FragColor=vec4(shade,alpha*fade*clamp(value,0.,1.));
  }`,{color,blending:T.NormalBlending});
  surface.rotation.x=-Math.PI/2;surface.position.y=.151;root.add(surface);return surface;
}

export function setField(surface,x,y,z,w,d,time,alpha){
  surface.visible=alpha>.004;surface.position.set(x,y,z);surface.scale.set(w,d,1);
  surface.material.uniforms.alpha.value=alpha;surface.material.uniforms.t.value=time;
}

export function batch(root,geometry,material,count){
  const node=new T.InstancedMesh(geometry,material,count);node.frustumCulled=false;node.count=0;
  node.instanceMatrix.setUsage(T.DynamicDrawUsage);root.add(node);return node;
}

export function setPose(mesh,index,pose){pose.updateMatrix();mesh.setMatrixAt(index,pose.matrix);}
export function showBatch(mesh,count){mesh.count=count;mesh.instanceMatrix.needsUpdate=true;}

export function beam(root,color,r=.037){
  return mesh(root,new T.CylinderGeometry(r,r,1,7),luminous(color,0));
}

const up=new T.Vector3(0,1,0),delta=new T.Vector3();
export function connectBeam(node,a,b,alpha){
  node.material.opacity=alpha;node.visible=alpha>.008;
  if(!node.visible)return;
  delta.subVectors(b,a);node.position.copy(a).lerp(b,.5);node.scale.y=delta.length();
  if(node.scale.y>1e-6)node.quaternion.setFromUnitVectors(up,delta.normalize());
}

export class LiquidTube{
  constructor(root,env,{hot=false,detail=30}={}){
    const path=new T.LineCurve3(new T.Vector3(),new T.Vector3(1,0,0));
    const geometry=new T.TubeGeometry(path,detail,.2,8,false);
    geometry.attributes.position.setUsage(T.DynamicDrawUsage);
    const material=metal(env,hot?0xbe4129:0x8ab4d2,.14,hot?1:0);
    this.seams=metalCracks(material,hot);this.node=mesh(root,geometry,material);this.node.frustumCulled=false;
    this.points=Array.from({length:detail+1},()=>new T.Vector3());
    this.axis=new T.Vector3();this.side=new T.Vector3();this.normal=new T.Vector3();this.temp=new T.Vector3();
  }
  update(path,radius,time,alpha=1){
    this.node.visible=alpha>.008;if(!this.node.visible)return;
    const {points,axis,side,normal,temp}=this,last=points.length-1, pos=this.node.geometry.attributes.position;
    points.forEach((point,i)=>path(i/last,point));
    for(let i=0;i<=last;i++){
      axis.subVectors(points[Math.min(last,i+1)],points[Math.max(0,i-1)]).normalize();
      side.crossVectors(axis,Math.abs(axis.y)<.92?up:temp.set(1,0,0)).normalize();normal.crossVectors(axis,side);
      const r=Math.max(.012,radius(i/last))*alpha;
      for(let j=0;j<=8;j++){
        const a=j/8*TAU,strain=r*(.90+.14*Math.sin(i*.51+time*10+j*.69));
        temp.copy(points[i]).addScaledVector(side,Math.cos(a)*strain).addScaledVector(normal,Math.sin(a)*strain);
        pos.setXYZ(i*9+j,temp.x,temp.y,temp.z);
      }
    }
    pos.needsUpdate=true;this.node.geometry.computeVertexNormals();
    this.seams.t.value=time;this.seams.charge.value=alpha*.77;
    this.node.material.roughness=.12+.14*(1-alpha);
  }
}

const particulate=[
  ['iron sand',()=>new T.DodecahedronGeometry(.37,0),0x292a34,false],
  ['steel flakes',()=>new T.OctahedronGeometry(.60),STEEL,false],
  ['molten drops',()=>new T.SphereGeometry(.54,7,5),FIRE,true],
  ['metal fittings',()=>new T.TorusGeometry(.43,.13,5,7),0x8198b3,false],
  ['electric sparks',()=>new T.OctahedronGeometry(.61),0xd6f3ff,true],
  ['crystal shards',()=>new T.ConeGeometry(.34,.93,5),BLUE,true],
  ['ash',()=>new T.TetrahedronGeometry(.45),0x59453d,false],
  ['steam',()=>new T.SphereGeometry(.58,7,5),0xb7cce2,false]
];

export class MetalParticles{
  constructor(world,env,root,size,seed){
    const random=seededRandom(seed);
    this.samples=Array.from({length:size},(_,i)=>({kind:i%8,a:random()*TAU,r:.39+random(),lift:random(),size:.036+random()*.106,delay:random()}));
    this.bins=particulate.map(([label,geometry,color,glow],i)=>{
      const mat=i===7?luminous(color,.16,T.NormalBlending):glow?luminous(color,.86):metal(env,color,i===0?.78:.34);
      const node=batch(root,geometry(),mat,Math.ceil(size/8));node.name=label;if(glow)world.bloom.mark(node);return node;
    });
    this.pose=new T.Object3D();this.counts=Array(8).fill(0);
  }
  render(count,update){
    this.counts.fill(0);
    for(let i=0;i<Math.min(count,this.samples.length);i++){
      const sample=this.samples[i],pose=this.pose;
      if(update(sample,pose,i))setPose(this.bins[sample.kind],this.counts[sample.kind]++,pose);
    }
    this.bins.forEach((mesh,i)=>showBatch(mesh,this.counts[i]));
  }
}
