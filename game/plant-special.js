import {RULES,cellX,laneZ} from './config.js';
import {clampBoardX,columnAt,footprintRadius,laneDistance} from './board-occupancy.js';
import {startKnock} from './knock-motion.js';
import {EFFECTS,isAirborne,statusOf} from './statuses.js';
import {canShareFinale,finaleTargets,lockSharedFinale,releaseSharedFinale,sharedFinaleVictims} from './finale-lock.js';
import {stripMagnetEquipment,hasMagnetEquipment} from './almanac-skills.js';
import {restoreReserveCharm} from './reserve-skills.js';
import {plantSlot} from './plant-layers.js';
import {EPS,launchPlantSkill,shotContacts} from './plant-skill-projectiles.js';
import {isLob} from './projectile-flight.js';
import {stepPlantCardAudioPhase} from './plant-card-audio-phase.js';
import {
  LILY,TORCH,COFFEE,MAGNET,UMBRELLA,IMITATER,SQUASH,CHERRY,KELP,GRAVE,HYPNO,ICE,
  SPECIAL_SPECS,SPECIAL_VERDICT,specialRank,umbrellaLimit,umbrellaRange,borrowedMelee
} from './plant-special-specs.js';

const phaseEvent=(c,extra)=>({id:c.source,castId:c.id,kind:c.kind,star:c.star,x:c.x,lane:c.lane,direction:c.direction,...extra});
const mark=(u,b)=>({id:u.id,x:u.x,lane:u.lane,col:columnAt(u.x),airborne:isAirborne(u,b.time)});
const rank=c=>specialRank(c.kind,c.star);
const ready=(age,at)=>age+EPS>=at;
const boardActive=t=>t.lane>=-.5&&t.lane<RULES.lanes-.5&&t.x>=RULES.defenseX&&t.x<=RULES.spawnX;
const diff=(t,c)=>Math.hypot((t.x-c.x)/RULES.cell,t.lane-c.lane);
const distanceOrder=c=>(a,b)=>diff(a,c)-diff(b,c)||a.id-b.id;

export function specialRange(c,t,r=rank(c).range){
  const margin=footprintRadius(t),rows=laneDistance(t,c.lane);
  const cells=(t.x-c.x)*(c.direction??1)/RULES.cell;
  if(r.radius!==undefined)return Math.hypot(Math.max(0,Math.abs(cells)-margin),rows)<=r.radius+EPS;
  return rows<=r.rows+EPS&&Math.abs(cells)<=r.cols+margin+EPS&&(!r.forward||cells>=-margin-EPS);
}

function enemies(b,c,r,excludeAir=false){
  return b.targets(c.attack).filter(t=>!t.invulnerable&&!t.grabbedBy&&boardActive(t)&&specialRange(c,t,r)&&
    (!(excludeAir||c.kind===KELP||c.kind===SQUASH)||!isAirborne(t,b.time))).sort(distanceOrder(c));
}

function allies(b,c,r=rank(c).range){
  return b.units.filter(t=>t.id!==c.source&&t.hp>0&&t.team===c.team&&specialRange(c,t,r));
}

const ordinaryControl=(b,t,star)=>t.finaleLock||t.frostPrison||t.vineSwallow||t.grabbedBy||statusOf(t,'timeStop',b.time)?[]:
  (t.statuses??[]).filter(e=>e.until>b.time+EPS&&
    (e.kind==='stun'||e.kind==='freeze'||star>=3&&e.kind==='blind'||star>=4&&e.kind==='bind'))
    .sort((a,z)=>z.until-a.until);

