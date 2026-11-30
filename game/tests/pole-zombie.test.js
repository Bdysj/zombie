import test from 'node:test';
import assert from 'node:assert/strict';
import {POLE_ZOMBIE,RULES,cellX,seededRandom} from '../config.js';
import {Duel} from '../duel.js';
import {SWORD_RELEASE,poleShotPosition,swordThrowPose,swordThrowWrist} from '../pole-zombie-skill.js';
import {statusOf} from '../statuses.js';

const dt=1/120;

function advanceTo(battle,time){
 const steps=Math.ceil((time-battle.time-1e-8)/dt);
 for(let i=0;i<steps;i++)battle.step(dt);
}

function dummy(battle,lane,col,team='plants'){
 const unit=battle.addUnit(team,team==='plants'?'pea':'shield',1,lane,col);
 Object.assign(unit,{damage:0,speed:0,range:0,abilityId:'bite',hp:5000,maxHp:5000});
 return unit;
}

function fixture(star){
 const battle=new Duel({starter:false,ai:false});
 const caster=battle.addUnit('zombies',POLE_ZOMBIE,star,4,5);
 caster.speed=0;
 battle.rng=seededRandom(92);
 battle.start();
 return {battle,caster};
}

test('one-star pole zombie only bites at melee range',()=>{
 const {battle,caster}=fixture(1);
 const far=dummy(battle,4,2),near=dummy(battle,4,4);
 near.x=caster.x-.75;
 battle.step(dt);
 assert.equal(near.hp,near.maxHp-caster.damage);
 assert.equal(far.hp,far.maxHp);
 assert.equal(caster.poleCast,undefined);
 assert.equal(battle.poleShots.length,0);
});

test('two-star throw hits each of the three cells once and embeds for two seconds',()=>{
 const {battle,caster}=fixture(2);
 const targets=[4,3,2].map(col=>dummy(battle,4,col));
 const untouched=[dummy(battle,4,1),dummy(battle,3,4),dummy(battle,4,6)];
 battle.step(dt);
 const cast=caster.poleCast;
 assert.ok(cast.launchAt>battle.time);
 assert.equal(battle.poleShots.length,0);
 advanceTo(battle,cast.launchAt);
 const [shot]=battle.poleShots;
 assert.ok(Math.abs(shot.x-cellX(2))<1e-8);
 assert.equal(caster.poleReadyAt,cast.launchAt+4);
 advanceTo(battle,shot.landAt);
 assert.deepEqual(shot.hitIds,targets.map(unit=>unit.id));
 for(const unit of targets)assert.equal(unit.hp,unit.maxHp-caster.damage);
 for(const unit of untouched)assert.equal(unit.hp,unit.maxHp);
 assert.ok(shot.embedded);
 assert.equal(shot.until-shot.landAt,2);
 advanceTo(battle,shot.until-dt);
 assert.ok(battle.poleShots.includes(shot));
 advanceTo(battle,shot.until);
 assert.equal(battle.poleShots.length,0);
 for(const unit of targets)assert.equal(unit.hp,unit.maxHp-caster.damage);
});

test('three-star pole retraces its path and starts cooldown after grounded recoil',()=>{
 const {battle,caster}=fixture(3);
 const target=dummy(battle,4,3);
 battle.step(dt);
 const cast=caster.poleCast;
 advanceTo(battle,cast.launchAt);
 const [shot]=battle.poleShots;
 for(const t of [0,.25,.5,.75,1]){
  const out=poleShotPosition(shot,shot.start+t*(shot.landAt-shot.start));
  const back=poleShotPosition(shot,shot.catchAt-t*(shot.catchAt-shot.landAt));
  assert.ok(Math.abs(out.x-back.x)<1e-8&&Math.abs(out.y-back.y)<1e-8);
  assert.equal(out.lane,back.lane);
 }
 advanceTo(battle,cast.catchAt);
 assert.ok(caster.poleHeld);
 assert.equal(caster.knockFlight.airborne,false);
 assert.equal(caster.knockFlight.toX,cellX(6));
 assert.equal(battle.poleShots.length,0);
 advanceTo(battle,cast.end);
 assert.equal(caster.col,6);
 assert.equal(caster.poleReadyAt,cast.end+5);
 assert.equal(target.hp,target.maxHp-caster.damage);
 advanceTo(battle,caster.poleReadyAt);
 assert.equal(caster.poleCast.mode,3);
});

test('returning pole is caught in place when the rear cell is occupied',()=>{
 const {battle,caster}=fixture(3);
 dummy(battle,4,4);
 dummy(battle,4,6,'zombies');
 battle.step(dt);
 const cast=caster.poleCast;
 advanceTo(battle,cast.end);
 assert.equal(caster.col,5);
 assert.ok(caster.poleHeld);
 assert.equal(caster.knockFlight,undefined);
});

