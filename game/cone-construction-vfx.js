import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';
import {coneCrossings,coneProgress as p} from './cone-skill.js';
import {TAU,energySurface,setEnergy,smooth} from './melee-visuals.js';
import {column,fieldMesh,luminous} from './stage-effects.js';
import {makeGlow} from './visuals.js';

const ORANGE=0xff6c23,RED=0xf14128,GOLD=0xffb44f,HOT=0xffe8c9,ASPHALT=0x292426;
const mix=T.MathUtils.lerp;
const pulse=(age,from,peak,until)=>p(age,from,peak)*(1-p(age,peak,until));
const CENTER=cellX((RULES.cols-1)/2),WIDTH=(RULES.cols-1)*RULES.cell/2;

function terrain(style){
  const pattern={
    trench:`float line=exp(-abs(v.y+.095*sin(v.x*28.)+(n-.5)*.19)*16.);
      float ash=pow(n,2.6)*exp(-abs(v.y)*4.4);
      float sparks=pow(.5+.5*sin(v.x*107.+v.y*20.+t*12.),12.)*line;
      vec3 paint=mix(vec3(.12,.058,.036),vec3(1.,.212,.037),min(1.,line*.92+sparks));
      float a=line*.73+ash*.58+sparks*.32;`,
    caution:`float arm=pow(.5+.5*sin(r*43.-ang*4.+n*3.-t*4.),9.);
      float lava=exp(-abs(sin(ang*9.+r*11.+n*1.6))*36.)*smoothstep(.14,.38,r);
      vec3 paint=mix(vec3(.21,.087,.044),vec3(1.,.25,.043),arm*.86+lava*.13);
      float a=.39*arm+.47*n+.34*lava;`,
    suction:`float curl=pow(.5+.5*sin(ang*5.+r*25.+n*4.+t*8.),8.);
      float eye=exp(-r*8.);vec3 paint=mix(vec3(.34,.10,.040),vec3(1.,.40,.085),curl*.59+eye*.40);
      float a=eye*.86+curl*.48+n*.29;`,
  }[style];
  const mesh=fieldMesh(new T.PlaneGeometry(2,2),`void main(){
    vec2 v=(q-.5)*2.;float r=length(v),ang=atan(v.y,v.x);
    float n=.50+.29*sin(v.x*29.+v.y*37.+t*.65)+.18*cos(v.y*61.-v.x*21.);
    float edge=1.-smoothstep(.25,.90+n*.06,r);
    ${pattern}
    gl_FragColor=vec4(paint,alpha*edge*clamp(a,0.,1.));
  }`,{blending:T.NormalBlending});
  mesh.rotation.x=-Math.PI/2;mesh.position.y=.153;mesh.renderOrder=3;
  return mesh;
}

function ground(mesh,x,z,width,depth,time,alpha){
  mesh.visible=alpha>.004;
  mesh.position.x=x;mesh.position.z=z;mesh.scale.set(width,depth,1);
  mesh.material.uniforms.t.value=time;mesh.material.uniforms.alpha.value=alpha;
}

function instances(root,geometry,material,count){
  const mesh=new T.InstancedMesh(geometry,material,count);
  mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);root.add(mesh);
  return mesh;
}

function fieldDebris(world,root,count){
  const warning=new T.Shape().moveTo(0,.58).lineTo(-.65,-.44).lineTo(.65,-.44).lineTo(0,.58);
  const meshes=[
    instances(root,new T.OctahedronGeometry(.70),luminous(HOT,.89),count),
    instances(root,new T.DodecahedronGeometry(.61,0),luminous(ASPHALT,.90,T.NormalBlending),count),
    instances(root,new T.ShapeGeometry(warning),luminous(RED,.84),count),
    instances(root,new T.OctahedronGeometry(.66),luminous(ORANGE,.87),count)
  ];
  world.bloom.mark(meshes[0]);world.bloom.mark(meshes[3]);
  const totals=[0,0,0,0],pose=new T.Object3D();
  return {meshes,begin(){totals.fill(0);},put(kind,x,y,z,scale,angle,stretch=1){
    pose.position.set(x,y,z);pose.rotation.set(angle*.47,angle*.89,angle);
    pose.scale.set(scale*stretch,scale,scale);pose.updateMatrix();
    meshes[kind].setMatrixAt(totals[kind]++,pose.matrix);
  },end(){meshes.forEach((mesh,i)=>{mesh.count=totals[i];mesh.instanceMatrix.needsUpdate=true;});}};
}

