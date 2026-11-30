import {RULES,cellX} from './config.js';
import {columnAt,footprintRadius,freeBoardCell,laneGap,setCell,xGap} from './board-occupancy.js';
import {isMireHidden} from './mire-zombie-skill.js';
import {EFFECTS,statusOf} from './statuses.js';

const EPS=1e-8;
const FLASH={hit:.17,end:.30};
const SUN={rise:3,strikes:3,count:20,land:1.05,cooldown:20,height:3.55};
const clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>t*t*(3-2*t);
const melee=(u,target)=>laneGap(u,target)===0&&xGap(u,target)<=u.range+EPS;
const dot=(kind,damage,duration=2)=>EFFECTS[kind](duration,{stack:true,damagePerSecond:damage*(kind==='burn'?.18:.22)});

export function redSkillInfo(star){
  const rank=[
    {name:'裂伤拳',timing:'普通攻击',steps:['近身出拳，附带 2 秒出血','每次命中的出血独立叠加']},
    {name:'闪现背袭',timing:'击中后冷却 1 秒',steps:['闪现至下一个敌人身后并出拳','命中附带可叠加的 2 秒出血']},
    {name:'灼血背袭',timing:'击中后冷却 0.8 秒',steps:['闪现至下一个敌人身后并出拳','命中附带 2 秒出血和灼烧，两者均可叠加']},
    {name:'拳皇重击',timing:'近身出拳',steps:['70% 概率把目标旋转击飞，目标在棋盘内碎裂并退场','否则扣除目标最大生命值的 40%']},
    {name:'阳光普照',timing:'升空 3 秒 · 连击 3 秒 · 落地后冷却 20 秒',steps:['展开双臂缓慢升空，使场上其他单位冻结并出血','屏幕泛白，在 3 秒内对每个目标造成 20 次连击','每个目标有 50% 概率在其中一击被秒杀，随后施法者回到原位']}
  ][star-1];
  const note=star===5?'冷却期间可使用一星普攻。':star===2||star===3?'目标身后有空格时才能闪现。':'';
  return {...rank,note};
}

export function redAscendHeight(cast,time){
  if(!cast)return 0;
  const rise=ease(clamp((time-cast.start)/(cast.strikeAt-cast.start)));
  const descend=ease(clamp((time-cast.end)/(cast.landAt-cast.end)));
  return SUN.height*rise*(1-descend);
}

export function redSunlight(cast,time){
  if(!cast||time<cast.strikeAt)return 0;
  const age=time-cast.strikeAt;
  const wash=age<.18?ease(age/.18):.26+.74*(1-ease(clamp((age-.18)/1.35)));
  const fade=1-ease(clamp((time-cast.end)/(cast.landAt-cast.end)));
  return wash*.88*fade;
}

function emit(b,type,u,extra={}){
  b.emit(type,{id:u.id,x:u.x,lane:u.lane,...extra});
}

function punch(b,u,target,{rear=false,burning=false}={}){
  u.direction=Math.sign(target.x-u.x)||u.direction;
  const damage=b.damage(u);
  const statuses=burning?[dot('bleed',damage),dot('burn',damage)]:[dot('bleed',damage)];
  b.strike(u,target,damage,{...(rear&&{shieldFace:'rear'}),statuses});
  u.mode='bite';
  u.redAttackAt=b.time;
  emit(b,'attack',u);
}

function flashTarget(b,u,enemies){
  const options=enemies.map(target=>{
    const lane=Math.round(target.lane);
    const col=columnAt(target.x)-target.direction*(footprintRadius(target)+1);
    const landing={lane,col};
    const distance=Math.abs(lane-u.lane)*RULES.laneGap+Math.abs(cellX(col)-u.x);
    return {target,landing,distance};
  }).filter(({landing,target})=>freeBoardCell(b,u,landing)&&Math.abs(target.lane-landing.lane)<.25);
  options.sort((a,c)=>(a.target.id===u.redLastTarget)-(c.target.id===u.redLastTarget)||a.distance-c.distance||a.target.id-c.target.id);
  const next=options.find(({target})=>!u.redVisited?.includes(target.id));
  if(next)return next;
  if(options.length)return {...options[0],restart:true};
}

function startFlash(b,u,attack,{target,landing,restart}){
  const start=b.time,fromX=u.x,fromLane=u.lane;
  b.beginAbility(u);
  setCell(u,landing.lane,landing.col);
  u.direction=Math.sign(target.x-u.x)||target.direction;
  u.redFlash={target:target.id,attack,start,hitAt:start+FLASH.hit,end:start+FLASH.end};
  u.redLastTarget=target.id;
  u.redVisited=restart?[target.id]:[...(u.redVisited??[]),target.id];
  emit(b,'redFlash',u,{fromX,fromLane,target:target.id});
}

function stepFlash(b,u,cast){
  if(!cast.hit&&b.time+EPS>=cast.hitAt){
    cast.hit=true;
    const target=b.targets(cast.attack).find(other=>other.id===cast.target);
    const stillBehind=target&&(u.x-target.x)*target.direction<0&&laneGap(u,target)<.25&&
      xGap(u,target)<=RULES.cell+.24;
    if(b.canAttack(u)&&stillBehind)punch(b,u,target,{rear:true,burning:u.star===3});
    u.redReadyAt=b.time+(u.star===2?1:.8);
    u.cooldown=u.redReadyAt-b.time;
  }
  if(b.time+EPS>=cast.end)delete u.redFlash;
}

