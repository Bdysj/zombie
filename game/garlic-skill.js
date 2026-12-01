import {RULES,cellX} from './config.js';
import {columnAt,freeBoardCell,laneDistance,xDistance} from './board-occupancy.js';
import {anchorFinale,lockFinale,releaseFinale} from './finale-lock.js';
import {startKnock} from './knock-motion.js';
import {endMeleeCast} from './zombie-melee-cast.js';
import {EFFECTS,isAirborne} from './statuses.js';

export const GARLIC='classic-garlic';
export const GARLIC_VERDICT='garlicVerdict';
export const GARLIC_BASE=80;
export const GARLIC_STARS=[
 {name:'辛辣驱逐',duration:1,rows:1,cols:3,cap:2,stun:1,beats:[.30,.47,.64],power:[2,0,0]},
 {name:'六瓣蒜爆',duration:2,rows:3,cols:3,cap:4,fear:1.5,slow:.3,slowTime:4,
  beats:[.85,.99,1.13,1.27,1.41,1.55]},
 {name:'蒜味传染·嗅觉失控',duration:3,rows:3,cols:5,cap:7,fear:2,slow:.5,slowTime:5,
  launch:.28,contact:.81,spread:[1.16,1.52,1.89,2.24],reach:1.7,infection:3,transfer:1.5,burst:2.5,final:2.68,bubbles:12},
 {name:'辛辣禁区·蒜味发酵工厂',duration:4.5,rows:3,cap:12,fear:3,slow:.7,slowTime:6,
  phases:[.8,2,3.5],beats:[1.00,1.39,1.76,2.27,2.73,3.19,3.78,4.13],
  power:[4/3,4/3,4/3,4/3,4/3,4/3,2,2],cloves:12,tanks:6},
 {name:'万蒜神域·绝对嗅觉天灾',duration:7.5,rows:RULES.lanes,phases:[.8,2,3.5,4.8,5.6,6.7],
  hold:5.3,release:5.6,verdict:6.5,cloves:28,tanks:16,fans:6,reactions:[2.25,2.86,3.38,5.72,6.17]}
];

const EPS=1e-8;
const clamp=value=>Math.max(0,Math.min(1,value));
export const garlicEase=value=>{const q=clamp(value);return q*q*(3-2*q);};
const due=(age,at)=>age+EPS>=at;
const other=team=>team==='plants'?'zombies':'plants';

export function garlicPhase(cast,age){
 if(cast.star<4)return GARLIC_STARS[cast.star-1].name;
 const names=cast.star===4?['蒜瓣发酵','高压气味网络','嗅觉灾难','发酵过载·辛辣风暴']:
  ['远古蒜种觉醒','巨型蒜瓣神树','万蒜传播·嗅觉暴走','气味天幕·全域发酵','极限辛辣·万蒜蓄能','终极蒜味·绝对驱逐','万蒜归尘'];
 return names[GARLIC_STARS[cast.star-1].phases.filter(at=>due(age,at)).length];
}

export function garlicInfo(star,balance){
 const s=GARLIC_STARS[star-1],scope=s.cols?`${s.rows}×${s.cols} 格`:star===4?'相邻三条完整行道':'全场';
 const details=[
  '三股刺激性气流合计 200%，眩晕 1 秒。',
  '六枚蒜瓣依次爆裂，合计最高 400%。恐慌 1.5 秒，攻速降低 30% 持续 4 秒。',
  '十二枚气泡携带嗅觉印记。感染 300%，传播和终爆合计 400%。恐慌 2 秒，攻速降低 50% 持续 5 秒。',
  '蒜瓣喷射、气味风暴和最终泄压各 400%。恐慌 3 秒，攻速降低 70% 持续 6 秒。',
  '锁定出场时已有的敌人，包括 Boss。锁定者在 6.5 秒同步处决前始终保留至少 1 点生命。'
 ][star-1];
 return {name:s.name,timing:`出场施放一次 · 持续 ${s.duration} 秒`,steps:[`范围 ${scope}。 ${details}`,
  star===5?'新入场的敌人继续战斗。':`技能基础攻击 ${balance?.attackValue(GARLIC_BASE)??GARLIC_BASE}。符合条件的地面僵尸最多改道一次。`],
  note:'备战和战斗中种植都立即施放。演出结束消耗本体并释放种植格。'};
}

