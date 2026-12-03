import {RULES,cellX,laneZ} from './config.js';
import {aimOffset,aimVector,clampBoardX,laneDistance,radialContactDistance,xDistance} from './board-occupancy.js';
import {anchorFinale,judgmentTargets,lockFinale,releaseFinale} from './finale-lock.js';
import {EPS,skillStrike} from './plant-skill-projectiles.js';
import {EFFECTS,statusOf} from './statuses.js';

export const BLOOM='bloom';
export const FIREWORK=Object.freeze({name:'万象毒烟花',launch:1.2,zone:3,poisonTime:3,poisonRate:.2,cooldown:8});
export const FIREWORK_SPRAY=Object.freeze({height:4.2,ground:.16,gravity:.6,slow:1.2,fast:2.7});
export function fireworkSplashDelay(speed=FIREWORK_SPRAY.fast){
  const {height,ground,gravity}=FIREWORK_SPRAY;
  return 2*(height-ground)/(speed+Math.sqrt(speed*speed+2*gravity*(height-ground)));
}
const migratedLimit=(FIREWORK.zone+FIREWORK.poisonTime)*FIREWORK.poisonRate;
export const BLOOM_STARS=[
  {name:'剧毒爆弹',duration:1,cooldown:5,reach:3,radius:1,launch:.38,impact:.83,spin:720,
    limit:Math.min(2,migratedLimit*.5),poisonShare:.4,poisonTime:3,density:.69,particles:34},
  {name:'子母毒爆',duration:2,cooldown:10,reach:4,radius:1.22,launch:.44,split:1.04,turn:720,bombs:8,
    landing:[1.37,1.61],bounce:.17,limit:Math.min(4,migratedLimit*.8),poisonShare:.32,poisonTime:5,
    corrosion:.2,density:.78,particles:23},
  FIREWORK,
  {name:'剧毒地脉·生化爆破阵',duration:4.5,cooldown:25,deploy:.8,podCount:12,growth:2,chain:2,chainEnd:3.48,
    finale:3.5,radius:1.88,limit:Math.max(12,migratedLimit*1.25),podShare:.5,finalShare:.25,podHitShare:1/6,
    poisonTime:6,corrosion:.5,weakness:.3,density:.90,particles:31,rain:68,vents:24},
  {name:'万毒创生·灭世孢灾',duration:7,cooldown:60,rise:1,spread:2.3,fusion:4,hold:5,release:5.3,
    verdict:6,returnAt:6.2,launchTurn:1080,orbitalTurn:360,growth:20,heartbeat:[.21,.52,.85],infection:[2.64,3.02,3.43,3.79],density:1,tentacles:8,
    falls:24,particles:300,crystals:88,bubbles:32,jellies:18,groves:18,phantoms:3,veins:26,rain:98,vents:24,petals:22}
];
export const BLOOM_QUALITY={
  full:{density:1,particles:1,segments:26,stacks:4},
  light:{density:.83,particles:.56,segments:17,stacks:3},
  still:{density:.70,particles:.25,segments:10,stacks:2}
};
export const bloomQuality=world=>BLOOM_QUALITY[world.reduced?'still':world.quality]??BLOOM_QUALITY.full;

const limited=p=>Math.max(0,Math.min(1,p));
export const bloomProgress=(age,from,to)=>limited((age-from)/(to-from));
export const bloomEase=(age,from,to)=>{const p=bloomProgress(age,from,to);return p*p*(3-2*p);};
const ready=(age,at)=>age+EPS>=at;
const atDistance=(u,t)=>(t.x-u.x)*u.direction;
export const BLOOM_X=cellX((RULES.cols-1)/2);
export const BLOOM_LANE=(RULES.lanes-1)/2;

export function bloomSkillInfo(star){
  const s=BLOOM_STARS[star-1];
  if(star===3)return {name:s.name,timing:'升空1.2秒 → 全屏毒域3秒 · 冷却8秒',
    steps:['向上发射一颗毒物烟花','高空爆炸，紫色粒子扩散全场','全部63格染毒，敌人进入毒域时也会中毒'],
    note:'沿用原万象毒烟花。单目标在毒域内停留至消散并结清中毒时，伤害约为面板攻击的 120%。'};
  const steps=star===1?['向本行前方 3 格发射旋转毒弹','爆炸半径 1 格，中毒 3 秒']:
    star===2?['旋转母弹分成八枚子弹，落地回弹后依次爆炸','覆盖相邻三行前方 4 格，中毒 5 秒、腐蚀 20%']:
    star===4?['地下菌丝连接相邻三条完整行道，十二株毒囊依次引爆','毒脉殉爆后降下酸雨，中毒 6 秒、腐蚀 50%、虚弱 30%']:
    ['全场寄生感染与禁锢，巨菇、毒晶与菌丝依次生长和聚变','第 6 秒毒花完全绽放，绝对处决全部锁定敌人，包括 Boss'];
  return {name:s.name,timing:`演出 ${s.duration} 秒 · 结束后冷却 ${s.cooldown} 秒`,steps,
    note:s.limit?'单目标伤害上限 '+Math.round(s.limit*100)+'%，包含所有爆破与中毒。':'锁定期间至少保留 1 点生命，打断时解除锁定。'};
}

