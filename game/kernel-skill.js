import {RULES,cellX,laneZ} from './config.js';
import {columnAt,footprintRadius,laneGap,xGap} from './board-occupancy.js';
import {anchorFinale,lockFinale,releaseFinale} from './finale-lock.js';
import {endCharge} from './charger-zombie-skill.js';
import {statusOf} from './statuses.js';

export const KERNEL='classic-kernel-pult',KERNEL_VERDICT='kernelVerdict',BUTTER='butter';
export const KERNEL_NORMAL={butterChance:1/3,butterDuration:1.4,butterDamage:.7};
export const KERNEL_STARS=[
 {name:'重型黄油弹',base:23,duration:1.2,cooldown:5,rows:0,cols:1,butter:1.5,scale:3,
  pulses:[[.49,.8,'butter'],[.70,.4,'kernel'],[.88,.4,'kernel'],[1.07,.4,'kernel']]},
 {name:'爆米花弹幕',base:34,duration:2,cooldown:9,rows:1,cols:1,butter:2,kernels:8,
  pulses:[...Array.from({length:8},(_,i)=>[.66+i*.132,.30,'pop']),[1.83,1.6,'butter']]},
 {name:'黄金黏域·黄油连锁',base:52,duration:3,cooldown:15,rows:1,cols:2,butter:3,slow:.50,slowTime:4,haste:.60,buffTime:5,pools:12,
  phases:[.63,1.23,2.58],pulses:[[.73,1,'butter'],[1.01,1,'butter'],[1.33,.7,'chain'],[1.60,.7,'chain'],
   [1.88,.7,'chain'],[2.12,.7,'chain'],[2.40,.7,'chain'],[2.83,1.5,'split']]},
 {name:'黄金盛宴·暴走爆米花工厂',base:80,duration:4.8,cooldown:25,rows:1,butter:4,slow:.70,slowTime:5,haste:1,buffTime:6,
  cobs:12,reactors:6,tanks:4,phases:[.8,2,3.5],
  pulses:[[1.11,1,'kernel'],[1.33,1,'kernel'],[1.55,1,'kernel'],[1.83,1,'pop'],
   [2.18,1,'butter'],[2.50,1,'chain'],[2.85,1,'chain'],[3.22,1,'chain'],[3.85,1.3,'pop'],
   [4.12,1.3,'pop'],[4.42,1.4,'split']]},
 {name:'黄金神域·万穗爆米花天灾',base:160,duration:8,cooldown:60,haste:2,buffTime:8,overclock:true,
  cobs:30,reactors:24,tanks:12,treeScale:30,phases:[.8,2.2,3.6,4.8,5.8,7],hold:5.5,release:5.8,verdict:6.8,
  reactions:[2.39,2.71,3.02,3.38,3.79,4.28,5.98,6.38]}
].map(Object.freeze);

const EPS=1e-8;
const PHASES=[
 ['黄金黄油弹升空','黄金黏域铺开','连锁爆米花','黄油结块裂变'],
 ['黄金农场觉醒','高速脱粒·黄金弹幕','黄油瀑布·连锁膨胀','工厂过载·黄金爆裂'],
 ['黄金种子觉醒','远古黄金农场降临','万穗脱粒·黄金流星雨','黄油神海·万物黏附',
  '极限热能·万粒临界','万穗神爆·黄金爆米花海啸','黄金丰收']
];

export const kernelSpec=c=>KERNEL_STARS[c.star-1];
export function kernelPhase(c,age){
 const s=kernelSpec(c);
 return s.phases?PHASES[c.star-3][s.phases.filter(p=>age>=p).length]:s.name;
}
export const kernelHold=(c,age)=>c.star===5&&age>=kernelSpec(c).hold&&age<kernelSpec(c).release;

