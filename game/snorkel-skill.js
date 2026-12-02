import {RULES,cellX,laneZ} from './config.js';
import {columnAt,footprintRadius,laneDistance,laneGap,radialContactDistance,setCell,xGap} from './board-occupancy.js';
import {EFFECTS,isAirborne} from './statuses.js';
import {isLob,isOrdinaryProjectile,projectileDelta} from './projectile-flight.js';

export const SNORKEL='classic-snorkel';
export const SNORKEL_SKILLS=[null,
  {name:'破水突袭',duration:1,cooldown:6,reach:1.55,dive:0,surface:.43,hit:.60,power:2},
  {name:'窒息水泡',duration:1.5,cooldown:10,cells:3,shots:[.19,.43,.67],travel:.79,power:1.5,suffocation:2},
  {name:'幽灵潜航',duration:2.5,cooldown:15,cells:2,dive:.27,surface:1.65,hit:1.90,
    decoys:3,decoyEnd:2.24,power:3,blind:4,missChance:.5},
  {name:'深海负压',duration:3,cooldown:20,rows:1,cells:3,dive:.30,fire:1.55,travel:.88,vortexRadius:1.44,absorb:.5,
    power:3.5,blast:2,blastCells:1.35,attackSlow:.30,slowTime:5},
  {name:'深渊降临·无尽沉没',duration:5,cooldown:35,rows:1,dive:.69,field:1.16,ghostScale:8,
    ghostIn:.72,ghostOut:1.58,jets:[1.65,2.04,2.43,2.82],jetSpacing:.15,jetLift:.38,jetPower:1,
    converge:3.14,collapse:3.70,pause:.30,surgeTime:.52,surface:4.55,emerged:4.75,adjustAt:4.76,
    power:6,attackSlow:.40,shotFactor:.50,suffocation:3,stun:2,corrosion:5,defenseReduction:.20}
];
const EPS=1e-8;
const CLEARANCE=.69;
const FIELD_WIDTH=RULES.cols*RULES.cell;
const CENTER=(cellX(0)+cellX(RULES.cols-1))/2;
export const snorkelProgress=(time,from,to)=>Math.max(0,Math.min(1,(time-from)/(to-from)));
export const snorkelBlastAt=spec=>spec.collapse+spec.pause;
const domainLane=(lane,rows)=>Math.max(rows,Math.min(RULES.lanes-1-rows,Math.round(lane)));
const percent=amount=>Math.round(100*amount)+'%';

export function snorkelInfo(star){
  const spec=SNORKEL_SKILLS[star];
  const steps=[null,
    ()=>['贴着水面加速潜行，破水抓咬前方植物',`造成 ${percent(spec.power)} 基础伤害，随后继续普通啃咬`],
    ()=>[`从呼吸管依次喷出 ${spec.shots.length} 枚气泡，各向前漂浮 ${spec.cells} 格`,
      `气泡命中造成 ${percent(spec.power)} 伤害，并包裹目标、阻止普攻 ${spec.suffocation} 秒`],
    ()=>[`分出 ${spec.decoys} 个会吸引普通投射物的残影，本体潜行最多 ${spec.cells} 格`,
      `潜航期间免疫普通投射物，破水造成 ${percent(spec.power)} 伤害及 ${spec.blind} 秒失明，普攻命中率降低 ${percent(spec.missChance)}`],
    ()=>[`旋转 1080° 聚成漩涡，吸收 ${percent(spec.absorb)} 经过的普通投射物`,
      `水球向前三行推进 ${spec.cells} 格，命中造成 ${percent(spec.power)} 伤害，终点爆炸造成 ${percent(spec.blast)} 伤害`,
      `命中植物攻速降低 ${percent(spec.attackSlow)}，持续 ${spec.slowTime} 秒`],
    ()=>[`三行完整领域内植物攻速降低 ${percent(spec.attackSlow)}，普通投射物减速 ${percent(1-spec.shotFactor)}`,
      `${spec.ghostScale} 倍深海虚影游过战场，${spec.jets.length} 段水柱各造成 ${percent(spec.jetPower)} 伤害`,
      `水球内缩后停顿 ${spec.pause} 秒，海啸造成 ${percent(spec.power)} 伤害，窒息 ${spec.suffocation} 秒、眩晕 ${spec.stun} 秒、腐蚀 ${spec.corrosion} 秒`]
  ][star];
  return {name:spec.name,timing:`持续 ${spec.duration} 秒 · 冷却 ${spec.cooldown} 秒`,steps:steps(),
    note:star===5?'水柱抬升只影响画面，领域消散后恢复正常对局。':''};
}

