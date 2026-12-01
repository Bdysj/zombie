import {RULES,laneZ} from './config.js';
import {POGO_STARS,POGO_NORMAL_HEIGHT,POGO_VERDICT} from './pogo-skill.js';

export const TAU=Math.PI*2;
export const mix=(a,b,t)=>a+(b-a)*t;
export const part=(t,a,b)=>Math.max(0,Math.min(1,(t-a)/(b-a)));
export const ease=(t,a,b)=>{const p=part(t,a,b);return p*p*(3-2*p);};
export const envelope=(t,a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d));
const EPS=.0001;
const travel=(out,x,y,z,roll=0,spring=1,bend=0)=>{
 out.x=x;out.y=y;out.z=z;out.roll=roll;out.spring=spring;out.bend=bend;
 return out;
};
export const elastic=(t,frequency=24,damping=7)=>Math.exp(-damping*Math.max(0,t))*Math.sin(frequency*Math.max(0,t));

export function pogoMotion(c,t,out){
 const spec=POGO_STARS[c.star-1],h=POGO_NORMAL_HEIGHT*spec.height,z=laneZ(c.lane);
 if(c.star<=2){
  for(const [i,[launch,hit,factor,laps]] of spec.jumps.entries()){
   const start=i?c.landings[i-1]:c,end=c.landings[i];
   const from=i?spec.jumps[i-1][1]:0;
   const a=part(t,launch,hit);
   if(t<=hit+EPS){
    const windup=envelope(t,from,launch-.015,launch,launch+.035);
    const launchStretch=envelope(t,launch,launch+.036,launch+.070,launch+.17);
    return travel(out,mix(start.x,end.x,a),4*a*(1-a)*h*factor,laneZ(end.lane),
     a*laps*TAU+c.direction*Math.sin(Math.PI*a)*.25,1-.70*windup+.43*launchStretch,c.direction*(windup*.10-launchStretch*.22));
   }
  }
  const land=c.landings.at(-1),hit=spec.hits.at(-1)[0],r=ease(t,hit,spec.duration);
  const bump=ease(t,hit,hit+.037)*(1-ease(t,hit+.04,spec.duration));
  return travel(out,mix(land.x,c.x,r),Math.sin(r*Math.PI)*.23,laneZ(land.lane),
   c.direction*.14*elastic(t-hit,29,6),1-.64*bump+.39*elastic(t-hit-.055,31,7),.27*elastic(t-hit,28,8));
 }
 if(c.star===3){
  const a=part(t,.22,.89),trace=Math.sin(Math.PI*a),spin=a*TAU*2;
  const settle=envelope(t,2.01,2.34,2.45,2.67),push=envelope(t,.01,.19,.22,.32);
  return travel(out,c.x+c.direction*trace*.66+settle*.29,4*a*(1-a)*h+settle*h*.59,z+trace*.39,
   spin+settle*.3,1-.70*push+trace*.32-.50*envelope(t,.86,.92,1.0,1.07),trace*.25);
 }
 if(c.star===4){
  const a=part(t,.74,1.43),entry=Math.sin(a*Math.PI),roam=envelope(t,1.22,1.60,3.45,3.74);
  const pre=envelope(t,.03,.71,.77,.88),apex=envelope(t,3.48,3.78,3.8,4.14);
  return travel(out,mix(c.x,Math.sin(t*9)*2.57,roam)+c.direction*entry*.73,mix(0,1.8+Math.sin(t*20)*.77,roam)+h*(4*a*(1-a)+apex*.54),
   z+roam*Math.sin(t*8)*1.4, a*TAU+roam*Math.sin(t*14)*.71+TAU*part(t,3.55,4.13),1-.70*pre+.43*entry,.28*roam*Math.sin(t*15));
 }
 const first=part(t,.87,1.52),pull=ease(t,1.40,2.18),release=part(t,6.0,POGO_VERDICT);
 if(t<7){
  const clock=Math.min(t,5.7),draw=ease(t,4.90,5.70),invert=envelope(t,3.8,4.18,4.39,5.14);
  const early=envelope(t,0,.29,.81,.98)*(.74+.24*Math.sin(t*33));
  const lastDrop=ease(t,6.29,6.87);
  const x=mix(c.x,c.x*.77+Math.sin(clock*5)*.27,pull);
  return travel(out,mix(x,c.x,lastDrop),4*first*(1-first)*h+(2.14+invert*1.46)*pull*(1-lastDrop)+Math.sin(release*Math.PI)*h*.71,
   z+first*(1-first)*2.9+pull*.37*(1-lastDrop),first*TAU+invert*TAU+TAU*release,
   1-.70*early-.68*draw*(1-ease(t,6,6.14))+.61*envelope(t,6,6.08,6.14,6.35),Math.sin(clock*24)*(.04+draw*.18));
 }
 const a=part(t,7,7.8),step=Math.min(2,Math.floor(a*3)),pos=a*3-step,land=Math.sin(pos*Math.PI);
 return travel(out,c.x+Math.sin(a*TAU*2)*.17*(1-a),land*(.73-step*.22),z,
  Math.sin(a*TAU*2)*.46*(1-a),1-(.55-step*.12)*Math.pow(Math.cos(pos*Math.PI),6)*(1-a),elastic(a*.5,27,5)*.62);
}

