import {KERNEL,KERNEL_VERDICT,cancelKernel,stepKernel,configureKernelTargets} from './kernel-skill.js';
import {CABBAGE,CABBAGE_VERDICT,cancelCabbage,stepCabbage,configureCabbageTargets} from './cabbage-skill.js';
import {plantSlot,plantSlots,sharesPlantCell,missingBase,syncPlantLayers} from './plant-layers.js';
import {SPECIAL_PLANTS,SPECIAL_VERDICT} from './plant-special-specs.js';
import {cancelSpecialPlant,configureSpecialTrial,finishTorchPea,reflectSpecialLob,stepSpecialFrost,stepSpecialPlant,stepSpecialShot,torchPeaMultiplier} from './plant-special.js';
import {SUPPORT_PLANTS,SUPPORT_VERDICTS,isIlluminated,cancelSupportPlant,configureSupportTargets,stepSupportPlant,stepPlanternPassives} from './support-plants.js';
import {OFFENSE_PLANTS,OFFENSE_VERDICT,cancelPlantOffense,configureOffenseTrial,stepOffenseShot,stepPlantOffense} from './plant-offense.js';
import {ECONOMY_PLANTS,ECONOMY_VERDICT,cancelEconomyPlant,configureEconomyTrial,stepEconomyPlant} from './economy-plants.js';
import {PUMPKIN,PUMPKIN_ARMOR,PUMPKIN_VERDICT,isPumpkin,pumpkinCompanion,pumpkinBlock,cancelPumpkin,stepPumpkin,configurePumpkinTargets} from './pumpkin-skill.js';
import {SPIKE_PLANTS,SPIKE_VERDICTS,cancelSpikeSkill,configureSpikeTargets,recordSpikeReflection,stepSpikeSkill} from './spike-skills.js';
import {BLOOM,FIREWORK,cancelBloomSkill,checkBloomCast,configureBloomTargets,fireworkSplashDelay} from './bloom-skill.js';
import {configureShellTargets,pullShellProjectile,shellDamageFactor,tickShellZombie} from './shell-zombie-skill.js';
import {RULES,PLANTS,DOOM_SHROOM,IMP_ZOMBIE,MIRE_ZOMBIE,NEWSPAPER_ZOMBIE,PIXEL_ZOMBIE,POLE_ZOMBIE,POTATO_MINE,RED_ZOMBIE,SNAPPING_VINE,UMBER_MUSHROOM,WOODLAND_MUSHROOM,ZOMBONI_ZOMBIE,cellX,laneZ,seededRandom,priceFor} from './config.js';
import {nextLevelCost,rollShopStar,autochessNextLevelCost,autochessPopCap,autochessShopOdds} from './shop-rules.js';
import {ROOM_ARENA,SOLO_ARENA,inArena} from './arena-layout.js';
import * as Clash from './card-clash.js';
import {AUTOCHESS,BOARD_MID_X,advanceToNextPrep,autoAttackRange,beginAutoCombat,checkAutoRoundEnd,
  findPrepTargetOrBlocker,gainAutoMana,initAutoChess,isCastingSkill,isConsumableUnit,isInPrepHalf,laneToZ,lockSkillTimers,
  driftAutoShot,rollAutoCard,roundPoints,seedSoloFormation,sellPriceFor,setUnitWorldPos,stepAutoBolt,stepAutoChessAI,stepAutoChessUnit,
  stepMeleeTrial,teamPopCap,teamPopCount,unitBodyRadius,unitMaxMp,usesAutoMelee,zToLane} from './autochess.js';
import {doomBlocksPlant,stepDoom,syncDoomCraters} from './doom-skill.js';
import {configurePotatoTargets,stepPotatoClones} from './potato-skill.js';
import {CACTUS,configureCactusTargets,stepCactusShot,stepCactusWound} from './cactus-skill.js';
import {THREEPEATER,mouthTiming,shotPreparing} from './shooter-mouth.js';
import {REPEATER,configureRepeaterTargets,endRepeater,plantRepeaterMine,stepRepeaterBolt,stepRepeaterExecution,stepRepeaterVines} from './repeater-skill.js';
import {configureThreepeaterTargets,stepThreepeaterShot} from './threepeater-skill.js';
import {CHOMPER,GLOOM_SHROOM,PUFF_SHROOM,SEA_SHROOM,SKILL_PLANTS,SPLIT_PEA,STARFRUIT} from './plant-skill-projectiles.js';
import {configureSplitTargets,stepSplitShot,stepSplitTraps} from './split-pea-skill.js';
import {configurePuffTargets,sharePuffDamage,stepPuffFields,stepPuffInfections,stepPuffShot} from './puff-shroom-skill.js';
import {cancelSeaSkill,configureSeaTargets,stepSeaJellies,stepSeaRites,stepSeaShot} from './sea-shroom-skill.js';
import {cancelStarSkill,configureStarTargets,stepStarRites,stepStarShot} from './starfruit-skill.js';
import {cancelChomperSkill,configureChomperTargets,stepChomperPools,stepChomperRites} from './chomper-skill.js';
import {cancelGloomSkill,configureGloomTargets,stepGloomRites} from './gloom-shroom-skill.js';
import {FORTRESS_PLANTS,absorbAmberAttack,cancelFortress,configureFortressTargets,recordFortressBlock,
 stepFortressFields,stepFortressRites} from './nut-fortress-skill.js';
import {MELON_PLANTS,cancelMelon,configureMelonTargets,stepMelonRites} from './melon-skill.js';
import {GARLIC,GARLIC_VERDICT,clearGarlicCasts,configureGarlicTargets,startGarlic,stepGarlicCasts} from './garlic-skill.js';
import {COB,cancelCob,castCob,configureCobTargets,stepCobCasts} from './cob-skill.js';
import {GATLING,configureGatlingTargets,stepGatlingFields} from './gatling-skill.js';
import {BACKUP_DANCER,cancelDancer,configureDancerTargets} from './backup-dancer-skill.js';
import {DOLPHIN_RIDER,cancelDolphin,configureDolphinTargets,stepDolphinWater} from './dolphin-skill.js';
import {DANCE_KING,cancelKing,configureKingTargets,recordFallenGuard} from './dance-king-skill.js';
import {SNORKEL,cancelSnorkel,configureSnorkelTargets,snorkelDecoys,snorkelProjectileStep,stepSnorkelWater} from './snorkel-skill.js';
import {JACK,cancelJack,captureJackProjectile,configureJackTargets,stepJackPayloads,stepJackRetreats} from './jack-skill.js';
import {FLAG,cancelFlag,configureFlagTargets,stepFlagCasts} from './flag-skill.js';
import {CONE,configureConeTargets,tickCone} from './cone-skill.js';
import {BUCKET,configureBucketTargets,tickBucket} from './bucket-skill.js';
import {DUCKY,configureDuckyTargets,tickDucky} from './ducky-skill.js';
import {armoredDucky,configureArmoredDuckyTargets,tickArmoredDucky} from './armored-ducky-skill.js';
import {isOrdinaryProjectile,reportProjectileContact} from './projectile-flight.js';
import {stepVines} from './vine-skill.js';
import {cancelWoodlandSkill,checkWoodlandCast,configureWoodlandTargets,stepWoodlandMarks} from './woodland-mushroom-skill.js';
import {frostBoltStatus,stepFrostArc,stepFrostFields,stepFrostPrisons} from './frost-skill.js';
import {endUmberSkill} from './umber-mushroom-skill.js';
import {configureMireTargets,isMireHidden,mireMoveFactor,tickMires} from './mire-zombie-skill.js';
import {configureNewspaperTargets,tickNewspaperEffects} from './newspaper-zombie-skill.js';
import {configurePoleTargets,tickPoleEffects} from './pole-zombie-skill.js';
import {configureRedTargets,tickRedEffects} from './red-zombie-skill.js';
import {configureImpTargets,tickImpActions} from './imp-zombie-skill.js';
import {BALLOON,cancelBalloon,checkBalloonCast,configureBalloonTargets} from './balloon-skill.js';
import {POGO,cancelPogo,checkPogoCast,configurePogoTargets} from './pogo-skill.js';
import {BUNGEE,cancelBungee,checkBungeeCast,configureBungeeTargets} from './bungee-skill.js';
import {YETI,cancelYeti,checkYetiCast,configureYetiTargets} from './yeti-skill.js';
import {configureFinalRosterTrial,finishFinalRoster,hasFinalRoster,stepFinalRoster} from './final-roster-skill.js';
import {ROSTER_VERDICT} from './final-roster-cards.js';
import {DIGGER,cancelDigger,checkDiggerCast,configureDiggerTargets,diggerEmerge} from './digger-skill.js';
import {BOBSLED,cancelSled,checkSledTeam,configureSledTargets,syncSledCrew} from './bobsled-skill.js';
import {configureZomboniTargets,tickZomboniSnow} from './zomboni-zombie-skill.js';
import {configurePixelTargets,tickPixelEffects} from './pixel-zombie-skill.js';
import {runAbility} from './abilities.js';
import {CLASSIC_PLANTS} from './classic-plants.js';
import {RESERVE_PLANTS,RESERVE_ZOMBIES} from './reserve-cards.js';
import {ALMANAC_PLANTS,ALMANAC_ZOMBIES} from './almanac-cards.js';
import {MELEE_ZOMBIES} from './melee-cards.js';
import {collectAlmanacGold,configureAlmanacTrial,impactAlmanacShot,interceptPlantLob} from './almanac-skills.js';
import {configureReserveTargets,restoreReserveCharm} from './reserve-skills.js';
import {amplifyPea,classicDamage,configureClassicTargets,finishClassicWind} from './classic-plant-skills.js';
import {configureNormalTargets,tickNormalZombie} from './normal-zombie-skill.js';
import {endMeleeCast} from './zombie-melee-cast.js';
import {BalanceRules,BASELINE_BALANCE} from './balance.js';
import {EFFECTS, StatusManager, STATUS_TYPES, blocksAction, canAttack, canMove, defenseFactor, isAirborne, normalAccuracy, statusOf} from './statuses.js';
import {configureStatusTrial, STATUS_TRIALS} from './status-trial.js';
import {alternateChargeLanding,configureChargerTargets,endCharge} from './charger-zombie-skill.js';
import {tickKnockFlight} from './knock-motion.js';
import {absorbShield,shieldIsThrown,captureShieldProjectile,configureShieldTargets,reflectSteelDomain,shieldDamageFactor,shieldValue,tickShieldSkill} from './shield-zombie-skill.js';
import {blocksCell,columnAt,footprint,footprintRadius,keepOnBoard,laneDistance,laneGap,radialContactDistance,setCell,xDistance,xGap} from './board-occupancy.js';
export const MATCH={duration:600,rushAt:480,startingCoins:30,income:4,refreshCost:2,enchantCost:3};
export const ZOMBIES={normal:{name:'普通僵尸',hp:340,damage:20,speed:.38,shield:0,balance:{attackCurve:[1,1,1,1.5,1.5],intervalCurve:[1,2/3,2/3,2/3,2/3],moveCurve:[1,1.25,1.25,1.25,1.25]}},charger:{name:'冲锋僵尸',hp:260,damage:16,speed:.58,shield:0},shield:{name:'护盾僵尸',hp:390,damage:18,speed:.28,shield:180},shell:{name:'驮壳僵尸',hp:540,damage:18,speed:.25,shield:0,portrait:'character-catalog/recovered-actions/shell.png'}};
ZOMBIES[MIRE_ZOMBIE]={name:'沼地僵尸',hp:370,damage:20,speed:.34,shield:0,portrait:'character-catalog/mire-zombie.png'};
ZOMBIES[NEWSPAPER_ZOMBIE]={name:'读报僵尸',hp:355,damage:20,speed:.35,shield:0,portrait:'character-catalog/classic-zombies/classic-newspaper.png'};
ZOMBIES[POLE_ZOMBIE]={name:'撑杆僵尸',hp:345,damage:22,speed:.44,shield:0,portrait:'character-catalog/classic-zombies/classic-pole-vaulting.png'};
ZOMBIES[RED_ZOMBIE]={name:'红衫僵尸',hp:350,damage:23,speed:.42,shield:0,portrait:'character-catalog/male-cartoon-zombie.png'};
ZOMBIES[IMP_ZOMBIE]={name:'小鬼僵尸',hp:210,damage:14,speed:.68,shield:0,portrait:'character-catalog/completed-previews/classic-imp.png'};
ZOMBIES[ZOMBONI_ZOMBIE]={name:'冰车僵尸',hp:560,damage:90,speed:.58,shield:0,ability:'crush',portrait:'character-catalog/completed-previews/classic-zomboni.png'};
ZOMBIES[PIXEL_ZOMBIE]={name:'绿衣像素僵尸',hp:310,damage:12,speed:.40,shield:0,portrait:'character-catalog/chibi-zombie.png'};
Object.assign(ZOMBIES,RESERVE_ZOMBIES);
Object.assign(ZOMBIES,ALMANAC_ZOMBIES);
Object.assign(ZOMBIES,MELEE_ZOMBIES);
const opposite=t=>t==='plants'?'zombies':'plants';
const BLIND_RANGE = RULES.cell + .08;
const incomingFace=(unit,dx)=>dx*unit.direction>0?'rear':'front';

export function rosterStats(key,star,balance=BASELINE_BALANCE){
 const plant=Object.hasOwn(PLANTS,key);
 return balance.unitStats(plant?PLANTS[key]:ZOMBIES[key],star,{plant});
}

