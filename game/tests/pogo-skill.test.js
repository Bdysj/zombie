import assert from 'node:assert/strict';
import test from 'node:test';
import {Duel} from '../duel.js';
import {POGO,POGO_STARS,POGO_VERDICT} from '../pogo-skill.js';
import {pogoMotion} from '../pogo-motion.js';
import {EFFECTS,defenseFactor,isAirborne,statusOf} from '../statuses.js';
import {cellX,RULES} from '../config.js';

function board(star,lane=4,col=4){
 const b=new Duel({team:'zombies',starter:false,ai:false});
 const u=b.addUnit('zombies',POGO,star,lane,col);
 u.damage=100;
 b.start();
 return [b,u];
}
function plant(b,lane,col,kind='pea'){
 return Object.assign(b.addUnit('plants',kind,1,lane,col),{damage:0,speed:0,abilityId:'bite',range:0,hp:5000,maxHp:5000});
}
function advance(b,frames){
 for(let i=0;i<frames;i++)b.step(1/60);
}

for(const [index,total] of [200,400,700,1200].entries()){
 const star=index+1,s=POGO_STARS[index];
 test(`跳跳僵尸 ${star} 星逐段伤害、控制和坐标`,()=>{
  const [b,u]=board(star);
  const target=plant(b,4,2),beyond=plant(b,6,2),rear=plant(b,4,6);
  const before=[u.x,u.lane,u.col,target.x,target.lane,target.col];
  advance(b,1);
  const cast=u.pogoCast;
  assert.ok(cast);
  if(star===1)assert.ok(Math.abs(pogoMotion(cast,.24,{}).spring-.30)<1e-8);
  advance(b,Math.ceil(s.hits.at(-1)[0]*60));
  assert.ok(Math.abs(target.hp-(5000-total))<1e-7);
  assert.equal(beyond.hp,5000);
  assert.equal(rear.hp,star>=3?5000-total:5000);
  assert.ok(Math.abs(statusOf(target,'stun',b.time).until-b.time-s.stun)<1e-7);
  if(s.armor)assert.equal(defenseFactor(target,b.time),1-s.armor);
  assert.deepEqual([u.x,u.lane,u.col,target.x,target.lane,target.col],before);
  advance(b,Math.ceil(s.duration*60)-Math.ceil(s.hits.at(-1)[0]*60));
  assert.equal(u.pogoCast,undefined);
  assert.equal(u.pogoReadyAt,b.time+s.cooldown);
  const haste=statusOf(u,'moveHaste',b.time);
  if(s.haste){
   assert.equal(haste.moveRate,s.haste);
   assert.equal(haste.until,b.time+s.hasteTime);
  }else assert.equal(haste,undefined);
 });
}

test('五星在 6.8 秒无视护盾和伤害减免处决起手已锁定的植物',()=>{
 const [b,u]=board(5);
 const a=plant(b,0,0),boss=plant(b,4,1,'classic-tallnut');
 Object.assign(boss,{hp:1e6,maxHp:1e6,invulnerable:true,shield:1e5});
 b.applyStatus(boss,EFFECTS.barrier(60,{capacity:1e6}));
 b.applyStatus(boss,EFFECTS.damageReduction(60,{reduction:1}));
 advance(b,1);
 const cast=u.pogoCast,late=plant(b,8,6);
 b.hit(a,a.hp,{execute:true,vanished:true,commitFinale:true,feedback:'otherRite'});
 assert.equal(a.hp,1);
 advance(b,Math.round(POGO_VERDICT*60)-1);
 assert.equal(a.hp,1);
 assert.equal(boss.hp,1e6);
 assert.ok(statusOf(boss,'pogoLock',b.time));
 assert.equal(b.events.filter(e=>e.type==='plantDeath').length,0);
 advance(b,1);
 assert.equal(a.hp,0);
 assert.equal(boss.hp,0);
 assert.equal(late.hp,late.maxHp);
 assert.ok(Math.abs(b.events.find(e=>e.type==='pogoVerdict').at-cast.start-POGO_VERDICT)<1e-7);
 advance(b,60);
 assert.equal(u.pogoCast,undefined);
 assert.equal(u.col,4);
 assert.equal(statusOf(u,'moveHaste',b.time).moveRate,2);
});

test('施法被打断时正常结算暂缓的致命伤害并解锁其余植物',()=>{
 const [b,u]=board(5);
 const doomed=plant(b,0,0),survivor=plant(b,5,4);
 advance(b,1);
 assert.ok(u.pogoCast);
 b.hit(doomed,doomed.hp,{execute:true});
 assert.equal(doomed.hp,1);
 b.applyStatus(u,EFFECTS.stun(1));
 assert.equal(doomed.hp,0);
 assert.equal(survivor.finaleLock,undefined);
 assert.equal(statusOf(survivor,'pogoLock',b.time),undefined);
 assert.equal(u.pogoCast,undefined);
 assert.equal(b.events.some(e=>e.type==='pogoVerdict'),false);
});

test('高坚果挡住常规越障，磁力菇夺取弹簧后仍可施法但无法越障',()=>{
 const [nutBattle,pogo]=board(1);
 const tall=plant(nutBattle,4,3,'classic-tallnut');
 tall.x=pogo.x-.76;
 advance(nutBattle,1);
 assert.equal(pogo.knockFlight,undefined);
 assert.ok(pogo.pogoCast);
 assert.equal(isAirborne(pogo,nutBattle.time),false);

 const [battle,u]=board(1);
 const magnet=battle.addUnit('plants','classic-magnet-shroom',1,3,4);
 u.pogoReadyAt=5;
 u.speed=0;
 advance(battle,1);
 assert.equal(magnet.skill?.kind,magnet.kind);
 assert.ok(!u.pogoDisarmed);
 advance(battle,19);
 assert.equal(u.pogoDisarmed,true);
 const disarms=()=>battle.events.filter(e=>e.type==='pogoDisarmed'&&e.id===u.id);
 assert.equal(disarms().length,1);
 assert.equal(disarms()[0].receiver,magnet.id);
 const front=plant(battle,4,3);
 front.x=u.x-.76;
 advance(battle,1);
 assert.equal(u.knockFlight,undefined);
 assert.equal(u.col,4);
 assert.equal(battle.events.some(e=>e.type==='almanacPogoLaunch'),false);
 u.pogoReadyAt=0;
 advance(battle,1);
 assert.ok(u.pogoCast);
 advance(battle,60);
 assert.equal(u.pogoCast,undefined);
 assert.equal(u.pogoDisarmed,true);
 assert.equal(disarms().length,1);
 assert.equal(isAirborne(u,battle.time),false);
 assert.equal(u.x,cellX(4));
 assert.ok(u.col<RULES.cols);
});
