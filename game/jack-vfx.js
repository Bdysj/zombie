import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';
import {JACK_SKILLS,jackBlastAt,jackProgress as p} from './jack-skill.js';
import {loadJackArt,makeJackBox,poseJackBox} from './jack-model.js';
import {TAU,StageBursts,column,fieldMesh,luminous,releaseStage} from './stage-effects.js';
import {makeGlow,ring} from './visuals.js';
import {waterGlobe} from './water-vfx.js';

const RED=0xfe3b35,GOLD=0xffbd68,WHITE=0xffebcf,PURPLE=0x9c354d;
const CENTER=(cellX(0)+cellX(RULES.cols-1))*.5;
const WIDTH=RULES.cols*RULES.cell;
const clamp=T.MathUtils.clamp,lerp=T.MathUtils.lerp;
const bell=(age,from,to)=>Math.sin(Math.PI*p(age,from,to));
const envelope=(age,begin,peak,end)=>p(age,begin,peak)*(1-p(age,peak,end));
const shader=(shape,time,opacity)=>{shape.material.uniforms.t.value=time;shape.material.uniforms.alpha.value=opacity;};
const tintOf=element=>({fire:0xff6939,ice:0x81dcff,butter:0xffd770,pea:0xc9ed75}[element]??RED);
const closedCorners=[-.63,.85].flatMap(x=>[0,.97].flatMap(y=>[-.49,.53].map(z=>new T.Vector3(x,y,z))));

function radialSeal(size){
  return fieldMesh(new T.PlaneGeometry(size,size),`void main(){
    vec2 pos=(q-.5)*2.;float r=length(pos),a=atan(pos.y,pos.x)-t;
    float pattern=step(0.,sin(a*12.));
    float outline=exp(-abs(r-.79)*87.)+exp(-abs(r-.65)*53.)*.86;
    float teeth=pow(.5+.5*sin(a*18.+r*23.),6.)*smoothstep(.28,.59,r);
    float fade=1.-smoothstep(.81,1.,r);
    vec3 base=mix(vec3(.17,.005,.032),vec3(.66,.054,.11),pattern);
    gl_FragColor=vec4(mix(base,vec3(1.,.56,.19),clamp(.62*outline+.54*teeth,0.,1.)),
      alpha*fade*(.44+outline*.48+teeth*.37));}`,{color:RED,blending:T.NormalBlending});
}

function crackFloor(){
  const floor=fieldMesh(new T.PlaneGeometry(WIDTH+.8,5*RULES.laneGap),`uniform float web;void main(){
    vec2 pos=(q-.5)*vec2(2.,1.36);float r=length(pos),a=atan(pos.y,pos.x);
    float branch=abs(sin(a*8.+sin(r*69.)*.68+sin(a*4.+r*32.)*.19));
    float ringDist=abs(sin(r*33.+sin(a*6.)*.4));
    float fissure=exp(-branch*(16.+r*12.)),webbing=exp(-ringDist*34.)*web*.86;
    float heat=.58+.42*sin(t*9.-r*27.);
    float edge=1.-smoothstep(.38,1.02,r);
    float glow=exp(-branch*8.)*.31+webbing+fissure;
    gl_FragColor=vec4(mix(tint,vec3(1.,.70,.38),fissure*.79),alpha*glow*heat*edge);}`,{color:0xfa3924,extra:{web:{value:0}}});
  floor.rotation.x=-Math.PI/2;floor.position.y=.137;return floor;
}

function curtain(){
  return fieldMesh(new T.PlaneGeometry(3.45,4.8),`void main(){
    float pleats=.58+.42*cos(q.x*48.+sin(q.y*4.+t)*.73);
    float hem=.15+.11*pow(sin(q.x*9.),2.);
    float edge=smoothstep(hem,hem+.023,q.y)*smoothstep(0.,.09,min(q.x,1.-q.x));
    float trim=exp(-abs(q.y-hem-.03)*99.);
    vec3 fabric=mix(vec3(.09,.003,.023),vec3(.57,.012,.064),pleats);
    gl_FragColor=vec4(mix(fabric,vec3(.96,.51,.14),trim),alpha*edge);}`,{blending:T.NormalBlending});
}

function rift(){
  return fieldMesh(new T.PlaneGeometry(1.22,1.22),`void main(){
    vec2 pos=(q-.5)*vec2(2.,5.);float r=length(pos),theta=atan(pos.y,pos.x)+t*4.;
    float noise=sin(theta*11.+r*12.)*.025;float tear=exp(-abs(r-.76+noise)*22.);
    float tips=pow(.5+.5*sin(theta*9.+r*31.),7.)*smoothstep(.34,.89,r);
    vec3 edge=mix(vec3(.29,.001,.044),vec3(1.,.24,.052),clamp(tear+tips,0.,1.));
    gl_FragColor=vec4(edge,alpha*(tear*.83+tips*.36+(1.-smoothstep(.54,.79,r))*.91)*(1.-smoothstep(.89,1.25,r)));}`,
  {color:RED,blending:T.NormalBlending});
}

function ray(color,r1=.045,r2=.14){
  return fieldMesh(new T.CylinderGeometry(r1,r2,1,13,1,true),`void main(){
    float stream=pow(.5+.5*sin(q.x*55.+q.y*33.-t*32.),4.);
    float thread=.45+.55*stream;
    gl_FragColor=vec4(mix(tint,vec3(1.,.88,.59),stream*.73),alpha*thread);
  }`,{color});
}

