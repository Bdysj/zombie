import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {DOOM_SHROOM,cellX} from '../config.js';
import {DOOM_SKILL_BASE,DOOM_STARS} from '../doom-skill.js';
import {EFFECTS,statusOf} from '../statuses.js';

const STEP=1/120;
const advance=(b,seconds)=>{for(let i=0;i<Math.round(seconds/STEP);i++)b.step(STEP);};
const close=(a,c)=>assert.ok(Math.abs(a-c)<1e-8,`${a} expected ${c}`);
const loss=unit=>unit.maxHp-unit.hp;
const cues=(b,cue)=>b.events.filter(event=>event.type==='doomBurst'&&event.cue===cue);
const stages=(b,cue)=>b.events.filter(event=>event.type==='doomStage'&&event.cue===cue);

function field(star,col=1){
  const battle=new Duel({starter:false,ai:false});
  const doom=battle.addUnit('plants',DOOM_SHROOM,star,4,col);
  battle.start();
  return {battle,doom};
}

function dummy(b,lane,col,team='zombies'){
  const unit=b.addUnit(team,team==='zombies'?'normal':'pea',1,lane,col);
  unit.hp=unit.maxHp=8000;unit.speed=unit.damage=unit.range=0;unit.cooldown=100;
  return unit;
}

test('one-star doom consumes itself, stuns enemies in radius and leaves a deployment-blocking crater',()=>{
  const {battle,doom}=field(1);
  doom.damage=0;
  const near=dummy(battle,5,2),far=dummy(battle,4,3),ally=dummy(battle,4,0,'plants');
  advance(battle,1.19);
  assert.equal(doom.skill.phase,'charge');
  close(loss(near),0);
  advance(battle,.04);
  assert.equal(doom.hp,0);
  assert.ok(!battle.units.includes(doom));
  close(loss(near),DOOM_SKILL_BASE*2);
  close(loss(far)+loss(ally),0);
  const effect=statusOf(near,'stun',battle.time);
  close(effect.until-effect.started,1);
  assert.equal(cues(battle,'center').length,1);
  const definition=DOOM_STARS[0];
  assert.equal(stages(battle,'pulse').length,definition.pulses.length);
  for(const [index,event] of stages(battle,'pulse').entries())
    assert.ok(Math.abs(event.at-STEP-definition.pulses[index])<STEP+1e-8);
  const [crater]=battle.doomCraters;
  assert.deepEqual([crater.lane,crater.col],[4,1]);
  close(crater.until-crater.start,3);
  assert.deepEqual(battle.place('plants',0,4,1),{ok:false,message:'坑洞恢复前无法部署植物'});
  assert.equal(battle.move('plants',ally.id,4,1).ok,true);
  advance(battle,.4);
  close(loss(ally),0);
  assert.equal(statusOf(ally,'poison',battle.time),undefined);
  assert.equal(battle.move('plants',ally.id,4,0).ok,true);
  advance(battle,crater.until-battle.time+.08);
  assert.equal(battle.doomCraters.length,0);
  assert.equal(battle.doomCasts.length,0);
  assert.equal(battle.place('plants',0,4,1).ok,true);
});

test('eight shards retain their schedule after the center consumes the caster, and burn shares the 400% cap',()=>{
  const {battle,doom}=field(2,3),target=dummy(battle,4,4),outside=dummy(battle,7,3),s=DOOM_STARS[1];
  advance(battle,s.consume-.025);
  assert.ok(battle.units.includes(doom));
  close(loss(target),0);
  advance(battle,.05);
  assert.ok(!battle.units.includes(doom));
  assert.equal(battle.doomCasts[0].consumed,true);
  assert.equal(cues(battle,'shard').length,0);
  close(stages(battle,'launch')[0].at-STEP,s.launch);
  close(loss(target),2.4*DOOM_SKILL_BASE);
  const burn=statusOf(target,'burn',battle.time);
  close(burn.until-burn.started,3);
  advance(battle,4);
  const shards=cues(battle,'shard');
  assert.equal(shards.length,8);
  assert.ok(shards.every((item,i)=>i===0||item.at>shards[i-1].at));
  close(loss(target),4*DOOM_SKILL_BASE);
  close(loss(outside),0);
  assert.equal(battle.doomCasts.length,0);
});

test('twelve vents and the core cover only three rows and four columns each way, including burn in 700%',()=>{
  const {battle,doom}=field(3,4),center=dummy(battle,4,4),limit=dummy(battle,5,0),side=dummy(battle,6,4);
  const ally=dummy(battle,3,3,'plants'),s=DOOM_STARS[2];
  advance(battle,s.collapse+.02);
  assert.equal(cues(battle,'vent').length,12);
  assert.ok(battle.units.includes(doom));
  close(loss(center),3*DOOM_SKILL_BASE);
  advance(battle,s.consume-s.collapse+.01);
  assert.ok(!battle.units.includes(doom));
  assert.equal(cues(battle,'core').length,1);
  assert.ok(loss(limit)>0);
  close(loss(side)+loss(ally),0);
  close(statusOf(center,'corrosion',battle.time).defenseReduction,.35);
  advance(battle,4.02);
  close(loss(center),7*DOOM_SKILL_BASE);
  assert.ok(loss(limit)<=7*DOOM_SKILL_BASE+1e-8);
});

