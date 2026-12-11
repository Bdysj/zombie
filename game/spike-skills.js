import {RULES,cellX,laneZ} from './config.js';
import {columnAt,laneDistance,xDistance} from './board-occupancy.js';
import {endCharge} from './charger-zombie-skill.js';
import {anchorFinale,lockFinale,releaseFinale} from './finale-lock.js';
import {isAirborne} from './statuses.js';

export const SPIKEWEED='classic-spikeweed', SPIKEROCK='classic-spikerock';
export const SPIKE_PLANTS=[SPIKEWEED,SPIKEROCK];
export const SPIKE_VERDICTS=['thornVerdict','bedrockVerdict'];
export const SPIKE_STARS={
 [SPIKEWEED]:[
  {name:'荆棘突刺',base:23,duration:1,cooldown:5,cells:1,rows:0,armor:.10,armorTime:4,
   stretch:2.5,hits:[.22,.46,.70],power:[2/3,2/3,2/3]},
  {name:'倒钩陷阱',base:39.1,duration:2,cooldown:9,cells:3,rows:0,armor:.25,armorTime:4,
   bind:2,roots:6,hits:[.52,.73,.94,1.15,1.36,1.57],power:[4/6,4/6,4/6,4/6,4/6,4/6]},
  {name:'棘刺传染',base:59.8,duration:3,cooldown:15,cells:3,rows:1,armor:.35,armorTime:4,
   slow:.40,bleed:4,bleedPower:1.6,seeds:12,spread:[.64,1.06,1.49,1.92,2.34],spreadDistance:2.45,
   hits:[.92,1.5,2.07,2.76],power:[.65,.65,.65,3.45]},
  {name:'荆棘禁区·活体猎杀森林',base:92,duration:4.5,cooldown:25,rows:1,armor:.50,armorTime:5,bind:3,
   bleed:5,bleedPower:1,buds:12,wheels:6,phases:[.8,2,3.5],hits:[1.05,1.55,2.35,2.89,3.83,4.23],
   power:[2,2,2,2,1.5,1.5]},
  {name:'万棘神域·大地猎杀者',base:184,duration:7,cooldown:60,strike:5,verdict:6,retreat:6.2,
   phases:[1,2.3,3.8,5,6.2],mark:SPIKE_VERDICTS[0],attackHaste:2,buffTime:8,
   reactions:[2.48,2.84,3.23,3.67,5.18,5.63]}
 ],
 [SPIKEROCK]:[
  {name:'黑岩贯刺',base:31,duration:1,cooldown:5,cells:1,rows:0,armor:.20,armorTime:4,stun:.5,
   stretch:3,hits:[.31],power:[2]},
  {name:'矿脉裂击',base:52.7,duration:2,cooldown:9,cells:4,rows:0,armor:.35,armorTime:4,stun:1,pillars:6,
   hits:[.34,.51,.68,.85,1.02,1.19,1.64],power:[.5,.5,.5,.5,.5,.5,1]},
  {name:'铁岩反噬',base:80.6,duration:3,cooldown:15,cells:4,rows:1,armor:.50,armorTime:5,stun:2,
   reduction:.60,buffTime:5,reflect:.75,reflectLimit:3,spears:8,
   hits:[1.89,2.65],power:[2.5,4.5]},
  {name:'黑曜禁区·万岩绞杀阵',base:124,duration:4.8,cooldown:25,rows:1,armor:.70,armorTime:5,stun:3,
   barrier:.80,buffTime:8,pillars:12,engines:6,phases:[.8,2,3.5],hits:[.96,1.55,2.22,2.79,3.29,4.22],
   power:[1.5,1.5,1.5,1.5,2,4]},
  {name:'地核神罚·万岩齿狱',base:248,duration:8,cooldown:60,strike:6,verdict:6.8,retreat:7,
   armor:1,phases:[1,2.3,3.8,5,6,7],mark:SPIKE_VERDICTS[1],barrier:1.50,buffTime:10,beasts:5,
   reactions:[2.49,2.82,3.23,3.69,6.23,6.55]}
 ]
};

