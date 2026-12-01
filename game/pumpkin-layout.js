import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';

export const QUALITY={
 full:{particles:2100,burst:35,bats:244,drift:140,detail:1},
 light:{particles:1120,burst:20,bats:148,drift:81,detail:.72},
 still:{particles:500,burst:8,bats:76,drift:34,detail:.52}
};
export const TAU=Math.PI*2,GROUND=.105;
export const bounds={left:cellX(0)-.7,right:cellX(RULES.cols-1)+.7,depth:laneZ(RULES.lanes-1)+.54};
export const center=(bounds.left+bounds.right)/2;
export const xyz=(x,y,z)=>new T.Vector3(x,y,z);
export const lerp=T.MathUtils.lerp;
export const clip=t=>Math.min(1,Math.max(0,t));
export const ease=t=>{const k=clip(t);return k*k*(3-2*k);};
export const grow=(t,a,b)=>ease((t-a)/(b-a));
export const pulse=(t,a,b,c)=>grow(t,a,b)*(1-grow(t,b,c));
export const polar=(x,y,z,r,a)=>xyz(x+Math.cos(a)*r,y,z+Math.sin(a)*r);
