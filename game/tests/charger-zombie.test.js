import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES, cellX} from '../config.js';
import {footprint} from '../board-occupancy.js';
import {isAirborne, statusOf} from '../statuses.js';

const tick = 1 / 60;
const step = (battle, frames) => {
  for (let i = 0; i < frames; i++) battle.step(tick);
};
function until(battle, predicate) {
  for (let i = 0; i < 300 && !predicate(); i++) battle.step(tick);
  assert.ok(predicate());
}
function fixture(star) {
  const battle = new Duel({starter: false, ai: false});
  const charger = battle.addUnit('zombies', 'charger', star, 4, 5);
  battle.start();
  return {battle, charger};
}
function dummy(battle, lane, col, team = 'plants') {
  const target = battle.addUnit(team, team === 'plants' ? 'pea' : 'shield', 1, lane, col);
  Object.assign(target, {damage: 0, speed: 0, range: 0, abilityId: 'bite'});
  return target;
}

test('one-star charger bites up close and waits three seconds between charges', () => {
  const {battle, charger} = fixture(1);
  const target = dummy(battle, 4, 4);
  target.x = charger.x - .76;
  step(battle, 1);
  assert.equal(charger.mode, 'bite');
  assert.equal(target.hp, target.maxHp - charger.damage);
  assert.equal(charger.charge, undefined);

  target.x = cellX(3);
  step(battle, 1);
  until(battle, () => !charger.charge);
  const end = battle.events.find(event => event.type === 'chargeEnd');
  assert.equal(charger.chargeReadyAt, end.at + 3);
  assert.equal(target.x, cellX(3));
  assert.equal(target.hp, target.maxHp - 2 * charger.damage);
  assert.equal(statusOf(target, 'stun', battle.time), undefined);

  const next = dummy(battle, 4, 2);
  target.hp = 0;
  charger.speed = 0;
  step(battle, 179);
  assert.equal(charger.charge, null);
  step(battle, 1);
  assert.equal(charger.charge.targetId, next.id);
});

test('two-star charger hits each of three cells in order and pushes both teams to the final cell', () => {
  const {battle, charger} = fixture(2);
  const targets = [dummy(battle, 4, 2), dummy(battle, 4, 3, 'zombies'), dummy(battle, 4, 4)];
  const outside = [dummy(battle, 4, 1), dummy(battle, 5, 3)];
  step(battle, 1);
  until(battle, () => !charger.charge);
  const hits = battle.events.filter(event => event.type === 'chargeImpact');
  assert.deepEqual(hits.map(event => event.id), targets.map(target => target.id).reverse());
  assert.ok(hits[0].at < hits[1].at && hits[1].at < hits[2].at);
  for (const target of targets) {
    assert.equal(target.x, cellX(2));
    assert.equal(target.col, 2);
    assert.equal(target.chargeHeldBy, undefined);
    assert.equal(statusOf(target, 'stun', battle.time).until, battle.time + 1);
  }
  assert.ok(outside.every(target => target.hp === target.maxHp));
});

test('three-star windup stays stationary for one second and can be interrupted', () => {
  const {battle, charger} = fixture(3);
  const target = dummy(battle, 4, 3);
  step(battle, 60);
  assert.equal(charger.mode, 'chargeWindup');
  assert.equal(charger.x, cellX(5));
  assert.equal(target.hp, target.maxHp);
  step(battle, 1);
  assert.equal(charger.mode, 'charge');
  assert.ok(Math.abs(charger.x - cellX(5)) < 1e-8);
  until(battle, () => !charger.charge);
  assert.equal(statusOf(target, 'stun', battle.time).until, battle.time + 2);

  const interrupted = fixture(3);
  const other = dummy(interrupted.battle, 4, 3);
  step(interrupted.battle, 30);
  interrupted.battle.applyStatus(interrupted.charger, {kind: 'bind', duration: 2});
  step(interrupted.battle, 60);
  assert.equal(interrupted.charger.x, cellX(5));
  assert.equal(interrupted.charger.charge, null);
  assert.equal(other.hp, other.maxHp);
});

