import {RULES,PLANTS,DOOM_SHROOM,POTATO_MINE,WOODLAND_MUSHROOM,UMBER_MUSHROOM,SNAPPING_VINE,
  IMP_ZOMBIE,ZOMBONI_ZOMBIE,POLE_ZOMBIE,PIXEL_ZOMBIE,laneZ,priceFor} from './config.js';
import {columnAt,footprintRadius,withAutoContact} from './board-occupancy.js';
import {specialRank} from './plant-special-specs.js';
import {OFFENSE_PLANTS,triggerRange as offenseTrigger} from './plant-offense.js';
import {AUTO_BLAST_RADIUS} from './potato-skill.js';
import {SUPPORT_PLANTS,supportHasWork} from './support-plants.js';
import {autochessNextLevelCost,autochessPopCap,autochessShopOdds,rollAutochessStar} from './shop-rules.js';
import {plantSlot} from './plant-layers.js';
import {attackRate,EFFECTS,isAirborne,statusOf} from './statuses.js';
import {COB,castCob} from './cob-skill.js';
import {GARLIC,startGarlic} from './garlic-skill.js';
import {REPEATER} from './repeater-skill.js';
import {GATLING} from './gatling-skill.js';
import {mouthTiming,THREEPEATER} from './shooter-mouth.js';
import {SPLIT_PEA,STARFRUIT,CHOMPER,GLOOM_SHROOM,PUFF_SHROOM,SEA_SHROOM} from './plant-skill-projectiles.js';
import {MELON_PLANTS} from './melon-skill.js';
import {CABBAGE} from './cabbage-skill.js';
import {KERNEL} from './kernel-skill.js';
import {CACTUS} from './cactus-skill.js';
import {NORMAL_STARS} from './normal-zombie-skill.js';
import {SHIELD_STARS} from './shield-zombie-skill.js';
import {SHELL_STARS} from './shell-zombie-skill.js';
import {CONE,CONE_STARS} from './cone-skill.js';
import {BUCKET,BUCKET_STARS} from './bucket-skill.js';
import {DUCKY,DUCKY_STARS} from './ducky-skill.js';
import {ARMORED_DUCK,CONE_DUCK,STEEL_DUCK} from './armored-ducky-skill.js';
import {BOARD_MIN_X,BOARD_MAX_X,BOARD_MID_X,BOARD_MIN_Z,BOARD_MAX_Z,ROOM_ARENA,clampArenaPoint,inArena,soloFormationCenter} from './arena-layout.js';
import {AUTO_BASIC_BALANCE,autoBasicInterval,autoBasicPower} from './balance.js';
import {basicMeleeProfile} from './melee-basic.js';
import {ZOMBIE_MELEE} from './melee-cards.js';
export {BOARD_MIN_X,BOARD_MAX_X,BOARD_MID_X,BOARD_MIN_Z,BOARD_MAX_Z} from './arena-layout.js';

export const AUTOCHESS=Object.freeze({
  rounds:6,
  prepDuration:25,
  combatDuration:35,
  settlementDuration:2.6,
  roundGold:[16,18,22,26,30,34],
  overtimeGold:36,
  refreshCost:2,
  ascensionRound:5,
  ascensionCost:22,
  benchCap:6,
  standardMaxMp:30,
  fastMaxMp:20,
  mpPerBasicAttack:10,
  skillWindup:.22,
  manaRetryBase:.5,
  manaRetryMax:3,
});

export const zToLane=z=>z/RULES.laneGap+(RULES.lanes-1)/2;
export const laneToZ=lane=>laneZ(lane);
export const roundPoints=round=>round<=4?1:2;
export const goldForRound=round=>AUTOCHESS.roundGold[round-1]??AUTOCHESS.overtimeGold;
export const sellPriceFor=star=>Math.max(1,star<=1?priceFor(1):Math.round(priceFor(star)*.75));

// Physical volume / footprint radius in world units (controls same-layer spacing & drag preview ring)
const COLOSSAL_UNITS=new Set(['classic-gargantuar','classic-dr-zomboss']);
const HEAVY_UNITS=new Set([
  'classic-tallnut','nut','classic-melon-pult','classic-winter-melon','classic-cob-cannon',
  'classic-zombie-yeti','classic-bobsled-team','classic-catapult-zombie',ZOMBONI_ZOMBIE,'shell',DOOM_SHROOM,
  'classic-chomper','classic-squash','classic-pumpkin',
]);
const SMALL_UNITS=new Set([
  IMP_ZOMBIE,PUFF_SHROOM,SEA_SHROOM,POTATO_MINE,'classic-coffee-bean','classic-sun-shroom',
  'classic-spikeweed','classic-spikerock',PIXEL_ZOMBIE,'classic-lily-pad','classic-flower-pot',
]);

const BODY_RADIUS=new Map([
  ...[...SMALL_UNITS].map(key=>[key,.42]),
  ...[...HEAVY_UNITS].map(key=>[key,.62]),
  ...[...COLOSSAL_UNITS].map(key=>[key,.80]),
]);
const MAX_BODY_RADIUS=.80;
export function unitBodyRadius(unit){
  const key=unit?.kind??unit?.type??unit?.unit??unit;
  if(key==='charger'&&unit?.star===5)return .80;
  return BODY_RADIUS.get(key)??.52;
}

export function unitLayer(unit){
  const key=unit?.kind??unit?.type??unit?.unit;
  if(key==='classic-balloon-zombie'||unit?.almanacFlying)return 'air';
  if(unit?.kind||(key&&PLANTS[key])){
    const slot=plantSlot(typeof unit==='string'?{kind:unit}:unit);
    if(slot&&slot!=='main')return slot;
  }
  return 'ground';
}

// Fast-startup units need only 2 valid basic attacks (20 MP); standard units need 3 (30 MP)
const FAST_MP_UNITS=new Set([
  IMP_ZOMBIE,PUFF_SHROOM,SEA_SHROOM,'classic-scaredy-shroom','classic-backup-dancer',
  POLE_ZOMBIE,WOODLAND_MUSHROOM,UMBER_MUSHROOM,'nes-zombie',PIXEL_ZOMBIE,
  'classic-coffee-bean','classic-blover',GARLIC,DOOM_SHROOM,'classic-cherry-bomb',
  'classic-jalapeno','classic-ice-shroom',POTATO_MINE,'classic-squash',
]);

// Stars whose native kit is purely passive (no castable skill): these units never fill MP or wind up.
const PASSIVE_STARS={'classic-newspaper':[1],'mire-zombie':[1],'classic-zomboni':[1,2,3]};
export function hasManaSkill(unit){
  const key=unit?.kind??unit?.type??unit?.unit;
  const enchanted=unit?.abilityId&&unit.nativeAbility&&unit.abilityId!==unit.nativeAbility;
  return Boolean(enchanted)||!PASSIVE_STARS[key]?.includes(unit?.star);
}

export function unitMaxMp(unit){
  if(typeof unit==='object'&&unit?.star&&!hasManaSkill(unit))return 0;
  const key=unit?.kind??unit?.type??unit?.unit??unit;
  return FAST_MP_UNITS.has(key)?AUTOCHESS.fastMaxMp:AUTOCHESS.standardMaxMp;
}

// One-time consumable units follow their original consumption rules at round settlement
export const CONSUMABLE_UNITS=new Set([
  DOOM_SHROOM,POTATO_MINE,GARLIC,'classic-blover','classic-coffee-bean','classic-squash',
  'classic-cherry-bomb','classic-jalapeno','classic-tangle-kelp','classic-grave-buster',
  'classic-hypno-shroom','classic-ice-shroom',
]);
export const isConsumableUnit=unit=>CONSUMABLE_UNITS.has(unit?.kind??unit?.type??unit?.unit??unit);

// Few mobile plants can cross midline, flank, and chase targets; all other plants stay rooted!
const MOBILE_PLANT_SPEEDS={
  [WOODLAND_MUSHROOM]:1.25,
  [UMBER_MUSHROOM]:1.12,
  [SNAPPING_VINE]:.92,
  'classic-squash':1.05,
  'glassjaw-flower':.88,
  [CHOMPER]:.78,
};

