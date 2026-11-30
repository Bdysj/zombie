import * as T from './three.js';
import {RULES,laneZ} from './config.js';
import {STARFRUIT} from './plant-skill-projectiles.js';
import {STAR_CENTER,STAR_DIRECTIONS,STAR_STARS,starArray,starEase,starOrbit,starVisualPose} from './starfruit-skill.js';
import {StageBursts,TAU,column,fieldMesh,luminous,releaseStage} from './stage-effects.js';
import {makeGlow} from './visuals.js';

const GOLD=0xffbf45,IVORY=0xffe9a9,VIOLET=0xae6bff,BLUE=0x80c6ff;
const ORBIT_COLORS=[0xffb957,0xffe188,0xffa377,0xd3b1ff,0xffca86];
const UP=new T.Vector3(0,1,0);
const P=(x,y,z)=>new T.Vector3(x,y,z);
const clamp=t=>Math.max(0,Math.min(1,t));
const lerp=T.MathUtils.lerp;
const random=i=>.5+.5*Math.sin(78.231*i+27.3);
const SUN=`void main(){
  float latitude=sin(q.y*3.14);
  vec2 v=q*vec2(28.,14.);
  float flow=sin(v.x*2.+sin(v.y*3.-t*2.)*2.8+t*2.)
    *cos(v.y*3.+sin(v.x*2.+t)*2.4);
  float fracture=1.-smoothstep(.008,.15,abs(flow));
  float cells=.5+.5*sin(v.x*.9+v.y*2.1+flow*2.1-t*2.75);
  vec3 chroma=mix(max(tint,vec3(.50,.14,.022)),vec3(1.,.91,.59),.18+cells*.44+fracture*.24);
  gl_FragColor=vec4(chroma*(.88+latitude*.16),alpha);
}`;
const RADIAL=`uniform float radius,roughness;
void main(){
  vec2 v=(q-.5)*2.;
  float a=atan(v.y,v.x),r=length(v)+roughness*(sin(a*7.+t*.76)*.08+sin(a*13.-t)*.035);
  float edge=1.-smoothstep(.36,.96,r);
  float ripple=exp(-abs(r-radius)*26.)*(1.-smoothstep(.72,.99,r));
  float dust=pow(.5+.5*sin(a*33.+r*42.-t*6.),7.)*edge;
  float core=exp(-r*r*8.)*.42;
  gl_FragColor=vec4(tint,alpha*max(0.,core+edge*.13+ripple*.73+dust*.37));
}`;
const BEAM=`void main(){
  float lines=pow(.5+.5*sin(q.x*31.42+q.y*46.-t*22.),8.);
  float flare=smoothstep(0.,.055,q.y)*smoothstep(0.,.06,1.-q.y);
  gl_FragColor=vec4(mix(tint,vec3(1.,.92,.79),.29+lines*.44),alpha*flare*(.52+.43*lines));
}`;

function starShape(){
  const shape=new T.Shape();
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5+Math.PI*.5,r=i%2?.46:1;
    if(i===0)shape.moveTo(Math.cos(a)*r,Math.sin(a)*r);
    else shape.lineTo(Math.cos(a)*r,Math.sin(a)*r);
  }
  shape.closePath();
  return new T.ShapeGeometry(shape);
}

function fitBeam(node,a,b,r){
  const axis=b.clone().sub(a);
  node.position.copy(a).addScaledVector(axis,.5);
  node.scale.set(r,Math.max(.009,axis.length()),r);
  node.quaternion.setFromUnitVectors(UP,axis.normalize());
}

