import {RULES,laneZ} from './config.js';
import {radialContactDistance} from './board-occupancy.js';

export const SPLIT_PEA='classic-split-pea';
export const PUFF_SHROOM='classic-puff-shroom';
export const SEA_SHROOM='classic-sea-shroom';
export const STARFRUIT='classic-starfruit';
export const CHOMPER='classic-chomper';
export const GLOOM_SHROOM='classic-gloom-shroom';
export const SKILL_PLANTS=[SPLIT_PEA,PUFF_SHROOM,SEA_SHROOM,STARFRUIT,CHOMPER,GLOOM_SHROOM];
export const EPS=1e-8;
export const cellDistance=(x,lane,target)=>Math.hypot((x-target.x)/RULES.cell,lane-target.lane);

export function launchPlantSkill(b,cast,kind,style,options){
  const {x,lane,direction,source,team,attack,star}=cast;
  const shot={id:b.nextId++,mode:'plantSkill',kind,style,source,team,attack,star,direction,
    x,z:laneZ(lane),startX:x,startLane:lane,t:0,lastAt:b.time,hitIds:[],...options};
  shot.startX=shot.x;
  shot.startZ=shot.z;
  b.projectiles.push(shot);
  return shot;
}

export function eligibleShots(b,shot){
  return b.targets(shot.attack).filter(u=>!u.invulnerable&&(!u.dolphinSubmerged||shot.attack.airborne)&&
    (!u.reserveSubmerged||!b.canMove(u)));
}

export function shotContacts(shot,targets,x,z,width){
  return targets.filter(u=>!shot.hitIds?.includes(u.id))
    .map(u=>({u,distance:radialContactDistance(u,x,z,shot.x-x,shot.z-z,width)}))
    .filter(hit=>Number.isFinite(hit.distance))
    .sort((a,c)=>a.distance-c.distance||a.u.id-c.u.id).map(hit=>hit.u);
}

export function skillStrike(b,origin,target,amount,options={}){
  const source=b.units.find(u=>u.id===origin.source&&u.hp>0);
  if(source)b.strike(source,target,amount,options);
  else b.hit(target,amount,{...options,source:origin.source,sourceTeam:origin.team});
}

export function trackShot(shot,targets,elapsed){
  let target=targets.find(unit=>unit.id===shot.target);
  if(!target&&shot.lockTarget){shot.done=true;return;}
  if(!target){
    target=targets.slice().sort((a,b)=>Math.hypot(a.x-shot.x,laneZ(a.lane)-shot.z)-
      Math.hypot(b.x-shot.x,laneZ(b.lane)-shot.z)||a.id-b.id)[0];
    shot.target=target?.id;
  }
  if(!target){shot.done=true;return;}
  const x=target.x-shot.x,z=laneZ(target.lane)-shot.z,d=Math.hypot(x,z);
  const p=d>EPS?Math.min(1,elapsed*shot.speed/d):0;
  shot.x+=p*x;
  shot.z+=p*z;
}