test('cataclysm consumes at 4.5 seconds and kills only lethal targets together at 5 seconds',()=>{
  const {battle,doom}=field(4,3),boss=dummy(battle,4,4),fragile=dummy(battle,8,6),ally=dummy(battle,3,3,'plants');
  fragile.hp=fragile.maxHp=500;
  const s=DOOM_STARS[3];
  advance(battle,s.consume+.02);
  assert.ok(!battle.units.includes(doom));
  assert.equal(battle.doomCasts.length,1);
  assert.equal(cues(battle,'meteor').length,12);
  assert.equal(cues(battle,'fault').length,12);
  assert.equal(cues(battle,'cataclysm').length,0);
  close(loss(boss),4*DOOM_SKILL_BASE);
  assert.ok(fragile.hp>0);
  advance(battle,s.verdict-s.consume-.01);
  const [impact]=cues(battle,'cataclysm');
  assert.ok(stages(battle,'collapse')[0].at<cues(battle,'compression')[0].at);
  assert.ok(cues(battle,'compression')[0].at<cues(battle,'fracture')[0].at);
  close(impact.at-cues(battle,'fracture')[0].at,.5);
  assert.equal(fragile.hp,0);
  assert.ok(boss.hp>0);
  assert.equal(battle.events.find(e=>e.type==='death'&&e.id===fragile.id&&e.doomAsh)?.at,impact.at);
  const stun=statusOf(boss,'stun',battle.time);
  close(stun.until-stun.started,3);
  close(statusOf(boss,'corrosion',battle.time).defenseReduction,.60);
  assert.equal(battle.doomCasts.length,1);
  advance(battle,5.08);
  close(loss(boss),12*DOOM_SKILL_BASE);
  close(loss(ally),0);
  assert.equal(battle.doomCasts.length,0);
});

test('time stop suspends charging and an interrupted one-use cast cannot rearm',()=>{
  const {battle,doom}=field(2,3);
  dummy(battle,4,4);
  advance(battle,.31);
  const start=doom.skill.start;
  battle.applyStatus(doom,EFFECTS.timeStop(.75));
  advance(battle,.77);
  close(doom.skill.start-start,.75);
  assert.equal(cues(battle,'center').length,0);
  battle.cancelSkill(doom);
  advance(battle,4);
  assert.equal(battle.doomCasts.length,0);
  assert.ok(battle.units.includes(doom));
  assert.equal(cues(battle,'center').length,0);
  assert.equal(battle.events.filter(event=>event.type==='skillStart'&&event.id===doom.id).length,1);
  assert.equal(stages(battle,'launch').length,0);
});

test('the skill scales with its own base and stays capped with global critical and burn multipliers',()=>{
  const battle=new Duel({starter:false,ai:false,balance:{attackBase:36,directScale:2,criticalRate:100,burnScale:3,statusScale:2}});
  const doom=battle.addUnit('plants',DOOM_SHROOM,4,4,3),target=dummy(battle,4,4);
  doom.damage=0;
  battle.start();
  advance(battle,10.1);
  close(loss(target),12*battle.balance.attackValue(DOOM_SKILL_BASE));
});

test('five-star ignition, flash and wipe are ordered and the full-board crater restores after five seconds',()=>{
  const {battle,doom}=field(5);
  const near=dummy(battle,6,3),far=dummy(battle,8,6),ally=dummy(battle,0,0,'plants');
  advance(battle,2.96);
  assert.equal(doom.skill.phase,'charge');
  assert.equal(battle.doomNuke,null);
  advance(battle,.13);
  assert.equal(doom.skill.phase,'ignite');
  assert.equal(battle.doomNuke,null);
  advance(battle,.3);
  assert.equal(doom.skill.phase,'blast');
  assert.equal(battle.doomNuke.wiped,false);
  assert.equal(battle.units.length,4);
  advance(battle,battle.doomNuke.wipeAt-battle.time+.02);
  assert.equal(battle.doomNuke.wiped,true);
  const ignition=stages(battle,'ignition')[0],flash=battle.events.find(e=>e.type==='doomDetonate');
  const wipe=battle.events.find(e=>e.type==='doomWipe');
  assert.ok(ignition.at<flash.at&&flash.at<wipe.at);
  assert.equal(battle.units.length,0);
  assert.ok([doom,near,far,ally].every(unit=>unit.hp===0));
  assert.equal(battle.doomCraters.length,1);
  const [crater]=battle.doomCraters;
  assert.equal(crater.full,true);
  close(crater.until-crater.start,5);
  assert.equal(battle.place('plants',0,8,2).ok,false);
  advance(battle,crater.until-battle.time+.02);
  assert.equal(battle.doomNuke,null);
  close(stages(battle,'restore')[0].at,crater.until);
  assert.equal(battle.doomCraters.length,0);
  assert.equal(battle.place('plants',0,8,2).ok,true);
});

test('the five-star trial also consumes its host as the full-board crater opens',()=>{
  const battle=new Duel({starter:false,ai:false});
  battle.configureLab({kind:DOOM_SHROOM,star:5});
  advance(battle,3.9);
  assert.equal(battle.demoHost,undefined);
  assert.equal(battle.doomNuke.wiped,true);
  assert.equal(battle.doomCraters[0].full,true);
});
