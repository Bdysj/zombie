import {PUMPKIN,PUMPKIN_VERDICT,isPumpkin,pumpkinCompanion,pumpkinSpec} from './pumpkin-skill.js';
import {SPIKE_PLANTS,SPIKEROCK,SPIKE_VERDICTS,spikeSpec} from './spike-skills.js';
import {BLOOM,BLOOM_STARS,bloomEase,bloomProgress} from './bloom-skill.js';
import {SHELL_STARS} from './shell-zombie-skill.js';
import {FireworkPose} from './firework-pose.js';
import {FrostPose} from './frost-pose.js';
import {MouthPose} from './mouth-pose.js';
import {BLOOM_RELEASE_FRAME,THREEPEATER,eyeDuration,hasClosedEyes,releaseAge,shotPreparing} from './shooter-mouth.js';
import {CHOMPER,GLOOM_SHROOM,PUFF_SHROOM,SEA_SHROOM,SKILL_PLANTS,SPLIT_PEA,STARFRUIT} from './plant-skill-projectiles.js';
import {SPLIT_STARS} from './split-pea-skill.js';
import {PUFF_STARS} from './puff-shroom-skill.js';
import {SEA_STARS,seaEase} from './sea-shroom-skill.js';
import {STAR_STARS,starEase} from './starfruit-skill.js';
import {chompActorPose} from './chomper-skill.js';
import {gloomActorPose} from './gloom-shroom-skill.js';
import {AMBER_NUT,FORTRESS_PLANTS,fortressActorPose} from './nut-fortress-skill.js';
import {MELON_PLANTS,WINTER_MELON,MELON_RECOVERY,MELON_RELEASE_PIXEL,MELON_THROW_TIME,melonActorPose,melonThrowFrame} from './melon-skill.js';
import {CABBAGE,CABBAGE_THROW,cabbageActorFrame} from './cabbage-skill.js';
import {OFFENSE_PLANTS,OFFENSE_VERDICT,offenseMouth,offensePose,PEA,SCAREDY} from './plant-offense.js';
import {specialPose} from './plant-special-vfx.js';
import {ICE,SPECIAL_SPECS} from './plant-special-specs.js';
import {ECONOMY_PLANTS,ECONOMY_VERDICT,SUN_SHROOM,economyPose,sunShroomSize} from './economy-plants.js';
import {YETI,YETI_STARS} from './yeti-skill.js';
import {finalRosterPose} from './final-roster-pose.js';
import {LADDER,ROSTER_VERDICT} from './final-roster-cards.js';
import {DIGGER} from './digger-skill.js';
import {DIGGER_ACTIONS,diggerClip,diggerPose} from './digger-pose.js';
import {BALLOON} from './balloon-skill.js';
import {prepareBalloonAtlas} from './balloon-models.js';
import {GARLIC,garlicActorPose} from './garlic-skill.js';
import {COB,COB_STARS} from './cob-skill.js';
import {REPEATER} from './repeater-skill.js';
import {GATLING} from './gatling-skill.js';
import {CACTUS,CACTUS_FRAMES,cactusAttackFrame,cactusWoundTint} from './cactus-skill.js';
import {cactusMuzzle,createCactusThorn,updateCactusCharge} from './cactus-vfx.js';
import {VINE_IDLE,VINE_ATTACK,VinePose,vineAttackProgress} from './vine-vfx.js';
import {DOOM_IDLE,DOOM_ATTACK} from './doom-vfx.js';
import {doomBodyPose} from './doom-skill.js';
import {frostArcHeight} from './frost-skill.js';
import * as T from './three.js';
import {createCharacter3D,resolveAnchor} from './models3d-index.js';
import {AtlasCache,loadBlankAtlasImage,isAtlasTexture} from './atlas-cache.js';
import {AtlasGhosts} from './rig-afterimage.js';
import {isBatchSource} from './perf-batch.js';
import {PLANTS,DOOM_SHROOM,IMP_ZOMBIE,MIRE_ZOMBIE,NEWSPAPER_ZOMBIE,PIXEL_ZOMBIE,POLE_ZOMBIE,POTATO_MINE,RED_ZOMBIE,SNAPPING_VINE,UMBER_MUSHROOM,WOODLAND_MUSHROOM,ZOMBONI_ZOMBIE,cellX,laneZ,RULES} from './config.js';
import {mireDepth} from './mire-zombie-skill.js';
import {poleProgress,swordThrowPose} from './pole-zombie-skill.js';
import {redAscendHeight} from './red-zombie-skill.js';
import {impProgress} from './imp-zombie-skill.js';
import {pixelProgress} from './pixel-zombie-skill.js';
import {CRUSH_RECOIL,zomboniBroadside,zomboniProgress} from './zomboni-zombie-skill.js';
import {CLASSIC_PLANTS,COMPLETED_PLANT_HEIGHTS,FLAME_PEA_COLOR} from './classic-plants.js';
import {RESERVE_PLANTS,RESERVE_ZOMBIES} from './reserve-cards.js';
import {ALMANAC_PLANTS,ALMANAC_ZOMBIES} from './almanac-cards.js';
import {MELEE_PLANTS,MELEE_ZOMBIES} from './melee-cards.js';
import {MIRE_WATERLINE,mireStruggle} from './mire-vfx.js';
import {makeGlow,ring,labelTexture} from './visuals.js';
import {StatusVFX,showsMeteorJump} from './status-vfx.js';
import {canAttack,canMove,statusOf} from './statuses.js';
import {DOLPHIN_RIDER} from './dolphin-skill.js';
import {SNORKEL} from './snorkel-skill.js';
import {snorkelPose} from './snorkel-pose.js';
import {JACK} from './jack-skill.js';
import {jackPose,prepareJackBody} from './jack-model.js';
import {FLAG} from './flag-skill.js';
import {flagPose} from './flag-pose.js';
import {CONE} from './cone-skill.js';
import {conePose} from './cone-vfx.js';
import {BUCKET,bucketProgress as bucketP} from './bucket-skill.js';
import {bucketPose} from './bucket-vfx.js';
import {DUCKY,DUCKY_STARS,duckFloatLift} from './ducky-skill.js';
import {duckyPose} from './ducky-vfx.js';
import {armoredDucky,bareDuckyClip} from './armored-ducky-skill.js';
import {armoredDuckPose} from './armored-ducky-vfx.js';
import {DANCE_KING} from './dance-king-skill.js';
import {kingPose,riderPose} from './rider-and-king-pose.js';
import {clampBoardX,clampBoardZ,columnAt,footprintRadius} from './board-occupancy.js';
import {ARENA_FLOOR,SOLO_ARENA} from './arena-layout.js';
import {basicMeleePose} from './melee-basic.js';
import {isCastingSkill} from './autochess.js';
import {WOODLAND_STARS,woodlandPosition} from './woodland-mushroom-skill.js';
import {woodlandActorPose} from './woodland-assassin-vfx.js';
import {umberAttackProgress,umberPosition} from './umber-mushroom-skill.js';
import {WOODLAND_IDLE,WOODLAND_ATTACK,WoodlandMushroomVFX,woodlandAttackProgress,woodlandShade} from './woodland-mushroom-vfx.js';
import {applyMeleePose,meleePose} from './zombie-melee-pose.js';
const UMBER_IDLE='umber-mushroom-idle',UMBER_ATTACK='umber-mushroom-attack';
const MIRE_CLIPS=['mire-zombie-idle','mire-zombie-attack','mire-zombie-walk'];
const NEWS_CLIPS=['idle','walk','attack','death','tear','rage-walk','rage-attack'].map(action=>NEWSPAPER_ZOMBIE+'-'+action);
const POLE_WALK=POLE_ZOMBIE+'-walk',POLE_ATTACK=POLE_ZOMBIE+'-attack',POLE_DEATH=POLE_ZOMBIE+'-death';
const RED_CLIPS=['idle','walk','attack'].map(action=>RED_ZOMBIE+'-'+action);
const BASIC_ZOMBIE_CLIPS={[MIRE_ZOMBIE]:MIRE_CLIPS[1],[POLE_ZOMBIE]:POLE_ATTACK,[RED_ZOMBIE]:RED_CLIPS[2]};
const BASIC_PLANT_CLIPS={[WOODLAND_MUSHROOM]:WOODLAND_ATTACK,[UMBER_MUSHROOM]:UMBER_ATTACK,[SNAPPING_VINE]:VINE_ATTACK};
const BATTLE_CARDS={...RESERVE_PLANTS,...RESERVE_ZOMBIES,...ALMANAC_PLANTS,...ALMANAC_ZOMBIES};
const supplementalClips={
 [DIGGER]:{keys:[...Object.values(ALMANAC_ZOMBIES[DIGGER].clips),...DIGGER_ACTIONS.map(diggerClip)]},
 [WOODLAND_MUSHROOM]:{keys:[WOODLAND_IDLE,WOODLAND_ATTACK,`${WOODLAND_MUSHROOM}-death`]},
 [UMBER_MUSHROOM]:{keys:[UMBER_IDLE,UMBER_ATTACK,`${UMBER_MUSHROOM}-death`],pixelArt:true},
 [SNAPPING_VINE]:{keys:[VINE_IDLE,VINE_ATTACK,`${SNAPPING_VINE}-death`],pixelArt:true},
 [DOOM_SHROOM]:{keys:[DOOM_IDLE,DOOM_ATTACK],pixelArt:true},
 [POTATO_MINE]:{keys:[PLANTS[POTATO_MINE].clip],pixelArt:true},
 [MIRE_ZOMBIE]:{keys:[...MIRE_CLIPS,`${MIRE_ZOMBIE}-death`]},
 [NEWSPAPER_ZOMBIE]:{keys:NEWS_CLIPS},
 [POLE_ZOMBIE]:{keys:[POLE_WALK,POLE_ATTACK,POLE_DEATH],pixelArt:true},
 [RED_ZOMBIE]:{keys:[...RED_CLIPS,`${RED_ZOMBIE}-death`]},
};
const BATTLE_PREVIEWS={
 ...Object.fromEntries(Object.entries(MELEE_ZOMBIES).map(([kind,{height,pixelArt,clips}])=>[kind,{height,pixelArt,...clips}])),
 [IMP_ZOMBIE]:{height:.82,viewport:{cropX:84,cropY:23,width:64,height:84},
  idle:`completed-${IMP_ZOMBIE}-idle`,walk:`completed-${IMP_ZOMBIE}-walk`,
  attack:`completed-${IMP_ZOMBIE}-attack`,death:`completed-${IMP_ZOMBIE}-death`},
 [ZOMBONI_ZOMBIE]:{height:1.44,viewport:{cropX:60,cropY:26,width:112,height:81},
  idle:`completed-${ZOMBONI_ZOMBIE}-idle`,walk:`completed-${ZOMBONI_ZOMBIE}-walk`,
  death:`completed-${ZOMBONI_ZOMBIE}-death`},
 [PIXEL_ZOMBIE]:{height:1.03,pixelArt:true,idle:`${PIXEL_ZOMBIE}-idle`,walk:`${PIXEL_ZOMBIE}-walk`,
  attack:`${PIXEL_ZOMBIE}-attack`,death:`${PIXEL_ZOMBIE}-death`},
 shell:{height:1.1,idle:'shell-idle',walk:'shell-walk',attack:'shell-attack',death:'shell-death'},
};
const ATLAS_BUDGET=128*1024*1024;
const ATLAS_IDLE_MS=12000;
const BARE_DUCKY_CLIPS=['idle','walk','attack'].map(bareDuckyClip);
const almanacScale=height=>height/86;
function atlasFrameProgress(meta,frame){
 const index=Math.floor(frame);
 const start=meta.durations.slice(0,index).reduce((sum,ms)=>sum+ms,0);
 return (start+meta.durations[index]*(frame-index))/meta.totalMs;
}
const plantKey=(kind,action)=>`completed-${kind}-${action}`;
const CACTUS_ATTACK=plantKey(CACTUS,'battle-attack');
const plantScale=kind=>CLASSIC_PLANTS[kind]?1/80:(kind==='nut'?.8:1)/COMPLETED_PLANT_HEIGHTS[kind];
const stagedHeight=(kind,meta)=>meta.height*plantScale(kind);
const RESERVE_ATTACK_BOT_PAD={'classic-squash-attack':128,'classic-coffee-bean-attack':46,'particle-classic-grave-buster-attack':36};
function squashStretch(sprite,sy,pad30=false){
 const clamped=T.MathUtils.clamp(sy,.62,1.42),sx=1/Math.sqrt(clamped);
 if(pad30){
  const h=sprite.userData.spriteFrame?.height||136;
  sprite.position.y-=sprite.scale.y*(clamped-1)*30/h;
 }
 sprite.scale.x*=sx;
 sprite.scale.y*=clamped;
}

