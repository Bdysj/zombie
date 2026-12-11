import {POTATO_MINE,RULES,cellX} from './config.js';
import {columnAt,coversCell} from './board-occupancy.js';
import {isAirborne,statusOf} from './statuses.js';

const EPS=1e-8;
const FUSE=1;
const FALL=.66;
const CHAIN_CHARGE=3;
const QUAKE_CHARGE=5;
const QUAKE_STUN=10;
export const CHAIN_QUAKE_RADIUS=RULES.cell*2.5;
const ready=(time,at)=>time+EPS>=at;
const cellAt=unit=>({lane:Math.round(unit.lane),col:columnAt(unit.x)});
const onField=unit=>unit.x>=cellX(0)-RULES.cell/2&&unit.x<cellX(RULES.cols-1)+RULES.cell/2&&
  unit.lane>=-.5&&unit.lane<RULES.lanes-.5;
const tiles=Array.from({length:RULES.lanes*RULES.cols},(_,i)=>({lane:Math.floor(i/RULES.cols),col:i%RULES.cols}));

export function potatoSkillInfo(star){
  return [null,
    {name:'踩踏地雷',timing:'踩中本格 → 蓄力1秒 → 引爆',steps:['侦测踩在同一格的地面敌人','引信点燃后爆炸，炸伤仍在格内的敌人']},
    {name:'散射地雷',timing:'踩踏引爆 → 3枚分身落地',steps:['本体爆炸后往三个随机地块抛出分身','分身落地后独立感应踩踏，点燃引信后爆炸']},
    {name:'追踪地雷',timing:'接近目标脚下 → 蓄力1秒 → 散射3枚',steps:['主动跨路追赶最近的地面敌人','到达脚下后点燃引信，爆炸并抛出3枚分身']},
    {name:'全场连锁',timing:'分身落地 → 蓄力3秒 → 63格齐爆',steps:['本体引爆后，在棋盘每格抛下一枚分身','所有分身就位后一起蓄力，63格同时爆炸','爆心附近约2.5格震裂，双方眩晕1秒'],note:'四星震荡不会叠加或刷新正在生效的眩晕。'},
    {name:'山崩地裂',timing:'蓄力5秒 → 全场地震 → 双方眩晕10秒',steps:['部署后在战斗中直接进入倒计时','蓄力完毕后引爆，震裂棋盘并重创敌人','全场双方的存活单位眩晕10秒']},
  ][star];
}

function groundTargets(b,attack){
  return b.targets(attack).filter(unit=>!isAirborne(unit,b.time)&&onField(unit));
}

function blastCell(b,cell,caster,attack,damage,hitIds=new Set()){
  for(const target of groundTargets(b,attack)){
    if(!coversCell(target,cell)||hitIds.has(target.id))continue;
    hitIds.add(target.id);
    b.strike(caster,target,damage,{shieldFace:'top'});
  }
}

function throwClones(b,u,skill,star){
  const origin=cellAt(u),wave=star===4;
  const options=tiles.filter(c=>c.lane!==origin.lane||c.col!==origin.col);
  const cells=wave?tiles:Array.from({length:3},()=>options.splice(Math.floor(b.rng()*options.length),1)[0]);
  const waveId=wave?b.nextId++:null;
  const chargeAt=b.time+FALL;
  const detonateAt=wave?chargeAt+CHAIN_CHARGE:null;
  for(const cell of cells){
    b.potatoClones.push({...cell,id:b.nextId++,waveId,fromX:u.x,fromLane:u.lane,
      start:b.time,landAt:chargeAt,chargeAt:wave?chargeAt:null,detonateAt,
      direction:u.direction,attack:skill.attack,damage:b.damage(u)*3});
  }
}

// Auto-battle foes stand between cells; a released mine blasts around itself instead of one cell.
export const AUTO_BLAST_RADIUS=RULES.cell*.9;
function blastAround(b,u,attack,damage){
  for(const target of groundTargets(b,attack)){
    if(Math.hypot(target.x-u.x,(target.lane-u.lane)*RULES.laneGap)<=AUTO_BLAST_RADIUS)
      b.strike(u,target,damage,{shieldFace:'top'});
  }
}

function detonate(b,u,skill){
  const quake=u.star===5,cell=cellAt(u);
  if(quake){
    for(const target of b.targets(skill.attack))b.strike(u,target,b.damage(u)*2,{shieldFace:'top'});
    for(const unit of b.units)if(unit!==u&&unit.hp>0)b.applyStatus(unit,{kind:'stun',duration:QUAKE_STUN,source:u.id});
    b.emit('potatoQuake',{id:u.id,x:u.x,lane:u.lane});
  }else{
    if(skill.autoBlast)blastAround(b,u,skill.attack,b.damage(u)*5);
    else blastCell(b,cell,u,skill.attack,b.damage(u)*5);
    b.emit('potatoBlast',skill.autoBlast?{id:u.id,x:u.x,lane:u.lane}:{id:u.id,x:cellX(cell.col),lane:cell.lane});
    if(u.star>=2)throwClones(b,u,skill,u.star);
  }
  b.hit(u,u.hp,{source:u.id,execute:true,vanished:true});
}

