import {PLANTS,RULES,statsFor} from './config.js';
import {CABBAGE,CABBAGE_STARS,CABBAGE_THROW} from './cabbage-skill.js';
import {collectMarkedGold} from './economy-plants.js';
import {ALMANAC_PLANTS,ALMANAC_ZOMBIES} from './almanac-cards.js';
import {columnAt,freeBoardCell,laneGap,xDistance,xGap} from './board-occupancy.js';
import {EFFECTS,isAirborne} from './statuses.js';
import {absorbShield,shieldValue} from './shield-zombie-skill.js';
import {startKnock} from './knock-motion.js';
import {MELON_PLANTS,MELON_THROW_TIME} from './melon-skill.js';
import {hasDiggerPick,stripDiggerPick} from './digger-skill.js';
import {POGO,hasPogoSpring,stripPogoSpring,tickPogo} from './pogo-skill.js';
import {COB} from './cob-skill.js';
import {KERNEL as KERNEL_SKILL,kernelAmmo} from './kernel-skill.js';

const EPS=1e-8;
const card=slug=>'classic-'+slug;
const KERNEL=card('kernel-pult'),MELON=card('melon-pult');
const WINTER=card('winter-melon'),CATTAIL=card('cattail');
const MAGNET=card('magnet-shroom'),UMBRELLA=card('umbrella-leaf'),MARIGOLD=card('marigold');
const GOLD=card('gold-magnet'),IMITATER=card('imitater');
const TALL_NUT=card('tallnut'),YETI=card('zombie-yeti'),BUNGEE=card('bungee-zombie');
const LADDER=card('ladder-zombie'),CATAPULT=card('catapult-zombie'),GIANT=card('gargantuar'),BOSS=card('dr-zomboss');
const faces=['front','rear','top'];
const metalGuards=new Set(['shield',card('buckethead'),card('bucket-ducky'),LADDER]);
const projectiles=new Set([CABBAGE,KERNEL,MELON,WINTER,CATTAIL,CATAPULT,BOSS]);
const splash=new Map([[MELON,.70],[WINTER,.70],[BOSS,.70]]);
const plantHelp=new Set([UMBRELLA,GOLD]);
const distance=(a,b)=>Math.hypot(xGap(a,b),laneGap(a,b)*RULES.laneGap);
const inArea=(unit,center)=>laneGap(unit,center)<=1&&xDistance(unit,center.x)<=RULES.cell+.12;
const ahead=(u,z,attack)=>attack.blindOrigin||(z.x-u.x)*u.direction>=-.22;
const nearest=(u,targets)=>targets.slice().sort((a,c)=>distance(u,a)-distance(u,c)||a.id-c.id)[0];

function begin(b,u,kind){
 b.beginAbility(u);
 u.cooldown=u.interval;
 u.reserveActionAt=b.time;
 b.emit('attack',{id:u.id,kind,x:u.x,lane:u.lane});
}

function impact(b,u,kind,x=u.x,lane=u.lane){
 b.emit('reserveImpact',{id:u.id,kind,x,lane});
}

function cast(b,u,kind,target,windup){
 begin(b,u,kind);
 u.almanacCast={kind,id:target.id,x:target.x,lane:target.lane,started:b.time,until:b.time+windup};
}

function readyToRelease(b,u){
 if(b.time+EPS<u.almanacCast.until)return null;
 const pending=u.almanacCast;
 delete u.almanacCast;
 return pending;
}

function aimPlant(b,u,kind,attack){
 const targets=b.targets(attack);
 if(kind===CATTAIL){
  const near=targets.filter(z=>distance(u,z)<=u.range);
  return nearest(u,near.filter(z=>isAirborne(z,b.time)))??nearest(u,near);
 }
 const line=targets.filter(z=>laneGap(u,z)===0&&xGap(u,z)<=u.range&&ahead(u,z,attack));
 if(kind===CABBAGE)return line.sort((a,c)=>xGap(u,c)-xGap(u,a)||a.id-c.id)[0];
 return nearest(u,line);
}

