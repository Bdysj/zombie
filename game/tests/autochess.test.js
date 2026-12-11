import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {AUTOCHESS,BOARD_MID_X,autoAttackRange,autoMoveSpeed,hasManaSkill,autoUnitAt,euclideanEdgeDistance,isInPrepHalf,laneToZ,performAutoBasicAttack,setUnitWorldPos,settleAutoRound,steerAutoUnit2D,stepBasicMelee,unitBodyRadius} from '../autochess.js';
import {basicMeleePose} from '../melee-basic.js';
import {laneGap,withAutoContact,xGap} from '../board-occupancy.js';
import {ARENA_HALF_DEPTH,ARENA_HALF_WIDTH,BOARD_MIN_X,clampArenaPoint,inArena} from '../arena-layout.js';
import {autochessNextLevelCost,autochessPopCap,autochessShopOdds,rollAutochessStar} from '../shop-rules.js';
import {EFFECTS} from '../statuses.js';
import {Rooms} from '../rooms.js';
import {Remote} from '../remote.js';

function step(b,sec){
  const frames=Math.round(sec*60);
  for(let i=0;i<frames;i++)b.step(1/60);
}

test('auto-chess 1-10 shop separates shop level, 4->6 pop cap, and unlocks 4-star rolls at Lv 7',()=>{
  assert.equal(autochessPopCap(1),4);
  assert.equal(autochessPopCap(3),4);
  assert.equal(autochessPopCap(4),5);
  assert.equal(autochessPopCap(6),5);
  assert.equal(autochessPopCap(7),6);
  assert.equal(autochessPopCap(10),6);
  // Lv 6 has 0% 4-star odds; Lv 7 unlocks 4-star rolls!
  assert.equal(autochessShopOdds(6)[3],0);
  assert.ok(autochessShopOdds(7)[3]>0,'Lv 7 shop must unlock 4-star odds');
  assert.equal(rollAutochessStar(7,.95),4);
  assert.ok(autochessNextLevelCost(1)>0);
  assert.equal(autochessNextLevelCost(10),undefined);
});

test('prep midline blocks crossing into enemy half, enforces same-layer physical footprint spacing, and allows merge at pop cap',()=>{
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true,seed:101});
  b.economy.plants=100;
  b.shops.plants=[{unit:'pea',star:1},{unit:'pea',star:1},{unit:'frost',star:1},{unit:'nut',star:1}];
  // Cannot deploy plants across midline (x > BOARD_MID_X)
  assert.equal(b.placeAt('plants',0,BOARD_MID_X+1.2,0).ok,false);
  // Valid continuous coordinate placement in own half
  const p1=b.placeAt('plants',0,-2.5,-1.2);
  assert.equal(p1.ok,true);
  // Overlapping different unit on same layer is rejected (footprint spacing!)
  b.shops.plants[2]={unit:'frost',star:1};
  assert.equal(b.placeAt('plants',2,-2.3,-1.1).ok,false);
  // Placing with enough physical clearance succeeds
  assert.equal(b.placeAt('plants',2,-2.5,1.2).ok,true);
  // Fill remaining 2 slots to reach Lv 1 pop cap (4/4)
  b.shops.plants[0]={unit:'nut',star:1};
  assert.equal(b.placeAt('plants',0,-1.4,-2.2).ok,true);
  b.shops.plants[0]={unit:'bloom',star:1};
  assert.equal(b.placeAt('plants',0,-1.4,2.2).ok,true);
  assert.equal(b.units.length,4);
  // 5th distinct unit rejected at pop cap 4/4
  b.shops.plants[0]={unit:'classic-repeater',star:1};
  assert.equal(b.placeAt('plants',0,-3.6,0).ok,false);
  // Merging matching same-species same-star onto board unit STILL succeeds at 4/4 pop cap!
  b.shops.plants[1]={unit:'pea',star:1};
  const merged=b.placeAt('plants',1,-2.5,-1.2);
  assert.equal(merged.ok,true);
  assert.equal(b.units.find(u=>u.id===p1.id).star,2);
  assert.equal(b.units.length,4);
});

test('the rounded arena accepts wider flank positions, clips corners, and picks units by the nearest footprint',()=>{
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true});
  b.shops.plants=[{unit:'pea',star:1},{unit:'nut',star:1}];
  const x=BOARD_MIN_X+.65,z=2.7;
  assert.ok(x<-5.2,'The extended flank reaches past the old deployment boundary');
  const drop=b.placeAt('plants',0,x,z);
  assert.ok(drop.ok);
  const pea=b.units.find(u=>u.id===drop.id);
  assert.equal(pea.x,x);
  assert.ok(Math.abs(laneToZ(pea.lane)-z)<1e-8);
  const offBoard={x:BOARD_MID_X-ARENA_HALF_WIDTH+.03,z:ARENA_HALF_DEPTH-.03};
  assert.equal(inArena(offBoard.x,offBoard.z),false);
  assert.equal(b.placeAt('plants',1,offBoard.x,offBoard.z).ok,false);
  const edge=clampArenaPoint(offBoard.x,offBoard.z,unitBodyRadius('nut'));
  assert.ok(isInPrepHalf('plants',edge.x,edge.z,unitBodyRadius('nut')));
  assert.equal(isInPrepHalf('zombies',edge.x,edge.z,unitBodyRadius('nut')),false);
  const front=b.addUnit('plants','classic-tallnut',1,2,2);
  setUnitWorldPos(front,x,z+1.3);
  assert.equal(autoUnitAt([front,pea],{x,z}),pea);
  assert.equal(autoUnitAt([front,pea],{x:x+.92,z}),null);
  b.bench.plants=[{unit:'classic-pumpkin',star:1}];
  assert.equal(b.benchPreviewAt('plants',0,offBoard.x,offBoard.z).ok,false);
  assert.equal(b.deployFromBench('plants',0,offBoard.x,offBoard.z).ok,false);
});

