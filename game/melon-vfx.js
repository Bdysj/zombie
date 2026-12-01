import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {MELON_PLANTS,MELON_STARS,WINTER_MELON,melonArc,melonEase} from './melon-skill.js';
import {spriteSilhouetteBounds,syncIceSurface} from './freeze-vfx.js';
import {StageBursts,TAU,captureStageFragments,fieldMesh,luminous,releaseStage,updateStageFragments} from './stage-effects.js';
import {makeGlow} from './visuals.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const mix=T.MathUtils.lerp,clamp=t=>Math.max(0,Math.min(1,t));
const C=cellX((RULES.cols-1)/2),Y=.171;
const rand=i=>{const r=Math.sin(i*129.137+17.717)*43758.5453;return r-Math.floor(r);};
const ICE=0x8de3ff,BLUE=0x419fdf,WHITE=0xdaf6ff,PURPLE=0xa69aff,GREEN=0x79c239,LEAF=0x4e9129,RED=0xd94052,GOLD=0xffc56b;
const UP=V(0,1,0);
const winterOf=cast=>cast.kind===WINTER_MELON;
const home=cast=>V(cast.x-cast.direction*.24,.74,laneZ(cast.lane-.07));
const finalMelon=index=>index%3!==0;
const summerLanding=index=>({
  x:cellX(.28+(index%7)*.92),
  lane:.36+(index*3.11)%(RULES.lanes-1),
  radius:.27+rand(index+17)*.16
});

