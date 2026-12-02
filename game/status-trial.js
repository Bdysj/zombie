import {PLANTS,RULES,SNAPPING_VINE,UMBER_MUSHROOM,WOODLAND_MUSHROOM} from './config.js';
import {columnAt,footprintRadius} from './board-occupancy.js';

export const STATUS_TRIALS = Object.freeze({
  planternLight:{duration:3,attackRate:.35,attackBonus:.15,accuracy:.20},
  stun: {duration: 3},
  freeze: {duration: 3},
  timeStop: {duration: .5},
  attackSlow: {duration: 3,attackRate:.2},
  moveHaste: {duration: 4,moveRate:.30},
  daze: {duration: 3},
  fear: {duration: 3},
  warMark: {duration: 3},
  suffocation: {duration: 2},
  barrier: {duration: 4,capacity:90},
  damageReduction: {duration: 6,reduction:.60},
  projectileGuard: {duration: 6,reduction:.45},
  bind: {duration: 4},
  slow: {duration: 4},
  corrosion: {duration: 4, defenseReduction: .3},
  weakness: {duration: 4, attackReduction: .2},
  shock: {duration: 2,attackRate:.15},
  wet: {duration: 4},
  magnetized: {duration: 4},
  steelBind: {duration: 3},
  bungeeLock: {duration: 3},
  butter: {duration: 3},
  pogoLock: {duration: 3},
  balloonLock: {duration: 3},
  yetiLock: {duration: 3},
  buoyancy: {duration: 3},
  deepLock: {duration: 2},
  starLock: {duration: 2},
  chompLock: {duration: 2},
  gloomLock: {duration: 2},
  amberLock: {duration: 2},
  stoneLock: {duration: 2},
  foundation: {duration: 3},
  burn: {duration: 4, damagePerSecond: 24},
  bleed: {duration: 5, damagePerSecond: 24},
  poison: {duration: 4, damagePerSecond: 24},
  blind: {duration: 5},
  weightless: {duration: 5},
  frenzy: {duration: 5, attackBonus: 35},
  lastStand: {duration: 6, attackBonus: 85},
  afterimage: {duration: 6}
});

export function configureStatusTrial(battle, caster, kind) {
  const example=STATUS_TRIALS[kind];
  caster.skillStatus = {kind, ...example, once: true};
  if(example.damagePerSecond!==undefined)caster.skillStatus.damagePerSecond=battle.balance.attackValue(example.damagePerSecond);
  if(example.attackBonus!==undefined)caster.skillStatus.attackBonus=battle.balance.attackValue(example.attackBonus);
  const againstPlants = caster.team === 'zombies';
  const team = againstPlants ? 'plants' : 'zombies';
  const targetKind = againstPlants ? (kind === 'weightless' ? 'nut' : 'pea') : 'charger';
  const target = battle.addUnit(team, targetKind, 1, caster.lane, caster.col);
  const melee = caster.abilityId === 'bite' || caster.abilityId === 'nut' ||
    ([WOODLAND_MUSHROOM,UMBER_MUSHROOM,SNAPPING_VINE].includes(caster.abilityId) && caster.star <= 2);
  const controlsMove = ['bind', 'stun', 'freeze', 'timeStop', 'weightless'].includes(kind);
  const distance = caster.type === 'charger' && caster.abilityId === 'bite' ?
    (footprintRadius(caster) + 1.6) * RULES.cell :
    !againstPlants && !melee && (controlsMove || kind === 'afterimage') ? 2.5 : .76;
  target.x = caster.x + caster.direction * distance;
  target.col = columnAt(target.x);
  target.hp = target.maxHp = 5000;
  target.damage = kind === 'lastStand' ? 42 : 18;
  target.interval = .9;
  target.range = PLANTS[targetKind]?.range ?? .8;
  if (kind === 'lastStand') {
    caster.hp = caster.maxHp = Math.max(battle.balance.healthValue(900), caster.maxHp);
    caster.shield = 0;
  }
  if (kind === 'blind') {
    const ally = battle.addUnit(team, targetKind, 1, target.lane, target.col);
    ally.x = target.x + caster.direction * .65;
    ally.hp = ally.maxHp = 1200;
    ally.abilityId = 'bite';
    ally.speed = ally.damage = ally.range = 0;
  }
  battle.lab.targetId = target.id;
}
