import * as T from './three.js';
import {RULES,laneZ} from './config.js';
import {CONE,CONE_STARS,coneProgress as p} from './cone-skill.js';
import {TAU,energySurface,setEnergy,smooth} from './melee-visuals.js';
import {ConstructionStage,RoadDrillStage} from './cone-construction-vfx.js';
import {StageBursts,captureStageFragments,releaseStage,updateStageFragments} from './stage-effects.js';
import {makeGlow} from './visuals.js';

const ORANGE=0xff6e18,GOLD=0xffba58,WHITE=0xffeac7,RED=0xef3820,SMOKE=0x58301e;
const mix=T.MathUtils.lerp;
const beat=(t,a,b,c)=>smooth(t,a,b)*(1-smooth(t,b,c));

export function conePose(u,time){
  const cast=u.meleeCast;
  if(!cast)return null;
  const age=time-cast.started,s=CONE_STARS[cast.star-1];
  if(cast.star===1){
    const load=beat(age,.025,.25,s.impact),hit=beat(age,.29,s.impact,.76);
    return {action:'attack',frame:.11+.77*hit,roll:-.53*load+.77*hit,shift:.31*hit,lift:.09*hit};
  }
  if(cast.star===2){
    const load=beat(age,.02,s.launch,.60),catching=beat(age,s.catchAt-.05,s.catchAt+.035,s.duration);
    return {action:'attack',frame:.13+.72*load+.32*catching,yaw:TAU*p(age,.05,s.launch),fullTurn:true,
      roll:-.29*load+.20*catching,shift:.15*load,lift:-.19*catching};
  }
  if(cast.star===3){
    const raise=beat(age,.04,.30,s.deploy),slam=beat(age,.36,s.deploy,.80);
    return {action:age<.86?'attack':'idle',frame:.15+.60*slam,roll:-.42*raise+.47*slam,lift:.23*raise-.10*slam};
  }
  if(cast.star===4){
    const crouch=beat(age,.06,.42,s.dashStart+.10),rush=smooth(age,.36,s.dashEnd)*(1-smooth(age,s.brake,s.collect));
    const drive=beat(age,s.collect,s.finish,s.duration);
    return {action:age>=s.dashStart&&age<s.dashEnd?'walk':'attack',frame:age>=s.dashStart&&age<s.dashEnd?(age*4.7)%1:.20+.27*rush+.56*drive,
      roll:Math.PI/2*rush+.69*drive-.23*crouch,shift:.40*rush+.19*drive,lift:-.20*rush-.25*crouch-.16*drive,
      squat:.40*crouch+.20*drive};
  }
  const load=beat(age,.03,.69,s.launch),throwing=beat(age,.73,s.launch,s.launch+.24),
    command=beat(age,s.hold+.18,s.drop+.081,s.impact+.17),recall=beat(age,s.recall+.17,s.catchAt,s.duration);
  const dust=beat(age,s.catchAt,s.catchAt+.055,s.duration);
  return {action:'attack',frame:.10+.72*throwing+.72*command+.47*recall+.30*dust,
    roll:-.36*load+.53*throwing+.61*command-.42*recall+.21*dust,lift:-.21*load+.17*throwing-.17*command-.06*recall,
    shift:.08*throwing+.27*command,squat:.19*load+.16*command};
}

