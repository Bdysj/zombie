import {RULES,cellX,laneZ} from './config.js';
import {columnAt,footprintRadius,freeBoardCell,laneGap,neighboringCells} from './board-occupancy.js';
import {EFFECTS,isAirborne} from './statuses.js';
import {startKnock} from './knock-motion.js';

const FRONT_REACH=.72;
const CONTACT_CLEARANCE=1.17;
export const CRUSH_RECOIL=.32;
const EPS=1e-8;
const ICE_LIFE=10;
const RUSH={rev:.85,brake:.57,settle:.24,scoop:.54,travelSpeed:9.8,cooldown:5,freeze:2,snowFreeze:3,ringOut:.30};
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const lerp=(from,to,t)=>from+(to-from)*t;
export const zomboniProgress=(cast,time)=>cast.phase==='rush'?cast.t:clamp((time-cast.start)/(cast.end-cast.start),0,1);
export function zomboniBroadside(cast,time){
  const t=zomboniProgress(cast,time);
  if(cast.phase==='rev')return clamp((t-.72)/.28,0,1)*cast.drift;
  if(cast.phase==='rush')return (1-.18*t)*cast.drift;
  if(cast.phase==='brake')return (1-t)*.82*cast.drift;
  return 0;
}

export function zomboniSkillInfo(star){
  const skill=[
    {name:'行驶碾压',timing:'接触时结算',steps:['沿本路行驶，车头经过敌人时造成一次碾压伤害']},
    {name:'铺冰碾压',timing:'冰道保留 10 秒',steps:['行驶时车后留下一条冰道','地面单位踩上冰道时移动速度降低 90%']},
    {name:'冰封车轮',timing:'碾压命中冰冻 2 秒',steps:['行驶时留下冰道','车头碾压命中附带冰冻']},
    {name:'加速冲撞',timing:'冲撞结束后冷却 5 秒',steps:['加速冲过本路','把沿途命中的敌人撞飞，车后留下冰道']},
    {name:'三路冰雪漂移',timing:'漂移 → 刹车 → 停稳 → 铲雪',steps:['原地轰油门，车轮打滑蓄力','车身横过来用车侧撞飞三路敌人，每个目标有 30% 概率在棋盘内碎裂退场','刹车溅出冰屑，停稳后朝前铲雪，雪粒实际命中才冰冻 3 秒']}
  ][star-1];
  return {...skill,note:star>=2?'全部冰道由共用地块状态管理。':''};
}

function emit(b,type,u,extra={}){
  b.emit(type,{id:u.id,x:u.x,lane:u.lane,direction:u.direction,...extra});
}

function iceBetween(b,u,rows,from,to){
  const start=columnAt(Math.min(from,to)),end=columnAt(Math.max(from,to));
  const cells=rows.flatMap(lane=>Array.from({length:end-start+1},(_,i)=>({lane,col:start+i})));
  b.statuses.field('slow',cells,{source:u.id,duration:ICE_LIFE});
}

function contacts(b,u,attack){
  return b.targets(attack).filter(plant=>plant.kind&&!plant.invulnerable&&!plant.vineSwallow&&
    !plant.grabbedBy&&!plant.mireSink?.full);
}

function beginRush(b,u,plants){
  const target=plants.slice().sort((a,c)=>Math.abs(a.x-u.x)-Math.abs(c.x-u.x)||a.id-c.id)[0];
  const direction=Math.sign(target.x-u.x)||u.direction;
  const five=u.star===5,center=clamp(Math.round(u.lane),five?1:0,RULES.lanes-(five?2:1));
  const rows=five?[center-1,center,center+1]:[center];
  const edge=cellX(direction<0?0:RULES.cols-1);
  const finish=five?edge-direction*1.16:edge;
  const toX=direction*(finish-u.x)>EPS?finish:u.x;
  u.direction=direction;
  const start=b.time;
  u.zomboniCast={phase:five?'rev':'rush',start,end:start+RUSH.rev,t:0,
    fromX:u.x,fromLane:u.lane,center,rows,toX,direction,drift:target.lane>=center?1:-1,
    duration:Math.max(.28,Math.abs(toX-u.x)/RUSH.travelSpeed),hitIds:[]};
  b.beginAbility(u);
  emit(b,five?'zomboniRev':'zomboniRush',u);
}

