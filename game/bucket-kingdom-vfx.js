import * as T from './three.js';
import {RULES,laneZ,seededRandom} from './config.js';
import {bucketProgress as p} from './bucket-skill.js';
import {smooth} from './melee-visuals.js';
import {BLUE,FIRE,ICE,STEEL,METAL_QUALITY,METAL_MOTION,LiquidTube,batch,beam,connectBeam,field,gearGeometry,mesh,metal,metalCracks,
  ring3D,setField,setPose,showBatch} from './bucket-metal.js';
import {TAU,column,fieldMesh,luminous} from './stage-effects.js';
import {makeGlow} from './visuals.js';

const mix=T.MathUtils.lerp;
const arc=(t,a,b,c)=>smooth(t,a,b)*(1-smooth(t,b,c));
const AXIS=new T.Vector3(0,1,0);

function makeGod(world,env,root){
  const god=new T.Group();root.add(god);
  const cold=metal(env,0x64829e,.29),edge=metal(env,STEEL,.20),dark=metal(env,0x253547,.36),wire=metal(env,0x57748f,.26);
  const seams=metalCracks(cold);
  const parts=[];
  function piece(x,y,z,shape,material=cold){const node=mesh(god,shape,material);parts.push({node,x,y,z});return node;}
  const box=(x,y,z,w,h,d,mat)=>piece(x,y,z,new T.BoxGeometry(w,h,d),mat);
  piece(0,3.78,0,new T.CylinderGeometry(.51,.36,1.38,9),dark);
  for(let i=0;i<5;i++)piece(0,3.59+i*.16,.10,new T.TorusGeometry(.38+i*.024,.066,6,20).rotateX(Math.PI/2),wire);
  piece(0,4.56,.06,new T.DodecahedronGeometry(.74,0).scale(1.16,.71,.53));
  const chest=piece(0,4.54,.48,new T.CylinderGeometry(.29,.34,.24,12).rotateX(Math.PI/2),dark);
  const rotor=piece(0,4.54,.64,gearGeometry(11,.22,.30,.052),edge);
  const surge=mesh(god,new T.SphereGeometry(.149,18,11),luminous(ICE,.85),0,4.54,.68);
  world.bloom.mark(surge);
  const head=piece(0,5.20,.04,new T.DodecahedronGeometry(.47,0).scale(.91,1.03,.72));
  box(0,5.15,.345,.51,.17,.13,dark);box(0,4.96,.30,.36,.18,.19,edge);
  const eyes=[],arms=[];
  for(const [i,side] of [-1,1].entries()){
    piece(side*.16,5.59,-.045,new T.ConeGeometry(.099,.42,6),edge).rotation.z=-side*.26;
    const eye=mesh(god,new T.BoxGeometry(.151,.062,.082),luminous(ICE,0),side*.142,5.17,.435);
    eyes.push(eye);world.bloom.mark(eye);
    const base=piece(side*.83,4.70,0,new T.IcosahedronGeometry(.49,1).scale(1.29,.72,.96));
    base.rotation.z=side*.15;
    for(let j=0;j<3;j++)box(side*(.84+j*.097),4.88+j*.11,.036,.72-j*.067,.108,.56-j*.06,edge).rotation.z=-side*.20;
    const arm=new T.Group();arm.position.set(side*.92,4.59,0);god.add(arm);
    const joints=mesh(arm,gearGeometry(9,.235,.305,.14),edge,side*.65,.04,.035);
    mesh(arm,new T.CylinderGeometry(.132,.192,.84,12).rotateZ(Math.PI/2),wire,side*.38,.025,0);
    mesh(arm,new T.DodecahedronGeometry(.37,0).scale(1.33,.49,.59),cold,side*1.00,-.015,0);
    mesh(arm,new T.IcosahedronGeometry(.26,1),edge,side*1.37,-.02,.01);
    for(let j=0;j<3;j++)mesh(arm,new T.BoxGeometry(.16,.096,.12),edge,side*1.52,-.09+j*.084,.16);
    arms.push({arm,joints,side});
    const leg=piece(side*.37,1.46,0,new T.CylinderGeometry(.27,.34,2.84,9),dark);
    leg.rotation.z=side*.064;
    box(side*.53,.18,.12,.62,.44,.77,cold);
  }
  const palette=[cold,edge,dark,wire].map(material=>({material,color:material.color.clone(),env:material.envMapIntensity}));
  return {god,parts,eyes,arms,seams,head,chest,rotor,surge,palette};
}

