import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import test from 'node:test';
import {Duel,ZOMBIES} from '../duel.js';
import {PLANTS,POTATO_MINE,cellX,priceFor} from '../config.js';
import {RESERVE_PLANTS,RESERVE_ZOMBIES} from '../reserve-cards.js';
import {EFFECTS,statusOf} from '../statuses.js';
import {SPECIAL_SPECS} from '../plant-special-specs.js';

function advance(b,seconds){
 for(let frame=0;frame<Math.round(seconds*60);frame++)b.step(1/60);
}

function draft(team,kind){
 const b=new Duel({team,starter:false,ai:false});
 const pool=Object.keys(team==='plants'?PLANTS:ZOMBIES);
 const choice=(pool.indexOf(kind)+.5)/pool.length;
 let draw=0;
 b.rng=()=>draw++%2?choice:.1;
 assert.equal(b.refresh(team).ok,true);
 const col=team==='plants'?1:4;
 assert.equal(b.snapshot(team).shops[team][0].unit,kind);
 const placed=b.place(team,0,4,col);
 assert.equal(placed.ok,true);
 assert.equal(b.economy[team],30-2-priceFor(1));
 const u=b.units.find(z=>z.id===placed.id);
 assert.equal(u.kind??u.type,kind);
 assert.equal(b.start(),true);
 return {b,u};
}

function inert(b,team,kind,lane,col,x=cellX(col)){
 return Object.assign(b.addUnit(team,kind,1,lane,col),{x,speed:0,cooldown:100,hp:1500,maxHp:1500});
}

const effects={
 'coffee-bean':(b,u,enemy)=>{
  const ally=inert(b,'plants','nut',3,1);
  const remote=inert(b,'plants','nut',1,1);
  for(const z of [ally,remote])b.applyStatus(z,EFFECTS.stun(15,{source:enemy.id}));
  return ()=>{
   assert.equal(statusOf(ally,'stun',b.time),undefined);
   assert.ok(statusOf(remote,'stun',b.time));
  };
 },
 'squash':(b,u,enemy)=>()=>{
  assert.equal(enemy.hp,enemy.maxHp-100);
  assert.equal(u.x,cellX(1));
 },
 'cherry-bomb':(b,u,enemy)=>{
  const diagonal=inert(b,'zombies','normal',3,2),other=inert(b,'zombies','normal',6,2);
  return ()=>{
   assert.equal(enemy.hp,enemy.maxHp-100);
   assert.equal(diagonal.hp,diagonal.maxHp-100);
   assert.equal(other.hp,other.maxHp);
  };
 },
 jalapeno:(b,u,enemy)=>{
  const rear=inert(b,'zombies','normal',4,6),other=inert(b,'zombies','normal',5,2);
  return ()=>{
   assert.equal(rear.hp,rear.maxHp-92);
   assert.equal(b.events.filter(e=>e.type==='hit'&&e.id===enemy.id&&e.feedback==='specialPlantBurn').length,2);
   assert.equal(other.hp,other.maxHp);
  };
 },
 'tangle-kelp':(b,u,enemy)=>{
  const airborne=inert(b,'zombies','normal',4,2,u.x+.32);
  b.applyStatus(airborne,EFFECTS.weightless(20,{source:u.id}));
  return ()=>{
   assert.equal(enemy.hp,enemy.maxHp-84);
   assert.ok(statusOf(enemy,'bind',b.time));
   assert.equal(airborne.hp,airborne.maxHp);
  };
 },
 'grave-buster':(b,u)=>{
  const crater={id:b.nextId++,x:u.x,lane:3,col:u.col,until:30,contacts:[]};
  b.doomCraters.push(crater,{...crater,id:b.nextId++,lane:1});
  return ()=>assert.deepEqual(b.doomCraters.map(c=>c.lane),[1]);
 },
 'hypno-shroom':(b,u,enemy)=>()=>{
  assert.equal(enemy.team,'plants');
  assert.equal(enemy.direction,1);
  assert.equal(b.move('plants',enemy.id,0,0).ok,false);
  const impact=b.events.find(event=>event.type==='specialTreat'&&event.id===u.id&&event.style==='turn');
  assert.equal(enemy.reserveCharm.until,impact.at+5);
  advance(b,enemy.reserveCharm.until-b.time-.10);
  assert.equal(enemy.team,'plants');
  advance(b,.15);
  assert.equal(enemy.team,'zombies');
  assert.equal(enemy.direction,-1);
 },
 'ice-shroom':(b,u,enemy)=>{
  const other=inert(b,'zombies','normal',0,6),ally=inert(b,'plants','nut',3,2);
  return ()=>{
   assert.equal(other.hp,other.maxHp);
   assert.ok(!statusOf(other,'freeze',b.time));
   assert.ok(statusOf(enemy,'freeze',b.time));
   assert.equal(statusOf(ally,'freeze',b.time),undefined);
  };
 },
};

for(const [slug,prepare] of Object.entries(effects)){
 const kind='classic-'+slug;
 test(kind+' draws, deploys, applies its own skill and consumes the plant once',()=>{
  const {b,u}=draft('plants',kind);
  const enemy=inert(b,'zombies','normal',4,2,['hypno-shroom','tangle-kelp'].includes(slug)?u.x+.72:cellX(2));
  const check=prepare(b,u,enemy);
  advance(b,.1);
  assert.equal(u.skill?.kind,kind);
  assert.equal(b.move('plants',u.id,4,0).ok,false);
  advance(b,SPECIAL_SPECS[kind].stars[0].duration);
  check();
  assert.equal(b.units.includes(u),false);
  assert.equal(b.events.filter(e=>e.type==='skillEnd'&&e.kind===kind&&e.id===u.id).length,1);
  assert.equal(b.events.filter(e=>e.type==='plantDeath'&&e.id===u.id).length,1);
 });
}

