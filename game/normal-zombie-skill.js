import {RULES} from './config.js';
import {zombieSkillCatalog} from './zombie-skill-catalog.js';
export const normalProfile=star=>zombieSkillCatalog.normal.stars[Math.max(1,Math.min(5,star))-1];
export function normalStats(base,star){const p=normalProfile(star);return {maxHp:base.hp*Math.pow(1.55,star-1),damage:base.damage*p.attackDamageMultiplier,interval:1/p.attackRateMultiplier,speed:base.speed*p.moveSpeedMultiplier};}
const valid=p=>p&&p.hp>0&&p.kind&&!p.invulnerable&&p.rebirthLeft<=0&&p.skill?.kind!=='nut';
const ahead=(u,p)=>(p.x-u.x)*u.direction;
const inRange=(u,p,s)=>valid(p)&&ahead(u,p)>=-1e-8&&ahead(u,p)<=s.grabHorizontalRangeCells*RULES.cell+1e-8&&Math.abs(p.lane-u.lane)<=s.grabLaneRadius;
export function endGrab(b,u,cancel=false){
 const s=u.grab;if(!s)return;const p=b.units.find(p=>p.id===s.targetId);
 if(p?.grabbedBy===u.id){delete p.grabbedBy;p.lane=Math.max(0,Math.min(RULES.lanes-1,Math.round(p.lane)));p.col=Math.max(0,Math.min(RULES.cols-1,Math.round((p.x-RULES.firstX)/RULES.cell)));}
 b.emit(cancel?'pullCancel':'pullEnd',{id:u.id,targetId:s.targetId,x:u.x,lane:u.lane});u.grab=null;u.grabCooldown=4;u.biteTarget=null;u.cooldown=u.interval;u.mode='walk';
}
export function tickNormalZombie(b,u,dt){
 u.grabCooldown=Math.max(0,(u.grabCooldown||0)-dt);u.cooldown=Math.max(0,u.cooldown-dt);
 if(u.rebirthLeft>0||b.time<u.frozenUntil){endGrab(b,u,true);return;}
 if(u.grab){
  const s=u.grab,p=b.units.find(p=>p.id===s.targetId);s.age+=dt;
  if(!valid(p)||(p.grabbedBy&&p.grabbedBy!==u.id)){endGrab(b,u,true);return;}
  if(s.age>=.45&&!s.contact){
   if(!inRange(u,p,normalProfile(s.star))){endGrab(b,u,true);return;}
   s.contact=true;p.grabbedBy=u.id;s.fromX=p.x;s.fromLane=p.lane;s.toX=u.x+u.direction*.7;s.toLane=u.lane;
   b.emit('pullStart',{id:u.id,targetId:p.id,x:p.x,lane:p.lane});
  }
  if(s.contact){
   const t=Math.min(1,Math.max(0,(s.age-.45)/.55));s.progress=t;
   p.x=s.fromX+(s.toX-s.fromX)*t;p.lane=s.fromLane+(s.toLane-s.fromLane)*t;
   if(t>0&&!s.rolled){s.rolled=true;s.execute=s.star===5&&b.rng()<normalProfile(s.star).collisionExecuteChance;}
   if(t>=.5&&s.execute&&!s.executed){s.executed=true;b.emit('pullCollisionExecute',{id:u.id,targetId:p.id,x:p.x,lane:p.lane});b.hit(p,p.hp,{source:u.id,front:false});endGrab(b,u);return;}
   if(t>=1){p.lane=u.lane;u.mode='bite';}
  }
  if(s.age>=1.2)endGrab(b,u);return;
 }
 const enemies=b.enemies(u).filter(valid),contact=enemies.filter(p=>p.lane===u.lane&&Math.abs(p.x-u.x)<=.8).sort((a,c)=>Math.abs(a.x-u.x)-Math.abs(c.x-u.x)||a.id-c.id)[0];
 if(contact){
  u.direction=Math.sign(contact.x-u.x)||u.direction;u.mode='bite';
  if(u.biteTarget!==contact.id){u.biteTarget=contact.id;u.cooldown=u.interval;}
  else if(u.cooldown<=1e-8){b.hit(contact,u.damage,{source:u.id});b.emit('attack',{id:u.id,x:u.x,lane:u.lane});u.cooldown=u.interval;}
  return;
 }
 u.biteTarget=null;const profile=normalProfile(u.star);
 if(!profile.grabEnabled||u.grabCooldown>0)return;
 const target=enemies.filter(p=>!p.grabbedBy&&inRange(u,p,profile)).sort((a,c)=>ahead(u,a)-ahead(u,c)||Math.abs(a.lane-u.lane)-Math.abs(c.lane-u.lane)||a.id-c.id)[0];
 if(target){u.grab={star:u.star,targetId:target.id,age:0,fromX:target.x,fromLane:target.lane,contact:false,rolled:false,executed:false};u.mode='grab';b.emit('grabStart',{id:u.id,targetId:target.id,x:u.x,lane:u.lane});}
}
