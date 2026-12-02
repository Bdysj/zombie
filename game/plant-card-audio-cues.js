import {cueLayer as layer,cueSound as sound} from './cue-player.js';

// Fundamental, resonance, texture, texture amount and impact weight. Each row also
// describes the order of lower-star attacks independently of the number of targets.
const card=(material,beats)=>({material,beats:beats.map(row=>row.split(' '))});
export const plantCardProfiles={
  pea:card([162,578,1500,.78,.84],['strike','cut strike','dart dart dart roll','dart dart dart dart dart dart wave']),
  'classic-scaredy-shroom':card([217,837,1840,.59,.48],['puff puff','snap puff','whistle whistle puff','whistle whistle whistle whistle snap wave']),
  'classic-cattail':card([289,1468,2870,.95,.68],['dart dart','dart','dart dart dart snap','dart dart dart dart dart dart slide cut']),
  'glassjaw-flower':card([184,2105,4140,.69,1.10],['snap','cut snap','snap cut cut','cut cut cut cut snap']),
  'classic-sunflower':card([311,622,1850,.46,.52],['drop','cut cut','wave wave bloom','wave wave wave wave bloom']),
  'classic-twin-sunflower':card([246,932,1740,.52,.64],['drop drop','roll roll snap','wave wave snap','roll roll roll roll snap']),
  'classic-sun-shroom':card([156,465,1260,.68,.51],['puff','drop drop','slide slide slide bloom','slide slide slide slide bloom']),
  'classic-marigold':card([232,1349,2670,.65,.88],['stamp','dart stamp','roll slide stamp','dart dart dart dart drop stamp']),
  'classic-gold-magnet':card([115,1453,2320,.68,.81],['slide','dart slide','roll roll roll slide','cut cut cut cut snap']),
  'classic-lily-pad':card([157,689,2460,1.03,.66],['wave','wave wave','wave slide bloom','wave wave wave snap']),
  'classic-torchwood':card([119,393,1780,1.34,.89],['puff','puff wave','wave wave wave snap','wave wave wave wave snap']),
  'classic-coffee-bean':card([196,813,2850,1.12,.57],['puff','puff puff','puff puff puff bloom','puff puff puff puff snap']),
  'classic-magnet-shroom':card([105,1079,3260,.81,1.09],['snap','slide dart','cut cut cut snap','cut cut cut cut stamp']),
  'classic-umbrella-leaf':card([148,673,1420,.91,.80],['snap','snap dart','dart dart dart wave','dart dart dart dart wave']),
  'classic-imitater':card([196,1150,2440,.77,.47],['dart','dart snap','dart cut snap bloom','dart cut snap cut bloom']),
  'classic-blover':card([119,502,3110,1.45,.53],['wave','cut wave','roll cut cut','cut cut cut cut wave']),
  'classic-squash':card([70,231,865,1.12,1.32],['stamp','stamp stamp','stamp stamp stamp wave','stamp stamp stamp stamp stamp']),
  'classic-cherry-bomb':card([83,361,2090,1.20,1.31],['snap','snap puff','drop drop drop snap','snap snap snap snap stamp']),
  'classic-jalapeno':card([100,306,2150,1.48,1.02],['wave','wave slide','wave wave wave snap','wave wave wave wave snap']),
  'classic-tangle-kelp':card([88,528,1370,1.14,.90],['snap','cut snap','slide slide slide snap','slide slide slide slide wave']),
  'classic-grave-buster':card([74,296,1100,1.28,1.20],['stamp','cut stamp','dart dart wave','roll roll roll roll stamp']),
  'classic-hypno-shroom':card([263,1106,1720,.55,.59],['puff snap','cut cut','cut cut cut wave','cut cut cut cut wave']),
  'classic-ice-shroom':card([193,2240,4270,.83,.89],['wave','wave cut','cut cut cut snap','roll roll roll roll snap']),
};

const accents={
  strike:[.19,1.02,.70,.002,6],cut:[.15,1.49,1.24,.003,6],dart:[.17,1.28,.92,.003,6],
  roll:[.31,.94,.87,.018,4],wave:[.33,.73,1.05,.029,4],puff:[.23,1.05,.96,.012,5],
  snap:[.19,1.11,.84,.002,6],stamp:[.26,.70,.92,.002,5],drop:[.16,1.44,.57,.003,6],
  slide:[.25,.82,.88,.026,4],whistle:[.20,1.65,.49,.012,5],bloom:[.31,1.27,.59,.008,4],
};
const gestures={
  start:[.37,.76,.65,.065,3.2],lift:[.53,1.14,.76,.045,2.7],travel:[.47,1.40,.85,.036,2.8],
  press:[.32,.73,.55,.045,3.3],release:[.33,1.11,1.12,.003,4.4],settle:[.46,.66,.65,.047,3.5],
  end:[.24,.79,.52,.014,4],shard:[.26,1.72,.97,.003,5.4],graze:[.11,1.71,.65,.003,7],
  bed:[.65,.60,.44,.085,1.5],flight:[.32,1.38,.83,.014,5.0],
};

