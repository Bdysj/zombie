import {RULES,PLANTS,cellX} from './config.js';
import {columnAt,laneDistance,xDistance} from './board-occupancy.js';
import {anchorFinale,lockFinale,releaseFinale} from './finale-lock.js';
import {endCharge} from './charger-zombie-skill.js';

export const PUMPKIN='classic-pumpkin';
export const PUMPKIN_ARMOR='pumpkinArmor',PUMPKIN_VERDICT='pumpkinVerdict';
const EPS=1e-8;

export const PUMPKIN_STARS=[
 {name:'南瓜反震',base:20,duration:1,cooldown:5,shield:.20,after:3,rows:0,cols:1,reflect:.50,
  stages:[{power:2,hits:[.30,.48,.69]}]},
 {name:'南瓜护甲·六瓣飞盾',base:34,duration:2,cooldown:9,shield:.35,after:4,rows:1,cols:1,reflect:.50,stun:1,plates:6,
  stages:[{power:4,hits:[.75,.92,1.10,1.27,1.44,1.62]}]},
 {name:'幽灯守卫',base:52,duration:3,cooldown:15,shield:.50,after:5,rows:1,cols:2,reflect:.60,fear:2,
  armor:.30,armorTime:4,lanterns:12,stages:[{power:7,hits:[1.03,1.40,1.77,2.52]}]},
 {name:'幽夜守护·南瓜魔法城',base:80,duration:4.8,cooldown:25,shield:.75,after:6,rows:1,reflect:.65,fear:3,
  armor:.50,armorTime:5,lanterns:12,coaches:6,guards:6,phases:[.8,2,3.5],
  stages:[{power:4,hits:[1.17,1.45,1.84]},{power:4,hits:[2.31,2.76,3.22]},{power:4,hits:[4.04,4.37]}]},
 {name:'永夜神国·万圣灵魂加冕',base:160,duration:8,cooldown:60,shield:1,after:10,
  lanterns:36,coaches:12,kingScale:25,phases:[.8,2.2,3.8,5,6,7.2],hold:5.7,release:6,verdict:7,
  reactions:[2.43,2.82,3.18,3.61,6.27,6.67]}
].map(spec=>Object.freeze({reflectBudget:.25,...spec}));

const PHASES=[
 ['幽夜灯火','魔法马车·幽灵冲锋','幽灵护甲反击','幽灯盛宴·守护反噬'],
 ['永夜觉醒','万圣神国降临','百鬼巡游·南瓜守护军团','永恒护甲·灵魂反射','万灯归魂·君王加冕','永夜审判·万灯噬魂','万圣守护·永夜退散']
];

export const pumpkinSpec=c=>PUMPKIN_STARS[c.star-1];
export const isPumpkin=u=>(u?.kind??u?.type)===PUMPKIN;
export const sharesPumpkinCell=(a,b)=>a.team==='plants'&&b.team===a.team&&
 Boolean(PLANTS[a.kind??a.type]&&PLANTS[b.kind??b.type])&&isPumpkin(a)!==isPumpkin(b);
const cellOf=u=>columnAt(u.x);
const settled=u=>Math.abs(u.lane-Math.round(u.lane))<=EPS&&!u.knockFlight&&!u.almanacFlying&&!u.vineSwallow&&!u.grabbedBy;
const sameCell=(a,b)=>a.lane===b.lane&&cellOf(a)===cellOf(b)&&settled(a)&&settled(b);

export function pumpkinCompanion(b,u){
 const slot=plantSlot(u);
 if(u.team!=='plants'||(slot!=='main'&&slot!=='armor')||!settled(u))return null;
 const companion=slot==='main'?'armor':'main';
 return b.units.find(t=>plantSlot(t)===companion&&t.team===u.team&&t.hp>0&&t.rebirthLeft<=0&&sameCell(u,t))??null;
}

export function pumpkinPhase(c,age){
 const s=pumpkinSpec(c);
 return s.phases?PHASES[c.star-4][s.phases.filter(beat=>age>=beat).length]:s.name;
}

