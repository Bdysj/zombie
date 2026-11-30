import {RULES,cellX,laneZ,seededRandom} from './config.js';
import {clampBoardLane,clampBoardX,columnAt,laneGap,setCell} from './board-occupancy.js';
import {anchorFinale,judgmentTargets,lockJudgment,releaseFinale} from './finale-lock.js';
import {startKnock} from './knock-motion.js';
import {EFFECTS} from './statuses.js';
import {ahead,beginMeleeCast,biteContact,emitMelee,endMeleeCast,forward,groundDash,meleePlants,ready,strikeMelee} from './zombie-melee-cast.js';

export const CONE='classic-conehead';
export const CONE_STARS=[
  {name:'路障头槌',duration:.8,cooldown:5,reach:1,impact:.46,power:2,stun:.5},
  {name:'弹力路障',duration:2,cooldown:9,reach:4,launch:.42,first:.72,bounces:5,gap:.205,catchAt:1.88,power:4},
  {name:'禁行警戒',duration:4.58,cooldown:15,reach:3,rows:1,deploy:.58,field:4,pulses:4,interval:1,power:7,slow:.35,guard:.30},
  {name:'暴走封路·灾厄钻阵',duration:3.5,cooldown:22,reach:4,dashStart:.57,dashEnd:1.08,contact:1.05,spin:6,growth:3,
    hits:[1.10,1.40,1.70,2.02,2.34],power:8.5,split:1.50,crossAt:1.88,crossGap:.088,crossPower:.4,crossRadius:1.06,
    brake:2.39,reverse:2.48,collect:2.82,finish:3.01,finishPower:1.1,shockReach:2.26,armor:.50,stun:2,armorTime:4,knockback:.5},
  {name:'终焉封锁·天灾施工场',duration:6.2,cooldown:55,reach:5,rows:1,launch:1,orbit:1.99,bombard:2.2,
    waves:[{at:2.25,until:2.71,props:['cone','bollard','spike'],count:13},
      {at:2.78,until:3.25,props:['rail','sign','slab'],count:12},
      {at:3.32,until:3.76,props:['heavy'],count:7}],
    alarm:[.83,1.60,2.36,3.14],fuse:3.8,absorb:3.96,hold:4.5,drop:4.8,impact:4.99,judge:5.3,recall:5.6,catchAt:6.06,growth:12,flip:3,spin:6}
];
export const coneProgress=(age,from,to)=>Math.max(0,Math.min(1,(age-from)/(to-from)));

export function coneInfo(star){
  const s=CONE_STARS[star-1];
  const percent=value=>Math.round(value*100)+'%';
  const steps=[
    ()=>[`扶稳路障并前倾头槌，造成 ${percent(s.power)} 伤害和 ${s.stun} 秒眩晕`],
    ()=>[`掷出路障，在本行前方 ${s.reach} 格内最多弹跳 ${s.bounces} 次，单体最高 ${percent(s.power)}，最后飞回头顶`],
    ()=>[`六个幻影路障封锁相邻三行，持续 ${s.field} 秒，单体最高 ${percent(s.power)}`,
      `植物攻速降低 ${percent(s.slow)}，附近友军减伤 ${percent(s.guard)}，均持续 ${s.field} 秒`],
    ()=>[`${s.growth} 倍路障化为钻头，最多冲锋 ${s.reach} 格，在首株阻挡植物前停下`,
      `持续钻击 ${percent(s.power)}，六段交叉撞击每段 ${percent(s.crossPower)}，钻芯 ${percent(s.finishPower)}，单体上限 ${percent(s.power+6*s.crossPower+s.finishPower)}`,
      `终结施加 ${percent(s.armor)} 破甲、${s.stun} 秒眩晕和 ${s.knockback} 格击退`],
    ()=>[`锁定相邻三行中前方 ${s.reach} 格内的植物，轰炸期间目标至少保留 1 点生命`,
      `第 ${s.judge} 秒统一处决，遭打断会解除锁定，碎片重组成路障并回到头顶`]
  ][star-1]();
  return {name:s.name,steps,timing:`${star===3?'警戒 '+s.field:'演出 '+s.duration} 秒 · 冷却 ${s.cooldown} 秒`,
    note:'护甲脱落后可使用能量路障。'};
}

