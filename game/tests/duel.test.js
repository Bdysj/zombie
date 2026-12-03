import test from 'node:test';import assert from 'node:assert/strict';
import {Duel,MATCH} from '../duel.js';import {Rooms} from '../rooms.js';
import {RULES,cellX,priceFor} from '../config.js';
function run(b,t){for(let i=0;i<Math.round(t*60);i++)b.step(1/60);}
const lab=(kind,star,host='native')=>{const b=new Duel({training:true,starter:false,ai:false});b.configureLab({kind,star,host});return b;};
test('single player can control either faction and directly place visible shop cards',()=>{for(const team of ['plants','zombies']){const b=new Duel({team});assert.notEqual(b.aiTeam,team);assert.equal(b.snapshot(team).shops[team][0].unit,team==='plants'?'pea':'normal');const col=team==='plants'?0:6;assert.equal(b.place(team,0,0,col).ok,true);assert.equal(b.economy[team],27);}});
test('either team can deploy and move onto enemy cells anywhere on the board',()=>{
 for(const [team,key,enemyTeam,enemyKey,col] of [
  ['plants','pea','zombies','normal',RULES.cols-1],['zombies','normal','plants','pea',0]
 ]){
  const b=new Duel({team,starter:false}),lane=4;
  const enemy=b.addUnit(enemyTeam,enemyKey,1,lane,col);
  b.addUnit(enemyTeam,enemyKey,1,lane-1,col);
  b.shops[team][0]={unit:key,star:1};
  assert.equal(b.place(team,0,lane+.5,col).ok,false);
  assert.equal(b.place(team,0,lane,RULES.cols).ok,false);
  assert.equal(b.move(team,enemy.id,0,0).ok,false);
  assert.equal(b.economy[team],MATCH.startingCoins);
  assert.equal(b.placementPreview(team,0,lane,col).ok,true);
  const placed=b.place(team,0,lane,col);
  assert.equal(placed.ok,true);
  assert.equal(b.economy[team],MATCH.startingCoins-priceFor(1));
  assert.deepEqual(b.units.map(u=>[u.team,u.lane,u.col]),[[enemyTeam,lane,col],[enemyTeam,lane-1,col],[team,lane,col]]);
  assert.equal(b.move(team,placed.id,lane-1,col).ok,true);
 }
});

