import {BLOOM_STARS} from '../bloom-skill.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {PLANTS,ZOMBONI_ZOMBIE,cellX,priceFor} from '../config.js';
import {CLASSIC_PLANTS,COMPLETED_PLANT_HEIGHTS} from '../classic-plants.js';
import {Duel,MATCH} from '../duel.js';
import {GARLIC_BASE} from '../garlic-skill.js';
import {statusOf} from '../statuses.js';

const fund=30;
function step(battle,seconds){
  for(let i=0;i<Math.round(seconds*60);i++)battle.step(1/60);
}

function draft(kind){
  const b=new Duel({starter:false,ai:false});
  const pool=Object.keys(PLANTS);
  const choice=(pool.indexOf(kind)+.5)/pool.length;
  let roll=0;
  b.rng=()=>roll++%2?choice:.1;
  assert.equal(b.refresh('plants').ok,true);
  assert.equal(b.snapshot('plants').shops.plants[0].unit,kind);
  assert.equal(b.place('plants',0,4,5).ok,false);
  const placed=b.place('plants',0,4,1);
  assert.ok(placed.ok);
  assert.equal(b.economy.plants,fund-2-priceFor(1));
  assert.equal(b.start(),true);
  return {b,p:b.units.find(u=>u.id===placed.id)};
}

function enemy(b,lane=4,col=3,type='normal'){
  const enemy=b.addUnit('zombies',type,1,lane,col);
  Object.assign(enemy,{hp:1000,maxHp:1000,speed:0,cooldown:100});
  return enemy;
}

function actionOf(b,p){
  return b.events.find(e=>e.type==='classicPlantAction'&&e.id===p.id);
}

function finish(b,p){
  if(p.hp>0)b.hit(p,p.hp,{execute:true,source:enemy(b,8,6).id});
  step(b,.04);
  assert.equal(b.units.includes(p),false);
  assert.equal(b.events.filter(e=>e.type==='plantDeath'&&e.id===p.id).length,1);
}

const bolters={repeater:2,'gatling-pea':4,'scaredy-shroom':1};
for(const [name,count] of Object.entries(bolters)){
  test(name+' draws, deploys, attacks along its own firing pattern and leaves the board',()=>{
    const {b,p}=draft('classic-'+name);
    const target=enemy(b);
    const top=enemy(b,3),bottom=enemy(b,5),back=enemy(b,4,0);
    if(name==='scaredy-shroom'){
      assert.equal(b.move('plants',p.id,4,2).ok,true);
      target.x=cellX(4);target.col=4;
      const close=enemy(b,4,3);
      step(b,.1);
      assert.equal(p.classicHiding,true);
      assert.ok(!actionOf(b,p));
      close.hp=0;
    }
    step(b,.9);
    assert.ok(actionOf(b,p));
    const shots=b.events.filter(e=>e.type==='fire'&&e.source===p.id);
    assert.equal(shots.length,count);
    const frontShots=['repeater','gatling-pea'].includes(name)?count:1;
    const hits=b.events.filter(e=>e.type==='hit'&&e.source===p.id&&e.id===target.id);
    assert.equal(hits.length,frontShots);
    const damage=hits.reduce((total,hit)=>total+p.damage*(hit.critical?b.balance.config.criticalMultiplier:1),0);
    assert.equal(target.hp,target.maxHp-damage);
    assert.equal(top.hp,top.maxHp);
    assert.equal(bottom.hp,bottom.maxHp);
    assert.equal(back.hp,back.maxHp);
    finish(b,p);
  });
}

test('Split Pea deploys into a nine-round burst in both directions',()=>{
  const {b,p}=draft('classic-split-pea');
  const front=enemy(b,4,2),rear=enemy(b,4,0),other=enemy(b,5,2);
  step(b,1.12);
  const shots=b.events.filter(e=>e.type==='plantSkillMuzzle'&&e.id===p.id);
  assert.equal(shots.filter(e=>e.direction===1).length,3);
  assert.equal(shots.filter(e=>e.direction===-1).length,6);
  assert.ok(Math.abs(front.hp-(front.maxHp-3*1.2*p.damage))<1e-8);
  assert.ok(Math.abs(rear.hp-(rear.maxHp-6*1.2*p.damage))<1e-8);
  assert.equal(other.hp,other.maxHp);
  finish(b,p);
});

test('Puff-shroom deploys into five enhanced spores while preserving its ordinary shot during cooldown',()=>{
  const {b,p}=draft('classic-puff-shroom');
  const front=enemy(b,4,2),outside=enemy(b,5,2);
  step(b,.98);
  assert.equal(b.events.filter(e=>e.type==='plantSkillMuzzle'&&e.id===p.id).length,5);
  const enhanced=b.events.filter(e=>e.type==='hit'&&e.id===front.id&&e.feedback==='puffShot');
  assert.equal(enhanced.length,5);
  assert.ok(enhanced.every(e=>Math.abs(e.damageAmount-.8*p.damage)<1e-8));
  assert.equal(outside.hp,outside.maxHp);
  assert.ok(b.events.some(e=>e.type==='fire'&&e.source===p.id&&e.mode==='bolt'));
  finish(b,p);
});

