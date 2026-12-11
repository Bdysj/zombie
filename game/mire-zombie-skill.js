import {MIRE_ZOMBIE,RULES,cellX} from './config.js';
import {columnAt,coversCell,laneGap,xGap} from './board-occupancy.js';
import {endCharge} from './charger-zombie-skill.js';
import {EFFECTS} from './statuses.js';

const EPSILON=1e-8;
const LOCAL={sink:3,rise:.38,cooldown:5,damage:1.5,stun:1,executeChance:.2};
const FLOOD={gesture:.38,drop:.5,spread:.8,sink:4,underwater:.22,rise:.65,cooldown:15};
const due=(time,at)=>time+EPSILON>=at;
const progress=(time,start,end)=>Math.max(0,Math.min(1,(time-start)/(end-start)));

export const isMireHidden=(unit,time)=>Boolean(unit.mireCast&&time>=unit.mireCast.spreadAt&&time<unit.mireCast.finishAt);
export const mireMoveFactor=unit=>unit.mireSink?(unit.mireSink.execute?0:.38):1;

export function mireSkillInfo(star){
  return [
    {name:'近身啃咬',timing:'普通攻击',steps:['沿本路接近敌人','进入近身范围后啃咬'],note:''},
    {name:'毒盲啃咬',timing:'失明 2 秒 · 中毒 2 秒',steps:['啃咬命中一个敌人','同时施加失明与中毒'],note:'中毒每秒造成 20% 面板伤害。'},
    {name:'陷地泥潭',timing:'下陷 3 秒 · 冷却 5 秒',steps:['保留毒盲啃咬','在前方两格内召出泥潭','目标下陷至半身时承受伤害并眩晕 1 秒'],note:'泥潭伤害为 150% 面板伤害。'},
    {name:'吞没泥潭',timing:'下陷 3 秒 · 冷却 5 秒',steps:['保留毒盲啃咬','前方泥潭使目标逐渐下陷','各目标有 20% 概率被整个吞没，其余目标半身下陷并眩晕'],note:'被吞没的单位直接阵亡。'},
    {name:'黑潮沼泽',timing:'沉入 0.5 秒 · 吞没 4 秒 · 冷却 15 秒',steps:['举手示意，从脚底泥潭迅速沉入','黑泥铺满棋盘后，双方其余单位挣扎着下沉','头部完全没入后吞没目标，施法者随后从原位浮现'],note:'黑潮吞没必定秒杀，角色从棋盘消失。'},
  ][star-1];
}

function event(b,type,u,detail={}){
  b.emit(type,{id:u.id,x:u.x,lane:u.lane,...detail});
}

function catchInMire(b,target,zone,execute){
  if(zone.full){
    b.releaseGrabbed(target);
    endCharge(b,target);
    b.cancelSkill(target);
    delete target.chargeHeldBy;
    delete target.knockFlight;
    target.mode='idle';
  }
  target.mireSink={id:zone.id,start:b.time,submergedAt:zone.submergedAt,
    finishAt:zone.finishAt,end:zone.end,execute,full:!!zone.full};
  event(b,'mireCatch',target,{source:zone.source,full:zone.full});
}

function startLocal(b,u,cells,targets){
  const finishAt=b.time+LOCAL.sink;
  const zone={id:b.nextId++,source:u.id,x:cells.reduce((x,cell)=>x+cellX(cell.col),0)/cells.length,
    lane:cells[0].lane,cols:cells.length,start:b.time,finishAt,end:finishAt+LOCAL.rise,damage:b.damage(u)*LOCAL.damage};
  b.mires.push(zone);
  u.mireReadyAt=finishAt+LOCAL.cooldown;
  b.beginAbility(u);
  for(const target of targets)catchInMire(b,target,zone,u.star===4&&b.rng()<LOCAL.executeChance);
  event(b,'mireOpen',zone);
}

function startFlood(b,u){
  const start=b.time,dropAt=start+FLOOD.gesture,spreadAt=dropAt+FLOOD.drop,
    coveredAt=spreadAt+FLOOD.spread,finishAt=coveredAt+FLOOD.sink,end=finishAt+FLOOD.rise;
  const zone={id:b.nextId++,source:u.id,x:u.x,lane:u.lane,col:columnAt(u.x),full:true,
    start,dropAt,spreadAt,coveredAt,submergedAt:finishAt-FLOOD.underwater,finishAt,end};
  u.mireCast=zone;
  u.mireReadyAt=end+FLOOD.cooldown;
  b.mires.push(zone);
  b.beginAbility(u);
  event(b,'mireRaise',u);
}

