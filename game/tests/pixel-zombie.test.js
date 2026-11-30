import test from 'node:test';
import assert from 'node:assert/strict';
import {PIXEL_ZOMBIE,cellX} from '../config.js';
import {Duel} from '../duel.js';
import {isAirborne,statusOf} from '../statuses.js';

const dt=1/120;
function advance(b,t){
 for(let i=Math.ceil((t-b.time-1e-8)/dt);i>0;i--)b.step(dt);
}
function fixture(star){
 const b=new Duel({starter:false,ai:false});
 const caster=b.addUnit('zombies',PIXEL_ZOMBIE,star,4,5);
 caster.speed=0;
 b.start();
 return {b,caster};
}
function target(b,lane,col,team='plants'){
 const u=b.addUnit(team,team==='plants'?'pea':'shell',1,lane,col);
 Object.assign(u,{hp:3000,maxHp:3000,damage:0,range:0,speed:0,abilityId:'bite'});
 return u;
}

test('basic pixel attacks deal low damage, apply the shared freeze for half a second and respect each rank’s interval',()=>{
 for(const star of [1,2]){
  const {b,caster}=fixture(star);
  const enemy=target(b,4,4);
  enemy.x=caster.x-.75;
  advance(b,dt);
  assert.ok(caster.damage<20);
  assert.equal(enemy.hp,enemy.maxHp-caster.damage);
  assert.equal(statusOf(enemy,'freeze',b.time).until,b.time+.5);
  assert.equal(statusOf(enemy,'freeze',b.time).source,caster.id);
  const next=b.time+(star===1?2:1);
  advance(b,next-dt);
  assert.equal(enemy.hp,enemy.maxHp-caster.damage);
  advance(b,next);
  assert.equal(enemy.hp,enemy.maxHp-2*caster.damage);
 }
});

test('star three and four approach the chosen target’s front, and only the first hit rolls their execution chance',()=>{
 for(const [star,roll,wins] of [[3,.299,true],[3,.30,false],[4,.599,true],[4,.60,false]]){
  const {b,caster}=fixture(star);
  const first=target(b,2,2),chosen=target(b,5,3);
  const rolls=[.75,roll];
  b.rng=()=>rolls.shift()??.99;
  advance(b,dt);
  const cast=caster.pixelCast;
  assert.equal(cast.target,chosen.id);
  assert.equal(cast.kind,star===3?'dash':'jump');
  assert.equal(isAirborne(caster,b.time),star===4);
  advance(b,cast.end);
  assert.equal(caster.lane,chosen.lane);
  assert.equal(Math.sign(caster.x-chosen.x),chosen.direction);
  assert.equal(caster.direction,-chosen.direction);
  assert.equal(caster.pixelReadyAt,b.time+5);
  assert.equal(Boolean(chosen.pixelCollapse),wins);
  assert.equal(first.hp,first.maxHp);
  if(wins){
   const state=chosen.pixelCollapse;
   b.hit(chosen,9000);
   assert.equal(chosen.hp,1);
   advance(b,state.end-dt);
   assert.ok(chosen.hp>0);
   advance(b,state.end);
   assert.equal(chosen.hp,0);
   assert.ok(b.events.some(event=>event.type==='pixelShatter'&&event.id===chosen.id));
  }else{
   const at=caster.x;
   advance(b,b.time+2);
   assert.equal(caster.x,at);
   assert.ok(Math.abs(chosen.hp-(chosen.maxHp-caster.damage*2))<1e-8);
   assert.equal(chosen.pixelCollapse,undefined);
  }
 }
});

test('dimensional foil launches after three seconds, targets both teams, absorbs after flattening and cools down after fading',()=>{
 const {b,caster}=fixture(5);
 const enemy=target(b,4,3),other=target(b,7,5),ally=target(b,2,4,'zombies');
 const protectedUnit=target(b,4,6);
 protectedUnit.invulnerable=true;
 advance(b,dt);
 const foil=caster.pixelCast;
 assert.equal(foil.tossAt-foil.start,3);
 advance(b,foil.tossAt-dt);
 assert.equal(b.pixelFoils.length,0);
 assert.equal(enemy.pixelCollapse,undefined);
 advance(b,foil.tossAt);
 assert.deepEqual(b.pixelFoils,[foil]);
 assert.deepEqual(foil.marks.map(mark=>mark.id),[enemy.id,other.id,ally.id]);
 assert.equal(caster.pixelReadyAt,foil.end+40);
 advance(b,foil.landAt+.43);
 for(const victim of [enemy,other,ally]){
  assert.equal(victim.pixelCollapse.source,caster.id);
  assert.equal(victim.pixelCollapse.flatAt,foil.collectAt);
  assert.equal(b.canMove(victim),false);
  assert.equal(b.canAttack(victim),false);
 }
 assert.equal(caster.pixelCollapse,undefined);
 assert.equal(protectedUnit.pixelCollapse,undefined);
 advance(b,foil.disappearAt-dt);
 assert.ok([enemy,other,ally].every(u=>u.hp>0));
 advance(b,foil.disappearAt);
 assert.ok([enemy,other,ally].every(u=>u.hp===0));
 assert.equal(b.pixelFoils.length,1);
 assert.equal(b.events.filter(event=>event.type==='foilAbsorbed').length,3);
 advance(b,foil.end);
 assert.equal(b.pixelFoils.length,0);
 assert.equal(caster.pixelCast,undefined);
 assert.equal(caster.x,cellX(5));
});