const near=(cast,t,s)=>laneGap(cast,t)<=s.rows&&Math.abs(t.x-cast.x)<=s.reach*RULES.cell+1e-8;
const corridor=(cast,t,s)=>laneGap(cast,t)<=s.rows&&ahead(cast,t)>=-1e-8&&ahead(cast,t)<=s.reach*RULES.cell+1e-8;
const byDistance=(u,a,b)=>Math.abs(a.x-u.x)-Math.abs(b.x-u.x)||a.id-b.id;

export function coneBombs(cast,s=CONE_STARS[4]){
  const random=seededRandom(cast.id*97+3529);
  return s.waves.flatMap(({at,until,props,count},wave)=>Array.from({length:count},(_,i)=>{
    const kind=props[i%props.length],order=(i*5+wave*2)%RULES.lanes;
    return {wave,kind,x:cellX((i*3+wave)%RULES.cols)+(random()-.5)*.65,lane:order+(random()-.5)*.52,
      at:at+(until-at)*i/(count-1),size:(wave===2?2.1:1.05)+random()*(wave===2?1.48:.81),
      angle:random()*Math.PI*2,depth:random(),sway:(random()-.5)*2};
  }));
}

export function coneCrossings(bearing,s=CONE_STARS[3]){
  return [[.13,-.56],[.05,.54],[.37,-.22],[.25,.25],[-.06,-.33],[.18,.35]].map(([x,row],index)=>({
    x:clampBoardX(bearing.x+bearing.direction*(.73+x*RULES.cell)),lane:clampBoardLane(bearing.lane+row),
    at:s.crossAt+index*s.crossGap,index}));
}

export function coneBounces(cast,targets,s=CONE_STARS[1]){
  if(!targets.length)return [];
  const nearToFar=[...targets].sort((a,b)=>byDistance(cast,a,b)),order=[];
  for(let i=0;i<Math.min(nearToFar.length,s.bounces);i++)order.push(nearToFar[i%2===0?i/2:nearToFar.length-1-(i-1)/2]);
  return Array.from({length:s.bounces},(_,i)=>{
    const target=order[i%order.length];
    return {id:target.id,x:target.x,lane:target.lane,at:s.first+i*s.gap};
  });
}

function pulseField(b,u,cast,s,age){
  if(!ready(age,s.deploy))return;
  const enemies=meleePlants(b,u).filter(target=>near(cast,target,s));
  const affected=cast.affected??=[];
  if(!ready(age,s.duration))for(const target of [...enemies,...b.units.filter(ally=>ally.type&&ally.team===u.team&&
      ally.hp>0&&!ally.jackRetreat&&near(cast,ally,s))])if(!affected.includes(target.id)){
    const status=target.team===u.team?EFFECTS.damageReduction(s.field,{source:u.id,reduction:s.guard}):
      EFFECTS.attackSlow(s.field,{source:u.id,attackRate:s.slow});
    b.applyStatus(target,status);affected.push(target.id);
  }
  while(cast.resolved<s.pulses&&ready(age,s.deploy+cast.resolved*s.interval)){
    emitMelee(b,cast,'conePulse',{index:cast.resolved++});
    for(const target of enemies)strikeMelee(b,u,target,cast,s.power/s.pulses,'conePulse');
  }
}

