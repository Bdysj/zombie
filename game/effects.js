import * as T from './three.js';
import {createBrushCrossTexture} from './brush-cross.js';
import {PLANTS,laneZ,seededRandom} from './config.js';
import {COMPLETED_PLANT_HEIGHTS,FLAME_PEA_COLOR} from './classic-plants.js';
import {CACTUS} from './cactus-skill.js';
import {MELON_PLANTS} from './melon-skill.js';
import {createStudioBus} from './audio-synth.js';
import {ProjectileAudio} from './projectile-audio.js';
import {PlantAudio} from './plant-audio.js';
import {PlantCardAudio} from './plant-card-audio.js';
import {ZombieRosterAudio} from './zombie-roster-audio.js';
import {CombatAudio} from './combat-audio.js';
import {CATAPULT,GIANT,MECH,ROSTER_VERDICT} from './final-roster-cards.js';
import {makeGlow,labelTexture} from './visuals.js';
import {AdditiveParticles} from './additive-particles.js';
import {VfxPool,LabelTextureCache,sharedRing,sharedGeometry,isSharedGeometry,disposeTree} from './vfx-pool.js';

/** Muzzle-flash tint for a fire/mouthRelease event; safe for zombie or tower sources. */
export function releaseFlashColor(kind){
 return PLANTS[kind]?.color??(kind==='classic-dr-zomboss'?0xff7845:0xd98057);
}

