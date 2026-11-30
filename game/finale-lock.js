import {RULES} from './config.js';

export function finaleTargets(b,caster,{complete=false}={}){
  if([...b.seaRites,...b.starRites,...(b.chompRites??[]),...(b.gloomRites??[]),...(b.fortressRites??[]),...(b.melonRites??[])]
    .some(rite=>rite.team===caster.team&&!rite.cancelled&&!rite.resolved))return [];
  if(b.units.some(u=>u.flagCast?.rite?.team===caster.team&&!u.flagCast.verdict||u.skill?.kind==='bloom'&&u.skill.rite?.team===caster.team&&!u.skill.verdict))return [];
  const inArena=b.units.filter(t=>t.team!==caster.team&&t.hp>0&&!t.jackRetreat&&
    (caster.team!=='plants'||t.type)&&t.lane>=-.5&&t.lane<RULES.lanes-.5&&
    t.x>=RULES.defenseX&&t.x<=RULES.spawnX);
  if(complete&&inArena.some(t=>(caster.team==='plants'?t.type:t.kind)&&t.finaleLock))return [];
  return inArena.filter(t=>!t.finaleLock);
}

export function judgmentTargets(b,caster,select=()=>true){
  const targets=b.units.filter(u=>u.hp>0&&u.team!==caster.team&&!u.jackRetreat&&select(u));
  return targets.some(u=>u.finaleLock)?[]:targets;
}

export function lockJudgment(b,caster,mark,targets,id=b.nextId++){
  const rite={id,source:caster.id,team:caster.team,mark,allowsAttack:true,minimumHealth:true};
  lockFinale(b,rite,targets);
  return rite;
}

export function lockFinale(b,rite,targets,duration){
  rite.targets=targets.map(({id,x,lane,col})=>({id,x,lane,col}));
  for(const target of targets){
    target.finaleLock={rite:rite.id,...(rite.allowsAttack&&{allowsAttack:true}),...(rite.minimumHealth&&{minimumHealth:true}),...(rite.mark&&{mark:rite.mark})};
    if(rite.minimumHealth&&target.hp<1){target.finaleLock.heldHealth=target.hp;target.hp=1;}
    for(const kind of [rite.lockStatus].flat())if(kind)b.applyStatus(target,{kind,source:rite.id,duration});
  }
}

export function anchorFinale(b,rite){
  for(const mark of rite.targets){
    const target=b.units.find(t=>t.id===mark.id&&t.finaleLock?.rite===rite.id);
    if(!target)continue;
    Object.assign(target,{x:mark.x,lane:mark.lane,col:mark.col});
    if(target.finaleLock.lethal)target.hp=1;
  }
}

export function releaseFinale(b,rite,verdict){
  for(const mark of rite.targets){
    const target=b.units.find(t=>t.id===mark.id&&t.finaleLock?.rite===rite.id);
    if(!target)continue;
    const {lethal,heldHealth}=target.finaleLock;
    Object.assign(target,{x:mark.x,lane:mark.lane,col:mark.col});
    if(lethal)target.hp=1;
    else if(!verdict&&heldHealth!==undefined)target.hp=heldHealth+Math.max(0,target.hp-1);
    delete target.finaleLock;
    for(const kind of [rite.lockStatus].flat())if(kind)b.statuses.remove(target,kind,rite.id);
    if(verdict)b.hit(target,Math.max(target.hp,verdict.floor??0),{
      source:rite.source,sourceTeam:rite.team,execute:true,vanished:verdict.vanished??true,feedback:verdict.feedback,commitFinale:true
    });
    else if(lethal)b.hit(target,target.hp,{...lethal,execute:true,commitFinale:true});
  }
}
