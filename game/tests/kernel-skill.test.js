import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {BalanceRules} from '../balance.js';
import {KERNEL,KERNEL_STARS,KERNEL_VERDICT} from '../kernel-skill.js';
import {statusOf} from '../statuses.js';
import * as T from '../three.js';
import {KernelVFX} from '../kernel-vfx.js';
const dt=1/120;
const advance=(b,s)=>{for(let i=0;i<Math.round(s/dt);i++)b.step(dt);};
const enemy=(b,lane=4,col=3,type='normal')=>{const z=b.addUnit('zombies',type,1,lane,col);Object.assign(z,{hp:10000,maxHp:10000,speed:0,damage:0,cooldown:100});return z;};
function duel(star,balance){const b=new Duel({starter:false,ai:false,balance});b.start();const u=b.addUnit('plants',KERNEL,star,4,1);u.cooldown=100;return [b,u];}
for(let star=1;star<=4;star++){
 test('kernel '+star+' uses its configured cap, butter control and cooldown',()=>{
  const balance=new BalanceRules({attackBase:30,directScale:2,criticalRate:100});
  const [b,u]=duel(star,balance),s=KERNEL_STARS[star-1],a=enemy(b),far=enemy(b,1,6);
  advance(b,dt);const c=u.skill;assert.equal(c.star,star);assert.equal(u.kernelReadyAt,c.start+s.cooldown);
  advance(b,s.duration+.05);
  assert.ok(Math.abs(a.hp-(a.maxHp-balance.attackValue(s.base)*s.pulses.reduce((n,p)=>n+p[1],0)))<1e-6);
  assert.equal(far.hp,far.maxHp);assert.ok(b.events.some(e=>e.type==='kernelStart'));
 });
}
test('kernel three grants real slow and attack haste after its cast',()=>{
 const [b,u]=duel(3),a=enemy(b),other=enemy(b,5,2);advance(b,4.1);
 assert.equal(statusOf(a,'slow',b.time)?.speedFactor,.5);assert.equal(statusOf(u,'frenzy',b.time)?.attackRate,.6);assert.ok(a.hp<a.maxHp&&other.hp<other.maxHp);
});
test('kernel five locks current zombies, preserves one health, excludes a new enemy and executes at 6.8s',()=>{
 const [b,u]=duel(5),a=enemy(b,4,3),boss=enemy(b,0,6,'classic-dr-zomboss');advance(b,dt);const c=u.skill;
 assert.equal(a.finaleLock.mark,KERNEL_VERDICT);assert.equal(boss.finaleLock.mark,KERNEL_VERDICT);b.hit(a,a.hp+10,{source:u.id});const late=enemy(b,8,6);
 const targetTime=c.start+6.8;advance(b,targetTime-b.time-dt);assert.equal(a.hp,1);assert.equal(boss.hp,boss.maxHp);assert.equal(late.hp,late.maxHp);advance(b,dt*2);assert.equal(a.hp,0);assert.equal(boss.hp,0);
});
test('kernel five interruption releases deferred damage once',()=>{const [b,u]=duel(5),a=enemy(b);advance(b,dt);b.hit(a,a.hp+10,{source:u.id});b.applyStatus(u,{kind:'stun',duration:2});assert.equal(u.skill,null);assert.equal(a.hp,0);assert.equal(a.finaleLock,undefined);});

test('kernel VFX disposes per-frame factory rails after the cast',()=>{
 const world={scene:new T.Scene(),quality:'full',reduced:false,bloom:{mark(){}},effects:{kernelAudio(){}}};
 const vfx=new KernelVFX(world),[b,u]=duel(4);
 for(let i=0;i<Math.round(2.3/dt);i++){b.step(dt);for(const event of b.drain())vfx.event(event);vfx.update(b);}
 const active=world.scene.children.length;
 for(let i=0;i<Math.round(2.3/dt);i++){b.step(dt);vfx.update(b);}
 assert.ok(active<90);
 assert.equal(world.scene.children.length,active);
 while(u.skill)b.step(dt);
 vfx.update(b);
 assert.ok(vfx.entries.size===0);
 vfx.dispose();
});
