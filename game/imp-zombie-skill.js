import {RULES,cellX} from './config.js';
import {columnAt,footprintRadius,freeBoardCell,laneGap,neighboringCells,setCell,xGap} from './board-occupancy.js';
import {EFFECTS,isAirborne,statusOf} from './statuses.js';

const EPS=1e-8;
const BITE_GAP=.76;
const RIDE={duration:3,firstBite:.20,interval:1};
const TEAR={windup:.22,recover:.33,visual:.95};
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const lerp=(a,b,t)=>a+(b-a)*t;
export const impProgress=(time,start,end)=>clamp((time-start)/(end-start),0,1);

export function impSkillInfo(star){
  const rank=[
    {name:'近身啃咬',timing:'普通攻击',steps:['沿本路接近目标','近身后啃咬']},
    {name:'疾冲裂咬',timing:'近身后持续啃咬',steps:['锁定同一路的最近目标，快速冲至面前','啃咬附带 3 秒出血，已经贴身时直接啃咬']},
    {name:'破釜疾冲',timing:'首次交战触发 6 秒破釜沉舟',steps:['首次交战时进入破釜沉舟，暂存受到的伤害','沿本路冲刺并啃咬，附带 3 秒出血']},
    {name:'缠头连咬',timing:'每个目标缠绕 3 秒',steps:['跳到敌人头上，缠绕并连续啃咬','首次命中后，目标出血、失明和灼烧各持续 4 秒','跃到下一个敌人头上继续啃咬']},
    {name:'红温撕裂',timing:'锁定全场最近敌人',steps:['进入红温状态，快速冲向最近敌人','近身交叉撕裂，直接击倒目标并撕出残影']}
  ][star-1];
  return {...rank,note:''};
}

function emit(b,type,u,extra={}){
  b.emit(type,{id:u.id,x:u.x,lane:u.lane,...extra});
}

function nearest(u,targets){
  const distance=target=>Math.hypot(xGap(u,target),laneGap(u,target)*RULES.laneGap);
  return targets.sort((a,c)=>distance(a)-distance(c)||a.id-c.id)[0];
}

const canEngage=(target,time)=>!target.invulnerable&&!target.mireSink?.full&&!isAirborne(target,time);
const close=(u,target)=>laneGap(u,target)<.22&&xGap(u,target)<=u.range+.03;
const bleed=(damage,duration=3)=>EFFECTS.bleed(duration,{damagePerSecond:damage*.22});

function face(u,target){
  u.direction=Math.sign(target.x-u.x)||u.direction;
}

function prepare(b,u){
  if(u.star===3&&!u.impStandUsed){
    u.impStandUsed=true;
    b.applyStatus(u,EFFECTS.lastStand(6,{source:u.id,attackBonus:u.damage*.4}));
    emit(b,'impStand',u);
  }
  b.beginAbility(u);
}

function bite(b,u,target,{wounded=u.star>=2,riding=false,first=false}={}){
  const damage=b.damage(u);
  const statuses=first?[bleed(damage,4),EFFECTS.blind(4),EFFECTS.burn(4,{damagePerSecond:damage*.18})]:
    wounded?[bleed(damage)]:undefined;
  b.strike(u,target,riding?damage*.7:damage,{statuses});
  u.mode='bite';
  u.impAttackAt=b.time;
  u.cooldown=u.interval;
  emit(b,'attack',u);
  if(riding)emit(b,'impRideBite',target,{source:u.id,first});
}

function startDash(b,u,target,attack){
  face(u,target);
  const start=b.time,fromX=u.x,fromLane=u.lane;
  const side=Math.sign(u.x-target.x)||target.direction;
  const toX=clamp(target.x+side*(BITE_GAP+footprintRadius(target)*RULES.cell),cellX(0),cellX(RULES.cols-1));
  const toLane=u.star===5?Math.round(target.lane):fromLane;
  const distance=Math.hypot(toX-fromX,(toLane-fromLane)*RULES.laneGap);
  const end=start+clamp(distance/16,.18,.51);
  u.impAction={kind:'dash',target:target.id,attack,start,end,fromX,fromLane,toX,toLane};
  emit(b,'impDash',u,{toX,toLane,star:u.star});
}

function startTear(b,u,target,attack){
  face(u,target);
  u.impAction={kind:'tear',target:target.id,attack,start:b.time,
    hitAt:b.time+TEAR.windup,end:b.time+TEAR.windup+TEAR.recover};
}

function startLeap(b,u,target,attack,previous){
  face(u,target);
  const ground=previous?.ground??{lane:Math.round(u.lane),col:columnAt(u.x)};
  const start=b.time;
  const distance=Math.hypot(target.x-u.x,(target.lane-u.lane)*RULES.laneGap);
  const end=start+clamp(.34+distance*.035,.34,.60);
  u.impAction={kind:'leap',target:target.id,attack,ground,start,end,
    fromX:u.x,fromLane:u.lane,fromTarget:previous?.target};
  emit(b,'impLeap',u,{toX:target.x,toLane:target.lane,target:target.id});
}

function land(b,u,action){
  delete u.impAction;
  if(u.knockFlight)return;
  if(!action.ground){
    u.lane=Math.round(u.lane);
    return;
  }
  const near={lane:Math.round(u.lane),col:columnAt(u.x)};
  const safe=[near,...neighboringCells(near),action.ground].find(cell=>freeBoardCell(b,u,cell));
  const {lane,col}=safe??action.ground;
  setCell(u,lane,col);
  u.cooldown=Math.max(.85,u.cooldown);
}