class StarStage{
  nodes=new Map();
  constructor(world){this.world=world;this.group=new T.Group();world.scene.add(this.group);}
  reset(){for(const node of this.nodes.values())node.visible=false;}
  use(key,build,bloom=true){
    if(!this.nodes.has(key)){
      const node=build();
      this.nodes.set(key,node);this.group.add(node);
      if(bloom)this.world.bloom.mark(node);
    }
    const result=this.nodes.get(key);result.visible=true;return result;
  }
  glow(key,center,size,color,alpha){
    const node=this.use(key,()=>makeGlow(this.world.glow,color,1,1),false);
    node.position.copy(center);node.scale.setScalar(size);node.material.opacity=alpha;
  }
  orbit(key,center,rx,rz,color,alpha,tilt=0,start=0,arc=TAU){
    const segments=[];
    for(let i=0;i<64;i++){
      const a=start+arc*i/64,b=start+arc*(i+1)/64;
      segments.push(P(center.x+Math.cos(a)*rx,center.y+Math.sin(a)*tilt,center.z+Math.sin(a)*rz),
        P(center.x+Math.cos(b)*rx,center.y+Math.sin(b)*tilt,center.z+Math.sin(b)*rz));
    }
    this.lines(key,segments,color,alpha);
  }
  radial(key,x,z,rx,rz,color,alpha,t,radius=.58,roughness=1){
    const node=this.use(key,()=>fieldMesh(new T.PlaneGeometry(2,2),RADIAL,
      {color,extra:{radius:{value:.5},roughness:{value:1}}}),false);
    node.rotation.x=-Math.PI/2;node.position.set(x,.132,z);node.scale.set(rx,rz,1);
    const uniforms=node.material.uniforms;
    uniforms.alpha.value=alpha;uniforms.t.value=t;
    uniforms.radius.value=radius;uniforms.roughness.value=roughness;
  }
  lines(key,points,color,alpha,bloom=true){
    const node=this.use(key,()=>{
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(1280*3),3).setUsage(T.DynamicDrawUsage));
      const line=new T.LineSegments(geometry,new T.LineBasicMaterial({color,transparent:true,depthWrite:false,
        blending:T.AdditiveBlending,toneMapped:false}));
      line.frustumCulled=false;return line;
    },bloom);
    const position=node.geometry.attributes.position,count=Math.min(position.count,points.length);
    for(let i=0;i<count;i++)position.setXYZ(i,points[i].x,points[i].y,points[i].z);
    position.needsUpdate=true;node.geometry.setDrawRange(0,count);node.material.opacity=alpha;
    return node;
  }
  beam(key,a,b,r,color,alpha,time,scanning=false){
    const node=this.use(key,()=>fieldMesh(new T.CylinderGeometry(1,1,1,14,1,true),BEAM,{color}),!scanning);
    fitBeam(node,a,b,r);
    if(scanning)node.renderOrder=-4;
    node.material.uniforms.t.value=time;node.material.uniforms.alpha.value=alpha;
  }
  sun(key,center,radius,color,time,alpha){
    const node=this.use(key,()=>fieldMesh(new T.SphereGeometry(1,34,24),SUN,{color,blending:T.NormalBlending}),false);
    node.position.copy(center);node.scale.setScalar(radius);node.rotation.y=time*.8;
    node.material.uniforms.tint.value.setHex(color);
    node.material.uniforms.t.value=time;node.material.uniforms.alpha.value=alpha;
  }
  dispose(){releaseStage(this.group);}
}