const EPS=1e-8;
const FIELD_PHASES={
 [SPIKEWEED]:['地下根脉扩张','捕猎森林生长','荆棘绞杀','万棘绽放'],
 [SPIKEROCK]:['地下矿脉苏醒','重型矿物机械组装','黑曜石碾杀','重岩合击']
};
const PHASES={
 [SPIKEWEED]:['远古根系觉醒','远古荆棘世界','万棘围猎·生命陷阱','荆棘王冠·万刺成阵','万棘天刑·绝对贯杀','万棘归根'],
 [SPIKEROCK]:['地核觉醒','远古矿物世界','岩兽军团·地脉猎杀','地核熔炉·万岩重铸','天地齿狱·极限镇压','万岩闭合·绝对粉碎','地核沉眠']
};
export const spikeSpec=cast=>SPIKE_STARS[cast.kind][cast.star-1];
export function spikePhase(cast,age){
 const spec=spikeSpec(cast);
 if(cast.star<4)return spec.name;
 const phases=cast.star===5?PHASES:FIELD_PHASES;
 return phases[cast.kind][spec.phases.filter(at=>age>=at).length];
}
export const spikeHold=(cast,age)=>cast.star===5&&age>=spikeSpec(cast).strike-.3&&age<spikeSpec(cast).strike;