function nextMount(b,u,action){
  const others=b.targets(action.attack).filter(target=>target.id!==action.target&&canEngage(target,b.time));
  const unvisited=others.filter(target=>!u.impVisited?.includes(target.id));
  if(!unvisited.length)u.impVisited=[];
  const next=nearest(u,unvisited.length?unvisited:others);
  if(next)startLeap(b,u,next,action.attack,action);
  else land(b,u,action);
}

function stepDash(b,u,action,target,dt){
  const motionTime=b.statuses.movementTime(u,action,action.start,dt);
  const t=action.progress=impProgress(motionTime,action.start,action.end);
  const progress=t*(2-t);
  u.x=lerp(action.fromX,action.toX,progress);
  u.lane=lerp(action.fromLane,action.toLane,progress);
  u.col=columnAt(u.x);
  if(motionTime+EPS<action.end)return;
  delete u.impAction;
  if(!target||!close(u,target)){u.cooldown=.25;return;}
  if(u.star===5)startTear(b,u,target,action.attack);
  else{
    face(u,target);
    bite(b,u,target);
    emit(b,'impDashHit',target,{source:u.id,star:u.star});
  }
}

function stepTear(b,u,action,target){
  if(!action.hit&&b.time+EPS>=action.hitAt){
    action.hit=true;
    if(target&&close(u,target)&&b.hit(target,target.hp,{source:u.id,execute:true,vanished:true})){
      u.impAttackAt=b.time;
      u.cooldown=u.interval;
      b.impTornUntil=Math.max(b.impTornUntil??0,b.time+TEAR.visual);
      emit(b,'impTear',target,{source:u.id,direction:u.direction,
        plant:target.kind,zombie:target.type,facing:target.direction});
    }
  }
  if(b.time+EPS>=action.end)delete u.impAction;
}

function stepMount(b,u,action,target){
  if(!target){
    if(action.kind==='ride')nextMount(b,u,action);
    else land(b,u,action);
    return;
  }
  if(action.kind==='leap'){
    const t=impProgress(b.time,action.start,action.end);
    u.x=lerp(action.fromX,target.x,t);
    u.lane=lerp(action.fromLane,target.lane,t);
    u.col=columnAt(u.x);
    if(b.time+EPS<action.end)return;
    const start=action.end;
    u.impAction={kind:'ride',target:target.id,attack:action.attack,ground:action.ground,start,
      end:start+RIDE.duration,nextBite:start+RIDE.firstBite,bites:0};
    u.impVisited=[...(u.impVisited??[]),target.id];
    emit(b,'impMount',target,{source:u.id});
    return;
  }
  u.x=target.x;
  u.lane=target.lane;
  u.col=columnAt(u.x);
  while(target.hp>0&&action.nextBite<action.end-EPS&&b.time+EPS>=action.nextBite){
    const first=action.bites++===0;
    bite(b,u,target,{wounded:first,riding:true,first});
    action.nextBite+=RIDE.interval;
  }
  if(target.hp<=0||b.time+EPS>=action.end)nextMount(b,u,action);
}

export function tickImpActions(b,dt){
  for(const u of b.units){
    const action=u.impAction;
    if(!action||u.hp<=0||statusOf(u,'timeStop',b.time))continue;
    const blind=statusOf(u,'blind',b.time);
    const bound=statusOf(u,'bind',b.time);
    if(!b.canAttack(u)||(bound&&action.kind!=='tear')||(b.blocksMobility(u)&&action.kind!=='tear')||blind||u.grabbedBy||u.rebirthLeft>0){
      land(b,u,action);
      continue;
    }
    const target=b.targets(action.attack).find(other=>other.id===action.target&&canEngage(other,b.time));
    if(action.kind==='dash')stepDash(b,u,action,target,dt);
    else if(action.kind==='tear')stepTear(b,u,action,target);
    else stepMount(b,u,action,target);
  }
}

export function tickImpZombie(b,u){
  if(u.impAction||u.cooldown>EPS)return;
  const local=b.attackContext(u,true);
  const attack=u.star>=4&&!local.blindOrigin?{...local,melee:false}:local;
  const enemies=b.targets(attack);
  const target=nearest(u,(u.star>=4&&!local.blindOrigin?
    enemies.filter(other=>canEngage(other,b.time)):
    enemies.filter(other=>laneGap(u,other)===0&&(
      local.blindOrigin||((other.x-u.x)*u.direction>=-.25-footprintRadius(other)*RULES.cell)))));
  if(!target)return;
  const nearby=close(u,target)||Boolean(local.blindOrigin);
  const canTravel=b.canMove(u)&&!b.blocksMobility(u)&&!local.blindOrigin;
  const mount=u.star===4&&canTravel;
  const tear=u.star===5&&!local.blindOrigin&&(nearby||canTravel);
  const dash=(u.star===2||u.star===3||tear)&&canTravel&&!nearby&&canEngage(target,b.time);
  if(!mount&&!dash&&!nearby)return;
  prepare(b,u);
  if(mount){u.impVisited=[];startLeap(b,u,target,attack);return;}
  if(dash){startDash(b,u,target,attack);return;}
  if(tear){startTear(b,u,target,attack);return;}
  face(u,target);
  bite(b,u,target,{wounded:u.star===2||u.star===3});
}

export function configureImpTargets(b,u){
  const positions=u.star===1?[[4,4]]:u.star<=3?[[4,2],[2,3]]:[[4,3],[1,2],[7,2],[3,1]];
  u.speed=0;
  for(const [lane,col] of positions){
    const target=b.addUnit('plants','pea',1,lane,col);
    Object.assign(target,{hp:3000,maxHp:3000,speed:0,damage:0,range:0,abilityId:'bite'});
    if(u.star===1)target.x=u.x-.75;
  }
}
