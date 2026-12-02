import * as T from './three.js';
import {RULES,PLANTS,cellX,laneZ,seededRandom} from './config.js';
import {fieldMesh,luminous,releaseStage,StageBursts,captureStageFragments,updateStageFragments,TAU} from './stage-effects.js';
import {SPECIAL_SPECS,SPECIAL_VERDICT,specialRank,borrowedMelee} from './plant-special-specs.js';
import {beatGesture,finaleGesture,finaleContact,smooth,clamp01 as clamp} from './plant-special-choreography.js';

const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const center=cellX((RULES.cols-1)/2);
const point=(u,y=.10)=>v(u.x,y,laneZ(u.lane));
const moving=(c,age,s)=>c.star===5?Math.min(s.hold,age)+Math.max(0,age-s.resume):age;
const themes={
  water:{counts:[1,2,4,6,8],shape:'leaf',layout:'water',specks:'drops'},
  ember:{counts:[1,2,3,6,12],shape:'furnace',layout:'perimeter',specks:'ash'},
  steam:{counts:[1,2,3,6,8],shape:'valve',layout:'above',specks:'mist'},
  steel:{counts:[1,2,3,4,8],shape:'magnet',layout:'perimeter',specks:'shards'},
  canopy:{counts:[1,2,3,6,12],shape:'canopy',layout:'above',specks:'leaves'},
  mirror:{counts:[1,2,3,6,6],shape:'mirror',layout:'above',specks:'shards'},
  wind:{counts:[3,3,3,3,3],shape:'sail',layout:'water',specks:'leaves'},
  quake:{counts:[1,2,3,4,10],shape:'gourd',layout:'fall',specks:'stones'},
  fruit:{counts:[2,2,6,6,2],shape:'fruit',layout:'opposed',specks:'drops'},
  blaze:{counts:[1,2,3,6,2],shape:'wall',layout:'opposed',specks:'ash'},
  vine:{counts:[1,2,3,6,12],shape:'vine',layout:'perimeter',specks:'drops'},
  stone:{counts:[1,2,3,3,6],shape:'jaw',layout:'water',specks:'stones'},
  dream:{counts:[1,2,3,6,12],shape:'prism',layout:'above',specks:'mist'},
  frost:{counts:[1,2,3,4,3],shape:'bell',layout:'concentric',specks:'frost'},
};
const quake=new Set(['quake','fruit','blaze','stone','frost']);
const feeds={
  water:[.38,.23],ember:[.18,.17],steam:[1.02,.24],steel:[.60,.11],canopy:[1.30,.10],
  mirror:[.75,.09],wind:[.84,.27],fruit:[.13,.17],blaze:[.22,.21],vine:[.60,.12],stone:[.39,.14],
  dream:[.64,.09],frost:[.30,.09],
};
const routeGeometry=new T.PlaneGeometry(1,1,20,1);
const routeVertex=`varying vec2 q;uniform vec3 a,b;uniform float arc,spread,seed;
void main(){
  q=uv;
  vec3 right=normalize(vec3(b.z-a.z,0.,a.x-b.x)+vec3(.0001,0.,.0001));
  float bulge=sin(q.x*3.141593);
  vec3 p=mix(a,b,q.x)+bulge*vec3(0.,arc,0.);
  p+=right*(bulge*.27*sin(q.x*8.+seed)+(q.y-.5)*spread);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const routeFragment=`uniform float front,seed;
