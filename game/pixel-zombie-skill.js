import {RULES,cellX} from './config.js';
import {columnAt,footprintRadius,freeBoardCell,laneGap,xGap} from './board-occupancy.js';
import {EFFECTS,isAirborne,statusOf} from './statuses.js';
import {isMireHidden} from './mire-zombie-skill.js';
import {endCharge} from './charger-zombie-skill.js';

const EPS=1e-8;
const FOIL={charge:3,sail:.86,flatten:2.65,absorb:1.48,fade:1.14,cooldown:40};
const APPROACH={dash:.39,jump:.61,cooldown:5,shatter:1.02};
export const pixelProgress=(time,start,end)=>Math.max(0,Math.min(1,(time-start)/(end-start)));
const ease=t=>t*t*(3-2*t);
const lerp=(a,b,t)=>a+(b-a)*t;

export function pixelSkillInfo(star){
  return [
    {name:'寒像拳',timing:'每 2 秒一次',steps:['低伤害近身出拳，目标冰冻 0.5 秒']},
    {name:'快拍寒像拳',timing:'每 1 秒一次',steps:['连续出拳，每次命中冰冻 0.5 秒']},
    {name:'冲刺像素化',timing:'冲刺冷却 5 秒',steps:['随机冲到一个目标面前出拳','首次命中有 30% 概率使目标压成二维马赛克并碎裂','冷却期间原地使用一星普攻']},
    {name:'跃击像素化',timing:'跃击冷却 5 秒',steps:['纵身跃到一个随机目标面前出拳','首次命中的二维化概率提升到 60%','冷却期间原地使用一星普攻']},
    {name:'二向箔',timing:'蓄力 3 秒 · 冷却 40 秒',steps:['掷出箔片，光片精准接触场上其他单位','被命中的单位逐步压入二维平面，挣扎变为错位线条','箔片吸走线条并收录为平面剪影，随后在空中淡去']}
  ].map(skill=>({...skill,note:''}))[star-1];
}

function event(b,type,unit,data={}){
  b.emit(type,{id:unit.id,x:unit.x,lane:unit.lane,...data});
}

function eligible(target,time){
  return target.hp>0&&!target.invulnerable&&!target.pixelCollapse&&!target.mireSink?.full&&
    !target.vineSwallow&&!isMireHidden(target,time);
}

function punch(b,u,target,seconds){
  u.direction=Math.sign(target.x-u.x)||u.direction;
  b.strike(u,target,b.damage(u),{status:EFFECTS.freeze(.5)});
  u.mode='bite';
  u.pixelAttackAt=b.time;
  u.cooldown=seconds;
  event(b,'attack',u);
  event(b,'pixelPunch',target,{source:u.id});
}

function collapse(b,target,record){
  if(!eligible(target,b.time))return false;
  endCharge(b,target);
  b.releaseGrabbed(target);
  b.cancelSkill(target);
  target.mode='idle';
  target.pixelCollapse=record;
  event(b,'pixelCollapse',target,{source:record.source,mode:record.mode});
  return true;
}

function beginApproach(b,u,attack,targets){
  const options=targets.flatMap(target=>{
    if(isAirborne(target,b.time))return [];
    const x=target.x+target.direction*(footprintRadius(target)*RULES.cell+.77);
    if(x<cellX(0)-.02||x>cellX(RULES.cols-1)+.02)return [];
    const col=columnAt(x);
    const cell={lane:Math.round(target.lane),col};
    return col!==columnAt(target.x)&&freeBoardCell(b,u,cell)?[{target,cell,x}]:[];
  });
  if(!options.length)return false;
  const {target,cell,x}=options[Math.floor(b.rng()*options.length)];
  const start=b.time,end=start+(u.star===4?APPROACH.jump:APPROACH.dash);
  u.pixelCast={kind:u.star===4?'jump':'dash',start,end,source:u.id,attack,target:target.id,
    fromX:u.x,fromLane:u.lane,toX:x,toLane:cell.lane,cell};
  u.direction=Math.sign(cellX(cell.col)-u.x)||u.direction;
  b.beginAbility(u);
  event(b,u.star===4?'pixelJump':'pixelDash',u,{target:target.id});
  return true;
}

function stepApproach(b,u,cast,dt){
  const time=cast.kind==='dash'?b.statuses.movementTime(u,cast,cast.start,dt):b.time;
  const progress=ease(cast.progress=pixelProgress(time,cast.start,cast.end));
  if(progress>=1&&!freeBoardCell(b,u,cast.cell)){
    u.x=cast.fromX;u.lane=cast.fromLane;u.col=columnAt(u.x);
    delete u.pixelCast;
    u.pixelReadyAt=b.time+1;
    return;
  }
  u.x=lerp(cast.fromX,cast.toX,progress);
  u.lane=lerp(cast.fromLane,cast.toLane,progress);
  u.col=columnAt(u.x);
  if(time+EPS<cast.end)return;
  delete u.pixelCast;
  u.pixelReadyAt=b.time+APPROACH.cooldown;
  const target=b.targets(cast.attack).find(unit=>unit.id===cast.target&&eligible(unit,b.time));
  if(!target||isAirborne(target,b.time)||laneGap(u,target)>.25||xGap(u,target)>RULES.cell+.31)return;
  const start=b.time;
  if(b.rng()<(u.star===4?.60:.30))collapse(b,target,{
    mode:'shatter',source:u.id,start,flatAt:start+.69,end:start+APPROACH.shatter
  });
  punch(b,u,target,2);
}

