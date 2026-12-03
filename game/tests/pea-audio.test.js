import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {ProjectileAudio} from '../projectile-audio.js';

test('each plant uses its own unique launch cue while the firework keeps its dedicated jet',()=>{
  const audio=Object.create(ProjectileAudio.prototype),cues=[];
  audio.play=cue=>cues.push(cue);
  const ice={kind:'frost',mode:'bolt',mouthUntil:.24};
  audio.event({...ice,type:'fire'});
  assert.deepEqual(cues,[]);
  audio.event({...ice,type:'mouthRelease'});
  audio.event({type:'mouthRelease',kind:'bloom',mode:'firework'});
  audio.event({type:'fire',kind:'classic-cabbage-pult',mode:'almanacArc'});
  audio.event({type:'plantSkillMuzzle',kind:'classic-puff-shroom'});
  audio.event({type:'threepeaterMuzzle',head:-1});
  audio.event({type:'threepeaterMuzzle',head:0});
  audio.event({type:'frostExhale'});
  audio.event({type:'chompAcidLaunch',star:3});
  audio.event({type:'cobLaunch',star:5});
  assert.deepEqual(cues,['char:frost:attack','char:classic-cabbage-pult:attack','char:classic-puff-shroom:attack','char:classic-threepeater:attack','jet','jet','heavyDischarge']);
});

function trial(star,options={}){
  const battle=new Duel({training:true,starter:false,ai:false});
  battle.configureLab({kind:'pea',star,...options});
  return battle;
}

function advance(battle,seconds){
  for(let i=0;i<Math.ceil(seconds*60);i++)battle.step(1/60);
  return battle.drain();
}

test('straight pea attacks release from the mouth and sound on the same step as their actual hit',()=>{
  for(const star of [1,2,3,4]){
    const battle=trial(star);
    const events=advance(battle,1);
    const windup=events.find(e=>e.type==='attack');
    const release=events.find(e=>e.type==='mouthRelease');
    const contact=events.find(e=>e.type==='projectileContact');
    const hit=events.find(e=>e.type==='hit');
    assert.ok(windup.at<release.at&&release.at<contact.at);
    assert.equal(release.mode,'bolt');
    assert.equal(contact.id,release.id);
    assert.equal(contact.at,hit.at);
    assert.equal(contact.lane,hit.lane);
    assert.equal(contact.surface,'body');
  }
});

test('a missed or cancelled straight pea cannot produce a contact cue',()=>{
  const missed=trial(1);
  missed.demoHost.offenseReadyAt=Infinity;
  missed.rollBasicHit=()=>false;
  const missEvents=advance(missed,1.2);
  assert.ok(missEvents.some(e=>e.type==='mouthRelease'));
  assert.ok(!missEvents.some(e=>e.type==='projectileContact'));

  const cancelled=trial(1);
  advance(cancelled,.1);
  cancelled.demoHost.hp=0;
  const cancelEvents=advance(cancelled,1);
  assert.ok(!cancelEvents.some(e=>e.type==='mouthRelease'||e.type==='projectileContact'));
});

test('armor and capture produce one contact cue per pea without waiting for body damage',()=>{
  const shielded=trial(1);
  shielded.zombies.find(z=>z.lane===4).shield=100;
  const shieldEvents=advance(shielded,1);
  const contact=shieldEvents.find(e=>e.type==='projectileContact');
  assert.equal(contact.surface,'armor');
  assert.equal(contact.at,shieldEvents.find(e=>e.type==='shieldBlock').at);

  const capture=trial(3,{kind:'shield',catalog:'zombies'});
  const captureEvents=advance(capture,2.2);
  const absorb=captureEvents.find(e=>e.type==='meleeSkill'&&e.cue==='absorb');
  assert.equal(captureEvents.filter(e=>e.type==='projectileContact'&&e.at===absorb.at&&e.surface==='armor').length,1);
  assert.ok(!captureEvents.some(e=>e.type==='hit'&&e.id===absorb.id&&e.at===absorb.at));
});

test('the fifth star reports twenty radial waves and holds damage for the verdict',()=>{
  const battle=trial(5),events=advance(battle,2.9);
  const launches=events.filter(e=>e.type==='radialPulse'&&e.released);
  assert.equal(launches.length,20);
  assert.equal(new Set(launches.map(e=>e.at)).size,20);
  assert.ok(launches.every(e=>e.count===24));
  assert.equal(events.filter(e=>e.type==='hit'||e.type==='death').length,0);
  const end=advance(battle,3.7),verdict=end.find(e=>e.type==='plantOffenseVerdict');
  assert.ok(verdict);
  assert.equal(end.filter(e=>e.type==='death'&&e.at===verdict.at).length,10);
  assert.equal(end.filter(e=>e.type==='skillEnd'&&e.kind==='pea').length,1);
});
