import {RULES,cellX,laneZ} from './config.js';
import {columnAt,footprintRadius,freeBoardCell,laneDistance,radialContactDistance} from './board-occupancy.js';
import {startKnock} from './knock-motion.js';
import {THREEPEATER} from './shooter-mouth.js';
import {EFFECTS} from './statuses.js';

const EPS=1e-8;
const HEADS=[-1,0,1];
const GREEN=0xb9ff63;
const ELEMENTS=Object.freeze([
  {name:'ice',color:0x77ddff,rate:.6,duration:3},
  {name:'fire',color:0xff6744,dps:.30,duration:3},
  {name:'poison',color:0x53f597,dps:.25,duration:5}
]);

export const THREEPEATER_STARS=Object.freeze([
  {name:'三线齐射',duration:.8,cooldown:5,power:1,charge:.24,rounds:3,spacing:.22,speed:15},
  {name:'交叉火力',duration:1.5,cooldown:8,power:3.5,charge:.30,rounds:3,spacing:.43,speed:13,angle:30,
    pierce:4,corrosion:.2,corrosionTime:3},
  {name:'三重元素弹幕',duration:2,cooldown:12,power:.8,charge:.47,rounds:6,spacing:.26,stagger:.065,speed:15,
    elements:ELEMENTS},
  {name:'螺旋贯穿炮',duration:2.8,cooldown:18,power:.6,charge:.55,tick:.25,maxHits:8,advance:.78,
    turnsPerSecond:2,knockback:.5,corrosion:.3,corrosionTime:4},
  {name:'三相归一·生命歼星炮',duration:5,cooldown:30,power:.8,charge:1,fusion:1,launchLead:.19,sweep:2,tick:.25,collapse:.16,
    finalePower:5,piercing:.5,stun:2,corrosion:.3,corrosionTime:5}
].map(Object.freeze));

const pct=rate=>Math.round(rate*100)+'%';
export const threepeaterEdge=direction=>cellX(direction===1?RULES.cols-1:0)+direction*RULES.cell*.5;
const inLane=lane=>lane>=0&&lane<RULES.lanes;
const forward=(cast,target)=>cast.attack.blindOrigin||(target.x-cast.x)*cast.direction>=-.25-footprintRadius(target)*RULES.cell;
const inBand=(cast,target)=>laneDistance(target,cast.lane)<=1.15;
export const threepeaterSweepAt=(spec,age)=>Math.max(0,Math.min(1,(age-spec.charge-spec.fusion)/spec.sweep));
export const threepeaterSpread=sweep=>1-Math.max(0,Math.min(1,(sweep-.54)/.33));
export const threepeaterCoreLaunch=spec=>spec.charge+spec.fusion-spec.launchLead;
export const threepeaterDrillFront=(cast,spec,age)=>cast.x+
  (threepeaterEdge(cast.direction)-cast.x)*Math.max(0,Math.min(1,(age-spec.charge)/spec.advance));
const clamp01=value=>Math.max(0,Math.min(1,value));

export function threepeaterHeadPose(cast,head,time){
  const spec=THREEPEATER_STARS[cast.star-1],age=Math.max(0,time-cast.start);
  const aim=clamp01(age/spec.charge)*clamp01((spec.duration-age)/.22);
  const shotAge=cast.star===5?age-threepeaterCoreLaunch(spec):time-cast.releases[head+1];
  const fire=shotAge>=0&&shotAge<.22?Math.sin((shotAge/.22*.86+.14)*Math.PI):0;
  const recoil=shotAge>.06&&shotAge<.26?Math.sin((shotAge-.06)/.20*Math.PI):0;
  const tension=age<spec.charge?Math.sin(age/spec.charge*Math.PI*.5):0;
  const yaw=cast.star===2&&head?spec.angle*Math.PI/180*aim:0;
  const converge=cast.star===2?.04:cast.star===4?.08:0;
  const lift=cast.star===5?aim*(1-clamp01((age-4-head*.13)/.62))*.086:0;
  return {x:fire*.065-recoil*.043-tension*.046,y:head*converge*aim+lift-fire*.018,yaw,
    roll:head*(cast.star===2?.18:cast.star===4?.22:0)*aim-lift*1.6};
}