test('Threepeater deploys and fires three charged shots into each of three forward lanes',()=>{
  const {b,p}=draft('classic-threepeater');
  const front=[3,4,5].map(lane=>enemy(b,lane));
  const behind=enemy(b,4,0);
  step(b,.9);
  const shots=b.events.filter(e=>e.type==='threepeaterMuzzle'&&e.id===p.id);
  assert.deepEqual(shots.map(e=>e.head),[-1,0,1,-1,0,1,-1,0,1]);
  for(const target of front)assert.equal(target.hp,target.maxHp-3*p.damage);
  assert.equal(behind.hp,behind.maxHp);
  finish(b,p);
});

test('Cactus draws, deploys and pierces multiple same-lane enemies with one bleeding needle',()=>{
  const {b,p}=draft('classic-cactus');
  const first=enemy(b,4,2),second=enemy(b,4,4),other=enemy(b,3,2),behind=enemy(b,4,0);
  step(b,.13);
  assert.ok(p.cactusCast);
  assert.equal(b.projectiles.length,0);
  step(b,.7);
  assert.equal(b.events.filter(event=>event.type==='fire'&&event.source===p.id).length,1);
  for(const target of [first,second]){
    assert.ok(target.hp<=target.maxHp-p.damage);
    const bleed=statusOf(target,'bleed',b.time);
    assert.ok(Math.abs(bleed.until-bleed.started-4)<1e-8);
  }
  assert.equal(other.hp,other.maxHp);
  assert.equal(behind.hp,behind.maxHp);
  const hits=b.events.filter(event=>event.type==='hit'&&event.id===first.id);
  assert.ok(hits.length>1&&hits.every(event=>event.feedback==='bleed'));
  finish(b,p);
});

test('Starfruit draws and sends two volleys in the original five physical directions',()=>{
  const {b,p}=draft('classic-starfruit');
  const diagonal=enemy(b,6,3),behind=enemy(b,4,0);
  step(b,.30);
  assert.equal(b.projectiles.filter(s=>s.source===p.id&&s.style==='starScatter').length,5);
  step(b,.69);
  assert.equal(diagonal.hp,diagonal.maxHp-2*p.damage);
  assert.equal(behind.hp,behind.maxHp-2*p.damage);
  finish(b,p);
});

for(const name of ['chomper','gloom-shroom','spikeweed','spikerock']){
  test(name+' draws, deploys and respects melee range, lane and grounded targets',()=>{
    const {b,p}=draft('classic-'+name);
    const target=enemy(b,4,1,name==='spikerock'?ZOMBONI_ZOMBIE:'normal');
    target.x=p.x+.45;
    const side=enemy(b,5,1),air=enemy(b,4,1),far=enemy(b,4,4);
    b.applyStatus(air,{kind:'weightless',duration:10});
    step(b,name==='chomper'?.51:name==='gloom-shroom'?.93:.1);
    assert.ok(actionOf(b,p));
    assert.equal(target.hp,target.maxHp-p.damage*(['chomper','gloom-shroom','spikerock'].includes(name)?2:1));
    assert.equal(side.hp,side.maxHp-(name==='gloom-shroom'?p.damage*2:0));
    assert.equal(air.hp,air.maxHp);
    assert.equal(far.hp,far.maxHp);
    if(name==='spikerock'){
      const hp=p.hp;
      b.hit(p,100,{source:target.id});
      assert.equal(p.hp,hp-50);
    }
    finish(b,p);
  });
}

test('Garlic draws, triggers on deployment and routes a zombie into a free adjacent lane',()=>{
  const {b,p}=draft('classic-garlic');
  const attacker=enemy(b,4,2);
  attacker.x=p.x+.68;
  enemy(b,3,1);
  assert.equal(b.garlicCasts[0].source,p.id);
  b.hit(p,20,{source:attacker.id});
  assert.equal(attacker.knockFlight,undefined);
  step(b,.32);
  assert.equal(attacker.knockFlight.toLane,5);
  assert.equal(attacker.hp,attacker.maxHp-2*GARLIC_BASE);
  step(b,.68);
  assert.equal(attacker.lane,5);
  assert.equal(b.units.includes(p),false);
  assert.equal(b.events.filter(e=>e.type==='plantDeath'&&e.id===p.id).length,1);
});

test('Tall-nut draws and deploys as a defensive wall with direct damage reduction',()=>{
  const {b,p}=draft('classic-tallnut');
  const attacker=enemy(b);
  b.hit(p,100,{source:attacker.id});
  assert.equal(p.hp,p.maxHp-80);
  assert.ok(actionOf(b,p));
  b.hit(p,100,{source:attacker.id,shieldFace:null});
  assert.equal(p.hp,p.maxHp-180);
  finish(b,p);
});