function wake(b,c){
  const star=c.star;
  const nearby=allies(b,c);
  const candidates=nearby.map(t=>({t,controls:ordinaryControl(b,t,star)})).filter(v=>v.controls.length)
    .sort((a,d)=>d.controls[0].until-a.controls[0].until||a.t.id-d.t.id);
  const limit=star===1?1:star===2?2:Infinity;
  for(const {t,controls} of candidates.slice(0,limit)){
    for(const status of star===1?controls.slice(0,1):controls)b.statuses.remove(t,status.kind,status.source);
    if(controls.some(s=>s.kind==='freeze')&&!statusOf(t,'freeze',b.time))t.frozenUntil=Math.min(t.frozenUntil??0,b.time);
    b.emit('specialTreat',phaseEvent(c,{x:t.x,lane:t.lane,target:t.id,style:'cleanse'}));
  }
  return candidates[0]?.t;
}

function restoreTeam(b,c,heal=0,shield=0,duration=0){
  let pool=allies(b,c);
  if(c.kind===LILY&&c.star===1){
    pool=pool.filter(t=>t.kind&&plantSlot(t)!=='base'&&t.hp<t.maxHp)
      .sort((a,d)=>Number(Math.round(d.lane)===c.lane&&columnAt(d.x)===c.col&&plantSlot(d)==='main')-
        Number(Math.round(a.lane)===c.lane&&columnAt(a.x)===c.col&&plantSlot(a)==='main')||a.hp/a.maxHp-d.hp/d.maxHp||a.id-d.id)
      .slice(0,1);
  }
  for(const t of pool){
    const amount=Math.min(t.maxHp-t.hp,t.maxHp*heal);
    if(amount>0){t.hp+=amount;b.emit('specialTreat',phaseEvent(c,{x:t.x,lane:t.lane,amount,target:t.id,style:'heal'}));}
    if(shield)b.applyStatus(t,EFFECTS.barrier(duration,{source:c.source,capacity:t.maxHp*shield}));
  }
}

function craters(b,c,r=rank(c).range){
  return b.doomCraters.filter(t=>!t.full&&t.removable!==false&&t.until>b.time+EPS&&specialRange(c,t,r)).sort(distanceOrder(c));
}

function eatCrater(b,c,limit){
  const budget=[1,2,4,6,Infinity][c.star-1];
  const available=craters(b,c,c.star===1?{rows:1,cols:1}:undefined).slice(0,Math.min(limit,budget-(c.cleared??0)));
  if(!available.length)return;
  c.cleared=(c.cleared??0)+available.length;
  b.doomCraters=b.doomCraters.filter(t=>!available.includes(t));
  for(const t of available)b.emit('specialTreat',phaseEvent(c,{x:t.x,lane:t.lane,target:t.id,style:'fill'}));
}

function tryShift(b,c,t,amount,toward=false,side=false){
  if(t.knockFlight||t.finaleLock||!b.canMove(t)||b.blocksMobility(t)||isAirborne(t,b.time))return;
  const d=(Math.sign(t.x-c.x)||c.direction)*(toward?-1:1),margin=footprintRadius(t);
  const lane=Math.round(t.lane);
  if(side){
    const targetLane=lane+(Math.sign(lane-c.lane)||1),col=columnAt(t.x);
    if(targetLane>=margin&&targetLane<RULES.lanes-margin&&!b.placementBlockers(t,targetLane,col,[t]).length)
      startKnock(b,{id:c.source},t,{lane:targetLane,x:t.x},{kind:'specialPlantShift',airborne:false,duration:.38});
    return;
  }
  const to=clampBoardX(t.x+d*amount*RULES.cell,margin);
  let x=t.x;
  const steps=Math.ceil(Math.abs(to-t.x)/.10);
  for(let i=1;i<=steps;i++){
    const next=t.x+(to-t.x)*i/steps;
    if(b.placementBlockers(t,lane,columnAt(next),[t]).length)break;
    x=next;
  }
  if(Math.abs(x-t.x)>.06)startKnock(b,{id:c.source},t,{lane,x},{kind:'specialPlantShift',airborne:false,duration:.31});
}

