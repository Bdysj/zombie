import {RULES} from './config.js';
import {coversCell} from './board-occupancy.js';

export const STATUS_TYPES = Object.freeze({
  stun: {name: '晕眩', blocksAttack: true, blocksMove: true},
  freeze: {name: '冰冻', blocksAttack: true, blocksMove: true, damageColor: '#9feaff'},
  timeStop: {name: '时间凝固', blocksAttack: true, blocksMove: true},
  attackSlow: {name: '攻速降低'},
  moveHaste: {name: '移速提升',positive:true},
  daze: {name: '迷幻',blocksAttack:true},
  fear: {name: '恐惧',blocksAttack:true},
  suffocation: {name: '窒息',blocksBasicAttack:true},
  barrier: {name: '能量护盾',positive:true},
  damageReduction: {name: '堡垒护卫',positive:true},
  projectileGuard: {name: '叶伞护卫',positive:true},
  bind: {name: '束缚', blocksMove: true},
  butter: {name: '黄油黏附', blocksMove: true, damageColor: '#ffe1a0'},
  slow: {name: '减速', speedFactor: .10},
  corrosion: {name: '腐蚀'},
  weakness: {name: '虚弱'},
  shock: {name: '感电'},
  wet: {name: '浸湿'},
  magnetized: {name: '磁化'},
  steelBind: {name: '钢铁禁锢',blocksMove:true,blocksAttack:true},
  bungeeLock: {name: '绝对悬吊·待处决',blocksMove:true,blocksAttack:true},
  pogoLock: {name: '重力禁锢·待处决',blocksMove:true,blocksAttack:true},
  yetiLock: {name: '极寒禁锢·待处决',blocksMove:true,blocksAttack:true},
  balloonLock: {name: '气压锁定·待处决',blocksMove:true,blocksAttack:true},
  buoyancy: {name: '浮力禁锢',blocksMove:true,blocksAttack:true},
  deepLock: {name: '深海禁锢',blocksMove:true,blocksAttack:true},
  warMark: {name: '待处决',blocksMove:true,blocksAttack:true},
  starLock: {name: '星辰禁锢',blocksMove:true,blocksAttack:true},
  chompLock: {name: '待吞噬',blocksMove:true,blocksAttack:true},
  gloomLock: {name: '孢子禁锢',blocksMove:true,blocksAttack:true},
  amberLock: {name: '琥珀锁定',blocksMove:true},
  stoneLock: {name: '石化镇压',blocksMove:true,blocksAttack:true},
  foundation: {name: '岩墙封锁',blocksMobility:true},
  burn: {name: '灼烧', dot: true, damageColor: '#ffb164'},
  bleed: {name: '出血', dot: true, damageColor: '#f991b1'},
  poison: {name: '中毒', dot: true, damageColor: '#d99bff'},
  blind: {name: '失明'},
  planternLight:{name:'灯冠强化',positive:true},
  weightless: {name: '失重', advanced: true, blocksMove: true},
  frenzy: {name: '亢奋', positive: true},
  lastStand: {name: '破釜沉舟', positive: true},
  afterimage: {name: '残影', positive: true, advanced: true}
});

export const EFFECTS=Object.freeze(Object.fromEntries(Object.keys(STATUS_TYPES).map(kind=>
  [kind,(duration,options={})=>({...options,kind,duration})])));

const TICK = .25;
const EPSILON = 1e-8;
const finiteNonnegative = value => Number.isFinite(value) && value >= 0;

export function statusOf(unit, kind, time) {
  return unit.statuses?.find(status => status.kind === kind && status.started <= time && status.until > time + EPSILON);
}

export function blocksAction(unit, action, time) {
  return unit.statuses?.some(status => status.until > time + EPSILON && STATUS_TYPES[status.kind][action]) ?? false;
}

export const canMove = (unit, time) => !unit.knockFlight && !unit.chargeHeldBy && !blocksAction(unit, 'blocksMove', time);
export const canAttack = (unit, time) => !unit.knockFlight && !unit.chargeHeldBy && !blocksAction(unit, 'blocksAttack', time);
export const normalAccuracy = (unit,time) => Math.min(1,1-strongest(unit,'blind','missChance',time)+strongest(unit,'planternLight','accuracy',time));
export const isAirborne = (unit, time) => !(unit.groundedUntil>time)&&Boolean(unit.finaleLock?.lifted||unit.almanacFlying||(unit.knockFlight && unit.knockFlight.airborne !== false) ||
  unit.redAscend?.landAt > time || unit.impAction?.ground || unit.pixelCast?.kind==='jump'||unit.dolphinAirborne||
  statusOf(unit,'weightless',time)||statusOf(unit,'buoyancy',time));