const GROUND=`
uniform float frost,front,seed;
void main(){
  vec2 p=q*2.-1.;float a=atan(p.y,p.x),r=length(p);
  float edge=r+.085*sin(a*5.+seed)+.041*sin(a*11.+seed*1.7)+.027*sin(a*21.+r*9.);
  float wave=exp(-abs(edge-front)*19.);
  float fade=1.-smoothstep(.27,.99,edge);
  float branch=sin(a*10.+sin(r*27.+a*4.)*.56+sin(r*69.-a*7.)*.22);
  float veins=exp(-abs(branch)*10.)*(.45+.55*pow(.5+.5*sin(r*63.+a*13.),3.));
  float flow=sin(a*6.+r*17.+sin(a*11.-r*13.)*1.63-t*4.);
  float fluid=pow(.5+.5*flow,5.)*(.48+.52*sin(a*13.-r*21.+t*1.7)*sin(a*13.-r*21.+t*1.7));
  float mask=mix(.31+fluid*.36+wave*.37,.12+veins*.61+wave*.27,frost);
  vec3 color=mix(tint,mix(vec3(.91,.19,.14),vec3(.63,.94,1.),frost),wave*.34+veins*frost*.25);
  gl_FragColor=vec4(color,alpha*fade*mask);
}`;
const RIND=`
varying vec3 pos,norm;uniform float split;
void main(){
  vec3 normal=normalize(norm);
  float angle=atan(pos.z,pos.x);float stripes=sin(angle*9.+pos.y*3.6+sin(pos.y*10.+angle*3.)*.8);
  float grain=sin(pos.y*132.+sin(angle*77.)*4.)*sin(angle*96.+pos.y*45.);
  float shade=.42+.54*max(0.,dot(normal,normalize(vec3(-.55,.73,.43))));
  vec3 rind=mix(vec3(.13,.42,.073),vec3(.029,.16,.027),smoothstep(-.28,.25,stripes));
  float gloss=pow(max(0.,dot(normal,normalize(vec3(-.4,.42,.81)))),18.);
  float seam=exp(-abs(sin(angle*4.+pos.y*1.9+sin(pos.y*18.)*.11))*24.)*split;
  gl_FragColor=vec4((rind+.018*grain)*shade+gloss*.24+vec3(1.,.31,.077)*seam,alpha);
}`;
const CRYSTAL=`
varying vec3 pos,norm;
uniform float split,thick;
void main(){
  vec3 n=normalize(norm);float facing=abs(n.z),rim=pow(1.-facing,2.3);
  vec2 refracted=pos.xy+n.xy*(.34+.18*thick);
  float angle=atan(refracted.y,refracted.x);
  float layer=.5+.5*sin(refracted.y*15.+sin(refracted.x*7.+pos.z*.71)*1.4);
  float seam=exp(-abs(sin(angle*5.+length(refracted)*12.+sin(pos.z*13.)*.27))*15.);
  float cuts=exp(-abs(sin(pos.y*29.-pos.x*8.+pos.z*5.))*18.);
  float bubbles=pow(.5+.5*sin(refracted.x*31.)*sin(refracted.y*37.+pos.z*25.),14.);
  vec3 deep=mix(vec3(.07,.29,.47),tint,layer*.60+.13);
  vec3 sheen=mix(deep,vec3(.75,.96,1.),rim*.68+seam*.20+bubbles*.13);
  gl_FragColor=vec4(sheen+vec3(.45,.65,.72)*(seam*split+cuts*.135),alpha*(.20+rim*.46+layer*thick*.16+seam*.13+split*.15));
}`;
const SURFACE_VERTEX=`
varying vec2 q;varying vec3 pos,norm;
void main(){q=uv;pos=position;norm=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
const FLOW=`
void main(){float band=sin(q.x*32.+t*2.1+q.y*4.5)*.50+sin(q.x*13.-t*1.4)*.25;
  float edge=pow(max(0.,sin(q.y*3.14159)),1.25)*pow(max(0.,sin(q.x*3.14159)),.53);
  float ribbons=pow(.5+.5*sin(q.y*31.+band*3.2-t*2.),3.);
  vec3 bright=mix(tint,vec3(.72,.84,1.),.24+.18*band);
  gl_FragColor=vec4(bright,alpha*edge*(.25+.66*ribbons));}`;
const AIR=`
void main(){
  float height=sin((1.-q.y)*1.570796);
  float scallop=.026*sin(q.x*101.53+t*12.)+.019*sin(q.x*238.76-t*17.);
  float crest=exp(-abs(height-(.27+scallop))*17.);
  float flutter=.57+.43*sin(q.x*41.14+sin(q.x*77.41)*.89+t*20.);
  gl_FragColor=vec4(tint,alpha*crest*flutter*smoothstep(.03,.29,height));
}`;

function surface(geometry,glacier,color=ICE){
  const mesh=fieldMesh(geometry,glacier?CRYSTAL:RIND,{color,blending:T.NormalBlending,
    extra:{split:{value:0},thick:{value:.66}}});
  mesh.material.vertexShader=SURFACE_VERTEX;
  mesh.material.side=T.FrontSide;
  if(!glacier){mesh.material.transparent=false;mesh.material.depthWrite=true;}
  return mesh;
}

function cutFace(phi){
  const vertices=[];
  for(let i=0;i<20;i++){
    const a=i*Math.PI/20,b=(i+1)*Math.PI/20;
    vertices.push(0,0,0);
    for(const t of [a,b])vertices.push(-Math.cos(phi)*Math.sin(t),Math.cos(t),Math.sin(phi)*Math.sin(t));
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.computeVertexNormals();
  return g;
}

function fruitShape(winter,piece){
  const group=new T.Group(),angle=Math.PI/4;
  group.add(surface(new T.SphereGeometry(1,piece?10:25,16,0,piece?angle:TAU),winter));
  if(piece&&!winter){
    for(const phi of [0,angle]){
      const face=new T.Mesh(cutFace(phi),new T.MeshStandardMaterial({color:0xe73e53,roughness:.43,side:T.DoubleSide}));
      face.scale.setScalar(.956);group.add(face);
      for(let i=0;i<4;i++){
        const radius=.32+(i%2)*.28,theta=.62+i*.53;
        const seed=new T.Mesh(new T.SphereGeometry(.052,6,4),new T.MeshStandardMaterial({color:0x331d20,roughness:.27}));
        seed.scale.set(.75,1.44,.53);
        seed.position.set(-Math.cos(phi)*radius*Math.sin(theta),Math.cos(theta)*radius,Math.sin(phi)*radius*Math.sin(theta));
        group.add(seed);
      }
    }
  }
  return group;
}

function irregularIce(seed){
  const geometry=new T.CylinderGeometry(.29,.61,2,6,3,false);
  const at=geometry.getAttribute('position');
  for(let i=0;i<at.count;i++){
    const x=at.getX(i),y=at.getY(i),z=at.getZ(i),noise=rand(Math.round(x*111+z*437+y*13)+seed);
    at.setXYZ(i,x*(.71+noise*.50)+y*.14,y+(noise-.48)*.39,z*(.72+noise*.60)+y*.10);
  }
  geometry.computeVertexNormals();return geometry;
}

class MelonStage{
  nodes=new Map();
  constructor(world){this.world=world;this.group=new T.Group();world.scene.add(this.group);}
  use(key,make){
    if(!this.nodes.has(key)){const object=make();this.nodes.set(key,object);this.group.add(object);}
    const object=this.nodes.get(key);object.visible=true;return object;
  }
  reset(){for(const object of this.nodes.values())object.visible=false;}
  ground(key,at,width,depth,t,intensity,frost,front=.75,seed=0){
    const node=this.use(key,()=>fieldMesh(new T.PlaneGeometry(2,2),GROUND,{color:frost?ICE:RED,
      extra:{front:{value:0},frost:{value:Number(frost)},seed:{value:seed}}}));
    node.position.set(at.x,Y+seed*.0002,at.z);node.rotation.x=-Math.PI/2;node.scale.set(width,depth,1);node.renderOrder=-8;
    const u=node.material.uniforms;u.alpha.value=intensity;u.t.value=t;u.front.value=front;
  }
  fruit(key,at,scale,spin,{winter=false,piece=false,stretch=1,split=0,fade=1}={}){
    const object=this.use(key,()=>fruitShape(winter,piece));
    object.position.copy(at);object.rotation.set(spin*.47,spin*.63,spin);
    object.scale.set(scale*(1+(1-stretch)*.46),scale*stretch,scale);
    const u=object.children[0].material.uniforms;u.alpha.value=fade;u.split.value=split;
    return object;
  }
  crystal(key,at,size,twist,alpha,split=0,seed=0){
    const node=this.use(key,()=>surface(irregularIce(seed),true));
    node.position.copy(at);node.scale.copy(size);node.rotation.set(twist*.40,twist*.77,twist*.29);
    const u=node.material.uniforms;u.alpha.value=alpha;u.split.value=split;u.thick.value=.43+rand(seed)*.36;
    return node;
  }
  prism(key,at,size,twist,opacity,mainQuality){
    if(!mainQuality)return this.crystal(key+'Shader',at,size,twist,opacity*.87,.34,13);
    const node=this.use(key+'Physical',()=>new T.Mesh(irregularIce(13),new T.MeshPhysicalMaterial({
      color:0x9ed5f4,transmission:.83,thickness:.64,roughness:.14,ior:1.31,clearcoat:.55,
      attenuationColor:new T.Color(0x4fa9de),attenuationDistance:1.6,transparent:true,depthWrite:false
    })));
    node.position.copy(at);node.scale.copy(size);node.rotation.set(twist*.39,twist*.75,twist*.28);
    node.material.opacity=opacity*.79;
    return node;
  }
  beam(key,from,to,width,color,metal=true){
    const node=this.use(key,()=>new T.Mesh(new T.CylinderGeometry(.66,1,1,7),metal?
      new T.MeshStandardMaterial({color,roughness:.72}):luminous(color,.65)));
    const axis=to.clone().sub(from);
    node.position.copy(from).lerp(to,.5);node.scale.set(width,axis.length(),width);
    node.quaternion.setFromUnitVectors(UP,axis.normalize());return node;
  }
  tube(key,vertices,radius,color,glow=false,segments=36){
    return this.use(key,()=>new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(vertices),segments,radius,6,false),
      glow?luminous(color,.55):new T.MeshStandardMaterial({color,roughness:.62})));
  }
  line(key,vertices,color,opacity,capacity=640){
    const node=this.use(key,()=>{
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage));
      const line=new T.LineSegments(g,new T.LineBasicMaterial({color,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
      line.frustumCulled=false;return line;
    });
    const data=node.geometry.attributes.position,n=Math.min(data.count,vertices.length);
    for(let i=0;i<n;i++)data.setXYZ(i,vertices[i].x,vertices[i].y,vertices[i].z);
    data.needsUpdate=true;node.geometry.setDrawRange(0,n);node.material.opacity=opacity;
    return node;
  }
  glow(key,at,size,color,opacity){
    const node=this.use(key,()=>makeGlow(this.world.glow,color,size,opacity));
    node.position.copy(at);node.scale.set(size,size,1);node.material.opacity=opacity;
    return node;
  }
  aurora(key,at,width,height,time,alpha,color){
    const node=this.use(key,()=>fieldMesh(new T.PlaneGeometry(2,2,32,4),FLOW,{color}));
    node.position.copy(at);node.rotation.set(-.33,0,.048*Math.sin(time*.91));node.scale.set(width,height,1);
    const u=node.material.uniforms;u.t.value=time;u.alpha.value=alpha;
    const positions=node.geometry.attributes.position;
    for(let i=0;i<positions.count;i++){
      const x=positions.getX(i),y=positions.getY(i);
      positions.setZ(i,Math.sin(x*5.1+time*.97)*.49+Math.sin(x*13.4-time)*.12+y*.25);
    }
    positions.needsUpdate=true;
  }
  dispose(){releaseStage(this.group);}
}

const PARTICLES={
  rind:{color:0x3d792b,geometry:()=>new T.CylinderGeometry(.60,1,.21,5),gravity:8.8,spread:1.15,lift:4.6,life:1.05},
  flesh:{color:0xea4a58,geometry:()=>new T.IcosahedronGeometry(1,0),gravity:7.3,spread:.89,lift:4.3,life:.74},
  seed:{color:0x302b20,geometry:()=>new T.SphereGeometry(1,5,5),gravity:5.8,spread:1.66,lift:3.2,life:.72},
  juice:{color:0xf65e71,geometry:()=>new T.SphereGeometry(1,7,5),gravity:8.7,spread:1.11,lift:4.1,life:.76},
  leaf:{color:0x85bc45,geometry:()=>new T.OctahedronGeometry(1,0),gravity:2.1,spread:.49,lift:2.3,life:1.27},
  dirt:{color:0x8b674b,geometry:()=>new T.DodecahedronGeometry(1,0),gravity:8.8,spread:.67,lift:2.7,life:.76},
  ice:{color:0x9aeaff,geometry:()=>new T.CylinderGeometry(.22,.74,1.7,6,1),gravity:7.9,spread:1.28,lift:4.5,life:1.08},
  snow:{color:0xe7faff,geometry:snowflake,gravity:1.9,spread:.68,lift:2.7,life:1.5},
  glow:{color:0xa9e68d,geometry:()=>new T.OctahedronGeometry(1,0),gravity:2.4,spread:.91,lift:3.1,life:1},
};

function snowflake(){
  const points=[];
  for(let i=0;i<6;i++){
    const a=i*TAU/6,b=a+.089,c=a-.089;
    points.push(0,0,0,Math.cos(c),Math.sin(c),0,Math.cos(b),Math.sin(b),0);
    for(const sign of [-1,1]){
      const x=Math.cos(a)*.54,y=Math.sin(a)*.54,wing=a+sign*.76;
      points.push(x,y,0,x+Math.cos(wing)*.42,y+Math.sin(wing)*.42,0,x+Math.cos(wing+.21)*.38,y+Math.sin(wing+.21)*.38,0);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));geometry.computeVertexNormals();return geometry;
}

class MelonParticles{
  dummy=new T.Object3D();
  tint=new T.Color();
  constructor(world){
    this.root=new T.Group();world.scene.add(this.root);
    this.bins=Object.fromEntries(Object.entries(PARTICLES).map(([name,p])=>{
      const blend=name==='glow'||name==='snow'?T.AdditiveBlending:T.NormalBlending;
      const mesh=new T.InstancedMesh(p.geometry(),luminous(0xffffff,name==='juice'?.55:name==='ice'?.71:.88,blend),900);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;mesh.count=0;
      this.root.add(mesh);
      return [name,mesh];
    }));
  }
  draw(kind,at,size,spin,stretch=1,squash=1,light=1,color=PARTICLES[kind].color){
    const mesh=this.bins[kind],d=this.dummy;
    if(size<.002||mesh.count>=mesh.instanceMatrix.count)return;
    d.position.copy(at);d.rotation.set(spin*.81,spin*.63,spin);
    d.scale.set(size*squash,size*stretch,size);
    d.updateMatrix();
    mesh.setMatrixAt(mesh.count,d.matrix);
    mesh.setColorAt(mesh.count,this.tint.setHex(color).multiplyScalar(light));
    mesh.count++;
  }
  scatter(event,age,density){
    const winter=winterOf(event),strength=event.size??1,seed=event.castId??event.id;
    const heavy=event.style==='heavyLanding';
    const styles=winter?{ice:27,snow:23,glow:12,dirt:5}:heavy?
      {rind:7,flesh:12,seed:20,juice:9,dirt:4}:{rind:12,flesh:17,seed:26,juice:24,leaf:8,dirt:7};
    for(const [kind,count] of Object.entries(styles)){
      const p=PARTICLES[kind];
      const peel=heavy&&kind==='rind',pulp=heavy&&kind==='flesh',pip=heavy&&kind==='seed';
      const lifeScale=peel?1.20:pip?.87:1,spreadScale=peel?1.38:pulp?.76:pip?1.95:1;
      const liftScale=peel?1.12:pulp?1.31:pip?.63:1,sizeScale=peel?1.88:pulp?1.22:pip?.71:1;
      const color=peel?0x73b83d:pulp?0xf85567:pip?0x36291e:p.color;
      for(let i=0;i<Math.ceil(count*density);i++){
        const juice=kind==='juice',sample=juice?Math.floor(i/2):i;
        const serial=(event.index??0)*271+seed*17+sample*11;
        const life=p.life*lifeScale*(.74+rand(serial+3)*.54),q=age/life;
        if(q>=1)continue;
        const a=sample*2.399963+rand(seed)*TAU,k=(.38+rand(serial)*.76)*p.spread*strength*spreadScale;
        const vy=(.39+rand(serial+6)*.61)*p.lift*(.58+strength*.30)*liftScale;
        const t=age*(juice?.82:1);
        let y=t*(vy-.50*p.gravity*t),r=k*t;
        if(y<0){
          if(kind==='rind'||kind==='ice'){const rel=Math.max(0,t-2*vy/p.gravity);y=Math.max(0,rel*(vy*.30-4.4*rel));}
          else if(juice){y=.014;r=k*(t+.31*(q-.5)**2);}
          else y=0;
        }
        const split=juice?Math.sin(q*Math.PI)**2*.18*strength*(i%2?1:-1):0;
        const at=V(event.x+Math.cos(a)*r+Math.sin(a)*split,(event.y??.20)+y+split*.20,laneZ(event.lane)+Math.sin(a)*r-Math.cos(a)*split);
        const size=(.027+rand(serial+4)*.092)*sizeScale*strength*(1-q**2)*(juice&&i%2?.71:1);
        this.draw(kind,at,size,serial+t*(peel?10:kind==='rind'?15:7),kind==='seed'?1.96:juice?1+3.2*Math.sin(q*Math.PI):1,
          peel?2.34:kind==='rind'?1.63:juice&&y<.03?2.32:1,.77+rand(serial+8)*.29,color);
      }
    }
  }
  reset(){for(const bin of Object.values(this.bins))bin.count=0;}
  flush(){for(const bin of Object.values(this.bins)){
    if(!bin.count)continue;
    bin.instanceMatrix.needsUpdate=true;bin.instanceColor.needsUpdate=true;
  }}
  dispose(){releaseStage(this.root);}
}

const gradeShader=`
varying vec2 q;uniform float alpha,winter,pulse;
void main(){float edge=smoothstep(.17,.81,length((q-.5)*vec2(1.1,.82)));
  vec3 tone=mix(vec3(.26,.095,.015),vec3(.027,.12,.26),winter);
  tone=mix(tone,mix(vec3(.72,.39,.07),vec3(.38,.62,.77),winter),pulse*.43);
  gl_FragColor=vec4(tone,alpha*(.43+edge*.33+pulse*.14));}
