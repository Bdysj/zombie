import * as T from './three.js';
import {RULES,laneZ} from './config.js';
import {CHOMPER} from './plant-skill-projectiles.js';
import {CHOMP_CENTER,CHOMP_ROW,CHOMP_STARS,chompEase,chompMarks,chompVisualPose} from './chomper-skill.js';
import {StageBursts,TAU,fieldMesh,luminous,releaseStage} from './stage-effects.js';
import {makeGlow} from './visuals.js';

const LILAC=0xc992ff,PURPLE=0x6e2ab6,CRIMSON=0xee3e97,ACID=0x9ae23b;
const point=(x,y,z)=>new T.Vector3(x,y,z);
const mix=T.MathUtils.lerp;
const rand=i=>.5+.5*Math.sin(i*91.367+32.1);
const clip=`completed-${CHOMPER}-attack`;
const clamp=t=>Math.max(0,Math.min(1,t));

const FIELD=`uniform float accent;
void main(){
  vec2 p=(q-.5)*2.;float a=atan(p.y,p.x),r=length(p);
  float wav=.085*sin(a*5.+t*1.7)+.041*sin(a*11.-t*2.5);
  float edge=1.-smoothstep(.30,.96,r+wav);
  float film=.5+.5*sin(r*32.-a*4.+sin(a*5.+r*17.)*2.4-t*5.);
  float tails=pow(.5+.5*sin(a*9.+sin(r*18.)*.79+t*.46),7.);
  float rim=exp(-abs(r+wav-.64)*27.);
  float foam=pow(.5+.5*sin(a*41.+r*36.-t*3.1),10.);
  vec3 color=mix(tint,tint+vec3(.25,.21,.054),clamp(film*.52+foam*.28,0.,1.));
  gl_FragColor=vec4(color,alpha*edge*(.13+rim*.54+film*.25+tails*.39+foam*.16)*accent);
}`;
const FLESH=`varying float volume;void main(){
  float v=abs(q.y);
  float folds=pow(.5+.5*sin(q.x*7.9+v*7.+sin(q.x*3.3)*1.5+t*2.),7.);
  float gum=exp(-v*6.7),crown=sin(v*1.4)*.38;
  float shine=exp(-abs(v-.24-.11*cos(q.x*.67))*6.);
  float edge=smoothstep(.12,.43,volume);
  vec3 flesh=mix(tint*.35,vec3(.64,.22,.62),gum*.67+folds*.19+crown*.23);
  gl_FragColor=vec4(flesh*(.64+edge*.36)+vec3(.36,.12,.35)*shine*.27+folds*gum*vec3(.19,.066,.17),alpha);
}`;
const THROAT=`void main(){
  vec2 p=(q-.5)*2.;float r=length(p),a=atan(p.y,p.x);
  float maw=1.-smoothstep(.63,.98,r+.045*sin(a*5.+t));
  float streak=pow(.5+.5*sin(a*6.+r*22.+t*5.),9.)*smoothstep(.08,.35,r);
  vec3 color=mix(vec3(.010,.004,.021),tint,streak*.31+smoothstep(.30,.98,r)*.26);
  gl_FragColor=vec4(color,alpha*maw);
}`;
const CARAPACE=`void main(){
  vec2 p=(q-.5)*2.;
  float grain=.5+.5*sin(p.y*36.+sin(p.x*19.+p.y*4.)*2.);
  float ribs=pow(.5+.5*cos(p.x*25.+sin(p.y*11.)*1.9),7.);
  float sheen=exp(-abs(p.y+.20*sin(p.x*7.)-.28)*7.);
  vec3 skin=mix(tint*.34,tint+vec3(.28,.086,.19),.25+ribs*.24+sheen*.22);
  gl_FragColor=vec4(skin*(.77+grain*.25),alpha);
}`;
const TONGUE=`void main(){
  float stripe=pow(.5+.5*cos(q.x*72.-q.y*24.-t*22.),5.);
  float vein=pow(.5+.5*sin(q.y*18.+q.x*6.28),12.);
  gl_FragColor=vec4(mix(tint,vec3(.99,.65,.89),stripe*.42+vein*.29),alpha);
}`;
const SLASH=`void main(){
  vec2 p=(q-.5)*2.;
  float r=length(vec2(p.x,p.y*1.42));
  float arc=exp(-abs(r-.71)*22.)*smoothstep(-.15,.52,p.x);
  float dust=pow(.5+.5*cos(atan(p.y,p.x)*24.-t*7.),6.);
  gl_FragColor=vec4(mix(tint,vec3(.94,.76,1.),dust*.59),alpha*arc*(.48+dust*.51));
}`;

function jawGeometry(sign){
  const s=new T.Shape();
  s.moveTo(-4.2,0);
  s.bezierCurveTo(-4.28,sign*.54,-3.78,sign*1.11,-3.08,sign*1.26);
  s.bezierCurveTo(-1.70,sign*1.91,1.84,sign*1.87,3.24,sign*1.14);
  s.bezierCurveTo(3.97,sign*.86,4.26,sign*.42,4.13,0);
  s.bezierCurveTo(2.55,sign*.22,1.95,sign*.09,0,0);
  s.bezierCurveTo(-1.36,sign*.085,-2.91,sign*.22,-4.2,0);
  return new T.ExtrudeGeometry(s,{depth:.31,bevelEnabled:true,bevelSize:.102,bevelThickness:.12,bevelSegments:4,curveSegments:30});
}