export function autoMoveSpeed(unit){
  if(!unit)return 0;
  if(unit.kind)return MOBILE_PLANT_SPEEDS[unit.kind]??0;
  const base=unit.speed??0;
  if(base>0)return Math.max(.45,base*1.65);
  if(unit.type==='classic-bungee-zombie')return .68;
  return 0;
}

// World-space straight-line attack radius (diagonal enemies inside this circle can be hit!)
const LONG_RANGE_UNITS=new Set([
  CACTUS,'classic-cattail','classic-scaredy-shroom',CABBAGE,KERNEL,...MELON_PLANTS,COB,
  'classic-jalapeno','classic-ice-shroom','classic-catapult-zombie','classic-dr-zomboss',
]);
const MID_RANGE_UNITS=new Set([
  'pea','frost',REPEATER,GATLING,THREEPEATER,SPLIT_PEA,'bloom',STARFRUIT,
  'classic-sunflower','classic-twin-sunflower','classic-sun-shroom','classic-marigold',
  'classic-lily-pad','classic-flower-pot','classic-plantern','classic-torchwood',
  'classic-pumpkin','classic-umbrella-leaf','classic-magnet-shroom','classic-gold-magnet','classic-imitater',
]);
const SHORT_RANGE_UNITS=new Set([
  PUFF_SHROOM,SEA_SHROOM,DOOM_SHROOM,'classic-cherry-bomb',POTATO_MINE,'classic-blover',
]);

export function autoAttackRange(unit){
  const key=unit?.kind??unit?.type??unit?.unit??unit;
  if(LONG_RANGE_UNITS.has(key))return 8.8;
  if(MID_RANGE_UNITS.has(key))return 6.2;
  if(SHORT_RANGE_UNITS.has(key))return 3.85;
  if(key==='classic-spikeweed'||key==='classic-spikerock')return .12;
  if(key==='classic-gargantuar')return 1.95;
  if(key===GLOOM_SHROOM)return 2.25;
  if(PLANTS[key])return 1.75;
  return 1.38;
}

export function usesAutoMelee(unit){
  const key=unit?.kind??unit?.type??unit?.unit??unit;
  return key!=='classic-balloon-zombie'&&autoAttackRange(unit)<=2.35;
}

export function clampHalfPoint(team,x,z,radius=.52,arena){
  const gap=radius+.06;
  return clampArenaPoint(team==='plants'?Math.min(x,BOARD_MID_X-gap):Math.max(x,BOARD_MID_X+gap),z,radius,arena);
}

export function isInPrepHalf(team,x,z,radius=.52,arena){
  if(!inArena(x,z,radius,arena))return false;
  return (team==='plants'?BOARD_MID_X-x:x-BOARD_MID_X)>=radius-1e-8;
}

export function autoUnitAt(units,point,{preferArmor=false}={}){
  if(!point)return null;
  let best=null,bestDistance=Infinity,bestLayer=Infinity;
  for(const unit of units){
    const distance=Math.hypot(unit.x-point.x,laneToZ(unit.lane)-point.z);
    if(distance>unitBodyRadius(unit)+.12)continue;
    const layer=unitLayer(unit);
    const priority=layer==='armor'&&preferArmor?-1:layer==='ground'||layer==='air'?0:1;
    if(distance<bestDistance-1e-8||Math.abs(distance-bestDistance)<=1e-8&&priority<bestLayer){
      best=unit;bestDistance=distance;bestLayer=priority;
    }
  }
  return best;
}

export function euclideanEdgeDistance(a,b){
  const az=laneToZ(a.lane),bz=laneToZ(b.lane);
  return Math.max(0,Math.hypot(a.x-b.x,az-bz)-unitBodyRadius(a)-unitBodyRadius(b));
}

export function setUnitWorldPos(unit,x,z,arena){
  const {x:cx,z:cz}=clampArenaPoint(x,z,unitBodyRadius(unit)*.6,arena);
  unit.x=cx;
  unit.z=cz;
  unit.lane=zToLane(cz);
  unit.col=columnAt(cx);
}

export function findPrepTargetOrBlocker(battle,incoming,x,z,exceptId=null){
  const r=unitBodyRadius(incoming),layer=unitLayer(incoming);
  const incomingKey=incoming.kind??incoming.type;
  let mergeCandidate=null,mergeDist=Infinity;
  const blockers=[];
  for(const u of battle.units){
    if(u.hp<=0||u.id===exceptId||u.team!==incoming.team)continue;
    const dist=Math.hypot(u.x-x,laneToZ(u.lane)-z);
    const minSpace=r+unitBodyRadius(u);
    const sameCard=(u.kind??u.type)===incomingKey&&u.star===incoming.star&&u.star<5;
    if(sameCard&&dist<minSpace*1.12&&dist<mergeDist){
      mergeCandidate=u;mergeDist=dist;
    }
    if(unitLayer(u)===layer&&dist<minSpace-.05){
      blockers.push(u);
    }
  }
  return {mergeCandidate,blockers};
}

// All skill cooldown timestamp keys across the entire 87-character codebase
const SKILL_READY_KEYS=[
  'bloomReadyAt','woodlandReadyAt','meleeReadyAt','rosterReadyAt','yetiReadyAt','diggerReadyAt',
  'balloonReadyAt','pogoReadyAt','bungeeReadyAt','sledReadyAt','danceReadyAt','dolphinReadyAt',
  'kingReadyAt','kingSummonReadyAt','snorkelReadyAt','jackReadyAt','flagReadyAt','threepeaterReadyAt',
  'splitReadyAt','puffReadyAt','seaReadyAt','starReadyAt','chompReadyAt','gloomReadyAt','fortressReadyAt',
  'melonReadyAt','cabbageReadyAt','kernelReadyAt','pumpkinReadyAt','spikeReadyAt','supportReadyAt',
  'offenseReadyAt','specialReadyAt','economyReadyAt','cobReadyAt','chargeReadyAt','mireReadyAt',
  'newsReadyAt','poleReadyAt','redReadyAt','impReadyAt','zomboniReadyAt','pixelReadyAt',
  'vineReadyAt','frostReadyAt','umberReadyAt','repeaterReadyAt','gatlingReadyAt','cactusReadyAt',
  'potatoReadyAt','doomReadyAt','garlicReadyAt','almanacReadyAt',
];

export function lockSkillTimers(u){
  for(const key of SKILL_READY_KEYS)u[key]=1e9;
}

export function unlockSkillTimers(u,now){
  for(const key of SKILL_READY_KEYS)u[key]=Math.min(0,now-1);
}

export function isCastingSkill(u){
  if(!u)return false;
  return Boolean(
    (u.skill&&u.skill.kind!=='melee')||u.meleeCast||u.rosterCast||u.yetiCast||u.diggerCast||
    u.balloonCast||u.pogoCast||u.bungeeCast||u.sledCast||u.danceCast||u.dolphinCast||
    u.kingCast||u.snorkelCast||u.jackCast||u.flagCast||u.reserveCast||u.almanacCast||
    u.charge||u.mireCast||u.newsTear||u.poleCast||u.redFlash||u.redPunch||u.redAscend||
    u.impAction||u.zomboniCast||u.pixelCast||u.garlicCastId!==undefined||u.frostSpray||
    u.cactusCast||u.gatlingBurst
  );
}

export function initAutoChess(battle){
  battle.autoChess=true;
  battle.round=1;
  battle.maxRounds=AUTOCHESS.rounds;
  battle.scores={plants:0,zombies:0};
  battle.phase='prep';
  battle.phaseTimeLeft=AUTOCHESS.prepDuration;
  battle.ready={plants:false,zombies:false};
  battle.ascensionUsed={plants:false,zombies:false};
  battle.bench={plants:[],zombies:[]};
  battle.roundRoster={plants:[],zombies:[]};
  battle.lastRoundFormation={plants:[],zombies:[]};
  battle.roundStartMaxHp={plants:0,zombies:0};
  battle.consumedIds=new Set();
  battle.roundHistory=[];
  battle.lastRoundResult=null;
  battle.levels={plants:1,zombies:1};
  battle.economy={plants:goldForRound(1),zombies:goldForRound(1)};
  for(const t of ['plants','zombies'])battle.shops[t]=Array.from({length:4},()=>rollAutoCard(battle,t));
}

