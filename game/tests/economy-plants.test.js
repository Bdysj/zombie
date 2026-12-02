import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel,MATCH} from '../duel.js';
import {abilityInfo} from '../abilities.js';
import {collectAlmanacGold} from '../almanac-skills.js';
import {RULES,cellX} from '../config.js';
import {EFFECTS,attackRate,statusOf} from '../statuses.js';
import {SUNFLOWER,TWIN_SUNFLOWER,SUN_SHROOM,MARIGOLD,GOLD_MAGNET,
  ECONOMY_PLANTS,ECONOMY_SPECS,ECONOMY_VERDICT,economyOnHold,sunShroomSize} from '../economy-plants.js';

const dt=1/120;
const make=()=>new Duel({starter:false,ai:false,balance:{criticalRate:100,regularCriticalRate:100}});
function advance(b,end){
  while(b.time+1e-8<end)b.step(Math.min(dt,end-b.time));
}
function place(b,kind,star,lane=4,col=1){
  b.shops.plants[0]={unit:kind,star};
  const r=b.place('plants',0,lane,col);
  assert.ok(r.ok,r.message);
  return b.units.find(u=>u.id===r.id);
}
function dummy(b,lane,col,kind='normal'){
  return Object.assign(b.addUnit('zombies',kind,1,lane,col),
    {hp:20000,maxHp:20000,speed:0,range:0,damage:0,cooldown:99,meleeReadyAt:99});
}
function ally(b,lane,col){
  return Object.assign(b.addUnit('plants','pea',1,lane,col),{range:0,cooldown:99,offenseReadyAt:Infinity});
}
const close=(actual,want)=>assert.ok(Math.abs(actual-want)<1e-7,`${actual} != ${want}`);
const skillGold=(b,u)=>b.events.filter(e=>e.type==='economyGold'&&e.id===u.id);

for(const kind of ECONOMY_PLANTS){
  test(kind+' has five catalog skills with the documented lower-star damage, payout and cooldown',()=>{
    const {base,stars}=ECONOMY_SPECS[kind];
    assert.equal(new Set(stars.map((_,i)=>abilityInfo(kind,i+1).name)).size,5);
    for(const [i,s] of stars.slice(0,4).entries()){
      const b=make(),u=place(b,kind,i+1),t=dummy(b,4,2),outside=dummy(b,8,6);
      b.start();b.step(dt);
      const c=u.skill;
      assert.ok(c?.economyPlant);
      advance(b,c.end);
      close(t.maxHp-t.hp,base*RULES.gradeScales[i]*[2,4,7,12][i]);
      assert.equal(outside.hp,outside.maxHp);
      assert.equal(u.skill,null);
      close(u.economyReadyAt,c.end+s.cooldown);
      assert.equal(u.x,cellX(1));
      if(kind===GOLD_MAGNET){
        assert.equal(skillGold(b,u).length,0);
        assert.equal(t.economyLoot[0].ledger.remaining,s.reward);
      }else assert.deepEqual(skillGold(b,u).map(e=>e.amount),[s.reward]);
    }
  });

  test(kind+' pauses for 0.3 seconds and executes the opening targets at 5.8 seconds',()=>{
    const b=make(),u=place(b,kind,5),boss=dummy(b,1,4,'classic-dr-zomboss'),fragile=dummy(b,4,3);
    boss.invulnerable=true;boss.shield=9000;fragile.hp=.6;
    b.start();b.step(dt);
    const c=u.skill,s=ECONOMY_SPECS[kind].stars[4],late=dummy(b,7,6);
    assert.equal(fragile.hp,1);
    b.hit(fragile,500,{source:u.id,execute:true,commitFinale:true,vanished:true});
    assert.equal(fragile.hp,1);
    advance(b,c.start+s.hold);
    close(s.resume-s.hold,.3);
    assert.ok(economyOnHold(c,b.time-c.start));
    advance(b,c.start+5.8-dt);
    assert.ok(!economyOnHold(c,b.time-c.start));
    assert.equal(boss.hp,boss.maxHp);
    assert.ok(!b.events.some(e=>e.type==='death'||e.type===ECONOMY_VERDICT));
    advance(b,c.start+5.8);
    const verdicts=b.events.filter(e=>e.type===ECONOMY_VERDICT||e.type==='death');
    assert.equal(verdicts[0].type,ECONOMY_VERDICT);
    assert.deepEqual(verdicts[0].victims.map(t=>t.id),[boss.id,fragile.id]);
    assert.deepEqual(verdicts.slice(1).map(e=>e.id),[boss.id,fragile.id]);
    for(const e of verdicts)close(e.at,c.start+5.8);
    assert.equal(late.hp,late.maxHp);
    assert.equal(u.x,cellX(1));
  });
}

