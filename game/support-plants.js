import {RULES,cellX} from './config.js';
import {footprint} from './board-occupancy.js';
import {anchorFinale,finaleTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {FLOWER_POT,PLANTERN,POT_HEALTH,plantSlot,baseUnder} from './plant-layers.js';
import {EFFECTS,statusOf} from './statuses.js';

export const SUPPORT_PLANTS=[PLANTERN,FLOWER_POT];
export const SUPPORT_VERDICTS=['planternVerdict','soilVerdict'];
const EPS=1e-8;
const prelude=[[2.73,3.26],[4.06,4.53],[5.16,5.48]];
const bounds=[[0,1],[1,1],[1,2],[1,Infinity],[Infinity,Infinity]];
const times=[[.62],[.95,1.64],[1.22,1.84,2.64],[1.52,2.91,4.43]];
const powers=[[2],[1.5,2.5],[2,2.5,2.5],[3,4,5]];
const lightNames=['暖光庇护','六棱聚光','光能传输·星灯共鸣','光棱灯塔·折射领域','永昼神庭·万灯天启'];
const soilNames=['肥沃土壤','营养泉涌','根脉共生·生命循环','大地温床·生命培育工坊','世界根基·万物创生'];
const common=Array.from({length:5},(_,i)=>({
  duration:[1,2,3,4.8,8.2][i],cooldown:[5,9,15,25,60][i],bounds:bounds[i],times:times[i],powers:powers[i],
  structures:[1,6,12,6,12][i],prelude,limits:[.2,.3,.5],hold:5.7,release:6,reference:20
}));
export const SUPPORT_SPECS={
  [PLANTERN]:common.map((s,i)=>({...s,name:lightNames[i],base:24,rate:[.10,.20,.35,.50,.80][i],
    attack:[0,.10,.15,.25,.40][i],accuracy:[.10,.15,.20,.25,.40][i],linger:[4,5,6,8,12][i],
    armor:[0,0,.25,.50,0][i],verdict:7.1,feedback:SUPPORT_VERDICTS[0]})),
  [FLOWER_POT]:common.map((s,i)=>({...s,name:soilNames[i],base:22,duration:i===4?8.5:s.duration,
    heal:[.05,.10,.15,.25,.40][i],shield:[0,.15,.30,.50,1][i],cool:[.05,.10,.15,.20,.30][i],
    linger:[4,5,6,8,12][i],passive:POT_HEALTH[i],verdict:7.2,feedback:SUPPORT_VERDICTS[1]}))
};
const lightOf=c=>c.kind===PLANTERN;
const specOf=c=>SUPPORT_SPECS[c.kind][c.star-1];
const score=n=>Math.round(n*100)+'%';

export function supportInfo(kind,star){
  const s=SUPPORT_SPECS[kind][star-1],light=kind===PLANTERN;
  return {name:s.name,timing:`演出 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps:[
    light?`群体攻速 +${score(s.rate)}、攻击 +${score(s.attack)}，照明及破隐。`:
      `承载主体生命上限 +${score(s.passive)}，主动恢复 ${score(s.heal)}、临时护盾 ${score(s.shield)}、技能剩余冷却缩短 ${score(s.cool)}。`,
    star===5?`第 ${s.verdict} 秒处决施放时锁定的敌人，包括 Boss。前置真实伤害分三段封顶 20% / 30% / 50%。`:
      `单体伤害上限 ${[200,400,700,1200][star-1]}% 技能基础攻击力。范围为 ${light||star>1?['同一行 3 格','3×3 格','3×5 格','相邻三个完整行道'][star-1]:'受益者为承载主体，攻击覆盖同一行 3 格'}。`,
    `强化保留至演出结束后 ${s.linger} 秒。`
  ],note:light?'辅助层 · 持续照明，技能自动触发。':'底座层 · 可与同格主体、辅助及护甲同时存在。'};
}

export function supportPhase(c,age){
  const s=specOf(c),light=lightOf(c);
  if(c.star!==5)return s.name;
  if(age<.8)return light?'黑夜降临 · 唯一灯火':'大地生命觉醒';
  if(age<2.2)return light?'天空光学神庭':'世界花盆 · 生态大陆';
  if(age<3.6)return light?'万灯传输':'世界根脉';
  if(age<4.8)return light?'光谱实体化':'生命超载';
  if(age<s.hold)return light?'人造太阳 · 极昼聚焦':'万物创生 · 生命反噬';
  if(age<s.release)return '终结前 · 静止停顿';
  if(age<s.verdict+.25)return light?'永昼天启 · 万灯审判':'创世根冠 · 万物绽放';
  return light?'永昼余晖':'世界归根';
}

const home=(u)=>({x:u.x,lane:u.lane});
const inReach=(b,c,s,target)=>{
  const [row,col]=s.bounds;
  const center=c.star===4?Math.max(1,Math.min(RULES.lanes-2,Math.round(c.lane))):c.lane;
  return footprint(target).some(tile=>Math.abs(tile.lane-center)<=row+.1&&Math.abs(cellX(tile.col)-c.x)<=(col+.52)*RULES.cell)
    ||Math.abs(target.lane-center)<=row+.49&&Math.abs(target.x-c.x)<=(col+.52)*RULES.cell;
};
const send=(b,c,type,data={})=>b.emit(type,{id:c.source,castId:c.id,kind:c.kind,x:c.x,lane:c.lane,star:c.star,...data});
const allies=(b,c,s)=>b.units.filter(t=>t.hp>0&&t.team===c.team&&plantSlot(t)&&t.id!==c.source&&(
  c.kind===FLOWER_POT&&c.star===1?baseUnder(b,t)?.id===c.source:inReach(b,c,s,t)));
const enemies=(b,c,s)=>b.units.filter(t=>t.hp>0&&t.team!==c.team&&!t.jackRetreat&&inReach(b,c,s,t));

function illuminate(b,t,until,source){
  t.illuminatedUntil=Math.max(t.illuminatedUntil??0,until);
  t.illuminationSource=source;
}
export const isIlluminated=(b,t)=>(t.illuminatedUntil??0)>b.time+EPS;

export function stepPlanternPassives(b){
  for(const u of b.units){
    if(u.hp<=0||u.kind!==PLANTERN||u.supportLostAt!==undefined||u.illuminationAt>b.time+EPS)continue;
    u.illuminationAt=b.time+.20;
    for(const t of b.units){
      if(t.hp<=0||Math.abs(t.lane-u.lane)+Math.abs(t.x-u.x)/RULES.cell>1.06)continue;
      if(t.team!==u.team)illuminate(b,t,b.time+.32,u.id);
      else if(t.kind){
        const blind=t.statuses?.filter(s=>s.kind==='blind')??[];
        for(const effect of blind)b.statuses.remove(t,'blind',effect.source,effect);
      }
    }
  }
}

function lightBuff(b,c,s){
  for(const t of allies(b,c,s)){
    const duration=Math.max(0,c.end-b.time)+s.linger;
    b.applyStatus(t,EFFECTS.planternLight(duration,{source:c.source,attackRate:s.rate,attackBonus:s.attack,accuracy:s.accuracy}));
    send(b,c,'supportAid',{target:t.id,x:t.x,lane:t.lane,mode:'light'});
  }
  for(const t of enemies(b,c,s))illuminate(b,t,c.end+s.linger,c.source);
}

// Separate ability deadlines from ordinary attack cadence whenever a card exposes both.
function shortenCooldown(b,u,c,s){
  if(u.kind===FLOWER_POT||u.abilityId===FLOWER_POT)return false;
  const previous=u.soilCooling?.until>b.time?u.soilCooling.rate:0;
  if(previous>=s.cool)return false;
  const factor=(1-s.cool)/(1-previous),anchor=Math.max(b.time,u.skill?.end??u.skill?.until??b.time);
  const clocks=Object.keys(u).filter(k=>k.endsWith('ReadyAt')&&Number.isFinite(u[k]));
  let changed=false;
  for(const key of clocks)if(u[key]>anchor+EPS){
    u[key]=anchor+(u[key]-anchor)*factor;changed=true;
  }
  if(!clocks.length&&u.cooldown>EPS&&!u.almanacCast&&!u.skill){u.cooldown*=factor;changed=true;}
  if(changed)u.soilCooling={rate:s.cool,until:c.end+s.linger};
  return changed;
}

function soilBuff(b,c,s){
  for(const t of allies(b,c,s)){
    const heal=Math.min(t.maxHp-t.hp,t.maxHp*s.heal);
    t.hp+=Math.max(0,heal);
    if(s.shield)b.applyStatus(t,EFFECTS.barrier(Math.max(0,c.end-b.time)+s.linger,
      {source:'flower-pot',feedback:'soilWard',capacity:t.maxHp*s.shield}));
    const cooling=shortenCooldown(b,t,c,s);
    send(b,c,'supportAid',{target:t.id,x:t.x,lane:t.lane,mode:'soil',heal:Math.max(0,heal),cooling});
  }
}

// Whether a 1-4 star support skill would find anyone to work on from where the plant stands.
export function supportHasWork(b,u){
  const s=SUPPORT_SPECS[u.abilityId]?.[u.star-1];
  if(!s||u.star===5)return true;
  const ctx={kind:u.abilityId,source:u.id,star:u.star,team:u.team,...home(u)};
  return allies(b,ctx,s).length>0||enemies(b,ctx,s).some(t=>!t.invulnerable);
}

export function startSupportPlant(b,u){
  if(u.skill?.kind===u.abilityId)return;
  if(u.supportLostAt!==undefined||!b.canAttack(u)||(u.supportReadyAt??0)>b.time+EPS)return;
  const s=SUPPORT_SPECS[u.abilityId][u.star-1];
  if(b.time+s.duration>b.timeLimit+EPS)return;
  const ctx={kind:u.abilityId,source:u.id,star:u.star,team:u.team,...home(u)};
  const locked=u.star===5?finaleTargets(b,u,{complete:true,acceptLocked:t=>SUPPORT_VERDICTS.includes(t.finaleLock?.mark)}):null;
  if(locked?!locked.length:!allies(b,ctx,s).length&&!enemies(b,ctx,s).some(t=>!t.invulnerable))return;
  const c=u.skill={...ctx,id:b.nextId++,start:b.time,end:b.time+s.duration,index:0,
    power:b.balance.attackValue(s.base*RULES.gradeScales[u.star-1]),actual:{},aided:false};
  u.supportReadyAt=c.end+s.cooldown;
  b.beginAbility(u);
  if(locked){
    c.rite={id:c.id,source:u.id,team:u.team,minimumHealth:true,mark:s.feedback};
    lockFinale(b,c.rite,locked.filter(t=>!t.finaleLock));
    c.rite.targets=locked.map(({id,x,lane,col})=>({id,x,lane,col}));
    for(const t of locked){
      const claims=t.finaleLock.supportClaims??=[];
      claims.push({id:c.id,mark:s.feedback});
      if(lightOf(c))illuminate(b,t,b.time+.32,c.source);
    }
    c.hits=s.prelude.flatMap((times,phase)=>times.map(at=>({at,phase})));
  }
  send(b,c,'supportStart');
}

function resolvePrelude(b,c,s,age){
  anchorFinale(b,c.rite);
  if(lightOf(c)&&!c.aided)for(const t of b.units){
    if(t.finaleLock?.supportClaims?.some(claim=>claim.id===c.id))illuminate(b,t,b.time+.32,c.source);
  }
  while(c.index<c.hits.length&&age+EPS>=c.hits[c.index].at){
    const beat=c.hits[c.index++];
    for(const mark of c.rite.targets){
      const t=b.units.find(t=>t.id===mark.id&&t.hp>0&&t.team!==c.team&&t.finaleLock?.supportClaims?.some(claim=>claim.id===c.id));
      if(!t)continue;
      if(lightOf(c))illuminate(b,t,c.end+s.linger,c.source);
      const before=t.hp,amount=c.power*s.limits[beat.phase]/s.prelude[beat.phase].length;
      b.hit(t,amount,{source:c.source,sourceTeam:c.team,damageMode:'fixed',trueDamage:true,feedback:'supportPrelude'});
      c.actual[t.id]=(c.actual[t.id]??0)+Math.max(0,before-t.hp);
      send(b,c,'supportContact',{x:t.x,lane:t.lane,target:t.id,index:c.index});
    }
  }
  if(age+EPS<s.verdict)return;
  c.resolved=true;
  const floor=mark=>Math.max(0,c.power*s.reference-(c.actual[mark.id]??0));
  const victims=[];
  for(const mark of c.rite.targets){
    const t=b.units.find(t=>t.id===mark.id&&t.hp>0&&t.finaleLock?.supportClaims?.some(claim=>claim.id===c.id));
    if(!t)continue;
    t.finaleLock.rite=c.id;t.finaleLock.mark=s.feedback;
    victims.push({...mark,requested:Math.max(t.hp,floor(mark))});
  }
  send(b,c,s.feedback,{victims});
  releaseFinale(b,c.rite,{feedback:s.feedback,floor});
  if(lightOf(c))lightBuff(b,c,s);else soilBuff(b,c,s);
}

export function cancelSupportPlant(b,u){
  const c=u.skill;
  if(!SUPPORT_PLANTS.includes(c?.kind))return;
  u.skill=null;
  if(c.rite&&!c.resolved){
    for(const mark of c.rite.targets){
      const t=b.units.find(t=>t.id===mark.id&&t.finaleLock?.supportClaims?.some(claim=>claim.id===c.id));
      if(!t)continue;
      const lock=t.finaleLock,remain=lock.supportClaims.filter(claim=>claim.id!==c.id);
      lock.supportClaims=remain;
      if(lock.rite===c.id&&remain.length){
        lock.rite=remain[0].id;lock.mark=remain[0].mark;
      }
    }
    releaseFinale(b,c.rite);
  }
}

export function stepSupportPlant(b,u){
  const c=u.skill;
  if(!SUPPORT_PLANTS.includes(c?.kind))return;
  if(u.hp<=0||u.team!==c.team||u.abilityId!==c.kind||u.supportLostAt!==undefined){cancelSupportPlant(b,u);return;}
  if(!b.canAttack(u)){
    if(!statusOf(u,'timeStop',b.time))cancelSupportPlant(b,u);
    return;
  }
  const s=specOf(c),light=lightOf(c),age=b.time-c.start,aidAt=c.star===5?2.26:c.star===4?.95:s.times[0];
  if(!c.aided&&age+EPS>=aidAt){
    c.aided=true;
    if(light)lightBuff(b,c,s);
    else if(c.star!==5)soilBuff(b,c,s);
  }
  if(c.star===5){
    if(!c.resolved)resolvePrelude(b,c,s,age);
  }else while(c.index<s.times.length&&age+EPS>=s.times[c.index]){
    const i=c.index++,last=c.index===s.times.length;
    const burn=light&&c.star===1?.20:0;
    for(const t of enemies(b,c,s)){
      if(t.invulnerable)continue;
      const effects=[
        ...(last&&s.armor?[EFFECTS.corrosion(4,{defenseReduction:s.armor})]:[]),
        ...(burn?[EFFECTS.burn(1,{damagePerSecond:c.power*burn,fixedDps:true,echo:false,feedback:'planternBurn'})]:[]),
        ...(!light&&c.star>=3&&last?[EFFECTS.bind(c.star===4?1.4:.75)]:[])
      ];
      b.strike(u,t,c.power*(s.powers[i]-burn),{echo:false,damageMode:'fixed',front:false,feedback:'supportSkill',statuses:effects});
      send(b,c,'supportContact',{target:t.id,x:t.x,lane:t.lane,index:c.index});
    }
  }
  if(age+EPS>=s.duration){
    u.skill=null;
    if(b.lab?.hostId===u.id)b.lab.respawnAt=b.time+1.2;
  }
}

export function configureSupportTargets(b,u){
  const friendKind=u.team==='plants'?'pea':'normal';
  for(const [lane,col] of [[u.lane,u.col],[3,2],[5,2],[4,3],[3,4],[5,4],[1,1],[7,1]]){
    if(lane===u.lane&&col===u.col&&!plantSlot(u))continue;
    const f=b.addUnit(u.team,friendKind,1,lane,col);
    f.hp=f.maxHp*.49;f.cooldown=60;f.meleeReadyAt=60;f.speed=0;
  }
  const spots=u.star===5?[[0,5],[1,2],[2,5],[3,4],[4,2],[4,4],[5,3],[6,5],[7,2],[8,6]]:
    [[4,2],[4,3],[3,2],[5,2],[2,3],[6,3]];
  for(const [lane,col] of spots){
    const t=b.addUnit(u.team==='plants'?'zombies':'plants',u.team==='plants'?lane===0?'classic-dr-zomboss':'normal':'pea',1,lane,col);
    Object.assign(t,{hp:3600,maxHp:3600,speed:0,damage:0,range:0,cooldown:90,meleeReadyAt:90});
  }
}