export function garlicActorPose(cast,age){
 const wind=garlicEase(age/(cast.star>=4?.72:.28));
 const press=garlicEase((age-.30)/.18)*(1-garlicEase((age-.48)/.24));
 const shrink=garlicEase((age-(cast.end-cast.start)+.30)/.30);
 const size=(1+(cast.star===4?.59:cast.star===5?.82:.39)*wind-.26*press)*(1-.87*shrink);
 return {frame:clamp(age/(cast.star<3?.76:1.15)),width:size*(1+press*.15),height:size*(1-press*.31),
  glow:wind*(1-shrink),lean:Math.sin(age*25)*press*.085,opacity:1-.88*shrink};
}

const mark=unit=>({id:unit.id,x:unit.x,lane:unit.lane});
const emit=(b,c,type,extra={})=>b.emit(type,{id:c.id,source:c.source,star:c.star,x:c.x,lane:c.lane,at:b.garlicTime,...extra});
const inRange=(c,s,t)=>laneDistance(t,c.fieldLane)<s.rows/2+EPS&&
 (s.cols===undefined||xDistance(t,c.x)<=s.cols*RULES.cell/2+EPS);
const nearby=(a,b,reach)=>Math.hypot((a.x-b.x)/RULES.cell,a.lane-b.lane)<=reach+EPS;
const victims=(b,c,s)=>b.targets(c.attack).filter(t=>!t.invulnerable&&inRange(c,s,t));
const unitById=(b,id)=>b.units.find(u=>u.id===id&&u.hp>0);

function makeCloves(c,s){
 return s.beats.map((burst,i)=>{
  const angle=i*Math.PI/3+.26;
  const x=Math.max(cellX(-.42),Math.min(cellX(RULES.cols-.58),c.x+Math.cos(angle)*RULES.cell*1.02));
  const lane=Math.max(-.42,Math.min(RULES.lanes-.58,c.lane+Math.sin(angle)*1.09));
  return {x,lane,launch:.19+i*.039,land:.66+i*.062,burst};
 });
}

function lockEnemies(b,cast,s){
 const enemies=b.units.filter(t=>t.team===other(cast.team)&&t.hp>0&&(cast.team!=='plants'||t.type)&&
  t.finaleLock?.mark!==GARLIC_VERDICT);
 const previous=new Map(enemies.map(t=>[t.id,t.finaleLock]));
 cast.mark=GARLIC_VERDICT;
 cast.minimumHealth=true;
 cast.lockStatus='warMark';
 lockFinale(b,cast,enemies,s.verdict);
 for(const target of enemies){
  const held=previous.get(target.id);
  if(held?.lethal)target.finaleLock.lethal=held.lethal;
  if(held?.heldHealth!==undefined)target.finaleLock.heldHealth=held.heldHealth;
 }
}

export function startGarlic(b,u){
 if((b.phase!=='prep'&&b.phase!=='combat')||u.abilityId!==GARLIC||u.hp<=0||u.garlicCastId!==undefined||u.rebirthLeft>0)return;
 const s=GARLIC_STARS[u.star-1];
 const fieldLane=u.star===4?Math.max(1,Math.min(RULES.lanes-2,u.lane)):u.lane;
 const c={id:b.nextId++,kind:GARLIC,source:u.id,team:u.team,star:u.star,start:b.garlicTime,end:b.garlicTime+s.duration,
  x:u.x,lane:u.lane,fieldLane,direction:u.direction,power:b.balance.attackValue(GARLIC_BASE),
  attack:{source:u.id,targetTeam:other(u.team)},targets:[],hits:{},reactions:{},redirected:{},beat:0,phase:0};
 u.garlicCastId=c.id;
 b.garlicCasts.push(c);
 if(c.star===2)c.cloves=makeCloves(c,s);
 if(c.star===3){c.bubbles=[];c.infected=[];c.links=[];c.seedIndex=0;}
 if(c.star===5)lockEnemies(b,c,s);
 b.beginAbility(u);
 emit(b,c,'garlicStart');
}

