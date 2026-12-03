import {cueLayer as layer,cueSound as sound} from './cue-player.js';

// Doom-shroom (毁灭菇) 1–5★ Audio Redesign:
// Deep, subterranean sub-bass booms, tectonic brown-noise shockwaves, rolling crater echoes & cavernous reverb tails.
// Zero thin/brittle snaps — pure chest-shaking weight and echoing aftermath!

const deepBoom=(delay,length,from,to,level,punch=1.65)=>[
  layer(from,to,level,.002,3.4,{delay,length,wave:'sub',punch,punchMs:.028}),
  layer(from*1.45,to*1.35,level*.44,.003,5.2,{delay,length:length*.72,wave:'punch',modulation:.48}),
];
const rumble=(delay,length,from,to,level,attack=.04)=>
  layer(from,to,level,attack,2.2,{delay,length,noiseType:'brown',filter:'lp',q:1.15});
const blastWave=(delay,length,from,to,level,attack=.004)=>
  layer(from,to,level,attack,2.8,{delay,length,noiseType:'pink',filter:'lp',q:1.25});
const rockSnap=layer(980,175,.82,.001,6.4,{length:.18,noiseType:'pink',filter:'bp',q:1.4});
const debrisRoll=layer(620,88,.76,.012,2.9,{delay:.06,noiseType:'crackle',filter:'lp',flutter:.52});
const subAftershock=[
  layer(48,25,.66,.06,1.8,{delay:.12,wave:'sub'}),
  layer(82,36,.34,.08,2.4,{delay:.22,wave:'tri',flutter:.22}),
];

