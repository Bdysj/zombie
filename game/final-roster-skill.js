import {RULES,cellX} from './config.js';
import {ALMANAC_ZOMBIES} from './almanac-cards.js';
import {interceptPlantLob} from './almanac-skills.js';
import {columnAt,freeBoardCell,laneGap,setCell} from './board-occupancy.js';
import {EFFECTS,statusOf} from './statuses.js';
import {anchorFinale,lockJudgment,releaseFinale} from './finale-lock.js';
import {EPSILON as EPS,groundDash} from './zombie-melee-cast.js';
import {FINAL_ROSTER,PINK,ARCADE,LADDER,CATAPULT,GIANT,MECH,ROSTER_VERDICT} from './final-roster-cards.js';

const reached=(age,at)=>age+EPS>=at;
const ahead=(origin,t)=>(t.x-origin.x)*origin.direction;
const point=t=>({id:t.id,x:t.x,lane:Math.round(t.lane),col:columnAt(t.x)});
const cell=(lane,col)=>({lane,col,x:cellX(col)});
const clampCol=col=>Math.min(RULES.cols-1,Math.max(0,col));
const clampLane=lane=>Math.min(RULES.lanes-1,Math.max(0,lane));
const byDistance=origin=>(a,b)=>ahead(origin,a)-ahead(origin,b)||a.id-b.id;
const native=u=>u.abilityId===(ALMANAC_ZOMBIES[u.type]?.ability??'zombie-melee');
const eligible=(u,t)=>t.kind&&t.team!==u.team&&t.hp>0&&!t.jackRetreat&&!t.grabbedBy;
const targets=(b,u)=>b.targets(b.attackContext(u)).filter(t=>eligible(u,t));
export const hasFinalRoster=kind=>Object.hasOwn(FINAL_ROSTER,kind);

function inRange(c,t,s){
 const lanes=laneGap(c,t);
 if(s.all)return t.x>=RULES.defenseX&&t.x<=RULES.spawnX&&t.lane>=-.5&&t.lane<RULES.lanes-.5;
 return lanes<=s.rows+EPS&&(s.centerFull&&(c.kind===GIANT||lanes<EPS)||
  ahead(c,t)>=-EPS&&ahead(c,t)<=s.reach*RULES.cell+EPS);
}

function positions(c,s){
 const rows=s.all?Array.from({length:RULES.lanes},(_,lane)=>lane):
  Array.from({length:2*s.rows+1},(_,n)=>c.lane+n-s.rows).filter(lane=>lane>=0&&lane<RULES.lanes);
 return rows.sort((a,b)=>Math.abs(a-c.lane)-Math.abs(b-c.lane)||a-b);
}

function emit(b,c,type,details={}){
 b.emit(type,{id:c.source,castId:c.id,kind:c.kind,star:c.star,x:c.x,lane:c.lane,direction:c.direction,...details});
}

export function rosterStageCue(c){
 const {duration}=FINAL_ROSTER[c.kind][c.star-1];
 return {id:c.source,castId:c.id,kind:c.kind,star:c.star,x:c.x,lane:c.lane,direction:c.direction,at:c.start,
  aim:c.aim,focus:c.focus,rows:c.rows,targets:c.rite?.targets??[],duration,
  maxX:c.x+c.direction*Math.min(c.radius,Math.abs(cellX(c.direction<0?0:RULES.cols-1)-c.x))};
}

export function rosterLaunchCues(c,launch){
 if(!launch.sites)return [launch];
 return launch.sites.map((end,rig)=>{
  const spread=Math.sign(end.lane-c.lane)*.64;
  return {...launch,index:launch.index+'-arm-'+rig,parentIndex:launch.index,rig,
   end,arc:launch.arc*(1+spread*.185),small:rig!==0};
 });
}

function getLanding(b,u,c,target){
 if(!u.shield||u.almanacUsedRoute||target.kind==='classic-tallnut'||
    b.blocksMobility(target)||target.knockFlight||!b.canMove(u))return null;
 const landing={lane:target.lane,col:target.col+c.direction};
 return freeBoardCell(b,u,landing)?cell(landing.lane,landing.col):null;
}

