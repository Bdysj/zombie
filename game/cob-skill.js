import {RULES,cellX,laneZ} from './config.js';
import {footprintRadius} from './board-occupancy.js';
import {lockFinale,releaseFinale} from './finale-lock.js';
import {EFFECTS} from './statuses.js';

export const COB='classic-cob-cannon';
export const COB_SKILL_POWER=100;
export const COB_VERDICT=6.8;
export const COB_STARS=[
 {name:'重型玉米炮',rows:3,cols:3,duration:1.5,cooldown:12,cap:2,release:.62,stun:1},
 {name:'裂变玉米·集束轰炸',rows:3,cols:5,duration:2.5,cooldown:18,cap:4,release:.62,armor:.2,burn:3},
 {name:'穿甲钻地炮·地下殉爆',rows:5,cols:5,duration:3.5,cooldown:25,cap:7,release:.64,armor:.4,burn:4,stun:2},
 {name:'玉米军工·天幕火力覆盖',rows:5,cols:7,duration:4.8,cooldown:40,cap:12,release:3.86,armor:.6,burn:5,stun:3},
 {name:'天基禁令·轨道湮灭炮',rows:7,cols:7,duration:8,cooldown:60,release:5.06}
];

const EPS=1e-8;
const TAU=Math.PI*2;
const opposite=team=>team==='plants'?'zombies':'plants';
const cellValid=(row,max)=>Number.isInteger(row)&&row>=0&&row<max;

export function cobCell(x,z){
 if(!Number.isFinite(x)||!Number.isFinite(z))return null;
 const col=Math.floor((x-RULES.firstX)/RULES.cell+.5);
 const lane=Math.floor(z/RULES.laneGap+RULES.lanes/2);
 return cellValid(lane,RULES.lanes)&&cellValid(col,RULES.cols)?{lane,col,x,z}:null;
}

export function cobArea(star,aim){
 const {rows,cols}=COB_STARS[star-1];
 const firstCol=Math.max(0,aim.col-(cols-1)/2),lastCol=Math.min(RULES.cols-1,aim.col+(cols-1)/2);
 const firstLane=Math.max(0,aim.lane-(rows-1)/2),lastLane=Math.min(RULES.lanes-1,aim.lane+(rows-1)/2);
 return {left:cellX(firstCol-.5),right:cellX(lastCol+.5),near:laneZ(firstLane-.5),far:laneZ(lastLane+.5)};
}

export function cobPhase(cast,time){
 const age=time-cast.start;
 if(cast.star===5){
  const phases=['战略坐标锁定','战略武器基地展开','万弹升空·天空舰队','天基武器·轨道重构',
   '终极装填·超临界炮弹','天基神罚·绝对火力湮灭','战略火力休眠'];
  return phases[[.8,2,3.5,4.8,5.8,7].filter(at=>age>=at).length];
 }
 if(cast.star===4)return ['重型军工展开','饱和式导弹轰炸','空中炮艇·交叉火力','超级重炮·终极轰炸'][[.8,2.2,3.5].filter(at=>age>=at).length];
 if(age<COB_STARS[cast.star-1].release)return '炮身抬升 · 炮口蓄能';
 if(cast.star===2&&age>=1.15)return '裂变 · 集束轰炸';
 if(cast.star===3&&age>=1.39)return age<2.98?'钻地 · 连续火柱':'地下殉爆';
 return '玉米炮弹飞行';
}