export function rollAutoCard(battle,team){
  const keys=Object.keys(team==='plants'?PLANTS:battle.source.types);
  const star=rollAutochessStar(battle.levels[team]||1,battle.rng());
  return {unit:keys[Math.floor(battle.rng()*keys.length)],star};
}

export function seedSoloFormation(battle){
  const starters={plants:['nut','pea'],zombies:['shield','normal']};
  for(const [team,units] of Object.entries(starters)){
    const home=soloFormationCenter(team,battle.playerTeam);
    const towardCenter=team==='plants'?1:-1;
    const towardMidfield=team===battle.playerTeam?-1:1;
    for(const [index,key] of units.entries()){
      const row=index===0?1:-1;
      const x=home.x+row*towardCenter*1.05;
      const z=home.z+row*towardMidfield*.80;
      const unit=battle.addUnit(team,key,1,zToLane(z),columnAt(x));
      setUnitWorldPos(unit,x,z,battle.arena);
    }
  }
}

export function teamPopCount(battle,team){
  return battle.units.filter(u=>u.team===team&&u.hp>0&&!u.isPhantom&&!u.clone).length;
}

export function teamPopCap(battle,team){
  return autochessPopCap(battle.levels[team]||1);
}

function clearTransientBattleState(battle){
  battle.occupiedCells=[];
  battle.projectiles=[];
  battle.zones=[];
  battle.frostFields=[];
  battle.vineFragments=[];
  battle.vineRollers=[];
  battle.doomCraters=[];
  battle.doomCasts=[];
  battle.doomNuke=null;
  battle.specialReady={};
  battle.specialFrost=[];
  battle.potatoClones=[];
  battle.repeaterVines=[];
  battle.gatlingFields=[];
  battle.plantFields=[];
  battle.seaRites=[];
  battle.starRites=[];
  battle.chompRites=[];
  battle.gloomRites=[];
  battle.fortressRites=[];
  battle.melonRites=[];
  battle.garlicCasts=[];
  battle.dolphinWater=[];
  battle.snorkelWater=[];
  battle.jackPayloads=[];
  battle.mires=[];
  battle.newsSheets=[];
  battle.newsBlackout=null;
  battle.poleShots=[];
  battle.statusFields=[];
  battle.zomboniSnow=[];
  battle.zomboniRingouts=[];
  battle.pixelFoils=[];
  battle.redRingouts=[];
  battle.impTornUntil=0;
  battle.rush=false;
}

export function beginAutoCombat(battle){
  if(!battle.autoChess||battle.phase!=='prep')return false;
  battle.ready={plants:false,zombies:false};
  battle.consumedIds=new Set();
  for(const team of ['plants','zombies']){
    const own=battle.units.filter(u=>u.team===team&&u.hp>0&&!u.isPhantom&&!u.clone);
    battle.roundRoster[team]=own.map(u=>({
      id:u.id,team,unit:u.kind??u.type,star:u.star,x:u.x,z:laneToZ(u.lane),lane:u.lane,col:u.col,abilityId:u.abilityId,
    }));
    battle.lastRoundFormation[team]=battle.roundRoster[team].map(item=>({...item}));
    battle.roundStartMaxHp[team]=own.reduce((s,u)=>s+u.maxHp,0);
  }
  battle.combatStartedAt=battle.time;
  battle.phase='combat';
  battle.phaseTimeLeft=AUTOCHESS.combatDuration;
  for(const u of battle.units){
    u.hp=u.maxHp;
    u.shield=u.initialShield??0;
    u.mp=0;
    u.maxMp=unitMaxMp(u);
    u.basicCooldown=0;
    delete u.basicMelee;
    u.manaReadyToCast=false;
    u.manaCastActive=false;
    u.manaFailures=0;
    u.manaRetryAt=0;
    clearAutoContact(u);
    u.statuses=[];
    u.slowUntil=0;
    u.frozenUntil=0;
    u.rebirthLeft=0;
    lockSkillTimers(u);
    if(u.classicGrowthAt!==undefined)u.classicGrowthAt=battle.time;
  }
  battle.emit('roundCombatStart',{round:battle.round,points:roundPoints(battle.round)});
  // If one or both teams deployed 0 units, settle immediately!
  const pAlive=battle.units.some(u=>u.team==='plants'&&u.hp>0);
  const zAlive=battle.units.some(u=>u.team==='zombies'&&u.hp>0);
  if(!pAlive||!zAlive)settleAutoRound(battle,'空阵判负');
  return true;
}

export function rosterHpRatio(battle,team){
  const startMax=battle.roundStartMaxHp?.[team]??0;
  if(startMax<=0)return 0;
  const ids=new Set((battle.roundRoster?.[team]??[]).map(item=>item.id));
  const hp=battle.units.reduce((sum,u)=>sum+(u.team===team&&u.hp>0&&!u.jackRetreat&&ids.has(u.id)?u.hp:0),0);
  return Math.min(1,hp/startMax);
}

export function settleAutoRound(battle,reason){
  if(!battle.autoChess||battle.phase!=='combat')return;
  const pHp=battle.totalHp('plants'),zHp=battle.totalHp('zombies');
  // Units summoned mid-round are not in the starting max HP, so only the starting roster
  // counts toward the remaining-HP ratio; otherwise summoners could exceed 100%.
  const pRatio=rosterHpRatio(battle,'plants');
  const zRatio=rosterHpRatio(battle,'zombies');
  let roundWinner='draw';
  if(pHp<=0&&zHp>0)roundWinner='zombies';
  else if(zHp<=0&&pHp>0)roundWinner='plants';
  else if(Math.abs(pRatio-zRatio)>1e-5)roundWinner=pRatio>zRatio?'plants':'zombies';

  const pts=roundPoints(battle.round);
  if(roundWinner==='plants')battle.scores.plants+=pts;
  else if(roundWinner==='zombies')battle.scores.zombies+=pts;

  const summary={
    round:battle.round,winner:roundWinner,points:roundWinner==='draw'?0:pts,reason,
    pRatio:Math.round(pRatio*100),zRatio:Math.round(zRatio*100),
    scores:{...battle.scores},
  };
  battle.lastRoundResult=summary;
  battle.roundHistory.push(summary);
  battle.emit('roundEnd',summary);

  for(const u of battle.units)battle.cancelSkill(u);
  clearTransientBattleState(battle);

  // Check match end: after at least 6 rounds, if scores differ -> match finished!
  if(battle.round>=battle.maxRounds&&battle.scores.plants!==battle.scores.zombies){
    const winner=battle.scores.plants>battle.scores.zombies?'plants':'zombies';
    battle.finish(winner,`第 ${battle.round} 轮战罢，比分 ${battle.scores.plants} : ${battle.scores.zombies}`);
    return;
  }

  battle.phase='settlement';
  battle.phaseTimeLeft=AUTOCHESS.settlementDuration;
}

