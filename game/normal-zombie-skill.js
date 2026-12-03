import {RULES,cellX} from './config.js';
import {laneGap,setCell,xGap} from './board-occupancy.js';
import {anchorFinale} from './finale-lock.js';
import {EFFECTS} from './statuses.js';
import {ahead,beginMeleeCast,biteContact,emitMelee,endMeleeCast,executeCast,executionPlants,forward,groundDash,
  meleePlants,ready,startExecution,strikeMelee} from './zombie-melee-cast.js';

export const NORMAL_STARS=[
  {name:'野蛮撕咬',duration:.8,cooldown:5,reach:.65,hits:[.33],ratios:[1.5],steps:['张臂扑咬本行近敌','撕咬造成 150% 面板攻击伤害']},
  {name:'亡灵重拳',duration:1.2,cooldown:8,reach:1,bodyTurn:90,hits:[.67],ratios:[3],stun:1,
    steps:['转身蓄力后挥出重拳','重拳造成 300% 伤害并眩晕 1 秒']},
  {name:'饥饿暴走',duration:2,cooldown:12,reach:2,dashStart:.40,dashEnd:.77,hits:[.80,1.04,1.28,1.52,1.76],ratios:[1,1,1,1,1],
    frenzy:.4,frenzyDuration:4,steps:['向前突进最多 2 格，遇植物停下','连续五次撕咬，各造成 100% 伤害','攻速提升 40%，持续 4 秒']},
  {name:'不死狂袭',duration:2.8,cooldown:18,reach:1.5,hits:[.58,.92,1.26,1.60,2.32],ratios:[1.5,1.5,1.5,1.5,2],
    steps:['攻击自身 1.5 格内的敌人','四道 150% 的爪击，接 200% 砸地','施展期间获得不屈，生命最低保留 1 点']},
  {name:'亡者觉醒·致命一击',duration:3.5,cooldown:45,reach:3,dashStart:.8,dashEnd:1.25,awakenScale:1.25,bodyTurn:360,
    hits:[1.28,1.54,1.80,2.06],judge:2.9,steps:['锁定本行前方 3 格内植物，冲到前排目标身前','四式连击只演出受击','第 2.9 秒统一无视防护处决，停在突进后的合法位置']}
];

export function normalSkillInfo(star){
  const {name,steps,duration,cooldown}=NORMAL_STARS[star-1];
  return {name,steps,timing:`演出 ${duration} 秒 · 结束后冷却 ${cooldown} 秒`};
}

const nearby=(u,t,s)=>Math.hypot(xGap(u,t)/RULES.cell,laneGap(u,t))<=s.reach+1e-8;

export function tickNormalZombie(b,u,dt){
  const s=NORMAL_STARS[u.star-1];
  let cast=u.meleeCast;
  if(cast&&s.dashStart!==undefined&&b.blocksMobility(u)){endMeleeCast(b,u,true);cast=null;}
  if(!cast&&b.canAttack(u)&&ready(b.time,u.meleeReadyAt??0)&&!b.attackContext(u).blindOrigin&&
    (s.dashStart===undefined||!b.blocksMobility(u))){
    const plants=u.star===5?executionPlants(b,u):meleePlants(b,u);
    const targets=plants.filter(t=>u.star===4?nearby(u,t,s):forward(u,t,s.reach))
      .sort((a,c)=>ahead(u,a)-ahead(u,c)||a.id-c.id);
    if(targets.length){
      cast=beginMeleeCast(b,u,s);
      cast.targetId=targets[0].id;
      if(u.star===5)startExecution(b,cast,targets);
      if(u.star===4)u.hp=Math.max(u.hp,1);
    }
  }
  if(!cast){biteContact(b,u,dt);return false;}
  const age=b.time-cast.started;
  if(cast.rite&&!cast.verdict)anchorFinale(b,cast.rite);
  if(s.dashStart!==undefined&&ready(age,s.dashStart)&&!cast.dashEnded){
    const progress=Math.min(1,(age-s.dashStart)/(s.dashEnd-s.dashStart));
    groundDash(b,u,cast,s.reach*RULES.cell*progress);
    cast.dashEnded=progress>=1;
  }
  while(cast.resolved<s.hits.length&&ready(age,s.hits[cast.resolved])){
    const index=cast.resolved++;
    const impact=u.star===1?'bite':u.star===2?'punch':u.star===4&&index===4?'slam':'claw';
    emitMelee(b,cast,impact,{x:u.x,lane:u.lane,index});
    if(u.star===5){
      for(const mark of cast.rite.targets){
        const target=b.units.find(t=>t.id===mark.id&&t.finaleLock?.rite===cast.id);
        if(target)emitMelee(b,cast,'contact',{x:target.x,lane:target.lane,targetId:target.id,impact,index});
      }
    }else{
      const targets=meleePlants(b,u).filter(t=>u.star===4?nearby(u,t,s):
        t.id===cast.targetId&&forward({...u,aim:cast.aim,direction:cast.direction},t,u.star===3?u.range/RULES.cell:s.reach));
      for(const target of targets)strikeMelee(b,u,target,cast,s.ratios[index],impact,s.stun?[EFFECTS.stun(s.stun)]:undefined);
    }
  }
  if(u.star===5&&!cast.verdict&&ready(age,s.judge))executeCast(b,cast,u);
  if(ready(age,s.duration)){
    if(s.frenzy)b.applyStatus(u,EFFECTS.frenzy(s.frenzyDuration,{attackRate:s.frenzy,source:u.id}));
    endMeleeCast(b,u);
  }
  return true;
}

export function configureNormalTargets(b,host){
  host.meleeReadyAt=0;host.direction=-1;host.speed=0;
  const distances=host.star===5?[1.6,2.4,2.95]:[host.star===3?1.8:.58];
  const leftmostStart=Math.ceil(distances.at(-1));
  if(host.x<cellX(leftmostStart))setCell(host,host.lane,leftmostStart);
  for(const distance of distances){
    const t=b.addUnit('plants','pea',1,host.lane,host.col-Math.ceil(distance));
    Object.assign(t,{x:host.x-distance*RULES.cell,damage:0,range:0,abilityId:'bite',hp:1800,maxHp:1800});
  }
  if(host.star===4||host.star===5){
    for(const lane of [host.lane-1,host.lane+1]){
      const t=b.addUnit('plants','nut',1,lane,host.col-1);
      Object.assign(t,{hp:1800,maxHp:1800,damage:0,range:0,abilityId:'bite'});
    }
  }
  b.lab.respawnAt=b.lab.resetAt=b.time+NORMAL_STARS[host.star-1].duration+2.1;
}
