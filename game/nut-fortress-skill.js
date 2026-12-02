import {RULES,cellX,laneZ} from './config.js';
import {clampBoardX,columnAt,laneDistance,xDistance} from './board-occupancy.js';
import {anchorFinale,finaleTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {startKnock} from './knock-motion.js';
import {EPS,skillStrike} from './plant-skill-projectiles.js';
import {EFFECTS} from './statuses.js';

export const AMBER_NUT='nut',TALL_NUT='classic-tallnut';
export const FORTRESS_PLANTS=[AMBER_NUT,TALL_NUT];
export const BOARD_X=cellX((RULES.cols-1)/2),BOARD_ROW=(RULES.lanes-1)/2;
export const FORTRESS_STARS={
  [AMBER_NUT]:[
    {name:'坚壳反震',duration:.8,cooldown:5,hit:.43,radius:1,power:2,reduction:.30,protection:3},
    {name:'琥珀飞盾',duration:2,cooldown:9,radius:2.5,turns:2,count:4,launch:.86,travel:.79,spacing:.087,
      power:1.6,limit:4,shield:.20,protection:5},
    {name:'守护共鸣',duration:3,cooldown:15,radius:3,shield:.30,protection:5,hit:2.47,
      reflect:.35,reflectLimit:3,power:4,limit:7},
    {name:'琥珀圣域·不灭堡垒',duration:4.5,cooldown:25,count:12,rise:1,storm:2.2,close:3.5,
      volley:1.32,spacing:.085,perShield:.5,forms:[2.56,2.91,3.24],perForm:1,hit:4.15,final:3,limit:12,
      reduction:.60,protection:6,stun:2,push:.78},
    {name:'永恒守护·万壳天陨',duration:7,cooldown:60,rise:1,absorb:2.3,reverse:3.8,hold:4.7,fall:5,verdict:5.8,
      rest:6,plates:24,dust:300,healing:.30,shield:.50,protection:10,mark:'amberLock',feedback:'amberVerdict'}
  ],
  [TALL_NUT]:[
    {name:'磐石震踏',duration:1,cooldown:5,hit:.55,radius:1.5,power:2,stun:1,reduction:.30,protection:3},
    {name:'岩脊突刺',duration:2,cooldown:9,count:5,first:.45,spacing:.23,radius:5,power:2,limit:4,stun:1.5},
    {name:'大地之墙',duration:3,cooldown:15,wall:.62,hit:2.31,power:7,limit:7,reduction:.60,protection:5},
    {name:'群山崛起·天柱镇压',duration:4.5,cooldown:25,count:12,rise:.8,throwAt:2,close:3.2,
      volley:.89,spacing:.095,perPillar:.25,stones:[2.31,2.59,2.87,3.12],perStone:1,peaks:[3.49,3.84,4.21],
      peakPower:[1,1.5,2.5],limit:12,shield:.80,protection:8,stun:3,corrosion:.50,slow:.50},
    {name:'擎天神岳·天地镇狱',duration:7.5,cooldown:60,rise:1,absorb:2.3,reverse:3.8,gate:5,hold:5.7,fall:6,
      verdict:6.5,rest:6.8,idolScale:25,plates:24,pillars:5,dust:340,shield:1.50,protection:10,mark:'stoneLock',feedback:'mountainVerdict'}
  ]
};

const clamp=t=>Math.max(0,Math.min(1,t));
export const fortressEase=t=>{const n=clamp(t);return n*n*(3-2*n);};
const due=(t,at)=>t+EPS>=at;
const dist=(p,t)=>Math.hypot(xDistance(t,p.x)/RULES.cell,laneDistance(t,p.lane));
const across=(p,t)=>laneDistance(t,p.lane)<=1.08;
const boundLane=lane=>Math.max(0,Math.min(RULES.lanes-1,lane));

export const amberPlateSpeed=index=>1.13+(.5+.5*Math.sin(index*83.519+10.4))*.32;
const amberFinale=FORTRESS_STARS[AMBER_NUT][4];
const amberLandings=Array.from({length:amberFinale.plates},(_,plate)=>({
  plate,age:amberFinale.fall+(amberFinale.verdict-amberFinale.fall)/amberPlateSpeed(plate)
})).sort((a,b)=>a.age-b.age).filter((_,index,plates)=>index===0||index===Math.floor((plates.length-1)/2)||index===plates.length-1);

export function fortressPhase(kind,age){
  const s=FORTRESS_STARS[kind][4];
  const amber=kind===AMBER_NUT;
  if(age<s.rise)return amber?'生命之核觉醒':'大地主宰觉醒';
  if(age<s.absorb)return amber?'永恒堡垒降临':'远古神岳降临';
  if(age<s.reverse)return amber?'绝对防御 · 万物吸收':'地壳分离 · 悬浮神国';
  if(age<(s.gate??s.hold))return amber?'防御反转 · 万壳升空':'天地牢笼 · 万重封锁';
  if(age<s.hold)return '神岳天门 · 天地闭合';
  if(age<s.fall)return '终结前 · 静止停顿';
  if(age<s.rest)return amber?'万壳天陨 · 绝对反震':'天地镇狱 · 绝对灭世';
  return amber?'生命复苏':'山河归位';
}

export function fortressActorPose(cast,age){
  const amber=cast.kind===AMBER_NUT,s=FORTRESS_STARS[cast.kind][cast.star-1];
  if(cast.star===1){
    const charge=fortressEase(age/s.hit),land=fortressEase((age-s.hit)/.16);
    const rebound=(1-land)*fortressEase((age-s.hit+.074)/.074);
    return {width:1+(amber?.29*rebound:.14*land),height:1+(amber?-.28*charge*(1-land)+.28*rebound:.5*charge*(1-land)),
      lift:amber?0:.27*charge*(1-land),rock:Math.sin(age*41)*rebound*.072,glow:charge*(1-land)};
  }
  if(cast.star===5){
    const charge=fortressEase(age/s.rise),back=fortressEase((age-s.rest)/(s.duration-s.rest));
    const smash=fortressEase((age-s.fall)/(s.verdict-s.fall))*(1-back),weight=charge*(1-back);
    return {width:1+weight*(amber?.49:.57),height:1+weight*(amber?.76:2)-smash*(amber?.30:.58),
      lift:0,rock:smash*Math.sin(age*30)*.05,glow:weight};
  }
  const rise=fortressEase(age/(s.rise??.55))*(1-fortressEase((age-s.duration+.42)/.42));
  return {width:1+rise*(cast.star===4?.66:.14),height:1+rise*(cast.star===4?1:.22),lift:0,
    rock:.05*Math.sin(age*12)*rise,glow:rise};
}

export function fortressInfo(kind,star){
  const s=FORTRESS_STARS[kind][star-1];
  const details=(kind===AMBER_NUT?[
    '回弹震击周围 1 格。自身减伤 30%，持续 3 秒。',
    '四面琥珀盾绕行两圈后弹射并返回。自身获得 20% 最大生命值护盾，持续 5 秒。',
    '周围 3 格友军获得 30% 最大生命值护盾，持续 5 秒。反射与同步反震共享伤害上限。',
    '十二面护盾撞击、重组、共振。相邻三行友军减伤 60%，持续 6 秒。终结击退并眩晕 2 秒。',
    '第 5.8 秒全场处决，友军恢复 30% 最大生命并获得 50% 最大生命值护盾，持续 10 秒。'
  ]:[
    '重踏周围 1.5 格，眩晕 1 秒。自身减伤 30%，持续 3 秒。',
    '本行前方 5 格依次升起岩柱，击飞并眩晕 1.5 秒。',
    '岩墙封锁相邻三行的跳跃和突进。自身减伤 60%，持续 5 秒。',
    '十二天柱、陨弹与三座山峰镇压相邻三行。自身获得 80% 最大生命值岩甲，持续 8 秒。',
    '第 6.5 秒天地闭合时全场处决。自身获得 150% 最大生命值岩甲，持续 10 秒。'
  ])[star-1];
  return {name:s.name,timing:`持续 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps:[details,
    star===5?'锁定施放时的目标，包括 Boss，终结前暂缓致命伤害。':`单个目标每轮最多受到 ${(s.limit??s.power)*100}% 技能基础伤害。`],
    note:'演出期间保留本体原始种植格。'};
}

function emit(b,cast,type,data={}){
  b.emit(type,{id:cast.source,x:cast.x,lane:cast.lane,kind:cast.kind,star:cast.star,...data});
}
function allies(b,cast,filter){
  return b.units.filter(t=>t.hp>0&&t.team===cast.team&&(cast.team!=='plants'||t.kind)&&filter(t));
}
function enemies(b,cast,filter){
  return b.targets(cast.attack).filter(t=>!t.invulnerable&&filter(t));
}
function brace(b,owner,t,reduction,duration){
  b.applyStatus(t,EFFECTS.damageReduction(duration,{source:owner,reduction}));
}
function ward(b,source,t,ratio,duration,feedback){
  b.applyStatus(t,EFFECTS.barrier(duration,{source,capacity:t.maxHp*ratio,feedback}));
}
function damage(b,cast,t,amount,feedback,statuses=[]){
  const allowed=Math.max(0,((cast.limit??Infinity)*cast.power)-(cast.hits[t.id]??0));
  const value=Math.min(allowed,amount);
  if(value<=EPS)return;
  cast.hits[t.id]=(cast.hits[t.id]??0)+value;
  skillStrike(b,cast,t,value,{feedback,statuses,echo:false,damageMode:'fixed'});
}
const attack=(b,cast,t,power,feedback,statuses)=>damage(b,cast,t,
  cast.power*power*Math.min(1,b.balance.config.directScale),feedback,statuses);

function shove(b,u,t,amount,duration,airborne=false){
  const direction=Math.sign(t.x-u.x)||u.direction;
  const x=clampBoardX(t.x+amount*RULES.cell*direction);
  startKnock(b,u,t,{x,lane:t.lane},{kind:airborne?'ridgeLift':'amberPush',duration,airborne,keepExactLanding:true});
}

function prepareLink(b,u,cast,s){
  const protectedUnits=allies(b,cast,t=>dist(cast,t)<=s.radius+EPS);
  const field={type:'amberLink',id:b.nextId++,source:u.id,x:u.x,lane:u.lane,start:b.time,
    end:b.time+s.protection,cast,ids:protectedUnits.map(t=>t.id),charged:{},pending:[]};
  b.plantFields.push(field);
  for(const ally of protectedUnits)ward(b,field.id,ally,s.shield,s.protection,'amberLink');
}

export function recordFortressBlock(b,t,barrier,source,team,amount){
  if(team===t.team)return;
  if(barrier.feedback==='amberWard'||barrier.feedback==='amberLife'){
    b.emit('fortressBlock',{id:t.id,owner:barrier.source,x:t.x,lane:t.lane,amount,kind:AMBER_NUT});
    return;
  }
  if(barrier.feedback!=='amberLink')return;
  const field=b.plantFields.find(node=>node.type==='amberLink'&&node.id===barrier.source);
  if(!field)return;
  const s=FORTRESS_STARS[AMBER_NUT][2],attacker=b.units.find(u=>u.id===source&&u.team!==t.team&&u.hp>0);
  if(attacker&&dist(field.cast,attacker)<=s.radius+EPS){
    const spent=field.charged[source]??0,charge=Math.min(field.cast.power*s.reflectLimit-spent,amount*s.reflect);
    if(charge>EPS){
      field.charged[source]=spent+charge;
      field.pending.push({id:source,charge});
    }
  }
  b.emit('fortressBlock',{id:t.id,owner:field.source,x:t.x,lane:t.lane,amount,kind:AMBER_NUT});
}

export function absorbAmberAttack(b,t,source,team,amount){
  if(amount<=0||!team||team===t.team)return false;
  const s=FORTRESS_STARS[AMBER_NUT][4];
  const rite=b.fortressRites.find(r=>r.kind===AMBER_NUT&&r.team===t.team&&!r.cancelled&&!r.resolved&&
    due(b.time-r.start,s.absorb)&&b.time-r.start<s.reverse);
  if(!rite)return false;
  rite.absorbed=(rite.absorbed??0)+amount;
  b.emit('fortressBlock',{id:t.id,owner:rite.source,x:t.x,lane:t.lane,amount,kind:AMBER_NUT,source});
  return true;
}

export function stepFortressFields(b){
  for(const field of b.plantFields){
    if(field.type==='amberLink'){
      for(const hit of field.pending){
        const t=b.units.find(u=>u.id===hit.id&&u.hp>0&&u.team!==field.cast.team);
        if(t)damage(b,field.cast,t,hit.charge,'amberReflect');
      }
      field.pending.length=0;
    }
    if(field.type==='stoneFoundation'&&field.end>b.time+EPS){
      for(const t of enemies(b,field.cast,t=>across(field,t))){
        if(t.statuses?.some(s=>s.kind==='foundation'&&s.source===field.source&&s.until>=field.end-EPS))continue;
        b.applyStatus(t,EFFECTS.foundation(field.end-b.time,{source:field.source}));
      }
    }
  }
}

function startFinale(b,u,cast,s,targets){
  const rite={id:b.nextId++,kind:cast.kind,source:u.id,team:u.team,x:u.x,lane:u.lane,direction:u.direction,
    start:b.time,end:cast.end,verdict:b.time+s.verdict,stage:0,minimumHealth:true,
    lockStatus:s.mark,allowsAttack:cast.kind===AMBER_NUT,landed:0};
  cast.rite=rite.id;
  b.fortressRites.push(rite);
  lockFinale(b,rite,targets,s.verdict);
  emit(b,cast,'fortressRiteStart',{id:rite.id});
}
function releaseRite(b,rite){
  if(rite.resolved||rite.cancelled)return;
  rite.cancelled=true;
  releaseFinale(b,rite);
}
export function cancelFortress(b,u){
  const cast=u.skill;
  if(!FORTRESS_PLANTS.includes(cast?.kind))return;
  u.skill=null;
  const rite=b.fortressRites.find(r=>r.id===cast.rite);
  if(rite)releaseRite(b,rite);
}

export function fortressTargetPose(rite,mark,age){
  const s=FORTRESS_STARS[rite.kind][4],t=Math.min(age,s.hold);
  const amber=rite.kind===AMBER_NUT;
  const rise=amber?0:fortressEase((t-s.absorb)/1.42)*(.46+.54*fortressEase((mark.lane+.20)/2.6));
  return {id:mark.id,x:mark.x,z:laneZ(mark.lane),lane:mark.lane,y:.075+rise*(.61+(mark.id%4)*.095),
    roll:Math.sin(t*5+mark.id)*rise*.155};
}

export function stepFortressRites(b){
  for(const rite of b.fortressRites){
    if(rite.cancelled)continue;
    const amber=rite.kind===AMBER_NUT,s=FORTRESS_STARS[rite.kind][4],age=b.time-rite.start;
    if(rite.resolved){
      if(amber&&!rite.recalled&&due(age,s.rest)){
        rite.recalled=true;
        b.emit('fortressRecall',{id:rite.id,kind:rite.kind,x:rite.x,lane:rite.lane});
      }
      continue;
    }
    const owner=b.units.find(u=>u.id===rite.source&&u.hp>0);
    if(!owner||owner.skill?.rite!==rite.id||!b.canAttack(owner)){
      if(owner?.skill?.rite===rite.id)cancelFortress(b,owner);
      else releaseRite(b,rite);
      continue;
    }
    const milestones=[s.rise,s.absorb,s.reverse,s.hold,s.fall];
    while(rite.stage<milestones.length&&due(age,milestones[rite.stage])){
      b.emit('fortressRiteBeat',{id:rite.id,kind:rite.kind,x:BOARD_X,lane:BOARD_ROW,stage:++rite.stage});
      if(!amber&&rite.stage===2)for(const t of b.units)if(t.finaleLock?.rite===rite.id)t.finaleLock.lifted=true;
    }
    while(amber&&amberLandings[rite.landed]&&due(age,amberLandings[rite.landed].age)){
      const index=rite.landed++,landing=amberLandings[index],target=rite.targets[landing.plate%rite.targets.length];
      b.emit('fortressRiteLand',{id:rite.id,kind:rite.kind,index,x:target?.x??BOARD_X,lane:target?.lane??BOARD_ROW});
    }
    if(!due(b.time,rite.verdict)){anchorFinale(b,rite);continue;}
    rite.resolved=true;
    b.emit('fortressVerdict',{id:rite.id,kind:rite.kind,x:BOARD_X,lane:BOARD_ROW,
      victims:rite.targets.map(mark=>fortressTargetPose(rite,mark,s.verdict))});
    releaseFinale(b,rite,{feedback:s.feedback});
    if(amber)for(const friend of allies(b,rite,()=>true)){
      friend.hp=Math.min(friend.maxHp,friend.hp+friend.maxHp*s.healing);
      ward(b,owner.id,friend,s.shield,s.protection,'amberLife');
      b.emit('fortressRenew',{id:friend.id,x:friend.x,lane:friend.lane,kind:rite.kind});
    }
    if(b.lab?.hostId===owner.id)b.lab.respawnAt=rite.end+.55;
  }
  b.fortressRites=b.fortressRites.filter(rite=>!rite.cancelled&&rite.end+.27>b.time+EPS);
}

function pulse(b,u,cast,s,age){
  if(cast.index||!due(age,s.hit))return;
  cast.index=1;
  brace(b,u.id,u,s.reduction,s.protection);
  const effects=s.stun?[EFFECTS.stun(s.stun)]:[];
  for(const t of enemies(b,cast,t=>dist(cast,t)<=s.radius+EPS))attack(b,cast,t,s.power,'fortressPulse',effects);
  emit(b,cast,'fortressImpact',{size:s.radius});
}

export function fortressShieldPath(cast,index,s=FORTRESS_STARS[AMBER_NUT][1]){
  const angle=(index+.45)*Math.PI/2;
  return {angle,x:clampBoardX(cast.x+Math.cos(angle)*s.radius*RULES.cell),
    lane:boundLane(cast.lane+Math.sin(angle)*s.radius)};
}

function flyShields(b,cast,s,age){
  while(cast.index<s.count&&due(age,s.launch+cast.index*s.spacing)){
    const index=cast.index++;
    emit(b,cast,'fortressShieldLaunch',{index});
  }
  while(cast.phase<s.count&&due(age,s.launch+cast.phase*s.spacing+s.travel)){
    const index=cast.phase++;
    emit(b,cast,'fortressShieldReturn',{index});
  }
  const reach=s.radius*fortressEase((age-s.launch)/.37);
  for(let i=0;i<s.count;i++){
    const at=s.launch+i*s.spacing;
    if(age<at||age>at+s.travel)continue;
    const path=fortressShieldPath(cast,i,s),turn=fortressEase((age-at)/.31);
    const backward=fortressEase((age-at-.32)/(s.travel-.32)),scale=turn*(1-backward);
    const x=cast.x+(path.x-cast.x)*scale,lane=cast.lane+(path.lane-cast.lane)*scale;
    for(const t of enemies(b,cast,t=>dist(cast,t)<=s.radius+EPS&&dist({x,lane},t)<=.91&&dist(cast,t)<=reach+.76)){
      const key=i+'-'+t.id;
      if(cast.contacts.includes(key))continue;
      cast.contacts.push(key);attack(b,cast,t,s.power,'amberShield');
      emit(b,cast,'fortressImpact',{x:t.x,lane:t.lane,size:.60});
    }
  }
}

function wall(cast,b,u,s,age){
  if(!cast.wall&&due(age,s.wall)){
    cast.wall=true;
    brace(b,u.id,u,s.reduction,s.protection);
    b.plantFields.push({id:b.nextId++,type:'stoneFoundation',cast,source:u.id,x:u.x,lane:u.lane,start:b.time,end:b.time+s.protection});
  }
  if(!cast.index&&due(age,s.hit)){
    cast.index++;
    for(const t of enemies(b,cast,t=>across(cast,t)))attack(b,cast,t,s.power,'foundationWave');
    for(let i=-1;i<=1;i++)emit(b,cast,'fortressImpact',{lane:boundLane(cast.lane+i),size:2.8,index:i});
  }
}

function ridge(b,u,cast,s,age){
  while(cast.index<s.count&&due(age,s.first+cast.index*s.spacing)){
    const index=cast.index++,xDesign=cast.x+cast.direction*RULES.cell*(index+1);
    const x=clampBoardX(xDesign);
    emit(b,cast,'fortressPillar',{x,index,size:1.14});
    for(const t of enemies(b,cast,t=>laneDistance(t,cast.lane)<.16&&
      (t.x-cast.x)*cast.direction>=-.10&&(t.x-cast.x)*cast.direction<=s.radius*RULES.cell+EPS&&xDistance(t,x)<=RULES.cell*.87)){
      if((cast.hits[t.id]??0)>=cast.power*s.limit-EPS)continue;
      attack(b,cast,t,s.power,'ridgeSpike',[EFFECTS.stun(s.stun)]);
      shove(b,u,t,.37,.44,true);
    }
  }
}

function hitBeats(b,cast,times,power,feedback,age,type){
  while(cast.phase<times.length&&due(age,times[cast.phase])){
    const index=cast.phase++;
    const zone=boundLane(cast.lane+(index%3)-1);
    const x=clampBoardX(cast.x+cast.direction*RULES.cell*((index%3)-1)*1.6);
    emit(b,cast,type,{x,lane:zone,index,size:1.17+index*.23});
    for(const t of enemies(b,cast,t=>across(cast,t)))attack(b,cast,t,typeof power==='number'?power:power[index],feedback);
  }
}

function fourStar(b,u,cast,s,age){
  const amber=cast.kind===AMBER_NUT;
  if(amber){
    const milestones=[s.storm,s.close];
    while(cast.peak<milestones.length&&due(age,milestones[cast.peak]))
      emit(b,cast,'fortressFormation',{stage:++cast.peak});
  }
  while(cast.index<s.count&&due(age,s.volley+cast.index*s.spacing)){
    const index=cast.index++,lane=boundLane(cast.lane+[0,-1,1][index%3]);
    const x=cellX((index*3+1)%RULES.cols);
    emit(b,cast,amber?'fortressShieldLand':'fortressPillar',{x,lane,index,size:1.25});
    for(const t of enemies(b,cast,t=>across(cast,t)))attack(b,cast,t,amber?s.perShield:s.perPillar,amber?'amberVolley':'mountainPillar');
  }
  if(amber){
    hitBeats(b,cast,s.forms,s.perForm,'amberForms',age,'fortressWeapon');
    if(!cast.blast&&due(age,s.hit)){
      cast.blast=true;
      for(const t of enemies(b,cast,t=>across(cast,t))){
        attack(b,cast,t,s.final,'amberFortress',[EFFECTS.stun(s.stun)]);
        shove(b,u,t,s.push,.34);
      }
      emit(b,cast,'fortressImpact',{size:5.8});
    }
  }else{
    hitBeats(b,cast,s.stones,s.perStone,'mountainStone',age,'fortressWeapon');
    while(cast.peak<s.peaks.length&&due(age,s.peaks[cast.peak])){
      const index=cast.peak++;
      emit(b,cast,'fortressPeak',{index,lane:boundLane(cast.lane-1+index),size:2.9+index*.98});
      const statuses=index===s.peaks.length-1?[EFFECTS.stun(s.stun),EFFECTS.corrosion(s.stun,{defenseReduction:s.corrosion}),
        EFFECTS.slow(s.stun,{speedFactor:1-s.slow})]:[];
      for(const t of enemies(b,cast,t=>across(cast,t)))attack(b,cast,t,s.peakPower[index],'mountainPeak',statuses);
    }
  }
}

export function tickFortress(b,u){
  const kind=u.abilityId,star=u.star,s=FORTRESS_STARS[kind][star-1],amber=kind===AMBER_NUT;
  let cast=u.skill?.kind===kind?u.skill:null;
  if(!cast){
    if(!due(b.time,u.fortressReadyAt??0)||b.time+s.duration>b.timeLimit+EPS)return false;
    const aim={x:u.x,lane:u.lane,direction:u.direction,attack:b.attackContext(u,star===1)};
    const matches=t=>star>=4||star===3&&!amber?across(aim,t):
      star===2&&!amber?laneDistance(t,u.lane)<.16&&(t.x-u.x)*u.direction>=0&&xDistance(t,u.x)<=s.radius*RULES.cell+EPS:
      dist(aim,t)<=s.radius+EPS;
    const targets=star===5?finaleTargets(b,u,{complete:true}):enemies(b,aim,matches);
    if(!targets.length)return false;
    b.beginAbility(u);
    cast=u.skill={...aim,kind,star,source:u.id,team:u.team,start:b.time,end:b.time+s.duration,power:b.damage(u),
      limit:s.limit??s.power,hits:{},contacts:[],index:0,phase:0,peak:0};
    u.classicActionAt=b.time;
    u.cooldown=Math.max(u.cooldown,u.interval);
    u.fortressReadyAt=cast.end+s.cooldown;
    emit(b,cast,'skillStart',{duration:s.duration,fortress:true});
    if(amber&&star===2)ward(b,u.id,u,s.shield,s.protection,'amberWard');
    if(amber&&star===3)prepareLink(b,u,cast,s);
    if(amber&&star===4)for(const t of allies(b,cast,t=>across(cast,t)))brace(b,u.id,t,s.reduction,s.protection);
    if(!amber&&star>=4)ward(b,u.id,u,s.shield,s.protection,'stoneArmor');
    if(star===5)startFinale(b,u,cast,s,targets);
  }
  const age=b.time-cast.start;
  if(star===1)pulse(b,u,cast,s,age);
  else if(star===2){if(amber)flyShields(b,cast,s,age);else ridge(b,u,cast,s,age);}
  else if(star===3){
    if(amber&&!cast.index&&due(age,s.hit)){
      cast.index++;
      const link=b.plantFields.find(f=>f.type==='amberLink'&&f.cast===cast);
      for(const t of enemies(b,cast,t=>dist(cast,t)<=s.radius+EPS))attack(b,cast,t,s.power,'amberResonance');
      for(const friend of allies(b,cast,t=>link?.ids.includes(t.id)))emit(b,cast,'fortressImpact',{x:friend.x,lane:friend.lane,size:2});
    }
    if(!amber)wall(cast,b,u,s,age);
  }else if(star===4)fourStar(b,u,cast,s,age);
  if(due(b.time,cast.end)){u.skill=null;return false;}
  return true;
}

export function configureFortressTargets(b,host){
  const amber=host.abilityId===AMBER_NUT;
  if(amber&&host.star===2)Object.assign(host,{x:BOARD_X,col:columnAt(BOARD_X)});
  const rows=host.star===5?[0,1,3,3,4,4,5,5,6,8]:host.star<=2?[4,4,4,3,5,3,5]:[3,3,4,4,4,5,5,6];
  for(const [i,lane] of rows.entries()){
    const distance=host.star===1?.72+(i%3)*.76:1.63+(i%4)*.87;
    const spot=host.star===2&&amber?[[3,2.05],[3,5.05],[5,2.05],[5,5.05]][i%4]:null;
    const x=clampBoardX(spot?cellX(spot[1]):host.x+host.direction*distance*RULES.cell);
    const kind=host.team!=='plants'?'pea':host.star===5&&i===0?'classic-dr-zomboss':i%6===2?'shield':'normal';
    const target=b.addUnit(host.team==='plants'?'zombies':'plants',kind,1,spot?.[0]??lane,columnAt(x));
    Object.assign(target,{x,hp:Math.max(450,host.damage*28),maxHp:Math.max(450,host.damage*28),
      speed:0,damage:0,range:0,cooldown:99,meleeReadyAt:99,abilityId:'bite'});
  }
  if(amber&&host.star>=3&&host.team==='plants'){
    for(const lane of [3,5]){
      const ally=b.addUnit('plants','pea',1,lane,Math.max(0,host.col-1));
      Object.assign(ally,{damage:0,cooldown:99,hp:ally.maxHp*.66});
    }
  }
}
