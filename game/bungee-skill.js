import {RULES,cellX,laneZ} from './config.js';
import {laneGap,xGap,setCell} from './board-occupancy.js';
import {EFFECTS} from './statuses.js';
import {anchorFinale,judgmentTargets,lockFinale,releaseFinale} from './finale-lock.js';

export const BUNGEE='classic-bungee-zombie';
export const BUNGEE_VERDICT=6.8;
const EPS=1e-8;
export const BUNGEE_STARS=[
 {name:'垂直劫掠',duration:1.2,cooldown:5,rows:0,reach:1,bind:1,hits:[[.72,2]],hooks:1,
  phases:[[0,'高空下降'],[.30,'机械抓取'],[.72,'垂直甩击']],
  steps:['从高空下降，用弹性绳索抓取目标并拉起，造成 200% 伤害和 1 秒悬吊禁锢。']},
 {name:'死亡摆荡',duration:2,cooldown:9,rows:1,reach:2,bind:1.5,armor:.2,hits:[[.62,1],[1.34,1.5],[1.72,1.5]],hooks:4,
  phases:[[0,'四索展开'],[.46,'死亡摆荡'],[1.31,'交叉撞击']],
  steps:['四条绳索从不同方向下降，进行弧形摆荡与交叉撞击。合计 400% 伤害，禁锢 1.5 秒并破甲 20%。']},
 {name:'夺命钩索·连环绑架',duration:3,cooldown:15,rows:1,reach:3,bind:2,armor:.35,hits:[[.71,2],[1.56,3],[2.66,2]],hooks:8,
  phases:[[0,'八钩锁定'],[.72,'连环摆荡'],[1.85,'悬索换位'],[2.66,'终结拉升']],
  steps:['八个机械抓钩悬吊目标，绳索交叉换位后同步回收。合计 700% 伤害，禁锢 2 秒并破甲 35%。']},
 {name:'悬空劫狱·机械抓取军团',duration:4.8,cooldown:25,rows:1,reach:Infinity,bind:3,armor:.5,hits:[[1.14,4],[2.72,4],[4.14,4]],hooks:12,
  phases:[[0,'天空吊装平台展开'],[.8,'十二影空袭'],[2,'空中囚笼·交叉运输'],[3.5,'极限回收·万索甩击']],
  steps:['六座悬浮平台与十二条绳索展开，十二个幻影抓取、运输并甩击目标。合计 1200% 伤害，禁锢 3 秒并破甲 50%。']},
 {name:'苍穹劫盗·万物强制回收',duration:8,cooldown:60,rows:99,reach:Infinity,bind:8,armor:1,hits:[[2.75,.2],[4.20,.3],[5.28,.5]],hooks:32,
  phases:[[0,'苍穹锁定'],[.8,'天空劫掠舰降临'],[2.2,'万钩降临·高空突袭'],[3.6,'天空绑架·万物悬吊'],
   [4.8,'无限悬索·苍穹收束'],[5.8,'苍穹劫掠·全域绝对回收'],[7,'盗贼谢幕']],
  steps:['释放时锁定全场现存植物，前期三轮抓取最多造成 100% 基础伤害，始终保留 1 点生命。','巨型劫掠舰、32 个幻影与无限绳索网络将所有植物同步拉向运输门。','第 6.8 秒补足剩余伤害并执行绝对处决，包括 Boss。','绳索回收后本体倒挂谢幕。']}
];

