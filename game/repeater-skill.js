import {POTATO_MINE,RULES,cellX,laneZ} from './config.js';
import {columnAt,coversCell,footprint,footprintRadius,laneDistance,radialContactDistance,setCell} from './board-occupancy.js';
import {doomBlocksPlant} from './doom-skill.js';
import {isAirborne} from './statuses.js';

export const REPEATER='classic-repeater';
export const REPEATER_RADIUS=RULES.cell*4;
export const REPEATER_DOME_HEIGHT=.59;
export const REPEATER_SPARK_LIFE=.19;
export const REPEATER_DAMAGE=.20;
export const REPEATER_HIT_LIMIT=20;
const EPS=1e-8,CHARGE=2,ACTIVE=5,COOLDOWN=20,PEAS=88;
const ROW_CENTER=(RULES.lanes-1)/2;
const board=Array.from({length:RULES.cols*RULES.lanes},(_,i)=>({lane:Math.floor(i/RULES.cols),col:i%RULES.cols}));
const ready=(time,at)=>time+EPS>=at;
const distance=(x,lane,u)=>Math.hypot(x-u.x,laneZ(lane)-laneZ(u.lane));
const choose=(b,items)=>items[Math.floor(b.rng()*items.length)];

export function repeaterSkillInfo(star){
  return [null,
    {name:'双豆连射',timing:'每轮连续喷出两颗',steps:['鼓嘴蓄弹，前冲闭眼时发射','第二颗豌豆紧接着喷出']},
    {name:'转向连射',timing:'每轮瞄准两次',steps:['两发豌豆各自选目标','两名敌人在不同方向时，分别转向射击']},
    {name:'游击藤径',timing:'每1秒可转移一次',steps:['随机转移到全场空格','离开的地块留藤蔓，敌人踩入后束缚1.5秒'],note:'藤蔓在地面停留3秒。'},
    {name:'伏雷连射',timing:'每次命中独立判定',steps:['保留转向和藤蔓','每颗普通豌豆命中时有10%概率在目标脚下种下三星土豆地雷']},
    {name:'双枪豌豆风暴',timing:'蓄力2秒 → 枪流圈5秒 → 冷却20秒',steps:['蓄力后瞬移至敌群最密集处，展开半径4格的半球','高速豌豆碰壁或触地时变向反弹，碰到敌方单位才结算伤害','第20颗命中清空剩余生命，黑化1秒后斩杀。提前被打到不足1点生命也会触发','枪流圈持续5秒后撤回安全空格'],note:'前19颗各扣目标当前生命的20%，每个敌人每轮最多承受20颗。'},
  ][star];
}

function freeCells(b,u){
  const radius=u.type==='charger'&&u.star===5?1:0;
  return board.filter(cell=>{
    const cells=footprint(u,cell.lane,cell.col);
    return cell.lane>=radius&&cell.lane<RULES.lanes-radius&&cell.col>=radius&&cell.col<RULES.cols-radius&&
      !b.placementBlockers(u,cell.lane,cell.col).length&&!doomBlocksPlant(b,cells);
  });
}

function move(b,u,cell,trail=false){
  const x=u.x,lane=u.lane;
  if(trail){
    const row=Math.round(lane),col=columnAt(x);
    const old=b.repeaterVines.find(vine=>vine.source===u.id&&vine.lane===row&&vine.col===col);
    if(old)old.until=b.time+3;
    else b.repeaterVines.push({id:b.nextId++,source:u.id,team:u.team,lane:row,col,start:b.time,until:b.time+3,contacts:[]});
  }
  setCell(u,cell.lane,cell.col);
  b.emit('repeaterShift',{id:u.id,x:u.x,lane:u.lane,fromX:x,fromLane:lane});
}

function aim(b,u,attack){
  return b.basicProjectileTargets(attack).filter(target=>distance(u.x,u.lane,target)<=u.range&&
    (u.star>1||laneDistance(target,u.lane)===0&&(attack.blindOrigin||(target.x-u.x)*u.direction>=-.24)))
    .sort((a,c)=>distance(u.x,u.lane,a)-distance(u.x,u.lane,c)||a.id-c.id);
}

