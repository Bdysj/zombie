import {FINAL_ROSTER,PINK,ARCADE,LADDER,CATAPULT,GIANT,MECH,inRosterHold} from './final-roster-cards.js';

const limit=value=>Math.max(0,Math.min(1,value));
const interpolate=(age,start,end)=>limit((age-start)/(end-start));
const smooth=(age,start,end)=>{const t=interpolate(age,start,end);return t*t*(3-2*t);};
const bump=(age,at,width)=>Math.max(0,1-Math.abs(age-at)/width);
const bell=(age,start,end)=>Math.sin(Math.PI*interpolate(age,start,end));
const curves={
 [PINK]:{tilt:.28,lift:.085,shift:.26,notice:.88,squash:.11},
 [ARCADE]:{tilt:.20,lift:.095,shift:.22,notice:.60,squash:.10},
 [LADDER]:{tilt:.26,lift:.12,shift:.20,notice:.78,squash:.12},
 [CATAPULT]:{tilt:.16,lift:.05,shift:-.18,notice:.76,squash:.13},
 [GIANT]:{tilt:.30,lift:.09,shift:.17,notice:.94,squash:.15},
 [MECH]:{tilt:.13,lift:.045,shift:-.14,notice:.96,squash:.09}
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
 const strike=actions[index],past=age>=strike,wind=.26+curve.notice*.15,recover=.22+curve.notice*.14;
 let frame=past?.62+.38*smooth(age,strike,strike+recover):.08+.54*smooth(age,strike-wind,strike);
 // Crisp stepped animation for Retro Pixel Zombie to preserve arcade frame rhythm.
 if(c.kind===ARCADE)frame=Math.floor(frame*4)/4;
 const drive=bump(age,strike,.22),load=bump(age,strike-.22,.22),settle=bump(age,strike+.04,.20);
 let tilt=drive*curve.tilt-load*curve.tilt*.68;
 if(c.kind===PINK)tilt*=(index%2===0?-0.85:1.05);
 else if(c.kind===ARCADE)tilt*=index%2===0?1:-.72;
 let x=c.direction*curve.shift*(drive-load*.32),lift=drive*curve.lift,action='attack';
 let step=frame,stretch=1-settle*curve.squash+load*.06;
 // Catapult squats down on wheel brake before launch and jolts backward on release.
 if(c.kind===CATAPULT){
  const kick=bell(age,strike,strike+.28);
  x=-c.direction*.16*kick;
  tilt=-.14*load+.20*kick;
  stretch=1-.13*load+.07*kick;
 }
 // Giant stomps firmly with heavy ground pause on hammer contact.
 if(c.kind===GIANT){
  const cue=spec.hits[index]?.cue;
  if(cue==='stompLeft'||cue==='stompRight'){
   lift=bell(age,strike-.28,strike)*.26;
   stretch=1-bump(age,strike+.03,.16)*.18;
   tilt=(cue==='stompLeft'?-1:1)*.18*drive;
  }
 }
 // Mech braces hydraulic legs on firing & double-furnace overdrive.
 if(c.kind===MECH){
  const recoil=bell(age,strike,strike+.32);
  x=-c.direction*.14*recoil;
  stretch=1-.09*recoil-.05*load;
 }
 if(spec.dash&&age>=spec.dash[0]&&age<spec.dash[1]-.04){
  const f=interpolate(age,spec.dash[0],spec.dash[1]);
  action=c.kind===ARCADE?'walk':'walk';
  step=c.kind===ARCADE?Math.floor(((f*2.4)%1)*4)/4:(f*1.65)%1;
  tilt=c.kind===PINK?.26:.22;lift+=Math.abs(Math.sin(f*Math.PI*3))*.07;
  stretch=1+.05*Math.sin(f*Math.PI*6);
 }
 if(spec.vault&&age>=spec.vault[0]&&age<spec.vault[1]){
  const f=interpolate(age,...spec.vault);
  const distance=(c.vaultFar??c.x)-c.x;
  x=distance*(c.landing?smooth(f,0,1):Math.sin(f*Math.PI));
  lift+=Math.sin(Math.PI*f)*(c.landing?1.08:.66);tilt=.34*Math.cos(f*Math.PI);
  action='walk';step=.12+.76*f;stretch=1+Math.sin(Math.PI*f)*.08;
 }
 const nearAction=Math.abs(age-strike)<wind+.06||age>=strike&&age<strike+recover;
 if(!nearAction&&action==='attack'){
  action='idle';step=.06+.14*Math.max(0,Math.sin(age*2.7));tilt*=.45;stretch=1;
 }
 return {action,step,x,lift,tilt,stretch};
}
