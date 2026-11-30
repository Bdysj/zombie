import {RULES,cellX} from './config.js';
import {setCell} from './board-occupancy.js';
import {waterRows,duckProgress as progress} from './ducky-skill.js';
import {anchorFinale,judgmentTargets,lockJudgment,releaseFinale} from './finale-lock.js';
import {EFFECTS} from './statuses.js';
import {ahead,beginMeleeCast,biteContact,emitMelee,endMeleeCast,forward,meleePlants,ready,strikeMelee} from './zombie-melee-cast.js';

export const CONE_DUCK='classic-cone-ducky',STEEL_DUCK='classic-bucket-ducky';
export const armoredDucky=kind=>kind===CONE_DUCK||kind===STEEL_DUCK;
export const bareDuckyClip=action=>'reanim-armored-ducky-bare-'+action;
const phase=(cue,ratios,times)=>times.map((at,i)=>({cue,at,ratio:ratios[i]}));
export const ARMORED_DUCK={
  [CONE_DUCK]:[
    {name:'浮力头槌',duration:1,cooldown:5,power:2,reach:1.32,impact:.56,wind:.31,stun:1},
    {name:'弹射浮标',duration:2,cooldown:9,power:4,reach:5,count:6,launch:.37,gap:.113,travel:.72,returning:.29,stun:1.5,wet:3},
    {name:'高压封锁',duration:3,cooldown:15,count:8,turns:3,bind:2,slow:.30,ailment:2,
      hits:[...phase('barrierJet',[1,1,1,1],[.93,1.30,1.68,2.06]),...phase('barrierBurst',[3],[2.57])]},
    {name:'水域封锁·暴走施工场',duration:4.5,cooldown:25,count:6,launch:.8,merge:2,breakAt:3.3,slam:4.07,
      armor:.50,stun:2,ailment:4,
      hits:[...phase('platformToss',[1,1,1,1],[.94,1.24,1.54,1.84]),
        ...phase('platformRoll',[1.25,1.25,1.25,1.25],[2.22,2.50,2.80,3.11]),...phase('platformBurst',[3],[4.07])]},
    {name:'最高水域警戒·末日决堤',duration:7,cooldown:60,launch:1,operate:2.3,pressure:3.8,hold:4.7,collapse:5,breach:5.24,judge:5.9,
      recall:6.2,catchAt:6.78,outlet:{x:-2.83,z:.85,angle:-.94},damHeight:25,plugSize:15,lamps:22,tanks:5,cranes:2,mark:'damJudgment',feedback:'damVerdict'}
  ],
  [STEEL_DUCK]:[
    {name:'钢铁浮撞',duration:1,cooldown:5,power:2,reach:1.32,impact:.56,wind:.31,stun:1},
    {name:'磁力水刃',duration:2,cooldown:9,power:4,reach:5,count:6,launch:.39,gap:.108,travel:.82,returning:0,armor:.25,shock:3,shockRate:.15,ailment:3},
    {name:'深海铁甲',duration:3,cooldown:15,count:4,guard:.60,armor:.35,ailment:3,
      hits:[...phase('armorArm',[1.25,1.25,1.25,1.25],[.76,1.12,1.52,1.96]),...phase('armorCrash',[2],[2.61])]},
    {name:'磁潮打捞·深海铁锚阵',duration:4.5,cooldown:25,count:6,launch:.8,merge:2,breakAt:3.3,slam:4.12,
      armor:.50,bind:3,ailment:4,shield:.60,shieldTime:6,
      hits:[...phase('winchAnchor',[1,1,1,1],[.89,1.18,1.48,1.79]),
        ...phase('wreckTwister',[1,1,1,1],[2.22,2.53,2.85,3.16]),...phase('wreckCrush',[4],[4.12])]},
    {name:'钢铁深渊·幽灵战舰降临',duration:8,cooldown:60,launch:1,operate:2.3,pressure:3.8,assemble:5,hold:5.7,
      collapse:6,contact:6.40,fractureDelay:.035,fractureStep:.065,judge:6.7,recall:7,catchAt:7.79,shipSize:30,docks:2,chains:8,arms:8,
      mark:'shipJudgment',feedback:'shipVerdict',shield:1,shieldTime:8}
  ]
};