function applyBurn(b,c,target,ratio){
  const left=rank(c).cap*c.power-(c.paid[target.id]??0);
  const pay=Math.min(ratio*c.power,left);
  if(pay<=EPS||target.hp<=0)return;
  c.paid[target.id]=(c.paid[target.id]??0)+pay;
  b.applyStatus(target,EFFECTS.burn(.5,{source:c.source,damagePerSecond:pay/.5,fixedDps:true,capTick:true,echo:false,
    stack:true,feedback:'specialPlantBurn'}));
}

function strike(b,c,t,hit,origin=c){
  const dmg=Math.min(c.power*hit.ratio,rank(c).cap*c.power-(c.paid[t.id]??0));
  if(dmg<=EPS||t.hp<=0||t.team===c.team)return false;
  if(hit.pull||hit.push||hit.side)tryShift(b,c,t,hit.pull??hit.push??hit.side,!!hit.pull,!!hit.side);
  const statuses=[...(hit.statuses??[])];
  if(hit.ground&&isAirborne(t,b.time)){
    t.groundedUntil=Math.max(t.groundedUntil??0,b.time+hit.ground);
    statuses.push(EFFECTS.bind(hit.ground));
  }
  const dir=Math.sign(t.x-origin.x)||c.direction;
  if(!b.hit(t,dmg,{source:c.source,sourceTeam:c.team,critical:false,damageMode:'fixed',feedback:'specialPlantHit',
    shieldFace:dir*t.direction<0?'front':'rear',statuses,projectile:!!hit.shot}))return false;
  c.paid[t.id]=(c.paid[t.id]??0)+dmg;
  if(hit.burn)applyBurn(b,c,t,c.kind===TORCH&&c.star===2?torchBurnLeft(c,t):hit.burn);
  return true;
}

function aliveHypno(t){return t?.hp>0&&t.reserveCharm?.special;}
function turn(b,c){
  const allowed=enemies(b,c).filter(t=>t.type&&!t.reserveCharm&&!t.finaleLock&&!t.hypnoImmune&&
    !['classic-dr-zomboss','classic-gargantuar'].includes(t.type)&&!isAirborne(t,b.time)&&
    !b.arrangeLocked(t,{interruptMelee:true})&&b.canAttack(t));
  for(const t of allowed.slice(0,c.star)){
    const duration=[5,5,6,7][c.star-1];
    b.cancelSkill(t);
    t.reserveCharm={special:true,castId:c.id,team:t.team,direction:t.direction,until:b.time+duration,started:b.time};
    t.team=c.team;t.direction=c.direction;t.mode='idle';
    c.charmed.push(mark(t,b));
    b.emit('specialTreat',phaseEvent(c,{x:t.x,lane:t.lane,target:t.id,style:'turn'}));
  }
}

const sampleCount=[1,2,3,3,6];
function sample(b,c){
  const radius=[1.5,1.5,3,3,Infinity][c.star-1];
  const types=new Set();
  return allies(b,c,{radius}).filter(t=>plantSlot(t)==='main'&&t.kind!==IMITATER).sort(distanceOrder(c))
    .filter(t=>{if(types.has(t.kind))return false;types.add(t.kind);return true;})
    .slice(0,sampleCount[c.star-1]).map(t=>({id:t.id,kind:t.kind}));
}

const activeCast=u=>u.skill?.specialPlant?u.skill:null;
const teamReady=(b,c)=>b.specialReady?.[c.team]?.[c.kind]??0;
const specialFinishing=(b,c)=>b.units.some(u=>u.id!==c.source&&u.hp>0&&u.team===c.team&&activeCast(u)?.kind===c.kind);

function incomingLob(b,c,foes){
  const range=umbrellaRange(c.star);
  if(b.projectiles.some(s=>!s.done&&isLob(s)&&s.team!==c.team&&s.attack?.targetTeam===c.team&&
    specialRange(c,{x:s.targetX,lane:s.lane},range)))return true;
  return foes.some(t=>t.type==='classic-catapult-zombie'&&(t.rosterCast||b.canAttack(t)&&
    ((t.rosterReadyAt??0)<=b.time+EPS||t.almanacCast))&&allies(b,c,range).some(a=>a.lane===t.lane));
}

