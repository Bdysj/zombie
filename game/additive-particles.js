import * as T from './three.js';

export class AdditiveParticles {
  count=0;
  cloud=null;

  constructor(scene,geometry,{side=T.FrontSide,toneMapped=true,particleOpacity=false,blending=T.AdditiveBlending,renderOrder=0}={}){
    this.scene=scene;
    this.geometry=particleOpacity?geometry.clone():geometry;
    this.particleOpacity=particleOpacity;
    this.renderOrder=renderOrder;
    this.material=new T.MeshBasicMaterial({
      blending,transparent:true,depthWrite:false,side,toneMapped,forceSinglePass:true
    });
    if(particleOpacity)this.material.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader
        .replace('#include <common>','#include <common>\nattribute float particleOpacity; varying float vParticleOpacity;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvParticleOpacity = particleOpacity;');
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <common>','#include <common>\nvarying float vParticleOpacity;')
        .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a *= vParticleOpacity;');
    };
  }

  begin(capacity){
    this.count=0;
    if(capacity<=(this.cloud?.instanceMatrix.count??0))return;
    this.removeCloud();
    const size=Math.max(32,2**Math.ceil(Math.log2(capacity)));
    const cloud=this.cloud=new T.InstancedMesh(this.geometry,this.material,size);
    cloud.count=0;
    cloud.frustumCulled=false;cloud.renderOrder=this.renderOrder;
    cloud.instanceMatrix.setUsage(T.DynamicDrawUsage);
    cloud.instanceColor=new T.InstancedBufferAttribute(new Float32Array(size*3),3).setUsage(T.DynamicDrawUsage);
    if(this.particleOpacity)
      this.geometry.setAttribute('particleOpacity',new T.InstancedBufferAttribute(new Float32Array(size),1).setUsage(T.DynamicDrawUsage));
    this.scene.add(cloud);
  }

  add(matrix,color,opacity=1){
    const index=this.count++;
    this.cloud.setMatrixAt(index,matrix);
    this.cloud.setColorAt(index,color);
    if(this.particleOpacity)this.geometry.attributes.particleOpacity.setX(index,opacity);
  }

  commit(){
    if(!this.cloud)return;
    this.cloud.count=this.count;
    if(!this.count)return;
    const attributes=[this.cloud.instanceMatrix,this.cloud.instanceColor];
    if(this.particleOpacity)attributes.push(this.geometry.attributes.particleOpacity);
    for(const attribute of attributes){
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0,this.count*attribute.itemSize);
      attribute.needsUpdate=true;
    }
  }

  removeCloud(){
    if(!this.cloud)return;
    this.cloud.removeFromParent();
    this.cloud.dispose();
    if(this.particleOpacity)this.geometry.dispose();
    this.cloud=null;
  }

  clear(){
    this.count=0;
    if(this.cloud)this.cloud.count=0;
  }

  dispose(){
    this.removeCloud();
    this.material.dispose();
  }
}
