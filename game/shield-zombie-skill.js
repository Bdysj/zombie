import {RULES} from './config.js';
import {setCell,laneGap} from './board-occupancy.js';
import {anchorFinale} from './finale-lock.js';
import {isOrdinaryProjectile} from './projectile-flight.js';
import {EFFECTS,statusOf} from './statuses.js';
import {ahead,beginMeleeCast,biteContact,emitMelee,endMeleeCast,executeCast,executionPlants,forward,meleePlants,
  onLane,ready,startExecution,strikeMelee} from './zombie-melee-cast.js';

export const SHIELD_STARS=[
  {name:'重装盾击',duration:1,cooldown:5,reach:1,hits:[.44],ratios:[2],stun:1,
    steps:['下蹲踏步，用盾牌重击本行近敌','200% 伤害，眩晕 1 秒']},
  {name:'死亡回旋盾',duration:2,cooldown:9,bodyTurn:360,spinPerSecond:1440,launch:.34,turn:1.04,catchAt:1.81,
    ratios:[1.5,2.5],corrosion:.15,corrosionTime:3,steps:['转身掷出盾牌，飞到战场边缘后沿弧线折返','去程 150%，回程 250%，每程对同一目标只命中一次','腐蚀持续 3 秒']},
  {name:'逆转反射',duration:3,cooldown:15,reach:3.5,fanSlope:.55,hits:[2.36],ratios:[7],wavePower:5,reflectRatio:1,
    reduction:.8,armorBreak:.3,armorTime:4,steps:['举盾吸收普通投射物，蓄力期间减伤 80%','扇形冲击波基础 500%，含反射最高 700%','破甲 30%，持续 4 秒']},
  {name:'钢铁堡垒·不破军阵',duration:4,cooldown:25,reach:4.3,laneRadius:1,allyReach:3,orbitTurn:720,plates:8,
    deploy:.39,orbitEnd:1.24,hits:[1.68,2.22,2.76,3.55],ratios:[2.5,2.5,2.5,4.5],reduction:.6,reductionTime:6,stun:2,
    armorBreak:.5,armorTime:4,steps:['八面幻影盾展开至三条行道，护卫附近友军','三次 250% 冲撞与一次 450% 终结盾击','友方减伤 60% 持续 6 秒，终结眩晕 2 秒、破甲 50%']},
  {name:'绝对壁垒·天穹崩灭',duration:6.5,cooldown:60,deploy:1,orbitStart:2.3,compress:3.8,hold:4.7,drop:5,
    impact:5.21,judge:5.6,recall:5.8,orbitTurn:720,spinPerSecond:540,growth:5,divineHeight:20,shieldRatio:1,shieldTime:8,
    steps:['盾墙锁定全场植物，反射与压缩阶段保留目标生命','第 5.6 秒无视一切防护，统一处决，包括 Boss','原地归位，获得等于最大生命值的额外护盾，持续 8 秒']}
];

export const shieldValue=(u,face)=>face==='front'?u.shield??0:0;

export function absorbShield(u,face,amount){
  const blocked=Math.min(shieldValue(u,face),amount);
  if(blocked>0)u.shield-=blocked;
  return blocked;
}

export function shieldSkillInfo(star){
  const {name,steps,duration,cooldown}=SHIELD_STARS[star-1];
  return {name,steps,timing:`演出 ${duration} 秒 · 结束后冷却 ${cooldown} 秒`};
}

export function shieldFlight(cast,age,s=SHIELD_STARS[1]){
  const edge=cast.direction===-1?RULES.defenseX:RULES.spawnX;
  const returning=age>=s.turn;
  const p=Math.max(0,Math.min(1,returning?(age-s.turn)/(s.catchAt-s.turn):(age-s.launch)/(s.turn-s.launch)));
  return {x:cast.x+(edge-cast.x)*(returning?1-p:p),lift:Math.sin(Math.PI*p)*(returning?1.32:.34),
    depth:Math.sin(Math.PI*p)*(returning?1.12:0),returning};
}

export function shieldIsThrown(u,time){
  const cast=u.meleeCast,s=SHIELD_STARS[1];
  return cast?.kind==='shield'&&cast.star===2&&time>=cast.started+s.launch&&time<cast.started+s.catchAt;
}

