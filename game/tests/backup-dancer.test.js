import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {BACKUP_DANCER,DANCE} from '../backup-dancer-skill.js';
import {RULES} from '../config.js';
import {columnAt} from '../board-occupancy.js';
import {EFFECTS,attackRate,statusOf} from '../statuses.js';

const step=1/120;
function match(star,lane=4){
  const b=new Duel({starter:false,ai:false});
  const u=b.addUnit('zombies',BACKUP_DANCER,star,lane,4);
  b.start();
  return {b,u};
}

function unit(b,u,row,offset,team='plants'){
  const x=u.x+offset,z=b.addUnit(team,team==='plants'?'pea':'normal',1,u.lane+row,columnAt(x));
  Object.assign(z,{x,hp:5000,maxHp:5000,speed:0,cooldown:60});
  return z;
}

function advance(b,time){while(b.time<time-1e-8)b.step(step);}
const damage=target=>target.maxHp-target.hp;
const equal=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} ≈ ${b}`);

test('first star resolves only on the punch, then stands on the same tile with a four-second cooldown',()=>{
  const {b,u}=match(1),target=unit(b,u,0,-.72),other=unit(b,u,1,-.6),origin=u.x;
  b.step(step);
  const {start}=u.danceCast;
  advance(b,start+.48);
  equal(damage(target),0);
  advance(b,start+.50);
  equal(damage(target),u.damage*1.5);
  equal(damage(other),0);
  advance(b,start+.80);
  assert.equal(u.danceCast,undefined);
  equal(u.danceReadyAt-b.time,4);
  equal(u.x,origin);
});

test('second-star sweep and stomp hit the nearby area separately for 200% combined',()=>{
  const {b,u}=match(2),target=unit(b,u,-1,-.4),rear=unit(b,u,0,.6),far=unit(b,u,2,0),startX=u.x;
  b.step(step);
  const {start}=u.danceCast;
  advance(b,start+.54);
  equal(damage(target),u.damage);
  equal(damage(rear),u.damage);
  advance(b,start+1.06);
  equal(damage(target),u.damage*2);
  equal(damage(rear),u.damage*2);
  equal(damage(far),0);
  equal(u.x,startX);
  advance(b,start+DANCE[2].duration);
  equal(u.danceReadyAt-b.time,8);
});

test('third star reaches at most 1.25 cells and stops in front to kick, then keeps its new position',()=>{
  for(const offset of [-1.36,-2.39]){
    const {b,u}=match(3),target=unit(b,u,0,offset),origin=u.x;
    b.step(step);
    const {start}=u.danceCast;
    advance(b,start+1.16);
    assert.ok(origin>u.x&&u.x>target.x);
    equal(origin-u.x,Math.min(RULES.cell*1.25,Math.abs(offset)-DANCE[3].slide.clearance));
    equal(damage(target),0);
    advance(b,start+1.39);
    equal(damage(target),u.damage*2.5);
    const slow=statusOf(target,'attackSlow',b.time);
    equal(slow.attackRate,.2);
    equal(slow.until-slow.started,2);
    const landed=u.x;
    advance(b,start+1.8);
    equal(u.danceReadyAt-b.time,12);
    equal(u.x,landed);
  }
});

test('fourth star keeps its three-row damage, slow and ally tempo',()=>{
  const {b,u}=match(4),main=unit(b,u,0,-.68),outer=unit(b,u,-1,-2),far=unit(b,u,2,0);
  const ally=unit(b,u,1,.6,'zombies'),otherAlly=unit(b,u,2,1.6,'zombies'),startX=u.x,spec=DANCE[4];
  b.step(step);
  const {start}=u.danceCast;
  advance(b,start+spec.hits.at(-1).at+.02);
  const beats=b.events.filter(event=>event.type==='dancerBeat'&&event.id===u.id);
  assert.equal(beats.length,spec.hits.length);
  for(const target of [main,outer]){
    equal(damage(target),u.damage*spec.hits.reduce((sum,hit)=>sum+hit.power,0));
    equal(attackRate(target,b.time),1-spec.slow.rate);
    const slow=statusOf(target,'attackSlow',b.time);
    equal(slow.started,beats[0].at);
    equal(slow.until-beats.at(-1).at,spec.slow.duration);
  }
  equal(damage(far),0);
  const frenzy=statusOf(ally,'frenzy',b.time);
  equal(frenzy.until-frenzy.started,5);
  equal(attackRate(ally,b.time),1+spec.buff.rate);
  equal(attackRate(otherAlly,b.time),1);
  advance(b,start+spec.duration);
  equal(u.x,startX);
  equal(u.danceReadyAt-b.time,spec.cooldown);
});

test('encore holds all three rows until the last column and then executes them together',()=>{
  const {b,u}=match(5),main=unit(b,u,0,-.68),outer=unit(b,u,-1,-2),far=unit(b,u,2,0);
  const ally=unit(b,u,1,.60,'zombies'),spec=DANCE[5],origin=u.x;
  outer.invulnerable=true;
  b.applyStatus(outer,EFFECTS.barrier(10,{capacity:1e9}));
  b.step(step);
  const {start}=u.danceCast;
  assert.ok(main.finaleLock&&outer.finaleLock);
  advance(b,start+spec.hits.at(-1).at+.02);
  equal(damage(main),0);equal(damage(outer),0);
  equal(attackRate(ally,b.time),1+spec.buff.rate);
  b.hit(main,1e6,{front:false});
  const verdict=start+spec.show.land+spec.show.columns*2;
  advance(b,verdict-step);
  assert.equal(main.hp,1);assert.equal(outer.hp,outer.maxHp);
  advance(b,verdict);
  assert.equal(main.hp,0);assert.equal(outer.hp,0);equal(damage(far),0);
  assert.deepEqual(b.events.filter(e=>e.type==='dancerFinale').map(e=>e.lane),[4,3,5]);
  for(const event of b.events.filter(e=>e.meleeVerdict==='danceVerdict'))equal(event.at,verdict);
  advance(b,start+spec.duration);
  equal(u.x,origin);equal(u.danceReadyAt-b.time,spec.cooldown);
  b.step(step);
  assert.ok(u.x<origin);
});

test('interrupting the encore restores lethal damage and clears all pending marks',()=>{
  const {b,u}=match(5),main=unit(b,u,0,-.68),outer=unit(b,u,-1,-2);
  advance(b,.22);
  b.hit(main,1e6,{front:false});
  assert.equal(main.hp,1);
  b.applyStatus(u,EFFECTS.stun(7));
  assert.equal(main.hp,0);
  assert.equal(outer.finaleLock,undefined);
  assert.equal(outer.hp,outer.maxHp);
  advance(b,4.6);
  assert.ok(!b.events.some(e=>e.type==='judgmentVerdict'));
});

test('time stasis preserves an active dance pose and resumes the pending strike',()=>{
  const {b,u}=match(3),target=unit(b,u,0,-1.60),initial=u.x,spec=DANCE[3];
  b.step(step);
  advance(b,u.danceCast.start+spec.slide.start+.15);
  const cast=u.danceCast,before=u.x;
  assert.ok(initial>before&&before>target.x+spec.slide.clearance);
  b.applyStatus(u,EFFECTS.timeStop(.5));
  const origin=cast.start;
  advance(b,b.time+.4);
  equal(u.x,before);
  equal(cast.start-origin,.4);
  equal(damage(target),0);
  advance(b,origin+.5+spec.hits[0].at-step);
  equal(u.x,target.x+spec.slide.clearance);
  equal(damage(target),0);
  advance(b,origin+.5+spec.hits[0].at);
  equal(damage(target),u.damage*2.5);
});