function fire(b,u,attack,previous){
  const targets=aim(b,u,attack);
  const primary=u.star>1&&previous?targets.find(unit=>unit.id===previous.id)??previous:null;
  const angle=unit=>Math.atan2(laneZ(unit.lane)-laneZ(u.lane),unit.x-u.x);
  const other=primary&&targets.filter(unit=>unit.id!==primary.id)
    .sort((a,c)=>Math.cos(angle(a)-angle(primary))-Math.cos(angle(c)-angle(primary)))[0];
  const target=other??targets[0]??previous;
  if(!target)return null;
  const direction=u.star>1||attack.blindOrigin?Math.sign(target.x-u.x)||u.direction:u.direction;
  b.launch(u,target,u.star===1?'bolt':'repeaterBolt',attack,{direction});
  return {id:target.id,x:target.x,lane:target.lane};
}

function densest(cells,targets){
  let best,score=-Infinity;
  for(const cell of cells){
    let coverage=0,weight=0;
    for(const enemy of targets){
      const dist=distance(cellX(cell.col),cell.lane,enemy);
      if(dist<=RULES.cell*2.25){coverage++;weight+=1/(.8+dist);}
    }
    const value=100*coverage+weight;
    if(value>score){score=value;best=cell;}
  }
  return best;
}

function retreat(b,u){
  if(u.hp<=0)return;
  const enemies=b.enemies(u);
  let safe,rating=-Infinity;
  for(const cell of freeCells(b,u)){
    const clearance=enemies.reduce((near,target)=>Math.min(near,distance(cellX(cell.col),cell.lane,target)),Infinity);
    if(clearance>rating){safe=cell;rating=clearance;}
  }
  if(safe)move(b,u,safe);
}

export function endRepeater(b,u){
  const active=u.skill?.kind===REPEATER&&u.skill.phase==='active';
  if(active)retreat(b,u);
  u.skill=null;
  u.cooldown=active?COOLDOWN:Math.max(1,u.cooldown);
}

export function stepRepeaterExecution(b,unit){
  const mark=unit.repeaterExecution;
  if(!mark||unit.hp<=0||!ready(b.time,mark.until))return;
  delete unit.repeaterExecution;
  if(b.hit(unit,unit.hp,{source:mark.source,sourceTeam:mark.sourceTeam,execute:true,vanished:true,damageMode:'fixed',feedback:'repeaterStorm'})){
    b.emit('repeaterExecute',{id:unit.id,x:unit.x,lane:unit.lane});
  }
}

function seedPeas(b){
  return Array.from({length:PEAS},()=>{
    const angle=b.rng()*Math.PI*2,radius=REPEATER_RADIUS*(.1+.89*Math.sqrt(b.rng()));
    const height=Math.sqrt(REPEATER_RADIUS*REPEATER_RADIUS-radius*radius);
    const heading=b.rng()*Math.PI*2,speed=16+b.rng()*8;
    const y=height*(.04+.94*b.rng()**1.55),vertical=(b.rng()-.34)*.91;
    const horizontal=Math.sqrt(1-vertical*vertical)*speed;
    return {x:Math.cos(angle)*radius,y,z:Math.sin(angle)*radius,
      vx:Math.cos(heading)*horizontal,vy:vertical*speed,vz:Math.sin(heading)*horizontal};
  });
}

