import assert from 'node:assert/strict';
import test from 'node:test';
import {Duel} from '../duel.js';
import {DIGGER} from '../digger-skill.js';
import {cellX} from '../config.js';
import {EFFECTS,attackRate,statusOf} from '../statuses.js';

const tick=1/60,EPS=1e-8;
const close=(a,b)=>assert.ok(Math.abs(a-b)<EPS,`expected ${b}, got ${a}`);
function to(b,time){
 for(let n=0;n<600&&b.time+EPS<time;n++)b.step(tick);
 assert.ok(b.time+EPS>=time);
}
function field(star,{range=6,balance}={}){
 const b=new Duel({team:'zombies',ai:false,starter:false,balance});
 const u=b.addUnit('zombies',DIGGER,star,4,range);
 u.damage=100;
 b.start();
 return {b,u};
}
const dummy=(b,lane,col,extra={})=>Object.assign(b.addUnit('plants','pea',1,lane,col),{
 hp:10000,maxHp:10000,damage:0,range:0,abilityId:'bite',...extra
});

for(const [star,total,cooldown,length,armor,count] of [
 [1,200,5,1,.15,2],[2,400,9,2,.30,2],[3,700,15,3,.45,12],[4,1200,25,4.8,.65,3]
]){
 test(`矿工 ${star} 星的命中次数、伤害、范围、控制和冷却`,()=>{
  const {b,u}=field(star,{range:4});
  const target=dummy(b,4,2),rear=dummy(b,4,6),nearLane=dummy(b,3,1),farLane=dummy(b,2,1);
  const boundary=dummy(b,4,0);
  b.step(tick);
  const c=u.diggerCast;
  close(c.end-c.start,length);
  const origin=[u.x,u.lane,u.col,u.direction];
  to(b,c.end);
  const hits=b.events.filter(e=>e.type==='hit'&&e.source===u.id&&e.id===target.id);
  assert.equal(hits.length,count);
  close(target.maxHp-target.hp,total);
  close(farLane.hp,farLane.maxHp);
  close(rear.maxHp-rear.hp,star>=2?total:0);
  close(nearLane.maxHp-nearLane.hp,star>=3?total:0);
  close(boundary.maxHp-boundary.hp,star>=2?total:0);
  close(statusOf(target,'corrosion',b.time).defenseReduction,armor);
  if(star===2||star===4)close(statusOf(target,'stun',b.time).until-hits.at(-1).at,star===2?1.5:3);
  if(star===3){
   const slow=statusOf(target,'attackSlow',b.time);
   close(slow.attackRate,.30);
   close(slow.until-slow.started,4);
  }
  assert.deepEqual([u.x,u.lane,u.col,u.direction],origin);
  assert.equal(u.diggerCast,undefined);
  close(u.diggerReadyAt-b.time,cooldown);
  assert.deepEqual(b.statusFields,[]);
 });
}

test('矿工常规潜行跳过前排，在合法空格出土转身',()=>{
 const {b,u}=field(1,{range:4}),p=dummy(b,4,3);
 p.x=u.x-.74;
 b.step(tick);
 assert.equal(u.knockFlight.kind,'almanacTunnel');
 assert.equal(u.almanacUsedRoute,true);
 const landing=u.knockFlight.until;
 to(b,landing);
 assert.equal(u.knockFlight,undefined);
 assert.equal(u.x,cellX(0));
 assert.equal(u.direction,1);
 assert.ok(b.events.some(e=>e.type==='diggerEmerge'&&e.id===u.id));
});