export function armoredDuckInfo(kind,star){
  const s=ARMORED_DUCK[kind][star-1],steel=kind===STEEL_DUCK;
  const hitCap=[200,400,700,1200][star-1];
  const range=star<=2?'本行前方'+s.reach+'格':star<5?'全部水域行道':'全场锁定植物';
  const steps=[
    steel?'救生圈回弹，铁桶重击并眩晕1秒':'压缩救生圈，以路障前缘撞击并眩晕1秒',
    steel?'六把磁力水刃贯穿，施加破甲25%与3秒感电':'六个警示浮标弹射折返，施加浸湿与1.5秒眩晕',
    steel?'流体钢甲提供60%减伤，四条铁臂横扫并施加35%破甲':'八座浮标交叉喷水，泄爆束缚2秒并降低30%攻速',
    steel?'六座绞盘抛锚并拉起沉舰，终结获得60%最大生命值护盾':'六座浮台合为两栖施工机械，碾压后滚轮脱离并泄爆',
    steel?'八条锁链拉起战舰，舰首坠海崩解，钢铁海啸在6.7秒处决':'水坝承压、塞体弹出、洪峰推进，第5.9秒统一处决'
  ];
  return {name:s.name,timing:'演出 '+s.duration+' 秒 · 结束后冷却 '+s.cooldown+' 秒',
    steps:[range+'，'+(star<5?'单体技能伤害上限 '+hitCap+'%':'绝对处决含首领'),steps[star-1]],
    note:steel&&star===5?'结束时获得最大生命值100%的钢铁护盾，持续8秒。':''};
}

export function armoredDuckPhase(kind,star,age){
  const s=ARMORED_DUCK[kind][star-1],steel=kind===STEEL_DUCK;
  if(star===4)return age<s.launch?(steel?'深海磁场觉醒':'水上工程启动'):age<s.merge?(steel?'万锚猎杀':'失控机械冲锋'):
    age<s.breakAt?(steel?'沉船打捞':'施工平台暴走'):steel?'钢铁绞杀':'高压泄爆';
  if(star!==5)return s.name;
  if(age<s.launch)return steel?'深渊磁暴':'红色警戒';
  if(age<s.operate)return steel?'深海船坞降临':'巨型水利工程降临';
  if(age<s.pressure)return steel?'幽灵战舰·钢铁武装':'水压全面失控';
  if(age<(steel?s.assemble:s.hold))return steel?'钢铁海洋·万物磁化':'水坝极限承压';
  if(age<s.collapse)return steel?'深渊重构·万钧沉舰':'水坝临界·警报静默';
  if(age<(steel?s.contact:s.breach))return steel?'八链断裂 · 舰首下坠':'路障塞弹飞 · 闸门打开';
  if(age<s.recall)return steel?'沉舰天陨·钢铁海啸':'末日决堤·绝对冲刷';
  return steel?'钢铁沉眠':'警戒解除';
}

const onWater=(t,rows)=>rows.some(row=>Math.abs(row-t.lane)<.5);
const nearest=(cast,targets)=>targets.sort((a,b)=>ahead(cast,a)-ahead(cast,b))[0];
export function marineTravel(age,item,s){
  const out=progress(age,item.at,item.at+s.travel);
  const back=s.returning?progress(age,item.at+s.travel,item.at+s.travel+s.returning):0;
  return out*(1-.69*back);
}

