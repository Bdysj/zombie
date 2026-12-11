import {RULES,cellX,laneZ} from './config.js';
import {aimOffset,aimVector,footprintRadius,laneDistance,radialContactDistance} from './board-occupancy.js';
import {finaleTargets,canShareFinale,lockSharedFinale,sharedFinaleVictims,releaseSharedFinale} from './finale-lock.js';
import {slideOnBoard} from './knock-motion.js';
import {cellDistance,launchPlantSkill,shotContacts,EPS} from './plant-skill-projectiles.js';
import {EFFECTS,isAirborne,statusOf} from './statuses.js';
import {stepPlantCardAudioPhase} from './plant-card-audio-phase.js';

export const PEA='pea',SCAREDY='classic-scaredy-shroom',CATTAIL='classic-cattail',GLASSJAW='glassjaw-flower';
export const OFFENSE_PLANTS=[PEA,SCAREDY,CATTAIL,GLASSJAW];
export const OFFENSE_VERDICT='plantOffenseVerdict';
export const PEA_STORM={rounds:20,perRound:24,first:.8,interval:.1,speed:11,life:.93,turn:.19,mouth:.30};
export const peaStormAngle=(round,seed)=>seed*Math.PI*2/PEA_STORM.perRound+round*PEA_STORM.turn;
const CAPS=[2,4,7,12,20],COOLDOWNS=[5,9,15,25,60];
const JAW_CONTACT_FRAME=.76;
const sky=(b,u)=>isAirborne(u,b.time);
const compact=(n)=>String(+n.toFixed(2));
const tick=(at,style,power,options)=>({at,style,power,...options});
const plant=(base,names,life,ranges,actions,beats,cinematic)=>({base,stars:names.map((name,i)=>({
  name,duration:life[i],range:ranges[i],action:actions[i],beats:beats[i]??[],
  cooldown:COOLDOWNS[i],cap:CAPS[i],...(i===4?cinematic:{})
}))});