function roam(b,u,skill,dt){
  if(!b.canMove(u))return;
  if(ready(b.time,skill.turnAt)){
    skill.heading=b.rng()*Math.PI*2;
    skill.turnAt=b.time+.85+b.rng()*.55;
  }
  const speed=.87*dt*b.statuses.movementFactor(u);
  const x=u.x+Math.cos(skill.heading)*speed,lane=u.lane+Math.sin(skill.heading)*speed/RULES.laneGap;
  const cell={lane:Math.round(lane),col:columnAt(x)};
  if(x>=cellX(0)&&x<=cellX(RULES.cols-1)&&lane>=0&&lane<=RULES.lanes-1&&
     footprint(u,cell.lane,cell.col).every(c=>c.col>=0&&c.col<RULES.cols&&c.lane>=0&&c.lane<RULES.lanes)&&
     !b.placementBlockers(u,cell.lane,cell.col).length&&!doomBlocksPlant(b,footprint(u,cell.lane,cell.col))){
    Object.assign(u,{x,lane,col:cell.col});
  }else skill.turnAt=b.time;
}

function rebound(b,pea,nx,ny,nz,surface,sparks){
  const speed=Math.hypot(pea.vx,pea.vy,pea.vz);
  const ix=pea.vx/speed,iy=pea.vy/speed,iz=pea.vz/speed;
  const normal=ix*nx+iy*ny+iz*nz;
  let x=ix-normal*nx,y=iy-normal*ny,z=iz-normal*nz;
  if(Math.hypot(x,y,z)<EPS){x=nz;y=0;z=-nx;if(Math.hypot(x,z)<EPS)x=1;}
  const scale=Math.hypot(x,y,z),angle=(b.rng()<.5?-1:1)*(.32+b.rng()*.54);
  const c=Math.cos(angle)/scale,s=Math.sin(angle)/scale;
  const outward=Math.min(.87,Math.max(surface==='floor'?.44:.30,Math.abs(normal)*.66+.20+b.rng()*.21));
  const tangent=Math.sqrt(1-outward*outward);
  const dx=nx*outward+(x*c+(ny*z-nz*y)*s)*tangent;
  const dy=ny*outward+(y*c+(nz*x-nx*z)*s)*tangent;
  const dz=nz*outward+(z*c+(nx*y-ny*x)*s)*tangent;
  Object.assign(pea,{vx:dx*speed,vy:dy*speed,vz:dz*speed});
  sparks.push({x:pea.x,y:pea.y,z:pea.z,nx,ny,nz,ix,iy,iz,dx,dy,dz,surface,until:b.time+REPEATER_SPARK_LIFE});
}

function hurtbox(b,unit){
  const footprint=footprintRadius(unit);
  const height=footprint?3.05:unit.type==='classic-imp'?.82:unit.kind===POTATO_MINE?.72:unit.kind==='nut'?.8:1.12;
  const lift=isAirborne(unit,b.time)?.86:0;
  return {unit,min:[unit.x-footprint*RULES.cell-.36,Math.max(0,(lift-.085)/REPEATER_DOME_HEIGHT),laneZ(unit.lane-footprint)-.34],
    max:[unit.x+footprint*RULES.cell+.36,(lift+height)/REPEATER_DOME_HEIGHT,laneZ(unit.lane+footprint)+.34]};
}

function intersects(start,end,{min,max}){
  let entry=0,exit=1;
  for(let axis=0;axis<3;axis++){
    const delta=end[axis]-start[axis],first=min[axis]-start[axis],last=max[axis]-start[axis];
    if(Math.abs(delta)<EPS){if(first>0||last<0)return false;continue;}
    entry=Math.max(entry,Math.min(first/delta,last/delta));
    exit=Math.min(exit,Math.max(first/delta,last/delta));
    if(entry>exit)return false;
  }
  return true;
}