function start(b,u,intercept){
  if(activeCast(u))return true;
  const kind=u.abilityId,star=u.star,p=SPECIAL_SPECS[kind];
  if(!p||u.skill||u.almanacCast||u.reserveCast||u.rebirthLeft>0||!b.canAttack(u)||
    u.specialDepartedUntil>b.time||u.specialReadyAt>b.time+EPS)return false;
  const s=rank({kind,star}),attack=b.attackContext(u);
  if(attack.blindOrigin||b.time+s.duration>b.timeLimit+EPS)return false;
  const c={specialPlant:true,kind,star,source:u.id,team:u.team,direction:u.direction,x:u.x,lane:u.lane,col:columnAt(u.x),
    start:b.time,end:b.time+s.duration,attack,index:0,paid:{},released:[],captured:[],charmed:[],
    power:b.balance.attackValue(p.base*RULES.gradeScales[star-1])};
  if(p.once&&(teamReady(b,c)>b.time+EPS||specialFinishing(b,c)))return false;
  const locked=star===5?finaleTargets(b,u,{acceptLocked:canShareFinale}):null;
  const present=locked??enemies(b,c);
  const harmed=kind===LILY&&allies(b,c).some(t=>t.kind&&
    (t.hp<t.maxHp-EPS||[2,4].includes(star)&&!statusOf(t,'barrier',b.time)));
  const needsWake=kind===COFFEE&&allies(b,c).some(t=>ordinaryControl(b,t,star).length);
  const rock=kind===GRAVE&&craters(b,c,star===1?{rows:1,cols:1}:undefined)[0];
  if(!present.length&&(star===5||(!intercept&&!harmed&&!needsWake&&!rock)))return false;
  if(kind===UMBRELLA&&star<5&&!intercept&&incomingLob(b,c,present))return false;
  const t=present[0];
  c.aim=t?mark(t,b):{id:null,x:intercept?.x??rock?.x??u.x,lane:intercept?.lane??rock?.lane??u.lane};
  if(kind===SQUASH&&star<3)c.aim.x=cellX(columnAt(c.aim.x));
  if(kind===COFFEE&&star===1){
    const ally=allies(b,c).map(t=>({t,control:ordinaryControl(b,t,star)[0]})).filter(a=>a.control)
      .sort((a,d)=>d.control.until-a.control.until||a.t.id-d.t.id)[0]?.t;
    if(ally)c.wakeAim=mark(ally,b);
  }
  if(kind===IMITATER)c.samples=sample(b,c);
  c.id=b.nextId++;
  u.skill=c;
  b.beginAbility(u);
  if(u.skill!==c)return false;
  if(locked){
    c.rite={id:c.id,source:u.id,team:c.team,minimumHealth:true,mark:SPECIAL_VERDICT};
    lockSharedFinale(b,c.rite,locked,t=>mark(t,b));
  }
  if(kind===TORCH&&star===2)u.specialTorchCharge={until:b.time+4,cast:c};
  b.emit('skillStart',phaseEvent(c,{duration:s.duration}));
  b.emit('attack',phaseEvent(c));
  return true;
}

export const startSpecialPlant=(b,u)=>start(b,u,null);

