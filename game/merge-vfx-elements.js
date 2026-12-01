import * as T from './three.js';
import {mergeLight} from './merge-vfx-materials.js';

const TAU=2*Math.PI;

const ELEMENTS={
  fire:{colors:[0xff6a25,0xffcb65,0xffeab5],particle:'drop'},
  ice:{colors:[0x70bfff,0xbcfaff,0xe9eeff],particle:'flake'},
  lightning:{colors:[0x769fff,0xe1d6ff,0xf7e77d],particle:'spark'},
  poison:{colors:[0x9e5cf6,0xb8e85d,0x6ce99d],particle:'bubble'},
  water:{colors:[0x52cbf2,0xa5fafb,0x9ad0ff],particle:'bubble'},
  metal:{colors:[0xc4d4e2,0xfde3a4,0x86a8b9],particle:'crystal'},
  stone:{colors:[0xb48cf4,0xe8b689,0x6a535f],particle:'rock'},
  assassin:{colors:[0xff4d76,0xe076d9,0xfa9364],particle:'leaf'},
  life:{colors:[0x71df73,0xe3fb89,0x84e9af],particle:'leaf'},
  normal:{colors:[0xffd273,0xfff0b2,0xcbdcff],particle:'spark'},
};

const AFFINITIES=[
  ['ice',/frost|freeze|snow|winter|zomboni|bobsled|iceberg/],
  ['fire',/fire|flame|jalapeno|torchwood|cob-cannon|doom|red-sun|male-cartoon/],
  ['lightning',/thunder|lightning|electric|starfruit|sea-shroom|dr-zomboss/],
  ['poison',/bloom|poison|gloom|puff-shroom|fume-shroom|scaredy-shroom|mire/],
  ['metal',/shield|bucket|magnet|gatling|ladder|steel/],
  ['water',/ducky|dolphin|snorkel|kelp|lily-pad|water|aquatic/],
  ['stone',/nut|shell|spike|potato|stone|rock/],
  ['assassin',/woodland|umber|assassin|ninja|digger|imp|pole-vault/],
  ['life',/pea|sunflower|vine|melon|chomper|marigold|garlic|cactus|squash/],
];

export function mergeElement(kind, affinity){
  if(Object.hasOwn(ELEMENTS,affinity))return affinity;
  return AFFINITIES.find(([,pattern])=>pattern.test(kind??''))?.[0]??'normal';
}

export function elementPalette(element){return ELEMENTS[element]??ELEMENTS.normal;}

function helix(radius, top, turns, phase=0, flare=.39){
  return Array.from({length:28},(_,i)=>{
    const t=i/27, angle=t*TAU*turns+phase, r=radius*(1-t*flare);
    return new T.Vector3(Math.cos(angle)*r,.08+t*top,Math.sin(angle)*r);
  });
}

function tube(group, points, color, width=.023){
  const curve=new T.CatmullRomCurve3(points);
  const object=new T.Mesh(new T.TubeGeometry(curve,32,width,5),mergeLight(color));
  group.add(object);
  return object;
}

function facet(group, geometry, color, position, scale){
  const object=new T.Mesh(geometry,mergeLight(color));
  object.position.set(...position);
  object.scale.set(...scale);
  group.add(object);
  return object;
}

function flake(group,color){
  const points=[];
  for(let i=0;i<6;i++){
    const angle=i*TAU/6, c=Math.cos(angle),s=Math.sin(angle);
    const at=(length,side=0)=>new T.Vector3(c*length-s*side,s*length+c*side,0);
    points.push(at(0),at(.55),at(.32),at(.48,.14),at(.32),at(.48,-.14));
  }
  const f=new T.LineSegments(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({
    color,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false
  }));
  group.add(f);
  return f;
}

function gearGeometry(){
  const path=new T.Shape();
  for(let i=0;i<48;i++){
    const angle=i*TAU/48,r=i%4===1||i%4===2?.91:.76;
    const x=Math.cos(angle)*r,y=Math.sin(angle)*r;
    if(i===0)path.moveTo(x,y);
    else path.lineTo(x,y);
  }
  path.closePath();
  const hole=new T.Path();
  hole.absarc(0,0,.63,0,TAU,true);
  path.holes.push(hole);
  return new T.ExtrudeGeometry(path,{depth:.055,bevelEnabled:false,curveSegments:24});
}

