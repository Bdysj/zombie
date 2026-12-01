import {captureShieldProjectile} from './shield-zombie-skill.js';
import {popOriginalBalloon} from './balloon-skill.js';
import {RULES,laneZ} from './config.js';
import {footprintRadius,laneDistance,radialContactDistance} from './board-occupancy.js';
import {EFFECTS} from './statuses.js';

export const CACTUS='classic-cactus';
// The body-only attack atlas reaches its forward release here.
export const CACTUS_RELEASE_FRAME=16;
export const CACTUS_FRAMES=24;
export const CACTUS_MUZZLE={x:158/240,y:60/136};
const EPS=1e-8;
const WINDUP=.22;
const CHARGE=4;
const RECOVERY=.105;
const VOLLEY_SPEED=15;
const DRAIN_TIME=.85;
const DARKEN_TIME=3;
const RECOVERY_TIME=2;
const PASSES=6;
const VISITS=3;
const forward=(shot,target)=>(target.x-shot.startX)*shot.direction>(shot.star===5?-EPS:EPS);
const point=unit=>({x:unit.x,z:laneZ(unit.lane)});
const span=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
const ready=(time,at)=>time+EPS>=at;

export function cactusSkillInfo(star){
  return [null,
    {name:'穿刺尖针',timing:'按基础攻击间隔发射',steps:['沿本路向前发射尖针','一根针依次穿透多个敌人','每次命中附加4秒出血']},
    {name:'乱针连射',timing:'每秒3根',steps:['侦测到前方敌人时，向前方随机位置发射','尖针穿透沿途敌人并附加出血']},
    {name:'回旋巨刺',timing:'每6秒发射1根',steps:['巨刺追踪目标并往返穿插3回','沿出刺惯性转弯，换到下一名目标，最多轮换3次','目标不足时重复寻找，每次命中叠加4秒出血']},
    {name:'三重回旋',timing:'每8秒连发3根',steps:['连续发射三根可独立追踪的巨刺','每根巨刺往返穿插、换目标，最后碎裂']},
    {name:'血色针雨',timing:'蓄力4秒 → 穿透尖刺 → 暗红渐变3秒',steps:['先后仰收身蓄力，向前俯冲时朝前方射出尖刺','命中者逐渐变为深暗红，随后急速失血至10点，2秒内恢复原色','同一弹道共用一根尖刺，每个目标有40%概率被扣至0并化为灰烬'],note:'每轮发射间隔10秒。'},
  ][star];
}

function cast(b,u,mode,attack,vector={}){
  const {x,z}=point(u);
  const s={id:b.nextId++,source:u.id,team:u.team,kind:CACTUS,star:u.star,mode,
    x,z,lane:u.lane,startX:x,startLane:u.lane,startZ:z,t:0,damage:b.damage(u),
    launchedAt:b.time,direction:u.direction,vx:u.direction*11,vz:0,hitIds:[],attack,...vector};
  if(u.star<=2)s.missed=!b.rollBasicHit(u);
  b.projectiles.push(s);
  b.emit('fire',{id:s.id,source:u.id,kind:CACTUS,startX:x,lane:u.lane});
  return s;
}

function vector(dx,dz,speed){
  const dist=Math.hypot(dx,dz)||1;
  return {vx:dx/dist*speed,vz:dz/dist*speed};
}

function volley(b,u,attack,targets){
  const rays=[],origin=point(u);
  for(const target of targets.sort((a,c)=>span(origin,point(a))-span(origin,point(c))||a.id-c.id)){
    if(rays.some(ray=>radialContactDistance(target,origin.x,origin.z,ray.vx*2,ray.vz*2)<Infinity))continue;
    const dx=target.x-origin.x,dz=laneZ(target.lane)-origin.z;
    rays.push(vector(dx||(!dz?u.direction:0),dz,VOLLEY_SPEED));
  }
  for(const ray of rays)cast(b,u,'cactusSpike',attack,ray);
}

function attackTargets(u,enemies){
  if(u.star===3||u.star===4)return enemies;
  const front=enemies.filter(unit=>forward({startX:u.x,direction:u.direction,star:u.star},unit));
  return u.star===1?front.filter(unit=>laneDistance(unit,u.lane)===0):front;
}

function fire(b,u,attack,targets){
  u.cactusReleasedAt=b.time;
  b.emit('attack',{id:u.id,kind:CACTUS,x:u.x,lane:u.lane,star:u.star});
  if(u.star===5){volley(b,u,attack,targets);return;}
  if(u.star>=3){
    cast(b,u,'cactusHunt',attack);
    return;
  }
  const aim=u.star===1?{vx:u.direction*11,vz:0}:vector(
    u.direction*Math.max(.75,Math.abs((u.direction>0?7.25:-7.25)-u.x))*(.48+b.rng()*.52),
    laneZ(b.rng()*(RULES.lanes-1))-laneZ(u.lane),13);
  cast(b,u,'cactusSpike',attack,aim);
}

