import {DOOM_SHROOM,RULES,cellX} from './config.js';
import {clampBoardLane,clampBoardX,columnAt,coversCell,laneDistance,xDistance} from './board-occupancy.js';
import {EFFECTS,isAirborne} from './statuses.js';
import {skillStrike} from './plant-skill-projectiles.js';

const EPS=1e-8,TAU=2*Math.PI;
const CRATER_TIME=3,DEEP_CRATER_TIME=5,POISON_PER_SECOND=7;
const NUKE_CHARGE=3,IGNITION_TIME=.32,BLAST_PEAK=.46;
const nukeBeats=[.69,1.39,2.06,2.61];

export const DOOM_SKILL_BASE=80;
export const DOOM_STARS=[
  {name:'毁灭引爆',duration:1.2,afterglow:1.55,consume:1.2,radius:1.5,center:2,stun:1,
    pulses:[.19,.43,.67],scale:1.05,particles:68},
  {name:'裂变爆破',duration:2.2,afterglow:1.35,consume:1.06,launch:.60,radius:2.5,center:2.4,
    shard:1.6,shardHit:.8,shardReach:1.67,count:8,first:1.31,last:2.2,bounce:.16,
    burn:{duration:3,power:.4,apply:'center',budget:'shard'},scale:1.48,particles:92},
  {name:'地心熔爆',duration:3.5,afterglow:1.70,consume:3.5,collapse:2.83,rows:1,cols:4,
    vent:3,ventHit:1.5,ventReach:1.96,count:12,first:.92,last:2.76,core:4,
    corrosion:.35,burn:{duration:4,power:.7,apply:'core',budget:'core'},scale:2.70,particles:158},
  {name:'天灾裂变·终焉爆心',duration:6.5,afterglow:0,consume:4.5,materialize:.8,rain:2,collapse:3.5,
    hold:4.2,verdict:5,embers:5.3,meteor:2,meteorHit:1,meteorReach:2.12,count:12,
    fault:2,faultHit:1,faultReach:2.05,faults:12,islands:6,crystals:44,
    cataclysm:8,stun:3,corrosion:.60,burn:{duration:5,power:1,apply:'cataclysm',budget:'cataclysm'},
    pulses:[.16,.38,.63],scale:5.65,particles:360}
];

const [blast,fission,magma,cataclysm]=DOOM_STARS;
const doomStages=[
  blast.pulses.map(at=>['pulse',at]),
  [['launch',fission.launch]],
  [['gather',magma.collapse]],
  [...cataclysm.pulses.map(at=>['pulse',at]),['materialize',cataclysm.materialize],
    ['rain',cataclysm.rain],['collapse',cataclysm.collapse],['embers',cataclysm.embers]]
];

export function doomSkillInfo(star){
  if(star===5)return {name:'终末引爆',timing:'感应4×4格 → 蓄力3秒 → 全屏白热 → 深坑5秒',steps:['敌人进入感应区域后开始三秒蓄力','身体转为黑红，从爆心释放覆盖全屏的强光','清空敌我单位，棋盘下陷成深坑并在5秒后复原'],note:'深坑覆盖期间禁止部署植物。'};
  const s=DOOM_STARS[star-1];
  const details=[
    ['自身周围 1.5 格','三次临界膨胀，收缩后引爆','造成 200% 技能伤害并眩晕 1 秒'],
    ['自身周围 2.5 格','中心引爆造成 240% 技能伤害并消耗本体','八枚结晶依次爆炸，裂变与 3 秒灼烧合计最高 160%'],
    ['相邻三行、前后各 4 格','十二道地脉喷泉累计最高 300% 技能伤害','地心爆炸和 4 秒灼烧合计最高 400%，破甲 35%'],
    ['全场','陨石与地脉分别累计最高 200% 技能伤害','第 5 秒结算终焉爆炸，含灼烧最高 800%，破甲 60%、眩晕 3 秒']
  ][star-1];
  return {name:s.name,timing:s.duration+' 秒 · '+details[0],steps:details.slice(1),note:'每次种植释放一次。引爆后消耗本体，坑洞暂时阻止部署。'};
}

const due=(time,at)=>time+EPS>=at;
const unitPoint=u=>({x:u.x,lane:u.lane,direction:u.direction??1});
const fit=(x,lane)=>({x:clampBoardX(x),lane:clampBoardLane(lane)});
const scale=(a,b,t)=>a+(b-a)*t;
export const doomProgress=(t,from,to)=>Math.max(0,Math.min(1,(t-from)/(to-from)));
export const doomEase=(t,from,to)=>{const p=doomProgress(t,from,to);return p*p*(3-2*p);};
const radial=(origin,t)=>Math.hypot(xDistance(t,origin.x)/RULES.cell,laneDistance(t,origin.lane));

