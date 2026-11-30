import {RULES,cellX,laneZ} from './config.js';
import {clampBoardX,laneDistance,xDistance} from './board-occupancy.js';
import {anchorFinale,finaleTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {EPS,GLOOM_SHROOM,skillStrike} from './plant-skill-projectiles.js';
import {EFFECTS} from './statuses.js';

export const GLOOM_CENTER=cellX((RULES.cols-1)/2);
export const GLOOM_ROW=(RULES.lanes-1)/2;
export const GLOOM_STARS=Object.freeze([
  {name:'八方喷涌',duration:1,cooldown:5,limit:2,range:1.5,shots:[.24,.58],travel:.24,power:1,directions:8,
    particles:72,hitParticles:8,particleSpin:7},
  {name:'幽毒回旋',duration:2.5,cooldown:9,limit:4,range:2.5,start:.36,expand:1.24,fog:[.50,.92,1.36,1.80],power:.25,
    fogLimit:2.5,poison:1.5,poisonTime:3,slow:.25,blastAt:2.27,blast:1.5,turns:2,directions:8,
    particles:144,skinParticles:9,burstParticles:34,particleSpin:8},
  {name:'悲鸣共振',duration:3,cooldown:15,limit:7,range:3,shots:[.77,1.26,1.76],travel:.38,power:1.5,
    blastAt:2.57,blast:2.5,blind:3,stun:1.5,particles:100,burstParticles:13,resonanceRate:33},
  {name:'八极毒核·深渊风暴',duration:4,cooldown:22,limit:12,range:4,rows:1,directions:8,turns:3,
    deploy:.47,reverse:2.19,storms:[.67,.95,1.24,1.53,1.82,2.12],storm:1,stormLimit:6,
    bombStart:2.58,bombGap:.125,bombRange:3.13,bomb:.5,bombLimit:4,
    blastAt:3.76,blast:2,bind:2,corrosion:.50,particles:208,burstParticles:34,funnelTurns:1.8,funnelSpin:11},
  {name:'终焉悲鸣·万物寂灭',duration:6.5,cooldown:60,rise:1,pressure:2.2,collapse:3.8,
    intakeAt:3.94,mergeAt:4.13,coreAt:4.40,hold:4.5,release:4.8,verdict:5.3,returnAt:5.5,
    directions:8,bodyTurns:3,orbitTurns:1.6,reverseTurns:.70,
    bodiesScale:6,bodyOrbit:5.92,orbitDepth:4.23,bubbles:31,particles:236,recallGrains:11,shards:240,snow:92,clouds:7,
    bubbleSpin:.44,distortionRate:11.5,coreSpin:[3.8,-4.2,3.8],dustSpin:3,ambientSpin:.28}
].map(Object.freeze));
const ready=(time,at)=>time+EPS>=at;
const clamp=t=>Math.max(0,Math.min(1,t));
export const gloomEase=t=>{const n=clamp(t);return n*n*(3-2*n);};

export function gloomPhase(age,s=GLOOM_STARS[4]){
  if(age<s.rise)return '寂灭觉醒';
  if(age<s.pressure)return '八极孢子天体';
  if(age<s.collapse)return '万物窒息 · 负压世界';
  if(age<s.mergeAt)return '八极反转 · 吸回毒雾';
  if(age<s.hold)return '八极归零 · 核心融合';
  if(age<s.release)return '绝对负压 · 静止停顿';
  if(age<s.returnAt)return '终焉悲鸣 · 绝对寂灭';
  return '万籁俱寂';
}

export function gloomSkillInfo(star){
  const s=GLOOM_STARS[star-1];
  const detail=[
    '向八方连续喷射两轮孢子，范围 1.5 格。',
    '八道毒雾回旋两圈，随后引爆。中毒与减速 25% 持续 3 秒。含中毒的毒雾上限 250%，终结毒爆 150%。',
    '三道共振各 150%，同步碎裂再造成 250%。失明 3 秒，眩晕 1.5 秒。',
    '三行内风暴 600%、八枚孢子炸弹合计 400%、负压爆炸 200%。减防 50%，束缚 2 秒。',
    '施放时锁定全场敌人，包括 Boss。演出中暂缓致命伤害，第 5.3 秒随最后一道压力波统一处决。'
  ][star-1];
  return {name:s.name,timing:`持续 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps:[detail,
    star===5?'绝对处决，无视护甲、护盾及伤害减免。':`每个目标完整承受技能最多受到 ${s.limit*100}% 基础伤害。`],
    note:'技能结束后原地恢复普通环形喷雾。'};
}

function radius(cast,target){
  return Math.hypot(xDistance(target,cast.x)/RULES.cell,laneDistance(target,cast.lane));
}
function contacts(b,cast,s){
  return b.targets(cast.attack).filter(t=>!t.invulnerable&&(s.rows===undefined?radius(cast,t)<=s.range+EPS:
    laneDistance(t,cast.lane)<=s.rows+.08&&xDistance(t,cast.x)<=s.range*RULES.cell+EPS));
}
function strike(b,cast,t,phase,ratio,limit,feedback,statuses=[]){
  const hits=cast.hits[t.id]??={};
  const amount=Math.min(limit-(hits[phase]??0),ratio,ratio*b.balance.config.directScale);
  if(amount<=EPS)return;
  hits[phase]=(hits[phase]??0)+amount;
  skillStrike(b,cast,t,cast.power*amount,{echo:false,damageMode:'fixed',feedback,statuses});
}

function waves(b,cast,s,age){
  for(const [index,at] of s.shots.entries()){
    if(!ready(age,at))break;
    if(!cast.waves[index]){
      cast.waves[index]=[];
      b.emit('gloomWave',{id:cast.source,x:cast.x,lane:cast.lane,index,star:cast.star});
    }
    const wave=cast.waves[index],reach=.34+(s.range-.34)*gloomEase((age-at)/s.travel);
    if(ready(age,at+s.travel+.022))continue;
    for(const t of contacts(b,cast,s)){
      if(wave.includes(t.id)||radius(cast,t)>reach+EPS)continue;
      wave.push(t.id);
      strike(b,cast,t,'wave',s.power,s.power*s.shots.length,'gloomWave',
        cast.star===3?[EFFECTS.blind(s.blind)]:[]);
      if(cast.star===1)b.emit('gloomSporeHit',{id:t.id,x:t.x,lane:t.lane});
      if(cast.star===3&&!cast.oscillators.includes(t.id))cast.oscillators.push(t.id);
    }
  }
}

function poisonFog(b,cast,t,s){
  const hit=cast.hits[t.id]??={};
  if(hit.poison)return;
  hit.poison=true;
  const balance=b.balance.statusDps('poison',1);
  if(balance>0&&cast.power>0)b.applyStatus(t,EFFECTS.poison(s.poisonTime,{source:cast.source,
    damagePerSecond:cast.power*s.poison/s.poisonTime/Math.max(1,balance),stack:true,echo:false,feedback:'gloomPoison'}));
  b.applyStatus(t,EFFECTS.slow(s.poisonTime,{source:cast.source,speedFactor:1-s.slow}));
}

export function gloomBombSites(cast,s=GLOOM_STARS[3]){
  return Array.from({length:s.directions},(_,index)=>{
    const angle=index/s.directions*Math.PI*2;
    const lane=Math.max(0,Math.min(RULES.lanes-1,cast.lane+Math.round(Math.sin(angle))));
    const x=clampBoardX(cast.x+Math.cos(angle)*(2.53+(index%3)*.13)*RULES.cell);
    return {index,x,lane,at:s.bombStart+index*s.bombGap};
  });
}

export function gloomActorPose(cast,age){
  const s=GLOOM_STARS[cast.star-1];
  const motion={lift:0,spin:0,swell:0,compress:0,spray:0,rock:0};
  if(cast.star===1){
    motion.compress=Math.sin(Math.PI*clamp(age/s.shots[0]));
    motion.swell=.25*gloomEase(age/s.shots[0])*(1-gloomEase((age-.70)/.30));
  }else if(cast.star===2){
    motion.spin=s.turns*gloomEase((age-s.start)/(s.blastAt-s.start));
    motion.swell=.16*(1-gloomEase((age-s.blastAt)/.23));
  }else if(cast.star===3){
    motion.compress=age<s.shots[0]?Math.sin(age/s.shots[0]*Math.PI*3)**2:0;
    motion.swell=.17*(1-gloomEase((age-s.blastAt)/.43));
  }else if(cast.star===4){
    const level=gloomEase(age/s.deploy)*(1-gloomEase((age-s.blastAt)/.24));
    motion.lift=level*.92;motion.swell=level*.40;
    motion.spin=s.turns*clamp((age-s.deploy)/(s.reverse-s.deploy));
  }else{
    const t=age>=s.hold&&age<s.release?s.hold:age;
    const back=gloomEase((age-s.returnAt)/(s.duration-s.returnAt));
    motion.lift=gloomEase((t-s.rise)/(s.pressure-s.rise))*(1-back)*1.15;
    motion.spin=s.bodyTurns*gloomEase((t-s.rise)/(s.pressure-s.rise));
    motion.compress=age<s.rise?Math.sin(t/s.rise*Math.PI*3)**2:gloomEase((t-s.collapse)/(s.hold-s.collapse))*(1-gloomEase((age-s.release)/.15))*.7;
    motion.swell=.47*gloomEase((age-s.release)/.11)*(1-gloomEase((age-s.verdict)/.46));
    motion.rock=Math.sin(back*Math.PI*4)*(.12*(1-back));
  }
  const releases=s.shots??(cast.star===2?[s.start,s.blastAt]:cast.star===4?[s.deploy,s.blastAt]:[s.rise,s.release]);
  for(const at of releases)if(age>=at)motion.spray=Math.max(motion.spray,1-clamp((age-at)/.40));
  return motion;
}

export function gloomTargetPose(mark,age){
  const s=GLOOM_STARS[4],t=Math.min(age,s.hold);
  const lift=gloomEase((t-s.pressure)/1.02);
  const headroom=.42+.58*gloomEase((mark.lane+.08)/2);
  const swell=(.91+Math.sin(t*9.1+mark.id%7)*.073+(mark.id%4)*.13)*lift*headroom;
  return {x:mark.x,lane:mark.lane,y:.075+swell,z:laneZ(mark.lane),
    roll:lift*Math.sin(t*5.7+mark.id*2.3)*.22};
}

function startRite(b,u,cast,s,targets){
  const rite={id:b.nextId++,source:u.id,team:u.team,x:u.x,lane:u.lane,direction:u.direction,
    start:b.time,end:cast.end,verdict:b.time+s.verdict,stage:0,minimumHealth:true,lockStatus:'gloomLock'};
  cast.rite=rite.id;
  b.gloomRites.push(rite);
  lockFinale(b,rite,targets,s.verdict);
  b.emit('gloomRiteStart',{id:rite.id,x:u.x,lane:u.lane});
}

function endRite(b,rite){
  if(rite.resolved||rite.cancelled)return;
  rite.cancelled=true;
  releaseFinale(b,rite);
  b.emit('gloomRiteCancel',{id:rite.id,x:rite.x,lane:rite.lane});
}

export function cancelGloomSkill(b,u){
  if(u.skill?.kind!==GLOOM_SHROOM)return;
  const rite=b.gloomRites.find(r=>r.id===u.skill.rite);
  u.skill=null;
  if(rite&&!rite.resolved){
    u.gloomReadyAt=b.time+GLOOM_STARS[4].cooldown;
    endRite(b,rite);
  }
}

export function stepGloomRites(b){
  const s=GLOOM_STARS[4];
  for(const rite of b.gloomRites){
    if(rite.cancelled||rite.resolved)continue;
    const owner=b.units.find(u=>u.id===rite.source);
    if(!owner||owner.hp<=0||owner.skill?.rite!==rite.id||!b.canAttack(owner)){
      if(owner?.skill?.rite===rite.id)cancelGloomSkill(b,owner);
      else endRite(b,rite);
      continue;
    }
    const age=b.time-rite.start,beats=[s.rise,s.pressure,s.collapse,s.hold,s.release];
    while(rite.stage<beats.length&&ready(age,beats[rite.stage])){
      b.emit('gloomRiteBeat',{id:rite.id,stage:++rite.stage,x:GLOOM_CENTER,lane:GLOOM_ROW});
      if(rite.stage===2)for(const t of b.units)if(t.finaleLock?.rite===rite.id)t.finaleLock.lifted=true;
    }
    if(!ready(b.time,rite.verdict)){anchorFinale(b,rite);continue;}
    rite.resolved=true;
    b.emit('gloomVerdict',{id:rite.id,x:GLOOM_CENTER,lane:GLOOM_ROW,
      victims:rite.targets.map(mark=>({id:mark.id,...gloomTargetPose(mark,s.verdict)}))});
    releaseFinale(b,rite,{feedback:'gloomVerdict'});
    if(b.lab?.hostId===owner.id)b.lab.respawnAt=rite.end+.48;
  }
  b.gloomRites=b.gloomRites.filter(rite=>!rite.cancelled&&rite.end+.30>b.time+EPS);
}

function gusts(b,cast,s,age){
  while(cast.index<s.fog.length&&ready(age,s.fog[cast.index])){
    const at=s.fog[cast.index++];
    const reach=s.range*(.56+.44*gloomEase((at-s.start)/(s.expand-s.start)));
    for(const t of contacts(b,cast,s)){
      if(radius(cast,t)>reach)continue;
      poisonFog(b,cast,t,s);
      strike(b,cast,t,'fog',s.power,s.fogLimit-s.poison,'gloomFog');
    }
  }
  if(!cast.blast&&ready(age,s.blastAt)){
    cast.blast=true;
    for(const t of contacts(b,cast,s)){
      poisonFog(b,cast,t,s);
      strike(b,cast,t,'blast',s.blast,s.blast,'gloomToxicBlast');
    }
    b.emit('gloomToxicBlast',{id:cast.source,x:cast.x,lane:cast.lane});
  }
}

function tempest(b,cast,s,age){
  const corrosion=EFFECTS.corrosion(s.bind,{defenseReduction:s.corrosion});
  while(cast.index<s.storms.length&&ready(age,s.storms[cast.index])){
    cast.index++;
    for(const t of contacts(b,cast,s))strike(b,cast,t,'storm',s.storm,s.stormLimit,'gloomStorm',[corrosion]);
  }
  while(cast.bombs[cast.drop]&&ready(age,cast.bombs[cast.drop].at)){
    const bomb=cast.bombs[cast.drop++];
    b.emit('gloomBomb',{id:cast.source,index:bomb.index,x:bomb.x,lane:bomb.lane});
    for(const t of contacts(b,cast,s))if(radius(bomb,t)<=s.bombRange+EPS)
      strike(b,cast,t,'bomb',s.bomb,s.bombLimit,'gloomBomb',[corrosion]);
  }
  if(!cast.blast&&ready(age,s.blastAt)){
    cast.blast=true;
    b.emit('gloomImplosion',{id:cast.source,x:cast.x,lane:cast.lane});
    for(const t of contacts(b,cast,s))strike(b,cast,t,'collapse',s.blast,s.blast,'gloomImplosion',[corrosion,EFFECTS.bind(s.bind)]);
  }
}

export function tickGloomShroom(b,u){
  const star=u.star,s=GLOOM_STARS[star-1];
  let cast=u.skill?.kind===GLOOM_SHROOM?u.skill:null;
  if(!cast){
    if(!ready(b.time,u.gloomReadyAt??0)||b.time+s.duration>b.timeLimit+EPS)return false;
    const aim={x:u.x,lane:u.lane,direction:u.direction,attack:b.attackContext(u,star===1)};
    const targets=star===5?finaleTargets(b,u,{complete:true}):contacts(b,aim,s);
    if(!targets.length)return false;
    b.beginAbility(u);
    cast=u.skill={...aim,kind:GLOOM_SHROOM,star,source:u.id,team:u.team,start:b.time,end:b.time+s.duration,
      power:b.damage(u),hits:{},index:0,waves:[],oscillators:[]};
    u.gloomReadyAt=cast.end+s.cooldown;
    u.classicActionAt=b.time;
    b.emit('classicPlantAction',{id:u.id,kind:GLOOM_SHROOM,x:u.x,lane:u.lane});
    if(star===4){cast.bombs=gloomBombSites(cast,s);cast.drop=0;}
    if(star===5)startRite(b,u,cast,s,targets);
  }
  const age=b.time-cast.start;
  if(star===1||star===3)waves(b,cast,s,age);
  if(star===2)gusts(b,cast,s,age);
  if(star===3&&!cast.blast&&ready(age,s.blastAt)){
    cast.blast=true;
    const victims=b.units.filter(t=>t.hp>0&&t.team===cast.attack.targetTeam&&cast.oscillators.includes(t.id));
    for(const t of victims)strike(b,cast,t,'glass',s.blast,s.blast,'gloomResonanceBlast',[EFFECTS.stun(s.stun)]);
    b.emit('gloomResonanceBlast',{id:u.id,x:cast.x,lane:cast.lane,victims:victims.map(t=>({id:t.id,x:t.x,lane:t.lane}))});
  }
  if(star===4)tempest(b,cast,s,age);
  if(ready(b.time,cast.end)){u.skill=null;return false;}
  return true;
}

export function configureGloomTargets(b,host){
  const cells=host.star===5?[[0,0],[1,4],[2,2],[3,5],[4,3],[5,4],[6,2],[7,6],[8,4]]:
    host.star===1?[[3,0],[3,1],[3,2],[4,0],[4,2],[5,0],[5,1],[5,2]]:
    [[2,1],[3,0],[3,1],[3,3],[4,0],[4,1],[4,4],[5,0],[5,3],[6,2]];
  for(const [index,[lane,col]] of cells.entries()){
    const kind=host.team==='zombies'?'pea':host.star===5&&index===0?'classic-dr-zomboss':index%7===3?'shield':'normal';
    const t=b.addUnit(host.team==='plants'?'zombies':'plants',kind,1,lane,host.direction===1?col:RULES.cols-1-col);
    Object.assign(t,{hp:host.damage*28,maxHp:host.damage*28,speed:0,range:0,damage:0,cooldown:99,meleeReadyAt:99,abilityId:'bite'});
  }
}
