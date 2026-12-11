// Browser-safe benchmark scenario helpers (used by game/sim-bench.js in node and by the
// in-browser perf probe: `(await import('./game/sim-scenario.js')).spawnArmy(__garden.battle,40)`).
import {ZOMBIES} from './duel.js';
import {PLANTS} from './config.js';
import {setUnitWorldPos,laneToZ,lockSkillTimers,unitMaxMp,zToLane} from './autochess.js';
import {columnAt} from './board-occupancy.js';
import {syncPlantLayers} from './plant-layers.js';
import {BOARD_MID_X} from './arena-layout.js';

const PLANT_POOL=['pea','classic-repeater','nut','classic-sunflower','frost','classic-cabbage-pult','classic-gatling-pea','classic-threepeater','classic-cactus','classic-melon-pult','classic-tallnut','classic-kernel-pult'];
const ZOMBIE_POOL=['normal','shield','classic-conehead','classic-buckethead','charger','shell','classic-pole-vaulting','classic-newspaper','classic-football','classic-imp','normal','shield'];

function pick(pool,i,known){
  for(let k=0;k<pool.length;k++){const key=pool[(i+k)%pool.length];if(known(key))return key;}
  return pool[0];
}

// Spawn N units (half per team) spread over the board, mirroring card-clash deploy setup.
export function spawnArmy(b,n,{tough=1}={}){
  const per=Math.floor(n/2);
  for(const team of ['plants','zombies']){
    for(let i=0;i<per;i++){
      const pool=team==='plants'?PLANT_POOL:ZOMBIE_POOL;
      const key=pick(pool,i,k=>Object.hasOwn(team==='plants'?PLANTS:ZOMBIES,k));
      const lane=(i*2+(team==='plants'?0:1))%9;
      const depth=Math.floor(i/9);
      const x=team==='plants'?BOARD_MID_X-1.2-depth*1.15-(i%3)*.3:BOARD_MID_X+1.2+depth*1.15+(i%3)*.3;
      const z=laneToZ(lane);
      let u;
      try{u=b.addUnit(team,key,1+(i%3),zToLane(z),columnAt(x));}
      catch{u=b.addUnit(team,team==='plants'?'pea':'normal',1,zToLane(z),columnAt(x));}
      setUnitWorldPos(u,x,z,b.arena);
      u.z=z;u.maxMp=unitMaxMp(u);u.mp=0;lockSkillTimers(u);
      if(u.kind)u.terrainSupported=true;
      u.maxHp*=tough;u.hp=u.maxHp;
    }
  }
  syncPlantLayers(b);
}