export function pumpkinInfo(star,balance){
 const s=PUMPKIN_STARS[star-1],base=Number((balance?.attackValue(s.base)??s.base).toFixed(2));
 const stageDamage=s.stages?.reduce((sum,p)=>sum+p.power,0);
 const detail=[
  '三道回弹冲击覆盖本行前后 1 格。护盾优先赋予同格植物。',
  '六瓣飞盾覆盖中心 3×3 格，最后一次撞击使敌人眩晕 1 秒。',
  '十二盏幽灯守护中心 3×5 格，灵魂冲击使敌人恐慌 2 秒并破甲 30%。',
  '相邻三行依次受到马车、幽灵守卫和火焰洪流攻击。每阶段上限 400%，终结使敌人恐慌 3 秒并破甲 50%。',
  '守护全场植物。南瓜君王在第 7 秒同步吞噬锁定的敌人，包括 Boss。'
 ][star-1];
 return {name:s.name,timing:`持续 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,
  steps:[detail,`前置护盾为最大生命值的 ${s.shield*100}%，剩余容量延续到演出结束后 ${s.after} 秒。`],
  note:stageDamage?`技能攻击力 ${base} · 单体上限 ${stageDamage*100}%，反伤占用同一预算。`:'施放时锁定现存敌人，审判前保留至少 1 点生命。'};
}

const mark=({id,x,lane,col})=>({id,x,lane,col});
const within=(c,s,t)=>laneDistance(t,c.lane)<=s.rows+EPS&&
 (s.cols===undefined||xDistance(t,c.x)<=RULES.cell*s.cols+EPS);
const send=(b,c,type,data={})=>b.emit(type,{id:c.source,cast:c.id,kind:PUMPKIN,star:c.star,x:c.x,lane:c.lane,...data});
const enemies=(b,c,s)=>b.targets(c.attack).filter(t=>!t.invulnerable&&within(c,s,t));

function recipients(b,u,c,s){
 if(c.star===1)return [isPumpkin(u)?pumpkinCompanion(b,u)??u:u];
 const plants=b.units.filter(t=>t.hp>0&&t.team===u.team&&t.kind&&(c.star===5||within(c,s,t)));
 return plants.length?plants:[u];
}

function giveArmor(b,target,c,s){
 const existing=target.statuses.find(effect=>effect.kind==='barrier'&&effect.feedback===PUMPKIN_ARMOR&&effect.until>b.time+EPS);
 const capacity=target.maxHp*s.shield,duration=s.duration+s.after;
 if(existing){
  if(capacity>=existing.capacity)Object.assign(existing,{source:c.source,capacity,maximum:capacity,
   started:b.time,until:b.time+duration,pumpkinCast:c.id});
  return;
 }
 if(b.applyStatus(target,{kind:'barrier',source:c.source,duration,capacity,feedback:PUMPKIN_ARMOR})){
  const armor=target.statuses.find(effect=>effect.kind==='barrier'&&effect.feedback===PUMPKIN_ARMOR&&effect.source===c.source);
  Object.assign(armor,{maximum:capacity,pumpkinCast:c.id});
 }
}

export function startPumpkin(b,u){
 if(u.skill||u.pumpkinReadyAt>b.time+EPS)return;
 const s=PUMPKIN_STARS[u.star-1],attack=b.attackContext(u);
 const c={kind:PUMPKIN,star:u.star,source:u.id,team:u.team,start:b.time,end:b.time+s.duration,x:u.x,lane:u.lane,
  attack,base:b.balance.attackValue(s.base),stage:0,action:0,visual:0,spent:{},pending:{},blocked:0};
 const victims=u.star===5?b.units.filter(t=>t.team!==u.team&&t.hp>0):enemies(b,c,s);
 if(!victims.length||u.star===5&&(attack.blindOrigin||victims.some(t=>t.finaleLock)))return;
 const allies=recipients(b,u,c,s);
 c.id=b.nextId++;
 c.guards=allies.map(mark);
 u.skill=c;
 u.pumpkinReadyAt=b.time+s.cooldown;
 u.classicActionAt=b.time;
 b.beginAbility(u);
 if(u.skill!==c)return;
 for(const t of allies)giveArmor(b,t,c,s);
 if(u.star===5){
  Object.assign(c,{mark:PUMPKIN_VERDICT,minimumHealth:true});
  lockFinale(b,c,victims);
  for(const t of victims){
   b.cancelSkill(t);
   endCharge(b,t);
   b.releaseGrabbed(t);
  }
 }else c.targets=victims.map(mark);
 send(b,c,'pumpkinStart',{targets:c.targets,guards:c.guards});
}

export function cancelPumpkin(b,u){
 const c=u.skill;
 if(c?.kind!==PUMPKIN)return;
 u.skill=null;
 const deadline=b.time+pumpkinSpec(c).after;
 for(const t of b.units){
  const armor=t.statuses?.find(a=>a.pumpkinCast===c.id&&a.feedback===PUMPKIN_ARMOR);
  if(armor)armor.until=Math.min(armor.until,deadline);
 }
 if(c.star===5&&!c.resolved)releaseFinale(b,c);
 send(b,c,'pumpkinCancel');
}

export function pumpkinBlock(b,target,owner,source,sourceTeam,amount,face,feedback){
 if(!(amount>0))return;
 const caster=b.units.find(u=>u.id===owner&&u.hp>0);
 const from=b.units.find(t=>t.id===source);
 const direction=face==='rear'?-(target.direction??1):face==='front'?(target.direction??1):
  Math.sign((from?.x??target.x+.1)-target.x)||1;
 b.emit('pumpkinBlock',{id:target.id,kind:PUMPKIN,owner,x:target.x,lane:target.lane,direction,face,amount});
 const c=caster?.skill;
 if(c?.kind!==PUMPKIN||sourceTeam===c.team)return;
 c.blocked+=amount;
 const s=pumpkinSpec(c),phase=s.stages?.[c.stage];
 if(!phase||!from||from.team===c.team||from.hp<=0||feedback==='pumpkinReflect'||!within(c,s,from))return;
 const charge=Math.min(amount*s.reflect,phase.power*c.base*s.reflectBudget);
 c.pending[from.id]=(c.pending[from.id]??0)+charge;
}

function hit(b,u,c,s,t,amount,feedback,finisher=false){
 if(t.hp<=0)return;
 if(s.armor)b.applyStatus(t,{kind:'corrosion',source:c.source,defenseReduction:s.armor,duration:s.armorTime});
 if(amount>EPS)b.hit(t,amount,{source:c.source,sourceTeam:c.team,shieldFace:'top',damageMode:'fixed',feedback});
 if(t.hp<=0)return;
 b.applySkillStatus(u,t,false);
 if(finisher&&s.stun)b.applyStatus(t,{kind:'stun',source:c.source,duration:s.stun});
 if(finisher&&s.fear)b.applyStatus(t,{kind:'fear',source:c.source,duration:s.fear});
}

function stepPulses(b,u,c,s,age){
 while(c.stage<s.stages.length){
  const stage=s.stages[c.stage],limit=c.base*stage.power,normal=limit/stage.hits.length;
  for(const [id,pending] of Object.entries(c.pending)){
   delete c.pending[id];
   const from=b.units.find(t=>t.id===Number(id)&&t.hp>0&&t.team!==c.team);
   if(!from||!within(c,s,from))continue;
   const spent=c.spent[id]??= {total:0,reflected:0};
   const amount=Math.min(pending,limit-spent.total,limit*s.reflectBudget-spent.reflected);
   if(amount<=EPS)continue;
   spent.total+=amount;spent.reflected+=amount;
   hit(b,u,c,s,from,amount,'pumpkinReflect');
   send(b,c,'pumpkinReflect',{targets:[mark(from)]});
  }
  if(age+EPS<stage.hits[c.action])return;
  const last=c.action===stage.hits.length-1;
  const targets=enemies(b,c,s);
  send(b,c,'pumpkinHit',{stage:c.stage,pulse:c.action,targets:targets.map(mark)});
  for(const t of targets){
   const spent=c.spent[t.id]??= {total:0,reflected:0};
   const amount=Math.max(0,Math.min(last?Infinity:normal,limit-spent.total));
   spent.total+=amount;
   hit(b,u,c,s,t,amount,'pumpkinSkill',last&&c.stage===s.stages.length-1);
  }
  if(u.skill!==c)return;
  if(last){c.stage++;c.action=0;c.spent={};c.pending={};}
  else c.action++;
 }
}

export function stepPumpkin(b,u){
 const c=u.skill;
 if(c?.kind!==PUMPKIN)return;
 if(!b.canAttack(u)||u.hp<=0||u.team!==c.team||u.abilityId!==PUMPKIN||u.knockFlight||u.vineSwallow||u.grabbedBy){
  cancelPumpkin(b,u);
  return;
 }
 const s=pumpkinSpec(c),age=b.time-c.start;
 const beats=c.star===5?[...s.phases,s.hold].sort((a,d)=>a-d):s.phases??[];
 while(c.visual<beats.length&&age+EPS>=beats[c.visual]){
  const beat=beats[c.visual++];
  send(b,c,'pumpkinBeat',{beat,hold:beat===s.hold,release:beat===s.release});
 }
 if(c.star===5&&!c.resolved){
  anchorFinale(b,c);
  while(c.action<s.reactions.length&&age+EPS>=s.reactions[c.action]){
   c.action++;
   send(b,c,'pumpkinHaunt',{targets:c.targets});
  }
  if(age+EPS>=s.verdict){
   c.resolved=true;
   send(b,c,'pumpkinVerdict',{targets:c.targets,guards:c.guards});
   releaseFinale(b,c,{feedback:PUMPKIN_VERDICT});
  }
 }else if(c.star<5)stepPulses(b,u,c,s,age);
 if(u.skill===c&&age+EPS>=s.duration)u.skill=null;
}

export function configurePumpkinTargets(b,u){
 const s=PUMPKIN_STARS[u.star-1];
 b.units=[u];
 u.pumpkinReadyAt=b.time+.20;
 b.lab.resetAt=b.lab.respawnAt=b.time+s.duration+s.after+1.2;
 const other=u.team==='plants'?'zombies':'plants';
 const add=(team,key,lane,col)=>b.addUnit(team,key,1,lane,col);
 const guard=(key,lane,col)=>{
  const t=add(u.team,u.team==='plants'?key:'normal',lane,col);
  Object.assign(t,{abilityId:'bite',cooldown:100,range:0,speed:0,damage:0});
  return t;
 };
 guard('nut',u.lane,u.col);
 if(u.star>=2){
  for(const [d,k,c] of [[-1,'pea',0],[1,'classic-tallnut',2],[0,'classic-sunflower',2],[-1,'classic-chomper',u.star>=3?3:2]]){
   guard(k,u.lane+d,c);
  }
 }
 const slots=u.star===5?Array.from({length:RULES.lanes*2},(_,i)=>[i%RULES.lanes,2+i%3+(i>=RULES.lanes?2:0)]):
  u.star>=3?[[u.lane,2],[u.lane,0],[u.lane-1,2],[u.lane+1,1],[u.lane+1,u.star===4?5:3]]:
  [[u.lane,2],...(u.star===2?[[u.lane-1,2],[u.lane+1,1]]:[])];
 for(const [i,[lane,col]] of slots.entries()){
  const boss=u.star===5&&i===RULES.lanes;
  const t=add(other,other==='zombies'?(boss?'classic-dr-zomboss':'normal'):'pea',lane,col);
  Object.assign(t,{hp:boss?45000:3600,maxHp:boss?45000:3600,speed:0,damage:0,cooldown:100});
  if(i===0&&u.star<5&&u.team==='plants'){
   t.x=cellX(u.col)+.73;t.col=columnAt(t.x);
   t.damage=34;t.cooldown=.55;
  }
 }
}
import {plantSlot} from './plant-layers.js';
