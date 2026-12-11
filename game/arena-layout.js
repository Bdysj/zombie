import {RULES,cellX,laneZ} from './config.js';

export const BOARD_MID_X=(cellX(0)+cellX(RULES.cols-1))/2;
export const ARENA_HALF_WIDTH=6.2;
export const ARENA_HALF_DEPTH=laneZ(RULES.lanes-1)+RULES.laneGap*.49;
export const ARENA_CORNER=1.15;
export const ARENA_FLOOR=.083;
export const BOARD_MIN_X=BOARD_MID_X-ARENA_HALF_WIDTH;
export const BOARD_MAX_X=BOARD_MID_X+ARENA_HALF_WIDTH;
export const BOARD_MIN_Z=-ARENA_HALF_DEPTH;
export const BOARD_MAX_Z=ARENA_HALF_DEPTH;

export const ROOM_ARENA=Object.freeze({halfWidth:ARENA_HALF_WIDTH,halfDepth:ARENA_HALF_DEPTH,corner:ARENA_CORNER});
export const SOLO_ARENA=Object.freeze({halfWidth:7.6,halfDepth:6.15,corner:1.35});

export function soloFormationCenter(team,playerTeam){
  return {
    x:BOARD_MID_X+(team==='plants'?-4.05:4.05),
    z:team===playerTeam?2.9:-2.9,
  };
}

export function inArena(x,z,inset=0,arena=ROOM_ARENA){
  if(!Number.isFinite(x)||!Number.isFinite(z))return false;
  const {halfWidth,halfDepth,corner}=arena;
  const cornerX=halfWidth-corner,cornerZ=halfDepth-corner;
  const dx=Math.abs(x-BOARD_MID_X);
  const dz=Math.abs(z);
  return dx<=halfWidth-inset+1e-8&&dz<=halfDepth-inset+1e-8&&
    (dx<=cornerX||dz<=cornerZ||Math.hypot(dx-cornerX,dz-cornerZ)<=corner-inset+1e-8);
}

export function clampArenaPoint(x,z,inset=0,arena=ROOM_ARENA){
  const {halfWidth,halfDepth,corner}=arena;
  const cornerX=halfWidth-corner,cornerZ=halfDepth-corner;
  const dx=x-BOARD_MID_X;
  let ax=Math.min(halfWidth-inset,Math.abs(dx));
  let az=Math.min(halfDepth-inset,Math.abs(z));
  if(ax>cornerX&&az>cornerZ){
    const distance=Math.hypot(ax-cornerX,az-cornerZ);
    const factor=Math.min(1,(corner-inset)/distance);
    ax=cornerX+(ax-cornerX)*factor;
    az=cornerZ+(az-cornerZ)*factor;
  }
  return {x:BOARD_MID_X+Math.sign(dx)*ax,z:Math.sign(z)*az};
}
