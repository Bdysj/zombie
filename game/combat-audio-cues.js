import {cueLayer as layer,cueSound as sound} from './cue-player.js';
import {characterCues} from './character-audio-profiles.js';
import {statusAudioCues} from './status-audio-cues.js';

// Complete studio-synthesized combat & skill SFX bank covering:
// - All normal plant projectile impacts & zombie melee bites/claws/shield clangs
// - All 27 classic/original plants (1–5★ skills)
// - All 28 zombies (1–5★ skills including Yeti, Zomboni, Bobsled, Digger, Balloon, Pogo, Bungee,
//   Jack-in-the-box, Flag, Dancing/Backup, Dolphin, Snorkel, Mire, Newspaper, Pole, Red, Imp, Chibi,
//   Conehead, Buckethead, Ducky variants, Normal, Charger, Shield, Shell)

const echoHeavy=(lp=600)=>[{delay:.23,gain:.38,pan:-.52,lp},{delay:.52,gain:.26,pan:.54,lp:lp*.68},{delay:.88,gain:.16,pan:-.40,lp:lp*.48}];
const echoMed=(lp=780)=>[{delay:.19,gain:.28,pan:-.45,lp},{delay:.42,gain:.16,pan:.48,lp:lp*.70}];

export const combatCues={
  // ============ NORMAL IMPACTS, BITES, SHIELDS & CORE HITS ============
  peaHit:sound(.18,.74,8,[
    layer(178,52,.64,.0015,6.6,{wave:'punch',punch:1.3,punchMs:.012}),
    layer(355,128,.30,.002,7.4,{wave:'wood'}),
  ],[
    layer(1760,290,.90,.0015,5.4,{noiseType:'pink',filter:'lp',q:1.3}),
    layer(390,96,.60,.002,5.6,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.58,reverb:.14,reverbTime:.26}),

  iceHit:sound(.26,.76,7,[
    layer(142,48,.58,.0015,5.8,{wave:'sub',punch:1.2}),
    layer(1180,520,.38,.001,5.2,{wave:'glass'}),
    layer(2480,1420,.22,.001,6.0,{wave:'glass',delay:.008}),
  ],[
    layer(3100,620,.88,.001,5.8,{noiseType:'crackle',filter:'lp'}),
  ],{drive:1.55,reverb:.40,reverbTime:.85,reverbTone:2400}),

  thornHit:sound(.17,.74,8,[
    layer(196,64,.52,.001,6.8,{wave:'punch',punch:1.25}),
    layer(940,340,.34,.001,7.2,{wave:'wood'}),
  ],[
    layer(3400,760,.94,.001,6.6,{noiseType:'pink',filter:'bp',q:1.5}),
  ],{drive:1.58,reverb:.18,reverbTime:.32}),

  melonHit:sound(.32,.84,9,[
    layer(118,38,.82,.0015,4.8,{wave:'sub',punch:1.6}),
    layer(245,92,.44,.002,5.8,{wave:'wood'}),
  ],[
    layer(1420,240,1.08,.002,4.2,{noiseType:'pink',filter:'lp',flutter:.34}),
    layer(420,86,.92,.004,4.0,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.88,reverb:.32,reverbTime:.65,reverbTone:880}),

  winterMelonHit:sound(.38,.86,9,[
    layer(112,36,.84,.0015,4.6,{wave:'sub',punch:1.65}),
    layer(1360,540,.38,.001,4.8,{wave:'glass'}),
    layer(2650,1520,.24,.002,5.6,{wave:'glass',delay:.01}),
  ],[
    layer(2800,460,.98,.001,4.6,{noiseType:'crackle',filter:'lp'}),
    layer(420,82,.92,.005,3.8,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.88,reverb:.48,reverbTime:1.05,reverbTone:2200}),

  leafThud:sound(.22,.74,7,[
    layer(152,52,.66,.002,5.8,{wave:'wood',punch:1.25}),
    layer(320,138,.30,.003,6.4,{wave:'wood'}),
  ],[
    layer(1360,280,.88,.002,5.2,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.52,reverb:.20,reverbTime:.38}),

  kernelHit:sound(.19,.70,8,[
    layer(265,98,.54,.0015,6.4,{wave:'wood',punch:1.1}),
    layer(540,210,.26,.002,7.2,{wave:'tri'}),
  ],[
    layer(1880,440,.78,.002,5.6,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.45,reverb:.18,reverbTime:.34}),

  butterSplat:sound(.26,.76,6,[
    layer(164,54,.68,.002,5.2,{wave:'punch',modulation:.72,punch:1.2}),
    layer(420,140,.28,.006,5.6,{wave:'tri',modulation:.95}),
  ],[
    layer(1560,290,.96,.003,4.6,{noiseType:'pink',filter:'lp',flutter:.46}),
  ],{drive:1.6,reverb:.22,reverbTime:.42}),

  sporeHit:sound(.21,.70,8,[
    layer(168,62,.58,.002,6.0,{wave:'punch',modulation:.55,punch:1.1}),
    layer(390,152,.28,.004,6.4,{wave:'wood'}),
  ],[
    layer(1640,340,.86,.002,5.0,{noiseType:'pink',filter:'lp',flutter:.36}),
  ],{drive:1.48,reverb:.24,reverbTime:.46}),

  starHit:sound(.22,.72,8,[
    layer(192,68,.54,.0015,6.2,{wave:'punch',punch:1.15}),
    layer(980,740,.30,.001,5.4,{wave:'bell'}),
    layer(1960,1520,.16,.002,6.4,{wave:'bell'}),
  ],[
    layer(2200,520,.72,.0015,6.0,{noiseType:'pink',filter:'bp'}),
  ],{drive:1.42,reverb:.32,reverbTime:.62,reverbTone:2200}),

  zombieBite:sound(.20,.68,8,[
    layer(156,52,.60,.002,6.2,{wave:'wood',punch:1.15}),
    layer(330,118,.32,.004,6.8,{wave:'punch'}),
  ],[
    layer(1480,320,.88,.002,5.4,{noiseType:'pink',filter:'lp',flutter:.32}),
    layer(380,104,.58,.004,5.4,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.58,reverb:.14,reverbTime:.26}),

  shieldClang:sound(.25,.76,7,[
    layer(168,62,.54,.0015,6.0,{wave:'sub',punch:1.15}),
    layer(520,398,.40,.001,4.8,{wave:'metal'}),
    layer(1580,1410,.22,.001,5.4,{wave:'metal',delay:.006}),
  ],[
    layer(3200,820,.80,.001,7.4,{noiseType:'pink',filter:'bp',q:1.7}),
  ],{drive:1.5,reverb:.26,reverbTime:.50,reverbTone:1900}),

  shieldShatter:sound(.48,.88,4,[
    layer(128,42,.76,.0015,4.6,{wave:'sub',punch:1.55}),
    layer(740,320,.44,.001,4.4,{wave:'glass'}),
    layer(1680,720,.30,.018,4.8,{wave:'metal'}),
  ],[
    layer(3600,560,1.08,.001,4.4,{noiseType:'crackle',filter:'lp'}),
    layer(520,108,.92,.004,3.8,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.85,reverb:.48,reverbTime:1.05,reverbTone:1950}),

  // ============ GENERIC HEAVY BLASTS & ELEMENTAL VERDICTS ============
  megaExplosion:sound(2.35,.98,5,[
    layer(86,25,.96,.002,3.0,{wave:'sub',punch:2.1,punchMs:.028,length:1.25}),
    layer(56,23,.68,.08,2.2,{delay:.14,wave:'sub',length:1.65}),
    layer(164,56,.46,.003,4.8,{wave:'punch'}),
  ],[
    layer(980,128,1.26,.002,3.2,{noiseType:'pink',filter:'lp'}),
    layer(460,52,1.46,.005,2.2,{noiseType:'brown',filter:'lp'}),
    layer(240,38,1.12,.14,1.9,{delay:.36,noiseType:'brown',filter:'lp'}),
    layer(1680,260,.74,.012,3.4,{delay:.04,noiseType:'crackle',filter:'lp',flutter:.52}),
  ],{drive:2.48,reverb:.78,reverbTime:2.15,reverbTone:520,tail:.95,echo:echoHeavy(540)}),

  heavyBoom:sound(1.08,.92,8,[
    layer(96,30,.90,.002,3.8,{wave:'sub',punch:1.85,punchMs:.022}),
    layer(62,28,.52,.04,3.0,{delay:.08,wave:'sub'}),
    layer(198,74,.38,.003,5.4,{wave:'punch'}),
  ],[
    layer(1120,165,1.16,.002,3.8,{noiseType:'pink',filter:'lp'}),
    layer(420,66,1.24,.005,2.9,{noiseType:'brown',filter:'lp'}),
  ],{drive:2.15,reverb:.58,reverbTime:1.45,reverbTone:620,echo:echoMed(580)}),

  orbitalAnnihilate:sound(3.55,1.0,2,[
    layer(80,22,.98,.002,2.6,{wave:'sub',punch:2.25,punchMs:.032,length:1.4}),
    layer(54,21,.76,.10,1.9,{delay:.18,wave:'sub',length:2.2}),
    layer(38,20,.64,.22,1.5,{delay:.55,wave:'sub',length:2.6}),
    layer(420,118,.38,.002,4.4,{wave:'metal'}),
  ],[
    layer(1320,140,1.34,.001,3.4,{noiseType:'pink',filter:'lp'}),
    layer(520,46,1.56,.004,1.9,{noiseType:'brown',filter:'lp'}),
    layer(320,38,1.28,.12,1.7,{delay:.48,noiseType:'brown',filter:'lp'}),
    layer(2400,320,.88,.010,3.2,{delay:.04,noiseType:'crackle',filter:'lp',flutter:.56}),
  ],{drive:2.65,reverb:.84,reverbTime:2.45,reverbTone:480,tail:1.35,
    echo:[{delay:.26,gain:.44,pan:-.58,lp:580},{delay:.58,gain:.34,pan:.60,lp:410},{delay:.98,gain:.24,pan:-.44,lp:280},{delay:1.45,gain:.16,pan:.40,lp:200}]}),

  iceBurst:sound(.72,.88,4,[
    layer(108,34,.82,.002,4.0,{wave:'sub',punch:1.65}),
    layer(1240,480,.46,.001,4.2,{wave:'glass'}),
    layer(2360,1180,.30,.016,4.6,{wave:'glass'}),
  ],[
    layer(3200,520,1.12,.001,4.0,{noiseType:'crackle',filter:'lp'}),
    layer(480,88,.96,.006,3.4,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.85,reverb:.62,reverbTime:1.55,reverbTone:2300,echo:echoMed(1900)}),

  iceWave:sound(.58,.78,5,[
    layer(136,54,.64,.012,3.6,{wave:'sub'}),
    layer(960,460,.36,.008,4.0,{wave:'glass'}),
  ],[
    layer(2800,480,.96,.008,3.6,{noiseType:'pink',filter:'bp',q:1.3}),
    layer(520,115,.78,.016,3.4,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.58,reverb:.52,reverbTime:1.25,reverbTone:2200}),

  // ============ PLANT SPECIALIZED SKILLS ============
  // Woodland Mushroom / Repeater / Blade Assassin slashes
  bladeSlash:sound(.24,.82,7,[
    layer(174,56,.64,.0015,5.8,{wave:'sub',punch:1.45}),
    layer(920,380,.42,.001,5.6,{wave:'metal'}),
    layer(2180,1120,.22,.002,6.4,{wave:'glass'}),
  ],[
    layer(3600,820,1.02,.001,5.8,{noiseType:'pink',filter:'bp',q:1.5}),
  ],{drive:1.72,reverb:.32,reverbTime:.65,reverbTone:2200}),

  bladeExecute:sound(.96,.94,3,[
    layer(94,30,.92,.002,3.4,{wave:'sub',punch:1.95}),
    layer(680,290,.50,.001,4.2,{wave:'metal'}),
    layer(1560,780,.34,.016,4.4,{wave:'metal'}),
    layer(2840,1620,.20,.030,4.8,{wave:'glass'}),
  ],[
    layer(4100,680,1.16,.001,4.0,{noiseType:'pink',filter:'bp',q:1.4}),
    layer(480,74,1.12,.006,3.0,{noiseType:'brown',filter:'lp'}),
  ],{drive:2.15,reverb:.64,reverbTime:1.55,reverbTone:1950,echo:echoMed(1600)}),

  shadowDash:sound(.26,.64,6,[
    layer(148,268,.38,.012,4.4,{wave:'tri'}),
  ],[
    layer(920,2480,.88,.008,4.2,{noiseType:'pink',filter:'bp',q:1.25}),
  ],{drive:1.35,reverb:.28,reverbTime:.55}),

  // Umber Mushroom / Snapping Vine / Chomper / Organic Grapple & Devour
  heavyChomp:sound(.34,.86,6,[
    layer(118,38,.82,.002,4.6,{wave:'sub',punch:1.7}),
    layer(285,104,.50,.002,5.6,{wave:'wood'}),
    layer(620,240,.26,.008,6.0,{wave:'punch'}),
  ],[
    layer(1680,290,1.08,.002,4.4,{noiseType:'pink',filter:'lp',flutter:.38}),
    layer(420,86,.94,.005,4.0,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.95,reverb:.34,reverbTime:.72,reverbTone:920}),

  vineWhip:sound(.24,.76,6,[
    layer(220,76,.56,.002,5.4,{wave:'wood',punch:1.25}),
    layer(540,185,.28,.006,6.0,{wave:'tri'}),
  ],[
    layer(2650,520,.98,.002,5.2,{noiseType:'pink',filter:'bp',q:1.45}),
  ],{drive:1.58,reverb:.24,reverbTime:.46}),

  acidSplash:sound(.42,.78,6,[
    layer(136,52,.60,.004,4.2,{wave:'sub',modulation:.65}),
    layer(480,196,.30,.008,4.8,{wave:'tri',modulation:1.1}),
  ],[
    layer(2480,460,1.02,.004,3.6,{noiseType:'crackle',filter:'lp',flutter:.58}),
    layer(680,145,.82,.010,3.4,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.62,reverb:.38,reverbTime:.82,reverbTone:1350}),

  chainSlam:sound(.58,.88,5,[
    layer(102,34,.86,.002,4.0,{wave:'sub',punch:1.75}),
    layer(540,360,.44,.001,4.4,{wave:'metal'}),
    layer(1320,980,.26,.012,5.0,{wave:'metal'}),
  ],[
    layer(2450,420,1.04,.002,4.2,{noiseType:'crackle',filter:'lp'}),
    layer(460,78,1.12,.006,3.2,{noiseType:'brown',filter:'lp'}),
  ],{drive:2.05,reverb:.52,reverbTime:1.25,reverbTone:1250}),

  // Gatling Pea / Threepeater / Split Pea / Puff / Gloom / Sea / Starfruit
  gatlingSpin:sound(.42,.72,4,[
    layer(74,186,.56,.05,2.4,{wave:'saw',flutter:.52,flutterRate:28}),
    layer(156,360,.30,.06,2.8,{wave:'metal',flutter:.48,flutterRate:28}),
  ],[
    layer(640,1850,.82,.04,2.6,{noiseType:'pink',filter:'lp',flutter:.55,flutterRate:28}),
  ],{drive:1.68,reverb:.28,reverbTime:.6}),

  timeFreeze:sound(.84,.88,2,[
    layer(164,46,.82,.002,3.4,{wave:'sub',punch:1.6}),
    layer(980,440,.42,.008,3.2,{wave:'glass'}),
    layer(1880,920,.26,.016,3.6,{wave:'bell'}),
  ],[
    layer(3200,320,1.06,.004,3.0,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.75,reverb:.72,reverbTime:1.85,reverbTone:1800,echo:echoMed(1500)}),

  energyConverge:sound(.68,.80,3,[
    layer(96,240,.62,.08,2.2,{wave:'sub'}),
    layer(294,587,.36,.08,2.6,{wave:'bell'}),
    layer(440,880,.24,.10,3.0,{wave:'glass'}),
  ],[
    layer(580,2100,.82,.08,2.4,{noiseType:'pink',filter:'bp',q:1.3}),
  ],{drive:1.58,reverb:.52,reverbTime:1.25,reverbTone:1900}),

  sporeBurst:sound(.48,.82,6,[
    layer(116,40,.78,.002,4.4,{wave:'sub',punch:1.5}),
    layer(265,112,.40,.005,4.8,{wave:'punch',modulation:.75}),
  ],[
    layer(1680,290,1.06,.003,3.8,{noiseType:'pink',filter:'lp',flutter:.44}),
    layer(420,86,.92,.008,3.4,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.82,reverb:.42,reverbTime:.95,reverbTone:880}),

  bubblePop:sound(.20,.68,8,[
    layer(185,420,.54,.003,5.8,{wave:'punch',modulation:.5}),
    layer(128,58,.46,.002,6.4,{wave:'sub'}),
  ],[
    layer(1560,420,.72,.002,6.0,{noiseType:'pink',filter:'bp',q:1.4}),
  ],{drive:1.42,reverb:.24,reverbTime:.45}),

  electricZap:sound(.26,.76,7,[
    layer(184,68,.54,.0015,5.6,{wave:'sub',punch:1.2}),
    layer(680,290,.42,.001,5.2,{wave:'saw',modulation:1.35,flutter:.62}),
  ],[
    layer(3400,780,.96,.001,5.4,{noiseType:'crackle',filter:'bp',q:1.5}),
  ],{drive:1.78,reverb:.32,reverbTime:.65,reverbTone:2100}),

  seaVerdict:sound(1.85,.96,2,[
    layer(82,24,.96,.002,2.8,{wave:'sub',punch:2.05,length:1.15}),
    layer(52,22,.68,.09,2.2,{delay:.12,wave:'sub',length:1.35}),
    layer(420,165,.38,.012,4.0,{wave:'wood'}),
  ],[
    layer(1680,240,1.22,.003,3.0,{noiseType:'pink',filter:'lp',flutter:.44}),
    layer(440,56,1.42,.006,2.3,{noiseType:'brown',filter:'lp'}),
    layer(2400,520,.72,.10,3.2,{delay:.14,noiseType:'pink',filter:'lp',flutter:.62}),
  ],{drive:2.35,reverb:.76,reverbTime:2.05,reverbTone:880,echo:echoHeavy(760)}),

  starVerdict:sound(1.65,.95,2,[
    layer(88,28,.94,.002,3.0,{wave:'sub',punch:1.95,length:1.0}),
    layer(523.25,523.25,.38,.006,3.4,{wave:'bell'}),
    layer(783.99,783.99,.32,.038,3.6,{wave:'bell'}),
    layer(1046.5,1046.5,.26,.072,3.8,{wave:'glass'}),
  ],[
    layer(2400,320,1.18,.002,3.2,{noiseType:'pink',filter:'lp'}),
    layer(460,62,1.28,.006,2.5,{noiseType:'brown',filter:'lp'}),
  ],{drive:2.2,reverb:.74,reverbTime:1.95,reverbTone:1850,echo:echoHeavy(1500)}),

  // Spikeweed / Spikerock / Tall-nut / Pumpkin / Garlic / Support Plants
  spikeStab:sound(.24,.78,7,[
    layer(156,52,.68,.0015,5.8,{wave:'sub',punch:1.45}),
    layer(620,280,.42,.001,5.6,{wave:'metal'}),
  ],[
    layer(2650,480,.96,.001,5.6,{noiseType:'pink',filter:'bp',q:1.5}),
  ],{drive:1.76,reverb:.28,reverbTime:.55,reverbTone:1550}),

  spikerockSmash:sound(.44,.88,8,[
    layer(104,34,.88,.0015,4.2,{wave:'sub',punch:1.75}),
    layer(360,152,.46,.002,5.0,{wave:'metal'}),
    layer(880,520,.26,.006,5.4,{wave:'metal'}),
  ],[
    layer(1920,290,1.08,.002,4.2,{noiseType:'crackle',filter:'lp'}),
    layer(420,76,1.12,.005,3.4,{noiseType:'brown',filter:'lp'}),
  ],{drive:2.05,reverb:.48,reverbTime:1.15,reverbTone:1150}),

  garlicInhale:sound(.32,.60,4,[
    layer(96,176,.36,.08,2.2,{wave:'tri'}),
  ],[
    layer(420,1180,.82,.14,2.4,{noiseType:'pink',filter:'bp',q:1.2}),
  ],{drive:1.3,reverb:.24,reverbTime:.45}),

  garlicSneeze:sound(.62,.88,4,[
    layer(128,42,.78,.006,3.8,{wave:'sub',punch:1.5}),
    layer(210,74,.44,.014,4.2,{wave:'punch'}),
  ],[
    layer(1480,240,1.18,.008,3.2,{noiseType:'pink',filter:'lp',flutter:.42}),
    layer(460,78,1.06,.012,2.8,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.92,reverb:.48,reverbTime:1.15,reverbTone:950}),

  garlicPuff:sound(.24,.64,6,[
    layer(156,64,.46,.008,5.2,{wave:'wood'}),
  ],[
    layer(980,240,.86,.010,4.6,{noiseType:'pink',filter:'lp',flutter:.34}),
  ],{drive:1.4,reverb:.22,reverbTime:.42}),

  pumpkinBell:sound(.68,.84,4,[
    layer(112,48,.76,.004,3.4,{wave:'sub',punch:1.3}),
    layer(220,178,.42,.008,3.6,{wave:'wood'}),
    layer(330,294,.28,.024,3.8,{wave:'bell'}),
    layer(494,440,.18,.042,4.2,{wave:'bell'}),
  ],[
    layer(1280,290,.78,.008,4.0,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.68,reverb:.56,reverbTime:1.35,reverbTone:1250}),

  lanternChime:sound(.54,.76,4,[
    layer(330,330,.40,.006,3.4,{wave:'bell'}),
    layer(494,494,.30,.028,3.8,{wave:'bell'}),
    layer(659,659,.22,.055,4.2,{wave:'bell'}),
    layer(110,82,.42,.008,4.0,{wave:'sub'}),
  ],[
    layer(1880,620,.48,.010,4.4,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.25,reverb:.54,reverbTime:1.35,reverbTone:2200}),

  // ============ ZOMBIE SPECIALIZED SKILLS ============
  // 雪人僵尸 (YETI) 1–5★: guttural roaring polar beast, tearing ice claws, shattering frost plates, apocalyptic fissure!
  yetiStart:sound(.58,.86,3,[
    layer(88,42,.82,.025,3.2,{wave:'sub',modulation:.62}),
    layer(164,74,.48,.032,3.8,{wave:'saw',flutter:.38}),
  ],[
    layer(620,165,1.02,.02,3.0,{noiseType:'brown',filter:'lp'}),
    layer(1680,420,.68,.015,4.2,{noiseType:'crackle',filter:'lp'}),
  ],{drive:1.95,reverb:.52,reverbTime:1.25,reverbTone:780}),

  yetiClaw:sound(.32,.86,6,[
    layer(128,42,.82,.002,4.8,{wave:'sub',punch:1.65}),
    layer(480,175,.42,.002,5.6,{wave:'glass'}),
    layer(1420,620,.24,.003,6.0,{wave:'glass'}),
  ],[
    layer(2480,460,1.08,.0015,4.6,{noiseType:'pink',filter:'lp'}),
    layer(480,96,.94,.005,4.2,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.95,reverb:.40,reverbTime:.88,reverbTone:1350}),

  yetiIceCrack:sound(.56,.90,5,[
    layer(102,32,.88,.002,4.0,{wave:'sub',punch:1.85}),
    layer(940,380,.48,.001,4.4,{wave:'glass'}),
    layer(2180,980,.30,.014,4.8,{wave:'glass'}),
  ],[
    layer(3200,480,1.16,.001,4.2,{noiseType:'crackle',filter:'lp'}),
    layer(460,74,1.18,.006,3.2,{noiseType:'brown',filter:'lp'}),
  ],{drive:2.12,reverb:.56,reverbTime:1.38,reverbTone:1750,echo:echoMed(1400)}),

  yetiRoar:sound(1.38,.96,2,[
    layer(68,28,.96,.035,2.4,{wave:'sub',modulation:.85,flutter:.32}),
    layer(128,54,.62,.042,2.8,{wave:'saw',modulation:.75,flutter:.42}),
    layer(235,96,.32,.050,3.4,{wave:'tri',modulation:.92}),
  ],[
    layer(540,118,1.28,.03,2.2,{noiseType:'brown',filter:'lp',flutter:.38}),
    layer(1480,320,.82,.04,2.8,{noiseType:'pink',filter:'bp',q:1.15,flutter:.45}),
  ],{drive:2.3,reverb:.74,reverbTime:2.05,reverbTone:680,echo:echoHeavy(620)}),

  yetiVerdict:sound(2.35,1.0,2,[
    layer(76,22,.98,.002,2.6,{wave:'sub',punch:2.2,length:1.35}),
    layer(48,21,.74,.09,2.0,{delay:.14,wave:'sub',length:1.85}),
    layer(1120,420,.46,.002,3.8,{wave:'glass'}),
    layer(2480,1080,.30,.025,4.2,{wave:'glass'}),
  ],[
    layer(3400,440,1.24,.001,3.6,{noiseType:'crackle',filter:'lp'}),
    layer(520,48,1.52,.005,2.0,{noiseType:'brown',filter:'lp'}),
    layer(260,36,1.16,.18,1.8,{delay:.42,noiseType:'brown',filter:'lp'}),
  ],{drive:2.55,reverb:.82,reverbTime:2.35,reverbTone:960,tail:1.1,echo:echoHeavy(880)}),

  // 铁桶 / 护盾 / 驮壳 / 路障 / 鸭子救生圈家族
  metalSmash:sound(.54,.90,8,[
    layer(106,34,.86,.0015,4.2,{wave:'sub',punch:1.75}),
    layer(440,320,.50,.001,4.0,{wave:'metal'}),
    layer(1280,1040,.32,.008,4.6,{wave:'metal'}),
  ],[
    layer(2800,520,1.08,.001,4.6,{noiseType:'pink',filter:'bp',q:1.5}),
    layer(420,76,1.10,.006,3.4,{noiseType:'brown',filter:'lp'}),
  ],{drive:2.05,reverb:.52,reverbTime:1.25,reverbTone:1650}),

  coneBash:sound(.32,.80,9,[
    layer(142,48,.76,.002,5.0,{wave:'wood',punch:1.45}),
    layer(360,165,.38,.003,5.8,{wave:'punch'}),
  ],[
    layer(1780,360,.96,.002,4.8,{noiseType:'pink',filter:'lp'}),
    layer(460,102,.82,.005,4.4,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.78,reverb:.30,reverbTime:.60}),

  roadSiren:sound(.76,.72,3,[
    layer(240,420,.46,.05,2.2,{wave:'saw',flutter:.55,flutterRate:7}),
    layer(120,210,.38,.05,2.4,{wave:'tri',flutter:.55,flutterRate:7}),
  ],[
    layer(780,1480,.42,.06,2.6,{noiseType:'pink',filter:'bp',q:1.5}),
  ],{drive:1.45,reverb:.42,reverbTime:.95,reverbTone:1550}),

  engineRev:sound(.88,.84,3,[
    layer(46,112,.82,.06,2.0,{wave:'saw',flutter:.45,flutterRate:24}),
    layer(92,224,.46,.08,2.4,{wave:'sub',flutter:.40,flutterRate:24}),
  ],[
    layer(260,820,1.08,.06,2.2,{noiseType:'brown',filter:'lp',flutter:.48,flutterRate:24}),
  ],{drive:2.1,reverb:.36,reverbTime:.78,reverbTone:680}),

  duckSplash:sound(.44,.80,9,[
    layer(164,62,.68,.003,4.4,{wave:'wood',punch:1.3}),
    layer(280,136,.38,.010,4.8,{wave:'saw',modulation:.5}),
  ],[
    layer(1680,340,1.06,.004,3.6,{noiseType:'pink',filter:'lp',flutter:.44}),
    layer(480,108,.88,.008,3.4,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.65,reverb:.42,reverbTime:.92,reverbTone:1350}),

  duckStretch:sound(.34,.66,4,[
    layer(148,580,.44,.02,3.4,{wave:'saw',modulation:.45}),
    layer(320,960,.26,.04,4.0,{wave:'tri'}),
  ],[
    layer(1120,2480,.56,.03,3.8,{noiseType:'pink',filter:'bp',q:1.6}),
  ],{drive:1.4,reverb:.24,reverbTime:.45}),

  // 沼地 / 读报 / 撑杆 / 红衫 / 小鬼 / 绿衣像素 / 舞王 / 海豚 / 潜水 / 玩偶匣 / 旗帜
  mudSquelch:sound(.42,.78,5,[
    layer(108,42,.72,.008,4.0,{wave:'sub',modulation:.82}),
    layer(245,98,.42,.014,4.6,{wave:'wood',modulation:.95}),
  ],[
    layer(1180,220,1.04,.008,3.6,{noiseType:'pink',filter:'lp',flutter:.54}),
    layer(380,82,.92,.012,3.2,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.72,reverb:.36,reverbTime:.80,reverbTone:780}),

  paperTear:sound(.36,.78,4,[
    layer(220,86,.44,.003,5.2,{wave:'wood'}),
  ],[
    layer(3400,720,1.12,.002,4.4,{noiseType:'crackle',filter:'bp',q:1.3,flutter:.52}),
    layer(1480,380,.86,.016,4.0,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.58,reverb:.28,reverbTime:.55,reverbTone:1800}),

  poleVault:sound(.34,.74,5,[
    layer(164,295,.54,.008,4.2,{wave:'wood',punch:1.1}),
    layer(380,210,.30,.025,4.8,{wave:'metal'}),
  ],[
    layer(1280,2600,.84,.012,3.8,{noiseType:'pink',filter:'bp',q:1.25}),
  ],{drive:1.48,reverb:.30,reverbTime:.62}),

  firePunch:sound(.46,.88,8,[
    layer(112,36,.88,.002,4.2,{wave:'sub',punch:1.8}),
    layer(268,108,.44,.003,5.0,{wave:'punch'}),
  ],[
    layer(1880,290,1.12,.002,3.8,{noiseType:'pink',filter:'lp',flutter:.45}),
    layer(460,76,1.18,.005,3.2,{noiseType:'brown',filter:'lp'}),
  ],{drive:2.08,reverb:.48,reverbTime:1.1,reverbTone:780}),

  impSlash:sound(.22,.76,7,[
    layer(198,68,.58,.0015,6.0,{wave:'punch',punch:1.3}),
    layer(540,220,.34,.002,6.4,{wave:'saw'}),
  ],[
    layer(2800,620,.94,.0015,5.4,{noiseType:'pink',filter:'bp',q:1.35}),
  ],{drive:1.65,reverb:.22,reverbTime:.42}),

  discoBeat:sound(.34,.82,6,[
    layer(118,44,.82,.002,4.6,{wave:'sub',punch:1.6}),
    layer(246,184,.42,.003,5.2,{wave:'saw'}),
    layer(494,392,.24,.008,5.8,{wave:'bell'}),
  ],[
    layer(2200,520,.74,.0015,6.2,{noiseType:'pink',filter:'bp',q:1.3}),
  ],{drive:1.72,reverb:.36,reverbTime:.78,reverbTone:1650}),

  discoLaser:sound(.30,.76,9,[
    layer(980,220,.50,.002,4.8,{wave:'saw',modulation:.65}),
    layer(186,62,.54,.002,5.6,{wave:'sub'}),
  ],[
    layer(2950,680,.78,.002,5.2,{noiseType:'pink',filter:'bp',q:1.6}),
  ],{drive:1.58,reverb:.34,reverbTime:.72,reverbTone:2100}),

  circusTick:sound(.22,.74,6,[
    layer(78,34,.76,.002,5.4,{wave:'sub',punch:1.35}),
    layer(680,490,.36,.001,6.4,{wave:'bell'}),
    layer(1360,1180,.20,.002,7.2,{wave:'metal'}),
  ],[
    layer(2400,720,.64,.001,7.5,{noiseType:'pink',filter:'bp',q:1.8}),
  ],{drive:1.55,reverb:.32,reverbTime:.65,reverbTone:1600}),

  warHorn:sound(1.05,.88,3,[
    layer(98,86,.78,.08,1.9,{wave:'saw',modulation:.36}),
    layer(147,129,.52,.10,2.2,{wave:'saw'}),
    layer(196,172,.34,.12,2.5,{wave:'bell'}),
    layer(49,43,.62,.09,2.0,{wave:'sub'}),
  ],[
    layer(460,260,.62,.10,2.4,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.88,reverb:.64,reverbTime:1.65,reverbTone:1100,echo:echoMed(950)}),

  // 雪橇 / 气球 / 矿工 / 跳跳 / 蹦极
  sledSlide:sound(.48,.76,4,[
    layer(88,164,.56,.03,2.8,{wave:'sub'}),
    layer(380,720,.26,.04,3.4,{wave:'metal'}),
  ],[
    layer(1280,2600,.92,.025,2.8,{noiseType:'pink',filter:'bp',q:1.25}),
    layer(380,145,.86,.03,2.6,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.68,reverb:.44,reverbTime:1.05,reverbTone:1500}),

  avalanche:sound(1.68,.95,2,[
    layer(78,24,.94,.003,2.8,{wave:'sub',punch:1.9,length:1.1}),
    layer(52,22,.68,.12,2.0,{delay:.16,wave:'sub',length:1.35}),
  ],[
    layer(920,118,1.22,.005,2.6,{noiseType:'pink',filter:'lp',flutter:.38}),
    layer(420,48,1.44,.008,2.0,{noiseType:'brown',filter:'lp'}),
    layer(2400,420,.78,.04,3.0,{noiseType:'crackle',filter:'lp',flutter:.56}),
  ],{drive:2.35,reverb:.74,reverbTime:2.0,reverbTone:740,echo:echoHeavy(680)}),

  balloonInflate:sound(.46,.66,4,[
    layer(96,340,.46,.06,2.4,{wave:'tri',modulation:.42}),
  ],[
    layer(560,1680,.78,.05,2.6,{noiseType:'pink',filter:'bp',q:1.35}),
  ],{drive:1.35,reverb:.26,reverbTime:.52}),

  balloonPop:sound(.24,.84,6,[
    layer(210,48,.78,.001,6.2,{wave:'sub',punch:1.75}),
    layer(620,165,.36,.001,7.2,{wave:'punch'}),
  ],[
    layer(2800,480,1.12,.001,6.0,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.95,reverb:.36,reverbTime:.75,reverbTone:1400}),

  mineDrill:sound(.58,.82,4,[
    layer(68,118,.72,.04,2.4,{wave:'saw',flutter:.58,flutterRate:26}),
    layer(136,210,.42,.05,2.8,{wave:'metal',flutter:.52,flutterRate:26}),
  ],[
    layer(680,240,1.06,.03,2.4,{noiseType:'brown',filter:'lp',flutter:.55,flutterRate:26}),
    layer(2100,560,.74,.02,3.4,{noiseType:'crackle',filter:'lp'}),
  ],{drive:1.98,reverb:.44,reverbTime:.98,reverbTone:820}),

  pickaxeClink:sound(.26,.76,6,[
    layer(174,64,.56,.0015,5.8,{wave:'sub',punch:1.25}),
    layer(760,520,.42,.001,5.0,{wave:'metal'}),
    layer(1880,1520,.26,.004,5.6,{wave:'metal'}),
  ],[
    layer(3100,680,.88,.001,6.2,{noiseType:'crackle',filter:'lp'}),
  ],{drive:1.62,reverb:.34,reverbTime:.70,reverbTone:1950}),

  springBoing:sound(.34,.78,5,[
    layer(168,480,.58,.003,4.2,{wave:'tri',modulation:.62,flutter:.42,flutterRate:22}),
    layer(298,820,.34,.005,4.8,{wave:'metal'}),
    layer(112,54,.50,.002,5.6,{wave:'sub',punch:1.2}),
  ],[
    layer(1620,480,.68,.004,5.2,{noiseType:'pink',filter:'bp',q:1.5}),
  ],{drive:1.52,reverb:.30,reverbTime:.62,reverbTone:1750}),

  springStrain:sound(.84,.74,3,[
    layer(240,1480,.46,.18,2.2,{wave:'saw',modulation:.55}),
    layer(120,620,.40,.20,2.4,{wave:'metal'}),
  ],[
    layer(980,2800,.68,.16,2.4,{noiseType:'pink',filter:'bp',q:1.6}),
  ],{drive:1.55,reverb:.40,reverbTime:.88,reverbTone:1850}),

  // Heartbeat / Hold pulse & tactile UI cues
  heartbeat:sound(.36,.84,3,[
    layer(74,34,.84,.006,4.6,{length:.20,wave:'sub',punch:1.1}),
    layer(62,30,.64,.008,4.0,{delay:.11,length:.22,wave:'sub'}),
  ],[
    layer(260,84,.54,.010,4.4,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.68,reverb:.38,reverbTime:.85,reverbTone:480}),

  // Warm lush merge / enchant chimes
  enchantChime:sound(.58,.72,3,[
    layer(392,587.33,.40,.012,3.2,{wave:'bell'}),
    layer(587.33,880,.32,.042,3.6,{wave:'bell'}),
    layer(196,293.66,.44,.016,3.4,{wave:'sub'}),
  ],[
    layer(1880,920,.44,.016,4.2,{noiseType:'pink',filter:'bp'}),
  ],{drive:1.22,reverb:.56,reverbTime:1.35,reverbTone:2200}),

  // All 87 unique character-archetype cues + 4 auto-battler combat state cues
  ...characterCues,
  ...statusAudioCues,
};
