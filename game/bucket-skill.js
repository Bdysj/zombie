import {RULES,cellX} from './config.js';
import {laneGap,setCell} from './board-occupancy.js';
import {anchorFinale,judgmentTargets,lockJudgment,releaseFinale} from './finale-lock.js';
import {EFFECTS} from './statuses.js';
import {ahead,beginMeleeCast,biteContact,emitMelee,endMeleeCast,forward,meleePlants,ready,strikeMelee} from './zombie-melee-cast.js';

export const BUCKET='classic-buckethead';
export const BUCKET_STARS=[
  {name:'钢铁头槌',duration:.8,cooldown:5,impact:.46,reach:1,power:2,stun:1},
  {name:'磁暴铁雨',duration:2,cooldown:9,launch:.82,turns:2,reach:4,hits:[.94,1.13,1.34,1.55],pierceTime:.16,
    power:4,corrosion:.20,shock:.15,ailment:3},
  {name:'液态钢铁',duration:3,cooldown:15,reach:3,rows:1,hits:[.62,1.10,1.68,2.38],ratios:[1.5,1.5,1.5,2.5],
    armor:.30,armorTime:3,reduction:.50,merge:1.92},
  {name:'熔铁天灾·钢铁洪流',duration:4,cooldown:25,rows:1,forge:.8,weave:2,hammer:3.2,
    passes:[[.95,1.17],[1.27,1.54],[1.65,1.96]],dragonPower:2.5,hammerPower:4.5,burnPower:.75,
    burn:5,armor:.50,armorTime:5,stun:2},
  {name:'万铁归宗·机械神国',duration:7.5,cooldown:60,levitate:1,assemble:2.2,awaken:3.6,converge:4.8,
    forgeCues:[2.44,2.76,3.10,3.42],hold:5.5,collision:5.8,judge:6.3,recall:6.5,catchAt:7.26,
    godScale:20,planetTurns:2,shieldRatio:1,shieldTime:8}
];
export const bucketProgress=(t,start,end)=>Math.max(0,Math.min(1,(t-start)/(end-start)));

export function bucketInfo(star){
  const s=BUCKET_STARS[star-1],pct=v=>Math.round(v*100)+'%';
  const steps=[
    ()=>[`后仰蓄力再头槌，造成 ${pct(s.power)} 伤害和 ${s.stun} 秒眩晕`],
    ()=>[`三层磁力环向本行前方 ${s.reach} 格喷射，单体最高 ${pct(s.power)}`,
      `感电降低 ${pct(s.shock)} 攻速，破甲 ${pct(s.corrosion)}，均持续 ${s.ailment} 秒`],
    ()=>[`三段液态触手各 ${pct(s.ratios[0])}，重拳 ${pct(s.ratios.at(-1))}，覆盖前方 ${s.reach} 格相邻三行`,
      `终结腐蚀 ${pct(s.armor)}，持续 ${s.armorTime} 秒。演出期间自身减伤 ${pct(s.reduction)}`],
    ()=>[`三条完整行道受到三段 ${pct(s.dragonPower)} 龙袭，战锤和 ${s.burn} 秒灼烧合计 ${pct(s.hammerPower)}`,
      `单体最高 ${pct(s.dragonPower*s.passes.length+s.hammerPower)}，破甲 ${pct(s.armor)}，眩晕 ${s.stun} 秒`],
    ()=>[`机械神像和双磁极锁定全场，第 ${s.judge} 秒统一处决，包括首领`,
      `中断立即解锁，完成后获得 ${pct(s.shieldRatio)} 最大生命值的临时护盾，持续 ${s.shieldTime} 秒`]
  ][star-1]();
  return {name:s.name,steps,timing:`演出 ${s.duration} 秒 · 结束后冷却 ${s.cooldown} 秒`,note:'掉甲后仍可生成技能用金属。'};
}

function rowsAt(lane,radius){
  const center=Math.max(radius,Math.min(RULES.lanes-1-radius,Math.round(lane)));
  return Array.from({length:radius*2+1},(_,i)=>center-radius+i);
}

function inBand(cast,t,s){
  const distance=ahead(cast,t);
  return laneGap(cast,t)<=s.rows&&distance>=-1e-8&&distance<=s.reach*RULES.cell+1e-8;
}

