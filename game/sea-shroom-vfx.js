import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {SEA_SHROOM} from './plant-skill-projectiles.js';
import {SEA_CENTER,SEA_LEFT,SEA_RIGHT,SEA_STARS,seaEase,seaVisualPose} from './sea-shroom-skill.js';
import {TAU,StageBursts,column,fieldMesh,luminous,releaseStage} from './stage-effects.js';
import {waterGlobe} from './water-vfx.js';
import {makeGlow,ring} from './visuals.js';

const BLUE=0x237fe5,ICE=0xabedff,GOLD=0xffd98a,INDIGO=0x625bf2;
const MID=(RULES.lanes-1)/2;
const p=(x,y,z)=>new T.Vector3(x,y,z),UP=p(0,1,0);
const lerp=T.MathUtils.lerp;
const clamp=t=>T.MathUtils.clamp(t,0,1);
const rand=n=>.5+.5*Math.sin(n*91.371+31.7);
const clip=action=>`completed-${SEA_SHROOM}-${action}`;

const OCEAN=`void main(){
  vec2 v=(q-.5)*2.;float r=length(v),a=atan(v.y,v.x);
  float edge=pow(pow(abs(v.x),6.)+pow(abs(v.y),6.),.16667);
  float rim=1.-smoothstep(.68,.99,edge+sin(a*9.+t)*.027);
  float waves=.5+.5*sin(r*51.+sin(a*6.+t*2.)*2.-t*10.);
  float whirl=pow(.5+.5*sin(a*5.+r*19.+t*9.),9.);
  float interference=pow(.5+.5*sin(v.x*48.+t*3.+sin(v.y*31.-t*5.)*2.),8.);
  vec3 color=mix(tint,vec3(.32,.78,.97),waves*.28+whirl*.55+interference*.14);
  gl_FragColor=vec4(color,alpha*rim*(.52+waves*.20+whirl*.24));}`;
const WAVE=`void main(){
  float froth=pow(.5+.5*sin(q.x*216.+q.y*31.+t*29.+sin(q.x*69.+t*12.)*3.),7.);
  float curtain=.5+.5*sin(q.y*84.-t*11.+sin(q.x*54.+t*3.)*2.);
  float crest=pow(q.y,7.);
  vec3 color=mix(tint,vec3(.83,.97,1.),clamp(crest*.99+froth*(.17+q.y*.34)+curtain*.17,0.,1.));
  float sides=smoothstep(0.,.10,q.x)*smoothstep(0.,.10,1.-q.x);
  gl_FragColor=vec4(color,alpha*sides*(.79+crest*.21));}`;
const BELL=`void main(){
  float veins=pow(.5+.5*cos(q.x*125.66+sin(q.y*23.+t*1.6)*.46),8.);
  float rim=exp(-abs(q.y-.48)*25.),arc=sin(q.y*3.14159);
  float turn=.66+.34*sin(q.x*6.28318+t*.75);
  vec3 skin=mix(tint,vec3(.54,.88,.98),rim*.62+veins*arc*.24+turn*.15);
  gl_FragColor=vec4(skin,alpha*(.48+rim*.40+veins*arc*.10));}`;
const STREAM=`void main(){
  float cords=pow(.5+.5*sin(q.x*43.98+q.y*48.-t*31.),7.);
  float rings=pow(.5+.5*sin(q.x*18.85-q.y*33.+t*19.),5.);
  vec3 color=mix(tint,vec3(.84,.98,1.),.31+.55*cords+.13*rings);
  gl_FragColor=vec4(color,alpha*(.40+.51*rings+.32*cords));}`;
const PRESSURE=`void main(){
  float streak=pow(.5+.5*sin(q.x*37.7+q.y*44.-t*24.),5.);
  float tip=smoothstep(0.,.18,q.y)*smoothstep(0.,.085,1.-q.y);
  gl_FragColor=vec4(mix(tint,vec3(.67,.90,.98),streak*.71),alpha*tip*(.16+streak*.42));}`;
const TRENCH=`void main(){
  vec2 v=q-.5;
  float bent=v.x+sin(v.y*23.)*.045+sin(v.y*63.)*.017;
  float edge=(1.-smoothstep(.33,.49,abs(v.y)));
  float dark=1.-smoothstep(.06,.16,abs(bent));
  float electric=exp(-abs(abs(bent)-.124)*62.)*(.49+.51*sin(v.y*71.-t*17.));
  gl_FragColor=vec4(mix(vec3(.002,.005,.013),vec3(.28,.75,1.),electric),edge*max(dark,electric)*alpha);}`;
const SHADOW=`void main(){
  vec2 v=(q-.5)*2.;float r=length(v);
  float edge=1.-smoothstep(.27,.98,r);
  float ribs=.82+.18*sin(atan(v.y,v.x)*6.+r*18.-t*1.9);
  gl_FragColor=vec4(.006,.025,.084,alpha*edge*ribs);}`;
const MAW_FOAM=`void main(){
  vec2 v=(q-.5)*2.;float a=atan(v.y,v.x),r=length(v);
  r+=.08*sin(a*7.+t*.83)+.054*cos(a*11.-t);
  float edge=1.-smoothstep(.41,.96,r);
  float spiral=pow(.5+.5*sin(a*4.+r*27.-t*10.),7.);
  float flecks=pow(.5+.5*cos(v.x*87.+sin(v.y*36.+t*6.)*4.),9.);
  gl_FragColor=vec4(mix(tint,vec3(.45,.81,.95),spiral*.64),edge*alpha*(.09+spiral*.43+flecks*.18));}`;

