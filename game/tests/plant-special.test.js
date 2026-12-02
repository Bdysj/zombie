import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {abilityInfo} from '../abilities.js';
import {cellX} from '../config.js';
import {BalanceRules} from '../balance.js';
import {EFFECTS,attackRate,statusOf} from '../statuses.js';
import {LILY,TORCH,COFFEE,MAGNET,UMBRELLA,IMITATER,BLOVER,CHERRY,KELP,GRAVE,HYPNO,ICE,
  SPECIAL_SPECS,SPECIAL_VERDICT,specialRank} from '../plant-special-specs.js';
import {finishTorchPea,torchPeaMultiplier,reflectSpecialLob} from '../plant-special.js';
import {finaleGesture,finaleContact} from '../plant-special-choreography.js';

const dt=1/120;
function go(b,end){
  while(b.time<end-1e-8)b.step(Math.min(dt,end-b.time));
}
const make=()=>{const b=new Duel({ai:false,starter:false});b.start();return b;};
function plant(b,kind,star=1,lane=4,col=1){return b.addUnit('plants',kind,star,lane,col);}
function enemy(b,kind='normal',lane=4,col=2){
  const t=b.addUnit('zombies',kind,1,lane,col);
  return Object.assign(t,{hp:10000,maxHp:10000,damage:0,speed:0,range:0,cooldown:100,
    rosterReadyAt:Infinity,balloonReadyAt:Infinity,meleeReadyAt:Infinity,diggerReadyAt:Infinity});
}
const near=(a,z)=>assert.ok(Math.abs(a-z)<1e-6,a+' ≠ '+z);

for(const [kind,{stars,once}] of Object.entries(SPECIAL_SPECS)){
  test(kind+' has five real tiers, scheduled effects and graphics events',()=>{
    assert.equal(new Set(stars.map((_,i)=>abilityInfo(kind,i+1).name)).size,5);
    for(const [i,s] of stars.entries()){
      const b=new Duel({ai:false,starter:false});
      b.configureLab({kind,star:i+1});
      go(b,.033);
      const u=b.demoHost,c=u.skill;
      assert.equal(c?.kind,kind);
      go(b,c.start+s.duration+.01);
      const events=b.events.filter(e=>e.castId===c.id);
      assert.equal(events.filter(e=>e.type==='skillEnd').length,1);
      assert.equal(u.specialDepartedUntil>b.time,once);
      if(i<4){
        assert.equal(events.filter(e=>e.type==='specialPlantBeat').length,s.hits.length);
        for(const spent of Object.values(c.paid))assert.ok(spent<=s.cap*c.power+1e-8);
      }else{
        const ev=events.find(e=>e.type===SPECIAL_VERDICT);
        near(ev.at-c.start,s.verdict);
        assert.equal(ev.victims.length,c.rite.targets.length);
        assert.ok(!b.units.some(t=>c.rite.targets.some(m=>m.id===t.id)&&t.hp>0));
      }
    }
  });
}

test('an unarmored target in the full hit path receives the fixed cap at every lower rank',()=>{
  const balance=new BalanceRules({directScale:2.25,criticalRate:100,criticalMultiplier:5,burnScale:4});
  for(const [kind,{stars}] of Object.entries(SPECIAL_SPECS))for(const [i,s] of stars.slice(0,4).entries()){
    const b=new Duel({ai:false,starter:false,balance});
    const u=plant(b,kind,i+1);
    const t=enemy(b,'classic-dr-zomboss');
    t.abilityId='bite';t.specialReadyAt=Infinity;
    b.start();
    go(b,.033);
    assert.ok(u.skill,kind);
    const c=u.skill;
    go(b,c.start+s.duration+.52);
    assert.ok(Math.abs(t.maxHp-t.hp-c.power*s.cap)<1e-6,
      kind+' '+(i+1)+': '+(t.maxHp-t.hp)+' ≠ '+c.power*s.cap);
  }
});

test('water base stays in its slot and prioritizes the damaged rider',()=>{
  const b=make(),pad=plant(b,LILY),rider=plant(b,'pea'),far=plant(b,'pea',1,3,1);
  rider.hp=260;far.hp=30;
  go(b,.61);
  near(rider.hp,278);near(far.hp,30);
  assert.equal(b.plantSlots(4,1).base,pad);
  assert.equal(b.plantSlots(4,1).main,rider);
});

test('coffee removes the longest eligible effect and respects special locks',()=>{
  const b=make(),coffee=plant(b,COFFEE),ally=plant(b,'pea',1,3,1),protectedAlly=plant(b,'pea',1,5,1);
  protectedAlly.frostPrison={until:10};
  b.applyStatus(ally,EFFECTS.stun(2));b.applyStatus(ally,EFFECTS.freeze(3));
  b.applyStatus(protectedAlly,EFFECTS.stun(4));
  go(b,1.25);
  assert.ok(statusOf(ally,'stun',b.time));
  assert.equal(statusOf(ally,'freeze',b.time),undefined);
  assert.ok(statusOf(protectedAlly,'stun',b.time));
  assert.equal(coffee.hp,0);
});

