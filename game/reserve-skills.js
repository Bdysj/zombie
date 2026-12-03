import {RULES,cellX} from './config.js';
import {RESERVE_PLANTS,RESERVE_ZOMBIES} from './reserve-cards.js';
import {columnAt,laneGap,xGap} from './board-occupancy.js';
import {EFFECTS,isAirborne,statusOf} from './statuses.js';
import {BACKUP_DANCER as BACKUP,tickBackupDancer} from './backup-dancer-skill.js';
import {DOLPHIN_RIDER,tickDolphin} from './dolphin-skill.js';
import {DANCE_KING,tickDanceKing} from './dance-king-skill.js';
import {SNORKEL,tickSnorkel} from './snorkel-skill.js';
import {JACK,tickJack} from './jack-skill.js';
import {FLAG,tickFlag} from './flag-skill.js';

const EPS=1e-8;
const id=slug=>'classic-'+slug;
const COFFEE=id('coffee-bean'),SQUASH=id('squash'),CHERRY=id('cherry-bomb'),PEPPER=id('jalapeno');
const KELP=id('tangle-kelp'),GRAVE=id('grave-buster'),HYPNO=id('hypno-shroom'),ICE=id('ice-shroom');
const close=(a,b,range)=>laneGap(a,b)===0&&xGap(a,b)<=range;
const nearby=(a,b)=>laneGap(a,b)<=1&&xGap(a,b)<=RULES.cell+.1;
const nearest=(u,targets)=>targets.sort((a,c)=>xGap(u,a)-xGap(u,c)||a.id-c.id)[0];
const wakeStatuses=(b,u)=>u.frostPrison?[]:['stun','freeze'].map(kind=>statusOf(u,kind,b.time)).filter(Boolean);
const allies=(b,u)=>b.units.filter(z=>z!==u&&z.hp>0&&z.team===u.team&&nearby(u,z));

function animate(b,u,kind){
 u.reserveActionAt=b.time;
 b.emit('attack',{id:u.id,kind,x:u.x,lane:u.lane});
}

function startCast(b,u,kind,windup,position=u,targetId){
 b.beginAbility(u);
 animate(b,u,kind);
 u.cooldown=u.interval;
 u.reserveCast={kind,started:b.time,until:b.time+windup,x:position.x,lane:position.lane,targetId};
}

function finish(b,u,cast){
 delete u.reserveCast;
 u.reserveFinished=cast.kind;
 b.emit('reserveImpact',{id:u.id,kind:cast.kind,x:cast.x,lane:cast.lane});
 if(!u.invulnerable)b.hit(u,u.hp,{source:u.id,execute:true});
}

function plantTarget(b,u,kind,attack){
 const targets=b.targets(attack);
 if(kind===COFFEE)return allies(b,u).find(z=>wakeStatuses(b,z).length);
 if(kind===GRAVE)return b.doomCraters.find(c=>!c.full&&c.until>b.time&&nearby(u,c));
 if(kind===ICE)return targets[0];
 if(kind===CHERRY)return targets.find(z=>nearby(u,z));
 if(kind===HYPNO)return nearest(u,targets.filter(z=>z.type&&!z.reserveCharm&&!z.charge&&!z.grabbedBy&&close(u,z,u.range)));
 return nearest(u,targets.filter(z=>close(u,z,u.range)&&(kind!==KELP||!isAirborne(z,b.time))));
}

function charm(b,u,target){
 if(!target?.type||target.hp<=0||target.team===u.team||b.arrangeLocked(target,{interruptMelee:true}))return false;
 target.reserveCharm={team:target.team,direction:target.direction,until:b.time+5};
 b.cancelSkill(target);
 target.team=u.team;
 target.direction=-target.direction;
 return true;
}

export function restoreReserveCharm(b,u){
 const state=u.reserveCharm;
 if(!state||state.until>b.time+EPS)return;
 b.cancelSkill(u);
 if(state.special){
  const duration=b.time-state.started;
  for(const key of Object.keys(u))if(key.endsWith('ReadyAt')&&u[key]>state.started)u[key]+=duration;
 }
 Object.assign(u,{team:state.team,direction:state.direction});
 delete u.reserveCharm;
}