function strongest(unit,kind,key,time,match){
  let value=0;
  for(const effect of unit.statuses??[]){
    if(effect.kind===kind&&effect.started<=time&&effect.until>time+EPSILON&&(!match||match(effect)))value=Math.max(value,effect[key]??0);
  }
  return value;
}

const primaryAttackBuff=status=>status.frenzyStyle==='sunrise'||status.frenzyStyle==='coffee';
const otherFrenzy=status=>!primaryAttackBuff(status);
export function attackRate(unit,time,includePrimaryAttackBuff=true){
  const slow=strongest(unit,'attackSlow','attackRate',time);
  const haste=Math.max(strongest(unit,'planternLight','attackRate',time),
    includePrimaryAttackBuff?strongest(unit,'frenzy','attackRate',time,primaryAttackBuff):0);
  return (1+strongest(unit,'frenzy','attackRate',time,otherFrenzy))*(1+haste)*
    (1-Math.max(slow,statusOf(unit,'shock',time)?.attackRate??0));
}

export const defenseFactor = (unit,time) => 1 - strongest(unit,'corrosion','defenseReduction',time);

export class StatusManager {
  constructor(battle) {
    this.battle = battle;
  }

  field(kind,cells,{source,duration}){
    if(!STATUS_TYPES[kind]?.speedFactor||!Number.isFinite(duration)||duration<=0)return;
    const fields=this.battle.statusFields??=[];
    const until=this.battle.time+duration;
    for(const {lane,col} of cells){
      if(!Number.isInteger(lane)||!Number.isInteger(col)||lane<0||lane>=RULES.lanes||col<0||col>=RULES.cols)continue;
      const previous=fields.find(field=>field.kind===kind&&field.source===source&&field.lane===lane&&field.col===col);
      if(previous)previous.until=Math.max(previous.until,until);
      else fields.push({kind,source,lane,col,started:this.battle.time,until});
    }
  }

  stepFields(){
    if(this.battle.statusFields?.length)this.battle.statusFields=this.battle.statusFields.filter(field=>
      field.until>this.battle.time+EPSILON);
  }

  fieldKinds(unit){
    const time=this.battle.time;
    if(isAirborne(unit,time))return [];
    return (this.battle.statusFields??[]).flatMap(field=>field.source!==unit.id&&
      field.until>time+EPSILON&&coversCell(unit,field)&&
      !(field.kind==='slow'&&unit.sledOnIce&&!unit.sledDisbanded)?[field.kind]:[]);
  }

  movementFactor(unit){
    const time=this.battle.time;
    let factor=unit.slowUntil>time?.75:1;
    for(const status of unit.statuses??[]){
      if(status.until>time+EPSILON)factor=Math.min(factor,status.speedFactor??STATUS_TYPES[status.kind].speedFactor??1);
    }
    for(const kind of this.fieldKinds(unit))factor=Math.min(factor,STATUS_TYPES[kind].speedFactor);
    return factor*(1+Math.max(strongest(unit,'moveHaste','moveRate',time),strongest(unit,'frenzy','moveRate',time)));
  }

  damageFactor(unit,time,projectile=false){return 1-Math.max(strongest(unit,'damageReduction','reduction',time),
    projectile?strongest(unit,'projectileGuard','reduction',time):0);}

  absorbBarrier(unit,amount,factor,onBlock){
    let remaining=amount;
    const time=this.battle.time;
    for(const barrier of unit.statuses??[]){
      if(remaining<=EPSILON)break;
      if(barrier.kind!=='barrier'||barrier.until<=time+EPSILON||!barrier.capacity)continue;
      const blocked=Math.min(barrier.capacity,remaining)*factor;
      barrier.capacity-=blocked;
      remaining-=blocked;
      if(blocked>0)onBlock?.(barrier,blocked);
    }
    for(const barrier of (unit.statuses??[]).filter(s=>s.kind==='barrier'&&s.capacity<=EPSILON))
      this.remove(unit,'barrier',barrier.source,barrier);
    return amount-remaining;
  }

  movementTime(unit,motion,startedAt,dt){
    const now=this.battle.time;
    const elapsed=Math.max(0,Math.min(dt,now-startedAt));
    const factor=this.movementFactor(unit);
    if(factor<1&&elapsed>0)motion.moveDelay=(motion.moveDelay??0)+elapsed*(1-factor);
    return now-(motion.moveDelay??0);
  }

