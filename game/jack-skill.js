import {RULES,cellX,laneZ} from './config.js';
import {columnAt,footprintRadius,laneDistance,radialContactDistance,xDistance} from './board-occupancy.js';
import {isOrdinaryProjectile,projectileDelta} from './projectile-flight.js';
import {EFFECTS,isAirborne} from './statuses.js';

export const JACK='classic-jack-in-the-box';
export const JACK_RETREAT={turn:.24,speed:4.65};
const EPS=1e-8;
const CENTER=(cellX(0)+cellX(RULES.cols-1))/2;
export const JACK_SKILLS=[null,
  {name:'惊喜自爆',duration:1.5,power:1.5,rows:1,cells:1},
  {name:'弹簧惊魂拳',duration:1.5,extend:.51,reach:1.02,cells:3,power:3.5,stun:2},
  {name:'疯狂玩偶军团',duration:3,rows:1,boxes:6,release:.54,gap:.145,airTime:.42,
    firstBlast:1.80,blastGap:.185,power:2,fear:2,radius:1.04,cells:4},
  {name:'恶作剧反射匣',duration:3.5,rows:1,absorb:2,cap:30,radius:1.44,
    reflect:2.47,spread:.39,flight:.50,multiplier:1.5,power:3,finish:3.26,blind:3,cells:RULES.cols},
  {name:'禁忌开箱·末日马戏团',duration:6.6,rows:2,beats:[.08,.39,.70],throwAt:1.01,fallAt:1.47,land:2.04,openAt:2.17,
    landPower:3,spinStart:2.19,spinEnd:3.69,laserAt:2.29,laserInterval:.25,laserDuration:1.5,laserPower:.8,
    bombs:12,bombAt:2.23,bombGap:.084,bombHit:2.76,bombHitGap:.125,bombPower:1.5,bombRadius:1.11,
    collapse:4.28,holdAt:4.72,hold:.30,afterglow:.71,bowAt:5.77,curtainAt:6.26,power:8,stun:2,fear:3,burn:5,burnRate:.20}
];
export const jackBlastAt=spec=>spec.holdAt+spec.hold;
export const jackProgress=(time,a,b)=>Math.max(0,Math.min(1,(time-a)/(b-a)));
const percent=n=>Math.round(n*100)+'%';
const stageLane=(lane,rows)=>Math.max(rows,Math.min(RULES.lanes-1-rows,Math.round(lane)));
const facing=(origin,target)=>(target.x-origin.x)*origin.direction;
const clampX=x=>Math.max(cellX(0),Math.min(cellX(RULES.cols-1),x));
const emit=(b,u,type,extra={})=>b.emit(type,{id:u.id,x:u.x,lane:u.lane,direction:u.direction,star:u.star,...extra});
const strike=(b,u,target,damage,options={})=>b.strike(u,target,damage,{echo:false,...options});

export function jackInfo(star){
  const s=JACK_SKILLS[star],steps=[
    [`摇匣蓄力 ${s.duration} 秒，爆炸对周围九格造成 ${percent(s.power)} 基础伤害`,'每次登场触发一次，爆炸后退场'],
    [`摇匣三次，拳套伸出 ${s.cells} 格，命中造成 ${percent(s.power)} 伤害和 ${s.stun} 秒眩晕`],
    [`甩出 ${s.boxes} 个沿三行推进的弹跳玩偶匣，每匣爆炸造成 ${percent(s.power)} 伤害和 ${s.fear} 秒恐惧`],
    [`在 ${s.absorb} 秒内最多吸收 ${s.cap} 颗普通投射物，三行反射弹保留属性并造成 ${percent(s.multiplier)} 原伤害`,
      `终结冲击波造成 ${percent(s.power)} 基础伤害和 ${s.blind} 秒失明`],
    [`开幕倒计时，巨匣坠落造成 ${percent(s.landPower??0)} 基础伤害，双眼光束每 ${s.laserInterval??0} 秒一击`,
      `十二匣从外向内引爆，随即收束并静止 ${s.hold??0} 秒，全场终爆造成 ${percent(s.power)} 基础伤害`,
      '火光散去后，本体在原位用小匣谢幕']
  ][star-1];
  return {name:s.name,timing:`持续 ${s.duration} 秒 · 每次登场一次 · 演出结束后退场`,steps,note:''};
}

