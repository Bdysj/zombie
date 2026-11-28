import {skillStep} from './skills.js';
import {RULES,PLANTS,LANE_IDS,cellX,statsFor,seededRandom,priceFor,laneZ,sourceLane} from './config.js';
import {directDamage,areaDamage} from './combat.js';
export class Battle{
 constructor(source,{seed=7351,training=false,starter=true}={}){
  this.source=source;this.tuning={};this.laneCounts=[0,0,0];this.rng=seededRandom(seed);this.training=training;this.phase=training?'combat':'prep';this.wave=training?10:0;this.time=0;this.waveTime=0;this.coins=RULES.initialCoins;this.defense=RULES.maxDefense;this.kills=0;this.nextId=1;this.plants=[];this.zombies=[];this.projectiles=[];this.events=[];this.spawnIndex=0;this.incomeClock=0;this.warned=new Set();this.trialClock=0;
  this.shop=Object.keys(PLANTS).slice(0,4).map(kind=>({kind,star:1}));
  if(training){this.lab={kind:'pea',star:5,zombieType:'normal'};this.configureLab(this.lab);}
  else if(starter){for(let lane=0;lane<RULES.lanes;lane++)this.addPlant(['pea','frost','bloom'][lane%3],1,lane,1);}
  this.events=[];
 }
 emit(type,data={}){this.events.push({...data,type,at:this.time});if(this.events.length>1200)this.events.shift();}
 drain(){return this.events.splice(0);}
 addPlant(kind,star,lane,col){const stats=statsFor(kind,star);const p={id:this.nextId++,kind,star,lane,col,x:cellX(col),hp:stats.maxHp,...stats,cooldown:0};this.plants.push(p);return p;}
 configureLab({kind='pea',star=5,zombieType='normal'}={}){this.lab={kind,star,zombieType};this.plants=[];this.zombies=[];this.projectiles=[];this.events=[];this.time=0;this.waveTime=0;this.kills=0;this.trialClock=0;this.addPlant(kind,star,4,2);for(let lane=0;lane<RULES.lanes;lane++)this.spawn(zombieType,lane,4.4);}
 setTuning(type,values){if(!this.source.types[type])return false;const defaults=this.source.types[type],n={};for(const [key,min,max,base] of [['hp',1,100000,defaults.hp],['shield',0,100000,defaults.shield],['attackDamage',0,10000,10],['attackRate',.1,10,1],['speed',.05,6,(RULES.spawnX-RULES.defenseX)/defaults.emptyRunSeconds]]){const v=Number(values[key]??this.tuning[type]?.[key]??base);if(!Number.isFinite(v))return false;n[key]=Math.max(min,Math.min(max,v));}this.tuning[type]=n;for(const z of this.zombies.filter(z=>z.type===type)){const ratio=z.hp/z.maxHp;z.maxHp=n.hp*Math.pow(RULES.levelHp,z.level-1);z.hp=z.maxHp*ratio;const sr=z.initialShield?z.shield/z.initialShield:1;z.initialShield=n.shield;z.shield=n.shield*sr;z.speed=n.speed;z.attackDamage=n.attackDamage;z.attackRate=n.attackRate;}return true;}
 rollCard(){let r=this.rng();let star=r<.66?1:r<.9?2:r<.98?3:r<.995?4:5;const kinds=['pea','frost','bloom','nut'];return {kind:kinds[Math.floor(this.rng()*kinds.length)],star};}
 refresh(){if(this.training||['victory','defeat'].includes(this.phase))return false;if(this.coins<RULES.refreshCost)return false;this.coins-=RULES.refreshCost;this.shop=this.shop.map(()=>this.rollCard());this.emit('refresh');return true;}
 place(index,lane,col){
  if(this.training||['victory','defeat'].includes(this.phase)||lane<0||lane>=RULES.lanes||col<0||col>=RULES.cols)return {ok:false,message:'这个位置暂时不能放置'};
  const card=this.shop[index];if(!card)return {ok:false,message:'先选一张植物牌'};
  const cost=priceFor(card.star);if(this.coins<cost)return {ok:false,message:'金币不足，战斗期间每秒获得1金币'};
  const occupied=this.plants.find(p=>p.lane===lane&&p.col===col);
  if(occupied&&(occupied.kind!==card.kind||occupied.star!==card.star||occupied.star>=5))return {ok:false,message:'地块已占用；同种同星可合并，五星封顶'};
  this.coins-=cost;this.shop[index]=this.rollCard();
  let p;
  if(occupied){const other={...occupied,hp:occupied.maxHp};this.merge(occupied,other);p=occupied;}
  else{p=this.addPlant(card.kind,card.star,lane,col);this.emit('plant',{id:p.id,x:p.x,lane,kind:p.kind,star:p.star});}
  this.autoMerge(p);return {ok:true,id:p.id};
 }
 merge(p,other){const ratio=(p.hp/p.maxHp+other.hp/other.maxHp)/2;p.star++;Object.assign(p,statsFor(p.kind,p.star));p.hp=p.maxHp*ratio;p.cooldown=Math.min(p.cooldown,p.interval);p.skill=null;p.rebirthLeft=1.45;this.plants=this.plants.filter(a=>a.id!==other.id||a.id===p.id);this.emit('merge',{id:p.id,x:p.x,lane:p.lane,fromX:other.x,fromLane:other.lane,star:p.star,kind:p.kind});}
 autoMerge(p){while(p.star<5){const other=this.plants.find(a=>a.id!==p.id&&a.kind===p.kind&&a.star===p.star&&a.lane===p.lane);if(!other)break;this.merge(p,other);}}
 move(id,lane,col){if(['victory','defeat'].includes(this.phase)||!Number.isInteger(lane)||lane<0||lane>=RULES.lanes||!Number.isInteger(col)||col<0||col>=RULES.cols)return false;const p=this.plants.find(p=>p.id===id);if(!p||p.rebirthLeft>0||p.skill?.kind==='nut')return false;const q=this.plants.find(p=>p.lane===lane&&p.col===col);if(q){if(q.rebirthLeft>0||q.skill?.kind==='nut')return false;if(q.id===id)return true;if(q.kind===p.kind&&q.star===p.star&&p.star<5){this.merge(q,p);this.autoMerge(q);return true;}const old={lane:p.lane,col:p.col,x:p.x};Object.assign(q,old);}Object.assign(p,{lane,col,x:cellX(col)});this.emit('move',{id:p.id,x:p.x,lane,kind:p.kind,star:p.star});return true;}
 sell(id){if(this.phase!=='prep'||this.training)return false;const p=this.plants.find(p=>p.id===id);if(!p)return false;this.plants=this.plants.filter(a=>a.id!==id);this.coins+=Math.max(1,Math.floor(priceFor(p.star)*.5));this.emit('sell',{x:p.x,lane:p.lane,id});return true;}
 fuse(first,second){
  if(this.phase!=='prep'||this.training)return {ok:false,message:'融合只能在备战阶段进行'};
  const p=this.plants.find(x=>x.id===first),q=this.plants.find(x=>x.id===second);
  if(!p||!q||p.id===q.id||p.star!==q.star||p.star<3)return {ok:false,message:'融合需要两株同星、至少三星的配方植物'};
  const kind={'frost+pea':'rime','bloom+nut':'forge'}[[p.kind,q.kind].sort().join('+')];
  if(!kind)return {ok:false,message:'可用配方：豌豆+寒冰，或爆裂菇+坚果'};
  if(this.coins<4)return {ok:false,message:'融合需要4金币'};
  const ratio=(p.hp/p.maxHp+q.hp/q.maxHp)/2;this.coins-=4;this.plants=this.plants.filter(x=>x.id!==q.id);p.kind=kind;Object.assign(p,statsFor(kind,p.star));p.hp=p.maxHp*ratio;p.cooldown=p.interval;this.emit('merge',{id:p.id,x:p.x,lane:p.lane,fromX:q.x,fromLane:q.lane,star:p.star,kind,fusion:true});return {ok:true,id:p.id,kind};
 }
 startWave(){if(this.phase!=='prep'||this.training||this.wave>=this.source.waves.length)return false;this.wave++;this.waveTime=0;this.spawnIndex=0;this.incomeClock=0;this.warned.clear();this.phase='combat';this.emit('wave',{wave:this.wave});return true;}
 spawn(type,lane,x=RULES.spawnX){const t={...this.source.types[type],...this.tuning[type]};const grade=1;const maxHp=t.hp*RULES.gradeScales[grade-1];const z={id:this.nextId++,type,lane,x,hp:maxHp,maxHp,shield:t.shield,initialShield:t.shield,grade,level:1,born:this.time,speed:t.speed??(RULES.spawnX-RULES.defenseX)/t.emptyRunSeconds,attackDamage:t.attackDamage??10,attackRate:t.attackRate??1,biteClock:0,targetId:null,mode:'walk',slowUntil:0,frozenUntil:0,shellUsed:false,shellUntil:0,shellCapacity:0};this.zombies.push(z);this.emit('spawn',{id:z.id,x,lane,zombieType:type});return z;}
 kill(z){if(z.dead)return;z.dead=true;z.hp=0;this.kills++;this.emit('death',{id:z.id,x:z.x,lane:z.lane,zombieType:z.type});}
 fire(p,target){
  const kind=p.kind;const five=p.star===5;p.cooldown=p.interval;
  this.emit('attack',{id:p.id,x:p.x,lane:p.lane,kind,star:p.star,targetX:target.x});
  if(kind==='nut'){this.emit('slam',{x:target.x,lane:p.lane,five});if(five)areaDamage(this,target,1.4,p.damage,p.id);else directDamage(this,target,p.damage,{source:p.id});return;}
  const mode=five&&kind==='rime'?'burrow':(kind==='bloom'||kind==='forge')?'lob':'bolt';
  const shot={id:this.nextId++,source:p.id,kind,star:p.star,mode,lane:p.lane,x:p.x+.25,startX:p.x+.25,targetId:target.id,targetX:target.x,t:0,duration:mode==='burrow'?.55:Math.max(.45,Math.min(1.1,(target.x-p.x)/10)),damage:p.damage,hitIds:[]};
  this.projectiles.push(shot);this.emit('fire',{...shot});
 }
 impact(s,z){
  const center={x:z?.x??s.targetX,lane:s.lane};
  if(s.kind==='bloom'||s.kind==='forge'){areaDamage(this,center,s.star===5?1.85:1.1,s.damage,s.source);this.emit('explosion',{...center,five:s.star===5});}
  else if(s.kind==='frost'&&s.star===5){areaDamage(this,center,1.4,s.damage,s.source,{freeze:1.2});this.emit('frost',{...center,five:true});}
  else if(z?.hp>0){directDamage(this,z,s.damage,{source:s.source,front:s.mode!=='burrow'});if(s.kind==='frost'||s.kind==='rime'){z.slowUntil=this.time+2;if(s.kind==='rime'&&s.star===5)z.frozenUntil=this.time+.8;this.emit('frost',{...center,five:false});}if(s.mode==='burrow')this.emit('chomp',{...center,ice:s.kind==='rime'});}
 }
 updateProjectiles(dt){for(const s of this.projectiles){s.t+=dt;
  if(s.mode==='radial'){const ox=s.x,oz=s.z;s.x+=s.vx*dt;s.z+=s.vz*dt;const dx=s.x-ox,dz=s.z-oz,len=dx*dx+dz*dz;const hits=this.zombies.filter(z=>{if(z.hp<=0)return false;const t=Math.max(0,Math.min(1,((z.x-ox)*dx+(laneZ(z.lane)-oz)*dz)/len));return Math.hypot(z.x-ox-t*dx,laneZ(z.lane)-oz-t*dz)<.3;}).sort((a,b)=>Math.hypot(a.x-ox,laneZ(a.lane)-oz)-Math.hypot(b.x-ox,laneZ(b.lane)-oz));if(hits[0]){directDamage(this,hits[0],s.damage,{source:s.source,front:s.vx>0});s.done=true;}if(s.t>2||Math.abs(s.x)>8||Math.abs(s.z)>6)s.done=true;
  }else if(s.mode==='bolt'){
   const old=s.x;s.x+=9.5*dt;const z=this.zombies.filter(z=>z.hp>0&&z.lane===s.lane&&!s.hitIds.includes(z.id)&&z.x+.28>=old&&z.x-.28<=s.x).sort((a,b)=>a.x-b.x)[0];
   if(z){this.impact(s,z);s.hitIds.push(z.id);s.done=s.kind!=='rime'||s.hitIds.length>=2;}else if(s.x>RULES.spawnX+1)s.done=true;
  }else{const z=this.zombies.find(z=>z.id===s.targetId&&z.hp>0);if(z)s.targetX=z.x;s.x=s.startX+(s.targetX-s.startX)*Math.min(1,s.t/s.duration);
   if(s.t>=s.duration){if(s.mode==='lob'||z)this.impact(s,z);else this.emit('fizzle',{x:s.targetX,lane:s.lane});s.done=true;}
  }
 }this.projectiles=this.projectiles.filter(s=>!s.done);}
 updateZombie(z,dt){
  if(z.hp<=0)return;
  const next=Math.min(RULES.maxLevel,Math.floor((this.time-z.born)/RULES.levelEvery)+1);
  if(next>z.level){const ratio=z.hp/z.maxHp;z.level=next;z.maxHp=(this.tuning[z.type]?.hp??this.source.types[z.type].hp)*Math.pow(RULES.levelHp,next-1);z.hp=z.maxHp*ratio;this.emit('level',{id:z.id,x:z.x,lane:z.lane,level:next});}
  if(z.type==='shell'&&z.shellUntil>0&&this.time>=z.shellUntil){z.shellUntil=0;this.emit('shellClose',{id:z.id,x:z.x,lane:z.lane});}
  if(this.time<z.frozenUntil){z.mode='frozen';return;}
  const plants=this.plants.filter(p=>p.hp>0&&!(p.rebirthLeft>0)&&!(p.skill?.kind==='nut'&&p.skill.age>.65)&&p.lane===z.lane&&p.x<=z.x+.25).sort((a,b)=>b.x-a.x);
  const target=plants[0];
  if(target&&z.x-target.x<=.72){
   if(z.targetId!==target.id){z.targetId=target.id;z.biteClock=0;}
   z.mode='bite';z.biteClock+=dt*z.attackRate;
   while(z.biteClock>=1&&target.hp>0){z.biteClock-=1;const amount=z.attackDamage*Math.pow(RULES.levelDamage,z.level-1);if(!this.training)target.hp-=amount;this.emit('plantHit',{id:target.id,x:target.x,lane:target.lane,amount:Math.round(amount)});if(target.hp<=0)this.emit('plantDeath',{id:target.id,x:target.x,lane:target.lane,kind:target.kind});}
  }else{
   z.mode='walk';z.targetId=null;z.biteClock=0;
   let nextX=z.x-z.speed*Math.pow(RULES.levelSpeed,z.level-1)*(this.time<z.slowUntil?.75:1)*dt;
   if(target)nextX=Math.max(nextX,target.x+.68);
   if(z.type==='normal'){const front=this.zombies.filter(s=>s.id!==z.id&&s.type==='shield'&&s.hp>0&&s.lane===z.lane&&s.x<z.x).sort((a,b)=>b.x-a.x)[0];if(front)nextX=Math.max(nextX,Math.min(z.x,front.x+.85));}
   z.x=nextX;
  }
 }
 warnings(){if(this.training||this.phase!=='combat')return [];const counts=[...this.laneCounts],out=[];for(const s of this.source.waves[this.wave-1].spawns.slice(this.spawnIndex)){const g=LANE_IDS.indexOf(s.lane),lane=sourceLane(s.lane,counts[g]++);if(s.type==='charger'&&s.atSeconds-this.waveTime>0&&s.atSeconds-this.waveTime<=2)out.push(lane);}return out;}

