import * as T from './three.js';
import {YETI_STARS,YETI_HOLD,YETI_VERDICT} from './yeti-skill.js';
import {clampBoardX} from './board-occupancy.js';
import {laneZ} from './config.js';
import {TAU,luminous,stageTopOffset} from './stage-effects.js';
import {AirRibbon} from './balloon-air.js';
import {CYAN,ICE_BLUE,RED,WHITE,GOLD,VIOLET,V,clawTrails,coldFlame,crest,crystal,drawFlame,ease,group,iceSkin,node,p} from './yeti-glacier.js';

const bell=t=>Math.sin(Math.PI*t);
const giantBounds=new T.Box3(V(-1.35,-.12,-.95),V(1.35,2.78,.95));
const furMat=(color,emissive,rough=.78)=>new T.MeshStandardMaterial({color,roughness:rough,metalness:.06,emissive,emissiveIntensity:.28});

// Sculpted angular fur torso geometry (broad V-tapered beast chest, not a snowman sphere!).
function beastTorsoGeo(){
 const pts=[
  new T.Vector2(.28,0),new T.Vector2(.40,.18),new T.Vector2(.54,.55),
  new T.Vector2(.64,.90),new T.Vector2(.58,1.12),new T.Vector2(.34,1.24),new T.Vector2(0,1.28)
 ];
 const g=new T.LatheGeometry(pts,8);
 const pos=g.attributes.position;
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
  const hump=y>.65?Math.sin((y-.65)*Math.PI/.65)*.16:0;
  pos.setXYZ(i,x*1.08,y,z*.72+(z<0?-hump:hump*.4));
 }
 g.computeVertexNormals();
 return g;
}

// Sculpted muscular limb tapered cylinder (broad top, defined taper, angular facets).
function limbGeo(rTop,rBot,len){
 const g=new T.CylinderGeometry(rTop,rBot,len,7,2);
 g.translate(0,-len*.5,0);
 return g;
}

