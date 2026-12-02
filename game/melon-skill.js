import {RULES,cellX,laneZ} from './config.js';
import {clampBoardX,columnAt,footprintRadius} from './board-occupancy.js';
import {anchorFinale,finaleTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {startKnock} from './knock-motion.js';
import {EPS,cellDistance,skillStrike} from './plant-skill-projectiles.js';
import {EFFECTS} from './statuses.js';

export const MELON='classic-melon-pult',WINTER_MELON='classic-winter-melon';
export const MELON_PLANTS=[MELON,WINTER_MELON];
export const MELON_THROW_TIME=.62;
export const MELON_RECOVERY=.54;
export const MELON_RELEASE_FRAME=16;
// Centers of the fruit in the last loaded frame, in the 240×136 atlas tile.
export const MELON_RELEASE_PIXEL={[MELON]:[148,26],[WINTER_MELON]:[149,25]};
export const MELON_STARS={
  [MELON]:[
    {name:'重瓜轰击',limit:2,duration:1.2,cooldown:5,release:.35,impact:.97,radius:1.5,stun:.5},
    {name:'裂瓜散弹',limit:4,duration:2,cooldown:9,release:.35,split:.94,fragments:8,reach:4,armor:.20,
      fragmentPower:.8,seedPower:.52,armorTime:3},
    {name:'弹跳瓜王',limit:7,duration:3,cooldown:15,releases:[.31,.58,.85],lands:[1.03,1.19,1.35],
      bounceGap:.49,finish:2.71,reach:5,push:.5,armor:.30,armorTime:4,bouncePower:1.03,burstPower:2},
    {name:'巨藤军工·重瓜炮阵',limit:12,duration:4.5,cooldown:25,arm:.8,roll:2.5,jump:3.5,finish:4.16,
      engines:6,volleys:[1.38,1.92,2.45],rolls:[2.68,2.86,3.04,3.22,3.40],barragePower:5,rollPower:4,finishPower:3,
      armor:.50,armorTime:5,stun:2},
    {name:'盛夏神罚·万瓜陨世',duration:7,cooldown:60,birth:1,rain:2.3,fold:3.8,hold:4.7,release:5,verdict:5.8,
      rest:6,grove:24,giantVolume:25,vines:12,falling:32,seeds:240,feedback:'melonVerdict'}
  ],
  [WINTER_MELON]:[
    {name:'寒霜重炮',limit:2,duration:1.2,cooldown:5,release:.35,impact:.97,radius:1.5,slow:.40,slowTime:3},
    {name:'冰晶裂变',limit:4,duration:2,cooldown:9,release:.35,split:.94,fragments:8,reach:4,freeze:1.5,slow:.50,slowTime:4,
      fragmentPower:.55,seedPower:.32,breakAt:1.86,breakPower:1},
    {name:'寒冰传染',limit:7,duration:3,cooldown:15,release:.42,impact:1.07,finish:2.62,radius:3,
      jump:1.72,pace:.16,freeze:3,armor:.30,armorTime:4,spreadPower:4,breakPower:3},
    {name:'极地冰轨·冰川风暴',limit:12,duration:4.5,cooldown:25,arm:.8,storm:2,breakAt:3.5,finish:4.10,
      pillars:12,trains:3,releases:[.81,.99,1.17],contacts:[1.66,1.82,1.98],storms:[2.28,2.62,2.96,3.30],
      trainPower:5,stormPower:4,breakPower:3,freeze:4,armor:.50,armorTime:5,slow:.60,slowTime:5},
    {name:'永冻纪元·绝对零度',duration:7.2,cooldown:60,birth:1,rain:2.3,fold:3.8,hold:4.7,release:5,impact:5.57,
      verdict:6,rest:6.2,islands:18,pillars:20,crystals:260,afterglow:6,slow:.60,slowTime:6,feedback:'glacierVerdict'}
  ]
};

const clamp=t=>Math.max(0,Math.min(1,t));
export const melonEase=t=>{const x=clamp(t);return x*x*(3-2*x);};
const due=(t,at)=>t+EPS>=at;
const C=cellX((RULES.cols-1)/2);
const M=(RULES.lanes-1)/2;
const boundLane=lane=>Math.max(0,Math.min(RULES.lanes-1,lane));
const burstPoint=(x,lane)=>({x:clampBoardX(x),lane:boundLane(lane)});
const around=(point,target,radius)=>cellDistance(point.x,point.lane,target)<=radius+(footprintRadius(target)??0)+EPS;
const front=(cast,target,range)=>{const x=(target.x-cast.x)*cast.direction/RULES.cell;return x>=-.07&&x<=range+EPS;};
const inRows=(cast,target)=>cast.rows.some(row=>Math.abs(target.lane-row)<=.5);
const wetZone=(cast,target,reach)=>inRows(cast,target)&&front(cast,target,reach);
const insideArena=target=>target.hp>0&&!target.jackRetreat&&target.lane>=-.5&&target.lane<RULES.lanes-.5&&
  target.x>=RULES.defenseX&&target.x<=RULES.spawnX;

function neighbors(cast){
  const row=Math.max(1,Math.min(RULES.lanes-2,Math.round(cast.lane)));
  return [row-1,row,row+1];
}

function emit(b,cast,type,options={}){
  b.emit(type,{id:cast.source,castId:cast.id,kind:cast.kind,star:cast.star,x:cast.x,lane:cast.lane,...options});
}

export function melonPhase(kind,age){
  const winter=kind===WINTER_MELON,s=MELON_STARS[kind][4];
  if(age<s.birth)return winter?'极寒降临':'盛夏觉醒';
  if(age<s.rain)return winter?'永冻世界 · 冰河创生':'天空瓜田 · 万果生长';
  if(age<s.fold)return winter?'极地天灾 · 暴雪侵袭':'果实天灾 · 瓜籽流星雨';
  if(age<s.hold)return winter?'绝对零度 · 冰封时界':'巨瓜裂变 · 盛夏天幕';
  if(age<s.release)return '终结前 · 静止停顿';
  if(age<s.rest)return winter?'冰河终章 · 天地崩解':'万瓜齐坠 · 绝对轰杀';
  return winter?'冰河余晖':'盛夏归田';
}

export function melonInfo(kind,star){
  const s=MELON_STARS[kind][star-1],winter=kind===WINTER_MELON;
  const details=(winter?[
    '高抛冰瓜落地碎裂，命中周围 1.5 格。减速 40%，持续 3 秒。',
    '冰瓜裂为八颗六棱冰晶，冰刺散射后同步碎裂。冰冻 1.5 秒，减速 50% 持续 4 秒。',
    '寒冰在命中点 3 格内沿敌人传播，再同步碎裂。冰冻 3 秒、破甲 30%。',
    '相邻三行承受冰晶列车、暴风雪和冰轨断裂。冰冻 4 秒，解冻后减速 60% 持续 5 秒。破甲 50%。',
    '第 6 秒冰川裂纹传遍全场，统一处决当前锁定目标。极寒余波减速新入场目标 60%，持续 6 秒。'
  ]:[
    '投出双倍体积的西瓜，落地轰击周围 1.5 格并眩晕 0.5 秒。',
    '西瓜在最高点裂为八块，落地二次散射瓜籽。覆盖相邻三行前方 4 格，破甲 20%。',
    '三颗西瓜连续弹跳后齐爆。覆盖相邻三行前方 5 格，命中击退半格并破甲 30%。',
    '六座投石机分三轮饱和轰炸，三颗巨瓜沿相邻三行碾压后同步落地。破甲 50%、眩晕 2 秒。',
    '第 5.8 秒最后一批巨瓜同步撞地，统一处决当前锁定目标，包括 Boss。'
  ])[star-1];
  return {name:s.name,timing:`演出 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,
    steps:[details,star===5?'处决前保留目标存活。中断时结算暂缓的致命伤害。':`单体最高 ${s.limit*100}% 基础攻击力。`],
    note:'保留原始种植格。冷却期间可使用普通投掷。'};
}

const point=(x,lane,y=.19)=>({x,lane,y});
const casterSocket=cast=>point(cast.x+cast.direction*.33,cast.lane+.29,.94);
const arc=(flights,from,to,start,end,height,style='fruit',size=1,options={})=>{
  flights.push({from,to,start,end,height,style,size,index:flights.length,...options});
};

export function melonArc(flight,age,origin=flight.from){
  const q=clamp((age-flight.start)/(flight.end-flight.start));
  const x=origin.x+(flight.to.x-origin.x)*q;
  const lane=origin.lane+(flight.to.lane-origin.lane)*q;
  const height=origin.y+(flight.to.y-origin.y)*q+4*q*(1-q)*flight.height;
  const squash=flight.roll?0:Math.max(0,1-Math.min(q,1-q)*16)*(flight.bounce?.34:0);
  return {x,z:laneZ(lane),y:height,spin:q*(flight.roll?12:6+flight.index%5)*(flight.index%2?-1:1),
    stretch:1-squash,progress:q};
}

// Each cast uses the same impact coordinates and timestamps for simulation and rendering.
function planFlight(cast,s,target){
  const winter=cast.kind===WINTER_MELON,flights=cast.flights,focus=point(target.x,target.lane);
  const home=casterSocket(cast);
  if(cast.star===1){
    arc(flights,home,focus,s.release,s.impact,1.87,'fruit',Math.cbrt(2),{impact:'heavy',fromCaster:true});
  }else if(cast.star===2){
    const apex=point(cast.x+(target.x-cast.x)*.52,(cast.lane+target.lane)*.5,2.42);
    arc(flights,home,apex,s.release,s.split,.72,'fruit',1.65,{impact:'split',fromCaster:true});
    for(let i=0;i<s.fragments;i++){
      const row=cast.rows[i%3],spread=(Math.floor(i/3)-1)*1.14+(i%2?.22:-.16);
      const distance=Math.max(.64,Math.min(s.reach,(target.x-cast.x)*cast.direction/RULES.cell+spread));
      const landing=burstPoint(cast.x+distance*RULES.cell*cast.direction,row);
      arc(flights,apex,point(landing.x,landing.lane),s.split,1.28+i*.052,.38+(i%4)*.15,'piece',.76,{impact:'fragment'});
    }
  }else if(cast.star===3&&winter){
    arc(flights,home,focus,s.release,s.impact,2.06,'fruit',1.36,{impact:'infect',fromCaster:true});
  }else if(cast.star===3){
    for(let i=0;i<s.releases.length;i++){
      const row=cast.rows[i],distance=Math.max(.65,Math.min(s.reach,(target.x-cast.x)*cast.direction/RULES.cell));
      const a=burstPoint(cast.x+distance*cast.direction*RULES.cell,row);
      const b=burstPoint(a.x+cast.direction*.78*RULES.cell,row+(i===0?.48:i===2?-.48:.07));
      const c=burstPoint(a.x-cast.direction*.37*RULES.cell,row);
      arc(flights,home,point(a.x,a.lane,.26),s.releases[i],s.lands[i],1.28+i*.22,'fruit',1.15,{impact:'bounce',bounce:true,fromCaster:true});
      arc(flights,point(a.x,a.lane,.26),point(b.x,b.lane,.26),s.lands[i],s.lands[i]+s.bounceGap,1.05,'fruit',1.15,
        {impact:'bounce',bounce:true});
      arc(flights,point(b.x,b.lane,.26),point(c.x,c.lane,.26),s.lands[i]+s.bounceGap,s.lands[i]+2*s.bounceGap,.78,'fruit',1.15,
        {impact:'bounce',bounce:true});
      arc(flights,point(c.x,c.lane,.26),point(a.x,a.lane),s.lands[i]+2*s.bounceGap,s.finish,.48,'fruit',1.24,
        {impact:'bounceBurst',bounce:true});
    }
  }
}

function hit(b,cast,target,ratio,feedback,statuses=[]){
  const cap=cast.power*MELON_STARS[cast.kind][cast.star-1].limit;
  const prev=cast.hits[target.id]??0;
  const remaining=cap-prev,base=Math.min(remaining,cast.power*ratio*cast.scale);
  if(base<=EPS)return;
  const multiplier=b.balance.config.criticalMultiplier;
  const critical=cast.kind===MELON&&cast.star===3&&remaining>base+EPS&&multiplier>1&&b.rollCritical(true);
  const amount=critical?Math.min(remaining,base*multiplier):base;
  cast.hits[target.id]=prev+amount;
  skillStrike(b,cast,target,amount,{feedback,statuses,critical,shieldFace:'top',echo:false,damageMode:'fixed'});
}

const enemies=(b,cast)=>b.targets(cast.attack).filter(target=>!target.invulnerable);
const corrosion=s=>EFFECTS.corrosion(s.armorTime,{defenseReduction:s.armor});
const slow=s=>EFFECTS.slow(s.slowTime,{speedFactor:1-s.slow});

function infect(b,cast,s,target,parent){
  const at=point(target.x,target.lane);
  const node={...at,id:target.id,from:parent?.id,x0:parent?.x,lane0:parent?.lane,age:b.time-cast.start};
  cast.infections.push(node);
  hit(b,cast,target,s.spreadPower,'glacialSpread',[EFFECTS.freeze(s.freeze),corrosion(s)]);
  emit(b,cast,'melonLink',{x:target.x,lane:target.lane,target:target.id});
}

function impact(b,u,cast,s,flight){
  const winter=cast.kind===WINTER_MELON,loc=flight.to;
  emit(b,cast,'melonImpact',{...loc,style:flight.impact,index:flight.index});
  const others=enemies(b,cast);
  if(flight.impact==='heavy'){
    for(const t of others.filter(t=>around(loc,t,s.radius)))hit(b,cast,t,s.limit,'melonHeavy',
      winter?[slow(s)]:[EFFECTS.stun(s.stun)]);
  }else if(flight.impact==='fragment'){
    for(const t of others.filter(t=>wetZone(cast,t,s.reach)&&around(loc,t,1.38))){
      const statuses=winter?[EFFECTS.freeze(s.freeze),slow(s)]:[corrosion(s)];
      if(around(loc,t,.92))hit(b,cast,t,s.fragmentPower,'melonFragments',statuses);
      hit(b,cast,t,s.seedPower,'melonScatter',statuses);
      if(!cast.spikeTargets.includes(t.id))cast.spikeTargets.push(t.id);
    }
  }else if(flight.impact==='infect'){
    const host=others.filter(t=>around(loc,t,.81)).sort((a,c)=>cellDistance(loc.x,loc.lane,a)-cellDistance(loc.x,loc.lane,c)||a.id-c.id)[0];
    if(host){cast.infectionCenter=point(host.x,host.lane);infect(b,cast,s,host);cast.spreadAt=flight.end+s.pace;}
  }else if(flight.impact==='bounce'||flight.impact==='bounceBurst'){
    const final=flight.impact==='bounceBurst';
    for(const t of others.filter(t=>wetZone(cast,t,s.reach)&&around(loc,t,final?1.28:.97))){
      hit(b,cast,t,final?s.burstPower:s.bouncePower,final?'melonBounceBurst':'melonBounce',[corrosion(s)]);
      if(t.hp<=0||cast.pushed.includes(t.id)||t.knockFlight)continue;
      const x=clampBoardX(t.x+cast.direction*RULES.cell*s.push,footprintRadius(t));
      if(Math.abs(x-t.x)<EPS||b.placementBlockers(t,t.lane,columnAt(x)).length)continue;
      startKnock(b,u,t,{x,lane:t.lane},{kind:'melonPush',duration:.27,airborne:false,keepExactLanding:true});
      cast.pushed.push(t.id);
    }
  }
}

function resolveFlights(b,u,cast,s,age){
  for(const flight of cast.flights){
    if(flight.fromCaster&&!flight.launched&&due(age,flight.start)){
      flight.launched=true;
      emit(b,cast,'melonLaunch',{x:flight.from.x,lane:flight.from.lane,index:flight.index});
    }
    if(flight.done||!due(age,flight.end))continue;
    flight.done=true;
    impact(b,u,cast,s,flight);
  }
  const winter=cast.kind===WINTER_MELON;
  if(winter&&cast.star===2&&!cast.finished&&due(age,s.breakAt)){
    cast.finished=true;
    for(const t of enemies(b,cast).filter(t=>cast.spikeTargets.includes(t.id)))hit(b,cast,t,s.breakPower,'iceSpikes');
    emit(b,cast,'melonFracture',{style:'spikes'});
  }
  if(!winter||cast.star!==3||!cast.infectionCenter)return;
  while(cast.spreadAt<s.finish&&due(age,cast.spreadAt)){
    cast.spreadAt+=s.pace;
    const others=enemies(b,cast).filter(t=>around(cast.infectionCenter,t,s.radius)&&!cast.infections.some(n=>n.id===t.id));
    const sources=cast.infections.slice();
    for(const t of others){
      const nearest=sources.filter(node=>around(node,t,s.jump)).sort((a,c)=>cellDistance(a.x,a.lane,t)-cellDistance(c.x,c.lane,t))[0];
      if(nearest)infect(b,cast,s,t,nearest);
    }
  }
  if(!cast.finished&&due(age,s.finish)){
    cast.finished=true;
    for(const node of cast.infections){
      const t=enemies(b,cast).find(t=>t.id===node.id);
      if(t)hit(b,cast,t,s.breakPower,'glacialFracture');
      emit(b,cast,'melonImpact',{...node,style:'infectionBreak',index:node.id,id:cast.source});
    }
  }
}

function timed(b,cast,key,times,power,feedback,age,style,statuses){
  let i=cast.indices[key]??0;
  for(;i<times.length&&due(age,times[i]);i++){
    for(const t of enemies(b,cast).filter(t=>inRows(cast,t)))hit(b,cast,t,power/times.length,feedback,statuses);
    emit(b,cast,'melonCannonBeat',{x:C,lane:cast.rows[1],style,index:i});
  }
  cast.indices[key]=i;
}

function fourStars(b,cast,s,age){
  if(cast.kind===WINTER_MELON){
    timed(b,cast,'train',s.contacts,s.trainPower,'glacialTrain',age,'train');
    timed(b,cast,'iceStorm',s.storms,s.stormPower,'glacialStorm',age,'iceStorm');
    timed(b,cast,'break',[s.finish],s.breakPower,'glacialAvalanche',age,'avalanche',
      [EFFECTS.freeze(s.freeze,{then:slow(s)}),corrosion(s)]);
  }else{
    timed(b,cast,'volleys',s.volleys,s.barragePower,'melonBarrages',age,'barrage');
    timed(b,cast,'rolls',s.rolls,s.rollPower,'melonRoll',age,'roll');
    timed(b,cast,'finish',[s.finish],s.finishPower,'melonCannonFinale',age,'cannonEnd',
      [corrosion(s),EFFECTS.stun(s.stun)]);
  }
}

function beginRite(b,u,cast,s,targets){
  const rite={id:b.nextId++,kind:cast.kind,source:u.id,team:u.team,start:cast.start,end:cast.end,
    x:cast.x,lane:cast.lane,direction:cast.direction,minimumHealth:true,verdict:cast.start+s.verdict,beat:0};
  cast.rite=rite.id;
  b.melonRites.push(rite);
  lockFinale(b,rite,targets);
  emit(b,cast,'melonRiteStart');
}

export function cancelMelon(b,u){
  const cast=u.skill;
  if(!MELON_PLANTS.includes(cast?.kind))return;
  u.skill=null;
  const rite=b.melonRites.find(r=>r.id===cast.rite);
  if(rite&&!rite.resolved&&!rite.cancelled){rite.cancelled=true;releaseFinale(b,rite);}
}

export function stepMelonRites(b){
  for(const rite of b.melonRites){
    if(rite.cancelled)continue;
    const s=MELON_STARS[rite.kind][4],age=b.time-rite.start,winter=rite.kind===WINTER_MELON;
    const owner=b.units.find(u=>u.id===rite.source&&u.hp>0);
    if(!rite.resolved){
      if(!owner||owner.skill?.rite!==rite.id||!b.canAttack(owner)){
        if(owner?.skill?.rite===rite.id)cancelMelon(b,owner);
        else{rite.cancelled=true;releaseFinale(b,rite);}
        continue;
      }
      const beats=[s.birth,s.rain,s.fold,s.hold,s.release,s.impact??s.verdict-.19];
      while(rite.beat<beats.length&&due(age,beats[rite.beat])){
        b.emit('melonRiteBeat',{id:rite.id,kind:rite.kind,x:C,lane:M,beat:++rite.beat});
      }
      if(!due(b.time,rite.verdict)){anchorFinale(b,rite);continue;}
      rite.resolved=true;
      b.emit('melonVerdict',{id:rite.id,kind:rite.kind,x:C,lane:M,victims:rite.targets});
      releaseFinale(b,rite,{feedback:s.feedback});
      if(b.lab?.hostId===owner.id)b.lab.respawnAt=rite.end+(winter?1.15:.72);
    }
    if(winter&&!rite.afterglow&&due(b.time,rite.end)){
      rite.afterglow={end:rite.end+s.afterglow,seen:b.units.filter(t=>t.team!==rite.team&&insideArena(t)).map(t=>t.id)};
    }
    const wake=rite.afterglow;
    if(wake&&wake.end>b.time+EPS)for(const t of b.units){
      if(t.team===rite.team||!insideArena(t)||wake.seen.includes(t.id))continue;
      wake.seen.push(t.id);
      b.applyStatus(t,{...slow(s),source:rite.id});
      b.emit('melonAfterglow',{id:t.id,x:t.x,lane:t.lane,kind:rite.kind});
    }
  }
  b.melonRites=b.melonRites.filter(rite=>!rite.cancelled&&(rite.afterglow?.end??rite.end+.25)>b.time+EPS);
}

export function tickMelon(b,u){
  const kind=u.abilityId,star=u.star,s=MELON_STARS[kind][star-1];
  let cast=u.skill?.kind===kind?u.skill:null;
  if(!cast){
    if(u.almanacCast||!due(b.time,u.melonReadyAt??0)||b.time+s.duration>b.timeLimit+EPS)return false;
    const aim={x:u.x,lane:u.lane,direction:u.direction,attack:b.attackContext(u)};
    aim.rows=neighbors(aim);
    const targets=star===5?finaleTargets(b,u,{complete:true}):enemies(b,aim).filter(t=>inRows(aim,t)&&
      (star===4||front(aim,t,s.reach??u.range/RULES.cell)));
    if(!targets.length)return false;
    b.beginAbility(u);
    cast=u.skill={...aim,id:b.nextId++,kind,star,source:u.id,team:u.team,start:b.time,end:b.time+s.duration,
      power:b.damage(u),scale:Math.min(1,b.balance.config.directScale),flights:[],hits:{},spikeTargets:[],pushed:[],infections:[],indices:{}};
    u.melonReadyAt=cast.end+s.cooldown;
    u.cooldown=Math.max(u.cooldown,s.duration+.3);
    if(star<=3){
      const target=targets.sort((a,c)=>Math.abs(a.lane-u.lane)-Math.abs(c.lane-u.lane)||
        Math.abs(a.x-u.x)-Math.abs(c.x-u.x)||a.id-c.id)[0];
      planFlight(cast,s,target);
    }
    if(star===5)beginRite(b,u,cast,s,targets);
    emit(b,cast,'skillStart',{duration:s.duration});
  }
  const age=b.time-cast.start;
  if(star<=3)resolveFlights(b,u,cast,s,age);
  else if(star===4)fourStars(b,cast,s,age);
  if(due(b.time,cast.end)){u.skill=null;return false;}
  return true;
}

export function melonThrowFrame(age,release,windup,recovery){
  if(age<release-windup-EPS||age>=release+recovery)return null;
  if(due(age,release))return MELON_RELEASE_FRAME+24*clamp((age-release)/recovery);
  const speed=clamp((age-release+windup)/windup);
  return 3+(MELON_RELEASE_FRAME-3)*speed;
}

export function melonActorPose(cast,age){
  const s=MELON_STARS[cast.kind][cast.star-1];
  const releases=cast.star===5?(cast.kind===WINTER_MELON?[s.birth,s.release]:[]):cast.star===4?[]:
    s.releases??[s.release];
  const lingering=cast.star===5?melonEase(age/.85)*(1-melonEase((age-s.rest)/(s.duration-s.rest))):0;
  for(const [i,at] of releases.entries()){
    const before=Math.min(.46,at,at-(releases[i-1]??-1)-.05);
    const after=Math.min(.29,(releases[i+1]??Infinity)-at-.055);
    const frame=melonThrowFrame(age,at,before,after);
    if(frame===null)continue;
    const wind=clamp((age-at+before)/before),follow=clamp((age-at)/after);
    const charge=melonEase(wind)*(1-melonEase(follow/.38));
    const snap=melonEase((age-at+.025)/.085)*(1-melonEase((follow-.23)/.77));
    return {frame,stretch:1,glow:Math.max(lingering,charge,snap*.32)};
  }
  return {frame:null,stretch:1+.10*lingering,glow:lingering};
}

export function configureMelonTargets(b,host){
  const slots=host.star===5?[[0,5],[1,3],[2,6],[3,2],[3,5],[4,3],[4,6],[5,2],[5,5],[6,4],[7,6],[8,3]]:
    [[4,3],[4,4],[3,3],[5,3],[3,5],[5,5],[4,6]];
  for(const [lane,col] of slots){
    const key=host.team==='plants'?host.star===5&&lane===0?'classic-dr-zomboss':'normal':'pea';
    const target=b.addUnit(host.team==='plants'?'zombies':'plants',key,1,lane,host.direction>0?col:RULES.cols-1-col);
    const hp=host.damage*35;
    Object.assign(target,{hp,maxHp:hp,speed:0,range:0,damage:0,cooldown:120,meleeReadyAt:120,abilityId:'bite'});
  }
}