export function spikeInfo(kind,star,balance){
 const s=SPIKE_STARS[kind][star-1],rock=kind===SPIKEROCK;
 const details=(rock?[
  '黑曜石尖刺伸长至三倍，贯穿同路前后 1 格。眩晕 0.5 秒。',
  '六根矿脉尖刺依次破土并崩裂，覆盖同路前后 4 格。眩晕 1 秒。',
  '三层岩甲减伤 60%，持续 5 秒。八支矿矛与反震覆盖相邻三行前后 4 格，眩晕 2 秒。',
  '十二矿柱组装成六座绞杀装置，覆盖相邻三条完整行道。眩晕 3 秒，获得 80% 最大生命值岩甲，持续 8 秒。',
  '五只岩兽重铸为天地齿阵，第 6.8 秒同步闭合。结束后获得 150% 最大生命值岩甲，持续 10 秒。'
 ]:[
  '尖刺伸长至 2.5 倍，三次向上贯穿同路前后 1 格。',
  '六条倒钩根须交叉穿刺同路前后 3 格，束缚 2 秒。',
  '十二枚种子在相邻三行前后 3 格传播，减速 40%，最终绽放并造成 4 秒流血。',
  '十二株捕猎花苞和六组刃轮覆盖相邻三条完整行道。束缚 3 秒，终结附带 5 秒流血。',
  '地面尖刺与荆棘王冠交叉贯穿，第 6 秒同步处决。结束后普攻提速 200%，持续 8 秒。'
 ])[star-1];
 const power=s.power?.reduce((total,n)=>total+n,s.bleedPower??0);
 const base=Number((balance?.attackValue(s.base)??s.base).toFixed(2));
 return {name:s.name,timing:`持续 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps:[details,star===5?
  '锁定施放时的全场敌人，包括 Boss。处决前保留至少 1 点生命。':
  `单体伤害上限 ${Math.round(power*100)}% · 破甲 ${Math.round(s.armor*100)}% · 技能攻击力 ${base}。`],
 note:'本体贴地施法。技能冷却期间可照常发动普攻。'};
}

const markOf=({id,x,lane,star,type})=>({id,x,lane,height:type==='charger'&&star===5?2.8:1});
const emit=(b,c,type,extra={})=>b.emit(type,{id:c.source,cast:c.id,kind:c.kind,star:c.star,x:c.x,lane:c.lane,...extra});
const inRange=(c,s,t)=>laneDistance(t,c.lane)<=s.rows+(c.laneSlack??0)+EPS&&
 (s.cells===undefined||xDistance(t,c.x)<=s.cells*RULES.cell+EPS);
const targets=(b,c,s)=>b.targets(c.attack).filter(t=>inRange(c,s,t)&&!t.invulnerable);
const enemiesForVerdict=(b,u)=>b.units.filter(t=>t.team!==u.team&&t.hp>0);

export function startSpikeSkill(b,u){
 if(SPIKE_PLANTS.includes(u.skill?.kind))return true;
 if(u.spikeReadyAt>b.time+EPS||isAirborne(u,b.time))return false;
 const kind=u.abilityId,s=SPIKE_STARS[kind][u.star-1],attack=b.attackContext(u,true);
 const c={kind,star:u.star,source:u.id,team:u.team,start:b.time,end:b.time+s.duration,
  x:u.x,lane:u.lane,col:u.col,attack,base:b.balance.attackValue(s.base),index:0,stage:0};
 // Auto-battle stands units between rows: row-bound spikes erupt along the chosen target's row
 // and keep half a row of slack, so a diagonal target is pierced like one in the plant's row.
 if(u.autoSkillTarget&&s.rows===0){c.lane=u.autoSkillTarget.lane;c.laneSlack=.5;}
 const victims=c.star===5?enemiesForVerdict(b,u):targets(b,c,s);
 if(!victims.length||c.star===5&&(attack.blindOrigin||victims.some(t=>t.finaleLock)))return false;
 c.id=b.nextId++;
 u.skill=c;
 u.spikeReadyAt=b.time+s.cooldown;
 b.beginAbility(u);
 if(s.reduction)b.applyStatus(u,{kind:'damageReduction',source:c.id,duration:s.buffTime,reduction:s.reduction});
 if(s.barrier&&c.star===4)ward(b,u,s);
 if(c.star===5){
  c.mark=s.mark;
  c.minimumHealth=true;
  lockFinale(b,c,victims);
  c.targets=victims.map(t=>({...markOf(t),col:t.col}));
  for(const t of victims){
   b.cancelSkill(t);
   endCharge(b,t);
   b.releaseGrabbed(t);
   if(s.armor)b.applyStatus(t,{kind:'corrosion',source:c.id,defenseReduction:s.armor,duration:s.verdict});
  }
 }else{
  c.targets=victims.map(markOf);
  if(kind===SPIKEWEED&&c.star===3){c.infected=[];c.links=[];c.spread=0;}
  if(s.reflect){c.reflected={};c.pending={};}
 }
 emit(b,c,'spikeStart');
 return true;
}

function ward(b,u,s){
 b.applyStatus(u,{kind:'barrier',source:u.id,duration:s.buffTime,capacity:u.maxHp*s.barrier,feedback:'spikeArmor'});
}

export function cancelSpikeSkill(b,u){
 const c=u.skill;
 if(!SPIKE_PLANTS.includes(c?.kind))return;
 u.skill=null;
 if(c.star===5&&!c.resolved){
  for(const t of b.units)if(t.finaleLock?.rite===c.id)b.statuses.remove(t,'corrosion',c.id);
  releaseFinale(b,c);
 }
 emit(b,c,'spikeCancel');
}

function applyArmor(b,c,s,t){
 b.applyStatus(t,{kind:'corrosion',source:c.source,defenseReduction:s.armor,duration:s.armorTime});
}

function strike(b,c,t,power,feedback='spikeSkill'){
 if(power<=EPS)return;
 b.hit(t,c.base*power,{source:c.source,sourceTeam:c.team,shieldFace:'top',damageMode:'fixed',feedback});
}

export function recordSpikeReflection(b,u,source,amount){
 const c=u.skill;
 if(c?.kind!==SPIKEROCK||c.star!==3||amount<=EPS||c.index>=2)return;
 const s=spikeSpec(c);
 const attacker=b.units.find(t=>t.id===source&&t.team!==c.team&&t.hp>0&&inRange(c,s,t));
 if(!attacker)return;
 const reflected=Math.min(amount*s.reflect,c.base*s.reflectLimit-(c.reflected[source]??0)-(c.pending[source]??0));
 if(reflected>EPS)c.pending[source]=(c.pending[source]??0)+reflected;
}

function reflect(b,c,s){
 for(const [id,amount] of Object.entries(c.pending)){
  delete c.pending[id];
  const target=b.units.find(t=>t.id===Number(id)&&t.team!==c.team&&t.hp>0);
  if(!target||!c.base||!inRange(c,s,target))continue;
  applyArmor(b,c,s,target);
  c.reflected[id]=(c.reflected[id]??0)+amount;
  strike(b,c,target,amount/c.base,'spikeCounter');
  emit(b,c,'spikeReflect',{targets:[markOf(target)]});
 }
}

function spread(b,c,s,candidates,age){
 while(c.spread<s.spread.length&&age+EPS>=s.spread[c.spread]){
  const prior=b.units.filter(t=>t.hp>0&&c.infected.includes(t.id));
  const gap=(a,d)=>Math.hypot(a.x-d.x,laneZ(a.lane)-laneZ(d.lane));
  const roots=c.spread===0?candidates.slice().sort((a,d)=>gap(c,a)-gap(c,d)).slice(0,s.seeds):
   candidates.filter(t=>!c.infected.includes(t.id)&&prior.some(p=>gap(p,t)<=s.spreadDistance));
  c.spread++;
  for(const target of roots){
   const parent=prior.filter(t=>gap(t,target)<=s.spreadDistance).sort((a,d)=>gap(a,target)-gap(d,target))[0];
   if(parent)c.links.push({from:markOf(parent),to:markOf(target),at:age});
   c.infected.push(target.id);
   applyArmor(b,c,s,target);
   b.applyStatus(target,{kind:'slow',source:c.source,duration:c.end-b.time+s.bleed,speedFactor:1-s.slow});
  }
  if(roots.length)emit(b,c,'spikeInfect',{targets:roots.map(markOf),from:prior.map(markOf)});
 }
}

function stepStrikes(b,u,c,s,age){
 if(c.reflected)reflect(b,c,s);
 if(c.infected)spread(b,c,s,targets(b,c,s),age);
 while(c.index<s.hits.length&&age+EPS>=s.hits[c.index]){
  const index=c.index++,last=c.index===s.hits.length;
  const victims=targets(b,c,s).filter(t=>!c.infected||c.infected.includes(t.id));
  emit(b,c,'spikeHit',{index,targets:victims.map(markOf)});
  for(const t of victims){
   applyArmor(b,c,s,t);
   if(s.bind&&index===(c.star===4?2:0))b.applyStatus(t,{kind:'bind',source:c.source,duration:s.bind,feedback:'thornBind'});
   if(s.stun&&last)b.applyStatus(t,{kind:'stun',source:c.source,duration:s.stun});
   const reflected=last&&c.base?(c.reflected?.[t.id]??0)/c.base:0;
   strike(b,c,t,s.power[index]-reflected);
   if(t.hp>0)b.applySkillStatus(u,t,false);
   if(s.bleed&&last)b.applyStatus(t,{kind:'bleed',source:c.source,duration:s.bleed,
    damagePerSecond:c.base*s.bleedPower/s.bleed,echo:false,fixedDps:true,feedback:'spikeSkill'});
  }
 }
}

function stepVerdict(b,c,s,age){
 if(c.resolved)return;
 anchorFinale(b,c);
 while(c.index<s.reactions.length&&age+EPS>=s.reactions[c.index]){
  c.index++;
  emit(b,c,'spikeLockHit',{targets:c.targets});
 }
 if(age+EPS<s.verdict)return;
 c.resolved=true;
 emit(b,c,'spikeVerdict',{targets:c.targets});
 releaseFinale(b,c,{feedback:s.mark});
}

export function stepSpikeSkill(b,u){
 const c=u.skill;
 if(!SPIKE_PLANTS.includes(c?.kind))return;
 if(u.hp<=0||u.team!==c.team||u.abilityId!==c.kind||!b.canAttack(u)||isAirborne(u,b.time)||u.grabbedBy||u.vineSwallow){
  cancelSpikeSkill(b,u);
  return;
 }
 const s=spikeSpec(c),age=b.time-c.start;
 const beats=c.star===5?[...s.phases,s.strike-.3].sort((a,d)=>a-d):s.phases??[];
 while(c.stage<beats.length&&age+EPS>=beats[c.stage]){
  const beat=beats[c.stage++];
  emit(b,c,'spikeBeat',{beat,hold:c.star===5&&beat===s.strike-.3,clash:c.star===5&&beat===s.strike});
 }
 if(c.star===5)stepVerdict(b,c,s,age);
 else stepStrikes(b,u,c,s,age);
 if(u.skill!==c||age+EPS<s.duration)return;
 u.skill=null;
 if(c.star===5){
  if(s.barrier)ward(b,u,s);
  else b.applyStatus(u,{kind:'frenzy',source:u.id,duration:s.buffTime,attackRate:s.attackHaste,feedback:'thornHaste'});
 }
}

export function configureSpikeTargets(b,u){
 const s=SPIKE_STARS[u.abilityId][u.star-1];
 b.units=[u];
 b.lab.resetAt=b.time+s.duration+3.4;
 b.lab.respawnAt=b.lab.resetAt;
 u.spikeReadyAt=b.time+.18;
 u.cooldown=0;
 u.hp=u.maxHp;
 const slots=u.star===5?Array.from({length:RULES.lanes*2},(_,i)=>{
  const lane=i%RULES.lanes;
  return [lane,i<RULES.lanes?1+lane%3:4+(lane+1)%3];
 }):
  u.star>=3?[[u.lane,2],[u.lane,4],[u.lane,0],[u.lane-1,2],[u.lane-1,3],[u.lane+1,1],[u.lane+1,4]]:
  [[u.lane,2],[u.lane,0],...(u.star===2?[[u.lane,4],[u.lane,3]]:[])];
 for(const [lane,col] of slots){
  const team=u.team==='plants'?'zombies':'plants';
  const boss=u.star===5&&lane===u.lane&&col>=4;
  const near=u.abilityId===SPIKEROCK&&u.star===3&&lane===u.lane&&col===2;
  const type=team==='plants'?'pea':boss?'classic-dr-zomboss':near?'classic-newspaper':'normal';
  const t=b.addUnit(team,type,1,lane,col);
  Object.assign(t,{hp:boss?90000:3600,maxHp:boss?90000:3600,speed:0,cooldown:near?0:60});
  if(near){
   u.invulnerable=false;
   t.x=u.x+.64;
   t.col=columnAt(t.x);
   t.damage=145;
   t.abilityId='bite';
  }
 }
}
