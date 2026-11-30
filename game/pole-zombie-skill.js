import {RULES,cellX} from './config.js';
import {columnAt,coversCell,footprintRadius,freeBoardCell,laneGap,xGap} from './board-occupancy.js';
import {startKnock} from './knock-motion.js';
import {EFFECTS,statusOf} from './statuses.js';

const EPS=1e-8;
const THROW={lift:.53,out:.43,return:.46,recoil:.31,embed:2};
const SWORD={charge:3,wait:3,rain:3,fall:.48,embed:1.1,fade:1.25,cooldown:8,count:42,damage:2.4};
export const SWORD_RELEASE={reach:.49,height:1.12,depth:.18,angle:1.08,length:1.66,hilt:.31,ascent:.74};
const due=(time,at)=>time+EPS>=at;
export const poleProgress=(time,start,end)=>Math.max(0,Math.min(1,(time-start)/(end-start)));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);

export function swordThrowPose(cast,time){
  return {
    draw:smooth(poleProgress(time,cast.start,cast.start+1.6)),
    morph:smooth(poleProgress(time,cast.start+.20,cast.forgedAt)),
    swing:poleProgress(time,cast.swingAt,cast.launchAt)**1.5,
    follow:1-smooth(poleProgress(time,cast.launchAt,cast.launchAt+.38))
  };
}

export function swordThrowWrist(cast,time){
  const {draw,morph,swing,follow}=swordThrowPose(cast,time);
  const release=SWORD_RELEASE;
  if(cast.launched)return {reach:lerp(.25,release.reach,follow),
    height:lerp(.65,release.height,follow),angle:release.angle,morph:1};
  return {reach:lerp(lerp(.25,-.48,draw),release.reach,swing),
    height:lerp(lerp(.65,.91,draw),release.height,swing),
    angle:lerp(lerp(.38,2.02,draw),release.angle,swing),morph};
}

export function poleSkillInfo(star){
  return [
    {name:'近身啃咬',timing:'普通攻击',steps:['沿本路接近敌人','近身后啃咬'],note:''},
    {name:'贯穿投杆',timing:'冷却 4 秒',steps:['举手时撑杆渐显','向前投杆，贯穿本路前方三格内的敌人','撑杆斜插地面，2 秒内渐隐'],note:'每个目标受一次面板伤害。'},
    {name:'回旋撑杆',timing:'站稳后冷却 5 秒',steps:['将撑杆掷向本路前方三格','伸手吸回撑杆，撑杆沿原路返回','接住后被惯性带退一格，站稳后再次准备投掷'],note:'向外飞行时造成贯穿伤害。'},
    {name:'三分投杆',timing:'投掷冷却 5 秒',steps:['撑杆和视线斜向上方约 45°','用力投掷，撑杆在空中分成三支','随机落向有敌人的地块，命中造成伤害和 5 秒出血'],note:'每支造成 125% 面板伤害。'},
    {name:'天降剑雨',timing:'蓄力 3 秒 · 等待 3 秒 · 剑雨 3 秒',steps:['身体后仰，手中的撑杆逐渐化为宝剑','变剑完成后挥臂掷向天空，等待 3 秒','宝剑依次斜插地面，停留片刻后逐渐消失'],note:'每次命中造成 240% 面板伤害和 10 秒出血。剑雨结束后冷却 8 秒。'}
  ][star-1];
}

function event(b,type,u,extra={}){
  b.emit(type,{id:u.id,x:u.x,lane:u.lane,...extra});
}

export function poleLineLimit(u){
  return Math.max(cellX(0),Math.min(cellX(RULES.cols-1),u.x+u.direction*RULES.cell*3));
}

function inLine(u,unit,from,to){
  const radius=footprintRadius(unit)*RULES.cell+.20;
  return laneGap(u,unit)===0&&unit.x+radius>=Math.min(from,to)-EPS&&
    unit.x-radius<=Math.max(from,to)+EPS;
}

function startCast(b,u,attack){
  const start=b.time,mode=u.star,launchAt=start+(mode===5?SWORD.charge:mode===4?.69:THROW.lift);
  const cast={mode,start,launchAt,direction:u.direction,attack};
  if(mode===5){
    cast.forgedAt=launchAt-.48;
    cast.swingAt=launchAt-.24;
    cast.rainAt=launchAt+SWORD.wait;
    cast.end=cast.rainAt+SWORD.rain;
  }else if(mode===3){
    cast.outAt=launchAt+THROW.out;
    cast.catchAt=cast.outAt+THROW.return;
    cast.end=cast.catchAt+THROW.recoil;
  }else cast.end=launchAt+.23;
  u.poleCast=cast;
  b.beginAbility(u);
  event(b,'polePrepare',u,{star:mode});
}

