import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {PEA,SCAREDY,CATTAIL,GLASSJAW,OFFENSE_VERDICT,OFFENSE_SPECS,PEA_STORM,peaStormAngle,offenseOnHold} from './plant-offense.js';
import {TAU,luminous,fieldMesh,StageScene,releaseStage,captureStageFragments,updateStageFragments,StageBursts} from './stage-effects.js';

const STYLES={
  [PEA]:{color:0x95ec45,light:0xeaff9e,accent:0x52c442},
  [SCAREDY]:{color:0xb574ff,light:0xe5d4ff,accent:0x6d42cc},
  [CATTAIL]:{color:0x68ead4,light:0xc4fff5,accent:0x32b5cc},
  [GLASSJAW]:{color:0xa8f2d1,light:0xebfff6,accent:0x5fd4a7}
};
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const dummy=new T.Object3D(),paint=new T.Color();
const clamp=T.MathUtils.clamp;
const ease=t=>T.MathUtils.smoothstep(t,0,1);
const phase=(t,from,to)=>clamp((t-from)/(to-from),0,1);
const center=V(cellX(3),.20,laneZ(4));
const point=(u,y=.20)=>V(u.x,y,laneZ(u.lane));

// Tail tip coordinates on 240×136 idle & attack frames for Cattail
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
  front.moveTo(-.65,0);front.quadraticCurveTo(-.53,.34,-.28,.43);front.quadraticCurveTo(.10,.57,.58,.30);
  front.lineTo(.76,.10);front.lineTo(.58,-.06);front.lineTo(.46,.10);front.lineTo(.30,-.11);
  front.lineTo(.14,.06);front.lineTo(-.04,-.12);front.lineTo(-.20,.05);front.lineTo(-.42,-.09);front.closePath();
  const geom=new T.ExtrudeGeometry(front,{depth:.09,bevelEnabled:true,bevelThickness:.034,bevelSize:.042,bevelSegments:1,curveSegments:6});
  geom.translate(.47,0,-.045);
  return geom;
}

const coneShader=`
  void main(){
    float fade=smoothstep(0.,.18,q.y)*(1.-smoothstep(.65,1.,q.y));
    float ray=.55+.45*sin(q.x*31.4-t*4.+q.y*6.);
    float core=pow(sin(q.x*3.14159),1.4);
    gl_FragColor=vec4(mix(tint,vec3(1.),ray*.32),alpha*fade*(.32+.68*ray)*(.5+.5*core));
  }`;

const sonarShader=`
  void main(){
    vec2 p=q*2.-1.;float r=length(p);float a=atan(p.y,p.x);
    float ring1=exp(-abs(r-fract(t*1.1))*22.);
    float ring2=exp(-abs(r-fract(t*1.1+.33))*24.)*.7;
    float ring3=exp(-abs(r-fract(t*1.1+.66))*26.)*.5;
    float sweep=exp(-abs(sin(a-t*2.4))*8.)*.35;
    float mask=1.-smoothstep(.65,1.,r);
    gl_FragColor=vec4(mix(tint,vec3(.88,1.,1.),ring1*.6),alpha*mask*(ring1+ring2+ring3+sweep));
  }`;

class OffenseScene extends StageScene{
  // Sculpted glowing Peashooter speed-gate chevron ring (3★/4★)
  chevron(key,p,dir,size,t,color,alpha){
    const node=this.use(key,()=>{
      const g=new T.Group();
      const ring=new T.Mesh(new T.TorusGeometry(.42,.038,6,20),luminous(color,.82));
      ring.rotation.y=Math.PI/2;
      const inner=new T.Mesh(new T.ConeGeometry(.24,.44,4,1,true),luminous(0xeaff9e,.65));
      inner.rotation.z=-Math.PI/2;
      g.add(ring,inner);return g;
    });
    node.position.copy(p);node.scale.set(size*dir,size,size);
    node.rotation.x=t*3.2;
    node.children[0].material.opacity=alpha*.85;
    node.children[1].material.opacity=alpha*.58;
  }

  // Ornate Night-Sentinel Eye with rotating iris ring & angled volumetric spotlight cone
  eye(key,p,aim,t,size,blink,color,withCone=false){
    const node=this.use(key,()=>{
      const root=new T.Group();
      const shell=new T.Mesh(new T.SphereGeometry(.86,16,10),new T.MeshPhysicalMaterial({color:0x361e5c,emissive:0x221045,roughness:.28,metalness:.22,transparent:true,opacity:.88}));
      const halo=new T.Mesh(new T.TorusGeometry(.92,.042,6,24),luminous(0xcfa8ff,.65));
      const iris=new T.Mesh(new T.TorusGeometry(.50,.11,6,22),luminous(color,.85));iris.position.z=.56;
      const pupil=new T.Mesh(new T.SphereGeometry(.30,10,8),luminous(0xf2e8ff,.95));pupil.position.z=.65;
      const cone=fieldMesh(new T.ConeGeometry(.85,3.2,14,1,true),coneShader,{color});
      cone.rotation.x=-Math.PI/2;cone.position.z=2.1;
      root.add(shell,halo,iris,pupil,cone);return root;
    });
    node.position.copy(p);node.scale.set(size,size*(.28+blink*.52),size*.68);
    node.quaternion.setFromUnitVectors(V(0,0,1),aim.clone().sub(p).normalize());
    node.children[1].rotation.z=-t*.55;
    node.children[2].rotation.z=t*.95;
    const cone=node.children[4];
    cone.visible=withCone&&size>.05;
    if(cone.visible){
      cone.material.uniforms.t.value=t;
      cone.material.uniforms.alpha.value=.28*blink;
    }
  }