export const doomCues={
  doomCharge:sound(.78,.74,3,[
    layer(52,96,.68,.18,2.0,{wave:'sub',modulation:.45}),
    layer(112,174,.32,.14,2.8,{wave:'tri',flutter:.45}),
  ],[
    rumble(0,.76,180,520,.82,.14),
    blastWave(.08,.68,360,920,.46,.16),
  ],{drive:1.75,reverb:.42,reverbTime:1.1,reverbTone:560}),

  doomPulse:sound(.34,.72,4,[
    layer(108,38,.78,.004,4.6,{length:.24,wave:'sub',punch:1.3}),
    layer(74,34,.52,.006,4.0,{delay:.082,length:.22,wave:'sub'}),
  ],[
    rumble(0,.30,420,95,.88,.005),
  ],{drive:1.75,reverb:.36,reverbTime:.8,reverbTone:620}),

  doomShardLaunch:sound(.44,.76,3,[
    layer(124,46,.62,.003,4.6,{wave:'sub',punch:1.1}),
    layer(240,118,.30,.006,4.8,{wave:'wood',modulation:.62}),
  ],[
    blastWave(0,.40,860,185,1.02,.005),
    rumble(.02,.38,340,92,.82,.01),
  ],{drive:1.68,reverb:.32,reverbTime:.75,reverbTone:750}),

  // 1★ & 2★ Center Detonation: heavy subterranean thump + crater echo
  doomCenter:sound(1.38,.94,3,[
    ...deepBoom(0,.58,92,34,.86,1.75),
    ...deepBoom(.18,.68,68,29,.48,1.0),
    ...subAftershock,
  ],[
    rockSnap,
    blastWave(0,.62,760,130,1.18,.003),
    rumble(.04,1.25,380,62,1.28,.012),
    debrisRoll,
  ],{drive:2.15,reverb:.62,reverbTime:1.55,reverbTone:580,
    echo:[{delay:.22,gain:.34,pan:-.48,lp:540},{delay:.48,gain:.22,pan:.50,lp:360}]}),

  doomShard:sound(.28,.64,8,[
    layer(210,74,.52,.002,5.6,{wave:'punch',punch:1.1}),
    layer(940,420,.24,.002,6.8,{wave:'wood'}),
  ],[
    layer(2400,420,.78,.001,6.2,{noiseType:'pink',filter:'lp',q:1.3}),
    rumble(0,.22,480,110,.62,.003),
  ],{drive:1.55,reverb:.26,reverbTime:.55,reverbTone:920}),

  doomVent:sound(.42,.72,7,[
    layer(106,48,.58,.006,4.6,{wave:'sub',modulation:.55}),
  ],[
    blastWave(0,.38,480,1420,.88,.012),
    rumble(0,.40,320,84,.86,.008),
  ],{drive:1.75,reverb:.38,reverbTime:.85,reverbTone:700}),

  doomGather:sound(.78,.78,3,[
    layer(164,44,.64,.16,1.8,{wave:'sub',modulation:.85,flutter:.42}),
    layer(58,29,.72,.12,2.1,{wave:'sub'}),
  ],[
    rumble(0,.74,620,96,1.02,.12),
    blastWave(.06,.68,1400,210,.68,.12),
  ],{drive:1.85,reverb:.48,reverbTime:1.15,reverbTone:520}),

  // 3★ Core Detonation: massive deep seismic boom + echoing crater shockwave
  doomCore:sound(1.98,.95,2,[
    ...deepBoom(0,.72,88,30,.92,1.9),
    ...deepBoom(.20,.84,64,26,.58,1.1),
    ...subAftershock,
  ],[
    rockSnap,
    blastWave(0,.78,820,120,1.24,.003),
    rumble(.03,1.65,420,54,1.38,.01),
    rumble(.46,1.38,240,44,1.02,.14),
    debrisRoll,
  ],{drive:2.35,reverb:.72,reverbTime:1.85,reverbTone:520,
    echo:[{delay:.24,gain:.38,pan:-.52,lp:560},{delay:.54,gain:.28,pan:.54,lp:380},{delay:.90,gain:.18,pan:-.38,lp:260}]}),

  doomMaterialize:sound(1.26,.76,2,[
    layer(42,58,.74,.24,1.9,{wave:'sub',flutter:.38}),
    layer(88,128,.44,.18,2.4,{wave:'tri',modulation:.72}),
    layer(184,136,.24,.14,3.4,{wave:'wood',modulation:.55}),
  ],[
    rumble(0,1.22,220,640,.92,.22),
  ],{drive:1.8,reverb:.55,reverbTime:1.4,reverbTone:540}),

  doomRain:sound(1.20,.74,2,[
    layer(46,34,.62,.07,1.8,{wave:'sub',flutter:.42}),
    layer(102,64,.34,.12,2.4,{wave:'tri',modulation:.48}),
  ],[
    rumble(0,1.16,580,104,.94,.10),
    blastWave(.06,1.08,1620,260,.62,.12),
  ],{drive:1.72,reverb:.48,reverbTime:1.15,reverbTone:640}),

  doomMeteor:sound(.42,.68,7,[
    layer(112,38,.74,.002,5.0,{wave:'sub',punch:1.5}),
    layer(290,94,.34,.005,5.2,{wave:'punch'}),
  ],[
    rockSnap,
    rumble(0,.38,480,82,.96,.004),
  ],{drive:1.85,reverb:.38,reverbTime:.85,reverbTone:620}),

  doomFault:sound(.38,.64,7,[
    layer(88,42,.62,.005,4.2,{wave:'sub',modulation:.58}),
  ],[
    rumble(0,.36,520,96,.98,.004),
    layer(1680,260,.64,.003,5.8,{noiseType:'crackle',filter:'lp'}),
  ],{drive:1.78,reverb:.34,reverbTime:.75,reverbTone:640}),

  doomCollapse:sound(.76,.78,2,[
    layer(156,36,.72,.10,1.65,{wave:'sub',modulation:1.05,flutter:.48}),
    layer(54,28,.76,.16,2.2,{wave:'sub'}),
  ],[
    rumble(0,.72,640,86,1.12,.10),
    blastWave(.04,.64,1750,210,.78,.10),
  ],{drive:2.05,reverb:.55,reverbTime:1.35,reverbTone:520}),

  doomFracture:sound(.62,.84,2,[
    layer(128,44,.76,.002,3.8,{wave:'sub',punch:1.55}),
    layer(66,32,.74,.012,3.0,{wave:'sub'}),
  ],[
    rockSnap,
    rumble(0,.58,520,76,1.14,.006),
  ],{drive:2.05,reverb:.50,reverbTime:1.2,reverbTone:580}),

  // 4★ Cataclysm Detonation: rolling twin seismic blasts + thunderous canyon echoes
  doomCataclysm:sound(2.68,.96,2,[
    ...deepBoom(0,.82,84,28,.94,1.95),
    ...deepBoom(.18,.92,66,26,.66,1.25),
    ...deepBoom(.52,1.02,54,24,.54,.9),
    ...subAftershock,
  ],[
    rockSnap,
    blastWave(0,.88,880,118,1.32,.003),
    rumble(.02,1.95,460,52,1.44,.008),
    rumble(.46,1.72,280,44,1.18,.08),
    rumble(1.06,1.48,180,36,.92,.14),
    debrisRoll,
  ],{drive:2.45,reverb:.78,reverbTime:2.05,reverbTone:490,
    echo:[{delay:.25,gain:.42,pan:-.55,lp:560},{delay:.54,gain:.32,pan:.56,lp:390},{delay:.92,gain:.22,pan:-.42,lp:260}]}),

  doomEmbers:sound(1.04,.58,2,[
    layer(74,36,.42,.06,2.6,{wave:'sub'}),
  ],[
    layer(1320,380,.68,.06,2.2,{noiseType:'crackle',filter:'lp',flutter:.70}),
    rumble(.06,.92,380,96,.62,.08),
  ],{drive:1.45,reverb:.36,reverbTime:.85,reverbTone:820}),

  doomBurnContact:sound(.22,.48,6,[
    layer(192,84,.28,.003,5.2,{wave:'punch'}),
  ],[
    layer(2450,520,.78,.004,4.6,{noiseType:'crackle',filter:'lp',flutter:.62}),
  ],{drive:1.4,reverb:.18,reverbTime:.35}),

  doomIgnition:sound(.42,.80,2,[
    layer(134,360,.52,.058,1.6,{wave:'saw',modulation:.95}),
    layer(48,86,.62,.072,1.9,{wave:'sub'}),
  ],[
    rumble(0,.40,260,1240,.98,.042),
    blastWave(.04,.36,620,2480,.74,.05),
  ],{drive:1.95,reverb:.46,reverbTime:1.05,reverbTone:760}),

  // Pre-detonation blinding flash + vacuum shock
  doomFlash:sound(.62,.94,2,[
    ...deepBoom(0,.52,116,32,.92,1.85),
    layer(68,28,.54,.014,2.6,{wave:'sub'}),
  ],[
    layer(1350,210,1.22,.001,4.8,{length:.28,noiseType:'pink',filter:'lp'}),
    rumble(0,.56,520,82,1.38,.003),
  ],{drive:2.25,reverb:.58,reverbTime:1.35,reverbTone:620}),

  // 5★ FULL-SCREEN DOOM-SHROOM DETONATION:
  // Colossal low-frequency sub-bass drop + saturated tectonic brown-noise shockwave + rolling thunder + long cavernous echo tail!
  doomWipe:sound(3.85,1.0,2,[
    ...deepBoom(0,.95,82,24,.98,2.15),
    ...deepBoom(.22,1.05,66,23,.72,1.35),
    ...deepBoom(.62,1.18,54,22,.56,1.0),
    ...deepBoom(1.22,1.25,46,21,.42,.75),
    ...subAftershock,
    layer(38,22,.64,.12,1.45,{delay:.14,length:3.35,wave:'sub',flutter:.18}),
  ],[
    layer(1120,165,1.08,.001,4.4,{length:.26,noiseType:'pink',filter:'lp',q:1.2}),
    blastWave(0,.98,740,98,1.38,.003),
    rumble(.02,2.15,480,48,1.52,.006),
    rumble(.24,2.25,340,42,1.36,.06),
    rumble(.72,2.35,240,36,1.22,.12),
    rumble(1.38,2.10,175,32,.98,.16),
    rumble(2.05,1.72,128,28,.72,.20),
    debrisRoll,
  ],{
    drive:2.65,
    reverb:.84,
    reverbTime:2.45,
    reverbTone:460,
    tail:1.45,
    echo:[
      {delay:.26,gain:.46,pan:-.58,lp:620},
      {delay:.58,gain:.36,pan:.60,lp:430},
      {delay:.98,gain:.27,pan:-.46,lp:300},
      {delay:1.46,gain:.19,pan:.42,lp:215},
    ],
  }),

  doomRestore:sound(.76,.68,2,[
    layer(76,38,.58,.038,3.2,{wave:'sub'}),
    layer(156,88,.28,.015,3.8,{delay:.09,wave:'tri'}),
  ],[
    rumble(0,.70,740,145,.86,.03),
  ],{drive:1.55,reverb:.44,reverbTime:1.1,reverbTone:680}),
};

