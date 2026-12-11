import * as T from './three.js';
import {laneZ,seededRandom} from './config.js';
import {makeGlow,ring} from './visuals.js';
import {AdditiveParticles} from './additive-particles.js';
import {sharedGeometry,VfxPool,isSharedGeometry} from './vfx-pool.js';

export const TAU=Math.PI*2;

const screenCorner=new T.Vector3();

export function stageTopOffset(camera,object,bounds,limit){
  camera.updateWorldMatrix(true,false);
  object.updateWorldMatrix(true,false);
  const {min,max}=bounds;
  let top=-Infinity;
  for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
    const point=screenCorner.set(x,y,z).applyMatrix4(object.matrixWorld).project(camera);
    top=Math.max(top,point.y);
  }
  const screenUnitsPerHeight=camera.projectionMatrix.elements[5]*camera.matrixWorld.elements[5];
  return Math.max(0,top-limit)/screenUnitsPerHeight;
}

export function luminous(color,opacity=1,blending=T.AdditiveBlending){
  return new T.MeshBasicMaterial({color,opacity,blending,depthWrite:false,toneMapped:false,transparent:true,
    side:T.DoubleSide,forceSinglePass:blending===T.AdditiveBlending});
}

export function fieldMesh(geometry,fragment,{color=0xffffff,alpha=0,blending=T.AdditiveBlending,extra={}}={}){
  return new T.Mesh(geometry,new T.ShaderMaterial({
    side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false,blending,forceSinglePass:true,
    uniforms:{t:{value:0},alpha:{value:alpha},tint:{value:new T.Color(color)},...extra},
    vertexShader:`varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;uniform float t,alpha;uniform vec3 tint;${fragment}`,
  }));
}

export function column(color,radius,height){
  const beam=fieldMesh(sharedGeometry(`column:${radius}:${height}`,()=>new T.CylinderGeometry(radius*.49,radius,height,24,1,true)),`
    void main(){float streak=.22+.64*pow(.5+.5*sin(q.x*120.+q.y*19.-t*14.),3.);
    float fading=pow(max(0.,1.-q.y),.68);gl_FragColor=vec4(tint,alpha*fading*streak);}`,{color});
  beam.position.y=height*.5;
  return beam;
}

export function releaseStage(root){
  const fragment=fragmentOwners.get(root);
  if(fragment){
    root.removeFromParent();
    fragmentOwners.delete(root);
    fragment.mesh.material.map=null;
    fragment.pool.release(fragment);
    return;
  }
  root.removeFromParent();
  const materials=new Set(),geometry=new Set();
  (function walk(node){
    // rig-afterimage ghosts clone a live character (shared geometry/materials/skins): never dispose those.
    if(node.userData.atlasGhost)return;
    if(node.geometry&&!isSharedGeometry(node)&&!node.geometry.userData.shared3D)geometry.add(node.geometry);
    for(const m of Array.isArray(node.material)?node.material:node.material?[node.material]:[])
      if(!m.userData.shared3D)materials.add(m);
    if(node.isInstancedMesh)node.dispose();
    for(const child of node.children)walk(child);
  })(root);
  for(const item of geometry)item.dispose();
  for(const item of materials)item.dispose();
}

const fragmentPools=new WeakMap(),fragmentOwners=new WeakMap();
function fragmentPool(world){
  let pool=fragmentPools.get(world);
  if(!pool){
    pool=new VfxPool(()=>{
      const geometry=sharedGeometry('stage-fragment-proxy',()=>new T.PlaneGeometry(1,1).translate(0,.5,0));
      const mesh=new T.Mesh(geometry,luminous(0xffffff,.96,T.NormalBlending));
      const root=new T.Group();root.add(mesh);
      return {mesh,root,pool};
    },{cap:96,destroy:({mesh})=>mesh.material.dispose()});
    fragmentPools.set(world,pool);
  }
  return pool;
}

