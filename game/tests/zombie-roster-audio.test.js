import assert from 'node:assert/strict';
import test from 'node:test';
import {Duel} from '../duel.js';
import {EFFECTS} from '../statuses.js';
import {Remote} from '../remote.js';
import {Rooms} from '../rooms.js';
import {CATAPULT,FINAL_ROSTER,LADDER,MECH,PINK,ROSTER_HOLD,ROSTER_VERDICT,inRosterHold} from '../final-roster-cards.js';
import {rosterProjectileCue,rosterSound} from '../zombie-roster-cues.js';
import {ZombieRosterAudio} from '../zombie-roster-audio.js';
import {frameTrial,frameLanes,frameDt as dt} from './fixtures/zombie-frame-fixture.js';

const near=(a,b)=>Math.abs(a-b)<1e-7;
const param=()=>({value:0,setTargetAtTime(){},linearRampToValueAtTime(){}});
const node=(properties={})=>({...properties,connect(to){return to;}});

function listening(){
 const audio={currentTime:0,sampleRate:12000,state:'running',
  createGain:()=>node({gain:param()}),createStereoPanner:()=>node({pan:param()}),
  createDynamicsCompressor:()=>node(Object.fromEntries(['threshold','knee','ratio','attack','release'].map(key=>[key,param()]))),
  createBuffer(_channels,frames,rate){
   const samples=new Float32Array(frames);
   return {duration:frames/rate,getChannelData:()=>samples};
  },
  createBufferSource:()=>node({playbackRate:param(),
   start(at,offset){assert.ok(Number.isFinite(this.playbackRate.value)&&this.playbackRate.value>0);assert.ok(offset<this.buffer.duration);},
   stop(at){this.stopped=at;}}),
 };
 const player=new ZombieRosterAudio(audio,node()),played=[];
 const play=player.play.bind(player);
 player.play=(cue,event,mirrored,options)=>{
  assert.ok(player.cues[cue],`missing sound ${cue}`);
  const voice=play(cue,event,mirrored,options);
  if(voice)played.push({cue,event,at:audio.currentTime,voice});
  return voice;
 };
 const hear=(battle,events,quality='full',paused=false)=>{
  audio.currentTime=battle.time;
  player.update(battle,events,battle.playerTeam==='plants',quality,paused);
 };
 return {player,played,hear};
}

const step=(battle,listener,events,quality)=>{
 battle.step(dt);
 const frame=battle.drain();
 events.push(...frame);
 listener.hear(battle,frame,quality);
 return frame;
};

for(const quality of ['full','light','still'])test(`${quality}: all 30 demonstrations keep their action and settlement cues on all board edges`,()=>{
 const listener=listening();
 for(const [kind,ranks] of Object.entries(FINAL_ROSTER))for(const [index,spec] of ranks.entries())for(const lane of frameLanes){
  const star=index+1,events=[],{battle}=frameTrial(kind,star,lane);
  const label=`${kind} ${star}★ lane ${lane}`;
  listener.played.length=0;
  listener.player.clear();
  const pausedFrames=[];
  for(let end=spec.duration+.16;battle.time<end;){
   step(battle,listener,events,quality);
   if(star===5){
    const start=events.find(e=>e.type==='rosterStart');
    if(start&&inRosterHold(spec,battle.time-start.at+1e-7)){
     pausedFrames.push(battle.time);
     assert.equal(listener.player.casts.get(start.castId).holding,true,label);
     assert.ok(!listener.player.voices.some(v=>v.group===start.castId),label);
    }
   }
  }
  const played=listener.played,start=events.find(e=>e.type==='rosterStart'),book=rosterSound[kind];
  assert.ok(start,label);
  assert.equal(played.filter(p=>p.event.type==='rosterStart'&&p.cue===book.start[index]).length,1,label);
  if(star<5){
   const touches=events.filter(e=>e.type==='rosterContact');
   assert.ok(touches.length,label);
   for(const e of touches.filter((touch,i)=>touches.findIndex(t=>t.index===touch.index)===i))
    assert.ok(played.some(p=>p.event.type==='rosterContact'&&p.event.index===e.index&&near(p.at,e.at)),label);
   for(const e of events.filter(e=>e.type==='rosterLaunch'&&!e.bounce&&(e.parentIndex===undefined||e.rig===0))){
    assert.ok(played.some(p=>p.cue===rosterProjectileCue[e.cue][0]&&p.event.index===e.index&&near(p.at,e.at)),label);
   }
   continue;
  }
  const verdict=events.find(e=>e.type===ROSTER_VERDICT);
  const finisher=played.filter(p=>p.cue===book.verdict);
  const shards=played.filter(p=>p.cue===book.shard&&p.event.type===ROSTER_VERDICT);
  const deaths=events.filter(e=>e.type==='plantDeath'&&verdict.targets.some(t=>t.id===e.id));
  assert.equal(pausedFrames.length,Math.round(ROSTER_HOLD/dt),label);
  assert.ok(!played.some(p=>inRosterHold(spec,p.at-start.at+1e-7)),label);
  assert.equal(finisher.length,1,label);
  assert.ok(near(verdict.at-start.at,spec.verdict),label);
  assert.equal(deaths.length,verdict.targets.length,label);
  assert.ok(deaths.every(e=>near(e.at,finisher[0].at)),label);
  assert.equal(shards.length,Math.min(verdict.targets.length,{full:3,light:2,still:1}[quality]),label);
  assert.ok(shards.every(p=>near(p.at,finisher[0].at)),label);
  if(spec.impact){
   const prop=played.filter(p=>p.event.type==='rosterGroundHit');
   assert.equal(prop.length,1,label);
   assert.ok(prop[0].at<finisher[0].at,label);
  }
 }
 assert.ok([...listener.player.buffers.values()].every(buffer=>buffer.getChannelData(0).some(sample=>Math.abs(sample)>.001)));
});

