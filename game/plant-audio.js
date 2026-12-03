import {BLOOM} from './bloom-skill.js';
import {DOOM_SHROOM} from './config.js';
import {CuePlayer,cueLayer as layer,cueSound as sound} from './cue-player.js';
import {doomCues,playDoomCue} from './doom-audio.js';
import {AMBER_NUT} from './nut-fortress-skill.js';

// Amber Wall-nut (坚果守卫): deep hollow nut-shell wood/stone resonance + tectonic slams + warm harmonic brass-bell chords.
const shell=[
  layer(148,54,.76,.002,6.4,{length:.28,wave:'sub',punch:1.35}),
  layer(340,248,.38,.001,6.6,{length:.20,wave:'wood'}),
  layer(960,840,.20,.001,5.6,{length:.26,wave:'bell'}),
];
const crack=layer(1850,360,.94,.001,6.2,{length:.20,noiseType:'pink',filter:'lp',q:1.3});
const amberChord=[196,293.66,392,587.33].map((note,i)=>
  layer(note*.98,note,.26-i*.04,.012+i*.006,2.6,{delay:i*.045,length:.52,wave:'bell'}));

// Bloom (爆裂菇): juicy pressurized spore-bubble swells, wet elastic pops, heavy fungal bass heartbeats & reverberant detonations.
const bubble=[
  layer(98,196,.62,.010,4.6,{length:.22,wave:'punch',modulation:.72,flutter:.30}),
  layer(480,156,.34,.005,5.6,{length:.16,wave:'tri',modulation:1.1}),
];
const fizz=layer(2480,620,.92,.003,4.8,{length:.26,noiseType:'pink',filter:'lp',q:1.25,flutter:.38});
const sporeWind=layer(520,2100,.62,.10,2.2,{noiseType:'pink',filter:'bp',q:1.1,flutter:.58});
const waterDrops=[.015,.064,.13,.186,.27,.36,.45,.57,.72,.83].map((delay,i)=>
  layer(560+(i%4)*86,195+(i%5)*52,.22+(i<4?.10:0),.005,4.6,{
    delay,length:.13+(i%3)*.03,wave:'wood',modulation:.36
  }));