test('ordinary production runs during casts on the original intervals, including mature Sun-shroom',()=>{
  for(const kind of [SUNFLOWER,TWIN_SUNFLOWER,SUN_SHROOM,MARIGOLD]){
    const output=(disabled)=>{
      const b=make(),u=place(b,kind,5);
      if(disabled)u.economyReadyAt=Infinity;
      dummy(b,4,3);
      b.start();advance(b,35);
      const type=kind===MARIGOLD?'almanacGold':'classicPlantAction';
      return b.events.filter(e=>e.id===u.id&&e.type===type).map(e=>[e.at,e.amount]);
    };
    const actual=output(false),baseline=output(true);
    assert.ok(actual.length>=2,kind);
    assert.deepEqual(actual,baseline);
    if(kind===SUN_SHROOM){
      assert.ok(actual.some(([at,n])=>at<24&&n===1));
      assert.ok(actual.some(([at,n])=>at>=24&&n===2));
      close(sunShroomSize(0),.66);close(sunShroomSize(12),.84);close(sunShroomSize(24),1);
    }
  }
});

test('sunlight buffs only the valid area and overlapping attack speed uses the stronger value',()=>{
  const b=make(),sun=place(b,SUNFLOWER,4,3),twins=place(b,TWIN_SUNFLOWER,4,4),mush=place(b,SUN_SHROOM,4,5),
    body=ally(b,4,2),outside=ally(b,8,6);
  body.hp=body.maxHp*.5;
  b.applyStatus(body,EFFECTS.planternLight(20,{attackRate:.20}));
  dummy(b,4,4);b.start();b.step(dt);
  advance(b,mush.skill.start+4.23);
  close(body.hp,body.maxHp*.65);
  close(b.statuses.damageFactor(body,b.time),.85);
  close(statusOf(body,'barrier',b.time).capacity,body.maxHp*.25);
  close(attackRate(body,b.time),1.25);
  assert.equal(statusOf(outside,'barrier',b.time),undefined);
  assert.equal(attackRate(outside,b.time),1);
  assert.equal(twins.kind,TWIN_SUNFLOWER);
  assert.equal(sun.x,cellX(1));
});

test('native pickup has priority, two marked magnets share defeat IDs, and each has its own cap',()=>{
  const b=make(),a=place(b,GOLD_MAGNET,4,4,1),other=place(b,GOLD_MAGNET,4,4,0);
  const near=dummy(b,4,2),distant=[3,4,5].flatMap(lane=>[5,6].map(col=>dummy(b,lane,col)));
  b.start();b.step(dt);
  advance(b,a.skill.start+2.55);
  const loot=distant[0].economyLoot;
  assert.equal(loot.length,2);
  const ordinary=b.economy.plants;
  b.hit(near,near.hp,{source:a.id,execute:true});
  collectAlmanacGold(b,near,'plants',other.id);
  assert.equal(b.economy.plants,ordinary+1);
  assert.equal(a.skill.loot.remaining,4);
  assert.equal(skillGold(b,a).length,0);
  for(const t of distant){
    b.hit(t,t.hp,{source:a.id,execute:true});
    collectAlmanacGold(b,t,'plants',other.id);
  }
  assert.equal(skillGold(b,a).length,4);
  assert.equal(skillGold(b,other).length,2);
  const payouts=b.events.filter(e=>e.defeatId);
  assert.equal(payouts.length,7);
  assert.equal(new Set(payouts.map(e=>e.defeatId)).size,payouts.length);
});