function throwTarget(b,u,target,cast){
  const origin={lane:Math.round(target.lane),col:columnAt(target.x)};
  const driftSide=origin.lane===cast.center?cast.drift:Math.sign(origin.lane-cast.center);
  const ahead=clamp(origin.col+cast.direction*2,0,RULES.cols-1);
  const primary={lane:origin.lane+driftSide,col:ahead};
  const lane={lane:origin.lane,col:ahead};
  const options=u.star===5?[primary,lane,...neighboringCells(primary),origin]:
    [lane,...neighboringCells(lane),origin];
  const landing=options.find(cell=>freeBoardCell(b,target,cell))??origin;
  if(target.hp>0)startKnock(b,u,target,landing,{kind:'zomboniKnock',duration:u.star===5?.69:.54});
}

function rushContacts(b,u,cast,oldX){
  const low=Math.min(oldX,u.x)-.19,high=Math.max(oldX,u.x)+.19;
  const reach=u.star===5?.46:FRONT_REACH;
  const attack=b.attackContext(u,true);
  const candidates=contacts(b,u,attack).filter(target=>cast.rows.includes(Math.round(target.lane))&&
    target.x>=low-(cast.direction<0?reach:0)&&target.x<=high+(cast.direction>0?reach:0)&&
    !cast.hitIds.includes(target.id));
  for(const target of candidates){
    cast.hitIds.push(target.id);
    const out=u.star===5&&b.rng()<RUSH.ringOut;
    if(out&&b.hit(target,target.hp,{source:u.id,execute:true,vanished:true})){
      const direction=cast.direction;
      b.zomboniRingouts.push({id:target.id,x:target.x,lane:target.lane,direction,start:b.time,until:b.time+1.34,
        plant:target.kind,zombie:target.type,star:target.star,facing:target.direction,ice:true,
        lateral:Math.sign(target.lane-cast.center)||cast.drift});
      emit(b,'zomboniRingOut',target,{source:u.id});
    }else{
      b.strike(u,target,b.damage(u));
      throwTarget(b,u,target,cast);
    }
    u.zomboniCrushAt=b.time;
    emit(b,'zomboniCrash',target,{source:u.id,star:u.star,direction:u.direction});
  }
}

function changePhase(b,cast,phase,duration){
  Object.assign(cast,{phase,start:b.time,end:b.time+duration});
}

function finishRush(b,u){
  if(!u.knockFlight)u.lane=Math.round(u.lane);
  delete u.zomboniCast;
  u.zomboniReadyAt=b.time+RUSH.cooldown;
}

function scoop(b,u,cast){
  emit(b,'zomboniScoop',u);
  iceBetween(b,u,cast.rows,cellX(0),cellX(RULES.cols-1));
  const attack=b.attackContext(u,false);
  const frontCol=columnAt(u.x);
  const edge=cast.direction<0?0:RULES.cols-1;
  const cols=[...new Set([frontCol,edge,clamp(frontCol+cast.direction,0,RULES.cols-1)])];
  for(const lane of cast.rows){
    for(const [i,col] of cols.entries()){
      for(let n=0;n<4;n++){
        const start=b.time+(i*.064+n*.046);
        b.zomboniSnow.push({id:b.nextId++,source:u.id,attack,start,
          landAt:start+.40+i*.074+n*.029,fromX:u.x+u.direction*.57,fromLane:u.lane+(n-1.5)*.08,
          x:cellX(col),lane,col,spread:(n-1.5)*.19});
      }
    }
  }
}

export function snowPosition(shot,time){
  const t=clamp((time-shot.start)/(shot.landAt-shot.start),0,1);
  return {x:lerp(shot.fromX,shot.x,t),lane:lerp(shot.fromLane,shot.lane,t)+Math.sin(Math.PI*t)*shot.spread,
    height:.12+Math.sin(Math.PI*t)*(1.05+Math.abs(shot.spread)*2),t};
}