void main(){
  float edge=sin(q.y*3.141593);
  float stream=.46+.54*pow(.5+.5*sin(q.x*32.+q.y*7.-t*9.+seed),2.);
  float tail=smoothstep(front-.46,front-.06,q.x);
  float tip=(1.-smoothstep(front-.07,front+.013,q.x))*smoothstep(0.,.13,front);
  gl_FragColor=vec4(tint*(.78+.55*stream),alpha*edge*stream*tail*tip);
}`;

function makeRoute(root,color,seed,arc,spread){
  const route=fieldMesh(routeGeometry,routeFragment,{color,extra:{
    a:{value:v()},b:{value:v()},arc:{value:arc},spread:{value:spread},seed:{value:seed},front:{value:0}}});
  route.material.vertexShader=routeVertex;
  route.visible=false;route.frustumCulled=false;route.userData.borrowedGeometry=true;
  root.add(route);return route;
}

function poseRoute(route,from,to,phase,clock,alpha){
  route.visible=phase>0&&alpha>.005;
  if(!route.visible)return;
  const u=route.material.uniforms;
  u.a.value.copy(from);u.b.value.copy(to);u.t.value=clock;u.front.value=phase;u.alpha.value=alpha;
}

const ground=`
void main(){
 vec2 p=q*2.-1.;float r=length(p);float a=atan(p.y,p.x);
 float jag=.038*sin(12.*a+r*11.)+.047*sin(8.*a-r*6.)+.027*sin(24.*a+t*1.7);
 float fall=1.-smoothstep(.24,.98,r+jag);
 float crest=exp(-abs(r+jag-fract(t*.77))*22.);
 float lines=pow(.5+.5*cos(a*8.+sin(r*13.+a)*2.3),8.);
 gl_FragColor=vec4(tint*(.63+crest*.47+lines*.23),alpha*fall*(.17+crest*.54+lines*.27));
}`;
const surface=`
void main(){
 vec2 p=q*2.-1.;float fade=smoothstep(0.,.19,q.y)*(1.-smoothstep(.73,1.,q.y));
 float flow=pow(.5+.5*cos(q.x*TAU*7.+q.y*18.-t*6.),3.);
 float glint=pow(abs(p.x),2.1)*.24;
 gl_FragColor=vec4(tint,alpha*fade*(.18+flow*.6+glint));
}`.replaceAll('TAU','6.28318');
const curtain=`
void main(){
  float n=.5+.5*sin(q.x*84.+sin(q.x*37.-t*3.)*2.+q.y*13.-t*10.);
  float ridge=.53+.34*sin(q.x*21.+t*2.4)+.11*sin(q.x*74.-t*4.);
  float ends=smoothstep(0.,.12,q.x)*(1.-smoothstep(.88,1.,q.x));
  float base=smoothstep(0.,.14,q.y);
  float tongue=1.-smoothstep(ridge*.36,max(.22,ridge),q.y);
  gl_FragColor=vec4(mix(tint,vec3(1.,.65,.18),pow(n,3.)*base),alpha*ends*tongue*base*(.24+.61*n));
}`;
const curtainVertex=`varying vec2 q;uniform float t;
void main(){
  q=uv;vec3 p=position;
  p.z+=sin(q.x*31.+q.y*8.-t*4.5)*.17+q.y*q.y*.43;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;

const finaleBursts={
  water:[.91,0,true],ember:[.68,0,false],steam:[.72,.92,false],steel:[.81,0,false],
  canopy:[.65,0,true],mirror:[.50,0,false],wind:[.89,0,true],quake:[1.45,0,false],
  fruit:[1.30,0,false],blaze:[1.13,.95,false],vine:[.55,0,false],stone:[1.18,0,false],
  dream:[.51,0,false],frost:[.74,0,true],
};

function shapeMesh(parent,geometry,color,{metalness=.18,roughness=.36,alpha=1}={}){
  const node=new T.Mesh(geometry,new T.MeshPhysicalMaterial({color,metalness,roughness,clearcoat:.39,
    emissive:color,emissiveIntensity:.12,transparent:alpha<1,opacity:alpha,depthWrite:alpha===1,
    side:T.DoubleSide}));
  parent.add(node);return node;
}
function glowing(world,parent,geometry,color,alpha=.8){
  const node=new T.Mesh(geometry,luminous(color,alpha));
  parent.add(node);world.bloom.mark(node);return node;
}
function leafGeometry(w=1,d=1,curve=.22){
  const shape=new T.Shape();
  shape.moveTo(-.88*w,0);
  shape.bezierCurveTo(-.82*w,.72*d,.53*w,1.12*d,1.20*w,0);
  shape.bezierCurveTo(.76*w,-.84*d,-.75*w,-.95*d,-.88*w,0);
  const g=new T.ShapeGeometry(shape,24),p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i);
    p.setXYZ(i,x,curve*(y*y-x*x*.45),y);
  }
  g.computeVertexNormals();return g;
}
function line(world,root,color,points,thickness=.024){
  return glowing(world,root,new T.TubeGeometry(new T.CatmullRomCurve3(points),24,thickness,5,false),color);
}
function loop(world,root,color,r=.9,arc=TAU){
  return glowing(world,root,new T.TorusGeometry(r,.035,6,34,arc),color,.72);
}