export const OFFENSE_SPECS={
  [PEA]:plant(20,['直线重豆','双叶穿甲','豆梭接力','翠茎贯轨炮','万向豌豆风暴'],[.9,1.4,2.4,4.2,6.5],
    ['本行前方 5 格','本行前方 6 格','本行贯穿至战场边缘','本行贯穿，扫尾覆盖前方相邻三行 5 格','全场'],
    ['鼓嘴、前冲闭眼，喷出一颗旋转重豆。','两发相继喷出，各穿透最多两名目标。首发腐蚀 20%，持续 3 秒。',
      '三颗快豆接力，第四段形成豆梭，贯穿最多四名敌人并击退 0.5 格。','六轮高速豆弹后发射重豆扫尾，眩晕 1.5 秒、腐蚀 30% 持续 4 秒。',
      '0.8 秒起以旋转角度散射 20 轮，每 0.1 秒发射 24 枚，随后回收弹道。'],
    [[tick(.27,'heavy',2,{range:5,speed:15})],
      [tick(.26,'leaf',1.6,{range:6,speed:14,pierce:2,corrode:.20,lasting:3}),tick(.59,'heavy',2.4,{range:6,speed:19,pierce:2})],
      [...[[.26,16],[.44,21],[.62,27]].map(([at,speed])=>tick(at,'relay',1.2,{speed})),
        tick(1.09,'auger',3.4,{speed:22,pierce:4,push:.5})],
      [...[.86,1.14,1.42,1.70,1.98,2.26].map(at=>tick(at,'rail',1.2,{speed:23,pierce:Infinity})),
        tick(2.85,'railEnd',4.8,{range:5,rows:1,speed:15,pierce:Infinity,stun:1.5,corrode:.3,lasting:4})]],
    {hold:4.7,resume:5,verdict:5.4,edges:[.8,2.8,4.7,5,5.8],
      phases:['根系聚能','万向风暴','弹道回收','停顿','翠星贯穿','归位']}),
  [SCAREDY]:plant(20,['探头连喷','缩身反刺','夜哨折射','暗幕警戒网','长夜哨主·万影现形'],[1,1.6,3,4.4,6.5],
    ['本行前方 6 格','一格内触发，追击本行前方 5 格','相邻三行前方 5 格','相邻三行前 6 格、后 1 格','全场'],
    ['探头喷两粒窄轨孢子，普攻保留近身缩藏。','缩身反刺后补射，击退 0.5 格并失明 1.5 秒。',
      '三处光眼接力追踪，两次折射后破裂，减速 35% 持续 3 秒。','六处哨点扫线、近身反刺和收线。远处可承受 950%，近身眩晕 2 秒，扫线失明 3 秒。',
      '八颗哨眼交叉照明，光片细化锁定轮廓，停顿后从两侧向内合拢。'],
    [[tick(.25,'spore',1,{range:6,speed:15}),tick(.47,'spore',1,{range:6,speed:18})],
      [tick(.43,'counter',1.8,{range:1,back:1,push:.5,blind:1.5}),tick(.74,'spore',2.2,{range:5,speed:15})],
      [tick(.98,'watch',2,{range:5,rows:1,slow:.35,lasting:3}),tick(1.62,'watch',2,{range:5,rows:1,slow:.35,lasting:3}),
        tick(2.64,'watchEnd',3,{range:5,rows:1})],
      [...[.98,1.36,1.74,2.18].map(at=>tick(at,'scan',1.5,{range:6,back:1,rows:1,blind:3})),
        tick(2.38,'counter',3.5,{range:1,back:1,rows:1,stun:2,activeUntil:3.3}),
        tick(3.82,'watchEnd',2.5,{range:6,back:1,rows:1})]],
    {hold:4.7,resume:5,verdict:5.4,edges:[.8,2.1,3.7,5,5.8],
      phases:['缩身熄灯','垂落哨眼','夜线交叉','集体缩瞳','夜幕掀开','晨光回场']}),
  [CATTAIL]:plant(24,['双梭寻空','回尾追光','浮标拦截','碧水雷达·弧穹捕网','水空天网·逐影归潮'],[1,1.9,3,4.5,6.8],
    ['半径 4 格，优先对空','半径 5 格','5 格内锁主目标，目标周围半径 2 格','半径 6 格','全场'],
    ['尾尖抛出两枚追踪尖刺。','同一根长刺沿弧线越过目标，再折返。回程减速 30% 持续 3 秒。',
      '三枚浮标轮流拦截并聚合，空中目标压制落地，地面目标束缚 2 秒。','六轮高低刺轨接力，末轮眩晕 2 秒、腐蚀 40% 持续 4 秒。',
      '十二枚高低浮标拨转尖刺，双层天网倒转收紧，最后一轮同时贯穿锁定轮廓。'],
    [[tick(.19,'thorn',1,{time:.57,bend:-.66}),tick(.29,'thorn',1,{time:.59,bend:.66})],
      [tick(.17,'returnThorn',1.6,{time:1.46,backPower:2.4,slow:.3,lasting:3})],
      [...[1.02,1.46,1.95].map((at,i)=>tick(at,'buoy',1.4,{index:i,radius:2,center:true,ground:2})),
        tick(2.66,'buoyEnd',2.8,{radius:2,center:true,ground:2})],
      [...[.98,1.24,1.50,1.76,2.03,2.25].map((at,i)=>tick(at,'sonar',1.3,{radius:6,index:i})),
        tick(2.72,'tidePush',0,{radius:6,pull:true}),tick(3.78,'tideEnd',4.2,{radius:6,stun:2,corrode:.4,lasting:4})]],
    {hold:4.9,resume:5.2,verdict:5.6,edges:[.8,2.2,3.8,5.2,6],
      phases:['潮听','浮标升空','三层折返','收网','归潮穿刺','浮回水面']}),
  [GLASSJAW]:plant(34,['脆晶合颚','镜片双剪','逆光裂痕','千面剪庭','万面晶庭·镜界合裁'],[1,1.8,3,4.5,6.7],
    ['本行前方 1.5 格','本行前方 2.5 格','本行前方 3 格，裂光传播至相邻两行','相邻三行前方 5 格','全场'],
    ['前扑后合颚，闭合时眩晕 0.5 秒。','上下镜颚错时交叉。合剪腐蚀 20%，持续 3 秒。',
      '本行咬击后，两道裂光向相邻行折射。末段束缚 2 秒。','六处铰点接力剪击，末段腐蚀 45% 持续 4 秒、眩晕 2 秒。',
      '十二块带花萼和铰链的镜颚测距，压紧停顿后咬合，目标沿折光线裂为薄片。'],
    [[tick(.47,'chop',2,{range:1.5,stun:.5,limit:1})],
      [tick(.50,'shear',1.5,{range:2.5}),tick(1.16,'chop',2.5,{range:2.5,corrode:.2,lasting:3})],
      [tick(.53,'chop',2.8,{range:3}),tick(1.41,'crack',2.1,{range:3,rows:1}),tick(2.34,'crack',2.1,{range:3,rows:1,bind:2})],
      [...[1.02,1.44,1.85,2.29].map((at,i)=>tick(at,'shear',1.8,{range:5,rows:1,index:i})),
        tick(3.83,'shearEnd',4.8,{range:5,rows:1,stun:2,corrode:.45,lasting:4})]],
    {hold:4.9,resume:5.2,verdict:5.6,edges:[.8,2.2,3.8,5.2,6],
      phases:['冷晶醒转','出铰','倒影测距','压刃屏息','一线合裁','回晶']})
};

