import {RULES,cellX,laneZ} from './config.js';
import {columnAt,footprintRadius,laneDistance} from './board-occupancy.js';
import {startKnock} from './knock-motion.js';
import {EFFECTS,isAirborne} from './statuses.js';
import {anchorFinale,finaleTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {SEA_SHROOM,EPS,cellDistance,eligibleShots,launchPlantSkill,shotContacts,skillStrike} from './plant-skill-projectiles.js';

export const SEA_STARS=Object.freeze([
  {name:'水灵孢子',duration:1,cooldown:5,charge:.23,count:5,spacing:.15,power:1,range:3,speed:11.5},
  {name:'幽蓝水母',duration:4.70,cooldown:10,deploy:.70,life:4,count:3,tick:.25,dps:1.2,blast:2,
    shock:1,shockRate:.15,stun:1,radius:1.25,reach:1.85,drift:.97},
  {name:'深海高压炮',duration:3.05,cooldown:15,charge:.55,beam:2.5,tick:.25,power:1,shred:.30,shredTime:3,push:.26},
  {name:'深海巨口',duration:3.5,cooldown:22,deploy:.50,open:1,grab:1.24,bite:2.29,blast:2.67,tentacles:8,
    power:6,pressure:3,bind:3,corrosion:5,shred:.30},
  {name:'海神禁术·归墟灭世',duration:5,cooldown:60,flood:1,awake:2.2,trench:3.5,spin:.8,hold:4.4,judgment:4.7,aftermath:.95}
].map(Object.freeze));

export const SEA_CENTER=cellX((RULES.cols-1)/2);
export const SEA_LEFT=cellX(0)-RULES.cell*.5,SEA_RIGHT=cellX(RULES.cols-1)+RULES.cell*.5;
const norm=t=>Math.max(0,Math.min(1,t));
export const seaEase=t=>{const p=norm(t);return p*p*(3-2*p);};
const pc=value=>Math.round(value*100)+'%';
const ready=(time,at)=>time+EPS>=at;
const ahead=(cast,t)=>(t.x-cast.x)*cast.direction;
const inFront=(cast,t,reach)=>laneDistance(t,cast.lane)<.5&&
  (cast.attack.blindOrigin||ahead(cast,t)>=-.25-footprintRadius(t)*RULES.cell)&&
  ahead(cast,t)<=reach*RULES.cell+footprintRadius(t)*RULES.cell;

export function seaSkillInfo(star){
  const s=SEA_STARS[star-1];
  const steps=[
    ['缩盖后喷射五枚蓝色水泡孢子',`单颗 ${pc(SEA_STARS[0].power)} 基础伤害，射程 ${SEA_STARS[0].range} 格`],
    ['三只水母追踪附近单位，持续放出跳跃闪电',`每只每秒 ${pc(SEA_STARS[1].dps)} 电击伤害，末段爆炸 ${pc(SEA_STARS[1].blast)}，眩晕 1 秒`],
    ['吸入螺旋水流，沿整行喷出三重螺旋高压水柱','每 0.25 秒造成 100% 基础伤害，持续击退并使防御降低 30%'],
    ['八条触须拉拢相邻三行的目标','巨口捕食造成 600% 基础伤害，水压爆炸造成 300% 伤害并抛起幸存者','束缚 3 秒，腐蚀 5 秒'],
    ['巨浪淹没 → 远古海神升空 → 深渊聚拢 → 压缩水球','施放时锁定当前战场，演出期间保留待死亡目标',
      '第 5 秒无视护甲和护盾，同步处决所有锁定目标，包括首领。中断时正常结算暂缓的致命伤害。']
  ][star-1];
  const duration=star===2?'水母存续 4 秒':star===3?'水炮持续 2.5 秒':`演出 ${s.duration} 秒`;
  return {name:s.name,timing:`${duration} · 冷却 ${s.cooldown} 秒`,steps,note:'技能结束后恢复普通水系孢子攻击。'};
}

export function seaPhase(cast,time){
  const s=SEA_STARS[cast.star-1],age=time-cast.start;
  if(cast.star!==5)return s.name;
  if(age<s.flood)return '海洋降临';
  if(age<s.awake)return '远古海神苏醒';
  if(age<s.trench)return '万米深渊';
  if(age<s.hold)return '归墟坍缩';
  if(age<s.judgment)return '深海心跳';
  return '海神审判';
}

export function seaVisualPose(rite,mark,time){
  const s=SEA_STARS[4],age=time-rite.start;
  const lift=seaEase((age-.75)/1.36),collapse=seaEase((age-s.trench)/s.spin);
  const gather=seaEase((age-s.awake)/(s.trench-s.awake));
  const radius=(1-gather*.80)*(1-collapse*.84);
  const spin=gather*2.75+collapse*Math.PI*6;
  const dx=mark.x-SEA_CENTER,z=laneZ(mark.lane);
  const pocket=mark.id*2.39996+collapse*Math.PI*6;
  const settle=seaEase((collapse-.76)/.24);
  const columns=Math.ceil(Math.sqrt(rite.targets.length)),rows=Math.ceil(rite.targets.length/columns);
  const index=mark.visualIndex??0,slotX=index%columns,slotY=Math.floor(index/columns);
  const xOffset=(slotX-(columns-1)/2)*1.29/Math.max(1,columns-1);
  const yOffset=(slotY-(rows-1)/2)*.92/Math.max(1,rows-1);
  const orbitX=(dx*Math.cos(spin)-z*Math.sin(spin))*radius+Math.cos(pocket)*collapse*.64;
  const orbitZ=(dx*Math.sin(spin)+z*Math.cos(spin))*radius+Math.sin(pocket)*collapse*.32;
  const orbitY=.08+lift*(.77+(mark.id%5)*.155)*(1-collapse)+collapse*(.38+(mark.id%4)*.13);
  const x=SEA_CENTER+orbitX*(1-settle)+xOffset*settle;
  const depth=orbitZ*(1-settle)+yOffset*-.22*settle;
  const y=orbitY*(1-settle)+(.67+yOffset*(Math.abs(xOffset)>.4?.73:1))*settle;
  const roll=Math.sin(mark.id*2.43)*((gather*2+collapse*9)*(1-settle)+.47*settle);
  return {x,y,z:depth,scale:1-collapse*.67,roll,gather,collapse};
}

function beginRite(b,u,cast,s,targets){
  const rite={id:b.nextId++,source:u.id,team:u.team,x:u.x,lane:u.lane,direction:u.direction,
    start:b.time,end:b.time+s.duration,until:b.time+s.duration+s.aftermath,stage:0,lockStatus:'deepLock'};
  cast.rite=rite.id;
  b.seaRites.push(rite);
  lockFinale(b,rite,targets,s.duration);
  rite.targets.forEach((mark,index)=>{mark.visualIndex=index;});
  b.emit('seaRiteStart',{id:rite.id,source:u.id,x:u.x,lane:u.lane});
}

export function cancelSeaSkill(b,u){
  if(u.skill?.kind!==SEA_SHROOM)return;
  const id=u.skill.rite;
  u.skill=null;
  const rite=b.seaRites.find(item=>item.id===id&&!item.resolved&&!item.cancelled);
  if(!rite)return;
  u.seaReadyAt=b.time+SEA_STARS[4].cooldown;
  rite.cancelled=true;
  releaseFinale(b,rite);
  b.emit('seaRiteCancel',{id:rite.id,source:u.id,x:rite.x,lane:rite.lane});
}

export function stepSeaRites(b){
  const s=SEA_STARS[4];
  for(const rite of b.seaRites){
    if(rite.resolved||rite.cancelled)continue;
    const owner=b.units.find(t=>t.id===rite.source);
    if(!owner||owner.hp<=0||owner.skill?.rite!==rite.id||!b.canAttack(owner)){
      if(owner?.skill?.rite===rite.id)cancelSeaSkill(b,owner);
      else{
        rite.cancelled=true;
        releaseFinale(b,rite);
        b.emit('seaRiteCancel',{id:rite.id,source:rite.source,x:rite.x,lane:rite.lane});
      }
      continue;
    }
    const age=b.time-rite.start;
    const beats=[s.flood,s.awake,s.trench,s.hold,s.judgment];
    while(rite.stage<beats.length&&ready(age,beats[rite.stage])){
      rite.stage++;
      b.emit('seaRiteBeat',{id:rite.id,stage:rite.stage,x:SEA_CENTER,lane:(RULES.lanes-1)/2});
    }
    if(!ready(b.time,rite.end)){
      anchorFinale(b,rite);
      continue;
    }
    rite.resolved=true;
    owner.skill=null;
    b.emit('seaRiteVerdict',{id:rite.id,source:rite.source,x:SEA_CENTER,lane:(RULES.lanes-1)/2,
      victims:rite.targets.map(mark=>({id:mark.id,...seaVisualPose(rite,mark,rite.end)}))});
    releaseFinale(b,rite,{feedback:'seaVerdict'});
    if(b.lab?.hostId===owner.id)b.lab.respawnAt=b.time+1.1;
  }
  b.seaRites=b.seaRites.filter(rite=>!rite.cancelled&&rite.until>b.time+EPS);
}

function nearest(targets,x,lane,radius=Infinity){
  return targets.filter(t=>!t.invulnerable&&cellDistance(x,lane,t)<=radius+footprintRadius(t))
    .sort((a,b)=>cellDistance(x,lane,a)-cellDistance(x,lane,b)||a.id-b.id);
}

function launchJellies(b,cast,s){
  for(let i=0;i<s.count;i++){
    const lane=Math.max(0,Math.min(RULES.lanes-1,cast.lane+(i-1)*.72));
    const x=Math.max(SEA_LEFT+.28,Math.min(SEA_RIGHT-.28,cast.x+cast.direction*(.75+i*.38)));
    const start=b.time+i*.11;
    b.plantFields.push({...cast,type:'seaJelly',id:b.nextId++,x,lane,start,fromX:cast.x,fromLane:cast.lane,
      wake:cast.start+s.deploy,end:cast.start+s.deploy+s.life,next:cast.start+s.deploy+s.tick});
  }
}

export function stepSeaJellies(b,dt){
  const s=SEA_STARS[1];
  for(const jelly of b.plantFields){
    if(jelly.type!=='seaJelly'||!ready(b.time,jelly.wake))continue;
    const targets=b.targets(jelly.attack);
    const victim=nearest(targets,jelly.x,jelly.lane,6)[0];
    if(victim){
      const distance=cellDistance(jelly.x,jelly.lane,victim);
      const p=distance>EPS?Math.min(1,s.drift*dt/distance):0;
      jelly.x+=(victim.x-jelly.x)*p;jelly.lane+=(victim.lane-jelly.lane)*p;
    }
    while(ready(b.time,jelly.next)&&jelly.next<=jelly.end+EPS){
      const struck=nearest(targets,jelly.x,jelly.lane,s.reach).slice(0,3);
      if(struck.length){
        b.emit('seaZap',{id:jelly.id,x:jelly.x,lane:jelly.lane,targets:struck.map(t=>({x:t.x,lane:t.lane}))});
        for(const t of struck){
          skillStrike(b,jelly,t,jelly.power*s.dps*s.tick,{feedback:'seaZap',status:EFFECTS.shock(s.shock,{attackRate:s.shockRate})});
        }
      }
      jelly.next+=s.tick;
    }
    if(ready(b.time,jelly.end)){
      b.emit('seaJellyBlast',{id:jelly.id,x:jelly.x,lane:jelly.lane});
      for(const t of nearest(targets,jelly.x,jelly.lane,s.radius)){
        skillStrike(b,jelly,t,jelly.power*s.blast,{feedback:'seaJellyBlast',
          statuses:[EFFECTS.shock(s.shock,{attackRate:s.shockRate}),EFFECTS.stun(s.stun)]});
      }
    }
  }
}

function slide(b,u,t,x,lane,kind,duration,airborne=false){
  if(t.finaleLock||t.knockFlight||t.chargeHeldBy||t.grabbedBy||t.vineSwallow)return;
  const r=footprintRadius(t);
  x=Math.max(cellX(r),Math.min(cellX(RULES.cols-1-r),x));
  lane=Math.max(r,Math.min(RULES.lanes-1-r,lane));
  startKnock(b,u,t,{x,col:columnAt(x),lane},{kind,duration,airborne,keepExactLanding:true});
}

function pressure(b,u,cast,s){
  for(const t of b.targets(cast.attack)){
    if(!inFront(cast,t,RULES.cols))continue;
    skillStrike(b,cast,t,cast.power*s.power,{feedback:'seaPressure',
      status:EFFECTS.corrosion(s.shredTime,{defenseReduction:s.shred})});
    if(t.hp>0&&!t.invulnerable&&ahead(cast,t)<Math.abs((cast.direction===1?cellX(6):cellX(0))-cast.x)-.04){
      slide(b,u,t,t.x+cast.direction*RULES.cell*s.push,t.lane,'seaPressureSlide',s.tick*.85);
    }
  }
}

function mawTargets(b,cast,s){
  return nearest(b.targets(cast.attack).filter(t=>laneDistance(t,cast.lane)<=1.15),cast.vortexX,cast.lane).slice(0,s.tentacles);
}

function stepMaw(b,u,cast,s,age){
  if(!cast.grabbed&&ready(age,s.grab)){
    cast.grabbed=mawTargets(b,cast,s).map(t=>t.id);
    for(const [i,id] of cast.grabbed.entries()){
      const t=b.units.find(target=>target.id===id);
      b.applyStatus(t,EFFECTS.bind(s.bind,{source:u.id}));
      const x=cast.vortexX+Math.cos(i*2.399)*(.44+i*.058);
      slide(b,u,t,x,cast.lane,'seaMawPull',s.bite-s.grab-.08);
    }
    b.emit('seaMawGrab',{id:u.id,x:cast.vortexX,lane:cast.lane});
  }
  if(!cast.bitten&&ready(age,s.bite)){
    cast.bitten=true;
    for(const id of cast.grabbed){
      const target=b.units.find(t=>t.id===id&&t.hp>0);
      if(target)skillStrike(b,cast,target,cast.power*s.power,{feedback:'seaMawBite',
        status:EFFECTS.corrosion(s.corrosion,{defenseReduction:s.shred})});
    }
    b.emit('seaMawBite',{id:u.id,x:cast.vortexX,lane:cast.lane});
  }
  if(!cast.blast&&ready(age,s.blast)){
    cast.blast=true;
    for(const t of b.targets(cast.attack)){
      if(t.invulnerable||laneDistance(t,cast.lane)>1.15)continue;
      skillStrike(b,cast,t,cast.power*s.pressure,{feedback:'seaMawBlast',statuses:[
        EFFECTS.bind(s.bind),EFFECTS.corrosion(s.corrosion,{defenseReduction:s.shred})]});
      if(t.hp>0)slide(b,u,t,t.x,t.lane,'seaMawLift',.62,true);
    }
    b.emit('seaMawBlast',{id:u.id,x:cast.vortexX,lane:cast.lane});
  }
}

export function tickSeaShroom(b,u){
  let cast=u.skill?.kind===SEA_SHROOM?u.skill:null;
  const star=u.star,s=SEA_STARS[star-1];
  if(!cast){
    if(!ready(b.time,u.seaReadyAt??0)||b.time+s.duration>b.timeLimit+EPS)return false;
    const attack=b.attackContext(u),origin={x:u.x,lane:u.lane,direction:u.direction,attack};
    const targets=star===5?finaleTargets(b,u):b.targets(attack);
    if(!targets.some(t=>star===5||star===1&&inFront(origin,t,s.range)||star===2&&cellDistance(u.x,u.lane,t)<=6||
      star===3&&inFront(origin,t,RULES.cols)||star===4&&laneDistance(t,u.lane)<=1.15))return false;
    b.beginAbility(u);
    cast=u.skill={...origin,kind:SEA_SHROOM,star,source:u.id,team:u.team,start:b.time,end:b.time+s.duration,
      power:b.damage(u),index:0,release:-1,vortexX:Math.max(cellX(1),Math.min(cellX(5),u.x+u.direction*RULES.cell*2))};
    u.seaReadyAt=cast.end+s.cooldown;
    if(star===5)beginRite(b,u,cast,s,targets);
  }
  const age=b.time-cast.start;
  if(star===1){
    while(cast.index<s.count&&ready(age,s.charge+cast.index*s.spacing)){
      cast.index++;
      cast.release=u.classicActionAt=b.time;
      launchPlantSkill(b,cast,SEA_SHROOM,'seaBubble',{damage:cast.power*s.power,speed:s.speed,range:s.range,hitIds:null});
      b.emit('plantSkillMuzzle',{id:u.id,x:u.x,lane:u.lane,kind:SEA_SHROOM,direction:u.direction,color:0x9eeeff});
    }
  }else if(star===2&&!cast.index){
    cast.index=1;cast.release=u.classicActionAt=b.time;
    launchJellies(b,cast,s);
  }else if(star===3){
    while(cast.index*s.tick<s.beam-EPS&&ready(age,s.charge+cast.index*s.tick)){
      if(cast.index===0){cast.release=u.classicActionAt=b.time;b.emit('seaPressureFire',{id:u.id,x:u.x,lane:u.lane});}
      pressure(b,u,cast,s);
      cast.index++;
    }
    if(ready(b.time,cast.end))b.emit('seaPressureEnd',{id:u.id,x:cast.direction===1?SEA_RIGHT:SEA_LEFT,lane:cast.lane});
  }else if(star===4)stepMaw(b,u,cast,s,age);
  if(star<5&&ready(b.time,cast.end)){u.skill=null;return false;}
  return true;
}

export function stepSeaShot(b,s,dt){
  const elapsed=Math.min(dt,b.time-s.lastAt);
  if(elapsed<=EPS)return;
  s.lastAt=b.time;s.t+=elapsed;
  const x=s.x,max=s.range*RULES.cell;
  s.x+=s.direction*Math.min(s.speed*elapsed,Math.max(0,max-Math.abs(s.x-s.startX)));
  const target=shotContacts(s,eligibleShots(b,s),x,s.z,.31)[0];
  if(target){
    skillStrike(b,s,target,s.damage,{feedback:'seaBubble'});
    b.emit('seaBubblePop',{id:target.id,x:target.x,lane:target.lane});
    s.done=true;
  }
  if(Math.abs(s.x-s.startX)>=max-EPS)s.done=true;
}

export function configureSeaTargets(b,host){
  const team=host.team==='plants'?'zombies':'plants';
  const cells=host.star===1?[[4,2],[4,3],[4,4]]:host.star===3?[[4,2],[4,3],[4,5],[4,6]]:
    host.star===5?[[0,6],[1,2],[2,5],[3,3],[4,4],[5,5],[6,3],[7,5],[8,4]]:
    [[3,2],[3,4],[3,5],[4,3],[4,5],[5,2],[5,3],[5,5]];
  for(const [i,[lane,col]] of cells.entries()){
    const kind=team==='plants'?'pea':host.star===5&&i===0?'classic-dr-zomboss':i%3===1?'shield':'normal';
    const target=b.addUnit(team,kind,1,lane,host.direction===1?col:RULES.cols-1-col);
    target.speed=0;target.damage=0;target.range=0;target.cooldown=90;
    target.hp=target.maxHp=host.damage*(host.star===5&&i===0?1000:18);
  }
}
