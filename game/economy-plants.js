import {RULES,cellX} from './config.js';
import {laneDistance,footprintRadius} from './board-occupancy.js';
import {finaleTargets,canShareFinale,lockSharedFinale,sharedFinaleVictims,releaseSharedFinale} from './finale-lock.js';
import {slideOnBoard} from './knock-motion.js';
import {EFFECTS,isAirborne,statusOf} from './statuses.js';
import {EPS,cellDistance} from './plant-skill-projectiles.js';
import {CLASSIC_PLANTS} from './classic-plants.js';
import {stepPlantCardAudioPhase} from './plant-card-audio-phase.js';

export const SUNFLOWER='classic-sunflower',TWIN_SUNFLOWER='classic-twin-sunflower',SUN_SHROOM='classic-sun-shroom',
  MARIGOLD='classic-marigold',GOLD_MAGNET='classic-gold-magnet';
export const ECONOMY_PLANTS=[SUNFLOWER,TWIN_SUNFLOWER,SUN_SHROOM,MARIGOLD,GOLD_MAGNET];
export const ECONOMY_VERDICT='economyPlantVerdict';
export const ECONOMY_VERDICT_AT=5.8;

const cooldowns=[6,10,16,25,60],caps=[2,4,7,12,20],all={rows:Infinity};
const casterMotion={
  [SUNFLOWER]:[.18,.07],[TWIN_SUNFLOWER]:[.12,.09],[SUN_SHROOM]:[.035,.21],
  [MARIGOLD]:[.22,.20],[GOLD_MAGNET]:[.26,.10],
};
const front=(range,rows=0)=>({front:range,rows});
const field=(rows,front,back)=>({rows,front,back});
const radius=radius=>({radius});
const phases=(raise,sweep,holdStart,...names)=>({edges:[.8,raise,sweep,holdStart+.3,6.1],hold:holdStart,resume:holdStart+.3,names});
const beat=(at,power,shape,extra)=>({at,power,shape,...extra});
const repeated=(times,power,shape)=>times.map(at=>beat(at,power,shape));
const card=(base,names,durations,ranges,descriptions,beats,rewards,cinematic,extras={})=>({
  base,stars:names.map((name,i)=>({name,duration:durations[i],range:ranges[i],description:descriptions[i],
    beats:beats[i]??[],reward:rewards[i],cooldown:cooldowns[i],cap:caps[i],...extras[i+1],...(i===4?cinematic:{})}))
});