export function advanceToNextPrep(battle){
  if(!battle.autoChess||battle.phase!=='settlement')return;
  battle.round++;
  clearTransientBattleState(battle);
  battle.units=[];
  for(const team of ['plants','zombies']){
    const saved=battle.roundRoster[team]??[];
    for(const item of saved){
      if(isConsumableUnit(item.unit)&&battle.consumedIds.has(item.id))continue;
      const u=battle.addUnit(team,item.unit,item.star,item.lane,item.col);
      u.id=item.id;
      setUnitWorldPos(u,item.x,item.z,battle.arena);
      if(item.abilityId&&item.abilityId!==u.nativeAbility){
        u.abilityId=item.abilityId;
        if(PLANTS[item.abilityId])u.range=PLANTS[item.abilityId].range;
      }
      u.mp=0;
      u.maxMp=unitMaxMp(u);
      u.hp=u.maxHp;
      u.shield=u.initialShield??0;
      u.direction=team==='plants'?1:-1;
      lockSkillTimers(u);
    }
    battle.economy[team]+=goldForRound(battle.round);
    battle.shops[team]=Array.from({length:4},()=>rollAutoCard(battle,team));
  }
  battle.consumedIds=new Set();
  battle.ready={plants:false,zombies:false};
  battle.phase='prep';
  battle.phaseTimeLeft=AUTOCHESS.prepDuration;
  battle.emit('roundPrepStart',{round:battle.round,gold:goldForRound(battle.round),overtime:battle.round>battle.maxRounds});
}

// Find nearest valid enemy using Euclidean straight-line distance on the 2D board
// Single pass over battle.units: the cheap distance test runs first and the (pure) target
// predicate only for candidates that would beat the current best, so results match a scan
// over battle.targets(attack) exactly while skipping most of its per-unit checks and allocation.
export function findNearestAutoEnemy(battle,u,range=Infinity,melee=false){
  const attack=battle.attackContext(u,melee);
  let best=null,bestDist=Infinity;
  const direct=typeof battle.isTarget==='function';
  const pool=direct?battle.units:battle.targets(attack);
  const ux=u.x,uz=laneToZ(u.lane),ur=unitBodyRadius(u),team=attack.targetTeam;
  for(const target of pool){
    if(target.grabbedBy||direct&&target.team!==team)continue;
    const dx=ux-target.x,dz=uz-laneToZ(target.lane);
    // max(|dx|,|dz|) never exceeds the hypot, so this lower bound safely skips far targets.
    if(Math.max(Math.abs(dx),Math.abs(dz))-ur-MAX_BODY_RADIUS>Math.min(range,bestDist)+1e-6)continue;
    const d=Math.max(0,Math.hypot(dx,dz)-ur-unitBodyRadius(target));
    if(d<=range+1e-6&&(d<bestDist-1e-6||(Math.abs(d-bestDist)<=1e-6&&target.id<(best?.id??Infinity)))){
      if(direct&&!battle.isTarget(target,attack))continue;
      best=target;bestDist=d;
    }
  }
  return best?{target:best,distance:bestDist}:null;
}

// Both searches of an auto-battle step in one pass: the nearest enemy inside `range` for the
// basic attack (melee context when `melee`) and the nearest enemy anywhere (ranged context).
// Each tracker applies exactly the selection rule of findNearestAutoEnemy.
export function findNearestAutoEnemyPair(battle,u,range,melee){
  if(typeof battle.isTarget!=='function')
    return [findNearestAutoEnemy(battle,u,range,melee),findNearestAutoEnemy(battle,u,Infinity,false)];
  const near=battle.attackContext(u,melee),far=melee?battle.attackContext(u,false):near;
  const ux=u.x,uz=laneToZ(u.lane),ur=unitBodyRadius(u);
  let inRange=null,inDist=Infinity,any=null,anyDist=Infinity;
  for(const target of battle.units){
    if(target.grabbedBy||target.team!==near.targetTeam&&target.team!==far.targetTeam)continue;
    const dx=ux-target.x,dz=uz-laneToZ(target.lane);
    if(Math.max(Math.abs(dx),Math.abs(dz))-ur-MAX_BODY_RADIUS>Math.max(Math.min(range,inDist),anyDist)+1e-6)continue;
    const d=Math.max(0,Math.hypot(dx,dz)-ur-unitBodyRadius(target));
    if(d<=range+1e-6&&(d<inDist-1e-6||(Math.abs(d-inDist)<=1e-6&&target.id<(inRange?.id??Infinity)))&&
       target.team===near.targetTeam&&battle.isTarget(target,near)){
      inRange=target;inDist=d;
    }
    if((d<anyDist-1e-6||(Math.abs(d-anyDist)<=1e-6&&target.id<(any?.id??Infinity)))&&
       target.team===far.targetTeam&&battle.isTarget(target,far)){
      any=target;anyDist=d;
    }
  }
  return [inRange&&{target:inRange,distance:inDist},any&&{target:any,distance:anyDist}];
}

function faceAutoTarget(battle,u,target){
  if(battle.soloArena&&u.kind){
    u.autoAimTargetId=target?.id;
    if(!target){u.direction=1;return;}
  }
  if(target)u.direction=Math.sign(target.x-u.x)||u.direction;
}

// Smooth 2D steering & flanking with same-layer separation so units move around tanks cleanly
export function steerAutoUnit2D(battle,u,target,dt,range=autoAttackRange(u)){
  const speed=autoMoveSpeed(u)*battle.statuses.movementFactor(u);
  if(speed<=0||!battle.canMove(u))return;
  const uz=laneToZ(u.lane),tz=laneToZ(target.lane);
  const dx=target.x-u.x,dz=tz-uz;
  const dist=Math.hypot(dx,dz);
  const desiredGap=Math.max(.18,range*.84);
  const edgeDist=dist-unitBodyRadius(u)-unitBodyRadius(target);
  if(edgeDist<=desiredGap&&dist>1e-5)return;
  let vx=dist>1e-5?dx/dist:u.direction,vz=dist>1e-5?dz/dist:0;
  // Soft separation steering against same-layer units so flankers wrap around frontlines!
  const myR=unitBodyRadius(u),myLayer=unitLayer(u);
  let sepX=0,sepZ=0;
  for(const other of battle.units){
    if(other===u||other===target||other.hp<=0||other.jackRetreat)continue;
    const ox=u.x-other.x,oz=uz-laneToZ(other.lane);
    const od=Math.hypot(ox,oz);
    const minSep=myR+unitBodyRadius(other)+.14;
    if(od<minSep&&od>1e-4&&unitLayer(other)===myLayer){
      const push=(minSep-od)/minSep;
      sepX+=(ox/od)*push*1.55;
      sepZ+=(oz/od)*push*1.55;
      // Add slight perpendicular flank bias if an obstacle sits directly between u and target
      if(other.team!==u.team||od<minSep*.85){
        const cross=ox*vz-oz*vx;
        const side=cross>=0?1:-1;
        sepX+=(-vz*side)*push*.65;
        sepZ+=(vx*side)*push*.65;
      }
    }
  }
  // A crowd in front can push straight back against the approach and freeze the unit in place.
  // Turn that backward push into a sideways slide so blocked units walk around the crowd.
  const backward=sepX*vx+sepZ*vz;
  if(backward<0){
    sepX-=backward*vx;
    sepZ-=backward*vz;
    const lateral=sepX*-vz+sepZ*vx;
    if(Math.abs(lateral)>.05)u.autoSlideSide=Math.sign(lateral);
    const side=u.autoSlideSide??=u.id%2?1:-1;
    sepX+=-vz*side*-backward;
    sepZ+=vx*side*-backward;
  }
  let mvX=vx+sepX,mvZ=vz+sepZ;
  const mvLen=Math.hypot(mvX,mvZ);
  if(mvLen>1e-5){mvX/=mvLen;mvZ/=mvLen;}
  const step=Math.min(Math.max(0,edgeDist-desiredGap*.6),speed*dt);
  if(step<=1e-5)return;
  const nx=u.x+mvX*step,nz=uz+mvZ*step;
  setUnitWorldPos(u,nx,nz,battle.arena);
  if(Math.abs(dx)>.05&&!(battle.soloArena&&u.kind))u.direction=Math.sign(dx);
  u.mode='walk';
}