const specOf=c=>OFFENSE_SPECS[c.kind].stars[c.star-1];
export const offenseOnHold=(c,age)=>c.star===5&&age>=specOf(c).hold-EPS&&age<specOf(c).resume-EPS;
export function offenseMouth(c,age){
  if(c.kind!==PEA||c.star!==5)return null;
  const {first,interval,rounds}=PEA_STORM,s=specOf(c);
  const round=Math.max(0,Math.ceil((age-first+EPS)/interval)),at=first+round*interval;
  const release=round<rounds?at:age>=s.hold-EPS&&age<s.resume?s.resume:null;
  const lead=round===0?.57:release===s.resume?s.resume-s.hold:.078;
  if(release===null||age+EPS<release-lead)return null;
  return {direction:c.direction,lane:c.lane,startLane:c.lane,mouthFrom:c.start+release-lead,
    mouthUntil:c.start+release};
}

export function offensePose(c,age){
  const s=specOf(c);
  if(c.kind===PEA){
    if(c.star!==5)return null;
    const lean=age<s.resume?Math.min(1,Math.max(0,(Math.min(age,s.hold)-2.8)/1.9)):0;
    const recoil=age>=5.5?Math.sin(Math.PI*Math.min(1,(age-5.5)/(s.duration-5.5))):0;
    return {push:-lean*.15-recoil*.22,stretch:recoil*.065};
  }
  if(c.star===5){
    if(c.kind===SCAREDY&&age<s.resume)return {hide:true,frame:Math.min(.98,age/.44)};
    if(age>=s.resume&&age<s.verdict+.42){
      const close=c.kind===GLASSJAW?JAW_CONTACT_FRAME:.58;
      const p=age<s.verdict?close*(age-s.resume)/(s.verdict-s.resume):close+(.99-close)*(age-s.verdict)/.42;
      const snap=c.kind===GLASSJAW?Math.max(0,1-Math.abs(age-s.verdict)/.14):0;
      return {frame:p,push:c.kind===GLASSJAW?Math.sin(p*Math.PI)*.49:0,snap};
    }
    const clock=Math.min(age,s.hold),settle=Math.max(0,Math.min(1,(s.duration-age)/(s.duration-s.verdict)));
    if(c.kind===SCAREDY)return {frame:.41,stretch:.055*Math.sin(age*13)*settle};
    if(c.kind===CATTAIL)return {frame:.37+.26*Math.sin(clock*6),stretch:.12*Math.sin(clock*4)*settle};
    return {frame:age<s.hold?Math.min(.49,.06+age*.13):.48};
  }
  const beat=s.beats.findLast(b=>age>=b.at-.20);
  if(c.kind===SCAREDY&&c.star===2&&age<.43)return {hide:true,frame:Math.min(.98,age/.36)};
  if(!beat||age>=beat.at+.29)return null;
  const close=c.kind===GLASSJAW?JAW_CONTACT_FRAME:.58;
  const p=age<=beat.at?close*(age-beat.at+.20)/.20:close+(.99-close)*(age-beat.at)/.29;
  const snap=c.kind===GLASSJAW?Math.max(0,1-Math.abs(age-beat.at)/.12):0;
  return {frame:p,push:c.kind===GLASSJAW?Math.sin(p*Math.PI)*.32:0,snap};
}
export function offensePhase(c,age){
  const s=specOf(c);
  if(c.star!==5)return s.name;
  if(offenseOnHold(c,age))return '终结前 · 停顿';
  const i=s.edges.findIndex(edge=>age+EPS<edge);
  return s.phases[i<0?5:i];
}
export function offenseInfo(kind,star){
  const {base,stars}=OFFENSE_SPECS[kind],s=stars[star-1];
  return {name:s.name,timing:`演出 ${s.duration} 秒 · 冷却 ${s.cooldown} 秒`,
    steps:[s.action,s.range,star===5?`第 ${s.hold}～${s.resume.toFixed(1)} 秒停顿；第 ${s.verdict.toFixed(1)} 秒统一碎裂并绝对处决。`:
      `单体伤害上限 ${compact(s.cap*100)}% 技能基础攻击力。`],
    note:star===5?'施放时锁定现存敌人，包括 Boss。终结前最低保留 1 点生命。':
      `一星技能基础攻击力 ${base}，随星级成长。冷却间使用普通攻击。`};
}

