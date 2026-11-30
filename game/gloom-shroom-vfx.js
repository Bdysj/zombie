import * as T from './three.js';
import {RULES,laneZ} from './config.js';
import {EPS,GLOOM_SHROOM} from './plant-skill-projectiles.js';
import {GLOOM_CENTER,GLOOM_STARS,gloomEase,gloomTargetPose} from './gloom-shroom-skill.js';
import {StageBursts,TAU,captureStageFragments,fieldMesh,luminous,releaseStage,updateStageFragments} from './stage-effects.js';
import {makeGlow} from './visuals.js';

const IRIS=0xab7be8,PURPLE=0x6531ab,BLUE=0x6c98fa,RED=0x9e3159,GREEN=0x77a049,WHITE=0xe7d8ff;
const ORB_COLORS=[0xb37aec,0x769bed,0xca71b1,0x9576e3,0x748ed5,0xd089c7,0x8181ed,0xa586e6];
const P=(x,y,z)=>new T.Vector3(x,y,z);
const mix=T.MathUtils.lerp;
const rand=n=>.5+.5*Math.sin(n*91.437+26.45);
const clamp=t=>Math.max(0,Math.min(1,t));

const GROUND=`uniform float crest,noise;
void main(){
  vec2 p=q*2.-1.;float a=atan(p.y,p.x),r=length(p);
  float warp=noise*(.065*sin(a*7.+t*.66)+.041*cos(a*13.-t*1.25));
  float end=1.-smoothstep(.52,.98,r+warp);
  float ridge=exp(-abs(r+warp-crest)*27.);
  float fog=pow(.5+.5*sin(a*8.+r*25.+sin(a*4.)*2.-t*3.),5.);
  float paths=pow(.5+.5*sin(a*21.+sin(r*9.)*.8),12.);
  gl_FragColor=vec4(mix(tint,vec3(.54,.39,.91),ridge*.42),alpha*end*(.12+.62*ridge+.23*fog+.25*paths));
}`;
const GAS=`varying vec3 local,sight;
uniform float fizz;
float noise3(vec3 p){
  return sin(p.x+cos(p.z*1.23))*cos(p.y+sin(p.x*1.45))*sin(p.z+cos(p.y*1.26));
}
void main(){
  vec3 entry=normalize(local),ray=normalize(sight);
  float depth=max(.001,dot(entry,ray))*2.,mass=0.;
  for(int i=0;i<7;i++){
    float k=(float(i)+.51)/7.;
    vec3 p=entry-ray*depth*k;
    float rolling=noise3(p*5.7+vec3(t*.69,-t*.83,t*.34));
    float clouds=noise3(p*11.+vec3(-t*.79,t*.38,t*.63));
    mass+=smoothstep(-.14,.86,rolling*.78+clouds*.37)*(1.-dot(p,p));
  }
  float edge=1.-dot(entry,ray);
  float cells=pow(abs(sin(q.x*107.+sin(q.y*89.+t*2.)*1.8)*cos(q.y*97.-t*2.3)),8.);
  float shell=pow(max(edge,0.),1.9)*fizz;
  vec3 rgb=mix(tint*.42,tint+vec3(.29,.22,.36),min(1.,mass*.19+shell*.42+cells*fizz*.21));
  gl_FragColor=vec4(rgb,alpha*clamp((mass*.26+shell*.27+cells*fizz*.22)*min(1.,depth*5.),0.,.96));
}`;
const VORTEX=`void main(){
  float neck=smoothstep(0.,.19,q.y)*smoothstep(0.,.25,1.-q.y);
  float curl=pow(.5+.5*sin(q.x*18.85-q.y*28.+t*8.+sin(q.y*19.-t*4.)*.7),5.);
  float ragged=.43+.57*sin(q.x*43.+q.y*44.-t*5.)*sin(q.y*16.+sin(q.x*21.));
  gl_FragColor=vec4(mix(tint,vec3(.58,.39,.82),curl*.57),alpha*neck*(.13+curl*.62)*max(.08,ragged));
}`;
const SHELL=`uniform float fracture;
void main(){
  float ripple=pow(.5+.5*sin(q.y*48.+q.x*12.56+sin(q.x*25.12+t)*2.-t*8.),7.);
  float tile=sin(q.y*62.+sin(q.x*31.4)*1.3)*cos(q.x*75.4+q.y*17.);
  float crack=exp(-abs(tile)*45.);
  float outflow=fract(sin(floor(q.x*30.)*91.23+floor(q.y*24.)*78.96)*4376.);
  float keep=1.-smoothstep(outflow*.88,outflow*.88+.14,fracture);
  gl_FragColor=vec4(mix(tint,vec3(.77,.72,1.),ripple*.54+crack*fracture*.42),
    alpha*keep*(.10+ripple*.48+crack*(.14+fracture*.32)));
}`;
const DOME=`varying vec3 face; uniform float fracture;
void main(){
  float rim=pow(1.-abs(normalize(face).z),2.4);
  float ripple=pow(.5+.5*sin(q.y*43.+sin(q.x*25.13+t*.59)*1.8-t*4.),9.);
  float keep=1.-smoothstep(.27,.93,fracture);
  vec3 color=mix(tint,vec3(.58,.60,.87),rim*.51+ripple*.13);
  gl_FragColor=vec4(color,alpha*keep*(.036+ripple*.12+rim*(.44+ripple*.21)));
}`;

