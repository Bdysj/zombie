// Draw-call batching for the procedural 3D character models ("rigid skinning").
//
// Every character is built from 25–110 small meshes, i.e. ~100 draw calls per unit, which made the
// board crawl with a few dozen units. At build time we merge, per material, all opaque parts of a
// model into one SkinnedMesh. Each source part becomes a bone of a shared skeleton whose bone matrix
// is simply that part's live matrixWorld, so every animation the model's update() performs (joint
// rotations, part scaling, VFX moving a part, ...) is reproduced exactly — nothing has to be static.
//
// The original part meshes stay in the scene graph untouched (anchors, sockets, raycasts, clones and
// pose-copy code keep working); they are only moved to SOURCE_LAYER so cameras do not draw them twice.
// Per frame the skeleton zeroes bones whose part (or an ancestor) is hidden, and verifyCharacter3D()
// hands a part back to normal rendering if anything swaps its material/geometry/layers.
//
// Normals: three's skinning transforms normals with the bone matrix itself, which is wrong for the
// non-uniformly scaled primitives these models are made of, so skinnormal_vertex is patched to use the
// inverse-transpose (WebGL2 GLSL ES 3.0 inverse()).
import * as T from './three.js';

export const SOURCE_LAYER=31;
const SOURCE_MASK=1<<SOURCE_LAYER;
const STATE=new WeakMap();
const GEOMETRY_CACHE=new Map();
const SEEN_GEOMETRIES=new WeakSet();
const IDENTITY=new T.Matrix4();
const _rootInv=new T.Matrix4(),_rel=new T.Matrix4();
const BASE_ON_BEFORE_RENDER=T.Object3D.prototype.onBeforeRender;
const SKINNABLE=m=>m.isMeshStandardMaterial||m.isMeshBasicMaterial||m.isMeshLambertMaterial||m.isMeshPhongMaterial||m.isMeshToonMaterial||m.isMeshNormalMaterial||m.isMeshMatcapMaterial;
const surfaces=new WeakMap();
const surfaceMaterials=new Map();

// Cached, untextured model materials differ principally in color and physical surface values.
export function registerRigidSurfaceMaterial(material){
 if(!material.transparent&&material.opacity===1)surfaces.set(material,{
  color:material.color.clone(),emissive:material.emissive.clone(),emissiveIntensity:material.emissiveIntensity,
  roughness:material.roughness,metalness:material.metalness,version:material.version,
 });
}

function surfaceChanged(material,saved){
 return material.version!==saved.version||material.transparent||material.opacity!==1||
  !material.color.equals(saved.color)||!material.emissive.equals(saved.emissive)||
  material.emissiveIntensity!==saved.emissiveIntensity||material.roughness!==saved.roughness||material.metalness!==saved.metalness;
}

function surfaceKey(material){
 const saved=surfaces.get(material);
 if(!saved||surfaceChanged(material,saved))return null;
 return `${material.side}|${material.flatShading}|${material.depthWrite}|${material.depthTest}|${material.fog}|${material.toneMapped}`;
}

function surfaceMaterial(key,source){
 let material=surfaceMaterials.get(key);
 if(!material){
  material=source.clone();
  material.color.set(0xffffff);
  material.vertexColors=true;
  material.onBeforeCompile=shader=>{
   const varying='varying vec3 partEmission; varying vec2 partSurface;';
   shader.vertexShader=shader.vertexShader
    .replace('#include <common>',`#include <common>\nattribute vec3 rigidEmission; attribute vec2 rigidSurface; ${varying}`)
    .replace('#include <begin_vertex>','#include <begin_vertex>\npartEmission = rigidEmission; partSurface = rigidSurface;');
   shader.fragmentShader=shader.fragmentShader
    .replace('#include <common>',`#include <common>\n${varying}`)
    .replace('totalEmissiveRadiance = emissive','totalEmissiveRadiance = partEmission')
    .replace('#include <roughnessmap_fragment>','float roughnessFactor = partSurface.x;')
    .replace('#include <metalnessmap_fragment>','float metalnessFactor = partSurface.y;');
  };
  surfaceMaterials.set(key,material);
 }
 return material;
}

