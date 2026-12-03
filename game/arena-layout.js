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

const cornerX=ARENA_HALF_WIDTH-ARENA_CORNER;
const cornerZ=ARENA_HALF_DEPTH-ARENA_CORNER;

export function inArena(x,z,inset=0){
  if(!Number.isFinite(x)||!Number.isFinite(z))return false;
  const dx=Math.abs(x-BOARD_MID_X);
  const dz=Math.abs(z);
  return dx<=ARENA_HALF_WIDTH-inset+1e-8&&dz<=ARENA_HALF_DEPTH-inset+1e-8&&
    (dx<=cornerX||dz<=cornerZ||Math.hypot(dx-cornerX,dz-cornerZ)<=ARENA_CORNER-inset+1e-8);
}

export function clampArenaPoint(x,z,inset=0){
  const dx=x-BOARD_MID_X;
  let ax=Math.min(ARENA_HALF_WIDTH-inset,Math.abs(dx));
  let az=Math.min(ARENA_HALF_DEPTH-inset,Math.abs(z));
  if(ax>cornerX&&az>cornerZ){
    const distance=Math.hypot(ax-cornerX,az-cornerZ);
    const factor=Math.min(1,(ARENA_CORNER-inset)/distance);
    ax=cornerX+(ax-cornerX)*factor;
    az=cornerZ+(az-cornerZ)*factor;
  }
  return {x:BOARD_MID_X+Math.sign(dx)*ax,z:Math.sign(z)*az};
}