function launchLine(b,u,cast){
  const x=poleLineLimit(u);
  const until=cast.launchAt+THROW.out;
  b.poleShots.push({id:b.nextId++,kind:'line',source:u.id,attack:cast.attack,damage:b.damage(u),
    start:cast.launchAt,landAt:until,until:cast.catchAt??until+THROW.embed,x,startX:u.x,
    lane:u.lane,direction:cast.direction,flyingX:u.x,hitIds:[],catchAt:cast.catchAt});
}

function drop(b,shot,cell,start,duration){
  const azimuth=b.rng()*Math.PI*2;
  const lean=.15+b.rng()*.72;
  const landAt=start+duration;
  const fadeAt=landAt+(shot.kind==='sword'?SWORD.embed:0);
  return {...shot,id:b.nextId++,cell,start,landAt,fadeAt,until:fadeAt+(shot.kind==='sword'?SWORD.fade:1.55),
    azimuth,lean,skew:(b.rng()-.5)*1.65};
}

function randomCell(b,options,all){
  if(options.length)return options.splice(Math.floor(b.rng()*options.length),1)[0];
  return all[Math.floor(b.rng()*all.length)];
}

function targetCells(b,attack){
  const cells=new Map();
  for(const unit of b.targets(attack)){
    const cell={lane:Math.round(unit.lane),col:columnAt(unit.x)};
    cells.set(cell.lane*RULES.cols+cell.col,cell);
  }
  return [...cells.values()];
}

function launchSplit(b,u,cast){
  const all=targetCells(b,cast.attack);
  const options=[...all];
  for(let i=0;i<3&&all.length;i++){
    const cell=randomCell(b,options,all);
    b.poleShots.push(drop(b,{kind:'split',source:u.id,attack:cast.attack,damage:1.25*b.damage(u),
      bleed:5,baseDamage:b.damage(u),fromX:u.x,fromLane:u.lane},cell,cast.launchAt,.86+i*.07));
  }
}

function swordRain(b,source){
  const occupied=targetCells(b,source.attack);
  const shots=[];
  for(let i=0;i<SWORD.count;i++){
    const cell=i%3===0&&occupied.length?occupied[i/3%occupied.length]:
      {lane:Math.floor(b.rng()*RULES.lanes),col:Math.floor(b.rng()*RULES.cols)};
    const fraction=i/(SWORD.count-1);
    const stagger=fraction+.018*Math.sin(fraction*6*Math.PI);
    const start=source.landAt+stagger*(SWORD.rain-SWORD.fall);
    shots.push(drop(b,{kind:'sword',source:source.source,attack:source.attack,
      damage:source.damage,baseDamage:source.baseDamage,bleed:10},cell,start,SWORD.fall));
  }
  b.emit('poleRain',{id:source.source,x:source.x,lane:source.lane});
  return shots;
}

function launch(b,u,cast){
  cast.launched=true;
  u.poleHeld=false;
  u.poleThrowAt=cast.launchAt;
  if(cast.mode<=3)launchLine(b,u,cast);
  if(cast.mode===4)launchSplit(b,u,cast);
  if(cast.mode===5)b.poleShots.push({
    id:b.nextId++,kind:'sky',source:u.id,attack:cast.attack,damage:SWORD.damage*b.damage(u),baseDamage:b.damage(u),
    x:u.x,lane:u.lane,direction:cast.direction,start:cast.launchAt,landAt:cast.rainAt
  });
  if(cast.mode!==3)u.poleReadyAt=cast.mode===5?cast.end+SWORD.cooldown:cast.launchAt+(cast.mode===2?4:5);
  event(b,'poleLaunch',u,{star:cast.mode});
}

function catchPole(b,u,cast){
  cast.caught=true;
  u.poleHeld=true;
  const landing={lane:Math.round(u.lane),col:columnAt(u.x)-cast.direction};
  const canRecoil=!u.knockFlight&&!u.grabbedBy&&!u.chargeHeldBy&&freeBoardCell(b,u,landing);
  if(canRecoil)startKnock(b,u,u,landing,{kind:'poleRecoil',duration:THROW.recoil,airborne:false});
  cast.end=b.time+THROW.recoil;
  u.poleReadyAt=cast.end+5;
  event(b,'poleCatch',u,{blocked:!canRecoil});
}

export function poleShotPosition(shot,time){
  if(shot.kind==='line'){
    const out=poleProgress(time,shot.start,shot.landAt);
    const t=shot.catchAt&&time>=shot.landAt?1-poleProgress(time,shot.landAt,shot.catchAt):out;
    return {x:lerp(shot.startX,shot.x,t),lane:shot.lane,y:1.17-1.09*t**4,progress:t,ground:!shot.catchAt&&out>=1};
  }
  if(shot.kind==='sky'){
    const {reach,height,depth,angle,length,hilt,ascent}=SWORD_RELEASE;
    const t=poleProgress(time,shot.start,shot.start+ascent);
    const gripOffset=hilt*length;
    return {x:shot.x+shot.direction*(reach+Math.cos(angle)*gripOffset+t*.62),
      lane:shot.lane+depth/RULES.laneGap,y:.08+height+Math.sin(angle)*gripOffset+10*t*(.27+.73*t),progress:t};
  }
  const t=poleProgress(time,shot.start,shot.landAt),x=cellX(shot.cell.col),lane=shot.cell.lane;
  if(shot.kind==='split')return {x:lerp(shot.fromX,x,t),lane:lerp(shot.fromLane,lane,t),
    y:lerp(1.15,.09,t)+Math.sin(Math.PI*t)*4.6,progress:t,ground:t>=1};
  return {x:x+Math.cos(shot.azimuth)*shot.skew*(1-t),lane:lane+Math.sin(shot.azimuth)*shot.skew*(1-t)/RULES.laneGap,
    y:lerp(7.4,.09,t*t),progress:t,ground:t>=1};
}

