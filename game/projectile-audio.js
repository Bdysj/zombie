import {CACTUS} from './cactus-skill.js';
import {PLANTS} from './config.js';
import {CuePlayer,cueLayer as layer,cueSound as sound} from './cue-player.js';

// Weighty, chesty, punchy botanical projectile audio — deep low-mid thump + warm tube resonance + air expulsion.
const cues={
  windup:sound(.16,.46,4,[
    layer(74,132,.36,.055,1.8,{wave:'sub'}),
    layer(165,248,.18,.048,2.4,{wave:'wood'}),
  ],[
    layer(340,760,.48,.055,2.0,{noiseType:'pink',filter:'lp',q:1.3}),
  ],{drive:1.25}),

  // Signature normal plant firing cue: rich pneumatic THWUMP-POP (deep sub punch + hollow stem + pressurized air)
  launch:sound(.23,.82,8,[
    layer(156,48,.78,.002,5.8,{wave:'sub',punch:1.45,punchMs:.016}),
    layer(292,106,.42,.003,6.2,{wave:'wood',modulation:.36,fmRatio:1.52}),
    layer(480,190,.16,.002,8.5,{wave:'punch'}),
  ],[
    layer(1380,250,.86,.002,5.2,{noiseType:'pink',filter:'lp',q:1.35}),
    layer(380,96,.62,.004,4.8,{noiseType:'brown',filter:'lp',q:.95}),
  ],{drive:1.58,reverb:.14,reverbTime:.28,reverbTone:1200}),

  // Pressurized jet / exhale / acid / beam release
  jet:sound(.42,.78,6,[
    layer(118,42,.68,.004,4.6,{wave:'sub',punch:1.15,length:.28}),
    layer(196,86,.34,.014,3.8,{wave:'saw',modulation:.55,flutter:.35}),
  ],[
    layer(920,230,1.08,.005,3.2,{noiseType:'pink',filter:'lp',q:1.3,flutter:.42}),
    layer(360,82,.82,.016,2.9,{noiseType:'brown',filter:'lp',delay:.035}),
  ],{drive:1.65,reverb:.24,reverbTime:.55,reverbTone:950}),

  // Heavy artillery / Cob Cannon mortar / 5★ Cactus lance KA-THOOM
  heavyDischarge:sound(.78,.94,4,[
    layer(96,28,.92,.002,3.4,{wave:'sub',punch:1.85,punchMs:.024,length:.60}),
    layer(188,62,.48,.003,4.8,{wave:'punch',modulation:.62}),
    layer(62,30,.52,.018,2.6,{wave:'sub',delay:.04,length:.65}),
  ],[
    layer(880,145,1.26,.002,3.3,{noiseType:'pink',filter:'lp',q:1.15}),
    layer(340,56,1.18,.005,2.4,{noiseType:'brown',filter:'lp'}),
    layer(2200,420,.44,.001,6.4,{noiseType:'crackle',filter:'bp',length:.18}),
  ],{drive:2.15,reverb:.52,reverbTime:1.25,reverbTone:680,echo:[{delay:.19,gain:.30,pan:-.45,lp:580},{delay:.41,gain:.18,pan:.48,lp:390}]}),

  // Thick, satisfying organic body impact (low-mid thud + juicy smack)
  impact:sound(.18,.84,8,[
    layer(184,54,.68,.0015,6.8,{wave:'punch',punch:1.35,punchMs:.012}),
    layer(365,132,.32,.002,7.6,{wave:'wood'}),
  ],[
    layer(1850,310,.96,.0015,5.4,{noiseType:'pink',filter:'lp',q:1.35}),
    layer(420,105,.64,.002,5.6,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.62,reverb:.14,reverbTime:.26,reverbTone:1100}),

  // Heavy metallic helmet / shield CLANG-THUD
  armor:sound(.26,.76,6,[
    layer(162,60,.52,.0015,6.4,{wave:'sub',punch:1.1}),
    layer(492,388,.36,.001,4.8,{wave:'metal'}),
    layer(1460,1340,.22,.001,5.2,{wave:'metal',delay:.006}),
  ],[
    layer(3200,820,.78,.001,7.8,{noiseType:'pink',filter:'bp',q:1.8}),
  ],{drive:1.45,reverb:.24,reverbTime:.45,reverbTone:1800}),

  // Cushioned block / umbrella catch / deflection WHUMP
  intercept:sound(.21,.72,4,[
    layer(240,78,.54,.003,5.4,{wave:'wood',punch:.85}),
    layer(480,210,.22,.004,6.2,{wave:'tri'}),
  ],[
    layer(1450,320,.84,.005,5.2,{noiseType:'pink',filter:'lp',q:1.2}),
  ],{drive:1.35,reverb:.16,reverbTime:.32}),

  stormStart:sound(.36,.68,3,[
    layer(64,126,.48,.055,1.8,{wave:'sub'}),
    layer(152,218,.26,.048,2.4,{wave:'wood'}),
  ],[
    layer(440,1260,.74,.048,2.2,{noiseType:'pink',filter:'lp',q:1.2}),
  ],{drive:1.38,reverb:.26,reverbTime:.55}),

  stormEnd:sound(.29,.58,3,[
    layer(248,72,.44,.006,4.0,{wave:'sub'}),
  ],[
    layer(1520,340,.68,.009,3.8,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.3,reverb:.24,reverbTime:.48}),
};

const volley={group:'volley',gain:.52};
const contact={group:'contact',gain:.64,window:.048,limit:3};
const lob={pitch:.78,gain:1.08};
const jets=new Set(['classicWindLaunch','frostExhale','threepeaterBeam','seaPressureFire','gloomWave','gatlingRelease','chompAcidLaunch']);
const shots=new Set(['plantSkillMuzzle','starScatter','starMeteorLaunch']);

const plantPitch={
  pea:.96,frost:.90,'classic-repeater':1.02,'classic-gatling-pea':1.06,'classic-threepeater':.94,
  'classic-split-pea':.98,'classic-cactus':1.12,'classic-puff-shroom':.90,'classic-sea-shroom':.88,
  'classic-scaredy-shroom':.96,'classic-starfruit':1.08,'classic-cattail':1.10,
  'classic-cabbage-pult':.80,'classic-kernel-pult':.86,'classic-melon-pult':.72,'classic-winter-melon':.70,
};

export class ProjectileAudio extends CuePlayer{
  constructor(audio,bus){
    super(audio,bus,cues);
  }
  event(e,mirrored=false){
    if(jets.has(e.type)){
      this.play('jet',e,mirrored,{pitch:e.star>=4?.80:.96});
      return;
    }
    if(shots.has(e.type)||e.type==='threepeaterMuzzle'&&e.head===0){
      this.play('launch',e,mirrored,{pitch:plantPitch[e.kind]??1});
      return;
    }
    switch(e.type){
     case 'attack':
      if(e.kind==='pea')this.play('windup',e,mirrored);
      if(e.kind===CACTUS)this.play(e.star===5?'heavyDischarge':'launch',e,mirrored,{pitch:e.star===5?.92:1.10});
      break;
     case 'fire':
      if(Object.hasOwn(PLANTS,e.kind)&&e.kind!==CACTUS&&e.mouthUntil===undefined)
        this.play('launch',e,mirrored,e.mode==='almanacArc'||e.mode==='lob'
          ?{pitch:plantPitch[e.kind]??lob.pitch,gain:lob.gain}:{pitch:plantPitch[e.kind]??1});
      break;
     case 'mouthRelease':
      if(Object.hasOwn(PLANTS,e.kind)&&e.mode!=='firework')
        this.play('launch',e,mirrored,e.mode==='radial'?volley:e.mode==='frostArc'?lob:{pitch:plantPitch[e.kind]??1});
      break;
     case 'cobLaunch':
      this.play('heavyDischarge',e,mirrored,{pitch:e.star>=4?.78:.92,gain:1.12});
      break;
     case 'melonLaunch':this.play('launch',e,mirrored,{pitch:e.kind==='classic-winter-melon'?.70:.74,gain:1.10});break;
     case 'projectileContact':
      if(e.kind==='pea')this.play(e.surface==='body'?'impact':e.surface,e,mirrored,e.mode==='radial'?contact:undefined);
      break;
     case 'skillStart':
      if(e.kind==='pea')this.play('stormStart',e,mirrored);
      break;
     case 'radialPulse':
      if(e.released)this.play('launch',e,mirrored,volley);
      break;
     case 'skillEnd':
      if(e.kind==='pea')this.play('stormEnd',e,mirrored);
      break;
    }
  }
}
