import * as T from './three.js';
import {RULES,seededRandom} from './config.js';
import {AirRibbon} from './balloon-air.js';
import {TAU,fieldMesh,luminous} from './stage-effects.js';
import {CYAN,ICE_BLUE,WHITE,GOLD,VIOLET,V,clawTrails,coldFlame,crest,crystal,drawFlame,ease,frostCrater,glacialSlab,group,iceSkin,node,p,poseCrater,river,slashArc,poseSlash,snowField,surface} from './yeti-glacier.js';

const iceRockMat=()=>new T.MeshStandardMaterial({vertexColors:true,roughness:.36,metalness:.14,emissive:0x1b5288,emissiveIntensity:.42,transparent:true,opacity:.86});

function floorStamp(root,seed){
 const g=group(root);
 const field=snowField(g,0x8ce8ff);field.scale.set(.95,.62,1);
 for(let i=0;i<4;i++){
  const a=(i-1.5)*.42,r=.32;
  const toe=node(g,crystal(seed+i,5),luminous(0xa0f0ff,.66));
  toe.position.set(Math.cos(a)*r,.035,Math.sin(a)*r);toe.rotation.z=-1.26;toe.scale.set(.038,.092,.042);
 }
 return {g,field};
}

export class GlacialGround{
 constructor(root,world,cast,q){
  const g=this.root=group(root);g.position.x=cast.stageX;
  this.cast=cast;this.q=q;const rng=seededRandom(cast.id*619+55),rock=iceRockMat(),ice=iceSkin(0x66cdf5,{opacity:.84});
  this.cold=ice;
  // Ground frost carpet + glowing sub-glacial river (ordered cleanly beneath plants!)
  this.snow=snowField(g,0x7ce6ff);this.snow.position.y=.132;
  this.river=river(g);this.river.position.y=.138;
  this.faultLines=clawTrails(g,q,5);
  this.slamCrater=frostCrater(g,CYAN);this.slamCrater.position.y=.146;

  // Flanking translucent glacial canyon rims placed cleanly along outer board edges (z = ±4.6..±5.3)
  // so the Yeti and all middle lanes stay 100% crisp and unobstructed!
  this.banks=[-1,1].map(side=>{
   const bank=group(g),chunks=[];
   for(let i=0;i<5;i++){
    const seed=98+i+side*63;
    const segment=group(bank);const x=(i-2)*2.35;
    const base=node(segment,glacialSlab(seed,{scale:.92}),rock);base.scale.set(1.22,.82,.72);
    const spire=node(segment,crystal(seed*17,6),ice.material);
    spire.position.set((i%2?1:-1)*.28,.32,-side*.22);spire.scale.set(.32,.85+(i%3)*.22,.28);
    spire.rotation.set(-side*.24,i*.7,(i-2)*.14);
    const vein=node(segment,crystal(seed+7,5),luminous(i%2?CYAN:VIOLET,.76));
    vein.position.set(0,.12,-side*.42);vein.scale.set(.05,.46,.05);vein.rotation.z=.36;
    chunks.push({segment,x,i,k:rng()*TAU});
   }
   const holdPoint=group(bank);holdPoint.position.set(side*1.1,.52,-side*.35);
   return {bank,side,chunks,holdPoint};
  });

  // Floating translucent ice shards (kept airy & sculptural, never occluding center)
  this.pebbles=Array.from({length:q.slabs},(_,i)=>{
   const side=i%2?1:-1;
   const shape=i%3===0?glacialSlab(i+523,{scale:.55}):crystal(i+233,5);
   return {m:node(g,shape,i%3===0?rock:ice.material),x:(rng()-.5)*10.5,z:side*(1.8+rng()*3.2),
    v:.55+rng(),y:.35+rng()*2.6,k:rng()*TAU,tilt:(rng()-.5)*3.2,d:rng(),s:.11+rng()*.34};
  });

  // Dynamic surging ice-crystal spines lining the charge lanes
  this.iceCrests=[-1,1].map(side=>Array.from({length:10},(_,i)=>{
   const spike=node(g,crystal(113+i*17+side*913,5+i%2),ice.material);
   return {spike,side,i};
  }));
  this.steps=Array.from({length:6},(_,i)=>floorStamp(g,i*11+47));
  this.vents=Array.from({length:4},()=>coldFlame(g,ICE_BLUE));

  // Sweeping aurora curtains high along the upper backdrop
  this.sky=Array.from({length:4},(_,i)=>{const trail=new AirRibbon(i%2?VIOLET:CYAN,q.ribbon);g.add(trail);return trail;});
  // Colossal 5★ X-Cross Dimensional Sky-Tear slash arcs!
  this.crossRifts=[
   slashArc(g,{color:CYAN,core:WHITE,outer:5.2,inner:3.6,span:Math.PI*1.15,streaks:5}),
   slashArc(g,{color:VIOLET,core:WHITE,outer:5.0,inner:3.5,span:Math.PI*1.15,streaks:5})
  ];
  this.crossRifts.forEach(m=>world.bloom.mark(m));

  this.pressure=fieldMesh(new T.PlaneGeometry(2,2),
   'void main(){vec2 v=q*2.-1.;float d=length(v);float mask=1.-smoothstep(.38,1.,d);float wave=exp(-pow((d-.72+.04*sin(atan(v.y,v.x)*8.))*24.,2.));gl_FragColor=vec4(tint,alpha*mask*wave);}',
   {color:CYAN});this.pressure.rotation.x=-Math.PI/2;this.pressure.position.y=.148;g.add(this.pressure);
  world.bloom.mark(this.pressure);
 }

