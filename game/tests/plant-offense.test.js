import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {abilityInfo} from '../abilities.js';
import {RULES,cellX} from '../config.js';
import {EFFECTS,isAirborne,statusOf} from '../statuses.js';
import {PEA,SCAREDY,CATTAIL,GLASSJAW,OFFENSE_PLANTS,OFFENSE_SPECS,OFFENSE_VERDICT,offenseMouth,offenseOnHold,offensePose} from '../plant-offense.js';

const dt=1/120;
const make=()=>new Duel({starter:false,ai:false,balance:{criticalRate:100,regularCriticalRate:100}});
function advance(b,until){
  while(b.time+1e-8<until)b.step(Math.min(dt,until-b.time));
}
function dummy(b,lane,col,type='normal'){
  return Object.assign(b.addUnit('zombies',type,1,lane,col),
    {hp:20000,maxHp:20000,speed:0,range:0,damage:0,cooldown:99,meleeReadyAt:99});
}
function place(b,kind,star,lane=4,col=1){
  b.shops.plants[0]={unit:kind,star};
  const r=b.place('plants',0,lane,col);
  assert.equal(r.ok,true);
  return b.units.find(u=>u.id===r.id);
}
const same=(got,want)=>assert.ok(Math.abs(got-want)<1e-7,`${got} != ${want}`);

for(const kind of OFFENSE_PLANTS){
  test(kind+' has five independent catalog tiers and caps real lower-star damage',()=>{
    const {base,stars}=OFFENSE_SPECS[kind];
    assert.equal(new Set(stars.map((_,i)=>abilityInfo(kind,i+1).name)).size,5);
    for(const [index,s] of stars.slice(0,4).entries()){
      const b=make(),u=place(b,kind,index+1),target=dummy(b,4,2),outside=dummy(b,8,6);
      b.start();b.step(dt);
      const cast=u.skill;
      assert.ok(cast?.offense);
      advance(b,cast.end);
      const expected=base*RULES.gradeScales[index]*[2,4,7,12][index];
      same(target.maxHp-target.hp,expected);
      assert.equal(outside.hp,outside.maxHp);
      assert.equal(u.skill,null);
      same(u.offenseReadyAt,cast.end+s.cooldown);
      assert.equal(u.x,cellX(1));
    }
  });

  test(kind+' holds all initial targets through the pause and shatters on its documented frame',()=>{
    const b=make(),u=place(b,kind,5),boss=dummy(b,0,4,'classic-dr-zomboss'),
      fragile=dummy(b,4,3),flyer=dummy(b,8,6,'classic-balloon-zombie');
    boss.invulnerable=true;boss.shield=9000;fragile.hp=24;flyer.almanacFlying=true;
    const coords=Object.fromEntries(b.enemies(u).map(t=>[t.id,[t.x,t.lane,t.col]]));
    b.start();b.step(dt);
    const c=u.skill,s=OFFENSE_SPECS[kind].stars[4],late=dummy(b,5,5);
    assert.deepEqual(c.rite.targets.map(t=>t.id),[boss.id,fragile.id,flyer.id]);
    b.hit(fragile,250,{source:u.id,execute:true,commitFinale:true,vanished:true});
    assert.equal(fragile.hp,1);
    advance(b,c.start+s.hold);
    same(s.resume-s.hold,.3);
    assert.ok(offenseOnHold(c,b.time-c.start));
    advance(b,c.start+s.verdict-dt);
    assert.ok(!offenseOnHold(c,b.time-c.start));
    assert.ok(!b.events.some(e=>e.type==='death'||e.type===OFFENSE_VERDICT));
    for(const t of [boss,fragile,flyer])assert.deepEqual([t.x,t.lane,t.col],coords[t.id]);
    advance(b,c.start+s.verdict);
    const events=b.events.filter(e=>e.type==='death'||e.type===OFFENSE_VERDICT);
    assert.deepEqual(events.filter(e=>e.type==='death').map(e=>e.id),[boss.id,fragile.id,flyer.id]);
    assert.equal(events[0].type,OFFENSE_VERDICT);
    for(const e of events)same(e.at,c.start+s.verdict);
    assert.equal(late.hp,late.maxHp);
    assert.equal(u.x,cellX(1));
  });
}

test('three overlapping locks hand off deferred lethals and pay a single death',()=>{
  const b=make();b.economy.plants=100;
  const a=place(b,PEA,5,4),scaredy=place(b,SCAREDY,5,3),tail=place(b,CATTAIL,5,6),
    enemy=dummy(b,4,4),other=dummy(b,2,2);
  b.start();b.step(dt);
  const at=a.skill.start;
  assert.equal(enemy.finaleLock.claims.length,3);
  b.hit(enemy,enemy.hp+1,{source:scaredy.id,execute:true});
  b.applyStatus(a,EFFECTS.stun(1));
  assert.equal(enemy.hp,1);
  assert.equal(enemy.finaleLock.rite,scaredy.skill.id);
  b.applyStatus(scaredy,EFFECTS.stun(1));
  assert.equal(enemy.finaleLock.rite,tail.skill.id);
  advance(b,at+5.6);
  assert.equal(b.events.filter(e=>e.type==='death'&&e.id===enemy.id).length,1);
  assert.equal(other.hp,0);
});

test('same-frame verdicts are ordered by cast ID and later beats cannot hit the dead',()=>{
  const b=make();
  const pea=place(b,PEA,5,4),watch=place(b,SCAREDY,5,3),target=dummy(b,4,4);
  b.start();b.step(dt);
  const ids=[pea.skill.id,watch.skill.id];
  advance(b,pea.skill.start+5.4);
  const verdicts=b.events.filter(e=>e.type===OFFENSE_VERDICT);
  assert.deepEqual(verdicts.map(e=>e.castId),ids);
  assert.deepEqual(verdicts.map(e=>e.victims.map(t=>t.id)),[[target.id],[]]);
  assert.equal(b.events.filter(e=>e.type==='death').length,1);
});