export function disposeStageFragments(world){fragmentPools.get(world)?.dispose();fragmentPools.delete(world);}

export function acquireStageFragment(world,source,color,renderOrder=0){
  const fragment=fragmentPool(world).acquire();
  const {mesh,root}=fragment;
  fragmentOwners.set(root,fragment);
  mesh.material.map=source.material.map;
  mesh.material.color.set(color);mesh.material.opacity=.96;
  mesh.renderOrder=renderOrder;
  root.scale.setScalar(1);
  root.rotation.set(0,0,0);
  mesh.position.copy(source.position);mesh.quaternion.copy(source.quaternion);mesh.scale.copy(source.scale);
  return fragment;
}

export function captureStageFragments(world,event,shards,bursts,{
  color,reduced,crystal=false,accent=0x9fb653,burstScale=1,poseFromMark=false,immediateShatter=false
}){
  const linger=crystal&&!immediateShatter;
  for(const mark of event.victims){
    const actor=world.actors.entries.get(mark.id);
    if(!actor?.sprite.material.map)continue;
    const source=actor.sprite,initialCut=immediateShatter?.09:0;
    const fragment=acquireStageFragment(world,source,color,crystal?14:0);
    const {mesh,root}=fragment;
    mesh.material.opacity=.96*(1-initialCut);
    if(poseFromMark)root.position.set(mark.x,mark.y,mark.z);
    else root.position.copy(actor.root.position);
    fragment.initialCut=initialCut;fragment.start=event.at;fragment.hold=linger?.085:0;
    world.scene.add(root);shards.push(fragment);
    bursts.spawn({...event,id:mark.id,x:mark.x,lane:mark.lane,at:event.at+(linger?.09:0)},
      {color,count:reduced?3:Math.round(13*burstScale),radius:.94*burstScale,life:.54,rings:false,blades:true});
    if(crystal)bursts.spawn({...event,id:mark.id,x:mark.x,lane:mark.lane,at:event.at+.13},
      {color:accent,count:reduced?2:Math.round(6*burstScale),radius:.81*burstScale,life:.48,rings:false,blades:true});
  }
}

export function updateStageFragments(shards,time){
  let count=0;
  for(const shard of shards){
    const {root,mesh,start,initialCut,hold}=shard;
    const age=time-start-hold,t=Math.max(0,age/.55);
    if(t>=1){releaseStage(root);continue;}
    mesh.material.opacity=.96*(1-initialCut)*(1-t**1.31);
    root.scale.set(1+.13*t,1+.27*t,1);
    shards[count++]=shard;
  }
  shards.length=count;
}

const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const up=vec(0,1);
const floorShader=`
  float noise(vec2 p){return fract(sin(dot(p,vec2(9.8,73.6)))*43758.54);}
  void main(){
    vec2 p=q*2.-1.;float a=atan(p.y,p.x), r=length(p);
    float wave=sin(r*32.-t*5.+sin(a*7.+t)*2.1);
    float threads=pow(.5+.5*sin(a*12.+3.*sin(r*13.-t)),7.);
    float fade=1.-smoothstep(.16,.99,r+.07*sin(a*7.+t)+.045*sin(a*17.));
    float fleck=noise(floor(p*32.));
    gl_FragColor=vec4(tint,alpha*fade*(.10+.36*threads+.40*pow(max(0.,wave),6.))*(.68+.32*fleck));
  }`;
const lightShader=`
  void main(){
    float rim=.48+.52*sin(q.x*3.14159);
    float profile=sin(q.y*3.14159);
    float breakUp=.55+.45*pow(.5+.5*sin(q.y*41.-t*13.+q.x*19.),2.);
    gl_FragColor=vec4(tint,alpha*rim*profile*breakUp);
  }`;
