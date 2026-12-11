import {RULES, cellX} from './config.js';
import {blocksCell, columnAt, coversCell, footprint, footprintRadius, laneGap, setCell, xGap} from './board-occupancy.js';
import {EFFECTS, attackRate, isAirborne, statusOf} from './statuses.js';
import {startKnock} from './knock-motion.js';

const COOLDOWN = 3;
const FLIGHT_SECONDS = .65;
const EPSILON = 1e-8;
const CHARGE = [
  {columns: 2, windup: 0, stun: 0, launch: false},
  {columns: 3, windup: 0, stun: 1, launch: false},
  {columns: 3, windup: 1, stun: 2, launch: false},
  {columns: 3, windup: 1, stun: 2, launch: true},
  {columns: 4, windup: 1, stun: 2, launch: true}
];

export function chargerSkillInfo(star) {
  const {columns, windup, stun, launch} = CHARGE[star - 1];
  const giant = star === 5;
  return {
    name: ['冲锋与啃咬', '三格冲撞', '蓄力冲撞', '冲撞击飞', '巨型冲撞'][star - 1],
    timing: `${windup ? `原地蓄力 ${windup} 秒 · ` : ''}冲锋冷却 ${COOLDOWN} 秒`,
    steps: [
      giant ? '巨型身体占用 3×3 格，压低身体原地蓄力' :
        windup ? '压低身体，原地蓄力 1 秒' : '近身优先啃咬，有距离时发动冲锋',
      giant ? '身体最多前进 3 格，收拢前方 3 行 × 4 列内的单位' :
        star === 1 ? `冲向本路前方 ${columns} 格内的最近敌人` : '逐格冲撞，将本路沿途单位推至第三格',
      launch ? `将目标撞飞至随机格，落地后眩晕 ${stun} 秒` :
        stun ? `推到终点后眩晕 ${stun} 秒` : '撞击造成一次面板伤害，近身继续啃咬'
    ],
    note: star === 1 ? '冲锋冷却期间可走近敌人并啃咬。' :
      '有敌人在路径上时启动冲锋，沿途碰到的双方地面单位各受一次面板伤害。'
  };
}

function chargePath(unit, direction, count) {
  const radius = footprintRadius(unit);
  // Auto-battle targets can already press against a wide charger's front edge, so its
  // released charge sweeps from the front column of its own footprint.
  const first = columnAt(unit.x) + direction * (unit.autoSkillTarget ? 1 : radius + 1);
  // Auto-battle units stand on fractional lanes; cells are whole rows.
  const row = Math.round(unit.lane);
  const cells = [];
  for (let step = 0; step < count; step++) {
    const col = first + step * direction;
    if (col < 0 || col >= RULES.cols) break;
    for (let lane = row - radius; lane <= row + radius; lane++) cells.push({lane, col});
  }
  return cells;
}

const collidable = (unit, time) => unit.hp > 0 && !unit.invulnerable && !unit.grabbedBy && !unit.mireCast && !unit.mireSink?.full &&
  !unit.chargeHeldBy && !isAirborne(unit, time) && unit.rebirthLeft <= 0 &&
  !(unit.skill?.kind === 'nut' && unit.skill.age >= .65 && unit.skill.age < 1.45);

function positionAtImpact(unit, lane, col) {
  const radius = footprintRadius(unit);
  setCell(unit, Math.max(radius, Math.min(RULES.lanes - 1 - radius, lane)),
    Math.max(radius, Math.min(RULES.cols - 1 - radius, col)));
}

function event(battle, type, unit, detail = {}) {
  battle.emit(type, {id: unit.id, x: unit.x, lane: unit.lane, ...detail});
}

export function endCharge(battle, unit) {
  if (!unit.charge) return;
  for (const target of battle.units) {
    if (target.chargeHeldBy !== unit.id) continue;
    delete target.chargeHeldBy;
    positionAtImpact(target, Math.round(target.lane), columnAt(target.x));
  }
  unit.charge = null;
  unit.chargeReadyAt = battle.time + COOLDOWN;
  unit.mode = 'idle';
}