export function threepeaterSkillInfo(star){
  const s=THREEPEATER_STARS[star-1];
  const steps=[
    s=>['三个头部同时后收蓄力',`向相邻三行各打出 ${s.rounds} 颗强化豌豆，每颗造成 ${pct(s.power)} 基础攻击力伤害`],
    s=>[`上下两个头部向内转 ${s.angle}°，连续发射 ${s.rounds} 轮交叉弹幕`,
     `每轮融合成巨型豌豆，造成 ${pct(s.power)} 基础攻击力伤害，最多贯穿 ${s.pierce} 个敌人`,
     `使目标防御降低 ${pct(s.corrosion)}，持续 ${s.corrosionTime} 秒`],
    s=>['上路寒冰、中路火焰、下路剧毒，三个头部依次射击',
     `每路 ${s.rounds} 颗，每颗造成 ${pct(s.power)} 基础攻击力伤害`,
     '寒冰减速40%持续3秒，火焰每秒30%灼烧持续3秒，剧毒每秒25%毒伤持续5秒'],
    s=>['三头聚能，三道光束缠绕成向前推进的钻头，每秒旋转两周',
     `相邻三行每 ${s.tick} 秒结算 ${pct(s.power)} 基础攻击力伤害，每个目标最多 ${s.maxHits} 次`,
     `击退 ${s.knockback} 格，防御降低 ${pct(s.corrosion)}，持续 ${s.corrosionTime} 秒`],
    s=>['扎根蓄力 → 三核心公转两周并融合 → 战场中央展开三角炮阵',
     `三道光束扫过相邻三条完整行道，每 ${s.tick} 秒造成 ${pct(s.power)} 基础攻击力伤害，最终汇入中路`,
     `终结冲击波造成 ${pct(s.finalePower)} 基础攻击力伤害，眩晕 ${s.stun} 秒、腐蚀 ${s.corrosionTime} 秒，技能无视 ${pct(s.piercing)} 防御`]
  ][star-1](s);
  return {name:s.name,timing:`持续 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps,note:'技能结束后恢复普通三线射击。'};
}

export function threepeaterPhase(cast,time){
  const s=THREEPEATER_STARS[cast.star-1],age=time-cast.start;
  if(age<s.charge)return '三头蓄力';
  if(cast.star===5){
    if(age<s.charge+s.fusion)return '核心公转融合';
    if(age<s.charge+s.fusion+s.sweep)return '三相光束扫射';
    return '能量坍缩';
  }
  return ['三线齐射','交叉火力','三重元素弹幕','螺旋贯穿'][cast.star-1];
}

function spawnShot(b,u,cast,spec,head,style){
  const lane=cast.lane+head;
  const element=spec.elements?.[head+1];
  cast.releases[head+1]=b.time;
  u.classicActionAt=b.time;
  const cross=style==='cross';
  const edge=threepeaterEdge(cast.direction);
  const merge=cross?Math.min(RULES.laneGap/Math.tan(spec.angle*Math.PI/180),Math.max(.20,Math.abs(edge-cast.x)*.81)):0;
  const decay=cross?Math.hypot(merge,RULES.laneGap)/spec.speed:0;
  b.projectiles.push({id:b.nextId++,kind:THREEPEATER,mode:'threepeater',style,element:element?.name,
    color:element?.color??GREEN,source:u.id,team:u.team,attack:cast.attack,direction:cast.direction,star:cast.star,
    t:0,lastAt:b.time,launchAt:b.time,damage:cast.power*spec.power,basePower:cast.power,speed:spec.speed,head,
    startX:cast.x,startLane:cast.lane,lane,x:cast.x,z:laneZ(lane),edge,hitIds:[],
    ...(cross?{mergeX:cast.x+cast.direction*merge,mergeLane:cast.lane,decay}:{})});
  b.emit('threepeaterMuzzle',{id:u.id,x:cast.x,lane:cast.lane,head,color:element?.color??GREEN});
}

function shotPlans(star,spec,lane){
  const plans=[];
  for(let round=0;round<spec.rounds;round++){
    for(const head of HEADS){
      if(star!==2&&!inLane(lane+head))continue;
      plans.push({head,at:spec.charge+round*spec.spacing+(spec.stagger??0)*(head+1)});
    }
  }
  return plans;
}

function affect(b,u,cast,spec,target,power,{final=false,at=b.time,allLanes=false}={}){
  const amount=cast.power*power;
  const statuses=[];
  if(spec.corrosion&&(cast.star!==5||final))statuses.push(EFFECTS.corrosion(spec.corrosionTime,{defenseReduction:spec.corrosion}));
  if(final)statuses.push(EFFECTS.stun(spec.stun));
  b.strike(u,target,amount,{at,armorPiercing:spec.piercing?amount*spec.piercing:0,statuses,
    shieldFace:(allLanes?Math.sign(target.x-cellX((RULES.cols-1)/2))||cast.direction:cast.direction)*target.direction>0?'rear':'front',
    feedback:final?'threepeaterFinale':'threepeater'});
  if(!target.invulnerable)b.emit('threepeaterImpact',{id:target.id,x:target.x,lane:target.lane,star:cast.star,final,color:final?0xe1ff88:GREEN});
}

function drillTick(b,u,cast,spec,age){
  const front=threepeaterDrillFront(cast,spec,age);
  for(const target of b.targets(cast.attack)){
    if(target.invulnerable||!inBand(cast,target)||!forward(cast,target)||
      (target.x-front)*cast.direction>.28+footprintRadius(target)*RULES.cell)continue;
    const hits=cast.hitCounts[target.id]??0;
    if(hits>=spec.maxHits)continue;
    cast.hitCounts[target.id]=hits+1;
    affect(b,u,cast,spec,target,spec.power,{at:cast.start+age});
    if(hits||target.hp<=0||target.knockFlight||target.chargeHeldBy)continue;
    const extent=footprintRadius(target);
    const x=Math.max(cellX(extent),Math.min(cellX(RULES.cols-1-extent),target.x+cast.direction*spec.knockback*RULES.cell));
    const landing={x,col:columnAt(x),lane:Math.round(target.lane)};
    if((x-target.x)*cast.direction>EPS&&freeBoardCell(b,target,landing)){
      startKnock(b,u,target,landing,{kind:'threepeaterKnock',duration:.24,airborne:false});
    }
  }
}

function cannonTick(b,u,cast,spec,age){
  const spread=threepeaterSpread(threepeaterSweepAt(spec,age));
  for(const target of b.targets(cast.attack)){
    if(inBand(cast,target)&&HEADS.some(head=>inLane(cast.lane+head)&&laneDistance(target,cast.lane+head*spread)<=.43)){
      affect(b,u,cast,spec,target,spec.power,{at:cast.start+age,allLanes:true});
    }
  }
}

export function tickThreepeater(b,u){
  let cast=u.skill?.kind===THREEPEATER?u.skill:null;
  const spec=THREEPEATER_STARS[u.star-1];
  if(!cast){
    if(b.time+EPS<(u.threepeaterReadyAt??0))return false;
    const aim={x:u.x,lane:u.lane,direction:u.direction,attack:b.attackContext(u)};
    if(!b.targets(aim.attack).some(target=>inBand(aim,target)&&(u.star===5||forward(aim,target))))return false;
    b.beginAbility(u);
    delete u.classicBurst;
    cast=u.skill={kind:THREEPEATER,star:u.star,...aim,start:b.time,end:b.time+spec.duration,
      power:b.damage(u),releases:[-1,-1,-1],shotIndex:0,hitCounts:{},
      ...(spec.rounds?{plans:shotPlans(u.star,spec,aim.lane)}:{tickIndex:0})};
    u.threepeaterReadyAt=cast.end+spec.cooldown;
  }
  const age=b.time-cast.start;
  if(cast.plans){
    while(cast.plans[cast.shotIndex]?.at<=age+EPS){
      const {head}=cast.plans[cast.shotIndex++];
      spawnShot(b,u,cast,spec,head,cast.star===2?'cross':'pea');
    }
  }else{
    const first=spec.charge+(spec.fusion??0),last=spec.sweep?first+spec.sweep:spec.duration;
    if(spec.sweep&&!cast.coreLaunched&&age+EPS>=threepeaterCoreLaunch(spec)){
      cast.coreLaunched=true;
      u.classicActionAt=b.time;
      for(const head of HEADS)b.emit('threepeaterMuzzle',{id:u.id,x:u.x,lane:u.lane,head,color:0xdfff85});
    }
    let tick=first+cast.tickIndex*spec.tick;
    while(tick<last-EPS&&tick<=age+EPS){
      if(cast.tickIndex++===0){
        cast.releases.fill(b.time);
        u.classicActionAt=b.time;
        b.emit('threepeaterBeam',{id:u.id,x:u.x,lane:u.lane,star:u.star});
      }
      if(cast.star===4)drillTick(b,u,cast,spec,tick);
      else cannonTick(b,u,cast,spec,tick);
      tick=first+cast.tickIndex*spec.tick;
    }
    if(spec.sweep&&age+EPS>=last+spec.collapse&&!cast.finale){
      cast.finale=true;
      const x=cellX((RULES.cols-1)/2);
      b.emit('threepeaterFinale',{id:u.id,x,lane:cast.lane});
      for(const target of b.targets(cast.attack).filter(target=>inBand(cast,target))){
        affect(b,u,cast,spec,target,spec.finalePower,{final:true,at:cast.start+last+spec.collapse,allLanes:true});
      }
    }
  }
  if(b.time+EPS>=cast.end){u.skill=null;return false;}
  return true;
}

export function stepThreepeaterShot(b,shot,dt){
  const spec=THREEPEATER_STARS[shot.star-1];
  const elapsed=Math.max(0,Math.min(dt,b.time-shot.lastAt));
  if(elapsed<=EPS)return;
  shot.t+=elapsed;
  shot.lastAt=b.time;
  const oldX=shot.x;
  if(shot.style==='cross'){
    const p=Math.min(1,shot.t/shot.decay);
    shot.x=shot.startX+(shot.mergeX-shot.startX)*p;
    shot.z=laneZ(shot.lane+(shot.mergeLane-shot.lane)*p);
    if(p<1)return;
    shot.done=true;
    if(shot.head===0){
      b.emit('threepeaterFusion',{x:shot.x,lane:shot.mergeLane});
      b.projectiles.push({...shot,id:b.nextId++,style:'fusion',head:0,done:false,t:0,startX:shot.x,lane:shot.mergeLane});
    }
    return;
  }
  const fusion=shot.style==='fusion';
  const endX=oldX+shot.direction*shot.speed*elapsed;
  shot.x=shot.direction===1?Math.min(shot.edge,endX):Math.max(shot.edge,endX);
  const contacts=b.targets(shot.attack).filter(target=>!target.invulnerable&&!shot.hitIds.includes(target.id)&&
    (!target.dolphinSubmerged||shot.attack.airborne)&&(!target.reserveSubmerged||!b.canMove(target)))
    .map(target=>({target,distance:radialContactDistance(target,oldX,shot.z,shot.x-oldX,0,fusion?.56:.33)}))
    .filter(({distance})=>Number.isFinite(distance)).sort((a,c)=>a.distance-c.distance||a.target.id-c.target.id);
  const source=b.units.find(u=>u.id===shot.source);
  for(const {target} of contacts){
    const element=spec.elements?.[shot.head+1];
    const status=fusion?EFFECTS.corrosion(spec.corrosionTime,{defenseReduction:spec.corrosion}):
      element?.name==='ice'?EFFECTS.slow(element.duration,{speedFactor:element.rate}):
      element?EFFECTS[element.name==='fire'?'burn':'poison'](element.duration,{damagePerSecond:shot.basePower*element.dps}):undefined;
    const options={shieldFace:shot.direction*target.direction>0?'rear':'front',status,feedback:'threepeater'};
    if(source)b.strike(source,target,shot.damage,options);
    else b.hit(target,shot.damage,{...options,source:shot.source,sourceTeam:shot.team});
    shot.hitIds.push(target.id);
    b.emit('threepeaterImpact',{id:target.id,x:target.x,lane:target.lane,star:shot.star,element:shot.element,color:shot.color});
    if(shot.hitIds.length>=(fusion?spec.pierce:1)){shot.done=true;break;}
  }
  if(Math.abs(shot.x-shot.edge)<EPS)shot.done=true;
}

export function configureThreepeaterTargets(b,host){
  const team=host.team==='plants'?'zombies':'plants',kind=team==='zombies'?'normal':'pea';
  for(const col of [3,4,5,6]){
    for(const head of HEADS){
      if(!inLane(host.lane+head)||col===4&&head!==0||col===6&&head!==0)continue;
      const target=b.addUnit(team,kind,1,host.lane+head,host.direction===1?col:RULES.cols-1-col);
      target.maxHp=target.hp=Math.round(host.damage*(host.star===5&&col<5?7.5:16));
      target.damage=0;target.speed=0;target.range=0;target.cooldown=60;
    }
  }
}
