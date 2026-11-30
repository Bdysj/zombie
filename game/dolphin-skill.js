import {RULES,cellX,laneZ} from './config.js';
import {columnAt,footprintRadius,freeBoardCell,laneDistance,xDistance} from './board-occupancy.js';
import {EFFECTS,isAirborne} from './statuses.js';

export const DOLPHIN_RIDER='classic-dolphin-rider';
export const DOLPHIN=[null,
  {name:'海豚飞跃',duration:1.2,approach:.26,land:.96,trigger:1.25,radius:1.18,power:1.5},
  {name:'回旋浪刃',duration:1.5,cooldown:8,fire:.63,travel:.76,cells:3,power:2,corrosion:{rate:.2,duration:3}},
  {name:'深海潜袭',duration:2,cooldown:12,dive:.32,surface:1.30,contact:1.58,cells:2,reach:.88,clearance:.56,power:3,stun:2},
  {name:'怒海潮汐',duration:2.8,cooldown:18,lift:.21,land:1.08,waves:[1.08,1.41,1.74],travel:.96,cells:4,rows:1,power:1,
    slow:{rate:.30,duration:4},haste:{rate:.30,duration:4,radius:2.5}},
  {name:'深渊觉醒·沧海龙卷',duration:4.5,cooldown:30,cells:5,rows:1,lift:.65,apex:1.65,ghosts:[1.70,1.91,2.12,2.33],
    ghostTravel:.60,ghostPower:.75,ghostRadius:.74,giant:2.96,giantScale:3,dive:3.39,slam:3.84,
    power:4,stun:2,frost:3,vortex:{duration:3,interval:.25,powerPerSecond:.50}}
];
const EPS=1e-8;
export const dolphinProgress=(time,from,to)=>Math.max(0,Math.min(1,(time-from)/(to-from)));
export const dolphinMounted=u=>!u.dolphinDismounted&&!u.reserveVaulted;
const lerp=(a,b,t)=>a+(b-a)*t;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const boardEnd=dir=>cellX(dir>0?RULES.cols-1:0);
const stopFor=(unit,direction)=>-direction*footprintRadius(unit)*RULES.cell+unit.x;
const enemyOrder=(u,a,b)=>xDistance(a,u.x)-xDistance(b,u.x)||a.id-b.id;

export function dolphinInfo(star){
  const spec=DOLPHIN[star];
  const steps=[null,
    ['加速游泳后沿抛物线越过前方第一株可跳跃的植物','落水造成 150% 范围伤害，留在落点并下马'],
    ['骑乘旋转一圈，从海豚尾部甩出贯穿本行 3 格的蓝色水刃','命中造成 200% 伤害并腐蚀，防御降低 20% 持续 3 秒'],
    ['潜入水下，最多推进 2 格，期间避开普通地面投射物','在障碍前破水，造成 300% 伤害和 2 秒眩晕'],
    ['后空翻一圈并甩尾拍水，三层海浪覆盖三行、向前推进 4 格','每层造成 100% 伤害，受击敌人攻速降低 30% 持续 4 秒','附近友方僵尸移速提高 30% 持续 4 秒'],
    ['在漩涡中螺旋升空，一秒转两圈，四只能量海豚各造成 75% 伤害','凝聚三倍体型幻影俯冲，向前三行五格造成 400% 海啸伤害','终结命中施加 2 秒眩晕和 3 秒霜冻','海啸后留下 3 秒漩涡，每秒造成 50% 伤害，本体回到原位骑乘']
  ][star];
  return {name:spec.name,timing:`持续 ${spec.duration} 秒 · ${spec.cooldown?`冷却 ${spec.cooldown} 秒`:'每次登场一次'}`,steps,
    note:star===1?'高坚果和大型障碍不可跳过。':'失去坐骑后恢复步行和啃食。'};
}

function enemyInBand(unit,cast,cells,rows=0){
  const near=(stopFor(unit,cast.direction)-cast.x)*cast.direction;
  const far=(stopFor(unit,-cast.direction)-cast.x)*cast.direction;
  return laneDistance(unit,cast.lane)<=rows+EPS&&far>=-EPS&&near<=cells*RULES.cell+EPS;
}

function areaDistance(unit,x,lane){
  return Math.hypot(xDistance(unit,x),laneDistance(unit,lane)*RULES.laneGap);
}

function animate(b,u,type,extra={}){
  b.emit(type,{id:u.id,x:u.x,lane:u.lane,direction:u.direction,star:u.star,...extra});
}

