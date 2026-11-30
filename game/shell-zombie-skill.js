import {RULES,cellX,laneZ} from './config.js';
import {setCell} from './board-occupancy.js';
import {anchorFinale,judgmentTargets} from './finale-lock.js';
import {EFFECTS,statusOf} from './statuses.js';
import {ahead,beginMeleeCast,biteContact,emitMelee,endMeleeCast,executeCast,forward,meleePlants,ready,
  startExecution,strikeMelee} from './zombie-melee-cast.js';

export const SHELL_STARS=[
  {name:'沉壳重击',duration:1,cooldown:5,reach:1.15,hits:[.53],ratios:[2],lift:.28,
    steps:['抓住身后的重壳，甩至前方重砸最近的植物','重砸造成 200% 伤害，原地收壳']},
  {name:'滚壳碾压',duration:2,cooldown:9,reach:4,launch:.43,outbound:1.13,catchAt:1.83,
    bodyTurn:360,spinPerSecond:1080,ratios:[4],stun:1.5,
    steps:['旋转一周，将外壳沿本行向前滚出最多 4 格','外壳撞上第一株植物后弹回，造成 400% 伤害并眩晕 1.5 秒']},
  {name:'负重反噬',duration:3,cooldown:15,reach:2.5,release:2.1,hits:[2.1,2.33,2.58],
    shares:[.3,.3,.4],power:5,cap:7,chargeRate:1,reduction:.8,armorBreak:.3,armorTime:4,
    steps:['缩入外壳，减免 80% 来袭伤害并储存敌方伤害','向周围 2.5 格释放三层冲击波，合计最多 700%','最后一道波破甲 30%，持续 4 秒']},
  {name:'巨壳风暴',duration:4,cooldown:22,laneRadius:1,pullRadius:3,spinStart:.4,spinEnd:2.87,
    hits:[.90,1.44,1.98,2.52,3.42],ratios:[2,2,2,2,4],turn:1080,growth:3,armorBreak:.5,armorTime:4,stun:2,
    steps:['在相邻三行旋转 1080°，卷走风暴周围的植物投射物','旋转四段合计 800%，巨壳重砸造成 400%','重砸眩晕 2 秒、破甲 50%']},
  {name:'远古巨壳·大地崩陷',duration:6,cooldown:50,laneRadius:1,throwAt:1,land:2.2,compress:3.8,hold:4.4,
    drop:4.7,impact:4.97,judge:5.4,recall:5.5,turn:1080,rollTurn:720,growth:15,
    tremors:[.24,.60,.92],rollCues:[2.2,2.48,2.79,3.12,3.46,3.76],
    steps:['锁定相邻三条完整行道，巨壳坠地后沿场地滚过','第 5.4 秒统一无视生命、护甲、护盾和减伤处决','原位收壳。裂纹和塌陷随演出消散']}
];

const titan=SHELL_STARS[4];
const TITAN_CUES=[
  ...titan.tremors.map(at=>[at,'shellTremor']),[titan.throwAt,'shellLaunch'],
  ...titan.rollCues.map((at,i)=>[at,i===0?'shellLand':'shellRoll']),
  [titan.compress,'shellCompress'],[titan.hold,'shellStill'],[titan.drop,'shellDrop'],[titan.impact,'shellCollapse']
];

export function shellInfo(star){
  const {name,duration,cooldown,steps}=SHELL_STARS[star-1];
  return {name,steps,timing:`演出 ${duration} 秒 · 结束后冷却 ${cooldown} 秒`};
}

export function shellRows(lane,radius=1){
  const center=Math.min(RULES.lanes-1-radius,Math.max(radius,Math.round(lane)));
  return Array.from({length:radius*2+1},(_,i)=>center-radius+i);
}

const onRows=(rows,t)=>rows.some(row=>Math.abs(t.lane-row)<=.5-1e-8);
const radial=(u,t,s)=>Math.hypot((t.x-u.x)/RULES.cell,t.lane-u.lane)<=s.reach+1e-8;
const closest=(u,targets)=>targets.sort((a,c)=>ahead(u,a)-ahead(u,c)||a.id-c.id);
const edgeFor=cast=>cellX(cast.direction<0?0:RULES.cols-1);
const clampFraction=t=>Math.max(0,Math.min(1,t));
const shellTargets=(b,u)=>u.star<=2?meleePlants(b,u):
  b.targets(b.attackContext(u)).filter(target=>target.kind&&!target.invulnerable);