test('same-star basic attacks share a narrow DPS budget and one critical per volley',()=>{
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true});
  const pea=b.addUnit('plants','pea',2,4,2);
  const gatling=b.addUnit('plants','classic-gatling-pea',2,4,2);
  const jack=b.addUnit('zombies','classic-jack-in-the-box',2,4,3);
  const weak=b.addUnit('zombies','chibi-zombie',2,4,3);
  b.start();
  for(const actor of b.units){actor.hp=actor.maxHp=10000;actor.speed=0;}
  let rolls=0;b.regularCriticalRandom=()=>{rolls++;return 0;};
  const hitsFor=unit=>b.events.filter(e=>e.type==='hit'&&e.source===unit.id&&e.basicAttackId!==undefined);
  performAutoBasicAttack(b,jack,pea);
  performAutoBasicAttack(b,weak,pea);
  performAutoBasicAttack(b,gatling,jack);
  for(let frame=0;frame<55;frame++){
    b.time+=1/60;
    for(const unit of [jack,weak])stepBasicMelee(b,unit);
    b.stepShots(1/60);
  }
  const hits=hitsFor(gatling);
  const dose=unit=>hitsFor(unit).reduce((sum,e)=>sum+e.damageAmount,0);
  assert.equal(rolls,3,'Roll once for an attack action, regardless of projectile count');
  assert.equal(hits.length,4);
  assert.equal(new Set(hits.map(e=>e.basicAttackId)).size,1);
  assert.ok(hits.every(e=>e.critical));
  for(const unit of [weak,jack,gatling])assert.ok(dose(unit)>=27&&dose(unit)<=72,`${unit.type??unit.kind}: ${dose(unit)}`);
  assert.ok(dose(jack)/dose(weak)<1.6);
});

test('close attacks use authored windup and damage only the still reachable target at contact',()=>{
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true,soloArena:true});
  const plant=b.addUnit('plants','glassjaw-flower',1,4,2);
  const zombie=b.addUnit('zombies','female-cartoon-zombie',1,4,3);
  setUnitWorldPos(plant,0,0,b.arena);
  setUnitWorldPos(zombie,-1.5,.5,b.arena);
  b.start();
  const life=zombie.hp;
  assert.ok(performAutoBasicAttack(b,plant,zombie));
  const swing=plant.basicMelee;
  assert.equal(swing.hitAt,.36);
  assert.equal(swing.direction,-1);
  assert.ok(swing.aimZ>0);
  assert.equal(basicMeleePose(swing,swing.hitAt).frame,swing.frame);
  b.time=swing.hitAt-.01;
  stepBasicMelee(b,plant);
  assert.equal(zombie.hp,life);
  b.time=swing.hitAt;
  stepBasicMelee(b,plant);
  assert.ok(zombie.hp<life);
  assert.equal(plant.mp,10);
  b.time=swing.end;
  stepBasicMelee(b,plant);
  performAutoBasicAttack(b,plant,zombie);
  setUnitWorldPos(zombie,-6.5,0,b.arena);
  b.time=plant.basicMelee.hitAt;
  const afterHit=zombie.hp;
  stepBasicMelee(b,plant);
  assert.equal(zombie.hp,afterHit);
  assert.equal(plant.mp,10);
});

test('close combat preserves enemy contacts for ground spikes, smoke, and angled vine skills',()=>{
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true,soloArena:true});
  const spike=b.addUnit('plants','classic-spikerock',1,4,2);
  const gloom=b.addUnit('plants','classic-gloom-shroom',1,4,2);
  const vine=b.addUnit('plants','snapping-vine',1,4,2);
  const ice=b.addUnit('zombies','classic-zomboni',1,4,3);
  const zombie=b.addUnit('zombies','normal',1,4,3);
  setUnitWorldPos(spike,0,0,b.arena);
  setUnitWorldPos(ice,.45,0,b.arena);
  setUnitWorldPos(gloom,-1,0,b.arena);
  setUnitWorldPos(vine,3,0,b.arena);
  setUnitWorldPos(zombie,4.1,.6,b.arena);
  b.start();
  ice.basicCooldown=zombie.basicCooldown=999;
  ice.speed=zombie.speed=0;
  vine.mp=vine.maxMp;
  step(b,.55);
  assert.ok(b.events.some(e=>e.type==='basicMeleeImpact'&&e.id===spike.id&&e.targetId===ice.id));
  assert.ok(b.events.some(e=>e.type==='basicMeleeImpact'&&e.id===gloom.id&&e.area==='self'));
  assert.equal(vine.skill?.targetId,zombie.id);
  assert.equal(vine.skill?.diagonal,true);
});

