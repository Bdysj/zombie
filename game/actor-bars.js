import * as T from './three.js';
import {AdditiveParticles} from './additive-particles.js';

// The five overlays have distinct render orders. Keep each layer in camera depth
// order so translucent bar backgrounds still compose correctly where they overlap.
export class ActorBars {
  constructor(scene,entries){
    this.scene=scene;
    this.entries=entries;
    this.layers=[];
    this.matrix=new T.Matrix4();
    this.previous=scene.onBeforeRender;
    this.hook=(renderer,root,camera)=>{
      this.previous.call(scene,renderer,root,camera);
      this.flush(camera);
    };
    scene.onBeforeRender=this.hook;
  }

  track(bars){
    for(const part of bars.children){
      const index=part.renderOrder-20;
      if(!this.layers[index]){
        const batch=new AdditiveParticles(this.scene,part.geometry,{
          blending:T.NormalBlending,toneMapped:false,particleOpacity:true,renderOrder:part.renderOrder
        });
        batch.material.depthTest=false;
        this.layers[index]={batch,items:[]};
      }
      part.layers.disable(0);
    }
  }

  flush(camera){
    const view=camera.matrixWorldInverse.elements;
    for(const {items} of this.layers)items.length=0;
    for(const {root,bars} of this.entries.values()){
      if(!root.visible||!bars.visible)continue;
      for(const part of bars.children){
        if(!part.visible||!part.material.visible||part.material.opacity<=0||part.scale.x===0)continue;
        const m=part.matrixWorld.elements;
        part.userData.barDepth=view[2]*m[12]+view[6]*m[13]+view[10]*m[14];
        this.layers[part.renderOrder-20].items.push(part);
      }
    }
    for(const {batch,items} of this.layers){
      items.sort((a,b)=>a.userData.barDepth-b.userData.barDepth||a.id-b.id);
      batch.begin(items.length);
      for(const part of items){
        this.matrix.copy(part.matrixWorld);
        // The planes are symmetric and untextured. Remove the mirrored winding for instancing.
        if(part.parent.scale.x<0){
          const m=this.matrix.elements;
          m[0]=-m[0];m[1]=-m[1];m[2]=-m[2];
        }
        batch.add(this.matrix,part.material.color,part.material.opacity);
      }
      batch.commit();
    }
  }

  dispose(){
    if(this.scene.onBeforeRender===this.hook)this.scene.onBeforeRender=this.previous;
    for(const {batch} of this.layers)batch.dispose();
  }
}
