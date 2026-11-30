import {MathUtils} from './three.js';

export function copyBand(source,part,bottom,top){
  const uv=source.geometry.attributes.uv;
  const band=part.geometry.attributes.uv;
  const lower=uv.getY(2),upper=uv.getY(0);
  for(let i=0;i<4;i++)band.setXY(i,uv.getX(i),MathUtils.lerp(lower,upper,i<2?top:bottom));
  band.needsUpdate=true;
  part.scale.copy(source.scale);
  part.quaternion.copy(source.quaternion);
  part.position.copy(source.position);
  part.material.color.copy(source.material.color);
  part.material.opacity=source.material.opacity;
  part.visible=true;
}
