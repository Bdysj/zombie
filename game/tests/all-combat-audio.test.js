import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel, ZOMBIES} from '../duel.js';
import {PLANTS, cellX} from '../config.js';
import {renderCueBuffer, createStudioBus} from '../audio-synth.js';
import {ProjectileAudio} from '../projectile-audio.js';
import {PlantAudio} from '../plant-audio.js';
import {PlantCardAudio} from '../plant-card-audio.js';
import {plantCardCues} from '../plant-card-audio-cues.js';
import {ZombieRosterAudio} from '../zombie-roster-audio.js';
import {zombieRosterCues} from '../zombie-roster-cues.js';
import {CombatAudio} from '../combat-audio.js';
import {combatCues} from '../combat-audio-cues.js';
import {doomCues} from '../doom-audio.js';
import {characterCues,characterCueKey,CHARACTER_ARCHETYPES} from '../character-audio-profiles.js';
import {ALMANAC_ZOMBIES} from '../almanac-cards.js';
import {COB, castCob} from '../cob-skill.js';

function stereoFakeAudio(sampleRate=16000){
  const param=()=>({value:0,linearRampToValueAtTime(v){this.value=v;},setTargetAtTime(v){this.value=v;}});
  const node=(extra={})=>({...extra,connect(dest){return dest;},disconnect(){}});
  return {
    state:'running',currentTime:0,sampleRate,destination:node(),
    createDynamicsCompressor:()=>node({threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()}),
    createBiquadFilter:()=>node({type:'lowpass',frequency:param(),gain:param(),Q:param()}),
    createConvolver:()=>node({buffer:null}),
    createGain:()=>node({gain:param()}),
    createStereoPanner:()=>node({pan:param()}),
    createBuffer:(channels,frames,rate)=>{
      const chans=Array.from({length:channels},()=>new Float32Array(frames));
      return {numberOfChannels:channels,duration:frames/rate,length:frames,getChannelData:i=>chans[Math.min(i,chans.length-1)]};
    },
    createBufferSource:()=>node({playbackRate:param(),start(at,offset){this.startAt=at;this.offset=offset;},stop(at){this.stopAt=at;this.onended?.();}}),
  };
}

// Compute simple DFT band energy ratio (low-end weight vs brittle high-end) on a rendered PCM slice
function bandEnergy(samples,rate,fLow,fHigh,startSec=0,endSec=samples.length/rate){
  const i0=Math.max(0,Math.floor(startSec*rate));
  const i1=Math.min(samples.length,Math.floor(endSec*rate));
  const n=i1-i0;
  if(n<=0)return 0;
  let energy=0;
  const steps=12;
  for(let k=0;k<steps;k++){
    const f=fLow+(fHigh-fLow)*(k/(steps-1));
    const w=2*Math.PI*f/rate;
    let re=0,im=0;
    for(let i=0;i<n;i++){
      const s=samples[i0+i];
      re+=s*Math.cos(w*i);
      im-=s*Math.sin(w*i);
    }
    energy+=(re*re+im*im)/(n*n);
  }
  return energy/steps;
}

function rms(samples,rate,startSec,endSec){
  const i0=Math.max(0,Math.floor(startSec*rate));
  const i1=Math.min(samples.length,Math.floor(endSec*rate));
  if(i1<=i0)return 0;
  let sum=0;
  for(let i=i0;i<i1;i++)sum+=samples[i]*samples[i];
  return Math.sqrt(sum/(i1-i0));
}

test('Doom-shroom 5-star explosion is a deep sub-bass rumble with long reverberant echo tail (not a dry crisp snap)',()=>{
  const audio=stereoFakeAudio(24000);
  const buf=renderCueBuffer(audio,doomCues.doomWipe);
  const L=buf.getChannelData(0),R=buf.getChannelData(1);
  assert.equal(buf.numberOfChannels,2);
  assert.ok(buf.duration>=4.5,'doomWipe should sustain >= 4.5s with echo & reverb tail, got '+buf.duration);
  const subEnergy=bandEnergy(L,24000,22,120,0,1.2);
  const brittleEnergy=bandEnergy(L,24000,2600,6500,0,1.2);
  assert.ok(subEnergy>brittleEnergy*8,`doomWipe sub-bass (${subEnergy}) must strongly dominate brittle highs (${brittleEnergy})`);
  const tailRms=rms(L,24000,2.4,3.8);
  assert.ok(tailRms>.018,'doomWipe must retain an audible rolling echo/reverb tail at 2.4–3.8s, got RMS='+tailRms);
  // Stereo decorrelation: left & right echoes should differ slightly for wide cinematic space
  let diff=0;
  for(let i=0;i<Math.min(L.length,48000);i+=8)diff+=Math.abs(L[i]-R[i]);
  assert.ok(diff>10,'doomWipe must have genuine stereo width');
});

