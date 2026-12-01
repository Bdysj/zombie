import {RULES} from './config.js';
import {clampBoardX,laneGap,setCell,xDistance,xGap} from './board-occupancy.js';
import {anchorFinale,judgmentTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {EFFECTS} from './statuses.js';

export const POGO='classic-pogo-zombie';
export const POGO_VERDICT=6.8;
export const POGO_NORMAL_HEIGHT=.92;
const EPS=1e-8;
const JOLTS=[2.38,2.54,2.79,3.05,3.29,3.53,3.88,4.17,4.49,4.82,5.19,5.49,6.21,6.52];
export const POGO_STARS=[
 {name:'弹簧重踏',duration:1,cooldown:5,height:1.5,stun:.5,radius:1,reach:2,
  phases:[[0,'弹簧压缩至三成'],[.24,'瞬间弹射'],[.72,'落地重踏']],
  hits:[[.72,2]],jumps:[[.24,.72,1,0]],
  steps:['压缩至 30% 后弹起，落点周围一格受到 200% 伤害及 0.5 秒眩晕。']},
 {name:'闪电三连跳',duration:2,cooldown:9,height:2,stun:1,haste:.4,hasteTime:4,radius:1,reach:3,
  phases:[[0,'低空突进'],[.53,'旋转一周'],[1.09,'高空重踏']],
  hits:[[.51,1],[1.07,1.3],[1.79,1.7]],jumps:[[.18,.51,.46,0],[.53,1.07,.72,1],[1.09,1.79,1,0]],
  steps:['低空突进、360° 回旋、高空重踏，依次造成 100%、130%、170% 伤害。最后一跳眩晕 1 秒。']},
 {name:'弹力分身·交叉踩踏',duration:3,cooldown:15,height:3,stun:2,armor:.3,haste:.7,hasteTime:5,rows:1,reach:4,
  phases:[[0,'两周翻滚·六影分裂'],[.82,'分身交叉踩踏'],[2.05,'六影换位'],[2.66,'六重震荡']],
  hits:[[.99,1.5],[1.32,1.5],[1.72,1.5],[2.66,2.5]],
  steps:['跃起旋转 720°，六个分身交叉踩踏，共造成 450% 伤害。','六个分身同步坠落造成 250% 伤害。覆盖相邻三行及前后各 4 格，破甲 30%，终结眩晕 2 秒。']},
 {name:'超频弹射·机械弹球乐园',duration:4.5,cooldown:25,height:4,stun:3,armor:.5,haste:1.2,hasteTime:6,rows:1,reach:Infinity,
  phases:[[0,'十二座弹簧平台展开'],[.8,'超频弹跳·无限反弹'],[2.2,'巨型弹球风暴'],[3.5,'机械汇聚·超限重踏']],
  hits:[[1.10,1],[1.37,1],[1.67,1],[2.03,1],[2.66,2],[3.17,2],[4.13,4]],
  steps:['十二座平台、六个挡板与十二道幻影组成弹射场。高频弹射和金属弹球各造成 400% 伤害。','平台汇成巨簧，巨型幻影翻滚 1080° 后携弹球坠地，再造成 400% 伤害。覆盖相邻三条完整行道，破甲 50%，终结眩晕 3 秒。']},
 {name:'重力逆界·无限弹性天灾',duration:7.8,cooldown:60,height:6,haste:2,hasteTime:8,
  phases:[[0,'弹性觉醒'],[1,'天空弹射世界降临'],[2.3,'万影弹射·无限加速'],[3.8,'重力反转·天地弹射'],
   [5,'极限压缩·万物蓄能'],[6,'无限回弹·绝对重力歼灭'],[7,'弹簧归位']],
  steps:['起手锁定全场现存植物，处决前最低保留 1 生命。','三十二个幻影在天空机械城中加速。重力反转后，上下弹射盘将整座城市压入远古巨簧。','静默结束后巨簧回弹。第 6.8 秒重踏无视免伤、护盾及生命值，处决全部锁定植物。','本体连续回弹三次，恢复战斗姿态。']}
];

export function pogoInfo(star){
 const s=POGO_STARS[star-1];
 return {name:s.name,timing:`演出 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps:s.steps,
  note:`演出高度为普通弹跳的 ${s.height} 倍。${s.haste?`收招后移速 +${Math.round(s.haste*100)}%，持续 ${s.hasteTime} 秒。`:''}高坚果阻挡常规越障，磁力菇可夺走原始弹簧。`};
}

export function pogoPhase(c,time){
 return POGO_STARS[c.star-1].phases.findLast(([at])=>time-c.start+EPS>=at)?.[1];
}
export const hasPogoSpring=u=>u.type===POGO&&!u.pogoDisarmed;

export function stripPogoSpring(b,u,magnet){
 if(!hasPogoSpring(u))return false;
 u.pogoDisarmed=true;
 b.emit('pogoDisarmed',{id:u.id,x:u.x,lane:u.lane,receiver:magnet.id,toX:magnet.x,toLane:magnet.lane});
 return true;
}

const marks=units=>units.map(({id,x,lane})=>({id,x,lane}));

function event(b,type,c,extra={}){
 b.emit(type,{id:c.source,castId:c.id,star:c.star,x:c.x,lane:c.lane,...extra});
}

function finish(b,u,cancelled){
 const c=u.pogoCast;
 if(!c)return;
 delete u.pogoCast;
 const s=POGO_STARS[c.star-1];
 u.pogoReadyAt=b.time+s.cooldown;
 if(c.rite&&!c.executed)releaseFinale(b,c.rite);
 if(!cancelled&&s.haste&&u.hp>0)b.applyStatus(u,EFFECTS.moveHaste(s.hasteTime,{source:u.id,moveRate:s.haste}));
 u.mode='idle';
 event(b,'pogoEnd',c,{cancelled});
}
export function cancelPogo(b,u){finish(b,u,true);}

function inArea(c,s,target){
 return laneGap({lane:c.center},target)<=s.rows&&xGap(c,target)<=s.reach*RULES.cell+EPS;
}

function nearLanding(p,s,target){
 const dx=xDistance(target,p.x)/RULES.cell,dz=laneGap(target,p);
 return Math.hypot(dx,dz)<=s.radius+EPS;
}

function landings(u,target,star){
 const x=target.x,lane=target.lane;
 if(star===1)return [{x,lane}];
 return [-.30,-.13,0].map(offset=>({x:clampBoardX(x+u.direction*offset*RULES.cell),lane}));
}

export function tickPogo(b,u){
 if(u.pogoCast)return true;
 const s=POGO_STARS[u.star-1],attack=b.attackContext(u);
 if(attack.blindOrigin||!b.canMove(u)||b.blocksMobility(u)||
    b.time+s.duration>b.timeLimit+EPS||u.pogoReadyAt>b.time+EPS)return false;
 const c={source:u.id,team:u.team,star:u.star,start:b.time,end:b.time+s.duration,
  x:u.x,lane:u.lane,direction:u.direction,stage:0,hit:0,jolt:0,
  center:u.star===4?Math.max(1,Math.min(RULES.lanes-2,Math.round(u.lane))):u.lane};
 const enemies=b.targets(attack).filter(t=>t.kind&&!t.grabbedBy);
 let targets;
 if(u.star<3){
  const main=enemies.filter(t=>laneGap(u,t)===0&&(t.x-u.x)*u.direction>=-EPS&&xGap(u,t)<=s.reach*RULES.cell)
   .sort((a,d)=>xGap(u,a)-xGap(u,d)||a.id-d.id)[0];
  if(!main)return false;
  c.landings=landings(u,main,u.star);
  targets=enemies.filter(t=>c.landings.some(p=>nearLanding(p,s,t)));
 }else targets=u.star===5?judgmentTargets(b,u,t=>t.kind):enemies.filter(t=>inArea(c,s,t));
 if(!targets.length)return false;
 c.id=b.nextId++;c.targets=marks(targets);
 c.focus={x:u.star>=4?0:c.landings?.at(-1).x??u.x,lane:c.center};
 if(u.star===5){
  c.rite={id:c.id,source:u.id,team:u.team,mark:'pogoVerdict',minimumHealth:true,lockStatus:'pogoLock'};
  lockFinale(b,c.rite,targets,s.duration);
 }
 u.pogoCast=c;
 u.mode='idle';
 b.beginAbility(u);
 b.emit('attack',{id:u.id,kind:POGO,x:u.x,lane:u.lane,star:u.star});
 event(b,'pogoStart',c);
 return true;
}

function hit(b,u,c,s,index){
 const [at,power]=s.hits[index];
 const final=index===s.hits.length-1;
 const p=c.landings?.[index]??c.focus;
 const targets=b.targets(b.attackContext(u)).filter(t=>t.kind&&!t.grabbedBy&&
  (c.landings?nearLanding(p,s,t):inArea(c,s,t)));
 const damage=b.damage(u)*power;
 for(const t of targets){
  if(s.armor)b.applyStatus(t,EFFECTS.corrosion(s.stun,{source:u.id,defenseReduction:s.armor}));
  b.hit(t,damage,{source:u.id,sourceTeam:u.team,shieldFace:'top',critical:false,damageCap:damage,
   status:final?EFFECTS.stun(s.stun):undefined});
  if(t.hp>0)b.applySkillStatus(u,t,false);
 }
 event(b,'pogoImpact',c,{index,age:at,x:p.x,lane:p.lane,targets:marks(targets),final});
}

export function checkPogoCast(b,u){
 const c=u.pogoCast;
 if(!c)return;
 if(u.hp<=0||u.team!==c.team||u.star!==c.star||![POGO,'almanac-zombie'].includes(u.abilityId)||
    !b.canAttack(u)||b.blocksMobility(u)||b.attackContext(u).blindOrigin||u.grabbedBy||u.jackRetreat){
  cancelPogo(b,u);return;
 }
 const age=b.time-c.start,s=POGO_STARS[c.star-1];
 while(s.phases[c.stage+1]?.[0]<=age+EPS)event(b,'pogoStage',c,{index:++c.stage});
 if(c.rite&&!c.executed){
  anchorFinale(b,c.rite);
  while(JOLTS[c.jolt]<=age+EPS){
   c.joltAt=JOLTS[c.jolt++];
   event(b,'pogoJolt',c,{targets:c.rite.targets});
  }
  if(age+EPS>=POGO_VERDICT){
   c.executed=true;
   event(b,'pogoVerdict',c,{x:c.focus.x,lane:c.focus.lane,targets:c.rite.targets});
   releaseFinale(b,c.rite,{feedback:'pogoVerdict'});
  }
 }
 while(u.pogoCast===c&&s.hits?.[c.hit]?.[0]<=age+EPS)hit(b,u,c,s,c.hit++);
 if(u.pogoCast===c&&b.time+EPS>=c.end)finish(b,u,false);
}

export function configurePogoTargets(b,u){
 setCell(u,4,u.star>=3?4:5);
 u.direction=-1;
 u.pogoReadyAt=0;
 const s=POGO_STARS[u.star-1];
 b.lab.respawnAt=b.lab.resetAt=b.time+s.duration+s.cooldown+.35;
 const rows=[
  [[4,3],[3,3],[4,2]],[[4,3],[4,2],[3,3],[5,3]],
  [[3,1],[3,4],[4,0],[4,2],[4,5],[5,2],[5,5]],
  [[3,0],[3,2],[3,5],[4,1],[4,3],[4,6],[5,0],[5,4]],
  [[0,1],[1,4],[2,0],[2,3],[3,2],[4,1],[4,5],[5,3],[6,0],[7,4],[8,2]]
 ][u.star-1];
 for(const [i,[lane,col]] of rows.entries()){
  const target=b.addUnit('plants',['nut','pea','frost','classic-repeater'][i%4],1,lane,col);
  Object.assign(target,{hp:3600,maxHp:3600,speed:0,damage:0,range:0,abilityId:'bite'});
 }
}