function waveShape(){
  const geometry=new T.PlaneGeometry(1,1,32,17),pos=geometry.attributes.position,uv=geometry.attributes.uv;
  for(let i=0;i<pos.count;i++){
    const u=uv.getX(i),v=uv.getY(i);
    pos.setXYZ(i,1.68*Math.sin(v*Math.PI*.89)-.54*(1-v)**2+.27*Math.sin(u*TAU*2+v)*v,
      Math.sin(v*Math.PI*.51)*(.84+.13*Math.sin(u*TAU*3)),u-.5);
  }
  pos.needsUpdate=true;geometry.computeBoundingSphere();
  return fieldMesh(geometry,WAVE,{color:0x145d9f,blending:T.NormalBlending});
}

function tune(node,time,alpha){
  node.material.uniforms.t.value=time;
  node.material.uniforms.alpha.value=alpha;
  return node;
}

class SeaStage{
  nodes=new Map();
  constructor(world){
    this.world=world;
    this.group=new T.Group();
    world.scene.add(this.group);
  }
  reset(){for(const node of this.nodes.values())node.visible=false;}
  item(key,make,bloom=false){
    if(!this.nodes.has(key)){
      const node=make();this.nodes.set(key,node);this.group.add(node);
      if(bloom)this.world.bloom.mark(node);
    }
    const node=this.nodes.get(key);node.visible=true;return node;
  }
  glow(key,pos,size,color,opacity){
    const node=this.item(key,()=>makeGlow(this.world.glow,color,1,1),true);
    node.position.copy(pos);node.scale.setScalar(size);node.material.opacity=opacity;
  }
  disc(key,x,y,z,rx,rz,color,opacity){
    const node=this.item(key,()=>{
      const r=ring(color,1,.025);r.material.blending=T.AdditiveBlending;return r;
    },true);
    node.position.set(x,y,z);node.scale.set(rx,rz,1);node.material.opacity=opacity;
  }
  globe(key,pos,size,alpha,time,color=ICE,xScale=1){
    const node=this.item(key,()=>waterGlobe(color,{shell:true}),true);
    node.position.copy(pos);node.scale.set(size*xScale,size,size);
    node.material.uniforms.tint.value.setHex(color);
    return tune(node,time,alpha);
  }
  water(key,x,z,w,d,opacity,time,height=.162){
    const node=this.item(key,()=>fieldMesh(new T.PlaneGeometry(1,1),OCEAN,{color:0x063d77,blending:T.NormalBlending}));
    node.rotation.x=-Math.PI/2;node.position.set(x,height,z);node.scale.set(w,d,1);
    tune(node,time,opacity);
  }
  lines(key,pairs,color,opacity){
    const node=this.item(key,()=>{
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.BufferAttribute(new Float32Array(768*3),3).setUsage(T.DynamicDrawUsage));
      const lines=new T.LineSegments(geo,new T.LineBasicMaterial({color,transparent:true,depthWrite:false,
        blending:T.AdditiveBlending,toneMapped:false}));
      lines.frustumCulled=false;return lines;
    },true);
    const buff=node.geometry.attributes.position,count=Math.min(buff.count,pairs.length);
    for(let i=0;i<count;i++)buff.setXYZ(i,pairs[i].x,pairs[i].y,pairs[i].z);
    buff.needsUpdate=true;node.geometry.setDrawRange(0,count);node.material.opacity=opacity;
  }
  beam(key,from,to,radius,opacity,time,fragment=STREAM){
    const axis=to.clone().sub(from);
    const node=this.item(key,()=>fieldMesh(new T.CylinderGeometry(1,fragment===PRESSURE?.08:1,1,18,1,true),fragment,{color:0x46afff}),fragment!==PRESSURE);
    node.position.copy(from).addScaledVector(axis,.5);
    node.scale.set(radius,Math.max(.01,axis.length()),radius);
    node.quaternion.setFromUnitVectors(UP,axis.normalize());
    tune(node,time,opacity);
  }
  tube(key,from,bend,outer,end,thickness,time,color,alpha){
    const segments=24,sides=7;
    const node=this.item(key,()=>new T.Mesh(new T.TubeGeometry(new T.LineCurve3(p(0,0,0),p(0,1,0)),segments,1,sides,false),
      luminous(color,alpha,T.NormalBlending)),true);
    node.frustumCulled=false;
    const curve=new T.CubicBezierCurve3(from,bend,outer,end);
    const positions=node.geometry.attributes.position;
    for(let i=0;i<=segments;i++){
      const t=i/segments,point=curve.getPoint(t),tangent=curve.getTangent(t);
      const basis1=(Math.abs(tangent.x)>.84?p(0,0,1):p(1,0,0)).cross(tangent).normalize();
      const basis2=tangent.clone().cross(basis1);
      const width=thickness*(1-t*.89)*(.91+.09*Math.sin(t*25-time*9));
      for(let j=0;j<=sides;j++){
        const angle=j*TAU/sides,r=point.clone().addScaledVector(basis1,Math.cos(angle)*width).addScaledVector(basis2,Math.sin(angle)*width);
        positions.setXYZ(i*(sides+1)+j,r.x,r.y,r.z);
      }
    }
    positions.needsUpdate=true;node.material.opacity=alpha;return curve;
  }
  actor(key,position,scale,facing,age,opacity,yaw=0,attack=false){
    const actors=this.world.actors,frame=clip(attack?'battle-attack':'idle'),meta=actors.meta[frame];
    if(!meta)return null;
    const node=this.item(key,()=>actors.plane(frame));
    node.position.copy(position);node.position.y-=30*scale/80;
    node.quaternion.copy(this.world.camera.quaternion);node.rotateOnWorldAxis(UP,yaw);
    node.scale.set(facing*meta.width*scale/80,meta.height*scale/80,1);
    node.material.color.setHex(0x95ddff);
    node.material.opacity=opacity;node.material.toneMapped=false;
    actors.frame(node,frame,attack?clamp(age)*meta.totalMs:Math.max(0,age)*1000,attack);
    return node;
  }
  dispose(){releaseStage(this.group);}
}

