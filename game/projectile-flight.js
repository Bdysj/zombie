import {laneZ} from './config.js';

const directModes=new Set(['bolt','autoBolt','repeaterBolt','radial','cactusSpike']);
export const isLob=shot=>shot.mode==='lob'||shot.mode==='almanacArc';
export const isOrdinaryProjectile=shot=>(directModes.has(shot.mode)||isLob(shot)&&shot.normalAttack)&&
  !shot.altitude&&!shot.lifted&&!shot.attack?.airborne&&
  (shot.mode!=='cactusSpike'||shot.star<=2)&&(shot.mode!=='radial'||!shot.star);

export function reportProjectileContact(b,shot,{x=shot.x,lane=shot.lane,surface='body'}={}){
  if(shot.kind!=='pea'||shot.missed)return;
  b.emit('projectileContact',{id:shot.id,kind:shot.kind,mode:shot.mode,x,lane,surface,
    ...(shot.offense&&{castId:shot.castId,star:shot.star,source:shot.source,beat:shot.beat})});
}

export function projectileDelta(shot,dt){
  if(isLob(shot)){
    const aim=shot.startX+(shot.targetX-shot.startX)*Math.min(1,(shot.t+dt)/shot.duration);
    return [aim-shot.x,0];
  }
  if(shot.mode==='repeaterBolt'){
    const dx=shot.targetX-shot.startX,dz=laneZ(shot.targetLane)-laneZ(shot.startLane);
    const k=9.5*dt/Math.max(.01,Math.hypot(dx,dz));
    return [dx*k,dz*k];
  }
  return [(shot.vx??shot.direction*(shot.speed??9.5))*dt,(shot.vz??0)*dt];
}
