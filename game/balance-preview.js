import {Duel} from './duel.js';
import {BASELINE_BALANCE} from './balance.js';

export const COMPARISON_SECONDS = 15;
export const TRIAL_STEP = 1 / 60;

export function createSkillTrial(options, balance) {
  const battle = new Duel({training:true, starter:false, ai:false, seed:718, balance});
  battle.configureLab(options);
  return battle;
}

function measure(options, balance) {
  const battle = createSkillTrial(options, balance);
  const host = battle.demoHost;
  const result = {
    attack:host.damage, life:host.maxHp,
    shield:host.shield+(host.classicWard??0),
    direct:0, status:0, critical:0, taken:0
  };
  for(let frame=0;frame<COMPARISON_SECONDS/TRIAL_STEP;frame++){
    battle.step(TRIAL_STEP);
    for(const event of battle.drain()){
      if(event.type!=='hit'&&event.type!=='damageNumber')continue;
      for(const impact of event.damageParts??[event]){
        if(!(impact.damageAmount>0)||impact.source===event.id)continue;
        if(event.id===host.id)result.taken+=impact.damageAmount;
        if(impact.sourceTeam!==host.team)continue;
        result[impact.damageStatus?'status':'direct']+=impact.damageAmount;
        if(impact.critical)result.critical++;
      }
    }
  }
  return result;
}

export function compareSkillTrial(options, draft) {
  return {baseline:measure(options,BASELINE_BALANCE),draft:measure(options,draft)};
}
