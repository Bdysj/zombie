import * as T from './three.js';
import {laneZ,seededRandom} from './config.js';
import {DIGGER_MOTION} from './digger-materials.js';
import {MineCarts,TAU,addMask,ease,lerp,norm,peak,v} from './digger-machinery.js';

function makePath(center,index,wide){
 const x0=-5.65,x1=5.50,z0=laneZ(center)+(index-(wide?2:1))*(wide?1.70:1.14);
 const sign=index%2?-1:1;
 const points=Array.from({length:11},(_,i)=>{
  const q=i/10,curl=Math.sin(q*TAU),climb=Math.sin(q*Math.PI)**2;
  return v(lerp(x0,x1,q)+sign*climb*.63,
   -.60+climb*(.86+index*.15)+.55*Math.sin(q*TAU*1.6)*climb,
   z0+climb*(.85*curl+sign*.38)+.35*Math.sin(q*TAU*2+index));
 });
 const loop=Array.from({length:8},(_,i)=>{
  const t=i/7,a=TAU*t+index*.52,span=wide?.53:.39;
  return v(lerp(-2.72,-1.16,t),.67+index*.085-span*Math.cos(a),z0+span*Math.sin(a));
 });
 points.splice(3,2,...loop);
 return new T.CatmullRomCurve3(points);
}

function shadowPath(center,index){
 const z=laneZ(center)+(index-2)*1.63;
 return new T.CatmullRomCurve3(Array.from({length:9},(_,i)=>{
  const t=i/8;return v(lerp(-5.28,5.57,t),-.62+Math.sin(t*TAU)*.18,z+.46*Math.sin(t*TAU+index));
 }));
}