function helix(index){
  const path=new T.CatmullRomCurve3(Array.from({length:64},(_,i)=>{
    const t=i/63,angle=index*TAU/3+t*TAU*1.61,r=.61*(1-t)+.087;
    return new T.Vector3(Math.cos(angle)*r,(t-.46)*1.40,Math.sin(angle)*r);
  }));
  return new T.Mesh(new T.TubeGeometry(path,60,.022+index*.008,5,false),luminous([ORANGE,HOT,GOLD][index],.78));
}

function addSpirals(world,root){
  const group=new T.Group();group.add(...[0,1,2].map(helix));root.add(group);
  for(const curl of group.children)world.bloom.mark(curl);
  return group;
}

function setSpirals(group,{x,y,z,roll,scale,spin,strength}){
  group.visible=strength>.012;group.position.set(x,y,z);group.rotation.z=roll;
  group.scale.setScalar(scale*.82);
  group.children.forEach((curl,i)=>{
    curl.rotation.y=spin*[.57,-.71,.88][i]+i*.21;
    curl.material.opacity=strength*[.79,.64,.76][i];
  });
}

export class RoadDrillStage{
  constructor(world,root,batch){
    this.escorts=batch(root,6);this.chips=fieldDebris(world,root,52);
    this.jet=instances(root,new T.ConeGeometry(.15,1.32,7),luminous(RED,.69),6);
    const twist=new T.CatmullRomCurve3(Array.from({length:36},(_,i)=>{
      const t=i/35,a=t*TAU*2.1;return new T.Vector3(Math.cos(a)*.18*(1-t),t-.45,Math.sin(a)*.18*(1-t));
    }));
    this.tail=instances(root,new T.TubeGeometry(twist,35,.028,5,false),luminous(GOLD,.82),6);
    this.spirals=addSpirals(world,root);
    this.trail=terrain('trench');this.sweep=energySurface(world,GOLD,'fan');this.sweep.rotation.x=-Math.PI/2;
    this.core=makeGlow(world.glow,HOT,1.57,0);
    this.hits=Array.from({length:6},()=>terrain('caution'));
    this.jets=Array.from({length:5},(_,i)=>column(i%2?RED:GOLD,.23,1.2+i*.12));
    root.add(this.trail,this.sweep,this.core,...this.hits,...this.jets);
    for(const node of [this.core,this.jet,this.tail,...this.jets])world.bloom.mark(node);
  }
  update(stage,u,cast,s,age,reduced,head,heat){
    const {helmet}=stage,d=cast.direction,z=laneZ(cast.lane),t=age*(reduced?.5:1);
    const lean=smooth(age,.36,s.dashEnd)*(1-smooth(age,s.brake,s.collect));
    const drive=smooth(age,s.collect,s.finish)*(1-smooth(age,s.finish,s.duration));
    const gather=smooth(age,s.reverse,s.collect),roll=-d*(lean*Math.PI/2+drive*Math.PI);
    const spin=(Math.max(0,Math.min(s.brake,age)-.21)*s.spin-p(age,s.reverse,s.collect))*TAU*(reduced?.5:1);
    const compression=1+drive*.30-gather*(1-drive)*.10,scale=mix(1,s.growth,lean)+drive*1.17;
    const x=mix(head.x,u.x+d*.68,Math.max(lean,drive)),y=mix(head.y,.79,lean)-.31*drive;
    helmet.put(0,x,y,z,scale,0,spin,roll,compression);
    helmet.material.uniforms.forge.value=Math.max(smooth(age,.02,.41)*(1-smooth(age,s.finish,s.duration)),0);
    helmet.show(1,t,heat+.75*lean+.43*drive);
    setSpirals(this.spirals,{x,y,z,roll,scale,spin,strength:Math.max(lean,drive*.78)});
    const dx=u.x-cast.x,cut=smooth(age,s.dashStart,s.dashEnd)*(1-smooth(age,s.finish,s.duration));
    ground(this.trail,(u.x+cast.x)*.5,z,Math.max(.7,Math.abs(dx)*.55+.71),.73+lean*.56,t,cut*.93);
    setEnergy(stage.fog,{width:1.86,height:.94,strength:lean*.58,age:t*.48});
    stage.fog.position.set(u.x-d*.57,.15,z);
    setEnergy(stage.crack,{width:2.38,height:1.08,strength:pulse(age,s.finish-.01,s.finish+.08,s.duration)*.92,age:p(age,s.finish,s.duration)});
    stage.crack.position.set(u.x+d*.92,.16,z);
    const finish=p(age,s.finish,s.duration);
    this.sweep.position.set(u.x,.164,z);this.sweep.rotation.z=d>0?0:Math.PI;
    setEnergy(this.sweep,{width:s.shockReach*RULES.cell*1.21,height:2.7,strength:age>=s.finish?.95*(1-finish):0,age:finish});
    this.core.position.set(u.x+d*.63,.45+.32*(1-drive),z);
    this.core.material.opacity=reduced?Math.min(.45,gather):gather*(1-finish)*(.88-drive*.30);
    this.core.scale.setScalar(.43+drive*.74+finish*1.8);
    this.jets.forEach((jet,i)=>{
      const at=s.finish+.032+i*.035,angle=(i-2)*.37;
      jet.position.set(u.x+d*(.68+i*.33),.68,laneZ(u.lane)+Math.sin(angle)*.92);
      jet.material.uniforms.t.value=t;jet.material.uniforms.alpha.value=pulse(age,at,at+.035,s.duration)*.87;
    });

    const paths=cast.crossings??coneCrossings(u,s);
    const open=smooth(age,.26,.73),spawn=smooth(age,.22,.51),close=smooth(age,s.collect,s.finish);
    let count=0;
    this.chips.begin();
    for(const [i,point] of paths.entries()){
      const startAngle=s.split*4.8*(reduced?.5:1)+i*TAU/3+(i>=3?.59:0),layer=i<3?1.19:1.93;
      const angle=age<s.split?t*4.8+i*TAU/3+(i>=3?.59:0):startAngle;
      const startX=u.x+Math.cos(angle)*layer*open,startZ=z+Math.sin(angle)*layer*.81*open;
      const departure=p(age,s.split,point.at),contact=smooth(age,s.split,point.at);
      const fromY=.83+.60*(i>=3)+.28*Math.cos(angle+i)*open;
      const f=p(age,point.at,s.reverse),back=smooth(age,s.reverse,s.collect);
      const orbitX=mix(startX,point.x,contact)+Math.sin(departure*Math.PI)*d*(i%2?.33:-.43),orbitZ=mix(startZ,laneZ(point.lane),contact);
      const orbitY=mix(fromY,.29,contact)+Math.sin(departure*Math.PI)*(1+i%3*.24)+Math.sin(f*Math.PI)*.37;
      const cx=mix(orbitX,u.x+d*.64,back),cy=mix(orbitY,.64,back),cz=mix(orbitZ,z,back);
      const hit=pulse(age,point.at,point.at+.065,point.at+.44);
      ground(this.hits[i],point.x,laneZ(point.lane),.96+hit*.65,.76+hit*.58,t,hit*.95);
      const body=(.56+.13*(i%3))*spawn*(1-back);
      if(body>.025&&close<.98){
        const tilt=t*9+i-.65*departure;
        this.escorts.put(count,cx,cy,cz,body,.16,t*23+i,tilt);
        const pose=this.escorts.obj;
        pose.position.x+=Math.sin(tilt)*.55;pose.position.y-=Math.cos(tilt)*.55;
        pose.rotateZ(Math.PI);pose.scale.set(body*.64,body*2.38,body*.63);pose.updateMatrix();
        this.jet.setMatrixAt(count,pose.matrix);
        pose.rotateY(t*9+i);pose.updateMatrix();this.tail.setMatrixAt(count++,pose.matrix);
        for(let k=0;k<(reduced?2:4);k++){
          const distance=(.29+(t*2.2+k*.26)%1)*body;
          const px=cx+Math.sin(tilt)*distance,py=cy-Math.cos(tilt)*distance;
          this.chips.put(k%3,px,py,cz+Math.sin(t*19+i+k)*.17,.077*spawn*(1-back),t*11+k,k%3===0?2.2:1);
        }
      }
    }
    const density=reduced?18:45;
    for(let i=0;i<density&&lean>.02;i++){
      const seed=i*2.399,trail=(t*(1.5+i%3*.35)+i*.257)%1;
      const dust=i%3===1,r=.36+trail*(dust?1.23:.84),spiral=t*11+i+trail*TAU;
      this.chips.put(i%3,u.x-d*(trail*(1.33+Math.abs(dx))+Math.sin(seed)*.29),.21+(1-trail)*.53+Math.abs(Math.sin(spiral))*.31,
        z+Math.cos(spiral)*r,(.05+i%4*.028)*(1-trail*.61)*lean,seed+t*13,i%3===0?2.64:1);
    }
    this.chips.end();
    this.escorts.material.uniforms.forge.value=.92;
    this.escorts.show(count,t,1.12,.85);this.jet.count=this.tail.count=count;
    this.jet.instanceMatrix.needsUpdate=this.tail.instanceMatrix.needsUpdate=true;
  }
}

