import {cueLayer as layer,cueSound as sound} from './cue-player.js';

// Each of the 23 plants has a dedicated acoustic material signature:
// [fundamental, resonance, noiseFreq, airLevel, weight, wave, noiseType, filter, drive, reverb, reverbTone, heavyEcho]
const card=(material,beats)=>({material,beats:beats.map(row=>row.split(' '))});

export const plantCardProfiles={
  pea:card([146,480,1280,.82,.96,'punch','pink','lp',1.65,.22,1100,false],
    ['strike','cut strike','dart dart dart roll','dart dart dart dart dart dart wave']),
  'classic-scaredy-shroom':card([198,740,1640,.66,.64,'tri','pink','bp',1.35,.32,1400,false],
    ['puff puff','snap puff','whistle whistle puff','whistle whistle whistle whistle snap wave']),
  'classic-cattail':card([254,1320,2480,.92,.78,'wood','pink','bp',1.45,.34,1850,false],
    ['dart dart','dart','dart dart dart snap','dart dart dart dart dart dart slide cut']),
  'glassjaw-flower':card([168,1880,3420,.76,1.18,'glass','pink','bp',1.65,.44,2400,false],
    ['snap','cut snap','snap cut cut','cut cut cut cut snap']),
  'classic-sunflower':card([294,588,1620,.52,.64,'bell','pink','lp',1.25,.42,1900,false],
    ['drop','cut cut','wave wave bloom','wave wave wave wave bloom']),
  'classic-twin-sunflower':card([247,740,1580,.58,.74,'bell','pink','lp',1.32,.46,1850,false],
    ['drop drop','roll roll snap','wave wave snap','roll roll roll roll snap']),
  'classic-sun-shroom':card([152,440,1180,.72,.64,'wood','pink','lp',1.35,.38,1450,false],
    ['puff','drop drop','slide slide slide bloom','slide slide slide slide bloom']),
  'classic-marigold':card([220,1280,2380,.68,.92,'bell','pink','bp',1.42,.40,2200,false],
    ['stamp','dart stamp','roll slide stamp','dart dart dart dart drop stamp']),
  'classic-gold-magnet':card([110,1260,2140,.74,.94,'metal','pink','bp',1.55,.42,1900,false],
    ['slide','dart slide','roll roll roll slide','cut cut cut cut snap']),
  'classic-lily-pad':card([138,590,1920,1.04,.82,'wood','pink','lp',1.48,.42,1350,false],
    ['wave','wave wave','wave slide bloom','wave wave wave snap']),
  'classic-torchwood':card([98,340,1420,1.28,1.08,'sub','brown','lp',1.95,.50,760,true],
    ['puff','puff wave','wave wave wave snap','wave wave wave wave snap']),
  'classic-coffee-bean':card([184,760,2560,1.06,.70,'tri','pink','bp',1.45,.34,1750,false],
    ['puff','puff puff','puff puff puff bloom','puff puff puff puff snap']),
  'classic-magnet-shroom':card([98,980,2680,.82,1.15,'metal','pink','bp',1.72,.44,1750,false],
    ['snap','slide dart','cut cut cut snap','cut cut cut cut stamp']),
  'classic-umbrella-leaf':card([136,610,1320,.92,.90,'wood','pink','lp',1.50,.32,1250,false],
    ['snap','snap dart','dart dart dart wave','dart dart dart dart wave']),
  'classic-imitater':card([188,1040,2180,.78,.62,'glass','pink','bp',1.38,.48,1950,false],
    ['dart','dart snap','dart cut snap bloom','dart cut snap cut bloom']),
  'classic-blover':card([108,450,2480,1.34,.68,'tri','pink','bp',1.48,.42,1550,false],
    ['wave','cut wave','roll cut cut','cut cut cut cut wave']),
  'classic-squash':card([66,210,720,1.14,1.42,'sub','brown','lp',2.15,.58,560,true],
    ['stamp','stamp stamp','stamp stamp stamp wave','stamp stamp stamp stamp stamp']),
  'classic-cherry-bomb':card([74,310,1520,1.24,1.46,'sub','brown','lp',2.35,.68,540,true],
    ['snap','snap puff','drop drop drop snap','snap snap snap snap stamp']),
  'classic-jalapeno':card([86,268,1620,1.38,1.20,'sub','brown','lp',2.10,.58,640,true],
    ['wave','wave slide','wave wave wave snap','wave wave wave wave snap']),
  'classic-tangle-kelp':card([82,460,1240,1.12,1.02,'wood','brown','lp',1.65,.46,980,false],
    ['snap','cut snap','slide slide slide snap','slide slide slide slide wave']),
  'classic-grave-buster':card([68,268,940,1.24,1.32,'punch','brown','lp',2.00,.52,620,true],
    ['stamp','cut stamp','dart dart wave','roll roll roll roll stamp']),
  'classic-hypno-shroom':card([246,988,1540,.60,.70,'bell','pink','bp',1.32,.58,1850,false],
    ['puff snap','cut cut','cut cut cut wave','cut cut cut cut wave']),
  'classic-ice-shroom':card([168,1980,3480,.88,1.04,'glass','crackle','lp',1.68,.62,2250,true],
    ['wave','wave cut','cut cut cut snap','roll roll roll roll snap']),
};

