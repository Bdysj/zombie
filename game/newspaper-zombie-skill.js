import {RULES,cellX} from './config.js';
import {laneGap,xGap} from './board-occupancy.js';
import {EFFECTS} from './statuses.js';

const EPSILON=1e-8;
const STUN=.6;
const RAGE={tear:.8,duration:5,cooldown:8,bonus:.6,bleed:.2};
const RAIN={duration:5,count:24,cooldown:8};
export const NEWSPAPER_BLACKOUT={drop:.9,darken:3,hold:2,reveal:2,cooldown:20};
const due=(time,at)=>time+EPSILON>=at;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const lerp=(a,b,t)=>a+(b-a)*t;

export function newspaperSkillInfo(star){
  return [
    {name:'读报啃咬',timing:'普通攻击',steps:['沿本路接近敌人','近身啃咬'],note:''},
    {name:'重咬震慑',timing:'命中眩晕 0.6 秒',steps:['近身啃咬','命中附带短暂眩晕'],note:''},
    {name:'撕报狂怒',timing:'亢奋与出血 5 秒 · 冷却 8 秒',steps:['近身后撕碎手中的报纸','获得 5 秒亢奋，攻击加成 60%','亢奋期间的啃咬附带 5 秒出血'],note:'出血每秒造成该次攻击伤害的 20%。'},
    {name:'随风报纸雨',timing:'罩头失明 5 秒 · 冷却 8 秒',steps:['多份报纸从天空随风飘落','落在单位头上时遮住视野','每个单位同时只能被一份报纸盖住，5 秒后纸张消失'],note:'报纸可盖住落点上的任一阵营单位。'},
    {name:'遮天巨报',timing:'3 秒变黑 · 2 秒全黑 · 2 秒恢复',steps:['巨大报纸覆盖整个棋盘，场上所有单位失明','全屏逐渐变黑，包括技能与卡牌面板','黑暗中移除双方其余单位，画面逐渐恢复'],note:'施法者留下，画面恢复后进入 20 秒冷却。'}
  ][star-1];
}

function event(b,type,u){
  b.emit(type,{id:u.id,x:u.x,lane:u.lane});
}

export function paperPosition(sheet,time){
  const t=clamp((time-sheet.start)/(sheet.landAt-sheet.start),0,1);
  const wave=Math.sin(Math.PI*t);
  return {
    x:lerp(sheet.fromX,sheet.x,t)+wave*Math.sin(t*9+sheet.phase)*.43,
    lane:lerp(sheet.fromLane,sheet.lane,t)+wave*Math.cos(t*6+sheet.phase)*.23,
    y:lerp(5.9,1.04,Math.pow(t,.86)),t
  };
}

function startRain(b,u){
  const spotted=b.enemies(u).slice(0,RAIN.count-6);
  const start=b.time;
  let last=start;
  for(let i=0;i<RAIN.count;i++){
    const target=spotted[i];
    const x=target?.x??cellX(Math.floor(b.rng()*RULES.cols));
    const lane=target?.lane??Math.floor(b.rng()*RULES.lanes);
    const startAt=start+i*.054;
    const landAt=startAt+1.15+b.rng()*.7;
    b.newsSheets.push({id:b.nextId++,source:u.id,start:startAt,landAt,x,lane,
      fromX:x-(1.25+b.rng()*1.8),fromLane:lane+(b.rng()-.5)*1.3,phase:b.rng()*Math.PI*2});
    last=Math.max(last,landAt);
  }
  b.beginAbility(u);
  u.newsReadyAt=last+RAIN.cooldown;
  event(b,'newsRain',u);
}

function landPaper(b,sheet){
  const targets=b.units.filter(target=>target.hp>0&&
    Math.abs(target.x-sheet.x)<=.44&&Math.abs(target.lane-sheet.lane)<=.38);
  targets.sort((a,c)=>Math.abs(a.x-sheet.x)-Math.abs(c.x-sheet.x)||
    Math.abs(a.lane-sheet.lane)-Math.abs(c.lane-sheet.lane)||a.id-c.id);
  const target=targets[0];
  if(!target||target.newsHat?.until>b.time+EPSILON)return;
  if(b.applyStatus(target,EFFECTS.blind(RAIN.duration,{source:sheet.source}))){
    target.newsHat={sheetId:sheet.id,until:b.time+RAIN.duration};
    event(b,'newsHat',target);
  }
}

export function newspaperDarkness(scene,time){
  if(!scene||time<scene.landAt)return 0;
  if(time<scene.darkAt)return clamp((time-scene.landAt)/NEWSPAPER_BLACKOUT.darken,0,1);
  if(time<scene.revealAt)return 1;
  return clamp((scene.endAt-time)/NEWSPAPER_BLACKOUT.reveal,0,1);
}