function chase(b,u,targets,dt){
  const closest=targets.reduce((best,unit)=>{
    const x=unit.x-u.x,z=(unit.lane-u.lane)*RULES.laneGap;
    const distance=Math.hypot(x,z);
    return !best||distance<best.distance?{x,z,distance}:best;
  },null);
  if(!closest)return false;
  if(closest.distance<=.26)return true;
  const step=Math.min(closest.distance,dt*3.1*b.statuses.movementFactor(u));
  u.x+=closest.x*step/closest.distance;
  u.lane+=closest.z*step/(closest.distance*RULES.laneGap);
  u.col=columnAt(u.x);
  u.potatoMovingAt=b.time;
  return closest.distance-step<=.26;
}

export function tickPotato(b,u,dt){
  if(u.skill?.kind===POTATO_MINE){
    const prey=u.skill.chaseId!==undefined&&groundTargets(b,u.skill.attack).find(t=>t.id===u.skill.chaseId);
    if(prey)chase(b,u,[prey],dt);
    if(ready(b.time,u.skill.until))detonate(b,u,u.skill);
    return;
  }
  const attack=b.attackContext(u);
  const targets=u.star===5?[]:groundTargets(b,attack);
  const seek=(u.star===3||u.star===4)&&b.canMove(u);
  // A mana release arms the mine on the auto-battle target: the auto layer already checked reach,
  // seekers keep chasing it through the fuse, and the blast covers the area around the mine.
  const aim=u.star<5&&targets.includes(u.autoSkillTarget)?u.autoSkillTarget:null;
  if(aim){
    b.beginAbility(u);
    u.skill={kind:POTATO_MINE,phase:'fuse',attack,start:b.time,until:b.time+FUSE,autoBlast:true,
      ...(seek&&{chaseId:aim.id})};
    b.emit('skillStart',{id:u.id,kind:POTATO_MINE,x:u.x,lane:u.lane,duration:FUSE});
    return;
  }
  if(u.star!==5&&!(seek?chase(b,u,targets,dt):targets.some(target=>coversCell(target,cellAt(u)))))return;
  const duration=u.star===5?QUAKE_CHARGE:FUSE;
  b.beginAbility(u);
  u.skill={kind:POTATO_MINE,phase:'fuse',attack,start:b.time,until:b.time+duration};
  b.emit('skillStart',{id:u.id,kind:POTATO_MINE,x:u.x,lane:u.lane,duration});
}

export function stepPotatoClones(b){
  if(!b.potatoClones.length)return;
  const detonated=new Map();
  b.potatoClones=b.potatoClones.filter(clone=>{
    if(!ready(b.time,clone.landAt))return true;
    if(clone.detonateAt===null&&groundTargets(b,clone.attack).some(unit=>coversCell(unit,clone))){
      clone.chargeAt=b.time;
      clone.detonateAt=b.time+FUSE;
    }
    if(clone.detonateAt===null||!ready(b.time,clone.detonateAt))return true;
    const caster=b.units.find(u=>u.id===clone.attack.source)??{id:clone.attack.source,x:clone.fromX};
    if(clone.waveId===null){
      blastCell(b,clone,caster,clone.attack,clone.damage);
      b.emit('potatoBlast',{id:clone.id,x:cellX(clone.col),lane:clone.lane});
      return false;
    }
    let wave=detonated.get(clone.waveId);
    if(!wave)detonated.set(clone.waveId,wave={x:clone.fromX,lane:clone.fromLane,source:clone.attack.source,hitIds:new Set(),cells:[]});
    blastCell(b,clone,caster,clone.attack,clone.damage,wave.hitIds);
    wave.cells.push({id:clone.id,x:cellX(clone.col),lane:clone.lane});
    return false;
  });
  for(const [id,wave] of detonated){
    for(const unit of b.units){
      if(unit.hp<=0||statusOf(unit,'stun',b.time)||unit.knockFlight?.stun||
        Math.hypot(unit.x-wave.x,(unit.lane-wave.lane)*RULES.laneGap)>CHAIN_QUAKE_RADIUS)continue;
      b.applyStatus(unit,{kind:'stun',duration:1,source:wave.source});
    }
    b.emit('potatoChain',{id,x:wave.x,lane:wave.lane,cells:wave.cells});
  }
}

export function configurePotatoTargets(b,host){
  const enemy=host.team==='plants'?'zombies':'plants';
  const add=(team,lane,col)=>{
    const unit=b.addUnit(team,team==='plants'?'pea':'normal',1,lane,col);
    Object.assign(unit,{hp:8500,maxHp:8500,damage:0,speed:0,range:0,cooldown:60,abilityId:'bite'});
    return unit;
  };
  if(host.star<3){
    const target=add(enemy,host.lane,host.col+host.direction);
    target.x=host.x+host.direction*RULES.cell*(enemy==='plants'?.35:.78);
    target.speed=enemy==='plants'?0:1.2;
    return;
  }
  for(const [lane,col] of [[2,4],[4,4],[6,5],[8,6]])add(enemy,lane,host.direction>0?col:RULES.cols-1-col);
  if(host.star===5)add(host.team,1,host.col);
}