const emit=(b,u,type,extra={})=>b.emit(type,{id:u.id,x:u.x,lane:u.lane,direction:u.direction,star:u.star,...extra});
const sorted=(u,v)=>xGap(u,v);
const ahead=(from,unit)=>(unit.x-from.x)*from.direction;
const frontEdge=(cast,unit)=>ahead(cast,unit)-footprintRadius(unit)*RULES.cell;
function inFront(unit,cast,distance,rows=0){
  return laneDistance(unit,cast.lane)<=rows&&frontEdge(cast,unit)<=distance+EPS&&
    ahead(cast,unit)+footprintRadius(unit)*RULES.cell>=-.26;
}
function inDomain(unit,cast){
  return unit.lane>=-.5&&unit.lane<=RULES.lanes-.5&&laneDistance(unit,cast.domainLane)<=cast.rows+.5&&
    Math.abs(unit.x-CENTER)<=FIELD_WIDTH/2+footprintRadius(unit)*RULES.cell;
}
const groundTargets=(b,cast)=>b.targets(cast.attack).filter(target=>!isAirborne(target,b.time));

function moveUnderwater(b,u,cast,phase){
  const goal=cast.distance*(1-(1-phase)**1.5);
  const travelled=ahead(cast,u);
  let limit=Math.min(goal,(cellX(cast.direction>0?RULES.cols-1:0)-cast.x)*cast.direction);
  for(const unit of b.units){
    if(unit===u||unit.hp<=0||laneGap(unit,u)>0||isAirborne(unit,b.time)||ahead(cast,unit)<=travelled+EPS)continue;
    limit=Math.min(limit,frontEdge(cast,unit)-CLEARANCE);
  }
  u.x=cast.x+cast.direction*Math.max(travelled,limit);
  u.col=columnAt(u.x);
}

function launchWater(b,u,cast,kind,at){
  const spec=SNORKEL_SKILLS[cast.star];
  const from=cast.x+cast.direction*(kind==='bubble'?.31:.42);
  const shot={id:b.nextId++,source:u.id,team:u.team,attack:cast.attack,kind,lane:cast.lane,direction:cast.direction,
    x:from,from,to:cast.x+cast.direction*spec.cells*RULES.cell,start:at,until:at+spec.travel,damage:cast.damage,hits:[]};
  b.snorkelWater.push(shot);
  emit(b,u,kind==='bubble'?'snorkelBubble':'snorkelPressFire',{x:from,index:cast.sent-1});
}

function clearDomain(b,cast){
  for(const id of cast.affected??[]){
    const target=b.units.find(unit=>unit.id===id);
    if(target)b.statuses.remove(target,'attackSlow',cast.fieldId);
  }
  cast.affected=[];
}

export function cancelSnorkel(b,u){
  const cast=u.snorkelCast;
  if(!cast)return;
  clearDomain(b,cast);
  u.snorkelReadyAt=b.time+SNORKEL_SKILLS[cast.star].cooldown;
  delete u.snorkelCast;
  delete u.snorkelSubmerged;
  delete u.reserveSubmerged;
}

