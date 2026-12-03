import {KERNEL,kernelInfo,startKernel} from './kernel-skill.js';
import {CABBAGE,cabbageInfo,startCabbage} from './cabbage-skill.js';
import {SUPPORT_PLANTS,supportInfo,startSupportPlant} from './support-plants.js';
import {SPECIAL_PLANTS,specialInfo} from './plant-special-specs.js';
import {startSpecialPlant} from './plant-special.js';
import {OFFENSE_PLANTS,offenseInfo,startPlantOffense} from './plant-offense.js';
import {ECONOMY_PLANTS,economyInfo,startEconomyPlant} from './economy-plants.js';
import {PUMPKIN,pumpkinInfo,startPumpkin} from './pumpkin-skill.js';
import {BLOOM,bloomSkillInfo,tickBloom} from './bloom-skill.js';
import {RULES,DOOM_SHROOM,IMP_ZOMBIE,MIRE_ZOMBIE,NEWSPAPER_ZOMBIE,PIXEL_ZOMBIE,POLE_ZOMBIE,POTATO_MINE,RED_ZOMBIE,SNAPPING_VINE,UMBER_MUSHROOM,WOODLAND_MUSHROOM,ZOMBONI_ZOMBIE,statsFor} from './config.js';
import {tickMireZombie} from './mire-zombie-skill.js';
import {tickNewspaperZombie} from './newspaper-zombie-skill.js';
import {tickPoleZombie} from './pole-zombie-skill.js';
import {tickRedZombie} from './red-zombie-skill.js';
import {tickImpZombie} from './imp-zombie-skill.js';
import {tickPixelZombie} from './pixel-zombie-skill.js';
import {BALLOON,tickBalloon} from './balloon-skill.js';
import {POGO} from './pogo-skill.js';
import {BUNGEE,tickBungee} from './bungee-skill.js';
import {YETI,tickYeti} from './yeti-skill.js';
import {tryFinalRoster} from './final-roster-skill.js';
import {DIGGER,tickDigger} from './digger-skill.js';
import {BOBSLED,tickBobsled} from './bobsled-skill.js';
import {driveZomboni} from './zomboni-zombie-skill.js';
import {CLASSIC_PLANTS} from './classic-plants.js';
import {SPIKE_PLANTS,spikeInfo,startSpikeSkill} from './spike-skills.js';
import {tickClassicPlant} from './classic-plant-skills.js';
import {RESERVE_PLANTS,RESERVE_ZOMBIES} from './reserve-cards.js';
import {ALMANAC_PLANTS} from './almanac-cards.js';
import {MELEE_PLANTS,MELEE_ZOMBIES,ZOMBIE_MELEE} from './melee-cards.js';
import {tickAlmanacPlant,tickAlmanacZombie} from './almanac-skills.js';
import {tickReservePlant,tickReserveZombie} from './reserve-skills.js';
import {tickWoodlandMushroom,woodlandSkillInfo} from './woodland-mushroom-skill.js';
import {tickUmberMushroom,umberSkillInfo} from './umber-mushroom-skill.js';
import {frostSkillInfo,tickFrost} from './frost-skill.js';
import {tickVine,vineSkillInfo} from './vine-skill.js';
import {doomSkillInfo,tickDoom} from './doom-skill.js';
import {CACTUS,cactusSkillInfo,tickCactus} from './cactus-skill.js';
import {potatoSkillInfo,tickPotato} from './potato-skill.js';
import {REPEATER,repeaterSkillInfo,tickRepeater} from './repeater-skill.js';
import {GATLING,gatlingSkillInfo,tickGatling} from './gatling-skill.js';
import {attackRate} from './statuses.js';
import {THREEPEATER} from './shooter-mouth.js';
import {threepeaterSkillInfo,tickThreepeater} from './threepeater-skill.js';
import {CHOMPER,GLOOM_SHROOM,PUFF_SHROOM,SEA_SHROOM,SPLIT_PEA,STARFRUIT} from './plant-skill-projectiles.js';
import {splitSkillInfo,tickSplitPea} from './split-pea-skill.js';
import {puffSkillInfo,tickPuffShroom} from './puff-shroom-skill.js';
import {seaSkillInfo,tickSeaShroom} from './sea-shroom-skill.js';
import {starSkillInfo,tickStarfruit} from './starfruit-skill.js';
import {chomperSkillInfo,tickChomper} from './chomper-skill.js';
import {gloomSkillInfo,tickGloomShroom} from './gloom-shroom-skill.js';
import {FORTRESS_PLANTS,fortressInfo,tickFortress} from './nut-fortress-skill.js';
import {MELON_PLANTS,melonInfo,tickMelon} from './melon-skill.js';
import {GARLIC,garlicInfo} from './garlic-skill.js';
import {COB,cobInfo} from './cob-skill.js';
import {tickChargerZombie} from './charger-zombie-skill.js';
import {footprintRadius,laneDistance,laneGap,xGap} from './board-occupancy.js';
export const ABILITIES={
 pea:{name:'豌豆射手',five:'万向豌豆风暴',clip:'pea'},frost:{name:'寒冰射手',five:'极寒冰封',clip:'frost'},bloom:{name:'爆裂菇',five:'万毒创生·灭世孢灾',clip:'bloom'},nut:{name:'坚果守卫',five:'永恒守护·万壳天陨',clip:'nut'}
};
export function abilityInfo(id,star,balance){
 if(SPECIAL_PLANTS.includes(id))return specialInfo(id,star);
 if(ECONOMY_PLANTS.includes(id))return economyInfo(id,star);
 if(OFFENSE_PLANTS.includes(id))return offenseInfo(id,star);
 if(id===KERNEL)return kernelInfo(star);
 if(id===CABBAGE)return cabbageInfo(star);
 if(SUPPORT_PLANTS.includes(id))return supportInfo(id,star);
 if(id===PUMPKIN)return pumpkinInfo(star,balance);
 if(SPIKE_PLANTS.includes(id))return spikeInfo(id,star,balance);
 if(FORTRESS_PLANTS.includes(id))return fortressInfo(id,star);
 if(MELON_PLANTS.includes(id))return melonInfo(id,star);
 if(id===COB)return cobInfo(star);
 if(id===GARLIC)return garlicInfo(star,balance);
 const melee=MELEE_PLANTS[id];
 if(melee)return {name:melee.trait,timing:`间隔 ${Number(statsFor(id,star).interval.toFixed(2))} 秒`,steps:[melee.description],note:''};
 if(ALMANAC_PLANTS[id]){
  const plant=ALMANAC_PLANTS[id];
  return {name:plant.trait,timing:'满足条件时自动触发',steps:[plant.description],note:''};
 }
 if(id===POTATO_MINE)return potatoSkillInfo(star);
 if(id===REPEATER)return repeaterSkillInfo(star);
 if(id===GATLING)return gatlingSkillInfo(star);
 if(id===THREEPEATER)return threepeaterSkillInfo(star);
 if(id===SPLIT_PEA)return splitSkillInfo(star);
 if(id===PUFF_SHROOM)return puffSkillInfo(star);
 if(id===SEA_SHROOM)return seaSkillInfo(star);
 if(id===STARFRUIT)return starSkillInfo(star);
 if(id===CHOMPER)return chomperSkillInfo(star);
 if(id===GLOOM_SHROOM)return gloomSkillInfo(star);
 if(id===CACTUS)return cactusSkillInfo(star);
 if(RESERVE_PLANTS[id]){
  const plant=RESERVE_PLANTS[id];
  return {name:plant.trait,timing:`准备 ${plant.windup} 秒 · 触发后退场`,steps:[plant.description],note:''};
 }
 const classic=CLASSIC_PLANTS[id];
 if(classic){
  const interval=Number(statsFor(id,star).interval.toFixed(2));
  return {name:classic.trait,timing:interval?`间隔 ${interval} 秒`:'满足条件时触发',
   steps:[classic.description],note:'各星级沿用同一种技能，按现有规则成长。'};
 }
 if(id===WOODLAND_MUSHROOM)return woodlandSkillInfo(star);
 if(id===UMBER_MUSHROOM)return umberSkillInfo(star,balance?.config.criticalMultiplier);
 if(id==='frost')return frostSkillInfo(star);
 if(id===SNAPPING_VINE)return vineSkillInfo(star);
 if(id===DOOM_SHROOM)return doomSkillInfo(star);
 if(id===BLOOM)return bloomSkillInfo(star);
 const a=ABILITIES[id];
 if(star<5)return {name:a.name+' · '+star+'星',timing:'按基础攻击间隔循环',steps:['按施法者阵营寻找敌方目标','从角色或附魔投影的锚点释放','伤害、减速与冷却由技能系统结算'],note:'技能可由任意植物或僵尸承载；伤害按承载者面板计算。'};
 return {name:a.five,timing:'散射2秒 → 冷却1秒',steps:['中心聚能','每0.1秒向360°散射24颗豌豆','20轮结束，冷却1秒后重复'],note:'真实二维弹道，向所有方向攻击敌方，每颗14%面板伤害。'};
}
function tickMelee(b,u,card,walks,dt){
 const attack=b.attackContext(u,true);
 const targets=b.targets(attack).filter(target=>laneGap(u,target)===0&&!target.grabbedBy);
 const inReach=target=>xGap(u,target)<=u.range&&
  (attack.blindOrigin||(target.x-u.x)*u.direction>=-.22-(footprintRadius(u)+footprintRadius(target))*RULES.cell);
 const swing=u.skill?.kind==='melee'?u.skill:null;
 if(swing){
  if(!swing.landed&&b.time+1e-8>=swing.hitAt){
   swing.landed=true;
   const target=targets.find(target=>target.id===swing.targetId&&inReach(target));
   if(target)b.basicStrike(u,target,b.damage(u));
  }
  if(b.time+1e-8<swing.end)return;
  u.skill=null;
 }
 if(walks)u.mode='idle';
 const target=targets.filter(target=>walks||inReach(target)).sort((a,c)=>xGap(u,a)-xGap(u,c)||a.id-c.id)[0];
 if(!target)return;
 if(walks){
  u.direction=Math.sign(target.x-u.x)||u.direction;
  if(!inReach(target)){
   if(b.canMove(u))b.walkToward(u,target,dt);
   return;
  }
 }
 if(u.cooldown>1e-8||!b.canBasicAttack(u))return;
 b.beginAbility(u);
 u.cooldown=u.interval;
 u.skill={kind:'melee',start:b.time,hitAt:b.time+card.windup,end:b.time+card.attackTime,targetId:target.id,landed:false};
 if(walks)u.mode='bite';
 b.emit('attack',{id:u.id,x:u.x,lane:u.lane,kind:walks?u.type:u.abilityId,star:u.star});
}