function gasMaterial(geometry,color){
  const mesh=fieldMesh(geometry,GAS,{color,blending:T.NormalBlending,extra:{fizz:{value:0}}});
  mesh.material.side=T.FrontSide;
  mesh.material.vertexShader=`varying vec2 q;varying vec3 local,sight;
  void main(){
    q=uv;local=position;
    sight=normalize(vec3(modelViewMatrix[0].z,modelViewMatrix[1].z,modelViewMatrix[2].z));
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
  return mesh;
}

class GloomStage{
  nodes=new Map();
  constructor(world){this.world=world;this.group=new T.Group();world.scene.add(this.group);}
  use(key,build){
    if(!this.nodes.has(key)){
      const node=build();this.nodes.set(key,node);this.group.add(node);
    }
    const node=this.nodes.get(key);node.visible=true;return node;
  }
  reset(){for(const node of this.nodes.values())node.visible=false;}
  ground(key,at,rx,rz,ridge,color,opacity,time,noise=1){
    const node=this.use(key,()=>fieldMesh(new T.PlaneGeometry(2,2),GROUND,{
      color,extra:{crest:{value:0},noise:{value:1}}
    }));
    node.position.set(at.x,.154+(at.y||0),at.z);node.scale.set(rx,rz,1);node.rotation.x=-Math.PI*.5;
    const u=node.material.uniforms;u.t.value=time;u.crest.value=ridge;u.noise.value=noise;u.alpha.value=opacity;
  }
  gas(key,at,x,y,z,color,opacity,time,fizz=0){
    const node=this.use(key,()=>gasMaterial(new T.SphereGeometry(1,24,16),color));
    node.position.copy(at);node.scale.set(Math.max(.014,x),Math.max(.014,y),Math.max(.014,z));
    const u=node.material.uniforms;u.t.value=time;u.alpha.value=opacity;u.fizz.value=fizz;
    return node;
  }
  glow(key,at,size,color,opacity){
    const node=this.use(key,()=>makeGlow(this.world.glow,color,1,1));
    node.position.copy(at);node.scale.setScalar(size);node.material.opacity=opacity;
  }
  shell(key,at,x,y,z,color,opacity,time,{half=false,fracture=0,softRim=false}={}){
    const node=this.use(key,()=>{
      const shape=new T.SphereGeometry(1,half?42:20,half?22:14,0,TAU,0,half?Math.PI*.5:Math.PI);
      const shell=fieldMesh(shape,softRim?DOME:SHELL,{color,extra:{fracture:{value:0}}});
      if(softRim){
        shell.material.side=T.FrontSide;
        shell.material.vertexShader=`varying vec2 q; varying vec3 face; void main(){
          q=uv;face=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`;
      }
      return shell;
    });
    node.position.copy(at);node.scale.set(Math.max(.014,x),Math.max(.014,y),Math.max(.014,z));node.renderOrder=-2;
    const u=node.material.uniforms;u.t.value=time;u.alpha.value=opacity;u.fracture.value=fracture;
    return node;
  }
  lines(key,points,color,opacity,order=-2){
    const node=this.use(key,()=>{
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.BufferAttribute(new Float32Array(1080*3),3).setUsage(T.DynamicDrawUsage));
      const line=new T.LineSegments(geo,new T.LineBasicMaterial({
        color,transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending
      }));
      line.frustumCulled=false;return line;
    });
    const p=node.geometry.attributes.position,count=Math.min(p.count,points.length);
    for(let i=0;i<count;i++)p.setXYZ(i,points[i].x,points[i].y,points[i].z);
    p.needsUpdate=true;node.geometry.setDrawRange(0,count);node.material.opacity=opacity;node.renderOrder=order;
  }
  tube(key,curve,width,time,color,opacity,taper=.53){
    const steps=22,sides=7;
    const node=this.use(key,()=>fieldMesh(new T.TubeGeometry(new T.LineCurve3(P(0,0,0),P(0,1,0)),steps,1,sides,false),VORTEX,{color}));
    node.frustumCulled=false;node.renderOrder=-3;
    const p=node.geometry.attributes.position;
    for(let i=0;i<=steps;i++){
      const s=i/steps,at=curve.getPoint(s),dir=curve.getTangent(s);
      const normal=P(Math.abs(dir.x)>.88?0:1,0,Math.abs(dir.x)>.88?1:0).cross(dir).normalize();
      const tangent=dir.clone().cross(normal),radius=width*(1-taper*s);
      for(let j=0;j<=sides;j++){
        const theta=j/sides*TAU;
        p.setXYZ(i*(sides+1)+j,at.x+radius*(normal.x*Math.cos(theta)+tangent.x*Math.sin(theta)),
          at.y+radius*(normal.y*Math.cos(theta)+tangent.y*Math.sin(theta)),
          at.z+radius*(normal.z*Math.cos(theta)+tangent.z*Math.sin(theta)));
      }
    }
    p.needsUpdate=true;
    node.material.uniforms.t.value=time;node.material.uniforms.alpha.value=opacity;
  }
  funnel(key,at,size,height,angle,color,time,opacity){
    const node=this.use(key,()=>fieldMesh(new T.CylinderGeometry(1,.16,1,24,10,true),VORTEX,{color}));
    node.position.copy(at);node.position.y+=height*.47;node.scale.set(size,height,size);node.rotation.set(.17*Math.sin(angle),angle,.15*Math.cos(angle));
    node.renderOrder=-3;node.material.uniforms.t.value=time;node.material.uniforms.alpha.value=opacity;
  }
  dispose(){releaseStage(this.group);}
}

class PressureScreen{
  size=new T.Vector2();
  scene=new T.Scene();camera=new T.Camera();
  constructor(){
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{frame:{value:null},dark:{value:0},pull:{value:0},wave:{value:0},impact:{value:0},aspect:{value:1}},
      depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:'varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`varying vec2 q;uniform sampler2D frame;uniform float dark,pull,wave,impact,aspect;
        void main(){
          vec2 d=q-vec2(.5,.51);float r=length(d*vec2(aspect,1.));
          float band=exp(-abs(r-wave)*35.)*impact;
          float well=sin(r*22.)*exp(-r*r*5.)*.085*pull;
          vec2 from=clamp(q+d*(well+band*.13),0.,1.);
          vec3 source=texture2D(frame,from).rgb;
          vec3 scene=mix(source,source*vec3(.58,.51,.88)+vec3(.035,.013,.059),dark);
          scene*=1.-smoothstep(.29,.88,r)*dark*.37;
          gl_FragColor=vec4(scene+vec3(.21,.17,.32)*band,1.);
        }`
    }));
    this.quad.frustumCulled=false;this.scene.add(this.quad);
  }
  draw(renderer,screen){
    renderer.getDrawingBufferSize(this.size);
    const {x:w,y:h}=this.size;
    if(!this.texture||this.texture.image.width!==w||this.texture.image.height!==h){
      this.texture?.dispose();this.texture=new T.FramebufferTexture(w,h);
      this.texture.minFilter=this.texture.magFilter=T.LinearFilter;
    }
    const u=this.quad.material.uniforms;u.frame.value=this.texture;u.aspect.value=w/Math.max(1,h);
    for(const k of ['dark','pull','wave','impact'])u[k].value=screen[k];
    renderer.copyFramebufferToTexture(this.texture);
    const previous=renderer.autoClear;
    try{renderer.autoClear=false;renderer.render(this.scene,this.camera);}
    finally{renderer.autoClear=previous;}
  }
  dispose(){this.texture?.dispose();this.quad.geometry.dispose();this.quad.material.dispose();}
}

export class GloomVFX{
  stages=new Map();
  impacts=new Map();
  shards=[];
  targetLayers=new Map();
  dummy=new T.Object3D();
  color=new T.Color();
  constructor(world){
    this.world=world;this.bursts=new StageBursts(world);
    this.dust=new T.InstancedMesh(new T.OctahedronGeometry(1,0),luminous(0xffffff,.86),1400);
    this.dust.instanceMatrix.setUsage(T.DynamicDrawUsage);this.dust.frustumCulled=false;this.dust.count=0;world.scene.add(this.dust);
  }
  get glowing(){return this.stages.size>0||this.bursts.live.length>0;}
  stage(key){
    if(!this.stages.has(key))this.stages.set(key,new GloomStage(this.world));
    this.live.add(key);
    const n=this.stages.get(key);n.reset();return n;
  }
  particle(at,size,color,angle=0,length=1,power=1){
    const i=this.dust.count;
    if(i>=this.dust.instanceMatrix.count||size<.005)return;
    const d=this.dummy;d.position.copy(at);d.rotation.set(angle*.71,angle*.53,angle);d.scale.set(size*length,size,size);d.updateMatrix();
    this.dust.setMatrixAt(i,d.matrix);this.dust.setColorAt(i,this.color.setHex(color).multiplyScalar(power));this.dust.count++;
  }
  capture(e,reduced){
    if(e.type==='gloomVerdict')captureStageFragments(this.world,e,this.shards,this.bursts,
      {base:0x5e329c,light:0xebe4ff,color:IRIS,accent:PURPLE,reduced,crystal:true,burstScale:.63,poseFromMark:true});
  }
  event(e,reduced){
    const type=e.type;
    if(type==='gloomSporeHit'){
      this.bursts.spawn(e,{color:IRIS,count:reduced?3:GLOOM_STARS[0].hitParticles,radius:.48,life:.34,height:.59,rings:false});
      return;
    }
    if(!['gloomBomb','gloomToxicBlast','gloomResonanceBlast','gloomImplosion'].includes(type))return;
    this.impacts.set(`${type}-${e.id}-${e.index??0}-${e.at}`,e);
    const tier=type==='gloomResonanceBlast'?2:type==='gloomToxicBlast'?1:3;
    const color=type==='gloomToxicBlast'?GREEN:IRIS;
    for(const victim of e.victims??[e])this.bursts.spawn({...e,...victim},{
      color,count:reduced?5:GLOOM_STARS[tier].burstParticles,radius:type==='gloomBomb'?1.5:2.4,
      life:.68,rings:false,jet:.98,blades:true});
  }
  arc(list,a,b,seed,time,amplitude=.32){
    let last=a;
    for(let i=1;i<=8;i++){
      const k=i/8,r=Math.sin(k*Math.PI)*amplitude;
      const next=a.clone().lerp(b,k).add(P((rand(i*7+seed+Math.floor(time*12))-.5)*r,
        (rand(i*19+seed)-.5)*r,(rand(i*23+seed)-.5)*r));
      list.push(last,next);last=next;
    }
  }
  waves(view,b,cast,age,reduced){
    const s=GLOOM_STARS[cast.star-1],at=P(cast.x,0,laneZ(cast.lane)),color=cast.star===1?IRIS:BLUE;
    for(const [round,start] of s.shots.entries()){
      const ageOf=age-start;
      if(ageOf<0||ageOf>.65)continue;
      const phase=gloomEase(ageOf/s.travel),fade=1-gloomEase((ageOf-.15)/.5);
      const range=.38+phase*(s.range-.38);
      view.ground('wave'+round,at,range*RULES.cell*1.06,range*RULES.laneGap*1.12,.70,color,fade*.80,age,.70);
      view.shell('pulse'+round,at.clone().add(P(0,.18,0)),range*RULES.cell,.27+range*.35,range*RULES.laneGap,
        color,fade*.33,age,{half:true});
      if(cast.star===1){
        for(let i=0;i<s.directions;i++){
          const a=i*TAU/s.directions+round*.059;
          const plume=at.clone().add(P(Math.cos(a)*range*RULES.cell,.30+phase*.23,Math.sin(a)*range*RULES.laneGap));
          if(!reduced||i%2===0)view.gas('plume'+round+'-'+i,plume,.20+phase*.35,.13+phase*.22,.20+phase*.35,PURPLE,fade*.74,age+i*.55);
          for(let j=0;j<s.particles/s.directions/(reduced?2:1);j++){
            const p=plume.clone().add(P((rand(i+j*11)-.5)*phase*.57,(rand(j*7)-.35)*phase*.39,(rand(i+j*9)-.5)*phase*.54));
            this.particle(p,.044*fade+rand(j)*.035,i%3?IRIS:WHITE,a+age*s.particleSpin,1.4);
          }
        }
      }else{
        const count=reduced?25:s.particles;
        for(let i=0;i<count;i++){
          const a=i*TAU/count,r=range*(.89+.14*rand(i+2));
          const pos=at.clone().add(P(Math.cos(a)*r*RULES.cell,.18+rand(i)*.21,Math.sin(a)*r*RULES.laneGap));
          this.particle(pos,(.034+.035*rand(i))*fade,i%4?BLUE:WHITE,a,1.9,fade);
        }
      }
    }
    if(cast.star!==3||age>=s.blastAt)return;
    const centers=cast.oscillators.flatMap(id=>{
      const t=b.units.find(u=>u.id===id&&u.hp>0);return t?[P(t.x,.75,laneZ(t.lane))]:[];
    });
    const bolts=[];
    for(const [i,center] of centers.entries()){
      const beat=1+.10*Math.sin(age*s.resonanceRate+i);
      view.shell('resonator'+i,center,.46*beat,.65*beat,.46*beat,i%3?BLUE:IRIS,.56,age+i,{fracture:.11});
      if(i>0)this.arc(bolts,centers[i-1],center,3+i*53,age,.43);
    }
    view.lines('resonance',bolts,IRIS,.55);
  }
  fog(view,cast,age,reduced){
    const s=GLOOM_STARS[1],origin=P(cast.x,0,laneZ(cast.lane));
    const grow=gloomEase((age-s.start)/(s.expand-s.start)),end=1-gloomEase((age-s.blastAt)/.23);
    if(grow<=0)return;
    const rotation=gloomEase((age-s.start)/(s.blastAt-s.start))*TAU*s.turns;
    const radius=(.46+grow*s.range*.8);
    view.ground('toxicFloor',origin,radius*RULES.cell*1.27,radius*RULES.laneGap*1.37,.59,PURPLE,.54*end,age);
    for(let i=0;i<s.directions;i++){
      const a=i*TAU/s.directions-rotation;
      const path=u=>origin.clone().add(P(Math.cos(a-u*1.35)*u*radius*RULES.cell,
        .32+Math.sin(u*Math.PI)*.44+.20*u,Math.sin(a-u*1.35)*u*radius*RULES.laneGap));
      const curve=new T.CubicBezierCurve3(path(.06),path(.42),path(.73),path(.99));
      view.tube('fogFlow'+i,curve,.26+grow*.22,age,i%3?PURPLE:GREEN,end*.69,.12);
      const top=path(1);
      view.gas('fogHead'+i,top,.29+grow*.36,.22+grow*.33,.31+grow*.40,i%3?PURPLE:GREEN,.86*end,age+i*.41);
      if(!reduced){
        const tip=path(.71);
        view.gas('fogShoulder'+i,tip,.41,.25,.44,IRIS,.57*end,age*.63+i);
      }
      for(let j=0;j<s.particles/s.directions/(reduced?3:1);j++){
        const u=(age*.43+rand(i*29+j))%1,p=path(u);
        p.y+=rand(i*17+j)*.42;
        this.particle(p,rand(j)*.059*end,j%4?IRIS:GREEN,age*s.particleSpin+j,1.35,end*.88);
      }
    }
  }
  storm(view,cast,age,reduced){
    const s=GLOOM_STARS[3],home=P(cast.x,.83,laneZ(cast.lane));
    const form=gloomEase(age/s.deploy),wind=clamp((age-s.deploy)/(s.reverse-s.deploy));
    const rewind=gloomEase((age-s.reverse)/.69),fade=1-gloomEase((age-s.blastAt)/.23);
    view.ground('stormBasin',P(cast.x,0,home.z),s.range*RULES.cell*1.04,2.25,.58,PURPLE,form*fade*.76,age);
    const spires=[];
    for(const [i,bomb] of cast.bombs.entries()){
      if(age>bomb.at+.08)continue;
      const a=i*TAU/s.directions-TAU*s.turns*wind+TAU*rewind*.67;
      const density=wind*(1-rewind*.73),foot=home.clone().add(P(Math.cos(a)*density*3.88,0,Math.sin(a)*density*1.64));
      const core=foot.clone().add(P(0,.35+Math.sin(a*2)*.22+.40*density,0));
      const fall=gloomEase((age-bomb.at+.25)/.25);
      core.lerp(P(bomb.x,.15,laneZ(bomb.lane)),fall);
      const size=form*(.19+rewind*.22)*(1-fall*.41);
      view.gas('stormCore'+i,core,size,size,size,i%2?PURPLE:BLUE,.91,age+i*.31,.65);
      view.glow('coreLight'+i,core,.86+size,IRIS,.29*fade);
      const base=foot.clone();base.y=.17;
      const height=form*(1.1+.93*wind),turn=a*1.8;
      view.funnel('funnel'+i,base,form*(.49+wind*.28),height,turn,i%3?0x995be1:GREEN,age,form*(1-rewind)*.90);
      if(rewind<.96){
        const billow=base.clone().add(P(Math.sin(turn)*.13,height*.54,Math.cos(turn)*.14));
        view.gas('stormCloud'+i,billow,.39+wind*.21,height*.50,.43+wind*.22,i%3?PURPLE:GREEN,
          form*(1-rewind)*.58,age+i*.81,.16);
        const spiral=k=>{
          const w=k*TAU*s.funnelTurns+age*s.funnelSpin+i*.63,d=.21+k*.53;
          return base.clone().add(P(Math.cos(w)*d+.13*Math.sin(turn)*k,height*k,Math.sin(w)*d+.19*Math.cos(turn)*k));
        };
        for(let j=0;j<26;j++)spires.push(spiral(j/26),spiral((j+1)/26));
      }
      if(!reduced){
        const line=[];this.arc(line,base.clone().add(P(.39,.17,0)),core,i*4,age,.39);
        view.lines('funnelArc'+i,line,BLUE,wind*(1-rewind)*.41);
      }
      for(let j=0;j<s.particles/s.directions/(reduced?4:1);j++){
        const k=(age*(.32+rand(j+7)*.73)+rand(i*23+j))%1,b=k*TAU*1.97+a,dist=(.19+k*.57)*(1-rewind*.85);
        this.particle(base.clone().add(P(Math.cos(b)*dist,k*1.70,Math.sin(b)*dist)),
          .065*rand(j+i)*(1-rewind),j%5?PURPLE:GREEN,b,1.6,.91);
      }
    }
    view.lines('stormSpirals',spires,IRIS,form*(1-rewind)*.54);
  }
  impactsNow(b,reduced){
    for(const [key,e] of this.impacts){
      const raw=b.time-e.at;
      if(raw>=1.07){this.impacts.delete(key);continue;}
      if(raw<0)continue;
      const view=this.stage(key),p=gloomEase(raw/1.07),fade=1-p,at=P(e.x,0,laneZ(e.lane));
      const wide=e.type==='gloomImplosion'?6.3:e.type==='gloomToxicBlast'?3.45:1.65;
      const color=e.type==='gloomToxicBlast'?GREEN:IRIS;
      view.ground('scar',at,wide*(.47+.73*p),wide*(.35+.62*p),.68,color,fade*.70,raw);
      if(e.type==='gloomBomb'||e.type==='gloomImplosion'){
        view.gas('mushroomCap',at.clone().add(P(0,.45+p*1.93,0)),.37+p*.76,.30+p*.56,.35+p*.76,
          PURPLE,fade*.84,raw+(e.index??0)*.17,.31);
        view.funnel('column',at.clone(),.38+p*.55,.86+p*1.67,raw*.77,BLUE,raw,fade*.65);
      }
      if(!reduced)view.shell('impactDome',at.clone().add(P(0,.16,0)),.16+p*wide,.10+p*wide*.50,.15+p*wide*.77,
        color,fade*.42,raw,{half:true,fracture:p*.67});
    }
  }
  targets(view,rite,age){
    const s=GLOOM_STARS[4],life=gloomEase((age-s.pressure)/1.2);
    for(const mark of rite.targets){
      const e=this.world.actors.entries.get(mark.id);
      if(!e||e.data?.finaleLock?.rite!==rite.id)continue;
      const q=gloomTargetPose(mark,age);
      this.targetLayers.set(e.sprite,e.sprite.renderOrder);
      e.sprite.renderOrder=Math.max(e.sprite.renderOrder,8);
      e.root.position.set(q.x,q.y,q.z);e.root.visible=e.sprite.visible=true;
      e.sprite.quaternion.copy(this.world.camera.quaternion);e.sprite.rotateZ(q.roll);
      e.sprite.material.color.lerp(this.color.setHex(0xe5d9fc),life*.24);
      if(e.mireCut){e.mireCut.value=0;e.mireWaterline.value=0;}
      if(age>=s.pressure){e.bars.visible=false;e.level.visible=false;}
      view.ground('judgmentMark'+mark.id,P(mark.x,0,q.z),.59,.55,.53,IRIS,.73*gloomEase(age/.63),age,.75);
      if(life>.025)view.shell('prison'+mark.id,P(q.x,q.y+e.height*.55,q.z),.42,.63,.45,BLUE,
        life*.20,Math.min(age,s.hold)+mark.id*.34,{fracture:.08});
    }
  }
  restoreTargetLayers(){
    for(const [sprite,order] of this.targetLayers)sprite.renderOrder=order;
    this.targetLayers.clear();
  }
  bodies(view,s,home,center,t,spread,pressure,reduced){
    if(t<s.rise||t>=s.hold)return;
    const forward=clamp((t-s.rise)/(s.collapse-s.rise));
    const reverse=gloomEase((t-s.collapse)/(s.hold-s.collapse));
    const angle=TAU*(s.reverseTurns*reverse-s.orbitTurns*forward);
    const merging=gloomEase((t-s.mergeAt)/(s.hold-s.mergeAt));
    const drawIn=gloomEase((t-s.intakeAt)/.13);
    const stay=1-gloomEase((merging-.77)/.23);
    const links=[],locations=[];
    for(let i=0;i<s.directions;i++){
      const a=angle+i*TAU/s.directions,color=ORB_COLORS[i];
      const orbit=u=>P(GLOOM_CENTER+Math.cos(u)*(s.bodyOrbit+(i%2)*.09),
        1.45-.31*Math.sin(u)+.10*Math.cos(u*2)+(i%2)*.10,1.05+Math.sin(u)*s.orbitDepth);
      const at=u=>home.clone().lerp(orbit(u),spread).lerp(center,merging);
      const pos=at(a);
      locations.push(pos);
      const size=(.092+spread*s.bodiesScale*.135)*(1-merging*.54)*(1+.13*drawIn);
      view.gas('heavenBody'+i,pos,size,size*.88,size,color,(.97-drawIn*.03)*stay,t+i*.49,.78);
      view.shell('bodyCorona'+i,pos,size*1.08,size*.95,size*1.08,color,(.31+drawIn*.10)*stay,t+i*.63,{fracture:.12});
      if(t<s.pressure){
        const mouth=home.clone().add(P(Math.cos(a)*.38,-.12,Math.sin(a)*.37));
        const curve=new T.CubicBezierCurve3(mouth,mouth.clone().lerp(pos,.28).add(P(0,.85,0)),
          mouth.clone().lerp(pos,.69).add(P(0,.58,0)),pos);
        view.tube('birth'+i,curve,.19,t,WHITE,(1-spread)*.62);
      }
      const trail=[],turn=t<s.collapse?1:-1;
      if(spread>.55&&stay>.01){
        const length=(.38+.12*drawIn)*stay;
        for(let j=0;j<15;j++){
          const p=at(a+turn*length*j/15);
          trail.push(p,at(a+turn*length*(j+1)/15));
          if(j%5===2)this.particle(p,.052*stay*(1-j*.043),color,a,1.63,.86);
        }
        view.lines('orbitTrace'+i,trail,color,spread*stay*(.60+.13*drawIn));
      }
      if(pressure<=0)continue;
      const end=P(GLOOM_CENTER+Math.cos(a+1.35)*3.85,.27,Math.sin(a+1.35)*3.15);
      if(t<s.intakeAt){
        const soften=1-gloomEase((t-s.collapse)/(s.intakeAt-s.collapse));
        const curve=new T.CubicBezierCurve3(pos,pos.clone().lerp(end,.31).add(P(Math.sin(a)*.87,.67,Math.cos(a)*.96)),
          pos.clone().lerp(end,.70).add(P(-Math.sin(a)*.97,-.23,Math.cos(a)*.91)),end);
        view.tube('pressureStream'+i,curve,.32,t,i%3?PURPLE:BLUE,pressure*soften*.47,.28);
        continue;
      }
      const curve=new T.CubicBezierCurve3(end,end.clone().lerp(pos,.28).add(P(Math.sin(a)*1.07,.14,Math.cos(a)*.92)),
        end.clone().lerp(pos,.72).add(P(Math.sin(a)*.54,.53,-Math.cos(a)*.65)),pos);
      view.tube('recallStream'+i,curve,.22+drawIn*.16,t,color,drawIn*stay*.62,.30);
      const moving=(t-s.intakeAt)*3.65+i*.055;
      const cloud=curve.getPoint(moving%1),w=.38*(1-merging*.67);
      view.gas('recalledFog'+i,cloud,w,w*.64,w,color,drawIn*stay*.67,t+i,.38);
      const count=reduced?Math.ceil(s.recallGrains*.43):s.recallGrains;
      for(let j=0;j<count;j++){
        const k=(moving+j/count)%1,p=curve.getPoint(k);
        p.y+=(rand(i*11+j)-.5)*.25*(1-k);
        this.particle(p,(.038+.026*rand(j))*drawIn*stay,color,t*7+j,1.83,k*.38+.55);
      }
    }
    for(let i=0;i<locations.length;i++)this.arc(links,locations[i],locations[(i+1)%locations.length],i*16,t,.29);
    view.lines('orbLightning',links,BLUE,spread*(1-drawIn)*.27);
  }
  rite(view,rite,b,reduced){
    const s=GLOOM_STARS[4],age=b.time-rite.start;
    const t=age+EPS>=s.hold&&age+EPS<s.release?s.hold:Math.min(age,s.duration);
    const spread=gloomEase((t-s.rise)/(s.pressure-s.rise));
    const gather=gloomEase((t-s.intakeAt)/(s.hold-s.intakeAt));
    const rest=gloomEase((age-s.returnAt)/(s.duration-s.returnAt));
    const pressure=gloomEase((t-s.pressure)/.46);
    const veil=gloomEase(t/s.rise)*(1-rest);
    const blast=clamp((age-s.release)/(s.verdict-s.release));
    this.screen={dark:veil*.73,pull:reduced?0:pressure*(.19+gather*.40)*(1-blast),
      wave:blast*.96,impact:reduced?0:Math.sin(blast*Math.PI)*.52};
    const center=P(GLOOM_CENTER,2.38+gather*.36,.17*gather),home=P(rite.x,.94+spread*.72,laneZ(rite.lane));
    view.ground('arenaFog',P(GLOOM_CENTER,0,0),7.8,5.8,.66,PURPLE,veil*.60,t);
    if(t<s.rise){
      for(let i=0;i<3;i++){
        const ripple=clamp((t-.11-i*.25)/.40);
        if(ripple>0)view.ground('heartbeat'+i,P(rite.x,.003+i*.002,home.z),1+ripple*5.4,1+ripple*4.7,.62,
          IRIS,(1-ripple)*.81,t);
      }
      view.glow('awakening',home,1.31,IRIS,.49*Math.sin(t*Math.PI*3)**2);
    }
    this.bodies(view,s,home,center,t,spread,pressure,reduced);
    if(pressure>.001&&age<s.verdict){
      const dome=(1-gather*.84)*(1-blast*.64),pulse=1+Math.sin(t*s.distortionRate)*.045*(1-gather);
      view.shell('pressureDome',P(GLOOM_CENTER,.18,0),7.11*dome*pulse,4.53*dome,5.22*dome/pulse,
        IRIS,pressure*(1-rest)*.47,t,{half:true,fracture:blast,softRim:true});
      if(age<s.release){
        const count=reduced?10:s.bubbles;
        for(let i=0;i<count;i++){
          const a=i*2.39996+t*s.bubbleSpin,dist=(1-gather*.84)*Math.sqrt(rand(i+65))*5.9;
          const p=P(GLOOM_CENTER+Math.cos(a)*dist,.35+rand(i+6)*2.37,Math.sin(a)*dist*.77).lerp(center,gather*.59);
          const r=(.12+rand(i+17)*.42)*(1-gather*.65)*(1+.23*Math.sin(t*4.1+i));
          view.shell('bubble'+i,p,r,r*(.86+.20*Math.sin(t*6+i)),r,i%3?IRIS:BLUE,.24*(1-gather*.8),t+i*.31);
        }
      }
    }
    if(t>=s.coreAt&&!rite.resolved){
      const birth=gloomEase((t-s.coreAt)/(s.hold-s.coreAt));
      const squeeze=1-blast*.87;
      const r=(.27+birth*.89)*squeeze;
      const seed=view.use('darkCore',()=>new T.Mesh(new T.SphereGeometry(1,24,16),luminous(0x210c35,.92,T.NormalBlending)));
      seed.position.copy(center);seed.scale.setScalar(r*.85);seed.material.opacity=.93*birth;seed.renderOrder=-5;
      view.gas('compressedCore',center,r,r*.91,r,0x331354,.63*birth,t,.86);
      view.shell('coreCracks',center,r*1.02,r*.96,r*1.02,WHITE,.48*birth,t,{fracture:.18});
      for(let j=0;j<3;j++){
        const a=t*s.coreSpin[j],line=[],distance=(r+.16)*(1.24+j*.23);
        for(let i=0;i<26;i++){
          const p=i/26*TAU+a,rot=(i+1)/26*TAU+a;
          const l=angle=>center.clone().add(P(Math.cos(angle)*distance,Math.sin(angle)*.42*distance,Math.sin(angle)*distance*.71));
          const p1=l(p),p2=l(rot);line.push(p1,p2);
          if(i%2===0&&j>0)this.particle(p1,.052*(1-blast)*birth,j===2?BLUE:IRIS,t*9+i,2.2);
        }
        view.lines('coreOrbit'+j,line,j===0?WHITE:j===1?IRIS:BLUE,birth*(1-blast)*(.58-j*.12));
      }
    }
    const haze=t>=s.rise&&t<s.release?(1-.26*spread)*(1-.39*gather):1;
    this.sporeAir(view,home,center,t,veil*haze,gather,rest,pressure,s,reduced);
    if(age>s.returnAt){
      const count=reduced?Math.ceil(s.snow*.37):s.snow;
      for(let i=0;i<count;i++){
        const a=i*2.39996,d=Math.sqrt(rand(i+17))*6.55,fall=(age-s.returnAt)*(.49+rand(i)*.39);
        const p=P(GLOOM_CENTER+Math.cos(a)*d,.32+rand(i+43)*3.68-fall,Math.sin(a)*d*.73).lerp(home,rest*.66);
        if(p.y>.17)this.particle(p,.023+rand(i)*.044,i%3?IRIS:BLUE,a+age*s.dustSpin,1.2,1-rest);
      }
    }
    if(!rite.resolved&&age<s.verdict)this.targets(view,rite,age);
    if(age+EPS>=s.release)this.finalPressure(view,center,age,s,reduced);
    if(age>s.returnAt+.58){
      const breath=Math.sin(Math.PI*clamp((age-s.returnAt-.58)/.38));
      view.gas('lastBreath',home,.91*breath,.32*breath,.68*breath,PURPLE,breath*.68,age);
    }
  }
  sporeAir(view,home,center,t,veil,gather,rest,pressure,s,reduced){
    const count=reduced?68:s.particles;
    for(let i=0;i<count;i++){
      const k=(rand(i+5)+t*(.16+rand(i)*.44))%1,a=i*2.39996+t*(.47+pressure)-k*2.2;
      const r=(.52+rand(i+6)*6.65)*(1-gather*.89);
      const pos=P(GLOOM_CENTER+Math.cos(a)*r,.12+k*(.54+pressure*1.56),Math.sin(a)*r*.74)
        .lerp(center,gather*k*.82).lerp(home,rest*.91);
      this.particle(pos,(.034+rand(i+14)*.048)*veil,i%6?PURPLE:i%2?IRIS:BLUE,a,1.55,veil);
    }
    for(let i=0;i<(reduced?4:s.clouds);i++){
      const a=i*2.39996+t*s.ambientSpin,r=(2.18+rand(i*7)*4.42)*(1-gather*.80);
      const p=P(GLOOM_CENTER+Math.cos(a)*r,.31+rand(i+29)*.22,Math.sin(a)*r*.70);
      p.lerp(home,rest);
      view.gas('ambientFog'+i,p,1.22+rand(i)*.56,.48+rand(i+5)*.27,.90+rand(i+7)*.42,
        i%3?PURPLE:RED,veil*.43,t+i);
    }
  }
  finalPressure(view,center,age,s,reduced){
    const emerge=clamp((age-s.release)/(s.verdict-s.release));
    const past=Math.max(0,age-s.verdict),fade=1-gloomEase(past/.90);
    const push=gloomEase(emerge),rest=gloomEase(past/.85);
    const floor=P(GLOOM_CENTER,0,0);
    view.ground('finalShockFloor',floor,1.8+push*6.29,1.45+push*4.95,.51+push*.29,BLUE,fade*.89,age);
    const reach=Math.hypot(RULES.cols*RULES.cell*.5,RULES.lanes*RULES.laneGap*.5/.74);
    for(let i=0;i<3;i++){
      const start=s.release+i*.095,expansion=clamp((age-start)/(s.verdict-start));
      if(expansion<=0)continue;
      const r=.26+expansion**(.69+i*.24)*(reach-.26)+rest*(.9+i*.37);
      view.shell('pressureWave'+i,floor.clone().add(P(0,.17,0)),r,r*(.27+i*.05),r*.74, i===1?BLUE:IRIS,
        fade*(.53-i*.081),age,{half:true,fracture:past*.37});
    }
    const breaks=[],plumeArcs=[];
    for(let i=0;i<s.directions;i++){
      const a=i*TAU/s.directions,reach=.45+push*7.94;
      const at=P(GLOOM_CENTER+Math.cos(a)*reach,.49,Math.sin(a)*reach*.66);
      const out=center.clone().lerp(at,Math.max(.05,push));
      const curve=new T.CubicBezierCurve3(center,center.clone().lerp(out,.33).add(P(-Math.sin(a)*.71,1.08,Math.cos(a)*.77)),
        center.clone().lerp(out,.65).add(P(Math.sin(a)*.61,.61,-Math.cos(a)*.78)),out);
      view.tube('finalJet'+i,curve,.39+push*.49,age,i%2?IRIS:BLUE,fade*push*.86,.26);
      const plume=center.clone().lerp(out,.79);plume.y=.62+rest*1.7;
      if(push>.4){
        view.gas('cloudCap'+i,plume,.42+rest*1.29,.23+rest*.80,.47+rest*1.13,
          i%3?PURPLE:RED,fade*.80,age+i,.42);
        if(!reduced)this.arc(plumeArcs,plume.clone().add(P(-.45,.23,0)),plume.clone().add(P(.53,-.19,.2)),i*12,age,.46);
        if(past>.036*(i%3)){
          const burst=gloomEase((past-.036*(i%3))/.44);
          const size=.25+burst*.81;
          view.shell('burstBubble'+i,plume.clone().add(P(Math.sin(a)*.44,.18,Math.cos(a)*.44)),
            size,size*.90,size,BLUE,fade*.50,age,{fracture:burst});
        }
      }
      this.arc(breaks,floor.clone().add(P(0,.168,0)),at.clone().setY(.17),i*41,age,.58);
      if(push>.28){
        const petal=view.use('capPetal'+i,()=>fieldMesh(new T.SphereGeometry(1,18,12,0,TAU,0,Math.PI*.47),SHELL,
          {color:PURPLE,extra:{fracture:{value:0}}}));
        petal.position.copy(center).add(P(Math.cos(a)*rest*2.7,.71+Math.sin(rest*Math.PI)*.64,Math.sin(a)*rest*2.5));
        petal.rotation.set(-Math.cos(a)*rest*.37,a,Math.sin(a)*rest*.37);
        petal.scale.set(1.1+rest*.34,.48+rest*.34,.55+rest*.41);
        petal.material.uniforms.t.value=age;petal.material.uniforms.alpha.value=fade*.72;
        petal.material.uniforms.fracture.value=rest*.73;
      }
    }
    view.lines('finalFractures',breaks,BLUE,fade*push*.78);
    view.lines('plumeLightning',plumeArcs,WHITE,fade*push*.54);
    const count=reduced?69:s.shards;
    for(let i=0;i<count;i++){
      const a=i*2.39996,r=(push+rest*.81)*Math.sqrt(rand(i+19))*8.01;
      const h=.30+Math.sin(push*Math.PI*.62)*rand(i+81)*3.5-rest*.28;
      this.particle(P(GLOOM_CENTER+Math.cos(a)*r,h,Math.sin(a)*r*.75),
        (.042+rand(i)*.125)*fade*(.16+push*.84),i%6?IRIS:WHITE,a+age*s.dustSpin,i%3?2.84:1,fade);
    }
  }
  update(b,reduced){
    this.restoreTargetLayers();
    this.live=new Set();this.screen=null;this.dust.count=0;
    for(const u of b.units){
      const poison=u.statuses?.find(status=>status.feedback==='gloomPoison'&&status.until>b.time);
      const actor=poison&&this.world.actors.entries.get(u.id);
      if(actor){
        actor.sprite.material.color.lerp(this.color.setHex(0x99ca73),.36);
        const count=reduced?3:GLOOM_STARS[1].skinParticles;
        for(let i=0;i<count;i++){
          const t=(b.time*.74+rand(u.id*5+i))%1,a=i*2.39996+t*2.2;
          const origin=actor.root.position.clone().add(P(Math.cos(a)*.29,.40+t*.79,Math.sin(a)*.22));
          this.particle(origin,.037*(1-t),i%3?GREEN:IRIS,a,1.6);
        }
      }
      const cast=u.skill;
      if(cast?.kind!==GLOOM_SHROOM||cast.star===5||u.hp<=0)continue;
      const view=this.stage('cast'+u.id),age=b.time-cast.start;
      if(cast.star===1||cast.star===3)this.waves(view,b,cast,age,reduced);
      else if(cast.star===2)this.fog(view,cast,age,reduced);
      else this.storm(view,cast,age,reduced);
    }
    for(const rite of b.gloomRites??[])if(!rite.cancelled)this.rite(this.stage('rite'+rite.id),rite,b,reduced);
    this.impactsNow(b,reduced);this.shards=updateStageFragments(this.shards,b.time);this.bursts.update(b.time,reduced);
    for(const [key,stage] of this.stages)if(!this.live.has(key)){stage.dispose();this.stages.delete(key);}
    this.dust.instanceMatrix.needsUpdate=true;
    if(this.dust.instanceColor)this.dust.instanceColor.needsUpdate=true;
  }
  renderScreen(){
    if(!this.screen)return;
    this.lens??=new PressureScreen();this.lens.draw(this.world.renderer,this.screen);
  }
  clear(){
    this.restoreTargetLayers();
    for(const stage of this.stages.values())stage.dispose();
    for(const shard of this.shards)releaseStage(shard.root);
    this.stages.clear();this.impacts.clear();this.shards=[];this.screen=null;this.dust.count=0;this.bursts.clear();
  }
  dispose(){
    this.clear();this.lens?.dispose();this.bursts.dispose();
    this.dust.removeFromParent();this.dust.dispose();this.dust.material.dispose();this.dust.geometry.dispose();
  }
}