const SCULPTURES={
  fire(group,colors){
    for(const side of [-1,1])for(let i=0;i<4;i++){
      const points=Array.from({length:18},(_,j)=>{
        const t=j/17;
        return new T.Vector3(side*t*(.93+i*.12),.85+t*(.78-i*.12)+Math.sin(t*Math.PI)*(.27-i*.04),-.35+t*.28);
      });
      tube(group,points,colors[i%3],.038-i*.005);
    }
    facet(group,new T.OctahedronGeometry(.24),colors[1],[0,1.1,-.32],[.52,1.8,.48]);
  },
  ice(group,colors){
    const ice=new T.OctahedronGeometry(1);
    for(let i=0;i<7;i++){
      const angle=i*TAU/7;
      const shard=facet(group,ice,colors[i%3],[Math.cos(angle)*.95,.29+(i%3)*.11,Math.sin(angle)*.71],[.12,.46+(i%3)*.11,.13]);
      shard.rotation.z=Math.cos(angle)*.3;
    }
    flake(group,colors[1]).position.set(.58,1.28,.25);
    flake(group,colors[2]).position.set(-.58,.95,-.36);
    tube(group,helix(1.04,1.8,.8,1.5),colors[0],.049);
  },
  lightning(group,colors){
    const points=[];
    for(let i=0;i<5;i++){
      const angle=i*TAU/5,x=Math.cos(angle),z=Math.sin(angle);
      const stem=new T.Vector3(x*.75,.78,z*.75);
      points.push(new T.Vector3(0,1.85,0),new T.Vector3(x*.33,1.37,z*.32),
        new T.Vector3(x*.33,1.37,z*.32),new T.Vector3(x*.26,1.19,z*.29),
        new T.Vector3(x*.26,1.19,z*.29),stem,stem,new T.Vector3(x*1.25,.12,z*.97),
        stem,new T.Vector3(x*.9,.46,z*.38));
    }
    group.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({
      color:colors[1],transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false
    })));
    facet(group,new T.SphereGeometry(.24,12,7),colors[0],[0,1.65,0],[1,1,1]);
    tube(group,helix(1.05,1.3,2.15,.0,.09),colors[0]);
  },
  poison(group,colors){
    const caps=new T.SphereGeometry(1,12,7,0,TAU,0,Math.PI*.54);
    for(let i=0;i<4;i++){
      const angle=i*TAU/4, x=Math.cos(angle)*.9,z=Math.sin(angle)*.67,h=.35+i*.12;
      tube(group,[new T.Vector3(x*1.18,.04,z*1.1),new T.Vector3(x,.27,z),new T.Vector3(x*.84,h,z)],colors[1],.037);
      facet(group,caps,colors[i%3],[x*.84,h,z],[.21,.13,.21]);
    }
    for(let i=0;i<2;i++)tube(group,helix(.81,1.5,1.19,i*Math.PI),colors[i],.05);
  },
  water(group,colors){
    for(let i=0;i<3;i++)tube(group,helix(.98-i*.06,1.8,1.25,i*TAU/3),colors[i],.039+i*.01);
    const bubble=new T.SphereGeometry(1,10,7);
    for(let i=0;i<5;i++)facet(group,bubble,colors[i%3],[Math.cos(i*2.3)*.78,.3+i*.30,Math.sin(i*2.3)*.76],[.10,.13,.10]);
  },
  metal(group,colors){
    const gear=facet(group,gearGeometry(),colors[0],[0,.28,0],[1.22,1.22,1.22]);
    gear.rotation.x=-Math.PI/2;
    const gear2=facet(group,gear.geometry,colors[1],[.72,1.16,-.25],[.39,.39,.39]);
    gear2.rotation.y=.5;
    for(const piece of [gear,gear2]){
      piece.material.blending=T.NormalBlending;
      piece.material.opacity=.53;
      piece.userData.noBloom=true;
    }
    tube(group,helix(1,1.63,1.17,0),colors[2],.042);
  },
  stone(group,colors){
    const rock=new T.DodecahedronGeometry(1,0);
    for(let i=0;i<7;i++){
      const angle=i*TAU/7,c=Math.cos(angle),s=Math.sin(angle);
      const shard=facet(group,rock,colors[i%3],[c*(.8+i%2*.2),.22+i%3*.14,s*.79],[.16,.26+i%3*.08,.14]);
      shard.rotation.set(i,angle,angle*.73);
      tube(group,[new T.Vector3(c*.4,.02,s*.4),new T.Vector3(c*.9+.13,.026,s*.83),
        new T.Vector3(c*1.28,.03,s*1.2)],colors[1],.013);
    }
  },
  assassin(group,colors){
    for(let i=0;i<3;i++){
      const points=Array.from({length:18},(_,j)=>{
        const t=j/17,angle=(t-.5)*Math.PI;
        return new T.Vector3(Math.sin(angle)*(1.17+i*.12),.24+t*1.7+i*.21,-.32+Math.cos(angle)*(.56-i*.17));
      });
      tube(group,points,colors[i],.033-i*.005);
    }
  },
  life(group,colors){
    for(let i=0;i<3;i++){
      const path=helix(1,1.35,1.1,i*TAU/3);
      tube(group,path,colors[i],.031);
      const leaf=new T.SphereGeometry(1,10,5);
      for(const at of [6,13,20]){
        const p=path[at];
        const part=facet(group,leaf,colors[(i+at)%3],[p.x,p.y,p.z],[.12,.043,.068]);
        part.rotation.z=at*.7;
      }
    }
  },
  normal(group,colors){
    for(let i=0;i<2;i++)tube(group,helix(.89+i*.26,1.15,1.4,i*1.9),colors[i],.019);
  },
};

export function elementSculpture(kind,bloom){
  const group=new T.Group();
  SCULPTURES[kind](group,elementPalette(kind).colors);
  group.traverse(object=>{
    if(object.material){
      object.userData.opacity=object.material.opacity;
      if(!object.userData.noBloom)bloom.mark(object);
    }
  });
  return group;
}
