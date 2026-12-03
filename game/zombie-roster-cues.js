import {cueLayer as layer,cueSound as sound} from './cue-player.js';
import {PINK,ARCADE,LADDER,CATAPULT,GIANT,MECH,CATAPULT_FINALE_RELEASES,
 CATAPULT_FINALE_LANDINGS,LADDER_FINALE_LANDINGS,MECH_FINALE_PINS} from './final-roster-cards.js';

const tone=(from,to,level,delay=0,extra={})=>layer(from,to,level,.003,5.0,{delay,modulation:.34,...extra});
const noise=(from,to,level,delay=0,flutter=0,extra={})=>layer(from,to,level,.005,3.9,{delay,flutter,noiseType:'pink',filter:'lp',...extra});
const cue=(duration,gain,tones=[],noises=[],fx={})=>sound(duration,gain,6,tones,noises,fx);

// Authentic retro 8-bit chiptune square-wave stack with punchy low triangle body
const chip=(from,to,level,delay=0)=>[
  layer(from,to,level,.002,5.2,{delay,wave:'sq'}),
  layer(from*.5,to*.5,level*.58,.002,4.8,{delay,wave:'tri'}),
  layer(from*2,to*2,level*.22,.002,6.4,{delay,wave:'sq'}),
];
const stone=[
  layer(118,40,.84,.002,4.4,{wave:'sub',punch:1.55}),
  layer(280,126,.44,.002,5.6,{wave:'punch'}),
  layer(640,380,.20,.003,6.0,{wave:'wood'}),
];
const steel=[
  layer(186,74,.58,.002,5.2,{wave:'sub',punch:1.2}),
  layer(520,390,.42,.001,4.6,{wave:'metal'}),
  layer(1620,1440,.24,.001,5.2,{wave:'metal',delay:.005}),
];
const wood=[
  layer(174,78,.72,.002,5.4,{wave:'wood',punch:1.2}),
  layer(410,248,.36,.002,5.8,{wave:'wood'}),
  layer(760,510,.16,.003,6.2,{wave:'tri'}),
];
const split=[
  noise(3200,720,.82,0,.22,{noiseType:'crackle',filter:'lp'}),
  noise(1360,360,.62,.022,.28),
];