export function doomPhase(cast,time){
  const t=time-cast.start,s=DOOM_STARS[cast.star-1];
  if(cast.star===1)return t<s.consume?'毁灭引爆 · 临界蓄力':'毁灭引爆 · 余烬';
  if(cast.star===2)return t<s.launch?'裂变爆破 · 结晶蓄能':t<s.consume?'裂变爆破 · 结晶飞散':t<s.duration?'裂变爆破 · 连环爆炸':'裂变爆破 · 余烬';
  if(cast.star===3)return t<s.first?'地心熔爆 · 地脉侵入':t<s.collapse?'地心熔爆 · 熔岩喷发':t<s.consume?'地心熔爆 · 地心汇聚':'地心熔爆 · 地心爆炸';
  return t<s.materialize?'毁灭临界':t<s.rain?'天灾物质生成':t<s.collapse?'陨星坠落·地脉暴走':
    t<s.consume?'毁灭坍缩':t<s.embers?'终焉爆心·毁灭天灾':'毁灭余烬';
}

export function doomBodyPose(cast,age){
  const s=DOOM_STARS[cast.star-1];
  const t=Math.min(age,s.hold??age);
  const pulse=(middle,width)=>Math.sin(Math.PI*doomProgress(t,middle-width,middle+width))**2;
  const energy=doomEase(t,0,s.consume);
  if(cast.star===1){
    const grow=s.pulses.reduce((sum,beat)=>sum+pulse(beat,.11)*.36,0);
    const squeeze=doomEase(t,.81,1.08)*(1-doomEase(t,1.10,s.consume));
    return {width:1+grow+.15*squeeze,height:1+grow-.29*squeeze,sink:0,energy,frame:doomProgress(t,0,s.consume)};
  }
  if(cast.star===2){
    const grow=doomEase(t,0,s.launch)*(1-doomEase(t,s.launch,s.consume));
    return {width:1+grow,height:1+grow,sink:0,energy,frame:doomProgress(t,0,s.consume)};
  }
  if(cast.star===3){
    const sink=doomEase(t,s.collapse,s.consume);
    return {width:1+.21*energy-.15*sink,height:1+.26*energy-.41*sink,sink:.28*sink,energy,frame:doomProgress(t,0,s.consume)};
  }
  const beat=s.pulses.reduce((sum,when)=>sum+pulse(when,.11)*.46,0);
  const shrink=doomEase(t,s.collapse,s.hold);
  const grow=doomEase(t,.23,s.materialize)*.42+beat;
  return {width:1+grow-.80*shrink,height:1+grow-.84*shrink,sink:.10*shrink,
    energy:Math.min(1,.36*doomEase(t,0,s.materialize)+.70*shrink),frame:doomProgress(t,0,s.materialize)*.68+.25*shrink};
}

function doomRegion(origin){
  const col=columnAt(origin.x),lane=Math.round(origin.lane),cells=[];
  const left=origin.direction<0?-2:-1;
  for(let row=lane-1;row<lane+3;row++)for(let column=col+left;column<col+left+4;column++){
    if(row>=0&&row<RULES.lanes&&column>=0&&column<RULES.cols)cells.push({lane:row,col:column});
  }
  return cells;
}

function inRange(cast,target){
  const s=DOOM_STARS[cast.star-1];
  if(cast.star<=2)return radial(cast,target)<=s.radius+EPS;
  if(cast.star===3)return laneDistance(target,cast.lane)<=s.rows+EPS&&xDistance(target,cast.x)<=s.cols*RULES.cell+EPS;
  return true;
}

export function doomBlocksPlant(b,cells){
  return b.doomCraters.some(crater=>!due(b.time,crater.until)&&(crater.full||cells.some(cell=>cell.lane===crater.lane&&cell.col===crater.col)));
}

function carve(b,origin,full=false){
  b.doomCraters.push({id:b.nextId++,x:origin.x,lane:origin.lane,col:columnAt(origin.x),start:b.time,
    until:b.time+(full?DEEP_CRATER_TIME:CRATER_TIME),full,contacts:[],...(origin.star<5&&{scorched:true})});
}