function vaultLanding(b,u,target){
  if(!target||target.kind==='classic-tallnut'||footprintRadius(target))return null;
  const blocker=b.units.some(unit=>unit!==u&&unit!==target&&unit.hp>0&&laneDistance(unit,u.lane)===0&&
    !isAirborne(unit,b.time)&&(unit.x-u.x)*u.direction>0&&
    (stopFor(unit,u.direction)-target.x)*u.direction<0);
  if(blocker)return null;
  const landing={lane:u.lane,col:columnAt(target.x)+u.direction};
  return freeBoardCell(b,u,landing)?landing:null;
}

function setX(u,x){u.x=x;u.col=columnAt(x);}

function advanceDive(b,u,cast,spec,phase){
  const travelled=(u.x-cast.x)*cast.direction;
  let limit=Math.min(spec.cells*RULES.cell,(boardEnd(cast.direction)-cast.x)*cast.direction);
  for(const unit of b.units){
    if(unit===u||unit.hp<=0||laneDistance(unit,cast.lane)>EPS||isAirborne(unit,b.time)||(unit.x-u.x)*cast.direction<=0)continue;
    limit=Math.min(limit,(stopFor(unit,cast.direction)-cast.x)*cast.direction-spec.clearance);
  }
  const progress=1-(1-phase)**1.55;
  setX(u,cast.x+cast.direction*Math.max(travelled,Math.min(limit,spec.cells*RULES.cell*progress)));
}

function applyImpact(b,source,attack,x,lane,radius,power){
  for(const unit of b.targets(attack))if(areaDistance(unit,x,lane)<=radius*RULES.cell)b.strike(source,unit,power);
}

function makeWater(b,u,cast,kind,at,duration,fields){
  const entry={id:b.nextId++,kind,source:u.id,team:u.team,attack:cast.attack,x:cast.x,lane:cast.lane,
    direction:cast.direction,start:at,until:at+duration,...fields};
  b.dolphinWater.push(entry);
  return entry;
}

function phantomAim(b,cast,spec,index){
  const lanes=[0,-1,1,0];
  const desired=clamp(cast.lane+lanes[index],0,RULES.lanes-1);
  const eligible=b.targets(cast.attack).filter(unit=>enemyInBand(unit,cast,spec.cells,spec.rows)&&!cast.aims.includes(unit.id));
  eligible.sort((a,c)=>laneDistance(a,desired)-laneDistance(c,desired)||enemyOrder(cast,a,c));
  const target=eligible[0];
  if(target)cast.aims.push(target.id);
  return {x:target?.x??clamp(cast.x+cast.direction*(1.6+.72*index)*RULES.cell,cellX(0),boardEnd(1)),lane:target?.lane??desired};
}

export function dolphinPhantomPosition(water,time){
  const p=dolphinProgress(time,water.start,water.until);
  const curve=Math.sin(Math.PI*p);
  return {x:lerp(water.fromX,water.toX,p)+curve*water.bend,
    z:lerp(water.fromZ,laneZ(water.toLane),p)+curve*water.side,
    y:lerp(water.fromY,.15,p)+curve*1.15};
}

export function dolphinOrbit(index,age){
  const spec=DOLPHIN[5],angle=index*Math.PI/2+age*9.8;
  const gather=dolphinProgress(age,spec.lift,spec.lift+.43);
  return {x:Math.cos(angle)*1.47*gather,z:Math.sin(angle)*1.02*gather,
    y:.65+1.96*dolphinProgress(age,spec.lift,spec.apex)+Math.sin(angle)*.30,
    angle};
}