// The runtime knows only hosts and combat services; no plant/zombie class imports.
export function runAbility(b,u,dt){
 if(tryFinalRoster(b,u))return;
 if(u.type==='charger'&&u.abilityId==='bite'){tickChargerZombie(b,u,dt);return;}
 if(u.type===ZOMBONI_ZOMBIE&&u.abilityId==='crush'){driveZomboni(b,u,dt);return;}
 const id=u.abilityId,star=u.star;
 if(SPECIAL_PLANTS.includes(id)){startSpecialPlant(b,u);return;}
 if(id===GARLIC)return;
 const producer=ECONOMY_PLANTS.includes(id);
 if(id!==DOOM_SHROOM||star===5)u.cooldown-=dt*attackRate(u,b.time,!producer);
 if(id===KERNEL){const wasSkill=Boolean(u.skill?.kind===KERNEL);const started=startKernel(b,u);if(wasSkill||!started)tickAlmanacPlant(b,u);return;}
 if(id===CABBAGE){if(!startCabbage(b,u))tickAlmanacPlant(b,u);return;}
 if(SUPPORT_PLANTS.includes(id)){startSupportPlant(b,u);return;}
 if(u.rebirthLeft>0||!b.canAttack(u))return;
 if(producer){
  startEconomyPlant(b,u);
  const classic=CLASSIC_PLANTS[id];
  if(classic)tickClassicPlant(b,u,classic.behavior);
  else tickAlmanacPlant(b,u);
  return;
 }
 if(OFFENSE_PLANTS.includes(id)&&startPlantOffense(b,u))return;
 if(id===BLOOM){tickBloom(b,u);return;}
 const meleeCard=id===ZOMBIE_MELEE?MELEE_ZOMBIES[u.type]:MELEE_PLANTS[id];
 if(meleeCard){tickMelee(b,u,meleeCard,id===ZOMBIE_MELEE,dt);return;}
 if(ALMANAC_PLANTS[id]){
  if(!MELON_PLANTS.includes(id)||!tickMelon(b,u))tickAlmanacPlant(b,u);
  return;
 }
 if(id===BALLOON||id==='almanac-zombie'&&u.type===BALLOON){tickBalloon(b,u,dt);return;}
 if(id===YETI||id==='almanac-zombie'&&u.type===YETI){tickYeti(b,u,dt);return;}
 if(id===DIGGER||id==='almanac-zombie'&&u.type===DIGGER){tickDigger(b,u,dt);return;}
 if(id===BOBSLED){tickBobsled(b,u,dt);return;}
 if(id===BUNGEE){tickBungee(b,u);return;}
 if(id==='almanac-zombie'||id===POGO){tickAlmanacZombie(b,u,dt);return;}
 if(RESERVE_PLANTS[id]){tickReservePlant(b,u);return;}
 if(id==='bite'&&RESERVE_ZOMBIES[u.type]){tickReserveZombie(b,u);return;}
 if(id===CACTUS){tickCactus(b,u);return;}
 if(id===POTATO_MINE){tickPotato(b,u,dt);return;}
 if(id===REPEATER){tickRepeater(b,u,dt);return;}
 if(id===GATLING){tickGatling(b,u);return;}
 if(id===THREEPEATER&&tickThreepeater(b,u))return;
 if(id===SPLIT_PEA&&tickSplitPea(b,u))return;
 if(id===PUFF_SHROOM&&tickPuffShroom(b,u))return;
 if(id===SEA_SHROOM&&tickSeaShroom(b,u))return;
 if(id===STARFRUIT&&tickStarfruit(b,u))return;
 if(id===CHOMPER&&tickChomper(b,u))return;
 if(id===GLOOM_SHROOM&&tickGloomShroom(b,u))return;
 if(FORTRESS_PLANTS.includes(id)&&tickFortress(b,u))return;
 if(id===PUMPKIN){startPumpkin(b,u);return;}
 if(SPIKE_PLANTS.includes(id)){
  if(!u.skill&&u.spikeReadyAt===undefined&&u.cooldown<=1e-8){
   tickClassicPlant(b,u,CLASSIC_PLANTS[id].behavior);
   if(u.cooldown>1e-8)return;
  }
  if(!startSpikeSkill(b,u))tickClassicPlant(b,u,CLASSIC_PLANTS[id].behavior);
  return;
 }
 if(Object.hasOwn(CLASSIC_PLANTS,id)){tickClassicPlant(b,u,CLASSIC_PLANTS[id].behavior);return;}
 if(u.type===MIRE_ZOMBIE&&id==='bite'){tickMireZombie(b,u);return;}
 if(u.type===NEWSPAPER_ZOMBIE&&id==='bite'){tickNewspaperZombie(b,u);return;}
 if(u.type===POLE_ZOMBIE&&id==='bite'){tickPoleZombie(b,u);return;}
 if(u.type===RED_ZOMBIE&&id==='bite'){tickRedZombie(b,u);return;}
 if(u.type===IMP_ZOMBIE&&id==='bite'){tickImpZombie(b,u);return;}
 if(u.type===PIXEL_ZOMBIE&&id==='bite'){tickPixelZombie(b,u);return;}
 if(id===WOODLAND_MUSHROOM){tickWoodlandMushroom(b,u);return;}
 if(id===UMBER_MUSHROOM){tickUmberMushroom(b,u);return;}
 if(id==='frost'){tickFrost(b,u);return;}
 if(id===SNAPPING_VINE){tickVine(b,u);return;}
 if(id===DOOM_SHROOM){tickDoom(b,u);return;}
 const melee=id==='nut'||id==='bite',attack=b.attackContext(u,melee);
 const enemies=b.targets(attack),forward=z=>attack.blindOrigin||(z.x-u.x)*u.direction>=-.25-(footprintRadius(u)+footprintRadius(z))*RULES.cell;
 if(u.cooldown>1e-8)return;
 if(!b.canBasicAttack(u))return;
 const pool=id==='pea'?b.basicProjectileTargets(attack):enemies;
 const target=pool.filter(z=>(melee?laneGap(z,u)===0:laneDistance(z,u.lane)===0)&&forward(z)&&(attack.blindOrigin||(melee?xGap(z,u):Math.abs(z.x-u.x))<=u.range)).sort((a,c)=>Math.abs(a.x-u.x)-Math.abs(c.x-u.x))[0];
 if(!target)return;
 if(u.autoSkillTarget)return;
 b.beginAbility(u);
 u.cooldown=u.interval;
 if(id==='bite'){
  b.basicStrike(u,target,b.damage(u));u.mode='bite';
  return;
 }
 if(id==='nut'){b.basicStrike(u,target,b.damage(u));b.emit('attack',{id:u.id,x:u.x,lane:u.lane,kind:id,star});b.emit('slam',{x:target.x,lane:u.lane,five:false});return;}
 b.launch(u,target,'bolt',attack);
}
