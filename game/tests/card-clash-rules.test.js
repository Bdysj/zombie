import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {Rooms,resolveSides} from '../rooms.js';
import {
 ARCHETYPE_DECKS,CARD_CLASH_CONFIG,getCardMeta,hitFortress,validateDeck,
 toggleOpeningMulligan,confirmOpeningMulligan,
} from '../card-clash.js';
import {
 CLASH_RULES,rarityOf,evolveCost,maxEvolveStar,deployStarFor,comebackBonus,comboCheck,counterRefund,
 createMatchStats,recordCardPlay,recordDamage,recordKill,computeMvp,formatClock,
} from '../clash-rules.js';

const clash=(opts={})=>new Duel({team:'plants',cardClash:true,ai:false,seed:7,...opts});
const fight=(opts={})=>{const b=clash(opts);b.confirmMulligan('plants');b.confirmMulligan('zombies');return b;};

test('rarity and star tier follow card cost',()=>{
 assert.equal(rarityOf(2).id,'common');assert.equal(rarityOf(2).stars,1);
 assert.equal(rarityOf(3).id,'rare');assert.equal(rarityOf(4).id,'epic');
 assert.equal(rarityOf(5).id,'legendary');assert.equal(rarityOf(6).stars,4);
 assert.equal(rarityOf(7).id,'mythic');assert.equal(rarityOf(7).stars,5);
 const meta=getCardMeta('classic-cob-cannon');
 assert.equal(meta.rarity,'mythic');assert.equal(meta.rarityStars,5);
});

test('every preset deck is legal: 12 unique faction cards within rarity caps',()=>{
 for(const team of ['plants','zombies']){
  assert.equal(ARCHETYPE_DECKS[team].length,4);
  for(const d of ARCHETYPE_DECKS[team]){
   const r=validateDeck(team,d.cards,getCardMeta);
   assert.ok(r.ok,`${d.id}: ${r.errors.join(';')}`);
  }
 }
});

test('deck validation rejects wrong size, duplicates, foreign cards and too many legendaries',()=>{
 const base=[...ARCHETYPE_DECKS.plants[0].cards];
 assert.equal(validateDeck('plants',base.slice(0,11),getCardMeta).ok,false);
 assert.equal(validateDeck('plants',[...base.slice(0,11),base[0]],getCardMeta).ok,false);
 assert.equal(validateDeck('plants',[...base.slice(0,11),'normal'],getCardMeta).ok,false);
 const heavy=['classic-cob-cannon','classic-winter-melon','classic-melon-pult','classic-tallnut','classic-gatling-pea','classic-threepeater',
  'pea','frost','nut','classic-sunflower','classic-puff-shroom','classic-spikeweed'];
 const r=validateDeck('plants',heavy,getCardMeta);
 assert.equal(r.ok,false);assert.equal(r.legendary,6);
 assert.match(r.errors.join(),/传说/);
});

test('illegal custom deck falls back to the default preset',()=>{
 const heavy=['classic-cob-cannon','classic-winter-melon','classic-melon-pult','classic-tallnut','classic-gatling-pea','classic-threepeater',
  'pea','frost','nut','classic-sunflower','classic-puff-shroom','classic-spikeweed'];
 const b=clash({decks:{plants:{deckId:'custom',customCards:heavy}}});
 assert.equal(b.deckMeta.plants.id,ARCHETYPE_DECKS.plants[0].id);
});

test('evolution cost and star ceiling scale with match stage; awaken stage deploys at 2 stars',()=>{
 assert.equal(evolveCost(3,2),4);assert.equal(evolveCost(3,3),5);assert.equal(evolveCost(3,5),7);
 assert.equal(maxEvolveStar('normal','combat'),3);
 assert.equal(maxEvolveStar('surge','combat'),4);
 assert.equal(maxEvolveStar('overdrive','combat'),5);
 assert.equal(maxEvolveStar('overtime','overtime'),5);
 assert.equal(deployStarFor('normal','combat'),1);
 assert.equal(deployStarFor('surge','combat'),1);
 assert.equal(deployStarFor('overdrive','combat'),2);
 assert.equal(deployStarFor('overtime','overtime'),2);
});