export const zombieRosterCues={
 // ---- 1. 粉发僵尸 (PINK): crisp silk whips, spool whir, razor-sharp steel shears ----
 cloth:cue(.20,.48,[],[
  noise(620,2150,.92,0,.28,{filter:'bp',q:1.2}),
  noise(2600,680,.48,.038,.20,{filter:'bp'}),
 ],{drive:1.25,reverb:.20,reverbTime:.38,reverbTone:2200}),

 reel:cue(.36,.52,[
  tone(640,420,.42,0,{wave:'metal'}),
  tone(1280,1080,.22,.06,{wave:'glass'}),
 ],[noise(2280,580,.66,.012,.78,{filter:'bp'})],{drive:1.28,reverb:.26,reverbTime:.48}),

 ribbon:cue(.26,.58,[
  tone(480,210,.28,0,{wave:'tri'}),
 ],[noise(2180,520,.92,0,.34,{filter:'bp',q:1.35})],{drive:1.32,reverb:.24,reverbTime:.46}),

 ribbonTight:cue(.24,.68,[
  tone(780,1240,.46,0,{wave:'metal'}),
  tone(1420,690,.28,.038,{wave:'glass'}),
 ],[noise(3400,1150,.82,0,.2,{filter:'bp'})],{drive:1.42,reverb:.32,reverbTime:.58}),

 clawUp:cue(.18,.72,[
  layer(164,68,.54,.002,6.0,{wave:'sub',punch:1.1}),
  tone(520,250,.42,0,{wave:'metal'}),
 ],[noise(2380,980,.96,0,0,{filter:'bp'})],{drive:1.52,reverb:.24,reverbTime:.44}),

 clawDown:cue(.25,.78,[
  layer(136,48,.68,.002,5.2,{wave:'sub',punch:1.35}),
  tone(340,148,.52,0,{wave:'wood'}),
 ],[noise(2800,580,.94),noise(920,240,.58,.025,0,{noiseType:'brown'})],{drive:1.68,reverb:.30,reverbTime:.55}),

 scissors:cue(.40,.84,steel,[
  noise(3800,1150,.92,0,0,{filter:'bp',q:1.5}),
  noise(1950,520,.72,.024),
 ],{drive:1.65,reverb:.38,reverbTime:.78,reverbTone:2400}),

 pinkVerdict:cue(1.15,.94,[
  ...steel,
  layer(96,34,.86,.002,3.4,{wave:'sub',punch:1.85}),
  tone(1040,580,.30,.036,{wave:'metal'}),
 ],[
  noise(4200,1350,1.06,0,0,{filter:'bp'}),
  noise(2200,360,.82,.020),
  noise(1950,620,.58,.12,.60,{noiseType:'crackle'}),
 ],{drive:2.05,reverb:.64,reverbTime:1.55,reverbTone:1900,
  echo:[{delay:.20,gain:.30,pan:-.48,lp:1700},{delay:.44,gain:.18,pan:.50,lp:1100}]}),

 silkShard:cue(.38,.58,[tone(880,410,.24,0,{wave:'glass'})],[
  noise(3600,620,.88,0,.52,{filter:'bp'}),
 ],{drive:1.25,reverb:.36,reverbTime:.72,reverbTone:2400}),

 // ---- 2. 复古像素僵尸 (ARCADE): punchy 8-bit chiptune square/tri + CRT glitch bursts ----
 select:cue(.36,.52,[...chip(280,280,.36),...chip(428,428,.30,.075),...chip(571,571,.24,.152)],[],{drive:1.35,reverb:.18,reverbTime:.35}),
 dash:cue(.22,.46,[...chip(180,300,.42),...chip(300,460,.36,.054)],[noise(1620,540,.54,.07)],{drive:1.4,reverb:.14,reverbTime:.28}),
 frameScan:cue(.45,.48,[...chip(305,305,.30),...chip(458,320,.26,.09)],[noise(1280,2350,.56,0,.60,{filter:'bp'})],{drive:1.3,reverb:.10,reverbTime:.24}),
 reverseScan:cue(.48,.48,[...chip(605,305,.32,.038),...chip(218,218,.28,.16)],[noise(2380,980,.56,.05,.55,{filter:'bp'})],{drive:1.3,reverb:.18,reverbTime:.34}),

 jab:cue(.17,.74,[
  layer(156,52,.62,.002,6.0,{wave:'sub',punch:1.35}),
  ...chip(340,210,.58),
 ],[noise(1520,540,.84)],{drive:1.68,reverb:.16,reverbTime:.30}),

 hook:cue(.25,.82,[
  layer(118,38,.78,.002,4.8,{wave:'sub',punch:1.6}),
  ...chip(280,136,.64),
 ],[noise(2050,390,.86),noise(560,120,.64,.012,0,{noiseType:'brown'})],{drive:1.85,reverb:.24,reverbTime:.48}),

 recordCyan:cue(.18,.64,[...chip(495,380,.52)],[noise(1080,520,.58)],{drive:1.45,reverb:.18,reverbTime:.34}),
 recordPink:cue(.20,.64,[...chip(540,760,.52,.010)],[noise(2480,960,.62)],{drive:1.45,reverb:.20,reverbTime:.38}),
 recordGold:cue(.22,.66,[layer(440,196,.58,.002,5.0,{wave:'sq'}),layer(1320,587,.26,.002,5.6,{wave:'tri'})],[noise(1720,560,.62)],{drive:1.5,reverb:.22,reverbTime:.42}),

 frameJoin:cue(.38,.84,[
  layer(108,36,.80,.002,4.2,{wave:'sub',punch:1.7}),
  ...chip(390,196,.42),...chip(523,262,.32),...chip(659,330,.22),
 ],[noise(2280,520,.92)],{drive:1.88,reverb:.38,reverbTime:.80,reverbTone:1800}),

 arcadeVerdict:cue(1.08,.94,[
  layer(96,28,.92,.002,3.2,{wave:'sub',punch:2.0}),
  ...chip(440,165,.52),...chip(660,392,.34,.082),...chip(330,146,.28,.192),
 ],[
  noise(2800,580,1.08),
  noise(620,96,1.02,.010,0,{noiseType:'brown'}),
  noise(1980,580,.52,.10,.82,{noiseType:'crackle'}),
 ],{drive:2.15,reverb:.62,reverbTime:1.45,reverbTone:1550,
  echo:[{delay:.18,gain:.34,pan:-.50,lp:1400},{delay:.38,gain:.22,pan:.52,lp:950}]}),

 pixelShard:cue(.40,.54,[...chip(720,460,.26),...chip(392,184,.34,.045),...chip(280,152,.18,.102)],[noise(1760,960,.38)],{drive:1.35,reverb:.30,reverbTime:.58}),

 // ---- 3. 扶梯僵尸 (LADDER): hollow wood rungs, steel clasps, collapsing truss bridge ----
 latch:cue(.24,.58,[tone(620,490,.54,0,{wave:'metal'}),tone(1180,910,.38,.044,{wave:'metal'})],[noise(2280,560,.58)],{drive:1.45,reverb:.24,reverbTime:.46}),
 cable:cue(.48,.52,[tone(215,440,.46,0,{wave:'metal'}),tone(295,660,.26,.054,{wave:'tri'})],[noise(1120,2150,.58,.03,.48,{filter:'bp'})],{drive:1.35,reverb:.26,reverbTime:.55}),
 rung:cue(.22,.62,wood,[noise(1480,680,.56)],{drive:1.48,reverb:.22,reverbTime:.40}),
 ladderSet:cue(.30,.70,wood,[noise(1080,290,.86),noise(1960,560,.44,.038)],{drive:1.65,reverb:.28,reverbTime:.52}),
 ladderSweep:cue(.28,.74,[...wood,tone(1080,720,.24,.036,{wave:'metal'})],[noise(2400,520,.82)],{drive:1.62,reverb:.26,reverbTime:.48}),
 ladderBack:cue(.32,.78,[...wood,tone(1360,820,.32,.024,{wave:'metal'})],[noise(2650,640,.90)],{drive:1.7,reverb:.30,reverbTime:.56}),
 railLow:cue(.30,.74,[layer(146,52,.72,.002,5.0,{wave:'sub',punch:1.4}),tone(460,250,.36,0,{wave:'wood'})],[noise(1360,360,.92)],{drive:1.72,reverb:.30,reverbTime:.58}),
 railHigh:cue(.34,.78,[...wood,tone(1280,960,.42,0,{wave:'metal'})],[noise(2520,660,.76)],{drive:1.68,reverb:.32,reverbTime:.62}),

 bridgeDrop:cue(.64,.88,[
  ...wood,
  layer(96,34,.86,.002,3.6,{wave:'sub',punch:1.75}),
  tone(780,410,.28,.075,{wave:'metal'}),
 ],[
  noise(1920,240,1.16),
  noise(460,76,1.12,.010,0,{noiseType:'brown'}),
  noise(1420,360,.50,.10,.36,{noiseType:'crackle'}),
 ],{drive:2.05,reverb:.52,reverbTime:1.25,reverbTone:820,
  echo:[{delay:.20,gain:.28,pan:-.45,lp:720}]}),

 ladderVerdict:cue(1.26,.95,[
  ...wood,
  layer(88,28,.92,.002,3.2,{wave:'sub',punch:1.95}),
  tone(580,360,.40,.035,{wave:'metal'}),
  tone(920,560,.26,.088,{wave:'metal'}),
 ],[
  noise(2150,310,1.08),
  noise(480,68,1.22,.008,0,{noiseType:'brown'}),
  noise(1620,420,.76,.065,.60,{noiseType:'crackle'}),
 ],{drive:2.2,reverb:.66,reverbTime:1.65,reverbTone:780,
  echo:[{delay:.22,gain:.34,pan:-.50,lp:680},{delay:.48,gain:.22,pan:.50,lp:460}]}),

 woodShard:cue(.45,.58,[tone(640,340,.42,0,{wave:'wood'}),tone(1120,820,.26,.032,{wave:'wood'})],[noise(3200,580,.78,0,.35)],{drive:1.4,reverb:.32,reverbTime:.65}),

 // ---- 4. 投石车僵尸 (CATAPULT): creaking timber sling, heavy boulders, shattering craters ----
 wheel:cue(.40,.54,[tone(320,148,.54,0,{wave:'wood'}),tone(580,225,.28,.064,{wave:'wood'})],[noise(1240,320,.88,0,.52)],{drive:1.48,reverb:.24,reverbTime:.48}),
 sling:cue(.28,.72,[layer(146,54,.72,.002,4.8,{wave:'wood',punch:1.35}),tone(350,146,.36,0,{wave:'wood'})],[
  noise(1780,460,.82),noise(780,240,.72,.02,.56,{noiseType:'brown'}),
 ],{drive:1.65,reverb:.28,reverbTime:.55}),
 airStone:cue(.84,.32,[tone(510,390,.28,0,{wave:'tri'})],[noise(1080,1760,.74,0,.56,{filter:'bp'})],{drive:1.2}),
 airWeight:cue(.84,.38,[tone(295,198,.46,0,{wave:'sub'})],[noise(680,1320,.88,0,.44,{filter:'lp'})],{drive:1.35}),
 pebble:cue(.24,.70,[layer(220,84,.60,.002,5.6,{wave:'punch',punch:1.2}),tone(680,410,.34,0,{wave:'wood'})],[noise(1820,480,.84)],{drive:1.62,reverb:.24,reverbTime:.45}),

 stoneHit:cue(.52,.86,stone,[
  noise(1520,310,1.08),
  noise(440,78,1.04,.008,0,{noiseType:'brown'}),
  noise(2200,540,.60,.055,.58,{noiseType:'crackle'}),
 ],{drive:2.0,reverb:.48,reverbTime:1.15,reverbTone:680}),

 stoneSkip:cue(.24,.74,[layer(240,118,.58,.002,5.4,{wave:'punch',punch:1.2}),tone(540,480,.32,0,{wave:'wood'})],[noise(2380,640,.88)],{drive:1.62,reverb:.26,reverbTime:.48}),
 stoneSplit:cue(.50,.82,[...stone,tone(560,390,.28,.055,{wave:'wood'})],[
  noise(3400,680,.96,0,0,{noiseType:'crackle'}),
  noise(1920,320,.78,.048,.66),
 ],{drive:1.92,reverb:.44,reverbTime:1.05,reverbTone:820}),

 stoneDrill:cue(.76,.88,[...stone,layer(86,32,.84,.08,3.2,{wave:'sub',punch:1.4})],[
  noise(1120,165,1.14,0,.38,{noiseType:'brown'}),
  noise(2650,420,.72,.082,.64,{noiseType:'crackle'}),
 ],{drive:2.12,reverb:.56,reverbTime:1.35,reverbTone:640,echo:[{delay:.20,gain:.30,pan:-.44,lp:580}]}),

 catapultVerdict:cue(1.38,.96,[
  ...stone,
  layer(84,26,.94,.002,3.0,{wave:'sub',punch:2.0}),
  layer(184,58,.62,.065,3.8,{wave:'punch'}),
 ],[
  noise(2350,280,1.16),
  noise(460,60,1.34,.006,0,{noiseType:'brown'}),
  noise(1780,520,.76,.060,.70,{noiseType:'crackle'}),
 ],{drive:2.35,reverb:.72,reverbTime:1.85,reverbTone:620,
  echo:[{delay:.24,gain:.38,pan:-.54,lp:600},{delay:.54,gain:.26,pan:.54,lp:400}]}),

 gravelShard:cue(.44,.56,[tone(640,360,.40,0,{wave:'wood'})],[
  noise(3200,680,.80,0,.68,{noiseType:'crackle'}),
  noise(1880,480,.48,.075,.56),
 ],{drive:1.45,reverb:.36,reverbTime:.75}),

 // ---- 5. 巨人僵尸 (GIANT): earth-shaking stomps, basalt rock grind, canyon-echoing war-hammer ----
 grip:cue(.28,.54,[layer(148,96,.48,.004,4.8,{wave:'sub'})],[
  noise(740,260,.88,0,.40,{noiseType:'brown'}),noise(1520,520,.38,.038),
 ],{drive:1.55,reverb:.28,reverbTime:.55}),

 rockDrag:cue(.62,.56,[layer(96,72,.64,.02,3.2,{wave:'sub'})],[
  noise(580,920,.98,0,.62,{noiseType:'brown'}),noise(1880,420,.54,.085,.60,{noiseType:'crackle'}),
 ],{drive:1.72,reverb:.36,reverbTime:.85,reverbTone:680}),

 stomp:cue(.46,.86,[
  layer(96,32,.90,.002,4.0,{wave:'sub',punch:1.85}),
  layer(265,112,.46,.002,5.6,{wave:'punch'}),
 ],[
  noise(1040,185,1.08),
  noise(380,68,1.14,.006,0,{noiseType:'brown'}),
 ],{drive:2.05,reverb:.48,reverbTime:1.15,reverbTone:560}),

 rockNear:cue(.54,.84,stone,[
  noise(1080,220,1.06,0,.46),
  noise(380,72,1.02,.008,0,{noiseType:'brown'}),
 ],{drive:1.95,reverb:.46,reverbTime:1.1,reverbTone:620}),

 rockFar:cue(.68,.88,[...stone,layer(84,34,.72,.06,3.4,{wave:'sub'})],[
  noise(1380,280,1.10,.010,.56),
  noise(420,64,1.16,.016,0,{noiseType:'brown'}),
 ],{drive:2.08,reverb:.56,reverbTime:1.35,reverbTone:580}),

 hammer:cue(.74,.94,[
  ...stone,
  layer(78,26,.94,.002,3.4,{wave:'sub',punch:2.0}),
 ],[
  noise(1860,260,1.16),
  noise(460,64,1.30,.006,0,{noiseType:'brown'}),
  noise(1120,240,.62,.062,0,{noiseType:'crackle'}),
 ],{drive:2.25,reverb:.62,reverbTime:1.55,reverbTone:580,
  echo:[{delay:.22,gain:.32,pan:-.48,lp:520}]}),

 giantVerdict:cue(1.68,.98,[
  ...stone,
  layer(76,24,.98,.002,2.8,{wave:'sub',punch:2.15,length:1.1}),
  layer(52,22,.68,.10,2.2,{delay:.12,wave:'sub',length:1.35}),
  tone(320,136,.46,.048,{wave:'punch'}),
 ],[
  noise(2250,240,1.18),
  noise(480,54,1.46,.005,0,{noiseType:'brown'}),
  noise(1420,240,.82,.075,.58,{noiseType:'crackle'}),
 ],{drive:2.48,reverb:.78,reverbTime:2.15,reverbTone:520,
  echo:[{delay:.25,gain:.42,pan:-.56,lp:540},{delay:.56,gain:.30,pan:.56,lp:360},{delay:.95,gain:.20,pan:-.42,lp:240}]}),

 // ---- 6. 僵王博士及僵王机甲 (MECH): hydraulic steel pistons, cryo-thermal reactors, booming furnace ----
 cockpit:cue(.24,.50,[tone(440,305,.46,0,{wave:'metal'}),tone(740,680,.28,.052,{wave:'metal'})],[noise(2100,620,.56)],{drive:1.38,reverb:.22,reverbTime:.42}),

 piston:cue(.44,.76,[
  layer(128,44,.78,.002,4.4,{wave:'sub',punch:1.5}),
  tone(360,196,.42,0,{wave:'metal'}),
 ],[noise(1320,275,.90,0,.40),noise(420,96,.82,.01,0,{noiseType:'brown'})],{drive:1.85,reverb:.36,reverbTime:.78,reverbTone:920}),

 coldValve:cue(.30,.74,[
  tone(880,410,.40,0,{wave:'glass'}),
  tone(1420,920,.26,0,{wave:'glass'}),
 ],[noise(3400,1080,.90,0,.22,{filter:'bp'})],{drive:1.45,reverb:.38,reverbTime:.78,reverbTone:2400}),

 ignition:cue(.42,.84,[
  layer(128,42,.80,.002,4.0,{wave:'sub',punch:1.65}),
  tone(285,126,.38,0,{wave:'saw'}),
 ],[
  noise(640,175,1.12,0,.58,{noiseType:'brown'}),
  noise(1980,520,.68,0,0,{noiseType:'crackle'}),
 ],{drive:2.0,reverb:.44,reverbTime:1.05,reverbTone:740}),

 airIce:cue(.84,.34,[tone(780,480,.24,0,{wave:'glass'})],[noise(2550,1020,.78,0,.58,{filter:'bp'})],{drive:1.2}),
 airFire:cue(.84,.38,[layer(108,82,.48,.02,2.5,{wave:'sub'})],[noise(860,440,.90,0,.60,{noiseType:'brown'})],{drive:1.45}),

 iceContact:cue(.40,.80,[
  layer(156,56,.60,.002,5.4,{wave:'sub',punch:1.25}),
  tone(1040,420,.38,0,{wave:'glass'}),
  tone(2280,1260,.24,0,{wave:'glass'}),
 ],split,{drive:1.65,reverb:.44,reverbTime:.95,reverbTone:2300}),

 fireContact:cue(.48,.86,[
  layer(112,38,.82,.002,4.2,{wave:'sub',punch:1.65}),
  tone(268,124,.36,0,{wave:'punch'}),
 ],[
  noise(2150,360,1.08,0,.66,{noiseType:'pink'}),
  noise(520,84,1.12,.008,0,{noiseType:'brown'}),
 ],{drive:2.05,reverb:.48,reverbTime:1.15,reverbTone:720}),

 steam:cue(.64,.86,[
  layer(176,56,.72,.002,4.2,{wave:'sub',punch:1.4}),
  layer(108,42,.62,.010,3.6,{wave:'sub'}),
 ],[
  noise(1980,380,1.04,0,.44,{filter:'bp'}),
  noise(3100,920,.60,.065,.42,{filter:'bp'}),
  noise(460,92,.88,.012,0,{noiseType:'brown'}),
 ],{drive:1.85,reverb:.52,reverbTime:1.25,reverbTone:1350}),

 mechPin:cue(.48,.86,[
  ...steel,
  layer(118,40,.80,.002,4.4,{wave:'sub',punch:1.65}),
 ],[
  noise(2200,340,1.04),
  noise(460,82,.96,.008,0,{noiseType:'brown'}),
 ],{drive:1.98,reverb:.46,reverbTime:1.05,reverbTone:1100}),

 reactorCold:cue(.90,.22,[tone(480,452,.32,0,{wave:'glass'}),tone(1080,940,.16,0,{wave:'glass'})],[noise(2320,1180,.74,0,.58,{filter:'bp'})],{drive:1.2}),
 reactorHot:cue(.90,.24,[layer(98,74,.56,.02,2.4,{wave:'sub'}),tone(210,164,.24,0,{wave:'saw'})],[noise(780,320,.88,0,.66,{noiseType:'brown'})],{drive:1.45}),

 mechVerdict:cue(1.62,.98,[
  ...steel,
  layer(80,25,.96,.002,2.9,{wave:'sub',punch:2.1,length:1.05}),
  layer(52,23,.62,.09,2.3,{delay:.10,wave:'sub',length:1.25}),
  tone(392,165,.42,.052,{wave:'metal'}),
 ],[
  ...split,
  noise(1420,310,1.12),
  noise(460,58,1.38,.006,0,{noiseType:'brown'}),
  noise(2680,820,.58,.11,.62,{noiseType:'crackle'}),
 ],{drive:2.4,reverb:.76,reverbTime:2.05,reverbTone:880,
  echo:[{delay:.24,gain:.40,pan:-.54,lp:820},{delay:.54,gain:.28,pan:.56,lp:540},{delay:.92,gain:.18,pan:-.42,lp:360}]}),

 thermalShard:cue(.44,.62,[tone(1480,840,.28,0,{wave:'glass'}),tone(540,215,.34,.04,{wave:'metal'})],split,{drive:1.48,reverb:.38,reverbTime:.80,reverbTone:1900}),
 armoredContact:cue(.28,.68,steel,[noise(3400,820,.84,0,0,{filter:'bp'})],{drive:1.6,reverb:.28,reverbTime:.52,reverbTone:1850}),
 blockedStone:cue(.24,.68,[layer(265,92,.62,.002,5.4,{wave:'wood',punch:1.2})],[noise(1580,460,.86)],{drive:1.58,reverb:.24,reverbTime:.45}),
 bodyContact:cue(.19,.58,[layer(184,62,.62,.002,6.2,{wave:'punch',punch:1.25}),tone(410,148,.34,0,{wave:'wood'})],[noise(1920,560,.74)],{drive:1.58,reverb:.18,reverbTime:.34}),
 ember:cue(.28,.34,[layer(164,74,.24,.005,4.8,{wave:'sub'})],[noise(2380,680,.82,0,.72,{noiseType:'crackle'})],{drive:1.35,reverb:.22,reverbTime:.42}),
};