function hitShot(b,shot,unit,opts){
  const source=b.units.find(actor=>actor.id===shot.source)??{id:shot.source};
  const status=shot.bleed?EFFECTS.bleed(shot.bleed,{damagePerSecond:shot.baseDamage*.2}):undefined;
  b.strike(source,unit,shot.damage,{...opts,status});
}

function stepLine(b,shot){
  if(shot.embedded)return;
  const next=poleShotPosition(shot,Math.min(b.time,shot.landAt)).x;
  for(const unit of b.targets(shot.attack)){
    if(shot.hitIds.includes(unit.id)||!inLine(shot,unit,shot.flyingX,next))continue;
    shot.hitIds.push(unit.id);
    hitShot(b,shot,unit,{shieldFace:unit.direction===shot.direction?'rear':'front'});
  }
  shot.flyingX=next;
  if(due(b.time,shot.landAt)){
    shot.embedded=true;
    if(!shot.catchAt)event(b,'poleImpact',shot);
  }
}

export function tickPoleEffects(b){
  for(const u of b.units){
    const cast=u.poleCast;
    if(!cast||u.hp<=0||!cast.launched&&statusOf(u,'timeStop',b.time))continue;
    if(!cast.launched&&!b.canAttack(u)){
      u.poleCast=null;
      u.poleReadyAt=b.time+1;
      continue;
    }
    if(!cast.launched&&due(b.time,cast.launchAt))launch(b,u,cast);
    if(cast.catchAt&&!cast.caught&&due(b.time,cast.catchAt))catchPole(b,u,cast);
    if(due(b.time,cast.end))u.poleCast=null;
  }
  if(!b.poleShots.length)return;
  const active=[];
  for(const shot of b.poleShots){
    if(shot.kind==='sky'){
      if(due(b.time,shot.landAt))active.push(...swordRain(b,shot));
      else active.push(shot);
      continue;
    }
    if(shot.kind==='line')stepLine(b,shot);
    else if(!shot.embedded&&due(b.time,shot.landAt)){
      shot.embedded=true;
      const target=b.targets(shot.attack).find(unit=>coversCell(unit,shot.cell));
      if(target)hitShot(b,shot,target,{shieldFace:'top'});
      b.emit('poleImpact',{id:shot.id,x:cellX(shot.cell.col),lane:shot.cell.lane,sword:shot.kind==='sword'});
    }
    if(!due(b.time,shot.until))active.push(shot);
  }
  b.poleShots=active;
}

export function tickPoleZombie(b,u){
  if(u.poleCast)return;
  const attack=b.attackContext(u,true);
  const enemies=b.targets(attack);
  const fits=u.star!==5||b.time+SWORD.charge+SWORD.wait+SWORD.rain<=b.timeLimit;
  if(u.star>=2&&fits&&!attack.blindOrigin&&due(b.time,u.poleReadyAt??0)&&b.canMove(u)){
    const targets=u.star<=3?enemies.filter(unit=>(unit.x-u.x)*u.direction>=-.12&&inLine(u,unit,u.x,poleLineLimit(u))):
      b.targets({...attack,melee:false});
    if(targets.length){
      startCast(b,u,u.star<=3?attack:{...attack,melee:false});
      return;
    }
  }
  if(u.cooldown>EPS)return;
  const target=enemies.find(unit=>laneGap(unit,u)===0&&
    (attack.blindOrigin||(unit.x-u.x)*u.direction>=-.25&&xGap(unit,u)<=u.range));
  if(!target)return;
  b.beginAbility(u);
  b.strike(u,target,b.damage(u));
  u.mode='bite';
  u.poleAttackAt=b.time;
  u.cooldown=u.interval;
  event(b,'attack',u);
}

export function configurePoleTargets(b,u){
  const spots=u.star===1?[[4,4]]:u.star<=3?[[4,4],[4,3],[4,2]]:[[0,1],[2,2],[4,3],[6,2],[8,4]];
  if(u.star!==3)u.speed=0;
  for(const [lane,col] of spots){
    const unit=b.addUnit('plants','pea',1,lane,col);
    Object.assign(unit,{hp:3200,maxHp:3200,speed:0,damage:0,range:0,abilityId:'bite'});
    if(u.star===1)unit.x=u.x-.75;
  }
}
