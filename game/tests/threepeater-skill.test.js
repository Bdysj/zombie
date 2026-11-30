import test from 'node:test';
import assert from 'node:assert/strict';
import {abilityInfo} from '../abilities.js';
import {RULES,cellX,laneZ} from '../config.js';
import {Duel} from '../duel.js';
import {THREEPEATER} from '../shooter-mouth.js';
import {THREEPEATER_STARS} from '../threepeater-skill.js';
import {EFFECTS,defenseFactor,statusOf} from '../statuses.js';

const FRAME=1/60;
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} != ${expected}`);
function advance(b,time){while(b.time+1e-8<time)b.step(FRAME);}
function fixture(star,col=1){
  const b=new Duel({starter:false,ai:false});
  const caster=b.addUnit('plants',THREEPEATER,star,4,col);
  b.start();
  return {b,caster,spec:THREEPEATER_STARS[star-1]};
}
function enemy(b,lane,col,type='normal'){
  const u=b.addUnit('zombies',type,1,lane,col);
  return Object.assign(u,{hp:1e5,maxHp:1e5,speed:0,damage:0,range:0,cooldown:100});
}

test('all star levels have separate skill names and normal three-lane fire resumes during the cooldown',()=>{
  const {b,caster,spec}=fixture(1);
  [3,4,5].forEach(lane=>enemy(b,lane,5));
  assert.equal(new Set(THREEPEATER_STARS.map((_,i)=>abilityInfo(THREEPEATER,i+1).name)).size,5);
  advance(b,FRAME);
  const start=caster.skill.start;
  close(caster.threepeaterReadyAt,start+.8+5);
  advance(b,start+spec.duration-FRAME);
  assert.ok(caster.skill);
  advance(b,start+spec.duration+.2);
  assert.equal(caster.skill,null);
  assert.deepEqual(b.events.filter(e=>e.type==='fire'&&e.source===caster.id).map(e=>e.lane),[3,4,5]);
  advance(b,caster.threepeaterReadyAt);
  assert.equal(caster.skill.kind,THREEPEATER);
});

test('crossfire converges at 30 degrees and each fusion stops after piercing four targets',()=>{
  const {b,caster}=fixture(2,0);
  caster.cooldown=100;
  const targets=[2,3,4,5,6].map(col=>enemy(b,4,col));
  enemy(b,3,3);
  advance(b,.37);
  const cross=b.projectiles.filter(shot=>shot.style==='cross');
  assert.equal(cross.length,3);
  close(Math.atan2(RULES.laneGap,cross[0].mergeX-cross[0].startX)*180/Math.PI,30);
  assert.ok(cross[0].z>laneZ(3)&&cross[2].z<laneZ(5));
  advance(b,1.95);
  assert.equal(b.events.filter(e=>e.type==='threepeaterFusion').length,3);
  for(const target of targets.slice(0,4)){
    close(target.hp,target.maxHp-3*3.5*caster.damage);
    const corrosion=statusOf(target,'corrosion',b.time);
    assert.equal(corrosion.defenseReduction,.20);
    close(defenseFactor(target,b.time),.8);
  }
  assert.equal(targets[4].hp,targets[4].maxHp);
});

test('elemental volleys deal configured damage and use independent shared slow, burn and poison',()=>{
  const {b,caster}=fixture(3);
  const [ice,fire,poison]=[3,4,5].map(lane=>enemy(b,lane,2));
  advance(b,2.1);
  const shots=b.events.filter(e=>e.type==='threepeaterMuzzle');
  assert.deepEqual(shots.map(e=>e.head),Array.from({length:6},()=>[-1,0,1]).flat());
  for(const target of [ice,fire,poison]){
    const direct=b.events.filter(e=>e.type==='hit'&&e.id===target.id&&e.feedback==='threepeater');
    assert.equal(direct.length,6);
    close(direct[0].damageAmount,caster.damage*.8);
  }
  const slow=statusOf(ice,'slow',b.time),burn=statusOf(fire,'burn',b.time),toxin=statusOf(poison,'poison',b.time);
  assert.equal(slow.speedFactor,.60);
  close(b.statuses.movementFactor(ice),.60);
  close(burn.damagePerSecond,caster.damage*.30);
  close(toxin.damagePerSecond,caster.damage*.25);
  close(burn.until-b.events.filter(e=>e.type==='threepeaterImpact'&&e.id===fire.id).at(-1).at,3);
  close(toxin.until-b.events.filter(e=>e.type==='threepeaterImpact'&&e.id===poison.id).at(-1).at,5);
  b.applyStatus(ice,EFFECTS.slow(.25,{source:888}));
  assert.equal(b.statuses.movementFactor(ice),.10);
  advance(b,2.4);
  assert.equal(b.statuses.movementFactor(ice),.60);
});

test('spiral drill reaches the board edge, hits at most eight times and knocks each target back half a cell',()=>{
  const {b,caster}=fixture(4);
  const near=enemy(b,4,2),far=enemy(b,5,6),outside=enemy(b,6,4),rear=enemy(b,4,0);
  advance(b,2.81);
  const hits=id=>b.events.filter(e=>e.type==='hit'&&e.id===id&&e.feedback==='threepeater');
  assert.equal(hits(near.id).length,8);
  assert.ok(hits(far.id).length>0&&hits(far.id).length<=8);
  close(hits(near.id)[1].at-hits(near.id)[0].at,.25);
  close(near.hp,near.maxHp-8*.6*caster.damage);
  close(near.x,cellX(2)+RULES.cell*.5);
  assert.equal(b.events.filter(e=>e.type==='threepeaterKnockLaunch'&&e.id===near.id).length,1);
  assert.equal(statusOf(near,'corrosion',b.time).defenseReduction,.30);
  assert.equal(outside.hp,outside.maxHp);
  assert.equal(rear.hp,rear.maxHp);
});

test('orbital cannon sweeps both sides of the plant, merges on center, pierces shields and finishes all three rows',()=>{
  const {b,caster}=fixture(5);
  const center=enemy(b,4,6,'shield'),rear=enemy(b,4,0),side=enemy(b,3,5),outside=enemy(b,2,4);
  center.shield=10000;
  advance(b,FRAME);
  const start=caster.skill.start;
  advance(b,start+4-FRAME);
  const hits=id=>b.events.filter(e=>e.type==='hit'&&e.id===id&&e.feedback==='threepeater');
  assert.equal(hits(center.id).length,8);
  assert.equal(hits(rear.id).length,8);
  assert.ok(hits(side.id).length>0&&hits(side.id).length<8);
  close(center.hp,center.maxHp-8*.8*.5*caster.damage);
  assert.equal(outside.hp,outside.maxHp);
  advance(b,start+4.2);
  close(center.hp,center.maxHp-(8*.8+5)*.5*caster.damage);
  const finale=b.events.find(e=>e.type==='threepeaterFinale');
  close(finale.at,start+Math.ceil((4+.16)/FRAME)*FRAME);
  for(const u of [center,rear,side]){
    close(statusOf(u,'stun',b.time).until-finale.at,2);
    close(statusOf(u,'corrosion',b.time).until-finale.at,5);
  }
  advance(b,start+5);
  assert.equal(caster.skill,null);
  assert.equal(caster.x,cellX(1));
  close(caster.threepeaterReadyAt,start+35);
});

test('corrosion reduces effective shield absorption without adding damage to undefended hits',()=>{
  const {b,caster}=fixture(2);
  const shielded=enemy(b,4,4,'shield'),normal=enemy(b,4,5);
  for(const target of [shielded,normal])b.applyStatus(target,EFFECTS.corrosion(3,{defenseReduction:.20,source:caster.id}));
  b.strike(caster,shielded,50,{front:true});
  b.strike(caster,normal,50,{front:true});
  close(shielded.hp,shielded.maxHp-10);
  close(normal.hp,normal.maxHp-50);
});
