import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES,cellX} from '../config.js';
import {FLAG,FLAG_SKILLS} from '../flag-skill.js';
import {EFFECTS,statusOf} from '../statuses.js';

const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} ≈ ${expected}`);
const lost=unit=>unit.maxHp-unit.hp;
const events=(b,type)=>b.events.filter(event=>event.type===type);
const advance=(b,to)=>{while(b.time<to-1e-8)b.step(Math.min(.01,to-b.time));};

function add(b,team,kind,lane,col,options={}){
  return Object.assign(b.addUnit(team,kind,1,lane,col),{speed:0,cooldown:200,hp:100000,maxHp:100000,...options});
}

function fixture(star){
  const b=new Duel({starter:false,ai:false});
  const u=add(b,'zombies',FLAG,4,6,{star});
  return {b,u,s:FLAG_SKILLS[star],begin(){b.start();b.step(.01);assert.equal(u.flagCast?.star,star);return u.flagCast.start;}};
}

test('all five flag library previews cast the correct rank',()=>{
  for(let star=1;star<=5;star++){
    const b=new Duel({starter:false,ai:false});
    b.configureLab({catalog:'zombies',kind:FLAG,star});
    b.step(.01);
    assert.equal(b.demoHost.flagCast?.star,star);
  }
});

test('the vanguard wave advances three tiles and hits each target once, with a localized move buff',()=>{
  const {b,u,s,begin}=fixture(1),one=add(b,'plants','pea',4,5),three=add(b,'plants','pea',4,3);
  const away=add(b,'plants','pea',4,2),other=add(b,'plants','pea',3,5);
  const ally=add(b,'zombies','normal',5,5),remote=add(b,'zombies','normal',0,6);
  const start=begin();
  advance(b,start+.67);
  near(lost(one),u.damage*2);near(lost(three),0);
  advance(b,start+s.duration);
  near(lost(three),u.damage*2);near(lost(away)+lost(other),0);
  const boost=statusOf(ally,'moveHaste',b.time);
  near(boost.moveRate,.20);near(boost.until-(start+s.release),3);
  assert.equal(statusOf(remote,'moveHaste',b.time),undefined);
  near(u.flagReadyAt-b.time,6);
});

test('the flag charge stops in front of a blocker and applies a single 400% strike and stun',()=>{
  const {b,u,s,begin}=fixture(2),block=add(b,'plants','pea',4,5),behind=add(b,'plants','pea',4,3);
  const x=u.x,start=begin();
  advance(b,start+s.impact);
  assert.ok(u.x<x&&u.x>block.x&&x-u.x<=2*RULES.cell);
  near(lost(block),u.damage*4);near(lost(behind),0);
  near(statusOf(block,'stun',b.time).until-b.time,1.5);
  const stop=u.x;
  advance(b,start+s.duration);
  near(u.x,stop);near(u.flagReadyAt-b.time,10);
});

test('a planted flag pulses five times in a radius across three lanes and caps a target at 700%',()=>{
  const {b,u,s,begin}=fixture(3),center=add(b,'plants','pea',4,5),adjacent=add(b,'plants','pea',3,4);
  const outsideRows=add(b,'plants','pea',2,5),outsideRadius=add(b,'plants','pea',5,2);
  const ally=add(b,'zombies','normal',5,6),x=u.x,start=begin();
  advance(b,start+s.plantAt-.01);near(lost(center),0);
  advance(b,start+s.plantAt+.01);
  const buff=statusOf(ally,'frenzy',b.time);
  near(buff.attackBonus,.35);near(buff.attackRate,.30);near(buff.until-(start+s.plantAt),5);
  advance(b,start+s.duration);
  near(lost(center),u.damage*7);near(lost(adjacent),u.damage*7);near(lost(outsideRows)+lost(outsideRadius),0);
  events(b,'flagBlood').forEach((event,i)=>near(event.at,start+s.plantAt+i));
  assert.equal(events(b,'flagBlood').length,5);
  near(u.x,x);near(u.flagReadyAt-b.time,16);
});

test('the fifteen spectral riders never add units and deal at most 1200% across the board',()=>{
  const {b,u,s,begin}=fixture(4),target=add(b,'plants','pea',8,0),ally=add(b,'zombies','normal',0,8);
  const x=u.x,start=begin();
  advance(b,start+s.edge);
  assert.equal(s.army,15);
  assert.equal(b.units.length,3);
  assert.equal(events(b,'flagArmy').length,3);
  near(lost(target),u.damage*12);
  const fear=statusOf(target,'fear',b.time),armor=statusOf(target,'corrosion',b.time),buff=statusOf(ally,'frenzy',b.time);
  near(fear.until-b.time,3);near(armor.defenseReduction,.50);
  near(buff.attackRate,.40);near(buff.moveRate,.40);near(buff.until-(start+s.march),6);
  advance(b,start+s.duration);near(u.x,x);near(u.flagReadyAt-b.time,25);
});

test('the final verdict preserves locked plants until 5.7 seconds and bypasses defense and immunity',()=>{
  const {b,u,s,begin}=fixture(5),fragile=add(b,'plants','pea',0,1,{hp:7});
  const boss=add(b,'plants','nut',8,0,{invulnerable:true}),ally=add(b,'zombies','normal',3,8);
  b.applyStatus(boss,EFFECTS.barrier(15,{capacity:100000}));
  const x=u.x,start=begin();
  const late=add(b,'plants','pea',4,2);
  b.hit(fragile,200,{source:ally.id});
  assert.equal(fragile.hp,1);
  assert.ok(statusOf(fragile,'warMark',b.time));
  advance(b,start+s.verdict-.01);
  assert.equal(boss.hp,boss.maxHp);
  assert.equal(fragile.hp,1);
  assert.equal(events(b,'flagCataclysm').length,3);
  assert.equal(events(b,'plantDeath').length,0);
  advance(b,start+s.verdict);
  assert.deepEqual(events(b,'flagVerdict')[0].victims.map(t=>t.id),[fragile.id,boss.id]);
  for(const event of events(b,'plantDeath'))near(event.at,start+5.7);
  assert.equal(events(b,'plantDeath').length,2);
  assert.deepEqual([fragile.hp,boss.hp,late.hp],[0,0,late.maxHp]);
  advance(b,start+s.cheer);
  const buff=statusOf(ally,'frenzy',b.time);
  near(buff.attackBonus,.60);near(buff.attackRate,.60);near(buff.moveRate,.50);near(buff.until-b.time,8);
  advance(b,start+s.duration);near(u.x,x);near(u.flagReadyAt-b.time,60);
});

test('interrupting the verdict restores plants and settles only incoming hits already prevented by the lock',()=>{
  const {b,u,begin}=fixture(5),lethal=add(b,'plants','pea',1,2,{hp:7}),survivor=add(b,'plants','pea',4,3);
  const wounded=add(b,'plants','pea',6,3,{hp:1.2});
  const start=begin();
  b.hit(lethal,200,{source:u.id});
  b.hit(wounded,.6,{source:u.id});
  advance(b,start+3);
  assert.equal(lethal.hp,1);
  near(wounded.hp,1);
  assert.ok(!b.canAttack(survivor));
  b.applyStatus(u,EFFECTS.stun(1));
  assert.equal(u.flagCast,undefined);
  assert.equal(lethal.hp,0);
  near(wounded.hp,.6);
  assert.equal(survivor.finaleLock,undefined);
  assert.equal(b.canAttack(survivor),true);
  assert.equal(survivor.x,cellX(3));
  advance(b,start+6);
  assert.equal(events(b,'flagCancel').length,1);
  assert.equal(events(b,'flagVerdict').length,0);
});
