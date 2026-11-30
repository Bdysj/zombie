import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {Duel,ZOMBIES} from '../duel.js';

const catalog=new URL('../assets/character-catalog/',import.meta.url);
const characters=JSON.parse(readFileSync(new URL('characters.json',catalog)));
const atlases=JSON.parse(readFileSync(new URL('atlases.json',catalog)));

test('catalog characters have complete previews and recovered animations reference timed local atlases',()=>{
 const recovered=[];
 for(const {id,category,clips} of characters){
  const required=category==='zombie'?['idle','walk','attack','death']:['idle','attack','death'];
  for(const action of required)assert.ok(atlases[clips[action]],`${id}/${action}`);
  for(const [action,key] of Object.entries(clips)){
   const info=atlases[key];
   if(!info.file.startsWith('recovered-actions/'))continue;
   recovered.push(key);
   assert.ok(existsSync(new URL(info.file,catalog)),key);
   assert.ok(info.frameCount>2&&info.battleBodyHeight>0,key);
   assert.equal(info.durations.length,info.frameCount,key);
   assert.equal(info.totalMs,info.durations.reduce((sum,ms)=>sum+ms,0),key);
   if(action==='death')assert.ok(info.clearOnEnd&&!info.loop,key);
  }
 }
 assert.deepEqual(recovered.sort(),[
  'chibi-zombie-death','chibi-zombie-walk','female-cartoon-zombie-death','glassjaw-flower-death',
  'male-cartoon-zombie-death','mire-zombie-death','nes-zombie-death','shell-attack',
  'shell-death','shell-idle','shell-walk','snapping-vine-death','umber-mushroom-death','woodland-mushroom-death',
 ]);
 assert.equal(atlases['chibi-zombie-walk'].sourceArchiveMember,'zombie.png');
 const shell=characters.find(character=>character.id==='shell');
 assert.equal(ZOMBIES.shell.portrait,`character-catalog/${shell.portrait}`);
 assert.ok(existsSync(new URL(shell.portrait,catalog)));
});

test('shell uses distinct idle, walking and bite states and emits a defeat event',()=>{
 const battle=new Duel({team:'zombies',starter:false,ai:false});
 const unit=battle.addUnit('zombies','shell',1,4,4);
 unit.meleeReadyAt=Infinity;
 const target=battle.addUnit('plants','pea',1,4,2);
 target.cooldown=60;
 assert.equal(unit.mode,'idle');
 battle.start();
 const startingX=unit.x;
 battle.step(.1);
 assert.equal(unit.mode,'walk');
 assert.ok(unit.x<startingX);
 target.x=unit.x-.71;
 battle.step(.1);
 assert.equal(unit.mode,'bite');
 assert.equal(target.hp,target.maxHp);
 for(let frame=0;frame<60;frame++)battle.step(1/60);
 assert.equal(target.hp,target.maxHp-unit.damage);
 assert.ok(battle.events.some(event=>event.type==='attack'&&event.id===unit.id&&event.kind==='shell'));
 target.x=unit.x-3;unit.speed=0;
 battle.step(.1);
 assert.equal(unit.mode,'idle');
 battle.hit(unit,unit.hp,{source:target.id,execute:true});
 battle.step(.1);
 assert.ok(battle.events.some(event=>event.type==='death'&&event.id===unit.id));
 assert.ok(!battle.units.includes(unit));
});