function tickCast(b,u,cast,spec){
  const age=b.time-cast.start;
  if(cast.star===1){
    if(!cast.landed&&(!b.canMove(u)||b.blocksMobility(u)||b.placementBlockers(u,cast.landing.lane,cast.landing.col).length)){
      cancelDolphin(b,u);return;
    }
    if(!cast.landed){
      const t=dolphinProgress(age,0,spec.land);
      setX(u,lerp(cast.x,cellX(cast.landing.col),t*t*(3-2*t)));
      u.dolphinAirborne=age>=spec.approach&&age<spec.land;
    }
    if(!cast.landed&&age+EPS>=spec.land){
      cast.landed=true;delete cast.landing;delete u.dolphinAirborne;
      applyImpact(b,u,cast.attack,u.x,u.lane,spec.radius,cast.damage*spec.power);
      animate(b,u,'dolphinLand');
    }
  }else if(cast.star===2){
    if(!cast.released&&age+EPS>=spec.fire){
      cast.released=true;makeWater(b,u,cast,'blade',cast.start+spec.fire,spec.travel,{cells:spec.cells,rows:0,damage:cast.damage*spec.power});
      animate(b,u,'dolphinBlade');
    }
  }else if(cast.star===3){
    if(!b.canMove(u)||b.blocksMobility(u)){cancelDolphin(b,u);return;}
    if(age+EPS>=spec.dive&&!cast.dived){cast.dived=true;animate(b,u,'dolphinDive');}
    u.dolphinSubmerged=age+EPS>=spec.dive&&age+EPS<spec.surface;
    if(cast.dived&&!cast.surfaced){
      advanceDive(b,u,cast,spec,dolphinProgress(age,spec.dive,spec.surface));
      if(age+EPS>=spec.surface){cast.surfaced=true;animate(b,u,'dolphinSurface');}
    }
    if(!cast.landed&&age+EPS>=spec.contact){
      cast.landed=true;
      const target=b.targets(cast.attack).filter(unit=>enemyInBand(unit,{...cast,x:u.x},spec.reach/RULES.cell)&&!isAirborne(unit,b.time))
        .sort((a,c)=>enemyOrder(u,a,c))[0];
      if(target)b.strike(u,target,cast.damage*spec.power,{status:EFFECTS.stun(spec.stun)});
      animate(b,u,'dolphinRam',target?{x:target.x}:{});
    }
  }else if(cast.star===4){
    u.dolphinAirborne=age>=spec.lift&&age<spec.land;
    while(cast.sent<spec.waves.length&&age+EPS>=spec.waves[cast.sent]){
      const index=cast.sent++;
      if(index===0){
        for(const ally of b.zombies)if(ally.team===u.team&&ally.hp>0&&areaDistance(ally,cast.x,cast.lane)<=spec.haste.radius*RULES.cell)
          b.applyStatus(ally,EFFECTS.moveHaste(spec.haste.duration,{source:u.id,moveRate:spec.haste.rate}));
      }
      makeWater(b,u,cast,'wave',cast.start+spec.waves[index],spec.travel,{index,cells:spec.cells,rows:spec.rows,damage:cast.damage*spec.power});
      animate(b,u,'dolphinWave',{index});
    }
  }else{
    u.dolphinAirborne=age>=spec.lift&&age<spec.slam;
    while(cast.sent<spec.ghosts.length&&age+EPS>=spec.ghosts[cast.sent]){
      const index=cast.sent++,at=spec.ghosts[index];
      const aim=phantomAim(b,cast,spec,index),origin=dolphinOrbit(index,at);
      makeWater(b,u,cast,'phantom',cast.start+at,spec.ghostTravel,{index,fromX:cast.x+origin.x,fromZ:laneZ(cast.lane)+origin.z,
        fromY:origin.y,toX:aim.x,toLane:aim.lane,bend:cast.direction*((index%2)*.4-.2),side:(index%2?.46:-.46),damage:cast.damage*spec.ghostPower});
    }
    if(!cast.landed&&age+EPS>=spec.slam){
      cast.landed=true;
      const statuses=[EFFECTS.stun(spec.stun),EFFECTS.freeze(spec.frost)];
      for(const target of b.targets(cast.attack))if(enemyInBand(target,cast,spec.cells,spec.rows))
        b.strike(u,target,cast.damage*spec.power,{statuses});
      makeWater(b,u,cast,'vortex',cast.start+spec.slam,spec.vortex.duration,{cells:spec.cells,rows:spec.rows,
        tick:0,damage:cast.damage*spec.vortex.powerPerSecond*spec.vortex.interval});
      animate(b,u,'dolphinSlam');
    }
  }
  if(age+EPS>=spec.duration){
    delete u.dolphinCast;delete u.dolphinSubmerged;delete u.dolphinAirborne;
    if(cast.star===1)u.dolphinDismounted=true;
    else u.dolphinReadyAt=b.time+spec.cooldown;
  }
}

export function cancelDolphin(b,u){
  const cast=u.dolphinCast;
  if(!cast)return;
  if(cast.star===1){
    if(!cast.landed)setX(u,cast.x);
    else u.dolphinDismounted=true;
  }else u.dolphinReadyAt=b.time+DOLPHIN[cast.star].cooldown;
  delete u.dolphinCast;delete u.dolphinSubmerged;delete u.dolphinAirborne;
}

