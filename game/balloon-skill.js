import {RULES} from './config.js';
import {laneGap,setCell,xGap} from './board-occupancy.js';
import {anchorFinale,judgmentTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {EFFECTS} from './statuses.js';

export const BALLOON='classic-balloon-zombie';
export const BALLOON_VERDICT=6.8;
const EPS=1e-8;
const TRAPS=new Set(['classic-potato-mine','classic-spikeweed','classic-spikerock']);
const JOLTS=[2.6,3.05,3.46,3.86,4.25,4.68,5.17,5.63,6.13,6.45];
export const BALLOON_STARS=[
 {name:'高空气压弹',duration:1,cooldown:5,haste:.2,hasteTime:3,rows:0,reach:3,
  phases:[[0,'充气升空'],[.19,'三发压缩空气弹'],[.71,'弹道泄压']],
  hits:[[.46,2/3],[.64,2/3],[.82,2/3]],
  steps:['气球膨胀并升空，三发弧形气压弹轰击本行前方 3 格，合计 200% 基础伤害。']},
 {name:'弹性空袭',duration:2,cooldown:9,haste:.4,hasteTime:4,rows:1,reach:4,stun:1,
  phases:[[0,'六色气球盘旋'],[.66,'抛甩与回弹'],[1.39,'连环爆裂']],
  hits:Array.from({length:6},(_,i)=>[1.04+i*.145,4/6]),
  steps:['六颗气球绕两圈后沿波浪轨迹飞出，挤压、回弹并接连爆裂。覆盖相邻三行前 4 格，合计 400% 伤害并眩晕 1 秒。']},
 {name:'浮力逆转',duration:3,cooldown:15,haste:.6,hasteTime:5,rows:1,reach:5,lift:2,attackSlow:.4,attackSlowTime:5,
  phases:[[0,'八重浮力气泡'],[.63,'浮升与压缩'],[2.16,'浮力反转'],[2.65,'同步坠落']],
  hits:[[.63,3],[2.65,4]],
  steps:['相邻三行前 5 格的植物被气泡托起 2 秒，压缩造成 300% 伤害，坠落爆裂追加 400%。攻速降低 40%，持续 5 秒。']},
 {name:'天空马戏团·飓风飞行舰队',duration:4.5,cooldown:25,haste:1,hasteTime:6,rows:1,reach:Infinity,lift:3,armor:.5,
  phases:[[0,'空中舰队生成'],[.8,'舰队交叉俯冲'],[2,'三重气旋汇合'],[3.5,'高空泄压·舰队坠落']],
  hits:[[1.30,4],[2.81,4.5],[3.78,3.5]],
  steps:['十二颗热气球与六艘飞艇生成并交叉俯冲，造成 400% 伤害。','舰队织成三重气旋并汇合，造成 450% 伤害。高空泄压造成 350% 伤害。','覆盖相邻三条完整行道，浮空 3 秒并破甲 50%。']},
 {name:'苍穹禁域·大气层崩解',duration:8,cooldown:60,haste:1.5,hasteTime:8,
  phases:[[0,'无限浮力觉醒'],[1,'天空神国·悬浮城市降临'],[2.5,'苍穹暴走·万物升空'],[4,'大气压缩·天空收束'],
   [5.2,'临界浮力·苍穹静默'],[6,'苍穹破裂·绝对气压湮灭'],[7,'漏气返航']],
  steps:['释放时锁定全场现存植物，处决前最低保留 1 生命。','空岛、飞艇和气象塔随浮力升起，风暴反转并收束为大气穹顶。','天空静止后连锁崩解。第 6.8 秒压力墙落地，无视护盾、护甲和减伤，处决全部锁定目标，包括 Boss。','本体在漏气气球带动下翻滚返航。']}
];

export function balloonInfo(star){
 const s=BALLOON_STARS[star-1];
 return {name:s.name,timing:`演出 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps:s.steps,
  note:`收招后移速 +${Math.round(s.haste*100)}%，持续 ${s.hasteTime} 秒。原始气球可被仙人掌击破。`};
}

export function balloonPhase(cast,time){
 return BALLOON_STARS[cast.star-1].phases.findLast(([at])=>time-cast.start+EPS>=at)?.[1];
}

function emit(b,type,cast,extra={}){
 b.emit(type,{id:cast.source,castId:cast.id,star:cast.star,x:cast.x,lane:cast.lane,...extra});
}

function marks(targets){return targets.map(({id,x,lane})=>({id,x,lane}));}

function inRange(cast,target,s){
 if(laneGap({lane:cast.center},target)>s.rows)return false;
 if(s.reach===Infinity)return true;
 return (target.x-cast.x)*cast.direction>=-EPS&&xGap(target,cast)<=s.reach*RULES.cell+EPS;
}

function skillTargets(b,u,cast,s){
 return b.targets(b.attackContext(u)).filter(t=>t.kind&&!t.grabbedBy&&inRange(cast,t,s));
}

function finish(b,u,cancelled){
 const cast=u.balloonCast;
 if(!cast)return;
 delete u.balloonCast;
 const spec=BALLOON_STARS[cast.star-1];
 u.balloonReadyAt=b.time+spec.cooldown;
 if(cast.rite&&!cast.executed)releaseFinale(b,cast.rite);
 if(!cancelled&&u.hp>0)b.applyStatus(u,EFFECTS.moveHaste(spec.hasteTime,{source:u.id,moveRate:spec.haste}));
 u.mode='idle';
 emit(b,'balloonEnd',cast,{cancelled});
}

export function cancelBalloon(b,u){finish(b,u,true);}

export function popOriginalBalloon(b,u){
 if(u.type!==BALLOON||!u.almanacFlying)return;
 u.almanacFlying=false;
 u.balloonPopped=true;
 cancelBalloon(b,u);
 b.emit('balloonPop',{id:u.id,x:u.x,lane:u.lane});
}

function start(b,u,cast,targets,s){
 const ordered=targets.slice().sort((a,c)=>laneGap(u,a)-laneGap(u,c)||xGap(u,a)-xGap(u,c)||a.id-c.id);
 Object.assign(cast,{id:b.nextId++,source:u.id,team:u.team,star:u.star,start:b.time,end:b.time+s.duration,
  stage:0,hit:0,jolt:0,targets:marks(ordered)});
 u.balloonCast=cast;
 u.mode='idle';
 if(u.star===5){
  cast.rite={id:cast.id,source:u.id,team:u.team,mark:'balloonVerdict',minimumHealth:true,lockStatus:'balloonLock'};
  lockFinale(b,cast.rite,ordered,s.duration);
 }
 b.beginAbility(u);
 b.emit('attack',{id:u.id,kind:BALLOON,x:u.x,lane:u.lane,star:u.star});
 emit(b,'balloonStart',cast);
}

function impact(b,u,cast,s,index){
 const [at,multiplier]=s.hits[index];
 const last=index===s.hits.length-1;
 const targets=skillTargets(b,u,cast,s);
 const statuses=[];
 if(!index&&s.lift)cast.liftTargets=marks(targets);
 if(!index&&s.lift)statuses.push(EFFECTS.buoyancy(s.lift,{feedback:'balloonBuoyancy'}));
 if(!index&&s.attackSlow)statuses.push(EFFECTS.attackSlow(s.attackSlowTime,{attackRate:s.attackSlow}));
 if(last&&s.stun)statuses.push(EFFECTS.stun(s.stun));
 const damage=b.damage(u)*multiplier;
 for(const target of targets){
  if(s.armor)b.applyStatus(target,EFFECTS.corrosion(s.lift,{source:u.id,defenseReduction:s.armor}));
  b.hit(target,damage,{source:u.id,sourceTeam:u.team,shieldFace:'top',damageCap:damage,critical:false,statuses});
  if(target.hp>0)b.applySkillStatus(u,target,false);
 }
 emit(b,'balloonImpact',cast,{index,age:at,targets:marks(targets)});
}

export function checkBalloonCast(b,u){
 const cast=u.balloonCast;
 if(!cast)return;
 if(u.hp<=0||u.type!==BALLOON||u.team!==cast.team||u.star!==cast.star||
    ![BALLOON,'almanac-zombie'].includes(u.abilityId)||!b.canAttack(u)||b.blocksMobility(u)||
    b.attackContext(u).blindOrigin||u.grabbedBy||u.jackRetreat){
  cancelBalloon(b,u);
  return;
 }
 const age=b.time-cast.start,s=BALLOON_STARS[cast.star-1];
 while(s.phases[cast.stage+1]?.[0]<=age+EPS)emit(b,'balloonStage',cast,{index:++cast.stage});
 if(cast.rite&&!cast.executed){
  anchorFinale(b,cast.rite);
  while(JOLTS[cast.jolt]<=age+EPS)emit(b,'balloonJolt',cast,{index:cast.jolt++,targets:cast.rite.targets});
  if(age+EPS>=BALLOON_VERDICT){
   cast.executed=true;
   emit(b,'balloonVerdict',cast,{targets:cast.rite.targets});
   releaseFinale(b,cast.rite,{feedback:'balloonVerdict'});
  }
 }
 while(u.balloonCast===cast&&s.hits?.[cast.hit]?.[0]<=age+EPS)impact(b,u,cast,s,cast.hit++);
 if(u.balloonCast===cast&&b.time+EPS>=cast.end)finish(b,u,false);
}

export function tickBalloon(b,u,dt){
 if(u.balloonCast)return;
 const attack=b.attackContext(u),s=BALLOON_STARS[u.star-1];
 const center=u.star===4?Math.max(1,Math.min(RULES.lanes-2,Math.round(u.lane))):u.lane;
 const cast={x:u.x,lane:u.lane,center,direction:u.direction};
 if(!attack.blindOrigin&&b.canMove(u)&&!b.blocksMobility(u)&&b.time+s.duration<=b.timeLimit+EPS&&
    !(u.balloonReadyAt>b.time+EPS)){
  const targets=s.hits?skillTargets(b,u,cast,s):judgmentTargets(b,u,t=>t.kind);
  if(targets.length){start(b,u,cast,targets,s);return;}
 }
 u.mode='idle';
 const target=b.targets(attack).filter(t=>laneGap(u,t)===0&&!t.grabbedBy&&(!u.almanacFlying||!TRAPS.has(t.kind)))
  .sort((a,c)=>xGap(u,a)-xGap(u,c)||a.id-c.id)[0];
 if(!target)return;
 if(u.almanacFlying&&xGap(u,target)<=.9)u.almanacFlying=false;
 if(xGap(u,target)<=u.range&&u.cooldown<=EPS&&b.canBasicAttack(u)){
  u.direction=Math.sign(target.x-u.x)||u.direction;
  u.mode='bite';
  u.cooldown=u.interval;
  u.reserveActionAt=b.time;
  b.beginAbility(u);
  b.emit('attack',{id:u.id,kind:BALLOON,x:u.x,lane:u.lane});
  b.basicStrike(u,target,b.damage(u));
 }else if(b.canMove(u))b.walkToward(u,target,dt);
}

export function configureBalloonTargets(b,u){
 setCell(u,4,6);
 u.direction=-1;
 u.balloonReadyAt=0;
 const spec=BALLOON_STARS[u.star-1];
 b.lab.respawnAt=b.lab.resetAt=b.time+spec.duration+spec.cooldown+.35;
 const spots=[
  [[4,4],[4,3]],[[3,4],[4,4],[5,4],[3,2],[4,2],[5,2]],
  [[3,3],[3,1],[4,4],[4,2],[4,1],[5,4],[5,2],[5,1]],
  [[3,1],[3,4],[4,0],[4,2],[4,4],[5,1],[5,3]],
  [[0,1],[1,4],[2,3],[2,0],[3,2],[4,1],[4,4],[5,3],[6,1],[7,4],[8,2]]
 ][u.star-1];
 for(const [i,[lane,col]] of spots.entries()){
  const target=b.addUnit('plants',['nut','pea','frost','classic-repeater'][i%4],1,lane,col);
  Object.assign(target,{hp:3600,maxHp:3600,speed:0,damage:0,range:0,abilityId:'bite'});
 }
}
