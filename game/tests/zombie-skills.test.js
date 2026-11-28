import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel} from '../duel.js';
import {RULES} from '../config.js';

const run=(b,t)=>{for(let i=0;i<Math.round(t*60);i++)b.step(1/60);};
function fixture(star,{distance=1.8,lane=4,roll=.9}={}){
 const b=new Duel({ai:false,starter:false});b.start();b.rng=()=>roll;
 const z=b.addUnit('zombies','normal',star,4,5),p=b.addUnit('plants','pea',1,lane,3);
 p.x=z.x-distance*RULES.cell;p.hp=p.maxHp=500;p.damage=0;p.range=0;z.speed=0;
 return {b,z,p};
}
test('all zombie cards can start automatic, correctly spaced demonstrations',()=>{
 for(const kind of ['normal','charger','shield','shell'])for(let star=1;star<=5;star++){
  const b=new Duel({training:true,starter:false,ai:false});b.configureLab({catalog:'zombies',kind,star});
  const z=b.zombies.find(z=>z.invulnerable);assert.equal(z.type,kind);assert.equal(z.star,star);assert.ok(b.plants.length);
  run(b,3);assert.ok(b.events.some(e=>['hit','grabStart'].includes(e.type)),kind+' '+star);
 }
});
test('second star speeds up movement and attacks; third star retains second-star biting',()=>{
 const b=new Duel({ai:false,starter:false}),a=b.addUnit('zombies','normal',1,0,5),c=b.addUnit('zombies','normal',2,1,5),d=b.addUnit('zombies','normal',3,2,5);
 assert.ok(c.speed>a.speed&&c.interval<a.interval);assert.equal(d.interval,c.interval);assert.equal(d.damage,c.damage);
});
test('third star accepts the two-cell boundary but not another lane or farther plants',()=>{
 for(const [distance,lane,grab]of [[2,4,true],[2.01,4,false],[1.8,3,false]]){
  const {b,z}=fixture(3,{distance,lane});run(b,.1);assert.equal(!!z.grab,grab);
 }
});
test('fourth star reaches three cells and physically moves the target before biting',()=>{
 const {b,z,p}=fixture(4,{distance:3});const x=p.x;run(b,.7);assert.ok(z.grab?.contact);assert.ok(p.x>x);assert.equal(p.grabbedBy,z.id);assert.equal(b.move('plants',p.id,4,0).ok,false);
 run(b,2);assert.ok(!p.grabbedBy);assert.equal(p.lane,z.lane);assert.ok(p.hp<500);assert.equal(z.damage,30);
});
test('fifth star pulls adjacent lanes and rolls exactly once; 0.4 does not execute',()=>{
 const {b,z,p}=fixture(5,{lane:3});let rolls=0;b.rng=()=>{rolls++;return .4;};run(b,1.3);
 assert.equal(rolls,1);assert.equal(p.lane,4);assert.equal(p.hp,500);assert.equal(b.events.filter(e=>e.type==='pullCollisionExecute').length,0);assert.equal(z.grab,null);
});
test('fifth-star collision kills during the journey exactly once',()=>{
 const {b,z,p}=fixture(5,{lane:5,roll:.399999});run(b,.85);
 assert.equal(p.hp,0);assert.ok(Math.abs(p.x-z.x)>.7);assert.equal(b.events.filter(e=>e.type==='pullCollisionExecute').length,1);assert.equal(b.events.filter(e=>e.type==='plantDeath'&&e.id===p.id).length,1);
 run(b,2);assert.equal(b.events.filter(e=>e.type==='plantDeath'&&e.id===p.id).length,1);
});
test('caster death releases a held plant and cancels pending execution',()=>{
 const {b,z,p}=fixture(5,{lane:3,roll:0});run(b,.6);assert.equal(p.grabbedBy,z.id);b.hit(z,z.hp,{front:false});run(b,.05);
 assert.equal(p.grabbedBy,undefined);assert.equal(p.hp,500);assert.ok(Number.isInteger(p.lane));assert.equal(b.events.filter(e=>e.type==='pullCollisionExecute').length,0);
});
test('two casters cannot both hold the same target; flips preserve other slots',()=>{
 const {b,z,p}=fixture(3);const other=b.addUnit('zombies','normal',3,4,5);other.speed=0;run(b,.6);assert.equal(p.grabbedBy,z.id);assert.equal(other.grab,null);
 const before=b.shops.zombies.slice(1).map(c=>JSON.stringify(c));b.flip('zombies',0);assert.deepEqual(b.shops.zombies.slice(1).map(c=>JSON.stringify(c)),before);
});
