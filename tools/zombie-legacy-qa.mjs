import assert from 'node:assert/strict';
import {Rooms} from '../game/rooms.js';
import {EFFECTS} from '../game/statuses.js';

const MECH='classic-dr-zomboss',CATAPULT='classic-catapult-zombie';

async function roomFixture(browser,base,deploy){
 const rooms=new Rooms(()=>1),zombies=rooms.create(),plants=rooms.join(zombies.code);
 assert.equal(rooms.action(zombies.code,zombies.token,{type:'start'}).result.ok,true);
 const room=rooms.rooms.get(zombies.code),battle=room.battle;
 battle.units=[];battle.occupiedCells=[];battle.events=[];
 const formation=deploy(battle);
 const errors=[];
 const pages=await Promise.all([zombies,plants].map(async({code,token})=>{
  const {seat}=rooms.member(code,token);
  const page=await browser.newPage({viewport:{width:1360,height:850}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(session=>sessionStorage.setItem('gardenRoom',JSON.stringify(session)),{code,token});
  await page.route('**/api/rooms/**',route=>{
   // Hold the transport clock while both real clients are on the same server snapshot.
   const after=Number(new URL(route.request().url()).searchParams.get('after')??0);
   return route.fulfill({json:rooms.state(room,seat,after)});
  });
  await page.goto(new URL('?qa=1',base).href);
  await page.waitForFunction(()=>window.__garden?.remote&&document.querySelector('#loader').hidden);
  return page;
 }));
 return {battle,formation,pages,errors,
  async advance(time){
   while(battle.time<time-1e-8){
    const last=battle.time;
    rooms.tick(Math.min(1/30,time-last));
    if(battle.time<=last)break;
   }
   await Promise.all(pages.map(page=>page.waitForFunction(time=>__garden.battle.time+1e-8>=time,battle.time)));
  },
  close:()=>Promise.all(pages.map(page=>page.close()))};
}

const plant=(b,lane,col)=>Object.assign(b.addUnit('plants','pea',1,lane,col),{
 hp:6500,maxHp:6500,speed:0,range:0,damage:0,abilityId:'bite'
});

async function roomView(page){
 return page.evaluate(()=>{
  const {battle:b,world:w}=__garden;
  return {mirrored:w.mirrored,alive:b.units.filter(u=>u.kind).map(u=>u.id),
   casts:[...w.finalRoster.casts.values()].map(c=>({
    kind:c.kind,id:c.castId,age:b.time-c.at,locks:c.locks.length,verdict:c.finaleAt!==undefined,
    shots:[...c.projectiles.values()].filter(p=>p.shot.visible).map(p=>p.shot.position.toArray())
   })).sort((a,b)=>a.kind.localeCompare(b.kind)),
   fragments:w.finalRoster.frags.filter(f=>f.pieces).length};
 });
}

async function reloadAt(page,time){
 await page.reload();
 await page.waitForFunction(time=>window.__garden?.remote&&__garden.battle.time+1e-8>=time&&document.querySelector('#loader').hidden,time);
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}

export async function checkRoomRecovery(browser,base){
 const finale=await roomFixture(browser,base,b=>{
  const giant=b.addUnit('zombies','classic-gargantuar',5,0,5);
  const mech=b.addUnit('zombies',MECH,5,4,5);
  return {giant,mech,near:plant(b,0,4),far:plant(b,4,4)};
 });
 let overlap;
 try {
  const {battle,pages,formation:{giant,near,far}}=finale;
  await finale.advance(5.62);
  const before=await Promise.all(pages.map(roomView));
  assert.deepEqual(before.map(x=>x.casts.length),[2,2]);
  assert.deepEqual(before.map(x=>x.mirrored),[true,false]);
  const roots=before.map(x=>x.casts.map(c=>[c.id,c.age,c.locks]));
  await Promise.all(pages.map(page=>reloadAt(page,battle.time)));
  const resumed=await Promise.all(pages.map(roomView));
  assert.deepEqual(resumed.map(x=>x.casts.map(c=>[c.id,c.age,c.locks])),roots);
  assert.ok(resumed.every(x=>x.fragments===0&&x.alive.length===2));
  battle.hit(near,near.hp*2,{execute:true});
  assert.equal(near.hp,1);
  battle.applyStatus(giant,EFFECTS.stun(3));
  await finale.advance(5.75);
  const cancelled=await Promise.all(pages.map(roomView));
  assert.ok(cancelled.every(x=>x.casts.length===1&&x.casts[0].kind===MECH&&x.alive.join()===String(far.id)&&x.fragments===0));
  await finale.advance(6.73);
  const verdict=await Promise.all(pages.map(roomView));
  assert.ok(verdict.every(x=>x.alive.length===0&&x.fragments===1&&x.casts[0].verdict));
  await finale.advance(7.00);
  await reloadAt(pages[0],battle.time);
  const aftermath=await roomView(pages[0]);
  assert.ok(aftermath.alive.length===0&&aftermath.casts[0].verdict);
  assert.equal(aftermath.casts[0].locks+aftermath.fragments,0);
  await finale.advance(8.20);
  assert.ok((await Promise.all(pages.map(roomView))).every(x=>x.casts.length===0&&x.fragments===0));
  assert.deepEqual(finale.errors,[]);
  overlap={resumed:resumed[0].casts.map(c=>c.kind),cancelledCasterClean:true,syncedVerdictFragments:verdict.map(v=>v.fragments)};
 }finally{await finale.close();}

 const arc=await roomFixture(browser,base,b=>{
  b.addUnit('zombies',CATAPULT,4,4,5);
  for(const lane of [3,4,5])plant(b,lane,1);
 });
 try{
  await arc.advance(1.12);
  const before=await Promise.all(arc.pages.map(roomView));
  const positions=before.map(x=>x.casts[0].shots);
  assert.ok(positions.every(shots=>shots.length===6));
  await Promise.all(arc.pages.map(page=>reloadAt(page,arc.battle.time)));
  const resumed=await Promise.all(arc.pages.map(roomView));
  assert.deepEqual(resumed.map(x=>x.casts[0].shots),positions);
  assert.deepEqual(arc.errors,[]);
  return {transport:'Two browser clients consuming serialized server-room snapshots',overlap,restoredAirborneShots:positions[0].length};
 }finally{await arc.close();}
}

export async function checkZombieLegacy(page){
 const data=await page.evaluate(async()=>{
  const {ZOMBIES}=await import('/game/duel.js');
  const {Vector3}=await import('/game/three.js');
  const {DOLPHIN}=await import('/game/dolphin-skill.js');
  const {JACK_SKILLS,jackBlastAt}=await import('/game/jack-skill.js');
  const {BUNGEE_STARS,BUNGEE_VERDICT}=await import('/game/bungee-skill.js');
  const {YETI_VERDICT}=await import('/game/yeti-skill.js');
  const {ARMORED_DUCK}=await import('/game/armored-ducky-skill.js');
  const {SHIELD_STARS}=await import('/game/shield-zombie-skill.js');
  const {laneZ}=await import('/game/config.js');
  const {battle:b,world:w}=__garden;
  const q=__stageQA;
  const begin=async(kind,star)=>{
   __garden.pause(true);w.clear();b.configureLab({kind,star,catalog:'zombies'});
   b.step(1/60);await q.frame();
   return b.demoHost;
  };
  const advance=async time=>{
   while(time-b.time>1/60+1e-8)b.step(1/60);
   if(time-b.time>1e-8)b.step(time-b.time);
   const events=b.events.slice();await q.frame();
   return events;
  };
  const anchors=[];
  const verdicts=[];
  for(const quality of ['full','light','still']){
   const select=document.querySelector('#quality');select.value=quality;select.dispatchEvent(new Event('change',{bubbles:true}));
   const charger=await begin('charger',5);
   const chargeEvents=await advance(2.2);
   const collisions=chargeEvents.filter(e=>e.type==='chargeImpact'&&e.source===charger.id);
   anchors.push({name:'charge-impact',quality,contacts:collisions.length,
    locations:collisions.every(e=>Number.isFinite(e.x)&&e.lane>=0&&e.lane<9)});

   const shield=await begin('shield',2);
   const flight=SHIELD_STARS[1];
   await advance(shield.meleeCast.started+flight.launch+.02);
   const shieldView=w.zombieMelee.entries.get(shield.id);
   const {shieldFlight}=await import('/game/shield-zombie-skill.js');
   const path=shieldFlight(shield.meleeCast,b.time-shield.meleeCast.started);
   anchors.push({name:'shield-flight',quality,error:shieldView.nodes[0].distanceTo(new Vector3(
    path.x,.81+path.lift,laneZ(shield.lane)+path.depth))});

   const steel=await begin('shield',5),orbit=steel.meleeCast.started+SHIELD_STARS[4].orbitStart;
   await advance(orbit-.008);
   const source=b.units.find(unit=>unit.kind);
   b.projectiles=[];
   for(const plant of b.units.filter(unit=>unit.kind))plant.cooldown=100;
   b.launch(source,steel,'bolt',b.attackContext(source),{normal:false,announce:false});
   const shot=b.projectiles.at(-1);
   delete shot.mouthUntil;shot.z=laneZ(shot.lane);
   await q.frame();
   const origin=w.actors.shots.get(shot.id).root.position.clone();
   const events=await advance(orbit+.002);
   const reflection=events.find(e=>e.type==='meleeSkill'&&e.cue==='reflect'&&e.projectileId===shot.id);
   const rift=w.zombieMelee.effects.find(e=>e.from===reflection?.at&&e.style==='rift'&&e.width===1.20);
   anchors.push({name:'shield-reflection',quality,error:rift?.mesh.position.distanceTo(origin),
    projectile:origin.toArray(),reflection:rift?.mesh.position.toArray()});

   const dolphin=await begin('classic-dolphin-rider',3),cast=dolphin.dolphinCast;
   await advance(cast.start+DOLPHIN[3].dive+.12);
   const underwater=w.dolphin.actors.get(dolphin.id);
   const submerged=underwater.fins.visible;
   const returned=await advance(cast.start+DOLPHIN[3].contact+.02);
   const surface=returned.find(e=>e.type==='dolphinSurface'),ram=returned.find(e=>e.type==='dolphinRam');
   const splash=w.dolphin.bursts.live.find(s=>surface&&s.start===surface.at);
   anchors.push({name:'dolphin-surface',quality,submerged,ram:!!ram,error:splash?.root.position.distanceTo(
    new Vector3(surface.x,.14,laneZ(surface.lane)))});

   const jumper=await begin('classic-bungee-zombie',1),one=jumper.bungeeCast;
   await advance(one.start+BUNGEE_STARS[0].hits[0][0]);
   const single=w.bungee.casts.get(one.id),body=w.actors.entries.get(one.targets[0].id).sprite;
   anchors.push({name:'bungee-grab',quality,error:single.hooks[0].root.getWorldPosition(new Vector3())
    .distanceTo(body.localToWorld(new Vector3(0,.60,0)))});

   const host=await begin('classic-bungee-zombie',5),five=host.bungeeCast;
   await advance(five.start+2);
   const stage=w.bungee.casts.get(five.id);
   const before=stage.targets.size;
   await advance(five.start+4.1);
   const grip=stage.targets.values().next().value;
   const position=grip.line.geometry.attributes.position;
   const rope=new Vector3().fromBufferAttribute(position,0).lerp(new Vector3().fromBufferAttribute(position,1),.5);
   const anchorError=rope.distanceTo(grip.grip.position);
   const winches=stage.winches.map(item=>item.root.position.x);
   for(let i=0;i<6;i++)await q.frame();
   const drift=Math.max(0,...stage.winches.map((item,i)=>Math.abs(item.root.position.x-winches[i])));
   const victims=five.rite.targets.map(t=>t.id);
   await advance(five.start+BUNGEE_VERDICT-1/60);
   const aliveBefore=b.units.filter(u=>victims.includes(u.id)).length;
   await advance(five.start+BUNGEE_VERDICT+.02);
   verdicts.push({name:'bungee',quality,before,anchorError,drift,aliveBefore,targets:victims.length,
    aliveAfter:b.units.filter(u=>victims.includes(u.id)).length,fragments:w.bungee.fragments.length});

   for(const kind of ['classic-zombie-yeti','classic-cone-ducky','classic-bucket-ducky']){
    const host=await begin(kind,5),snow=kind==='classic-zombie-yeti';
    const cast=snow?host.yetiCast:host.meleeCast,start=cast.start??cast.started;
    const at=snow?YETI_VERDICT:ARMORED_DUCK[kind][4].judge;
    const ids=cast.rite.targets.map(t=>t.id);
    await advance(start+at-1/60);
    const stage=snow?w.yeti.entries.get(cast.id):w.armoredDucky.entries.get(cast.id)?.finale;
    const alive=b.units.filter(u=>ids.includes(u.id));
    await advance(start+at+.02);
    verdicts.push({name:kind,quality,stage:!!stage,aliveBefore:alive.length,targets:ids.length,
     aliveAfter:b.units.filter(u=>ids.includes(u.id)).length,fragments:snow?w.yeti.shards.length:w.armoredDucky.fragments.length});
   }
  }
  const select=document.querySelector('#quality');select.value='full';select.dispatchEvent(new Event('change',{bubbles:true}));
  const jack=await begin('classic-jack-in-the-box',5);
  await advance(jack.jackCast.start+jackBlastAt(JACK_SKILLS[5])+.033);
  const flashes=document.querySelector('#reduce-flashes'),shake=document.querySelector('#reduce-shake');
  const light=()=>({pulse:w.jack.screenQuad.material.uniforms.pulse.value,
   flash:w.jack.entries.get(jack.id).flash.material.opacity,bloom:w.bloom.quad.material.uniforms.strength.value});
  const before=light();flashes.checked=true;flashes.dispatchEvent(new Event('change',{bubbles:true}));await q.frame();
  const after=light(),comfort={before,after,quality:w.quality,shake:shake.checked};
  flashes.checked=false;flashes.dispatchEvent(new Event('change',{bubbles:true}));

  // Draw one active frame for every default rehearsal, plus the detailed probes above.
  const inactive=[],missingRender=[];
  let rendered=0;
  for(const kind of Object.keys(ZOMBIES))for(const star of [1,2,3,4,5]){
   w.clear();
   b.configureLab({kind,star,catalog:'zombies'});
   const id=b.demoHost.id;
   for(let frame=0;frame<720;frame++){
    b.step(1/60);
    if(b.events.some(e=>(e.id===id||e.source===id)&&!['statusStart','statusEnd','damageNumber','death','plantDeath'].includes(e.type))){
     await q.frame();
     if(b.demoHost&&!w.actors.entries.has(id))missingRender.push({kind,star});
     rendered++;
     break;
    }
    if(frame===719)inactive.push({kind,star});
   }
  }
  w.clear();
  return {anchors,verdicts,comfort,trialSmoke:{total:Object.keys(ZOMBIES).length*5,rendered,inactive,missingRender}};
 });
 for(const row of data.anchors){
  const message=JSON.stringify(row);
  if(row.name==='charge-impact')assert.ok(row.locations&&row.contacts>0,message);
  else assert.ok(row.error>=0&&row.error<.025,message);
  if(row.name==='dolphin-surface')assert.ok(row.submerged&&row.ram,message);
 }
 for(const row of data.verdicts){
  const message=JSON.stringify(row);
  assert.ok(row.targets>0&&row.aliveBefore===row.targets&&row.aliveAfter===0&&row.fragments>0,message);
  if(row.name==='bungee')assert.ok(row.before===0&&row.anchorError<.001&&row.drift===0,message);
  else assert.ok(row.stage,message);
 }
 for(const effect of ['pulse','flash','bloom'])assert.ok(data.comfort.before[effect]>0&&
  data.comfort.after[effect]>0&&data.comfort.after[effect]<data.comfort.before[effect]*.5,JSON.stringify(data.comfort));
 assert.ok(data.comfort.quality==='full'&&!data.comfort.shake);
 assert.deepEqual(data.trialSmoke.inactive,[]);
 assert.deepEqual(data.trialSmoke.missingRender,[]);
 return data;
}