export const rosterSound={
 [PINK]:{
  start:['cloth','reel','reel','latch','reel'],swing:'ribbon',
  phases:[[],[],[],[null,'ribbon','ribbonTight'],[null,'cloth','cable','scissors','reel']],
  notes:[[],[],[[.22,'reel'],[.39,'reel']],[[.19,'latch'],[.46,'latch']],
   [[.18,'latch'],[.52,'reel'],[.82,'latch'],[1.72,'ribbon'],[2.32,'reel'],[3.68,'ribbonTight']]],
  sustain:['reel'],verdict:'pinkVerdict',shard:'silkShard',
 },
 [ARCADE]:{
  start:['select','dash','select','select','select'],swing:'dash',
  phases:[[],[],[],[null,'frameScan','reverseScan'],[null,'frameScan','reverseScan','frameJoin','frameScan']],
  notes:[[],[[.29,'dash']],[[.28,'frameScan']],[[.19,'recordCyan'],[.42,'recordGold'],[.64,'recordPink']],
   [[.32,'jab'],[.54,'dash'],[1.61,'reverseScan'],[2.78,'recordCyan'],[3.58,'recordGold']]],
  sustain:['frameScan'],verdict:'arcadeVerdict',shard:'pixelShard',
 },
 [LADDER]:{
  start:['rung','latch','cable','ladderSet','latch'],swing:'cable',
  phases:[[],[],[],[null,'latch','cable'],[null,'cable','latch','cable','rung']],
  notes:[[[.22,'ladderSet']],[[.62,'rung'],[.89,'rung']],[[.25,'rung'],[.53,'ladderSet']],[[.27,'latch'],[.51,'rung']],
   [[.52,'ladderSet'],[1.45,'latch'],[1.84,'latch'],[2.26,'latch'],
    ...LADDER_FINALE_LANDINGS.map((at,i)=>[at,'bridgeDrop','span',i])]],
  sustain:['cable'],verdict:'ladderVerdict',shard:'woodShard',
 },
 [CATAPULT]:{
  start:['wheel','wheel','wheel','ladderSet','wheel'],
  phases:[[],[],[],[null,'latch','wheel'],[null,'cable','wheel','cable','wheel']],
  notes:[[],[],[],[[.33,'latch'],[.57,'ladderSet']],
   [...CATAPULT_FINALE_RELEASES.map((at,i)=>[at,'sling','catapult',i]),
    ...CATAPULT_FINALE_LANDINGS.map((at,i)=>[at,['pebble','stoneHit','stoneSplit'][i],'focus',i]),[5.10,'cable']]],
  sustain:['cable'],ground:'stoneDrill',verdict:'catapultVerdict',shard:'gravelShard',
 },
 [GIANT]:{
  start:['grip','rockDrag','grip','rockDrag','grip'],swing:'rockDrag',
  phases:[[],[],[],[null,'rockNear','rockDrag'],[null,'rockDrag','grip','rockDrag','grip']],
  notes:[[],[],[],[[.39,'rockDrag']],[[.34,'stomp'],[.72,'stomp'],[1.47,'rockNear','focus'],
   [2.24,'rockFar','focus'],[3.25,'rockDrag'],[5.48,'rockNear','focus'],[5.68,'rockFar','focus']]],
  sustain:['rockDrag'],ground:'hammer',verdict:'giantVerdict',shard:'gravelShard',
 },
 [MECH]:{
  start:['cockpit','coldValve','cockpit','piston','cockpit'],swing:'piston',
  phases:[[],[],[],[null,'coldValve','steam'],[null,'piston','mechPin','cockpit','piston','steam']],
  notes:[[],[],[[.32,'piston']],[[.29,'latch'],[.67,'piston']],
   [[.28,'piston'],[.52,'piston'],[.78,'cockpit'],[1.48,'coldValve'],[1.86,'ignition'],
    ...MECH_FINALE_PINS.map((at,i)=>[at+.49,'mechPin','pin',i]),[4.86,'steam','focus']]],
  sustain:['reactorCold','reactorHot'],ground:'mechPin',verdict:'mechVerdict',shard:'thermalShard',
 },
};

