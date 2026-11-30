import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES,cellX} from '../config.js';
import {frostArcHeight} from '../frost-skill.js';
import {statusOf} from '../statuses.js';

const STEP=1/120;
const step=(battle,seconds)=>{for(let i=0;i<Math.round(seconds/STEP);i++)battle.step(STEP);};
const events=(battle,type)=>battle.events.filter(event=>event.type===type);
const freeze=(battle,unit)=>statusOf(unit,'freeze',battle.time);
const close=(number,expected)=>assert.ok(Math.abs(number-expected)<1e-8,`${number} expected ${expected}`);

function fixture(star){
  const battle=new Duel({starter:false,ai:false});
  const frost=battle.addUnit('plants','frost',star,4,1);
  battle.start();
  return {battle,frost};
}

function dummy(battle,lane,col){
  const unit=battle.addUnit('zombies','shell',1,lane,col);
  unit.hp=unit.maxHp=3000;
  unit.damage=unit.speed=unit.range=0;
  return unit;
}

test('frost bolts roll their exact one- and two-star probabilities on impact; two stars fire faster',()=>{
  const intervals=[];
  for(const [star,threshold] of [[1,.5],[2,.6]]){
    for(const rolled of [threshold-.0001,threshold]){
      const {battle,frost}=fixture(star);
      const target=dummy(battle,4,2);
      let rolls=0;
      battle.rng=()=>{rolls++;return rolled;};
      step(battle,.04);
      assert.equal(rolls,0);
      step(battle,.18);
      assert.equal(target.hp,3000);
      assert.equal(events(battle,'mouthRelease').length,0);
      step(battle,.24);
      assert.equal(target.hp,3000-frost.damage);
      assert.equal(rolls,1);
      assert.equal(events(battle,'mouthRelease').length,1);
      const status=freeze(battle,target);
      if(rolled<threshold)close(status.until-status.started,1);
      else assert.equal(status,undefined);
      if(rolled!==threshold)continue;
      step(battle,1.7);
      const [first,second]=events(battle,'fire');
      intervals.push(second.at-first.at);
    }
  }
  assert.ok(intervals[1]<intervals[0]);
});

test('three stars make five unique patches; terrain and projectile freeze add once per entry',()=>{
  const {battle,frost}=fixture(3);
  const target=dummy(battle,4,2);
  const first=(target.lane*RULES.cols+target.col+.1)/(RULES.lanes*RULES.cols);
  const rolls=[first,.99,.99,.99,.99];
  battle.rng=()=>rolls.shift()??.15;
  step(battle,STEP);
  const field=battle.frostFields[0];
  const key=tile=>tile.lane+':'+tile.col;
  assert.equal(new Set(field.cells.map(key)).size,5);
  const landed=field.cells[0];
  assert.equal(key(landed),'4:2');
  const firstFreeze=freeze(battle,target);
  close(firstFreeze.until-firstFreeze.started,1);
  const initiallyUntil=firstFreeze.until;
  step(battle,.46);
  close(freeze(battle,target).until,initiallyUntil+1);
  frost.abilityId='bite';
  step(battle,2);
  assert.equal(freeze(battle,target),undefined);
  assert.equal(field.cells[0].contacts.includes(target.id),true);
  const patchStart=landed.start;
  step(battle,3);
  assert.equal(landed.until,patchStart+5);
  assert.equal(battle.frostFields.length,1);
  step(battle,.6);
  assert.equal(battle.frostFields.length,0);
  frost.abilityId='frost';
  step(battle,7.92-battle.time);
  assert.equal(battle.frostFields.length,0);
  step(battle,.22);
  assert.equal(battle.frostFields[0].cells.length,5);
});

test('four stars fire four ballistic crystals per second, hit only on landing and stop without a target',()=>{
  const {battle,frost}=fixture(4);
  const target=dummy(battle,4,2);
  const rolls=[.01,.5];
  battle.rng=()=>rolls.shift()??.99;
  step(battle,.2);
  const shot=battle.projectiles[0];
  assert.equal(shot.mode,'frostArc');
  assert.equal(shot.targetX,cellX(2));
  assert.equal(shot.targetLane,4);
  assert.ok(frostArcHeight(shot,.4,.9)>.9);
  close(frostArcHeight(shot,1,.9),0);
  assert.equal(target.hp,3000);
  step(battle,.79);
  const sprays=events(battle,'fire');
  assert.equal(sprays.length,4);
  for(let i=1;i<sprays.length;i++)close(sprays[i].at-sprays[i-1].at,.25);
  assert.equal(target.hp,3000-frost.damage);
  close(freeze(battle,target).until-freeze(battle,target).started,1);
  assert.equal(events(battle,'frostImpact').length,1);
  target.hp=0;
  step(battle,1);
  assert.equal(events(battle,'fire').length,4);
  assert.equal(frost.frostSpray,undefined);
  assert.ok(events(battle,'frostImpact').some(event=>!event.hit));
  const cells=battle.frostFields.flatMap(field=>field.cells);
  assert.ok(cells.length>0&&cells.every(cell=>cell.until-cell.start>=5-1e-8));
});

test('five stars charge for two seconds and shatter each target three seconds after its column freezes',()=>{
  const {battle,frost}=fixture(5);
  const first=dummy(battle,0,0),last=dummy(battle,8,6);
  const ally=battle.addUnit('plants','pea',1,7,6);
  ally.cooldown=Infinity;
  step(battle,1.99);
  assert.equal(battle.frostFields.length,0);
  const releaseAt=frost.skill.releaseAt;
  step(battle,.04);
  assert.equal(frost.skill.phase,'exhale');
  assert.equal(battle.frostFields.length,0);
  close(events(battle,'frostExhale')[0].at,releaseAt);
  const finishAt=frost.skill.finishAt;
  step(battle,.42);
  const wave=battle.frostFields[0];
  assert.equal(wave.cells.length,RULES.cols*RULES.lanes);
  assert.ok(events(battle,'frostWave')[0].at>=finishAt-1e-8);
  assert.ok(events(battle,'frostWave')[0].at<finishAt+STEP);
  assert.ok(frost.cooldown>19.95&&frost.cooldown<=20);
  close(first.frostPrison.until-first.frostPrison.start,3);
  assert.equal(last.frostPrison,undefined);
  assert.equal(battle.canMove(first),false);
  assert.equal(battle.canAttack(first),false);
  step(battle,1.1);
  close(last.frostPrison.until-last.frostPrison.start,3);
  assert.equal(ally.frostPrison,undefined);
  assert.equal(first.hp,3000);
  battle.hit(first,4000);
  assert.equal(first.hp,1);
  assert.equal(events(battle,'death').length,0);
  const firstDue=first.frostPrison.until,lastDue=last.frostPrison.until;
  step(battle,2);
  assert.equal(first.hp,0);
  assert.equal(last.hp,3000);
  step(battle,1.1);
  assert.equal(last.hp,0);
  const shatters=events(battle,'death').filter(event=>event.frostShattered);
  assert.deepEqual(shatters.map(event=>event.id),[first.id,last.id]);
  close(shatters[0].at,firstDue);
  close(shatters[1].at,lastDue);
});

test('a stunned five-star caster loses an unfinished charge without creating a field',()=>{
  const {battle,frost}=fixture(5);
  dummy(battle,4,4);
  step(battle,1.1);
  assert.equal(frost.skill.phase,'charge');
  battle.applyStatus(frost,{kind:'stun',duration:2});
  step(battle,1.2);
  assert.equal(frost.skill,null);
  assert.equal(battle.frostFields.length,0);
});