function batch(group,count){
  const geometry=new T.ConeGeometry(.258,.68,28,1);
  const material=new T.ShaderMaterial({uniforms:{time:{value:0},heat:{value:.2},opacity:{value:1},forge:{value:0},
    tint:{value:new T.Color(ORANGE)}},
    vertexShader:`varying vec2 st; varying vec3 n;
      void main(){st=uv;n=normalize(normalMatrix*mat3(instanceMatrix)*normal);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float time,heat,opacity,forge;uniform vec3 tint;varying vec2 st;varying vec3 n;
      void main(){
        float stripe=smoothstep(.31,.337,st.y)*(1.-smoothstep(.46,.49,st.y));
        float twist=pow(.5+.5*cos(st.x*18.84956-st.y*24.+time*6.),16.);
        vec3 body=mix(tint,vec3(1.,.83,.55),stripe*.88);
        body*=.63+.42*max(0.,dot(normalize(n),normalize(vec3(.38,.72,.58))));
        body+=vec3(1.,.40,.075)*(twist*.80+.16+stripe*.30)*heat;
        float crack=exp(-abs(sin(st.x*43.+st.y*47.+sin(st.y*37.)*.67+sin(st.x*97.)*.49))*31.);
        body=mix(body,body*.66+vec3(1.45,.31,.07)*crack*(.60+twist*.56),forge*.84);
        gl_FragColor=vec4(body,opacity);
      }`,transparent:true,depthWrite:true,toneMapped:false});
  const base=new T.MeshBasicMaterial({color:0x42251e,toneMapped:false,transparent:true});
  const boot=new T.CylinderGeometry(.354,.373,.085,8).rotateY(Math.PI/8).translate(0,-.335,0);
  const meshes=[new T.InstancedMesh(geometry,material,count),new T.InstancedMesh(boot,base,count)];
  for(const mesh of meshes){mesh.frustumCulled=false;mesh.count=0;group.add(mesh);}
  return {obj:new T.Object3D(),meshes,material,base,
    put(i,x,y,z,scale,xTilt,twist,roll,compression=1){
      const {obj}=this;
      obj.position.set(x,y,z);obj.rotation.set(xTilt,twist,roll,'ZXY');obj.scale.set(scale/compression,scale*compression,scale/compression);
      obj.updateMatrix();for(const mesh of meshes)mesh.setMatrixAt(i,obj.matrix);
    },
    show(count,time,heat,alpha=1){
      material.uniforms.time.value=time;material.uniforms.heat.value=heat;material.uniforms.opacity.value=alpha;
      base.opacity=alpha;
      for(const mesh of meshes){mesh.count=count;mesh.instanceMatrix.needsUpdate=true;}
    }};
}

function fieldLink(){
  const mesh=new T.Mesh(new T.PlaneGeometry(1,.14,12,1),new T.ShaderMaterial({uniforms:{time:{value:0},strength:{value:0}},
    vertexShader:`varying vec2 st;uniform float time;
      void main(){st=uv;vec3 v=position;v.y+=sin(st.x*21.-time*10.)*.044*sin(st.x*3.14159);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);}`,
    fragmentShader:`varying vec2 st;uniform float time,strength;void main(){
      float path=exp(-abs(st.y-.5)*17.);float speed=.56+.44*sin(st.x*46.-time*14.);
      gl_FragColor=vec4(1.,.31+speed*.45,.045, strength*path*speed);}`,
    transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,blending:T.AdditiveBlending}));
  return mesh;
}

export class ConeVFX{
  entries=new Map();
  shards=[];
  dropped=[];
  head=new T.Vector3();
  constructor(world){this.world=world;this.bursts=new StageBursts(world);}

  create(cast){
    const root=new T.Group(),helmet=batch(root,1);
    const stage={root,helmet,castId:cast.id};this.world.scene.add(root);
    for(const mesh of helmet.meshes)this.world.bloom.mark(mesh);
    if(cast.star>=3){
      stage.fog=energySurface(this.world,SMOKE,'haze');stage.crack=energySurface(this.world,ORANGE,'fissure');
      for(const node of [stage.fog,stage.crack]){node.rotation.x=-Math.PI/2;root.add(node);}
    }
    if(cast.star===2)stage.echo=batch(root,5);
    if(cast.star===3){
      stage.holograms=batch(root,6);stage.links=Array.from({length:6},()=>fieldLink());
      stage.lamps=Array.from({length:6},()=>makeGlow(this.world.glow,ORANGE,.65,.85));
      root.add(...stage.links,...stage.lamps);
      for(const link of stage.links)this.world.bloom.mark(link);
    }
    if(cast.star===4)stage.road=new RoadDrillStage(this.world,root,batch);
    if(cast.star===5)stage.road=new ConstructionStage(this.world,root,cast);
    return stage;
  }