function planet(world,env,root,hot,quality){
  const group=new T.Group();root.add(group);
  const mat=metal(env,hot?0x954b3b:0x739ac4,hot?.28:.17,hot?1:0),seams=metalCracks(mat,hot);
  const shell=mesh(group,new T.SphereGeometry(1,quality.facets,Math.ceil(quality.facets*.66)),mat);
  const bumps=batch(group,hot?new T.IcosahedronGeometry(1,0):new T.ConeGeometry(.26,1,5),
    metal(env,hot?0xef7856:0xbedee7,.23,hot?1:0),METAL_QUALITY.full.facets);
  const ring=ring3D(group,hot?FIRE:BLUE,1.1,.042);world.bloom.mark(ring);
  const glow=makeGlow(world.glow,hot?FIRE:BLUE,2,0);group.add(glow);world.bloom.mark(glow);
  const pose=new T.Object3D(),normal=new T.Vector3();
  const facets=Array.from({length:METAL_QUALITY.full.facets},(_,i)=>{
    const y=1-(i+.5)/METAL_QUALITY.full.facets*2,a=i*2.3999,r=Math.sqrt(1-y*y);
    return {direction:new T.Vector3(Math.cos(a)*r,y,Math.sin(a)*r),size:.19+(i%5)*.088};
  });
  return {group,shell,bumps,ring,glow,seams,pose,normal,facets,hot};
}

function wave(color){
  return fieldMesh(new T.SphereGeometry(1,36,17,0,TAU,0,Math.PI*.58),`void main(){
    float n=.58+.28*sin(q.x*111.+q.y*41.-t*8.)+.13*sin(q.x*59.-q.y*92.);
    float arch=smoothstep(.26,.89,q.y);
    float ribbon=pow(.5+.5*sin(q.y*29.+q.x*16.-t*7.),8.);
    gl_FragColor=vec4(tint,alpha*arch*(.64*n+.47*ribbon));
  }`,{color});
}

function lightning(root,world){
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(5*3*18*3),3).setUsage(T.DynamicDrawUsage));
  const lines=new T.LineSegments(geometry,new T.LineBasicMaterial({color:ICE,transparent:true,opacity:0,depthWrite:false,
    blending:T.AdditiveBlending,toneMapped:false}));
  lines.frustumCulled=false;root.add(lines);world.bloom.mark(lines);return lines;
}

export class MechanicalKingdom{
  constructor(world,env,root,cast,q){
    this.world=world;this.forge=makeGod(world,env,root);
    this.planets=[planet(world,env,root,false,q),planet(world,env,root,true,q)];
    this.gears=Array.from({length:6},(_,i)=>{
      const ring=mesh(root,gearGeometry(13+i%3,.51,.71,.16),metal(env,i%2?0x85abc8:0x96c9e0,.24));
      ring.visible=false;return ring;
    });
    this.chains=batch(root,new T.TorusGeometry(.139,.036,5,12).scale(1.18,.78,1),metal(env,0xa7bdc7,.29),12*METAL_QUALITY.full.links);
    this.chainLines=Array.from({length:12},(_,i)=>beam(root,i%3?BLUE:ICE,.023));
    const stock=[new T.TorusGeometry(.37,.088,6,15),gearGeometry(9,.34,.47,.14),new T.CylinderGeometry(.27,.28,.19,9),
      new T.BoxGeometry(.90,.14,.48),new T.DodecahedronGeometry(.37,0).scale(1.27,.57,.89),new T.IcosahedronGeometry(.36,1),
      new T.TorusGeometry(.44,.034,5,20),new T.SphereGeometry(.31,10,7)];
    this.parts=stock.map((geo,i)=>batch(root,geo,metal(env,[0x9aadc7,STEEL,0x6486ac,0xabc6d5,0xff9e68][i%5],.22+i%3*.09),
      Math.ceil(METAL_QUALITY.full.orbit/stock.length)));
    this.sky=field(root,'haze');this.sky.material.depthTest=false;this.sky.renderOrder=-8;
    this.ground=field(root,'magnetic');this.ironSand=field(root,'spiral');this.cracks=field(root,'molten',true);
    this.sigils=cast.rite.targets.map(t=>({target:t,mesh:field(root,'magnetic'),sand:field(root,'spiral')}));
    this.liquid=new LiquidTube(root,env,{detail:q.tube});
    this.tornado=new LiquidTube(root,env,{detail:q.tube,hot:false});
    this.cores=[makeGlow(world.glow,BLUE,1.1,0),makeGlow(world.glow,0xff6342,1.1,0)];
    this.flash=makeGlow(world.glow,0xfff5dc,2,0);root.add(this.flash,...this.cores);
    this.polesArc=lightning(root,world);this.eyes=[beam(root,ICE,.080),beam(root,ICE,.080)];
    this.waves=[BLUE,0xff623a,STEEL].map(color=>{const dome=wave(color);root.add(dome);return dome;});
    this.columns=Array.from({length:5},(_,i)=>{const jet=column(i%2?BLUE:ICE,.45,3.2+i%3*.59);root.add(jet);return jet;});
    for(const node of [...this.cores,this.flash,...this.chainLines,...this.eyes,...this.columns,...this.waves])world.bloom.mark(node);
    this.pose=new T.Object3D();this.a=new T.Vector3();this.b=new T.Vector3();this.point=new T.Vector3();
    const random=seededRandom(cast.id*177+9135);
    this.slots=Array.from({length:METAL_QUALITY.full.orbit},(_,i)=>({a:random()*TAU,depth:random(),radius:.7+random(),
      side:i%2?1:-1,turn:.5+random()*.7,pace:random(),kind:i%8}));
  }