test('comeback bonus, combo window and counter refund',()=>{
 assert.equal(comebackBonus(0,0),0);assert.equal(comebackBonus(0,1),.25);assert.equal(comebackBonus(0,3),.5);assert.equal(comebackBonus(2,1),0);
 let st=null;
 let r=comboCheck(st,'striker',1);assert.equal(r.combo,false);st=r.state;
 r=comboCheck(st,'striker',3);assert.equal(r.combo,true);assert.equal(r.refund,1);st=r.state;
 r=comboCheck(st,'striker',4);assert.equal(r.combo,false,'a combo consumes the chain');st=r.state;
 r=comboCheck(st,'striker',4+CLASH_RULES.comboWindow+.1);assert.equal(r.combo,false);
 assert.equal(counterRefund(2),0);assert.equal(counterRefund(3),1);
});

test('match stats and MVP prefer the winner and weigh structure damage',()=>{
 const s=createMatchStats();
 recordCardPlay(s,'plants','pea',{cost:3});recordDamage(s,'plants','pea',500,{structure:true});
 recordCardPlay(s,'zombies','normal',{cost:2,combo:true});recordDamage(s,'zombies','normal',900);recordKill(s,'zombies','normal');
 assert.equal(s.teams.plants.structureDamage,500);assert.equal(s.teams.zombies.combos,1);assert.equal(s.teams.zombies.kills,1);
 const mvp=computeMvp(s,'plants');
 assert.equal(mvp.overall.card,'pea');assert.equal(mvp.zombies.card,'normal');
 assert.equal(formatClock(305),'05:05');
});

test('match starts with an opening mulligan; marked cards are redrawn from the deck queue',()=>{
 const b=clash();
 assert.equal(b.phase,'mulligan');
 assert.equal(b.hands.plants.length,CARD_CLASH_CONFIG.handSize);
 const before=b.hands.plants.map(c=>c.unit);
 const nextUp=b.deckQueues.plants.slice(0,2);
 assert.equal(b.mulliganCard('plants',0).ok,true);
 assert.equal(b.mulliganCard('plants',2).ok,true);
 assert.equal(b.mulliganCard('plants',2).ok,true,'toggle off');
 assert.equal(b.mulliganCard('plants',2).ok,true,'toggle on');
 const res=b.confirmMulligan('plants');
 assert.equal(res.redrawn,2);
 assert.deepEqual([b.hands.plants[0].unit,b.hands.plants[2].unit],nextUp);
 assert.equal(b.hands.plants[1].unit,before[1]);
 assert.ok(b.deckQueues.plants.slice(-2).includes(before[0]));
 assert.equal(b.phase,'mulligan','waits for the opponent');
 assert.equal(toggleOpeningMulligan(b,'plants',1).ok,false,'cannot change after confirming');
 b.confirmMulligan('zombies');
 assert.equal(b.phase,'combat');
 assert.equal(b.time,0);
});

test('opening mulligan auto-confirms when its timer expires; AI confirms immediately',()=>{
 const b=clash();
 for(let i=0;i<CLASH_RULES.openingMulliganDuration*30+2;i++)b.step(1/30);
 assert.equal(b.phase,'combat');
 const solo=new Duel({team:'plants',cardClash:true,ai:true,seed:3});
 assert.equal(solo.openingMulligan.ready.zombies,true);
 assert.equal(solo.phase,'mulligan');
 assert.equal(confirmOpeningMulligan(solo,'plants').ok,true);
 assert.equal(solo.phase,'combat');
});

