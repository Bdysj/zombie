const simple={inner:104,lip:145,y:36,span:22};
const mouths={
  pea:simple,
  frost:{inner:109,lip:150,y:42,span:21},
  'classic-repeater':{inner:108,lip:148,y:43,span:22},
  'classic-gatling-pea':{inner:107,lip:150,y:48,span:19},
  'classic-split-pea':{inner:123,lip:152,y:45,span:18},
};
const rear={inner:104,lip:75,y:44,span:17};
export const THREEPEATER='classic-threepeater';
export const BLOOM_RELEASE_FRAME=8;
const trio=[
  {inner:98,lip:110,y:27,span:12},
  {inner:107,lip:119,y:46,span:13},
  {inner:132,lip:148,y:70,span:15},
];
const fallback={inner:.42,lip:.875,y:.775,span:.21,height:.22};
const limit=t=>Math.max(0,Math.min(1,t));

export const hasClosedEyes=kind=>kind==='pea'||kind==='frost'||kind==='classic-repeater';
export const shotPreparing=shot=>shot.mouthUntil!==undefined&&shot.launchedAt===undefined&&shot.t===0;
export function releaseAge(entity,time){
  const frost=entity.skill?.kind==='frost'?entity.skill.exhaleAt:undefined;
  return time-Math.max(entity.mouthReleasedAt??-Infinity,frost??-Infinity);
}
export function eyeDuration(entity){
  return entity.star===5&&entity.abilityId==='pea'?.055:entity.star===4&&entity.abilityId==='frost'?.101:entity.abilityId==='classic-repeater'?.098:.145;
}

export function mouthProfile(kind,reverse=false,staged=true,lane=0){
  if(kind==='classic-puff-shroom')return staged?{inner:122/240,lip:143/240,y:1-87/136,span:.10,height:.135}:fallback;
  if(kind==='classic-sea-shroom')return staged?{inner:122/240,lip:142/240,y:1-79/136,span:.11,height:.15}:fallback;
  if(!Object.hasOwn(mouths,kind)&&kind!==THREEPEATER&&kind!=='bloom')return null;
  if(kind==='bloom')return staged?{lip:155/240,y:1-68/136}:{lip:.95,y:.57};
  if(!staged)return fallback;
  const raw=kind===THREEPEATER?trio[Math.round(limit((lane+1)/2)*2)]:reverse&&kind==='classic-split-pea'?rear:mouths[kind];
  return {inner:raw.inner/240,lip:raw.lip/240,y:1-raw.y/136,span:raw.span/240,height:kind===THREEPEATER?.095:.20};
}

export function mouthTiming(kind,time,arc=false,radial=false){
  if(!Object.hasOwn(mouths,kind)&&kind!==THREEPEATER&&kind!=='bloom')return {};
  const duration=radial?.095:arc?.18:kind==='classic-repeater'?.16:kind.startsWith('classic-')?.12:kind==='bloom'?.22:.24;
  return {mouthFrom:time,mouthUntil:time+duration};
}

export function mouthPulse(profile,progress){
  const t=limit(progress),travel=t*t*(3-2*t);
  return {x:profile.inner+(profile.lip-profile.inner)*travel,
    y:profile.y-.018*Math.sin(Math.PI*t),amount:Math.sin(Math.PI*t)**.64};
}

export function mouthEnvelope(x,pulse,span){
  const range=limit(1-Math.abs(x-pulse.x)/span);
  return pulse.amount*range*range*(3-2*range);
}

export function swellOffset(offset,radius,amount){
  return Math.abs(offset)<radius?Math.sin(Math.PI*offset/radius)*radius*.29*amount:0;
}

export function previewMouths(kind,elapsed){
  const starts=kind==='classic-gatling-pea'?[70,274,478,682]:
    kind==='classic-repeater'?[95,440]:kind==='classic-split-pea'?[95,95,440]:[100];
  if(kind===THREEPEATER)return [-1,0,1].map(lane=>({profile:mouthProfile(kind,false,true,lane),lane,age:elapsed-100,duration:220}));
  if(kind==='bloom')return [{profile:mouthProfile(kind),age:elapsed,duration:BLOOM_RELEASE_FRAME*48}];
  return starts.map((start,i)=>{
    const reverse=kind==='classic-split-pea'&&i>0,profile=mouthProfile(kind,reverse);
    return {profile,reverse,age:elapsed-start,duration:kind==='classic-gatling-pea'?185:220};
  });
}
