import {SHELL_STARS} from './shell-zombie-skill.js';
import {ShellAssets,ShellChoreography,shellEvent} from './shell-vfx.js';
import * as T from './three.js';
import {CONE} from './cone-skill.js';
import {BUCKET} from './bucket-skill.js';
import {DUCKY} from './ducky-skill.js';
import {armoredDucky} from './armored-ducky-skill.js';
import {RULES,laneZ} from './config.js';
import {NORMAL_STARS} from './normal-zombie-skill.js';
import {SHIELD_STARS} from './shield-zombie-skill.js';
import {meleePose} from './zombie-melee-pose.js';
import {ShieldChoreography,ShieldModels} from './shield-vfx.js';
import {MeleeSplinters,TAU,clamp,energySurface,groundPoint,progress,releaseMesh,setEnergy,smooth} from './melee-visuals.js';

const GOLD=0xffc773,SILVER=0xd7f1ff,EMBER=0xeb484d,GREEN=0x9dd771,DARK=0x29392d;
const SHIELD_FINALE=SHIELD_STARS[4];
const MARKS={
  steelJudgment:['lattice',GOLD],undeadMark:['claw',EMBER],earthJudgment:['fissure',0xe09b56],
  danceJudgment:['lattice',0xbc85ff],kingJudgment:['lattice',0xffd47f]
};
const DEATHS={steel:['lattice',GOLD,.19,20],undead:['claw',EMBER,.035,9],
  earth:['fissure',0xc9ae7e,.18,24],dance:['lattice',0xc48dff,.12,14],king:['lattice',0xffd47f,.12,15]};

