import {RULES,PLANTS,cellX,laneZ} from './config.js';
import {areaDamage} from './combat.js';
export const SKILLS={
 pea:{title:'万向豌豆风暴',timing:'散射 2秒 → 冷却 1秒',steps:['中心聚能，绿色星环展开','每0.1秒向360°发射24颗豌豆，共20轮','2秒后收束，冷却1秒后重新锁敌'],note:'所有方向的弹道均可命中；每颗造成面板伤害的14%。'},
 frost:{title:'极寒三重柱',timing:'喷射 3秒 → 冷却 4秒',steps:['喷口结晶，三束冰柱展开成扇形','持续扫射自身及上下相邻一路，每0.1秒结算','喷射结束后进入4秒冷却'],note:'每次结算造成面板伤害的8%，减速25%；边缘线路自动裁剪。'},
 nut:{title:'天坠山岳',timing:'蓄力 0.65秒 → 腾空 → 1.45秒重砸 → 冷却 3秒',steps:['体型翻倍，锁定敌人所在2×2格','蓄力后旋转跃出屏幕，锁定区域持续警示','从高空重砸四格，随机选择其中一个空格驻留'],note:'造成面板伤害的250%；落地恢复原体型。区域内有其他植物的格子不会被选为驻留点。'},
 bloom:{title:'超新星孢子',timing:'抛射 → 爆炸 → 按攻速循环',steps:['蓄积孢子并抛物线投掷','落点同路半径1.85范围爆炸','橙金星环扩散后进入攻击间隔'],note:'范围伤害可触发驮壳保护。'},
 rime:{title:'极寒巨荚',timing:'锁定 → 0.55秒破土咬合',steps:['锁定本路单个目标','极寒巨荚从地下破土咬合','冻结目标0.8秒，锁定目标死亡则落空'],note:'非正面单体伤害；目标丢失不改锁。'},
 forge:{title:'熔核星爆',timing:'近程抛射 → 范围星爆',steps:['熔壳蓄积孢子能量','向4.5距离内的本路目标投射','落点同路半径1.85范围爆发'],note:'保留高生命与前排抗伤定位。'}
};
const valid=z=>z.hp>0&&!z.escaped;
export function skillStep(b,p,dt){
 if(p.star!==5||!['pea','frost','nut'].includes(p.kind))return false;
 if(p.rebirthLeft>0)return true;
 if(!p.skill){if(p.cooldown>0)return true;const candidates=b.zombies.filter(z=>valid(z)&&(p.kind==='pea'||(p.kind==='frost'?Math.abs(z.lane-p.lane)<=1&&z.x>=p.x: true)));if(!candidates.length&&p.kind==='nut')return true;
  const target=candidates.sort((a,c)=>Math.abs(a.x-p.x)+Math.abs(a.lane-p.lane)-Math.abs(c.x-p.x)-Math.abs(c.lane-p.lane))[0];
  const duration=p.kind==='pea'?2:p.kind==='frost'?3:1.7;
  const skill={kind:p.kind,age:0,tick:0,duration,hit:false,startX:p.x,startLane:p.lane};
  if(p.kind==='nut'){
   const col=Math.max(0,Math.min(RULES.cols-2,Math.round((target.x-RULES.firstX)/RULES.cell))),lane=Math.min(RULES.lanes-2,target.lane);
   skill.cells=[{lane,col},{lane,col:col+1},{lane:lane+1,col},{lane:lane+1,col:col+1}];skill.x=cellX(col)+RULES.cell/2;skill.lane=lane+.5;
  }
  p.skill=skill;b.emit('skillStart',{id:p.id,kind:p.kind,x:p.x,lane:p.lane,cells:skill.cells,duration});
 }
 const s=p.skill;s.age+=dt;
 if(p.kind==='pea'){
  while(s.tick<20&&s.tick*.1<=s.age+1e-8){const spin=s.tick*.19;
   for(let i=0;i<24;i++){const angle=i/24*Math.PI*2+spin;b.projectiles.push({id:b.nextId++,source:p.id,kind:'pea',star:5,mode:'radial',lane:p.lane,x:p.x,z:laneZ(p.lane),vx:Math.cos(angle)*12,vz:Math.sin(angle)*12,t:0,duration:2,damage:p.damage*.14,hitIds:[]});}
   s.tick++;b.emit('radialPulse',{id:p.id,x:p.x,lane:p.lane,tick:s.tick});
  }
 }else if(p.kind==='frost'){
  while(s.tick<30&&s.tick*.1<=s.age+1e-8){
   for(let lane=Math.max(0,p.lane-1);lane<=Math.min(RULES.lanes-1,p.lane+1);lane++){
    // The wide beam near the nozzle is still bounded to exactly these three lanes.
    areaDamage(b,{x:p.x+10,lane},10,p.damage*.08,p.id,{filter:z=>z.x>=p.x,freeze:0});
    for(const z of b.zombies)if(valid(z)&&z.lane===lane&&z.x>=p.x)z.slowUntil=b.time+2;
   }s.tick++;b.emit('iceTick',{id:p.id,x:p.x,lane:p.lane});
  }
 }else if(s.age>=1.45&&!s.hit){
  s.hit=true;areaDamage(b,{x:s.x,lane:s.lane},RULES.cell,p.damage*2.5,p.id,{filter:z=>s.cells.some(c=>c.lane===z.lane&&Math.abs(z.x-cellX(c.col))<=RULES.cell/2+.08),allLanes:true});
  const free=s.cells.filter(c=>!b.plants.some(q=>q.id!==p.id&&q.lane===c.lane&&q.col===c.col));
  if(free.length){const dest=free[Math.floor(b.rng()*free.length)];Object.assign(p,dest,{x:cellX(dest.col)});}b.emit('meteorImpact',{id:p.id,x:s.x,lane:s.lane,cells:s.cells});
 }
 if(s.age>=s.duration-1e-8){p.skill=null;p.cooldown=p.kind==='pea'?1:p.kind==='frost'?4:3;b.emit('skillEnd',{id:p.id,kind:p.kind});}
 return true;
}
