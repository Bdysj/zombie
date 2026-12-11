import * as T from './three.js';

const BLOOM_LAYER=1;
const emptyChildren=[];

export class SkillBloom{
  constructor(){
    this.target=new T.WebGLRenderTarget(1,1,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true,colorSpace:T.SRGBColorSpace});
    this.lightScene=new T.Scene();
    this.lightScene.matrixWorldAutoUpdate=false;
    this.marked=new Set();
    this.sources=new WeakSet();
    this.views=new WeakMap();
    this.materials=new WeakMap();
    this.scene=new T.Scene();
    this.camera=new T.Camera();
    this.clearColor=new T.Color();
    this.size=new T.Vector2();
    this.resolution=.33;
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{lightMap:{value:this.target.texture},pixel:{value:new T.Vector2()},strength:{value:.78}},
      transparent:true,blending:T.AdditiveBlending,depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:`varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:`varying vec2 tex;uniform sampler2D lightMap;uniform vec2 pixel;uniform float strength;
        vec3 tap(vec2 offset){return texture2D(lightMap,tex+pixel*offset).rgb;}
        void main(){
          vec3 v=tap(vec2(0.))*.16;
          v+=(tap(vec2(1.7,0.))+tap(vec2(-1.7,0.))+tap(vec2(0.,1.7))+tap(vec2(0.,-1.7)))*.09;
          v+=(tap(vec2(2.6,2.6))+tap(vec2(-2.6,2.6))+tap(vec2(2.6,-2.6))+tap(vec2(-2.6,-2.6)))*.075;
          v+=(tap(vec2(4.1,0.))+tap(vec2(-4.1,0.))+tap(vec2(0.,4.1))+tap(vec2(0.,-4.1)))*.045;
          gl_FragColor=vec4(v*strength,1.);
        }`
    }));
    this.quad.frustumCulled=false;
    this.scene.add(this.quad);
  }

  mark(node){
    node.layers.enable(BLOOM_LAYER);
    if(!this.sources.has(node)){
      this.sources.add(node);
      this.marked.add(new WeakRef(node));
    }
  }

  materialView(material){
    if(!material)return material;
    let view=this.materials.get(material);
    if(!view){
      // Three selects working-space shaders for offscreen targets, even if their texture is sRGB.
      // A second material identity preserves both compiled variants without duplicating uniforms.
      view=Array.isArray(material)?material.map(item=>this.materialView(item)):new Proxy(material,{});
      this.materials.set(material,view);
    }
    return view;
  }

  collect(scene){
    const views=this.lightScene.children;
    views.length=0;
    for(const ref of this.marked){
      const node=ref.deref();
      if(!node){this.marked.delete(ref);continue;}
      if(!node.visible||!node.layers.isEnabled(BLOOM_LAYER))continue;
      let parent=node.parent;
      while(parent&&parent!==scene&&parent.visible)parent=parent.parent;
      if(parent!==scene)continue;
      let view=this.views.get(node);
      if(!view){
        view=new Proxy(node,{get:(source,key)=>key==='children'?emptyChildren:
          key==='material'?this.materialView(source.material):Reflect.get(source,key)});
        this.views.set(node,view);
      }
      views.push(view);
    }
    this.lightScene.fog=scene.fog;
    return views.length;
  }

  setStyle({strength,resolution}){
    this.quad.material.uniforms.strength.value=strength;
    this.resolution=resolution;
  }

  render(renderer,scene,camera){
    if(!this.collect(scene))return;
    renderer.getDrawingBufferSize(this.size);
    const width=Math.max(1,Math.floor(this.size.x*this.resolution)),height=Math.max(1,Math.floor(this.size.y*this.resolution));
    if(width!==this.target.width||height!==this.target.height)this.target.setSize(width,height);
    this.quad.material.uniforms.pixel.value.set(1/width,1/height);
    const mask=camera.layers.mask,alpha=renderer.getClearAlpha(),autoClear=renderer.autoClear,target=renderer.getRenderTarget();
    renderer.getClearColor(this.clearColor);
    try{
      camera.layers.set(BLOOM_LAYER);
      renderer.setClearColor(0,0);
      renderer.setRenderTarget(this.target);
      renderer.clear();
      // The main pass has already updated the world matrices. Submit only the emitter views.
      renderer.render(this.lightScene,camera);
      renderer.setRenderTarget(target);
      renderer.autoClear=false;
      renderer.render(this.scene,this.camera);
    }finally{
      renderer.setRenderTarget(target);
      renderer.autoClear=autoClear;
      renderer.setClearColor(this.clearColor,alpha);
      camera.layers.mask=mask;
      this.lightScene.children.length=0;
    }
  }

  dispose(){this.marked.clear();this.lightScene.children.length=0;this.target.dispose();this.quad.material.dispose();this.quad.geometry.dispose();}
}