export function polarPose(c,t){
 const s=YETI_STARS[c.star-1],star=c.star;
 const blows=s.hits.map(hit=>crest(t,hit.at-.16,hit.at,hit.at+.14));
 const impact=Math.max(0,...blows);
 const left=Math.max(0,...blows.filter((_,i)=>i%2===0)),right=Math.max(0,...blows.filter((_,i)=>i%2===1));
 let x=c.x,z=laneZ(c.lane),lift=0,lean=0,turn=0,size=1,crouch=0,arm=0,twist=0;
 if(star===1){
  // 1★: Left horizontal swipe (.28), Right rising uppercut (.58), Double-fist leap slam (.96)
  const w0=crest(t,.06,.20,.28),s0=crest(t,.20,.28,.44);
  const s1=crest(t,.46,.58,.72);
  const jump=bell(p(t,.66,.95)),slam=crest(t,.90,.96,1.15);
  x+=c.direction*(.38*s0+.46*s1+.62*ease(t,.66,.95)*(1-ease(t,1.02,1.2)));
  lift=.26*s1+.78*jump;
  lean=-.22*w0+.34*s0-.28*s1+.48*slam;
  crouch=.28*w0+.36*slam;
  twist=.55*s0-.65*s1;
  arm=Math.max(s0,s1,slam);
 }else if(star===2){
  // 2★: Deep crouch → twin curved permafrost charges → high parabolic shoulder dive (NO 2D Y-axis flip!)
  const first=bell(p(t,.40,.95)),second=bell(p(t,.92,1.45)),leap=bell(p(t,1.42,1.89));
  const slam=crest(t,1.82,1.89,2.14);
  x=clampBoardX(c.x+c.direction*(first*2.15+second*2.85+ease(t,1.42,1.89)*3.1*(1-ease(t,1.94,2.2))));
  z+=(first*.85-second*.85);
  lift=1.35*leap;
  lean=.42*first+.48*second+.62*leap+.35*slam;
  crouch=.38*crest(t,.04,.24,.44)+.28*first+.34*slam;
  arm=Math.max(impact,slam);
 }else if(star===3){
  // 3★: Beat chest + grow → wild pounce slashes → ice armor shatter → final crushing stomp
  const grow=ease(t,.18,.68)*(1-ease(t,2.95,s.duration));
  size=T.MathUtils.lerp(1,s.growth,grow);
  const pounce1=bell(p(t,.68,1.25)),pounce2=bell(p(t,1.25,1.72));
  const shatter=Math.max(crest(t,1.76,1.89,2.08),crest(t,2.10,2.22,2.42));
  const stomp=bell(p(t,2.42,2.80));
  x=clampBoardX(c.x+c.direction*(.92*pounce1+.72*pounce2+.42*ease(t,2.42,2.80)*(1-ease(t,2.95,s.duration))));
  z+=(pounce1-pounce2)*.52;
  lift=.42*pounce1+.34*pounce2+1.08*stomp;
  lean=.32*pounce1-.24*pounce2+.46*crest(t,2.74,2.80,3.04);
  crouch=.28*crest(t,.06,.34,.58)+.24*shatter+.38*crest(t,2.74,2.80,3.05);
  twist=.75*left-.75*right;
  arm=Math.max(impact,shatter);
 }else if(star===4){
  // 4★: Tyrant roar → ice-plow charge → 3 sweeping glacial greataxe cleaves → cryo-fury → fault slam
  size=T.MathUtils.lerp(1,s.growth,ease(t,.12,.76)*(1-ease(t,4.88,s.duration)));
  const rush=crest(t,.80,1.08,1.34)+crest(t,1.30,1.57,1.84);
  const axeSwing=crest(t,2.20,2.38,2.52)-crest(t,2.48,2.62,2.76)+crest(t,2.74,2.87,3.06);
  const leapSlam=bell(p(t,4.16,4.84));
  x=T.MathUtils.lerp(c.x,c.stageX+c.direction*.45,ease(t,.82,1.12)*(1-ease(t,4.90,s.duration)));
  x=clampBoardX(x+c.direction*rush*.72);
  z+=(crest(t,.82,1.08,1.32)-crest(t,1.32,1.57,1.82))*.85;
  lift=1.65*leapSlam;
  lean=.48*rush+.28*axeSwing+.44*crest(t,4.76,4.84,5.08);
  crouch=.38*crest(t,.02,.28,.72)+.26*rush+.40*crest(t,4.76,4.84,5.08);
  twist=axeSwing*.95+(left-right)*.55;
  arm=Math.max(impact,crest(t,1.82,2.18,2.42),crest(t,4.14,4.62,4.88));
 }else{
  // 5★: 3 evolution surges (4x → 12x → 32x) → ice-world tear → dual glacial cleavers → glacier heave → X-cross sky tear
  const [a,b,d]=s.growth;
  size=1+(a-1)*ease(t,.82,1.32)+(b-a)*ease(t,2.98,3.42)+(d-b)*ease(t,5.42,6.12);
  size=T.MathUtils.lerp(size,1,ease(t,7.62,s.duration));
  const rush=crest(t,.96,1.26,1.46)+crest(t,1.42,1.62,1.84);
  const bladeSwing=crest(t,4.42,4.57,4.72)-crest(t,4.68,4.81,4.94)+crest(t,4.90,5.00,5.16);
  x=T.MathUtils.lerp(c.x,c.stageX,ease(t,.90,1.20)*(1-ease(t,7.75,s.duration)))+c.direction*rush*1.55;
  z+=(crest(t,.92,1.14,1.40)-crest(t,1.38,1.58,1.82))*.75;
  lift=crest(t,2.96,3.26,3.62)*.95+crest(t,7.04,7.28,7.48)*1.15;
  lean=.36*rush+crest(t,1.82,2.14,2.46)*.38+.35*crest(t,7.28,7.40,7.70);
  crouch=.46*crest(t,.02,.48,.84)+.28*rush+.32*crest(t,6.08,6.52,6.92);
  twist=bladeSwing*.92+(left-right)*.45;
  arm=Math.max(impact,crest(t,1.76,2.24,2.68),crest(t,6.04,6.72,7.02),crest(t,7.14,7.40,7.72));
 }
 return {x,z,lift,lean,turn,size,crouch,arm,left,right,impact,twist};
}