function beginFoil(b,u){
  const start=b.time,tossAt=start+FOIL.charge,landAt=tossAt+FOIL.sail;
  const collectAt=landAt+.44+FOIL.flatten;
  const disappearAt=collectAt+FOIL.absorb;
  const foil={id:b.nextId++,kind:'foil',source:u.id,x:u.x,lane:u.lane,direction:u.direction,
    start,tossAt,landAt,collectAt,disappearAt,end:disappearAt+FOIL.fade,marks:[]};
  u.pixelCast=foil;
  b.beginAbility(u);
  event(b,'foilCharge',u);
}

function releaseFoil(b,u,foil){
  foil.released=true;
  for(const target of b.units){
    if(target.id===u.id||!eligible(target,b.time))continue;
    const order=foil.marks.length;
    foil.marks.push({id:target.id,x:target.x,lane:target.lane,at:foil.landAt+Math.min(.44,order*.062)});
  }
  b.pixelFoils.push(foil);
  u.pixelReadyAt=foil.end+FOIL.cooldown;
  event(b,'foilLaunch',u);
}

function stepFoil(b,foil){
  for(const mark of foil.marks){
    if(mark.hit||b.time+EPS<mark.at)continue;
    mark.hit=true;
    const target=b.units.find(unit=>unit.id===mark.id);
    if(!target)continue;
    mark.x=target.x;
    mark.lane=target.lane;
    mark.captured=collapse(b,target,{mode:'foil',source:foil.source,foil:foil.id,start:mark.at,
      flatAt:foil.collectAt,end:foil.disappearAt});
  }
}

export function tickPixelEffects(b,dt){
  for(const u of b.units){
    const state=u.pixelCollapse;
    if(state&&u.hp>0&&b.time+EPS>=state.end){
      delete u.pixelCollapse;
      if(!u.invulnerable){
        b.hit(u,u.hp,{source:state.source,execute:true,vanished:true});
        event(b,state.mode==='shatter'?'pixelShatter':'foilAbsorbed',u,{source:state.source});
      }
    }
    const cast=u.pixelCast;
    if(!cast||u.hp<=0||statusOf(u,'timeStop',b.time))continue;
    if(cast.kind==='foil'&&cast.released){
      if(b.time+EPS>=cast.end)delete u.pixelCast;
      continue;
    }
    if(!b.canAttack(u)||u.grabbedBy||u.rebirthLeft>0){
      u.lane=Math.round(u.lane);
      delete u.pixelCast;
      u.pixelReadyAt=b.time+1;
      continue;
    }
    if(cast.kind==='foil'){
      if(b.time+EPS>=cast.tossAt)releaseFoil(b,u,cast);
    }else stepApproach(b,u,cast,dt);
  }
  b.pixelFoils=b.pixelFoils.filter(foil=>{
    stepFoil(b,foil);
    return b.time+EPS<foil.end;
  });
}

export function tickPixelZombie(b,u){
  if(u.pixelCast)return;
  const melee=b.attackContext(u,true);
  const ranged={...melee,melee:false};
  const ready=(u.pixelReadyAt??0)<=b.time+EPS;
  if(u.star>=3&&ready&&!melee.blindOrigin&&b.canMove(u)&&!b.blocksMobility(u)){
    const targets=b.targets(ranged).filter(target=>eligible(target,b.time));
    if(u.star===5&&targets.length&&b.time+FOIL.charge+FOIL.sail+.44+FOIL.flatten+FOIL.absorb+FOIL.fade<=b.timeLimit){
      beginFoil(b,u);return;
    }
    if(u.star!==5&&beginApproach(b,u,ranged,targets))return;
  }
  if(u.cooldown>EPS||u.autoSkillTarget&&u.star>2)return;
  const targets=b.targets(melee).filter(unit=>eligible(unit,b.time));
  const target=targets.includes(u.autoSkillTarget)?u.autoSkillTarget:
    targets.find(unit=>laneGap(u,unit)===0&&xGap(u,unit)<=u.range);
  if(target){
    b.beginAbility(u);
    if(u.autoSkillTarget)event(b,'skillStart',u);
    punch(b,u,target,u.star===2?1:2);
  }
}

export function configurePixelTargets(b,u){
  const positions=u.star<=2?[[4,4]]:[[1,2],[3,2],[4,3],[6,1],[8,4]];
  u.speed=0;
  for(const [lane,col] of positions){
    const target=b.addUnit('plants','pea',1,lane,col);
    Object.assign(target,{hp:3000,maxHp:3000,damage:0,range:0,speed:0,abilityId:'bite'});
    if(u.star<=2)target.x=u.x-.75;
  }
}