function closeCast(b,u,c,interrupted){
  u.skill=null;
  u.specialReadyAt=b.time+rank(c).cooldown;
  if(SPECIAL_SPECS[c.kind].once){
    const clocks=b.specialReady??={};
    (clocks[c.team]??={})[c.kind]=u.specialReadyAt;
  }
  if(c.rite&&!c.verdict)releaseSharedFinale(b,c.rite);
  if(interrupted&&c.kind===HYPNO&&c.index<rank(c).hits.length)for(const t of b.units){
    if(t.reserveCharm?.castId!==c.id)continue;
    t.reserveCharm.until=b.time;
    restoreReserveCharm(b,t);
  }
  b.emit(interrupted?'specialPlantCancel':'skillEnd',phaseEvent(c));
  if(!interrupted&&SPECIAL_SPECS[c.kind].once){
    if(b.lab?.hostId===u.id){u.specialDepartedUntil=b.time+1.15;b.lab.resetAt=u.specialDepartedUntil;}
    else if(u.hp>0)b.hit(u,u.hp,{source:u.id,execute:true,vanished:true,feedback:'specialPlantSpent'});
  }
}

export function cancelSpecialPlant(b,u){
  const c=activeCast(u);
  if(c)closeCast(b,u,c,true);
}

function launch(b,c,hit,target,from=c,index=c.index-1){
  if(!target)return;
  const x=from.x,z=laneZ(from.lane),dx=target.x-x,dz=laneZ(target.lane)-z;
  const duration=Math.max(.11,Math.min(.38,Math.hypot(dx,dz)/23));
  const s=launchPlantSkill(b,c,c.kind,'special',{x,z,startLane:from.lane,
    specialPlant:true,castId:c.id,aim:target.id,targetX:target.x,targetLane:target.lane,index,
    vx:dx/duration,vz:dz/duration,duration,hit});
  b.emit('specialPlantLaunch',phaseEvent(c,{shotId:s.id,from:{x,lane:from.lane},target:mark(target,b),
    duration,index,style:c.kind===UMBRELLA?'reflect':c.kind===IMITATER?'seed':'ember'}));
}

export function stepSpecialShot(b,s,dt){
  const u=b.units.find(u=>u.id===s.source),c=u&&activeCast(u);
  if(!c||c.id!==s.castId){s.done=true;return;}
  if(statusOf(u,'timeStop',b.time))return;
  const x=s.x,z=s.z,elapsed=Math.min(dt,s.duration-s.t);
  s.t+=elapsed;s.x+=s.vx*elapsed;s.z+=s.vz*elapsed;
  const options=rank(c).range,targets=enemies(b,c,options);
  const list=shotContacts(s,targets,x,z,.31);
  const target=s.aim===undefined?null:list[0];
  if(target&&(s.hit.ratio===0||strike(b,c,target,s.hit))){
    const contact={x:s.x,lane:s.z/RULES.laneGap+(RULES.lanes-1)/2};
    b.emit('specialPlantBeat',phaseEvent(c,{index:s.index,shotId:s.id,victims:[mark(target,b)],point:contact}));s.done=true;
  }
  if(ready(s.t,s.duration))s.done=true;
}

const lilySupport=[[.06,0,0],[0,.12,5],[.12,0,0],[0,.25,6],[.25,.45,8]];
const shotGuard=[[0,0],[0,0],[.25,5],[.45,6],[.60,8]];

function buffTeam(b,c){
  if(c.kind===LILY)restoreTeam(b,c,...lilySupport[c.star-1]);
  if(c.kind===COFFEE){
    wake(b,c);
    if(c.star>=3)for(const t of allies(b,c))b.applyStatus(t,EFFECTS.frenzy([5,6,8][c.star-3],{
      source:c.source,attackRate:[.20,.35,.50][c.star-3],frenzyStyle:'coffee'}));
  }
  if(c.kind===UMBRELLA&&c.star>=3){
    const [reduction,duration]=shotGuard[c.star-1];
    for(const t of allies(b,c,umbrellaRange(c.star)))b.applyStatus(t,EFFECTS.projectileGuard(duration,{source:c.source,reduction}));
  }
}

function returnLobs(b,c,hit,carry,nearby,index){
  for(const item of carry){
    item.sent=true;
    const source=b.units.find(t=>t.id===item.source&&t.team!==c.team&&t.hp>0);
    const aim=source&&specialRange(c,source)?source:nearby[0];
    const destination=aim??{x:clampBoardX(item.x+c.direction*RULES.cell*2),lane:item.lane};
    launch(b,c,{...hit,ratio:hit.ratio/carry.length,shot:true},destination,item,index);
  }
}

