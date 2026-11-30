import {PLANTS,RULES,statsFor} from './config.js';
import {ALMANAC_PLANTS,ALMANAC_ZOMBIES} from './almanac-cards.js';
import {columnAt,freeBoardCell,laneGap,xDistance,xGap} from './board-occupancy.js';
import {EFFECTS,isAirborne} from './statuses.js';
import {absorbShield,shieldValue} from './shield-zombie-skill.js';
import {startKnock} from './knock-motion.js';

const EPS=1e-8;
const card=slug=>'classic-'+slug;
const CABBAGE=card('cabbage-pult'),KERNEL=card('kernel-pult'),MELON=card('melon-pult');
const WINTER=card('winter-melon'),COB=card('cob-cannon'),CATTAIL=card('cattail');
const MAGNET=card('magnet-shroom'),UMBRELLA=card('umbrella-leaf'),MARIGOLD=card('marigold');
const GOLD=card('gold-magnet'),IMITATER=card('imitater');
const SLED=card('bobsled-team'),BALLOON=card('balloon-zombie'),DIGGER=card('digger-zombie');
const POGO=card('pogo-zombie'),YETI=card('zombie-yeti'),BUNGEE=card('bungee-zombie');
const LADDER=card('ladder-zombie'),CATAPULT=card('catapult-zombie'),GIANT=card('gargantuar'),BOSS=card('dr-zomboss');
const faces=['front','rear','top'];
const metalGuards=new Set(['shield',card('buckethead'),card('bucket-ducky'),LADDER]);
const projectiles=new Set([CABBAGE,KERNEL,MELON,WINTER,COB,CATTAIL,CATAPULT,BOSS]);
const splash=new Map([[MELON,.70],[WINTER,.70],[COB,1],[BOSS,.70]]);
const plantHelp=new Set([UMBRELLA,GOLD]);
const groundTraps=new Set([card('potato-mine'),card('spikeweed'),card('spikerock')]);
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
 if(kind===COB){
  const counts=new Map(line.map(z=>[z,targets.filter(other=>inArea(other,z)).length]));
  return line.sort((a,c)=>counts.get(c)-counts.get(a)||xGap(u,a)-xGap(u,c)||a.id-c.id)[0];
 }
 return nearest(u,line);
}

function shoot(b,u,kind,attack){
 const pending=readyToRelease(b,u);
 if(!pending)return;
 const target=b.targets(attack).find(z=>z.id===pending.id);
 if(!target)return;
 const butter=kind===KERNEL&&((u.almanacShots=(u.almanacShots??0)+1)%3===0);
 b.launch(u,target,'almanacArc',attack,{kind,lane:target.lane,announce:false,butter,normal:kind!==COB,
  damage:b.damage(u)*(butter?.7:1)});
}

function stripArmor(b,u,attack){
 const enemies=b.targets(attack).filter(z=>metalGuards.has(z.type)&&distance(u,z)<=u.range&&
  faces.some(face=>shieldValue(z,face)>0));
 const target=nearest(u,enemies);
 if(!target)return;
 const face=faces.slice().sort((a,c)=>shieldValue(target,c)-shieldValue(target,a))[0];
 const amount=absorbShield(target,face,shieldValue(target,face));
 begin(b,u,MAGNET);
 b.emit('shieldBreak',{id:target.id,x:target.x,lane:target.lane,face,source:u.id,amount});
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
 if(plantHelp.has(kind))return;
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
 if(target)cast(b,u,kind,target,kind===COB?1.1:.55);
}

export function interceptPlantLob(b,shot,target){
 if(shot.mode!=='lob'&&shot.mode!=='almanacArc')return false;
 const center={x:target?.x??shot.targetX,lane:target?.lane??shot.lane};
 const umbrella=nearest(center,b.units.filter(u=>u.abilityId===UMBRELLA&&u.team===shot.attack.targetTeam&&
  u.team!==shot.team&&b.canAttack(u)&&u.hp>0&&u.rebirthLeft<=0&&u.cooldown<=EPS&&inArea(center,u)));
 if(!umbrella)return false;
 begin(b,umbrella,UMBRELLA);
 impact(b,umbrella,UMBRELLA,center.x,center.lane);
 return true;
}

