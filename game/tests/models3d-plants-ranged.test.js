import test from 'node:test';
import assert from 'node:assert/strict';
import { createCharacter3D, hasCharacter3D } from '../models3d-shared.js';
import { MODELS, RANGED_PLANT_IDS } from '../models3d-plants-ranged.js';
import { PLANTS } from '../config.js';

const ctxFor = (id, action, i, hpRatio = 1) => ({
  time: i / 30,
  visualTime: i / 30,
  dt: 1 / 30,
  action,
  frame: (i % 30) / 30,
  star: 3,
  hpRatio,
  shieldRatio: 1,
  entity: { kind: id, star: 3, direction: 1 },
  attacking: action === 'attack',
  casting: action === 'cast',
  hiding: action === 'hide',
  dead: action === 'death',
});

test('all 19 ranged plants are registered 3D models backed by real plant kinds', () => {
  assert.equal(RANGED_PLANT_IDS.length, 19);
  for (const id of RANGED_PLANT_IDS) {
    assert.ok(PLANTS[id], `${id} is a plant kind`);
    assert.ok(hasCharacter3D(id), `${id} registered`);
    assert.equal(typeof MODELS[id], 'function');
  }
});

test('ranged models expose launch anchors inside the animated hierarchy', () => {
  for (const id of RANGED_PLANT_IDS) {
    const model = createCharacter3D(id, { kind: id, star: 1, direction: 1 });
    assert.equal(model.isFallback, false, id);
    assert.ok(model.height > 0.4 && model.height < 1.5, `${id} height ${model.height}`);
    const raw = MODELS[id]({ kind: id, star: 1, direction: 1 });
    assert.ok(raw.anchors.muzzle?.isObject3D, `${id} muzzle`);
    for (const name of ['mouth', 'head', 'center', 'muzzle']) {
      let node = raw.anchors[name];
      while (node && node !== raw.root) node = node.parent;
      assert.equal(node, raw.root, `${id}.${name} attached to root`);
    }
    let meshes = 0;
    raw.root.traverse((o) => {
      if (o.isMesh) {
        meshes += 1;
        assert.ok(o.geometry.userData.shared3D, `${id} mesh geometry is shared`);
      }
    });
    assert.ok(meshes >= 12 && meshes <= 140, `${id} multi-part (${meshes} meshes)`);
  }
});

test('animation hooks stay finite and hit flinch does not accumulate', () => {
  for (const id of RANGED_PLANT_IDS) {
    const model = createCharacter3D(id, { kind: id, star: 3, direction: 1 });
    let hp = 1;
    for (const action of ['idle', 'attack', 'cast', 'hide', 'idle']) {
      for (let i = 0; i < 40; i += 1) {
        if (i === 10) hp -= 0.1;
        model.update(ctxFor(id, action, i, hp));
      }
    }
    model.update(ctxFor(id, 'idle', 400, hp));
    const s = model.root.scale;
    assert.ok(Math.abs(s.y - 1) < 0.25, `${id} idle scale stable (${s.y})`);
    for (let i = 0; i < 30; i += 1) model.update(ctxFor(id, 'death', i, 0));
    model.root.traverse((o) => {
      for (const v of [o.position, o.scale]) {
        assert.ok([v.x, v.y, v.z].every(Number.isFinite), `${id} finite transforms`);
      }
    });
  }
});

test('launch anchors move with the attack animation', () => {
  for (const id of ['pea', 'classic-cabbage-pult', 'classic-cob-cannon']) {
    const raw = MODELS[id]({ kind: id, star: 1, direction: 1 });
    raw.update(ctxFor(id, 'idle', 0));
    raw.root.updateMatrixWorld(true);
    const a = raw.anchors.muzzle.getWorldPosition(raw.root.position.clone());
    raw.update({ ...ctxFor(id, 'attack', 0), frame: 0.5 });
    raw.root.updateMatrixWorld(true);
    const b = raw.anchors.muzzle.getWorldPosition(raw.root.position.clone());
    assert.ok(a.distanceTo(b) > 0.005, `${id} muzzle animates`);
  }
});