function tickCast(b,u,cast,spec){
  const age=b.time-cast.start;
  if(cast.star===1||cast.star===3){
    if(!b.canMove(u)||!cast.surfaced&&b.blocksMobility(u)){cancelSnorkel(b,u);return;}
    u.reserveSubmerged=cast.star===1&&age+EPS<spec.surface;
    u.snorkelSubmerged=cast.star===3&&age+EPS>=spec.dive&&age+EPS<spec.surface;
    if(age+EPS>=spec.dive&&!cast.surfaced){
      moveUnderwater(b,u,cast,snorkelProgress(age,spec.dive,spec.surface));
      if(age+EPS>=spec.surface){
        cast.surfaced=true;
        emit(b,u,'snorkelSurface');
      }
    }
    if(!cast.hit&&age+EPS>=spec.hit){
      cast.hit=true;
      const target=groundTargets(b,cast).filter(unit=>inFront(unit,u,u.range+.08))
        .sort((a,c)=>sorted(u,a)-sorted(u,c)||a.id-c.id)[0];
      if(target){
        const status=spec.blind&&EFFECTS.blind(spec.blind,{missChance:spec.missChance});
        b.strike(u,target,cast.damage*spec.power,{status:status||undefined,feedback:'snorkelBite'});
        emit(b,u,'snorkelBite',{x:target.x,target:target.id});
        u.cooldown=u.interval;
      }
    }
  }else if(cast.star===2){
    while(cast.sent<spec.shots.length&&age+EPS>=spec.shots[cast.sent]){
      const at=spec.shots[cast.sent++];
      launchWater(b,u,cast,'bubble',cast.start+at);
    }
  }else if(cast.star===4){
    if(!cast.sent&&age+EPS>=spec.fire){
      cast.sent=1;
      launchWater(b,u,cast,'pressure',cast.start+spec.fire);
      emit(b,u,'snorkelSurface');
    }
  }else{
    const targets=b.targets(cast.attack).filter(target=>inDomain(target,cast));
    if(age+EPS>=spec.field&&!cast.opened){
      cast.opened=true;
      emit(b,u,'snorkelDomain',{x:CENTER,lane:cast.domainLane});
    }
    const rows=spec.rows*2+1;
    while(cast.sent<spec.jets.length*rows){
      const index=Math.floor(cast.sent/rows),row=cast.sent%rows,lane=cast.domainLane-spec.rows+row;
      const at=cast.start+spec.jets[index]+row*spec.jetSpacing;
      if(b.time+EPS<at)break;
      cast.sent++;
      for(const target of targets)if(target.hp>0&&Math.round(target.lane)===lane){
        target.snorkelLift={start:at,until:at+spec.jetLift};
        b.strike(u,target,cast.damage*spec.jetPower,{feedback:'snorkelJet',echo:false});
      }
      emit(b,u,'snorkelJet',{x:CENTER,lane,index,row});
    }
    if(!cast.hit&&age+EPS>=snorkelBlastAt(spec)){
      cast.hit=true;
      const statuses=[EFFECTS.suffocation(spec.suffocation),EFFECTS.stun(spec.stun),
        EFFECTS.corrosion(spec.corrosion,{defenseReduction:spec.defenseReduction})];
      for(const target of targets)b.strike(u,target,cast.damage*spec.power,{statuses,feedback:'snorkelBlast',echo:false});
      emit(b,u,'snorkelBlast',{x:CENTER,lane:cast.domainLane});
    }
    if(!cast.surfaced&&age+EPS>=spec.surface){
      cast.surfaced=true;
      emit(b,u,'snorkelSurface',{x:cast.x,lane:cast.lane});
    }
  }
  if(age+EPS>=spec.duration){
    cancelSnorkel(b,u);
    if(cast.star===2)u.reserveSubmerged=true;
  }
}

export function tickSnorkel(b,u){
  if(u.snorkelCast){tickCast(b,u,u.snorkelCast,SNORKEL_SKILLS[u.snorkelCast.star]);return;}
  const spec=SNORKEL_SKILLS[u.star],attack=b.attackContext(u),origin={x:u.x,lane:u.lane,direction:u.direction};
  const melee=b.targets(b.attackContext(u,true)).filter(target=>laneGap(u,target)===0&&!target.grabbedBy);
  const nearby=melee.filter(target=>xGap(u,target)<=u.range).sort((a,c)=>sorted(u,a)-sorted(u,c)||a.id-c.id)[0];
  const staysSubmerged=u.star===2&&u.reserveSubmerged;
  u.reserveSubmerged=!nearby&&melee.length>0&&b.canMove(u)&&(u.speed>0||staysSubmerged);
  const moving=u.star===1||u.star===3;
  if(!attack.blindOrigin&&!(u.snorkelReadyAt>b.time+EPS)&&b.time+spec.duration<=b.timeLimit&&
      (!moving||b.canMove(u)&&!b.blocksMobility(u))){
    const distance=u.star===1?spec.reach:spec.cells*RULES.cell;
    const band=u.star===5?domainLane(origin.lane,spec.rows):null;
    const target=b.targets(attack).some(unit=>u.star===5?inDomain(unit,{domainLane:band,rows:spec.rows}):
      !isAirborne(unit,b.time)&&inFront(unit,origin,distance+(u.star===3?u.range:0),spec.rows));
    if(target){
      b.beginAbility(u);
      u.snorkelCast={...origin,star:u.star,team:u.team,source:u.id,attack,damage:u.damage,start:b.time,
        distance,sent:0,rows:spec.rows,...(u.star===5&&{domainLane:band,fieldId:b.nextId++,affected:[]})};
      if(u.star===3)u.snorkelCast.decoys=Array.from({length:spec.decoys},(_,index)=>({id:b.nextId++,index,active:true}));
      u.reserveSubmerged=false;
      emit(b,u,'snorkelStart');
      return;
    }
  }
  if(nearby&&u.cooldown<=EPS&&b.canBasicAttack(u)){
    u.direction=Math.sign(nearby.x-u.x)||u.direction;
    b.beginAbility(u);u.mode='bite';u.reserveActionAt=b.time;u.cooldown=u.interval;
    emit(b,u,'attack',{kind:SNORKEL});b.basicStrike(u,nearby,b.damage(u));
  }
}