  draw(stage,u,cast,age,reduced){
    const s=CONE_STARS[cast.star-1],{helmet}=stage,d=cast.direction,z=laneZ(cast.lane);
    const actor=this.world.actors.entries.get(u.id);
    const head=this.head.set(-.105,.87,.08);
    if(actor)this.world.scene.worldToLocal(actor.sprite.localToWorld(head));
    else head.set(u.x,.97,z);
    head.y+=.20;
    const heat=u.shield<=0?.89:.20;
    const ageTime=age*(reduced?.5:1);
    if(cast.star===1){
      const hit=beat(age,s.impact-.10,s.impact,s.impact+.19);
      const recoil=age>s.impact?Math.sin((age-s.impact)*32)*Math.exp(-(age-s.impact)*12):0;
      helmet.put(0,head.x+d*.17*hit,head.y,head.z,1,0,.25,-d*.75*hit,1-.20*hit+.13*recoil);
      helmet.show(1,ageTime,heat+hit*.72);return;
    }
    if(cast.star===2){
      const path=t=>{
        const before=cast.bounces.findLast(leg=>leg.at<=t),after=cast.bounces.find(leg=>leg.at>t);
        const start=before??{x:cast.x+d*.20,at:s.launch};
        const end=after??{x:head.x,at:s.catchAt};
        const u=p(t,start.at,end.at),lift=Math.sin(u*Math.PI);
        return [mix(start.x,end.x,u)+(start.x===end.x?-d*lift*.36:0),
          mix(before?.64:head.y,after?.64:head.y,u)+lift*(after?.67:1.05),z+lift*.18];
      };
      if(age>=s.launch&&age<s.catchAt){
        helmet.put(0,...path(age),1.02,.33,ageTime*21,ageTime*22);
        const count=reduced?2:5;
        for(let i=0;i<count;i++)stage.echo.put(i,...path(Math.max(s.launch,age-(i+1)*.025)),.78-i*.09,.2,ageTime*21,ageTime*22-i*.36);
        stage.echo.show(count,ageTime,1,.28);
      }else{
        const load=beat(age,0,.28,s.launch);
        helmet.put(0,head.x+d*.23*load,head.y+.34*load,head.z,1,0,0,-d*.51*load);
        stage.echo.show(0,ageTime,0);
      }
      helmet.show(1,ageTime,heat+.45);return;
    }
    const center=cast.stageX??cast.x;
    stage.fog.position.set(center,.147,z);stage.crack.position.set(center,.152,z);
    if(cast.star===3){
      const open=smooth(age,s.deploy,s.deploy+.28),close=smooth(age,s.duration-.33,s.duration);
      const active=open*(1-close),raise=beat(age,.07,.26,s.deploy),slam=smooth(age,.32,s.deploy);
      helmet.put(0,mix(head.x,cast.x+d*.43,slam*(1-close)),mix(head.y+.39*raise,.45,slam*(1-close)),z+.1,1,0,0,-d*.26*raise);
      helmet.show(1,ageTime,heat+.28*active);
      setEnergy(stage.fog,{width:s.reach*RULES.cell+.45,height:2.05,strength:active*.90,age:age*.36});
      setEnergy(stage.crack,{width:3.85,height:1.82,strength:active*.43,age:(age-s.deploy+1)%1});
      const points=Array.from({length:6},(_,i)=>new T.Vector3(cast.x+((i%2)*2-1)*(1.60+.37*(i%3))*open,
        .47+Math.sin(open*Math.PI)*1.67,laneZ(Math.max(0,Math.min(RULES.lanes-1,cast.lane+[0,1,1,0,-1,-1][i])))));
      for(const [i,point] of points.entries()){
        stage.holograms.put(i,point.x,point.y,point.z,.94,0,ageTime*5+i*.6,0);
        const lamp=stage.lamps[i];lamp.position.copy(point);lamp.position.y+=.38;
        lamp.material.opacity=active*(.38+.48*Math.sin(ageTime*8+i)**2);
        const link=stage.links[i],next=points[(i+1)%points.length];
        link.position.copy(point).lerp(next,.5);link.rotation.set(-Math.PI/2,0,Math.atan2(-(next.z-point.z),next.x-point.x));
        link.scale.x=point.distanceTo(next);link.material.uniforms.strength.value=active*.83;link.material.uniforms.time.value=ageTime;
      }
      stage.holograms.show(active>.02?6:0,ageTime,1,active*.79);return;
    }
    if(cast.star===4)stage.road.update(stage,u,cast,s,age,reduced,head,heat);
    else stage.road.update(stage,cast,s,age,reduced,head,heat);
  }