`;

function screenGrade(){
  const scene=new T.Scene(),camera=new T.Camera();
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,toneMapped:false,
    uniforms:{alpha:{value:0},winter:{value:0},pulse:{value:0}},
    vertexShader:'varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:gradeShader
  }));
  mesh.frustumCulled=false;scene.add(mesh);
  return {scene,camera,mesh};
}

function seg(path,a,b){path.push(a,b);}
function branch(lines,from,to,seed,progress=1){
  let last=from;
  for(let j=1;j<=7;j++){
    const p=j/7,f=p*progress;
    const x=(rand(seed+j*5)-.5)*Math.sin(p*Math.PI)*.63*progress;
    const next=from.clone().lerp(to,f).add(V(x,.02*Math.sin(j*2),x*.47));
    seg(lines,last,next);
    if(j%2===0)seg(lines,next,next.clone().lerp(to,.075).add(V(x*1.6,.06,x*1.53)));
    last=next;
  }
}

function traceIceCrack(lines,from,to,seed,progress,bend){
  const axis=to.clone().sub(from),side=V(-axis.z,0,axis.x);
  if(side.lengthSq()<.02)side.set(1,0,0);
  side.normalize();
  const count=6;
  let previous=from;
  for(let i=1;i<=count;i++){
    const local=clamp(progress*count-i+1);
    if(local<=0)break;
    const step=i/count,offset=i===count?0:(rand(seed+i*9)-.5)*bend;
    const next=from.clone().addScaledVector(axis,step).addScaledVector(side,offset);
    const tip=previous.clone().lerp(next,local);
    seg(lines,previous,tip);
    const fork=clamp(progress*count-i);
    if(fork>0&&i%2===0&&i<count){
      const end=next.clone().addScaledVector(axis,.10).addScaledVector(side,(i%4===0?1:-1)*bend*.63);
      seg(lines,next,next.clone().lerp(end,fork));
    }
    if(local<1)return tip;
    previous=next;
  }
  return previous;
}

function airborne(from,to,q,h){
  const at=from.clone().lerp(to,q);at.y+=4*q*(1-q)*h;return at;
}

function trackPoint(cast,i,p,deform=0){
  const x0=cast.x+.25*cast.direction;
  const terminal=cellX(cast.direction>0?RULES.cols-1:0);
  const z0=laneZ(cast.lane),z1=laneZ(cast.rows[i]),phase=p*TAU*1.38+i*.86;
  const x=mix(x0,terminal,p),width=Math.sin(Math.PI*p);
  const z=mix(z0,z1,p)+Math.sin(phase)*width*.59,arch=.76+(i%3)*.30;
  const y=.36+arch*width+Math.cos(phase)*width*.56-deform*(.71+.43*width);
  return V(x,y,z);
}

export class MelonVFX{
  stages=new Map();
  impacts=new Map();
  iceActors=new Map();
  shards=[];
  constructor(world){
    this.world=world;this.particles=new MelonParticles(world);this.bursts=new StageBursts(world);
  }
  get glowing(){return this.stages.size>0||this.shards.length>0;}
  stage(key){
    if(!this.stages.has(key))this.stages.set(key,new MelonStage(this.world));
    const view=this.stages.get(key);
    if(!this.live.has(key)){view.reset();this.live.add(key);}
    return view;
  }
  capture(event){
    if(event.type!=='melonVerdict')return;
    const ice=winterOf(event);
    captureStageFragments(this.world,event,this.shards,this.bursts,{
      base:ice?0x4679a0:0x527629,light:ice?WHITE:0xe4faaf,color:ice?ICE:GREEN,accent:ice?WHITE:GOLD,
      reduced:this.world.reduced,crystal:true,burstScale:ice?.81:.63,immediateShatter:true
    });
  }
  event(event){
    if(event.type==='melonImpact'||event.type==='melonCannonBeat'){
      this.impacts.set(event.castId+'-'+event.at+'-'+event.index+'-'+event.style,event);
    }
    if(event.type==='melonVerdict'){
      const ice=winterOf(event);
      const spots=ice?10:MELON_STARS[event.kind][4].falling;
      for(let i=0;i<spots;i++){
        if(!ice&&!finalMelon(i))continue;
        const point=ice?{x:cellX(i%(RULES.cols-1)+.3+rand(i+7)*.55),lane:(i*3.33+.8)%(RULES.lanes-1)}:summerLanding(i);
        this.impacts.set('verdict-'+event.id+'-'+i,{...event,...point,index:i,style:ice?'verdict':'heavyLanding',
          size:ice?1.16+rand(i+13)*.66:.80+point.radius*1.52});
      }
    }
  }
  drawImpact(view,e,age,density){
    const terminal=e.style==='verdict'||e.style==='heavyLanding';
    const winter=winterOf(e),loc=V(e.x,e.y??.18,laneZ(e.lane)),heavy=terminal||['heavy','cannonEnd','avalanche'].includes(e.style);
    const scale=e.size??(heavy?1.44:e.style==='bounce'?.66:1);
    if(e.style==='split'){
      this.particles.scatter({...e,size:.67},age,density);return;
    }
    const edge=.54+melonEase(age/.77)*scale*1.38,fade=(1-melonEase(age/(heavy?1.30:1.04)));
    view.ground('residue',loc,edge,edge*.81,age,fade*(winter?.81:.86),winter,.24+.66*clamp(age/.48),e.index??0);
    if(heavy){
      const haze=V(loc.x,.34+age*.25,loc.z);
      const guard=view.glow('mist',haze,scale*(.83+age*.77),winter?ICE:RED,fade*(e.style==='heavyLanding'?.09:.25));
      guard.scale.y*=.52;
      if(!terminal||e.index%4===0){
        const p=clamp(age/.63),width=scale*(.21+2.08*p);
        const wave=view.use('pressure',()=>fieldMesh(new T.SphereGeometry(1,48,11,0,TAU,0,Math.PI/2),
          AIR,{color:winter?WHITE:0xffc994}));
        wave.position.set(loc.x,.21,loc.z);wave.scale.set(width,width*.33,width*.71);
        wave.material.uniforms.t.value=age;wave.material.uniforms.alpha.value=(1-p)**2*.48;
      }
    }
    this.particles.scatter({...e,size:scale},age,density*(e.style==='bounce'?.48:e.style==='heavyLanding'?.73:1));
  }
  flights(view,cast,age,density){
    const winter=winterOf(cast),s=MELON_STARS[cast.kind][cast.star-1];
    for(const flight of cast.flights){
      if(age<flight.start||age>=flight.end)continue;
      const name='flight'+flight.index;
      const origin=flight.fromCaster?this.throwOrigin(view,name,cast.source,cast.kind,flight.from):flight.from;
      const q=melonArc(flight,age,origin),at=V(q.x,q.y,q.z);
      if(flight.style==='piece'&&winter)view.crystal(name,at,V(.26,.42,.26),q.spin,.96,.22,flight.index+6);
      else view.fruit(name,at,.32*flight.size,q.spin,{winter,piece:flight.style==='piece',stretch:q.stretch,
        split:flight.impact==='split'?clamp((q.progress-.63)*2)*.81:0});
      const count=Math.ceil(12*density);
      for(let i=0;i<count;i++){
        const sample=age-.020-i*.019;
        if(sample<flight.start)break;
        const back=melonArc(flight,sample,origin),size=(1-i/count)*(.10+.08*rand(i+flight.index));
        const dust=V(back.x+(rand(i*9)-.5)*.25,back.y+(rand(i*17)-.5)*.18,back.z+(rand(i*23)-.5)*.38);
        this.particles.draw(winter?i%3===0?'ice':'snow':i%3===0?'leaf':'glow',dust,size,q.spin+i,
          winter?1.1:1.4,1.4,.77,winter?i%2?WHITE:ICE:GREEN);
      }
    }
    if(cast.star===2&&winter){
      const grow=1-melonEase((age-s.breakAt)/.18);
      for(const f of cast.flights)if(f.style==='piece'&&age>=f.end&&grow>0){
        const p=melonEase((age-f.end)/.32)*grow;
        for(let i=0;i<3;i++){
          const a=i*TAU/3+f.index;
          const at=V(f.to.x+Math.cos(a)*.35,.26+p*(.33+i*.195),laneZ(f.to.lane)+Math.sin(a)*.31);
          view.crystal('spike'+f.index+'-'+i,at,V(.24,p*(.35+i*.14),.27),a*.26,.82,.65*(1-grow),f.index*3+i);
        }
        if(age>=s.breakAt)this.particles.scatter({x:f.to.x,lane:f.to.lane,kind:cast.kind,id:cast.id,index:f.index,size:.49},
          age-s.breakAt,density*.43);
      }
    }
    if(cast.infections.length){
      const lines=[];
      for(const n of cast.infections){
        const p=melonEase((age-n.age)/.19),at=V(n.x,.17,laneZ(n.lane));
        view.ground('infection'+n.id,at,.29+p*.74,.29+p*.58,age,.60*(age>=s.finish?.43:1),true,.88,n.id%19);
        if(n.from!==undefined)branch(lines,V(n.x0,.56,laneZ(n.lane0)),at.clone().setY(.63),n.id,p);
      }
      view.line('infectionBranches',lines,0x7ee5ff,.74*(1-melonEase((age-s.finish)/.35)));
    }
  }
  throwOrigin(view,name,source,kind,fallback){
    view.launches??=new Map();
    if(!view.launches.has(name)){
      const socket=this.world.actors.melonSocket(source,kind);
      view.launches.set(name,socket?{x:socket.x,y:socket.y,lane:socket.z/RULES.laneGap+(RULES.lanes-1)/2}:fallback);
    }
    return view.launches.get(name);
  }
  basicShot(view,shot){
    const fallback={x:shot.startX+shot.direction*.33,y:shot.lifted?1.86:.94,lane:shot.startLane+.29};
    const origin=this.throwOrigin(view,'basic',shot.source,shot.kind,fallback);
    const flight={from:origin,to:{x:shot.targetX,y:.4,lane:shot.lane},start:0,end:shot.duration,height:1.54,index:shot.id};
    const at=melonArc(flight,shot.t);
    view.fruit('basic',V(at.x,at.y,at.z),.20,at.spin,{winter:shot.kind===WINTER_MELON});
  }
  catapult(view,i,origin,aim,grow,load,kick,age){
    const name='engine'+i;
    const anchor=origin.clone().add(V(0,grow*.82,0)),dir=Math.sign(aim.x-origin.x)||1;
    for(const side of [-1,1]){
      const foot=origin.clone().add(V(-dir*.25,0,side*.36));
      const foot2=origin.clone().add(V(dir*.43,0,side*.38));
      view.beam(name+'support'+side,foot,anchor.clone().add(V(0,0,side*.22)),.102,0x755235);
      view.beam(name+'brace'+side,foot2,anchor.clone().add(V(0,0,side*.23)),.086,0x58752d);
      const vine=view.tube(name+'vine'+side,[V(-.30,0,side*.34),V(-.35,.35,side*.25),V(.03,.92,side*.17),V(.32,1.05,side*.08)],
        .084,LEAF);
      vine.position.copy(origin);vine.scale.y=grow;
    }
    const armAngle=mix(-.90,.97,kick)-load*.29,tip=anchor.clone().add(V(Math.cos(armAngle)*dir*.91,Math.sin(armAngle)*.96,.035));
    view.beam(name+'arm',anchor.clone().add(V(-dir*.29,-.06,0)),tip,.105,0x81572e);
    view.beam(name+'tension',tip,origin.clone().add(V(dir*.48,0,.22)),.032,0x8ec751);
    const bucket=view.use(name+'cup',()=>new T.Mesh(new T.SphereGeometry(1,12,8,0,TAU,0,Math.PI*.62),
      new T.MeshStandardMaterial({color:0x689638,roughness:.64,side:T.DoubleSide})));
    bucket.position.copy(tip);bucket.rotation.set(Math.PI+armAngle,0,0);bucket.scale.set(.31,.16,.28);
    for(let k=0;k<4;k++){
      const a=k*TAU/4+age*(i%2?-4.7:5.4);
      const item=origin.clone().add(V(-dir*.68,Math.cos(a)*.28+.43,Math.sin(a)*.34));
      view.fruit(name+'pod'+k,item,.171*grow,a);
    }
    if(load>.29)view.fruit(name+'loaded',tip.clone().add(V(0,.12,0)),.24*grow,age*1.6);
    return tip;
  }
  summerFour(view,cast,s,t,density){
    const grown=melonEase(t/s.arm),assembly=1-melonEase((t-3.76)/.62);
    const rowZ=cast.rows.map(laneZ);
    for(let i=0;i<s.engines;i++){
      const side=i<3?1:-1,row=i%3,dir=cast.direction;
      const origin=V(cast.x-dir*(i<3?.78:2.1)+.19*row,.19,rowZ[row]+side*.32);
      origin.x=T.MathUtils.clamp(origin.x,cellX(0)-.65,cellX(RULES.cols-1)+.65);
      const land=V(cellX(((i*2+3)%(RULES.cols-1))+.5),.19,rowZ[row]);
      const volley=s.volleys.findIndex(end=>t<end+.12);
      const end=s.volleys[Math.max(0,volley)],start=end-.62+(i%3)*.055;
      const load=volley<0?0:1-melonEase((t-start+.11)/.24);
      const kick=volley<0?0:melonEase((t-start+.065)/.16)*(1-melonEase((t-start-.16)/.35));
      const tip=this.catapult(view,i,origin,land,grown*assembly,load,kick,t);
      const track=view.tube('supply'+i,[V(-1.21,.28,-.54),V(-.97,.55,-.36),V(-.44,.59,-.19),V(.05,.76,.03)],
        .064,0x517f36);
      track.position.copy(origin);track.scale.y=grown*assembly;track.scale.x=dir;
      for(let n=0;n<3;n++){
        const q=(t*.72+n/3)%1;
        const fruit=origin.clone().add(V(dir*mix(-1.22,-.36,q),.24+q*.33,mix(-.55,0,q)));
        view.fruit('supplyFruit'+i+'-'+n,fruit,.127*grown*assembly,t*6+n);
      }
      for(let wave=0;wave<s.volleys.length;wave++){
        const arrives=s.volleys[wave]+(i%3-1)*.042,throws=arrives-.65+(i%2)*.11;
        if(t<throws||t>=arrives+.40)continue;
        const shot=clamp((t-throws)/(arrives-throws)),a=tip.clone().add(V(0,.12,0));
        const path=airborne(a,land,shot,1.3+i*.23+wave*.25);
        if(shot<1){
          if(wave===1&&shot>.53){
            for(let f=0;f<3;f++)view.fruit('bombSplit'+i+'-'+f,path.clone().add(V((f-1)*(shot-.53),f*.16,(f-1)*(shot-.53)*1.57)),
              .27,shot*7+f,{piece:true,split:.23});
          }else view.fruit('bomb'+i,path,.29+wave*.096,shot*9*(i%2?-1:1),{split:wave===2?shot*.8:0});
        }else{
          const local=t-arrives;
          this.particles.scatter({x:land.x,lane:cast.rows[row],id:cast.id,index:wave*17+i,kind:cast.kind,size:.82+wave*.23},local,density*.42);
          view.ground('impact'+i+'-'+wave,land,1.40,1.02,local,(1-local/.40)*.58,false,.72,i);
        }
      }
    }
    const squash=clamp((t-s.roll)/(s.jump-s.roll)),jump=clamp((t-s.jump)/(s.finish-s.jump));
    if(t>=s.roll&&t<s.finish)for(let r=0;r<3;r++){
      const near=cellX(cast.direction>0?0:RULES.cols-1)+cast.direction*.45;
      const far=cellX(cast.direction>0?RULES.cols-1:0)-cast.direction*.42;
      const at=V(mix(near,far,squash),.48+Math.sin(jump*Math.PI)*(1.27+r*.14),rowZ[r]);
      const follow=jump>0?0:.7;
      view.fruit('crusher'+r,at,.47+.21*squash,t*13,{split:.92*squash,stretch:1-.10*Math.cos(t*29)*follow});
      view.ground('rollingJuice'+r,at,1.44,.77,t,.63,false,.67,r*3);
    }
    if(t>=s.finish)for(let r=0;r<3;r++){
      const x=cellX(cast.direction>0?RULES.cols-1:0)-cast.direction*.42,age=t-s.finish;
      this.particles.scatter({x,lane:cast.rows[r],id:cast.id,index:r,kind:cast.kind,size:2.17},age,density*.83);
      view.ground('catapultFinal'+r,V(x,.15,rowZ[r]),2.4,1.56,age,.72*(1-age/.4),false,.88,r+13);
    }
  }
  winterFour(view,cast,s,t,density){
    const grown=melonEase(t/s.arm),crack=melonEase((t-s.breakAt)/(s.finish-s.breakAt)),rays=[];
    for(let i=0;i<s.pillars;i++){
      const row=i%3,slide=(Math.floor(i/3)+.56)/4;
      const at=trackPoint(cast,row,slide);
      at.z+=(i%2?-1:1)*(.75+rand(i)*.22);
      at.y=(.28+rand(i+2)*.79)*grown-crack*.50;
      view.crystal('pylon'+i,at,V(.32+rand(i+9)*.18,(.91+rand(i+3)*.60)*grown,.36),
        i*.56+crack*.70,.83*(1-crack*.66),crack*.86,i);
      if(t>s.storm&&t<s.finish){
        const mirror=at.clone().add(V(.16,1.36*grown,0));
        const move=mirror.clone().add(V(Math.sin(i)*1.2,.30,-.76));
        view.crystal('mirror'+i,mirror,V(.46,.36,.14),i*.56,.77*(1-crack),.18,i);
        seg(rays,mirror,move);seg(rays,move,trackPoint(cast,(row+1)%3,slide));
      }
    }
    view.line('mirrorRays',rays,0x87d5fb,.47*(1-crack));
    for(let i=0;i<s.trains;i++){
      for(const side of [-1,1]){
        const rail=view.tube('rail'+i+'-'+side,Array.from({length:19},(_,n)=>trackPoint(cast,i,n/18).add(V(0,0,side*.17))),
          .055,side<0?0x65cafa:0xa8eaff,true,52);
        rail.position.y=-crack*(.81+i*.23);rail.rotation.z=crack*(i-1)*.095;
        rail.geometry.setDrawRange(0,Math.round(52*grown)*6*6);rail.material.opacity=.75*(1-crack*.88);
      }
      const start=s.releases[i],impact=s.contacts[i];
      for(let car=0;car<5;car++){
        const p=(t-start-car*.066)/(impact-start);
        if(p<=0||p>=1.22)continue;
        const at=trackPoint(cast,i,clamp(p),clamp((p-.91)*4));
        if(car===0){
          const load=1-melonEase(p/.19);
          at.lerp(home(cast),load);
          at.y+=Math.sin(Math.PI*clamp(p/.21))*.36;
          view.fruit('locomotive'+i,at,.39,t*10,{winter:true,split:.53});
        }
        else view.crystal('train'+i+'car'+car,at,V(.29,.50,.30),Math.PI*.54+i*.15,.92,.24,car+i*10);
        this.particles.draw('glow',at.clone().add(V(-.23,.12,0)),.14,t*7,1.2,1.59,.74,ICE);
      }
      const storm=melonEase((t-s.storm-i*.08)/.32)*(1-crack*.79);
      if(storm>0){
        const x=mix(cast.x,cellX(cast.direction>0?RULES.cols-1:0),.54+i*.08);
        this.vortex(view,'storm'+i,V(x,Y,laneZ(cast.rows[i])),1.2,1.69,t,storm,density,1+i*13);
      }
      if(crack>.03){
        const at=trackPoint(cast,i,.78,crack);at.y=Math.max(.10,at.y);
        view.crystal('brokenEngine'+i,at,V(.65,.75,.53),t*i+crack*3,.91*(1-crack*.89),crack,18+i);
        const ar=t-s.breakAt;
        this.particles.scatter({x:at.x,lane:cast.rows[i],id:cast.id,index:i,kind:cast.kind,size:1.79},ar,density*.84);
        view.ground('trackFissure'+i,at,2.1,1.61,ar,.66*(1-crack*.52),true,crack,i*7);
      }
    }
  }
  vortex(view,key,at,r,h,t,strength,density,seed){
    const lines=[];
    for(let i=0;i<Math.ceil(52*density);i++){
      const f=(i*.061+t*.36+seed)%1,a=i*2.399963+f*3*Math.PI+t*5;
      const width=r*(.34+f*.91),pt=at.clone().add(V(Math.cos(a)*width,f*h,Math.sin(a)*width));
      const tail=pt.clone().add(V(Math.sin(a)*.32,.09,-Math.cos(a)*.32));
      seg(lines,pt,tail);
      this.particles.draw(i%3===0?'ice':'snow',pt,.10*strength*(.5+.5*Math.sin(f*Math.PI)),a,1.27,1,.89);
    }
    view.line(key+'swirl',lines,PURPLE,strength*.39);
    view.ground(key+'floor',at,r*1.65,r*1.46,t,strength*.64,true,.60,seed%17);
    const mist=view.glow(key+'mist',at.clone().add(V(0,.64,0)),r*2.7,ICE,strength*.27);
    mist.scale.y*=.69;
  }
  canopy(i,t){
    const a=i*2.399963+t*(i%2?.24:-.31),r=1.62+rand(i+4)*4.43;
    return V(C+Math.cos(a)*r,.76+(i%4)*.63+rand(i)*.32+Math.sin(t*1.64+i)*.17,Math.sin(a)*r*.59-.77);
  }
  summerFinale(view,rite,s,age,t,density){
    const sprout=melonEase(age/s.birth),growth=melonEase((t-s.birth)/(s.rain-s.birth));
    const open=melonEase((t-s.fold)/(s.hold-s.fold)),fade=1-melonEase((age-s.rest)/(s.duration-s.rest));
    const launch=clamp((age-s.release)/(s.verdict-s.release)),ending=melonEase((age-s.verdict)/.71);
    const lift=open*fade;
    const origin=home(rite).setY(.17),top=V(C,2.04,-1.23);
    view.ground('sunRoots',origin,7.7,5.1,t,sprout*fade*.49,false,.75,2);
    const sun=view.glow('summerLight',V(C,2.84,-3.36),9.5,GOLD,sprout*fade*.42);
    sun.scale.y*=.32;
    const vines=s.vines;
    for(let i=0;i<vines;i++){
      const a=i*TAU/vines,front=Math.max(0,Math.sin(a));
      const far=V(C+Math.cos(a)*6.64,1.24+(i%3)*.61,Math.sin(a)*(front>0?2.51:3.1)-1.18);
      const points=Array.from({length:11},(_,j)=>{
        const f=j/10,w=Math.sin(f*Math.PI);
        return origin.clone().lerp(far,f).add(V(Math.sin(f*5.2+i)*w*.82,w*(1.05+i%3*.38),Math.cos(f*5+i)*w*.61));
      });
      const vine=view.tube('vineArch'+i,points,.071+(i%3)*.024,i%2?LEAF:0x687b2d,false,40);
      vine.geometry.setDrawRange(0,Math.ceil(sprout*fade*40)*36);
      vine.scale.set(1,1+.045*Math.sin(t*5.+i)+lift*(.31+.36*front),1-lift*(.16+.21*front));
      vine.position.copy(origin).sub(origin.clone().multiply(vine.scale));
      if(growth>.02)for(let j=1;j<5;j++){
        const p=points[j*2].clone().multiply(vine.scale).add(vine.position).add(V(0,-.18*growth,0));
        this.particles.draw('leaf',p,.17*growth*fade*(1-.52*launch),i+j+t*.69,1.9,1.7,1,GREEN);
      }
    }
    if(growth>.01){
      const core=top.clone();
      if(open<.87)view.fruit('centralMelon',core,.32*Math.cbrt(s.giantVolume)*growth*(1-open*.52)*fade,t*.45,{split:open*.92});
      if(open>.04){
        const r=(.49+open*.81)*(1-ending*.77);
        const flesh=view.use('ripeCore',()=>new T.Mesh(new T.SphereGeometry(1,26,18),new T.MeshPhysicalMaterial({
          color:0xde3953,roughness:.27,clearcoat:.64,transparent:true,depthWrite:false
        })));
        flesh.position.copy(core);flesh.scale.setScalar(.47*growth*(1-ending*.74));flesh.material.opacity=open*fade*.89;
        view.glow('pulpLight',core,2.4+r,GOLD,open*fade*.44*(1-ending));
        for(let i=0;i<8;i++){
          const a=i*TAU/8+t*.14,move=launch*(1-ending);
          const loc=core.clone().add(V(Math.cos(a)*(r+move*4.9),Math.sin(a*.5)*.56+move*.73,Math.sin(a)*(r*.61+move*2.8)));
          view.fruit('petal'+i,loc,.71*growth*open*fade*(1-.33*ending),a+launch*7,{piece:true});
        }
      }
    }
    for(let i=0;i<s.falling;i++){
      const formed=melonEase((t-s.birth-(i%7)*.096)/.81),at=this.canopy(i,t);
      const lastBatch=finalMelon(i),launchAt=s.release+(i%6)*.047;
      const impactAt=lastBatch?s.verdict:s.verdict-.17-rand(i+12)*.15;
      const {x,lane,radius}=summerLanding(i),location=V(x,Y+radius*.81,laneZ(lane));
      if(i<s.grove&&formed>.02&&age<launchAt){
        const pos=at.clone();pos.y-=formed*.18;pos.lerp(this.canopy(i,s.hold).add(V(0,.32,0)),open*.73);
        view.fruit('canopyFruit'+i,pos,(.174+(i%5)*.032)*formed*fade,t*.84+i,{split:open*.50});
      }
      if(age>=s.rain&&age<s.fold+.27&&i%2===0){
        const start=s.rain+(i%8)*.13,finish=start+.54+rand(i+3)*.27,p=(t-start)/(finish-start);
        if(p>=0&&p<1){
          const loc=airborne(this.canopy(i,start),location.clone().setY(.27),p,.41+(i%4)*.26);
          if(i%3===1&&p>.52){
            for(let j=0;j<3;j++)view.fruit('rainShred'+i+'-'+j,loc.clone().add(V((j-1)*(p-.52),0,(j-1)*(p-.52)*1.45)),
              .18,p*8+j,{piece:true});
          }else view.fruit('rainFruit'+i,loc,.19+(i%5)*.045,p*8,{split:clamp((p-.59)*2)});
        }else if(p>=1&&t<finish+.47){
          this.particles.scatter({id:rite.id,x,lane,index:i,kind:rite.kind,size:.68},
            t-finish,density*.37);
        }
      }
      if(age<launchAt)continue;
      if(age<impactAt-1e-8){
        const p=clamp((age-launchAt)/(impactAt-launchAt));
        const sky=this.canopy(i,s.hold);sky.y+=.27;
        const height=.81+rand(i+7)*.83,at=airborne(sky,location,p**1.34,height);
        const compression=melonEase((p-.90)/.10);
        view.fruit('fallingFruit'+i,at,radius,p*(8+i%7),{split:p*.79,stretch:1-compression*.19});
        if(lastBatch&&p>.56){
          const close=melonEase((p-.56)/.44);
          view.ground('fallingShadow'+i,location,.39+close*.38,.33+close*.30,t,.32*close,false,.63,i);
        }
        for(let j=0;j<Math.ceil(6*density);j++){
          const q=Math.max(0,p-.036*(j+1));
          this.particles.draw('glow',airborne(sky,location,q**1.34,height),.063*(1-j/8),i+j,2.2,1,.78,i%2?GREEN:GOLD);
        }
      }else if(!lastBatch&&age<impactAt+.47){
        this.particles.scatter({id:rite.id,x,lane,index:i,kind:rite.kind,
          size:1.04+rand(i+33)*.89},Math.max(0,age-impactAt),density*.32);
      }
    }
    const seeds=Math.ceil(s.seeds*density);
    for(let i=0;i<seeds;i++){
      const a=i*2.399963+t*.38,q=(i*.081+t*.79)%1,reach=(.41+rand(i)*6.91)*open;
      if(open>.01&&launch<1){
        const fall=launch**1.75*(.59+rand(i+17)*1.5);
        const loc=top.clone().add(V(Math.cos(a)*q*reach,Math.sin(q*3.14)*.73-fall,Math.sin(a)*q*reach*.68));
        const color=i%4===0?GOLD:0x34251e;
        this.particles.draw('seed',loc,(.037+rand(i+9)*.048)*open*fade*(1-launch*.86),a+t*4,2.0,.76,1,color);
      }
    }
    const cloudFade=melonEase((age-s.verdict-.21)/.36)*fade;
    if(cloudFade>.001){
      for(let i=0;i<12;i++){
        const a=i*2.399963,at=V(C+Math.cos(a)*ending*(1.52+rand(i)*6.11),.46+ending*(.92+rand(i+5)*1.64),
          Math.sin(a)*ending*3.5);
        const cloud=view.glow('fruitCloud'+i,at,(1+ending)*2.0,i%3?RED:GREEN,.22*cloudFade*(1-ending*.55));
        cloud.scale.y*=.69;
        this.particles.draw('leaf',at.clone().add(V(.13,.57,0)),.19*fade,a+t*8,2,1,.86);
      }
    }
  }
  winterFinale(view,rite,s,age,t,density){
    const cold=melonEase(age/s.birth),growth=melonEase((t-s.birth)/(s.rain-s.birth));
    const locked=melonEase((t-s.fold)/(s.hold-s.fold)),fade=1-melonEase((age-s.rest)/(s.duration-s.rest));
    const propagation=clamp((age-s.impact)/(s.verdict-s.impact)),fault=melonEase(propagation);
    const breakage=melonEase((age-s.verdict)/.66);
    const origin=home(rite),crown=V(C,2.16,-1.09),rocklines=[],terrain=[];
    const throwPoint=name=>{
      const p=this.throwOrigin(view,name,rite.source,rite.kind,{x:origin.x,y:origin.y,lane:rite.lane});
      return V(p.x,p.y,laneZ(p.lane));
    };
    const driftTime=t<s.fold?t:s.fold+(s.hold-s.fold)*(1-(1-clamp((t-s.fold)/(s.hold-s.fold)))**2)+breakage*.61;
    view.ground('coldField',V(C,Y,0),7.86,5.85,t,cold*fade*.64,true,.33+locked*.59,1);
    for(let i=0;i<3;i++)view.aurora('aurora'+i,V(C,2.25+i*.27,-4.15+i*.41),7.83-i*.8,.56+i*.12,
      driftTime*(i%2?-.77:1)+breakage*9,(.18+growth*.32)*(1-breakage*.49)*fade,i%2?PURPLE:ICE);
    if(age>=s.birth&&age<s.birth+.65){
      const p=clamp((age-s.birth)/.65);
      const molding=airborne(throwPoint('coldBirth'),crown,p,.64);
      view.fruit('winterCoreCast',molding,.32+.12*p,p*7,{winter:true,split:p*.48});
    }
    if(growth>.015){
      const at=crown.clone().add(V(0,-breakage*.67,breakage*.12));
      view.fruit('iceWorldFruit',at,.94*growth*(1-breakage*.83),driftTime*.63,{winter:true,split:.13+fault*.87,fade:fade*(1-breakage*.66)});
      view.prism('iceWorldHeart',at.clone().add(V(.04,.02,.21)),V(.89,.68,.63).multiplyScalar(growth*(1-breakage*.88)),
        driftTime*.38,fade*.80*(1-breakage*.83),density===1);
      view.glow('iceWorldUnderlight',at.clone().add(V(0,-.6,.14)),2.6*growth,ICE,.39*fade*(1-breakage));
    }
    for(let i=0;i<s.pillars;i++){
      const a=i*TAU/s.pillars,outer=V(C+Math.cos(a)*6.53,.3+rand(i)*.46,Math.sin(a)*3.59-.43);
      const p=melonEase((t-s.birth-i%6*.082)/.65),scale=p*fade;
      if(scale<=.003)continue;
      const high=.62+rand(i+4)*1.41,drop=breakage*(.30+rand(i+43)*1.36);
      const peak=outer.clone().add(V(Math.cos(a)*drop,p*high-drop,Math.sin(a)*drop));
      const near=outer.z>0?.32:.86;
      view.crystal('glacierPillar'+i,peak,V(.58+rand(i)*.65,high*scale,.55+rand(i+13)*.31),a+drop*.82,scale*near,fault,i);
      const plume=peak.clone().add(V(0,high*.73,0)),foot=outer.clone().setY(Y);
      if(i%2===0){
        const height=plume.y-foot.y;
        const sheet=view.use('cascade'+i,()=>fieldMesh(new T.CylinderGeometry(.10,.38,1,11,1,true),FLOW,{color:ICE}));
        sheet.position.copy(foot).lerp(plume,.5);sheet.scale.set(.94,height,1.09);
        sheet.rotation.z=.24*Math.cos(a)+drop*.33;
        sheet.material.uniforms.alpha.value=scale*(.31-fault*.17);
        sheet.material.uniforms.t.value=driftTime-breakage*.86;
      }
      if(fault>.02)branch(rocklines,crown,peak,222+i,fault);
      if(fault>.12)branch(terrain,V(C,Y+.014,0),foot.clone().setY(Y+.012),310+i,fault);
    }
    for(let i=0;i<s.islands;i++){
      const a=i*2.399963+driftTime*.27,r=2.18+rand(i+15)*3.39,y=.83+(i%4)*.55+rand(i)*.37;
      const ground=V(C+Math.cos(a)*r,y,Math.sin(a)*r*.55-.28);
      const drift=breakage*(1.13+rand(i+3)*2.57);
      ground.y=Math.max(.18,ground.y-drift);
      ground.x+=Math.cos(a)*drift*.67;
      const p=melonEase((t-s.birth-(i%6)*.09)/.79)*fade;
      if(p>.01)view.crystal('iceIsland'+i,ground,V(.51+rand(i+9)*.56,.22+p*.48,.58),a-i*.29+drift*1.7,
        p*(ground.z>0?.38:.63),fault*.57,i+29);
    }
    if(age>=s.rain&&age<s.verdict)for(let i=0;i<3;i++){
      const angle=i*TAU/3+.83,p=melonEase((t-s.rain-i*.09)/.56)*(1-fault*.55);
      this.vortex(view,'blizzard'+i,V(C+Math.cos(angle)*3.08,Y,Math.sin(angle)*2.12),1.33,1.76,driftTime,p*(1-locked*.45),density,i+7);
    }
    if(growth>.04){
      const flake=view.use('skySnowflake',()=>new T.Mesh(snowflake(),luminous(ICE,.65)));
      flake.position.copy(crown).add(V(0,.80+breakage*1.12,-.37));
      flake.scale.setScalar(1.18*growth*fade*(1-breakage*.72));
      flake.quaternion.copy(this.world.camera.quaternion);flake.rotateZ(-driftTime*.62);
      flake.material.opacity=.46*fade*(1-breakage);
      for(let i=0;i<8;i++){
        const start=s.rain+i*.235,q=clamp((driftTime-start)/.93);
        if(driftTime<start||q>.99)continue;
        const a=i*2.399963,power=.34+rand(i+14)*.19;
        const loc=V(C+Math.cos(a)*(3.64-q*.57),.36+2.90*(1-q*q),Math.sin(a)*2.72);
        view.crystal('fallingIcicle'+i,loc,V(power,.76+power,.38),Math.PI+a*.14,.82*fade,.18+fault*.47,i+55);
      }
    }
    if(locked>.01){
      const shell=view.use('glacierDome',()=>surface(new T.SphereGeometry(1,40,16,0,TAU,0,Math.PI/2),true,BLUE));
      shell.position.set(C,Y+breakage*.28,0);
      shell.scale.set(7.15*(1+breakage*.18),2.87*(1-breakage*.53),4.79*(1+breakage*.14));shell.rotation.z=breakage*.11;
      shell.renderOrder=-3;
      shell.material.uniforms.alpha.value=locked*(1-breakage)*.25*fade;
      shell.material.uniforms.split.value=fault*.38;
      shell.material.uniforms.thick.value=.33;
      for(let i=0;i<7;i++){
        const a=i*TAU/7,at=V(C+Math.cos(a)*4.64,Y+breakage*.075,Math.sin(a)*3.24);
        view.ground('glacialLayer'+i,at,2.36+locked*.61,1.69+locked*.31,t,locked*fade*(.40-breakage*.20),true,.62,i*3+3);
      }
    }
    if(age>=s.release&&age<s.impact){
      const release=throwPoint('coldCore'),p=clamp((age-s.release)/(s.impact-s.release)),shot=airborne(release,crown,p,1.14);
      view.fruit('lastIceFruit',shot,.44,p*8,{winter:true,split:.36+.52*p});
      for(let n=1;n<Math.ceil(13*density);n++)this.particles.draw('ice',
        airborne(release,crown,Math.max(0,p-.027*n),1.14),.087-n*.004,n+p*9,1.7);
    }
    if(propagation>0){
      view.line('glacierFaults',rocklines,ICE,fade*fault*(.32-breakage*.22));
      view.line('terrainFaults',terrain,ICE,fade*fault*(.30-breakage*.18));
      view.glow('impactRadiance',crown,1.37+fault*.54,WHITE,fade*fault*(.32-breakage*.22));
      this.glacierCracks(view,rite,crown,propagation,breakage,fade);
    }
    const total=Math.ceil(s.crystals*density*(1-locked*.28));
    for(let i=0;i<total;i++){
      const a=i*2.399963+driftTime*.72,p=(rand(i)+driftTime*(.22+rand(i+13)*.65))%1,r=1.11+rand(i+29)*5.63;
      const reach=r+breakage*(.86+rand(i+3)*2.31),height=.34+p*(1.37+rand(i+6)*2.46);
      const at=V(C+Math.cos(a)*reach,height+breakage*Math.sin(a)*.34,Math.sin(a)*reach*.65);
      this.particles.draw(i%4===0?'ice':i%4===1?'glow':'snow',at, (.042+rand(i+5)*.063)*growth*fade,a+driftTime*5,1.46,1,.84,
        i%4===1?ICE:i%5===0?PURPLE:WHITE);
    }
    if(breakage>.01)for(let i=0;i<8;i++){
      const a=i*2.399963,at=V(C+Math.cos(a)*(1.62+breakage*5.14),.52+breakage*(.36+i%3*.27),Math.sin(a)*3.41*breakage);
      const cloud=view.glow('snowCloud'+i,at,2.9+breakage*1.17,WHITE,fade*(1-breakage*.43)*.32);
      cloud.scale.y*=.48;
    }
  }
  glacierCracks(view,rite,crown,progress,breakage,fade){
    const terrain=[],frozen=[],hub=V(C,Y+.034,-.32);
    const span=Math.hypot((RULES.cols-1)*RULES.cell*.5,(RULES.lanes-1)*RULES.laneGap*.5);
    const opacity=fade*(1-breakage*.84);
    const coreTip=traceIceCrack(terrain,crown,hub,7,clamp(progress/.23),.15);
    if(progress<.23)view.glow('coreCrackTip',coreTip,.49,WHITE,opacity*.72);
    const contactPoints=view.iceContactPoints??=new Map();
    for(const mark of rite.targets){
      const foot=V(mark.x,Y+.035,laneZ(mark.lane));
      const distance=clamp(foot.distanceTo(hub)/span);
      const start=.19+distance*.17,arrival=.54+distance*.26;
      const groundProgress=clamp((progress-start)/(arrival-start));
      if(groundProgress<=0)continue;
      const tip=traceIceCrack(terrain,hub,foot,mark.id,groundProgress,.43+distance*.19);
      if(groundProgress<1){
        view.glow('groundCrackTip'+mark.id,tip,.35,ICE,.48*opacity);
        continue;
      }
      const actor=this.world.actors.entries.get(mark.id);
      if(!rite.resolved&&actor?.sprite.visible){
        const sprite=actor.sprite,bounds=spriteSilhouetteBounds(sprite)??{left:.25,right:.75,bottom:0,top:1};
        const mid=(bounds.left+bounds.right)*.5-.5,height=bounds.top-bounds.bottom;
        const base=sprite.localToWorld(V(mid,bounds.bottom+height*.12,.10));
        const top=sprite.localToWorld(V(mid+(bounds.right-bounds.left)*.12,bounds.top-height*.07,.10));
        contactPoints.set(mark.id,{base,top});
      }
      const {base,top}=contactPoints.get(mark.id)??{base:foot.clone().add(V(0,.08,.1)),top:foot.clone().add(V(.065,.83,.19))};
      const body=clamp((progress-arrival)/(1-arrival));
      seg(frozen,foot,foot.clone().lerp(base,clamp(body*4)));
      const trace=traceIceCrack(frozen,base,top,mark.id+41,clamp((body-.18)/.82),.21);
      if(body>0)view.glow('iceCrackTip'+mark.id,trace,.36+.13*body,WHITE,opacity*(.34+.26*body));
    }
    view.line('fractureTravel',terrain,0x91e9ff,opacity*.73,24*RULES.cols*RULES.lanes+24);
    view.line('iceSculptureCracks',frozen,WHITE,opacity*.92,24*RULES.cols*RULES.lanes).renderOrder=16;
  }
  markActors(view,rite,s,age,t){
    const winter=winterOf(rite),chill=melonEase((t-s.rain)/(s.fold-s.rain)),intro=melonEase(age/.48);
    const cracks=[];
    if(winter){
      const owner=this.world.actors.entries.get(rite.source);
      if(owner?.sprite.visible)this.iceLayer(rite.id+'-caster',owner,intro*.36);
    }
    for(const mark of rite.targets){
      const actor=this.world.actors.entries.get(mark.id);
      if(!actor?.sprite.visible)continue;
      const at=V(mark.x,Y,laneZ(mark.lane));
      view.ground('mark'+mark.id,at,.48+chill*.14,.39+chill*.19,t,intro*(.57+chill*.18),winter,.72,mark.id%17);
      const wobble=Math.sin(t*(age<s.fold?20:6)+mark.id)*(1-chill*.78)*(age>=s.rain?.015:0);
      actor.root.position.x+=wobble;
      if(winter&&chill>.03){
        this.iceLayer(rite.id+'-'+mark.id,actor,chill*.53);
        for(let i=0;i<3;i++){
          const a=i*TAU/3+mark.id,base=at.clone().add(V(Math.cos(a)*.29,.07+chill*.24,Math.sin(a)*.21));
          view.crystal('sculpture'+mark.id+'-'+i,base,V(.18+chill*.18,.18+chill*.43,.19),a*.14,
            chill*.39,.04+.17*chill,mark.id+i);
        }
      }else if(!winter&&age>=s.rain&&(Math.sin(t*12+mark.id)>.43||age>=s.release)){
        const from=at.clone().add(V(-.13,.70,.18)),to=at.clone().add(V(.16,.28,.26));
        branch(cracks,from,to,mark.id,Math.min(1,.22+chill));
      }
    }
    if(cracks.length)view.line('fruitPressureCracks',cracks,GOLD,.39);
  }
  iceLayer(key,actor,strength){
    if(!this.iceActors.has(key)){
      const layer=new T.Group();this.iceActors.set(key,layer);actor.root.add(layer);
    }
    this.usedIce.add(key);
    syncIceSurface(this.iceActors.get(key),actor,strength);
  }
  rite(view,rite,age,density){
    const s=MELON_STARS[rite.kind][4],winter=winterOf(rite);
    if(age>=s.duration){
      const wake=rite.afterglow;
      if(wake){
        const elapsed=age-s.duration,alpha=(1-melonEase(elapsed/s.afterglow))*.36;
        view.ground('afterglow',V(C,Y,0),7.75,5.62,elapsed,alpha,true,.62,6);
        view.aurora('afterglowAurora',V(C,1.74,-4.08),7.15,.43,elapsed,alpha*.89,PURPLE);
      }
      return;
    }
    const count=age<s.hold?age:age<s.release?s.hold:s.hold+(age-s.release)*.62;
    const finale=melonEase((age-s.verdict)/.45),decay=1-melonEase((age-s.rest)/(s.duration-s.rest));
    this.screen={alpha:melonEase(age/.94)*decay*(winter?.55:.48),winter:Number(winter),
      pulse:Math.sin(Math.PI*finale)*.73};
    if(winter)this.winterFinale(view,rite,s,age,count,density);
    else this.summerFinale(view,rite,s,age,count,density);
    if(!rite.resolved)this.markActors(view,rite,s,age,count);
  }
  update(b){
    this.live=new Set();this.usedIce=new Set();this.screen=null;this.particles.reset();
    const density=this.world.reduced||this.world.quality==='still'?.30:this.world.quality==='light'?.57:1;
    for(const shot of b.projectiles)if(shot.mode==='almanacArc'&&MELON_PLANTS.includes(shot.kind)){
      this.basicShot(this.stage('basic'+shot.id),shot);
    }
    for(const u of b.units){
      const cast=u.skill;
      if(!MELON_PLANTS.includes(cast?.kind)||cast.star===5)continue;
      const age=b.time-cast.start,view=this.stage('cast'+cast.id),s=MELON_STARS[cast.kind][cast.star-1];
      if(cast.star<4)this.flights(view,cast,age,density);
      else if(winterOf(cast))this.winterFour(view,cast,s,age,density);
      else this.summerFour(view,cast,s,age,density);
    }
    for(const rite of b.melonRites??[])if(!rite.cancelled)this.rite(this.stage('rite'+rite.id),rite,b.time-rite.start,density);
    for(const [key,e] of this.impacts){
      const age=b.time-e.at;
      if(age>1.32){this.impacts.delete(key);continue;}
      if(age>=0)this.drawImpact(this.stage('impact'+key),e,age,density*(e.style==='verdict'?.54:1));
    }
    this.shards=updateStageFragments(this.shards,b.time);this.bursts.update(b.time,this.world.reduced);
    for(const [key,view] of this.stages)if(!this.live.has(key)){view.dispose();this.stages.delete(key);}
    for(const [key,layer] of this.iceActors)if(!this.usedIce.has(key)){releaseStage(layer);this.iceActors.delete(key);}
    this.particles.flush();
  }
  renderScreen(){
    if(!this.screen)return;
    this.grade??=screenGrade();
    const {mesh,scene,camera}=this.grade,renderer=this.world.renderer,autoClear=renderer.autoClear;
    for(const key of ['alpha','winter','pulse'])mesh.material.uniforms[key].value=this.screen[key];
    renderer.autoClear=false;
    try{renderer.render(scene,camera);}finally{renderer.autoClear=autoClear;}
  }
  clear(){
    for(const view of this.stages.values())view.dispose();
    for(const layer of this.iceActors.values())releaseStage(layer);
    for(const shard of this.shards)releaseStage(shard.root);
    this.stages.clear();this.iceActors.clear();this.impacts.clear();
    this.shards=[];this.screen=null;this.particles.reset();this.bursts.clear();
  }
  dispose(){
    this.clear();this.particles.dispose();this.bursts.dispose();
    if(this.grade)releaseStage(this.grade.scene);
  }
}