 update(t,pose){
  const {cast:c}=this,five=c.star===5,direction=c.direction,locX=pose.x-c.stageX,locZ=pose.z;
  const opening=five?ease(t,1.80,2.70)*(1-ease(t,7.18,7.55)):crest(t,1.72,2.04,2.42);
  const rising=five?ease(t,6.05,6.65)*(1-ease(t,7.48,7.68)):crest(t,4.08,4.62,4.85);
  const flip=five?ease(t,6.88,7.40):crest(t,4.70,4.88,5.08);
  const after=five?ease(t,7.40,7.92):ease(t,4.84,5.19);
  const life=five?1-ease(t,8.12,8.8):1-ease(t,5.00,5.2);

  this.snow.scale.set(five?6.6:4.2,five?5.4:2.5,1);
  this.snow.position.x=five?0:locX;this.snow.position.z=five?0:locZ;
  surface(this.snow,t,(five?.52:.46)*ease(t,0,.60)*life);

  this.river.scale.set(6.2,.65+opening*2.2,1);
  surface(this.river,t,opening*.78*life);

  // Outer glacier canyon rims stay cleanly on the perimeter (z ≈ ±4.3..±5.3), framing the stage!
  this.banks.forEach(({bank,side,chunks})=>{
   bank.visible=(opening+rising+flip*(1-after))>.02;
   const baseZ=side*(five?4.75:3.85);
   bank.position.set(direction*flip*.55,-.35+opening*.58+rising*(five?.95:.75)-after*.70,
    baseZ-side*flip*.45);
   bank.rotation.set(side*(-.18*opening-.34*rising+.65*flip),side*flip*.18,-direction*flip*.12);
   for(const {segment,x,i,k} of chunks){
    const fracture=(five?p(t,7.34+i*.028,8.24):p(t,4.84+i*.02,5.18))*life;
    segment.position.set(x+direction*fracture*(.36+i*.18),.08*Math.sin(k)+fracture*1.5*Math.abs(Math.sin(k+t)),side*fracture*.55);
    segment.rotation.set(fracture*Math.sin(k)*2.1,fracture*(i%3-1)*2.0,.06*Math.sin(k)+fracture*2.2);
    segment.scale.setScalar(Math.max(.01,1-.72*fracture));
   }
  });

  const drift=five?ease(t,2.15,2.80)*(1-ease(t,7.32,7.80)):ease(t,1.72,2.10)*(1-ease(t,4.96,5.20));
  this.pebbles.forEach(({m,x,z,v,y,k,tilt,d,s},i)=>{
   const takeoff=five?2.02+d*.78:1.68+d*.44;
   const assembly=five?Math.max(crest(t,3.02,3.28,3.58),crest(t,4.12,4.38,4.62),crest(t,5.35,5.60,5.96)):crest(t,1.90,2.22,2.46);
   const force=five?Math.max(crest(t,3.28,3.44,3.70),crest(t,4.78,5.00,5.24),crest(t,6.60,7.04,7.40)):crest(t,2.56,2.86,3.20);
   const release=five?7.28+d*.32:4.68+d*.22;
   const fall=Math.max(0,t-release),raw=y*(.48+drift*.55)+force*.95+fall*(2.4+d)-fall*fall*7.4;
   const build=ease(t,takeoff,takeoff+.25),sink=1-ease(t,release+.45,release+.96);
   m.visible=build*sink*life>.02;
   m.position.set(x*(1-assembly*.62)+locX*.18+direction*(force*v+fall*(1.0+v)),
    Math.max(.12,raw)-(1-build)*1.1,
    z*(1-.35*assembly)+Math.sin(k+t*(1.1+d))*drift*.45+fall*(i%2?1:-1)*v*.55);
   m.rotation.set(tilt+t*(.7+d*1.9)+fall*4.5,t*v+k+fall*2,d+force*2.4+fall*4.2);
   m.scale.setScalar(s*sink*(.55+build*.65));
  });

  const periods=five?[[.96,1.60],[6.58,7.58]]:[[.78,1.76],[4.62,5.14]];
  for(const run of this.iceCrests)for(const {spike,side,i} of run){
   const u=i/9;
   const stage=t<periods[1][0]?periods[0]:periods[1];
   const born=stage[0]+u*(stage[1]-stage[0])*.82,grow=ease(t,born,born+.13),melt=ease(t,born+.24,born+.56);
   spike.visible=grow*(1-melt)>.012;
   spike.position.set(locX+(u-.35)*direction*6.2+direction*melt*.75,.09+grow*(.18+u*.52),locZ+side*(.58+u*1.15+melt*.68));
   spike.rotation.set(side*(-.58-.42*melt),i*.65,-direction*(.42+.65*melt));
   spike.scale.set(.18+u*.24,(.28+u*.76)*grow*(1-melt*.86),.16+u*.16);
  }

  this.steps.forEach(({g,field},i)=>{
   const born=(five?1.0:.82)+i*(five?.08:.12),stamp=ease(t,born,born+.07)*(1-ease(t,born+1.0,born+2.2));
   const u=i/5;g.visible=stamp>.015;
   g.position.set(c.x-c.stageX+direction*u*RULES.cell*2.2,.152,locZ+(i%2?.44:-.44)+Math.sin(u*Math.PI)*.26);
   g.rotation.y=direction<0?Math.PI+.12:-.12;surface(field,t,stamp*.56);
  });

  this.vents.forEach((f,i)=>{
   f.group.position.set((i-1.5)*2.6,.12,(i%2?1:-1)*(five?3.6:2.2));
   f.group.rotation.set(0,i*.8,(i%2?.95:1.35));
   drawFlame(f,t*1.4,opening*(.34+.24*Math.sin(t*6+i)**2)*life,.42+opening*.32,.68);
  });

  this.faultLines.forEach((trail,i)=>{
   const side=i%2?1:-1,wave=(i-2)*.78;
   const strain=opening*.62+crest(t,4.72,4.88,5.18)*.68+crest(t,7.22,7.40,8.04)*.88;
   trail.trace((u,v)=>v.set(-6.0+u*12.0,.155,side*(.35+opening*.88)+Math.sin(u*14+i)*.24+wave*.34),
    .026+strain*.064,strain*life,t,i%2?.76:.34);
  });

  this.sky.forEach((trail,i)=>{
   const show=five?ease(t,.30,1.20)*life:0;
   const slash=crest(t,6.70,7.40,7.96);
   trail.trace((u,v)=>{
    const gap=ease(u,.44,.54)*slash;
    return v.set((u-.5)*14.2+(i-1.5)*.40,2.85+i*.34+Math.sin(u*7.5+t*1.4+i)*.34+gap*.55,-4.45+i*.25-gap*.55);
   },.15+show*.16,show*(.36+.26*slash),t,.92);
  });

  // 5★ Dramatic X-Cross Dimensional Rift Slash across the battlefield!
  this.crossRifts.forEach((rift,i)=>{
   const start=i===0?7.06:7.18,prog=p(t,start,start+.48);
   const alpha=five?crest(t,start,start+.18,start+.68)*life:0;
   rift.position.set(0,1.15,.25);
   rift.rotation.set(.38+(i===0?-.44:.44),i===0?-.32:.32,i===0?.46:-.46);
   poseSlash(rift,t,prog*1.15,alpha*.92);
  });

  const impact=five?crest(t,7.25,7.40,8.18):crest(t,4.76,4.86,5.16);
  const craterProg=five?p(t,7.28,8.25):p(t,4.78,5.20);
  this.slamCrater.position.set(five?0:locX,.148,five?0:locZ);
  this.slamCrater.scale.setScalar(five?4.8:3.1);
  poseCrater(this.slamCrater,t,craterProg,impact*.86*life);

  this.pressure.scale.set(1+impact*6.2,.5+impact*4.8,1);
  surface(this.pressure,t,impact*.74*life);
 }
}
