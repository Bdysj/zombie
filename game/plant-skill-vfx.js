import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {COMPLETED_PLANT_HEIGHTS} from './classic-plants.js';
import {PUFF_SHROOM,SEA_SHROOM,SPLIT_PEA,STARFRUIT} from './plant-skill-projectiles.js';
import {PUFF_STARS,puffRainAt,puffFinaleAt} from './puff-shroom-skill.js';
import {SPLIT_CENTER,SPLIT_STARS,splitEdge,splitBeamStart,splitBeamFront,splitBeamMeeting,splitCoreHoldAt,splitFinaleAt} from './split-pea-skill.js';
import {mouthProfile} from './shooter-mouth.js';
import {column,fieldMesh,luminous,releaseStage,TAU} from './stage-effects.js';
import {makeGlow,ring} from './visuals.js';

const GREEN=0xa5f85f,PURPLE=0xc574ff,GOLD=0xffda7e;
const clamp=t=>T.MathUtils.clamp(t,0,1);
const ease=t=>T.MathUtils.smoothstep(t,0,1);
const lerp=T.MathUtils.lerp;
const P=(x,y,z)=>new T.Vector3(x,y,z);
const UP=P(0,1,0);
const random=i=>Math.sin(i*127.13+54.83)*43758.54%1*.5+.5;
const clip=(kind,action)=>`completed-${kind}-${action}`;
const CANNON_MUZZLES=[
  [150.3,45.6],[150.2,45.6],[150.3,45.3],[150,45.2],[150.2,45.2],[150.1,44.5],
  [149.6,44.4],[149.5,44.8],[149.5,45.3],[149.5,45.3],[149.3,46],[149.3,46],
  [149.3,46],[149.3,46],[149.5,45.3],[149.5,45.3],[149.5,44.8],[149.6,44.4],
  [150.1,44.5],[150.2,45.2],[150.4,45.1],[150.3,45.7],[150.3,45.6],[150.3,45.6]
];

function cannonMuzzle(sprite,scene){
  const frame=sprite.userData.spriteFrame;
  const profile=mouthProfile(SPLIT_PEA);
  const anchor=frame?.clip===clip(SPLIT_PEA,'battle-attack')?CANNON_MUZZLES[frame.index]:null;
  const x=anchor?anchor[0]/frame.width:profile.lip;
  const y=anchor?1-anchor[1]/frame.height:profile.y;
  return scene.worldToLocal(sprite.localToWorld(P(x-.5,y,.013)));
}

function puffSilhouette(sprite,camera){
  const bounds={left:Infinity,right:-Infinity,top:Infinity,bottom:-Infinity};
  // The idle atlas keeps the cap and stem inside this padded frame area.
  for(const x of [89,144])for(const y of [53,111]){
    const point=sprite.localToWorld(P(x/240-.5,1-y/136,0)).project(camera);
    const u=(1+point.x)/2,v=(1-point.y)/2;
    bounds.left=Math.min(bounds.left,u);bounds.right=Math.max(bounds.right,u);
    bounds.top=Math.min(bounds.top,v);bounds.bottom=Math.max(bounds.bottom,v);
  }
  return bounds;
}

function rainClearance(point,bounds,world){
  if(!bounds)return 1;
  const {x,y}=point.clone().applyMatrix4(world.scene.matrixWorld).project(world.camera);
  const u=(1+x)/2,v=(1-y)/2;
  const dx=(u-bounds.left)/(bounds.right-bounds.left)*2-1;
  const dy=(v-bounds.top)/(bounds.bottom-bounds.top)*2-1;
  return ease((Math.max(Math.abs(dx),Math.abs(dy))-.97)/.35);
}

const hazeShader=`
  void main(){
    float x=q.x;float y=abs(q.y-.5)*2.;
    float width=.24+x*.74;
    float cone=(1.-smoothstep(width*.6,width,y))*smoothstep(0.,.12,x)*(1.-smoothstep(.72,1.,x));
    float clouds=.5+.28*sin(x*37.+sin(q.y*31.+t*2.4)*3.2-t*4.)+.2*cos(q.y*48.+x*25.+t*3.);
    vec3 c=mix(tint,vec3(.40,.91,.27),clamp(clouds-.18,0.,1.));
    gl_FragColor=vec4(c,alpha*cone*(.42+clouds*.58));
  }`;
const beamShader=`
  void main(){
    float coils=.5+.5*sin(q.x*18.85+q.y*51.-t*30.);
    float bands=.37+.57*pow(coils,5.);
    float front=1.-smoothstep(.88,1.,q.y);
    gl_FragColor=vec4(mix(tint,vec3(1.,.91,.75),.13+coils*.40),alpha*front*bands);
  }`;
const riftShader=`
  void main(){
    vec2 p=q-.5;
    float width=.084+.017*sin(p.y*53.+t*3.)+.029*sin(p.y*23.+t*2.4);
    float taper=pow(max(0.,1.-abs(p.y)*2.),.61);
    float shell=exp(-abs(abs(p.x)-width*taper)*55.)*taper;
    float hole=(1.-smoothstep(0.,width*taper+.002,abs(p.x)))*taper;
    gl_FragColor=vec4(mix(vec3(.023,.009,.039),tint,min(1.,shell)),max(shell,hole*.8)*alpha);
  }`;