function forwardBand(cast,target,rows,cells){
  const footprint=footprintRadius(target)*RULES.cell;
  return laneDistance(target,cast.lane)<=rows&&facing(cast,target)>=-.23-footprint-EPS&&facing(cast,target)<=cells*RULES.cell+footprint+EPS;
}

function near(center,target,radius){
  return Math.hypot(xDistance(target,center.x),laneDistance(target,center.lane)*RULES.laneGap)<=radius;
}

export function circusBombs(cast){
  const spec=JACK_SKILLS[5];
  const order=[-2,2,-1,1,0,-2,2,-1,1,0,-1,1];
  return Array.from({length:spec.bombs},(_,i)=>{
    const side=i%2?1:-1,distance=4.25-Math.floor(i/2)*.72;
    return {index:i,x:CENTER+side*distance,lane:cast.stageLane+order[i],side,
      release:spec.bombAt+i*spec.bombGap,hit:spec.bombHit+i*spec.bombHitGap};
  });
}

function throwMinibox(b,u,cast,spec,index){
  const lane=cast.stageLane+index%3-1,from=cast.x+cast.direction*.32;
  b.jackPayloads.push({id:b.nextId++,type:'mini',index,source:u.id,team:u.team,attack:cast.attack,power:cast.power,
    direction:cast.direction,lane,originLane:cast.lane,from,x:from,start:cast.start+spec.release+index*spec.gap,
    until:cast.start+spec.firstBlast+index*spec.blastGap,to:clampX(cast.x+cast.direction*spec.cells*RULES.cell)});
}

function reflectedAmmo(b,u,cast,spec){
  cast.ammo.forEach((ammo,index)=>{
    const lane=cast.stageLane+index%3-1,from=cast.x+cast.direction*.43;
    const start=cast.start+spec.reflect+Math.floor(index/3)/Math.max(1,Math.ceil(cast.ammo.length/3)-1)*spec.spread;
    b.jackPayloads.push({id:b.nextId++,type:'reflect',index,source:u.id,team:u.team,attack:cast.attack,
      direction:cast.direction,lane,originLane:cast.lane,start,until:start+spec.flight,x:from,from,
      to:cellX(cast.direction>0?RULES.cols-1:0)+cast.direction*.50,ammo,
      power:ammo.damage*spec.multiplier});
  });
  emit(b,u,'jackReflect',{count:cast.ammo.length});
}