test('Gold Magnet verdict only spends its budget on six distinct marked defeats',()=>{
  const b=make(),u=place(b,GOLD_MAGNET,5);
  for(let i=0;i<10;i++)dummy(b,i%9,5+(i%2));
  b.start();b.step(dt);
  advance(b,u.skill.start+5.8);
  const loot=skillGold(b,u);
  assert.equal(loot.length,6);
  assert.ok(loot.every(e=>e.amount===1));
  assert.equal(new Set(loot.map(e=>e.defeatId)).size,6);
  assert.equal(b.events.filter(e=>e.type==='death').length,10);
});

test('rush stops passive and skill income while attacks and the fifth-star verdict still work',()=>{
  const b=make();b.economy.plants=200;
  const u=place(b,SUNFLOWER,5),gold=place(b,GOLD_MAGNET,4,5,2),marigold=place(b,MARIGOLD,1,5,1);
  const t=dummy(b,5,6);
  b.start();b.time=MATCH.rushAt-4.1;b.step(dt);
  assert.ok(u.skill?.rite);
  advance(b,MATCH.rushAt+dt);
  assert.equal(b.rush,true);
  const cash=b.economy.plants;
  gold.cooldown=marigold.cooldown=u.cooldown=0;
  advance(b,u.skill.start+5.8);
  assert.equal(t.hp,0);
  assert.ok(b.events.some(e=>e.type===ECONOMY_VERDICT));
  collectAlmanacGold(b,t,'plants',gold.id);
  assert.equal(b.economy.plants,cash);
  assert.ok(!b.events.some(e=>e.at>=MATCH.rushAt&&['economyGold','almanacGold','classicPlantAction'].includes(e.type)));
});

test('interruptions and simultaneous economy finales share the lock without duplicate deaths or pickup',()=>{
  const b=make();b.economy.plants=100;
  const first=place(b,SUNFLOWER,5),gold=place(b,GOLD_MAGNET,5,5),twins=place(b,TWIN_SUNFLOWER,5,3);
  const enemy=dummy(b,4,6);
  b.start();b.step(dt);
  const at=first.skill.start;
  assert.equal(enemy.finaleLock.claims.length,3);
  b.hit(enemy,enemy.hp+1,{source:first.id,execute:true});
  b.applyStatus(first,EFFECTS.stun(1));
  assert.equal(enemy.hp,1);
  assert.equal(enemy.finaleLock.rite,gold.skill.id);
  const ids=[gold.skill.id,twins.skill.id];
  advance(b,at+5.8);
  const verdicts=b.events.filter(e=>e.type===ECONOMY_VERDICT);
  assert.deepEqual(verdicts.map(e=>e.castId),ids);
  assert.deepEqual(verdicts.map(e=>e.victims.length),[1,0]);
  assert.equal(b.events.filter(e=>e.type==='death').length,1);
  assert.equal(b.events.filter(e=>e.defeatId===enemy.id).length,1);
  assert.equal(skillGold(b,first).length,0);
  assert.deepEqual(skillGold(b,twins).map(e=>e.amount),[8]);
});

test('the twin bridge protects friends from the first sweep and pays after the last contact',()=>{
  const b=make(),twins=place(b,TWIN_SUNFLOWER,3),friend=ally(b,4,2);
  dummy(b,4,4);b.start();b.step(dt);
  const c=twins.skill;
  advance(b,c.start+1.05);
  assert.equal(statusOf(friend,'barrier',b.time),undefined);
  advance(b,c.start+1.2);
  const barrier=statusOf(friend,'barrier',b.time);
  close(barrier.capacity,friend.maxHp*.15);
  assert.equal(skillGold(b,twins).length,0);
  advance(b,c.start+2.8);
  assert.equal(statusOf(friend,'barrier',b.time).until,barrier.until);
  assert.deepEqual(skillGold(b,twins).map(e=>e.amount),[4]);
});

test('full blindness cancels an economy finale before it can claim targets or grant income',()=>{
  const b=make(),marigold=place(b,MARIGOLD,5),enemy=dummy(b,4,4);
  b.start();b.step(dt);
  const c=marigold.skill;
  advance(b,c.start+2);
  b.applyStatus(marigold,EFFECTS.blind(1));
  b.step(dt);
  assert.equal(marigold.skill,null);
  assert.equal(enemy.finaleLock,undefined);
  advance(b,c.start+6);
  assert.equal(enemy.hp,enemy.maxHp);
  assert.equal(skillGold(b,marigold).length,0);
});