function aim(mesh,a,b,width=1){
  const vector=b.clone().sub(a),distance=vector.length();
  mesh.position.copy(a).addScaledVector(vector,.5);
  mesh.scale.set(width,Math.max(.001,distance),width);
  if(distance>.001)mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),vector.normalize());
}

function fist(){
  const root=new T.Group(),red=luminous(0xa9183d,1,T.NormalBlending),gold=luminous(GOLD,1,T.NormalBlending);
  const palm=new T.Mesh(new T.SphereGeometry(.28,14,10),red);
  palm.scale.set(1.27,.72,.89);root.add(palm);
  for(let i=0;i<4;i++){
    const knuckle=new T.Mesh(new T.SphereGeometry(.105,9,8),red);
    knuckle.position.set(.16+(i%2)*.055,-.03+Math.sin(i)*.077,(i-1.5)*.103);root.add(knuckle);
  }
  const cuff=new T.Mesh(new T.CylinderGeometry(.183,.203,.19,14),gold);
  cuff.rotation.z=Math.PI/2;cuff.position.x=-.22;root.add(cuff);return root;
}

function gloveCoil(){
  const path=new T.CatmullRomCurve3(Array.from({length:73},(_,i)=>{
    const t=i/72,a=TAU*6*t;
    return new T.Vector3(t,.13*Math.cos(a),.13*Math.sin(a));
  }));
  return new T.Mesh(new T.TubeGeometry(path,72,.031,6,false),luminous(0xff963f,1,T.NormalBlending));
}