function tickCircus(b,u,cast,spec,age){
  const origin={x:CENTER,lane:cast.stageLane};
  const victims=b.targets(cast.attack);
  while(cast.beat<spec.beats.length&&age+EPS>=spec.beats[cast.beat]){
    emit(b,u,'jackCountdown',{digit:3-cast.beat++});
  }
  if(!cast.landed&&age+EPS>=spec.land){
    cast.landed=true;
    for(const target of victims)if(laneDistance(target,cast.stageLane)<=spec.rows)
      strike(b,u,target,cast.power*spec.landPower,{shieldFace:'top',feedback:'jackLand'});
    emit(b,u,'jackLand',origin);
  }
  const laserCount=Math.round(spec.laserDuration/spec.laserInterval);
  while(cast.laser<laserCount&&age+EPS>=spec.laserAt+spec.laserInterval*cast.laser){
    for(const target of victims)if(laneDistance(target,cast.stageLane)<=spec.rows)
      strike(b,u,target,cast.power*spec.laserPower,{feedback:'jackLaser'});
    emit(b,u,'jackLaser',{...origin,index:cast.laser++});
  }
  const bombs=cast.bombs;
  while(cast.sent<bombs.length&&age+EPS>=bombs[cast.sent].hit){
    const bomb=bombs[cast.sent++];
    for(const target of victims)if(near(bomb,target,spec.bombRadius))
      strike(b,u,target,cast.power*spec.bombPower,{shieldFace:'top',feedback:'jackBomb'});
    emit(b,u,'jackBomb',{...bomb});
  }
  if(!cast.holding&&age+EPS>=spec.holdAt){
    cast.holding=true;
    emit(b,u,'jackHold',origin);
  }
  if(!cast.hit&&age+EPS>=jackBlastAt(spec)){
    cast.hit=true;
    const statuses=[EFFECTS.stun(spec.stun),EFFECTS.fear(spec.fear),
      EFFECTS.burn(spec.burn,{damagePerSecond:cast.power*spec.burnRate,feedback:'jackBurn'})];
    for(const target of victims){
      target.jackFlinch={start:b.time,until:b.time+.40};
      strike(b,u,target,cast.power*spec.power,{statuses,shieldFace:'top',feedback:'jackFinale'});
    }
    emit(b,u,'jackFinale',origin);
  }
}

export function cancelJack(b,u){
  if(!u.jackCast)return;
  const star=u.jackCast.star;
  delete u.jackCast;
  if(u.hp<=0)return;
  if(star===1)retireJack(b,u);
  else beginRetreat(b,u);
}

function beginRetreat(b,u){
  if(u.jackRetreat)return;
  const direction=-u.direction;
  const edge=cellX(direction>0?RULES.cols-1:0);
  u.jackRetreat={start:b.time,from:u.x,edge,direction};
  emit(b,u,'jackRetreat');
}

export function stepJackRetreats(b,dt){
  for(const u of b.units){
    const retreat=u.jackRetreat;
    if(!retreat||u.hp<=0)continue;
    if(u.finaleLock){retreat.start+=dt;continue;}
    const distance=Math.max(0,b.time-retreat.start-JACK_RETREAT.turn)*JACK_RETREAT.speed;
    if(b.time-retreat.start+EPS<JACK_RETREAT.turn)continue;
    u.direction=retreat.direction;
    if(distance+EPS>=Math.abs(retreat.edge-retreat.from)){
      u.x=retreat.edge;
      retireJack(b,u);
    }else u.x=retreat.from+u.direction*distance;
    u.col=columnAt(u.x);
  }
}

function retireJack(b,u){
  if(u.finaleLock)return;
  // Departures release the cell without creating a death or awarding a kill.
  u.hp=0;
  emit(b,u,'jackExit');
}

function tickCast(b,u,cast,spec,age){
  const targets=()=>b.targets(cast.attack);
  if(cast.star===1&&age+EPS>=spec.duration){
    for(const target of targets())if(laneDistance(target,cast.lane)<=spec.rows&&xDistance(target,cast.x)<=spec.cells*RULES.cell+.10)
      strike(b,u,target,cast.power*spec.power,{shieldFace:'top',feedback:'jackSelfBlast'});
    emit(b,u,'jackSelfBlast');
    delete u.jackCast;
    b.hit(u,u.hp,{source:u.id,execute:true});
    if(u.hp>0)retireJack(b,u);
    return;
  }
  if(cast.star===2&&age>=spec.extend&&!cast.hit){
    const range=spec.cells*RULES.cell*jackProgress(age,spec.extend,spec.reach);
    const target=targets().filter(z=>forwardBand(cast,z,0,range/RULES.cell)&&!isAirborne(z,b.time))
      .sort((a,c)=>xDistance(a,cast.x)-xDistance(c,cast.x)||a.id-c.id)[0];
    if(target){
      cast.hit=true;cast.contact=target.x;
      strike(b,u,target,cast.power*spec.power,{status:EFFECTS.stun(spec.stun)});
      emit(b,u,'jackPunch',{x:target.x,lane:target.lane});
    }
  }
  if(cast.star===3){
    while(cast.sent<spec.boxes&&age+EPS>=spec.release+cast.sent*spec.gap)
      throwMinibox(b,u,cast,spec,cast.sent++);
  }
  if(cast.star===4){
    if(!cast.sent&&age+EPS>=spec.reflect){
      cast.sent=1;
      reflectedAmmo(b,u,cast,spec);
    }
    if(!cast.hit&&age+EPS>=spec.finish){
      cast.hit=true;
      for(const target of targets())if(forwardBand({...cast,lane:cast.stageLane},target,spec.rows,spec.cells))
        strike(b,u,target,cast.power*spec.power,{status:EFFECTS.blind(spec.blind),feedback:'jackWave'});
      emit(b,u,'jackWave',{lane:cast.stageLane});
    }
  }
  if(cast.star===5)tickCircus(b,u,cast,spec,age);
  if(age+EPS>=spec.duration)cancelJack(b,u);
}

