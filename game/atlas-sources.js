import {isAtlasTexture} from './atlas-cache.js';

const owners=new WeakMap();
export function refreshAtlasSource(node){owners.get(node)?.refresh(node);}

export function atlasMaterialTexture(material){
  if(!material)return null;
  if(isAtlasTexture(material.map))return material.map;
  for(const name in material.uniforms){
    const value=material.uniforms[name]?.value;
    if(isAtlasTexture(value))return value;
  }
  return null;
}

// Only attachment and explicit texture changes inspect materials. Animation then visits
// the atlas copies, rather than traversing every character part and particle each frame.
export class AtlasSources {
  constructor(scene,ghosts){
    this.scene=scene;
    this.ghosts=ghosts;
    this.nodes=new Map();
    this.added=({child})=>this.attach(child);
    this.removed=({child})=>this.detach(child);
    this.attach(scene);
  }
  attach(node){
    if(node.userData.isCharacter3D||node.userData.atlasGhost)return;
    owners.set(node,this);
    node.addEventListener('childadded',this.added);
    node.addEventListener('childremoved',this.removed);
    this.refresh(node);
    for(const child of node.children)this.attach(child);
  }
  detach(node){
    if(owners.get(node)!==this)return;
    owners.delete(node);
    node.removeEventListener('childadded',this.added);
    node.removeEventListener('childremoved',this.removed);
    this.nodes.delete(node);
    for(const child of [...node.children])this.detach(child);
    this.ghosts.remove(node);
  }
  refresh(node){
    const materials=Array.isArray(node.material)?node.material:node.material?[node.material]:[];
    let texture=null;
    for(const material of materials){
      if(!material)continue;
      texture=atlasMaterialTexture(material);
      if(texture){
        if(!material.userData.atlasSuppressed)material.userData.atlasOriginalVisibility=material.visible;
        material.visible=false;
        material.userData.atlasSuppressed=true;
      }else if(material.userData.atlasSuppressed){
        material.visible=material.userData.atlasOriginalVisibility;
        delete material.userData.atlasSuppressed;
        delete material.userData.atlasOriginalVisibility;
      }
    }
    if(node.isMesh&&materials.length===1&&texture&&!node.userData.atlasProxy){
      const previous=this.nodes.get(node);
      if(previous?.texture===texture&&previous.material===materials[0])return;
      if(previous)this.ghosts.remove(node);
      this.nodes.set(node,{material:materials[0],texture});
    }else if(this.nodes.delete(node))this.ghosts.remove(node);
  }
  sync(time){
    this.ghosts.beginFrame();
    for(const [node,{material}] of this.nodes){
      let visible=true;
      for(let part=node;part&&part!==this.scene;part=part.parent)if(!part.visible){visible=false;break;}
      if(visible)this.ghosts.sync(node,material,time);
    }
  }
  dispose(){this.detach(this.scene);}
}
