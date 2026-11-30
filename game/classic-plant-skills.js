import {RULES,ZOMBONI_ZOMBIE,cellX,laneZ} from './config.js';
import {CLASSIC_PLANTS} from './classic-plants.js';
import {columnAt,footprintRadius,freeBoardCell,laneDistance,laneGap,xDistance,xGap} from './board-occupancy.js';
import {startKnock} from './knock-motion.js';
import {isAirborne,statusOf} from './statuses.js';
import {STAR_DIRECTIONS} from './starfruit-skill.js';

const EPSILON=1e-8;
const TORCH='classic-torchwood';
const SUN_WARMUP=3;
const behaviorOf=unit=>CLASSIC_PLANTS[unit.abilityId]?.behavior;
const adjacent=(u,target)=>Math.abs(u.lane-target.lane)+Math.abs(columnAt(u.x)-columnAt(target.x))<=1;

function action(b,u,{x=u.x,lane=u.lane,label='',amount}={}){
  u.classicActionAt=b.time;
  b.emit('classicPlantAction',{id:u.id,kind:u.abilityId,x,lane,label,amount});
}

function activate(b,u,target){
  b.beginAbility(u);
  u.cooldown=u.interval;
  action(b,u,target);
}

function boltTarget(u,enemies,lane,direction,attack){
  return enemies.filter(z=>laneDistance(z,lane)===0&&xDistance(z,u.x)<=u.range&&
    (attack.blindOrigin||(z.x-u.x)*direction>=-.22-footprintRadius(z)*RULES.cell))
    .sort((a,b)=>xDistance(a,u.x)-xDistance(b,u.x)||a.id-b.id)[0];
}

function fireBolt(b,u,{targetId,lane,direction,attack,airborne,damage}){
  const target=b.projectileTarget(targetId,attack);
  b.launch(u,target,'bolt',attack,{lane,direction,damage,maxDistance:u.range,altitude:airborne,announce:false});
}

function tickBolt(b,u,spec){
  if(!b.canBasicAttack(u)){delete u.classicBurst;return;}
  const attack=b.attackContext(u);
  const enemies=b.basicProjectileTargets(attack);
  u.classicHiding=Boolean(spec.hideAt&&enemies.some(z=>laneGap(z,u)===0&&xGap(z,u)<=spec.hideAt));
  if(u.classicHiding){delete u.classicBurst;return;}
  const burst=u.classicBurst;
  if(burst){
    while(burst.shots.length&&burst.shots[0].at<=b.time+EPSILON)fireBolt(b,u,burst.shots.shift());
    if(!burst.shots.length)delete u.classicBurst;
  }
  if(u.cooldown>EPSILON)return;
  const lanes=spec.sideLanes&&!attack.blindOrigin?[u.lane-1,u.lane,u.lane+1].filter(lane=>lane>=0&&lane<RULES.lanes):[u.lane];
  const air=spec.airPriority?enemies.filter(z=>isAirborne(z,b.time)):null;
  const forward=lanes.map(lane=>{
    const airborne=air&&boltTarget(u,air,lane,u.direction,attack);
    const target=airborne||boltTarget(u,enemies,lane,u.direction,attack);
    return {target,lane,direction:u.direction,airborne:airborne?true:undefined,count:spec.shots??1};
  });
  const rear=spec.rearShots&&!attack.blindOrigin&&boltTarget(u,enemies,u.lane,-u.direction,attack);
  if(rear)forward.push({target:rear,lane:u.lane,direction:-u.direction,count:spec.rearShots});
  if(!forward.some(plan=>plan.target))return;
  activate(b,u);
  const shots=[];
  for(const plan of forward){
    const direction=attack.blindOrigin?Math.sign(plan.target.x-u.x)||u.direction:plan.direction;
    const shot={targetId:plan.target?.id,lane:plan.lane,direction,attack,airborne:plan.airborne,
      damage:b.damage(u)*(plan.airborne?1.5:1)};
    fireBolt(b,u,shot);
    for(let i=1;i<plan.count;i++)shots.push({...shot,at:b.time+i*.13});
  }
  if(shots.length)u.classicBurst={shots:shots.sort((a,b)=>a.at-b.at)};
}

function tickStar(b,u,attack){
  if(!b.canBasicAttack(u)||!b.basicProjectileTargets(attack).length)return;
  activate(b,u);
  for(const [x,z] of STAR_DIRECTIONS){
    const scale=9/Math.hypot(x,z);
    b.projectiles.push({id:b.nextId++,source:u.id,team:u.team,kind:u.abilityId,mode:'radial',attack,
      x:u.x,z:laneZ(u.lane),vx:x*u.direction*scale,vz:z*scale,t:0,damage:b.damage(u),missed:!b.rollBasicHit(u)});
  }
}