export const batchStats={models:0,sources:0,skins:0,released:0};

const NORMAL_LINE='objectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;';
if(T.ShaderChunk?.skinnormal_vertex?.includes(NORMAL_LINE)){
 T.ShaderChunk.skinnormal_vertex=T.ShaderChunk.skinnormal_vertex.replace(NORMAL_LINE,
  'objectNormal = inverse( transpose( mat3( skinMatrix ) ) ) * objectNormal;');
}

let disabled=false;
try{disabled=typeof location!=='undefined'&&/[?&]nobatch=1\b/.test(location.search);}catch{}
export function setModelBatching(on){disabled=!on;}
export function modelBatchingEnabled(){return !disabled;}
export function isBatchSource(node){return Boolean(node?.isMesh&&(node.layers.mask&SOURCE_MASK));}
export function isBatchSkin(node){return Boolean(node?.userData?.perfSkin);}

function mergeable(mesh,anchors,transparent){
 if(!mesh.isMesh||mesh.isInstancedMesh||mesh.isSkinnedMesh||mesh.isBatchedMesh||anchors.has(mesh))return false;
 const m=mesh.material,g=mesh.geometry;
 if(!m||Array.isArray(m)||!SKINNABLE(m)||m.transparent&&!transparent||m.vertexColors||m.visible===false||m.onBeforeCompile!==T.Material.prototype.onBeforeCompile)return false;
 if(!g?.isBufferGeometry||!g.attributes.position||!g.attributes.normal||g.attributes.position.isInterleavedBufferAttribute)return false;
 if(Object.keys(g.morphAttributes??{}).length||mesh.morphTargetInfluences)return false;
 for(const name in g.attributes)if(name!=='position'&&name!=='normal'&&name!=='uv')return false;
 if(mesh.onBeforeRender!==BASE_ON_BEFORE_RENDER||mesh.matrixAutoUpdate===false||mesh.layers.mask!==1)return false;
 return true;
}

function buildGeometry(entries,physical){
 let vertices=0,indices=0,uv=false;
 for(const {mesh} of entries){const g=mesh.geometry;vertices+=g.attributes.position.count;indices+=g.index?g.index.count:g.attributes.position.count;uv||=Boolean(g.attributes.uv);}
 const pos=new Float32Array(vertices*3),nor=new Float32Array(vertices*3),uvs=uv?new Float32Array(vertices*2):null;
 const skinIndex=new Uint16Array(vertices*4),skinWeight=new Float32Array(vertices*4);
 const colors=physical?new Float32Array(vertices*3):null;
 const emission=physical?new Float32Array(vertices*3):null;
 const surface=physical?new Float32Array(vertices*2):null;
 const idx=vertices>65535?new Uint32Array(indices):new Uint16Array(indices);
 let vo=0,io=0;
 for(const {mesh,bone,flip} of entries){
  const g=mesh.geometry,P=g.attributes.position,N=g.attributes.normal,U=g.attributes.uv,count=P.count;
  pos.set(P.array.subarray(0,count*3),vo*3);
  if(N.isInterleavedBufferAttribute||N.itemSize!==3)for(let i=0;i<count;i++){nor[(vo+i)*3]=N.getX(i);nor[(vo+i)*3+1]=N.getY(i);nor[(vo+i)*3+2]=N.getZ(i);}
  else nor.set(N.array.subarray(0,count*3),vo*3);
  if(uvs&&U)for(let i=0;i<count;i++){uvs[(vo+i)*2]=U.getX(i);uvs[(vo+i)*2+1]=U.getY(i);}
  for(let i=0;i<count;i++){skinIndex[(vo+i)*4]=bone;skinWeight[(vo+i)*4]=1;}
  if(physical){
   const {color,emissive,emissiveIntensity,roughness,metalness}=mesh.material;
   const red=emissive.r*emissiveIntensity,green=emissive.g*emissiveIntensity,blue=emissive.b*emissiveIntensity;
   for(let i=vo;i<vo+count;i++){
    colors[i*3]=color.r;colors[i*3+1]=color.g;colors[i*3+2]=color.b;
    emission[i*3]=red;emission[i*3+1]=green;emission[i*3+2]=blue;
    surface[i*2]=roughness;surface[i*2+1]=metalness;
   }
  }
  const total=g.index?g.index.count:count,start=Math.max(0,g.drawRange.start),end=Math.min(total,start+g.drawRange.count);
  for(let i=start;i+2<end;i+=3){
   const a=g.index?g.index.getX(i):i,b=g.index?g.index.getX(i+1):i+1,c=g.index?g.index.getX(i+2):i+2;
   idx[io++]=vo+a;idx[io++]=vo+(flip?c:b);idx[io++]=vo+(flip?b:c);
  }
  vo+=count;
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.BufferAttribute(pos,3));
 geo.setAttribute('normal',new T.BufferAttribute(nor,3));
 if(uvs)geo.setAttribute('uv',new T.BufferAttribute(uvs,2));
 if(physical){
  geo.setAttribute('color',new T.BufferAttribute(colors,3));
  geo.setAttribute('rigidEmission',new T.BufferAttribute(emission,3));
  geo.setAttribute('rigidSurface',new T.BufferAttribute(surface,2));
 }
 geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(skinIndex,4));
 geo.setAttribute('skinWeight',new T.BufferAttribute(skinWeight,4));
 geo.setIndex(new T.BufferAttribute(io===idx.length?idx:idx.slice(0,io),1));
 geo.userData.shared3D=true;geo.userData.perfSkin=true;
 return geo;
}

