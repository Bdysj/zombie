// Automatic 3D afterimages for legacy 2D-atlas VFX planes.
//
// Many skill VFX modules (pogo/red/imp/frost/bungee/balloon/digger/yeti/pixel/merge/…) build
// afterimages, echoes and part-copies by copying an actor's atlas map onto a plane. Atlas maps
// are blank stubs now (characters are 3D-only) and those materials are suppressed
// (material.visible=false). This module gives every such plane a live 3D ghost of the matching
// character model: same place, size, facing, tint and opacity as the plane would have had, and
// the same pose as the live 3D model. The ghost is a child of the plane, so the VFX module's own
// show/hide/move/dispose logic drives it unchanged.
import * as T from './three.js';
import {createCharacter3D,listRegistered3DIds} from './models3d-index.js';
import {batchCharacter3D,isBatchSkin,isBatchSource,unbatchClone} from './perf-batch.js';
import {atlasMaterialTexture} from './atlas-sources.js';

const box=new T.Box3(),v1=new T.Vector3(),v2=new T.Vector3(),q1=new T.Quaternion(),s1=new T.Vector3();
const m1=new T.Matrix4(),m2=new T.Matrix4();
const scaleVec=new T.Vector3(),foot=new T.Vector3(),top=new T.Vector3(),up=new T.Vector3(0,1,0),ghostBlue=new T.Color(0xbfe8ff);

function nearWhite(c){return c&&c.r>.85&&c.g>.85&&c.b>.85;}

function sourceAlpha(material){
  let a=material.opacity??1;
  const u=material.uniforms;
  if(u){
    for(const k of ['alpha','opacity','power','fade','strength']){
      const val=u[k]?.value;
      if(typeof val==='number'){a*=val;break;}
    }
  }
  return a;
}

function sourceColor(material){
  if(material.color?.isColor)return material.color;
  const u=material.uniforms;
  for(const k of ['tint','color','glow']){const val=u?.[k]?.value;if(val?.isColor)return val;}
  return null;
}

function pairNodes(src,dst,out){
  out.push([src,dst]);
  const n=Math.min(src.children.length,dst.children.length);
  for(let i=0;i<n;i++)pairNodes(src.children[i],dst.children[i],out);
  return out;
}

