import test from 'node:test';
import assert from 'node:assert/strict';
import * as Shared from '../models3d-shared.js';
import { MODELS } from '../models3d-plants-support.js';

const { T, createCharacter3D, hasCharacter3D } = Shared;

const SUPPORT_IDS = [
  'classic-garlic', 'classic-blover', 'classic-sunflower', 'classic-twin-sunflower',
  'classic-sun-shroom', 'classic-lily-pad', 'classic-flower-pot', 'classic-plantern',
  'classic-torchwood', 'classic-coffee-bean', 'classic-grave-buster', 'classic-magnet-shroom',
  'classic-umbrella-leaf', 'classic-marigold', 'classic-gold-magnet', 'classic-imitater',
];
const ACTIONS = ['idle', 'attack', 'cast', 'hide', 'death'];

function ctx(action, extra = {}) {
  return {
    time: 1.3, visualTime: 1.3, dt: 0.016, action, frame: 0.5, star: 1, hpRatio: 1, shieldRatio: 1,
    entity: {}, attacking: action === 'attack', casting: action === 'cast', hiding: action === 'hide',
    dead: action === 'death', moving: false, ...extra,
  };
}

function finiteTree(root) {
  let ok = true;
  root.traverse((o) => {
    for (const v of [o.position, o.scale]) if (![v.x, v.y, v.z].every(Number.isFinite)) ok = false;
    if (![o.rotation.x, o.rotation.y, o.rotation.z].every(Number.isFinite)) ok = false;
  });
  return ok;
}

test('all 16 support plants are registered with real multi-part models', () => {
  assert.deepEqual(Object.keys(MODELS).sort(), [...SUPPORT_IDS].sort());
  for (const id of SUPPORT_IDS) {
    assert.ok(hasCharacter3D(id), id);
    if (typeof Shared.validateCharacter3D === 'function') {
      assert.deepEqual(Shared.validateCharacter3D(id), [], id);
    }
  }
});

test('anchors live under root and every action/star keeps transforms finite', () => {
  for (const id of SUPPORT_IDS) {
    const m = createCharacter3D(id, { kind: id, star: 1 });
    assert.equal(m.isFallback, false, id);
    let meshes = 0;
    m.root.traverse((o) => { if (o.isMesh) meshes += 1; assert.ok(!o.isSprite, id); });
    assert.ok(meshes >= 6 && meshes <= 140, `${id} mesh budget ${meshes}`);
    for (const name of ['mouth', 'head', 'center']) {
      let p = m.anchors[name];
      while (p && p !== m.root) p = p.parent;
      assert.equal(p, m.root, `${id} anchor ${name}`);
    }
    for (const action of ACTIONS) {
      for (const star of [1, 3, 5]) {
        for (const frame of [0, 0.2, 0.5, 1]) {
          m.update(ctx(action, { star, frame }));
          assert.ok(finiteTree(m.root), `${id} ${action} ★${star} f${frame}`);
        }
      }
    }
    // head anchor should sit above center anchor
    m.update(ctx('idle'));
    m.root.updateMatrixWorld(true);
    const head = new T.Vector3();
    const center = new T.Vector3();
    m.anchors.head.getWorldPosition(head);
    m.anchors.center.getWorldPosition(center);
    assert.ok(head.y > center.y, `${id} head above center`);
  }
});

test('base plants expose mount platforms matching PLANT_MOUNTS heights', () => {
  const top = (id) => {
    const m = createCharacter3D(id, { kind: id });
    m.update(ctx('idle', { time: 0, visualTime: 0 }));
    m.root.updateMatrixWorld(true);
    return new T.Box3().setFromObject(m.root).max.y;
  };
  const pot = top('classic-flower-pot');
  assert.ok(pot > 0.3 && pot < 0.42, `pot top ${pot}`);
  const lily = top('classic-lily-pad');
  assert.ok(lily > 0.09 && lily < 0.2, `lily top ${lily}`);
});

test('hit hook flinches when hp drops and settles afterwards', () => {
  const m = createCharacter3D('classic-sunflower', { kind: 'classic-sunflower' });
  const flinch = m.root.children[0];
  m.update(ctx('idle', { time: 1, visualTime: 1, hpRatio: 1 }));
  assert.equal(flinch.rotation.x, 0);
  m.update(ctx('idle', { time: 1.05, visualTime: 1.05, hpRatio: 0.8 }));
  m.update(ctx('idle', { time: 1.15, visualTime: 1.15, hpRatio: 0.8 }));
  assert.ok(flinch.rotation.x < 0, 'recoils backward');
  m.update(ctx('idle', { time: 2, visualTime: 2, hpRatio: 0.8 }));
  assert.equal(flinch.rotation.x, 0);
  assert.equal(typeof m.hit, 'function');
});

test('update performs no per-frame object allocation of meshes', () => {
  for (const id of SUPPORT_IDS) {
    const m = createCharacter3D(id, { kind: id });
    m.update(ctx('attack'));
    let before = 0;
    m.root.traverse(() => { before += 1; });
    for (let i = 0; i < 30; i += 1) m.update(ctx(i % 2 ? 'attack' : 'idle', { time: i * 0.1, visualTime: i * 0.1 }));
    let after = 0;
    m.root.traverse(() => { after += 1; });
    assert.equal(after, before, id);
  }
});