class NormalChoreography{
  constructor(world,cast,reduced){
    this.world=world;this.cast=cast;this.reduced=reduced;
    this.root=new T.Group();world.scene.add(this.root);
    this.mist=energySurface(world,DARK,'haze');
    this.mist.rotation.x=-Math.PI/2;this.root.add(this.mist);
    this.eyes=[];
    this.echoes=[];
    if(cast.star>=3){
      for(let i=0;i<2;i++){
        const spot=new T.Sprite(new T.SpriteMaterial({map:world.glow,color:EMBER,transparent:true,
          depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));
        world.bloom.mark(spot);this.root.add(spot);this.eyes.push(spot);
      }
      if(!reduced){
        for(let i=0;i<3;i++){
          const geometry=new T.PlaneGeometry(1,1).translate(0,.5,0);
          const material=new T.MeshBasicMaterial({color:i%2?0x496443:0x273e28,transparent:true,
            depthWrite:false,alphaTest:.025,side:T.DoubleSide});
          const echo=new T.Mesh(geometry,material);echo.visible=false;this.root.add(echo);
          this.echoes.push(echo);
        }
      }
    }
    if(cast.star===4){this.cracks=energySurface(world,0x78ae55,'fissure');this.root.add(this.cracks);}
    if(cast.star===5){this.claw=energySurface(world,EMBER,'claw');this.root.add(this.claw);}
    this.point=new T.Vector3();this.offset=new T.Vector3();
  }
  update(u,time){
    const {cast,world,point,offset}=this,age=time-u.meleeCast.started,s=NORMAL_STARS[cast.star-1];
    const actor=world.actors.entries.get(u.id);
    if(!actor)return;
    const {sprite,root}=actor,pose=meleePose(u,time);
    const body=point.copy(root.position).add(sprite.position);
    const charge=smooth(age,.02,.44)*(1-smooth(age,s.duration-.43,s.duration));
    this.mist.position.set(u.x,.155,laneZ(u.lane));
    setEnergy(this.mist,{width:cast.star>=4?1.6:1.1,height:.70,strength:charge*(cast.star>=4?.64:.20),age:age*.36});
    const sign=world.mirrored?-1:1;
    for(const [i,spot] of this.eyes.entries()){
      offset.set((-cast.direction*.075*sign+(i-.5)*.065),Math.abs(sprite.scale.y)*.832,.075);
      spot.position.copy(body).add(offset.applyQuaternion(sprite.quaternion));
      spot.scale.setScalar(.095+pose.eye*.075);
      spot.material.opacity=pose.eye*(i===0?.89:.50);
      spot.visible=pose.eye>.02;
    }
    const awaken=cast.star>=4?smooth(age,.06,.30)*(1-smooth(age,.43,.80)):0;
    const rush=cast.star===5?smooth(age,.79,.95)*(1-smooth(age,2.03,2.38)):
      cast.star===3?smooth(age,.40,.52)*(1-smooth(age,.71,.90)):.36*charge;
    for(const [i,echo] of this.echoes.entries()){
      const stride=(i+1)*.14,shift=cast.direction*(stride*rush+Math.sin(age*18+i)*.08*awaken);
      echo.visible=awaken+rush>.025;
      echo.position.copy(body);echo.position.x-=shift;
      echo.position.y+=(i-1)*awaken*.045;
      echo.quaternion.copy(sprite.quaternion);
      echo.rotateZ(Math.sin(age*12+i)*.14*awaken);
      echo.scale.copy(sprite.scale).multiplyScalar(1-i*.045+awaken*.08);
      echo.material.map=sprite.material.map;
      echo.geometry.attributes.uv.copy(sprite.geometry.attributes.uv);
      echo.geometry.attributes.uv.needsUpdate=true;
      echo.material.opacity=((.37-i*.082)*awaken+(.38-i*.074)*rush)*(cast.star===5?1:.75);
      echo.renderOrder=-1;
    }
    if(this.cracks){
      this.cracks.position.copy(body);this.cracks.position.y+=.49;
      this.cracks.quaternion.copy(sprite.quaternion);
      setEnergy(this.cracks,{width:.39,height:.58,strength:charge*.39,age:1});
    }
    if(this.claw){
      const clawCharge=smooth(age,2.24,2.69)*(1-smooth(age,s.judge,3.06));
      this.claw.position.copy(body);this.claw.position.x+=cast.direction*(.33+pose.reach*.55);this.claw.position.y+=.55;
      this.claw.quaternion.copy(sprite.quaternion);this.claw.rotateZ(.54*cast.direction*sign);
      setEnergy(this.claw,{size:.30+clawCharge*.14,strength:clawCharge*.90});
    }
  }
  dispose(){
    for(const mesh of [this.mist,this.cracks,this.claw,...this.echoes])if(mesh)releaseMesh(mesh);
    for(const eye of this.eyes)eye.material.dispose();
    this.root.removeFromParent();
  }
}

class MeleeScreen{
  constructor(){
    this.target=new T.WebGLRenderTarget(1,1,{minFilter:T.LinearFilter,magFilter:T.LinearFilter});
    this.scene=new T.Scene();this.camera=new T.Camera();this.size=new T.Vector2();
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{image:{value:this.target.texture},dim:{value:0},gray:{value:0},bend:{value:0},clock:{value:0},aim:{value:new T.Vector2(.5,.48)}},
      vertexShader:'varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`varying vec2 tex;uniform sampler2D image;uniform float dim,gray,bend,clock;uniform vec2 aim;
        void main(){
          vec2 p=(tex-aim)*vec2(1.7,1.);
          float r=length(p),center=1.-smoothstep(0.,.56,r);
          float lens=sin(r*31.-clock*9.)*exp(-abs(r-.32)*10.);
          vec2 shift=(tex-aim)*lens*bend;
          vec3 c=texture2D(image,tex+shift).rgb;
          float lum=dot(c,vec3(.2126,.7152,.0722));
          float flare=smoothstep(.13,.62,c.r)*smoothstep(.12,.36,c.r-c.b);
          c=mix(c,vec3(lum),gray*(1.-flare));
          c*=1.-dim*(.62+.38*(1.-center))*(1.-flare*.72);
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`,depthTest:false,depthWrite:false,toneMapped:false}));
    this.quad.frustumCulled=false;this.scene.add(this.quad);
  }
  render(renderer,scene,camera,age,reduced,shell,flashScale){
    if(age===undefined&&!shell)return false;
    const u=this.quad.material.uniforms;
    u.aim.value.set(.50,.48);
    if(shell&&(shell.star===5||age===undefined)){
      const {age:t,star,point}=shell,s=SHELL_STARS[star-1];
      const rise=smooth(t,.52,s.land??s.release),fade=1-smooth(t,s.impact??s.release,(s.recall??s.release)+.33);
      const crush=star===5?smooth(t,s.compress,s.hold)*(1-smooth(t,s.impact,s.impact+.25)):0;
      const ripple=star===3?Math.sin(Math.PI*progress(t,s.release,s.duration))*.056:0;
      u.clock.value=star===5&&t<s.drop?Math.min(t,s.hold):t;
      u.dim.value=star===5?rise*fade*(reduced?.19:.49):0;
      u.gray.value=crush*.67;
      u.bend.value=reduced?0:rise*.025*fade+crush*.062+ripple;
      const aim=point.clone().applyMatrix4(scene.matrixWorld).project(camera);
      u.aim.value.set(clamp(.5+.5*aim.x,.18,.82),clamp(.5+.5*aim.y,.18,.81));
    }else{
      const s=SHIELD_FINALE,fade=1-smooth(age,s.impact,s.recall+.23),dim=smooth(age,.30,1.41)*fade;
      u.clock.value=age<s.drop?Math.min(age,s.hold):age;
      u.dim.value=dim*(reduced?.23:.57);
      u.gray.value=smooth(age,s.compress,s.compress+.56)*fade*.92;
      u.bend.value=reduced?0:(smooth(age,s.compress,s.hold)*(1-smooth(age,s.impact,s.impact+.16))*.058+
        smooth(age,s.orbitStart,s.orbitStart+.21)*(1-smooth(age,s.compress,s.compress+.18))*.012);
    }
    u.dim.value*=flashScale;u.gray.value*=flashScale;u.bend.value*=flashScale;
    if(u.dim.value+u.bend.value+u.gray.value<=.001)return false;
    renderer.getDrawingBufferSize(this.size);
    if(this.target.width!==this.size.x||this.target.height!==this.size.y)this.target.setSize(this.size.x,this.size.y);
    renderer.setRenderTarget(this.target);
    try{renderer.render(scene,camera);}finally{renderer.setRenderTarget(null);}
    renderer.render(this.scene,this.camera);
    return true;
  }
  dispose(){this.target.dispose();releaseMesh(this.quad);}
}

export class ZombieMeleeVFX{
  constructor(world){
    this.world=world;this.entries=new Map();this.marks=new Map();this.effects=[];
    this.shields=new ShieldModels(world);
    this.shells=new ShellAssets();
    this.splinters=new MeleeSplinters(world);
    this.screen=new MeleeScreen();
    this.flares=new Map();
  }
  surface(x,lane,time,style,color,{life=.42,delay=0,width=1,height=width,y=.16,air=false,rotation=0,strength=1}={}){
    const mesh=energySurface(this.world,color,style);
    mesh.position.copy(groundPoint(x,lane,y));
    this.world.scene.add(mesh);
    this.effects.push({mesh,style,from:time+delay,life,width,height,air,rotation,strength});
    return mesh;
  }
  crown(time,x=0,lane=4,{width=8,height=5.7,life=.49,strength=.82}={}){
    const material=new T.ShaderMaterial({
      uniforms:{alpha:{value:0}},
      vertexShader:`varying vec3 n;void main(){n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec3 n;uniform float alpha;void main(){
        float rim=pow(1.-abs(normalize(n).z),2.8);
        gl_FragColor=vec4(vec3(1.3,.93,.55),alpha*(rim*.83+.10));}`,
      transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false});
    const mesh=new T.Mesh(new T.SphereGeometry(1,36,16,0,TAU,0,Math.PI/2),material);
    mesh.position.copy(groundPoint(x,lane));this.world.bloom.mark(mesh);this.world.scene.add(mesh);
    this.effects.push({mesh,style:'crown',from:time,life,width,height,strength});
  }
  event(e,reduced){
    if(e.type==='judgmentBeat'||e.type==='judgmentVerdict'){
      const quality=reduced?.35:1;
      for(const mark of e.victims){
        if(e.type==='judgmentVerdict')this.shatter(mark,e.at,e.kind,quality);
        else{
          const actor=this.world.actors.entries.get(mark.id);
          if(actor)actor.meleeContact={at:e.at,direction:e.direction,pose:'stageBeat'};
          this.surface(mark.x,mark.lane,e.at,'wave',DEATHS[e.kind][1],
            {width:.57,height:.39,life:.32,strength:.59});
        }
      }
      return;
    }
    if(e.type!=='meleeSkill'||[CONE,BUCKET,DUCKY].includes(e.kind)||armoredDucky(e.kind))return;
    if(e.kind==='shell'){shellEvent(this,e,reduced);return;}
    const {cue,kind,star,x,lane,at,direction}=e,shield=kind==='shield',effects=this.world.effects;
    const quality=reduced?.32:1;
    const burst=(color,count,speed,size=.050,extra={})=>this.splinters.burst(groundPoint(x,lane,extra.y??.44),at,
      {color,count:Math.ceil(count*quality),speed,size,...extra});
    const wave=(color,width,options={})=>this.surface(x,lane,at,'wave',color,{width,...options});
    const haze=(color,width,options={})=>this.surface(x,lane,at,'haze',color,
      {width,height:width*.69,strength:.50,life:.54,...options});
    if(cue==='contact'){
      const {impact,targetId}=e;
      const actor=this.world.actors.entries.get(targetId);
      if(actor)actor.meleeContact={at,metal:shield,direction,pose:impact};
      if(shield){
        burst(impact==='refract'?GOLD:SILVER,impact==='refract'?5:13,impact==='ram'?2.9:1.9,.051);
        if(impact==='spin')this.surface(x,lane,at,'arc',GOLD,{air:true,y:.62,width:.52,life:.24,rotation:direction*.52});
        if(impact==='refract')this.surface(x,lane,at,'lattice',GOLD,{air:true,y:.57,width:.42,life:.24,strength:.52});
        return;
      }
      burst(impact==='bite'?GREEN:0x9aa46e,impact==='slam'?13:7,1.6,.038);
      this.surface(x,lane,at,'claw',impact==='bite'?GREEN:EMBER,
        {air:true,y:.61,width:.46,height:.40,life:.28,rotation:(e.index??0)*1.09-direction*.36,strength:.81});
      return;
    }
    if(!shield){
      if(cue==='start'&&star>=3){
        haze(DARK,star===5?1.8:1.17,{life:1.1});
        if(star===5)wave(0x75a075,1.6,{delay:.35,life:.67,strength:.44});
      }
      if(['punch','bite','claw','slam'].includes(cue)){
        const heavy=cue==='punch'||cue==='slam';
        if(heavy){
          const center=x+direction*(cue==='punch'?.67:0);
          this.surface(center,lane,at,'wave',0x6bad58,{width:cue==='slam'?2.25:1.08,height:cue==='slam'?1.65:.61,strength:.75});
          haze(0x565e38,1.26);
          if(cue==='punch')this.surface(center,lane,at,'arc',0x568e46,
            {air:true,y:.69,width:.96,height:.43,life:.27,rotation:direction<0?Math.PI:0,strength:.84});
          effects.shake=Math.max(effects.shake,cue==='slam'?.049:.023);
        }
        effects.tone(heavy?'boom':cue==='bite'?'break':'shot');
      }
      if(cue==='verdict'){
        this.surface(x+direction*1.22,lane,at,'claw',0xdf303a,
          {air:true,y:.67,width:2.35,height:1.09,rotation:-direction*.15,life:.49});
        this.surface(x,lane,at,'fan',0x74a959,{width:3.95,height:1.13,
          rotation:direction===-1?Math.PI:0,strength:.77,life:.52});
        haze(DARK,2.1);effects.shake=Math.max(effects.shake,.067);effects.tone('boom');
        for(const mark of e.victims)this.shatter(mark,at,'undead',quality);
      }
      return;
    }
    switch(cue){
      case 'start':
        if(star===4){wave(SILVER,2.25,{delay:.39});haze(0x7d7163,1.75,{delay:.39});}
        break;
      case 'bash':
      case 'ram':{
        const final=star===4&&cue==='bash',lead=x+direction*(star===1?.66:1.45);
        this.surface(lead,lane,at,'wave',final?GOLD:SILVER,{width:final?4.3:1.65,height:final?2.47:1.21,
          strength:.83,life:final?.70:.41});
        this.surface(lead,lane,at,'haze',0x8c7b60,{width:final?3.7:1.7,height:1.24,strength:.44});
        burst(final?GOLD:SILVER,final?46:20,final?3.7:2.8);
        effects.shake=Math.max(effects.shake,final?.087:.036);effects.metalTone(final?1:.45);
        break;
      }
      case 'catch':
        burst(GOLD,28,2.2,.048,{y:.15});wave(SILVER,1.05,{strength:.53});effects.metalTone(.35);break;
      case 'absorb':{
        const entry=this.entries.get(e.id);
        if(entry)entry.absorbAt=at-(entry.cast.started??at);
        const p=groundPoint(x+direction*.53,lane,.72);
        this.splinters.burst(p,at,{count:Math.ceil(13*quality),color:GOLD,speed:1.3,life:.36,
          pull:{position:p,from:at+.09,until:at+.32}});
        this.flares.set(e.id,at);effects.metalTone(.18);break;
      }
      case 'fan':
        this.surface(x,lane,at,'fan',0xe9a84d,{width:5.8,height:3.22,rotation:direction===-1?Math.PI:0,life:.67});
        this.surface(x,lane,at,'fan',SILVER,{width:4.45,height:2.2,rotation:direction===-1?Math.PI:0,life:.42,strength:.80});
        for(let i=0;i<6;i++)this.surface(x+direction*(.96+i*.37),lane+(i%3-1)*.52,at,'rift',GOLD,
          {air:true,y:.62+(i%2)*.22,width:.69,height:.17,rotation:i%2?.3:-.25,delay:i*.025,life:.32});
        burst(SILVER,40,3.8);effects.shake=Math.max(effects.shake,.041);effects.metalTone(.7);break;
      case 'plantShield':
        for(let i=0;i<3;i++)wave(i%2?GOLD:SILVER,2.25+i*.68,{delay:i*.063,life:.60,strength:.87-i*.17});
        haze(0x8b7951,2.36);burst(SILVER,78,3.8,.064);effects.metalTone(1);effects.shake=Math.max(effects.shake,.064);break;
      case 'rift':
        burst(GOLD,35,3.2,.077,{y:2.3,life:.93});effects.metalTone(.61);break;
      case 'lockPlates':
        for(const i of [-1,1]){
          this.surface(i*5.7,4+i*2.7,at,'wave',SILVER,{width:2.1,height:1.6,strength:.68});
          this.splinters.burst(groundPoint(i*5.7,4+i*2.7,1.4),at,{count:Math.ceil(19*quality),color:GOLD,speed:2.6});
        }
        effects.metalTone(.54);break;
      case 'refract':
        for(let i=0;i<10;i++){
          const px=Math.cos(i*2.7+at)*6,r=4+Math.sin(i*1.9-at)*3.8;
          this.surface(px,r,at,'rift',i%2?GOLD:SILVER,{air:true,y:.6+(i%4)*.47,width:1.42+(i%3)*.45,
            height:.21,life:.27+(i%3)*.03,rotation:i*1.1,delay:i*.019,strength:.72});
        }
        break;
      case 'reflect':{
        const projectile=this.world.actors.shots.get(e.projectileId);
        const pos=projectile?.root.position;
        const origin=this.surface(x,lane,at,'rift',GOLD,{air:true,y:pos?.y??.88,width:1.20,height:.25,rotation:x*.6,
          strength:.77,life:.33});
        origin.position.z=e.projectileZ??origin.position.z;
        if(pos){
          origin.position.x+=pos.x-projectile.simX;
          origin.position.z+=pos.z-projectile.simZ;
        }
        break;
      }
      case 'compress':
        wave(GOLD,3.0,{height:2.2,life:.48,strength:.42});
        this.splinters.burst(groundPoint(0,4,1.8),at,{color:GOLD,count:Math.ceil(128*quality),speed:4.1,life:1.80,
          pull:{position:groundPoint(0,4,3.5),from:at+.24,until:at+.94}});
        break;
      case 'heartbeat':effects.metalTone(1,true);break;
      case 'drop':
        for(let i=0;i<7;i++)this.surface((i-3)*1.43,4+(i%2)*.64,at,'rift',i%2?GOLD:SILVER,
          {air:true,y:2.8-(i%3)*.48,width:1.60,height:.32,life:.25,rotation:1.44+(i-3)*.15});
        break;
      case 'cataclysm':{
        this.crown(at);
        for(let i=0;i<5;i++){
          const rows=i===0?[4]:[4-i,4+i];
          for(const row of rows)this.surface(0,row,at,'wave',i%2?GOLD:SILVER,
            {width:8.3,height:1.19,delay:i*.052,life:.54,strength:.77-i*.066});
        }
        for(let i=0;i<3;i++)this.surface(0,4,at,'wave',i%2?0xff9b49:0xffd788,
          {width:9.8,height:7.1,delay:i*.077,life:.57+i*.08,strength:.97-i*.13});
        this.surface(0,4,at,'fissure',0xff9f4e,{width:9.3,height:6.5,life:1.33,strength:.70});
        this.surface(0,4,at,'haze',0x99704b,{width:8.3,height:5.75,life:.88,strength:.66});
        const pull={position:groundPoint(x+direction*.32,lane,.76),from:at+.59,until:at+1.29};
        for(let i=0;i<7;i++)this.splinters.burst(groundPoint((i-3)*1.83,4+Math.sin(i*2.2)*2.6,.6),at,
          {count:Math.ceil(42*quality),color:i%2?GOLD:SILVER,speed:5.4+(i%3)*1.04,size:.089,life:1.52,pull,trail:true});
        effects.shake=Math.max(effects.shake,.144);effects.metalTone(1);break;
      }
      case 'verdict':
        for(const mark of e.victims)this.shatter(mark,at,'steel',quality);
        break;
      case 'end':
        if(star===5){
          wave(GOLD,1.57,{strength:.40,life:.53});haze(0xa68b50,1.27);burst(GOLD,27,1.15,.044,{y:.19});
          this.surface(x+direction*.25,lane,at,'lattice',GOLD,
            {air:true,y:.73,width:.34,height:.44,life:.65,strength:.43});
        }
        break;
    }
  }
  shatter(mark,time,kind,quality){
    const {x,lane}=mark,[style,color,delay,count]=DEATHS[kind];
    const position=groundPoint(x,lane,.54),stone=kind==='earth',total=Math.ceil(count*quality);
    const first=Math.max(1,Math.ceil(total*.4));
    this.surface(x,lane,time,style,color,{air:true,y:.57,width:.67,height:.63,life:.49,strength:.69});
    this.splinters.burst(position,time,{color,count:first,speed:stone?3.35:2.8,life:.49,size:stone?.095:.075,trail:stone});
    this.flares.set('victim:'+mark.id,{position,time:time+delay,color,count:total-first,stone});
  }
  update(b,reduced){
    const live=new Set(),locked=new Set();
    this.age=undefined;this.shellScreen=undefined;
    for(const unit of b.units){
      if(unit.meleeCast&&![CONE,BUCKET,DUCKY].includes(unit.meleeCast.kind)&&!armoredDucky(unit.meleeCast.kind)){
        const cast=unit.meleeCast;
        live.add(unit.id);
        let entry=this.entries.get(unit.id);
        if(entry&&entry.cast.id!==cast.id){entry.dispose();entry=null;}
        if(!entry){
          entry=cast.kind==='shield'?new ShieldChoreography(this.world,this.shields,cast,reduced):
            cast.kind==='shell'?new ShellChoreography(this.world,this.shells,cast,reduced):
              new NormalChoreography(this.world,cast,reduced);
          this.entries.set(unit.id,entry);
        }
        if(this.flares.has(unit.id)){
          entry.absorbAt=this.flares.get(unit.id)-cast.started;
          this.flares.delete(unit.id);
        }
        entry.update(unit,b.time,reduced);
        if(cast.kind==='shield'&&cast.star===5){
          const age=b.time-cast.started;
          this.age=Math.max(age,this.age??0);
        }
        const age=b.time-cast.started;
        if(cast.kind==='shell'&&(cast.star===5||cast.star===3&&age>=SHELL_STARS[2].release)&&
          (!this.shellScreen||cast.star>this.shellScreen.star||cast.star===this.shellScreen.star&&age>this.shellScreen.age)){
          this.shellScreen={age,star:cast.star,point:entry.point};
        }
      }
      const type=unit.finaleLock?.mark;
      if(Object.hasOwn(MARKS,type)){
        locked.add(unit.id);
        const [style,color]=MARKS[type];
        let mark=this.marks.get(unit.id);
        if(!mark||mark.userData.kind!==type){
          if(mark)releaseMesh(mark);
          mark=energySurface(this.world,color,style);
          mark.userData.kind=type;this.marks.set(unit.id,mark);this.world.scene.add(mark);
        }
        mark.position.set(unit.x,.58,laneZ(unit.lane)+.12);
        mark.quaternion.copy(this.world.camera.quaternion);
        const t=b.time*.36+unit.id*.02;
        if(style==='claw')mark.rotateZ(-.61);
        setEnergy(mark,{width:style==='claw'?.45:.53,height:.61,strength:.47+Math.sin(t*5)*.14,age:style==='fissure'?.70:t%1});
      }
    }
    for(const [id,entry] of this.entries)if(!live.has(id)){entry.dispose();this.entries.delete(id);}
    for(const [id,mark] of this.marks)if(!locked.has(id)){releaseMesh(mark);this.marks.delete(id);}
    for(const [key,flare] of this.flares){
      if(typeof flare==='number'){if(!live.has(key))this.flares.delete(key);continue;}
      if(b.time<flare.time)continue;
      const {position,time,color,count,stone}=flare;
      this.splinters.burst(position,time,{color,count,speed:stone?3.35:2.8,life:.62,size:stone?.095:.075,trail:stone});
      this.splinters.burst(position,time,{color:0x86a650,count:Math.ceil(count*.45),speed:1.9,life:.69,size:.052});
      this.flares.delete(key);
    }
    this.splinters.update(b.time);
    this.effects=this.effects.filter(effect=>{
      const {mesh,from,life,width,height,air,rotation,strength,style}=effect;
      const t=(b.time-from)/life;
      if(t>=1){releaseMesh(mesh);return false;}
      mesh.visible=t>=0;
      if(!mesh.visible)return true;
      const fade=1-smooth(t,.24,1);
      if(style==='crown'){
        mesh.scale.set(.30+width*t,.24+height*t,.30+width*t*.72);
        mesh.material.uniforms.alpha.value=fade*strength;
      }else{
        if(air){mesh.quaternion.copy(this.world.camera.quaternion);mesh.rotateZ(rotation*(this.world.mirrored?-1:1));}
        else mesh.rotation.set(-Math.PI/2,0,rotation);
        setEnergy(mesh,{width,height,age:clamp(t,0,1),strength:fade*strength*this.world.flashScale});
      }
      return true;
    });
  }
  clear(){
    for(const entry of this.entries.values())entry.dispose();
    for(const mark of this.marks.values())releaseMesh(mark);
    for(const {mesh} of this.effects)releaseMesh(mesh);
    this.entries.clear();this.marks.clear();this.effects=[];this.flares.clear();this.splinters.clear();
    this.age=undefined;this.shellScreen=undefined;
  }
  dispose(){this.clear();this.shields.dispose();this.shells.dispose();this.splinters.dispose();this.screen.dispose();}
  get glowing(){return this.entries.size>0||this.effects.length>0;}
}