export const ECONOMY_SPECS={
  [SUNFLOWER]:card(18,['晨露聚光','双镜金穗','追日光渠','追日镜田','曙光司辰·万葵献日'],[1,2,3,4.6,7],
    [front(4),radius(2.5),front(5,1),field(1),all],
    ['聚起一颗低弧暖露，落向最近敌人。','左右反光片折射两道窄光，依次照在同一目标上。',
      '三个光盘沿三行扫过后合光，友军恢复最大生命值 8%。','六片镜盘接力扫光，友军治疗 15%，并获 15% 伤害减免持续 4 秒。',
      '十二面镜盘校准日光。终结时全场友军恢复最大生命值 25%。'],
    [[beat(.64,2,'dew',{aim:true})],[beat(.88,2,'mirror',{aim:true}),beat(1.63,2,'mirror',{aim:true})],
      [...repeated([1.01,1.75],1.9,'sweep'),beat(2.63,3.2,'sunRing')],
      [...repeated([2.52,2.82,3.12,3.42],1.9,'sweep'),beat(4.17,4.4,'sunRing')]],
    [1,2,3,4,6],phases(2.3,3.9,5,'向光','镜田起身','星火传递','日晷归线','万葵献日','夕照'),
    {3:{heal:.08},4:{heal:.15,reduction:.15,buffTime:4},5:{heal:.25}}),
  [TWIN_SUNFLOWER]:card(20,['拍档点灯','双色日轮','双轨光桥','昼夜双塔·日弧接力','双日并临·永昼同频'],[1.1,2,3.1,4.7,7],
    [front(3,1),front(4,1),front(5,1),field(1),all],
    ['两颗日光核错半拍落向同一目标。','暖橙与亮金光轮交叉后向两侧舒展。',
      '高低双桥反向扫击，友军获得 15% 最大生命值护盾，持续 5 秒。',
      '双塔交替投出日轮，最后同步压低。友军获得 25% 最大生命值护盾，持续 6 秒。',
      '双日对齐，目标两侧影子归一。全场友军获得 40% 最大生命值护盾，持续 8 秒。'],
    [repeated([.58,.83],1,'twinOrb').map(e=>({...e,aim:true})),
      [...repeated([.81,1.34],1.8,'twinArc'),beat(1.74,.4,'eclipse')],
      [...repeated([1.13,1.79],2.1,'bridge'),beat(2.69,2.8,'eclipse')],
      [...repeated([1.32,1.87,2.51,3.25],1.8,'twinArc'),beat(4.19,4.8,'eclipse')]],
    [2,3,4,5,8],phases(2.2,3.8,5.1,'分光','双日升起','反向接力','同频','双影归一','花头回落'),
    {3:{shield:.15,buffTime:5},4:{shield:.25,buffTime:6},5:{shield:.40,buffTime:8}}),
  [SUN_SHROOM]:card(17,['初生孢灯','夜光蓄糖','菌网授光','晨曦培育场','万菇破晓·金色菌日'],[1,2,3,4.6,7],
    [front(3),radius(2),field(1,2,2),field(1),all],
    ['暖黄孢子贴盖向上抛出，在近处目标肩边炸开。','左右孢灯先贴地蔓延，再错时跳起。',
      '菌丝三次搬运光珠。友军普攻攻速提升 15%，持续 5 秒。','幼菇、展盖菇、成熟菇分层输光，友军普攻攻速提升 25%，持续 6 秒。',
      '菌林将晨线送过棋盘。全场友军普攻攻速提升 40%，持续 8 秒。'],
    [[beat(.62,2,'spore',{aim:true})],repeated([.82,1.56],2,'spore'),
      [...repeated([.89,1.38,1.91],1.4,'mycelium'),beat(2.62,2.8,'bloomMushroom')],
      [...repeated([1.16,1.89,2.57,3.18],1.75,'mycelium'),beat(4.09,5,'bloomMushroom')]],
    [1,2,3,4,6],phases(2.2,3.9,5,'夜间发芽','三龄菌林','孢云搬运','晨线贴地','破晓','菌日消散'),
    {3:{rate:.15,buffTime:5},4:{rate:.25,buffTime:6},5:{rate:.4,buffTime:8}}),
  [MARIGOLD]:card(19,['金瓣印','双模花币','花币滚槽','百瓣金工坊','满庭金印·万瓣同铸'],[1,2,3.1,4.6,6.9],
    [front(4),front(3,1),front(5,1),field(1),all],
    ['金瓣卷成薄币，在近处敌人脚下压印。','薄币分别走高低抛物线，第二枚压亮花纹。',
      '花币沿卷槽弹跳后折返，碎箔使目标腐蚀 25%，持续 3 秒。','六个压模批量弹出薄币和厚章，重压使目标眩晕 1.5 秒。',
      '十二座花瓣铸台对齐，上下金印同步闭合。'],
    [[beat(.64,2,'coin',{aim:true})],[beat(.8,1.6,'coin'),beat(1.55,2.4,'coinHigh')],
      [beat(1.03,2.2,'coinRoll'),beat(1.72,2.2,'coinReturn'),beat(2.69,2.6,'foil',{corrode:.25,lasting:3})],
      [...repeated([2.50,2.73,2.96,3.19],1.5,'coin'),beat(3.55,3,'coinHigh'),beat(4.17,3,'stamp',{stun:1.5})]],
    [1,2,3,4,6],phases(2.2,3.9,5,'花开铺金','空中铸台','百道压印','聚箔','万瓣同铸','薄金入土')),
  [GOLD_MAGNET]:card(22,['吸金回摆','双极搜金','战利品回旋带','黄金回收站·反极轮','金潮逆极·万物归库'],[1,2,3,4.6,6.9],
    [radius(3),radius(4),field(1,3,3),field(1),all],
    ['金属薄片绕过目标，再回摆撞击。','双极换轨两次扫击，第二击腐蚀 20%，持续 3 秒。',
      '四枚回收信标送出往返磁片，终段束缚 2 秒。','四座磁极连放刃雨，最后收束，击退 0.5 格并眩晕 1.5 秒。',
      '八个高低轨道同时翻极，终结后按唯一击败事件拾取金币。'],
    [[beat(.66,2,'metalReturn')],[beat(.83,2,'magnetic'),beat(1.56,2,'metalReturn',{corrode:.2,lasting:3})],
      [...repeated([1.02,1.49,1.96],1.4,'magnetic'),beat(2.62,2.8,'metalReturn',{bind:2})],
      [...repeated([2.53,2.84,3.15,3.46],1.75,'metalRain'),beat(4.15,5,'metalReturn',{push:.5,stun:1.5})]],
    [1,2,3,4,6],phases(2.3,3.9,5,'磁极校正','回收轨道','环流换向','两极压近','同步回收','磁力卸荷'),
    {1:{mark:4},2:{mark:5},3:{mark:6},4:{mark:8}})
};

