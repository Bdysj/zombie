import * as T from './three.js';
import {makeGlow} from './visuals.js';
import {CACTUS_MUZZLE,CACTUS_RELEASE_FRAME} from './cactus-skill.js';

const barrel=[138,138,137,137,136,134,132,130,129,128,127,127,136,147,150,160,158,156,153,148,144,141,140,138];

export function cactusMuzzle(sprite,release=false){
  if(!sprite.userData.staged)return new T.Vector3(.365,.775,0);
  const frame=release?CACTUS_RELEASE_FRAME:sprite.userData.cactusFrame;
  return new T.Vector3((barrel[frame]??138)/240-.5,1-CACTUS_MUZZLE.y,.018);
}

export function createCactusThorn(){
  const ringSize=8;
  const profiles=[
    [-1,.53,.0,0],[-.86,1,.035,-.025],[-.48,.89,.015,-.05],
    [.06,.63,-.065,-.10],[.61,.36,-.18,-.14],[1,.13,-.24,-.18],[1.24,.0,-.21,-.19],
  ];
  const palette=[0x626339,0x7d833e,0x9d9950,0xc8b269,0xdcc48a,0xf1dba4,0xf5deb0];
  const rings=profiles.map(([x,r,y,z],i)=>Array.from({length:ringSize},(_,j)=>{
    const theta=j/ringSize*Math.PI*2;
    const ridge=(j%2?1:.76)*r;
    const color=new T.Color(palette[i]).multiplyScalar(.69+Math.sin(theta+.5)*.21+(j%2?.16:.02));
    return {point:[x,y+Math.cos(theta)*ridge,z+Math.sin(theta)*ridge],color};
  }));
  const points=[],colors=[];
  const triangle=(a,b,c)=>{
    for(const {point,color} of [a,b,c]){points.push(...point);colors.push(color.r,color.g,color.b);}
  };
  const center={point:[-1,0,0],color:new T.Color(palette[0])};
  for(let j=0;j<ringSize;j++){
    const next=(j+1)%ringSize;
    triangle(center,rings[0][next],rings[0][j]);
    for(let i=0;i<rings.length-1;i++){
      const from=rings[i],to=rings[i+1];
      triangle(from[j],from[next],to[j]);
      if(i<rings.length-2)triangle(from[next],to[next],to[j]);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return geometry;
}

export function updateCactusCharge(world,entry,source,cast,time,reduced){
  if(!cast||!source?.visible||!entry.root.visible){
    if(entry.cactusCharge)entry.cactusCharge.visible=false;
    return;
  }
  if(!entry.cactusCharge){
    const root=new T.Group();
    const glow=makeGlow(world.glow,0xcfac54);
    const flecks=Array.from({length:6},()=>makeGlow(world.glow,0xd6c266,.11,.6));
    root.add(glow,...flecks);
    entry.root.add(root);entry.cactusCharge=root;
  }
  const root=entry.cactusCharge;
  const phase=T.MathUtils.clamp((time-cast.start)/(cast.releaseAt-cast.start),0,1);
  const [glow,...flecks]=root.children;
  source.updateMatrix();
  root.position.copy(cactusMuzzle(source).applyMatrix4(source.matrix));
  root.quaternion.copy(source.quaternion);
  root.visible=true;
  glow.material.opacity=.18+phase*.34;
  glow.scale.setScalar(.28+phase*.43);
  flecks.forEach((fleck,i)=>{
    const orbit=i/6*Math.PI*2+time*(reduced?0:3.9);
    const radius=.14+(1-phase)*(.23+i%3*.055);
    fleck.visible=!reduced;
    fleck.position.set(Math.cos(orbit)*radius,Math.sin(orbit)*radius*.65,.025);
    fleck.material.opacity=.18+phase*.55;
  });
}