const box=(w,h,d,x=0,y=0,z=0)=>new T.BoxGeometry(w,h,d).translate(x,y,z);
const stock={
  cone:()=>[[new T.ConeGeometry(.26,.70,16),ORANGE],[new T.CylinderGeometry(.335,.36,.09,8).translate(0,-.31,0),ASPHALT]],
  bollard:()=>[[new T.CylinderGeometry(.135,.19,.81,9),0xc5492a],[new T.TorusGeometry(.136,.043,5,14).rotateX(Math.PI/2).translate(0,.22,0),HOT]],
  spike:()=>[[new T.ConeGeometry(.29,.69,5),0xff8c35],[new T.TorusGeometry(.23,.052,5,14).rotateX(Math.PI/2).translate(0,-.12,0),HOT]],
  rail:()=>[[box(1.44,.30,.14),0xa35f45],[box(1.41,.053,.18,0,.095),HOT],[box(.15,.59,.16,-.55,-.18),0x65362b],
    [box(.15,.53,.16,.53,-.13),0x65362b]],
  sign:()=>[[box(.62,.62,.08,0,.19).rotateZ(Math.PI/4),ORANGE],[box(.078,.29,.09,0,.19,.03),0x42231d],
    [box(.09,.09,.09,0,-.037,.03),HOT],[box(.083,.66,.08,0,-.29),0x865a43]],
  slab:()=>[[new T.DodecahedronGeometry(.60,0).scale(1.55,.23,.77),ASPHALT],[box(.91,.04,.097,0,.09,0).rotateY(.28),ORANGE]],
  heavy:()=>[[new T.ConeGeometry(.30,.81,22),ORANGE],[new T.CylinderGeometry(.301,.335,.09,9).translate(0,-.39,0),0x51403d],
    [new T.TorusGeometry(.248,.057,5,20).rotateX(Math.PI/2).translate(0,-.21,0),GOLD]]
};