function begin(b,u,c,s,enemies,aim){
 Object.assign(c,{source:u.id,id:b.nextId++,team:u.team,star:u.star,start:b.time,hit:0,phase:0,
  power:u.damage,aim:aim?point(aim):null,projectiles:[],released:new Set(),damaged:new Map()});
 c.rows=positions(c,s);
 c.radius=Number.isFinite(s.reach)?s.reach*RULES.cell:(RULES.cols-1)*RULES.cell;
 c.focus=s.all?cell(Math.floor(RULES.lanes/2),Math.floor(RULES.cols/2)):
  c.aim&&Number.isFinite(s.reach)?{lane:c.lane,x:c.x+c.direction*Math.min(c.radius*.55,Math.abs(cellX(c.direction<0?0:RULES.cols-1)-c.x))}:c.aim??{x:c.x,lane:c.lane};
 if(s.vault){
  c.landing=getLanding(b,u,c,aim);
  c.vaultFar=c.landing?.x??c.x+c.direction*Math.min(.65,Math.max(0,ahead(c,c.aim)-.32));
 }
 if(s.verdict)c.rite=lockJudgment(b,u,ROSTER_VERDICT,enemies,c.id);
 u.rosterCast=c;
 u.mode='skill';
 if(s.guard)b.applyStatus(u,EFFECTS.damageReduction(s.duration,{reduction:s.guard,source:c.id}));
 b.beginAbility(u);
 if(u.rosterCast!==c)return;
 emit(b,c,'attack');
 b.emit('rosterStart',rosterStageCue(c));
}

export function finishFinalRoster(b,u,cancelled=true){
 const c=u.rosterCast;
 if(!c)return;
 const s=FINAL_ROSTER[c.kind][c.star-1];
 delete u.rosterCast;
 u.rosterReadyAt=b.time+s.cooldown;
 if(s.guard)b.statuses.remove(u,'damageReduction',c.id);
 if(c.rite&&!c.committed)releaseFinale(b,c.rite);
 if(!cancelled)for(const effect of s.buff??[])b.applyStatus(u,{...effect,source:u.id});
 u.mode='idle';
 emit(b,c,cancelled?'rosterCancel':'rosterEnd');
}

function settle(b,u,c,t,hit,index,ratio=hit.ratio){
 const amount=c.power*ratio;
 const budget=[2,4,7,12][c.star-1]*c.power-(c.damaged.get(t.id)??0);
 if(budget<=EPS)return false;
 const [duration,dps]=hit.burn??[0,0];
 const direct=Math.min(amount,budget);
 const dotDps=duration?Math.min(c.power*dps,(budget-direct)/duration):0;
 c.damaged.set(t.id,(c.damaged.get(t.id)??0)+direct+dotDps*duration);
 const statuses=[...hit.statuses];
 if(dotDps>0)statuses.push(EFFECTS.burn(duration,{damagePerSecond:dotDps,fixedDps:true,capTick:true,echo:false,feedback:'rosterBurn'}));
 const before=t.hp;
 const landed=b.hit(t,direct,{source:u.id,sourceTeam:c.team,critical:false,damageCap:direct,
  shieldFace:hit.arc&&!hit.direct?'top':(t.x-u.x)*t.direction>0?'rear':'front',projectile:!!hit.arc,statuses,feedback:'rosterHit'});
 if(landed)emit(b,c,'rosterContact',{...point(t),targetId:t.id,cue:hit.cue,index,ratio,damaged:t.hp<before});
 return landed;
}

function rockCenter(c,hit){
 if(!hit.bounce)return c.aim;
 const col=clampCol(c.aim.col-c.direction);
 const lane=hit.bounce===1?c.aim.lane:clampLane(c.aim.lane+(c.aim.lane===RULES.lanes-1?-1:1));
 return cell(lane,col);
}

function fire(b,u,c,hit,index){
 const site=rockCenter(c,hit);
 let end=site;
 if(hit.direct)end=cell(c.lane,c.direction<0?0:RULES.cols-1);
 const third=hit.bounce===2;
 const start=hit.bounce?rockCenter(c,{bounce:third?1:0}):
  {x:u.x+c.direction*(c.kind===CATAPULT?.23:.48),lane:u.lane};
 const landAt=hit.at;
 const launch={index,cue:hit.cue,start,end,from:hit.arc[0],until:landAt,arc:hit.arc[1],
  bounce:hit.bounce,fast:!!hit.direct};
 c.projectiles.push(launch);
  if(hit.coverage){
   const enemies=targets(b,u);
   launch.sites=c.rows.map(lane=>{
    const far=enemies.filter(t=>laneGap({lane},t)<EPS&&inRange(c,t,FINAL_ROSTER[c.kind][c.star-1]))
     .sort(byDistance(c)).at(-1);
    return far?point(far):cell(lane,c.aim.col);
   });
  }
 for(const cue of rosterLaunchCues(c,launch))emit(b,c,'rosterLaunch',cue);
}