// Stage scenes are created per cast/event and thrown away ~0.5-1s later. Nodes built by the generic helpers
// below are colour-agnostic (tint is re-applied every frame), so a disposed scene parks them here and the next
// scene reuses them instead of rebuilding geometry + materials (which also forced shader-program relinks).
const stagePools=new WeakMap(),STAGE_POOL_CAP=128,STAGE_POOL_TOTAL=768;
export function disposeStageScenes(world){
  const pool=stagePools.get(world);
  if(!pool)return;
  for(const nodes of pool.buckets.values())for(const node of nodes)releaseStage(node);
  stagePools.delete(world);
}
export class StageScene{
  nodes=new Map();
  constructor(world){
    this.world=world;
    let pool=stagePools.get(world);
    if(!pool)stagePools.set(world,pool={buckets:new Map(),size:0});
    this.pool=pool;
    this.root=new T.Group();world.scene.add(this.root);
  }
  use(key,create,kind){
    let node=this.nodes.get(key);
    if(!node){
      node=kind?this.pool.buckets.get(kind)?.pop():undefined;
      if(node)this.pool.size--;
      if(!node){node=create();if(kind)node.userData.stagePoolKind=kind;}
      this.nodes.set(key,node);this.root.add(node);
    }
    node.visible=true;return node;
  }
  reset(){for(const node of this.nodes.values())node.visible=false;}
  halo(key,p,scale,color,alpha){
    const node=this.use(key,()=>makeGlow(this.world.glow,color,scale,alpha),'halo');
    node.position.copy(p);node.scale.set(scale,scale,1);node.material.color.set(color);node.material.opacity=alpha;return node;
  }
  field(key,p,w,d,t,color,alpha){
    const node=this.use(key,()=>fieldMesh(sharedGeometry('stage-field',()=>new T.PlaneGeometry(2,2)),floorShader,{color}),'field');
    node.material.uniforms.tint.value.set(color);node.position.copy(p).setY(.15);node.rotation.x=-Math.PI/2;node.scale.set(w,d,1);
    node.material.uniforms.t.value=t;node.material.uniforms.alpha.value=alpha;node.renderOrder=-4;
  }
  beam(key,a,b,width,t,color,alpha){
    const node=this.use(key,()=>fieldMesh(sharedGeometry('stage-beam',()=>new T.CylinderGeometry(.64,1,1,7,1,true)),lightShader,{color}),'beam');
    node.material.uniforms.tint.value.set(color);
    const dir=b.clone().sub(a);node.position.copy(a).lerp(b,.5);
    node.scale.set(width,Math.max(.015,dir.length()),width);node.quaternion.setFromUnitVectors(up,dir.normalize());
    const u=node.material.uniforms;u.t.value=t;u.alpha.value=alpha;return node;
  }
  ribbon(key,points,t,color,alpha,width){
    const node=this.use(key,()=>{
      const geom=new T.BufferGeometry();
      geom.setAttribute('position',new T.BufferAttribute(new Float32Array(1800),3).setUsage(T.DynamicDrawUsage));
      const mesh=new T.Mesh(geom,luminous(color,alpha));mesh.frustumCulled=false;return mesh;
    },'ribbon');
    node.material.color.set(color);
    const attr=node.geometry.getAttribute('position');
    let count=0;
    for(let i=1;i<points.length&&count+6<=attr.count;i++){
      const a=points[i-1],b=points[i];
      const nx=a.z-b.z,ny=.16*Math.sin(t+i*.5),nz=b.x-a.x;
      const scale=width/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1);
      const x=nx*scale,y=ny*scale,z=nz*scale;
      attr.setXYZ(count++,a.x+x,a.y+y,a.z+z);
      attr.setXYZ(count++,a.x-x,a.y-y,a.z-z);
      attr.setXYZ(count++,b.x+x,b.y+y,b.z+z);
      attr.setXYZ(count++,b.x+x,b.y+y,b.z+z);
      attr.setXYZ(count++,a.x-x,a.y-y,a.z-z);
      attr.setXYZ(count++,b.x-x,b.y-y,b.z-z);
    }
    if(count){attr.clearUpdateRanges();attr.addUpdateRange(0,count*3);attr.needsUpdate=true;}
    node.geometry.setDrawRange(0,count);node.material.opacity=alpha;
    return node;
  }
  trace(key,points,progress,t,color,alpha,width,trail=1){
    const last=points.length-1,head=Math.max(0,Math.min(1,progress))*last;
    const index=Math.floor(head),tip=points[index].clone().lerp(points[Math.min(index+1,last)],head-index);
    const start=Math.max(0,Math.floor(head-last*trail));
    this.ribbon(key,[...points.slice(start,index+1),tip],t,color,alpha,width);
    return tip;
  }
  orb(key,p,size,t,color,opacity=1){
    const node=this.use(key,()=>new T.Mesh(sharedGeometry('stage-orb',()=>new T.IcosahedronGeometry(1,1)),luminous(color,opacity,T.NormalBlending)),'orb');
    node.material.color.set(color);node.position.copy(p);node.rotation.set(t*.76,t*1.51,t*.6);
    node.scale.set(size*.82,size,size*.85);node.material.opacity=opacity;return node;
  }
  orbit(key,p,r,height,t,color,alpha,tilt=0){
    const points=Array.from({length:29},(_,i)=>{
      const a=i*TAU/28;return p.clone().add(vec(Math.cos(a)*r,Math.sin(a)*height,Math.sin(a)*r*.65+Math.cos(a)*tilt));
    });
    this.ribbon(key,points,t,color,alpha,.029);
  }
  dispose(){
    for(const node of this.nodes.values()){
      const kind=node.userData.stagePoolKind;if(!kind)continue;
      let list=this.pool.buckets.get(kind);if(!list)this.pool.buckets.set(kind,list=[]);
      if(list.length>=STAGE_POOL_CAP||this.pool.size>=STAGE_POOL_TOTAL)continue;
      node.removeFromParent();node.visible=false;node.renderOrder=0;list.push(node);this.pool.size++;
    }
    this.nodes.clear();
    releaseStage(this.root);
  }
}