  event(e,reduced){
    if(e.type==='shieldBreak'&&e.unitType===CONE){
      const root=new T.Group();this.world.scene.add(root);
      this.dropped.push({root,helmet:batch(root,1),at:e.at,x:e.x,z:laneZ(e.lane),direction:e.direction});
      this.bursts.spawn(e,{color:GOLD,count:reduced?4:15,life:.38,radius:.74,blades:true});return;
    }
    if(e.type!=='meleeSkill'||e.kind!==CONE)return;
    if(e.cue==='coneVerdict'){
      captureStageFragments(this.world,e,this.shards,this.bursts,{base:0xd56b34,light:0xffeace,color:GOLD,reduced,crystal:true,immediateShatter:true});return;
    }
    if(e.cue==='contact'){
      const actor=this.world.actors.entries.get(e.targetId);
      if(actor)actor.meleeContact={at:e.at,metal:true,direction:e.direction,pose:e.impact};
      if(e.impact==='coneBomb')return;
      this.bursts.spawn(e,{color:0x9ab963,count:reduced?2:6,life:.40,radius:.72,blades:true,rings:false});return;
    }
    if(e.cue==='coneDustOff'){
      this.bursts.spawn(e,{color:0xe0a47a,count:reduced?3:8,radius:.32,life:.27,height:.63,rings:false,dirt:true});return;
    }
    const values={coneHeadbutt:[GOLD,1.04,.36,14],coneBounce:[ORANGE,.83,.32,12],conePulse:[ORANGE,3.48,.62,25],
      coneGrind:[GOLD,.84,.34,12],coneCross:[RED,1.04,.43,15],coneShock:[WHITE,2.88,.58,27],coneImpact:[WHITE,4.88,.72,47]}[e.cue];
    if(!values)return;
    const [color,radius,life,count]=values;
    this.bursts.spawn(e,{color,radius,life,count:reduced?Math.ceil(count*.33):count,
      jet:e.cue==='coneImpact'?3.7:e.cue==='conePulse'?.86:e.cue==='coneCross'?1.1:0,
      lightning:!reduced&&(e.cue==='coneImpact'||e.cue==='coneShock'),
      dirt:['coneImpact','coneGrind','coneCross'].includes(e.cue),rings:!['coneCross','coneImpact'].includes(e.cue),blades:true});
  }

  update(b,reduced){
    this.screen=null;
    const active=new Set();
    for(const unit of b.units){
      const cast=unit.meleeCast;
      if(cast?.kind!==CONE)continue;
      active.add(unit.id);
      let stage=this.entries.get(unit.id);
      if(!stage||stage.castId!==cast.id){if(stage)releaseStage(stage.root);stage=this.create(cast);this.entries.set(unit.id,stage);}
      const age=b.time-cast.started;this.draw(stage,unit,cast,age,reduced);
      const s=CONE_STARS[4];
      if(cast.star===5&&age>=s.impact&&age<s.impact+.23){
        const pulse=(1-p(age,s.impact,s.impact+.23))*.87;
        if(!this.screen||this.screen.pulse<pulse)this.screen={id:unit.id,pulse,gray:0,hold:false,x:cast.stageX,y:.45,lane:cast.stageLane};
      }
    }
    for(const [id,stage] of this.entries)if(!active.has(id)){releaseStage(stage.root);this.entries.delete(id);}
    this.dropped=this.dropped.filter(({root,helmet,at,x,z,direction})=>{
      const age=b.time-at,t=p(age,0,.64);
      if(t>=1){releaseStage(root);return false;}
      helmet.put(0,x-direction*t*.84,.31+.90*(1-t)+Math.sin(t*Math.PI)*.31,z+t*.43,1,.58*t,4*t,2.58*t);
      helmet.show(1,age,0,1-p(t,.64,1));return true;
    });
    this.shards=updateStageFragments(this.shards,b.time);this.bursts.update(b.time,reduced);
  }

  quiet(b){
    const s=CONE_STARS[4];
    return b.units.some(unit=>unit.meleeCast?.kind===CONE&&unit.meleeCast.star===5&&
      b.time-unit.meleeCast.started>=s.fuse&&b.time-unit.meleeCast.started<s.drop);
  }
  clear(){
    for(const {root} of [...this.entries.values(),...this.shards,...this.dropped])releaseStage(root);
    this.entries.clear();this.shards=[];this.dropped=[];this.bursts.clear();this.screen=null;
  }
  dispose(){this.clear();this.bursts.dispose();}
  get lit(){return this.entries.size||this.shards.length||this.dropped.length||this.bursts.live.length;}
}
