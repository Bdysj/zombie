import * as T from './three.js';
import {GATLING,gatlingProgress,gatlingRoundPosition} from './gatling-skill.js';
import {RULES,cellX,laneZ} from './config.js';
import {makeGlow,ring} from './visuals.js';
import {statusOf} from './statuses.js';

const TAU=Math.PI*2,CYAN=0x64f6ff,WHITE=0xdffffb;
const light=(color,opacity=1)=>new T.MeshBasicMaterial({color,opacity,transparent:true,depthWrite:false,
  toneMapped:false,side:T.DoubleSide,blending:T.AdditiveBlending,forceSinglePass:true});

function energyShader(fragment,uniforms){
  return new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,forceSinglePass:true,
    blending:T.AdditiveBlending,vertexShader:`varying vec2 path;void main(){path=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 path;uniform float progress,alpha;void main(){${fragment}}`});
}

function dispose(root,shared){
  root.removeFromParent();
  root.traverse(node=>{if(node.geometry!==shared)node.geometry?.dispose();node.material?.dispose();if(node.isInstancedMesh)node.dispose();});
}

export class GatlingVFX{
  mouths=new Map();
  fields=new Map();
  spinOrigins=new Map();
  dummy=new T.Object3D();

  constructor(world){
    this.world=world;
    this.roundShape=new T.IcosahedronGeometry(1,1);
    this.spin=this.roundPool(550,0xe9ff9c);
    world.scene.add(this.spin.root);
  }

  roundPool(length,color=WHITE){
    const root=new T.Group();
    const material=light(color,.92);
    material.blending=T.NormalBlending;
    const core=new T.InstancedMesh(this.roundShape,material,length);
    const halo=new T.InstancedMesh(this.roundShape,light(color,.16),length);
    for(const node of [core,halo]){node.frustumCulled=false;node.count=0;root.add(node);}
    return {root,core,halo};
  }

  drawRound(pool,index,point,size,tail,yaw,pitch=0){
    this.dummy.position.set(point.x,point.y,point.z);
    this.dummy.rotation.set(0,yaw,pitch,'YXZ');
    this.dummy.scale.set(tail,size,size);
    this.dummy.updateMatrix();
    pool.core.setMatrixAt(index,this.dummy.matrix);
    this.dummy.scale.multiplyScalar(1.75);
    this.dummy.updateMatrix();
    pool.halo.setMatrixAt(index,this.dummy.matrix);
  }

  count(pool,count){
    for(const node of [pool.core,pool.halo]){node.count=count;node.instanceMatrix.needsUpdate=true;}
  }

  createMouth(id){
    const root=new T.Group(),rotor=new T.Group();
    const lip=new T.Mesh(new T.TorusGeometry(.12,.012,7,26),light(CYAN,.86));
    root.add(rotor,lip);
    this.world.bloom.mark(lip);
    for(let i=0;i<4;i++){
      const nozzle=makeGlow(this.world.glow,i%2?CYAN:WHITE,.21,.83),angle=i*TAU/4;
      nozzle.position.set(Math.cos(angle)*.075,Math.sin(angle)*.075,.018);
      rotor.add(nozzle);
    }
    const flash=makeGlow(this.world.glow,WHITE,.61,.80);
    root.add(flash);
    this.world.bloom.mark(flash);
    this.world.scene.add(root);
    const mouth={root,rotor,lip,flash};
    this.mouths.set(id,mouth);
    return mouth;
  }

  socket(unit){
    return this.world.actors.mouthSocket(unit.id,GATLING)??new T.Vector3(unit.x+unit.direction*.33,.91,laneZ(unit.lane));
  }

  drawMouth(unit,field,time,reduced){
    const mouth=this.mouths.get(unit.id)??this.createMouth(unit.id);
    const loading=field&&time<=field.rounds.at(-1).start+.10;
    const spinning=unit.skill.mode==='spin';
    const age=time-unit.skill.start;
    mouth.root.visible=Boolean(loading||spinning);
    mouth.root.position.copy(this.socket(unit));
    mouth.root.quaternion.copy(this.world.camera.quaternion);
    mouth.rotor.rotation.z=age*(reduced?12:72);
    mouth.lip.material.color.setHex(spinning?0xe6ff8d:CYAN);
    const shot=loading?field.rounds.findLast(round=>round.start<=time)?.start:unit.skill.start+Math.floor(age*20)/20;
    const flash=shot===undefined?0:Math.exp(-Math.max(0,time-shot)*43);
    mouth.flash.material.opacity=flash*(spinning?.52:1);
    mouth.flash.scale.setScalar(.40+flash*(spinning?.36:.79));
  }

