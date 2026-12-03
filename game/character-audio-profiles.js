import {cueLayer as layer,cueSound as sound} from './cue-player.js';

// Per-Character Unique Acoustic Signatures for ALL 34 Zombies and ALL 53 Plants (Zero Generic Reuse!)
// Each character maps its personality, physical weight, and thematic archetype to dedicated instruments & foley:
// - Brute / Heavy: taiko war-drums, anvil strikes, contrabass brass horns, brown earth rumble + canyon echoes
// - Playful / Cute: marimba, musicbox/celesta, bubble pops, elastic rubber boings (pitchLfo)
// - Stealth / Agile: bamboo reed/flute, tight silk swish, razor metal transients
// - Aquatic: liquid bubble formants, deep hydrophone swells, sonar bells
// - Ice: crystalline glass harmonics, sharp crackle shatters, bright glacial reverb
// - Fire / Explosive: blazing brass/saw sweeps, roaring crackle, heavy sub-drop
// - Dark / Undead: eerie cathedral pipe organ, hollow bone wood, misty echo
// - Retro / Arcade: authentic chiptune square/tri arpeggios & CRT glitch pops

const echoLong=(lp=580)=>[
  {delay:.23,gain:.38,pan:-.54,lp},
  {delay:.52,gain:.26,pan:.56,lp:lp*.68},
  {delay:.90,gain:.16,pan:-.42,lp:lp*.46},
];
const echoMid=(lp=820)=>[
  {delay:.19,gain:.26,pan:-.46,lp},
  {delay:.41,gain:.15,pan:.48,lp:lp*.70},
];

