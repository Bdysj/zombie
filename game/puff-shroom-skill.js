import {RULES,cellX,laneZ} from './config.js';
import {columnAt,footprintRadius,laneDistance} from './board-occupancy.js';
import {EFFECTS} from './statuses.js';
import {PUFF_SHROOM,EPS,cellDistance,eligibleShots,launchPlantSkill,shotContacts,skillStrike,trackShot} from './plant-skill-projectiles.js';

export const PUFF_STARS=Object.freeze([
  {name:'孢子喷射',duration:.8,cooldown:5,charge:.22,spacing:.13,count:5,range:3,power:.8,speed:11},
  {name:'剧毒菌雾',duration:5.45,cooldown:10,charge:.45,life:5,range:3,tick:.5,power:.4,slow:.8},
  {name:'孢子寄生',duration:1.08,cooldown:14,charge:.42,count:3,spacing:.20,power:1.5,infection:5,dps:.6,
    death:2,radius:1.6,generations:1,spread:3,speed:8},
  {name:'菌落暴走',duration:6.85,cooldown:20,charge:.85,life:6,count:6,interval:.63,power:.50,death:1,
    radius:1.2,range:3,speed:11,corrosion:.25,statusTime:4,poison:.15,poisonTime:3},
  {name:'深渊菌界·万物感染',duration:5,cooldown:35,charge:1,ascent:.55,rain:2,tick:.25,power:.5,absorb:.34,hold:.3,
    infection:6,dps:.8,share:.2,finale:4,death:1.5,radius:1.5,generations:2,spread:Infinity,
    statusTime:4,corrosion:.25,weakness:.20}
].map(Object.freeze));

const PURPLE=0xd696ff,GOLD=0xffdb88;
const pct=n=>Math.round(n*100)+'%';
export const puffRainAt=s=>s.charge+s.ascent;
export const puffFinaleAt=s=>puffRainAt(s)+s.rain+s.absorb+s.hold;
export const puffInFog=(field,t)=>
  (t.x-field.x)*field.direction>=-.20&&((t.x-field.x)*field.direction)/RULES.cell<=field.range+.08&&
  laneDistance(t,field.lane)<=.36+Math.max(0,(t.x-field.x)*field.direction)/RULES.cell*.45;

