import assert from 'node:assert/strict';
import test from 'node:test';
import {Duel} from '../duel.js';
import {BUNGEE,BUNGEE_STARS,BUNGEE_VERDICT} from '../bungee-skill.js';
import {EFFECTS,statusOf} from '../statuses.js';

function setup(star){
 const b=new Duel({team:'zombies',starter:false,ai:false});
 const u=b.addUnit('zombies',BUNGEE,star,4,5);u.damage=100;b.start();return [b,u];
}
function plant(b,lane,col,kind='pea'){return Object.assign(b.addUnit('plants',kind,1,lane,col),{damage:0,speed:0,range:0,abilityId:'bite',hp:5000,maxHp:5000});}
function advance(b,frames){for(let i=0;i<frames;i++)b.step(1/60);}

test('一星图鉴的默认靶位能触发抓取和命中',()=>{
 const b=new Duel({starter:false,ai:false});
 b.configureLab({kind:BUNGEE,star:1,catalog:'zombies'});
 const target=b.units.find(unit=>unit.team==='plants');
 advance(b,60);
 assert.ok(b.events.some(event=>event.type==='bungeeStart'&&event.id===b.demoHost.id));
 assert.ok(target.hp<target.maxHp);
 assert.ok(statusOf(target,'bind',b.time));
});

for(const [i,total] of [200,400,700,1200].entries()){
 const star=i+1,s=BUNGEE_STARS[i];
 test(`蹦极僵尸 ${star} 星按抓取预算结算并在收招后离场`,()=>{
  const [b,u]=setup(star),target=plant(b,4,star===4?1:4),other=plant(b,8,0);
  advance(b,30);assert.ok(u.bungeeCast);
  advance(b,Math.ceil(s.hits.at(-1)[0]*60));
  assert.ok(target.hp<=5000-total+1e-7);
  if(star===1)assert.ok(statusOf(target,'bind',b.time));
  advance(b,Math.ceil(s.duration*60)-Math.ceil(s.hits.at(-1)[0]*60)+2);
  assert.equal(u.hp,0);
  assert.equal(u.bungeeCast,undefined);
  assert.ok(other.hp<=5000);
 });
}

test('五星锁定起手植物，前期保留1点生命，第6.8秒强制回收处决',()=>{
 const [b,u]=setup(5);const a=plant(b,0,0),boss=plant(b,8,6,'classic-tallnut');
 boss.hp=boss.maxHp=1e6;boss.invulnerable=true;boss.shield=1e5;
 b.applyStatus(boss,EFFECTS.barrier(60,{capacity:1e6}));b.applyStatus(boss,EFFECTS.damageReduction(60,{reduction:1}));
 advance(b,30);const c=u.bungeeCast;assert.ok(a.finaleLock&&boss.finaleLock);
 const newcomer=plant(b,4,2);assert.equal(newcomer.finaleLock,undefined);
 advance(b,Math.round(5.5*60)-30);
 assert.equal(a.hp,4900);assert.equal(boss.hp,1e6);
 advance(b,Math.round(BUNGEE_VERDICT*60)-30);
 assert.equal(a.hp,0);assert.equal(boss.hp,0);assert.equal(newcomer.hp,newcomer.maxHp);
 assert.ok(Math.abs(b.events.find(e=>e.type==='bungeeVerdict').at-c.start-BUNGEE_VERDICT)<1e-7);
});

test('施法中断释放锁定并恢复致命伤害',()=>{
 const [b,u]=setup(5),a=plant(b,4,2),other=plant(b,4,3);advance(b,60);assert.ok(u.bungeeCast);
 b.hit(a,a.hp,{execute:true});assert.equal(a.hp,1);b.applyStatus(u,EFFECTS.stun(1));
 assert.equal(a.hp,0);assert.equal(other.finaleLock,undefined);assert.equal(u.bungeeCast,undefined);
});