export class JackVFX{
  entries=new Map();
  payloads=new Map();
  frameSize=new T.Vector2();
  screenPoint=new T.Vector3();
  dummy=new T.Object3D();
  constructor(world){
    this.world=world;this.art=loadJackArt();this.bursts=new StageBursts(world);
    this.confetti=new T.BoxGeometry(1,.52,.15);
    this.countdown=document.createElement('div');
    this.countdown.className='jack-countdown';
    this.countdown.setAttribute('aria-hidden','true');
    this.countdown.hidden=true;
    world.host.append(this.countdown);
    this.frameTarget=new T.WebGLRenderTarget(1,1,{depthBuffer:true});
    this.screenScene=new T.Scene();this.screenCamera=new T.Camera();
    this.screenQuad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      depthTest:false,depthWrite:false,toneMapped:false,
      uniforms:{image:{value:this.frameTarget.texture},gray:{value:0},pulse:{value:0},origin:{value:new T.Vector2(.5,.5)}},
      vertexShader:`varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:`varying vec2 q;uniform sampler2D image;uniform float gray,pulse;uniform vec2 origin;
        void main(){
          vec2 d=q-origin;float r=length(d);
          float displace=sin(r*49.-pulse*13.)*pulse*.052*exp(-r*2.3);
          vec3 src=texture2D(image,clamp(q+d*displace,vec2(.001),vec2(.999))).rgb;
          float luma=dot(src,vec3(.2126,.7152,.0722));
          float ember=(1.-smoothstep(.065,.143,r))*smoothstep(.095,.42,src.r-src.g);
          vec3 color=mix(src,vec3(luma)*.69,gray*(1.-ember));
          gl_FragColor=vec4(color,1.);
          #include <colorspace_fragment>
        }`
    }));
    this.screenQuad.frustumCulled=false;this.screenScene.add(this.screenQuad);
  }

  create(unit){
    const cast=unit.jackCast,root=new T.Group(),box=makeJackBox(this.art);
    root.add(box.root);this.world.scene.add(root);
    const entry={root,box,star:cast.star,actorId:unit.id};
    if(cast.star===2){
      const glove=fist(),coil=gloveCoil();root.add(glove,coil);this.world.bloom.mark(coil);
      Object.assign(entry,{glove,coil});
    }
    if(cast.star===4){
      const vortex=rift(),beam=ray(RED,.19,.52);
      root.add(vortex,beam);this.world.bloom.mark(beam);
      Object.assign(entry,{vortex,beam});
    }
    if(cast.star===5)this.makeStage(entry,cast);
    this.entries.set(unit.id,entry);return entry;
  }

  makeStage(entry,cast){
    const {root}=entry,spec=JACK_SKILLS[5],offset=new T.Vector3(CENTER-cast.x,0,laneZ(cast.stageLane)-laneZ(cast.lane));
    const dark=new T.Mesh(new T.PlaneGeometry(15.3,12.35),luminous(0x230309,0,T.NormalBlending));
    dark.rotation.x=-Math.PI/2;dark.position.set(-cast.x,.105,-laneZ(cast.lane));dark.renderOrder=-7;
    const seal=radialSeal(6.9);seal.position.copy(offset).add(new T.Vector3(0,2.6,-1.65));seal.renderOrder=-4;
    const curtains=[curtain(),curtain()];curtains.forEach(node=>node.renderOrder=3);
    const spots=Array.from({length:5},(_,i)=>{
      const mesh=ray(i%2?GOLD:RED,.025,.73);root.add(mesh);this.world.bloom.mark(mesh);return mesh;
    });
    const bowSpot=ray(GOLD,.04,.78);root.add(bowSpot);
    const light=makeGlow(this.world.glow,GOLD,2.6,0);light.position.y=1.0;root.add(light);
    const floor=crackFloor();floor.position.x=offset.x;floor.position.z=offset.z;this.world.bloom.mark(floor);
    const shell=waterGlobe(0xe72a24,{shell:true});shell.position.copy(offset).add(new T.Vector3(0,.86,0));
    const core=new T.Mesh(new T.SphereGeometry(1,24,16),luminous(WHITE,0));
    core.position.copy(offset).add(new T.Vector3(0,1.43,0));this.world.bloom.mark(core);
    const flash=makeGlow(this.world.glow,0xff502d,2.6,0);flash.position.copy(core.position);
    const shock=[ring(WHITE,1,.027),ring(RED,1,.052),ring(PURPLE,1,.075)];
    for(const node of shock){node.position.copy(offset).add(new T.Vector3(0,.16,0));root.add(node);this.world.bloom.mark(node);}
    const finaleColumns=Array.from({length:5},(_,i)=>{
      const fire=column(i===2?WHITE:i%2?RED:GOLD,.43,3.92);
      fire.position.set(offset.x+(i-2)*.74,fire.position.y,offset.z+(i-2)*RULES.laneGap);
      root.add(fire);this.world.bloom.mark(fire);return fire;
    });
    const eyeRays=[ray(RED,.051,.13),ray(RED,.051,.13)];
    const trails=Array.from({length:3},()=>ray(0xff693d,.038,.162));
    for(const beam of [...eyeRays,...trails]){root.add(beam);this.world.bloom.mark(beam);}
    const scars=Array.from({length:5},(_,i)=>{
      const scar=fieldMesh(new T.PlaneGeometry(WIDTH,.25),`void main(){
        float jag=.13*sin(q.x*94.+t*4.)+.15*sin(q.x*52.);
        float core=exp(-abs(q.y-.5-jag)*14.);
        gl_FragColor=vec4(mix(tint,vec3(1.,.68,.30),core*.79),alpha*core);}`,{color:RED});
      scar.rotation.x=-Math.PI/2;scar.position.set(offset.x,.161,offset.z+(i-2)*RULES.laneGap);
      root.add(scar);this.world.bloom.mark(scar);return scar;
    });
    const props=cast.bombs.map(plan=>{
      const portal=rift(),warning=radialSeal(1.36),mini=makeJackBox(this.art,{head:false}),fire=column(RED,.26,1.88);
      const trail=ray(GOLD,.02,.099),ripple=ring(plan.index%2?RED:GOLD,1,.029);
      warning.rotation.x=-Math.PI/2;warning.position.set(plan.x-cast.x,.158,laneZ(plan.lane)-laneZ(cast.lane));
      fire.position.x=warning.position.x;fire.position.z=warning.position.z;
      ripple.position.copy(warning.position);
      const soot=new T.Sprite(new T.SpriteMaterial({map:this.world.glow,color:0x3c1227,
        opacity:0,transparent:true,depthWrite:false,toneMapped:false}));
      root.add(portal,warning,mini.root,trail,fire,ripple,soot);this.world.bloom.mark(fire);
      return {plan,portal,warning,mini,trail,fire,ripple,soot};
    });
    const bowBox=makeJackBox(this.art);root.add(bowBox.root);
    const apparition=new T.Sprite(new T.SpriteMaterial({map:this.art.face,color:0xff9b61,transparent:true,
      depthWrite:false,toneMapped:false,blending:T.AdditiveBlending}));
    apparition.position.copy(offset).add(new T.Vector3(0,2.70,.12));apparition.renderOrder=10;root.add(apparition);
    const smoke=Array.from({length:8},(_,i)=>{
      const node=new T.Sprite(new T.SpriteMaterial({map:this.world.glow,color:i%2?0x220715:0x4e1724,
        opacity:0,transparent:true,depthWrite:false,toneMapped:false}));root.add(node);return node;
    });
    const palette=[new T.Color(RED),new T.Color(GOLD),new T.Color(0xf66ac2),new T.Color(0xffe5a5),new T.Color(0x642c38)];
    const confetti=new T.InstancedMesh(this.confetti,luminous(0xffffff,.91,T.NormalBlending),192);
    confetti.frustumCulled=false;confetti.userData.borrowedGeometry=true;root.add(confetti);
    const rng=seededRandom(Math.round(cast.x*31)+cast.lane*421);
    const pieces=Array.from({length:confetti.instanceMatrix.count},(_,i)=>{
      const b=props[i%props.length],a=rng()*TAU;
      confetti.setColorAt(i,palette[i%palette.length]);
      return {x:b.warning.position.x,z:b.warning.position.z,t:b.plan.hit,a,rad:.45+rng()*1.65,
        y:.46+rng()*1.62,spin:3+rng()*12,size:.042+rng()*.12};
    });
    root.add(dark,seal,...curtains,floor,shell,core,flash);
    Object.assign(entry,{offset,dark,seal,curtains,spots,bowSpot,light,floor,shell,core,flash,shock,
      finaleColumns,eyeRays,trails,scars,props,bowBox,apparition,smoke,confetti,pieces,spec});
  }

  drawCast(entry,unit,age,cast,reduced){
    entry.root.position.set(cast.x,0,laneZ(cast.lane));
    if(cast.star===5){this.drawStage(entry,cast,age,reduced);return;}
    const spec=JACK_SKILLS[cast.star],{box}=entry,d=cast.direction;
    const wind=bell(age,0,spec.duration),scale=cast.star===1?.40+age/spec.duration*.31:
      cast.star===4?.49+.49*cast.ammo.length/spec.cap:.48;
    box.root.scale.setScalar(scale);
    box.root.position.set(d*.50,cast.star===2?.65+wind*.66:.12+wind*.27,0);
    const rocks=cast.star===2?[.09,.23,.37].reduce((v,at)=>v+envelope(age,at-.065,at,at+.07),0):1;
    box.root.rotation.set(.08*Math.sin(age*28)*rocks,d*Math.sin(age*14)*.21,.19*Math.cos(age*23)*rocks);
    const open=cast.star===1?p(age,1.19,1.43):cast.star===2?p(age,.37,spec.extend)*(1-p(age,1.21,1.48)):
      cast.star===4?1-p(age,spec.finish,spec.duration):.3*wind;
    const length=cast.star===1?open*.92:cast.star===4?bell(age,spec.reflect,spec.duration)*1.19:0;
    const seam=cast.star===4?Math.min(1,cast.ammo.length/(spec.cap*.70))*(1-p(age,spec.finish,spec.duration)):
      cast.star===1?p(age,.26,1.4)*.81:0;
    poseJackBox(box,{open,length,eye:open*.43,crank:age*24,mouth:length*.62,seam});
    box.root.visible=age<spec.duration;
    if(entry.glove){
      const extension=spec.cells*RULES.cell*p(age,spec.extend,spec.reach);
      const distance=Math.min(extension,cast.hit?Math.abs(cast.contact-cast.x):Infinity);
      const x=d*distance*(1-p(age,1.06,spec.duration));
      entry.glove.visible=entry.coil.visible=Math.abs(x)>.39;
      entry.glove.position.set(x,.89,0);entry.glove.scale.set(d*.91,.91,.91);
      entry.coil.position.set(d*.39,.89,0);entry.coil.scale.set(x-d*.39,1,1);
    }
    if(entry.vortex){
      const a=1-p(age,spec.absorb-.08,spec.reflect),beam=bell(age,spec.finish-.045,spec.duration);
      entry.vortex.position.set(d*.58,.90,0);
      entry.vortex.quaternion.copy(this.world.camera.quaternion);entry.vortex.rotateZ(age*5);
      entry.vortex.scale.setScalar(.74+.69*cast.ammo.length/spec.cap);
      shader(entry.vortex,age,a*.89);
      const mouth=entry.root.worldToLocal(box.jaw.getWorldPosition(new T.Vector3()));
      aim(entry.beam,mouth,new T.Vector3(d*(.85+beam*6.6),.52,0),1+beam*2.1);
      shader(entry.beam,age,beam*.94);
      entry.beam.visible=beam>.01;
    }
  }

  drawStage(entry,cast,age,reduced){
    const {offset,box,spec,seal,light,floor,core,flash,shell}=entry,blast=jackBlastAt(spec);
    const {land,openAt,bowAt}=spec,close=p(age,spec.curtainAt,spec.duration),intro=p(age,0,.76);
    const fade=1-p(age,blast+.05,bowAt);
    const collapse=p(age,spec.collapse,spec.holdAt),hold=age+1e-8>=spec.holdAt&&age+1e-8<blast;
    entry.dark.material.opacity=.64*intro*(.54+.46*fade);
    if(age>=blast)entry.dark.material.opacity*=1-close;
    seal.quaternion.copy(this.world.camera.quaternion);seal.rotateZ(-Math.min(age,spec.holdAt)*.44);
    shader(seal,age*.67,intro*fade*(reduced?.36:.67)*(1-collapse*.73));
    entry.curtains.forEach((node,i)=>{
      const side=i*2-1,open=p(age,0,.88);
      node.quaternion.copy(this.world.camera.quaternion);
      node.position.copy(offset).add(new T.Vector3(side*lerp(3.65,6.45,open*(1-close)),1.67,-.16));
      shader(node,age,(1-p(age,spec.curtainAt+.13,spec.duration))*(reduced?.58:.89));
    });
    entry.spots.forEach((spot,i)=>{
      const gate=intro*(1-p(age,blast+.06+i*.053,blast+.26+i*.064))*(1-collapse*.86);
      const start=offset.clone().add(new T.Vector3((i-2)*2.58,4.95,-1.65+(i%2)*.18));
      const end=offset.clone().add(new T.Vector3((i-2)*1.48+Math.sin(age*3+i)*1.85,.09,(i-2)*.83));
      aim(spot,start,end,1+.28*i);
      shader(spot,age,gate*(reduced?.125:age<spec.throwAt?.20:.29));
    });
    const bow=envelope(age,bowAt,bowAt+.24,spec.duration);
    aim(entry.bowSpot,new T.Vector3(0,4.6,-.73),new T.Vector3(0,.12,0),1.38);
    shader(entry.bowSpot,age,bow*(reduced?.34:.64));
    const air=p(age,spec.throwAt,spec.fallAt),drop=p(age,spec.fallAt,land),launch=age<spec.throwAt;
    const beat=spec.beats.reduce((v,at)=>Math.max(v,envelope(age,at-.10,at,at+.18)),0);
    const squash=envelope(age,land,land+.047,openAt+.06);
    const opened=p(age,openAt,openAt+.13)*(1-collapse);
    const spin=TAU*2*p(age,spec.spinStart,spec.spinEnd);
    const extension=p(age,openAt,openAt+.18)*(1-collapse);
    const length=extension*(1.06+.22*Math.sin((age-openAt)*18)+envelope(age,openAt,openAt+.19,openAt+.53)*.63);
    const swing=p(age,openAt+.12,openAt+.35)*(1-collapse),bendX=Math.sin(spin)*.59*swing;
    const bendZ=opened*.88+Math.cos(spin)*.30*swing;
    const spiraling=TAU*3*air;
    const scale=launch?.48*Math.cbrt(1+2*beat):lerp(lerp(.68,Math.cbrt(8)*1.13,p(age,spec.throwAt,land-.13)),.10,collapse);
    const actor=this.world.actors.entries.get(entry.actorId);
    const hand=actor?entry.root.worldToLocal(actor.sprite.localToWorld(new T.Vector3(-.078,.40,.28))):
      new T.Vector3(cast.direction*.34,.60,.13);
    const y=launch?hand.y+Math.sin(age*28)*.06:lerp(hand.y,3.54,Math.sin(air*Math.PI*.50))*(1-drop**1.76);
    box.root.visible=age<spec.holdAt;
    box.root.position.set(lerp(hand.x,offset.x,air),y,lerp(hand.z,offset.z,air));
    box.root.scale.set(scale*(1+squash*.18),scale*(1-squash*.19),scale*(1+squash*.18));
    box.root.rotation.set(launch?Math.sin(age*43)*.1:Math.sin(spiraling)*.12*(1-drop),spiraling+cast.direction*launch*.21,launch?beat*.18:Math.sin(spiraling)*.19*(1-drop));
    poseJackBox(box,{open:opened,length,bendX,bendZ,turn:spin,tilt:Math.sin(spin)*.24,eye:opened,
      mouth:opened*(.71+.29*Math.sin(age*22)),crank:age*41,seam:launch?beat*.91:collapse*(1-collapse)*2.8});
    if(!launch&&age<land)this.frameClosedBox(box.root);
    const lidLaunch=bell(age,openAt,openAt+.55);
    box.lid.position.set(.33*lidLaunch,.84+.95*lidLaunch,-.45-.92*lidLaunch);
    box.lid.rotation.z=lidLaunch*.43;
    entry.trails.forEach((beam,i)=>{
      const move=age>=spec.throwAt&&age<land,loc=box.root.position;
      const leak=launch&&beat>.14;
      beam.visible=move||leak;
      if(!beam.visible)return;
      if(leak){
        const a=age*3+i*TAU/3,start=loc.clone().add(new T.Vector3(Math.cos(a)*.30,scale*.82,Math.sin(a)*.20));
        aim(beam,start,start.clone().add(new T.Vector3(Math.cos(a)*beat,.23+beat*.42,Math.sin(a)*beat)),.46);
        shader(beam,age,beat*.74);return;
      }
      const a=spiraling+drop*TAU+i*TAU/3,start=loc.clone().add(new T.Vector3(Math.cos(a)*scale*.46,.68*scale,Math.sin(a)*scale*.54));
      const end=start.clone().add(new T.Vector3(-cast.direction*.47+Math.sin(a-.72)*.80,drop>.01?.87+drop*1.65:-.78,Math.cos(a-.72)*1.15));
      aim(beam,start,end,1.2);shader(beam,age,.77);
    });
    const laser=age>=spec.laserAt&&age<spec.laserAt+spec.laserDuration;
    const seek=p(age,spec.laserAt,spec.laserAt+spec.laserDuration);
    const rootMatrix=entry.root;
    entry.eyeRays.forEach((ray,index)=>{
      ray.visible=laser;
      if(!laser)return;
      const eye=rootMatrix.worldToLocal(box.eyes[index].getWorldPosition(new T.Vector3()));
      const point=offset.clone().add(new T.Vector3((4.65+index*.24)*Math.cos(seek*TAU*2+index*.45),.22,
        (2.28+index*.17)*Math.sin(seek*TAU*2+index*.53)));
      aim(ray,eye,point,1.52);shader(ray,age,reduced?.47:.94);
    });
    entry.scars.forEach((scar,i)=>{
      const sweep=Math.exp(-Math.abs(Math.sin(seek*TAU*2)-(i-2)*.46)*3.8);
      shader(scar,age,laser?sweep*.78:0);
    });
    const fire=p(age,blast,blast+spec.afterglow-.13),detonating=age>=blast&&fire<1;
    const impact=p(age,land,land+.48),seams=age>=land&&age<land+.48?(1-impact)**1.3:0;
    shader(floor,age,(seams*.70+(detonating?(1-fire)**.70:0))*(reduced?.57:.94));
    floor.material.uniforms.web.value=age<blast?.12:.95;
    const heldClock=Math.min(age,spec.holdAt);
    core.visible=age>=spec.collapse&&(age<blast||fire<1);
    core.scale.setScalar(detonating?.14+fire*3.35:hold?.19:lerp(.68,.19,collapse));
    core.material.color.setHex(age<blast?0xef3925:WHITE);
    core.material.opacity=detonating?(reduced?.35:.80)*(1-fire)**2:collapse*.89;
    flash.scale.setScalar(detonating?2.5+fire*6:1.25);
    flash.material.opacity=(age>=blast?(reduced?.18:.58)*(1-fire)**1.85:collapse*.38)*this.world.flashScale;
    shell.visible=detonating;
    shell.scale.set(1+fire*6.7,.33+fire*2.7,.7+fire*5.0);
    shell.material.uniforms.t.value=heldClock;shell.material.uniforms.alpha.value=(1-fire)**1.62*(reduced?.51:.89);
    entry.shock.forEach((wave,i)=>{
      const introPulse=spec.beats[i],opening=age>=introPulse&&age<introPulse+.33;
      const begin=age>=blast?blast:land;
      const elapsed=p(age,begin+i*.053,begin+.37+i*.131),impact=age>=begin+i*.053&&elapsed<1;
      wave.visible=opening||impact;
      if(!wave.visible)return;
      const reach=opening?p(age,introPulse,introPulse+.33):elapsed,travel=opening?1.83:age<blast?4.05:6.65;
      wave.position.set(opening?0:offset.x,.157,opening?0:offset.z);
      wave.scale.set(.35+reach*travel,.34+reach*travel*.76,1);
      wave.material.opacity=(1-reach)**1.65*(reduced?.49:.93);
    });
    entry.finaleColumns.forEach((beam,i)=>{
      const start=blast+[.174,.055,0,.112,.236][i];
      const cue=envelope(age,start,start+.05,start+.44);
      shader(beam,age,cue*(reduced?.53:.90));
    });
    this.drawBombs(entry,age,collapse,reduced);
    this.drawDebris(entry,age,reduced);
    const cheer=envelope(age,blast+.08,blast+.29,blast+spec.afterglow);
    entry.apparition.scale.set(3.2+cheer*.43,3.38+cheer*.45,1);
    entry.apparition.material.opacity=cheer*(reduced?.27:.61);
    entry.smoke.forEach((node,i)=>{
      const at=blast+.08+i*.027,flow=p(age,at,spec.duration);
      node.position.copy(offset).add(new T.Vector3((i-3.5)*.41*(1+flow),.36+flow*2.15,(i%3-1)*.39));
      node.scale.setScalar(.69+flow*2.1+(i%3)*.28);
      node.material.opacity=envelope(age,at,bowAt-.14,spec.duration)*(reduced?.30:.55);
    });
    const {bowBox}=entry;
    bowBox.root.visible=age>=bowAt&&age<spec.duration;
    const shakeAt=bowAt+.06,shakeTime=.31;
    const shaking=age>=shakeAt&&age<shakeAt+shakeTime?Math.sin((age-shakeAt)/shakeTime*TAU*2):0;
    bowBox.root.position.copy(hand);bowBox.root.position.y+=.054*shaking;
    bowBox.root.scale.setScalar(.49*p(age,bowAt,bowAt+.13));bowBox.root.rotation.z=.19*shaking;
    const greeting=envelope(age,bowAt+.35,bowAt+.48,spec.duration-.11);
    poseJackBox(bowBox,{open:greeting,length:.94*greeting,tilt:.35*greeting,mouth:greeting*.78,crank:shaking});
    light.material.opacity=bow*.69;
  }

  frameClosedBox(box){
    const camera=this.world.camera;
    box.updateWorldMatrix(true,false);
    camera.updateWorldMatrix(true,false);
    const point=this.screenPoint;
    const top=Math.max(...closedCorners.map(corner=>point.copy(corner).applyMatrix4(box.matrixWorld).project(camera).y));
    if(top<=.84)return;
    const bottom=point.set(0,0,0).project(camera).y,above=point.set(0,1,0).project(camera).y;
    box.position.y=Math.max(0,box.position.y-(top-.84)/(above-bottom));
  }

  drawBombs(entry,age,collapse,reduced){
    const center=entry.core.position;
    for(const {plan,portal,warning,mini,trail,fire,ripple,soot} of entry.props){
      const a=plan.index*TAU/entry.props.length,opening=envelope(age,plan.release-.075,plan.release,plan.release+.235);
      const flight=p(age,plan.release,plan.hit);
      const start=entry.offset.clone().add(new T.Vector3(Math.cos(a)*1.79,.89+Math.sin(a*1.7)*.48,Math.sin(a)*1.29));
      portal.visible=opening>.005;
      portal.position.copy(start);portal.quaternion.copy(this.world.camera.quaternion);portal.rotateZ(a+age*2.7);
      shader(portal,age,opening*.87);
      mini.root.visible=age>=plan.release&&flight<1;
      const target=warning.position;
      const arc=Math.sin(Math.PI*flight)*(1.25+(plan.index%4)*.27);
      mini.root.position.copy(start).lerp(target,flight);mini.root.position.y+=arc;
      mini.root.scale.setScalar(.28+(plan.index%4)*.029);
      mini.root.rotation.set(flight*TAU*(1+plan.index%2),flight*TAU*.83,flight*TAU*plan.side);
      trail.visible=mini.root.visible;
      if(trail.visible){
        const tail=mini.root.position.clone().lerp(start,.17).add(new T.Vector3(0,.28,0));
        aim(trail,mini.root.position,tail,1.15);shader(trail,age,.87);
      }
      warning.visible=flight>.53&&flight<1;
      warning.rotation.z=-age*10-plan.index*.32;
      shader(warning,age,p(flight,.53,.71)*.93);
      const recent=p(age,plan.hit,plan.hit+.28),fireAlpha=age>=plan.hit?(1-recent)**1.72*(1-collapse):0;
      fire.visible=fireAlpha>.004;shader(fire,age,fireAlpha*(reduced?.49:.84));
      ripple.visible=fire.visible;ripple.scale.setScalar(.16+recent*1.47);ripple.material.opacity=fireAlpha;
      const drift=p(Math.min(age,entry.spec.collapse),plan.hit,plan.hit+.68),smoke=age>=plan.hit?(1-drift)**.76:0;
      const angle=collapse*TAU*.62,dx=warning.position.x-center.x,dz=warning.position.z-center.z;
      soot.position.set(center.x+(dx*Math.cos(angle)-dz*Math.sin(angle))*(1-collapse),
        lerp(.29+drift*.89,center.y,collapse),center.z+(dz*Math.cos(angle)+dx*Math.sin(angle))*(1-collapse));
      soot.scale.setScalar((.65+drift*1.21)*(1-p(collapse,.68,1)));
      soot.material.opacity=smoke*(1-collapse)*(reduced?.24:.55);
      soot.visible=soot.material.opacity>.005;
      fire.position.x=ripple.position.x=soot.position.x;
      fire.position.z=ripple.position.z=soot.position.z;
      ripple.position.y=lerp(warning.position.y,center.y,collapse);
      fire.scale.y=1-collapse;
    }
  }

  drawDebris(entry,age,reduced){
    const {confetti,pieces,offset,core,spec}=entry,blast=jackBlastAt(spec);
    const vacuum=p(age,spec.collapse,spec.holdAt),after=p(age,blast,spec.duration);
    confetti.visible=age<spec.holdAt||age>=blast;
    if(!confetti.visible)return;
    confetti.count=reduced?72:pieces.length;
    for(let i=0;i<confetti.count;i++){
      const part=pieces[i],t=Math.max(0,Math.min(age,spec.collapse)-part.t);
      const dx=part.x+Math.cos(part.a)*t*part.rad,dz=part.z+Math.sin(part.a)*t*part.rad;
      this.dummy.rotation.set(age*part.spin+i,age*part.spin*.33,part.a+age*3);
      if(age>=blast){
        const spread=.26+after*7.1*part.rad*.46;
        this.dummy.position.set(offset.x+Math.cos(part.a)*spread,.23+Math.sin(after*Math.PI*.93)*part.y*2.5+(i%7)*.14,offset.z+Math.sin(part.a)*spread*.73);
        this.dummy.scale.setScalar(part.size*(1-after)**.62);
      }else{
        const angle=vacuum*TAU*.84,r=1-vacuum;
        const x=dx-offset.x,z=dz-offset.z;
        this.dummy.position.set(offset.x+r*(x*Math.cos(angle)-z*Math.sin(angle)),
          lerp(.19+Math.max(0,t*(part.y*3.7-t*5.4)),core.position.y,vacuum),
          offset.z+r*(z*Math.cos(angle)+x*Math.sin(angle)));
        this.dummy.scale.setScalar(t>0?part.size*Math.min(1,t*28)*(1-p(vacuum,.73,1)):0);
      }
      this.dummy.updateMatrix();confetti.setMatrixAt(i,this.dummy.matrix);
    }
    confetti.instanceMatrix.needsUpdate=true;
  }

  drawPayload(payload,time){
    let entry=this.payloads.get(payload.id);
    if(!entry){
      const root=new T.Group(),model=payload.type==='mini'?makeJackBox(this.art):null;
      const shot=model?null:new T.Mesh(new T.SphereGeometry(.117,12,9),luminous(tintOf(payload.ammo.element),.94));
      const trail=ray(model?GOLD:tintOf(payload.ammo.element),.019,.069),footWave=model&&ring(GOLD,.37,.023);
      root.add(model?model.root:shot,trail);this.world.scene.add(root);
      if(footWave)root.add(footWave);
      if(shot)this.world.bloom.mark(shot);
      this.payloads.set(payload.id,entry={root,model,shot,trail,footWave});
    }
    const {root,model,shot,trail,footWave}=entry;
    root.visible=time>=payload.start;
    if(!root.visible)return;
    const age=time-payload.start,flight=p(time,payload.start,payload.start+JACK_SKILLS[3].airTime);
    const hazard=1-p(time,payload.until-.20,payload.until);
    const row=model?lerp(payload.originLane,payload.lane,flight):lerp(payload.originLane,payload.lane,p(age,0,.19));
    const bounce=flight<1?Math.sin(flight*Math.PI)*.97:Math.abs(Math.sin(age*13.2))*.32;
    root.position.set(payload.x,0,laneZ(row));
    if(model){
      model.root.position.y=.09+bounce;
      model.root.scale.setScalar(.35);
      model.root.rotation.z=payload.direction*(flight<1?flight*TAU:Math.sin(age*12)*.18);
      poseJackBox(model,{open:1-hazard,length:(1-hazard)*.76,tilt:.24,crank:age*11});
      const ripple=((age-JACK_SKILLS[3].airTime)*13.2/Math.PI)%1;
      footWave.visible=flight>=1;footWave.position.y=.15;
      footWave.scale.setScalar(.64+ripple*1.14);footWave.material.opacity=(1-ripple)**1.6*.66;
    }else shot.position.y=.79+Math.sin(age*16)*.08;
    aim(trail,new T.Vector3(0,model?.19+bounce:.75,0),new T.Vector3(-payload.direction*.54,model?.10+bounce:.70,0),1);
    shader(trail,age,.54);
  }

  event(e,reduced){
    const options={
      jackSelfBlast:{color:GOLD,jet:3.0,radius:3.00,life:.72,dirt:true},
      jackPunch:{color:GOLD,jet:0,radius:1.14,life:.45,blades:true},
      jackMiniBlast:{color:e.index%2?GOLD:RED,jet:1.6,radius:1.28,life:.46,dirt:true},
      jackAbsorb:{color:tintOf(e.element),rings:false,radius:.48,life:.25},
      jackReflectedHit:{color:tintOf(e.element),rings:false,radius:.56,life:.30},
      jackWave:{color:RED,radius:2.11,life:.46},
      jackLand:{color:0xffa359,jet:1.45,radius:3.41,life:.53,dirt:true},
      jackFinale:{color:WHITE,radius:5.35,life:.52,lightning:true}
    }[e.type];
    if(options)this.bursts.spawn(e,{...options,count:reduced?5:e.type==='jackFinale'?46:e.type==='jackLand'?36:17});
  }

  update(b,reduced){
    const present=new Set(),items=new Set();
    this.screen=null;
    let digit;
    for(const u of b.units)if(u.hp>0&&u.jackCast){
      const cast=u.jackCast,age=b.time-cast.start;
      present.add(u.id);
      let entry=this.entries.get(u.id);
      if(entry?.star!==cast.star&&entry){releaseStage(entry.root);entry=null;}
      this.drawCast(entry??this.create(u),u,age,cast,reduced);
      if(cast.star===5){
        const spec=JACK_SKILLS[5],blast=jackBlastAt(spec);
        const beat=spec.beats.findLastIndex(at=>age>=at);
        if(digit===undefined&&beat>=0&&age<spec.throwAt)digit=3-beat;
        const gray=p(age,spec.collapse,spec.holdAt)*(1-p(age,blast,blast+.047));
        const pulse=age>=blast?(1-p(age,blast,blast+.20))**1.35:0;
        const hold=age+1e-8>=spec.holdAt&&age+1e-8<blast;
        if((gray||pulse||hold)&&(!this.screen||gray+pulse>this.screen.gray+this.screen.pulse))
          this.screen={id:u.id,gray,pulse,hold,lane:cast.stageLane};
      }
    }
    this.countdown.hidden=digit===undefined;
    if(digit!==undefined&&this.countdown.textContent!==String(digit))this.countdown.textContent=String(digit);
    for(const payload of b.jackPayloads??[]){items.add(payload.id);this.drawPayload(payload,b.time);}
    for(const [id,entry] of this.entries)if(!present.has(id)){releaseStage(entry.root);this.entries.delete(id);}
    for(const [id,entry] of this.payloads)if(!items.has(id)){releaseStage(entry.root);this.payloads.delete(id);}
    this.bursts.update(b.time,reduced);
  }

  render(renderer,scene,camera,reduced,cue=this.screen){
    if(!cue){this.frozen=null;return false;}
    renderer.getDrawingBufferSize(this.frameSize);
    const width=Math.round(this.frameSize.x*.83),height=Math.round(this.frameSize.y*.83);
    if(width!==this.frameTarget.width||height!==this.frameTarget.height){
      this.frameTarget.setSize(Math.max(1,width),Math.max(1,height));this.frozen=null;
    }
    if(!cue.hold||this.frozen!==cue.id){
      renderer.setRenderTarget(this.frameTarget);
      try{renderer.render(scene,camera);}finally{renderer.setRenderTarget(null);}
      this.frozen=cue.hold?cue.id:null;
    }
    this.screenPoint.set(cue.x??CENTER,cue.y??1.43,laneZ(cue.lane));scene.localToWorld(this.screenPoint);this.screenPoint.project(camera);
    const uniforms=this.screenQuad.material.uniforms;
    uniforms.origin.value.set(.5+.5*this.screenPoint.x,.5+.5*this.screenPoint.y);
    uniforms.gray.value=cue.gray*this.world.flashScale;
    uniforms.pulse.value=reduced?0:cue.pulse*this.world.flashScale;
    renderer.render(this.screenScene,this.screenCamera);
    return true;
  }

  get lit(){return this.entries.size||this.payloads.size||this.bursts.live.length;}
  suppressSound(b){
    const spec=JACK_SKILLS[5];
    return b.units.some(u=>u.jackCast?.star===5&&b.time-u.jackCast.start>=spec.collapse&&b.time-u.jackCast.start<jackBlastAt(spec));
  }
  clear(){
    for(const entry of [...this.entries.values(),...this.payloads.values()])releaseStage(entry.root);
    this.entries.clear();this.payloads.clear();this.bursts.clear();this.frozen=null;this.screen=null;
    this.countdown.hidden=true;
  }
  dispose(){
    this.clear();this.bursts.dispose();this.confetti.dispose();this.frameTarget.dispose();
    releaseStage(this.screenQuad);
    this.countdown.remove();
    for(const texture of Object.values(this.art))texture.dispose();
  }
}
