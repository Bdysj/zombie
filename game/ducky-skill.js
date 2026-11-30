import {RULES,cellX} from './config.js';
import {setCell} from './board-occupancy.js';
import {anchorFinale,judgmentTargets,lockJudgment,releaseFinale} from './finale-lock.js';
import {EFFECTS} from './statuses.js';
import {ahead,beginMeleeCast,biteContact,emitMelee,endMeleeCast,forward,meleePlants,ready,strikeMelee} from './zombie-melee-cast.js';

export const DUCKY='classic-ducky-tube';
export const DUCKY_STARS=[
  {name:'弹力撞击',duration:1,cooldown:5,reach:1.32,inflation:1.5,release:.32,impact:.57,power:2,stun:.5},
  {name:'旋转鸭鸭',duration:2,cooldown:9,reach:4,turns:3,ducks:6,launch:.48,gap:.128,flight:.72,power:4,
    move:.30,boost:3},
  {name:'高压浮力弹',duration:3,cooldown:15,rows:1,turns:2,rise:1.06,land:2.54,bubbles:[1.39,1.74,2.11],
    ratios:[1.5,1.5,1.5,2.5],bind:2,guard:.30},
  {name:'疯狂漂流·橡胶狂潮',duration:4.2,cooldown:25,facilities:.8,wheel:2,burst:3.2,impact:3.82,
    drift:[.97,1.20,1.43,1.66,1.90],wheelHits:[2.47,3.05],driftPower:5,wheelPower:4,finalPower:3,
    rings:12,ducks:6,stun:2,armor:.40,ailment:4},
  {name:'失控水世界·末日鸭潮',duration:7,cooldown:60,launch:1,park:2.3,pull:3.8,split:4.8,hold:5.2,
    collapse:5.5,judge:6.1,recall:6.3,catchAt:6.82,growth:20,slides:3,wheels:2}
];
export const duckProgress=(t,a,b)=>Math.max(0,Math.min(1,(t-a)/(b-a)));

export function duckFloatLift(age,id,reduced){
  return duckProgress(age,0,.42)*(.80+Math.sin(age*7+id*.81)*.11)*(reduced?.64:1);
}

const nearby=(lane,radius)=>Array.from({length:RULES.lanes},(_,i)=>i).filter(i=>Math.abs(i-lane)<=radius);
export function waterRows(b){
  if(!Array.isArray(b.waterLanes))return nearby((RULES.lanes-1)/2,1);
  return [...new Set(b.waterLanes.filter(i=>Number.isInteger(i)&&i>=0&&i<RULES.lanes))].sort((a,c)=>a-c);
}

export function duckInfo(star){
  const s=DUCKY_STARS[star-1],pct=n=>Math.round(n*100)+'%';
  const steps=[
    ()=>[`鸭圈充气至 ${s.inflation} 倍，弹射挤压，造成 ${pct(s.power)} 伤害和 ${s.stun} 秒眩晕`],
    ()=>[`转动 ${s.turns*360}°，在前方 ${s.reach} 格释放 ${s.ducks} 只鸭鸭，单体最高 ${pct(s.power)}`,
      `自身移速提高 ${pct(s.move)}，持续 ${s.boost} 秒`],
    ()=>[`三颗水泡各 ${pct(s.ratios[0])}，落水 ${pct(s.ratios.at(-1))}，覆盖本行和相邻行`,
      `落水束缚 ${s.bind} 秒，演出期间自身减伤 ${pct(s.guard)}`],
    ()=>[`彩圈与橡胶鸭漂流，组成垂直转轮并爆裂，三段最高合计 ${pct(s.driftPower+s.wheelPower+s.finalPower)}`,
      `覆盖水域行道，终结眩晕 ${s.stun} 秒，浸湿并破甲 ${pct(s.armor)}`],
    ()=>[`组装巨型鸭鸭、水滑道和水上设施，逆流收束成两座水墙`,
      `第 ${s.judge} 秒水墙闭合并处决开场锁定的植物，包括首领`]
  ][star-1]();
  return {name:s.name,steps,timing:`演出 ${s.duration} 秒 · 结束后冷却 ${s.cooldown} 秒`,
    note:star>=4?'水上设施仅在演出期间存在。':''};
}