function roadProps(root,plans){
  const sets=new Map();
  for(const kind of new Set(plans.map(plan=>plan.kind))){
    const count=plans.filter(plan=>plan.kind===kind).length;
    const meshes=stock[kind]().map(([geometry,color])=>instances(root,geometry,luminous(color,.86,T.NormalBlending),count));
    sets.set(kind,{meshes,count:0});
  }
  const pose=new T.Object3D();
  return {sets,pose,begin(){for(const set of sets.values())set.count=0;},put(kind,x,y,z,size,rx,ry,rz){
    const set=sets.get(kind);if(size<=.012)return;
    pose.position.set(x,y,z);pose.rotation.set(rx,ry,rz);pose.scale.setScalar(size);pose.updateMatrix();
    for(const mesh of set.meshes)mesh.setMatrixAt(set.count,pose.matrix);
    set.count++;
  },end(alpha){for(const {meshes,count} of sets.values())for(const mesh of meshes){
    mesh.count=count;mesh.instanceMatrix.needsUpdate=true;mesh.material.opacity=alpha;
  }}};
}

function dome(color){
  const shell=fieldMesh(new T.SphereGeometry(1,32,16,0,TAU,0,Math.PI*.56),`void main(){
    float n=.52+.26*sin(q.x*73.+q.y*17.-t*8.)+.18*sin(q.x*183.-q.y*19.);
    float fringe=smoothstep(.21,.96,q.y);
    float rib=pow(.5+.5*cos(q.y*39.-t*8.+q.x*19.),7.);
    gl_FragColor=vec4(tint,alpha*fringe*(.43*n+.57*rib));
  }`,{color});
  shell.rotation.y=.27;
  return shell;
}