const makeProp={
  leaf(world,root,[body,light]){
    const shell=shapeMesh(root,leafGeometry(),body,{roughness:.36});
    line(world,root,light,[v(-.75,.02,0),v(-.12,.12,0),v(.48,.10,0),v(1.12,.02,0)]);
    for(const side of [-1,1])line(world,root,light,[v(-.64,.055,0),v(-.1,.09,side*.34),v(.59,.13,side*.58)],.012);
    return shell;
  },
  furnace(world,root,[body,light,white]){
    const wall=shapeMesh(root,new T.CylinderGeometry(.34,.45,1.18,12,1,true),body,{roughness:.65});
    loop(world,root,light,.34).rotation.x=Math.PI/2;
    root.children.at(-1).position.y=.58;
    const coal=glowing(world,root,new T.IcosahedronGeometry(.24,1),white,.83);coal.position.y=.27;
    for(const side of [-1,1]){
      const door=shapeMesh(root,new T.BoxGeometry(.055,.33,.33),body);
      door.position.set(side*.18,.58,0);
    }
    return coal;
  },
  valve(world,root,[body,light]){
    shapeMesh(root,new T.SphereGeometry(.34,15,9),body).scale.set(1,.68,.86);
    const pipe=fieldMesh(new T.CylinderGeometry(.30,.47,1.7,18,2,true),surface,{color:light});
    pipe.position.y=1;root.add(pipe);
    const spiral=Array.from({length:31},(_,i)=>v(Math.cos(i*.64)*.30,i*.052,Math.sin(i*.64)*.30));
    line(world,root,light,spiral,.027);
    return pipe;
  },
  magnet(world,root,[body,light,white]){
    const wheel=shapeMesh(root,new T.TorusGeometry(.73,.10,9,28),body,{metalness:.75,roughness:.25});
    loop(world,root,light,.76,Math.PI*1.35);
    for(let i=0;i<8;i++){
      const a=i*TAU/8,m=shapeMesh(root,new T.BoxGeometry(.16,.24,.17),i%2?body:white,{metalness:.60});
      m.position.set(Math.cos(a)*.72,Math.sin(a)*.72,0);m.rotation.z=a;
    }
    return wheel;
  },
  canopy(world,root,[body,light]){
    const leaf=shapeMesh(root,leafGeometry(1.13,1.22,-.33),body,{alpha:.64,roughness:.22});
    for(let i=-2;i<=2;i++)line(world,root,light,[v(-.85,-.18,0),v(.02,.21,i*.18),v(.72,.04,i*.29)],.019);
    return leaf;
  },
  mirror(world,root,[body,light]){
    const portal=fieldMesh(new T.CircleGeometry(.91,30),ground,{color:body});
    root.add(portal);
    loop(world,root,light,.93,Math.PI*1.83).material.opacity=.40;
    return portal;
  },
  sail(world,root,[body,light]){
    const blade=shapeMesh(root,leafGeometry(1.15,.55,.34),body,{alpha:.71,roughness:.33});
    line(world,root,light,[v(-.86,0,0),v(-.37,.21,.24),v(.52,.12,.27),v(1.19,.07,0)],.045);
    return blade;
  },
  gourd(world,root,[body,light]){
    const cap=shapeMesh(root,new T.SphereGeometry(.79,19,14),body,{roughness:.52});
    cap.scale.set(.87,1.17,.82);
    for(let i=0;i<4;i++){
      const rib=shapeMesh(root,new T.SphereGeometry(.55,12,8),i%2?body:light,{roughness:.51});
      rib.position.x=Math.sin(i*TAU/4)*.27;rib.position.z=Math.cos(i*TAU/4)*.37;
      rib.scale.y=1.46;
    }
    shapeMesh(root,new T.CylinderGeometry(.11,.17,.40,8),0x536541).position.y=.95;
    return cap;
  },
  fruit(world,root,[body,light]){
    const core=shapeMesh(root,new T.SphereGeometry(.83,20,14),body,{roughness:.28});
    const skin=shapeMesh(root,new T.SphereGeometry(.91,20,14,0,Math.PI*1.55),light,{roughness:.22,alpha:.65});
    skin.rotation.y=.65;
    root.userData.skin=skin;
    line(world,root,0x88c45e,[v(0,.75,0),v(-.12,1.25,.20),v(.31,1.63,.3)],.057);
    return core;
  },
  wall(world,root,[body,light]){
    for(const offset of [-.12,.12]){
      const sheet=fieldMesh(new T.PlaneGeometry(2,2,32,5),curtain,{color:offset>0?body:light});
      sheet.material.vertexShader=curtainVertex;
      sheet.position.set(0,.65,offset);root.add(sheet);
    }
    return root.children[0];
  },
  vine(world,root,[body,light]){
    const vine=shapeMesh(root,new T.TubeGeometry(new T.CatmullRomCurve3([
      v(-.1,0,0),v(.08,.27,.18),v(.51,.67,-.35),v(.92,.57,-.08),v(1.07,.31,.16),v(.89,.20,.40)
    ]),30,.085,9,false),body,{roughness:.33});
    for(let i=0;i<3;i++){
      const leaf=shapeMesh(root,leafGeometry(.22,.14,.12),light);
      leaf.position.set(.32*i,.23+.13*i,-.10+.09*i);leaf.rotation.y=i*1.53;
    }
    return vine;
  },
  jaw(world,root,[body,light]){
    const top=new T.Group(),bottom=new T.Group();root.add(top,bottom);
    for(const [part,side] of [[top,1],[bottom,-1]]){
      const slab=shapeMesh(part,new T.DodecahedronGeometry(1,0),body,{roughness:.85});
      slab.scale.set(1.10,.25,.78);
      for(let i=0;i<5;i++){
        const chip=shapeMesh(part,new T.ConeGeometry(.13,.36,4),light,{roughness:.73});
        chip.position.set(-.62+.31*i,-.26*side,.34);chip.rotation.x=side===1?Math.PI:0;
      }
    }
    root.userData.jaws=[top,bottom];return top;
  },
  prism(world,root,[body,light]){
    const glass=fieldMesh(new T.CircleGeometry(1,28),ground,{color:body});
    root.add(glass);
    loop(world,root,light,.99,Math.PI*1.63);
    const hinge=shapeMesh(root,new T.OctahedronGeometry(.32),light,{metalness:.4,alpha:.75});
    hinge.position.set(0,.88,.14);return glass;
  },
  bell(world,root,[body,light]){
    const arc=shapeMesh(root,new T.TorusGeometry(1.07,.067,8,49,Math.PI*1.54),light,{alpha:.66,roughness:.18});
    const frost=fieldMesh(new T.CylinderGeometry(.72,1.05,1.83,36,2,true,.1,Math.PI*1.52),surface,{color:body});
    frost.position.y=.47;root.add(frost);return frost;
  },
};