function inArc(u,c,{range=Infinity,back=.17,rows=0,radius,center}={}){
  if(radius!==undefined){
    const origin=center?c.aim:c;
    return cellDistance(origin.x,origin.lane,u)<=radius+EPS;
  }
  if(c.aimDir){
    const d=aimOffset(c,u,c.aimDir),body=footprintRadius(u);
    return Math.abs(d.side)<=(rows+.32+body)*RULES.laneGap&&d.ahead/RULES.cell+body>=-back-EPS&&
      d.ahead/RULES.cell-body<=range+EPS;
  }
  const width=footprintRadius(u),d=(u.x-c.x)*c.direction/RULES.cell;
  return laneDistance(u,c.lane)<=rows+.12&&d+width>=-back-EPS&&d-width<=range+EPS;
}

function targets(b,c,beat){
  const melee=c.kind===GLASSJAW&&!['crack','shearEnd'].includes(beat?.style);
  return b.targets(c.attack).filter(t=>!t.invulnerable&&!t.grabbedBy&&inArc(t,c,beat)&&
    (!melee||sky(b,t)===c.attack.airborne)&&
    (c.kind===CATTAIL||(!t.dolphinSubmerged&&!t.reserveSubmerged&&!t.snorkelSubmerged)||t.illuminatedUntil>b.time))
    .sort((a,z)=>(c.kind===CATTAIL?Number(sky(b,z))-Number(sky(b,a)):0)||
      cellDistance(c.x,c.lane,a)-cellDistance(c.x,c.lane,z)||a.id-z.id);
}