export class ConstructionStage{
  constructor(world,root,cast){
    this.world=world;
    this.props=roadProps(root,cast.bombs);
    this.chips=fieldDebris(world,root,105);
    this.perimeter=Array.from({length:18},(_,i)=>{
      const a=i/18*TAU;
      return {x:CENTER+Math.cos(a)*(WIDTH+1.39),z:Math.sin(a)*laneZ(RULES.lanes-1)*1.10,angle:a,kind:i%3===0?'bollard':'rail'};
    });
    this.fence=roadProps(root,this.perimeter);
    this.chain=instances(root,new T.TorusGeometry(.28,.06,5,12),luminous(GOLD,.70),72);
    this.blades=instances(root,new T.BoxGeometry(.48,.096,1.13),luminous(ORANGE,.89),21);
    this.coreLinks=instances(root,new T.TorusGeometry(.27,.055,5,10),luminous(HOT,.88),24);
    this.trails=instances(root,new T.ConeGeometry(.13,1.31,6),luminous(GOLD,.61),cast.bombs.length);
    this.curls=addSpirals(world,root);
    this.caution=terrain('caution');this.suction=terrain('suction');this.sky=energySurface(world,0x492624,'haze');
    this.sky.renderOrder=-5;this.sky.material.depthTest=false;
    this.rift=energySurface(world,RED,'rift');
    this.marked=cast.rite.targets.map(mark=>({mark,node:terrain('caution')}));
    this.lands=cast.bombs.map((_,i)=>{
      const node=terrain(i%7===2?'trench':'caution');node.position.y+=.003+(i%2)*.003;
      return node;
    });
    this.heavyWaves=cast.bombs.filter(item=>item.wave===2).map(item=>({item,mesh:dome(GOLD)}));
    this.lights=Array.from({length:6},()=>makeGlow(world.glow,ORANGE,.76,0));
    this.core=makeGlow(world.glow,HOT,2,0);this.beam=column(HOT,.69,4.40);
    this.domes=[HOT,ORANGE,RED].map(dome);
    this.groundJets=Array.from({length:7},(_,i)=>column(i%2?GOLD:ORANGE,.26,1.95+i%3*.34));
    root.add(this.caution,this.suction,this.sky,this.rift,this.core,this.beam,...this.domes,...this.groundJets,
      ...this.lands,...this.lights,...this.marked.map(item=>item.node),...this.heavyWaves.map(item=>item.mesh));
    for(const mesh of [this.blades,this.coreLinks,this.trails,this.core,this.beam,...this.domes,...this.groundJets])world.bloom.mark(mesh);
    this.pose=new T.Object3D();
    const random=seededRandom(cast.id*37+1533);
    this.particles=Array.from({length:105},(_,i)=>({seed:random()*TAU,radius:.33+random(),lift:random(),
      size:.045+random()*.11,delay:random()*.22,kind:i%3}));
  }

  drawPerimeter(age,t,s,reduced,cx,cy,cz){
    const open=smooth(age,.17,.94),recall=smooth(age,s.recall,s.catchAt),gather=smooth(age,s.absorb,s.hold);
    const alpha=open*(1-recall)*(.80-.42*gather),raise=open*(1-recall)*1.08;
    this.fence.begin();
    const pose=this.pose;
    let links=0;
    const turn=recall*TAU*1.2,cos=Math.cos(turn),sin=Math.sin(turn);
    const positions=this.perimeter.map(post=>{
      const dx=post.x-CENTER;
      return {...post,x:mix(CENTER,cx,recall)+(dx*cos-post.z*sin)*(1-recall),
        z:cz*recall+(dx*sin+post.z*cos)*(1-recall)};
    });
    for(const [i,post] of positions.entries()){
      const y=mix(raise,cy,recall)+Math.sin(i+t*2)*.13*(1-recall);
      this.fence.put(post.kind,post.x,y,post.z,(i%3===0?2.35:1.76)*open*(1-recall),0,-post.angle+Math.PI*.5-turn,.10*Math.sin(i+t));
      const next=positions[(i+1)%positions.length];
      if(alpha>.03)for(let k=0;k<4;k++){
        const step=(k+.5)/4;
        pose.position.set(mix(post.x,next.x,step),y+.39-.18*Math.sin(Math.PI*step),mix(post.z,next.z,step));
        pose.rotation.set((k+i)%2*Math.PI*.5,-post.angle+.43,.28*Math.sin(step*TAU));pose.scale.setScalar(.86*open*(1-recall));
        pose.updateMatrix();this.chain.setMatrixAt(links++,pose.matrix);
      }
      if(i%3===0){
        const light=this.lights[i/3];light.position.set(post.x,y+1.22*(1-recall),post.z);
        light.material.opacity=alpha*(reduced?.30:.53+.28*Math.sin(t*5+i));
      }
    }
    this.fence.end(alpha*.59);this.chain.count=links;this.chain.instanceMatrix.needsUpdate=true;this.chain.material.opacity=alpha*.68;
  }