function movePea(b,pea,dt,skill,scan){
  const radius=REPEATER_RADIUS;
  const initial=Math.hypot(pea.x,pea.y,pea.z);
  if(initial>radius){
    const scale=(radius-.002)/initial;
    pea.x*=scale;pea.y*=scale;pea.z*=scale;
  }
  pea.y=Math.max(0,pea.y);
  let left=dt;
  for(let contact=0;contact<5&&left>EPS;contact++){
    const {x,y,z,vx,vy,vz}=pea;
    const speedSq=vx*vx+vy*vy+vz*vz,dot=x*vx+y*vy+z*vz;
    if(speedSq<EPS){scan(pea,x,y,z,dt-left,0);break;}
    const wall=Math.max(0,(-dot+Math.sqrt(Math.max(0,dot*dot+speedSq*(radius*radius-x*x-y*y-z*z))))/speedSq);
    const floor=vy<0?-y/vy:Infinity;
    const step=Math.min(left,wall,floor);
    Object.assign(pea,{x:x+vx*step,y:Math.max(0,y+vy*step),z:z+vz*step});
    scan(pea,x,y,z,dt-left,step);
    left-=step;
    if(floor<=step+EPS&&floor<=wall){
      rebound(b,pea,0,1,0,'floor',skill.sparks);
      pea.y=.001;
    }else if(wall<=step+EPS){
      const length=Math.hypot(pea.x,pea.y,pea.z);
      rebound(b,pea,-pea.x/length,-pea.y/length,-pea.z/length,'wall',skill.sparks);
      const inset=(radius-.002)/length;
      pea.x*=inset;pea.y*=inset;pea.z*=inset;
    }
  }
}

function tickStorm(b,u,dt){
  let skill=u.skill;
  if(!skill){
    if(u.cooldown>EPS||!aim(b,u,b.attackContext(u)).length)return;
    b.beginAbility(u);
    skill=u.skill={kind:REPEATER,phase:'charge',start:b.time,until:b.time+CHARGE,attack:b.attackContext(u)};
    b.emit('skillStart',{id:u.id,kind:REPEATER,x:u.x,lane:u.lane,duration:CHARGE});
    return;
  }
  if(skill.phase==='charge'){
    if(!ready(b.time,skill.until))return;
    const cell=densest(freeCells(b,u),b.targets(skill.attack));
    if(cell)move(b,u,cell);
    Object.assign(skill,{phase:'active',start:b.time,until:b.time+ACTIVE,peas:seedPeas(b),sparks:[],hitCounts:{},turnAt:b.time});
    return;
  }
  if(ready(b.time,skill.until)){endRepeater(b,u);return;}
  const oldX=u.x,oldZ=laneZ(u.lane);
  roam(b,u,skill,dt);
  const vx=(u.x-oldX)/dt,vz=(laneZ(u.lane)-oldZ)/dt;
  const counts=skill.hitCounts??={};
  const enemies=b.targets(skill.attack).filter(enemy=>!enemy.invulnerable&&!enemy.mireSink?.full&&!enemy.repeaterExecution&&(counts[enemy.id]??0)<REPEATER_HIT_LIMIT&&
    distance(u.x,u.lane,enemy)<=REPEATER_RADIUS+.6+footprintRadius(enemy)*1.9).map(enemy=>hurtbox(b,enemy));
  skill.sparks=skill.sparks.filter(spark=>spark.until>b.time);
  const scan=(pea,x,y,z,elapsed,segment)=>{
    const start=[oldX+x+vx*elapsed,y,oldZ+z+vz*elapsed];
    const end=[oldX+pea.x+vx*(elapsed+segment),pea.y,oldZ+pea.z+vz*(elapsed+segment)];
    for(const box of enemies){
      const {unit}=box,id=unit.id,count=counts[id]??0;
      if(unit.hp<=0||unit.repeaterExecution||count>=REPEATER_HIT_LIMIT||pea.hitIds?.includes(id)||!intersects(start,end,box))continue;
      (pea.hitIds??=[]).push(id);
      counts[id]=count+1;
      const repeaterFinisher=counts[id]===REPEATER_HIT_LIMIT;
      b.strike(u,unit,repeaterFinisher?unit.hp:unit.hp*REPEATER_DAMAGE,
        {shieldFace:null,armorPiercing:true,feedback:'repeaterStorm',echo:false,damageMode:'fixed',repeaterFinisher});
    }
  };
  for(const pea of skill.peas)movePea(b,pea,dt,skill,scan);
}

