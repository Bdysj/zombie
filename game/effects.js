import * as T from './three.js';
import {createBrushCrossTexture} from './brush-cross.js';
import {PLANTS,laneZ,seededRandom} from './config.js';
import {COMPLETED_PLANT_HEIGHTS,FLAME_PEA_COLOR} from './classic-plants.js';
import {CACTUS} from './cactus-skill.js';
import {makeGlow,ring,labelTexture} from './visuals.js';
export class Effects{
 constructor(world){this.world=world;this.scene=world.scene;this.particles=[];this.active=[];this.shake=0;this.rng=seededRandom(183);this.dot=new T.IcosahedronGeometry(1,0);this.shared=new Set([this.dot]);this.colors=new Map();this.quality='full';this.reduced=false;this.sound=false;this.lastTone=0;}
 setQuality(q,reduced){this.quality=q;this.reduced=reduced;if(reduced){for(const p of this.particles)this.scene.remove(p.mesh);this.particles=[];this.shake=0;this.clear();}}
 material(color,solid=false){const key=solid?-color:color;if(!this.colors.has(key))this.colors.set(key,new T.MeshBasicMaterial({color,blending:solid?T.NormalBlending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:!solid}));return this.colors.get(key);}
 burst(x,lane,color,count=18,power=1){if(this.reduced)return;count=Math.round(count*(this.quality==='light'?.3:1));const cap=this.quality==='light'?75:300;for(let i=0;i<count&&this.particles.length<cap;i++){const m=new T.Mesh(this.dot,this.material(color)),angle=this.rng()*Math.PI*2,speed=(.5+this.rng()*2)*power;m.position.set(x,.65,laneZ(lane));const size=.025+this.rng()*.045;m.scale.setScalar(size);this.scene.add(m);this.particles.push({mesh:m,v:new T.Vector3(Math.cos(angle)*speed,1+this.rng()*3,Math.sin(angle)*speed*.6),age:0,life:.4+this.rng()*.55,size});}}
 pulse(x,lane,color,size=1.4,duration=.5){const group=new T.Group();group.position.set(x,.13,laneZ(lane));const wave=ring(color,.32,.025);group.add(wave);const glow=makeGlow(this.world.glow,color,1,.65);glow.position.y=.2;group.add(glow);this.scene.add(group);this.active.push({kind:'pulse',group,wave,glow,size,life:this.reduced?.2:duration,age:0});}
 cactusAsh(unit){
  if(this.reduced)return;
  const cap=this.quality==='light'?105:360;
  const count=this.quality==='light'?22:49;
  const palette=[0xaaa29b,0x80716a,0xd2c2ad];
  for(let i=0;i<count&&this.particles.length<cap;i++){
   const mesh=new T.Mesh(this.dot,this.material(palette[i%3],true));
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
 ascend(e){
  const group=new T.Group();group.position.set(e.x,.1,laneZ(e.lane));const color=e.star===5?0xffd67c:0xddfbb3;
  const pillar=new T.Mesh(new T.CylinderGeometry(.25,.7,6,20,1,true),new T.MeshBasicMaterial({color,transparent:true,opacity:.15,blending:T.AdditiveBlending,side:T.DoubleSide,depthWrite:false}));pillar.position.y=3;group.add(pillar);
  const rings=[];for(let i=0;i<3;i++){const r=ring(color,.5+i*.2,.035);r.position.y=.1+i*.12;group.add(r);rings.push(r);}const star=new T.Sprite(new T.SpriteMaterial({map:labelTexture('★'.repeat(e.star),'#fff0b1',48),transparent:true,depthWrite:false,toneMapped:false}));star.position.y=2;star.scale.set(2,.5,1);group.add(star);this.scene.add(group);
  this.active.push({kind:'ascend',group,pillar,rings,star,age:0,life:1.6,map:star.material.map});this.burst(e.fromX??e.x,e.fromLane??e.lane,color,30,1);this.pulse(e.x,e.lane,color,2.8,1.5);
 }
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
  switch(e.type){
   case 'fire':
    if(e.mode==='almanacArc'){this.flash(e.startX,e.startLane,PLANTS[e.kind]?.color??0xff9864,.38);this.tone('shot');break;}
    if(e.mouthUntil!==undefined||e.kind===CACTUS)break;
   case 'mouthRelease':this.flash(e.startX,e.lane,PLANTS[e.kind].color,.22,this.world.actors.shotSocket(e.source,e.kind,e.direction,e.shotLane-e.lane));this.tone('shot');break;
   case 'almanacGold':this.number(e.x,e.lane,'+1 金币','#f6d878');this.burst(e.x,e.lane,0xf6d878,10,.45);break;
   case 'attack':
    if(e.kind===CACTUS){this.flash(e.x,e.lane,0xd9ab55,e.star===5?.48:.26,this.world.actors.cactusSocket(e.id,true));this.tone('shot');}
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
    if(['classic-jack-in-the-box','classic-cherry-bomb','classic-jalapeno','classic-cob-cannon','classic-dr-zomboss'].includes(e.kind))this.tone('boom');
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
   case 'toxicFirework':this.flash(e.x,e.lane,0xdba5ff,5);this.shake=Math.max(this.shake,.05);this.tone('boom');break;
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
    if(e.head===0)this.tone('shot');
    break;
   }
   case 'threepeaterFusion':
    this.flash(e.x,e.lane,0xe5ff91,1.6);this.pulse(e.x,e.lane,0x91fb57,1.25,.36);
    this.burst(e.x,e.lane,0xb3f567,15,.7);this.tone('break');break;
   case 'threepeaterBeam':this.tone(e.star===5?'merge':'shot');break;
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
   case 'seaPressureFire':this.tone('ice');break;
   case 'seaPressureEnd':case 'seaJellyBlast':this.tone('break');break;
   case 'seaMawGrab':this.tone('ice');break;
   case 'seaMawBlast':this.shake=Math.max(this.shake,.046);this.tone('boom');break;
   case 'seaRiteBeat':
    if(e.stage===4)this.seaTone(false);
    else if(e.stage===3)this.tone('merge');
    break;
   case 'seaRiteVerdict':
    this.flash(e.x,e.lane,0xc9f6ff,7.8);this.shake=Math.max(this.shake,.115);this.seaTone(true);break;
   case 'starScatter':this.tone('shot');break;
   case 'starMeteorLaunch':this.tone('merge');break;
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
   case 'gloomWave':this.tone(e.star===3?'merge':'shot');break;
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
    this.shake=Math.max(this.shake,e.type==='fortressPeak'?.093:.023);this.metalTone(e.type==='fortressPeak'?.63:.23);break;
   case 'fortressRiteBeat':
    if(e.stage===1)this.engineRev();
    if(e.stage===4)this.seaTone(false);
    break;
   case 'fortressVerdict':this.shake=Math.max(this.shake,e.kind==='nut'?.152:.19);this.seaTone(true);this.metalTone(.94);break;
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
   case 'gatlingRelease':this.flash(e.x,e.lane,0xb9fff9,4.2);this.tone('shot');break;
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
   case 'merge':this.ascend(e);this.burst(e.x,e.lane,0xffe6a5,e.star===5?80:35,1.3);this.pulse(e.x,e.lane,0xe0ffa0,2.6,.9);this.number(e.x,e.lane,e.star+' ★','#fff0b4');this.flash(e.x,e.lane,0xffedb7,3);this.tone('merge');break;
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
 update(dt,b){
  this.shake=Math.max(0,this.shake-dt*.45);
  for(const p of this.particles){p.age+=dt;p.v.y-=dt*(p.gravity??5);p.mesh.position.addScaledVector(p.v,dt);p.mesh.rotation.x+=dt*3;p.mesh.rotation.z+=dt*2;p.mesh.scale.setScalar(p.size*Math.max(0,1-p.age/p.life));if(p.age>=p.life)this.scene.remove(p.mesh);}this.particles=this.particles.filter(p=>p.age<p.life);
  for(const e of this.active){e.age+=dt;const t=e.age/e.life;
   if(e.kind==='meteor'){e.cracks.material.opacity=(1-t)*.9;e.plume.scale.set(1+t*2,Math.max(.01,1-t*1.4),1+t*2);e.plume.material.opacity=(1-t)*.22;}
   if(e.kind==='ascend'){const reveal=Math.max(0,(e.age-.9)/.5);e.pillar.material.opacity=this.reduced?.12:e.age<.65?.08+e.age*.4:Math.max(0,(1-t)*.55);e.pillar.scale.x=e.pillar.scale.z=this.reduced?1:.7+Math.sin(t*Math.PI)*.7;e.rings.forEach((r,i)=>{r.rotation.z=this.reduced?0:e.age*(i+1)*2;r.scale.setScalar(this.reduced?1:e.age<.9?1-e.age*.7:.4+reveal*1.5);r.material.opacity=1-t;});e.star.visible=e.age>.9;e.star.material.opacity=Math.min(1,reveal*3)*(1-Math.max(0,t-.85)/.15);e.star.position.y=this.reduced?2:1.4+reveal*.8;}
   if(e.kind==='pulse'){e.wave.scale.setScalar(this.reduced?e.size:.4+t*e.size);e.wave.material.opacity=(1-t)*.8;e.glow.scale.setScalar(this.reduced?e.size:.3+e.size*t);e.glow.material.opacity=(1-t)*.45;}
   if(e.kind==='number'){e.group.material.side=T.DoubleSide;e.group.position.y+=this.reduced?0:dt*.65;e.group.material.opacity=Math.min(1,(1-t)*2);}
   if(e.kind==='ascend')e.star.material.side=T.DoubleSide;
   if(e.kind==='flash'){e.group.material.opacity=(1-t)*.8;e.group.scale.setScalar(e.size*(this.reduced?1:1+t*.5));}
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
  this.audioBus.gain.value=this.quietLevel??1;
  this.audio.resume();
 }}
 quiet(enabled,level=.035){
  const gain=enabled?level:1;
  if(this.quietened===enabled&&this.quietLevel===gain)return;
  this.quietened=enabled;
  this.quietLevel=gain;
  if(this.audioBus)this.audioBus.gain.setTargetAtTime(gain,this.audio.currentTime,enabled?.009:.016);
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
 dispose(){this.clear();this.brushCross?.dispose();this.shared.forEach(g=>g.dispose());this.colors.forEach(m=>m.dispose());if(this.audio)this.audio.close();}
 clear(){for(const p of this.particles)this.scene.remove(p.mesh);this.particles=[];for(const e of this.active)this.remove(e);this.active=[];this.shake=0;}
}
