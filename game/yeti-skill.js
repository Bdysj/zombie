import {RULES,cellX} from './config.js';
import {columnAt,freeBoardCell,laneGap,xGap} from './board-occupancy.js';
import {anchorFinale,judgmentTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {startKnock} from './knock-motion.js';
import {EFFECTS,statusOf} from './statuses.js';

export const YETI='classic-zombie-yeti';
export const YETI_VERDICT=6.8;
const EPS=1e-8;

export const YETI_STARS=[
 {name:'冰爪裂击',duration:1.2,cooldown:5,reach:2,rows:0,armor:0,armorTime:3,slow:.2,slowTime:3,
  phases:[[0,'冰爪凝晶'],[.22,'左爪横扫'],[.52,'右爪斜斩'],[.92,'双拳重击']],
  hits:[[.24,.5],[.56,.5],[.99,1]],stun:1,
  steps:['双拳覆盖厚重冰甲，连续完成左爪横扫、右爪斜斩和双拳重击。','三段伤害为 50%＋50%＋100%，命中本行前方 2 格，眩晕 1 秒并减速 20%，持续 3 秒。']},
 {name:'滚雪球·冰岩裂变',duration:2.2,cooldown:9,reach:3,rows:1,around:true,armor:0,armorTime:4,slow:.4,slowTime:4,
  phases:[[0,'冰核聚雪'],[.72,'巨型雪球滚动'],[1.42,'八枚雪球裂变'],[1.92,'冰核弹幕']],
  hits:[[.72,2],[1.43,1.2],[1.93,.8]],
  steps:['抓起冰核滚向植物阵地，雪球吸附积雪并膨胀，撞击后裂成八枚沿不同路线弹跳的小雪球。','巨型雪球、裂变雪球和冰核碎裂造成 200%＋120%＋80%，覆盖目标周围 3×3 格并减速 40%，持续 4 秒。']},
 {name:'白色猎影·暴雪追踪',duration:3.2,cooldown:15,reach:4,rows:1,armor:.3,armorTime:4,damageReductionTime:4,
  phases:[[0,'暴雪拟态'],[.55,'六道兽爪轨迹'],[1.12,'白色猎影交替伏击'],[2.72,'终结重踏']],
  hits:[[1.16,4.5],[2.78,2.5]],stun:2,damageReduction:.4,
  steps:['毛发分解为暴雪，六条脚印轨迹延伸，六只雪兽幻影交替扑击并在不同位置重新凝聚。','雪兽追猎 450%，终结重踏 250%，覆盖相邻三行前后各 4 格，冰冻 2 秒并破甲 30%。本体减伤 40%，持续 4 秒。']},
 {name:'冰川猎场·四方围杀',duration:5,cooldown:25,reach:Infinity,rows:1,armor:.5,armorTime:6,barrierTime:6,
  phases:[[0,'冻土复苏'],[.8,'冰封猎兽·破冰复苏'],[1.8,'四方围猎'],[3,'冰川迁移·猎场收缩'],[4,'冰牙合围·极地粉碎']],
  hits:[[2.15,4],[3.40,4],[4.60,4]],stun:3,barrier:.6,
  steps:['六座冰川断层隆起，兽骨化石重组为雪狼、巨熊、猛犸、雪豹、巨鹰和远古雪人。','六只猎兽以独立节奏协同围猎，推动冰川、挑起冰岩并释放冰晶羽毛，三轮攻击合计 1200%。','覆盖相邻三条完整行道，冰冻 3 秒并破甲 50%，本体获得最大生命值 60% 的冰川护甲，持续 6 秒。']},
 {name:'极夜神话·万兽雪葬',duration:8.5,cooldown:60,reach:Infinity,rows:4,haste:1.5,hasteTime:8,barrier:1,barrierTime:10,
  phases:[[0,'白色地平线·永夜开启'],[.8,'远古冰河世界展开'],[2.2,'冰封纪元·万兽复苏'],[3.6,'极光实体化·天幕猎兽'],
   [4.8,'远古雪神·冰川巨躯重构'],[5.8,'冰河逆流·万兽猎杀印记'],[6.5,'冰河终章·万兽雪葬'],[7.3,'雪神归隐·极光余晖']],
  hits:[[2.72,.2],[4.10,.3],[6.06,.5]],phaseCaps:[.2,.3,.5],verdict:7,
  steps:['极地永夜、冰川断层和猎物印记展开，锁定释放时现存植物并将其生命压到最低 1 点。','兽骨释放雪兽，极光实体化为巨狼、冰河巨鲸和极光巨鹰，随后冰川重构四十倍远古雪神。','前期三轮真实命中上限为 20%＋30%＋50%，第 7 秒万兽扑击与雪神重拳同步完成，绝对处决全部锁定植物，包括 Boss。','收招后本体获得攻击力 +150%，持续 8 秒，恢复原始合法战斗位置。']}
];

export function yetiInfo(star){
 const s=YETI_STARS[star-1];
 return {name:s.name,timing:`演出 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps:s.steps,
  note:'保留雪人僵尸负伤后撤。四五星的雪兽、冰川和极光均为临时演出物件。'};
}
export function yetiPhase(cast,time){
 const s=YETI_STARS[cast.star-1];
 return s.phases?.findLast(([at])=>time-cast.start+EPS>=at)?.[1]??s.name;
}
const mark=u=>({id:u.id,x:u.x,lane:u.lane});
function emit(b,type,c,extra={}){b.emit(type,{id:c.source,castId:c.id,star:c.star,x:c.x,lane:c.lane,direction:c.direction,...extra});}
function inRange(c,t,s){
 const forward=(t.x-c.x)*c.direction;
 return laneGap({lane:c.center},t)<=s.rows&&(s.reach===Infinity||((s.around||forward>=-EPS)&&xGap(t,c)<=s.reach*RULES.cell+EPS));
}
function targets(b,u,c,s){
 return b.targets(b.attackContext(u)).filter(t=>t.kind&&!t.grabbedBy&&inRange(c,t,s));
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
  targets:ordered.map(mark),baseDamage:b.damage(u),realDamage:{},phaseDamage:[0,0,0]});
 u.yetiCast=c;u.mode='idle';
 if(u.star===5){
  c.rite={id:c.id,source:u.id,team:u.team,mark:'yetiVerdict',minimumHealth:true,lockStatus:'yetiLock'};
  lockFinale(b,c.rite,ordered,s.duration);
 }
 b.beginAbility(u);
 if(s.damageReduction)b.applyStatus(u,EFFECTS.damageReduction(s.damageReductionTime??4,{source:u.id,reduction:s.damageReduction,feedback:'yetiHide'}));
 b.emit('attack',{id:u.id,kind:YETI,x:u.x,lane:u.lane,star:u.star});
 emit(b,'yetiStart',c);
}
function finish(b,u,cancelled){
 const c=u.yetiCast;if(!c)return;
 delete u.yetiCast;const s=YETI_STARS[c.star-1];
 u.yetiReadyAt=b.time+s.cooldown;
 if(c.rite&&!c.executed)releaseFinale(b,c.rite);
 if(!cancelled&&u.hp>0){
  if(s.barrier)b.applyStatus(u,EFFECTS.barrier(s.barrierTime??10,{source:u.id,capacity:u.maxHp*s.barrier,feedback:'yetiArmor'}));
  if(s.haste)b.applyStatus(u,EFFECTS.frenzy(s.hasteTime,{source:u.id,attackBonus:u.damage*s.haste}));
 }
 u.mode='idle';emit(b,'yetiEnd',c,{cancelled});
}
export const cancelYeti=(b,u)=>finish(b,u,true);
function impact(b,u,c,s,i){
 const [age,ratio]=s.hits[i],last=i===s.hits.length-1;
 const cTargets=b.targets(b.attackContext(u,c.star<=2)).filter(t=>t.kind&&!t.grabbedBy&&
  (c.star===3?c.targets.some(m=>m.id===t.id):inRange(c,t,s)));
 const statuses=[];
 if(s.stun&&last)
  statuses.push(EFFECTS.stun(s.stun));
 if(last&&c.star>=3)statuses.push(EFFECTS.freeze(c.star===3?2:3));
 if(s.slow)statuses.push(EFFECTS.slow(s.slowTime,{speedFactor:1-s.slow}));
 for(const t of cTargets){
  const spent=c.realDamage[t.id]??0;
  const phaseCap=s.phaseCaps?.[i];
  const budget=phaseCap===undefined?Infinity:Math.max(0,c.baseDamage*phaseCap-spent);
  const damage=Math.min(c.star===5?c.baseDamage*ratio:b.damage(u)*ratio,budget);
  if(damage<=EPS)continue;
  if(s.armor)b.applyStatus(t,EFFECTS.corrosion(s.armorTime,{source:u.id,defenseReduction:s.armor}));
  const before=t.hp;
  b.strike(u,t,damage,{statuses,echo:false,critical:false,damageCap:damage});
  if(phaseCap!==undefined){
   const actual=Math.max(0,before-t.hp);
   c.realDamage[t.id]=spent+actual;
   c.phaseDamage[i]=(c.phaseDamage[i]??0)+actual;
  }
 }
 emit(b,'yetiImpact',c,{index:i,age,targets:cTargets.map(mark)});
}
export function checkYetiCast(b,u){
 const c=u.yetiCast;if(!c)return false;
 if(u.hp<=0||u.type!==YETI||u.team!==c.team||u.star!==c.star||![YETI,'almanac-zombie'].includes(u.abilityId)||
  !b.canAttack(u)||!b.canMove(u)||b.blocksMobility(u)||b.attackContext(u).blindOrigin||u.grabbedBy||u.jackRetreat){
  cancelYeti(b,u);return true;
 }
 const age=b.time-c.start,s=YETI_STARS[c.star-1];
 while(s.phases?.[c.stage+1]?.[0]<=age+EPS)emit(b,'yetiStage',c,{index:++c.stage});
 if(c.rite&&!c.executed){
  anchorFinale(b,c.rite);
  if(age+EPS>=YETI_VERDICT){
   c.executed=true;
   const verdictTargets=c.rite.targets.map(mark=>{
    const target=b.units.find(unit=>unit.id===mark.id),remaining=Math.max(0,target?.hp??0),preDamage=c.realDamage[mark.id]??0;
    return {...mark,preDamage,remainingDamage:remaining,overkill:Math.max(0,c.baseDamage*20-preDamage-remaining)};
   });
   emit(b,'yetiVerdict',c,{targets:verdictTargets,referenceDamage:c.baseDamage*20,phaseDamage:c.phaseDamage.slice()});
   releaseFinale(b,c.rite,{feedback:'yetiVerdict'});
  }
 }
 while(u.yetiCast===c&&s.hits?.[c.hit]?.[0]<=age+EPS)impact(b,u,c,s,c.hit++);
 if(u.yetiCast===c&&b.time+EPS>=c.end)finish(b,u,false);
 return true;
}
export function tickYeti(b,u,dt){
 if(u.yetiCast)return true;
 if(u.hp<=u.maxHp*.5&&retreat(b,u))return true;
 const s=YETI_STARS[u.star-1],attack=b.attackContext(u,true),near=b.targets(attack).filter(t=>laneGap(u,t)===0&&!t.grabbedBy);
 const close=near.sort((a,z)=>xGap(u,a)-xGap(u,z)||a.id-z.id)[0];
 u.mode='idle';
 if(!u.yetiPickLost&&!u.yetiUsedRetreat&&close&&xGap(u,close)<=u.range){ /* retreat remains available before the skill */ }
 if(!u.yetiCast&&b.canMove(u)&&!b.blocksMobility(u)&&!(u.yetiReadyAt>b.time+EPS)&&b.time+s.duration<=b.timeLimit+EPS){
  const c={x:u.x,lane:u.lane,center:u.star===4?Math.max(1,Math.min(RULES.lanes-2,Math.round(u.lane))):u.lane,direction:u.direction};
  const found=u.star===5?judgmentTargets(b,u,t=>t.kind):targets(b,u,c,s);
  if(found.length){begin(b,u,c,s,found);return true;}
 }
 if(close&&xGap(u,close)<=u.range&&u.cooldown<=EPS&&b.canBasicAttack(u)){
  u.direction=Math.sign(close.x-u.x)||u.direction;u.mode='bite';u.cooldown=u.interval;u.reserveActionAt=b.time;
  b.beginAbility(u);b.emit('attack',{id:u.id,kind:YETI,x:u.x,lane:u.lane});b.basicStrike(u,close,b.damage(u));
 }else if(close&&b.canMove(u))b.walkToward(u,close,dt);
 return true;
}
export function configureYetiTargets(b,u){
 const s=YETI_STARS[u.star-1];b.lab.respawnAt=b.lab.resetAt=b.time+s.duration+s.cooldown+.4;
 u.yetiReadyAt=0;u.yetiUsedRetreat=false;delete u.yetiCast;
 const spots=[[[4,4],[4,3]],[[3,3],[4,4],[5,3],[4,2]],[[3,1],[4,3],[5,1],[4,5],[2,3],[6,3]],[[2,1],[3,3],[4,1],[4,5],[5,3],[6,5]],[[0,1],[1,4],[2,2],[3,5],[4,1],[4,4],[5,2],[6,5],[7,3],[8,1]]][u.star-1];
 for(const [i,[lane,col]] of spots.entries()){const t=b.addUnit('plants',['nut','pea','frost','classic-repeater'][i%4],1,lane,col);Object.assign(t,{hp:3400,maxHp:3400,speed:0,damage:0,range:0,abilityId:'bite'});}
}