// Bone textures are GPU resources: free them when the model leaves its parent (they are rebuilt on
// demand if it is shown again) and, as a safety net, when the skeleton is garbage-collected.
const BONE_TEXTURES=typeof FinalizationRegistry!=='undefined'?new FinalizationRegistry(holder=>holder.texture?.dispose()):null;

// A material drawn by both skinned and plain meshes makes three.js re-derive its program for every
// draw (materialProperties.skinning flips back and forth). Skins therefore render through a Proxy of the
// shared material: same properties/uniform values (always live), but its own renderer state.
const SKIN_MATERIALS=new WeakMap();
function skinMaterial(material){
 let proxy=SKIN_MATERIALS.get(material);
 if(!proxy){proxy=new Proxy(material,{});SKIN_MATERIALS.set(material,proxy);}
 return proxy;
}

function makeSkeleton(bones,root,state){
 const skeleton=new T.Skeleton(bones,bones.map(()=>IDENTITY));
 const holder={texture:null};
 const compute=skeleton.computeBoneTexture;
 skeleton.computeBoneTexture=function(){const r=compute.call(this);holder.texture=this.boneTexture;return r;};
 BONE_TEXTURES?.register(skeleton,holder);
 root.addEventListener('removed',()=>{skeleton.dispose();holder.texture=null;});
 const chains=bones.map(bone=>{const chain=[];for(let o=bone;o&&o!==root;o=o.parent)chain.push(o);return chain;});
 skeleton.update=function(){
  const out=this.boneMatrices,live=state.live;
  for(let i=0;i<bones.length;i++){
   let shown=live[i];
   if(shown){const chain=chains[i];for(let k=0;k<chain.length;k++)if(!chain[k].visible){shown=false;break;}}
   if(shown)out.set(bones[i].matrixWorld.elements,i*16);
   else out.fill(0,i*16,i*16+16);
  }
  if(this.boneTexture!==null)this.boneTexture.needsUpdate=true;
 };
 return skeleton;
}