export function shellRollPosition(cast,age){
  const s=SHELL_STARS[1],home=cast.x-cast.direction*.43;
  const bounce=cast.bounce;
  if(bounce&&age>=bounce.at){
    const p=clampFraction((age-bounce.at)/(s.catchAt-bounce.at));
    const recoil=bounce.hit?Math.sin(Math.PI*Math.min(1,p/.48))*.36:0;
    return {x:bounce.x+(home-bounce.x)*(1-(1-p)**1.45),y:.46+(bounce.y-.46)*(1-p)**3+recoil,returning:true};
  }
  const t=clampFraction((age-s.launch)/(s.outbound-s.launch));
  return {x:cast.x+cast.direction*cast.rollDistance*t,y:.46+.27*(1-t)**3+.12*Math.sin(Math.PI*t),returning:false};
}

export function shellStormTurn(age){
  const s=SHELL_STARS[3];
  return s.turn*clampFraction((age-s.spinStart)/(s.spinEnd-s.spinStart))**1.1;
}

export function titanRollX(cast,age){
  const s=SHELL_STARS[4],span=(RULES.cols-1)*RULES.cell,from=cellX(cast.direction>0?0:RULES.cols-1);
  const t=clampFraction((age-s.land)/(s.compress-s.land));
  return from+cast.direction*span*t;
}

export function shellDamageFactor(b,u,amount,at,sourceTeam){
  const cast=u.meleeCast,s=SHELL_STARS[2];
  if(cast?.kind!=='shell'||cast.star!==3||at<cast.started-1e-8||ready(at-cast.started,s.release))return 1;
  if(amount>0&&sourceTeam&&sourceTeam!==u.team){
    const cap=cast.power*Math.max(0,s.cap-s.power);
    cast.stored=Math.min(cap,(cast.stored??0)+amount*s.chargeRate);
    cast.shakenAt=b.time;
    emitMelee(b,cast,'shellCharge');
  }
  return 1-s.reduction;
}

export function pullShellProjectile(b,shot){
  if(shot.team!=='plants'||shot.missed||!Number.isFinite(shot.x))return false;
  const s=SHELL_STARS[3];
  const lane=Number.isFinite(shot.z)?shot.z/RULES.laneGap+(RULES.lanes-1)/2:shot.lane;
  const owner=b.units.find(u=>{
    const cast=u.meleeCast;
    return u.hp>0&&u.team!==shot.team&&cast?.kind==='shell'&&cast.star===4&&!statusOf(u,'timeStop',b.time)&&
      ready(b.time-cast.started,s.spinStart)&&!ready(b.time-cast.started,s.spinEnd)&&onRows(cast.rows,{lane})&&
      Math.hypot(shot.x-cast.x,laneZ(lane)-laneZ(cast.lane))<=s.pullRadius*RULES.cell;
  });
  if(!owner)return false;
  emitMelee(b,owner.meleeCast,'shellPull',{shotX:shot.x,shotLane:lane});
  return true;
}

function advanceRoll(b,u,cast,s,age){
  if(!ready(age,s.launch))return;
  if(!cast.bounce){
    const flight=shellRollPosition(cast,age),position=flight.x;
    const from=cast.travelled??cast.x;
    cast.travelled=position;
    const target=closest(cast,meleePlants(b,u).filter(t=>forward(cast,t,s.reach)&&
      (t.x-from)*cast.direction>=-.13&&(t.x-position)*cast.direction<=.13))[0];
    if(target||ready(age,s.outbound)){
      cast.bounce={x:target?.x??position,y:flight.y,at:Math.min(age,s.outbound),hit:!!target};
      if(target)strikeMelee(b,u,target,cast,s.ratios[0],'shellBounce',[EFFECTS.stun(s.stun)]);
      emitMelee(b,cast,'shellBounce',{x:cast.bounce.x,hit:!!target});
    }
  }
  if(!cast.caught&&ready(age,s.catchAt)){cast.caught=true;emitMelee(b,cast,'shellCatch');}
}