test('normal plant shooting launch cue has thick, punchy low-mid body weight without clipping',()=>{
  const audio=stereoFakeAudio(24000);
  const p=new ProjectileAudio(audio,audio.destination);
  const buf=renderCueBuffer(audio,p.cues.launch);
  const L=buf.getChannelData(0);
  const bodyEnergy=bandEnergy(L,24000,45,260,0,.16);
  const hissEnergy=bandEnergy(L,24000,3200,7000,0,.16);
  assert.ok(bodyEnergy>hissEnergy*5,`normal launch low-mid punch (${bodyEnergy}) should outweigh high hiss (${hissEnergy})`);
  assert.ok(L.every(x=>Number.isFinite(x)&&Math.abs(x)<=.99));
  assert.ok(rms(L,24000,0,.10)>.12,'normal shot launch should feel punchy and full-bodied');
});

test('studio master bus wires cleanly and every cue across all audio banks renders finite non-silent stereo PCM',()=>{
  const audio=stereoFakeAudio(12000);
  const bus=createStudioBus(audio);
  assert.ok(bus.input);
  assert.ok(bus.reverbSend);
  const banks=[
    ['doom',doomCues],
    ['combat',combatCues],
    ['roster',zombieRosterCues],
    ['plantCards',plantCardCues],
  ];
  for(const [label,bank] of banks){
    for(const [name,spec] of Object.entries(bank)){
      const buf=renderCueBuffer(audio,spec);
      const ch0=buf.getChannelData(0);
      let peak=0;
      for(let i=0;i<ch0.length;i++){
        assert.ok(Number.isFinite(ch0[i]),`${label}:${name} sample ${i} not finite`);
        const a=Math.abs(ch0[i]);
        if(a>peak)peak=a;
      }
      assert.ok(peak>.005&&peak<=.99,`${label}:${name} peak out of range: ${peak}`);
    }
  }
});