// Launch a diagonal 2D basic-attack projectile directly toward target's continuous (x, z)
export function fireDiagonalProjectile(battle,u,target,attack,opts={}){
  const kind=opts.kind??u.abilityId;
  const uz=laneToZ(u.lane),tz=laneToZ(target.lane);
  const dx=target.x-u.x,dz=tz-uz;
  const len=Math.max(.001,Math.hypot(dx,dz));
  const speed=opts.speed??9.4;
  const angle=Math.atan2(dz,dx)+(opts.angleOffset??0);
  const vx=Math.cos(angle)*speed,vz=Math.sin(angle)*speed;
  const shot={
    id:battle.nextId++,
    source:u.id,team:u.team,direction:Math.sign(dx)||u.direction,
    attack,lifted:attack.airborne,kind,star:u.star,
    mode:opts.lob?'almanacArc':'autoBolt',
    lane:u.lane,startLane:u.lane,targetLane:target.lane,
    x:u.x,startX:u.x,z:uz,startZ:uz,
    vx,vz,
    targetId:target.id,targetX:target.x,targetZ:tz,
    t:0,duration:Math.max(.26,Math.min(.95,len/speed)),
    damage:opts.damage??battle.damage(u),
    normalAttack:!opts.skill,
    ...(opts.volley&&{volley:opts.volley}),
    missed:Boolean(opts.missed),
    maxDistance:autoAttackRange(u)+2.5,
  };
  if(!opts.lob){
    Object.assign(shot,mouthTiming(kind,battle.time),{mouthPrimary:opts.announce!==false});
    if(shot.mouthUntil!==undefined){
      u.mouthAttackAt=battle.time;
      shot.autoManaOnRelease=shot.normalAttack&&shot.mouthPrimary&&!shot.missed;
    }
  }
  battle.projectiles.push(shot);
  if(opts.announce!==false){
    battle.emit('attack',{id:u.id,x:u.x,lane:u.lane,kind,star:u.star});
  }
  battle.emit('fire',{...shot});
  return shot;
}

export function stepAutoBolt(battle,s,dt){
  const ox=s.x,oz=s.z;
  s.x+=s.vx*dt;s.z+=s.vz*dt;
  s.lane=zToLane(s.z);
  const direct=typeof battle.isTarget==='function';
  const enemies=s.missed?[]:direct?battle.units:battle.targets(s.attack);
  const team=s.attack?.targetTeam;
  let hit=null,bestDist=Infinity;
  const dx=s.x-ox,dz=s.z-oz;
  const lsq=dx*dx+dz*dz;
  for(const z of enemies){
    if(direct&&z.team!==team)continue;
    const r=unitBodyRadius(z)+.22;
    const tx=z.x-ox,tz=laneToZ(z.lane)-oz;
    const t=lsq>1e-8?Math.max(0,Math.min(1,(tx*dx+tz*dz)/lsq)):0;
    const dist=Math.hypot(tx-t*dx,tz-t*dz);
    if(dist<=r){
      const along=Math.hypot(tx,tz);
      if(along<bestDist&&(!direct||battle.isTarget(z,s.attack))){bestDist=along;hit=z;}
    }
  }
  if(hit){
    battle.impact(s,hit,s.x);
    s.done=true;
    return;
  }
  const {halfWidth,halfDepth}=battle.arena??ROOM_ARENA;
  if(Math.hypot(s.x-s.startX,s.z-s.startZ)>=(s.maxDistance??14)||
     Math.abs(s.x-BOARD_MID_X)>halfWidth+1.2||Math.abs(s.z)>halfDepth+1.2){
    s.done=true;
  }
}

export function gainAutoMana(battle,u,amount=AUTOCHESS.mpPerBasicAttack){
  if(!battle.autoChess||!u||u.hp<=0||u.isPhantom||u.clone||u.abilityId===ZOMBIE_MELEE)return false;
  if(isCastingSkill(u))return false;
  const maxMp=u.maxMp??unitMaxMp(u);
  const prev=u.mp??0;
  if(maxMp<=0||prev>=maxMp)return false;
  u.mp=Math.min(maxMp,prev+amount);
  if(u.mp>=maxMp){
    u.manaReadyToCast=true;
    battle.emit('manaFull',{id:u.id,team:u.team,kind:u.kind??u.type,x:u.x,lane:u.lane,mp:u.mp,maxMp});
  }
  return true;
}

const focusedShots={[REPEATER]:2,[GATLING]:4};

function autoVolley(battle,u,count){
  const damage=autoBasicPower(u,battle.damage(u),count);
  const {regularCriticalRate,criticalRate,criticalMultiplier}=battle.balance.config;
  const rate=Math.min(AUTO_BASIC_BALANCE.maxCriticalRate,Math.max(regularCriticalRate,criticalRate));
  const critical=rate>0&&battle.regularCriticalRandom()*100<rate;
  return {id:battle.nextId++,damage,critical,
    multiplier:critical?Math.min(criticalMultiplier,AUTO_BASIC_BALANCE.maxCriticalMultiplier):1,spent:{}};
}

function queueBasicMelee(battle,u,target){
  const kind=u.kind??u.type,profile=basicMeleeProfile(kind);
  const dx=target.x-u.x,dz=laneToZ(target.lane)-laneToZ(u.lane);
  const distance=Math.hypot(dx,dz),pace=Math.max(.4,Math.min(3,attackRate(u,battle.time,true)));
  u.basicMelee={...profile,kind,team:u.team,targetId:target.id,direction:u.direction,
    aimX:distance>1e-6?dx/distance:u.direction,aimZ:distance>1e-6?dz/distance:0,
    start:battle.time,hitAt:battle.time+profile.windup/pace,end:battle.time+profile.duration/pace};
  u.mode='bite';
  battle.emit('attack',{id:u.id,x:u.x,lane:u.lane,kind,star:u.star,basicMelee:true});
}

export function stepBasicMelee(battle,u){
  const swing=u.basicMelee;
  if(!swing)return false;
  if(!battle.canBasicAttack(u)||u.team!==swing.team||u.hp<=0||u.grabbedBy||u.jackRetreat||u.vineSwallow){
    delete u.basicMelee;
    u.mode='idle';
    return false;
  }
  if(!swing.resolved&&battle.time+1e-8>=swing.hitAt){
    swing.resolved=true;
    const range=autoAttackRange(u);
    const enemies=battle.targets(battle.attackContext(u,true)).filter(t=>!t.grabbedBy);
    const inReach=t=>euclideanEdgeDistance(u,t)<=range+1e-6;
    const target=enemies.find(t=>t.id===swing.targetId&&inReach(t));
    let recipients=swing.area==='self'?enemies.filter(inReach):target?[target]:[];
    if(target&&swing.area==='impact')recipients=enemies.filter(t=>
      Math.hypot(t.x-target.x,laneToZ(t.lane)-laneToZ(target.lane))<=RULES.cell);
    const hits=recipients.filter(()=>battle.rollBasicHit(u));
    if(hits.length){
      const volley=autoVolley(battle,u,1);
      for(const victim of hits){
        const counter=swing.kind==='classic-spikerock'&&victim.type===ZOMBONI_ZOMBIE;
        const hitVolley=counter?{...volley,damage:volley.damage*2}:volley;
        battle.strike(u,victim,hitVolley.damage,{volley:hitVolley,
          ...(swing.area==='impact'&&{status:EFFECTS.stun(.72)})});
      }
      gainAutoMana(battle,u);
      const impact=swing.area==='self'?u:hits[0];
      battle.emit('basicMeleeImpact',{id:u.id,targetId:hits[0].id,kind:swing.kind,x:impact.x,lane:impact.lane,
        direction:swing.direction,team:u.team,area:swing.area});
    }
  }
  if(battle.time+1e-8<swing.end)return true;
  delete u.basicMelee;
  u.mode='idle';
  return false;
}

function tickBasicCooldown(battle,u,dt){
  u.basicCooldown=Math.max(0,(u.basicCooldown??0)-dt*attackRate(u,battle.time,true));
}

export function stepMeleeTrial(battle,u,dt){
  tickBasicCooldown(battle,u,dt);
  if(stepBasicMelee(battle,u)||u.basicCooldown>1e-8)return;
  const contact=findNearestAutoEnemy(battle,u,autoAttackRange(u),true);
  if(contact)performAutoBasicAttack(battle,u,contact.target);
}