const specOf=c=>ECONOMY_SPECS[c.kind].stars[c.star-1];
export function economyOnHold(c,age){
  const s=specOf(c);
  return c.star===5&&age+EPS>=s.hold&&age+EPS<s.resume;
}

export function economyPhase(c,age){
  const s=specOf(c);
  if(c.star!==5)return s.name;
  if(economyOnHold(c,age))return '终结前 · 停顿';
  const stage=s.edges.findIndex(end=>age+EPS<end);
  return s.names[stage<0?5:stage];
}

export function sunShroomSize(seconds){
  const mature=CLASSIC_PLANTS[SUN_SHROOM].behavior.growAfter;
  const shade=(at)=>{const t=Math.max(0,Math.min(1,(seconds-at+.60)/.60));return t*t*(3-2*t);};
  return .66+.18*shade(mature/2)+.16*shade(mature);
}

export function economyPose(c,age){
  const s=specOf(c);
  if(c.star===5){
    const time=economyOnHold(c,age)?s.hold:age;
    const lower=Math.min(1,Math.max(0,(time-s.edges[2])/(s.hold-s.edges[2])));
    const [bend,compression]=casterMotion[c.kind];
    if(time<s.resume){
      const rise=Math.min(1,time/1.2);
      return {frame:.12+.31*rise-.19*lower,tilt:bend*(rise-1.38*lower),
        spring:.07*rise-compression*lower};
    }
    const impact=Math.min(1,(time-s.resume)/(ECONOMY_VERDICT_AT-s.resume));
    const recover=Math.max(0,Math.min(1,(time-ECONOMY_VERDICT_AT)/(s.duration-ECONOMY_VERDICT_AT)));
    return {frame:.24+.47*impact+.28*recover,tilt:bend*(impact-.38)*(1-recover),
      spring:-compression*(1-recover)+.15*Math.sin(recover*Math.PI)};
  }
  const cue=s.beats.findLast(e=>e.at-.32<=age);
  if(!cue||age>cue.at+.19)return null;
  const q=(age-cue.at+.32)/.51;
  return {frame:.08+.89*q,tilt:.14*Math.sin(q*2*Math.PI),spring:.12*Math.sin(q*Math.PI)};
}

function formatRange({front,back,rows,radius}){
  if(radius)return `自身半径 ${radius} 格`;
  if(rows===Infinity)return '全场';
  if(front===undefined)return '相邻三条完整行道';
  if(back)return front===back&&front===2?'以自身为中心 3×5 格':`相邻三行前后各 ${front} 格`;
  return `${rows?'相邻三行':'本行'}前方 ${front} 格`;
}