export const rosterContactCue={
 clawUp:'clawUp',clawDown:'clawDown',ribbonOut:'ribbon',ribbonIn:'ribbonTight',ribbonLow:'ribbon',ribbonHigh:'ribbonTight',
 shuttleLow:'ribbon',shuttleRise:'clawUp',shuttleHigh:'ribbonTight',scissor:'scissors',
 jab:'jab',hook:'hook',recordCyan:'recordCyan',recordPink:'recordPink',recordGold:'recordGold',frameJoin:'frameJoin',
 setLadder:'ladderSet',ladderSweep:'ladderSweep',ladderBack:'ladderBack',railLow:'railLow',railHigh:'railHigh',
 bridgeDrop:'bridgeDrop',hammer:'hammer',hammerLow:'railLow',hammerHigh:'hammer',stompLeft:'stomp',stompRight:'stomp',
 rockNear:'rockNear',rockFar:'rockFar',pistonLeft:'piston',pistonRight:'mechPin',coldSpray:'iceContact',hotSpray:'fireContact',
 steamBurst:'steam',
};

export const rosterProjectileCue={
 stoneLow:['sling','airStone','pebble'],stoneHigh:['sling','airWeight','stoneHit'],
 stoneBounce:['stoneSkip','airStone','stoneSkip'],stoneSplit:['sling','airWeight','stoneSplit'],
 chiefStone:['sling','airWeight','stoneDrill'],iceRound:['coldValve','airIce','iceContact'],
 fireOrb:['ignition','airFire','fireContact'],
};
