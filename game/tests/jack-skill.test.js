import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES,cellX,laneZ} from '../config.js';
import {JACK,JACK_RETREAT,JACK_SKILLS,circusBombs,jackBlastAt} from '../jack-skill.js';
import {EFFECTS,statusOf} from '../statuses.js';

const equal=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ≈ ${b}`);
const lost=u=>u.maxHp-u.hp;
const events=(b,name)=>b.events.filter(event=>event.type===name);
function stepTo(b,end){while(b.time<end-1e-8)b.step(Math.min(.01,end-b.time));}
function finishRetreat(b,u){
  const {start,from,edge}=u.jackRetreat;
  stepTo(b,start+JACK_RETREAT.turn+Math.abs(edge-from)/JACK_RETREAT.speed+.01);
  equal(u.x,edge);
  assert.ok(!b.units.includes(u));
  assert.equal(events(b,'jackExit').filter(event=>event.id===u.id).length,1);
}
function fixture(star,lane=4){
  const b=new Duel({starter:false,ai:false}),u=b.addUnit('zombies',JACK,star,lane,5);
  u.speed=0;b.start();
  return {b,u,spec:JACK_SKILLS[star]};
}
function plant(b,lane,col){
  const u=b.addUnit('plants','pea',1,lane,col);
  Object.assign(u,{maxHp:100000,hp:100000,speed:0,cooldown:99});
  return u;
}

test('all five circus previews use deployable profiles and start the selected skill',()=>{
  for(let star=1;star<=5;star++){
    const b=new Duel({starter:false,ai:false});
    b.configureLab({catalog:'zombies',kind:JACK,star});
    b.step(.01);
    assert.equal(b.demoHost.jackCast?.star,star);
  }
});

test('one star waits 1.5 seconds, deals 150% in three by three, and only this cast kills the owner',()=>{
  const {b,u,spec}=fixture(1),front=plant(b,4,5),side=plant(b,5,4),out=plant(b,6,5),far=plant(b,4,3);
  front.x=u.x-.65;
  b.step(.01);
  const {start}=u.jackCast;
  stepTo(b,start+spec.duration-.01);
  equal(lost(front),0);
  assert.ok(u.hp>0);
  stepTo(b,start+spec.duration);
  equal(lost(front),u.damage*1.5);
  equal(lost(side),u.damage*1.5);
  equal(lost(out)+lost(far),0);
  assert.ok(!b.units.includes(u));
  assert.equal(events(b,'jackSelfBlast').length,1);
});

test('spring punch applies shared stun, then the owner turns and retires at the board edge',()=>{
  const {b,u,spec}=fixture(2),inside=plant(b,4,3),below=plant(b,5,4),rear=plant(b,4,2),x=u.x;
  b.step(.01);
  const {start}=u.jackCast;
  stepTo(b,start+spec.extend+.03);
  equal(lost(inside),0);
  stepTo(b,start+spec.duration);
  equal(lost(inside),u.damage*3.5);
  equal(lost(below)+lost(rear),0);
  equal(statusOf(inside,'stun',b.time).until-events(b,'jackPunch')[0].at,2);
  equal(u.x,x);
  assert.ok(b.units.includes(u)&&u.jackRetreat);
  const {edge,direction}=u.jackRetreat;
  assert.equal(edge,cellX(RULES.cols-1));
  assert.equal(u.direction,-direction);
  assert.ok(!b.targets(b.attackContext(inside)).includes(u));
  stepTo(b,b.time+JACK_RETREAT.turn+.15);
  assert.equal(u.direction,direction);
  assert.ok(u.x>x&&u.x<edge);
  finishRetreat(b,u);
  assert.equal(b.kills,0);
});

test('spring punch starts when the only target is exactly three tiles away',()=>{
  const {b,u,spec}=fixture(2),edge=plant(b,4,2);
  b.step(.01);
  assert.ok(u.jackCast);
  stepTo(b,u.jackCast.start+spec.reach+.01);
  equal(lost(edge),u.damage*3.5);
});

test('six miniboxes occupy three lanes, explode sequentially and apply fear to their targets',()=>{
  const {b,u,spec}=fixture(3),targets=[3,4,5].map(lane=>plant(b,lane,3));
  b.step(.01);
  const {start}=u.jackCast;
  stepTo(b,start+1.43);
  assert.equal(b.jackPayloads.length,6);
  assert.deepEqual([...new Set(b.jackPayloads.map(box=>box.lane))],[3,4,5]);
  const paused=b.jackPayloads[0].x;
  b.applyStatus(u,EFFECTS.stun(.2));
  assert.equal(u.jackCast,undefined);
  assert.ok(u.jackRetreat);
  stepTo(b,start+1.68);
  assert.ok(b.jackPayloads[0].x<paused);
  stepTo(b,start+2.92);
  const blasts=events(b,'jackMiniBlast');
  assert.equal(blasts.length,6);
  assert.ok(blasts.every((event,i)=>!i||event.at>blasts[i-1].at+.15));
  targets.forEach(target=>{
    equal(lost(target),u.damage*4);
    assert.equal(b.canAttack(target),false);
    assert.equal(b.canMove(target),true);
  });
  assert.equal(b.jackPayloads.length,0);
});

test('reflection consumes at most 30 ordinary shots and returns their original power and types through three lanes',()=>{
  const {b,u,spec}=fixture(4),targets=[3,4,5].map(lane=>plant(b,lane,3));
  b.step(.01);
  const {start}=u.jackCast,shooter=targets[1];
  for(let i=0;i<=spec.cap;i++){
    const x=u.x-.70;
    b.projectiles.push({id:b.nextId++,source:shooter.id,team:shooter.team,attack:b.attackContext(shooter),
      kind:i%3===0?'frost':'pea',ignited:i%3===1,lane:4,startLane:4,x,z:laneZ(4),direction:1,
      startX:x,mode:'bolt',t:0,damage:20});
  }
  b.stepShots(.01);
  assert.equal(u.jackCast.ammo.length,30);
  assert.equal(b.projectiles.length,1);
  assert.deepEqual(u.jackCast.ammo.slice(0,3).map(ammo=>ammo.element),['ice','fire','pea']);
  b.projectiles=[];
  stepTo(b,start+spec.reflect+.02);
  assert.equal(b.jackPayloads.length,30);
  assert.deepEqual([...new Set(b.jackPayloads.map(box=>box.lane))],[3,4,5]);
  assert.ok(b.jackPayloads.every(box=>box.power===30));
  stepTo(b,start+spec.duration);
  assert.equal(events(b,'jackReflectedHit').length,30);
  assert.ok(targets.every(target=>statusOf(target,'blind',b.time)));
  equal(u.x,cellX(5));
  finishRetreat(b,u);
  assert.equal(b.kills,0);
});

test('circus separates the landing, six laser ticks, twelve inward bomb blasts and the held global finale',()=>{
  const {b,u,spec}=fixture(5),center=plant(b,4,3),offStage=plant(b,8,0),x=u.x;
  b.step(.01);
  const {start}=u.jackCast;
  const bombs=circusBombs(u.jackCast);
  assert.equal(new Set(bombs.map(bomb=>`${bomb.x}:${bomb.lane}`)).size,12);
  assert.ok(bombs.every((bomb,i)=>!i||Math.abs(bomb.x-(cellX(0)+cellX(RULES.cols-1))/2)<=
    Math.abs(bombs[i-1].x-(cellX(0)+cellX(RULES.cols-1))/2)+1e-8));
  assert.ok(bombs.every((bomb,i)=>!i||bomb.hit-bombs[i-1].hit>=.125-1e-8));
  assert.ok(spec.openAt-spec.land>=.12);
  assert.ok(bombs.at(-1).hit<spec.collapse);
  assert.ok(spec.bowAt>jackBlastAt(spec)+spec.afterglow);
  stepTo(b,start+spec.land-.02);
  equal(lost(center),0);
  stepTo(b,start+spec.land);
  equal(lost(center),u.damage*3);
  stepTo(b,start+spec.holdAt+.18);
  equal(lost(offStage),0);
  assert.equal(events(b,'jackLaser').length,6);
  assert.equal(events(b,'jackBomb').length,12);
  assert.equal(events(b,'jackHold').length,1);
  assert.equal(events(b,'jackFinale').length,0);
  stepTo(b,start+jackBlastAt(spec));
  equal(lost(offStage),u.damage*8);
  equal(b.time-events(b,'jackHold')[0].at,.30);
  for(const [kind,duration] of [['stun',2],['fear',3],['burn',5]])
    equal(statusOf(offStage,kind,b.time).until-b.time,duration);
  assert.deepEqual([offStage.lane,offStage.x],[8,cellX(0)]);
  stepTo(b,start+spec.duration-.01);
  assert.ok(u.jackCast&&!u.jackRetreat);
  equal(u.x,x);
  stepTo(b,start+spec.duration);
  equal(u.x,x);
  assert.ok(b.units.includes(u)&&!u.jackCast);
  finishRetreat(b,u);
  assert.equal(b.kills,0);
});

test('the summon cell is available again when a higher star finishes its one performance',()=>{
  const {b,u}=fixture(3);
  plant(b,4,3);
  b.step(.01);
  const {start}=u.jackCast;
  stepTo(b,start+JACK_SKILLS[3].duration+.03);
  finishRetreat(b,u);
  assert.ok(!events(b,'death').some(event=>event.id===u.id));
  const replacement=b.addUnit('zombies',JACK,3,u.lane,u.col);
  b.step(.01);
  assert.ok(replacement.jackCast);
  assert.equal(events(b,'jackStart').length,2);
});