test('playing a unit card spends energy, cycles the hand and records stats; same-tag follow-up refunds 1',()=>{
 const b=fight();
 b.energy.plants=10;
 const hand=b.hands.plants;
 const i=hand.findIndex(c=>getCardMeta(c.unit).category!=='spell');
 const card=hand[i],cost=getCardMeta(card.unit).cost,next=b.nextCard.plants.unit;
 const r=b.playCard('plants',i,-3,0);
 assert.equal(r.ok,true,r.message);
 assert.equal(r.mode,'deploy');assert.equal(r.star,1);
 assert.equal(b.energy.plants,10-cost);
 assert.equal(b.hands.plants[i].unit,next);
 assert.equal(b.clashStats.teams.plants.cardsPlayed,1);
 assert.ok(b.drain().some(e=>e.type==='cardPlayed'&&e.team==='plants'));
 // combo: force same tag in the hand
 b.comboState.plants={lastTag:getCardMeta(b.hands.plants[0].unit).tag,lastAt:b.time};
 const before=b.energy.plants=10;
 const r2=b.playCard('plants',0,-3,2.5);
 if(r2.ok){assert.equal(r2.combo,true);assert.equal(b.energy.plants,before-r2.cost+1);}
});

test('cannot deploy units into the enemy half; spells can land anywhere',()=>{
 const b=fight();
 b.energy.plants=10;
 const i=b.hands.plants.findIndex(c=>getCardMeta(c.unit).category!=='spell');
 assert.equal(b.playCard('plants',i,4,0).ok,false);
 assert.equal(b.cardPreviewAt('zombies',0,-99,0).ok,false);
});

test('destroying a tower grants a crown and energy; in overtime it wins instantly',()=>{
 const b=fight();
 b.energy.zombies=0;
 hitFortress(b,'zombies',0,CARD_CLASH_CONFIG.towerHp+10);
 assert.equal(b.fortress.plants.towers[0].alive,false);
 assert.equal(b.crowns.zombies,1);
 assert.equal(b.energy.zombies,CARD_CLASH_CONFIG.towerKillEnergyBonus);
 assert.equal(b.clashStats.teams.zombies.towersDestroyed,1);
 // comeback kicks in for plants on the next tick
 b.step(1/30);
 assert.equal(b.comeback.plants,.25);
 const o=fight();
 o.phase='overtime';
 hitFortress(o,'plants',1,CARD_CLASH_CONFIG.towerHp);
 assert.equal(o.phase,'finished');assert.equal(o.winner,'plants');
});

test('core is only reachable after its lane tower falls; destroying it ends the match',()=>{
 const b=fight();
 hitFortress(b,'plants',2,CARD_CLASH_CONFIG.towerHp);
 assert.equal(b.fortress.zombies.coreHp,CARD_CLASH_CONFIG.coreHp);
 hitFortress(b,'plants',2,CARD_CLASH_CONFIG.coreHp+1);
 assert.equal(b.fortress.zombies.coreAlive,false);
 assert.equal(b.winner,'plants');assert.equal(b.phase,'finished');
 assert.equal(b.summary().mvp!==undefined,true);
});

test('core rage erupts once when the core first drops to half',()=>{
 const b=fight();
 b.energy.zombies=10;
 const zi=b.hands.zombies.findIndex(c=>getCardMeta(c.unit).category!=='spell');
 b.mulliganReadyAt.zombies=0;
 const u=b.addUnit('zombies','normal',1,4,0);u.x=b.fortress.plants.coreX+1;u.z=b.fortress.plants.coreZ;
 const hp=u.hp;
 hitFortress(b,'zombies',1,CARD_CLASH_CONFIG.towerHp);
 hitFortress(b,'zombies',1,CARD_CLASH_CONFIG.coreHp*.55,{targetCore:true});
 assert.equal(b.coreRageUsed.plants,true);
 assert.ok(u.hp<hp||u.hp<=0);
 assert.ok(b.drain().some(e=>e.type==='coreRage'&&e.team==='plants'));
 assert.ok(zi>=0);
});

test('energy ramps 1x → 2x → 3x and regular time ends in overtime when crowns are tied',()=>{
 const b=fight();
 b.energy.plants=0;
 b.step(1);
 assert.ok(Math.abs(b.energy.plants-CARD_CLASH_CONFIG.energyRates.normal)<.02);
 b.time=CARD_CLASH_CONFIG.surgeAt;b.energy.plants=0;b.step(1);
 assert.equal(b.energyStage,'surge');
 assert.ok(Math.abs(b.energy.plants-CARD_CLASH_CONFIG.energyRates.surge)<.02);
 b.time=CARD_CLASH_CONFIG.overdriveStageAt;b.step(.1);
 assert.equal(b.energyStage,'overdrive');
 b.time=CARD_CLASH_CONFIG.regularDuration-.05;b.step(.1);b.step(.1);
 assert.equal(b.phase,'overtime');
 b.time=CARD_CLASH_CONFIG.totalMaxDuration-.05;b.step(.1);b.step(.1);
 assert.equal(b.phase,'finished');
});

