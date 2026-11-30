import {RULES,cellX,laneZ} from './config.js';
import {footprintRadius,laneDistance,radialContactDistance,xDistance} from './board-occupancy.js';
import {EFFECTS,statusOf} from './statuses.js';

export const GATLING='classic-gatling-pea';
const EPS=1e-8, SPIN_TIME=5, SPIN_REST=3, SPIN_SHOTS=100;
const FIELD={rounds:60,loading:2.17,flight:.48,suspense:.55,stop:.50,volley:.76,converge:.62,recover:.82,cooldown:12};
const add=FIELD.loading+FIELD.suspense+FIELD.stop+FIELD.volley+FIELD.converge+FIELD.recover;
const due=(time,at)=>time+EPS>=at;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export const gatlingProgress=(time,from,to)=>clamp((time-from)/(to-from),0,1);
const lerp=(a,b,t)=>a+(b-a)*t;

export function gatlingSkillInfo(star){
  const details=[
    {name:'四连射',timing:'每 1.5 秒一轮',steps:['锁定本路敌人，依次射出四颗豌豆']},
    {name:'高速四连射',timing:'每 0.6 秒一轮',steps:['加快枪管循环，每轮仍射出四颗豌豆']},
    {name:'穿透四连射',timing:'每 0.6 秒一轮',steps:['每颗豌豆可穿过多个敌人，每个敌人照常结算护盾和伤害']},
    {name:'环射枪阵',timing:'旋转 5 秒 · 冷却 3 秒',steps:['原地以每秒一整圈的速度旋转','转动时从嘴部持续发射穿透豌豆']},
    {name:'零秒领域',timing:'时间凝固 0.5 秒 · 收招后冷却 12 秒',steps:['嘴部枪管逐枚射出 60 枚能量弹，飞至本行和邻行悬停','展开领域，定格三行内敌人的动作','时间恢复时同时释放贯穿弹幕，残余能量回卷至主目标','坍缩炸出环形冲击波，命中的敌人眩晕 1 秒，随后恢复四连射']}
  ][star-1];
  return {...details,note:star===5?'冷却期间使用穿透四连射。':''};
}

function emit(b,type,u,more={}){
  b.emit(type,{id:u.id,x:u.x,lane:u.lane,...more});
}

function targetInRow(b,attack,u){
  return b.basicProjectileTargets(attack).filter(target=>laneDistance(target,u.lane)===0&&xDistance(target,u.x)<=u.range&&
    (attack.blindOrigin||(target.x-u.x)*u.direction>=-.22-footprintRadius(target)*RULES.cell))
    .sort((a,c)=>xDistance(a,u.x)-xDistance(c,u.x)||a.id-c.id)[0];
}

function basic(b,u,limit){
  if(!b.canBasicAttack(u)){delete u.gatlingBurst;return;}
  const repeat=u.gatlingBurst;
  if(repeat){
    while(repeat.sent<4&&due(b.time,repeat.start+repeat.sent*.116)){
      repeat.sent++;
      const target=b.projectileTarget(repeat.target,repeat.attack);
      b.launch(u,target,'bolt',repeat.attack,{direction:repeat.direction,piercing:u.star>=3,maxDistance:u.range,announce:false});
    }
    if(repeat.sent===4)delete u.gatlingBurst;
  }
  if(u.cooldown>EPS)return;
  const attack=b.attackContext(u),target=targetInRow(b,attack,u);
  if(!target)return;
  b.beginAbility(u);
  u.cooldown=limit;
  u.classicActionAt=b.time;
  emit(b,'classicPlantAction',u,{kind:GATLING,x:target.x,lane:target.lane});
  u.gatlingBurst={start:b.time,target:target.id,direction:Math.sign(target.x-u.x)||u.direction,attack,sent:1};
  b.launch(u,target,'bolt',attack,{direction:u.gatlingBurst.direction,piercing:u.star>=3,maxDistance:u.range});
}

