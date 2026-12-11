import * as T from './three.js';

// Shared, never-disposed VFX geometries. Effects create the same ring/plane shapes many times a second;
// building (and uploading) a fresh BufferGeometry for every hit costs CPU, GC and GPU buffer churn.
const geometries=new Map();
export function sharedGeometry(key,create){
  let geometry=geometries.get(key);
  if(!geometry){geometry=create();geometry.userData.sharedVfx=true;geometries.set(key,geometry);}
  return geometry;
}
export const sharedTorus=(radius,width,radial=5,tubular=48)=>
  sharedGeometry(`torus:${radius}:${width}:${radial}:${tubular}`,()=>new T.TorusGeometry(radius,width,radial,tubular));

/** True for geometry that must survive the owner (shared pool geometry or explicitly borrowed). */
export const isSharedGeometry=(node)=>Boolean(node.isSprite||node.geometry?.userData.sharedVfx||node.userData.borrowedGeometry);

/** Same mesh as visuals.ring(), but on a shared torus geometry (flagged as borrowed for release helpers). */
export function sharedRing(color,radius=1,width=.03){
  const material=new T.MeshBasicMaterial({color,transparent:true,opacity:.75,depthWrite:false,side:T.DoubleSide,
    toneMapped:false,fog:false,blending:T.NormalBlending,forceSinglePass:true});
  const mesh=new T.Mesh(sharedTorus(radius,width),material);
  mesh.rotation.x=Math.PI/2;mesh.userData.borrowedGeometry=true;
  return mesh;
}

/** Bounded free-list. Objects beyond `cap` are handed to `destroy` instead of being kept. */
export class VfxPool{
  constructor(create,{cap=64,destroy=null}={}){this.create=create;this.cap=cap;this.destroy=destroy;this.free=[];}
  acquire(){return this.free.pop()??this.create();}
  release(item){
    if(this.free.length<this.cap)this.free.push(item);
    else this.destroy?.(item);
  }
  dispose(){if(this.destroy)for(const item of this.free)this.destroy(item);this.free.length=0;}
}

/** Dispose a released object tree, keeping shared geometry and any textures. */
export function disposeTree(root){
  root.removeFromParent();
  (function walk(node){
    if(node.userData.atlasGhost)return; // live-character clones (rig-afterimage) share GPU resources
    if(node.geometry&&!isSharedGeometry(node))node.geometry.dispose();
    const materials=Array.isArray(node.material)?node.material:node.material?[node.material]:[];
    for(const material of materials)material.dispose();
    for(const child of node.children)walk(child);
  })(root);
}

/**
 * Ref-counted cache for label canvas textures ("+3 金币", "打断!" ...).
 * Repeated labels reuse one CanvasTexture instead of drawing and uploading a new canvas each time.
 */
export class LabelTextureCache{
  constructor(make,{cap=48}={}){this.make=make;this.cap=cap;this.entries=new Map();}
  acquire(text,color,size){
    const key=`${text}\u0000${color}\u0000${size}`;
    let entry=this.entries.get(key);
    if(!entry){entry={texture:this.make(text,color,size),refs:0};this.entries.set(key,entry);}
    else{this.entries.delete(key);this.entries.set(key,entry);}
    entry.refs++;
    this.trim();
    return entry.texture;
  }
  release(texture){
    for(const entry of this.entries.values())if(entry.texture===texture){entry.refs=Math.max(0,entry.refs-1);break;}
    this.trim();
  }
  trim(){
    if(this.entries.size<=this.cap)return;
    for(const [key,entry] of this.entries){
      if(this.entries.size<=this.cap)break;
      if(entry.refs>0)continue;
      entry.texture.dispose();this.entries.delete(key);
    }
  }
  get size(){return this.entries.size;}
  dispose(){for(const entry of this.entries.values())entry.texture.dispose();this.entries.clear();}
}