function shots(b,u,cast,s,age,steel){
  const targets=meleePlants(b,u).filter(t=>forward(cast,t,s.reach));
  const effects=steel?[EFFECTS.corrosion(s.ailment,{defenseReduction:s.armor}),EFFECTS.shock(s.shock,{attackRate:s.shockRate})]:
    [EFFECTS.wet(s.wet),EFFECTS.stun(s.stun)];
  for(const item of cast.payload){
    if(!ready(age,item.at)||item.done)continue;
    const end=marineTravel(age,item,s)*s.reach*RULES.cell;
    const crest=item.at+s.travel;
    const traveled=item.distance;
    const crossedCrest=item.checkedAt<crest&&ready(age,crest);
    const low=Math.min(traveled,end)-.10,high=(crossedCrest?s.reach*RULES.cell:Math.max(traveled,end))+.10;
    item.distance=end;item.checkedAt=age;
    for(const t of targets){
      const gap=ahead(cast,t);
      if(gap<low||gap>high||item.hit.includes(t.id))continue;
      item.hit.push(t.id);
      strikeMelee(b,u,t,cast,s.power/s.count,steel?'magnetBlade':'buoyBounce',effects);
    }
    item.done=ready(age,crest+s.returning);
  }
}

function waveHits(b,u,cast,s,age,steel){
  while(cast.resolved<s.hits.length&&ready(age,s.hits[cast.resolved].at)){
    const index=cast.resolved++,hit=s.hits[index],final=index===s.hits.length-1;
    emitMelee(b,cast,hit.cue,{x:cast.stageX,lane:cast.stageLane,index,rows:cast.rows});
    const effects=!final?undefined:cast.star===3?
      steel?[EFFECTS.corrosion(s.ailment,{defenseReduction:s.armor})]:[EFFECTS.bind(s.bind),EFFECTS.attackSlow(s.ailment,{attackRate:s.slow})]:
      steel?[EFFECTS.corrosion(s.ailment,{defenseReduction:s.armor}),EFFECTS.bind(s.bind)]:
        [EFFECTS.corrosion(s.ailment,{defenseReduction:s.armor}),EFFECTS.stun(s.stun),EFFECTS.wet(s.ailment)];
    for(const t of meleePlants(b,u))if(onWater(t,cast.rows))strikeMelee(b,u,t,cast,hit.ratio,hit.cue,effects);
    if(final&&s.shield&&cast.star===4)grantMarineWard(b,u,cast,s);
  }
}

function grantMarineWard(b,u,cast,s){
  b.applyStatus(u,EFFECTS.barrier(s.shieldTime,{source:cast.id,capacity:u.maxHp*s.shield,feedback:'marineWard'}));
}

function armada(b,u,cast,s,age,steel){
  if(!cast.verdict)anchorFinale(b,cast.rite);
  if(!cast.pressured&&ready(age,s.pressure)){
    cast.pressured=true;
    for(const target of b.units)if(target.finaleLock?.rite===cast.rite.id){
      target.finaleLock.marinePressureAt=cast.started+s.pressure;
      if(steel){
        target.finaleLock.allowsAttack=false;
        target.finaleLock.magnetizedAt=cast.started+s.pressure;
        for(const kind of cast.rite.lockStatus)b.applyStatus(target,EFFECTS[kind](s.judge-s.pressure,{source:cast.rite.id}));
      }
    }
    emitMelee(b,cast,'marinePressure',{x:cast.stageX,lane:cast.stageLane});
  }
  const cues=[['marineRise',s.launch],['marineOverload',s.operate],['marineHold',s.hold],
    ['marineRelease',s.collapse],steel?['marineWaterHit',s.contact]:['marineBreach',s.breach],
    [s.feedback,s.judge],['marineReturn',s.catchAt]];
  while(cast.resolved<cues.length&&ready(age,cues[cast.resolved][1])){
    const [cue]=cues[cast.resolved++];
    const verdict=cue===s.feedback;
    const outlet=!steel&&cue==='marineBreach'?s.outlet:null;
    emitMelee(b,cast,cue,{x:cast.stageX+(outlet?.x??0),lane:cast.stageLane+(outlet?.z??0)/RULES.laneGap,
      ...(verdict&&{victims:cast.rite.targets})});
    if(verdict){
      cast.verdict=true;
      releaseFinale(b,cast.rite,{feedback:s.feedback});
    }
  }
}