function reroute(b,c,target){
 if(!target.type||target.jackRetreat||target.grabbedBy||target.charge||target.snorkelSubmerged||target.reserveSubmerged||
  b.blocksMobility(target)||!b.canMove(target,{interruptMelee:true})||isAirborne(target,b.time)||c.redirected[target.id])return;
 const lane=Math.round(target.lane),col=columnAt(target.x);
 const landing=[lane-1,lane+1].sort((a,z)=>Math.abs(z-c.lane)-Math.abs(a-c.lane))
  .map(row=>({lane:row,col})).find(cell=>freeBoardCell(b,target,cell));
 if(!landing)return;
 if(target.meleeCast)endMeleeCast(b,target,true);
 startKnock(b,{id:c.source},target,{...landing,x:target.x},{kind:'garlicFlee',duration:.34,airborne:false});
 if(target.knockFlight?.kind==='garlicFlee'){
  c.redirected[target.id]=true;
  target.mode='walk';
 }
}

function damage(b,c,s,target,ratio){
 const previous=c.hits[target.id]??0,amount=Math.min(c.power*ratio,c.power*s.cap-previous);
 if(amount<=EPS||!b.hit(target,amount,{source:c.source,sourceTeam:c.team,shieldFace:'top',damageMode:'fixed',feedback:'garlicScent'}))return;
 c.hits[target.id]=previous+amount;
 if(target.hp<=0||c.reactions[target.id])return;
 c.reactions[target.id]={start:b.time,end:b.time+Math.max(s.fear??0,s.stun??0,.44)};
 reroute(b,c,target);
 if(s.stun)b.applyStatus(target,EFFECTS.stun(s.stun,{source:c.source}));
 if(s.fear)b.applyStatus(target,EFFECTS.fear(s.fear,{source:c.source}));
 if(s.slow)b.applyStatus(target,EFFECTS.attackSlow(s.slowTime,{source:c.source,attackRate:s.slow}));
 const caster=unitById(b,c.source);
 if(caster)b.applySkillStatus(caster,target,false);
}

function infect(b,c,s,target,parent){
 c.infected.push({...mark(target),at:b.time,transferred:false});
 if(parent)c.links.push({from:parent.id,to:target.id,fromX:parent.x,fromLane:parent.lane,x:target.x,lane:target.lane,at:b.time});
 damage(b,c,s,target,s.infection);
}

function spreadScent(b,c,s,age){
 if(!c.launched&&due(age,s.launch)){
  c.launched=true;
  const pool=victims(b,c,s).sort((a,z)=>
   Math.hypot(a.x-c.x,a.lane-c.lane)-Math.hypot(z.x-c.x,z.lane-c.lane)||a.id-z.id);
  const targets=pool.slice(0,s.bubbles);
  c.seeds=targets.map(mark);
  c.bubbles=Array.from({length:s.bubbles},(_,i)=>{
   const t=targets.length?targets[i%targets.length]:null;
   return {...(t?mark(t):{x:c.x+Math.cos(i*Math.PI/6)*1.4,lane:c.lane+Math.sin(i*Math.PI/6)*.93}),
    from:s.launch+i*.018,at:s.contact+i*.018};
  });
 }
 if(c.launched)while(c.seedIndex<c.seeds.length&&due(age,c.bubbles[c.seedIndex].at)){
  const m=c.seeds[c.seedIndex++],t=unitById(b,m.id);
  if(t&&t.team===c.attack.targetTeam&&inRange(c,s,t))infect(b,c,s,t);
 }
 while(c.beat<s.spread.length&&due(age,s.spread[c.beat])){
  const i=c.beat++;
  const parents=c.infected.map(m=>unitById(b,m.id)).filter(t=>t&&inRange(c,s,t));
  for(const entry of c.infected){
   const t=parents.find(t=>t.id===entry.id);
   if(!t||entry.transferred)continue;
   entry.transferred=true;
   damage(b,c,s,t,s.transfer);
  }
  for(const t of victims(b,c,s)){
   if(c.infected.some(entry=>entry.id===t.id))continue;
   const parent=parents.find(parent=>parent.hp>0&&nearby(parent,t,s.reach));
   if(parent)infect(b,c,s,t,parent);
  }
  emit(b,c,'garlicBeat',{index:i,style:'spread'});
 }
 if(!c.resolved&&due(age,s.final)){
  c.resolved=true;
  const contacts=[];
  for(const entry of c.infected){
   const target=unitById(b,entry.id);
   if(!target||!inRange(c,s,target))continue;
   contacts.push(mark(target));
   damage(b,c,s,target,s.burst+(entry.transferred?0:s.transfer));
  }
  emit(b,c,'garlicBeat',{style:'marks',index:4,contacts});
 }
}

