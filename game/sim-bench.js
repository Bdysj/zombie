// Headless simulation benchmark + determinism fingerprint.
//   node game/sim-bench.js perf [units...]      -> per-tick sim time with N units (card clash + auto-chess)
//   node game/sim-bench.js fingerprint [out]    -> deterministic outcome digest of full AI-vs-AI matches
// The fingerprint must stay byte-identical across performance refactors (same seeds -> same results).
import {performance} from 'node:perf_hooks';
import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Duel} from './duel.js';
import {ARCHETYPE_DECKS,CARD_CLASH_CONFIG,getCardMeta} from './card-clash.js';
import {spawnArmy} from './sim-scenario.js';

const round=v=>typeof v==='number'?Math.round(v*1e6)/1e6:v;

function unitDigest(units){
  return units.map(u=>[u.id,u.team,u.kind??u.type,u.star,round(u.hp),round(u.x),round(u.lane),round(u.mp??0)].join(':')).join('|');
}

export function clashMatch(seed){
  const pd=ARCHETYPE_DECKS.plants[seed%4].id,zd=ARCHETYPE_DECKS.zombies[(seed+Math.floor(seed/4))%4].id;
  const b=new Duel({team:'plants',cardClash:true,ai:true,seed,decks:{plants:pd,zombies:zd}});
  b.autoPilot=['plants'];
  b.confirmMulligan('plants');
  let n=0,events=0;const hash=createHash('sha1');
  while(b.phase!=='finished'&&n<(CARD_CLASH_CONFIG.totalMaxDuration+5)*15){
    b.step(1/15);
    const ev=b.drain();events+=ev.length;
    if(n%15===0)hash.update(unitDigest(b.units));
    for(const e of ev)hash.update(e.type);
    n++;
  }
  return {seed,winner:b.winner,time:round(b.time),crowns:{...b.crowns},kills:b.kills,nextId:b.nextId,events,state:hash.digest('hex')};
}

export function clashScenario(n,seed=11){
  const b=new Duel({team:'plants',cardClash:true,ai:false,seed});
  b.confirmMulligan('plants');b.confirmMulligan('zombies');
  b.step(1/60);b.drain();
  spawnArmy(b,n,{tough:40});
  return b;
}

export function autoScenario(n,seed=11){
  const b=new Duel({team:'plants',autoChess:true,ai:false,seed,starter:false});
  spawnArmy(b,n,{tough:40});
  b.setReady('plants');b.setReady('zombies');
  // beginAutoCombat refills hp from maxHp; keep the tough copies
  return b;
}

export function timeTicks(b,ticks,dt=1/60){
  const samples=[];
  const cpu0=process.cpuUsage();
  for(let i=0;i<ticks;i++){
    const t0=performance.now();
    b.step(dt);
    samples.push(performance.now()-t0);
    b.drain();
  }
  const cpu=process.cpuUsage(cpu0);
  const cpuMs=(cpu.user+cpu.system)/1000/ticks;
  samples.sort((a,c)=>a-c);
  const mean=samples.reduce((s,v)=>s+v,0)/samples.length;
  return {cpuMs,mean,p50:samples[Math.floor(samples.length*.5)],p95:samples[Math.floor(samples.length*.95)],max:samples.at(-1),alive:b.units.length};
}

export function timeSnapshots(b,count=300){
  const t0=performance.now();
  for(let i=0;i<count;i++)b.snapshot('plants');
  return (performance.now()-t0)/count;
}

function perf(sizes){
  const rows=[];
  for(const n of sizes){
    for(const [name,make] of [['clash',clashScenario],['auto',autoScenario]]){
      // warmup
      timeTicks(make(n),120);
      const b=make(n);
      const r=timeTicks(b,600);
      const snap=timeSnapshots(b);
      rows.push({mode:name,units:n,...Object.fromEntries(Object.entries(r).map(([k,v])=>[k,typeof v==='number'?Number(v.toFixed(3)):v])),snapshotMs:Number(snap.toFixed(4))});
    }
  }
  console.table(rows);
  return rows;
}

function autoFingerprint(seed,n){
  const b=new Duel({team:'plants',autoChess:true,ai:false,seed,starter:false});
  spawnArmy(b,n);
  b.setReady('plants');b.setReady('zombies');
  const hash=createHash('sha1');let events=0;
  for(let i=0;i<35*30;i++){
    b.step(1/30);const ev=b.drain();events+=ev.length;
    for(const e of ev)hash.update(e.type);
    if(i%10===0)hash.update(unitDigest(b.units));
    if(b.phase!=='combat')break;
  }
  return {seed,n,phase:b.phase,last:b.lastRoundResult,events,state:hash.digest('hex')};
}

function clashArmyFingerprint(seed,n){
  const b=new Duel({team:'plants',cardClash:true,ai:false,seed});
  b.confirmMulligan('plants');b.confirmMulligan('zombies');
  b.step(1/60);b.drain();
  spawnArmy(b,n);
  const hash=createHash('sha1');let events=0;
  for(let i=0;i<40*30;i++){
    b.step(1/30);const ev=b.drain();events+=ev.length;
    for(const e of ev)hash.update(e.type);
    if(i%10===0)hash.update(unitDigest(b.units));
  }
  return {seed,n,crowns:{...b.crowns},events,state:hash.digest('hex')};
}

function fingerprint(out){
  const result={clash:[],auto:[],army:[]};
  for(let seed=1;seed<=12;seed++)result.clash.push(clashMatch(seed));
  for(const [seed,n] of [[3,10],[5,20],[7,40]])result.auto.push(autoFingerprint(seed,n));
  for(const [seed,n] of [[4,20],[6,32]])result.army.push(clashArmyFingerprint(seed,n));
  const json=JSON.stringify(result,null,1);
  if(out)writeFileSync(out,json);
  console.log(createHash('sha1').update(json).digest('hex'));
  return result;
}

const [,,cmd,...rest]=process.argv;
if(cmd==='perf')perf(rest.length?rest.map(Number):[10,20,40]);
else if(cmd==='fingerprint')fingerprint(rest[0]);