  makeField(field){
    const root=new T.Group(),pool=this.roundPool(field.rounds.length,0x9bfaff);
    const width=RULES.cols*RULES.cell,depth=field.rows.length*RULES.laneGap;
    const floor=new T.Mesh(new T.PlaneGeometry(width,depth),energyShader(`
      vec2 p=path-.5;
      float front=1.-smoothstep(.015,.13,abs(length(p*vec2(1.3,.87))-progress*.84));
      vec2 grid=abs(fract(path*vec2(28.,15.))-.5);
      float lines=smoothstep(.449,.495,max(grid.x,grid.y));
      float row=1.-smoothstep(.01,.07,abs(fract(path.y*${field.rows.length.toFixed(1)})-.5));
      float rim=smoothstep(.478,.499,max(abs(p.x),abs(p.y)));
      vec3 color=mix(vec3(.16,.31,.98),vec3(.53,1.,.96),clamp(front+rim*.75+row*.18,0.,1.));
      gl_FragColor=vec4(color,alpha*(rim*.72+front*.66+row*.22+lines*.22+.09));`,
    {progress:{value:0},alpha:{value:0}}));
    floor.rotation.x=-Math.PI/2;
    floor.position.set((cellX(0)+cellX(RULES.cols-1))/2,.114,laneZ((field.rows[0]+field.rows.at(-1))/2));
    const dial=new T.Group();
    const dialRing=ring(CYAN,1.06,.028),dialRim=ring(0x477eff,1.33,.016);
    const marks=[];
    for(let i=0;i<24;i++){
      const a=i*TAU/24,x=Math.cos(a),z=Math.sin(a),to=i%2?1.17:1.30;
      marks.push(new T.Vector3(x*1.06,.012,z*1.06),new T.Vector3(x*to,.012,z*to));
    }
    marks.push(new T.Vector3(-.54,.015,-.37),new T.Vector3(0,.015,0),new T.Vector3(.29,.015,-.76),new T.Vector3(0,.015,0));
    const hands=new T.LineSegments(new T.BufferGeometry().setFromPoints(marks),new T.LineBasicMaterial({color:WHITE,transparent:true,toneMapped:false}));
    dial.add(dialRing,dialRim,hands);
    dial.position.copy(floor.position).y=.155;
    const implosion=ring(0xbb99ff,1,.042),shock=ring(WHITE,1,.068),rim=ring(0x5e94ff,1,.052);
    const wave=new T.Mesh(new T.CylinderGeometry(1,1,1,72,1,true),energyShader(`
      float base=pow(max(0.,1.-path.y),1.65);
      float ripples=.55+.45*sin(path.x*155.+sin(path.x*84.)+path.y*18.);
      gl_FragColor=vec4(mix(vec3(.18,.29,1.),vec3(.68,1.,.96),base),alpha*base*(.4+ripples*.6));`,
    {progress:{value:0},alpha:{value:0}}));
    const bloom=makeGlow(this.world.glow,CYAN,2.5,.8),hot=makeGlow(this.world.glow,WHITE,1.7,.8);
    root.add(floor,dial,pool.root,implosion,wave,shock,rim,bloom,hot);
    for(const shape of [floor,dialRing,dialRim,pool.halo,implosion,wave,shock,rim,bloom,hot])this.world.bloom.mark(shape);
    this.world.scene.add(root);
    const entry={root,pool,origins:new Map(),floor,dial,dialRing,dialRim,hands,implosion,wave,shock,rim,bloom,hot};
    this.fields.set(field.id,entry);
    return entry;
  }

