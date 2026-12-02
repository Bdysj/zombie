import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {STATUS_TYPES, statusOf} from '../statuses.js';

function advance(battle, seconds) {
  for (let frame = 0; frame < Math.round(seconds * 60); frame++) battle.step(1 / 60);
}

function match() {
  const battle = new Duel({starter: false, ai: false});
  battle.start();
  return battle;
}

test('every preview status is triggered by a plant and by a zombie skill, then expires', () => {
  for (const [kind, spec] of Object.entries(STATUS_TYPES)) {
    for (const [catalog, ability] of [['plants', 'pea'], ['zombies', 'normal']]) {
      const battle = match();
      battle.configureLab({catalog, kind: ability, star: 1, status: kind});
      const targetId = spec.positive ? battle.demoHost.id : battle.lab.targetId;
      const target = battle.units.find(unit => unit.id === targetId);
      assert.ok(target, `${catalog}: ${kind} needs a preview target`);
      for(let frame=0;frame<120&&!statusOf(target,kind,battle.time);frame++)battle.step(1/60);
      assert.ok(statusOf(target, kind, battle.time), `${catalog}: ${kind}`);
      assert.ok(battle.events.some(event => event.type === 'statusStart' && event.id === targetId &&
        event.status === kind && event.source === battle.demoHost.id));
      advance(battle, 7);
      assert.ok(!statusOf(target, kind, battle.time));
      assert.ok(battle.events.some(event => event.type === 'statusEnd' && event.id === targetId && event.status === kind));
      assert.equal(battle.events.filter(event => event.type === 'statusStart' && event.status === kind).length, 1);
    }
  }
});

test('stun and freeze suppress attacks and movement while bind only prevents movement', () => {
  for (const kind of ['stun', 'freeze', 'bind']) {
    const battle = match();
    const plant = battle.addUnit('plants', 'pea', 1, 4, 2);
    const zombie = battle.addUnit('zombies', 'charger', 1, 4, 3);
    zombie.x = plant.x + .7;
    battle.applyStatus(plant, {kind, duration: .75});
    battle.applyStatus(zombie, {kind, duration: .75});
    const start = zombie.x;
    assert.equal(battle.move('plants', plant.id, 4, 1).ok, false);
    assert.equal(battle.move('zombies', zombie.id, 4, 4).ok, false);
    advance(battle, .5);
    assert.equal(zombie.x, start);
    assert.equal(plant.hp < plant.maxHp, kind === 'bind');
    assert.equal(zombie.hp < zombie.maxHp, kind === 'bind');
    advance(battle, .9);
    assert.ok(plant.hp < plant.maxHp && zombie.hp < zombie.maxHp);
  }
});

test('burn and poison stack across sources, refresh by source and pay a prorated last tick', () => {
  const battle = match();
  const target = battle.addUnit('zombies', 'shield', 1, 8, 6);
  for (const [kind, source, damagePerSecond] of [['burn', 1, 10], ['poison', 1, 20], ['poison', 2, 30]]) {
    assert.equal(battle.applyStatus(target, {kind, source, duration: .6, damagePerSecond}), true);
  }
  battle.applyStatus(target, {kind: 'poison', source: 1, duration: .6, damagePerSecond: 10});
  assert.equal(battle.applyStatus(target, {kind: 'poison', duration: .6, damagePerSecond: NaN}), false);
  assert.equal(battle.applyStatus(target, {kind: 'toString', duration: 2}), false);
  battle.step(.6);
  assert.ok(Math.abs(target.hp - (target.maxHp - 36)) < 1e-8);
  assert.equal(target.shield, target.initialShield);
  assert.equal(target.statuses.length, 0);
});

test('a blinded ranged attacker hits a nearby ally behind it and cannot reach an enemy or distant ally', () => {
  const battle = match();
  const shooter = battle.addUnit('plants', 'pea', 1, 4, 3);
  const nearby = battle.addUnit('plants', 'nut', 1, 4, 2);
  const distant = battle.addUnit('plants', 'nut', 1, 4, 1);
  const enemy = battle.addUnit('zombies', 'charger', 1, 4, 6);
  battle.applyStatus(shooter, {kind: 'blind', duration: 2});
  advance(battle, 1);
  assert.equal(nearby.hp, nearby.maxHp - shooter.damage);
  assert.equal(distant.hp, distant.maxHp);
  assert.equal(enemy.hp, enemy.maxHp);
});

