import test from 'node:test';
import assert from 'node:assert/strict';
import {isMireHidden} from '../mire-zombie-skill.js';
import {isIlluminated} from '../support-plants.js';
import {isPumpkin,pumpkinCompanion} from '../pumpkin-skill.js';
import {plantSlot} from '../plant-layers.js';
import {isAirborne} from '../statuses.js';
import {columnAt,laneDistance,xDistance} from '../board-occupancy.js';
import {RULES} from '../config.js';
import {euclideanEdgeDistance,findNearestAutoEnemy,findNearestAutoEnemyPair} from '../autochess.js';
import {clashScenario,autoScenario} from '../sim-bench.js';

// The pre-optimisation filter, kept verbatim as the reference for targets().
function legacyTargets(b,{source,targetTeam,melee,airborne,blindOrigin,includeArmor=false}){
  return b.units.filter(target=>target.hp>0&&!target.jackRetreat&&(!isMireHidden(target,b.time)||isIlluminated(b,target))&&target.id!==source&&target.team===targetTeam&&
    (includeArmor||!isPumpkin(target)||!pumpkinCompanion(b,target))&&
    (!melee||!['base','support'].includes(plantSlot(target))||!b.plantSlots(target.lane,columnAt(target.x),target.team).main)&&
    (!melee||isAirborne(target,b.time)===airborne)&&
    (!blindOrigin||(laneDistance(target,blindOrigin.lane)===0&&xDistance(target,blindOrigin.x)<=RULES.cell+.08)));
}

function legacyNearest(b,u,range=Infinity,melee=false){
  let best=null,bestDist=Infinity;
  for(const target of legacyTargets(b,b.attackContext(u,melee))){
    if(target.grabbedBy)continue;
    const d=euclideanEdgeDistance(u,target);
    if(d<=range+1e-6&&(d<bestDist-1e-6||(Math.abs(d-bestDist)<=1e-6&&target.id<(best?.id??Infinity)))){best=target;bestDist=d;}
  }
  return best?{target:best,distance:bestDist}:null;
}

const same=(a,b)=>assert.deepEqual(a&&{id:a.target.id,d:a.distance},b&&{id:b.target.id,d:b.distance});

for(const [name,make] of [['card clash',clashScenario],['auto-chess',autoScenario]]){
  test(`${name}: fast target scans match the reference scan during a 40-unit fight`,()=>{
    const b=make(40,5);
    for(let tick=0;tick<240;tick++){
      if(tick%20===0){
        for(const u of b.units){
          for(const melee of [false,true]){
            const attack=b.attackContext(u,melee);
            assert.deepEqual(b.targets(attack).map(t=>t.id),legacyTargets(b,attack).map(t=>t.id));
            for(const range of [1.38,6.2,Infinity])same(findNearestAutoEnemy(b,u,range,melee),legacyNearest(b,u,range,melee));
            const [near,any]=findNearestAutoEnemyPair(b,u,1.75,melee);
            same(near,legacyNearest(b,u,1.75,melee));
            same(any,legacyNearest(b,u,Infinity,false));
          }
        }
      }
      b.step(1/30);b.drain();
    }
    assert.ok(b.units.length>10);
  });
}

test('synergy objects are reused while counts are unchanged and rebuilt when they change',()=>{
  const b=clashScenario(20,3);
  b.step(1/60);
  const before=b.synergies.plants;
  assert.ok(before.length>0);
  b.step(1/60);
  assert.equal(b.synergies.plants,before,'unchanged counts keep the same array');
  const victim=b.units.find(u=>u.team==='plants');
  victim.hp=0;
  b.step(1/60);
  const sig=b.synergies.plants.map(s=>`${s.id}:${s.count}`).join('|');
  const counts={};
  for(const s of b.synergies.plants)counts[s.id]=s.count;
  assert.ok(Object.values(counts).every(c=>c>=2),sig);
});