test('coffee boosts primary attacks without accelerating resource clocks',()=>{
  const b=make();
  plant(b,COFFEE,3);
  const ally=plant(b,'classic-sunflower',1,3,1);
  enemy(b);
  go(b,2.58);
  near(attackRate(ally,b.time),1.20);
  near(attackRate(ally,b.time,false),1);
});

test('same-team disposable cards wait and share cooldown without consuming a waiting body',()=>{
  const b=make(),first=plant(b,CHERRY),second=plant(b,CHERRY,2,3,1);
  enemy(b);
  go(b,1.40);
  assert.equal(first.hp,0);
  assert.ok(second.hp>0);
  assert.equal(second.skill,undefined);
  const due=b.specialReady.plants[CHERRY];
  go(b,due-.01);
  assert.ok(!second.skill);
  go(b,due+.025);
  assert.equal(second.skill?.kind,CHERRY);
});

test('umbrella rewrites a real lob once and pays the landing to its own budget',()=>{
  const b=make(),u=plant(b,UMBRELLA),ally=plant(b,'nut',1,4,0),shooter=enemy(b,'classic-catapult-zombie',4,4);
  const shot={mode:'almanacArc',source:shooter.id,targetX:ally.x,lane:ally.lane,team:'zombies',
    attack:{source:shooter.id,targetTeam:'plants'}};
  assert.equal(reflectSpecialLob(b,shot,ally),true);
  assert.equal(reflectSpecialLob(b,shot,ally),false);
  assert.equal(reflectSpecialLob(b,{...shot,specialReflected:false},ally),false);
  assert.equal(shooter.hp,shooter.maxHp);
  go(b,.67);
  assert.ok(b.projectiles.some(p=>p.specialPlant&&p.team==='plants'&&p.source===u.id));
  go(b,1.03);
  assert.equal(shooter.hp,shooter.maxHp-40);
  assert.equal(ally.hp,ally.maxHp);
});

test('umbrella guard changes projectile damage and leaves direct damage alone',()=>{
  const b=make(),u=plant(b,UMBRELLA,3),ally=plant(b,'pea',1,3,1);
  enemy(b);
  go(b,2.57);
  assert.equal(statusOf(ally,'projectileGuard',b.time).reduction,.25);
  const base=ally.hp;
  b.hit(ally,40,{projectile:true});near(base-ally.hp,30);
  b.hit(ally,40);near(base-ally.hp,70);
  assert.ok(u.hp>0);
});

test('imitater keeps identity and snapshots distinct friendly forms without using their abilities',()=>{
  const b=make(),u=plant(b,IMITATER,3);
  const sample=plant(b,'classic-sunflower',1,4,0);
  plant(b,'classic-sunflower',1,3,0);
  const second=plant(b,'nut',1,5,1);
  const hp=u.hp;
  enemy(b);
  go(b,.08);
  assert.deepEqual(u.skill.samples,[{id:sample.id,kind:sample.kind},{id:second.id,kind:second.kind}]);
  go(b,3.10);
  assert.equal(u.kind,IMITATER);
  assert.equal(u.nativeAbility,IMITATER);
  assert.equal(u.hp,hp);
});

test('magnet strips only the permitted number of items and never strips during a fifth-star lead-in',()=>{
  const b=make();
  plant(b,MAGNET,2);
  const targets=[enemy(b,'classic-buckethead',4),enemy(b,'classic-buckethead',3),enemy(b,'classic-buckethead',5)];
  go(b,.69);
  assert.equal(targets.filter(t=>!t.shield).length,2);
  const c=make();
  plant(c,MAGNET,5);
  const boss=enemy(c,'classic-buckethead'),shield=boss.shield;
  go(c,5.82);
  assert.equal(boss.shield,shield);
  assert.ok(boss.hp>0);
});

test('torch passive bumps only the first post-verdict pea from each source',()=>{
  const b=make(),u=plant(b,TORCH,5);
  enemy(b);
  go(b,5.9);
  assert.equal(torchPeaMultiplier(b,u,{source:77,normalAttack:true}),1.75);
  assert.equal(torchPeaMultiplier(b,u,{source:77,normalAttack:true}),1.5);
  assert.equal(torchPeaMultiplier(b,u,{source:78,normalAttack:false}),1.5);
  assert.equal(torchPeaMultiplier(b,u,{source:78,normalAttack:true}),1.75);
});