export function snorkelDecoyPosition(cast,index,time){
  const spec=SNORKEL_SKILLS[3],phase=snorkelProgress(time-cast.start,spec.dive+.08,spec.decoyEnd);
  const spread=Math.min(1,phase*6),cross=(domainLane(cast.lane,1)+index-1-cast.lane)*spread;
  const lane=Math.max(0,Math.min(RULES.lanes-1,cast.lane+cross+Math.sin(phase*Math.PI)*(index-1)*.27));
  return {x:cast.x+cast.direction*(.43+phase*4.05+spread*(1-index)*.63),lane,z:laneZ(lane),phase};
}

export function snorkelDecoys(b,attack){
  if(attack.melee||attack.airborne||attack.blindOrigin)return [];
  return b.units.flatMap(u=>{
    const cast=u.snorkelCast,age=b.time-cast?.start,spec=SNORKEL_SKILLS[3];
    if(u.hp<=0||cast?.star!==3||cast.team!==attack.targetTeam||age<spec.dive+.08||age>=spec.decoyEnd)return [];
    return cast.decoys.filter(decoy=>decoy.active).map(decoy=>{
      const p=snorkelDecoyPosition(cast,decoy.index,b.time);
      return {id:decoy.id,x:p.x,lane:Math.round(p.lane),z:p.z,team:cast.team,decoy};
    });
  });
}

export function stepSnorkelWater(b){
  const slow=SNORKEL_SKILLS[5];
  for(const unit of b.units){
    if(unit.snorkelLift?.until<=b.time)delete unit.snorkelLift;
    const cast=unit.snorkelCast;
    if(cast?.star!==5||!cast.opened||unit.hp<=0)continue;
    const targets=b.targets(cast.attack).filter(target=>inDomain(target,cast));
    for(const id of cast.affected){
      if(targets.some(target=>target.id===id))continue;
      const left=b.units.find(target=>target.id===id);
      if(left)b.statuses.remove(left,'attackSlow',cast.fieldId);
    }
    cast.affected=targets.map(target=>target.id);
    const until=cast.start+slow.duration;
    for(const target of targets){
      if(target.statuses?.some(effect=>effect.kind==='attackSlow'&&effect.source===cast.fieldId&&effect.until>=until-EPS))continue;
      b.applyStatus(target,EFFECTS.attackSlow(Math.max(.001,until-b.time),
        {source:cast.fieldId,attackRate:slow.attackSlow}));
    }
  }
  b.snorkelWater=b.snorkelWater.filter(water=>{
    const bubble=water.kind==='bubble',spec=SNORKEL_SKILLS[bubble?2:4];
    const source=b.units.find(unit=>unit.id===water.source)??{id:water.source,team:water.team,x:water.from};
    const old=water.x,next=water.from+(water.to-water.from)*snorkelProgress(b.time,water.start,water.until);
    water.x=next;
    const range={...water,x:water.from},length=Math.abs(water.to-water.from);
    const targets=groundTargets(b,water).filter(target=>inFront(target,range,length,spec.rows)&&!water.hits.includes(target.id))
      .sort((a,c)=>ahead(range,a)-ahead(range,c)||a.id-c.id);
    for(const target of targets){
      const width=footprintRadius(target)*RULES.cell+(bubble?.22:.39);
      if(target.x+width<Math.min(old,next)||target.x-width>Math.max(old,next))continue;
      water.hits.push(target.id);
      const status=bubble?EFFECTS.suffocation(spec.suffocation):EFFECTS.attackSlow(spec.slowTime,{attackRate:spec.attackSlow});
      b.strike(source,target,water.damage*spec.power,{status,feedback:bubble?'snorkelBubble':'snorkelPressure'});
      if(bubble){
        emit(b,target,'snorkelWrap',{source:water.source,shot:water.id});
        return false;
      }
    }
    if(b.time+EPS<water.until)return true;
    if(!bubble){
      for(const target of groundTargets(b,water))if(inFront(target,range,length,spec.rows)&&
        (water.to-target.x)*water.direction<=spec.blastCells*RULES.cell+footprintRadius(target)*RULES.cell)
        b.strike(source,target,water.damage*spec.blast,{status:EFFECTS.attackSlow(spec.slowTime,{attackRate:spec.attackSlow})});
      emit(b,source,'snorkelPressureBlast',{x:water.to,lane:water.lane,direction:water.direction});
    }else emit(b,source,'snorkelBubblePop',{x:water.to,lane:water.lane,direction:water.direction});
    return false;
  });
}

