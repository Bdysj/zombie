import test from 'node:test';
import assert from 'node:assert/strict';
import {BalanceRules,BASELINE_BALANCE} from '../balance.js';
import {Duel,rosterStats} from '../duel.js';
import {compareSkillTrial,createSkillTrial} from '../balance-preview.js';
import {EFFECTS,statusOf} from '../statuses.js';

test('baseline preserves distinct growth curves and new cards can supply ratios',()=>{
  assert.deepEqual(rosterStats('pea',5),{damage:160,maxHp:960,interval:1,initialShield:0,speed:0});
  assert.equal(rosterStats('normal',5).damage,30);
  assert.equal(rosterStats('normal',5).interval,2/3);
  assert.equal(rosterStats('shield',5).initialShield,180);
  const card={balance:{attackRatio:1.2,healthRatio:.8,shieldRatio:.5},interval:1.5};
  assert.deepEqual(BASELINE_BALANCE.unitStats(card,1,{plant:true}),
    {damage:24,maxHp:240,interval:1.5,initialShield:50,speed:0});
});

test('base changes scale both factions and the held shield',()=>{
  const balance=new BalanceRules({attackBase:24,healthBase:450,shieldBase:150});
  const battle=new Duel({balance,starter:false,ai:false});
  const p=battle.addUnit('plants','pea',1,4,1);
  const z=battle.addUnit('zombies','shield',3,4,5);
  assert.deepEqual([p.damage,p.hp],[24,450]);
  assert.equal(z.maxHp,rosterStats('shield',3).maxHp*1.5);
  assert.equal(z.shield,270);
  p.hp=225;
  battle.merge(p,null);
  assert.equal(p.damage,40.8);
  assert.equal(p.hp,p.maxHp*.75);
  assert.equal(rosterStats('pea',1).damage,20);
  assert.throws(()=>new BalanceRules({criticalRate:101}),RangeError);
});

test('crit and direct scale apply once, while poison is snapshotted separately',()=>{
  const battle=new Duel({starter:false,ai:false,balance:{
    attackBase:24,directScale:2,criticalRate:100,criticalMultiplier:1.5,statusScale:.5,poisonScale:.8
  }});
  const p=battle.addUnit('plants','pea',1,4,1);
  const z=battle.addUnit('zombies','normal',1,4,5);
  battle.applyStatus(p,EFFECTS.afterimage(3));
  battle.strike(p,z,battle.damage(p),{
    front:false,status:EFFECTS.poison(1,{damagePerSecond:battle.damage(p)*.2})
  });
  const hits=battle.drain().filter(e=>e.type==='hit');
  assert.equal(hits[0].damageAmount,72);
  assert.equal(hits[0].critical,true);
  for(const echo of hits.slice(1))assert.ok(Math.abs(echo.damageAmount-28.8)<1e-8);
  assert.equal(hits.length,3);
  assert.ok(Math.abs(statusOf(z,'poison',0).damagePerSecond-1.92)<1e-8);
  battle.time=.25;
  battle.statuses.step(z);
  const dot=battle.drain().find(e=>e.type==='hit');
  assert.ok(Math.abs(dot.damageAmount-.48)<1e-8);
  assert.equal(dot.critical,undefined);
});

test('deferred and percentage damage avoid reapplying global multipliers',()=>{
  const battle=new Duel({starter:false,ai:false,balance:{directScale:2,criticalRate:100}});
  const p=battle.addUnit('plants','pea',1,4,1);
  const z=battle.addUnit('zombies','normal',1,4,5);
  battle.applyStatus(z,EFFECTS.lastStand(1));
  battle.strike(p,z,20,{front:false});
  assert.equal(z.hp,z.maxHp);
  battle.time=1;
  battle.statuses.step(z);
  assert.equal(z.maxHp-z.hp,80);
  assert.equal(battle.drain().find(e=>e.type==='hit').damageParts[0].critical,true);
  battle.strike(p,z,z.maxHp*.1,{damageMode:'fixed',front:false});
  assert.equal(z.maxHp-z.hp,114);
});

test('trial comparisons use the same scenario, while only the draft gets new parameters',()=>{
  const scenario={kind:'pea',star:2,status:'poison'};
  const equal=compareSkillTrial(scenario,BASELINE_BALANCE);
  assert.deepEqual(equal.baseline,equal.draft);
  const draft=new BalanceRules({attackBase:24,healthBase:450,criticalRate:100,poisonScale:.5});
  const comparison=compareSkillTrial(scenario,draft);
  assert.deepEqual(comparison.baseline,equal.baseline);
  assert.ok(comparison.draft.direct>comparison.baseline.direct);
  assert.ok(comparison.draft.status<comparison.baseline.status);
  assert.ok(comparison.draft.critical>0);
  const before=createSkillTrial(scenario);
  const after=createSkillTrial(scenario,draft);
  assert.equal(after.zombies[0].maxHp,before.zombies[0].maxHp*1.5);
});
