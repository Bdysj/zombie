import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {createSkillTrial} from '../balance-preview.js';
import {MELON,MELON_STARS} from '../melon-skill.js';
import {EFFECTS} from '../statuses.js';

const display = battle => battle.drain().filter(event =>
  ['hit', 'damageNumber'].includes(event.type) && event.damageAmount > 0);

function play(battle, seconds) {
  const hits = [];
  for (let frame = 0; frame < seconds * 60; frame++) {
    battle.step(1 / 60);
    hits.push(...display(battle));
  }
  return hits;
}

function fixture() {
  const battle = new Duel({training: true, starter: false, ai: false});
  const plant = battle.addUnit('plants', 'pea', 1, 4, 2);
  const zombie = battle.addUnit('zombies', 'charger', 1, 4, 4);
  return {battle, plant, zombie};
}

test('a default match produces critical damage and ordinary damage for both factions', () => {
  const battle = new Duel({ai: false});
  battle.start();
  const hits = play(battle, 30);
  for (const sourceTeam of ['plants', 'zombies']) {
    const attacks = hits.filter(hit => hit.sourceTeam === sourceTeam && !hit.feedback && !hit.damageStatus);
    assert.ok(attacks.some(hit => hit.critical), sourceTeam);
    assert.ok(attacks.some(hit => !hit.critical), sourceTeam);
  }
});

test('the melon and normal zombie previews produce critical hits within their skill damage limits', () => {
  const melon = createSkillTrial({kind: MELON, star: 3});
  const melonPower = melon.demoHost.damage;
  const spec = MELON_STARS[MELON][2];
  const melonHits = play(melon, 3).filter(hit => hit.feedback?.startsWith('melonBounce'));
  const totals = new Map();
  for (const hit of melonHits) totals.set(hit.id, (totals.get(hit.id) ?? 0) + hit.damageAmount);
  assert.ok(melonHits.some(hit => hit.critical && hit.damageAmount > melonPower * spec.bouncePower));
  assert.ok([...totals.values()].every(total => total <= melonPower * spec.limit + 1e-8));

  const zombie = createSkillTrial({kind: 'normal', star: 1, catalog: 'zombies'});
  const bitePower = zombie.demoHost.damage * 1.5;
  const bites = play(zombie, 9).filter(hit => hit.feedback === 'normalSkill');
  assert.ok(bites.some(hit => hit.sourceTeam === 'zombies' && hit.critical));
  assert.ok(bites.every(hit => hit.damageAmount <= bitePower));
});

test('a launched projectile keeps its plant attribution even after the source is gone', () => {
  const {battle, plant, zombie} = fixture();
  zombie.speed = 0;
  plant.cooldown = 100;
  battle.launch(plant, zombie, 'bolt');
  for (let i = 0; i < 20 && !battle.projectiles[0].launchedAt; i++) battle.step(1 / 60);
  assert.ok(battle.projectiles[0].launchedAt);
  battle.units = [zombie];
  for (let i = 0; i < 60; i++) battle.step(1 / 60);
  assert.deepEqual(display(battle).map(event => [event.sourceTeam, event.damageAmount]), [
    ['plants', plant.damage]
  ]);
});

test('a damage bonus only affects normal attack numbers and bleed is tagged when it deals damage', () => {
  const {battle, plant, zombie} = fixture();
  battle.applyStatus(zombie, EFFECTS.frenzy(1, {attackBonus: 6, source: zombie.id}));
  assert.deepEqual(display(battle), []);
  battle.strike(zombie, plant, battle.damage(zombie), {
    feedback: 'bleed',
    status: EFFECTS.bleed(1, {damagePerSecond: 20})
  });
  const [attack] = display(battle);
  assert.equal(attack.damageAmount, zombie.damage + 6);
  assert.equal(attack.sourceTeam, 'zombies');
  assert.equal(attack.damageStatus, undefined);

  battle.time = .25;
  battle.statuses.step(plant);
  const [tick] = display(battle);
  assert.equal(tick.damageStatus, 'bleed');
  assert.equal(tick.damageAmount, 5);
});

test('critical flags survive deferred damage together with the original status type', () => {
  const {battle, plant, zombie} = fixture();
  battle.applyStatus(zombie, EFFECTS.lastStand(.25));
  battle.strike(plant, zombie, 36, {critical: true});
  battle.applyStatus(zombie, EFFECTS.poison(.25, {source: plant.id, damagePerSecond: 16}));
  assert.deepEqual(display(battle), []);

  battle.time = .25;
  battle.statuses.step(zombie);
  const [settled] = display(battle);
  assert.equal(settled.damageAmount, 40);
  assert.deepEqual(settled.damageParts.map(part => [part.sourceTeam, part.damageAmount, part.critical, part.damageStatus]), [
    ['plants', 36, true, undefined],
    ['plants', 4, undefined, 'poison']
  ]);
});

test('shield absorption, continuous drain and executions report actual losses without duplicate numbers', () => {
  const {battle, plant, zombie} = fixture();
  zombie.shield = 10;
  battle.hit(zombie, 10, {source: plant.id});
  battle.hit(zombie, .25, {source: plant.id, cactusDrain: true, shieldFace: null});
  battle.hit(plant, 1000, {source: zombie.id, execute: true, vanished: true});
  assert.deepEqual(display(battle).map(event => [event.type, event.sourceTeam, event.damageStatus, event.damageAmount]), [
    ['hit', 'plants', undefined, 10],
    ['damageNumber', 'plants', 'bleed', .25],
    ['damageNumber', 'zombies', undefined, plant.maxHp]
  ]);
});