  godPose(cast,s,age,t,q,gather,impact){
    const {god,parts,eyes,arms,seams,rotor,surge,palette}=this.forge;
    const build=smooth(age,s.assemble,s.awaken),breakup=smooth(age,s.collision+.09,s.recall),open=smooth(age,s.awaken,s.awaken+.24);
    const amount=build*(1-breakup),size=(s.godScale*1.08)/5.82;
    const x=cast.stageX-cast.direction*.89,z=laneZ(cast.stageLane)-1.66;
    god.visible=amount>.008;god.position.set(x,3.17-5.20*size-(1-build)*1.46-breakup*.78,z);
    god.scale.setScalar(size);god.rotation.y=.12*Math.sin(t*.81);
    for(const [i,part] of parts.entries()){
      const slot=smooth(age,s.assemble+(i%7)*.135,s.awaken-.04),throwOff=breakup*(i%3===0?1.45:.87);
      const a=i*2.399+t*.56;
      part.node.visible=slot>.033&&throwOff<.99;
      part.node.position.set(part.x+Math.cos(a)*(1-slot)*.86+Math.cos(a)*throwOff,part.y+(1-slot)*(.5+i%4*.16)+throwOff*.58,
        part.z+Math.sin(a)*(1-slot)*.89+throwOff*.32);
      part.node.scale.setScalar(slot*(1-throwOff*.95));part.node.rotation.y=t*.72*(1-slot)+throwOff*6.1;
    }
    const focus=1-.81*arc(age,s.hold-.14,s.hold,s.collision+.061);
    for(const {material,color,env} of palette){material.color.copy(color).multiplyScalar(focus);material.envMapIntensity=env*focus;}
    rotor.rotation.z=t*(METAL_MOTION.forgeSpindle[0]+open*METAL_MOTION.forgeSpindle[1]);
    seams.t.value=t;seams.charge.value=(.51+buildingFlares(age,s.assemble,s.awaken))*amount*focus;
    for(const {arm,joints,side} of arms){
      arm.visible=build>.17;arm.scale.setScalar(amount);
      arm.rotation.set(.18+gather*.44,-side*(.17+gather*.67),side*(.34*open-.29*Math.sin(t*8)*open*(1-gather)-gather*.79+impact*.52));
      joints.rotation.z=side*t*5.9;
    }
    surge.material.opacity=amount*(.54+.38*open)*focus;surge.scale.setScalar(.20+.28*open);
    eyes.forEach((eye,i)=>{
      eye.material.opacity=open*amount*focus;
      this.a.copy(eye.position);god.localToWorld(this.a);this.world.scene.worldToLocal(this.a);
      this.b.copy(this.a);this.b.y+=2.4;this.b.z-=1.4+i*.3;
      connectBeam(this.eyes[i],this.a,this.b,arc(age,s.awaken-.05,s.awaken+.12,s.awaken+.55)*q.flash*.68);
    });
  }

