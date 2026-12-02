import {BLOOM} from './bloom-skill.js';
import {DOOM_SHROOM} from './config.js';
import {CuePlayer,cueLayer as layer,cueSound as sound} from './cue-player.js';
import {doomCues,playDoomCue} from './doom-audio.js';
import {AMBER_NUT} from './nut-fortress-skill.js';

// Amber uses dry shell strikes with inharmonic rings and a recurring rising chord.
const shell=[
  layer(168,72,.64,.003,8,{length:.23}),
  layer(418,332,.29,.001,8,{length:.16}),
  layer(1138,1056,.17,.001,6,{length:.24}),
];
const crack=layer(3100,580,.93,.001,7,{length:.18});
const amberChord=[196,293.66,392,587.33].map((note,i)=>
  layer(note*.975,note,.22-i*.035,.012+i*.006,2.9,{delay:i*.047,length:.44}));

// Bloom uses elastic pitch bends, bubbling pressure, and broken noise tails.
const bubble=[
  layer(103,187,.53,.013,5,{length:.19,modulation:.85,flutter:.34}),
  layer(571,193,.26,.006,6,{length:.145,modulation:1.35}),
];
const fizz=layer(3760,1120,.91,.003,5.2,{length:.23,flutter:.42});
const sporeWind=layer(632,2870,.54,.11,2.35,{flutter:.67});
const waterDrops=[.015,.064,.13,.186,.27,.36,.45,.57,.72,.83].map((delay,i)=>
  layer(620+(i%4)*92,225+(i%5)*56,.18+(i<4?.09:0),.006,4.8,{
    delay,length:.116+(i%3)*.029,modulation:.42
  }));
