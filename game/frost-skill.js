import {PLANTS,RULES,cellX} from './config.js';
import {columnAt,coversCell,footprintRadius,laneDistance,xDistance} from './board-occupancy.js';
import {isAirborne} from './statuses.js';
import {mouthTiming} from './shooter-mouth.js';
import {fireDiagonalProjectile} from './autochess.js';

const EPSILON = 1e-8;
const PATCH_DURATION = 5;
const PATCH_COOLDOWN = 8;
const PATCH_COUNT = 5;
const SPRAY_INTERVAL = .25;
const CHARGE_DURATION = 2;
const EXHALE_DURATION = .42;
const WAVE_COOLDOWN = 20;
const COLUMN_INTERVAL = .18;
const PRISON_DURATION = 3;
const FREEZE_DURATION = 1;
export const FROST_FADE = .65;

export function frostSkillInfo(star) {
  return [null,
    {name:'寒冰豌豆',timing:'命中时独立判定',steps:['按普通攻击方式发射寒冰豌豆','命中造成面板伤害','有50%概率冰冻1秒'],note:'优先攻击本路前方目标。'},
    {name:'急速寒冰豌豆',timing:'提高攻速 · 60%冰冻概率',steps:['加快普通攻击频率','命中造成面板伤害','有60%概率冰冻1秒'],note:'每发命中独立判定。'},
    {name:'散布冰霜',timing:'最多5格 · 5秒后消退 · 冷却8秒',steps:['保持二星的攻速和冰冻概率','在棋盘随机铺设最多5格不重复的冰霜','敌人踏入时冰冻1秒'],note:'地面和弹药的冰冻时间可以叠加。'},
    {name:'抛射冰晶',timing:'有目标时每秒4颗',steps:['嘴部抬高45°，向前方随机抛射大冰晶','落地命中造成面板伤害并必定冰冻1秒','落空时在着地点铺设一格冰霜'],note:'失去目标后进入待机，已经发射的冰晶继续飞行。'},
    {name:'极寒冰封',timing:'蓄力2秒 → 喷出冰雾 → 逐列冻地 → 冷却20秒',steps:['嘴部凝聚一颗寒冰豆','寒冰豆出嘴时化成冰雾，喷吐收势后沿朝向铺满地面冰霜','敌人被封进冰块3秒，随后与冰块一起碎裂'],note:'地面冰霜开始形成时进入冷却。'},
  ][star];
}

const ready = (time,deadline) => time+EPSILON>=deadline;
const makeCell = (lane,col,start) => ({lane,col,start,until:start+PATCH_DURATION,contacts:[]});

function patch(b,attack,cells) {
  b.frostFields.push({kind:'patch',attack,cells:cells.map(({lane,col})=>makeCell(lane,col,b.time))});
}

function scatter(b,attack) {
  const {lanes,cols}=RULES;
  const candidates=Array.from({length:lanes*cols},(_,i)=>i);
  const cells=[];
  while(candidates.length&&cells.length<PATCH_COUNT){
    const index=Math.floor(b.rng()*candidates.length);
    const [slot]=candidates.splice(index,1);
    cells.push({lane:Math.floor(slot/cols),col:slot%cols});
  }
  patch(b,attack,cells);
}

function releaseWave(b,u,skill) {
  const cells=[];
  for(let index=0;index<RULES.cols;index++){
    const col=skill.direction>0?index:RULES.cols-1-index;
    const start=b.time+index*COLUMN_INTERVAL;
    for(let lane=0;lane<RULES.lanes;lane++)cells.push(makeCell(lane,col,start));
  }
  b.frostFields.push({kind:'wave',attack:skill.attack,cells});
  if(b.lab?.hostId===u.id)b.lab.respawnAt=cells.at(-1).until+FROST_FADE;
  u.skill=null;
  u.cooldown=WAVE_COOLDOWN;
  b.emit('frostWave',{id:u.id,x:u.x,lane:u.lane});
}