export function snorkelProjectileStep(b,shot,dt,active=b.units.filter(u=>u.hp>0&&u.snorkelCast?.star>=3)){
  if(!isOrdinaryProjectile(shot))return dt;
  const x=shot.x,z=shot.z??laneZ(shot.lane??shot.startLane),point={x,lane:z/RULES.laneGap+(RULES.lanes-1)/2};
  // A previous projectile in this tick can interrupt the cast or defeat its owner.
  const casters=active.filter(u=>u.hp>0&&u.team!==shot.team&&u.snorkelCast?.star>=3);
  if(!casters.length)return dt;
  const domain=SNORKEL_SKILLS[5];
  if(casters.some(u=>u.snorkelCast.star===5&&u.snorkelCast.opened&&inDomain(point,u.snorkelCast)))dt*=domain.shotFactor;
  const [dx,dz]=projectileDelta(shot,dt);
  if(!Number.isFinite(dx+dz))return dt;
  const decoys=shot.missed||isLob(shot)?[]:snorkelDecoys(b,shot.attack).map(target=>{
    const length=dx*dx+dz*dz,distance=Math.hypot(target.x-x,target.z-z);
    const t=length?Math.max(0,Math.min(1,((target.x-x)*dx+(target.z-z)*dz)/length)):0;
    return {target,distance,hit:Math.hypot(target.x-x-dx*t,target.z-z-dz*t)<.29};
  }).filter(entry=>entry.hit).sort((a,c)=>a.distance-c.distance);
  const first=decoys[0];
  const nearer=first&&b.targets(shot.attack).some(target=>!target.snorkelSubmerged&&!target.dolphinSubmerged&&
    (!target.reserveSubmerged||!b.canMove(target))&&radialContactDistance(target,x,z,dx,dz,.27)<first.distance);
  const spec=SNORKEL_SKILLS[4];
  for(const u of casters){
    const cast=u.snorkelCast,age=b.time-cast.start;
    if(cast.star!==4||age<spec.dive||age>=spec.fire||shot.snorkelVortices?.includes(u.id))continue;
    const radius=spec.vortexRadius*(.45+.55*snorkelProgress(age,spec.dive,spec.fire));
    const center={x:cast.x,lane:cast.lane};
    const distance=radialContactDistance(center,x,z,dx,dz,radius);
    if(!Number.isFinite(distance)||first&&!nearer&&first.distance<distance)continue;
    if(b.targets(shot.attack).some(target=>target!==u&&!target.snorkelSubmerged&&
      radialContactDistance(target,x,z,dx,dz,.25)<Math.max(0,distance-radius)))continue;
    (shot.snorkelVortices??=[]).push(u.id);
    if(b.rng()<spec.absorb){
      emit(b,u,'snorkelAbsorb',{x:shot.x,lane:point.lane});
      shot.done=true;
      return dt;
    }
  }
  if(first&&!nearer){
    first.target.decoy.active=false;
    b.emit('snorkelDecoyHit',{id:first.target.id,x:first.target.x,lane:first.target.lane,star:3});
    if(!shot.hitIds)shot.done=true;
  }
  return dt;
}

export function configureSnorkelTargets(b,u){
  b.units=[u];u.speed=0;u.cooldown=0;u.snorkelReadyAt=0;u.direction=-1;
  const tiles=u.star===1?[[0,1]]:u.star===2?[[0,2],[0,3]]:u.star===3?[[0,2],[-1,2],[1,4]]:
    [[-1,2],[0,2],[1,3],[-1,4],[0,4],[1,5]];
  const leftmostStart=Math.max(...tiles.map(([,col])=>col));
  if(u.x<cellX(leftmostStart))setCell(u,u.lane,leftmostStart);
  for(const [row,col] of tiles){
    const unit=b.addUnit('plants','pea',1,u.lane+row,u.col+u.direction*col);
    Object.assign(unit,{speed:0,damage:5,hp:Math.max(900,u.damage*13),maxHp:Math.max(900,u.damage*13),cooldown:.42+.09*col});
    if(u.star===1)unit.x=u.x+u.direction*1.24;
  }
  b.lab.resetAt=b.time+Math.max(8,SNORKEL_SKILLS[u.star].duration+4);
}
