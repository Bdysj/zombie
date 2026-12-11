import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, INFANTRY_IDS } from '../models3d-zombies-infantry.js';
import { createCharacter3D, hasCharacter3D } from '../models3d-shared.js';

const EXPECTED = [
  'normal', 'charger', 'shield', 'shell', 'mire-zombie', 'classic-newspaper',
  'classic-pole-vaulting', 'male-cartoon-zombie', 'classic-imp', 'chibi-zombie',
  'nes-zombie', 'female-cartoon-zombie', 'classic-flag-zombie', 'classic-conehead',
  'classic-buckethead', 'classic-ducky-tube', 'classic-cone-ducky',
];
const ARMORED = { shield: 'screen-door', 'classic-conehead': 'cone', 'classic-buckethead': 'bucket', 'classic-cone-ducky': 'cone' };
const ACTIONS = ['idle', 'walk', 'attack', 'cast', 'hide', 'rage-walk', 'rage-attack'];

const ctxFor = (time, action, entity, extra = {}) => ({
  time, visualTime: time, dt: 0.016, action, frame: (time * 1.3) % 1, star: entity.star ?? 1,
  hpRatio: 1, shieldRatio: 1, entity, moving: action === 'walk', attacking: action.includes('attack'),
  casting: action === 'cast', hiding: action === 'hide', ...extra,
});

function finiteTree(root) {
  let ok = true;
  root.traverse((o) => {
    for (const v of [o.position.x, o.position.y, o.position.z, o.rotation.x, o.rotation.y, o.rotation.z, o.scale.x, o.scale.y, o.scale.z]) {
      if (!Number.isFinite(v)) ok = false;
    }
  });
  return ok;
}

test('infantry roster: 17 ids, all registered', () => {
  assert.deepEqual([...INFANTRY_IDS].sort(), [...EXPECTED].sort());
  for (const id of EXPECTED) assert.ok(hasCharacter3D(id), id);
});

test('every infantry model is articulated, anchored and animates every action', () => {
  for (const id of EXPECTED) {
    const model = createCharacter3D(id, { type: id, star: 3 });
    assert.equal(model.isFallback, false, id);
    let meshes = 0;
    model.root.traverse((o) => { if (o.isMesh) meshes += 1; });
    assert.ok(meshes >= 30 && meshes <= 140, `${id} mesh count ${meshes}`);
    assert.ok(model.height > 0.6 && model.height < 1.7, `${id} height`);
    for (const key of ['mouth', 'head', 'center']) assert.ok(model.anchors[key]?.isObject3D, `${id} ${key}`);
    const raw = MODELS[id]({ type: id });
    assert.ok(raw.anchors.hand?.isObject3D, `${id} hand anchor`);
    let t = 0;
    for (const action of ACTIONS) {
      for (let i = 0; i < 4; i += 1) {
        t += 0.11;
        model.update(ctxFor(t, action, { type: id, star: 1 + (i % 5), mode: action === 'walk' ? 'walk' : 'bite' }));
      }
    }
    for (let f = 0; f <= 1; f += 0.25) model.update(ctxFor(t, 'death', { type: id }, { frame: f, dead: true, hpRatio: 0 }));
    assert.ok(finiteTree(model.root), `${id} finite transforms`);
  }
});

test('armor is knocked off as 3D debris and fires armor-drop', () => {
  for (const [id, kind] of Object.entries(ARMORED)) {
    const model = createCharacter3D(id, { type: id });
    const drops = [];
    model.root.addEventListener('armor-drop', (e) => drops.push(e));
    const hooked = [];
    model.hooks.onArmorDrop = (info) => hooked.push(info);
    const entity = { type: id, mode: 'walk', speed: 0.3 };
    model.update(ctxFor(1, 'walk', entity));
    model.setArmorVisible(false);
    model.update(ctxFor(1.02, 'walk', entity));
    assert.equal(drops.length, 1, `${id} event`);
    assert.equal(drops[0].kind, kind);
    assert.equal(drops[0].reason, 'knockoff');
    assert.equal(hooked.length, 1);
    const piece = drops[0].object;
    assert.equal(piece.parent, model.root, `${id} piece detached into root`);
    const y0 = piece.position.y;
    model.update(ctxFor(1.5, 'walk', entity));
    assert.ok(piece.visible && piece.position.y < y0 + 0.5, `${id} piece falls`);
    model.update(ctxFor(4, 'walk', entity));
    assert.notEqual(piece.parent, model.root, `${id} piece re-homed`);
    assert.equal(piece.visible, false);
    model.setArmorVisible(true);
    model.update(ctxFor(4.1, 'idle', entity));
    assert.equal(piece.visible, true, `${id} armor restored`);
  }
});

test('armor already broken at spawn does not replay a drop; death knocks off worn armor', () => {
  const broken = createCharacter3D('classic-buckethead', { type: 'classic-buckethead', shield: 0, initialShield: 1100 });
  let n = 0;
  broken.root.addEventListener('armor-drop', () => { n += 1; });
  broken.setArmorVisible(false);
  broken.update(ctxFor(1, 'walk', { type: 'classic-buckethead' }));
  assert.equal(n, 0);

  const cone = createCharacter3D('classic-conehead', { type: 'classic-conehead' });
  const reasons = [];
  cone.root.addEventListener('armor-drop', (e) => reasons.push(e.reason));
  cone.update(ctxFor(1, 'walk', { type: 'classic-conehead' }));
  cone.update(ctxFor(1.1, 'death', { type: 'classic-conehead' }, { dead: true, frame: 0.1 }));
  assert.deepEqual(reasons, ['death']);
});

test('newspaper rips apart and turns rage-red', () => {
  const model = createCharacter3D('classic-newspaper', { type: 'classic-newspaper' });
  const torn = [];
  model.root.addEventListener('armor-drop', (e) => torn.push(e.kind));
  const ent = { type: 'classic-newspaper' };
  model.update(ctxFor(1, 'walk', ent));
  model.update(ctxFor(1.3, 'attack', { ...ent, newsTear: { start: 1.1, end: 1.6 } }));
  model.update(ctxFor(1.7, 'rage-walk', { ...ent, newsTorn: true }));
  assert.deepEqual(torn, ['newspaper']);
  let glowing = 0;
  model.root.traverse((o) => { if (o.isMesh && o.visible && o.material?.emissive?.getHex() === 0xff1a1a) glowing += 1; });
  assert.ok(glowing >= 2, 'red rage eyes visible');
});

test('hit flinch triggers on hp loss', () => {
  const model = createCharacter3D('normal', { type: 'normal' });
  const ent = { type: 'normal' };
  model.update(ctxFor(1, 'idle', ent, { hpRatio: 1 }));
  model.update(ctxFor(1.05, 'idle', ent, { hpRatio: 0.8 }));
  model.update(ctxFor(1.15, 'idle', ent, { hpRatio: 0.8 }));
  assert.equal(model.root.userData.hitFlinch, true);
  model.update(ctxFor(1.6, 'idle', ent, { hpRatio: 0.8 }));
  assert.equal(model.root.userData.hitFlinch, false);
});