export function performAutoBasicAttack(battle,u,target){
  if(!battle.canBasicAttack(u)||u.basicMelee||!target||target.hp<=0)return false;
  const key=u.kind??u.type;
  faceAutoTarget(battle,u,target);
  u.basicCooldown=autoBasicInterval(u);
  if(usesAutoMelee(u)){
    queueBasicMelee(battle,u,target);
    return true;
  }
  const attack=battle.attackContext(u);
  u.reserveActionAt=battle.time;
  u.classicActionAt=battle.time;

  if(!battle.rollBasicHit(u)){
    // Whiff / Blind miss: still animates & spends swing cooldown, grants ZERO MP!
    fireDiagonalProjectile(battle,u,target,attack,{missed:true});
    return false;
  }

  const count=focusedShots[key]??1;
  const volley=autoVolley(battle,u,count);
  const fire=(opts={})=>fireDiagonalProjectile(battle,u,target,attack,{volley,damage:volley.damage/count,...opts});
  if(key===REPEATER){
    // Repeater fires 2 bullets in one basic action, grants +10 MP ONCE!
    fire();
    fire({angleOffset:.04,speed:8.6,announce:false});
  }else if(key===GATLING){
    // Gatling fires 4 bullets in one basic action, grants +10 MP ONCE!
    for(let i=0;i<count;i++)fire({angleOffset:(i-1.5)*.035,speed:9.6-i*.35,announce:i===0});
  }else if(key===THREEPEATER){
    for(const offset of [-.24,0,.24])fire({angleOffset:offset,announce:offset===0});
  }else if(key===SPLIT_PEA){
    fire();
    fire({angleOffset:Math.PI,announce:false});
  }else if(key===STARFRUIT){
    for(let i=0;i<5;i++)fire({angleOffset:i*Math.PI*2/5,announce:i===0});
  }else{
    const isLob=[CABBAGE,KERNEL,...MELON_PLANTS,COB,'classic-catapult-zombie','classic-dr-zomboss'].includes(key);
    fire({kind:key,lob:isLob});
  }

  // One valid basic attack action -> +10 MP ONCE!
  if(mouthTiming(key,battle.time).mouthUntil===undefined)gainAutoMana(battle,u);
  return true;
}

// Zombie melee skills that aim with zombie-melee-cast forward(): they reach reach×cell + slack.
const meleeSkills={normal:NORMAL_STARS,shield:SHIELD_STARS,shell:SHELL_STARS,[CONE]:CONE_STARS,[BUCKET]:BUCKET_STARS,
  [DUCKY]:DUCKY_STARS,[CONE_DUCK]:ARMORED_DUCK[CONE_DUCK],[STEEL_DUCK]:ARMORED_DUCK[STEEL_DUCK]};
const independentStarts=new Set(['classicPlantAction','skillStart','newsRain','newsBlackout']);

// Native zombie melee casts accept an aimed target whose centre lies within reach cells + .70
// (see forward() in zombie-melee-cast.js). Convert that to the edge distance the auto layer
// measures, so big bodies such as Wall-nut do not trigger windups the cast will reject.
const MELEE_AIM_SLACK=.70,MELEE_AIM_MARGIN=.08;

// Area skills (Cherry Bomb, Squash, Potato Mine, Scaredy-shroom's counter...) only cover a cell
// or two around the caster. Winding up from basic-attack range would just fail and retry, so these
// units wait (or walk closer) until the target is really inside the area their skill covers.
const AREA_GATED=new Set(['classic-cherry-bomb','classic-jalapeno','classic-tangle-kelp','classic-squash',
  'classic-hypno-shroom','classic-ice-shroom']);
function skillArea(kind,star){
  if(star>=5)return null;
  if(kind===POTATO_MINE)return {reach:star>=3?3:AUTO_BLAST_RADIUS*.8};
  if(OFFENSE_PLANTS.includes(kind)){
    // Released offense skills aim straight at the target, so only the distance along the aim counts.
    const trigger=offenseTrigger(kind,star);
    return trigger.radius!==undefined?{radius:trigger.radius}:{reach:trigger.range*RULES.cell};
  }
  return AREA_GATED.has(kind)?specialRank(kind,star)?.range??null:null;
}
export function skillAreaReady(battle,u,target){
  if(SUPPORT_PLANTS.includes(u.abilityId))return supportHasWork(battle,u);
  const area=skillArea(u.abilityId,u.star);
  if(!area||!target)return true;
  const margin=footprintRadius(target);
  const cols=Math.max(0,Math.abs(target.x-u.x)/RULES.cell-margin),rows=Math.max(0,Math.abs(target.lane-u.lane)-margin);
  if(area.reach!==undefined)return Math.hypot(target.x-u.x,(target.lane-u.lane)*RULES.laneGap)<=area.reach+margin*RULES.cell;
  if(area.radius!==undefined)return Math.hypot(cols,rows)<=area.radius+EPS_AREA;
  // Native row checks treat the chosen target as on the caster's row; a half-row tolerance keeps
  // the auto layer from detonating on foes several rows away.
  return cols<=area.cols+EPS_AREA&&(!(area.rows>0)||rows<=area.rows+.5);
}
const EPS_AREA=1e-6;

function skillRange(u,target){
  const kind=u.abilityId;
  if(u.star===5&&['pea','frost','bloom',DOOM_SHROOM,WOODLAND_MUSHROOM].includes(kind))return Infinity;
  if(kind==='classic-spikeweed'||kind==='classic-spikerock')return 1.75;
  if(kind==='bite'&&Object.hasOwn(meleeSkills,u.type)){
    const reach=meleeSkills[u.type][u.star-1].reach??Infinity;
    if(!Number.isFinite(reach)||!target)return reach*RULES.cell;
    return Math.max(.05,reach*RULES.cell+MELEE_AIM_SLACK-MELEE_AIM_MARGIN-unitBodyRadius(u)-unitBodyRadius(target));
  }
  return autoAttackRange(u);
}

const castEvent=(u)=>({id:u.id,team:u.team,kind:PLANTS[u.abilityId]?u.abilityId:u.kind??u.type,
  star:u.star,x:u.x,lane:u.lane});

function autoContactTarget(battle,u){
  if(u.autoContactId===undefined)return null;
  return battle.units.find(t=>t.id===u.autoContactId&&t.hp>0)??null;
}

function clearAutoContact(u){
  delete u.autoContactId;
  delete u.autoContactLane;
  delete u.autoContactX;
}

function attemptNativeRelease(battle,u,target,runNative,contact){
  const previousEvent=battle.events.at(-1);
  const firstId=battle.nextId;
  unlockSkillTimers(u,battle.time);
  u.cooldown=0;
  u.autoSkillTarget=target;
  const cast=()=>{
    if(u.abilityId===COB)castCob(battle,u.team,{id:u.id,x:target.x,lane:Math.round(target.lane),col:columnAt(target.x)});
    else if(u.abilityId===GARLIC)startGarlic(battle,u);
    else runNative(battle,u,0);
  };
  // Some native skills resolve instantly (a smash, a lunge) without a cast state or start event;
  // beginAbility marks that they really ran, so they count as released instead of repeating.
  let began=false;
  const priorSwing=u.skill,beginAbility=battle.beginAbility;
  battle.beginAbility=function(unit,...rest){
    if(unit===u)began=true;
    return beginAbility.call(this,unit,...rest);
  };
  try{
    if(contact){
      withAutoContact(u,target,cast);
      tagAutoShots(battle,u,target,firstId);
    }else cast();
  }finally{
    delete u.autoSkillTarget;
    battle.beginAbility=beginAbility;
  }
  const eventStart=battle.events.lastIndexOf(previousEvent)+1;
  const explicitAction=battle.events.slice(eventStart).some(e=>e.id===u.id&&independentStarts.has(e.type));
  const launched=battle.projectiles.some(shot=>shot.source===u.id&&shot.id>=firstId&&!shot.normalAttack);
  // A plain basic melee swing also passes through beginAbility; that is not the skill.
  const basicSwing=u.skill!==priorSwing&&u.skill?.kind==='melee';
  const started=began&&!basicSwing||isCastingSkill(u)||explicitAction||launched;
  if(!started){
    // A rejected attempt may still have fired a plain lane shot; drop it with its events.
    battle.projectiles=battle.projectiles.filter(shot=>shot.source!==u.id||shot.id<firstId);
    const own=e=>e.id===u.id||e.source===u.id;
    battle.events=[...battle.events.slice(0,eventStart),...battle.events.slice(eventStart).filter(e=>!own(e))];
  }
  return started;
}

