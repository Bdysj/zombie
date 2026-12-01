import {RULES,cellX} from './config.js';
import {coversCell,laneGap,setCell,xGap} from './board-occupancy.js';
import {anchorFinale,judgmentTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {EFFECTS,isAirborne} from './statuses.js';

export const BOBSLED='classic-bobsled-team';
export const BOBSLED_VERDICT=6.5;
const EPS=1e-8;
const SLED_JOLTS=[2.5,2.86,3.23,3.62,4.08,4.52,4.91,6,6.22,6.42];

// Phase labels and hit times are shared by the battle, lab and choreography.
export const BOBSLED_STARS=[
 {name:'四人冲锋',duration:1,cooldown:5,haste:.30,hasteTime:3,rows:0,reach:2,
  phases:[[0,'四人推橇'],[.24,'冰霜推进'],[.57,'冲撞回弹']],hits:[[.57,2]],
  steps:['四人同时俯身推橇，喷射冰霜后加速。','撞击本行前方 2 格，造成 200% 伤害并眩晕 0.5 秒。']},
 {name:'冰面漂移',duration:2,cooldown:9,haste:.60,hasteTime:4,rows:1,reach:3,
  phases:[[0,'加速入弯'],[.28,'360° 漂移'],[1.38,'回正冲撞']],hits:[[.78,2.5],[1.62,1.5]],
  steps:['在相邻三行的前 3 格甩出两道月牙雪浪。','漂移造成 250% 伤害并减速 30%。回正后冲撞造成 150% 伤害并眩晕 1 秒。']},
 {name:'四位一体·接力突袭',duration:3,cooldown:15,haste:1,hasteTime:5,rows:1,reach:5,armor:.30,
  phases:[[0,'正面冲撞'],[.58,'侧面漂移'],[1.12,'跳台腾空'],[1.65,'高空俯冲'],[2.34,'幻影归队']],
  hits:[[.52,1.5],[1.04,1.5],[1.58,1.5],[2.16,1.5],[2.68,1]],
  steps:['四条弧线依次完成正面冲撞、侧漂、跳台腾空和俯冲，每段造成 150% 伤害。','幻影归队后释放 100% 十字冲击。覆盖相邻三行前 5 格，破甲 30%，终结冰冻 2 秒。']},
 {name:'极限竞速·螺旋冰轨狂飙',duration:4.5,cooldown:25,haste:1.5,hasteTime:6,rows:1,reach:Infinity,armor:.50,
  phases:[[0,'冰雪赛道生成'],[.8,'十二雪橇·极速竞赛'],[2,'赛道脱轨·冰雪撞击'],[3.3,'终极跳台·雪橇风暴']],
  hits:[[1.83,4],[2.92,5],[4.18,3]],
  steps:['三条悬浮冰轨和加速环升起，十二辆幻影竞速，造成 400% 伤害。','雪橇离轨撞击造成 500%，由螺旋跳台升空后俯冲造成 300%。覆盖相邻三条完整行道，破甲 50%，终结冰冻 3 秒。']},
 {name:'雪域终极赛事·万橇雪崩',duration:7.5,cooldown:60,haste:2,hasteTime:8,
  phases:[[0,'雪山赛事开启'],[1,'天空滑雪场降临'],[2.3,'万橇狂飙·突破音障'],[3.8,'雪山失控·超级雪崩'],
   [5,'终点天跃·零距离冲锋'],[5.8,'万橇冲线·绝对雪崩'],[6.7,'冠军小队']],
  steps:['锁定释放时全场植物，绝对冰封，结算时最低保留 1 生命。','竞速军团穿越滑雪场，突破音障并引发立体雪崩。','终点跳台慢动作后全军俯冲，在第 6.5 秒同步处决全部锁定植物，包括 Boss。','本体漂移刹车，举手庆祝，回到战斗位置。']}
];

export function bobsledInfo(star){
 const s=BOBSLED_STARS[star-1];
 return {name:s.name,timing:`演出 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps:s.steps,
  note:`完成后移速 +${Math.round(s.haste*100)}%，持续 ${s.hasteTime} 秒。幻影为临时演出。离开真实冰道后小队解体。`};
}

export function sledPhase(cast,time){
 return BOBSLED_STARS[cast.star-1].phases.findLast(([at])=>time-cast.start+EPS>=at)?.[1];
}

function emit(b,type,cast,extra={}){
 b.emit(type,{id:cast.source,castId:cast.id,star:cast.star,x:cast.x,lane:cast.lane,direction:cast.direction,...extra});
}

function onIce(b,u){
 return !isAirborne(u,b.time)&&b.statusFields.some(field=>field.kind==='slow'&&field.until>b.time&&coversCell(u,field));
}

export function syncSledCrew(b,u){
 if(u.type!==BOBSLED||u.hp<=0)return;
 const survivors=Math.min(u.sledMembers??4,Math.max(1,Math.ceil(u.hp/u.maxHp*4)));
 if(survivors<(u.sledMembers??4)){
  b.emit('sledCrewLost',{id:u.id,x:u.x,lane:u.lane,direction:u.direction,from:u.sledMembers??4,to:survivors});
 }
 u.sledMembers=survivors;
 const ice=u.sledOnIce=onIce(b,u);
 if(u.sledCast||u.sledDisbanded)return;
 if(survivors===1||u.sledRodeIce&&!ice){
  u.sledDisbanded=true;
  u.sledDisbandedAt=b.time;
  b.emit('sledDisband',{id:u.id,x:u.x,lane:u.lane,direction:u.direction});
 }else if(ice)u.sledRodeIce=true;
}

function inRange(cast,target,s){
 if(laneGap({lane:cast.center},target)>s.rows)return false;
 if(s.reach===Infinity)return true;
 const along=(target.x-cast.x)*cast.direction;
 return along>=-EPS&&xGap(target,cast)<=s.reach*RULES.cell+EPS;
}

function finish(b,u,cancelled){
 const cast=u.sledCast;
 if(!cast)return;
 delete u.sledCast;
 const spec=BOBSLED_STARS[cast.star-1];
 u.sledReadyAt=b.time+spec.cooldown;
 if(cast.rite&&!cast.executed)releaseFinale(b,cast.rite);
 if(!cancelled&&u.hp>0)b.applyStatus(u,EFFECTS.moveHaste(spec.hasteTime,{source:u.id,moveRate:spec.haste}));
 u.mode='idle';
 emit(b,'sledEnd',cast,{cancelled});
}

export function cancelSled(b,u){finish(b,u,true);}

function begin(b,u,cast,targets){
 const s=BOBSLED_STARS[u.star-1];
 Object.assign(cast,{id:b.nextId++,source:u.id,team:u.team,star:u.star,start:b.time,end:b.time+s.duration,
  hit:0,stage:0,show:0});
 u.sledCast=cast;
 u.mode='idle';
 b.beginAbility(u);
 b.emit('attack',{id:u.id,kind:BOBSLED,x:u.x,lane:u.lane});
 if(u.star===5){
  cast.rite={id:cast.id,source:u.id,team:u.team,mark:'sledVerdict',minimumHealth:true,lockStatus:'warMark'};
  lockFinale(b,cast.rite,targets,s.duration);
  cast.impactX=cellX(cast.direction<0?0:RULES.cols-1);
 }else{
  const inFront=target=>(target.x-u.x)*cast.direction>=0;
  const target=targets.slice().sort((a,c)=>Number(inFront(c))-Number(inFront(a))||
   xGap(u,a)-xGap(u,c)||laneGap(u,a)-laneGap(u,c)||a.id-c.id)[0];
  if(!inFront(target)){cast.direction*=-1;u.direction=cast.direction;}
  cast.impactX=target.x;
  cast.impactLane=target.lane;
 }
 emit(b,'sledStart',cast);
}

function impact(b,u,cast,s,index){
 const last=index===s.hits.length-1;
 const status=cast.star===1?EFFECTS.stun(.5):cast.star===2?
  (last?EFFECTS.stun(1):EFFECTS.slow(s.hasteTime,{speedFactor:.7})):
  last?EFFECTS.freeze(cast.star===3?2:3):undefined;
 const damage=b.damage(u)*s.hits[index][1];
 const targets=b.targets(b.attackContext(u,cast.star<=2)).filter(t=>t.kind&&!t.grabbedBy&&inRange(cast,t,s));
 const critDecision=damage>0&&b.rollCritical();
 for(const target of targets){
  if(s.armor)b.applyStatus(target,EFFECTS.corrosion(s.hasteTime,{source:u.id,defenseReduction:s.armor}));
  b.strike(u,target,damage,{status,critDecision});
 }
 emit(b,'sledImpact',cast,{index,x:cast.impactX,lane:cast.impactLane,targets:targets.map(({id,x,lane})=>({id,x,lane}))});
}

function advance(b,u,cast){
 const age=b.time-cast.start,s=BOBSLED_STARS[cast.star-1];
 while(s.phases[cast.stage+1]?.[0]<=age+EPS)emit(b,'sledStage',cast,{index:++cast.stage});
 if(cast.rite&&!cast.executed){
  anchorFinale(b,cast.rite);
  // The formation and avalanche jolt the frozen plants without spending the final verdict early.
  while(SLED_JOLTS[cast.show]<=age+EPS)emit(b,'sledJolt',cast,{index:cast.show++,targets:cast.rite.targets});
  if(age+EPS>=BOBSLED_VERDICT){
   cast.executed=true;
   emit(b,'sledVerdict',cast,{targets:cast.rite.targets});
   releaseFinale(b,cast.rite,{feedback:'sledVerdict'});
  }
 }else if(s.hits){
  while(u.sledCast===cast&&s.hits[cast.hit]?.[0]<=age+EPS)impact(b,u,cast,s,cast.hit++);
 }
 if(u.sledCast===cast&&b.time+EPS>=cast.end)finish(b,u,false);
}

export function checkSledTeam(b,u){
 if(u.type!==BOBSLED)return;
 syncSledCrew(b,u);
 const cast=u.sledCast;
 if(!cast)return;
 if(u.hp<=0||u.team!==cast.team||u.star!==cast.star||u.abilityId!==BOBSLED||
    !b.canAttack(u)||!b.canMove(u)||b.blocksMobility(u)||b.attackContext(u).blindOrigin||u.grabbedBy||u.jackRetreat||isAirborne(u,b.time)||u.sledMembers<=1){
  cancelSled(b,u);
  return;
 }
 advance(b,u,cast);
}

export function tickBobsled(b,u,dt){
 if(u.sledCast)return;
 const attack=b.attackContext(u,true),s=BOBSLED_STARS[u.star-1];
 const enemies=b.targets(attack).filter(t=>!t.grabbedBy);
 const laneEnemies=enemies.filter(t=>laneGap(u,t)===0).sort((a,c)=>xGap(u,a)-xGap(u,c)||a.id-c.id);
 const nearest=laneEnemies[0];
 u.mode='idle';
 if(!u.sledDisbanded&&!attack.blindOrigin&&b.canMove(u)&&!b.blocksMobility(u)&&b.time+s.duration<=b.timeLimit+EPS&&
    !(u.sledReadyAt>b.time+EPS)){
  const full=u.star===4,center=full?Math.max(1,Math.min(RULES.lanes-2,Math.round(u.lane))):u.lane;
  const cast={x:u.x,lane:u.lane,center,direction:u.direction};
  const targets=u.star===5?judgmentTargets(b,u,t=>t.kind):
   (u.star<=2?enemies:b.targets(b.attackContext(u))).filter(t=>t.kind&&!t.grabbedBy&&inRange(cast,t,s));
  if(targets.length){begin(b,u,cast,targets);return;}
 }
 if(nearest&&xGap(u,nearest)<=u.range&&u.cooldown<=EPS&&b.canBasicAttack(u)){
  b.beginAbility(u);
  u.mode='bite';u.cooldown=u.interval;u.reserveActionAt=b.time;
  b.emit('attack',{id:u.id,kind:BOBSLED,x:u.x,lane:u.lane});
  const bites=(u.sledMembers??4)>=3?2:1;
  for(let i=0;i<bites&&nearest.hp>0;i++)b.basicStrike(u,nearest,b.damage(u)*.55);
 }else if(nearest&&b.canMove(u)){
  b.walkToward(u,nearest,dt*(u.sledDisbanded?.72:1));
 }
}

export function configureSledTargets(b,u){
 setCell(u,4,6);
 u.direction=-1;
 u.sledReadyAt=0;
 const spec=BOBSLED_STARS[u.star-1];
 b.lab.respawnAt=b.lab.resetAt=b.time+spec.duration+spec.cooldown+.4;
 delete u.sledDisbanded;
 delete u.sledDisbandedAt;
 const spots=[[[4,4],[4,3]],[[3,4],[4,4],[5,4],[4,2]],[[3,1],[4,3],[5,2],[4,0]],
  [[3,1],[4,4],[5,2],[4,0],[2,2]],[[0,1],[1,4],[2,3],[3,1],[4,2],[5,5],[6,0],[7,3],[8,2]]][u.star-1];
 b.statuses.field('slow',[{lane:4,col:6},{lane:4,col:5},{lane:4,col:4}],{source:u.id,duration:120});
 for(const [i,[lane,col]] of spots.entries()){
  const target=b.addUnit('plants',['nut','pea','frost','classic-repeater'][i%4],1,lane,col);
  Object.assign(target,{hp:3100,maxHp:3100,speed:0,damage:0,range:0,abilityId:'bite'});
 }
}