test('an unsuccessful native skill attempt cannot bypass the basic attack cadence',()=>{
  // Torchwood's 1-star skill only reaches 4 cells ahead: from 6 units away (still inside its
  // basic-attack range) the native skill finds nothing to light.
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true});
  const torch=b.addUnit('plants','classic-torchwood',1,4,2);
  const zombie=b.addUnit('zombies','normal',1,4,4);
  setUnitWorldPos(torch,-3,0);setUnitWorldPos(zombie,3,0);
  b.start();torch.mp=torch.maxMp;zombie.speed=0;zombie.maxHp=zombie.hp=4000;
  torch.basicCooldown=zombie.basicCooldown=10;
  step(b,1.4);
  assert.ok(b.events.some(e=>e.type==='skillWindup'&&e.id===torch.id));
  assert.ok(!b.events.some(e=>e.type==='hit'&&e.source===torch.id));
  assert.equal(torch.mp,torch.maxMp);
  setUnitWorldPos(zombie,-.6,0);
  step(b,AUTOCHESS.manaRetryMax+AUTOCHESS.skillWindup+1);
  assert.ok(b.events.some(e=>e.type==='skillRelease'&&e.id===torch.id));
  assert.ok(b.events.some(e=>e.type==='statusStart'&&e.id===zombie.id&&e.status==='burn'));
});

test('basic-attack mana gain replaces timers: 0/30 standard, 0/20 fast, +10 once for Repeater volley, 0 on wait/miss/phantom',()=>{
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true,seed:202});
  const rep=b.addUnit('plants','classic-repeater',1,4,1);
  setUnitWorldPos(rep,-2.2,0);
  const imp=b.addUnit('zombies','classic-imp',1,4,5);
  setUnitWorldPos(imp,2.2,0);
  // Give high HP so both survive multiple basic attacks
  rep.maxHp=rep.hp=4000;
  imp.maxHp=imp.hp=4000;
  b.start();
  assert.equal(rep.mp,0);
  assert.equal(rep.maxMp,30);
  assert.equal(imp.mp,0);
  assert.equal(imp.maxMp,20,'Imp should be fast-startup 20 MP');

  // Waiting with no enemy in range grants 0 MP
  const lonely=new Duel({team:'plants',ai:false,starter:false,autoChess:true});
  const solo=lonely.addUnit('plants','pea',1,4,1);
  setUnitWorldPos(solo,-4.0,3.8);
  const far=lonely.addUnit('zombies','normal',1,0,6);
  setUnitWorldPos(far,4.2,-4.4);
  far.speed=0;
  lonely.start();
  // Ensure solo cannot reach far (dist ~ 10.6 > 6.2 range)
  step(lonely,3);
  assert.equal(solo.mp,0,'Waiting without target in range grants 0 MP');

  // Whiffing under blind grants 0 MP
  const blindDuel=new Duel({team:'plants',ai:false,starter:false,autoChess:true});
  const p=blindDuel.addUnit('plants','pea',1,4,1);
  setUnitWorldPos(p,-2.0,0);
  const z=blindDuel.addUnit('zombies','normal',1,4,4);
  setUnitWorldPos(z,1.2,0);
  z.speed=0;z.hp=z.maxHp=5000;
  blindDuel.start();
  blindDuel.rollBasicHit=()=>false;
  step(blindDuel,2.2);
  assert.equal(p.mp,0,'Missed/whiffed basic attacks must grant 0 MP');

  // Phantom / clone grants 0 MP
  const cloneDuel=new Duel({team:'plants',ai:false,starter:false,autoChess:true});
  const ph=cloneDuel.addUnit('plants','pea',1,4,1);
  ph.isPhantom=true;
  setUnitWorldPos(ph,-2.0,0);
  const z2=cloneDuel.addUnit('zombies','normal',1,4,4);
  setUnitWorldPos(z2,1.2,0);
  z2.speed=0;z2.hp=z2.maxHp=5000;
  cloneDuel.start();
  step(cloneDuel,2.2);
  assert.equal(ph.mp,0,'Phantoms must grant 0 MP');

  // Repeater fires 2 bullets in ONE basic attack action and gains +10 MP ONCE!
  step(b,.1);
  assert.equal(b.projectiles.filter(s=>s.source===rep.id).length,2,'Repeater fires 2 bullets in one basic action');
  assert.equal(rep.mp,0,'The shot is still winding up');
  step(b,.15);
  assert.equal(rep.mp,10,'Repeater multi-shot volley only grants +10 MP ONCE');
});