export function economyInfo(kind,star){
  const {base,stars}=ECONOMY_SPECS[kind],s=stars[star-1],magnet=kind===GOLD_MAGNET;
  return {name:s.name,timing:`演出 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,
    steps:[s.description,`作用范围 ${formatRange(s.range)}。`,star===5?
      `第 ${s.hold.toFixed(1)}～${s.resume.toFixed(1)} 秒停顿，第 5.8 秒绝对处决开场锁定的敌人。`:
      `单体伤害上限 ${s.cap*100}% 技能基础攻击力。`,magnet?
      `${star===5?'终结处决':`标记持续 ${s.mark} 秒`}，每个击败事件只回收 1 金币。技能回收上限 ${s.reward} 金币。`:
      `整次技能奖励 ${s.reward} 金币。`],
    note:`一星技能基础攻击力 ${base}，随星级成长。被动产金照常运行，封场后停止发放金币。`};
}

const markOf=(b,t)=>({id:t.id,x:t.x,lane:t.lane,col:t.col,airborne:isAirborne(t,b.time)});
const eventOf=(c,extra)=>({id:c.source,castId:c.id,kind:c.kind,star:c.star,x:c.x,lane:c.lane,...extra});
const inRange=(c,t,{rows=0,front=Infinity,back=front===Infinity?Infinity:.12,radius})=>{
  if(radius!==undefined)return cellDistance(c.x,c.lane,t)<=radius+EPS;
  const x=(t.x-c.x)*c.direction/RULES.cell,body=footprintRadius(t);
  return laneDistance(t,c.lane)<=rows+.10&&x+body>=-back-EPS&&x-body<=front+EPS;
};
const nearby=(b,c,s)=>b.targets(c.attack).filter(t=>!t.invulnerable&&!t.grabbedBy&&inRange(c,t,s.range)&&
  ((!t.dolphinSubmerged&&!t.reserveSubmerged&&!t.snorkelSubmerged)||t.illuminatedUntil>b.time))
  .sort((a,d)=>cellDistance(c.x,c.lane,a)-cellDistance(c.x,c.lane,d)||a.id-d.id);
const allies=(b,c,s)=>b.units.filter(t=>t.team===c.team&&t.hp>0&&inRange(c,t,s.range));
const canAid=(b,c,s)=>allies(b,c,s).some(t=>
  s.heal&&t.hp<t.maxHp-EPS||t.id!==c.source&&(s.shield||s.rate&&t.damage>0||s.reduction));

export function startEconomyPlant(b,u){
  if(u.skill||u.economyReadyAt>b.time+EPS||!b.canAttack(u))return;
  const kind=u.abilityId,star=u.star,{base,stars}=ECONOMY_SPECS[kind],s=stars[star-1];
  if(b.time+s.duration>b.timeLimit+EPS)return;
  const c={economyPlant:true,kind,star,source:u.id,team:u.team,direction:u.direction,x:u.x,lane:u.lane,
    start:b.time,end:b.time+s.duration,attack:b.attackContext(u),index:0,paid:{},
    power:b.balance.attackValue(base*RULES.gradeScales[star-1])};
  if(c.attack.blindOrigin)return;
  const locked=star===5?finaleTargets(b,u,{complete:true,acceptLocked:canShareFinale}):null;
  const aim=locked?locked[0]:nearby(b,c,s)[0];
  if(!aim&&(locked||!canAid(b,c,s)))return;
  c.id=b.nextId++;c.aim=markOf(b,aim??u);u.skill=c;u.economyReadyAt=c.end+s.cooldown;
  if(kind===GOLD_MAGNET)c.loot={id:c.id,source:c.source,team:c.team,star,remaining:s.reward};
  if(locked){
    c.rite={id:c.id,source:c.source,team:c.team,mark:ECONOMY_VERDICT,minimumHealth:true};
    lockSharedFinale(b,c.rite,locked,t=>markOf(b,t));
  }
  b.beginAbility(u);
  if(u.skill!==c)return;
  b.emit('economyPlantStart',eventOf(c,{duration:s.duration}));
  b.emit('skillStart',eventOf(c,{duration:s.duration}));
}

function markLoot(b,c,t,duration){
  if(!c.loot?.remaining||b.rush)return;
  const marks=(t.economyLoot??[]).filter(m=>m.until>b.time+EPS&&m.ledger.remaining>0);
  if(!marks.some(m=>m.ledger===c.loot))marks.push({ledger:c.loot,until:b.time+duration});
  t.economyLoot=marks;
}

export function collectMarkedGold(b,defeated,team,source){
  if(b.rush||defeated.goldCollected)return false;
  const candidates=[];
  for(const {ledger,until} of defeated.economyLoot??[]){
    if(until<=b.time+EPS||!ledger.remaining||ledger.team!==team)continue;
    const unit=b.units.find(u=>u.id===ledger.source&&u.team===team&&u.hp>0&&u.abilityId===GOLD_MAGNET);
    if(unit)candidates.push({unit,ledger});
  }
  candidates.sort((a,d)=>Number(d.unit.id===source)-Number(a.unit.id===source)||
    cellDistance(defeated.x,defeated.lane,a.unit)-cellDistance(defeated.x,defeated.lane,d.unit)||a.ledger.id-d.ledger.id);
  const selected=candidates[0];
  if(!selected)return false;
  const {unit,ledger}=selected;
  defeated.goldCollected=true;
  ledger.remaining--;
  b.economy[team]++;
  b.emit('economyGold',{id:unit.id,kind:GOLD_MAGNET,star:ledger.star,castId:ledger.id,amount:1,
    defeatId:defeated.id,fromX:defeated.x,fromLane:defeated.lane,x:unit.x,lane:unit.lane});
  return true;
}

function rewardCast(b,c,s){
  if(b.rush||c.kind===GOLD_MAGNET||c.rewarded)return;
  c.rewarded=true;
  b.economy[c.team]+=s.reward;
  b.emit('economyGold',eventOf(c,{amount:s.reward}));
}

function teamBuff(b,c,s){
  if(!s.heal&&!s.shield&&!s.rate&&!s.reduction)return;
  for(const t of allies(b,c,s)){
    const heal=s.heal?Math.min(t.maxHp-t.hp,t.maxHp*s.heal):0;
    t.hp+=Math.max(0,heal);
    if(s.shield)b.applyStatus(t,EFFECTS.barrier(s.buffTime,{source:'twin-sunflower',feedback:'sunWard',capacity:t.maxHp*s.shield}));
    if(s.rate&&t.damage>0)b.applyStatus(t,EFFECTS.frenzy(s.buffTime,{source:c.source,frenzyStyle:'sunrise',attackRate:s.rate}));
    if(s.reduction)b.applyStatus(t,EFFECTS.damageReduction(s.buffTime,{source:c.source,reduction:s.reduction}));
    b.emit('economyPlantAid',eventOf(c,{target:t.id,x:t.x,lane:t.lane,heal:Math.max(0,heal)}));
  }
}

function pushTarget(b,u,c,t,distance){
  if(!distance||isAirborne(t,b.time))return;
  const direction=Math.sign(t.x-c.x)||c.direction;
  slideOnBoard(b,u,t,direction*distance*RULES.cell,{kind:'magnetKnock',duration:.22});
}

function applyBeat(b,u,c,s,e){
  const victims=[];
  for(const t of nearby(b,c,s)){
    if(e.aim&&t.id!==c.aim.id)continue;
    const power=Math.min(e.power*c.power,s.cap*c.power-(c.paid[t.id]??0));
    if(power<=EPS)continue;
    const statuses=[];
    if(e.corrode)statuses.push(EFFECTS.corrosion(e.lasting,{defenseReduction:e.corrode}));
    if(e.bind)statuses.push(EFFECTS.bind(e.bind));
    if(e.stun&&!e.push)statuses.push(EFFECTS.stun(e.stun));
    if(c.loot)markLoot(b,c,t,s.mark);
    b.strike(u,t,power,{damageMode:'fixed',critical:false,echo:false,feedback:'economyPlant',statuses});
    c.paid[t.id]=(c.paid[t.id]??0)+power;
    victims.push(markOf(b,t));
    pushTarget(b,u,c,t,e.push);
    if(e.stun&&e.push&&t.hp>0)b.applyStatus(t,EFFECTS.stun(e.stun,{source:c.source}));
  }
  if(victims.length)c.contacted=true;
  b.emit('economyPlantImpact',eventOf(c,{style:e.shape,beat:c.index-1,victims}));
}

export function cancelEconomyPlant(b,u){
  const c=u.skill;
  if(!c?.economyPlant)return;
  u.skill=null;u.economyReadyAt=b.time+specOf(c).cooldown;
  if(c.rite&&!c.resolved)releaseSharedFinale(b,c.rite);
  b.emit('plantCardAudioCancel',eventOf(c));
}

export function stepEconomyPlant(b,u){
  const c=u.skill;
  if(!c?.economyPlant)return;
  if(u.hp<=0||u.abilityId!==c.kind||u.team!==c.team||u.supportLostAt!==undefined||u.grabbedBy){cancelEconomyPlant(b,u);return;}
  if(statusOf(u,'timeStop',b.time))return;
  if(!b.canAttack(u)||b.attackContext(u).blindOrigin){cancelEconomyPlant(b,u);return;}
  const s=specOf(c),age=b.time-c.start;
  if(c.star===5){
    stepPlantCardAudioPhase(b,c,s);
    if(!c.resolved&&age+EPS>=ECONOMY_VERDICT_AT){
      c.resolved=true;
      const victims=sharedFinaleVictims(b,c.rite);
      if(c.loot){
        const ids=new Set(victims.map(t=>t.id));
        for(const t of b.units)if(ids.has(t.id))markLoot(b,c,t,1);
      }
      b.emit(ECONOMY_VERDICT,eventOf(c,{victims}));
      releaseSharedFinale(b,c.rite,{feedback:ECONOMY_VERDICT,floor:c.power*s.cap},victims);
      teamBuff(b,c,s);
      rewardCast(b,c,s);
    }
  }else while(c.index<s.beats.length&&age+EPS>=s.beats[c.index].at){
    applyBeat(b,u,c,s,s.beats[c.index++]);
    const activeBridge=c.kind===TWIN_SUNFLOWER&&c.star===3;
    if(activeBridge&&c.index===1)teamBuff(b,c,s);
    if(c.index===s.beats.length){
      if(!activeBridge)teamBuff(b,c,s);
      if(c.contacted)rewardCast(b,c,s);
    }
  }
  if(age+EPS>=s.duration){
    u.skill=null;u.economyReadyAt=b.time+s.cooldown;b.emit('skillEnd',eventOf(c));
    if(b.lab?.hostId===u.id&&c.star===5)b.lab.respawnAt=b.time+1.2;
  }
}

export function configureEconomyTrial(b,u){
  const direction=u.direction;
  const enemyLocations=u.star===5?[[0,5],[1,2],[2,5],[3,4],[4,2],[4,4],[5,3],[6,5],[7,2],[8,6]]:
    [[4,u.col+direction],[3,u.col+direction],[5,u.col+direction],[4,u.col+direction*2],[2,3],[6,3]];
  for(const [lane,col] of enemyLocations){
    const team=u.team==='plants'?'zombies':'plants';
    const t=b.addUnit(team,team==='plants'?'pea':u.star===5&&lane===1?'classic-dr-zomboss':'normal',1,lane,col);
    Object.assign(t,{hp:3600,maxHp:3600,speed:0,range:0,damage:0,cooldown:90,meleeReadyAt:90});
  }
  for(const [lane,col] of [[4,u.col-direction],[3,u.col+direction],[5,u.col+direction],[2,1],[6,1]]){
    const t=b.addUnit(u.team,u.team==='plants'?'pea':'normal',1,lane,col);
    Object.assign(t,{hp:t.maxHp*.55,speed:0,range:0,cooldown:90,meleeReadyAt:90});
  }
}
