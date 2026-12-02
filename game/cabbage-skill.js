import {RULES,cellX,laneZ} from './config.js';
import {columnAt,laneGap,xGap} from './board-occupancy.js';
import {anchorFinale,finaleTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {EPS} from './plant-skill-projectiles.js';
import {EFFECTS} from './statuses.js';

export const CABBAGE='classic-cabbage-pult',CABBAGE_VERDICT='cabbageVerdict';
export const CABBAGE_THROW=.55,CABBAGE_SOCKET=[143,30];
export const CABBAGE_STARS=[
  {name:'重叶坠击',duration:1.2,cooldown:5,limit:2,release:[.34],outer:.94,core:1.09,power:[1.2,.8],radius:[0,1],stun:.5,scale:3},
  {name:'旋叶裂变',duration:2,cooldown:9,limit:4,release:[.24,.49,.74],peel:[.73,.96,1.18],land:[1.14,1.32,1.50],
    regroup:1.54,core:1.87,power:[.45,.55,1],radius:[1,1],armor:.20,stun:1,fruits:3},
  {name:'翠叶回廊·弹力连击',duration:3.2,cooldown:15,limit:7,release:[.41],growth:.90,contact:[1.39,1.70,2.01,2.32],
    core:2.96,power:[4,3],radius:[1,2],armor:.35,stun:2,haste:.40,buff:5,platforms:6,fruits:12},
  {name:'千叶重装·翡翠弹射阵',duration:4.8,cooldown:25,limit:12,release:[.43,1.04],growth:.8,wings:2,hammer:3.5,
    contact:[1.91,3.13,4.46],power:[4,4,4],radius:[1,Infinity],armor:.50,stun:3,haste:.80,buff:6,platforms:6,sprouts:12},
  {name:'翡翠天冠·万叶归心',duration:8.2,cooldown:60,release:[.40,6],growth:.8,peel:2.2,river:3.6,forge:4.8,
    hold:5.7,fall:6,verdict:7,rest:7.3,reference:20,limits:[.20,.30,.50],contacts:[[2.73,3.28],[4.03,4.51],[5.12,5.52]],
    haste:1.5,basic:2,buff:8,crownLayers:36,crownScale:30,platforms:12,leaves:120,canopyRain:1800}
];

export const clampCabbage=t=>Math.min(1,Math.max(0,t));
export const easeCabbage=t=>{const p=clampCabbage(t);return p*p*(3-2*p);};
const mix=(a,b,t)=>a+(b-a)*t;
const due=(age,at)=>age+EPS>=at;
export const cabbagePoint=(x,lane,y=.22)=>({x,lane,y});
export const cabbageHome=c=>cabbagePoint(c.x+c.direction*.15,c.lane,.83);
export function cabbageArc(from,to,p,height){
  return [mix(from.x,to.x,p),mix(from.y,to.y,p)+4*p*(1-p)*height,laneZ(mix(from.lane,to.lane,p))];
}

export function cabbageInfo(star){
  const s=CABBAGE_STARS[star-1],details=[
    '三倍重叶沿高抛轨迹落下，外叶撞击 120%，菜芯回弹重击 80%。本行目标格及两侧，眩晕 0.5 秒。',
    '三枚菜球依次剥离旋叶、落地并重新包裹菜芯。目标周围 3×3 格，最高 400%，破甲 20%、眩晕 1 秒。',
    '六片叶台弹射十二枚卷心菜。目标周围 3×5 格最高 700%，破甲 35%、眩晕 2 秒，收尾后攻速 +40%。',
    '六座活体叶弓依次弹射、放出叶翼和重锤。相邻三行最高 1200%，破甲 50%、眩晕 3 秒，收尾后攻速 +80%。',
    '叶片向每个锁定目标重铸。前置三阶段真实伤害上限为 20% / 30% / 50%。第 7 秒独立菜芯同时落地处决，包括 Boss。'
  ];
  return {name:s.name,timing:`演出 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps:[details[star-1],
    ...(star===5?['停顿 0.3 秒，处决前最低保留 1 点生命；收尾后 8 秒内攻速 +150%、普通投掷伤害 +100%。']:[])],
    note:'冷却时继续普通投掷。'};
}

export function cabbagePhase(c,age){
  const s=CABBAGE_STARS[c.star-1];
  if(c.star!==5)return s.name;
  if(age<s.growth)return '远古菜种觉醒';
  if(age<s.peel)return '万叶天冠降临';
  if(age<s.river)return '天冠脱叶 · 万叶飞舞';
  if(age<s.forge)return '叶脉天河 · 植物世界重构';
  if(age<s.hold)return '万叶归心 · 翡翠重铸';
  if(age<s.fall)return '终结前 · 悬停';
  if(age<s.rest)return '天冠倾覆 · 万叶绝杀';
  return '万叶归根';
}

export function cabbageActorFrame(c,age){
  const releases=CABBAGE_STARS[c.star-1].release;
  for(const [i,at] of releases.entries()){
    const wind=Math.min(.24,(at-(releases[i-1]??-1))*.62);
    const recovery=Math.min(.16,((releases[i+1]??Infinity)-at)*.37);
    if(age>=at-wind&&age<=at+recovery)return age<at?.56*clampCabbage((age-at+wind)/wind):.56+.44*clampCabbage((age-at)/recovery);
  }
  return null;
}

function aim(b,u,attack){
  return b.targets(attack).filter(t=>!t.invulnerable&&laneGap(u,t)===0&&xGap(u,t)<=u.range&&
    (attack.blindOrigin||(t.x-u.x)*u.direction>=-.22)).sort((a,c)=>xGap(u,c)-xGap(u,a)||a.id-c.id)[0];
}

function beats(s,star){
  if(star===1)return [[s.outer,s.power[0],'outer'],[s.core,s.power[1],'core']];
  if(star===2)return [...s.peel.map(at=>[at,s.power[0],'peel']),...s.land.map(at=>[at,s.power[1],'bounce']),
    [s.core,s.power[2],'regroup']].sort((a,b)=>a[0]-b[0]);
  if(star===3)return [...s.contact.map(at=>[at,s.power[0]/s.contact.length,'platform']),[s.core,s.power[1],'rain']];
  return s.contact.map((at,i)=>[at,s.power[i],['sling','wings','hammer'][i]]);
}

const emit=(b,c,type,data={})=>b.emit(type,{id:c.source,castId:c.id,kind:CABBAGE,x:c.aim.x,lane:c.aim.lane,...data});

export function startCabbage(b,u){
  if(u.skill?.kind===CABBAGE)return true;
  const star=u.star,s=CABBAGE_STARS[star-1];
  if(u.almanacCast||(u.cabbageReadyAt??0)>b.time+EPS||b.time+s.duration>b.timeLimit+EPS)return false;
  const attack=b.attackContext(u),targets=star===5?finaleTargets(b,u,{complete:true}):null;
  const target=star===5?targets[0]:aim(b,u,attack);
  if(!target)return false;
  const focus=star===5?cabbagePoint(cellX((RULES.cols-1)/2),(RULES.lanes-1)/2):cabbagePoint(cellX(columnAt(target.x)),target.lane);
  const c=u.skill={id:b.nextId++,kind:CABBAGE,star,source:u.id,team:u.team,x:u.x,lane:u.lane,direction:u.direction,
    aim:focus,start:b.time,end:b.time+s.duration,power:b.damage(u),attack,index:0,contacts:{}};
  u.cabbageReadyAt=c.end+s.cooldown;
  u.cooldown=Math.max(u.cooldown,s.duration);
  b.beginAbility(u);
  if(star===5){
    c.rite={id:c.id,source:c.source,team:c.team,mark:CABBAGE_VERDICT,minimumHealth:true};
    lockFinale(b,c.rite,targets);
    const byId=new Map(targets.map(t=>[t.id,t]));
    for(const mark of c.rite.targets){
      const t=byId.get(mark.id);
      mark.size=t.type==='classic-dr-zomboss'?1.52:t.type==='classic-gargantuar'?1.27:1;
    }
    c.contacts=Object.fromEntries(c.rite.targets.map(mark=>[mark.id,{actual:0,spent:[0,0,0]}]));
    c.rain=s.contacts.flatMap((phase,i)=>phase.map((at,j)=>({at,phase:i,j})));
  }else c.beats=beats(s,star);
  emit(b,c,'cabbageStart',{star});
  return true;
}

export function cancelCabbage(b,u){
  const c=u.skill;
  if(c?.kind!==CABBAGE)return;
  u.skill=null;
  if(c.rite&&!c.resolved)releaseFinale(b,c.rite);
}

function inArea(c,s,t){
  const row=c.star===4?Math.max(1,Math.min(RULES.lanes-2,Math.round(c.lane))):c.aim.lane;
  return Math.abs(t.lane-row)<s.radius[0]+.51&&Math.abs(t.x-c.aim.x)<(s.radius[1]+.51)*RULES.cell;
}

// The pre-verdict paths end on the same locked positions used by hit detection.
export function cabbageContactPath(c,mark,beat){
  const direction=mark.id%2?1:-1,center=c.aim,phase=beat.phase;
  const from=phase===0?cabbagePoint(mix(center.x,mark.x,.34)+direction,mark.lane-direction*.70,2.18+beat.j*.46):
    phase===1?cabbagePoint(mark.x+direction*1.85,mark.lane-direction*.55,1.70+beat.j*.42):
      cabbagePoint(mark.x+direction*.40,mark.lane,.95+beat.j*.40);
  return {from,to:cabbagePoint(mark.x,mark.lane,.38),start:beat.at-(phase===2?.27:.49),end:beat.at,height:.34+phase*.20};
}

function damageFinale(b,c,s,age){
  anchorFinale(b,c.rite);
  while(c.index<c.rain.length&&due(age,c.rain[c.index].at)){
    const beat=c.rain[c.index++];
    for(const mark of c.rite.targets){
      const t=b.units.find(t=>t.id===mark.id&&t.hp>0&&t.team!==c.team&&t.finaleLock?.rite===c.id);
      if(!t)continue;
      const path=cabbageContactPath(c,mark,beat);
      if(Math.abs(t.x-path.to.x)>.58||Math.abs(t.lane-path.to.lane)>.45)continue;
      const ledger=c.contacts[t.id],cap=c.power*s.limits[beat.phase];
      const amount=Math.min(cap-ledger.spent[beat.phase],cap/s.contacts[beat.phase].length);
      if(amount<=EPS)continue;
      ledger.spent[beat.phase]+=amount;
      const before=t.hp;
      b.hit(t,amount,{source:c.source,sourceTeam:c.team,damageMode:'fixed',trueDamage:true,feedback:'cabbagePrelude'});
      ledger.actual+=Math.max(0,before-t.hp);
      emit(b,c,'cabbageImpact',{x:mark.x,lane:mark.lane,index:mark.id,style:'prelude',size:.50});
    }
  }
  if(!due(age,s.verdict))return;
  c.resolved=true;
  const minimum=mark=>Math.max(0,s.reference*c.power-c.contacts[mark.id].actual);
  emit(b,c,CABBAGE_VERDICT,{victims:c.rite.targets.map(mark=>{
    const target=b.units.find(t=>t.id===mark.id);
    return {...mark,requested:Math.max(target?.hp??0,minimum(mark))};
  })});
  releaseFinale(b,c.rite,{feedback:CABBAGE_VERDICT,floor:minimum});
}

export function stepCabbage(b,u){
  const c=u.skill;
  if(c?.kind!==CABBAGE)return;
  if(u.hp<=0||u.abilityId!==CABBAGE||u.team!==c.team){cancelCabbage(b,u);return;}
  if(!b.canAttack(u)){
    if(!u.statuses.some(status=>status.kind==='timeStop'&&status.until>b.time))cancelCabbage(b,u);
    return;
  }
  const age=b.time-c.start,s=CABBAGE_STARS[c.star-1];
  if(c.star===5){
    if(!c.resolved)damageFinale(b,c,s,age);
  }else{
    while(c.index<c.beats.length&&due(age,c.beats[c.index][0])){
      const [,ratio,style]=c.beats[c.index],last=++c.index===c.beats.length;
      emit(b,c,'cabbageImpact',{style,index:c.index,size:last?1.6:1});
      for(const target of b.targets(c.attack)){
        if(target.invulnerable||!inArea(c,s,target))continue;
        const spent=c.contacts[target.id]??0,amount=Math.min(c.power*s.limit-spent,c.power*ratio);
        if(amount<=EPS)continue;
        c.contacts[target.id]=spent+amount;
        const statuses=last?[EFFECTS.stun(s.stun),...(s.armor?[EFFECTS.corrosion(4,{defenseReduction:s.armor})]:[])]:[];
        b.strike(u,target,amount,{echo:false,damageMode:'fixed',shieldFace:'top',feedback:'cabbageSkill',statuses});
      }
    }
  }
  if(!due(age,s.duration))return;
  u.skill=null;
  if(s.haste)b.applyStatus(u,EFFECTS.frenzy(s.buff,{source:u.id,attackRate:s.haste}));
  if(s.basic)u.cabbageBoostUntil=c.end+s.buff;
  if(b.lab?.hostId===u.id)b.lab.respawnAt=b.time+.9;
}

export function configureCabbageTargets(b,u){
  const spots=u.star===5?[[0,5],[1,3],[2,6],[3,3],[4,2],[4,4],[5,3],[6,5],[7,2],[8,6]]:
    [[4,5],[4,4],[4,6],[3,4],[5,5],[5,6],[2,5]];
  for(const [lane,col] of spots){
    const key=u.team==='plants'?u.star===5&&lane===0?'classic-dr-zomboss':'normal':'pea';
    const t=b.addUnit(u.team==='plants'?'zombies':'plants',key,1,lane,u.direction>0?col:RULES.cols-1-col);
    const hp=Math.max(360,u.damage*28);
    Object.assign(t,{hp,maxHp:hp,speed:0,damage:0,range:0,cooldown:100,meleeReadyAt:100,abilityId:'bite'});
  }
}
