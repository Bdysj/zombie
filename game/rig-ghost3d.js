// Translucent "spirit" copies of registered 3D character models, used by skill VFX
// (phantoms, souls, echoes) instead of 2D atlas sprites.
import * as T from './three.js';
import {createCharacter3D} from './models3d-index.js';
import {isBatchSource} from './perf-batch.js';

/**
 * Build a ghost copy of a 3D character. All meshes share one additive material (returned as
 * `material`, also exposed as `root.material` so stage helpers can dispose it). Shared model
 * geometry is flagged `borrowedGeometry` so releaseStage() never disposes it.
 */
export function ghostCharacter3D(id,{color=0xffffff,opacity=.7,blending=T.AdditiveBlending,entity={}}={}){
  const model=createCharacter3D(id,{kind:id,type:id,star:entity.star??3,...entity});
  const material=new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,toneMapped:false,blending});
  model.root.traverse(node=>{
    if(!node.isMesh)return;
    if(isBatchSource(node)){node.userData.borrowedGeometry=true;return;} // batched parts are drawn by the model's skins
    for(const old of Array.isArray(node.material)?node.material:[node.material])
      if(old&&!old.userData?.shared3D)old.dispose();
    node.material=material;
    // Shared roster geometry must survive releaseStage(); per-instance geometry is disposed with the ghost.
    node.userData.borrowedGeometry=Boolean(node.geometry?.userData?.shared3D);
    node.castShadow=node.receiveShadow=false;
  });
  const root=new T.Group();
  root.add(model.root);
  root.material=material;
  return {root,model,material,
    pose(ctx){model.update?.({dt:0,star:3,hpRatio:1,shieldRatio:1,entity:{kind:id,type:id,star:3},...ctx});}};
}