// Compact profile definition:
// [id, archetype, primaryWave, accentWave, baseHz, accentHz, noiseHz, noiseType, filter, weight, punch, drive, rev, revTone, lfo, lfoRate, scale]
const ZOMBIE_SPECS=[
  // Heavy / Titan Brutes (taiko, anvil, brass, sub-earth)
  ['classic-gargantuar','titan','taiko','brass',54,132,520,'brown','lp',1.55,2.25,2.45,.72,520,0,0,'titan'],
  ['classic-dr-zomboss','titan','anvil','brass',48,186,740,'brown','lp',1.60,2.30,2.50,.76,620,0,0,'titan'],
  ['classic-zombie-yeti','brute','taiko','glass',66,1180,1420,'crackle','lp',1.38,2.05,2.25,.66,1280,.06,12,'heavy'],
  ['classic-zomboni','brute','saw','glass',58,860,680,'brown','lp',1.35,1.85,2.20,.54,840,.08,24,'heavy'],
  ['classic-catapult-zombie','brute','taiko','wood',72,290,940,'brown','lp',1.30,1.90,2.10,.56,720,0,0,'heavy'],
  ['charger','brute','taiko','brass',76,164,820,'brown','lp',1.24,1.88,2.08,.48,680,0,0,'heavy'],
  ['shell','brute','wood','taiko',82,228,760,'brown','lp',1.28,1.76,1.98,.54,740,0,0,'heavy'],

  // Armored / Military / Industrial
  ['shield','armor','anvil','brass',102,498,1920,'pink','bp',1.14,1.62,1.88,.44,1480,0,0,'medium'],
  ['classic-buckethead','armor','anvil','metal',118,620,2380,'pink','bp',1.12,1.64,1.92,.46,1680,0,0,'medium'],
  ['classic-bucket-ducky','armor','anvil','bubble',94,540,1620,'pink','lp',1.15,1.58,1.86,.52,1260,.08,11,'medium'],
  ['classic-flag-zombie','military','brass','taiko',110,220,1360,'pink','lp',1.06,1.50,1.78,.56,1120,0,0,'medium'],
  ['classic-ladder-zombie','engineer','wood','metal',134,580,1680,'pink','lp',1.04,1.46,1.72,.38,1180,0,0,'medium'],
  ['classic-digger-zombie','miner','anvil','wood',92,760,1860,'crackle','lp',1.08,1.55,1.85,.46,1150,.06,26,'medium'],
  ['classic-bobsled-team','alpine','metal','taiko',86,980,2180,'crackle','bp',1.22,1.72,1.98,.58,1450,0,0,'heavy'],

  // Playful / Childish / Toy / Comedic (marimba, bubble, rubber, musicbox)
  ['classic-imp','playful','marimba','rubber',286,620,2150,'pink','bp',.76,1.25,1.42,.26,1850,.14,18,'nimble'],
  ['classic-ducky-tube','playful','rubber','bubble',218,520,1640,'pink','lp',.84,1.22,1.46,.36,1420,.22,15,'nimble'],
  ['classic-conehead','playful','wood','rubber',156,374,1580,'pink','lp',.96,1.42,1.64,.30,1180,.10,12,'medium'],
  ['classic-cone-ducky','playful','rubber','wood',142,418,1480,'pink','lp',.98,1.40,1.66,.38,1220,.14,13,'medium'],
  ['classic-jack-in-the-box','playful','musicbox','rubber',262,880,2480,'pink','bp',.92,1.48,1.74,.44,1780,.16,14,'nimble'],
  ['classic-pogo-zombie','playful','rubber','metal',196,540,1820,'pink','bp',.88,1.38,1.56,.34,1620,.24,19,'nimble'],
  ['classic-balloon-zombie','playful','rubber','reed',248,680,2240,'pink','bp',.80,1.32,1.48,.38,1740,.18,11,'nimble'],
  ['classic-bungee-zombie','playful','rubber','brass',164,460,1960,'pink','bp',.96,1.48,1.68,.42,1480,.20,16,'medium'],

  // Musical / Disco / Retro Arcade
  ['classic-dancing-zombie','disco','brass','bell',124,494,2100,'pink','bp',1.02,1.58,1.76,.46,1620,.08,9,'medium'],
  ['classic-backup-dancer','disco','marimba','bell',178,660,2350,'pink','bp',.86,1.38,1.56,.34,1820,0,0,'nimble'],
  ['nes-zombie','arcade','sq','tri',232,696,1880,'pink','bp',.92,1.45,1.72,.28,1550,0,0,'nimble'],
  ['chibi-zombie','arcade','sq','marimba',312,832,2260,'pink','bp',.78,1.30,1.52,.26,1860,.12,16,'nimble'],

  // Aquatic / Stealth / Martial / Undead
  ['classic-dolphin-rider','aquatic','bubble','reed',204,740,1920,'pink','lp',.94,1.38,1.58,.44,1520,.16,14,'medium'],
  ['classic-snorkel','aquatic','bubble','bell',146,560,1380,'pink','lp',.90,1.32,1.54,.50,1180,.14,10,'nimble'],
  ['female-cartoon-zombie','assassin','reed','metal',244,1180,3200,'pink','bp',.88,1.42,1.62,.36,2280,0,0,'nimble'],
  ['classic-pole-vaulting','agile','reed','wood',182,492,2080,'pink','bp',.94,1.44,1.60,.34,1580,0,0,'nimble'],
  ['male-cartoon-zombie','fire','brass','taiko',104,312,1620,'crackle','lp',1.12,1.72,1.98,.48,960,0,0,'medium'],
  ['mire-zombie','dark','organ','bubble',88,246,980,'brown','lp',1.06,1.40,1.74,.52,780,.12,8,'medium'],
  ['classic-newspaper','grumpy','organ','wood',132,420,2780,'crackle','bp',.98,1.46,1.72,.34,1540,.10,20,'medium'],
  ['normal','undead','organ','wood',116,284,1260,'pink','lp',.96,1.34,1.62,.32,960,.06,7,'medium'],
];

