import {anchorFinale,judgmentTargets,lockJudgment,releaseFinale} from './finale-lock.js';
import {RULES,cellX} from './config.js';
import {columnAt,freeBoardCell,laneDistance,xDistance} from './board-occupancy.js';
import {EFFECTS} from './statuses.js';
import {BACKUP_DANCER} from './backup-dancer-skill.js';

export const DANCE_KING='classic-dancing-zombie';
const FORMATION=[[0,1],[-1,0],[0,-1],[1,0]];
export const KING=[null,
  {name:'亡灵召集',duration:1.5,cooldown:15,calls:[.63,.77,.91,1.05],rise:.40,star:1,limit:4},
  {name:'狂热指挥',duration:1.8,cooldown:12,command:1.07,rows:1,radius:3,attackRate:.4,moveRate:.3,buff:6},
  {name:'迷幻迪斯科',duration:2.5,cooldown:18,in:.21,spin:2,hits:[.59,1.09,1.59,2.09],rows:1,power:.6,daze:3},
  {name:'亡者返场',duration:3,cooldown:25,max:4,raise:.46,orbit:.78,return:1.69,revive:2.26,health:.60,
    power:1.5,radius:1.18,attackBonus:.5,shield:.2,buff:6},
  {name:'午夜降临·亡灵演唱会',duration:5.5,cooldown:35,rows:2,spinStart:.28,spinEnd:1.28,laser:1.53,
    spectrum:[2.10,2.62,3.14],solo:3.17,drop:3.67,blast:4.28,slowMotion:.29,
    concert:{ballRadius:.62,landingX:1.00,landingZ:.15,impactHold:.095,impactLife:.39,
      columnDelay:.065,columnGap:.125,columnLife:.235,bow:5.13,bowReady:5.28,bowHold:5.45},
    buff:8,attackBonus:.5,attackRate:.5,moveRate:.3}
];
const EPS=1e-8;
export const kingProgress=(value,from,to)=>Math.max(0,Math.min(1,(value-from)/(to-from)));

export function concertPlatform(age){
  const spec=KING[5],rise=kingProgress(age,0,.68)*(1-kingProgress(age,spec.concert.bowHold,spec.duration));
  const y=.11+.32*rise;
  return {rise,y,deck:y+.135*Math.max(.01,rise)};
}

export function kingBand(lane,rows){
  const center=rows===2?Math.max(rows,Math.min(RULES.lanes-1-rows,lane)):lane;
  return Array.from({length:rows*2+1},(_,i)=>center-rows+i).filter(row=>row>=0&&row<RULES.lanes);
}

export function danceKingInfo(star){
  const spec=KING[star];
  const steps=[null,
    ['交替指向前后左右，让伴舞从四个召唤光圈钻出','最多 4 个一星护卫，已有护卫时只补空缺'],
    ['打响指旋转挥臂，打出三道金黄色节拍光环','三行内半径 3 格友军攻速提高 40%、移速提高 30%，持续 6 秒'],
    ['太空步升起迪斯科球，灯球两秒旋转两圈并交叉扫射三行','每 0.5 秒造成 60% 伤害，共 4 次，命中迷幻 3 秒'],
    ['升起最多四个阵亡护卫的灵魂，绕身一圈后返回各自死亡的位置','护卫以 60% 生命复活，获得 50% 攻击力和 20% 最大生命护盾，持续 6 秒','每个复活落点造成 150% 范围伤害'],
    ['锁定全场敌人，聚光灯照亮舞台与三倍金色虚影','五行激光和三段频谱播放受击演出','第 4.28 秒灯球落地，统一绝对处决所有锁定目标','全体友军 8 秒内攻击力、攻速各提高 50%，移速提高 30%']
  ][star];
  return {name:spec.name,timing:`持续 ${spec.duration} 秒 · 冷却 ${spec.cooldown} 秒`,steps,
    note:star>1?'保留一星的四位护卫召唤，专属技能独立冷却。':''};
}

function emit(b,type,u,extra={}){b.emit(type,{id:u.id,x:u.x,lane:u.lane,direction:u.direction,...extra});}

function guardSlots(b,u){
  const live=b.units.filter(ally=>ally.reserveSummoner===u.id&&ally.hp>0);
  const claimed=new Set(live.map(unit=>unit.kingGuardSlot).filter(Number.isInteger));
  for(const unit of live)if(!Number.isInteger(unit.kingGuardSlot)){
    const slot=FORMATION.findIndex((_,index)=>!claimed.has(index));
    if(slot<0)break;
    unit.kingGuardSlot=slot;claimed.add(slot);
  }
  return claimed;
}

function openSummons(b,u){
  const occupied=guardSlots(b,u),col=columnAt(u.x);
  return FORMATION.map(([row,ahead],slot)=>({slot,lane:u.lane+row,col:col+ahead*u.direction}))
    .filter(tile=>!occupied.has(tile.slot)&&freeBoardCell(b,u,tile)).slice(0,Math.max(0,KING[1].limit-occupied.size));
}