export function bungeeInfo(star){
 const s=BUNGEE_STARS[star-1];
 return {name:s.name,timing:`演出 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps:s.steps,
  note:`抓取装置 ${s.hooks} 组。五星前期真实伤害上限 100%，第 6.8 秒统一回收处决。`};
}
export function bungeePhase(c,time){return BUNGEE_STARS[c.star-1].phases.findLast(([at])=>time-c.start+EPS>=at)?.[1];}
const marks=units=>units.map(({id,x,lane})=>({id,x,lane}));
function emit(b,type,c,extra={}){b.emit(type,{id:c.source,castId:c.id,star:c.star,x:c.x,lane:c.lane,...extra});}
function inRange(c,t,s){return laneGap({lane:c.center},t)<=s.rows&&(s.reach===Infinity||xGap(t,c)<=s.reach*RULES.cell+EPS);}
function targets(b,u,c,s){return b.targets(b.attackContext(u)).filter(t=>t.kind&&!t.grabbedBy&&inRange(c,t,s));}

function finish(b,u,cancelled){
 const c=u.bungeeCast;if(!c)return;
 delete u.bungeeCast;delete u.reserveActionAt;
 const s=BUNGEE_STARS[c.star-1];u.bungeeReadyAt=b.time+s.cooldown;
 if(c.rite&&!c.executed)releaseFinale(b,c.rite);
 if(!cancelled&&u.hp>0&&!u.invulnerable)b.hit(u,u.hp,{source:u.id,execute:true,vanished:true,feedback:'bungeeEscape'});
 u.mode='idle';emit(b,'bungeeEnd',c,{cancelled});
}
export function cancelBungee(b,u){finish(b,u,true);}

function begin(b,u,c,ts){
 Object.assign(c,{kind:BUNGEE,id:b.nextId++,source:u.id,team:u.team,star:u.star,start:b.time,end:b.time+ts.duration,
   stage:0,hit:0,jolt:0,targets:marks(ts.targets),damageDone:new Map()});
 u.bungeeCast=c;u.reserveActionAt=b.time;u.mode='idle';b.beginAbility(u);
 if(u.star===5){
  c.rite={id:c.id,source:u.id,team:u.team,mark:'bungeeVerdict',minimumHealth:true,lockStatus:'bungeeLock'};
  lockFinale(b,c.rite,ts.targets,ts.duration);
 }
 b.emit('attack',{id:u.id,kind:BUNGEE,x:u.x,lane:u.lane,star:u.star});emit(b,'bungeeStart',c);
}

function impact(b,u,c,s,index){
 const [age,mult]=s.hits[index],final=index===s.hits.length-1;
 const hitTargets=targets(b,u,c,s).filter(t=>c.star!==5||c.targets.some(mark=>mark.id===t.id));
 for(const t of hitTargets){
  const damage=b.damage(u)*mult;
  if(s.armor)b.applyStatus(t,EFFECTS.corrosion(s.bind,{source:u.id,defenseReduction:s.armor}));
  const early=c.star===5&&c.rite;
  const already=c.damageDone.get(t.id)??0;
  const cap=early?b.damage(u):Infinity;
  const dealt=Math.min(damage,Math.max(0,cap-already));
  if(dealt>0){
   b.hit(t,dealt,{source:u.id,sourceTeam:u.team,shieldFace:'top',critical:false,damageCap:dealt,
    status:final?EFFECTS.bind(s.bind):undefined});
   c.damageDone.set(t.id,already+dealt);
  } else b.applyStatus(t,EFFECTS.bind(s.bind,{source:u.id}));
 }
 emit(b,'bungeeImpact',c,{index,age,targets:marks(hitTargets),final});
}

export function checkBungeeCast(b,u){
 const c=u.bungeeCast;if(!c)return;
 if(u.hp<=0||u.type!==BUNGEE||u.team!==c.team||u.star!==c.star||u.abilityId!==BUNGEE||
    !b.canAttack(u)||b.blocksMobility(u)||b.attackContext(u).blindOrigin||u.grabbedBy||u.jackRetreat){cancelBungee(b,u);return;}
 const age=b.time-c.start,s=BUNGEE_STARS[c.star-1];
 while(s.phases[c.stage+1]?.[0]<=age+EPS)emit(b,'bungeeStage',c,{index:++c.stage});
 if(c.rite&&!c.executed){
  anchorFinale(b,c.rite);
  while([2.5,3.1,3.7,4.35,5.02,5.62,6.16,6.5].includes(c.joltAt??-1)===false&&false)break;
  if(age+EPS>=BUNGEE_VERDICT){
   c.executed=true;emit(b,'bungeeVerdict',c,{targets:c.rite.targets});
   releaseFinale(b,c.rite,{feedback:'bungeeVerdict'});
  }
 }
 while(u.bungeeCast===c&&s.hits?.[c.hit]?.[0]<=age+EPS)impact(b,u,c,s,c.hit++);
 if(u.bungeeCast===c&&b.time+EPS>=c.end)finish(b,u,false);
}

export function tickBungee(b,u){
 if(u.bungeeCast)return true;
 const s=BUNGEE_STARS[u.star-1],attack=b.attackContext(u),center=u.star===4?Math.max(1,Math.min(RULES.lanes-2,Math.round(u.lane))):u.lane;
 if(attack.blindOrigin||!b.canMove(u)||b.blocksMobility(u)||b.time+s.duration>b.timeLimit+EPS||u.bungeeReadyAt>b.time+EPS)return false;
 const c={x:u.x,lane:u.lane,center,direction:u.direction};
 const ts={...s,targets:u.star===5?judgmentTargets(b,u,t=>t.kind):targets(b,u,c,s)};
 if(!ts.targets.length)return false;
 begin(b,u,c,ts);return true;
}

export function configureBungeeTargets(b,u){
 setCell(u,4,5);u.direction=-1;u.bungeeReadyAt=0;
 const s=BUNGEE_STARS[u.star-1];b.lab.respawnAt=b.lab.resetAt=b.time+s.duration+s.cooldown+.35;
 const spots=[[[4,3]],[[3,3],[4,3],[5,3]],[[3,2],[3,4],[4,2],[4,4],[5,2],[5,4]],[[2,1],[2,3],[3,2],[4,1],[4,3],[5,2],[6,1],[6,3]],[[0,1],[1,4],[2,2],[3,5],[4,1],[4,4],[5,2],[6,5],[7,3],[8,1]]][u.star-1];
 for(const [i,[lane,col]] of spots.entries()){const t=b.addUnit('plants',['pea','frost','nut','classic-repeater'][i%4],1,lane,col);Object.assign(t,{hp:3600,maxHp:3600,speed:0,damage:0,range:0,abilityId:'bite'});}
}
