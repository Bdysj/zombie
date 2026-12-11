import {Texture, SRGBColorSpace, LinearFilter, NearestFilter} from './three.js';

const pendingImages=new Map(),decodedImages=new Map(),queue=[];
const CONCURRENT_DECODES=4;
let decoding=0;

/** True for textures created from 2D character atlases (used by the "no visible 2D sprite" audit). */
export function isAtlasTexture(texture){return Boolean(texture?.userData?.atlas2D);}

let blankAtlas=null;
/**
 * 3D-only loader: characters are rendered exclusively by 3D models, so the 2D atlas PNGs are
 * never downloaded/decoded. Atlas *metadata* (frame timings/UV layout) is still used to drive
 * animation timing and invisible transform proxies; every atlas texture resolves to one shared
 * 1×1 fully transparent image, so any proxy/clone that still samples it draws nothing.
 */
export function loadBlankAtlasImage(){
  if(!blankAtlas){
    if(typeof document!=='undefined'){
      blankAtlas=document.createElement('canvas');
      blankAtlas.width=blankAtlas.height=1;
    }else blankAtlas={width:1,height:1,data:new Uint8Array(4)};
  }
  return Promise.resolve(blankAtlas);
}

function startDecodes(){
  while(decoding<CONCURRENT_DECODES&&queue.length){
    const {url,resolve,reject}=queue.shift();
    decoding++;
    const image=new Image();
    image.src=url;
    image.decode().then(()=>{
      decodedImages.set(url,new WeakRef(image));
      resolve(image);
    },reject).finally(()=>{
      decoding--;
      pendingImages.delete(url);
      startDecodes();
    });
  }
}

export function loadAtlasImage(path){
  const url=new URL(path,document.baseURI).href;
  const decoded=decodedImages.get(url)?.deref();
  if(decoded)return Promise.resolve(decoded);
  const pending=pendingImages.get(url);
  if(pending)return pending;
  const task=new Promise((resolve,reject)=>queue.push({url,resolve,reject}));
  pendingImages.set(url,task);
  startDecodes();
  return task;
}

export class AtlasCache {
  entries=new Map();
  owners=new Map();
  bytes=0;

  constructor(loadImage=loadAtlasImage){this.loadImage=loadImage;}

  acquire(owner,path,pixelArt=false){
    const key=path+'|'+(pixelArt?'nearest':'linear');
    let entry=this.entries.get(key);
    if(!entry){
      entry={key,owners:new Set(),bytes:0};
      this.entries.set(key,entry);
      entry.ready=this.loadImage(path).then(image=>{
        if(!entry.owners.size)return null;
        const texture=new Texture(image);
        texture.colorSpace=SRGBColorSpace;
        texture.generateMipmaps=false;
        texture.minFilter=texture.magFilter=pixelArt?NearestFilter:LinearFilter;
        texture.needsUpdate=true;
        texture.userData.atlas2D=true;
        entry.texture=texture;
        entry.bytes=image.width*image.height*4;
        this.bytes+=entry.bytes;
        return texture;
      },error=>{
        if(this.entries.get(key)===entry)this.entries.delete(key);
        throw error;
      });
    }
    entry.owners.add(owner);
    if(!this.owners.has(owner))this.owners.set(owner,new Set());
    this.owners.get(owner).add(entry);
    return entry.ready;
  }

  texturesFor(owner){
    return [...(this.owners.get(owner)??[])].map(entry=>entry.texture).filter(Boolean);
  }

  release(owner){
    for(const entry of this.owners.get(owner)??[]){
      entry.owners.delete(owner);
      if(entry.owners.size)continue;
      if(this.entries.get(entry.key)===entry)this.entries.delete(entry.key);
      entry.texture?.dispose();
      this.bytes-=entry.bytes;
    }
    this.owners.delete(owner);
  }

  dispose(){for(const owner of this.owners.keys())this.release(owner);}
}