function land(b,u,c,s,hit,launch,forcedTarget){
 const center=forcedTarget?point(forcedTarget):launch.end;
  const attack=b.attackContext(u);
  const intercept=site=>!hit.direct&&interceptPlantLob(b,{mode:'almanacArc',team:u.team,source:u.id,attack,targetX:site.x,lane:site.lane},site);
  const sites=launch.sites?.map(site=>({...site,intercepted:intercept(site)}));
  const intercepted=sites?sites.every(site=>site.intercepted):intercept(center);
  emit(b,c,'rosterImpact',{x:center.x,lane:center.lane,cue:hit.cue,index:launch.index,intercepted,sites});
 if(intercepted)return;
 for(const target of forcedTarget?[forcedTarget]:targets(b,u)){
  const p=point(target),delta=Math.abs(p.col-center.col)+Math.abs(p.lane-center.lane);
  if(hit.direct&&!forcedTarget)continue;
   if(hit.coverage?(!inRange(c,target,s)||!sites.some(site=>site.lane===p.lane&&!site.intercepted)):
    hit.column?(p.col!==center.col||laneGap(c,target)>s.rows):delta>1)continue;
  if(settle(b,u,c,target,hit,launch.index,hit.splash!==undefined&&delta?hit.splash:hit.ratio)&&u.rosterCast!==c)break;
 }
}

function applyHit(b,u,c,s,hit,index){
 if(hit.arc){
  const launch=c.projectiles.find(p=>p.index===index);
  if(!launch||launch.resolved)return;
  launch.resolved=true;
  land(b,u,c,s,hit,launch);
  return;
 }
 const enemies=targets(b,u);
 const tracked=enemies.find(t=>t.id===c.aim?.id);
 const pivot=s.single&&tracked?tracked:c.aim??c.focus;
 const impacts=s.single?enemies.filter(t=>t.id===c.aim.id&&inRange(c,t,s)):
  c.kind===GIANT&&c.star===1?enemies.filter(t=>t.id===c.aim.id||
   Math.abs(c.aim.lane-t.lane)===1&&columnAt(t.x)===c.aim.col):
  enemies.filter(t=>inRange(c,t,s));
 emit(b,c,'rosterImpact',{x:pivot.x,lane:pivot.lane,cue:hit.cue,index});
 for(const target of impacts){
  const ratio=hit.splash!==undefined&&target.id!==c.aim.id?hit.splash:hit.ratio;
  settle(b,u,c,target,hit,index,ratio);
  if(u.rosterCast!==c)return;
 }
 if(s.ally&&index===s.hits.length-1)for(const ally of b.units){
  if(ally.team===u.team&&ally.hp>0&&inRange(c,ally,s))b.applyStatus(ally,{...s.ally,source:u.id});
 }
}

function movement(b,u,c,s,age){
 if(s.dash&&reached(age,s.dash[0])&&!c.dashDone){
  const [start,end,max]=s.dash;
  const progress=Math.min(1,(age-start)/(end-start));
  groundDash(b,u,c,max*RULES.cell*progress);
  c.dashDone=progress===1;
 }
 if(!s.vault||!reached(age,s.vault[1])||c.vaultDone)return;
 c.vaultDone=true;
 if(c.landing&&u.shield&&!u.almanacUsedRoute&&freeBoardCell(b,u,c.landing)){
  setCell(u,c.landing.lane,c.landing.col);
  u.shield=0;
  u.almanacUsedRoute=true;
  u.direction=-c.direction;
 }else c.landing=null;
 emit(b,c,'rosterVaultLand',{x:u.x,lane:u.lane,bounced:!c.landing});
}