function spray(b,u,attack,target) {
  const sourceCol=columnAt(u.x);
  const direction=attack.blindOrigin?(Math.sign(target.x-u.x)||u.direction):u.direction;
  const reach=direction>0?RULES.cols-1-sourceCol:sourceCol;
  const distance=reach?1+Math.floor(b.rng()*reach):0;
  const col=sourceCol+direction*distance;
  const spread=attack.blindOrigin?0:Math.max(1,Math.ceil(distance*.75));
  const row=Math.round(u.lane);
  const minLane=Math.max(0,row-spread),maxLane=Math.min(RULES.lanes-1,row+spread);
  const lane=minLane+Math.floor(b.rng()*(maxLane-minLane+1));
  const shot={id:b.nextId++,source:u.id,team:u.team,kind:'frost',star:4,mode:'frostArc',attack,
    direction,startX:u.x,startLane:u.lane,targetX:cellX(col),targetLane:lane,col,
    x:u.x,lane:u.lane,t:0,duration:.53+distance*.055,arc:.82+distance*.22,damage:b.damage(u),
    ...mouthTiming('frost',b.time,true)};
  b.projectiles.push(shot);
  b.emit('attack',{id:u.id,x:u.x,lane:u.lane,kind:'frost',star:4});
  b.emit('fire',{...shot});
}

export function tickFrost(b,u) {
  const {star}=u;
  if(star===5&&u.skill?.kind==='frost'){
    const skill=u.skill;
    if(skill.phase==='charge'&&ready(b.time,skill.releaseAt)){
      skill.phase='exhale';skill.exhaleAt=b.time;skill.finishAt=b.time+EXHALE_DURATION;
      b.emit('frostExhale',{id:u.id,x:u.x,lane:u.lane,direction:skill.direction});
    }else if(skill.phase==='exhale'&&ready(b.time,skill.finishAt))releaseWave(b,u,skill);
    return;
  }
  const attack=b.attackContext(u);
  const enemies=b.targets(attack);
  if(star===5){
    if(u.cooldown>EPSILON||!enemies.length)return;
    b.beginAbility(u);
    u.skill={kind:'frost',phase:'charge',start:b.time,releaseAt:b.time+CHARGE_DURATION,direction:u.direction,attack};
    b.emit('skillStart',{id:u.id,kind:'frost',x:u.x,lane:u.lane,duration:CHARGE_DURATION});
    return;
  }
  const forward=target=>attack.blindOrigin||((target.x-u.x)*u.direction>=-.25-footprintRadius(target)*RULES.cell&&xDistance(target,u.x)<=u.range);
  const shots=star<4?b.basicProjectileTargets(attack):enemies;
  const targets=shots.filter(target=>forward(target)&&(star===4||laneDistance(target,u.lane)===0));
  const target=u.autoSkillTarget??targets.sort((a,c)=>xDistance(a,u.x)-xDistance(c,u.x)||a.id-c.id)[0];
  if(star===4){
    if(u.frostSpray?.end!==undefined&&ready(b.time,u.frostSpray.end)){delete u.frostSpray;return;}
    if(!target){delete u.frostSpray;return;}
    const direction=attack.blindOrigin?(Math.sign(target.x-u.x)||u.direction):u.direction;
    if(!u.frostSpray||u.frostSpray.direction!==direction)u.frostSpray={direction,end:u.frostSpray?.end};
    if(u.autoSkillTarget)u.frostSpray.end=b.time+4*SPRAY_INTERVAL;
    if(!ready(b.time,u.frostNextShotAt??0))return;
    b.beginAbility(u);
    u.frostNextShotAt=b.time+SPRAY_INTERVAL;
    spray(b,u,attack,target);
    return;
  }
  if(!target)return;
  if(star===3&&ready(b.time,u.frostPatchAt??0)){
    scatter(b,attack);
    u.frostPatchAt=b.time+PATCH_COOLDOWN;
  }
  if(u.cooldown>EPSILON||!b.canBasicAttack(u))return;
  b.beginAbility(u);
  const base=u.nativeAbility==='frost'?PLANTS.frost.interval:u.interval;
  u.cooldown=base*(star===1?1:.76);
  if(u.autoSkillTarget)fireDiagonalProjectile(b,u,target,attack,{skill:true});
  else b.launch(u,target,'bolt',attack);
}