export function shieldDamageFactor(u,time){
  const cast=u.meleeCast,s=SHIELD_STARS[2];
  return cast?.kind==='shield'&&cast.star===3&&!ready(time-cast.started,s.hits[0])?1-s.reduction:1;
}

export function captureShieldProjectile(b,u,shot){
  const cast=u?.meleeCast,s=SHIELD_STARS[2];
  if(!cast||cast.kind!=='shield'||cast.star!==3||u.hp<=0||shot.team===u.team||!isOrdinaryProjectile(shot)||
    ready(b.time-cast.started,s.hits[0]))return false;
  const limit=cast.power*Math.max(0,s.ratios[0]-s.wavePower);
  cast.stored=Math.min(limit,(cast.stored??0)+shot.damage*s.reflectRatio);
  emitMelee(b,cast,'absorb',{power:limit?cast.stored/limit:0});
  return true;
}

export function reflectSteelDomain(b,shot){
  if(shot.missed||!isOrdinaryProjectile(shot))return false;
  const s=SHIELD_STARS[4];
  const u=b.units.find(t=>t.hp>0&&t.team!==shot.team&&t.meleeCast?.kind==='shield'&&t.meleeCast.star===5&&!statusOf(t,'timeStop',b.time)&&
    ready(b.time-t.meleeCast.started,s.orbitStart)&&!ready(b.time-t.meleeCast.started,s.compress));
  if(!u)return false;
  emitMelee(b,u.meleeCast,'reflect',{x:shot.x,lane:shot.lane,projectileId:shot.id,projectileZ:shot.z});
  return true;
}

const formation=(u,t,s)=>laneGap(u,t)<=s.laneRadius&&ahead(u,t)>=-1e-8&&ahead(u,t)<=s.reach*RULES.cell+1e-8;
function fan(u,t,s){
  const cells=ahead(u,t)/RULES.cell;
  return cells>=-1e-8&&cells<=s.reach+1e-8&&laneGap(u,t)<=.35+cells*s.fanSlope;
}

function sweepShield(b,u,cast,s,age){
  const previous=cast.flightAge??0;
  cast.flightAge=age;
  for(const [index,from,to] of [[0,s.launch,s.turn],[1,s.turn,s.catchAt]]){
    if(!ready(age,from)||previous>to)continue;
    const a=shieldFlight(cast,Math.max(previous,from),s).x;
    const z=shieldFlight(cast,Math.min(age,to),s).x;
    const hitIds=(cast.passHits??=[[],[]])[index];
    for(const target of meleePlants(b,u)){
      if(!onLane(cast,target)||ahead(cast,target)<-1e-8||hitIds.includes(target.id)||
        target.x<Math.min(a,z)-.1||target.x>Math.max(a,z)+.1)continue;
      hitIds.push(target.id);
      strikeMelee(b,u,target,cast,s.ratios[index],'spin',
        [EFFECTS.corrosion(s.corrosionTime,{defenseReduction:s.corrosion})]);
    }
  }
  if(!cast.caught&&ready(age,s.catchAt)){cast.caught=true;emitMelee(b,cast,'catch');}
}

function advanceSteelFinale(b,cast,s,age){
  if(!cast.verdict)anchorFinale(b,cast.rite);
  const cues=[[.40,'plantShield'],[s.deploy,'rift'],[1.54,'lockPlates'],[1.93,'lockPlates'],[2.19,'lockPlates'],
    [s.orbitStart,'vortex'],[2.58,'refract'],[2.98,'refract'],[3.37,'refract'],[s.compress,'compress'],
    [s.hold,'heartbeat'],[s.drop,'drop'],[s.impact,'cataclysm']];
  while(cast.resolved<cues.length&&ready(age,cues[cast.resolved][0])){
    const [,cue]=cues[cast.resolved++];
    emitMelee(b,cast,cue);
    if(cue==='refract')for(const {id,x,lane} of cast.rite.targets){
      emitMelee(b,cast,'contact',{x,lane,targetId:id,impact:'refract'});
    }
  }
  if(!cast.verdict&&ready(age,s.judge))executeCast(b,cast);
}