// Lane-based shots from a contact cast bend toward the chosen target's lane over their flight,
// reaching it just before the target's x so the legacy lane hit test can connect.
function tagAutoShots(battle,u,target,firstId){
  if(!target)return;
  for(const shot of battle.projectiles){
    if(shot.source!==u.id||shot.id<firstId||shot.autoDrift||shot.mode==='autoBolt'||shot.mode==='radial')continue;
    // Only row-bound shots drift. Free 2D shots (no lane) and shots already flying at an angle
    // were aimed on purpose (homing, sprays, volleys); leave them be.
    if(!Number.isFinite(shot.lane)||Math.abs(shot.vz??0)>1e-6)continue;
    shot.autoDrift={targetId:target.id,x0:shot.x,offset:shot.lane-(u.autoContactLane??u.lane),
      lane0:shot.lane,targetX:target.x,targetLane:target.lane};
  }
}

// Many skills fire a beat after release (mouth timing, delayed volleys). For a short window
// after release, new skill shots from the caster keep following the released target.
const AUTO_SHOT_FOLLOW=1.5;
function followReleasedShots(battle,u){
  const aim=u.autoShotAim;
  if(!aim)return;
  const target=battle.units.find(t=>t.id===aim.targetId&&t.hp>0);
  if(target)tagAutoShots(battle,u,target,aim.firstId);
  aim.firstId=battle.nextId;
  if(!target||battle.time>aim.until)delete u.autoShotAim;
}

export function driftAutoShot(battle,shot){
  const drift=shot.autoDrift;
  const target=battle.units.find(t=>t.id===drift.targetId&&t.hp>0);
  if(target){drift.targetX=target.x;drift.targetLane=target.lane;}
  const span=drift.targetX-drift.x0;
  const lead=Math.sign(span)*Math.min(.6,Math.abs(span)*.3);
  const progress=Math.abs(span)<.3?1:Math.max(0,Math.min(1,(shot.x-drift.x0)/(span-lead)));
  shot.lane=progress>=1?drift.targetLane+drift.offset:drift.lane0+progress*(drift.targetLane+drift.offset-drift.lane0);
  // Vector shots collide by their z coordinate; keep it on the drifted row.
  if(shot.z!==undefined)shot.z=laneToZ(shot.lane);
}

function releaseAutoSkill(battle,u,target,runNative){
  clearAutoContact(u);
  if(attemptNativeRelease(battle,u,target,runNative,false))return true;
  // The native skill still uses lane/column reach. Retry with the chosen target treated as
  // touching, and keep that contact for the rest of this cast so its hits can land.
  u.autoContactId=target.id;
  u.autoContactLane=u.lane;
  u.autoContactX=u.x;
  if(attemptNativeRelease(battle,u,target,runNative,true))return true;
  lockSkillTimers(u);
  clearAutoContact(u);
  return false;
}

// Mobile units whose skill travels along a single board row (charges, vaults, dives, rolls).
// The auto layer walks them into the target's row before winding up, so the row path hits it.
const ROW_SKILLS={
  charger:[1,2,3,4,5],'classic-pole-vaulting':[2,3],'classic-snorkel':[2],'classic-dolphin-rider':[2],
  'classic-bobsled-team':[1],'classic-balloon-zombie':[1],'classic-zombie-yeti':[1],
};
const ROW_ALIGN={tolerance:.15,snap:.6,maxTime:1.5};
const usesRowSkill=u=>(!u.nativeAbility||u.abilityId===u.nativeAbility)&&
  Boolean(ROW_SKILLS[u.kind??u.type]?.includes(u.star));
function snapToRow(battle,u,target){
  if(Math.abs(target.lane-u.lane)>1e-6)setUnitWorldPos(u,u.x,laneToZ(target.lane),battle.arena);
}
// Returns true while the unit is still walking sideways into the target's row.
function alignToSkillRow(battle,u,target,dt){
  if(!usesRowSkill(u))return false;
  const gap=target.lane-u.lane;
  if(Math.abs(gap)<=ROW_ALIGN.tolerance){
    snapToRow(battle,u,target);
    delete u.autoAlignStart;
    return false;
  }
  const speed=autoMoveSpeed(u)*battle.statuses.movementFactor(u);
  u.autoAlignStart??=battle.time;
  if(speed<=0||!battle.canMove(u)||battle.time-u.autoAlignStart>ROW_ALIGN.maxTime)return false;
  const z=laneToZ(u.lane),dz=laneToZ(target.lane)-z;
  setUnitWorldPos(u,u.x,z+Math.sign(dz)*Math.min(Math.abs(dz),speed*dt),battle.arena);
  u.mode='walk';
  return true;
}

function tryTriggerManaSkill(battle,u,dt,runNative){
  const near=findNearestAutoEnemy(battle,u,Infinity,false);
  const pending=u.manaWindup;
  const range=skillRange(u,near?.target);
  const outOfRange=!near||near.distance>range+1e-6;
  if(outOfRange||!skillAreaReady(battle,u,near.target)){
    if(pending)battle.cancelSkill(u);
    if(near&&autoMoveSpeed(u)>0){
      faceAutoTarget(battle,u,null);
      steerAutoUnit2D(battle,u,near.target,dt,outOfRange?range:.05);
      return true;
    }
    return false;
  }
  if(!pending&&(u.manaRetryAt??0)>battle.time)return false;
  const {target}=near;
  faceAutoTarget(battle,u,target);
  if(!pending){
    if(alignToSkillRow(battle,u,target,dt))return true;
    delete u.autoAlignStart;
    u.manaWindup={start:battle.time,end:battle.time+AUTOCHESS.skillWindup};
    u.mode='skill';
    battle.emit('skillWindup',castEvent(u));
    return true;
  }
  if(battle.time+1e-8<pending.end)return true;
  delete u.manaWindup;
  // The target may have drifted during the windup; a small step keeps the row path on it.
  if(usesRowSkill(u)&&Math.abs(target.lane-u.lane)<=ROW_ALIGN.snap&&battle.canMove(u))snapToRow(battle,u,target);
  if(releaseAutoSkill(battle,u,target,runNative)){
    u.mp=0;
    u.manaReadyToCast=false;
    u.manaCastActive=isCastingSkill(u);
    u.manaFailures=0;
    u.autoShotAim={targetId:target.id,firstId:battle.nextId,until:battle.time+AUTO_SHOT_FOLLOW};
    battle.emit('skillRelease',castEvent(u));
    return true;
  }
  // The native skill found no valid target from here. Back off so repeated windups
  // do not keep interrupting basic attacks while the unit waits for a usable angle.
  u.mode='idle';
  u.manaFailures=(u.manaFailures??0)+1;
  u.manaRetryAt=battle.time+Math.min(AUTOCHESS.manaRetryMax,AUTOCHESS.manaRetryBase*2**(u.manaFailures-1));
  return false;
}