  apply(unit, {kind, duration, source = null, damagePerSecond, attackBonus = 0, attackRate=0, accuracy=0, speedFactor, defenseReduction, attackReduction,
    moveRate=0, capacity=0, reduction, missChance, frenzyStyle, then, danceBeat=false, extend = false, stack = false, feedback,echo=true,fixedDps=false,capTick=false}) {
    const spec = Object.hasOwn(STATUS_TYPES, kind) && STATUS_TYPES[kind];
    if (!spec || !unit || unit.hp <= 0 || !Number.isFinite(duration) || duration <= 0 ||
        !finiteNonnegative(attackBonus) || !finiteNonnegative(attackRate) || !finiteNonnegative(accuracy) || accuracy>1 || (kind==='attackSlow'&&attackRate>1) ||
        !finiteNonnegative(moveRate)||!finiteNonnegative(capacity)||(kind==='barrier'&&!capacity)||
        (reduction!==undefined&&(!['damageReduction','projectileGuard'].includes(kind)||!finiteNonnegative(reduction)||reduction>1)) ||
        (speedFactor!==undefined&&(kind!=='slow'||!finiteNonnegative(speedFactor)||speedFactor>1)) ||
        (defenseReduction!==undefined&&(kind!=='corrosion'||!finiteNonnegative(defenseReduction)||defenseReduction>1)) ||
        (attackReduction!==undefined&&(kind!=='weakness'||!finiteNonnegative(attackReduction)||attackReduction>1)) ||
        (missChance!==undefined&&(kind!=='blind'||!finiteNonnegative(missChance)||missChance>1)) ||
        ((spec.dot || damagePerSecond !== undefined) && !finiteNonnegative(damagePerSecond))) return false;

    if(spec.dot&&!fixedDps)damagePerSecond=this.battle.balance.statusDps(kind,damagePerSecond);
    const now = this.battle.time;
    const statuses = unit.statuses ??= [];
    const stacked = spec.dot && stack;
    const distinct=spec.dot||['frenzy','attackSlow','moveHaste','corrosion','weakness','damageReduction','projectileGuard','foundation','wet','buoyancy','magnetized','steelBind','warMark','planternLight'].includes(kind)||speedFactor!==undefined;
    const sameBarrier=status=>kind!=='barrier'||(!feedback&&!status.feedback)||
      feedback===status.feedback&&status.source===source;
    const previous = !stacked && statuses.find(status => status.kind === kind &&
      sameBarrier(status)&&(!distinct || status.source === source && !status.stacked) &&
      status.speedFactor===speedFactor && status.defenseReduction===defenseReduction && status.attackReduction===attackReduction &&
      status.missChance===missChance);
    if (previous) {
      previous.until = extend ? Math.max(previous.until, now) + duration : Math.max(previous.until, now + duration);
      previous.attackBonus = Math.max(previous.attackBonus, attackBonus);
      if(attackRate)previous.attackRate=Math.max(previous.attackRate??0,attackRate);
      if(accuracy)previous.accuracy=Math.max(previous.accuracy??0,accuracy);
      if(moveRate)previous.moveRate=Math.max(previous.moveRate??0,moveRate);
      if(reduction!==undefined)previous.reduction=Math.max(previous.reduction??0,reduction);
      if(capacity)previous.capacity=Math.max(previous.capacity??0,capacity);
      if(frenzyStyle)previous.frenzyStyle=frenzyStyle;
      if(then)previous.then={effect:then,source};
      if(danceBeat)previous.danceBeat=true;
      if (damagePerSecond !== undefined) {
        previous.damagePerSecond = Math.max(previous.damagePerSecond ?? 0, damagePerSecond);
      }
      if(capTick)previous.capTick=true;
      if(!echo&&capTick)previous.echo=false;
      return true;
    }

    const status = {kind, source, started: now, until: now + duration, attackBonus, damagePerSecond};
    if(speedFactor!==undefined)status.speedFactor=speedFactor;
    if(defenseReduction!==undefined)status.defenseReduction=defenseReduction;
    if(attackReduction!==undefined)status.attackReduction=attackReduction;
    if(missChance!==undefined)status.missChance=missChance;
    if(attackRate)status.attackRate=attackRate;
    if(accuracy)status.accuracy=accuracy;
    if(moveRate)status.moveRate=moveRate;
    if(capacity)status.capacity=capacity;
    if(reduction!==undefined)status.reduction=reduction;
    if(frenzyStyle)status.frenzyStyle=frenzyStyle;
    if(then)status.then={effect:then,source};
    if(danceBeat)status.danceBeat=true;
    if (spec.dot) status.lastTick = now;
    if (feedback) status.feedback = feedback;
    if (!echo) status.echo=false;
    if (capTick) status.capTick=true;
    if (stacked) status.stacked = true;
    if (kind === 'lastStand') {
      status.deferred = 0;
      status.deferredFront = 0;
    }
    statuses.push(status);
    this.battle.emit('statusStart', {id: unit.id, team:unit.team,status: kind, x: unit.x, lane: unit.lane, source, ...(feedback&&{feedback})});
    return true;
  }