const PLANT_SPECS=[
  // Pea Shooters (each species has its own chamber, pitch, and instrument accent!)
  ['pea','shooter','punch','wood',148,320,1320,'pink','lp',1.00,1.48,1.62,.18,1180,0,0,'medium'],
  ['classic-repeater','shooter','wood','marimba',174,412,1580,'pink','lp',.96,1.46,1.60,.20,1340,0,0,'medium'],
  ['classic-gatling-pea','military','brass','metal',126,520,1960,'pink','lp',1.12,1.65,1.86,.26,1420,.06,28,'medium'],
  ['classic-threepeater','chorus','wood','bell',162,486,1460,'pink','lp',1.02,1.44,1.58,.28,1520,0,0,'medium'],
  ['classic-split-pea','agile','punch','rubber',188,376,1640,'pink','lp',.96,1.42,1.58,.22,1380,.10,16,'medium'],

  // Ice / Glacial Plants
  ['frost','ice','glass','punch',152,1260,2850,'crackle','lp',.98,1.40,1.56,.44,2250,0,0,'medium'],
  ['classic-winter-melon','ice','taiko','glass',84,1420,2680,'crackle','lp',1.30,1.88,2.04,.58,2150,0,0,'heavy'],
  ['classic-ice-shroom','ice','glass','musicbox',116,1840,3200,'crackle','lp',1.18,1.68,1.76,.66,2450,.06,9,'medium'],

  // Playful / Mushroom / Spore / Cute Plants
  ['classic-puff-shroom','playful','marimba','bubble',234,560,1520,'pink','lp',.78,1.22,1.40,.24,1460,.12,14,'nimble'],
  ['classic-sea-shroom','aquatic','bubble','musicbox',208,680,1740,'pink','lp',.82,1.24,1.44,.38,1620,.16,13,'nimble'],
  ['classic-scaredy-shroom','stealth','reed','marimba',216,640,1880,'pink','bp',.76,1.18,1.38,.30,1560,.14,17,'nimble'],
  ['classic-sun-shroom','playful','marimba','musicbox',254,760,1360,'pink','lp',.74,1.15,1.34,.36,1780,0,0,'nimble'],
  ['classic-hypno-shroom','mystic','musicbox','organ',242,960,1680,'pink','bp',.84,1.20,1.38,.58,1920,.18,9,'nimble'],
  ['classic-gloom-shroom','dark','organ','taiko',98,340,1280,'brown','lp',1.14,1.56,1.84,.48,920,.08,11,'medium'],
  ['bloom','toxic','bubble','taiko',114,420,1620,'pink','lp',1.10,1.60,1.82,.44,1080,.14,15,'medium'],

  // Explosive / Brutal / Heavy Fortress Plants
  ['classic-doom-shroom','titan','organ','taiko',46,168,540,'brown','lp',1.58,2.30,2.52,.82,500,0,0,'heavy'],
  ['classic-cherry-bomb','fire','taiko','brass',78,320,1480,'crackle','lp',1.38,2.05,2.28,.64,620,0,0,'heavy'],
  ['classic-jalapeno','fire','brass','saw',88,360,1760,'crackle','lp',1.24,1.82,2.14,.56,740,.08,18,'medium'],
  ['classic-potato-mine','brute','taiko','anvil',72,260,1180,'brown','lp',1.34,1.98,2.18,.58,640,0,0,'nimble'],
  ['classic-squash','brute','rubber','taiko',68,210,820,'brown','lp',1.42,2.10,2.24,.56,580,.16,12,'heavy'],
  ['classic-cob-cannon','titan','brass','taiko',62,240,980,'brown','lp',1.48,2.15,2.36,.68,600,0,0,'heavy'],
  ['classic-melon-pult','brute','taiko','wood',92,268,1240,'brown','lp',1.28,1.84,1.98,.42,860,0,0,'heavy'],
  ['nut','fortress','wood','bell',138,392,1380,'pink','lp',1.16,1.58,1.72,.38,1180,0,0,'heavy'],
  ['classic-tallnut','fortress','taiko','anvil',84,310,960,'brown','lp',1.36,1.86,2.04,.52,820,0,0,'heavy'],
  ['classic-pumpkin','fortress','wood','organ',112,330,1180,'pink','lp',1.16,1.54,1.74,.48,1080,0,0,'heavy'],
  ['classic-spikerock','armor','anvil','metal',96,460,2180,'crackle','lp',1.26,1.80,2.04,.46,1220,0,0,'medium'],
  ['classic-spikeweed','agile','metal','reed',164,680,2640,'pink','bp',.92,1.44,1.68,.28,1580,0,0,'nimble'],

  // Stealth / Blade / Organic Chompers / Thorns
  ['woodland-mushroom','assassin','reed','metal',192,1140,3480,'pink','bp',.96,1.52,1.74,.34,2180,0,0,'nimble'],
  ['umber-mushroom','assassin','reed','taiko',118,380,1520,'brown','lp',1.12,1.64,1.86,.38,980,0,0,'medium'],
  ['glassjaw-flower','assassin','glass','anvil',168,1620,3360,'crackle','bp',1.16,1.68,1.78,.46,2380,0,0,'medium'],
  ['classic-chomper','brute','wood','taiko',102,340,1480,'brown','lp',1.24,1.78,1.98,.40,880,.08,10,'heavy'],
  ['snapping-vine','agile','rubber','wood',148,460,2240,'pink','bp',1.04,1.56,1.72,.32,1260,.12,15,'medium'],
  ['classic-cactus','sharp','reed','metal',186,920,3180,'pink','bp',.98,1.50,1.68,.28,1860,0,0,'medium'],
  ['classic-cattail','agile','reed','marimba',248,1220,2640,'pink','bp',.88,1.36,1.54,.34,1960,.08,14,'nimble'],

  // Lobbers / Star / Support / Economy / Utility
  ['classic-cabbage-pult','lob','wood','marimba',152,360,1280,'pink','lp',1.02,1.44,1.58,.26,1120,0,0,'medium'],
  ['classic-kernel-pult','playful','marimba','bubble',214,492,1720,'pink','lp',.92,1.34,1.52,.26,1360,.10,16,'medium'],
  ['classic-starfruit','celestial','musicbox','glass',276,1180,2560,'pink','bp',.88,1.30,1.44,.46,2320,0,0,'nimble'],
  ['classic-sunflower','radiant','bell','musicbox',294,880,1680,'pink','lp',.76,1.12,1.26,.44,2100,0,0,'medium'],
  ['classic-twin-sunflower','radiant','musicbox','bell',262,1046,1740,'pink','lp',.82,1.18,1.30,.48,2180,0,0,'medium'],
  ['classic-marigold','treasure','anvil','musicbox',238,1568,2480,'pink','bp',.92,1.32,1.42,.44,2420,0,0,'medium'],
  ['classic-gold-magnet','magnetic','organ','bell',128,1320,2140,'pink','bp',1.00,1.42,1.58,.46,1960,.08,12,'medium'],
  ['classic-magnet-shroom','magnetic','organ','anvil',104,980,2580,'pink','bp',1.12,1.56,1.74,.48,1780,.10,14,'medium'],
  ['classic-lily-pad','aquatic','bubble','marimba',168,540,1820,'pink','lp',.86,1.22,1.44,.44,1420,.14,11,'medium'],
  ['classic-flower-pot','earth','wood','marimba',164,440,1360,'pink','lp',.96,1.36,1.52,.32,1180,0,0,'medium'],
  ['classic-plantern','radiant','bell','organ',220,660,1620,'pink','lp',.86,1.22,1.34,.56,1980,0,0,'medium'],
  ['classic-torchwood','fire','wood','brass',98,352,1480,'crackle','lp',1.16,1.62,1.96,.50,820,0,0,'medium'],
  ['classic-coffee-bean','playful','marimba','rubber',296,740,2240,'pink','bp',.76,1.26,1.46,.30,1820,.16,20,'nimble'],
  ['classic-umbrella-leaf','playful','rubber','wood',146,520,1420,'pink','lp',.94,1.38,1.54,.30,1320,.18,14,'medium'],
  ['classic-blover','wind','reed','tri',142,580,2480,'pink','bp',.84,1.22,1.46,.42,1620,.10,12,'nimble'],
  ['classic-garlic','comedic','rubber','brass',128,284,1320,'pink','lp',1.02,1.48,1.72,.38,980,.18,11,'medium'],
  ['classic-tangle-kelp','aquatic','bubble','organ',96,420,1380,'brown','lp',1.06,1.48,1.68,.48,960,.16,10,'medium'],
  ['classic-grave-buster','dark','organ','anvil',74,296,1040,'brown','lp',1.26,1.76,1.98,.54,680,0,0,'heavy'],
  ['classic-imitater','mystic','glass','musicbox',208,1080,2180,'pink','bp',.80,1.22,1.38,.52,2080,.12,13,'medium'],
];

