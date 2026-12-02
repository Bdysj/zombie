import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {AMBER_NUT,FORTRESS_PLANTS,FORTRESS_STARS,BOARD_X,BOARD_ROW,amberPlateSpeed,fortressEase,fortressShieldPath,fortressTargetPose} from './nut-fortress-skill.js';
import {StageBursts,TAU,captureStageFragments,fieldMesh,luminous,releaseStage,updateStageFragments} from './stage-effects.js';
import {makeGlow} from './visuals.js';

const GOLD=0xe9a454,IVORY=0xffe6b3,JADE=0xb7eb75,LAVA=0xe67737,ROCK=0x786052,OBSIDIAN=0x40333f;
const V=(x,y,z)=>new T.Vector3(x,y,z);
const clamp=t=>Math.max(0,Math.min(1,t));
const mix=T.MathUtils.lerp;
const rand=i=>.5+.5*Math.sin(i*83.519+10.4);

const TERRAIN=`uniform float crest;
void main(){
  vec2 v=q*2.-1.;float a=atan(v.y,v.x),r=length(v);
  float split=.058*sin(a*7.+t*.75)+.037*sin(a*19.-t*1.49);
  float falloff=1.-smoothstep(.44,.99,r+split);
  float ring=exp(-abs(r+split-crest)*27.);
  float grain=pow(.5+.5*sin(r*37.-a*5.+sin(a*13.+r*18.)*1.8-t*4.),6.);
  float cracks=exp(-abs(sin(a*12.+sin(r*24.)*.74))*13.);
  gl_FragColor=vec4(mix(tint,vec3(.91,.64,.29),.48*ring+.25*cracks),
    alpha*falloff*(.10+ring*.54+grain*.29+cracks*.39));}`;
const HULL=`varying vec3 materialPos,viewNormal;uniform float glow;
void main(){
  vec3 p=materialPos;
  float bark=sin(p.x*25.+p.z*24.+sin(p.y*5.+p.x*7.)*2.);
  float strata=sin(p.y*30.+sin(p.x*10.2+p.z*6.7)*2.7);
  float crack=exp(-abs(sin(p.x*7.+p.z*10.+p.y*13.)+strata*.42)*18.);
  float light=.40+.53*abs(normalize(viewNormal).z)+.10*sin(p.y*9.);
  vec3 solid=tint*(.65+.31*strata+.15*bark)*light;
  vec3 molten=mix(tint+vec3(.22,.12,.06),vec3(.97,.66,.28),.58);
  gl_FragColor=vec4(solid+molten*crack*(.27+glow*.89)+vec3(.12,.075,.034)*glow,alpha);
}`;
const MEMBRANE=`varying vec3 viewNormal;
void main(){
  float rim=pow(1.-abs(normalize(viewNormal).z),1.91);
  float drift=pow(.5+.5*sin(q.y*52.+sin(q.x*31.+t*.8)*1.6-t*5.),8.);
  gl_FragColor=vec4(mix(tint,vec3(.94,.84,.60),.42*rim),
    alpha*(.025+.54*rim+drift*(.19+.25*rim)));}`;