  damage(unit) {
    const time=this.battle.time;
    return this.battle.balance.attackPower(unit.damage,strongest(unit,'frenzy','attackBonus',time),
      statusOf(unit,'lastStand',time)?.attackBonus)*(1-strongest(unit,'weakness','attackReduction',time))*
      (1+strongest(unit,'planternLight','attackBonus',time));
  }

  remove(unit,kind,source,expected) {
    const index=unit.statuses?.findIndex(status=>status.kind===kind&&status.source===source&&(!expected||status===expected))??-1;
    if(index<0)return false;
    unit.statuses.splice(index,1);
    this.battle.emit('statusEnd',{id:unit.id,status:kind,x:unit.x,lane:unit.lane,source,
      last:!statusOf(unit,kind,this.battle.time)});
    return true;
  }

  defer(unit, amount, shieldFace, at, origin, piercing=0) {
    const stance = unit.statuses?.find(status => status.kind === 'lastStand' && status.started <= at && status.until + EPSILON >= at);
    if (!stance) return false;
    stance.deferred += amount;
    if(piercing)stance.deferredPiercing=(stance.deferredPiercing??0)+piercing;
    (stance.deferredHits ??= []).push({...origin, amount});
    const guardable=amount-piercing;
    if (shieldFace === 'front') stance.deferredFront += guardable;
    if (shieldFace === 'rear') stance.deferredRear = (stance.deferredRear ?? 0) + guardable;
    if (shieldFace === 'top') stance.deferredTop = (stance.deferredTop ?? 0) + guardable;
    return true;
  }

  step(unit) {
    const now = this.battle.time;
    const statuses = unit.statuses;
    if (!statuses?.length || unit.hp <= 0) return;

    // Order scheduled ticks and expirations even if a frame crosses multiple deadlines.
    while (unit.hp > 0) {
      let due, at = Infinity, tick = false;
      for (const status of statuses) {
        const isDot = STATUS_TYPES[status.kind].dot;
        const next = isDot ? Math.min(status.lastTick + TICK, status.until) : status.until;
        if (next <= now + EPSILON && (next < at - EPSILON || (isDot && !tick && next <= at + EPSILON))) {
          due = status;
          at = next;
          tick = isDot;
        }
      }
      if (!due) break;
      if (tick) {
        const amount = (at - due.lastTick) * due.damagePerSecond;
        due.lastTick = at;
        const damage = {source: due.source, damageStatus: due.kind, front: false, at,
          ...(due.feedback&&{feedback:due.feedback}),...(due.capTick&&{critical:false,damageCap:amount,damageMode:'fixed'})};
        if (this.battle.hit(unit, amount, damage) && due.source !== null) {
          const caster = this.battle.units.find(actor => actor.id === due.source);
          if (caster&&due.echo!==false) this.battle.echoStrike(caster, unit, amount, damage);
        }
        if (at < due.until - EPSILON) continue;
      }
      statuses.splice(statuses.indexOf(due), 1);
      if (due.kind === 'lastStand' && due.deferred > 0) {
        this.battle.hit(unit, due.deferred, {
          guardAmounts:{front:due.deferredFront,rear:due.deferredRear??0,top:due.deferredTop??0},
          armorPiercing:due.deferredPiercing,
          deferredHits:due.deferredHits
        });
      }
      this.battle.emit('statusEnd', {id: unit.id, status: due.kind, x: unit.x, lane: unit.lane, source:due.source,
        last:!statusOf(unit,due.kind,at),
        ...(due.feedback&&{feedback:due.feedback})});
      if(due.then)this.battle.applyStatus(unit,{...due.then.effect,source:due.then.source});
    }
  }
}