const onRows=(t,cast)=>cast.rows?.some(row=>Math.abs(row-t.lane)<.5);

function rubberDucks(b,u,cast,s,age){
  if(!cast.boosted&&ready(age,s.launch)){
    cast.boosted=true;b.applyStatus(u,EFFECTS.moveHaste(s.boost,{source:u.id,moveRate:s.move}));
  }
  const targets=meleePlants(b,u).filter(t=>forward(cast,t,s.reach));
  for(const duck of cast.ducks){
    if(duck.done||!ready(age,duck.at))continue;
    const end=s.reach*RULES.cell*duckProgress(age,duck.at,duck.at+s.flight);
    const target=targets.filter(t=>ahead(cast,t)>=duck.traveled-.095&&ahead(cast,t)<=end+.095)
      .sort((a,c)=>ahead(cast,a)-ahead(cast,c))[0];
    if(target){
      duck.done=true;duck.hitAt=age;duck.x=target.x;
      emitMelee(b,cast,'duckSplash',{x:target.x,lane:target.lane,index:duck.index});
      strikeMelee(b,u,target,cast,s.power/s.ducks,'duckSplash');
    }else if(ready(age,duck.at+s.flight))duck.done=true;
    duck.traveled=end;
  }
}

function floatBlasts(b,u,cast,s,age){
  const hits=[...s.bubbles,s.land];
  while(cast.resolved<hits.length&&ready(age,hits[cast.resolved])){
    const index=cast.resolved++,final=index===s.bubbles.length,cue=final?'duckLand':'duckPressure';
    emitMelee(b,cast,cue,{x:cast.stageX,lane:cast.lane,index});
    for(const target of meleePlants(b,u))if(onRows(target,cast)){
      if(final)strikeMelee(b,u,target,cast,s.ratios[index],cue,[EFFECTS.bind(s.bind)]);
      else strikeMelee(b,u,target,cast,s.ratios[index],cue);
    }
  }
}

function riverRush(b,u,cast,s,age){
  const timeline=[...s.drift,...s.wheelHits,s.impact];
  while(cast.resolved<timeline.length&&ready(age,timeline[cast.resolved])){
    const index=cast.resolved++,final=index===timeline.length-1,drift=index<s.drift.length;
    const cue=final?'duckFinalSplash':drift?'duckDrift':'duckWheel';
    emitMelee(b,cast,cue,{x:cast.stageX,lane:cast.stageLane,index,rows:cast.rows});
    const ratios=final?s.finalPower:drift?s.driftPower/s.drift.length:s.wheelPower/s.wheelHits.length;
    const effects=final?[EFFECTS.stun(s.stun),EFFECTS.wet(s.ailment),EFFECTS.corrosion(s.ailment,{defenseReduction:s.armor})]:undefined;
    for(const target of meleePlants(b,u))if(onRows(target,cast))strikeMelee(b,u,target,cast,ratios,cue,effects);
  }
}

function waterWorld(b,u,cast,s,age){
  if(!cast.verdict)anchorFinale(b,cast.rite);
  if(!cast.flooded&&ready(age,s.park)){
    cast.flooded=true;
    for(const target of b.units)if(target.finaleLock?.rite===cast.rite.id){
      Object.assign(target.finaleLock,{allowsAttack:false,lifted:true,waterAt:cast.started+s.park});
      b.releaseGrabbed(target);
      for(const kind of cast.rite.lockStatus)b.applyStatus(target,EFFECTS[kind](s.judge-s.park,{source:cast.rite.id}));
    }
    emitMelee(b,cast,'duckFlood',{x:cast.stageX,lane:cast.stageLane});
  }
  if(!cast.held&&ready(age,s.hold)){cast.held=true;emitMelee(b,cast,'duckStretch');}
  if(!cast.collapsing&&ready(age,s.collapse)){
    cast.collapsing=true;emitMelee(b,cast,'duckSluice',{x:cast.stageX,lane:cast.stageLane});
  }
  if(!cast.verdict&&ready(age,s.judge)){
    cast.verdict=true;
    emitMelee(b,cast,'duckVerdict',{x:cast.stageX,lane:cast.stageLane,victims:cast.rite.targets});
    releaseFinale(b,cast.rite,{feedback:'duckVerdict'});
  }
  if(!cast.caught&&ready(age,s.catchAt)){cast.caught=true;emitMelee(b,cast,'duckCatch');}
}

