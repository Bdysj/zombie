import {RULES,SNAPPING_VINE,cellX} from './config.js';
import {columnAt,coversCell,footprintRadius,laneDistance,laneGap,xGap} from './board-occupancy.js';

const EPS=1e-8;
const BITE_AT=.52;
const BITE_END=.94;
const SWALLOW_TIME=.30;
const SPIT_AT=1;
const BURST_TIME=.52;
const MAX_PARTS=20;
const ROLL_SPEED=7.7;
const ROLL_INTERVAL=.62;
const FULL_DURATION=10;
const FULL_COOLDOWN=10;
const CRUSH_DELAY=.23;
export const VINE_GATHER_STEP=.34;
export const VINE_GATHER_TRAVEL=.86;
export const VINE_BREAK_TIME=1.05;
export const VINE_PARTS=['leftArm','rightArm','leftLeg','rightLeg','hand','boot','shoulder','hide'];
const DETACHABLE=VINE_PARTS.slice(0,4);
const biteChance=[0,0,.2,.3];

export function vineSkillInfo(star){
  return [null,
    {name:'咬合',timing:'近身咬合',steps:['锁定本路近身敌人','张嘴咬合，命中时结算伤害'],note:'每口造成一次面板伤害。'},
    {name:'巨口吞食',timing:'张嘴 → 咬合 → 吞咽',steps:['扩大嘴部，咬住本路近身目标','每次命中有20%概率把目标拉入口中吞掉'],note:'吞食时目标会随吞咽动作缩入嘴部。'},
    {name:'三路巨口',timing:'前方3×3格 · 独立判定吞食',steps:['嘴部增大后咬住前方三行、三列内的敌人','每个被咬中的目标各有30%概率被吞掉'],note:'棋盘边缘自动截断咬合范围。'},
    {name:'碎肢喷射',timing:'蓄力1秒 → 两行喷射 → 冷却6秒',steps:['蓄力后向前沿两行连续喷出随机碎片','碎片沿途命中，造成伤害、中毒3秒和眩晕1秒'],note:'连续命中会叠加中毒和眩晕的持续时间。'},
    {name:'滚动聚怪',timing:'蓄力1秒 → 五片聚合 → 满20片后重砸10秒 → 冷却10秒',steps:['抛出五片，落地后按到中心的距离依次滚入','每次撞击覆盖2×2格，吸收命中目标的部件并增伤','满20片后连续重砸秒杀撞击主目标，10秒后解体'],note:'部件入球才计数，初始五片计入上限。解体时开始冷却。'},
  ][star];
}

const ready=(time,deadline)=>time+EPS>=deadline;
const colLimit=RULES.cols-1,laneLimit=RULES.lanes-1;
const point=unit=>({x:unit.x,lane:unit.lane});
const distance=(a,b)=>Math.hypot(a.x-b.x,(a.lane-b.lane)*RULES.laneGap);
const rangeOf=(caster,target)=>xGap(caster,target)<=caster.range&&laneGap(caster,target)===0;
const closeAim=(caster,target)=>Math.hypot(xGap(caster,target),laneGap(caster,target)*RULES.laneGap)<=caster.range+.65;
const isForward=(caster,target,direction)=>(target.x-caster.x)*direction>=-.12-footprintRadius(target)*RULES.cell;

function choose(items,count,rng){
  const pool=items.slice();
  return Array.from({length:Math.min(count,pool.length)},()=>pool.splice(Math.floor(rng()*pool.length),1)[0]);
}

function biteTargets(b,u,skill){
  const targets=b.targets(skill.attack);
  if(skill.star<3)return targets.filter(t=>t.id===skill.targetId&&
    (skill.diagonal?closeAim(u,t):rangeOf(u,t)&&isForward(u,t,skill.direction)));
  const col=columnAt(u.x),cells=[];
  for(let lane=Math.max(0,u.lane-1);lane<=Math.min(laneLimit,u.lane+1);lane++){
    for(let step=1;step<=3;step++){
      const at=col+step*skill.direction;
      if(at>=0&&at<=colLimit)cells.push({lane,col:at});
    }
  }
  return targets.filter(t=>cells.some(cell=>coversCell(t,cell)));
}