test('all 53 plants and all 34 zombies across 1-5 stars produce hit-aligned audio on the unified pipeline',()=>{
  const audio=stereoFakeAudio(8000);
  const bus=createStudioBus(audio).input;
  const players={
    proj:new ProjectileAudio(audio,bus),
    plant:new PlantAudio(audio,bus),
    card:new PlantCardAudio(audio,bus),
    roster:new ZombieRosterAudio(audio,bus),
    combat:new CombatAudio(audio,bus),
  };
  const log=[];
  for(const [tag,player] of Object.entries(players)){
    const orig=player.play.bind(player);
    player.play=(cue,e,mirrored,opts)=>{
      const v=orig(cue,e,mirrored,opts);
      if(v)log.push({tag,cue,at:audio.currentTime,e});
      return v;
    };
  }
  const clearAll=()=>{
    log.length=0;audio.currentTime=0;
    for(const p of Object.values(players))p.clear();
  };
  const stepFrame=(b,dt=1/60)=>{
    b.step(dt);
    const events=b.drain();
    audio.currentTime=b.time;
    for(const e of events){
      if(!players.card.ownsLegacy(e))players.proj.event(e,false);
      players.plant.event(e,b,false);
    }
    players.card.update(events,b,'full',false,false);
    players.roster.update(b,events,false,'full',false);
    players.combat.update(events,b,false,false);
    return events;
  };

  // Verify ALL 53 plants × 1–5★ (including Cob Cannon manual launch!)
  for(const kind of Object.keys(PLANTS)){
    for(let star=1;star<=5;star++){
      clearAll();
      const b=new Duel({training:true,starter:false,ai:false});
      b.configureLab({kind,star,catalog:'plants'});
      if(kind===COB){
        const host=b.demoHost;
        castCob(b,'plants',{id:host.id,lane:4,col:5,x:cellX(5)});
      }
      const total=star===5?9.2:5.2;
      const allEvents=[];
      for(let i=0;i<Math.ceil(total*60);i++)allEvents.push(...stepFrame(b));
      assert.ok(log.length>0,`Plant ${kind} ${star}★ produced zero audio!`);
      // Confirm EVERY direct hit and EVERY verdict event aligns with an audio cue!
      const verdicts=allEvents.filter(e=>e.type.endsWith('Verdict')||e.type==='doomWipe'||e.type==='cobVerdict'||e.type==='threepeaterFinale'||e.type==='splitFinale'||e.type==='puffFinale');
      for(const v of verdicts){
        assert.ok(log.some(l=>Math.abs(l.at-v.at)<=1/60+1e-6),`Plant ${kind} ${star}★ verdict ${v.type} missed audio alignment!`);
      }
      const directHits=allEvents.filter(e=>e.type==='hit'&&!['burn','doomBurn','bloomPoison','puffPoison','gloomPoison','chompAcidTick','planternBurn','bucketBurn','rosterBurn','specialPlantBurn'].includes(e.feedback));
      for(const h of directHits){
        assert.ok(log.some(l=>Math.abs(l.at-h.at)<=.12),`Plant ${kind} ${star}★ hit (${h.feedback||'raw'}) at ${h.at.toFixed(2)}s missed audio alignment!`);
      }
    }
  }

  // Verify ALL 34 zombies × 1–5★
  for(const kind of Object.keys(ZOMBIES)){
    for(let star=1;star<=5;star++){
      clearAll();
      const b=new Duel({training:true,starter:false,ai:false});
      b.configureLab({kind,star,catalog:'zombies'});
      const total=star===5?9.2:5.2;
      const allEvents=[];
      for(let i=0;i<Math.ceil(total*60);i++)allEvents.push(...stepFrame(b));
      assert.ok(log.length>0,`Zombie ${kind} ${star}★ produced zero audio!`);
      const verdicts=allEvents.filter(e=>e.type.endsWith('Verdict')||e.type==='yetiVerdict'||e.type==='jackFinale'||e.type==='flagJudgment');
      for(const v of verdicts){
        assert.ok(log.some(l=>Math.abs(l.at-v.at)<=1/60+1e-6),`Zombie ${kind} ${star}★ verdict ${v.type} missed audio alignment!`);
      }
      const directHits=allEvents.filter(e=>e.type==='hit'&&!['burn','doomBurn','bloomPoison','puffPoison','gloomPoison','chompAcidTick','planternBurn','bucketBurn','rosterBurn','specialPlantBurn'].includes(e.feedback));
      for(const h of directHits){
        assert.ok(log.some(l=>Math.abs(l.at-h.at)<=.12),`Zombie ${kind} ${star}★ hit (${h.feedback||'raw'}) at ${h.at.toFixed(2)}s missed audio alignment!`);
      }
    }
  }
});

test('all 34 zombies and all 53 plants have unique non-reused audio signatures across spawn, attack, hit, skill, and verdict',()=>{
  const audio=stereoFakeAudio(12000);
  const combat=new CombatAudio(audio,audio.destination);
  const seenKeys=new Set();
  for(const kind of [...Object.keys(ZOMBIES),...Object.keys(PLANTS)]){
    assert.ok(CHARACTER_ARCHETYPES[kind],`Missing archetype profile for ${kind}`);
    for(const role of ['spawn','attack','hit','skill','verdict','cast1','cast2','cast3','cast4','cast5']){
      const key=characterCueKey(kind,role);
      assert.ok(key,`Missing ${role} cue for ${kind}`);
      assert.ok(!seenKeys.has(key),`Duplicate cue key ${key}`);
      seenKeys.add(key);
    }
    // Verify hitCueFor resolves directly to that character's unique hit cue (zero generic reuse!)
    const [hitCue]=combat.hitCueFor({type:'hit',kind,sourceTeam:ZOMBIES[kind]?'zombies':'plants',at:0});
    assert.equal(hitCue,`char:${kind}:hit`,kind);
  }
  // Verify distinct rendered acoustic contrast between Titan Brute (Gargantuar) vs Playful Nimble (Imp)
  const giantBuf=renderCueBuffer(audio,characterCues['char:classic-gargantuar:spawn']);
  const impBuf=renderCueBuffer(audio,characterCues['char:classic-imp:spawn']);
  const giantLow=bandEnergy(giantBuf.getChannelData(0),12000,24,130,0,.5);
  const giantHigh=bandEnergy(giantBuf.getChannelData(0),12000,900,3200,0,.5);
  const impLow=bandEnergy(impBuf.getChannelData(0),12000,24,110,0,.3);
  const impMid=bandEnergy(impBuf.getChannelData(0),12000,240,1400,0,.3);
  assert.ok(giantBuf.duration>impBuf.duration*2,'Gargantuar spawn must sustain dramatically longer than Imp');
  assert.ok(giantLow>giantHigh*4,'Gargantuar spawn must be dominated by massive sub-bass weight');
  assert.ok(impMid>impLow,'Imp playful marimba spawn must sit higher in the spectrum than sub-bass');
  assert.ok(rms(giantBuf.getChannelData(0),12000,0,.5)>rms(impBuf.getChannelData(0),12000,0,.3)*2,'Gargantuar must pack far heavier sonic weight than Imp');
  // Verify titan physical stature scale in ALMANAC_ZOMBIES
  assert.ok(ALMANAC_ZOMBIES['classic-gargantuar'].height>=1.9,'Gargantuar must tower visually over normal zombies (1.1)');
  assert.ok(ALMANAC_ZOMBIES['classic-dr-zomboss'].height>=2.1,'Dr. Zomboss Mech must tower visually');
  assert.ok(ALMANAC_ZOMBIES['classic-zombie-yeti'].height>=1.45,'Yeti must be visibly bulkier than normal zombies');
});