function cheekGeometry(side){
  const s=new T.Shape(),x=n=>n*side;
  s.moveTo(x(3.43),.96);
  s.bezierCurveTo(x(4.15),1.07,x(4.86),.72,x(4.91),.23);
  s.bezierCurveTo(x(5.03),-.39,x(4.65),-1.02,x(3.57),-1.01);
  s.bezierCurveTo(x(3.72),-.74,x(4.18),-.32,x(4.12),.01);
  s.bezierCurveTo(x(4.12),.53,x(3.84),.74,x(3.43),.96);
  return new T.ExtrudeGeometry(s,{depth:.34,bevelSize:.10,bevelThickness:.10,bevelSegments:4,curveSegments:18});
}

function teethGeometry(sign){
  const geometry=new T.BufferGeometry(),vertices=[],colors=[];
  const tint=new T.Color();
  const triangle=(a,b,c,first,second,third)=>{
    vertices.push(...a,...b,...c);
    for(const color of [first,second,third]){tint.setHex(color);colors.push(tint.r,tint.g,tint.b);}
  };
  for(let i=0;i<12;i++){
    const x=(i-5.5)*.65+(sign<0?.31:0)+(rand(i+4)-.5)*.08,width=.40+rand(i+2)*.22;
    const y=(.035+Math.abs(x)*.026)*sign;
    const fang=i===1||i===10;
    const length=(.26+rand(i+22)*.27+(fang?.24:0))*(1-Math.abs(x)*.07);
    const left=[x-width*.50,y,.33],right=[x+width*.50,y,.33],ridge=[x-width*.087,y-.045*sign,.66];
    const tip=[x+.15+rand(i)*.085,y-sign*length,.56];
    triangle(left,ridge,tip,0xa064ba,0xf6dbff,0xfbf2ff);
    triangle(ridge,right,tip,0xf6dbff,0xb58ac9,0xfbf2ff);
    triangle(left,tip,right,0x724b82,0xd6a9fa,0x8755a6);
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return geometry;
}

function jawSilhouette(picture){
  const material=new T.MeshBasicMaterial({map:picture.map,
    color:0xc78cf1,transparent:true,alphaTest:.05,depthWrite:false,toneMapped:false,side:T.DoubleSide});
  const split={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.chompSplit=split;
    shader.vertexShader='varying vec2 chompCell;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nchompCell=position.xy;');
    shader.fragmentShader='varying vec2 chompCell;uniform float chompSplit;\n'+shader.fragmentShader.replace('#include <map_fragment>',
      `#include <map_fragment>
      vec2 grid=floor(chompCell*vec2(25.,21.));
      float frag=fract(sin(dot(grid,vec2(127.1,311.7)))*43758.5453);
      if(frag<chompSplit)discard;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.68,.29,.95),.54);`);
  };
  const ghost=new T.Mesh(picture.geometry.clone(),material);
  ghost.userData.split=split;ghost.renderOrder=15;
  return ghost;
}