function shoot(b,u,kind,attack){
 const pending=readyToRelease(b,u);
 if(!pending)return;
 const target=b.targets(attack).find(z=>z.id===pending.id);
 if(!target||(MELON_PLANTS.includes(kind)&&!b.canBasicAttack(u))){
  if(MELON_PLANTS.includes(kind))delete u.reserveActionAt;
  return;
 }
 const butter=kind===KERNEL_SKILL?kernelAmmo(b,u).butter:kind!==CABBAGE&&((u.almanacShots=(u.almanacShots??0)+1)%3===0);
 const jade=kind===CABBAGE&&u.cabbageBoostUntil>b.time+EPS;
 b.launch(u,target,'almanacArc',attack,{kind,lane:target.lane,announce:false,butter,
  cabbageJade:jade,damage:b.damage(u)*(butter?.7:jade?CABBAGE_STARS[4].basic:1)});
}

export const hasMagnetEquipment=z=>hasDiggerPick(z)||hasPogoSpring(z)||
 metalGuards.has(z.type)&&faces.some(face=>shieldValue(z,face)>0);

export function stripMagnetEquipment(b,u,target){
 if(stripDiggerPick(b,target,u.id)||stripPogoSpring(b,target,u))return true;
 if(!metalGuards.has(target.type))return false;
 const face=faces.slice().sort((a,c)=>shieldValue(target,c)-shieldValue(target,a))[0];
 const amount=absorbShield(target,face,shieldValue(target,face));
 if(!amount)return false;
 b.emit('shieldBreak',{id:target.id,x:target.x,lane:target.lane,face,source:u.id,amount});
 return true;
}

function stripArmor(b,u,attack){
 const enemies=b.targets(attack).filter(z=>distance(u,z)<=u.range&&hasMagnetEquipment(z));
 const target=nearest(u,enemies);
 if(!target||!stripMagnetEquipment(b,u,target))return;
 begin(b,u,MAGNET);
 impact(b,u,MAGNET,target.x,target.lane);
}

function transform(b,u){
 const pending=readyToRelease(b,u);
 if(!pending)return;
 const neighbor=b.units.find(z=>z.id===pending.id&&z.hp>0&&z.team===u.team&&inArea(z,u));
 const kind=neighbor?.kind;
 if(!kind||kind===IMITATER)return;
 const {range}=PLANTS[kind];
 if(u.kind===IMITATER){
  const health=u.hp/u.maxHp;
 const stats=statsFor(kind,u.star,b.balance);
  Object.assign(u,stats,{kind,nativeAbility:kind,hp:stats.maxHp*health});
 }
 Object.assign(u,{abilityId:kind,range,cooldown:.2});
 delete u.reserveActionAt;
 impact(b,u,IMITATER);
}

export function tickAlmanacPlant(b,u){
 const kind=u.abilityId;
 if(kind===COB||plantHelp.has(kind))return;
 const attack=b.attackContext(u);
 if(u.almanacCast){
  if(kind===IMITATER)transform(b,u);
  else shoot(b,u,kind,attack);
  return;
 }
 if(u.cooldown>EPS)return;
 if(kind===MAGNET){stripArmor(b,u,attack);return;}
 if(kind===MARIGOLD){
  if(!b.rush){
   begin(b,u,kind);
   b.economy[u.team]++;
   b.emit('almanacGold',{id:u.id,x:u.x,lane:u.lane,amount:1});
  }
  return;
 }
 if(kind===IMITATER){
  const ally=nearest(u,b.units.filter(z=>z!==u&&z.hp>0&&z.team===u.team&&z.kind&&z.kind!==IMITATER&&inArea(z,u)));
  if(ally)cast(b,u,kind,ally,.88);
  return;
 }
 const target=aimPlant(b,u,kind,attack);
 if(target)cast(b,u,kind,target,MELON_PLANTS.includes(kind)?MELON_THROW_TIME:kind===CABBAGE?CABBAGE_THROW:.55);
}

export function interceptPlantLob(b,shot,target){
 return b.reflectPlantProjectile(shot,target);
}

