import test from 'node:test';
import assert from 'node:assert/strict';
import {NEWSPAPER_ZOMBIE,cellX} from '../config.js';
import {Duel} from '../duel.js';
import {NEWSPAPER_BLACKOUT,newspaperDarkness,paperPosition} from '../newspaper-zombie-skill.js';
import {statusOf} from '../statuses.js';

const dt=1/120;
function advanceTo(battle,time){
 const steps=Math.ceil((time-battle.time-1e-8)/dt);
 for(let i=0;i<steps;i++)battle.step(dt);
}
function dummy(battle,team,lane,col){
 const unit=battle.addUnit(team,team==='plants'?'pea':'shield',1,lane,col);
 Object.assign(unit,{damage:0,speed:0,range:0,abilityId:'bite',hp:5000,maxHp:5000});
 return unit;
}
function fixture(star){
 const battle=new Duel({starter:false,ai:false});
 const caster=battle.addUnit('zombies',NEWSPAPER_ZOMBIE,star,4,5);
 const target=dummy(battle,'plants',4,4);
 target.x=caster.x-.75;
 caster.speed=0;
 battle.start();
 return {battle,caster,target};
}

test('two-star newspaper bite adds a short stun to the normal hit',()=>{
 for(const star of [1,2]){
  const {battle,caster,target}=fixture(star);
  battle.step(dt);
  assert.equal(target.hp,target.maxHp-caster.damage);
  const stun=statusOf(target,'stun',battle.time);
  if(star===1)assert.equal(stun,undefined);
  else{
   assert.equal(stun.until,battle.time+.6);
   assert.equal(battle.canAttack(target),false);
  }
 }
});

test('torn newspaper activates frenzy, bleeding attacks and an eight-second cooldown',()=>{
 const {battle,caster,target}=fixture(3);
 battle.step(dt);
 const tear=caster.newsTear;
 assert.ok(tear);
 assert.equal(battle.canMove(caster),false);
 assert.equal(target.hp,target.maxHp);
 advanceTo(battle,tear.end);
 const frenzy=statusOf(caster,'frenzy',battle.time),bleed=statusOf(target,'bleed',battle.time);
 assert.equal(frenzy.until,battle.time+5);
 assert.equal(frenzy.attackBonus,caster.damage*.6);
 assert.equal(bleed.until,battle.time+5);
 assert.ok(Math.abs(bleed.damagePerSecond-battle.damage(caster)*.2)<1e-8);
 assert.equal(caster.newsReadyAt,battle.time+8);
 target.x=cellX(2);
 advanceTo(battle,frenzy.until+dt);
 assert.equal(statusOf(caster,'frenzy',battle.time),undefined);
 assert.equal(statusOf(target,'bleed',battle.time),undefined);
});

test('wind moves papers to their actual landing point and extra papers leave a five-second hat intact',()=>{
 const {battle,caster,target}=fixture(4);
 target.x=cellX(2);
 battle.rng=()=>.4;
 battle.step(dt);
 assert.equal(battle.newsSheets.length,24);
 const sheet=battle.newsSheets[0];
 assert.notEqual(paperPosition(sheet,sheet.start).x,target.x);
 assert.equal(paperPosition(sheet,sheet.landAt).x,target.x);
 advanceTo(battle,sheet.landAt);
 const hat=target.newsHat;
 assert.ok(hat);
 assert.equal(hat.until,battle.time+5);
 assert.equal(statusOf(target,'blind',battle.time).until,hat.until);
 battle.newsSheets.push({...sheet,id:999,start:battle.time,landAt:battle.time+.2});
 advanceTo(battle,battle.time+.4);
 assert.equal(target.newsHat,hat);
 assert.equal(battle.events.filter(event=>event.type==='newsHat'&&event.id===target.id).length,1);
 advanceTo(battle,hat.until+dt);
 assert.equal(target.newsHat,undefined);
 assert.equal(statusOf(target,'blind',battle.time),undefined);
});

test('a paper misses a target that leaves its landing point',()=>{
 const {battle,target}=fixture(4);
 battle.rng=()=>.4;
 battle.step(dt);
 target.x=cellX(6);
 target.lane=7;
 advanceTo(battle,3.5);
 assert.equal(battle.newsSheets.length,0);
 assert.equal(target.newsHat,undefined);
 assert.equal(statusOf(target,'blind',battle.time),undefined);
});

test('giant paper blinds both sides, clears the board in darkness and waits through the fade before cooldown',()=>{
 const {battle,caster,target}=fixture(5);
 const ally=dummy(battle,'zombies',0,6);
 const far=dummy(battle,'plants',8,0);
 battle.time=480;
 battle.step(dt);
 const scene=battle.newsBlackout;
 assert.ok(scene);
 assert.equal(caster.newsReadyAt,scene.endAt+NEWSPAPER_BLACKOUT.cooldown);
 assert.equal(newspaperDarkness(scene,scene.landAt-dt),0);
 advanceTo(battle,scene.landAt+dt);
 assert.ok([caster,ally,target,far].every(unit=>statusOf(unit,'blind',battle.time)));
 assert.equal(newspaperDarkness(scene,scene.landAt+1.5),.5);
 assert.equal(newspaperDarkness(scene,scene.darkAt+1),1);
 advanceTo(battle,scene.revealAt-dt);
 assert.equal(battle.units.length,4);
 battle.step(dt);
 assert.deepEqual(battle.units,[caster]);
 assert.equal(battle.events.filter(event=>event.vanished).length,3);
 assert.equal(newspaperDarkness(scene,scene.revealAt+1),.5);
 advanceTo(battle,scene.endAt-dt);
 assert.equal(battle.phase,'combat');
 battle.step(dt);
 assert.equal(battle.newsBlackout,null);
 assert.equal(statusOf(caster,'blind',battle.time),undefined);
 assert.equal(battle.winner,'zombies');
});

test('the newspaper demo leaves the board cleared when the screen has recovered',()=>{
 const battle=new Duel({training:true,starter:false,ai:false});
 battle.configureLab({kind:NEWSPAPER_ZOMBIE,star:5,catalog:'zombies'});
 battle.step(dt);
 const {endAt}=battle.newsBlackout;
 advanceTo(battle,endAt+.5);
 assert.equal(battle.units.length,1);
 assert.equal(battle.newsBlackout,null);
});