class PlantStage{
  nodes=new Map();
  constructor(world){
    this.world=world;
    this.root=new T.Group();
    world.scene.add(this.root);
  }
  reset(){for(const node of this.nodes.values())node.visible=false;}
  item(key,build,bloom=true){
    if(!this.nodes.has(key)){
      const node=build();
      this.nodes.set(key,node);
      this.root.add(node);
      if(bloom)this.world.bloom.mark(node);
    }
    const node=this.nodes.get(key);
    node.visible=true;
    return node;
  }
  halo(key,position,radius,color,opacity,aspect=1){
    const node=this.item(key,()=>{
      const node=ring(color,1,.019);node.material.blending=T.AdditiveBlending;return node;
    });
    node.position.copy(position);node.scale.set(radius,radius*aspect,1);node.material.opacity=opacity;
    return node;
  }
  glow(key,position,size,color,opacity){
    const node=this.item(key,()=>makeGlow(this.world.glow,color,1,1));
    node.position.copy(position);node.scale.setScalar(size);node.material.opacity=opacity;
  }
  blackGold(point,radius,spin){
    const node=this.item('core',()=>new T.Mesh(new T.SphereGeometry(1,32,20),new T.ShaderMaterial({
      uniforms:{spin:{value:0}},
      vertexShader:`varying vec2 tex; varying vec3 normalView;
        void main(){tex=uv;normalView=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 tex; varying vec3 normalView; uniform float spin;
        void main(){
          float rim=pow(1.-abs(normalize(normalView).z),3.0);
          float flow=sin(tex.x*37.7+sin(tex.y*34.+spin)*1.9+tex.y*17.-spin);
          float filaments=pow(max(0.,flow),16.)*(.13+.35*rim);
          vec3 color=vec3(.016,.010,.021)+vec3(1.,.64,.15)*(rim*.85+filaments);
          gl_FragColor=vec4(color,1.);
        }`,
      toneMapped:false
    })),false);
    node.position.copy(point);node.scale.setScalar(radius);node.material.uniforms.spin.value=spin;
  }
  outline(sprite,opacity){
    const node=this.item('giant-outline',()=>new T.Mesh(sprite.geometry.clone(),new T.ShaderMaterial({
      uniforms:{atlas:{value:null},pixel:{value:new T.Vector2()},strength:{value:0}},
      vertexShader:`varying vec2 tex;void main(){tex=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 tex;uniform sampler2D atlas;uniform vec2 pixel;uniform float strength;
        void main(){
          float center=texture2D(atlas,tex).a;
          float rim=0.,glow=0.;
          for(int i=0;i<8;i++){
            float a=float(i)*.785398;
            vec2 step=vec2(cos(a),sin(a))*pixel;
            rim=max(rim,texture2D(atlas,tex+step*1.35).a);
            glow=max(glow,texture2D(atlas,tex+step*3.4).a);
          }
          float edge=max(0.,rim-center*.85);
          float fringe=max(0.,glow-rim);
          gl_FragColor=vec4(mix(vec3(.63,.29,1.),vec3(1.,.84,1.),smoothstep(.06,.75,edge)),
            strength*(edge*.90+fringe*.26));
        }`,
      transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,blending:T.AdditiveBlending
    })),false);
    node.renderOrder=7;
    node.position.copy(sprite.position).add(P(0,0,.018).applyQuaternion(sprite.quaternion));
    node.quaternion.copy(sprite.quaternion);
    node.scale.copy(sprite.scale);
    node.geometry.attributes.uv.copy(sprite.geometry.attributes.uv);
    node.geometry.attributes.uv.needsUpdate=true;
    const {atlas,pixel,strength}=node.material.uniforms;
    atlas.value=sprite.material.map;
    pixel.value.set(1/atlas.value.image.width,1/atlas.value.image.height);
    strength.value=opacity;
  }
  lines(key,points,color,opacity){
    const node=this.item(key,()=>{
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.BufferAttribute(new Float32Array(1024*3),3).setUsage(T.DynamicDrawUsage));
      const material=new T.LineBasicMaterial({color,opacity,transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending});
      const line=new T.LineSegments(geo,material);line.frustumCulled=false;return line;
    });
    const pos=node.geometry.attributes.position,count=Math.min(pos.count,points.length);
    for(let i=0;i<count;i++)pos.setXYZ(i,points[i].x,points[i].y,points[i].z);
    pos.needsUpdate=true;node.geometry.setDrawRange(0,count);node.material.opacity=opacity;
  }
  beam(key,from,to,width,color,alpha,t){
    const node=this.item(key,()=>fieldMesh(new T.CylinderGeometry(1,1,1,12,1,true),beamShader,{color}));
    const delta=to.clone().sub(from),length=Math.max(.001,delta.length());
    node.position.copy(from).addScaledVector(delta,.5);
    node.scale.set(width,length,width);
    node.quaternion.setFromUnitVectors(UP,delta.normalize());
    node.material.uniforms.alpha.value=alpha;
    node.material.uniforms.t.value=t;
  }
  actor(key,kind,position,direction,scale,age,tone,opacity,attacking=false,yaw=0,spectral=false){
    const actors=this.world.actors,action=clip(kind,attacking?'battle-attack':'idle');
    const mode=actors.meta[action]?action:clip(kind,'idle'),meta=actors.meta[mode];
    if(!meta)return null;
    const node=this.item(key,()=>{
      const sprite=actors.plane(mode);
      if(spectral){
        sprite.material.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
            #include <map_fragment>
            float silhouette=dot(diffuseColor.rgb,vec3(.25,.56,.19));
            diffuseColor.rgb=mix(diffuseColor.rgb,diffuse*(.30+silhouette*.88),.58);
          `);
        };
      }
      return sprite;
    },false);
    const factor=scale/COMPLETED_PLANT_HEIGHTS[kind];
    node.position.copy(position);
    node.position.y-=30*factor;
    node.quaternion.copy(this.world.camera.quaternion);
    if(yaw)node.rotateOnWorldAxis(UP,yaw);
    node.scale.set(direction*meta.width*factor,meta.height*factor,1);
    node.material.opacity=opacity;node.material.color.setHex(tone);node.material.toneMapped=false;
    actors.frame(node,mode,attacking?Math.max(0,age)*meta.totalMs/.39:Math.max(0,age)*1000,attacking);
    return node;
  }
  dispose(){releaseStage(this.root);this.nodes.clear();}
}

export class PlantSkillVFX{
  stages=new Map();
  emitters=new Map();
  cloneTips=new Map();
  puffSilhouettes=[];
  transform=new T.Object3D();
  tint=new T.Color();
  constructor(world){
    this.world=world;
    this.geo=new T.IcosahedronGeometry(1,1);
    this.particles=new T.InstancedMesh(this.geo,new T.MeshBasicMaterial({color:0xffffff,toneMapped:false}),3200);
    this.particles.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.particles.count=0;this.particles.frustumCulled=false;
    world.scene.add(this.particles);
    this.shade=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{opacity:{value:0},color:{value:new T.Color(0x1c1032)}},
      transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:'varying vec2 v;uniform float opacity;uniform vec3 color;void main(){gl_FragColor=vec4(color,opacity*(.61+.39*smoothstep(.1,.66,length(v-.5))));}'
    }));
    this.shade.frustumCulled=false;this.shade.visible=false;this.shade.renderOrder=5;
    world.scene.add(this.shade);
  }
  get glowing(){return this.stages.size>0;}
  stage(key){
    this.alive.add(key);
    if(!this.stages.has(key))this.stages.set(key,new PlantStage(this.world));
    const view=this.stages.get(key);view.reset();return view;
  }
  bead(point,color,width,height=width,depth=width,dir=UP,light=1){
    const i=this.particles.count;
    if(i>=this.particles.instanceMatrix.count)return;
    const node=this.transform;
    node.position.copy(point);node.scale.set(width,height,depth);node.quaternion.setFromUnitVectors(UP,dir);node.updateMatrix();
    this.particles.setMatrixAt(i,node.matrix);
    this.particles.setColorAt(i,this.tint.setHex(color).multiplyScalar(light));
    this.particles.count++;
  }
  muzzle(origin,kind,direction){
    const x=origin.startX??origin.x,lane=origin.startLane??origin.lane;
    return this.world.actors.shotSocket(origin.source,kind,direction)??
      P(x+direction*.30,kind===SPLIT_PEA?.66:.42,laneZ(lane));
  }
  drawShots(b,reduced){
    const live=new Set();
    for(const s of b.projectiles){
      if(s.mode!=='plantSkill'||s.kind===SEA_SHROOM||s.kind===STARFRUIT)continue;
      live.add(s.id);
      if(!this.emitters.has(s.id))this.emitters.set(s.id,
        s.clone?(this.cloneTips.get(s.clone)?.clone()??P(s.startX+s.direction*.26,.42,s.startZ)):this.muzzle(s,s.kind,s.direction));
      const origin=this.emitters.get(s.id),split=s.kind===SPLIT_PEA,large=s.style==='splitReturn';
      const blend=1-ease(s.t/.17),follow=s.style==='puffParasite'||s.style==='splitHunt';
      const travel=Math.hypot(s.x-s.startX,s.z-s.startZ);
      const turn=s.turned?clamp((b.time-s.turnAt)/.17):1;
      const heading=follow?Math.atan2(s.z-s.startZ,s.x-s.startX):0;
      const dir=follow?P(Math.cos(heading),0,Math.sin(heading)):P(Math.cos((1-turn)*Math.PI)*s.direction,0,Math.sin((1-turn)*Math.PI));
      const height=split?.66:.42+Math.sin(s.t*13)*.085;
      const lift=follow?Math.sin(clamp(s.t/.6)*Math.PI)*(split?.47:.29):0;
      const point=P(s.x+(origin.x-s.startX)*blend,lerp(height+lift,origin.y,blend),s.z+(origin.z-s.startZ)*blend);
      const size=large?.21:follow?.093:.083;
      this.bead(point,s.color,size,size*1.36,size,dir,1.26);
      const tail=s.turned?9:large?6:5;
      for(let i=1;i<=(reduced?3:tail);i++){
        const gap=(s.turned?.18:.12)*i;
        if(gap>travel)break;
        const fade=1-i/(tail+1),spiral=follow?Math.sin(s.t*27-i*.78)*.12:0;
        const p=point.clone().addScaledVector(dir,-gap);p.y+=spiral;p.z+=follow?Math.cos(s.t*27-i*.78)*.10:0;
        this.bead(p,s.color,size*fade*.66,size*fade*1.3,size*fade*.66,dir,.38+fade*.64);
      }
    }
    for(const id of this.emitters.keys())if(!live.has(id))this.emitters.delete(id);
  }
  drawFields(b,reduced){
    this.cloneTips.clear();
    for(const field of b.plantFields){
      const age=b.time-field.start,z=laneZ(field.lane);
      const view=this.stage('f'+field.id);
      if(field.type==='splitTrap'){
        if(b.time<field.armed){
          const p=clamp(age/(field.armed-field.start));
          const from=this.muzzle({source:field.source,x:field.fromX,lane:field.fromLane},SPLIT_PEA,-field.direction);
          const point=P(lerp(from.x,field.x,p),lerp(from.y,.09,p)+Math.sin(p*Math.PI)*.86,lerp(from.z,z,p));
          this.bead(point,GREEN,.10,.12,.10);view.glow('seed',point,.45,GREEN,.8);
        }else{
          const p=ease((b.time-field.armed)/.22);
          view.halo('buried',P(field.x,.104,z),.23+p*.11,GREEN,.16+.08*Math.sin(age*6));
          this.bead(P(field.x,.10,z),GREEN,.045,.023,.045,UP,.68);
        }
      }else if(field.type==='puffFog'){
        const range=field.range*RULES.cell;
        const alpha=ease(age/.41)*ease((field.end-b.time)/.58);
        const cloud=view.item('fog',()=>fieldMesh(new T.PlaneGeometry(1,1),hazeShader,{color:0x6d35ba}));
        cloud.rotation.set(-Math.PI/2,0,field.direction===1?0:Math.PI);
        cloud.position.set(field.x+field.direction*range*.5,.16,z);
        cloud.scale.set(range,RULES.laneGap*3.35,1);
        cloud.material.uniforms.t.value=age;
        cloud.material.uniforms.alpha.value=.72*alpha;
        for(let i=0;i<(reduced?15:52);i++){
          const t=(random(i+field.id)+age*(.24+.22*random(i*3)))%1;
          const width=(.29+t*1.4)*RULES.laneGap;
          const point=P(field.x+field.direction*t*range,.25+Math.sin(t*Math.PI)*(.2+random(i)*.75),
            z+(random(i+620)-.5)*width*1.96+.11*Math.sin(t*10+i));
          this.bead(point,i%4?PURPLE:0x8bf65c,.035+random(i)*.028,.029,.043,UP,(.65+.35*Math.sin(t*Math.PI))*alpha);
          if(i%4===0&&!reduced)view.glow('cloud'+i,point,.43+random(i)*.66,i%8?PURPLE:0x78d76b,alpha*.31);
        }
      }else if(field.type==='puffClone'){
        const progress=clamp(age/(field.land-field.start)),height=Math.sin(Math.PI*progress)*.87;
        if(progress<1){
          const point=P(lerp(field.fromX,field.x,progress),.12+height,lerp(laneZ(field.fromLane),z,progress));
          this.bead(point,PURPLE,.10,.16);view.glow('seed',point,.46,PURPLE,.80);
          continue;
        }
        const grow=ease((b.time-field.land)/.28),final=ease(1-(field.end-b.time)/.34);
        const released=b.time-(field.release??-10),kick=released>=0&&released<.18?Math.sin(released/.18*Math.PI):0;
        const size=(this.world.actors.entries.get(field.source)?.height??.62)*(.12+.80*grow)*(1+.37*final-.085*kick);
        const sprite=view.actor('clone',PUFF_SHROOM,P(field.x,.10,z),field.direction,size,released<.39?released:age,
          0xcfa2ff,.61+final*.17,released<.39);
        if(sprite){sprite.rotateZ(.05*Math.sin(age*7));sprite.position.x+=field.direction*.10*kick;}
        this.cloneTips.set(field.id,P(field.x+field.direction*(.25+.1*kick),.43,z));
        view.halo('floor',P(field.x,.112,z),.27+.29*grow+final*.26,PURPLE,.38+final*.51);
        if(kick>.13)view.glow('blast',this.cloneTips.get(field.id),.40+.25*kick,PURPLE,.7*kick);
      }
    }
  }
  dim(amount,purple){
    if(amount<=this.dimAmount)return;
    this.dimAmount=amount;
    this.shade.material.uniforms.color.value.setHex(purple?0x160a29:0x181125);
  }
  splitWhirl(view,cast,s,age,reduced){
    const z=laneZ(cast.lane),center=P(cast.x,.12,z),spin=TAU*s.turns*age/s.duration;
    for(let i=0;i<3;i++)view.halo('glyph'+i,center,.63+i*.52,i===0?GOLD:GREEN,.62-i*.11);
    const glyph=[];
    for(let i=0;i<8;i++){
      const angle=spin*.42+i*TAU/8,next=angle+2*TAU/8;
      glyph.push(P(cast.x+Math.cos(angle)*1.48,.13,z+Math.sin(angle)*1.48),P(cast.x+Math.cos(next)*1.48,.13,z+Math.sin(next)*1.48));
    }
    view.lines('glyph-lines',glyph,GREEN,.72);
    for(let head=0;head<2;head++){
      const track=[];
      for(let i=0;i<(reduced?22:70);i++){
        const lifetime=(i*.033+age*1.39)%1,radius=(.38+lifetime*(s.radius-.38)*RULES.cell);
        const angle=spin+head*Math.PI-lifetime*TAU*.82+(i%5-2)*.13;
        const point=P(cast.x+Math.cos(angle)*radius,.44+(1-lifetime)*.38+Math.sin(lifetime*7)*.13,z+Math.sin(angle)*radius*.84);
        this.bead(point,i%7?GREEN:GOLD,.047,.102,.046,P(Math.cos(angle),0,Math.sin(angle)),1-lifetime*.63);
        if(i%6===0)track.push(point,P(point.x+.25*Math.sin(i),point.y+.18,point.z+.18*Math.cos(i)));
      }
      const root=P(cast.x+Math.cos(spin+head*Math.PI)*.53,.64,z+Math.sin(spin+head*Math.PI)*.53);
      view.glow('muzzle'+head,root,1.05,head?GREEN:GOLD,.77);
      view.lines('lightning'+head,track,GREEN,.56);
    }
  }
  splitUltimate(view,unit,cast,s,age,reduced,battle){
    const z=laneZ(cast.lane),beamStart=splitBeamStart(s),beamEnd=beamStart+s.beam,final=splitFinaleAt(s);
    const meeting=splitBeamMeeting(s),hold=splitCoreHoldAt(s);
    const point=P(SPLIT_CENTER,.81,z);
    this.dim(.37*ease(age/.55)*ease((s.duration-age)/.58),false);
    const startHeight=this.world.actors.entries.get(unit.id)?.height??.85;
    const recovery=ease((s.duration-age)/(s.duration-final));
    for(const side of [-1,1]){
      const color=side===cast.direction?GOLD:0xab54fa,edge=splitEdge(side);
      const displayEdge=edge-side*1.10,at=P(displayEdge,.09,z);
      if(age<s.charge){
        const muzzle=this.muzzle(cast,SPLIT_PEA,side);
        const p=ease(age/s.charge);
        view.glow('charge'+side,muzzle,lerp(.19,1.26,p),color,p*.91);
      }else if(age<s.charge+s.flight){
        const p=ease((age-s.charge)/s.flight);
        const mouth=this.muzzle(cast,SPLIT_PEA,side);
        const path=new T.CubicBezierCurve3(mouth,P(cast.x+side*.8,2.2,z),P(displayEdge-side*.8,1.84,z),at);
        const points=[];
        for(let i=0;i<20;i++){
          const from=Math.max(0,p-(20-i)*.015),to=Math.max(0,p-(19-i)*.015);
          points.push(path.getPoint(from),path.getPoint(to));
        }
        view.lines('seed-trail'+side,points,color,.83);
        view.glow('seed'+side,path.getPoint(p),1.39,color,.9);
        this.bead(path.getPoint(p),color,.16,.24);
      }else{
        const grow=ease((age-s.charge-s.flight)/.34);
        const rift=view.item('rift'+side,()=>fieldMesh(new T.PlaneGeometry(1,1),riftShader,{color,blending:T.NormalBlending}));
        rift.quaternion.copy(this.world.camera.quaternion);
        rift.position.set(displayEdge+side*.12,1.63,z-.22);
        rift.scale.set((.13+grow*2.45)*recovery,3.56*grow,.97);
        rift.material.uniforms.t.value=age;
        rift.material.uniforms.alpha.value=grow*recovery;
        const beamAge=age-beamStart;
        const phantom=P(displayEdge-side*.16,-1.12,z+1.73);
        const firing=beamAge>=0&&age<beamEnd;
        const recoil=firing?Math.sin(Math.PI*clamp(beamAge/.28))*.07:0;
        const cannon=view.actor('cannon'+side,SPLIT_PEA,phantom.add(P(side*recoil,0,0)),-side,
          startHeight*4*(.16+grow*.84)*(1+.013*Math.sin(age*7)),
          firing?beamAge:age,side===cast.direction?0xffe6a6:0xd1a0ff,grow*recovery*.76,firing,0,true);
        let muzzle=P(displayEdge-side*.77,point.y,z);
        if(cannon){
          const anchor=cannonMuzzle(cannon,this.world.scene);
          cannon.position.y+=point.y-anchor.y;
          cannon.position.z+=z-anchor.z;
          muzzle=cannonMuzzle(cannon,this.world.scene);
        }
        if(age<beamEnd){
          const wind=ease((age-(s.charge+s.flight))/s.gunCharge);
          view.glow('gun'+side,muzzle,.33+wind*(firing?.37:.70),color,wind*(firing?.41:.55));
          const coils=[];
          for(let i=0;i<45;i++){
            const t=i/45,angle=t*TAU*2+age*20,r=.13+t*.28;
            const next=(i+1)/45,angle2=next*TAU*2+age*20,r2=.13+next*.28;
            coils.push(P(muzzle.x-side*t*.60,muzzle.y+Math.cos(angle)*r,muzzle.z+Math.sin(angle)*r),
              P(muzzle.x-side*next*.60,muzzle.y+Math.cos(angle2)*r2,muzzle.z+Math.sin(angle2)*r2));
          }
          view.lines('wind'+side,coils,color,wind*(firing?.32:.77));
          if(firing){
            const p=clamp((splitBeamFront(beamAge,s,side)-edge)/(SPLIT_CENTER-edge));
            const front=muzzle.clone().lerp(point,p),fade=1-ease((age-meeting)/(beamEnd-meeting))*.91;
            const aperture=view.item('aperture'+side,()=>new T.Mesh(new T.TorusGeometry(1,.07,8,28),luminous(color)));
            aperture.position.copy(muzzle);
            aperture.quaternion.copy(cannon?.quaternion??this.world.camera.quaternion);
            aperture.scale.set(.102,.28,1);
            aperture.material.opacity=fade*.78;
            view.beam('laser'+side,muzzle,front,.128+.018*Math.sin(age*34),color,.81*fade,age);
            view.glow('laser-end'+side,front,.66,color,.65*fade);
            for(let i=0;i<(reduced?6:22);i++){
              const t=(age*2.46+i*.13)%1,a=age*18+i*1.6;
              const spark=muzzle.clone().lerp(front,t);
              spark.y+=Math.sin(a)*(.06+t*.11);spark.z+=Math.cos(a)*(.06+t*.12);
              this.bead(spark,i%5?color:GOLD,.028*fade,.059*fade,.028*fade,P(-side,0,0),.74+.24*t);
            }
          }
        }
        if(age>=final&&!reduced)for(let i=0;i<26;i++){
          const t=1-recovery,dist=t*(.22+random(i)*1.7),a=i*2.4;
          this.bead(P(displayEdge+Math.cos(a)*dist,.22+random(i+43)*3.22+t*.68,z+Math.sin(a)*dist),color,
            .034+random(i)*.065,.09,.037,UP,(1-t)*.83);
        }
      }
    }
    if(age>=beamStart&&age<hold)this.splitSlides(view,battle,cast,reduced);
    if(age>=meeting&&age<final){
      const p=clamp((age-meeting)/(hold-meeting)),building=age<hold;
      const radius=lerp(.09,.74,ease(p/.64))-.25*ease((p-.66)/.34);
      view.blackGold(point,radius,p*TAU*2);
      view.glow('core-light',point,radius*3.3,GOLD,building?.49:.26);
      if(!building){
        view.halo('core-hold',P(point.x,.14,point.z),.71,GOLD,.63);
        return;
      }
      const helix=[];
      for(let i=0;i<41;i++){
        const t=i/41,a=t*TAU*2+p*TAU*2,r=radius*(1+.22*Math.cos(t*TAU*2));
        const next=(i+1)/41,a2=next*TAU*2+p*TAU*2;
        helix.push(P(point.x+Math.cos(a)*r,point.y+Math.sin(t*TAU*2)*r*.8,point.z+Math.sin(a)*r),
          P(point.x+Math.cos(a2)*r,point.y+Math.sin(next*TAU*2)*r*.8,point.z+Math.sin(a2)*r));
      }
      view.lines('core-coils',helix,GOLD,.95);
      if(!reduced)for(let i=0;i<31;i++){
        const t=(random(i)+age*1.9)%1,a=i*2.4+p*TAU*2,d=(1-t)*3.4;
        this.bead(P(point.x+Math.cos(a)*d,point.y+Math.sin(a)*d*.32,point.z+Math.sin(a)*d*.55),i%2?PURPLE:GOLD,.032,.071);
      }
    }else if(age>=final){
      const p=ease((age-final)/(s.duration-final)),rad=.18+p*6.5;
      const shock=view.item('dome',()=>new T.Mesh(new T.SphereGeometry(1,28,14,0,TAU,0,Math.PI*.5),luminous(GOLD,.1)));
      shock.position.set(SPLIT_CENTER,.10,z);shock.scale.set(rad,rad*.46,rad*.44);shock.material.opacity=(1-p)*.20;
      for(let i=0;i<3;i++)view.halo('out'+i,P(SPLIT_CENTER,.15+i*.024,z),rad*(.72+i*.18),i===1?GOLD:PURPLE,(1-p)*.76,.44);
      this.scatter(view,'fracture',SPLIT_CENTER,z,p,GOLD,PURPLE,reduced);
    }
  }
  splitSlides(view,battle,cast,reduced){
    const gold=[],purple=[];
    for(const target of battle.units){
      const flight=target.knockFlight;
      if(target.hp<=0||flight?.kind!=='splitBeamPush'||flight.source!==cast.source)continue;
      const direction=Math.sign(flight.toX-flight.fromX),color=direction===-cast.direction?GOLD:PURPLE;
      const streaks=color===GOLD?gold:purple;
      const z=laneZ(target.lane),travel=Math.abs(target.x-flight.fromX);
      const p=clamp((battle.time-flight.started)/(flight.until-flight.started));
      for(const side of [-1,1]){
        const x=target.x-direction*.22;
        streaks.push(P(x,.13,z+side*.25),P(x-direction*(.26+travel*.75),.115,z+side*.26));
      }
      for(let i=0;i<(reduced?3:11);i++){
        const t=random(target.id*11+i),x=target.x-direction*(t*(.27+travel)+.16);
        const point=P(x,.12+Math.sin(p*Math.PI)*t*.32,z+(random(i+23)-.5)*.62);
        this.bead(point,i%3===0?color:0xb89e6d,.038,.045,.034,UP,.58+.35*(1-t));
      }
    }
    if(gold.length)view.lines('gold-skids',gold,GOLD,.76);
    if(purple.length)view.lines('purple-skids',purple,PURPLE,.82);
  }
  scatter(view,key,x,z,p,color,accent,reduced){
    const cracks=[];
    for(let i=0;i<(reduced?16:72);i++){
      const angle=i*2.39996,d=(.22+p*6.4)*(.22+random(i)*.78);
      const point=P(x+Math.cos(angle)*d,.14+Math.sin(p*Math.PI)*random(i+22)*1.61,z+Math.sin(angle)*d*.43);
      this.bead(point,i%3?color:accent,.032+.037*random(i),.088,.031,UP,1-p*.81);
      if(i%3===0)cracks.push(point,P(point.x+.24*Math.cos(i),point.y+random(i)*.49,point.z+.23*Math.sin(i)));
    }
    view.lines(key,cracks,color,(1-p)*.77);
  }
  puffNetwork(view,cast,age,reduced){
    const links=[],branches=[];
    for(let lane=0;lane<RULES.lanes;lane++)for(let col=0;col<RULES.cols;col++){
      const x=cellX(col),y=.116,z=laneZ(lane),i=lane*RULES.cols+col;
      const radius=Math.hypot(x-cast.x,z-laneZ(cast.lane));
      if(radius>ease(age/1.52)*12.8)continue;
      const node=P(x+(random(i*3)-.5)*.36,y,z+(random(i+31)-.5)*.30);
      const jitter=(random(i*39)-.50)*.79;
      if(col<RULES.cols-1){
        const next=P(cellX(col+1),y,z),middle=P(x+RULES.cell*.52,y+.01,z+jitter);
        links.push(node,middle,middle,next);
        if(!reduced){
          const fork=P(middle.x+.16,y+.012,middle.z+.35*Math.sign(jitter));
          branches.push(middle,fork,fork,P(fork.x+.21,y,fork.z+jitter*.38));
        }
      }
      if(lane<RULES.lanes-1&&(!reduced||i%2===0)){
        const d=i%3===0&&col<RULES.cols-1?RULES.cell*.70:0;
        links.push(node,P(x+jitter+d*.4,y+.02,z+RULES.laneGap*.46),
          P(x+jitter+d*.4,y+.02,z+RULES.laneGap*.46),P(x+d,y,laneZ(lane+1)));
      }
      if(!reduced)this.bead(P(x,.139,z),i%4?PURPLE:GOLD,.035+(.027*Math.sin(age*8-radius))**2,.033,.035,UP,.75);
    }
    view.lines('map',links,PURPLE,.56*ease((5-age)/.46));
    if(branches.length)view.lines('veins',branches,0xc094f6,.42*ease((5-age)/.46));
  }
  puffUltimate(view,unit,cast,s,age,reduced){
    const z=laneZ(cast.lane),rain=puffRainAt(s),absorb=rain+s.rain,final=puffFinaleAt(s);
    this.dim(.51*ease(age/.55)*ease((s.duration-age)/.68),true);
    this.puffNetwork(view,cast,age,reduced);
    const rise=ease((age-s.charge)/s.ascent),fall=ease((age-final)/(s.duration-final));
    const middle=P(SPLIT_CENTER,1.70,z*.30),root=P(cast.x,.16,z);
    for(let i=0;i<3;i++)view.halo('mycelium'+i,root,.32+ease(age/.9)*(.34+i*.43),i===1?GOLD:PURPLE,(1-fall)*(.66-i*.12));
    const muzzle=this.muzzle(cast,PUFF_SHROOM,cast.direction);
    if(age<s.charge){
      const p=ease(age/s.charge);
      view.glow('cap',muzzle,.33+p*1.49,PURPLE,p*.94);
      this.bead(muzzle,GOLD,.045+p*.083);
      const filaments=[];
      for(let i=0;i<8;i++){
        const a=i*TAU/8+age*8;
        const shift=P(Math.cos(a)*.25,.19+Math.sin(a)*.11,Math.sin(a)*.10);
        const tip=muzzle.clone().add(shift);
        const fork=tip.clone().add(P(.055*Math.sin(a),.061,.035*Math.cos(a)));
        filaments.push(tip,fork,fork,fork.clone().add(P(.01*Math.cos(a),.047,.034)));
      }
      view.lines('capFilaments',filaments,GOLD,p*.92);
      return;
    }
    const core=muzzle.clone().lerp(middle,rise);core.y+=Math.sin(rise*Math.PI)*1.13;
    if(rise<1){view.glow('core',core,.95+rise*1.35,PURPLE,.9);this.bead(core,GOLD,.13+rise*.12);}
    const swallow=ease((age-absorb)/s.absorb);
    const height=(this.world.actors.entries.get(unit.id)?.height??.52)*8*(.04+rise*.96)*(1-.33*swallow)*(1-fall*.59);
    const giant=view.actor('giant',PUFF_SHROOM,P(middle.x,-.66+rise*.19,z*.30+1.20),unit.direction,height,age,
      0xedaaff,rise*(1-fall)*.83,false,reduced?0:.23*Math.sin(age*1.16)+age*.13,true);
    let silhouette;
    if(giant&&rise>.26&&fall<.79){
      silhouette=puffSilhouette(giant,this.world.camera);
      this.puffSilhouettes.push(silhouette);
      view.outline(giant,ease(rise)*(1-fall)*.76);
    }
    if(rise>.17){
      view.glow('halo',middle,.85+rise*3.32,PURPLE,rise*(1-fall)*.37);
      view.halo('cap-ray',P(middle.x,1.48+rise*.23,middle.z),.47+rise*1.42,GOLD,rise*.19*(1-fall));
    }
    if(age>=rain&&age<absorb){
      const feed=age-rain;
      for(let i=0;i<(reduced?42:148);i++){
        const p=(feed*(1.08+random(i*8)*.72)+random(i))%1;
        const lane=i%RULES.lanes,x=lerp(splitEdge(-1)+.14,splitEdge(1)-.14,random(i+99));
        const point=P(x,lerp(.18,3.67+random(i)*.76,1-p),laneZ(lane)+.63*(random(i+32)-.5)+Math.sin(p*6+i)*.12);
        const clearance=rainClearance(point,silhouette,this.world);
        if(clearance<=.02)continue;
        this.bead(point,i%4?PURPLE:GOLD,.030*clearance,.074*clearance,.030*clearance,UP,
          (Math.sin(p*Math.PI)*.42+.23)*clearance);
      }
    }else if(age>=absorb&&age<final){
      const p=ease((age-absorb)/s.absorb);
      for(let i=0;i<(reduced?25:105);i++){
        const a=i*2.399+age*7,d=(1-p)*random(i)*5.9;
        this.bead(P(middle.x+Math.cos(a)*d,middle.y+(1-p)*(.5+random(i+35))*Math.sin(i),middle.z+Math.sin(a)*d),
          i%3?PURPLE:GOLD,.044,.094,.042,UP,1);
      }
      view.glow('compressed',middle,1.4+(1-p)*2.5,GOLD,.84);
    }else if(age>=final){
      this.scatter(view,'fungusFall',middle.x,middle.z,fall,PURPLE,GOLD,reduced);
      for(let i=0;i<(reduced?28:112);i++){
        const p=(fall*.83+random(i))%1,x=lerp(splitEdge(-1),splitEdge(1),random(i+55));
        const point=P(x,.12+(1-p)*3.04,laneZ(i%RULES.lanes)+Math.sin(i+fall*2)*.24);
        const clearance=rainClearance(point,silhouette,this.world);
        if(clearance>.02)this.bead(point,i%5?PURPLE:GOLD,.038*clearance,.061*clearance,.038*clearance,UP,(1-fall*.87)*clearance);
      }
    }
  }
  infections(b,reduced){
    const networks=new Map();
    for(const unit of b.units){
      if(unit.hp<=0||!unit.puffInfections?.length)continue;
      const mark=unit.puffInfections[0],z=laneZ(unit.lane);
      const actor=this.world.actors.entries.get(unit.id),height=actor?.height??1.1;
      const age=b.time-(mark.started??b.time);
      const scale=ease(age/.78)*.8+.27;
      for(let i=0;i<(reduced?2:4);i++){
        const point=P(unit.x+(i%2?1:-1)*(.08+i*.043),.11+height*(.91-(i%3)*.17),z+.11+(i%2)*.07);
        this.bead(point,0xecb3ff,.031*scale,.084*scale,.034*scale);
        point.y+=.068*scale;
        this.bead(point,mark.star===5&&i%2?GOLD:PURPLE,.099*scale,.053*scale,.081*scale,UP,.91+.22*Math.sin(b.time*8+i));
      }
      for(const deep of unit.puffInfections.filter(m=>m.star===5)){
        const linked=networks.get(deep.network)??[];linked.push(unit);networks.set(deep.network,linked);
      }
    }
    for(const [network,units] of networks){
      if(units.length<2)continue;
      const view=this.stage('i'+network),links=[];
      units.sort((a,c)=>a.lane-c.lane||a.x-c.x);
      for(let i=1;i<units.length;i++){
        const a=units[i-1],c=units[i],x=(a.x+c.x)*.5,z=laneZ((a.lane+c.lane)*.5);
        links.push(P(a.x,.145,laneZ(a.lane)),P(x,.19,z),P(x,.19,z),P(c.x,.145,laneZ(c.lane)));
        const t=(b.time*2.5+i*.22)%1;
        this.bead(P(lerp(a.x,c.x,t),.20,lerp(laneZ(a.lane),laneZ(c.lane),t)),GOLD,.049,.063);
      }
      view.lines('links',links,GOLD,.72);
    }
  }
  event(event){
    if(event.type==='puffPillar'){
      this.pillars??=new Map();
      this.pillars.set(event.id,event);
    }
  }
  showPillars(b){
    for(const [id,event] of this.pillars??[]){
      const p=clamp((b.time-event.at)/.66);
      if(p>=1){this.pillars.delete(id);continue;}
      const view=this.stage('p'+id),height=2.7+p*.48;
      const node=view.item('column',()=>column(PURPLE,.43,2.78));
      node.position.set(event.x,.10+height*.5,laneZ(event.lane));
      node.scale.set(1+p,.83+p*.17,1+p);
      node.material.uniforms.t.value=p;
      node.material.uniforms.alpha.value=(1-p)*.89;
      view.halo('ground',P(event.x,.16,laneZ(event.lane)),.24+p*1.15,GOLD,(1-p)*.8);
    }
  }
  update(b,reduced){
    this.alive=new Set();
    this.puffSilhouettes.length=0;
    this.particles.count=0;
    this.dimAmount=0;
    this.drawFields(b,reduced);
    this.drawShots(b,reduced);
    for(const unit of b.units){
      const cast=unit.skill;
      if(unit.hp<=0||cast?.kind!==SPLIT_PEA&&cast?.kind!==PUFF_SHROOM)continue;
      const view=this.stage('u'+unit.id),age=b.time-cast.start;
      if(cast.kind===SPLIT_PEA){
        const spec=SPLIT_STARS[cast.star-1];
        if(cast.star===4)this.splitWhirl(view,cast,spec,age,reduced);
        else if(cast.star===5)this.splitUltimate(view,unit,cast,spec,age,reduced,b);
        else if(age<spec.charge)for(const head of [1,-1]){
          const color=head===1?GOLD:GREEN;
          view.glow('head'+head,this.muzzle(cast,SPLIT_PEA,cast.direction*head),ease(age/spec.charge)*.61,color,.6);
        }
      }else{
        const spec=PUFF_STARS[cast.star-1];
        if(cast.star===5)this.puffUltimate(view,unit,cast,spec,age,reduced);
        else if(age<spec.charge){
          view.glow('puff',this.muzzle(cast,PUFF_SHROOM,cast.direction),ease(age/spec.charge)*.91,PURPLE,.63);
          if(cast.star===4)view.halo('seedbed',P(cast.x,.115,laneZ(cast.lane)),.25+ease(age/spec.charge)*.74,GOLD,.64);
        }
      }
    }
    this.infections(b,reduced);
    this.showPillars(b);
    for(const [key,stage] of this.stages)if(!this.alive.has(key)){stage.dispose();this.stages.delete(key);}
    this.shade.visible=this.dimAmount>.001;
    this.shade.material.uniforms.opacity.value=this.dimAmount*(reduced?.45:1);
    this.particles.instanceMatrix.needsUpdate=true;
    if(this.particles.instanceColor)this.particles.instanceColor.needsUpdate=true;
  }
  clear(){
    for(const stage of this.stages.values())stage.dispose();
    this.stages.clear();this.emitters.clear();this.cloneTips.clear();
    this.pillars?.clear();
    this.puffSilhouettes.length=0;
    this.particles.count=0;this.shade.visible=false;
  }
  dispose(){
    this.clear();this.world.scene.remove(this.particles,this.shade);
    this.particles.dispose();this.particles.material.dispose();this.geo.dispose();
    this.shade.geometry.dispose();this.shade.material.dispose();
  }
}