  update(stage,cast,s,age,reduced,head,heat){
    const {helmet}=stage,x=cast.stageX,z=laneZ(cast.stageLane);
    const freeze=age>=s.fuse&&age<s.absorb||age>=s.hold&&age<s.drop;
    const t=freeze?(age<s.absorb?s.fuse:s.hold):age;
    const intensity=reduced?.53:1,launch=smooth(age,s.launch,s.orbit),glide=smooth(age,s.launch,s.bombard);
    const assembly=smooth(t,s.absorb,s.hold),recall=smooth(age,s.recall,s.catchAt);
    const fall=p(age,s.drop,s.impact)**2.25,roll=TAU*Math.round(s.flip*intensity)*launch+Math.PI*assembly;
    const spin=(Math.max(0,Math.min(t,s.hold)-s.absorb)+Math.max(0,age-s.drop))*s.spin*TAU*intensity;
    const offset=-cast.direction*1.55*(1-assembly);
    const cx=mix(mix(head.x,x+offset,glide),head.x,recall);
    const cz=mix(mix(head.z,z+launch*(1.37+.23*assembly)*(1-fall),glide),head.z,recall);
    const scale=mix(mix(1,s.growth*(.64+.36*assembly),launch),1,recall),tip=.34*s.growth+.15;
    const cy=mix(mix(mix(head.y,2.72+2.43*assembly,glide),tip,fall),head.y,recall)+.48*Math.sin(Math.PI*recall);
    const live=age<s.recall||recall>.22,tipY=cy-.34*scale;
    const verdictLight=1-.71*pulse(age,s.impact+.11,s.judge,s.recall+.07);
    helmet.put(0,cx,cy,cz,scale,0,spin,roll*(1-recall));
    helmet.material.uniforms.forge.value=.37+assembly*.63;
    helmet.material.depthWrite=helmet.base.depthWrite=launch<.28||assembly>.60||recall>.7;
    helmet.show(live?1:0,t*intensity,heat+.54*launch*(1-recall),(1-.43*launch*(1-assembly))*(.50+.50*verdictLight));
    const charge=launch*(1-smooth(age,s.judge,s.recall)),flash=pulse(age,s.impact-.002,s.impact+.025,s.impact+.34);
    setSpirals(this.curls,{x:cx,y:cy,z:cz,roll:Math.PI*assembly,scale:scale*.81,spin:spin+t*intensity*(1-assembly)*3,
      strength:(.18+.68*assembly)*charge*verdictLight});
    this.core.position.set(cx,assembly>.1?tipY:cy-.23,cz);
    this.core.scale.setScalar(.65+assembly*1.24+flash*1.65);
    const flicker=age>=s.hold&&age<s.drop&&!reduced?.86+.10*Math.sin(age*22):.83;
    this.core.material.opacity=(assembly*charge*flicker+flash*.37)*intensity*verdictLight;
    this.beam.position.x=x;this.beam.position.z=z;
    this.beam.material.uniforms.alpha.value=flash*.82*intensity;this.beam.material.uniforms.t.value=t;
    this.sky.position.set(x,1.3,z-.94);this.sky.quaternion.copy(this.world.camera.quaternion);
    setEnergy(this.sky,{width:11,height:6,strength:smooth(age,.04,.91)*(1-recall)*.78,age:t*.19});
    this.rift.position.set(x,3.46,z-2.26);this.rift.quaternion.copy(this.world.camera.quaternion);
    setEnergy(this.rift,{width:6.4,height:1.67,strength:pulse(age,.95,1.75,3.97)*.85,age:t*.48});
    ground(this.caution,x,z,WIDTH+1.82,laneZ(RULES.lanes-1)+1.8,t,smooth(age,.06,.96)*(1-recall)*.86);
    ground(this.suction,x,z,WIDTH+1.16,laneZ(RULES.lanes-1)+.63,t,assembly*(1-smooth(age,s.impact,s.judge))*.93);
    this.marked.forEach(({mark,node},i)=>ground(node,mark.x,laneZ(mark.lane),.76,.65,t+i*.014,
      age<s.judge?smooth(age,.04,.34)*(.79+.12*Math.sin(t*4+i)):0));
    setEnergy(stage.crack,{width:WIDTH+1.59,height:5.2,strength:pulse(age,s.impact,s.impact+.14,s.catchAt)*.99,age:p(age,s.impact,s.judge)});
    stage.crack.position.set(x,.163,z);
    setEnergy(stage.fog,{width:WIDTH+1.34,height:5.4,strength:(.58+flash*.35)*(1-recall),age:t*.36});
    stage.fog.position.set(x,.142,z);
    this.domes.forEach((mesh,i)=>{
      const start=s.impact+i*.057,tide=p(age,start,s.judge),fade=1-smooth(age,s.judge,s.recall+.11);
      const size=.22+tide*(5.3+i*.76);
      mesh.position.set(x,.15,z);mesh.scale.set(size,size*(.39+.08*i),size*.86);
      mesh.material.uniforms.t.value=t;mesh.material.uniforms.alpha.value=age>=start?tide*fade*intensity*(.53-i*.08):0;
      mesh.visible=mesh.material.uniforms.alpha.value>.005;
    });
    this.groundJets.forEach((jet,i)=>{
      const a=i*2.399,scale=.83+i*.52;
      jet.position.x=x+Math.cos(a)*scale;jet.position.z=z+Math.sin(a)*scale*.75;
      const at=s.impact+.051+i*.034;
      jet.material.uniforms.alpha.value=pulse(age,at,at+.072,s.recall)*.75*intensity*verdictLight;
      jet.material.uniforms.t.value=t;
    });
    this.drawPerimeter(age,t,s,reduced,cx,cy,cz);
    this.drawDrillRings(cx,cy,cz,assembly,recall,age,s,spin,intensity);
    this.drawObstacles(cast,s,age,t,{x,z,cx,cy,cz,assembly,recall,launch});
    this.drawDebris(cast,s,age,t,{x,z,cx,cz,tipY,assembly,recall,reduced});
    for(const {item,mesh} of this.heavyWaves){
      const wave=p(t,item.at,item.at+.43),size=.22+wave*2.53;
      mesh.position.set(item.x,.17,laneZ(item.lane));mesh.scale.set(size,size*.36,size*.84);
      mesh.material.uniforms.t.value=t;
      mesh.material.uniforms.alpha.value=t>=item.at?(1-wave)**2*(1-assembly)*intensity*.59:0;
      mesh.visible=mesh.material.uniforms.alpha.value>.005;
    }
  }