function advanceTitan(b,u,cast,s,age){
  if(!cast.verdict)anchorFinale(b,cast.rite);
  while(cast.resolved<TITAN_CUES.length&&ready(age,TITAN_CUES[cast.resolved][0])){
    const [at,cue]=TITAN_CUES[cast.resolved++];
    const rolls=cue==='shellLand'||cue==='shellRoll',center=cue==='shellCollapse'||cue==='shellCompress';
    const x=rolls?titanRollX(cast,at):center?cellX((RULES.cols-1)/2):cast.x;
    const lane=rolls||center?cast.rows[1]:cast.lane;
    emitMelee(b,cast,cue,{x,lane,centerX:cast.x,centerLane:cast.lane});
    if(rolls||cue==='shellTremor'){
      for(const mark of cast.rite.targets){
        if(rolls&&Math.abs(mark.x-x)>RULES.cell*1.14)continue;
        emitMelee(b,cast,'contact',{x:mark.x,lane:mark.lane,targetId:mark.id,impact:rolls?'shellCrush':'shellGravity'});
      }
    }
  }
  if(!cast.verdict&&ready(age,s.judge))executeCast(b,cast,u);
}

export function tickShellZombie(b,u,dt){
  const s=SHELL_STARS[u.star-1];
  let cast=u.meleeCast;
  if(!cast&&b.canAttack(u)&&ready(b.time,u.meleeReadyAt??0)&&b.time+s.duration<=b.timeLimit&&!b.attackContext(u).blindOrigin){
    const rows=s.laneRadius?shellRows(u.lane,s.laneRadius):null;
    const selects=t=>rows?onRows(rows,t):u.star===3?radial(u,t,s):forward(u,t,s.reach);
    const targets=u.star===5?judgmentTargets(b,u,t=>t.kind&&selects(t)):shellTargets(b,u).filter(selects);
    if(targets.length){
      cast=beginMeleeCast(b,u,s);
      cast.rows=rows;
      if(u.star===1)cast.targetX=closest(u,targets)[0].x;
      if(u.star===2)cast.rollDistance=Math.min(s.reach*RULES.cell,Math.max(0,(edgeFor(u)-u.x)*u.direction));
      if(u.star===5)startExecution(b,cast,targets);
    }
  }
  if(!cast){biteContact(b,u,dt,'idle');return false;}
  const age=b.time-cast.started;
  if(u.star===2)advanceRoll(b,u,cast,s,age);
  else if(u.star===5)advanceTitan(b,u,cast,s,age);
  else while(cast.resolved<s.hits.length&&ready(age,s.hits[cast.resolved])){
    const index=cast.resolved++,final=index===s.hits.length-1;
    const cue=u.star===1?'shellSlam':u.star===3?'shellWave':final?'shellStormSlam':'shellSpin';
    const enemies=shellTargets(b,u);
    const victims=u.star===1?closest(cast,enemies.filter(t=>forward(cast,t,s.reach))).slice(0,1):
      enemies.filter(t=>u.star===3?radial(cast,t,s):onRows(cast.rows,t));
    const statuses=[
      ...(final&&s.stun?[EFFECTS.stun(s.stun)]:[]),
      ...(final&&s.armorBreak?[EFFECTS.corrosion(s.armorTime,{defenseReduction:s.armorBreak})]:[])
    ];
    if(u.star===1&&victims.length)cast.targetX=victims[0].x;
    emitMelee(b,cast,cue,{index,x:u.star===1?cast.targetX:cast.x});
    for(const target of victims){
      const ratio=s.ratios?.[index]??s.cap*s.shares[index];
      const amount=u.star===3?(b.damage(u)*s.power+(cast.stored??0))*s.shares[index]:undefined;
      strikeMelee(b,u,target,cast,ratio,cue,statuses,amount);
    }
  }
  if(ready(age,s.duration))endMeleeCast(b,u);
  return true;
}

export function configureShellTargets(b,host){
  setCell(host,4,5);
  Object.assign(host,{hp:host.maxHp,meleeReadyAt:0,direction:-1,speed:0,invulnerable:false});
  const spots=host.star===1?[[4,4]]:host.star===2?[[4,1],[3,3]]:host.star===3?[[4,4],[3,3],[5,3]]:
    host.star===4?[[3,3],[4,3],[5,3],[2,3]]:[[3,0],[3,3],[4,1],[4,4],[5,1],[5,3],[2,2],[6,3]];
  for(const [lane,col] of spots){
    const attacker=host.star===3||host.star===4&&lane>=3&&lane<=5;
    const target=b.addUnit('plants',host.star===5&&(col+lane)%2?'nut':'pea',1,lane,col);
    Object.assign(target,{damage:attacker?host.star===3?34:8:0,interval:.43,hp:3600,maxHp:3600,
      abilityId:attacker?'pea':'bite',range:attacker?10:0});
    if(host.star===1)target.x=host.x-.89;
  }
  b.lab.respawnAt=b.lab.resetAt=b.time+SHELL_STARS[host.star-1].duration+2.4;
}
