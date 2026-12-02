import {cueLayer as layer,cueSound as sound} from './cue-player.js';
import {PINK,ARCADE,LADDER,CATAPULT,GIANT,MECH,CATAPULT_FINALE_RELEASES,
 CATAPULT_FINALE_LANDINGS,LADDER_FINALE_LANDINGS,MECH_FINALE_PINS} from './final-roster-cards.js';

const tone=(from,to,level,delay=0)=>layer(from,to,level,.004,5.3,{delay,modulation:.4});
const noise=(from,to,level,delay=0,flutter=0)=>layer(from,to,level,.007,4.1,{delay,flutter});
const cue=(duration,gain,tones=[],noises=[])=>sound(duration,gain,6,tones,noises);
const chip=(from,to,level,delay=0)=>[tone(from,to,level,delay),tone(from*3,to*3,level*.25,delay),
 tone(from*5,to*5,level*.11,delay)];
const stone=[tone(146,61,.71),tone(395,208,.37),tone(782,565,.13)];
const steel=[tone(309,178,.46),tone(1028,812,.27),tone(2411,2240,.18)];
const wood=[tone(215,110,.64),tone(480,316,.31),tone(826,590,.14)];
const split=[noise(4140,1010,.72),noise(1880,630,.44,.029)];

export const zombieRosterCues={
 cloth:cue(.17,.37,[],[noise(520,2070,.91,0,.30),noise(3380,870,.43,.043,.22)]),
 reel:cue(.32,.42,[tone(715,465,.45),tone(1430,1230,.17,.068)],
  [noise(2730,660,.64,.014,.82)]),
 ribbon:cue(.22,.45,[tone(620,273,.17)],[noise(2460,602,.84,0,.37)]),
 ribbonTight:cue(.19,.58,[tone(870,1290,.41),tone(1500,725,.22,.041)],[noise(4220,1510,.76)]),
 clawUp:cue(.13,.59,[tone(579,290,.39)],[noise(2520,1420,1)]),
 clawDown:cue(.20,.66,[tone(384,173,.58)],[noise(3220,710,.89),noise(1200,402,.35,.038)]),
 scissors:cue(.35,.72,steel,[noise(4530,1530,.87),noise(2530,750,.65,.027)]),
 pinkVerdict:cue(.83,.89,[...steel,tone(171,92,.48),tone(1160,663,.22,.037)],
  [noise(5600,2010,1.05),noise(3030,510,.61,.021),noise(2630,943,.47,.13,.65)]),
 silkShard:cue(.36,.53,[tone(995,463,.19)],[noise(4470,730,.86,0,.55)]),

 select:cue(.35,.39,[...chip(280,280,.29),...chip(428,428,.24,.077),...chip(571,571,.18,.156)]),
 dash:cue(.20,.34,[...chip(180,280,.36),...chip(280,430,.31,.058)], [noise(1710,620,.49,.08)]),
 frameScan:cue(.43,.40,[...chip(305,305,.26),...chip(458,320,.21,.09)], [noise(1360,2520,.52,0,.63)]),
 reverseScan:cue(.48,.40,[...chip(605,305,.28,.038),...chip(218,218,.24,.16)], [noise(2600,1090,.52,.06,.58)]),
 jab:cue(.13,.61,chip(359,245,.61),[noise(1660,720,.80)]),
 hook:cue(.21,.69,[...chip(295,149,.62),tone(113,76,.38)],[noise(2340,507,.78)]),
 recordCyan:cue(.16,.53,chip(507,399,.46),[noise(1090,570,.56)]),
 recordPink:cue(.18,.54,chip(556,780,.46,.012),[noise(2840,1110,.59)]),
 recordGold:cue(.20,.56,[tone(462,212,.56),tone(1391,637,.22)],[noise(1840,627,.58)]),
 frameJoin:cue(.30,.72,[...chip(390,206,.37),...chip(525,262,.28),...chip(660,330,.18),tone(133,64,.57)],
  [noise(2610,692,.85)]),
 arcadeVerdict:cue(.72,.85,[...chip(450,182,.43),tone(123,61,.78),...chip(685,433,.26,.083),...chip(330,164,.22,.196)],
  [noise(3300,830,1.03),noise(2230,693,.41,.105,.88)]),
 pixelShard:cue(.37,.47,[...chip(740,493,.21),...chip(412,190,.29,.046),...chip(295,163,.12,.104)], [noise(1980,1170,.35)]),

 latch:cue(.22,.48,[tone(692,558,.52),tone(1234,962,.36,.048)],[noise(2590,633,.56)]),
 cable:cue(.44,.43,[tone(237,471,.42),tone(313,700,.22,.057)],[noise(1230,2330,.54,.03,.52)]),
 rung:cue(.18,.49,wood,[noise(1620,848,.48)]),
 ladderSet:cue(.26,.56,wood,[noise(1230,360,.78),noise(2220,685,.38,.043)]),
 ladderSweep:cue(.24,.63,[...wood,tone(1190,806,.19,.041)],[noise(2770,613,.73)]),
 ladderBack:cue(.28,.67,[...wood,tone(1480,906,.28,.027)],[noise(3070,781,.85)]),
 railLow:cue(.26,.61,[tone(178,89,.59),tone(508,293,.31)],[noise(1540,470,.86)]),
 railHigh:cue(.30,.66,[...wood,tone(1420,1070,.37)],[noise(2890,806,.68)]),
 bridgeDrop:cue(.45,.75,[...wood,tone(110,61,.59),tone(861,468,.21,.081)],[noise(2250,323,1.12),noise(1630,430,.41,.11,.33)]),
 ladderVerdict:cue(.91,.88,[...wood,tone(124,57,.77),tone(620,405,.36,.038),tone(979,624,.22,.092)],
  [noise(2550,430,.96),noise(1860,531,.70,.07,.66)]),
 woodShard:cue(.43,.51,[tone(712,395,.36),tone(1201,901,.22,.035)],[noise(3890,724,.76,0,.37)]),

 wheel:cue(.36,.45,[tone(373,184,.48),tone(663,268,.23,.069)],[noise(1450,407,.88,0,.56)]),
 sling:cue(.24,.59,[tone(177,89,.60),tone(392,175,.29)],[noise(2030,593,.76),noise(926,350,.64,.023,.63)]),
 airStone:cue(.83,.27,[tone(594,461,.28)],[noise(1270,2000,.71,0,.61)]),
 airWeight:cue(.83,.32,[tone(353,257,.43)],[noise(841,1570,.84,0,.46)]),
 pebble:cue(.21,.61,[tone(286,141,.51),tone(779,497,.32)],[noise(2090,619,.81)]),
 stoneHit:cue(.38,.72,stone,[noise(1830,429,1.02),noise(2680,711,.55,.063,.62)]),
 stoneSkip:cue(.19,.63,[tone(326,197,.49),tone(613,568,.29)],[noise(2810,828,.86)]),
 stoneSplit:cue(.39,.68,[...stone,tone(629,476,.21,.066)],[noise(4260,908,.93),noise(2880,420,.64,.061,.72)]),
 stoneDrill:cue(.55,.74,[...stone,tone(113,62,.68,.10)],[noise(1400,209,1.04,0,.41),noise(3160,543,.64,.094,.69)]),
 catapultVerdict:cue(.91,.90,[...stone,tone(124,53,.78),tone(233,83,.53,.071)],
  [noise(2910,370,1.06),noise(2110,692,.66,.064,.77)]),
 gravelShard:cue(.40,.49,[tone(753,456,.36)],[noise(3930,892,.75,0,.74),noise(2360,633,.41,.084,.62)]),

 grip:cue(.24,.43,[tone(195,146,.38)],[noise(894,363,.83,0,.44),noise(1840,678,.32,.041)]),
 rockDrag:cue(.54,.43,[tone(137,114,.54)],[noise(713,1104,.92,0,.69),noise(2280,580,.47,.095,.65)]),
 stomp:cue(.29,.65,[tone(128,73,.69),tone(379,238,.40)],[noise(1360,276,.94)]),
 rockNear:cue(.38,.67,stone,[noise(1310,305,.99,0,.51)]),
 rockFar:cue(.52,.73,[...stone,tone(104,55,.53,.07)],[noise(1700,388,1,.012,.62)]),
 hammer:cue(.48,.79,[...stone,tone(102,57,.64)],[noise(2300,382,1.02),noise(1320,316,.47,.068)]),
 giantVerdict:cue(1.05,.89,[...stone,tone(118,54,.82),tone(389,181,.42,.054),tone(95,55,.44,.14)],
  [noise(3050,399,1.02),noise(1720,320,.63,.08,.62)]),

 cockpit:cue(.21,.39,[tone(488,340,.42),tone(783,729,.23,.057)],[noise(2500,760,.54)]),
 piston:cue(.37,.58,[tone(171,80,.65),tone(425,266,.31)],[noise(1540,353,.82,0,.45)]),
 coldValve:cue(.25,.63,[tone(993,463,.36),tone(1486,978,.23)],[noise(4150,1490,.83,0,.26)]),
 ignition:cue(.29,.68,[tone(181,75,.63),tone(325,153,.29)],[noise(806,259,.93,0,.65),noise(2420,707,.55)]),
 airIce:cue(.83,.30,[tone(853,535,.19)],[noise(2950,1250,.76,0,.62)]),
 airFire:cue(.83,.30,[tone(133,109,.37)],[noise(1070,605,.85,0,.63)]),
 iceContact:cue(.32,.68,[tone(1130,460,.32),tone(2470,1380,.19)],split),
 fireContact:cue(.36,.71,[tone(146,68,.62),tone(308,154,.26)],[noise(2670,501,1.01,0,.75)]),
 steam:cue(.48,.72,[tone(254,91,.62),tone(128,56,.50)],[noise(2260,478,.92,0,.49),noise(3460,1080,.46,.08,.45)]),
 mechPin:cue(.35,.71,[...steel,tone(157,68,.57)],[noise(2630,440,.99)]),
 reactorCold:cue(.90,.17,[tone(532,501,.28),tone(1180,1003,.12)],[noise(2680,1430,.73,0,.61)]),
 reactorHot:cue(.90,.18,[tone(134,97,.45),tone(246,187,.19)],[noise(965,395,.84,0,.71)]),
 mechVerdict:cue(.96,.90,[...steel,tone(124,54,.83),tone(429,179,.37,.058)],
  [...split,noise(1620,439,.96),noise(3220,1090,.45,.12,.67)]),
 thermalShard:cue(.39,.55,[tone(1640,948,.23),tone(608,251,.28,.043)],split),
 armoredContact:cue(.23,.55,steel,[noise(4430,1070,.79)]),
 blockedStone:cue(.20,.56,[tone(407,137,.49)],[noise(1840,594,.83)]),
 bodyContact:cue(.16,.43,[tone(491,171,.49)],[noise(2420,814,.66)]),
 ember:cue(.26,.26,[tone(269,118,.15)],[noise(2860,912,.84,0,.78)]),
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