export function tickReservePlant(b,u){
 const kind=u.abilityId;
 const attack=b.attackContext(u,kind===HYPNO||kind===KELP);
 const cast=u.reserveCast;
 if(!cast){
  if(u.cooldown>EPS)return;
  const target=plantTarget(b,u,kind,attack);
  if(!target)return;
  const position=kind===SQUASH?{x:cellX(columnAt(target.x)),lane:Math.round(target.lane)}:
   kind===GRAVE?target:u;
  startCast(b,u,kind,RESERVE_PLANTS[kind].windup,position,target.id);
  return;
 }
 if(cast.until>b.time+EPS)return;
 const target=b.units.find(z=>z.id===cast.targetId&&z.hp>0);
 if(kind===COFFEE){
  if(!target||target.team!==u.team||!nearby(u,target)||!wakeStatuses(b,target).length){delete u.reserveCast;return;}
  for(const status of wakeStatuses(b,target))b.statuses.remove(target,status.kind,status.source);
  Object.assign(cast,{x:target.x,lane:target.lane});
 }else if(kind===GRAVE){
  const crater=b.doomCraters.find(c=>c.id===cast.targetId&&!c.full&&c.until>b.time);
  if(!crater){delete u.reserveCast;return;}
  b.doomCraters=b.doomCraters.filter(c=>c!==crater);
 }else if(kind===HYPNO){
  if(!target||!close(u,target,u.range+.2)||!charm(b,u,target)){delete u.reserveCast;return;}
 }else{
  const victims=b.targets(attack).filter(z=>{
   if(kind===SQUASH)return close(cast,z,.74)&&!isAirborne(z,b.time);
   if(kind===CHERRY)return nearby(cast,z);
   if(kind===PEPPER)return laneGap(u,z)===0;
   if(kind===KELP)return z===target&&close(u,z,u.range+.2)&&!isAirborne(z,b.time);
   return true;
  });
  for(const enemy of victims){
   const source=u.id,damage=b.damage(u);
   const status=kind===ICE?EFFECTS.freeze(2.5,{source}):kind===PEPPER?EFFECTS.burn(2,{source,damagePerSecond:damage*.16}):
    kind===KELP?EFFECTS.bind(2,{source}):undefined;
   b.strike(u,enemy,damage,{shieldFace:'top',status});
  }
 }
 if(kind===SQUASH){u.x=cast.x;u.lane=cast.lane;u.col=columnAt(u.x);}
 finish(b,u,cast);
}

export function tickReserveZombie(b,u){
 const kind=u.type;
 if(kind===BACKUP){tickBackupDancer(b,u);return;}
 if(kind===DOLPHIN_RIDER){tickDolphin(b,u);return;}
 if(kind===DANCE_KING){tickDanceKing(b,u);return;}
 if(kind===SNORKEL){tickSnorkel(b,u);return;}
 if(kind===JACK){tickJack(b,u);return;}
 if(kind===FLAG){tickFlag(b,u);return;}
 const melee=b.attackContext(u,true);
 const enemies=b.targets(melee).filter(z=>laneGap(u,z)===0&&!z.grabbedBy);
 const target=nearest(u,enemies.filter(z=>close(u,z,u.range)));
 if(u.cooldown>EPS||u.autoSkillTarget)return;
 if(!target)return;
 b.beginAbility(u);
 animate(b,u,kind);
 u.cooldown=u.interval;
 u.mode='bite';
 b.strike(u,target,b.damage(u));
}

export function configureReserveTargets(b,u){
 b.units=[u];
 u.invulnerable=false;
 const kind=RESERVE_PLANTS[u.abilityId]?u.abilityId:u.type;
 const team=u.team==='plants'?'zombies':'plants';
 const target=b.addUnit(team,team==='zombies'?'normal':'pea',1,u.lane,u.col+u.direction);
 target.x=u.x+u.direction*(kind===SQUASH?1.4:.7);
 Object.assign(target,{speed:0,cooldown:30,maxHp:1200,hp:1200});
 if(kind===COFFEE){
  const ally=b.addUnit(u.team,'nut',1,u.lane-1,u.col);
  b.applyStatus(ally,EFFECTS.stun(10,{source:target.id}));
 }
 if(kind===GRAVE)b.doomCraters.push({id:b.nextId++,lane:u.lane-1,col:u.col,x:u.x,start:b.time,until:b.time+15,contacts:[]});
 if(RESERVE_ZOMBIES[kind])b.lab.resetAt=b.time+10;
}