export function tickArmoredDucky(b,u,dt){
  const s=ARMORED_DUCK[u.type][u.star-1],steel=u.type===STEEL_DUCK;
  let cast=u.meleeCast;
  if(!cast&&b.canAttack(u)&&ready(b.time,u.meleeReadyAt??0)&&b.time+s.duration<=b.timeLimit&&!b.attackContext(u).blindOrigin){
    const rows=u.star===3||u.star===4?waterRows(b):null;
    const targets=u.star===5?judgmentTargets(b,u,t=>t.kind):meleePlants(b,u).filter(t=>rows?onWater(t,rows):forward(u,t,s.reach));
    if(targets.length){
      cast=beginMeleeCast(b,u,s);
      cast.rows=rows;cast.stageLane=rows?.[Math.floor(rows.length/2)]??(RULES.lanes-1)/2;
      cast.stageX=cellX((RULES.cols-1)/2);
      if(cast.star===1)cast.strikeX=nearest(cast,targets).x;
      if(cast.star===2)cast.payload=Array.from({length:s.count},(_,i)=>({at:s.launch+i*s.gap,distance:0,checkedAt:-1,hit:[]}));
      if(s.guard){
        cast.guardStatus='damageReduction';
        b.applyStatus(u,EFFECTS.damageReduction(s.duration,{source:cast.id,reduction:s.guard}));
      }
      if(cast.star===5){
        cast.rite=lockJudgment(b,u,s.mark,targets,cast.id);
        if(steel)cast.rite.lockStatus=['steelBind','magnetized'];
      }
    }
  }
  if(!cast){biteContact(b,u,dt);return false;}
  const age=b.time-cast.started;
  if(cast.star===1&&!cast.resolved&&ready(age,s.impact)){
    cast.resolved=1;
    const target=nearest(cast,meleePlants(b,u).filter(t=>forward(cast,t,s.reach)));
    if(target)cast.strikeX=target.x;
    emitMelee(b,cast,'marineHeadbutt',{x:cast.strikeX??cast.x});
    if(target)strikeMelee(b,u,target,cast,s.power,'marineHeadbutt',[EFFECTS.stun(s.stun)]);
  }
  if(cast.star===2)shots(b,u,cast,s,age,steel);
  if(cast.star===3||cast.star===4)waveHits(b,u,cast,s,age,steel);
  if(cast.star===5)armada(b,u,cast,s,age,steel);
  if(ready(age,s.duration)){
    if(cast.star===5&&s.shield)grantMarineWard(b,u,cast,s);
    endMeleeCast(b,u);
  }
  return true;
}

export function configureArmoredDuckyTargets(b,host){
  setCell(host,4,5);host.speed=0;host.meleeReadyAt=0;
  const byStar=[
    [[4,4]],[[4,4],[4,2],[4,0],[3,2]],[[3,2],[3,4],[4,1],[4,4],[5,3],[5,0]],
    [[3,0],[3,3],[4,1],[4,4],[5,1],[5,3],[2,2],[6,3]],
    [[0,1],[1,3],[2,1],[2,4],[3,3],[4,0],[4,4],[5,1],[5,4],[6,2],[7,1],[8,3]]
  ];
  const spots=byStar[host.star-1];
  if(host.star===3||host.star===4)for(const lane of waterRows(b))if(!spots.some(([row])=>row===lane))spots.push([lane,3]);
  for(const [lane,col] of spots){
    const target=b.addUnit('plants',host.star===5&&col%3===0?'nut':'pea',1,lane,col);
    Object.assign(target,{damage:0,range:0,speed:0,hp:4800,maxHp:4800,abilityId:'bite'});
    if(host.star===1)target.x=host.x-.98;
  }
  b.lab.respawnAt=b.lab.resetAt=b.time+ARMORED_DUCK[host.type][host.star-1].duration+2.3;
}
