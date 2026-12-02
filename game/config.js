import {CLASSIC_PLANTS} from './classic-plants.js';
import {RESERVE_PLANTS} from './reserve-cards.js';
import {ALMANAC_PLANTS} from './almanac-cards.js';
import {MELEE_PLANTS} from './melee-cards.js';
import {BASELINE_BALANCE} from './balance.js';

export const RULES = Object.freeze({cols:7, lanes:9, cell:1.48, firstX:-4.55, spawnX:6.9, defenseX:-6.8, laneGap:1.18, initialCoins:18, refreshCost:2, maxDefense:5, levelEvery:18, maxLevel:5, levelHp:1.16, levelDamage:1.12, levelSpeed:1.04, gradeScales:[1,1.35,1.75,2.2,2.8], waveReward:4});
export const LANE_IDS=['left','middle','right'];
export const LANE_NAMES=Array.from({length:9},(_,i)=>['上路','中路','下路'][Math.floor(i/3)]+' '+(i%3+1));
export const sourceLane=(id,index=0)=>LANE_IDS.indexOf(id)*3+index%3;
export const WOODLAND_MUSHROOM='woodland-mushroom';
export const UMBER_MUSHROOM='umber-mushroom';
export const SNAPPING_VINE='snapping-vine';
export const DOOM_SHROOM='classic-doom-shroom';
export const POTATO_MINE='classic-potato-mine';
export const MIRE_ZOMBIE='mire-zombie';
export const NEWSPAPER_ZOMBIE='classic-newspaper';
export const POLE_ZOMBIE='classic-pole-vaulting';
export const RED_ZOMBIE='male-cartoon-zombie';
export const IMP_ZOMBIE='classic-imp';
export const ZOMBONI_ZOMBIE='classic-zomboni';
export const PIXEL_ZOMBIE='chibi-zombie';
export const PLANTS={
 pea:{name:'豌豆射手',role:'单体输出',color:0xc7ff66,css:'#c7ff66',damage:20,interval:1.6,hp:300,range:20,clip:'pea',trait:'万向豌豆风暴',description:'直线普攻，升星解锁重豆、穿甲双叶、豆梭接力和贯轨炮。五星散射收束后在第 5.4 秒统一处决锁定敌人。'},
 frost:{name:'寒冰射手',role:'冰冻控制',color:0x82e6ff,css:'#82e6ff',damage:16,interval:1.85,hp:280,range:20,clip:'frost',trait:'极寒冰封',description:'寒冰豌豆概率冰冻。三星铺设冰霜，四星抛射冰晶，五星蓄力后逐列冰封全场。'},
 bloom:{name:'爆裂菇',role:'毒物范围',color:0xbf7bff,css:'#bf7bff',damage:18,interval:2.4,hp:300,range:20,clip:'bloom',trait:'万毒创生·灭世孢灾',description:'发射毒弹，布置菌丝毒囊。三星保留万象毒烟花，五星在第六秒处决全场锁定敌人。'},
 nut:{name:'坚果守卫',role:'前排抗伤',color:0xf7d185,css:'#f7d185',damage:12,interval:2.4,hp:1100,range:1.7,clip:'nut',trait:'坚壳反震',description:'以琥珀外壳守护友方并反击敌人。'}
};
export function statsFor(kind,star,balance=BASELINE_BALANCE){
  const {damage,maxHp,interval}=balance.unitStats(PLANTS[kind],star,{plant:true});
  return {damage,maxHp,interval};
}
export const priceFor=star=>3+(star-1)*2;
export const cellX=col=>RULES.firstX+col*RULES.cell;
export const laneZ=lane=>(lane-(RULES.lanes-1)/2)*RULES.laneGap;
export function seededRandom(seed=32){let n=seed>>>0;return()=>{n=(1664525*n+1013904223)>>>0;return n/4294967296;};}

PLANTS[WOODLAND_MUSHROOM]={name:'林地红菇',role:'攻速刺客',color:0xf29b66,css:'#f29b66',damage:24,interval:2.4,hp:360,range:RULES.cell+.08,clip:'woodland-mushroom-idle',portrait:'character-catalog/woodland-mushroom.png',trait:'猩红刀阵',description:'高速连斩并提升普攻频率。三星鬼影闪逐个结算，五星在第5.3秒统一处决锁定目标。'};
PLANTS[UMBER_MUSHROOM]={name:'褐伞菇',role:'近战刺客',color:0xcfa36f,css:'#cfa36f',damage:22,interval:2.1,hp:320,range:RULES.cell+.08,clip:'umber-mushroom-idle',portrait:'character-catalog/umber-mushroom.png',trait:'背刺',description:'抓击造成出血，升星后移至敌人身后暴击并施加失明。所有攻击命中后将目标摔到身后。'};
PLANTS[SNAPPING_VINE]={name:'咬合藤',role:'近战吞食',color:0xb8e66b,css:'#b8e66b',damage:25,interval:2.05,hp:400,range:RULES.cell+.08,clip:'snapping-vine-idle',portrait:'character-catalog/snapping-vine.png',trait:'滚动聚怪',description:'近身咬合，升星后吞食敌人、喷射碎片或组成持续滚动的怪物。'};
PLANTS[DOOM_SHROOM]={name:'毁灭菇',role:'引爆控制',color:0xbd6967,css:'#bd6967',damage:80,interval:1,hp:500,range:3,clip:`${DOOM_SHROOM}-idle`,portrait:'character-catalog/classic-plants/classic-doom-shroom.png',trait:'终末引爆',description:'一次性引爆，依星级释放结晶、地脉或陨星爆破。五星引爆清空全场。'};
Object.assign(PLANTS,CLASSIC_PLANTS);
PLANTS[POTATO_MINE]={name:'土豆地雷',role:'引爆控制',color:0xd6a34f,css:'#d6a34f',damage:70,interval:1,hp:360,range:20,
 clip:`particle-${POTATO_MINE}-idle`,portrait:'character-catalog/particle-previews/classic-potato-mine.png',
 trait:'山崩地裂',description:'踩踏引爆。高星追踪敌人、散射分身，五星震裂棋盘并眩晕双方。'};
Object.assign(PLANTS,RESERVE_PLANTS);
Object.assign(PLANTS,ALMANAC_PLANTS);
Object.assign(PLANTS,MELEE_PLANTS);
