import {RULES,cellX,laneZ} from './config.js';
import {columnAt,footprintRadius,freeBoardCell,laneDistance,setCell} from './board-occupancy.js';
import {startKnock} from './knock-motion.js';
import {EFFECTS,isAirborne} from './statuses.js';
import {SPLIT_PEA,EPS,cellDistance,eligibleShots,launchPlantSkill,shotContacts,skillStrike,trackShot} from './plant-skill-projectiles.js';

export const SPLIT_STARS=Object.freeze([
  {name:'双向连射',duration:1,cooldown:5,charge:.21,front:3,rear:6,power:1.2,speed:14,spacing:.137},
  {name:'折返弹幕',duration:2,cooldown:8,charge:.34,power:1.5,returnPower:2,speed:10,returnSpeed:19,knock:.5},
  {name:'背袭陷阱',duration:1.22,cooldown:12,charge:.30,spacing:.22,flight:.42,mines:3,life:15,power:2.5,track:1.5,bind:2},
  {name:'双头旋风炮',duration:3,cooldown:18,tick:.25,turns:3,radius:3,power:.5,finale:2.5,corrosion:.25,statusTime:4},
  {name:'双生裂界·湮灭夹击',duration:5,cooldown:30,charge:.65,flight:.70,gunCharge:.8,beam:1.5,tick:.25,collapse:.52,
    meetingLead:.18,coreHold:.30,power:.8,finale:6,piercing:.5,stun:2,pull:.63,pullTime:.22}
].map(Object.freeze));

const COLORS={front:0xc8ff64,rear:0x94f85a,return:0xffd36c};
const pct=n=>Math.round(n*100)+'%';
const boards=Array.from({length:RULES.cols*RULES.lanes},(_,i)=>({col:i%RULES.cols,lane:Math.floor(i/RULES.cols)}));
export const splitEdge=direction=>cellX(direction>0?RULES.cols-1:0)+direction*RULES.cell*.5;
export const SPLIT_CENTER=(splitEdge(-1)+splitEdge(1))*.5;
export const splitBeamStart=s=>s.charge+s.flight+s.gunCharge;
export const splitBeamMeeting=s=>splitBeamStart(s)+s.beam-s.meetingLead;
export const splitFinaleAt=s=>splitBeamStart(s)+s.beam+s.collapse;
export const splitCoreHoldAt=s=>splitFinaleAt(s)-s.coreHold;
export const splitBeamFront=(elapsed,s,dir)=>splitEdge(dir)+(SPLIT_CENTER-splitEdge(dir))*
  Math.min(1,Math.max(0,elapsed/(s.beam-s.meetingLead)));