function startBlackout(b,u){
  const config=NEWSPAPER_BLACKOUT;
  const start=b.time,landAt=start+config.drop,darkAt=landAt+config.darken,
    revealAt=darkAt+config.hold,endAt=revealAt+config.reveal;
  b.newsBlackout={source:u.id,start,landAt,darkAt,revealAt,endAt};
  if(b.lab?.hostId===u.id)b.lab.respawnAt=endAt+2;
  b.beginAbility(u);
  u.newsReadyAt=endAt+config.cooldown;
  event(b,'newsBlackout',u);
}

export function tickNewspaperEffects(b){
  for(const unit of b.units){
    if(unit.newsHat&&due(b.time,unit.newsHat.until))delete unit.newsHat;
    if(!unit.newsTear||!due(b.time,unit.newsTear.end))continue;
    delete unit.newsTear;
    if(unit.hp<=0)continue;
    unit.newsTorn=true;
    unit.newsRageUntil=b.time+RAGE.duration;
    unit.newsReadyAt=b.time+RAGE.cooldown;
    b.applyStatus(unit,EFFECTS.frenzy(RAGE.duration,{source:unit.id,attackBonus:unit.damage*RAGE.bonus}));
  }
  if(b.newsSheets.length){
    b.newsSheets=b.newsSheets.filter(sheet=>{
      if(!due(b.time,sheet.landAt))return true;
      landPaper(b,sheet);
      return false;
    });
  }
  const scene=b.newsBlackout;
  if(!scene)return;
  if(!scene.landed&&due(b.time,scene.landAt)){
    scene.landed=true;
    for(const unit of b.units)b.applyStatus(unit,EFFECTS.blind(scene.endAt-b.time,{source:scene.source}));
  }
  if(!scene.cleared&&due(b.time,scene.revealAt)){
    scene.cleared=true;
    for(const unit of b.units){
      if(unit.id===scene.source){
        delete unit.mireSink;
        continue;
      }
      if(unit.hp<=0)continue;
      b.hit(unit,unit.hp,{source:scene.source,execute:true,vanished:true});
    }
    b.projectiles=[];
    b.zones=[];
    b.mires=[];
    b.newsSheets=[];
    b.poleShots=[];
    b.gatlingFields=[];
    b.dolphinWater=[];
    b.snorkelWater=[];
    b.jackPayloads=[];
    b.zomboniSnow=[];
    b.zomboniRingouts=[];
    b.pixelFoils=[];
    b.redRingouts=[];
    b.emit('newsClear',{id:scene.source});
  }
  if(due(b.time,scene.endAt))b.newsBlackout=null;
}

export function tickNewspaperZombie(b,u){
  const attack=b.attackContext(u,true);
  const ready=due(b.time,u.newsReadyAt??0);
  if(ready&&!attack.blindOrigin&&b.enemies(u).length){
    if(u.star===5&&!b.newsBlackout&&!b.mires.some(zone=>zone.full)&&
      b.time+NEWSPAPER_BLACKOUT.drop+NEWSPAPER_BLACKOUT.darken+NEWSPAPER_BLACKOUT.hold+NEWSPAPER_BLACKOUT.reveal<=b.timeLimit){
      startBlackout(b,u);
      return;
    }
    if(u.star===4){
      startRain(b,u);
      return;
    }
  }
  const enemies=b.targets(attack);
  const contact=enemies.includes(u.autoSkillTarget)?u.autoSkillTarget:enemies.filter(target=>laneGap(u,target)===0&&
    (attack.blindOrigin||(target.x-u.x)*u.direction>=-.25&&xGap(u,target)<=u.range))
    .sort((a,c)=>xGap(u,a)-xGap(u,c))[0];
  if(!contact)return;
  if(u.star===3&&ready&&!attack.blindOrigin){
    b.beginAbility(u);
    u.newsTear={start:b.time,end:b.time+RAGE.tear};
    event(b,'newsTear',u);
    return;
  }
  if(u.cooldown>EPSILON||u.autoSkillTarget&&u.star!==2)return;
  b.beginAbility(u);
  if(u.autoSkillTarget)event(b,'skillStart',u);
  const damage=b.damage(u);
  b.strike(u,contact,damage);
  if(u.star>=2&&!contact.invulnerable)b.applyStatus(contact,EFFECTS.stun(STUN,{source:u.id}));
  if(u.newsRageUntil>b.time&&!contact.invulnerable)b.applyStatus(contact,
    EFFECTS.bleed(RAGE.duration,{damagePerSecond:damage*RAGE.bleed,source:u.id}));
  u.mode='bite';
  u.newsAttackAt=b.time;
  u.cooldown=u.interval;
  event(b,'attack',u);
}

export function configureNewspaperTargets(b,u){
  const spots=u.star>=4?[[1,1],[2,3],[4,2],[6,1],[7,4]]:[[u.lane,u.col-1]];
  for(const [lane,col] of spots){
    const target=b.addUnit('plants','pea',1,lane,col);
    Object.assign(target,{hp:1500,maxHp:1500,speed:0,damage:0,range:0,abilityId:'bite'});
    if(u.star<=3)target.x=u.x-.75;
  }
}