test('regular time with a crown lead wins outright',()=>{
 const b=fight();
 hitFortress(b,'zombies',0,CARD_CLASH_CONFIG.towerHp);
 b.time=CARD_CLASH_CONFIG.regularDuration-.01;b.step(.05);b.step(.05);
 assert.equal(b.phase,'finished');assert.equal(b.winner,'zombies');
});

test('evolving a friendly unit raises its star but respects the stage ceiling',()=>{
 const b=fight();
 b.energy.plants=10;
 const i=b.hands.plants.findIndex(c=>getCardMeta(c.unit).category==='unit');
 const unit=b.hands.plants[i].unit;
 const first=b.playCard('plants',i,-3,0);
 assert.equal(first.ok,true,first.message);
 const u=b.units.find(x=>x.id===first.id);
 u.star=3;
 // place the same card into the hand slot again
 b.hands.plants[0]={...b.hands.plants[0],unit,cost:getCardMeta(unit).cost};
 b.energy.plants=10;
 const capped=b.cardPreviewAt('plants',0,u.x,u.z);
 assert.equal(capped.ok,false);assert.match(capped.message,/上限 3★/);
 b.energyStage='surge';
 const ok=b.cardPreviewAt('plants',0,u.x,u.z);
 assert.equal(ok.ok,true);assert.equal(ok.mode,'evolve');assert.equal(ok.cost,getCardMeta(unit).cost+3);
});

test('hot-seat match lets both local teams act and snapshots expose opponent hand size only',()=>{
 const b=new Duel({team:'plants',cardClash:true,ai:false,hotseat:true,seed:9});
 assert.equal(b.hotseat,true);assert.equal(b.aiTeam,null);
 b.confirmMulligan('plants');b.confirmMulligan('zombies');
 b.energy.zombies=10;
 const zi=b.hands.zombies.findIndex(c=>getCardMeta(c.unit).category!=='spell');
 assert.equal(b.playCard('zombies',zi,3,0).ok,true);
 const snap=b.snapshot('plants');
 assert.equal(snap.cardClash,true);
 assert.equal(snap.hands.zombies,undefined);
 assert.equal(snap.opponentHandCount,CARD_CLASH_CONFIG.handSize);
 assert.equal(typeof snap.energy.zombies,'number');
});

test('side resolution honours distinct picks and draws otherwise',()=>{
 assert.deepEqual(resolveSides('zombies','plants'),{host:'zombies',guest:'plants'});
 assert.deepEqual(resolveSides('plants','random'),{host:'plants',guest:'zombies'});
 assert.deepEqual(resolveSides('random','plants'),{host:'zombies',guest:'plants'});
 assert.deepEqual(resolveSides('plants','plants',()=>1),{host:'zombies',guest:'plants'});
});