export function bloomPhase(age,s=BLOOM_STARS[4]){
  return age<s.rise?'禁忌菌种觉醒':age<s.spread?'剧毒世界创生':age<s.fusion?'万物感染·剧毒繁殖':
    age<s.release?'万毒聚变·生化临界点':age<s.returnAt?'灭世孢灾·绝对毒爆':'剧毒凋零';
}

export function bloomBand(lane){
  const center=Math.max(1,Math.min(RULES.lanes-2,Math.round(lane)));
  return [center-1,center,center+1];
}

function targets(b,cast,s){
  const list=b.targets(cast.attack).filter(t=>!t.invulnerable);
  if(cast.star===4)return list.filter(t=>cast.rows.some(row=>laneDistance(t,row)<.5-EPS));
  if(cast.star===1&&cast.aimDir)return list.filter(t=>{
    const d=aimOffset(cast,t,cast.aimDir);
    return Math.abs(d.side)<.5&&d.ahead>=-EPS&&d.ahead<=s.reach*RULES.cell+EPS;
  });
  return list.filter(t=>(cast.star===1?laneDistance(t,cast.lane)<=EPS:cast.rows.some(row=>laneDistance(t,row)<.5-EPS))&&
    atDistance(cast,t)>=-EPS&&atDistance(cast,t)<=s.reach*RULES.cell+EPS);
}

function closeTo(site,t,distance){
  return Math.hypot(xDistance(t,site.x)/RULES.cell,laneDistance(t,site.lane))<=distance+EPS;
}

export function bloomSites(cast){
  const s=BLOOM_STARS[cast.star-1];
  if(cast.star===2){
    return Array.from({length:s.bombs},(_,i)=>{
      const row=bloomBand(cast.lane)[[0,1,2,1,2,0,1,1][i]],distance=[1.07,.78,1.45,2.09,3.09,3.38,3.62,4][i];
      const land=s.landing[0]+(s.landing[1]-s.landing[0])*i/(s.bombs-1);
      return {x:clampBoardX(cast.x+cast.direction*distance*RULES.cell),lane:row,land,at:land+s.bounce,index:i};
    });
  }
  const span=cellX(RULES.cols-1)-cellX(0),sourceEdge=cast.direction>0?cellX(0):cellX(RULES.cols-1);
  return Array.from({length:s.podCount},(_,i)=>{
    const column=Math.floor(i/3),r=i%3,row=cast.rows[column%2===0?r:2-r];
    const jitter=Math.sin((i+1)*2.17)*.04;
    return {x:sourceEdge+cast.direction*span*(.065+column*.29+jitter),lane:row,index:i,
      grow:s.deploy+(s.chain-s.deploy)*i/s.podCount*.72,at:s.chain+(s.chainEnd-s.chain)*i/(s.podCount-1)};
  });
}

function emit(b,cast,cue,site=cast,extra={}){
  b.emit('bloomSkill',{id:cast.source,castId:cast.id,star:cast.star,cue,x:site.x,lane:site.lane,
    direction:cast.direction,index:site.index,...extra});
}

function spend(b,cast,s,t,part,ratio,limit,statuses=[]){
  const ledger=cast.hits[t.id]??={};
  const amount=Math.min(ratio*b.balance.config.directScale,ratio,limit-(ledger[part]??0));
  if(amount>EPS){
    ledger[part]=(ledger[part]??0)+amount;
    skillStrike(b,cast,t,cast.power*amount,{echo:false,damageMode:'fixed',feedback:'bloom'+part,statuses});
  }else for(const status of statuses)b.applyStatus(t,{...status,source:cast.source});
  if(!ledger.poison&&t.hp>0){
    ledger.poison=true;
    const share=cast.star===4?1-s.podShare-s.finalShare:s.poisonShare;
    const scale=b.balance.statusDps('poison',1);
    b.applyStatus(t,EFFECTS.poison(s.poisonTime,{source:cast.source,stack:true,echo:false,feedback:'bloomPoison',
      damagePerSecond:cast.power*s.limit*share/s.poisonTime/Math.max(1,scale)}));
  }
}