class ChompStage{
  nodes=new Map();
  constructor(world){this.world=world;this.group=new T.Group();world.scene.add(this.group);}
  use(key,build,bloom=false){
    if(!this.nodes.has(key)){
      const node=build();this.nodes.set(key,node);this.group.add(node);
      if(bloom)this.world.bloom.mark(node);
    }
    const node=this.nodes.get(key);node.visible=true;return node;
  }
  reset(){for(const node of this.nodes.values())node.visible=false;}
  field(key,x,z,rx,rz,color,alpha,time,accent=1){
    const node=this.use(key,()=>fieldMesh(new T.PlaneGeometry(2,2),FIELD,{color,extra:{accent:{value:1}}}));
    node.position.set(x,.161,z);node.rotation.x=-Math.PI/2;node.scale.set(rx,rz,1);
    const u=node.material.uniforms;u.alpha.value=alpha;u.t.value=time;u.accent.value=accent;
  }
  glow(key,position,size,color,opacity){
    const node=this.use(key,()=>makeGlow(this.world.glow,color,1,1));
    node.position.copy(position);node.scale.setScalar(size);node.material.opacity=opacity;
    return node;
  }
  slash(key,position,size,angle,color,alpha,time,direction=1){
    const node=this.use(key,()=>fieldMesh(new T.PlaneGeometry(2,2),SLASH,{color}),true);
    node.position.copy(position);node.quaternion.copy(this.world.camera.quaternion);node.rotateZ(angle);
    node.scale.set(size*direction,size,1);
    node.material.uniforms.alpha.value=alpha;node.material.uniforms.t.value=time;
  }
  lines(key,points,color,opacity){
    const node=this.use(key,()=>{
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.BufferAttribute(new Float32Array(600*3),3).setUsage(T.DynamicDrawUsage));
      const line=new T.LineSegments(geo,new T.LineBasicMaterial({
        color,transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending
      }));
      line.frustumCulled=false;return line;
    });
    const position=node.geometry.attributes.position;
    const count=Math.min(position.count,points.length);
    for(let i=0;i<count;i++)position.setXYZ(i,points[i].x,points[i].y,points[i].z);
    position.needsUpdate=true;node.geometry.setDrawRange(0,count);node.material.opacity=opacity;
    return node;
  }
  tube(key,curve,width,color,time,alpha,taper=.75){
    const segments=24,sides=7;
    const node=this.use(key,()=>fieldMesh(new T.TubeGeometry(new T.LineCurve3(point(0,0,0),point(0,1,0)),
      segments,width,sides,false),TONGUE,{color,blending:T.NormalBlending}));
    node.frustumCulled=false;
    const positions=node.geometry.attributes.position;
    for(let i=0;i<=segments;i++){
      const u=i/segments,at=curve.getPoint(u),tangent=curve.getTangent(u);
      const a=(Math.abs(tangent.x)>.87?point(0,0,1):point(1,0,0)).cross(tangent).normalize();
      const b=tangent.clone().cross(a),r=width*(1-u*taper);
      for(let j=0;j<=sides;j++){
        const angle=j*TAU/sides;
        const p=at.clone().addScaledVector(a,Math.cos(angle)*r).addScaledVector(b,Math.sin(angle)*r);
        positions.setXYZ(i*(sides+1)+j,p.x,p.y,p.z);
      }
    }
    positions.needsUpdate=true;
    node.material.uniforms.alpha.value=alpha;node.material.uniforms.t.value=time;
    return node;
  }
  phantom(key,at,size,direction,frame,opacity,lean=0,depth=0){
    const actors=this.world.actors;
    if(!actors.meta[clip])return null;
    const node=this.use(key,()=>actors.plane(clip));
    const m=actors.meta[clip];
    node.position.copy(at);node.position.y-=30*size/80;
    node.quaternion.copy(this.world.camera.quaternion);node.rotateZ(lean);
    node.scale.set(direction*m.width*size/80,m.height*size/80,1);
    node.renderOrder=depth;node.material.color.setHex(0xc283f2);node.material.opacity=opacity;
    actors.frame(node,clip,frame*m.totalMs/m.frameCount,true);
    return node;
  }
  head(center,size,gap,lean,muscle,alpha,time){
    const rig=this.use('beastHead',()=>{
      const group=new T.Group();
      const shell=fieldMesh(new T.SphereGeometry(1,48,30),CARAPACE,{color:0x7f35a8,blending:T.NormalBlending});
      shell.renderOrder=8;
      group.add(shell);
      for(const side of [-1,1]){
        const cheek=fieldMesh(cheekGeometry(side),CARAPACE,{color:0x804095,blending:T.NormalBlending});
        cheek.material.vertexShader=`varying vec2 q;void main(){
          q=vec2(abs(position.x)*.26,position.y*.5+.5);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
        const hinge=fieldMesh(new T.SphereGeometry(1,18,14),CARAPACE,{color:0x844294,blending:T.NormalBlending});
        const iris=new T.Mesh(new T.SphereGeometry(1,16,10),luminous(0xa9db83,.9,T.NormalBlending));
        cheek.renderOrder=12;hinge.renderOrder=11;iris.renderOrder=13;
        iris.position.set(side*3.61,1.11,.59);iris.scale.set(.27,.095,.10);iris.rotation.z=-side*.25;
        group.add(cheek,hinge,iris);
      }
      return group;
    });
    rig.position.copy(center);rig.quaternion.copy(this.world.camera.quaternion);rig.rotateZ(lean);
    rig.scale.set(size*(1+muscle*.052),size*(1-muscle*.034),size);
    const [shell,...sides]=rig.children.filter(node=>!node.userData.mandible);
    shell.position.set(0,.11,-.67);shell.scale.set(4.66,Math.max(1.43,gap+1.09),1.37);
    shell.material.uniforms.alpha.value=alpha*.92;shell.material.uniforms.t.value=time;
    for(let i=0;i<2;i++){
      const [cheek,hinge,iris]=sides.slice(i*3,i*3+3),side=i?1:-1;
      cheek.position.z=-.09;cheek.scale.y=gap+.48;
      hinge.position.set(side*4.12,-gap*.02,.16);
      hinge.scale.set(.50+muscle*.10,gap*.59+.28,.43);
      for(const piece of [cheek,hinge]){
        piece.material.uniforms.alpha.value=alpha;
        piece.material.uniforms.t.value=time;
      }
      iris.position.y=gap+.80-muscle*.21;
      iris.material.opacity=alpha*.78;
    }
    return rig;
  }
  jaw(key,head,sign,gap,alpha,time,muscle){
    const group=this.use(key,()=>{
      const bone=new T.Group();
      const flesh=fieldMesh(jawGeometry(sign),FLESH,{color:0x8737bb,blending:T.NormalBlending});
      flesh.material.vertexShader=`varying vec2 q;varying float volume;void main(){
        q=position.xy;volume=position.z;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
      const teeth=new T.Mesh(teethGeometry(sign),new T.MeshBasicMaterial({
        vertexColors:true,transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide
      }));
      flesh.renderOrder=12;teeth.renderOrder=13;bone.add(flesh,teeth);bone.userData.mandible=true;
      return bone;
    });
    const [flesh,teeth]=group.children;
    if(group.parent!==head)head.add(group);
    group.position.set(0,sign*gap,.13+muscle*.17);
    group.rotation.set(sign*gap*.079,0,-sign*.053*gap);
    group.scale.set(1+muscle*.045,1+muscle*.08,1);
    flesh.material.uniforms.alpha.value=alpha;flesh.material.uniforms.t.value=time;
    teeth.material.opacity=alpha*(.74+.23*chompEase((time-1.08)/.73));
    return group;
  }
  dispose(){releaseStage(this.group);}
}

class AbyssScreen{
  size=new T.Vector2();
  scene=new T.Scene();
  camera=new T.Camera();
  constructor(){
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{frame:{value:null},dark:{value:0},pull:{value:0},snap:{value:0},aspect:{value:1}},
      depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:'varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`varying vec2 q;uniform sampler2D frame;uniform float dark,pull,snap,aspect;
        void main(){
          vec2 v=q-vec2(.5,.55);
          float r=length(v*vec2(aspect,1.));
          float well=smoothstep(.04,.38,r)*(1.-smoothstep(.42,.92,r));
          vec2 bend=v*well*(.23*pull-.29*snap)+vec2(-v.y/aspect,v.x)*well*pull*.15;
          vec3 scene=texture2D(frame,clamp(q+bend,0.,1.)).rgb;
          vec3 color=mix(scene,scene*vec3(.73,.50,.80)+vec3(.044,.008,.068),dark);
          color*=1.-smoothstep(.28,.92,r)*dark*.33;
          color+=vec3(.37,.16,.45)*snap*exp(-r*r*7.);
          gl_FragColor=vec4(color,1.);
        }`
    }));
    this.quad.frustumCulled=false;this.scene.add(this.quad);
  }
  draw(renderer,{dark,pull,snap}){
    renderer.getDrawingBufferSize(this.size);
    const {x:w,y:h}=this.size;
    if(!this.texture||this.texture.image.width!==w||this.texture.image.height!==h){
      this.texture?.dispose();this.texture=new T.FramebufferTexture(w,h);
      this.texture.minFilter=this.texture.magFilter=T.LinearFilter;
    }
    const u=this.quad.material.uniforms;
    u.frame.value=this.texture;u.aspect.value=w/Math.max(1,h);u.dark.value=dark;u.pull.value=pull;u.snap.value=snap;
    renderer.copyFramebufferToTexture(this.texture);
    const clear=renderer.autoClear;
    try{renderer.autoClear=false;renderer.render(this.scene,this.camera);}
    finally{renderer.autoClear=clear;}
  }
  dispose(){this.texture?.dispose();this.quad.geometry.dispose();this.quad.material.dispose();}
}

export class ChomperVFX{
  stages=new Map();
  records=new Map();
  effects=new Map();
  fireOrigins=new Map();
  posed=new Map();
  dummy=new T.Object3D();
  tint=new T.Color();
  constructor(world){
    this.world=world;this.bursts=new StageBursts(world);
    this.dust=new T.InstancedMesh(new T.OctahedronGeometry(1,0),luminous(0xffffff,.84),1250);
    this.dust.instanceMatrix.setUsage(T.DynamicDrawUsage);this.dust.frustumCulled=false;this.dust.count=0;
    world.scene.add(this.dust);
  }
  get glowing(){return this.stages.size>0||this.bursts.live.length>0;}
  stage(key){
    this.live.add(key);
    if(!this.stages.has(key))this.stages.set(key,new ChompStage(this.world));
    const stage=this.stages.get(key);stage.reset();return stage;
  }
  grain(at,size,color,angle=0,stretch=1,value=1){
    const i=this.dust.count;
    if(i>=this.dust.instanceMatrix.count||size<.004)return;
    const d=this.dummy;d.position.copy(at);d.rotation.set(angle,angle*.56,angle*.31);
    d.scale.set(size*stretch,size,size);d.updateMatrix();
    this.dust.setMatrixAt(i,d.matrix);this.dust.setColorAt(i,this.tint.setHex(color).multiplyScalar(value));
    this.dust.count++;
  }
  mouth(cast){
    const e=this.world.actors.entries.get(cast.source),sprite=e?.ghostKind===CHOMPER?e.ghost:e?.sprite;
    if(sprite){
      const local=point(145/240-.5,1-65/136,.04);
      return this.world.scene.worldToLocal(sprite.localToWorld(local));
    }
    return point(cast.x+.52*cast.direction,.73,laneZ(cast.lane));
  }
  capture(event,visualTime){
    if(event.type!=='chompVerdict')return;
    const pictures=event.victims.flatMap(pose=>{
      const body=this.world.actors.entries.get(pose.id)?.sprite;
      return body?.material.map?[{...pose,geometry:body.geometry.clone(),map:body.material.map,spriteScale:body.scale.clone()}]:[];
    });
    this.records.set(event.id,{at:event.at,visualTime,pictures});
  }
  event(event,reduced){
    const s=event.type;
    if(!['chompBite','chompTongueContact','chompAcidLand','chompChain','chompChainFinal'].includes(s))return;
    this.effects.set(`${s}-${event.id}-${event.at}`,event);
    if(s!=='chompChain'){
      const acid=s==='chompAcidLand',final=s==='chompChainFinal';
      this.bursts.spawn(event,{color:acid?ACID:LILAC,count:reduced?9:final?48:19,radius:final?3.8:acid?1.2:.93,
        life:final?.77:.44,height:acid?.10:.40,rings:false,dirt:final,blades:!acid});
    }
  }
  tongue(view,b,cast,age){
    const s=CHOMP_STARS[1],mouth=this.mouth(cast);
    if(age>=s.bite+.02)return;
    const target=b.units.find(u=>u.id===cast.target);
    if(!target&&age>s.whip)return;
    const reach=chompEase((age-.07)/(s.whip-.07)),recoil=chompEase((age-s.whip)/(s.bite-s.whip));
    const turn=reach*TAU+Math.PI;
    const whip=mouth.clone().add(point(Math.cos(turn)*reach*2.2,.7*Math.sin(reach*Math.PI),Math.sin(turn)*reach*1.98));
    const victim=target?point(target.x,.63,laneZ(target.lane)):mouth;
    const tip=whip.lerp(victim,chompEase((age-.31)/(s.whip-.31)));
    const pulse=Math.sin(age*37)*(1-recoil);
    const curve=new T.CubicBezierCurve3(mouth,mouth.clone().lerp(tip,.32).add(point(0,.36+.26*pulse,.5*(1-reach))),
      mouth.clone().lerp(tip,.72).add(point(0,-.16,pulse*.30)),tip);
    view.tube('tongue',curve,(.15+.058*pulse)*reach,CRIMSON,age,reach*(1-.76*recoil),.43);
    for(let i=1;i<=10;i++){
      const p=curve.getPoint(i/10);p.y+=Math.sin(age*38-i*.80)*.14;
      this.grain(p,.055*reach*(1-recoil),i%3?CRIMSON:LILAC,age*8+i,1.8);
    }
    view.glow('tongueTip',tip,.50,CRIMSON,.64*(1-recoil));
  }
  acid(view,cast,age,reduced){
    const s=CHOMP_STARS[2],mouth=this.mouth(cast);
    if(age<s.release)view.glow('stomach',mouth.clone().add(point(-cast.direction*.39,-.21,0)),.63+age*.27,ACID,Math.sin(age*12)**2*.53);
    for(const shot of cast.acid){
      const t=(age-shot.launch)/s.flight,key=`${cast.source}-${cast.start}-${shot.index}`;
      if(t<0||t>=1)continue;
      if(!this.fireOrigins.has(key))this.fireOrigins.set(key,mouth.clone());
      this.liveShots.add(key);
      const start=this.fireOrigins.get(key),end=point(shot.x,.17,laneZ(shot.lane));
      const arc=new T.QuadraticBezierCurve3(start,start.clone().lerp(end,.58).add(point(0,1.93,0)),end);
      const front=arc.getPoint(t);
      view.glow('acidHead'+shot.index,front,.56,ACID,.58);
      const count=reduced?7:16;
      for(let i=0;i<count;i++){
        const p=arc.getPoint(Math.max(0,t-i*.025));
        p.x+=(rand(i+4)-.5)*i*.019;p.y+=Math.sin(i*1.8+age*13)*i*.012;p.z+=(rand(i+13)-.5)*i*.026;
        this.grain(p,.17*(1-i/count),i%4?ACID:0xe1f4a0,age*9+i,1.7,.94);
      }
    }
  }
  pool(view,field,age,reduced){
    const s=CHOMP_STARS[2],phase=clamp(age/s.life),fade=chompEase(age/.19)*(1-chompEase((phase-.71)/.29));
    const z=laneZ(field.lane);
    view.field('liquid',field.x,z,s.radius*RULES.cell*1.43,s.radius*RULES.laneGap*1.28,0x5cb52c,fade*.89,age);
    view.glow('acidVapor',point(field.x,.37,z),1.5,0x77bb33,fade*.26);
    for(let i=0;i<(reduced?11:30);i++){
      const k=(age*(.47+rand(i+4)*.53)+rand(i+8))%1,a=i*2.39996+age*.42,r=rand(i+3);
      this.grain(point(field.x+Math.cos(a)*r*1.11,.165+k*.68,z+Math.sin(a)*r*.86),
        Math.sin(Math.PI*k)*(.024+rand(i)*.058)*fade,i%4?ACID:0xd6fbab,a,1,fade*.8);
    }
  }
  corroding(view,e,age,reduced){
    const origin=e.root.position.clone().add(point(0,e.height*.45,.14)),points=[];
    for(let i=0;i<3;i++){
      const a=i*2.4+Math.floor(age*4)*.24;
      let from=origin.clone().add(point(Math.cos(a)*.09,Math.sin(a)*.16,0));
      for(let j=1;j<=5;j++){
        const to=origin.clone().add(point(Math.cos(a)*j*.064+(rand(i*17+j)-.5)*.16,
          Math.sin(a)*j*.081,0));
        points.push(from,to);from=to;
      }
    }
    view.lines('armorCracks',points,0xadf370,.45+.13*Math.sin(age*11)).renderOrder=5;
    if(!reduced)for(let i=0;i<9;i++){
      const p=(age*.71+rand(i))%1,a=i*2.4;
      this.grain(origin.clone().add(point(Math.cos(a)*p*.38,p*.49,Math.sin(a)*p*.29)),
        .039*(1-p),ACID,a,1.67);
    }
  }
  chain(view,cast,age,reduced){
    const s=CHOMP_STARS[3],spots=chompMarks(cast),home=point(cast.x,.15,laneZ(cast.lane));
    const fade=1-chompEase((age-s.bite)/.36);
    for(const [i,spot] of spots.entries()){
      if(age<spot.wake-.19)continue;
      const open=chompEase((age-spot.wake)/.22),sink=chompEase((age-s.bite-.08)/.34);
      const snapAt=i<2?s.first:s.first+(i-2)*s.spacing;
      const snap=chompEase((age-snapAt+.09)/.09)*(1-chompEase((age-snapAt)/.31));
      const closing=chompEase((age-s.fold)/(s.bite-s.fold));
      const x=spot.x,z=laneZ(spot.lane),origin=point(x,.15-.84*(1-open)-.76*sink,z);
      view.field('chainRift'+i,x,z,1.42,1.04,PURPLE,open*fade*.88,age);
      const curve=new T.CubicBezierCurve3(home,home.clone().lerp(origin,.35).add(point(0,.10,Math.sin(i)*.34)),
        home.clone().lerp(origin,.77).add(point(0,.21,Math.cos(i)*.32)),origin.clone().add(point(0,.39,0)));
      view.tube('root'+i,curve,.099,PURPLE,age,open*fade*.66);
      const frame=14+2*clamp(snap+closing);
      view.phantom('maw'+i,origin,2.81*open*(1-sink*.41),cast.direction,frame,open*fade*.87,
        (i%2?1:-1)*(.12+closing*.31));
      if(snap>.09){
        view.slash('chainSnap'+i,origin.clone().add(point(cast.direction*.48,.64,0)),1.09+snap*.43,
          snap*.35,LILAC,snap*.87,age,cast.direction);
        for(let j=0;j<(reduced?4:11);j++){
          const a=j*2.39996,spread=1-snap;
          this.grain(point(x+Math.cos(a)*spread*1.13,.22+spread*(.8+rand(j)),z+Math.sin(a)*spread*.78),
            .08*snap,j%5?0x906278:LILAC,age*12+j);
        }
      }
    }
  }
  restore(){
    for(const [e,order] of this.posed){e.root.scale.setScalar(1);e.sprite.renderOrder=order;}
    this.posed.clear();
  }
  targets(view,rite,age,reduced){
    const s=CHOMP_STARS[4];
    for(const mark of rite.targets){
      const e=this.world.actors.entries.get(mark.id);
      if(!e||e.data?.finaleLock?.rite!==rite.id)continue;
      const pose=chompVisualPose(rite,mark,rite.start+age);
      this.posed.set(e,e.sprite.renderOrder);e.root.visible=e.sprite.visible=true;e.sprite.renderOrder=14;
      e.root.position.set(pose.x,pose.y,pose.z);e.root.scale.setScalar(pose.scale);
      e.sprite.quaternion.copy(this.world.camera.quaternion);e.sprite.rotateZ(pose.roll*(reduced?.42:1));
      e.sprite.material.opacity=1;e.sprite.material.color.lerp(this.tint.setHex(0xe9cbff),.38);
      if(e.mireCut){e.mireCut.value=0;e.mireWaterline.value=0;}
      if(age>s.hunt){e.bars.visible=false;e.level.visible=false;}
      view.field('mark'+mark.id,mark.x,laneZ(mark.lane),.69,.58,PURPLE,
        chompEase(age/.68)*(1-chompEase((age-3.30)/1.10))*.86,age);
    }
  }
  abyss(view,b,rite,visualTime,reduced){
    const s=CHOMP_STARS[4],actual=b.time-rite.start,record=this.records.get(rite.id);
    const age=record?Math.max(actual,s.verdict+visualTime-record.visualTime):actual;
    if(age>s.duration+.22)return;
    const t=age>=s.hold&&age<s.close?s.hold:Math.min(age,s.duration);
    const grow=chompEase((t-s.rise)/(s.hunt-s.rise)),hunt=chompEase((t-s.hunt)/(s.collapse-s.hunt));
    const compress=chompEase((t-s.collapse)/(s.hold-s.collapse));
    const preload=chompEase((age-s.close)/.22);
    const slam=clamp((age-s.close-.20)/(s.verdict-s.close-.20));
    const snap=chompEase((age-s.verdict)/.14);
    const rest=chompEase((age-s.returnAt)/(s.duration-s.returnAt));
    const pulse=age>=s.returnAt?Math.sin(clamp((age-s.returnAt)/(s.duration-s.returnAt))*Math.PI*3)**2:0;
    const veil=chompEase(t/s.rise)*(1-rest),weight=.24*preload+.76*slam**2.24;
    const muscle=preload*(1-chompEase((age-s.verdict)/.37));
    this.screen={dark:veil*(.83-compress*.18),pull:reduced?0:hunt*(.32+compress*.20)*veil*(1-snap),snap:reduced?0:snap*(1-chompEase((age-s.verdict)/.43))*.61};
    const center=point(CHOMP_CENTER+Math.sin(t*4.9)*.24*hunt*(1-compress)*(1-rest),
      1.57+(1-rest)*.21-muscle*.12,.75+muscle*.40);
    const home=point(rite.x,.70,laneZ(rite.lane));
    const mouth=home.clone().lerp(center,grow);
    view.field('deepRoots',CHOMP_CENTER,0,7.1,5.4,PURPLE,veil*.83,t);
    view.field('deepFissures',CHOMP_CENTER,.45,5.6*(1-rest*.62),3.8,PURPLE,grow*veil*.95,t,1.13);
    view.glow('breath',mouth,.81+grow*2.21,LILAC,(.13+.26*compress)*veil*(1-weight*.63));
    if(grow>.03){
      const fissure=[];
      const span=grow*(1-rest*.8);
      let from=point(CHOMP_CENTER-span*6.1,.169,.49);
      for(let j=1;j<=20;j++){
        const x=CHOMP_CENTER+span*mix(-6.1,6.1,j/20),z=.49+span*((rand(j)-.5)*.61+Math.sin(j*.87)*.28);
        const to=point(x,.170,z);
        fissure.push(from,to,from,from.clone().add(point(span*.44,0,(j%2?1:-1)*span*(.30+rand(j)*.48))));
        from=to;
      }
      view.lines('riftSpine',fissure,0xb966e6,veil*(.24+.38*grow));
    }
    if(grow>.035){
      const retreat=center.clone().lerp(home,rest),size=grow*(1-rest*.96);
      const scale=(s.scale/20)*size,lean=Math.sin(t*4.2)*hunt*(1-compress)*.12;
      const ghost=retreat.clone().add(point(-.82,-s.scale*.29*scale,-1.45));
      view.phantom('ancientBody',ghost,s.scale*size,rite.direction,14+2*weight,.25*size,lean,-7);
      const gap=(.36+grow*.86+hunt*.17+compress*.23)*(1-weight)+.05+.13*pulse;
      const head=view.head(retreat,scale,gap,lean,muscle,size,t);
      const throat=view.use('throat',()=>fieldMesh(new T.PlaneGeometry(2,2),THROAT,
        {color:0x7b1be7,blending:T.NormalBlending}));
      throat.position.copy(retreat);throat.quaternion.copy(this.world.camera.quaternion);
      throat.scale.set(4.61*scale,(gap+.68)*scale,1);throat.renderOrder=10;
      throat.material.uniforms.t.value=t;throat.material.uniforms.alpha.value=size*(1-rest);
      view.jaw('upperJaw',head,1,gap,size,t,muscle);
      view.jaw('lowerJaw',head,-1,gap,size,t,muscle);
      if(compress>.08&&!rite.resolved){
        const forks=[];
        for(let i=0;i<5;i++){
          const x=(-3.3+i*1.63)*scale;
          let from=retreat.clone().add(point(x,(gap-.19)*scale,.24));
          for(let j=1;j<=7;j++){
            const to=retreat.clone().add(point(x+(rand(i*27+j+Math.floor(t*16))-.5)*.34,
              (gap-.19)*scale*(1-2*j/7),.24));
            forks.push(from,to);from=to;
          }
        }
        view.lines('toothLightning',forks,0xeac6ff,compress*.23*(1-weight)).renderOrder=11;
      }
      for(let i=0;i<s.tendrils;i++){
        const mark=rite.targets[i%rite.targets.length],angle=i*TAU/s.tendrils;
        const pose=chompVisualPose(rite,mark,rite.start+t);
        const root=retreat.clone().add(point(Math.cos(angle)*3.45*scale,.19+Math.sin(angle)*.83*scale,-.04));
        const reach=chompEase((t-s.hunt-i*.029)/.53);
        const tip=root.clone().lerp(point(pose.x,pose.y+.49,pose.z),reach*(1-rest));
        const curve=new T.CubicBezierCurve3(root,root.clone().add(point(Math.cos(angle)*1.25,.67,Math.sin(angle)*1.29)),
          tip.clone().add(point(Math.sin(t*9+angle)*.84,.94*(1-compress),Math.cos(t*4+angle)*1.03)),tip);
        const stalk=view.tube('hunt'+i,curve,.11*scale*(1+reach*.27),i%2?0xaa62ec:0x6521b8,t,
          grow*veil*(.32+.46*reach)*(1-snap)*(1-compress*.78));
        stalk.renderOrder=11;
        if(!reduced)for(let j=1;j<=5;j++)this.grain(curve.getPoint(j/6),.074*reach*scale*(1-snap),LILAC,t*8+j+i,1.68,.88);
      }
    }
    if(!rite.resolved&&actual<s.verdict)this.targets(view,rite,Math.min(actual,s.hold),reduced);
    for(let i=0;i<(reduced?38:133);i++){
      const k=(rand(i+8)+t*(.46+hunt*.44+rand(i)*.35))%1,a=i*2.39996+k*6.2-t*2.3;
      const reach=(1-k)*(1-compress*.72)*(2+rand(i+91)*5.6);
      const p=center.clone().add(point(Math.cos(a)*reach,(k-1)*1.65+Math.sin(k*Math.PI)*1.71,Math.sin(a)*reach*.66));
      this.grain(p,.076*(.46+rand(i))*veil*(1-snap),i%5?PURPLE:LILAC,a,1.62,veil);
    }
    if(rite.resolved&&record)this.verdict(view,record,center,age,reduced);
    if(age>s.returnAt+.55){
      const puff=chompEase((age-s.returnAt-.55)/.13)*(1-chompEase((age-s.returnAt-.69)/.31));
      view.glow('burp',home.clone().add(point(rite.direction*.44,.15,0)),.71+puff*.38,PURPLE,puff*.65);
    }
  }
  verdict(view,record,center,age,reduced){
    const s=CHOMP_STARS[4],time=age-s.verdict,p=chompEase(time/.55),fade=1-chompEase(time/.72);
    view.slash('biteFlash',center,.94+p*5.4,Math.PI*.5,LILAC,fade*.88,time);
    view.glow('biteSeam',center,2.7+2*p,LILAC,fade*.58);
    const seam=[],seamFade=1-chompEase(time/.23);
    if(seamFade>0){
      const lip=at=>point(at,Math.sin(at*13)*.035,1.06).applyQuaternion(this.world.camera.quaternion).add(center);
      for(let i=0;i<30;i++)seam.push(lip(-4+i*.27),lip(-4+(i+1)*.27));
      view.lines('closedSeam',seam,0xf2cdfc,seamFade*.96).renderOrder=16;
    }
    view.field('crackedFloor',CHOMP_CENTER,0,1.24+p*6.1,1+p*4.8,PURPLE,fade*.91,time,1.47);
    for(let i=0;i<3;i++){
      const shock=view.use('shock'+i,()=>new T.Mesh(new T.SphereGeometry(1,36,16,0,TAU,0,Math.PI*.50),
        luminous(i%2?0xefa66e:LILAC,.16)));
      const spread=chompEase((time-i*.055)/.42);
      shock.position.set(CHOMP_CENTER,.16,0);shock.scale.set(.45+spread*(7.6+i*.35),.21+spread*(1.62+i*.14),.35+spread*5.2);
      shock.material.opacity=.18*fade*spread;
    }
    for(const [i,picture] of record.pictures.entries()){
      if(p>=.995)break;
      const ghost=view.use('shattered'+i,()=>jawSilhouette(picture));
      const sucked=chompEase(time/.30);
      const inner=center.clone().add(point(0,-.07,-.68));
      const origin=point(picture.x,picture.y,picture.z).lerp(inner,sucked*.97);
      ghost.position.copy(origin);ghost.quaternion.copy(this.world.camera.quaternion);ghost.rotateZ(picture.roll*(1-p));
      ghost.scale.copy(picture.spriteScale).multiplyScalar(picture.scale*(1-p*.47));
      ghost.userData.split.value=p;
      ghost.material.opacity=(1-p)**1.36;
      for(let j=0;j<(reduced?4:11);j++){
        const a=j*2.39996+i,r=p*(.10+rand(j+i)*.80);
        this.grain(origin.clone().add(point(Math.cos(a)*r,Math.sin(a)*r,Math.sin(a)*r*.29)),
          (.05+rand(j+8)*.069)*(1-p),j%5?LILAC:0xffd6ff,a+time*11,1.4,fade);
      }
    }
  }
  impacts(b){
    for(const [key,e] of this.effects){
      const t=b.time-e.at;
      if(t>.66){this.effects.delete(key);continue;}
      if(t<0||e.type==='chompChain'||e.type==='chompTongueContact')continue;
      const view=this.stage(key),p=clamp(t/.48);
      if(e.type==='chompAcidLand')continue;
      view.slash('impact',point(e.x,.66,laneZ(e.lane)),.57+p*1.06,e.star===1?.17:-.51,LILAC,(1-p)*.89,t);
    }
  }
  update(b,visualTime,reduced){
    this.restore();this.live=new Set();this.liveShots=new Set();this.screen=null;this.dust.count=0;
    for(const u of b.units){
      const cast=u.skill;
      if(u.hp<=0||cast?.kind!==CHOMPER||cast.star===1||cast.star===5)continue;
      const view=this.stage('cast'+u.id),age=b.time-cast.start;
      if(cast.star===2)this.tongue(view,b,cast,age);
      else if(cast.star===3)this.acid(view,cast,age,reduced);
      else this.chain(view,cast,age,reduced);
    }
    for(const field of b.plantFields)if(field.type==='chompAcid')this.pool(this.stage('pool'+field.id),field,b.time-field.start,reduced);
    for(const unit of b.units){
      const acid=unit.statuses?.find(status=>status.feedback==='chompAcidTick'&&status.until>b.time);
      const entry=acid&&this.world.actors.entries.get(unit.id);
      if(entry)this.corroding(this.stage('acid'+unit.id),entry,b.time-acid.started,reduced);
    }
    for(const rite of b.chompRites??[])if(!rite.cancelled)this.abyss(this.stage('rite'+rite.id),b,rite,visualTime,reduced);
    this.impacts(b);this.bursts.update(b.time,reduced);
    for(const [key,stage] of this.stages)if(!this.live.has(key)){stage.dispose();this.stages.delete(key);}
    for(const [key,record] of this.records)if(Math.max(b.time-record.at,visualTime-record.visualTime)>1.56){
      record.pictures.forEach(pic=>pic.geometry.dispose());this.records.delete(key);
    }
    for(const key of this.fireOrigins.keys())if(!this.liveShots.has(key))this.fireOrigins.delete(key);
    this.dust.instanceMatrix.needsUpdate=true;
    if(this.dust.instanceColor)this.dust.instanceColor.needsUpdate=true;
  }
  renderScreen(){
    if(!this.screen)return;
    this.lens??=new AbyssScreen();
    this.lens.draw(this.world.renderer,this.screen);
  }
  clear(){
    this.restore();
    for(const stage of this.stages.values())stage.dispose();
    for(const record of this.records.values())record.pictures.forEach(pic=>pic.geometry.dispose());
    this.stages.clear();this.records.clear();this.effects.clear();this.fireOrigins.clear();
    this.screen=null;this.dust.count=0;this.bursts.clear();
  }
  dispose(){
    this.clear();this.lens?.dispose();this.bursts.dispose();this.world.scene.remove(this.dust);
    this.dust.dispose();this.dust.material.dispose();this.dust.geometry.dispose();
  }
}
