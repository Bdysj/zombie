import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {EFFECTS} from '../statuses.js';
import {PlantCardAudio} from '../plant-card-audio.js';
import {plantCardCues,plantCardProfiles} from '../plant-card-audio-cues.js';
import {OFFENSE_SPECS,PEA,CATTAIL} from '../plant-offense.js';
import {ECONOMY_SPECS,ECONOMY_VERDICT_AT,GOLD_MAGNET} from '../economy-plants.js';
import {SPECIAL_SPECS,COFFEE,SQUASH,ICE,UMBRELLA} from '../plant-special-specs.js';

const specs={...OFFENSE_SPECS,...ECONOMY_SPECS,...SPECIAL_SPECS};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' ≠ '+b);
const quantum=1/60;

function fakeAudio(){
  const param=()=>({value:0,linearRampToValueAtTime(v){this.value=v;},setTargetAtTime(v){this.value=v;}});
  const node=()=>({connect(dest){return dest;},disconnect(){}});
  return {
    state:'running',currentTime:0,sampleRate:8000,destination:node(),
    createDynamicsCompressor:()=>({...node(),threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()}),
    createGain:()=>({...node(),gain:param()}),
    createStereoPanner:()=>({...node(),pan:param()}),
    createBuffer:(channels,frames,rate)=>{
      const data=new Float32Array(frames);
      return {duration:frames/rate,getChannelData:()=>data};
    },
    createBufferSource:()=>({...node(),playbackRate:param(),start(at,offset){this.startAt=at;this.offset=offset;},
      stop(at){this.stopAt=at;this.onended?.();}}),
  };
}

function capture(){
  const audio=fakeAudio(),player=new PlantCardAudio(audio,audio.destination),played=[];
  const original=player.play.bind(player);
  player.play=(cue,e,mirrored,options)=>{
    const voice=original(cue,e,mirrored,options);
    if(voice)played.push({cue,e,options,voice,at:audio.currentTime});
    return voice;
  };
  return {audio,player,played};
}

function trial(kind,star){
  const b=new Duel({training:true,starter:false,ai:false});
  b.configureLab({kind,star});
  return b;
}

test('all 115 plant skills play a start, a battle contact, and a finish on the existing cue player',()=>{
  assert.deepEqual(new Set(Object.keys(plantCardProfiles)),new Set(Object.keys(specs)));
  const {audio,player,played}=capture();
  for(const [kind,{stars}] of Object.entries(specs))for(const [i,s] of stars.entries()){
    player.clear();played.length=0;audio.currentTime=0;
    const b=trial(kind,i+1),events=[];
    const quality=['full','light','still'][i%3];
    for(let j=0;j<Math.ceil((s.duration+.14)/quantum);j++){
      b.step(quantum);
      const frame=b.drain();
      events.push(...frame);
      audio.currentTime+=quantum;
      player.update(frame,b,quality);
    }
    const start=played.find(p=>p.cue===kind+'/start'),end=played.find(p=>p.cue===kind+'/end');
    assert.ok(start&&end,kind+' '+(i+1));
    if(i<4)assert.ok(played.some(p=>p.options.group===start.e.castId&&p.voice.priority===4&&
      (p.e.target!==undefined||p.e.victims?.length||p.e.type==='projectileContact')),kind+' contact '+(i+1));
    else{
      const hold=events.find(e=>e.type==='plantCardAudioPhase'&&e.phase==='hold');
      const release=played.find(p=>p.cue===kind+'/release'&&p.e.phase==='release');
      const verdict=played.find(p=>p.cue===kind+'/verdict');
      near(hold.at-start.e.at,s.hold);
      near(release.e.at-start.e.at,s.resume);
      near(s.resume-s.hold,.3);
      const due=s.verdict??ECONOMY_VERDICT_AT;
      assert.ok(Math.abs(verdict.e.at-start.e.at-due)<=quantum+1e-7,kind);
      assert.ok(!played.some(p=>p.e.at>=hold.at-1e-8&&p.e.at<release.e.at-1e-8&&
        p.e.castId===start.e.castId&&p.cue!==kind+'/bed'),kind+' hold');
      for(const loop of played.filter(p=>p.cue===kind+'/bed'))assert.ok(loop.voice.source.stopAt<=hold.at+.043);
      if(kind===PEA){
        assert.equal(played.filter(p=>p.cue==='pea/dart'&&p.e.type==='radialPulse').length,20);
        assert.equal(played.filter(p=>p.cue==='pea/release'&&p.e.castId===start.e.castId).length,1);
      }
    }
  }
  for(const [cue,buf] of player.buffers){
    const samples=buf.getChannelData(0);
    assert.ok(samples.every(Number.isFinite),cue);
    assert.ok(samples.some(x=>Math.abs(x)>.004),cue+' silent');
  }
});

test('hold and release are independent per caster and simultaneous verdicts coalesce by target',()=>{
  const {audio,player,played}=capture();
  const a={castId:1,kind:PEA,star:5,id:1,x:-3,lane:2,at:5.3};
  const b={castId:2,kind:SQUASH,star:5,id:2,x:3,lane:5,at:5.3};
  const victim={id:41,x:2,lane:4};
  player.update([
    {...a,type:'plantCardAudioPhase',phase:'hold'},
    {...b,type:'plantCardAudioPhase',phase:'release'},
    {...b,type:'specialPlantVerdict',victims:[victim]},
    {...a,type:'plantOffenseVerdict',victims:[victim]},
  ],{time:5.3,units:[]},'full',false,true);
  assert.deepEqual(played.map(p=>p.cue),[SQUASH+'/verdict',SQUASH+'/release',SQUASH+'/shard']);
  assert.ok(played[0].options.gain<.95);
  assert.ok(played[0].voice.pan.pan.value<0);
  audio.currentTime+=1;
  player.update([{...a,at:6.3,type:'plantOffenseVerdict',victims:[]}],{time:6.3,units:[]});
  assert.equal(played.length,3);
});