test('a blinded global skill applies its effect only to nearby allies', () => {
  const battle = match();
  const caster = battle.addUnit('plants', 'bloom', 3, 4, 3);
  const nearby = battle.addUnit('plants', 'nut', 1, 4, 2);
  const distant = battle.addUnit('plants', 'nut', 1, 4, 0);
  const enemy = battle.addUnit('zombies', 'charger', 1, 8, 6);
  battle.applyStatus(caster, {kind: 'blind', duration: 2});
  advance(battle, 1.75);
  assert.equal(battle.zones[0].global, false);
  assert.ok(statusOf(nearby, 'poison', battle.time) && nearby.hp < nearby.maxHp);
  assert.equal(distant.hp, distant.maxHp);
  assert.equal(enemy.hp, enemy.maxHp);
});

test('weightlessness fixes the cell and blocks grounded melee while ranged attacks still land', () => {
  const battle = match();
  const zombie = battle.addUnit('zombies', 'charger', 1, 4, 4);
  const nut = battle.addUnit('plants', 'nut', 1, 4, 2);
  zombie.x = nut.x + .75;
  const start = zombie.x;
  battle.applyStatus(zombie, {kind: 'weightless', duration: 3});
  advance(battle, .75);
  assert.equal(zombie.x, start);
  assert.equal(zombie.hp, zombie.maxHp);
  assert.equal(nut.hp, nut.maxHp);
  assert.equal(battle.enchant('zombies', zombie.id, 'pea').ok, true);
  zombie.offenseReadyAt=Infinity;
  advance(battle, .5);
  assert.equal(nut.hp, nut.maxHp - zombie.damage);
});

test('last stand boosts attack and settles front and rear damage together at expiration', () => {
  const battle = match();
  const target = battle.addUnit('zombies', 'shield', 1, 4, 6);
  const oldHp = target.hp;
  battle.applyStatus(target, {kind: 'lastStand', duration: .6, attackBonus: 75});
  battle.applyStatus(target, {kind: 'frenzy', duration: .25, attackBonus: 15});
  assert.equal(battle.damage(target), target.damage + 90);
  battle.hit(target, 190);
  battle.hit(target, 40, {front: false});
  battle.applyStatus(target, {kind: 'burn', duration: .75, damagePerSecond: 8});
  battle.step(.5);
  assert.equal(battle.damage(target), target.damage + 75);
  assert.equal(target.hp, oldHp);
  assert.equal(target.shield, target.initialShield);
  battle.step(.1);
  assert.equal(target.hp, oldHp - 54);
  assert.equal(target.shield, 0);
  assert.equal(battle.damage(target), target.damage);
  assert.deepEqual(battle.events.filter(event => event.type === 'hit').map(event => event.amount), [234]);
  battle.step(.15);
  assert.equal(target.hp, oldHp - 56);
});

test('afterimages add two 40% hits and optional DPS limits their repeat rate', () => {
  for (const damagePerSecond of [undefined, 10]) {
    const battle = match();
    const caster = battle.addUnit('plants', 'pea', 1, 0, 2);
    const target = battle.addUnit('zombies', 'charger', 1, 8, 5);
    battle.applyStatus(caster, {kind: 'afterimage', duration: 3, damagePerSecond});
    battle.strike(caster, target, 20);
    battle.strike(caster, target, 20);
    assert.equal(target.hp, target.maxHp - (damagePerSecond ? 56 : 72));
    const damage = battle.events.filter(event => event.type === 'hit').map(event => event.amount);
    assert.deepEqual(damage.slice(0, 3), [20, 8, 8]);
  }
});

test('afterimages replicate skill damage that is delivered over time', () => {
  const losses = [];
  for (const useClones of [false, true]) {
    const battle = match();
    battle.configureLab({kind: 'bloom', star: 3});
    if (useClones) battle.applyStatus(battle.demoHost, {kind: 'afterimage', duration: 3});
    advance(battle, 2);
    const victim = battle.zombies[0];
    losses.push(victim.maxHp - victim.hp);
  }
  assert.ok(losses[0] > 0 && Math.abs(losses[1] - losses[0] * 1.8) < 1e-8);
});