test('a nut placed on a walking zombie in combat stops it in place and takes its bite',()=>{
 const lane=4,col=5;
 for(const offset of [-.6,0,.6]){
  const b=new Duel({starter:false});
  const zombie=b.addUnit('zombies','normal',1,lane,col);
  const x=cellX(col)+offset;
  zombie.x=x;
  b.start();
  b.shops.plants[0]={unit:'nut',star:1};
  const placed=b.place('plants',0,lane,col),nut=b.plants.find(u=>u.id===placed.id);
  assert.equal(placed.ok,true);
  b.step(1/60);
  assert.equal(zombie.x,x);
  assert.equal(zombie.meleeCast?.targetId,nut.id);
  run(b,.4);
  assert.equal(zombie.x,x);
  assert.ok(nut.hp<nut.maxHp);
 }
});
test('rush begins at 8 minutes and locks deployment, player levels, movement, refresh and enchantment',()=>{const b=new Duel({ai:false});b.start();b.time=479.99;b.step(.02);assert.equal(b.rush,true);const before=JSON.stringify([b.units,b.economy,b.shops,b.levels]);assert.equal(b.upgradeLevel('plants').ok,false);assert.equal(b.place('plants',0,0,0).ok,false);assert.equal(b.move('plants',b.plants[0].id,0,0).ok,false);assert.equal(b.enchant('plants',b.plants[0].id,'bloom').ok,false);assert.equal(b.refresh('plants').ok,false);assert.equal(JSON.stringify([b.units,b.economy,b.shops,b.levels]),before);});
test('early elimination is allowed only in the last 2 minutes',()=>{const b=new Duel({ai:false});b.start();b.units=b.plants;run(b,1);assert.equal(b.phase,'combat');b.time=480;b.step(.1);assert.equal(b.phase,'finished');assert.equal(b.winner,'plants');});
test('10-minute unreachable positions compare actual HP, excluding shields; exact ties draw',()=>{for(const tie of [true,false]){const b=new Duel({ai:false,starter:false});const p=b.addUnit('plants','nut',1,0,0),z=b.addUnit('zombies','shield',1,8,6);p.hp=100;z.hp=tie?100:99;z.shield=999999;b.start();b.time=599.99;b.step(.02);assert.equal(b.time,600);assert.equal(b.winner,tie?'draw':'plants');assert.equal(b.resultReason,'十分钟剩余总生命判定');}});
test('AI upgrades and places cards without spending human coins',()=>{const b=new Duel({team:'zombies',starter:false});b.start();run(b,3);assert.ok(b.plants.length>0);assert.deepEqual(b.levels,{plants:1,zombies:0});assert.equal(b.economy.zombies,42);});
test('star 3 firework applies real DOT after impact and same-source reapplication refreshes without stacking',()=>{const b=lab('bloom',3);run(b,1.25);const z=b.zombies.find(z=>z.lane===4);assert.equal(z.poisons.length,1);const hp=z.hp;run(b,.5);assert.ok(z.hp<hp);assert.equal(z.poisons.length,1);b.poison(z,b.plants[0].id,20);assert.equal(z.poisons.length,1);});
test('star 3 launches the migrated sky firework and poisons all 63 cells and newly placed enemies',()=>{const b=lab('bloom',3);run(b,.5);assert.equal(b.projectiles[0].mode,'firework');assert.equal(b.zones.length,0);run(b,.75);assert.equal(b.zones[0].cells.length,63);assert.equal(b.zones[0].global,true);assert.ok(b.zombies.every(z=>z.poisons.length===1));const z=b.addUnit('zombies','shield',1,0,0);b.step(.02);assert.equal(z.poisons.length,1);const hp=z.hp;run(b,.5);assert.ok(z.hp<hp);});
test('pea enchantment on a zombie uses its own faction and preserves the host body',()=>{
 const b=lab('pea',5,'normal'),u=b.demoHost,hp=u.hp,kind=u.type,targets=b.plants.map(p=>p.id);
 for(let i=0;i<348;i++)b.step(1/60);
 assert.equal(u.type,kind);
 assert.equal(u.abilityId,'pea');
 assert.equal(u.hp,hp);
 const verdict=b.events.find(e=>e.type==='plantOffenseVerdict');
 assert.deepEqual(verdict.victims.map(p=>p.id),targets);
 assert.equal(b.plants.length,0);
});
test('frost wave seals enemy columns in the direction of either faction',()=>{for(const host of ['native','normal']){const b=lab('frost',5,host),u=b.demoHost;run(b,1.99);assert.equal(u.skill.phase,'charge');assert.equal(b.frostFields.length,0);run(b,.15);assert.equal(u.skill.phase,'exhale');assert.equal(b.frostFields.length,0);run(b,.35);const wave=b.frostFields[0],first=u.direction>0?0:6;assert.equal(wave.cells.length,63);assert.equal(wave.cells[0].col,first);assert.equal(b.enemies(u).filter(z=>z.frostPrison).every(z=>z.col===first),true);run(b,1.2);assert.ok(b.enemies(u).every(z=>z.frostPrison));assert.equal(u.frostPrison,undefined);}});
test('all registered skills run on a zombie host, preserving body identity and team',()=>{for(const kind of ['pea','frost','bloom','nut','woodland-mushroom','umber-mushroom','snapping-vine','classic-doom-shroom']){const b=lab(kind,5,'normal'),u=b.demoHost;run(b,2);assert.equal(b.demoHost,u);assert.equal(u.team,'zombies');assert.equal(u.type,'normal');assert.equal(u.abilityId,kind);assert.ok(b.events.some(e=>['fire','skillStart'].includes(e.type)),kind);}});
test('enchantment action validates ownership and charges once; does not change native class',()=>{const b=new Duel({ai:false}),u=b.zombies[0];assert.equal(b.enchant('plants',u.id,'pea').ok,false);assert.equal(b.enchant('zombies',u.id,'pea').ok,true);assert.equal(u.type,'normal');assert.equal(u.nativeAbility,'bite');assert.equal(b.economy.zombies,27);});
test('rooms wait for two players, then only the host can draw opposite sides into Round 1 auto-chess prep',()=>{
 for(const draw of [0,1]){
  let drawings=0;
  const rooms=new Rooms(()=>{drawings++;return draw;}),a=rooms.create();
  assert.equal(a.state.playerTeam,null);
  assert.equal(a.state.room.host,true);
  assert.deepEqual(a.state.shops,{});
  assert.equal(rooms.action(a.code,a.token,{type:'start'}).result.ok,false);
  assert.equal(rooms.action(a.code,a.token,{type:'place',index:0,lane:4,col:1}).result.ok,false);
  const c=rooms.join(a.code),r=rooms.rooms.get(a.code);
  assert.equal(c.state.playerTeam,null);
  assert.equal(c.state.room.host,false);
  assert.throws(()=>rooms.join(a.code));
  assert.equal(rooms.action(a.code,c.token,{type:'start'}).result.ok,false);
  assert.equal(drawings,0);
  const started=rooms.action(a.code,a.token,{type:'start'});
  assert.equal(started.result.ok,true);
  assert.equal(started.state.phase,'prep');
  assert.equal(started.state.autoChess,true);
  assert.equal(started.state.round,1);
  assert.equal(started.state.playerTeam,draw?'zombies':'plants');
  assert.notEqual(rooms.state(r,'guest').playerTeam,started.state.playerTeam);
  assert.equal(rooms.action(a.code,a.token,{type:'start'}).result.ok,false);
  assert.equal(drawings,1);
  assert.equal(started.state.units.length,0);
 }
});