function startHeavyPunch(b,u,attack,target){
  b.beginAbility(u);
  u.direction=Math.sign(target.x-u.x)||u.direction;
  u.mode='bite';
  u.redAttackAt=b.time;
  u.cooldown=u.interval;
  emit(b,'attack',u);
  u.redPunch={target:target.id,attack,hitAt:b.time+FLASH.hit};
}

function stepHeavyPunch(b,u,cast){
  if(b.time+EPS<cast.hitAt)return;
  delete u.redPunch;
  const target=b.targets(cast.attack).find(other=>other.id===cast.target);
  if(!target||target.invulnerable||target.mireSink?.full||!b.canAttack(u)||!melee(u,target))return;
  emit(b,'redPunch',target,{source:u.id});
  if(b.rng()<.7){
    const direction=Math.sign(target.x-u.x)||u.direction;
    if(!b.hit(target,target.hp,{source:u.id,execute:true,vanished:true}))return;
    const flight={id:target.id,x:target.x,lane:target.lane,direction,start:b.time,until:b.time+1.18,
      plant:target.kind,zombie:target.type,star:target.star,facing:target.direction};
    b.redRingouts.push(flight);
    emit(b,'redRingOut',target,{source:u.id});
  }else b.strike(u,target,target.maxHp*.40,{shieldFace:null,damageMode:'fixed'});
}

function startSun(b,u){
  const start=b.time,strikeAt=start+SUN.rise,end=strikeAt+SUN.strikes,landAt=end+SUN.land;
  const damage=b.damage(u);
  const targets=b.units.filter(target=>target.id!==u.id&&target.hp>0&&!target.invulnerable&&
    !target.mireSink?.full&&!isMireHidden(target,start));
  if(!targets.length)return false;
  b.beginAbility(u);
  const marks=targets.map(target=>{
    b.applyStatus(target,EFFECTS.freeze(end-start,{source:u.id}));
    b.applyStatus(target,{...dot('bleed',damage,end-start),source:u.id});
    return {id:target.id,executeAt:b.rng()<.5?Math.floor(b.rng()*SUN.count):-1};
  });
  u.redAscend={start,strikeAt,end,landAt,targets:marks,damage,pulse:0,x:u.x,lane:u.lane,col:u.col};
  u.mode='idle';
  emit(b,'redRise',u);
  return true;
}

function stepSun(b,u,cast){
  const spacing=SUN.strikes/(SUN.count-1);
  while(cast.pulse<SUN.count&&b.time+EPS>=cast.strikeAt+cast.pulse*spacing){
    const pulse=cast.pulse++;
    if(pulse===0)emit(b,'redSun',u);
    for(const mark of cast.targets){
      const target=b.units.find(other=>other.id===mark.id&&other.hp>0);
      if(!target)continue;
      const execute=mark.executeAt===pulse;
      if(b.hit(target,execute?target.hp:cast.damage*.16,{source:u.id,execute,shieldFace:null})){
        emit(b,'redSunHit',target,{source:u.id,pulse,execute});
      }
    }
  }
  if(b.time+EPS<cast.landAt)return;
  Object.assign(u,{x:cast.x,lane:cast.lane,col:cast.col});
  delete u.redAscend;
  u.redReadyAt=cast.landAt+SUN.cooldown;
  emit(b,'redLand',u);
}

export function tickRedEffects(b){
  for(const unit of b.units){
    if(unit.hp<=0||statusOf(unit,'timeStop',b.time))continue;
    if(unit.redFlash)stepFlash(b,unit,unit.redFlash);
    if(unit.redPunch)stepHeavyPunch(b,unit,unit.redPunch);
    if(unit.redAscend)stepSun(b,unit,unit.redAscend);
  }
  b.redRingouts=b.redRingouts.filter(flight=>flight.until>b.time+EPS);
}

export function tickRedZombie(b,u){
  if(u.redFlash||u.redPunch||u.redAscend)return;
  const attack=b.attackContext(u,true);
  const enemies=b.targets(attack).filter(target=>!target.invulnerable&&!target.mireSink?.full);
  const ready=(u.redReadyAt??0)<=b.time+EPS;
  if(u.star===5&&ready&&!attack.blindOrigin&&b.time+SUN.rise+SUN.strikes+SUN.land<=b.timeLimit&&
    b.targets({...attack,melee:false}).some(target=>!target.invulnerable&&!target.mireSink?.full)&&startSun(b,u))return;
  if((u.star===2||u.star===3)&&ready&&!attack.blindOrigin){
    const option=flashTarget(b,u,enemies);
    if(option){startFlash(b,u,attack,option);return;}
  }
  if(u.cooldown>EPS)return;
  const target=enemies.find(other=>melee(u,other));
  if(!target)return;
  if(u.star===4){startHeavyPunch(b,u,attack,target);return;}
  b.beginAbility(u);
  punch(b,u,target,{burning:u.star===3});
  u.cooldown=u.interval;
}

export function configureRedTargets(b,u){
  const spots=u.star===1||u.star===4?[[4,4]]:u.star<=3?[[1,3],[4,3],[7,3]]:[[0,2],[2,3],[4,4],[6,3],[8,2]];
  u.speed=0;
  for(const [lane,col] of spots){
    const target=b.addUnit('plants','pea',1,lane,col);
    const hp=u.star===4?320:3000;
    Object.assign(target,{maxHp:hp,hp,damage:0,speed:0,range:0,abilityId:'bite'});
    if((u.star===1||u.star>=4)&&lane===4)target.x=u.x-.75;
  }
}