function snowContact(b,shot,from,to){
  const dz=laneZ(to.lane)-laneZ(from.lane),dx=to.x-from.x;
  let first,earliest=Infinity;
  for(const target of b.targets(shot.attack)){
    if(target.invulnerable||target.mireSink?.full||target.vineSwallow)continue;
    const radius=footprintRadius(target),side=.39+radius*RULES.cell,depth=.42+radius*RULES.laneGap;
    const x=(target.x-from.x)/side,z=(laneZ(target.lane)-laneZ(from.lane))/depth;
    const vx=dx/side,vz=dz/depth;
    const t=clamp((x*vx+z*vz)/Math.max(EPS,vx*vx+vz*vz),0,1);
    if(t>=earliest||(x-t*vx)**2+(z-t*vz)**2>1)continue;
    const flight=target.knockFlight;
    const bottom=flight?.airborne?Math.sin(Math.PI*clamp((b.time-flight.started)/(flight.until-flight.started),0,1))*1.8:
      isAirborne(target,b.time)?.94:0;
    const height=lerp(from.height,to.height,t);
    if(height<bottom-.12||height>bottom+(target.kind==='nut'?.78:1.10)+radius*.70)continue;
    first=target;earliest=t;
  }
  return first;
}

export function tickZomboniSnow(b,dt){
  b.zomboniRingouts=b.zomboniRingouts.filter(flight=>flight.until>b.time+EPS);
  if(!b.zomboniSnow.length)return;
  b.zomboniSnow=b.zomboniSnow.filter(shot=>{
    if(b.time+EPS<shot.start)return true;
    const target=snowContact(b,shot,snowPosition(shot,b.time-dt),snowPosition(shot,b.time));
    if(target){
      b.applyStatus(target,EFFECTS.freeze(RUSH.snowFreeze,{source:shot.source}));
      emit(b,'zomboniSnowLand',target,{hit:true});
    }else if(b.time+EPS<shot.landAt)return true;
    else if(Math.abs(shot.spread)<.1)emit(b,'zomboniSnowLand',shot,{hit:false});
    return false;
  });
}

function advanceRush(b,u,cast,dt){
  u.mode='walk';
  if(cast.phase==='rev'){
    if(b.time+EPS>=cast.end){
      changePhase(b,cast,'rush',cast.duration);
      emit(b,'zomboniRush',u);
    }
  }else if(cast.phase==='rush'){
    cast.t=Math.min(1,cast.t+dt*b.statuses.movementFactor(u)/cast.duration);
    const t=cast.t,oldX=u.x;
    u.x=lerp(cast.fromX,cast.toX,t);
    u.lane=u.star===5?lerp(cast.fromLane,cast.center,Math.min(1,t*5))+
      Math.sin(t*Math.PI*2)*.78*cast.drift:cast.center;
    u.lane=clamp(u.lane,cast.rows[0],cast.rows.at(-1));
    u.col=columnAt(u.x);
    iceBetween(b,u,cast.rows,oldX,u.x);
    rushContacts(b,u,cast,oldX);
    if(t>=1){
      if(u.star===4)finishRush(b,u);
      else{
        changePhase(b,cast,'brake',RUSH.brake);
        emit(b,'zomboniBrake',u);
      }
    }
  }else if(cast.phase==='brake'){
    const t=zomboniProgress(cast,b.time);
    u.lane=cast.center+Math.sin(Math.PI*t)*.42*cast.drift;
    if(b.time+EPS>=cast.end){
      u.lane=cast.center;
      changePhase(b,cast,'settle',RUSH.settle);
    }
  }else if(cast.phase==='settle'){
    if(b.time+EPS>=cast.end)changePhase(b,cast,'scoop',RUSH.scoop);
  }else{
    if(!cast.scooped&&b.time+EPS>=cast.start+.15){cast.scooped=true;scoop(b,u,cast);}
    if(b.time+EPS>=cast.end)finishRush(b,u);
  }
}

