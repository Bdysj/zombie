import {CACTUS} from './cactus-skill.js';
import {PLANTS} from './config.js';
import {CuePlayer,cueLayer as layer,cueSound as sound} from './cue-player.js';

// Dry pressure and a short body give different projectiles the same weight at release.
const cues={
  windup:{
    duration:.16,gain:.42,voices:4,
    tones:[{from:88,to:146,level:.25,attack:.064,decay:1.4}],
    noise:[{from:405,to:806,level:.48,attack:.07,decay:1.5}],
  },
  launch:sound(.21,.69,6,[layer(132,55,.58,.002,6.3),
    layer(245,104,.28,.004,6.2,{modulation:.55})],
    [layer(1000,246,1.05,.003,4.7,{flutter:.35}),
      layer(485,164,.59,.008,5.1)]),
  jet:sound(.37,.67,6,[layer(115,48,.57,.003,5.4,{length:.22}),
    layer(154,97,.29,.017,3.9,{modulation:.77,flutter:.46})],
    [layer(826,267,1.19,.006,3.5,{flutter:.57}),
      layer(464,183,.72,.020,3.2,{delay:.047})]),
  heavyDischarge:sound(.55,.77,4,[layer(109,43,.61,.003,4.3,{length:.39}),
    layer(203,88,.29,.004,5.6,{modulation:.74})],
    [layer(1020,221,1.37,.003,3.9),layer(565,148,.93,.021,3.3,{delay:.045,flutter:.44})]),
  impact:{
    duration:.155,gain:.78,voices:6,
    tones:[{from:226,to:102,level:.37,attack:.002,decay:7.6},
      {from:860,to:595,level:.10,attack:.006,decay:4.8}],
    noise:[{from:3410,to:715,level:1.08,attack:.0015,decay:5.1},
      {from:4800,to:970,level:.46,attack:.002,decay:6.5,delay:.025}],
  },
  armor:{
    duration:.215,gain:.65,voices:4,
    tones:[{from:531,to:418,level:.25,attack:.002,decay:5},
      {from:1753,to:1695,level:.17,attack:.0015,decay:4.5},
      {from:2860,to:2690,level:.10,attack:.001,decay:7}],
    noise:[{from:4370,to:1240,level:.86,attack:.0015,decay:9}],
  },
  intercept:{
    duration:.18,gain:.66,voices:4,
    tones:[{from:350,to:108,level:.32,attack:.003,decay:5}],
    noise:[{from:2100,to:410,level:.96,attack:.008,decay:5.8}],
  },
  stormStart:{
    duration:.29,gain:.59,voices:3,
    tones:[{from:68,to:119,level:.36,attack:.055,decay:1.6},
      {from:156,to:116,level:.19,attack:.052,decay:2.6}],
    noise:[{from:491,to:1195,level:.72,attack:.05,decay:2.6}],
  },
  stormEnd:{
    duration:.24,gain:.51,voices:3,
    tones:[{from:287,to:85,level:.28,attack:.007,decay:4.2}],
    noise:[{from:1900,to:480,level:.69,attack:.011,decay:3.9}],
  },
};

const volley={group:'volley',gain:.47};
const contact={group:'contact',gain:.58,window:.048,limit:3};
const lob={pitch:.85,gain:1.04};
const jets=new Set(['classicWindLaunch','frostExhale','threepeaterBeam','seaPressureFire','gloomWave','gatlingRelease','chompAcidLaunch']);
const shots=new Set(['plantSkillMuzzle','starScatter','starMeteorLaunch']);

export class ProjectileAudio extends CuePlayer{
  constructor(audio,bus){
    super(audio,bus,cues);
  }
  event(e,mirrored=false){
    if(jets.has(e.type)){
      this.play('jet',e,mirrored,{pitch:e.star>=4?.84:1});
      return;
    }
    if(shots.has(e.type)||e.type==='threepeaterMuzzle'&&e.head===0){
      this.play('launch',e,mirrored);
      return;
    }
    switch(e.type){
     case 'attack':
      if(e.kind==='pea')this.play('windup',e,mirrored);
      if(e.kind===CACTUS)this.play(e.star===5?'heavyDischarge':'launch',e,mirrored);
      break;
     case 'fire':
      if(Object.hasOwn(PLANTS,e.kind)&&e.kind!==CACTUS&&e.mouthUntil===undefined)
        this.play('launch',e,mirrored,e.mode==='almanacArc'||e.mode==='lob'?lob:undefined);
      break;
     case 'mouthRelease':
      if(Object.hasOwn(PLANTS,e.kind)&&e.mode!=='firework')
        this.play('launch',e,mirrored,e.mode==='radial'?volley:e.mode==='frostArc'?lob:undefined);
      break;
     case 'cobLaunch':
      this.play('heavyDischarge',e,mirrored,{pitch:e.star>=4?.84:1});
      break;
     case 'melonLaunch':this.play('launch',e,mirrored,lob);break;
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
