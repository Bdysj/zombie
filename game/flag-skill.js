import {RULES,cellX} from './config.js';
import {columnAt,footprintRadius,laneDistance,setCell,xDistance,xGap} from './board-occupancy.js';
import {anchorFinale,finaleTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {EFFECTS,isAirborne,statusOf} from './statuses.js';

export const FLAG='classic-flag-zombie';
const EPS=1e-8;
export const FLAG_SKILLS=[null,
  {name:'先锋号令',duration:1,cooldown:6,power:2,cells:3,release:.40,waveUntil:.92,buffRadius:3,moveRate:.20,buffTime:3},
  {name:'战旗突袭',duration:1.8,cooldown:10,power:4,cells:2,dashAt:.27,impact:1.10,clearance:.68,radius:1.18,stun:1.5},
  {name:'鲜血战旗',duration:5.72,cooldown:16,power:7,plantAt:.72,fieldTime:5,pulses:5,interval:1,rows:1,radius:3,
    attackBonus:.35,attackRate:.30,buffTime:5,flagScale:3},
  {name:'亡灵铁骑·军团冲锋',duration:4,cooldown:25,power:12,rows:2,army:15,armyScale:2,march:1.36,edge:3.47,
    impacts:[1.94,2.67,3.47],armor:.50,fear:3,attackRate:.40,moveRate:.40,buffTime:6},
  {name:'末日战旗·百万亡灵降临',duration:6.5,cooldown:60,rows:2,horn:.77,colossus:1,rally:2.2,
    waves:[2.2,2.92,3.62],silence:4.2,hold:4.9,slam:5.2,verdict:5.7,cheer:5.80,colossusScale:15,
    formations:[87,23,45],attackBonus:.60,attackRate:.60,moveRate:.50,buffTime:8,
    stage:{vanguardEnd:2.92,titanEnd:3.65,steps:[3.01,3.23,3.46],standards:15,standardImpact:3.90,standardGap:.017,
      flagDrive:5.02,pillarDelay:.06,pillarGap:.093,pillarFade:.35,blastDistortion:.24,clothDrift:.22,
      afterglow:6.08,unplant:6.13,shoulder:6.43}}
];
export const flagProgress=(t,from,to)=>Math.max(0,Math.min(1,(t-from)/(to-from)));
export function flagFinaleMotion(age){
  const s=FLAG_SKILLS[5],drive=flagProgress(age,s.stage.flagDrive,s.slam)**1.9;
  const retrieval=flagProgress(age,s.stage.unplant,s.stage.shoulder);
  return {drive,retrieval,braced:drive*(1-retrieval),lift:Math.sin(retrieval*Math.PI)};
}
const edge=direction=>cellX(direction>0?RULES.cols-1:0);
const forward=(cast,target)=>(target.x-cast.x)*cast.direction;
const stageLane=(lane,rows)=>Math.max(rows,Math.min(RULES.lanes-1-rows,Math.round(lane)));
const distance=(unit,x,lane)=>Math.hypot(xDistance(unit,x),laneDistance(unit,lane)*RULES.laneGap);
const strike=(b,u,target,power,options={})=>b.strike(u,target,power,{critDecision:false,damageCap:power,echo:false,...options});
const emit=(b,u,type,extra={})=>b.emit(type,{id:u.id,x:u.x,lane:u.lane,direction:u.direction,star:u.star,...extra});
const pct=power=>Math.round(power*100)+'%';

export function flagInfo(star){
  const s=FLAG_SKILLS[star];
  const steps=[
    () => [`战吼向前推进 ${s.cells} 格，单次命中造成 ${pct(s.power)} 基础伤害`,`附近友军移动速度提高 ${pct(s.moveRate)}，持续 ${s.buffTime} 秒`],
    () => [`最多冲锋 ${s.cells} 格，在首个阻挡植物前停下并回旋挥旗`,`斩击造成 ${pct(s.power)} 伤害及 ${s.stun} 秒眩晕`],
    () => [`插旗后维持 ${s.fieldTime} 秒，三行半径 ${s.radius} 格每秒喷发，单目标最高 ${pct(s.power)}`,
      `范围内友军攻击力提高 ${pct(s.attackBonus)}、攻速提高 ${pct(s.attackRate)}，持续 ${s.buffTime} 秒`],
    () => [`${s.army} 个军团虚影冲锋，三段全场结算，单目标最高 ${pct(s.power)}`,
      `最后一段施加 ${pct(s.armor)} 破甲和 ${s.fear} 秒恐惧，友军移速及攻速提高 ${pct(s.attackRate)}，持续 ${s.buffTime} 秒`],
    () => [`开场锁定全场植物，三波军阵演出，目标在 ${s.verdict} 秒统一处决`,
      `凯旋使存活友军攻击力、攻速各提高 ${pct(s.attackRate)}，移速提高 ${pct(s.moveRate)}，持续 ${s.buffTime} 秒`]
  ][star-1]();
  return {name:s.name,steps,timing:`持续 ${star===3?s.fieldTime:s.duration} 秒 · 冷却 ${s.cooldown} 秒`,
    note:star===5?'处决前被锁定单位至少保留 1 点生命，施法中断时解除锁定。':''};
}

function allies(b,u,x,lane,s,ranged){
  const status=s.attackRate||s.attackBonus?
    EFFECTS.frenzy(s.buffTime,{attackBonus:s.attackBonus??0,attackRate:s.attackRate??0,moveRate:s.moveRate??0,frenzyStyle:'war'}):
    EFFECTS.moveHaste(s.buffTime,{moveRate:s.moveRate,frenzyStyle:'war'});
  for(const ally of b.units)if(ally.type&&ally.team===u.team&&ally.hp>0&&!ally.jackRetreat&&
    (!ranged||laneDistance(ally,lane)<=(s.rows??1)&&distance(ally,x,lane)<=(s.radius??s.buffRadius)*RULES.cell+EPS)){
    b.applyStatus(ally,{...status,source:u.id});
  }
}

function inFront(target,origin,cells,rows=0){
  const extent=footprintRadius(target)*RULES.cell;
  return laneDistance(target,origin.lane)<=rows&&forward(origin,target)+extent>=-.21&&
    forward(origin,target)-extent<=cells*RULES.cell+EPS;
}

function dash(b,u,cast,s,age){
  const traveled=forward(cast,u);
  const desired=s.cells*RULES.cell*(1-(1-flagProgress(age,s.dashAt,s.impact))**1.52);
  let limit=Math.min(desired,(edge(cast.direction)-cast.x)*cast.direction);
  for(const blocker of b.units){
    if(blocker.team===u.team||blocker.jackRetreat||blocker.hp<=0||laneDistance(blocker,cast.lane)>0||
      isAirborne(blocker,b.time)||forward(cast,blocker)<traveled-EPS)continue;
    limit=Math.min(limit,forward(cast,blocker)-footprintRadius(blocker)*RULES.cell-s.clearance);
  }
  u.x=cast.x+cast.direction*Math.max(traveled,limit);u.col=columnAt(u.x);
}

export function cancelFlag(b,u){
  const cast=u.flagCast;
  if(!cast)return;
  delete u.flagCast;
  u.flagReadyAt=b.time+FLAG_SKILLS[cast.star].cooldown;
  if(cast.rite&&!cast.verdict){
    releaseFinale(b,cast.rite);
    emit(b,u,'flagCancel',{rite:cast.rite.id});
  }
}

function tickRankFive(b,u,cast,s,age){
  const loc={x:cast.x,lane:cast.stageLane};
  if(!cast.horn&&age+EPS>=s.horn){cast.horn=true;emit(b,u,'flagHorn',loc);}
  while(cast.sent<s.waves.length&&age+EPS>=s.waves[cast.sent]){
    const index=cast.sent++;
    for(const target of b.units)if(target.hp>0&&target.finaleLock?.rite===cast.rite.id)
      target.flagFlinch={rite:cast.rite.id,start:b.time,until:b.time+.50,index};
    emit(b,u,'flagCataclysm',{...loc,index});
  }
  if(!cast.slammed&&age+EPS>=s.slam){cast.slammed=true;emit(b,u,'flagJudgment',{...loc,casterLane:cast.lane});}
  if(!cast.verdict&&age+EPS>=s.verdict){
    cast.verdict=true;
    emit(b,u,'flagVerdict',{...loc,victims:cast.rite.targets});
    releaseFinale(b,cast.rite,{feedback:'flagVerdict'});
  }
  if(!cast.cheered&&age+EPS>=s.cheer){
    cast.cheered=true;allies(b,u,cast.x,cast.lane,s,false);emit(b,u,'flagCheer',loc);
  }
}

function tickCast(b,u,cast,s){
  const age=b.time-cast.start,targets=()=>b.targets(cast.attack);
  if(cast.star===1&&age+EPS>=s.release){
    if(!cast.sent){cast.sent=1;allies(b,u,cast.x,cast.lane,s,true);emit(b,u,'flagOrder');}
    const reach=s.cells*flagProgress(age,s.release,s.waveUntil);
    for(const target of targets())if(inFront(target,cast,reach)&&!cast.hits.includes(target.id)){
      cast.hits.push(target.id);strike(b,u,target,cast.damage*s.power,{feedback:'flagOrder'});
    }
  }else if(cast.star===2&&!cast.sent){
    if(age>=s.dashAt)dash(b,u,cast,s,age);
    if(age+EPS>=s.impact){
      cast.sent=1;
      for(const target of targets())if(distance(target,u.x,u.lane)<=s.radius)
        strike(b,u,target,cast.damage*s.power,{status:EFFECTS.stun(s.stun),feedback:'flagCharge'});
      emit(b,u,'flagCharge');
    }
  }else if(cast.star===3){
    while(cast.sent<s.pulses&&age+EPS>=s.plantAt+cast.sent*s.interval){
      if(cast.sent===0)allies(b,u,cast.x,cast.lane,s,true);
      for(const target of targets())if(laneDistance(target,cast.lane)<=s.rows&&distance(target,cast.x,cast.lane)<=s.radius*RULES.cell)
        strike(b,u,target,cast.damage*s.power/s.pulses,{feedback:'flagBlood'});
      emit(b,u,'flagBlood',{index:cast.sent++});
    }
  }else if(cast.star===4){
    if(!cast.marched&&age+EPS>=s.march){cast.marched=true;allies(b,u,cast.x,cast.lane,s,false);emit(b,u,'flagMarch');}
    while(cast.sent<s.impacts.length&&age+EPS>=s.impacts[cast.sent]){
      const index=cast.sent++,statuses=index===s.impacts.length-1?
        [EFFECTS.corrosion(s.fear,{defenseReduction:s.armor}),EFFECTS.fear(s.fear)]:undefined;
      for(const target of targets())strike(b,u,target,cast.damage*s.power/s.impacts.length,{statuses,feedback:'flagArmy'});
      emit(b,u,'flagArmy',{index,lane:cast.stageLane});
    }
  }else if(cast.star===5)tickRankFive(b,u,cast,s,age);
  if(age+EPS>=s.duration)cancelFlag(b,u);
}

export function tickFlag(b,u){
  const cast=u.flagCast;
  if(cast){tickCast(b,u,cast,FLAG_SKILLS[cast.star]);return;}
  const s=FLAG_SKILLS[u.star],attack=b.attackContext(u),victims=b.targets(attack);
  const ready=!(u.flagReadyAt>b.time+EPS)&&!attack.blindOrigin&&b.time+s.duration<=b.timeLimit;
  if(ready){
    const marked=u.star===5?finaleTargets(b,u,{complete:true}).filter(target=>target.kind):[];
    const eligible=u.star===5?marked.length:u.star===4?victims.length:u.star===3?
      victims.some(target=>laneDistance(target,u.lane)<=s.rows&&distance(target,u.x,u.lane)<=s.radius*RULES.cell):
      victims.some(target=>inFront(target,u,s.cells+(u.star===2?.6:0))&&!isAirborne(target,b.time));
    if(eligible&&(u.star!==2||b.canMove(u)&&!b.blocksMobility(u))){
      b.beginAbility(u);
      const show=u.flagCast={star:u.star,start:b.time,x:u.x,lane:u.lane,direction:u.direction,
        stageLane:s.rows===2?stageLane(u.lane,s.rows):u.lane,attack,damage:u.damage,sent:0,hits:[]};
      if(u.star===5){
        show.rite={id:b.nextId++,source:u.id,team:u.team,lockStatus:'warMark',minimumHealth:true};
        lockFinale(b,show.rite,marked,s.duration);
      }
      emit(b,u,'attack',{kind:FLAG});emit(b,u,'flagStart');
      return;
    }
  }
  const target=b.targets(b.attackContext(u,true)).find(target=>laneDistance(target,u.lane)===0&&xGap(u,target)<=u.range);
  if(target&&u.cooldown<=EPS&&b.canBasicAttack(u)){
    u.cooldown=u.interval;u.reserveActionAt=b.time;u.mode='bite';
    b.beginAbility(u);b.basicStrike(u,target,b.damage(u));emit(b,u,'attack',{kind:FLAG});
  }
}

export function stepFlagCasts(b){
  for(const u of b.units){
    if(u.flagFlinch&&(u.flagFlinch.until<=b.time||u.finaleLock?.rite!==u.flagFlinch.rite))delete u.flagFlinch;
    const cast=u.flagCast;
    if(!cast)continue;
    const paused=statusOf(u,'timeStop',b.time);
    const interrupted=u.hp<=0||u.knockFlight||u.grabbedBy||u.chargeHeldBy||u.rebirthLeft>0||u.abilityId!=='bite';
    if(interrupted||!paused&&(!b.canAttack(u)||cast.star===2&&(!b.canMove(u)||b.blocksMobility(u)))){cancelFlag(b,u);continue;}
    if(cast.rite&&!cast.verdict)anchorFinale(b,cast.rite);
  }
}

export function configureFlagTargets(b,u){
  b.units=[u];u.speed=0;u.invulnerable=true;u.direction=-1;
  const tiles=u.star<=2?[[0,2],[0,4],[-1,3]]:u.star===3?[[0,1],[-1,2],[1,2],[1,3],[-2,4]]:
    [[-4,4],[-2,2],[-2,4],[-1,2],[-1,4],[0,3],[0,5],[1,2],[1,4],[2,2],[2,4],[4,3]];
  const leftmostStart=Math.max(...tiles.map(([,col])=>col));
  if(u.x<cellX(leftmostStart))setCell(u,u.lane,leftmostStart);
  for(const [row,col] of tiles){
    const target=b.addUnit('plants','pea',1,u.lane+row,u.col+u.direction*col);
    Object.assign(target,{hp:Math.max(1800,u.damage*18),maxHp:Math.max(1800,u.damage*18),speed:0,cooldown:80});
  }
  if(u.star===1||u.star>=3)for(const row of [-1,1]){
    const friend=b.addUnit(u.team,'normal',1,u.lane+row,u.col);
    friend.speed=0;friend.cooldown=80;
  }
  b.lab.resetAt=b.time+FLAG_SKILLS[u.star].duration+2.1;
}