export function triggerRange(kind,star){
  if(kind===CATTAIL)return {radius:[4,5,5,6][star-1]};
  if(kind===GLASSJAW)return {range:[1.5,2.5,3,5][star-1],rows:star===4?1:0};
  if(kind===SCAREDY)return {range:[6,1,5,6][star-1],rows:star>=3?1:0,back:star===2||star===4?1:.17};
  return {range:[5,6,Infinity,Infinity][star-1]};
}

const markOf=u=>({id:u.id,x:u.x,lane:u.lane,col:u.col,airborne:!!u.almanacFlying});
const castData=(c,extra)=>({id:c.source,castId:c.id,kind:c.kind,star:c.star,x:c.x,lane:c.lane,...extra});
export function startPlantOffense(b,u){
  if(u.skill?.offense)return true;
  if(u.skill||u.range<=0||!b.canAttack(u)||u.offenseReadyAt>b.time+EPS||
     (u.offenseReadyAt===undefined&&u.cooldown>EPS)||u.almanacCast)return false;
  const kind=u.abilityId,star=u.star,{base}=OFFENSE_SPECS[kind],s=OFFENSE_SPECS[kind].stars[star-1];
  if(b.time+s.duration>b.timeLimit+EPS)return false;
  const attack=b.attackContext(u);
  if(attack.blindOrigin)return false;
  const c={offense:true,kind,star,start:b.time,end:b.time+s.duration,x:u.x,lane:u.lane,
    source:u.id,team:u.team,direction:u.direction,attack,index:0,round:0,paid:{},nearHits:[],power:b.balance.attackValue(base*RULES.gradeScales[star-1])};
  if(u.autoSkillTarget&&star<5)c.aimDir=aimVector(c,u.autoSkillTarget);
  const locked=star===5?finaleTargets(b,u,{complete:true,acceptLocked:canShareFinale}):null;
  const aim=star===5?locked[0]:targets(b,c,triggerRange(kind,star))[0];
  if(!aim)return false;
  c.id=b.nextId++;
  c.aim=markOf(aim);u.skill=c;u.offenseReadyAt=c.end+s.cooldown;
  b.beginAbility(u);
  if(u.skill!==c)return false;
  if(locked){
    c.rite={id:c.id,source:u.id,team:u.team,minimumHealth:true,mark:OFFENSE_VERDICT};
    lockSharedFinale(b,c.rite,locked,t=>({...markOf(t),airborne:sky(b,t)}));
  }
  b.emit('skillStart',castData(c,{duration:s.duration}));
  b.emit('attack',castData(c));
  return true;
}

function displace(b,c,t,distance,pull){
  if(sky(b,t))return;
  const direction=pull?Math.sign(c.x-t.x):Math.sign(t.x-c.x)||c.direction;
  slideOnBoard(b,{id:c.source},t,direction*distance*RULES.cell,{kind:'plantOffensePush'});
}

function hitTarget(b,u,c,t,beat,amount=beat.power,incoming){
  const damage=Math.min(amount*c.power,specOf(c).cap*c.power-(c.paid[t.id]??0));
  if(damage<=EPS||t.hp<=0)return false;
  const statuses=[];
  if(beat.corrode)statuses.push(EFFECTS.corrosion(beat.lasting,{defenseReduction:beat.corrode}));
  if(beat.slow)statuses.push(EFFECTS.slow(beat.lasting,{speedFactor:1-beat.slow}));
  if(beat.blind)statuses.push(EFFECTS.blind(beat.blind));
  if(beat.stun)statuses.push(EFFECTS.stun(beat.stun));
  if(beat.bind||beat.ground)statuses.push(EFFECTS.bind(beat.bind??beat.ground));
  const airborne=beat.ground&&sky(b,t);
  b.strike(u,t,damage,{critical:false,echo:false,damageMode:'fixed',feedback:'plantOffense',statuses,
    projectile:!!(beat.speed||beat.time),...(incoming&&{shieldFace:incoming*t.direction<0?'front':'rear'})});
  c.paid[t.id]=(c.paid[t.id]??0)+damage;
  if(airborne&&t.hp>0)t.groundedUntil=Math.max(t.groundedUntil??0,b.time+beat.ground);
  if(beat.push&&t.hp>0)displace(b,c,t,beat.push,false);
  b.emit('plantOffenseImpact',castData(c,{target:t.id,x:t.x,lane:t.lane,style:beat.style,beatAt:beat.at,
    returning:amount===beat.backPower,airborne:sky(b,t)||airborne}));
  return true;
}