export function tickShieldSkill(b,u,dt){
  const s=SHIELD_STARS[u.star-1];
  let cast=u.meleeCast;
  if(!cast&&b.canAttack(u)&&ready(b.time,u.meleeReadyAt??0)&&!b.attackContext(u).blindOrigin){
    const plants=u.star===5?executionPlants(b,u,{complete:true}):meleePlants(b,u);
    const targets=plants.filter(t=>u.star===5||(
      u.star===4?formation(u,t,s):u.star===3?fan(u,t,s):forward(u,t,s.reach??Infinity)));
    if(targets.length){
      cast=beginMeleeCast(b,u,s);
      cast.targetId=targets.sort((a,c)=>ahead(u,a)-ahead(u,c)||a.id-c.id)[0].id;
      if(u.star===5)startExecution(b,cast,targets);
      if(u.star===4)for(const ally of b.units.filter(t=>t.team===u.team&&t.hp>0&&
        laneGap(cast,t)<=s.laneRadius&&Math.abs(t.x-cast.x)<=s.allyReach*RULES.cell)){
        b.applyStatus(ally,EFFECTS.damageReduction(s.reductionTime,{reduction:s.reduction,source:u.id}));
      }
    }
  }
  if(!cast){biteContact(b,u,dt);return false;}
  const age=b.time-cast.started;
  if(cast.star===2)sweepShield(b,u,cast,s,age);
  else if(cast.star===5)advanceSteelFinale(b,cast,s,age);
  else while(cast.resolved<s.hits.length&&ready(age,s.hits[cast.resolved])){
    const index=cast.resolved++,finish=index===s.hits.length-1;
    const impact=cast.star===3?'fan':cast.star===4&&!finish?'ram':'bash';
    emitMelee(b,cast,impact,{index});
    const statuses=[
      ...(s.stun&&finish?[EFFECTS.stun(s.stun)]:[]),
      ...(s.armorBreak&&finish?[EFFECTS.corrosion(s.armorTime,{defenseReduction:s.armorBreak})]:[])
    ];
    for(const target of meleePlants(b,u)){
      const selected=cast.star===1?target.id===cast.targetId&&forward(cast,target,s.reach):
        cast.star===3?fan(cast,target,s):formation(cast,target,s);
      if(selected){
        const amount=cast.star===3?b.damage(u)*s.wavePower+(cast.stored??0):undefined;
        strikeMelee(b,u,target,cast,s.ratios[index],impact,statuses,amount);
      }
    }
  }
  if(ready(age,s.duration)){
    if(s.shieldRatio)b.applyStatus(u,EFFECTS.barrier(s.shieldTime,{source:u.id,capacity:u.maxHp*s.shieldRatio}));
    endMeleeCast(b,u);
  }
  return true;
}

export function configureShieldTargets(b,host){
  setCell(host,4,host.star===5?4:3);
  Object.assign(host,{direction:-1,speed:0,invulnerable:false,hp:host.maxHp,shield:host.initialShield,meleeReadyAt:0});
  const spots=host.star===5?[[0,0],[1,2],[2,0],[3,1],[4,0],[4,2],[5,2],[6,1],[7,0],[8,2]]:
    host.star===4?[[3,1],[4,1],[5,1]]:host.star===2?[[4,1],[4,2],[4,0]]:[[4,host.star===1?2:1]];
  for(const [lane,col] of spots){
    const target=b.addUnit('plants',host.star===5&&(lane+col)%3===0?'nut':'pea',1,lane,col);
    Object.assign(target,{hp:2600,maxHp:2600,damage:0,range:0,abilityId:'bite'});
    if(host.star===3||host.star===5&&lane%2===0)Object.assign(target,{abilityId:'pea',range:10,damage:host.star===3?28:3,interval:.46});
  }
  if(host.star===4){
    for(const lane of [3,5]){
      const ally=b.addUnit('zombies','shell',1,lane,4);
      ally.speed=ally.damage=0;
    }
  }
  b.lab.respawnAt=b.lab.resetAt=b.time+SHIELD_STARS[host.star-1].duration+2.1;
}
