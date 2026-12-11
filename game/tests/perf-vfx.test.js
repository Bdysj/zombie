import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../three.js';
import {captureStageFragments,disposeStageFragments,disposeStageScenes,releaseStage,StageScene,updateStageFragments} from '../stage-effects.js';
import {BadgeBatch} from '../status-vfx.js';

test('execution fragments compact in place, reuse resources and obey ownership on scene disposal',()=>{
  const scene=new T.Scene(),actor={root:new T.Group(),sprite:new T.Mesh()};
  actor.sprite.material.map=new T.Texture();
  const world={scene,actors:{entries:new Map([[1,actor]])}},shards=[];
  const emit=at=>captureStageFragments(world,{at,victims:[{id:1,x:0,lane:4}]},shards,{spawn(){}},
    {color:0xab2355,crystal:true,reduced:false});
  emit(0);
  const [{root,mesh}]=shards;
  let materials=0,geometries=0;
  mesh.material.addEventListener('dispose',()=>materials++);
  mesh.geometry.addEventListener('dispose',()=>geometries++);
  updateStageFragments(shards,.4);
  assert.ok(mesh.material.opacity<.96);
  updateStageFragments(shards,1);
  assert.equal(shards.length,0);
  for(let i=1;i<=240;i++){
    emit(i);
    assert.equal(shards[0].root,root);
    assert.equal(mesh.material.opacity,.96);
    assert.equal(mesh.material.map,actor.sprite.material.map);
    updateStageFragments(shards,i+.7);
  }
  assert.equal(scene.children.length,0);
  assert.equal(materials,0);
  assert.equal(geometries,0);
  emit(241);releaseStage(shards[0].root);
  disposeStageFragments(world);
  assert.equal(materials,1);
  assert.equal(geometries,0);
});

test('badges with the same outline share a draw while separate batches own their opacity attributes',()=>{
  const scene=new T.Scene(),group=new T.Group(),geometry=new T.PlaneGeometry();
  scene.add(group);
  const make=()=>{const node=new T.Mesh(geometry,new T.MeshBasicMaterial({opacity:.45}));
    node.userData.statusBadge=true;group.add(node);return node;};
  make();const b=make();b.position.x=2;scene.updateMatrixWorld(true);
  const batch=new BadgeBatch(scene);batch.register(group);batch.flush();
  const cloud=batch.batches.get(geometry);
  assert.equal(cloud.cloud.count,2);
  assert.equal(geometry.getAttribute('particleOpacity'),undefined);
  assert.ok(Math.abs(cloud.geometry.getAttribute('particleOpacity').getX(0)-.45)<1e-6);
  group.removeFromParent();batch.flush();
  assert.equal(batch.nodes.size,0);
  assert.equal(cloud.cloud.count,0);
  scene.add(group);batch.register(group);batch.flush();
  assert.equal(cloud.cloud.count,2);
  batch.dispose();
});

test('stage instances share immutable geometry and release renderer-local pooled resources',()=>{
  const glow=new T.Texture(),world={scene:new T.Scene(),glow},other={scene:new T.Scene()};
  const a=new StageScene(world),b=new StageScene(world),c=new StageScene(other);
  const from=new T.Vector3(),to=new T.Vector3(1,2,3);
  const first=a.beam('beam',from,to,.2,0,0xffcc11,.3);
  const second=b.beam('beam',from,to,.6,1,0xffffff,.6);
  assert.equal(first.geometry,second.geometry);
  assert.notEqual(first.material,second.material);
  const sprite=a.halo('halo',from,.5,0xffffff,.8);
  const sharedSpriteGeometry=new T.Sprite().geometry;
  assert.equal(sprite.geometry,sharedSpriteGeometry);
  let disposedSpriteGeometry=0,disposedFirstMaterial=0;
  const observeSprite=()=>disposedSpriteGeometry++;
  sharedSpriteGeometry.addEventListener('dispose',observeSprite);
  first.material.addEventListener('dispose',()=>disposedFirstMaterial++);
  try{
    a.dispose();
    const otherBeam=c.beam('beam',from,to,.4,2,0xff0011,.5);
    assert.notEqual(otherBeam,first);
    const reused=new StageScene(world);
    assert.equal(reused.beam('beam',from,to,.7,3,0xffffff,.6),first);
    reused.dispose();b.dispose();c.dispose();
    disposeStageScenes(world);
    assert.equal(disposedFirstMaterial,1);
    assert.equal(disposedSpriteGeometry,0);
    assert.equal(world.scene.children.length,0);
  }finally{
    disposeStageScenes(other);
    sharedSpriteGeometry.removeEventListener('dispose',observeSprite);
    glow.dispose();
  }
});