function place(battle,team,kind,star,lane,col){
 return Object.assign(battle.addUnit(team,kind,star,lane,col),{speed:0,hp:10000,maxHp:10000,cooldown:40});
}

test('all 30 cards play their own impact and launch palette in a live fight',()=>{
 const listener=listening();
 for(const [kind,ranks] of Object.entries(FINAL_ROSTER))for(const [index,spec] of ranks.entries()){
  const battle=new Duel({team:'zombies',starter:false,ai:false}),events=[];
  place(battle,'zombies',kind,index+1,4,6);
  place(battle,'plants','pea',1,4,5);
  place(battle,'plants','pea',1,4,2);
  place(battle,'plants','pea',1,5,5);
  listener.player.clear();
  listener.played.length=0;
  battle.start();
  while(battle.time<spec.duration+.16)step(battle,listener,events,'full');
  const label=`${kind} ${index+1}★`;
  assert.ok(listener.played.some(p=>p.cue===rosterSound[kind].start[index]&&p.event.type==='rosterStart'),label);
  assert.ok(listener.played.some(p=>p.event.type===(index===4?ROSTER_VERDICT:'rosterContact')),label);
 }
});

test('a missed claw leaves its swing and an intercepted stone only hits the blocker',()=>{
 const listener=listening(),events=[];
 const claw=frameTrial(PINK,1,4).battle;
 step(claw,listener,events,'full');
 claw.units=claw.units.filter(unit=>unit.team==='zombies');
 while(claw.time<.7)step(claw,listener,events,'full');
 assert.ok(listener.played.some(p=>p.cue==='ribbon'));
 assert.ok(!listener.played.some(p=>p.event.type==='rosterContact'));
 const stone=frameTrial(CATAPULT,1,4).battle;
 stone.reflectPlantProjectile=()=>true;
 listener.player.clear();
 listener.played.length=0;
 while(stone.time<1.1)step(stone,listener,events,'full');
 assert.equal(listener.played.filter(p=>p.cue==='blockedStone').length,1);
 assert.ok(!listener.played.some(p=>p.cue==='stoneHit'||p.event.type==='rosterContact'));
});