function bite(b,u,skill){
  for(const target of biteTargets(b,u,skill)){
    if(target.vineSwallow)continue;
    if(biteChance[skill.star]&&!target.invulnerable&&b.rng()<biteChance[skill.star]){
      b.releaseGrabbed(target);
      b.cancelSkill(target);
      target.vineSwallow={source:u.id,start:b.time,until:b.time+SWALLOW_TIME};
      b.emit('vineGrab',{id:u.id,targetId:target.id,x:target.x,lane:target.lane});
    }else b.strike(u,target,b.damage(u));
  }
  b.emit('vineSnap',{id:u.id,x:u.x,lane:u.lane});
}

function chooseRows(u,targets,direction){
  const neighbors=[u.lane-1,u.lane+1].filter(lane=>lane>=0&&lane<=laneLimit);
  const count=lane=>targets.filter(target=>isForward(u,target,direction)&&laneDistance(target,lane)===0).length;
  neighbors.sort((a,c)=>count(c)-count(a)||a-c);
  return [u.lane,neighbors[0]];
}

function spitRows(b,u,skill){
  const toX=cellX(skill.direction>0?colLimit:0);
  const damage=b.damage(u)*.52;
  for(const [row,lane] of skill.rows.entries())for(let index=0;index<3;index++){
    const start=b.time+index*.14+row*.045;
    b.vineFragments.push({id:b.nextId++,source:u.id,attack:skill.attack,direction:skill.direction,lane,
      fromX:u.x,toX,fromLane:u.lane,start,until:start+Math.max(.15,Math.abs(toX-u.x)/11),x:u.x,
      part:VINE_PARTS[Math.floor(b.rng()*VINE_PARTS.length)],damage,hitIds:[]});
  }
  b.emit('vineSpit',{id:u.id,x:u.x,lane:u.lane});
}

function summon(b,u,skill){
  const parts=choose(VINE_PARTS,5,b.rng);
  const slots=choose(Array.from({length:RULES.lanes*RULES.cols},(_,i)=>i),5,b.rng);
  const seeds=slots.map((slot,i)=>({part:parts[i],index:i,fromX:u.x,fromLane:u.lane,
    x:cellX(slot%RULES.cols),lane:Math.floor(slot/RULES.cols),start:b.time+i*.045,until:b.time+.56+i*.095}));
  const center={x:seeds.reduce((sum,seed)=>sum+seed.x,0)/seeds.length,lane:seeds.reduce((sum,seed)=>sum+seed.lane,0)/seeds.length};
  seeds.sort((a,c)=>distance(a,center)-distance(c,center)||a.index-c.index);
  const gatherAt=Math.max(...seeds.map(seed=>seed.until))+.34;
  b.vineRollers.push({id:b.nextId++,source:u.id,attack:skill.attack,...center,seeds,parts:[],damage:b.damage(u),
    phase:'seeds',gatherAt,rollAt:gatherAt+(seeds.length-1)*VINE_GATHER_STEP+VINE_GATHER_TRAVEL,
    angle:0,readyAt:0,targetId:null,visited:[],incoming:[]});
  b.emit('vineSpit',{id:u.id,x:u.x,lane:u.lane});
}

export function tickVine(b,u){
  const active=u.skill;
  if(active){
    if(!active.fired&&ready(b.time,active.actionAt)){
      active.fired=true;
      if(active.star<=3)bite(b,u,active);
      else if(active.star===4)spitRows(b,u,active);
      else summon(b,u,active);
    }
    if(ready(b.time,active.until)){
      u.skill=null;
      u.cooldown=active.star===4?6:Math.max(0,u.interval-BITE_END);
    }
    return;
  }
  if(u.cooldown>EPS||(u.star===5&&(!ready(b.time,u.vineReadyAt??0)||b.vineRollers.some(roller=>roller.source===u.id))))return;
  const star=u.star,attack=b.attackContext(u,star<=3);
  const targets=b.targets(attack).filter(target=>!target.vineSwallow).sort((a,c)=>distance(u,a)-distance(u,c)||a.id-c.id);
  const closest=targets[0];
  if(!closest)return;
  const direction=attack.blindOrigin?(Math.sign(closest.x-u.x)||u.direction):u.direction;
  const state={kind:SNAPPING_VINE,star,direction,attack,start:b.time};
  if(star<3){
    const aimed=u.autoSkillTarget;
    const target=aimed?targets.find(t=>t.id===aimed.id&&closeAim(u,t)):
      targets.find(t=>rangeOf(u,t)&&isForward(u,t,direction));
    if(!target)return;
    state.targetId=target.id;
    state.diagonal=Boolean(aimed);
  }else if(star===3){if(!biteTargets(b,u,state).length)return;}
  else if(star===4){
    state.rows=chooseRows(u,targets,direction);
    if(!targets.some(t=>isForward(u,t,direction)&&state.rows.some(lane=>laneDistance(t,lane)===0)))return;
  }
  b.beginAbility(u);
  u.skill={...state,fired:false,actionAt:b.time+(star<=3?BITE_AT:SPIT_AT),until:b.time+(star<=3?BITE_END:SPIT_AT+BURST_TIME)};
  b.emit('skillStart',{id:u.id,kind:SNAPPING_VINE,x:u.x,lane:u.lane,star});
}

