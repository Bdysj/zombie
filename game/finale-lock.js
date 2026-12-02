import {RULES} from './config.js';

export function finaleTargets(b,caster,{complete=false,acceptLocked=()=>false}={}){
  if([...b.seaRites,...b.starRites,...(b.chompRites??[]),...(b.gloomRites??[]),...(b.fortressRites??[]),...(b.melonRites??[])]
    .some(rite=>rite.team===caster.team&&!rite.cancelled&&!rite.resolved))return [];
  if(b.units.some(u=>u.flagCast?.rite?.team===caster.team&&!u.flagCast.verdict||u.skill?.kind==='bloom'&&u.skill.rite?.team===caster.team&&!u.skill.verdict))return [];
  const inArena=b.units.filter(t=>t.team!==caster.team&&t.hp>0&&!t.jackRetreat&&
    (caster.team!=='plants'||t.type)&&t.lane>=-.5&&t.lane<RULES.lanes-.5&&
    t.x>=RULES.defenseX&&t.x<=RULES.spawnX);
  if(complete&&inArena.some(t=>(caster.team==='plants'?t.type:t.kind)&&t.finaleLock&&!acceptLocked(t)))return [];
  return inArena.filter(t=>!t.finaleLock||acceptLocked(t));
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

export const canShareFinale=target=>Array.isArray(target.finaleLock?.claims);

export function lockSharedFinale(b,rite,targets,toMark=({id,x,lane,col})=>({id,x,lane,col})){
  lockFinale(b,rite,targets.filter(t=>!t.finaleLock));
  rite.targets=targets.map(toMark);
  for(const target of targets){
    (target.finaleLock.claims??=[]).push({id:rite.id,mark:rite.mark});
  }
}

export function sharedFinaleVictims(b,rite){
  return rite.targets.flatMap(mark=>{
    const target=b.units.find(t=>t.id===mark.id&&t.hp>0&&t.finaleLock?.claims?.some(c=>c.id===rite.id));
    return target?[{...mark,x:target.x,lane:target.lane,col:target.col}]:[];
  });
}

export function releaseSharedFinale(b,rite,verdict,victims){
  if(verdict){
    for(const target of b.units){
      if(target.finaleLock?.claims?.some(c=>c.id===rite.id)){
        target.finaleLock.rite=rite.id;
        target.finaleLock.mark=rite.mark;
      }
    }
    releaseFinale(b,{...rite,targets:victims??sharedFinaleVictims(b,rite)},verdict);
    return;
  }
  for(const target of b.units){
    const lock=target.finaleLock;
    if(!lock?.claims?.some(c=>c.id===rite.id))continue;
    lock.claims=lock.claims.filter(c=>c.id!==rite.id);
    if(lock.rite===rite.id&&lock.claims.length){
      lock.rite=lock.claims[0].id;
      lock.mark=lock.claims[0].mark;
    }
  }
  releaseFinale(b,rite);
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
    if(verdict)b.hit(target,Math.max(target.hp,(typeof verdict.floor==='function'?verdict.floor(mark):verdict.floor)??0),{
      source:rite.source,sourceTeam:rite.team,execute:true,vanished:verdict.vanished??true,feedback:verdict.feedback,commitFinale:true
    });
    else if(lethal)b.hit(target,target.hp,{...lethal,execute:true,commitFinale:true});
  }
}