function hashSeed(str){
  let h=2166136261;
  for(let i=0;i<str.length;i++)h=Math.imul(h^str.charCodeAt(i),16777619);
  return h>>>0;
}

function buildCharacterCues(spec,isZombie){
  const [id,arch,w1,w2,f1,f2,nf,nt,flt,wt,pn,drv,rev,revTone,lfo,lfoRate,scale]=spec;
  const seed=hashSeed(id);
  const titan=scale==='titan';
  const heavy=titan||scale==='heavy';
  const nimble=scale==='nimble';
  const playful=arch==='playful'||arch==='comedic';
  const dark=arch==='dark'||arch==='undead';
  const subHz=Math.max(26,Math.min(110,f1*(titan?.55:heavy?.68:.78)));

  // 1. Unique Entrance / Spawn cue (Gargantuar = earth-shaking war-horn + taiko stomp; Imp = bright bouncy marimba hop!)
  const spawnDur=titan?1.08:heavy?.68:nimble?.34:.44;
  const subWeight=titan?.94:heavy?.76:playful||nimble?.12:.42;
  const spawn=sound(spawnDur,titan?.96:heavy?.84:.68,3,[
    ...(subWeight>.15?[layer(subHz*(titan?1.25:1.12),subHz*.52,subWeight*wt,.003,titan?2.6:4.2,{wave:titan?'taiko':'sub',punch:pn*.9,length:spawnDur*.78})]:[]),
    layer(f1*(playful?.92:1.0),f1*(playful?1.62:.62),(playful||nimble?.74:.52)*wt,playful?.004:.004,playful?4.8:4.0,{wave:w1,pitchLfo:lfo,pitchLfoRate:lfoRate,delay:titan?.04:0}),
    layer(f2*(playful?.96:1.0),f2*(playful?1.38:.76),playful||nimble?.50:.34,playful?.032:.022,4.4,{wave:w2,delay:titan?.09:.045,pitchLfo:lfo*.7,pitchLfoRate:lfoRate}),
    ...(titan?[layer(f1*.92,f1*.78,.46,.07,2.2,{wave:'brass',delay:.06,length:spawnDur*.88})]:[]),
  ],[
    layer(nf*(titan?.72:1.0),nf*.24,(titan?1.18:heavy?.92:.58)*wt,.004,titan?2.8:4.4,{noiseType:nt,filter:flt,q:1.25}),
    ...(heavy?[layer(380,64,1.08*wt,.008,2.8,{noiseType:'brown',filter:'lp'})]:[]),
  ],{
    drive:Math.min(2.45,drv+(titan?.28:0)),
    reverb:Math.min(.78,rev+(titan?.24:.08)),
    reverbTime:titan?1.85:heavy?1.15:.55,
    reverbTone:revTone,
    ...(titan?{echo:echoMid(560)}:{}),
    seed:seed^0x1111,
  });

  // 2. Unique Basic Attack / Launch cue
  const atkDur=titan?.56:heavy?.34:nimble?.21:.26;
  const atkSub=titan?.82:heavy?.76:playful?.22:nimble?.34:.66;
  const attack=sound(atkDur,titan?.90:heavy?.84:.76,8,[
    layer(Math.max(36,subHz*1.32),Math.max(24,subHz*.58),atkSub*wt,.002,titan?4.0:5.6,{wave:heavy?'taiko':'sub',punch:pn,punchMs:titan?.024:.015}),
    layer(f1*(playful?.92:1.08),f1*(playful?1.44:.44),(playful?.68:.54)*wt,.002,5.6,{wave:w1,modulation:dark?.55:.28,pitchLfo:lfo,pitchLfoRate:lfoRate}),
    layer(f2,f2*(playful?1.26:.62),playful?.42:.28,.003,6.4,{wave:w2,delay:.012}),
  ],[
    layer(nf,nf*.26,.90*wt,.002,5.0,{noiseType:nt,filter:flt,q:1.3,flutter:playful?.36:.22}),
    ...(heavy||(!isZombie&&!playful)?[layer(Math.min(480,nf*.45),84,.68*wt,.003,4.6,{noiseType:'brown',filter:'lp'})]:[]),
  ],{
    drive:drv,
    reverb:Math.min(.42,rev*.62),
    reverbTime:titan?.85:.28,
    reverbTone:revTone,
    seed:seed^0x2222,
  });

  // 3. Unique Normal Hit / Strike Impact cue
  const hitDur=titan?.62:heavy?.36:nimble?.20:.26;
  const hitSub=titan?.88:heavy?.82:playful?.26:nimble?.38:.72;
  const hit=sound(hitDur,titan?.94:heavy?.86:.78,8,[
    layer(Math.max(34,subHz*1.36),Math.max(24,subHz*.52),hitSub*wt,.0015,titan?3.8:5.8,{wave:heavy?'taiko':'punch',punch:pn*1.12,punchMs:titan?.024:.014}),
    layer(f1*1.12,f1*(playful?1.36:.42),(playful?.68:.52)*wt,.0015,5.8,{wave:w1,pitchLfo:lfo*.8,pitchLfoRate:lfoRate}),
    layer(f2*1.08,f2*(playful?1.18:.56),playful?.44:.32,.002,6.2,{wave:w2,delay:.008}),
  ],[
    layer(nf*1.15,nf*.22,.98*wt,.0015,5.0,{noiseType:nt,filter:flt,q:1.35,flutter:playful?.38:.24}),
    ...(heavy?[layer(440,74,1.06*wt,.004,3.8,{noiseType:'brown',filter:'lp'})]:[]),
  ],{
    drive:Math.min(2.35,drv+.14),
    reverb:Math.min(.52,rev*.75),
    reverbTime:titan?1.05:heavy?.62:.32,
    reverbTone:revTone,
    seed:seed^0x3333,
  });

  // 4. Unique Skill Cast / Burst cue (1–4★ signature beats)
  const skillDur=titan?1.02:heavy?.72:nimble?.42:.56;
  const skill=sound(skillDur,titan?.94:heavy?.88:.82,6,[
    ...(heavy?[layer(Math.max(38,subHz*1.22),Math.max(25,subHz*.55),.33*wt,.003,4.5,{wave:'sub'})]:[]),
    layer(f1,f1*(playful?1.65:.62),.68*wt,.003,4.2,{wave:w1,modulation:.44,pitchLfo:lfo,pitchLfoRate:lfoRate}),
    layer(f2,f2*(playful?1.32:.64),.38,.006,4.6,{wave:w2,delay:.024,pitchLfo:lfo*.7,pitchLfoRate:lfoRate}),
    layer(f2*1.5,f2*1.18,.22,.012,5.0,{wave:w1==='musicbox'||w2==='musicbox'?'musicbox':w2,delay:.065}),
  ],[
    layer(nf*1.18,nf*.20,1.08*wt,.002,4.0,{noiseType:nt,filter:flt,q:1.3,flutter:.35}),
    layer(nf*1.1,nf*.32,.35*wt,.005,4.6,{noiseType:nt,filter:'bp',q:1.55}),
  ],{
    drive:Math.min(2.4,drv+.24),
    reverb:Math.min(.68,rev+.14),
    reverbTime:titan?1.55:heavy?1.15:.75,
    reverbTone:revTone,
    ...(heavy?{echo:echoMid(revTone)}:{}),
    seed:seed^0x4444,
  });

  // 5. Unique 5★ Signature Verdict / Execution cue (every character has its OWN unmistakable finale!)
  const verdictDur=titan?2.45:heavy?1.88:1.42;
  const verdict=sound(verdictDur,titan?1.0:.95,2,[
    ...(heavy?[layer(Math.max(26,subHz*1.15),Math.max(20,subHz*.42),.58*wt,.002,2.7,{wave:'taiko',punch:Math.min(1.6,pn),punchMs:.028,length:verdictDur*.68})]:[]),
    layer(f1*1.04,f1*(playful?1.45:.42),.58*wt,.003,3.5,{wave:w1,modulation:.52,pitchLfo:lfo,pitchLfoRate:lfoRate,length:verdictDur*.58}),
    layer(f2*1.12,f2*.62,.42,.010,3.8,{wave:w2,delay:.035,length:verdictDur*.62}),
    layer(f2*1.5,f2*1.02,.28,.024,4.2,{wave:w2,delay:.095,length:verdictDur*.52}),
  ],[
    layer(nf*1.25,nf*.16,1.22*wt,.002,3.4,{noiseType:nt,filter:flt,q:1.25}),
    layer(nf*.82,nf*.18,.68*wt,.005,2.7,{noiseType:nt,filter:flt}),
    layer(Math.min(3400,nf*1.4),360,.76*wt,.02,3.2,{delay:.055,noiseType:'crackle',filter:'lp',flutter:.52}),
  ],{
    drive:Math.min(2.6,drv+.45),
    reverb:Math.min(.84,rev+.26),
    reverbTime:titan?2.35:heavy?1.95:1.45,
    reverbTone:revTone,
    tail:titan?1.15:.65,
    echo:heavy?echoLong(revTone):echoMid(revTone),
    seed:seed^0x5555,
  });

  return {
    [`char:${id}:spawn`]:spawn,
    [`char:${id}:attack`]:attack,
    [`char:${id}:hit`]:hit,
    [`char:${id}:skill`]:skill,
    [`char:${id}:verdict`]:verdict,
    ...Object.fromEntries([
      [[1,1],.22],
      [[1.1,.78],.29],
      [[.83,1.25,.96],.37],
      [[1.35,.91,.72],.43],
      [[.76,1.32,1.64,1.0],.59],
    ].map(([intervals,duration],index)=>{
      const offsets=[0,.042,.091,.15];
      const tones=intervals.map((ratio,h)=>{
        const start=(h%2?f2:f1*1.45)*ratio;
        return layer(start,start*(h%2?1.18:.67),h===0?.56:.36,.008,5.6,{
          wave:h%2?w2:w1,delay:offsets[h],length:duration-offsets[h],
          pitchLfo:lfo*.55,pitchLfoRate:lfoRate,
        });
      });
      return [`char:${id}:cast${index+1}`,sound(duration,.68,3,tones,[
        layer(nf*(1+index*.14),nf*.48,.46,.006,5.4,{noiseType:nt,filter:'bp',q:1.7,flutter:.33}),
      ],{reverb:rev*.44,reverbTime:.25+index*.065,reverbTone:revTone,seed:seed^(0x5431+index)})];
    })),
  };
}