function tickArea(b,u,spec){
  if(!b.canBasicAttack(u))return;
  const attack=b.attackContext(u,true);
  if(spec.ground&&attack.airborne)return;
  const victims=b.targets(attack).filter(z=>laneGap(z,u)<=(spec.rows??0)&&xGap(z,u)<=u.range&&
    (!spec.forward||attack.blindOrigin||(z.x-u.x)*u.direction>=-.22-footprintRadius(z)*RULES.cell))
    .sort((a,c)=>xGap(a,u)-xGap(c,u)||a.id-c.id).slice(0,spec.limit);
  if(!victims.length)return;
  activate(b,u);
  for(const target of victims){
    const amount=b.damage(u)*(spec.vehicleCounter&&target.type===ZOMBONI_ZOMBIE?2:1);
    b.basicStrike(u,target,amount);
  }
}

function tickWind(b,u,attack){
  if(u.classicRetireAt)return;
  const targets=b.targets(attack).filter(z=>laneGap(z,u)<=1&&xGap(z,u)<=u.range&&
    (attack.blindOrigin||(z.x-u.x)*u.direction>=0)&&b.canMove(z)&&!z.grabbedBy&&!z.charge);
  if(!targets.length)return;
  activate(b,u);
  for(const target of targets){
    const col=columnAt(target.x),lane=Math.round(target.lane);
    const landing=[2,1].map(distance=>({lane,col:col+distance*u.direction}))
      .find(cell=>freeBoardCell(b,target,cell));
    if(landing)startKnock(b,u,target,landing,{kind:'classicWind',duration:.5,stun:.45});
    else b.applyStatus(target,{kind:'stun',duration:.8,source:u.id});
  }
  if(!u.invulnerable)u.classicRetireAt=b.time+1.15;
}

function tickSupport(b,u,spec){
  const allies=b.units.filter(z=>z.team===u.team&&z.hp>0&&z.kind&&adjacent(u,z)&&!z.vineSwallow);
  if(spec.action==='light'){
    const targets=allies.map(z=>[z,statusOf(z,'blind',b.time)]).filter(([,blind])=>blind);
    if(!targets.length)return;
    activate(b,u);
    for(const [target,blind] of targets)b.statuses.remove(target,'blind',blind.source);
    return;
  }
  const rawAmount=Math.round(spec.amount*(1+.25*(u.star-1)));
  const amount=spec.action==='heal'?rawAmount:b.balance.shieldValue(rawAmount);
  const friends=allies.filter(z=>z.id!==u.id);
  if(spec.action==='heal'){
    const target=friends.filter(z=>z.hp<z.maxHp).sort((a,c)=>a.hp/a.maxHp-c.hp/c.maxHp||a.id-c.id)[0];
    if(!target)return;
    const healed=Math.min(amount,target.maxHp-target.hp);
    target.hp+=healed;
    activate(b,u,{x:target.x,lane:target.lane,label:'恢复',amount:Math.round(healed)});
  }else{
    const target=friends.filter(z=>(z.classicWard??0)<amount).sort((a,c)=>a.hp/a.maxHp-c.hp/c.maxHp||a.id-c.id)[0];
    if(!target)return;
    const gained=amount-(target.classicWard??0);
    target.classicWard=amount;
    target.classicWardMax=amount;
    activate(b,u,{x:target.x,lane:target.lane,label:'护盾',amount:gained});
  }
}

export function tickClassicPlant(b,u,spec){
  if(spec.action==='bolt'){tickBolt(b,u,spec);return;}
  if(u.cooldown>EPSILON)return;
  if(spec.action==='sun'){
    u.classicGrowthAt??=b.time;
    if(b.rush||b.time-u.classicGrowthAt<SUN_WARMUP-EPSILON)return;
    const amount=spec.amount+(b.time-u.classicGrowthAt>=(spec.growAfter??Infinity)-EPSILON?1:0);
    b.economy[u.team]+=amount;
    activate(b,u,{label:'金币',amount});
  }else if(spec.action==='area')tickArea(b,u,spec);
  else if(spec.action==='star')tickStar(b,u,b.attackContext(u));
  else if(spec.action==='wind')tickWind(b,u,b.attackContext(u));
  else if(['heal','ward','light'].includes(spec.action))tickSupport(b,u,spec);
}

