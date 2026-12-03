export const clamp01=x=>Math.max(0,Math.min(1,x));
export function smooth(x,from,to){
  const u=clamp01((x-from)/(to-from));
  return u*u*(3-2*u);
}

// Caster displacement stays on the sprite. Contact and settle share the simulation's scheduled beat.
const gestures={
  water: {lift:.14,crouch:.18,recoil:.20,strike:.85,tilt:.08},
  ember: {lift:.03,crouch:.16,recoil:.22,strike:.82,tilt:-.10},
  steam: {lift:.38,crouch:.20,recoil:.24,strike:.79,tilt:.14},
  steel: {lift:.14,crouch:.08,recoil:.28,strike:.78,tilt:.22},
  canopy:{lift:.20,crouch:.30,recoil:.28,strike:.86,tilt:.06},
  mirror:{lift:.16,crouch:.10,recoil:.16,strike:.83,tilt:.09},
  wind:  {lift:.10,crouch:.26,recoil:.24,strike:.86,tilt:.24},
  quake: {lift:1.28,crouch:.28,recoil:.18,strike:.94,tilt:.16},
  fruit: {lift:.12,crouch:.22,recoil:.26,strike:.88,tilt:.10},
  blaze: {lift:.10,crouch:.22,recoil:.18,strike:.81,tilt:-.24},
  vine:  {lift:-.12,crouch:.24,recoil:.18,strike:.88,tilt:.18},
  stone: {lift:.05,crouch:.26,recoil:.22,strike:.87,tilt:.12},
  dream: {lift:.11,crouch:.15,recoil:.16,strike:.81,tilt:.14},
  frost: {lift:.08,crouch:.22,recoil:.18,strike:.84,tilt:.05},
};

export function beatGesture(theme,age,at,windup=.32,recovery=.28){
  const g=gestures[theme];
  const start=smooth(age,at-windup,at),restore=smooth(age,at,at+recovery);
  const charge=Math.sin(start*Math.PI),contact=start*(1-restore);
  const bounce=Math.sin(restore*Math.PI);
  return {frame:age<=at?.09+(g.strike-.09)*start:g.strike+(1-g.strike)*restore,
    dx:0,dy:g.lift*charge*.62+g.recoil*bounce*.24,
    tilt:(g.tilt??0)*(contact-charge*.55),
    stretch:1-charge*g.crouch-contact*.09+bounce*g.recoil*.24};
}

export function finaleGesture(theme,age,s){
  const clock=Math.min(age,s.hold),g=gestures[theme];
  const launch=smooth(clock,.02,s.edges[0]),display=smooth(clock,s.edges[0],s.edges[1]);
  const draw=smooth(clock,s.edges[2],s.hold),strike=smooth(age,s.resume,s.verdict);
  const rest=smooth(age,s.verdict,s.edges[4]),fade=smooth(age,s.edges[4],s.duration);
  const settle=(1-fade)*(1-rest);
  const wave=Math.sin(clock*6)*display*(1-draw);
  const bow=Math.sin(fade*Math.PI);
  return {frame:age<s.resume?.10+.23*launch+.19*display+.03*wave-.13*draw:
    .39+(g.strike-.39)*strike+(1-g.strike)*rest,dx:0,
    dy:g.lift*(.12*launch+.78*display)*(1-strike)+g.recoil*Math.sin(rest*Math.PI*2)*.22,
    tilt:(g.tilt??0)*(.45*draw-strike)*settle,
    stretch:1-g.crouch*(Math.sin(launch*Math.PI)+draw*.55)*(1-strike)-(theme==='quake'?.22:.10)*strike*settle-g.crouch*bow*.24};
}

export function finaleContact(age,s){
  return {reach:clamp01((age-s.resume)/(s.verdict-s.resume)),snap:smooth(age,s.resume,s.verdict),
    rebound:smooth(age,s.verdict,s.edges[4]),falloff:1-smooth(age,s.verdict,s.edges[4])};
}