export class GlacierYeti {
 constructor(root,q,cast,world){
  const g=this.root=group(root);this.cast=cast;this.world=world;this.q=q;
  const fur=furMat(0xc4e2f2,0x274c73,.74);
  const shadowFur=furMat(0x567ba2,0x17345a,.80);
  const skinMat=furMat(0x8bb6cf,0x21486b,.66);
  const fangMat=furMat(WHITE,0x67b8dc,.35);
  this.ice=iceSkin(0x7be0ff,{opacity:.86});
  this.plates=iceSkin(0x3a84bd,{opacity:.92,emissive:0x134273});
  this.clear=iceSkin(0xa6ecff,{opacity:.62,emissive:0x2b7cb3});

  // Articulated Skeleton: body -> pelvis -> spine/torso -> head + arms + legs
  this.body=group(g);
  this.pelvis=group(this.body);this.pelvis.position.set(0,.72,0);
  node(this.pelvis,new T.DodecahedronGeometry(.36,0),shadowFur).scale.set(1.15,.72,.82);

  this.spine=group(this.pelvis);this.spine.position.set(0,.12,0);
  this.chest=node(this.spine,beastTorsoGeo(),fur);

  // Glowing frost heart core recessed in sternum (visible in 4★/5★)
  this.heart=node(this.spine,crystal(755,6),luminous(CYAN,.95));
  this.heart.position.set(0,.68,.43);this.heart.scale.setScalar(.16);
  world.bloom.mark(this.heart);
  this.heartCore=node(this.spine,crystal(759,5),luminous(RED,.92));
  this.heartCore.position.set(0,.68,.46);this.heartCore.scale.setScalar(.09);
  world.bloom.mark(this.heartCore);

  // Articulated Head & Jaw
  this.head=group(this.spine);this.head.position.set(0,1.22,.16);
  const cranium=node(this.head,new T.DodecahedronGeometry(.34,1),fur);cranium.scale.set(1.06,.96,.92);
  const brow=node(this.head,new T.BoxGeometry(.54,.14,.28),shadowFur);brow.position.set(0,.12,.22);brow.rotation.x=.22;
  const snout=node(this.head,new T.DodecahedronGeometry(.22,0),skinMat);snout.position.set(0,-.03,.24);snout.scale.set(1.12,.78,.72);
  // Swept-back glacial horns on brow
  this.horns=[-1,1].map(side=>{
   const horn=node(this.head,crystal(311+side*9,5),this.ice.material);
   horn.position.set(side*.25,.24,-.04);horn.rotation.set(-.58,side*.32,-side*.52);horn.scale.set(.10,.36,.10);
   return horn;
  });
  // Articulated lower jaw + fangs
  this.jaw=group(this.head);this.jaw.position.set(0,-.14,.16);
  const jawBone=node(this.jaw,new T.BoxGeometry(.38,.12,.24),skinMat);jawBone.position.set(0,-.04,.08);
  const maw=this.maw=node(this.jaw,new T.BoxGeometry(.32,.11,.14),new T.MeshBasicMaterial({color:0x0b162a}));
  maw.position.set(0,.02,.11);
  for(let i=0;i<5;i++){
   const fang=node(this.jaw,crystal(71+i,4),fangMat);
   fang.position.set((i-2)*.068,.06,.18);fang.scale.set(.026,.064+(i===0||i===4?.028:0),.026);
  }
  // Fierce glowing predator eyes under brow
  this.eyes=[-1,1].map(side=>{
   const eye=group(this.head);eye.position.set(side*.135,.055,.32);eye.rotation.z=side*.26;
   node(eye,new T.OctahedronGeometry(.065,0),luminous(RED,.96)).scale.set(1.45,.48,.45);
   const pupil=node(eye,new T.OctahedronGeometry(.032,0),luminous(GOLD,.94));pupil.position.z=.02;
   world.bloom.mark(pupil);return eye;
  });

  // Sculpted crystalline chest plates & dorsal ice mane (mounted to spine so they twist naturally!)
  this.armor=[];
  const mount=(parent,seed,x,y,z,sx,sy,sz,rx,rz,layer)=>{
   const m=node(parent,crystal(seed,5+seed%2),layer===2?this.clear.material:layer===1?this.ice.material:this.plates.material);
   return {m,x,y,z,sx,sy,sz,rx,rz,layer,seed};
  };
  for(let i=0;i<6;i++){
   const side=i%2===0?-1:1,row=Math.floor(i/2);
   this.armor.push(mount(this.spine,i+41,side*(.22+row*.08),.32+row*.26,.36-row*.04,.16+row*.03,.20+row*.02,.11,.22,side*(.35+row*.12),0));
  }
  this.spines=[];
  for(let i=0;i<11;i++){
   const layer=i<5?0:i<9?1:2,j=layer===0?i:layer===1?i-5:i-9;
   const span=layer===0?2:layer===1?1.5:.5;
   const spine=mount(this.spine,i+821,(j-span)*(.22+layer*.06),.72+layer*.26,-.30-layer*.08,
    .12+layer*.035,.34+Math.max(0,1.2-Math.abs(j-span))*.16+layer*.12,.11,-.56-layer*.16,(j-span)*-.28,layer);
   this.spines.push(spine);
  }

  // Hierarchical Articulated Arms (shoulder -> upperArm -> elbow -> forearm -> hand + ice claw gauntlet)
  this.arms=[-1,1].map(side=>{
   const shoulder=group(this.spine);shoulder.position.set(side*.64,1.02,.04);
   const pauldron=mount(shoulder,722+side,side*.08,.08,0,.28,.34,.24,-.15,-side*.55,0);
   this.armor.push(pauldron);
   const upperMesh=node(shoulder,limbGeo(.21,.16,.58),fur);
   const elbow=group(shoulder);elbow.position.set(0,-.54,0);
   const elbowSpur=mount(elbow,217+side,side*.10,.02,-.10,.13,.24,.12,-.45,-side*.65,1);
   this.armor.push(elbowSpur);
   const foreMesh=node(elbow,limbGeo(.19,.23,.62),shadowFur);
   const hand=group(elbow);hand.position.set(0,-.60,0);
   const palm=node(hand,new T.DodecahedronGeometry(.22,0),this.plates.material);palm.scale.set(1.12,.90,1.06);
   const talons=[];
   for(let k=0;k<4;k++){
    const talon=mount(hand,114+k+side*5,(k-1.5)*.09,-.24,.06,.042,.24+(1.5-Math.abs(k-1.5))*.045,.048,.28,(k-1.5)*.14,1);
    talons.push(talon);
   }
   const knuckle=mount(hand,630+side,0,.04,.18,.22,.16,.11,-.25,0,1);
   this.armor.push(knuckle);
   return {side,shoulder,elbow,hand,palm,talons,upperMesh,foreMesh};
  });

  // Hierarchical Articulated Legs (hip -> thigh -> knee -> shin -> foot)
  this.legs=[-1,1].map(side=>{
   const hip=group(this.pelvis);hip.position.set(side*.29,-.04,0);
   node(hip,limbGeo(.20,.15,.40),fur);
   const knee=group(hip);knee.position.set(0,-.38,0);
   node(knee,limbGeo(.16,.13,.38),shadowFur);
   const foot=node(knee,new T.BoxGeometry(.28,.14,.42),skinMat);foot.position.set(0,-.36,.08);
   return {side,hip,knee,foot};
  });

  this.aurora=Array.from({length:4},(_,i)=>{const r=new AirRibbon(i%2?VIOLET:CYAN,q.ribbon);this.spine.add(r);return r;});
  this.eyeTrail=clawTrails(this.head,q,2);
  this.breath=coldFlame(root,CYAN);
  this.hands=this.arms.map(a=>a.hand);
  this.flames=[coldFlame(this.spine,CYAN),coldFlame(this.spine,ICE_BLUE)];
  this.tmp=V();this.height=2.35;
 }

