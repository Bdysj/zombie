import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';
import {mireDepth} from './mire-zombie-skill.js';

const BOARD_WIDTH=RULES.cell*RULES.cols;
const BOARD_DEPTH=RULES.laneGap*RULES.lanes;
const BOARD_X=cellX((RULES.cols-1)/2);
const clamp=value=>Math.max(0,Math.min(1,value));
export const MIRE_WATERLINE=.106;

export function mireStruggle(unit,time,depth){
  const age=Math.max(0,time-unit.mireSink.start);
  const strength=clamp(age*7)*(1-depth*depth);
  const thrash=Math.sin(age*16+unit.id*.61);
  const counter=Math.sin(age*9+unit.id*1.23);
  return {sway:(thrash*.7+counter*.3)*strength,kick:Math.abs(thrash)*strength};
}

const vertexShader=`
  varying vec2 waterUV;
  void main(){
    waterUV=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
  }
`;

const fragmentShader=`
  varying vec2 waterUV;
  uniform vec2 sizeInWorld;
  uniform vec2 sourceUV;
  uniform float radius;
  uniform float fullness;
  uniform float opacity;
  uniform float phase;

  float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),
      mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0)),f.x),f.y);
  }

  void main(){
    vec2 offset=(waterUV-sourceUV)*sizeInWorld;
    float d=length(offset), bearing=atan(offset.y,offset.x+0.0001);
    float channel=sin(bearing*5.0+0.6)*0.24+sin(bearing*9.0)*0.11;
    float turbulent=noise(offset*1.32+vec2(phase*.18,-phase*.12))-.5;
    float edge=radius-d+channel+0.85*turbulent;
    float mask=mix(smoothstep(-.15,.13,edge),1.0,fullness);
    float wave=sin(d*8.0-phase*6.0+turbulent*6.0);
    float ripples=smoothstep(.64,1.0,wave)*(0.24+0.48*noise(offset*2.1));
    float streaks=smoothstep(.38,.83,noise(vec2(bearing*6.0,d*1.5-phase*.62)+turbulent));
    float rim=(1.0-smoothstep(0.0,.22,abs(edge)))*(1.0-fullness);
    vec3 blackMud=vec3(.008,.012,.010);
    vec3 reflected=vec3(.051,.072,.057);
    vec3 color=mix(blackMud,reflected,ripples*.55+streaks*.41+rim*.38);
    gl_FragColor=vec4(color,mask*opacity);
    #include <colorspace_fragment>
  }
`;

function water(width,depth,x,z,sourceX=x,sourceZ=z){
  const uniforms={
    sizeInWorld:{value:new T.Vector2(width,depth)},
    sourceUV:{value:new T.Vector2(.5+(sourceX-x)/width,.5-(sourceZ-z)/depth)},
    radius:{value:0},fullness:{value:0},opacity:{value:0},phase:{value:0}
  };
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,toneMapped:false});
  const mesh=new T.Mesh(new T.PlaneGeometry(width,depth).rotateX(-Math.PI/2),material);
  mesh.position.set(x,.103,z);
  mesh.renderOrder=-2;
  return mesh;
}

function gesture(){
  const arm=new T.Shape();
  arm.moveTo(-.08,.01);
  arm.lineTo(.08,.18);arm.lineTo(.22,.26);arm.lineTo(.23,.45);
  arm.lineTo(.19,.52);arm.lineTo(.19,.60);arm.lineTo(.231,.61);
  arm.lineTo(.26,.54);arm.lineTo(.27,.66);arm.lineTo(.30,.68);
  arm.lineTo(.33,.56);arm.lineTo(.35,.64);arm.lineTo(.38,.61);
  arm.lineTo(.38,.51);arm.lineTo(.32,.43);arm.lineTo(.29,.20);
  arm.lineTo(.12,.08);arm.lineTo(.05,-.05);
  arm.closePath();
  const mesh=new T.Mesh(new T.ShapeGeometry(arm),new T.MeshBasicMaterial({
    color:0x53664b,side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false
  }));
  mesh.renderOrder=5;
  return mesh;
}

export class MireVFX {
  constructor(world){
    this.world=world;
    this.entries=new Map();
    this.rippleMatrix=new T.Matrix4();
  }