export function driveZomboni(battle,vehicle,dt){
  if(!battle.canMove(vehicle)||isAirborne(vehicle,battle.time)){
    if(vehicle.zomboniCast)finishRush(battle,vehicle);
    return;
  }
  if(vehicle.zomboniCast){advanceRush(battle,vehicle,vehicle.zomboniCast,dt);return;}
  const attack=battle.attackContext(vehicle,true);
  const all=contacts(battle,vehicle,attack);
  const plants=all.filter(plant=>laneGap(vehicle,plant)===0);
  if(vehicle.star>=4&&!attack.blindOrigin&&battle.canAttack(vehicle)&&(vehicle.zomboniReadyAt??0)<=battle.time+EPS){
    const center=clamp(Math.round(vehicle.lane),vehicle.star===5?1:0,RULES.lanes-(vehicle.star===5?2:1));
    const reachable=vehicle.star===5?all.filter(plant=>Math.abs(plant.lane-center)<=1):plants;
    if(reachable.length){beginRush(battle,vehicle,reachable);return;}
  }

  const start=vehicle.x;
  const previousContacts=(vehicle.crushContacts??[]).map(contact=>{
    const plant=plants.find(target=>target.id===contact.id);
    return plant?{id:plant.id,x:plant.x,lane:plant.lane}:contact;
  }).filter(contact=>contact.lane===vehicle.lane&&Math.abs(contact.x-start)<CONTACT_CLEARANCE);
  if(!plants.length&&!previousContacts.length){delete vehicle.crushContacts;return;}

  let direction=vehicle.direction;
  const edge=cellX(direction<0?0:RULES.cols-1);
  const atEdge=direction*(edge-start)<=1e-8;
  if(atEdge){
    if(!plants.length){delete vehicle.crushContacts;return;}
    direction=-direction;
  }else if(!previousContacts.length&&!plants.some(plant=>direction*(plant.x-start)>=0)){
    direction=-direction;
  }
  // Aim beyond the board so the standard walk advances through the target cell.
  battle.walkToward(vehicle,{x:cellX(direction<0?-1:RULES.cols),lane:vehicle.lane},dt);
  const traveled=(vehicle.x-start)*direction;
  if(traveled<=0)return;
  if(vehicle.star>=2)iceBetween(battle,vehicle,[Math.round(vehicle.lane)],start-direction*.48,vehicle.x-direction*.48);
  if(!battle.canAttack(vehicle))return;

  const struck=[];
  const onPath=plants.filter(plant=>{
    const ahead=(plant.x-start)*direction;
    return ahead>=0&&ahead<=traveled+FRONT_REACH&&!previousContacts.some(contact=>contact.id===plant.id);
  });
  onPath.sort((a,b)=>(a.x-b.x)*direction||a.id-b.id);
  for(const plant of onPath){
    if(vehicle.hp<=0||plant.hp<=0)continue;
    battle.beginAbility(vehicle);
    const status=vehicle.star>=3?EFFECTS.freeze(RUSH.freeze):undefined;
    battle.strike(vehicle,plant,battle.damage(vehicle),{status});
    struck.push({id:plant.id,x:plant.x,lane:vehicle.lane});
    vehicle.zomboniCrushAt=battle.time;
    battle.emit('zomboniCrush',{id:plant.id,source:vehicle.id,x:plant.x,lane:plant.lane});
  }
  vehicle.crushContacts=[...previousContacts,...struck].filter(contact=>Math.abs(contact.x-vehicle.x)<CONTACT_CLEARANCE);
}

export function configureZomboniTargets(b,u){
  const spots=u.star>=5?[[3,3],[4,3],[5,3],[3,0],[4,0],[5,0],[1,2]]:
    u.star===4?[[4,3],[4,2],[4,1],[3,2]]:[[4,4],[4,2],[3,2]];
  if(u.star<=3)u.speed=1.65;
  for(const [lane,col] of spots){
    const target=b.addUnit('plants','pea',1,lane,col);
    Object.assign(target,{hp:6000,maxHp:6000,speed:0,damage:0,range:0,abilityId:'bite'});
  }
}
