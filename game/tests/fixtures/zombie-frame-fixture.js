import {Duel,ZOMBIES} from '../../duel.js';
import {RULES} from '../../config.js';
import {clampBoardLane,footprintRadius,keepOnBoard,setCell} from '../../board-occupancy.js';

export const frameKinds=Object.keys(ZOMBIES);
export const frameLanes=[4,0,RULES.lanes-1];
export const frameDt=1/60;
export const frameEps=1e-7;

export function frameTrial(kind,star,lane){
 const battle=new Duel({ai:false,starter:false,seed:718});
 battle.configureLab({kind,star,catalog:'zombies'});
 const host=battle.demoHost;
 const radius=footprintRadius(host);
 const destination=clampBoardLane(lane,radius);
 const offset=destination-host.lane;
 if(offset){
  const moved=new Set();
  battle.waterLanes=[...new Set((battle.waterLanes??[3,4,5]).map(row=>clampBoardLane(row+offset)))];
  // Relocate the stage and its cast partners together. At a clipped edge one target per cell is enough.
  battle.units=battle.units.filter(unit=>{
   const x=unit.x;
   const ownRadius=footprintRadius(unit);
   setCell(unit,clampBoardLane(unit.lane+offset,ownRadius),unit.col);
   unit.x=x;
   keepOnBoard(unit);
   const key=unit.team+':'+unit.lane+':'+unit.col;
   if(moved.has(key)&&unit!==host)return false;
   moved.add(key);
   return true;
  });
 }
 battle.lab.resetAt=Infinity;
 battle.lab.respawnAt=Infinity;
 return {battle,host,actualLane:host.lane};
}

export const belongs=(event,host)=>event.source===host.id||event.id===host.id;
export const contactOf=(event,host)=>event.source===host.id&&event.id!==host.id&&
 (event.type==='hit'||event.type==='damageNumber')&&event.damageAmount>0&&!event.damageStatus;
export const terminalOf=(event,host)=>belongs(event,host)&&(
 /Verdict$/.test(event.type)||
 event.type==='meleeSkill'&&(/Verdict$/.test(event.cue)||event.cue==='verdict')&&event.victims?.length||
 ['jackFinale','dolphinSlam','snorkelBlast','newsClear','mireEmerge','impTear','redSunHit','foilAbsorbed','poleRain','zomboniBrake','chargeEnd'].includes(event.type)
);

export const lockTerminal=event=>event.victims?.length||/Verdict$/.test(event.type);

export function frameSchedule(kind,star,lane){
 const {battle,host,actualLane}=frameTrial(kind,star,lane);
 let start=null,terminal=null,lockedIds=[],early=[];
 const contacts=new Set(),deathFrames={};
 for(let tick=1;tick<=720;tick++){
  battle.step(frameDt);
  const events=battle.drain();
  if(start===null){
   const active=Object.entries(battle.demoHost??{}).find(([key,value])=>key.endsWith('Cast')&&value?.star===star)?.[1];
   start=active?.start??active?.started??null;
  }
  if(star===5&&!terminal){
   const locks=battle.units.filter(u=>u.kind&&u.finaleLock).map(u=>u.id);
   if(locks.length>lockedIds.length)lockedIds=locks;
  }
  if(events.some(event=>contactOf(event,host)))contacts.add(tick);
  const finish=star===5&&events.find(event=>terminalOf(event,host)&&(!terminal||!terminal.locked&&lockTerminal(event)));
  if(finish)terminal={tick,type:finish.type,cue:finish.cue,at:finish.at,locked:Boolean(lockTerminal(finish)),
   targets:(finish.victims??finish.targets??[]).map(u=>u.id)};
  for(const e of events)if(e.type==='plantDeath'){
   deathFrames[e.id]=tick;
   if(lockedIds.includes(e.id)&&!terminal)early.push(e.id);
  }
  if(tick*frameDt>=Math.max(10,(start??0)+9)&&contacts.size)break;
 }
 return {kind,star,lane,actualLane,start,terminal,contacts:[...contacts],lockedIds,deathFrames,early};
}