const cues={
  ...doomCues,
  amberBrace:sound(.46,.78,3,[
    layer(128,186,.50,.12,1.9,{wave:'wood'}),
    layer(72,102,.44,.14,2.1,{wave:'sub'}),
  ],[
    layer(520,860,.78,.04,1.6,{noiseType:'pink',filter:'lp',flutter:.32}),
  ],{drive:1.5,reverb:.28,reverbTime:.6}),

  amberPulse:sound(.62,.90,3,[
    ...shell,
    layer(82,36,.68,.004,3.8,{wave:'sub',punch:1.55}),
  ],[
    crack,
    layer(620,165,.88,.006,3.4,{noiseType:'brown',filter:'lp',delay:.024}),
  ],{drive:1.85,reverb:.44,reverbTime:1.05,reverbTone:720}),

  amberWard:sound(.70,.72,3,amberChord,[
    layer(1380,460,.50,.008,3.6,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.3,reverb:.42,reverbTime:1.0,reverbTone:1500}),

  amberShieldLaunch:sound(.28,.66,4,[
    layer(192,72,.58,.004,4.6,{wave:'wood',punch:1.1}),
  ],[
    layer(860,210,.88,.008,4.0,{noiseType:'pink',filter:'lp',flutter:.28}),
  ],{drive:1.48,reverb:.20,reverbTime:.42}),

  amberShieldHit:sound(.34,.82,8,[...shell,layer(96,42,.52,.002,5.6,{wave:'sub'})],[crack],{drive:1.72,reverb:.28,reverbTime:.55}),

  amberShieldReturn:sound(.22,.58,3,[
    layer(840,340,.38,.006,5.6,{wave:'bell'}),
    layer(340,260,.34,.003,5.6,{delay:.048,wave:'wood'}),
  ],[
    layer(1850,420,.50,.008,6.4,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.3,reverb:.24,reverbTime:.48}),

  amberLink:sound(.88,.72,3,[...amberChord,layer(86,138,.44,.08,2.2,{wave:'sub'})],[
    layer(720,1520,.48,.14,2.6,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.38,reverb:.46,reverbTime:1.15,reverbTone:1400}),

  amberBlock:sound(.26,.72,4,[
    layer(220,128,.50,.002,6.2,{wave:'wood',punch:1.1}),
    layer(1280,1140,.28,.001,4.6,{wave:'metal'}),
  ],[
    layer(2900,820,.82,.001,7.2,{noiseType:'pink',filter:'bp',q:1.6}),
  ],{drive:1.52,reverb:.24,reverbTime:.48}),

  amberReflect:sound(.32,.68,4,[
    layer(298,890,.36,.004,4.6,{wave:'bell',modulation:.52}),
    layer(1120,690,.24,.003,6.0,{delay:.04,wave:'metal'}),
  ],[
    layer(2100,620,.64,.003,6.8,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.4,reverb:.30,reverbTime:.65}),

  amberCitadel:sound(1.12,.80,3,[
    layer(68,128,.76,.22,2.1,{wave:'sub'}),
    ...amberChord,
  ],[
    layer(480,1320,.88,.18,2.0,{noiseType:'brown',filter:'lp',flutter:.42}),
  ],{drive:1.72,reverb:.54,reverbTime:1.35,reverbTone:880}),

  amberWeapon:sound(.38,.76,4,[
    ...shell,
    layer(540,185,.34,.006,4.8,{wave:'wood',modulation:.55}),
  ],[
    layer(1980,480,.84,.006,4.6,{noiseType:'pink',filter:'lp'}),
    crack,
  ],{drive:1.68,reverb:.32,reverbTime:.68}),

  amberSeal:sound(.54,.84,3,[
    ...shell,
    layer(184,78,.48,.010,3.8,{delay:.08,wave:'sub'}),
  ],[
    layer(940,195,.82,.012,4.2,{delay:.07,noiseType:'brown',filter:'lp'}),
  ],{drive:1.75,reverb:.44,reverbTime:1.05}),

  amberAwaken:sound(1.08,.84,2,[
    layer(48,96,.68,.18,1.8,{wave:'sub'}),
    layer(96,138,.36,.12,2.0,{wave:'wood',modulation:.52}),
    ...amberChord,
  ],[
    layer(480,1280,.72,.22,1.6,{noiseType:'brown',filter:'lp',flutter:.52}),
  ],{drive:1.78,reverb:.58,reverbTime:1.5,reverbTone:920}),

  amberDraw:sound(.92,.76,2,[
    layer(280,74,.48,.22,1.6,{wave:'sub',modulation:.72,flutter:.35}),
  ],[
    layer(1840,320,1.02,.18,2.2,{noiseType:'pink',filter:'lp',flutter:.48}),
  ],{drive:1.65,reverb:.48,reverbTime:1.15}),

  amberFall:sound(.68,.80,2,[
    layer(265,62,.58,.04,2.3,{wave:'sub',modulation:.58}),
    layer(76,38,.62,.08,2.4,{wave:'sub'}),
  ],[
    layer(2100,260,.96,.04,2.0,{noiseType:'brown',filter:'lp',flutter:.55}),
  ],{drive:1.82,reverb:.48,reverbTime:1.15}),

  amberGround:sound(.38,.78,5,[
    layer(118,44,.72,.002,5.6,{wave:'sub',punch:1.45}),
    layer(410,275,.28,.002,6.4,{wave:'wood'}),
    layer(880,760,.18,.003,5.8,{wave:'bell'}),
  ],[
    crack,
    layer(580,165,.84,.006,4.2,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.85,reverb:.38,reverbTime:.85}),

  // 5★ Amber Wall-nut Verdict: tectonic fortress slam + echoing golden bell chord
  amberVerdict:sound(1.42,.95,2,[
    ...shell,
    layer(78,28,.92,.002,3.2,{wave:'sub',punch:1.95,length:.85}),
    layer(48,25,.58,.008,2.4,{delay:.055,wave:'sub',length:1.1}),
    ...amberChord.map(n=>({...n,delay:(n.delay??0)+.08,level:n.level*.85})),
  ],[
    crack,
    layer(1120,145,1.18,.002,3.2,{noiseType:'pink',filter:'lp'}),
    layer(420,64,1.22,.006,2.5,{noiseType:'brown',filter:'lp'}),
  ],{drive:2.25,reverb:.72,reverbTime:1.95,reverbTone:760,
    echo:[{delay:.24,gain:.34,pan:-.50,lp:640},{delay:.52,gain:.22,pan:.52,lp:420}]}),

  amberRenew:sound(.38,.72,2,[
    layer(880,820,.42,.002,4.2,{wave:'bell'}),
    layer(588,548,.28,.003,4.0,{wave:'bell'}),
    layer(1174,1080,.22,.002,4.8,{delay:.024,wave:'bell'}),
  ],[
    layer(3200,1150,.32,.004,6.2,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.2,reverb:.40,reverbTime:.95,reverbTone:2200}),

  amberRecall:sound(1.26,.74,2,[
    ...amberChord.map(note=>({...note,length:.78})),
    layer(108,184,.44,.058,2.6,{wave:'sub'}),
    layer(82,46,.38,.048,3.2,{delay:.24,wave:'sub'}),
  ],[
    layer(720,1380,.62,.06,2.3,{noiseType:'pink',filter:'lp',flutter:.46}),
  ],{drive:1.4,reverb:.55,reverbTime:1.45,reverbTone:1350}),

  // ---- Bloom (爆裂菇) 1–5★ ----
  bloomLoad:sound(.38,.72,3,[
    layer(108,224,.54,.08,2.2,{wave:'punch',modulation:.75,flutter:.54}),
  ],[
    layer(480,1880,.66,.09,1.9,{noiseType:'pink',filter:'lp',flutter:.68}),
  ],{drive:1.5,reverb:.26,reverbTime:.55}),

  bloomSpit:sound(.34,.78,4,[
    layer(132,48,.68,.002,4.8,{wave:'sub',punch:1.4}),
    layer(225,108,.34,.009,4.4,{wave:'wood',modulation:.82}),
  ],[
    layer(880,220,1.16,.004,4.2,{noiseType:'pink',filter:'lp',flutter:.46}),
    layer(380,124,.78,.012,3.6,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.65,reverb:.24,reverbTime:.5}),

  bloomBurst:sound(.58,.86,7,[
    ...bubble,
    layer(146,40,.82,.002,4.8,{wave:'sub',punch:1.65}),
  ],[
    fizz,
    layer(1120,175,.96,.003,3.2,{delay:.025,noiseType:'brown',filter:'lp',flutter:.52}),
  ],{drive:1.92,reverb:.44,reverbTime:1.05,reverbTone:820}),

  bloomSplit:sound(.42,.74,3,[
    ...bubble,
    layer(620,295,.34,.004,5.0,{delay:.06,wave:'wood',modulation:1.1}),
    layer(840,365,.26,.003,5.4,{delay:.11,wave:'tri',modulation:.95}),
  ],[fizz],{drive:1.55,reverb:.30,reverbTime:.68}),

  bloomLand:sound(.18,.52,8,[
    layer(310,96,.52,.002,5.0,{wave:'punch',modulation:.92}),
  ],[
    layer(2280,560,.62,.0015,5.8,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.42,reverb:.18,reverbTime:.35}),

  bloomChildBurst:sound(.28,.58,8,[
    ...bubble,
    layer(198,74,.60,.002,5.8,{wave:'sub',punch:1.25}),
  ],[
    layer(2850,760,.82,.001,5.6,{noiseType:'pink',filter:'lp',flutter:.45}),
  ],{drive:1.62,reverb:.26,reverbTime:.55}),

  bloomFireworkLift:sound(1.02,.86,3,[
    layer(108,42,.78,.002,5.0,{length:.28,wave:'sub',punch:1.5}),
    layer(68,108,.54,.018,3.1,{wave:'sub',modulation:.65,flutter:.36}),
    layer(146,218,.30,.042,3.6,{wave:'tri',modulation:.72,flutter:.38}),
  ],[
    layer(520,245,1.32,.008,2.8,{noiseType:'brown',filter:'lp',flutter:.44}),
    layer(1180,440,.90,.010,3.3,{noiseType:'pink',filter:'lp',flutter:.64}),
  ],{drive:1.85,reverb:.46,reverbTime:1.15,reverbTone:780}),

  bloomFireworkBurst:sound(.92,.90,3,[
    layer(112,36,.86,.002,4.4,{wave:'sub',punch:1.8}),
    layer(196,86,.34,.004,6.2,{wave:'punch'}),
  ],[
    layer(2100,420,1.18,.001,5.4,{length:.28,noiseType:'pink',filter:'lp'}),
    layer(620,120,1.16,.010,2.9,{noiseType:'brown',filter:'lp',flutter:.36}),
    layer(1420,380,.48,.06,3.1,{delay:.14,noiseType:'crackle',filter:'lp',flutter:.58}),
  ],{drive:2.1,reverb:.62,reverbTime:1.55,reverbTone:740,
    echo:[{delay:.22,gain:.32,pan:-.45,lp:620},{delay:.48,gain:.20,pan:.48,lp:420}]}),

  bloomFireworkSplash:sound(1.28,.92,3,waterDrops,[
    layer(1320,460,.98,.010,3.6,{length:.58,noiseType:'pink',filter:'lp',flutter:.48}),
    layer(1980,520,.86,.024,2.3,{delay:.12,length:1.0,noiseType:'pink',filter:'lp',flutter:.74}),
    layer(740,240,.62,.032,2.6,{delay:.26,length:.88,noiseType:'brown',filter:'lp',flutter:.70}),
  ],{drive:1.52,reverb:.50,reverbTime:1.25,reverbTone:1250}),

  bloomToxicContact:sound(.25,.48,5,[
    layer(580,265,.26,.003,5.0,{wave:'tri',modulation:.95}),
  ],[
    layer(2850,960,.70,.005,3.8,{noiseType:'crackle',filter:'lp',flutter:.64}),
  ],{drive:1.35,reverb:.20,reverbTime:.42}),

  bloomGrowth:sound(.48,.64,8,[
    layer(74,174,.56,.042,2.1,{wave:'sub',modulation:1.1,flutter:.52}),
    layer(245,410,.24,.024,2.6,{delay:.048,wave:'tri',modulation:.92}),
  ],[sporeWind],{drive:1.5,reverb:.34,reverbTime:.75}),

  bloomPressure:sound(1.04,.78,3,[
    layer(40,66,.66,.18,1.5,{wave:'sub',flutter:.42}),
    layer(92,144,.42,.16,2.4,{wave:'tri',modulation:1.25,flutter:.55}),
  ],[
    layer(360,1520,.84,.12,2.3,{noiseType:'brown',filter:'lp',flutter:.64}),
  ],{drive:1.8,reverb:.48,reverbTime:1.2,reverbTone:620}),

  bloomPodBlast:sound(.52,.84,8,[
    ...bubble,
    layer(118,46,.80,.003,4.4,{wave:'sub',punch:1.55}),
    layer(62,36,.42,.008,3.4,{wave:'sub'}),
  ],[
    fizz,
    layer(780,180,.96,.005,4.0,{noiseType:'brown',filter:'lp',flutter:.58}),
  ],{drive:1.9,reverb:.44,reverbTime:1.05,reverbTone:760}),

  bloomNetwork:sound(1.52,.92,2,[
    ...bubble,
    layer(98,34,.88,.002,3.2,{wave:'sub',punch:1.85}),
    layer(54,28,.56,.012,2.5,{delay:.08,wave:'sub'}),
    layer(136,58,.44,.004,4.0,{delay:.16,wave:'punch'}),
    layer(440,126,.34,.030,3.8,{wave:'tri',modulation:1.4,flutter:.52}),
  ],[
    fizz,
    layer(1880,260,1.12,.005,3.2,{noiseType:'pink',filter:'lp',flutter:.58}),
    layer(520,84,1.16,.014,2.6,{noiseType:'brown',filter:'lp'}),
    layer(3800,760,.52,.07,2.2,{delay:.22,noiseType:'crackle',filter:'lp',flutter:.72}),
  ],{drive:2.15,reverb:.68,reverbTime:1.75,reverbTone:720,
    echo:[{delay:.24,gain:.34,pan:-.50,lp:620},{delay:.54,gain:.22,pan:.50,lp:420}]}),

  bloomHeart:sound(.34,.78,3,[
    layer(96,44,.82,.006,4.8,{length:.18,wave:'sub',punch:1.25}),
    layer(54,34,.48,.006,3.8,{length:.26,wave:'sub'}),
    layer(88,40,.58,.006,4.0,{delay:.095,length:.20,wave:'sub',modulation:.52}),
  ],[
    layer(640,190,.66,.006,4.8,{noiseType:'brown',filter:'lp',flutter:.38}),
  ],{drive:1.7,reverb:.36,reverbTime:.85,reverbTone:580}),

  bloomSpread:sound(.78,.78,3,[
    layer(74,134,.62,.10,2.7,{wave:'sub',modulation:1.2,flutter:.56}),
    layer(52,34,.48,.09,2.2,{wave:'sub',flutter:.48}),
    layer(620,320,.26,.10,2.9,{wave:'tri',modulation:1.3,flutter:.68}),
  ],[
    sporeWind,
    layer(2200,760,.56,.12,2.5,{delay:.11,noiseType:'pink',filter:'lp',flutter:.62}),
  ],{drive:1.65,reverb:.44,reverbTime:1.05}),

  bloomFusion:sound(.96,.85,2,[
    layer(420,98,.54,.22,1.3,{wave:'tri',modulation:1.28,flutter:.58}),
    layer(92,40,.72,.16,1.5,{wave:'sub',flutter:.45}),
    layer(48,36,.62,.20,1.4,{wave:'sub'}),
  ],[
    layer(2100,360,.92,.22,1.4,{noiseType:'brown',filter:'lp',flutter:.60}),
  ],{drive:1.85,reverb:.52,reverbTime:1.25}),

  bloomOpen:sound(.74,.84,2,[
    layer(94,210,.62,.06,2.2,{wave:'punch',modulation:1.2,flutter:.48}),
    layer(52,76,.54,.065,2.4,{wave:'sub'}),
    layer(240,720,.28,.075,2.6,{wave:'tri',modulation:1.1}),
  ],[
    layer(720,2900,.90,.05,2.4,{noiseType:'pink',filter:'lp',flutter:.60}),
  ],{drive:1.75,reverb:.48,reverbTime:1.15}),

  // 5★ Bloom Verdict: colossal toxic spore detonation with rolling sub-bass & wet echoing splatter
  bloomVerdict:sound(1.78,.95,2,[
    ...bubble,
    layer(84,28,.94,.002,3.0,{wave:'sub',punch:1.95,length:.95}),
    layer(48,24,.64,.012,2.3,{delay:.08,wave:'sub',length:1.25}),
    layer(134,52,.48,.005,3.8,{delay:.14,wave:'punch'}),
  ],[
    fizz,
    layer(1950,240,1.22,.003,2.9,{noiseType:'pink',filter:'lp',flutter:.58}),
    layer(480,68,1.30,.008,2.4,{noiseType:'brown',filter:'lp',flutter:.50}),
    layer(3600,620,.64,.02,2.6,{delay:.18,noiseType:'crackle',filter:'lp',flutter:.68}),
  ],{drive:2.3,reverb:.74,reverbTime:2.05,reverbTone:640,
    echo:[{delay:.25,gain:.38,pan:-.54,lp:620},{delay:.55,gain:.26,pan:.56,lp:420},{delay:.92,gain:.16,pan:-.40,lp:280}]}),

  bloomWilt:sound(.80,.68,2,[
    layer(280,68,.58,.055,2.9,{wave:'sub',modulation:.95,flutter:.58}),
  ],[
    layer(1950,260,.78,.06,2.7,{noiseType:'pink',filter:'lp',flutter:.62}),
  ],{drive:1.45,reverb:.42,reverbTime:1.0}),
};

const amberStart=['amberBrace','amberWard','amberLink','amberCitadel','amberAwaken'];
const amberRite=['amberCitadel','amberDraw','amberWard',null,'amberFall'];
const bloomPhases=['bloomHeart','bloomHeart','bloomHeart','bloomGrowth','bloomSpread','bloomSpread',
  'bloomSpread','bloomSpread','bloomSpread','bloomFusion',null,'bloomOpen',null,'bloomWilt'];
const bloomStages={launch:'bloomSpit',bomb:'bloomBurst',split:'bloomSplit',land:'bloomLand',
  child:'bloomChildBurst',grow:'bloomGrowth',pod:'bloomPodBlast',network:'bloomNetwork',verdict:'bloomVerdict'};

export class PlantAudio extends CuePlayer{
  constructor(audio,bus){
    const mix=audio.createGain();
    mix.gain.value=.88;
    mix.connect(bus);
    super(audio,mix,cues);
  }

  event(e,b,mirrored=false){
    if(e.kind===DOOM_SHROOM||e.type==='doomStage'||e.type==='doomBurst'||e.type==='doomDetonate'||e.type==='doomWipe'||
      e.type==='statusStart'&&e.feedback==='doomBurn'){
      playDoomCue(this,e,mirrored);
    }else if(e.kind===AMBER_NUT||e.type==='hit'&&e.feedback==='amberReflect'){
      this.amber(e,mirrored);
    }else if(e.kind===BLOOM||e.type==='bloomSkill'||e.type==='statusStart'&&e.status==='poison'){
      this.bloom(e,b,mirrored);
    }
  }

  amber(e,mirrored){
    switch(e.type){
     case 'skillStart':
      if(e.fortress)this.play(amberStart[e.star-1],e,mirrored);
      break;
     case 'fortressShieldLaunch':this.play('amberShieldLaunch',e,mirrored);break;
     case 'fortressShieldReturn':this.play('amberShieldReturn',e,mirrored);break;
     case 'fortressBlock':
      this.play('amberBlock',e,mirrored,{group:'amberBlock',window:.065,limit:2,gain:Math.min(1,.58+.14*Math.log10(1+e.amount))});
      break;
     case 'hit':this.play('amberReflect',e,mirrored,{group:'amberReflect',window:.06,limit:2});break;
     case 'fortressShieldLand':this.play('amberShieldHit',e,mirrored,{gain:.78});break;
     case 'fortressWeapon':this.play('amberWeapon',e,mirrored);break;
     case 'fortressFormation':this.play(e.stage===1?'amberWard':'amberSeal',e,mirrored);break;
     case 'fortressImpact':
      if(e.star===2)this.play('amberShieldHit',e,mirrored,{group:'amberHit',window:.052,limit:2});
      else this.play('amberPulse',e,mirrored,{group:'amberPulse',window:.075,limit:2,gain:e.star===3?.80:1.02,pitch:e.star===4?.78:1});
      break;
     case 'fortressRiteBeat':this.play(amberRite[e.stage-1],e,mirrored,{variation:0});break;
     case 'fortressRiteLand':this.play('amberGround',e,mirrored,{pitch:1.05-.09*e.index,variation:0});break;
     case 'fortressVerdict':this.play('amberVerdict',e,mirrored,{variation:0});break;
     case 'fortressRenew':this.play('amberRenew',e,mirrored,{group:'amberRenew',window:.14,variation:0});break;
     case 'fortressRecall':this.play('amberRecall',e,mirrored,{variation:0});break;
    }
  }

  bloom(e,b,mirrored){
    switch(e.type){
     case 'attack':
      if(e.star===3)this.play('bloomLoad',e,mirrored);
      break;
     case 'skillStart':
      this.play(e.star>=4?'bloomPressure':'bloomLoad',e,mirrored,{pitch:e.star===5?.82:1});
      break;
     case 'mouthRelease':
      if(e.mode==='firework')this.play('bloomFireworkLift',e,mirrored,{variation:0});
      break;
     case 'toxicFirework':case 'toxicZone':
      this.play('bloomFireworkBurst',e,mirrored,{gain:e.type==='toxicZone'?.76:1});
      break;
     case 'toxicSplash':this.play('bloomFireworkSplash',e,mirrored,{variation:0});break;
     case 'statusStart':
      if(e.feedback==='bloomPoison'||b?.zones?.some(zone=>zone.source===e.source))
        this.play('bloomToxicContact',e,mirrored,{group:'bloomToxicContact',window:.095,limit:2});
      break;
     case 'bloomSkill':{
      if(e.cue==='phase'){
        const cue=bloomPhases[e.stage];
        const pitch=e.stage<3?1+.09*e.stage:e.stage>=5&&e.stage<=8?1-.07*(e.stage-5):1;
        this.play(cue,e,mirrored,{pitch,variation:0});
      }else{
        let gain=1,pitch=1;
        if(e.cue==='child')pitch=1+.025*(e.index%4);
        if(e.cue==='pod'){gain=.68+e.index*.018;pitch=1.10-e.index*.022;}
        if(e.cue==='grow')gain=.52;
        if(e.cue==='launch'&&e.star===2)pitch=.78;
        this.play(bloomStages[e.cue],e,mirrored,{gain,pitch});
      }
      break;
     }
    }
  }
}