export function bloomBombX(cast,age){
  const s=BLOOM_STARS[0];
  return cast.impactX??cast.x+(cast.aimX-cast.x)*bloomProgress(age,s.launch,s.impact);
}

function finishBomb(b,cast,s,age){
  if(cast.blast||!ready(age,s.launch))return;
  const x=bloomBombX(cast,age),from=cast.bombX??cast.x;
  const lane=cast.lane+((cast.aimLane??cast.lane)-cast.lane)*bloomProgress(age,s.launch,s.impact);
  const fromZ=laneZ(cast.bombLane??cast.lane);
  cast.bombX=x;
  cast.bombLane=lane;
  const hit=targets(b,cast,s).filter(t=>cast.aimDir?
    Number.isFinite(radialContactDistance(t,from,fromZ,x-from,laneZ(lane)-fromZ,.28)):
    xDistance(t,(from+x)*.5)<=Math.abs(x-from)*.5+.12)
    .sort((a,c)=>atDistance(cast,a)-atDistance(cast,c)||a.id-c.id)[0];
  if(!hit&&!ready(age,s.impact))return;
  const impact={x:hit?clampBoardX(hit.x):x,lane:hit?.lane??lane};
  cast.blast=true;cast.impactX=impact.x;cast.blastAt=age;
  emit(b,cast,'bomb',impact);
  const limit=s.limit*(1-s.poisonShare);
  for(const t of b.targets(cast.attack).filter(t=>!t.invulnerable&&closeTo(impact,t,s.radius)))
    spend(b,cast,s,t,'Bomb',limit,limit);
}

function advanceBallistics(b,cast,s,age){
  if(!cast.launched&&ready(age,s.launch)){
    cast.launched=true;
    emit(b,cast,'launch');
  }
  if(cast.star===1)return;
  if(!cast.split&&ready(age,s.split)){
    cast.split=true;
    const x=clampBoardX(cast.x+cast.direction*RULES.cell*1.33);
    emit(b,cast,'split',{x,lane:cast.lane});
  }
  while(cast.sites[cast.landed]&&ready(age,cast.sites[cast.landed].land))
    emit(b,cast,'land',cast.sites[cast.landed++]);
}

function detonateSites(b,cast,s,age){
  const chain=cast.star===4;
  if(chain){
    while(cast.sites[cast.grown]&&ready(age,cast.sites[cast.grown].grow))
      emit(b,cast,'grow',cast.sites[cast.grown++]);
  }
  const poisonShare=chain?1-s.podShare-s.finalShare:s.poisonShare;
  const limit=s.limit*(chain?s.podShare:1-poisonShare);
  const dose=s.limit*(chain?s.podHitShare:(1-poisonShare)*.56);
  const debuffs=[EFFECTS.corrosion(s.poisonTime,{defenseReduction:s.corrosion})];
  const victims=targets(b,cast,s);
  while(cast.sites[cast.index]&&ready(age,cast.sites[cast.index].at)){
    const site=cast.sites[cast.index++];
    emit(b,cast,chain?'pod':'child',site);
    for(const t of victims)if(t.hp>0&&closeTo(site,t,s.radius))spend(b,cast,s,t,'Bomb',dose,limit,debuffs);
  }
  if(chain&&!cast.blast&&ready(age,s.finale)){
    cast.blast=true;
    emit(b,cast,'network',{x:BLOOM_X,lane:cast.rows[1]});
    debuffs.push(EFFECTS.weakness(s.poisonTime,{attackReduction:s.weakness}));
    const finish=s.limit*s.finalShare;
    for(const t of victims)if(t.hp>0)spend(b,cast,s,t,'Network',finish,finish,debuffs);
  }
}

const finale=BLOOM_STARS[4];
const finaleBeats=[...finale.heartbeat,finale.rise,finale.spread,...finale.infection,finale.fusion,
  finale.hold,finale.release,finale.verdict,finale.returnAt];
function advanceFinale(b,cast,s,age){
  if(!cast.verdict)anchorFinale(b,cast.rite);
  while(cast.index<finaleBeats.length&&ready(age,finaleBeats[cast.index])){
    const stage=cast.index++;
    emit(b,cast,'phase',cast,{stage});
    if(stage>=4&&stage<=8)emit(b,cast,'infect',cast,{victims:cast.rite.targets,stage});
  }
  if(!cast.verdict&&ready(age,s.verdict)){
    cast.verdict=true;
    emit(b,cast,'verdict',{x:BLOOM_X,lane:BLOOM_LANE},{victims:cast.rite.targets});
    releaseFinale(b,cast.rite,{feedback:'bloomVerdict',vanished:false});
  }
}