test('four-star launch reserves distinct vacant landings and defers attached stun until landing', () => {
  const {battle, charger} = fixture(4);
  const targets = [dummy(battle, 4, 4), dummy(battle, 4, 3)];
  const blocker = dummy(battle, 0, 0);
  battle.rng = () => 0;
  charger.skillStatus = {kind: 'stun', duration: 3, once: true};
  until(battle, () => targets.every(unit => unit.knockFlight));
  assert.ok(targets.every(unit => unit.x === cellX(2) && isAirborne(unit, battle.time)));
  assert.equal(battle.move('plants', blocker.id, 0, 1).ok, false);
  battle.hit(charger, charger.hp);
  step(battle, 20);
  assert.ok(targets.every(unit => unit.knockFlight && !statusOf(unit, 'stun', battle.time)));
  assert.equal(battle.events.some(event => event.type === 'statusStart' && event.status === 'stun'), false);
  until(battle, () => targets.every(unit => !isAirborne(unit, battle.time)));
  assert.deepEqual(targets.map(unit => [unit.lane, unit.col]), [[0, 1], [0, 2]]);
  for (const [i, unit] of targets.entries()) {
    const landed = battle.events.findIndex(event => event.id === unit.id && event.type === 'chargeLand');
    const stunned = battle.events.findIndex(event => event.id === unit.id && event.type === 'statusStart');
    assert.ok(landed >= 0 && landed < stunned);
    assert.equal(statusOf(unit, 'stun', battle.time).until, battle.time + (i ? 2 : 3));
  }
});

test('five-star charge sweeps twelve cells and gathers targets while moving at most three cells', () => {
  const {battle, charger} = fixture(5);
  const targets = [];
  for (let lane = 3; lane <= 5; lane++) {
    for (let col = 0; col <= 3; col++) targets.push(dummy(battle, lane, col));
  }
  const outside = [dummy(battle, 2, 1), dummy(battle, 6, 3)];
  until(battle, () => targets.every(unit => unit.knockFlight));
  assert.equal(footprint(charger).length, 9);
  assert.ok(Math.abs(charger.x - cellX(5)) <= 3 * RULES.cell + 1e-8);
  assert.equal(charger.col, 2);
  assert.ok(targets.every(unit => unit.knockFlight.fromLane === 4 && unit.knockFlight.fromX === cellX(0)));
  assert.ok(outside.every(unit => unit.hp === unit.maxHp && !unit.knockFlight));
  until(battle, () => targets.every(unit => !unit.knockFlight));
  assert.equal(new Set(targets.map(unit => `${unit.lane},${unit.col}`)).size, 12);
  assert.ok(targets.every(unit => statusOf(unit, 'stun', battle.time).until === battle.time + 2));
});

test('giant deployment and merging reserve the complete footprint before consuming anything', () => {
  const battle = new Duel({starter: false, ai: false});
  const team = 'zombies';
  const buy = (star, lane, col) => {
    battle.shops[team][0] = {unit: 'charger', star};
    return battle.place(team, 0, lane, col);
  };
  const charger = battle.addUnit(team, 'charger', 4, 0, 6);
  const blocker = battle.addUnit(team, 'normal', 1, 1, 4);
  assert.equal(buy(4, 0, 6).ok, false);
  assert.equal(charger.star, 4);
  assert.equal(battle.economy[team], 30);
  assert.equal(battle.move(team, blocker.id, 4, 4).ok, true);
  assert.equal(buy(4, 0, 6).ok, true);
  assert.deepEqual([charger.star, charger.lane, charger.col], [5, 1, 5]);
  assert.equal(buy(1, 2, 4).ok, false);
  assert.equal(buy(5, 6, 6).ok, false);
  assert.equal(buy(5, 6, 5).ok, true);
});

test('a giant takes ranged hits through the outer lanes of its footprint', () => {
  const {battle, charger} = fixture(5);
  const shooter = battle.addUnit('plants', 'pea', 1, 3, 0);
  const outside = battle.addUnit('plants', 'pea', 1, 2, 0);
  shooter.offenseReadyAt=outside.offenseReadyAt=Infinity;
  charger.speed = 0;
  charger.chargeReadyAt = Infinity;
  until(battle, () => charger.hp < charger.maxHp);
  assert.equal(charger.hp, charger.maxHp - shooter.damage);
  assert.ok(!battle.events.some(event => event.type === 'attack' && event.id === outside.id));
});