export function tickJack(b,u){
  const cast=u.jackCast;
  if(cast){tickCast(b,u,cast,JACK_SKILLS[cast.star],b.time-cast.start);return;}
  const spec=JACK_SKILLS[u.star],attack=b.attackContext(u);
  const ready=!u.jackSpent&&!attack.blindOrigin&&b.time+spec.duration<=b.timeLimit;
  const band={x:u.x,lane:spec.rows?stageLane(u.lane,spec.rows):u.lane,direction:u.direction};
  const enemies=b.targets(attack);
  const inRange=u.star===5?enemies.length>0:enemies.some(target=>u.star===1?
    laneDistance(target,u.lane)===0&&xDistance(target,u.x)<=u.range:forwardBand(band,target,spec.rows??0,spec.cells));
  if(ready&&inRange){
    b.beginAbility(u);
    u.jackSpent=true;
    const show=u.jackCast={x:u.x,lane:u.lane,stageLane:band.lane,direction:u.direction,star:u.star,
      attack,power:u.damage,start:b.time,beat:0,laser:0,sent:0};
    if(u.star===4)show.ammo=[];
    if(u.star===5)show.bombs=circusBombs(show);
    emit(b,u,'attack',{kind:JACK});emit(b,u,'jackStart');
  }
}

const elementFor=shot=>shot.ignited?'fire':shot.kind==='frost'||shot.kind==='classic-snow-pea'?'ice':shot.butter?'butter':'pea';

export function captureJackProjectile(b,shot,dt,casters){
  if(!isOrdinaryProjectile(shot)||!Number.isFinite(shot.damage))return false;
  const [dx,dz]=projectileDelta(shot,dt),z=shot.z??laneZ(shot.lane??shot.startLane);
  if(!Number.isFinite(dx+dz+z))return false;
  const spec=JACK_SKILLS[4];
  for(const u of casters){
    const cast=u.jackCast;
    if(!cast||u.hp<=0||u.team===shot.team||b.time-cast.start>=spec.absorb||cast.ammo.length>=spec.cap)continue;
    const mouth={x:cast.x+cast.direction*.46,lane:cast.lane},distance=radialContactDistance(mouth,shot.x,z,dx,dz,spec.radius);
    if(!Number.isFinite(distance))continue;
    if(b.targets(shot.attack).some(target=>target!==u&&!target.snorkelSubmerged&&!target.reserveSubmerged&&
      radialContactDistance(target,shot.x,z,dx,dz,.25)<Math.max(0,distance-spec.radius)))continue;
    const element=elementFor(shot);
    cast.ammo.push({element,damage:shot.damage});
    shot.done=true;
    emit(b,u,'jackAbsorb',{x:shot.x,lane:z/RULES.laneGap+(RULES.lanes-1)/2,count:cast.ammo.length,element});
    return true;
  }
  return false;
}