function tickSpin(b,u){
  let spin=u.skill?.kind===GATLING?u.skill:null;
  if(!spin){
    const attack=b.attackContext(u);
    if(!due(b.time,u.gatlingReadyAt??0)||!b.targets(attack).length||attack.blindOrigin)return;
    b.beginAbility(u);
    spin=u.skill={kind:GATLING,mode:'spin',start:b.time,end:b.time+SPIN_TIME,sent:0,attack,direction:u.direction};
    u.gatlingReadyAt=spin.end+SPIN_REST;
    emit(b,'gatlingSpin',u);
  }
  while(spin.sent<SPIN_SHOTS&&due(b.time,spin.start+spin.sent/20)){
    const launchAt=spin.start+spin.sent/20,angle=(spin.sent++/20)*Math.PI*2;
    b.projectiles.push({id:b.nextId++,source:u.id,team:u.team,kind:GATLING,mode:'radial',attack:spin.attack,
      x:u.x,z:laneZ(u.lane),vx:Math.cos(angle)*spin.direction*10.8,vz:Math.sin(angle)*10.8,
      startX:u.x,startZ:laneZ(u.lane),launchAt,t:0,damage:b.damage(u)*.48,hitIds:[]});
  }
  if(due(b.time,spin.end))delete u.skill;
}

function inField(b,field){
  return b.targets(field.attack).filter(target=>!target.invulnerable&&!target.mireSink?.full&&
    field.rows.some(lane=>laneDistance(target,lane)===0));
}

function createRounds(field){
  return Array.from({length:FIELD.rounds},(_,i)=>{
    const row=i%field.rows.length;
    const rank=Math.floor(i/field.rows.length);
    const length=Math.ceil(FIELD.rounds/field.rows.length);
    const shuffled=(rank*7%length)/Math.max(1,length-1);
    const start=field.start+i/(FIELD.rounds-1)*(FIELD.loading-FIELD.flight);
    return {id:i,start,arrive:start+FIELD.flight,lane:field.rows[row],
      x:clamp(field.x+field.direction*(.85+shuffled*5.7),cellX(0)-.16,cellX(RULES.cols-1)+.16),
      height:.64+(rank%5)*.23+row*.09,offset:((rank%7)-3)*.042};
  });
}

function startField(b,u,attack,rows,main){
  b.beginAbility(u);
  const start=b.time,freezeAt=start+FIELD.loading+FIELD.suspense;
  const releaseAt=freezeAt+FIELD.stop,convergeAt=releaseAt+FIELD.volley,collapseAt=convergeAt+FIELD.converge,end=collapseAt+FIELD.recover;
  const field={id:b.nextId++,source:u.id,team:u.team,x:u.x,lane:u.lane,direction:u.direction,
    start,freezeAt,releaseAt,convergeAt,collapseAt,end,rows,attack,main:main.id,impactX:main.x,impactLane:main.lane,damage:b.damage(u)};
  field.rounds=createRounds(field);
  b.gatlingFields.push(field);
  u.skill={kind:GATLING,mode:'field',fieldId:field.id,start,end};
  u.gatlingReadyAt=end+FIELD.cooldown;
  emit(b,'gatlingLoad',u);
}

export function tickGatling(b,u){
  if(u.star===4){tickSpin(b,u);return;}
  if(u.star===5){
    if(u.skill?.kind===GATLING){
      if(!due(b.time,u.skill.end))return;
      delete u.skill;
    }
    if(due(b.time,u.gatlingReadyAt??0)&&b.time+add<=b.timeLimit){
      const attack=b.attackContext(u);
      const row=Math.round(u.lane);
      const rows=[row-1,row,row+1].filter(lane=>lane>=0&&lane<RULES.lanes);
      const enemies=inField(b,{attack,rows});
      const target=enemies.sort((a,c)=>
        Math.hypot(a.x-u.x,laneZ(a.lane)-laneZ(u.lane))-Math.hypot(c.x-u.x,laneZ(c.lane)-laneZ(u.lane))||a.id-c.id)[0];
      if(!attack.blindOrigin&&target){
        delete u.gatlingBurst;
        startField(b,u,attack,rows,target);return;
      }
    }
  }
  basic(b,u,u.star===1?1.5:.6);
}

export function gatlingRoundPosition(field,round,time,muzzle){
  const t=gatlingProgress(time,round.start,round.arrive);
  const distance=round.vx?Math.max(0,Math.min(time,field.convergeAt)-field.releaseAt)*round.vx:0;
  const progress=1-(1-t)**1.55;
  return {x:lerp(muzzle?.x??field.x+field.direction*.38,round.x,progress)+distance,
    z:lerp(muzzle?.z??laneZ(field.lane),laneZ(round.lane)+round.offset,progress),
    y:lerp(muzzle?.y??.96,round.height,progress)+Math.sin(Math.PI*t)*.62};
}

