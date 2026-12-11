import test from 'node:test';
import assert from 'node:assert/strict';
import {PLANTS} from '../config.js';
import {ZOMBIES} from '../duel.js';
import {
  listRegistered3DIds,
  validateCharacter3D,
  createCharacter3D,
  resolveAnchor,
  registerModel,
  hasCharacter3D,
  group,
} from '../models3d-index.js';
import {isAtlasTexture} from '../atlas-cache.js';

test('every plant and zombie card has a registered multi-part 3D model', () => {
  const ids = new Set(listRegistered3DIds());
  const missing = [...Object.keys(PLANTS), ...Object.keys(ZOMBIES)].filter((id) => !ids.has(id));
  assert.deepEqual(missing, []);
  assert.ok(Object.keys(PLANTS).length + Object.keys(ZOMBIES).length >= 87);
});

test('every registered 3D model passes the rig contract (anchors, actions, no sprites/textures)', () => {
  const problems = listRegistered3DIds().flatMap((id) => validateCharacter3D(id));
  assert.deepEqual(problems, []);
});

test('resolveAnchor prefers muzzle for shots and falls back through mouth/head/center', () => {
  const model = createCharacter3D('pea', {kind: 'pea', star: 1});
  const shot = resolveAnchor(model, 'muzzle');
  assert.ok(shot?.isObject3D);
  assert.equal(shot, model.anchors.muzzle ?? model.anchors.mouth);
  assert.equal(resolveAnchor(model, 'head'), model.anchors.head);
  assert.equal(resolveAnchor(model, 'center'), model.anchors.center);
  assert.equal(resolveAnchor(null, 'mouth'), null);
});

test('registerModel adds a factory and createCharacter3D fills missing anchors', () => {
  registerModel('rig-test-dummy', () => ({root: group(), height: 1.2, anchors: {}, update() {}}));
  assert.ok(hasCharacter3D('rig-test-dummy'));
  const model = createCharacter3D('rig-test-dummy');
  for (const name of ['mouth', 'head', 'center']) {
    assert.ok(model.anchors[name]?.isObject3D, name);
    assert.equal(model.anchors[name].parent, model.root);
  }
  assert.ok(Math.abs(model.anchors.head.position.y - 1.2 * 0.88) < 1e-9);
});

test('atlas textures are tagged so the renderer can audit visible 2D sprites', () => {
  assert.equal(isAtlasTexture({userData: {atlas2D: true}}), true);
  assert.equal(isAtlasTexture({userData: {}}), false);
  assert.equal(isAtlasTexture(null), false);
});

test('atlas registration hides materials sampling a 2D atlas (map or uniform)', async () => {
  const T = await import('../three.js');
  const {Actors} = await import('../actors.js');
  const {refreshAtlasSource} = await import('../atlas-sources.js');
  const scene = new T.Scene();
  const atlas = new T.Texture(); atlas.userData.atlas2D = true;
  const plain = new T.Mesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({color: 0xffffff}));
  const ghost = new T.Mesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({map: atlas}));
  const shader = new T.Mesh(new T.PlaneGeometry(), new T.ShaderMaterial({uniforms: {atlas: {value: atlas}}}));
  const late = new T.Mesh(new T.PlaneGeometry(), new T.MeshBasicMaterial());
  scene.add(plain, ghost, shader, late);
  const ctx = {scene,world:{visualTime:0}};
  Actors.prototype.syncAtlasGhosts.call(ctx);
  assert.equal(plain.material.visible, true);
  assert.equal(ghost.material.visible, false);
  assert.equal(shader.material.visible, false);
  assert.equal(late.material.visible, true);
  late.material.map = atlas; // afterimage assigned an atlas map later
  refreshAtlasSource(late);
  assert.equal(late.material.visible, false);
});

test('AtlasGhosts turns a tinted atlas afterimage plane into a posed 3D ghost of the live model', async () => {
  const T = await import('../three.js');
  const {AtlasGhosts} = await import('../rig-afterimage.js');
  const scene = new T.Scene();
  const atlas = new T.Texture(); atlas.userData.atlas2D = true;
  const model = createCharacter3D('normal', {type: 'normal', star: 1});
  const modelWrap = new T.Group(); modelWrap.add(model.root); scene.add(modelWrap);
  const spriteGeo = new T.PlaneGeometry(1, 1); spriteGeo.translate(0, .5, 0);
  const sprite = new T.Mesh(spriteGeo, new T.MeshBasicMaterial({map: atlas, colorWrite: false, opacity: 0}));
  sprite.scale.set(1, 1.5, 1); scene.add(sprite);
  const entry = {model3d: model, sprite, modelWrap};
  const ghosts = new AtlasGhosts({entries: new Map([[1, entry]]), textures: {'normal-walk': atlas}});
  const trail = new T.Mesh(spriteGeo.clone(), new T.MeshBasicMaterial({map: atlas, color: 0x88ccff, transparent: true, opacity: .5}));
  trail.position.x = -.6; trail.scale.set(1, 1.5, 1); scene.add(trail);
  scene.updateMatrixWorld(true);
  ghosts.beginFrame(); ghosts.sync(trail, trail.material, 1);
  const g = trail.userData.ghost3d;
  assert.ok(g && g.holder.visible, 'ghost shown');
  let meshes = 0;
  g.holder.traverse(o => { if (o.isMesh) { meshes++; assert.equal(o.material.color, g.material.color); } });
  assert.ok(meshes >= 6);
  assert.equal(g.material.color.getHex(), 0x88ccff);
  scene.updateMatrixWorld(true);
  const p = g.holder.getWorldPosition(new T.Vector3());
  assert.ok(Math.abs(p.x + .6) < 1e-6 && Math.abs(p.y) < 1e-6, `ghost at trail feet ${p.toArray()}`);
  trail.material.opacity = 0; ghosts.beginFrame(); ghosts.sync(trail, trail.material, 1);
  assert.equal(g.holder.visible, false, 'fades with its plane');
});

test('a live afterimage can copy a zombie while its armor is flying', async () => {
  const T = await import('../three.js');
  const {AtlasGhosts} = await import('../rig-afterimage.js');
  const atlas = new T.Texture(); atlas.userData.atlas2D = true;
  const scene = new T.Scene(), modelWrap = new T.Group();
  const model = createCharacter3D('classic-conehead', {type:'classic-conehead',star:5});
  modelWrap.add(model.root);
  const plane = new T.PlaneGeometry(1,1).translate(0,.5,0);
  const sprite = new T.Mesh(plane,new T.MeshBasicMaterial({map:atlas}));
  const trail = new T.Mesh(plane,new T.MeshBasicMaterial({map:atlas,color:0xffaa77,opacity:.5}));
  scene.add(modelWrap,sprite,trail);
  let removedArmor;
  model.root.addEventListener('armor-drop',event=>{removedArmor=event.object;});
  model.update({time:1,action:'idle'});
  model.setArmorVisible(false);
  model.update({time:1.1,action:'hurt'});
  assert.ok(removedArmor?.visible);
  const entry={model3d:model,modelWrap,sprite};
  const ghosts=new AtlasGhosts({entries:new Map([[1,entry]])});
  ghosts.sync(trail,trail.material,1.1);
  assert.ok(trail.userData.ghost3d?.holder.visible);
  assert.ok(removedArmor.visible,'The real debris stays visible while building its afterimage');
  ghosts.remove(trail);
});
