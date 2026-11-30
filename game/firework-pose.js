import * as T from './three.js';
const PIVOT=new T.Vector3(-.08,.48,0),CUT=.26;
function mask(mesh,head){const uniform={value:head?1:0};mesh.material.onBeforeCompile=shader=>{shader.uniforms.shapeMask=uniform;shader.vertexShader='varying float shapeY;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>\nshapeY=position.y+${head?'.48':'0.'};`);shader.fragmentShader='varying float shapeY;uniform float shapeMask;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>\nif(shapeMask>.5&&shapeY${head?'<':'>'}${CUT})discard;`);};mesh.material.customProgramCacheKey=()=>head?'bloom-head-mask':'bloom-stem-mask';mesh.material.needsUpdate=true;return uniform;}
export class FireworkPose{
 constructor(actors){this.actors=actors;}
 apply(entry,entity,shot,time,dt){const source=entry.ghost||entry.sprite,clip=entry.ghost?entry.ghostKind:entity.kind;for(const mesh of [entry.sprite,entry.ghost])if(mesh?.firework&&(mesh!==source||clip!=='bloom')){mesh.firework.lower.value=0;mesh.firework.tilt=0;mesh.firework.head.visible=false;}if(clip!=='bloom')return;
  if(!source.firework){const head=this.actors.plane('bloom',entry.ghost?.83:entry.height);head.geometry.translate(-PIVOT.x,-PIVOT.y,0);mask(head,true);head.visible=false;entry.root.add(head);source.firework={head,lower:mask(source,false),tilt:0};}
  const p=source.firework;
  const aim=shot?.mouthUntil===undefined?Math.min(1,(shot?.t??0)/.2):T.MathUtils.smoothstep(time,shot.mouthFrom,shot.mouthUntil);
  p.tilt=shot?aim:Math.max(0,p.tilt-dt/.25);p.lower.value=p.tilt>0?1:0;p.head.visible=p.tilt>0;if(!p.head.visible)return;
  this.actors.frame(source,'bloom',0);this.actors.frame(p.head,'bloom',0);p.head.scale.copy(source.scale);p.head.quaternion.copy(source.quaternion);p.head.rotateZ(p.tilt*Math.PI/2*(entity.direction??1));entry.root.updateWorldMatrix(true,true);const pivot=source.localToWorld(PIVOT.clone());entry.root.worldToLocal(pivot);p.head.position.copy(pivot);p.head.material.opacity=source.material.opacity;p.head.material.color.copy(source.material.color);p.head.renderOrder=source.renderOrder+1;
 }
 socket(sprite){const p=sprite.firework;if(!p?.head.visible)return null;p.head.updateWorldMatrix(true,false);return p.head.localToWorld(new T.Vector3(.45-PIVOT.x,.57-PIVOT.y,0));}
}
