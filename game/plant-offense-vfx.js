import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {PEA,SCAREDY,CATTAIL,GLASSJAW,OFFENSE_VERDICT,OFFENSE_SPECS,PEA_STORM,peaStormAngle,offenseOnHold} from './plant-offense.js';
import {TAU,luminous,StageScene,releaseStage,captureStageFragments,updateStageFragments,StageBursts} from './stage-effects.js';

const STYLES={
  [PEA]:{base:0x29492c,color:0x9fdd43,light:0xe3f6a0},
  [SCAREDY]:{base:0x302242,color:0xad73f8,light:0xd9ccff},
  [CATTAIL]:{base:0x163e48,color:0x6ddac8,light:0xb6fff2},
  [GLASSJAW]:{base:0x32443d,color:0xa9dcc0,light:0xdfffea}
};
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const dummy=new T.Object3D(),paint=new T.Color();
const clamp=T.MathUtils.clamp;
const ease=t=>T.MathUtils.smoothstep(t,0,1);
const phase=(t,from,to)=>clamp((t-from)/(to-from),0,1);
const center=V(cellX(3),.21,laneZ(4));
const point=(u,y=.2)=>V(u.x,y,laneZ(u.lane));
// Tip of the orange tail on the original 240×136 idle and attack frames.
const tailTip={
  idle:[[96,45],[100,45],[104,46],[106,47],[102,47],[98,47],[95,47],[90,48],[89,48],
    [85,49],[84,50],[84,51],[85,51],[85,50],[87,49],[89,48],[91,48],[93,46],[96,45]],
  attack:[[96,45],[101,48],[103,49],[105,49],[97,50],[91,53],[88,57],[81,60],[76,63],
    [82,56],[88,49],[96,44],[113,40],[130,38],[128,41],[126,44],[119,44],[111,46],
    [105,49],[103,49],[101,48],[96,45]]
};

function arc(a,b,{rise=.25,offset=.2,key=0}={}){
  return Array.from({length:13},(_,i)=>{
    const p=i/12,s=Math.sin(p*Math.PI);
    return a.clone().lerp(b,p).add(V(Math.sin(p*5+key)*s*offset,rise*s,Math.cos(p*6+key)*s*offset));
  });
}

function jawShape(){
  const front=new T.Shape();
  front.moveTo(-.65,0);front.quadraticCurveTo(-.53,.33,-.29,.42);front.quadraticCurveTo(.10,.56,.56,.29);
  front.lineTo(.74,.10);front.lineTo(.57,-.05);front.lineTo(.45,.10);front.lineTo(.30,-.10);
  front.lineTo(.15,.06);front.lineTo(-.03,-.12);front.lineTo(-.20,.04);front.lineTo(-.42,-.09);front.closePath();
  const geom=new T.ExtrudeGeometry(front,{depth:.10,bevelEnabled:true,bevelThickness:.035,bevelSize:.045,bevelSegments:1,curveSegments:5});
  geom.translate(.47,0,-.05);
  return geom;
}

