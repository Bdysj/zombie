import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES,cellX} from '../config.js';
import {MELON,MELON_STARS,WINTER_MELON,MELON_THROW_TIME,MELON_RECOVERY,MELON_RELEASE_FRAME,melonArc,melonInfo,melonThrowFrame} from '../melon-skill.js';
import {EFFECTS,defenseFactor,statusOf} from '../statuses.js';

const FRAME=1/120;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} expected ${b}`);
const advance=(battle,end)=>{
  while(battle.time+1e-8<end)battle.step(Math.min(FRAME,end-battle.time));
};
const events=(b,kind)=>b.events.filter(e=>e.type===kind);
const damage=(b,u,feedback)=>events(b,'hit').filter(e=>e.id===u.id&&(!feedback||e.feedback===feedback))
  .reduce((sum,e)=>sum+e.damageAmount,0);

function fixture(kind,star,balance){
  const b=new Duel({starter:false,ai:false,balance});
  const caster=b.addUnit('plants',kind,star,4,1);
  b.start();
  return {b,caster};
}

function target(b,lane,col,kind='normal'){
  const zombie=b.addUnit('zombies',kind,1,lane,col);
  Object.assign(zombie,{hp:100000,maxHp:100000,speed:0,range:0,damage:0,cooldown:100,meleeReadyAt:100});
  return zombie;
}

for(const kind of [MELON,WINTER_MELON]){
  test(kind+' defines five ascending caps and resolves heavy fruit only on impact',()=>{
    const {b,caster}=fixture(kind,1),main=target(b,4,3),neighbor=target(b,5,3),outside=target(b,6,3);
    const specs=MELON_STARS[kind],s=specs[0];
    assert.deepEqual(specs.map(s=>s.limit??Infinity),[2,4,7,12,Infinity]);
    assert.equal(new Set(specs.map((_,i)=>melonInfo(kind,i+1).name)).size,5);
    advance(b,FRAME);
    const {flights,start}=caster.skill,shot=flights[0];
    close(shot.size**3,2);
    assert.ok(melonArc(shot,(shot.start+shot.end)/2).y>2);
    advance(b,start+s.impact-FRAME);
    assert.equal(main.hp,main.maxHp);
    advance(b,start+s.impact);
    close(damage(b,main,'melonHeavy'),caster.damage*2);
    close(damage(b,neighbor,'melonHeavy'),caster.damage*2);
    assert.equal(outside.hp,outside.maxHp);
    const kindOfStatus=kind===MELON?'stun':'slow',state=statusOf(main,kindOfStatus,b.time);
    close(state.until-b.time,kind===MELON?.5:3);
    if(kind===WINTER_MELON)close(state.speedFactor,.6);
    close(caster.melonReadyAt,start+1.2+5);
  });

  test(kind+' splits at the apex into eight physical paths and caps overlapping contacts',()=>{
    const {b,caster}=fixture(kind,2,{directScale:2,criticalRate:100});
    const main=target(b,4,3),outOfRow=target(b,6,3),tooFar=target(b,4,6);
    advance(b,FRAME);
    const {start,flights}=caster.skill,s=MELON_STARS[kind][1],whole=flights[0];
    assert.equal(flights.filter(f=>f.from===whole.to).length,8);
    advance(b,start+s.split);
    assert.equal(events(b,'melonImpact').filter(e=>e.style==='split').length,1);
    assert.equal(main.hp,main.maxHp);
    advance(b,start+s.duration);
    assert.equal(events(b,'melonImpact').filter(e=>e.style==='fragment').length,8);
    assert.ok(damage(b,main)>0&&damage(b,main)<=caster.damage*4+1e-7);
    assert.equal(outOfRow.hp,outOfRow.maxHp);
    assert.equal(tooFar.hp,tooFar.maxHp);
    if(kind===MELON)close(defenseFactor(main,b.time),.8);
    else{
      assert.ok(statusOf(main,'freeze',b.time));
      close(statusOf(main,'slow',b.time).speedFactor,.5);
      assert.equal(events(b,'melonFracture').length,1);
    }
  });

  test(kind+' four-star phases spend separate 500, 400 and 300 percent budgets',()=>{
    const {b,caster}=fixture(kind,4),front=target(b,4,4),rear=target(b,5,0),outside=target(b,6,4);
    advance(b,FRAME);
    const s=MELON_STARS[kind][3],start=caster.skill.start;
    advance(b,start+s.finish);
    for(const t of [front,rear]){
      const marks=kind===MELON?['melonBarrages','melonRoll','melonCannonFinale']:['glacialTrain','glacialStorm','glacialAvalanche'];
      marks.forEach((m,i)=>close(damage(b,t,m),caster.damage*(5-i)));
      close(damage(b,t),caster.damage*12);
      close(defenseFactor(t,b.time),.5);
      if(kind===MELON)close(statusOf(t,'stun',b.time).until-b.time,2);
      else close(statusOf(t,'freeze',b.time).until-b.time,4);
    }
    assert.equal(outside.hp,outside.maxHp);
    assert.deepEqual([caster.lane,caster.col,caster.x],[4,1,cellX(1)]);
    if(kind===WINTER_MELON){
      advance(b,start+s.finish+4+FRAME);
      const slow=statusOf(front,'slow',b.time);
      close(slow.speedFactor,.4);
      close(slow.until-(start+s.finish+4),5);
    }
  });

  test(kind+' fifth-star keeps Boss and lethal casualties alive until the exact verdict',()=>{
    const {b,caster}=fixture(kind,5);
    const boss=target(b,0,6,'classic-dr-zomboss'),held=target(b,8,5);
    boss.invulnerable=true;boss.shield=boss.classicWard=1e8;
    b.applyStatus(boss,EFFECTS.barrier(12,{capacity:1e8}));
    b.applyStatus(boss,EFFECTS.lastStand(12));
    advance(b,FRAME);
    const rite=b.melonRites[0],s=MELON_STARS[kind][4],late=target(b,2,6);
    close(s.release-s.hold,.3);
    assert.deepEqual(rite.targets.map(t=>t.id),[boss.id,held.id]);
    b.hit(held,held.hp+1,{source:caster.id,execute:true,vanished:true});
    assert.equal(held.hp,1);
    advance(b,rite.verdict-FRAME);
    assert.ok(held.hp===1&&boss.hp===boss.maxHp);
    assert.equal(events(b,'death').length,0);
    assert.ok(!b.canMove(held)&&!b.canAttack(boss));
    advance(b,rite.verdict);
    const deaths=events(b,'death');
    assert.deepEqual(deaths.map(e=>e.id),[boss.id,held.id]);
    for(const death of deaths)close(death.at-rite.start,s.verdict);
    assert.equal(late.hp,late.maxHp);
    assert.ok(!late.finaleLock);
    assert.deepEqual([caster.lane,caster.col,caster.x],[4,1,cellX(1)]);
    close(caster.melonReadyAt,rite.end+60);
    if(kind===WINTER_MELON){
      advance(b,rite.end-FRAME);
      const entering=target(b,6,6);
      entering.x=RULES.spawnX+.45;
      advance(b,rite.end);
      assert.ok(!statusOf(late,'slow',b.time));
      assert.ok(!statusOf(entering,'slow',b.time));
      entering.x=RULES.spawnX-.01;
      const next=target(b,7,6);
      advance(b,rite.end+FRAME);
      const slow=statusOf(next,'slow',b.time);
      close(slow.speedFactor,.4);close(slow.until-b.time,6);
      close(statusOf(entering,'slow',b.time).speedFactor,.4);
      assert.equal(next.hp,next.maxHp);
      assert.ok(!next.finaleLock);
      advance(b,rite.end+6+FRAME);
      const later=target(b,8,6);
      advance(b,rite.end+6+2*FRAME);
      assert.ok(!statusOf(later,'slow',b.time));
    }
  });

  test(kind+' interruption releases the lock and settles deferred lethals exactly once',()=>{
    const {b,caster}=fixture(kind,5),held=target(b,4,3),survivor=target(b,5,3);
    survivor.hp=.45;
    advance(b,FRAME);
    b.hit(held,held.hp+1,{source:caster.id,execute:true,vanished:true});
    b.applyStatus(caster,EFFECTS.stun(1));
    assert.equal(survivor.hp,.45);
    assert.equal(survivor.finaleLock,undefined);
    assert.equal(held.hp,0);
    assert.deepEqual(events(b,'death').map(e=>e.id),[held.id]);
    advance(b,.5);
    assert.equal(events(b,'melonVerdict').length,0);
  });
}

test('three summer fruit tracks bounce, push at most half a tile and burst together',()=>{
  const {b,caster}=fixture(MELON,3),near=target(b,4,3),outside=target(b,6,5);
  const startX=near.x;
  advance(b,FRAME);
  const {start,flights}=caster.skill,s=MELON_STARS[MELON][2];
  assert.equal(flights.length,12);
  advance(b,start+s.finish);
  const impacts=events(b,'melonImpact');
  assert.equal(impacts.filter(e=>e.style==='bounce').length,9);
  const final=impacts.filter(e=>e.style==='bounceBurst');
  assert.equal(final.length,3);
  for(const impact of final)close(impact.at-start,s.finish);
  assert.ok(near.x>startX);
  close(near.x-startX,RULES.cell*.5);
  close(defenseFactor(near,b.time),.7);
  assert.ok(damage(b,near)<=caster.damage*7+1e-7);
  assert.equal(outside.hp,outside.maxHp);
});

test('winter infection propagates over separate beats and fractures only within three cells',()=>{
  const {b,caster}=fixture(WINTER_MELON,3);
  const near=target(b,4,3),next=target(b,5,3),relay=target(b,6,3),far=target(b,8,3);
  advance(b,FRAME);
  const start=caster.skill.start,s=MELON_STARS[WINTER_MELON][2];
  advance(b,start+s.impact+FRAME);
  assert.equal(events(b,'melonLink').length,1);
  assert.equal(near.id,events(b,'melonLink')[0].target);
  advance(b,start+s.finish);
  assert.deepEqual(events(b,'melonLink').map(e=>e.target),[near.id,next.id,relay.id]);
  for(const zombie of [near,next,relay]){
    close(damage(b,zombie),caster.damage*7);
    assert.ok(statusOf(zombie,'freeze',b.time));
    close(defenseFactor(zombie,b.time),.7);
  }
  assert.equal(far.hp,far.maxHp);
});

test('both melon types at every star release a single basic shot on the empty-basket frame',()=>{
 for(const kind of [MELON,WINTER_MELON])for(let star=1;star<=5;star++){
  const {b,caster}=fixture(kind,star);
  target(b,4,3);
  caster.melonReadyAt=Infinity;
  for(let i=0;i<35;i++)b.step(1/60);
  const pending=caster.almanacCast;
  assert.ok(pending);
  assert.equal(b.events.filter(e=>e.type==='fire'&&e.source===caster.id).length,0);
  assert.ok(melonThrowFrame(b.time-pending.started,MELON_THROW_TIME,MELON_THROW_TIME,MELON_RECOVERY)<MELON_RELEASE_FRAME);
  b.step(pending.until-b.time);
  const fired=b.events.filter(e=>e.type==='fire'&&e.source===caster.id);
  assert.equal(fired.length,1);
  assert.ok(melonThrowFrame(fired[0].at-pending.started,MELON_THROW_TIME,MELON_THROW_TIME,MELON_RECOVERY)>=MELON_RELEASE_FRAME);
 }
});