test('graves clear removable local craters but preserve the shared deep crater',()=>{
  const b=make();
  plant(b,GRAVE,5);enemy(b);
  const makeCrater=(id,col,extras)=>({id,col,x:cellX(col),lane:4,until:40,contacts:[],...extras});
  // Insert at execution so the active deep crater does not prohibit initial deployment.
  go(b,5.86);
  b.doomCraters.push(makeCrater(100,4),makeCrater(101,6,{removable:false}),makeCrater(102,5,{full:true}));
  go(b,6.02);
  assert.deepEqual(b.doomCraters.map(t=>t.id),[101,102]);
});

test('hypnotized units keep their identity and restore their skill clock if the caster is interrupted',()=>{
  const b=make(),u=plant(b,HYPNO),t=enemy(b,'normal'),boss=enemy(b,'classic-dr-zomboss',4,3);
  t.meleeReadyAt=41;t.cooldown=2;
  go(b,.51);
  assert.equal(t.team,'plants');
  assert.equal(t.type,'normal');
  assert.equal(boss.team,'zombies');
  const charm=t.reserveCharm;
  b.applyStatus(u,EFFECTS.stun(2));
  assert.equal(t.team,'zombies');
  assert.equal(t.reserveCharm,undefined);
  near(t.meleeReadyAt,41+b.time-charm.started);
});

test('ice recruits no new victims after locking, then chills later entrants once',()=>{
  const b=make(),u=plant(b,ICE,5),target=enemy(b),s=specialRank(ICE,5);
  go(b,.10);
  const late=enemy(b,'normal',1,5),cast=u.skill;
  go(b,cast.start+s.verdict+.05);
  assert.equal(target.hp,0);
  assert.equal(late.hp,late.maxHp);
  assert.equal(statusOf(late,'slow',b.time),undefined);
  const entrant=enemy(b,'normal',2,5);
  go(b,b.time+.02);
  const status=statusOf(entrant,'slow',b.time);
  assert.equal(status.speedFactor,.55);
  go(b,status.until+.02);
  assert.equal(statusOf(entrant,'slow',b.time),undefined);
});

test('overlapping fifth-star claims wait, pay one death and resolve in cast ID order',()=>{
  const b=make(),a=plant(b,LILY,5),z=plant(b,TORCH,5,3,1);
  const boss=enemy(b,'classic-dr-zomboss');
  boss.shield=50000;
  go(b,.08);
  const ids=[a.skill.id,z.skill.id].sort((x,y)=>x-y);
  assert.deepEqual(boss.finaleLock.claims.map(c=>c.id),ids);
  b.hit(boss,100000,{execute:true,vanished:true});
  assert.equal(boss.hp,1);
  go(b,5.9);
  assert.equal(boss.hp,0);
  const verdicts=b.events.filter(e=>e.type===SPECIAL_VERDICT);
  assert.deepEqual(verdicts.map(e=>e.castId),ids);
  assert.deepEqual(verdicts.map(e=>e.victims.length),[1,0]);
  assert.equal(b.events.filter(e=>e.type==='death'&&e.id===boss.id).length,1);
});

test('the charged pea spends the torch burn budget once before the coal reaches the target',()=>{
  const b=make(),u=plant(b,TORCH,2),target=enemy(b,'normal',4,5);
  go(b,.48);
  const c=u.skill;
  assert.ok(b.projectiles.some(p=>p.castId===c.id));
  const pea={source:77,normalAttack:true};
  assert.equal(torchPeaMultiplier(b,u,pea),1.5);
  finishTorchPea(b,pea,target);
  go(b,1.02);
  near(target.maxHp-target.hp,2*c.power);
  go(b,2.22);
  near(target.maxHp-target.hp,4*c.power);
});

test('a pair of captured lobs gets a separate return on each second-star beat',()=>{
  const b=make(),u=plant(b,UMBRELLA,2),ally=plant(b,'nut',1,4,0);
  const shooter=enemy(b,'classic-catapult-zombie',4,4),shot=()=>({mode:'almanacArc',source:shooter.id,
    targetX:ally.x,lane:ally.lane,team:'zombies',attack:{targetTeam:'plants'}});
  assert.ok(reflectSpecialLob(b,shot(),ally));
  assert.ok(reflectSpecialLob(b,shot(),ally));
  const c=u.skill;
  go(b,1.20);
  near(shooter.maxHp-shooter.hp,1.6*c.power);
  go(b,1.90);
  const launches=b.events.filter(e=>e.castId===c.id&&e.type==='specialPlantLaunch');
  assert.deepEqual(launches.map(e=>e.index),[0,1]);
  near(shooter.maxHp-shooter.hp,4*c.power);
});