export function puffSkillInfo(star){
  const s=PUFF_STARS[star-1],steps=[
    s=>[`向前 ${s.range} 格连续喷出 ${s.count} 颗孢子，每颗造成 ${pct(s.power)} 基础攻击力伤害`],
    s=>[`形成前方 ${s.range} 格扇形毒雾，持续 ${s.life} 秒`,`每 ${s.tick} 秒造成 ${pct(s.power)} 毒伤，移动速度降低 ${pct(1-s.slow)}`],
    s=>[`${s.count} 颗追踪孢子，命中伤害 ${pct(s.power)}，寄生每秒 ${pct(s.dps)}，持续 ${s.infection} 秒`,
      `寄生目标死亡时爆炸，造成 ${pct(s.death)} 伤害，最多向 ${s.spread} 个邻近目标传播一轮`],
    s=>[`培育 ${s.count} 株分身，持续 ${s.life} 秒，各自发射 ${pct(s.power)} 伤害的孢子`,
      `分身同时爆炸，每株造成 ${pct(s.death)} 伤害，附加中毒和腐蚀`],
    s=>[`全场每 ${s.tick} 秒落下孢子雨，造成 ${pct(s.power)} 伤害，持续 ${s.rain} 秒`,
      `深度感染每秒造成 ${pct(s.dps)} 伤害，持续 ${s.infection} 秒，感染者分摊 ${pct(s.share)} 的直接伤害`,
      `终结引爆 ${pct(s.finale)} 伤害，死亡孢子爆炸 ${pct(s.death)} 伤害，最多连锁 ${s.generations} 轮`]
  ][star-1](s);
  return {name:s.name,timing:`持续 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,steps,note:'本体保持原种植格，技能间歇恢复普通孢子攻击。'};
}

function infect(b,origin,target,generation){
  if(target.hp<=0||target.invulnerable)return;
  const spec=PUFF_STARS[origin.star-1],until=b.time+spec.infection;
  const list=target.puffInfections??=[];
  const existing=list.find(mark=>mark.network===origin.network);
  if(existing){existing.until=until;existing.generation=Math.min(existing.generation,generation);}
  else list.push({network:origin.network,source:origin.source,team:origin.team,attack:origin.attack,
    star:origin.star,power:origin.power,generation,started:b.time,until});
  b.applyStatus(target,EFFECTS.poison(spec.infection,{source:origin.source,damagePerSecond:origin.power*spec.dps,feedback:'puffPoison'}));
  if(!existing)b.emit('puffInfect',{id:target.id,x:target.x,lane:target.lane,star:origin.star});
}

export function sharePuffDamage(b,target,damage,at,source,sourceTeam){
  if(damage<=0||!target.puffInfections?.length)return;
  const networks=new Set(target.puffInfections.filter(mark=>mark.star===5&&mark.until>at+EPS).map(mark=>mark.network));
  if(!networks.size)return;
  const linked=b.units.filter(u=>u!==target&&u.hp>0&&!u.invulnerable&&u.puffInfections?.some(mark=>
    mark.until>at+EPS&&networks.has(mark.network)));
  if(!linked.length)return;
  const share=damage*PUFF_STARS[4].share/linked.length;
  for(const u of linked)b.hit(u,share,{source,sourceTeam,at,shieldFace:null,armorPiercing:true,damageMode:'fixed',feedback:'puffShared'});
}

export function stepPuffInfections(b){
  let dead;
  while((dead=b.units.find(u=>u.hp<=0&&u.puffInfections?.length))){
    const marks=dead.puffInfections;
    delete dead.puffInfections;
    for(const mark of marks){
      if(mark.until<=b.time+EPS)continue;
      const spec=PUFF_STARS[mark.star-1];
      const depth=Math.max(mark.generation,mark.deathDepth??0);
      const neighbors=b.targets(mark.attack).filter(t=>!t.invulnerable&&cellDistance(dead.x,dead.lane,t)<=spec.radius+footprintRadius(t))
        .sort((a,c)=>cellDistance(dead.x,dead.lane,a)-cellDistance(dead.x,dead.lane,c)||a.id-c.id);
      if(depth<spec.generations){
        const next=neighbors.filter(t=>!t.puffInfections?.some(existing=>existing.network===mark.network&&existing.until>b.time))
          .slice(0,spec.spread);
        for(const target of next)infect(b,mark,target,depth+1);
      }
      b.emit('puffBurst',{id:dead.id,x:dead.x,lane:dead.lane,star:mark.star,radius:spec.radius,depth});
      if(depth>spec.generations)continue;
      for(const target of neighbors){
        skillStrike(b,mark,target,mark.power*spec.death,{feedback:'puffDeath'});
        if(target.hp<=0){
          const linked=target.puffInfections?.find(existing=>existing.network===mark.network);
          if(linked)linked.deathDepth=depth+1;
        }
      }
    }
  }
  for(const u of b.units)if(u.puffInfections?.length)u.puffInfections=u.puffInfections.filter(mark=>mark.until>b.time+EPS);
}

function spray(b,cast,s,style,target){
  const clone=cast.type==='puffClone'?cast.id:null;
  launchPlantSkill(b,cast,PUFF_SHROOM,style,
    {color:PURPLE,speed:s.speed,damage:cast.power*s.power,target:target?.id,range:s.range,hitIds:null,
      network:cast.network,power:cast.power,clone});
  if(!clone)b.emit('plantSkillMuzzle',{id:cast.source,x:cast.x,lane:cast.lane,kind:PUFF_SHROOM,
    direction:cast.direction,color:PURPLE});
}

function spawnColony(b,cast,s){
  const col=columnAt(cast.x);
  const offsets=[[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1],[0,-2],[0,2],[-1,0],[1,0],[-1,2],[1,2],[-1,-2],[1,-2],[0,-3],[0,3]];
  const cells=offsets.map(([row,dx])=>({lane:cast.lane+row,col:col+dx}))
    .filter(cell=>cell.lane>=0&&cell.lane<RULES.lanes&&cell.col>=0&&cell.col<RULES.cols).slice(0,s.count);
  for(const [index,cell] of cells.entries()){
    b.plantFields.push({...cast,id:b.nextId++,type:'puffClone',x:cellX(cell.col),lane:cell.lane,
      direction:index%2===0?cast.direction:-cast.direction,fromX:cast.x,fromLane:cast.lane,start:b.time,
      land:b.time+.32,end:b.time+s.life,next:b.time+.55});
  }
}

function rain(b,cast,s){
  const targets=b.targets(cast.attack).filter(t=>!t.invulnerable);
  for(const target of targets)infect(b,cast,target,0);
  for(const target of targets)skillStrike(b,cast,target,cast.power*s.power,{feedback:'puffRain'});
  b.emit('puffRain',{id:cast.source,x:cast.x,lane:cast.lane});
}

function finale(b,cast,s){
  b.emit('puffFinale',{id:cast.source,x:cast.x,lane:cast.lane});
  for(const t of b.targets(cast.attack)){
    if(!t.puffInfections?.some(m=>m.network===cast.network&&m.until>b.time+EPS))continue;
    skillStrike(b,cast,t,cast.power*s.finale,{feedback:'puffFinale',statuses:[
      EFFECTS.corrosion(s.statusTime,{defenseReduction:s.corrosion}),
      EFFECTS.weakness(s.statusTime,{attackReduction:s.weakness})
    ]});
    b.emit('puffPillar',{id:t.id,x:t.x,lane:t.lane});
  }
}

export function tickPuffShroom(b,u){
  let cast=u.skill?.kind===PUFF_SHROOM?u.skill:null;
  const s=PUFF_STARS[u.star-1],star=u.star;
  if(!cast){
    if(b.time+EPS<(u.puffReadyAt??0))return false;
    const attack=b.attackContext(u),targets=b.targets(attack);
    if(!targets.some(t=>{
      if(star===5)return true;
      if(star>=3)return cellDistance(u.x,u.lane,t)<=5;
      return puffInFog({...u,range:s.range},t)&&(star===2||laneDistance(t,u.lane)<.51);
    }))return false;
    b.beginAbility(u);
    cast=u.skill={kind:PUFF_SHROOM,star,attack,source:u.id,team:u.team,network:b.nextId++,x:u.x,lane:u.lane,
      direction:u.direction,power:b.damage(u),start:b.time,end:b.time+s.duration,index:0,release:-1};
    u.puffReadyAt=cast.end+s.cooldown;
  }
  const age=b.time-cast.start;
  if(star===1||star===3){
    while(cast.index<s.count&&age+EPS>=s.charge+cast.index*s.spacing){
      cast.release=b.time;u.classicActionAt=b.time;
      const targets=star===3?eligibleShots(b,cast).sort((a,c)=>cellDistance(cast.x,cast.lane,a)-cellDistance(cast.x,cast.lane,c)):null;
      spray(b,cast,s,star===3?'puffParasite':'puffShot',targets?.[cast.index%targets.length]);
      cast.index++;
    }
  }else if(star===2||star===4){
    if(!cast.index&&age+EPS>=s.charge){
      cast.index++;cast.release=b.time;u.classicActionAt=b.time;
      if(star===2)b.plantFields.push({...cast,id:b.nextId++,type:'puffFog',range:s.range,start:b.time,end:b.time+s.life,next:b.time+s.tick});
      else spawnColony(b,cast,s);
      b.emit('plantSkillMuzzle',{id:u.id,x:u.x,lane:u.lane,kind:PUFF_SHROOM,direction:u.direction,color:PURPLE});
    }
  }else{
    if(!cast.launched&&age+EPS>=s.charge){
      cast.launched=true;cast.release=b.time;u.classicActionAt=b.time;
      b.emit('plantSkillMuzzle',{id:u.id,x:u.x,lane:u.lane,kind:PUFF_SHROOM,direction:u.direction,color:GOLD});
    }
    while(cast.index*s.tick<s.rain-EPS&&age+EPS>=puffRainAt(s)+cast.index*s.tick){rain(b,cast,s);cast.index++;}
    if(!cast.blast&&age+EPS>=puffFinaleAt(s)){cast.blast=true;finale(b,cast,s);}
  }
  if(b.time+EPS>=cast.end){u.skill=null;return false;}
  return true;
}

export function stepPuffFields(b){
  for(const field of b.plantFields){
    if(field.type==='puffFog'){
      const s=PUFF_STARS[1];
      const targets=b.targets(field.attack).filter(t=>!t.invulnerable&&puffInFog(field,t));
      while(field.next<=b.time+EPS&&field.next<=field.end+EPS){
        for(const t of targets){
          if(!b.hit(t,b.balance.statusDps('poison',field.power*s.power),{source:field.source,sourceTeam:field.team,
            shieldFace:null,damageStatus:'poison',feedback:'puffFog'}))continue;
          b.applyStatus(t,EFFECTS.poison(.6,{source:field.network,damagePerSecond:0,feedback:'puffFog'}));
        }
        field.next+=s.tick;
      }
      if(b.time+EPS<field.end)for(const t of targets)b.applyStatus(t,EFFECTS.slow(.12,{source:field.network,speedFactor:s.slow}));
    }else if(field.type==='puffClone'){
      const s=PUFF_STARS[3];
      while(field.next<=b.time+EPS&&field.next<field.end-EPS){
        const nearest=b.targets(field.attack).filter(t=>laneDistance(t,field.lane)<.51&&
          Math.abs(t.x-field.x)<=s.range*RULES.cell).sort((a,c)=>Math.abs(a.x-field.x)-Math.abs(c.x-field.x))[0];
        if(nearest)field.direction=Math.sign(nearest.x-field.x)||field.direction;
        spray(b,field,s,'puffCloneShot',null);
        field.release=b.time;
        field.next+=s.interval;
      }
      if(b.time+EPS>=field.end){
        b.emit('puffBurst',{id:field.id,x:field.x,lane:field.lane,star:4,radius:s.radius});
        for(const t of b.targets(field.attack)){
          if(cellDistance(field.x,field.lane,t)>s.radius+footprintRadius(t))continue;
          skillStrike(b,field,t,field.power*s.death,{feedback:'puffDeath',statuses:[
            EFFECTS.poison(s.poisonTime,{damagePerSecond:field.power*s.poison}),
            EFFECTS.corrosion(s.statusTime,{defenseReduction:s.corrosion})]});
        }
      }
    }
  }
}

export function stepPuffShot(b,s,dt){
  const elapsed=Math.min(dt,b.time-s.lastAt);
  if(elapsed<=EPS||s.done)return;
  s.lastAt=b.time;s.t+=elapsed;
  const x=s.x,z=s.z,targets=eligibleShots(b,s),tracking=s.style==='puffParasite';
  if(tracking)trackShot(s,targets,elapsed);
  else s.x+=s.direction*Math.min(s.speed*elapsed,Math.max(0,s.range*RULES.cell-Math.abs(s.x-s.startX)));
  if(!s.done){
    const target=shotContacts(s,tracking?targets.filter(t=>t.id===s.target):targets,x,z,tracking?.37:.29)[0];
    if(target){
      if(tracking)infect(b,s,target,0);
      skillStrike(b,s,target,s.damage,{feedback:'puffShot'});
      b.emit('plantSkillImpact',{id:target.id,x:target.x,lane:target.lane,color:PURPLE,kind:PUFF_SHROOM});
      s.done=true;
    }
  }
  if(tracking?s.t>=2.4:Math.abs(s.x-s.startX)+EPS>=s.range*RULES.cell)s.done=true;
}

export function configurePuffTargets(b,host){
  const team=host.team==='plants'?'zombies':'plants',kind=team==='zombies'?'normal':'pea';
  const cells=host.star<=2?[[4,2],[4,3],[3,3],[5,3],[4,4]]:[[4,2],[4,3],[3,3],[5,3],[4,5],[1,5],[7,6],[1,1]];
  for(const [lane,col] of cells){
    const u=b.addUnit(team,kind,1,lane,host.direction===1?col:RULES.cols-1-col);
    const reserve=host.star>=3&&lane===4&&col===2?(host.star===3?4.4:6.7):13;
    Object.assign(u,{hp:Math.max(1,host.damage*reserve),maxHp:host.damage*reserve,speed:0,damage:0,range:0,cooldown:90,abilityId:'bite'});
  }
}