export function ghostMotion(c,t,i,seed,out){
 const max=POGO_NORMAL_HEIGHT*POGO_STARS[c.star-1].height,z=laneZ(c.center);
 const [r,s,bias,step,d,curve]=seed;
 if(c.star===3){
  const start=.51+i*.022,trail=part(t,start,.93+i*.025),swap=part(t,2.05,2.66);
  const a=i*TAU/6,reverse=a+Math.PI*ease(t,2.07,2.54);
  const select=(t-.94-i*.02)*3.22,bounce=select-Math.floor(select);
  const target=c.targets[(i*3+1)%c.targets.length];
  const radius=1.28+i%3*.88,x=mix(c.x,target.x,trail);
  return travel(out,x+Math.cos(reverse)*radius*(.27+.73*swap),
   (1-trail)*4*trail*max+4*bounce*(1-bounce)*max*.49*envelope(t,.86,1.03,1.94,2.10)+4*swap*(1-swap)*max,
   mix(z,laneZ(target.lane),trail)+Math.sin(reverse)*(.53+.65*swap),swap*TAU*(i%2?1:-1)+bounce*.46,
   1-.50*Math.pow(Math.abs(Math.cos(Math.PI*(swap>0?swap:bounce))),9),.26*Math.sin(t*13+i));
 }
 const four=c.star===4,clock=four?t:Math.min(5.7,t);
 const rise=four?ease(t,.79,1.18):ease(t,2.26,2.68);
 const speed=four?(clock-.73)**2*1.24+clock*.64:(clock-2.1)**2*.83+clock*.63;
 const cycle=speed+step*4,hop=cycle-Math.floor(cycle),leg=Math.floor(cycle)+i;
 const reach=four?5.7:6.42,compress=four?ease(t,3.33,3.90):ease(t,5,5.7);
 const inverted=four?0:ease(t,3.8,4.17)*(1-ease(t,5.12,5.55));
 const theta=leg*2.39996+i*1.59,there=theta+2.39996;
 const x=mix(Math.cos(theta),Math.cos(there),hop)*reach;
 const oz=(four?2.53:4.9)*mix(Math.sin(theta),Math.sin(there),hop);
 const launch=c.star===5?ease(t,6.0,6.38):0,slam=c.star===5?ease(t,6.31+d*.13,6.8):0;
 const landAngle=i*2.39996;
 const y=(.30+(i%4)*.27+4*hop*(1-hop)*max*(.42+.42*bias)+inverted*max*.46)*rise;
 return travel(out,mix(c.x,x,rise)*(1-.72*compress)*(1-slam)+Math.cos(landAngle)*reach*(.35+.61*r)*slam,
  (y*(1-.36*compress)+launch*(2.0+d*1.28))*(1-slam),
  z+mix(0,oz,rise)*(1-.62*compress)*(1-slam)+Math.sin(landAngle)*(four?2.1:4.8)*slam,
  (Math.sin(hop*TAU)*.92+hop*TAU*(i%3===0?1:0))*(1-slam)+slam*TAU*2,
  1-.62*Math.pow(Math.abs(Math.cos(Math.PI*hop)),10),.36*Math.sin(clock*13+curve*TAU));
}