test('auto-battler combat state cues (manaFull, skillWindup, skillInterrupt, executionVerdict) are distinct and routed cleanly',()=>{
  const audio=stereoFakeAudio(16000);
  const combat=new CombatAudio(audio,audio.destination);
  const played=[];
  const orig=combat.play.bind(combat);
  combat.play=(cue,e,m,o)=>{played.push(cue);return orig(cue,e,m,o);};
  combat.event({type:'manaFull',id:1,kind:'pea',x:-2,lane:4,at:1},null,false);
  combat.event({type:'skillWindup',id:1,kind:'pea',x:-2,lane:4,at:2},null,false);
  combat.event({type:'skillInterrupt',id:1,kind:'pea',x:-2,lane:4,at:3},null,false);
  combat.event({type:'yetiVerdict',id:2,kind:'classic-zombie-yeti',x:2,lane:4,at:4},null,false);
  assert.ok(played.includes('state:manaFull'));
  assert.ok(played.includes('state:skillWindup'));
  assert.ok(played.includes('state:skillInterrupt'));
  assert.ok(played.includes('state:executionVerdict'));
  // Every state cue renders distinct finite stereo PCM
  const cues=['state:manaFull','state:skillWindup','state:skillInterrupt','state:executionVerdict'];
  for(const c of cues){
    const buf=renderCueBuffer(audio,characterCues[c]);
    assert.ok(rms(buf.getChannelData(0),16000,0,Math.min(.4,buf.duration))>.02,`state cue ${c} is too quiet`);
  }
});

test('combat audio distinguishes character and tier at release, bleed ticks, ice formation and recovery, and frenzy',()=>{
  const audio=stereoFakeAudio(12000);
  const combat=new CombatAudio(audio,audio.destination);
  const played=[];
  combat.play=(cue,e)=>played.push([cue,e.at]);
  const seq=[
    {type:'skillRelease',id:1,kind:'bloom',star:1,at:1},
    {type:'skillRelease',id:1,kind:'bloom',star:2,at:2},
    {type:'skillRelease',id:2,kind:'classic-dolphin-rider',star:1,at:3},
    {type:'statusStart',id:1,status:'bleed',at:4},
    {type:'hit',id:1,damageStatus:'bleed',damageAmount:8,at:4.5},
    {type:'statusStart',id:2,status:'freeze',at:5},
    {type:'statusEnd',id:2,status:'freeze',last:false,at:5.25},
    {type:'statusEnd',id:2,status:'freeze',last:true,at:6},
    {type:'statusStart',id:1,team:'plants',status:'frenzy',at:7},
    {type:'statusStart',id:2,team:'zombies',status:'frenzy',at:7},
  ];
  combat.update(seq,{units:[]});
  assert.deepEqual(played.map(([cue])=>cue).sort(),[
    'char:bloom:cast1','char:bloom:cast2','char:classic-dolphin-rider:cast1',
    'status:bleed','status:bleedTick','status:freeze','status:thaw','status:frenzy:plants','status:frenzy:zombies',
  ].sort());
  assert.ok(played.every(([cue])=>combat.cues[cue]));
});
