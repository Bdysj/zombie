import * as T from './three.js';
import {createBrushCrossTexture} from './brush-cross.js';
import {PLANTS,laneZ,seededRandom} from './config.js';
import {COMPLETED_PLANT_HEIGHTS,FLAME_PEA_COLOR} from './classic-plants.js';
import {CACTUS} from './cactus-skill.js';
import {MELON_PLANTS} from './melon-skill.js';
import {ProjectileAudio} from './projectile-audio.js';
import {PlantAudio} from './plant-audio.js';
import {PlantCardAudio} from './plant-card-audio.js';
import {ZombieRosterAudio} from './zombie-roster-audio.js';
import {CATAPULT,GIANT,MECH,ROSTER_VERDICT} from './final-roster-cards.js';
import {makeGlow,ring,labelTexture} from './visuals.js';
import {AdditiveParticles} from './additive-particles.js';
export class Effects{
 constructor(world){
  this.world=world;this.scene=world.scene;this.particles=[];this.active=[];this.shake=0;this.rng=seededRandom(183);
  this.dot=new T.IcosahedronGeometry(1,0);this.shared=new Set([this.dot]);this.colors=new Map();
  this.burstBatch=new AdditiveParticles(this.scene,this.dot);this.particlePose=new T.Object3D();
  this.quality='full';this.reduced=false;this.sound=false;this.lastTone=0;
 }
 setQuality(q,reduced){this.quality=q;this.reduced=reduced;if(reduced){this.clearVisuals();this.projectileAudio?.clear();this.plantAudio?.clear();}}
 material(color){if(!this.colors.has(color))this.colors.set(color,new T.MeshBasicMaterial({color,transparent:true,depthWrite:false,toneMapped:false}));return this.colors.get(color);}
 burst(x,lane,color,count=18,power=1){
  if(this.reduced)return;
  count=Math.round(count*(this.quality==='light'?.3:1));
  const cap=this.quality==='light'?75:300,tint=new T.Color(color),z=laneZ(lane);
  for(let i=0;i<count&&this.particles.length<cap;i++){
   const angle=this.rng()*Math.PI*2,speed=(.5+this.rng()*2)*power,size=.025+this.rng()*.045;
   this.particles.push({position:new T.Vector3(x,.65,z),color:tint,
    v:new T.Vector3(Math.cos(angle)*speed,1+this.rng()*3,Math.sin(angle)*speed*.6),age:0,life:.4+this.rng()*.55,size});
  }
 }
 pulse(x,lane,color,size=1.4,duration=.5){const group=new T.Group();group.position.set(x,.13,laneZ(lane));const wave=ring(color,.32,.025);group.add(wave);const glow=makeGlow(this.world.glow,color,1,.65);glow.position.y=.2;group.add(glow);this.scene.add(group);this.active.push({kind:'pulse',group,wave,glow,size,life:this.reduced?.2:duration,age:0});}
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
 number(x,lane,text,color='#eff8ca'){if(this.active.filter(e=>e.kind==='number').length>(this.quality==='full'?30:10))return;const map=labelTexture(text,color,34),sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));sprite.scale.set(.9,.225,1);sprite.position.set(x,1.65,laneZ(lane)+.1);this.scene.add(sprite);this.active.push({kind:'number',group:sprite,age:0,life:.7,map});}
 flash(x,lane,color,size=2,position){const glow=makeGlow(this.world.glow,color,size,1);if(position)glow.position.copy(position);else glow.position.set(x,.75,laneZ(lane));this.scene.add(glow);this.active.push({kind:'flash',group:glow,age:0,life:this.reduced?.12:.27,size});}
 crystals(x,lane,five){if(this.reduced)return;const group=new T.Group();group.position.set(x,.1,laneZ(lane));const material=new T.MeshStandardMaterial({color:0xa4ecff,emissive:0x278bc3,emissiveIntensity:.7,transparent:true,opacity:.8,roughness:.2});const count=five?9:4;for(let i=0;i<count;i++){const angle=i/count*Math.PI*2,crystal=new T.Mesh(new T.ConeGeometry(.14,five?.9:.4,4),material);crystal.position.set(Math.cos(angle)*(five?.9:.4),.3,Math.sin(angle)*(five?.65:.3));crystal.rotation.z=Math.cos(angle)*.4;group.add(crystal);}this.scene.add(group);this.active.push({kind:'crystals',group,age:0,life:five?.85:.45});}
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
  const mark=new T.Mesh(new T.PlaneGeometry(height,height*.91),material);
  mark.renderOrder=19;
  group.add(mark);
  group.position.set(e.x,.08+height*.53,laneZ(e.lane));
  group.quaternion.copy(this.world.camera.quaternion);
  this.scene.add(group);
  this.active.push({kind:'woodlandCross',group,material,height,unitId:e.id,age:0,life});
 }
 event(e,b){
  if(e.cactusAsh)this.cactusAsh(e);
  if(this.sound){
   if(!this.plantCardAudio?.ownsLegacy(e))this.projectileAudio?.event(e,this.world.mirrored);
   this.plantAudio?.event(e,b,this.world.mirrored);
  }
  switch(e.type){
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
   case 'mouthRelease':this.flash(e.startX,e.lane,PLANTS[e.kind].color,.22,this.world.actors.shotSocket(e.source,e.kind,e.direction,e.shotLane-e.lane));break;
   case 'almanacGold':
   case 'economyGold':this.number(e.x,e.lane,'+'+e.amount+' 金币','#f6d878');this.burst(e.x,e.lane,0xf6d878,10,.45);break;
   case 'attack':
    if(e.kind===CACTUS)this.flash(e.x,e.lane,0xd9ab55,e.star===5?.48:.26,this.world.actors.cactusSocket(e.id,true));
    break;
   case 'cactusShatter':this.burst(e.x,e.lane,0xe2d798,23,.8);this.tone('break');break;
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
    if(['classic-jack-in-the-box','classic-cherry-bomb','classic-jalapeno','classic-dr-zomboss'].includes(e.kind))this.tone('boom');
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
   case 'shieldBreak':if(e.unitType!=='classic-conehead'){this.burst(e.x,e.lane,0xacf0ff,55,1.5);this.pulse(e.x,e.lane,0xb3eaff,2,.55);this.flash(e.x,e.lane,0xc4f4ff,2.2);this.shake=Math.max(this.shake,.045);}this.tone('break');break;
   case 'meleeSkill':
    if(e.kind==='classic-conehead'){
     if(e.cue==='start'&&e.star===5){this.roadAlarm();this.engineRev();}
     else if(e.cue==='coneSiren'){this.roadAlarm();if(e.star===4)this.engineRev();}
     else if(['coneHeadbutt','coneBounce','coneGrind'].includes(e.cue))this.tone('break');
     else if(['coneBomb','coneCross','coneImpact','coneShock'].includes(e.cue))this.tone('boom');
    }
    if(e.kind==='classic-ducky-tube'){
     if(e.cue==='duckFlood'||e.cue==='duckCatch')this.duckNoise(false);
     if(e.cue==='duckStretch')this.duckNoise(true);
     if(e.cue==='duckVerdict'||e.cue==='duckFinalSplash'||e.cue==='duckLand')this.tone('boom');
     else if(['duckBump','duckSplash','duckPressure','duckWheel','duckSluice'].includes(e.cue))this.tone('ice');
    }
    if(e.kind==='classic-cone-ducky'||e.kind==='classic-bucket-ducky'){
     const steel=e.kind==='classic-bucket-ducky';
     if(e.cue==='start'&&e.star===5){if(steel)this.engineRev();else this.roadAlarm();}
     if(['marineRise','marineOverload','marinePressure'].includes(e.cue))if(steel)this.metalTone(.55);else this.roadAlarm();
     if(e.cue==='marineHold')this.marineRumble(steel);
     if(e.cue==='marineRelease')this.metalTone(steel?.8:.45);
     if(['marineBreach','marineWaterHit','platformBurst','wreckCrush','barrierBurst','armorCrash'].includes(e.cue)){
      this.tone('boom');if(steel)this.metalTone(.77);
      this.shake=Math.max(this.shake,this.reduced?.024:.085);
     }
     if(e.cue==='marineHeadbutt'||e.cue==='winchAnchor')this.metalTone(steel?.74:.35);
     if(e.cue==='marineReturn')this.duckNoise(false);
    }
    if(e.kind==='classic-buckethead'){
     if(['bucketHeadbutt','bucketFist','bucketAssemble','bucketJoin'].includes(e.cue))this.metalTone(e.cue==='bucketJoin'?.35:.72);
     if(e.cue==='bucketRain')this.tone('break');
     if(e.cue==='bucketForge')this.engineRev();
     if(e.cue==='bucketHammer'||e.cue==='bucketCollision'){this.metalTone(e.cue==='bucketCollision'?1:.85);this.tone('boom');}
    }
    break;
   case 'enchant':this.pulse(e.x,e.lane,0xc29aff,2,.8);this.burst(e.x,e.lane,0xd6b0ff,30,1);break;
   case 'toxicZone':this.pulse(e.x,e.lane,0xb65cf0,2,.6);break;
   case 'toxicFirework':this.flash(e.x,e.lane,0xdba5ff,5);this.shake=Math.max(this.shake,.05);break;
   case 'explosion':this.burst(e.x,e.lane,0xffba6a,e.five?75:30,e.five?1.7:1);this.flash(e.x,e.lane,0xffd7a4,e.five?4:2);this.pulse(e.x,e.lane,0xffc27c,e.five?3.2:1.7,e.five?.8:.5);if(e.five)this.pulse(e.x,e.lane,0xfff4c9,2.4,.55);this.shake=Math.max(this.shake,e.five?.075:.025);this.tone('boom');break;
   case 'frost':this.burst(e.x,e.lane,0xa5eaff,e.five?45:12,1);this.pulse(e.x,e.lane,0x7ae5ff,e.five?2.6:.8,e.five?.8:.3);this.crystals(e.x,e.lane,e.five);if(e.five){this.flash(e.x,e.lane,0xc0f4ff,3);this.shake=Math.max(this.shake,.035);}this.tone('ice');break;
   case 'slam':this.burst(e.x,e.lane,0xf7d18d,e.five?45:12,1);this.pulse(e.x,e.lane,0xffd894,e.five?2.6:.7,e.five?.7:.3);this.shake=Math.max(this.shake,e.five?.065:.01);break;
   case 'woodlandPass':this.burst(e.x,e.lane,0xbd9bff,22,1);break;
   case 'woodlandReturn':this.burst(e.x,e.lane,0xe0c9ff,20,.7);break;
   case 'umberThrowLaunch':this.burst(e.x,e.lane,0xe5c3a1,8,.9);break;
   case 'umberThrowLand':this.pulse(e.x,e.lane,0xe6b896,.8,.28);this.burst(e.x,e.lane,0xcba380,10,.7);break;
   case 'woodlandCross':this.slashCross(e);this.burst(e.x,e.lane,0xfffbef,15,.8);if(e.execute)this.number(e.x,e.lane,'秒杀','#fffbf2');break;
   case 'repeaterExecute':
    this.slashCross(e,{color:0xffe794,life:.40});
    this.flash(e.x,e.lane,0xffdf7e,1.75);this.burst(e.x,e.lane,0xffd16c,19,.8);
    this.number(e.x,e.lane,'斩杀','#ffebaa');this.tone('break');
    break;
   case 'threepeaterMuzzle':{
    const position=this.world.actors.shotSocket(e.id,'classic-threepeater',undefined,e.head);
    this.flash(e.x,e.lane,e.color,.44,position);
    break;
   }
   case 'threepeaterFusion':
    this.flash(e.x,e.lane,0xe5ff91,1.6);this.pulse(e.x,e.lane,0x91fb57,1.25,.36);
    this.burst(e.x,e.lane,0xb3f567,15,.7);this.tone('break');break;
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
    this.burst(e.x,e.lane,0xc4ff7c,48,2.1);this.shake=Math.max(this.shake,.055);this.tone('boom');break;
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
    this.burst(e.x,e.lane,0xc3ff5f,24,1.2);this.tone('break');break;
   case 'splitFinale':
    this.flash(e.x,e.lane,e.star===5?0xffe6ab:0xdefe90,e.star===5?6:3);
    this.pulse(e.x,e.lane,e.star===5?0xb66dff:0x9ef164,e.star===5?4.6:3.4,.63);
    this.burst(e.x,e.lane,e.star===5?0xffd681:0xb0fb71,e.star===5?61:35,2.1);
    if(e.star===5)this.shake=Math.max(this.shake,.065);
    this.tone('boom');break;
   case 'puffBurst':
    this.pulse(e.x,e.lane,0xd58dff,e.radius,.43);
    this.burst(e.x,e.lane,0xbe74f7,e.star===4?24:15,.9);this.flash(e.x,e.lane,0xe4a8ff,1.35);break;
   case 'puffInfect':
    this.burst(e.x,e.lane,0xdbabff,e.star===5?5:10,.42);break;
   case 'puffPillar':
    this.flash(e.x,e.lane,0xefb5ff,1.85);this.burst(e.x,e.lane,0xe8a6ff,13,.90);break;
   case 'puffFinale':
    this.flash(e.x,e.lane,0xf2c8ff,3.7);this.pulse(e.x,e.lane,0xdd92ff,3.5,.65);this.tone('merge');break;
   case 'seaBubblePop':this.tone('shot');break;
   case 'seaPressureEnd':case 'seaJellyBlast':this.tone('break');break;
   case 'seaMawGrab':this.tone('ice');break;
   case 'seaMawBlast':this.shake=Math.max(this.shake,.046);this.tone('boom');break;
   case 'seaRiteBeat':
    if(e.stage===4)this.seaTone(false);
    else if(e.stage===3)this.tone('merge');
    break;
   case 'seaRiteVerdict':
    this.flash(e.x,e.lane,0xc9f6ff,7.8);this.shake=Math.max(this.shake,.115);this.seaTone(true);break;
   case 'starMeteorLand':this.shake=Math.max(this.shake,.012);this.tone('shot');break;
   case 'starArrayBlast':this.shake=Math.max(this.shake,.066);this.seaTone(true);break;
   case 'starRiteBeat':
    if(e.stage===4)this.seaTone(false);
    if(e.stage===5)this.shake=Math.max(this.shake,.043);
    break;
   case 'starVerdict':this.shake=Math.max(this.shake,.116);this.seaTone(true);break;
   case 'chompTongueContact':this.tone('shot');break;
   case 'chompBite':this.metalTone(.38);break;
   case 'chompAcidLand':this.tone('ice');break;
   case 'chompChain':case 'chompChainFinal':
    this.shake=Math.max(this.shake,e.type==='chompChainFinal'?.066:.024);this.metalTone(e.type==='chompChainFinal'?.76:.30);break;
   case 'chompRiteBeat':
    if(e.stage===1)this.engineRev();
    if(e.stage===4){this.seaTone(false);this.metalTone(.17,true);}
    if(e.stage===5)this.metalTone(.14);
    break;
   case 'chompVerdict':this.shake=Math.max(this.shake,.145);this.seaTone(true);this.metalTone(1);break;
   case 'gloomToxicBlast':case 'gloomResonanceBlast':this.tone('break');break;
   case 'gloomBomb':this.shake=Math.max(this.shake,.023);this.tone('boom');break;
   case 'gloomImplosion':this.shake=Math.max(this.shake,.073);this.seaTone(true);break;
   case 'gloomRiteBeat':
    if(e.stage===2)this.engineRev();
    if(e.stage===4)this.seaTone(false);
    break;
   case 'gloomVerdict':this.shake=Math.max(this.shake,.138);this.seaTone(true);this.metalTone(.66);break;
   case 'umberGrab':this.pulse(e.x,e.lane,0xb76754,.8,.26);break;
   case 'umberBackstab':this.burst(e.x,e.lane,0xffce91,e.star===5?24:12,1);this.tone('break');break;
   case 'fortressImpact':case 'fortressPeak':case 'fortressPillar':case 'fortressShieldLand':
    this.shake=Math.max(this.shake,e.type==='fortressPeak'?.093:.023);if(e.kind!=='nut')this.metalTone(e.type==='fortressPeak'?.63:.23);break;
   case 'fortressRiteBeat':
    if(e.kind!=='nut'){
     if(e.stage===1)this.engineRev();
     if(e.stage===4)this.seaTone(false);
    }
    break;
   case 'fortressVerdict':
    this.shake=Math.max(this.shake,e.kind==='nut'?.152:.19);
    if(e.kind!=='nut'){this.seaTone(true);this.metalTone(.94);}
    break;
   case 'supportStart':
    this.tone(e.kind==='classic-plantern'?'ice':'break');break;
   case 'supportContact':
    if(e.index===3){this.shake=Math.max(this.shake,.028);this.tone(e.kind==='classic-plantern'?'ice':'break');}
    break;
   case 'planternVerdict':case 'soilVerdict':
    this.shake=Math.max(this.shake,e.type==='soilVerdict'?.115:.064);
    this.metalTone(e.type==='soilVerdict'?.77:.48);this.tone(e.type==='soilVerdict'?'boom':'ice');break;
   case 'cabbageImpact':
    if(['hammer','core','rain'].includes(e.style)){this.shake=Math.max(this.shake,.07);this.tone('boom');}
    else if(!['basic','prelude'].includes(e.style))this.tone('break');
    break;
   case 'cabbageVerdict':
    this.shake=Math.max(this.shake,.145);this.tone('boom');this.metalTone(.55);break;
   case 'melonImpact':
    if(e.style==='split')this.tone(e.kind==='classic-winter-melon'?'ice':'break');
    else if(e.style==='heavy'){this.shake=Math.max(this.shake,.074);this.tone(e.kind==='classic-winter-melon'?'ice':'boom');}
    else if(e.index%3===0)this.tone(e.kind==='classic-winter-melon'?'ice':'break');
    break;
   case 'melonCannonBeat':
    this.shake=Math.max(this.shake,['cannonEnd','avalanche'].includes(e.style)?.123:.037);
    if(e.style!=='roll')this.tone(e.kind==='classic-winter-melon'?'ice':'boom');
    break;
   case 'melonRiteBeat':
    if(e.beat===1)this.engineRev();
    if(e.beat===4)this.seaTone(false);
    if(e.beat===6&&e.kind==='classic-winter-melon')this.tone('ice');
    break;
   case 'melonVerdict':
    this.shake=Math.max(this.shake,.16);this.seaTone(true);this.tone(e.kind==='classic-winter-melon'?'ice':'boom');break;
   case 'cobLaunch':
    this.shake=Math.max(this.shake,e.star>=4?.085:.04);break;
   case 'cobBlast':
    if(['heavy','drill','final','orbital','secondary'].includes(e.style)){
     this.shake=Math.max(this.shake,e.star>=4?.13:.071);this.tone('boom');
    }else if(e.index%4===0)this.tone(e.style==='split'?'break':'boom');
    break;
   case 'pogoStart':this.springAudio('load',e.star);break;
   case 'pogoStage':
    if(e.star>=4)this.springAudio(e.star===5&&e.index===4?'strain':e.star===5&&e.index===5?'release':e.index===6?'settle':'ricochet',e.star);
    else if(e.index===1)this.springAudio('ricochet',e.star);
    break;
   case 'pogoDisarmed':this.springAudio('ricochet',1);break;
   case 'pogoImpact':
    this.springAudio(e.final&&e.star===4?'slam':'impact',e.star);
    this.shake=Math.max(this.shake,e.final?(e.star===4?.13:.046):.024);
    break;
   case 'pogoVerdict':
    this.springAudio('slam',5);this.shake=Math.max(this.shake,.17);break;
   case 'bungeeStart':this.springAudio('load',e.star);break;
   case 'bungeeStage':if(e.star>=4)this.springAudio(e.index===4?'strain':'ricochet',e.star);break;
   case 'bungeeImpact':this.springAudio(e.final?'slam':'impact',e.star);this.shake=Math.max(this.shake,e.final?.10:.025);break;
   case 'bungeeVerdict':this.springAudio('release',5);this.shake=Math.max(this.shake,.15);break;
   case 'balloonStart':this.balloonAudio('inflate',e.star);break;
   case 'balloonStage':
    if(e.star>=4)this.balloonAudio(e.star===5&&e.index===4?'stretch':e.star===5&&e.index===5?'tear':e.index===6?'return':'wind',e.star);
    break;
   case 'balloonPop':this.balloonAudio('pop',1);break;
   case 'balloonImpact':
    this.balloonAudio(e.star===4?(e.index===2?'boom':'wind'):'pop',e.star);
    this.shake=Math.max(this.shake,e.star===4&&e.index===2?.112:e.star>=3?.048:.017);
    break;
   case 'balloonVerdict':
    this.balloonAudio('boom',5);this.shake=Math.max(this.shake,.15);break;
   case 'garlicStart':this.garlicBreath('grow');break;
   case 'garlicBeat':
    if(e.style==='pressure'){this.shake=Math.max(this.shake,.068);this.garlicBreath('sneeze');}
    else if(e.index%2===0)this.garlicBreath('puff');
    break;
   case 'garlicInhale':this.garlicBreath('inhale');break;
   case 'garlicSpent':this.garlicBreath('puff');break;
   case 'garlicVerdict':this.shake=Math.max(this.shake,.15);this.garlicBreath('sneeze');this.marineRumble(false);break;
   case 'cobVerdict':
    this.shake=Math.max(this.shake,.22);this.seaTone(true);this.metalTone(.96);break;
   case 'skillStart':if(e.kind==='pea')this.pulse(e.x,e.lane,0xcaff69,1.5,.3);if(e.kind==='nut'&&!e.fortress)this.burst(e.x,e.lane,0xffd48c,25,1);break;
   case 'radialPulse':if(e.tick%3===1)this.burst(e.x,e.lane,0xd3ff8d,5,.35);break;
   case 'frostImpact':this.burst(e.x,e.lane,0xb2eeff,e.hit?12:5,.55);if(e.hit)this.tone('ice');break;
   case 'frostWave':this.tone('ice');break;
   case 'meteorImpact':if(!this.reduced)this.meteor(e);this.burst(e.x,e.lane,0xffbc6a,100,2.6);this.flash(e.x,e.lane,0xffedc5,5);this.pulse(e.x,e.lane,0xffcf83,4,1);this.pulse(e.x,e.lane,0xffffff,3,.6);this.shake=Math.max(this.shake,.2);this.tone('boom');break;
   case 'chargeStart':this.burst(e.x,e.lane,0xeeb76b,e.star===5?28:12,1.3);break;
   case 'chargeImpact':this.burst(e.x,e.lane,0xffcf84,12,1.1);this.shake=Math.max(this.shake,e.star===5?.06:.025);this.tone('boom');break;
   case 'zomboniCrush':this.pulse(e.x,e.lane,0xaedfff,1.05,.33);this.burst(e.x,e.lane,0xbdeeff,13,.9);this.tone('break');break;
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
   case 'redPunch':this.flash(e.x,e.lane,0xffb76f,2);this.burst(e.x,e.lane,0xff9662,20,1.4);this.shake=Math.max(this.shake,.05);this.tone('boom');break;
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
   case 'impTear':this.flash(e.x,e.lane,0xff704c,3.2);this.pulse(e.x,e.lane,0xeb493f,2.4,.51);this.burst(e.x,e.lane,0xff895e,40,1.75);this.shake=Math.max(this.shake,.085);this.tone('boom');break;
   case 'zomboniRev':this.pulse(e.x,e.lane,0xbad6e3,1.35,.64);this.burst(e.x,e.lane,0xc1deef,16,.66);this.engineRev();break;
   case 'zomboniRush':this.flash(e.x,e.lane,0xcbf4ff,1.65);this.shake=Math.max(this.shake,.04);break;
   case 'zomboniCrash':this.flash(e.x,e.lane,0xffefcf,2.15);this.burst(e.x,e.lane,0xb7e6f5,25,1.5);this.shake=Math.max(this.shake,.085);this.tone('boom');break;
   case 'zomboniBrake':this.burst(e.x,e.lane,0xbbf3ff,38,1.55);this.pulse(e.x,e.lane,0x8fe7fe,2,.49);this.shake=Math.max(this.shake,.062);break;
   case 'zomboniScoop':this.flash(e.x,e.lane,0xd7fbff,2.15);this.burst(e.x,e.lane,0xdaf9ff,32,1.1);this.tone('ice');break;
   case 'zomboniSnowLand':if(e.hit){this.pulse(e.x,e.lane,0xa4eaff,.65,.28);this.burst(e.x,e.lane,0xcefbff,8,.56);}break;
   case 'pixelPunch':this.burst(e.x,e.lane,0xa3f6f4,7,.54);break;
   case 'pixelDash':case 'pixelJump':this.pulse(e.x,e.lane,0x7af8d9,.82,.32);break;
   case 'pixelShatter':this.burst(e.x,e.lane,0x87f7ec,18,1);this.tone('break');break;
   case 'foilCharge':this.pulse(e.x,e.lane,0x7bdedd,1.45,.9);break;
   case 'foilLaunch':this.flash(e.x,e.lane,0xa4f9ff,2.6);this.tone('ice');break;
   case 'gatlingLoad':this.pulse(e.x,e.lane,0x95eedc,1.4,.48);break;
   case 'gatlingSpin':this.pulse(e.x,e.lane,0xd3f99b,1.7,.40);break;
   case 'gatlingStop':this.pulse(e.x,e.lane,0x8ff6ef,4.9,.48);this.flash(e.x,e.lane,0x97fff2,6.1);this.shake=Math.max(this.shake,.035);this.tone('ice');break;
   case 'gatlingRelease':this.flash(e.x,e.lane,0xb9fff9,4.2);break;
   case 'gatlingConverge':this.tone('merge');break;
   case 'gatlingCollapse':this.flash(e.x,e.lane,0xe7fffb,7.1);this.burst(e.x,e.lane,0x73eaff,68,2.58);this.shake=Math.max(this.shake,.105);this.tone('boom');break;
   case 'dancerStart':if(e.star>=4)this.tone('merge');break;
   case 'dancerBeat':if(e.hit){this.tone(e.star>=4||e.star===2&&e.index===1?'boom':'break');}break;
   case 'dancerFinale':this.flash(e.x,e.lane,0xffe0a3,4.6);this.shake=Math.max(this.shake,e.index===0?.072:.027);this.tone('boom');break;
   case 'dolphinLand':case 'dolphinSurface':case 'dolphinPhantomHit':this.tone('ice');break;
   case 'dolphinWave':if(e.index===0)this.tone('boom');break;
   case 'dolphinSlam':this.flash(e.x,e.lane,0xbdf2ff,6.35);this.shake=Math.max(this.shake,.081);this.tone('boom');break;
   case 'snorkelWrap':case 'snorkelSurface':this.tone('ice');break;
   case 'snorkelPressureBlast':this.tone('boom');this.shake=Math.max(this.shake,.045);break;
   case 'snorkelBlast':this.tone('boom');this.shake=Math.max(this.shake,.095);break;
   case 'jackCountdown':if(!this.reduced&&this.quality==='full')this.shake=Math.max(this.shake,.023);this.tone('circusBeat');break;
   case 'jackLand':case 'jackSelfBlast':case 'jackMiniBlast':case 'jackBomb':case 'jackFinale':this.tone('boom');break;
   case 'jackPunch':case 'jackReflect':case 'jackWave':this.tone('break');break;
   case 'flagOrder':case 'flagMarch':case 'flagHorn':this.tone('warHorn');break;
   case 'flagCharge':case 'flagArmy':case 'flagCataclysm':case 'flagJudgment':this.tone('boom');break;
   case 'kingSummoned':case 'kingCommand':case 'kingRevive':this.tone('merge');break;
   case 'kingDisco':case 'kingLaser':this.tone('shot');break;
   case 'kingSpectrum':this.tone('break');break;
   case 'kingBlast':this.shake=Math.max(this.shake,.10);this.tone('boom');break;
   case 'plant':this.pulse(e.x,e.lane,PLANTS[e.kind]?.color||0xd5f784,1,.5);this.burst(e.x,e.lane,0xc9f591,14,.5);break;
   case 'spawn':this.pulse(e.x,e.lane,0xcfa0ff,1,.4);break;
   case 'shellOpen':this.pulse(e.x+.6,e.lane,0xffd096,2.5,.6);this.number(e.x,e.lane,'开壳','#ffdda7');break;
   case 'shellShare':if(e.amount>0)this.burst(e.x,e.lane,0xffd78e,8,.3);break;
   case 'death':if(e.meleeVerdict)break;else if(e.frostShattered)this.tone('ice');else if(!e.swallowed&&!e.vanished)this.burst(e.x,e.lane,0xd0b990,15,.6);break;
   case 'plantDeath':if(e.meleeVerdict)break;else if(e.frostShattered)this.tone('ice');else if(!e.swallowed&&!e.vanished&&!Object.hasOwn(COMPLETED_PLANT_HEIGHTS,e.kind))this.burst(e.x,e.lane,0xb4dc83,20,.6);break;
   case 'mireOpen':this.burst(e.x,e.lane,0x465b4e,14,.65);break;
   case 'mireEmerge':this.burst(e.x,e.lane,0x68796c,23,1.15);break;
   case 'newsClear':this.clear();break;
   case 'level':this.pulse(e.x,e.lane,0xe3b2ff,1,.45);this.number(e.x,e.lane,'Lv.'+e.level,'#e2bfff');break;
   case 'escape':if(b.training)break;this.flash(-6.5,e.lane,0xff9770,2.5);this.shake=.1;break;
  }
 }
 update(dt,b,events=[]){
  if(this.sound)this.plantCardAudio?.update(events,b,this.reduced?'still':this.quality,dt===0,this.world.mirrored);
  this.shake=Math.max(0,this.shake-dt*.45);
  this.burstBatch.begin(this.particles.length);
  this.particles=this.particles.filter(p=>{
   p.age+=dt;
   if(p.age>=p.life){p.mesh?.removeFromParent();return false;}
   p.v.y-=dt*(p.gravity??5);
   const pose=p.mesh??this.particlePose;
   if(!p.mesh){pose.position.copy(p.position);pose.rotation.set(p.age*3,0,p.age*2);}
   else{pose.rotation.x+=dt*3;pose.rotation.z+=dt*2;}
   pose.position.addScaledVector(p.v,dt);
   pose.scale.setScalar(p.size*(1-p.age/p.life));
   if(!p.mesh){p.position.copy(pose.position);pose.updateMatrix();this.burstBatch.add(pose.matrix,p.color);}
   return true;
  });
  this.burstBatch.commit();
  for(const e of this.active){e.age+=dt;const t=e.age/e.life;
   if(e.kind==='meteor'){e.cracks.material.opacity=(1-t)*.9;e.plume.scale.set(1+t*2,Math.max(.01,1-t*1.4),1+t*2);e.plume.material.opacity=(1-t)*.22;}
   if(e.kind==='pulse'){e.wave.scale.setScalar(this.reduced?e.size:.4+t*e.size);e.wave.material.opacity=(1-t)*.8;e.glow.scale.setScalar(this.reduced?e.size:.3+e.size*t);e.glow.material.opacity=(1-t)*.45*this.world.flashScale;}
   if(e.kind==='number'){e.group.material.side=T.DoubleSide;e.group.position.y+=this.reduced?0:dt*.65;e.group.material.opacity=Math.min(1,(1-t)*2);}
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
  }this.active=this.active.filter(e=>e.age<e.life);
 }
 remove(e){this.scene.remove(e.group);const gs=new Set(),ms=new Set();e.group.traverse(o=>{if(o.geometry&&!this.shared.has(o.geometry))gs.add(o.geometry);if(o.material)ms.add(o.material);});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());if(e.map)e.map.dispose();}
 setSound(enabled){this.sound=enabled;if(enabled){
  this.audio??=new (window.AudioContext||window.webkitAudioContext)();
  if(!this.audioBus){this.audioBus=this.audio.createGain();this.audioBus.connect(this.audio.destination);}
  this.projectileAudio??=new ProjectileAudio(this.audio,this.audioBus);
  this.plantAudio??=new PlantAudio(this.audio,this.audioBus);
  this.rosterAudio??=new ZombieRosterAudio(this.audio,this.audioBus,(event,anchor)=>this.world.finalRoster.soundPosition(event,anchor));
  if(!this.plantCardAudio){
   this.plantCardBus=this.audio.createGain();
   this.plantCardBus.gain.value=this.otherCinematicQuiet?.32:.72;
   this.plantCardBus.connect(this.audio.destination);
   this.plantCardAudio=new PlantCardAudio(this.audio,this.plantCardBus);
  }
  this.audioBus.gain.value=this.quietLevel??1;
  this.audio.resume();
 }else{this.projectileAudio?.clear();this.plantAudio?.clear();this.rosterAudio?.clear();this.plantCardAudio?.clear();}}
 quiet(enabled,level=.035,plantHold=false){
  const gain=enabled?level:plantHold?.32:1;
  if(this.otherCinematicQuiet!==enabled){
   this.otherCinematicQuiet=enabled;
   if(this.plantCardBus)this.plantCardBus.gain.setTargetAtTime(enabled?.32:.72,this.audio.currentTime,.025);
  }
  const quiet=enabled||plantHold;
  if(this.quietened===quiet&&this.quietLevel===gain)return;
  this.quietened=quiet;
  this.quietLevel=gain;
  if(this.audioBus)this.audioBus.gain.setTargetAtTime(gain,this.audio.currentTime,enabled?.009:plantHold?.022:.016);
 }
 garlicBreath(style){
  if(!this.sound||!this.audio)return;
  const audio=this.audio,t=audio.currentTime,inhale=style==='inhale',sneeze=style==='sneeze';
  const puff=style==='puff',life=sneeze?.53:inhale?.29:style==='grow'?.26:.19;
  const count=Math.ceil(audio.sampleRate*life),buffer=audio.createBuffer(1,count,audio.sampleRate);
  const data=buffer.getChannelData(0),rng=seededRandom(8754);
  for(let i=0;i<count;i++){
   const q=i/count,accent=sneeze?(.66+.34*Math.sin(q*23)**2):1;
   data[i]=(rng()*2-1)*accent;
  }
  const sound=audio.createBufferSource(),filter=audio.createBiquadFilter(),volume=audio.createGain();
  filter.type='bandpass';
  filter.Q.value=sneeze?.92:.75;
  filter.frequency.setValueAtTime(inhale?440:sneeze?830:puff?540:630,t);
  filter.frequency.exponentialRampToValueAtTime(inhale?980:sneeze?280:puff?220:980,t+life*.8);
  volume.gain.setValueAtTime(.001,t);
  volume.gain.linearRampToValueAtTime(sneeze?.37:inhale?.19:puff?.15:.10,t+life*(inhale?.76:sneeze?.10:.21));
  volume.gain.exponentialRampToValueAtTime(.001,t+life);
  sound.buffer=buffer;
  sound.connect(filter).connect(volume).connect(inhale||sneeze?audio.destination:this.audioBus);
  sound.start(t);
  if(sneeze){
   const osc=audio.createOscillator(),voice=audio.createGain();
   osc.type='triangle';osc.frequency.setValueAtTime(151,t);
   osc.frequency.linearRampToValueAtTime(210,t+.067);
   osc.frequency.exponentialRampToValueAtTime(75,t+.31);
   voice.gain.setValueAtTime(.001,t);voice.gain.linearRampToValueAtTime(.092,t+.065);
   voice.gain.exponentialRampToValueAtTime(.001,t+.37);
   osc.connect(voice).connect(audio.destination);osc.start(t);osc.stop(t+.38);
  }
 }
 marineRumble(steel){
  if(!this.sound||!this.audio)return;
  const audio=this.audio,start=audio.currentTime,osc=audio.createOscillator(),gain=audio.createGain();
  osc.type='triangle';osc.frequency.setValueAtTime(steel?53:39,start);
  osc.frequency.exponentialRampToValueAtTime(steel?32:71,start+.29);
  gain.gain.setValueAtTime(.002,start);gain.gain.linearRampToValueAtTime(.044,start+.071);
  gain.gain.exponentialRampToValueAtTime(.001,start+.30);
  osc.connect(gain).connect(audio.destination);osc.start(start);osc.stop(start+.30);
 }
 duckNoise(stretch){
  if(!this.sound||!this.audio)return;
  const audio=this.audio,t=audio.currentTime,osc=audio.createOscillator(),volume=audio.createGain(),filter=audio.createBiquadFilter();
  const life=stretch?.30:.29;
  filter.type='bandpass';filter.frequency.value=stretch?1490:775;filter.Q.value=1.35;
  osc.type='sawtooth';osc.frequency.setValueAtTime(stretch?78:246,t);
  osc.frequency.exponentialRampToValueAtTime(stretch?435:125,t+life*.57);
  osc.frequency.exponentialRampToValueAtTime(stretch?851:104,t+life);
  volume.gain.setValueAtTime(.002,t);volume.gain.linearRampToValueAtTime(stretch?.11:.16,t+.035);
  volume.gain.exponentialRampToValueAtTime(.001,t+life);
  osc.connect(filter).connect(volume).connect(stretch?audio.destination:this.audioBus);
  osc.start(t);osc.stop(t+life);
 }
 pumpkinAudio(beat){
  if(!this.sound||!this.audio)return;
  const specs={start:[152,.32,.034],beat:[121,.41,.038],hit:[274,.14,.025],block:[438,.20,.020],
   hold:[64,.68,.033],fire:[133,.54,.050],verdict:[55,1.03,.074]};
  const [pitch,span,level]=specs[beat],audio=this.audio,t=audio.currentTime;
  const choir=beat==='hold'||beat==='verdict';
  const output=beat==='hold'?audio.destination:this.audioBus;
  for(const [i,ratio] of (choir?[1,1.49,2.01,2.75]:[1,2.02]).entries()){
   const osc=audio.createOscillator(),gain=audio.createGain(),delay=i*(choir?.035:.012),at=t+delay;
   osc.type=i===0?'triangle':i===1&&choir?'sine':'sawtooth';
   osc.frequency.setValueAtTime(pitch*ratio,at);
   osc.frequency.exponentialRampToValueAtTime(pitch*ratio*(choir?.96:.64),at+span*.79);
   gain.gain.setValueAtTime(.0001,at);
   gain.gain.exponentialRampToValueAtTime(level/(i*.88+1.4),at+.012+i*.006);
   gain.gain.exponentialRampToValueAtTime(.0001,at+span);
   osc.connect(gain).connect(output);osc.start(at);osc.stop(at+span+.01);
  }
  if(beat==='fire'||beat==='verdict')this.duckNoise(false);
 }
 kernelAudio(beat){
  if(!this.sound||!this.audio)return;
  const map={start:[117,.25,.026],beat:[137,.18,.035],hit:[420,.12,.023],verdict:[58,.93,.067]};
  const [frequency,length,volume]=map[beat]??map.hit,a=this.audio,t=a.currentTime;
  const osc=a.createOscillator(),gain=a.createGain();
  osc.type=beat==='verdict'?'triangle':'sine';osc.frequency.setValueAtTime(frequency,t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(32,frequency*.42),t+length*.83);
  gain.gain.setValueAtTime(.001,t);gain.gain.linearRampToValueAtTime(volume,t+.014);
  gain.gain.exponentialRampToValueAtTime(.0001,t+length);
  osc.connect(gain).connect(beat==='verdict'?a.destination:this.audioBus);osc.start(t);osc.stop(t+length+.01);
  if(beat==='verdict')this.duckNoise(false);
 }
 spikeAudio(rock,beat){
  if(!this.sound||!this.audio)return;
  const audio=this.audio,t=audio.currentTime,hold=beat==='hold';
  const heavy=beat==='verdict'||beat==='clash',hit=beat==='hit';
  const duration=hold?.31:heavy?(rock?.85:.51):hit?.14:.27;
  const base=rock?(hold?65:hit?109:67):(hold?109:hit?520:187);
  const pitch=rock?base*.49:base*(hold?2.05:hit?.34:2.9);
  const volume=hold?.018:heavy?.083:hit?.027:.038;
  const osc=audio.createOscillator(),gain=audio.createGain(),filter=audio.createBiquadFilter();
  osc.type=rock?'triangle':'sawtooth';
  osc.frequency.setValueAtTime(base,t);
  osc.frequency.exponentialRampToValueAtTime(pitch,t+duration*.87);
  filter.type=rock?'lowpass':'bandpass';
  filter.frequency.setValueAtTime(rock?320:hold?485:1500,t);
  filter.frequency.exponentialRampToValueAtTime(rock?84:hold?1800:410,t+duration*.91);
  filter.Q.value=rock?1.7:3;
  gain.gain.setValueAtTime(.001,t);gain.gain.linearRampToValueAtTime(volume,t+.027);
  gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
  osc.connect(filter).connect(gain).connect(hold?audio.destination:this.audioBus);
  osc.start(t);osc.stop(t+duration+.01);
  if(heavy){
   this.marineRumble(rock);
   this.duckNoise(false);
  }
 }
 springAudio(kind,star){
  if(!this.sound||!this.audio)return;
  const audio=this.audio,start=audio.currentTime;
  const [from,to,duration,power]={
   load:[157,82,.26,.032],ricochet:[244,570,.20,.044],impact:[164,43,.26,.058],
   strain:[393,2130,.91,.047],release:[268,74,.63,.116],slam:[100,27,.83,.184],settle:[372,102,.40,.042]
  }[kind];
  const output=['strain','release','slam'].includes(kind)?audio.destination:this.audioBus;
  for(const [i,ratio] of [1,1.75,2.83].entries()){
   const osc=audio.createOscillator(),gain=audio.createGain(),life=duration*(1-.18*i);
   osc.type=i===0?(kind==='strain'?'sawtooth':'triangle'):'sine';
   osc.frequency.setValueAtTime(from*ratio,start);
   osc.frequency.exponentialRampToValueAtTime(to*ratio,start+life*.90);
   osc.detune.setValueAtTime(i*-12,start);
   gain.gain.setValueAtTime(.0001,start);
   gain.gain.linearRampToValueAtTime(power*(.65+.07*star)/(1+i*.95),start+(kind==='strain'?.29:.017));
   gain.gain.exponentialRampToValueAtTime(.0001,start+life);
   osc.connect(gain).connect(output);osc.start(start);osc.stop(start+life+.01);
  }
  if(kind==='slam'||kind==='release')this.metalTone(kind==='slam'?.94:.53);
 }
 balloonAudio(kind,star){
  if(!this.sound||!this.audio)return;
  const audio=this.audio,at=audio.currentTime;
  const [start,end,life,volume,cutoff,noiseLevel]={
   inflate:[92,341,.44,.033,610,.024],wind:[160,57,.37,.048,720,.11],
   pop:[331,79,.18,.055,1900,.055],stretch:[260,1820,.75,.041,2300,.014],
   tear:[144,51,.54,.072,1510,.22],boom:[91,24,.79,.19,440,.29],return:[480,225,.48,.025,1550,.036]
  }[kind];
  const pitch=audio.createOscillator(),amp=audio.createGain();
  const output=['stretch','tear','boom'].includes(kind)?audio.destination:this.audioBus;
  pitch.type=kind==='stretch'?'sawtooth':'triangle';
  pitch.frequency.setValueAtTime(start,at);
  pitch.frequency.exponentialRampToValueAtTime(end,at+life*.94);
  amp.gain.setValueAtTime(.0001,at);
  amp.gain.linearRampToValueAtTime(volume*(.65+star*.07),at+(kind==='stretch'?.43:.025));
  amp.gain.exponentialRampToValueAtTime(.0001,at+life);
  pitch.connect(amp).connect(output);
  pitch.start(at);pitch.stop(at+life+.01);
  if(!this.balloonNoise){
   this.balloonNoise=audio.createBuffer(1,audio.sampleRate,audio.sampleRate);
   const data=this.balloonNoise.getChannelData(0);
   for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  }
  const noise=audio.createBufferSource(),filter=audio.createBiquadFilter(),air=audio.createGain();
  noise.buffer=this.balloonNoise;filter.type=kind==='boom'?'lowpass':'bandpass';
  filter.frequency.setValueAtTime(cutoff,at);
  filter.frequency.exponentialRampToValueAtTime(cutoff*(kind==='stretch'?1.8:.32),at+life);
  air.gain.setValueAtTime(.002,at);air.gain.linearRampToValueAtTime(noiseLevel,at+.024);
  air.gain.exponentialRampToValueAtTime(.0001,at+life);
  noise.connect(filter).connect(air).connect(output);
  noise.start(at);noise.stop(at+life);
 }
 yetiTone(kind){
  if(!this.sound||!this.audio)return;
  const spec={start:[188,82,.43,.045],hit:[420,105,.25,.055],roar:[46,29,.92,.09],crack:[597,52,.43,.072],hold:[41,37,.24,.025]}[kind],audio=this.audio,t=audio.currentTime;
  const osc=audio.createOscillator(),gain=audio.createGain();osc.type='triangle';osc.frequency.setValueAtTime(spec[0],t);osc.frequency.exponentialRampToValueAtTime(spec[1],t+spec[2]*.82);gain.gain.setValueAtTime(.001,t);gain.gain.linearRampToValueAtTime(spec[3],t+.04);gain.gain.exponentialRampToValueAtTime(.0001,t+spec[2]);osc.connect(gain).connect(kind==='roar'?audio.destination:this.audioBus);osc.start(t);osc.stop(t+spec[2]+.01);
 }
 mineTone(kind){
  if(!this.sound||!this.audio)return;
  const specs={
   lift:[165,285,.22,.034],strike:[464,110,.26,.064],ore:[598,235,.18,.034],
   launch:[70,121,.45,.054],hammer:[106,45,.39,.061],engine:[48,79,.82,.074],
   hold:[42,35,.26,.037],collapse:[64,28,1.02,.088]
  };
  const [from,to,duration,loudness]=specs[kind],audio=this.audio,t=audio.currentTime;
  const tone=audio.createOscillator(),low=audio.createOscillator(),volume=audio.createGain();
  tone.type=kind==='ore'?'sine':'triangle';low.type='sine';
  tone.frequency.setValueAtTime(from,t);
  tone.frequency.exponentialRampToValueAtTime(to,t+duration*.83);
  low.frequency.setValueAtTime(Math.max(32,from*.48),t);
  low.frequency.exponentialRampToValueAtTime(Math.max(23,to*.56),t+duration*.86);
  volume.gain.setValueAtTime(.001,t);
  volume.gain.linearRampToValueAtTime(loudness,t+(kind==='engine'?.17:.035));
  volume.gain.exponentialRampToValueAtTime(.0001,t+duration);
  tone.connect(volume);low.connect(volume);volume.connect(kind==='hold'||kind==='collapse'?audio.destination:this.audioBus);
  for(const oscillator of [tone,low]){oscillator.start(t);oscillator.stop(t+duration+.015);}
 }
 sledAudio(kind,heavy=false){
  if(!this.sound||!this.audio)return;
  const audio=this.audio,t=audio.currentTime;
  const spec={
   start:[91,155,.33,.024],hit:[heavy?76:174,heavy?39:81,.27,.046],
   sonic:[52,165,heavy?.63:.36,.052],hold:[49,95,.35,.013],avalanche:[heavy?62:46,28,heavy?1.04:.69,.071],win:[392,659,.47,.028]
  }[kind];
  const [low,high,life,level]=spec,osc=audio.createOscillator(),amp=audio.createGain();
  osc.type=kind==='win'?'sine':'triangle';
  osc.frequency.setValueAtTime(low,t);osc.frequency.exponentialRampToValueAtTime(high,t+life*.81);
  amp.gain.setValueAtTime(.001,t);amp.gain.linearRampToValueAtTime(level,t+(kind==='sonic'?.25:.05));
  amp.gain.exponentialRampToValueAtTime(.0001,t+life);
  osc.connect(amp).connect(audio.destination);osc.start(t);osc.stop(t+life+.01);
  if(!['sonic','hold','avalanche','hit'].includes(kind))return;
  const noise=this.sledNoise??=audio.createBuffer(1,audio.sampleRate,audio.sampleRate);
  if(!this.sledNoiseReady){
   const samples=noise.getChannelData(0);
   let f=0;for(let i=0;i<samples.length;i++){f=(f+.08*(this.rng()*2-1))*.98; samples[i]=Math.min(1,Math.max(-1,f));}
   this.sledNoiseReady=true;
  }
  const wind=audio.createBufferSource(),filter=audio.createBiquadFilter(),volume=audio.createGain();
  wind.buffer=noise;wind.loop=true;filter.type='lowpass';
  filter.frequency.setValueAtTime(kind==='sonic'||kind==='hold'?320:430,t);
  filter.frequency.exponentialRampToValueAtTime(kind==='sonic'||kind==='hold'?1400:73,t+life*.86);
  volume.gain.setValueAtTime(.0001,t);volume.gain.linearRampToValueAtTime(level*1.65,t+.08);
  volume.gain.exponentialRampToValueAtTime(.0001,t+life);
  wind.connect(filter).connect(volume).connect(audio.destination);wind.start(t);wind.stop(t+life+.01);
 }
 engineRev(){
  if(!this.sound||!this.audio)return;
  const t=this.audio.currentTime,osc=this.audio.createOscillator(),gain=this.audio.createGain();
  const filter=this.audio.createBiquadFilter();
  osc.type='sawtooth';filter.type='lowpass';filter.frequency.value=380;
  osc.frequency.setValueAtTime(48,t);
  osc.frequency.exponentialRampToValueAtTime(76,t+.26);
  osc.frequency.exponentialRampToValueAtTime(57,t+.41);
  osc.frequency.exponentialRampToValueAtTime(104,t+.75);
  gain.gain.setValueAtTime(.001,t);
  gain.gain.linearRampToValueAtTime(.065,t+.1);
  gain.gain.exponentialRampToValueAtTime(.0001,t+.88);
  osc.connect(filter).connect(gain).connect(this.audioBus);
  osc.start(t);osc.stop(t+.9);
 }
 roadAlarm(){
  if(!this.sound||!this.audio)return;
  const audio=this.audio,t=audio.currentTime,alarm=audio.createOscillator(),volume=audio.createGain();
  alarm.type='triangle';
  for(const [offset,pitch] of [[0,102],[.16,176],[.35,103],[.52,176],[.78,86]])
   alarm.frequency.linearRampToValueAtTime(pitch,t+offset);
  volume.gain.setValueAtTime(.001,t);
  volume.gain.linearRampToValueAtTime(.054,t+.10);
  volume.gain.exponentialRampToValueAtTime(.0001,t+.79);
  alarm.connect(volume).connect(this.audioBus);alarm.start(t);alarm.stop(t+.8);
 }
 seaTone(blast){
  if(!this.sound||!this.audio)return;
  const t=this.audio.currentTime,length=blast?.47:.22;
  const osc=this.audio.createOscillator(),gain=this.audio.createGain();
  osc.type=blast?'triangle':'sine';
  osc.frequency.setValueAtTime(blast?83:60,t);
  osc.frequency.exponentialRampToValueAtTime(blast?23:34,t+length);
  gain.gain.setValueAtTime(.0001,t);
  gain.gain.exponentialRampToValueAtTime(blast?.20:.13,t+.026);
  gain.gain.exponentialRampToValueAtTime(.0001,t+length);
  osc.connect(gain).connect(this.audio.destination);osc.start(t);osc.stop(t+length);
 }
 metalTone(strength,heartbeat=false){
  if(!this.sound||!this.audio)return;
  const audio=this.audio,time=audio.currentTime,length=heartbeat?.35:.22+strength*.23;
  const voices=heartbeat?[61,89]:[98,278,431];
  for(const [i,frequency] of voices.entries()){
   const osc=audio.createOscillator(),gain=audio.createGain();
   osc.type=i===0?'triangle':'sine';
   osc.frequency.setValueAtTime(frequency,time);
   osc.frequency.exponentialRampToValueAtTime(frequency*(i===0?.49:.79),time+length);
   gain.gain.setValueAtTime(.0001,time);
   gain.gain.exponentialRampToValueAtTime((.037+strength*.067)/(1+i*2),time+.016+i*.008);
   gain.gain.exponentialRampToValueAtTime(.0001,time+length);
   osc.connect(gain).connect(heartbeat?audio.destination:this.audioBus);osc.start(time);osc.stop(time+length);
  }
 }
 tone(kind){if(!this.sound||!this.audio)return;const t=this.audio.currentTime;if(kind==='shot'&&t-this.lastTone<.08)return;this.lastTone=t;const osc=this.audio.createOscillator(),gain=this.audio.createGain(),horn=kind==='warHorn';osc.type=kind==='boom'||horn?'triangle':'sine';const f=horn?110:kind==='circusBeat'?58:kind==='boom'?95:kind==='ice'?850:kind==='merge'?520:kind==='break'?230:430;const length=horn?.56:.18;osc.frequency.setValueAtTime(f,t);osc.frequency.exponentialRampToValueAtTime(Math.max(30,f*(horn?.72:.35)),t+length*.78);gain.gain.setValueAtTime(horn?.012:.035,t);if(horn)gain.gain.linearRampToValueAtTime(.055,t+.08);gain.gain.exponentialRampToValueAtTime(.0001,t+length);osc.connect(gain).connect(this.audioBus);osc.start(t);osc.stop(t+length+.01);}
 dispose(){this.clear();this.burstBatch.dispose();this.brushCross?.dispose();this.shared.forEach(g=>g.dispose());this.colors.forEach(m=>m.dispose());if(this.audio)this.audio.close();}
 clearVisuals(){for(const p of this.particles)p.mesh?.removeFromParent();this.particles=[];this.burstBatch.clear();for(const e of this.active)this.remove(e);this.active=[];this.shake=0;}
 clear(){this.clearVisuals();this.projectileAudio?.clear();this.plantAudio?.clear();this.rosterAudio?.clear();this.plantCardAudio?.clear();}
}
