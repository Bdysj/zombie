import {anchorFinale,judgmentTargets,lockJudgment,releaseFinale} from './finale-lock.js';
import {RULES,cellX} from './config.js';
import {columnAt,laneGap,xGap} from './board-occupancy.js';
import {EFFECTS} from './statuses.js';

export const BACKUP_DANCER='classic-backup-dancer';
export const DANCE=[null,
  {name:'节拍重击',duration:.8,cooldown:4,hits:[{at:.49,power:1.5}],reach:.88},
  {name:'旋风街舞',duration:1.3,cooldown:8,hits:[{at:.53,power:1},{at:1.05,power:1}],radius:1.35,stomp:1.05},
  {name:'幻影太空步',duration:1.8,cooldown:12,hits:[{at:1.38,power:2.5}],reach:.90,slide:{start:.30,end:1.10,cells:1.25,clearance:.52},slow:{rate:.2,duration:2}},
  {name:'死亡共舞',duration:2.8,cooldown:18,hits:[{at:.64,power:.4},{at:1.43,power:.4},{at:2.30,power:.4}],rows:1,buff:{rate:.25,duration:5,cells:2.2,at:.64},slow:{rate:.2,duration:3}},
  {name:'终极返场·亡灵巨星',duration:4.5,cooldown:28,hits:[{at:.94},{at:1.49},{at:2.04}],rows:1,
    buff:{rate:.35,duration:5,cells:2.2,at:.94},
    show:{mirrors:6,split:.42,orbit:1.85,orbitEnd:2.44,fuseGap:.065,fuseDuration:.15,merge:2.915,
      leap:2.95,land:3.27,columns:.215,columnFade:.38,bow:4.085,bowPeak:4.22,bowHold:4.42,scale:1.25}}
];
const EPS=1e-8;
export const danceProgress=(value,start,end)=>Math.max(0,Math.min(1,(value-start)/(end-start)));

export function backupDancerInfo(star){
  const {name,duration,cooldown}=DANCE[star];
  const steps=[null,
    ['左右摆动后踏步挥拳，打出黄色弧形拖尾','命中造成 150% 面板伤害，爆出音符和星形粒子'],
    ['下蹲后以左脚为轴顺时针扫腿一圈，拖出四道残影','两段合计 200% 面板伤害，最后重踏放出冲击波'],
    ['扶墨镜并后仰滑行，最多 1.25 格，遇到植物停在其面前','转身侧踢造成 250% 面板伤害，降低目标 20% 攻速 2 秒'],
    ['响指打开双层逆转舞台，踏步、挥臂和旋转分别覆盖三行','每段造成 40% 面板伤害，敌人降低 20% 攻速 3 秒','附近友军同步点头并亢奋，提升 25% 攻速 5 秒'],
    ['锁定相邻行道，紫金聚光灯照亮六个镜像','三段节拍触发受击演出，附近友军提升 35% 攻速 5 秒','镜像回归后跃起重砸，最后一道光柱亮起时统一绝对处决','余光散去后单膝跪地、右手指天谢幕']
  ][star];
  return {name,timing:`持续 ${duration} 秒 · 冷却 ${cooldown} 秒`,steps,note:''};
}

function within(cast,unit,spec){
  const lane=laneGap(cast,unit),distance=xGap(cast,unit);
  if(spec.rows!==undefined)return lane<=spec.rows;
  if(spec.radius)return Math.hypot(distance,lane*RULES.laneGap)<=spec.radius*RULES.cell;
  return lane===0&&distance<=spec.reach;
}

function emit(b,type,u,cast,extra={}){
  b.emit(type,{id:u.id,x:u.x,lane:u.lane,star:cast.star,direction:cast.direction,...extra});
}

function slide(b,u,cast,spec,age){
  if(b.blocksMobility(u)){cast.stopped=true;return;}
  if(age<spec.slide.start||cast.stopped||!b.canMove(u))return;
  const {direction,x}=cast,pace=danceProgress(age,spec.slide.start,spec.slide.end);
  const edge=cellX(direction>0?RULES.cols-1:0);
  let travel=Math.min((edge-x)*direction,spec.slide.cells*RULES.cell*(1-(1-pace)**2));
  for(const unit of b.units){
    if(unit===u||unit.hp<=0||laneGap(cast,unit)>0||(unit.x-u.x)*direction<=0)continue;
    travel=Math.min(travel,Math.max((u.x-x)*direction,xGap(cast,unit)-spec.slide.clearance));
  }
  if(travel>=(u.x-x)*direction){u.x=x+direction*travel;u.col=columnAt(u.x);}
  if(pace>=1)cast.stopped=true;
}

function strikeBeat(b,u,cast,spec,hit,index){
  if(cast.rite){
    emit(b,'dancerBeat',u,cast,{index,hit:cast.rite.targets.length>0});
    emit(b,'judgmentBeat',u,cast,{kind:'dance',victims:cast.rite.targets});
    return;
  }
  const profile={...cast,x:u.x},enemies=b.targets(cast.attack).filter(target=>within(profile,target,spec));
  const single=spec.reach!==undefined;
  if(single)enemies.sort((a,c)=>(a.id===cast.target?-1:0)-(c.id===cast.target?-1:0)||xGap(profile,a)-xGap(profile,c)||a.id-c.id);
  const victims=single?enemies.slice(0,1):enemies;
  for(const target of victims)b.strike(u,target,cast.damage*hit.power,
    {feedback:cast.star>=4?'dancerBeat':undefined,status:spec.slow&&EFFECTS.attackSlow(spec.slow.duration,{attackRate:spec.slow.rate})});
  const contact=single&&victims[0];
  emit(b,'dancerBeat',u,cast,{index,hit:!!victims.length,...(contact&&{x:contact.x,lane:contact.lane})});
}