/** Group articulated meshes by compatible render state. Authored surface values travel with each part. */
export function batchCharacter3D(model,{transparent=false}={}){
 if(disabled||!model?.root||STATE.has(model.root))return false;
 const root=model.root,anchors=new Set(Object.values(model.anchors??{}));
 const groups=new Map();
 root.traverse(o=>{
  if(o===root||!mergeable(o,anchors,transparent))return;
  const physical=surfaceKey(o.material);
  const key=(physical===null?o.material.id:'surface:'+physical)+'|'+o.renderOrder;
  let group=groups.get(key);
  if(!group)groups.set(key,group={material:o.material,physical,renderOrder:o.renderOrder,meshes:[]});
  group.meshes.push(o);
 });
 const used=[...groups.values()].filter(g=>g.meshes.length>=2);
 if(!used.length)return false;
 root.updateMatrixWorld(true);
 _rootInv.copy(root.matrixWorld).invert();
 const bones=[],state={live:null,sources:[],skins:[],surfaces:new Map()};
 const plans=used.map(group=>group.meshes.map(mesh=>{
  const bone=bones.length;bones.push(mesh);
  const flip=_rel.multiplyMatrices(_rootInv,mesh.matrixWorld).determinant()<0;
  return {mesh,bone,flip};
 }));
 state.live=new Array(bones.length).fill(true);
 const skeleton=makeSkeleton(bones,root,state);
 used.forEach((group,g)=>{
  const entries=plans[g];
  const key=`${model.id??''}|${entries.map(e=>`${e.mesh.geometry.id}:${e.bone}:${e.flip?1:0}${group.physical===null?'':':'+e.mesh.material.id}`).join(',')}`;
  // Only parts built from shared (cached) primitives give a stable cache key; anything else gets a
  // per-instance geometry that is disposed with the unit (actors.remove skips shared3D geometry).
  // Module-level geometries without the flag count as shared once a second model has used them.
  const cacheable=entries.every(e=>e.mesh.geometry.userData?.shared3D||SEEN_GEOMETRIES.has(e.mesh.geometry));
  let geometry=cacheable?GEOMETRY_CACHE.get(key):null;
  if(!geometry){
   geometry=buildGeometry(entries,group.physical!==null);
   if(cacheable)GEOMETRY_CACHE.set(key,geometry);
   else geometry.userData.shared3D=false;
  }
  const skin=new T.SkinnedMesh(geometry,group.physical===null?skinMaterial(group.material):surfaceMaterial(group.physical,group.material));
  skin.name='perf-skin';skin.renderOrder=group.renderOrder;skin.frustumCulled=false;
  skin.bindMode=T.AttachedBindMode??'attached';
  skin.bind(skeleton,IDENTITY);
  skin.raycast=()=>{}; // pick against the (layer-31) source parts instead
  skin.userData.perfSkin=true;
  root.add(skin);
  state.skins.push(skin);
  for(const e of entries){
   const original=e.mesh.material;
   let surface=null;
   if(group.physical!==null){
    surface=state.surfaces.get(original);
    if(!surface)state.surfaces.set(original,surface={saved:surfaces.get(original),changed:false});
   }
   state.sources.push({mesh:e.mesh,bone:e.bone,material:original,geometry:e.mesh.geometry,parent:e.mesh.parent,mask:e.mesh.layers.mask,surface});
   e.mesh.userData.perfSourceMask=e.mesh.layers.mask;
   e.mesh.layers.mask=SOURCE_MASK;
  }
 });
 for(const plan of plans)for(const e of plan)SEEN_GEOMETRIES.add(e.mesh.geometry);
 STATE.set(root,state);
 batchStats.models++;batchStats.sources+=bones.length;batchStats.skins+=state.skins.length;
 return true;
}

function release(state,s){
 state.live[s.bone]=false;
 const mask=s.mesh.layers.mask;
 if(mask&SOURCE_MASK)s.mesh.layers.mask=(mask&~SOURCE_MASK)|s.mask;
 s.released=true;
 batchStats.released++;
}

/** Hand parts back to normal rendering when something swapped their material/geometry/layers. */
export function verifyCharacter3D(model){
 const state=model&&STATE.get(model.root??model);
 if(!state)return 0;
 let count=0;
 for(const [material,record] of state.surfaces)record.changed=surfaceChanged(material,record.saved);
 for(const s of state.sources){
  if(s.released)continue;
  const m=s.mesh;
  if(s.surface?.changed||m.material!==s.material||m.geometry!==s.geometry||m.layers.mask!==SOURCE_MASK||m.parent!==s.parent){release(state,s);count++;}
 }
 return count;
}

/** Undo batching on a cloned hierarchy (clones share the live model's skeleton/bones): drop the
 * cloned skins (they reference the live skeleton and shared geometry) and re-enable the cloned parts. */