function hypnoticSources(b,c,point,radius){
  const sources=c.charmed.map(mark=>{
    const t=b.units.find(t=>t.id===mark.id);
    if(aliveHypno(t)&&b.canAttack(t)&&specialRange(point,t,radius)){
      t.reserveCharm.attackAt=b.time;
      b.emit('attack',{id:t.id,mode:'bite'});
      return {...mark,x:t.x,lane:t.lane,proxy:false};
    }
    return {...mark,proxy:true};
  });
  return sources.length?sources:[{x:point.x,lane:point.lane,proxy:true}];
}

function runBeat(b,u,c,hit,index){
  if(c.released.includes(index))return;
  c.released.push(index);
  if(b.time+EPS<c.start+hit.at)c.earlyBeat=b.time-c.start;
  const s=rank(c),last=index===s.hits.length-1;
  const lastReturn=index===s.hits.length-(c.star>=3?2:1);
  if(c.kind===GRAVE)eatCrater(b,c,last?[1,1,2,2][c.star-1]:1);
  if(c.kind===HYPNO&&index===0)turn(b,c);
  let point=c;
  if((c.kind===COFFEE||c.kind===SQUASH)&&hit.radius!==undefined){
    point=c.kind===COFFEE?(wake(b,c)??c.aim):c.aim;
  }
  const all=enemies(b,c,undefined,hit.groundOnly);
  let victims=hit.radius!==undefined?
    b.targets(c.attack).filter(t=>!t.invulnerable&&!t.grabbedBy&&boardActive(t)&&specialRange(point,t,{radius:hit.radius})&&
      (c.kind!==SQUASH||!isAirborne(t,b.time))).sort(distanceOrder(point)):all;
  const waiting=c.kind===UMBRELLA?c.captured.filter(shot=>!shot.sent):[];
  const form=c.kind===IMITATER?c.samples?.[index%Math.max(1,c.samples.length)]?.kind:null;
  if(hit.shot&&borrowedMelee(form)&&victims.length){
    point=victims[0];
    victims=victims.filter(t=>specialRange(point,t,{radius:1}));
  }
  if(waiting.length&&(!last||c.star<=2)){
    const load=lastReturn?waiting:waiting.slice(0,c.star===4?2:1);
    returnLobs(b,c,hit,load,all,index);
  }
  else if(hit.shot&&!borrowedMelee(form)){
    launch(b,c,{...hit,shot:true},victims[0],{x:c.x+c.direction*.18,lane:c.lane},index);
  }else{
    if(waiting.length)returnLobs(b,c,{ratio:0},waiting,all,index);
    const proxies=c.kind===HYPNO&&(c.star!==1||index>0)?
      hypnoticSources(b,c,point,hit.radius!==undefined?{radius:hit.radius}:s.range):undefined;
    const landed=victims.filter(t=>strike(b,c,t,hit,proxies?.slice().sort(distanceOrder(t))[0]??c));
    b.emit('specialPlantBeat',phaseEvent(c,{index,point:{x:point.x,lane:point.lane},victims:landed.map(t=>mark(t,b)),proxies,form}));
  }
  if(last||(c.kind===LILY&&c.star===2&&index===0)){
    if(!(c.kind===LILY&&c.star===2&&last)&&!(c.kind===COFFEE&&c.star===1))buffTeam(b,c);
  }
}

export function specialHold(c,age){
  const s=rank(c);
  return c.star===5&&age>=s.hold-EPS&&age<s.resume-EPS;
}

