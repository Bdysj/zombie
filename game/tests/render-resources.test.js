import test from 'node:test';
import assert from 'node:assert/strict';
import {AtlasCache} from '../atlas-cache.js';
import {AdditiveParticles} from '../additive-particles.js';
import {Color, Matrix4, NearestFilter, OctahedronGeometry, Scene} from '../three.js';

test('an atlas shared by two packs stays resident until both release it',async()=>{
  let loads=0,disposed=0;
  const cache=new AtlasCache(async()=>{
    loads++;
    return {width:256,height:128};
  });
  const [attack,death]=await Promise.all([
    cache.acquire('attack','shared.png'),cache.acquire('death','shared.png')
  ]);
  assert.equal(attack,death);
  assert.equal(loads,1);
  attack.addEventListener('dispose',()=>disposed++);
  const nearest=await cache.acquire('pixel-art','shared.png',true);
  assert.notEqual(nearest,attack);
  assert.equal(nearest.minFilter,NearestFilter);
  cache.release('attack');
  assert.equal(disposed,0);
  cache.release('death');
  assert.equal(disposed,1);
  assert.equal(cache.bytes,256*128*4);
  cache.dispose();
  assert.equal(cache.bytes,0);
});

test('a pending atlas cannot return to an evicted pack or remove its replacement',async()=>{
  let finish;
  const image=new Promise(resolve=>{finish=resolve;});
  const cache=new AtlasCache(()=>image);
  const evicted=cache.acquire('old pack','atlas.png');
  cache.release('old pack');
  const active=cache.acquire('new pack','atlas.png');
  finish({width:10,height:20});
  assert.equal(await evicted,null);
  const texture=await active;
  assert.deepEqual(cache.texturesFor('new pack'),[texture]);
  assert.equal(cache.bytes,800);
  cache.dispose();
});

test('additive particles retain individual color, transforms and opacity as a batch grows',()=>{
  const scene=new Scene(),geometry=new OctahedronGeometry(1,0);
  const batch=new AdditiveParticles(scene,geometry,{particleOpacity:true});
  try{
    const matrix=new Matrix4().makeTranslation(3,2,1),color=new Color(0x55bbff);
    batch.begin(1);
    const old=batch.cloud;
    batch.add(matrix,color,.25);
    batch.commit();
    assert.equal(old.count,1);
    batch.begin(50);
    for(let i=0;i<50;i++)batch.add(matrix,color,.25);
    batch.commit();
    assert.deepEqual(scene.children,[batch.cloud]);
    assert.equal(batch.cloud.count,50);
    const savedMatrix=new Matrix4(),savedColor=new Color();
    batch.cloud.getMatrixAt(49,savedMatrix);
    batch.cloud.getColorAt(49,savedColor);
    assert.deepEqual(savedMatrix.elements,matrix.elements);
    assert.ok(Math.abs(savedColor.r-color.r)<1e-7);
    assert.ok(Math.abs(savedColor.g-color.g)<1e-7);
    assert.equal(savedColor.b,color.b);
    assert.equal(batch.geometry.getAttribute('particleOpacity').getX(49),.25);
    assert.equal(geometry.getAttribute('particleOpacity'),undefined);
    batch.clear();
    assert.equal(batch.cloud.count,0);
  }finally{batch.dispose();geometry.dispose();}
  assert.equal(scene.children.length,0);
});
