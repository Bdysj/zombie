import {RULES,cellX} from './config.js';
import {columnAt,freeBoardCell,laneGap,xGap} from './board-occupancy.js';
import {anchorFinale,judgmentTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {startKnock} from './knock-motion.js';
import {EFFECTS} from './statuses.js';

export const YETI='classic-zombie-yeti';
export const YETI_VERDICT=7.4;
export const YETI_HOLD=YETI_VERDICT-.3;
const EPS=1e-8;
const hit=(at,power,cue,segment)=>({at,power,cue,segment});

export const YETI_STARS=[
 {name:'狂兽碎冰爪',duration:1.2,cooldown:5,reach:3,rows:0,stun:1,slow:.2,slowTime:3,
  phases:[[0,'冰晶覆爪'],[.25,'左爪横扫'],[.55,'右爪上挑'],[.91,'双拳重击']],
  hits:[hit(.28,.5,'left'),hit(.58,.5,'right'),hit(.96,1,'slam')],
  steps:['左爪横扫 50%，右爪上挑 50%，双拳重击 100%。','本行前方 3 格。重击眩晕 1 秒，减速 20%，持续 3 秒。']},
 {name:'冻土暴走',duration:2.2,cooldown:9,reach:4,rows:1,armor:.25,armorTime:4,slow:.4,slowTime:4,boost:{moveRate:.5,time:4},
  phases:[[0,'伏地蓄力'],[.42,'第一段冲撞'],[.96,'折返冲撞'],[1.44,'起跳·肩部砸地']],
  hits:[hit(.62,1,'dash'),hit(1.13,1.2,'dash'),hit(1.89,1.8,'slam')],
  steps:['四足沿弧线冲撞两次，第三次跃起后以肩部砸地。三段为 100%＋120%＋180%。','相邻三行前方 4 格。破甲 25% 和减速 40% 持续 4 秒，自身移速 +50%，持续 4 秒。']},
 {name:'白灾狂化·破冰猎杀',duration:3.2,cooldown:15,reach:4,rows:1,around:true,growth:2.5,armor:.40,armorTime:5,freeze:2,
  damageReduction:.4,damageReductionTime:5,boost:{attack:.5,moveRate:.8,time:5},
  phases:[[0,'捶胸·冰甲生长'],[.67,'狂暴扑杀'],[1.76,'冰甲碎裂与重构'],[2.58,'终结重踏']],
  hits:[hit(.88,1,'dash'),hit(1.24,1,'left'),hit(1.61,1,'shoulder'),hit(1.89,1,'fracture'),hit(2.22,1,'fracture'),hit(2.80,2,'slam')],
  steps:['狂暴膨胀至 2.5 倍。扑杀共 300%，剥离冰甲共 200%，终结重踏 200%。','相邻三行、前后各 4 格。破甲 40% 持续 5 秒，终结冰冻 2 秒。','自身攻 +50%、移速 +80%、减伤 40%，持续 5 秒。']},
 {name:'极地暴君·冰川破城',duration:5.2,cooldown:25,reach:Infinity,rows:1,arenaBand:true,growth:5,armor:.70,armorTime:6,freeze:3,
  boost:{attack:1,moveRate:1.2,time:6},barrier:.8,barrierTime:8,
  phases:[[0,'暴君变异'],[.8,'暴君冲锋·冰原犁地'],[1.8,'拔山裂冰·冰川巨斧'],[3,'冰霜烈焰·狂暴失控'],[4.1,'暴君断层·冰川贯击']],
  hits:[hit(1.08,1.5,'dash'),hit(1.57,1.5,'dash'),hit(2.38,1.3,'axe'),hit(2.62,1.3,'axe'),hit(2.87,1.4,'axe'),
   hit(3.26,.5,'left'),hit(3.49,.5,'shoulder'),hit(3.73,.5,'right'),hit(3.98,.5,'dash'),hit(4.84,3,'slam')],
  steps:['冰川重甲成长至 5 倍。冲锋 300%，三次挥斧 400%，狂暴连击 200%，终结贯击 300%。','相邻三条完整行道。破甲 70% 持续 6 秒，终结冰冻 3 秒。','收招后攻击 +100%、移速 +120% 持续 6 秒，获得 80% 最大生命值的冰川护甲，持续 8 秒。']},
 {name:'冰河末日·苍穹撕裂者',duration:8.8,cooldown:60,reach:Infinity,rows:4,growth:[4,12,32],verdict:YETI_VERDICT,
  phaseCaps:[.2,.3,.5],referencePower:20,boost:{attack:2,attackRate:1.5,moveRate:1.5,time:8},barrier:1.5,barrierTime:10,
  phases:[[0,'极地心脏·灾厄觉醒'],[.8,'第一重进化·冰甲狂兽'],[1.8,'冰河断界·极地世界撕开'],
   [3,'第二重进化·冰川毁灭者'],[4.2,'冰川武装·天地狂暴'],[5.4,'第三重进化·苍穹灾厄形态'],
   [6.5,'冰河末日·天地撕裂'],[7.6,'灾厄退化']],
  hits:[hit(1.26,.2,'dash',0),hit(3.41,.1,'grasp',1),hit(3.75,.1,'breath',1),hit(4.06,.1,'slam',1),
   hit(4.57,.125,'blade',2),hit(4.81,.125,'blade',2),hit(5.00,.125,'blade',2),hit(5.32,.125,'cross',2)],
  steps:['本体连续进化至 4、12、32 倍。撕开冰原，冰山重组为双刃，最终拔起断层并交叉撕裂苍穹。','前期命中按阶段封顶为 20%＋30%＋50%。只锁定开场植物，最低保留 1 点生命。','第 7.4 秒补足参考伤害并绝对处决，包括首领。','收招后获得 150% 最大生命值冰川护甲（10 秒），攻击 +200%、攻速与移速 +150%（8 秒）。']}
];

export function yetiInfo(star){
 const s=YETI_STARS[star-1];
 return {name:s.name,timing:'演出 '+s.duration+' 秒 · 冷却 '+s.cooldown+' 秒',steps:s.steps,
  note:'受伤后仍会触发一次原有后撤。冰甲和冰川演出物件独立于种植格。'};
}
export function yetiPhase(cast,time){
 const s=YETI_STARS[cast.star-1];
 return s.phases.findLast(([at])=>time-cast.start+EPS>=at)?.[1]??s.name;
}
const mark=u=>({id:u.id,x:u.x,lane:u.lane});
function emit(b,type,c,extra={}){b.emit(type,{id:c.source,castId:c.id,star:c.star,x:c.x,lane:c.lane,direction:c.direction,...extra});}
function inRange(c,t,s){
 const forward=(t.x-c.x)*c.direction;
 return laneGap({lane:c.center},t)<=s.rows&&(s.reach===Infinity||((s.around||forward>=-EPS)&&xGap(t,c)<=s.reach*RULES.cell+EPS));
}
function targets(b,u,c,s,melee=false){
 return b.targets(b.attackContext(u,melee)).filter(t=>t.kind&&!t.grabbedBy&&inRange(c,t,s));
}
function retreat(b,u){
 if(u.yetiUsedRetreat||u.hp>u.maxHp*.5||!b.canMove(u)||b.blocksMobility(u))return false;
 const candidates=[{lane:Math.round(u.lane),col:columnAt(u.x)-u.direction},
  {lane:Math.round(u.lane)-1,col:columnAt(u.x)-u.direction},{lane:Math.round(u.lane)+1,col:columnAt(u.x)-u.direction}];
 const cell=candidates.find(x=>freeBoardCell(b,u,x));
 if(!cell)return false;
 u.yetiUsedRetreat=true;
 b.beginAbility(u);u.cooldown=u.interval;
 startKnock(b,u,u,cell,{kind:'almanacRetreat',duration:.35,airborne:false});
 b.emit('attack',{id:u.id,kind:YETI,x:u.x,lane:u.lane});
 return true;
}
function begin(b,u,c,s,found){
 const ordered=found.slice().sort((a,z)=>laneGap(u,a)-laneGap(u,z)||xGap(u,a)-xGap(u,z)||a.id-z.id);
 Object.assign(c,{id:b.nextId++,source:u.id,team:u.team,star:u.star,start:b.time,end:b.time+s.duration,hit:0,stage:0,
  targets:ordered.map(mark),baseDamage:u.damage,realDamage:{},phaseDamage:[{},{},{}]});
 u.yetiCast=c;u.mode='idle';
 if(u.star===5){
  c.rite={id:c.id,source:u.id,team:u.team,mark:'yetiVerdict',minimumHealth:true,lockStatus:'yetiLock'};
  lockFinale(b,c.rite,ordered,s.duration);
 }
 b.beginAbility(u);
 if(s.damageReduction)b.applyStatus(u,EFFECTS.damageReduction(s.damageReductionTime,{source:c.id,reduction:s.damageReduction,feedback:'yetiHide'}));
 b.emit('attack',{id:u.id,kind:YETI,x:u.x,lane:u.lane,star:u.star});
 emit(b,'yetiStart',c);
}
function finish(b,u,cancelled){
 const c=u.yetiCast;if(!c)return;
 delete u.yetiCast;const s=YETI_STARS[c.star-1];
 u.yetiReadyAt=b.time+s.cooldown;
 if(c.rite&&!c.executed)releaseFinale(b,c.rite);
 if(!cancelled&&u.hp>0){
  if(s.barrier)b.applyStatus(u,EFFECTS.barrier(s.barrierTime,{source:c.id,capacity:u.maxHp*s.barrier,feedback:'yetiArmor'}));
  if(s.boost){
   const {time,attack=0,attackRate=0,moveRate}=s.boost;
   b.applyStatus(u,EFFECTS.frenzy(time,{source:u.id,attackBonus:u.damage*attack,attackRate,moveRate,frenzyStyle:'glacier'}));
  }
 }
 u.mode='idle';emit(b,'yetiEnd',c,{cancelled});
}
export const cancelYeti=(b,u)=>finish(b,u,true);

function reached(c,t,hit){
 const dx=(t.x-c.x)*c.direction,row=laneGap({lane:c.center},t);
 if(hit.segment===0)return row<=1&&dx>=-EPS&&dx<=RULES.cell*4+EPS;
 if(hit.segment===1)return row<=2&&Math.abs(t.x-c.stageX)<=RULES.cell*4;
 return true;
}
function impact(b,u,c,s,i){
 const hit=s.hits[i],last=i===s.hits.length-1;
 const locked=c.rite&&!c.executed;
 const candidates=locked?b.targets(b.attackContext(u)).filter(t=>t.finaleLock?.rite===c.rite.id&&reached(c,t,hit)):
  c.rite?[]:targets(b,u,c,s,c.star<=2);
 const statuses=[];
 if(s.armor)statuses.push(EFFECTS.corrosion(s.armorTime,{source:u.id,defenseReduction:s.armor}));
 if(s.slow)statuses.push(EFFECTS.slow(s.slowTime,{speedFactor:1-s.slow}));
 if(last&&s.stun)statuses.push(EFFECTS.stun(s.stun));
 if(last&&s.freeze)statuses.push(EFFECTS.freeze(s.freeze));
 const landed=[];
 for(const t of candidates){
  if(u.yetiCast!==c)break;
  const cap=c.baseDamage*hit.power,ledger=locked?c.phaseDamage[hit.segment]:null;
  const phaseLeft=ledger?c.baseDamage*s.phaseCaps[hit.segment]-(ledger[t.id]??0):Infinity;
  const damage=Math.min(cap,phaseLeft);
  if(damage<=EPS)continue;
  const before=t.hp;
  b.strike(u,t,damage,{statuses,echo:false,critical:false,damageCap:damage,feedback:'yetiSkill'});
  const actual=Math.max(0,before-t.hp);
  if(ledger){
   ledger[t.id]=(ledger[t.id]??0)+actual;
   c.realDamage[t.id]=(c.realDamage[t.id]??0)+actual;
  }
  if(actual>EPS)landed.push(mark(t));
 }
 emit(b,'yetiImpact',c,{index:i,age:hit.at,cue:hit.cue,targets:landed});
}
export function checkYetiCast(b,u){
 const c=u.yetiCast;if(!c)return false;
 if(u.hp<=0||u.type!==YETI||u.team!==c.team||u.star!==c.star||![YETI,'almanac-zombie'].includes(u.abilityId)||
  !b.canAttack(u)||!b.canMove(u)||b.blocksMobility(u)||b.attackContext(u).blindOrigin||u.grabbedBy||u.jackRetreat){
  cancelYeti(b,u);return true;
 }
 const age=b.time-c.start,s=YETI_STARS[c.star-1];
 while(s.phases[c.stage+1]?.[0]<=age+EPS)emit(b,'yetiStage',c,{index:++c.stage});
 if(c.rite&&!c.executed)anchorFinale(b,c.rite);
 while(u.yetiCast===c&&s.hits[c.hit]?.at<=age+EPS)impact(b,u,c,s,c.hit++);
 if(u.yetiCast!==c)return true;
 if(c.rite&&!c.executed&&age+EPS>=s.verdict){
  c.executed=true;
  const referenceDamage=c.baseDamage*s.referencePower;
  const targets=c.rite.targets.map(mark=>{
   const target=b.units.find(unit=>unit.id===mark.id),preDamage=c.realDamage[mark.id]??0;
   const remaining=Math.max(0,target?.hp??0);
   const referenceRemaining=Math.max(0,referenceDamage-preDamage);
   return {...mark,preDamage,remainingDamage:remaining,finalDamage:Math.max(remaining,referenceRemaining)};
  });
  emit(b,'yetiVerdict',c,{targets,referenceDamage});
  releaseFinale(b,c.rite,{feedback:'yetiVerdict',floor:mark=>Math.max(0,referenceDamage-(c.realDamage[mark.id]??0))});
 }
 if(b.time+EPS>=c.end)finish(b,u,false);
 return true;
}
export function tickYeti(b,u,dt){
 if(u.yetiCast)return true;
 if(u.hp<=u.maxHp*.5&&retreat(b,u))return true;
 const s=YETI_STARS[u.star-1],attack=b.attackContext(u,true);
 const close=b.targets(attack).filter(t=>laneGap(u,t)===0&&!t.grabbedBy).sort((a,z)=>xGap(u,a)-xGap(u,z)||a.id-z.id)[0];
 u.mode='idle';
 if(b.canAttack(u)&&b.canMove(u)&&!b.blocksMobility(u)&&!attack.blindOrigin&&!(u.yetiReadyAt>b.time+EPS)&&b.time+s.duration<=b.timeLimit+EPS){
  const center=s.arenaBand?Math.max(1,Math.min(RULES.lanes-2,Math.round(u.lane))):u.lane;
  const c={x:u.x,lane:u.lane,center,direction:u.direction,stageX:cellX((RULES.cols-1)/2)};
  const found=u.star===5?judgmentTargets(b,u,t=>t.kind):targets(b,u,c,s);
  if(found.length){begin(b,u,c,s,found);return true;}
 }
 if(close&&xGap(u,close)<=u.range){
  u.direction=Math.sign(close.x-u.x)||u.direction;u.mode='bite';
  if(u.cooldown<=EPS&&b.canBasicAttack(u)){
   u.cooldown=u.interval;u.reserveActionAt=b.time;
   b.beginAbility(u);b.emit('attack',{id:u.id,kind:YETI,x:u.x,lane:u.lane});b.basicStrike(u,close,b.damage(u));
  }
 }else if(close&&b.canMove(u))b.walkToward(u,close,dt);
 return true;
}
export function configureYetiTargets(b,u){
 const s=YETI_STARS[u.star-1];b.lab.respawnAt=b.lab.resetAt=b.time+s.duration+s.cooldown+.4;
 u.yetiReadyAt=0;u.yetiUsedRetreat=false;delete u.yetiCast;
 const spots=[[[4,4],[4,3]],[[3,3],[4,4],[5,3],[4,2]],[[3,1],[4,3],[5,1],[4,6],[2,3],[6,3]],
  [[2,1],[3,3],[4,1],[4,6],[5,3],[6,5]],[[0,1],[1,4],[2,2],[3,4],[4,1],[4,4],[5,2],[6,5],[7,3],[8,1]]][u.star-1];
 for(const [i,[lane,col]] of spots.entries()){
  const t=b.addUnit('plants',['nut','pea','frost','classic-repeater'][i%4],1,lane,col);
  Object.assign(t,{hp:3400,maxHp:3400,speed:0,damage:0,range:0,abilityId:'bite'});
 }
}