// The same stage markers have different motion and material inside each card.
// Order is lift, travel, compression, release, recovery.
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

function gesture([body,ring,grain,air,weight],key,[life,tone,texture,attack,decay],motion){
  if(motion){
    const [,color,detail]=accents[motion];
    tone*=.48+.52*color;
    texture*=.52+.48*detail;
  }
  const hard=attack<.012;
  const beats=motion==='roll'?3:['snap','drop','bloom','stamp'].includes(motion)?2:1;
  return sound(life,hard?.46:.35,hard?4:3,[
      ...Array.from({length:beats},(_,i)=>layer(body*tone*(1+i*.13),body*(hard?.49:1.21),
        .43*weight/(1+i*.8),attack,decay,{delay:i*life*.34,length:life*(1-i*.34),modulation:motion==='roll'?.83:.27})),
      layer(ring*tone,ring*(key==='shard'?.91:.62),.17,attack,decay+1,{delay:hard?.012:0})],
    [layer(grain*tone,grain*(hard?.36:.72),.78*air*texture,attack,decay,{flutter:hard?.25:.57})]);
}

export const plantCardCues=Object.fromEntries(Object.entries(plantCardProfiles).flatMap(([kind,{material:m}])=>{
  const [body,ring,grain,air,weight]=m;
  const score=stageScores[kind].split(' ');
  const cues=Object.entries({...accents,...gestures}).map(([key,spec])=>[kind+'/'+key,gesture(m,key,spec,score[stageRoles.indexOf(key)])]);
  cues.push([kind+'/verdict',sound(.84,.65,3,[
    layer(body,.49*body,.79*weight,.0025,4.8,{length:.48}),
    layer(ring*.76,ring*.46,.24,.004,4.4,{length:.52,modulation:.51}),
    layer(body*.60,body*.34,.23*weight,.014,4.9,{delay:.042,length:.57}),
  ],[layer(grain*.84,grain*.19,1.13*air,.002,5.2),
    layer(grain*1.13,grain*.56,.51*air,.018,4.4,{delay:.050,length:.56,flutter:.48})])]);
  return cues;
}));

Object.assign(plantCardCues,{
  coin:sound(.23,.44,4,[layer(1850,1725,.39,.002,5.1),layer(2674,2580,.21,.003,6.2),
    layer(2366,2206,.23,.005,6.7,{delay:.054})]),
  heal:sound(.30,.41,4,[layer(467,633,.36,.015,4.2),layer(727,958,.27,.023,5,{delay:.041})]),
  ward:sound(.29,.43,4,[layer(341,282,.31,.005,4.1),layer(981,840,.20,.007,5,{delay:.023})],
    [layer(1852,605,.46,.008,5.1)]),
  cleanse:sound(.23,.44,4,[layer(392,256,.29,.003,5.4),layer(836,1255,.31,.015,4.8,{delay:.036})],
    [layer(1690,675,.51,.006,6.8)]),
  turn:sound(.25,.45,4,[layer(374,300,.32,.012,5.1),layer(502,744,.34,.008,4.8,{delay:.057})]),
  armor:sound(.19,.43,4,[layer(548,315,.25,.002,5),layer(2271,1922,.17,.003,6.8)],
    [layer(3700,1130,.93,.002,6.3)]),
  catch:sound(.16,.41,4,[layer(195,97,.31,.003,6.1)],[layer(1140,271,.89,.004,5.8)]),
  burn:sound(.12,.32,4,[layer(138,109,.18,.009,5.7)],[layer(3150,665,.89,.009,5.5,{flutter:.71})]),
  freeze:sound(.27,.37,4,[layer(1960,1080,.23,.005,6.2),layer(861,725,.22,.013,5)],
    [layer(3623,548,.67,.005,6.5)]),
  thaw:sound(.25,.32,4,[layer(657,315,.22,.008,6)],[layer(2550,1220,.76,.009,5,{flutter:.50})]),
  buff:sound(.23,.36,4,[layer(316,427,.28,.009,5.0),layer(634,867,.25,.006,6.5,{delay:.055})]),
  bind:sound(.18,.33,4,[layer(224,142,.27,.007,6)],[layer(932,313,.73,.005,5.7)]),
  blind:sound(.19,.27,4,[layer(405,249,.27,.023,5.1)],[layer(1324,446,.63,.015,6.3)]),
});