export function splitSkillInfo(star){
  const s=SPLIT_STARS[star-1],steps=[
    s=>[`前头连发 ${s.front} 颗，后头连发 ${s.rear} 颗`,`每颗造成 ${pct(s.power)} 基础攻击力伤害`],
    s=>[`去程贯穿伤害 ${pct(s.power)}，到棋盘边缘后转为金色并加速折返`,`回程伤害 ${pct(s.returnPower)}，命中击退 ${s.knock} 格`],
    s=>[`身后埋下 ${s.mines} 颗地雷，存在 ${s.life} 秒`,`踩雷造成 ${pct(s.power)} 伤害并束缚 ${s.bind} 秒，前头追击造成 ${pct(s.track)} 伤害`],
    s=>[`双头旋转 ${s.turns} 周，${s.radius} 格内每 ${s.tick} 秒受到 ${pct(s.power)} 伤害`,`终结冲击波 ${pct(s.finale)} 伤害，腐蚀使防御降低 ${pct(s.corrosion)}，持续 ${s.statusTime} 秒`],
    s=>[`金紫巨炮在两端蓄力 ${s.gunCharge} 秒，本行夹击 ${s.beam} 秒并聚拢目标`,`光束每 ${s.tick} 秒造成 ${pct(s.power)} 伤害，对撞后凝成黑金球，停顿 ${s.coreHold} 秒后爆炸`,`爆炸覆盖三行，造成 ${pct(s.finale)} 伤害并眩晕 ${s.stun} 秒，无视 ${pct(s.piercing)} 防御力`]
  ][star-1](s);
  return {name:s.name,timing:`持续 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps,note:'技能间歇恢复前后双向普攻。'};
}

function knock(b,caster,target,x){
  if(Math.abs(x-target.x)<=EPS||target.knockFlight||target.chargeHeldBy)return;
  const radius=footprintRadius(target);
  const clamped=Math.max(cellX(radius),Math.min(cellX(RULES.cols-1-radius),x));
  const cell={x:clamped,col:columnAt(clamped),lane:Math.round(target.lane)};
  if(freeBoardCell(b,target,cell))startKnock(b,caster,target,cell,{kind:'splitPush',duration:.18,airborne:false});
}

function pushTowardCenter(b,caster,target,s,side){
  if(target.knockFlight||target.chargeHeldBy||target.grabbedBy||target.vineSwallow||isAirborne(target,b.time))return;
  const radius=footprintRadius(target);
  const distance=(target.x-SPLIT_CENTER)*side;
  let travel=Math.min(distance,RULES.cell*s.pull);
  if(travel<=EPS)return;
  for(const other of b.units){
    if(other===target||other.hp<=0||laneDistance(other,target.lane)>radius+.45||isAirborne(other,b.time))continue;
    const gap=(target.x-other.x)*side;
    if(gap<=0)continue;
    const flight=other.knockFlight;
    const front=flight?.kind==='splitBeamPush'?flight.toX:other.x;
    const clearance=.42+(radius+footprintRadius(other))*RULES.cell;
    travel=Math.min(travel,(target.x-front)*side-clearance);
  }
  if(travel<=.035)return;
  const x=target.x-side*travel;
  // The slide already reserves physical space, so reaching the same tile does not snap it back.
  startKnock(b,caster,target,{x,col:columnAt(x),lane:target.lane},
    {kind:'splitBeamPush',duration:s.pullTime,airborne:false,keepExactLanding:true});
}

function shot(b,u,cast,s,head,style){
  cast.releases[head===1?0:1]=b.time;
  u.classicActionAt=b.time;
  const direction=cast.direction*head,color=head===1?COLORS.front:COLORS.rear;
  launchPlantSkill(b,cast,SPLIT_PEA,style,{direction,head,color,speed:s.speed,damage:cast.power*s.power});
  b.emit('plantSkillMuzzle',{id:u.id,x:cast.x,lane:cast.lane,kind:SPLIT_PEA,direction,color});
}

function trapCells(u){
  const col=columnAt(u.x);
  return boards.filter(cell=>Math.abs(cell.lane-u.lane)<=2&&
    ((col-cell.col)*u.direction>0||cell.col===col))
    .sort((a,c)=>Number(a.col===col)-Number(c.col===col)||
      (Math.abs(a.col-col)+Math.abs(a.lane-u.lane)*5)-(Math.abs(c.col-col)+Math.abs(c.lane-u.lane)*5));
}

function layTrap(b,u,cast,s,i){
  const cell=cast.cells[i];
  if(!cell)return;
  cast.releases[1]=b.time;
  u.classicActionAt=b.time;
  b.plantFields.push({id:b.nextId++,type:'splitTrap',source:u.id,team:u.team,attack:cast.attack,power:cast.power,
    direction:cast.direction,lane:cell.lane,x:cell.col===columnAt(cast.x)?cast.x-cast.direction*.46:cellX(cell.col),
    fromX:cast.x,fromLane:cast.lane,start:b.time,armed:b.time+s.flight,end:b.time+s.flight+s.life});
  b.emit('plantSkillMuzzle',{id:u.id,x:cast.x,lane:cast.lane,kind:SPLIT_PEA,direction:-cast.direction,color:COLORS.rear});
}

function sweep(b,u,cast,s,age){
  const isBeam=cast.star===5;
  const pulseTime=age-(isBeam?splitBeamStart(s):0);
  const targets=b.targets(cast.attack);
  if(isBeam)targets.sort((a,c)=>Math.abs(a.x-SPLIT_CENTER)-Math.abs(c.x-SPLIT_CENTER)||a.id-c.id);
  for(const t of targets){
    if(t.invulnerable)continue;
    if(isBeam){
      if(laneDistance(t,cast.lane)>.45)continue;
      const side=t.x<=SPLIT_CENTER?-1:1;
      if((t.x-splitBeamFront(pulseTime,s,side))*side<-.3-footprintRadius(t)*RULES.cell)continue;
      const damage=cast.power*s.power;
      skillStrike(b,cast,t,damage,{armorPiercing:damage*s.piercing,feedback:'splitSweep',
        shieldFace:side*t.direction<0?'rear':'front'});
      if(t.hp>0)pushTowardCenter(b,u,t,s,side);
    }else if(cellDistance(cast.x,cast.lane,t)<=s.radius+.10+footprintRadius(t)){
      skillStrike(b,cast,t,cast.power*s.power,{feedback:'splitSweep',
        status:EFFECTS.corrosion(s.statusTime,{defenseReduction:s.corrosion})});
    }
  }
}

function finish(b,cast,s){
  const cannon=cast.star===5,x=cannon?SPLIT_CENTER:cast.x;
  b.emit('splitFinale',{x,lane:cast.lane,star:cast.star});
  for(const t of b.targets(cast.attack)){
    if(cannon?laneDistance(t,cast.lane)>1.1:cellDistance(x,cast.lane,t)>s.radius+.1+footprintRadius(t))continue;
    const damage=cast.power*s.finale;
    skillStrike(b,cast,t,damage,{armorPiercing:cannon?damage*s.piercing:0,feedback:'splitFinale',
      status:cannon?EFFECTS.stun(s.stun):EFFECTS.corrosion(s.statusTime,{defenseReduction:s.corrosion})});
  }
}

export function tickSplitPea(b,u){
  let cast=u.skill?.kind===SPLIT_PEA?u.skill:null;
  const star=u.star,s=SPLIT_STARS[star-1];
  if(!cast){
    if(b.time+EPS<(u.splitReadyAt??0))return false;
    const attack=b.attackContext(u);
    if(!b.targets(attack).some(t=>star===4?cellDistance(u.x,u.lane,t)<=s.radius+.1:
      laneDistance(t,u.lane)<=(star===3||star===5?1.1:.50)))return false;
    b.beginAbility(u);
    delete u.classicBurst;
    cast=u.skill={kind:SPLIT_PEA,star,attack,team:u.team,source:u.id,x:u.x,lane:u.lane,
      direction:u.direction,start:b.time,end:b.time+s.duration,power:b.damage(u),releases:[-1,-1],index:0};
    if(star===3)cast.cells=trapCells(u).slice(0,s.mines);
    u.splitReadyAt=cast.end+s.cooldown;
  }
  const age=b.time-cast.start;
  if(star===1){
    while(cast.index<s.rear&&age+EPS>=s.charge+cast.index*s.spacing){
      if(cast.index%2===0)shot(b,u,cast,s,1,'splitBurst');
      shot(b,u,cast,s,-1,'splitBurst');
      cast.index++;
    }
  }else if(star===2&&cast.index===0&&age+EPS>=s.charge){
    cast.index++;
    for(const head of [1,-1])shot(b,u,cast,s,head,'splitReturn');
  }else if(star===3){
    while(cast.index<s.mines&&age+EPS>=s.charge+cast.index*s.spacing)layTrap(b,u,cast,s,cast.index++);
  }else if(star>=4){
    if(star===5&&age+EPS>=s.charge&&!cast.seeds){
      cast.seeds=true;cast.releases.fill(b.time);u.classicActionAt=b.time;
      for(const head of [1,-1])b.emit('plantSkillMuzzle',{id:u.id,x:u.x,lane:u.lane,kind:SPLIT_PEA,direction:cast.direction*head,color:head===1?0xffd96e:0xbd68ff});
    }
    const from=star===5?splitBeamStart(s)+s.tick:0,length=star===5?s.beam:s.duration;
    while(cast.index*s.tick<length-EPS&&age+EPS>=from+cast.index*s.tick)sweep(b,u,cast,s,from+cast.index++*s.tick);
    const finalAt=star===5?splitFinaleAt(s):s.duration;
    if(!cast.blast&&age+EPS>=finalAt){cast.blast=true;finish(b,cast,s);}
  }
  if(b.time+EPS>=cast.end){u.skill=null;return false;}
  return true;
}

export function stepSplitTraps(b){
  for(const trap of b.plantFields){
    if(trap.type!=='splitTrap'||trap.done||b.time+EPS<trap.armed||b.time+EPS>=trap.end)continue;
    const s=SPLIT_STARS[2];
    const target=b.targets(trap.attack).find(t=>!t.invulnerable&&!isAirborne(t,b.time)&&
      cellDistance(trap.x,trap.lane,t)<=.54+footprintRadius(t));
    if(!target)continue;
    trap.done=true;
    skillStrike(b,trap,target,trap.power*s.power,{status:EFFECTS.bind(s.bind),feedback:'splitMine'});
    b.emit('splitMine',{x:trap.x,lane:trap.lane,id:trap.id});
    const caster=b.units.find(u=>u.id===trap.source&&u.hp>0&&u.abilityId===SPLIT_PEA);
    if(!caster||!b.canAttack(caster))continue;
    caster.classicActionAt=b.time;
    launchPlantSkill(b,{...trap,x:caster.x,lane:caster.lane},SPLIT_PEA,'splitHunt',
      {head:1,speed:12,color:COLORS.front,target:target.id,lockTarget:true,damage:trap.power*s.track});
    b.emit('plantSkillMuzzle',{id:caster.id,x:caster.x,lane:caster.lane,kind:SPLIT_PEA,direction:caster.direction,color:COLORS.front});
  }
}

export function stepSplitShot(b,s,dt){
  const elapsed=Math.min(dt,b.time-s.lastAt);
  if(elapsed<=EPS||s.done)return;
  s.lastAt=b.time;s.t+=elapsed;
  const x=s.x,z=s.z,targets=eligibleShots(b,s),returning=s.style==='splitReturn';
  if(s.style==='splitHunt')trackShot(s,targets,elapsed);
  else{
    const edge=splitEdge(s.direction);
    s.x+=s.direction*Math.min(s.speed*elapsed,Math.max(0,(edge-s.x)*s.direction));
  }
  if(s.done)return;
  for(const t of shotContacts(s,s.style==='splitHunt'?targets.filter(t=>t.id===s.target):targets,x,z,returning?.46:.30)){
    const direction=s.style==='splitHunt'?Math.sign(t.x-x)||s.direction:s.direction;
    skillStrike(b,s,t,s.damage,{feedback:'splitShot',shieldFace:direction*t.direction>0?'rear':'front'});
    s.hitIds.push(t.id);
    b.emit('plantSkillImpact',{id:t.id,x:t.x,lane:t.lane,color:s.color,kind:SPLIT_PEA});
    if(!returning){s.done=true;return;}
    if(t.hp>0)knock(b,{id:s.source},t,t.x+direction*RULES.cell*SPLIT_STARS[1].knock);
  }
  if(s.style==='splitHunt'){if(s.t>2.2)s.done=true;return;}
  if(Math.abs(s.x-splitEdge(s.direction))>EPS)return;
  if(!returning||s.turned){s.done=true;return;}
  const spec=SPLIT_STARS[1];
  s.turned=true;s.direction*=-1;s.speed=spec.returnSpeed;s.damage*=spec.returnPower/spec.power;
  s.color=COLORS.return;s.hitIds=[];s.turnAt=b.time;
  b.emit('splitTurn',{x:s.x,lane:s.startLane});
}

export function configureSplitTargets(b,host){
  setCell(host,4,3);
  const team=host.team==='plants'?'zombies':'plants',kind=team==='zombies'?'normal':'pea';
  const cells=host.star===3?[[4,0],[4,1],[4,2],[4,6]]:[[4,0],[4,1],[4,5],[4,6],[3,2],[5,4]];
  for(const [lane,col] of cells){
    const u=b.addUnit(team,kind,1,lane,host.direction===1?col:RULES.cols-1-col);
    Object.assign(u,{hp:host.damage*10,maxHp:host.damage*10,speed:0,damage:0,range:0,cooldown:90,abilityId:'bite'});
  }
}
