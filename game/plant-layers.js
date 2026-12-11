import {columnAt,coversCell,footprint} from './board-occupancy.js';

export const FLOWER_POT='classic-flower-pot',PLANTERN='classic-plantern',LILY_PAD='classic-lily-pad',ARMOR_PLANT='classic-pumpkin';
export const PLANT_SLOTS=Object.freeze({base:'底座',main:'主体',support:'辅助',armor:'护甲'});
export const POT_HEALTH=[.10,.15,.25,.35,.50];
export const PLANT_MOUNTS={
  base:{potFront:.42,bar:-.39},
  main:{potHeight:.33,lilyHeight:.12},
  support:{x:.53,z:-.29,y:.12,scale:.72,bar:.33},
  armor:{z:.34,baseLift:.74,bar:-.29}
};

const aquatic=new Set(['classic-sea-shroom','classic-tangle-kelp','classic-cattail']);
const baseFor={water:LILY_PAD,roof:FLOWER_POT};

export function plantSlot(unit){
  if(!unit?.kind)return null;
  if(unit.kind===FLOWER_POT||unit.kind===LILY_PAD)return 'base';
  if(unit.kind===PLANTERN)return 'support';
  if(unit.kind===ARMOR_PLANT)return 'armor';
  return 'main';
}

export function sharesPlantCell(a,b){
  const one=plantSlot(a),two=plantSlot(b);
  return a.team===b.team&&one&&two&&one!==two;
}

export function plantSlots(b,lane,col,team='plants'){
  const slots={base:null,main:null,support:null,armor:null};
  const cell={lane,col};
  for(const u of b.units){
    if(u.team!==team||u.hp<=0||u.jackRetreat||u.knockFlight||Math.abs(u.lane-Math.round(u.lane))>1e-8)continue;
    const slot=plantSlot(u);
    if(slot&&!slots[slot]&&coversCell(u,cell))slots[slot]=u;
  }
  return slots;
}

export function baseUnder(b,u){
  if(plantSlot(u)!=='main'||u.knockFlight||u.jackRetreat)return null;
  return footprint(u).map(cell=>plantSlots(b,cell.lane,cell.col,u.team).base)
    .filter(base=>base?.kind===FLOWER_POT||base?.kind===LILY_PAD)
    .sort((a,c)=>Number(c.kind===FLOWER_POT)-Number(a.kind===FLOWER_POT)||c.star-a.star||a.id-c.id)[0]??null;
}

function groundType(b,lane,col){
  return b.plantTerrain?.[lane]?.[col]??(b.waterLanes?.includes(lane)?'water':'land');
}

export function missingBase(b,u,lane,col,excluded){
  const slot=plantSlot(u);
  if(!slot)return false;
  return footprint(u,lane,col).some(cell=>{
    const tile=groundType(b,cell.lane,cell.col),base=baseFor[tile];
    if(!base)return false;
    if(slot==='base')return u.kind!==base;
    if(tile==='water'&&aquatic.has(u.kind))return false;
    const present=plantSlots(b,cell.lane,cell.col,u.team).base;
    return present?.kind!==base||present===excluded;
  });
}

export function plantLayerLabel(u){return PLANT_SLOTS[plantSlot(u)]??'';}

// Teams that field any base-slot plant (flower pot / lily pad). Without one, baseUnder() is
// always null, so the per-plant O(n) cell scans can be skipped.
function baseTeams(b){
  const teams=new Set();
  for(const u of b.units)if(u.kind===FLOWER_POT||u.kind===LILY_PAD)teams.add(u.team);
  return teams;
}

export function syncPlantLayers(b){
  const clock=b.garlicTime??b.time;
  let bases=null;
  for(const u of b.units){
    const slot=plantSlot(u);
    if(!slot||u.hp<=0||u.jackRetreat)continue;
    if(slot==='main'){
      bases??=baseTeams(b);
      const base=bases.has(u.team)?baseUnder(b,u):null,bonus=base?.kind===FLOWER_POT?POT_HEALTH[base.star-1]:0;
      if(bonus!==(u.potHealthBonus??0)){
        const ratio=u.hp/u.maxHp,unbuffed=u.maxHp/(1+(u.potHealthBonus??0));
        u.potHealthBonus=bonus;
        u.maxHp=unbuffed*(1+bonus);
        u.hp=Math.min(u.maxHp,ratio*u.maxHp);
      }
    }
    if(slot==='base'||u.knockFlight||!missingBase(b,u,Math.round(u.lane),columnAt(u.x))){
      if(slot!=='base'&&footprint(u).some(cell=>baseFor[groundType(b,cell.lane,cell.col)]))u.terrainSupported=true;
      delete u.supportLostAt;
      continue;
    }
    if(!u.terrainSupported)continue;
    if(u.supportLostAt===undefined){
      u.supportLostAt=clock+1;
      b.emit('plantSupportLost',{id:u.id,x:u.x,lane:u.lane,until:b.time+1});
    }else if(clock+1e-8>=u.supportLostAt){
      b.hit(u,u.hp,{source:u.id,execute:true,vanished:true,feedback:'supportCollapse'});
      bases=null;
    }
  }
}