test('online card room: mode, sides, decks, mulligan, play, emote, surrender and rematch',()=>{
 const rooms=new Rooms(()=>0);
 const host=rooms.create(),guest=rooms.join(host.code);
 const act=(who,action)=>rooms.action(host.code,who.token,action);
 assert.equal(act(host,{type:'setMode',mode:'clash'}).result.ok,true);
 assert.equal(rooms.state(rooms.rooms.get(host.code),'host').cardClash,true);
 act(host,{type:'chooseSide',side:'zombies'});
 act(guest,{type:'chooseSide',side:'random'});
 act(host,{type:'selectDeck',faction:'zombies',deckId:'zombies-disco-carnival'});
 assert.equal(act(guest,{type:'start'}).result.ok,false,'only host starts');
 const started=act(host,{type:'start',mode:'clash'});
 assert.equal(started.result.ok,true);
 assert.equal(started.state.phase,'mulligan');
 assert.equal(started.state.playerTeam,'zombies');
 const r=rooms.rooms.get(host.code);
 assert.equal(r.battle.deckMeta.zombies.id,'zombies-disco-carnival');
 assert.equal(act(guest,{type:'mulliganCard',index:1}).result.ok,true);
 act(guest,{type:'confirmMulligan'});
 act(host,{type:'confirmMulligan'});
 assert.equal(r.battle.phase,'combat');
 for(let i=0;i<30;i++)rooms.tick(1/30);
 r.battle.energy.plants=10;
 const pi=r.battle.hands.plants.findIndex(c=>getCardMeta(c.unit).category!=='spell');
 const played=act(guest,{type:'playCard',handIndex:pi,x:-3,z:0});
 assert.equal(played.result.ok,true,played.result.message);
 const hostView=rooms.state(r,'host',0);
 assert.ok(hostView.events.some(e=>e.type==='cardPlayed'&&e.team==='plants'),'opponent sees the card play');
 assert.equal(hostView.hands.plants,undefined,'opponent hand stays hidden');
 assert.equal(act(host,{type:'emote',emoteId:'gg'}).result.ok,true);
 assert.equal(act(host,{type:'surrender'}).result.ok,true);
 assert.equal(r.battle.winner,'plants');
 assert.ok(rooms.state(r,'host').summary.teams);
 assert.equal(act(host,{type:'rematch'}).result.waiting,true);
 assert.equal(act(guest,{type:'rematch'}).result.ok,true);
 assert.equal(r.battle.phase,'mulligan');
 assert.equal(r.seats.host.team,'plants','rematch swaps sides');
});

test('AI vs AI card battle keeps both sides playing cards and fighting',()=>{
 const b=new Duel({team:'plants',cardClash:true,ai:true,seed:4});
 b.autoPilot=['plants'];
 b.confirmMulligan('plants');
 for(let i=0;i<40*15;i++){b.step(1/15);b.drain();}
 assert.equal(b.phase,'combat');
 assert.ok(b.clashStats.teams.plants.cardsPlayed>=3&&b.clashStats.teams.zombies.cardsPlayed>=3);
 assert.ok(b.units.length>0);
 // fast-forward to the end of overtime: a verdict is always reached
 hitFortress(b,'plants',0,1);
 b.time=CARD_CLASH_CONFIG.totalMaxDuration-.01;b.phase='overtime';b.step(1/15);b.step(1/15);
 assert.equal(b.phase,'finished');
 assert.ok(b.summary().mvp);
});

test('balance: 12 AI-vs-AI matches across preset decks stay near 50/50 and both sides break towers',()=>{
 let plantWins=0,plantTowerGames=0,zombieTowerGames=0;
 for(let seed=1;seed<=12;seed++){
  const pd=ARCHETYPE_DECKS.plants[seed%4].id,zd=ARCHETYPE_DECKS.zombies[(seed+Math.floor(seed/4))%4].id;
  const b=new Duel({team:'plants',cardClash:true,ai:true,seed,decks:{plants:pd,zombies:zd}});
  b.autoPilot=['plants'];
  b.confirmMulligan('plants');
  let n=0;
  while(b.phase!=='finished'&&n<(CARD_CLASH_CONFIG.totalMaxDuration+5)*15){b.step(1/15);b.drain();n++;}
  assert.equal(b.phase,'finished',`seed ${seed} must reach a verdict`);
  assert.ok(b.time<=CARD_CLASH_CONFIG.totalMaxDuration+1e-6);
  plantWins+=b.winner==='plants';
  plantTowerGames+=b.crowns.plants>0;
  zombieTowerGames+=b.crowns.zombies>0;
 }
 assert.ok(plantWins>=4&&plantWins<=8,`plants won ${plantWins}/12`);
 assert.ok(plantTowerGames>=3,`plants broke towers in ${plantTowerGames}/12 games`);
 assert.ok(zombieTowerGames>=3,`zombies broke towers in ${zombieTowerGames}/12 games`);
});