test('磁力菇能中断真实潜行并永久夺镐，二星仍可原地完成演出',()=>{
 const {b,u}=field(2,{range:4}),p=dummy(b,4,3);
 p.x=u.x-.72;
 b.step(tick);
 const flight=u.knockFlight;
 assert.equal(flight?.kind,'almanacTunnel');
 const magnet=b.addUnit('plants','classic-magnet-shroom',1,3,4);
 b.step(tick);
 const magnetCast=magnet.skill;
 assert.equal(magnetCast?.kind,magnet.kind);
 assert.equal(u.knockFlight,flight);
 assert.ok(!u.diggerPickLost);
 to(b,magnetCast.start+.30);
 assert.equal(u.diggerPickLost,true);
 assert.equal(u.knockFlight,undefined);
 const disarms=()=>b.events.filter(e=>e.type==='diggerDisarmed'&&e.id===u.id);
 assert.equal(disarms().length,1);
 const [disarm]=disarms();
 assert.equal(disarm.source,magnet.id);
 assert.ok(disarm.at<flight.until);
 to(b,b.time+.50);
 const c=u.diggerCast;
 assert.ok(c);
 const start=[u.x,u.lane,u.col,u.direction];
 to(b,c.end);
 close(p.maxHp-p.hp,400);
 assert.deepEqual([u.x,u.lane,u.col,u.direction],start);
 assert.equal(u.diggerPickLost,true);
 assert.equal(disarms().length,1);
 assert.equal(b.events.filter(e=>e.type==='almanacTunnelLaunch').length,1);
});

test('五星在释放后 6.8 秒同帧处决，收工只加攻速',()=>{
 const {b,u}=field(5);
 const boss=dummy(b,0,0,{invulnerable:true,shield:30000});
 const weak=dummy(b,8,2,{hp:.1});
 const normal=dummy(b,4,0);
 b.applyStatus(boss,EFFECTS.damageReduction(20,{reduction:1}));
 b.applyStatus(boss,EFFECTS.barrier(20,{capacity:50000}));
 b.step(tick);
 const c=u.diggerCast,origin=[u.x,u.lane,u.col,u.direction];
 const newcomer=dummy(b,7,3);
 assert.equal(boss.finaleLock.rite,c.id);
 assert.ok(!b.canAttack(boss));
 assert.equal(b.canMove(boss),false);
 b.hit(weak,22,{execute:true,vanished:true,commitFinale:true,feedback:'otherVerdict'});
 assert.equal(weak.hp,1);
 const verdictAt=c.start+6.8;
 to(b,verdictAt-tick);
 assert.equal(normal.hp,normal.maxHp);
 assert.ok(!b.events.some(e=>e.type==='diggerVerdict'||e.type==='plantDeath'));
 to(b,verdictAt);
 const deaths=b.events.filter(e=>e.type==='plantDeath');
 assert.deepEqual(deaths.map(e=>e.id).sort((a,c)=>a-c),[boss.id,weak.id,normal.id]);
 for(const event of deaths)close(event.at,verdictAt);
 close(b.events.find(e=>e.type==='diggerVerdict').at,verdictAt);
 assert.equal(newcomer.hp,newcomer.maxHp);
 assert.equal(statusOf(u,'frenzy',b.time),undefined);
 to(b,c.end);
 close(attackRate(u,b.time),2.5);
 close(statusOf(u,'frenzy',b.time).until-b.time,8);
 close(u.diggerReadyAt-b.time,60);
 assert.deepEqual([u.x,u.lane,u.col,u.direction],origin);
 assert.deepEqual(b.statusFields,[]);
});

test('五星中断解锁，恢复暂扣的生命与外部致死伤害',()=>{
 const {b,u}=field(5),weak=dummy(b,6,2,{hp:.43}),doomed=dummy(b,7,2);
 b.step(tick);
 const c=u.diggerCast;
 b.hit(doomed,20000,{source:u.id});
 assert.equal(doomed.hp,1);
 b.applyStatus(u,EFFECTS.stun(1));
 assert.equal(weak.finaleLock,undefined);
 assert.equal(weak.hp,.43);
 assert.equal(statusOf(weak,'warMark',b.time),undefined);
 assert.equal(doomed.hp,0);
 to(b,c.end);
 assert.equal(b.events.filter(e=>e.type==='plantDeath'&&e.id===doomed.id).length,1);
 assert.ok(!b.events.some(e=>e.type==='diggerVerdict'));
 assert.equal(attackRate(u,b.time),1);
});