export function tickCactus(b,u){
  if(u.star<=2&&!b.canBasicAttack(u)){delete u.cactusCast;return;}
  const cast=u.cactusCast;
  if(cast){
    if(!ready(b.time,cast.releaseAt))return;
    const targets=attackTargets(u,b.targets(cast.attack));
    if(targets.length)fire(b,u,cast.attack,targets);
    if(--cast.remaining===0)delete u.cactusCast;
    else{
      cast.releaseAt+=.33;
      cast.start=cast.releaseAt-WINDUP;
    }
    return;
  }
  if(u.cooldown>EPS)return;
  const attack=b.attackContext(u);
  if(!attackTargets(u,b.targets(attack)).length)return;
  b.beginAbility(u);
  u.cooldown=[0,u.interval,1/3,6,8,10][u.star];
  u.cactusCast={start:b.time,releaseAt:b.time+(u.star===5?CHARGE:WINDUP),attack,remaining:u.star===4?3:1};
}

export function cactusAttackFrame(u,time){
  const cast=u.cactusCast;
  if(cast&&time>=cast.start-EPS){
    if(u.star===5){
      const draw=Math.min(1,(time-cast.start)/.62);
      const thrust=Math.max(0,1-(cast.releaseAt-time)/.36);
      return Math.min(CACTUS_RELEASE_FRAME,11*draw+(CACTUS_RELEASE_FRAME-11)*thrust);
    }
    return Math.min(CACTUS_RELEASE_FRAME,(time-cast.start)/WINDUP*CACTUS_RELEASE_FRAME);
  }
  const age=time-(u.cactusReleasedAt??-Infinity);
  if(age>=0&&age<RECOVERY)return CACTUS_RELEASE_FRAME+(CACTUS_FRAMES-CACTUS_RELEASE_FRAME)*age/RECOVERY;
  return null;
}

function pierce(b,s,unit){
  popOriginalBalloon(b,unit);
  const caster=b.units.find(u=>u.id===s.source)??{id:s.source,x:s.startX};
  if(s.star===5){
    if(unit.cactusWound)return;
    const execute=b.rng()<.4;
    unit.cactusWound={start:b.time,drainAt:b.time+DARKEN_TIME,restoreAt:b.time+DARKEN_TIME+DRAIN_TIME,
      until:b.time+DARKEN_TIME+DRAIN_TIME+RECOVERY_TIME,source:s.source,execute};
    if(caster.hp>0)b.applySkillStatus(caster,unit,false);
    return;
  }
  b.strike(caster,unit,s.damage*(s.mode==='cactusHunt'?.45:1),{
    shieldFace:s.vx*unit.direction>0?'rear':'front',
    feedback:'bleed',
    status:EFFECTS.bleed(4,{damagePerSecond:s.damage*.20,stack:true,feedback:'bleed'}),
  });
}

function stepSpike(b,s,enemies,dt){
  const dx=s.vx*dt,dz=s.vz*dt;
  for(const unit of enemies){
    if(!forward(s,unit)||s.hitIds.includes(unit.id)||radialContactDistance(unit,s.x,s.z,dx,dz)===Infinity)continue;
    s.hitIds.push(unit.id);
    if(captureShieldProjectile(b,unit,s)){s.done=true;return;}
    pierce(b,s,unit);
  }
  s.x+=dx;s.z+=dz;
  if(Math.abs(s.x)>8||Math.abs(s.z)>6.4||s.t>=2)s.done=true;
}

function huntLeg(s,target,phase,direction){
  const {x,z}=point(target),offset=(s.passes%2?.21:-.21);
  const extent=.72+footprintRadius(target)*RULES.cell;
  const from={x:s.x,z:s.z};
  const to={x:x+(phase==='cross'?1:-1)*direction*extent,z:z+offset};
  const distance=span(from,to);
  const handle=phase==='cross'?Math.max(.1,distance/3):Math.min(2.65,.78+distance*.27);
  const speed=Math.hypot(s.vx,s.vz)||1;
  return {phase,direction,from,to,center:{x,z},elapsed:0,
    duration:phase==='cross'?Math.max(.15,distance/10):Math.max(.24,(distance+handle*.85)/10),
    p1:{x:from.x+s.vx/speed*handle,z:from.z+s.vz/speed*handle},
    p2:{x:to.x-direction*handle,z:to.z},hit:false};
}

