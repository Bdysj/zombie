import {RULES, cellX, laneZ} from './config.js';

export const footprintRadius = unit => unit.type === 'charger' && unit.star === 5 ? 1 : 0;
export const columnAt = x => Math.max(0, Math.min(RULES.cols - 1, Math.round((x - RULES.firstX) / RULES.cell)));
export const clampBoardX = (x, radius = 0) => Math.max(cellX(radius), Math.min(cellX(RULES.cols - 1 - radius), x));
export const clampBoardLane = (lane, radius = 0) => Math.max(radius, Math.min(RULES.lanes - 1 - radius, lane));
export const clampBoardZ = (z, radius = 0) => Math.max(laneZ(radius), Math.min(laneZ(RULES.lanes - 1 - radius), z));
// Auto-battle picks skill targets by straight-line distance, while native skills still use
// lane/column geometry. While a released skill runs, its caster and chosen target count as
// touching, so native target checks accept the target the auto-battle layer already picked.
let autoContact = null;
export function withAutoContact(caster, target, run) {
  if (!caster || !target) return run();
  const previous = autoContact;
  autoContact = {
    caster, target,
    lanes: [caster.lane, caster.autoContactLane ?? caster.lane],
    xs: [caster.x, caster.autoContactX ?? caster.x],
  };
  try { return run(); } finally { autoContact = previous; }
}
const matches = (value, list) => list.some(item => Math.abs(value - item) < 1e-6);
function standsInFor(unit, caster, key, values) {
  if (unit === caster || unit?.id === caster.id || unit?.source === caster.id) return true;
  // Other live units never stand in; plain position records ({lane, x}) on the caster's spot do.
  return unit?.hp === undefined && unit?.team === undefined && matches(unit?.[key], values);
}
// Skills often measure from a copy of the caster ({lane, x} snapshots or cast records), so
// anything sitting exactly on the caster's lane or x stands in for the caster.
function touchingLane(unit, lane) {
  if (!autoContact) return false;
  const {caster, target, lanes} = autoContact;
  if (unit === target) return matches(lane, lanes);
  return Math.abs(lane - target.lane) < 1e-6 && standsInFor(unit, caster, 'lane', lanes);
}
function touchingX(unit, x) {
  if (!autoContact) return false;
  const {caster, target, xs} = autoContact;
  if (unit === target) return matches(x, xs);
  return Math.abs(x - target.x) < 1e-6 && standsInFor(unit, caster, 'x', xs);
}

export const laneDistance = (unit, lane) => touchingLane(unit, lane) ? 0 : Math.max(0, Math.abs(lane - unit.lane) - footprintRadius(unit));
export const laneGap = (a, b) => Math.max(0, laneDistance(a, b.lane) - footprintRadius(b));
export const xDistance = (unit, x) => touchingX(unit, x) ? 0 : Math.max(0, Math.abs(unit.x - x) - footprintRadius(unit) * RULES.cell);
export const xGap = (a, b) => Math.max(0, xDistance(a, b.x) - footprintRadius(b) * RULES.cell);

export function aimVector(from,to){
  const x=to.x-from.x,z=laneZ(to.lane)-laneZ(from.lane);
  const length=Math.hypot(x,z);
  return length>1e-8?{x:x/length,z:z/length}:{x:from.direction,z:0};
}

export function aimOffset(from,target,aim){
  const x=target.x-from.x,z=laneZ(target.lane)-laneZ(from.lane);
  return {ahead:x*aim.x+z*aim.z,side:z*aim.x-x*aim.z};
}

export function radialContactDistance(unit,fromX,fromZ,dx,dz,width=.3){
  const radius=footprintRadius(unit),lengthSq=dx*dx+dz*dz;
  let nearest=Infinity;
  for(let row=-radius;row<=radius;row++){
    const z=laneZ(unit.lane+row)-fromZ;
    for(let col=-radius;col<=radius;col++){
      const x=unit.x+col*RULES.cell-fromX;
      const t=lengthSq?Math.max(0,Math.min(1,(x*dx+z*dz)/lengthSq)):0;
      if(Math.hypot(x-t*dx,z-t*dz)<width)nearest=Math.min(nearest,Math.hypot(x,z));
    }
  }
  return nearest;
}

export function footprint(unit, lane = Math.round(unit.lane), col = columnAt(unit.x)) {
  const radius = footprintRadius(unit);
  const cells = [];
  for (let row = lane - radius; row <= lane + radius; row++) {
    for (let column = col - radius; column <= col + radius; column++) {
      cells.push({lane: row, col: column});
    }
  }
  return cells;
}

export function coversCell(unit, {lane, col}) {
  const radius = footprintRadius(unit);
  return Math.abs(Math.round(unit.lane) - lane) <= radius && Math.abs(columnAt(unit.x) - col) <= radius;
}

export function blocksCell(unit, cell) {
  const leap=unit.dolphinCast;
  if(leap?.landing&&leap.lane===cell.lane&&(leap.landing.col===cell.col||columnAt(leap.x)===cell.col))return true;
  if(unit.impAction?.ground){
    const {lane,col}=unit.impAction.ground;
    return lane===cell.lane&&col===cell.col;
  }
  const flight = unit.knockFlight;
  return flight
    ? coversCell({...unit, lane: flight.toLane, x: flight.toX}, cell)
    : coversCell(unit, cell);
}

export function setCell(unit, lane, col) {
  const radius=footprintRadius(unit),x=clampBoardX(cellX(col),radius);
  Object.assign(unit, {lane:clampBoardLane(lane,radius), col:columnAt(x), x});
}

export function keepOnBoard(unit) {
  const radius=footprintRadius(unit),x=clampBoardX(unit.x,radius);
  if(x!==unit.x){
    unit.x=x;
    unit.col=columnAt(x);
  }
  unit.lane=clampBoardLane(unit.lane,radius);
}

export function freeBoardCell(battle,unit,{lane,col}){
  const radius=footprintRadius(unit);
  return lane>=radius&&lane<RULES.lanes-radius&&col>=radius&&col<RULES.cols-radius&&
    !battle.placementBlockers(unit,lane,col).length;
}

export function neighboringCells({lane,col}){
  return [{lane,col:col-1},{lane,col:col+1},{lane:lane-1,col},{lane:lane+1,col}];
}

export function rearLanding(battle,unit,{lane,col,direction,radius}){
  const extent=footprintRadius(unit);
  const lanes=Array.from({length:RULES.lanes},(_,row)=>row).sort((a,b)=>Math.abs(a-lane)-Math.abs(b-lane));
  for(let rear=col-direction*(radius+extent+1);rear>=extent&&rear<RULES.cols-extent;rear-=direction){
    for(const row of lanes){
      const cell={lane:row,col:rear};
      if(freeBoardCell(battle,unit,cell))return cell;
    }
  }
}