export function collectAlmanacGold(b,defeated,sourceTeam){
 if(b.phase!=='combat'||b.rush||!sourceTeam||defeated.team===sourceTeam)return;
 const magnet=nearest(defeated,b.units.filter(u=>u.abilityId===GOLD&&u.team===sourceTeam&&u.hp>0&&
  u.cooldown<=EPS&&u.rebirthLeft<=0&&b.canAttack(u)&&distance(u,defeated)<=u.range));
 if(!magnet)return;
 begin(b,magnet,GOLD);
 b.economy[sourceTeam]++;
 b.emit('almanacGold',{id:magnet.id,x:magnet.x,lane:magnet.lane,amount:1});
}

export function impactAlmanacShot(b,shot,u,target,canHit=()=>true){
 const center={x:shot.targetX,lane:shot.lane};
 const ratio=splash.get(shot.kind);
 const hit=ratio?b.targets(shot.attack).filter(z=>canHit(z)&&inArea(z,center)):target?[target]:[];
 for(const z of hit){
  const damage=shot.damage*(z===target?1:ratio);
  const status=shot.butter?EFFECTS.stun(1.4):shot.kind===BOSS?EFFECTS.burn(2,{damagePerSecond:damage*.14}):undefined;
  b.strike(u,z,damage,{shieldFace:'top',status,slow:shot.kind===WINTER?2.5:0,sourceTeam:shot.team});
 }
 if(ratio)b.emit('reserveImpact',{id:shot.source,kind:shot.kind,...center});
}

function landingPast(b,u,target,far=false){
 const targetCol=columnAt(target.x);
 const candidates=Array.from({length:RULES.cols},(_,col)=>({lane:Math.round(u.lane),col}))
  .filter(c=>far?(c.col-targetCol)*u.direction>0:c.col===targetCol+u.direction)
  .sort((a,c)=>(a.col-c.col)*u.direction*(far?-1:1));
 return candidates.find(c=>freeBoardCell(b,u,c));
}

function cross(b,u,target,kind){
 if(!b.canMove(u)||b.blocksMobility(u)||u.almanacRouteAt>b.time||(kind===LADDER&&!u.shield))return false;
 const landing=landingPast(b,u,target,kind===DIGGER);
 if(!landing)return false;
 begin(b,u,kind);
 if(kind===POGO)u.almanacRouteAt=b.time+4;
 else u.almanacUsedRoute=true;
 const motion=kind===DIGGER?'almanacTunnel':kind===LADDER?'almanacLadder':'almanacPogo';
 startKnock(b,u,u,landing,{kind:motion,duration:kind===DIGGER?.64:.55,airborne:kind!==DIGGER});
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
 const path=enemies.filter(z=>laneGap(u,z)===0&&(!u.almanacFlying||!groundTraps.has(z.kind)));
 if(u.almanacCast){
  if(kind===BUNGEE)grab(b,u,attack);
  else shoot(b,u,kind,attack);
  return;
 }
 if(kind===YETI&&path.length&&retreat(b,u))return;
 const approaching=nearest(u,path);
 if(kind===BALLOON&&u.almanacFlying&&approaching&&xGap(u,approaching)<=.9)u.almanacFlying=false;
 if(u.cooldown<=EPS){
  if(projectiles.has(kind)||kind===BUNGEE){
   const targets=path.filter(z=>ahead(u,z,attack));
   const target=kind===CATAPULT?targets.slice().sort((a,c)=>xGap(u,c)-xGap(u,a)||a.id-c.id)[0]:nearest(u,targets);
   if(target){cast(b,u,kind,target,kind===BUNGEE?.78:kind===BOSS?1.05:.66);return;}
  }
  const melee=b.attackContext(u,true);
  const target=nearest(u,b.targets(melee).filter(z=>laneGap(u,z)===0&&xGap(u,z)<=u.range&&!z.grabbedBy));
  if(target&&[DIGGER,POGO,LADDER].includes(kind)&&!u.almanacUsedRoute&&!melee.blindOrigin&&
     ahead(u,target,melee)&&cross(b,u,target,kind))return;
  if(target&&kind!==BUNGEE&&!projectiles.has(kind)){
   begin(b,u,kind);
   u.mode='bite';
   if(kind===GIANT){
    b.area(u,z=>inArea(z,target),b.damage(u),{status:EFFECTS.stun(.72)},melee);
    impact(b,u,kind,target.x,target.lane);
   }else if(kind===SLED){
    for(let i=0;i<2&&target.hp>0;i++)b.strike(u,target,b.damage(u)*.55);
   }else b.strike(u,target,b.damage(u));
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
  if(kind===BALLOON){u.almanacFlying=true;target.x=u.x+u.direction*1.7;}
  b.lab.resetAt=b.time+14;
 }
}
