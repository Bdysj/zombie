import * as T from './three.js';
import {luminous,TAU} from './stage-effects.js';
import {JACK_RETREAT,JACK_SKILLS,jackBlastAt,jackProgress as p} from './jack-skill.js';

// No 2D art is loaded any more: the box, lid and clown head are built from 3D primitives.
// `face` is a small procedural glow texture (soft orange spirit halo, no character art) kept
// for the jack-vfx finale "apparition".
let spiritGlow=null;
function spiritTexture(){
  if(spiritGlow)return spiritGlow;
  if(typeof document==='undefined'){spiritGlow=new T.DataTexture(new Uint8Array([255,190,120,0]),1,1);spiritGlow.needsUpdate=true;return spiritGlow;}
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  const g=ctx.createRadialGradient(64,64,4,64,64,62);
  g.addColorStop(0,'rgba(255,236,200,.95)');g.addColorStop(.35,'rgba(255,150,80,.55)');g.addColorStop(1,'rgba(255,90,40,0)');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  spiritGlow=new T.CanvasTexture(canvas);spiritGlow.colorSpace=T.SRGBColorSpace;
  return spiritGlow;
}
export function loadJackArt(){
  return {face:spiritTexture()};
}

function solid(geometry,color,parent,x=0,y=0,z=0){
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color,roughness:.55,metalness:.26}));
  mesh.position.set(x,y,z);parent.add(mesh);return mesh;
}

// Raised 3D harlequin diamonds on the front face of the box.
function boxFront(parent,y,z){
  const front=new T.Group();front.position.set(0,y,z);parent.add(front);
  const colors=[0xffc94a,0x5b2bb5,0x2aa6c9,0xe8423f];
  for(let row=0;row<2;row++)for(let col=0;col<3;col++){
    const d=solid(new T.BoxGeometry(.2,.2,.03),colors[(row*3+col)%colors.length],front,(col-1)*.33,(row-.5)*.33,.012);
    d.rotation.z=Math.PI/4;
  }
  solid(new T.TorusGeometry(.09,.022,8,20),0xffe08a,front,0,0,.03);
  return front;
}

// 3D clown head (faces +Z) replacing the old clownhead decal; jaw/eyes sit on its front.
function clownHead(parent){
  const head=new T.Group();parent.add(head);
  const skin=solid(new T.SphereGeometry(.3,22,16),0xf6efe2,head,.02,0,-.2);skin.scale.set(1.05,1.12,.95);
  solid(new T.SphereGeometry(.07,12,10),0xe8262f,head,.05,-.04,.11);
  for(const [x,y,c] of [[-.3,.12,0x2f7df2],[.34,.12,0x29c26a],[.02,.33,0xf2453a],[-.2,.3,0xffb72a],[.24,.3,0x8d4cf2]])
    solid(new T.SphereGeometry(.13,12,10),c,head,x,y,-.24);
  const hat=solid(new T.ConeGeometry(.13,.3,14),0x4a2a8c,head,.02,.48,-.2);hat.rotation.z=-.2;
  solid(new T.SphereGeometry(.045,10,8),0xffe08a,head,-.01,.64,-.2);
  for(const x of [-.069,.207]){
    const ring=solid(new T.TorusGeometry(.06,.014,8,16),0x1b1630,head,x-.04,.07,.09);ring.rotation.y=.2;
  }
  return head;
}

export function makeJackBox(art,{head=true}={}){
  const root=new T.Group();
  solid(new T.BoxGeometry(1.12,.82,.88),0x78192e,root,0,.42,0);
  boxFront(root,.405,.445);
  for(const z of [-.448,.448])for(const x of [-.55,.55])
    solid(new T.BoxGeometry(.054,.88,.058),0xffba64,root,x,.43,z);
  for(const y of [.06,.79]){
    solid(new T.BoxGeometry(1.16,.07,.91),0x380e2a,root,0,y,0);
    for(const z of [-.456,.456])solid(new T.BoxGeometry(1.16,.025,.016),0xf7a55b,root,0,y+.04,z);
  }
  const lid=new T.Group();lid.position.set(0,.84,-.45);root.add(lid);
  solid(new T.BoxGeometry(1.21,.13,.95),0x293d56,lid,0,0,.46);
  const cover=solid(new T.BoxGeometry(1.1,.02,.82),0xf2b155,lid,0,.074,.45);cover.visible=false;
  solid(new T.BoxGeometry(1.15,.044,.041),0xffa45a,lid,0,-.007,.94);
  const crank=new T.Group();crank.position.set(.59,.43,0);root.add(crank);
  solid(new T.BoxGeometry(.19,.041,.041),0xf7af59,crank,.06);
  solid(new T.BoxGeometry(.049,.25,.057),0xd87732,crank,.17,.095);
  solid(new T.SphereGeometry(.071,10,8),0xffc37b,crank,.16,.20);
  const seams=new T.LineSegments(new T.BufferGeometry().setFromPoints([
    [-.42,.63],[-.19,.56],[-.19,.56],[-.20,.31],[-.20,.31],[-.04,.19],
    [-.19,.56],[.01,.78],[.36,.72],[.27,.48],[.27,.48],[.44,.38],[.27,.48],[.13,.35],[.13,.35],[.16,.19]
  ].map(([x,y])=>new T.Vector3(x,y,.461))),new T.LineBasicMaterial({
    color:0xffab4b,transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending
  }));
  seams.visible=false;root.add(seams);
  if(!head)return {root,lid,cover,crank,seams};
  const curve=new T.CatmullRomCurve3(Array.from({length:115},(_,i)=>{
    const t=i/114,a=t*TAU*7;
    return new T.Vector3(.228*Math.cos(a),t,.228*Math.sin(a));
  }));
  const flex={value:new T.Vector2()};
  const spring=new T.Mesh(new T.TubeGeometry(curve,112,.038,6,false),new T.MeshStandardMaterial({
    color:0xa63037,emissive:0xff542c,emissiveIntensity:.38,roughness:.33,metalness:.48
  }));
  spring.position.y=.82;spring.frustumCulled=false;root.add(spring);
  spring.material.onBeforeCompile=shader=>{
    shader.uniforms.bend=flex;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform vec2 bend;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.xz+=bend*pow(clamp(position.y,0.,1.),1.6);');
  };
  const face=new T.Group();root.add(face);
  clownHead(face);
  const jaw=new T.Mesh(new T.CircleGeometry(1,18),luminous(0x4e051d,.98,T.NormalBlending));
  jaw.position.set(.06,-.17,.115);jaw.scale.set(.15,.065,1);jaw.renderOrder=5;face.add(jaw);
  const eyes=[[-.069,.055],[.207,.09]].map(([x,y])=>{
    const eye=new T.Mesh(new T.CircleGeometry(.047,15),luminous(0xff4529,.94));
    eye.position.set(x-.04,y+.015,.125);eye.renderOrder=6;face.add(eye);
    return eye;
  });
  return {root,lid,cover,crank,seams,spring,flex,face,jaw,eyes};
}