const stageCues={launch:'doomShardLaunch',gather:'doomGather',materialize:'doomMaterialize',rain:'doomRain',
  collapse:'doomCollapse',embers:'doomEmbers',ignition:'doomIgnition',restore:'doomRestore'};
const burstCues={center:'doomCenter',shard:'doomShard',vent:'doomVent',core:'doomCore',meteor:'doomMeteor',
  fault:'doomFault',fracture:'doomFracture',cataclysm:'doomCataclysm'};

export function playDoomCue(player,e,mirrored){
  switch(e.type){
   case 'skillStart':
    player.play('doomCharge',e,mirrored,{pitch:e.star>=4?.76:.96,gain:e.star>=4?1.04:.86});
    break;
   case 'doomStage':
    if(e.cue==='pulse'){
      const power=e.star>=4?.88+e.index*.07:.66+e.index*.12;
      player.play('doomPulse',e,mirrored,{pitch:e.star>=4?.76+e.index*.04:.98+e.index*.06,gain:power});
    }else player.play(stageCues[e.cue],e,mirrored,{variation:0});
    break;
   case 'doomBurst':
    player.play(burstCues[e.cue],e,mirrored,{gain:e.star===2&&e.cue==='center'?1.04:.96});
    break;
   case 'doomDetonate':player.play('doomFlash',e,mirrored,{variation:0});break;
   case 'doomWipe':player.play('doomWipe',{...e,x:0},mirrored,{variation:0});break;
   case 'statusStart':
    player.play('doomBurnContact',e,mirrored,{group:'doomBurnContact',window:.09,limit:2});
    break;
  }
}
