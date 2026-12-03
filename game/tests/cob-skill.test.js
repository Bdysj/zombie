import assert from 'node:assert/strict';
import test from 'node:test';
import {COB,COB_SKILL_POWER,COB_STARS,COB_VERDICT,cobArea,cobCell} from '../cob-skill.js';
import {RULES,cellX,laneZ} from '../config.js';
import {Duel} from '../duel.js';
import {Rooms} from '../rooms.js';
import {EFFECTS,statusOf} from '../statuses.js';

const step=(b,frames)=>{for(let i=0;i<frames;i++)b.step(1/60);};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} should be ${b}`);
function dummy(b,kind='normal',lane=4,col=4){
 return Object.assign(b.addUnit('zombies',kind,1,lane,col),{hp:5000,maxHp:5000,speed:0,range:0,damage:0,cooldown:120});
}
function scenario(star){
 const b=new Duel({starter:false,ai:false});
 const u=b.addUnit('plants',COB,star,4,1);
 const target=dummy(b);
 b.start();
 return {b,u,target,action:{id:u.id,lane:4,col:4,x:cellX(4)+.18,z:laneZ(4)-.11}};
}

test('cannon is manual, validates ownership and coordinates, and does not retarget',()=>{
 const {b,u,target,action}=scenario(1);
 step(b,200);
 assert.equal(u.skill,undefined);
 assert.equal(b.projectiles.length,0);
 assert.equal(b.castCob('zombies',action).ok,false);
 assert.equal(b.castCob('plants',{...action,z:laneZ(5)}).ok,false);
 assert.equal(b.castCob('plants',{...action,x:String(action.x)}).ok,false);
 assert.equal(b.castCob('plants',{...action,col:RULES.cols}).ok,false);
 assert.equal(u.cobReadyAt,undefined);
 assert.equal(b.castCob('plants',action).ok,true);
 assert.equal(b.castCob('plants',action).ok,false);
 const cast=u.skill;
 assert.deepEqual(cast.aim,cobCell(action.x,action.z));
 target.lane=0;
 const newTarget=dummy(b);
 step(b,Math.round(1.5*60));
 close(target.hp,target.maxHp);
 close(newTarget.hp,newTarget.maxHp-2*COB_SKILL_POWER);
 assert.deepEqual(b.events.filter(e=>e.type==='cobBlast').map(({x,z})=>({x,z})),[{x:action.x,z:action.z}]);
 assert.equal(u.skill,null);
 assert.ok(statusOf(newTarget,'stun',b.time));
 close(u.cobReadyAt,cast.end+12);
 assert.equal(b.castCob('plants',action).ok,false);
 step(b,720);
 assert.equal(b.castCob('plants',action).ok,true);
});

test('edge targeting clips the damage matrix to the board',()=>{
 const corner=cobCell(cellX(0)-.2,laneZ(0)-.2);
 assert.deepEqual(cobArea(4,corner),{left:cellX(-.5),right:cellX(3.5),near:laneZ(-.5),far:laneZ(2.5)});
 assert.deepEqual(cobArea(5,corner),{left:cellX(-.5),right:cellX(3.5),near:laneZ(-.5),far:laneZ(3.5)});
});

for(const star of [2,3,4])test(`star ${star} caps overlapping impacts and burn at its total damage budget`,()=>{
 const {b,u,target,action}=scenario(star);
 const outside=dummy(b,'normal',0,4),spec=COB_STARS[star-1];
 u.damage=99999;
 assert.equal(b.castCob('plants',action).ok,true);
 const cast=u.skill;
 step(b,star===4?100:102);
 const armor=statusOf(target,'corrosion',b.time);
 assert.equal(armor?.defenseReduction,spec.armor);
 const burn=statusOf(target,'burn',b.time);
 close(burn.until-burn.started,spec.burn);
 step(b,Math.round((spec.duration+spec.burn)*60));
 close(target.maxHp-target.hp,spec.cap*COB_SKILL_POWER);
 close(outside.hp,outside.maxHp);
 close(u.cobReadyAt,cast.end+spec.cooldown);
 assert.equal(b.events.filter(e=>e.type==='cobBlast'&&e.style==='cluster').length,star===2?8:0);
 assert.equal(b.events.filter(e=>e.type==='cobBlast'&&e.style==='pillar').length,star===3?9:0);
 assert.equal(b.events.filter(e=>e.type==='statusStart'&&e.id===target.id&&e.status==='stun').length,star===2?0:1);
});

test('orbital strike executes only the selected 7x7 area and bypasses Boss armor at 6.8 seconds',()=>{
 const {b,u,target,action}=scenario(5);
 const boss=dummy(b,'classic-dr-zomboss',1,6);
 const outsideLane=dummy(b,'normal',0,4);
 boss.shield=10000;
 boss.invulnerable=true;
 b.applyStatus(boss,EFFECTS.damageReduction(20,{reduction:.99}));
 assert.equal(b.castCob('plants',action).ok,true);
 const cast=u.skill,caster={x:u.x,lane:u.lane};
 assert.deepEqual(cast.targets.map(mark=>mark.id).sort(),[boss.id,target.id].sort());
 b.hit(target,9000,{execute:true,commitFinale:true,feedback:'doomConsume'});
 assert.equal(target.hp,1);
 step(b,180);
 const newcomer=dummy(b,'normal',8,0);
 step(b,Math.round(COB_VERDICT*60)-181);
 assert.equal(target.hp,1);
 assert.equal(boss.hp,5000);
 assert.equal(outsideLane.finaleLock,undefined);
 assert.equal(newcomer.finaleLock,undefined);
 step(b,1);
 assert.equal(target.hp,0);
 assert.equal(boss.hp,0);
 assert.equal(outsideLane.hp,outsideLane.maxHp);
 assert.equal(newcomer.hp,newcomer.maxHp);
 const event=b.events.find(e=>e.type==='cobVerdict');
 close(event.at-cast.start,6.8);
 assert.equal(event.x,action.x);
 assert.equal(event.z,action.z);
 step(b,73);
 assert.equal(u.skill,null);
 close(u.cobReadyAt,cast.end+60);
 assert.deepEqual({x:u.x,lane:u.lane},caster);
});

test('an interrupted orbital cast releases every mark and settles deferred lethal damage',()=>{
 const {b,u,target,action}=scenario(5);
 const survivor=dummy(b,'normal',3,5);
 assert.equal(b.castCob('plants',action).ok,true);
 b.hit(target,9000,{execute:true});
 b.applyStatus(u,EFFECTS.stun(2));
 assert.equal(u.skill,null);
 assert.equal(target.hp,0);
 assert.equal(survivor.finaleLock,undefined);
 assert.equal(survivor.hp,survivor.maxHp);
 assert.equal(b.castCob('plants',action).ok,false);
 step(b,490);
 assert.ok(!b.events.some(e=>e.type==='cobVerdict'));
});

test('room accepts cannon actions only from the controlling player and serializes the chosen point',()=>{
 const rooms=new Rooms(()=>0),first=rooms.create(),second=rooms.join(first.code);
 rooms.action(first.code,first.token,{type:'start'});
 const b=rooms.rooms.get(first.code).battle,u=b.addUnit('plants',COB,4,3,0);
 b.addUnit('zombies','normal',1,4,5);
 b.start();
 u.cobReadyAt=0;
 const action={type:'castCob',id:u.id,lane:5,col:6,x:cellX(6)+.29,z:laneZ(5)-.19};
 assert.equal(rooms.action(first.code,second.token,action).result.ok,false);
 const {result,state}=rooms.action(first.code,first.token,action);
 assert.equal(result.ok,true);
 const unit=JSON.parse(JSON.stringify(state)).units.find(unit=>unit.id===u.id);
 assert.deepEqual(unit.skill.aim,cobCell(action.x,action.z));
});
