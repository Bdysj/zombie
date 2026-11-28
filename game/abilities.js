import {RULES,cellX,laneZ} from './config.js';
import {tickNormalZombie} from './normal-zombie-skill.js';
export const ABILITIES={
 pea:{name:'豌豆射手',five:'万向豌豆风暴',clip:'pea'},frost:{name:'寒冰射手',five:'极寒三重柱',clip:'frost'},bloom:{name:'爆裂菇',five:'万象毒烟花',clip:'bloom'},nut:{name:'坚果守卫',five:'天坠山岳',clip:'nut'},rime:{name:'霜牙射手',five:'极寒巨荚',clip:'pea'},forge:{name:'熔壳堡垒',five:'熔核星爆',clip:'nut'}
};
export function abilityInfo(id,star){
 const a=ABILITIES[id];if(id==='bloom')return [null,
 {name:'爆裂孢子',timing:'每2.4秒一颗',steps:['锁定本路目标','抛射普通爆裂孢子','命中造成原有范围伤害'],note:'一星保持原有攻击机制。'},
 {name:'急速孢子',timing:'每1.5秒一颗',steps:['锁定本路目标','加快抛射频率','孢子落地造成范围伤害'],note:'二星专注提升攻击频率。'},
 {name:'带毒孢子',timing:'每1.5秒一颗 · 中毒3秒',steps:['孢子包裹紫色毒物','命中附加持续中毒','每0.25秒结算毒伤，持续3秒'],note:'毒物每秒造成面板伤害的20%；同一施法者刷新持续时间，不无限叠加。'},
 {name:'四格瘴池',timing:'每3秒一颗 · 毒区3秒',steps:['抛射带毒孢子并锁定落点','落地形成2×2格紫色毒区','经过毒区的敌人中毒，离开后仍持续3秒'],note:'每个毒区持续3秒；同一来源重叠不重复叠毒。'},
 {name:'万象毒烟花',timing:'升空1.2秒 → 全屏毒域3秒 · 冷却8秒',steps:['向上发射一颗毒物烟花','高空爆炸，紫色粒子扩散全场','全部63格染毒，敌方获得四星相同中毒效果'],note:'场内及持续期间新上场的敌方单位均可中毒。全屏粒子不遮蔽卡牌与生命条。'}][star];
 if(star<5)return {name:a.name+' · '+star+'星',timing:'按基础攻击间隔循环',steps:['按施法者阵营寻找敌方目标','从角色或附魔投影的锚点释放','伤害、减速与冷却由技能系统结算'],note:'技能可由任意植物或僵尸承载；伤害按承载者面板计算。'};
 return {pea:{name:a.five,timing:'散射2秒 → 冷却1秒',steps:['中心聚能','每0.1秒向360°散射24颗豌豆','20轮结束，冷却1秒后重复'],note:'真实二维弹道，向所有方向攻击敌方，每颗14%面板伤害。'},frost:{name:a.five,timing:'喷射3秒 → 冷却4秒',steps:['喷口对齐嘴部，保持前倾姿态','扇形冰柱连续覆盖自身及相邻上下路','每0.1秒结算伤害，3秒后收束'],note:'每次8%面板伤害并减速；边缘自动裁剪。'},nut:{name:a.five,timing:'蓄力0.65秒 → 1.45秒重砸 → 冷却3秒',steps:['翻倍并锁定敌人所在2×2格','旋转跳跃至屏幕外','重砸四格，恢复体型并随机驻留空格'],note:'250%面板伤害；不会覆盖其他角色。'},rime:{name:a.five,timing:'锁定 → 0.55秒破土',steps:['锁定单个敌人','极寒巨荚破土咬合','冻结0.8秒，目标死亡则落空'],note:'非正面单体伤害。'},forge:{name:a.five,timing:'抛射 → 范围星爆',steps:['锁定近程目标','熔核抛射','落点范围爆炸'],note:'保留高生命前排定位。'}}[id];
}
// The runtime knows only hosts and combat services; no plant/zombie class imports.
export function runAbility(b,u,dt){
 if(u.type==='normal'&&u.abilityId==='bite'){tickNormalZombie(b,u,dt);return;}
 const id=u.abilityId,star=u.star;u.cooldown-=dt;if(u.rebirthLeft>0||b.time<u.frozenUntil)return;
 const enemies=b.enemies(u),forward=z=>(z.x-u.x)*u.direction>=-.25;
 if(star===5&&['pea','frost','nut'].includes(id)){
  if(!u.skill){if(u.cooldown>1e-8)return;const targets=enemies.filter(z=>id==='nut'||id==='pea'||(Math.abs(z.lane-u.lane)<=1&&forward(z)));if(id==='nut'&&!targets.length)return;
   const t=targets.sort((a,c)=>Math.abs(a.x-u.x)+Math.abs(a.lane-u.lane)-Math.abs(c.x-u.x)-Math.abs(c.lane-u.lane))[0];const s={kind:id,age:0,tick:0,hit:false,duration:id==='pea'?2:id==='frost'?3:1.7,startX:u.x,startLane:u.lane};
   if(id==='nut'){const col=Math.max(0,Math.min(RULES.cols-2,Math.round((t.x-RULES.firstX)/RULES.cell))),lane=Math.min(RULES.lanes-2,t.lane);s.cells=[{lane,col},{lane,col:col+1},{lane:lane+1,col},{lane:lane+1,col:col+1}];s.x=cellX(col)+RULES.cell/2;s.lane=lane+.5;}
   u.skill=s;b.emit('skillStart',{id:u.id,kind:id,x:u.x,lane:u.lane,cells:s.cells,duration:s.duration});
  }
  const s=u.skill;s.age+=dt;
  if(id==='pea')while(s.tick<20&&s.tick*.1<=s.age+1e-8){for(let i=0;i<24;i++){const a=i/24*Math.PI*2+s.tick*.19;b.projectiles.push({id:b.nextId++,source:u.id,team:u.team,kind:id,star,mode:'radial',lane:u.lane,x:u.x,z:laneZ(u.lane),vx:Math.cos(a)*12,vz:Math.sin(a)*12,t:0,duration:2,damage:u.damage*.14});}s.tick++;b.emit('radialPulse',{id:u.id,x:u.x,lane:u.lane,tick:s.tick});}
  if(id==='frost')while(s.tick<30&&s.tick*.1<=s.age+1e-8){b.area(u,z=>Math.abs(z.lane-u.lane)<=1&&forward(z),u.damage*.08,{slow:2});s.tick++;b.emit('iceTick',{id:u.id,x:u.x,lane:u.lane});}
  if(id==='nut'&&s.age>=1.45&&!s.hit){s.hit=true;b.area(u,z=>s.cells.some(c=>c.lane===z.lane&&Math.abs(z.x-cellX(c.col))<=RULES.cell/2+.08),u.damage*2.5);const free=s.cells.filter(c=>!b.units.some(q=>q.id!==u.id&&q.hp>0&&q.lane===c.lane&&Math.abs(q.x-cellX(c.col))<.6));if(free.length){const c=free[Math.floor(b.rng()*free.length)];Object.assign(u,c,{x:cellX(c.col)});}b.emit('meteorImpact',{id:u.id,x:s.x,lane:s.lane,cells:s.cells});}
  if(s.age>=s.duration-1e-8){u.skill=null;u.cooldown=id==='pea'?1:id==='frost'?4:3;}return;
 }
 if(u.cooldown>1e-8)return;
 const target=enemies.filter(z=>z.lane===u.lane&&forward(z)&&Math.abs(z.x-u.x)<=u.range).sort((a,c)=>Math.abs(a.x-u.x)-Math.abs(c.x-u.x))[0];
 if(id==='bloom'&&star===5){u.cooldown=9.2;b.launch(u,null,'firework');return;}
 if(!target)return;
 u.cooldown=id==='bloom'?star===4?3:star>=2?1.5:2.4:u.interval;
 if(id==='bite'){b.hit(target,u.damage,{source:u.id});u.mode='bite';return;}
 if(id==='nut'){b.hit(target,u.damage,{source:u.id});b.emit('slam',{x:target.x,lane:u.lane,five:false});return;}
 b.launch(u,target,star===5&&id==='rime'?'burrow':['bloom','forge'].includes(id)?'lob':'bolt');
}
