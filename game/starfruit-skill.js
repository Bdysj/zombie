import {RULES,cellX,laneZ} from './config.js';
import {footprintRadius,laneDistance,radialContactDistance} from './board-occupancy.js';
import {anchorFinale,finaleTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {STARFRUIT,EPS,cellDistance,eligibleShots,launchPlantSkill,shotContacts,skillStrike} from './plant-skill-projectiles.js';
import {EFFECTS} from './statuses.js';

const TAU=2*Math.PI;
const slope=RULES.laneGap/RULES.cell;
export const STAR_DIRECTIONS=Object.freeze([[-1,0],[0,-1],[0,1],[1,-slope],[1,slope]]);
export const STAR_CENTER=cellX((RULES.cols-1)/2);
export const STAR_ROW=(RULES.lanes-1)/2;
export const STAR_STARS=Object.freeze([
  {name:'五星散射',duration:1,cooldown:5,limit:2,charge:.27,rounds:2,spacing:.31,power:1,speed:14,
    turns:1,shotSpin:19,contact:.32,trail:6,fragments:11},
  {name:'回旋星刃',duration:2,cooldown:8,limit:4,turns:2,radius:3,out:1.67,power:1,contact:.155,
    corrosion:.20,statusTime:3,bladeSpin:13,trail:12,dust:100},
  {name:'星辰陨落',duration:2.5,cooldown:12,limit:7,release:.36,count:12,first:1.05,spacing:.119,radius:1.30,
    power:1.5,burnPower:1,burn:3,stun:1,meteorSpin:7.8,trail:8,dust:30},
  {name:'五芒星·星轨绞杀',duration:3.5,cooldown:20,limit:12,lift:1,deploy:1.38,fold:3,blastAt:3.39,
    turns:2,bodyTurns:2,nodeSpin:7.6,radius:7.03,centerRadius:1.57,scanLimit:8,sweep:1,blast:4,interval:.20,width:.40,
    corrosion:.40,bind:2,dust:140},
  {name:'星神降临·诸天星陨',duration:6,cooldown:60,limit:20,nebula:1,birth:2,collapse:3.5,hold:4.5,
    blastAt:4.8,verdict:5.2,returnAt:5.5,bodyTurns:3,orbitTurns:2,galaxySpin:1.45,meteorSpin:4.7,
    radius:5.02,sunScale:5,stormRadius:7.2,shockRadius:7.3,meteors:218,afterDust:190,orbitDust:125,shards:13}
].map(Object.freeze));

export const starEase=t=>{const n=Math.max(0,Math.min(1,t));return n*n*(3-2*n);};
const reached=(a,b)=>a+EPS>=b;
const percent=n=>Math.round(n*100)+'%';
const inBoard=t=>t.x>=RULES.defenseX&&t.x<=RULES.spawnX&&t.lane>=-.5&&t.lane<RULES.lanes-.5;

export function starSkillInfo(star){
  const s=STAR_STARS[star-1];
  const detail=[
    '蓄力旋转一周，沿原有五个方向各发射两轮强化星弹。',
    '五颗星刃顺时针转两圈，扩至三格后收回。命中腐蚀，防御降低 20%，持续 3 秒。',
    '十二颗陨星轰炸相邻三行。命中眩晕 1 秒并灼烧 3 秒，灼烧计入技能伤害上限。',
    '五芒星两圈扫射最高 800%，终结爆炸 400%。命中使防御降低 40%，束缚 2 秒。',
    '锁定施放时在场的敌人，包括 Boss。第 5.2 秒统一处决，第 6 秒归位。演出被打断时结算已暂缓的致命伤害。'
  ][star-1];
  return {name:s.name,timing:`持续 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,
    steps:[detail,star===5?`绝对处决，理论伤害下限 ${percent(s.limit)} 基础攻击力。`:
      `每个目标每轮最高 ${percent(s.limit)} 基础攻击力伤害。`],note:'技能结束后原地恢复普通五向射击。'};
}

export function starPhase(age,s){
  if(age<s.nebula)return '星空降临';
  if(age<s.birth)return '五颗恒星诞生';
  if(age<s.collapse)return '星河倒悬';
  if(age<s.hold)return '五相归一 · 超新星坍缩';
  if(age<s.blastAt)return '星神审判前 · 心跳停顿';
  if(age<s.returnAt)return '诸天星陨 · 绝对审判';
  return '星神归位';
}

export function starOrbit(cast,index,age,s=STAR_STARS[1]){
  const radius=s.radius*(age<s.out?starEase(age/(s.out*.88)):1-starEase((age-s.out)/(s.duration-s.out)));
  const angle=-TAU*s.turns*age/s.duration+index*TAU/5;
  return {x:cast.x+Math.cos(angle)*radius*RULES.cell,z:laneZ(cast.lane)+Math.sin(angle)*radius*RULES.laneGap,angle};
}

export function starArray(index,age,s=STAR_STARS[3]){
  const form=starEase((age-s.lift)/(s.deploy-s.lift));
  const rotate=Math.max(0,Math.min(1,(age-s.deploy)/(s.fold-s.deploy)));
  const collapse=starEase((age-s.fold)/(s.blastAt-s.fold));
  const a=-Math.PI*.5+index*TAU/5-rotate*TAU*s.turns+collapse*.84;
  const r=s.radius*form*(1-collapse);
  return {x:STAR_CENTER+Math.cos(a)*r,z:Math.sin(a)*r*.82,y:.85+form*.68-collapse*.52,angle:a};
}

export function starVisualPose(rite,mark,time){
  const s=STAR_STARS[4],age=time-rite.start;
  const lift=starEase((age-s.birth)/(s.collapse-s.birth));
  const roll=(mark.id%3===1?.54:1.36)*lift;
  const pre=starEase((age-s.collapse)/(s.hold-s.collapse));
  return {x:mark.x,y:.08+lift*(.77+(mark.id%6)*.17)+pre*.29,z:laneZ(mark.lane),scale:1,
    roll:Math.sin(mark.id*2.4+Math.min(age,s.hold)*2.9)*roll};
}

function spend(b,cast,t,limit,power,options={}){
  const hit=cast.hits[t.id]??= {direct:0};
  const charged=Math.min(limit-hit.direct,power*b.balance.config.directScale);
  if(charged<=EPS)return false;
  hit.direct+=charged;
  skillStrike(b,cast,t,cast.power*charged,{echo:false,damageMode:'fixed',...options});
  return true;
}

function releaseStars(b,cast,s){
  for(const [axis,[dx,dz]] of STAR_DIRECTIONS.entries()){
    const speed=s.speed/Math.hypot(dx,dz)*cast.direction;
    launchPlantSkill(b,cast,STARFRUIT,'starScatter',{
      vx:dx*speed,vz:dz*speed,axis,round:cast.index,hits:cast.hits,power:cast.power
    });
  }
  b.emit('starScatter',{id:cast.source,x:cast.x,lane:cast.lane,round:cast.index});
}

export function stepStarShot(b,shot,dt){
  const elapsed=Math.min(dt,b.time-shot.lastAt);
  if(elapsed<=EPS)return;
  shot.lastAt=b.time;shot.t+=elapsed;
  const x=shot.x,z=shot.z;
  shot.x+=shot.vx*elapsed;shot.z+=shot.vz*elapsed;
  const s=STAR_STARS[0];
  for(const target of shotContacts(shot,eligibleShots(b,shot),x,z,s.contact)){
    if(spend(b,shot,target,s.limit,s.power,{feedback:'starScatter'})){
      b.emit('starHit',{id:target.id,x:target.x,lane:target.lane,star:1});
    }
    shot.done=true;break;
  }
  if(shot.t>1.1||Math.abs(shot.x)>7.5||Math.abs(shot.z)>6.0)shot.done=true;
}

function sweepBlades(b,cast,s,age){
  const last=cast.last??0,targets=b.targets(cast.attack).filter(t=>!t.invulnerable);
  const widths=.34+RULES.cell*.12;
  for(let i=0;i<5;i++){
    const a=starOrbit(cast,i,last,s),c=starOrbit(cast,i,age,s);
    for(const t of targets){
      const entry=cast.hits[t.id]??={direct:0};
      if(b.time+EPS<(entry.contact??0)||
        radialContactDistance(t,a.x,a.z,c.x-a.x,c.z-a.z,widths)===Infinity)continue;
      if(spend(b,cast,t,s.limit,s.power,{feedback:'starBlade',
        status:EFFECTS.corrosion(s.statusTime,{defenseReduction:s.corrosion})})){
        entry.contact=b.time+s.contact;
        b.emit('starHit',{id:t.id,x:t.x,lane:t.lane,star:2});
      }
    }
  }
  cast.last=age;
}

function meteorSites(cast,s,targets){
  const rows=targets.filter(t=>laneDistance(t,cast.lane)<=1.12).sort((a,c)=>a.id-c.id);
  return Array.from({length:s.count},(_,index)=>{
    const target=rows[index%rows.length],angle=index*2.39996;
    const x=Math.max(cellX(0),Math.min(cellX(RULES.cols-1),target.x+Math.cos(angle)*(.12+index%3*.14)));
    const lane=Math.max(0,Math.min(RULES.lanes-1,target.lane+Math.sin(angle)*.34));
    return {index,x,lane,at:s.first+index*s.spacing,side:index%2===0?1:-1};
  });
}

function meteorImpact(b,cast,s,site){
  b.emit('starMeteorLand',{id:cast.source,index:site.index,x:site.x,lane:site.lane});
  const dps=cast.power*s.burnPower/s.burn;
  const scaled=b.balance.statusDps('burn',dps);
  const raw=scaled>dps?dps*dps/scaled:dps;
  for(const t of b.targets(cast.attack)){
    if(t.invulnerable||laneDistance(t,cast.lane)>1.12||cellDistance(site.x,site.lane,t)>s.radius+footprintRadius(t))continue;
    const hit=cast.hits[t.id]??={direct:0};
    if(!hit.burn){
      hit.burn=true;
      b.applyStatus(t,EFFECTS.burn(s.burn,{source:cast.source,damagePerSecond:raw,feedback:'starBurn',echo:false,stack:true}));
    }
    b.applyStatus(t,EFFECTS.stun(s.stun));
    spend(b,cast,t,s.limit-s.burnPower,s.power,{feedback:'starMeteor'});
  }
}

function scanArray(b,cast,s,age){
  const targets=b.targets(cast.attack).filter(t=>inBoard(t)&&!t.invulnerable);
  const start=Math.max(s.deploy,age-s.interval);
  const end=Math.min(age,s.fold);
  const slices=8;
  for(const t of targets){
    let hit=cellDistance(STAR_CENTER,STAR_ROW,t)<=s.centerRadius+footprintRadius(t);
    for(let j=0;j<=slices&&!hit;j++){
      const time=start+(end-start)*j/slices;
      for(let i=0;i<5;i++){
        const a=starArray(i,time,s),c=starArray((i+2)%5,time,s);
        if(radialContactDistance(t,a.x,a.z,c.x-a.x,c.z-a.z,s.width)!==Infinity){hit=true;break;}
      }
    }
    if(hit&&spend(b,cast,t,s.scanLimit,s.sweep,{feedback:'starSweep',
      status:EFFECTS.corrosion(s.bind,{defenseReduction:s.corrosion})})){
      b.emit('starHit',{id:t.id,x:t.x,lane:t.lane,star:4});
    }
  }
}

function beginFinale(b,u,cast,s,targets){
  const rite={id:b.nextId++,source:u.id,team:u.team,x:u.x,lane:u.lane,direction:u.direction,power:cast.power,
    start:b.time,verdict:b.time+s.verdict,end:cast.end,stage:0,lockStatus:'starLock'};
  b.starRites.push(rite);cast.rite=rite.id;
  lockFinale(b,rite,targets,s.verdict);
  b.emit('starRiteStart',{id:rite.id,x:u.x,lane:u.lane});
}

function cancelRite(b,rite){
  if(rite.resolved||rite.cancelled)return;
  rite.cancelled=true;
  releaseFinale(b,rite);
  b.emit('starRiteCancel',{id:rite.id,x:rite.x,lane:rite.lane});
}

export function cancelStarSkill(b,u){
  if(u.skill?.kind!==STARFRUIT)return;
  const rite=b.starRites.find(r=>r.id===u.skill.rite);
  u.skill=null;
  if(rite&&!rite.resolved){
    u.starReadyAt=b.time+STAR_STARS[4].cooldown;
    cancelRite(b,rite);
  }
}

export function stepStarRites(b){
  const s=STAR_STARS[4];
  for(const rite of b.starRites){
    if(rite.cancelled||rite.resolved)continue;
    const owner=b.units.find(u=>u.id===rite.source);
    if(!owner||owner.hp<=0||owner.skill?.rite!==rite.id||!b.canAttack(owner)){
      if(owner?.skill?.rite===rite.id)cancelStarSkill(b,owner);
      else cancelRite(b,rite);
      continue;
    }
    const age=b.time-rite.start,beats=[s.nebula,s.birth,s.collapse,s.hold,s.blastAt];
    while(rite.stage<beats.length&&reached(age,beats[rite.stage])){
      b.emit('starRiteBeat',{id:rite.id,stage:++rite.stage,x:STAR_CENTER,lane:STAR_ROW});
      if(rite.stage===2)for(const t of b.units){
        if(t.finaleLock?.rite===rite.id)t.finaleLock.lifted=true;
      }
    }
    if(!reached(b.time,rite.verdict)){anchorFinale(b,rite);continue;}
    rite.resolved=true;
    const floor=Math.max(0,rite.power*s.limit);
    b.emit('starVerdict',{id:rite.id,source:rite.source,x:STAR_CENTER,lane:STAR_ROW,theoreticalDamage:floor,
      victims:rite.targets.map(mark=>({id:mark.id,...starVisualPose(rite,mark,rite.start+s.hold)}))});
    releaseFinale(b,rite,{feedback:'starVerdict',floor});
    if(b.lab?.hostId===owner.id)b.lab.respawnAt=rite.end+.48;
  }
  b.starRites=b.starRites.filter(rite=>!rite.cancelled&&rite.end+.35>b.time+EPS);
}

export function tickStarfruit(b,u){
  const star=u.star,s=STAR_STARS[star-1];
  let cast=u.skill?.kind===STARFRUIT?u.skill:null;
  if(!cast){
    if(!reached(b.time,u.starReadyAt??0)||b.time+s.duration>b.timeLimit+EPS)return false;
    const attack=b.attackContext(u),targets=star===5?finaleTargets(b,u):b.targets(attack);
    if(!targets.some(t=>star===3?laneDistance(t,u.lane)<=1.12:
      star===2?cellDistance(u.x,u.lane,t)<=s.radius+.52+footprintRadius(t):inBoard(t)))return false;
    b.beginAbility(u);
    cast=u.skill={kind:STARFRUIT,star,start:b.time,end:b.time+s.duration,x:u.x,lane:u.lane,
      direction:u.direction,source:u.id,team:u.team,attack,power:b.damage(u),hits:{},index:0};
    u.starReadyAt=cast.end+s.cooldown;
    if(star===3)cast.meteors=meteorSites(cast,s,targets);
    if(star===5)beginFinale(b,u,cast,s,targets);
  }
  const age=Math.max(0,Math.min(s.duration,b.time-cast.start));
  if(star===1){
    while(cast.index<s.rounds&&reached(age,s.charge+cast.index*s.spacing)){
      u.classicActionAt=b.time;
      releaseStars(b,cast,s);cast.index++;
    }
  }else if(star===2)sweepBlades(b,cast,s,age);
  else if(star===3){
    if(!cast.raised&&reached(age,s.release)){
      cast.raised=true;u.classicActionAt=b.time;
      b.emit('starMeteorLaunch',{id:u.id,x:u.x,lane:u.lane});
    }
    while(cast.meteors[cast.index]&&reached(age,cast.meteors[cast.index].at))meteorImpact(b,cast,s,cast.meteors[cast.index++]);
  }else if(star===4){
    while(s.deploy+(cast.index+1)*s.interval<s.fold+EPS&&reached(age,s.deploy+(cast.index+1)*s.interval)){
      scanArray(b,cast,s,s.deploy+(++cast.index)*s.interval);
    }
    if(!cast.blast&&reached(age,s.blastAt)){
      cast.blast=true;
      b.emit('starArrayBlast',{id:u.id,x:STAR_CENTER,lane:STAR_ROW});
      for(const t of b.targets(cast.attack)){
        const cap=Math.min(s.limit,(cast.hits[t.id]?.direct??0)+s.blast);
        if(inBoard(t)&&!t.invulnerable)spend(b,cast,t,cap,s.blast,{feedback:'starArrayBlast',
          statuses:[EFFECTS.bind(s.bind),EFFECTS.corrosion(s.bind,{defenseReduction:s.corrosion})]});
      }
    }
  }
  if(reached(b.time,cast.end)&&(star!==5||b.starRites.some(r=>r.id===cast.rite&&r.resolved))){
    u.skill=null;return false;
  }
  return true;
}

export function configureStarTargets(b,host){
  const team=host.team==='plants'?'zombies':'plants';
  const cells=host.star===1?[[4,0],[3,1],[5,1],[3,2],[5,2]]:
    host.star===3?[[3,3],[3,5],[4,2],[4,4],[5,3],[5,5]]:
    [[0,6],[2,2],[3,3],[4,2],[4,4],[5,2],[5,5],[6,2],[8,5]];
  for(const [i,[lane,col]] of cells.entries()){
    const kind=team==='plants'?'pea':host.star===5&&i===0?'classic-dr-zomboss':i%4===1?'shield':'normal';
    const t=b.addUnit(team,kind,1,lane,host.direction===1?col:RULES.cols-1-col);
    t.hp=t.maxHp=host.damage*(host.star===5&&i===0?1000:18);
    t.speed=0;t.range=0;t.damage=0;t.cooldown=99;t.abilityId='bite';
  }
}