export function kernelInfo(star){
 const s=KERNEL_STARS[star-1],detail=[
  '三倍体型的黄油落下后接三枚强化玉米粒。覆盖目标所在行前后各 1 格。',
  '八枚玉米粒在空中裂变，巨型黄油将爆米花黏合后撞击。覆盖目标周围 3×3 格。',
  '十二枚黄油弹铺开黏域，连锁爆米花与最终裂变覆盖目标周围 3×5 格。',
  '十二株玉米、六台加工机和四座搅拌罐展开。三阶段分别造成 400%，覆盖目标行和相邻两行。',
  '黄金神树过载，黄油海啸推动爆米花洪流。第 6.8 秒同步处决施放时锁定的全场敌人，包括 Boss。'
 ][star-1];
 const cap=s.pulses?.reduce((n,p)=>n+p[1],0);
 return {name:s.name,timing:`自动 · 持续 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,
  steps:[detail,s.butter?`单体最高 ${Math.round(cap*100)}% 基础攻击力 · 黄油控制 ${s.butter} 秒`:'黄金超频持续 8 秒，普通攻击速度为 3 倍，黄油概率 100%。',
  ...(s.slow?[`黄油解除后减速 ${Math.round(s.slow*100)}%，持续 ${s.slowTime} 秒。演出结束后攻速提升 ${s.haste*100}%，持续 ${s.buffTime} 秒。`]:[])],
  note:'冷却期间继续进行普通玉米与黄油投掷。'};
}

export function kernelAmmo(b,u){
 const overclock=(u.kernelOverclockUntil??0)>b.time+EPS;
 u.almanacShots=(u.almanacShots??0)+1;
 return {butter:overclock||u.almanacShots%3===0,kernelOverclock:overclock};
}

export function butterEffect(duration,s){
 return {kind:BUTTER,duration,...(s?.slow&&{then:{kind:'slow',duration:s.slowTime,speedFactor:1-s.slow,feedback:'kernelSlow'}})};
}

const mark=({id,x,lane,col})=>({id,x,lane,col});
const send=(b,c,type,data={})=>b.emit(type,{id:c.source,cast:c.id,kind:KERNEL,star:c.star,x:c.x,lane:c.lane,...data});
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));

function inRange(c,s,t){
 const radius=footprintRadius(t);
 return Math.abs(t.lane-c.aim.lane)<=s.rows+.5+radius-EPS&&
  (s.cols===undefined||Math.abs(t.x-cellX(c.aim.col))<=(s.cols+.5+radius)*RULES.cell-EPS);
}

function aimTarget(b,u,attack){
 return b.targets(attack).filter(t=>!t.invulnerable&&laneGap(u,t)===0&&xGap(u,t)<=u.range&&
  (attack.blindOrigin||(t.x-u.x)*u.direction>=-.22))
  .sort((a,d)=>xGap(u,a)-xGap(u,d)||a.id-d.id)[0];
}

function plans(c,s){
 const source={x:c.x+.20*c.direction,y:.73,lane:c.lane},target={...c.aim,y:.15};
 const result=[];
 const arc=(from,to,start,end,type,height,size)=>result.push({from,to,start,end,type,height,size});
 if(c.star===1){
  arc(source,target,.10,.49,'butter',1.35,s.scale*.17);
  for(let i=1;i<4;i++)arc(source,target,.31+(i-1)*.155,s.pulses[i][0],'kernel',1.1,.145);
 }else if(c.star===2){
  for(let i=0;i<s.kernels;i++){
   const at=s.pulses[i][0],a=i*2.399;
   arc(source,{x:target.x+Math.cos(a)*.88,y:.27+.22*(i%3),lane:target.lane+Math.sin(a)*.73},
    at-.53,at,'pop',1.16+(i%4)*.30,.14);
  }
  arc(source,target,1.19,1.83,'butter',1.59,.52);
 }else if(c.star===3){
  for(let i=0;i<s.pools;i++){
   const a=i*2.399,r=.42+1.63*Math.sqrt(i/s.pools);
   const to={x:clamp(target.x+Math.cos(a)*r,cellX(-.44),cellX(RULES.cols-.56)),y:.14,
    lane:clamp(target.lane+Math.sin(a)*r*.62,0,RULES.lanes-1)};
   arc(source,to,.12+i*.018,.62+i*.035,'pool',1.65+(i%5)*.24,.22);
  }
  for(const [at,,style] of s.pulses.filter(p=>p[2]==='chain'))arc(source,target,at-.4,at,style,1.14,.18);
 }else if(c.star===5){
  arc(source,{x:c.x,y:.13,lane:c.lane},.07,.70,'relic',2.25,.28);
 }
 return result;
}

export function startKernel(b,u){
 if(u.skill?.kind===KERNEL)return true;
 if(u.skill||u.almanacCast||u.kernelReadyAt>b.time+EPS)return false;
 const s=KERNEL_STARS[u.star-1],attack=b.attackContext(u);
 if(b.time+s.duration>b.timeLimit+EPS)return false;
 const full=u.star===5,nearest=full?null:aimTarget(b,u,attack);
 const locked=full?b.units.filter(t=>t.hp>0&&t.team!==u.team):null;
 if(full?(attack.blindOrigin||!locked.length||locked.some(t=>t.finaleLock)):!nearest)return false;
 const aim=full?{x:cellX((RULES.cols-1)/2),lane:(RULES.lanes-1)/2,col:(RULES.cols-1)/2}:mark(nearest);
 if(!full){aim.lane=Math.round(aim.lane);aim.col=columnAt(aim.x);}
 const c={id:b.nextId++,kind:KERNEL,source:u.id,team:u.team,star:u.star,start:b.time,end:b.time+s.duration,x:u.x,
  lane:u.lane,direction:u.direction,aim,attack,power:b.balance.attackValue(s.base),index:0,stage:0,controlled:{},contacts:{},chains:[]};
 c.shots=plans(c,s);
 u.skill=c;u.kernelReadyAt=b.time+s.cooldown;
 b.beginAbility(u);
 if(u.skill!==c)return true;
 if(full){
  Object.assign(c,{mark:KERNEL_VERDICT,minimumHealth:true});
  lockFinale(b,c,locked);
  for(const t of locked){b.cancelSkill(t);endCharge(b,t);b.releaseGrabbed(t);}
 }else c.targets=b.targets(c.attack).filter(t=>inRange(c,s,t)).map(mark);
 b.emit('attack',{id:u.id,x:u.x,lane:u.lane,kind:KERNEL,star:u.star}); send(b,c,'kernelStart',{targets:c.targets});
 return true;
}

export function cancelKernel(b,u){
 const c=u.skill;
 if(c?.kind!==KERNEL)return;
 u.skill=null;
 if(c.star===5&&!c.resolved)releaseFinale(b,c);
 send(b,c,'kernelCancel');
}

function targets(b,c,s){
 return b.targets(c.attack).filter(t=>!t.invulnerable&&inRange(c,s,t));
}

function chainLinks(c,victims,age){
 const prior=c.contacts;
 const links=victims.map(t=>{
  const origin=victims.filter(q=>q!==t&&prior[q.id]).sort((a,d)=>
   Math.hypot(a.x-t.x,laneZ(a.lane)-laneZ(t.lane))-Math.hypot(d.x-t.x,laneZ(d.lane)-laneZ(t.lane)))[0];
  return {from:origin?mark(origin):c.aim,to:mark(t),age};
 });
 c.chains.push(...links);
 return links;
}

function control(b,c,s,t){
 if(c.controlled[t.id]||t.hp<=0)return;
 c.controlled[t.id]=true;
 b.applyStatus(t,{...butterEffect(s.butter,s),source:c.source});
}

function pulse(b,u,c,s,age){
 while(c.index<s.pulses.length&&age+EPS>=s.pulses[c.index][0]){
  const [at,power,type]=s.pulses[c.index++];
  const victims=targets(b,c,s);
  const links=type==='chain'?chainLinks(c,victims,at):[];
  send(b,c,'kernelImpact',{typeOfHit:type,targets:victims.map(mark),links,center:c.aim});
  for(const t of victims){
   if(type==='butter'||type==='chain'&&c.star>=3)control(b,c,s,t);
   c.contacts[t.id]=true;
   if(b.hit(t,c.power*power,{source:c.source,sourceTeam:c.team,shieldFace:'top',damageMode:'fixed',
    feedback:'kernelSkill'})&&t.hp>0)b.applySkillStatus(u,t,false);
  }
  if(u.skill!==c)return;
 }
}

export function stepKernel(b,u){
 const c=u.skill;
 if(c?.kind!==KERNEL)return;
 if(u.hp<=0||u.team!==c.team||u.abilityId!==KERNEL||!b.canAttack(u)||u.knockFlight||u.grabbedBy||u.vineSwallow){
  cancelKernel(b,u);
  return;
 }
 const s=kernelSpec(c),age=b.time-c.start,beats=c.star===5?[...s.phases,s.hold].sort((a,d)=>a-d):s.phases??[];
 while(c.stage<beats.length&&age+EPS>=beats[c.stage]){
  const phase=beats[c.stage++];
  send(b,c,'kernelBeat',{phase,hold:phase===s.hold,release:phase===s.release,center:c.aim});
 }
 if(c.star===5&&!c.resolved){
  anchorFinale(b,c);
  while(c.index<s.reactions.length&&age+EPS>=s.reactions[c.index]){
   c.index++;
   send(b,c,'kernelPress',{targets:c.targets});
  }
  if(age+EPS>=s.verdict){
   c.resolved=true;
   send(b,c,'kernelVerdict',{targets:c.targets});
   releaseFinale(b,c,{feedback:KERNEL_VERDICT});
  }
 }else if(c.star<5)pulse(b,u,c,s,age);
 if(u.skill!==c||age+EPS<s.duration)return;
 u.skill=null;
 if(s.haste)b.applyStatus(u,{kind:'frenzy',source:u.id,duration:s.buffTime,attackRate:s.haste,feedback:'kernelHaste'});
 if(s.overclock&&statusOf(u,'frenzy',b.time))u.kernelOverclockUntil=b.time+s.buffTime;
}

export function configureKernelTargets(b,u){
 const s=KERNEL_STARS[u.star-1];
 b.units=[u];u.cooldown=0;u.kernelReadyAt=b.time+.20;
 b.lab.resetAt=b.lab.respawnAt=b.time+s.duration+Math.max(4,(s.buffTime??0)+1.4);
 const other=u.team==='plants'?'zombies':'plants';
 const shots=u.star===5?Array.from({length:RULES.lanes*2},(_,i)=>[i%RULES.lanes,2+i%3+(i>=RULES.lanes?2:0)]):
  u.star>=2?[[4,3],[4,4],[3,3],[3,4],[5,3],[5,u.star>=3?5:4]]:[[4,3],[4,4]];
 for(const [i,[lane,col]] of shots.entries()){
  const boss=u.star===5&&i===RULES.lanes;
  const target=b.addUnit(other,other==='plants'?'pea':boss?'classic-dr-zomboss':'normal',1,lane,u.direction===1?col:RULES.cols-1-col);
  Object.assign(target,{hp:boss?90000:8000,maxHp:boss?90000:8000,range:0,damage:0,speed:0,cooldown:120,meleeReadyAt:120});
 }
}