function landingsFor(battle, targets) {
  const occupied = new Set();
  const key = ({lane, col}) => lane * RULES.cols + col;
  for (const unit of battle.units) {
    if (unit.hp <= 0 || targets.includes(unit)) continue;
    for (const cell of footprint(unit, unit.knockFlight?.toLane ?? Math.round(unit.lane),
      unit.knockFlight ? columnAt(unit.knockFlight.toX) : columnAt(unit.x))) occupied.add(key(cell));
  }

  const landings = new Map();
  // Reserve room for large bodies before assigning one-cell units.
  for (const unit of [...targets].sort((a, b) => footprintRadius(b) - footprintRadius(a))) {
    const radius = footprintRadius(unit);
    const free = [];
    for (let lane = radius; lane < RULES.lanes - radius; lane++) {
      for (let col = radius; col < RULES.cols - radius; col++) {
        if (footprint(unit, lane, col).every(cell => !occupied.has(key(cell)))) free.push({lane, col});
      }
    }
    // A board packed by earlier pushes can have fewer empty cells than victims.
    const landing = free[Math.floor(battle.rng() * free.length)] ?? {lane: unit.lane, col: unit.col};
    for (const cell of footprint(unit, landing.lane, landing.col)) occupied.add(key(cell));
    landings.set(unit.id, landing);
  }
  return landings;
}

function launchTargets(battle, caster, targets, stun, hits) {
  const landings = landingsFor(battle, targets);
  for (const unit of targets) {
    const duration=Math.max(stun,hits.find(hit=>hit.id===unit.id).extraStun??0);
    startKnock(battle,caster,unit,landings.get(unit.id),{kind:'charge',stun:duration,duration:FLIGHT_SECONDS});
  }
}

export const alternateChargeLanding=(battle,unit)=>landingsFor(battle,[unit]).get(unit.id);

function finishCharge(battle, unit, charge, profile) {
  const targets = battle.units.filter(target => target.chargeHeldBy === unit.id && target.hp > 0);
  for (const target of targets) positionAtImpact(target, unit.star === 5 ? unit.lane : target.lane, charge.endCol);
  endCharge(battle, unit);
  if (profile.launch) launchTargets(battle, unit, targets, profile.stun, charge.hits);
  else if (profile.stun) {
    for (const target of targets) battle.applyStatus(target,EFFECTS.stun(profile.stun,{source:unit.id}));
  }
  event(battle, 'chargeEnd', unit);
}

function advanceCharge(battle, unit, profile, dt) {
  const charge = unit.charge;
  if (battle.time + EPSILON < charge.startsAt) return;
  if (unit.mode !== 'charge') {
    unit.mode = 'charge';
    event(battle, 'chargeStart', unit, {star: unit.star});
  }
  const motionTime=battle.statuses.movementTime(unit,charge,charge.startsAt,dt);
  const progress = Math.max(0, Math.min(1, (motionTime - charge.startsAt) / charge.duration));
  const distance = (charge.endX - charge.fromX) * progress;
  unit.x = charge.fromX + distance;
  unit.col = columnAt(unit.x);
  const rows = footprintRadius(unit) * 2 + 1;
  const passedCells = Math.floor(progress * charge.cells.length / rows + EPSILON) * rows;
  const reached = charge.cells.slice(charge.passedCells, passedCells);
  charge.passedCells = passedCells;
  const collisions = reached.length ? battle.units
    .filter(target => target.id !== unit.id && collidable(target, battle.time) &&
      (unit.star !== 1 || target.id === charge.targetId) && !charge.hits.some(hit => hit.id === target.id))
    .map(target => ({target, index: reached.findIndex(cell => coversCell(target, cell))}))
    .filter(collision => collision.index !== -1)
    .sort((a, b) => a.index - b.index || a.target.id - b.target.id) : [];
  for (const {target} of collisions) {
    if (profile.stun) {
      endCharge(battle, target);
      battle.cancelSkill(target);
      target.mode = 'idle';
      target.chargeHeldBy = unit.id;
    }
    const hit = {id: target.id, contactX: target.x, contactLane: target.lane, progress};
    charge.hits.push(hit);
    hit.extraStun = battle.strike(unit, target, battle.damage(unit), {
      shieldFace:charge.direction===target.direction?'rear':'front',deferStun:profile.launch
    });
    event(battle, 'chargeImpact', target, {source: unit.id, star: unit.star});
  }
  for (const hit of charge.hits) {
    const target = battle.units.find(other => other.id === hit.id);
    if (target?.chargeHeldBy !== unit.id || target.hp <= 0) continue;
    const push = (progress - hit.progress) / Math.max(EPSILON, 1 - hit.progress);
    target.x = hit.contactX + (cellX(charge.endCol) - hit.contactX) * push;
    target.lane = unit.star === 5 ? hit.contactLane + (unit.lane - hit.contactLane) * push : hit.contactLane;
    target.col = columnAt(target.x);
  }
  if (progress >= 1 - EPSILON) finishCharge(battle, unit, charge, profile);
}