export class Effects{
 constructor(world){
  this.world=world;this.scene=world.scene;this.particles=[];this.active=[];this.shake=0;this.rng=seededRandom(183);
  this.dot=new T.IcosahedronGeometry(1,0);this.shared=new Set([this.dot]);this.colors=new Map();
  this.burstBatch=new AdditiveParticles(this.scene,this.dot);this.particlePose=new T.Object3D();
  this.quality='full';this.reduced=false;this.sound=false;
  // Pulses, flashes and floating labels fire on nearly every hit/cast; recycle their meshes and
  // materials instead of allocating (and later disposing) fresh GPU resources each time.
  this.pulsePool=new VfxPool(()=>{
   const group=new T.Group(),wave=sharedRing(0xffffff,.32,.025),glow=makeGlow(this.world.glow,0xffffff,1,.65);
   glow.position.y=.2;group.add(wave,glow);return {group,wave,glow};
  },{cap:64,destroy:item=>disposeTree(item.group)});
  this.flashPool=new VfxPool(()=>makeGlow(this.world.glow,0xffffff,1,1),{cap:64,destroy:disposeTree});
  this.numberPool=new VfxPool(()=>{
   const sprite=new T.Sprite(new T.SpriteMaterial({map:null,transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide}));
   sprite.scale.set(.9,.225,1);return sprite;
  },{cap:32,destroy:disposeTree});
  this.labels=new LabelTextureCache(labelTexture,{cap:48});
 }
 setQuality(q,reduced){
  this.quality=q;this.reduced=reduced;
  if(reduced){
   this.clearVisuals();
   this.projectileAudio?.clear();this.plantAudio?.clear();this.combatAudio?.clear();
  }
 }
 material(color){if(!this.colors.has(color))this.colors.set(color,new T.MeshBasicMaterial({color,transparent:true,depthWrite:false,toneMapped:false}));return this.colors.get(color);}
 burst(x,lane,color,count=18,power=1){
  if(this.reduced)return;
  const scale=this.world.effectScale??1;
  count=Math.round(count*(this.quality==='light'?.3:1)*scale);
  const cap=Math.round((this.quality==='light'?75:300)*scale),tint=new T.Color(color),z=laneZ(lane);
  for(let i=0;i<count&&this.particles.length<cap;i++){
   const angle=this.rng()*Math.PI*2,speed=(.5+this.rng()*2)*power,size=.025+this.rng()*.045;
   this.particles.push({position:new T.Vector3(x,.65,z),color:tint,
    v:new T.Vector3(Math.cos(angle)*speed,1+this.rng()*3,Math.sin(angle)*speed*.6),age:0,life:.4+this.rng()*.55,size});
  }
 }
 pulse(x,lane,color,size=1.4,duration=.5){
  const scale=this.world.effectScale??1,z=laneZ(lane);
  if(scale<1){
   const overlap=this.active.some(e=>e.kind==='pulse'&&e.color===color&&e.age<.065&&Math.abs(e.size-size)<.45&&
    Math.hypot(e.group.position.x-x,e.group.position.z-z)<.55);
   if(overlap||this.active.filter(e=>e.kind==='pulse').length>=24)return;
  }
  const item=this.pulsePool.acquire(),{group,wave,glow}=item;
  group.position.set(x,.13,z);
  wave.material.color.set(color);wave.material.opacity=.75;wave.scale.set(1,1,1);
  glow.material.map=this.world.glow;glow.material.color.set(color);glow.material.opacity=.65;glow.scale.set(1,1,1);
  this.scene.add(group);
  this.active.push({kind:'pulse',group,wave,glow,color,size,life:this.reduced?.2:duration*(scale<1?.81:1),age:0,
   pool:this.pulsePool,item});
 }
 cactusAsh(unit){
  if(this.reduced)return;
  const cap=this.quality==='light'?105:360;
  const count=this.quality==='light'?22:49;
  const palette=[0xaaa29b,0x80716a,0xd2c2ad];
  for(let i=0;i<count&&this.particles.length<cap;i++){
   const mesh=new T.Mesh(this.dot,this.material(palette[i%3]));
   const angle=this.rng()*Math.PI*2,speed=(.6+this.rng())*.65;
   mesh.position.set(unit.x+(this.rng()-.5)*.43,.27+this.rng()*.93,laneZ(unit.lane)+(this.rng()-.5)*.31);
   const size=.026+this.rng()*.055;
   mesh.scale.setScalar(size);
   this.scene.add(mesh);
   this.particles.push({mesh,v:new T.Vector3(Math.cos(angle)*speed,.45+this.rng()*.92,Math.sin(angle)*speed*.8),
    age:0,life:.75+this.rng()*.68,size,gravity:.64});
  }
 }
  number(x,lane,text,color='#eff8ca'){
   let numbers=0;for(const e of this.active)if(e.kind==='number')numbers++;
   if(numbers>(this.quality==='full'?30:10))return;
   const map=this.labels.acquire(text,color,34),sprite=this.numberPool.acquire();
   sprite.material.map=map;sprite.material.opacity=1;sprite.position.set(x,1.65,laneZ(lane)+.1);
   this.scene.add(sprite);this.active.push({kind:'number',group:sprite,age:0,life:.7,map,pool:this.numberPool,item:sprite});
  }
  flash(x,lane,color,size=2,position){
   const glow=this.flashPool.acquire();
   glow.material.map=this.world.glow;glow.material.color.set(color);glow.material.opacity=1;glow.scale.set(size,size,1);
   if(position)glow.position.copy(position);else glow.position.set(x,.75,laneZ(lane));
   this.scene.add(glow);this.active.push({kind:'flash',group:glow,age:0,life:this.reduced?.12:.27,size,pool:this.flashPool,item:glow});
  }
  crystals(x,lane,five){if(this.reduced)return;const group=new T.Group();group.position.set(x,.1,laneZ(lane));const material=new T.MeshStandardMaterial({color:0xa4ecff,emissive:0x278bc3,emissiveIntensity:.7,transparent:true,opacity:.8,roughness:.2});const count=five?9:4;const geometry=sharedGeometry(five?'effects:crystal5':'effects:crystal',()=>new T.ConeGeometry(.14,five?.9:.4,4));for(let i=0;i<count;i++){const angle=i/count*Math.PI*2,crystal=new T.Mesh(geometry,material);crystal.position.set(Math.cos(angle)*(five?.9:.4),.3,Math.sin(angle)*(five?.65:.3));crystal.rotation.z=Math.cos(angle)*.4;group.add(crystal);}this.scene.add(group);this.active.push({kind:'crystals',group,age:0,life:five?.85:.45});}
 meteor(e){
  const group=new T.Group();group.position.set(e.x,.14,laneZ(e.lane));const points=[];for(let i=0;i<14;i++){const a=i/14*Math.PI*2,len=1.2+this.rng()*1.3;let last=new T.Vector3(Math.cos(a)*.15,0,Math.sin(a)*.15);for(let j=1;j<=4;j++){const t=j/4,next=new T.Vector3(Math.cos(a)*len*t+Math.sin(j*2+i)*.09,.015,Math.sin(a)*len*t);points.push(last,next);last=next;}}
  const cracks=new T.LineSegments(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:0xffe9b1,transparent:true,opacity:.9,depthWrite:false,toneMapped:false}));group.add(cracks);const plume=new T.Mesh(new T.ConeGeometry(.65,3.3,12,1,true),new T.MeshBasicMaterial({color:0xffd497,transparent:true,opacity:.25,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}));plume.position.y=1.4;group.add(plume);this.scene.add(group);this.active.push({kind:'meteor',group,cracks,plume,age:0,life:.85});
 }
 slashCross(e,{color=0xffffff,life=.32}={}){
  const actor=this.world.actors.entries.get(e.id);
  const height=actor?.height??1.1;
  const group=new T.Group();
  this.brushCross??=createBrushCrossTexture();
  const material=new T.MeshBasicMaterial({map:this.brushCross,color,transparent:true,depthWrite:false,
   depthTest:false,toneMapped:false,fog:false,side:T.DoubleSide});
  const mark=new T.Mesh(sharedGeometry('effects:brushCross',()=>new T.PlaneGeometry(1,.91)),material);
  mark.scale.set(height,height,1);
  mark.renderOrder=19;
  group.add(mark);
  group.position.set(e.x,.08+height*.53,laneZ(e.lane));
  group.quaternion.copy(this.world.camera.quaternion);
  this.scene.add(group);
  this.active.push({kind:'woodlandCross',group,material,height,unitId:e.id,age:0,life});
 }
 playCombatCue(cue,e={},opts={}){
  if(!this.sound)return;
  this.combatAudio?.play(cue,e,this.world.mirrored,opts);
 }
 event(e,b){
  if(e.cactusAsh)this.cactusAsh(e);
  if(this.sound){
   if(!this.plantCardAudio?.ownsLegacy(e))this.projectileAudio?.event(e,this.world.mirrored);
   this.plantAudio?.event(e,b,this.world.mirrored);
  }
  switch(e.type){
   case 'plant':
   case 'unitSpawn':{
    const card=e.card??e.zombieType??e.kind;
    const titan=['classic-gargantuar','classic-dr-zomboss'].includes(card)||(card==='charger'&&e.star===5);
    const heavy=['classic-zombie-yeti','classic-zomboni','classic-catapult-zombie','classic-tallnut','classic-cob-cannon','classic-doom-shroom'].includes(card);
    if(titan){
     this.pulse(e.x,e.lane,0xffb36c,2.85,.68);
     this.pulse(e.x,e.lane,0xffe4ad,1.75,.46);
     this.burst(e.x,e.lane,0xd8b17e,34,1.35);
     if(!this.reduced)this.shake=Math.max(this.shake,this.quality==='full'?.095:.048);
    }else if(heavy){
     this.pulse(e.x,e.lane,0xcde7a5,1.85,.48);
     this.burst(e.x,e.lane,0xc8c098,18,.82);
     if(!this.reduced)this.shake=Math.max(this.shake,this.quality==='full'?.042:.02);
    }else{
     this.pulse(e.x,e.lane,PLANTS[card]?.color??0xb7e4d8,1.05,.32);
     this.burst(e.x,e.lane,PLANTS[card]?.color??0xd8c9ff,8,.52);
    }
    break;
   }
   case 'manaFull':
    this.pulse(e.x,e.lane,0x64eaff,1.45,.44);
    this.burst(e.x,e.lane,0x8ef4ff,12,.68);
    this.number(e.x,e.lane,'满蓝','#8df3ff');
    break;
   case 'skillWindup':
    this.pulse(e.x,e.lane,0xffcf6e,1.85,.54);
    this.flash(e.x,e.lane,0xffe59b,1.45);
    break;
   case 'skillInterrupt':
    this.pulse(e.x,e.lane,0xff6262,1.95,.46);
    this.burst(e.x,e.lane,0xff7a70,22,1.05);
    this.number(e.x,e.lane,'打断!','#ff8880');
    if(!this.reduced)this.shake=Math.max(this.shake,.045);
    break;
   case 'rosterGroundHit':
   case ROSTER_VERDICT:{
    const shake=this.reduced?0:e.shake*(this.quality==='full'?1:.51);
    this.shake=Math.max(this.shake,shake);
    break;
   }
   case 'rosterImpact':
    if(e.kind===GIANT||e.kind===CATAPULT||e.kind===MECH){
     if(!this.reduced&&e.star>=3)this.shake=Math.max(this.shake,(this.quality==='full'?.062:.032)*(e.star-2));
    }
    break;
   case 'fire':
    if(e.mode==='almanacArc'){
     const melon=MELON_PLANTS.includes(e.kind);
     const socket=melon?this.world.actors.melonSocket(e.source,e.kind):null;
     if(!melon||socket)this.flash(e.startX,e.startLane,PLANTS[e.kind]?.color??0xff9864,melon?.24:.38,socket);
     break;
    }
    if(e.mouthUntil!==undefined||e.kind===CACTUS||e.kind==='pea')break;
   // Zombies (and card-clash tower shots) also emit fire/mouthRelease; their kind is not in PLANTS.
   case 'mouthRelease':this.flash(e.startX,e.lane,releaseFlashColor(e.kind),.22,this.world.actors.shotSocket?.(e.source,e.kind,e.direction,(e.shotLane??e.lane)-e.lane)??undefined);break;
   case 'almanacGold':
   case 'economyGold':this.number(e.x,e.lane,'+'+e.amount+' 金币','#f6d878');this.burst(e.x,e.lane,0xf6d878,10,.45);break;
   case 'attack':
    if(e.kind===CACTUS)this.flash(e.x,e.lane,0xd9ab55,e.star===5?.48:.26,this.world.actors.cactusSocket(e.id,true));
    break;
   case 'basicMeleeImpact':{
    const color=PLANTS[e.kind]?.color??0xe6b28f;
    if(e.kind==='classic-gloom-shroom'||e.area==='impact')this.pulse(e.x,e.lane,color,1.4,.32);
    else this.flash(e.x,e.lane,color,.36);
    this.burst(e.x,e.lane,color,5,.48);
    break;
   }
   case 'cactusShatter':this.burst(e.x,e.lane,0xe2d798,23,.8);break;
   case 'classicPlantAction':{
    const color=PLANTS[e.kind].color;
    if(e.label){this.number(e.x,e.lane,'+'+e.amount+' '+e.label,PLANTS[e.kind].css);this.pulse(e.x,e.lane,color,.9,.5);}
    if(e.kind==='classic-plantern')this.pulse(e.x,e.lane,color,1.7,.5);
    break;
   }
   case 'classicWindLaunch':this.pulse(e.x,e.lane,0xbce7a6,1,.38);break;
   case 'classicPeaIgnite':this.burst(e.x,e.lane,FLAME_PEA_COLOR,7,.65);break;
   case 'reserveImpact':{
    const color=PLANTS[e.kind]?.color??(e.kind==='classic-jack-in-the-box'?0xff9e60:0xe38c70);
    this.pulse(e.x,e.lane,color,e.kind==='classic-flag-zombie'?1.2:1.5,.48);
    this.burst(e.x,e.lane,color,15,.69);
    break;
   }
   case 'hit':{
    if(e.shield||!['bleed','gatlingVolley','repeaterStorm','threepeater','threepeaterFinale','splitShot','splitSweep',
     'splitFinale','splitMine','puffShot','puffFog','puffPoison','puffRain','puffShared','puffFinale','puffDeath',
     'seaBubble','seaZap','seaJellyBlast','seaPressure','seaMawBite','seaMawBlast','seaVerdict',
     'starScatter','starBlade','starMeteor','starSweep','starArrayBlast','starVerdict',
     'chompWhip','chompBite','chompAcid','chompAcidTick','chompChain','chompChainFinal','chompVerdict',
     'gloomWave','gloomFog','gloomPoison','gloomToxicBlast','gloomResonanceBlast',
     'gloomStorm','gloomBomb','gloomImplosion','gloomVerdict','bloomBomb','bloomNetwork','bloomPoison','bloomVerdict'].includes(e.feedback))
     this.burst(e.x,e.lane,e.shield?0x98e4ff:0xc6ef86,9,.5);
    break;
   }
   case 'shieldBreak':if(e.unitType!=='classic-conehead'){this.burst(e.x,e.lane,0xacf0ff,55,1.5);this.pulse(e.x,e.lane,0xb3eaff,2,.55);this.flash(e.x,e.lane,0xc4f4ff,2.2);this.shake=Math.max(this.shake,.045);}break;
   case 'meleeSkill':
    if((e.kind==='classic-cone-ducky'||e.kind==='classic-bucket-ducky')&&
      ['marineBreach','marineWaterHit','platformBurst','wreckCrush','barrierBurst','armorCrash'].includes(e.cue)){
     this.shake=Math.max(this.shake,this.reduced?.024:.085);
    }
    break;
   case 'enchant':this.pulse(e.x,e.lane,0xc29aff,2,.8);this.burst(e.x,e.lane,0xd6b0ff,30,1);break;
   case 'toxicZone':this.pulse(e.x,e.lane,0xb65cf0,2,.6);break;
   case 'toxicFirework':this.flash(e.x,e.lane,0xdba5ff,5);this.shake=Math.max(this.shake,.05);break;
   case 'explosion':this.burst(e.x,e.lane,0xffba6a,e.five?75:30,e.five?1.7:1);this.flash(e.x,e.lane,0xffd7a4,e.five?4:2);this.pulse(e.x,e.lane,0xffc27c,e.five?3.2:1.7,e.five?.8:.5);if(e.five)this.pulse(e.x,e.lane,0xfff4c9,2.4,.55);this.shake=Math.max(this.shake,e.five?.075:.025);break;
   case 'frost':this.burst(e.x,e.lane,0xa5eaff,e.five?45:12,1);this.pulse(e.x,e.lane,0x7ae5ff,e.five?2.6:.8,e.five?.8:.3);this.crystals(e.x,e.lane,e.five);if(e.five){this.flash(e.x,e.lane,0xc0f4ff,3);this.shake=Math.max(this.shake,.035);}break;
   case 'slam':this.burst(e.x,e.lane,0xf7d18d,e.five?45:12,1);this.pulse(e.x,e.lane,0xffd894,e.five?2.6:.7,e.five?.7:.3);this.shake=Math.max(this.shake,e.five?.065:.01);break;
   case 'woodlandPass':this.burst(e.x,e.lane,0xbd9bff,22,1);break;
   case 'woodlandReturn':this.burst(e.x,e.lane,0xe0c9ff,20,.7);break;
   case 'umberThrowLaunch':this.burst(e.x,e.lane,0xe5c3a1,8,.9);break;
   case 'umberThrowLand':this.pulse(e.x,e.lane,0xe6b896,.8,.28);this.burst(e.x,e.lane,0xcba380,10,.7);break;
   case 'woodlandCross':this.slashCross(e);this.burst(e.x,e.lane,0xfffbef,15,.8);if(e.execute)this.number(e.x,e.lane,'秒杀','#fffbf2');break;
   case 'repeaterExecute':
    this.slashCross(e,{color:0xffe794,life:.40});
    this.flash(e.x,e.lane,0xffdf7e,1.75);this.burst(e.x,e.lane,0xffd16c,19,.8);
    this.number(e.x,e.lane,'斩杀','#ffebaa');
    break;
   case 'threepeaterMuzzle':{
    const position=this.world.actors.shotSocket(e.id,'classic-threepeater',undefined,e.head);
    this.flash(e.x,e.lane,e.color,.44,position);
    break;
   }
   case 'threepeaterFusion':
    this.flash(e.x,e.lane,0xe5ff91,1.6);this.pulse(e.x,e.lane,0x91fb57,1.25,.36);
    this.burst(e.x,e.lane,0xb3f567,15,.7);break;
   case 'threepeaterImpact':{
    const color=e.color;
    this.burst(e.x,e.lane,color,e.final?11:e.star>=4?3:8,e.final?.97:.54);
    if(e.star>=4||e.element==='fire')this.flash(e.x,e.lane,color,e.final?1.55:.66);
    if(e.element==='ice')this.crystals(e.x,e.lane,false);
    else if(e.element==='fire'||e.element==='poison')this.pulse(e.x,e.lane,color,e.element==='poison'?1.12:.69,.35);
    break;
   }
   case 'threepeaterFinale':
    this.flash(e.x,e.lane,0xf5ffbf,6.1);this.pulse(e.x,e.lane,0xdaff7f,3.5,.5);
    this.burst(e.x,e.lane,0xc4ff7c,48,2.1);this.shake=Math.max(this.shake,.055);break;
   case 'plantSkillMuzzle':{
    const anchor=this.world.actors.shotSocket(e.id,e.kind,e.direction);
    this.flash(e.x,e.lane,e.color,.45,anchor);break;
   }
   case 'plantSkillImpact':
    this.burst(e.x,e.lane,e.color,8,.5);this.pulse(e.x,e.lane,e.color,.38,.17);break;
   case 'splitTurn':
    this.flash(e.x,e.lane,0xffe49a,1.45);this.pulse(e.x,e.lane,0xf4d467,.85,.33);
    this.burst(e.x,e.lane,0xffcb6a,10,.51);break;
   case 'splitMine':
    this.flash(e.x,e.lane,0xccff73,1.50);this.pulse(e.x,e.lane,0xbefa57,1.13,.38);
    this.burst(e.x,e.lane,0xc3ff5f,24,1.2);break;
   case 'splitFinale':
    this.flash(e.x,e.lane,e.star===5?0xffe6ab:0xdefe90,e.star===5?6:3);
    this.pulse(e.x,e.lane,e.star===5?0xb66dff:0x9ef164,e.star===5?4.6:3.4,.63);
    this.burst(e.x,e.lane,e.star===5?0xffd681:0xb0fb71,e.star===5?61:35,2.1);
    if(e.star===5)this.shake=Math.max(this.shake,.065);
    break;
   case 'puffBurst':
    this.pulse(e.x,e.lane,0xd58dff,e.radius,.43);
    this.burst(e.x,e.lane,0xbe74f7,e.star===4?24:15,.9);this.flash(e.x,e.lane,0xe4a8ff,1.35);break;
   case 'puffInfect':
    this.burst(e.x,e.lane,0xdbabff,e.star===5?5:10,.42);break;
   case 'puffPillar':
    this.flash(e.x,e.lane,0xefb5ff,1.85);this.burst(e.x,e.lane,0xe8a6ff,13,.90);break;
   case 'puffFinale':
    this.flash(e.x,e.lane,0xf2c8ff,3.7);this.pulse(e.x,e.lane,0xdd92ff,3.5,.65);break;
   case 'seaMawBlast':this.shake=Math.max(this.shake,.046);break;
   case 'seaRiteVerdict':this.flash(e.x,e.lane,0xc9f6ff,7.8);this.shake=Math.max(this.shake,.115);break;
   case 'starMeteorLand':this.shake=Math.max(this.shake,.012);break;
   case 'starArrayBlast':this.shake=Math.max(this.shake,.066);break;
   case 'starRiteBeat':if(e.stage===5)this.shake=Math.max(this.shake,.043);break;
   case 'starVerdict':this.shake=Math.max(this.shake,.116);break;
   case 'chompChain':case 'chompChainFinal':this.shake=Math.max(this.shake,e.type==='chompChainFinal'?.066:.024);break;
   case 'chompVerdict':this.shake=Math.max(this.shake,.145);break;
   case 'gloomBomb':this.shake=Math.max(this.shake,.023);break;
   case 'gloomImplosion':this.shake=Math.max(this.shake,.073);break;
   case 'gloomVerdict':this.shake=Math.max(this.shake,.138);break;
   case 'umberGrab':this.pulse(e.x,e.lane,0xb76754,.8,.26);break;
   case 'umberBackstab':this.burst(e.x,e.lane,0xffce91,e.star===5?24:12,1);break;
   case 'fortressImpact':case 'fortressPeak':case 'fortressPillar':case 'fortressShieldLand':
    this.shake=Math.max(this.shake,e.type==='fortressPeak'?.093:.023);break;
   case 'fortressVerdict':this.shake=Math.max(this.shake,e.kind==='nut'?.152:.19);break;
   case 'supportContact':if(e.index===3)this.shake=Math.max(this.shake,.028);break;
   case 'planternVerdict':case 'soilVerdict':this.shake=Math.max(this.shake,e.type==='soilVerdict'?.115:.064);break;
   case 'cabbageImpact':if(['hammer','core','rain'].includes(e.style))this.shake=Math.max(this.shake,.07);break;
   case 'cabbageVerdict':this.shake=Math.max(this.shake,.145);break;
   case 'melonImpact':if(e.style==='heavy')this.shake=Math.max(this.shake,.074);break;
   case 'melonCannonBeat':this.shake=Math.max(this.shake,['cannonEnd','avalanche'].includes(e.style)?.123:.037);break;
   case 'melonVerdict':this.shake=Math.max(this.shake,.16);break;
   case 'cobLaunch':this.shake=Math.max(this.shake,e.star>=4?.085:.04);break;
   case 'cobBlast':if(['heavy','drill','final','orbital','secondary'].includes(e.style))this.shake=Math.max(this.shake,e.star>=4?.13:.071);break;
   case 'pogoImpact':this.shake=Math.max(this.shake,e.final?(e.star===4?.13:.046):.024);break;
   case 'pogoVerdict':this.shake=Math.max(this.shake,.17);break;
   case 'bungeeImpact':this.shake=Math.max(this.shake,e.final?.10:.025);break;
   case 'bungeeVerdict':this.shake=Math.max(this.shake,.15);break;
   case 'balloonImpact':this.shake=Math.max(this.shake,e.star===4&&e.index===2?.112:e.star>=3?.048:.017);break;
   case 'balloonVerdict':this.shake=Math.max(this.shake,.15);break;
   case 'garlicBeat':if(e.style==='pressure')this.shake=Math.max(this.shake,.068);break;
   case 'garlicVerdict':this.shake=Math.max(this.shake,.15);break;
   case 'cobVerdict':this.shake=Math.max(this.shake,.22);break;
   case 'skillStart':if(e.kind==='pea')this.pulse(e.x,e.lane,0xcaff69,1.5,.3);if(e.kind==='nut'&&!e.fortress)this.burst(e.x,e.lane,0xffd48c,25,1);break;
   case 'radialPulse':if(e.tick%3===1)this.burst(e.x,e.lane,0xd3ff8d,5,.35);break;
   case 'frostImpact':this.burst(e.x,e.lane,0xb2eeff,e.hit?12:5,.55);break;
   case 'meteorImpact':if(!this.reduced)this.meteor(e);this.burst(e.x,e.lane,0xffbc6a,100,2.6);this.flash(e.x,e.lane,0xffedc5,5);this.pulse(e.x,e.lane,0xffcf83,4,1);this.pulse(e.x,e.lane,0xffffff,3,.6);this.shake=Math.max(this.shake,.2);break;
   case 'chargeStart':this.burst(e.x,e.lane,0xeeb76b,e.star===5?28:12,1.3);break;
   case 'chargeImpact':this.burst(e.x,e.lane,0xffcf84,12,1.1);this.shake=Math.max(this.shake,e.star===5?.06:.025);break;
   case 'zomboniCrush':this.pulse(e.x,e.lane,0xaedfff,1.05,.33);this.burst(e.x,e.lane,0xbdeeff,13,.9);break;
   case 'chargeLand':this.pulse(e.x,e.lane,0xf2be85,1,.32);this.burst(e.x,e.lane,0xeeb76b,8,.65);break;
   case 'poleImpact':{
    const color=e.sword?0xaedfff:0xd4b477;
    this.pulse(e.x,e.lane,color,e.sword?.58:.72,.27);
    this.burst(e.x,e.lane,color,e.sword?4:8,.55);
    break;
   }
   case 'poleCatch':this.pulse(e.x,e.lane,0x9acfff,.77,.28);break;
   case 'poleLaunch':if(e.star===5)this.flash(e.x,e.lane,0xc2ecff,1.5);break;
   case 'redFlash':this.pulse(e.fromX,e.fromLane,0xc25165,.94,.23);this.flash(e.x,e.lane,0xff796b,1.4);break;
   case 'redPunch':this.flash(e.x,e.lane,0xffb76f,2);this.burst(e.x,e.lane,0xff9662,20,1.4);this.shake=Math.max(this.shake,.05);break;
   case 'redSunHit':
    if(e.execute){this.flash(e.x,e.lane,0xffefb0,2.2);this.burst(e.x,e.lane,0xffd076,16,.9);}
    else if(e.pulse%4===0)this.pulse(e.x,e.lane,0xffdc91,.75,.23);
    break;
   case 'redLand':this.pulse(e.x,e.lane,0xffdc91,1.4,.36);break;
   case 'impDash':this.pulse(e.x,e.lane,e.star===5?0xff7654:0xffd487,1.25,.28);this.burst(e.x,e.lane,e.star===5?0xff5b46:0xffdfa2,14,1.2);break;
   case 'impDashHit':this.flash(e.x,e.lane,0xffc26c,1.7);this.burst(e.x,e.lane,0xff8e65,14,.9);break;
   case 'impStand':this.flash(e.x,e.lane,0xffce5e,2.5);this.pulse(e.x,e.lane,0xffca73,1.75,.54);break;
   case 'impLeap':this.burst(e.x,e.lane,0xffcb7f,13,.8);break;
   case 'impMount':this.flash(e.x,e.lane,0xd96645,1.5);break;
   case 'impRideBite':if(e.first)this.burst(e.x,e.lane,0xff7155,16,1.2);break;
   case 'impTear':this.flash(e.x,e.lane,0xff704c,3.2);this.pulse(e.x,e.lane,0xeb493f,2.4,.51);this.burst(e.x,e.lane,0xff895e,40,1.75);this.shake=Math.max(this.shake,.085);break;
   case 'zomboniRev':this.pulse(e.x,e.lane,0xbad6e3,1.35,.64);this.burst(e.x,e.lane,0xc1deef,16,.66);break;
   case 'zomboniRush':this.flash(e.x,e.lane,0xcbf4ff,1.65);this.shake=Math.max(this.shake,.04);break;
   case 'zomboniCrash':this.flash(e.x,e.lane,0xffefcf,2.15);this.burst(e.x,e.lane,0xb7e6f5,25,1.5);this.shake=Math.max(this.shake,.085);break;
   case 'zomboniBrake':this.burst(e.x,e.lane,0xbbf3ff,38,1.55);this.pulse(e.x,e.lane,0x8fe7fe,2,.49);this.shake=Math.max(this.shake,.062);break;
   case 'zomboniScoop':this.flash(e.x,e.lane,0xd7fbff,2.15);this.burst(e.x,e.lane,0xdaf9ff,32,1.1);break;
   case 'zomboniSnowLand':if(e.hit){this.pulse(e.x,e.lane,0xa4eaff,.65,.28);this.burst(e.x,e.lane,0xcefbff,8,.56);}break;
   case 'pixelPunch':this.burst(e.x,e.lane,0xa3f6f4,7,.54);break;
   case 'pixelDash':case 'pixelJump':this.pulse(e.x,e.lane,0x7af8d9,.82,.32);break;
   case 'pixelShatter':this.burst(e.x,e.lane,0x87f7ec,18,1);break;
   case 'foilCharge':this.pulse(e.x,e.lane,0x7bdedd,1.45,.9);break;
   case 'foilLaunch':this.flash(e.x,e.lane,0xa4f9ff,2.6);break;
   case 'gatlingLoad':this.pulse(e.x,e.lane,0x95eedc,1.4,.48);break;
   case 'gatlingSpin':this.pulse(e.x,e.lane,0xd3f99b,1.7,.40);break;
   case 'gatlingStop':this.pulse(e.x,e.lane,0x8ff6ef,4.9,.48);this.flash(e.x,e.lane,0x97fff2,6.1);this.shake=Math.max(this.shake,.035);break;
   case 'gatlingRelease':this.flash(e.x,e.lane,0xb9fff9,4.2);break;
   case 'gatlingCollapse':this.flash(e.x,e.lane,0xe7fffb,7.1);this.burst(e.x,e.lane,0x73eaff,68,2.58);this.shake=Math.max(this.shake,.105);break;
   case 'dancerFinale':this.flash(e.x,e.lane,0xffe0a3,4.6);this.shake=Math.max(this.shake,e.index===0?.072:.027);break;
   case 'dolphinSlam':this.flash(e.x,e.lane,0xbdf2ff,6.35);this.shake=Math.max(this.shake,.081);break;
   case 'snorkelPressureBlast':this.shake=Math.max(this.shake,.045);break;
   case 'snorkelBlast':this.shake=Math.max(this.shake,.095);break;
   case 'jackCountdown':if(!this.reduced&&this.quality==='full')this.shake=Math.max(this.shake,.023);break;
   case 'kingBlast':this.shake=Math.max(this.shake,.10);break;
   case 'plant':this.pulse(e.x,e.lane,PLANTS[e.kind]?.color||0xd5f784,1,.5);this.burst(e.x,e.lane,0xc9f591,14,.5);break;
   case 'spawn':this.pulse(e.x,e.lane,0xcfa0ff,1,.4);break;
   case 'shellOpen':this.pulse(e.x+.6,e.lane,0xffd096,2.5,.6);this.number(e.x,e.lane,'开壳','#ffdda7');break;
   case 'shellShare':if(e.amount>0)this.burst(e.x,e.lane,0xffd78e,8,.3);break;
   case 'death':if(e.meleeVerdict)break;else if(!e.frostShattered&&!e.swallowed&&!e.vanished)this.burst(e.x,e.lane,0xd0b990,15,.6);break;
   case 'plantDeath':if(e.meleeVerdict)break;else if(!e.frostShattered&&!e.swallowed&&!e.vanished&&!Object.hasOwn(COMPLETED_PLANT_HEIGHTS,e.kind))this.burst(e.x,e.lane,0xb4dc83,20,.6);break;
   case 'mireOpen':this.burst(e.x,e.lane,0x465b4e,14,.65);break;
   case 'mireEmerge':this.burst(e.x,e.lane,0x68796c,23,1.15);break;
   case 'newsClear':this.clear();break;
   case 'level':this.pulse(e.x,e.lane,0xe3b2ff,1,.45);this.number(e.x,e.lane,'Lv.'+e.level,'#e2bfff');break;
   case 'escape':if(b.training)break;this.flash(-6.5,e.lane,0xff9770,2.5);this.shake=.1;break;
  }
 }
 update(dt,b,events=[]){
  if(this.sound){
   this.plantCardAudio?.update(events,b,this.reduced?'still':this.quality,dt===0,this.world.mirrored);
   this.combatAudio?.update(events,b,this.world.mirrored,dt===0);
  }
   this.shake=Math.max(0,this.shake-dt*.45);
   this.burstBatch.begin(this.particles.length);
   let kept=0;
   for(const p of this.particles){
    p.age+=dt;
    if(p.age>=p.life){p.mesh?.removeFromParent();continue;}
    p.v.y-=dt*(p.gravity??5);
   const pose=p.mesh??this.particlePose;
   if(!p.mesh){pose.position.copy(p.position);pose.rotation.set(p.age*3,0,p.age*2);}
   else{pose.rotation.x+=dt*3;pose.rotation.z+=dt*2;}
   pose.position.addScaledVector(p.v,dt);
   pose.scale.setScalar(p.size*(1-p.age/p.life));
    if(!p.mesh){p.position.copy(pose.position);pose.updateMatrix();this.burstBatch.add(pose.matrix,p.color);}
    this.particles[kept++]=p;
   }
   this.particles.length=kept;
   this.burstBatch.commit();
  for(const e of this.active){e.age+=dt;const t=e.age/e.life;
   if(e.kind==='meteor'){e.cracks.material.opacity=(1-t)*.9;e.plume.scale.set(1+t*2,Math.max(.01,1-t*1.4),1+t*2);e.plume.material.opacity=(1-t)*.22;}
   if(e.kind==='pulse'){e.wave.scale.setScalar(this.reduced?e.size:.4+t*e.size);e.wave.material.opacity=(1-t)*.8*(this.world.effectScale??1);e.glow.scale.setScalar(this.reduced?e.size:.3+e.size*t);e.glow.material.opacity=(1-t)*.45*this.world.flashScale;}
    if(e.kind==='number'){e.group.position.y+=this.reduced?0:dt*.65;e.group.material.opacity=Math.min(1,(1-t)*2);}
   if(e.kind==='flash'){e.group.material.opacity=(1-t)*.8*this.world.flashScale;e.group.scale.setScalar(e.size*(this.reduced?1:1+t*.5));}
   if(e.kind==='woodlandCross'){
    const actor=this.world.actors.entries.get(e.unitId);
    if(actor){e.group.position.copy(actor.root.position);e.group.position.y+=e.height*.53;}
    e.group.quaternion.copy(this.world.camera.quaternion);
    const stamp=this.reduced?1:.82+Math.min(1,t*7)*.21;
    e.group.scale.set(stamp,stamp,1);
    e.material.opacity=Math.min(1,(1-t)*2.7);
   }
   if(e.kind==='crystals'){e.group.scale.y=Math.min(1,e.age/.12);e.group.children[0].material.opacity=(1-t)*.8;}
    if(e.age>=e.life)this.remove(e);
   }
   let live=0;for(const e of this.active)if(e.age<e.life)this.active[live++]=e;this.active.length=live;
  }
  remove(e){
   this.scene.remove(e.group);
   if(e.pool){if(e.map){e.group.material.map=null;this.labels.release(e.map);}e.pool.release(e.item);return;}
   const gs=new Set(),ms=new Set();e.group.traverse(o=>{if(o.geometry&&!this.shared.has(o.geometry)&&!isSharedGeometry(o))gs.add(o.geometry);if(o.material)ms.add(o.material);});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());if(e.map)e.map.dispose();
  }
 setSound(enabled){this.sound=enabled;if(enabled){
  this.audio??=new (window.AudioContext||window.webkitAudioContext)();
  this.studioBus??=createStudioBus(this.audio);
  if(!this.audioBus){this.audioBus=this.audio.createGain();this.audioBus.connect(this.studioBus.input);}
  this.projectileAudio??=new ProjectileAudio(this.audio,this.audioBus);
  this.plantAudio??=new PlantAudio(this.audio,this.audioBus);
  this.combatAudio??=new CombatAudio(this.audio,this.audioBus);
  this.rosterAudio??=new ZombieRosterAudio(this.audio,this.audioBus,(event,anchor)=>this.world.finalRoster.soundPosition(event,anchor));
  if(!this.plantCardAudio){
   this.plantCardBus=this.audio.createGain();
   this.plantCardBus.gain.value=this.otherCinematicQuiet?.32:.78;
   this.plantCardBus.connect(this.studioBus.input);
   this.plantCardAudio=new PlantCardAudio(this.audio,this.plantCardBus);
  }
  this.audioBus.gain.value=this.quietLevel??1;
  this.audio.resume();
 }else{this.projectileAudio?.clear();this.plantAudio?.clear();this.combatAudio?.clear();this.rosterAudio?.clear();this.plantCardAudio?.clear();}}
 quiet(enabled,level=.035,plantHold=false){
  const gain=enabled?level:plantHold?.32:1;
  if(this.otherCinematicQuiet!==enabled){
   this.otherCinematicQuiet=enabled;
   if(this.plantCardBus)this.plantCardBus.gain.setTargetAtTime(enabled?.32:.78,this.audio.currentTime,.025);
  }
  const quiet=enabled||plantHold;
  if(this.quietened===quiet&&this.quietLevel===gain)return;
  this.quietened=quiet;
  this.quietLevel=gain;
  if(this.audioBus)this.audioBus.gain.setTargetAtTime(gain,this.audio.currentTime,enabled?.009:plantHold?.022:.016);
 }
  dispose(){this.clear();this.burstBatch.dispose();this.brushCross?.dispose();this.shared.forEach(g=>g.dispose());this.colors.forEach(m=>m.dispose());
   this.pulsePool.dispose();this.flashPool.dispose();this.numberPool.dispose();this.labels.dispose();if(this.audio)this.audio.close();}
 clearVisuals(){for(const p of this.particles)p.mesh?.removeFromParent();this.particles=[];this.burstBatch.clear();for(const e of this.active)this.remove(e);this.active=[];this.shake=0;}
 clear(){this.clearVisuals();this.projectileAudio?.clear();this.plantAudio?.clear();this.combatAudio?.clear();this.rosterAudio?.clear();this.plantCardAudio?.clear();}
}