export class Duel{
constructor({team='plants',ai=true,training=false,starter=true,fullBoard=false,autoChess=false,cardClash=false,soloArena=false,seed=718,balance=BASELINE_BALANCE,waterLanes,plantTerrain,deckId,customCards,decks,aiDeckId,waiting=false,skipMulligan=false,hotseat=false}={}){
  if(cardClash)autoChess=false;
  this.fullBoard=fullBoard||autoChess||Boolean(cardClash);
  this.autoChess=Boolean(autoChess);
  this.soloArena=Boolean(autoChess&&soloArena&&!training);
  this.arena=this.soloArena?SOLO_ARENA:ROOM_ARENA;
  this.balance=balance instanceof BalanceRules?balance:new BalanceRules(balance);
  this.waterLanes=waterLanes;
  this.plantTerrain=plantTerrain;
  this.criticalRandom=seededRandom(seed^0x71b845c3);
  this.regularCriticalRandom=seededRandom(seed^0xc2b2ae35);
  this.duel=true;this.playerTeam=team;this.aiTeam=ai?opposite(team):null;this.training=training;this.phase=training?'combat':'prep';this.time=0;this.combatStartedAt=0;this.garlicTime=0;this.units=[];this.occupiedCells=[];this.projectiles=[];this.zones=[];this.events=[];this.nextId=1;this.rng=seededRandom(seed);this.economy={plants:MATCH.startingCoins,zombies:MATCH.startingCoins};this.levels={plants:0,zombies:0};this.shops={plants:[],zombies:[]};this.incomeClock=0;this.aiClock=0;this.winner=null;this.resultReason='';this.rush=false;this.kills=0;this.source={types:ZOMBIES};
  if(cardClash&&!training){
   this.hotseat=Boolean(hotseat);
   Clash.initCardClash(this,{deckId,customCards,decks,aiDeckId,waiting,skipMulligan});
  }else if(this.autoChess){
   initAutoChess(this);
   if(this.soloArena&&starter)seedSoloFormation(this);
  }else{
   for(const t of ['plants','zombies'])this.shops[t]=Array.from({length:4},(_,i)=>this.rollCard(t,i));
   if(starter)for(const t of ['plants','zombies'])for(const lane of [1,4,7])this.addUnit(t,t==='plants'?['pea','frost','bloom'][Math.floor(lane/3)]:'normal',1,lane,t==='plants'?1:5);
  }
  this.events=[];
 }
 get plants(){return this.units.filter(u=>u.kind);}
 get zombies(){return this.units.filter(u=>u.type);}
 mires=[];
 frostFields=[];
 vineFragments=[];
 vineRollers=[];
 doomCraters=[];
 specialReady={};
 specialFrost=[];
 doomCasts=[];
 potatoClones=[];
 repeaterVines=[];
 gatlingFields=[];
 plantFields=[];
 seaRites=[];
 starRites=[];
 chompRites=[];
 gloomRites=[];
 fortressRites=[];
 melonRites=[];
 garlicCasts=[];
 combatStartedAt=0;
 dolphinWater=[];
 snorkelWater=[];
 jackPayloads=[];
 doomNuke=null;
 newsSheets=[];
 newsBlackout=null;
 poleShots=[];
 statusFields=[];
 zomboniSnow=[];
 zomboniRingouts=[];
 pixelFoils=[];
 redRingouts=[];
 damageSources=new Map();
 get combatTime(){return this.phase==='prep'?0:Math.max(0,this.time-(this.combatStartedAt??0));}
 get timeLimit(){
  if(this.training)return Infinity;
  if(this.autoChess)return this.time+(this.phaseTimeLeft??0);
  if(this.cardClash)return Infinity;
  return MATCH.duration;
 }
 get statuses(){return this.statusManager ??= new StatusManager(this);}
 get demoHost(){return this.units.find(u=>u.id===this.lab?.hostId);}
 warnings(){return [];}
 emit(type,data={}){this.events.push({...data,type,at:data.at??this.time});if(this.events.length>3000)this.events.shift();}
 drain(){return this.events.splice(0);}
 enemies(u){return this.units.filter(z=>z.team!==u.team&&z.hp>0&&!z.jackRetreat);}
 damage(u){return this.statuses.damage(u);}
 rollCritical(regular=false){return this.balance.rollCritical(regular?this.regularCriticalRandom:this.criticalRandom,regular);}
 canMove(u,{interruptMelee=false}={}){return (interruptMelee||!u.meleeCast||u.type==='shell')&&!u.finaleLock&&!u.pixelCast&&!u.pixelCollapse&&!u.impAction&&!u.vineSwallow&&!u.poleCast&&!u.redFlash&&!u.redPunch&&!u.redAscend&&!u.newsTear&&!u.mireCast&&!u.mireSink?.execute&&this.time>=u.frozenUntil&&canMove(u,this.time);}
 canAttack(u){return (!u.finaleLock||u.finaleLock.allowsAttack)&&!u.pixelCollapse&&!u.vineSwallow&&!u.newsTear&&!u.mireCast&&!u.mireSink?.full&&this.time>=u.frozenUntil&&canAttack(u,this.time);}
 canBasicAttack(u){return this.canAttack(u)&&!blocksAction(u,'blocksBasicAttack',this.time);}
 blocksMobility(u){return blocksAction(u,'blocksMobility',this.time);}
 rollBasicHit(u){const accuracy=normalAccuracy(u,this.time);return accuracy>=1||this.rng()<accuracy;}
 basicStrike(u,target,damage,options){if(this.canBasicAttack(u)&&this.rollBasicHit(u))return this.strike(u,target,damage,{...options,regularCritical:true});}
 cancelSkill(u){
  const wasInterrupted=this.autoChess&&this.phase==='combat'&&u.hp>0&&
   (u.manaWindup||u.manaCastActive&&isCastingSkill(u));
  delete u.manaWindup;
  delete u.basicMelee;
  cancelSpecialPlant(this,u);
  finishFinalRoster(this,u);
  endMeleeCast(this,u,true);
  cancelBloomSkill(this,u);
  cancelWoodlandSkill(this,u);
  cancelDancer(this,u);
  cancelDolphin(this,u);
  cancelKing(this,u);
  cancelSnorkel(this,u);
  cancelJack(this,u);
  cancelFlag(this,u);
  cancelSeaSkill(this,u);
  cancelStarSkill(this,u);
  cancelChomperSkill(this,u);
  cancelGloomSkill(this,u);
  cancelFortress(this,u);
  cancelSpikeSkill(this,u);
  cancelPumpkin(this,u);
  cancelKernel(this,u);
  cancelCabbage(this,u);
  cancelSupportPlant(this,u);
  cancelPlantOffense(this,u);
  cancelEconomyPlant(this,u);
  cancelMelon(this,u);
  cancelCob(this,u);
  cancelSled(this,u);
  cancelDigger(this,u);
  cancelYeti(this,u);
  cancelBalloon(this,u);
  cancelPogo(this,u);
  cancelBungee(this,u);
  if(u.almanacCast)delete u.reserveActionAt;
  delete u.almanacCast;
  delete u.reserveCast;
  delete u.reserveSubmerged;
  delete u.frostSpray;
  delete u.classicBurst;
  delete u.cactusCast;
  delete u.mouthReleasedAt;
  delete u.mouthReleasedDirection;
  delete u.repeaterFollow;
  delete u.gatlingBurst;
  if(u.skill?.kind===UMBER_MUSHROOM)endUmberSkill(this,u);
  else if(u.skill?.kind===REPEATER)endRepeater(this,u);
  else if(u.skill)u.skill=null;
  if(wasInterrupted){
   u.manaCastActive=false;
   lockSkillTimers(u);
   this.emit('skillInterrupt',{id:u.id,team:u.team,kind:u.kind??u.type,x:u.x,lane:u.lane});
  }
 }
 releaseGrabbed(u){
  if(!u.grabbedBy)return;
  const holder=this.units.find(unit=>unit.id===u.grabbedBy);
  if(holder?.skill?.kind===UMBER_MUSHROOM)endUmberSkill(this,holder);
  delete u.grabbedBy;
 }
 applyStatus(u,effect){
  if(u?.knockFlight?.airborne&&effect.kind==='stun'&&!effect.then&&u.hp>0&&Number.isFinite(effect.duration)&&effect.duration>0){
   const pending=u.knockFlight.stun??0;
   u.knockFlight.stun=effect.extend?pending+effect.duration:Math.max(pending,effect.duration);
   return true;
  }
  if(!this.statuses.apply(u,effect))return false;
  if(effect.kind==='timeStop')return true;
  const confusion=effect.kind==='blind'&&effect.missChance===undefined;
  if(!this.canAttack(u)&&!(u.meleeCast?.kind==='normal'&&u.meleeCast.star===4)){this.cancelSkill(u);u.mode='idle';}
  if(confusion||effect.kind==='weightless'){endMeleeCast(this,u,true);cancelBloomSkill(this,u);if(u.skill?.star!==3)cancelWoodlandSkill(this,u);}
  if(!this.canMove(u)||!this.canAttack(u)||confusion||effect.kind==='foundation')endCharge(this,u);
  if(!this.canMove(u))this.releaseGrabbed(u);
  return true;
 }
 beginAbility(u){this.applySkillStatus(u,u,true);}
 applySkillStatus(u,target,onCast,deferStun=false){
  const effect=u.skillStatus;
  if(!effect||u.skillStatusUsed||Boolean(STATUS_TYPES[effect.kind]?.positive)!==onCast)return;
  if(deferStun&&effect.kind==='stun'&&Number.isFinite(effect.duration)&&effect.duration>0){
   if(effect.once)u.skillStatusUsed=true;
   return effect.duration;
  }
  if(this.applyStatus(target,{...effect,source:u.id})&&effect.once)u.skillStatusUsed=true;
 }
 attackContext(u,melee=false){
  const blind=u.statuses?.find(status=>status.kind==='blind'&&status.missChance===undefined&&
   status.started<=this.time&&status.until>this.time+1e-8);
  return {source:u.id,targetTeam:blind?u.team:opposite(u.team),melee,airborne:isAirborne(u,this.time),
   ...(blind?{blindOrigin:{x:u.x,lane:u.lane}}:{})};
 }
 // Pure predicate behind targets(): cheap team/hp/id checks run first so scans over many units
 // reject most candidates before the costlier mire/pumpkin/layer/airborne checks.
 isTarget(target,{source,targetTeam,melee,airborne,blindOrigin,includeArmor=false}){
  if(target.team!==targetTeam||!(target.hp>0)||target.jackRetreat||target.id===source)return false;
  if(target.mireCast&&isMireHidden(target,this.time)&&!isIlluminated(this,target))return false;
  if(!includeArmor&&isPumpkin(target)&&pumpkinCompanion(this,target))return false;
  if(melee){
   const slot=plantSlot(target);
   if((slot==='base'||slot==='support')&&this.plantSlots(target.lane,columnAt(target.x),target.team).main)return false;
   if(isAirborne(target,this.time)!==airborne)return false;
  }
  return !blindOrigin||(laneDistance(target,blindOrigin.lane)===0&&xDistance(target,blindOrigin.x)<=BLIND_RANGE);
 }
 targets(attack){
  const out=[];
  for(const target of this.units)if(this.isTarget(target,attack))out.push(target);
  return out;
 }
 basicProjectileTargets(attack){return [...this.targets(attack),...snorkelDecoys(this,attack)];}
 projectileTarget(id,attack){if(id!=null)return this.units.find(unit=>unit.id===id&&unit.hp>0&&!unit.jackRetreat)??snorkelDecoys(this,attack).find(unit=>unit.id===id);}
 totalHp(team){return this.units.filter(u=>u.team===team&&u.hp>0&&!u.jackRetreat).reduce((s,u)=>s+u.hp,0);}
 rollCard(team,slot){
  if(this.autoChess)return rollAutoCard(this,team);
  const keys=Object.keys(team==='plants'?PLANTS:ZOMBIES),star=rollShopStar(this.levels[team],this.rng());
  return {unit:keys[slot??Math.floor(this.rng()*keys.length)],star};
 }
 addUnit(team,key,star,lane,col){const plant=!!PLANTS[key],base=rosterStats(key,star,this.balance);const nativeAbility=plant?key:(ZOMBIES[key].ability??'bite');const mode=key===IMP_ZOMBIE||key===ZOMBONI_ZOMBIE||RESERVE_ZOMBIES[key]?'idle':'walk';const u={id:this.nextId++,team,direction:team==='plants'?1:-1,...(plant?{kind:key}:{type:key}),nativeAbility,abilityId:nativeAbility,star,lane,col,x:cellX(col),...base,hp:base.maxHp,range:plant?PLANTS[key].range:.8,shield:base.initialShield,cooldown:0,mode,level:1,slowUntil:0,frozenUntil:0,statuses:[],get poisons(){return this.statuses.filter(s=>s.kind==='poison');},rebirthLeft:0,mp:0,maxMp:unitMaxMp(key)};
  if(CLASSIC_PLANTS[key]?.behavior.action==='sun')u.classicGrowthAt=this.time;
  if(key===BALLOON)u.almanacFlying=true;
  if(ALMANAC_ZOMBIES[key]||MELEE_ZOMBIES[key]||key==='shell'||key===PIXEL_ZOMBIE)u.mode='idle';
  setCell(u,lane,col);
  if(this.autoChess){u.z=laneToZ(u.lane);lockSkillTimers(u);}
  // Projectiles and persistent effects can outlive the attacker.
  this.damageSources.set(u.id,team);
  this.units.push(u);
  if(plantSlot(u)&&plantSlot(u)!=='main')syncPlantLayers(this);
  return u;
 }
 walkToward(u,target,dt){
  const gap=xGap(u,target);
  if(gap<=.72||u.speed<=0)return;
  const direction=Math.sign(target.x-u.x),radius=footprintRadius(u);
  const outsideBoard=!this.fullBoard&&target.x<cellX(0)&&direction<0;
  const boardDistance=outsideBoard?Infinity:Math.max(0,(cellX(direction<0?radius:RULES.cols-1-radius)-u.x)*direction);
  let distance=Math.min(gap-.7,u.speed*dt*mireMoveFactor(u)*this.statuses.movementFactor(u),boardDistance);
  for(const unit of this.units){
   if(unit===u||unit===target||unit.hp<=0||!(radius||footprintRadius(unit)||unit.knockFlight))continue;
   const flight=unit.knockFlight;
   const obstacle=flight?{...unit,x:flight.toX,lane:flight.toLane}:unit;
   if(laneGap(u,obstacle)!==0||(obstacle.x-u.x)*direction<=0||(!flight&&isAirborne(unit,this.time)))continue;
   distance=Math.min(distance,Math.max(0,xGap(u,obstacle)-RULES.cell));
  }
  if(distance<=0)return;
  u.direction=direction;u.x+=direction*distance;u.col=columnAt(u.x);u.mode='walk';
 }
 faceArenaOpponent(u){
  if(this.arrangeLocked(u)||u.woodlandBasic||u.biteSwing||u.classicBurst||u.cactusCast)return;
  let target=null,lane=Infinity,gap=Infinity;
  for(const enemy of this.targets(this.attackContext(u))){
   if(enemy.team===u.team||enemy.grabbedBy)continue;
   const d=laneGap(u,enemy),x=xGap(u,enemy);
   if(d<lane||d===lane&&(x<gap||x===gap&&enemy.id<target?.id)){target=enemy;lane=d;gap=x;}
  }
  if(target)u.direction=Math.sign(target.x-u.x)||u.direction;
 }
 playCard(team,index,x,z){return Clash.playCard(this,team,index,x,z,rosterStats);}
 cardPreviewAt(team,index,x,z){return Clash.cardPreviewAt(this,team,index,x,z);}
 mulliganCard(team,index){
  if(this.phase==='mulligan')return Clash.toggleOpeningMulligan(this,team,index);
  return Clash.mulliganCard(this,team,index);
 }
 confirmMulligan(team){return Clash.confirmOpeningMulligan(this,team);}
 castOverdrive(team){return Clash.castOverdrive(this,team);}
 sendEmote(team,id){return Clash.sendEmote(this,team,id);}
 selectDeck(team,deckId,cards){
  if(!this.cardClash)return {ok:false,message:'当前模式没有卡组'};
  if(!['waiting','mulligan'].includes(this.phase)||this.openingMulligan?.ready?.[team])return {ok:false,message:'开战后不能更换卡组'};
  const res=Clash.selectCardClashDeck(this,team,Array.isArray(cards)&&cards.length?{deckId,customCards:cards}:deckId);
  if(this.openingMulligan)this.openingMulligan.marked[team]=[];
  return res;
 }
 summary(){return this.cardClash?Clash.matchSummary(this):null;}
 start(){
  if(this.cardClash){
   if(this.phase==='waiting'){this.phase='mulligan';return true;}
   return Clash.startCardClashCombat(this);
  }
  if(this.autoChess){
   if(this.phase!=='prep')return false;
   if(this.aiTeam)stepAutoChessAI(this);
   return beginAutoCombat(this);
  }
  if(this.phase!=='prep')return false;
  this.combatStartedAt=this.time;
  this.phase='combat';
  for(const u of this.units){
   if(u.classicGrowthAt!==undefined)u.classicGrowthAt=this.time;
   startGarlic(this,u);
  }
  return true;
 }
 setReady(team,value=true){
  if(!this.autoChess||this.phase!=='prep'||!Object.hasOwn(this.ready,team))return {ok:false,message:'当前不是备战阶段'};
  this.ready[team]=Boolean(value);
  if(this.aiTeam&&team===this.playerTeam&&this.ready[team]){
   stepAutoChessAI(this);
   this.ready[this.aiTeam]=true;
  }
  if(this.ready.plants&&this.ready.zombies)beginAutoCombat(this);
  return {ok:true,ready:{...this.ready}};
 }
 canArrange(){
  if(this.cardClash)return false;
  if(this.autoChess)return !this.training&&this.phase==='prep';
  return !this.newsBlackout?.landed&&(this.training||((this.phase==='prep'||this.phase==='combat')&&this.combatTime<MATCH.rushAt));
 }
 legal(lane,col){
  return Number.isInteger(lane)&&lane>=0&&lane<RULES.lanes&&Number.isInteger(col)&&col>=0&&col<RULES.cols;
 }
 placementLegal(unit,lane,col){
  return footprint(unit,lane,col).every(cell=>this.legal(cell.lane,cell.col))&&!missingBase(this,unit,lane,col);
 }
 plantSlots(lane,col,team){return plantSlots(this,lane,col,team);}
 rememberPlantCells(unit){
  if(!unit?.kind||unit.skipBoardOccupancy)return;
  for(const cell of footprint(unit)){
   if(!this.occupiedCells.some(occupied=>occupied.lane===cell.lane&&occupied.col===cell.col))
    this.occupiedCells.push({...cell});
  }
 }
 placementBlockers(unit,lane,col,except=[],{sameTeamOnly=false,includeReserved=false}={}){
  const cells=footprint(unit,lane,col);
  const blockers=this.units.filter(q=>q.hp>0&&!q.jackRetreat&&q!==unit&&!except.includes(q)&&(!sameTeamOnly||q.team===unit.team)&&!sharesPlantCell(unit,q)&&cells.some(cell=>blocksCell(q,cell)));
  const occupied=includeReserved?this.occupiedCells.filter(occupied=>cells.some(cell=>cell.lane===occupied.lane&&cell.col===occupied.col)):[];
  return blockers.concat(occupied.map(cell=>({boardOccupancy:true,...cell})));
 }
 arrangeLocked(u,{interruptMelee=false}={}){return u.finaleLock||u.garlicCastId!==undefined||u.rebirthLeft>0||u.almanacCast||u.reserveCast||u.reserveCharm||u.danceCast||u.rosterCast||u.dolphinCast||u.kingCast||u.snorkelCast||u.jackCast||u.flagCast||u.jackRetreat||[BLOOM,COB,PUMPKIN,KERNEL,CABBAGE,...SUPPORT_PLANTS,...OFFENSE_PLANTS,...ECONOMY_PLANTS,...SPECIAL_PLANTS,'nut','melee',WOODLAND_MUSHROOM,UMBER_MUSHROOM,SNAPPING_VINE,DOOM_SHROOM,POTATO_MINE,REPEATER,GATLING,THREEPEATER,...SKILL_PLANTS,...FORTRESS_PLANTS,...MELON_PLANTS,...SPIKE_PLANTS].includes(u.skill?.kind)||u.vineSwallow||u.grabbedBy||u.charge||u.chargeHeldBy||u.knockFlight||u.meleeCast&&!interruptMelee||u.mireCast||u.mireSink||u.newsTear||u.poleCast||u.redFlash||u.redPunch||u.redAscend||u.impAction||u.yetiCast||u.diggerCast||u.balloonCast||u.pogoCast||u.bungeeCast||u.sledCast||u.zomboniCast||u.pixelCast||u.pixelCollapse;}
 refresh(team){
  const cost=this.autoChess?AUTOCHESS.refreshCost:MATCH.refreshCost;
  if(!Object.hasOwn(this.shops,team)||this.training||!this.canArrange())return {ok:false,message:'当前不能刷新商店'};
  if(this.economy[team]<cost)return {ok:false,message:`刷新需要 ${cost} 金币`};
  this.economy[team]-=cost;
  this.shops[team]=this.shops[team].map(()=>this.rollCard(team));
  return {ok:true};
 }
 upgradeLevel(team){
  if(!Object.hasOwn(this.levels,team)||this.training||!this.canArrange())return {ok:false,message:'当前不能升级'};
  const level=this.levels[team],cost=this.autoChess?autochessNextLevelCost(level):nextLevelCost(level);
  if(cost===undefined)return {ok:false,message:'已达到最高等级'};
  if(this.economy[team]<cost)return {ok:false,message:`升级需要 ${cost} 金币`};
  this.economy[team]-=cost;
  this.levels[team]=level+1;
  return this.autoChess?{ok:true,level:level+1,popCap:autochessPopCap(level+1)}:{ok:true,level:level+1};
 }
 placementPreviewAt(team,index,x,z){
  if(!Number.isInteger(index)||index<0||index>3)return {ok:false,message:'卡槽无效'};
  const c=this.shops[team]?.[index];
  if(!c)return {ok:false,message:'请先选择有效卡牌'};
  if(!this.canArrange())return {ok:false,message:'备战阶段才可布阵'};
  if(!Number.isFinite(x)||!Number.isFinite(z))return {ok:false,message:'落点无效'};
  if(this.economy[team]<priceFor(c.star))return {ok:false,message:'金币不足'};
  const incoming={team,...(team==='plants'?{kind:c.unit}:{type:c.unit}),star:c.star};
  return this.deploymentPreviewAt(incoming,x,z);
 }
 deploymentBoundaryMessage(team,x,z,radius){
  if(!inArena(x,z,radius,this.arena))return '请把单位的占地范围完整放在场地内';
  if(!(this.soloArena&&team===this.playerTeam)&&!isInPrepHalf(team,x,z,radius,this.arena))
   return '备战期只能在己方半场布阵，开战后可跨中线';
  return null;
 }
 deploymentPreviewAt(incoming,x,z){
  const {team}=incoming;
  const radius=unitBodyRadius(incoming),range=autoAttackRange(incoming);
  const message=this.deploymentBoundaryMessage(team,x,z,radius);
  if(message)return {ok:false,message,radius,range};
  const {mergeCandidate:q,blockers}=findPrepTargetOrBlocker(this,incoming,x,z);
  if(q)return {ok:true,incoming,q,x:q.x,z:laneToZ(q.lane),radius,range,slot:plantSlot(incoming)};
  if(blockers.length)return {ok:false,message:'同层单位占地重叠，请留出空间',radius,range};
  const pop=teamPopCount(this,team),cap=teamPopCap(this,team);
  if(pop>=cap)return {ok:false,message:`上阵人数已满（${pop}/${cap}），请升商店等级或合成/出售单位`,radius,range};
  return {ok:true,incoming,q:null,x,z,radius,range,slot:plantSlot(incoming)};
 }
 placeAt(team,index,x,z){
  if(!this.autoChess)return this.place(team,index,Math.round(zToLane(z)),columnAt(x));
  const result=this.placementPreviewAt(team,index,x,z);
  if(!result.ok)return result;
  const {q}=result,c=this.shops[team][index];
  if(q&&!this.merge(q,null))return {ok:false,message:'单位当前无法合并'};
  this.economy[team]-=priceFor(c.star);
  let u=q;
  if(!u){
   u=this.addUnit(team,c.unit,c.star,zToLane(result.z),columnAt(result.x));
   setUnitWorldPos(u,result.x,result.z,this.arena);
   if(u.kind)u.terrainSupported=true;
   this.emit('plant',{id:u.id,x:u.x,lane:u.lane,kind:u.kind||'nut',card:u.kind??u.type,zombieType:u.type,star:u.star});
  }
  this.shops[team][index]=this.rollCard(team);
  if(u.kind)syncPlantLayers(this);
  return {ok:true,id:u.id};
 }
 movePreviewAt(team,id,x,z){
  const u=this.units.find(unit=>unit.id===id&&unit.team===team&&unit.hp>0);
  if(!this.canArrange()||!u)return {ok:false,message:'备战阶段才可调整站位'};
  if(!Number.isFinite(x)||!Number.isFinite(z))return {ok:false,message:'落点无效'};
  const radius=unitBodyRadius(u),range=autoAttackRange(u);
  const message=this.deploymentBoundaryMessage(team,x,z,radius);
  if(message)return {ok:false,message,radius,range};
  const {mergeCandidate:q,blockers}=findPrepTargetOrBlocker(this,u,x,z,u.id);
  if(q)return {ok:true,u,q,merge:true,x:q.x,z:laneToZ(q.lane),radius,range};
  if(blockers.length>1)return {ok:false,message:'同层单位占地重叠，请留出空间',radius,range};
  if(blockers.length===1){
   const other=blockers[0];
   // Allow clean swap when dropping directly onto a single teammate if old spot fits them
   const oldX=u.x,oldZ=laneToZ(u.lane);
   const otherZ=laneToZ(other.lane);
   if(this.deploymentBoundaryMessage(team,oldX,oldZ,unitBodyRadius(other))||this.deploymentBoundaryMessage(team,other.x,otherZ,radius))
    return {ok:false,message:'交换后有单位超出棋盘边界',radius,range};
   const {blockers:backBlockers}=findPrepTargetOrBlocker(this,other,oldX,oldZ,other.id);
   if(backBlockers.filter(b=>b.id!==u.id).length)return {ok:false,message:'同层单位占地重叠，无法交换',radius,range};
   return {ok:true,u,q:other,swap:true,x:other.x,z:otherZ,oldX,oldZ,radius,range};
  }
  return {ok:true,u,q:null,x,z,radius,range};
 }
 moveAt(team,id,x,z){
  if(!this.autoChess)return this.move(team,id,Math.round(zToLane(z)),columnAt(x));
  const res=this.movePreviewAt(team,id,x,z);
  if(!res.ok)return res;
  const {u,q}=res;
  if(res.merge)return this.merge(q,u)?{ok:true,id:q.id}:{ok:false,message:'当前不能合并'};
  if(res.swap&&q)setUnitWorldPos(q,res.oldX,res.oldZ,this.arena);
  setUnitWorldPos(u,res.x,res.z,this.arena);
  if(u.kind)syncPlantLayers(this);
  return {ok:true,id:u.id};
 }
 buyToBench(team,index){
  if(!this.autoChess||!this.canArrange())return {ok:false,message:'备战阶段才可买入备战席'};
  if(!Number.isInteger(index)||index<0||index>3)return {ok:false,message:'卡槽无效'};
  const c=this.shops[team]?.[index];
  if(!c)return {ok:false,message:'请先选择有效卡牌'};
  if(this.economy[team]<priceFor(c.star))return {ok:false,message:'金币不足'};
  const bench=this.bench[team];
  const sameIdx=bench.findIndex(b=>b.unit===c.unit&&b.star===c.star&&b.star<5);
  if(sameIdx>=0){
   this.economy[team]-=priceFor(c.star);
   bench[sameIdx]={...bench[sameIdx],star:bench[sameIdx].star+1};
   this.shops[team][index]=this.rollCard(team);
   this.emit('merge',{id:bench[sameIdx].id,x:BOARD_MID_X,lane:4,star:bench[sameIdx].star,kind:PLANTS[c.unit]?c.unit:'nut',card:c.unit,team});
   return {ok:true,merged:true,benchIndex:sameIdx};
  }
  if(bench.length>=AUTOCHESS.benchCap)return {ok:false,message:`备战席已满（${AUTOCHESS.benchCap}/${AUTOCHESS.benchCap}）`};
  this.economy[team]-=priceFor(c.star);
  bench.push({id:this.nextId++,unit:c.unit,star:c.star});
  this.shops[team][index]=this.rollCard(team);
  return {ok:true,benchIndex:bench.length-1};
 }
 benchPreviewAt(team,benchIndex,x,z){
  if(!this.autoChess||!this.canArrange())return {ok:false,message:'备战阶段才可上阵'};
  const item=this.bench[team]?.[benchIndex];
  if(!item)return {ok:false,message:'备战席卡槽为空'};
  const incoming={team,...(team==='plants'?{kind:item.unit}:{type:item.unit}),star:item.star};
  return this.deploymentPreviewAt(incoming,x,z);
 }
 deployFromBench(team,benchIndex,x,z){
  const preview=this.benchPreviewAt(team,benchIndex,x,z);
  if(!preview.ok)return preview;
  const bench=this.bench[team],item=bench[benchIndex],{q}=preview;
  if(q){
   if(!this.merge(q,null))return {ok:false,message:'单位当前无法合并'};
   bench.splice(benchIndex,1);
   return {ok:true,id:q.id};
  }
  bench.splice(benchIndex,1);
  const u=this.addUnit(team,item.unit,item.star,zToLane(z),columnAt(x));
  setUnitWorldPos(u,x,z,this.arena);
  if(u.kind)u.terrainSupported=true;
  this.emit('plant',{id:u.id,x:u.x,lane:u.lane,kind:u.kind||'nut',card:u.kind??u.type,zombieType:u.type,star:u.star});
  return {ok:true,id:u.id};
 }
 recallToBench(team,unitId){
  if(!this.autoChess||!this.canArrange())return {ok:false,message:'备战阶段才可撤回备战席'};
  const u=this.units.find(unit=>unit.id===unitId&&unit.team===team&&unit.hp>0);
  if(!u)return {ok:false,message:'未找到己方单位'};
  const bench=this.bench[team];
  if(bench.length>=AUTOCHESS.benchCap)return {ok:false,message:'备战席已满'};
  this.units=this.units.filter(unit=>unit.id!==unitId);
  bench.push({id:u.id,unit:u.kind??u.type,star:u.star});
  return {ok:true};
 }
 sellUnit(team,unitId){
  if(!this.autoChess||!this.canArrange())return {ok:false,message:'备战阶段才可出售单位'};
  const u=this.units.find(unit=>unit.id===unitId&&unit.team===team&&unit.hp>0);
  if(!u)return {ok:false,message:'未找到可出售的己方单位'};
  const refund=sellPriceFor(u.star);
  this.units=this.units.filter(unit=>unit.id!==unitId);
  this.economy[team]+=refund;
  return {ok:true,refund};
 }
 sellBench(team,benchIndex){
  if(!this.autoChess||!this.canArrange())return {ok:false,message:'备战阶段才可出售备战席单位'};
  const bench=this.bench[team],item=bench?.[benchIndex];
  if(!item)return {ok:false,message:'备战席卡槽为空'};
  const refund=sellPriceFor(item.star);
  bench.splice(benchIndex,1);
  this.economy[team]+=refund;
  return {ok:true,refund};
 }
 ascendUnit(team,unitId){
  if(!this.autoChess||!this.canArrange())return {ok:false,message:'备战阶段才可定向升星'};
  if(this.round<AUTOCHESS.ascensionRound)return {ok:false,message:`定向升五星将在第 ${AUTOCHESS.ascensionRound} 轮备战开放`};
  if(this.ascensionUsed[team])return {ok:false,message:'本局定向升五星次数已用完（每局限 1 次）'};
  if(this.economy[team]<AUTOCHESS.ascensionCost)return {ok:false,message:`定向升五星需要 ${AUTOCHESS.ascensionCost} 金币`};
  const u=this.units.find(unit=>unit.id===unitId&&unit.team===team&&unit.hp>0);
  if(!u)return {ok:false,message:'请先选中一张己方四星单位'};
  if(u.star!==4)return {ok:false,message:'仅可将已有的 4 星单位定向升至 5 星'};
  this.economy[team]-=AUTOCHESS.ascensionCost;
  this.ascensionUsed[team]=true;
  if(!this.merge(u,null)){
   this.economy[team]+=AUTOCHESS.ascensionCost;
   this.ascensionUsed[team]=false;
   return {ok:false,message:'该单位当前无法升星'};
  }
  u.rebirthLeft=0;
  this.emit('ascendFiveStar',{id:u.id,team,card:u.kind??u.type,x:u.x,lane:u.lane});
  return {ok:true,id:u.id};
 }
 ascendBench(team,benchIndex){
  if(!this.autoChess||!this.canArrange())return {ok:false,message:'备战阶段才可定向升星'};
  if(this.round<AUTOCHESS.ascensionRound)return {ok:false,message:`定向升五星将在第 ${AUTOCHESS.ascensionRound} 轮备战开放`};
  if(this.ascensionUsed[team])return {ok:false,message:'本局定向升五星次数已用完（每局限 1 次）'};
  if(this.economy[team]<AUTOCHESS.ascensionCost)return {ok:false,message:`定向升五星需要 ${AUTOCHESS.ascensionCost} 金币`};
  const item=this.bench[team]?.[benchIndex];
  if(!item||item.star!==4)return {ok:false,message:'请选中一张 4 星单位进行定向升星'};
  this.economy[team]-=AUTOCHESS.ascensionCost;
  this.ascensionUsed[team]=true;
  item.star=5;
  this.emit('merge',{id:item.id,x:BOARD_MID_X,lane:4,star:5,kind:PLANTS[item.unit]?item.unit:'nut',card:item.unit,team});
  return {ok:true,benchIndex};
 }
 placementPreview(team,index,lane,col){
  if(!Number.isInteger(index)||index<0||index>3)return {ok:false,message:'卡槽无效'};
  const c=this.shops[team]?.[index];
  if(!c)return {ok:false,message:'请先选择有效卡牌'};
  if(!this.canArrange())return {ok:false,message:'当前不能上场'};
  if(!this.legal(lane,col))return {ok:false,message:'请放到棋盘范围内'};
  if(this.economy[team]<priceFor(c.star))return {ok:false,message:'金币不足'};
  const incoming={team,...(team==='plants'?{kind:c.unit}:{type:c.unit}),star:c.star};
  if(missingBase(this,incoming,lane,col))return {ok:false,message:'请使用与地形匹配的底座'};
  if(team==='plants'&&doomBlocksPlant(this,footprint(incoming,lane,col)))return {ok:false,message:'坑洞恢复前无法部署植物'};
  if(!this.placementLegal(incoming,lane,col))return {ok:false,message:'五星冲锋僵尸需要棋盘内完整的 3×3 格'};
  const blockers=this.placementBlockers(incoming,lane,col,[],{sameTeamOnly:true}),q=blockers[0];
  if(blockers.length>1)return {ok:false,message:'范围内有多个同阵营单位，无法部署'};
  if(q){
   const roster=team==='plants'?PLANTS:ZOMBIES,occupied=q.kind??q.type;
   if(occupied!==c.unit){
    const name=(PLANTS[occupied]??ZOMBIES[occupied])?.name??occupied;
    return {ok:false,message:`地块上是 ${q.star} 星${name}，不能与${roster[c.unit].name}合并`};
   }
   if(q.star!==c.star)return {ok:false,message:`地块上是 ${q.star} 星${roster[c.unit].name}，需要同星卡牌才能合并`};
   if(q.star>=5)return {ok:false,message:'该单位已达五星'};
   if(q.rebirthLeft>0)return {ok:false,message:'正在升星，重塑完成后可再次合并'};
   if(q.finaleLock||q.repeaterExecution)return {ok:false,message:'目标处于待处决状态，暂时无法合并'};
   if(q.skill||this.arrangeLocked(q))return {ok:false,message:'单位正在施法或处于锁定状态，结束后可合并'};
   if(q.type==='charger'&&q.star===4&&!this.chargerUpgradeCell(q))return {ok:false,message:'升至五星需要空出的 3×3 格'};
  }
  return {ok:true,incoming,q,slot:plantSlot(incoming)};
 }
 place(team,index,lane,col){
  if(this.autoChess)return this.placeAt(team,index,cellX(col),laneToZ(lane));
  const result=this.placementPreview(team,index,lane,col);
  if(!result.ok)return result;
  const {incoming,q}=result,c=this.shops[team][index];
  if(q&&!this.merge(q,null))return {ok:false,message:'单位当前无法合并'};
  const placedCells=footprint(incoming,lane,col);
  this.occupiedCells=this.occupiedCells.filter(occupied=>!placedCells.some(cell=>cell.lane===occupied.lane&&cell.col===occupied.col));
  this.economy[team]-=priceFor(c.star);const u=q??this.addUnit(team,c.unit,c.star,lane,col);
  if(u.kind)u.terrainSupported=true;
  if(!q)this.emit('plant',{id:u.id,x:u.x,lane,kind:u.kind||'nut',card:u.kind??u.type,zombieType:u.type,star:u.star});
  this.shops[team][index]=this.rollCard(team);
  startGarlic(this,u);
  if(u.kind)syncPlantLayers(this);
  return {ok:true,id:u.id};
 }
 shovel(team,id,slot){
  const u=this.units.find(unit=>unit.id===id&&unit.team===team&&unit.hp>0);
  if(!this.canArrange()||team!=='plants'||!slot||plantSlot(u)!==slot||u.finaleLock)
   return {ok:false,message:'请选中己方植物及要清除的槽位'};
  this.cancelSkill(u);
  u.skipBoardOccupancy=true;
  this.hit(u,u.hp,{source:u.id,execute:true,vanished:true,feedback:'plantShovel'});
  syncPlantLayers(this);
  return {ok:!u.hp,id};
 }
 chargerUpgradeCell(u,other){
  const body={...u,star:5},lane=Math.max(1,Math.min(RULES.lanes-2,u.lane));
  const col=Math.max(1,Math.min(RULES.cols-2,columnAt(u.x)));
  return this.placementLegal(body,lane,col)&&!this.placementBlockers(body,lane,col,[u,other],{sameTeamOnly:true}).length?{lane,col}:null;
 }
 merge(u,q){
  if(u.finaleLock||q?.finaleLock||u.garlicCastId!==undefined||q?.garlicCastId!==undefined||u.repeaterExecution||q?.repeaterExecution||u.skill?.kind===COB||q?.skill?.kind===COB||u.skill?.kind===PUMPKIN||q?.skill?.kind===PUMPKIN||u.skill?.kind===KERNEL||q?.skill?.kind===KERNEL||u.skill?.kind===CABBAGE||q?.skill?.kind===CABBAGE||SPIKE_PLANTS.includes(u.skill?.kind)||SPIKE_PLANTS.includes(q?.skill?.kind))return false;
  if(q?.pumpkinReadyAt>this.time)u.pumpkinReadyAt=Math.max(u.pumpkinReadyAt??0,q.pumpkinReadyAt);
  if(q?.cobReadyAt>this.time)u.cobReadyAt=Math.max(u.cobReadyAt??0,q.cobReadyAt);
  if(q?.supportReadyAt>this.time)u.supportReadyAt=Math.max(u.supportReadyAt??0,q.supportReadyAt);
  if(q?.offenseReadyAt>this.time)u.offenseReadyAt=Math.max(u.offenseReadyAt??0,q.offenseReadyAt);
  if(q?.economyReadyAt>this.time)u.economyReadyAt=Math.max(u.economyReadyAt??0,q.economyReadyAt);
  if(u.type==='charger'&&u.star===4){
   const cell=this.chargerUpgradeCell(u,q);
   if(!cell)return false;
   setCell(u,cell.lane,cell.col);
  }
  endMeleeCast(this,u,true);endCharge(this,u);
  const ratio=(u.hp/u.maxHp+(q?q.hp/q.maxHp:1))/2;u.star++;
  const {damage,maxHp,interval,initialShield,speed}=rosterStats(u.kind||u.type,u.star,this.balance);
  Object.assign(u,{damage,maxHp,interval,initialShield});
  delete u.potHealthBonus;
  if(u.type==='normal')u.speed=speed;
  u.hp=u.maxHp*ratio;u.skill=null;delete u.classicBurst;delete u.repeaterFollow;u.rebirthLeft=1.45;
  if(q)this.units=this.units.filter(x=>x.id!==q.id);
  if(u.kind)syncPlantLayers(this);
  this.emit('merge',{id:u.id,x:u.x,lane:u.lane,fromId:q?.id,fromX:q?.x??u.x,fromLane:q?.lane??u.lane,
   star:u.star,kind:u.kind||'nut',card:u.kind??u.type,team:u.team});
  return true;
 }
 movePreview(team,id,lane,col){
  const u=this.units.find(u=>u.id===id&&u.team===team);
  if(!this.canArrange()||!u||u.hp<=0||!this.legal(lane,col)||this.arrangeLocked(u)||!this.canMove(u))return {ok:false,message:'角色当前无法移动'};
  if(missingBase(this,u,lane,col))return {ok:false,message:'请使用与地形匹配的底座'};
  if(!this.placementLegal(u,lane,col))return {ok:false,message:'需要完整的 3×3 格'};
  const blockers=this.placementBlockers(u,lane,col,[],{sameTeamOnly:true}),q=blockers[0];
  if(q){
   if(blockers.length>1||q.skill||this.arrangeLocked(q)||!this.canMove(q))return {ok:false,message:'该位置不能交换'};
   if((q.kind||q.type)===(u.kind||u.type)&&q.star===u.star&&q.star<5){
    if(statusOf(u,'lastStand',this.time)?.deferred>0)return {ok:false,message:'待结算伤害结束后可合并'};
    if(q.type==='charger'&&q.star===4&&!this.chargerUpgradeCell(q,u))return {ok:false,message:'升至五星需要空出的 3×3 格'};
    return {ok:true,u,q,merge:true};
   }
   const oldCol=columnAt(u.x),from=footprint(q,u.lane,oldCol),to=footprint(u,lane,col);
   if(!this.placementLegal(q,u.lane,oldCol)||this.placementBlockers(q,u.lane,oldCol,[u],{sameTeamOnly:true}).length||
      from.some(a=>to.some(b=>a.lane===b.lane&&a.col===b.col)))return {ok:false,message:'交换后没有足够的格子'};
   return {ok:true,u,q,oldCol};
  }
  return {ok:true,u};
 }
 move(team,id,lane,col){
  if(this.autoChess)return this.moveAt(team,id,cellX(col),laneToZ(lane));
  const move=this.movePreview(team,id,lane,col);
  if(!move.ok)return move;
  const {u,q,oldCol}=move;
  if(move.merge)return this.merge(q,u)?{ok:true,id:q.id}:{ok:false,message:'当前不能合并'};
  if(q)Object.assign(q,{lane:u.lane,col:oldCol,x:u.x});
  setCell(u,lane,col);if(u.kind)syncPlantLayers(this);return {ok:true,id:u.id};
 }
 enchant(team,id,abilityId){const u=this.units.find(u=>u.id===id&&u.team===team);if(!this.canArrange()||!u||!Object.hasOwn(PLANTS,abilityId)||this.arrangeLocked(u)||(!this.training&&this.economy[team]<3))return {ok:false,message:'附魔需要3金币，在封场前选择己方角色'};if(!this.training)this.economy[team]-=3;this.cancelSkill(u);delete u.classicHiding;delete u.classicGrowthAt;delete u.classicActionAt;u.abilityId=abilityId;u.cooldown=0;u.range=PLANTS[abilityId].range;this.emit('enchant',{id:u.id,x:u.x,lane:u.lane,kind:abilityId});startGarlic(this,u);return {ok:true};}
 castCob(team,action){return castCob(this,team,action);}
 hit(z,amount,options={}){
  return this.settleHit(z,this.balance.prepareDamage(amount,options,options.regularCritical?this.regularCriticalRandom:this.criticalRandom));
 }
 settleHit(z,{amount,source=null,sourceTeam,front=true,shieldFace=front?'front':null,armorPiercing=0,guardAmounts,frontAmount,poison=null,slow=0,status,statuses,at=this.time,execute=false,critical=false,swallowed=false,vanished=false,frostShatter=false,cactusDrain=false,cactusAsh=false,feedback,damageStatus,deferredHits,repeaterFinisher=false,commitFinale=false,trueDamage=false,projectile=false,basicAttackId}){
  if(!z||z.hp<=0||z.jackRetreat&&!commitFinale||!Number.isFinite(amount)||amount<0)return false;
  if(['sledVerdict','diggerVerdict','yetiVerdict','cobVerdict',GARLIC_VERDICT,'balloonVerdict','pogoVerdict','bungeeVerdict',PUMPKIN_VERDICT,KERNEL_VERDICT,CABBAGE_VERDICT,ROSTER_VERDICT,OFFENSE_VERDICT,ECONOMY_VERDICT,SPECIAL_VERDICT,...SUPPORT_VERDICTS,...SPIKE_VERDICTS].includes(z.finaleLock?.mark)&&feedback!==z.finaleLock.mark)commitFinale=false;
  if(!commitFinale&&!vanished&&(z.invulnerable||(!frostShatter&&!isIlluminated(this,z)&&(isMireHidden(z,this.time)||(!swallowed&&z.mireSink?.full)))))return false;
  if(this.cardClash&&source!=null&&amount>0&&!this.training)Clash.creditUnitDamage(this,source,amount,z);
  const origin={source,sourceTeam:this.damageSources.get(source)??sourceTeam,
   ...(critical&&{critical}),...(feedback&&{feedback}),...(basicAttackId!==undefined&&{basicAttackId}),
   damageStatus:damageStatus??(cactusDrain?'bleed':frostShatter?'freeze':undefined)};
  const shellHit=feedback==='pumpkinCover';
  if(!execute&&!trueDamage&&!deferredHits&&!shellHit&&absorbAmberAttack(this,z,source,origin.sourceTeam,amount))return true;
  if(!execute&&!trueDamage&&!deferredHits&&!shellHit){
   const protection=Math.min(shieldDamageFactor(z,at),shellDamageFactor(this,z,amount,at,sourceTeam??origin.sourceTeam),this.statuses.damageFactor(z,at,projectile));
   amount*=protection;
   if(typeof armorPiercing==='number')armorPiercing*=protection;
  }
  const piercing=trueDamage||armorPiercing===true?amount:Math.min(amount,armorPiercing);
  if(execute||trueDamage||shellHit||cactusDrain||repeaterFinisher||guardAmounts||frontAmount!==undefined||!amount||!this.statuses.defer(z,amount,shieldFace,at,origin,piercing)){
   const requested=amount;
   if(execute)amount=z.hp;
   const armored=execute?0:amount-piercing;
   const offers=execute?{}:guardAmounts??(frontAmount!==undefined?{front:frontAmount}:shieldFace&&armored>0?{[shieldFace]:armored}:{});
   const defense=defenseFactor(z,this.time);
   let absorbed=0,wardAbsorbed=0,redirected=0;
   if(z.classicWard||CLASSIC_PLANTS[z.abilityId]?.behavior){
    if(!execute&&!cactusDrain&&!swallowed&&!vanished&&!frostShatter&&armored>0){
     const protection=classicDamage(this,z,armored,{source,defense,direct:Boolean(shieldFace||guardAmounts||frontAmount)});
     amount=protection.amount+piercing;absorbed=wardAbsorbed=protection.shield;
    }
   }
   for(const [face,offered] of Object.entries(offers)){
    if(shieldIsThrown(z,at))continue;
    const blocked=absorbShield(z,face,wardAbsorbed||piercing?Math.min(offered,Math.max(0,amount-piercing-absorbed)):offered);
    if(!blocked)continue;
    absorbed+=blocked*defense;
    this.emit('shieldBlock',{id:z.id,x:z.x,lane:z.lane,source,face,amount:blocked*defense});
    if(shieldValue(z,face)===0)this.emit('shieldBreak',{id:z.id,x:z.x,lane:z.lane,face,unitType:z.type,direction:z.direction});
   }
   if(!execute&&!trueDamage&&!cactusDrain&&!swallowed&&!vanished&&!frostShatter){
    absorbed+=this.statuses.absorbBarrier(z,Math.max(0,amount-piercing-absorbed),defense,(barrier,blocked)=>{
     recordFortressBlock(this,z,barrier,source,origin.sourceTeam,blocked);
     if(barrier.feedback===PUMPKIN_ARMOR)pumpkinBlock(this,z,barrier.source,source,origin.sourceTeam,blocked,shieldFace,feedback);
    });
    const remaining=amount-piercing-absorbed;
    if(!shellHit&&remaining>0&&origin.sourceTeam!==z.team&&!isPumpkin(z)){
     const shell=pumpkinCompanion(this,z);
     if(shell&&shell.id!==source&&!shell.finaleLock&&!shell.invulnerable){
      redirected=Math.min(shell.hp,remaining);
      pumpkinBlock(this,z,shell.id,source,origin.sourceTeam,redirected,shieldFace,feedback);
      this.settleHit(shell,{amount:redirected,source,sourceTeam:origin.sourceTeam,armorPiercing:true,front:false,feedback:'pumpkinCover',at});
      absorbed+=redirected;
     }
    }
   }
   const keepsAlive=!commitFinale&&(repeaterFinisher||z.vineSwallow||z.frostPrison||z.pixelCollapse||z.repeaterExecution)&&!frostShatter&&!swallowed&&!vanished;
   const held=z.finaleLock?.heldHealth;
   const previousHp=held===undefined?z.hp:held+Math.max(0,z.hp-1);
   let {health,damageAmount}=this.balance.healthAfterDamage(previousHp,amount,absorbed,keepsAlive);
   if(!execute&&z.meleeCast?.kind==='normal'&&z.meleeCast.star===4&&health<1){
    health=Math.min(1,previousHp);
    damageAmount=Math.max(0,previousHp-health)+absorbed;
   }
   const delayed=z.finaleLock&&!commitFinale&&previousHp<=amount-absorbed;
   if(delayed){
    // Settle mitigation once. Retain the lethal hit's cause until the ritual commits or releases it.
    const last=deferredHits?.at(-1);
    z.finaleLock.lethal??={source:last?.source??source,sourceTeam:last?.sourceTeam??origin.sourceTeam,
     swallowed,vanished,frostShatter,cactusAsh,feedback,damageStatus:origin.damageStatus};
    health=1;damageAmount=Math.max(0,previousHp-1)+absorbed;
   }
   if(!commitFinale&&z.finaleLock?.minimumHealth){
    if(!delayed&&health<1){z.finaleLock.heldHealth=health;health=1;}
    else delete z.finaleLock.heldHealth;
   }
   if(!execute&&!shellHit&&isPumpkin(z)&&origin.sourceTeam!==z.team)
    pumpkinBlock(this,z,z.id,source,origin.sourceTeam,damageAmount-absorbed,shieldFace,feedback);
   z.hp=health;
   if(z.hp<=0){
    if(this.autoChess&&isConsumableUnit(z)&&(source===z.id||feedback==='doomConsume'||z.reserveFinished||z.garlicSpent||z.classicRetireAt))
     this.consumedIds.add(z.id);
    if(z.kind&&source===z.id)z.skipBoardOccupancy=true;
    else this.rememberPlantCells(z);
   }
   syncSledCrew(this,z);
   if(!execute&&feedback!=='spikeCounter')recordSpikeReflection(this,z,source,damageAmount-absorbed);
   if(feedback==='repeaterStorm'&&health>0&&(repeaterFinisher||health<1&&damageAmount>0)&&!z.repeaterExecution)
    z.repeaterExecution={source,sourceTeam:origin.sourceTeam,until:this.time+1};
   const display={id:z.id,x:z.x,lane:z.lane,...origin,
    damageAmount:Math.max(0,damageAmount-(basicAttackId===undefined?redirected:absorbed))};
   if(deferredHits?.length){
    // Scale the incoming hits to the total settled after mitigation or overkill.
    display.damageParts=deferredHits.map(({amount:part,...from})=>({...from,damageAmount:display.damageAmount*(part/requested)}));
   }
   if(amount&&!cactusDrain&&!swallowed&&!vanished&&!(execute&&z.frostPrison)){
    this.emit('hit',{...display,amount:Math.round(amount),shield:absorbed-redirected});
   }else if(damageAmount>0&&feedback!=='doomConsume'&&feedback!=='woodlandVerdict'){
    this.emit('damageNumber',display);
   }
   if(z.puffInfections?.length&&!execute&&!trueDamage&&!cactusDrain&&!swallowed&&!vanished&&!frostShatter&&!damageStatus&&
      !['puffShared','puffDeath','puffFinale','spikeSkill','spikeCounter','pumpkinSkill','pumpkinReflect','pumpkinCover'].includes(feedback)){
    const direct=deferredHits?.length?deferredHits.filter(hit=>!hit.damageStatus).reduce((sum,hit)=>sum+hit.amount,0)/requested:1;
    sharePuffDamage(this,z,(previousHp-Math.max(0,health))*direct,this.time,source,origin.sourceTeam);
   }
   if(delayed)return false;
  }
  if(z.hp<=0){
   z.hp=0;this.kills++;
   endMeleeCast(this,z,true);
   cancelBloomSkill(this,z);
   cancelWoodlandSkill(this,z);
   cancelDancer(this,z);
   cancelKing(this,z);
   recordFallenGuard(this,z);
   cancelSnorkel(this,z);
   cancelJack(this,z);
   cancelFlag(this,z);
   cancelSeaSkill(this,z);
   cancelStarSkill(this,z);
   cancelChomperSkill(this,z);
   cancelGloomSkill(this,z);
   cancelFortress(this,z);
   cancelSpikeSkill(this,z);
   cancelPumpkin(this,z);
   cancelKernel(this,z);
   cancelCabbage(this,z);
   cancelSupportPlant(this,z);
   cancelPlantOffense(this,z);
   cancelSpecialPlant(this,z);
   cancelEconomyPlant(this,z);
   cancelMelon(this,z);
   cancelCob(this,z);
   cancelSled(this,z);
   cancelDigger(this,z);
   cancelYeti(this,z);
   finishFinalRoster(this,z);
   cancelBalloon(this,z);
   cancelPogo(this,z);
   cancelBungee(this,z);
   endCharge(this,z);
   if(z.skill?.kind===UMBER_MUSHROOM)this.cancelSkill(z);
   const meleeVerdict=['steelVerdict','undeadVerdict','earthVerdict','danceVerdict','kingVerdict','bloomVerdict'].includes(feedback);
   const doomAsh=feedback==='doomCataclysm'&&z.team==='zombies';
   this.emit(z.kind?'plantDeath':'death',{id:z.id,x:z.x,lane:z.lane,zombieType:z.type,kind:z.kind,
    ...(doomAsh?{doomAsh:true,doomSource:source,vanished:true}:{}),
    ...(swallowed||z.mireSink?.execute?{swallowed:true}:{}),...(cactusAsh?{cactusAsh:true,vanished:true}:vanished?{vanished:true}:{}),
    ...(z.frostPrison&&!swallowed&&!vanished&&!meleeVerdict?{frostShattered:true}:{}),
    ...(feedback==='seaVerdict'?{seaCrystallized:true}:feedback==='starVerdict'?{starCrystallized:true}:feedback==='chompVerdict'?{chompShattered:true}:feedback==='gloomVerdict'?{gloomCrystallized:true}:
     ['amberVerdict','mountainVerdict'].includes(feedback)?{fortressVerdict:feedback}:
     meleeVerdict?{meleeVerdict:feedback}:{})});
   if(source!==null&&source!==z.id)collectAlmanacGold(this,z,sourceTeam??this.units.find(u=>u.id===source)?.team,source);
  }else{
   if(slow)z.slowUntil=Math.max(z.slowUntil,this.time+slow);
   if(poison)this.poison(z,source,poison);
   if(status)this.applyStatus(z,{...status,source});
   for(const effect of statuses??[])this.applyStatus(z,{...effect,source});
  }
  return true;
 }
 poison(z,source,dps){return this.applyStatus(z,EFFECTS.poison(FIREWORK.poisonTime,{damagePerSecond:dps,source}));}
 strike(u,target,damage,{echo=true,deferStun=false,volley,...opts}={}){
  if(volley){
   const spent=volley.spent[target.id]??0;
   const portion=Math.min(damage,volley.damage-spent);
   if(portion<=1e-8)return;
   volley.spent[target.id]=spent+portion;
   damage=portion*volley.multiplier;
   opts.critical=volley.critical;opts.basicAttackId=volley.id;
  }
  const impact={source:u.id,sourceTeam:u.team,shieldFace:opts.front===false?null:opts.front===true?'front':incomingFace(target,target.x-u.x),...opts};
  const offense=this.balance.prepareDamage(damage,impact,impact.regularCritical?this.regularCriticalRandom:this.criticalRandom);
  if(!this.settleHit(target,offense)||target.hp<=0)return;
  const stun=this.applySkillStatus(u,target,false,deferStun);
  if(echo)this.echoStrike(u,target,offense.amount,offense);
  return stun;
 }
 echoStrike(u,target,damage,{front,shieldFace,armorPiercing,at=this.time,feedback,damageStatus}={}){
  const image=u.hp>0&&statusOf(u,'afterimage',at);
  const power=damage*.4;
  if(!image||!power||target.hp<=0||image.damagePerSecond===0||at+1e-8<(image.readyAt??0))return;
  if(image.damagePerSecond)image.readyAt=at+power/image.damagePerSecond;
  this.emit('echoStrike',{id:u.id,targetId:target.id,x:u.x,lane:u.lane});
  for(let i=0;i<2;i++)this.settleHit(target,{amount:power,source:u.id,sourceTeam:u.team,front,shieldFace,
   armorPiercing,at,feedback,damageStatus});
 }
 area(u,filter,damage,opts={},attack=this.attackContext(u)){
  const targets=this.targets(attack).filter(filter);
  if(!targets.length)return;
  const critDecision=opts.critDecision??(opts.critical===undefined&&damage>0&&this.rollCritical());
  for(const z of targets)this.strike(u,z,damage,{...opts,critDecision});
 }
 launch(u,target,mode,attack=this.attackContext(u),options={}){
  const normal=options.normal??['bolt','repeaterBolt','lob','almanacArc'].includes(mode);
  if(normal&&blocksAction(u,'blocksBasicAttack',this.time))return;
  const id=options.kind??u.abilityId,aim=attack.blindOrigin&&target?(Math.sign(target.x-u.x)||u.direction):u.direction;
  const {lane=u.lane,direction=aim,damage=this.damage(u),altitude,maxDistance,piercing,announce=true,butter}=options;
  const s={id:this.nextId++,source:u.id,team:u.team,direction,attack,lifted:attack.airborne,kind:id,star:u.star,mode,lane,startLane:u.lane,x:u.x,startX:u.x,targetId:target?.id,targetX:target?.x??u.x,t:0,duration:mode==='firework'?FIREWORK.launch:Math.max(.45,Math.min(1.1,Math.abs((target?.x??u.x)-u.x)/10)),damage,altitude,maxDistance};
  if(mode==='bolt'||mode==='repeaterBolt'||mode==='firework')Object.assign(s,mouthTiming(id,this.time));
  if(butter)s.butter=true;
  if(options.cabbageJade)s.cabbageJade=true;
  if(normal&&statusOf(u,'planternLight',this.time))s.planternLit=true;
  if(piercing)s.hitIds=[];
  if(normal){s.normalAttack=true;if(!this.rollBasicHit(u))s.missed=true;}
  if(mode==='repeaterBolt')s.targetLane=target.lane;
  if(mode==='firework')s.duration-=s.mouthUntil-s.mouthFrom;
  if(s.mouthUntil!==undefined)u.mouthAttackAt=this.time;
  this.projectiles.push(s);if(announce)this.emit('attack',{id:u.id,x:u.x,lane:u.lane,kind:id,star:u.star});this.emit('fire',{...s});
 }
 zone(u,shot,cells,global=false){
  const zone={id:this.nextId++,source:u.id,team:u.team,attack:shot.attack,cells,global,until:this.time+FIREWORK.zone,dps:shot.damage*FIREWORK.poisonRate};
  if(global)zone.splash={x:u.x,lane:u.lane,at:this.time+fireworkSplashDelay()};
  this.zones.push(zone);this.emit(global?'toxicFirework':'toxicZone',{id:zone.id,kind:shot.kind,star:shot.star,x:u.x,lane:u.lane,cells});
 }
 reflectPlantProjectile(shot,target){return reflectSpecialLob(this,shot,target);}
 torchPeaMultiplier(torch,shot){return torchPeaMultiplier(this,torch,shot);}
 reportPeaHit(shot,target,face,x){
  finishTorchPea(this,shot,target);
  if(shot.kind!=='pea')return;
  const armored=target.classicWard>0||face==='front'&&shieldValue(target,face)>0&&!shieldIsThrown(target,this.time);
  reportProjectileContact(this,shot,{x,lane:shot.mode==='radial'?target.lane:shot.lane,surface:armored?'armor':'body'});
 }
 impact(s,target,contactX=s.x){const u=this.units.find(u=>u.id===s.source)||{id:s.source,team:s.team,damage:s.damage,x:s.targetX,lane:s.lane},x=target?.x??s.targetX;
  if(s.missed)return;
  if(captureShieldProjectile(this,target,s)){
   reportProjectileContact(this,s,{x:contactX,surface:'armor'});return;
  }
 const ordinary=isOrdinaryProjectile(s);
  const canHit=z=>!ordinary||!z.snorkelSubmerged||isIlluminated(this,z);
 if(interceptPlantLob(this,s,target))return;
 if(s.mode==='almanacArc'){impactAlmanacShot(this,s,u,target,canHit);return;}
 if(s.mode==='firework'){
  const blind=s.attack.blindOrigin;
  const cells=Array.from({length:RULES.lanes*RULES.cols},(_,i)=>({lane:Math.floor(i/RULES.cols),col:i%RULES.cols}));
  this.zone({...u,x:s.startX,lane:s.lane},s,blind?cells.filter(c=>c.lane===blind.lane&&Math.abs(cellX(c.col)-blind.x)<=BLIND_RANGE+RULES.cell/2):cells,!blind);
  return;
 }
 if(target){
  const shieldFace=s.mode==='lob'?'top':incomingFace(target,s.direction);
  this.reportPeaHit(s,target,shieldFace,contactX);
  this.strike(u,target,s.damage,{regularCritical:s.normalAttack,volley:s.volley,shieldFace,projectile:true,slow:s.kind==='frost'?2:CLASSIC_PLANTS[s.kind]?.behavior.slow??0,status:s.kind==='frost'?frostBoltStatus(this,s):undefined});
  if(s.kind===REPEATER)plantRepeaterMine(this,s,target);
 }
 }
 stepShots(elapsed){
 const snorkels=this.units.filter(u=>u.hp>0&&u.snorkelCast?.star>=3);
 const jacks=this.units.filter(u=>u.hp>0&&u.jackCast?.star===4);
 for(const s of this.projectiles){
  if(s.done)continue;
  if(s.autoDrift)driftAutoShot(this,s);
  const dt=!snorkels.length||shotPreparing(s)?elapsed:snorkelProjectileStep(this,s,elapsed,snorkels);
  if(s.done||jacks.length&&!shotPreparing(s)&&captureJackProjectile(this,s,dt,jacks)){
   reportProjectileContact(this,s,{surface:'intercept'});continue;
  }
  if(!shotPreparing(s)&&pullShellProjectile(this,s)){
   reportProjectileContact(this,s,{surface:'intercept'});s.done=true;continue;
  }
  if(s.mode==='threepeater'){stepThreepeaterShot(this,s,dt);continue;}
  if(s.mode==='plantSkill'){
   if(s.specialPlant)stepSpecialShot(this,s,dt);
   else if(s.offense)stepOffenseShot(this,s,dt);
   else if(s.kind===SPLIT_PEA)stepSplitShot(this,s,dt);
   else if(s.kind===SEA_SHROOM)stepSeaShot(this,s,dt);
   else if(s.kind===STARFRUIT)stepStarShot(this,s,dt);
   else stepPuffShot(this,s,dt);
   continue;
  }
  if(s.kind===CACTUS&&s.launchedAt===this.time)continue;
  if(shotPreparing(s)){
   if(this.time+1e-8<s.mouthUntil)continue;
   const caster=this.units.find(unit=>unit.id===s.source&&unit.hp>0&&unit.abilityId===s.kind);
   if(caster&&statusOf(caster,'timeStop',this.time))continue;
   if(!caster||!(s.normalAttack?this.canBasicAttack(caster):this.canAttack(caster))){s.done=true;continue;}
   s.lane+=caster.lane-s.startLane;
   s.startLane=caster.lane;
   s.x=s.startX=caster.x;
   if(s.mode==='radial'||s.mode==='autoBolt')s.z=s.startZ=laneZ(caster.lane);
   if(s.mode==='repeaterBolt'){
    s.z=laneZ(caster.lane);
    const target=this.projectileTarget(s.targetId,s.attack);
    if(target){s.targetX=target.x;s.targetLane=target.lane;}
    s.direction=Math.sign(s.targetX-caster.x)||caster.direction;
   }
   s.launchedAt=this.time;
   if(s.autoManaOnRelease)gainAutoMana(this,caster);
   if(s.mouthPrimary!==false){
    caster.mouthReleasedAt=this.time;
    caster.mouthReleasedDirection=s.direction;
    this.emit('mouthRelease',{id:s.id,source:s.source,kind:s.kind,mode:s.mode,direction:s.direction,lane:s.startLane,shotLane:s.lane,startX:s.startX});
   }
   continue;
  }
  if(reflectSteelDomain(this,s)){
   reportProjectileContact(this,s,{surface:'armor'});s.done=true;continue;
  }
  if(s.mode==='autoBolt'){
   s.t+=dt;stepAutoBolt(this,s,dt);continue;
  }
  s.t+=dt;
  const ordinaryGround=['bolt','repeaterBolt','radial'].includes(s.mode)&&!s.altitude&&!s.lifted&&!s.attack?.airborne;
  const ordinaryWater=isOrdinaryProjectile(s);
  const enemies=s.missed?[]:this.targets(s.attack).filter(unit=>isIlluminated(this,unit)||
   ((!ordinaryGround||!unit.dolphinSubmerged)&&(!ordinaryWater||!unit.snorkelSubmerged)));
  if(s.kind===CACTUS){stepCactusShot(this,s,enemies,dt);continue;}
  if(s.mode==='repeaterBolt'){stepRepeaterBolt(this,s,enemies,dt);continue;}
  if(s.mode==='frostArc'){stepFrostArc(this,s,enemies);continue;}
  if(s.mode==='radial'){
   const ox=s.x,oz=s.z,dx=s.vx*dt,dz=s.vz*dt;
   s.x+=dx;s.z+=dz;
   const hits=[];
   for(const unit of enemies){
    if(s.hitIds?.includes(unit.id))continue;
    const distance=radialContactDistance(unit,ox,oz,dx,dz);
    if(Number.isFinite(distance))hits.push({unit,distance});
   }
   hits.sort((a,b)=>a.distance-b.distance||a.unit.id-b.unit.id);
   if(hits.length){
    const source=this.units.find(u=>u.id===s.source)??{id:s.source,team:s.team};
    for(const {unit} of hits){
     const shieldFace=incomingFace(unit,s.vx);
     if(captureShieldProjectile(this,unit,s)){
      reportProjectileContact(this,s,{lane:unit.lane,surface:'armor'});
     }else{
      this.reportPeaHit(s,unit,shieldFace,s.x);
      this.strike(source,unit,s.damage,{shieldFace,projectile:true,critDecision:s.critDecision});
     }
     if(!s.hitIds){s.done=true;break;}
     s.hitIds.push(unit.id);
    }
   }
   if(s.t>=2||Math.abs(s.x)>8||Math.abs(s.z)>6)s.done=true;
  }else if(s.mode==='bolt'){
   const old=s.x,remaining=(s.maxDistance??Infinity)-Math.abs(old-s.startX);
   s.x+=s.direction*Math.min(9.5*dt,Math.max(0,remaining));
   const hits=enemies.filter(z=>{
    const width=footprintRadius(z)*RULES.cell+.25;
    return !s.hitIds?.includes(z.id)&&laneDistance(z,s.lane)===0&&(!z.reserveSubmerged||!this.canMove(z)||isIlluminated(this,z))&&(!s.altitude||isAirborne(z,this.time))&&
     z.x+width>=Math.min(old,s.x)&&z.x-width<=Math.max(old,s.x);
   }).sort((a,b)=>xDistance(a,old)-xDistance(b,old)||a.id-b.id);
   let cursor=old;
   for(const target of hits){
    const near=Math.max(0,(target.x-old)*s.direction-footprintRadius(target)*RULES.cell-.25);
    const contact=old+Math.min(Math.abs(s.x-old),near)*s.direction;
    amplifyPea(this,s,cursor,contact);
    cursor=contact;
    this.impact(s,target,contact);
    if(!s.hitIds){s.done=true;break;}
    s.hitIds.push(target.id);
   }
   if(!s.done)amplifyPea(this,s,cursor,s.x);
   if(Math.abs(s.x)>8||Math.abs(s.x-s.startX)>=(s.maxDistance??Infinity)-1e-8)s.done=true;
  }else{
   const z=enemies.find(z=>z.id===s.targetId);
   if(z&&s.mode!=='firework'){s.targetX=z.x;if(s.mode==='almanacArc')s.lane=z.lane;}
   s.x=s.startX+(s.targetX-s.startX)*Math.min(1,s.t/s.duration);
   if(s.t>=s.duration){this.impact(s,z);s.done=true;}
  }
  const blind=s.attack.blindOrigin;
  if(blind&&s.mode==='radial'&&Math.hypot(s.x-blind.x,s.z-laneZ(blind.lane))>BLIND_RANGE+.25)s.done=true;
  if(blind&&s.mode==='bolt'&&Math.abs(s.x-blind.x)>BLIND_RANGE+.25)s.done=true;
 }this.projectiles=this.projectiles.filter(s=>!s.done);}
 pauseUnitMotion(unit,dt){
  const stop=unit.statuses?.find(effect=>effect.kind==='timeStop');
  if(!stop)return;
  const held=Math.max(0,Math.min(this.time,stop.until)-Math.max(this.time-dt,stop.started));
  if(!held)return;
  // Unit motions keep their current pose. Effects already released have their own clocks.
  for(const motion of [unit.basicMelee,unit.manaWindup,unit.meleeCast,unit.knockFlight,unit.danceCast,unit.kingCast,unit.kingRise,unit.dolphinCast,unit.snorkelCast,unit.jackCast,unit.flagCast,unit.woodlandBasic,(['melee',THREEPEATER,BLOOM,KERNEL,CABBAGE,...SUPPORT_PLANTS,...OFFENSE_PLANTS,...ECONOMY_PLANTS,...SPECIAL_PLANTS,...SKILL_PLANTS,...FORTRESS_PLANTS].includes(unit.skill?.kind)||[DOOM_SHROOM,...MELON_PLANTS].includes(unit.skill?.kind)&&unit.skill.star<5||unit.skill?.kind===WOODLAND_MUSHROOM&&unit.skill.star!==3)?unit.skill:null,unit.impAction,unit.pixelCast,unit.charge,unit.redFlash,
   unit.redPunch,unit.redAscend,unit.zomboniCast,unit.newsTear,unit.reserveCast,unit.almanacCast,
   unit.poleCast&&!unit.poleCast.launched?unit.poleCast:null]){
    if(!motion)continue;
    for(const key of ['start','started','startsAt','end','until','hitAt','nextBite','tossAt','launchAt','catchAt','rainAt','strikeAt','landAt']){
      if(Number.isFinite(motion[key]))motion[key]+=held;
    }
  }
  for(const key of ['bloomReadyAt','woodlandReadyAt','meleeReadyAt','danceReadyAt','dolphinReadyAt','snorkelReadyAt','flagReadyAt','kingReadyAt','kingSummonReadyAt','threepeaterReadyAt','splitReadyAt','puffReadyAt','seaReadyAt','starReadyAt','fortressReadyAt','melonReadyAt','cabbageReadyAt','supportReadyAt','offenseReadyAt','specialReadyAt','economyReadyAt'])
   if(unit[key]>stop.started)unit[key]+=held;
  for(const shot of this.projectiles){
   if(shot.source===unit.id&&shotPreparing(shot)){shot.mouthFrom+=held;shot.mouthUntil+=held;}
  }
 }
 finish(winner,reason){this.winner=winner;this.phase='finished';this.resultReason=reason;this.emit('matchEnd',{winner,reason});}
 aiStep(){
  if(!this.aiTeam||!this.canArrange())return;
  const t=this.aiTeam,cost=nextLevelCost(this.levels[t]);
  if(cost!==undefined&&this.economy[t]>=cost+MATCH.refreshCost+priceFor(5)&&this.upgradeLevel(t).ok)this.refresh(t);
  const index=Math.floor(this.rng()*4),c=this.shops[t][index],own=this.units.filter(u=>u.team===t);
  const same=own.find(u=>(u.kind||u.type)===c.unit&&u.star===c.star&&u.star<5&&!u.skill&&u.rebirthLeft<=0);
  if(same&&this.place(t,index,same.lane,same.col).ok)return;
  const lanes=Array.from({length:RULES.lanes},(_,lane)=>lane).sort((a,b)=>own.filter(u=>u.lane===a).length-own.filter(u=>u.lane===b).length);
  const columns=t==='plants'?[[2,1,0],[3,4,5,6]]:[[4,5,6],[3,2,1,0]];
  for(const group of columns)for(const lane of lanes)for(const col of group)if(this.place(t,index,lane,col).ok)return;
 }
 stepPrep(dt){
  if(this.autoChess){
   this.phaseTimeLeft=Math.max(0,(this.phaseTimeLeft??AUTOCHESS.prepDuration)-dt);
   this.aiClock+=dt;
   if(this.aiTeam&&this.aiClock>=.65){
    this.aiClock=0;
    stepAutoChessAI(this);
   }
   for(const u of this.units){
    u.rebirthLeft=Math.max(0,u.rebirthLeft-dt);
    u.hp=u.maxHp;
    u.mp=0;
   }
   syncPlantLayers(this);
   if(this.phaseTimeLeft<=1e-8){
    if(this.aiTeam)stepAutoChessAI(this);
    beginAutoCombat(this);
   }
   return;
  }
  // Keep combat time frozen while one-shot garlic casts still advance.
  this.garlicTime+=dt;
  syncPlantLayers(this);
  for(const u of this.units){
   u.rebirthLeft=Math.max(0,u.rebirthLeft-dt);
   this.statuses.step(u);
   if(u.knockFlight?.kind==='garlicFlee'&&!u.finaleLock)tickKnockFlight(this,u,alternateChargeLanding);
  }
  stepGarlicCasts(this);
  for(const u of this.units)if(u.hp<=0)this.rememberPlantCells(u);
  this.units=this.units.filter(u=>u.hp>0);
 }
 stepClashPrelude(dt){
  if(this.phase==='mulligan'){Clash.stepOpeningMulligan(this,dt);return 0;}
  if(this.phase!=='combat'&&this.phase!=='overtime')return 0;
  const used=Clash.stepCardClashClockAndEnergy(this,dt);
  if(this.aiTeam)Clash.stepCardClashAI(this,rosterStats,this.aiTeam);
  if(this.autoPilot)for(const t of this.autoPilot)Clash.stepCardClashAI(this,rosterStats,t);
  if(!(used>0))Clash.checkCardClashMatchTransition(this);
  return used;
 }
 step(dt){if(dt<=0)return;if(this.cardClash&&!this.training){dt=this.stepClashPrelude(dt);if(!(dt>0))return;}else{if(this.phase==='prep'){this.stepPrep(dt);return;}if(this.autoChess&&this.phase==='settlement'){this.phaseTimeLeft=Math.max(0,(this.phaseTimeLeft??0)-dt);if(this.phaseTimeLeft<=1e-8)advanceToNextPrep(this);return;}if(this.phase!=='combat')return;if(this.autoChess){this.phaseTimeLeft=Math.max(0,(this.phaseTimeLeft??AUTOCHESS.combatDuration)-dt);this.time+=dt;this.garlicTime+=dt;}else{if(!this.training)dt=Math.min(dt,Math.max(0,this.timeLimit-this.time));this.time+=dt;this.garlicTime+=dt;const was=this.rush;this.rush=this.combatTime>=MATCH.rushAt;if(!was&&this.rush)this.emit('rush');this.incomeClock+=dt;while(this.incomeClock>=1){this.incomeClock--;if(!this.rush)for(const t of ['plants','zombies'])this.economy[t]+=MATCH.income;}
  this.aiClock+=dt;if(this.aiClock>=2.5){this.aiClock=0;this.aiStep();}}}
if(this.training&&this.lab?.action==='basic'){
   const host=this.demoHost;
   if(host)stepMeleeTrial(this,host,dt);
   return;
  }
  this.statuses.stepFields();
  stepFortressFields(this);
  syncPlantLayers(this);stepPlanternPassives(this);
  for(const u of this.units)this.pauseUnitMotion(u,dt);
  tickMires(this);
  tickNewspaperEffects(this);
  stepFrostPrisons(this);
  syncDoomCraters(this);
  for(const u of this.units){
   u.rebirthLeft=Math.max(0,u.rebirthLeft-dt);
    if(!this.autoChess&&!this.cardClash)startGarlic(this,u);
   if(u.kingRise?.end<=this.time)delete u.kingRise;
   if(u.hp>0&&u.classicRetireAt)finishClassicWind(this,u);
   if(u.reserveCharm?.until<=this.time){
    endCharge(this,u);this.releaseGrabbed(u);restoreReserveCharm(this,u);
   }
   this.statuses.step(u);
   stepCactusWound(this,u);
   stepRepeaterExecution(this,u);
   const tunneling=u.type===DIGGER&&u.knockFlight?.kind==='almanacTunnel';
   if(!u.finaleLock)tickKnockFlight(this,u,alternateChargeLanding);
   if(tunneling&&!u.knockFlight&&u.hp>0)diggerEmerge(this,u);
  }
  tickPoleEffects(this);
  tickRedEffects(this);
  tickImpActions(this,dt);
  tickZomboniSnow(this,dt);
  tickPixelEffects(this,dt);
  stepGatlingFields(this,dt);
  stepWoodlandMarks(this);
  stepFrostFields(this);
  stepJackRetreats(this,dt);
  stepFlagCasts(this);
  const runNativeUnit=(b,unit,stepDt)=>{
   if(unit.abilityId==='bite'&&unit.type==='shield'){if(tickShieldSkill(b,unit,stepDt))return;}
   else if(unit.abilityId==='bite'&&unit.type==='shell'){if(tickShellZombie(b,unit,stepDt))return;}
   else if(unit.abilityId==='bite'&&unit.type===CONE){if(tickCone(b,unit,stepDt))return;}
   else if(unit.abilityId==='bite'&&unit.type===BUCKET){if(tickBucket(b,unit,stepDt))return;}
   else if(unit.abilityId==='bite'&&unit.type===DUCKY){if(tickDucky(b,unit,stepDt))return;}
   else if(unit.abilityId==='bite'&&armoredDucky(unit.type)){if(tickArmoredDucky(b,unit,stepDt))return;}
   else if(unit.abilityId==='bite'&&unit.type==='normal'){if(tickNormalZombie(b,unit,stepDt))return;}
   else runAbility(b,unit,stepDt);
  };
  for(const u of this.units){
   if(checkYetiCast(this,u))continue;
   if(stepFinalRoster(this,u))continue;
   if(checkDiggerCast(this,u))continue;
   checkSledTeam(this,u);
   checkBalloonCast(this,u);
   checkPogoCast(this,u);
   checkBungeeCast(this,u);
   checkBloomCast(this,u);
   checkWoodlandCast(this,u);
   if(u.meleeCast&&(u.hp<=0||u.knockFlight||u.chargeHeldBy||u.grabbedBy||u.abilityId!=='bite'||u.team!==u.meleeCast.team||
      (u.finaleLock&&!u.finaleLock.allowsAttack)))endMeleeCast(this,u,true);
   if((u.danceCast?.rite||u.kingCast?.rite)&&!statusOf(u,'timeStop',this.time)&&
      (!this.canAttack(u)||u.vineSwallow||u.grabbedBy||u.jackRetreat)){
    cancelDancer(this,u);cancelKing(this,u);
   }
   if(u.hp<=0||u.reserveCharm?.special||u.supportLostAt!==undefined)continue;
   if(this.cardClash&&!this.training){
    Clash.stepCardClashUnit(this,u,dt,runNativeUnit);
    continue;
   }
   if(this.autoChess){
    stepAutoChessUnit(this,u,dt,runNativeUnit);
    continue;
   }
   if(u.jackRetreat||u.finaleLock&&!u.finaleLock.allowsAttack||u.vineSwallow||u.grabbedBy||u.chargeHeldBy||u.knockFlight||u.rebirthLeft>0||statusOf(u,'timeStop',this.time))continue;
   if((this.fullBoard||this.aiTeam)&&this.canAttack(u))this.faceArenaOpponent(u);
   const wasCasting=u.danceCast||u.flagCast;
   if(u.type===IMP_ZOMBIE||u.type===ZOMBONI_ZOMBIE||u.type===PIXEL_ZOMBIE||RESERVE_ZOMBIES[u.type])u.mode='idle';
   if(u.abilityId==='bite'&&u.type==='shield'){if(tickShieldSkill(this,u,dt))continue;}
   else if(u.abilityId==='bite'&&u.type==='shell'){if(tickShellZombie(this,u,dt))continue;}
   else if(u.abilityId==='bite'&&u.type===CONE){if(tickCone(this,u,dt))continue;}
   else if(u.abilityId==='bite'&&u.type===BUCKET){if(tickBucket(this,u,dt))continue;}
   else if(u.abilityId==='bite'&&u.type===DUCKY){if(tickDucky(this,u,dt))continue;}
   else if(u.abilityId==='bite'&&armoredDucky(u.type)){if(tickArmoredDucky(this,u,dt))continue;}
   else if(u.abilityId==='bite'&&u.type==='normal'){
    if(tickNormalZombie(this,u,dt))continue;
   }else runAbility(this,u,dt);
   if(u.type&&u.type!=='charger'&&(u.type!==PIXEL_ZOMBIE||u.star<=2)&&u.hp>0&&u.abilityId==='bite'&&!u.reserveCast&&!u.danceCast&&!u.dolphinCast&&!u.kingCast&&!u.snorkelCast&&!u.jackCast&&!wasCasting&&!u.flagCast&&!u.jackRetreat&&this.canMove(u)){
    const target=this.targets(this.attackContext(u)).filter(z=>laneGap(z,u)===0&&!z.grabbedBy&&
     (u.type!==DOLPHIN_RIDER||(z.x-u.x)*u.direction>=0)).sort((a,b)=>xGap(u,a)-xGap(u,b))[0];
    if(target&&(u.type!==BACKUP_DANCER||xGap(u,target)>u.range))this.walkToward(u,target,dt);
    else if(!target&&u.team==='zombies'&&!this.fullBoard)this.walkToward(u,{x:RULES.defenseX,lane:u.lane},dt);
   }
  }
  stepDolphinWater(this,dt);
  stepSnorkelWater(this);
  stepJackPayloads(this,dt);
  stepSplitTraps(this);
  stepPuffFields(this);
  stepSeaJellies(this,dt);
  stepChomperPools(this);
  this.plantFields=this.plantFields.filter(field=>!field.done&&field.end>this.time+1e-8);
  this.stepShots(dt);
  if(this.cardClash&&!this.training)Clash.stepFortressProjectiles(this);
  stepVines(this,dt);
  stepDoom(this);
  stepPotatoClones(this);
  stepRepeaterVines(this);
  syncDoomCraters(this);
  stepFrostFields(this);
  this.zones=this.zones.filter(z=>z.until>this.time);
  for(const zone of this.zones){
   if(zone.splash&&this.time+1e-8>=zone.splash.at){
    const {x,lane}=zone.splash;
    delete zone.splash;
    this.emit('toxicSplash',{id:zone.id,kind:BLOOM,star:3,x,lane});
   }
   const source=this.units.find(u=>u.id===zone.source);
   for(const u of this.targets(zone.attack)){
    if(!zone.global&&!zone.cells.some(c=>laneDistance(u,c.lane)===0&&xDistance(u,cellX(c.col))<=RULES.cell/2))continue;
    this.poison(u,zone.source,zone.dps);
    if(source)this.applySkillStatus(source,u,false);
   }
  }
  stepSeaRites(this);
  stepStarRites(this);
  stepChomperRites(this);
  stepGloomRites(this);
  stepFortressRites(this);
  stepMelonRites(this);
  stepCobCasts(this);
  stepGarlicCasts(this);
  stepPuffInfections(this);
  for(const u of this.units){stepSpikeSkill(this,u);stepPumpkin(this,u);stepKernel(this,u);stepCabbage(this,u);stepSupportPlant(this,u);}
  const plantCasts=this.units.filter(u=>u.skill?.offense||u.skill?.economyPlant||u.skill?.specialPlant).sort((a,b)=>a.skill.id-b.skill.id);
  for(const u of plantCasts){stepPlantOffense(this,u);stepEconomyPlant(this,u);stepSpecialPlant(this,u);}
  stepSpecialFrost(this);
  syncPlantLayers(this);
  for(const u of this.units){
   if(this.soloArena||this.cardClash&&!this.training)setUnitWorldPos(u,u.x,laneToZ(u.lane),this.arena);
   else if(!this.fullBoard&&u.team==='zombies'&&u.x<cellX(0))u.x=Math.max(RULES.defenseX,u.x);
   else keepOnBoard(u);
   if(u.hp<=0)recordFallenGuard(this,u);
  }
  for(const u of this.units)if(u.hp<=0)this.rememberPlantCells(u);
  if(this.cardClash&&!this.training)for(const u of this.units)if(u.hp<=0)Clash.creditUnitDeath(this,u);
  this.units=this.units.filter(u=>u.hp>0);
  if(this.cardClash&&!this.training){
   Clash.checkCardClashMatchTransition(this);
   return;
  }
  if(this.autoChess&&!this.training){
   checkAutoRoundEnd(this);
   return;
  }
  if(this.training){
   const host=this.demoHost;
   if(host&&host.garlicCastId===undefined&&![BLOOM,COB,PUMPKIN,KERNEL,CABBAGE,...SUPPORT_PLANTS,...OFFENSE_PLANTS,...ECONOMY_PLANTS,...SPECIAL_PLANTS,...SPIKE_PLANTS].includes(host.skill?.kind)&&!(host.skill?.kind===WOODLAND_MUSHROOM&&host.skill.star===5)&&!host.meleeCast&&!host.danceCast&&!host.charge&&!host.mireCast&&!host.redAscend&&!host.impAction&&!host.zomboniCast&&!host.balloonCast&&!host.pogoCast&&!host.diggerCast&&!host.yetiCast&&!host.rosterCast&&!host.sledCast&&!host.pixelCast&&!host.dolphinCast&&!host.kingCast&&!host.snorkelCast&&!host.jackCast&&!host.flagCast&&!host.jackRetreat&&!this.newsBlackout){
    if(this.lab.resetAt<=this.time){
     this.units=[host];
     this.occupiedCells=[];
     this.projectiles=[];
     this.zones=[];
     this.frostFields=[];
     this.vineFragments=[];
     this.vineRollers=[];
     this.doomCraters=[];this.doomCasts=[];this.doomNuke=null;
     this.potatoClones=[];
     this.repeaterVines=[];
     this.gatlingFields=[];this.dolphinWater=[];this.snorkelWater=[];this.jackPayloads=[];this.plantFields=[];this.seaRites=[];this.starRites=[];this.chompRites=[];this.gloomRites=[];this.fortressRites=[];this.melonRites=[];
     this.mires=[];
     this.newsSheets=[];
     this.poleShots=[];
     this.statusFields=[];
     this.zomboniSnow=[];
     this.zomboniRingouts=[];
     this.pixelFoils=[];
     this.redRingouts=[];
     this.demoTargets();
    }else if(!(this.lab.respawnAt>this.time)&&!this.enemies(host).length)this.demoTargets();
   }
   return;
  }
  if(this.rush&&!this.garlicCasts.length&&!this.units.some(u=>u.reserveCharm)&&!this.doomNuke&&!this.doomCasts.length&&!this.newsBlackout&&!this.redRingouts.length&&!this.gatlingFields.length&&!this.dolphinWater.length&&!this.snorkelWater.length&&!this.jackPayloads.length&&!this.units.some(u=>u.danceCast?.star===5||u.dolphinCast||u.kingCast||u.snorkelCast||u.jackCast||u.flagCast||u.jackRetreat)&&!this.zomboniSnow.length&&!this.zomboniRingouts.length&&!this.pixelFoils.length&&!(this.impTornUntil>this.time)&&!this.mires.some(zone=>zone.full)&&
    !this.potatoClones.some(clone=>clone.waveId!==null)&&![...this.fortressRites,...this.melonRites].some(rite=>this.time<rite.end-1e-8)&&!this.units.some(unit=>[COB,POTATO_MINE,PUMPKIN,KERNEL,CABBAGE,...SUPPORT_PLANTS,...OFFENSE_PLANTS,...ECONOMY_PLANTS,...SPECIAL_PLANTS,...SPIKE_PLANTS].includes(unit.skill?.kind)||unit.poleCast?.mode===5||unit.redAscend||unit.diggerCast||unit.yetiCast||unit.rosterCast||unit.balloonCast||unit.pogoCast||unit.sledCast||unit.zomboniCast||unit.pixelCast||unit.pixelCollapse||unit.meleeCast?.star===5||[BLOOM,WOODLAND_MUSHROOM].includes(unit.skill?.kind)&&unit.skill.star===5)&&!this.poleShots.some(shot=>shot.kind==='sky'||shot.kind==='sword'&&!shot.embedded)){const p=this.totalHp('plants'),z=this.totalHp('zombies');if(!p||!z){this.finish(p===z?'draw':p>0?'plants':'zombies','清场获胜');return;}}
  if(!this.training&&this.time>=this.timeLimit){
   clearGarlicCasts(this);
   for(const u of this.units)this.cancelSkill(u);
   for(const u of this.units)if(u.hp<=0)this.rememberPlantCells(u);
   this.units=this.units.filter(u=>u.hp>0);
   const p=this.totalHp('plants'),z=this.totalHp('zombies');this.finish(Math.abs(p-z)<1e-6?'draw':p>z?'plants':'zombies','十分钟剩余总生命判定');}
 }
 demoTargets(){
  const firstTarget=this.nextId;
  this.spawnDemoTargets();
  for(const unit of this.units)keepOnBoard(unit);
  if(this.balance.config.healthBase===BASELINE_BALANCE.config.healthBase&&
     this.balance.config.attackBase===BASELINE_BALANCE.config.attackBase)return;
  for(const unit of this.units){
   if(unit.id<firstTarget)continue;
   const stats=rosterStats(unit.kind||unit.type,unit.star,this.balance);
   const fixtureMaxHp=unit.maxHp!==stats.maxHp;
   if(fixtureMaxHp)unit.maxHp=this.balance.healthValue(unit.maxHp);
   if(fixtureMaxHp||unit.hp!==stats.maxHp)unit.hp=this.balance.healthValue(unit.hp);
   if(unit.damage!==stats.damage)unit.damage=this.balance.attackValue(unit.damage);
  }
 }
 spawnDemoTargets(){const host=this.demoHost;if(!host)return;
  if(this.lab.action==='basic'){
   const team=opposite(host.team);
   const target=this.addUnit(team,team==='plants'?'nut':'normal',1,host.lane,host.col+host.direction);
   // Offset the dummy slightly in depth so the preview shows a real diagonal attack.
   const range=autoAttackRange(host);
   const distance=Math.min(1.55,unitBodyRadius(host)+unitBodyRadius(target)+range*.32);
   setUnitWorldPos(target,host.x+host.direction*distance,laneToZ(host.lane)+Math.min(range,.38),this.arena);
   Object.assign(target,{hp:100000,maxHp:100000,speed:0,damage:0});
   return;
  }
  if(!this.lab.status&&SPECIAL_PLANTS.includes(host.abilityId)){configureSpecialTrial(this,host);return;}
  if(this.lab.catalog==='zombies'&&!this.lab.status&&hasFinalRoster(host.type)){configureFinalRosterTrial(this,host);return;}
  if(host.type===DOLPHIN_RIDER&&this.lab.catalog==='zombies'&&!this.lab.status){configureDolphinTargets(this,host);return;}
  if(host.type===DANCE_KING&&this.lab.catalog==='zombies'&&!this.lab.status){configureKingTargets(this,host);return;}
  if(host.type===SNORKEL&&this.lab.catalog==='zombies'&&!this.lab.status){configureSnorkelTargets(this,host);return;}
  if(host.type===JACK&&this.lab.catalog==='zombies'&&!this.lab.status){configureJackTargets(this,host);return;}
  if(host.type===FLAG&&this.lab.catalog==='zombies'&&!this.lab.status){configureFlagTargets(this,host);return;}
  if(host.type===CONE&&this.lab.catalog==='zombies'&&!this.lab.status){configureConeTargets(this,host);return;}
  if(host.type===BUCKET&&this.lab.catalog==='zombies'&&!this.lab.status){configureBucketTargets(this,host);return;}
  if(host.type===DUCKY&&this.lab.catalog==='zombies'&&!this.lab.status){configureDuckyTargets(this,host);return;}
  if(armoredDucky(host.type)&&this.lab.catalog==='zombies'&&!this.lab.status){configureArmoredDuckyTargets(this,host);return;}
  if(host.type===BACKUP_DANCER&&this.lab.catalog==='zombies'&&!this.lab.status){configureDancerTargets(this,host);return;}
  if(!this.lab.status&&MELON_PLANTS.includes(host.abilityId)){configureMelonTargets(this,host);return;}
  if(!this.lab.status&&host.abilityId===CABBAGE){configureCabbageTargets(this,host);return;}
  if(!this.lab.status&&SUPPORT_PLANTS.includes(host.abilityId)){configureSupportTargets(this,host);return;}
  if(!this.lab.status&&OFFENSE_PLANTS.includes(host.abilityId)){configureOffenseTrial(this,host);return;}
  if(!this.lab.status&&ECONOMY_PLANTS.includes(host.abilityId)){configureEconomyTrial(this,host);return;}
  if(!this.lab.status&&host.abilityId===GARLIC){configureGarlicTargets(this,host);return;}
  if(!this.lab.status&&host.abilityId===COB){configureCobTargets(this,host);return;}
  if(host.type===BUNGEE&&this.lab.catalog==='zombies'&&!this.lab.status){configureBungeeTargets(this,host);return;}
  if(host.type===POGO&&this.lab.catalog==='zombies'&&!this.lab.status){configurePogoTargets(this,host);return;}
  if(host.type===BALLOON&&this.lab.catalog==='zombies'&&!this.lab.status){configureBalloonTargets(this,host);return;}
  if(host.type===YETI&&this.lab.catalog==='zombies'&&!this.lab.status){configureYetiTargets(this,host);return;}
  if(host.type===DIGGER&&this.lab.catalog==='zombies'&&!this.lab.status){configureDiggerTargets(this,host);return;}
  if(host.type===BOBSLED&&this.lab.catalog==='zombies'&&!this.lab.status){configureSledTargets(this,host);return;}
  if(!this.lab.status&&(ALMANAC_PLANTS[host.abilityId]||ALMANAC_ZOMBIES[host.type]&&this.lab.catalog==='zombies')){configureAlmanacTrial(this,host);return;}
  if(!this.lab.status&&(RESERVE_PLANTS[host.abilityId]||RESERVE_ZOMBIES[host.type]&&this.lab.catalog==='zombies')){configureReserveTargets(this,host);return;}
  if(host.abilityId===POTATO_MINE&&!this.lab.status){configurePotatoTargets(this,host);return;}
  if(host.abilityId===REPEATER&&!this.lab.status){configureRepeaterTargets(this,host);return;}
  if(host.abilityId===GATLING&&!this.lab.status){configureGatlingTargets(this,host);return;}
  if(host.abilityId===THREEPEATER&&!this.lab.status){configureThreepeaterTargets(this,host);return;}
  if(host.abilityId===SPLIT_PEA&&!this.lab.status){configureSplitTargets(this,host);return;}
  if(host.abilityId===PUFF_SHROOM&&!this.lab.status){configurePuffTargets(this,host);return;}
  if(host.abilityId===SEA_SHROOM&&!this.lab.status){configureSeaTargets(this,host);return;}
  if(host.abilityId===STARFRUIT&&!this.lab.status){configureStarTargets(this,host);return;}
  if(host.abilityId===CHOMPER&&!this.lab.status){configureChomperTargets(this,host);return;}
  if(host.abilityId===GLOOM_SHROOM&&!this.lab.status){configureGloomTargets(this,host);return;}
  if(FORTRESS_PLANTS.includes(host.abilityId)&&!this.lab.status){configureFortressTargets(this,host);return;}
  if(host.abilityId===CACTUS&&!this.lab.status){configureCactusTargets(this,host);return;}
  if(host.abilityId===KERNEL&&!this.lab.status){configureKernelTargets(this,host);return;}
  if(host.abilityId===PUMPKIN&&!this.lab.status){configurePumpkinTargets(this,host);return;}
  if(SPIKE_PLANTS.includes(host.abilityId)&&!this.lab.status){configureSpikeTargets(this,host);return;}
  if(CLASSIC_PLANTS[host.abilityId]&&!this.lab.status){configureClassicTargets(this,host,CLASSIC_PLANTS[host.abilityId].behavior);return;}
  if(host.abilityId===BLOOM&&host.star!==3&&!this.lab.status){configureBloomTargets(this,host);return;}
  if(this.lab.status){configureStatusTrial(this,host,this.lab.status);return;}
  if(this.lab.catalog==='zombies'&&host.type===POLE_ZOMBIE){configurePoleTargets(this,host);return;}
  if(this.lab.catalog==='zombies'&&host.type===RED_ZOMBIE){configureRedTargets(this,host);return;}
  if(this.lab.catalog==='zombies'&&host.type===IMP_ZOMBIE){configureImpTargets(this,host);return;}
  if(this.lab.catalog==='zombies'&&host.type===ZOMBONI_ZOMBIE){configureZomboniTargets(this,host);return;}
  if(this.lab.catalog==='zombies'&&host.type===PIXEL_ZOMBIE){configurePixelTargets(this,host);return;}
  if(this.lab.catalog==='zombies'&&host.type===NEWSPAPER_ZOMBIE){configureNewspaperTargets(this,host);return;}
  if(this.lab.catalog==='zombies'&&host.type===MIRE_ZOMBIE){configureMireTargets(this,host);return;}
  if(this.lab.catalog==='zombies'&&host.type==='charger'){
   configureChargerTargets(this,host);this.lab.resetAt=this.time+8;return;
  }
  if(this.lab.catalog==='zombies'&&host.type==='shield'){configureShieldTargets(this,host);return;}
  if(this.lab.catalog==='zombies'&&host.type==='normal'){configureNormalTargets(this,host);return;}
  if(this.lab.catalog==='zombies'&&host.type==='shell'){configureShellTargets(this,host);return;}
  if(this.lab.kind==='frost'&&host.star>=4){
   const positions=host.star===5?[[0,0],[2,1],[4,3],[6,5],[8,6]]:[[2,2],[3,3],[4,2],[5,4],[6,5]];
   for(const [lane,col] of positions){
    const target=this.addUnit(opposite(host.team),host.team==='plants'?'normal':'pea',1,lane,host.direction>0?col:RULES.cols-1-col);
    target.hp=target.maxHp=3000;target.speed=target.damage=target.range=0;target.abilityId='bite';
   }
   return;
  }
  if(this.lab.kind===WOODLAND_MUSHROOM){configureWoodlandTargets(this,host);return;}
  if(this.lab.kind===UMBER_MUSHROOM){
   const team=opposite(host.team);
   const col=Math.max(1,Math.min(RULES.cols-2,host.col+host.direction*(host.star>=3?2:1)));
   const target=this.addUnit(team,team==='plants'?'nut':'normal',1,host.lane,col);
   if(host.star<=2&&col===host.col)target.x=host.x+host.direction*.76;
   target.hp=target.maxHp=3000;target.speed=target.damage=target.range=0;target.abilityId='bite';
   return;
  }
  if(this.lab.kind===SNAPPING_VINE){
   const positions=host.star<=2?[[0,1]]:host.star===3?[[-1,1],[0,1],[1,1],[-1,2],[0,2],[1,3]]:host.star===4?[[0,1],[0,3],[-1,2],[-1,4],[2,2]]:[[-3,2],[-2,3],[-1,1],[0,3],[1,2],[2,4],[3,3]];
   for(const [row,col] of positions){
    const enemy=this.addUnit(opposite(host.team),host.team==='plants'?'normal':'pea',1,host.lane+row,host.col+host.direction*col);
    enemy.hp=enemy.maxHp=host.star===5?4200:3000;enemy.speed=enemy.damage=enemy.range=0;enemy.abilityId='bite';
   }
   return;
  }
  if(this.lab.kind===DOOM_SHROOM){
   host.invulnerable=false;
   const team=opposite(host.team);
   const spots=[[4,2],[3,2],[5,2],[6,3],[1,4],[7,5],[0,6],[8,6]];
   for(const [lane,column] of spots){
    const unit=this.addUnit(team,team==='plants'?'pea':'normal',1,lane,host.direction>0?column:6-column);
    unit.hp=unit.maxHp=6500;unit.speed=unit.damage=unit.range=0;unit.abilityId='bite';
   }
   const ally=this.addUnit(host.team,host.team==='plants'?'nut':'normal',1,3,host.col);
   ally.speed=ally.damage=ally.range=0;ally.abilityId='bite';
   return;
  }
  if(this.lab?.catalog==='zombies'){
   setCell(host,4,5);host.direction=-1;
   const target=this.addUnit('plants','pea',1,4,4);
   Object.assign(target,{x:host.x-.95,hp:180,maxHp:180,speed:0,damage:0,abilityId:'bite',range:0});
   return;
  }
  for(let lane=0;lane<9;lane++){const z=this.addUnit(opposite(host.team),host.team==='plants'?'normal':'pea',1,lane,Math.max(0,Math.min(6,host.col+host.direction*(host.range<=1.7?1:host.range<=4.5?2:4))));z.hp=z.maxHp=3000;z.speed=0;z.damage=0;z.abilityId='bite';z.range=0;}}
 configureLab({kind='pea',star=5,host='native',catalog='plants',status='',action='skill'}={}){this.training=true;this.phase='combat';this.time=0;this.combatStartedAt=0;this.garlicTime=0;this.specialReady={};this.specialFrost=[];this.units=[];this.occupiedCells=[];this.projectiles=[];this.zones=[];this.frostFields=[];this.vineFragments=[];this.vineRollers=[];this.doomCraters=[];this.doomCasts=[];this.doomNuke=null;this.potatoClones=[];this.repeaterVines=[];this.gatlingFields=[];this.dolphinWater=[];this.snorkelWater=[];this.jackPayloads=[];this.plantFields=[];this.seaRites=[];this.starRites=[];this.chompRites=[];this.gloomRites=[];this.fortressRites=[];this.melonRites=[];this.garlicCasts=[];this.mires=[];this.newsSheets=[];this.newsBlackout=null;this.poleShots=[];this.statusFields=[];this.zomboniSnow=[];this.zomboniRingouts=[];this.pixelFoils=[];this.redRingouts=[];this.impTornUntil=0;this.events=[];
  const basic=action==='basic'&&usesAutoMelee(kind);
  const key=basic||catalog==='zombies'||host==='native'?kind:host;
  const team=ZOMBIES[key]?'zombies':'plants',u=this.addUnit(team,key,star,4,team==='plants'?1:5);
  this.lab={kind,star,host,catalog,hostId:u.id,action:basic?'basic':'skill',status:!basic&&Object.hasOwn(STATUS_TRIALS,status)?status:''};
  this.playerTeam=team;u.invulnerable=this.lab.status!=='lastStand';if(catalog!=='zombies'){u.abilityId=kind;u.range=PLANTS[kind].range;u.speed=0;}this.demoTargets();this.events=[];}
 snapshot(team){
  const hideEnemy=this.autoChess&&this.phase==='prep'&&team;
  const visibleUnits=hideEnemy?this.units.filter(u=>u.team===team):this.units;
  const opponentGhosts=hideEnemy?(this.lastRoundFormation?.[opposite(team)]??[]):[];
  return {duel:true,fullBoard:this.fullBoard,autoChess:this.autoChess,playerTeam:team,aiTeam:this.aiTeam,training:this.training,phase:this.phase,time:this.time,combatStartedAt:this.combatStartedAt,garlicTime:this.garlicTime,units:visibleUnits,opponentGhosts,occupiedCells:this.occupiedCells,waterLanes:this.waterLanes,plantTerrain:this.plantTerrain,projectiles:this.projectiles,zones:this.zones,frostFields:this.frostFields,vineFragments:this.vineFragments,vineRollers:this.vineRollers,doomCraters:this.doomCraters,doomCasts:this.doomCasts,doomNuke:this.doomNuke,specialReady:this.specialReady,specialFrost:this.specialFrost,potatoClones:this.potatoClones,repeaterVines:this.repeaterVines,gatlingFields:this.gatlingFields,dolphinWater:this.dolphinWater,snorkelWater:this.snorkelWater,jackPayloads:this.jackPayloads,plantFields:this.plantFields,seaRites:this.seaRites,starRites:this.starRites,chompRites:this.chompRites,gloomRites:this.gloomRites,fortressRites:this.fortressRites,melonRites:this.melonRites,garlicCasts:this.garlicCasts,mires:this.mires,newsSheets:this.newsSheets,newsBlackout:this.newsBlackout,poleShots:this.poleShots,statusFields:this.statusFields,zomboniSnow:this.zomboniSnow,zomboniRingouts:this.zomboniRingouts,pixelFoils:this.pixelFoils,redRingouts:this.redRingouts,nextId:this.nextId,economy:this.economy,levels:{...this.levels},shops:{[team]:this.shops[team]?.slice()??[]},winner:this.winner,resultReason:this.resultReason,rush:this.rush,kills:this.kills,
    ...(this.cardClash&&!this.training?{...Clash.snapshotCardClash(this,team),crowns:{...this.crowns}}:{}),
    ...(this.autoChess?{round:this.round,maxRounds:this.maxRounds,scores:{...this.scores},phaseTimeLeft:this.phaseTimeLeft,ready:{...this.ready},ascensionUsed:{...this.ascensionUsed},ascensionRound:AUTOCHESS.ascensionRound,ascensionCost:AUTOCHESS.ascensionCost,bench:{[team]:(this.bench[team]??[]).map(x=>({...x}))},popCount:team?teamPopCount(this,team):0,popCap:team?teamPopCap(this,team):4,lastRoundResult:this.lastRoundResult,roundHistory:this.roundHistory.slice(),roundStartMaxHp:{...this.roundStartMaxHp}}:{})};
 }
}