function conclude(b,u,c,s){
  c.verdict=true;
  const victims=sharedFinaleVictims(b,c.rite);
  b.emit(SPECIAL_VERDICT,phaseEvent(c,{victims,at:c.start+s.verdict}));
  if(c.kind===GRAVE)eatCrater(b,c,Infinity);
  if(c.kind===TORCH)u.specialTorchAfter={until:b.time+8,seen:{}};
  if(c.kind===ICE)(b.specialFrost??=[]).push({source:c.source,team:c.team,until:b.time+6,
    seen:Object.fromEntries(b.units.map(t=>[t.id,true]))});
  if(c.kind!==UMBRELLA)buffTeam(b,c);
  releaseSharedFinale(b,c.rite,{feedback:SPECIAL_VERDICT,floor:c.power*s.cap},victims);
}

export function stepSpecialPlant(b,u){
  const c=activeCast(u);
  if(!c)return;
  if(u.hp<=0||u.abilityId!==c.kind||u.team!==c.team||u.supportLostAt!==undefined||u.grabbedBy){cancelSpecialPlant(b,u);return;}
  if(statusOf(u,'timeStop',b.time))return;
  if(!b.canAttack(u)||b.attackContext(u).blindOrigin){cancelSpecialPlant(b,u);return;}
  const s=rank(c),age=b.time-c.start;
  if(c.star===5){
    stepPlantCardAudioPhase(b,c,s);
    if(c.kind===COFFEE&&!c.cleanse&&ready(age,2.6)){c.cleanse=true;wake(b,c);}
    if(c.kind===UMBRELLA&&!c.verdict&&ready(age,s.resume)){
      const waiting=c.captured.filter(shot=>!shot.sent);
      if(waiting.length)returnLobs(b,c,{ratio:0},waiting,enemies(b,c));
    }
    if(!c.verdict&&ready(age,s.verdict))conclude(b,u,c,s);
    if(c.kind===UMBRELLA&&!c.guard&&ready(age,s.edges[4])){
      c.guard=true;
      buffTeam(b,c);
    }
  }else{
    if(c.kind===MAGNET){
      c.stripped??=0;
      while(c.stripped<c.star&&ready(age,.28+c.stripped*.35)){
        c.stripped++;
        const t=enemies(b,c).find(hasMagnetEquipment);
        if(t&&stripMagnetEquipment(b,u,t))b.emit('specialTreat',phaseEvent(c,{x:t.x,lane:t.lane,target:t.id,style:'strip'}));
      }
    }
    while(s.hits[c.index]&&ready(age,s.hits[c.index].at)){
      const index=c.index++;
      runBeat(b,u,c,s.hits[index],index);
    }
  }
  if(u.skill===c&&ready(age,s.duration))closeCast(b,u,c,false);
}

export function reflectSpecialLob(b,shot,target){
  if(!isLob(shot)||shot.specialReflected)return false;
  const x=target?.x??shot.targetX,lane=target?.lane??shot.lane,center={x,lane};
  if(!Number.isFinite(x)||!Number.isFinite(lane))return false;
  const candidates=b.units.filter(u=>u.abilityId===UMBRELLA&&u.team!==shot.team&&u.team===shot.attack?.targetTeam&&
    u.hp>0&&u.rebirthLeft<=0&&b.canAttack(u)&&specialRange(u,center,umbrellaRange(u.star))).sort(distanceOrder(center));
  for(const u of candidates){
    if(!start(b,u,center))continue;
    const c=activeCast(u),s=rank(c),age=b.time-c.start;
    const lastReturn=c.star===5?s.verdict:s.hits[c.star>=3?s.hits.length-2:s.hits.length-1].at;
    if(c.captured.length>=umbrellaLimit(c.star)||ready(age,lastReturn))continue;
    const from={source:shot.source,x,lane};
    c.captured.push(from);
    shot.specialReflected=true;
    b.emit('specialPlantIntercept',phaseEvent(c,{point:from,count:c.captured.length}));
    return true;
  }
  return false;
}