const plantUp=new T.Vector3(0,1,0);
function aimPlantSprite(sprite,facing,depth){
 // A capped turn around the vertical axis keeps both the feet and the billboard readable.
 sprite.rotateOnWorldAxis(plantUp,-facing*depth*.58);
}
function yetiSpriteBeat(cast,age){
 const s=YETI_STARS[cast.star-1];
 if(cast.star===2){
  if(age>=.36&&age<1.44)return {action:'walk',frame:((age-.36)*2.8)%1};
  if(age>=1.44)return {action:'attack',frame:T.MathUtils.clamp((age-1.44)/.66,.12,.98)};
  return {action:'idle',frame:T.MathUtils.clamp(age/.36,0,.95)};
 }
 const hits=s.hits;
 const idx=hits.reduce((best,h,i)=>Math.abs(age-h.at)<Math.abs(age-hits[best].at)?i:best,0);
 const hit=hits[idx];
 if(hit){
  const dt=age-hit.at;
  if(dt>=-.26&&dt<=.28){
   const f=dt<0?.12+.50*((dt+.26)/.26):.62+.36*(dt/.28);
   return {action:'attack',frame:T.MathUtils.clamp(f,0,.99)};
  }
 }
 return {action:'walk',frame:(age*1.4)%1};
}
const BLOOM_IDLE=plantKey(BLOOM,'idle'),BLOOM_ATTACK=plantKey(BLOOM,'attack');
const BLOOM_WINDUP=[0,3,4,6,7],BLOOM_RECOVERY=[11,14,17,23];
function bloomAttackPose(cast,age,reduced){
 const s=BLOOM_STARS[cast.star-1];
 const finalBurst=cast.star===5&&age>=s.fusion;
 const release=s.launch??s.finale??(finalBurst?s.release:s.rise);
 const windupEnd=finalBurst?s.hold:release;
 const windup=windupEnd-.22,hold=release+.08,recovery=release+.38;
 let frame=null;
 if(age>=windup&&age<release-1e-8){
  frame=BLOOM_WINDUP[Math.min(BLOOM_WINDUP.length-1,Math.floor(bloomProgress(age,windup,windupEnd)*BLOOM_WINDUP.length))];
 }else if(age>=release-1e-8&&age<hold)frame=BLOOM_RELEASE_FRAME;
 else if(age>=hold&&age<recovery){
  frame=BLOOM_RECOVERY[Math.min(BLOOM_RECOVERY.length-1,Math.floor(bloomProgress(age,hold,recovery)*BLOOM_RECOVERY.length))];
 }
 const pulse=(from,to)=>Math.sin(Math.PI*bloomProgress(age,from,to))**2;
 const recoil=pulse(release,release+.19),strength=reduced?.52:1;
 let swell=0,compression=.09*recoil;
 if(cast.star===1)compression+=.15*pulse(0,windup);
 else if(cast.star===2){
  for(let i=0;i<3;i++)swell+=.19*pulse(i*s.launch/3,(i+1)*s.launch/3);
 }else if(cast.star===4){
  swell=(s.growth-1)*bloomEase(age,0,s.deploy)*(1-bloomEase(age,s.chain-.18,s.chain+.20));
  compression+=.20*pulse(s.chain-.10,s.chain+.25);
 }else{
  for(const beat of s.heartbeat)swell+=.34*pulse(beat-.12,beat+.13);
  swell+=.16*pulse(s.returnAt,s.returnAt+.34)+.10*pulse(s.returnAt+.34,s.duration);
  compression+=.19*bloomEase(age,s.fusion,s.hold)*(1-bloomEase(age,s.release,s.release+.22));
 }
 return {frame,width:1+strength*(swell+.35*compression),height:1+strength*(swell-compression)};
}
function makeStar(){
 const star=new T.Shape();
 star.moveTo(0,.13);
 for(let i=1;i<10;i++){
  const angle=Math.PI/2+i*Math.PI/5,radius=i%2?.058:.13;
  star.lineTo(radius*Math.cos(angle),radius*Math.sin(angle));
 }
 return new T.ShapeGeometry(star);
}
function makeHologram3D(kind,entity){
 const ghost3d=createCharacter3D(kind,{kind,star:entity.star??1,team:entity.team,direction:entity.direction});
 const tint=PLANTS[kind]?.color??0x6beeff;
 ghost3d.root.traverse(node=>{
  if(!node.isMesh||isBatchSource(node))return; // batched parts are drawn by the model's skins
  node.material=new T.MeshStandardMaterial({
   color:tint,
   emissive:tint,
   emissiveIntensity:.85,
   roughness:.2,
   metalness:.1,
   transparent:true,
   opacity:.42,
   depthWrite:false,
  });
  node.userData.ownedHologramMat=true;
  node.castShadow=false;
 });
 return ghost3d;
}
function disposeHologram3D(ghost3d){
 if(!ghost3d?.root)return;
 ghost3d.root.removeFromParent();
 ghost3d.root.traverse(node=>{
  if(node.userData?.ownedHologramMat)node.material?.dispose();
 });
}
export class Actors{
 mouthPose=new MouthPose();
 atlasCache=new AtlasCache(loadBlankAtlasImage);
 catalogPacks=new Map();
 catalogPackLoads=new Map();
 labelTextures=new Map();
 barGeometries=[new T.PlaneGeometry(.76,.055),new T.PlaneGeometry(.72,.033),new T.PlaneGeometry(.72,.024)];
 lastAtlasSweep=-Infinity;
 constructor(world){this.world=world;this.scene=world.scene;this.entries=new Map();this.shots=new Map();this.textures={};this.meta={};this.shadowGeometry=new T.CircleGeometry(.55,24);this.sphereGeometry=new T.SphereGeometry(1,10,8);this.iceGeometry=new T.OctahedronGeometry(1);this.hitCylinderGeometry=new T.CylinderGeometry(.48,.48,1,10);this.hitCylinderGeometry.translate(0,.5,0);this.hitCylinderMaterial=new T.MeshBasicMaterial({transparent:true,opacity:0,colorWrite:false,depthWrite:false});this.hitCylinderMaterial.userData.shared3D=true;this.hitCylinderMaterial.visible=false;/* pick-only: raycasts ignore material.visible, the renderer skips it */this.shared=new Set([this.shadowGeometry,this.sphereGeometry,this.iceGeometry,this.hitCylinderGeometry,...this.barGeometries]);this.radials=new T.InstancedMesh(this.sphereGeometry,new T.MeshBasicMaterial({color:0xd3ff79,toneMapped:false}),900);this.radials.instanceMatrix.setUsage(T.DynamicDrawUsage);this.radials.count=0;this.radials.frustumCulled=false;this.scene.add(this.radials);this.dummy=new T.Object3D();this.fireworkPose=new FireworkPose(this);this.frostPose=new FrostPose(this);this.vinePose=new VinePose(this);this.statusVfx=new StatusVFX(world);}
 async load(){
  const r=await fetch('./game/assets/atlases.json');
  if(!r.ok)throw Error('角色图集清单加载失败');
  this.meta=await r.json();
  await Promise.all(Object.entries(this.meta).map(async([key,meta])=>{
   this.textures[key]=await this.atlasCache.acquire('base','./game/assets/'+meta.file);
  }));
 }
 catalogClips(){
  const base='./game/assets/character-catalog/';
  this.catalogIndex??=fetch(base+'atlases.json').then(response=>{
   if(!response.ok)throw Error('角色图集清单加载失败');
   return response.json();
  }).catch(error=>{
   this.catalogIndex=null;
   throw error;
  });
  return this.catalogIndex;
 }
 async loadCatalogClips(pack,clips,pixelArt=false,viewport){
  const base='./game/assets/character-catalog/';
  const index=await this.catalogClips();
  if(this.catalogPacks.get(pack.kind)!==pack)return;
  const entries=[...new Set(clips)].filter(key=>Object.hasOwn(index,key));
  const textures=await Promise.all(entries.map(key=>this.atlasCache.acquire(pack,base+index[key].file,pixelArt)));
  if(this.catalogPacks.get(pack.kind)!==pack)return;
  for(const [i,key] of entries.entries()){
   const meta=viewport?{...index[key],...viewport}:index[key],texture=textures[i];
   pack.clips.set(key,{meta,texture});
   this.meta[key]=meta;
   this.textures[key]=texture;
  }
 }
 ensureCatalogPack(kind){
  const now=performance.now(),existing=this.catalogPacks.get(kind);
  if(existing){
   if(!existing.retryAt||now<existing.retryAt){existing.lastUsed=now;return this.catalogPackLoads.get(kind);}
   this.dropCatalogPack(existing);
  }
  const supplemental=supplementalClips[kind];
  const preview=BATTLE_PREVIEWS[kind];
  const card=BATTLE_CARDS[kind]??MELEE_PLANTS[kind];
  let keys,pixelArt,viewport;
  if(supplemental)({keys,pixelArt}=supplemental);
  else if(preview){
   const {height,pixelArt:pixel,viewport:crop,...clips}=preview;
   keys=Object.values(clips);pixelArt=pixel;viewport=crop;
  }else if(card)keys=Object.values(card.clips);
  else if(Object.hasOwn(COMPLETED_PLANT_HEIGHTS,kind))keys=['idle','attack','death','battle-attack','hide'].map(action=>plantKey(kind,action));
  else return;
  if(armoredDucky(kind))keys=[...keys,...BARE_DUCKY_CLIPS];
  const pack={kind,clips:new Map(),lastUsed:now};
  this.catalogPacks.set(kind,pack);
  const tracked=this.loadCatalogClips(pack,keys,pixelArt,viewport).catch(error=>{
   pack.retryAt=performance.now()+5000;
   console.warn(error);
  });
  this.catalogPackLoads.set(kind,tracked);
  return tracked;
 }
 dropCatalogPack(pack){
  this.catalogPacks.delete(pack.kind);
  this.catalogPackLoads.delete(pack.kind);
  for(const [key,{texture}] of pack.clips){
   if(this.textures[key]!==texture)continue;
   const replacement=[...this.catalogPacks.values()].find(other=>other.clips.has(key))?.clips.get(key);
   if(replacement){this.meta[key]=replacement.meta;this.textures[key]=replacement.texture;}
   else{delete this.meta[key];delete this.textures[key];}
  }
  this.atlasCache.release(pack);
 }
 trimCatalog(needed,force=false){
  if(!force&&this.atlasCache.bytes<=ATLAS_BUDGET)return;
  const now=performance.now();
  if(!force&&now-this.lastAtlasSweep<1000)return;
  this.lastAtlasSweep=now;
  const candidates=[...this.catalogPacks.values()].filter(pack=>!needed?.has(pack.kind)&&
   (force||now-pack.lastUsed>=ATLAS_IDLE_MS)).sort((a,b)=>a.lastUsed-b.lastUsed);
  if(!candidates.length)return;
  const onScene=new Set();
  if(!force)this.scene.traverse(node=>{
   const materials=Array.isArray(node.material)?node.material:node.material?[node.material]:[];
   for(const material of materials){
    if(material.map)onScene.add(material.map);
    for(const {value} of Object.values(material.uniforms??{}))if(value?.isTexture)onScene.add(value);
   }
  });
  for(const pack of candidates){
   if(!force&&this.atlasCache.bytes<=ATLAS_BUDGET)break;
   if(!force&&this.atlasCache.texturesFor(pack).some(texture=>onScene.has(texture)))continue;
   if(force&&this.atlasCache.bytes<=ATLAS_BUDGET&&pack.clips.size)continue;
   this.dropCatalogPack(pack);
  }
 }
 plane(clip,height=1.55){const geo=new T.PlaneGeometry(1,1);geo.translate(0,.5,0);const meta=this.meta[clip]??{width:1,height:1};const mat=new T.MeshBasicMaterial({map:this.textures[clip],transparent:true,opacity:0,colorWrite:false,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});const a=new T.Mesh(geo,mat);a.userData.atlasProxy=true;a.scale.set(height*meta.width/Math.max(1,meta.height),height,1);a.quaternion.copy(this.world.camera.quaternion);return a;}
 frame(sprite,clip,ms,oneShot=false){const m=this.meta[clip];if(!m)return;let t=oneShot?Math.min(ms,m.totalMs-1):ms%m.totalMs,index=0;while(index<m.frameCount-1&&t>=m.durations[index]){t-=m.durations[index++];}
  const previous=sprite.userData.spriteFrame;
  if(previous?.clip===clip&&previous.index===index&&sprite.material.map===this.textures[clip])return;
  const tile=(m.firstFrame??0)+index,w=m.cols*m.cellWidth,h=m.rows*m.cellHeight;
  const x=(tile%m.cols)*m.cellWidth+m.padding+(m.cropX??0),y=Math.floor(tile/m.cols)*m.cellHeight+m.padding+(m.cropY??0);
  const u0=(x+.4)/w,u1=(x+m.width-.4)/w,v1=1-(y+.4)/h,v0=1-(y+m.height-.4)/h;
  const uv=sprite.geometry.attributes.uv;uv.setXY(0,u0,v1);uv.setXY(1,u1,v1);uv.setXY(2,u0,v0);uv.setXY(3,u1,v0);uv.needsUpdate=true;sprite.material.map=this.textures[clip];
  sprite.userData.staged=clip.startsWith('completed-');
  sprite.userData.spriteFrame={clip,index,x,y,width:m.width,height:m.height};
  sprite.userData.cactusFrame=clip===CACTUS_ATTACK?index:undefined;
 }
 create(entity,plant){
  const root=new T.Group();this.scene.add(root);const preview=BATTLE_PREVIEWS[entity.type];const clip=plant?(this.meta[PLANTS[entity.kind].clip]?PLANTS[entity.kind].clip:'bloom'):this.meta[preview?.idle]?preview.idle:entity.type==='charger'?'charger-walk':entity.type==='shield'?'shield-walk':'normal-walk';const height=plant?(entity.kind==='nut'?.8:1):(preview?.height??1.1);
  const mount=plant?new T.Group():root;
  if(plant){mount.name=plantSlot(entity);root.add(mount);}
  const sprite=this.plane(clip,height);mount.add(sprite);
  const modelWrap=new T.Group();mount.add(modelWrap);
  const charId=plant?entity.kind:entity.type;
  const model3d=createCharacter3D(charId,entity);
  modelWrap.add(model3d.root);
  const hitBody=new T.Mesh(this.hitCylinderGeometry,this.hitCylinderMaterial);
  hitBody.scale.set(1,Math.max(.68,model3d.height||height),1);
  mount.add(hitBody);
  const shadow=new T.Mesh(this.shadowGeometry,new T.MeshBasicMaterial({color:0x061a12,transparent:true,opacity:.3,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.035;shadow.scale.set(1,.55,1);root.add(shadow);
  const bars=new T.Group();bars.position.y=plant?1.15:1.32;bars.quaternion.copy(this.world.camera.quaternion);root.add(bars);const back=new T.Mesh(this.barGeometries[0],new T.MeshBasicMaterial({color:0x172a20,transparent:true,opacity:.85,depthWrite:false}));bars.add(back);const hp=new T.Mesh(this.barGeometries[1],new T.MeshBasicMaterial({color:plant?0xc4ed80:0xf3b08c,depthWrite:false}));hp.position.z=.005;bars.add(hp);const shield=new T.Mesh(this.barGeometries[2],new T.MeshBasicMaterial({color:0x9ce6fb,depthWrite:false}));shield.position.set(0,-.053,.006);bars.add(shield);const mpBack=new T.Mesh(this.barGeometries[2],new T.MeshBasicMaterial({color:0x0b1c26,transparent:true,opacity:.82,depthWrite:false}));mpBack.position.set(0,-.047,.004);mpBack.visible=false;bars.add(mpBack);const mpBar=new T.Mesh(this.barGeometries[2],new T.MeshBasicMaterial({color:0x54e4ff,depthWrite:false}));mpBar.position.set(0,-.047,.007);mpBar.visible=false;bars.add(mpBar);for(const [i,v] of [back,hp,mpBack,shield,mpBar].entries()){v.material.depthTest=false;v.material.depthWrite=false;v.material.transparent=true;v.material.toneMapped=false;v.renderOrder=20+i;}
  const castRing=ring(0x64ebff,.62,.038);castRing.position.y=.08;castRing.visible=false;root.add(castRing);
  const aura=makeGlow(this.world.glow,plant?PLANTS[entity.kind].color:0xc4d1a0,1.5,.3);aura.position.y=.3;root.add(aura);const level=new T.Sprite(new T.SpriteMaterial({transparent:true,depthWrite:false,forceSinglePass:true}));level.position.y=plant?1.34:1.5;level.material.toneMapped=false;level.scale.set(1,.25,1);root.add(level);
  const e={root,mount,sprite,modelWrap,model3d,hitBody,shadow,height:model3d.height||height,hp,shield,mpBack,mpBar,castRing,bars,aura,level,plant,clip,phase:entity.id*31,attackAt:-100,dead:false};
  this.statusVfx.prepare(e);
  if(entity.type===BALLOON)e.balloonMask=prepareBalloonAtlas(e.sprite.material);
  if(entity.type===JACK)e.jackProp=prepareJackBody(e.sprite.material);
  if(!plant&&entity.type==='shell'){
   const dome=new T.Mesh(new T.SphereGeometry(1.3,18,10,0,Math.PI*2,0,Math.PI/2),new T.MeshBasicMaterial({color:0xe6c17d,transparent:true,opacity:.12,depthWrite:false,side:T.DoubleSide}));dome.position.set(.75,.08,0);root.add(dome);e.dome=dome;
   const boundary=ring(0xffd99b,1.3,.025);boundary.position.set(.75,.1,0);root.add(boundary);e.boundary=boundary;
  }
  if(plant&&entity.kind==='nut'){e.nutBody=new T.Mesh(new T.SphereGeometry(.55,16,12),new T.MeshStandardMaterial({color:0xbb843f,roughness:.65,emissive:0x3b2409,emissiveIntensity:.25}));e.nutBody.scale.set(1.5,1.8,1.1);e.nutBody.position.set(0,.85,-.12);root.add(e.nutBody);e.nutBody.visible=false;}
  if(plant){const positions=new Float32Array(40*3),geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(positions,3));e.sparks=new T.Points(geo,new T.PointsMaterial({color:PLANTS[entity.kind].color,size:.035,map:this.world.glow,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));root.add(e.sparks);}
  this.entries.set(entity.id,e);return e;
 }
 setLabel(e,text,color){
  const key=color+text;
  if(e.labelText===key)return;
  e.labelText=key;
  if(!this.labelTextures.has(key))this.labelTextures.set(key,labelTexture(text,color,28));
  e.level.material.map=this.labelTextures.get(key);
  e.level.material.needsUpdate=true;
 }
 anchorSocket3D(e,{kind,name='mouth',direction,lane=0}={}){
  const model=(kind&&e.ghostKind===kind&&e.ghost3d)?e.ghost3d:e.model3d;
  if(!model?.root)return null;
  e.root.updateWorldMatrix(true,true);
  const anchor=resolveAnchor(model,name);
  if(!anchor)return null;
  const worldPos=anchor.getWorldPosition(new T.Vector3());
  const scenePos=this.scene.worldToLocal(worldPos);
  if(direction!==undefined&&e.data?.direction!==undefined&&Math.sign(direction)!==Math.sign(e.data.direction)){
   scenePos.x=e.root.position.x-(scenePos.x-e.root.position.x);
  }
  if(lane)scenePos.z+=lane*.22;
  return scenePos;
 }
 mouthSocket(id,kind,direction,progress){
  const e=this.entries.get(id);if(!e)return null;
  const s3d=this.anchorSocket3D(e,{kind,name:'mouth',direction});
  if(s3d)return s3d;
  const socket=this.mouthPose.socket(e,kind,direction,progress);
  return socket?this.scene.worldToLocal(socket):null;
 }
 shotSocket(id,kind,direction,lane=0){
  const e=this.entries.get(id);if(!e)return null;
  const s3d=this.anchorSocket3D(e,{kind,name:kind==='bloom'?'head':'muzzle',direction,lane});
  if(s3d)return s3d;
  const sprite=e.ghostKind===kind?e.ghost:e.sprite;
  const socket=(kind==='bloom'?this.fireworkPose.socket(sprite):null)??this.mouthPose.socket(e,kind,direction,undefined,lane);
  return socket?this.scene.worldToLocal(socket):null;
 }
 cactusSocket(id,release=false){
  const e=this.entries.get(id);if(!e)return null;
  const s3d=this.anchorSocket3D(e,{kind:CACTUS,name:'muzzle'});
  if(s3d)return s3d;
  const sprite=e?.ghostKind===CACTUS?e.ghost:e?.data?.kind===CACTUS?e.sprite:null;
  return sprite?this.scene.worldToLocal(sprite.localToWorld(cactusMuzzle(sprite,release))):null;
 }
 atlasSocket(id,kind,x,y){
  const e=this.entries.get(id);if(!e)return null;
  const s3d=this.anchorSocket3D(e,{kind,name:'muzzle'});
  if(s3d)return s3d;
  const sprite=e?.ghostKind===kind?e.ghost:e?.data?.kind===kind?e.sprite:null;
  return sprite?.visible?this.scene.worldToLocal(sprite.localToWorld(new T.Vector3(x/240-.5,1-y/136,0))):null;
 }
 melonSocket(id,kind){return this.atlasSocket(id,kind,...MELON_RELEASE_PIXEL[kind]);}
 socket(id,name='mouth'){
  const e=this.entries.get(id);if(!e)return null;
  const kind=e.ghostKind||e.data?.kind;
  const s3d=this.anchorSocket3D(e,{kind,name});
  if(s3d)return s3d;
  const sprite=e.ghost||e.sprite;e.root.updateWorldMatrix(true,true);const aimed=this.vinePose.socket(e)??this.fireworkPose.socket(sprite);if(aimed)return this.scene.worldToLocal(aimed);const muzzle=this.mouthSocket(id,kind);if(muzzle)return muzzle;
  if(name==='mouth'&&kind===CACTUS)return this.cactusSocket(id);
  const mouth=kind==='bloom'?[.45,.57]:[.365,.775];
  return this.scene.worldToLocal(sprite.localToWorld(new T.Vector3(...(name==='mouth'?mouth:[0,1]),0)));
 }
 sync(b,dt,visualTime,reduced){
  const perspective=b.soloArena||this.world.arena===SOLO_ARENA;
  const arenaHeight=perspective?ARENA_FLOOR+.018:.08;
  const cameraUp=perspective?new T.Vector3(0,1,0).applyQuaternion(this.world.camera.quaternion):null;
  const aimTargets=b.soloArena&&b.phase==='combat'?new Map(b.units.map(unit=>[unit.id,unit])):null;
  const hideEnemyPrep=Boolean(b.autoChess&&b.phase==='prep'&&b.playerTeam);
  const entities=[...b.plants,...b.zombies].filter(u=>!hideEnemyPrep||u.team===b.playerTeam);
  const shellJudgments=new Map();
  for(const unit of entities){
   const cast=unit.meleeCast;
   if(cast?.kind==='shell'&&cast.rite&&!cast.verdict)shellJudgments.set(cast.rite.id,b.time-cast.started);
  }
  const mouthShots=new Map();
  for(const shot of b.projectiles)if(shotPreparing(shot)&&shot.mouthPrimary!==false){if(!mouthShots.has(shot.source))mouthShots.set(shot.source,[]);mouthShots.get(shot.source).push(shot);}
  const neededPacks=new Set(entities.flatMap(u=>[u.kind??u.type,u.abilityId]));
  if(b.potatoClones?.length)neededPacks.add(POTATO_MINE);
  for(const kind of neededPacks)this.ensureCatalogPack(kind);
  for(const {data} of this.entries.values()){
   neededPacks.add(data?.kind??data?.type);neededPacks.add(data?.abilityId);
  }
  this.trimCatalog(neededPacks);
  const live=new Set();for(const entity of entities){
   const plant=entity.kind!==undefined;live.add(entity.id);let e=this.entries.get(entity.id);
   const timeStop=statusOf(entity,'timeStop',b.time);
   if(e&&timeStop){
    e.data=entity;e.stasisVisualTime??=visualTime;
    const {y}=e.root.position,lift=e.statusLift,shadowY=e.shadow.position.y,shadowOpacity=e.shadow.material.opacity;
    this.statusVfx.update(e,entity,b.time,e.stasisVisualTime,reduced,b.statuses.fieldKinds(entity));
    e.root.position.y=y;e.statusLift=lift;e.shadow.position.y=shadowY;e.shadow.material.opacity=shadowOpacity;
    this.statusVfx.fitFreeze(e,entity);
    continue;
   }
   if(!e){e=this.create(entity,plant);if(this.pendingSpawns?.delete(entity.id))e.spawnAge=0;}
   delete e.stasisVisualTime;
   e.data=entity;e.root.position.set(entity.x,arenaHeight,laneZ(entity.lane));this.mouthPose.hide(e);
   if(perspective)e.bars.quaternion.copy(this.world.camera.quaternion);
   const basic=entity.basicMelee;
   const basicPose=basicMeleePose(basic,b.time);
   const aimTarget=plant?aimTargets?.get(entity.autoAimTargetId):null;
   let aimDepth=perspective&&plant&&basicPose?basic.aimZ:0;
   if(!basicPose&&aimTarget?.hp>0){
    const dx=aimTarget.x-entity.x,dz=laneZ(aimTarget.lane)-laneZ(entity.lane);
    aimDepth=dz/Math.max(.1,Math.hypot(dx,dz));
   }
   if(plant)e.sprite.position.z=0;
   const pumpkinLocked=entity.finaleLock?.mark===PUMPKIN_VERDICT;
   const skillLocked=pumpkinLocked||SPIKE_VERDICTS.includes(entity.finaleLock?.mark);
   const movable=canMove(entity,b.time)&&!(entity.frozenUntil>b.time);
   if(!reduced&&canAttack(entity,b.time)&&!(entity.frozenUntil>b.time)&&(plant||entity.mode!=='walk'||movable))e.phase+=dt*1000;
   const windup=entity.mode==='chargeWindup'&&entity.charge;
   let clip=plant?PLANTS[entity.kind].clip:entity.type==='charger'?'charger-':'normal-';
   if(!plant){if(entity.type==='shield')clip='shield-';clip+=entity.mode==='bite'||windup?'bite':'walk';}
   const armorSwim=armoredDucky(entity.type);
   const zombieMelee=armorSwim||[CONE,BUCKET,DUCKY].includes(entity.type)?null:meleePose(entity,b.time);
   let oneShotFrame=null;
   const melee=entity.skill?.kind==='melee'?entity.skill:null;
   const meleePhase=melee?T.MathUtils.clamp((b.time-melee.start)/(melee.end-melee.start),0,1):null;
   const meleePlantAttack=melee&&MELEE_PLANTS[entity.abilityId]?.clips.attack;
   if(plant&&entity.kind===entity.abilityId&&this.meta[meleePlantAttack]){
    clip=meleePlantAttack;
    oneShotFrame=meleePhase;
   }
   const almanac=ALMANAC_PLANTS[entity.kind]??ALMANAC_ZOMBIES[entity.type];
   const reservePlant=RESERVE_PLANTS[entity.kind]??ALMANAC_PLANTS[entity.kind];
   const reserveZombie=RESERVE_ZOMBIES[entity.type]??ALMANAC_ZOMBIES[entity.type];
   const reserve=reservePlant??reserveZombie;
   const choreography=entity.type===DOLPHIN_RIDER?riderPose(entity,b.time):entity.type===DANCE_KING?kingPose(entity,b.time):
    entity.type===SNORKEL?snorkelPose(entity,b.time):entity.type===JACK?jackPose(entity,b.time):
    entity.type===FLAG?flagPose(entity,b.time):entity.type===CONE?conePose(entity,b.time):entity.type===BUCKET?bucketPose(entity,b.time):
    entity.type===DUCKY?duckyPose(entity,b.time):armorSwim?armoredDuckPose(entity,b.time):null;
   e.kingSalute.value=choreography?.salute??0;
   e.duckClip.value=(entity.type===DUCKY||armorSwim)&&choreography?1:0;
   if(e.jackProp)e.jackProp.value=entity.jackCast?1:0;
   const reserveAge=b.time-(entity.reserveActionAt??-Infinity);
   const cabbageCast=entity.skill?.kind===CABBAGE?entity.skill:null;
   const cabbageFrame=cabbageCast?cabbageActorFrame(cabbageCast,b.time-cabbageCast.start):
    entity.abilityId===CABBAGE&&reserveAge>=0&&reserveAge<CABBAGE_THROW+.22?
     reserveAge<CABBAGE_THROW?.56*reserveAge/CABBAGE_THROW:.56+.44*(reserveAge-CABBAGE_THROW)/.22:null;
   const melonCast=MELON_PLANTS.includes(entity.skill?.kind)?entity.skill:null;
   const melonPose=melonCast?melonActorPose(melonCast,b.time-melonCast.start):null;
   const melonKind=melonCast?.kind??(MELON_PLANTS.includes(entity.abilityId)?entity.abilityId:null);
   const plantAtlas=ALMANAC_PLANTS[entity.abilityId]?.clips.attack;
   const actionAtlas=this.meta[plantAtlas];
   const melonFrame=melonPose?melonPose.frame:melonKind?melonThrowFrame(reserveAge,MELON_THROW_TIME,MELON_THROW_TIME,MELON_RECOVERY):null;
   const garlicCast=entity.garlicCastId===undefined?null:b.garlicCasts?.find(c=>c.id===entity.garlicCastId);
   const garlicPose=garlicCast?garlicActorPose(garlicCast,b.time-garlicCast.start):null;
   const garlicClip=plantKey(GARLIC,'attack');
   const cobCast=entity.skill?.kind===COB?entity.skill:null;
   const cobRelease=cobCast?COB_STARS[cobCast.star-1].release:0;
   const cobAge=cobCast?b.time-cobCast.start:-1;
   const cobUp=cobRelease-.62;
   const cobFrame=cobAge>=cobUp&&cobAge<cobRelease+.46?
    cobAge<cobRelease?3+25*(cobAge-cobUp)/.62:28+16*(cobAge-cobRelease)/.46:null;
   const plantFrame=melonFrame??cobFrame;
   if(reserve&&(!plant||entity.abilityId===entity.kind)){
    const cast=entity.bungeeCast??entity.reserveCast??entity.almanacCast;
    const specialCast=cast?.kind==='classic-imitater'||cast?.kind==='classic-bungee-zombie';
    const duration=cast&&(!almanac||specialCast)?cast.until-cast.started:
     Math.min(entity.interval,(this.meta[reserve.clips.attack]?.totalMs??0)/1000);
    if(!melonKind&&entity.abilityId!==COB&&entity.abilityId!==CABBAGE&&reserveAge>=0&&reserveAge<duration){
     clip=reserve.clips.attack;
     oneShotFrame=reserveAge/duration;
     if(cast?.kind==='classic-squash')e.root.position.x=T.MathUtils.lerp(entity.x,cast.x,oneShotFrame);
     if(cast?.kind==='classic-bungee-zombie'){
      e.root.position.x=T.MathUtils.lerp(entity.x,cast.x,oneShotFrame);
      e.root.position.y+=1-oneShotFrame;
      if(oneShotFrame<.32){clip=reserve.clips.walk;oneShotFrame/=.32;}
      else oneShotFrame=(oneShotFrame-.32)/.68;
     }
    }else clip=!plant&&entity.mode==='walk'&&movable?reserve.clips.walk:reserve.clips.idle;
    if(almanac&&['almanacTunnel','almanacPogo','almanacRetreat'].includes(entity.knockFlight?.kind)){
     clip=reserve.clips.walk;
     oneShotFrame=T.MathUtils.clamp((b.time-entity.knockFlight.started)/(entity.knockFlight.until-entity.knockFlight.started),0,1);
    }
   }
   if(plantFrame!==null&&plant&&entity.kind===entity.abilityId&&actionAtlas){
    clip=plantAtlas;
    oneShotFrame=atlasFrameProgress(actionAtlas,plantFrame);
   }
   if(cabbageFrame!==null&&plant&&entity.kind===CABBAGE&&this.meta[reserve?.clips.attack]){
    clip=reserve.clips.attack;oneShotFrame=cabbageFrame;
   }
   const yetiCast=entity.type===YETI?entity.yetiCast:null;
   const yetiAge=yetiCast?b.time-yetiCast.start:null;
   const yetiBeat=yetiCast?yetiSpriteBeat(yetiCast,yetiAge??0):null;
   const yetiClip=yetiBeat&&ALMANAC_ZOMBIES[YETI].clips[yetiBeat.action];
   if(yetiClip&&this.meta[yetiClip]){clip=yetiClip;oneShotFrame=yetiBeat.frame;}
   const excavating=entity.type===DIGGER?diggerPose(entity,b.time):null;
   const digClip=excavating&&diggerClip(excavating.clip);
   if(this.meta[digClip]){
    clip=digClip;
    oneShotFrame=excavating.frame??null;
   }
   const action=choreography?.action&&reserveZombie?.clips[choreography.action];
   if(action&&this.meta[action]){clip=action;oneShotFrame=choreography.frame??null;}
   if(entity.type===CONE||entity.type===BUCKET){
    if(!choreography&&entity.mode==='bite')clip=reserveZombie.clips.attack;
    if(choreography||entity.shield<=0)clip=choreography?.action==='attack'||entity.mode==='bite'?'normal-bite':'normal-walk';
   }
   if(entity.type===DUCKY&&!choreography&&entity.mode==='bite')clip=reserveZombie.clips.attack;
   if(armorSwim){
    const swimming=choreography?.action??(entity.mode==='bite'?'attack':entity.mode==='walk'&&movable?'walk':'idle');
    clip=choreography||entity.shield<=0?bareDuckyClip(swimming):reserveZombie.clips[swimming];
    if(choreography)oneShotFrame=choreography.frame??null;
   }
   if(entity.almanacFlying&&!(entity.groundedUntil>b.time))e.root.position.y+=.32;
   let pending=mouthShots.get(entity.id);
   const offense=entity.skill?.offense?entity.skill:null,offenseAge=offense?b.time-offense.start:0;
   const chargeMouth=offense&&offenseMouth(offense,offenseAge);
   if(chargeMouth)pending=[chargeMouth];
   const offenseMotion=offense&&offensePose(offense,offenseAge);
   const offenseClip=offenseMotion&&(offense.kind===SCAREDY?plantKey(offense.kind,offenseMotion.hide?'hide':'attack'):PLANTS[offense.kind]?.clips?.attack);
   const economy=entity.skill?.economyPlant?entity.skill:null;
   const economyMotion=economy&&economyPose(economy,b.time-economy.start);
   const special=entity.skill?.specialPlant?entity.skill:null;
   const specialMotion=special&&specialPose(special,b.time-special.start);
   const specialClip=specialMotion&&(special.kind===ICE?PLANTS[ICE].clip:
    PLANTS[special.kind]?.clips?.attack??plantKey(special.kind,'attack'));
   const economyClip=economyMotion&&(PLANTS[economy.kind]?.clips?.attack??plantKey(economy.kind,'attack'));
   if(entity.skill?.kind===GATLING&&entity.skill.mode==='field'){
    const field=b.gatlingFields?.find(zone=>zone.id===entity.skill.fieldId);
    const firing=field?.rounds.findLast(round=>round.start<=b.time&&b.time<round.start+.075);
    if(firing)pending=[{direction:entity.direction,lane:entity.lane,startLane:entity.lane,mouthFrom:firing.start-.025,mouthUntil:firing.start+.075}];
   }
   const ageSinceRelease=releaseAge(entity,b.time);
   const faceClip=hasClosedEyes(entity.abilityId)&&(pending?.length||ageSinceRelease<eyeDuration(entity)||entity.skill?.kind==='frost')?
    plantKey(entity.abilityId,'battle-attack'):null;
   const bioCast=entity.skill?.kind===BLOOM?entity.skill:null;
   const bioAge=bioCast?b.time-bioCast.start:0;
   const bloomPose=bioCast?bloomAttackPose(bioCast,bioAge,reduced):null;
   const bloomFrame=bloomPose?.frame;
   const cactusFrame=entity.abilityId===CACTUS&&this.meta[CACTUS_ATTACK]?cactusAttackFrame(entity,b.time):null;
   const completed=plant&&COMPLETED_PLANT_HEIGHTS[entity.kind];
   if(completed){
    const idleClip=plantKey(entity.kind,'idle');
    if((hasClosedEyes(entity.kind)||entity.kind===BLOOM&&entity.star!==3)&&this.meta[idleClip])clip=idleClip;
    const age=b.time-(CLASSIC_PLANTS[entity.kind]?entity.classicActionAt??-Infinity:Math.max(e.attackAt,entity.mouthAttackAt??-Infinity));
    const attack=entity.abilityId===entity.nativeAbility&&age>=0;
    const attackClip=this.meta[plantKey(entity.kind,'battle-attack')]?plantKey(entity.kind,'battle-attack'):plantKey(entity.kind,'attack');
    const duration=Math.min(.001*(this.meta[attackClip]?.totalMs??0),entity.interval||Infinity);
    const customPose=entity.skill?.kind==='frost'||entity.frostSpray||entity.skill?.kind==='nut'||
     entity.kind==='bloom';
    if(entity.classicHiding&&this.meta[plantKey(entity.kind,'hide')])clip=plantKey(entity.kind,'hide');
    else if(attack&&age<duration&&!customPose){
     clip=attackClip;
     oneShotFrame=age/duration;
    }
   }
   if(entity.kind===GARLIC&&garlicPose&&this.meta[garlicClip]){
    clip=garlicClip;oneShotFrame=garlicPose.frame;
   }
   if(offenseMotion?.frame!==undefined&&entity.kind===offense.kind&&this.meta[offenseClip]){
    clip=offenseClip;oneShotFrame=offenseMotion.frame;
   }
   if(specialMotion&&entity.kind===special.kind&&this.meta[specialClip]){clip=specialClip;oneShotFrame=specialMotion.frame;}
   const hypnoAge=b.time-(entity.reserveCharm?.attackAt??-Infinity);
   const hypnoClip=reserveZombie?.clips.attack??'normal-bite';
   if(hypnoAge>=0&&hypnoAge<.32&&this.meta[hypnoClip]){
    clip=hypnoClip;oneShotFrame=.56+hypnoAge/.32*.43;
   }
   if(entity.kind===economy?.kind&&this.meta[economyClip]){
    clip=economyClip;oneShotFrame=economyMotion.frame;
   }
   if(!plant&&entity.knockFlight?.kind==='garlicFlee'){
    const walk=reserveZombie?.clips.walk??'normal-walk';
    if(this.meta[walk]){clip=walk;oneShotFrame=(b.time-entity.knockFlight.started)*2.6%1;}
   }
   if(entity.kind===CACTUS&&cactusFrame!==null){clip=CACTUS_ATTACK;oneShotFrame=cactusFrame/CACTUS_FRAMES;}
   if(entity.kind===entity.abilityId&&faceClip&&this.meta[faceClip]){clip=faceClip;oneShotFrame=0;}
   if(entity.kind===BLOOM&&bloomFrame!=null&&this.meta[BLOOM_ATTACK]){
    clip=BLOOM_ATTACK;oneShotFrame=(bloomFrame+.5)/this.meta[clip].frameCount;
   }
   if(entity.type===MIRE_ZOMBIE&&this.meta[MIRE_CLIPS[0]]){
    const cast=entity.mireCast,attackAge=b.time-(entity.mireAttackAt??e.attackAt),attacking=attackAge<entity.interval;
    clip=cast||attacking?MIRE_CLIPS[1]:entity.mode==='walk'?MIRE_CLIPS[2]:MIRE_CLIPS[0];
    if(cast)oneShotFrame=Math.min(.34,Math.max(0,(b.time-cast.start)/(cast.dropAt-cast.start)*.34));
    else if(attacking)oneShotFrame=Math.max(0,attackAge/entity.interval);
   }
   if(entity.type===NEWSPAPER_ZOMBIE&&this.meta[NEWS_CLIPS[0]]){
    const attackAge=b.time-(entity.newsAttackAt??e.attackAt),tear=entity.newsTear;
    if(tear){
     clip=NEWS_CLIPS[4];
     oneShotFrame=T.MathUtils.clamp((b.time-tear.start)/(tear.end-tear.start),0,1);
    }else if(attackAge<.72){
     clip=NEWS_CLIPS[entity.newsTorn?6:2];
     oneShotFrame=T.MathUtils.clamp(attackAge/.72,0,1);
    }else clip=NEWS_CLIPS[entity.newsTorn?5:entity.mode==='walk'?1:0];
   }
   const pole=entity.poleCast;
   let poleLean=0,poleShift=0;
   if(entity.type===POLE_ZOMBIE&&this.meta[POLE_WALK]){
    const age=b.time-(entity.poleAttackAt??e.attackAt);
    if(pole?.mode===5&&b.time<pole.launchAt+.38){
     const {draw,swing,follow}=swordThrowPose(pole,b.time);
     clip=POLE_WALK;
     oneShotFrame=.08;
     poleLean=pole.launched?-.56*follow:1.14*draw*(1-swing)-.56*swing;
     poleShift=pole.launched?.17*follow:-.13*draw*(1-swing)+.17*swing;
    }else if(pole&&!pole.launched){
     const progress=poleProgress(b.time,pole.start,pole.launchAt);
     clip=POLE_ATTACK;
     oneShotFrame=.14+progress*.42;
     poleLean=(pole.mode===4?.31:.18)*progress;
    }else if(pole?.mode===3){
     clip=POLE_ATTACK;
     oneShotFrame=.52;
     poleLean=pole.caught?.49*Math.sin(Math.PI*poleProgress(b.time,pole.catchAt,pole.end)):-.24;
    }else if(pole&&b.time-pole.launchAt<.25){
     const release=poleProgress(b.time,pole.launchAt,pole.launchAt+.25);
     clip=POLE_ATTACK;
     oneShotFrame=.56+release*.37;
     poleLean=-.29*(1-release);
    }else if(age<.8){
     clip=POLE_ATTACK;
     oneShotFrame=poleProgress(age,0,.8);
    }else{
     clip=POLE_WALK;
     if(entity.mode!=='walk'||pole||!movable||entity.speed===0)oneShotFrame=.08;
    }
   }
   if(entity.type===RED_ZOMBIE&&this.meta[RED_CLIPS[0]]){
    const attack=entity.redFlash?.start??entity.redAttackAt??-Infinity;
    const age=b.time-attack;
    if(entity.redAscend){
     clip=RED_CLIPS[0];
     oneShotFrame=.18;
    }else if(age<.62){
     clip=RED_CLIPS[2];
     oneShotFrame=poleProgress(age,0,.62);
    }else clip=entity.mode==='walk'&&entity.speed>0?RED_CLIPS[1]:RED_CLIPS[0];
   }
   const battlePreview=BATTLE_PREVIEWS[entity.type];
   const imp=entity.impAction;
   const iceCar=entity.zomboniCast;
   const pixel=entity.pixelCast;
   if(battlePreview){
    const biteAge=b.time-(entity.impAttackAt??entity.pixelAttackAt??(entity.type==='shell'?e.attackAt:-Infinity));
    if(melee&&MELEE_ZOMBIES[entity.type]&&entity.abilityId===entity.nativeAbility){
     clip=battlePreview.attack;
     oneShotFrame=meleePhase;
    }else if(iceCar){
     clip=iceCar.phase==='settle'||iceCar.phase==='scoop'?battlePreview.idle:battlePreview.walk;
     oneShotFrame=iceCar.phase==='settle'?0:((b.time-iceCar.start)*(iceCar.phase==='rev'?8:5))%1;
    }else if(imp?.kind==='dash'){
     clip=battlePreview.walk;
     oneShotFrame=((b.time-imp.start)*6)%1;
    }else if(imp?.kind==='leap'||imp?.kind==='tear'){
     clip=battlePreview.attack;
     oneShotFrame=.07+.87*impProgress(b.time,imp.start,imp.end);
    }else if(pixel){
     const t=pixel.kind==='foil'?pixelProgress(b.time,pixel.tossAt-.24,pixel.tossAt+.24):
      pixel.progress??pixelProgress(b.time,pixel.start,pixel.end);
     clip=t>.55?battlePreview.attack:battlePreview.idle;
     oneShotFrame=t>.55?(t-.55)/.45:.15+t*.3;
    }else if(battlePreview.attack&&entity.abilityId==='bite'&&biteAge<(entity.type===PIXEL_ZOMBIE?.56:entity.interval)){
     clip=battlePreview.attack;
     oneShotFrame=Math.max(0,biteAge/(entity.type===PIXEL_ZOMBIE?.56:entity.interval));
    }else clip=entity.mode==='walk'&&movable?battlePreview.walk:battlePreview.idle;
   }
   const woodland=entity.skill?.kind===WOODLAND_MUSHROOM?entity.skill:null;
   const woodlandBasic=entity.abilityId===WOODLAND_MUSHROOM?entity.woodlandBasic:undefined;
   const bladePose=woodlandActorPose(woodland,woodlandBasic,b.time);
   const umber=entity.skill?.kind===UMBER_MUSHROOM?entity.skill:null;
   const vine=entity.skill?.kind===SNAPPING_VINE?entity.skill:null;
   const doom=entity.skill?.kind===DOOM_SHROOM?entity.skill:null;
   const doomPose=doom?.star?doomBodyPose(doom,b.time-doom.start):null;
   const atlasSkill=doom??woodland??umber??vine??(woodlandBasic&&{kind:WOODLAND_MUSHROOM,direction:woodlandBasic.direction});
   const attackClip=doom?DOOM_ATTACK:vine?VINE_ATTACK:umber?UMBER_ATTACK:WOODLAND_ATTACK;
   const attackPhase=doom?(doomPose?.frame??(doom.phase!=='charge'?.96:T.MathUtils.clamp((b.time-doom.start)/(doom.until-doom.start),0,.93))):
    vine?vineAttackProgress(vine,b.time):umber?umberAttackProgress(umber,b.time):bladePose?.frame??woodlandAttackProgress(woodland,b.time);
   const attackingWithAtlas=attackPhase!==null&&entity.kind===atlasSkill.kind&&!!this.meta[attackClip];
   if(attackingWithAtlas)clip=attackClip;
   if(zombieMelee){clip=zombieMelee.clip;oneShotFrame=zombieMelee.frame;}
   const rosterPose=finalRosterPose(entity,b.time);
   const emptyLadder=entity.type===LADDER&&entity.shield<=0&&!entity.knockFlight;
   const bareLadder=rosterPose?.action==='attack'||entity.mode==='bite'?'normal-bite':'normal-walk';
   if(emptyLadder)clip=bareLadder;
   const rosterAtlas=rosterPose&&(emptyLadder?bareLadder:reserveZombie?.clips[rosterPose.action]??battlePreview?.[rosterPose.action]);
   if(rosterAtlas&&this.meta[rosterAtlas]){clip=rosterAtlas;oneShotFrame=rosterPose.step;}
   if(entity.pogoCast&&almanac&&this.meta[almanac.clips.walk]){
    clip=almanac.clips.walk;oneShotFrame=null;
    e.sprite.position.z=0;
   }
   if(e.balloonMask){
    e.balloonMask.value=entity.balloonCast||!entity.almanacFlying?1:0;
    e.sprite.position.z=0;
    if(entity.balloonCast&&almanac&&this.meta[almanac.clips.idle]){
     clip=almanac.clips.idle;oneShotFrame=null;
    }
   }
   if(basicPose){
    const key=entity.kind??entity.type;
    const customZombieClip=key===NEWSPAPER_ZOMBIE?NEWS_CLIPS[entity.newsTorn?6:2]:
      key===DIGGER&&entity.diggerPickLost?diggerClip('bare-attack'):BASIC_ZOMBIE_CLIPS[key];
    const unarmored=emptyLadder||([CONE,BUCKET].includes(key)&&entity.shield<=0);
    const clips=plant?[BASIC_PLANT_CLIPS[key],MELEE_PLANTS[key]?.clips.attack,reservePlant?.clips.attack,plantKey(key,'attack')]:
      [unarmored?'normal-bite':customZombieClip,battlePreview?.attack,reserveZombie?.clips.attack,clip];
    const basicClip=clips.find(name=>name&&this.meta[name]);
    if(basicClip){clip=basicClip;oneShotFrame=basicPose.frame;}
   }
   const stage=completed&&clip.startsWith('completed-')&&this.meta[clip];
   e.sprite.visible=!!this.meta[clip];
   if(!this.meta[clip])clip='bloom';
   const holding=entity.skill?.kind==='frost'||(entity.abilityId==='frost'&&entity.star===4&&!!entity.frostSpray);
   const giant=footprintRadius(entity)>0;
   const h=e.height=giant?3.05:plant?(completed?completed*plantScale(entity.kind):reservePlant?.height??(entity.kind===POTATO_MINE?.72:1)):(almanac?.height??battlePreview?.height??(entity.type===RED_ZOMBIE?1.24:1.1));
   const info=this.meta[clip]??{width:1,height:1},alignedScale=info.battleBodyHeight?h/info.battleBodyHeight:null;
   const spriteHeight=alignedScale?info.height*alignedScale:stage?stagedHeight(entity.kind,stage):almanac?info.height*almanacScale(h):reservePlant&&this.meta[reservePlant.clips.idle]?
    Math.min(2.6,h*info.height/this.meta[reservePlant.clips.idle].height):h;
   const titanUnit=entity.type==='classic-gargantuar'||entity.type==='classic-dr-zomboss';
   const heavyUnit=entity.type===YETI||entity.type==='classic-catapult-zombie'||entity.type===ZOMBONI_ZOMBIE;
   const barTop=Math.max(h,e.model3d?.height??0)*(1+((entity.star||1)-1)*.065);
   e.bars.position.y=giant?h+.18:Math.max(plant?1.08:1.25,barTop+.18);e.level.position.y=e.bars.position.y+.18;
   e.shadow.scale.set(
    giant?2.8:entity.type==='classic-dr-zomboss'?2.15:entity.type==='classic-gargantuar'?1.95:heavyUnit?1.52:1,
    giant?2.1:entity.type==='classic-dr-zomboss'?1.18:entity.type==='classic-gargantuar'?1.08:heavyUnit?.84:.55,1
   );
   if(e.spawnAge!==undefined){
    e.spawnAge+=dt;
    const dur=titanUnit?.46:heavyUnit?.36:.26;
    if(e.spawnAge>=dur)delete e.spawnAge;
    else if(!reduced){
     const t=e.spawnAge/dur;
     if(titanUnit||heavyUnit){
      const drop=t<.42?(1-t/.42)**2*(titanUnit?.92:.52):0;
      const slam=t>=.42?Math.sin((t-.42)/.58*Math.PI):0;
      e.root.position.y+=drop;
      e.spawnSquash=1-slam*(titanUnit?.22:.14);
     }else{
      const bounce=Math.sin(t*Math.PI);
      e.spawnSquash=.76+.24*t+bounce*.14;
     }
    }
   }else delete e.spawnSquash;
   const recoil=!melonKind&&!holding&&!reduced&&!stage&&b.time-e.attackAt<.15?Math.sin((b.time-e.attackAt)/.15*Math.PI)*.08:0;const sq=e.spawnSquash??1,sqX=1/Math.sqrt(Math.max(.5,sq));const clipMeta=this.meta[clip]??{width:1,height:1,totalMs:1000};e.sprite.scale.set(spriteHeight*clipMeta.width/Math.max(1,clipMeta.height)*(1-recoil)*sqX,spriteHeight*(1+recoil)*sq,1);e.sprite.quaternion.copy(this.world.camera.quaternion);
   const direction=basicPose?basic.direction:entity.direction;
   const facing=plant?(attackingWithAtlas?atlasSkill.direction:direction??1):-(direction??-1);
   if(aimDepth)aimPlantSprite(e.sprite,facing,aimDepth);
   let footPadding=0;
   e.sprite.position.y=0;
   if(alignedScale)footPadding=info.battleBottom*alignedScale;
   else if(stage)footPadding=30*plantScale(entity.kind);
   else if(almanac){
    footPadding=30*almanacScale(h);
    e.sprite.position.y=-(excavating?.depth??0);
   }else if(RESERVE_ATTACK_BOT_PAD[clip]){
    const pad=clip==='particle-classic-grave-buster-attack'?RESERVE_ATTACK_BOT_PAD[clip]*(1-T.MathUtils.clamp(oneShotFrame??0,0,1)):RESERVE_ATTACK_BOT_PAD[clip];
    footPadding=pad*spriteHeight/info.height;
   }else if(reserveZombie&&entity.reserveSubmerged&&movable){e.sprite.position.y=-.15;e.sprite.scale.y*=.82;}
   else if(!reduced&&!plant&&entity.type!==ZOMBONI_ZOMBIE&&entity.mode==='walk'&&movable&&!pole)e.sprite.position.y=Math.sin(e.phase*.015)*.035;
   // Subtract atlas padding along the billboard itself so its visible feet meet the floor.
   if(perspective){
    e.sprite.position.z=0;
    e.sprite.translateY(-footPadding*e.sprite.scale.y/spriteHeight);
   }else e.sprite.position.y-=footPadding;
   e.sprite.scale.x*=facing;
   const animationPhase=!plant&&entity.mode==='bite'?e.phase*clipMeta.totalMs/(1000*(entity.interval||1)):entity.mode==='charge'?e.phase*2.5:e.phase;
   const clipTime=oneShotFrame!==null?(reduced&&!basicPose&&cabbageFrame===null&&!melonKind&&!garlicPose&&!cobCast&&!excavating&&!zombieMelee&&!rosterPose&&!specialMotion&&!offenseMotion&&!economyMotion&&!armorSwim&&![CONE,BUCKET,DUCKY].includes(entity.type)&&clip!==CACTUS_ATTACK&&clip!==faceClip&&bloomPose===null?.32:oneShotFrame)*clipMeta.totalMs:
    attackingWithAtlas?(reduced?.53:attackPhase)*clipMeta.totalMs:windup?clipMeta.totalMs*.5:holding||reduced?0:animationPhase;
   this.frame(e.sprite,clip,clipTime,attackingWithAtlas||oneShotFrame!==null);
   if(windup||entity.manaWindup){
    const preparation=entity.manaWindup;
    const progress=T.MathUtils.clamp(preparation?(b.time-preparation.start)/(preparation.end-preparation.start):
      1-(windup.startsAt-b.time)/windup.windup,0,1);
    const crouch=reduced?.8:T.MathUtils.smoothstep(progress,0,.65);
    const cameraDirection=this.world.mirrored?-entity.direction:entity.direction;
    e.sprite.scale.x*=1+crouch*.13;e.sprite.scale.y*=1-crouch*(preparation?.16:.28);
    e.sprite.position.x=-entity.direction*h*(preparation?.065:.12)*crouch;
    e.sprite.rotateZ(cameraDirection*crouch*(preparation?.13:.23));
   }else{
    e.sprite.position.x=0;
    if(entity.mode==='charge')e.sprite.rotateZ((this.world.mirrored?entity.direction:-entity.direction)*.23);
   }
   if(excavating?.lean){
    const turn=this.world.mirrored?-entity.direction:entity.direction;
    e.sprite.rotateZ(turn*excavating.lean*(reduced?.60:1));
    e.sprite.scale.y*=1-excavating.crouch;
   }
   if(zombieMelee)applyMeleePose(e,entity,zombieMelee,b.time,this.world.mirrored,reduced);
   if(rosterPose){
    const strength=reduced?.65:1,dir=(this.world.mirrored?-1:1)*(entity.direction??-1);
    e.sprite.position.x+=rosterPose.x*strength;
    e.sprite.position.y+=rosterPose.lift*strength;
    squashStretch(e.sprite,1+(rosterPose.stretch-1)*strength,Boolean(almanac));
    e.sprite.rotateZ(-dir*rosterPose.tilt*strength);
   }
   const contact=e.meleeContact;
   if(contact&&b.time-contact.at<.24){
    const t=(b.time-contact.at)/.24;
    e.sprite.rotateZ((this.world.mirrored?-1:1)*contact.direction*Math.sin(t*19)*(1-t)*(reduced?.045:.19));
    e.sprite.position.x+=contact.direction*.086*Math.sin(t*Math.PI);
    if(contact.pose==='shellCrush')e.sprite.position.y+=Math.sin(t*Math.PI)*(reduced?.05:.26);
   }
   const gravity=shellJudgments.get(entity.finaleLock?.rite);
   if(gravity!==undefined){
    const s=SHELL_STARS[4],load=T.MathUtils.smoothstep(gravity,.93,s.land-.085)*
     (1-T.MathUtils.smoothstep(gravity,s.land,s.land+.40));
    e.sprite.scale.y*=1-load*(reduced?.12:.31);
    e.sprite.scale.x*=1+load*.11;
    e.sprite.rotateZ(Math.sin(entity.id*2.3)*load*.22);
   }
   if(poleLean)e.sprite.rotateZ(entity.direction*poleLean*(reduced?.6:1));
   if(poleShift)e.sprite.position.x+=entity.direction*poleShift*(reduced?.6:1);
   if(entity.redFlash&&!reduced){
    const age=b.time-entity.redFlash.start;
    const lunge=T.MathUtils.smoothstep(age,.03,.15)*(1-T.MathUtils.smoothstep(age,.17,.30));
    e.sprite.position.x+=entity.direction*.48*lunge;
    e.sprite.rotateZ(-entity.direction*.23*lunge);
   }
   const crushAge=b.time-(entity.zomboniCrushAt??e.crushedAt??-Infinity);
   if(!reduced&&crushAge>=0&&crushAge<CRUSH_RECOIL){
    const press=Math.sin(Math.PI*crushAge/CRUSH_RECOIL);
    if(plant){e.sprite.scale.y*=1-.55*press;e.sprite.scale.x*=1+.17*press;}
    if(entity.type===ZOMBONI_ZOMBIE){
     const facing=this.world.mirrored?-entity.direction:entity.direction;
     e.sprite.rotateZ(-.12*facing*press);
    }
   }
   if(iceCar&&!reduced){
    const t=zomboniProgress(iceCar,b.time);
    const direction=entity.direction;
    if(iceCar.phase==='rev'){
     const steer=zomboniBroadside(iceCar,b.time);
     e.sprite.position.x+=Math.sin(b.time*68)*.042;
     e.sprite.position.y+=Math.sin(b.time*47)*.042;
     e.sprite.rotateY(1.10*steer);
     e.sprite.rotateZ(direction*(.07+Math.sin(b.time*54)*.06)+.63*steer);
     e.sprite.scale.x*=1+Math.abs(steer)*.42;
    }else if(iceCar.phase==='rush'){
     const drift=entity.star===5?zomboniBroadside(iceCar,b.time):0;
     e.sprite.rotateY(1.10*drift);
     e.sprite.rotateZ(-direction*.10+.63*drift);
     e.sprite.scale.x*=1.10+Math.abs(drift)*.45;
    }else if(iceCar.phase==='brake'){
     const slide=zomboniBroadside(iceCar,b.time);
     e.sprite.rotateY(1.20*slide);
     e.sprite.rotateZ(direction*.22*(1-t)+.61*slide);
     e.sprite.position.x+=direction*.18*Math.sin(t*Math.PI);
    }else if(iceCar.phase==='scoop'){
     const lift=Math.sin(t*Math.PI);
     e.sprite.position.x+=direction*.27*lift;
     e.sprite.rotateZ(direction*.24*lift);
    }
   }
   const enchant=entity.abilityId!==entity.nativeAbility&&PLANTS[entity.abilityId]?entity.abilityId:null;
   if(e.ghostKind!==enchant){
    if(e.ghost){this.mouthPose.remove(e,e.ghost);e.mount.remove(e.ghost);e.ghost.geometry.dispose();e.ghost.material.dispose();if(e.ghost.firework){const h=e.ghost.firework.head;e.root.remove(h);h.geometry.dispose();h.material.dispose();}e.ghost=null;}
    if(e.ghost3d){disposeHologram3D(e.ghost3d);e.ghost3d=null;}
    if(enchant){
     if(this.meta[PLANTS[enchant].clip]){
      e.ghost=this.plane(PLANTS[enchant].clip,.83);e.ghost.material.opacity=0;e.ghost.material.colorWrite=false;e.ghost.material.depthWrite=false;e.ghost.material.toneMapped=false;e.ghost.position.set(-(entity.direction??1)*.18,.62,-.03);e.ghost.renderOrder=3;e.mount.add(e.ghost);
     }
     e.ghost3d=makeHologram3D(enchant,entity);
     e.mount.add(e.ghost3d.root);
    }
    e.ghostKind=enchant;
   }
   if(e.ghost){
    const skillAttack=attackPhase!==null&&enchant===atlasSkill.kind&&!!this.meta[attackClip];
    const meleeAttack=this.meta[meleePlantAttack];
    const phase=skillAttack?attackPhase:meleeAttack?meleePhase:null;
    const clip=skillAttack?attackClip:meleeAttack?meleePlantAttack:PLANTS[enchant].clip;
    e.ghost.quaternion.copy(this.world.camera.quaternion);
    e.ghost.scale.x=Math.abs(e.ghost.scale.x)*(skillAttack?atlasSkill.direction:entity.direction??1);
    this.frame(e.ghost,clip,phase===null?(holding||reduced?0:e.phase):(reduced?.53:phase)*this.meta[clip].totalMs,phase!==null);
    if(SPECIAL_SPECS[enchant]||ECONOMY_PLANTS.includes(enchant)||(enchant!==PEA&&OFFENSE_PLANTS.includes(enchant))){
     const info=this.meta[specialClip]??this.meta[economyClip]??this.meta[offenseClip]??this.meta[clip];
     e.ghost.position.set(-entity.direction*.18,.62,-.03);
     e.ghost.scale.set(entity.direction*.83*info.width/info.height,.83,1);
    }
   }
   if(enchant===CACTUS&&cactusFrame!==null)this.frame(e.ghost,CACTUS_ATTACK,cactusFrame/CACTUS_FRAMES*this.meta[CACTUS_ATTACK].totalMs,true);
   const trioGhost=[THREEPEATER,...SKILL_PLANTS].includes(enchant)&&entity.skill?.kind===enchant;
   const aimClip=enchant&&(this.meta[faceClip]?faceClip:enchant===BLOOM&&entity.star!==3?(bloomFrame==null?BLOOM_IDLE:BLOOM_ATTACK):
    trioGhost?plantKey(enchant,b.time-(entity.classicActionAt??-Infinity)<.22?'battle-attack':'idle'):null);
   if(aimClip&&this.meta[aimClip]){
    const meta=this.meta[aimClip],scale=.83/COMPLETED_PLANT_HEIGHTS[enchant];
    e.ghost.scale.set(entity.direction*meta.width*scale,meta.height*scale,1);
    e.ghost.position.y=.62-30*scale;
    if(aimClip===BLOOM_IDLE)this.frame(e.ghost,aimClip,reduced?0:e.phase);
    else this.frame(e.ghost,aimClip,trioGhost?Math.min(meta.totalMs-1,Math.max(0,b.time-(entity.classicActionAt??b.time))*meta.totalMs/.22):
      ((bloomFrame??0)+.5)*meta.totalMs/meta.frameCount,true);
   }else if(e.ghost&&(hasClosedEyes(enchant)||enchant==='bloom')){
    const meta=this.meta[PLANTS[enchant].clip];
    e.ghost.scale.set(entity.direction*.83*meta.width/meta.height,.83,1);
    e.ghost.position.y=.62;
   }
   if(e.ghost&&aimDepth)aimPlantSprite(e.ghost,Math.sign(e.ghost.scale.x),aimDepth);
   const ratio=entity.repeaterExecution?0:Math.max(0,entity.hp/entity.maxHp);e.hp.scale.x=ratio;e.hp.position.x=-(1-ratio)*.36;
   const barrier=(entity.statuses??[]).reduce((sum,s)=>sum+(s.kind==='barrier'&&s.until>b.time?s.capacity??0:0),0);
   const guardHp=entity.shield??0,ward=entity.classicWard??0;
   e.shield.visible=guardHp+ward+barrier>0;
   if(e.shield.visible){
    const s=barrier>0?Math.min(1,barrier/entity.maxHp):guardHp>0?guardHp/entity.initialShield:ward/entity.classicWardMax;
    e.shield.scale.x=s;e.shield.position.x=-(1-s)*.36;
    e.shield.position.y=b.autoChess?-.078:-.053;
   }
   if(e.mpBar&&e.mpBack){
    const showMp=Boolean(b.autoChess&&entity.maxMp>0);
    e.mpBack.visible=showMp;
    e.mpBar.visible=showMp;
    if(showMp){
     const mpRatio=Math.max(0,Math.min(1,(entity.mp??0)/entity.maxMp));
     e.mpBar.scale.x=Math.max(.001,mpRatio);
     e.mpBar.position.x=-(1-mpRatio)*.36;
     e.mpBar.material.color.setHex(mpRatio>=1?0xffe87a:0x52e4ff);
    }
   }
   if(e.castRing){
    const casting=Boolean(b.autoChess&&(entity.manaWindup||entity.manaCastActive||isCastingSkill(entity)));
    const fullMp=Boolean(b.autoChess&&entity.maxMp>0&&(entity.mp??0)>=entity.maxMp);
    const recentInterrupt=e.interruptAt!==undefined&&b.time-e.interruptAt<.45;
    e.castRing.visible=casting||fullMp||recentInterrupt;
    if(e.castRing.visible){
     const pulse=reduced?1:1+Math.sin(visualTime*(casting?14:8))*.10;
     e.castRing.scale.setScalar(pulse*(titanUnit?1.65:heavyUnit?1.25:1));
     e.castRing.material.color.setHex(recentInterrupt?0xff5b5b:casting?0xffcb59:0x5ff0ff);
     e.castRing.material.opacity=recentInterrupt?.95:casting?.86:.68;
    }
   }
   const crowned=entity.star===5;
   e.aura.visible=plant&&entity.star>=2||crowned&&!reduced;
   e.aura.scale.setScalar(crowned?1.31:.8+entity.star*.15);
   e.aura.material.color.setHex(crowned?0xffcc7a:PLANTS[entity.kind]?.color??0xc4d1a0);
   e.aura.material.opacity=crowned?(reduced?.12:.12+Math.sin(visualTime*2.4+entity.id)*.038):reduced?.25:.23+Math.sin(visualTime*3+entity.id)*.08;
    this.setLabel(e,'★'.repeat(entity.star||1)+(entity.level>1?' Lv.'+entity.level:''),plant?'#f5dc93':'#b3e3e4');e.bars.scale.x=this.world.mirrored?-1:1;e.level.material.side=T.DoubleSide;
   if(plant){
    e.sprite.material.opacity=1;e.bars.visible=e.level.visible=true;
    if(e.sparks){e.sparks.visible=entity.star>=2&&!reduced;const n=entity.star*8;e.sparks.geometry.setDrawRange(0,n);const pos=e.sparks.geometry.attributes.position;for(let i=0;i<n;i++){const a=i/n*Math.PI*2+visualTime*(.5+entity.star*.15);pos.setXYZ(i,Math.cos(a)*(.4+entity.star*.025),.12+(i%7)/7*.75+Math.sin(a*2)*.07,Math.sin(a)*.32);}pos.needsUpdate=true;}
   }
    const skill=entity.skill,jumping=skill?.kind==='nut'&&skill.cells&&showsMeteorJump(entity,b.time);
    if(e.nutBody)e.nutBody.visible=false;
    if(jumping&&!reduced&&skill.age<1.45){
     const age=skill.age;
     e.sprite.scale.multiplyScalar(2);
     if(age<.65)e.sprite.rotation.z=Math.sin(age*45)*.06;
     else{
      const travel=Math.min(1,(age-.65)/.4);
      const lane=T.MathUtils.lerp(skill.startLane,skill.lane,travel);
      const lift=T.MathUtils.lerp(1.35,2.65,Math.min(1,lane/4));
      const fall=Math.max(0,(age-1.2)/.25);
     e.root.position.set(T.MathUtils.lerp(skill.startX,skill.x,travel),arenaHeight+lift*travel**1.4*(1-fall**2),laneZ(lane));
      e.sprite.rotateZ(age*22);e.bars.visible=e.level.visible=false;
     }
    }

   const dash=woodlandPosition(woodland,b.time)??umberPosition(umber,b.time);
   if(dash){
    e.root.position.set(dash.x,arenaHeight,laneZ(dash.lane));
    e.bars.visible=e.level.visible=false;
    if(!reduced&&woodland?.star===3){
     const {start,end}=woodland.motion;
     e.sprite.material.opacity=Math.max(.08,1-1.24*(b.time-start)/(end-start));
    }
    if(!reduced&&umber)e.sprite.material.opacity=.66;
   }else if(!plant){e.bars.visible=e.level.visible=true;e.sprite.material.opacity=1;}
   if(bloomPose){
    const livePose=enchant===BLOOM?e.ghost:e.sprite;
    if(livePose){
     // The completed atlas plants the stem 30 pixels above the bottom of the tile.
     if(livePose.userData.staged){
      const meta=this.meta[livePose.userData.spriteFrame.clip];
      livePose.position.y-=livePose.scale.y*(bloomPose.height-1)*30/meta.height;
     }
     livePose.scale.x*=bloomPose.width;
     livePose.scale.y*=bloomPose.height;
    }
   }
   if(enchant===WOODLAND_MUSHROOM)e.ghost.material.opacity=.38;
   if(bladePose){
    const overlay=enchant===WOODLAND_MUSHROOM,actor=overlay?e.ghost:e.sprite;
    if(overlay||entity.kind===WOODLAND_MUSHROOM){
     actor.scale.y*=bladePose.height;actor.scale.x*=1+(1-bladePose.height)*.26;
     actor.material.opacity*=bladePose.opacity;
     if(!reduced)actor.rotateZ((this.world.mirrored?1:-1)*(bladePose.direction??entity.direction)*bladePose.lean);
    }
   }
   const locked=entity.finaleLock?.mark==='woodlandExecution'&&b.units.find(u=>u.skill?.id===entity.finaleLock.rite)?.skill;
   if(locked){
    const s=WOODLAND_STARS[4],age=b.time-locked.start,clock=age<s.release?Math.min(s.hold,age):age;
    const tremor=clock<s.hunt?0:Math.sin(clock*42+entity.id*2.4)**4;
    e.stageRim.value=Math.max(e.stageRim.value,.42+tremor*.71);
    if(!reduced){e.sprite.position.x+=Math.cos(clock*32+entity.id)*tremor*.049;e.sprite.rotateZ(tremor*Math.sin(entity.id)*.073);}
   }
   if(doomPose){
    const actor=enchant===DOOM_SHROOM?e.ghost:e.sprite;
    const strength=reduced?.68:1,height=1+(doomPose.height-1)*strength;
    actor.position.y-=(doomPose.sink+.09*actor.scale.y*(height-1))*strength;
    actor.scale.x*=1+(doomPose.width-1)*strength;actor.scale.y*=height;
   }
   if(!e.model3d)this.fireworkPose.apply(e,entity,b.projectiles.find(s=>s.source===entity.id&&s.mode==='firework'),b.time,dt);
   this.statusVfx.update(e,entity,b.time,visualTime,reduced,b.statuses.fieldKinds(entity));
   const shade=woodlandShade(entity,b.time);
   const body=e.sprite.material;
   if(entity.finaleLock?.mark===ROSTER_VERDICT){
    const wave=e.rosterImpactAt===undefined?0:Math.max(0,1-(b.time-e.rosterImpactAt)/.26);
    e.stageRim.value=Math.max(e.stageRim.value,.35+wave*.63);
    if(!reduced&&wave>.02){
     e.sprite.rotateZ(wave*.105*Math.sin(13*(1-wave)+entity.id));
     e.sprite.position.y+=.11*wave*Math.sin((1-wave)*Math.PI);
    }
   }
   e.cactusTint.value=cactusWoundTint(entity.cactusWound,b.time);
   body.color.multiplyScalar(shade);
   e.meleeCrystal.value=entity.finaleLock?.mark==='bloomInfection'?5.20+Math.sin(visualTime*3+entity.id)*.088:0;
   if(contact&&b.time-contact.at<.24){
    const flash=1-(b.time-contact.at)/.24;
    if(contact.pose==='bloomInjection')e.meleeCrystal.value=5.37+flash*.37;
    if(contact.pose==='refract')e.meleeCrystal.value=.42*flash;
    if(contact.pose==='shellCrush'||contact.pose==='shellGravity')e.meleeCrystal.value=2+.44*flash;
    if(contact.pose==='stageBeat')e.stageRim.value=Math.max(e.stageRim.value,1.2+flash*.62);
   }
   if(entity.type===IMP_ZOMBIE&&entity.star===5)e.frenzyTint.value=Math.max(.86,e.frenzyTint.value);
   const ignited=doom&&doom.phase!=='charge';
   if(ignited)body.color.setRGB(.48,.045,.035);
   if(entity.repeaterExecution){
    body.color.setHex(0x252933);
    e.cactusTint.value=e.frenzyTint.value=0;
   }
   if(enchant===DOOM_SHROOM)e.ghost.material.color.setRGB(...(ignited?[.5,.055,.035]:[1,1,1]));
   if(doomPose){
    const heated=enchant===DOOM_SHROOM?e.ghost.material:body,energy=doomPose.energy;
    heated.color.lerp(new T.Color(0xfa5642),energy*.62);
   }
   const fog=shade===1;
   if(body.fog!==fog){body.fog=fog;body.needsUpdate=true;}
   const flight=entity.knockFlight;
   if(flight?.airborne&&!reduced){
    const progress=(b.time-flight.started)/(flight.until-flight.started);
    const roll=flight.kind==='umberThrow'?.98:.52;
    if(flight.kind==='zomboniKnock')e.sprite.rotateZ((Math.sign(flight.toX-flight.fromX)||1)*progress*Math.PI*1.7);
    else e.sprite.rotateZ(Math.sin(Math.PI*progress)*roll);
   }
   if(flight?.kind==='splitBeamPush'&&!reduced){
    const progress=T.MathUtils.clamp((b.time-flight.started)/(flight.until-flight.started),0,1);
    const direction=Math.sign(flight.toX-flight.fromX)*(this.world.mirrored?-1:1);
    e.sprite.rotateZ(-direction*(.065+.16*Math.sin(Math.PI*progress)));
   }
   if(e.dome){
    e.dome.visible=e.boundary.visible=Boolean(entity.shellUsed&&b.time<entity.shellUntil&&entity.shellCapacity>0);
    e.dome.material.opacity=.1+Math.sin(visualTime*5)*.04;
   }
   const depth=skillLocked||['sledVerdict','diggerVerdict'].includes(entity.finaleLock?.mark)?0:mireDepth(entity,b.time);
   const fullMire=entity.mireCast||entity.mireSink?.full;
   e.mireCut.value=depth;
   e.mireWaterline.value=fullMire&&depth>0?MIRE_WATERLINE:0;
   e.root.visible=depth<1&&!(entity.specialDepartedUntil>b.time);
   e.shadow.visible=depth<.25;
   if(entity.mireCast){
    e.root.position.x=entity.mireCast.x;
    e.root.position.z=laneZ(entity.mireCast.lane);
   }
   if(depth>0){
    if(fullMire){
     const q=e.sprite.quaternion;
     const top=e.sprite.position.y+e.sprite.scale.y*(1-2*(q.x*q.x+q.z*q.z));
     const travel=Math.max(0,e.root.position.y+top-MIRE_WATERLINE+.025);
     e.root.position.y-=travel*depth;
     if(!reduced&&entity.mireSink?.full){
      const {sway,kick}=mireStruggle(entity,b.time,depth);
      e.sprite.position.x+=sway*.27;
      e.sprite.position.y+=kick*.07;
      e.sprite.scale.x*=1+.12*sway;
      e.sprite.rotateZ(sway*.49);
     }
    }else{
     e.sprite.position.y-=e.height*depth*.69;
    }
    if(!fullMire&&!reduced&&entity.mireSink){
     const struggle=Math.sin(b.time*33+entity.id)*Math.sin(depth*Math.PI);
     e.sprite.position.x+=.09*struggle;
     e.sprite.rotateZ(.24*struggle);
    }
    if(depth>.25)e.bars.visible=e.level.visible=e.aura.visible=false;
    if(depth>.4){
     if(e.ghost)e.ghost.visible=false;
     if(e.dome)e.dome.visible=e.boundary.visible=false;
    }
   }
   if(depth<=.4&&e.ghost)e.ghost.visible=true;
   if(e.ghost3d)e.ghost3d.root.visible=depth<=.4;
   if(!e.model3d){
    this.frostPose.apply(e,entity,b.time,canAttack(entity,b.time)&&!(entity.frozenUntil>b.time));
    this.vinePose.apply(e,vine&&this.meta[VINE_ATTACK]?vine:null,b.time);
   }
   if(entity.redAscend){
    e.statusLift=redAscendHeight(entity.redAscend,b.time);
    e.root.position.set(entity.redAscend.x,arenaHeight+e.statusLift,laneZ(entity.redAscend.lane));
    e.shadow.visible=false;
    e.bars.visible=e.level.visible=false;
    if(!reduced)e.sprite.rotateZ(Math.sin((b.time-entity.redAscend.start)*1.8)*.035);
   }
   if(imp){
    const t=imp.progress??impProgress(b.time,imp.start,imp.end);
    if(imp.kind==='dash'){
     if(!reduced){
      const momentum=Math.sin(t*Math.PI);
      e.sprite.rotateZ(-entity.direction*(.30+momentum*.24));
      e.sprite.scale.x*=1+momentum*.32;
      e.sprite.scale.y*=.92;
     }
    }else if(imp.ground){
     const head=id=>(this.entries.get(id)?.height??1)*.83;
     const lift=imp.kind==='leap'?T.MathUtils.lerp(imp.fromTarget?head(imp.fromTarget):0,head(imp.target),t)+
      Math.sin(Math.PI*t)*(reduced?.44:1.64):head(imp.target);
     e.root.position.y+=lift;
     e.statusLift=lift;
     e.shadow.visible=false;
     e.bars.visible=e.level.visible=false;
     if(!reduced)e.sprite.rotateZ(imp.kind==='leap'?-entity.direction*Math.sin(Math.PI*t)*.58:Math.sin(b.time*20)*.08);
    }else if(imp.kind==='tear'&&!reduced){
     const recoil=Math.sin(Math.PI*t);
     e.sprite.scale.multiplyScalar(1+.35*recoil);
     e.sprite.rotateZ(entity.direction*(imp.hit?-.50:.47)*recoil);
    }
   }
   if(pixel?.kind==='jump'){
    e.statusLift=Math.sin(Math.PI*(pixel.progress??0))*(reduced?.65:1.90);
    e.root.position.y+=e.statusLift;
    e.shadow.position.y-=e.statusLift;
    if(!reduced)e.sprite.rotateZ(entity.direction*e.statusLift*.20);
   }else if(pixel?.kind==='dash'&&!reduced){
    e.sprite.rotateZ(-entity.direction*.44);
    e.sprite.scale.x*=1.16;
   }
   if(entity.abilityId===REPEATER&&!(b.soloArena&&plant)){
    const source=e.ghostKind===REPEATER?e.ghost:entity.kind===REPEATER?e.sprite:null;
    const facing=ageSinceRelease<eyeDuration(entity)?entity.mouthReleasedDirection:pending?.[0]?.direction;
    if(source&&facing)source.scale.x=Math.abs(source.scale.x)*facing;
   }
   if(entity.skill?.kind===GATLING&&!reduced){
    const gun=e.ghostKind===GATLING?e.ghost:e.sprite;
    const age=b.time-entity.skill.start;
    if(gun&&entity.skill.mode==='spin'){
     const angle=age*2*Math.PI,side=Math.cos(angle);
     gun.scale.x*=Math.sign(side)*(.54+.46*Math.abs(side));
     gun.rotateY(Math.sin(angle)*.44);
    }else if(gun){
     gun.rotateZ(-entity.direction*(.085+Math.sin(age*21)*.032));
     gun.position.y+=Math.sin(age*33)*.022;
    }
   }
   const danceBeat=entity.statuses?.find(status=>status.kind==='frenzy'&&status.danceBeat&&status.until>b.time);
   if(danceBeat&&!entity.danceCast&&!reduced){
    const nod=Math.sin((b.time-danceBeat.started)*Math.PI*6)*.085;
    e.sprite.rotateZ(nod);e.sprite.position.y-=Math.abs(nod)*.24;
   }
   const plantCast=entity.skill;
   if(skillLocked){
    const rock=entity.finaleLock.mark===SPIKE_VERDICTS[1],hit=Math.max(0,1-(b.time-(e.finaleHitAt??-Infinity))/.20);
    e.stageRim.value=Math.max(e.stageRim.value,(rock?.34:.24)+hit*.62);
    e.sprite.material.color.lerp(new T.Color(pumpkinLocked?0xba8ae7:rock?0xdba077:0xb1ed72),.16+hit*.19);
    if(!reduced)e.sprite.rotateZ(Math.sin(b.time*56+entity.id)*hit*.092);
   }
   const plantPose=e.ghostKind===plantCast?.kind?e.ghost:e.sprite;
   if(entity.abilityId===CABBAGE&&cabbageFrame!==null&&e.ghostKind===CABBAGE){
    const target=ALMANAC_PLANTS[CABBAGE].clips.attack,atlas=this.meta[target];
    if(atlas)this.frame(e.ghost,target,cabbageFrame*atlas.totalMs,true);
   }
   const actionPose=e.ghostKind===entity.abilityId?e.ghost:plant?e.sprite:null;
   if(actionPose&&entity.abilityId===SUN_SHROOM){
    const age=b.time-(entity.classicGrowthAt??b.time);
    const size=sunShroomSize(age);
    actionPose.scale.x*=size;actionPose.scale.y*=size;
    actionPose.position.y=actionPose===e.ghost?.62+(actionPose.position.y-.62)*size:actionPose.position.y*size;
    if(actionPose===e.sprite){
     e.height*=size;
     e.bars.position.y-=h*(1-size);e.level.position.y-=h*(1-size);
    }
   }
   if(offenseMotion&&actionPose){
    if(actionPose===e.ghost&&this.meta[offenseClip])this.frame(actionPose,offenseClip,offenseMotion.frame*this.meta[offenseClip].totalMs,true);
    actionPose.position.x+=(offenseMotion.push??0)*entity.direction*(reduced?.42:1);
    actionPose.position.y+=(offenseMotion.stretch??0)*(reduced?.42:1);
    if(offenseMotion.snap){
     squashStretch(actionPose,1-offenseMotion.snap*.15,actionPose.userData.staged||Boolean(almanac));
    }
   }
   if(specialMotion&&actionPose){
    if(actionPose===e.ghost&&this.meta[specialClip])this.frame(actionPose,specialClip,specialMotion.frame*this.meta[specialClip].totalMs,true);
    actionPose.position.x+=specialMotion.dx;
    actionPose.position.y+=specialMotion.dy*(reduced?.72:1);
    actionPose.position.z+=specialMotion.dz??0;
    if(specialMotion.scale){actionPose.scale.x*=specialMotion.scale;actionPose.scale.y*=specialMotion.scale;}
    squashStretch(actionPose,specialMotion.stretch,actionPose.userData.staged||Boolean(almanac));
    if(specialMotion.tilt)actionPose.rotateZ(-specialMotion.tilt*(this.world.mirrored?-1:1)*entity.direction*(reduced?.55:1));
   }
   if(economyMotion&&actionPose){
    if(actionPose===e.ghost&&this.meta[economyClip])this.frame(actionPose,economyClip,economyMotion.frame*this.meta[economyClip].totalMs,true);
    squashStretch(actionPose,1+economyMotion.spring,actionPose.userData.staged||Boolean(almanac));
    actionPose.rotateZ(economyMotion.tilt*entity.direction*(reduced?.55:1));
   }
   if(plantFrame!==null&&actionPose&&actionPose===e.ghost&&actionAtlas){
    this.frame(actionPose,plantAtlas,atlasFrameProgress(actionAtlas,plantFrame)*actionAtlas.totalMs,true);
   }
   if(cobCast&&actionPose===e.sprite){
    if(cobFrame!==null){
     // The packaged firing clip uses a taller canvas than the loaded idle pose.
     const scale=2.57;
     actionPose.scale.multiplyScalar(scale);
     actionPose.position.y-=30*almanacScale(h)*(scale-1);
    }
    const kick=Math.max(0,1-Math.abs(cobAge-cobRelease-.055)/.16);
    actionPose.position.x-=entity.direction*kick*.23;
    actionPose.rotateZ(kick*entity.direction*.11);
   }
   if(melonPose&&plantPose){
    const motion=reduced?.62:1;
    plantPose.scale.y*=1+(melonPose.stretch-1)*motion;
    plantPose.material.color.lerp(new T.Color(melonCast.kind===WINTER_MELON?0xb4def8:0xc4f884),melonPose.glow*.57);
   }
   if(plantCast?.kind===PUMPKIN&&plantPose){
    const spec=pumpkinSpec(plantCast),age=b.time-plantCast.start;
    const t=Math.max(0,Math.min(1,age/spec.duration)),charge=Math.sin(Math.PI*t);
    const atlas=plantKey(PUMPKIN,'attack'),meta=this.meta[atlas];
    if(meta){
     if(plantPose===e.ghost){
      const scale=.83/COMPLETED_PLANT_HEIGHTS[PUMPKIN];
      plantPose.scale.set(entity.direction*meta.width*scale,meta.height*scale,1);
      plantPose.position.y=.62-30*scale;
     }
     this.frame(plantPose,atlas,t*meta.totalMs,true);
    }
    plantPose.scale.x*=1+.22*charge;
    plantPose.scale.y*=1+.12*charge;
    plantPose.material.color.lerp(new T.Color(plantCast.star>=3?0xffbe83:0xffaa4c),charge*.54);
   }
   if(SPIKE_PLANTS.includes(plantCast?.kind)&&plantPose){
    const spec=spikeSpec(plantCast),age=b.time-plantCast.start,rock=plantCast.kind===SPIKEROCK;
    const fraction=age/spec.duration;
    const wind=Math.sin(Math.PI*Math.min(1,fraction))**.61;
    const thrust=spec.hits?.reduce((n,t)=>Math.max(n,Math.max(0,1-Math.abs(age-t)/(rock?.24:.11))),0)??0;
    const action=plantKey(plantCast.kind,'attack'),meta=this.meta[action];
    if(meta){
     if(plantPose===e.ghost){
      const scale=.83/COMPLETED_PLANT_HEIGHTS[plantCast.kind];
      plantPose.scale.set(entity.direction*meta.width*scale,meta.height*scale,1);
      plantPose.position.y=.62-30*scale;
     }
     this.frame(plantPose,action,(spec.hits?.length?Math.max(.045,thrust*.75):Math.min(.97,fraction))*meta.totalMs,true);
    }
    const compress=rock?.24:.32;
    plantPose.scale.x*=1+wind*.20-thrust*.05;
    plantPose.scale.y*=1-wind*compress+thrust*(rock?.31:.23);
    plantPose.position.y-=rock&&plantCast.star===5?wind*.05:0;
    plantPose.material.color.lerp(new T.Color(rock?0xffba78:0xb1ed63),wind*.48);
   }
   if(FORTRESS_PLANTS.includes(plantCast?.kind)&&plantCast.start!==undefined&&plantPose?.userData.staged){
    const pose=fortressActorPose(plantCast,b.time-plantCast.start),amount=reduced?.54:1;
    const action=plantKey(plantCast.kind,'attack'),meta=this.meta[action];
    const progress=(b.time-plantCast.start)/(plantCast.end-plantCast.start);
    if(meta)this.frame(plantPose,action,Math.min(.98,Math.max(0,progress))*meta.totalMs,true);
    plantPose.scale.x*=1+(pose.width-1)*amount;plantPose.scale.y*=1+(pose.height-1)*amount;
    plantPose.position.y+=pose.lift*amount;
    plantPose.rotateZ(pose.rock*amount);
    plantPose.material.color.lerp(new T.Color(plantCast.kind===AMBER_NUT?0xffce7a:0xaf8b72),pose.glow*.56);
   }
   if(plantCast?.kind===SPLIT_PEA&&plantPose?.userData.staged){
    const s=SPLIT_STARS[plantCast.star-1],age=b.time-plantCast.start;
    if(plantCast.star===4&&!reduced)plantPose.rotateOnWorldAxis(new T.Vector3(0,1,0),
     Math.PI*2*s.turns*T.MathUtils.clamp(age/s.duration,0,1));
    if(plantCast.star===5){
     const p=T.MathUtils.smoothstep(age,0,s.charge)*(1-T.MathUtils.smoothstep(age,s.charge+.08,s.charge+.46));
     plantPose.scale.x*=1+.52*p;plantPose.scale.y*=1-.17*p;
    }
   }
   if(plantCast?.kind===PUFF_SHROOM&&plantPose?.userData.staged){
    const s=PUFF_STARS[plantCast.star-1],age=b.time-plantCast.start;
    const charge=T.MathUtils.clamp(age/s.charge,0,1);
    const pulse=plantCast.star===4&&charge<1?.5-.5*Math.cos(charge*6*Math.PI):Math.sin(charge*Math.PI);
    plantPose.scale.y*=1-.24*pulse;plantPose.scale.x*=1+.15*pulse;
    if(plantCast.star===2)plantPose.rotateZ(Math.sin(age*25)*.14*(1-T.MathUtils.smoothstep(age,.5,.95)));
    if(plantCast.star===3)plantPose.rotateZ(-entity.direction*.28*pulse);
    if(plantCast.star===4&&!reduced)plantPose.rotateOnWorldAxis(new T.Vector3(0,1,0),Math.PI*4*charge);
    if(plantCast.star===5){
     const lift=T.MathUtils.smoothstep(age,.07,s.charge)*(1-T.MathUtils.smoothstep(age,4.22,5));
     plantPose.position.y+=lift*(reduced?.30:.94);
     if(!reduced)plantPose.rotateOnWorldAxis(new T.Vector3(0,1,0),Math.PI*4*charge);
    }
   }
   if(plantCast?.kind===SEA_SHROOM&&plantPose?.userData.staged){
    const s=SEA_STARS[plantCast.star-1],age=b.time-plantCast.start;
    const charge=seaEase(age/(s.charge??.6)),since=b.time-plantCast.release;
    const recoil=since>=0&&since<.18?Math.sin(since/.18*Math.PI):0;
    if(plantCast.star===3){
     const pressureClip=plantKey(SEA_SHROOM,'battle-attack'),meta=this.meta[pressureClip];
     const frame=age<s.charge?3+charge*9:14+(reduced?0:Math.sin((age-s.charge)*11)**2*2);
     if(meta)this.frame(plantPose,pressureClip,frame/meta.frameCount*meta.totalMs,true);
     const swell=charge*(1-seaEase((age-(s.duration-.34))/.34));
     plantPose.scale.multiplyScalar(1+swell);
     plantPose.rotateZ((this.world.mirrored?1:-1)*entity.direction*swell*.17);
    }else{
     const pulse=Math.sin(charge*Math.PI);
     plantPose.scale.y*=1-.26*pulse+.12*recoil;plantPose.scale.x*=1+.15*pulse;
     plantPose.rotateZ(Math.sin(age*5)*.052*charge);
    }
    if(plantCast.star===5){
     const lift=seaEase((age-.65)/1.29)*(1-seaEase((age-4.51)/.49));
     plantPose.position.y+=lift*(reduced?.29:.87);
     plantPose.material.color.lerp(new T.Color(0x8addff),charge*.52);
    }
   }
   if(plantCast?.kind===GLOOM_SHROOM&&plantPose?.userData.staged){
    const age=b.time-plantCast.start,motion=gloomActorPose(plantCast,age);
    const action=plantKey(GLOOM_SHROOM,'attack'),meta=this.meta[action];
    if(meta&&motion.spray>0)this.frame(plantPose,action,(1-motion.spray*.79)*meta.totalMs,true);
    plantPose.scale.x*=1+motion.swell+motion.compress*.085;
    plantPose.scale.y*=1+motion.swell-motion.compress*.34;
    plantPose.position.y+=motion.lift*(reduced?.38:1);
    if(motion.spin&&!reduced){
     const spin=motion.spin*Math.PI*2;
     plantPose.scale.x*=.82+.18*Math.cos(spin)**2;
     plantPose.rotateZ(spin+motion.rock);
    }else plantPose.rotateZ(motion.rock);
    plantPose.material.color.lerp(new T.Color(0xc796ff),motion.spray*.54);
   }
   if(plantCast?.kind===CHOMPER&&plantPose?.userData.staged){
    const action=plantKey(CHOMPER,'attack'),meta=this.meta[action];
    const pose=chompActorPose(plantCast,b.time-plantCast.start);
    if(meta)this.frame(plantPose,action,pose.frame/meta.frameCount*meta.totalMs,true);
    plantPose.scale.x*=reduced?1+(pose.widen-1)*.54:pose.widen;
    plantPose.scale.y*=reduced?1+(pose.height-1)*.54:pose.height;
    plantPose.rotateZ(pose.tilt*(this.world.mirrored?-1:1)*entity.direction*(reduced?.40:1));
    plantPose.position.x+=pose.shift*entity.direction;
    plantPose.position.y+=pose.lift;
   }
   if(plantCast?.kind===STARFRUIT&&plantPose?.userData.staged){
    const s=STAR_STARS[plantCast.star-1],age=b.time-plantCast.start;
    if(plantCast.star<=3){
     const charge=plantCast.star===1?s.charge:plantCast.star===3?s.release:.30;
     const pulse=Math.sin(Math.PI*T.MathUtils.clamp(age/charge,0,1));
     plantPose.scale.y*=1-.22*pulse;
     plantPose.scale.x*=1-.11*pulse;
     const roll=plantCast.star===1?2*Math.PI*s.turns*starEase((age-charge)/.61):
      plantCast.star===3?-entity.direction*pulse*.22:Math.sin(age*4)*.07;
     plantPose.rotateZ(roll*(reduced?.20:1));
    }else{
     const lift=starEase(age/(plantCast.star===4?s.lift:s.nebula))*
      (1-starEase((age-(plantCast.star===4?s.fold:s.returnAt))/(s.duration-(plantCast.star===4?s.fold:s.returnAt))));
     plantPose.position.y+=lift*(reduced?.22:.77);
     if(!reduced){
      const spin=plantCast.star===4?age/s.lift:(age-s.nebula)/(s.birth-s.nebula);
      plantPose.rotateZ(2*Math.PI*s.bodyTurns*starEase(spin));
     }
     plantPose.material.color.lerp(new T.Color(0xffce70),lift*.58);
    }
   }
   if(entity.knockFlight?.kind==='seaMawLift'){
    const {started,until}=entity.knockFlight;
    const lift=Math.sin(Math.PI*seaEase((b.time-started)/(until-started)))*(reduced?.55:1.85);
    e.root.position.y+=lift;e.shadow.position.y-=lift;
   }
   const fogPoison=entity.statuses?.find(s=>s.kind==='poison'&&s.feedback==='puffFog'&&s.until>b.time);
   if(fogPoison)body.color.lerp(new T.Color(0x66cf60),T.MathUtils.smoothstep(b.time,fogPoison.started,fogPoison.started+.38)*.64);
   if(basicPose){
    const motion=reduced?.4:1;
    e.sprite.position.x+=basic.aimX*basicPose.reach*motion;
    e.sprite.position.z+=basic.aimZ*basicPose.reach*motion;
    e.sprite.position.y+=basicPose.height*motion;
    const lean=(basicPose.drive-.42*basicPose.load)*basic.tilt*motion;
    e.sprite.rotateZ(-basic.direction*lean);
   }
   if(!e.model3d)this.mouthPose.apply(e,entity,pending,b.time,reduced);
   if(armorSwim||entity.type===DOLPHIN_RIDER||entity.type===DANCE_KING||entity.type===SNORKEL||entity.type===JACK||entity.type===FLAG||entity.type===CONE||entity.type===BUCKET||entity.type===DUCKY){
    const footZ=b.soloArena?e.sprite.position.z:0;
    e.sprite.position.z=footZ;
    if(entity.type===DANCE_KING)e.sprite.renderOrder=e.kingSalute.value>.14?22:0;
    if(choreography){
     const lift=(choreography.lift??0)*(reduced?.56:1)+(choreography.platformLift??0);
     if(choreography.turn)e.sprite.scale.x*=-1;
     const center=new T.Vector3(0,e.sprite.scale.y*(choreography.pivot??.47),0);
     e.sprite.position.add(center.clone().applyQuaternion(e.sprite.quaternion));
     e.sprite.rotateY((choreography.yaw??0)*(reduced&&!choreography.fullTurn?.35:1));
     const rollSign=this.world.mirrored&&!choreography.facingRoll?-1:1;
     e.sprite.rotateZ(rollSign*(entity.direction>0?-1:1)*(choreography.roll??0)*(reduced&&!choreography.fullRoll?.40:1));
     e.sprite.position.sub(center.applyQuaternion(e.sprite.quaternion));
     e.sprite.position.x+=(choreography.shift??0)*entity.direction;
     e.sprite.position.y+=lift;
     e.sprite.position.z=footZ+(choreography.depth??0);
     if(choreography.scale)e.sprite.scale.multiplyScalar(choreography.scale);
     if(choreography.squat){e.sprite.scale.y*=1-choreography.squat*.58;e.sprite.scale.x*=1+choreography.squat*.13;}
     if(choreography.opacity!==undefined)e.sprite.material.opacity*=choreography.opacity;
     e.bars.position.y+=lift;e.level.position.y+=lift;
     if(choreography.salute){
      e.bars.position.y+=.28*choreography.salute;e.level.position.y+=.28*choreography.salute;
     }
     if(choreography.hidden){
      e.sprite.visible=e.bars.visible=e.level.visible=false;
      for(const group of e.statusEffects.values())group.visible=false;
     }
     if(entity.snorkelSubmerged)e.bars.visible=e.level.visible=false;
     if(entity.jackRetreat)e.bars.visible=e.level.visible=false;
    }
   }
   const waterAt=entity.finaleLock?.waterAt;
   if(waterAt!==undefined){
    const age=b.time-waterAt,hold=DUCKY_STARS[4].hold-DUCKY_STARS[4].park;
    const collapse=DUCKY_STARS[4].collapse-DUCKY_STARS[4].park;
    const floating=age>=hold&&age<collapse?hold:age;
    const lift=duckFloatLift(floating,entity.id,reduced);
    e.sprite.position.y+=lift;e.bars.position.y+=lift;e.level.position.y+=lift;
    e.sprite.rotateZ(Math.sin(floating*6+entity.id)*lift*(reduced?.08:.23));
   }
   const pressureAt=entity.finaleLock?.marinePressureAt;
   if(pressureAt!==undefined&&entity.finaleLock?.magnetizedAt===undefined){
    const age=b.time-pressureAt;
    const movement=Math.sin(age*27+entity.id)*Math.min(.12,age*.15)*(reduced?.33:1);
    e.sprite.rotateZ(movement);
   }
   const magnetic=entity.finaleLock?.magnetizedAt??statusOf(entity,'magnetized',b.time)?.started;
   const coating=magnetic!==undefined?bucketP(b.time,magnetic,magnetic+.88)*(1-(reduced?.03:0)):choreography?.coat??0;
   e.metalSkin.value.set(coating,magnetic!==undefined?b.time-magnetic:choreography?.flow??0);
   if(magnetic!==undefined){
    const shake=Math.sin((b.time-magnetic)*21+entity.id*.59)*(.05+.07*(1-coating));
    e.sprite.rotateZ(shake*(reduced?.36:1));
   }
   if(entity.kingRise){
    const rise=T.MathUtils.smoothstep(b.time,entity.kingRise.start,entity.kingRise.end);
    e.sprite.scale.y*=.17+rise*.83;e.sprite.material.opacity=.26+rise*.74;
   }
   if(entity.snorkelLift&&b.time>=entity.snorkelLift.start){
    const {start,until}=entity.snorkelLift;
    const progress=T.MathUtils.clamp((b.time-start)/(until-start),0,1);
    const lift=Math.sin(progress*Math.PI)*(reduced?.23:.66);
    e.root.position.y+=lift;e.shadow.position.y-=lift;
   }
   if(entity.jackFlinch){
    const t=T.MathUtils.clamp((b.time-entity.jackFlinch.start)/(entity.jackFlinch.until-entity.jackFlinch.start),0,1);
    const recoil=Math.sin(t*Math.PI)*(1-t*.42);
    e.sprite.position.y+=recoil*(reduced?.19:.73);
    e.sprite.rotateZ((reduced?.08:.17)*Math.sin(t*25+entity.id)*(1-t));
    e.sprite.material.color.lerp(new T.Color(0xffbc81),recoil*.62);
    if(recoil>.13)e.stageRim.value=Math.max(1,e.stageRim.value);
   }
   if(entity.flagFlinch){
    const {start,until,index}=entity.flagFlinch,t=T.MathUtils.clamp((b.time-start)/(until-start),0,1);
    const pulse=Math.sin(t*Math.PI);
    e.sprite.rotateZ((reduced?.09:.24)*pulse*Math.sin(t*19+entity.id));
    e.sprite.position.y+=pulse*(reduced?.10:.22+index*.08);
    if(pulse>.13)e.stageRim.value=1;
   }
   if(statusOf(entity,'daze',b.time)&&!reduced)e.sprite.rotateZ(.20*Math.sin(b.time*9+entity.id));
   if(plant)e.bars.position.x=e.level.position.x=0;
   if(isPumpkin(entity)){
    const attached=pumpkinCompanion(b,entity);
    e.mount.position.z=attached?PLANT_MOUNTS.armor.z:0;
    e.bars.position.x=attached?PLANT_MOUNTS.armor.bar:0;
    e.level.position.x=e.bars.position.x;
    if(attached){e.bars.position.y*=.69;e.level.position.y*=.68;}
   }
   const plantLayer=plantSlot(entity);
   if(plantLayer){
    const {main}=plantSlots(b,Math.round(entity.lane),columnAt(entity.x),entity.team);
    const attachment=plantLayer==='support'&&main&&main!==entity;
    const mount=PLANT_MOUNTS[plantLayer];
    const base=baseUnder(b,plantLayer==='armor'&&main?main:entity);
    const desired=base?(base.kind===FLOWER_POT?PLANT_MOUNTS.main.potHeight:PLANT_MOUNTS.main.lilyHeight):0;
    e.floorLift=T.MathUtils.lerp(e.floorLift??0,desired,reduced?1:1-Math.exp(-Math.max(.016,dt)*14));
    if(plantLayer==='main'){
     e.mount.position.y=e.floorLift;
     e.bars.position.y+=e.floorLift;e.level.position.y+=e.floorLift;
    }else if(plantLayer==='armor'){
     e.mount.position.y=e.floorLift*mount.baseLift;
     e.bars.position.y+=e.mount.position.y;e.level.position.y+=e.mount.position.y;
    }else if(attachment){
     e.mount.position.set(mount.x*entity.direction,mount.y,mount.z);
     e.sprite.scale.multiplyScalar(mount.scale);
     e.bars.position.x=mount.bar*entity.direction;e.level.position.x=mount.bar*entity.direction;
     e.bars.position.y*=.83;e.level.position.y*=.83;
    }else if(plantLayer==='support'){
     e.mount.position.set(0,0,0);
    }else if(plantLayer==='base'&&main){
     e.mount.position.z=entity.kind===FLOWER_POT?mount.potFront:0;
     e.bars.position.x=mount.bar*entity.direction;e.level.position.x=mount.bar*entity.direction;
     e.bars.position.y*=.57;e.level.position.y*=.63;
    }else if(plantLayer==='base'){
     e.mount.position.z=0;
    }
    if(entity.supportLostAt!==undefined)e.sprite.material.color.lerp(new T.Color(0xffa97c),.48+.20*Math.sin(b.time*19));
   }else if(isIlluminated(b,entity)){
    e.stageRim.value=Math.max(e.stageRim.value,.56);e.mireCut.value=Math.min(e.mireCut.value,.46);
    e.root.visible=e.sprite.visible=true;e.sprite.material.opacity=Math.max(.64,e.sprite.material.opacity);
    if(depth>.4)e.root.position.y=Math.max(.04,e.root.position.y);
   }
   if(skillLocked){
    e.root.position.set(entity.x,arenaHeight,laneZ(entity.lane));
    e.root.visible=e.sprite.visible=e.bars.visible=e.level.visible=true;
    e.sprite.material.opacity=1;
   }
   if(entity.finaleLock?.mark===OFFENSE_VERDICT||entity.finaleLock?.mark===ECONOMY_VERDICT){
    e.root.visible=e.sprite.visible=true;
    e.sprite.material.opacity=1;
    e.mireCut.value=0;
    e.stageRim.value=Math.max(.42,e.stageRim.value);
    const graze=b.time-(e.offenseGrazeAt??-Infinity);
    if(graze>=0&&graze<.17&&!reduced)e.sprite.rotateZ(.12*Math.sin(graze/.17*Math.PI));
   }
   if(garlicPose){
    const body=e.ghostKind===GARLIC?e.ghost:e.sprite;
    if(body===e.ghost&&this.meta[garlicClip]){
     const meta=this.meta[garlicClip],scale=.83/meta.height;
     this.frame(body,garlicClip,garlicPose.frame*meta.totalMs,true);
     body.scale.set(entity.direction*meta.width*scale*garlicPose.width,.83*garlicPose.height,1);
    }else{
     body.scale.x*=garlicPose.width;
     body.scale.y*=garlicPose.height;
    }
    body.material.color.lerp(new T.Color(0xfff6c8),garlicPose.glow*.47);
    body.material.opacity*=garlicPose.opacity;
    if(!reduced)body.rotateZ(garlicPose.lean);
   }
   if(b.duel&&!perspective){
    const radius=footprintRadius(entity);
    e.root.position.x=clampBoardX(e.root.position.x,radius);
    e.root.position.z=clampBoardZ(e.root.position.z,radius);
   }
   if(cameraUp){
    // Keep the HUD centered over the billboard even near the sides of the perspective view.
    for(const indicator of [e.bars,e.level]){
     const height=indicator.position.y;
     indicator.position.set(indicator.position.x,0,0).addScaledVector(cameraUp,height);
    }
   }
   if((excavating?.depth??0)>.52){
    e.sprite.material.opacity*=1-T.MathUtils.smoothstep(excavating.depth,.52,.80);
    if(excavating.depth>.67)e.bars.visible=e.level.visible=false;
   }
   this.statusVfx.fitFreeze(e,entity);
   if(entity.kind===POTATO_MINE&&!reduced){
    const travel=b.time-(entity.potatoMovingAt??-Infinity);
    if(travel<.08)e.sprite.position.y+=Math.abs(Math.sin(b.time*20))*.11;
   }
   if(entity.abilityId===CACTUS||e.cactusCharge){
    const charge=entity.abilityId===CACTUS&&entity.star===5?entity.cactusCast:null;
    updateCactusCharge(this.world,e,enchant===CACTUS?e.ghost:e.sprite,charge,b.time,reduced);
   }
   if(e.model3d){
    const expectedId=plant?entity.kind:entity.type;
    if(e.model3d.id!==expectedId){
     e.modelWrap.remove(e.model3d.root);
     e.model3d=createCharacter3D(expectedId,entity);
     e.modelWrap.add(e.model3d.root);
    }
    const dirSign=(direction??(plant?1:-1))>=0?1:-1;
    const clampedAim=T.MathUtils.clamp(aimDepth||0,-.95,.95);
    const yaw=dirSign*(Math.PI*.43-clampedAim*.42);
    const starNum=Math.max(1,entity.star??1);
    let scale3d=1+(starNum-1)*.065;
    if(giant)scale3d*=1.65;
    if(plant&&entity.kind===SUN_SHROOM)scale3d*=sunShroomSize(b.time-(entity.classicGrowthAt??b.time));
    if(plantLayer==='support'&&plantSlots(b,Math.round(entity.lane),columnAt(entity.x),entity.team).main!==entity)
     scale3d*=PLANT_MOUNTS.support.scale;
    if(jumping&&!reduced&&skill.age<1.45)scale3d*=1.38;
    e.modelWrap.scale.set(scale3d*sqX,scale3d*sq,scale3d*sqX);
    e.modelWrap.position.set(0,0,0);
    e.modelWrap.rotation.set(0,yaw,0);
    if(depth>0&&!fullMire)e.modelWrap.position.y-=e.height*depth*.69;
    if(excavating?.depth)e.modelWrap.position.y-=excavating.depth*.85;
    if(reserveZombie&&entity.reserveSubmerged&&movable)e.modelWrap.position.y-=.22;
    if(waterAt!==undefined){
     const age=b.time-waterAt,hold=DUCKY_STARS[4].hold-DUCKY_STARS[4].park;
     const collapse=DUCKY_STARS[4].collapse-DUCKY_STARS[4].park;
     const floating=age>=hold&&age<collapse?hold:age;
     e.modelWrap.position.y+=duckFloatLift(floating,entity.id,reduced);
    }
    if(basicPose){
     const motion=reduced?.4:1;
     e.modelWrap.position.x+=basic.aimX*basicPose.reach*motion;
     e.modelWrap.position.z+=basic.aimZ*basicPose.reach*motion;
     e.modelWrap.position.y+=basicPose.height*motion;
    }
    if(jumping&&!reduced&&skill.age>=.65&&skill.age<1.45)e.modelWrap.rotation.z=skill.age*12;
    if(flight?.airborne&&!reduced){
     const progress=T.MathUtils.clamp((b.time-flight.started)/(flight.until-flight.started),0,1);
     e.modelWrap.rotation.z=Math.sin(Math.PI*progress)*(flight.kind==='umberThrow'?.98:.48);
    }
    if(iceCar&&!reduced){
     const steer=iceCar.phase==='rev'||iceCar.phase==='brake'?zomboniBroadside(iceCar,b.time):
      iceCar.phase==='rush'&&entity.star===5?zomboniBroadside(iceCar,b.time):0;
     e.modelWrap.rotation.y+=steer*.85;
    }
    if(!reduced&&crushAge>=0&&crushAge<CRUSH_RECOIL&&plant){
     const press=Math.sin(Math.PI*crushAge/CRUSH_RECOIL);
     e.modelWrap.scale.y*=1-.52*press;
     e.modelWrap.scale.x*=1+.18*press;
     e.modelWrap.scale.z*=1+.18*press;
    }
    const isFrozen=entity.frozenUntil>b.time;
    if(isFrozen){
     e.frozenAnimTime??=visualTime;
     e.frozenBattleTime??=b.time;
    }else{
     delete e.frozenAnimTime;
     delete e.frozenBattleTime;
    }
    const isHiding=Boolean(entity.classicHiding||offenseMotion?.hide);
    const isCasting=Boolean(entity.manaWindup||entity.manaCastActive||isCastingSkill(entity)||entity.skill||
     entity.meleeCast||entity.mireCast||entity.poleCast||entity.zomboniCast||entity.pixelCast||entity.yetiCast||
     entity.pogoCast||entity.balloonCast||entity.bungeeCast||entity.reserveCast||entity.almanacCast||garlicCast||
     doom||vine||umber||woodland);
    const isAttacking=Boolean(basicPose||zombieMelee||attackingWithAtlas||cabbageFrame!==null||plantFrame!==null||
     pending?.length||ageSinceRelease<.26||b.time-e.attackAt<.36||
     (!plant&&(entity.mode==='bite'||windup||choreography?.action==='attack'||rosterPose?.action==='attack'||
      imp?.kind==='leap'||imp?.kind==='tear'||
      (entity.type===NEWSPAPER_ZOMBIE&&(entity.newsTear||b.time-(entity.newsAttackAt??e.attackAt)<.72))))||
     (plant&&oneShotFrame!==null));
    const isMoving=Boolean(!plant&&!isAttacking&&!isCasting&&movable&&(entity.mode==='walk'||entity.mode==='charge'||
     choreography?.action==='walk'||rosterPose?.action==='walk'||entity.knockFlight?.kind==='garlicFlee'));
    const modelAction=isHiding?'hide':isCasting?'cast':isAttacking?
     (!plant&&entity.type===NEWSPAPER_ZOMBIE&&entity.newsTorn?'rage-attack':'attack'):
     isMoving?(!plant&&entity.type===NEWSPAPER_ZOMBIE&&entity.newsTorn?'rage-walk':'walk'):'idle';
    const rawFrame=oneShotFrame??basicPose?.frame??zombieMelee?.frame??rosterPose?.step??choreography?.frame??
     (attackingWithAtlas?attackPhase:((e.phase*.0014)%1));
    const modelFrame=T.MathUtils.clamp(Number.isFinite(rawFrame)?rawFrame:0,0,1);
    // Only hide armor once a unit that actually had a shield pool has lost it.
    const hadShield=(entity.initialShield??entity.maxShield??0)>0;
    const hasArmor=hadShield?(entity.shield??0)>0:true;
    e.model3d.setArmorVisible?.(hasArmor);
    const updateCtx={
     time:e.frozenBattleTime??b.time,
     visualTime:e.frozenAnimTime??visualTime,
     dt:isFrozen||reduced?0:dt,
     action:modelAction,
     frame:modelFrame,
     speed:entity.speed??0,
     star:starNum,
     hpRatio:Math.max(0,entity.hp/Math.max(1,entity.maxHp||1)),
     shieldRatio:Math.max(0,(entity.shield??0)/Math.max(1,entity.maxShield||entity.initialShield||1)),
     entity,
     moving:isMoving,
     attacking:isAttacking,
     casting:isCasting,
     hiding:isHiding,
    };
    e.model3d.update(updateCtx);
    if(e.ghost3d){
     e.ghost3d.root.position.set(-dirSign*.22,.34,-.14);
     e.ghost3d.root.rotation.set(0,yaw,0);
     e.ghost3d.root.scale.setScalar(.74);
     e.ghost3d.update(updateCtx);
    }
    const hitR=giant?1.85:titanUnit?1.45:heavyUnit?1.25:1;
    e.hitBody.scale.set(hitR,Math.max(.68,e.height*scale3d),hitR);
    e.modelWrap.visible=!entity.pixelCollapse&&!choreography?.hidden&&(excavating?.depth??0)<=.78;
   }
   e.sprite.material.opacity=0;e.sprite.material.colorWrite=false;e.sprite.material.depthWrite=false;
   if(e.ghost){e.ghost.material.opacity=0;e.ghost.material.colorWrite=false;e.ghost.material.depthWrite=false;}
   e.proxyVisibleAfterSync=e.sprite.visible;
   (e.proxyPosAfterSync??=new T.Vector3()).copy(e.sprite.position);
  }
  for(const [id,e] of this.entries){
   if(live.has(id))continue;
   if(e.cactusCharge)e.cactusCharge.visible=false;
   if(e.meleeVerdict){
    const age=Math.max(0,b.time-e.deadAt),duration=e.meleeVerdict==='earthVerdict'?.58:e.meleeVerdict==='undeadVerdict'?.36:.53;
    if(age<duration){
     e.sprite.visible=e.root.visible=true;
     const fadeFrom=duration-.38;
     const gain=T.MathUtils.smoothstep(age,0,.11);
     const tint={steelVerdict:gain,undeadVerdict:-1,earthVerdict:2+.999*gain,danceVerdict:3+.999*gain,kingVerdict:4+.999*gain,bloomVerdict:5+.999*gain};
     e.meleeCrystal.value=tint[e.meleeVerdict];
     e.sprite.material.opacity=0;
     e.sprite.material.colorWrite=false;
     e.bars.visible=e.level.visible=e.aura.visible=false;
     if(e.model3d){
      e.model3d.update({
       time:b.time,
       visualTime,
       dt:reduced?0:dt,
       action:'death',
       frame:T.MathUtils.clamp(age/duration,0,1),
       speed:0,
       star:e.data?.star??1,
       hpRatio:0,
       shieldRatio:0,
       entity:e.data??{},
       moving:false,
       attacking:false,
       casting:false,
       hiding:false,
       dead:true,
      });
     }
     continue;
    }
    this.remove(e);this.entries.delete(id);continue;
   }
   if(e.dead&&!b.newsBlackout?.cleared){
    if(e.balloonMask)e.balloonMask.value=e.data?.balloonPopped?1:0;
    e.deathAge+=dt;
    const plantDeath=plantKey(e.data?.kind,'death');
    const almanac=ALMANAC_PLANTS[e.data?.kind]??ALMANAC_ZOMBIES[e.data?.type];
    const kind=e.data?.kind??e.data?.type;
    const reserve=BATTLE_CARDS[kind];
    const reserveDeath=reserve&&this.meta[reserve.clips.death]&&(almanac||!e.plant||e.reserveImpact||e.data?.reserveFinished);
    const recovered=this.meta[`${kind}-death`]?.battleBodyHeight?`${kind}-death`:null;
    const bareDeath=e.data?.type===DIGGER&&e.data.diggerPickLost&&this.meta[diggerClip('bare-death')]?diggerClip('bare-death'):null;
    const previewDeath=BATTLE_PREVIEWS[e.data?.type]?.death;
    const battleDeath=bareDeath??recovered??(reserveDeath?reserve.clips.death:this.meta[plantDeath]?plantDeath:this.meta[previewDeath]?previewDeath:null);
    const duration=battleDeath?Math.min(reserveDeath?(e.plant?1.35:3.4):Infinity,this.meta[battleDeath].totalMs/1000):.8;
    const progress=e.deathAge/duration;
    e.root.position.y=battleDeath ? arenaHeight : arenaHeight-progress*.08;
    const thrown=e.deathThrow;
    if(thrown){
     const t=Math.min(1,e.deathAge/thrown.duration);
     const arc=Math.sin(t*Math.PI);
     e.root.position.set(T.MathUtils.lerp(thrown.x,cellX(thrown.toCol),t),
      arenaHeight+arc*(reduced?.48:1.8),laneZ(T.MathUtils.lerp(thrown.lane,thrown.toLane,t)));
     e.sprite.quaternion.copy(this.world.camera.quaternion);
     if(!reduced)e.sprite.rotateZ(arc*.98);
    }
    e.sprite.material.opacity=0;
    e.sprite.material.colorWrite=false;
    e.bars.visible=e.level.visible=e.aura.visible=false;
    this.mouthPose.hide(e);
    if(e.frostPose)e.frostPose.head.visible=e.frostPose.stem.visible=false;
    if(e.sprite.firework){e.sprite.firework.lower.value=0;e.sprite.firework.head.visible=false;}
    if(e.nutBody)e.nutBody.visible=false;
    if(e.ghost)e.ghost.visible=false;
    if(e.ghost3d)e.ghost3d.root.visible=false;
    if(e.ghost?.firework)e.ghost.firework.head.visible=false;
    if(e.model3d){
     const deathFrame=T.MathUtils.clamp(progress,0,1);
     e.model3d.update({
      time:b.time,
      visualTime,
      dt:reduced?0:dt,
      action:'death',
      frame:deathFrame,
      speed:0,
      star:e.data?.star??1,
      hpRatio:0,
      shieldRatio:0,
      entity:e.data??{},
      moving:false,
      attacking:false,
      casting:false,
      hiding:false,
      dead:true,
     });
     if(thrown&&!reduced){
      const t=Math.min(1,e.deathAge/thrown.duration);
      e.modelWrap.rotation.z=Math.sin(t*Math.PI)*.98;
     }
     if(e.crushedAt!==undefined&&e.crushedAt===e.deadAt){
      const flat=1-.78*(reduced?1:Math.min(1,e.deathAge/.18));
      e.modelWrap.scale.y=Math.max(.18,flat);
     }
    }
    const clip=battleDeath??(e.data?.type===NEWSPAPER_ZOMBIE&&this.meta[NEWS_CLIPS[3]]?NEWS_CLIPS[3]:
     e.data?.type===POLE_ZOMBIE&&this.meta[POLE_DEATH]?POLE_DEATH:e.data?.type==='charger'?'charger-death':'normal-death');
    if(recovered){
     const info=this.meta[recovered],scale=e.height/info.battleBodyHeight;
     const facing=(e.data.direction??(e.plant?1:-1))*(e.plant?1:-1);
     e.root.visible=e.sprite.visible=true;
     e.mireCut.value=0;
     e.sprite.position.set(0,-info.battleBottom*scale,0);
     e.sprite.scale.set(facing*info.width*scale,info.height*scale,1);
     if(!thrown)e.sprite.quaternion.copy(this.world.camera.quaternion);
     if(perspective){e.sprite.position.y=0;e.sprite.translateY(-info.battleBottom*scale);}
     e.sprite.material.color.setHex(0xffffff);
     this.frame(e.sprite,recovered,progress*info.totalMs,true);
    }else if(almanac&&reserveDeath){
     const info=this.meta[clip],scale=almanacScale(e.height),facing=e.plant?(e.data.direction??1):-(e.data.direction??-1);
     if(e.data.type==='classic-bungee-zombie'&&e.reserveImpact)e.root.position.x=e.reserveImpact.x;
     e.sprite.position.set(0,-30*scale,0);
     e.sprite.scale.set(facing*info.width*scale,info.height*scale,1);
     e.sprite.quaternion.copy(this.world.camera.quaternion);
     if(perspective){e.sprite.position.y=0;e.sprite.translateY(-30*scale);}
     e.sprite.visible=true;
     this.frame(e.sprite,clip,progress*info.totalMs,true);
    }else if(e.plant&&reserveDeath){
     const kind=e.data.kind,info=this.meta[clip];
     const height=kind==='classic-jalapeno'?1.35:Math.min(1.85,e.height*info.height/this.meta[reserve.clips.idle].height);
     if(kind==='classic-jalapeno')e.root.position.x=cellX(3);
     else if(kind==='classic-squash'&&e.reserveImpact)e.root.position.x=e.reserveImpact.x;
     e.sprite.position.set(0,0,0);
     e.sprite.scale.set((e.data.direction??1)*height*info.width/info.height,height,1);
     e.sprite.quaternion.copy(this.world.camera.quaternion);
     e.sprite.visible=true;
     this.frame(e.sprite,clip,progress*info.totalMs,true);
    }else if(e.plant&&battleDeath){
     const scale=plantScale(e.data.kind);
     const squash=e.crushedAt!==undefined&&e.crushedAt===e.deadAt?1-.65*Math.min(1,e.deathAge/.18):1;
     e.sprite.position.set(0,-30*scale*squash,0);
     e.sprite.scale.set((e.data.direction??1)*this.meta[clip].width*scale,stagedHeight(e.data.kind,this.meta[clip])*squash,1);
     e.sprite.quaternion.copy(this.world.camera.quaternion);
     if(perspective){e.sprite.position.y=0;e.sprite.translateY(-30*scale*squash);}
     e.sprite.visible=true;
     e.sprite.material.color.setHex(0xffffff);
     this.frame(e.sprite,clip,progress*this.meta[clip].totalMs,true);
    }else if(!e.plant&&this.meta[clip]){
     this.frame(e.sprite,clip,progress*this.meta[clip].totalMs,true);
     const facing=battleDeath?-(e.data.direction??-1):1;
     e.sprite.scale.set(facing*e.height*this.meta[clip].width/this.meta[clip].height,e.height,1);
    }else if(e.crushedAt!==undefined&&e.crushedAt===e.deadAt){
     e.sprite.scale.y=e.height*(1-.75*(reduced?1:Math.min(1,e.deathAge/.18)));
    }
    e.sprite.material.opacity=0;
    e.sprite.material.colorWrite=false;
    if(progress<1){
     if(b.duel&&!perspective){
      const radius=footprintRadius(e.data);
      e.root.position.x=clampBoardX(e.root.position.x,radius);
      e.root.position.z=clampBoardZ(e.root.position.z,radius);
     }
     continue;
    }
   }
   this.remove(e);this.entries.delete(id);
  }
  let radialCount=0;for(const s of b.projectiles)if(s.mode==='radial'&&s.kind!==STARFRUIT&&s.kind!==GATLING&&
    (s.mouthUntil===undefined||s.mouthPrimary===false&&!shotPreparing(s))&&radialCount<900){this.dummy.position.set(s.x,s.attack?.airborne?1.53:.65,s.z);this.dummy.rotation.y=-Math.atan2(s.vz,s.vx);this.dummy.scale.set(.17,.07,.07);this.dummy.updateMatrix();this.radials.setMatrixAt(radialCount++,this.dummy.matrix);}this.radials.count=radialCount;this.radials.instanceMatrix.needsUpdate=true;
  const shots=new Set();for(const s of b.projectiles){
   if(s.mode==='plantSkill')continue;
   if(s.offense||s.mode==='threepeater'||s.mode==='almanacArc'&&(s.kind===CABBAGE||MELON_PLANTS.includes(s.kind)))continue;
   const star=s.kind===STARFRUIT;
   const needle=s.kind===CACTUS;
   const thorn=needle&&s.star>=3;
   if(shotPreparing(s)||s.mode==='radial'&&!star&&(s.mouthUntil===undefined||s.mouthPrimary===false))continue;
   shots.add(s.id);let e=this.shots.get(s.id);
   if(!e){
    const color=needle?0xc7b771:s.ignited?FLAME_PEA_COLOR:s.kind===GATLING&&s.hitIds?0xe3ff9e:s.butter?0xffde70:
     s.kind==='bloom'?(s.star>=3?0xc58bff:0xffbd76):PLANTS[s.kind]?.color??(s.kind==='classic-dr-zomboss'?0xff7845:0xd98057);
    if(star&&!this.starGeometry){this.starGeometry=makeStar();this.shared.add(this.starGeometry);}
    if(needle&&!this.needleGeometry){this.needleGeometry=new T.ConeGeometry(1,2,5).rotateZ(-Math.PI/2);this.shared.add(this.needleGeometry);}
    if(thorn&&!this.thornGeometry){this.thornGeometry=createCactusThorn();this.shared.add(this.thornGeometry);}
    const crystal=s.mode==='frostArc',geometry=star?this.starGeometry:thorn?this.thornGeometry:needle?this.needleGeometry:crystal?this.iceGeometry:this.sphereGeometry;
    const glowSize=crystal?.72:s.star===5||s.mode==='firework'?.85:.5;
    // Projectile visuals are pooled per style: creating/disposing materials for every shot made three.js
    // rebuild shader state continuously.
    const style=star?'star':thorn?'thorn':needle?'needle':crystal?'crystal':'sphere';
    const pooled=this.shotPool?.get(style)?.pop();
    let root,core,glow,tails;
    if(pooled){
     ({root,core,glow,tails}=pooled);
     root.position.set(0,0,0);root.quaternion.identity();root.scale.set(1,1,1);root.visible=true;
     core.position.set(0,0,0);core.rotation.set(0,0,0);core.scale.set(1,1,1);core.visible=true;
     core.material.color.setHex(thorn?0xffffff:color);
     glow.position.set(0,0,0);glow.scale.set(glowSize,glowSize,1);glow.material.color.setHex(color);glow.material.opacity=.85;glow.visible=true;
     tails.forEach((tail,i)=>{const size=.32-i*.045;tail.position.set(0,0,0);tail.scale.set(size,size,1);tail.material.color.setHex(color);tail.material.opacity=.45-i*.08;tail.visible=true;});
    }else{
     root=new T.Group();
     core=new T.Mesh(geometry,new T.MeshBasicMaterial({color:thorn?0xffffff:color,
      side:star||thorn?T.DoubleSide:T.FrontSide,vertexColors:thorn,toneMapped:!thorn}));
     root.add(core);
     glow=makeGlow(this.world.glow,color,glowSize,.85);root.add(glow);
     tails=[];
     if(!star)for(let i=0;i<4;i++){const tail=makeGlow(this.world.glow,color,.32-i*.045,.45-i*.08);root.add(tail);tails.push(tail);}
    }
    this.scene.add(root);
    if(!star)core.scale.setScalar(crystal?.19:s.star===5||s.mode==='firework'?.13:.085);
    if(s.mode==='almanacArc')core.scale.multiplyScalar(1.45);
    e={root,core,glow,tails,ignited:s.ignited,style};this.shots.set(s.id,e);
   }
   e.simX=s.x;e.simZ=s.z??laneZ(s.lane);
   if(star){
    e.root.position.set(s.x,s.attack.airborne?1.53:.65,s.z);
    e.root.quaternion.copy(this.world.camera.quaternion);
    if(!reduced)e.root.rotateZ(s.t*9);
    continue;
   }
   if(needle){
    const tall=s.mode==='cactusHunt';
    e.emitter??=this.cactusSocket(s.source,true)??new T.Vector3(s.startX,.93,s.startZ);
    const rest=Math.max(0,1-s.t/.16),height=tall?1.0+.11*Math.sin(s.t*6):.83;
    e.root.position.set(s.x+(e.emitter.x-s.startX)*rest,T.MathUtils.lerp(height,e.emitter.y,rest),s.z+(e.emitter.z-s.startZ)*rest);
    e.root.rotation.y=-Math.atan2(s.vz,s.vx);
    e.core.scale.set(tall?.57:thorn?.43:.24,tall?.22:thorn?.16:.042,tall?.17:thorn?.13:.038);
    e.glow.material.opacity=tall?.26:.20;
    e.tails.forEach((tail,i)=>{tail.visible=!reduced;tail.position.x=-(i+1)*(thorn?.18:.13);tail.material.opacity=.25-i*.05;});
    continue;
   }
   if(s.ignited&&!e.ignited){
    e.ignited=true;
    for(const mesh of [e.core,e.glow,...e.tails])mesh.material.color.setHex(FLAME_PEA_COLOR);
   }
   const progress=Math.min(1,s.t/s.duration);
   if(s.mouthUntil!==undefined&&!e.emitter)e.emitter=this.shotSocket(s.source,s.kind,s.direction,Math.round(s.lane-s.startLane));
   const muzzle=e.emitter??this.socket(s.source),targetLift=this.entries.get(s.targetId)?.statusLift??0;
   const lob=s.mode==='lob'||s.mode==='almanacArc';
   let height=s.mode==='firework'?.7+progress*3.6:lob?.7+Math.sin(progress*Math.PI)*1.8:.9;
   if(s.mode==='bolt'){
    height=muzzle?.y??height;
    if(s.lifted||s.altitude||targetLift||e.lifted){
     e.lifted=true;e.launchHeight??=muzzle?.y??(s.lifted?1.65:.73);
     const travel=Math.min(1,Math.abs(s.x-s.startX)/Math.max(.1,Math.abs(s.targetX-s.startX)));
     height=T.MathUtils.lerp(e.launchHeight,.65+Math.max(targetLift,s.altitude?.8:0),travel);
    }
   }
   if(lob)height+=T.MathUtils.lerp(s.lifted ? .92 : 0,targetLift,progress);
   e.root.position.set(s.x,height,s.mode==='bolt'&&muzzle&&s.lane===s.startLane?muzzle.z:laneZ(s.lane));
   if(s.mode==='almanacArc')e.root.position.z=T.MathUtils.lerp(laneZ(s.startLane),laneZ(s.lane),progress);
   if(s.mouthUntil!==undefined&&muzzle&&(s.mode==='bolt'||s.mode==='radial')){
    const blend=Math.max(0,1-s.t/.16);
    e.root.position.x+=(muzzle.x-s.startX)*blend;
    if(s.kind===THREEPEATER){
     const straight=Math.max(0,1-s.t/.24);
     e.root.position.z=T.MathUtils.lerp(laneZ(s.lane),muzzle.z,straight);
     e.root.position.y=T.MathUtils.lerp(.72,muzzle.y,straight);
    }
    if(s.mode==='radial'){
     e.root.position.y=T.MathUtils.lerp(s.attack.airborne?1.53:.65,muzzle.y,blend);
     e.root.position.z=s.z+(muzzle.z-laneZ(s.startLane))*blend;
    }
   }
   if(s.mode==='lob'&&muzzle&&s.mouthUntil!==undefined){
    height=T.MathUtils.lerp(muzzle.y,.44+targetLift,progress)+Math.sin(progress*Math.PI)**1.18*1.8;
    e.root.position.set(T.MathUtils.lerp(muzzle.x,s.targetX,progress),height,T.MathUtils.lerp(muzzle.z,laneZ(s.lane),progress));
   }
   if(s.mode==='autoBolt'){
    const z=s.z??laneZ(s.lane),blend=muzzle?Math.max(0,1-s.t/.16):0;
    e.root.position.set(s.x+((muzzle?.x??s.startX)-s.startX)*blend,
      T.MathUtils.lerp(.76,muzzle?.y??.76,blend),z+((muzzle?.z??s.startZ)-s.startZ)*blend);
    e.root.rotation.y=-Math.atan2(s.vz??0,s.vx??s.direction);
    e.tails.forEach((t,i)=>{t.visible=!reduced;t.position.x=-(i+1)*.15;});
    continue;
   }
   if(s.mode==='repeaterBolt'){
    const blend=Math.max(0,1-s.t/.18),z=s.z??laneZ(s.startLane);
    e.root.position.set(s.x+((muzzle?.x??s.startX)-s.startX)*blend,
      T.MathUtils.lerp(.73,muzzle?.y??.73,blend),z+((muzzle?.z??laneZ(s.startLane))-laneZ(s.startLane))*blend);
    e.root.rotation.y=-Math.atan2(s.vz??laneZ(s.targetLane)-laneZ(s.startLane),s.vx??s.targetX-s.startX);
   }
   if(s.mode==='frostArc'){
    e.arcStart??=muzzle??new T.Vector3(s.startX,.9,laneZ(s.startLane));
    e.root.position.set(T.MathUtils.lerp(e.arcStart.x,s.targetX,progress),frostArcHeight(s,progress,e.arcStart.y),
     T.MathUtils.lerp(e.arcStart.z,laneZ(s.targetLane),progress));
    e.core.rotation.z=s.direction*(.78-progress*2.15);
    for(const tail of e.tails)tail.visible=false;
    continue;
   }
   if(s.mode==='firework'){
    e.root.quaternion.copy(this.world.camera.quaternion);e.root.rotateZ(Math.PI/2);e.core.scale.set(.22,.085,.085);
    if(muzzle){
     if(s.mouthUntil===undefined&&s.t<=.2)e.root.position.copy(muzzle);
     else{
      e.emitter??=muzzle.clone();
      const rise=s.mouthUntil===undefined?Math.min(1,(s.t-.2)/(s.duration-.2)):progress;
      e.root.position.copy(e.emitter);e.root.position.y+=rise*3.4;
     }
    }
   }
   e.tails.forEach((t,i)=>{t.visible=!reduced;t.position.x=-(i+1)*.16;});
  }
  for(const [id,e] of this.shots)if(!shots.has(id)){this.recycleShot(e);this.shots.delete(id);}
  if(this.meta[WOODLAND_ATTACK]){this.woodlandVfx??=new WoodlandMushroomVFX(this);this.woodlandVfx.update(b,reduced);}
 }
 event(event){
  if(event.type==='plantOffenseGraze')for(const mark of event.victims){
   const actor=this.entries.get(mark.id);
   if(actor)actor.offenseGrazeAt=event.at;
  }
  if(event.type==='spikeLockHit'||event.type==='pumpkinHaunt')for(const mark of event.targets){
   const locked=this.entries.get(mark.id);
   if(locked)locked.finaleHitAt=event.at;
  }
  const e=this.entries.get(event.id);
  if(event.type==='plant'||event.type==='unitSpawn'){
   if(e)e.spawnAge=0;
   else (this.pendingSpawns??=new Set()).add(event.id);
  }
  if(!e)return;
  if(event.type==='manaFull')e.manaFullAt=event.at;
  if(event.type==='skillInterrupt')e.interruptAt=event.at;
  if(event.type==='hit'&&e.plant&&event.sourceTeam==='zombies'&&event.damageAmount>0&&!event.damageStatus)
   e.zombieContactAt=event.at;
  if(event.type==='woodlandCross')e.sprite.material.color.setHex(0);
  if(event.type==='umberThrowLaunch'&&e.dead)e.deathThrow=event;
  if(event.type==='attack'&&!event.basicMelee)e.attackAt=event.at;
  if(event.type==='reserveImpact')e.reserveImpact=event;
  if(event.type==='rosterContact'){
   const victim=this.entries.get(event.targetId);
   if(victim){victim.zombieContactAt=event.at;victim.rosterImpactAt=event.at;}
  }
  if(event.type==='rosterGroundHit'||event.type===ROSTER_VERDICT)
   for(const victim of this.entries.values())if(event.rows.includes(Math.round(victim.data.lane)))victim.rosterImpactAt=event.at;
  if(event.type==='zomboniCrush')e.crushedAt=event.at;
  if(event.type==='echoStrike')e.echoAt=event.at;
  if(event.type==='death'||event.type==='plantDeath'){
   e.dead=!event.swallowed&&!event.vanished&&!event.frostShattered;
   e.deadAt=event.at;e.deathAge=0;e.meleeVerdict=event.meleeVerdict;
   for(const [kind,group] of e.statusEffects??[])this.statusVfx.remove(e,kind,group);
   e.shadow.position.y=.035;
   if(e.dome)e.dome.visible=e.boundary.visible=false;
  }
 }
 poseBeforeRender(){
  this.suppressAtlasMaterials();
  const restores=[];
  for(const [id,e] of this.entries){
   e.sprite.material.opacity=0;
   e.sprite.material.colorWrite=false;
   e.sprite.material.depthWrite=false;
   if(e.ghost){
    e.ghost.material.opacity=0;
    e.ghost.material.colorWrite=false;
    e.ghost.material.depthWrite=false;
   }
   if(!e.modelWrap)continue;
   const prevVis=e.modelWrap.visible;
   const prevPos=e.modelWrap.position.clone();
   let changed=false;
   const rig3dOverride=Boolean(this.world.bobsled?.collider?.(id)||
    (e.proxyVisibleAfterSync&&!e.sprite.visible&&e.data?.type===YETI));
   if(rig3dOverride&&e.modelWrap.visible){
    e.modelWrap.visible=false;
    changed=true;
   }
   if(e.proxyPosAfterSync){
    const dx=e.sprite.position.x-e.proxyPosAfterSync.x;
    const dy=e.sprite.position.y-e.proxyPosAfterSync.y;
    const dz=e.sprite.position.z-e.proxyPosAfterSync.z;
    if(Math.abs(dx)+Math.abs(dy)+Math.abs(dz)>1e-4){
     e.modelWrap.position.x+=dx;
     e.modelWrap.position.y+=dy;
     e.modelWrap.position.z+=dz;
     changed=true;
    }
   }
   if(changed)restores.push(()=>{e.modelWrap.visible=prevVis;e.modelWrap.position.copy(prevPos);});
  }
  return ()=>{for(const fn of restores)fn();};
 }
 /**
  * Characters are 3D-only. Legacy skill VFX across many modules still build afterimages /
  * ghosts by copying an actor's 2D atlas map onto planes. Those maps are blank stubs, so they
  * would draw nothing useful; this pass disables (material.visible=false) every material that
  * samples a 2D atlas texture — via `.map` or any shader uniform — so no 2D atlas plane is ever
  * submitted for drawing. Runs before each frame from poseBeforeRender().
  */
 suppressAtlasMaterials(){
  const check=m=>{
   if(!m||m.visible===false)return;
   if(!m.uniforms&&m.userData.atlasFreeMap===m.map&&m.map!==undefined)return;
   let atlas=isAtlasTexture(m.map);
   if(!atlas&&m.uniforms)for(const k in m.uniforms){if(isAtlasTexture(m.uniforms[k]?.value)){atlas=true;break;}}
   if(atlas){m.visible=false;m.userData.atlasSuppressed=true;}
   else m.userData.atlasFreeMap=m.map;
  };
  const ghosts=[];
  this.scene.traverse(o=>{
   const m=o.material;
   if(!m)return;
   if(Array.isArray(m))m.forEach(check);else check(m);
   // Legacy atlas afterimage/part-copy planes get a live 3D ghost instead (rig-afterimage.js).
   if(o.isMesh&&!Array.isArray(m)&&m.userData.atlasSuppressed&&!o.userData.atlasProxy)ghosts.push(o);
  });
  this.atlasGhosts??=new AtlasGhosts(this);
  this.atlasGhosts.beginFrame();
  const time=this.world?.visualTime??0;
  for(const mesh of ghosts)this.atlasGhosts.sync(mesh,mesh.material,time);
 }
 recycleShot(e){
  const pool=(this.shotPool??=new Map()),list=pool.get(e.style)??[];
  if(!e.style||list.length>=160){this.remove(e);return;}
  this.scene.remove(e.root);
  list.push(e);pool.set(e.style,list);
 }
 remove(e){
  if(e.model3d?.root)e.model3d.root.removeFromParent();
  if(e.ghost3d){disposeHologram3D(e.ghost3d);e.ghost3d=null;}
  this.scene.remove(e.root);
  e.root.traverse(o=>{
   if(o.geometry&&!o.geometry.userData?.shared3D&&!o.userData.borrowedGeometry&&!this.shared.has(o.geometry))o.geometry.dispose();
   const mats=Array.isArray(o.material)?o.material:o.material?[o.material]:[];
   for(const m of mats)if(!m.userData?.shared3D)m.dispose();
  });
 }
 clear(){this.woodlandVfx?.clear();this.radials.count=0;for(const e of this.entries.values())this.remove(e);for(const e of this.shots.values())this.recycleShot(e);this.entries.clear();this.shots.clear();}
 dispose(){this.scene.remove(this.radials);this.radials.material.dispose();this.radials.dispose();this.catalogPacks.clear();this.catalogPackLoads.clear();this.atlasCache.dispose();this.textures={};this.meta={};for(const texture of this.labelTextures.values())texture.dispose();this.labelTextures.clear();for(const geometry of this.shared)geometry.dispose();this.mouthPose.dispose();this.statusVfx.dispose();}
}
import {PLANT_MOUNTS,FLOWER_POT,plantSlot,plantSlots,baseUnder} from './plant-layers.js';
import {isIlluminated} from './support-plants.js';