test('online match plays each sequence once through overlapping poll and action replies',()=>{
 const rooms=new Rooms(()=>1),{code,token}=rooms.create();
 rooms.join(code);
 rooms.action(code,token,{type:'start'});
 const {r}=rooms.member(code,token),battle=r.battle,listener=listening();
 const cat=place(battle,'zombies',CATAPULT,5,4,5);
 place(battle,'plants','pea',1,4,2);
 place(battle,'plants','pea',1,0,2);
 battle.start();
 cat.mp=cat.maxMp;
 const remote=new Remote((state,events)=>{
  listener.hear(state,events);
  listener.hear(state,events);
 });
 const finish=FINAL_ROSTER[CATAPULT][4].duration;
 for(let tick=0;battle.time<finish+.1;tick++){
  rooms.tick(dt);
  if(tick%3)continue;
  const cursor=remote.seq;
  const poll=JSON.parse(JSON.stringify(rooms.state(r,'host',cursor)));
  const {state:action}=rooms.action(code,token,{type:'refresh'},cursor);
  if(tick%2){remote.accept(poll);remote.accept(action);}else{remote.accept(action);remote.accept(poll);}
 }
 const played=listener.played;
 assert.equal(played.filter(p=>p.event.type==='rosterStart').length,1);
 assert.equal(played.filter(p=>p.event.type==='rosterGroundHit').length,1);
 assert.equal(played.filter(p=>p.cue===rosterSound[CATAPULT].verdict).length,1);
 assert.equal(played.filter(p=>p.cue===rosterSound[CATAPULT].shard).length,2);
 assert.ok([...r.history].some(e=>e.type===ROSTER_VERDICT&&e.seq>0));
});

test('a reconnect resumes an in-flight stone without replaying its release',()=>{
 const {battle}=frameTrial(CATAPULT,1,4),listener=listening();
 while(battle.time<.60)battle.step(dt);
 battle.drain();
 listener.hear(battle,[]);
 assert.deepEqual(listener.played.map(p=>p.cue),['airWeight']);
 const {voice}=listener.played[0],events=[];
 while(battle.time<1.10)step(battle,listener,events,'full');
 assert.ok(voice.source.stopped>1);
 assert.equal(listener.played.filter(p=>p.cue==='stoneHit').length,1);
});

test('a launch delivered with the initial active snapshot starts one flight voice',()=>{
 const {battle}=frameTrial(CATAPULT,1,4),listener=listening();
 while(battle.time<.5)battle.step(dt);
 listener.hear(battle,battle.drain().filter(e=>e.type==='rosterLaunch'));
 assert.deepEqual(listener.played.map(p=>p.cue),['sling','airWeight']);
});

test('vault success and rebound play at the actual landing position',()=>{
 for(const obstacle of ['pea','classic-tallnut']){
  const battle=new Duel({team:'zombies',starter:false,ai:false}),listener=listening(),events=[];
  const zombie=place(battle,'zombies',LADDER,2,4,6);
  place(battle,'plants',obstacle,1,4,4);
  battle.start();
  while(battle.time<1.3)step(battle,listener,events,'full');
  const land=events.find(e=>e.type==='rosterVaultLand');
  assert.equal(land.bounced,obstacle==='classic-tallnut');
  assert.equal(land.x,zombie.x);
  assert.ok(listener.played.some(p=>p.event===land&&near(p.at,land.at)));
 }
});

test('holds and interruptions affect only their own cast in a live match',()=>{
 const battle=new Duel({team:'zombies',starter:false,ai:false}),listener=listening(),events=[];
 const cancelled=place(battle,'zombies',PINK,5,2,5);
 place(battle,'zombies',MECH,5,7,5);
 const locked=place(battle,'plants','pea',1,2,4);
 place(battle,'plants','pea',1,7,4);
 battle.start();
 while(battle.time<.2)step(battle,listener,events,'full');
 const {id,start}=cancelled.rosterCast;
 battle.hit(locked,100000,{execute:true});
 assert.equal(locked.hp,1);
 while(battle.time<start+4.36)step(battle,listener,events,'full');
 assert.ok(listener.player.casts.get(id).holding);
 assert.ok(listener.player.voices.some(voice=>voice.group!==id&&voice.source.loop));
 battle.applyStatus(cancelled,EFFECTS.stun(10));
 while(battle.time<7.2)step(battle,listener,events,'full');
 assert.equal(locked.hp,0);
 assert.equal(listener.played.filter(p=>p.cue===rosterSound[PINK].verdict).length,0);
 assert.equal(listener.played.filter(p=>p.cue===rosterSound[MECH].verdict).length,1);
 assert.ok(!listener.played.some(p=>p.event.castId===id&&p.at>=start+4.36));
});
