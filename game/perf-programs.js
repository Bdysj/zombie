// Keeps compiled WebGL shader programs alive across material churn.
//
// three.js destroys a program (and, for ShaderMaterial, forgets its shader-stage ids) as soon as the last
// material using it is disposed. Many VFX create a material per hit/projectile and dispose it moments
// later, so the very same GLSL was re-linked again and again — synchronous link stalls of tens of ms
// (getProgramInfoLog was 20–60% of CPU in tools/bench-perf.mjs).
//
// retainShaderPrograms() makes Material#dispose skip the renderer's internal 'dispose' listener
// (named onMaterialDispose inside three.module.js). Materials own no GPU buffers themselves; the
// renderer keeps per-material state in WeakMaps, so it is garbage-collected with the material, while
// programs + shader stages stay cached (bounded by the number of distinct shader variants).
// Other 'dispose' listeners still fire.
const RENDERER_LISTENER='onMaterialDispose';
let installed=false;

export function retainShaderPrograms(T){
 if(installed||!T?.Material)return false;
 installed=true;
 const proto=T.Material.prototype;
 proto.dispose=function retainedDispose(){
  const listeners=this._listeners?.dispose;
  if(!listeners?.length)return;
  const event={type:'dispose',target:this};
  for(const listener of listeners.slice())if(listener.name!==RENDERER_LISTENER)listener.call(this,event);
 };
 return true;
}

// Full-screen effects render the board into a linear target. Prepare that variant
// as soon as combat has visible models, before a skill first opens a post-process.
export function prepareOffscreenPrograms(renderer,scene,camera,target){
 const objects=[];
 scene.traverseVisible(node=>{
  if(node.layers.test(camera.layers)&&node.material?.visible&&
    (node.isMesh||node.isPoints||node.isLine||node.isSprite))objects.push(node);
 });
 const visit=callback=>objects.forEach(callback);
 const previous=renderer.getRenderTarget();
 renderer.setRenderTarget(target);
 try{renderer.compile({traverse:visit,traverseVisible:visit},camera,scene);}
 finally{renderer.setRenderTarget(previous);}
}