const cues={
  ...doomCues,
  amberBrace:sound(.42,.72,3,[layer(159,210,.36,.14,1.7,{modulation:.45})],
    [layer(640,960,.81,.044,1.2,{flutter:.38})]),
  amberPulse:sound(.51,.87,3,[...shell,layer(99,53,.41,.007,4.4)],
    [crack,layer(770,360,.50,.009,3.9,{delay:.034})]),
  amberWard:sound(.62,.66,3,amberChord,[layer(1720,670,.45,.007,3.8)]),
  amberShieldLaunch:sound(.25,.57,4,[layer(218,91,.43,.006,4.6,{modulation:.52})],
    [layer(950,258,.86,.010,4.1,{flutter:.31})]),
  amberShieldHit:sound(.29,.74,8,shell,[crack]),
  amberShieldReturn:sound(.18,.51,3,[layer(990,391,.33,.007,6,{modulation:.36}),
    layer(375,290,.29,.003,6,{delay:.052})],[layer(2200,510,.50,.008,7)]),
  amberLink:sound(.82,.65,3,[...amberChord,layer(98,148,.30,.085,2.4)],
    [layer(830,1820,.43,.16,2.9)]),
  amberBlock:sound(.23,.64,4,[layer(268,170,.39,.002,7),layer(1547,1410,.21,.001,4.8)],
    [layer(3970,1440,.85,.001,8)]),
  amberReflect:sound(.27,.59,4,[layer(342,1020,.31,.004,4.8,{modulation:.6}),
    layer(1265,770,.20,.003,6.4,{delay:.042})],[layer(2340,740,.65,.003,7.5)]),
  amberCitadel:sound(.98,.72,3,[layer(82,147,.63,.24,2.35),...amberChord],
    [layer(586,1630,.83,.20,2.1,{flutter:.45})]),
  amberWeapon:sound(.33,.68,4,[...shell,layer(665,242,.27,.007,4.9,{modulation:.65})],
    [layer(2670,740,.81,.008,4.8),crack]),
  amberSeal:sound(.46,.77,3,[...shell,layer(232,112,.32,.012,4.3,{delay:.09})],
    [layer(1170,250,.73,.014,4.7,{delay:.08})]),
  amberAwaken:sound(.94,.77,2,[layer(57,110,.51,.20,1.9),
    layer(108,141,.24,.13,2.1,{modulation:.58}),...amberChord],
    [layer(612,1603,.52,.24,1.7,{flutter:.62})]),
  amberDraw:sound(.85,.72,2,[layer(333,100,.34,.25,1.7,{modulation:.85,flutter:.4})],
    [layer(2370,460,1.04,.19,2.5,{flutter:.55})]),
  amberFall:sound(.58,.74,2,[layer(310,82,.43,.046,2.5,{modulation:.65}),
    layer(89,51,.45,.09,2.7)],[layer(2890,360,.85,.052,2.2,{flutter:.65})]),
  amberGround:sound(.30,.67,5,[layer(138,61,.56,.002,6.6),layer(473,337,.22,.002,7),
    layer(1037,936,.15,.003,6.3)],[crack,layer(716,247,.62,.008,4.8)]),
  amberVerdict:sound(1.02,.88,2,[...shell,layer(88,43,.73,.003,3.8),
    layer(55,36,.35,.006,3.2,{delay:.053}),layer(218,105,.34,.003,6.2,{delay:.073})],
    [crack,layer(1420,198,.91,.002,3.9),layer(2710,460,.58,.003,5.1,{delay:.098})]),
  amberRenew:sound(.30,.68,2,[layer(1046,988,.43,.002,4.7),
    layer(702,652,.25,.003,4.3),layer(1412,1300,.20,.002,5.2,{delay:.022})],
    [layer(4070,1500,.33,.004,6.7)]),
  amberRecall:sound(1.16,.69,2,[...amberChord.map(note=>({...note,length:.70})),
    layer(123,196,.36,.061,2.8),layer(91,57,.26,.050,3.5,{delay:.25})],
    [layer(844,1680,.59,.066,2.4,{flutter:.52}),layer(2085,771,.31,.049,2.7,{delay:.23})]),
  bloomLoad:sound(.35,.68,3,[layer(125,234,.43,.088,2.3,{modulation:.9,flutter:.62})],
    [layer(552,2280,.65,.10,1.9,{flutter:.76})]),
  bloomSpit:sound(.31,.72,4,[layer(136,60,.55,.003,5.1),layer(233,121,.26,.011,4.4,{modulation:.95})],
    [layer(970,286,1.21,.005,4.5,{flutter:.52}),layer(472,176,.74,.016,3.7)]),
  bloomBurst:sound(.46,.77,7,[...bubble,layer(182,52,.68,.003,6)],
    [fizz,layer(1520,230,.79,.004,3.6,{delay:.031,flutter:.64})]),
  bloomSplit:sound(.37,.69,3,[...bubble,layer(742,351,.31,.005,5.4,{delay:.065,modulation:1.35}),
    layer(960,423,.23,.003,5.7,{delay:.115,modulation:1.1})],[fizz]),
  bloomLand:sound(.155,.43,8,[layer(378,124,.43,.003,5.1,{modulation:1.16})],
    [layer(3140,780,.60,.0015,6.2)]),
  bloomChildBurst:sound(.23,.48,8,[...bubble,layer(238,94,.51,.002,6.3)],
    [layer(3940,1140,.82,.001,6.2,{flutter:.52})]),
  bloomFireworkLift:sound(.94,.82,3,[layer(116,54,.70,.003,5.6,{length:.25}),
    layer(76,104,.44,.018,3.3,{modulation:.73,flutter:.40}),
    layer(155,212,.25,.044,3.8,{modulation:.82,flutter:.42})],
    [layer(584,328,1.43,.009,3.0,{flutter:.48}),
      layer(1250,532,.92,.011,3.5,{flutter:.72}),
      layer(346,177,.72,.024,2.6,{delay:.06})]),
  bloomFireworkBurst:sound(.73,.83,3,[layer(129,53,.67,.002,5.5),
    layer(220,108,.24,.004,6.9)],
    [layer(2810,602,1.26,.001,6.2,{length:.25}),
      layer(1130,231,.97,.014,3.5,{flutter:.38}),
      layer(1640,493,.35,.075,3.4,{delay:.17,flutter:.64})]),
  bloomFireworkSplash:sound(1.20,.91,3,waterDrops,
    [layer(1560,604,.97,.011,3.9,{length:.56,flutter:.53}),
      layer(2331,673,.85,.027,2.4,{delay:.12,length:1.0,flutter:.83}),
      layer(894,358,.51,.036,2.8,{delay:.28,length:.84,flutter:.78}),
      layer(3195,970,.42,.028,3.6,{delay:.52,length:.64,flutter:.79})]),
  bloomToxicContact:sound(.23,.41,5,[layer(716,355,.20,.003,5.3,{modulation:1.1})],
    [layer(3850,1420,.69,.006,3.9,{flutter:.7})]),
  bloomGrowth:sound(.42,.57,8,[layer(82,184,.48,.045,2.1,{modulation:1.44,flutter:.6}),
    layer(281,445,.20,.025,2.6,{delay:.05,modulation:1.1})],[sporeWind]),
  bloomPressure:sound(.96,.70,3,[layer(44,67,.48,.21,1.4,{flutter:.46}),
    layer(100,142,.35,.18,2.6,{modulation:1.54,flutter:.63})],
    [layer(411,1960,.73,.14,2.5,{flutter:.72})]),
  bloomPodBlast:sound(.41,.75,8,[...bubble,layer(137,65,.69,.004,5.0),
    layer(71,48,.25,.009,3.7)],[fizz,layer(1180,330,.80,.006,4.7,{flutter:.67})]),
  bloomNetwork:sound(1.24,.86,2,[...bubble,layer(118,48,.74,.003,3.6),
    layer(63,34,.37,.013,2.8,{delay:.08}),layer(151,75,.34,.004,4.6,{delay:.17}),
    layer(513,152,.30,.034,4.1,{modulation:1.7,flutter:.57})],
    [fizz,layer(3110,380,1.01,.006,3.7,{flutter:.64}),
      layer(5630,1040,.57,.075,2,{delay:.24,flutter:.80}),
      layer(6900,1560,.26,.10,2.4,{delay:.43,flutter:.86})]),
  bloomHeart:sound(.29,.70,3,[layer(117,61,.66,.008,5.1,{length:.17}),
    layer(61,42,.34,.007,4.0,{length:.24}),
    layer(101,52,.46,.007,4.1,{delay:.092,length:.18,modulation:.63})],
    [layer(880,290,.61,.006,5.1,{flutter:.44})]),
  bloomSpread:sound(.71,.72,3,[layer(81,138,.55,.11,2.9,{modulation:1.5,flutter:.64}),
    layer(58,41,.38,.10,2.4,{flutter:.55}),
    layer(716,390,.23,.11,3,{modulation:1.65,flutter:.77})],
    [sporeWind,layer(3090,1120,.53,.13,2.6,{delay:.12,flutter:.7})]),
  bloomFusion:sound(.89,.81,2,[layer(530,132,.48,.25,1.2,{modulation:1.53,flutter:.67}),
    layer(105,52,.57,.18,1.5,{flutter:.51}),layer(55,44,.49,.22,1.4,{modulation:.55})],
    [layer(3180,540,.88,.24,1.3,{flutter:.68})]),
  bloomOpen:sound(.66,.79,2,[layer(104,221,.53,.066,2.3,{modulation:1.5,flutter:.56}),
    layer(58,81,.41,.071,2.6),
    layer(264,787,.23,.08,2.7,{modulation:1.4})],
    [layer(840,3900,.86,.056,2.66,{flutter:.68})]),
  bloomVerdict:sound(1.34,.87,2,[...bubble,layer(91,46,.69,.003,3.4),
    layer(55,34,.45,.014,2.7,{delay:.08}),layer(146,65,.37,.006,4.2,{delay:.12}),
    layer(227,79,.35,.004,4.6,{modulation:1.13})],
    [fizz,layer(3690,340,1.18,.004,3.1,{flutter:.65}),
      layer(731,165,.55,.036,2.6,{delay:.09,flutter:.60}),
      layer(5030,840,.64,.024,2.65,{delay:.20,flutter:.74})]),
  bloomWilt:sound(.73,.63,2,[layer(324,87,.52,.06,3.1,{modulation:1.14,flutter:.65})],
    [layer(2610,345,.75,.066,2.9,{flutter:.69})]),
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
    mix.gain.value=.86;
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
     case 'fortressShieldLand':this.play('amberShieldHit',e,mirrored,{gain:.73});break;
     case 'fortressWeapon':this.play('amberWeapon',e,mirrored);break;
     case 'fortressFormation':this.play(e.stage===1?'amberWard':'amberSeal',e,mirrored);break;
     case 'fortressImpact':
      if(e.star===2)this.play('amberShieldHit',e,mirrored,{group:'amberHit',window:.052,limit:2});
      else this.play('amberPulse',e,mirrored,{group:'amberPulse',window:.075,limit:2,gain:e.star===3?.76:1,pitch:e.star===4?.76:1});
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
      this.play('bloomFireworkBurst',e,mirrored,{gain:e.type==='toxicZone'?.72:1});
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
        if(e.cue==='pod'){gain=.66+e.index*.018;pitch=1.10-e.index*.022;}
        if(e.cue==='grow')gain=.48;
        if(e.cue==='launch'&&e.star===2)pitch=.78;
        this.play(bloomStages[e.cue],e,mirrored,{gain,pitch});
      }
      break;
     }
    }
  }
}