function timeline(cast,s){
  const mark=(cue,at,site=cast,index=0)=>({cue,at,x:site.x,lane:site.lane,index});
  if(cast.star===1)return [mark('center',s.consume)];
  if(cast.star===2)return [mark('center',s.consume),...Array.from({length:s.count},(_,i)=>{
    const angle=cast.direction*(i*2.39996+.19),r=.76+i*.205;
    return mark('shard',scale(s.first,s.last,i/(s.count-1)),fit(cast.x+Math.cos(angle)*r*RULES.cell,
      cast.lane+Math.sin(angle)*r*.88),i);
  })];
  if(cast.star===3){
    const offsets=[[0,0],[1,-1],[-1,1],[1,1],[-1,-1],[2,0],[-2,0],[3,1],[-3,-1],[3,-1],[-3,1],[4,0]];
    return [...offsets.slice(0,s.count).map(([col,row],i)=>mark('vent',scale(s.first,s.last,i/(s.count-1)),
      fit(cast.x+col*cast.direction*RULES.cell,cast.lane+row),i)),mark('core',s.consume)];
  }
  const spots=(count,kind,start,end)=>Array.from({length:count},(_,i)=>{
    const k=kind==='meteor'?i:(i*5+3)%count;
    const lane=i<2?cast.lane:((k*3+Math.floor(k/3))%(RULES.lanes-1))+.5;
    const x=i<2?cast.x+(i?1:-1)*RULES.cell*.51:cellX((k*5+Math.floor(k/4))%RULES.cols);
    return mark(kind,scale(start,end,i/(count-1)),fit(x,lane),i);
  });
  return [...spots(s.count,'meteor',s.rain+.15,s.collapse-.09),...spots(s.faults,'fault',s.rain+.33,s.collapse-.025),
    mark('compression',s.hold),mark('fracture',s.consume),mark('cataclysm',s.verdict)].sort((a,b)=>a.at-b.at);
}

function startBlast(b,u){
  const wipeAt=b.time+BLAST_PEAK;
  b.doomNuke={id:u.id,x:u.x,lane:u.lane,start:b.time,wipeAt,until:wipeAt+DEEP_CRATER_TIME,wiped:false};
  u.skill={...u.skill,phase:'blast',start:b.time,until:wipeAt};
  b.emit('doomDetonate',{id:u.id,x:u.x,lane:u.lane});
}

function wipeBoard(b,nuke){
  const live=b.units.filter(unit=>unit.hp>0);
  nuke.wiped=true;
  b.emit('doomWipe',{id:nuke.id,x:nuke.x,lane:nuke.lane,victims:live.filter(unit=>!unit.finaleLock)
    .map(unit=>({id:unit.id,x:unit.x,lane:unit.lane}))});
  for(const unit of live)b.hit(unit,unit.hp,{source:nuke.id,execute:true,vanished:true});
  for(const key of ['projectiles','zones','frostFields','vineFragments','vineRollers','mires','newsSheets','poleShots','doomCraters','doomCasts','potatoClones','repeaterVines'])b[key]=[];
  b.newsBlackout=null;
  carve(b,nuke,true);
  nuke.until=b.doomCraters[0].until;
}

function emitStage(b,cast,cue,index=0){
  b.emit('doomStage',{id:cast.source??cast.id,castId:cast.id,star:cast.star,x:cast.x,lane:cast.lane,cue,index});
}

function tickDoomFive(b,u){
  const skill=u.skill;
  if(skill){
    if(skill.phase==='blast')return;
    if(skill.phase==='ignite'){
      if(due(b.time,skill.until)&&!b.doomNuke)startBlast(b,u);
      return;
    }
    if(due(b.time,skill.until)){
      u.skill={...skill,phase:'ignite',start:b.time,until:b.time+IGNITION_TIME};
      emitStage(b,u,'ignition');
    }else{
      while(nukeBeats[skill.beat]!==undefined&&due(b.time-skill.start,nukeBeats[skill.beat]))
        emitStage(b,u,'pulse',skill.beat++);
    }
    return;
  }
  const attack=b.attackContext(u),cells=doomRegion(u);
  if(!b.targets(attack).some(target=>cells.some(cell=>coversCell(target,cell))))return;
  b.beginAbility(u);
  u.skill={kind:DOOM_SHROOM,phase:'charge',start:b.time,until:b.time+NUKE_CHARGE,attack,direction:u.direction,beat:0};
  b.emit('skillStart',{id:u.id,kind:DOOM_SHROOM,x:u.x,lane:u.lane,star:5,duration:NUKE_CHARGE});
}

export function tickDoom(b,u){
  if(u.star===5){tickDoomFive(b,u);return;}
  if(u.skill||u.doomSpent)return;
  const attack=b.attackContext(u),s=DOOM_STARS[u.star-1];
  const cast={...unitPoint(u),kind:DOOM_SHROOM,star:u.star,source:u.id,team:u.team,attack};
  if(!b.targets(attack).some(target=>inRange(cast,target)))return;
  b.beginAbility(u);
  Object.assign(cast,{id:b.nextId++,phase:'charge',power:b.balance.attackValue(DOOM_SKILL_BASE),
    start:b.time,until:b.time+s.consume,end:b.time+s.duration+s.afterglow,consumed:false,cursor:0,stage:0,paid:{}});
  cast.timeline=timeline(cast,s);
  u.doomSpent=true;
  u.skill=cast;
  b.doomCasts.push(cast);
  b.emit('skillStart',{id:u.id,kind:DOOM_SHROOM,x:u.x,lane:u.lane,star:u.star,duration:s.duration});
}

