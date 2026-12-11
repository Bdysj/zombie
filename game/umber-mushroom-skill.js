import {RULES, UMBER_MUSHROOM, cellX} from './config.js';
import {columnAt, footprintRadius, freeBoardCell, laneGap, neighboringCells, rearLanding, setCell, xGap} from './board-occupancy.js';
import {endCharge} from './charger-zombie-skill.js';
import {startKnock} from './knock-motion.js';

const EPSILON = 1e-8;
const TIMING = {grab: .14, hit: .32, end: .59};
const GRAB_COOLDOWN = 4;
const BLEED_SECONDS = 5;
const BLEED_RATE = .2;
const BLIND_SECONDS = 3;
const FIVE_DAMAGE = 2;
const THROW_TIME = .32;

export function umberSkillInfo(star,criticalMultiplier=2) {
  const crit=Number(criticalMultiplier.toFixed(2));
  const final=Number((criticalMultiplier*FIVE_DAMAGE).toFixed(2));
  const details = [
    {name:'普通挥击',steps:['锁定同路近身敌人','挥击一次，造成面板伤害']},
    {name:'抓击',steps:['抓住一名同路近身敌人，限制其移动和攻击','挥击一次，施加 5 秒出血','松开目标后冷却 4 秒']},
    {name:'背刺',steps:['锁定可从背后接近的敌人','位移到目标身后的空格',`背刺必定暴击，造成 ${crit} 倍伤害`]},
    {name:'致盲背刺',steps:['位移到敌人身后的空格','背刺必定暴击','命中附带 3 秒失明']},
    {name:'裂伤背刺',steps:['位移到敌人身后，基础伤害翻倍',`背刺必定暴击，技能倍率 ${final} 倍`,'命中附带 5 秒出血和 3 秒失明']},
  ][star-1];
  const note=star>=3?'身后没有可用空格时，优先选择其他可背刺的敌人，近身时可以普通挥击。':
    star===2?'出血每秒造成 20% 面板伤害。':'';
  return {...details,timing:star===2?'抓击后冷却 4 秒':'按基础攻击间隔循环',
    note:'每次命中都把目标摔向褐伞菇身后。'+note};
}

const point = unit => ({x:unit.x,lane:unit.lane});
const inReach = (u,target,diagonal=false) => diagonal?
  Math.hypot(xGap(u,target),laneGap(u,target)*RULES.laneGap)<=u.range+.65:
  laneGap(u,target)===0 && xGap(u,target)<=u.range+EPSILON;
const canGrab = (battle,target) => !target.invulnerable && !target.grabbedBy && target.rebirthLeft<=0 &&
  battle.canMove(target) && !(target.skill?.kind==='nut' && target.skill.age>=.65 && target.skill.age<1.45);

function rearCell(u,target) {
  return {
    lane:Math.round(target.lane),
    col:columnAt(target.x)-target.direction*(footprintRadius(target)+footprintRadius(u)+1)
  };
}

export function umberPosition(skill,time) {
  if (skill?.kind!==UMBER_MUSHROOM || !skill.landing || skill.hit) return null;
  const t=Math.max(0,Math.min(1,(time-skill.start)/TIMING.hit));
  const progress=t*t*(3-2*t);
  return {x:skill.from.x+(cellX(skill.landing.col)-skill.from.x)*progress,
    lane:skill.from.lane+(skill.landing.lane-skill.from.lane)*progress};
}

export function umberAttackProgress(skill,time) {
  return skill?.kind===UMBER_MUSHROOM ? Math.max(0,(time-skill.start)/TIMING.end) : null;
}

export function endUmberSkill(battle,u) {
  const skill=u.skill;
  if(skill?.kind!==UMBER_MUSHROOM)return;
  if(skill.held){
    const target=battle.units.find(unit=>unit.id===skill.targetId);
    if(target?.grabbedBy===u.id)delete target.grabbedBy;
  }
  u.skill=null;
  const readyAt=skill.grab?(skill.releasedAt??battle.time)+GRAB_COOLDOWN:skill.start+u.interval;
  u.cooldown=Math.max(0,readyAt-battle.time);
}

function capture(battle,u,target,skill) {
  endCharge(battle,target);
  battle.cancelSkill(target);
  target.mode='idle';
  target.grabbedBy=u.id;
  skill.held=true;
  battle.emit('umberGrab',{id:u.id,targetId:target.id,...point(target)});
}

