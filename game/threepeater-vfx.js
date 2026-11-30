import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {THREEPEATER} from './shooter-mouth.js';
import {THREEPEATER_STARS,threepeaterCoreLaunch,threepeaterDrillFront,threepeaterEdge,threepeaterSpread,threepeaterSweepAt} from './threepeater-skill.js';
import {makeGlow,ring} from './visuals.js';

const TAU=2*Math.PI;
const HEADS=[-1,0,1];
const GREEN=0xa8ff48,GOLD=0xffec8a,MINT=0x55ed9b;
const centerX=cellX((RULES.cols-1)/2);
const Y=new T.Vector3(0,1,0);
const v=(x,y,z)=>new T.Vector3(x,y,z);
const clamp=T.MathUtils.clamp;
const lerp=T.MathUtils.lerp;
const ease=t=>T.MathUtils.smoothstep(t,0,1);
const unitRandom=i=>Math.sin(i*79.312+21.8)*40718%1*.5+.5;

function segment(node,from,to,width){
  const axis=to.clone().sub(from);
  node.position.copy(from).addScaledVector(axis,.5);
  node.scale.set(width,Math.max(.001,axis.length()),width);
  node.quaternion.setFromUnitVectors(Y,axis.normalize());
}

function boltMaterial(){
  return new T.ShaderMaterial({
    uniforms:{color:{value:new T.Color(GREEN)},phase:{value:0},power:{value:1}},
    vertexShader:'varying vec2 surface; void main(){surface=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 surface; uniform vec3 color; uniform float phase,power;
      void main(){
        float spiral=.5+.5*sin(surface.x*18.8496+surface.y*23.-phase*13.);
        float pulse=.69+.23*sin(surface.y*46.-phase*24.+surface.x*6.283);
        vec3 energy=mix(color,vec3(1.,1.,.79),.16+pow(spiral,7.)*.72);
        gl_FragColor=vec4(energy,power*(pulse*.62+.34*spiral));
      }`,
    transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending
  });
}

class CastVisual{
  constructor(world,cylinder,sphere){
    this.world=world;
    this.group=new T.Group();
    world.scene.add(this.group);
    this.cylinder=cylinder;
    this.sphere=sphere;
    this.pools=new Map();
    this.used=new Map();
  }
  node(kind,create){
    if(!this.pools.has(kind))this.pools.set(kind,[]);
    const pool=this.pools.get(kind),index=this.used.get(kind)??0;
    let node=pool[index];
    if(!node){
      node=create();
      pool.push(node);
      this.group.add(node);
      this.world.bloom.mark(node);
    }
    this.used.set(kind,index+1);
    node.visible=true;
    return node;
  }
  reset(){this.used.clear();for(const node of this.group.children)node.visible=false;}
  core(position,color,radius,opacity=1){
    const node=this.node('core',()=>new T.Mesh(this.sphere,new T.MeshBasicMaterial({
      transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending})));
    node.position.copy(position);
    node.scale.set(radius,radius*.87,radius);
    node.material.color.setHex(color);
    node.material.opacity=opacity;
    const glow=this.node('glow',()=>makeGlow(this.world.glow,color,1,1));
    glow.position.copy(position);
    glow.scale.setScalar(radius*6);
    glow.material.color.setHex(color);
    glow.material.opacity=opacity*.72;
  }
  beam(from,to,radius,color,phase,opacity){
    const node=this.node('beam',()=>new T.Mesh(this.cylinder,boltMaterial()));
    segment(node,from,to,radius);
    const uniforms=node.material.uniforms;
    uniforms.color.value.setHex(color);
    uniforms.phase.value=phase;
    uniforms.power.value=opacity;
  }
  line(points,color,opacity){
    const node=this.node('line',()=>{
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(65*3),3).setUsage(T.DynamicDrawUsage));
      const line=new T.Line(geometry,new T.LineBasicMaterial({transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending}));
      line.userData.ownGeometry=true;
      line.frustumCulled=false;
      return line;
    });
    const position=node.geometry.attributes.position;
    points.forEach((point,i)=>position.setXYZ(i,point.x,point.y,point.z));
    position.needsUpdate=true;
    node.geometry.setDrawRange(0,points.length);
    node.material.color.setHex(color);
    node.material.opacity=opacity;
  }
  circle(position,radius,color,opacity,shape=1){
    const node=this.node('circle',()=>{
      const object=ring(color,1,.016);
      object.userData.ownGeometry=true;
      object.material.blending=T.AdditiveBlending;
      return object;
    });
    node.position.copy(position);
    node.scale.set(radius,radius*shape,1);
    node.material.opacity=opacity;
    node.material.color.setHex(color);
  }
  dispose(){
    this.world.scene.remove(this.group);
    for(const node of this.group.children){
      node.material.dispose();
      if(node.userData.ownGeometry)node.geometry.dispose();
    }
  }
}

class WaveRefraction{
  constructor(){
    this.scene=new T.Scene();
    this.camera=new T.Camera();
    this.size=new T.Vector2();
    const material=new T.ShaderMaterial({
      uniforms:{frame:{value:null},origin:{value:new T.Vector2()},aspect:{value:1},progress:{value:0}},
      depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:'varying vec2 tex; void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`varying vec2 tex; uniform sampler2D frame; uniform vec2 origin; uniform float aspect,progress;
        void main(){
          vec2 delta=tex-origin,metric=vec2(aspect,1.76);
          float distanceFromBlast=length(delta*metric);
          float crest=distanceFromBlast-(.035+progress*.64);
          float wave=crest*26.;
          float amplitude=exp(-wave*wave)*(1.-progress)*smoothstep(0.,.065,progress);
          vec2 offset=normalize(delta+vec2(.00001))*sin(crest*93.)*.014*amplitude;
          vec4 image=texture2D(frame,clamp(tex+offset,0.,1.));
          gl_FragColor=vec4(image.rgb+vec3(.055,.105,.022)*amplitude,image.a);
        }`
    });
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),material);
    this.quad.frustumCulled=false;
    this.scene.add(this.quad);
  }
  render(renderer,position,progress){
    renderer.getDrawingBufferSize(this.size);
    const {x:width,y:height}=this.size;
    if(!this.texture||this.texture.image.width!==width||this.texture.image.height!==height){
      this.texture?.dispose();
      this.texture=new T.FramebufferTexture(width,height);
      this.texture.minFilter=this.texture.magFilter=T.LinearFilter;
    }
    const uniforms=this.quad.material.uniforms;
    uniforms.frame.value=this.texture;
    uniforms.origin.value.set((position.x+1)/2,(position.y+1)/2);
    uniforms.aspect.value=width/Math.max(1,height);
    uniforms.progress.value=progress;
    renderer.copyFramebufferToTexture(this.texture);
    const autoClear=renderer.autoClear;
    try{
      renderer.autoClear=false;
      renderer.render(this.scene,this.camera);
    }finally{renderer.autoClear=autoClear;}
  }
  dispose(){
    this.texture?.dispose();
    this.quad.material.dispose();
    this.quad.geometry.dispose();
  }
}

export class ThreepeaterVFX{
  constructor(world){
    this.world=world;
    this.entries=new Map();
    this.emitters=new Map();
    this.cracks=new Map();
    this.cylinder=new T.CylinderGeometry(1,1,1,10,1,true);
    this.sphere=new T.IcosahedronGeometry(1,1);
    this.dummy=new T.Object3D();
    this.tint=new T.Color();
    this.beads=new T.InstancedMesh(this.sphere,new T.MeshBasicMaterial({color:0xffffff,toneMapped:false}),1500);
    this.beads.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.beads.count=0;
    this.beads.frustumCulled=false;
    world.scene.add(this.beads);
    this.shade=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{shade:{value:0}},
      transparent:true,depthWrite:false,depthTest:false,toneMapped:false,
      vertexShader:'varying vec2 screenUV; void main(){screenUV=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`varying vec2 screenUV; uniform float shade;
        void main(){float edge=smoothstep(.13,.72,distance(screenUV,vec2(.5)));
        gl_FragColor=vec4(.012,.038,.023,shade*(.50+edge*.50));}`
    }));
    this.shade.visible=false;
    this.shade.frustumCulled=false;
    this.shade.renderOrder=5;
    world.scene.add(this.shade);
  }
  get glowing(){return this.entries.size>0;}
  muzzle(unit,head){
    return this.world.actors.shotSocket(unit.id,THREEPEATER,unit.direction,head)??
      v(unit.x+.27*unit.direction,1.05-.23*head,laneZ(unit.lane)+head*.23);
  }
  event(event){
    if(event.type==='threepeaterImpact'&&event.star>=4)this.cracks.set(event.id,event);
  }
  bead(position,length,size,color,direction=Y,brightness=1){
    const i=this.beads.count;
    if(i>=this.beads.instanceMatrix.count)return;
    this.dummy.position.copy(position);
    this.dummy.scale.set(size,length,size);
    this.dummy.quaternion.setFromUnitVectors(Y,direction);
    this.dummy.updateMatrix();
    this.beads.setMatrixAt(i,this.dummy.matrix);
    this.beads.setColorAt(i,this.tint.setHex(color).multiplyScalar(brightness));
    this.beads.count++;
  }
  shotPosition(shot,time,origin){
    if(shot.style==='cross'){
      const p=clamp(time/shot.decay,0,1);
      return v(lerp(origin.x,shot.mergeX,p),lerp(origin.y,.79,p),lerp(origin.z,laneZ(shot.mergeLane),p));
    }
    const p=ease(time/.19);
    return v(shot.startX+time*shot.speed*shot.direction+(origin.x-shot.startX)*(1-p),
      lerp(origin.y,.76,p),lerp(origin.z,shot.z,p));
  }
  drawShots(b,reduced){
    const live=new Set();
    for(const shot of b.projectiles){
      if(shot.mode!=='threepeater')continue;
      live.add(shot.id);
      if(!this.emitters.has(shot.id)){
        const unit={id:shot.source,x:shot.startX,lane:shot.startLane,direction:shot.direction};
        this.emitters.set(shot.id,shot.style==='fusion'?v(shot.startX,.79,shot.z):this.muzzle(unit,shot.head));
      }
      const origin=this.emitters.get(shot.id);
      const position=this.shotPosition(shot,shot.t,origin);
      const ahead=this.shotPosition(shot,shot.t+.012,origin);
      const dir=ahead.sub(position).normalize();
      const size=shot.style==='fusion'?.28:shot.style==='cross'?.104:.092;
      this.bead(position,size*1.45,size,shot.color,dir,1.34);
      for(let j=1;j<=(reduced?2:6);j++){
        const time=shot.t-j*.012;
        if(time<0)break;
        const fade=(1-j/7);
        this.bead(this.shotPosition(shot,time,origin),size*(.8+fade*.48),size*(.25+fade*.55),shot.color,dir,.38+fade*.5);
      }
    }
    for(const id of this.emitters.keys())if(!live.has(id))this.emitters.delete(id);
  }
  charge(view,unit,cast,spec,age){
    const p=ease(age/spec.charge);
    for(const head of HEADS){
      const position=this.muzzle(unit,head);
      const color=spec.elements?.[head+1].color??(cast.star===5?[MINT,GOLD,GREEN][head+1]:GREEN);
      view.core(position,color,.025+p*(cast.star>=4?.19:.086),.32+p*.68);
      if(cast.star>=3)for(let i=0;i<7;i++){
        const angle=i*TAU/7+age*8,dist=(1-p*.62)*(.20+i*.014);
        this.bead(v(position.x+Math.cos(angle)*dist,position.y+Math.sin(angle)*dist,position.z+(i%2)*.10),
          .027,.014,color,Y,.68+p*.32);
      }
    }
  }
  drill(view,unit,cast,spec,age,reduced){
    const elapsed=age-spec.charge,front=threepeaterDrillFront(cast,spec,age);
    const span=Math.max(.08,Math.abs(front-cast.x));
    const start=cast.x+cast.direction*.10,steps=reduced?26:56;
    const angle=elapsed*TAU*spec.turnsPerSecond;
    for(const head of HEADS){
      const mouth=this.muzzle(unit,head);
      const points=Array.from({length:steps+1},(_,i)=>{
        const t=i/steps,rx=angle+head*TAU/3-t*TAU*2.2;
        const radius=Math.pow(Math.sin(Math.PI*t),.56)*1.05;
        const point=v(lerp(start,front,t),.82+Math.sin(rx)*radius*.52,laneZ(cast.lane)+Math.cos(rx)*radius);
        return mouth.clone().lerp(point,ease(t/.16));
      });
      view.line(points,head===0?GOLD:GREEN,.96);
      if(span>.30)view.beam(mouth,points[Math.round(steps*.14)],.041,head===0?GOLD:GREEN,elapsed,.58);
      for(let i=2;i<points.length;i+=reduced?7:4)this.bead(points[i],.055,.028,i%3?GREEN:GOLD,Y,.9);
    }
    view.beam(v(start,.82,laneZ(cast.lane)),v(front,.82,laneZ(cast.lane)),.10+Math.sin(angle)*.029,GREEN,elapsed,.58);
    view.core(v(front,.82,laneZ(cast.lane)),GOLD,.16+.05*Math.sin(angle));
    for(let i=0;i<3;i++){
      const p=(elapsed*1.55+i/3)%1;
      const x=start+cast.direction*p*span;
      view.circle(v(x,.12,laneZ(cast.lane)),.33+p*.55,MINT,(1-p)*.55);
      if(!reduced)view.line(Array.from({length:7},(_,j)=>v(
        x+j*.15*cast.direction,.20+((j+i)%2)*.21,laneZ(cast.lane)+(unitRandom(j+Math.floor(age*23)+20*i)-.5)*2.35)),GREEN,.63);
    }
  }
  starCannon(view,unit,cast,spec,age,reduced){
    const lane=cast.lane,z=laneZ(lane),sweepAt=spec.charge+spec.fusion,finaleAt=sweepAt+spec.sweep;
    const recover=ease((age-finaleAt)/(spec.duration-finaleAt));
    const strength=ease(age/.56)*(1-recover);
    this.shadePower=Math.max(this.shadePower,strength*.43);
    const root=v(cast.x,.13,z),crown=v(cast.x,2.03,z),apex=v(centerX,2.46,z);
    for(let i=0;i<3;i++)view.circle(root,(.65+i*.27)*(.70+strength*.43),i===1?GOLD:MINT,strength*(.86-i*.19));
    const sigil=Array.from({length:7},(_,i)=>{
      const angle=TAU*i/6+age*.64,rad=i%2===0?1.15:.58;
      return v(root.x+Math.cos(angle)*rad,.15,z+Math.sin(angle)*rad);
    });
    view.line(sigil,GOLD,strength*.79);
    const flightTime=spec.launchLead,launchAt=threepeaterCoreLaunch(spec);
    if(age<launchAt){
      const orbit=clamp((age-spec.charge)/(spec.fusion-flightTime),0,1);
      const around=(head,p)=>{
        const angle=-p*TAU*2+head*TAU/3,span=.91*(1-ease((p-.71)/.29));
        return v(crown.x+Math.cos(angle)*span,crown.y+Math.sin(angle*2)*span*.23,crown.z+Math.sin(angle)*span*.75);
      };
      for(const head of HEADS){
        const mouth=this.muzzle(unit,head);
        const position=mouth.lerp(around(head,orbit),ease(orbit/.17));
        if(age>=spec.charge)view.core(position,[MINT,GOLD,GREEN][head+1],.17+orbit*.10);
        if(orbit>0)view.line(Array.from({length:24},(_,i)=>around(head,Math.max(0,orbit-(1-i/23)*.24))),
          [MINT,GOLD,GREEN][head+1],.66);
      }
      if(orbit>.73)view.core(crown,GOLD,.13+ease((orbit-.73)/.27)*.39,.90);
      if(!reduced)for(let i=0;i<52;i++){
        const k=(i*.137+age*(.51+unitRandom(i)*.27))%1;
        const angle=i*2.4+age*1.1;
        const radius=(1-k)*(1.2+unitRandom(i+72)*2.4);
        this.bead(v(crown.x+Math.cos(angle)*radius,crown.y+Math.sin(i*7)*radius*.40,crown.z+Math.sin(angle)*radius),
          .039,.022,i%3===0?GOLD:GREEN,Y,k*.77+.15);
      }
      return;
    }
    const arc=new T.CubicBezierCurve3(crown,v(cast.x+cast.direction*.54,2.91,z),v(apex.x-cast.direction*.52,2.90,z),apex);
    if(age<sweepAt){
      const travel=ease((age-launchAt)/flightTime);
      view.core(arc.getPoint(travel),GOLD,.41);
      view.line(Array.from({length:24},(_,i)=>arc.getPoint(travel*i/23)),GREEN,.68);
      return;
    }
    const sweep=threepeaterSweepAt(spec,age),spread=threepeaterSpread(sweep);
    if(age<finaleAt){
      const origin=apex,formation=.28+ease(sweep/.09)*.72;
      const vertices=[v(origin.x,origin.y+.39*formation,origin.z),
        v(origin.x-.75*formation,origin.y-.21,origin.z+.63*formation),
        v(origin.x+.75*formation,origin.y-.21,origin.z-.63*formation)];
      view.line([...vertices,vertices[0]],GOLD,.85);
      for(const [i,vertex] of vertices.entries()){
        const head=HEADS[i];
        if(lane+head<0||lane+head>=RULES.lanes)continue;
        const row=lane+head*spread, y=.67+(head===0?.03:0);
        const left=v(threepeaterEdge(-1),y,laneZ(row)),right=v(threepeaterEdge(1),y,laneZ(row));
        const focus=v(origin.x,y,laneZ(row));
        view.core(vertex,i===1?GOLD:GREEN,.10+spread*.049,spread*.80+.18);
        view.beam(vertex,focus,.09+spread*.052,MINT,age,.74);
        if(i!==1||spread>.10)view.beam(left,right,.085+spread*.10,i===1?GOLD:MINT,age,.42+spread*.39);
        if(!reduced)for(let j=0;j<12;j++){
          const p=(age*.94+j/12)%1,x=lerp(left.x,right.x,p);
          this.bead(v(x,y+.09*Math.cos(age*21+j),focus.z+.13*Math.sin(age*10+j)),.045,.024,i===1?GOLD:GREEN,Y,.99);
        }
      }
      view.beam(v(threepeaterEdge(-1),.70,z),v(threepeaterEdge(1),.70,z),.10+(1-spread)*.29,GOLD,age,.53+(1-spread)*.44);
      return;
    }
    const collapse=clamp((age-finaleAt)/spec.collapse,0,1);
    if(collapse<1){
      const focus=v(centerX,.72,z);
      view.core(focus,GOLD,.44-collapse*.31,1);
      for(let i=0;i<3;i++)view.circle(v(centerX,.17+i*.10,z),(.95+i*.64)*(1-collapse)+.12,GREEN,.86,.83);
      return;
    }
    const expand=ease((age-finaleAt-spec.collapse)/(spec.duration-finaleAt-spec.collapse)),p=1-expand;
    if(!reduced&&expand>.02&&expand<.9&&(!this.wave||this.wave.progress>expand)){
      this.wave={x:centerX,z,progress:expand};
    }
    for(let i=0;i<3;i++)view.circle(v(centerX,.15+i*.019,z),.24+expand*(7+i*.44),i===1?GOLD:MINT,p*.94,.43);
    if(!reduced&&expand>.02){
      const ripples=Array.from({length:57},(_,i)=>{
        const angle=i/56*TAU,radius=.33+expand*7.7+Math.sin(angle*11-age*38)*.22;
        return v(centerX+Math.cos(angle)*radius,.24+Math.sin(angle*7+age*19)*.08,z+Math.sin(angle)*radius*.40);
      });
      view.line(ripples,GOLD,p*.69);
    }
    for(let i=0;i<(reduced?19:74);i++){
      const angle=i*2.39996,ran=unitRandom(i),dist=(.2+expand*5.2)*(.32+ran*.68);
      const point=v(centerX+Math.cos(angle)*dist,.13+Math.sin(expand*Math.PI)*ran*1.85,
        z+Math.sin(angle)*Math.min(1.66,dist*.54));
      this.bead(point,.028+p*.083,.025+p*.032,i%3===0?GOLD:GREEN,Y,p);
    }
    for(const head of HEADS){
      const mouth=this.muzzle(unit,head);
      for(let i=0;i<4;i++){
        const rise=clamp(recover*1.8-i*.14,0,1);
        if(rise>0)view.core(mouth.clone().add(v(unit.direction*rise*.28,rise*.56,(i-1.5)*.035)),
          MINT,.039+rise*.045,(1-rise)*p*.47);
      }
    }
  }
  drawCracks(b,reduced){
    for(const [id,hit] of this.cracks){
      const fade=1-clamp((b.time-hit.at)/(hit.final?.33:.24),0,1);
      if(fade<=0){this.cracks.delete(id);continue;}
      const entry=this.world.actors.entries.get(id);
      const x=entry?.root.position.x??hit.x,z=entry?.root.position.z??laneZ(hit.lane);
      for(let i=0;i<(reduced?5:15);i++){
        const side=i%2?1:-1,r=i/15;
        const position=v(x+side*(.03+unitRandom(i+id)*.32),.26+r*.83,z+.14+unitRandom(i*2+id)*.22);
        this.bead(position,.07*fade,.011,hit.final?GOLD:GREEN,v(side*.85,.527,0).normalize(),fade);
      }
    }
  }
  update(b,reduced){
    const live=new Set();
    this.beads.count=0;
    this.shadePower=0;
    this.wave=null;
    this.drawShots(b,reduced);
    this.drawCracks(b,reduced);
    for(const unit of b.units??b.plants){
      const cast=unit.skill;
      if(unit.hp<=0||cast?.kind!==THREEPEATER)continue;
      live.add(unit.id);
      const spec=THREEPEATER_STARS[cast.star-1],age=b.time-cast.start;
      let view=this.entries.get(unit.id);
      if(!view){view=new CastVisual(this.world,this.cylinder,this.sphere);this.entries.set(unit.id,view);}
      view.reset();
      if(age<spec.charge)this.charge(view,unit,cast,spec,age);
      else if(cast.star===4)this.drill(view,unit,cast,spec,age,reduced);
      if(cast.star===5)this.starCannon(view,unit,cast,spec,age,reduced);
    }
    for(const [id,view] of this.entries)if(!live.has(id)){view.dispose();this.entries.delete(id);}
    this.shade.visible=this.shadePower>.001;
    this.shade.material.uniforms.shade.value=this.shadePower*(reduced?.5:1);
    this.beads.instanceMatrix.needsUpdate=true;
    if(this.beads.instanceColor)this.beads.instanceColor.needsUpdate=true;
  }
  renderWave(){
    if(!this.wave)return;
    const {x,z,progress}=this.wave;
    const point=v(x,.12,z).applyMatrix4(this.world.scene.matrixWorld).project(this.world.camera);
    this.refraction??=new WaveRefraction();
    this.refraction.render(this.world.renderer,point,progress);
  }
  clear(){
    for(const view of this.entries.values())view.dispose();
    this.entries.clear();
    this.emitters.clear();
    this.cracks.clear();
    this.beads.count=0;
    this.shade.visible=false;
    this.wave=null;
  }
  dispose(){
    this.clear();
    this.world.scene.remove(this.beads,this.shade);
    this.beads.dispose();
    this.beads.material.dispose();
    this.sphere.dispose();
    this.cylinder.dispose();
    this.shade.geometry.dispose();
    this.shade.material.dispose();
    this.refraction?.dispose();
  }
}
