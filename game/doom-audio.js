import {cueLayer as layer,cueSound as sound} from './cue-player.js';

const stoneCrack=layer(2510,360,1.18,.001,6.2,{length:.19});
const rubble=layer(1140,138,.78,.008,3.8,{delay:.052,flutter:.62});
// The drum membrane has a short upper mode, followed by slower overlapping thunder rolls.
const drum=(delay,length,from,to,level)=>[
  layer(from,to,level,.003,4.5,{delay,length}),
  layer(from*1.62,to*1.72,level*.34,.002,7.6,{delay,length:length*.66,modulation:.55}),
];
const thunder=(delay,length,from,to,level,attack=.05)=>layer(from,to,level,attack,2.9,{delay,length});
const lowerImpact=drum(0,.37,105,48,.72);
const craterTail=[
  layer(55,33,.38,.08,2.3,{delay:.10}),
  layer(108,58,.23,.06,3.3,{delay:.16,flutter:.23}),
];

export const doomCues={
  doomCharge:sound(.65,.64,3,[layer(77,128,.46,.17,2.3,{modulation:.52}),
    layer(155,230,.19,.13,3.2,{flutter:.64})],[layer(467,1490,.57,.10,2.8,{flutter:.56})]),
  doomPulse:sound(.25,.62,4,[layer(137,59,.63,.005,5.4,{length:.19}),
    layer(92,58,.36,.005,4.6,{delay:.071,length:.15})],[layer(950,369,.57,.004,5.6)]),
  doomShardLaunch:sound(.39,.72,3,[layer(142,63,.48,.004,5.2),layer(287,152,.24,.007,4.9,{modulation:.73})],
    [layer(910,246,1.14,.005,4.2,{flutter:.49}),layer(433,172,.72,.014,4.4)]),
  doomCenter:sound(1.04,.86,3,[...lowerImpact,...drum(.17,.45,81,43,.30),layer(67,39,.31,.02,3.4)],
    [stoneCrack,thunder(0,.48,860,176,1.21,.004),thunder(.18,.82,231,82,.94),rubble]),
  doomShard:sound(.23,.58,8,[layer(276,116,.44,.002,6.2),layer(1673,817,.23,.002,7.5)],
    [layer(4440,670,.93,.001,7,{flutter:.32})]),
  doomVent:sound(.32,.65,7,[layer(128,77,.46,.007,5.6,{modulation:.52})],
    [layer(590,2430,.90,.014,3.9,{flutter:.73}),layer(3011,586,.62,.003,6.8)]),
  doomGather:sound(.65,.73,3,[layer(206,62,.45,.16,1.9,{modulation:1.04,flutter:.51}),
    layer(73,43,.53,.12,2.4)],[layer(2210,290,.73,.13,2.5,{flutter:.54})]),
  doomCore:sound(1.62,.85,2,[...lowerImpact,...drum(.19,.55,89,42,.42),...craterTail],
    [stoneCrack,thunder(0,.58,1000,188,1.24,.005),thunder(.16,1.19,334,90,1.11),
      thunder(.55,.99,210,61,.82,.17),rubble]),
  doomMaterialize:sound(1.15,.71,2,[layer(48,62,.60,.26,2.15,{flutter:.47}),
    layer(103,142,.40,.19,2.5,{modulation:.91}),layer(229,176,.22,.15,3.6,{modulation:.66})],
    [layer(575,1240,.66,.23,2.1,{flutter:.75})]),
  doomRain:sound(1.13,.70,2,[layer(51,42,.48,.073,1.9,{flutter:.49}),
    layer(119,83,.29,.14,2.5,{modulation:.54})],[layer(2305,358,.66,.12,2.5,{flutter:.81})]),
  doomMeteor:sound(.32,.55,7,[layer(134,59,.63,.003,6.1),layer(396,126,.29,.006,5.4)],
    [stoneCrack,layer(684,219,.63,.007,4.8)]),
  doomFault:sound(.28,.52,7,[layer(106,71,.48,.007,4.8,{modulation:.64})],
    [layer(2700,352,.98,.003,6,{flutter:.72})]),
  doomCollapse:sound(.64,.73,2,[layer(201,48,.56,.11,1.76,{modulation:1.34,flutter:.57}),
    layer(63,39,.59,.19,2.7)],[layer(2800,285,.93,.13,2.25,{flutter:.68})]),
  doomFracture:sound(.49,.77,2,[layer(151,74,.55,.003,4.2),
    layer(76,44,.62,.015,3.3)],[stoneCrack,layer(993,166,.82,.009,3.1,{flutter:.66})]),
  doomCataclysm:sound(2.22,.88,2,[...lowerImpact,...drum(.15,.53,89,42,.44),
    ...drum(.47,.66,71,36,.37),...craterTail],
    [stoneCrack,thunder(0,.73,1100,210,1.36,.003),thunder(.12,1.35,482,99,1.16),
      thunder(.48,1.15,255,76,.98,.09),thunder(1.10,1.09,160,49,.76,.15)]),
  doomEmbers:sound(.97,.52,2,[layer(94,47,.28,.064,2.9)],
    [layer(1620,481,.69,.067,2.2,{flutter:.79}),layer(3880,673,.48,.018,4.6,{delay:.16,flutter:.77})]),
  doomBurnContact:sound(.19,.43,6,[layer(289,139,.22,.003,5.7)],
    [layer(3590,765,.82,.004,4.5,{flutter:.68})]),
  doomIgnition:sound(.32,.74,2,[layer(212,565,.48,.064,1.55,{modulation:1.32}),
    layer(59,99,.44,.082,2)],[layer(811,4270,.89,.048,1.65,{flutter:.60})]),
  doomFlash:sound(.46,.91,2,[...drum(0,.42,136,47,.80),layer(82,40,.28,.018,2.8)],
    [layer(1960,303,1.61,.001,5.7,{length:.23}),thunder(0,.46,683,136,1.58,.003)]),
  doomWipe:sound(3.44,.89,2,[...drum(0,.52,91,39,.80),...drum(.24,.62,78,35,.50),
    ...drum(.63,.82,70,33,.43),...drum(1.24,.81,64,32,.28),...craterTail,
    layer(41,30,.33,.17,2.0,{delay:.16,length:2.82})],
    [layer(1540,276,1.32,.001,5.3,{length:.23}),thunder(0,.79,1010,166,1.47,.003),
      thunder(.14,1.43,504,91,1.32,.066),thunder(.48,1.48,352,66,1.22,.13),
      thunder(1.04,1.24,232,63,1.04,.16),thunder(1.61,1.40,164,48,.94,.14),
      thunder(2.19,1.22,118,41,.67,.20)]),
  doomRestore:sound(.65,.64,2,[layer(95,50,.46,.039,3.6),layer(183,102,.23,.013,4.1,{delay:.096})],
    [layer(1348,321,.76,.029,3.7,{flutter:.67})]),
};