export function frostBoltStatus(b,shot) {
  const chance=shot.star===1?.5:.6;
  if(b.rng()>=chance)return;
  return {kind:'freeze',duration:FREEZE_DURATION,extend:shot.star>=3};
}

export function frostArcHeight(shot,progress,startHeight) {
  return startHeight*(1-progress)+4*shot.arc*progress*(1-progress);
}

export function stepFrostArc(b,shot,enemies) {
  const progress=Math.min(1,shot.t/shot.duration);
  shot.x=shot.startX+(shot.targetX-shot.startX)*progress;
  shot.lane=shot.startLane+(shot.targetLane-shot.startLane)*progress;
  if(!ready(shot.t,shot.duration))return;
  shot.done=true;
  const cell={lane:shot.targetLane,col:shot.col};
  const target=enemies.filter(unit=>!isAirborne(unit,b.time)&&coversCell(unit,cell))
    .sort((a,c)=>Math.abs(a.x-shot.targetX)-Math.abs(c.x-shot.targetX)||a.id-c.id)[0];
  if(target){
    const caster=b.units.find(unit=>unit.id===shot.source)??{id:shot.source,x:shot.startX};
    b.strike(caster,target,shot.damage,{shieldFace:'top',status:{kind:'freeze',duration:FREEZE_DURATION,extend:true}});
  }else{
    const active=b.frostFields.find(field=>field.kind==='patch'&&field.attack.source===shot.source&&field.attack.targetTeam===shot.attack.targetTeam&&
      field.cells.some(tile=>tile.lane===cell.lane&&tile.col===cell.col&&tile.until>b.time));
    if(active)active.cells.find(tile=>tile.lane===cell.lane&&tile.col===cell.col).until=b.time+PATCH_DURATION;
    else patch(b,shot.attack,[cell]);
  }
  b.emit('frostImpact',{id:shot.id,x:shot.targetX,lane:cell.lane,hit:!!target});
}

export function stepFrostPrisons(b) {
  for(const unit of b.units){
    const prison=unit.frostPrison;
    if(!prison||!ready(b.time,prison.until))continue;
    b.hit(unit,unit.hp,{source:prison.source,execute:true,frostShatter:true});
    delete unit.frostPrison;
  }
}

export function stepFrostFields(b) {
  if(!b.frostFields.length)return;
  for(const field of b.frostFields){
    field.cells=field.cells.filter(cell=>!ready(b.time,cell.until+FROST_FADE));
    const tiles=field.cells.filter(cell=>ready(b.time,cell.start)&&!ready(b.time,cell.until));
    if(!tiles.length)continue;
    const targets=b.targets(field.attack);
    if(field.kind==='wave'){
      for(const target of targets){
        if(target.invulnerable||target.frostPrison||!tiles.some(cell=>coversCell(target,cell)))continue;
        const source=field.attack.source;
        if(b.applyStatus(target,{kind:'freeze',duration:PRISON_DURATION,source})){
          target.frostPrison={source,start:b.time,until:b.time+PRISON_DURATION};
          const caster=b.units.find(unit=>unit.id===source);
          if(caster)b.applySkillStatus(caster,target,false);
        }
      }
      continue;
    }
    const grounded=targets.filter(target=>!isAirborne(target,b.time));
    for(const tile of tiles){
      const contacts=grounded.filter(target=>coversCell(target,tile));
      for(const target of contacts){
        if(!tile.contacts.includes(target.id))b.applyStatus(target,{kind:'freeze',duration:FREEZE_DURATION,extend:true,source:field.attack.source});
      }
      tile.contacts=contacts.map(target=>target.id);
    }
  }
  b.frostFields=b.frostFields.filter(field=>field.cells.length);
}
