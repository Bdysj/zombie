import * as T from './three.js';

const BLOOM_LAYER=1;

export class SkillBloom{
  constructor(){
    // sRGB target: objects drawn into it use the same output colour space as the screen pass, so their
    // materials keep one shader program instead of flipping variants every frame. Sampling decodes back
    // to the same linear values the composite shader used before.
    this.target=new T.WebGLRenderTarget(1,1,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true,colorSpace:T.SRGBColorSpace});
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

  mark(node){node.layers.enable(BLOOM_LAYER);}

  setStyle({strength,resolution}){
    this.quad.material.uniforms.strength.value=strength;
    this.resolution=resolution;
  }

  render(renderer,scene,camera){
    renderer.getDrawingBufferSize(this.size);
    const width=Math.max(1,Math.floor(this.size.x*this.resolution)),height=Math.max(1,Math.floor(this.size.y*this.resolution));
    if(width!==this.target.width||height!==this.target.height)this.target.setSize(width,height);
    this.quad.material.uniforms.pixel.value.set(1/width,1/height);
    const mask=camera.layers.mask,background=scene.background,alpha=renderer.getClearAlpha(),autoClear=renderer.autoClear;
    renderer.getClearColor(this.clearColor);
    try{
      scene.background=null;
      camera.layers.set(BLOOM_LAYER);
      renderer.setClearColor(0,0);
      renderer.setRenderTarget(this.target);
      renderer.clear();
      // Render the bloom layer through a distinct scene identity: three.js keys light state per scene,
      // and this layer-filtered pass sees no lights. Sharing the main scene's state flipped its light
      // hash twice per frame, forcing every lit material to re-derive its shader program each frame.
      if(this.sceneView?.target!==scene)this.sceneView={target:scene,proxy:new Proxy(scene,{})};
      renderer.render(this.sceneView.proxy,camera);
      renderer.setRenderTarget(null);
      renderer.autoClear=false;
      renderer.render(this.scene,this.camera);
    }finally{
      renderer.setRenderTarget(null);
      renderer.autoClear=autoClear;
      renderer.setClearColor(this.clearColor,alpha);
      camera.layers.mask=mask;
      scene.background=background;
    }
  }

  dispose(){this.target.dispose();this.quad.material.dispose();this.quad.geometry.dispose();}
}