  drawPlanets(cast,s,age,t,q){
    const charge=smooth(age,1.48,s.assemble+.12),pull=smooth(age,s.converge,s.hold);
    const squeeze=arc(age,s.collision-.002,s.collision+.062,s.collision+.146),crash=smooth(age,s.collision+.06,s.collision+.172);
    const orbit=p(t,s.converge,s.hold),theta=orbit*TAU*s.planetTurns;
    const center=cast.stageX,z=laneZ(cast.stageLane);
    for(const [i,planet] of this.planets.entries()){
      const side=i===0?-1:1,a=theta*side+(i===0?Math.PI:0),radius=mix(2.69,1.50,pull),reach=mix(radius,.69,squeeze);
      const hover=.30*(1-pull),bearing=reach*Math.cos(a);
      planet.group.position.set(center+bearing,2.16+hover+side*Math.sin(theta)*.86,
        z-.65+Math.sin(a)*Math.max(.48,1.70*(1-pull))+side*Math.sin(theta)**2*.37);
      const size=(.28+charge*.39+pull*.70)*(1-crash*.80);
      planet.group.visible=charge>.004&&crash<.99;
      planet.group.scale.set(size*(1-squeeze*.36),size*(1+squeeze*.21),size*(1+squeeze*.24));
      planet.shell.rotation.set(t*METAL_MOTION.planetTilt,t*METAL_MOTION.planetSpin*(i%2?-1:1),.42*t);
      planet.ring.rotation.set(.67,a+t*.87,a*.53);planet.ring.material.opacity=charge*(.34+pull*.54)*(1-crash)*q.flash;
      planet.seams.t.value=t;planet.seams.charge.value=charge*(.38+pull*1.1+squeeze*2.36);
      planet.glow.material.opacity=charge*(.13+.25*pull)*(1-crash);planet.glow.scale.setScalar(2.4+pull*.32);
      const facets=planet.group.visible?Math.min(q.facets,planet.facets.length):0;
      for(let j=0;j<facets;j++){
        const v=planet.facets[j];
        planet.normal.copy(v.direction).applyEuler(planet.shell.rotation);
        planet.pose.position.copy(planet.normal).multiplyScalar(.97+crash*j*.021);
        planet.pose.quaternion.setFromUnitVectors(AXIS,planet.normal);
        const height=v.size*(.48+pull*.76+squeeze*.53);
        planet.pose.scale.set(height,planet.hot?height*.63:height*1.31,height);
        setPose(planet.bumps,j,planet.pose);
      }
      showBatch(planet.bumps,facets);
      this.cores[i].position.copy(planet.group.position);this.cores[i].scale.setScalar(.85+pull*.55);
      this.cores[i].material.opacity=charge*(1-crash)*.35*q.flash;
    }
  }