 step(dt){
  if(dt<=0)return;for(const p of this.plants)p.rebirthLeft=Math.max(0,(p.rebirthLeft||0)-dt);if(this.phase!=='combat')return;
  this.time+=dt;this.waveTime+=dt;this.incomeClock+=dt;
  while(this.incomeClock>=1){this.incomeClock-=1;if(!this.training)this.coins++;}
  if(this.training){this.trialClock+=dt;if(this.trialClock>=4){this.trialClock=0;for(let lane=0;lane<RULES.lanes;lane++)if(!this.zombies.some(z=>z.hp>0&&z.lane===lane))this.spawn(this.lab.zombieType,lane,4.4);}}
  else{const spawns=this.source.waves[this.wave-1].spawns;while(this.spawnIndex<spawns.length&&spawns[this.spawnIndex].atSeconds<=this.waveTime){const s=spawns[this.spawnIndex++],group=LANE_IDS.indexOf(s.lane);this.spawn(s.type,sourceLane(s.lane,this.laneCounts[group]++));}}
  for(const p of this.plants){p.cooldown-=dt;if(p.hp<=0||p.rebirthLeft>0)continue;if(skillStep(this,p,dt))continue;if(p.cooldown>0)continue;const target=this.zombies.filter(z=>z.hp>0&&z.lane===p.lane&&z.x>=p.x-.2&&z.x-p.x<=PLANTS[p.kind].range).sort((a,b)=>a.x-b.x)[0];if(target)this.fire(p,target);}
  this.updateProjectiles(dt);
  for(const z of this.zombies)this.updateZombie(z,dt);
  this.plants=this.plants.filter(p=>p.hp>0);
  for(const z of this.zombies){if(z.hp>0&&z.x<=RULES.defenseX){z.escaped=true;if(!this.training)this.defense=Math.max(0,this.defense-1);this.emit('escape',{id:z.id,x:z.x,lane:z.lane});}}
  this.zombies=this.zombies.filter(z=>z.hp>0&&!z.escaped);
  if(!this.training&&this.defense<=0){this.phase='defeat';this.emit('defeat');return;}
  if(!this.training&&this.spawnIndex===this.source.waves[this.wave-1].spawns.length&&!this.zombies.length){const reward=RULES.waveReward+Math.floor(this.wave/2);this.coins+=reward;for(const p of this.plants)p.hp=Math.min(p.maxHp,p.hp+p.maxHp*.2);this.phase=this.wave===this.source.waves.length?'victory':'prep';this.emit('waveClear',{wave:this.wave,reward});if(this.phase==='victory')this.emit('victory');}
 }
}
