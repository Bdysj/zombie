import {RULES,WOODLAND_MUSHROOM,cellX} from './config.js';
import {aimOffset,aimVector,columnAt,footprintRadius,laneDistance,laneGap,xGap} from './board-occupancy.js';
import {anchorFinale,judgmentTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {skillStrike} from './plant-skill-projectiles.js';
import {EFFECTS,attackRate,statusOf} from './statuses.js';

const EPSILON=1e-8;
const VISIT_TIME=.14,RETURN_TIME=.18,SHADOW_TIME=2,SHADOW_STAGGER=.16,CROSS_HOLD=.32;
const LEGACY={name:'鬼影闪 · 全场连闪',limit:4,chance:.25,cooldown:4,haste:2,boost:4.5,crit:20};
const EVEN=(count,from,to)=>Array.from({length:count},(_,i)=>from+(to-from)*i/(count-1));
export const WOODLAND_STARS=[
  {name:'猩红疾刃',duration:.8,cooldown:5,reach:3,rows:0,beats:EVEN(5,.21,.72),limit:Math.min(2,LEGACY.limit*.75),
    haste:.5,boost:3,crit:5,corrosion:.10},
  {name:'暗影背刺',duration:1.5,cooldown:9,reach:4,rows:1,beats:EVEN(8,.24,1.41),limit:Math.min(4,LEGACY.limit*.96),
    haste:1,boost:4,crit:10,corrosion:.25,clones:4},
  LEGACY,
  {name:'绯红猎场·百刃超频',duration:4.2,cooldown:25,beats:[...EVEN(6,.66,1.52),...EVEN(8,1.64,2.43),...EVEN(10,2.50,3.25)],
    hunt:.6,overclock:1.6,converge:3.3,verdict:3.95,portals:8,blades:24,limit:Math.max(12,LEGACY.limit*1.3),
    perBlade:.35,bleed:.6,bleedTime:3,haste:3,boost:5,crit:35,corrosion:.50},
  {name:'绯夜禁术·无间零秒杀',duration:6.2,cooldown:60,mirrorsAt:.8,hunt:1.8,hold:3.5,release:4.5,verdict:5.3,
    returnAt:5.5,mirrors:32,moons:12,blades:288,cuts:60,nominal:20,haste:5,boost:8,crit:50,corrosion:1}
];

const pct=value=>Math.round(value*10000)/100+'%';
export function woodlandSkillInfo(star){
  const s=WOODLAND_STARS[star-1];
  if(star===3)return {name:s.name,timing:'依次连闪 → 回到原位 → 逐个染黑',steps:[
    '依次掠过施放时在场的所有敌人，留下粒子残影','回到起点，按经过顺序逐个染黑',
    '每个目标染黑2秒后出现白色十字并结算'],note:'每个目标造成400%面板伤害，独立判定25%秒杀。全部结算后冷却4秒，普攻攻速提升200%，持续4.5秒。'};
  const detail={
    1:['朝前方 3 格依次挥出五道猩红月牙','最后一刃留下弱点印记并破甲 10%'],
    2:['四个幻影在目标周围交换位置，锁定相邻三行前方 4 格中的一名敌人','八段斩击，最后一刀从背后落下，破甲 25%'],
    4:['八道传送门释放分身与二十四把飞刃','相邻三条完整行道承受二十四段斩击与终结刀阵，附带流血和破甲 50%'],
    5:['锁定全场敌人；镜面、血月和时停残像记录 '+s.cuts+' 道斩击（名义伤害 '+pct(s.nominal)+'）','第 '+s.verdict+' 秒统一处决锁定目标，包括 Boss']
  }[star];
  return {name:s.name,timing:s.duration+' 秒 · 冷却 '+s.cooldown+' 秒',steps:detail,
    note:(s.limit===undefined?'绝对处决。':'单体技能伤害上限 '+pct(s.limit)+'。')+
      '普攻攻速提升 '+pct(s.haste)+'，持续 '+s.boost+' 秒。'};
}

export function woodlandPhase(cast,time){
  const age=time-cast.start,s=WOODLAND_STARS[cast.star-1];
  if(cast.star===3)return cast.returning?'返回原位':'鬼影连闪 '+cast.visited.length+'/'+cast.route.length;
  if(cast.star<=2)return (cast.star===1?'猩红疾刃':'暗影背刺')+' · '+cast.cursor+'/'+s.beats.length;
  if(cast.star===4)return age<s.hunt?'猎场展开':age<s.overclock?'八影猎杀':age<s.converge?'极限超频':'百刃归杀';
  return age<s.mirrorsAt?'绯夜森林降临':age<s.hunt?'镜界分身·万刃出鞘':age<s.hold?'超越极限·万影无间':
    age<s.release?'时间断层·零秒领域':age<s.returnAt?'无间零秒·万刃绝杀':'无声归影';
}

const point = unit => ({x:unit.x,lane:unit.lane});
const due = (now, time) => now + EPSILON >= time;
const directionTo = (from, target, fallback) => Math.sign(target.x - from.x) || fallback;
const clampX = (x, radius = 0) => Math.max(cellX(radius), Math.min(cellX(RULES.cols - 1 - radius), x));
const distanceFrom = (u,t) => Math.hypot(t.x-u.x,(t.lane-u.lane)*RULES.laneGap);

function targetOrder(u, targets) {
  return targets.sort((a,b) => distanceFrom(u,a)-distanceFrom(u,b) || a.id-b.id);
}

function mark(b, u, target, start) {
  const mark = {source:u.id,start,dueAt:start+SHADOW_TIME,damage:b.damage(u)*LEGACY.limit,chance:LEGACY.chance};
  (target.woodlandMarks ??= []).push(mark);
  return mark.dueAt;
}

export function stepWoodlandMarks(b) {
  const ready = [];
  for (const target of b.units) {
    if (!target.woodlandMarks) continue;
    target.woodlandMarks = target.woodlandMarks.filter(mark => !due(b.time,mark.dueAt+CROSS_HOLD) || !mark.resolved);
    for (const mark of target.woodlandMarks) {
      if (!mark.resolved && due(b.time,mark.dueAt)) ready.push({target,mark});
    }
    if (!target.woodlandMarks.length) delete target.woodlandMarks;
  }
  ready.sort((a,b) => a.mark.dueAt - b.mark.dueAt);
  for (const {target,mark} of ready) {
    mark.resolved = true;
    if (target.hp <= 0) continue;
    const execute = !target.invulnerable && b.rng() < mark.chance;
    b.emit('woodlandCross',{id:target.id,source:mark.source,x:target.x,lane:target.lane,execute});
    if (execute) b.hit(target,target.hp,{source:mark.source,execute:true});
    else {
      const caster = b.units.find(unit => unit.id === mark.source && unit.hp > 0) ?? {id:mark.source};
      b.strike(caster,target,mark.damage,{shieldFace:null});
    }
  }
}

function motion(from, to, start, duration, viaX) {
  return {from,to,start,end:start+duration,viaX};
}

export function woodlandPosition(skill, time) {
  const move = skill?.motion;
  if (!move) return null;
  const progress = Math.max(0,Math.min(1,(time-move.start)/(move.end-move.start)));
  const {from,to,viaX} = move;
  if (viaX === undefined) return {x:from.x+(to.x-from.x)*progress,lane:from.lane+(to.lane-from.lane)*progress};
  if (progress < .58) {
    const approach = progress/.58;
    return {x:from.x+(viaX-from.x)*approach,lane:from.lane+(to.lane-from.lane)*approach};
  }
  return {x:viaX+(to.x-viaX)*(progress-.58)/.42,lane:to.lane};
}

function nextVisit(b,u,s,from) {
  const targets = b.targets(s.attack);
  const radius = footprintRadius(u);
  while (s.cursor < s.route.length) {
    const id = s.route[s.cursor++];
    const target = targets.find(candidate => candidate.id === id);
    if (!target) continue;
    const direction = directionTo(from,target,u.direction);
    const edge = footprintRadius(target)*RULES.cell+.62;
    const viaX = clampX(target.x-direction*edge,radius);
    const to = {x:clampX(target.x+direction*edge,radius),lane:target.lane};
    s.targetId = id;
    s.direction = direction;
    s.motion = motion(from,to,b.time,VISIT_TIME,viaX);
    return;
  }
  s.returning = true;
  s.direction = directionTo(from,s.origin,u.direction);
  s.motion = motion(from,s.origin,b.time,RETURN_TIME);
}

function finishVisit(b,u,s) {
  if (!s.returning) {
    const target = b.targets(s.attack).find(candidate => candidate.id === s.targetId);
    if (target) {
      s.visited.push(target.id);
      b.emit('woodlandPass',{id:u.id,targetId:target.id,...point(target)});
    }
    nextVisit(b,u,s,s.motion.to);
    return;
  }
  const targets = b.targets(s.attack);
  let lastDue = b.time;
  s.visited.forEach((id,index) => {
    const target = targets.find(candidate => candidate.id === id);
    if (target) lastDue = mark(b,u,target,b.time+index*SHADOW_STAGGER);
  });
  b.emit('woodlandReturn',{id:u.id,...s.origin});
  u.skill=null;
  u.woodlandLegacyBoostAt=lastDue;
  u.woodlandReadyAt=lastDue+LEGACY.cooldown;
}


const emit=(b,cast,type,detail={})=>b.emit(type,{id:cast.source,castId:cast.id,star:cast.star,x:cast.origin.x,
  lane:cast.origin.lane,direction:cast.direction,...detail});
const laneBand=lane=>Math.max(0,Math.min(RULES.lanes-3,Math.round(lane)-1));
const inBand=(target,band)=>laneDistance(target,band+1)<=1.5+EPSILON;
const inReach=(caster,target,reach,rows)=>laneDistance(target,caster.lane)<=rows+EPSILON&&
  (target.x-caster.x)*caster.direction>=-footprintRadius(target)*RULES.cell-EPSILON&&
  xGap(caster,target)<=reach*RULES.cell+EPSILON;
function inBladeReach(caster,target,s,aim){
  if(!aim)return inReach(caster,target,s.reach,s.rows);
  const offset=aimOffset(caster,target,aim);
  return Math.abs(offset.side)<=s.rows*RULES.laneGap+.55&&offset.ahead>=-.16&&offset.ahead<=s.reach*RULES.cell+.45;
}
function castTargets(b,u,cast,s){
  const targets=b.targets(cast.attack);
  if(cast.star===2)return targets.filter(t=>t.id===cast.targetId);
  if(cast.star===4)return targets.filter(t=>inBand(t,cast.band));
  return targets.filter(t=>inBladeReach(u,t,s,cast.aim));
}

function applyBoost(b,u,s){
  b.applyStatus(u,EFFECTS.frenzy(s.boost,{source:u.id,attackRate:s.haste}));
  u.woodlandBoost={until:b.time+s.boost,critical:s.crit};
  u.cooldown=0;
}

function releaseWoodland(b,cast,verdict){
  for(const mark of cast.rite.targets){
    const target=b.units.find(t=>t.id===mark.id);
    if(target)b.statuses.remove(target,'corrosion',cast.id);
  }
  releaseFinale(b,cast.rite,verdict);
}

function beginCast(b,u,attack,targets,s,aim){
  const cast={kind:WOODLAND_MUSHROOM,id:b.nextId++,source:u.id,team:u.team,star:u.star,attack,start:b.time,
    direction:u.direction,origin:point(u),targetId:targets[0].id,focus:point(targets[0]),cursor:0,power:Math.min(u.damage,b.damage(u)),aim};
  b.beginAbility(u);
  u.skill=cast;
  if(cast.star===3){
    Object.assign(cast,{direction:directionTo(u,targets[0],u.direction),route:targets.map(t=>t.id),visited:[]});
    nextVisit(b,u,cast,cast.origin);
  }else{
    cast.end=cast.start+s.duration;
    if(cast.star===4)cast.band=laneBand(u.lane);
    if(cast.star===5){
      cast.rite={id:cast.id,source:u.id,team:u.team,mark:'woodlandExecution',minimumHealth:true,lockStatus:'timeStop'};
      for(const target of targets)b.applyStatus(target,EFFECTS.corrosion(s.verdict,{source:cast.id,defenseReduction:s.corrosion}));
      lockFinale(b,cast.rite,targets,s.verdict);
    }
  }
  emit(b,cast,'skillStart',{kind:WOODLAND_MUSHROOM,duration:s.duration});
}

function strikeBeat(b,u,cast,s,index,final=false){
  const targets=castTargets(b,u,cast,s);
  if(cast.star===2&&targets[0])cast.focus=point(targets[0]);
  const hit=cast.star===4?s.perBlade:s.limit/s.beats.length;
  const bleedScale=final&&cast.star===4?b.balance.statusDps('bleed',1):0;
  const bleed=bleedScale>0?s.bleed:0;
  const power=cast.star===4&&final?s.limit-s.beats.length*s.perBlade-bleed:hit;
  emit(b,cast,final?'woodlandFinish':'woodlandBlade',{index,focus:cast.focus,band:cast.band});
  for(const target of targets){
    const statuses=[];
    if(final&&s.corrosion)statuses.push(EFFECTS.corrosion(s.boost,{defenseReduction:s.corrosion}));
    if(bleed>0)statuses.push(EFFECTS.bleed(s.bleedTime,{stack:true,echo:false,feedback:'woodlandBleed',
      damagePerSecond:cast.power*bleed/s.bleedTime/bleedScale}));
    skillStrike(b,cast,target,cast.power*power,{damageMode:'fixed',echo:false,
      ...(cast.star===2&&final?{shieldFace:'rear'}:{}),feedback:final?'woodlandFinisher':'woodlandCut',statuses});
    emit(b,cast,'woodlandContact',{id:target.id,x:target.x,lane:target.lane,index,final});
  }
}

function stepNewCast(b,u,cast,s){
  const age=b.time-cast.start;
  if(cast.rite){
    if(!cast.verdict){
      anchorFinale(b,cast.rite);
      if(!cast.holding&&due(age,s.hold)){cast.holding=true;emit(b,cast,'woodlandHold');}
      if(due(age,s.verdict)){
        cast.verdict=true;
        emit(b,cast,'woodlandVerdict',{victims:cast.rite.targets});
        releaseWoodland(b,cast,{feedback:'woodlandVerdict'});
      }
    }
  }else{
    while(cast.cursor<s.beats.length&&due(age,s.beats[cast.cursor])){
      const i=cast.cursor++;
      strikeBeat(b,u,cast,s,i,cast.star<4&&cast.cursor===s.beats.length);
    }
    if(cast.star===4&&!cast.verdict&&due(age,s.verdict)){
      cast.verdict=true;strikeBeat(b,u,cast,s,s.beats.length,true);
    }
  }
  if(!due(b.time,cast.end))return;
  u.skill=null;u.woodlandReadyAt=cast.end+s.cooldown;
  applyBoost(b,u,s);
  if(b.lab?.hostId===u.id&&cast.star===5)b.lab.respawnAt=b.time+.22;
}

export function cancelWoodlandSkill(b,u){
  delete u.woodlandBasic;
  const cast=u.skill;
  if(cast?.kind!==WOODLAND_MUSHROOM)return;
  u.skill=null;
  if(cast.rite&&!cast.verdict)releaseWoodland(b,cast);
  if(cast.star!==3)u.woodlandReadyAt=b.time+WOODLAND_STARS[cast.star-1].cooldown;
  emit(b,cast,'woodlandCancel');
}

export function checkWoodlandCast(b,u){
  if(u.skill?.kind!==WOODLAND_MUSHROOM&&!u.woodlandBasic)return;
  if(u.abilityId!==WOODLAND_MUSHROOM||u.hp<=0||u.skill?.kind===WOODLAND_MUSHROOM&&u.skill.team!==u.team||
     u.grabbedBy||u.vineSwallow||u.jackRetreat||(!statusOf(u,'timeStop',b.time)&&!b.canAttack(u)))cancelWoodlandSkill(b,u);
}

function ordinary(b,u,attack){
  const swing=u.woodlandBasic;
  if(swing){
    if(!swing.hit&&due(b.time,swing.hitAt)){
      swing.hit=true;
      const target=b.targets(swing.attack).find(t=>t.id===swing.targetId);
      if(target&&laneGap(target,u)===0&&xGap(target,u)<=u.range+EPSILON&&b.canBasicAttack(u)){
        const extra=u.woodlandBoost?.until>b.time?u.woodlandBoost.critical:0;
        const critical=b.criticalRandom()*100<Math.min(100,b.balance.config.criticalRate+extra);
        if(b.rollBasicHit(u)){
          b.strike(u,target,b.damage(u),{critDecision:critical,feedback:'woodlandBasic'});
          b.emit('woodlandBasicHit',{id:u.id,x:target.x,lane:target.lane,direction:swing.direction,fromX:u.x,fromLane:u.lane,critical,fast:extra>0});
        }
      }
    }
    if(due(b.time,swing.end))delete u.woodlandBasic;
    return;
  }
  if(u.cooldown>EPSILON||!b.canBasicAttack(u))return;
  const target=targetOrder(u,b.targets(attack)).find(t=>laneGap(t,u)===0&&xGap(t,u)<=u.range+EPSILON);
  if(!target)return;
  const duration=Math.min(.47,u.interval/Math.max(.05,attackRate(u,b.time))*.62);
  u.cooldown=u.interval;
  u.woodlandBasic={start:b.time,end:b.time+duration,hitAt:b.time+duration*.48,attack,targetId:target.id,
    direction:directionTo(u,target,u.direction)};
  b.emit('attack',{id:u.id,kind:WOODLAND_MUSHROOM,...point(u)});
}

export function tickWoodlandMushroom(b,u){
  const s=WOODLAND_STARS[u.star-1],cast=u.skill;
  if(cast){
    if(cast.star===3){
      if(!b.canMove(u)){cancelWoodlandSkill(b,u);u.woodlandReadyAt=b.time+LEGACY.cooldown;}
      else if(due(b.time,cast.motion.end))finishVisit(b,u,cast);
    }
    else stepNewCast(b,u,cast,s);
    return;
  }
  if(u.woodlandLegacyBoostAt!==undefined){
    if(!due(b.time,u.woodlandLegacyBoostAt))return;
    delete u.woodlandLegacyBoostAt;
    applyBoost(b,u,LEGACY);
    u.cooldown=u.interval;
  }
  const attack=b.attackContext(u);
  if(!u.woodlandBasic&&due(b.time,u.woodlandReadyAt??0)&&
     (s.duration===undefined||b.time+s.duration<=b.timeLimit+EPSILON)){
    const teamTargets=b.targets(attack),band=laneBand(u.lane);
    const aim=u.star<=2&&u.autoSkillTarget?aimVector(u,u.autoSkillTarget):null;
    const targets=u.star===5?(attack.blindOrigin?[]:judgmentTargets(b,u)):
      u.star===3?teamTargets:u.star===4?teamTargets.filter(t=>inBand(t,band)):
      teamTargets.filter(t=>inBladeReach(u,t,s,aim));
    if(targets.length){beginCast(b,u,attack,targetOrder(u,targets),s,aim);return;}
  }
  ordinary(b,u,b.attackContext(u,true));
}

export function configureWoodlandTargets(b,host){
  const spots=host.star===1?[[0,1],[0,2],[0,3],[-1,2],[0,4]]:
    host.star===2?[[0,1],[-1,2],[1,3],[-2,2],[0,5]]:
    host.star===4?[[0,1],[-1,2],[1,2],[0,3],[-1,4],[1,4],[-2,2]]:
    [[0,1],[-2,2],[2,3],[-3,4],[3,4],...(host.star===5?[[1,2],[-1,2],[0,3],[3,4],[-4,5]]:[])];
  for(const [row,dx] of spots){
    const lane=Math.max(0,Math.min(RULES.lanes-1,host.lane+row));
    const col=columnAt(clampX(host.x+host.direction*dx*RULES.cell));
    if(b.units.some(t=>t.hp>0&&t.lane===lane&&t.col===col))continue;
    const team=host.team==='plants'?'zombies':'plants';
    const target=b.addUnit(team,team==='plants'?'pea':dx===5?'classic-dr-zomboss':'normal',1,lane,col);
    Object.assign(target,{hp:5100,maxHp:5100,speed:0,damage:0,range:0,abilityId:'bite',cooldown:100});
  }
}