const stageCues={launch:'doomShardLaunch',gather:'doomGather',materialize:'doomMaterialize',rain:'doomRain',
  collapse:'doomCollapse',embers:'doomEmbers',ignition:'doomIgnition',restore:'doomRestore'};
const burstCues={center:'doomCenter',shard:'doomShard',vent:'doomVent',core:'doomCore',meteor:'doomMeteor',
  fault:'doomFault',fracture:'doomFracture',cataclysm:'doomCataclysm'};

export function playDoomCue(player,e,mirrored){
  switch(e.type){
   case 'skillStart':
    player.play('doomCharge',e,mirrored,{pitch:e.star>=4?.78:1,gain:e.star>=4?1:.83});
    break;
   case 'doomStage':
    if(e.cue==='pulse'){
      const power=e.star>=4?.84+e.index*.07:.62+e.index*.12;
      player.play('doomPulse',e,mirrored,{pitch:e.star>=4?.78+e.index*.04:1+e.index*.07,gain:power});
    }else player.play(stageCues[e.cue],e,mirrored,{variation:0});
    break;
   case 'doomBurst':
    player.play(burstCues[e.cue],e,mirrored,{gain:e.star===2&&e.cue==='center'?1:.93});
    break;
   case 'doomDetonate':player.play('doomFlash',e,mirrored,{variation:0});break;
   case 'doomWipe':player.play('doomWipe',{...e,x:0},mirrored,{variation:0});break;
   case 'statusStart':
    player.play('doomBurnContact',e,mirrored,{group:'doomBurnContact',window:.09,limit:2});
    break;
  }
}