  // Ornate Aquatic Lantern Buoy with glowing hydro crystal & floating ring
  buoy(key,p,t,size,color){
    const node=this.use(key,()=>{
      const root=new T.Group();
      const rim=new T.Mesh(new T.TorusGeometry(.48,.062,7,22),luminous(color,.82));rim.rotation.x=Math.PI/2;
      const wake=new T.Mesh(new T.TorusGeometry(.64,.024,5,24),luminous(0xb6fff2,.52));wake.rotation.x=Math.PI/2;
      const lower=new T.Mesh(new T.ConeGeometry(.30,.46,6),new T.MeshStandardMaterial({color:0x1f6e78,emissive:0x104452,roughness:.32,transparent:true,opacity:.85}));
      lower.rotation.z=Math.PI;lower.position.y=-.18;
      const gem=new T.Mesh(new T.OctahedronGeometry(.32,0),luminous(0xa6fff0,.92));gem.position.y=.25;
      root.add(rim,wake,lower,gem);return root;
    });
    node.position.copy(p);node.scale.setScalar(size);
    node.rotation.set(.16*Math.sin(t*2.4),t*.85,.12*Math.cos(t*2.1));
    node.children[1].scale.setScalar(.92+.18*Math.sin(t*5));
    return node;
  }

  // Expanding sonar water radar disc on lawn
  sonar(key,p,r,t,color,alpha){
    const node=this.use(key,()=>fieldMesh(new T.PlaneGeometry(2,2),sonarShader,{color}));
    node.position.set(p.x,.148,p.z);node.rotation.x=-Math.PI/2;
    node.scale.set(r,r*.82,1);node.renderOrder=-4;
    node.material.uniforms.t.value=t;node.material.uniforms.alpha.value=alpha;
  }

  // Sculpted Glassjaw Crystal Jaw with emerald calyx, metallic hinge & glowing specular bevel edges
  jaw(key,p,heading,size,clampJaw,alpha,roll=0){
    const node=this.use(key,()=>{
      const body=new T.Group(),mechanism=new T.Group();
      const stem=new T.Mesh(new T.CylinderGeometry(.11,.24,.88,7),new T.MeshStandardMaterial({color:0x3f8f63,emissive:0x17452b,roughness:.44,transparent:true,opacity:.84}));
      stem.position.y=-.46;stem.rotation.z=-.14;
      const hinge=new T.Mesh(new T.OctahedronGeometry(.25,0),luminous(0x88f0be,.88));
      for(let i=0;i<5;i++){
        const a=i*TAU/5,petal=new T.Mesh(new T.OctahedronGeometry(.32,0),new T.MeshStandardMaterial({color:0x4aa374,emissive:0x1b5234,roughness:.35,transparent:true,opacity:.78}));
        petal.scale.set(1.05,.38,.60);petal.position.set(Math.cos(a)*.24,-.15,Math.sin(a)*.21);petal.rotation.y=a;mechanism.add(petal);
      }
      const blade=jawShape();
      const upper=new T.Mesh(blade,new T.MeshPhysicalMaterial({color:0xc8ffea,emissive:0x5ce0b0,emissiveIntensity:.36,roughness:.12,metalness:.14,clearcoat:.95,transparent:true,opacity:.74,depthWrite:false}));
      const lower=new T.Mesh(blade,new T.MeshPhysicalMaterial({color:0x8be8cb,emissive:0x3db596,emissiveIntensity:.32,roughness:.14,metalness:.14,clearcoat:.90,transparent:true,opacity:.68,depthWrite:false}));
      upper.position.y=.045;lower.scale.y=-1;lower.position.y=-.045;
      const outline=new T.EdgesGeometry(blade,28);
      const line=new T.LineBasicMaterial({color:0xe8fff6,transparent:true,opacity:.85,depthWrite:false});
      upper.add(new T.LineSegments(outline,line));lower.add(new T.LineSegments(outline,line));
      mechanism.add(stem,hinge,upper,lower);body.add(mechanism);return body;
    });
    node.position.copy(p);node.rotation.set(0,heading,roll);node.scale.setScalar(size);
    const [upper,lower]=node.children[0].children.slice(-2);
    upper.rotation.z=.015+.92*(1-clampJaw);lower.rotation.z=-.015-.78*(1-clampJaw);
    upper.material.opacity=alpha*.82;lower.material.opacity=alpha*.72;
  }