test('room actions enforce own-half prep placement, hide enemy prep lineup, and reveal simultaneously on ready',()=>{
 const rooms=new Rooms(()=>0),a=rooms.create(),c=rooms.join(a.code),r=rooms.rooms.get(a.code);
 assert.throws(()=>rooms.member(a.code,'bad'));
 rooms.action(a.code,a.token,{type:'start'});
 const place=(p,lane,col)=>rooms.action(a.code,p.token,{type:'place',index:0,lane,col});
 // Plants cannot cross midline in prep; Zombies cannot cross midline in prep
 assert.equal(place(a,4,5).result.ok,false);
 assert.equal(place(c,4,1).result.ok,false);
 const placed=place(a,4,1),other=place(c,4,5);
 assert.equal(placed.result.ok,true);
 assert.equal(other.result.ok,true);
 assert.equal(placed.state.shops.zombies,undefined);
 assert.equal(other.state.shops.plants,undefined);
 // Prep fog-of-war: neither player sees opponent's new prep placement before combat!
 assert.equal(placed.state.units.some(u=>u.team==='zombies'),false);
 assert.equal(other.state.units.some(u=>u.team==='plants'),false);
 // Ownership enforced on move
 assert.equal(rooms.action(a.code,c.token,{type:'move',id:placed.result.id,lane:5,col:5}).result.ok,false);
 assert.equal(rooms.action(a.code,a.token,{type:'move',id:placed.result.id,lane:5,col:1}).result.ok,true);
 // Both players click Ready -> simultaneous reveal and combat lock!
 assert.equal(rooms.action(a.code,a.token,{type:'ready',ready:true}).state.phase,'prep');
 const locked=rooms.action(a.code,c.token,{type:'ready',ready:true});
 assert.equal(locked.state.phase,'combat');
 assert.equal(locked.state.units.length,2);
 // Cannot buy/move during combat!
 assert.equal(place(a,2,1).result.ok,false);
});

test('rooms tick shared prep/combat clocks and an explicit leave closes or forfeits the room',()=>{
 const rooms=new Rooms(()=>1),a=rooms.create(),firstGuest=rooms.join(a.code);
 rooms.tick(1);
 assert.equal(rooms.rooms.get(a.code).battle,null);
 rooms.leave(a.code,firstGuest.token);
 const c=rooms.join(a.code),r=rooms.rooms.get(a.code);
 rooms.action(a.code,a.token,{type:'start'});
 const revision=r.revision;
 for(let i=0;i<31;i++)rooms.tick(1/30);
 const s=rooms.state(r,'host'),t=rooms.state(r,'guest');
 assert.equal(s.phaseTimeLeft,t.phaseTimeLeft);
 assert.ok(s.phaseTimeLeft<24.5);
 assert.deepEqual(s.economy,{plants:16,zombies:16});
 assert.ok(s.revision>revision);
 assert.equal(rooms.state(r,'host',s.seq).events.length,0);
 rooms.leave(a.code,a.token);
 const final=rooms.state(r,'guest',t.seq);
 assert.equal(final.phase,'finished');
 assert.equal(final.winner,'plants');
 assert.equal(final.events.filter(e=>e.type==='matchEnd').length,1);
 rooms.leave(a.code,c.token);
 assert.equal(rooms.rooms.has(a.code),false);
});

test('malformed card slots and inherited skill keys are rejected without altering money',()=>{const b=new Duel({ai:false});for(const index of ['__proto__','constructor',-1,4,.5,null])assert.equal(b.place('plants',index,0,0).ok,false);assert.equal(b.enchant('plants',b.plants[0].id,'__proto__').ok,false);assert.equal(b.economy.plants,30);});

test('remote snapshots do not replay history or double-deliver effects and cannot roll back revisions',async()=>{
 const {Remote}=await import('../remote.js');
 const updates=[];
 const r=new Remote((b,e)=>updates.push([b,e]),()=>{});
 const b=new Duel({ai:false,fullBoard:true});b.time=10;
 const first={...b.snapshot('plants'),revision:5,seq:12,events:[{type:'hit',at:1,seq:11},{type:'hit',at:9.8,seq:12}]};
 r.accept(first);
 assert.deepEqual(updates.at(-1)[1].map(event=>event.seq),[12]);
 assert.equal(r.team,'plants');
 assert.equal(updates.at(-1)[0].drain().length,0);
 r.accept(first);
 assert.deepEqual(updates.at(-1)[1],[]);
 assert.equal(updates.at(-1)[0].fullBoard,true);
 r.accept({...b.snapshot('zombies'),revision:4,seq:13});
 assert.equal(r.seq,12);
 assert.equal(r.team,'plants');
 r.closed=true;
 r.accept({...first,revision:6,seq:14});
 assert.equal(updates.length,2);
});