const WOOD_VERTEX=`varying vec2 q;varying vec3 materialPos,viewNormal; void main(){
  q=uv;materialPos=position;viewNormal=normalMatrix*normal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;

function rockGeometry(seed){
  const mesh=new T.IcosahedronGeometry(1,1),a=mesh.getAttribute('position');
  for(let i=0;i<a.count;i++){
    const x=a.getX(i),y=a.getY(i),z=a.getZ(i);
    const band=Math.round(y*5.0)*.2;
    const grit=.8+.23*rand(x*41+y*19+z*27+seed),taper=1-.27*Math.max(0,y);
    a.setXYZ(i,x*grit*taper+band*.14*Math.sin(seed),y*.72+band*.32,z*grit*taper);
  }
  mesh.computeVertexNormals();return mesh;
}

function plateGeometry(){
  const shape=new T.Shape();
  shape.moveTo(0,1.06);
  shape.bezierCurveTo(.80,1.00,1.03,.63,.88,-.15);
  shape.bezierCurveTo(.81,-.57,.42,-.98,0,-1.09);
  shape.bezierCurveTo(-.42,-.98,-.81,-.57,-.88,-.15);
  shape.bezierCurveTo(-1.03,.63,-.80,1.00,0,1.06);
  return new T.ExtrudeGeometry(shape,{depth:.21,bevelEnabled:true,bevelThickness:.12,bevelSize:.115,bevelSegments:3,curveSegments:16});
}

function mineral(geometry,color){
  const mesh=fieldMesh(geometry,HULL,{color,blending:T.NormalBlending,extra:{glow:{value:0}}});
  mesh.material.vertexShader=WOOD_VERTEX;
  mesh.material.side=T.FrontSide;
  return mesh;
}
function syncMineral(node,alpha,glow){
  const u=node.material.uniforms;u.alpha.value=alpha;u.glow.value=glow;
}

class FortressStage{
  nodes=new Map();
  constructor(world){this.world=world;this.group=new T.Group();world.scene.add(this.group);}
  use(key,build){
    if(!this.nodes.has(key)){const node=build();this.nodes.set(key,node);this.group.add(node);}
    const node=this.nodes.get(key);node.visible=true;return node;
  }
  reset(){for(const node of this.nodes.values())node.visible=false;}
  ground(key,x,z,width,depth,crest,color,opacity,time){
    const tile=this.use(key,()=>fieldMesh(new T.PlaneGeometry(2,2),TERRAIN,{color,extra:{crest:{value:0}}}));
    tile.position.set(x,.169,z);tile.rotation.set(-Math.PI/2,0,0);tile.scale.set(width,depth,1);
    const u=tile.material.uniforms;u.alpha.value=opacity;u.t.value=time;u.crest.value=crest;tile.renderOrder=-4;
  }
  glow(key,at,scale,color,opacity){
    const node=this.use(key,()=>makeGlow(this.world.glow,color,1,1));
    node.position.copy(at);node.scale.setScalar(scale);node.material.opacity=opacity;
    return node;
  }
  shield(key,at,w,h,d,yaw,bend,alpha,glow){
    const node=this.use(key,()=>{
      const base=mineral(plateGeometry(),0xab642c);
      const core=new T.Mesh(new T.OctahedronGeometry(.31),luminous(0xe5bd65,.9,T.NormalBlending));
      core.position.set(0,.05,.36);core.scale.set(.95,1.4,.42);
      base.add(core);
      return base;
    });
    node.position.copy(at);node.scale.set(w,h,d);node.rotation.set(-.10,yaw,bend);
    syncMineral(node,alpha,glow);node.children[0].material.opacity=alpha*(.49+glow*.37);
    return node;
  }
  stone(key,at,w,h,d,color,alpha,glow,yaw=0,tilt=0,seed=0){
    const stone=this.use(key,()=>mineral(rockGeometry(seed),color));
    stone.position.copy(at);stone.scale.set(w,h,d);stone.rotation.set(.06*Math.sin(seed),yaw,tilt);
    syncMineral(stone,alpha,glow);return stone;
  }
  membrane(key,at,w,h,d,color,alpha,time){
    const node=this.use(key,()=>{
      const dome=fieldMesh(new T.SphereGeometry(1,42,23,0,TAU,0,Math.PI/2),MEMBRANE,{color});
      dome.material.vertexShader=WOOD_VERTEX;dome.material.side=T.FrontSide;
      return dome;
    });
    node.position.copy(at);node.scale.set(w,h,d);node.renderOrder=-3;
    node.material.uniforms.alpha.value=alpha;node.material.uniforms.t.value=time;
  }
  lines(key,positions,color,alpha){
    const line=this.use(key,()=>{
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.BufferAttribute(new Float32Array(1440*3),3).setUsage(T.DynamicDrawUsage));
      const mesh=new T.LineSegments(geo,new T.LineBasicMaterial({color,depthWrite:false,transparent:true,
        blending:T.AdditiveBlending,toneMapped:false}));
      mesh.frustumCulled=false;return mesh;
    });
    const point=line.geometry.attributes.position,n=Math.min(point.count,positions.length);
    for(let i=0;i<n;i++)point.setXYZ(i,positions[i].x,positions[i].y,positions[i].z);
    point.needsUpdate=true;line.geometry.setDrawRange(0,n);line.material.opacity=alpha;line.renderOrder=-2;
  }
  weapon(key,type,at,aim,size,glow,opacity,twist){
    const node=this.use(key,()=>{
      const handle=()=>mineral(new T.CylinderGeometry(.095,.14,1.93,7),0x5f392c);
      const ore=(shape,color=0xb47634)=>mineral(shape,color);
      const group=new T.Group();
      if(type===0||type===4||type===5){
        const grip=handle();grip.position.y=-.32;group.add(grip);
        const metal=ore(type===4?new T.ConeGeometry(.34,1.06,5):rockGeometry(type+4));
        metal.position.y=.69;metal.scale.set(type===0?.70:.41,type===0?.28:.48,type===0?.38:.45);
        if(type===4)metal.scale.y=1;
        group.add(metal);
      }else if(type===1){
        const blade=ore(new T.TorusGeometry(.64,.19,5,15,Math.PI*1.52),0xc38142);
        blade.rotation.z=.54;group.add(blade);
        const core=ore(new T.OctahedronGeometry(.32),0xca9a4b);group.add(core);
      }else if(type===2){
        const disc=ore(new T.CylinderGeometry(.77,.77,.18,9));
        disc.rotation.x=Math.PI*.50;group.add(disc);
        group.add(ore(new T.OctahedronGeometry(.36),0xb5a732));
      }else{
        const meteor=ore(rockGeometry(19),0xad632d);
        meteor.scale.set(.66,.83,.54);group.add(meteor);
      }
      return group;
    });
    node.position.copy(at);node.scale.setScalar(size);
    node.quaternion.setFromUnitVectors(V(0,1,0),aim.clone().sub(at).normalize());
    node.rotateY(twist);
    for(const part of node.children)syncMineral(part,opacity,glow);
    return node;
  }
  dispose(){releaseStage(this.group);}
}

class FortressGrade{
  size=new T.Vector2();
  scene=new T.Scene();camera=new T.Camera();
  constructor(){
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{src:{value:null},dark:{value:0},lock:{value:0},impact:{value:0},stone:{value:0}},
      depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:'varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`varying vec2 q;uniform sampler2D src;uniform float dark,lock,impact,stone;
        void main(){
          vec2 d=q-.5;float r=length(d);
          float pinch=exp(-r*r*5.)*(.072*lock-.086*impact);
          vec2 uv=clamp(q+d*pinch,0.,1.);
          vec3 world=texture2D(src,uv).rgb;
          vec3 tint=mix(vec3(.94,.79,.57),vec3(.79,.63,.51),stone);
          vec3 shade=world*tint*(1.-.35*smoothstep(.18,.67,r))+vec3(.037,.018,.019);
          gl_FragColor=vec4(mix(world,shade,dark)+vec3(.20,.10,.027)*impact*exp(-r*r*5.),1.);
        }`
    }));
    this.quad.frustumCulled=false;this.scene.add(this.quad);
  }
  draw(renderer,settings){
    renderer.getDrawingBufferSize(this.size);
    const {x,y}=this.size;
    if(!this.texture||this.texture.image.width!==x||this.texture.image.height!==y){
      this.texture?.dispose();this.texture=new T.FramebufferTexture(x,y);
      this.texture.minFilter=this.texture.magFilter=T.LinearFilter;
    }
    const u=this.quad.material.uniforms;u.src.value=this.texture;
    for(const key of ['dark','lock','impact','stone'])u[key].value=settings[key];
    renderer.copyFramebufferToTexture(this.texture);
    const clear=renderer.autoClear;
    try{renderer.autoClear=false;renderer.render(this.scene,this.camera);}
    finally{renderer.autoClear=clear;}
  }
  dispose(){this.texture?.dispose();this.quad.geometry.dispose();this.quad.material.dispose();}
}

export class FortressVFX{
  stages=new Map();
  impacts=new Map();
  shards=[];
  targetLayers=new Map();
  dummy=new T.Object3D();
  color=new T.Color();
  constructor(world){
    this.world=world;this.bursts=new StageBursts(world);
    this.dust=new T.InstancedMesh(new T.OctahedronGeometry(1,0),luminous(0xffffff,.81),1750);
    this.dust.instanceMatrix.setUsage(T.DynamicDrawUsage);this.dust.frustumCulled=false;this.dust.count=0;
    world.scene.add(this.dust);
  }
  get glowing(){return this.stages.size||this.shards.length||this.bursts.live.length;}
  stage(key){
    if(!this.stages.has(key))this.stages.set(key,new FortressStage(this.world));
    this.live.add(key);
    const view=this.stages.get(key);view.reset();return view;
  }
  dustAt(at,size,color,spin,ratio=1,light=1){
    const i=this.dust.count;
    if(i>=this.dust.instanceMatrix.count||size<=.003)return;
    const d=this.dummy;d.position.copy(at);d.scale.set(size*ratio,size,size);d.rotation.set(spin*.71,spin,spin*.51);
    d.updateMatrix();this.dust.setMatrixAt(i,d.matrix);this.dust.setColorAt(i,this.color.setHex(color).multiplyScalar(light));this.dust.count++;
  }
  capture(event,reduced){
    if(event.type!=='fortressVerdict')return;
    const amber=event.kind===AMBER_NUT;
    captureStageFragments(this.world,event,this.shards,this.bursts,
      {base:amber?0xae602b:0x685150,light:amber?IVORY:LAVA,color:amber?GOLD:LAVA,accent:amber?JADE:ROCK,
        crystal:true,reduced,poseFromMark:true,burstScale:.65});
  }
  event(e,reduced){
    if(!['fortressImpact','fortressBlock','fortressPillar','fortressShieldLand','fortressWeapon','fortressPeak','fortressRenew'].includes(e.type))return;
    this.impacts.set(`${e.type}-${e.id}-${e.at}-${e.index??0}`,e);
    if(e.type==='fortressBlock'||e.type==='fortressRenew')return;
    this.bursts.spawn(e,{color:e.kind===AMBER_NUT?GOLD:LAVA,count:reduced?7:e.type==='fortressPeak'?38:20,
      radius:Math.min(4,e.size??1),life:.68,rings:false,dirt:true,blades:e.kind===AMBER_NUT});
  }
  spark(lines,a,b,seed,t,width){
    let last=a;
    for(let i=1;i<=7;i++){
      const f=i/7,spread=Math.sin(f*Math.PI)*width;
      const next=a.clone().lerp(b,f).add(V((rand(seed+i*3+Math.floor(t*12))-.5)*spread,
        (rand(seed+i*7)-.5)*spread,(rand(seed+i*19)-.5)*spread));
      lines.push(last,next);last=next;
    }
  }
  debris(origin,time,fade,count,reach,height,amber){
    for(let i=0;i<count;i++){
      const k=(rand(i+12)+time*(.19+rand(i)*.64))%1,a=i*2.39996+time*.81,r=k*(.28+rand(i+7)*reach);
      this.dustAt(origin.clone().add(V(Math.cos(a)*r,Math.sin(k*Math.PI)*height*(.22+rand(i+32)),Math.sin(a)*r*.72)),
        (.034+rand(i+3)*.096)*fade,amber?(i%5?GOLD:JADE):i%5?ROCK:LAVA,a+k*4,1.2+rand(i)*1.8,.78+rand(i)*.14);
    }
  }
  ripple(view,key,at,step,range,color,fade,time){
    const r=.26+step*range;
    view.ground(key,at.x,at.z,r,r*.75,.76,color,fade,time);
  }
  impactsAt(b,reduced){
    for(const [key,e] of this.impacts){
      const age=b.time-e.at;
      if(age>.95){this.impacts.delete(key);continue;}
      if(age<0)continue;
      const p=fortressEase(age/.87),fade=1-p,amber=e.kind===AMBER_NUT;
      const view=this.stage(key),at=V(e.x,.12,laneZ(e.lane));
      const size=e.size??(e.type==='fortressBlock'?.76:1.1);
      this.ripple(view,'ripple',at,p,size,amber?GOLD:LAVA,fade*.85,age);
      if(e.type==='fortressBlock'){
        view.membrane('elasticHit',at.clone().add(V(0,.21,0)),.43+p*.82,.57+p*.72,.39+p*.64,GOLD,fade*.81,age*2);
        const owner=b.units.find(u=>u.id===e.owner);
        if(owner&&owner.id!==e.id){
          const start=at.clone().setY(.66),end=V(owner.x,.79,laneZ(owner.lane));
          const flow=clamp(age/.43),ribbon=[];
          for(let i=0;i<6;i++){
            const f=clamp(flow-i*.057),from=start.clone().lerp(end,f),to=start.clone().lerp(end,clamp(f+.057));
            from.y+=Math.sin(Math.PI*f)*.40;to.y+=Math.sin(Math.PI*clamp(f+.057))*.40;
            ribbon.push(from,to);this.dustAt(from,.051*fade,JADE,age*7+i,1.5);
          }
          view.lines('reflectedCurrent',ribbon,JADE,fade*(1-flow)*.81);
        }
      }else if(e.type==='fortressRenew'){
        view.membrane('lifeWave',at,.73+p*.67,.31+p*.62,.57+p*.45,JADE,fade*.56,age);
      }else{
        const count=reduced?9:e.type==='fortressPeak'?44:22;
        this.debris(at,age,fade,count,size*.84,.67+size*.29,amber);
      }
    }
  }
  lowStars(b,cast,reduced){
    const view=this.stage('cast'+cast.source),age=b.time-cast.start;
    const amber=cast.kind===AMBER_NUT,s=FORTRESS_STARS[cast.kind][cast.star-1],at=V(cast.x,.28,laneZ(cast.lane));
    if(cast.star===1){
      const wind=fortressEase(age/s.hit)*(1-fortressEase((age-s.hit)/.27));
      view.glow('charging',at.clone().add(V(0,amber?.30:.63,0)),1.15+wind*.9,amber?GOLD:LAVA,wind*.32);
      this.debris(at,age,wind,reduced?9:23,1,.66,amber);
      return;
    }
    if(amber&&cast.star===2){
      for(let i=0;i<s.count;i++){
        const path=fortressShieldPath(cast,i,s),release=s.launch+i*s.spacing;
        const spin=path.angle-TAU*s.turns*fortressEase(age/s.launch);
        const open=fortressEase(age/.27),ready=fortressEase((release-age)/.18);
        const orbit=at.clone().add(V(Math.cos(spin)*.83*open*ready,.61+.28*Math.sin(spin)*open,Math.sin(spin)*.75*open*ready));
        const t=fortressEase((age-release)/.31)*(1-fortressEase((age-release-.32)/(s.travel-.32)));
        const flight=at.clone().lerp(V(path.x,.83,laneZ(path.lane)),t);
        if(age>=release)flight.y+=Math.sin(t*Math.PI)*.67;
        const position=age<release?orbit:flight;
        view.shield('flyingShield'+i,position,.40*open,.50*open,.54,spin,spin*.29,.77,.45+t*.38);
        this.debris(position,age+i*.7,.63,reduced?2:8,.63,.33,true);
      }
      return;
    }
    if(!amber&&cast.star===2){
      for(let i=0;i<s.count;i++){
        const t=age-(s.first+i*s.spacing-.075);
        const lift=fortressEase(t/.19)*(1-fortressEase((t-.57)/.43));
        if(lift<=0)continue;
        const x=clampBoardVisual(cast.x+cast.direction*RULES.cell*(i+1));
        view.stone('ridge'+i,V(x,.16+(i*.14+.74)*lift,at.z),.47+i*.025,(.86+i*.17)*lift,.48,ROCK,.96,.55,
          i*.59,(i-2)*.079,i);
      }
      return;
    }
    if(!amber&&cast.star===3){
      const height=fortressEase((age-.12)/.86)*(1-fortressEase((age-s.hit)/.67));
      for(const row of [-1,1]){
        const z=at.z+row*RULES.laneGap;
        for(let i=0;i<3;i++)view.stone('sideWall'+row+'-'+i,V(at.x+(i-1)*.55,.23+height*.96,z),
          .43,.28+height*(1.1+i*.12),.41,OBSIDIAN,height*.94,.59,i*.66,row*.089,i+7);
      }
      view.ground('foundationMarks',at.x,at.z,3.72,1.75,.68,LAVA,height*.62,age);
    }
  }
  protection(b,field,reduced){
    const view=this.stage('field'+field.id),age=b.time-field.start,fade=fortressEase(age/.26)*(1-fortressEase((b.time-field.end+.42)/.42));
    const links=[],start=V(field.x,.66,laneZ(field.lane));
    if(field.type==='amberLink'){
      for(const id of field.ids){
        const u=b.units.find(t=>t.id===id&&t.hp>0);
        if(!u?.statuses?.some(s=>s.kind==='barrier'&&s.source===field.id))continue;
        const at=V(u.x,.22,laneZ(u.lane));
        view.membrane('allyShell'+id,at,.67,.88,.62,GOLD,fade*.56,age);
        view.shield('allyPlate'+id,at.clone().add(V(-.62,.43,-.14)),.27,.43,.43,-.42,.15,fade*.27,.51);
        this.spark(links,start,at.clone().add(V(0,.53,0)),id*22,age,.32);
      }
      view.lines('protectionLinks',links,JADE,fade*.76);
      if(!reduced)this.debris(start,age,fade,18,1.55,.66,true);
    }else{
      view.ground('wallTrace',field.x,start.z,4.4,1.65,.67,LAVA,fade*.37,age);
      for(const side of [-1,1]){
        const z=start.z+side*RULES.laneGap;
        for(let i=0;i<3;i++)view.stone('guard'+side+'-'+i,V(field.x+(i-1)*.46,.43,z),.37,.49,.36,OBSIDIAN,fade*.48,.30,i*.48,side*.11,i+2);
      }
    }
  }
  fourStars(b,cast,reduced){
    const view=this.stage('cast'+cast.source),age=b.time-cast.start,amber=cast.kind===AMBER_NUT;
    const s=FORTRESS_STARS[cast.kind][3],at=V(cast.x,.18,laneZ(cast.lane));
    const build=fortressEase(age/s.rise),fade=1-fortressEase((age-s.close)/(s.duration-s.close));
    const z=at.z,x=mix(cast.x,BOARD_X,.76);
    this.ripple(view,'domain',V(x,.18,z),build,5.42,amber?GOLD:LAVA,fade*.66,age);
    const links=[],positions=[];
    for(let i=0;i<s.count;i++){
      if(amber){
        const a=i*TAU/s.count-age*2.76*(i%3===1?-1:1),launch=s.volley+i*s.spacing;
        const aimed=V(cellX((i*3+1)%RULES.cols),.69,laneZ(clampLane(cast.lane+[0,-1,1][i%3])));
        const radius=(1.25+(i%3)*.56)*build;
        const pos=at.clone().add(V(Math.cos(a)*radius,.37+build*(i%3)*.62,Math.sin(a)*radius*.73));
        const throwOut=fortressEase((age-launch+.15)/.15)*(1-fortressEase((age-launch)/.35));
        pos.lerp(aimed,throwOut);
        const blast=fortressEase((age-s.hit)/.23);
        pos.x+=Math.cos(a)*blast*1.86;pos.z+=Math.sin(a)*blast*1.11;
        view.shield('fortressPlate'+i,pos,.38*build,.65*build,.75,a+Math.PI*.5,.21*Math.sin(a*2),fade*.91,.43+throwOut*.49);
        positions.push(pos);
      }else{
        const emerge=fortressEase((age-s.volley-i*s.spacing+.15)/.36);
        const a=i*TAU/s.count,fold=fortressEase((age-s.close)/.55);
        const lane=clampLane(cast.lane+[0,-1,1][i%3]);
        const mount=V(cellX((i*3+1)%RULES.cols),.23+emerge*(.89+rand(i)*1.39),laneZ(lane)+(rand(i+76)-.5)*.25);
        mount.lerp(V(x+(i%3-1)*2.5,2.32+rand(i+3)*.73,z+Math.sin(a)*.34),fold);
        const strain=fortressEase((age-s.throwAt)/.48);
        const scale=emerge*(1-fortressEase((age-s.close-.17)/.48));
        if(scale>.012)view.stone('twelvePillar'+i,mount,.40+rand(i+4)*.29,scale*(1.02+rand(i)*1.29),.35+rand(i+48)*.22,
          i%3?ROCK:OBSIDIAN,.93,.46+strain*.52,a+strain*.97,strain*Math.sin(a)*.34,i);
        if(strain>.02&&fold<.96){
          const thrown=mount.clone().add(V(Math.cos(a)*strain*.81,.91+Math.sin(a+age*8)*.39,Math.sin(a)*strain*.96));
          view.stone('pillarSatellite'+i,thrown,.22+rand(i)*.19,.27+rand(i)*.20,.26,ROCK,.78*(1-fold),.81,age*4,a,i+66);
        }
        positions.push(mount);
      }
    }
    for(let i=0;i<positions.length;i++)this.spark(links,positions[i],positions[(i+1)%positions.length],i*17,age,.29);
    view.lines('formationLinks',links,amber?JADE:LAVA,build*fade*.67);
    if(amber){
      view.membrane('fortressDome',at,2.50,2.08,2.15,JADE,build*fade*.58,age);
      for(const [i,impact] of s.forms.entries()){
        const frame=(age-impact+.26)/.52;
        if(frame<0||frame>1)continue;
        const origin=V(x+Math.cos(frame*Math.PI)*4.2,.65+Math.sin(frame*Math.PI)*1.08,z+(i-1)*RULES.laneGap);
        view.weapon('reformed'+i,i,origin,origin.clone().add(V(cast.direction,.26,0)),.98,1,Math.sin(Math.PI*frame),frame*5);
      }
    }else{
      for(const [i,impact] of s.peaks.entries()){
        const t=(age-s.close)/(impact-s.close);
        if(t<0||age>impact+.37)continue;
        const fall=clamp(t)**2.54;
        const origin=V(x+(i-1)*1.79,mix(4.20,.32,fall),z+(i-1)*RULES.laneGap*.87);
        view.stone('fallingPeak'+i,origin,1.11+i*.28,(1.31+i*.26)*(1-.43*fortressEase((age-impact)/.28)),
          .81+i*.19,ROCK,(1-fortressEase((age-impact)/.37))*.91,1.05,i*.92+age*.24,i*.18,i+100);
      }
    }
    this.debris(V(x,.20,z),age,build*(.29+.71*fade),reduced?48:120,5.25,amber?2.18:2.86,amber);
  }
  victims(view,b,rite,age){
    if(rite.resolved)return;
    const s=FORTRESS_STARS[rite.kind][4],amber=rite.kind===AMBER_NUT,solid=fortressEase((age-s.absorb)/(s.reverse-s.absorb));
    const t=Math.min(age,s.hold);
    for(const mark of rite.targets){
      const a=this.world.actors.entries.get(mark.id);
      if(!a||a.data?.finaleLock?.rite!==rite.id)continue;
      const q=fortressTargetPose(rite,mark,age);
      a.root.position.set(q.x,q.y,q.z);a.root.visible=a.sprite.visible=true;
      a.sprite.quaternion.copy(this.world.camera.quaternion);a.sprite.rotateZ(q.roll);
      if(a.mireCut){a.mireCut.value=0;a.mireWaterline.value=0;}
      this.targetLayers.set(a.sprite,a.sprite.renderOrder);a.sprite.renderOrder=Math.max(9,a.sprite.renderOrder);
      a.sprite.material.color.lerp(this.color.setHex(amber?0xffc568:0xca9a73),solid*.32);
      if(age>=s.absorb){a.bars.visible=false;a.level.visible=false;}
      view.ground('seal'+mark.id,q.x,q.z,.69,.60,.61,amber?GOLD:LAVA,fortressEase(age/.73)*.73,t);
      if(solid<=.01)continue;
      if(amber)view.membrane('crystalShell'+mark.id,V(q.x,q.y,q.z),.53,.99,.48,GOLD,solid*.73,t*.83);
      else for(let i=0;i<3;i++){
        const angle=i*TAU/3+.83;
        view.stone('stoneCage'+mark.id+'-'+i,V(q.x+Math.cos(angle)*.35,q.y+.23+i*.073,q.z+Math.sin(angle)*.33),
          .27,.29+solid*.22,.28,OBSIDIAN,solid*.76,.59,t*.14+angle,.06,i+mark.id);
      }
    }
  }
  restoreTargetLayers(){
    for(const [sprite,order] of this.targetLayers)sprite.renderOrder=order;
    this.targetLayers.clear();
  }
  rite(view,b,rite,reduced){
    const s=FORTRESS_STARS[rite.kind][4],age=b.time-rite.start,amber=rite.kind===AMBER_NUT;
    const t=age+1e-8>=s.hold&&age+1e-8<s.fall?s.hold:age;
    const emergence=fortressEase((t-s.rise)/(s.absorb-s.rise));
    const heat=fortressEase((t-s.absorb)/(s.reverse-s.absorb));
    const release=clamp((age-s.fall)/(s.verdict-s.fall));
    const fade=1-fortressEase((age-s.rest)/(s.duration-s.rest));
    this.screen={dark:fortressEase(age/s.rise)*fade*(amber?.51:.81),stone:amber?0:1,
      lock:reduced?0:heat*fade*(1-release),impact:reduced?0:Math.sin(Math.PI*release)*.74};
    const at=V(BOARD_X,.17,0),home=V(rite.x,.63,laneZ(rite.lane)),attune=fortressEase(age/s.rise)*fade;
    view.ground('buriedEnergy',at.x,0,7.31,5.64,.57,amber?JADE:LAVA,attune*.64,t);
    const rootFlash=.32+.23*Math.sin(t*16)**2*(1-heat);
    view.glow('lifeCore',home,1.28+heat*1.36,amber?IVORY:LAVA,attune*rootFlash);
    if(amber)this.amberRealm(view,b,rite,s,age,t,emergence,heat,release,fade,reduced);
    else this.stoneRealm(view,rite,s,age,t,emergence,heat,release,fade,reduced);
    if(age>=s.fall&&fade>.001){
      const blast=fortressEase(release),past=Math.max(0,age-s.verdict),waveFade=1-fortressEase(past/.73);
      for(let i=0;i<3;i++){
        const p=clamp((age-s.fall-i*.12)/(s.verdict-s.fall-i*.12));
        if(p<=0)continue;
        const r=.37+8.60*p**(.79+i*.13)+past*1.1;
        view.membrane('finalWave'+i,at,r,r*(amber?.26:.12),r*.77,amber?(i===2?JADE:GOLD):LAVA,waveFade*(.37-i*.055),age);
      }
      this.debris(at,age,fade*(.38+.62*blast),reduced?70:s.dust,1+blast*7.1,amber?3.7:4.50,amber);
    }else{
      this.debris(at,t,attune*.56,reduced?28:83,6.48,amber?3.29:4.32,amber);
    }
    this.victims(view,b,rite,age);
  }
  amberRealm(view,b,rite,s,age,t,emergence,heat,release,fade,reduced){
    const center=V(BOARD_X,1.88,0),home=V(rite.x,.82,laneZ(rite.lane));
    const rise=fortressEase((t-s.reverse)/(s.hold-s.reverse)),back=fortressEase((age-s.rest)/(s.duration-s.rest));
    const force=fortressEase((age-s.reverse)/.25),strike=fortressEase(release);
    const armor=emergence*(1-rise);
    const heart=view.use('amberHeart',()=>new T.Mesh(new T.IcosahedronGeometry(1,1),luminous(0xffcf78,1,T.NormalBlending)));
    const heartbeat=1+.16*Math.sin(t*16)**6;
    heart.position.copy(home).add(V(0,.31,.26));
    heart.scale.setScalar((.11+heat*.19)*(1-rise*.81)*heartbeat*fade);heart.rotation.y=t*2.72;
    heart.material.opacity=fortressEase(t/.76)*fade*.90;
    if(armor>0)view.membrane('lifeMembrane',V(BOARD_X,.22,0),7.16,3.81,5.25,JADE,armor*.58,t);
    const roots=[];
    for(let i=0;i<s.plates;i++){
      const tier=i%3,a=Math.floor(i/3)*TAU/(s.plates/3)+tier*.23;
      const angle=a+t*(tier===1?-.32:.28);
      const distance=(5.89-tier*.49)*emergence;
      const shell=center.clone().add(V(Math.cos(angle)*distance,.19+tier*.66,Math.sin(angle)*distance*.67));
      shell.y-=2.20*(1-emergence);
      const target=rite.targets[i%rite.targets.length];
      const spot=V(target.x,.22,laneZ(target.lane)),approach=V(
        BOARD_X+Math.cos(a)*((i%4)*.36+3.58),3.38+(i%4)*.51,Math.sin(a)*(3.04+tier*.56));
      if(rise<1&&emergence>.02){
        const pos=shell.clone().lerp(approach,rise*.69);
        const sc=(.39+.12*tier)*emergence;
        const shiver=Math.sin(t*20+i*2)*heat*.086;
        const glow=.42+heat*.51+Math.min(.22,(rite.absorbed??0)*.0001);
        const opacity=pos.z>0?.66:.87;
        view.shield('outerArmor'+i,pos,sc,sc*1.67,.85,angle+.42,shiver,fade*(1-rise)*opacity,glow);
        if(i%2===0){
          const inner=pos.clone().lerp(center,.29).add(V(0,.22,0));
          view.stone('middleArmor'+i,inner,sc*.58,sc*1.03,sc*.49,0xc68b3d,fade*(1-rise)*.73,glow,angle,t*.40,i+17);
        }
        if(heat>.01){
          const from=center.clone().add(V(Math.cos(a)*1.33,-1+rand(i)*.46,Math.sin(a)*.84));
          for(let trail=0;trail<(reduced?2:6);trail++){
            const q=(rand(i*19+trail)+t*(.86+i%4*.14))%1;
            const at=from.clone().lerp(pos,q).add(V(Math.sin(Math.PI*q)*.57,Math.sin(q*TAU+a)*.31,0));
            this.dustAt(at,Math.sin(q*Math.PI)*(.076+rand(i+trail)*.041)*heat*(1-rise),trail%3?IVORY:JADE,a*2+t*4,1.67,.85);
          }
        }
      }
      if(rise>.03){
        const drop=clamp(release*amberPlateSpeed(i))**2.24;
        const sweep=approach.clone().lerp(spot,drop);
        if(i%6===1||i%6===5)sweep.x+=Math.sin(drop*Math.PI)*1.6;
        else sweep.y+=Math.sin(drop*Math.PI)*1.22;
        const returning=sweep.clone().lerp(home,back);
        const size=(.45+(i%4)*.09)*rise*(1-back*.69);
        view.weapon('skyWeapon'+i,i%6,returning,spot,size,.75+heat*.38,fade*.94,Math.min(t,s.hold)*2+strike*4+i);
        if(release>0&&fade>.001&&i%3===0)this.spark(roots,sweep,approach,i*17,t,.29);
      }
      if(age<s.reverse&&i%2===0){
        const root=V(BOARD_X+Math.cos(a)*6.80*emergence,.176,Math.sin(a)*5.20*emergence);
        this.spark(roots,home.clone().setY(.175),root,7+i,t,.67);
      }
    }
    view.lines('lifeRoots',roots,JADE,emergence*fade*(.61+strike*.29));
    for(let tier=0;tier<3;tier++){
      if(heat<.01)break;
      const r=.64+tier*.32,lines=[];
      const ring=a=>home.clone().add(V(Math.cos(a)*r,Math.sin(a)*r*.42+tier*.10,Math.sin(a)*r*.73));
      for(let i=0;i<32;i++)lines.push(ring(i*TAU/32+t*(tier%2?3:-2.6)),ring((i+1)*TAU/32+t*(tier%2?3:-2.6)));
      view.lines('heartRing'+tier,lines,tier%2?JADE:IVORY,heat*fade*(.59-tier*.12));
    }
    if(force>.24&&release>.08){
      for(const [i,target] of rite.targets.entries()){
        if(i>=12)break;
        const scale=fortressEase((release-.12-i*.027)/.44);
        if(scale>.03)view.stone('crystalGrove'+i,V(target.x,.14+.47*scale,laneZ(target.lane)),.24,.51*scale,.25,
          0xc68e3a,fade*.84,1.02,i*.57,.21,i+89);
      }
    }
  }
  stoneRealm(view,rite,s,age,t,emergence,heat,release,fade,reduced){
    const rift=fortressEase((t-s.absorb)/.82),wall=fortressEase((t-s.reverse)/.70),gate=fortressEase((t-s.gate)/.65);
    const inward=fortressEase((t-s.reverse)/(s.gate-s.reverse));
    const slam=release**2.26,shadow=fortressEase(t/s.rise),shatter=fortressEase((age-s.verdict)/.42);
    const center=V(BOARD_X,0,0),space=V(BOARD_X,.27,0);
    const idolHeight=s.idolScale*(this.world.actors.entries.get(rite.source)?.height??1);
    const god=V(BOARD_X+1.20,-5.66+emergence*3.90,-4.90),depth=1-shatter*.63;
    const cables=[],fractures=[];
    for(let i=0;i<7;i++){
      const x=BOARD_X+(i-3)*2.72;
      const h=1.25+rand(i+9)*1.7;
      view.stone('distantMountain'+i,V(x,h*.26-.54,-6.05+rand(i)*.42),1.60,h,1.24,OBSIDIAN,shadow*fade*.70,.13+heat*.32,
        i*.38,i%2?.17:-.21,i+19).renderOrder=-12;
    }
    if(emergence>.025){
      view.stone('idolFoundation',god.clone().add(V(0,3.52-idolHeight*.53,-.17)),3.32,idolHeight*.55,1.87,OBSIDIAN,
        emergence*fade*.91,.31+heat*.41,.17,.009,70).renderOrder=-10;
      const body=view.stone('mountainIdol',god.clone().add(V(0,1.31,0)),2.18,2.47,1.21,OBSIDIAN,
        emergence*fade*.94,.42+heat*.51,.22,.03,71);
      body.renderOrder=-8;
      view.stone('idolCrown',god.clone().add(V(0,3.03,.13)),1.32,1.01,.92,ROCK,emergence*fade,.65,.08,0,74).renderOrder=-7;
      view.stone('idolJaw',god.clone().add(V(0,2.52,.71)),.84,.31,.57,ROCK,emergence*fade,.39,.06,0,42).renderOrder=-6;
      view.stone('idolNose',god.clone().add(V(0,2.84,1.02)),.23,.30,.33,ROCK,emergence*fade,.53,0,0,28).renderOrder=-5;
      const core=god.clone().add(V(0,1.6,1.24));
      view.weapon('idolHeart',3,core,core.clone().add(V(0,1,0)),.62,.95,emergence*fade*.92,t*2.5);
      view.glow('idolCore',core.clone().add(V(0,0,.28)),1.35,LAVA,emergence*fade*.62);
      for(const side of [-1,1]){
        const armY=god.y+2.10+.66*rift+.64*gate-1.27*slam;
        const shoulder=god.clone().add(V(side*2.12,2.11,.22));
        view.stone('idolShoulder'+side,shoulder,1.39,1.25,.98,ROCK,emergence*fade,.56,side*.71,side*.21,50+side);
        const hand=V(god.x+side*(3.21-wall*.66),armY,god.z+1.28+slam*.77);
        const arm=shoulder.clone().lerp(hand,.50);
        const bone=view.stone('idolArm'+side,arm,.64,shoulder.distanceTo(hand)*.63+.10,.74,OBSIDIAN,emergence*fade,.67,
          .40,side*.12,83+side);
        bone.quaternion.setFromUnitVectors(V(0,1,0),hand.clone().sub(shoulder).normalize());
        view.stone('idolHand'+side,hand,.76,.62,.72,ROCK,emergence*fade,.89,side*.35,.18,33+side);
        view.stone('idolBrow'+side,god.clone().add(V(side*.53,3.07,.99)),.53,.22,.27,ROCK,emergence*fade,.58,0,side*.23,60+side).renderOrder=-5;
        const socket=god.clone().add(V(side*.52,2.95,1.21));
        const gaze=emergence*fade*(.70+.30*fortressEase((t-s.hold+.18)/.18));
        const eye=view.use('idolEye'+side,()=>new T.Mesh(new T.OctahedronGeometry(1),luminous(0xffd391,1,T.NormalBlending)));
        eye.position.copy(socket);eye.scale.set(.27,.047,.081);eye.rotation.z=side*.18;
        eye.material.opacity=gaze;eye.renderOrder=-5;
        view.glow('idolEyeFlare'+side,socket.clone().add(V(0,0,.17)),.58,LAVA,gaze*.88).scale.y*=.65;
      }
    }
    for(let i=0;i<s.plates;i++){
      const a=i*TAU/s.plates+t*.27,rx=6.43-(i%3)*1.30;
      const entry=V(BOARD_X+Math.cos(a)*rx,-.22+rift*(.65+(i%6)*.43),Math.sin(a)*rx*.68);
      const side=i%4,sign=side<2?-1:1,lateral=side%2===0;
      const along=(Math.floor(i/4)+.5)/6;
      const edge=V(BOARD_X+(lateral?sign*mix(6.18,5.04,inward):mix(-5.62,5.62,along)),.84+(i%3)*.22,
        lateral?mix(-3.75,3.75,along):sign*mix(4.30,3.31,inward));
      const position=entry.lerp(edge,wall).lerp(V(BOARD_X+(edge.x-BOARD_X)*.73,3.55+(i%4)*.26,edge.z*.71),gate);
      position.lerp(space,slam*.78).add(V(Math.cos(a)*shatter*2.3,Math.sin(a)*shatter*1.45,Math.sin(a)*shatter*1.57));
      if(rift>.005){
        const facing=lateral?Math.PI/2:0,front=side===3;
        view.stone('obsidianSlab'+i,position,mix(.98,lateral?.92:1.29,wall),mix(.30,1.28,wall),mix(.81,.39,wall),
          OBSIDIAN,rift*fade*depth*(front?mix(1,.58,wall):1),.42+heat*.58,mix(a,facing,wall),wall*Math.sin(a)*.12,i+120);
        if(wall>.25&&gate<.94)view.stone('wallCoping'+i,position.clone().add(V(0,.97*wall,0)),.30,.40+rand(i)*.32,.26,
          ROCK,wall*fade*(1-gate)*(front?.60:.95),.76,facing,Math.sin(i)*.21,313+i);
      }
      if(i%2===0&&rift>.05)this.spark(cables,position,god.clone().add(V(Math.cos(a)*2,.43+rift,Math.sin(a)*.78)),i*5,t,.38+shatter*.65);
    }
    for(let i=0;i<s.pillars;i++){
      const x=BOARD_X+(i-2)*2.48,span=fortressEase((t-s.reverse-i*.059)/.77);
      const land=clamp((age-s.fall-i*.051)/(s.verdict-s.fall-i*.051))**2.34;
      const top=mix(7.6,2.75,span)-land*2.36;
      const at=V(x,top,-1.88+(i%2)*1.69);
      view.stone('heavenColumn'+i,at,.48+rand(i)*.12,1.68+rand(i)*.48,.52,OBSIDIAN,
        emergence*fade*(1-shatter*.68),.58+heat*.54,.23+i*.51,Math.sin(i)*.10,i+230);
      if(span>0){
        const base=at.clone().setY(.18);
        this.spark(fractures,at.clone().add(V(.25,.84,.12)),base,33+i,t,.48);
        this.spark(fractures,at.clone().add(V(-.30,.76,.20)),base.clone().add(V(-.25,0,.35)),16+i,t,.51);
        view.glow('columnCore'+i,at.clone().add(V(0,-.75,.52)),1.02,LAVA,fade*span*(.30+.44*land));
        if(land>.30)view.ground('pillarSplash'+i,x,at.z,1.9+land*.99,1.12+land*.85,.72,LAVA,fade*.75,age);
      }
    }
    if(gate>.013){
      for(let i=0;i<5;i++){
        const y=mix(4.58-i*.28,.46+i*.11,slam);
        const spin=t*(i%2?-.47:.51)+slam*.67;
        const layer=view.stone('skyGate'+i,V(BOARD_X,y,0),
          (4.95-i*.48)*gate*(1+shatter*.27),(.28+i*.043)*(1-shatter*.55),(3.02-i*.20)*gate,
          i%2?ROCK:OBSIDIAN,fade*(1-shatter*.77)*.84,.64+heat*.44,spin,(i%2?1:-1)*shatter*.28,i+262);
        layer.renderOrder=-3;
      }
    }
    if(slam>.02){
      const heave=slam*(1-shatter*.62);
      for(let i=0;i<9;i++){
        const a=i*TAU/9+.38,v=V(BOARD_X+Math.cos(a)*mix(3.68,3.27,heave),.13+heave*(.63+(i%3)*.09),
          Math.sin(a)*mix(2.97,2.02,heave));
        view.stone('risingCrust'+i,v,.66+heave*.51,.26+heave*.71,.48+heave*.16,OBSIDIAN,fade*(1-shatter*.51)*.83,1.11,a,
          Math.cos(a)*heave*.36,i+400);
        this.spark(fractures,center.clone().setY(.175),v,82+i,age,.80);
      }
      view.ground('risingSeams',BOARD_X,0,5.98,4.75,heave*.85,LAVA,heave*fade*.66,age);
    }
    view.lines('stoneChains',cables,LAVA,rift*fade*(1-shatter)*.53);
    view.lines('gravityCascades',fractures,LAVA,wall*fade*(.36+.38*slam));
  }
  update(b,reduced){
    this.restoreTargetLayers();this.live=new Set();this.screen=null;this.dust.count=0;
    for(const u of b.units??[]){
      const cast=u.skill;
      if(!FORTRESS_PLANTS.includes(cast?.kind)||cast.start===undefined||cast.star===5)continue;
      if(cast.star<4)this.lowStars(b,cast,reduced);
      else this.fourStars(b,cast,reduced);
    }
    for(const field of b.plantFields??[])if(['amberLink','stoneFoundation'].includes(field.type))this.protection(b,field,reduced);
    for(const rite of b.fortressRites??[])if(!rite.cancelled)this.rite(this.stage('rite'+rite.id),b,rite,reduced);
    this.impactsAt(b,reduced);this.shards=updateStageFragments(this.shards,b.time);this.bursts.update(b.time,reduced);
    for(const [key,view] of this.stages)if(!this.live.has(key)){view.dispose();this.stages.delete(key);}
    this.dust.instanceMatrix.needsUpdate=true;
    if(this.dust.instanceColor)this.dust.instanceColor.needsUpdate=true;
  }
  renderScreen(){
    if(!this.screen)return;
    this.grade??=new FortressGrade();this.grade.draw(this.world.renderer,this.screen);
  }
  clear(){
    this.restoreTargetLayers();
    for(const view of this.stages.values())view.dispose();
    for(const fragment of this.shards)releaseStage(fragment.root);
    this.stages.clear();this.impacts.clear();this.shards=[];this.screen=null;this.dust.count=0;this.bursts.clear();
  }
  dispose(){
    this.clear();this.grade?.dispose();this.bursts.dispose();
    this.dust.removeFromParent();this.dust.dispose();this.dust.geometry.dispose();this.dust.material.dispose();
  }
}

const clampBoardVisual=x=>Math.max(cellX(0),Math.min(cellX(RULES.cols-1),x));
const clampLane=lane=>Math.max(0,Math.min(RULES.lanes-1,lane));