function launch(b,u,c,beat,index){
  const join=beat.style==='auger'?c.join:null,x=join?.x??c.x;
  const shot=launchPlantSkill(b,c,c.kind,beat.style,{offense:true,castId:c.id,beat:index,x,z:join?.z??laneZ(c.lane),life:beat.time??1.2,
    target:c.aim.id,aimX:c.aim.x,aimLane:c.aim.lane,bend:beat.bend??.65,joined:!!join});
  shot.releaseAt=b.time+Math.max(0,beat.at-(b.time-c.start));
  if(c.kind===PEA&&!join){
    shot.mouthFrom=b.time;shot.mouthUntil=shot.releaseAt;
    u.mouthAttackAt=b.time;
  }
}

export function stepOffenseShot(b,shot,dt){
  const u=b.units.find(t=>t.id===shot.source),c=u?.skill;
  if(!c?.offense||c.id!==shot.castId||u.hp<=0){shot.done=true;return;}
  const beat=specOf(c).beats[shot.beat];
  if(shot.launchedAt===undefined){
    shot.releaseAt=c.start+beat.at;
    if(statusOf(u,'timeStop',b.time)||b.time+EPS<shot.releaseAt)return;
    shot.launchedAt=b.time;
    if(shot.mouthUntil!==undefined){
      u.mouthReleasedAt=b.time;u.mouthReleasedDirection=c.direction;
      b.emit('mouthRelease',castData(c,{id:shot.id,source:u.id,mode:'bolt',direction:c.direction}));
    }else b.emit('plantSkillMuzzle',castData(c,{style:shot.style}));
  }
  if(beat.speed){
    const from=shot.x,fromZ=shot.z;
    const aim=c.aimDir??{x:c.direction,z:0};
    const limit=beat.range===undefined?Infinity:beat.range*RULES.cell;
    const traveled=aimOffset(c,{x:from,lane:fromZ/RULES.laneGap+(RULES.lanes-1)/2},aim).ahead;
    const step=Math.min(beat.speed*dt,Math.max(0,limit-traveled));
    shot.x=from+aim.x*step;
    shot.z=fromZ+aim.z*step;
    const pool=targets(b,c,beat);
    const width=shot.style==='railEnd'?RULES.laneGap+.24:shot.style==='auger'?.44:.26;
    const lead=shot.t===0?.16:0;
    for(const t of shotContacts(shot,pool,from-aim.x*lead,fromZ-aim.z*lead,width)){
      if(c.kind===PEA)b.reportPeaHit({...shot,mode:'bolt',lane:t.lane},t,c.direction*t.direction>0?'rear':'front',t.x);
      hitTarget(b,u,c,t,beat,beat.power,c.direction);
      if(shot.style==='relay'&&shot.beat>(c.join?.beat??-1))c.join={x:t.x,beat:shot.beat,...(c.aimDir&&{z:laneZ(t.lane)})};
      shot.hitIds.push(t.id);
      if(shot.hitIds.length>=(beat.pierce??1)){shot.done=true;break;}
    }
    if(traveled+step>=limit-EPS||shot.x>RULES.spawnX||shot.x<RULES.defenseX||
      Math.abs(shot.z)>laneZ(RULES.lanes-1)+.7)shot.done=true;
  }else{
    const target=b.units.find(t=>t.id===shot.target&&t.hp>0&&!t.invulnerable&&!t.grabbedBy&&t.team===c.attack.targetTeam);
    const fallback=shot.style==='returnThorn'?null:targets(b,c,{radius:4})[0],aim=target??fallback;
    if(!aim){shot.done=true;return;}
    shot.target=aim.id;shot.aimX=aim.x;shot.aimLane=aim.lane;shot.airborne=sky(b,aim);
    const p=Math.min(1,(shot.t+dt)/beat.time),dx=aim.x-shot.startX,dz=laneZ(aim.lane)-shot.startZ;
    const norm=Math.hypot(dx,dz)||1,side=beat.bend??.65;
    const travel=shot.style==='returnThorn'?p<=.49?p/.49:1+Math.sin(Math.PI*(p-.49)/.51)*RULES.cell/norm:p;
    const swing=Math.sin(p*Math.PI*(shot.style==='returnThorn'?2:1))*side;
    shot.x=shot.startX+dx*travel-dz/norm*swing;
    shot.z=shot.startZ+dz*travel+dx/norm*swing;
    if(beat.backPower&&p>=.49&&!shot.hitIds.length){
      hitTarget(b,u,c,aim,{...beat,slow:0},beat.power,Math.sign(dx));shot.hitIds.push(aim.id);
    }
    if(p>=1){hitTarget(b,u,c,aim,beat,beat.backPower??beat.power,Math.sign(dx)*(beat.backPower?-1:1));shot.done=true;}
  }
  shot.t+=dt;
}