function burst(b,cast,s,mark){
  const {cue,index}=mark;
  b.emit('doomBurst',{id:cast.source,castId:cast.id,star:cast.star,x:mark.x,lane:mark.lane,cue,index});
  if(cue==='fracture'||cue==='compression')return;
  const hitReach=s[cue+'Reach'],hitPower=s[cue+'Hit']??s[cue];
  const burn=s.burn,burnScale=burn?b.balance.statusDps('burn',1):0;
  const budget=s[cue]-(burnScale>0&&burn?.budget===cue?burn.power:0);
  const final=cue==='cataclysm'||cue==='core';
  for(const target of b.targets(cast.attack)){
    if(target.invulnerable||!inRange(cast,target)||hitReach&&radial(mark,target)>hitReach+EPS)continue;
    const paid=cast.paid[target.id]??=Object.create(null);
    const portion=Math.min(hitPower,budget-(paid[cue]??0));
    if(portion<=EPS)continue;
    paid[cue]=(paid[cue]??0)+portion;
    const statuses=[];
    if((final||cast.star===1)&&s.stun)statuses.push(EFFECTS.stun(s.stun));
    if(final&&s.corrosion)statuses.push(EFFECTS.corrosion(s.burn.duration,{defenseReduction:s.corrosion}));
    if(burn?.apply===cue&&burnScale>0)statuses.push({kind:'burn',duration:burn.duration,stack:true,echo:false,
      feedback:'doomBurn',damagePerSecond:cast.power*burn.power/burn.duration/burnScale});
    skillStrike(b,cast,target,cast.power*portion,{echo:false,damageMode:'fixed',shieldFace:null,statuses,
      feedback:cue==='cataclysm'?'doomCataclysm':'doom'+cue[0].toUpperCase()+cue.slice(1)});
  }
}

export function syncDoomCraters(b){
  if(!b.doomCraters.length)return;
  for(const crater of b.doomCraters){
    if(crater.full||crater.scorched)continue;
    const units=due(b.time,crater.until)?[]:b.units.filter(unit=>unit.hp>0&&!isAirborne(unit,b.time)&&coversCell(unit,crater));
    for(const unit of units)if(!crater.contacts.includes(unit.id))b.applyStatus(unit,{kind:'poison',source:crater.id,
      duration:crater.until-b.time,damagePerSecond:b.balance.attackValue(POISON_PER_SECOND)});
    const ids=units.map(unit=>unit.id);
    for(const id of crater.contacts)if(!ids.includes(id)){
      const unit=b.units.find(item=>item.id===id);
      if(unit&&(!due(b.time,crater.until)||!unit.hp))b.statuses.remove(unit,'poison',crater.id);
    }
    crater.contacts=ids;
  }
  b.doomCraters=b.doomCraters.filter(crater=>!due(b.time,crater.until));
}

export function stepDoom(b){
  if(b.doomNuke&&!b.doomNuke.wiped&&due(b.time,b.doomNuke.wipeAt))wipeBoard(b,b.doomNuke);
  if(b.doomNuke&&due(b.time,b.doomNuke.until)){
    const nuke=b.doomNuke;
    emitStage(b,{...nuke,star:5},'restore');
    b.doomNuke=null;
  }
  b.doomCasts=b.doomCasts.filter(cast=>{
    const u=b.units.find(unit=>unit.id===cast.source);
    if(!cast.consumed&&(!u||u.hp<=0||u.skill!==cast||u.team!==cast.team))return false;
    const s=DOOM_STARS[cast.star-1],age=b.time-cast.start,stages=doomStages[cast.star-1];
    while(stages[cast.stage]&&due(age,stages[cast.stage][1])){
      const index=cast.stage++;
      emitStage(b,cast,stages[index][0],index);
    }
    while(cast.cursor<cast.timeline.length&&due(age,cast.timeline[cast.cursor].at)){
      const mark=cast.timeline[cast.cursor++];
      if(!cast.consumed&&due(mark.at,s.consume)){
        cast.consumed=true;
        carve(b,cast);
        b.hit(u,u.hp,{source:u.id,execute:true,vanished:true,commitFinale:true,feedback:'doomConsume'});
      }
      burst(b,cast,s,mark);
    }
    return !due(b.time,cast.end);
  });
}