function fireRain(b,u,cast,s,age){
  const strikes=cast.strikes??={};
  for(const target of meleePlants(b,u)){
    if(!forward(cast,target,s.reach))continue;
    const offset=bucketProgress(ahead(cast,target),0,s.reach*RULES.cell)*s.pierceTime;
    for(const [i,at] of s.hits.entries()){
      if(!ready(age,at+offset)||((strikes[target.id]??0)&(1<<i)))continue;
      strikes[target.id]=(strikes[target.id]??0)|(1<<i);
      strikeMelee(b,u,target,cast,s.power/s.hits.length,'bucketPierce',i===s.hits.length-1?[
        EFFECTS.shock(s.ailment,{attackRate:s.shock}),EFFECTS.corrosion(s.ailment,{defenseReduction:s.corrosion})]:undefined);
    }
  }
  while(cast.resolved<s.hits.length&&ready(age,s.hits[cast.resolved]))emitMelee(b,cast,'bucketRain',{index:cast.resolved++});
}

function liquidSteel(b,u,cast,s,age){
  while(cast.resolved<s.hits.length&&ready(age,s.hits[cast.resolved])){
    const index=cast.resolved++,final=index===s.hits.length-1,cue=final?'bucketFist':'bucketTendril';
    emitMelee(b,cast,cue,{index});
    for(const target of meleePlants(b,u))if(inBand(cast,target,s))strikeMelee(b,u,target,cast,s.ratios[index],cue,
      final?[EFFECTS.corrosion(s.armorTime,{defenseReduction:s.armor})]:undefined);
  }
}

function moltenSteel(b,u,cast,s,age){
  const targets=meleePlants(b,u).filter(t=>cast.rows.includes(Math.round(t.lane)));
  const strikes=cast.strikes??={};
  if(!cast.forged&&ready(age,s.forge)){cast.forged=true;emitMelee(b,cast,'bucketForge');}
  for(const t of targets){
    const progress=bucketProgress(t.x,cellX(0),cellX(RULES.cols-1)),travel=cast.direction>0?progress:1-progress;
    for(const [i,[start,end]] of s.passes.entries()){
      if(!ready(age,start+(end-start)*travel)||((strikes[t.id]??0)&(1<<i)))continue;
      strikes[t.id]=(strikes[t.id]??0)|(1<<i);
      strikeMelee(b,u,t,cast,s.dragonPower,'bucketDragon');
    }
  }
  if(!cast.hammered&&ready(age,s.hammer)){
    cast.hammered=true;
    emitMelee(b,cast,'bucketHammer',{x:cast.stageX,lane:cast.rows[1]});
    const dps=cast.power*s.burnPower/s.burn;
    const raw=dps/Math.max(1,b.balance.statusDps('burn',1));
    const statuses=[EFFECTS.burn(s.burn,{damagePerSecond:raw,feedback:'bucketBurn',stack:true,echo:false}),
      EFFECTS.corrosion(s.armorTime,{defenseReduction:s.armor}),EFFECTS.stun(s.stun)];
    for(const t of targets)strikeMelee(b,u,t,cast,s.hammerPower-s.burnPower,'bucketHammer',statuses);
  }
}

function mechanicalKingdom(b,u,cast,s,age){
  if(!cast.verdict)anchorFinale(b,cast.rite);
  if(!cast.assembled&&ready(age,s.assemble)){cast.assembled=true;emitMelee(b,cast,'bucketAssemble');}
  while(cast.resolved<s.forgeCues.length&&ready(age,s.forgeCues[cast.resolved])){
    const index=cast.resolved++;
    emitMelee(b,cast,'bucketJoin',{x:cast.stageX+(index-1.5)*.89,lane:cast.stageLane,index});
  }
  if(!cast.bound&&ready(age,s.awaken)){
    cast.bound=true;cast.rite.magnetizedAt=cast.started+s.awaken;
    for(const target of b.units)if(target.finaleLock?.rite===cast.rite.id){
      target.finaleLock.allowsAttack=false;
      target.finaleLock.magnetizedAt=cast.rite.magnetizedAt;
      b.cancelSkill(target);b.releaseGrabbed(target);
    }
    emitMelee(b,cast,'bucketEnthrall',{x:cast.stageX,lane:cast.stageLane,victims:cast.rite.targets});
  }
  if(!cast.collided&&ready(age,s.collision)){
    cast.collided=true;emitMelee(b,cast,'bucketCollision',{x:cast.stageX,lane:cast.stageLane});
  }
  if(!cast.verdict&&ready(age,s.judge)){
    cast.verdict=true;
    emitMelee(b,cast,'bucketVerdict',{x:cast.stageX,lane:cast.stageLane,victims:cast.rite.targets});
    releaseFinale(b,cast.rite,{feedback:'bucketVerdict'});
  }
  if(ready(age,s.duration))b.applyStatus(u,EFFECTS.barrier(s.shieldTime,{source:u.id,capacity:u.maxHp*s.shieldRatio}));
}