export function stepJackPayloads(b,dt){
  b.jackPayloads=b.jackPayloads.filter(box=>{
    if(b.time<box.start)return true;
    const source=b.units.find(u=>u.id===box.source)??{id:box.source,team:box.team,x:box.from};
    const targets=b.targets(box.attack);
    if(box.type==='mini'){
      const spec=JACK_SKILLS[3],ground=box.start+spec.airTime;
      const landing=clampX(box.from+box.direction*.80);
      const air=jackProgress(b.time,box.start,ground);
      if(air<1)box.x=box.from+(landing-box.from)*air;
      else{
        const target=targets.filter(z=>laneDistance(z,box.lane)===0&&facing(box,z)>=-.19)
          .sort((a,c)=>xDistance(a,box.x)-xDistance(c,box.x)||a.id-c.id)[0];
        const desired=target?clampX(target.x-box.direction*.32):box.to;
        const next=Math.max(0,Math.min(facing(box,{x:desired}),(2.95+box.index*.18)*Math.min(dt,b.time-ground)));
        box.x=clampX((box.grounded?box.x:landing)+box.direction*next);
        box.grounded=true;
      }
      if(b.time+EPS<box.until)return true;
      for(const target of targets)if(near(box,target,spec.radius))
        strike(b,source,target,box.power*spec.power,{status:EFFECTS.fear(spec.fear),shieldFace:'top'});
      emit(b,source,'jackMiniBlast',{id:box.id,x:box.x,lane:box.lane,index:box.index});
      return false;
    }
    const old=box.x;
    box.x=box.from+(box.to-box.from)*jackProgress(b.time,box.start,box.until);
    const target=targets.filter(z=>laneDistance(z,box.lane)===0&&z.x+footprintRadius(z)*RULES.cell+.25>=Math.min(old,box.x)&&
      z.x-footprintRadius(z)*RULES.cell-.25<=Math.max(old,box.x)).sort((a,c)=>xDistance(a,old)-xDistance(c,old)||a.id-c.id)[0];
    if(target){
      const kind=box.ammo.element;
      const status=kind==='fire'?EFFECTS.burn(2,{damagePerSecond:box.power*.16}):kind==='ice'?EFFECTS.freeze(1):
        kind==='butter'?EFFECTS.stun(1.4):undefined;
      strike(b,source,target,box.power,{status,feedback:'jackReflect'});
      emit(b,source,'jackReflectedHit',{id:box.id,x:target.x,lane:target.lane,element:kind});
    }
    return !target&&b.time+EPS<box.until;
  });
  for(const u of b.units)if(u.jackFlinch?.until<=b.time)delete u.jackFlinch;
}

export function configureJackTargets(b,u){
  b.units=[u];u.speed=0;u.invulnerable=u.star>1;
  const positions=u.star===1?[[0,1],[-1,1],[1,1]]:u.star===2?[[0,3],[-1,2]]:u.star===5?
    [[-3,3],[-2,2],[-2,5],[-1,3],[0,2],[0,4],[1,2],[1,4],[2,2],[2,5],[3,4]]:
    [[-1,2],[-1,4],[0,2],[0,4],[1,2],[1,4]];
  for(const [row,distance] of positions){
    const target=b.addUnit('plants',u.star===4&&row===-1?'frost':'pea',1,
      u.lane+row,u.col+distance*u.direction);
    target.maxHp=target.hp=Math.max(1200,u.damage*26);
    target.speed=0;target.damage=7;target.cooldown=u.star===4?.08+distance*.04:55;
    if(u.star===4)target.interval=.32;
    if(u.star===1)target.x=u.x+u.direction*.68;
  }
  if(u.star===4)b.addUnit('plants','classic-torchwood',1,u.lane+1,u.col+3*u.direction);
  b.lab.resetAt=b.time+Math.max(8,JACK_SKILLS[u.star].duration+2.2);
}