export function specialPose(c,age){
  const s=specialRank(c.kind,c.star),theme=SPECIAL_SPECS[c.kind].theme;
  const clock=c.star===5&&age>=s.hold&&age<s.resume?s.hold:age;
  const impact=c.star===5?s.verdict:s.hits.at(-1).at;
  if(theme==='quake'&&c.star<5){
    const landings=c.star===4?s.hits.slice(-1):c.star===3?s.hits.slice(0,3):s.hits;
    const index=landings.findIndex(h=>clock<=h.at+.11);
    const hop=landings[index]??landings.at(-1),air=c.star===4?1.15:.48;
    const rise=clamp((clock-(hop.at-air))/air),squeeze=1-smooth(Math.abs(clock-hop.at),.012,.16);
    const moved=index<0||index>0?1:smooth(clock,hop.at-air,hop.at);
    const recovery=1-smooth(clock,landings.at(-1).at+.15,s.duration);
    return {frame:.15+rise*.81,dx:(c.aim.x-c.x)*moved*recovery,
      dz:(c.aim.lane-c.lane)*RULES.laneGap*moved*recovery,
      dy:Math.sin(Math.PI*rise)*(c.star===4?2.30:1.43+(index%3)*.22),stretch:1-squeeze*.21};
  }
  if(c.star===5)return finaleGesture(theme,age,s);
  const next=s.hits.findIndex(h=>h.at>=age);
  const current=next<0?s.hits.at(-1):s.hits[next];
  const previous=next>0?s.hits[next-1]:null;
  const active=previous&&age<previous.at+.12?previous:current;
  const motion=beatGesture(theme,age,c.earlyBeat!==undefined&&age>=c.earlyBeat&&age<c.earlyBeat+.20?c.earlyBeat:active.at);
  if(theme==='steam'&&c.star===1&&c.wakeAim){
    const jump=smooth(age,.18,impact);
    motion.dx=(c.wakeAim.x-c.x)*jump*(1-smooth(age,impact+.11,s.duration));
    motion.dz=(c.wakeAim.lane-c.lane)*RULES.laneGap*jump*(1-smooth(age,impact+.11,s.duration));
    motion.dy+=Math.sin(jump*Math.PI)*.64;
  }
  return motion;
}

export class SpecialPlantVFX{
  casts=new Map();
  shards=[];
  flights=new Map();
  constructor(world){this.world=world;this.bursts=new StageBursts(world);}
  get glowing(){return this.casts.size>0||this.bursts.live.length>0||this.shards.length>0;}
  get detail(){return this.world.reduced?.20:this.world.quality==='light'?.54:1;}
  dim(){return [...this.casts.values()].reduce((v,c)=>Math.max(v,c.dim??0),0);}

  stage(c){
    const p=SPECIAL_SPECS[c.kind],theme=themes[p.theme],root=new T.Group();
    const field=fieldMesh(new T.PlaneGeometry(2,2),ground,{color:p.palette[0]});
    field.position.set(c.star===5?center:c.x,.19,c.star===5?0:laneZ(c.lane));
    field.rotation.x=-Math.PI/2;
    field.scale.set(c.star===5?RULES.cell*4.1:2.3,c.star===5?RULES.lanes*.60:1.55,1);
    root.add(field);this.world.scene.add(root);
    const squashTargets=c.star===5&&p.theme==='quake'?c.rite.targets:null;
    const nodes=Array.from({length:squashTargets?.length??theme.counts[c.star-1]},(_,i)=>{
      const part=new T.Group();root.add(part);
      const core=makeProp[theme.shape](this.world,part,p.palette);
      if(squashTargets)for(const item of part.children){
        item.material.transparent=true;item.material.depthWrite=false;
      }
      return {part,core,target:squashTargets?.[i]};
    });
    const markers=(c.rite?.targets??[]).map(t=>{
      const m=fieldMesh(new T.PlaneGeometry(1.13,.89),ground,{color:p.palette[1]});
      m.position.copy(point(t,.198));m.rotation.x=-Math.PI/2;root.add(m);
      const shell=new T.Group(),coils=['bell','vine','jaw'].includes(theme.shape)?3:2;
      root.add(shell);
      for(let i=0;i<coils;i++){
        const rim=loop(this.world,shell,p.palette[1+i%2],.52,Math.PI*(1.08+i*.17));
        rim.position.y=.18+i*.34;rim.rotation.x=.42*Math.PI+i*.07;
      }
      const [arc,spread]=feeds[p.theme]??[0,0];
      const route=spread?makeRoute(root,p.palette[1],t.id*.71,arc,spread):null;
      return {id:t.id,mesh:m,shell,route,last:t};
    });
    const bridge= c.star===5&&['water','ember','steam','fruit','blaze'].includes(p.theme)?
      nodes.map((_,i)=>makeRoute(root,p.palette[1],i*.73,p.theme==='steam'?.85:.19,p.theme==='fruit'?.24:.15)):[];
    const allies=new Map();
    const dust=new T.InstancedMesh(theme.specks==='drops'?new T.SphereGeometry(1,6,4):
      new T.OctahedronGeometry(1,0),luminous(p.palette[1],.62),170);
    dust.count=0;dust.frustumCulled=false;root.add(dust);
    const rng=seededRandom(c.id*4913),noise=Array.from({length:170},()=>[rng(),rng(),rng(),rng()]);
    return {root,field,nodes,markers,bridge,allies,dust,noise,p,theme,actorCopies:new Map(),dummy:new T.Object3D()};
  }