export function cobInfo(star){
 const s=COB_STARS[star-1];
 const detail=[
  '巨型玉米炮弹高抛落地，造成 200% 技能攻击力并眩晕 1 秒。',
  '主炮弹 160%，八枚子弹合计 240%。破甲 20%，灼烧 3 秒。',
  '穿甲撞击 200%，九道火柱合计 300%，最终殉爆 200%。破甲 40%，眩晕 2 秒，灼烧 4 秒。',
  '导弹集群、交叉火力和超级重炮各 400%。破甲 60%，眩晕 3 秒，灼烧 5 秒。',
  '第 6.8 秒处决鼠标选中范围内的敌人，包括 Boss。冲击波以选定位置为中心。'
 ][star-1];
 return {name:s.name,timing:`主动 · 演出 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,
  steps:[`攻击范围为鼠标选中的 ${s.rows}×${s.cols} 格，战场边缘自动裁剪。`,detail],
  note:'点击玉米加农炮后再点击战场确认。ESC 或右键取消。演出结束后开始冷却。'};
}

export function cobReadiness(b,u){
 if(b.phase!=='combat')return '开战后可瞄准';
 if(!u||u.hp<=0||u.abilityId!==COB)return '玉米加农炮不可用';
 if(u.skill?.kind===COB)return '玉米加农炮正在释放技能';
 if(u.cobReadyAt>b.time+EPS)return `重新装填 · ${(u.cobReadyAt-b.time).toFixed(1)} 秒`;
 if(b.arrangeLocked(u)||!b.canAttack(u))return '玉米加农炮当前无法瞄准';
 if(b.time+COB_STARS[u.star-1].duration>b.timeLimit+EPS)return '对局剩余时间不足';
 return '';
}

const point=(x,z,y=.15)=>({x,y,z});
const bound=(value,lo,hi)=>Math.max(lo,Math.min(hi,value));
const offset=(aim,area,i,count,spread)=>point(
 bound(aim.x+Math.cos(i*TAU/count+.23)*RULES.cell*spread,area.left+.12,area.right-.12),
 bound(aim.z+Math.sin(i*TAU/count+.23)*RULES.laneGap*spread*.78,area.near+.12,area.far-.12)
);
const shot=(from,to,start,end,height,style,size)=>({from,to,start,end,height,style,size});

function prepareCast(cast,s){
 const {aim,area,star}=cast,center=point(aim.x,aim.z),home=point(cast.x-.24*cast.direction,laneZ(cast.lane),1.25);
 const {shots,beats}=cast;
 if(star===1){
  shots.push(shot(home,center,s.release,1.29,2.55,'cob',.36));
  beats.push({at:1.29,to:center,ratio:2,style:'heavy'});
 }else if(star===2){
  const split=point(aim.x,aim.z,3.07);
  shots.push(shot(home,split,s.release,1.15,1.32,'cluster',.46));
  beats.push({at:1.15,to:split,style:'split'},{at:1.66,to:center,ratio:1.6,style:'heavy'});
  shots.push(shot(split,center,1.15,1.66,.03,'core',.29));
  for(let i=0;i<8;i++){
   const at=1.43+i*.115,to=offset(aim,area,i,8,i%2?1.18:1.58);
   shots.push(shot(split,to,1.15,at,.22+i%3*.16,'missile',.15));
   beats.push({at,to,ratio:.30,reach:2.25,style:'cluster'});
  }
 }else if(star===3){
  const above=point(aim.x,aim.z,4.1);
  shots.push(shot(home,above,s.release,1.12,1.04,'drill',.38),shot(above,center,1.12,1.39,0,'drill',.38));
  beats.push({at:1.39,to:center,ratio:2,style:'drill'});
  for(let i=0;i<9;i++)beats.push({at:1.60+i*.14,to:i===0?center:offset(aim,area,i-1,8,i%3===0?2.12:1.23),
   ratio:3/9,reach:2.8,style:'pillar'});
  beats.push({at:2.98,to:center,ratio:2,style:'final'});
 }else if(star===4){
  for(let i=0;i<12;i++)beats.push({at:1.40+i*.066,to:offset(aim,area,i,12,1.42+i%3*.48),
   ratio:4/12,reach:3.65,style:'salvo'});
  for(let i=0;i<10;i++)beats.push({at:2.39+i*.105,to:offset(aim,area,i,10,1.25+i%3*.59),
   ratio:.4,reach:3.65,style:'cross'});
  shots.push(shot(home,center,s.release,4.42,2.16,'super',.74));
  beats.push({at:4.42,to:center,ratio:4,style:'final'});
 }else{
  const orbital=point(aim.x,aim.z,4.26+aim.z*.66);
  for(let i=0;i<14;i++)beats.push({at:2.64+i*.061,to:offset(aim,area,i,14,1.32+i%4*.44),style:'salvo'});
  shots.push(shot(home,orbital,s.release,5.48,1.18,'energy',.28),
   shot(orbital,center,5.80,6.09,0,'orbital',.79));
  beats.push({at:6.09,to:center,style:'orbital'},{at:6.34,to:center,style:'secondary'},
   {at:6.42,to:center,style:'pressure'});
 }
 beats.sort((a,b)=>a.at-b.at);
}

function fieldTargets(b,u){
 return b.units.filter(t=>t.team===opposite(u.team)&&t.hp>0&&t.id!==u.id&&
  t.lane>=-.5&&t.lane<RULES.lanes-.5&&t.x>=RULES.defenseX&&t.x<=RULES.spawnX);
}

export function castCob(b,team,{id,lane,col,x=cellX(col),z=laneZ(lane)}){
 const u=b.units.find(u=>u.id===id&&u.team===team);
 const problem=cobReadiness(b,u);
 if(problem)return {ok:false,message:problem};
 const aim=cobCell(x,z);
 if(!aim||aim.lane!==lane||aim.col!==col)return {ok:false,message:'请选择有效的战场位置'};
 const star=u.star,s=COB_STARS[star-1],area=cobArea(star,aim);
 const targets=star===5?fieldTargets(b,u).filter(target=>inMatrix(target,area)):[];
 if(targets.some(t=>t.finaleLock))return {ok:false,message:'目标正在结算另一项终结技能'};
 const cast=u.skill={id:b.nextId++,kind:COB,source:u.id,team,star,start:b.time,end:b.time+s.duration,
  x:u.x,lane:u.lane,direction:u.direction,aim,area,power:COB_SKILL_POWER,
  shots:[],beats:[],nextBeat:0,hits:{},stuns:{},minimumHealth:true,mark:'cobVerdict'};
 prepareCast(cast,s);
 if(star===5)lockFinale(b,cast,targets);
 b.beginAbility(u);
 b.emit('skillStart',{id:u.id,kind:COB,star,duration:s.duration,x:u.x,lane:u.lane});
 return {ok:true,id:u.id};
}

function inMatrix(t,area){
 const radius=footprintRadius(t),z=laneZ(t.lane);
 return t.x+radius*RULES.cell>=area.left&&t.x-radius*RULES.cell<area.right&&
  z+radius*RULES.laneGap>=area.near&&z-radius*RULES.laneGap<area.far;
}

function damageBeat(b,u,cast,s,beat){
 for(const t of fieldTargets(b,cast)){
  if(!inMatrix(t,cast.area))continue;
  const distance=Math.hypot((t.x-beat.to.x)/RULES.cell,(laneZ(t.lane)-beat.to.z)/RULES.laneGap)-footprintRadius(t);
  if(beat.reach&&distance>beat.reach)continue;
  const spent=cast.hits[t.id]??0,limit=s.cap*cast.power;
  const amount=Math.min(beat.ratio*cast.power,limit-spent);
  if(amount<=EPS)continue;
  const statuses=[];
  // The first damaging hit reserves part of its allowance for a single burn.
  const burn=!spent&&s.burn?amount*.1:0;
  if(!spent&&s.armor)statuses.push(EFFECTS.corrosion(s.burn,{defenseReduction:s.armor}));
  if(burn){
   const scale=Math.max(1,b.balance.statusDps('burn',1));
   statuses.push(EFFECTS.burn(s.burn,{damagePerSecond:burn/s.burn/scale,feedback:'cobBurn',echo:false}));
  }
  const stun=s.stun&&!cast.stuns[t.id]&&['heavy','drill','final'].includes(beat.style);
  if(stun)statuses.push(EFFECTS.stun(s.stun));
  if(b.hit(t,amount-burn,{source:cast.source,sourceTeam:cast.team,damageMode:'fixed',shieldFace:'top',statuses,feedback:'cobImpact'})){
   cast.hits[t.id]=spent+amount;
   if(stun)cast.stuns[t.id]=true;
   if(t.hp>0)b.applySkillStatus(u,t,false);
  }
 }
}

export function cancelCob(b,u){
 const cast=u.skill;
 if(cast?.kind!==COB)return;
 u.skill=null;
 u.cobReadyAt=b.time+COB_STARS[cast.star-1].cooldown;
 if(cast.star===5&&!cast.resolved)releaseFinale(b,cast);
 b.emit('cobCancel',{id:cast.id,source:u.id});
}

export function stepCobCasts(b){
 for(const u of b.units){
  const cast=u.skill;
  if(cast?.kind!==COB)continue;
  if(u.hp<=0||u.team!==cast.team||u.abilityId!==COB||u.rebirthLeft>0||u.knockFlight||u.grabbedBy||u.chargeHeldBy||!b.canAttack(u)){
   cancelCob(b,u);
   continue;
  }
  const age=b.time-cast.start,s=COB_STARS[cast.star-1];
  if(!cast.launched&&age+EPS>=s.release){
   cast.launched=true;
   const {from}=cast.shots[0];
   b.emit('attack',{id:u.id,kind:COB,star:cast.star,x:cast.x,lane:cast.lane});
   b.emit('cobLaunch',{...from,id:cast.id,source:cast.source,star:cast.star,lane:cast.lane,style:'launch'});
  }
  while(cast.nextBeat<cast.beats.length&&age+EPS>=cast.beats[cast.nextBeat].at){
   const i=cast.nextBeat++,beat=cast.beats[i];
   b.emit('cobBlast',{id:cast.id,index:i,style:beat.style,star:cast.star,x:beat.to.x,y:beat.to.y,
    z:beat.to.z,lane:beat.to.z/RULES.laneGap+(RULES.lanes-1)/2});
   if(beat.ratio)damageBeat(b,u,cast,s,beat);
  }
  if(cast.star===5&&!cast.resolved&&age+EPS>=COB_VERDICT){
   cast.resolved=true;
   b.emit('cobVerdict',{id:cast.id,star:5,x:cast.aim.x,z:cast.aim.z,lane:cast.aim.lane,area:cast.area,victims:cast.targets});
   releaseFinale(b,cast,{feedback:'cobVerdict'});
   if(b.lab?.hostId===u.id)b.lab.respawnAt=cast.end+.35;
  }
  if(b.time+EPS>=cast.end&&u.skill===cast){
   u.skill=null;
   u.cobReadyAt=cast.end+s.cooldown;
  }
 }
}

export function configureCobTargets(b,host){
 for(const [lane,col] of [[1,5],[2,3],[3,5],[3,6],[4,3],[4,4],[4,5],[5,4],[5,5],[6,6],[7,3]]){
  const key=host.team==='zombies'?'pea':host.star===5&&lane===1?'classic-dr-zomboss':'normal';
  const t=b.addUnit(opposite(host.team),key,1,lane,host.direction>0?col:RULES.cols-1-col);
  Object.assign(t,{hp:1500,maxHp:1500,speed:0,range:0,damage:0,cooldown:120,meleeReadyAt:120});
 }
}