export const CHARACTER_ARCHETYPES=Object.fromEntries([
  ...ZOMBIE_SPECS.map(s=>[s[0],{faction:'zombies',archetype:s[1],primary:s[2],accent:s[3],scale:s[16]}]),
  ...PLANT_SPECS.map(s=>[s[0],{faction:'plants',archetype:s[1],primary:s[2],accent:s[3],scale:s[16]}]),
]);

export const characterCues={
  ...Object.assign({},...ZOMBIE_SPECS.map(s=>buildCharacterCues(s,true))),
  ...Object.assign({},...PLANT_SPECS.map(s=>buildCharacterCues(s,false))),

  // ============ DISTINCT AUTO-BATTLER COMBAT STATE CUES (满蓝 / 起手 / 打断 / 处决) ============
  // Full MP (满蓝): bright sparkling ascending triad chime (unmistakable readiness pulse!)
  'state:manaFull':sound(.42,.66,6,[
    layer(523.25,523.25,.34,.004,4.8,{wave:'musicbox',delay:0,length:.26}),
    layer(659.25,659.25,.32,.004,4.8,{wave:'musicbox',delay:.048,length:.28}),
    layer(783.99,783.99,.34,.004,4.4,{wave:'bell',delay:.096,length:.30}),
    layer(1046.5,1046.5,.28,.006,4.2,{wave:'glass',delay:.145,length:.27}),
  ],[
    layer(2600,4200,.34,.01,5.2,{noiseType:'pink',filter:'bp',q:1.8}),
  ],{drive:1.18,reverb:.44,reverbTime:.85,reverbTone:2600,seed:0x9001}),

  // Skill Windup (起手/蓄力): tense rising resonant swell signaling counterplay/interrupt window!
  'state:skillWindup':sound(.52,.72,6,[
    layer(146,392,.54,.06,2.2,{wave:'brass',modulation:.36}),
    layer(292,784,.34,.08,2.5,{wave:'glass'}),
    layer(74,148,.48,.05,2.4,{wave:'sub'}),
  ],[
    layer(480,2250,.72,.06,2.4,{noiseType:'pink',filter:'bp',q:1.5}),
  ],{drive:1.45,reverb:.42,reverbTime:.85,reverbTone:1950,seed:0x9002}),

  // Skill Interrupt (打断): sharp metallic brake-shatter + downward dissonant crunch!
  'state:skillInterrupt':sound(.44,.86,4,[
    layer(188,52,.72,.0015,5.2,{wave:'anvil',punch:1.65}),
    layer(940,320,.48,.001,5.0,{wave:'glass'}),
    layer(665,248,.42,.014,4.8,{wave:'metal',delay:.016}),
  ],[
    layer(3600,520,1.08,.001,4.8,{noiseType:'crackle',filter:'bp',q:1.4}),
    layer(520,110,.86,.004,4.2,{noiseType:'brown',filter:'lp'}),
  ],{drive:1.95,reverb:.40,reverbTime:.82,reverbTone:1800,seed:0x9003}),

  // 5★ Execution Verdict Gong (处决): unmistakable deep bronze doom-gong toll layered under 5★ execution!
  'state:executionVerdict':sound(2.15,.94,2,[
    layer(65.4,24,.92,.002,2.5,{wave:'taiko',punch:2.1,punchMs:.03,length:1.25}),
    layer(130.8,126,.54,.003,2.2,{wave:'anvil',length:1.75}),
    layer(196.0,192,.38,.005,2.4,{wave:'bell',length:1.65}),
    layer(293.66,288,.24,.012,2.8,{wave:'bell',delay:.04,length:1.45}),
  ],[
    layer(420,58,1.18,.004,2.2,{noiseType:'brown',filter:'lp'}),
    layer(1950,380,.68,.002,3.4,{noiseType:'pink',filter:'lp'}),
  ],{drive:2.18,reverb:.78,reverbTime:2.25,reverbTone:820,tail:1.05,echo:echoLong(760),seed:0x9004}),
};

export function characterCueKey(kind,role='hit'){
  if(!kind)return null;
  const key=`char:${kind}:${role}`;
  return Object.hasOwn(characterCues,key)?key:null;
}