export function collectAlmanacGold(b,defeated,sourceTeam,source){
 if(b.phase!=='combat'||b.rush||!sourceTeam||defeated.team===sourceTeam||defeated.goldCollected)return;
 const magnet=nearest(defeated,b.units.filter(u=>u.abilityId===GOLD&&u.team===sourceTeam&&u.hp>0&&
  u.cooldown<=EPS&&u.rebirthLeft<=0&&b.canAttack(u)&&distance(u,defeated)<=u.range));
 if(!magnet){collectMarkedGold(b,defeated,sourceTeam,source);return;}
 defeated.goldCollected=true;
 begin(b,magnet,GOLD);
 b.economy[sourceTeam]++;
 b.emit('almanacGold',{id:magnet.id,kind:GOLD,x:magnet.x,lane:magnet.lane,amount:1,
  defeatId:defeated.id,fromX:defeated.x,fromLane:defeated.lane});
}

export function impactAlmanacShot(b,shot,u,target,canHit=()=>true){
 const center={x:shot.targetX,lane:shot.lane};
 const ratio=splash.get(shot.kind);
 const hit=ratio?b.targets(shot.attack).filter(z=>canHit(z)&&inArea(z,center)):target?[target]:[];
 for(const z of hit){
  const damage=shot.damage*(z===target?1:ratio);
  const status=shot.butter?EFFECTS.stun(1.4):shot.kind===BOSS?EFFECTS.burn(2,{damagePerSecond:damage*.14}):undefined;
  b.strike(u,z,damage,{regularCritical:shot.normalAttack,volley:shot.volley,shieldFace:'top',projectile:true,status,slow:shot.kind===WINTER?2.5:0,sourceTeam:shot.team});
 }
 if(ratio)b.emit('reserveImpact',{id:shot.source,kind:shot.kind,...center});
 if(shot.kind===CABBAGE&&target)b.emit('cabbageImpact',{id:shot.source,castId:shot.id,kind:CABBAGE,...center,
  style:shot.cabbageJade?'jade':'basic',index:0,size:shot.cabbageJade?.94:.57});
}

function landingPast(b,u,target){
 const targetCol=columnAt(target.x);
 const candidates=Array.from({length:RULES.cols},(_,col)=>({lane:Math.round(u.lane),col}))
  .filter(c=>c.col===targetCol+u.direction);
 return candidates.find(c=>freeBoardCell(b,u,c));
}

function cross(b,u,target,kind){
 if(!b.canMove(u)||b.blocksMobility(u)||u.almanacRouteAt>b.time||target.kind===TALL_NUT||
    (kind===LADDER&&!u.shield)||(kind===POGO&&!hasPogoSpring(u)))return false;
 const landing=landingPast(b,u,target);
 if(!landing)return false;
 begin(b,u,kind);
 if(kind===POGO)u.almanacRouteAt=b.time+4;
 else u.almanacUsedRoute=true;
 const motion=kind===LADDER?'almanacLadder':'almanacPogo';
 startKnock(b,u,u,landing,{kind:motion,duration:.55});
 if(kind===LADDER){u.shield=0;impact(b,u,kind,target.x,target.lane);}
 return true;
}

function retreat(b,u){
 const cell={lane:Math.round(u.lane),col:columnAt(u.x)-u.direction};
 if(u.almanacUsedRoute||u.hp>u.maxHp*.5||!b.canMove(u)||b.blocksMobility(u)||!freeBoardCell(b,u,cell))return false;
 u.almanacUsedRoute=true;
 begin(b,u,YETI);
 startKnock(b,u,u,cell,{kind:'almanacRetreat',duration:.35,airborne:false});
 return true;
}

function grab(b,u,attack){
 const pending=readyToRelease(b,u);
 if(!pending)return;
 const target=b.targets(attack).find(z=>z.id===pending.id);
 if(!target)return;
 const lane=Math.round(target.lane),col=columnAt(target.x);
 const toward=col-u.direction;
 const cell=[{lane,col:toward},{lane:lane-1,col:toward},{lane:lane+1,col:toward}]
  .find(c=>freeBoardCell(b,target,c));
 b.strike(u,target,b.damage(u),{shieldFace:'top'});
 if(target.hp>0&&cell&&b.canMove(target)&&!b.arrangeLocked(target))
  startKnock(b,u,target,cell,{kind:'almanacPull',duration:.42,stun:.3});
 Object.assign(u,{x:pending.x,lane:pending.lane,col});
 impact(b,u,BUNGEE);
 if(!u.invulnerable)b.hit(u,u.hp,{source:u.id,execute:true});
}