test('Blover draws and deploys, pushes eligible enemies, then leaves exactly once',()=>{
  const {b,p}=draft('classic-blover');
  const near=enemy(b,4,3),side=enemy(b,5,2),farLane=enemy(b,6,2);
  step(b,.1);
  assert.ok(actionOf(b,p));
  assert.equal(near.knockFlight.toX,cellX(5));
  assert.equal(side.knockFlight.toLane,5);
  assert.ok(!farLane.knockFlight);
  assert.ok(p.hp>0);
  step(b,1.25);
  assert.equal(near.col,5);
  assert.equal(side.col,4);
  finish(b,p);
});

for(const [name,value] of [['flower-pot',48],['lily-pad',45],['plantern',0]]){
  test(name+' draws, deploys and applies its own support effect to adjacent allies',()=>{
    const {b,p}=draft('classic-'+name);
    const ally=b.addUnit('plants','pea',1,3,1),outside=b.addUnit('plants','pea',1,2,1);
    ally.hp=outside.hp=100;
    if(name==='plantern'){
      for(const plant of [p,ally,outside])b.applyStatus(plant,{kind:'blind',duration:20});
    }
    step(b,.1);
    assert.ok(actionOf(b,p));
    if(name==='plantern'){
      assert.equal(statusOf(p,'blind',b.time),undefined);
      assert.equal(statusOf(ally,'blind',b.time),undefined);
      assert.ok(statusOf(outside,'blind',b.time));
    }else if(name==='lily-pad'){
      assert.equal(ally.hp,100+value);
    }else{
      assert.equal(ally.classicWard,value);
      b.hit(ally,value+12,{source:enemy(b).id});
      assert.equal(ally.classicWard,0);
      assert.equal(ally.hp,88);
    }
    assert.equal(outside.hp,100);
    assert.equal(outside.classicWard,undefined);
    finish(b,p);
  });
}

for(const [name,value] of [['sunflower',1],['twin-sunflower',2],['sun-shroom',1]]){
  test(name+' draws, deploys and converts its production to spendable coins',()=>{
    const {b,p}=draft('classic-'+name);
    enemy(b,8,6);
    const coins=b.economy.plants;
    step(b,3.1);
    assert.equal(b.economy.plants,coins+3*MATCH.income+value);
    assert.equal(actionOf(b,p).amount,value);
    if(name==='sun-shroom'){
      step(b,30.1);
      assert.equal(b.events.filter(e=>e.type==='classicPlantAction'&&e.id===p.id).at(-1).amount,2);
    }
    b.time=480;
    p.cooldown=0;
    const remaining=b.economy.plants;
    step(b,.1);
    assert.equal(b.economy.plants,remaining);
    finish(b,p);
  });
}

test('Torchwood draws and deploys and multiplies an eligible pea only once',()=>{
  const {b,p}=draft('classic-torchwood');
  const pea=b.addUnit('plants','pea',1,4,0);
  const otherTorch=b.addUnit('plants','classic-torchwood',1,4,2);
  const target=enemy(b,4,3);
  step(b,.8);
  assert.equal(target.hp,target.maxHp-1.5*pea.damage);
  assert.ok(actionOf(b,p));
  assert.equal(actionOf(b,otherTorch),undefined);
  finish(b,p);
});

for(const id of ['pea','frost','bloom','nut']){
  test(id+' retains the existing battle identity and remains drawable and deployable',()=>{
    const {b,p}=draft(id);
    const target=enemy(b,4,id==='nut'?2:3);
    step(b,1);
    if(id==='bloom'){
      const spec=BLOOM_STARS[0],dealt=target.maxHp-target.hp;
      assert.ok(dealt>=p.damage*spec.limit*(1-spec.poisonShare)-1e-7);
      assert.ok(dealt<=p.damage*spec.limit+1e-7);
    }else assert.equal(target.hp,target.maxHp-p.damage*(id==='nut'?2:1));
    finish(b,p);
  });
}

test('all 28 completed plants have their existing idle, action and departure frames registered',()=>{
  const base=new URL('../assets/character-catalog/',import.meta.url);
  const characters=JSON.parse(readFileSync(new URL('characters.json',base),'utf8'));
  const atlases=JSON.parse(readFileSync(new URL('atlases.json',base),'utf8'));
  const complete=characters.filter(c=>c.category==='plant'&&c.clips.death?.startsWith('completed-'));
  assert.equal(Object.keys(CLASSIC_PLANTS).length,24);
  assert.equal(complete.length,28);
  assert.deepEqual(Object.keys(COMPLETED_PLANT_HEIGHTS).sort(),complete.map(c=>c.id).sort());
  for(const {id,clips,portrait} of complete){
    assert.ok(PLANTS[id]);
    assert.ok(existsSync(new URL(portrait,base)));
    for(const action of ['idle','attack','death']){
      const atlas=atlases[clips[action]];
      assert.ok(atlas.frameCount>1);
      assert.ok(existsSync(new URL(atlas.file,base)));
    }
  }
});
