import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { T, createCharacter3D, hasCharacter3D } from '../models3d-shared.js';
import { MODELS, COMBAT_PLANT_IDS } from '../models3d-plants-combat.js';

const EXPECTED = [
  'nut', 'classic-tallnut', 'classic-pumpkin', 'woodland-mushroom', 'umber-mushroom', 'snapping-vine',
  'classic-chomper', 'glassjaw-flower', 'classic-spikeweed', 'classic-spikerock', 'classic-doom-shroom',
  'classic-potato-mine', 'classic-squash', 'classic-cherry-bomb', 'classic-jalapeno', 'classic-tangle-kelp',
  'classic-hypno-shroom', 'classic-ice-shroom',
];
const ACTIONS = ['idle', 'attack', 'cast', 'hide', 'walk', 'hit', 'death'];

const ctxFor = (id, action, frame, star, hpRatio, time = 1.25) => ({
  time, visualTime: time, dt: 0.016, action, frame, star, hpRatio, shieldRatio: 1,
  entity: { kind: id, star }, attacking: action === 'attack', casting: action === 'cast',
  hiding: action === 'hide', moving: action === 'walk', dead: action === 'death',
});

const isDescendant = (node, root) => {
  for (let o = node; o; o = o.parent) if (o === root) return true;
  return false;
};

test('combat plant roster matches catalog ids and is registered', () => {
  const catalog = JSON.parse(readFileSync(new URL('../assets/character-catalog/characters.json', import.meta.url), 'utf8'));
  const list = Array.isArray(catalog) ? catalog : (catalog.characters ?? Object.values(catalog));
  const ids = new Set(list.map((c) => c.id ?? c.kind));
  assert.deepEqual([...COMBAT_PLANT_IDS].sort(), [...EXPECTED].sort());
  for (const id of EXPECTED) {
    assert.ok(ids.has(id), `${id} exists in catalog`);
    assert.equal(typeof MODELS[id], 'function');
    assert.ok(hasCharacter3D(id), `${id} registered`);
  }
});

for (const id of EXPECTED) {
  test(`${id}: articulated 3D model with anchors and finite animation in every state`, () => {
    const model = createCharacter3D(id, { kind: id, star: 1 });
    assert.equal(model.isFallback, false);
    assert.ok(model.height > 0.2 && model.height < 1.6, 'sane height');
    let meshes = 0;
    let groups = 0;
    model.root.traverse((o) => {
      if (o.isMesh) {
        meshes += 1;
        assert.ok(!o.geometry.type.includes('Plane'), 'no flat sprite planes');
        assert.ok(!o.material.map, 'no 2D atlas textures');
      } else if (o.isGroup) groups += 1;
    });
    assert.ok(meshes >= 20 && meshes <= 90, `mesh budget (${meshes})`);
    assert.ok(groups >= 4, 'multi-part articulated hierarchy');
    for (const key of ['mouth', 'head', 'center']) {
      assert.ok(model.anchors[key]?.isObject3D, `${key} anchor`);
      assert.ok(isDescendant(model.anchors[key], model.root), `${key} anchor inside hierarchy`);
    }
    const v = new T.Vector3();
    for (const star of [1, 3, 5]) {
      for (const action of ACTIONS) {
        for (const frame of [0, 0.38, 0.75, 1]) {
          model.update(ctxFor(id, action, frame, star, action === 'death' ? 0 : 0.4));
          model.root.updateMatrixWorld(true);
          model.root.traverse((o) => {
            const e = o.matrixWorld.elements;
            for (let i = 0; i < 16; i += 1) assert.ok(Number.isFinite(e[i]), `${id} ${action} finite matrix`);
          });
          for (const a of Object.values(model.anchors)) assert.ok(Number.isFinite(a.getWorldPosition(v).y));
        }
      }
    }
  });
}

test('hit flinch reacts to hp drop and settles back', () => {
  const model = createCharacter3D('nut', { kind: 'nut', star: 1 });
  model.update(ctxFor('nut', 'idle', 0.2, 1, 1, 2.0));
  assert.ok(Math.abs(model.root.rotation.x) < 1e-9);
  model.update(ctxFor('nut', 'idle', 0.2, 1, 0.8, 2.05));
  model.update(ctxFor('nut', 'idle', 0.2, 1, 0.8, 2.12));
  assert.ok(model.root.rotation.x < -0.05, 'flinches back');
  model.update(ctxFor('nut', 'idle', 0.2, 1, 0.8, 3.0));
  assert.ok(Math.abs(model.root.rotation.x) < 1e-9);
});

test('explosive plants pop away at end of death; grounded plants stay flat', () => {
  const bomb = createCharacter3D('classic-cherry-bomb', { star: 1 });
  bomb.update(ctxFor('classic-cherry-bomb', 'death', 0.5, 1, 0));
  assert.ok(bomb.root.scale.x > 1.15, 'swells before burst');
  bomb.update(ctxFor('classic-cherry-bomb', 'death', 1, 1, 0));
  assert.ok(bomb.root.scale.x < 0.05, 'gone after burst');
  const spike = createCharacter3D('classic-spikeweed', { star: 1 });
  spike.update(ctxFor('classic-spikeweed', 'death', 1, 1, 0));
  spike.root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(spike.root);
  assert.ok(box.min.y > -0.15, 'does not tip through the lawn');
});

test('instances share geometry & materials (no per-instance allocations)', () => {
  const collect = (m) => {
    const geos = new Set();
    const mats = new Set();
    const skins = new Set();
    // perf-batch.js draw-call skins are cached per part layout (which differs per star), so they are
    // compared between same-star instances below; every authored part must still share across stars.
    m.root.traverse((o) => { if (o.userData.perfSkin) skins.add(o.geometry); else if (o.isMesh) { geos.add(o.geometry); mats.add(o.material); } });
    return { geos, mats, skins };
  };
  for (const id of EXPECTED) {
    const a = collect(createCharacter3D(id, { star: 1 }));
    const b = collect(createCharacter3D(id, { star: 5 }));
    const c = collect(createCharacter3D(id, { star: 5 }));
    for (const g of b.geos) assert.ok(a.geos.has(g), `${id} geometry shared`);
    for (const m of b.mats) assert.ok(a.mats.has(m), `${id} material shared`);
    for (const g of c.skins) assert.ok(b.skins.has(g), `${id} batched skin geometry shared between instances`);
  }
});