test('four-star split hits random occupied enemy cells and applies five seconds of bleeding on impact',()=>{
 const {battle,caster}=fixture(4);
 const targets=[dummy(battle,1,1),dummy(battle,3,0),dummy(battle,7,3)];
 const ally=dummy(battle,0,6,'zombies');
 battle.step(dt);
 const cast=caster.poleCast;
 advanceTo(battle,cast.launchAt);
 assert.equal(caster.poleReadyAt,cast.launchAt+5);
 assert.equal(battle.poleShots.length,3);
 assert.ok(battle.poleShots.every(shot=>shot.kind==='split'));
 assert.deepEqual(battle.poleShots.map(({cell})=>cell.lane).sort(),[1,3,7]);
 for(const shot of battle.poleShots){
  const unit=targets.find(target=>target.lane===shot.cell.lane);
  advanceTo(battle,shot.landAt-dt);
  assert.equal(unit.hp,unit.maxHp);
  assert.equal(statusOf(unit,'bleed',battle.time),undefined);
  advanceTo(battle,shot.landAt);
  const bleed=statusOf(unit,'bleed',battle.time);
  assert.equal(bleed.until,battle.time+5);
  assert.ok(Math.abs(unit.hp-(unit.maxHp-caster.damage*1.25))<1e-8);
 }
 assert.equal(ally.hp,ally.maxHp);
});

test('five-star sword rain begins after charge and flight, inflicts heavy damage and ten seconds of bleeding',()=>{
 const {battle,caster}=fixture(5);
 const victim=dummy(battle,7,3);
 battle.step(dt);
 const cast=caster.poleCast;
 assert.equal(cast.launchAt-cast.start,3);
 assert.ok(Math.abs(cast.rainAt-cast.launchAt-3)<1e-8);
 assert.equal(cast.end-cast.rainAt,3);
 assert.equal(swordThrowPose(cast,cast.start).morph,0);
 const midCharge=swordThrowPose(cast,cast.start+1.5);
 assert.ok(midCharge.morph>0&&midCharge.morph<1&&midCharge.draw>.9);
 assert.equal(swordThrowPose(cast,cast.forgedAt).morph,1);
 assert.equal(swordThrowPose(cast,cast.forgedAt).swing,0);
 const midSwing=swordThrowPose(cast,(cast.swingAt+cast.launchAt)/2);
 assert.ok(midSwing.morph===1&&midSwing.swing>0&&midSwing.swing<1);
 advanceTo(battle,cast.launchAt-dt);
 assert.equal(battle.poleShots.length,0);
 advanceTo(battle,cast.launchAt);
 assert.deepEqual(battle.poleShots.map(shot=>shot.kind),['sky']);
 const held=swordThrowWrist({...cast,launched:false},cast.launchAt);
 const follow=swordThrowWrist(cast,cast.launchAt);
 assert.deepEqual(follow,held);
 const sword=poleShotPosition(battle.poleShots[0],cast.launchAt);
 const gripOffset=SWORD_RELEASE.hilt*SWORD_RELEASE.length;
 assert.ok(Math.abs(sword.x-caster.direction*Math.cos(held.angle)*gripOffset-(caster.x+caster.direction*held.reach))<1e-8);
 assert.ok(Math.abs(sword.y-Math.sin(held.angle)*gripOffset-(.08+held.height))<1e-8);
 assert.ok(Math.abs((sword.lane-caster.lane)*RULES.laneGap-SWORD_RELEASE.depth)<1e-8);
 advanceTo(battle,cast.rainAt-dt);
 assert.deepEqual(battle.poleShots.map(shot=>shot.kind),['sky']);
 assert.equal(victim.hp,victim.maxHp);
 advanceTo(battle,cast.rainAt);
 const swords=battle.poleShots;
 assert.equal(swords.length,42);
 assert.ok(swords.every(shot=>shot.kind==='sword'));
 assert.ok(new Set(swords.map(shot=>shot.lean)).size>1);
 assert.ok(new Set(swords.map(shot=>shot.azimuth)).size>1);
 assert.ok(swords.slice(1).every((shot,i)=>shot.start>swords[i].start&&shot.landAt>swords[i].landAt));
 assert.equal(Math.max(...swords.map(shot=>shot.landAt)),cast.end);
 assert.equal(caster.poleReadyAt,cast.end+8);
 const firstHit=Math.min(...swords.filter(shot=>shot.cell.lane===7&&shot.cell.col===3).map(shot=>shot.landAt));
 caster.hp=0;
 advanceTo(battle,firstHit-dt);
 assert.equal(victim.hp,victim.maxHp);
 advanceTo(battle,firstHit);
 assert.ok(Math.abs(victim.hp-(victim.maxHp-caster.damage*2.4))<1e-8);
 assert.equal(statusOf(victim,'bleed',battle.time).until,battle.time+10);
 advanceTo(battle,cast.end);
 assert.ok(battle.poleShots.every(shot=>shot.embedded));
 const last=swords.at(-1);
 assert.ok(last.fadeAt-last.landAt>=1&&last.until-last.fadeAt>=1);
 advanceTo(battle,last.fadeAt);
 assert.ok(battle.poleShots.includes(last));
 advanceTo(battle,last.until);
 assert.equal(battle.poleShots.length,0);
});
