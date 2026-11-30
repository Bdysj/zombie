import {FLAG_SKILLS,flagFinaleMotion,flagProgress as p} from './flag-skill.js';
const turn=Math.PI*2;
const bell=(age,from,to)=>Math.sin(Math.PI*p(age,from,to));

export function flagPose(unit,time){
  const cast=unit.flagCast;
  if(!cast)return null;
  const age=Math.max(0,time-cast.start),s=FLAG_SKILLS[cast.star];
  if(cast.star===1)return {action:'attack',frame:.16+.73*p(age,0,s.release+.25),
    roll:-.22*bell(age,.08,.58),lift:.24*bell(age,.07,.57)};
  if(cast.star===2)return {action:age<s.impact-.12?'walk':'attack',frame:age<s.impact-.12?(age*3.7)%1:.10+.87*p(age,s.impact-.12,s.duration),
    roll:-.48*bell(age,s.dashAt-.10,s.impact+.16),yaw:turn*p(age,s.impact-.15,s.impact+.40)};
  if(cast.star===3)return {action:age<s.plantAt+.21?'attack':'idle',frame:age<s.plantAt+.21?.16+.81*p(age,0,s.plantAt+.10):.22,
    yaw:turn*2*p(age,.10,s.plantAt-.07),roll:.28*bell(age,s.plantAt-.08,s.plantAt+.29)};
  if(cast.star===4)return {action:age<s.march+.25?'attack':'idle',frame:age<s.march+.25?(age*2.35)%1:.12,
    roll:.25*Math.sin(age*15)*(1-p(age,s.march,s.march+.29))};
  const {drive,braced,retrieval,lift}=flagFinaleMotion(age);
  return {action:age>=s.stage.shoulder?'idle':'attack',frame:age>=s.stage.shoulder?.12:
      .19+.58*drive-.40*retrieval+.12*lift,
    yaw:turn*2*p(age,s.colossus,s.rally),lift:.12*lift,
    roll:-.20*bell(age,.10,s.horn)+.30*braced-.18*lift};
}