export class StageBursts{
  live=[];
  dummy=new T.Object3D();
  constructor(world){
    this.world=world;
    this.shape=new T.OctahedronGeometry(1,0);
    this.particles=new AdditiveParticles(world.scene,this.shape,{toneMapped:false,side:T.DoubleSide,particleOpacity:true});
    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';
    ctx.beginPath();ctx.ellipse(20,48,10,7,-.3,0,TAU);ctx.fill();ctx.fillRect(26,12,5,34);
    ctx.beginPath();ctx.moveTo(30,9);ctx.bezierCurveTo(33,22,55,20,48,40);ctx.bezierCurveTo(47,28,34,30,28,20);ctx.fill();
    this.note=new T.CanvasTexture(canvas);this.note.colorSpace=T.SRGBColorSpace;
  }

  spawn(event,{color=0x90eaff,count=24,radius=2.1,life=.65,jet=0,notes=false,dirt=false,lightning=false,slowFor=0,rings=true,height=.14,depth=0,blades=false}={}){
    const root=new T.Group();root.position.set(event.x,height,laneZ(event.lane)+depth);
    const rng=seededRandom(event.id*4129+Math.round(event.at*199));
    const tint=new T.Color(color);
    const shards=Array.from({length:count},(_,i)=>{
      const colorValue=new T.Color(dirt&&i%4===0?0x805846:i%3===0?0xffffff:color).multiply(tint);
      const angle=rng()*TAU;
      return {color:colorValue,vx:Math.cos(angle)*(.45+rng()*radius*3),vz:Math.sin(angle)*(.48+rng()*radius*3),vy:1.45+rng()*(jet?5:2.35),size:.04+rng()*.085};
    });
    const wave=ring(color,1,.043),echo=ring(0xe6f6ff,1,.020),glow=makeGlow(this.world.glow,color,radius*1.80,.68);
    wave.visible=echo.visible=rings;
    wave.position.y=.024;echo.position.y=.033;glow.position.y=.48;
    const beam=jet?column(color,radius*.33,jet):null;
    const sprites=notes?shards.slice(0,Math.min(12,Math.round(count*.38))).map(()=>new T.Sprite(new T.SpriteMaterial({map:this.note,color,
      depthWrite:false,transparent:true,toneMapped:false}))):[];
    root.add(wave,echo,glow,...sprites);
    if(beam)root.add(beam);
    let bolt=null;
    if(lightning){
      const vertices=[];
      for(let i=0;i<4;i++){
        let previous=new T.Vector3((i-1.5)*.24,.17,0);
        for(let n=1;n<9;n++){
          const next=new T.Vector3((i-1.5)*.21+(rng()-.5)*.78,n*.43,(rng()-.5)*.60);
          vertices.push(previous,next);previous=next;
        }
      }
      bolt=new T.LineSegments(new T.BufferGeometry().setFromPoints(vertices),new T.LineBasicMaterial({
        color:0xeacaff,transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending}));
      root.add(bolt);this.world.bloom.mark(bolt);
    }
    for(const node of [wave,glow,beam])if(node)this.world.bloom.mark(node);
    this.world.scene.add(root);
    this.live.push({root,start:event.at,life,shards,wave,echo,beam,glow,radius,sprites,bolt,slowFor,blades});
  }