const accents={
  strike:[.22,1.00,.78,.002,5.6],cut:[.18,1.36,1.18,.002,5.8],dart:[.19,1.22,.94,.002,5.8],
  roll:[.36,.92,.90,.016,3.8],wave:[.42,.74,1.08,.024,3.4],puff:[.27,1.02,.98,.010,4.6],
  snap:[.22,1.08,.88,.002,5.6],stamp:[.34,.68,1.02,.002,4.4],drop:[.19,1.36,.64,.002,5.6],
  slide:[.30,.82,.92,.022,3.8],whistle:[.24,1.52,.54,.010,4.8],bloom:[.36,1.22,.66,.008,3.8],
};
const gestures={
  start:[.42,.78,.72,.055,3.0],lift:[.58,1.12,.80,.040,2.6],travel:[.52,1.32,.88,.032,2.7],
  press:[.36,.74,.62,.040,3.2],release:[.38,1.08,1.15,.002,4.0],settle:[.50,.68,.68,.042,3.3],
  end:[.28,.80,.56,.014,3.8],shard:[.32,1.58,.96,.002,5.0],graze:[.14,1.58,.68,.002,6.8],
  bed:[.72,.62,.50,.080,1.5],flight:[.36,1.32,.86,.012,4.8],
};

const stageRoles=['lift','travel','press','release','settle'];
const stageScores={
  pea:'drop roll slide dart snap',
  'classic-scaredy-shroom':'puff whistle slide snap puff',
  'classic-cattail':'drop dart roll dart wave',
  'glassjaw-flower':'snap cut slide snap drop',
  'classic-sunflower':'bloom wave slide bloom drop',
  'classic-twin-sunflower':'bloom roll whistle snap bloom',
  'classic-sun-shroom':'puff slide roll bloom puff',
  'classic-marigold':'roll stamp slide stamp drop',
  'classic-gold-magnet':'roll cut slide snap drop',
  'classic-lily-pad':'wave drop roll snap wave',
  'classic-torchwood':'puff wave snap dart puff',
  'classic-coffee-bean':'puff slide snap wave puff',
  'classic-magnet-shroom':'roll cut slide stamp cut',
  'classic-umbrella-leaf':'snap slide roll dart snap',
  'classic-imitater':'cut dart slide snap cut',
  'classic-blover':'wave roll slide wave cut',
  'classic-squash':'puff stamp slide stamp snap',
  'classic-cherry-bomb':'roll snap slide stamp drop',
  'classic-jalapeno':'wave wave slide puff slide',
  'classic-tangle-kelp':'slide roll snap snap drop',
  'classic-grave-buster':'stamp roll slide stamp roll',
  'classic-hypno-shroom':'puff slide whistle snap puff',
  'classic-ice-shroom':'bloom roll cut cut drop',
};

