import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../three.js';
import {AtlasSources,refreshAtlasSource} from '../atlas-sources.js';
import {batchCharacter3D,characterBatchInfo,registerRigidSurfaceMaterial,verifyCharacter3D} from '../perf-batch.js';
import {SkillBloom} from '../skill-bloom.js';
import {ActorBars} from '../actor-bars.js';

test('atlas registrations follow attachment, visibility and a late shader texture',()=>{
  const scene=new T.Scene(),group=new T.Group();
  const atlas=new T.Texture();atlas.userData.atlas2D=true;
  const plain=new T.Mesh();
  const copy=new T.Mesh(undefined,new T.ShaderMaterial({uniforms:{atlas:{value:null}}}));
  const calls=[],removed=[];
  const sources=new AtlasSources(scene,{
    beginFrame(){},sync(node){calls.push(node);},remove(node){removed.push(node);},
  });
  scene.add(group);group.add(plain,copy);
  scene.traverse=()=>assert.fail('Atlas sync must not traverse the scene');
  copy.material.uniforms.atlas.value=atlas;
  refreshAtlasSource(copy);
  sources.sync(1);
  assert.deepEqual(calls,[copy]);
  assert.equal(copy.material.visible,false);
  group.visible=false;
  sources.sync(2);
  assert.equal(calls.length,1);
  group.visible=true;
  const otherAtlas=atlas.clone();
  copy.material.uniforms.atlas.value=otherAtlas;
  refreshAtlasSource(copy);
  refreshAtlasSource(copy);
  assert.deepEqual(removed,[copy]);
  scene.remove(group);
  sources.sync(3);
  assert.equal(sources.nodes.size,0);
  scene.add(group);
  copy.material.uniforms.atlas.value=null;
  refreshAtlasSource(copy);
  assert.equal(copy.material.visible,true);
  sources.dispose();
  assert.equal(sources.nodes.size,0);
});

test('bloom submits each visible emitter once with an independent live material identity',()=>{
  const scene=new T.Scene(),bloom=new SkillBloom();
  const parent=new T.Group(),a=new T.Mesh(),b=new T.Mesh(),hidden=new T.Mesh();
  scene.add(parent);parent.add(a);a.add(b,hidden);hidden.visible=false;
  b.material=a.material;
  for(const e of [a,b,a,hidden])bloom.mark(e);
  assert.equal(bloom.collect(scene),2);
  const [view,child]=bloom.lightScene.children;
  assert.notEqual(view.material,a.material);
  assert.equal(child.material,view.material);
  assert.deepEqual(view.children,[]);
  a.material.opacity=.34;
  assert.equal(view.material.opacity,.34);
  a.remove(b);
  assert.equal(bloom.collect(scene),1);
  parent.visible=false;
  assert.equal(bloom.collect(scene),0);
  bloom.dispose();
});

test('a batched transparent ghost keeps articulated matrices and can release a changed part',()=>{
  const root=new T.Group(),joint=new T.Group();
  root.add(joint);
  const material=new T.MeshBasicMaterial({transparent:true});
  const geometry=new T.BoxGeometry(1,1,1);
  const a=new T.Mesh(geometry,material),b=new T.Mesh(geometry,material);
  joint.add(a,b);b.position.x=2;
  assert.equal(batchCharacter3D({root}),false,'Live transparent models keep their normal rendering path');
  assert.equal(batchCharacter3D({root},{transparent:true}),true);
  assert.equal(characterBatchInfo(root).skins,1);
  const skin=root.children.find(node=>node.isSkinnedMesh);
  root.updateMatrixWorld(true);skin.skeleton.update();
  assert.equal(skin.skeleton.boneMatrices[28],2);
  joint.visible=false;skin.skeleton.update();
  assert.ok(skin.skeleton.boneMatrices.every(x=>x===0));
  joint.visible=true;b.material=new T.MeshBasicMaterial();
  assert.equal(verifyCharacter3D(root),1);
  skin.skeleton.update();
  assert.equal(skin.skeleton.boneMatrices[16],0);
});

test('opaque parts keep their individual physical surfaces and a live material change leaves the batch',()=>{
  const root=new T.Group(),geometry=new T.BoxGeometry();
  const red=new T.MeshStandardMaterial({color:0xff0000,roughness:.17,metalness:.8});
  const green=new T.MeshStandardMaterial({color:0x00ff00,roughness:.9,emissive:0x00ff00,emissiveIntensity:.25});
  for(const material of [red,green])registerRigidSurfaceMaterial(material);
  root.add(new T.Mesh(geometry,red),new T.Mesh(geometry,green));
  assert.equal(batchCharacter3D({root}),true);
  assert.equal(characterBatchInfo(root).skins,1);
  const skin=root.children.find(o=>o.isSkinnedMesh),attrs=skin.geometry.attributes;
  const other=geometry.getAttribute('position').count;
  assert.equal(attrs.color.getX(0),1);
  assert.equal(attrs.color.getY(other),1);
  assert.equal(attrs.rigidEmission.getY(other),.25);
  assert.ok(Math.abs(attrs.rigidSurface.getX(0)-.17)<1e-6);
  assert.ok(Math.abs(attrs.rigidSurface.getY(0)-.8)<1e-6);
  green.color.set(0x0000ff);
  assert.equal(verifyCharacter3D(root),1);
  assert.ok(root.children[1].layers.isEnabled(0));
});

test('actor bar batches respect camera depth, mirrored transforms and hidden overlays',()=>{
  const scene=new T.Scene(),camera=new T.Camera(),entries=new Map(),geometry=new T.PlaneGeometry();
  const bars=new ActorBars(scene,entries);
  for(const [i,z] of [2,-3].entries()){
    const root=new T.Group(),group=new T.Group();
    const bar=new T.Mesh(geometry,new T.MeshBasicMaterial({color:i?0xff0000:0x00ff00,opacity:.85}));
    bar.renderOrder=20;root.position.z=z;group.scale.x=-1;
    root.add(group);group.add(bar);scene.add(root);
    entries.set(i,{root,bars:group});bars.track(group);
    assert.equal(bar.layers.isEnabled(0),false);
  }
  scene.updateMatrixWorld(true);bars.flush(camera);
  const {batch}=bars.layers[0],matrix=new T.Matrix4();
  assert.equal(batch.cloud.count,2);
  batch.cloud.getMatrixAt(0,matrix);
  assert.equal(matrix.elements[14],-3);
  assert.equal(matrix.determinant(),1);
  entries.get(1).bars.visible=false;bars.flush(camera);
  assert.equal(batch.cloud.count,1);
  bars.dispose();assert.equal(scene.children.length,2);
});