function drill(b,u,cast,s,age){
  if(!cast.dashDone&&ready(age,s.dashStart)){
    if(!cast.rushing){cast.rushing=true;emitMelee(b,cast,'coneSiren');}
    groundDash(b,u,cast,s.reach*RULES.cell*coneProgress(age,s.dashStart,s.dashEnd));
    cast.dashDone=ready(age,s.dashEnd);
  }
  const bearing={x:u.x,lane:u.lane,direction:cast.direction};
  if(ready(age,s.split)&&!cast.crossings)cast.crossings=coneCrossings(bearing,s);
  while(cast.resolved<s.hits.length&&ready(age,s.hits[cast.resolved])){
    emitMelee(b,cast,'coneGrind',{index:cast.resolved++,x:u.x});
    for(const target of meleePlants(b,u))if(forward(bearing,target,s.contact/RULES.cell))
      strikeMelee(b,u,target,cast,s.power/s.hits.length,'coneGrind');
  }
  while(cast.crossed<(cast.crossings?.length??0)&&ready(age,cast.crossings[cast.crossed].at)){
    const {x,lane,index}=cast.crossings[cast.crossed++];
    emitMelee(b,cast,'coneCross',{x,lane,index});
    for(const target of meleePlants(b,u))if(Math.hypot(target.x-x,laneZ(target.lane)-laneZ(lane))<=s.crossRadius)
      strikeMelee(b,u,target,cast,s.crossPower,'coneCross');
  }
  if(!cast.finished&&ready(age,s.finish)){
    cast.finished=true;emitMelee(b,cast,'coneShock',{x:u.x});
    const statuses=[EFFECTS.stun(s.stun),EFFECTS.corrosion(s.armorTime,{defenseReduction:s.armor})];
    const victims=meleePlants(b,u).sort((a,c)=>ahead(bearing,c)-ahead(bearing,a));
    for(const target of victims){
      const distance=ahead(bearing,target)/RULES.cell;
      if(distance< -1e-8||distance>s.shockReach+1e-8||laneGap(u,target)>.53+distance*.36)continue;
      strikeMelee(b,u,target,cast,s.finishPower,'coneShock',statuses);
      if(target.hp<=0||target.finaleLock)continue;
      let gap=s.knockback*RULES.cell;
      for(const blocker of b.units){
        if(blocker===target||blocker.hp<=0||blocker.jackRetreat||laneGap(target,blocker)>0)continue;
        const room=((blocker.knockFlight?.toX??blocker.x)-target.x)*cast.direction;
        if(room>0)gap=Math.min(gap,Math.max(0,room-.58));
      }
      const x=clampBoardX(target.x+cast.direction*gap);
      if(b.placementBlockers(target,target.lane,columnAt(x)).length||Math.abs(x-target.x)<1e-8)continue;
      startKnock(b,u,target,{x,lane:target.lane},{kind:'conePush',duration:.22,airborne:false,keepExactLanding:true});
    }
  }
}

function verdict(b,u,cast,s,age){
  if(!cast.verdict)anchorFinale(b,cast.rite);
  while(cast.alarms<s.alarm.length&&ready(age,s.alarm[cast.alarms])){
    cast.alarms++;emitMelee(b,cast,'coneSiren');
  }
  while(cast.resolved<cast.bombs.length&&ready(age,cast.bombs[cast.resolved].at)){
    const {x,lane,wave,kind}=cast.bombs[cast.resolved++];
    emitMelee(b,cast,'coneBomb',{x,lane,wave,prop:kind});
    for(const mark of cast.rite.targets)if(Math.abs(mark.lane-lane)<=.51&&Math.abs(mark.x-x)<=RULES.cell)
      emitMelee(b,cast,'contact',{x:mark.x,lane:mark.lane,targetId:mark.id,impact:'coneBomb'});
  }
  if(!cast.landed&&ready(age,s.impact)){
    cast.landed=true;emitMelee(b,cast,'coneImpact',{x:cast.stageX,lane:cast.stageLane});
  }
  if(!cast.verdict&&ready(age,s.judge)){
    cast.verdict=true;
    emitMelee(b,cast,'coneVerdict',{victims:cast.rite.targets,x:cast.stageX});
    releaseFinale(b,cast.rite,{feedback:'coneVerdict'});
  }
  if(!cast.adjusted&&ready(age,s.catchAt+.05)){
    cast.adjusted=true;emitMelee(b,cast,'coneDustOff',{x:u.x+cast.direction*.12});
  }
}

