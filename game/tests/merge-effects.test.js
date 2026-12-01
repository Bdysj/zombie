import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel, rosterStats} from '../duel.js';
import {cellX, priceFor} from '../config.js';
import {MERGE_DURATION, MergeVFX} from '../merge-vfx.js';
import {mergeElement} from '../merge-vfx-elements.js';
import * as T from '../three.js';

test('successful board merges emit both positions and retain the original combat lock', () => {
  const battle=new Duel({starter:false,ai:false});
  for(const [team,kind,star,fromCol,toCol] of [['plants','frost',3,0,1],['zombies','shield',4,6,5]]){
    const source=battle.addUnit(team,kind,star,1,fromCol);
    const target=battle.addUnit(team,kind,star,2,toCol);
    source.hp*=.5;
    target.hp*=.75;
    const coins=battle.economy[team];
    assert.deepEqual(battle.move(team,source.id,2,toCol),{ok:true,id:target.id});
    assert.equal(battle.units.includes(source),false);
    assert.deepEqual([target.lane,target.col,target.x,target.star],[2,toCol,cellX(toCol),star+1]);
    assert.equal(target.hp,rosterStats(kind,star+1).maxHp*.625);
    assert.equal(target.rebirthLeft,1.45);
    assert.equal(battle.economy[team],coins);
    const event=battle.drain().find(event=>event.type==='merge');
    assert.deepEqual([event.id,event.fromId,event.card,event.team,event.fromX,event.fromLane,event.x,event.lane,event.star],
      [target.id,source.id,kind,team,cellX(fromCol),1,cellX(toCol),2,star+1]);
  }
});

test('shop merges emit without a battlefield source, and rejected merges emit nothing', () => {
  const battle=new Duel({starter:false,ai:false});
  const target=battle.addUnit('plants','pea',1,2,1);
  battle.shops.plants[0]={unit:'frost',star:1};
  assert.equal(battle.place('plants',0,2,1).ok,false);
  assert.equal(battle.drain().some(event=>event.type==='merge'),false);
  battle.shops.plants[0]={unit:'pea',star:1};
  const coins=battle.economy.plants;
  assert.equal(battle.place('plants',0,2,1).ok,true);
  assert.equal(battle.economy.plants,coins-priceFor(1));
  const event=battle.drain().find(event=>event.type==='merge');
  assert.equal(event.id,target.id);
  assert.equal(event.fromId,undefined);
});

test('different ceremony ranks coexist and their geometry and particles return to the pool', () => {
  const world={scene:new T.Scene(),glow:new T.Texture(),effects:{},actors:{entries:new Map()},
    bloom:{mark(){}},camera:new T.OrthographicCamera(),quality:'full',reduced:false};
  const vfx=new MergeVFX(world);
  try{
    for(const star of [2,3,4,5]){
      vfx.capture({type:'merge',id:star,x:star-4,lane:star,fromX:star-5,fromLane:star,star,
        card:star%2?'normal':'frost',team:star%2?'zombies':'plants',seq:star});
    }
    vfx.capture({type:'merge',id:50,star:5,x:0,lane:0,seq:4});
    assert.deepEqual([...vfx.shows.keys()],[2,3,4,5]);
    assert.deepEqual(Object.values(MERGE_DURATION),[.6,1,2,3.2]);
    vfx.update(.25);
    assert.ok(vfx.particles.batches.spark.mesh.count>0);
    assert.deepEqual([...vfx.shows.values()].map(show=>show.stars.length),[2,3,4,5]);
    assert.deepEqual([...vfx.shows.values()].map(show=>show.element),['ice','normal','ice','normal']);
    vfx.update(.37);
    assert.deepEqual([...vfx.shows.keys()],[3,4,5]);
    vfx.update(1.39);
    assert.deepEqual([...vfx.shows.keys()],[5]);
    vfx.update(1.21);
    assert.equal(vfx.shows.size,0);
    assert.ok([...vfx.cache.values()].every(show=>!show.root.parent));
    assert.ok(Object.values(vfx.particles.batches).every(batch=>batch.mesh.count===0));
  }finally{
    vfx.dispose();
    world.glow.dispose();
  }
  assert.equal(world.scene.children.length,0);
  assert.equal(mergeElement('classic-cob-cannon'),'fire');
  assert.equal(mergeElement('classic-bucket-zombie'),'metal');
  assert.equal(mergeElement('custom-card','water'),'water');
});