function applyBeat(b,u,c,beat,filter=()=>true){
  const victims=targets(b,c,beat).filter(filter).slice(0,beat.limit);
  b.emit('plantOffenseBeat',castData(c,{style:beat.style,index:c.index,beatAt:beat.at,victims:victims.map(markOf)}));
  for(const t of victims){
    if(beat.pull){displace(b,c,t,.47,true);continue;}
    if(hitTarget(b,u,c,t,beat)&&beat.activeUntil)c.nearHits.push(t.id);
  }
}

function resolveOffense(b,c){
  const victims=sharedFinaleVictims(b,c.rite);
  c.resolved=true;
  b.emit(OFFENSE_VERDICT,castData(c,{victims}));
  releaseSharedFinale(b,c.rite,{feedback:OFFENSE_VERDICT,floor:c.power*specOf(c).cap},victims);
}

function grazeStorm(b,c,age){
  const {first,interval,life,speed,mouth,perRound}=PEA_STORM;
  const from=c.stormAt??0;
  c.stormAt=age;
  const x=c.x+c.direction*mouth,z=laneZ(c.lane);
  const marks=sharedFinaleVictims(b,c.rite);
  let grazed;
  for(let i=Math.max(0,Math.ceil((from-first-life)/interval));i<c.round;i++){
    const released=first+i*interval,near=Math.max(0,from-released)*speed;
    const far=Math.min(life,age-released)*speed;
    if(far<=near)continue;
    for(const m of marks){
      if((c.stormGraze?.[m.id]??-Infinity)+.17>age)continue;
      const angle=Math.atan2(laneZ(m.lane)-z,m.x-x);
      const seed=Math.round((angle-i*PEA_STORM.turn)*perRound/(Math.PI*2));
      const beam=peaStormAngle(i,seed),dx=Math.cos(beam),dz=Math.sin(beam);
      if(!Number.isFinite(radialContactDistance(m,x+dx*near,z+dz*near,dx*(far-near),dz*(far-near),.34)))continue;
      (c.stormGraze??={})[m.id]=age;
      (grazed??=[]).push(m);
    }
  }
  if(grazed?.length)b.emit('plantOffenseGraze',castData(c,{style:'stormGraze',victims:grazed}));
}