test('interrupting the last lock settles the stored lethal and preserves a surviving target',()=>{
  const b=make(),u=place(b,GLASSJAW,5),enemy=dummy(b,4,4),other=dummy(b,2,2);
  b.start();b.step(dt);
  b.hit(enemy,enemy.hp+1,{source:u.id,execute:true});
  assert.equal(enemy.hp,1);
  b.applyStatus(u,EFFECTS.stun(1));
  assert.equal(enemy.hp,0);
  assert.equal(other.finaleLock,undefined);
  assert.equal(other.hp,other.maxHp);
});

test('Cattail uses a single returning thorn and can temporarily ground a flyer',()=>{
  const b=make(),u=place(b,CATTAIL,2),air=dummy(b,5,3,'classic-balloon-zombie');
  air.almanacFlying=true;b.start();b.step(dt);
  const c=u.skill;
  advance(b,c.start+.99);
  const shot=b.projectiles.find(p=>p.castId===c.id);
  assert.equal(shot.style,'returnThorn');
  assert.deepEqual(shot.hitIds,[air.id]);
  same(air.maxHp-air.hp,c.power*1.6);
  advance(b,c.start+1.8);
  same(air.maxHp-air.hp,c.power*4);
  same(statusOf(air,'slow',b.time).speedFactor,.7);

  const stage=make(),guard=place(stage,CATTAIL,3),flyer=dummy(stage,4,3,'classic-balloon-zombie');
  flyer.almanacFlying=true;stage.start();stage.step(dt);
  advance(stage,guard.skill.start+1.1);
  assert.equal(isAirborne(flyer,stage.time),false);
  assert.ok(statusOf(flyer,'bind',stage.time));
});

test('the storm emits exactly 20 rotating rounds and grazes only the locked targets before the last seed',()=>{
  const b=make(),u=place(b,PEA,5),target=dummy(b,4,3);
  b.start();b.step(dt);
  const c=u.skill,late=dummy(b,4,4);
  advance(b,c.start+4.7);
  const rounds=b.events.filter(e=>e.castId===c.id&&e.type==='radialPulse');
  assert.deepEqual(rounds.map(e=>e.tick),Array.from({length:20},(_,i)=>i));
  assert.ok(rounds.every((e,i)=>e.count===24&&Math.abs(e.at-(c.start+.8+i*.1))<dt+1e-7));
  const grazes=b.events.filter(e=>e.type==='plantOffenseGraze').flatMap(e=>e.victims.map(t=>t.id));
  assert.ok(grazes.includes(target.id));
  assert.ok(!grazes.includes(late.id));
  assert.equal(target.hp,target.maxHp);
  same(offenseMouth(c,4.7).mouthUntil,c.start+5);
  assert.deepEqual(offensePose(c,4.7),offensePose(c,4.99));
  advance(b,c.start+5.4);
  assert.equal(target.hp,0);
  assert.equal(late.hp,late.maxHp);
});

test('a returning thorn strikes the back of a front shield after its outgoing contact',()=>{
  const b=make(),u=place(b,CATTAIL,2),target=dummy(b,4,3);
  target.shield=2000;
  b.start();b.step(dt);
  const c=u.skill;
  advance(b,c.start+.99);
  same(target.shield,2000-c.power*1.6);
  same(target.hp,target.maxHp);
  advance(b,c.start+1.8);
  same(target.shield,2000-c.power*1.6);
  same(target.hp,target.maxHp-c.power*2.4);
});

test('a prepared heavy pea follows the shifted release cue through time stop and respects projectile guard',()=>{
  const b=make(),u=place(b,PEA,1),t=dummy(b,4,3);
  b.start();b.step(dt);
  const c=u.skill;
  advance(b,.15);
  assert.ok(b.projectiles.some(s=>s.castId===c.id&&s.launchedAt===undefined));
  b.applyStatus(u,EFFECTS.timeStop(.31));
  b.applyStatus(t,EFFECTS.projectileGuard(4,{reduction:.5}));
  advance(b,.50);
  assert.ok(!b.events.some(e=>e.type==='mouthRelease'&&e.castId===c.id));
  advance(b,1.03);
  const release=b.events.find(e=>e.type==='mouthRelease'&&e.castId===c.id);
  assert.ok(release&&Math.abs(release.at-(c.start+.27))<dt+1e-7);
  same(t.maxHp-t.hp,c.power);
});

test('each double-leaf pea stops after two physical contacts and the relay forms at its last contact',()=>{
  const b=make(),pea=place(b,PEA,2);
  const units=[2,3,4].map(col=>dummy(b,4,col));
  b.start();b.step(dt);
  const c=pea.skill;
  advance(b,c.end);
  for(const t of units.slice(0,2))same(t.maxHp-t.hp,4*c.power);
  same(units[2].hp,units[2].maxHp);

  const relay=make(),caster=place(relay,PEA,3),anchor=dummy(relay,4,3);
  relay.start();relay.step(dt);
  const cast=caster.skill,beats=OFFENSE_SPECS[PEA].stars[2].beats;
  advance(relay,cast.start+1.07);
  assert.deepEqual(cast.join,{x:anchor.x,beat:2});
  assert.ok(beats[0].speed<beats[1].speed&&beats[1].speed<beats[2].speed);
  advance(relay,cast.end);
  same(anchor.maxHp-anchor.hp,7*cast.power);
});