function pulses(b,c,s,age){
 while(c.beat<s.beats.length&&due(age,s.beats[c.beat])){
  const index=c.beat++,clove=c.cloves?.[index];
  const style=c.star===1?'jet':c.star===2?'clove':index<3?'vapor':index<6?'storm':'pressure';
  emit(b,c,'garlicBeat',{index,style,...(clove&&{x:clove.x,lane:clove.lane})});
  const power=s.power?.[index]??s.cap/s.beats.length;
  if(power)for(const target of victims(b,c,s))damage(b,c,s,target,power);
 }
}

function oracle(b,c,s,age){
 if(!c.inhaled&&due(age,s.hold)){
  c.inhaled=true;
  emit(b,c,'garlicInhale');
 }
 while(c.beat<s.reactions.length&&due(age,s.reactions[c.beat])){
  emit(b,c,'garlicPanic',{index:c.beat++});
 }
 if(!c.resolved){
  anchorFinale(b,c);
  if(due(age,s.verdict)){
   c.resolved=true;
   emit(b,c,GARLIC_VERDICT,{victims:c.targets});
   releaseFinale(b,c,{feedback:GARLIC_VERDICT});
  }
 }
}

export function stepGarlicCasts(b){
 for(const c of b.garlicCasts){
  const s=GARLIC_STARS[c.star-1],age=b.garlicTime-c.start;
  while(c.phase<(s.phases?.length??0)&&due(age,s.phases[c.phase])){
   emit(b,c,'garlicPhase',{phase:++c.phase});
  }
  if(c.star===5)oracle(b,c,s,age);
  else if(c.star===3)spreadScent(b,c,s,age);
  else pulses(b,c,s,age);
  if(!due(b.garlicTime,c.end))continue;
  const host=unitById(b,c.source);
  if(host?.garlicCastId===c.id)b.hit(host,host.hp,{source:host.id,execute:true,vanished:true,commitFinale:true,feedback:'garlicSpent'});
  emit(b,c,'garlicSpent');
 }
 b.garlicCasts=b.garlicCasts.filter(c=>!due(b.garlicTime,c.end));
}

export function clearGarlicCasts(b){
 for(const c of b.garlicCasts)if(c.star===5&&!c.resolved)releaseFinale(b,c);
 b.garlicCasts=[];
}

export function configureGarlicTargets(b,host){
 const formation=host.star===1?[[4,0],[4,2],[4,3],[3,0]]:
  host.star===5?[[0,4],[1,3],[2,5],[3,4],[3,0],[4,3],[4,5],[5,2],[5,4],[6,5],[7,2],[8,5]]:
   [[3,1],[4,2],[5,1],[4,0],[5,2],[4,3],[3,4],[5,6],[6,3]];
 for(const [lane,col] of formation){
  const key=host.team==='zombies'?'pea':host.star===5&&lane===0?'classic-dr-zomboss':'normal';
  const t=b.addUnit(other(host.team),key,1,lane,host.direction>0?col:RULES.cols-1-col);
  Object.assign(t,{hp:1600,maxHp:1600,damage:0,range:0,speed:0,cooldown:120,meleeReadyAt:120});
 }
}