export function stepFinalRoster(b,u){
 const c=u.rosterCast;
 if(!c)return false;
 const s=FINAL_ROSTER[c.kind][c.star-1];
 if(u.hp<=0||u.type!==c.kind||u.star!==c.star||u.team!==c.team||!native(u)||
    !b.canAttack(u)||b.attackContext(u).blindOrigin||u.knockFlight||u.grabbedBy||u.vineSwallow||
    u.chargeHeldBy||u.jackRetreat||u.supportLostAt!==undefined||
    (s.dash||s.vault)&&(!b.canMove(u)||b.blocksMobility(u))){
  finishFinalRoster(b,u);
  return true;
 }
 const age=b.time-c.start;
 if(c.rite&&!c.committed)anchorFinale(b,c.rite);
 movement(b,u,c,s,age);
 while(s.phases?.[c.phase+1]?.[0]<=age+EPS)emit(b,c,'rosterStage',{phase:++c.phase,x:c.focus.x,lane:c.focus.lane});
 for(const [index,hit] of s.hits.entries()){
  if(hit.arc&&reached(age,hit.arc[0])&&!c.released.has(index)){
   c.released.add(index);
   fire(b,u,c,hit,index);
  }
 }
 for(const shot of c.projectiles){
  if(!shot.fast||shot.resolved)continue;
  const progress=Math.min(1,(age-shot.from)/(shot.until-shot.from));
  const x=shot.start.x+(shot.end.x-shot.start.x)*progress;
  const front=targets(b,u).filter(t=>laneGap(c,t)<EPS&&ahead(c,t)>=0&&(t.x-x)*c.direction<=.24).sort(byDistance(c))[0];
  if(front){shot.resolved=true;land(b,u,c,s,s.hits[shot.index],shot,front);}
  if(u.rosterCast!==c)return true;
 }
 while(u.rosterCast===c&&s.hits[c.hit]&&reached(age,s.hits[c.hit].at)){const i=c.hit++;applyHit(b,u,c,s,s.hits[i],i);}
 if(u.rosterCast!==c)return true;
 if(c.rite){
  if(s.impact&&!c.impact&&reached(age,s.impact)){
   c.impact=true;
   emit(b,c,'rosterGroundHit',{x:c.focus.x,lane:c.focus.lane,rows:c.rows,shake:s.shake*.60});
  }
  if(!c.committed&&reached(age,s.verdict)){
   c.committed=true;
   emit(b,c,ROSTER_VERDICT,{at:c.start+s.verdict,targets:c.rite.targets,x:c.focus.x,lane:c.focus.lane,rows:c.rows,shake:s.shake});
   releaseFinale(b,c.rite,{feedback:ROSTER_VERDICT});
  }
 }
 if(reached(age,s.duration))finishFinalRoster(b,u,false);
 return true;
}

export function tryFinalRoster(b,u){
 if(!hasFinalRoster(u.type)||!native(u)||!b.canAttack(u)||b.attackContext(u).blindOrigin||u.almanacCast||u.skill||
    b.time+EPS<(u.rosterReadyAt??0))return false;
 const s=FINAL_ROSTER[u.type][u.star-1];
 if(b.time+s.duration>b.timeLimit+EPS||(s.dash||s.vault)&&(!b.canMove(u)||b.blocksMobility(u)))return false;
 const c={kind:u.type,x:u.x,lane:Math.round(u.lane),direction:u.direction};
 const pool=s.verdict?b.units.filter(t=>eligible(u,t)&&!t.finaleLock):targets(b,u);
 const enemies=pool.filter(t=>inRange(c,t,s)).sort(byDistance(c));
 if(!enemies.length)return false;
 const same=enemies.filter(t=>laneGap(c,t)<EPS);
 const aim=s.farthest?(same.at(-1)??enemies.at(-1)):(same[0]??enemies[0]);
 if(!s.verdict&&(s.farthest&&u.star<4||u.type===MECH&&u.star<=2)&&!same.length)return false;
 begin(b,u,c,s,enemies,aim);
 return true;
}

export function configureFinalRosterTrial(b,u){
 const s=FINAL_ROSTER[u.type][u.star-1];
 u.speed=0;
 u.rosterReadyAt=0;
 if(u.type===LADDER&&u.star===1)u.almanacUsedRoute=true;
 const rowList=s.all?Array.from({length:RULES.lanes},(_,n)=>n):positions({lane:u.lane},s);
 const center=u.star===5?3:u.star<=2&&s.reach<=2?u.col-1:2;
 const spots=rowList.flatMap((lane,i)=>[[lane,clampCol(center-(i%2))],
  ...(u.star>=4&&lane%2===0?[[lane,clampCol(u.col-1)]]:[])]);
 if(u.type===CATAPULT&&u.star<4)spots.push([u.lane,u.col-1]);
 for(const [i,[lane,col]] of spots.entries()){
  if(!freeBoardCell(b,{team:'plants'}, {lane,col}))continue;
  const target=b.addUnit('plants',['pea','nut','frost','classic-repeater'][i%4],1,lane,col);
  Object.assign(target,{hp:6500,maxHp:6500,abilityId:'bite',range:0,speed:0,damage:0});
 }
 b.lab.resetAt=b.lab.respawnAt=b.time+s.duration+2.2;
}