class StarScreen{
  size=new T.Vector2();
  scene=new T.Scene();
  camera=new T.Camera();
  constructor(){
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{frame:{value:null},t:{value:0},depth:{value:0},lens:{value:0},flash:{value:0},aspect:{value:1}},
      depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:'varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`varying vec2 q; uniform sampler2D frame;uniform float t,depth,lens,flash,aspect;
        float hash(vec2 v){return fract(sin(dot(v,vec2(127.1,311.7)))*43758.54);}
        void main(){
          vec2 v=(q-.5)*vec2(aspect,1.);
          float r=length(v),a=atan(v.y,v.x);
          float curve=smoothstep(.02,.34,r)*(1.-smoothstep(.35,.94,r))*lens;
          vec2 bend=vec2(-v.y/aspect,v.x)*curve*.13;
          vec2 push=normalize(v+vec2(.0001))*sin(r*42.-t*15.)*flash*.013;
          vec3 scene=texture2D(frame,clamp(q+bend+push,0.,1.)).rgb;
          float veil=.5+.5*sin(r*19.+a*3.-t*.83+sin(a*4.+r*14.)*1.1);
          float galaxy=pow(veil,4.)*exp(-abs(v.y+.21*v.x-.22)*5.);
          vec2 cell=floor((q+bend)*vec2(214.,126.)),sub=fract((q+bend)*vec2(214.,126.))-.5;
          float star=step(.983,hash(cell))*(1.-smoothstep(.10,.47,length(sub)));
          vec3 color=mix(scene,scene*vec3(.51,.48,.85)+vec3(.045,.012,.092),depth);
          color+=depth*(vec3(.15,.11,.28)*galaxy+vec3(.66,.72,.93)*star*.48);
          color+=vec3(.37,.25,.13)*flash*exp(-r*r*4.3);
          gl_FragColor=vec4(color,1.);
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
    const u=this.quad.material.uniforms;
    u.frame.value=this.texture;u.aspect.value=w/Math.max(1,h);
    for(const key of ['t','depth','lens','flash'])u[key].value=screen[key];
    renderer.copyFramebufferToTexture(this.texture);
    const previous=renderer.autoClear;
    try{renderer.autoClear=false;renderer.render(this.scene,this.camera);}
    finally{renderer.autoClear=previous;}
  }
  dispose(){this.texture?.dispose();this.quad.geometry.dispose();this.quad.material.dispose();}
}

export class StarfruitVFX{
  stages=new Map();
  impacts=new Map();
  verdicts=new Map();
  dummy=new T.Object3D();
  tint=new T.Color();
  constructor(world){
    this.world=world;this.bursts=new StageBursts(world);
    this.shape=starShape();
    this.stars=new T.InstancedMesh(this.shape,luminous(0xffffff,.94),1800);
    this.stars.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.stars.count=0;this.stars.frustumCulled=false;world.scene.add(this.stars);
  }
  get glowing(){return this.stages.size>0||this.bursts.live.length>0;}
  stage(key){
    this.live.add(key);
    if(!this.stages.has(key))this.stages.set(key,new StarStage(this.world));
    const stage=this.stages.get(key);stage.reset();return stage;
  }
  star(pos,size,color,rotation=0,length=1,intensity=1){
    const i=this.stars.count;
    if(i>=this.stars.instanceMatrix.count||size<.004)return;
    const d=this.dummy;
    d.position.copy(pos);d.quaternion.copy(this.world.camera.quaternion);d.rotateZ(rotation);
    d.scale.set(size*length,size,1);d.updateMatrix();
    this.stars.setMatrixAt(i,d.matrix);
    this.stars.setColorAt(i,this.tint.setHex(color).multiplyScalar(intensity));
    this.stars.count++;
  }
  capture(event,visualTime){
    if(event.type!=='starVerdict')return;
    const pictures=event.victims.flatMap(pose=>{
      const body=this.world.actors.entries.get(pose.id)?.sprite;
      if(!body?.material.map)return [];
      return [{...pose,geometry:body.geometry.clone(),map:body.material.map,scale:body.scale.clone()}];
    });
    this.verdicts.set(event.id,{at:event.at,visualTime,pictures});
  }
  event(e,reduced){
    if(e.type==='starHit'||e.type==='starMeteorLand'||e.type==='starArrayBlast'){
      this.impacts.set(`${e.type}-${e.id}-${e.index??e.star??0}-${e.at}`,e);
      if(e.type==='starHit'&&e.star===1)this.bursts.spawn(e,{color:GOLD,count:reduced?4:STAR_STARS[0].fragments,
        life:.27,radius:.72,jet:.26,rings:false});
    }
  }
  scatter(view,cast,age){
    const s=STAR_STARS[0],z=laneZ(cast.lane);
    const ready=age<s.charge?starEase(age/s.charge):0;
    for(let i=0;i<STAR_DIRECTIONS.length;i++){
      const [dx,dz]=STAR_DIRECTIONS[i],r=Math.hypot(dx,dz);
      const at=P(cast.x+dx/r*cast.direction*.43,.61,z+dz/r*cast.direction*.38);
      for(let round=0;round<s.rounds;round++){
        const flash=1-clamp((age-s.charge-round*s.spacing)/.14);
        if(flash<1&&flash>0)view.glow('scatterFlash'+i,at,.31+flash*.45,IVORY,flash*.78);
      }
      if(ready>0)this.star(at,.078*ready,GOLD,age*12+i,1,ready);
    }
  }
  projectiles(b,reduced){
    const s=STAR_STARS[0];
    for(const shot of b.projectiles){
      if(shot.kind!==STARFRUIT||shot.mode!=='plantSkill')continue;
      const direction=P(shot.vx,0,shot.vz).normalize(),pos=P(shot.x,.59+.07*Math.sin(shot.t*11),shot.z);
      this.star(pos,.127,shot.round?IVORY:GOLD,shot.t*s.shotSpin);
      const count=reduced?3:s.trail;
      for(let i=1;i<=count&&i*.14<shot.t*s.speed;i++){
        this.star(pos.clone().addScaledVector(direction,-i*.14),.060*(1-i/(count+1)),GOLD,shot.t*s.shotSpin*.89-i*.31,1.9,.82-i*.06);
      }
    }
  }
  blades(view,cast,age,reduced){
    const s=STAR_STARS[1],fade=starEase((s.duration-age)/.17),start=starEase(age/.29),z=laneZ(cast.lane);
    const max=s.radius*RULES.cell;
    view.radial('whirl',cast.x,z,max*1.11,s.radius*RULES.laneGap*1.10,GOLD,fade*start*.73,age,.63,1.4);
    for(let i=0;i<5;i++){
      const point=starOrbit(cast,i,age,s);
      this.star(P(point.x,.63,point.z),.37*fade,GOLD,point.angle+age*s.bladeSpin);
      view.glow('blade'+i,P(point.x,.63,point.z),.76,GOLD,.48*fade);
      for(let j=1;j<=(reduced?5:s.trail);j++){
        const prior=starOrbit(cast,i,Math.max(0,age-j*.020),s);
        this.star(P(prior.x,.58,prior.z),(.18-j*.009)*fade,j%3?GOLD:IVORY,prior.angle+age*13,1,1-j/(s.trail+2));
      }
    }
    const count=reduced?28:s.dust;
    for(let i=0;i<count;i++){
      const r=Math.sqrt(random(i+4))*max*start,a=i*2.39996-age*(1.8+2/(.7+r));
      const light=fade*(1-r/(max*1.06));
      this.star(P(cast.x+Math.cos(a)*r,.16,z+Math.sin(a)*r*.77),(.022+random(i)*.037)*light,GOLD,a,1.6,.76*light);
    }
  }
  meteors(view,cast,age,reduced){
    const s=STAR_STARS[2];
    if(age<s.release){
      view.glow('meteorCharge',P(cast.x,.88,laneZ(cast.lane)),.45+age*2.62,BLUE,age*1.9);
      return;
    }
    for(const site of cast.meteors){
      const launch=s.release+site.index*.023;
      if(age<launch||age>site.at)continue;
      const t=clamp((age-launch)/(site.at-launch)),z=laneZ(site.lane);
      const air=P(site.x+site.side*(1.27+site.index%3*.47),3.75+site.index%4*.38,z-.56);
      const peak=P(lerp(cast.x,air.x,.65),5.16,z-.98);
      const origin=P(cast.x,.86,laneZ(cast.lane)),land=P(site.x,.14,z);
      const path=new T.CubicBezierCurve3(origin,peak,air,land);
      const pos=path.getPoint(t);
      const sizer=.078+.22*starEase((t-.26)/.55);
      this.star(pos,sizer,GOLD,site.index+age*s.meteorSpin);
      view.glow('meteor'+site.index,pos,sizer*4.1,site.index%2?GOLD:BLUE,t*.62+.22);
      for(let i=1;i<=(reduced?s.trail/2:s.trail);i++){
        const tail=path.getPoint(Math.max(0,t-i*.022));
        this.star(tail,sizer*(.72-i*.059),i%3?BLUE:GOLD,age*s.meteorSpin+i*.66,1.25,1-i/(s.trail+1));
      }
      if(t>.55)view.radial('target'+site.index,site.x,z,s.radius*RULES.cell*.83,s.radius*RULES.laneGap*.78,
        GOLD,.41*(t-.55)/.45,age,.34,1.3);
    }
  }
  formation(view,cast,age,reduced){
    const s=STAR_STARS[3],z=laneZ(cast.lane);
    if(age<s.lift){
      view.radial('arraySummon',cast.x,z,2.2,1.82,VIOLET,starEase(age/s.lift)*.69,age,.54);
      for(let i=0;i<5;i++){
        const a=i*TAU/5-age*TAU*s.bodyTurns;
        this.star(P(cast.x+Math.cos(a)*.91,1.06+age*.54,z+Math.sin(a)*.53),.22+age*.10,GOLD,-a);
      }
      return;
    }
    const appear=starEase((age-s.lift)/(s.deploy-s.lift)),fold=starEase((age-s.fold)/(s.blastAt-s.fold));
    if(age>=s.blastAt)return;
    const positions=Array.from({length:5},(_,i)=>{
      const node=starArray(i,age,s);
      return P(lerp(cast.x,node.x,appear),lerp(1.30,node.y-.17-Math.max(0,-node.z)*.14,appear),lerp(z,node.z,appear));
    });
    for(let i=0;i<positions.length;i++){
      const origin=positions[i],target=positions[(i+2)%5];
      this.star(origin,.49*(1-fold*.47),i%2?GOLD:VIOLET,age*s.nodeSpin+i);
      view.glow('arrayNode'+i,origin,1.12,i%2?GOLD:VIOLET,.69);
      view.beam('arrayBlade'+i,origin,target,.066+.026*Math.sin(age*15),i%2?GOLD:VIOLET,appear*(1-fold*.53)*.68,age);
      const count=reduced?5:Math.ceil(s.dust/5);
      for(let j=0;j<count;j++){
        const t=(age*1.7+j/count)%1,point=origin.clone().lerp(target,t);
        point.y+=Math.sin(j+age*12)*.093;
        this.star(point,.039*(1-fold*.50),j%3?IVORY:VIOLET,t*9,1, .72);
      }
    }
    view.radial('arrayGround',STAR_CENTER,0,6.2,4.9,VIOLET,appear*(1-fold)*.53,age,.71,.84);
    view.radial('arrayCenter',STAR_CENTER,0,s.centerRadius*RULES.cell,s.centerRadius*RULES.laneGap,
      GOLD,appear*(1-fold)*(.62+.12*Math.sin(age*TAU/s.interval)),age,.37,1.4);
  }
  bolt(lines,a,b,seed,time,width=.28){
    let last=a;
    for(let i=1;i<=9;i++){
      const t=i/9,k=Math.sin(t*Math.PI)*width;
      const p=a.clone().lerp(b,t).add(P(0,(random(seed+i*3+Math.floor(time*14))-.5)*k,(random(seed+i*5)-.5)*k));
      lines.push(last,p);last=p;
    }
  }
  cosmos(view,b,rite,visualTime,reduced){
    const s=STAR_STARS[4],actual=b.time-rite.start,record=this.verdicts.get(rite.id);
    const age=record?Math.max(actual,s.verdict+visualTime-record.visualTime):actual;
    if(age>s.duration+.30)return;
    const shot=clamp((age-s.blastAt)/(s.verdict-s.blastAt));
    const after=starEase((age-s.verdict)/(s.duration-s.verdict));
    const veil=starEase(age/s.nebula)*(1-after);
    const t=age>=s.hold&&age<s.blastAt?s.hold:Math.min(age,s.duration);
    const gravity=starEase((t-s.collapse)/(s.hold-s.collapse));
    const bearing=clamp((t-s.birth)/(s.collapse-s.birth));
    const gather=starEase((t-s.nebula)/(s.birth-s.nebula));
    const origin=P(rite.x,1.01+Math.sin(Math.min(t,s.duration)/s.duration*Math.PI)*.53,laneZ(rite.lane));
    const core=P(STAR_CENTER,1.94,0);
    this.screen={t,depth:veil*.87,lens:reduced?0:gravity*veil,flash:reduced?0:shot*(1-after)*.64};
    if(age<s.blastAt){
      const gx=lerp(rite.x,STAR_CENTER,gravity),gz=laneZ(rite.lane)*(1-gravity);
      for(let i=0;i<3;i++){
        const spin=t*(i%2?1:-1)*s.galaxySpin;
        view.orbit('galaxy'+i,P(gx,.18+i*.03,gz),(2.9+i*1.23)*(1-gravity*.59),
          (2.2+i*.77)*(1-gravity*.59),i%2?VIOLET:GOLD,.43*veil,.018,spin,TAU*.93);
      }
      view.radial('starfield',STAR_CENTER,0,s.stormRadius,s.stormRadius*.89,VIOLET,.58*veil,t,.62);
      for(let i=0;i<s.orbitDust/(reduced?3:1);i++){
        const k=(random(i+16)+t*(.16+random(i+29)*.56))%1;
        const a=i*2.39996-t*2.22,dist=(1-k)*5.1*(1-gravity*.84);
        this.star(P(lerp(rite.x,STAR_CENTER,gravity)+Math.cos(a)*dist,.18+k*(.9-gravity*.53),Math.sin(a)*dist*.75),
          (.019+random(i)*.038)*(1-gravity*.49),i%4?GOLD:VIOLET,-a,1,.68+veil*.24);
      }
    }
    if(t<s.birth){
      const turns=TAU*s.bodyTurns*gather;
      for(let i=0;i<5;i++){
        const a=Math.PI*.5+TAU*i/5+turns,lit=starEase((t/s.nebula-i*.14)/.23);
        const tip=origin.clone().add(P(Math.cos(a)*.43,Math.sin(a)*.40,.15));
        const inside=origin.clone().lerp(tip,.31);
        view.beam('bodyTrace'+i,inside,tip,.018,GOLD,lit*.64*(1-gather*.38),t);
        view.glow('bodyTip'+i,tip,.25+lit*.20,GOLD,lit*.58);
      }
    }
    if(t>=s.nebula&&t<s.hold){
      const suns=[];
      for(let i=0;i<5;i++){
        const a=i*TAU/5-bearing*TAU*s.orbitTurns-gather*.84,color=ORBIT_COLORS[i];
        const orbit=angle=>P(STAR_CENTER+Math.cos(angle)*s.radius*(1.04+i*.019),
          2.35+(i-2)*.17+Math.sin(angle)*.64,.32+Math.sin(angle)*s.radius*(.59+i*.023));
        const position=origin.clone().lerp(orbit(a),gather).lerp(core,gravity);
        suns.push(position);
        const scale=this.world.actors.entries.get(rite.source)?.height??.95;
        const radius=(.11+gather*scale*s.sunScale*.223)*(1-gravity*.79);
        view.sun('sun'+i,position,radius,color,t+i*.61,.86-gravity*.43);
        view.glow('corona'+i,position,radius*2.78,color,(.13+gather*.22)*(1-gravity));
        view.orbit('sunArc'+i,position,radius*1.16,radius*.58,color,gather*.55*(1-gravity),radius*.32,a,TAU*.81);
        if(t<s.birth){
          const tipAngle=Math.PI*.5+TAU*i/5+TAU*s.bodyTurns*gather;
          const tip=origin.clone().add(P(Math.cos(tipAngle)*.43,Math.sin(tipAngle)*.40,.15));
          view.beam('birth'+i,tip,position,.042+gather*.081,GOLD,(1-gather)*.75,t);
        }
        if(t>=s.birth&&t<s.collapse){
          const foot=P(STAR_CENTER+Math.cos(a+1.08)*6.1,.18,Math.sin(a+1.08)*4.19);
          view.beam('solarRay'+i,position,foot,.052+random(i)*.047,i%2?color:VIOLET,.28,t,true);
          view.radial('solarGround'+i,foot.x,foot.z,1.19,1.06,color,.33,t,.4);
        }
        if(gather>.45){
          const points=[];
          const point=step=>origin.clone().lerp(orbit(a+step*.044),gather).lerp(core,gravity);
          for(let j=0;j<25;j++)points.push(point(j),point(j+1));
          const trail=view.lines('sunTrail'+i,points,color,gather*(1-gravity)*.63,false);
          trail.renderOrder=-3;
          for(let j=1;j<7;j++)this.star(point(j*3),.052*(1-j*.093)*(1-gravity),color,a,1.4,.88);
        }
      }
      const links=[];
      for(let i=0;i<5;i++)this.bolt(links,suns[i],suns[(i+2)%5],i*7,t,.43);
      view.lines('solarLinks',links,IVORY,gather*(1-gravity)*.34,false).renderOrder=-4;
      if(age>=s.birth&&age<s.collapse)for(let i=0;i<s.meteors/(reduced?4:1);i++){
        const k=(random(i+19)+t*(.76+random(i)*.76))%1,a=i*2.4-t*s.meteorSpin+k*4;
        const dist=(1-k*.75)*s.stormRadius*(.30+random(i*4)*.67);
        const point=P(STAR_CENTER+Math.cos(a)*dist,.19+(1-k)*5.1,Math.sin(a)*dist*.73);
        this.star(point,.021+random(i+10)*.050,i%4?IVORY:VIOLET,a,1.58,.67+k*.2);
      }
    }
    if(t>=s.collapse&&age<s.verdict){
      const density=gravity*(1-shot*.93),r=(.18+Math.sin(Math.PI*gravity*.84)*1.70)*(1-shot*.90);
      view.sun('core',core,r,gravity>.70?IVORY:VIOLET,t,.95);
      view.glow('coreShell',core,r*3.1,IVORY,.39);
      if(!reduced&&age<s.hold)for(let i=0;i<s.orbitDust;i++){
        const k=(random(i)+t*.92)%1,a=i*2.39+gravity*TAU*2,d=(1-k)*(5.8-gravity*4.7);
        this.star(P(core.x+Math.cos(a)*d,core.y+(random(i*4)-.5)*d,core.z+Math.sin(a)*d*.68),
          .034*(1-gravity*.52),i%4?GOLD:VIOLET,a,1.7,.73);
      }
      const fractures=[];
      for(let i=0;i<11;i++){
        const a=i*TAU/11;
        this.bolt(fractures,core.clone().add(P(0,0,r*.68)),
          core.clone().add(P(Math.cos(a)*r*.86,Math.sin(a)*r*.73,r*.61)),i,t,r*.16);
      }
      view.lines('coreCracks',fractures,IVORY,density*.84);
    }
    if(age>=s.blastAt)this.supernova(view,s,age,reduced,record);
    if(actual<s.verdict&&!rite.resolved)this.poseTargets(view,rite,Math.min(actual,s.hold),reduced);
  }
  poseTargets(view,rite,age,reduced){
    for(const mark of rite.targets){
      const e=this.world.actors.entries.get(mark.id);
      if(!e||e.data?.finaleLock?.rite!==rite.id)continue;
      const pose=starVisualPose(rite,mark,rite.start+age);
      e.root.visible=e.sprite.visible=true;
      e.root.position.set(pose.x,pose.y,pose.z);
      e.sprite.quaternion.copy(this.world.camera.quaternion);e.sprite.rotateZ(pose.roll*(reduced?.24:1));
      e.sprite.material.color.lerp(this.tint.setHex(0xffc46e),starEase(age/3)*.48);
      e.sprite.material.opacity=.94;
      if(e.mireCut){e.mireCut.value=0;e.mireWaterline.value=0;}
      if(age>=2){e.bars.visible=false;e.level.visible=false;}
      view.radial('mark'+mark.id,mark.x,laneZ(mark.lane),.74,.54,GOLD,starEase(age/.68)*.61,age,.43);
    }
  }
  supernova(view,s,age,reduced,record){
    const nova=clamp((age-s.blastAt)/(s.returnAt-s.blastAt)),end=starEase((age-s.verdict)/(s.duration-s.verdict));
    const expand=starEase((age-s.blastAt)/(s.verdict-s.blastAt)),core=P(STAR_CENTER,.76,0);
    view.glow('nova',core,(.40+expand*6.2)*(1-end*.59),IVORY,(1-end)*.72);
    view.radial('novaFading',STAR_CENTER,0,s.shockRadius*1.03,s.shockRadius*.86,VIOLET,
      (1-end)*.80,age,Math.min(.94,.16+expand*.77),1.3);
    for(let i=0;i<3;i++){
      const mesh=view.use('novaShock'+i,()=>new T.Mesh(new T.SphereGeometry(1,36,18,0,TAU,0,Math.PI*.5),
        luminous(i===1?VIOLET:IVORY,.16)));
      const r=.3+expand*s.shockRadius*(1+i*.115)+end*3.12;
      mesh.position.set(STAR_CENTER,.13,0);mesh.scale.set(r,r*(.38+i*.07),r*.76);
      mesh.material.opacity=(1-end)*(.18-i*.034);
    }
    const outline=[],cracks=[];
    for(let i=0;i<5;i++){
      const a=i*TAU/5;
      const from=P(STAR_CENTER+Math.cos(a)*expand*4.4,.16,Math.sin(a)*expand*3.4);
      const jet=view.use('novaJet'+i,()=>column(i%2?VIOLET:IVORY,.39,6.1));
      jet.position.copy(from).add(P(0,2.84,0));jet.scale.setScalar(.30+expand*.8);
      jet.material.uniforms.t.value=age;jet.material.uniforms.alpha.value=expand*(1-end)*.72;
      const c=a+TAU*.4;
      outline.push(P(STAR_CENTER+Math.cos(a)*expand*5.82,2.16+.6*nova,Math.sin(a)*expand*3.9),
        P(STAR_CENTER+Math.cos(c)*expand*5.82,2.16+.6*nova,Math.sin(c)*expand*3.9));
    }
    for(let i=0;i<22;i++){
      const angle=i*2.4,r=expand*(3.2+random(i)*4.85);
      this.bolt(cracks,P(STAR_CENTER,.154,0),P(STAR_CENTER+Math.cos(angle)*r,.155,Math.sin(angle)*r*.81),i,age,.49);
    }
    view.lines('novaPentagram',outline,VIOLET,expand*(1-end)*.74);
    view.lines('novaCracks',cracks,GOLD,expand*(1-end)*.76);
    for(let i=0;i<s.afterDust/(reduced?3:1);i++){
      const a=i*2.39996,r=(expand+end*.85)*(1.4+random(i)*5.45),p=Math.max(0,Math.sin(Math.PI*nova)*2.1)+(1-end)*random(i+55);
      this.star(P(STAR_CENTER+Math.cos(a)*r,.13+p,Math.sin(a)*r*.71),(.026+random(i+7)*.08)*(1-end),
        i%5?IVORY:VIOLET,age*5+i,1.24,.56+expand*.37);
    }
    if(!record)return;
    const shatter=starEase((age-s.verdict-.06)/.52);
    for(const [i,picture] of record.pictures.entries()){
      if(shatter>=.99)continue;
      const mesh=view.use('effigy'+i,()=>new T.Mesh(picture.geometry.clone(),new T.MeshBasicMaterial({
        map:picture.map,color:GOLD,transparent:true,alphaTest:.045,depthWrite:false,toneMapped:false,side:T.DoubleSide
      })));
      mesh.position.set(picture.x,picture.y+shatter*.46,picture.z);
      mesh.quaternion.copy(this.world.camera.quaternion);mesh.rotateZ(picture.roll);
      mesh.scale.copy(picture.scale).multiplyScalar(1-shatter*.44);
      mesh.material.opacity=1-shatter;
      for(let j=0;j<s.shards/(reduced?3:1);j++){
        const a=j*2.4+i,r=shatter*(.32+random(i*3+j)*1.48);
        this.star(P(picture.x+Math.cos(a)*r,picture.y+.25+random(j-i)*r,picture.z+Math.sin(a)*r),
          (.034+random(j)*.058)*(1-shatter),j%5?GOLD:VIOLET,a+age*9);
      }
    }
  }
  impactStages(b,reduced){
    for(const [id,e] of this.impacts){
      const raw=b.time-e.at,life=e.type==='starHit'?.39:e.type==='starMeteorLand'?.62:.74;
      if(raw>=life){this.impacts.delete(id);continue;}
      const p=clamp(raw/life),z=laneZ(e.lane),view=this.stage(id);
      const color=e.star===4||e.type==='starArrayBlast'?VIOLET:GOLD;
      const large=e.type!=='starHit',rx=large?e.type==='starArrayBlast'?5.1:2.14:.92;
      view.radial('groundFade',e.x,z,rx*(.60+p*.46),rx*.79,color,1-p,raw,.19+p*.61,1.42);
      if(large){
        const jet=view.use('jet',()=>column(e.type==='starMeteorLand'?BLUE:VIOLET,.55,3.9));
        jet.position.set(e.x,1.91*(1-p),z);jet.scale.setScalar(.5+p*.86);
        jet.material.uniforms.t.value=raw;jet.material.uniforms.alpha.value=(1-p)*.70;
        const dome=view.use('dome',()=>new T.Mesh(new T.SphereGeometry(1,18,12,0,TAU,0,Math.PI*.5),luminous(color)));
        dome.position.set(e.x,.125,z);dome.scale.set(rx*p+.08,rx*p*.54+.05,rx*p*.76+.06);
        dome.material.opacity=(1-p)*.22;
        const cracks=[];
        for(let i=0;i<9;i++){
          const a=i*2.4,r=(.35+random(i+e.id))*p*rx;
          this.bolt(cracks,P(e.x,.145,z),P(e.x+Math.cos(a)*r,.147,z+Math.sin(a)*r*.76),i,raw,.23);
        }
        view.lines('groundCracks',cracks,color,(1-p)*.71);
      }else if(e.star>=2){
        view.orbit('cut',P(e.x,.6,z),.37+p*.74,.22+p*.43,color,(1-p)*.82,.27,.23,TAU*.51);
      }
      const count=large?STAR_STARS[2].dust:STAR_STARS[0].fragments;
      for(let i=0;i<count/(reduced?3:1);i++){
        const a=i*2.4,r=p*rx*random(i+e.id);
        this.star(P(e.x+Math.cos(a)*r,.13+Math.sin(p*Math.PI)*random(i)*1.22,z+Math.sin(a)*r*.78),
          (.033+.047*random(i+30))*(1-p),i%4?color:BLUE,a+raw*15,1,.84);
      }
    }
  }
  update(b,visualTime,reduced){
    this.live=new Set();this.screen=null;this.stars.count=0;
    this.projectiles(b,reduced);
    for(const u of b.units){
      const cast=u.skill;
      if(u.hp<=0||cast?.kind!==STARFRUIT||cast.star===5)continue;
      const view=this.stage('cast'+u.id),age=b.time-cast.start;
      if(cast.star===1)this.scatter(view,cast,age);
      else if(cast.star===2)this.blades(view,cast,age,reduced);
      else if(cast.star===3)this.meteors(view,cast,age,reduced);
      else this.formation(view,cast,age,reduced);
    }
    for(const rite of b.starRites??[])if(!rite.cancelled)this.cosmos(this.stage('rite'+rite.id),b,rite,visualTime,reduced);
    this.impactStages(b,reduced);this.bursts.update(b.time,reduced);
    for(const [id,stage] of this.stages)if(!this.live.has(id)){stage.dispose();this.stages.delete(id);}
    for(const [id,record] of this.verdicts){
      if(Math.max(b.time-record.at,visualTime-record.visualTime)<1.2)continue;
      for(const picture of record.pictures)picture.geometry.dispose();
      this.verdicts.delete(id);
    }
    this.stars.instanceMatrix.needsUpdate=true;
    if(this.stars.instanceColor)this.stars.instanceColor.needsUpdate=true;
  }
  renderScreen(){
    if(!this.screen)return;
    this.lens??=new StarScreen();
    this.lens.draw(this.world.renderer,this.screen);
  }
  clear(){
    for(const stage of this.stages.values())stage.dispose();
    for(const record of this.verdicts.values())for(const picture of record.pictures)picture.geometry.dispose();
    this.stages.clear();this.impacts.clear();this.verdicts.clear();
    this.stars.count=0;this.screen=null;this.bursts.clear();
  }
  dispose(){
    this.clear();this.lens?.dispose();this.bursts.dispose();this.world.scene.remove(this.stars);
    this.stars.dispose();this.stars.material.dispose();this.shape.dispose();
  }
}