test('the umbrella returns harmlessly toward the board edge when the lob has no legal target',()=>{
  const b=make(),u=plant(b,UMBRELLA),ally=plant(b,'nut',1,4,0),shooter=enemy(b,'normal',4,6);
  const shot={mode:'almanacArc',source:shooter.id,targetX:ally.x,lane:ally.lane,team:'zombies',
    attack:{targetTeam:'plants'}};
  assert.ok(reflectSpecialLob(b,shot,ally));
  const c=u.skill;
  go(b,.7);
  assert.ok(b.events.some(e=>e.type==='specialPlantLaunch'&&e.castId===c.id&&e.target.id===undefined));
  go(b,1.1);
  near(shooter.hp,shooter.maxHp);
});

test('the fifth-star umbrella catches a lob during the hold and sends it back on release',()=>{
  const b=make(),u=plant(b,UMBRELLA,5),ally=plant(b,'nut',1,4,0),shooter=enemy(b,'normal',4,6);
  const s=specialRank(UMBRELLA,5);
  go(b,.05);
  const c=u.skill;
  go(b,c.start+s.hold+.07);
  const shot={mode:'almanacArc',source:shooter.id,targetX:ally.x,lane:ally.lane,team:'zombies',
    attack:{targetTeam:'plants'}};
  assert.ok(reflectSpecialLob(b,shot,ally));
  assert.ok(!b.events.some(e=>e.type==='specialPlantLaunch'&&e.castId===c.id));
  go(b,c.start+s.resume+.03);
  const launch=b.events.find(e=>e.type==='specialPlantLaunch'&&e.castId===c.id);
  assert.ok(launch.at>=c.start+s.resume-1e-8);
  assert.equal(launch.target.id,shooter.id);
  go(b,c.start+s.verdict-.01);
  near(shooter.hp,shooter.maxHp);
  go(b,c.start+s.edges[4]-.02);
  assert.equal(statusOf(ally,'projectileGuard',b.time),undefined);
  go(b,c.start+s.edges[4]+.02);
  assert.equal(statusOf(ally,'projectileGuard',b.time).reduction,.60);
});

test('wind and kelp use legal board motion and keep their damage caps',()=>{
  for(const [kind,star,sign] of [[BLOVER,3,1],[KELP,1,-1]]){
    const b=make(),u=plant(b,kind,star),t=enemy(b,'normal',4,2);
    const origin=t.x;
    go(b,.04);
    const c=u.skill;
    go(b,c.start+specialRank(kind,star).duration+.1);
    assert.ok((t.x-origin)*sign>.1,kind);
    near(t.maxHp-t.hp,c.power*specialRank(kind,star).cap);
  }
});

test('the third-rank and fourth-rank grave casts consume at most four and six local craters',()=>{
  for(const [star,limit] of [[3,4],[4,6]]){
    const b=make(),u=plant(b,GRAVE,star);
    enemy(b);
    b.doomCraters=Array.from({length:9},(_,i)=>({id:300+i,col:i%3,x:cellX(i%3),lane:3+(i/3|0),until:25,contacts:[]}));
    go(b,.04);
    const c=u.skill;
    go(b,c.start+specialRank(GRAVE,star).duration+.1);
    assert.equal(b.events.filter(e=>e.castId===c.id&&e.style==='fill').length,limit);
    assert.equal(b.doomCraters.length,9-limit);
  }
});

test('hypno animates the converted attacker and substitutes a projection if it falls before the next beat',()=>{
  const b=make(),u=plant(b,HYPNO,2),converted=enemy(b,'normal'),boss=enemy(b,'classic-dr-zomboss',5,2);
  go(b,.72);
  const c=u.skill;
  near(converted.reserveCharm.attackAt,b.events.find(e=>e.castId===c.id&&e.type==='specialPlantBeat').at);
  b.hit(converted,converted.hp,{execute:true});
  go(b,1.52);
  assert.deepEqual(b.events.filter(e=>e.castId===c.id&&e.type==='specialPlantBeat').map(e=>e.proxies[0].proxy),[false,true]);
  near(boss.maxHp-boss.hp,4*c.power);
});

test('each fifth-star contact advances from a held pose to the verdict without starting recovery early',()=>{
  for(const {theme,stars} of Object.values(SPECIAL_SPECS)){
    const s=stars[4];
    near(s.resume-s.hold,.3);
    assert.deepEqual(finaleGesture(theme,s.hold,s),finaleGesture(theme,s.resume-.001,s));
    assert.equal(finaleContact(s.resume-.01,s).reach,0);
    assert.equal(finaleContact(s.verdict-.01,s).rebound,0);
    assert.equal(finaleContact(s.verdict,s).reach,1);
    assert.notDeepEqual(finaleGesture(theme,s.verdict,s),finaleGesture(theme,s.hold,s));
  }
});