class OffenseScene extends StageScene{
  eye(key,p,aim,t,size,blink,color){
    const node=this.use(key,()=>{
      const root=new T.Group();
      const shell=new T.Mesh(new T.SphereGeometry(1,16,9),luminous(0x4c2e7e,.48,T.NormalBlending));
      const iris=new T.Mesh(new T.TorusGeometry(.52,.13,6,22),luminous(color,.62));iris.position.z=.60;
      const pupil=new T.Mesh(new T.SphereGeometry(.34,11,8),luminous(0xded0ff,.69));pupil.position.z=.68;
      root.add(shell,iris,pupil);return root;
    });
    node.position.copy(p);node.scale.set(size,size*(.27+blink*.46),size*.67);
    node.quaternion.setFromUnitVectors(V(0,0,1),aim.clone().sub(p).normalize());
    node.children[1].rotation.z=t*.74;
  }
  buoy(key,p,t,size,color){
    const node=this.use(key,()=>{
      const root=new T.Group();
      const rim=new T.Mesh(new T.TorusGeometry(.44,.067,7,19),luminous(color,.59));rim.rotation.x=Math.PI/2;
      const lower=new T.Mesh(new T.ConeGeometry(.31,.47,6),luminous(0x469884,.66,T.NormalBlending));lower.rotation.z=Math.PI;lower.position.y=-.19;
      const gem=new T.Mesh(new T.OctahedronGeometry(.32),luminous(0x90decb,.68));gem.position.y=.23;
      root.add(rim,lower,gem);return root;
    });
    node.position.copy(p);node.scale.setScalar(size);node.rotation.set(.19*Math.sin(t*2),t*.71,.12*Math.cos(t*2.1));return node;
  }
  jaw(key,p,heading,size,clampJaw,alpha){
    const node=this.use(key,()=>{
      const body=new T.Group(),mechanism=new T.Group();
      const stem=new T.Mesh(new T.CylinderGeometry(.13,.26,.92,7),luminous(0x529a71,.7,T.NormalBlending));
      stem.position.y=-.48;stem.rotation.z=-.16;
      const hinge=new T.Mesh(new T.IcosahedronGeometry(.26,0),luminous(0x82cda1,.78,T.NormalBlending));
      for(let i=0;i<5;i++){
        const a=i*TAU/5,petal=new T.Mesh(new T.IcosahedronGeometry(.35,0),luminous(0x569a73,.63,T.NormalBlending));
        petal.scale.set(1.1,.4,.65);petal.position.set(Math.cos(a)*.25,-.16,Math.sin(a)*.22);petal.rotation.y=a;mechanism.add(petal);
      }
      const blade=jawShape(),upper=new T.Mesh(blade,luminous(0xc6f5e0,.63,T.NormalBlending)),
        lower=new T.Mesh(blade,luminous(0x7fcdb9,.56,T.NormalBlending));
      upper.position.y=.045;lower.scale.y=-1;lower.position.y=-.045;
      const outline=new T.EdgesGeometry(blade,34);
      const line=new T.LineBasicMaterial({color:0xa7dfbe,transparent:true,opacity:.55,depthWrite:false});
      upper.add(new T.LineSegments(outline,line));lower.add(new T.LineSegments(outline,line));
      mechanism.add(stem,hinge,upper,lower);body.add(mechanism);return body;
    });
    node.position.copy(p);node.rotation.y=heading;node.scale.setScalar(size);
    const [upper,lower]=node.children[0].children.slice(-2);
    upper.rotation.z=.018+.94*(1-clampJaw);lower.rotation.z=-.015-.79*(1-clampJaw);
    upper.material.opacity=alpha*.83;lower.material.opacity=alpha*.69;
  }
  reflection(key,actor,p,t,bias,alpha){
    if(!actor?.sprite.material.map)return;
    const sprite=actor.sprite;
    const node=this.use(key,()=>{
      const mesh=new T.Mesh(sprite.geometry.clone(),luminous(0xbbffdb,.22,T.NormalBlending));
      mesh.material.alphaTest=.045;
      return mesh;
    });
    node.material.map=sprite.material.map;node.material.opacity=alpha;
    node.geometry.attributes.uv.array.set(sprite.geometry.attributes.uv.array);
    node.geometry.attributes.uv.needsUpdate=true;
    node.position.copy(p).add(V(bias,.14+Math.sin(t*1.4)*.07,0));
    node.scale.copy(sprite.scale);node.quaternion.copy(sprite.quaternion);
  }
}