function openRevivals(b,u){
  const occupied=guardSlots(b,u);
  return (u.kingFallen??[]).filter(tile=>tile&&!occupied.has(tile.slot)&&freeBoardCell(b,u,tile)).slice(0,KING[4].max);
}

function raiseGuard(b,u,tile,revived){
  if(guardSlots(b,u).has(tile.slot)||!freeBoardCell(b,u,tile))return null;
  const guard=b.addUnit(u.team,BACKUP_DANCER,KING[1].star,tile.lane,tile.col);
  guard.reserveSummoner=u.id;guard.kingGuardSlot=tile.slot;guard.direction=u.direction;
  guard.kingRise={start:b.time,end:b.time+KING[1].rise};
  guard.rebirthLeft=KING[1].rise;
  if(u.kingFallen)delete u.kingFallen[tile.slot];
  if(revived){
    const spec=KING[4];
    guard.x=tile.x;
    guard.hp=guard.maxHp*spec.health;
    b.applyStatus(guard,EFFECTS.frenzy(spec.buff,{source:u.id,attackBonus:guard.damage*spec.attackBonus,frenzyStyle:'encore'}));
    b.applyStatus(guard,EFFECTS.barrier(spec.buff,{source:u.id,capacity:guard.maxHp*spec.shield}));
  }
  emit(b,revived?'kingRevive':'kingSummoned',u,{x:guard.x,lane:guard.lane,guard:guard.id,slot:tile.slot});
  return guard;
}

export function recordFallenGuard(b,guard){
  if(!Number.isInteger(guard.kingGuardSlot)||guard.kingDeathRecorded)return;
  const king=b.units.find(unit=>unit.id===guard.reserveSummoner&&unit.type===DANCE_KING&&unit.hp>0);
  if(!king)return;
  guard.kingDeathRecorded=true;
  const slot=guard.kingGuardSlot;
  (king.kingFallen??=[])[slot]={slot,x:guard.x,lane:Math.round(guard.lane),col:columnAt(guard.x)};
}

function newCast(b,u,star,targets=[],locked=[]){
  const spec=KING[star];
  b.beginAbility(u);
  u.kingCast={star,start:b.time,x:u.x,lane:u.lane,direction:u.direction,attack:b.attackContext(u),damage:u.damage,
    rows:spec.rows?kingBand(u.lane,spec.rows):[],targets,stage:0};
  if(star===5)u.kingCast.rite=lockJudgment(b,u,'kingJudgment',locked);
  emit(b,'attack',u,{kind:DANCE_KING});emit(b,'kingStart',u,{star,targets});
}

function inRows(unit,rows){return rows.some(lane=>laneDistance(unit,lane)<=EPS);}
const areaGap=(unit,x,lane)=>Math.hypot(xDistance(unit,x),laneDistance(unit,lane)*RULES.laneGap);

function tickCast(b,u,cast,spec){
  const age=b.time-cast.start;
  if(cast.star===1){
    while(cast.stage<cast.targets.length&&age+EPS>=spec.calls[cast.stage])raiseGuard(b,u,cast.targets[cast.stage++],false);
  }else if(cast.star===2){
    if(!cast.stage&&age+EPS>=spec.command){
      cast.stage=1;
      for(const ally of b.zombies)if(ally.team===u.team&&ally.hp>0&&inRows(ally,cast.rows)&&areaGap(ally,cast.x,cast.lane)<=spec.radius*RULES.cell)
        b.applyStatus(ally,EFFECTS.frenzy(spec.buff,{source:u.id,attackRate:spec.attackRate,moveRate:spec.moveRate,danceBeat:true,frenzyStyle:'command'}));
      emit(b,'kingCommand',u,{star:2});
    }
  }else if(cast.star===3){
    while(cast.stage<spec.hits.length&&age+EPS>=spec.hits[cast.stage]){
      for(const enemy of b.targets(cast.attack))if(inRows(enemy,cast.rows))
        b.strike(u,enemy,cast.damage*spec.power,{status:EFFECTS.daze(spec.daze),feedback:'kingDisco'});
      emit(b,'kingDisco',u,{star:3,index:cast.stage++,rows:cast.rows});
    }
  }else if(cast.star===4){
    if(!cast.stage&&age+EPS>=spec.revive){
      cast.stage=1;
      for(const tile of cast.targets){
        const guard=raiseGuard(b,u,tile,true);
        if(!guard)continue;
        for(const enemy of b.targets(cast.attack))if(areaGap(enemy,guard.x,guard.lane)<=spec.radius*RULES.cell)
          b.strike(u,enemy,cast.damage*spec.power);
      }
    }
  }else{
    if(!cast.verdict)anchorFinale(b,cast.rite);
    const phases=[spec.laser,...spec.spectrum,spec.blast];
    while(cast.stage<phases.length&&age+EPS>=phases[cast.stage]){
      const index=cast.stage++,blast=index===phases.length-1;
      emit(b,index===0?'kingLaser':blast?'kingBlast':'kingSpectrum',u,
        {star:5,index,rows:cast.rows,x:cast.x,lane:cast.lane,direction:cast.direction});
      if(blast){
        cast.verdict=true;
        emit(b,'judgmentVerdict',u,{kind:'king',victims:cast.rite.targets});
        releaseFinale(b,cast.rite,{feedback:'kingVerdict',vanished:false});
        for(const ally of b.zombies)if(ally.team===u.team&&ally.hp>0)
          b.applyStatus(ally,EFFECTS.frenzy(spec.buff,{source:u.id,attackBonus:ally.damage*spec.attackBonus,
            attackRate:spec.attackRate,moveRate:spec.moveRate,danceBeat:true,frenzyStyle:'concert'}));
      }else{
        emit(b,'judgmentBeat',u,{kind:'king',victims:cast.rite.targets.filter(target=>inRows(target,cast.rows))});
      }
    }
  }
  if(age+EPS>=spec.duration){
    delete u.kingCast;
    if(cast.star===1)u.kingSummonReadyAt=b.time+spec.cooldown;
    else u.kingReadyAt=b.time+spec.cooldown;
  }
}