function stepSwallows(b){
  for(const target of b.units){
    const swallow=target.vineSwallow;
    if(!swallow)continue;
    const source=b.units.find(unit=>unit.id===swallow.source);
    if(target.hp<=0||!source||source.hp<=0||source.skill?.kind!==SNAPPING_VINE){delete target.vineSwallow;continue;}
    if(!ready(b.time,swallow.until))continue;
    delete target.vineSwallow;
    if(b.hit(target,target.hp,{source:source.id,execute:true,swallowed:true})){
      b.emit('vineEat',{id:source.id,targetId:target.id,x:source.x,lane:source.lane});
    }
  }
}

function stepFragments(b){
  for(const shot of b.vineFragments){
    if(!ready(b.time,shot.start))continue;
    const t=Math.min(1,(b.time-shot.start)/(shot.until-shot.start));
    const old=shot.x;
    shot.x=shot.fromX+(shot.toX-shot.fromX)*t;
    for(const target of b.targets(shot.attack)){
      if(target.invulnerable||target.vineSwallow||shot.hitIds.includes(target.id)||laneDistance(target,shot.lane)!==0)continue;
      const width=footprintRadius(target)*RULES.cell+.32;
      if(target.x+width<Math.min(old,shot.x)||target.x-width>Math.max(old,shot.x))continue;
      const source=b.units.find(unit=>unit.id===shot.source)??{id:shot.source,x:shot.fromX};
      shot.hitIds.push(target.id);
      b.strike(source,target,shot.damage,{status:{kind:'stun',duration:1,extend:true}});
      if(target.hp>0)b.applyStatus(target,{kind:'poison',source:shot.source,duration:3,damagePerSecond:shot.damage*.28,extend:true});
      b.emit('vineFragmentHit',{id:target.id,x:target.x,lane:target.lane});
    }
  }
  if(b.vineFragments.length)b.vineFragments=b.vineFragments.filter(shot=>!ready(b.time,shot.until));
}

function impactCells(target,roller){
  const lane=Math.round(target.lane),col=columnAt(target.x);
  const pick=(at,limit,delta)=>at===0?1:at===limit?at-1:at+(delta<0?-1:1);
  const nextLane=pick(lane,laneLimit,roller.lane-lane),nextCol=pick(col,colLimit,roller.x-target.x);
  return [{lane,col},{lane,col:nextCol},{lane:nextLane,col},{lane:nextLane,col:nextCol}];
}

function rollImpact(b,roller,target,targets,heavy=false){
  const collecting=roller.parts.length<MAX_PARTS;
  const damage=roller.damage*(.65+.075*roller.parts.length);
  const cells=impactCells(target,roller);
  const victims=[target,...targets.filter(unit=>unit!==target&&cells.some(cell=>coversCell(unit,cell)))];
  const source=b.units.find(unit=>unit.id===roller.source)??{id:roller.source,x:roller.x};
  if(heavy)b.hit(target,target.hp,{source:source.id,execute:true,vanished:true});
  for(const victim of victims){
    if(victim.hp<=0)continue;
    b.strike(source,victim,damage,{shieldFace:null,echo:!collecting,
      ...(collecting&&{damageCap:Math.max(0,victim.hp-1)})});
    if(roller.parts.length+roller.incoming.length>=MAX_PARTS||victim.hp<=0)continue;
    const available=DETACHABLE.filter(part=>!victim.vineLostParts?.includes(part));
    if(!available.length)continue;
    const part=available[Math.floor(b.rng()*available.length)];
    (victim.vineLostParts??=[]).push(part);
    const start=b.time+roller.incoming.length*.11;
    roller.incoming.push({id:b.nextId++,part,x:victim.x,lane:victim.lane,start,until:start+.72});
  }
  b.emit('vineRollHit',{id:roller.id,targetId:target.id,x:target.x,lane:target.lane,cells,parts:roller.parts.length,heavy,execute:heavy&&target.hp<=0});
  roller.visited.push(target.id);
  roller.targetId=null;
  roller.readyAt=Math.max(b.time+ROLL_INTERVAL,roller.incoming.at(-1)?.until??0);
}

