import {RULES,cellX,laneZ} from './config.js';
import {aimOffset,aimVector,clampBoardX,columnAt,laneDistance,xDistance} from './board-occupancy.js';
import {startKnock} from './knock-motion.js';
import {anchorFinale,finaleTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {CHOMPER,EPS,cellDistance,skillStrike} from './plant-skill-projectiles.js';
import {EFFECTS,isAirborne} from './statuses.js';

export const CHOMP_CENTER=cellX((RULES.cols-1)/2);
export const CHOMP_ROW=(RULES.lanes-1)/2;
export const CHOMP_STARS=Object.freeze([
  {name:'猛兽撕咬',duration:1,cooldown:5,range:1.5,bite:.44,power:2,stun:.5,limit:2},
  {name:'猩红舌鞭',duration:1.8,cooldown:9,range:4,whip:.51,bite:1.06,throwAt:1.25,pull:.42,
    whipPower:1,bitePower:3,bind:2,limit:4},
  {name:'腐蚀胃酸',duration:1.92,cooldown:15,range:4.25,release:.91,flight:.64,spacing:.075,acid:3,
    dps:1,life:4,corrosion:.40,slow:.30,radius:.87,limit:7},
  {name:'深渊捕食·连环巨口',duration:3.5,cooldown:22,range:5,count:6,first:1.02,spacing:.43,fold:2.93,bite:3.14,
    ticks:4,power:2,final:4,corrosion:.50,bind:3,limit:12},
  {name:'深渊之主·吞噬万物',duration:6.5,cooldown:60,rise:1,hunt:2.2,collapse:3.8,hold:4.5,close:4.8,
    verdict:5.2,returnAt:5.5,tendrils:12,scale:20}
].map(Object.freeze));

const attained=(time,threshold)=>time+EPS>=threshold;
const clamp=value=>Math.max(0,Math.min(1,value));
export const chompEase=value=>{const t=clamp(value);return t*t*(3-2*t);};
const boundedLane=lane=>Math.max(0,Math.min(RULES.lanes-1,lane));
const forward=(cast,t,range)=> (t.x-cast.x)*cast.direction>=-.12&&xDistance(t,cast.x)<=range*RULES.cell+.02;

export function chomperSkillInfo(star){
  const s=CHOMP_STARS[star-1];
  const details=[
    '前方 1.5 格内撕咬一个敌人，眩晕 0.5 秒。',
    '舌鞭转一周后拉回前方 4 格内的一名敌人，撕咬、束缚 2 秒，再甩开。',
    '三道胃酸覆盖前方三行，初次喷射 300%，四秒腐蚀伤害共 400%。减防 40%，减速 30%。',
    '六张巨口在前方三行、五格内螺旋破土，四段连咬后齐咬。束缚 3 秒，破甲 50%。',
    '十二条藤蔓捕获施放时在场的敌人。停顿 0.3 秒后闭颚，第 5.2 秒统一绝对处决，包括 Boss。'
  ][star-1];
  return {name:s.name,timing:`冷却 ${s.cooldown} 秒`,steps:[details,
    star===5?'演出 6.5 秒，解除待处决时结算暂缓的致命伤害。':`每个目标每轮最高 ${s.limit*100}% 基础攻击力伤害。`],
    note:'技能结束后留在原始种植格子。'};
}

export function chompPhase(age,s=CHOMP_STARS[4]){
  if(age<s.rise)return '捕食本能觉醒';
  if(age<s.hunt)return '远古深渊巨口降临';
  if(age<s.collapse)return '万物捕猎';
  if(age<s.hold)return '深渊闭合';
  if(age<s.close)return '咬合前 · 心跳停顿';
  if(age<s.returnAt)return '终极吞噬 · 绝对咬杀';
  return '饱食归位';
}

function biteTargets(b,cast,range,rows=0,ground=true){
  const inReach=t=>{
    if(!cast.aim)return laneDistance(t,cast.lane)<=rows+.08&&forward(cast,t,range);
    const offset=aimOffset(cast,t,cast.aim);
    return t.id===cast.aimTarget&&Math.abs(offset.side)<=.60&&offset.ahead>=-.12&&offset.ahead<=range*RULES.cell+.45;
  };
  return b.targets(cast.attack).filter(t=>!t.invulnerable&&!t.jackRetreat&&
    (!ground||!isAirborne(t,b.time))&&inReach(t))
    .sort((a,c)=>xDistance(a,cast.x)-xDistance(c,cast.x)||a.id-c.id);
}

function biteHit(b,cast,t,ratio,limit,feedback,statuses=[]){
  const hit=cast.hits[t.id]??={direct:0};
  const spent=Math.min(limit-hit.direct,ratio*b.balance.config.directScale);
  if(spent>EPS){
    hit.direct+=spent;
    skillStrike(b,cast,t,cast.power*spent,{feedback,statuses,damageMode:'fixed',echo:false});
  }
  return hit;
}

function acidLandings(cast,s,targets){
  return [-1,0,1].map((offset,index)=>{
    const lane=boundedLane(cast.lane+offset);
    const target=targets.find(t=>laneDistance(t,lane)<.45);
    const x=clampBoardX(target?.x??cast.x+cast.direction*RULES.cell*(3.05+Math.abs(offset)*.34));
    return {index,x,lane,launch:s.release+index*s.spacing,impact:s.release+index*s.spacing+s.flight};
  });
}

function acidContact(b,field,s,impact){
  const dps=field.origin.power*s.dps;
  const scale=b.balance.statusDps('poison',1);
  for(const t of biteTargets(b,field.origin,s.range,1.08)){
    if(cellDistance(field.x,field.lane,t)>s.radius)continue;
    const hit=field.origin.hits[t.id]??={direct:0};
    if(impact)biteHit(b,field.origin,t,s.acid,s.acid,'chompAcid');
    if(hit.acid||t.hp<=0)continue;
    hit.acid=true;
    if(dps>0&&scale>0)b.applyStatus(t,EFFECTS.poison(s.life,{source:field.origin.source,
      damagePerSecond:dps/Math.max(1,scale),feedback:'chompAcidTick',stack:true,echo:false}));
    b.applyStatus(t,EFFECTS.corrosion(s.life,{source:field.origin.source,defenseReduction:s.corrosion}));
    b.applyStatus(t,EFFECTS.slow(s.life,{source:field.origin.source,speedFactor:1-s.slow}));
  }
}

export function stepChomperPools(b){
  const s=CHOMP_STARS[2];
  for(const field of b.plantFields){
    if(field.type==='chompAcid'&&field.end>b.time+EPS)acidContact(b,field,s,false);
  }
}

export function chompActorPose(cast,age){
  const s=CHOMP_STARS[cast.star-1];
  if(cast.star<=2){
    const open=chompEase(age/(s.bite*.65)),recoil=chompEase((age-s.bite)/.23);
    const snap=chompEase((age-s.bite+.12)/.12)*(1-recoil);
    const recovery=clamp((age-s.bite)/(s.duration-s.bite));
    const chew=Math.sin(recovery*Math.PI*(cast.star===1?2:1))**2;
    return {frame:age<s.bite?12+open*2:16+chew*3,widen:1+.30*snap+.17*open*(1-recoil),
      height:1+.46*open*(1-chompEase((age-s.bite)/.12))-.17*snap,tilt:.27*(1-snap)*open*(1-recoil),
      shift:.48*snap-.12*(1-open),lift:0};
  }
  if(cast.star===3){
    const charge=chompEase(age/s.release),pulse=age<s.release?Math.sin(age/s.release*Math.PI*3)**2:0;
    const spray=charge*(1-chompEase((age-s.release-.36)/.54));
    return {frame:11+spray*3,widen:1+pulse*.20,height:1+pulse*.26,tilt:.37*spray,shift:0,lift:.045*pulse};
  }
  if(cast.star===4){
    const sink=chompEase(age/.42)*(1-chompEase((age-s.fold)/.52));
    return {frame:16,widen:1+sink*.18,height:1-sink*.18,tilt:0,shift:0,lift:-sink*.37};
  }
  const gather=chompEase(age/s.rise)*(1-chompEase((age-s.collapse)/1));
  const snap=chompEase((age-s.close)/(s.verdict-s.close));
  const p=clamp((age-s.returnAt)/(s.duration-s.returnAt));
  const chew=p>0?Math.sin(p*Math.PI*3)**2:0,enlarge=Math.sin(p*Math.PI)*.25;
  return {frame:age<s.verdict?12+gather*2+snap*2:16+chew*3,widen:1+gather*.31+enlarge,
    height:1+gather*.50+enlarge-chew*.10,tilt:.37*gather,shift:0,lift:-.08*gather+.12*chew};
}

export function chompMarks(cast,s=CHOMP_STARS[3]){
  return Array.from({length:s.count},(_,i)=>({
    x:clampBoardX(cast.x+cast.direction*RULES.cell*(1.04+i*.74)),
    lane:boundedLane(cast.lane+[0,-1,1,0,1,-1][i]),wake:.39+i*.33
  }));
}

export function chompVisualPose(rite,mark,time){
  const s=CHOMP_STARS[4],age=Math.min(s.hold,time-rite.start);
  const lift=chompEase((age-s.hunt)/1.28);
  const pull=chompEase((age-2.62)/(s.hold-2.62));
  const approach=chompEase((age-3.64)/.86);
  const angle=pull*5.4,dx=mark.x-CHOMP_CENTER,dz=laneZ(mark.lane);
  const count=Math.max(1,rite.targets.length),columns=Math.ceil(Math.sqrt(count*2));
  const column=mark.slot%columns,row=Math.floor(mark.slot/columns),rows=Math.ceil(count/columns);
  const slotX=(column-(columns-1)/2)*4.2/Math.max(1,columns-1);
  const slotY=(row-(rows-1)/2)*1.25/Math.max(1,rows-1);
  return {
    x:CHOMP_CENTER+(dx*Math.cos(angle)-dz*.73*Math.sin(angle))*(1-pull)+slotX*pull,
    y:.08+lift*(.91+.13*(mark.id%5))*(1-approach)+(1.17+slotY)*approach,
    z:(dz*Math.cos(angle)+dx*.70*Math.sin(angle))*(1-pull)+.90*pull,
    roll:lift*(1-approach*.80)*Math.sin(Math.min(age,s.hold)*3.1+mark.id*2.3),
    scale:1-pull*.29
  };
}

function startRite(b,u,cast,s,targets){
  const rite={id:b.nextId++,source:u.id,team:u.team,x:u.x,lane:u.lane,direction:u.direction,
    start:b.time,end:cast.end,verdict:b.time+s.verdict,stage:0,minimumHealth:true,lockStatus:'chompLock'};
  cast.rite=rite.id;
  b.chompRites.push(rite);
  lockFinale(b,rite,targets,s.verdict);
  rite.targets.forEach((mark,slot)=>{mark.slot=slot;});
  b.emit('chompRiteStart',{id:rite.id,x:u.x,lane:u.lane});
}

function endRite(b,rite){
  if(rite.resolved||rite.cancelled)return;
  rite.cancelled=true;
  releaseFinale(b,rite);
  b.emit('chompRiteCancel',{id:rite.id,x:rite.x,lane:rite.lane});
}

export function cancelChomperSkill(b,u){
  if(u.skill?.kind!==CHOMPER)return;
  const rite=b.chompRites.find(r=>r.id===u.skill.rite);
  u.skill=null;
  if(rite&&!rite.resolved){
    u.chompReadyAt=b.time+CHOMP_STARS[4].cooldown;
    endRite(b,rite);
  }
}

export function stepChomperRites(b){
  const s=CHOMP_STARS[4];
  for(const rite of b.chompRites){
    if(rite.resolved||rite.cancelled)continue;
    const owner=b.units.find(t=>t.id===rite.source);
    if(!owner||owner.hp<=0||owner.skill?.rite!==rite.id||!b.canAttack(owner)){
      if(owner?.skill?.rite===rite.id)cancelChomperSkill(b,owner);
      else endRite(b,rite);
      continue;
    }
    const age=b.time-rite.start,beats=[s.rise,s.hunt,s.collapse,s.hold,s.close];
    while(rite.stage<beats.length&&attained(age,beats[rite.stage])){
      b.emit('chompRiteBeat',{id:rite.id,stage:++rite.stage,x:CHOMP_CENTER,lane:CHOMP_ROW});
      if(rite.stage===2)for(const t of b.units)if(t.finaleLock?.rite===rite.id)t.finaleLock.lifted=true;
    }
    if(!attained(b.time,rite.verdict)){anchorFinale(b,rite);continue;}
    rite.resolved=true;
    b.emit('chompVerdict',{id:rite.id,x:CHOMP_CENTER,lane:CHOMP_ROW,
      victims:rite.targets.map(mark=>({id:mark.id,...chompVisualPose(rite,mark,b.time)}))});
    releaseFinale(b,rite,{feedback:'chompVerdict'});
    if(b.lab?.hostId===owner.id)b.lab.respawnAt=rite.end+.48;
  }
  b.chompRites=b.chompRites.filter(rite=>!rite.cancelled&&rite.end+.25>b.time+EPS);
}

function tickTongue(b,u,cast,s,age){
  const t=b.units.find(unit=>unit.id===cast.target&&unit.hp>0&&unit.team!==u.team);
  if(cast.index===0&&attained(age,s.whip)){
    cast.index++;
    if(t&&biteTargets(b,cast,s.range).includes(t)){
      biteHit(b,cast,t,s.whipPower,s.whipPower,'chompWhip');
      cast.latched=t.hp>0;
      if(cast.latched)startKnock(b,u,t,{x:u.x+(cast.aim?.x??u.direction)*.89,
        lane:cast.aim?u.lane+cast.aim.z*.89/RULES.laneGap:t.lane},
        {kind:'chompPull',duration:s.pull,airborne:false,keepExactLanding:true});
      b.emit('chompTongueContact',{id:u.id,target:t.id,x:t.x,lane:t.lane});
    }
  }
  if(cast.index===1&&attained(age,s.bite)){
    cast.index++;
    if(t&&cast.latched&&xDistance(t,u.x)<1.62&&!t.finaleLock){
      biteHit(b,cast,t,s.bitePower,s.limit,'chompBite',[EFFECTS.bind(s.bind)]);
      cast.bit=true;
      b.emit('chompBite',{id:u.id,x:t.x,lane:t.lane,star:2});
    }
  }
  if(cast.index===2&&attained(age,s.throwAt)){
    cast.index++;
    if(t&&cast.bit)startKnock(b,u,t,{x:t.x+u.direction*RULES.cell*1.4,lane:t.lane},
      {kind:'chompThrow',duration:.38,keepExactLanding:true});
  }
}

export function tickChomper(b,u){
  const star=u.star,s=CHOMP_STARS[star-1];
  let cast=u.skill?.kind===CHOMPER?u.skill:null;
  if(!cast){
    if(!attained(b.time,u.chompReadyAt??0)||b.time+s.duration>b.timeLimit+EPS)return false;
    const attack=b.attackContext(u,star<=2),aim={x:u.x,lane:u.lane,direction:u.direction,attack};
    if(star<=2&&u.autoSkillTarget){
      aim.aim=aimVector(u,u.autoSkillTarget);
      aim.aimTarget=u.autoSkillTarget.id;
    }
    const targets=star===5?finaleTargets(b,u,{complete:true}):biteTargets(b,aim,s.range,star>=3?1:0,star!==4);
    if(!targets.length)return false;
    b.beginAbility(u);
    cast=u.skill={kind:CHOMPER,star,start:b.time,end:b.time+s.duration,...aim,
      power:b.damage(u),source:u.id,team:u.team,hits:{},index:0};
    u.chompReadyAt=cast.end+s.cooldown;
    u.classicActionAt=b.time;
    b.emit('classicPlantAction',{id:u.id,kind:CHOMPER,x:u.x,lane:u.lane});
    if(star===2)cast.target=targets[0].id;
    if(star===3){cast.acid=acidLandings(cast,s,targets);cast.launched=0;}
    if(star===5)startRite(b,u,cast,s,targets);
  }
  const age=b.time-cast.start;
  if(star===1&&cast.index===0&&attained(age,s.bite)){
    cast.index++;
    const target=biteTargets(b,cast,s.range)[0];
    if(target)biteHit(b,cast,target,s.power,s.limit,'chompBite',[EFFECTS.stun(s.stun)]);
    b.emit('chompBite',{id:u.id,x:target?.x??u.x+u.direction*.85,lane:u.lane,star});
  }else if(star===2)tickTongue(b,u,cast,s,age);
  else if(star===3){
    while(cast.acid[cast.launched]&&attained(age,cast.acid[cast.launched].launch)){
      const index=cast.launched++;
      b.emit('chompAcidLaunch',{id:u.id,x:cast.x,lane:cast.lane,index,star});
    }
    while(cast.acid[cast.index]&&attained(age,cast.acid[cast.index].impact)){
      const {x,lane}=cast.acid[cast.index++];
      // All three pools share this cast's target budget, including after their caster returns to idle.
      const field={id:b.nextId++,type:'chompAcid',x,lane,start:b.time,end:b.time+s.life,origin:cast};
      b.plantFields.push(field);acidContact(b,field,s,true);
      b.emit('chompAcidLand',{id:field.id,x,lane});
    }
  }else if(star===4){
    const effects=[EFFECTS.bind(s.bind),EFFECTS.corrosion(s.bind,{defenseReduction:s.corrosion})];
    while(cast.index<s.ticks&&attained(age,s.first+cast.index*s.spacing)){
      b.emit('chompChain',{id:u.id,x:u.x,lane:u.lane,index:cast.index++});
      for(const t of biteTargets(b,cast,s.range,1,false)){
        const cap=Math.min(s.limit-s.final,(cast.hits[t.id]?.direct??0)+s.power);
        biteHit(b,cast,t,s.power,cap,'chompChain',effects);
      }
    }
    if(cast.index===s.ticks&&attained(age,s.bite)){
      cast.index++;
      for(const t of biteTargets(b,cast,s.range,1,false)){
        const cap=Math.min(s.limit,(cast.hits[t.id]?.direct??0)+s.final);
        biteHit(b,cast,t,s.final,cap,'chompChainFinal',effects);
      }
      b.emit('chompChainFinal',{id:u.id,x:clampBoardX(u.x+u.direction*RULES.cell*2.5),lane:u.lane});
    }
  }
  if(attained(b.time,cast.end)){u.skill=null;return false;}
  return true;
}

export function configureChomperTargets(b,host){
  const cells=host.star===1?[[4,.98],[3,2],[5,2]]:host.star===2?[[4,3.23],[3,2],[5,4]]:
    host.star===5?[[0,4],[1,2],[3,1],[3,3],[4,3],[5,2],[6,4],[7,1],[8,3]]:
    [[3,1.5],[3,3.5],[4,2.1],[4,3.9],[5,2.5],[5,4.55],[6,2]];
  for(const [index,[lane,distance]] of cells.entries()){
    const x=clampBoardX(host.x+host.direction*distance*RULES.cell);
    const kind=host.team==='zombies'?'pea':host.star===5&&index===0?'classic-dr-zomboss':index===2?'shield':'normal';
    const t=b.addUnit(host.team==='plants'?'zombies':'plants',kind,1,lane,columnAt(x));
    Object.assign(t,{x,hp:host.damage*27,maxHp:host.damage*27,speed:0,range:0,damage:0,cooldown:99,
      meleeReadyAt:Infinity,abilityId:'bite'});
  }
}