export class PlantOffenseVFX{
  scenes=new Map();
  hits=[];
  shards=[];
  constructor(world){
    this.world=world;this.bursts=new StageBursts(world);
    this.group=new T.Group();world.scene.add(this.group);
    this.bins=Object.fromEntries(Object.entries(STYLES).map(([kind,p])=>{
      const geom=kind===CATTAIL?new T.ConeGeometry(1,2,5):new T.IcosahedronGeometry(1,kind===PEA?1:0);
      if(kind===CATTAIL)geom.rotateZ(-Math.PI/2);
      const mesh=new T.InstancedMesh(geom,luminous(p.color,.86,T.NormalBlending),kind===PEA?1536:768);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.count=0;mesh.frustumCulled=false;this.group.add(mesh);
      return [kind,mesh];
    }));
  }
  get glowing(){return this.scenes.size>0||this.shards.length>0;}
  dim(b){
    let value=0;
    for(const u of b.units)if(u.skill?.offense&&u.skill.kind===SCAREDY&&u.skill.star===5){
      const age=b.time-u.skill.start;
      value=Math.max(value,.36*ease(age/.8)*(1-ease((age-5.3)/1.2)));
    }
    return value;
  }
  event(e){
    if(e.type===OFFENSE_VERDICT){
      const p=STYLES[e.kind];
      captureStageFragments(this.world,e,this.shards,this.bursts,{...p,crystal:e.kind===GLASSJAW,immediateShatter:true,
        accent:e.kind===CATTAIL?0x5cbccc:p.light,reduced:this.world.reduced,burstScale:e.kind===GLASSJAW?.96:.81});
    }else if(['plantOffenseBeat','plantOffenseImpact','plantOffenseGraze'].includes(e.type))this.hits.push(e);
  }
  scene(key){
    this.used.add(key);
    if(!this.scenes.has(key))this.scenes.set(key,new OffenseScene(this.world));
    return this.scenes.get(key);
  }
  origin(c){
    if(c.kind===PEA)return this.world.actors.mouthSocket(c.source,PEA,c.direction,1)??
      point(c,.70).add(V(c.direction*PEA_STORM.mouth));
    const actor=this.world.actors.entries.get(c.source),sprite=actor?.ghostKind===c.kind?actor.ghost:actor?.sprite;
    if(sprite?.visible){
      if(c.kind===CATTAIL){
        const frame=sprite.userData.spriteFrame;
        const [x,y]=tailTip[frame?.clip.endsWith('-attack')?'attack':'idle'][frame?.index]??tailTip.idle[0];
        return this.world.scene.worldToLocal(sprite.localToWorld(V(x/240-.5,1-y/136,0)));
      }
      return this.world.scene.worldToLocal(sprite.localToWorld(V(.13,.57,0)));
    }
    return point(c,.65);
  }
  particle(kind,at,scale,angle=0,shade=0xffffff,squash=1){
    const mesh=this.bins[kind];if(mesh.count>=mesh.instanceMatrix.count||scale<=.005)return;
    dummy.position.copy(at);dummy.rotation.set(angle*.23,angle,angle*.26);dummy.scale.set(scale*squash,scale,scale);
    dummy.updateMatrix();mesh.setMatrixAt(mesh.count,dummy.matrix);mesh.setColorAt(mesh.count++,paint.setHex(shade));
  }
  shot(stage,s){
    const cast={kind:s.kind,source:s.source,direction:s.direction,x:s.startX,lane:s.startLane};
    const origin=this.origin(cast),age=Math.max(0,s.t),p=phase(age,0,s.life);
    const thorn=s.kind===CATTAIL,style=STYLES[s.kind];
    const crossing=s.style==='returnThorn'?(p<=.49?p/.49:(p-.49)/.51):p;
    const at=V(s.x,thorn?.61+Math.sin(crossing*Math.PI)*.46+(s.airborne?.64:0):
      .66+(s.kind===SCAREDY?Math.sin(age*21)*.079:0),s.z);
    const travel=Math.hypot(s.x-s.startX,s.z-s.startZ);
    const fromMuzzle=thorn?(s.style==='returnThorn'&&p>.49?0:1-crossing):Math.max(0,1-travel/.58);
    if(!s.joined){
      at.y+=Math.max(0,1-age/.12)*(origin.y-.62);
      at.x+=(origin.x-s.startX)*fromMuzzle;
      at.z+=(origin.z-s.startZ)*fromMuzzle;
    }
    const r=s.style==='railEnd'?.34:s.style==='auger'?.24:s.style==='heavy'?.155:thorn?.088:.105;
    const dx=at.x-(stage.last?.x??origin.x),dz=at.z-(stage.last?.z??origin.z);
    this.particle(s.kind,at,r,thorn?-Math.atan2(dz,dx):age*10,0xffffff,thorn?2.7:1.18);
    const tail=at.clone().add(V(thorn?-dx*5:-s.direction*.52,-.055,thorn?-dz*5:0));
    stage.ribbon('trail',arc(tail,at,{rise:.045,offset:.025}),age,style.light,.56,r*.46);
    if(s.style==='auger'||s.style==='rail')stage.orbit('spin',at,r*1.5,r*.78,age*6,style.light,.51);
    if(s.style==='railEnd'){
      stage.orbit('pressure',at,.45+age*.33,.30,age*6,style.light,.41);
      for(const side of [-1,1]){
        const p=at.clone().add(V(-s.direction*(.32+age),-.20,side*(.38+age*1.34)));
        stage.ribbon('airflow'+side,arc(at,p,{rise:.05,offset:.15,key:side}),age,style.light,.49,.072);
      }
    }
    // The last rendered point belongs to the local renderer, not the multiplayer snapshot.
    stage.last=at;
  }
  small(stage,c,t,density){
    const s=OFFENSE_SPECS[c.kind].stars[c.star-1],palette=STYLES[c.kind],origin=this.origin(c);
    const exit=ease(t/.42)*(1-ease((t-s.duration+.4)/.4));
    const aim=point(c.aim,.52),ground=point(c);
    stage.field('castGround',ground,c.star===4?4.8:1.3,c.star>=3?2.1:.78,t,palette.color,exit*.33);
    if(c.kind===PEA){
      if(c.star<3)return;
      const length=Math.min(6.4,Math.abs((c.direction>0?RULES.spawnX:RULES.defenseX)-c.x));
      for(const sign of [-1,1]){
        const a=origin.clone().add(V(0,-.32,sign*.26)),b=a.clone().add(V(length*c.direction,0,0)).lerp(a,c.star===4?1-exit:.25);
        stage.ribbon('rail'+sign,arc(a,b,{rise:.12,offset:.19,key:sign}),t,palette.color,exit*.56,c.star===4?.059:.032);
      }
    }else if(c.kind===SCAREDY){
      if(c.star===2){
        stage.orbit('thornRim',ground.clone().setY(.27),.95*exit,.21,t,palette.light,exit*.38);
        for(let i=0;i<8;i++){
          const a=i*TAU/8,l=ground.clone().add(V(Math.cos(a)*.42,.15,Math.sin(a)*.42));
          stage.beam('quill'+i,l,l.clone().add(V(Math.cos(a)*.58*exit,.23*exit,Math.sin(a)*.60*exit)),.051,t,palette.color,.4*exit);
        }
      }
      if(c.star>=3)for(let i=0;i<(c.star===4?6:3);i++){
        const p=V(c.x+c.direction*(c.star===4?1+i%2*2.1:1.6),.31+exit*.49,laneZ(c.lane+(i%3)-1));
        stage.eye('watch'+i,p,aim,t,.35*exit,.53+.4*Math.sin(t*5+i)**2,palette.color);
        stage.beam('watchRay'+i,p,aim,.08,t,palette.color,exit*.29);
      }
    }else if(c.kind===CATTAIL){
      const count=c.star===4?6:c.star===3?3:0;
      for(let i=0;i<count;i++){
        const a=i*TAU/count+(c.star===4?t*.94:0),rad=c.star===4?2.46:1.12;
        const p=aim.clone().add(V(Math.cos(a)*rad,.16+i%2*.48,Math.sin(a)*rad*.78));
        stage.buoy('sensor'+i,p,t+i,exit*.64,palette.color);
        stage.ribbon('sonar'+i,arc(p,aim,{rise:.49+i%2*.45,offset:.48,key:i}),t,palette.light,exit*.31,.039);
      }
      stage.orbit('ripple',ground,exit*(c.star===4?2.7:1.21),.014,t,palette.color,.48*exit);
    }else{
      const count=c.star===4?6:c.star>=2?2:1;
      for(let i=0;i<count;i++){
        const p=count===6?V(c.x+c.direction*(1.24+(i%2)*2.1),.88,laneZ(c.lane+(i%3)-1)):aim.clone().setY(.91+i*.16);
        const beat=s.beats[Math.min(i,s.beats.length-1)].at;
        const snap=ease((t-beat+.14)/.14)*(1-ease((t-beat)/.25));
        stage.jaw('shear'+i,p,c.direction<0?Math.PI:0,exit*(c.star===4?.69:.61),snap,exit*.63);
      }
    }
    if(density>.5&&c.star===4)this.particle(c.kind,aim.clone().add(V(0,Math.sin(t*3)*.31,0)),.11*exit,t);
  }
  peaStorm(stage,c,t,s,palette,density){
    const origin=this.origin(c),wind=ease(t/.8),hold=phase(t,2.8,4.7),close=phase(t,s.resume,s.verdict);
    const hot=t>=s.resume&&t<=s.verdict+.09;
    const tail=1-ease(phase(t,s.verdict,s.duration));
    stage.orbit('seedRing',origin,wind*(.56+hold*.34),.32,t,palette.color,.46*tail);
    for(let i=0;i<3;i++){
      const a=i*TAU/3+t*4,p=origin.clone().add(V(Math.cos(a)*wind*.43,.16+Math.sin(a)*.26,Math.sin(a)*.43));
      stage.orb('seed'+i,p,.068+wind*.056,t+i,palette.light,.84*tail);
    }
    const {first,interval,rounds,life,perRound,speed}=PEA_STORM;
    if(t>=first&&t<4.7)for(let n=0;n<rounds;n++){
      const age=t-(first+n*interval);
      if(age<0||age>life)continue;
      const anchors=stage.stormMuzzles??=[];
      const muzzle=anchors[n]??=origin.clone();
      for(let i=0;i<perRound;i++){
        const a=peaStormAngle(n,i),vx=Math.cos(a),vz=Math.sin(a);
        const p=muzzle.clone().add(V(vx*age*speed,.05+Math.sin(age*12+i)*.12,vz*age*speed));
        if(Math.abs(p.x)>7.5||Math.abs(p.z)>5.5)continue;
        this.particle(PEA,p,.056*(1-age*.52),a,palette.light,1.35);
        if(density>.55&&i%2===0)this.particle(PEA,p.add(V(-vx*.16,0,-vz*.16)),.024,a,palette.color,1.63);
      }
    }
    for(const m of c.rite.targets){
      const p=point(m,m.airborne?1.15:.74),a=phase(t,2.4,4.7);
      if(t<s.verdict){
        stage.orbit('seedOrbit'+m.id,p,.55-a*.16,.27,t+m.id,palette.light,(.28+a*.35)*(1-close*.6));
        if(hold>0)stage.trace('recall'+m.id,arc(p,origin,{rise:.52,offset:.5*(1-hold),key:m.id}),hold,t,palette.color,.36*(1-close),.043,.48);
      }
      if(hot){
        const glow=1-phase(t,s.verdict,s.verdict+.09),start=stage.finisherMuzzle??=origin.clone();
        const tip=stage.trace('finalLine'+m.id,arc(start,p,{rise:.32,offset:.33,key:m.id}),close,t,palette.light,.71*glow,.061,.61);
        this.particle(PEA,tip,.14*glow,close*14,palette.light,1.5);
      }
    }
  }
  watchNight(stage,c,t,s,palette,density){
    const lift=ease(phase(t,.8,2.1)),sweep=phase(t,2.1,3.7),fold=ease(phase(t,3.7,4.7)),close=phase(t,s.resume,s.verdict);
    const tail=1-ease(phase(t,s.verdict,s.duration)),outline=Math.max(.25,lift);
    const marks=c.rite.targets;
    for(let i=0;i<8&&lift>.005;i++){
      const a=i*TAU/8+t*.22,p=V(Math.cos(a)*5.9,.48+lift*(i%3*.29+.37),Math.sin(a)*3.55+.18);
      const m=marks[i%marks.length],aim=point(m,m.airborne?1.17:.77);
      stage.eye('eye'+i,p,aim,t,(.35+lift*.44)*tail,.93-fold*.63+close*.43,palette.color);
      if(sweep>.01&&t<s.verdict){
        stage.beam('sweep'+i,p,aim,.20-fold*.14,t,palette.color,(.29+sweep*.12)*(1-fold*.3));
        if(density>.5)stage.halo('eyelight'+i,p,.49,palette.light,.25*tail);
      }
    }
    for(const m of marks){
      const p=point(m,m.airborne?1.12:.72);
      if(t<=s.verdict+.07){
        stage.orbit('outline'+m.id,p,.53-fold*.17-close*.10,.45,t,palette.light,outline*.42);
        if(t>=2.1)for(const side of [-1,1]){
          const end=p.clone().add(V(side*(.97-fold*.50),.23,side*.24));
          const path=arc(end,p,{rise:.16,offset:.18,key:side});
          if(t<s.resume)stage.ribbon('thread'+m.id+side,path,t,palette.color,.26-fold*.08,.029);
          else{
            const head=stage.trace('thread'+m.id+side,path,close,t,palette.light,.69*(1-phase(t,s.verdict,s.verdict+.07)),.043,.66);
            this.particle(SCAREDY,head,.062,side*t*6,palette.light);
          }
        }
      }
    }
  }
  waterNet(stage,c,t,s,palette,density){
    const lift=ease(phase(t,.8,2.2)),sweep=phase(t,2.2,3.8),fold=ease(phase(t,3.8,4.9)),close=phase(t,s.resume,s.verdict);
    const tail=1-ease(phase(t,s.verdict,s.duration)),marks=c.rite.targets;
    const buoys=[],origin=this.origin(c);
    for(let i=0;i<12&&lift>.005;i++){
      const turn=(Math.min(t,3.8)*.38-Math.max(0,t-3.8)*.61),a=i*TAU/12+turn;
      const p=V(Math.cos(a)*(6.1-fold*1.55),.34+lift*(.27+(i%3)*.57),Math.sin(a)*(3.77-fold*.72)+.08);
      buoys.push(p);stage.buoy('buoy'+i,p,t+i,lift*tail*.70,palette.color);
      if(t<2.2){
        const feed=phase(t,.88+i*.078,1.30+i*.078);
        if(feed>0)stage.trace('tailFeed'+i,arc(origin,p,{rise:.43,offset:.21,key:i}),feed,t,palette.color,.51*lift,.036,.47);
      }
      if(sweep>.01&&t<s.resume){
        const m=marks[i%marks.length],aim=point(m,m.airborne?1.24:.64);
        const points=arc(p,aim,{rise:.34+(i%3)*.21,offset:.63-fold*.44,key:i});
        stage.ribbon('waterArc'+i,points,t,palette.light,.33+close*.23,.032+close*.034);
        const sweepBack=(t*.93+i*.27)%2,q=sweepBack<=1?sweepBack:2-sweepBack;
        const head=stage.trace('trackingThorn'+i,points,q,t,palette.color,.39,.028,.27);
        this.particle(CATTAIL,head,.077,t+i,0xffffff,2.8);
      }
    }
    if(buoys.length&&density>.47)
      stage.ribbon('buoyLink',[...buoys,buoys[0]],t,palette.color,lift*.23,.024);
    for(const m of marks){
      const p=point(m,m.airborne?1.22:.72);
      if(t<s.verdict)stage.orbit('waterTarget'+m.id,p,.48-fold*.10,.29,t,palette.light,.30+fold*.2+close*.12);
      if(buoys.length&&t>=s.resume&&t<=s.verdict+.085){
        const start=buoys[m.id%buoys.length],glow=1-phase(t,s.verdict,s.verdict+.085);
        const points=arc(start,p,{rise:.52,offset:.26,key:m.id});
        const head=stage.trace('netStrike'+m.id,points,close,t,palette.light,.79*glow,.055,.42);
        const before=points[Math.max(0,Math.floor(close*12)-1)];
        this.particle(CATTAIL,head,.091*glow,-Math.atan2(head.z-before.z,head.x-before.x),palette.light,3.8);
      }
    }
  }
  glassCourt(stage,c,t,s,palette,density){
    const lift=ease(phase(t,.8,2.2)),trace=phase(t,2.2,3.8),press=ease(phase(t,3.8,4.9)),snap=ease(phase(t,s.resume,s.verdict));
    const tail=1-ease(phase(t,s.verdict,s.duration)),marks=c.rite.targets;
    for(let i=0;i<12&&lift>.005;i++){
      const a=i*TAU/12,p=V(Math.cos(a)*(6.12-press*.23-snap*.23),.69+lift*(i%3*.18+.23),Math.sin(a)*3.55+.10);
      stage.jaw('crystalJaw'+i,p,-a+Math.PI,lift*tail*.73,.18+press*.50+snap*.32,.53*tail);
      if(trace>.01&&t<s.resume){
        const m=marks[i%marks.length],aim=point(m,m.airborne?1.17:.71);
        stage.ribbon('shearRay'+i,arc(p,aim,{rise:.16,offset:.35*(1-press),key:i}),t,palette.light,.34+snap*.29,.032+snap*.041);
      }
    }
    for(const m of marks){
      const p=point(m,m.airborne?.48:.13);
      if(t<=s.verdict+.09){
        stage.orbit('glassRim'+m.id,p.clone().add(V(0,.59)),.50-press*.14,.22,t,palette.light,.27+snap*.24);
        if(trace>.01&&t<s.verdict){
          const actor=this.world.actors.entries.get(m.id);
          for(const side of [-1,1]){
            const reflect=p.clone().add(V(0,side*(.23-snap*.18),side*.028));
            stage.reflection('reflection'+m.id+side,actor,reflect,t,side*(.36-press*.12-snap*.172),.20+trace*.11);
          }
        }
        if(t>=s.resume){
          const dst=p.clone().add(V(0,.62,0)),glow=1-phase(t,s.verdict,s.verdict+.09);
          for(const side of [-1,1]){
            const from=dst.clone().add(V(side*1.14,side*.24,side*.42));
            stage.trace('shearContact'+m.id+side,arc(from,dst,{rise:.09,offset:.13,key:side}),snap,t,palette.light,.70*glow,.051,.74);
          }
        }
      }
    }
  }
  ultimate(stage,c,age,density){
    const s=OFFENSE_SPECS[c.kind].stars[4],p=STYLES[c.kind];
    const t=offenseOnHold(c,age)?s.hold:age;
    stage.field('stageFloor',center,7.2,4.98,t,p.color,ease(t/.8)*(1-ease(phase(t,s.verdict,s.duration)))*.48);
    if(c.kind===PEA)this.peaStorm(stage,c,t,s,p,density);
    else if(c.kind===SCAREDY)this.watchNight(stage,c,t,s,p,density);
    else if(c.kind===CATTAIL)this.waterNet(stage,c,t,s,p,density);
    else this.glassCourt(stage,c,t,s,p,density);
    if(age>=s.verdict){
      const q=phase(age,s.verdict,s.duration);
      stage.field('release',center,2.6+q*5.2,2.1+q*3.25,t,p.light,.48*(1-q));
    }
  }
  hit(stage,e,age){
    const p=STYLES[e.kind],fade=1-ease(age/.58);
    const marks=e.victims??[{id:e.target,x:e.x,lane:e.lane,airborne:e.airborne}];
    for(const m of marks){
      const dst=point(m,m.airborne?1.11:.68),src=point(e,.62);
      const graze=e.style==='stormGraze';
      stage.halo('hit'+m.id,dst,(graze?.26:.41)+age*.44,p.light,(graze?.23:.43)*fade);
      for(let i=0;i<(this.world.reduced?3:graze?4:7);i++){
        const a=i*2.399963+e.at,r=age*(1.16+i%3*.46);
        this.particle(e.kind,dst.clone().add(V(Math.cos(a)*r,age*1.35-age*age*1.6,Math.sin(a)*r)),.050*fade,a,p.light);
      }
      if(['watch','scan','buoy','sonar','crack'].includes(e.style)&&e.victims)
        stage.ribbon('beam'+m.id,arc(src,dst,{rise:.34,offset:.32,key:m.id}),age,p.color,.49*fade,.054);
      if(['railEnd','watchEnd','tideEnd','shearEnd','chop'].includes(e.style))
        stage.field('contact'+m.id,dst,.49+age,.39+age*.6,age,p.color,.54*fade);
      if(graze)stage.ribbon('seedCrack'+m.id,[dst.clone().add(V(-.11,.16,.12)),dst.clone().add(V(.04,.02)),dst.clone().add(V(-.04,-.11,-.16))],
        age,p.color,.49*fade,.029);
    }
  }
  update(b){
    this.used=new Set();
    for(const scene of this.scenes.values())scene.reset();
    for(const mesh of Object.values(this.bins))mesh.count=0;
    const density=this.world.reduced||this.world.quality==='still'?.28:this.world.quality==='light'?.59:1;
    const active=b.units.filter(u=>u.skill?.offense);
    for(const {skill:c} of active){
      const stage=this.scene('cast'+c.id),t=b.time-c.start;
      if(c.star===5)this.ultimate(stage,c,t,density/(active.length>1?1.33:1));
      else this.small(stage,c,t,density);
    }
    for(const s of b.projectiles)if(s.offense&&s.launchedAt!==undefined)this.shot(this.scene('shot'+s.id),s);
    this.hits=this.hits.filter(e=>b.time-e.at<.58);
    for(const e of this.hits)this.hit(this.scene(e.type+e.castId+e.at+(e.target??e.style)),e,Math.max(0,b.time-e.at));
    for(const [key,stage] of this.scenes)if(!this.used.has(key)){stage.dispose();this.scenes.delete(key);}
    for(const mesh of Object.values(this.bins))if(mesh.count){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;}
    this.shards=updateStageFragments(this.shards,b.time);this.bursts.update(b.time,this.world.reduced);
  }
  clear(){
    for(const scene of this.scenes.values())scene.dispose();
    for(const shard of this.shards)releaseStage(shard.root);
    this.scenes.clear();this.hits=[];this.shards=[];this.bursts.clear();
    for(const mesh of Object.values(this.bins))mesh.count=0;
  }
  dispose(){this.clear();this.bursts.dispose();releaseStage(this.group);}
}