export function poseJackBox(box,{open=0,length=0,bendX=0,bendZ=0,turn=0,tilt=0,eye=0,crank=0,mouth=0,seam=0}){
  box.lid.rotation.x=-open*(Math.PI*.86);
  box.cover.visible=open>.12;
  box.crank.rotation.x=crank;
  box.seams.visible=seam>.03;box.seams.material.opacity=seam;
  if(!box.spring)return;
  box.spring.visible=box.face.visible=length>.03;
  box.spring.scale.y=Math.max(.04,length);
  box.flex.value.set(bendX,bendZ);
  box.face.position.set(bendX,.99+length,bendZ);
  box.face.rotation.set(-.27-.22*mouth,Math.sin(turn)*.66,tilt);
  box.face.scale.x=.67+.33*Math.abs(Math.cos(turn));
  box.jaw.scale.y=.048+mouth*.126;box.jaw.visible=mouth>.12;
  for(const glow of box.eyes){glow.visible=eye>.02;glow.material.opacity=eye;}
}

export function jackPose(unit,time){
  if(unit.jackRetreat){
    const age=time-unit.jackRetreat.start;
    const turn=p(age,0,JACK_RETREAT.turn);
    if(turn<1)return {action:'idle',frame:.17,yaw:turn*Math.PI,fullTurn:true};
    return {action:'walk',frame:((age-JACK_RETREAT.turn)*2.7)%1,fullTurn:true};
  }
  const cast=unit.jackCast;
  if(!cast)return null;
  const age=Math.max(0,time-cast.start),spec=JACK_SKILLS[cast.star];
  if(cast.star===5){
    const bomb=jackBlastAt(spec),wind=1-p(age,.81,spec.throwAt),throwing=Math.sin(Math.PI*p(age,.87,1.17));
    const bow=p(age,spec.bowAt,spec.bowAt+.35)*(1-p(age,spec.duration-.21,spec.duration));
    return {action:age<1.21?'attack':'idle',frame:age<1.21?.13+.36*p(age,0,1):.16+.32*bow,
      shift:.24*throwing,roll:Math.sin(age*(18+age*21))*.12*wind-.30*throwing+.28*bow,
      lift:.19*throwing,opacity:1-.72*p(age,bomb,bomb+.15)*(1-p(age,bomb+.27,spec.bowAt))};
  }
  const shake=Math.sin(age*(16+age*7))*(cast.star===1?.18:.09);
  const spin=cast.star===3?TAU*p(age,.18,1.15):cast.star===4?TAU*2*p(age,spec.absorb,spec.reflect):0;
  const raise=cast.star===2?Math.sin(Math.PI*p(age,0,spec.extend+.18)):0;
  return {action:'attack',frame:.06+.87*p(age,0,cast.star===1?spec.duration:spec.duration*.69),
    roll:shake+raise*.35,lift:.23*raise,yaw:spin};
}

export function prepareJackBody(material){
  const compile=material.onBeforeCompile,mask={value:0};
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    shader.uniforms.jackProp=mask;
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nuniform float jackProp;')
      .replace('float luminance = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));',`
        float luminance = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        if (jackProp > .5 && bodyX > -.182 && bodyX < .034 && bodyHeight > .367 && bodyHeight < .68) {
          // The original atlas paints the held prop into the body. Show the separate hinged prop during casts.
          float hue = max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))-min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b));
          vec3 suit = vec3(.91,.90,.82) * (.27+.56*sqrt(max(0.,luminance)));
          diffuseColor.rgb = mix(diffuseColor.rgb,suit,smoothstep(.12,.24,hue));
        }`);
  };
  return mask;
}