export function tickCone(b,u,dt){
  const s=CONE_STARS[u.star-1];
  let cast=u.meleeCast;
  if(cast?.star===4&&!cast.dashDone&&b.blocksMobility(u)){endMeleeCast(b,u,true);cast=null;}
  if(!cast&&b.canAttack(u)&&ready(b.time,u.meleeReadyAt??0)&&b.time+s.duration<=b.timeLimit&&!b.attackContext(u).blindOrigin&&
      (u.star!==4||b.canMove(u)&&!b.blocksMobility(u))){
    const targets=u.star===5?judgmentTargets(b,u,t=>t.kind&&corridor(u,t,s)):
      meleePlants(b,u).filter(t=>u.star===3?near(u,t,s):forward(u,t,s.reach));
    if(targets.length){
      cast=beginMeleeCast(b,u,s);
      if(u.star===2)cast.bounces=coneBounces(cast,targets,s);
      if(u.star===4)cast.crossed=0;
      if(u.star===5){
        cast.rite=lockJudgment(b,u,'roadJudgment',targets,cast.id);
        cast.bombs=coneBombs(cast,s);
        cast.stageX=cellX((RULES.cols-1)/2);
        cast.stageLane=(RULES.lanes-1)/2;
        cast.alarms=0;
      }
    }
  }
  if(!cast){biteContact(b,u,dt);return false;}
  const age=b.time-cast.started;
  if(cast.star===1&&cast.resolved===0&&ready(age,s.impact)){
    cast.resolved=1;
    const target=meleePlants(b,u).filter(t=>forward(cast,t,s.reach)).sort((a,b)=>byDistance(cast,a,b))[0];
    emitMelee(b,cast,'coneHeadbutt',{x:target?.x??cast.x+cast.direction*.63});
    if(target)strikeMelee(b,u,target,cast,s.power,'coneHeadbutt',[EFFECTS.stun(s.stun)]);
  }
  if(cast.star===2)while(cast.resolved<cast.bounces.length&&ready(age,cast.bounces[cast.resolved].at)){
    const {id,x,lane}=cast.bounces[cast.resolved++];
    const target=meleePlants(b,u).find(t=>t.id===id&&Math.abs(t.x-x)<=.46&&forward(cast,t,s.reach));
    emitMelee(b,cast,'coneBounce',{x,lane});
    if(target)strikeMelee(b,u,target,cast,s.power/s.bounces,'coneBounce');
  }
  if(cast.star===3)pulseField(b,u,cast,s,age);
  if(cast.star===4)drill(b,u,cast,s,age);
  if(cast.star===5)verdict(b,u,cast,s,age);
  if(ready(age,s.duration))endMeleeCast(b,u);
  return true;
}

export function configureConeTargets(b,host){
  setCell(host,4,5);host.speed=0;host.meleeReadyAt=0;
  const spots=[[[4,4]],[[4,4],[4,3],[4,2],[4,1],[3,2]],[[3,3],[4,4],[4,3],[5,3],[6,4]],
    [[4,2],[3,2],[5,2],[4,0]],[[3,0],[3,3],[4,1],[4,4],[5,1],[5,3],[2,2],[6,3],[0,2],[8,2]]][host.star-1];
  for(const [lane,col] of spots){
    const target=b.addUnit('plants','pea',1,lane,col);
    Object.assign(target,{damage:0,range:0,speed:0,hp:4000,maxHp:4000,abilityId:'bite'});
    if(host.star===1)target.x=host.x-.86;
  }
  if(host.star===3)for(const row of [-1,1]){
    const ally=b.addUnit(host.team,'normal',1,host.lane+row,6);ally.speed=0;ally.meleeReadyAt=100;
  }
  b.lab.resetAt=b.time+CONE_STARS[host.star-1].duration+2;
}