  drawArmory(cast,s,age,t,q,head){
    const x=cast.stageX,z=laneZ(cast.stageLane),d=cast.direction;
    const wind=smooth(age,.88,s.assemble),join=smooth(age,s.assemble,s.awaken),pull=smooth(age,s.converge,s.hold);
    const hit=smooth(age,s.collision+.05,s.recall),recall=smooth(age,s.recall,s.catchAt),send=smooth(age,s.awaken,s.converge);
    const counts=Array(this.parts.length).fill(0),pose=this.pose;
    for(let i=0;i<q.orbit;i++){
      const slot=this.slots[i];
      let a=slot.a+t*slot.turn*slot.side,r=(2.26+slot.radius*2.75)*wind;
      let px=x+Math.cos(a)*r,y=.22+wind*(1.40+slot.depth*2.61+Math.sin(a)*.34),pz=z+Math.sin(a)*r*.68;
      const seat=(i%12)/12*TAU,targetX=x+Math.cos(seat)*2.30-d*.46,targetZ=z+Math.sin(seat)*.53-.91;
      const merge=smooth(age,s.assemble+slot.pace*.40,s.awaken);
      const nucleus=this.planets[i%2].group.position;
      px=mix(mix(px,targetX,merge),nucleus.x,pull);y=mix(mix(y,1.27+(i%5)*.48,merge),nucleus.y,pull);
      pz=mix(mix(pz,targetZ,merge),nucleus.z,pull);
      let scale=(.71+slot.depth*.67)*wind*(1-join*.80)*(1-pull);
      if(age>=s.collision+.05){
        r=(3.88+slot.radius*2.79)*hit;a=slot.a+recall*TAU*1.94;
        px=mix(x+Math.cos(a)*r,head.x,recall);pz=mix(z+Math.sin(a)*r*.76,head.z,recall);
        y=mix(2.25+Math.sin(hit*Math.PI)*slot.depth*2.53-hit*1.35,head.y,recall);
        scale=(.54+slot.depth*.75)*hit*(1-recall);}
      if(scale<.011)continue;
      pose.position.set(px,y,pz);pose.rotation.set(a,slot.pace+t*METAL_MOTION.armorySpin,Math.sin(a)*.81);
      pose.scale.setScalar(scale*(1+send*.23));setPose(this.parts[slot.kind],counts[slot.kind]++,pose);
    }
    this.parts.forEach((mesh,i)=>showBatch(mesh,counts[i]));
    for(const [i,gear] of this.gears.entries()){
      const open=smooth(age,s.assemble+i*.096,s.awaken),power=open*(1-smooth(age,s.collision,s.recall));
      const a=i/6*TAU+.54*send+t*.31,r=2.66+send*1.64;
      const flare=arc(age,s.awaken+i*.045,s.awaken+.29+i*.073,s.converge+.04);
      gear.visible=power>.011;
      gear.position.set(mix(x+Math.cos(a)*r,this.planets[i%2].group.position.x,pull),
        mix(2.44+Math.sin(a)*1.11+flare*.34,this.planets[i%2].group.position.y,pull),
        mix(z-1.51+Math.sin(a*1.38)*1.16+flare*2.4,this.planets[i%2].group.position.z,pull));
      gear.rotation.set(.39+Math.cos(a)*.54,.34+Math.sin(a)*.42,t*(i%2?-1:1)*(METAL_MOTION.gearSpin[0]+send*METAL_MOTION.gearSpin[1]));
      gear.scale.setScalar(power*(1-pull*.87)*(1.29+flare*.69));
    }
  }

  drawChains(cast,s,age,t,q){
    const targets=cast.rite.targets,pose=this.pose,x=cast.stageX,z=laneZ(cast.stageLane);
    const come=smooth(age,s.assemble,s.awaken-.03),sweep=smooth(age,s.awaken,s.awaken+.23),gather=smooth(age,s.converge,s.hold);
    let slots=0;
    for(let i=0;i<12;i++){
      const a=i/12*TAU+t*METAL_MOTION.chainOrbit,target=targets[i%targets.length],lane=laneZ(target.lane),lead=smooth(age,s.awaken+i*.012,s.awaken+.34+i*.012);
      const light=come*(1-gather)*(1-smooth(age,s.collision,s.recall)),nucleus=this.planets[i%2].group.position;
      const ax=mix(x+Math.cos(a)*4.02,nucleus.x,gather),az=mix(z-1.71+Math.sin(a)*1.41,nucleus.z,gather);
      const bx=mix(x+Math.cos(a+.89)*4.22,target.x,lead),bz=mix(z+Math.sin(a+.89)*2.42,lane,lead),end=mix(2.57,.61,lead);
      this.a.set(ax,3.93,az);this.b.set(mix(bx,nucleus.x,gather),end,mix(bz,nucleus.z,gather));
      connectBeam(this.chainLines[i],this.a,this.b,lead*light*.34*q.flash);
      if(light<.017)continue;
      for(let j=0;j<q.links;j++){
        const w=(j+.5)/q.links;
        pose.position.copy(this.a).lerp(this.b,w);pose.position.x+=Math.sin(w*Math.PI)*Math.cos(a*2)*.39;
        pose.position.y-=Math.sin(w*Math.PI)*(.67-.27*sweep);
        pose.rotation.set(j%2*Math.PI/2,a+.23,(j%2)*.43+Math.sin(a)*.47);pose.scale.setScalar(light*(.97+lead*.47));
        setPose(this.chains,slots++,pose);
      }
    }
    showBatch(this.chains,slots);
  }