 coat(part,t,amount,loss){
  const {m,x,y,z,sx,sy,sz,rx,rz,seed}=part;
  m.visible=amount>.02;
  m.position.set(x*(1+loss*.55),y+loss*.22,z+loss*.45);
  m.rotation.set(rx+loss*.65,seed*.55+loss*3.8,rz+loss*(x<0?-1:1)*1.75);
  m.scale.set(Math.max(.002,sx*amount),Math.max(.002,sy*amount),Math.max(.002,sz*amount));
 }

 update(t,pose){
  const c=this.cast,star=c.star,size=pose.size,huge=star===5?ease(t,5.42,6.12)*(1-ease(t,7.68,8.8)):0;
  const detailed=star>=3&&(size>1.32||huge>.01);
  this.root.visible=detailed;
  if(!detailed){this.breath.group.visible=false;return;}
  const scale=size*1.12/this.height;
  // Frame the colossal Yeti cleanly in full heroic stance (feet to horns visible, never sunk underground!)
  const framing=1/(1+Math.max(0,size-2.6)*.14);
  const rawVisual=scale*framing/(1+.42*huge);
  const visual=Math.min(star===5?1.76:star===4?1.46:1.24,rawVisual);
  const z=star===5?T.MathUtils.lerp(pose.z,laneZ(3.1),.45+huge*.25):T.MathUtils.lerp(pose.z,T.MathUtils.clamp(pose.z,laneZ(2.2),laneZ(5.6)),.35);
  this.root.position.set(pose.x,.08+pose.lift*(1-.35*huge),z);
  this.root.scale.set(visual*(1+huge*.10),visual,visual*(1-huge*.06));
  const direction=c.direction;
  this.body.rotation.set(-.10+pose.crouch*.14,direction*(Math.PI*.20-huge*.10),0);
  if(star===5)this.root.position.y-=Math.min(.42,stageTopOffset(this.world.camera,this.body,giantBounds,.92));

  // Animate articulated pelvis & proud upright spine twist (facing camera cleanly instead of hunching down!)
  const roar=star===5?Math.max(crest(t,.85,1.25,1.65),crest(t,3.0,3.5,4.0),crest(t,5.45,6.0,6.6),crest(t,7.05,7.35,7.65)):
   star===4?Math.max(crest(t,.15,.55,.85),crest(t,3.0,3.35,3.75)):crest(t,.15,.48,.75);
  this.pelvis.position.y=.72-pose.crouch*.18;
  this.spine.rotation.set(-.08-.16*roar+pose.crouch*.22+pose.lean*.18,direction*pose.twist*.62,-pose.lean*.18);
  this.chest.scale.set(1+huge*.16,1-.08*pose.crouch,1+huge*.12);

  // Head & Roaring Jaw
  this.head.rotation.set(-.26*roar-.14*pose.impact,direction*.18*pose.twist,.06*Math.sin(t*7));
  this.jaw.rotation.x=.08+.56*Math.max(roar,pose.impact*.75);

  // Armor plates + 3★ ice-armor shatter burst
  const frenzy=star===5?ease(t,.50,1.0)*(1-ease(t,7.95,8.8)):ease(t,.10,.48);
  const fade=1-ease(t,YETI_STARS[star-1].duration-.45,YETI_STARS[star-1].duration);
  const shattered=star===3?Math.max(crest(t,1.76,1.89,2.14),crest(t,2.10,2.22,2.48)):
   star===4?crest(t,4.82,4.94,5.18):Math.max(crest(t,5.38,5.56,5.82),crest(t,7.48,7.74,8.62));
  [...this.armor,...this.spines].forEach((part,i)=>{
   const layer=part.layer,grow=ease(t,.14+(i%7)*.04,.46+(i%7)*.06);
   const tier=layer===2?(star===5?ease(t,3.0,3.45):star===4?.88:0):1;
   const loss=shattered*(.55+(i%4)*.15);
   this.coat(part,t,grow*tier*fade*(1-loss)*(1+huge*.28),loss);
  });

  // Glowing Heart Core
  const pulse=.70+.30*Math.sin(t*(7+huge*8))**2;
  this.heart.visible=this.heartCore.visible=star>=4;
  this.heart.scale.setScalar((.15+huge*.10)*pulse*fade);
  this.heartCore.scale.setScalar((.08+huge*.06)*pulse*fade);

  // Articulated Arms with real windup, follow-through, chest-beat, weapon swing, and sky-tear!
  const chestBeat=star===3?Math.max(crest(t,.18,.30,.42),crest(t,.42,.54,.66)):0;
  const weapon=star===4?crest(t,1.82,2.55,3.12):star===5?crest(t,4.22,4.88,5.48):0;
  const grapple=star===5?crest(t,6.05,6.62,7.02):0;
  const finalCross=star===5?crest(t,7.12,7.40,7.72):0;
  const slamDrive=star===3?crest(t,2.68,2.82,3.04):star===4?crest(t,4.68,4.86,5.08):star===5?crest(t,7.22,7.40,7.62):0;

  this.arms.forEach((arm,i)=>{
   const {side,shoulder,elbow,hand,talons}=arm;
   const strike=i===0?pose.left:pose.right;
   const windup=i===0?crest(t,star===3?.70:.10,star===3?.82:.20,star===3?.90:.28):0;
   // Shoulder pitch/roll/yaw
   let sx=-.42-1.25*strike-1.55*slamDrive-1.15*roar-.85*weapon-.95*grapple+.45*windup;
   let sz=side*(.28+.62*roar+.55*grapple-.82*chestBeat-.95*finalCross+.35*weapon);
   let sy=side*(.18+.42*strike-.65*chestBeat-.95*finalCross);
   if(star===4&&i===1&&weapon>.05){
    // Right hand swings the Glacial Greataxe wide overhead & across
    const cleave=Math.sin(t*14)*weapon;
    sx=-1.55-.72*cleave;sz=side*(.35+.58*cleave);sy=-.35*cleave;
   }
   if(star===5&&weapon>.05){
    const cleave=Math.sin(t*13+i*Math.PI)*weapon;
    sx=-1.40-.65*cleave;sz=side*(.42+.52*cleave);
   }
   shoulder.rotation.set(sx,sy,sz);
   elbow.rotation.set(-.58-.62*chestBeat-.48*roar+.38*strike+.55*slamDrive,0,side*(.16-.35*chestBeat));
   hand.rotation.set(-.22*strike-.35*slamDrive,0,-side*(.20*weapon+.45*finalCross));
   talons.forEach((part,k)=>this.coat(part,t,(1+strike*.28+huge*.45)*fade*(1-shattered*.42),shattered*.5));
  });

  // Articulated Legs with weight-shifted crouch & stride
  const stride=Math.sin(t*(star===4?16:12))*Math.max(pose.crouch,.35*pose.arm);
  this.legs.forEach(({side,hip,knee},i)=>{
   const phase=i===0?stride:-stride;
   hip.rotation.set(-.34*pose.crouch+.46*phase-.32*pose.lift,0,side*.12);
   knee.rotation.set(.62*pose.crouch+.34*Math.max(0,-phase)+.55*pose.lift,0,0);
  });

  for(const skin of [this.ice,this.plates,this.clear]){
   skin.t.value=t;skin.stress.value=(.45+2.2*huge+frenzy+pose.impact*.65)*fade;
  }
  this.eyes.forEach(eye=>eye.scale.set(1+huge*.45,.82+pulse*.24,1));
  const focus=star===5?ease(t,YETI_HOLD-.20,YETI_HOLD)*(1-ease(t,YETI_VERDICT+.12,YETI_VERDICT+.48)):0;
  this.eyeTrail.forEach((r,i)=>r.trace((u,v)=>v.set((i?1:-1)*(.14+u*.42),.05+.08*u*Math.sin(t*14-u*18),.34+u*.18),
   .022+huge*.018,huge*.62*fade,t,.80));
  this.aurora.forEach((r,i)=>r.trace((u,v)=>v.set((i-1.5)*.22+Math.sin(t*7-u*8+i)*.14*u,1.15+u*.58+.10*u*Math.sin(u*11+t*5),-.28-u*.52),.038+huge*.065,huge*(.76-.36*focus)*fade,t,.90));
  this.flames.forEach((f,i)=>{
   f.group.position.set((i?1:-1)*.42,.95,-.26);f.group.rotation.set(.15,(i?1:-1)*.32,1.38);
   drawFlame(f,t*1.3,fade*(star===4?ease(t,2.95,3.28):ease(t,5.42,6.12))*.52,.32+.14*huge,.42+huge*.14);
  });
  const breathing=star===5?Math.max(.34*crest(t,1.02,1.36,1.72),.76*crest(t,3.48,3.75,4.04),crest(t,6.92,7.14,7.38)):.44*crest(t,.52,.92,1.18);
  if(breathing>.008){
   this.maw.getWorldPosition(this.tmp);
   this.root.parent.worldToLocal(this.tmp);
   this.breath.group.position.copy(this.tmp);
   this.breath.group.rotation.set(0,direction===1?.08:Math.PI+.08,-direction*.22);
   drawFlame(this.breath,t,breathing*fade*(1-.62*focus),1+huge*(2.3-.75*focus),.85+huge*(1.1-.55*focus));
  }else this.breath.group.visible=false;
 }
}

