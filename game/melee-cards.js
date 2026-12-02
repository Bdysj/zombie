export const ZOMBIE_MELEE='zombie-melee';

function art(id,actions){
 const clips=Object.fromEntries(actions.map(action=>[action,`${id}-${action}`]));
 return {clips,clip:clips.idle,portrait:`character-catalog/${id}.png`};
}

const glassjaw='glassjaw-flower';
export const MELEE_PLANTS={
 [glassjaw]:{name:'玻璃颚花',role:'近战单体',color:0x8fc96a,css:'#8fc96a',hp:390,damage:34,interval:1.9,range:1.56,
  trait:'前扑咬击',description:'扎根前扑。升星解锁镜颚双剪、裂光与铰链剪阵，五星在第 5.6 秒由晶庭合颚处决。',windup:.36,attackTime:.69,
  ...art(glassjaw,['idle','attack','death'])},
};

const pink='female-cartoon-zombie',retro='nes-zombie';
const zombieArt=id=>art(id,['idle','walk','attack','death']);
export const MELEE_ZOMBIES={
 [pink]:{name:'粉发僵尸',hp:340,damage:28,speed:.43,shield:0,interval:1.4,height:1.18,
  trait:'近身挥爪',description:'沿本路接近植物，站定后挥爪攻击单个目标。',windup:.32,attackTime:.68,
  ability:ZOMBIE_MELEE,...zombieArt(pink)},
 [retro]:{name:'复古像素僵尸',hp:280,damage:17,speed:.56,shield:0,interval:.85,height:1.02,pixelArt:true,
  trait:'快速挥击',description:'快速接近本路植物，近身后以较短间隔挥击单个目标。',windup:.31,attackTime:.4,
  ability:ZOMBIE_MELEE,...zombieArt(retro)},
};
