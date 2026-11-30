import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES} from '../config.js';
import {EFFECTS,statusOf} from '../statuses.js';
import {NORMAL_STARS} from '../normal-zombie-skill.js';

const run=(b,t)=>{for(let i=0;i<Math.round(t*60);i++)b.step(1/60);};
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} ≠ ${expected}`);
function fixture(star,balance){
  const b=new Duel({ai:false,starter:false,balance});
  const z=b.addUnit('zombies','normal',star,4,5);
  z.speed=0;b.start();
  return {b,z};
}
function plant(b,z,distance,lane=z.lane,kind='pea'){
  const p=b.addUnit('plants',kind,1,lane,3);
  Object.assign(p,{x:z.x-distance*RULES.cell,hp:12000,maxHp:12000,damage:0,range:0,abilityId:'bite'});
  return p;
}

test('all zombie cards start automatic, correctly spaced demonstrations',()=>{
  for(const kind of ['normal','charger','shield','shell'])for(let star=1;star<=5;star++){
    const b=new Duel({training:true,starter:false,ai:false});
    b.configureLab({catalog:'zombies',kind,star});
    const z=b.demoHost;
    assert.equal(z.type,kind);assert.equal(z.star,star);assert.ok(b.plants.length);
    run(b,6.6);
    assert.ok(b.events.some(e=>e.type==='hit'||e.cue==='verdict'),kind+' '+star);
  }
});

test('normal damage rises through 150%, 300%, 500%, and 800% even with global criticals and echoes',()=>{
  for(const [index,total] of [1.5,3,5,8].entries()){
    const star=index+1,{b,z}=fixture(star,{criticalRate:100,directScale:2});
    const p=plant(b,z,star===3?2:.55),outside=plant(b,z,3.1);
    b.applyStatus(z,EFFECTS.afterimage(8));
    run(b,NORMAL_STARS[index].duration);
    near(p.maxHp-p.hp,z.damage*total);
    assert.equal(outside.hp,outside.maxHp);
    const hits=b.events.filter(e=>e.type==='hit'&&e.feedback==='normalSkill'&&e.id===p.id);
    assert.equal(hits.length,star>=3?5:1);
    assert.equal(b.events.filter(e=>e.type==='echoStrike').length,0);
    if(star===2)assert.ok(statusOf(p,'stun',b.time));
  }
});

test('rush stops at the first plant within its two-cell range and grants 40% attack speed',()=>{
  const {b,z}=fixture(3),start=z.x;
  const p=plant(b,z,1.4),q=plant(b,z,1.95),adjacent=plant(b,z,1,3);
  run(b,2.05);
  near(z.x,p.x+.7);
  assert.ok(start-z.x<=RULES.cell*2);
  assert.equal(q.hp,q.maxHp);assert.equal(adjacent.hp,adjacent.maxHp);
  const boost=statusOf(z,'frenzy',b.time);
  assert.equal(boost.attackRate,.4);near(boost.until-boost.started,4);
});

test('the fourth star finishes all five blows after lethal damage and can die again after the cast',()=>{
  const {b,z}=fixture(4),p=plant(b,z,.7),q=plant(b,z,.7,5);
  run(b,.3);
  b.hit(z,z.hp+30,{front:false,status:EFFECTS.stun(.8)});
  assert.equal(z.hp,1);
  run(b,2.56);
  assert.equal(z.meleeCast,undefined);
  for(const t of [p,q])near(t.maxHp-t.hp,z.damage*8);
  b.hit(z,5,{front:false});
  assert.equal(z.hp,0);
});

test('normal execution locks only the same lane up to three cells, stops at the blocker and commits at 2.9s',()=>{
  const {b,z}=fixture(5),source=z.x;
  const front=plant(b,z,1.3),edge=plant(b,z,3,z.lane,'nut'),far=plant(b,z,3.01),behind=plant(b,z,-.4),adjacent=plant(b,z,2,3);
  edge.shield=edge.classicWard=100000;
  b.applyStatus(edge,EFFECTS.barrier(10,{capacity:20000}));
  run(b,.33);
  const started=z.meleeCast.started;
  assert.ok(front.finaleLock&&edge.finaleLock);
  b.hit(front,1e5,{front:false});
  run(b,2.53);
  assert.equal(front.hp,1);
  assert.equal(edge.hp,edge.maxHp);
  assert.ok(source>z.x);
  near(z.x,front.x+.7);
  run(b,.14);
  assert.ok([front,edge].every(t=>t.hp===0));
  for(const t of [far,behind,adjacent])assert.equal(t.hp,t.maxHp);
  const deaths=b.events.filter(e=>e.meleeVerdict==='undeadVerdict');
  assert.equal(deaths.length,2);
  for(const e of deaths)near(e.at-started,2.9);
  run(b,.60);
  near(z.x,front.x+.7);
  near(z.meleeReadyAt-started,48.5);
});

test('defeating an execution caster releases its surviving targets with no duplicate verdict',()=>{
  const {b,z}=fixture(5),p=plant(b,z,2);
  run(b,1.16);
  assert.ok(p.finaleLock);
  b.hit(z,z.hp,{front:false});
  run(b,3.5);
  assert.equal(p.finaleLock,undefined);
  assert.equal(p.hp,p.maxHp);
  assert.ok(!b.events.some(e=>e.cue==='verdict'));
});