  copiedPlant(entry,c,i,phase){
    const target=c.samples?.[c.star===4?i%c.samples.length:i]??{id:c.source,kind:c.kind};
    const source=this.world.actors.entries.get(target.id)?.sprite;
    if(!source?.material.map)return;
    let copy=entry.actorCopies.get(i);
    if(!copy){
      const material=luminous(0xf7f6e0,.81,T.NormalBlending);material.map=source.material.map;material.alphaTest=.04;
      material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
          '#include <map_fragment>\nfloat gray=dot(diffuseColor.rgb,vec3(.26,.65,.09));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(gray)*.76+vec3(.17,.19,.21),.72);');
      };
      copy=new T.Mesh(source.geometry.clone(),material);
      copy.scale.copy(source.scale);copy.scale.z=1;
      entry.root.add(copy);entry.actorCopies.set(i,copy);
    }
    const actor=this.world.actors,kind=target.kind;
    const clip=[PLANTS[kind]?.clips?.attack,'completed-'+kind+'-attack',kind+'-attack'].find(k=>actor.meta[k]);
    if(clip)actor.frame(copy,clip,actor.meta[clip].totalMs*Math.min(.995,phase),true);
    const part=entry.nodes[i].part;
    copy.position.copy(part.position).add(v(0,-.55,.14));
    copy.quaternion.copy(this.world.camera.quaternion);
    copy.scale.copy(source.scale).multiplyScalar(Math.min(1.18,part.scale.y*1.19));
  }

  buildFlight(e,p){
    const root=new T.Group();
    shapeMesh(root,new T.IcosahedronGeometry(.21,1),p.palette[e.style==='seed'?2:1]);
    const shell=loop(this.world,root,p.palette[2],.32,Math.PI*1.21);shell.rotation.x=Math.PI/3;
    this.world.scene.add(root);this.flights.set(e.shotId,{e,root});
  }

  mirrorTarget(mark,actor,motion,clock,alpha){
    if(!actor?.sprite.material.map)return;
    const source=actor.sprite;
    if(!mark.reflection){
      const material=luminous(0xd98df1,.1,T.NormalBlending);
      material.map=source.material.map;material.alphaTest=.045;
      mark.reflection=new T.Mesh(source.geometry.clone(),material);
      mark.shell.parent.add(mark.reflection);
    }
    const copy=mark.reflection;
    copy.visible=alpha>.02;
    copy.geometry.attributes.uv.copy(source.geometry.attributes.uv);copy.geometry.attributes.uv.needsUpdate=true;
    copy.quaternion.copy(source.quaternion);
    copy.scale.copy(source.scale);copy.scale.x*=-1;
    copy.position.copy(actor.root.position).add(source.position);
    copy.position.x+=(source.scale.x>0?-1:1)*motion*.72;
    copy.position.y+=Math.sin(clock*5)*motion*.13;
    copy.position.z-=motion*.15;
    copy.material.opacity=alpha;
  }

  iceTarget(mark,actor,alpha){
    if(!actor?.sprite.material.map)return;
    const source=actor.sprite;
    if(!mark.frost){
      const material=luminous(0xa5ddff,.1,T.NormalBlending);
      material.alphaTest=.05;material.map=source.material.map;
      material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          vec2 facet=gl_FragCoord.xy*.095;
          float frost=.5+.5*sin(facet.x*.7+facet.y*.49);
          float crack=pow(1.-abs(sin(facet.x*.93+facet.y*.63+sin(facet.y*1.4)*.44)),14.);
          diffuseColor.rgb=vec3(.26,.57,.77)+vec3(.37,.49,.5)*(crack+frost*.24);`);
      };
      mark.frost=new T.Mesh(source.geometry.clone(),material);
      mark.frost.renderOrder=2;
      mark.shell.parent.add(mark.frost);
    }
    const copy=mark.frost;
    copy.visible=alpha>.015;
    copy.geometry.attributes.uv.copy(source.geometry.attributes.uv);
    copy.geometry.attributes.uv.needsUpdate=true;
    copy.material.map=source.material.map;copy.material.opacity=alpha;
    copy.quaternion.copy(source.quaternion);copy.scale.copy(source.scale);
    copy.position.copy(actor.root.position).add(source.position).add(v(0,.018,.047));
  }

  burst(e,p,point,color=p.palette[1],power=1){
    const t=themes[p.theme],count=Math.max(3,Math.round(42*power*this.detail));
    this.bursts.spawn({...e,...point,id:point.id??e.id},{color,count,radius:1.15*power,life:.70+power*.14,
      height:t.layout==='above'?.44:.22,blades:t.specks==='leaves'||t.specks==='frost',
      dirt:t.specks==='stones'||t.specks==='ash',lightning:p.theme==='steel'&&e.star>=4&&!this.world.reduced,
      jet:['steam','frost','blaze','water'].includes(p.theme)&&power>1.1?1.32*power:0});
  }

  event(e){
    if(!e.type.startsWith('special')||!SPECIAL_SPECS[e.kind])return;
    const p=SPECIAL_SPECS[e.kind];
    if(e.type==='specialPlantLaunch'){this.buildFlight(e,p);return;}
    if(e.type===SPECIAL_VERDICT){
      captureStageFragments(this.world,e,this.shards,this.bursts,{base:p.palette[0],light:p.palette[2],
        color:p.palette[1],reduced:this.world.reduced,burstScale:.95+this.detail*.55,
        crystal:p.theme==='frost'||p.theme==='steel',immediateShatter:true,accent:p.palette[2]});
      const [size,jet,rings]=finaleBursts[p.theme];
      this.bursts.spawn({...e,x:center,lane:(RULES.lanes-1)/2},{
        color:p.palette[0],count:Math.max(5,Math.round(48*this.detail*size)),radius:size*2.7,life:.96,
        jet,rings,blades:['mirror','wind','frost','canopy'].includes(p.theme),
        dirt:['fruit','blaze','quake','stone'].includes(p.theme),
      });
      if(p.theme==='blaze'||p.theme==='steam')for(const target of e.victims){
        this.bursts.spawn({...e,...target},{color:p.palette[0],count:4,radius:.39,life:.62,jet:1.07,rings:false});
      }
      if(quake.has(p.theme)&&!this.world.reduced)this.world.effects.shake=Math.max(this.world.effects.shake,.136*this.detail);
      return;
    }
    if(e.type==='specialPlantBeat'){
      const point=e.point??e;
      this.burst(e,p,point,p.palette[e.index%2],e.star>=4?1.24:.79);
      for(const victim of (e.victims??[]).slice(0,15))this.burst(e,p,victim,p.palette[1],this.world.reduced?.23:.37);
      for(const proxy of e.proxies??[])this.burst(e,p,proxy,p.palette[2],.64);
    }else if(e.type==='specialTreat'||e.type==='specialPlantIntercept'){
      this.burst(e,p,e.point??e,p.palette[2],.62);
    }
  }

  pose(entry,c,b){
    const s=specialRank(c.kind,c.star),{p,theme}=entry;
    const age=b.time-c.start,clock=moving(c,age,s),full=c.star===5;
    const end=full?s.verdict:s.hits.at(-1).at;
    const rise=smooth(age,.07,full?s.edges[1]:s.duration*.38);
    const close=full?smooth(clock,s.edges[2],s.hold):smooth(age,s.duration*.53,end);
    const hit=smooth(age,end-.12,end),fade=1-smooth(age,Math.max(end+.18,s.duration-.70),s.duration);
    const contact=full?finaleContact(age,s):null;
    const stretch=full?1:.50+c.star*.13;
    entry.field.material.uniforms.t.value=clock;
    entry.field.material.uniforms.alpha.value=(full?.68:.45)*rise*fade;
    entry.dim=full?rise*fade*(p.theme==='dream'||p.theme==='frost'?.16:.091):0;
    const trim=entry.nodes.length,units=new Map(b.units.map(t=>[t.id,t]));
    for(const [i,{part,core,target}] of entry.nodes.entries()){
      const k=i/trim,side=i%2?1:-1;
      const a=k*TAU+clock*(i%2?.43:-.29);
      const stagger=target?i%3:i;
      const open=smooth(age,.10+stagger*.065,Math.max(.32,(full?1.40:.53)+stagger*.115));
      const r=full?(1-close*.31)*(2.45+(i%3)*.83):(.52+i*.79)*open;
      let x=(full?center:c.x)+Math.cos(a)*r,z=(full?0:laneZ(c.lane))+Math.sin(a)*r*.87;
      let y=.23+open*(.22+(i%3)*.27),rx=.04,ry=-a,rz=.17*side*Math.sin(clock*4+i);
      if(theme.layout==='above'){y+=open*(.92+.46*(i%3));ry+=clock*.32;}
      if(theme.layout==='perimeter'){z=(full?0:laneZ(c.lane))+side*r;y+=open*.64;}
      if(theme.layout==='water'){y+=.34*Math.sin(clock*4.8-i*.75)*open;rx=close*.69*side;}
      if(theme.layout==='opposed'){
        const d=(full?3.90:1.56)*open*(1-close*.72);
        x=(full?center:c.x+c.direction*.36)+d*side;z=(full?0:laneZ(c.lane))+(i>>1)*.66;
        y+=full?1.34+Math.sin(clock*3.5+i)*.15:.57;
        rz+=side*close*.26;
      }
      if(theme.layout==='fall'){
        const t=units.get(target?.id)??entry.markers[i]?.last??c.aim;
        const at=s.hits[i]?.at??end;
        const tier=i%3,pre=full?smooth(clock,.95+tier*.16,1.86+tier*.14):smooth(clock,at-.62,at-.22);
        const drop=(full?contact.reach:smooth(clock,at-.19,at))**2.1;
        const bump=full?Math.sin(contact.rebound*Math.PI)*.40:0;
        x=t.x;z=laneZ(t.lane);y=pre*(1-drop)*(1.45+tier*.61)+bump;rz=side*drop*.09;
      }
      if(theme.layout==='concentric'){
        x=full?center:c.x;z=full?0:laneZ(c.lane);y=.91+i*.34;
        rx=-.22+i*.16;ry=clock*(.93+i*.23)*side;
      }
      if(full){
        const {snap,rebound}=contact;
        switch(p.theme){
          case 'water': rx+=side*(-1.24*snap+.58*rebound); y-=.35*snap*(1-rebound);break;
          case 'ember': y-=close*.39;part.children[0].material.emissiveIntensity=.15+.64*snap*(1-rebound);break;
          case 'steam': y+=.26*Math.sin(clock*4+i)*(1-close)-close*.32;rx-=snap*.43;break;
          case 'steel': ry+=side*Math.PI*snap;rx+=side*.63*snap;break;
          case 'canopy':rx+=side*(close*.72-1.62*snap);y+=.88*snap*(1-rebound);break;
          case 'mirror':
            x=center+((i%3)-1)*2.10;
            z=(i<3?-1.43:1.66)+side*.32;
            y=1.46+(i%3)*.21+(i<3?.56:0);
            ry=side*(.32+.43*close-.52*snap);
            rx=.19+side*.41*snap;
            break;
          case 'wind': {
            const lift=smooth(contact.reach,i*.18,.54+i*.21);
            x=center+Math.cos(i*TAU/3)*r*.69;z=Math.sin(i*TAU/3)*r*.78;
            y=.42+i*.70+.75*lift;rx=side*(-.34-close*.64+lift*2.25);break;
          }
          case 'fruit': {
            const split=smooth(clock,s.edges[1]+i*.24,s.edges[2]-.21+i*.09);
            x=center+side*(3.82-2.72*close-.11*snap+1.90*rebound);
            const skin=part.userData.skin;
            skin.position.set(side*(split*.61+rebound*.93),split*.31+rebound*.33,0);
            skin.rotation.z=side*(split*.81+rebound*1.36);
            core.scale.set(1-.19*close-.15*snap,1+.13*close+.23*snap,1+.08*close);
            break;
          }
          case 'blaze':
            y=.22;ry=side*Math.PI*.5;rx=.02;rz=side*(.09*close-.18*snap);
            x=center+side*(3.45-2.12*close+.88*rebound);break;
          case 'vine':ry-=side*close*.91;rz-=snap*.54;y-=snap*.72;break;
          case 'stone': y-=.27*snap;break;
          case 'dream':ry+=side*(.71*close-1.23*snap);y-=snap*.42;break;
          case 'frost':ry+=side*(1-i*.33)*snap*.72;rx-=snap*.15;break;
        }
      }
      const radius=theme.layout==='concentric'?(1+i*.71):1;
      const width=(p.theme==='fruit'&&full?1.48:p.theme==='wind'&&full?1.88:1)*radius;
      const scale=Math.max(.001,open*fade*stretch);
      part.scale.set(scale*width*(1+hit*.15),scale*(1-close*.20+hit*.10),scale*width);
      if(full&&p.theme==='blaze')part.scale.set(scale*RULES.lanes*.61,scale*(1.38-.30*close),scale);
      if(theme.layout==='fall'){
        if(full)part.scale.y*=1-.22*contact.snap*contact.falloff;
        y+=.10+.79*part.scale.y;
        if(full)for(const gourd of part.children)gourd.material.opacity=fade*(.57+.37*contact.snap);
      }
      part.position.set(x,y,z);
      part.rotation.set(rx,ry,rz);
      if(core.material?.uniforms?.alpha){
        core.material.uniforms.t.value=clock;
        core.material.uniforms.alpha.value=scale*(this.world.reduced?.44:.71);
      }
      if(p.theme==='blaze'){
        for(const [layer,sheet] of part.children.entries()){
          sheet.material.uniforms.t.value=clock+layer*.18;
          sheet.material.uniforms.alpha.value=scale*(this.world.reduced?.48:.77)*(1-layer*.26);
        }
      }
      if(theme.shape==='jaw'){
        const teethTouch=.26;
        const gap=full?teethTouch+(.28+(1-close)*(.44+Math.sin(clock*7+i)*.16))*(1-contact.snap)+.37*contact.rebound:
          teethTouch+.43*(1-hit)*(.76+.24*Math.sin(clock*7+i));
        part.userData.jaws[0].position.y=gap;
        part.userData.jaws[1].position.y=-gap*.64;
      }
      if(p.theme==='mirror'){
        const at=s.hits[i]?.at??end;
        const intro=smooth(clock,.43+i*.105,1.56+i*.14);
        const phase=full?(age<s.resume?intro*(.61-.26*close):.35+.59*contact.snap):
          beatGesture('mirror',clock,at).frame;
        if(!full&&c.star===1){
          const melee=borrowedMelee(c.samples?.[0]?.kind);
          const lunge=melee?smooth(clock,at-.27,at)*(1-smooth(clock,at+.08,s.duration)):0;
          part.position.x=c.x+(c.aim.x-c.x)*lunge;
          part.position.y=.51;part.position.z=laneZ(c.lane);
        }
        this.copiedPlant(entry,c,i,phase);
      }
    }
    entry.bridge.forEach((link,i)=>{
      const source=entry.nodes[i].part.position,next=entry.nodes[(i+1)%entry.nodes.length].part.position;
      const base=p.theme==='steam'?1.3:.15;
      const at=(clock+(i%3)*.32)%1.26,phase=contact.reach>0?contact.reach:Math.max(.08,at/1.26);
      poseRoute(link,v(source.x,base,source.z),v(next.x,base,next.z),phase,clock,.67*rise*fade*(1-contact.rebound));
    });
    for(const marker of entry.markers){
      const {id,mesh,shell,route}=marker,t=units.get(id);
      if(t)marker.last={x:t.x,lane:t.lane};
      mesh.position.copy(point(marker.last,.203));
      const actor=this.world.actors.entries.get(id),height=actor?.height??1.1;
      mesh.material.uniforms.t.value=clock+id*.059;
      mesh.material.uniforms.alpha.value=rise*fade*(age<=end?.68:.25)*(this.world.reduced?.67:1);
      shell.visible=Boolean(t&&age<end&&age>s.edges[1]-.25);
      if(shell.visible){
        const width=Math.min(2.6,Math.max(.49,Math.abs(actor?.sprite.scale.x??1)*.67));
        const squeeze=['water','steam','steel','vine','stone','frost'].includes(p.theme)?contact.snap*.34:0;
        const factor=smooth(clock,s.edges[1]-.25,s.edges[2])*(1-close*.15);
        shell.position.copy(point(t,(actor?.root.position.y??.09)+(actor?.statusLift??0)*.04));
        if(p.theme==='vine')shell.position.y+=.46*(1-contact.snap);
        shell.scale.set(width*factor*(1-squeeze),height*factor*(1-squeeze),width*.73*factor*(1-squeeze));
        shell.rotation.y=clock*.51*(id%2?1:-1)+contact.snap*.87;
        for(const [i,obj] of shell.children.entries())if(obj.material.transparent)
         obj.material.opacity=factor*(i<2?.50:.35)*(this.world.reduced?.70:1);
      }
      if(route){
        const k=id%entry.nodes.length,source=entry.nodes[k]?.part.position??v(center,.12,0);
        const from=p.theme==='ember'||p.theme==='blaze'?v(source.x,.13,source.z):source;
        const progress=contact.reach||smooth(clock,s.edges[1]+(id%3)*.11,s.edges[2])*.84;
        const alpha=fade*rise*(contact.reach||.48)*(1-contact.rebound)*.87;
        let y=.24;
        if(p.theme==='vine')y+=height*.36*(1-contact.snap);
        if(p.theme==='blaze'||p.theme==='frost')y+=height*.80*contact.snap;
        poseRoute(route,from,point(marker.last,y),progress,clock,alpha);
      }
      if(p.theme==='dream'&&actor&&!actor.dead){
        const motion=smooth(clock,s.edges[1],s.edges[1]+.82)*(1-smooth(clock,s.edges[2]-.55,s.hold));
        this.mirrorTarget(marker,actor,motion,clock,fade*.37*smooth(clock,s.edges[1],s.edges[1]+.38)*(1-contact.snap));
      }else if(marker.reflection)marker.reflection.visible=false;
      if(p.theme==='frost'&&actor&&!actor.dead){
        const frozen=smooth(clock,s.edges[1],s.edges[2]);
        this.iceTarget(marker,actor,frozen*(.24+.22*contact.snap)*(1-contact.rebound));
      }else if(marker.frost)marker.frost.visible=false;
    }
    if(full&&(p.theme==='water'||p.theme==='steam')){
      const warm=p.theme==='steam';
      for(const t of b.units){
        if(t.team!==c.team||t.hp<=0||t.id===c.source)continue;
        if(!entry.allies.has(t.id)){
          const shield=fieldMesh(new T.CylinderGeometry(.34,.59,1.45,18,1,true),surface,{color:p.palette[2]});
          entry.root.add(shield);entry.allies.set(t.id,shield);
        }
        const shield=entry.allies.get(t.id),height=this.world.actors.entries.get(t.id)?.height??1.1;
        shield.position.copy(point(t,.18+height*.36));shield.scale.y=height*.81;
        shield.material.uniforms.t.value=clock+t.id*.20;
        shield.material.uniforms.alpha.value=fade*(.17*smooth(clock,s.edges[1],s.edges[2])*(1-close*.72)+
          .38*Math.sin(contact.rebound*Math.PI)+Number(warm)*.17*contact.snap*(1-contact.rebound));
      }
      for(const [id,shield] of entry.allies)shield.visible=units.get(id)?.hp>0;
    }
    const count=Math.ceil(170*this.detail*(full?1:.39)*rise*fade),extent=full?4.86:2.23;
    for(let i=0;i<count;i++){
      const [h,w,d,f]=entry.noise[i],a=i*2.3999+clock*(h>.5?1.7:-1.4),radius=extent*(.14+.86*w)*(1-close*.73);
      const y=.14+((d+clock*(p.theme==='steam'?.71:.26))%1)*(full?2.25:.83);
      entry.dummy.position.set((full?center:c.x)+Math.cos(a)*radius,y,
        (full?0:laneZ(c.lane))+Math.sin(a)*radius*.81);
      entry.dummy.rotation.set(clock*1.38+i*.12,h*TAU,d*TAU);
      const size=(.024+f*.054)*fade;
      entry.dummy.scale.set(size*(theme.specks==='leaves'?2.6:1),size*(theme.specks==='drops'?1.71:.78),size);
      entry.dummy.updateMatrix();entry.dust.setMatrixAt(i,entry.dummy.matrix);
    }
    entry.dust.count=count;entry.dust.instanceMatrix.needsUpdate=true;
  }

  update(b){
    const current=new Set();
    for(const u of b.units){
      const c=u.skill;
      if(!c?.specialPlant)continue;
      current.add(c.id);
      if(!this.casts.has(c.id))this.casts.set(c.id,this.stage(c));
      this.pose(this.casts.get(c.id),c,b);
    }
    for(const [id,entry] of this.casts)if(!current.has(id)){releaseStage(entry.root);this.casts.delete(id);}
    for(const [id,{e,root}] of this.flights){
      const shot=b.projectiles.find(s=>s.id===id);
      if(!shot){releaseStage(root);this.flights.delete(id);continue;}
      const f=clamp(shot.t/e.duration);
      root.position.set(shot.x,.34+Math.sin(Math.PI*f)*(e.style==='reflect'?.92:.36),shot.z);
      root.rotation.set(e.at+f*5,f*8,f*10);
    }
    updateStageFragments(this.shards,b.time);this.bursts.update(b.time,this.world.reduced);
  }
  clear(){
    for(const {root} of this.casts.values())releaseStage(root);
    for(const {root} of this.flights.values())releaseStage(root);
    for(const {root} of this.shards)releaseStage(root);
    this.casts.clear();this.flights.clear();this.shards.length=0;this.bursts.clear();
  }
  dispose(){this.clear();this.bursts.dispose();}
}
