import {RULES,laneZ} from './config.js';
import {aimOffset,aimVector,columnAt,laneGap,xGap} from './board-occupancy.js';
import {clampArenaPoint} from './arena-layout.js';
import {lockJudgment,releaseFinale} from './finale-lock.js';
import {attackRate,isAirborne} from './statuses.js';

export const EPSILON=1e-8;
export const ahead=(origin,target)=>(target.x-origin.x)*origin.direction;
export const onLane=(u,t)=>laneGap(u,t)<=EPSILON;
export function forward(u,t,reach){
  const aim=u.aim??(u.autoSkillTarget&&aimVector(u,u.autoSkillTarget));
  if(!aim)return onLane(u,t)&&ahead(u,t)>=-EPSILON&&ahead(u,t)<=reach*RULES.cell+EPSILON;
  const d=aimOffset(u,t,aim);
  return Math.abs(d.side)<=.65&&d.ahead>=-.12&&d.ahead<=reach*RULES.cell+.70;
}
export const ready=(age,at)=>age+EPSILON>=at;

export function meleePlants(b,u){
  const attack=b.attackContext(u,true);
  return attack.blindOrigin?[]:b.targets(attack).filter(t=>t.kind&&!t.invulnerable&&!t.grabbedBy);
}

export function executionPlants(b,u,{complete=false}={}){
  const plants=b.units.filter(t=>t.kind&&t.team!==u.team&&t.hp>0&&!t.jackRetreat);
  return complete&&plants.some(t=>t.finaleLock)?[]:plants.filter(t=>!t.finaleLock);
}

export function beginMeleeCast(b,u,spec){
  const cast={id:b.nextId++,source:u.id,team:u.team,kind:u.type,star:u.star,started:b.time,
    x:u.x,lane:u.lane,direction:u.direction,power:u.damage,resolved:0,
    ...(u.autoSkillTarget&&{aim:aimVector(u,u.autoSkillTarget)})};
  u.meleeCast=cast;
  u.meleeReadyAt=b.time+spec.duration+spec.cooldown;
  u.biteTarget=null;
  u.mode='skill';
  b.beginAbility(u);
  emitMelee(b,cast,'start');
  return cast;
}

export function emitMelee(b,cast,cue,details={}){
  b.emit('meleeSkill',{id:cast.source,castId:cast.id,kind:cast.kind,star:cast.star,
    x:cast.x,lane:cast.lane,direction:cast.direction,cue,...details});
}

export function endMeleeCast(b,u,cancelled=false){
  const cast=u.meleeCast;
  if(!cast)return;
  delete u.meleeCast;
  if(cast.guardStatus)b.statuses.remove(u,cast.guardStatus,cast.id);
  if(cast.rite&&!cast.verdict)releaseFinale(b,cast.rite);
  u.mode='walk';
  emitMelee(b,cast,cancelled?'cancel':'end',{x:u.x,lane:u.lane});
}

export function strikeMelee(b,u,target,cast,ratio,cue,statuses,amount=b.damage(u)*ratio){
  const cap=cast.power*ratio;
  b.strike(u,target,Math.min(cap,amount),
    {damageCap:cap,regularCritical:true,echo:false,feedback:cast.kind+'Skill',statuses});
  emitMelee(b,cast,'contact',{x:target.x,lane:target.lane,targetId:target.id,impact:cue});
}

export function groundDash(b,u,cast,distance){
  if(cast.aim){
    const aim=cast.aim;
    let limit=distance;
    for(const t of b.units){
      if(!t.kind||t.hp<=0||isAirborne(t,b.time))continue;
      const offset=aimOffset(cast,t,aim);
      if(Math.abs(offset.side)<.70&&offset.ahead>=0)limit=Math.min(limit,Math.max(0,offset.ahead-.70));
    }
    const next=Math.max(aimOffset(cast,u,aim).ahead,limit);
    const {x,z}=clampArenaPoint(cast.x+aim.x*next,laneZ(cast.lane)+aim.z*next,.3,b.arena);
    u.x=x;u.z=z;
    u.lane=z/RULES.laneGap+(RULES.lanes-1)/2;
    u.col=columnAt(u.x);
    return;
  }
  const edge=cast.direction<0?RULES.firstX:RULES.firstX+(RULES.cols-1)*RULES.cell;
  let limit=Math.max(0,(edge-cast.x)*cast.direction);
  for(const t of b.units){
    if(!t.kind||t.hp<=0||!onLane(u,t)||isAirborne(t,b.time))continue;
    const gap=ahead(cast,t);
    if((t.x-u.x)*cast.direction>=-EPSILON)limit=Math.min(limit,Math.max(0,gap-.7));
  }
  const current=(u.x-cast.x)*cast.direction;
  u.x=cast.x+cast.direction*Math.max(current,Math.min(distance,limit));
  u.col=columnAt(u.x);
}

export function biteContact(b,u,dt,idle='walk'){
  if(u.autoSkillTarget)return;
  u.cooldown=Math.max(0,u.cooldown-dt*attackRate(u,b.time));
  if(!b.canAttack(u))return;
  const attack=b.attackContext(u,true);
  const target=b.targets(attack).filter(t=>onLane(u,t)&&!t.grabbedBy&&!t.invulnerable&&
    (attack.blindOrigin||xGap(u,t)<=u.range+EPSILON)).sort((a,c)=>xGap(u,a)-xGap(u,c)||a.id-c.id)[0];
  if(!target){u.biteTarget=null;u.mode=idle;return;}
  u.direction=Math.sign(target.x-u.x)||u.direction;
  u.mode='bite';
  if(u.biteTarget!==target.id){u.biteTarget=target.id;u.cooldown=u.interval;}
  else if(u.cooldown<=EPSILON&&b.canBasicAttack(u)){
    b.beginAbility(u);
    b.basicStrike(u,target,b.damage(u));
    b.emit('attack',{id:u.id,x:u.x,lane:u.lane,kind:u.type,star:u.star});
    u.cooldown=u.interval;
  }
}

export function startExecution(b,cast,targets){
  const mark={shield:'steelJudgment',shell:'earthJudgment',normal:'undeadMark'}[cast.kind];
  cast.rite=lockJudgment(b,{id:cast.source,team:cast.team},mark,targets,cast.id);
}

export function executeCast(b,cast,u){
  cast.verdict=true;
  const feedback={shield:'steelVerdict',shell:'earthVerdict',normal:'undeadVerdict'}[cast.kind];
  emitMelee(b,cast,'verdict',{victims:cast.rite.targets,...(u&&{x:u.x,lane:u.lane})});
  releaseFinale(b,cast.rite,{feedback,vanished:false});
}