function release(b,field,targets){
  field.released=true;
  for(const round of field.rounds){
    const enemy=targets.filter(unit=>laneDistance(unit,round.lane)===0)
      .sort((a,c)=>Math.abs(a.x-round.x)-Math.abs(c.x-round.x)||a.id-c.id)[0];
    round.vx=(enemy?Math.sign(enemy.x-round.x)||field.direction:field.direction)*18;
    round.hitIds=[];
  }
  emit(b,'gatlingRelease',{id:field.source,x:field.x,lane:field.lane});
}

function collapse(b,field,source){
  field.collapsed=true;
  for(const target of b.targets(field.attack)){
    const main=target.id===field.main;
    const distance=Math.hypot(xDistance(target,field.impactX),laneDistance(target,field.impactLane)*RULES.laneGap);
    if(!main&&distance>RULES.cell*1.42)continue;
    b.strike(source,target,field.damage*(main?6.5:4.5),{feedback:'gatlingCollapse',status:EFFECTS.stun(1)});
  }
  b.emit('gatlingCollapse',{id:field.id,source:field.source,x:field.impactX,lane:field.impactLane});
}

export function stepGatlingFields(b,dt){
  b.gatlingFields=b.gatlingFields.filter(field=>{
    const caster=b.units.find(unit=>unit.id===field.source&&unit.hp>0);
    if(!field.released&&(!caster||caster.skill?.fieldId!==field.id))return false;
    const enemies=inField(b,field);
    const target=enemies.find(unit=>unit.id===field.main);
    if(target&&!field.collapsed){field.impactX=target.x;field.impactLane=target.lane;}
    if(!field.stopped&&due(b.time,field.freezeAt)){
      const delay=Math.max(0,b.time-field.freezeAt);
      if(delay>EPS){
        for(const key of ['freezeAt','releaseAt','convergeAt','collapseAt','end'])field[key]+=delay;
        caster.skill.end=field.end;caster.gatlingReadyAt+=delay;
      }
      field.stopped=true;
      for(const unit of enemies)b.applyStatus(unit,EFFECTS.timeStop(FIELD.stop,{source:field.source}));
      emit(b,'gatlingStop',{id:field.source,x:field.x,lane:field.lane});
    }
    if(!field.released&&due(b.time,field.releaseAt))release(b,field,enemies);
    const source=caster??{id:field.source,team:field.team,x:field.x};
    if(field.released&&!field.converging){
      for(const round of field.rounds){
        const from=gatlingRoundPosition(field,round,b.time-dt),to=gatlingRoundPosition(field,round,b.time);
        for(const unit of enemies){
          if(unit.hp<=0||round.hitIds.includes(unit.id)||
            !Number.isFinite(radialContactDistance(unit,from.x,from.z,to.x-from.x,to.z-from.z)))continue;
          round.hitIds.push(unit.id);
          b.strike(source,unit,field.damage*.19,{shieldFace:round.vx*unit.direction>0?'rear':'front',feedback:'gatlingVolley'});
        }
      }
      if(due(b.time,field.convergeAt)){
        field.converging=true;
        b.emit('gatlingConverge',{id:field.id,x:field.impactX,lane:field.impactLane});
      }
    }
    if(!field.collapsed&&due(b.time,field.collapseAt))collapse(b,field,source);
    return !due(b.time,field.end);
  });
}

export function configureGatlingTargets(b,u){
  b.units=[u];
  const positions=u.star>=5?[[0,2],[-1,3],[1,3],[0,4],[-2,4]]:
    u.star===4?[[0,2],[-2,2],[2,1],[1,-1],[-1,-1]]:[[0,2],[0,4]];
  const team=u.team==='plants'?'zombies':'plants';
  for(const [dy,dx] of positions){
    const lane=clamp(Math.round(u.lane)+dy,0,RULES.lanes-1),col=clamp(u.col+u.direction*dx,0,RULES.cols-1);
    const kind=team==='plants'?'pea':u.star===3?'shield':'normal';
    const unit=b.addUnit(team,kind,1,lane,col);
    Object.assign(unit,{hp:9000,maxHp:9000,speed:0,damage:0,range:0,abilityId:'bite',cooldown:90});
  }
}