test('a large simultaneous volley stays within the voice budget and leaves room for actual impacts',()=>{
  for(const [quality,max] of [['full',18],['light',14],['still',10]]){
    const {audio,player,played}=capture();
    const b={time:.5,units:[]};
    const starts=Object.keys(specs).map((kind,i)=>({type:'skillStart',kind,id:i,castId:i,star:5,x:0,at:.5}));
    player.update(starts,b,quality);
    audio.currentTime+=.03;
    const verdicts=starts.map((e,i)=>({...e,type:'specialPlantVerdict',at:.53,
      victims:Array.from({length:12},(_,n)=>({id:800+i*12+n,x:n-6,lane:n%9}))}));
    player.update(verdicts,b,quality);
    assert.ok(player.voices.length<=max);
    assert.ok(played.some(p=>p.cue.endsWith('/verdict')));
    assert.ok(played.filter(p=>p.at===audio.currentTime).length<=12);
    assert.ok(played.filter(p=>p.cue.endsWith('/verdict')).every(p=>p.options.gain<.6));
  }
});

test('capture and misses have separate cues, one bank entry consumes each defeat, and sealed fields pay silently',()=>{
  const {player,played}=capture();
  const c={kind:UMBRELLA,castId:1,id:1,at:2,star:2,x:0,lane:4};
  const bank={kind:GOLD_MAGNET,castId:3,id:3,at:2,star:3,x:1,lane:4,amount:1,defeatId:88};
  player.update([
    {...c,type:'specialPlantIntercept',point:{x:.1,lane:4}},
    {...c,type:'specialPlantLaunch',style:'reflect',from:{x:.1,lane:4}},
    {...c,type:'specialPlantBeat',victims:[]},
    {...bank,type:'almanacGold'},{...bank,type:'economyGold'},
  ],{units:[],time:2});
  assert.ok(played.some(p=>p.cue==='catch'));
  assert.ok(played.some(p=>p.cue===UMBRELLA+'/release'));
  assert.ok(!played.some(p=>p.e.type==='specialPlantBeat'&&p.voice.priority===4));
  assert.equal(played.filter(p=>p.cue==='coin').length,1);
  player.update([{...bank,defeatId:89,type:'economyGold'}],{units:[],time:2.02,rush:true});
  assert.equal(played.filter(p=>p.cue==='coin').length,1);
  assert.ok(player.ownsLegacy({type:'mouthRelease',kind:PEA,castId:1}));
  assert.ok(!player.ownsLegacy({type:'mouthRelease',kind:PEA}));
});

test('pausing, cancelling, and replaying handle cast loops and true moving projectiles separately',()=>{
  const {audio,player,played}=capture();
  const c={kind:COFFEE,star:5,start:0,id:1,source:1,x:0,lane:4};
  const shot={kind:CATTAIL,offense:true,id:6,x:2,lane:4,t:.3,launchedAt:1};
  const b={time:2.2,units:[{id:1,abilityId:COFFEE,skill:c}],projectiles:[shot]};
  player.update([],b,'full');
  const first=player.beds.get(1);
  assert.ok(first.source.loop);
  const flying=player.flights.get(6);
  assert.ok(flying.pan.pan.value>0);
  shot.x=-1;
  player.update([],b,'full');
  assert.ok(flying.pan.pan.value<0);
  player.update([],b,'full',true);
  assert.equal(player.voices.length,0);
  player.update([],b,'full');
  assert.notEqual(player.beds.get(1),first);
  assert.ok(!played.some(p=>p.cue.endsWith('/start')));
  audio.currentTime+=.03;
  delete b.units[0].skill;
  player.update([{kind:COFFEE,castId:1,type:'specialPlantCancel',at:2.23}],b);
  assert.equal(player.beds.size,0);
  assert.equal(player.flights.size,1);
  player.clear();
  assert.equal(player.voices.length,0);
});

test('an interrupted one-shot never plays the postponed release or verdict',()=>{
  const b=trial(ICE,5),{audio,player,played}=capture();
  for(let i=0;i<410;i++){
    if(i===250)b.applyStatus(b.demoHost,EFFECTS.stun(3));
    b.step(quantum);audio.currentTime+=quantum;
    player.update(b.drain(),b);
  }
  assert.ok(played.some(p=>p.cue===ICE+'/start'));
  assert.ok(!played.some(p=>p.cue===ICE+'/verdict'||p.e.phase==='release'));
  assert.equal(player.beds.size,0);
  assert.ok(Object.hasOwn(plantCardCues,ICE+'/verdict'));
});

test('returning to a later phase skips old release transients but retains the current verdict',()=>{
  const {player,played}=capture();
  const cast={id:1,castId:1,kind:ICE,star:5,x:0,lane:4,type:'plantCardAudioPhase'};
  player.update([
    {...cast,at:2.3,phase:'travel'},{...cast,at:5.1,phase:'hold'},{...cast,at:5.4,phase:'release'},
    {...cast,at:5.9,type:'specialPlantVerdict',victims:[{id:2,x:0,lane:4}]},
  ],{units:[],time:5.9});
  assert.deepEqual(played.map(p=>p.cue),[ICE+'/verdict',ICE+'/shard']);
});