export function tickDolphin(b,u){
  if(u.dolphinCast&&!dolphinMounted(u))cancelDolphin(b,u);
  if(u.dolphinCast){tickCast(b,u,u.dolphinCast,DOLPHIN[u.dolphinCast.star]);return;}
  const spec=DOLPHIN[u.star],attack=b.attackContext(u),dir=u.direction,lane=u.lane;
  const enemies=b.targets(attack).sort((a,c)=>enemyOrder(u,a,c));
  if(dolphinMounted(u)&&!(u.dolphinReadyAt>b.time+EPS)&&!attack.blindOrigin&&b.time+spec.duration<=b.timeLimit){
    const castOrigin={x:u.x,lane,direction:dir};
    const distance=spec.trigger??(u.star===3?spec.cells+spec.reach/RULES.cell:spec.cells);
    const target=enemies.find(unit=>enemyInBand(unit,castOrigin,distance,spec.rows));
    const mobile=b.canMove(u)&&!b.blocksMobility(u);
    const landing=u.star===1&&!u.dolphinLeapUsed&&mobile?vaultLanding(b,u,target):null;
    if(target&&(u.star===1?landing:u.star!==3||mobile)){
      b.beginAbility(u);
      u.dolphinCast={...castOrigin,start:b.time,star:u.star,attack,damage:u.damage,sent:0,aims:[],...(landing&&{landing})};
      if(landing)u.dolphinLeapUsed=true;
      animate(b,u,'attack',{kind:DOLPHIN_RIDER});animate(b,u,'dolphinStart');
      return;
    }
  }
  const target=enemies.find(unit=>enemyInBand(unit,{x:u.x,lane,direction:dir},u.range/RULES.cell)&&!isAirborne(unit,b.time));
  if(target&&u.cooldown<=EPS){
    b.beginAbility(u);u.mode='bite';u.reserveActionAt=b.time;u.cooldown=u.interval;
    animate(b,u,'attack',{kind:DOLPHIN_RIDER});b.strike(u,target,b.damage(u));
  }
}

export function stepDolphinWater(b,dt){
  b.dolphinWater=b.dolphinWater.filter(water=>{
    const source=b.units.find(unit=>unit.id===water.source)??{id:water.source,team:water.team,x:water.x};
    if(water.kind==='phantom'){
      if(b.time+EPS<water.until)return true;
      applyImpact(b,source,water.attack,water.toX,water.toLane,DOLPHIN[5].ghostRadius,water.damage);
      b.emit('dolphinPhantomHit',{id:water.id,x:water.toX,lane:water.toLane,direction:water.direction,star:5});
      return false;
    }
    if(water.kind==='vortex'){
      const {interval}=DOLPHIN[5].vortex;
      while(water.start+(water.tick+1)*interval<=Math.min(b.time,water.until)+EPS){
        water.tick++;
        for(const target of b.targets(water.attack))if(enemyInBand(target,water,water.cells,water.rows))
          b.strike(source,target,water.damage,{feedback:'dolphinVortex',echo:false});
      }
    }else{
      const old=dolphinProgress(b.time-dt,water.start,water.until)*water.cells*RULES.cell;
      const next=dolphinProgress(b.time,water.start,water.until)*water.cells*RULES.cell;
      const spec=water.kind==='blade'?DOLPHIN[2]:DOLPHIN[4],seen=water.hits??=[];
      for(const unit of b.targets(water.attack)){
        if(seen.includes(unit.id)||!enemyInBand(unit,water,water.cells,water.rows))continue;
        const front=(stopFor(unit,water.direction)-water.x)*water.direction;
        const rear=(stopFor(unit,-water.direction)-water.x)*water.direction;
        if(front>next+.25||rear<old-.25)continue;
        seen.push(unit.id);
        const status=spec.corrosion?EFFECTS.corrosion(spec.corrosion.duration,{defenseReduction:spec.corrosion.rate}):
          EFFECTS.attackSlow(spec.slow.duration,{attackRate:spec.slow.rate});
        b.strike(source,unit,water.damage,{status,shieldFace:water.direction*unit.direction>0?'rear':'front'});
      }
    }
    return b.time+EPS<water.until;
  });
}

export function configureDolphinTargets(b,u){
  b.units=[u];
  const positions=u.star===1?[[0,1]]:u.star===2?[[0,1],[0,2],[0,3],[1,2]]:
    u.star===3?[[0,2],[-1,2]]:[[0,1],[-1,2],[1,3],[0,4],[2,3]];
  for(const [row,ahead] of positions){
    const target=b.addUnit('plants','pea',1,u.lane+row,u.col+u.direction*ahead);
    Object.assign(target,{speed:0,hp:5000,maxHp:5000,damage:0,cooldown:u.star===3&&row===0?.10:90});
  }
  if(u.star===4)for(const row of [-1,1]){
    const ally=b.addUnit('zombies','normal',1,u.lane+row,u.col+1);
    ally.speed=.14;
  }
}