export function tickDucky(b,u,dt){
  const s=DUCKY_STARS[u.star-1];
  let cast=u.meleeCast;
  if(!cast&&b.canAttack(u)&&ready(b.time,u.meleeReadyAt??0)&&b.time+s.duration<=b.timeLimit&&!b.attackContext(u).blindOrigin){
    const rows=u.star===3?nearby(u.lane,s.rows):u.star===4?waterRows(b):null;
    const targets=u.star===5?judgmentTargets(b,u,t=>t.kind):meleePlants(b,u).filter(t=>rows?onRows(t,{rows}):forward(u,t,s.reach));
    if(targets.length){
      cast=beginMeleeCast(b,u,s);
      cast.rows=rows;cast.stageLane=rows?.[Math.floor(rows.length/2)]??(RULES.lanes-1)/2;
      cast.stageX=cellX((RULES.cols-1)/2);
      if(u.star===1)cast.strikeX=targets.reduce((a,c)=>ahead(cast,c)<ahead(cast,a)?c:a).x;
      if(u.star===2)cast.ducks=Array.from({length:s.ducks},(_,index)=>({index,at:s.launch+index*s.gap,traveled:0}));
      if(u.star===3){
        cast.guardStatus='damageReduction';
        b.applyStatus(u,EFFECTS.damageReduction(s.duration,{source:cast.id,reduction:s.guard}));
      }
      if(u.star===5){
        cast.rite=lockJudgment(b,u,'buoyancyJudgment',targets,cast.id);
        cast.rite.lockStatus=['buoyancy','wet'];
      }
    }
  }
  if(!cast){biteContact(b,u,dt);return false;}
  const age=b.time-cast.started;
  if(cast.star===1&&!cast.resolved&&ready(age,s.impact)){
    cast.resolved=1;
    const target=meleePlants(b,u).filter(t=>forward(cast,t,s.reach)).sort((a,c)=>ahead(cast,a)-ahead(cast,c))[0];
    if(target)cast.strikeX=target.x;
    emitMelee(b,cast,'duckBump',{x:cast.strikeX??cast.x,lane:cast.lane});
    if(target)strikeMelee(b,u,target,cast,s.power,'duckBump',[EFFECTS.stun(s.stun)]);
  }
  if(cast.star===2)rubberDucks(b,u,cast,s,age);
  if(cast.star===3)floatBlasts(b,u,cast,s,age);
  if(cast.star===4)riverRush(b,u,cast,s,age);
  if(cast.star===5)waterWorld(b,u,cast,s,age);
  if(ready(age,s.duration))endMeleeCast(b,u);
  return true;
}

export function configureDuckyTargets(b,host){
  setCell(host,4,5);host.speed=0;host.meleeReadyAt=0;
  const spots=[[[4,4]],[[4,3],[4,1],[5,3]],[[3,3],[4,2],[5,3]],[[3,0],[3,3],[4,2],[4,4],[5,1],[5,3],[2,2],[6,3]],
    [[0,1],[1,3],[2,1],[2,4],[3,3],[4,0],[4,4],[5,1],[5,4],[6,2],[7,1],[8,3]]][host.star-1];
  if(host.star===4)for(const lane of waterRows(b))if(!spots.some(([row])=>row===lane))spots.push([lane,3]);
  for(const [lane,col] of spots){
    const target=b.addUnit('plants',host.star===5&&col%3===0?'nut':'pea',1,lane,col);
    Object.assign(target,{damage:0,range:0,speed:0,hp:4200,maxHp:4200,abilityId:'bite'});
    if(host.star===1)target.x=host.x-.99;
  }
  b.lab.respawnAt=b.lab.resetAt=b.time+DUCKY_STARS[host.star-1].duration+2.3;
}