  // Refracted translucent target reflection (Glassjaw 5★)
  reflection(key,actor,p,t,bias,alpha){
    if(!actor?.sprite.material.map)return;
    const sprite=actor.sprite;
    const node=this.use(key,()=>{
      const mesh=new T.Mesh(sprite.geometry.clone(),luminous(0xb6ffdf,.24,T.NormalBlending));
      mesh.material.alphaTest=.045;return mesh;
    });
    node.material.map=sprite.material.map;node.material.opacity=alpha;
    refreshAtlasSource(node);
    node.geometry.attributes.uv.array.set(sprite.geometry.attributes.uv.array);
    node.geometry.attributes.uv.needsUpdate=true;
    node.position.copy(p).add(V(bias,.14+Math.sin(t*1.4)*.06,0));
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
      const geom=kind===CATTAIL?new T.ConeGeometry(.75,2.4,5):kind===GLASSJAW?new T.OctahedronGeometry(1,0):new T.IcosahedronGeometry(1,kind===PEA?2:1);
      if(kind===CATTAIL)geom.rotateZ(-Math.PI/2);
      const mesh=new T.InstancedMesh(geom,luminous(p.color,.92,kind===PEA?T.AdditiveBlending:T.NormalBlending),kind===PEA?1600:768);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.count=0;mesh.frustumCulled=false;this.group.add(mesh);
      if(kind===PEA||kind===CATTAIL)world.bloom.mark(mesh);
      return [kind,mesh];
    }));
  }
  get glowing(){return this.scenes.size>0||this.shards.length>0;}
  dim(b){
    let value=0;
    for(const u of b.units)if(u.skill?.offense&&u.skill.kind===SCAREDY&&u.skill.star===5){
      const age=b.time-u.skill.start;
      value=Math.max(value,.34*ease(age/.8)*(1-ease((age-5.3)/1.2)));
    }
    return value;
  }
  event(e){
    if(e.type===OFFENSE_VERDICT){
      const p=STYLES[e.kind];
      captureStageFragments(this.world,e,this.shards,this.bursts,{color:p.color,crystal:e.kind===GLASSJAW,immediateShatter:true,
        accent:e.kind===CATTAIL?0x5ce0d8:p.light,reduced:this.world.reduced,burstScale:e.kind===GLASSJAW?1.02:.86});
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
    const at=V(s.x,thorn?.60+Math.sin(crossing*Math.PI)*.48+(s.airborne?.64:0):
      .66+(s.kind===SCAREDY?Math.sin(age*22)*.095:0),s.z);
    const travel=Math.hypot(s.x-s.startX,s.z-s.startZ);
    const fromMuzzle=thorn?(s.style==='returnThorn'&&p>.49?0:1-crossing):Math.max(0,1-travel/.56);
    if(!s.joined){
      at.y+=Math.max(0,1-age/.12)*(origin.y-.62);
      at.x+=(origin.x-s.startX)*fromMuzzle;
      at.z+=(origin.z-s.startZ)*fromMuzzle;
    }
    const r=s.style==='railEnd'?.34:s.style==='auger'?.26:s.style==='heavy'?.175:s.style==='leaf'?.145:thorn?.095:.115;
    const dx=at.x-(stage.last?.x??origin.x),dz=at.z-(stage.last?.z??origin.z);
    this.particle(s.kind,at,r,thorn?-Math.atan2(dz,dx):age*11,style.light,thorn?2.9:1.25);
    // Glowing core aura on every skill projectile so 1★/2★ shots feel distinct & weighty!
    stage.halo('core',at,r*2.8,style.light,.56);
    const tailLen=s.style==='heavy'||s.style==='leaf'?.88:s.style==='auger'||s.style==='rail'?1.25:.62;
    const tail=at.clone().add(V(thorn?-dx*6:-s.direction*tailLen,-.04,thorn?-dz*6:0));
    stage.ribbon('trail',arc(tail,at,{rise:.04,offset:.03}),age,style.light,.72,r*.55);
    if(s.style==='leaf'||s.style==='heavy'){
      // Spinning twin emerald leaf-slipstream collar around 1★/2★ heavy peas!
      stage.orbit('collar',at,r*1.65,r*.65,age*9,style.color,.58);
    }
    if(s.style==='auger'||s.style==='rail'){
      // Helical rotating drill rings around 3★ Pea-Auger & 4★ Rail rounds
      for(let k=0;k<2;k++)stage.orbit('spin'+k,at.clone().add(V(-s.direction*k*.24,0,0)),r*(1.75-k*.3),r*.85,age*9+k*1.6,k?style.color:style.light,.68);
    }
    if(s.style==='railEnd'){
      stage.orbit('pressure',at,.50+age*.36,.32,age*7,style.light,.58);
      for(const side of [-1,1]){
        const wing=at.clone().add(V(-s.direction*(.42+age*1.1),-.18,side*(.46+age*1.55)));
        stage.ribbon('airflow'+side,arc(at,wing,{rise:.06,offset:.18,key:side}),age,style.light,.68,.095);
        stage.ribbon('leafFan'+side,arc(at,wing.clone().add(V(0,.22,side*.24)),{rise:.12,offset:.12,key:side*2}),age,style.color,.54,.062);
      }
    }
    if(s.style==='returnThorn'){
      // Persistent glowing water-arc trail showing the full U-turn boomerang path!
      stage.ribbon('boomArc',arc(origin,at,{rise:.28,offset:.48*Math.sign(s.bend||1),key:s.id}),age,style.color,.46,.042);
    }
    stage.last=at;
  }

  small(stage,c,t,density){
    const s=OFFENSE_SPECS[c.kind].stars[c.star-1],palette=STYLES[c.kind],origin=this.origin(c);
    const exit=ease(t/.36)*(1-ease((t-s.duration+.38)/.38));
    const aim=point(c.aim,.52),ground=point(c);
    stage.field('castGround',ground,c.star===4?4.6:c.star===3?2.8:1.35,c.star>=3?2.15:.88,t,palette.color,exit*.34);

    if(c.kind===PEA){
      if(c.star===1){
        // 1★ Heavy pea muzzle charge glow
        const charge=ease(t/.24)*(1-ease((t-.28)/.22));
        if(charge>.01)stage.halo('charge',origin,.55*charge,palette.light,.72*charge);
      }else if(c.star===2){
        // 2★ Twin emerald wind-tunnel slipstream between shot 1 & shot 2!
        const tunnel=ease((t-.24)/.25)*(1-ease((t-1.05)/.32));
        if(tunnel>.01){
          const end=origin.clone().add(V(c.direction*5.2,0,0));
          for(const side of [-1,1]){
            stage.ribbon('slip'+side,arc(origin.clone().add(V(0,side*.16,side*.18)),end.clone().add(V(0,side*.12,side*.24)),{rise:.04,offset:.06,key:side}),t,palette.light,tunnel*.54,.045);
          }
        }
      }else if(c.star===3){
        // 3★ Relay speed-gate chevrons lighting sequentially along the narrow wind corridor!
        const len=Math.min(6.4,Math.abs((c.direction>0?RULES.spawnX:RULES.defenseX)-c.x));
        for(const side of [-1,1]){
          const a=origin.clone().add(V(0,-.20,signOr(side)*.22)),b=a.clone().add(V(len*c.direction,0,0));
          stage.ribbon('windLane'+side,arc(a,b,{rise:.08,offset:.08,key:side}),t,palette.color,exit*.52,.038);
        }
        for(let i=0;i<3;i++){
          const lit=ease((t-(.22+i*.20))/.18)*(1-ease((t-1.85)/.45));
          if(lit>.02)stage.chevron('gate'+i,origin.clone().add(V(c.direction*(1.2+i*1.45),0,0)),c.direction,.65*lit,t+i,palette.light,lit*.82);
        }
      }else if(c.star===4){
        // 4★ Twin leafy vine-rails unfolding (0–0.8s), tightening straight (0.8–2.6s), pinching inward (2.6–3.5s), recoiling (3.5–4.2s)
        const len=Math.min(7.2,Math.abs((c.direction>0?RULES.spawnX:RULES.defenseX)-c.x));
        const unfold=ease(t/.75),recoil=ease((t-3.45)/.70),pinch=ease((t-2.55)/.45)*(1-recoil);
        const reach=unfold*(1-recoil);
        for(const side of [-1,1]){
          const spread=.42*(1-pinch*.55);
          const a=origin.clone().add(V(0,-.26,side*spread));
          const b=a.clone().add(V(len*c.direction*reach,0,0));
          const sway=1-ease((t-.8)/1.4);
          stage.ribbon('vineRail'+side,arc(a,b,{rise:.10+.12*sway,offset:.22*sway,key:side}),t,palette.color,reach*.78,.075);
          stage.ribbon('vineGlow'+side,arc(a.clone().add(V(0,.04,0)),b.clone().add(V(0,.04,0)),{rise:.10+.12*sway,offset:.12*sway,key:side}),t,palette.light,reach*.58,.032);
        }
        for(let i=0;i<4;i++){
          const lit=ease((t-(.8+i*.35))/.20)*(1-recoil);
          if(lit>.02)stage.chevron('railGate'+i,origin.clone().add(V(c.direction*(1.1+i*1.55)*reach,0,0)),c.direction,.75*lit,t*1.4+i,palette.light,lit*.72);
        }
      }
    }else if(c.kind===SCAREDY){
      if(c.star===2){
        // 2★ Dark-purple gill-mist leak (0–0.43s) followed by radial snapping purple quills!
        const mist=ease(t/.34)*(1-ease((t-.55)/.35));
        if(mist>.01)stage.field('gillMist',ground,1.55*mist,1.25*mist,t,palette.accent,.58*mist);
        const spike=ease((t-.34)/.12)*(1-ease((t-.88)/.42));
        if(spike>.01){
          stage.orbit('thornRim',ground.clone().setY(.28),1.15*spike,.22,t,palette.light,spike*.62);
          for(let i=0;i<10;i++){
            const a=i*TAU/10,l=ground.clone().add(V(Math.cos(a)*.38,.18,Math.sin(a)*.38));
            stage.beam('quill'+i,l,l.clone().add(V(Math.cos(a)*.82*spike,.24*spike,Math.sin(a)*.78*spike)),.062,t,palette.light,.78*spike);
          }
        }
      }
      if(c.star>=3){
        const count=c.star===4?6:3;
        for(let i=0;i<count;i++){
          const p=V(c.x+c.direction*(c.star===4?1.05+(i%2)*2.15:1.75),.28+exit*.56,laneZ(c.lane+(i%3)-1));
          const blink=.58+.42*Math.sin(t*5.5+i)**2;
          stage.eye('watch'+i,p,aim,t,.40*exit,blink,palette.color,true);
          // Refractive zig-zag violet spore tracker ribbons between Scaredy, eyes, and target!
          stage.ribbon('watchTrack'+i,arc(origin,p,{rise:.28,offset:.26*(i%2?1:-1),key:i}),t,palette.accent,exit*.46,.032);
          stage.ribbon('watchBeam'+i,arc(p,aim,{rise:.16,offset:.22,key:i+5}),t,palette.light,exit*.58,.038);
        }
        // 4★ Outward-folding defensive cap-quill burst around 2.38s
        if(c.star===4){
          const qBurst=ease((t-2.25)/.15)*(1-ease((t-3.15)/.35));
          if(qBurst>.01)for(let i=0;i<10;i++){
            const a=i*TAU/10,l=ground.clone().add(V(Math.cos(a)*.38,.22,Math.sin(a)*.38));
            stage.beam('capQuill'+i,l,l.clone().add(V(Math.cos(a)*.92*qBurst,.28*qBurst,Math.sin(a)*.86*qBurst)),.065,t,palette.light,.72*qBurst);
          }
        }
      }
    }else if(c.kind===CATTAIL){
      // Sonar water ripples for all ranks, escalated on 3★/4★
      stage.sonar('sonarDisc',ground,c.star===4?4.2:c.star===3?2.4:1.35,t,palette.color,exit*(c.star>=3?.68:.44));
      const count=c.star===4?6:c.star===3?3:0;
      for(let i=0;i<count;i++){
        const a=i*TAU/count+(c.star===4?t*.88:t*.42),rad=c.star===4?2.55:1.28;
        const p=aim.clone().add(V(Math.cos(a)*rad,.22+(i%2)*.58,Math.sin(a)*rad*.78));
        stage.buoy('sensor'+i,p,t+i,exit*.68,palette.color);
        // Low water-skimming & high aerial interception arcs!
        stage.ribbon('sonarArc'+i,arc(p,aim,{rise:i%2?.72:.16,offset:.52,key:i}),t,palette.light,exit*.52,.042);
      }
    }else{
      // GLASSJAW 1–4★ bespoke crystal scissor & fracture-line choreography!
      if(c.star===1){
        const bite=ease((t-.32)/.15)*(1-ease((t-.52)/.30));
        stage.jaw('biteJaw',aim.clone().setY(.66),c.direction<0?Math.PI:0,.72*exit,bite,exit*.86);
        if(bite>.05){
          for(let k=-2;k<=2;k++){
            const tip=aim.clone().add(V(c.direction*(.55+bite*.95),.16+k*.10,k*.36));
            stage.ribbon('fractureFan'+k,arc(aim,tip,{rise:.08,offset:.06,key:k}),t,palette.light,bite*.82,.045);
          }
        }
      }else if(c.star===2){
        // 2★ Twin diagonal mirror-jaw blades: upper-left & lower-right scissoring across target!
        for(const [i,roll] of [-.52,.52].entries()){
          const beat=s.beats[i].at;
          const snap=ease((t-beat+.16)/.16)*(1-ease((t-beat)/.28));
          const off=V(c.direction*(i?.18:-.18),i?.62:.96,i?.24:-.24);
          stage.jaw('mirrorJaw'+i,aim.clone().add(off),c.direction<0?Math.PI:0,.74*exit,snap,exit*.84,roll);
        }
      }else if(c.star===3){
        // 3★ Forward bite + 3 branching white crystal crack-lines shooting across adjacent lanes & snapping back!
        const snap0=ease((t-.38)/.15)*(1-ease((t-.58)/.26));
        stage.jaw('mainJaw',aim.clone().setY(.74),c.direction<0?Math.PI:0,.72*exit,snap0,exit*.84);
        const crackOut=ease((t-.54)/.55)*(1-ease((t-2.45)/.45));
        const retract=ease((t-1.85)/.52);
        if(crackOut>.01)for(let row=-1;row<=1;row++){
          const end=V(c.x+c.direction*2.85,.42,laneZ(c.lane+row)).lerp(aim,retract*.65);
          stage.ribbon('crackLine'+row,arc(aim,end,{rise:.14,offset:.34*(row||1),key:row+3}),t,palette.light,crackOut*.84,.052);
        }
      }else{
        // 4★ Six rooted hinged jaws along 3 lanes folding inward into twin giant shear-planes!
        const fold=ease((t-2.45)/.85),finalSnap=ease((t-3.66)/.17)*(1-ease((t-3.92)/.35));
        for(let i=0;i<6;i++){
          const baseP=V(c.x+c.direction*(1.25+(i%2)*2.15),.82,laneZ(c.lane+(i%3)-1));
          const p=baseP.lerp(aim.clone().add(V(0,.88,(i<3?-1:1)*.45)),fold);
          const beat=s.beats[Math.min(i,s.beats.length-1)].at;
          const snap=Math.max(ease((t-beat+.14)/.14)*(1-ease((t-beat)/.24)),finalSnap);
          stage.jaw('courtJaw'+i,p,c.direction<0?Math.PI:0,exit*(.66+fold*.26),snap,exit*.80,fold*(i<3?-.42:.42));
        }
        if(fold>.15)stage.ribbon('shearSeam',arc(V(c.x+c.direction*.4,.65,laneZ(c.lane)),V(c.x+c.direction*4.8,.65,laneZ(c.lane)),{rise:.04,offset:.05}),t,palette.light,fold*.82,.058);
      }
    }
    if(density>.5&&c.star===4)this.particle(c.kind,aim.clone().add(V(0,Math.sin(t*3)*.30,0)),.12*exit,t);
  }

  peaStorm(stage,c,t,s,palette,density){
    const origin=this.origin(c),wind=ease(t/.8),hold=phase(t,2.8,4.7),close=phase(t,s.resume,s.verdict);
    const hot=t>=s.resume&&t<=s.verdict+.10;
    const tail=1-ease(phase(t,s.verdict,s.duration));
    stage.orbit('seedRing',origin,wind*(.62+hold*.38),.34,t,palette.color,.62*tail);
    for(let i=0;i<3;i++){
      const a=i*TAU/3+t*4.5,p=origin.clone().add(V(Math.cos(a)*wind*.48,.16+Math.sin(a)*.28,Math.sin(a)*.48));
      stage.orb('seed'+i,p,.082+wind*.062,t+i,palette.light,.92*tail);
      stage.halo('seedHalo'+i,p,.34*wind,palette.color,.52*tail);
    }
    const {first,interval,rounds,life,perRound,speed}=PEA_STORM;
    if(t>=first&&t<4.7)for(let n=0;n<rounds;n++){
      const age=t-(first+n*interval);
      if(age<0||age>life)continue;
      const anchors=stage.stormMuzzles??=[];
      const muzzle=anchors[n]??=origin.clone();
      for(let i=0;i<perRound;i++){
        const a=peaStormAngle(n,i),vx=Math.cos(a),vz=Math.sin(a);
        const p=muzzle.clone().add(V(vx*age*speed,.06+Math.sin(age*12+i)*.12,vz*age*speed));
        if(Math.abs(p.x)>7.5||Math.abs(p.z)>5.5)continue;
        this.particle(PEA,p,.078*(1-age*.48),a,palette.light,1.65);
        if(density>.5&&i%2===0)this.particle(PEA,p.clone().add(V(-vx*.19,0,-vz*.19)),.038,a,palette.color,2.1);
      }
    }
    for(const m of c.rite.targets){
      const p=point(m,m.airborne?1.15:.74),a=phase(t,2.4,4.7);
      if(t<s.verdict){
        stage.orbit('seedOrbit'+m.id,p,.58-a*.16,.29,t+m.id,palette.light,(.38+a*.44)*(1-close*.55));
        if(hold>0)stage.trace('recall'+m.id,arc(p,origin,{rise:.52,offset:.52*(1-hold),key:m.id}),hold,t,palette.color,.52*(1-close),.052,.52);
      }
      if(hot){
        const glow=1-phase(t,s.verdict,s.verdict+.10),start=stage.finisherMuzzle??=origin.clone();
        const tip=stage.trace('finalLine'+m.id,arc(start,p,{rise:.32,offset:.30,key:m.id}),close,t,palette.light,.88*glow,.075,.68);
        this.particle(PEA,tip,.17*glow,close*14,palette.light,1.7);
        stage.halo('finalTip'+m.id,tip,.48*glow,palette.light,.72*glow);
      }
    }
  }

  watchNight(stage,c,t,s,palette,density){
    const lift=ease(phase(t,.8,2.1)),sweep=phase(t,2.1,3.7),fold=ease(phase(t,3.7,4.7)),close=phase(t,s.resume,s.verdict);
    const tail=1-ease(phase(t,s.verdict,s.duration)),outline=Math.max(.32,lift);
    const marks=c.rite.targets;
    for(let i=0;i<8&&lift>.005;i++){
      const a=i*TAU/8+t*.22,p=V(Math.cos(a)*5.8,.54+lift*(i%3*.32+.42),Math.sin(a)*3.55+.16);
      const m=marks[i%marks.length],aim=point(m,m.airborne?1.17:.77);
      stage.eye('eye'+i,p,aim,t,(.38+lift*.48)*tail,.95-fold*.60+close*.45,palette.color,sweep>.01&&t<s.verdict);
      if(sweep>.01&&t<s.verdict){
        stage.beam('sweep'+i,p,aim,.22-fold*.15,t,palette.color,(.38+sweep*.16)*(1-fold*.25));
        if(density>.5)stage.halo('eyelight'+i,p,.56,palette.light,.34*tail);
      }
    }
    for(const m of marks){
      const p=point(m,m.airborne?1.12:.72);
      if(t<=s.verdict+.08){
        stage.orbit('outline'+m.id,p,.55-fold*.16-close*.10,.45,t,palette.light,outline*.56);
        if(t>=2.1)for(const side of [-1,1]){
          const end=p.clone().add(V(side*(1.05-fold*.52),.24,side*.24));
          const path=arc(end,p,{rise:.16,offset:.18,key:side});
          if(t<s.resume)stage.ribbon('thread'+m.id+side,path,t,palette.color,.40-fold*.10,.034);
          else{
            const head=stage.trace('thread'+m.id+side,path,close,t,palette.light,.84*(1-phase(t,s.verdict,s.verdict+.08)),.052,.70);
            this.particle(SCAREDY,head,.078,side*t*6,palette.light);
          }
        }
      }
    }
  }

  waterNet(stage,c,t,s,palette,density){
    const lift=ease(phase(t,.8,2.2)),sweep=phase(t,2.2,3.8),fold=ease(phase(t,3.8,4.9)),close=phase(t,s.resume,s.verdict);
    const tail=1-ease(phase(t,s.verdict,s.duration)),marks=c.rite.targets;
    const buoys=[],origin=this.origin(c);
    stage.sonar('tideSonar',center,5.4*lift,t,palette.color,.45*lift*tail);
    for(let i=0;i<12&&lift>.005;i++){
      const turn=(Math.min(t,3.8)*.38-Math.max(0,t-3.8)*.62),a=i*TAU/12+turn;
      const p=V(Math.cos(a)*(6.0-fold*1.45),.38+lift*(.30+(i%3)*.58),Math.sin(a)*(3.72-fold*.68)+.08);
      buoys.push(p);stage.buoy('buoy'+i,p,t+i,lift*tail*.76,palette.color);
      if(t<2.2){
        const feed=phase(t,.86+i*.078,1.28+i*.078);
        if(feed>0)stage.trace('tailFeed'+i,arc(origin,p,{rise:.44,offset:.22,key:i}),feed,t,palette.light,.64*lift,.042,.48);
      }
      if(sweep>.01&&t<s.resume){
        const m=marks[i%marks.length],aim=point(m,m.airborne?1.24:.64);
        const points=arc(p,aim,{rise:.36+(i%3)*.22,offset:.64-fold*.44,key:i});
        stage.ribbon('waterArc'+i,points,t,palette.light,.46+close*.26,.038+close*.036);
        const sweepBack=(t*.95+i*.27)%2,q=sweepBack<=1?sweepBack:2-sweepBack;
        const head=stage.trace('trackingThorn'+i,points,q,t,palette.color,.56,.034,.30);
        this.particle(CATTAIL,head,.092,t+i,palette.light,3.0);
      }
    }
    if(buoys.length&&density>.45)
      stage.ribbon('buoyLink',[...buoys,buoys[0]],t,palette.color,lift*.34,.032);
    for(const m of marks){
      const p=point(m,m.airborne?1.22:.72);
      if(t<s.verdict)stage.orbit('waterTarget'+m.id,p,.50-fold*.10,.30,t,palette.light,.42+fold*.24+close*.16);
      if(buoys.length&&t>=s.resume&&t<=s.verdict+.09){
        const start=buoys[m.id%buoys.length],glow=1-phase(t,s.verdict,s.verdict+.09);
        const points=arc(start,p,{rise:.52,offset:.26,key:m.id});
        const head=stage.trace('netStrike'+m.id,points,close,t,palette.light,.88*glow,.064,.48);
        const before=points[Math.max(0,Math.floor(close*12)-1)];
        this.particle(CATTAIL,head,.11*glow,-Math.atan2(head.z-before.z,head.x-before.x),palette.light,4.0);
      }
    }
  }

  glassCourt(stage,c,t,s,palette,density){
    const lift=ease(phase(t,.8,2.2)),trace=phase(t,2.2,3.8),press=ease(phase(t,3.8,4.9)),snap=ease(phase(t,s.resume,s.verdict));
    const tail=1-ease(phase(t,s.verdict,s.duration)),marks=c.rite.targets;
    for(let i=0;i<12&&lift>.005;i++){
      const a=i*TAU/12,p=V(Math.cos(a)*(6.05-press*.28-snap*.24),.68+lift*(i%3*.20+.26),Math.sin(a)*3.52+.10);
      stage.jaw('crystalJaw'+i,p,-a+Math.PI,lift*tail*.78,.16+press*.52+snap*.34,.68*tail,(i%2?1:-1)*press*.16);
      if(trace>.01&&t<s.resume){
        const m=marks[i%marks.length],aim=point(m,m.airborne?1.17:.71);
        stage.ribbon('shearRay'+i,arc(p,aim,{rise:.16,offset:.34*(1-press),key:i}),t,palette.light,.46+snap*.34,.038+snap*.044);
      }
    }
    for(const m of marks){
      const p=point(m,m.airborne?.48:.13);
      if(t<=s.verdict+.09){
        stage.orbit('glassRim'+m.id,p.clone().add(V(0,.59)),.52-press*.14,.22,t,palette.light,.38+snap*.30);
        if(trace>.01&&t<s.verdict){
          const actor=this.world.actors.entries.get(m.id);
          for(const side of [-1,1]){
            const reflect=p.clone().add(V(0,side*(.24-snap*.18),side*.028));
            stage.reflection('reflection'+m.id+side,actor,reflect,t,side*(.38-press*.12-snap*.18),.26+trace*.14);
          }
        }
        if(t>=s.resume){
          const dst=p.clone().add(V(0,.62,0)),glow=1-phase(t,s.verdict,s.verdict+.09);
          for(const side of [-1,1]){
            const from=dst.clone().add(V(side*1.20,side*.26,side*.44));
            stage.trace('shearContact'+m.id+side,arc(from,dst,{rise:.09,offset:.13,key:side}),snap,t,palette.light,.86*glow,.062,.78);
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
      stage.field('release',center,2.6+q*5.2,2.1+q*3.25,t,p.light,.54*(1-q));
    }
  }

  hit(stage,e,age){
    const p=STYLES[e.kind],fade=1-ease(age/.58);
    const marks=e.victims??[{id:e.target,x:e.x,lane:e.lane,airborne:e.airborne}];
    for(const m of marks){
      const dst=point(m,m.airborne?1.11:.68),src=point(e,.62);
      const graze=e.style==='stormGraze';
      stage.halo('hit'+m.id,dst,(graze?.30:.48)+age*.48,p.light,(graze?.30:.56)*fade);
      for(let i=0;i<(this.world.reduced?3:graze?5:9);i++){
        const a=i*2.399963+e.at,r=age*(1.22+i%3*.48);
        this.particle(e.kind,dst.clone().add(V(Math.cos(a)*r,age*1.4-age*age*1.7,Math.sin(a)*r)),.058*fade,a,i%2?p.light:p.color);
      }
      if(['watch','scan','buoy','sonar','crack'].includes(e.style)&&e.victims)
        stage.ribbon('beam'+m.id,arc(src,dst,{rise:.34,offset:.32,key:m.id}),age,p.color,.62*fade,.060);
      if(['railEnd','watchEnd','tideEnd','shearEnd','chop','heavy','auger'].includes(e.style))
        stage.field('contact'+m.id,dst,.54+age*1.1,.44+age*.68,age,p.color,.62*fade);
      if(graze)stage.ribbon('seedCrack'+m.id,[dst.clone().add(V(-.13,.18,.12)),dst.clone().add(V(.04,.02)),dst.clone().add(V(-.04,-.12,-.16))],
        age,p.light,.62*fade,.036);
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
    updateStageFragments(this.shards,b.time);this.bursts.update(b.time,this.world.reduced);
  }
  clear(){
    for(const scene of this.scenes.values())scene.dispose();
    for(const shard of this.shards)releaseStage(shard.root);
    this.scenes.clear();this.hits=[];this.shards=[];this.bursts.clear();
    for(const mesh of Object.values(this.bins))mesh.count=0;
  }
  dispose(){this.clear();this.bursts.dispose();releaseStage(this.group);}
}
function signOr(s){return s<0?-1:1;}
import {refreshAtlasSource} from './atlas-sources.js';