test('diagonal straight-line targeting lets rooted shooters hit diagonal flanks & mobile units cross midline',()=>{
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true,seed:303});
  const pea=b.addUnit('plants','pea',1,4,1);
  setUnitWorldPos(pea,-2.2,0); // Rooted at center-left
  const flanker=b.addUnit('zombies','normal',1,1,5);
  setUnitWorldPos(flanker,1.8,-3.1); // Diagonal top-right (dist ~ 4.9 < 6.2 range!)
  flanker.hp=flanker.maxHp=3000;
  b.start();
  const startX=pea.x,startZ=laneToZ(pea.lane);
  step(b,2.5);
  // Rooted plant stays firmly rooted while hitting the diagonal enemy!
  assert.equal(pea.x,startX);
  assert.ok(Math.abs(laneToZ(pea.lane)-startZ)<1e-6);
  assert.ok(flanker.hp<flanker.maxHp,'Peashooter must hit diagonal enemy within Euclidean straight-line range');
  // Mobile zombie crosses midline freely toward the plant!
  assert.ok(flanker.x<BOARD_MID_X+1.5,'Mobile zombie must advance across the board toward target');
});

test('killing last enemy while filling MP ends round immediately; killing one of two re-targets and casts skill',()=>{
  // Case A: Killing last enemy while filling MP -> ends round immediately (no wasted cast, 0 MP next round)
  const a=new Duel({team:'plants',ai:false,starter:false,autoChess:true});
  const pA=a.addUnit('plants','pea',1,4,1);setUnitWorldPos(pA,-1.8,0);
  const zA=a.addUnit('zombies','normal',1,4,4);setUnitWorldPos(zA,1.0,0);
  a.start();
  pA.mp=20;zA.hp=10;zA.speed=0;
  step(a,1.2);
  assert.equal(a.phase,'settlement','Killing last enemy ends round immediately');
  assert.equal(a.lastRoundResult.winner,'plants');
  step(a,AUTOCHESS.settlementDuration+.2);
  assert.equal(a.phase,'prep');
  const nextP=a.units.find(u=>u.team==='plants');
  assert.equal(nextP.mp,0,'Next round begins at 0 MP');
  assert.equal(nextP.hp,nextP.maxHp,'Next round begins at full HP');

  // Case B: Killing target 1 while filling MP when target 2 still lives -> re-acquires target 2 & casts skill!
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true});
  const pB=b.addUnit('plants','pea',2,4,1);setUnitWorldPos(pB,-1.8,0);
  const z1=b.addUnit('zombies','normal',1,4,4);setUnitWorldPos(z1,1.0,0);
  const z2=b.addUnit('zombies','normal',1,2,4);setUnitWorldPos(z2,1.6,-2.0);
  b.start();
  pB.mp=20;z1.hp=5;z1.speed=0;z2.hp=z2.maxHp=5000;z2.speed=0;
  step(b,1.2);
  assert.equal(b.phase,'combat');
  assert.ok(b.events.some(e=>e.type==='manaFull'&&e.id===pB.id),'Must emit manaFull');
  assert.ok(b.events.some(e=>e.type==='skillWindup'&&e.id===pB.id),'Must re-acquire target 2 and cast skill');
});

test('interrupting a unit during skill windup emits skillInterrupt and cancels cast',()=>{
  const b=new Duel({team:'zombies',ai:false,starter:false,autoChess:true});
  const shield=b.addUnit('zombies','shield',5,4,5);setUnitWorldPos(shield,1.6,0);
  const pea=b.addUnit('plants','pea',1,4,1);setUnitWorldPos(pea,-1.8,0);
  pea.hp=pea.maxHp=5000;shield.hp=shield.maxHp=5000;
  b.start();
  shield.mp=shield.maxMp;
  step(b,.25);
  assert.ok(b.events.some(e=>e.type==='skillWindup'&&e.id===shield.id),'Shield zombie enters 5★ windup');
  // Interrupt shield zombie during windup!
  b.applyStatus(shield,EFFECTS.stun(2));
  assert.ok(b.events.some(e=>e.type==='skillInterrupt'&&e.id===shield.id),'Stunning during cast must emit skillInterrupt');
});

test('diagonal skills enter the original animation before releasing and hitting, even beyond the legacy match clock',()=>{
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true});
  const bloom=b.addUnit('plants','bloom',1,4,2);
  const zombie=b.addUnit('zombies','normal',1,4,4);
  setUnitWorldPos(bloom,-1.5,-.55);
  setUnitWorldPos(zombie,1.4,1.05);
  zombie.speed=0;
  zombie.hp=zombie.maxHp=4000;
  b.time=600;
  b.start();bloom.mp=bloom.maxMp;zombie.basicCooldown=10;
  step(b,.1);
  assert.ok(bloom.manaWindup);
  assert.equal(bloom.skill,undefined);
  assert.equal(zombie.hp,zombie.maxHp);
  step(b,.22);
  assert.equal(bloom.skill?.kind,'bloom');
  assert.equal(bloom.skill.lane,bloom.lane);
  assert.equal(bloom.skill.aimLane,zombie.lane);
  assert.equal(zombie.hp,zombie.maxHp);
  step(b,1.05);
  const start=b.events.find(e=>e.type==='skillWindup'&&e.id===bloom.id);
  const launch=b.events.find(e=>e.type==='bloomSkill'&&e.cue==='launch');
  const hit=b.events.find(e=>e.type==='hit'&&e.source===bloom.id);
  assert.ok(start.at+.5<launch.at&&launch.at<hit.at);
  assert.ok(zombie.hp<zombie.maxHp);
});