export function clawSocket(root){
 const g=group(root),ice=iceSkin(CYAN,{opacity:.88});
 const fore=node(g,crystal(127,6),ice.material),claws=Array.from({length:4},(_,i)=>{
  const m=node(g,crystal(811+i,5),ice.material);m.position.set(.14+i*.03,0,(i-1.5)*.052);
  m.rotation.z=-1.24+(i-1.5)*.16;m.scale.set(.040,.14+(1.5-Math.abs(i-1.5))*.036,.034);return m;
 });
 fore.rotation.z=-Math.PI/2;fore.scale.set(.12,.22,.11);
 return {g,ice,claws};
}

export function weaponMesh(root,seed,doubleBlade=false){
 const g=group(root),haftMat=furMat(0x88c8e8,0x3a88bd,.30),ice=iceSkin(0x9af2ff,{opacity:.92}),n=doubleBlade?6:5;
 const haft=node(g,new T.CylinderGeometry(.052,.076,1.18,6),haftMat);haft.position.y=.48;
 const guard=node(g,new T.OctahedronGeometry(.14,0),luminous(CYAN,.88));guard.position.y=.76;guard.scale.set(1.6,.52,.85);
 const outline=doubleBlade?[[0,.45],[.46,.82],[.38,1.18],[.54,1.56],[.18,1.98],[-.16,1.80],[-.32,1.38],[-.22,.80]]:
  [[-.18,.78],[.12,.88],[.52,.58],[.78,.78],[.92,1.22],[.72,1.76],[.38,1.58],[.08,1.48],[-.26,1.18]];
 const shape=new T.Shape();
 outline.forEach(([x,y],i)=>{if(i)shape.lineTo(x,y);else shape.moveTo(x,y);});shape.closePath();
 const bevel=new T.ExtrudeGeometry(shape,{depth:.14,bevelEnabled:true,bevelSize:.048,bevelThickness:.052,bevelSegments:2,steps:1}).translate(0,0,-.070);
 const blade=node(g,bevel,ice.material),edge=node(g,new T.TubeGeometry(
  new T.CatmullRomCurve3(outline.slice(2,6).map(([x,y])=>V(x,y,.11))),16,.028,6),luminous(WHITE,.94));
 const shell=[];
 for(let k=0;k<n;k++){
  const m=node(g,crystal(seed+k,5+k%2),ice.material);const side=k%2===0?-1:1;
  const f=k/Math.max(1,n-1),x=doubleBlade?side*.14+Math.sin(f*Math.PI)*.24:side*(.16+f*.34);
  const y=doubleBlade?.80+f*.82:.88+(k%3)*.18;
  const s=V(.10+f*.10,.32-f*.09,.10+.04*(k%2));
  m.position.set(x,y,0);m.rotation.z=side*(doubleBlade?.26:.84);
  shell.push({m,x,y,shape:s,side,k});
 }
 return {g,ice,shell,haft,guard,blade,edge};
}
export function poseWeapon(weapon,t,alpha,assembly,shatter){
 weapon.g.visible=alpha>.007;
 weapon.ice.t.value=t;weapon.ice.stress.value=.9+1.2*shatter;
 weapon.haft.visible=assembly>.30&&shatter<.58;
 weapon.guard.visible=assembly>.30&&shatter<.58;
 for(const mesh of [weapon.blade,weapon.edge]){
  mesh.visible=assembly>.26&&shatter<.64;
  mesh.scale.set(assembly*(1-shatter*.42),assembly*(1-shatter*.42),1+shatter*.42);
 }
 weapon.edge.material.opacity=alpha*(1-shatter)*.90;
 for(const {m,x,y,shape,side,k} of weapon.shell){
  m.position.set(x*(.42+.58*assembly)+shatter*side*(.28+k*.18),y*(.58+.42*assembly)-shatter*shatter*k*.15,shatter*side*.64);
  m.rotation.z=side*(.34+.42*assembly+shatter*2.6);
  m.scale.copy(shape).multiplyScalar((.55+.45*assembly)*alpha*(1-shatter*.86));
 }
}
