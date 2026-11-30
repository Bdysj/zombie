import {cellX} from './config.js';
import {clampBoardLane,clampBoardX,columnAt,footprintRadius,freeBoardCell,neighboringCells,rearLanding,setCell} from './board-occupancy.js';
import {EFFECTS} from './statuses.js';

export function startKnock(battle, caster, target, landing, {
  kind, stun = 0, duration = .45, airborne = true, rearOf, keepExactLanding=false
}){
  if(target.finaleLock||target.mireCast||target.mireSink?.full)return;
  const radius=footprintRadius(target);
  const toX=clampBoardX(landing.x??cellX(landing.col),radius),toLane=clampBoardLane(landing.lane,radius);
  target.knockFlight = {
    kind, airborne, source: caster.id, started: battle.time, until: battle.time + duration,
    fromX: target.x, fromLane: target.lane, toX, toLane, stun,
    ...(rearOf?{rearOf}:{}),...(keepExactLanding?{keepExactLanding}:{})
  };
  battle.emit(kind + 'Launch', {id: target.id, source: caster.id, x: target.x, lane: target.lane,
    toLane, toCol: columnAt(toX), airborne, duration});
}

export function tickKnockFlight(battle, unit, alternateLanding){
  const flight=unit.knockFlight;
  if(!flight||unit.hp<=0)return;
  const progress=Math.min(1,(battle.time-flight.started)/(flight.until-flight.started));
  unit.x=flight.fromX+(flight.toX-flight.fromX)*progress;
  unit.lane=flight.fromLane+(flight.toLane-flight.fromLane)*progress;
  unit.col=columnAt(unit.x);
  if(battle.time+1e-8<flight.until)return;
  setCell(unit,flight.toLane,columnAt(flight.toX));
  unit.x=flight.toX;
  if(!flight.keepExactLanding&&battle.placementBlockers(unit,unit.lane,unit.col).length){
    const origin={lane:Math.round(flight.fromLane),col:columnAt(flight.fromX)};
    const rear=flight.rearOf&&rearLanding(battle,unit,flight.rearOf);
    const landing=flight.kind==='charge'?alternateLanding(battle,unit):
      rear??[origin,...neighboringCells(origin)].find(cell=>freeBoardCell(battle,unit,cell))??origin;
    setCell(unit,landing.lane,landing.col);
  }
  delete unit.knockFlight;
  battle.emit(flight.kind+'Land',{id:unit.id,source:flight.source,x:unit.x,lane:unit.lane,airborne:flight.airborne});
  if(flight.stun)battle.applyStatus(unit,EFFECTS.stun(flight.stun,{source:flight.source}));
}