export function unbatchClone(root){
 const skins=[];
 root.traverse(o=>{
  if(o.userData?.perfSkin&&o.isSkinnedMesh)skins.push(o);
  else if(o.isMesh&&o.userData?.perfSourceMask!==undefined&&(o.layers.mask&SOURCE_MASK))o.layers.mask=(o.layers.mask&~SOURCE_MASK)|o.userData.perfSourceMask;
 });
 // skins are always the trailing children of their parent, so index-based pose pairing stays valid
 for(const s of skins)s.removeFromParent();
 return skins.length;
}

const _ownInv=new T.Matrix4(),_partRel=new T.Matrix4(),_nm=new T.Matrix3(),_pv=new T.Vector3();
function materialKey(m){
 return [m.type,m.color?.getHex(),m.emissive?.getHex(),m.emissiveIntensity,m.roughness,m.metalness,m.flatShading,m.side,m.opacity,m.transparent,m.depthWrite,m.fog,m.toneMapped].join('|');
}
/**
 * Bake a purely decorative, never-animated group (e.g. board scenery) into one mesh per distinct
 * material. Source meshes are removed and their geometries/materials disposed. Returns draws saved.
 */
export function mergeStaticGroup(group){
 group.updateMatrixWorld(true);
 _ownInv.copy(group.matrixWorld).invert();
 const buckets=new Map(),meshes=[];
 group.traverse(o=>{
  if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||Array.isArray(o.material)||o.children.length)return;
  const g=o.geometry;
  if(!g.attributes.position||!g.attributes.normal)return;
  for(const name in g.attributes)if(name!=='position'&&name!=='normal'&&name!=='uv')return;
  const key=materialKey(o.material)+'|'+o.renderOrder;
  let b=buckets.get(key);if(!b)buckets.set(key,b={material:o.material,renderOrder:o.renderOrder,meshes:[]});
  b.meshes.push(o);meshes.push(o);
 });
 let saved=0;
 for(const b of buckets.values()){
  if(b.meshes.length<2)continue;
  let vertices=0,indices=0;
  for(const o of b.meshes){const g=o.geometry;vertices+=g.attributes.position.count;indices+=g.index?g.index.count:g.attributes.position.count;}
  const pos=new Float32Array(vertices*3),nor=new Float32Array(vertices*3),idx=vertices>65535?new Uint32Array(indices):new Uint16Array(indices);
  let vo=0,io=0;
  for(const o of b.meshes){
   _partRel.multiplyMatrices(_ownInv,o.matrixWorld);_nm.getNormalMatrix(_partRel);
   const flip=_partRel.determinant()<0,g=o.geometry,P=g.attributes.position,N=g.attributes.normal,count=P.count;
   for(let i=0;i<count;i++){
    _pv.fromBufferAttribute(P,i).applyMatrix4(_partRel);pos.set([_pv.x,_pv.y,_pv.z],(vo+i)*3);
    _pv.fromBufferAttribute(N,i).applyMatrix3(_nm).normalize();nor.set([_pv.x,_pv.y,_pv.z],(vo+i)*3);
   }
   const total=g.index?g.index.count:count;
   for(let i=0;i+2<total;i+=3){
    const a=g.index?g.index.getX(i):i,c1=g.index?g.index.getX(i+1):i+1,c2=g.index?g.index.getX(i+2):i+2;
    idx[io++]=vo+a;idx[io++]=vo+(flip?c2:c1);idx[io++]=vo+(flip?c1:c2);
   }
   vo+=count;
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(pos,3));geo.setAttribute('normal',new T.BufferAttribute(nor,3));
  geo.setIndex(new T.BufferAttribute(idx,1));geo.computeBoundingSphere();
  const merged=new T.Mesh(geo,b.material);merged.renderOrder=b.renderOrder;merged.name='perf-static';
  group.add(merged);
  for(const o of b.meshes){
   o.removeFromParent();o.geometry.dispose();
   if(o.material!==b.material)o.material.dispose();
  }
  saved+=b.meshes.length-1;
 }
 return saved;
}

export function characterBatchInfo(model){
 const state=model&&STATE.get(model.root??model);
 if(!state)return {skins:0,sources:0,released:0};
 return {skins:state.skins.length,sources:state.sources.length,released:state.sources.filter(s=>s.released).length};
}