export class MineStage{
 constructor(world,models,cast,quality){
  this.world=world;this.models=models;this.cast=cast;this.root=new T.Group();world.scene.add(this.root);
  this.below=new T.Group();this.below.name='地下矿层';this.root.add(this.below);
  this.effects=new T.Group();this.root.add(this.effects);
  this.owned=[];this.railSections=[];this.towers=[];this.arms=[];this.portals=[];this.islands=[];this.belts=[];
  this.furnaces=[];this.wells=[];this.subMachines=[];this.tips=[];this.rng=seededRandom(cast.id*213+51);
  const five=cast.star===5,count=five?5:3,z=laneZ(cast.center);
  this.paths=Array.from({length:count},(_,i)=>makePath(five?4:cast.center,i,five));
  this.runs=five?Array.from({length:5},(_,i)=>shadowPath(4,i)):[];
  this.carts=new MineCarts(world,models,this.root,64);
  this.ground=addMask(models,this.below,4,0xef8d56,0,-2.38,z,8.2,6.8);
  this.veins=addMask(models,this.effects,4,0xf29b4e,0,.104,z,five?7.2:6.38,five?5.7:2.9);
  this.rift=addMask(models,this.effects,1,0xd98247,0,.11,z,five?7.28:5.15,five?5.98:2.53);
  this.rift.renderOrder=1;
  this.launch=new T.CatmullRomCurve3([v(-5.9,-.19,z),v(-3.0,.12,z+.18),v(-.30,.43,z-.33),v(2.43,.14,z),v(5.83,.12,z)]);
  for(const [i,path] of this.paths.entries())this.rail(path,i,false,quality.railSamples);
  for(const [i,path] of this.runs.entries())this.rail(path,i,true,quality.railSamples);
  for(let i=0;i<6;i++){
   const from=i%2?1:-1,p=v(from*(4.1+i/2%2*.62),.15,z+(Math.floor(i/2)-1)*(five?2.34:1.18));
   this.portal(p,i,five);
   const arm=models.miningArm(this.effects,i%5);arm.p=p.clone();arm.p.z+=from*.34;arm.p.x-=from*.72;
   if(arm.kind===1)arm.ore=models.piece(this.effects,'ore','glass',p.x,p.y,p.z,.32,.42,.31);
   this.arms.push(arm);
  }
  const edge=cast.direction<0?-5.13:5.13;
  this.crusher=models.hazard(this.effects);this.crusher.root.position.set(edge,.14,z);
  if(five)this.buildDeep();
  else this.train=models.shield(this.effects,false);
 }
 own(g){this.owned.push(g);return g;}
 rail(path,index,below,samples){
  const host=below?this.below:this.effects,m=this.models;
  const pieces=below?4:6;
  for(let i=0;i<pieces;i++){
   const a=i/pieces,b=(i+1)/pieces,p=path.getPoint(.5*(a+b)),root=new T.Group();
   root.position.copy(p);host.add(root);
   for(const [lane,z] of [-.24,.24,0].entries()){
    const points=Array.from({length:8},(_,j)=>{
     const t=path.getPoint(lerp(a,b,j/7)).sub(p);
     t.z+=z;t.y+=lane===2?-.022:0;return t;
    });
    const curve=new T.CatmullRomCurve3(points);
    const geo=this.own(new T.TubeGeometry(curve,Math.max(8,Math.round(samples*.54)),lane===2?.021:.047,5,false));
    const rail=new T.Mesh(geo,m.mat[lane===2?'orange':'iron']);root.add(rail);
    if(lane===2&&(!below||i%2===0))this.world.bloom.mark(rail);
   }
   const sleepers=new T.InstancedMesh(m.geo.box,m.mat.copper,4),pose=new T.Object3D();
   for(let j=0;j<4;j++){
    const q=lerp(a,b,(j+.26)/4),d=path.getTangent(q);
    pose.position.copy(path.getPoint(q)).sub(p);
    pose.position.y-=.046;pose.rotation.y=-Math.atan2(d.z,d.x);pose.scale.set(.075,.082,.63);
    pose.updateMatrix();sleepers.setMatrixAt(j,pose.matrix);
   }
   root.add(sleepers);this.own(sleepers);
   if(i%2===1&&!below&&p.y>.25){
    m.steelBar(root,v(0,-p.y,0),v(0,.04,0),.086,'gunmetal');
    m.steelBar(root,v(-.35,-p.y,.3),v(0,.04,0),.052,'copper');
   }
   this.railSections.push({root,p,index,i,below});
  }
 }
 portal(p,i,five){
  const m=this.models,group=new T.Group();this.effects.add(group);
  group.position.copy(p);group.rotation.y=i%2?-.53:.58;
  const span=five?1.13:.89;
  const mouth=addMask(m,group,1,0xdb7b47,0,.017,0,.84,span);mouth.rotation.x=-Math.PI/2;
  const inner=new T.Group();group.add(inner);
  for(let k=0;k<9;k++){
   const a=k/8*Math.PI;
   const ridge=m.piece(inner,'rock',k%2?'coal':'stone',Math.cos(a)*span,.15+Math.sin(a)*span,0,.31,.30,.36);
   ridge.rotation.set(a,k*.19,-a);
  }
  for(const side of [-1,1]){
   m.piece(inner,'box','gunmetal',side*(span+.02),.38,0,.13,.73,.28);
   m.lantern(inner,side*(span+.01),.64,.20);
   m.piece(inner,'ore','glass',side*(span+.20),.14,.19,.12,.27,.15).rotation.z=side*.26;
  }
  this.portals.push({group,p,mouth,i});
 }
 buildDeep(){
  const m=this.models,c=this.cast;
  for(const [i,[x,z,h]] of [[-5.4,-3.9,2.22],[.85,-4.42,2.78],[4.59,-3.16,2.28],[-4.35,4.02,1.94],[4.4,3.85,2.17]].entries()){
   const tower=m.tower(this.effects,h,i);tower.p=v(x,.10,z);
   this.towers.push(tower);
  }
  for(let i=0;i<4;i++){
   const z=(i-1.5)*2.65,x=i%2?2.07:-1.97,root=new T.Group();
   root.position.set(x,.13,z);root.rotation.y=(i-.5)*.18;this.effects.add(root);
   m.piece(root,'box','coal',0,.37,0,2.24,.21,.72);
   for(const side of [-1,1]){
    m.steelBar(root,v(-1.21,.46,side*.37),v(1.15,.46,side*.37),.09,'iron');
    m.piece(root,'box','copper',side*.81,.19,0,.16,.38,.39);
   }
   const ore=[];
   for(let j=0;j<8;j++)ore.push(m.piece(root,'ore',j%3===0?'azurite':'glass',0,.58,0,.10,.15,.13));
   this.belts.push({root,ore});
   const furnace=new T.Group();this.effects.add(furnace);
   furnace.position.set(i%2?5.05:-5.05,.14,z+i%2*.31);
   m.piece(furnace,'cylinder','gunmetal',0,.39,0,.41,.78,.39);
   m.piece(furnace,'cylinder','copper',0,.86,0,.24,.38,.24);
   m.piece(furnace,'orb','orange',.0,.59,.39,.155,.19,.04);
   m.steelBar(furnace,v(.07,.34,.01),v(i%2?-.85:.85,.19,.12),.09,'copper');
   const flame=addMask(m,furnace,3,0xff9a51,0,.92,0,.42,.24);
   flame.rotation.set(0,0,Math.PI/2);
   this.furnaces.push({root:furnace,flame});
  }
  this.engine=m.shield(this.effects,true);
  for(let i=0;i<5;i++)this.subMachines.push(m.shield(this.effects,false));
  for(let i=0;i<12;i++){
   const root=new T.Group();this.effects.add(root);
   const base=v(lerp(-5.2,5.15,this.rng()),-.38,lerp(-4.6,4.64,this.rng()));
   m.piece(root,'rock',i%3===1?'stone':'brown',0,.035,0,1,.50,.81);
   m.piece(root,'ore',i%3===1?'azurite':'glass',-.10,.41,-.13,.40,.55,.39).rotation.z=.24;
   for(let j=0;j<3;j++)m.piece(root,'rock','coal',Math.cos(j*2.09)*.69,.21,Math.sin(j*2.09)*.66,.38,.20,.36);
   this.islands.push({root,base});
  }
  for(const [i,mark] of c.rite.targets.entries()){
   const root=new T.Group();root.position.set(mark.x,.123,laneZ(mark.lane));this.effects.add(root);
   const mask=addMask(m,root,1,0xe29448,0,0,0,.64,.56),lip=addMask(m,root,2,0xf1b25a,0,.008,0,.67,.61);
   const gear=m.wheel(root,.20,'copper',7);gear.position.set(.04,.08,-.08);gear.rotation.x=-Math.PI/2;
   const chain=new T.InstancedMesh(m.geo.ring,m.mat.iron,30);chain.instanceMatrix.setUsage(T.DynamicDrawUsage);chain.frustumCulled=false;root.add(chain);
   this.own(chain);
   this.wells.push({root,mask,lip,gear,chain,i});
  }
  this.chains=new T.Object3D();
  this.vents=Array.from({length:26},(_,i)=>{
   const x=-4.77+i%6*1.87,z=laneZ(.42+Math.floor(i/6)*1.65)+(i%2?.20:0);
   const jet=addMask(m,this.effects,3,0xff6338,x,.25,z,.58,.125);
   return {jet,x,z};
  });
  this.heatRings=this.engine.drums.map((drum,i)=>m.piece(drum,'ring','orange',0,0,.148,.43+i*.10,.43+i*.10,.27));

 }
 mask(node,t,alpha,heat=0){
  const u=node.material.uniforms;u.clock.value=t;u.alpha.value=alpha;u.heat.value=heat;node.visible=alpha>.001;
 }
 run(age,motion,q){
  const c=this.cast,speed=DIGGER_MOTION,five=c.star===5,dir=c.direction,z=laneZ(c.center);
  const build=ease(age,five?.98:0,five?1.86:.80),clear=1-ease(age,five?6.96:4.52,five?8:4.80);
  const collapse=ease(age,five?6.02:4.25,five?6.95:4.78),stress=ease(age,five?4.8:3.50,five?5.71:4.25);
  this.mask(this.veins,motion,(five?peak(age,.34,.93,6.97,7.92):peak(age,.05,.54,4.58,4.78))*(five?.30:.58),stress);
  this.mask(this.ground,motion,(five?peak(age,.35,.89,7.18,7.98):peak(age,.14,.68,4.48,4.78)),stress+.25*collapse);
  this.mask(this.rift,motion,five?peak(age,5,6.83,7.25,7.98)*.59:peak(age,3.6,4.38,4.63,4.8)*.53,stress);
  for(const {root,p,i,index,below} of this.railSections){
   const start=(five?1:.05)+i*.048+index*.032;
   const grow=ease(age,start,start+.46)*clear;
   const t=ease(age,(five?6.02:4.32)+i*.065+index*.034,(five?6.58:4.67)+i*.063);
   root.visible=grow>.012;root.scale.setScalar(Math.max(.01,grow*(1-.49*t)));
   root.position.copy(p);root.position.y-=(1-grow)*.78;
   root.position.x+=dir*t*(.4+i*.38);
   root.position.y+=t*(1.20+i*.28)-t*t*(1.6+index*.11)+(below?0:.06*Math.sin(motion*8+i)*stress);
   root.position.z+=t*(index-2)*.42;
   root.rotation.set(t*(.8+i*.25),t*(i%2===0?-1:1)*1.28,t*(index-1.5)*.32);
  }
  for(const {group,p,mouth,i} of this.portals){
   const lift=build*clear;
   group.visible=lift>.01;
   group.position.copy(p).y-=(1-lift)*1.37;
   group.scale.setScalar(Math.max(.02,lift*(1-.31*collapse)));
   group.rotation.z=.40*collapse*(i%2===0?-1:1);
   this.mask(mouth,motion,.89*lift,.45+stress*.50);
  }
  const arms=peak(age,five?1.45:1.94,five?2.7:2.28,five?6.67:4.34,five?7.15:4.78);
  for(const [i,a] of this.arms.entries()){
   const strike=Math.sin(motion*speed.pistonSpeed-i*.94),swing=arms*(.74+.26*strike);
   a.base.visible=arms>.016;a.base.scale.setScalar(Math.max(.02,arms*(five?1.12:.97)));
   a.base.position.copy(a.p).y-=(1-arms)*.58;
   a.base.rotation.y=(i%2?Math.PI:0)+.55*Math.sin(motion*2+i);
   a.upper.rotation.z=-1.06+.84*strike+.50*collapse;
   a.lower.rotation.z=-.58+.94*Math.cos(motion*speed.pistonSpeed-i*.94-.75);
   a.head.rotation.z=-.80+swing*1.46;
   if(a.rotor)a.rotor.rotation.z=motion*speed.gearSpeed;
   for(const [k,jaw] of a.jaws.entries())jaw.rotation.z=(k?1:-1)*(.17+.42*swing);
   if(a.ore){
    const goal=c.targets[i%c.targets.length];
    const throwAt=five?3.60:2.81,fraction=norm(age,throwAt,throwAt+.53);
    const carry=peak(age,throwAt-.50,throwAt-.18,throwAt+.53,throwAt+.69);
    a.ore.visible=carry>.018;
    a.ore.position.set(lerp(a.p.x,goal.x,fraction),
     lerp(.85,.15,fraction)+1.18*Math.sin(fraction*Math.PI),lerp(a.p.z,laneZ(goal.lane),fraction));
    a.ore.rotation.set(motion*5.3+i,motion*6.2,collapse*.77);
    a.ore.scale.setScalar(.47*carry);
   }
  }
  const machineBuild=peak(age,five?1.65:3.52,five?2.80:3.93,five?7.14:4.55,five?7.75:4.79);
  const travel=norm(age,five?2.42:3.72,five?6.88:4.49),finish=ease(age,6.04,6.82);
  const boss=five?this.engine:this.train;
  boss.root.visible=machineBuild>.012;
  const x=five?dir*lerp(-6.6,5.9,.56*ease(age,2.36,4.37)+.44*finish):dir*lerp(-5.67,4.94,travel*travel);
  boss.root.position.set(x,five?-.56+ease(age,2.48,3.8)*.27+1.80*peak(age,6.28,6.69,6.81,7.29):.37,z+(five?.35*Math.sin(motion*1.4):0));
  boss.root.rotation.set(five?.11*Math.sin(motion*6)*stress:0,dir<0?Math.PI+(five?.62:.46):-(five?.62:.46),-.55*collapse);
  const diameter=five?speed.shieldDiameter*speed.undergroundProjection:2.64;
  boss.root.scale.setScalar(Math.max(.01,machineBuild*diameter/2.16));
  this.models.runShield(boss,motion*(1+.29*stress),1,five?ease(age,6.56,7.41):collapse);
  this.crusher.root.visible=build*clear>.02;
  this.crusher.root.scale.setScalar(Math.max(.02,build*clear*(five?1.08:1.13)));
  this.crusher.root.rotation.z=collapse*(dir>0?-.68:.68);
  for(const [i,wheel] of this.crusher.wheels.entries()){
   wheel.rotation.z=motion*speed.gearSpeed*(i?1:-1)*(1+stress*.42);
   wheel.position.x=dir*collapse*(i?-2.36:2.46);
   wheel.position.y=collapse*.32;
  }
  this.updateCarts(age,motion,q);
  if(five)this.deepMotion(age,motion,build,clear,collapse,stress,q);
 }
 updateCarts(age,t,q){
  const c=this.cast,five=c.star===5,dir=c.direction,z=laneZ(c.center),count=five?q.carts:12;
  const from=v(),ahead=v(),tangent=v();
  this.carts.reset();
  this.tipCount=0;
  for(let i=0;i<count;i++){
   const seed=(i*.61803398875)%1,track=this.paths[i%this.paths.length];
   const birth=(five?1.24:.79)+seed*(five?.71:.20),appear=ease(age,birth,birth+.18);
   if(appear<.012)continue;
   const size=(five?.72:.87)*(.64+.49*seed);
   let roll=.15*Math.sin(t*11+i),finalFade=1;
   if(five&&age>=6){
    const a=norm(age,6.01+seed*.30,7.10+seed*.23),q0=.16+seed*.73;
    track.getPoint(q0,from);
    from.x+=dir*(.75+i%4*.58)*a;
    from.y+=Math.sin(a*Math.PI)*(1.24+i%6*.26)-a*.2;
    from.z+=a*(i%2?1:-1)*(.60+i%5*.27);
    tangent.set(dir,.62*Math.cos(a*Math.PI),.21*(i%3-1));
    roll+=a*TAU*(i%2?-1:1);finalFade=1-ease(age,7.01,7.91);
   }else if(!five&&age>=3.50){
    const train=norm(age,3.63,4.52),join=ease(age,3.5,3.91),u=.94-train*train*1.12+i*.030;
    const q0=T.MathUtils.clamp(dir<0?u:1-u,0,1);
    this.launch.getPoint(q0,from);
    const joinFrom=track.getPoint(i%4*.17+.24);
    from.lerp(joinFrom,1-join);
    from.y+=Math.sin(age*14+i)*.13*(1-join);
    this.launch.getTangent(q0,tangent).multiplyScalar(dir);
    roll*=1-join;
    finalFade=1-ease(age,4.46+i*.009,4.80);
   }else{
    const extract=five?ease(age,4.95,5.2):0;
    const speed=DIGGER_MOTION.railSpeed*(five?.49:.64);
    const travel=(t-birth)*speed*(.8+i%4*.10)*dir*(1-extract*2.65);
    const q0=((seed+travel)%1+1)%1;
    track.getPoint(q0,from);track.getTangent(q0,tangent).multiplyScalar(dir*(extract>.55?-1:1));
    const arc=(five?.49:peak(age,1.12,1.55,2.65,3.44))*(.29+i%3*.28);
    from.y+=.13+arc*Math.sin(q0*Math.PI)**3;
    if(five&&i%4===0)from.z+=(1-Math.cos(t*4+i))*.36;
   }
   if(finalFade<.01)continue;
   this.carts.put(from,tangent,appear*size*finalFade,roll,t+i*.4);
   if(this.tipCount<6){
    ahead.copy(from);ahead.x-=dir*.41;
    const tip=this.tips[this.tipCount++]??=v();
    tip.copy(ahead);
   }
  }
  this.carts.submit();
 }
 deepMotion(age,t,build,clear,collapse,stress,q){
  const c=this.cast,dir=c.direction,speed=DIGGER_MOTION;
  const lifted=peak(age,4.82,5.50,6.66,7.43);
  for(const {root,p,h,lift,bar,hook,cable,cargo,index} of this.towers){
   root.visible=build*clear>.02;root.position.copy(p).y-=(1-build)*h*.77;
   root.scale.setScalar(Math.max(.02,build*clear));
   const fall=ease(age,6.04+index*.083,6.76+index*.067);
   root.rotation.z=fall*dir*(.58+index*.18);
   root.rotation.x=.44*fall*(index%2===0?1:-1);
   lift.position.y=h*(.59+.36*Math.sin(t*2.31+index))*.66;
   bar.rotation.y=Math.sin(t*2.7+index)*.61+fall*dir*.82;
   hook.rotation.z=.25*Math.sin(t*3.8+index)-fall*dir*.83;
   cable.scale.y=lerp(.65,1.29,lifted);cargo.position.y=-cable.scale.y-.24;
  }
  for(const [i,{root,ore}] of this.belts.entries()){
   root.visible=build*clear>.01;root.scale.setScalar(Math.max(.01,build*clear));
   root.rotation.z=collapse*(i%2?-.66:.65);
   const movement=t*speed.conveyorSpeed*(1+stress*.96);
   for(const [j,m] of ore.entries()){
    m.position.x=-1.11+((j*.26+movement)%2.22);
    m.position.y=.60+Math.sin(j+t*5)*.035;
    m.rotation.y=t*3+j;
   }
  }
  for(const [i,{root,flame}] of this.furnaces.entries()){
   root.visible=build*clear>.01;root.scale.setScalar(Math.max(.01,build*clear));
   const overload=peak(age,6+i*.036,6.28+i*.038,6.69+i*.066,7.16);
   flame.scale.set(.40+overload*2.24,.25+overload*.36,1);
   flame.position.y=.94+overload*1.19;
   this.mask(flame,t,(.54+overload*.45)*build*clear,.28+overload);
  }
  for(const [i,machine] of this.subMachines.entries()){
   const reveal=peak(age,3.78+i*.035,4.27+i*.045,6.67,7.24);
   const road=this.runs[i],travel=ease(age,3.85,5.53)*.54+ease(age,6.01+i*.065,6.70+i*.05)*.46;
   const u=dir<0?.94-travel*.83:.06+travel*.83;
   road.getPoint(u,machine.root.position);
   machine.root.position.y+=.25+ease(age,6.0,6.7)*.56;
   machine.root.rotation.y=dir<0?Math.PI+.17:-.21;
   machine.root.scale.setScalar(Math.max(.01,reveal*.69));
   machine.root.visible=reveal>.015;
   this.models.runShield(machine,t+i*.31,.9+stress*.2,ease(age,6.49,7.2));
  }
  for(const [i,{root,base}] of this.islands.entries()){
   const fall=ease(age,6.12+i*.043,6.86+i*.037),scale=(.37+i%4*.10)*lifted*(1-.86*fall);
   root.visible=scale>.021&&(q.fragments>=48||i%3!==0);root.scale.setScalar(Math.max(.02,scale));
   root.position.copy(base);
   root.position.y+=lifted*(1.8+i%5*.43)+.13*Math.sin(t*3+i)-fall*3.14;
   root.position.x+=dir*fall*(i%3*.42+.23);
   root.rotation.set(fall*2.9,.24*Math.sin(t*3+i)+fall*2.1,fall*(i%2?2.25:-2.25));
  }
  for(const [i,{jet,x,z}] of this.vents.entries()){
   const offset=(dir>0?x+4.77:4.77-x)*.031+(i%3)*.046;
   const eruption=peak(age,6.03+offset,6.23+offset,6.70+offset*.37,7.14+offset*.18);
   this.mask(jet,t,i<q.lava?eruption*.77:0,eruption);
   const height=.37+eruption*(.95+(i%4)*.29);
   jet.position.set(x,.12+height,z);jet.rotation.set(-.18,(i%4-1.5)*.27,Math.PI/2+.14*Math.sin(i+t*7));
   jet.scale.set(height,.11+eruption*.16,1);
  }
  for(const [i,ring] of this.heatRings.entries()){
   ring.visible=stress>.08&&age<7.27;
   ring.scale.setScalar((.54-i*.12)*(1+.22*stress));
  }
  const node=this.chains;
  for(const {root,mask,lip,gear,chain,i} of this.wells){
   const lock=peak(age,3.59+i%3*.04,4.47,6.78,7.28),close=ease(age,6.58,6.9);
   const swell=.32+.51*lock+.42*close;
   root.visible=lock>.011;
   mask.scale.set(swell,swell*.87,1);lip.scale.set(swell*1.13,swell*.98,1);
   this.mask(mask,t,lock*.91,stress+close*.69);
   this.mask(lip,t,lock*.90,stress);
   gear.rotation.z=t*3.9;gear.visible=lock>.35&&!close;gear.scale.setScalar(.55*lock);
   chain.count=lock>.16?30:0;
   for(let j=0;j<chain.count;j++){
    const turn=j/30*TAU*1.52+t*.52+i,hen=j/30;
    const radius=(swell*.81-hen*.24)*(1-.72*close);
    node.position.set(Math.cos(turn)*radius,hen*(.57+Math.sin(t*7+i)*.08)*lock-.17*close,Math.sin(turn)*radius);
    node.rotation.set(.41+(j%2)*1.4,turn,turn*.27);
    node.scale.set(.078,.101,.46);node.updateMatrix();chain.setMatrixAt(j,node.matrix);
   }
   if(chain.count)chain.instanceMatrix.needsUpdate=true;
  }
 }
 dispose(){
  this.carts.dispose();this.root.removeFromParent();
  this.root.traverse(o=>{if(o.userData.disposable)o.material.dispose();});
  for(const item of this.owned)item.dispose();
 }
}