function finale(b,u,cast,index){
  const lane=cast.lane+cast.offsets[index];
  emit(b,'dancerFinale',u,cast,{index,lane});
  if(cast.column===cast.offsets.length){
    cast.verdict=true;
    emit(b,'judgmentVerdict',u,cast,{kind:'dance',victims:cast.rite.targets});
    releaseFinale(b,cast.rite,{feedback:'danceVerdict',vanished:false});
  }
}

export function tickBackupDancer(b,u){
  const cast=u.danceCast;
  if(cast){
    const spec=DANCE[cast.star],age=b.time-cast.start;
    if(cast.rite&&!cast.verdict)anchorFinale(b,cast.rite);
    if(spec.slide)slide(b,u,cast,spec,age);
    if(cast.star!==3||age>=spec.slide.end)u.mode='idle';
    if(spec.buff&&!cast.buff&&age+EPS>=spec.buff.at){
      cast.buff=true;
      for(const ally of b.units){
        if(ally.hp<=0||ally.team!==u.team||laneGap(cast,ally)>spec.rows||xGap(cast,ally)>spec.buff.cells*RULES.cell)continue;
        b.applyStatus(ally,EFFECTS.frenzy(spec.buff.duration,{source:u.id,attackRate:spec.buff.rate,danceBeat:true}));
      }
    }
    while(cast.beat<spec.hits.length&&age+EPS>=spec.hits[cast.beat].at){
      const index=cast.beat++;
      strikeBeat(b,u,cast,spec,spec.hits[index],index);
    }
    if(cast.rite)while(cast.column<cast.offsets.length&&age+EPS>=spec.show.land+cast.column*spec.show.columns){
      finale(b,u,cast,cast.column++);
    }
    if(age+EPS>=spec.duration){delete u.danceCast;u.danceReadyAt=b.time+spec.cooldown;}
    return;
  }
  const spec=DANCE[u.star],attack=b.attackContext(u),body={lane:u.lane,x:u.x};
  const enemies=b.targets(attack).filter(target=>!target.invulnerable).sort((a,c)=>xGap(u,a)-xGap(u,c)||a.id-c.id);
  const trigger=spec.slide?{reach:spec.reach+spec.slide.cells*RULES.cell}:spec;
  const locked=u.star===5?judgmentTargets(b,u,t=>within(body,t,trigger)):null;
  const target=locked?locked[0]:enemies.find(candidate=>within(body,candidate,trigger));
  if(target&&!attack.blindOrigin&&!(u.danceReadyAt>b.time+EPS)&&b.time+spec.duration<=b.timeLimit&&
      (!spec.slide||b.canMove(u)&&!b.blocksMobility(u))){
    b.beginAbility(u);
    const direction=Math.sign(target.x-u.x)||u.direction;
    if(u.star<=3)u.direction=direction;
    const active=u.danceCast={star:u.star,start:b.time,x:u.x,lane:u.lane,target:target.id,direction,attack,damage:u.damage,beat:0};
    if(locked){
      active.column=0;
      active.offsets=[0,-1,1].filter(row=>u.lane+row>=0&&u.lane+row<RULES.lanes);
      active.rite=lockJudgment(b,u,'danceJudgment',locked);
    }
    emit(b,'attack',u,active,{kind:BACKUP_DANCER});
    emit(b,'dancerStart',u,active);
    return;
  }
  const close=enemies.find(candidate=>within(u,candidate,{reach:u.range}));
  if(!close||u.cooldown>EPS)return;
  b.beginAbility(u);
  u.reserveActionAt=b.time;u.cooldown=u.interval;u.mode='bite';
  b.emit('attack',{id:u.id,kind:BACKUP_DANCER,x:u.x,lane:u.lane});
  b.strike(u,close,b.damage(u));
}

export function cancelDancer(b,u){
  if(!u.danceCast)return;
  const cast=u.danceCast;
  u.danceReadyAt=b.time+DANCE[cast.star].cooldown;
  delete u.danceCast;
  if(cast.rite&&!cast.verdict)releaseFinale(b,cast.rite);
}

export function configureDancerTargets(b,u){
  b.units=[u];
  const direction=u.direction,team=u.team==='plants'?'zombies':'plants';
  const positions=u.star>=4?[[0,.75],[-1,1.3],[1,1.7],[0,2.6],[-2,1.1]]:
    u.star===2?[[0,.65],[1,.7],[-1,.75]]:[[0,u.star===3?1.45:.72]];
  for(const [row,dx] of positions){
    const x=u.x+direction*dx;
    const target=b.addUnit(team,team==='plants'?'pea':'normal',1,u.lane+row,columnAt(x));
    Object.assign(target,{x,hp:5000,maxHp:5000,speed:0,cooldown:45});
  }
  if(u.star>=4)for(const row of [-1,1]){
    const ally=b.addUnit(u.team,'normal',1,u.lane+row,u.col);
    Object.assign(ally,{speed:0,cooldown:45});
  }
}