  drawElectrical(cast,s,age,t,q){
    const x=cast.stageX,z=laneZ(cast.stageLane);
    const opposite=arc(age,1.39,2.15,s.converge),charge=arc(age,s.converge,s.hold,s.collision+.10);
    const blast=arc(age,s.collision+.04,s.collision+.15,s.judge+.10),scale=Math.max(opposite*.35,charge*.89,blast);
    this.polesArc.visible=scale>.012;this.polesArc.material.opacity=scale*q.flash*.86;
    if(!this.polesArc.visible)return;
    const attr=this.polesArc.geometry.attributes.position;
    let count=0;
    for(let i=0;i<5;i++)for(let branch=0;branch<(q.flash<.6?1:q.flash<.8?2:3);branch++){
      const a=this.a,b=this.b;
      if(blast>0){a.set(x-5.7,1.1+i*.32,z+(i-2)*RULES.laneGap);b.set(x+5.9,.28+i*.13,z+(i-2)*RULES.laneGap);}
      else {a.copy(this.planets[0].group.position);b.copy(this.planets[1].group.position);}
      for(let j=0;j<9;j++)for(let k=0;k<2;k++){
        const f=(j+k)/9,envelope=Math.sin(f*Math.PI);
        this.point.copy(a).lerp(b,f);
        this.point.y+=Math.sin(f*97.+i*8+branch+t*23)*envelope*(.31+branch*.22);
        this.point.z+=Math.sin(f*75.8-i*7+branch+t*15)*envelope*(.27+branch*.16);
        attr.setXYZ(count++,this.point.x,this.point.y,this.point.z);
      }
    }
    attr.needsUpdate=true;this.polesArc.geometry.setDrawRange(0,count);
  }

  update(entry,cast,s,age,q,head){
    const t=age>=s.hold&&age<s.collision?s.hold:age,x=cast.stageX,z=laneZ(cast.stageLane),d=cast.direction;
    const fieldOn=smooth(age,.06,s.levitate),surround=fieldOn*(1-smooth(age,s.recall,s.duration));
    const gather=smooth(age,s.converge,s.hold),bind=arc(age,s.awaken,s.awaken+.27,s.converge+.16);
    const impact=arc(age,s.collision+.058,s.collision+.17,s.judge+.17),fallout=smooth(age,s.collision+.091,s.recall);
    const focus=1-.78*arc(age,s.hold-.10,s.hold,s.collision+.05);
    const recall=smooth(age,s.recall,s.catchAt),trim=smooth(age,s.judge-.075,s.judge+.069);
    const cap=entry.helmet,capScale=(1-smooth(age,.37,.96))+smooth(age,s.catchAt-.20,s.catchAt);
    cap.group.visible=capScale>.014;cap.group.position.copy(head);cap.group.position.y+=Math.sin(recall*Math.PI)*.49;
    cap.group.scale.setScalar(capScale);cap.group.rotation.set(.27*recall,(1-capScale)*3.97,-d*.14*recall);
    cap.seams.t.value=t;cap.seams.charge.value=surround*1.27;
    this.sky.quaternion.copy(this.world.camera.quaternion);
    setField(this.sky,x,1.94,z-1.8,10.6,6.1,t,surround*.89);
    setField(this.ground,x,.153,z,7.18,5.88,t,(surround*(.78-.36*gather)+impact*.28)*focus);
    setField(this.ironSand,x,.158,z,6.65,5.24,t,(bind*.68+gather*(1-fallout)*.47)*focus);
    setField(this.cracks,x,.164,z,7.10,5.30,t,impact*(1-.30*trim)*.83);
    for(const [i,{target,mesh,sand}] of this.sigils.entries()){
      const rise=age<s.judge?surround:0;
      setField(mesh,target.x,.171,laneZ(target.lane),.80,.62,t+i*.027,rise*.89*focus);
      setField(sand,target.x,.176,laneZ(target.lane),.70,.54,t+i*.032,rise*bind*.73);
    }
    this.drawPlanets(cast,s,age,t,q);this.godPose(cast,s,age,t,q,gather,impact);
    this.drawArmory(cast,s,age,t,q,head);this.drawChains(cast,s,age,t,q);this.drawElectrical(cast,s,age,t,q);
    const river=bind*(1-gather*.9)+impact*.91;
    this.liquid.update((u,v)=>v.set(x-3.2+u*8.14,.24+Math.sin(u*Math.PI)*(.36+river*.64)+Math.sin(t*11+u*24)*.24,
      z-1.55+Math.sin(t*6-u*9)*u*1.10),u=>.10+Math.sin(u*Math.PI)*.75, t,river);
    const whirl=t*METAL_MOTION.tornadoSpin;
    this.tornado.update((u,v)=>v.set(x+2.76+Math.cos(whirl+u*TAU*2.15)*(1.38-u*.83),.25+u*3.19,
      z+Math.sin(whirl+u*TAU*2.15)*(1.38-u*.83)),u=>.10+.32*Math.sin(u*Math.PI),t,bind*.91);
    this.flash.position.set(x,2.06,z);this.flash.scale.setScalar(.75+impact*4.6);
    this.flash.material.opacity=impact*q.flash*(.73-.58*trim)*this.world.flashScale;
    this.waves.forEach((wave,i)=>{
      const start=s.collision+.09+i*.068,f=p(age,start,s.judge),r=.25+f*(5.63+i*.89);
      wave.visible=f>0&&age<s.recall+.06;wave.position.set(x,.15,z);wave.rotation.y=t*(i%2?-2.9:2.9);
      wave.scale.set(r,r*(.45+i*.083),r*.91);wave.material.uniforms.t.value=t;
      wave.material.uniforms.alpha.value=.59*f*(1-smooth(age,s.judge,s.recall+.06))*q.flash;
    });
    this.columns.forEach((jet,i)=>{
      jet.position.x=x+(i-2)*1.04;jet.position.z=z+(i-2)*RULES.laneGap;
      const at=s.collision+.147+i*.052;jet.material.uniforms.t.value=t;
      jet.material.uniforms.alpha.value=arc(age,at,at+.075,s.recall)*(.79-trim*.42)*q.flash*this.world.flashScale;
    });
    this.drawSand(entry,cast,s,age,t,q,head,{x,z,surround,gather,bind,fallout,recall});
  }