test('a stun in the shared windup stops native releases and does not spend mana',()=>{
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true});
  const mine=b.addUnit('plants','classic-potato-mine',1,4,2);
  const zombie=b.addUnit('zombies','normal',1,4,4);
  setUnitWorldPos(mine,-1.5,0);
  setUnitWorldPos(zombie,-.8,0);
  zombie.speed=0;zombie.maxHp=4000;
  b.start();mine.mp=mine.maxMp;zombie.basicCooldown=10;
  step(b,.1);
  assert.ok(mine.manaWindup);
  b.applyStatus(mine,EFFECTS.stun(2));
  assert.equal(mine.manaWindup,undefined);
  assert.ok(b.events.some(e=>e.type==='skillInterrupt'&&e.id===mine.id));
  step(b,1);
  assert.equal(mine.mp,mine.maxMp);
  assert.equal(b.events.some(e=>e.type==='skillRelease'&&e.id===mine.id),false);
});

test('both multiplayer views receive the same native shield cast and one release after windup',()=>{
  const rooms=new Rooms(()=>0);
  const host=rooms.create(),guest=rooms.join(host.code);
  rooms.action(host.code,host.token,{type:'start'});
  const room=rooms.rooms.get(host.code),b=room.battle;
  const plant=b.addUnit('plants','pea',1,4,3);
  const shield=b.addUnit('zombies','shield',1,4,3);
  setUnitWorldPos(plant,-.75,-.2);setUnitWorldPos(shield,.75,.3);
  plant.maxHp=4000;
  rooms.action(host.code,host.token,{type:'ready'});
  rooms.action(host.code,guest.token,{type:'ready'});
  shield.mp=shield.maxMp;
  const panels=['host','guest'].map(seat=>{
    const events=[];
    const client=new Remote((state,batch)=>events.push(...batch),()=>{});
    return {seat,client,events};
  });
  const deliver=()=>{
    for(const {client,seat} of panels)client.accept(JSON.parse(JSON.stringify(rooms.state(room,seat,client.seq))));
  };
  for(let frame=0;frame<32;frame++){
    rooms.tick(1/30);
    if(frame%3===0)deliver();
  }
  deliver();deliver();
  for(const {events} of panels){
    const own=events.filter(e=>e.id===shield.id);
    const windup=own.find(e=>e.type==='skillWindup');
    const starts=own.filter(e=>e.type==='meleeSkill'&&e.cue==='start');
    const contacts=own.filter(e=>e.type==='meleeSkill'&&e.cue==='contact');
    assert.equal(starts.length,1);
    assert.equal(contacts.length,1);
    assert.equal(own.filter(e=>e.type==='skillRelease').length,1);
    assert.ok(windup.at<starts[0].at&&starts[0].at<contacts[0].at);
  }
  assert.deepEqual(panels[0].events,panels[1].events);
});

