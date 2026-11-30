import {SNORKEL_SKILLS,snorkelProgress as p} from './snorkel-skill.js';
const tau=Math.PI*2;
const cycle=value=>value%1;
const beat=(age,from,to)=>Math.sin(Math.PI*p(age,from,to));

export function snorkelPose(unit,time){
  const cast=unit.snorkelCast;
  if(!cast)return unit.reserveSubmerged?{action:'walk',pipe:true,hidden:true}:null;
  const age=Math.max(0,time-cast.start),spec=SNORKEL_SKILLS[cast.star];
  if(cast.star===1||cast.star===3){
    if(age>=spec.dive&&age<spec.surface)return cast.star===1?
      {action:'walk',frame:cycle(age*3.1),pipe:true,hidden:true}:
      {action:'walk',frame:cycle(age*2.7),pipe:true,lift:-.48,opacity:.20,roll:.25};
    if(age<spec.dive){
      const t=p(age,0,spec.dive);
      return {action:'walk',frame:cycle(age*3.1),lift:-.53*t,opacity:1-.77*t,roll:-.22*t};
    }
    const rise=beat(age,spec.surface,spec.hit+.18),bite=p(age,spec.surface,spec.duration);
    return {action:'attack',frame:bite,shift:.36*rise,lift:.54*rise,roll:-.37*rise};
  }
  if(cast.star===2){
    const cycle=spec.shots.reduce((value,at)=>Math.max(value,beat(age,at-.13,at+.17)),0);
    const sink=p(age,spec.shots.at(-1)+.18,spec.duration-.11);
    return {action:cycle>.05?'attack':'idle',frame:.12+.58*cycle,lift:-.74*sink,
      scale:1+.16*cycle,shift:.14*cycle,roll:-.19*cycle,opacity:1-.95*sink,spout:sink<.34,pipe:sink>.53,hidden:sink>.95};
  }
  if(cast.star===4){
    const spin=p(age,spec.dive,spec.fire),sink=p(age,0,spec.dive)*(1-p(age,spec.fire,spec.fire+.30));
    const spit=beat(age,spec.fire-.06,spec.fire+.38);
    return {action:age<spec.fire?'walk':'attack',frame:cycle(age*2.2),yaw:tau*3*spin,
      lift:-.76*sink+.49*spit,opacity:1-.69*sink,shift:.27*spit,roll:.16*spit,spout:age>=spec.fire-.035&&age<spec.fire+.31};
  }
  const sink=p(age,0,spec.dive)*(1-p(age,spec.surface,spec.emerged));
  const adjust=p(age,spec.adjustAt,spec.adjustAt+.08)*(1-p(age,4.92,spec.duration));
  return {action:age<spec.surface?'walk':'idle',frame:age<spec.surface?cycle(age*1.9):.15,
    yaw:tau*2*p(age,spec.dive,spec.field),lift:-.89*sink+.14*adjust,
    opacity:1-sink,hidden:sink>.995,pipe:age<spec.dive*.54,adjust,roll:-.17*adjust};
}
