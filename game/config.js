export const RULES = Object.freeze({cols:7, lanes:9, cell:1.48, firstX:-4.55, spawnX:6.9, defenseX:-6.8, laneGap:1.18, initialCoins:18, refreshCost:2, maxDefense:5, levelEvery:18, maxLevel:5, levelHp:1.16, levelDamage:1.12, levelSpeed:1.04, gradeScales:[1,1.35,1.75,2.2,2.8], waveReward:4});
export const LANE_IDS=['left','middle','right'];
export const LANE_NAMES=Array.from({length:9},(_,i)=>['上路','中路','下路'][Math.floor(i/3)]+' '+(i%3+1));
export const sourceLane=(id,index=0)=>LANE_IDS.indexOf(id)*3+index%3;
export const PLANTS={
 pea:{name:'豌豆射手',role:'单体输出',color:0xc7ff66,css:'#c7ff66',damage:20,interval:1.6,hp:300,range:20,clip:'pea',trait:'万向豌豆风暴',description:'直线豌豆攻击。五星：以自身为中心每0.1秒向360°散射一圈豌豆，持续2秒，冷却1秒。'},
 frost:{name:'寒冰射手',role:'减速控制',color:0x82e6ff,css:'#82e6ff',damage:16,interval:1.85,hp:280,range:20,clip:'frost',trait:'极寒三重柱',description:'寒冰豌豆减速25%，持续2秒。五星：扇形冰柱连续喷射自身及上下相邻三路，持续3秒，冷却4秒。'},
 bloom:{name:'爆裂菇',role:'毒物范围',color:0xbf7bff,css:'#bf7bff',damage:18,interval:2.4,hp:300,range:20,clip:'bloom',trait:'万象毒烟花',description:'二星加速、三星毒弹、四星四格毒区，五星高空毒烟花染毒全场。'},
 nut:{name:'坚果守卫',role:'前排抗伤',color:0xf7d185,css:'#f7d185',damage:12,interval:2.4,hp:1100,range:1.7,clip:'nut',trait:'天坠山岳',description:'阻挡近身敌人并撞击。五星：体型翻倍，锁定2×2格、蓄力旋转跃出屏幕后重砸，落在其中一个空格。'}
};
export function statsFor(kind,star){const p=PLANTS[kind];const s=Math.max(1,Math.min(5,star));if(p.starStats){const v=p.starStats[s-1];return {damage:v.damage,interval:v.intervalSeconds,maxHp:v.hp};}return {damage:p.damage*[1,1.7,2.6,4,8][s-1],interval:p.interval*[1,.875,.75,.625,.625][s-1],maxHp:p.hp*[1,1.4,1.8666667,2.4,3.2][s-1]};}
export const priceFor=star=>3+(star-1)*2;
export const cellX=col=>RULES.firstX+col*RULES.cell;
export const laneZ=lane=>(lane-(RULES.lanes-1)/2)*RULES.laneGap;
export function seededRandom(seed=32){let n=seed>>>0;return()=>{n=(1664525*n+1013904223)>>>0;return n/4294967296;};}

Object.assign(PLANTS,{rime:{name:'霜牙射手',role:'原创融合',color:0x81ddff,css:'#81ddff',damage:18,interval:1.5,hp:340,range:20,clip:'pea',fusionClip:'frost',trait:'极寒巨荚',description:'豌豆+寒冰同星融合。冰霜弹穿透2只，五星用极寒巨荚锁定单体并冻结。'},forge:{name:'熔壳堡垒',role:'原创融合',color:0xffad67,css:'#ffad67',damage:22,interval:2.6,hp:1200,range:4.5,clip:'nut',fusionClip:'bloom',trait:'熔核星爆',description:'爆裂菇+坚果同星融合。高生命近程孢子炮，五星释放熔核范围爆发。'}});