export function cancelBloomSkill(b,u){
  const cast=u.skill;
  if(cast?.kind!==BLOOM)return;
  u.skill=null;
  if(cast.rite&&!cast.verdict)releaseFinale(b,cast.rite);
  emit(b,cast,'cancel');
}

export function tickBloom(b,u){
  const s=BLOOM_STARS[u.star-1];
  if(u.star===3){
    if(u.cooldown>EPS)return;
    const attack=b.attackContext(u),target=attack.blindOrigin&&b.targets(attack)
      .filter(t=>laneDistance(t,u.lane)===0).sort((a,c)=>xDistance(a,u.x)-xDistance(c,u.x))[0];
    if(attack.blindOrigin&&!target)return;
    b.beginAbility(u);
    u.cooldown=FIREWORK.launch+FIREWORK.cooldown;
    b.launch(u,target,'firework',attack);
    return;
  }
  let cast=u.skill?.kind===BLOOM?u.skill:null;
  if(!cast){
    if((u.bloomReadyAt??0)>b.time+EPS||b.time+s.duration>b.timeLimit+EPS)return;
    const aim={star:u.star,x:u.x,lane:u.lane,direction:u.direction,attack:b.attackContext(u),rows:bloomBand(u.lane)};
    if(u.star===1&&u.autoSkillTarget)aim.aimDir=aimVector(u,u.autoSkillTarget);
    const wanted=u.star===5?(aim.attack.blindOrigin?[]:judgmentTargets(b,u)):
      targets(b,aim,s).sort((a,c)=>atDistance(aim,a)-atDistance(aim,c));
    if(!wanted.length)return;
    b.beginAbility(u);
    cast=u.skill={...aim,kind:BLOOM,id:b.nextId++,source:u.id,team:u.team,power:Math.min(u.damage,b.damage(u)),start:b.time,end:b.time+s.duration,
      index:0,hits:{},aimX:clampBoardX(wanted[0].x),aimLane:aim.aimDir?wanted[0].lane:u.lane};
    u.bloomReadyAt=cast.end+s.cooldown;
    if(u.star===2||u.star===4)cast.sites=bloomSites(cast);
    if(u.star===2)cast.landed=0;
    if(u.star===4)cast.grown=0;
    if(u.star===5){
      cast.rite={id:cast.id,source:u.id,team:u.team,minimumHealth:true,mark:'bloomInfection'};
      lockFinale(b,cast.rite,wanted);
      if(b.lab?.hostId===u.id)b.lab.respawnAt=cast.end+.74;
    }
    b.emit('attack',{id:u.id,x:u.x,lane:u.lane,kind:BLOOM,star:u.star});
    b.emit('skillStart',{id:u.id,x:u.x,lane:u.lane,kind:BLOOM,duration:s.duration,star:u.star});
  }
  const age=b.time-cast.start;
  if(cast.star<=2)advanceBallistics(b,cast,s,age);
  if(cast.star===1)finishBomb(b,cast,s,age);
  else if(cast.star===5)advanceFinale(b,cast,s,age);
  else detonateSites(b,cast,s,age);
  if(ready(age,s.duration)){u.skill=null;emit(b,cast,'end');}
}

export function checkBloomCast(b,u){
  const cast=u.skill;
  if(cast?.kind===BLOOM&&(u.hp<=0||u.abilityId!==BLOOM||u.team!==cast.team||
    u.knockFlight||u.grabbedBy||u.chargeHeldBy||u.jackRetreat||u.vineSwallow||
    !statusOf(u,'timeStop',b.time)&&!b.canAttack(u)))cancelBloomSkill(b,u);
}

export function configureBloomTargets(b,u){
  const spots=u.star===1?[[0,2],[1,2],[0,4]]:u.star===2?[[-1,1],[0,1],[1,2],[-1,3],[0,4],[1,4],[2,3]]:
    u.star===4?[[-1,0],[-1,2],[-1,4],[0,2],[0,3],[0,5],[1,1],[1,3],[1,4],[2,2]]:
    [[-4,5],[-3,2],[-2,4],[-1,3],[-1,5],[0,2],[0,4],[1,3],[1,5],[2,2],[3,5],[4,4]];
  for(const [row,dx] of spots){
    const col=Math.max(0,Math.min(RULES.cols-1,u.col+dx*u.direction));
    const team=u.team==='plants'?'zombies':'plants';
    const t=b.addUnit(team,team==='plants'?'nut':dx===5?'shield':'normal',1,u.lane+row,col);
    Object.assign(t,{hp:5100,maxHp:5100,damage:0,abilityId:'bite',speed:0,range:0,meleeReadyAt:b.time+100});
  }
}