function advanceLeg(s,target,dt){
  const leg=s.leg;
  leg.elapsed+=dt;
  const t=Math.min(1,leg.elapsed/leg.duration),q=1-t;
  const {x,z}=point(target);
  const ox=s.x,oz=s.z;
  const cubic=(key,change)=>q**3*leg.from[key]+3*q*q*t*leg.p1[key]+
    3*q*t*t*(leg.p2[key]+change)+t**3*(leg.to[key]+change);
  s.x=cubic('x',x-leg.center.x);
  s.z=cubic('z',z-leg.center.z);
  const moveX=s.x-ox,moveZ=s.z-oz;
  if(Math.hypot(moveX,moveZ)>EPS){s.vx=moveX/dt;s.vz=moveZ/dt;}
  return {t,ox,oz,moveX,moveZ};
}

function retire(b,s){
  s.done=true;
  b.emit('cactusShatter',{id:s.id,x:s.x,lane:s.z/RULES.laneGap+(RULES.lanes-1)/2});
}

function stepHunt(b,s,enemies,dt){
  if(!enemies.length||s.t>=15){retire(b,s);return;}
  s.visits??=[];
  let target=enemies.find(u=>u.id===s.targetId);
  if(!target||!s.leg){
    if(s.targetId!==undefined)s.visits.push(s.targetId);
    if(s.visits.length===VISITS){retire(b,s);return;}
    const fresh=enemies.filter(u=>!s.visits.includes(u.id));
    const candidates=fresh.length?fresh:enemies.length>1?enemies.filter(u=>u.id!==s.targetId):enemies;
    target=candidates.reduce((best,u)=>!best||span(s,point(u))<span(s,point(best))?u:best,null);
    s.targetId=target.id;
    s.passes=0;
    const direction=Math.abs(s.x-target.x)<.4?(Math.sign(s.vx)||s.direction):Math.sign(target.x-s.x);
    s.leg=huntLeg(s,target,'turn',direction);
  }
  const leg=s.leg;
  const {t,ox,oz,moveX,moveZ}=advanceLeg(s,target,dt);
  if(leg.phase==='cross'&&!leg.hit&&radialContactDistance(target,ox,oz,moveX,moveZ,.36)<Infinity){
    leg.hit=true;
    pierce(b,s,target);
  }
  if(t<1)return;
  if(leg.phase==='turn'){s.leg=huntLeg(s,target,'cross',leg.direction);return;}
  s.passes++;
  if(s.passes<PASSES){s.leg=huntLeg(s,target,'turn',-leg.direction);return;}
  if(s.visits.length+1===VISITS){retire(b,s);return;}
  s.leg=null;
}

export function stepCactusShot(b,s,enemies,dt){
  if(s.mode==='cactusHunt')stepHunt(b,s,enemies,dt);
  else stepSpike(b,s,enemies,dt);
}

export function stepCactusWound(b,unit){
  const wound=unit.cactusWound;
  if(!wound||unit.hp<=0)return;
  if(ready(b.time,wound.until)){delete unit.cactusWound;return;}
  if(wound.drained||!ready(b.time,wound.drainAt))return;
  wound.hp??=unit.hp;
  const floor=wound.execute?0:Math.min(10,wound.hp);
  const progress=Math.min(1,(b.time-wound.drainAt+EPS)/DRAIN_TIME);
  const desired=wound.hp+(floor-wound.hp)*progress;
  const amount=unit.hp-desired;
  if(amount>EPS)b.hit(unit,amount,{source:wound.source,shieldFace:null,cactusDrain:true,cactusAsh:wound.execute&&progress===1});
  if(progress===1)wound.drained=true;
}

export function cactusWoundTint(wound,time){
  if(!wound)return 0;
  const t=time<wound.drainAt?(time-wound.start)/DARKEN_TIME:1-(time-wound.restoreAt)/RECOVERY_TIME;
  const amount=Math.max(0,Math.min(1,t));
  return amount*amount*(3-2*amount);
}

export function configureCactusTargets(b,host){
  b.lab.resetAt=b.time+(host.star===5?21:16);
  const enemy=host.team==='plants'?'zombies':'plants';
  const cells=host.star===1?[[4,2],[4,4],[4,5]]:[[4,2],[6,2],[2,4],[4,5]];
  for(const [lane,col] of cells){
    const unit=b.addUnit(enemy,enemy==='zombies'?'normal':'pea',1,lane,host.direction>0?col:RULES.cols-1-col);
    Object.assign(unit,{hp:1800,maxHp:1800,damage:0,speed:0,cooldown:30});
  }
}
