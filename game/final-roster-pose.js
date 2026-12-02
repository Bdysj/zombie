import {FINAL_ROSTER,PINK,ARCADE,LADDER,CATAPULT,GIANT,MECH,inRosterHold} from './final-roster-cards.js';

const limit=value=>Math.max(0,Math.min(1,value));
const interpolate=(age,start,end)=>limit((age-start)/(end-start));
const bump=(age,at,width)=>Math.max(0,1-Math.abs(age-at)/width);
const curves={
 [PINK]:{tilt:.31,lift:.075,shift:.24,notice:.88},
 [ARCADE]:{tilt:.23,lift:.10,shift:.24,notice:.63},
 [LADDER]:{tilt:.28,lift:.14,shift:.19,notice:.76},
 [CATAPULT]:{tilt:.19,lift:.08,shift:-.20,notice:.76},
 [GIANT]:{tilt:.32,lift:.095,shift:.16,notice:.93},
 [MECH]:{tilt:.16,lift:.055,shift:-.15,notice:.96}
};
const finaleActions={
 [PINK]:[.69,1.85,2.56,4.6,5.2], [ARCADE]:[.32,1.60,2.78,3.58,5.1],
 [LADDER]:[.54,1.68,2.51,4.8,5.12], [CATAPULT]:[.43,1.66,2.84,3.55,4.25,5.12],
 [GIANT]:[.34,.72,1.93,3.15,5.27], [MECH]:[.3,1.78,2.97,3.45,3.92,6.05]
};

export function finalRosterPose(u,time){
 const c=u.rosterCast;
 if(!c)return null;
 const spec=FINAL_ROSTER[c.kind][c.star-1],curve=curves[c.kind],clock=time-c.start;
 const age=inRosterHold(spec,clock)?spec.hold:clock;
 const actions=c.star===5?finaleActions[c.kind]:spec.hits.map(hit=>hit.arc?.[0]??hit.at);
 const index=actions.reduce((best,at,i)=>Math.abs(age-at)<Math.abs(age-actions[best])?i:best,0);
 const strike=actions[index],past=age>=strike,wind=.27+curve.notice*.16,recover=.22+curve.notice*.13;
 const frame=past?.64+.36*interpolate(age,strike,strike+recover):.09+.55*interpolate(age,strike-wind,strike);
 const drive=bump(age,strike,.25),load=bump(age,strike-.24,.23),settle=bump(age,strike+.035,.22);
 let tilt=drive*curve.tilt-load*curve.tilt*.63;
 if(c.kind===PINK||c.kind===ARCADE)tilt*=index%2===0?1:-.68;
 let x=c.direction*curve.shift*(drive-load*.25),lift=drive*curve.lift,action='attack';
 let step=frame,stretch=1-settle*.09+load*.051;
 if(spec.dash&&age>=spec.dash[0]&&age<spec.dash[1]-.04){
  const f=interpolate(age,spec.dash[0],spec.dash[1]);
  action='walk';step=(f*1.5)%1;tilt=.20;lift+=Math.abs(Math.sin(f*Math.PI*3))*.065;
 }
 if(spec.vault&&age>=spec.vault[0]&&age<spec.vault[1]){
  const f=interpolate(age,...spec.vault);
  const distance=(c.vaultFar??c.x)-c.x;
  x=distance*(c.landing?f:Math.sin(f*Math.PI));
  lift+=Math.sin(Math.PI*f)*(c.landing?1.15:.71);tilt=.40*Math.cos(f*Math.PI);
  action='walk';step=.12+.75*f;stretch=1+lift*.07;
 }
 const nearAction=Math.abs(age-strike)<wind+.06||age>=strike&&age<strike+recover;
 if(!nearAction&&action==='attack'){
  action='idle';step=.05+.14*Math.max(0,Math.sin(age*2.7));tilt*=.5;
 }
 return {action,step,x,lift,tilt,stretch};
}