test('6-round scoring (R1-4 = 1pt, R5-6 = 2pt), overtime tiebreaker, Round-5 Targeted 5-star Ascension, and consumable persistence',()=>{
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true,seed:404});
  // Place a 4-star plant + a consumable Doom-shroom on plants, and normal zombie on zombies
  const p=b.addUnit('plants','pea',4,4,1);setUnitWorldPos(p,-2.0,0);
  const z=b.addUnit('zombies','normal',1,4,5);setUnitWorldPos(z,2.0,0);
  b.economy.plants=100;
  // Targeted 5-star Ascension is LOCKED before Round 5!
  assert.equal(b.ascendUnit('plants',p.id).ok,false);

  // Simulate Rounds 1-4: Plants win R1 & R2 (+1 each = 2), Zombies win R3 & R4 (+1 each = 2) -> tied 2:2 entering Round 5!
  for(const r of [1,2,3,4]){
    assert.equal(b.round,r);
    b.start();
    if(r<=2)b.units.find(u=>u.team==='zombies').hp=0;
    else b.units.find(u=>u.team==='plants').hp=0;
    step(b,.05);
    assert.equal(b.phase,'settlement');
    assert.equal(b.lastRoundResult.points,1,`Round ${r} win must award 1 point`);
    step(b,AUTOCHESS.settlementDuration+.1);
  }
  assert.equal(b.round,5);
  assert.deepEqual(b.scores,{plants:2,zombies:2});

  // In Round 5 Prep: opponent's previous round formation is exposed as ghosts while current prep is hidden!
  const snapP=b.snapshot('plants');
  assert.ok(snapP.opponentGhosts.length>=1,'Prep snapshot must expose opponent last-round ghosts');
  assert.equal(snapP.units.some(u=>u.team==='zombies'),false,'Prep snapshot must hide opponent live prep lineup');

  // Round 5 unlocks Targeted 5-star Ascension (once per player per match at fixed cost 22)!
  const fourStar=b.units.find(u=>u.team==='plants');
  assert.equal(fourStar.star,4);
  const coinsBefore=b.economy.plants;
  const asc=b.ascendUnit('plants',fourStar.id);
  assert.equal(asc.ok,true);
  assert.equal(fourStar.star,5);
  assert.equal(b.economy.plants,coinsBefore-AUTOCHESS.ascensionCost);
  // Cannot use Targeted 5-star Ascension a second time!
  const another4=b.addUnit('plants','nut',4,2,1);setUnitWorldPos(another4,-1.5,-2.0);
  b.economy.plants=100;
  assert.equal(b.ascendUnit('plants',another4.id).ok,false);

  // Add a consumable Doom-shroom and verify self-consumption removes it on settlement while regular units persist!
  const doom=b.addUnit('plants','classic-doom-shroom',1,6,1);setUnitWorldPos(doom,-1.5,2.0);
  const doomId=doom.id;
  b.start();
  // Simulate Doom-shroom self-consuming during Round 5, Plants win Round 5 (+2 -> 4:2)
  b.hit(doom,doom.hp,{source:doom.id,execute:true,feedback:'doomConsume'});
  b.units.find(u=>u.team==='zombies').hp=0;
  step(b,.05);
  assert.equal(b.lastRoundResult.points,2,'Round 5 win must award 2 points');
  assert.deepEqual(b.scores,{plants:4,zombies:2});
  step(b,AUTOCHESS.settlementDuration+.1);
  assert.equal(b.round,6);
  assert.equal(b.units.some(u=>u.id===doomId),false,'Consumed Doom-shroom must NOT return in Round 6');
  assert.equal(b.units.some(u=>u.id===fourStar.id&&u.star===5),true,'5-star Peashooter persists to Round 6');

  // Zombies win Round 6 (+2 -> tied 4:4!) -> triggers Overtime Round 7!
  b.start();
  for(const u of b.units)if(u.team==='plants')u.hp=0;
  step(b,.05);
  assert.deepEqual(b.scores,{plants:4,zombies:4});
  assert.equal(b.phase,'settlement','Tied after Round 6 must NOT finish — must go to overtime!');
  step(b,AUTOCHESS.settlementDuration+.1);
  assert.equal(b.round,7,'Overtime Round 7 begins when scores are tied after 6 rounds');

  // Plants win Overtime Round 7 via 35s timeout remaining HP ratio (Plants 80% vs Zombies 50%)!
  b.start();
  for(const u of b.units){u.speed=0;u.damage=0;}
  const pUnits=b.units.filter(u=>u.team==='plants'),zUnits=b.units.filter(u=>u.team==='zombies');
  for(const u of pUnits)u.hp=u.maxHp*.8;
  for(const u of zUnits)u.hp=u.maxHp*.5;
  b.phaseTimeLeft=.05;
  step(b,.1);
  assert.equal(b.phase,'finished');
  assert.equal(b.winner,'plants');
  assert.deepEqual(b.scores,{plants:6,zombies:4});
});

test('bench buy, merge, recall, deploy, and sell work seamlessly in prep',()=>{
  const b=new Duel({team:'zombies',ai:false,starter:false,autoChess:true});
  b.economy.zombies=50;
  b.shops.zombies=[{unit:'classic-gargantuar',star:1},{unit:'classic-gargantuar',star:1},{unit:'classic-imp',star:1},{unit:'normal',star:1}];
  // Buy first Gargantuar to bench
  assert.equal(b.buyToBench('zombies',0).ok,true);
  assert.equal(b.bench.zombies.length,1);
  // Buy second identical Gargantuar -> auto-merges into 2-star on bench!
  const m=b.buyToBench('zombies',1);
  assert.equal(m.ok,true);
  assert.equal(m.merged,true);
  assert.equal(b.bench.zombies[0].star,2);
  // Deploy from bench onto zombie half
  const dep=b.deployFromBench('zombies',0,2.2,0);
  assert.equal(dep.ok,true);
  assert.equal(b.bench.zombies.length,0);
  assert.equal(b.units.length,1);
  // Recall back to bench, then sell for gold refund
  assert.equal(b.recallToBench('zombies',dep.id).ok,true);
  assert.equal(b.units.length,0);
  const goldBefore=b.economy.zombies;
  const sold=b.sellBench('zombies',0);
  assert.equal(sold.ok,true);
  assert.ok(b.economy.zombies>goldBefore);
});