  create(zone){
    const z=laneZ(zone.lane);
    const ground=zone.full?water(BOARD_WIDTH,BOARD_DEPTH,BOARD_X,0,zone.x,z):
      water(RULES.cell*(zone.cols+.3),RULES.laneGap*1.28,zone.x,z);
    this.world.scene.add(ground);
    const opening=zone.full?water(2.45,2.0,zone.x,z):null;
    const hand=zone.full?gesture():null;
    if(opening){opening.position.y=.106;opening.renderOrder=-1;this.world.scene.add(opening,hand);}
    const random=seededRandom(zone.id*137);
    const samples=Array.from({length:90},()=>[random(),random(),random()]);
    const particles=new T.Points(new T.BufferGeometry(),new T.PointsMaterial({
      color:0x587067,map:this.world.glow,size:.115,transparent:true,depthWrite:false,opacity:.72,toneMapped:false
    }));
    particles.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(samples.length*3),3)
      .setUsage(T.DynamicDrawUsage));
    particles.frustumCulled=false;
    this.world.scene.add(particles);
    const ripples=zone.full?new T.InstancedMesh(
      new T.RingGeometry(.84,1,32).rotateX(-Math.PI/2),
      new T.MeshBasicMaterial({color:0x91a89d,transparent:true,opacity:.34,depthWrite:false,toneMapped:false}),
      RULES.lanes*RULES.cols):null;
    if(ripples){
      ripples.count=0;
      ripples.frustumCulled=false;
      ripples.instanceMatrix.setUsage(T.DynamicDrawUsage);
      ripples.renderOrder=-1;
      this.world.scene.add(ripples);
    }
    const entry={ground,opening,hand,particles,samples,ripples};
    this.entries.set(zone.id,entry);
    return entry;
  }

  update(battle,reduced){
    const live=new Set();
    for(const zone of battle.mires??[]){
      live.add(zone.id);
      const entry=this.entries.get(zone.id)??this.create(zone);
      const elapsed=battle.time-zone.start;
      const spread=zone.full?clamp((battle.time-zone.spreadAt)/(zone.coveredAt-zone.spreadAt)):clamp(elapsed/.34);
      const fade=1-clamp((battle.time-zone.finishAt)/(zone.end-zone.finishAt));
      const z=laneZ(zone.lane);
      const farthest=Math.hypot(BOARD_WIDTH/2+Math.abs(zone.x-BOARD_X),BOARD_DEPTH/2+Math.abs(z));
      const reach=zone.full?Math.pow(spread,.81)*(farthest+.55):Math.pow(spread,.53)*(zone.cols*.48+.2);
      const fullness=zone.full?clamp(1-(1-spread)/.08):0;
      this.surface(entry.ground,reach,fullness,spread>0?.95*fade:0,elapsed,reduced);
      if(entry.opening){
        const down=clamp((battle.time-zone.dropAt)/(zone.spreadAt-zone.dropAt));
        const available=battle.time>=zone.dropAt;
        this.surface(entry.opening,.17+down*.74,0,available ? .95*fade : 0,elapsed,reduced);
        const caster=battle.units.find(unit=>unit.id===zone.source);
        const hand=entry.hand;
        hand.visible=Boolean(caster&&battle.time<zone.dropAt);
        if(hand.visible){
          const lift=clamp(elapsed/(zone.dropAt-zone.start));
          hand.position.set(zone.x,.73,z+.05);
          hand.quaternion.copy(this.world.camera.quaternion);
          hand.scale.set(caster.direction,Math.max(.17,lift),1);
          hand.material.opacity=Math.min(1,lift*5);
        }
      }
      this.moveParticles(entry,zone,battle,spread,reach,fade,reduced);
    }
    for(const id of this.entries.keys())if(!live.has(id))this.remove(id);
  }

  surface(mesh,radius,fullness,opacity,time,reduced){
    mesh.visible=opacity>0;
    const uniforms=mesh.material.uniforms;
    uniforms.radius.value=radius;
    uniforms.fullness.value=fullness;
    uniforms.opacity.value=opacity;
    uniforms.phase.value=reduced?0:time;
  }

  moveParticles(entry,zone,battle,spread,reach,fade,reduced){
    const {particles,samples,ripples}=entry;
    if(ripples)ripples.count=0;
    const victims=battle.units.filter(unit=>unit.hp>0&&unit.mireSink?.id===zone.id&&mireDepth(unit,battle.time)<1);
    const struggling=zone.full&&battle.time>=zone.coveredAt;
    const opening=spread>0||(zone.full&&battle.time>=zone.dropAt);
    particles.visible=!reduced&&(struggling?victims.length>0:opening);
    if(!particles.visible)return;
    const splashes=victims.map(unit=>({unit,...(struggling?mireStruggle(unit,battle.time,mireDepth(unit,battle.time)):null)}));
    if(ripples&&struggling){
      const matrix=this.rippleMatrix;
      const count=Math.min(splashes.length,ripples.instanceMatrix.count);
      for(let i=0;i<count;i++){
        const {unit,kick,sway}=splashes[i];
        const age=battle.time-unit.mireSink.start;
        const radius=.23+.53*((age*1.45+unit.id*.19)%1)+kick*.17;
        matrix.makeScale(radius,1,radius*.72);
        matrix.setPosition(unit.x+sway*.09,MIRE_WATERLINE+.010,laneZ(unit.lane));
        ripples.setMatrixAt(i,matrix);
      }
      ripples.count=count;
      ripples.instanceMatrix.needsUpdate=true;
    }
    const positions=particles.geometry.attributes.position;
    const count=zone.full?90:22;
    particles.geometry.setDrawRange(0,count);
    particles.material.opacity=.7*fade;
    for(let i=0;i<count;i++){
      const [a,r,offset]=samples[i];
      const angle=a*Math.PI*2, t=(battle.time*(.75+r*.55)+offset)%1;
      const splash=splashes.length&&spread>=1?splashes[i%splashes.length]:null;
      const caught=splash?.unit;
      const d=caught ? .15+t*(.5+(splash.kick??0)*.4) : Math.max(.45,reach)*(.57+.46*r);
      const x=(caught?.x??zone.x)+Math.cos(angle)*d+(splash?.sway??0)*.1;
      const z=laneZ(caught?.lane??zone.lane)+Math.sin(angle)*d;
      const onBoard=Math.abs(x-BOARD_X)<=BOARD_WIDTH/2&&Math.abs(z)<=BOARD_DEPTH/2;
      positions.setXYZ(i,x,onBoard?.115+Math.sin(t*Math.PI)*(.1+r*.43+(splash?.kick??0)*.34):-3,z);
    }
    positions.needsUpdate=true;
  }

  remove(id){
    const entry=this.entries.get(id);
    for(const mesh of [entry.ground,entry.opening,entry.hand,entry.particles,entry.ripples].filter(Boolean)){
      this.world.scene.remove(mesh);
      if(mesh.isInstancedMesh)mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.entries.delete(id);
  }

  clear(){for(const id of this.entries.keys())this.remove(id);}
}
