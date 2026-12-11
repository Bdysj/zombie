// Verifier regression: every catalog character (53 plants + 34 zombies) has a real,
// multi-part 3D model with finite, in-bounds skill anchors, and no textured 2D planes/sprites.
import assert from 'node:assert/strict';
import test from 'node:test';
import {listRegistered3DIds,createCharacter3D,T} from '../models3d-index.js';
import {catalogCards} from '../catalog-policy.js';

const plants=catalogCards('plants'),zombies=catalogCards('zombies');

test('roster is 53 plants + 34 zombies and every id is registered in 3D',()=>{
 assert.equal(plants.length,53);
 assert.equal(zombies.length,34);
 const reg=new Set(listRegistered3DIds());
 assert.deepEqual([...plants,...zombies].filter(id=>!reg.has(id)),[]);
});

for(const id of [...plants,...zombies]){
 test(id+' builds a multi-part 3D model with aligned anchors at 1★ and 5★',()=>{
  for(const star of [1,5]){
   const m=createCharacter3D(id,{kind:id,type:id,star});
   assert.equal(m.isFallback,false);
   let meshes=0,flat=0;
   m.root.traverse(o=>{
    if(o.isMesh){meshes++;if(o.geometry?.type==='PlaneGeometry'&&o.material?.map)flat++;}
    if(o.isSprite&&o.material?.map)flat++;
   });
   assert.ok(meshes>=6,`${id} has only ${meshes} meshes`);
   assert.equal(flat,0,`${id} has textured 2D planes/sprites`);
   m.update({time:.5,visualTime:.5,dt:1/60,action:'attack',frame:.5,star,hpRatio:.5,entity:{kind:id,star}});
   m.root.updateMatrixWorld(true);
   const box=new T.Box3().setFromObject(m.root).expandByScalar(.6);
   for(const [k,a] of Object.entries(m.anchors)){
    const p=a.getWorldPosition(new T.Vector3());
    assert.ok(Number.isFinite(p.x+p.y+p.z)&&box.containsPoint(p),`${id}.${k} anchor out of bounds`);
   }
  }
 });
}
