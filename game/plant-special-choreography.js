export const clamp01=x=>Math.max(0,Math.min(1,x));
export function smooth(x,from,to){
  const u=clamp01((x-from)/(to-from));
  return u*u*(3-2*u);
}

// Caster displacement stays on the sprite. Contact and settle share the simulation's scheduled beat.
const gestures={
  water: {lift:.19,crouch:.20,recoil:.25,strike:.85},
  ember: {lift:.03,crouch:.19,recoil:.24,strike:.82},
  steam: {lift:.46,crouch:.24,recoil:.29,strike:.79},
  steel: {lift:.19,crouch:.07,recoil:.36,strike:.78},
  canopy:{lift:.26,crouch:.38,recoil:.35,strike:.86},
  mirror:{lift:.21,crouch:.10,recoil:.18,strike:.83},
  wind:  {lift:.13,crouch:.33,recoil:.30,strike:.86},
  quake: {lift:1.66,crouch:.32,recoil:.19,strike:.94},
  fruit: {lift:.15,crouch:.25,recoil:.32,strike:.88},
  blaze: {lift:.15,crouch:.28,recoil:.21,strike:.81},
  vine:  {lift:-.17,crouch:.28,recoil:.21,strike:.88},
  stone: {lift:.08,crouch:.35,recoil:.30,strike:.87},
  dream: {lift:.13,crouch:.17,recoil:.18,strike:.81},
  frost: {lift:.11,crouch:.26,recoil:.23,strike:.84},
};

export function beatGesture(theme,age,at,windup=.32,recovery=.28){
  const g=gestures[theme];
  const start=smooth(age,at-windup,at),restore=smooth(age,at,at+recovery);
  const charge=Math.sin(start*Math.PI),contact=start*(1-restore);
  const bounce=Math.sin(restore*Math.PI);
  return {frame:age<=at?.09+(g.strike-.09)*start:g.strike+(1-g.strike)*restore,
    dx:0,dy:g.lift*charge*.67+g.recoil*bounce*.28,
    stretch:1-charge*g.crouch-contact*.10+bounce*g.recoil*.28};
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
    dy:g.lift*(.14*launch+.86*display)*(1-strike)+g.recoil*Math.sin(rest*Math.PI*2)*.24,
    stretch:1-g.crouch*(Math.sin(launch*Math.PI)+draw*.6)*(1-strike)-(theme==='quake'?.24:.11)*strike*settle-g.crouch*bow*.28};
}

export function finaleContact(age,s){
  return {reach:clamp01((age-s.resume)/(s.verdict-s.resume)),snap:smooth(age,s.resume,s.verdict),
    rebound:smooth(age,s.verdict,s.edges[4]),falloff:1-smooth(age,s.verdict,s.edges[4])};
}
