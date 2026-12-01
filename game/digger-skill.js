import {RULES,cellX} from './config.js';
import {columnAt,freeBoardCell,laneGap,neighboringCells,setCell,xGap} from './board-occupancy.js';
import {anchorFinale,judgmentTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {startKnock} from './knock-motion.js';
import {EFFECTS} from './statuses.js';

export const DIGGER='classic-digger-zombie';
export const DIGGER_VERDICT=6.8;
export const DIGGER_STILL_AT=5.7;
export const DIGGER_EMERGE_TIME=.47;
const EPS=1e-8;
const JOLTS=[2.57,3.12,3.75,4.07,4.43,4.79,5.19,5.57,6.17,6.52,6.72];

export const DIGGER_STARS=[
 {name:'破岩矿镐',duration:1,cooldown:5,rows:0,reach:2,armor:.15,armorTime:4,
  phases:[[0,'举镐蓄力'],[.37,'交叉破岩'],[.72,'收镐']],hits:[[.37,1],[.67,1]],
  steps:['双手举镐后连挥两次，每段造成 100% 伤害。','命中朝向前方 2 格内的目标，破甲 15%。']},
 {name:'地底折返·背袭',duration:2,cooldown:9,rows:0,reach:4,around:true,armor:.30,armorTime:5,stun:1.5,
  phases:[[0,'钻入地底'],[.38,'双向潜行'],[.83,'前后交叉背袭'],[1.38,'幻影返入地底']],
  hits:[[1.02,2],[1.14,2]],
  steps:['两道土脊向目标两侧推进，幻影从前后破土并交叉挥镐，合计 400% 伤害。','覆盖本行前后各 4 格，破甲 30%，眩晕 1.5 秒。本体维持原位与朝向。']},
 {name:'矿灯寻脉·弱点爆破',duration:3,cooldown:15,rows:1,reach:4,around:true,armor:.45,armorTime:4,
  attackSlow:.30,slowTime:4,crystals:12,
  phases:[[0,'矿灯三向扫脉'],[.66,'十二矿脉推进'],[.94,'弱点连续破土'],[2.70,'矿脉碎裂收束']],
  hits:Array.from({length:12},(_,i)=>[.94+i*.16,i===11?1.5:.5]),
  steps:['矿灯从三个方向扫过相邻三行前后各 4 格，十二颗矿石锁定弱点并依次爆破，合计 700%。','破甲 45%，攻击速度降低 30%，持续 4 秒。']},
 {name:'幽轨矿场·重装掘进军团',duration:4.8,cooldown:25,rows:1,reach:Infinity,armor:.65,armorTime:6,stun:3,
  phases:[[0,'地下矿场启动'],[.8,'矿车军团·高速突袭'],[2,'重型挖掘机械'],[3.5,'矿井暴走·万石冲撞']],
  hits:[[1.81,4],[3.05,4],[4.46,4]],
  steps:['六座矿井和三条轨道启动，十二辆钻头矿车、交替挖掘臂及重装列车各造成 400% 伤害。','覆盖相邻三条完整行道，破甲 65%，终结眩晕 3 秒。']},
 {name:'地心禁域·深渊掘世',duration:8,cooldown:60,haste:1.5,hasteTime:8,
  phases:[[0,'地心勘探'],[1,'地下工业帝国降临'],[2.3,'地心巨兽·超重型盾构机'],[3.8,'万脉开采·地下世界重构'],
   [5,'地心抽离·极限矿层失衡'],[6,'深渊掘世·绝对矿层坍塌'],[7,'矿工收工']],
  steps:['释放时锁定全场现存植物。地下禁锢期间至少保留 1 点生命。','工业设施展开，盾构机与五台子掘进机分层开采，最后 0.3 秒机械停转。','采矿竖井在第 6.8 秒同时坍塌，处决全部锁定植物，包括 Boss。','收工后恢复站位与朝向，攻击速度提升 150%，持续 8 秒。']}
];

export function diggerInfo(star){
 const s=DIGGER_STARS[star-1];
 return {name:s.name,timing:`演出 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps:s.steps,
  note:'磁力菇可夺走真实矿镐并阻止绕后。技能演出可使用临时能量矿镐。'};
}

export function diggerPhase(cast,time){
 return DIGGER_STARS[cast.star-1].phases.findLast(([at])=>time-cast.start+EPS>=at)?.[1];
}

function emit(b,type,c,extra={}){
 b.emit(type,{id:c.source,castId:c.id,star:c.star,x:c.x,lane:c.lane,direction:c.direction,...extra});
}
const snapshot=({id,x,lane})=>({id,x,lane});

function digBehind(b,u,target){
 const lane=Math.round(u.lane),targetCol=columnAt(target.x);
 const farthest=u.direction<0?0:RULES.cols-1;
 for(let col=farthest;(col-targetCol)*u.direction>0;col-=u.direction){
  if(!freeBoardCell(b,u,{lane,col}))continue;
  startKnock(b,u,u,{lane,col},{kind:'almanacTunnel',airborne:false,duration:.64});
  if(!u.knockFlight)return false;
  u.almanacUsedRoute=true;
  u.diggerRouteTarget=target.id;
  u.mode='idle';
  b.beginAbility(u);
  u.cooldown=u.interval;
  b.emit('attack',{id:u.id,kind:DIGGER,x:u.x,lane:u.lane});
  return true;
 }
 return false;
}

export function diggerEmerge(b,u){
 const target=b.units.find(z=>z.id===u.diggerRouteTarget&&z.hp>0);
 if(target)u.direction=Math.sign(target.x-u.x)||u.direction;
 u.diggerRoseAt=b.time;
 delete u.diggerRouteTarget;
 b.emit('diggerEmerge',{id:u.id,x:u.x,lane:u.lane});
}

export const hasDiggerPick=unit=>unit.type===DIGGER&&!unit.diggerPickLost;

export function stripDiggerPick(b,u,source){
 if(!hasDiggerPick(u))return false;
 u.diggerPickLost=true;
 const flight=u.knockFlight;
 if(flight?.kind==='almanacTunnel'){
  delete u.knockFlight;
  const origin={lane:Math.round(flight.fromLane),col:columnAt(flight.fromX)};
  const landing=[origin,...neighboringCells(origin)].find(cell=>freeBoardCell(b,u,cell))??origin;
  setCell(u,landing.lane,landing.col);
  diggerEmerge(b,u);
 }
 b.emit('diggerDisarmed',{id:u.id,source,x:u.x,lane:u.lane});
 return true;
}

function inRange(cast,t,s){
 const forward=(t.x-cast.x)*cast.direction;
 return laneGap({lane:cast.center},t)<=s.rows&&(s.reach===Infinity||
  (s.around||forward>=-EPS)&&xGap(t,cast)<=s.reach*RULES.cell+EPS);
}

function begin(b,u,cast,targets,s){
 const ordered=targets.slice().sort((a,c)=>laneGap(u,a)-laneGap(u,c)||xGap(u,a)-xGap(u,c)||a.id-c.id);
 Object.assign(cast,{id:b.nextId++,source:u.id,team:u.team,star:u.star,start:b.time,end:b.time+s.duration,
  stage:0,hit:0,jolt:0,targets:ordered.map(snapshot)});
 u.diggerCast=cast;
 u.mode='idle';
 if(u.star===5){
  cast.rite={id:cast.id,source:u.id,team:u.team,mark:'diggerVerdict',minimumHealth:true,lockStatus:'warMark'};
  lockFinale(b,cast.rite,ordered,s.duration);
 }
 b.beginAbility(u);
 b.emit('attack',{id:u.id,kind:DIGGER,x:u.x,lane:u.lane,star:u.star});
 emit(b,'diggerStart',cast);
}

function finish(b,u,cancelled){
 const c=u.diggerCast;
 if(!c)return;
 delete u.diggerCast;
 const s=DIGGER_STARS[c.star-1];
 u.diggerReadyAt=b.time+s.cooldown;
 if(c.rite&&!c.executed)releaseFinale(b,c.rite);
 if(!cancelled&&s.haste&&u.hp>0)b.applyStatus(u,EFFECTS.frenzy(s.hasteTime,{source:u.id,attackRate:s.haste}));
 u.mode='idle';
 emit(b,'diggerEnd',c,{cancelled});
}

export const cancelDigger=(b,u)=>finish(b,u,true);

function impact(b,u,c,s,index){
 const [age,ratio]=s.hits[index],damage=b.damage(u)*ratio;
 const statuses=[];
 if(s.stun&&index===s.hits.length-1)statuses.push(EFFECTS.stun(s.stun));
 if(s.attackSlow&&index===0)statuses.push(EFFECTS.attackSlow(s.slowTime,{attackRate:s.attackSlow}));
 const targets=b.targets(b.attackContext(u,c.star===1)).filter(t=>t.kind&&!t.grabbedBy&&
   (c.star===3?c.targets.some(mark=>mark.id===t.id):inRange(c,t,s)));
 for(const target of targets){
  if(s.armor)b.applyStatus(target,EFFECTS.corrosion(s.armorTime,{source:u.id,defenseReduction:s.armor}));
  const face=c.star===2?(index===0?'front':'rear'):c.star>2?'top':undefined;
  b.strike(u,target,damage,{...(face&&{shieldFace:face}),statuses,echo:false,critical:false,damageCap:damage,...(c.star===3&&{feedback:'diggerPulse'})});
 }
 emit(b,'diggerStrike',c,{index,age,targets:targets.map(snapshot)});
}

export function checkDiggerCast(b,u){
 const c=u.diggerCast;
 if(!c)return false;
 if(u.hp<=0||u.team!==c.team||u.star!==c.star||![DIGGER,'almanac-zombie'].includes(u.abilityId)||
  !b.canAttack(u)||!b.canMove(u)||b.blocksMobility(u)||b.attackContext(u).blindOrigin||u.grabbedBy||u.jackRetreat){
  cancelDigger(b,u);
  return true;
 }
 const age=b.time-c.start,s=DIGGER_STARS[c.star-1];
 while(s.phases[c.stage+1]?.[0]<=age+EPS)emit(b,'diggerStage',c,{index:++c.stage});
 if(c.rite&&!c.executed){
  anchorFinale(b,c.rite);
  while(JOLTS[c.jolt]<=age+EPS)emit(b,'diggerJolt',c,{index:c.jolt++,targets:c.rite.targets});
  if(age+EPS>=DIGGER_VERDICT){
   c.executed=true;
   emit(b,'diggerVerdict',c,{targets:c.rite.targets});
   releaseFinale(b,c.rite,{feedback:'diggerVerdict'});
  }
 }
 while(u.diggerCast===c&&s.hits?.[c.hit]?.[0]<=age+EPS)impact(b,u,c,s,c.hit++);
 if(u.diggerCast===c&&b.time+EPS>=c.end)finish(b,u,false);
 return true;
}

export function tickDigger(b,u,dt){
 if(b.time<(u.diggerRoseAt??-Infinity)+DIGGER_EMERGE_TIME-EPS)return;
 const attack=b.attackContext(u,true),s=DIGGER_STARS[u.star-1];
 const targets=b.targets(attack).filter(t=>!t.grabbedBy);
 const local=targets.filter(t=>laneGap(u,t)===0).sort((a,c)=>xGap(u,a)-xGap(u,c)||a.id-c.id);
 const close=local[0];
 u.mode='idle';
 const allowed=!attack.blindOrigin&&b.canMove(u)&&!b.blocksMobility(u);
 if(allowed&&close&&xGap(u,close)<=u.range&&!u.almanacUsedRoute&&!u.diggerPickLost&&
  (close.x-u.x)*u.direction>=0&&digBehind(b,u,close))return;
 if(allowed&&!(u.diggerReadyAt>b.time+EPS)&&b.time+s.duration<=b.timeLimit+EPS){
  const center=u.star===4?Math.max(1,Math.min(RULES.lanes-2,Math.round(u.lane))):u.lane;
  const cast={x:u.x,lane:u.lane,direction:u.direction,center};
  const enemies=u.star===5?judgmentTargets(b,u,t=>t.kind):
   (u.star===1?targets:b.targets(b.attackContext(u))).filter(t=>t.kind&&!t.grabbedBy&&inRange(cast,t,s));
  if(enemies.length){begin(b,u,cast,enemies,s);return;}
 }
 if(close&&xGap(u,close)<=u.range&&u.cooldown<=EPS&&b.canBasicAttack(u)){
  u.direction=Math.sign(close.x-u.x)||u.direction;
  u.mode='bite';u.cooldown=u.interval;u.reserveActionAt=b.time;
  b.beginAbility(u);
  b.emit('attack',{id:u.id,kind:DIGGER,x:u.x,lane:u.lane});
  b.basicStrike(u,close,b.damage(u));
 }else if(close&&b.canMove(u))b.walkToward(u,close,dt);
}

export function configureDiggerTargets(b,u){
 setCell(u,4,4);
 u.direction=-1;
 u.diggerReadyAt=0;
 const spec=DIGGER_STARS[u.star-1];
 b.lab.respawnAt=b.lab.resetAt=b.time+spec.duration+spec.cooldown+.4;
 const positions=[
  [[4,2],[4,3]],[[4,1],[4,3],[4,6],[5,5]],[[3,1],[4,3],[4,6],[5,2],[6,3]],
  [[3,0],[4,2],[4,6],[5,1],[5,5],[2,4]],
  [[0,1],[1,4],[2,3],[3,1],[4,2],[5,5],[6,0],[7,3],[8,2]]
 ][u.star-1];
 for(const [i,[lane,col]] of positions.entries()){
  const target=b.addUnit('plants',['nut','pea','frost','classic-repeater'][i%4],1,lane,col);
  Object.assign(target,{hp:3100,maxHp:3100,speed:0,damage:0,range:0,abilityId:'bite'});
 }
}