  drawDrillRings(x,y,z,assembly,recall,age,s,spin,intensity){
    const pose=this.pose,strength=assembly*(1-smooth(age,s.judge,s.recall))*(1-recall);
    this.blades.count=strength>.02?21:0;
    for(let i=0;i<this.blades.count;i++){
      const layer=Math.floor(i/7),angle=i*TAU/7+spin*[.63,-.57,.42][layer],r=(2.16-layer*.61)*assembly;
      pose.position.set(x+Math.cos(angle)*r,y+1.83-layer*1.25,z+Math.sin(angle)*r);
      pose.rotation.set(.25*assembly,-angle,.29+layer*.24);pose.scale.setScalar(strength*(1.50-layer*.16));
      pose.updateMatrix();this.blades.setMatrixAt(i,pose.matrix);
    }
    this.blades.material.opacity=strength*.82;this.blades.instanceMatrix.needsUpdate=true;
    this.coreLinks.count=strength>.04?24:0;
    for(let i=0;i<this.coreLinks.count;i++){
      const angle=i*TAU/8-spin*.64,layer=Math.floor(i/8),r=(1.66-layer*.41)*assembly;
      pose.position.set(x+Math.cos(angle)*r,y+1.74-layer*1.23+(i%2)*.081,z+Math.sin(angle)*r);
      pose.rotation.set(i%2*Math.PI*.5,-angle+.34,.34);pose.scale.setScalar(strength*.94);
      pose.updateMatrix();this.coreLinks.setMatrixAt(i,pose.matrix);
    }
    this.coreLinks.material.opacity=strength*intensity;this.coreLinks.instanceMatrix.needsUpdate=true;
  }

