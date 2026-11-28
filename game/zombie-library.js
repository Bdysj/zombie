import {zombieSkillCatalog} from './zombie-skill-catalog.js';

// This generated projection works on both the old static server and duel server.
export async function loadZombieSkills(){
 const normal=zombieSkillCatalog.normal;
 if(normal.unitType!=='normal'||normal.stars?.length!==5)throw new Error('僵尸技能配置不完整');
 return zombieSkillCatalog;
}

const number=value=>Number(value.toFixed(2)).toString();
export function zombieSkillInfo(definition,star){
 const s=definition.stars.find(s=>s.star===star);
 if(!s)throw new Error('未设置该星级的僵尸技能');
 const tuning=definition.provisionalTuning;
 const duration=Object.values(tuning.grabTimelineSeconds).reduce((sum,value)=>sum+value,0);
 const stats=`啃咬伤害 ×${number(s.attackDamageMultiplier)} · 攻速 ×${number(s.attackRateMultiplier)} · 移速 ×${number(s.moveSpeedMultiplier)}`;
 const steps=star===1?['靠近本路的敌方植物','停下并进行普通咬合','每个攻击周期只结算一次啃咬伤害']:star===2?['加快移动，接近本路敌方植物','以更快的节奏进行近身咬合','保留普通攻击，尚未获得远程抓取']:star===5?[
  `从本路及上下相邻线路，锁定前方水平 ${s.grabHorizontalRangeCells} 格内的一株植物`,
  '伸长手臂抓住目标，沿路径拖到自己身前',
  `每次成功拖拽判定一次 ${number(s.collisionExecuteChance*100)}% 磕碰；触发时植物在途中直接阵亡`
 ]:[
  `锁定本路前方水平 ${s.grabHorizontalRangeCells} 格内的一株植物`,
  '手臂伸长，命中后将植物拖到自己身前',
  star===3?'使用二星的攻速与攻击能力继续啃咬':`使用二星攻速继续啃咬，攻击力提升至基准的 ${number(s.attackDamageMultiplier)} 倍`
 ];
 const note=star===1?'一星保留普通近身攻击。':star===2?'加速幅度为首版暂定值；攻速和移动速度都会提升。':star===5?
  '每次只抓一株，边缘只覆盖有效相邻线路。未触发磕碰时，拉到近身位置继续以四星攻击力啃咬。加速、增伤与抓取冷却为首版暂定值。':
  '只抓本路植物，不对沿途其他植物造成额外伤害。加速、增伤与抓取冷却为首版暂定值。';
 return {name:s.skillName,stats,timing:s.grabEnabled?`抓取动作 ${number(duration)} 秒 · 动作后冷却 ${number(tuning.grabCooldownSeconds)} 秒`:'本路近身咬合 · 按攻击间隔循环',steps,note};
}