export function tickAlmanacZombie(b,u,dt){
 const kind=u.type;
 u.mode='idle';
 const attack=b.attackContext(u);
 const enemies=b.targets(attack).filter(z=>!z.grabbedBy);
 const path=enemies.filter(z=>laneGap(u,z)===0);
 if(u.almanacCast){
  if(kind===BUNGEE)grab(b,u,attack);
  else shoot(b,u,kind,attack);
  return;
 }
 if(kind===YETI&&path.length&&retreat(b,u))return;
 const approaching=nearest(u,path);
 if(u.pogoCast)return;
 if(kind===POGO){
  // The vault is a walking trait; a released mana skill goes straight to the pogo strike.
  if(!u.autoSkillTarget&&u.cooldown<=EPS&&approaching&&xGap(u,approaching)<=u.range&&!attack.blindOrigin&&
     ahead(u,approaching,attack)&&isAirborne(u,b.time)===isAirborne(approaching,b.time)&&cross(b,u,approaching,kind))return;
  if(tickPogo(b,u))return;
 }
 if(u.cooldown<=EPS){
  if(projectiles.has(kind)||kind===BUNGEE){
   const targets=path.filter(z=>ahead(u,z,attack));
   const target=kind===CATAPULT?targets.slice().sort((a,c)=>xGap(u,c)-xGap(u,a)||a.id-c.id)[0]:nearest(u,targets);
   if(target){cast(b,u,kind,target,kind===BUNGEE?.78:kind===BOSS?1.05:.66);return;}
  }
  const melee=b.attackContext(u,true);
  const target=nearest(u,b.targets(melee).filter(z=>laneGap(u,z)===0&&xGap(u,z)<=u.range&&!z.grabbedBy));
  if(target&&kind===LADDER&&!u.almanacUsedRoute&&!melee.blindOrigin&&
     ahead(u,target,melee)&&cross(b,u,target,kind))return;
  if(target&&kind!==BUNGEE&&!projectiles.has(kind)){
   begin(b,u,kind);
   u.mode='bite';
   if(kind===GIANT){
    b.area(u,z=>inArea(z,target),b.damage(u),{status:EFFECTS.stun(.72)},melee);
    impact(b,u,kind,target.x,target.lane);
   }else b.strike(u,target,b.damage(u),{regularCritical:true});
   return;
  }
 }
 if(approaching&&b.canMove(u))b.walkToward(u,approaching,dt);
}

export function configureAlmanacTrial(b,u){
 b.units=[u];
 u.invulnerable=false;
 const kind=ALMANAC_PLANTS[u.abilityId]?u.abilityId:u.type;
 const team=u.team==='plants'?'zombies':'plants';
 const enemyKind=team==='plants'?(kind===UMBRELLA?CABBAGE:'nut'):
  kind===MAGNET?'classic-buckethead':kind===UMBRELLA?CATAPULT:'normal';
 const target=b.addUnit(team,enemyKind,1,u.lane,u.col+u.direction);
 const near=Boolean(ALMANAC_ZOMBIES[kind]&&!projectiles.has(kind));
 if(near)target.x=u.x+u.direction*.75;
 Object.assign(target,{speed:0,hp:800,maxHp:800,cooldown:kind===UMBRELLA?0:30});
 if(kind===GOLD||kind===IMITATER){
  const ally=b.addUnit(u.team,'pea',1,u.lane,u.col-u.direction);
  if(kind===GOLD){ally.damage=1000;target.hp=40;}
 }
 if(kind===YETI)u.hp=u.maxHp*.45;
 if(ALMANAC_ZOMBIES[kind]){
  delete u.almanacUsedRoute;
  delete u.almanacRouteAt;
  b.lab.resetAt=b.time+14;
 }
}