function gesture(m,key,[life,tone,texture,attack,decay],motion){
  const [body,ring,grain,air,weight,wave,noiseType,filter,drive,rev,revTone,heavyEcho]=m;
  if(motion){
    const [,color,detail]=accents[motion];
    tone*=.48+.52*color;
    texture*=.52+.48*detail;
  }
  const hard=attack<.012;
  const beats=motion==='roll'?3:['snap','drop','bloom','stamp'].includes(motion)?2:1;
  const isLoop=key==='bed'||key==='flight';
  const tones=[
    // Deep sub-foundation punch on every hard hit so NO impact ever sounds thin!
    ...(hard?[layer(Math.max(46,body*.72),Math.max(28,body*.34),.52*weight,.002,decay*.92,{wave:'sub',punch:1.35,punchMs:.018})]:[]),
    ...Array.from({length:beats},(_,i)=>layer(
      body*tone*(1+i*.12),
      body*(hard?.45:1.18),
      .48*weight/(1+i*.78),
      attack,decay,
      {delay:i*life*.30,length:life*(1-i*.30),wave,modulation:motion==='roll'?.75:.26,punch:hard?.9:0}
    )),
    layer(ring*tone,ring*(key==='shard'?.88:.60),.22,attack,decay+.8,{delay:hard?.010:0,wave:wave==='glass'||wave==='metal'||wave==='bell'?wave:'wood'}),
  ];
  const noises=[
    layer(grain*tone,grain*(hard?.30:.68),.84*air*texture,attack,decay,{noiseType,filter,q:1.25,flutter:hard?.22:.52}),
    ...(hard&&weight>.95?[layer(Math.min(680,grain*.42),92,.68*weight,.003,decay*.78,{noiseType:'brown',filter:'lp'})]:[]),
  ];
  const fx=isLoop
    ?{drive:Math.min(1.4,drive),reverb:0}
    :{
      drive,
      reverb:hard?rev:rev*.65,
      reverbTime:life<=.26?.15:hard?(heavyEcho?.95:.42):.35,
      reverbTone:revTone,
      ...(hard&&heavyEcho&&['stamp','wave','release'].includes(key)?{echo:[{delay:.18,gain:.24,pan:-.42,lp:revTone}]}:{}),
    };
  return sound(life,hard?.62:.46,life<=.26?7:hard?5:3,tones,noises,fx);
}

export const plantCardCues=Object.fromEntries(Object.entries(plantCardProfiles).flatMap(([kind,{material:m}])=>{
  const [body,ring,grain,air,weight,wave,noiseType,filter,drive,rev,revTone,heavyEcho]=m;
  const score=stageScores[kind].split(' ');
  const cues=Object.entries({...accents,...gestures}).map(([key,spec])=>[kind+'/'+key,gesture(m,key,spec,score[stageRoles.indexOf(key)])]);
  // 5★ Verdict: massive signature detonation / resonance with sub-bass drop + stereo reverb & echo tail!
  const verdictLen=heavyEcho?1.85:1.18;
  cues.push([kind+'/verdict',sound(verdictLen,heavyEcho?.92:.78,3,[
    layer(Math.max(44,body*.68),Math.max(24,body*.26),.88*weight,.002,3.1,{length:verdictLen*.65,wave:'sub',punch:1.85,punchMs:.026}),
    layer(body,body*.42,.64*weight,.003,4.0,{length:verdictLen*.55,wave,modulation:.42}),
    layer(ring*.74,ring*.44,.32,.004,3.8,{length:verdictLen*.60,wave:wave==='glass'||wave==='metal'||wave==='bell'?wave:'wood',modulation:.48}),
    layer(Math.max(36,body*.48),Math.max(22,body*.24),.56*weight,.014,2.8,{delay:.055,length:verdictLen*.78,wave:'sub'}),
  ],[
    layer(grain*.80,grain*.16,1.18*air,.002,4.0,{noiseType,filter,q:1.25}),
    layer(Math.min(540,grain*.46),58,1.12*weight,.005,2.6,{noiseType:'brown',filter:'lp'}),
    layer(grain*1.08,grain*.42,.56*air,.018,3.6,{delay:.055,length:verdictLen*.65,noiseType:'crackle',filter:'lp',flutter:.46}),
  ],{
    drive:Math.min(2.45,drive+.45),
    reverb:Math.min(.80,rev+.24),
    reverbTime:heavyEcho?1.95:1.15,
    reverbTone:revTone,
    echo:heavyEcho
      ?[{delay:.24,gain:.38,pan:-.52,lp:revTone},{delay:.54,gain:.26,pan:.54,lp:revTone*.68},{delay:.90,gain:.16,pan:-.40,lp:revTone*.48}]
      :[{delay:.20,gain:.24,pan:-.44,lp:revTone},{delay:.44,gain:.14,pan:.46,lp:revTone*.72}],
  })]);
  return cues;
}));