  update(time,reduced){
    if(!this.live.length){this.particles.clear();return;}
    this.particles.begin(this.live.reduce((total,burst)=>total+burst.shards.length,0));
    this.live=this.live.filter(e=>{
      e.root.visible=time+1e-8>=e.start;
      if(!e.root.visible)return true;
      const elapsed=Math.max(0,time-e.start),age=elapsed-.65*Math.min(elapsed,e.slowFor),p=age/e.life;
      if(p>=1){releaseStage(e.root);return false;}
      const fade=(1-p)**1.65,flash=fade*this.world.flashScale;
      e.wave.scale.setScalar(.14+e.radius*(1-(1-p)**2));e.wave.material.opacity=fade;
      e.echo.scale.setScalar(.11+e.radius*.73*p);e.echo.material.opacity=flash*.69;
      e.glow.material.opacity=flash*.63;
      if(e.beam){e.beam.material.uniforms.alpha.value=flash*.86;e.beam.material.uniforms.t.value=age;}
      if(e.bolt){e.bolt.rotation.y=age*8;e.bolt.material.opacity=flash*(.34+.66*Math.cos(age*36)**2);}
      e.shards.forEach((v,i)=>{
        const speed=e.blades?1.19:.72;
        const x=v.vx*age*speed,y=.06+Math.max(0,v.vy*age-3.6*age*age),z=v.vz*age*speed;
        this.dummy.position.set(x+e.root.position.x,y+e.root.position.y,z+e.root.position.z);
        if(e.blades){
          this.dummy.rotation.set(i*.23,Math.atan2(-v.vz,v.vx),.20-p*.45);
          this.dummy.scale.set(v.size*4.4,v.size*.40,v.size*.91);
        }else{
          this.dummy.rotation.set(age*5+i,age*8-i*.21,i*.19);
          this.dummy.scale.setScalar(v.size*(1+.3*p));
        }
        this.dummy.updateMatrix();this.particles.add(this.dummy.matrix,v.color,fade);
        const sprite=e.sprites[i];
        if(sprite){sprite.position.set(x*1.11,y+.19,z*1.11);sprite.scale.setScalar(.14+v.size);sprite.material.opacity=fade;sprite.material.rotation=reduced?0:age*(i%2?3:-3);}
      });
      return true;
    });
    this.particles.commit();
  }

  clear(){for(const {root} of this.live)releaseStage(root);this.live=[];this.particles.clear();}
  dispose(){this.clear();this.particles.dispose();this.note.dispose();this.shape.dispose();}
}
