import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {PLANTS,cellX,priceFor} from '../config.js';
import {Duel,ZOMBIES} from '../duel.js';
import {MELEE_PLANTS,MELEE_ZOMBIES} from '../melee-cards.js';
import {EFFECTS} from '../statuses.js';
import {GLASSJAW,OFFENSE_SPECS} from '../plant-offense.js';

const dt=1/120;
function advance(battle,time){
 while(battle.time+1e-8<time)battle.step(Math.min(dt,time-battle.time));
}

function deploy(team,kind){
 const plant=team==='plants',pool=Object.keys(plant?PLANTS:ZOMBIES);
 const battle=new Duel({team,starter:false,ai:false});
 const rolls=[.1,(pool.indexOf(kind)+.5)/pool.length];
 battle.rng=()=>rolls.shift()??.1;
 assert.ok(battle.refresh(team).ok);
 assert.equal(battle.snapshot(team).shops[team][0].unit,kind);
 const result=battle.place(team,0,4,plant?1:4);
 assert.ok(result.ok);
 assert.equal(battle.economy[team],30-2-priceFor(1));
 return [battle,battle.units.find(u=>u.id===result.id)];
}

function dummy(battle,team,lane,col){
 const unit=battle.addUnit(team,team==='plants'?'pea':'normal',1,lane,col);
 Object.assign(unit,{speed:0,damage:0,cooldown:100});
 return unit;
}

const art=new URL('../assets/character-catalog/',import.meta.url);
const catalog=JSON.parse(readFileSync(new URL('characters.json',art)));
const atlases=JSON.parse(readFileSync(new URL('atlases.json',art)));
for(const [team,cards] of [['plants',MELEE_PLANTS],['zombies',MELEE_ZOMBIES]]){
 for(const [kind,card] of Object.entries(cards))test(`${kind} draws, deploys, hits on its animation and retires`,()=>{
  const preview=catalog.find(character=>character.id===kind);
  for(const [action,clip] of Object.entries(card.clips))assert.equal(clip,preview.clips[action]);
  assert.equal(card.attackTime*1000,atlases[card.clips.attack].totalMs);
  assert.equal(card.portrait,`character-catalog/${preview.portrait}`);
  const [battle,caster]=deploy(team,kind);
  const plant=team==='plants',enemyTeam=plant?'zombies':'plants';
  const target=dummy(battle,enemyTeam,4,plant?2:3);
  const side=dummy(battle,enemyTeam,3,plant?2:4);
  const rear=plant?dummy(battle,enemyTeam,4,0):null;
  if(rear)rear.x=caster.x-.8;
  const startX=caster.x;
  if(plant)caster.offenseReadyAt=Infinity;
  else caster.rosterReadyAt=Infinity;
  battle.start();
  battle.step(dt);
  if(!plant){
   assert.equal(caster.mode,'walk');
   assert.ok(caster.x<startX);
   assert.equal(target.hp,target.maxHp);
   while(!caster.skill&&battle.time<5)battle.step(dt);
  }
  const hit=caster.skill?.hitAt;
  assert.ok(hit>battle.time);
  assert.equal(caster.skill.targetId,target.id);
  assert.ok(battle.events.some(event=>event.type==='attack'&&event.id===caster.id&&event.kind===kind));
  const attackX=caster.x;
  advance(battle,hit-dt);
  assert.equal(target.hp,target.maxHp);
  advance(battle,hit);
  assert.equal(target.hp,target.maxHp-caster.damage);
  assert.equal(caster.x,attackX);
  advance(battle,hit+.05);
  assert.equal(target.hp,target.maxHp-caster.damage);
  assert.equal(side.hp,side.maxHp);
  if(rear)assert.equal(rear.hp,rear.maxHp);
  battle.hit(caster,caster.hp,{execute:true,source:target.id});
  battle.step(dt);
  assert.ok(!battle.units.includes(caster));
  assert.equal(battle.events.filter(e=>e.id===caster.id&&e.type===(plant?'plantDeath':'death')).length,1);
 });
}

test('a target that leaves melee reach during windup avoids the locked strike',()=>{
 const [battle,caster]=deploy('plants','glassjaw-flower');
 const target=dummy(battle,'zombies',4,2);
 battle.start();
 battle.step(dt);
 assert.equal(caster.skill.aim.id,target.id);
 const hit=caster.skill.start+OFFENSE_SPECS[GLASSJAW].stars[0].beats[0].at;
 target.x=cellX(4);
 advance(battle,hit+.05);
 assert.equal(target.hp,target.maxHp);
});

test('time stop holds a pending melee strike until the animation resumes',()=>{
 const [battle,caster]=deploy('plants','glassjaw-flower');
 const target=dummy(battle,'zombies',4,2);
 battle.start();
 battle.step(dt);
 const beat=OFFENSE_SPECS[GLASSJAW].stars[0].beats[0];
 const hitAt=caster.skill.start+beat.at,power=caster.skill.power;
 const hold=.5;
 assert.ok(battle.applyStatus(caster,EFFECTS.timeStop(hold)));
 advance(battle,hitAt+hold-dt);
 assert.equal(target.hp,target.maxHp);
 assert.ok(Math.abs(caster.skill.start+beat.at-hitAt-hold)<1e-8);
 advance(battle,hitAt+hold);
 assert.equal(target.hp,target.maxHp-power*beat.power);
});