Object.assign(plantCardCues,{
  coin:sound(.32,.56,4,[
    layer(1568,1540,.38,.002,4.4,{wave:'bell'}),
    layer(2093,2060,.28,.003,5.0,{delay:.048,wave:'bell'}),
    layer(2637,2590,.20,.004,5.6,{delay:.092,wave:'bell'}),
  ],[],{drive:1.15,reverb:.36,reverbTime:.65,reverbTone:2800}),

  heal:sound(.38,.52,4,[
    layer(392,587.33,.40,.014,3.8,{wave:'bell'}),
    layer(587.33,880,.30,.020,4.2,{delay:.046,wave:'bell'}),
    layer(196,293.66,.26,.018,4.0,{wave:'tri'}),
  ],[],{drive:1.15,reverb:.44,reverbTime:.85,reverbTone:2200}),

  ward:sound(.36,.56,4,[
    layer(260,196,.42,.004,3.8,{wave:'wood',punch:.7}),
    layer(784,659,.26,.006,4.4,{delay:.022,wave:'bell'}),
  ],[
    layer(1480,460,.48,.006,4.8,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.3,reverb:.36,reverbTime:.75,reverbTone:1600}),

  cleanse:sound(.30,.54,4,[
    layer(349,233,.34,.003,4.8,{wave:'wood'}),
    layer(740,1175,.36,.014,4.4,{delay:.034,wave:'bell'}),
  ],[
    layer(1620,580,.50,.005,5.8,{noiseType:'pink',filter:'bp'}),
  ],{drive:1.2,reverb:.38,reverbTime:.75,reverbTone:2400}),

  turn:sound(.34,.56,4,[
    layer(330,247,.38,.010,4.6,{wave:'bell'}),
    layer(440,698,.38,.008,4.2,{delay:.055,wave:'bell'}),
  ],[],{drive:1.2,reverb:.48,reverbTime:.95,reverbTone:2000}),

  armor:sound(.26,.58,4,[
    layer(164,64,.48,.002,5.6,{wave:'sub',punch:1.1}),
    layer(512,380,.34,.002,4.8,{wave:'metal'}),
    layer(1680,1520,.20,.002,6.2,{wave:'metal'}),
  ],[
    layer(2950,820,.82,.002,6.0,{noiseType:'pink',filter:'bp',q:1.6}),
  ],{drive:1.45,reverb:.26,reverbTime:.48,reverbTone:1800}),

  catch:sound(.20,.54,4,[
    layer(184,74,.50,.002,5.8,{wave:'wood',punch:1.0}),
  ],[
    layer(1120,245,.86,.003,5.4,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.4,reverb:.18,reverbTime:.34}),

  burn:sound(.16,.40,4,[
    layer(116,74,.28,.008,5.2,{wave:'sub'}),
  ],[
    layer(2400,520,.86,.008,5.0,{noiseType:'crackle',filter:'lp',flutter:.64}),
  ],{drive:1.42,reverb:.20,reverbTime:.36}),

  freeze:sound(.36,.52,4,[
    layer(1480,820,.30,.003,5.2,{wave:'glass'}),
    layer(720,540,.28,.010,4.6,{wave:'glass'}),
    layer(156,72,.38,.004,5.4,{wave:'sub'}),
  ],[
    layer(2950,480,.74,.003,5.8,{noiseType:'crackle',filter:'lp'}),
  ],{drive:1.38,reverb:.48,reverbTime:.95,reverbTone:2400}),

  thaw:sound(.28,.40,4,[
    layer(540,260,.28,.006,5.4,{wave:'glass'}),
  ],[
    layer(2100,880,.70,.008,4.8,{noiseType:'pink',filter:'lp',flutter:.45}),
  ],{drive:1.22,reverb:.32,reverbTime:.65,reverbTone:2000}),

  buff:sound(.30,.48,4,[
    layer(294,440,.34,.008,4.6,{wave:'bell'}),
    layer(587,880,.28,.006,5.4,{delay:.052,wave:'bell'}),
  ],[],{drive:1.18,reverb:.38,reverbTime:.75,reverbTone:2200}),

  bind:sound(.22,.46,4,[
    layer(186,98,.42,.005,5.4,{wave:'wood',punch:.8}),
  ],[
    layer(880,260,.74,.004,5.2,{noiseType:'pink',filter:'lp'}),
  ],{drive:1.38,reverb:.22,reverbTime:.40}),

  blind:sound(.24,.36,4,[
    layer(340,196,.34,.020,4.8,{wave:'tri'}),
  ],[
    layer(1180,380,.62,.014,5.6,{noiseType:'pink',filter:'bp'}),
  ],{drive:1.2,reverb:.30,reverbTime:.55}),
});