test('allies blocking the approach make a walker slide around them instead of freezing in place',()=>{
  const b=new Duel({team:'zombies',ai:false,starter:false,autoChess:true,seed:11});
  const pea=b.addUnit('plants','pea',1,4,1);setUnitWorldPos(pea,-4,0);
  for(const z of [-.45,.45])setUnitWorldPos(b.addUnit('zombies','shield',1,4,3),-.4,z);
  const walker=b.addUnit('zombies','normal',1,4,5);setUnitWorldPos(walker,.2,0);
  const before=euclideanEdgeDistance(walker,pea);
  for(let i=0;i<120;i++)steerAutoUnit2D(b,walker,pea,1/60);
  const progress=before-euclideanEdgeDistance(walker,pea);
  assert.ok(progress>autoMoveSpeed(walker)*2*.4,`walker only closed ${progress.toFixed(2)} in 2s`);
});

test('a skill with no valid native target backs off instead of re-winding every half second',()=>{
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true});
  const torch=b.addUnit('plants','classic-torchwood',1,4,2);
  const zombie=b.addUnit('zombies','normal',1,4,4);
  setUnitWorldPos(torch,-3,0);setUnitWorldPos(zombie,3,0);
  b.start();torch.mp=torch.maxMp;zombie.speed=0;zombie.basicCooldown=1e9;zombie.hp=zombie.maxHp=1e6;
  step(b,5);
  const windups=b.events.filter(e=>e.type==='skillWindup'&&e.id===torch.id).length;
  assert.ok(windups>=2&&windups<=4,`expected backoff, saw ${windups} windups in 5s`);
  assert.ok(b.events.some(e=>e.type==='hit'&&e.source===torch.id&&e.basicAttackId!==undefined),'basic attacks continue while waiting');
});

test('units summoned mid-round do not push the remaining-HP ratio past the starting roster',()=>{
  const b=new Duel({team:'plants',ai:false,starter:false,autoChess:true});
  const pea=b.addUnit('plants','pea',1,4,1);setUnitWorldPos(pea,-3,0);
  const king=b.addUnit('zombies','normal',1,4,5);setUnitWorldPos(king,3,0);
  b.start();
  pea.hp=pea.maxHp/2;
  king.hp=king.maxHp/2;
  const summon=b.addUnit('zombies','normal',1,2,5);setUnitWorldPos(summon,3,-2);
  summon.hp=summon.maxHp=5000;
  settleAutoRound(b,'test');
  assert.equal(b.lastRoundResult.zRatio,50);
  assert.equal(b.lastRoundResult.pRatio,50);
  assert.equal(b.lastRoundResult.winner,'draw');
});

// Places a full-mana caster and a sturdy, passive target at fixed arena points, then runs combat.
function diagonalCast(team,kind,star,from,to,foe,seconds=3){
  const b=new Duel({team,ai:false,starter:false,autoChess:true,soloArena:true,seed:5});
  const u=b.addUnit(team,kind,star,4,2);
  const t=b.addUnit(team==='plants'?'zombies':'plants',foe,1,4,3);
  setUnitWorldPos(u,...from,b.arena);setUnitWorldPos(t,...to,b.arena);
  b.start();
  t.speed=0;t.hp=t.maxHp=1e6;
  u.mp=u.maxMp;
  for(let i=0;i<seconds*60;i++){t.basicCooldown=1e9;b.step(1/60);}
  const released=b.events.some(e=>e.type==='skillRelease'&&e.id===u.id);
  return {b,u,t,released};
}

const released=(c,type)=>c.b.events.some(e=>e.type===type&&e.id===c.u.id);
const windups=c=>c.b.events.filter(e=>e.type==='skillWindup'&&e.id===c.u.id).length;
const hurt=c=>c.t.hp<c.t.maxHp;

test('row-bound skills step into the target row before winding up, then connect',()=>{
  const charger=diagonalCast('zombies','charger',1,[2.5,1.1],[-.5,0],'pea',4);
  assert.ok(charger.released&&hurt(charger),'Charger must charge down the diagonal target row');
  const windup=charger.b.events.find(e=>e.type==='skillWindup'&&e.id===charger.u.id);
  assert.ok(Math.abs(windup.lane-charger.t.lane)<.2,'Charger winds up only once it stands in the target row');
  const giant=diagonalCast('zombies','charger',5,[2.4,.9],[1.1,0],'pea',4);
  assert.ok(giant.released&&hurt(giant),'a 5-star charger pressed against its target still charges through it');
});

test('instant native skills count as a release instead of repeating while mana stays full',()=>{
  const giant=diagonalCast('zombies','classic-gargantuar',1,[1,.6],[0,0],'pea',2);
  assert.ok(giant.released);
  assert.equal(windups(giant),1);
  const pogo=diagonalCast('zombies','classic-pogo-zombie',1,[1.4,1.2],[0,0],'pea');
  assert.ok(released(pogo,'pogoStart'),'the mana skill is the pogo strike, not the vault trait');
  assert.ok(!released(pogo,'almanacPogoLaunch'));
  assert.ok(hurt(pogo));
});