export function tickRepeater(b,u,dt){
  if(u.star===5){tickStorm(b,u,dt);return;}
  if(!b.canBasicAttack(u)){delete u.repeaterFollow;return;}
  const attack=b.attackContext(u);
  if(u.repeaterFollow){
    if(!ready(b.time,u.repeaterFollow.at))return;
    fire(b,u,u.repeaterFollow.attack,u.repeaterFollow.target);
    delete u.repeaterFollow;
    return;
  }
  if(u.star>=3&&b.canMove(u)&&ready(b.time,u.repeaterMoveAt??.7)){
    const cells=freeCells(b,u).filter(cell=>cell.col!==columnAt(u.x)||cell.lane!==Math.round(u.lane));
    if(cells.length){move(b,u,choose(b,cells),true);u.repeaterMoveAt=b.time+1;}
  }
  if(u.cooldown>EPS||!aim(b,u,attack).length)return;
  b.beginAbility(u);
  u.classicActionAt=b.time;
  b.emit('classicPlantAction',{id:u.id,kind:REPEATER,x:u.x,lane:u.lane});
  const target=fire(b,u,attack);
  u.repeaterFollow={at:b.time+.26,attack,target};
  u.cooldown=u.interval;
}

export function stepRepeaterBolt(b,shot,enemies,dt){
  shot.z??=laneZ(shot.startLane);
  const dx=shot.targetX-shot.startX,dz=laneZ(shot.targetLane)-laneZ(shot.startLane);
  const speed=9.5/Math.max(.01,Math.hypot(dx,dz));
  shot.vx??=dx*speed;shot.vz??=dz*speed;
  const mx=shot.vx*dt,mz=shot.vz*dt;
  let nearest=Infinity,victim;
  for(const unit of enemies){
    const dist=radialContactDistance(unit,shot.x,shot.z,mx,mz);
    if(dist<nearest){nearest=dist;victim=unit;}
  }
  if(victim){b.impact(shot,victim);shot.done=true;return;}
  shot.x+=mx;shot.z+=mz;
  if(shot.t>=2||Math.abs(shot.x)>8||Math.abs(shot.z)>6.5)shot.done=true;
}

export function plantRepeaterMine(b,shot,target){
  if(shot.star!==4||b.rng()>=.10||isAirborne(target,b.time))return;
  const lane=Math.round(target.lane),col=columnAt(target.x),cell={lane,col};
  if(lane<0||lane>=RULES.lanes||doomBlocksPlant(b,[cell])||
    b.units.some(unit=>unit.hp>0&&unit.abilityId===POTATO_MINE&&coversCell(unit,cell)))return;
  const mine=b.addUnit(shot.team,POTATO_MINE,3,lane,col);
  b.emit('plant',{id:mine.id,x:mine.x,lane,kind:POTATO_MINE,star:3});
}

export function stepRepeaterVines(b){
  b.repeaterVines=b.repeaterVines.filter(vine=>{
    if(ready(b.time,vine.until))return false;
    const contacts=b.units.filter(unit=>unit.hp>0&&unit.team!==vine.team&&!isAirborne(unit,b.time)&&coversCell(unit,vine));
    for(const unit of contacts)if(!vine.contacts.includes(unit.id))b.applyStatus(unit,{kind:'bind',duration:1.5,source:vine.source});
    vine.contacts=contacts.map(unit=>unit.id);
    return true;
  });
}

export function configureRepeaterTargets(b,u){
  const opposing=u.team==='plants'?'zombies':'plants';
  const cells=u.star===1?[[4,4]]:[[4,2],[4,4],[3,3],[5,4],[3,5],[5,5]];
  for(const [lane,col] of cells){
    const unit=b.addUnit(opposing,opposing==='plants'?'pea':'normal',1,lane,u.direction>0?col:RULES.cols-1-col);
    Object.assign(unit,{hp:2600,maxHp:2600,speed:u.star>=3&&opposing==='zombies'?.9:0,damage:0,range:0,cooldown:90,abilityId:'bite'});
    if(u.star===5&&lane===4&&col===4)unit.hp=1.15;
  }
}