// Step a single unit inside Auto-Chess combat (replaces timer-cooldown loop!)
export function stepAutoChessUnit(battle,u,dt,runNative){
  if(u.autoShotAim)followReleasedShots(battle,u);
  if(u.manaWindup&&(u.knockFlight||u.chargeHeldBy||u.grabbedBy||u.vineSwallow||u.finaleLock&&!u.finaleLock.allowsAttack)){
    battle.cancelSkill(u);
  }
  if(statusOf(u,'timeStop',battle.time))return;
  if(u.hp<=0||u.jackRetreat||u.rebirthLeft>0||u.vineSwallow||u.grabbedBy||u.chargeHeldBy||
     u.knockFlight||(u.finaleLock&&!u.finaleLock.allowsAttack)){
    delete u.basicMelee;
    return;
  }

  const swinging=Boolean(u.basicMelee);
  if(swinging){
    tickBasicCooldown(battle,u,dt);
    if(stepBasicMelee(battle,u))return;
  }
  // 1. If currently running an active 1–5★ skill, let its authentic choreography finish!
  if(isCastingSkill(u)){
    const contactTarget=autoContactTarget(battle,u),firstId=battle.nextId;
    withAutoContact(u,contactTarget,()=>runNative(battle,u,dt));
    tagAutoShots(battle,u,contactTarget,firstId);
    if(!isCastingSkill(u)){
      u.manaCastActive=false;
      lockSkillTimers(u);
      clearAutoContact(u);
    }
    return;
  }
  if(u.manaCastActive){
    u.manaCastActive=false;
    lockSkillTimers(u);
    clearAutoContact(u);
  }
  if(u.manaWindup&&!battle.canAttack(u))battle.cancelSkill(u);

  // 2. If MP is full and living enemies remain -> trigger authentic 1–5★ skill!
  const maxMp=u.maxMp??unitMaxMp(u);
  if(u.abilityId!==ZOMBIE_MELEE&&maxMp>0&&(u.mp??0)>=maxMp&&battle.canAttack(u)){
    if(tryTriggerManaSkill(battle,u,dt,runNative))return;
  }

  // 3. Basic-attack & 2D movement loop (Euclidean straight-line targeting!)
  if(!swinging)tickBasicCooldown(battle,u,dt);
  const range=autoAttackRange(u);
  const melee=usesAutoMelee(u);
  const [inRange,anyEnemy]=findNearestAutoEnemyPair(battle,u,range,melee);
  if(inRange){
    faceAutoTarget(battle,u,inRange.target);
    if(u.basicCooldown<=1e-8&&battle.canBasicAttack(u)){
      performAutoBasicAttack(battle,u,inRange.target);
    }else if(u.type){
      u.mode='idle';
    }
    return;
  }

  // No target in range yet: mobile units steer in 2D toward nearest enemy; rooted plants wait (0 MP)!
  const soloPlant=battle.soloArena&&u.kind;
  if(soloPlant)faceAutoTarget(battle,u,null);
  if(anyEnemy){
    if(!soloPlant)faceAutoTarget(battle,u,anyEnemy.target);
    if(autoMoveSpeed(u)>0)steerAutoUnit2D(battle,u,anyEnemy.target,dt);
    else if(u.type)u.mode='idle';
  }
}

// Check if combat round has ended (elimination or 35s timeout)
export function checkAutoRoundEnd(battle){
  if(!battle.autoChess||battle.phase!=='combat')return;
  const pAlive=battle.units.some(u=>u.team==='plants'&&u.hp>0&&!u.jackRetreat);
  const zAlive=battle.units.some(u=>u.team==='zombies'&&u.hp>0&&!u.jackRetreat);
  if(!pAlive||!zAlive){
    settleAutoRound(battle,'清场获胜');
    return;
  }
  if(battle.phaseTimeLeft<=1e-8){
    settleAutoRound(battle,'35秒超时 · 按剩余总生命比例判定');
  }
}

// Smart TFT AI during Prep phase (buys, merges, upgrades shop, uses R5+ Targeted 5★ Ascension, positions tactically!)
export function stepAutoChessAI(battle){
  const team=battle.aiTeam;
  if(!battle.autoChess||!team||battle.phase!=='prep')return;

  const own=()=>battle.units.filter(u=>u.team===team&&u.hp>0);
  const tanks=new Set(['nut','classic-tallnut','classic-pumpkin','shield','shell','classic-buckethead','classic-gargantuar','classic-zombie-yeti','classic-zomboni','classic-chomper']);

  // 1. Round 5+: Use Targeted 5★ Ascension if AI has a 4★ unit and enough gold!
  if(battle.round>=AUTOCHESS.ascensionRound&&!battle.ascensionUsed[team]&&battle.economy[team]>=AUTOCHESS.ascensionCost){
    const fourStar=own().find(u=>u.star===4);
    if(fourStar)battle.ascendUnit(team,fourStar.id);
  }

  // 2. Merge matching pairs from shop onto board immediately!
  for(let i=0;i<battle.shops[team].length;i++){
    const card=battle.shops[team][i];
    if(!card||battle.economy[team]<priceFor(card.star))continue;
    const match=own().find(u=>(u.kind??u.type)===card.unit&&u.star===card.star&&u.star<5);
    if(match)battle.placeAt(team,i,match.x,laneToZ(match.lane));
  }

  // 3. Upgrade shop level strategically (prioritize Lv 4 for 5 pop, Lv 7 for 6 pop + 4★ rolls!)
  const lvCost=autochessNextLevelCost(battle.levels[team]);
  const targetLv=battle.round<=2?3:battle.round<=4?7:10;
  if(lvCost!==undefined&&battle.levels[team]<targetLv&&battle.economy[team]>=lvCost+(battle.round>=4?4:6)){
    battle.upgradeLevel(team);
  }

  // 4. Fill board up to pop cap with tactical front/back positioning
  const home=battle.soloArena?soloFormationCenter(team,battle.playerTeam):null;
  const depthSlots=home?[-.95,.8,-1.8,1.75,0,-.45,.45,-1.3,1.3]:[-3.1,-1.55,0,1.55,3.1,-2.3,2.3,-.75,.75];
  let guard=0;
  while(teamPopCount(battle,team)<teamPopCap(battle,team)&&guard++<8){
    const affordable=battle.shops[team]
      .map((card,index)=>({card,index}))
      .filter(({card})=>card&&battle.economy[team]>=priceFor(card.star))
      .sort((a,b)=>b.card.star-a.card.star);
    if(!affordable.length)break;
    const pick=affordable[0];
    const isTank=tanks.has(pick.card.unit);
    const towardCenter=team==='plants'?1:-1;
    const frontX=home?home.x+towardCenter*1.15:BOARD_MID_X-towardCenter*1.15;
    const {halfWidth}=battle.arena??ROOM_ARENA;
    const backX=home?home.x-towardCenter*1.15:BOARD_MID_X-(halfWidth-1.25)*towardCenter;
    const baseX=isTank?frontX:backX;
    let placed=false;
    // Shift flanks slightly across rounds so AI counter-positions!
    const rot=(battle.round*2)%depthSlots.length;
    for(let k=0;k<depthSlots.length;k++){
      const z=(home?.z??0)+depthSlots[(k+rot)%depthSlots.length];
      const pt=clampHalfPoint(team,baseX+(k%2?-.45:.45)*towardCenter,z,unitBodyRadius(pick.card.unit),battle.arena);
      if(battle.placeAt(team,pick.index,pt.x,pt.z).ok){placed=true;break;}
    }
    if(!placed)break;
  }

  // 5. Spend spare gold refreshing for upgrades if board is full
  if(battle.economy[team]>=AUTOCHESS.refreshCost+priceFor(2)&&battle.round>=2){
    const wantSaveForAscend=battle.round>=4&&!battle.ascensionUsed[team]&&own().some(u=>u.star>=3)&&battle.economy[team]<AUTOCHESS.ascensionCost+4;
    if(!wantSaveForAscend&&battle.refresh(team).ok){
      for(let i=0;i<battle.shops[team].length;i++){
        const card=battle.shops[team][i];
        if(!card||battle.economy[team]<priceFor(card.star))continue;
        const match=own().find(u=>(u.kind??u.type)===card.unit&&u.star===card.star&&u.star<5);
        if(match)battle.placeAt(team,i,match.x,laneToZ(match.lane));
      }
    }
  }
}
