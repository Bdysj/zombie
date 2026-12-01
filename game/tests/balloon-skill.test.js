import assert from 'node:assert/strict';
import test from 'node:test';
import {Duel} from '../duel.js';
import {laneZ,RULES} from '../config.js';
import {BALLOON,BALLOON_STARS,BALLOON_VERDICT} from '../balloon-skill.js';
import {CACTUS,stepCactusShot} from '../cactus-skill.js';
import {EFFECTS,defenseFactor,isAirborne,statusOf} from '../statuses.js';

function setup(star,lane=4){
 const battle=new Duel({team:'zombies',starter:false,ai:false});
 const caster=battle.addUnit('zombies',BALLOON,star,lane,6);
 caster.damage=100;
 battle.start();
 return [battle,caster];
}
function plant(b,lane,col,kind='pea'){
 return Object.assign(b.addUnit('plants',kind,1,lane,col),{damage:0,abilityId:'bite',range:0,speed:0,hp:5000,maxHp:5000});
}
function advance(b,frames){
 for(let i=0;i<frames;i++)b.step(1/60);
}

for(const [i,damage] of [200,400,700,1200].entries()){
 const star=i+1,config=BALLOON_STARS[i];
 test(`气球僵尸 ${star} 星合计伤害、行道、时序和移速`,()=>{
  const [b,u]=setup(star);
  const target=plant(b,4,star===4?0:6-config.reach);
  const other=plant(b,star===1?5:6,4);
  const out=star===4?null:plant(b,4,5-config.reach);
  const side=star===1?null:plant(b,3,5);
  const origin=[target.x,target.lane,target.col];
  advance(b,1);
  assert.ok(u.balloonCast);
  advance(b,Math.ceil(config.hits[0][0]*60));
  if(star>=3)assert.ok(statusOf(target,'buoyancy',b.time));
  if(star===3)assert.equal(statusOf(target,'attackSlow',b.time).attackRate,.4);
  if(star===4)assert.equal(defenseFactor(target,b.time),.5);
  advance(b, Math.ceil(config.duration*60)-Math.ceil(config.hits[0][0]*60));
  assert.equal(u.balloonCast,undefined);
  assert.ok(Math.abs(target.hp-(5000-damage))<1e-7);
  assert.equal(other.hp,5000);
  if(side)assert.ok(Math.abs(side.hp-(5000-damage))<1e-7);
  if(out)assert.equal(out.hp,5000);
  assert.deepEqual([target.x,target.lane,target.col],origin);
  assert.equal(u.balloonReadyAt,b.time+config.cooldown);
  const haste=statusOf(u,'moveHaste',b.time);
  assert.equal(haste.moveRate,config.haste);
  assert.equal(haste.until,b.time+config.hasteTime);
  if(star===2)assert.ok(statusOf(target,'stun',b.time));
 });
}

test('五星锁定现存植物，压力墙在第 6.8 秒统一处决，无视护盾、免伤及生命值',()=>{
 const [b,u]=setup(5);
 const front=plant(b,4,4),boss=plant(b,0,0,'nut');
 boss.invulnerable=true;
 boss.hp=boss.maxHp=1_000_000;
 boss.shield=100_000;
 b.applyStatus(boss,EFFECTS.barrier(30,{capacity:100_000}));
 b.applyStatus(boss,EFFECTS.damageReduction(30,{reduction:1}));
 advance(b,1);
 const t=u.balloonCast.start;
 const newcomer=plant(b,8,0);
 assert.ok(front.finaleLock&&boss.finaleLock);
 assert.equal(newcomer.finaleLock,undefined);
 b.hit(front,1,{execute:true,commitFinale:true,vanished:true,feedback:'otherVerdict'});
 assert.equal(front.hp,1);
 advance(b,Math.round(BALLOON_VERDICT*60)-1);
 assert.equal(front.hp,1);
 assert.equal(boss.hp,1_000_000);
 assert.equal(b.events.some(e=>e.type==='plantDeath'),false);
 advance(b,1);
 const verdict=b.events.find(e=>e.type==='balloonVerdict');
 assert.ok(Math.abs(verdict.at-t-BALLOON_VERDICT)<1e-7);
 assert.equal(front.hp,0);
 assert.equal(boss.hp,0);
 assert.equal(newcomer.hp,newcomer.maxHp);
 advance(b,72);
 assert.equal(u.balloonCast,undefined);
 assert.equal(statusOf(u,'moveHaste',b.time).moveRate,1.5);
 assert.equal(u.col,RULES.cols-1);
 assert.ok(isAirborne(u,b.time));
});

test('仙人掌刺破原始气球，中断五星并释放目标，后续临时气球无法恢复飞行',()=>{
 const [b,u]=setup(5);
 const cactus=plant(b,4,4,CACTUS),target=plant(b,3,3);
 advance(b,1);
 assert.ok(u.balloonCast&&target.finaleLock);
 const shot={mode:'cactusSpike',source:cactus.id,star:1,damage:1,x:u.x-.2,startX:cactus.x,direction:1,
  z:laneZ(u.lane),startLane:u.lane,vx:10,vz:0,t:.1,hitIds:[]};
 stepCactusShot(b,shot,[u],.03);
 assert.ok(u.balloonPopped);
 assert.equal(u.balloonCast,undefined);
 assert.equal(target.finaleLock,undefined);
 assert.equal(statusOf(target,'balloonLock',b.time),undefined);
 assert.equal(statusOf(u,'moveHaste',b.time),undefined);
 assert.ok(!isAirborne(u,b.time));
 b.hit(target,target.hp,{execute:true});
 assert.equal(target.hp,0);
 u.balloonReadyAt=b.time;
 advance(b,1);
 assert.ok(u.balloonCast);
 advance(b,480);
 assert.ok(!isAirborne(u,b.time));
 assert.equal(cactus.hp,0);
});