  drawField(e,field,time,mouth,reduced){
    const stopped=time>=field.freezeAt&&time<field.releaseAt;
    const volley=time>=field.releaseAt&&time<field.convergeAt;
    const converging=time>=field.convergeAt&&time<field.collapseAt;
    const blast=time>=field.collapseAt;
    const opening=gatlingProgress(time,field.freezeAt-.18,field.freezeAt+.15);
    const pull=gatlingProgress(time,field.convergeAt,field.collapseAt);
    const wave=gatlingProgress(time,field.collapseAt,field.end);
    e.floor.visible=opening>0&&!blast;
    e.floor.material.uniforms.progress.value=opening;
    e.floor.material.uniforms.alpha.value=stopped?.83:volley?.31:converging?.38*(1-pull):.34;
    e.dial.visible=stopped;
    e.dialRing.material.opacity=1;
    e.dialRim.material.opacity=.94;
    e.dial.scale.setScalar(.73+opening*.73);
    e.hands.material.opacity=.94;
    const x=field.impactX,z=laneZ(field.impactLane);
    e.pool.halo.material.opacity=converging?.12:volley?.16:.22;
    let count=0;
    if(!blast)for(const round of field.rounds){
      if(time+1e-8<round.start)continue;
      let origin=e.origins.get(round.id);
      if(!origin&&mouth&&time<round.arrive){
        const a=(round.start-field.start)*(reduced?12:72)+round.id*TAU/4;
        origin=new T.Vector3(Math.cos(a)*.076,Math.sin(a)*.076,.02)
          .applyQuaternion(mouth.root.quaternion).add(mouth.root.position);
        e.origins.set(round.id,origin);
      }
      const flying=time<round.arrive;
      const pos=gatlingRoundPosition(field,round,time,origin);
      let yaw=0,pitch=0;
      if(flying){
        const ahead=gatlingRoundPosition(field,round,time+.015,origin);
        yaw=-Math.atan2(ahead.z-pos.z,ahead.x-pos.x);
        pitch=Math.atan2(ahead.y-pos.y,Math.hypot(ahead.x-pos.x,ahead.z-pos.z));
      }
      if(volley&&Math.abs(pos.x)>8.55)continue;
      if(converging){
        const taper=(round.id*23%61)/60;
        // Fan the returning energy out along the border before pulling it into the center.
        const limit=7.65-taper*2.5;
        pos.x=T.MathUtils.clamp(pos.x,-limit,limit);
        const rx=pos.x-x,rz=pos.z-z+(taper-.5)*1.28,a=(reduced?.5:2.35)*pull;
        const remain=(1-pull)**1.55;
        pos.x=x+(rx*Math.cos(a)-rz*Math.sin(a))*remain;
        pos.z=z+(rx*Math.sin(a)+rz*Math.cos(a))*remain;
        pos.y=.70+(pos.y-.70+Math.sin(pull*Math.PI)*(.52+taper*.91))*remain;
        yaw=-Math.atan2(pos.z-z,pos.x-x);
      }
      this.drawRound(e.pool,count++,pos,stopped?.074:volley?.058:.067,volley?.42:converging?.24:flying?.27:.106,yaw,pitch);
    }
    this.count(e.pool,count);
    e.implosion.visible=converging;
    e.shock.visible=e.rim.visible=e.wave.visible=blast;
    e.bloom.visible=e.hot.visible=converging||blast;
    if(converging||blast){
      for(const node of [e.implosion,e.wave,e.shock,e.rim,e.bloom,e.hot])node.position.set(x,.16,z);
      e.implosion.scale.setScalar(3.9*(1-pull)**1.45+.12);
      e.implosion.material.opacity=.78+pull*.22;
      e.bloom.position.y=.67;e.hot.position.y=.79;
      e.bloom.scale.setScalar(blast?5.2*(1-wave)+.22:1.1+pull*2.4);
      e.hot.scale.setScalar(blast?2.5*(1-wave)+.1:.24+pull*.92);
      e.bloom.material.opacity=blast?(1-wave)**2*.99:.42+pull*.50;
      e.hot.material.opacity=blast?(1-wave)**3:pull;
      const radius=.18+4.7*(1-(1-wave)**2);
      e.shock.scale.setScalar(radius);
      e.rim.scale.setScalar(radius*.82);
      e.shock.material.opacity=(1-wave)**1.45;
      e.rim.material.opacity=(1-wave)**1.65*.92;
      const height=.32+.87*Math.sin(Math.PI*wave);
      e.wave.scale.set(radius,height,radius);
      e.wave.position.y=.13+height*.5;
      e.wave.material.uniforms.alpha.value=(1-wave)**1.50*(reduced?.48:.93);
    }
  }

  drawSpin(b){
    const active=new Set();let count=0;
    for(const shot of b.projectiles){
      if(shot.kind!==GATLING||shot.mode!=='radial'||count>=this.spin.core.instanceMatrix.count)continue;
      active.add(shot.id);
      let socket=this.spinOrigins.get(shot.id);
      if(!socket){
        const unit=b.units.find(u=>u.id===shot.source);
        socket=unit?this.socket(unit):new T.Vector3(shot.startX,.87,shot.startZ);
        this.spinOrigins.set(shot.id,socket);
      }
      const rest=Math.max(0,1-shot.t/.23),p={x:shot.x+(socket.x-shot.startX)*rest,
        y:T.MathUtils.lerp(.72,socket.y,rest),z:shot.z+(socket.z-shot.startZ)*rest};
      this.drawRound(this.spin,count++,p,.083,.25,-Math.atan2(shot.vz,shot.vx));
    }
    this.count(this.spin,count);
    for(const id of this.spinOrigins.keys())if(!active.has(id))this.spinOrigins.delete(id);
  }

  update(b,reduced){
    const mouths=new Set(),fields=new Set();
    for(const u of b.units){
      if(u.skill?.kind!==GATLING||!this.world.actors.entries.get(u.id)?.root.visible)continue;
      mouths.add(u.id);
      const field=b.gatlingFields?.find(zone=>zone.source===u.id);
      this.drawMouth(u,field,statusOf(u,'timeStop',b.time)?.started??b.time,reduced);
    }
    for(const field of b.gatlingFields??[]){
      fields.add(field.id);
      this.drawField(this.fields.get(field.id)??this.makeField(field),field,b.time,this.mouths.get(field.source),reduced);
    }
    this.drawSpin(b);
    for(const [id,mouth] of this.mouths)if(!mouths.has(id)){dispose(mouth.root);this.mouths.delete(id);}
    for(const [id,entry] of this.fields)if(!fields.has(id)){dispose(entry.root,this.roundShape);this.fields.delete(id);}
  }

  clear(){
    for(const {root} of this.mouths.values())dispose(root);
    for(const {root} of this.fields.values())dispose(root,this.roundShape);
    this.mouths.clear();this.fields.clear();this.spinOrigins.clear();this.count(this.spin,0);
  }

  dispose(){this.clear();dispose(this.spin.root,this.roundShape);this.roundShape.dispose();}
}