export function tickMires(b){
  if(!b.mires.length)return;
  for(const zone of b.mires){
    const caster=b.units.find(unit=>unit.id===zone.source);
    if(zone.full&&!due(b.time,zone.spreadAt)&&!caster?.hp){
      zone.end=b.time;
      continue;
    }
    if(zone.full&&due(b.time,zone.coveredAt)&&!zone.resolved){
      for(const target of b.units){
        if(target.id===zone.source||target.hp<=0||target.invulnerable||target.mireSink?.id===zone.id)continue;
        catchInMire(b,target,zone,true);
      }
    }
    if(!zone.resolved&&due(b.time,zone.finishAt)){
      zone.resolved=true;
      for(const target of b.units){
        const sink=target.mireSink;
        if(sink?.id!==zone.id||target.hp<=0)continue;
        if(sink.execute){
          b.hit(target,target.hp,{source:zone.source,execute:true,swallowed:true});
        }else{
          b.strike(caster??{id:zone.source},target,zone.damage,{shieldFace:null});
          if(target.hp>0)b.applyStatus(target,EFFECTS.stun(LOCAL.stun,{source:zone.source}));
        }
      }
      if(zone.full&&caster?.hp>0){
        Object.assign(caster,{x:zone.x,lane:zone.lane,col:zone.col});
        event(b,'mireEmerge',caster);
      }
    }
  }
  for(const unit of b.units){
    if(unit.mireSink&&due(b.time,unit.mireSink.end))delete unit.mireSink;
    if(unit.mireCast&&due(b.time,unit.mireCast.end))delete unit.mireCast;
  }
  b.mires=b.mires.filter(zone=>!due(b.time,zone.end));
}

export function tickMireZombie(b,u){
  const attack=b.attackContext(u,true);
  const enemies=b.targets(attack).filter(target=>!target.invulnerable);
  if(u.star>=3&&!attack.blindOrigin&&due(b.time,u.mireReadyAt??0)){
    if(u.star===5){
      if(!b.newsBlackout&&!b.mires.some(zone=>zone.full)&&b.enemies(u).some(target=>!target.invulnerable)){
        startFlood(b,u);
        return;
      }
    }else{
      // Auto-battle aims the two mud cells at the chosen target's row; otherwise the next two cells ahead.
      const aim=enemies.includes(u.autoSkillTarget)?u.autoSkillTarget:null;
      const edge=aim?columnAt(aim.x)-u.direction:columnAt(u.x),lane=Math.round(aim?.lane??u.lane);
      const cells=[1,2].map(n=>({lane,col:edge+u.direction*n})).filter(cell=>cell.col>=0&&cell.col<RULES.cols);
      const victims=enemies.filter(target=>!target.mireSink&&cells.some(cell=>coversCell(target,cell)));
      if(victims.length){
        startLocal(b,u,cells,victims);
        return;
      }
    }
  }
  if(u.cooldown>EPSILON||u.autoSkillTarget&&u.star!==2)return;
  const contact=enemies.includes(u.autoSkillTarget)?u.autoSkillTarget:enemies.filter(target=>laneGap(u,target)===0&&
    (attack.blindOrigin||(target.x-u.x)*u.direction>=-.25&&xGap(u,target)<=u.range))
    .sort((a,c)=>xGap(u,a)-xGap(u,c))[0];
  if(!contact)return;
  b.beginAbility(u);
  if(u.autoSkillTarget)event(b,'skillStart',u);
  const damage=b.damage(u);
  b.strike(u,contact,damage);
  if(u.star>=2){
    b.applyStatus(contact,EFFECTS.blind(2,{source:u.id}));
    b.applyStatus(contact,EFFECTS.poison(2,{damagePerSecond:damage*.2,source:u.id}));
  }
  u.mode='bite';
  u.cooldown=u.interval;
  u.mireAttackAt=b.time;
  event(b,'attack',u);
}

export function mireDepth(unit,time){
  const {mireCast:cast,mireSink:sink}=unit;
  if(cast){
    if(time<cast.spreadAt)return progress(time,cast.dropAt,cast.spreadAt);
    if(!cast.resolved)return 1;
    return 1-progress(time,cast.finishAt,cast.end);
  }
  if(!sink)return 0;
  if(sink.full){
    if(time>=sink.submergedAt)return 1;
    const down=progress(time,sink.start,sink.submergedAt);
    return down*(1.1-.1*down);
  }
  return time<=sink.finishAt?progress(time,sink.start,sink.finishAt)*(sink.execute?1:.5):
    (sink.execute?1:.5)*(1-progress(time,sink.finishAt,sink.end));
}

export function configureMireTargets(b,u){
  const spots=u.star===5?[[1,0],[2,3],[3,2],[4,1],[5,2],[6,4],[8,0]]:[[4,4]];
  for(const [lane,col] of spots){
    const unit=b.addUnit('plants','pea',1,lane,col);
    unit.hp=unit.maxHp=1500;
    unit.speed=unit.damage=unit.range=0;
    unit.abilityId='bite';
    if(u.star<=2)unit.x=u.x-.75;
  }
}
