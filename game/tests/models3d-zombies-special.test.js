import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS } from '../models3d-zombies-special.js';
import { createCharacter3D, hasCharacter3D } from '../models3d-shared.js';

const IDS = [
  'classic-bucket-ducky', 'classic-backup-dancer', 'classic-dancing-zombie', 'classic-dolphin-rider',
  'classic-snorkel', 'classic-jack-in-the-box', 'classic-zomboni', 'classic-bobsled-team',
  'classic-balloon-zombie', 'classic-digger-zombie', 'classic-pogo-zombie', 'classic-zombie-yeti',
  'classic-bungee-zombie', 'classic-ladder-zombie', 'classic-catapult-zombie', 'classic-gargantuar',
  'classic-dr-zomboss',
];
const ACTIONS = ['idle', 'walk', 'attack', 'cast', 'hide', 'rage-walk', 'rage-attack', 'death'];

const ctx = (action, t, extra = {}) => ({
  time: t, visualTime: t, dt: 0.016, action, frame: (t * 0.7) % 1, star: 3, hpRatio: 1, shieldRatio: 1,
  entity: { type: extra.type, star: 3, initialShield: 0, shield: 0 }, moving: action.includes('walk'),
  attacking: action.includes('attack'), casting: action === 'cast', hiding: action === 'hide',
  dead: action === 'death', ...extra,
});

function isDescendant(node, root) {
  for (let n = node; n; n = n.parent) if (n === root) return true;
  return false;
}

function meshes(root) {
  const out = [];
  root.traverse((o) => { if (o.isMesh || o.isSprite) out.push(o); });
  return out;
}

test('all 17 special zombies registered with real articulated 3D models', () => {
  assert.deepEqual(Object.keys(MODELS).sort(), [...IDS].sort());
  for (const id of IDS) {
    assert.ok(hasCharacter3D(id), id);
    const m = createCharacter3D(id, { type: id, star: 1 });
    assert.equal(m.isFallback, false, id);
    assert.ok(m.height >= 1 && m.height <= 2.4, `${id} height ${m.height}`);
    const list = meshes(m.root);
    assert.ok(list.length >= 25, `${id} too few parts: ${list.length}`);
    assert.ok(list.length <= 260, `${id} too many meshes: ${list.length}`);
    for (const o of list) {
      assert.ok(!o.isSprite, `${id} uses a Sprite`);
      assert.notEqual(o.geometry?.type, 'PlaneGeometry', `${id} uses PlaneGeometry`);
      assert.ok(!o.material?.map, `${id} uses a texture map`);
    }
    for (const key of ['mouth', 'head', 'center', 'hand', 'muzzle']) {
      assert.ok(m.anchors[key]?.isObject3D, `${id} anchor ${key}`);
      assert.ok(isDescendant(m.anchors[key], m.root), `${id} anchor ${key} not in hierarchy`);
    }
  }
});

test('update hooks run for every action without NaN transforms', () => {
  for (const id of IDS) {
    const m = createCharacter3D(id, { type: id, star: 1 });
    for (const action of ACTIONS) {
      for (let t = 0; t < 2; t += 0.37) m.update(ctx(action, t, { type: id }));
    }
    m.root.updateMatrixWorld(true);
    m.root.traverse((o) => {
      for (const v of o.matrixWorld.elements) assert.ok(Number.isFinite(v), `${id} NaN in ${o.type}`);
    });
  }
});

test('anchors follow the animated hierarchy (hand moves during attack)', () => {
  for (const id of ['classic-gargantuar', 'classic-catapult-zombie', 'classic-digger-zombie', 'classic-zombie-yeti']) {
    const m = createCharacter3D(id, { type: id });
    m.update(ctx('attack', 1, { type: id, frame: 0.05 }));
    m.root.updateMatrixWorld(true);
    const a = m.anchors.hand.getWorldPosition(m.anchors.hand.position.clone());
    m.update(ctx('attack', 1, { type: id, frame: 0.6 }));
    m.root.updateMatrixWorld(true);
    const b = m.anchors.hand.getWorldPosition(m.anchors.hand.position.clone());
    assert.ok(a.distanceTo(b) > 0.05, `${id} hand anchor static`);
  }
});

test('setArmorVisible(false) only strips props when the unit owns a shield pool', () => {
  const find = (root, name) => { let hit = null; root.traverse((o) => { if (!hit && o.name === name) hit = o; }); return hit; };
  // Balloon: no shield pool -> balloon must survive actors' setArmorVisible(false).
  const b = createCharacter3D('classic-balloon-zombie', { type: 'classic-balloon-zombie', initialShield: 0, shield: 0 });
  b.setArmorVisible(false);
  b.update(ctx('walk', 0.5, { type: 'classic-balloon-zombie' }));
  let visibleMeshes = 0; b.root.traverseVisible((o) => { if (o.isMesh) visibleMeshes += 1; });
  b.update(ctx('walk', 0.5, { type: 'classic-balloon-zombie', entity: { balloonPopped: true } }));
  let poppedMeshes = 0; b.root.traverseVisible((o) => { if (o.isMesh) poppedMeshes += 1; });
  assert.ok(visibleMeshes > poppedMeshes, 'balloon hidden without shield pool / not hidden when popped');

  // Bucket: real armor -> hidden once the shield breaks.
  const d = createCharacter3D('classic-bucket-ducky', { type: 'classic-bucket-ducky', initialShield: 100, shield: 100 });
  const count = () => { let n = 0; d.root.traverseVisible((o) => { if (o.isMesh) n += 1; }); return n; };
  const armored = { type: 'classic-bucket-ducky', initialShield: 100, shield: 0 };
  d.update(ctx('idle', 0.2, { entity: armored }));
  const before = count();
  d.setArmorVisible(false);
  d.update(ctx('idle', 0.2, { entity: armored }));
  assert.ok(count() < before, 'bucket not hidden on armor break');
  assert.equal(find(d.root, 'flinch')?.isObject3D, true);
});

test('hit hook recoils when hpRatio drops and settles afterwards', () => {
  const m = createCharacter3D('classic-zombie-yeti', { type: 'classic-zombie-yeti' });
  const flinch = m.root.children.find((o) => o.name === 'flinch');
  assert.ok(flinch);
  m.update(ctx('walk', 1, { hpRatio: 1 }));
  m.update(ctx('walk', 1.05, { hpRatio: 0.8 }));
  assert.ok(Math.abs(flinch.rotation.x) > 0.01, 'no recoil');
  m.update(ctx('walk', 2, { hpRatio: 0.8 }));
  assert.equal(flinch.rotation.x, 0);
  m.onHit();
  m.update(ctx('walk', 2.02, { hpRatio: 0.8 }));
  assert.ok(Math.abs(flinch.rotation.x) > 0.01, 'onHit() ignored');
});