function stepRoller(b,roller,dt){
  if(roller.phase==='break')return;
  if(roller.phase!=='roll'){
    if(ready(b.time,roller.rollAt)){
      roller.phase='roll';roller.parts=roller.seeds.map(seed=>seed.part);delete roller.seeds;
      b.emit('vineAssemble',{id:roller.id,x:roller.x,lane:roller.lane});
    }else if(ready(b.time,roller.gatherAt))roller.phase='gather';
    return;
  }
  if(roller.incoming.length){
    while(roller.incoming.length&&ready(b.time,roller.incoming[0].until)){
      const part=roller.incoming.shift();
      roller.parts.push(part.part);
      b.emit('vineAbsorb',{id:roller.id,part:part.part,x:roller.x,lane:roller.lane});
      if(roller.parts.length===MAX_PARTS){
        roller.fullAt=b.time;roller.fullUntil=b.time+FULL_DURATION;
        b.emit('vineFull',{id:roller.id,x:roller.x,lane:roller.lane});
      }
    }
    if(roller.incoming.length)return;
  }
  if(roller.fullUntil&&ready(b.time,roller.fullUntil)){
    roller.phase='break';roller.breakAt=b.time;roller.removeAt=b.time+VINE_BREAK_TIME;
    const caster=b.units.find(unit=>unit.id===roller.source);
    if(caster)caster.vineReadyAt=b.time+FULL_COOLDOWN;
    b.emit('vineBreak',{id:roller.id,x:roller.x,lane:roller.lane});
    return;
  }
  const targets=b.targets(roller.attack).filter(unit=>!unit.invulnerable&&!unit.vineSwallow);
  if(roller.crush){
    if(!ready(b.time,roller.crush.until))return;
    const target=targets.find(unit=>unit.id===roller.crush.targetId);
    roller.crush=null;
    if(target&&distance(target,roller)<=.78){rollImpact(b,roller,target,targets,true);return;}
  }
  if(!targets.length){roller.targetId=null;return;}
  let target=targets.find(unit=>unit.id===roller.targetId);
  if(!target){
    targets.sort((a,c)=>distance(a,roller)-distance(c,roller)||a.id-c.id);
    target=targets.find(unit=>!roller.visited.includes(unit.id));
    if(!target){roller.visited=[];target=targets[0];}
    roller.targetId=target.id;
  }
  const dx=target.x-roller.x,dLane=target.lane-roller.lane;
  const gap=Math.hypot(dx,dLane*RULES.laneGap),travel=Math.min(gap,ROLL_SPEED*dt);
  if(gap>EPS){
    roller.x+=dx*travel/gap;
    roller.lane+=dLane*travel/gap;
    roller.heading=Math.atan2(dLane*RULES.laneGap,dx);
    roller.angle+=travel/(.43+roller.parts.length*.025);
  }
  if(gap-travel>.32||!ready(b.time,roller.readyAt))return;
  if(roller.fullUntil)roller.crush={targetId:target.id,start:b.time,until:b.time+CRUSH_DELAY};
  else rollImpact(b,roller,target,targets);
}

export function stepVines(b,dt){
  stepSwallows(b);
  stepFragments(b);
  for(const roller of b.vineRollers)stepRoller(b,roller,dt);
  if(b.vineRollers.some(roller=>roller.removeAt&&ready(b.time,roller.removeAt)))b.vineRollers=b.vineRollers.filter(roller=>!roller.removeAt||!ready(b.time,roller.removeAt));
}