test('stars without an active skill never fill mana or wind up',()=>{
  const paper=diagonalCast('zombies','classic-newspaper',1,[.5,0],[-.3,0],'pea',2);
  assert.equal(paper.u.maxMp,0);
  assert.equal(windups(paper),0);
  for(const [type,star,active] of [['classic-zomboni',3,false],['classic-zomboni',4,true],['mire-zombie',1,false],['mire-zombie',2,true]])
    assert.equal(hasManaSkill({type,star}),active,`${type} ${star}`);
});

test('area skills wait until the target is inside the area they really cover',()=>{
  const far=diagonalCast('plants','classic-cherry-bomb',1,[-3,0],[0,1.2],'normal',1.5);
  assert.equal(windups(far),0,'Cherry Bomb does not wind up on a foe outside its blast');
  const near=diagonalCast('plants','classic-cherry-bomb',1,[-3,0],[-2.2,.7],'normal',2);
  assert.ok(near.released&&hurt(near));
  const mine=diagonalCast('plants','classic-potato-mine',1,[-3,0],[-2.2,.7],'normal',2);
  assert.ok(mine.released&&hurt(mine),'a released Potato Mine blasts the diagonal foe beside it');
  const scaredy=diagonalCast('plants','classic-scaredy-shroom',2,[-3,0],[-2.1,.6],'normal',2);
  assert.ok(scaredy.released);
  assert.equal(windups(scaredy),1);
});

test('ground, mud and delayed lane skills hit a diagonal target',()=>{
  const spike=diagonalCast('plants','classic-spikeweed',1,[-3,0],[-1.8,.9],'normal',2);
  assert.ok(spike.released&&hurt(spike),'spikes erupt on the target row');
  const cactus=diagonalCast('plants','classic-cactus',1,[-3,0],[-.5,1.2],'normal',2);
  assert.ok(cactus.released&&hurt(cactus),'the delayed cactus spike follows the released target');
  const mire=diagonalCast('zombies','mire-zombie',3,[1.5,.4],[.2,-.3],'pea',2);
  assert.ok(mire.released&&mire.b.events.some(e=>e.type==='mireCatch'&&e.id===mire.t.id));
});

test('a lane-bound skill releases on a diagonal target and its hits land',()=>{
  const cabbage=diagonalCast('plants','classic-cabbage-pult',1,[-3,-2],[-.4,0],'normal');
  assert.ok(cabbage.released,'Cabbage-pult must release on a diagonal target');
  assert.ok(cabbage.t.hp<cabbage.t.maxHp);
  const dancer=diagonalCast('zombies','classic-backup-dancer',1,[1.2,.5],[0,0],'pea');
  assert.ok(dancer.released,'Backup dancer must release when a diagonal target is in reach');
});

test('lane shots from a diagonal release bend into the target lane and hit',()=>{
  const {b,u,t,released}=diagonalCast('plants','classic-repeater',1,[-3,-2],[-.4,0],'normal',.6);
  assert.ok(released);
  const shot=b.projectiles.find(s=>s.source===u.id&&s.autoDrift);
  assert.ok(shot,'the released shot is tagged to follow the target');
  for(let i=0;i<60;i++){t.basicCooldown=1e9;u.basicCooldown=1e9;b.step(1/60);}
  assert.ok(t.hp<t.maxHp,'the bent shot must reach the diagonal target');
});

test('a zombie melee skill waits until a large target is inside its real reach',()=>{
  const b=new Duel({team:'zombies',ai:false,starter:false,autoChess:true,soloArena:true,seed:5});
  const shield=b.addUnit('zombies','shield',1,4,3);
  const nut=b.addUnit('plants','nut',1,4,1);
  setUnitWorldPos(shield,-1.14,.54,b.arena);setUnitWorldPos(nut,-3.11,2.1,b.arena);
  b.start();
  nut.hp=nut.maxHp=1e6;nut.basicCooldown=1e9;shield.mp=shield.maxMp;
  for(let i=0;i<180;i++){nut.basicCooldown=1e9;b.step(1/60);}
  const windups=b.events.filter(e=>e.type==='skillWindup'&&e.id===shield.id).length;
  assert.ok(b.events.some(e=>e.type==='skillRelease'&&e.id===shield.id),'shield bash must release on the Wall-nut');
  assert.equal(windups,1,'no rejected windups before the release');
});

test('auto contact only pairs the caster with its chosen target, and only inside the call',()=>{
  const caster={id:1,team:'zombies',hp:10,lane:4.4,x:-1},target={id:2,team:'plants',hp:10,lane:5.8,x:-3};
  const bystander={id:3,team:'zombies',hp:10,lane:4.4,x:-1};
  assert.ok(laneGap(caster,target)>0);
  withAutoContact(caster,target,()=>{
    assert.equal(laneGap(caster,target),0);
    assert.equal(xGap(target,caster),0);
    assert.equal(laneGap({lane:caster.lane,x:caster.x},target),0,'a position record on the caster stands in for it');
    assert.equal(laneGap({source:1,lane:9,x:9},target),0,'a cast record from the caster stands in for it');
    assert.ok(laneGap(bystander,target)>0,'another live unit on the same spot does not');
  });
  assert.ok(laneGap(caster,target)>0);
});