  drawSand(entry,cast,s,age,t,q,head,{x,z,surround,gather,bind,fallout,recall}){
    const disassemble=smooth(age,.29,.93),lift=smooth(age,s.levitate,s.assemble);
    const flash=arc(age,s.collision+.07,s.collision+.23,s.recall);
    entry.cloud.render(q.particles,(v,pose,i)=>{
      const a=v.a+t*METAL_MOTION.bucketDust[i%2]+recall*TAU*1.21;
      let px=head.x+Math.cos(a)*v.r*disassemble,py=head.y+(v.lift-.33)*1.43*disassemble,pz=head.z+Math.sin(a)*v.r*.82;
      const current=v.lift*1.74+Math.sin(a+.52)*.40;
      px=mix(px,x+Math.cos(a)*(2.1+v.r*3.15),lift);pz=mix(pz,z+Math.sin(a)*(1.2+v.r*2.76),lift);
      py=mix(py,.25+v.lift*2.83+current*bind,lift);
      if(bind>.02){const mark=cast.rite.targets[i%cast.rite.targets.length],crawl=(v.lift+t*.82)%1;
        const curl=bind*.79*(1-gather);
        px=mix(px,mark.x+Math.cos(a)*(.19+crawl*.37),curl);pz=mix(pz,laneZ(mark.lane)+Math.sin(a)*.53,curl);
        py=mix(py,.13+crawl*1.24,curl);}
      const planet=this.planets[i%2].group.position;
      px=mix(px,planet.x+Math.cos(a)*.99,gather);pz=mix(pz,planet.z+Math.sin(a)*.71,gather);
      py=mix(py,planet.y+Math.cos(a*1.34)*v.r*.81,gather);
      let size=v.size*disassemble*surround*(1-gather*.35)*(1-recall);
      if(age>=s.collision+.06){
        const spread=p(age,s.collision+.06,s.recall),r=(2.1+v.r*4.71)*(1-(1-spread)**1.47)*(1-recall);
        px=mix(x,head.x,recall)+Math.cos(a)*r;pz=mix(z,head.z,recall)+Math.sin(a)*r*.80;
        py=mix(.16+Math.sin(spread*Math.PI*.86)*(1.11+v.lift*4.23),head.y,recall);
        size=v.size*(fallout*.57+flash*1.18)*(1-recall)*(v.kind===7?2.68:1.45);
      }
      if(size<.012)return false;
      pose.position.set(px,py,pz);pose.rotation.set(t*11+a,t*8+a,t*14+a*.37);pose.scale.setScalar(size);
      if(v.kind===4||v.kind===5)pose.scale.x*=2.64;
      return true;
    });
  }
}

function buildingFlares(age,start,end){
  return age>=start&&age<end?Math.sin((age-start)*28)**6:0;
}