export function amplifyPea(b,shot,fromX,toX){
  if(shot.ignited||!(shot.kind==='pea'||CLASSIC_PLANTS[shot.kind]?.behavior.pea))return;
  const torch=b.units.find(u=>u.abilityId===TORCH&&u.team===shot.team&&u.hp>0&&u.rebirthLeft<=0&&
    u.lane===shot.lane&&b.canAttack(u)&&isAirborne(u,b.time)===Boolean(shot.lifted)&&
    u.x>=Math.min(fromX,toX)&&u.x<=Math.max(fromX,toX));
  if(!torch)return;
  shot.damage*=1.5;
  shot.ignited=true;
  action(b,torch);
  b.emit('classicPeaIgnite',{x:torch.x,lane:torch.lane});
}

export function classicDamage(b,u,amount,{source,direct,defense=1}){
  const spec=behaviorOf(u);
  if(spec?.brace&&direct&&b.statuses.damageFactor(u,b.time)>=1){
    if(b.time-(u.classicActionAt??-Infinity)>.6)action(b,u);
    amount*=1-spec.brace*defense;
  }
  if(spec?.vehicleCounter&&b.units.some(z=>z.id===source&&z.type===ZOMBONI_ZOMBIE&&z.abilityId==='crush'))amount*=1-.5*defense;
  const shield=Math.min(amount,u.classicWard??0);
  if(shield)u.classicWard-=shield;
  return {amount,shield:shield*defense};
}

export function repelWithGarlic(b,u,source){
  if(u.abilityId!=='classic-garlic'||!b.canAttack(u)||u.cooldown>EPSILON)return;
  const attacker=b.units.find(z=>z.id===source&&z.type&&z.hp>0&&z.team!==u.team);
  if(!attacker||!b.canMove(attacker)||attacker.grabbedBy||attacker.charge||
    laneGap(attacker,u)!==0||xGap(attacker,u)>.95||isAirborne(attacker,b.time))return;
  const col=columnAt(attacker.x),lane=Math.round(attacker.lane);
  const landing=[lane-1,lane+1].map(row=>({lane:row,col})).find(cell=>freeBoardCell(b,attacker,cell));
  if(!landing)return;
  startKnock(b,u,attacker,landing,{kind:'classicGarlic',duration:.35,airborne:false,stun:.3});
  activate(b,u);
}

export function finishClassicWind(b,u){
  if(u.classicRetireAt>b.time+EPSILON||u.frostPrison||u.vineSwallow)return;
  if(b.hit(u,u.hp,{source:u.id,execute:true})&&u.hp<=0)delete u.classicRetireAt;
}

export function configureClassicTargets(b,host,spec){
  b.units=[host];
  b.lab.resetAt=b.time+(spec.growAfter?37:spec.action==='sun'?15:7);
  host.cooldown=0;
  host.hp=host.maxHp;
  delete host.classicGrowthAt;
  delete host.classicActionAt;
  delete host.classicBurst;
  const near=spec.action==='react'||spec.action==='area';
  const enemyTeam=host.team==='plants'?'zombies':'plants';
  const clamp=(value,max)=>Math.max(0,Math.min(max-1,value));
  const addTarget=(lane,col)=>{
    const type=enemyTeam==='zombies'?(spec.vehicleCounter?ZOMBONI_ZOMBIE:'normal'):'pea';
    const target=b.addUnit(enemyTeam,type,1,clamp(lane,RULES.lanes),clamp(col,RULES.cols));
    target.hp=target.maxHp=600;
    target.speed=0;
    if(spec.action!=='react')target.cooldown=30;
    return target;
  };
  const target=addTarget(host.lane,host.col+host.direction*(near?1:2));
  if(near)target.x=host.x+host.direction*(spec.ground?.52:.72);
  if(spec.action==='react')host.invulnerable=false;
  if(spec.sideLanes)for(const row of [-1,1])addTarget(host.lane+row,target.col);
  if(spec.rearShots)addTarget(host.lane,host.col-host.direction*2);
  if(spec.airPriority)b.applyStatus(target,{kind:'weightless',duration:20,source:host.id});
  if(spec.action==='star'){
    target.lane=clamp(host.lane+2,RULES.lanes);
    target.x=host.x+host.direction*RULES.cell*2;
  }
  if(!['heal','ward','light','torch'].includes(spec.action))return;
  const col=spec.action==='torch'?host.col-host.direction:host.col;
  const lane=spec.action==='torch'?host.lane:host.lane-1;
  const ally=b.addUnit(host.team,'pea',1,clamp(lane,RULES.lanes),clamp(col,RULES.cols));
  if(spec.action==='heal')ally.hp*=.55;
  if(spec.action==='light')b.applyStatus(ally,{kind:'blind',duration:15,source:target.id});
}