export function cancelKing(b,u){
  if(!u.kingCast)return;
  const cast=u.kingCast,{star}=cast;
  if(star===1)u.kingSummonReadyAt=b.time+KING[star].cooldown;
  else u.kingReadyAt=b.time+KING[star].cooldown;
  delete u.kingCast;
  if(cast.rite&&!cast.verdict)releaseFinale(b,cast.rite);
}

export function tickDanceKing(b,u){
  if(u.kingCast){tickCast(b,u,u.kingCast,KING[u.kingCast.star]);return;}
  const attack=b.attackContext(u),enemies=b.targets(attack),spec=KING[u.star];
  if(!attack.blindOrigin){
    const revival=u.star===4?openRevivals(b,u):[];
    const locked=u.star===5?judgmentTargets(b,u):[];
    const rows=spec.rows?kingBand(u.lane,spec.rows):[];
    const inCommandRange=z=>inRows(z,rows)&&areaGap(z,u.x,u.lane)<=spec.radius*RULES.cell;
    const hasTarget=u.star===4?revival.length:u.star===5?locked.length:u.star===2?
      enemies.some(inCommandRange)||b.zombies.some(ally=>ally!==u&&ally.team===u.team&&ally.hp>0&&inCommandRange(ally)):
      enemies.some(z=>inRows(z,rows));
    if(u.star>1&&hasTarget&&!(u.kingReadyAt>b.time+EPS)&&b.time+spec.duration<=b.timeLimit){newCast(b,u,u.star,revival,locked);return;}
    if(!(u.kingSummonReadyAt>b.time+EPS)&&b.time+KING[1].duration<=b.timeLimit){
      const spots=openSummons(b,u);
      if(spots.length){newCast(b,u,1,spots);return;}
    }
  }
  const target=enemies.filter(unit=>laneDistance(unit,u.lane)<=EPS&&xDistance(unit,u.x)<=u.range)
    .sort((a,c)=>xDistance(a,u.x)-xDistance(c,u.x)||a.id-c.id)[0];
  if(target&&u.cooldown<=EPS){
    b.beginAbility(u);u.mode='bite';u.reserveActionAt=b.time;u.cooldown=u.interval;
    emit(b,'attack',u,{kind:DANCE_KING});b.strike(u,target,b.damage(u));
  }
}

export function configureKingTargets(b,u){
  b.units=[u];
  const offsets=u.star===5?[0,-1,1,-2,2,-3]:[0,-1,1];
  for(const [i,row] of offsets.entries()){
    const target=b.addUnit('plants','pea',1,u.lane+row,u.col+u.direction*(i%3+1));
    Object.assign(target,{hp:5400,maxHp:5400,speed:0,cooldown:70});
  }
  if(u.star===1||u.star===4){
    const front=b.plants.find(p=>p.lane===u.lane);
    if(front){front.col=u.col+u.direction*2;front.x=cellX(front.col);}
  }
  if(u.star===4)u.kingFallen=FORMATION.map(([row,col],slot)=>({slot,lane:u.lane+row,col:u.col+col*u.direction,
    x:cellX(u.col+col*u.direction)}));
  if(u.star===2||u.star===5)for(const offset of [-1,1]){
    const ally=b.addUnit('zombies','normal',1,u.lane+offset,u.col+1);ally.speed=.16;
  }
  if(u.star===5)b.lab.respawnAt=b.time+KING[5].duration+2;
  if(u.star>1)u.kingSummonReadyAt=b.time+KING[u.star].duration+2;
}