class OceanScreen{
  size=new T.Vector2();
  scene=new T.Scene();
  camera=new T.Camera();
  constructor(){
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{surface:{value:null},time:{value:0},depth:{value:0},lens:{value:0},fade:{value:0},pulse:{value:0},aspect:{value:1}},
      depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:`varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:`varying vec2 q;
        uniform sampler2D surface;uniform float time,depth,lens,fade,pulse,aspect;
        void main(){
          vec2 v=(q-.5)*vec2(aspect,1.);
          float r=length(v);
          vec2 swell=vec2(sin(q.y*41.+time*5.+sin(q.x*17.)*2.),cos(q.x*31.+time*7.+q.y*7.));
          vec2 lensRing=normalize(v+vec2(.0001))*sin(r*39.-time*20.)*exp(-r*r*4.)*pulse;
          vec3 src=texture2D(surface,clamp(q+swell*lens*.007+lensRing*.015,0.,1.)).rgb;
          float vignette=smoothstep(.19,.97,r);
          float rays=pow(.5+.5*sin((q.x+q.y*.25)*28.+sin(time*1.7)*.7),9.)*q.y;
          vec3 color=src*mix(vec3(1.),vec3(.48,.73,.98),depth);
          color+=vec3(.019,.10,.17)*rays*depth;
          color*=1.-vignette*depth*.21;
          color=mix(color,vec3(dot(color,vec3(.2126,.7152,.0722))),fade*.43);
          color+=vec3(.60,.84,1.)*pulse*.32*exp(-r*r*2.7);
          gl_FragColor=vec4(color,1.);
        }`
    }));
    this.quad.frustumCulled=false;this.scene.add(this.quad);
  }
  render(renderer,{age,depth,lens,fade,pulse}){
    renderer.getDrawingBufferSize(this.size);
    const {x:width,y:height}=this.size;
    if(!this.texture||this.texture.image.width!==width||this.texture.image.height!==height){
      this.texture?.dispose();
      this.texture=new T.FramebufferTexture(width,height);
      this.texture.minFilter=this.texture.magFilter=T.LinearFilter;
    }
    const settings=this.quad.material.uniforms;
    settings.surface.value=this.texture;settings.time.value=age;
    settings.depth.value=depth;settings.lens.value=lens;
    settings.fade.value=fade;settings.pulse.value=pulse;settings.aspect.value=width/Math.max(1,height);
    renderer.copyFramebufferToTexture(this.texture);
    const previous=renderer.autoClear;
    try{renderer.autoClear=false;renderer.render(this.scene,this.camera);}
    finally{renderer.autoClear=previous;}
  }
  dispose(){this.texture?.dispose();this.quad.geometry.dispose();this.quad.material.dispose();}
}

export class SeaShroomVFX{
  stages=new Map();
  impacts=new Map();
  flashes=new Map();
  muzzles=new Map();
  posed=new Set();
  scratch=new T.Object3D();
  tint=new T.Color();
  constructor(world){
    this.world=world;
    this.bursts=new StageBursts(world);
    this.geo=new T.IcosahedronGeometry(1,0);
    this.drops=new T.InstancedMesh(this.geo,new T.MeshBasicMaterial({color:0xffffff,toneMapped:false}),1900);
    this.drops.count=0;this.drops.frustumCulled=false;
    this.drops.instanceMatrix.setUsage(T.DynamicDrawUsage);world.scene.add(this.drops);
  }
  get glowing(){return this.stages.size>0||this.bursts.live.length>0;}
  stage(id){
    this.live.add(id);
    if(!this.stages.has(id))this.stages.set(id,new SeaStage(this.world));
    const view=this.stages.get(id);view.reset();return view;
  }
  drop(x,y,z,width,height,color,intensity=1){
    const i=this.drops.count;
    if(i>=this.drops.instanceMatrix.count||width<.004||height<.004)return;
    const node=this.scratch;
    node.position.set(x,y,z);node.scale.set(width,height,width);node.updateMatrix();
    this.drops.setMatrixAt(i,node.matrix);
    this.drops.setColorAt(i,this.tint.setHex(color).multiplyScalar(intensity));
    this.drops.count++;
  }
  capture(event,visualTime){
    if(event.type!=='seaRiteVerdict')return;
    const pictures=[];
    for(const victim of event.victims){
      const e=this.world.actors.entries.get(victim.id),body=e?.sprite;
      if(!body?.material.map)continue;
      pictures.push({...victim,height:e.height,scaleX:body.scale.x,scaleY:body.scale.y,
        geometry:body.geometry.clone(),map:body.material.map});
    }
    this.impacts.set(event.id,{at:event.at,visualTime,pictures});
  }
  event(event,reduced){
    if(event.type==='seaZap')this.flashes.set(event.id,event);
    else if(event.type==='seaBubblePop')this.bursts.spawn(event,{color:ICE,radius:.61,count:reduced?5:12,jet:.55,life:.38});
    else if(event.type==='seaJellyBlast')this.bursts.spawn(event,{color:0x579cff,radius:1.45,count:reduced?8:27,jet:1.1,lightning:!reduced});
    else if(event.type==='seaPressureEnd')this.bursts.spawn(event,{color:ICE,count:reduced?15:56,radius:2,jet:1.6,lightning:!reduced});
    else if(event.type==='seaMawBlast')this.bursts.spawn(event,{color:ICE,count:reduced?20:65,radius:2.7,jet:3.8,lightning:!reduced});
  }
  muzzle(cast){
    return this.world.actors.shotSocket(cast.source,SEA_SHROOM,cast.direction)??p(cast.x+.30*cast.direction,.57,laneZ(cast.lane));
  }
  bubbles(b,reduced){
    const live=new Set();
    for(const shot of b.projectiles){
      if(shot.kind!==SEA_SHROOM||shot.mode!=='plantSkill')continue;
      let from=this.muzzles.get(shot.id);
      if(!from){from=this.muzzle(shot);this.muzzles.set(shot.id,from);}
      live.add(shot.id);
      const view=this.stage('bubble'+shot.id),settle=seaEase(shot.t/.16);
      const x=shot.x+(from.x-shot.startX)*(1-settle),z=lerp(from.z,shot.z,settle);
      const y=lerp(from.y,.57+Math.sin(shot.t*12)*.103,settle);
      view.globe('shell',p(x,y,z),.135,.88,shot.t,0x77dfff);
      this.drop(x,y,z,.059,.078,ICE);
      if(!reduced)for(let i=0;i<4;i++)this.drop(x-shot.direction*(i+1)*.12,y+.067*Math.sin(shot.t*10-i),z,.024,.028,ICE,.78);
    }
    for(const id of this.muzzles.keys())if(!live.has(id))this.muzzles.delete(id);
  }
  jellies(b,reduced){
    for(const jelly of b.plantFields){
      if(jelly.type!=='seaJelly'||b.time<jelly.start)continue;
      const view=this.stage('jelly'+jelly.id),age=b.time-jelly.start;
      const rise=seaEase((b.time-jelly.start)/(jelly.wake-jelly.start));
      const shrink=1-.68*seaEase(1-(jelly.end-b.time)/.30);
      const o=this.muzzle({...jelly,x:jelly.fromX,lane:jelly.fromLane}),z=laneZ(jelly.lane);
      const pos=p(lerp(o.x,jelly.x,rise),lerp(o.y,1.51,rise)+Math.sin(age*5+jelly.id)*.15,lerp(o.z,z,rise));
      const bell=view.globe('bell',pos,(.105+rise*.34)*shrink,.87,age,INDIGO,1.16);
      bell.scale.y*=.63+.12*Math.sin(age*7);
      view.glow('inner',pos,.79*rise*shrink,ICE,.65);
      for(let i=0;i<6&&rise>.26;i++){
        const theta=i*TAU/6,z=Math.sin(theta)*.28,x=Math.cos(theta)*.33;
        const end=pos.clone().add(p(x+Math.sin(age*5+i)*.18,-.64-.10*Math.cos(age*6+i),z));
        view.tube('tail'+i,pos.clone().add(p(x,-.08,z)),pos.clone().add(p(x+.12,-.42,z)),end.clone().add(p(-.15,.16,.07)),end,.036,age,i%2?ICE:INDIGO,.77);
      }
      const zap=this.flashes.get(jelly.id);
      if(zap&&b.time-zap.at<.21){
        let point=pos;
        const links=[];
        for(const target of zap.targets){
          const dest=p(target.x,.94,laneZ(target.lane));
          this.lightning(links,point,dest,jelly.id,b.time,reduced?.12:.23);
          point=dest;
        }
        view.lines('lightning',links,ICE,.99-(b.time-zap.at)*2.1);
      }
    }
    for(const [id,zap] of this.flashes)if(b.time-zap.at>.27)this.flashes.delete(id);
  }
  lightning(lines,from,to,seed,time,strength=.23){
    let last=from;
    for(let i=1;i<=8;i++){
      const k=i/8,jitter=Math.sin(k*Math.PI)*strength;
      const next=from.clone().lerp(to,k).add(p(0,(rand(seed+i+Math.floor(time*29))-.5)*jitter,
        (rand(seed+31*i)-.5)*jitter));
      lines.push(last,next);last=next;
    }
  }
  pressure(view,cast,age,reduced){
    const s=SEA_STARS[2],mouth=this.muzzle(cast),end=p(cast.direction===1?SEA_RIGHT:SEA_LEFT,.63,laneZ(cast.lane));
    const charge=seaEase(age/s.charge),firing=age>=s.charge;
    if(!firing){
      view.glow('pressureSeed',mouth,.36+charge*1.15,ICE,charge*.86);
      for(let i=0;i<(reduced?16:64);i++){
        const k=(i*.049+age*1.7)%1,a=age*7+i*.77,r=(1-k)*1.64;
        this.drop(mouth.x+r*cast.direction,mouth.y+Math.sin(a)*r*.46,mouth.z+Math.cos(a)*r*.51,.034,.071,ICE);
      }
      return;
    }
    const front=mouth.clone().lerp(end,seaEase((age-s.charge)/.26));
    view.beam('pressure',mouth,front,.24+.021*Math.sin(age*42),.68,age,PRESSURE);
    const flow=front.clone().sub(mouth);
    const nozzle=mouth.clone().addScaledVector(flow,Math.min(.27,.29/Math.max(.07,flow.length())));
    view.glow('pressureAurora',nozzle,.83,0x65d6ff,.38);
    view.glow('pressureMist',mouth.clone().lerp(nozzle,.43),.40,ICE,.32);
    for(let layer=0;layer<3;layer++){
      const coils=[];
      const path=t=>{
        const a=t*TAU*(2+layer*.44)-age*(10+layer*4),r=(.17+layer*.091)*seaEase(t/.24);
        return mouth.clone().lerp(front,t).add(p(0,Math.sin(a)*r,Math.cos(a)*r));
      };
      for(let i=8;i<58;i++)coils.push(path(i/58),path((i+1)/58));
      view.lines('coil'+layer,coils,layer===1?ICE:BLUE,.46);
    }
    view.glow('spray',front,.84,ICE,.62);
    for(let i=0;i<(reduced?14:53);i++){
      const k=(age*4+i*.11)%1,dist=k*(.25+rand(i)*1.19);
      this.drop(front.x-cast.direction*dist,front.y+Math.sin(i*2.4)*dist,front.z+Math.cos(i*2.4)*dist,.028,.077,ICE,.79);
    }
  }
  maw(view,b,cast,age){
    const s=SEA_STARS[3],z=laneZ(cast.lane),x=cast.vortexX,pool=seaEase((age-s.deploy)/.47);
    if(age<s.deploy){
      const k=seaEase(age/s.deploy),mouth=this.muzzle(cast);
      const pos=mouth.lerp(p(x,.096,z),k);pos.y+=Math.sin(k*Math.PI)*.97;
      view.globe('seed',pos,.19,.83,age,BLUE);
      return;
    }
    const fade=seaEase((s.duration-age)/.36),opened=pool*(1-seaEase((age-s.bite+.14)/.14));
    const foam=view.item('mawFoam',()=>fieldMesh(new T.PlaneGeometry(1,1),MAW_FOAM,{color:BLUE}));
    foam.position.set(x,.165,z);foam.rotation.x=-Math.PI/2;
    foam.scale.set(6.8*pool,4.9*pool,1);tune(foam,age,pool*fade*.73);
    for(let i=0;i<(this.world.reduced?36:140);i++){
      const angle=i*2.39996-age*(.48+rand(i+992)*.8);
      const r=Math.sqrt(rand(i+42)),size=(.023+rand(i+153)*.036)*(1-r*.77)*pool*fade;
      const ragged=1+.13*Math.sin(angle*5.0+age*.9)+.10*Math.sin(angle*8.0-age*1.7);
      this.drop(x+Math.cos(angle)*r*ragged*3.0*pool,.168+rand(i-25)*.028,
        z+Math.sin(angle)*r*ragged*2.14*pool,size,size*.52,i%4?ICE:BLUE,(1-r*.75)*.84);
    }
    const hinge=p(x,.25,z);
    const upper=view.globe('upper',hinge.clone().add(p(0,.38+opened*.39,-.13)),1.08*pool,.75*fade,age,INDIGO,1.36);
    upper.scale.y*=.28+opened*.42;
    const lip=view.globe('lip',hinge.clone().add(p(0,.13,0)),1.20*pool,.82*fade,age,BLUE,1.24);lip.scale.y*=.21;
    const giant=view.actor('mawCap',p(x,-.61+opened*.61,z-.19),2.6*pool,cast.direction,age,.58*fade,opened*-.34);
    if(giant)giant.rotateX(-opened*.41);
    if(age<s.blast){
      for(let i=0;i<s.tentacles;i++){
        const a=i*TAU/s.tentacles+age*.49,r=.89+pool*1.33;
        const t=b.units.find(unit=>unit.id===cast.grabbed?.[i]&&unit.hp>0);
        const tip=t?p(t.x,.78,laneZ(t.lane)):p(x+Math.cos(a)*r,.56+Math.sin(2*a+age*7)*.22,z+Math.sin(a)*r);
        view.tube('mawArm'+i,p(x+Math.cos(a)*.58,.22,z+Math.sin(a)*.51),p(x+Math.cos(a)*1.67,.37,z+Math.sin(a)*1.61),
          tip.clone().add(p(.13,1.1,.21)),tip,.127*pool,age,i%2?ICE:INDIGO,.68*fade);
        if(t)view.globe('grip'+i,tip,.39,.57,age,ICE);
      }
    }else{
      const phase=clamp((age-s.blast)/.78),jet=view.item('mawJet',()=>column(ICE,1.19,5.4),true);
      jet.position.set(x,2.7*(1-phase),z);jet.scale.set(.78+phase*.38,1-phase,.78+phase*.38);
      tune(jet,age,1-phase);
    }
  }
  poseTargets(view,b,rite,age,reduced){
    const s=SEA_STARS[4],live=seaEase((age-.49)/.59),time=Math.min(b.time,rite.start+s.hold);
    for(const mark of rite.targets){
      const e=this.world.actors.entries.get(mark.id);
      if(!e||e.data?.finaleLock?.rite!==rite.id)continue;
      const pose=seaVisualPose(rite,mark,time);
      this.posed.add(mark.id);
      e.root.visible=e.sprite.visible=true;
      e.root.position.set(pose.x,pose.y,pose.z);
      e.root.scale.setScalar(pose.scale);
      e.sprite.quaternion.copy(this.world.camera.quaternion);
      e.sprite.rotateZ(pose.roll*(reduced?.33:1));
      e.sprite.material.opacity=.96;
      e.sprite.material.color.lerp(this.tint.setHex(0x84c8ff),live*(.50-pose.collapse*.29));
      if(e.mireCut){e.mireCut.value=0;e.mireWaterline.value=0;}
      if(pose.gather>.29){e.bars.visible=false;e.level.visible=false;}
      if(live>.06&&pose.collapse<.78){
        const r=Math.max(.48,e.height*.68)*pose.scale;
        view.globe('prison'+mark.id,p(pose.x,pose.y+r*.82,pose.z),r,live*(1-seaEase(pose.collapse/.78))*.82,age,ICE);
      }
    }
  }
  verdict(view,rite,time,reduced){
    const impact=this.impacts.get(rite.id);
    const k=clamp(time/SEA_STARS[4].aftermath),spread=seaEase(k);
    const radius=.16+spread*12.4;
    const shock=view.item('shock',()=>new T.Mesh(new T.SphereGeometry(1,40,24,0,TAU,0,Math.PI*.5),luminous(ICE,.18)),true);
    shock.position.set(SEA_CENTER,.11,0);shock.scale.set(radius,radius*.61,radius*.80);shock.material.opacity=.27*(1-k);
    view.disc('shockRing',SEA_CENTER,.16,0,radius,radius*.74,ICE,.83*(1-k));
    const cracks=[];
    for(let i=0;i<19;i++){
      const a=i*TAU/19,length=(.4+spread*6)*(.64+rand(i)*.49);
      this.lightning(cracks,p(SEA_CENTER,.168,0),p(SEA_CENTER+Math.cos(a)*length,.172,Math.sin(a)*length*.87),i,time,.49);
    }
    view.lines('cracks',cracks,ICE,(1-k)*.97);
    for(let i=0;i<5;i++){
      const q=clamp((time-i*.050)/.72);
      if(time<i*.050)continue;
      const jet=view.item('verdictJet'+i,()=>column(ICE,.81,7.8),true);
      jet.position.set(SEA_CENTER+(i%2?-.94:.91),3.65*(1-q),laneZ(MID-2+i));
      jet.scale.set(1+q*.5,.94*(1-q),1+q*.5);tune(jet,time,.98*(1-q));
    }
    for(const side of [-1,1]){
      const surge=view.item('returnWave'+side,waveShape);
      surge.position.set(SEA_CENTER+side*spread*7,.09,0);
      surge.scale.set(side,.65+Math.sin(Math.PI*spread)*2.0,10.4);
      tune(surge,time,(1-k)*.84);
    }
    const echo=view.globe('verdictDeity',p(SEA_CENTER,4.51+spread*.80,1.8),2.8+spread*.5,(1-k)*.42,time,ICE,2.12);
    echo.scale.y*=.46;
    const debris=reduced?115:435;
    for(let i=0;i<debris;i++){
      const angle=i*2.39996,reach=spread*(1.8+rand(i)*7.9),y=.12+(Math.sin(Math.PI*k)*3.5+(1-k)*.84)*rand(i+112);
      this.drop(SEA_CENTER+Math.cos(angle)*reach,y,Math.sin(angle)*reach*.76,.057*(1-k),.096*(1-k),i%6?ICE:GOLD,.96);
    }
    for(const [i,ghost] of (impact?.pictures??[]).entries()){
      if(k>.67)continue;
      const fracture=seaEase((time-.12)/.52);
      const node=view.item('crystal'+i,()=>{
        const body=new T.Mesh(ghost.geometry.clone(),new T.MeshBasicMaterial({map:ghost.map,color:0x83dbff,alphaTest:.04,
          transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,blending:T.AdditiveBlending}));
        return body;
      },true);
      const a=ghost.id*2.399,l=fracture*(1.11+i*.17);
      node.position.set(ghost.x+Math.cos(a)*l,ghost.y+Math.sin(spread*Math.PI)*.8,ghost.z+Math.sin(a)*l);
      node.quaternion.copy(this.world.camera.quaternion);node.rotateZ(ghost.roll+spread*.74);
      const scale=ghost.scale*(1-fracture*.83)*1.62;
      node.scale.set(ghost.scaleX*scale,ghost.scaleY*scale,1);
      node.material.opacity=(1-fracture)*.93;
      if(fracture>.02)for(let j=0;j<(reduced?4:10);j++){
        const angle=j*2.399+a,dist=fracture*(.49+rand(j+i*19)*1.65);
        this.drop(node.position.x+Math.cos(angle)*dist,node.position.y+rand(j*7+1)*dist,
          node.position.z+Math.sin(angle)*dist,.044*(1-fracture),.064*(1-fracture),j%5?ICE:GOLD,.96);
      }
    }
  }
  rite(view,b,rite,visualTime,reduced){
    const s=SEA_STARS[4],impact=this.impacts.get(rite.id);
    const age=rite.resolved?s.duration+Math.max(b.time-rite.end,impact?visualTime-impact.visualTime:0):b.time-rite.start;
    const after=age-s.duration;
    if(after>=s.aftermath)return;
    const phase=clamp(age/s.flood),awake=seaEase((age-.96)/(s.awake-.96));
    const draw=age>=s.hold&&age<s.judgment?s.hold:age;
    const swallow=seaEase((draw-s.trench)/s.spin);
    const release=age<s.duration?1:1-seaEase(after/s.aftermath);
    const darkness=seaEase(phase)*(1-swallow*.21)*release;
    this.screenEffect={age:draw,depth:darkness*.87,lens:reduced?0:darkness*(1-swallow)*.91,
      fade:swallow*release,pulse:age>=s.duration?Math.max(0,1-after/.49):0};
    view.water('ocean',SEA_CENTER,0,(13.7-5.5*swallow)*(.72+phase*.28),11.7-swallow*4.4,darkness*.70,draw);
    if(age>.64&&age<s.trench+.05){
      const shadow=view.item('abyssShadow',()=>fieldMesh(new T.PlaneGeometry(14.2,10.9),SHADOW,
        {color:BLUE,blending:T.NormalBlending}));
      shadow.rotation.x=-Math.PI/2;shadow.position.set(SEA_CENTER,.176,0);
      const emerge=seaEase((age-.64)/.83)*(1-seaEase((age-s.awake)/1.36));
      tune(shadow,draw,emerge*.87);
    }
    if(age>.65&&age<s.awake+.17){
      const strength=seaEase((age-.65)/.43)*(1-seaEase((age-1.8)/.57));
      for(let i=0;i<5;i++){
        const shaft=view.item('shaft'+i,()=>column(0x67bcff,.45,5.8));
        shaft.position.set(SEA_CENTER+(i-2)*2.33+Math.sin(age*1.8+i)*.19,2.87,laneZ(3+i*.44));
        shaft.rotation.z=.14*Math.sin(age*1.6+i);tune(shaft,draw,strength*.24);
      }
    }
    if(age<s.flood+.22){
      const wave= view.item('surge',waveShape);
      const progress=seaEase((age-.19)/.89),dir=rite.direction;
      wave.position.set(SEA_CENTER+dir*lerp(7.36,-6.7,progress),.08,0);
      wave.scale.set(-dir*2.27,lerp(2.1,13.8,seaEase((age-.04)/.51))*(1-seaEase((age-.84)/.36)*.78),12.7);
      const crestAlpha=seaEase(age/.2)*(1-seaEase((age-.80)/.42));
      tune(wave,draw,crestAlpha);
      if(age>.22){
        const body=view.item('surgeBody',waveShape);
        body.position.copy(wave.position).add(p(dir*2.06,0,0));
        body.scale.set(-dir*2.73,wave.scale.y*.78,12.35);
        body.material.uniforms.tint.value.setHex(0x134675);
        tune(body,draw,crestAlpha*.74);
        const bank=SEA_CENTER+dir*7.75;
        const flooded=Math.abs(bank-wave.position.x);
        view.water('surgeWash',wave.position.x+dir*flooded*.47,0,Math.max(.2,flooded*1.25),13.4,crestAlpha*.46,draw,.165);
      }
      if(age>.20&&!reduced)for(let i=0;i<56;i++){
        const k=rand(i+31),shift=(.20+rand(i)*1.08);
        this.drop(wave.position.x+shift*dir,Math.min(7.3,(.74+k*.19)*wave.scale.y),lerp(-6.12,6.12,k),
          .045,.097,ICE,(1-progress*.7)*.84);
      }
    }
    if(age<s.duration)this.poseTargets(view,b,rite,age,reduced);
    if(age<s.awake){
      const focus=p(SEA_CENTER,4.14,1.67);
      for(let i=0;i<(reduced?32:113);i++){
        const k=(rand(i)+age*(.64+rand(i+62)*.66))%1,a=i*2.4+draw*3.9,d=(1-k)*(1.15+rand(i+27)*4.91);
        this.drop(lerp(rite.x,focus.x,k)+Math.cos(a)*d*.71,lerp(.42,focus.y,k),Math.sin(a)*d*.64,.034,.082,i%5?ICE:GOLD,phase*.9);
      }
      view.glow('capSeed',p(rite.x,.69,laneZ(rite.lane)),.51+phase*.68,ICE,phase*.81);
    }
    if(awake>.025&&age<s.duration){
      const capY=awake*(3.21-swallow*.41),fold=1-swallow*.61;
      const dome=view.item('deityBell',()=>fieldMesh(new T.SphereGeometry(1,48,24,0,TAU,0,Math.PI*.59),
        BELL,{color:0x1971ac,blending:T.NormalBlending}));
      dome.position.set(SEA_CENTER,capY-.22,1.13);
      dome.scale.set(awake*3.94*fold,awake*(1.56+swallow*.34)*fold,awake*1.93*fold);
      dome.rotation.y=reduced?0:awake*TAU;tune(dome,draw,awake*(.88-swallow*.72));
      view.disc('bellLip',SEA_CENTER,capY-.48,1.13,awake*3.77*fold,awake*1.88*fold,0x99e4fe,.35*(1-swallow*.91));
      const giant=view.actor('deity',p(SEA_CENTER,-4.06+awake*.40-swallow*.89,2.37+swallow*.8),15*awake*fold,rite.direction,
        draw,awake*(.78-swallow*.63),reduced?0:.19*Math.sin(awake*TAU));
      if(giant){
        giant.material.color.setHex(0x86d8ff);
        giant.rotateZ(Math.sin(awake*TAU)*.075);
      }
      const lightning=[];
      const whirl=seaEase((draw-s.awake)/.49);
      for(let i=0;i<8;i++){
        const a=i*TAU/8-awake*TAU*2,span=(1-swallow*.88)*awake;
        const fan=(i-3.5)/3.5,sway=Math.sin(draw*4.4+i*.62),depth=1-fan*fan;
        const x=SEA_CENTER+lerp(fan*4.83+sway*.19,Math.cos(a)*(4.05+i%3*.30),whirl)*span;
        const z=lerp(-.37+(i%2?1:-1)*.69+depth*.84,Math.sin(a)*3.65,whirl)*span;
        const lash=Math.max(0,Math.sin((draw-s.awake)*9-i*.76));
        const tip=p(x,.29+(1-lash)*.67*(1-swallow)+swallow*.48,z);
        const from=p(SEA_CENTER+lerp(fan*2.96,Math.cos(a)*2.63,whirl)*fold,
          capY*(.83+(1-depth)*.06),1.24+lerp(depth*.60,Math.sin(a)*1.22,whirl)*fold);
        const bend=lerp(fan*.86+sway*.27,Math.cos(a)*1.56,whirl);
        const curve=view.tube('deityArm'+i,from,from.clone().add(p(bend,-.43,-Math.sin(a)*.36)),
          tip.clone().add(p(-sway*.40+bend*.67,1.24*fold,.44)),tip,.15*awake*fold,draw,
          i%2?0xa3ebff:0x679bfa,.79-swallow*.64);
        if(i%2===0&&lash>.23)this.lightning(lightning,curve.getPoint(.76),tip.clone().add(p(.38,.19,.30)),i,draw,.66);
        if(age>s.awake&&age<s.trench&&lash>.70){
          const jet=view.item('lash'+i,()=>column(ICE,.37,3.7),true);
          jet.position.copy(tip).add(p(0,lash*1.3,-.17));
          jet.scale.setScalar(lash*.9);tune(jet,draw,lash*.76);
        }
      }
      view.lines('electricalArms',lightning,ICE,.93*(1-swallow));
      view.disc('undertow',SEA_CENTER,.191,0,5.65*awake*fold,3.8*awake*fold,BLUE,.60*(1-swallow*.91));
      view.disc('undertowFoam',SEA_CENTER,.21,0,4.78*awake*fold,3.32*awake*fold,ICE,.17*(1-swallow*.94));
    }
    if(age>=s.awake&&age<s.duration){
      const open=seaEase((age-s.awake)/.36);
      const trench=view.item('trench',()=>fieldMesh(new T.PlaneGeometry(3.85,10.6),TRENCH,
        {color:BLUE,blending:T.NormalBlending}));
      trench.rotation.set(-Math.PI/2,0,-.21);trench.position.set(SEA_CENTER,.196,0);
      trench.scale.set(open*(1-swallow*.78),open*(1-swallow*.86),1);tune(trench,draw,(1-swallow*.54)*.97);
      for(let i=0;i<(reduced?49:179);i++){
        const k=(rand(i)+draw*(.52+rand(i+12)*.81))%1,a=i*2.399+draw*7.8,d=(1-k)*(1-swallow*.86)*5.45;
        this.drop(SEA_CENTER+Math.cos(a)*d,(.11+Math.sin(k*Math.PI)*(2.16+rand(i)*1.02))*(1-swallow*.44),
          Math.sin(a)*d*.84,.039,.072,i%7?ICE:GOLD,(1-swallow*.36)*.84);
      }
    }
    if(age>=s.trench&&age<s.duration){
      const judging=seaEase((age-s.judgment)/(s.duration-s.judgment));
      const radius=lerp(1.87,1.02,swallow)*(1-.13*judging);
      const core=p(SEA_CENTER,.89,0);
      const sphere=view.globe('depthSphere',core,radius,.66-swallow*.34,draw*(1-swallow)+swallow*TAU*3,BLUE);
      sphere.material.uniforms.tint.value.lerp(this.tint.setHex(ICE),swallow*.54);
      sphere.rotation.y=swallow*TAU*3;
      view.glow('coreGlow',core.clone().add(p(0,0,-.51)),radius*(2.66+judging*.8),0x66bdff,.19+swallow*.11);
      if(age>=s.hold){
        const fissures=[];
        for(let i=0;i<11;i++){
          const a=(i/11-.12)*TAU,b=a+.25;
          this.lightning(fissures,core.clone().add(p(Math.cos(a)*radius*.76,Math.sin(a)*radius*.64,.42)),
            core.clone().add(p(Math.cos(b)*radius*.97,Math.sin(b)*radius*.85,.29)),i,draw,.079);
        }
        view.lines('coreFissures',fissures,GOLD,.46);
      }
      if(age>=s.judgment)view.beam('judgment',p(SEA_CENTER,8.8,0),core.clone().add(p(0,radius*.63,0)),.13+judging*.30,judging*.72,draw);
    }else if(rite.resolved)this.verdict(view,rite,after,reduced);
  }
  update(b,visualTime,reduced){
    for(const id of this.posed)this.world.actors.entries.get(id)?.root.scale.setScalar(1);
    this.posed.clear();
    this.live=new Set();this.drops.count=0;this.screenEffect=null;
    this.bubbles(b,reduced);this.jellies(b,reduced);
    for(const u of b.units){
      const cast=u.skill;
      if(cast?.kind!==SEA_SHROOM||u.hp<=0||cast.star<3||cast.star===5)continue;
      const view=this.stage('cast'+u.id),age=b.time-cast.start;
      if(cast.star===3)this.pressure(view,cast,age,reduced);
      else this.maw(view,b,cast,age);
    }
    for(const rite of b.seaRites??[]){
      if(!rite.cancelled)this.rite(this.stage('rite'+rite.id),b,rite,visualTime,reduced);
    }
    this.bursts.update(b.time,reduced);
    this.waterAudio((b.seaRites??[]).some(rite=>!rite.cancelled&&!rite.resolved&&b.time-rite.start<SEA_STARS[4].hold));
    for(const [id,stage] of this.stages)if(!this.live.has(id)){stage.dispose();this.stages.delete(id);}
    for(const [id,impact] of this.impacts){
      if(b.time-impact.at>.98||visualTime-impact.visualTime>.98){
        for(const ghost of impact.pictures)ghost.geometry.dispose();
        this.impacts.delete(id);
      }
    }
    this.drops.instanceMatrix.needsUpdate=true;
    if(this.drops.instanceColor)this.drops.instanceColor.needsUpdate=true;
  }
  renderScreen(){
    if(!this.screenEffect)return;
    this.screen??=new OceanScreen();
    this.screen.render(this.world.renderer,this.screenEffect);
  }
  waterAudio(active){
    const {audio,sound}=this.world.effects;
    if(!active||!audio||!sound){
      if(this.rush){
        const {node,gain,context}=this.rush,now=context.currentTime;
        gain.gain.setTargetAtTime(.0001,now,.011);node.stop(now+.06);
        this.rush=null;
      }
      return;
    }
    if(this.rush)return;
    if(!this.noise||this.noise.sampleRate!==audio.sampleRate){
      this.noise=audio.createBuffer(1,audio.sampleRate,audio.sampleRate);
      const samples=this.noise.getChannelData(0);
      let value=0;
      for(let i=0;i<samples.length;i++){value=(value+(Math.random()*2-1)*.038)*.968;samples[i]=value;}
    }
    const node=audio.createBufferSource(),gain=audio.createGain(),filter=audio.createBiquadFilter();
    node.buffer=this.noise;node.loop=true;filter.type='lowpass';filter.frequency.value=260;
    gain.gain.value=.0001;
    node.connect(filter).connect(gain).connect(audio.destination);
    gain.gain.setTargetAtTime(.26,audio.currentTime,.29);
    node.start();
    this.rush={node,gain,context:audio};
  }
  clear(){
    this.waterAudio(false);
    for(const id of this.posed)this.world.actors.entries.get(id)?.root.scale.setScalar(1);
    for(const stage of this.stages.values())stage.dispose();
    for(const impact of this.impacts.values())for(const ghost of impact.pictures)ghost.geometry.dispose();
    this.stages.clear();this.impacts.clear();this.muzzles.clear();this.flashes.clear();this.posed.clear();
    this.screenEffect=null;this.drops.count=0;this.bursts.clear();
  }
  dispose(){
    this.clear();this.screen?.dispose();this.bursts.dispose();
    this.world.scene.remove(this.drops);
    this.drops.dispose();this.drops.material.dispose();this.geo.dispose();
  }
}