export function tickBucket(b,u,dt){
  const s=BUCKET_STARS[u.star-1];
  let cast=u.meleeCast;
  if(!cast&&b.canAttack(u)&&ready(b.time,u.meleeReadyAt??0)&&b.time+s.duration<=b.timeLimit&&!b.attackContext(u).blindOrigin){
    const rows=u.star===4?rowsAt(u.lane,s.rows):null;
    const targets=u.star===5?judgmentTargets(b,u,t=>t.kind):meleePlants(b,u).filter(t=>u.star===4?
      rows.includes(Math.round(t.lane)):u.star===3?inBand(u,t,s):forward(u,t,s.reach));
    if(targets.length){
      cast=beginMeleeCast(b,u,s);
      cast.rows=rows;cast.stageX=cellX((RULES.cols-1)/2);cast.stageLane=(RULES.lanes-1)/2;
      if(u.star===1)cast.headbuttX=targets.reduce((first,target)=>ahead(cast,target)<ahead(cast,first)?target:first).x;
      if(u.star===3){
        cast.guardStatus='damageReduction';
        b.applyStatus(u,EFFECTS.damageReduction(s.duration,{source:cast.id,reduction:s.reduction}));
      }
      if(u.star===5)cast.rite=lockJudgment(b,u,'magneticJudgment',targets,cast.id);
    }
  }
  if(!cast){biteContact(b,u,dt);return false;}
  const age=b.time-cast.started;
  if(cast.star===1&&cast.resolved===0&&ready(age,s.impact)){
    cast.resolved=1;
    const t=meleePlants(b,u).filter(t=>forward(cast,t,s.reach)).sort((a,c)=>ahead(cast,a)-ahead(cast,c))[0];
    if(t)cast.headbuttX=t.x;
    emitMelee(b,cast,'bucketHeadbutt',{x:t?.x??cast.x+cast.direction*.62});
    if(t)strikeMelee(b,u,t,cast,s.power,'bucketHeadbutt',[EFFECTS.stun(s.stun)]);
  }
  if(cast.star===2)fireRain(b,u,cast,s,age);
  if(cast.star===3)liquidSteel(b,u,cast,s,age);
  if(cast.star===4)moltenSteel(b,u,cast,s,age);
  if(cast.star===5)mechanicalKingdom(b,u,cast,s,age);
  if(ready(age,s.duration))endMeleeCast(b,u);
  return true;
}

export function configureBucketTargets(b,host){
  setCell(host,4,5);host.speed=0;host.meleeReadyAt=0;
  const spots=[[[4,4]],[[4,4],[4,3],[4,1],[5,2]],[[3,3],[4,3],[5,3],[4,1]],
    [[3,0],[3,3],[4,2],[4,4],[5,1],[5,3],[2,2],[6,2]],
    [[0,1],[1,2],[2,0],[2,4],[3,2],[4,0],[4,3],[5,1],[5,4],[6,2],[7,1],[8,3]]][host.star-1];
  for(const [lane,col] of spots){
    const t=b.addUnit('plants',host.star===5&&col%3===0?'nut':'pea',1,lane,col);
    Object.assign(t,{damage:0,range:0,speed:0,hp:4500,maxHp:4500,abilityId:'bite'});
    if(host.star===1)t.x=host.x-.83;
  }
  b.lab.respawnAt=b.lab.resetAt=b.time+BUCKET_STARS[host.star-1].duration+2.3;
}