export function cancelPlantOffense(b,u){
  const c=u.skill;
  if(!c?.offense)return;
  u.skill=null;
  u.offenseReadyAt=b.time+specOf(c).cooldown;
  if(c.rite&&!c.resolved)releaseSharedFinale(b,c.rite);
  b.emit('plantCardAudioCancel',castData(c));
}

export function stepPlantOffense(b,u){
  const c=u.skill;
  if(!c?.offense)return;
  if(u.hp<=0||u.abilityId!==c.kind||u.team!==c.team||u.supportLostAt!==undefined||u.grabbedBy){cancelPlantOffense(b,u);return;}
  if(statusOf(u,'timeStop',b.time))return;
  if(!b.canAttack(u)||b.attackContext(u).blindOrigin){cancelPlantOffense(b,u);return;}
  const s=specOf(c),age=b.time-c.start,lead=c.kind===PEA?.18:0;
  if(c.star===5){
    stepPlantCardAudioPhase(b,c,s);
    if(c.kind===PEA){
      while(c.round<PEA_STORM.rounds&&age+EPS>=PEA_STORM.first+c.round*PEA_STORM.interval){
        u.mouthReleasedAt=b.time;u.mouthReleasedDirection=c.direction;
        b.emit('radialPulse',castData(c,{tick:c.round++,count:PEA_STORM.perRound,released:true}));
      }
      if(age<2.8+PEA_STORM.life&&c.round)grazeStorm(b,c,age);
      if(!c.finalShot&&age+EPS>=s.resume){
        c.finalShot=true;u.mouthReleasedAt=b.time;u.mouthReleasedDirection=c.direction;
        b.emit('plantSkillMuzzle',castData(c,{style:'verdictShot'}));
      }
    }
    if(!c.resolved&&age+EPS>=s.verdict)resolveOffense(b,c);
  }else{
    while(c.index<s.beats.length){
      const index=c.index,beat=s.beats[index],shot=beat.speed||beat.time;
      if(age+EPS<beat.at-(shot?lead:0))break;
      c.index++;
      if(shot)launch(b,u,c,beat,index);
      else if(beat.activeUntil)c.nearBeat=beat;
      else applyBeat(b,u,c,beat);
    }
    if(c.nearBeat&&age<=c.nearBeat.activeUntil+EPS){
      const fresh=targets(b,c,c.nearBeat).filter(t=>!c.nearHits.includes(t.id));
      if(fresh.length)applyBeat(b,u,c,c.nearBeat,t=>!c.nearHits.includes(t.id));
    }
  }
  if(age+EPS>=s.duration){
    u.skill=null;u.offenseReadyAt=b.time+s.cooldown;b.emit('skillEnd',castData(c));
    if(b.lab?.hostId===u.id&&c.star===5)b.lab.respawnAt=b.time+1.2;
  }
}

export function configureOffenseTrial(b,u){
  const kind=u.abilityId,s=u.star,same=u.direction>0?1:-1;
  const near=kind===GLASSJAW||kind===SCAREDY&&s===2;
  const points=s===5?[[0,1],[1,5],[2,3],[3,4],[4,2],[4,4],[5,3],[6,5],[7,1],[8,6]]:
    near?[[4,u.col+same],[3,u.col+same*2],[5,u.col+same*2],[4,u.col+same*2]]:
      [[4,u.col+same*2],[4,u.col+same*3],[3,u.col+same*2],[5,u.col+same*2]];
  for(const [lane,col] of points){
    const t=b.addUnit(u.team==='plants'?'zombies':'plants',u.team==='zombies'?PEA:
      s===5&&lane===1?'classic-dr-zomboss':kind===CATTAIL&&lane%2===1?'classic-balloon-zombie':'normal',1,lane,col);
    Object.assign(t,{hp:3600,maxHp:3600,speed:0,range:0,damage:0,cooldown:90,meleeReadyAt:90,offenseReadyAt:Infinity});
    if(t.type==='classic-balloon-zombie')t.almanacFlying=true;
  }
}
