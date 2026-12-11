import {MELEE_PLANTS,MELEE_ZOMBIES} from './melee-cards.js';

const styles={
  bite: {name:'啃咬',windup:.23,duration:.48,frame:.59,reach:.19,tilt:.12,lift:0},
  snap: {name:'前扑咬击',windup:.30,duration:.58,frame:.58,reach:.26,tilt:.14,lift:0},
  blade:{name:'挥刃',windup:.19,duration:.43,frame:.53,reach:.27,tilt:.16,lift:.025},
  claw: {name:'挥爪',windup:.24,duration:.50,frame:.57,reach:.23,tilt:.13,lift:0},
  bash: {name:'顶撞',windup:.26,duration:.55,frame:.60,reach:.20,tilt:.15,lift:0},
  smash:{name:'重砸',windup:.36,duration:.72,frame:.63,reach:.28,tilt:.20,lift:.09,area:'impact'},
  pole: {name:'撑杆挥击',windup:.29,duration:.59,frame:.57,reach:.31,tilt:.11,lift:.025},
  pick: {name:'挥镐',windup:.29,duration:.61,frame:.61,reach:.23,tilt:.17,lift:0},
  crush:{name:'近身碾压',windup:.25,duration:.55,frame:.56,reach:.24,tilt:.06,lift:0},
  jump: {name:'跳起压击',windup:.29,duration:.60,frame:.62,reach:.31,tilt:.09,lift:.22},
  spike:{name:'地刺接触',windup:.13,duration:.32,frame:.52,reach:0,tilt:0,lift:0,area:'self'},
  puff: {name:'环形喷雾',windup:.20,duration:.46,frame:.56,reach:0,tilt:0,lift:0,area:'self'},
};

const moveByKind={
  nut:'bash', 'classic-tallnut':'bash', 'classic-chomper':'snap', 'snapping-vine':'snap', 'glassjaw-flower':'snap',
  'woodland-mushroom':'blade', 'umber-mushroom':'claw', 'classic-squash':'jump',
  'classic-spikeweed':'spike', 'classic-spikerock':'spike', 'classic-gloom-shroom':'puff',
  shield:'bash', shell:'bash', charger:'bash', 'classic-football-zombie':'bash',
  'classic-conehead':'bash', 'classic-buckethead':'bash', 'classic-ducky-tube':'bash',
  'classic-cone-ducky':'bash', 'classic-bucket-ducky':'bash',
  'classic-gargantuar':'smash', 'classic-zombie-yeti':'claw', 'female-cartoon-zombie':'claw',
  'nes-zombie':'claw', 'male-cartoon-zombie':'claw', 'chibi-zombie':'claw', 'classic-imp':'claw',
  'classic-pole-vaulting':'pole', 'classic-digger-zombie':'pick',
  'classic-pogo-zombie':'jump', 'classic-bungee-zombie':'jump',
  'classic-zomboni':'crush', 'classic-bobsled-team':'crush',
};

export function basicMeleeProfile(key){
  const style=styles[moveByKind[key]??'bite'];
  const authored=MELEE_PLANTS[key]??MELEE_ZOMBIES[key];
  if(!authored)return style;
  return {...style,windup:authored.windup,duration:authored.attackTime,
    frame:authored.windup/authored.attackTime};
}

const clamp=value=>Math.max(0,Math.min(1,value));
const ease=value=>value*value*(3-2*value);

export function basicMeleePose(swing,time){
  if(!swing||time>=swing.end)return null;
  const pre=time<swing.hitAt;
  const progress=pre?clamp((time-swing.start)/(swing.hitAt-swing.start)):
    clamp((time-swing.hitAt)/(swing.end-swing.hitAt));
  const frame=pre?progress*swing.frame:swing.frame+(1-swing.frame)*progress;
  const drive=pre?ease(clamp((progress-.44)/.56)):1-ease(progress);
  const load=pre?Math.sin(progress*Math.PI):0;
  const height=swing.lift*(pre?load:drive*.18);
  return {frame,drive,load,height,reach:drive*swing.reach-load*swing.reach*.24};
}