function throwBehind(battle,u,target,direction) {
  if(target.invulnerable)return;
  if(target.hp>0){
    battle.releaseGrabbed(target);
    endCharge(battle,target);
    battle.cancelSkill(target);
    delete target.chargeHeldBy;
    target.mode='idle';
  }
  const anchor={lane:u.lane,col:columnAt(u.x),direction,radius:footprintRadius(u)};
  const origin={lane:Math.round(target.lane),col:columnAt(target.x)};
  const landing=rearLanding(battle,target,anchor)??
    [origin,...neighboringCells(origin)].find(cell=>freeBoardCell(battle,target,cell))??origin;
  startKnock(battle,u,target,landing,{kind:'umberThrow',duration:THROW_TIME,rearOf:anchor});
}

function hit(battle,u,target,skill) {
  const critical=Boolean(skill.landing);
  if(critical){
    const rear=rearCell(u,target);
    if(rear.lane!==skill.landing.lane||rear.col!==skill.landing.col||!freeBoardCell(battle,u,rear))return false;
    setCell(u,rear.lane,rear.col);
    u.direction=target.direction;
    skill.direction=u.direction;
  }
  skill.hit=true;
  if(skill.held){
    delete target.grabbedBy;
    skill.held=false;
    skill.releasedAt=battle.time;
  }
  const baseDamage=battle.damage(u)*(critical&&skill.star===5?FIVE_DAMAGE:1);
  battle.strike(u,target,baseDamage,critical?{critDecision:true,shieldFace:'rear'}:{});
  if(target.hp>0&&!target.invulnerable){
    if(skill.grab||(critical&&skill.star===5)){
      battle.applyStatus(target,{kind:'bleed',duration:BLEED_SECONDS,damagePerSecond:baseDamage*BLEED_RATE,source:u.id});
    }
    if(critical&&skill.star>=4)battle.applyStatus(target,{kind:'blind',duration:BLIND_SECONDS,source:u.id});
  }
  battle.emit(critical?'umberBackstab':'umberSwing',{id:u.id,targetId:target.id,...point(target),star:skill.star});
  throwBehind(battle,u,target,skill.direction);
  return true;
}

export function tickUmberMushroom(battle,u) {
  const skill=u.skill;
  if(skill?.hit){
    if(battle.time-skill.start+EPSILON>=TIMING.end)endUmberSkill(battle,u);
    return;
  }
  const enemies=battle.targets(battle.attackContext(u,true));
  if(skill){
    const age=battle.time-skill.start;
    const target=enemies.find(unit=>unit.id===skill.targetId);
    if(!target||(skill.landing&&!battle.canMove(u))||
      (skill.held&&target.grabbedBy!==u.id)){
      endUmberSkill(battle,u);
      return;
    }
    if(skill.grab&&!skill.held&&age+EPSILON>=TIMING.grab){
      if(!inReach(u,target,skill.diagonal)||!canGrab(battle,target)){endUmberSkill(battle,u);return;}
      capture(battle,u,target,skill);
    }
    if(age+EPSILON>=TIMING.hit&&
      ((!skill.landing&&!inReach(u,target,skill.diagonal))||!hit(battle,u,target,skill)))endUmberSkill(battle,u);
    if(age+EPSILON>=TIMING.end)endUmberSkill(battle,u);
    return;
  }
  if(u.cooldown>EPSILON)return;
  enemies.sort((a,b)=>Math.hypot(xGap(u,a),laneGap(u,a)*RULES.laneGap)-
    Math.hypot(xGap(u,b),laneGap(u,b)*RULES.laneGap)||a.id-b.id);
  let target,landing;
  if(u.star>=3&&battle.canMove(u)){
    for(const enemy of enemies){
      const rear=rearCell(u,enemy);
      if(!enemy.invulnerable&&freeBoardCell(battle,u,rear)){
        target=enemy;
        landing=rear;
        break;
      }
    }
  }
  const diagonal=Boolean(u.autoSkillTarget);
  target??=enemies.find(enemy=>inReach(u,enemy,diagonal)&&(u.star!==2||canGrab(battle,enemy)));
  if(!target)return;
  battle.beginAbility(u);
  const direction=landing?target.direction:Math.sign(target.x-u.x)||u.direction;
  u.skill={kind:UMBER_MUSHROOM,star:u.star,targetId:target.id,start:battle.time,landing,from:point(u),grab:u.star===2,direction,diagonal};
  battle.emit('skillStart',{id:u.id,kind:UMBER_MUSHROOM,...point(u),star:u.star});
}