  drawObstacles(cast,s,age,t,{x,z,cx,cy,cz,assembly,recall,launch}){
    const d=cast.direction,pose=this.pose;
    const visible=smooth(age,s.launch,s.orbit)*(1-smooth(age,s.catchAt,s.duration));
    const tide=p(age,s.impact,s.recall),shatter=age>=s.impact;
    let trails=0;
    this.props.begin();
    for(const [i,item] of cast.bombs.entries()){
      const landZ=laneZ(item.lane),offset=item.angle;
      const flyAt=item.at-.40-item.depth*.12;
      const descent=p(t,flyAt,item.at)**1.34;
      const groundTime=Math.max(0,t-item.at);
      const aeroX=item.x+Math.sin(offset)*(.53+item.depth*1.42)-d*item.wave*.71,aeroZ=landZ*.70+Math.cos(offset)*1.16;
      const floatY=1.82+item.depth*1.97+Math.sin(t*2+offset)*.19;
      const y=mix(floatY,.31+item.size*.13,descent)+Math.sin(groundTime*12)*.24*Math.exp(-groundTime*9);
      const skid=item.wave===1?d*groundTime*.82*Math.exp(-groundTime*1.4):0;
      let ox=mix(aeroX,item.x+skid,descent),oz=mix(aeroZ,landZ,descent);
      let oy=y,scale=item.size*visible*(1-assembly),spin=offset+t*.67+descent*(1.2+item.depth*4.8);
      if(assembly>0){
        const r=1-assembly,a=assembly*TAU*(i%2?1:-1);
        const dx=ox-x,dz=oz-z;
        ox=cx+(dx*Math.cos(a)-dz*Math.sin(a))*r;oz=cz+(dx*Math.sin(a)+dz*Math.cos(a))*r;
        oy=mix(y,cy,assembly)+Math.sin(a+offset)*r*.63;
      }
      if(shatter){
        const r=(2.16+item.depth*4.82)*Math.sin(tide*Math.PI*.52)*(1-recall),a=offset+recall*TAU*1.85;
        ox=mix(x,cx,recall)+Math.cos(a)*r;oz=mix(z,cz,recall)+Math.sin(a)*r*.70;
        oy=mix(.42,cy,recall)+Math.sin(tide*Math.PI*.94)*(1.02+item.depth*1.47)*(1-recall);
        scale=item.size*.78*smooth(age,s.impact,s.impact+.123)*(1-recall);spin+=tide*4;
      }
      this.props.put(item.kind,ox,oy,oz,scale,spin*.49,spin,spin*.77);
      if(scale>.02&&descent<1){
        pose.position.set(ox-d*item.wave*.14,oy+scale*.58,oz);pose.rotation.set(.17,offset,-d*.32*item.wave);
        pose.scale.set(scale*.76,scale*(1.1+.82*descent),scale*.76);pose.updateMatrix();this.trails.setMatrixAt(trails++,pose.matrix);
      }
      const glow=age<item.at?smooth(age,flyAt,item.at)*.67:Math.max(0,1-groundTime*.77)*(1-assembly)*(1-tide);
      const at=item.wave===2?1.98:item.wave===1?1.50:1.08;
      ground(this.lands[i],item.x,landZ,at,at*.63,t,glow*visible);
    }
    this.props.end((shatter?.50:.86)*(1-recall));
    this.trails.count=trails;this.trails.instanceMatrix.needsUpdate=true;
  }

  drawDebris(cast,s,age,t,{x,z,cx,cz,tipY,assembly,recall,reduced}){
    this.chips.begin();
    const particles=reduced?48:this.particles.length;
    const blast=p(age,s.impact,s.recall),ramp=smooth(age,s.bombard,s.bombard+.38);
    for(let i=0;i<particles;i++){
      const v=this.particles[i],source=cast.bombs[i%cast.bombs.length];
      if(age<source.at&&age<s.impact)continue;
      const ageFromLand=Math.max(0,t-source.at),spread=Math.min(.76,ageFromLand)*v.radius;
      const a=v.seed+assembly*TAU*2*(i%2?1:-1)+recall*TAU*2.1;
      let px=mix(source.x,cx,assembly)+Math.cos(a)*spread*(1-assembly);
      let pz=mix(laneZ(source.lane),cz,assembly)+Math.sin(a)*spread*(1-assembly);
      let py=mix(.17+Math.max(0,Math.sin(ageFromLand*9)*.45*v.lift)*Math.exp(-ageFromLand*3),tipY,assembly);
      let size=v.size*ramp*(1-assembly*.85)*(v.kind===0?Math.exp(-ageFromLand*3):1);
      if(age>=s.impact){
        const distance=v.radius*4.7*(1-(1-blast)**1.55)*(1-recall);
        px=mix(x,cx,recall)+Math.cos(a)*distance;pz=mix(z,cz,recall)+Math.sin(a)*distance*.82;
        py=.19+Math.sin(blast*Math.PI*.79)*v.lift*3.54*(1-recall)+Math.sin(recall*Math.PI)*.55;
        size=v.size*(1-recall)*p(age,s.impact+v.delay*.38,s.impact+.10+v.delay*.38);
      }
      if(size>.014)this.chips.put(v.kind,px,py,pz,size,t*14+a,v.kind===0?2.56:1);
    }
    const rings=assembly*(1-smooth(age,s.impact,s.judge)),density=reduced?10:23;
    if(rings>.04)for(let layer=0;layer<3;layer++)for(let i=0;i<density;i++){
      const angle=i/density*TAU+t*[7.8,-5.5,6.2][layer]+layer*.40;
      const r=(1.93-layer*.53)*rings*(.81+(i%5)*.084);
      const y=tipY+.28+layer*.79+Math.sin(angle*3+i)*.17;
      this.chips.put([3,1,0][layer],cx+Math.cos(angle)*r,y,cz+Math.sin(angle)*r,
        [.087,.14,.061][layer]*rings,angle*1.9,layer===1?1:2.73);
    }
    this.chips.end();
  }
}