test('Potato Mine still draws, arms on contact, explodes and clears the cell',()=>{
 const {b,u}=draft('plants',POTATO_MINE);
 const enemy=inert(b,'zombies','normal',4,1);
 advance(b,.25);
 assert.equal(u.skill?.kind,POTATO_MINE);
 advance(b,1);
 assert.ok(enemy.hp<enemy.maxHp);
 assert.ok(b.events.some(e=>e.type==='potatoBlast'&&e.id===u.id));
 assert.ok(!b.units.includes(u));
});

for(const [kind,config] of Object.entries(RESERVE_ZOMBIES)){
 test(kind+' draws, deploys, uses its role and leaves on death',()=>{
  const {b,u}=draft('zombies',kind);
  const enemy=inert(b,'plants','pea',4,3,kind==='classic-dolphin-rider'?cellX(3):u.x-.72);
  if(kind==='classic-dolphin-rider')u.x=enemy.x+.72;
  const flag=kind==='classic-flag-zombie';
  const ally=flag?inert(b,'zombies','normal',3,4):null;
  if(kind==='classic-snorkel'){
   enemy.x=cellX(1);
   enemy.cooldown=0;
   advance(b,.62);
   assert.equal(u.reserveSubmerged,true);
   assert.equal(u.hp,u.maxHp);
   enemy.x=u.x-.7;
  }
  if(config.shield){
   b.hit(u,35,{source:enemy.id,shieldFace:'front'});
   assert.equal(u.shield,config.shield-35);
   assert.equal(u.hp,u.maxHp);
  }
  advance(b,.12);
  if(kind==='classic-snorkel')assert.ok(b.events.some(e=>e.type==='snorkelStart'&&e.id===u.id));
  else if(['classic-conehead','classic-buckethead','classic-ducky-tube','classic-cone-ducky','classic-bucket-ducky'].includes(kind))assert.ok(b.events.some(e=>e.type==='meleeSkill'&&e.id===u.id&&e.cue==='start'));
  else assert.ok(b.events.some(e=>e.type==='attack'&&e.id===u.id&&e.kind===kind));
  if(flag){
   advance(b,.9);
   assert.equal(statusOf(ally,'moveHaste',b.time)?.moveRate,.20);
   assert.equal(enemy.hp,enemy.maxHp-u.damage*2);
  }else if(kind==='classic-dancing-zombie'){
   assert.equal(u.kingCast?.star,1);
   advance(b,1.10);
   assert.equal(b.units.filter(z=>z.reserveSummoner===u.id).length,4);
  }
  else if(kind==='classic-dolphin-rider'){
   assert.equal(u.dolphinCast?.star,1);
   advance(b,1.13);
   assert.equal(u.col,2);
   assert.equal(u.dolphinDismounted,true);
  }else if(kind==='classic-snorkel'){
   advance(b,.6);
   assert.ok(b.events.some(e=>e.type==='snorkelBite'&&e.id===u.id&&e.target===enemy.id));
   assert.equal(enemy.hp,enemy.maxHp-u.damage*2);
  }else if(kind==='classic-jack-in-the-box'){
   assert.equal(u.jackCast?.star,1);
   advance(b,1.5);
   assert.equal(enemy.hp,enemy.maxHp-u.damage*1.5);
   assert.ok(!b.units.includes(u));
  }else if(['classic-conehead','classic-buckethead','classic-ducky-tube','classic-cone-ducky','classic-bucket-ducky'].includes(kind)){
   advance(b,.70);
   assert.equal(enemy.hp,enemy.maxHp-u.damage*2);
  }else if(kind==='classic-backup-dancer'){
   const cast=u.danceCast;
   assert.ok(cast);
   assert.equal(enemy.hp,enemy.maxHp);
   advance(b,cast.start+.5-b.time);
   assert.equal(enemy.hp,enemy.maxHp-u.damage*1.5);
   const beats=b.events.filter(e=>e.type==='dancerBeat'&&e.id===u.id);
   assert.equal(beats.length,1);
   assert.equal(beats[0].hit,true);
  }else assert.equal(enemy.hp,enemy.maxHp-u.damage);
  if(b.units.includes(u))b.hit(u,u.hp,{execute:true,source:enemy.id});
  advance(b,.05);
  assert.ok(!b.units.includes(u));
  assert.equal(b.events.filter(e=>e.type==='death'&&e.id===u.id).length,1);
 });
}

test('battle clips and 21 newly assembled menu entries resolve to present atlases',()=>{
 const root=new URL('../assets/character-catalog/',import.meta.url);
 const read=filename=>JSON.parse(readFileSync(new URL(filename,root),'utf8'));
 const characters=read('characters.json'),atlases=read('atlases.json');
 const remaining=characters.filter(row=>row.portrait.startsWith('remaining-previews/'));
 assert.equal(remaining.filter(row=>row.category==='plant').length,11);
 assert.equal(remaining.filter(row=>row.category==='zombie').length,10);
 for(const card of [...Object.values(RESERVE_PLANTS),...Object.values(RESERVE_ZOMBIES),...remaining]){
  if(remaining.includes(card)){
   const config=(card.category==='plant'?PLANTS:ZOMBIES)[card.id];
   assert.deepEqual(config?.clips,card.clips);
   assert.deepEqual(Object.keys(card.clips),card.category==='plant'?['idle','attack','death']:['idle','walk','attack','death']);
  }
  for(const key of Object.values(card.clips)){
   const meta=atlases[key];
   assert.ok(meta?.frameCount>1,key);
   assert.ok(existsSync(new URL(meta.file,root)),key);
   assert.equal(meta.durations.reduce((a,b)=>a+b),meta.totalMs,key);
  }
 }
});