export class AtlasGhosts{
  constructor(actors){
    this.actors=actors;
    this.textureKeys=new WeakMap();
    this.ids=null;
    this.created=0;
    this.perSource=new Map();
    this.maxPerSource=14;
  }
  beginFrame(){this.perSource.clear();}
  // texture -> live actor entry (preferred) or a registered character id
  resolve(texture){
    for(const e of this.actors.entries?.values()??[]){
      if(e.model3d&&(e.sprite?.material.map===texture||e.ghost?.material.map===texture))return {entry:e,id:e.model3d.id};
    }
    let key=this.textureKeys.get(texture);
    if(key===undefined){
      key=null;
      for(const [k,t] of Object.entries(this.actors.textures??{}))if(t===texture){key=k;break;}
      this.textureKeys.set(texture,key);
    }
    if(!key)return null;
    this.ids??=listRegistered3DIds().sort((a,b)=>b.length-a.length);
    const id=this.ids.find(i=>key.startsWith(i)||key.includes(i));
    return id?{entry:null,id}:null;
  }
  build(mesh,material){
    const texture=atlasMaterialTexture(material);
    const hit=texture&&this.resolve(texture);
    if(!hit)return null;
    const ghostMat=new T.MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false,fog:false,
      blending:material.blending===T.AdditiveBlending?T.AdditiveBlending:T.NormalBlending});
    let root,pairs=null,model=null;
    if(hit.entry){
      root=hit.entry.model3d.root.clone(true);
      // clones share the live model's skeleton: hide its batched skins, draw the cloned parts instead
      unbatchClone(root);
      pairs=pairNodes(hit.entry.model3d.root,root,[]);
    }else{
      model=createCharacter3D(hit.id,{kind:hit.id,type:hit.id,star:3});
      root=model.root;
    }
    root.traverse(node=>{
      if(!node.isMesh)return;
      if(model&&isBatchSource(node))return; // drawn by the model's skins
      if(model)for(const m of [].concat(node.material))if(m&&!m.userData?.shared3D)m.dispose();
      node.material=ghostMat;
      node.userData.borrowedGeometry=Boolean(!model||node.geometry.userData.shared3D);
      node.castShadow=node.receiveShadow=false;
    });
    if(pairs)batchCharacter3D({root,id:'ghost:'+hit.id},{transparent:true});
    const holder=new T.Group();holder.name='atlas-ghost3d';holder.matrixAutoUpdate=false;holder.add(root);
    holder.userData.atlasGhost=true;
    root.matrixAutoUpdate=true;
    mesh.add(holder);
    this.created++;
    return {holder,root,pairs,model,entry:hit.entry,id:hit.id,material:ghostMat,height:hit.entry?.model3d.height??model?.height??1};
  }
  sync(mesh,material,time=0){
    if(mesh.userData.atlasProxy||mesh.userData.atlasGhost)return;
    const alpha=sourceAlpha(material);
    const color=sourceColor(material);
    let g=mesh.userData.ghost3d;
    if(material.colorWrite===false||alpha<=.01){
      if(g)g.holder.visible=false;
      return;
    }
    if(g===undefined){g=mesh.userData.ghost3d=this.build(mesh,material);}
    if(!g)return;
    // Body stand-ins (full-opacity white copies placed over a live unit) are not afterimages:
    // the unit's own 3D model already shows the body.
    const bodyStandIn=alpha>=.9&&nearWhite(color)&&g.entry;
    let show=material.colorWrite!==false&&alpha>.01&&!bodyStandIn;
    if(show){const key=g.entry??g.id,n=(this.perSource.get(key)??0)+1;this.perSource.set(key,n);if(n>this.maxPerSource)show=false;}
    g.holder.visible=show;
    if(!show)return;
    g.material.color.copy(color??ghostBlue);
    g.material.opacity=Math.min(1,alpha*(g.entry?.9:1));
    // pose
    if(g.pairs){
      for(const [s,d] of g.pairs){d.position.copy(s.position);d.quaternion.copy(s.quaternion);d.scale.copy(s.scale);d.visible=s.visible;}
    }else g.model?.update?.({time,visualTime:time,dt:0,action:'walk',frame:(time*1.4)%1,star:3,hpRatio:1,shieldRatio:1,entity:{kind:g.id,type:g.id},moving:true});
    // place: bottom-centre of the plane in world space, sized to the plane's world height
    mesh.updateWorldMatrix(true,false);
    const geo=mesh.geometry;
    if(!geo.boundingBox)geo.computeBoundingBox();
    box.copy(geo.boundingBox);
    const cx=(box.min.x+box.max.x)/2;
    v1.set(cx,box.min.y,0).applyMatrix4(mesh.matrixWorld);
    v2.set(cx,box.max.y,0).applyMatrix4(mesh.matrixWorld);
    const planeH=v1.distanceTo(v2);
    let scale;
    if(g.entry&&g.entry.sprite){
      const s=g.entry.sprite;s.updateWorldMatrix(true,false);
      const sg=s.geometry;if(!sg.boundingBox)sg.computeBoundingBox();
      foot.set(0,sg.boundingBox.min.y,0).applyMatrix4(s.matrixWorld);
      top.set(0,sg.boundingBox.max.y,0).applyMatrix4(s.matrixWorld);
      const spriteH=Math.max(1e-3,foot.distanceTo(top));
      g.entry.modelWrap.updateWorldMatrix(true,false);
      g.entry.modelWrap.matrixWorld.decompose(s1.set(0,0,0),q1,v2);
      const ratio=planeH/spriteH;
      scaleVec.copy(v2).multiplyScalar(ratio);scale=Math.abs(scaleVec.y);
      // keep the plane's offset from the live sprite's feet
      v1.add(s1.sub(foot).multiplyScalar(ratio));
    }else{
      scale=planeH*.82/Math.max(.2,g.height);
      // face along the plane's horizontal facing (mirrored planes flip)
      const sx=mesh.matrixWorld.elements[0];
      q1.setFromAxisAngle(up,sx<0?-Math.PI/2:Math.PI/2);scaleVec.setScalar(scale);
    }
    if(!Number.isFinite(scale)||scale<=0){g.holder.visible=false;return;}
    m1.compose(v1,q1,scaleVec);
    m2.copy(mesh.matrixWorld).invert();
    g.holder.matrix.multiplyMatrices(m2,m1);
    g.holder.matrixWorldNeedsUpdate=true;
  }
  remove(mesh){
    const g=mesh.userData.ghost3d;
    if(!g)return;
    delete mesh.userData.ghost3d;
    g.root.traverse(node=>{
      if(isBatchSkin(node)&&!node.geometry.userData.shared3D)node.geometry.dispose();
      else if(g.model&&node.isMesh&&!node.userData.borrowedGeometry&&!node.geometry.userData.shared3D)node.geometry.dispose();
    });
    g.root.removeFromParent();
    g.holder.removeFromParent();
    g.material.dispose();
  }
}