export function torchPeaMultiplier(b,u,shot){
  if(!shot.normalAttack)return 1.5;
  const after=u.specialTorchAfter,charge=u.specialTorchCharge,c=activeCast(u);
  if(charge?.until>b.time){shot.specialTorchCharge=charge.cast;delete u.specialTorchCharge;}
  if(c?.star===3&&c.kind===TORCH&&!c.catchup){
    const index=rank(c).hits.findIndex((_,i)=>i<3&&!c.released.includes(i));
    if(index>=0){c.catchup=true;runBeat(b,u,c,rank(c).hits[index],index);}
  }
  if(!after||after.until<=b.time||after.seen[shot.source])return 1.5;
  after.seen[shot.source]=true;
  return 1.75;
}

export function finishTorchPea(b,shot,target){
  const c=shot.specialTorchCharge;
  if(!c||target.team===c.team)return;
  delete shot.specialTorchCharge;
  applyBurn(b,c,target,torchBurnLeft(c,target));
}

// The fire tongue and the charged pea share two ticks even when both arrive before the coal.
function torchBurnLeft(c,t){
  const ledger=c.burned??={};
  const left=Math.max(0,.4-(ledger[t.id]??0));
  ledger[t.id]=.4;
  return left;
}

export function stepSpecialFrost(b){
  if(!b.specialFrost?.length)return;
  b.specialFrost=b.specialFrost.filter(f=>f.until>b.time+EPS);
  for(const field of b.specialFrost)for(const t of b.units){
    if(t.team===field.team||!t.type||t.hp<=0||!boardActive(t)||field.seen[t.id])continue;
    field.seen[t.id]=true;
    b.applyStatus(t,EFFECTS.slow(3,{source:field.source,speedFactor:.55,feedback:'specialPlantFrost'}));
  }
}

export function configureSpecialTrial(b,u){
  const kind=u.abilityId,s=specialRank(kind,u.star),d=u.direction;
  delete u.specialReadyAt;delete u.specialDepartedUntil;
  if(b.specialReady?.[u.team])delete b.specialReady[u.team][kind];
  const cells=u.star===5?[[0,1],[1,5],[2,4],[3,2],[4,2],[4,5],[5,3],[6,4],[7,2],[8,6]]:
    [[4,u.col+d],[4,u.col+d*2],[3,u.col+d],[5,u.col+d],[4,u.col+d*3]];
  for(const [i,[lane,col]] of cells.entries()){
    const key=u.team==='zombies'?'pea':u.star===5&&i===1?'classic-dr-zomboss':kind===MAGNET&&i%2===0?'classic-buckethead':
      u.star===5&&i===3?'classic-balloon-zombie':'normal';
    const t=b.addUnit(u.team==='plants'?'zombies':'plants',key,1,lane,Math.min(RULES.cols-1,Math.max(0,col)));
    Object.assign(t,{hp:5500,maxHp:5500,speed:0,damage:0,range:0,cooldown:120,rosterReadyAt:Infinity,balloonReadyAt:Infinity,meleeReadyAt:Infinity});
    if(key==='classic-balloon-zombie')t.almanacFlying=true;
  }
  if(u.team==='plants'&&[COFFEE,LILY,IMITATER,UMBRELLA].includes(kind)){
    const t=b.addUnit('plants','pea',1,4,kind===LILY?u.col:0);
    t.hp*=.41;t.offenseReadyAt=Infinity;t.cooldown=120;
    if(kind===COFFEE)b.applyStatus(t,EFFECTS.stun(14));
    if(kind===IMITATER&&u.star>=2)for(const [index,id] of ['frost','classic-cabbage-pult','glassjaw-flower','nut','classic-sunflower'].entries()){
      const ally=b.addUnit('plants',id,1,[3,5,2,6,1][index],1);
      Object.assign(ally,{abilityId:'bite',damage:0,speed:0,range:0,cooldown:120});
    }
  }
  b.lab.resetAt=b.lab.respawnAt=b.time+s.duration+1.4;
}