function startCharge(battle, unit, direction, profile, cells, target) {
  const radius = footprintRadius(unit);
  const endCol = unit.star === 1 ? columnAt(target.x) : cells.at(-1).col;
  const impactX = unit.star === 1 ? target.x : cellX(endCol);
  const travel = Math.max(0, Math.min(radius ? 3 * RULES.cell : Infinity,
    (impactX - unit.x) * direction - (radius + (unit.star === 1 ? footprintRadius(target) : 0)) * RULES.cell - .805,
    (cellX(direction < 0 ? radius : RULES.cols - 1 - radius) - unit.x) * direction));
  unit.direction = direction;
  battle.beginAbility(unit);
  unit.charge = {
    fromX: unit.x, endX: unit.x + direction * travel, endCol, direction, cells, targetId: target.id,
    windup: profile.windup, startsAt: battle.time + profile.windup,
    duration: Math.max(.22, travel / 9), passedCells: 0, hits: []
  };
  unit.mode = profile.windup ? 'chargeWindup' : 'charge';
  event(battle, profile.windup ? 'chargeWindup' : 'chargeStart', unit, {star: unit.star});
}

export function tickChargerZombie(battle, unit, dt) {
  unit.cooldown = Math.max(0, unit.cooldown - dt*attackRate(unit,battle.time));
  const profile = CHARGE[unit.star - 1];
  const movable = battle.canMove(unit);
  const attack = battle.attackContext(unit, true);
  if (unit.charge) {
    if (!movable || battle.blocksMobility(unit) || !battle.canAttack(unit) || attack.blindOrigin) endCharge(battle, unit);
    else advanceCharge(battle, unit, profile, dt);
    return;
  }
  if (!battle.canAttack(unit)) return;

  const enemies = battle.targets(attack).filter(target => !target.grabbedBy && !target.chargeHeldBy);
  const nearby = enemies.filter(target => laneGap(unit, target) === 0)
    .sort((a, b) => xGap(unit, a) - xGap(unit, b) || a.id - b.id);
  const contact = nearby.find(target => attack.blindOrigin || xGap(unit, target) <= unit.range + EPSILON);
  if (contact && !unit.autoSkillTarget) {
    unit.direction = Math.sign(contact.x - unit.x) || unit.direction;
    unit.mode = 'bite';
    if (unit.cooldown <= EPSILON) {
      battle.beginAbility(unit);
      battle.strike(unit, contact, battle.damage(unit));
      event(battle, 'attack', unit);
      unit.cooldown = unit.interval;
    }
    return;
  }
  if (!movable || attack.blindOrigin) return;

  if (!battle.blocksMobility(unit) && battle.time + EPSILON >= (unit.chargeReadyAt ?? 0)) {
    const viable = enemies.filter(target => collidable(target, battle.time))
      .sort((a, b) => xGap(unit, a) - xGap(unit, b) || a.id - b.id);
    for (const target of viable) {
      const direction = Math.sign(target.x - unit.x) || unit.direction;
      let cells = chargePath(unit, direction, profile.columns);
      if (!cells.some(cell => coversCell(target, cell))) continue;
      if (unit.star === 1) cells = cells.filter(cell => (cell.col - columnAt(target.x)) * direction <= 0);
      startCharge(battle, unit, direction, profile, cells, target);
      return;
    }
  }
  unit.mode = 'walk';
  if (nearby.length) battle.walkToward(unit, nearby[0], dt);
}

export function configureChargerTargets(battle, host) {
  setCell(host, 4, 5);
  host.direction = -1;
  const cells = host.star === 5 ? [[3, 3], [4, 3], [5, 2], [3, 1], [5, 0]] :
    host.star === 1 ? [[4, 3]] : [[4, 4], [4, 3], [4, 2]];
  for (const [lane, col] of cells) {
    const target = battle.addUnit('plants', 'pea', 1, lane, col);
    target.hp = target.maxHp = 180;
    target.speed = target.damage = target.range = 0;
    target.abilityId = 'bite';
  }
}
