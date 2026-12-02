import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {frameKinds,frameLanes,frameSchedule} from '../game/tests/fixtures/zombie-frame-fixture.js';

const playwright=process.env.PLAYWRIGHT_MODULE;
const {chromium}=await import(playwright?pathToFileURL(playwright).href:'playwright');
const port=Number(process.env.ZOMBIE_FRAME_PORT??5976);
const origin=process.env.GAME_QA_URL??`http://127.0.0.1:${port}/`;
const out=process.env.ZOMBIE_FRAME_OUTPUT??join(tmpdir(),'zombie-frame-matrix');
const report={checkedAt:new Date().toISOString(),cases:[],errors:[]};
const filter=process.env.ZOMBIE_FRAME_KINDS?.split(',');
const profiles=frameKinds.filter(kind=>!filter||filter.includes(kind))
 .map(kind=>[kind,frameLanes.flatMap(lane=>[1,2,3,4,5].map(star=>frameSchedule(kind,star,lane)))]);
const server=process.env.GAME_QA_URL?null:spawn(process.execPath,['tools/serve_game.mjs','--port',String(port)],{windowsHide:true,stdio:'inherit'});
let browser;

try{
 await mkdir(out,{recursive:true});
 for(let i=0;i<80;i++){
  if(await fetch(new URL('/api/health',origin)).then(r=>r.ok).catch(()=>false))break;
  await delay(100);
 }
 browser=await chromium.launch({executablePath:process.env.ZOMBIE_QA_BROWSER,
  args:process.env.ZOMBIE_QA_SOFTWARE==='1'?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]});
 const page=await browser.newPage({viewport:{width:1040,height:650},reducedMotion:'no-preference'});
 page.on('pageerror',error=>report.errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error')report.errors.push(message.text());});
 await page.goto(new URL('?qa=1',origin).href);
 await page.waitForFunction(()=>window.__garden&&document.querySelector('#loader').hidden,undefined,{timeout:60000});
 await page.evaluate(()=>__garden.pause(true));
 report.renderer=await page.evaluate(()=>{
  const gl=__garden.world.renderer.getContext(),extension=gl.getExtension('WEBGL_debug_renderer_info');
  return extension?gl.getParameter(extension.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
 });
 await page.evaluate(async()=>{
  const {frameTrial,frameDt,frameEps,contactOf,belongs}=await import('/game/tests/fixtures/zombie-frame-fixture.js');
  const {Vector3}=await import('/game/three.js');
  const {FINAL_ROSTER,ROSTER_HOLD}=await import('/game/final-roster-cards.js');
  const {SHIELD_STARS}=await import('/game/shield-zombie-skill.js');
  const {SHELL_STARS}=await import('/game/shell-zombie-skill.js');
  const {FLAG_SKILLS}=await import('/game/flag-skill.js');
  const {SNORKEL_SKILLS}=await import('/game/snorkel-skill.js');
  const {JACK_SKILLS}=await import('/game/jack-skill.js');
  const {CONE_STARS}=await import('/game/cone-skill.js');
  const {BUCKET_STARS}=await import('/game/bucket-skill.js');
  const {DUCKY_STARS}=await import('/game/ducky-skill.js');
  const {ARMORED_DUCK}=await import('/game/armored-ducky-skill.js');
  const {BUNGEE_HOLD,BUNGEE_RELEASE}=await import('/game/bungee-skill.js');
  const {YETI_HOLD,YETI_VERDICT}=await import('/game/yeti-skill.js');
  const {world:w}=__garden;
  const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const palette=['full','light','still'];
  const holds={
   shield:[SHIELD_STARS[4].hold,SHIELD_STARS[4].drop],
   shell:[SHELL_STARS[4].hold,SHELL_STARS[4].drop],
   'classic-conehead':[CONE_STARS[4].hold,CONE_STARS[4].drop],
   'classic-buckethead':[BUCKET_STARS[4].hold,BUCKET_STARS[4].collision],
   'classic-ducky-tube':[DUCKY_STARS[4].hold,DUCKY_STARS[4].collapse],
   'classic-flag-zombie':[FLAG_SKILLS[5].hold,FLAG_SKILLS[5].slam],
   'classic-snorkel':[SNORKEL_SKILLS[5].collapse,SNORKEL_SKILLS[5].collapse+SNORKEL_SKILLS[5].pause],
   'classic-jack-in-the-box':[JACK_SKILLS[5].holdAt,JACK_SKILLS[5].holdAt+JACK_SKILLS[5].hold],
   'classic-bobsled-team':[5.5,5.8],'classic-balloon-zombie':[5.7,6],'classic-pogo-zombie':[5.7,6],
   'classic-digger-zombie':[5.7,6],'classic-zombie-yeti':[YETI_HOLD,YETI_VERDICT],
   'classic-bungee-zombie':[BUNGEE_HOLD,BUNGEE_RELEASE]
  };
  for(const [id,stars] of Object.entries(ARMORED_DUCK))holds[id]=[stars[4].hold,stars[4].collapse];
  for(const [id,stars] of Object.entries(FINAL_ROSTER))holds[id]=[stars[4].hold,stars[4].hold+ROSTER_HOLD];

  const mainPose=(kind,host)=>{
   const cast=host.rosterCast??host.meleeCast??host.jackCast??host.flagCast??host.bungeeCast??host.snorkelCast??
    host.sledCast??host.balloonCast??host.pogoCast??host.diggerCast??host.yetiCast;
   const roster=w.finalRoster.casts.get(cast?.id)?.props;
   if(roster){
    const objects=[
     roster.chief,roster.hammer,roster.scissors?.[0]?.root,roster.combs?.[0]?.node,
     roster.spans?.[0]?.node,roster.arms?.[0]?.fist
    ].filter(Boolean);
    if(objects.length)return objects.flatMap(pose);
   }
   const melee=w.zombieMelee.entries.get(host.id);
   const lead={
    shield:()=>melee?.nodes?.[0]?.toArray()??[],
    shell:()=>melee?.point?.toArray()??[],
    'classic-conehead':()=>pose(w.cone.entries.get(host.id)?.road?.core),
    'classic-buckethead':()=>pose(w.bucket.entries.get(host.id)?.kingdom?.planets[0]?.group),
    'classic-ducky-tube':()=>pose(w.ducky.entries.get(cast?.id)?.hands),
    'classic-cone-ducky':()=>pose(w.armoredDucky.entries.get(cast?.id)?.finale?.block),
    'classic-bucket-ducky':()=>pose(w.armoredDucky.entries.get(cast?.id)?.finale?.hull?.g),
    'classic-flag-zombie':()=>pose(w.flag.entries.get(host.id)?.core),
    'classic-jack-in-the-box':()=>pose(w.jack.entries.get(host.id)?.core),
    'classic-bungee-zombie':()=>pose(w.bungee.casts.get(cast?.id)?.ship),
    'classic-snorkel':()=>pose(w.snorkel.actors.get(host.id)?.globe),
    'classic-balloon-zombie':()=>pose(w.balloon.active.get(cast?.id)?.giant),
    'classic-digger-zombie':()=>pose(w.digger.entries.get(cast?.id)?.mine?.engine?.root),
    'classic-zombie-yeti':()=>pose(w.yeti.entries.get(cast?.id)?.rig.root),
    'classic-pogo-zombie':()=>pose(w.pogo.casts.get(cast?.id)?.core),
    'classic-bobsled-team':()=>pose(w.bobsled.rigs.get(host.id)?.rack)
   };
   return lead[kind]?.()??[];
  };
  function pose(mesh){
   return mesh?.visible?[...mesh.position.toArray(),...mesh.quaternion.toArray(),...mesh.scale.toArray()]:[];
  }
  const fragmentCount=(kind,host,at,victims)=>{
   const within=t=>Math.abs(t-at)<frameEps;
   if(FINAL_ROSTER[kind])return w.finalRoster.frags.filter(f=>f.pieces&&within(f.from)).length;
   const pool={
    'classic-conehead':w.cone.shards,'classic-buckethead':w.bucket.shards,
    'classic-ducky-tube':w.ducky.fragments,'classic-cone-ducky':w.armoredDucky.fragments,'classic-bucket-ducky':w.armoredDucky.fragments,
    'classic-flag-zombie':w.flag.shards,'classic-bungee-zombie':w.bungee.fragments,'classic-digger-zombie':w.digger.gold,
    'classic-zombie-yeti':w.yeti.shards,'classic-balloon-zombie':w.balloon.bursts,'classic-pogo-zombie':w.pogo.bursts
   }[kind];
   if(pool)return pool.filter(f=>within(f.start??f.at)).length;
   if(kind==='classic-bobsled-team')return w.bobsled.decals.filter(f=>within(f.at)).length;
   return victims.filter(id=>{const e=w.actors.entries.get(id);return e?.meleeVerdict&&within(e.deadAt);}).length;
  };
  const airborneBreak=(kind,host,id)=>{
   if(kind==='classic-balloon-zombie')return w.balloon.active.get(host.balloonCast?.id)?.targets.get(id)?.shatterCut.value;
   if(kind==='classic-pogo-zombie')return w.pogo.casts.get(host.pogoCast?.id)?.targets.get(id)?.body.shatterCut.value;
   return null;
  };
  const projected=(sprite,point=new Vector3(0,.55,0))=>sprite.localToWorld(point).project(w.camera);
  const inView=center=>{
   return Number.isFinite(center.x)&&Number.isFinite(center.y)&&Math.abs(center.x)<=1.025&&Math.abs(center.y)<=1.025;
  };
  const finaleSamples={
   'classic-zombie-yeti':[6.25,6.62,6.95],
   'classic-pogo-zombie':[6.16,6.27,6.38,6.55],
   'classic-balloon-zombie':[6.40,6.57,6.72]
  };
  const lumaCanvas=document.createElement('canvas');
  lumaCanvas.width=256;lumaCanvas.height=128;
  const luma=lumaCanvas.getContext('2d',{willReadFrequently:true});
  function brightestBand(){
   luma.drawImage(w.renderer.domElement,0,0,lumaCanvas.width,lumaCanvas.height);
   const {data}=luma.getImageData(59,45,138,45);
   let maximum=0;
   for(let offset=0;offset<data.length;offset+=138*4){
    let bright=0;
    for(let i=offset;i<offset+138*4;i+=4)if(Math.min(data[i],data[i+1],data[i+2])>=235)bright++;
    maximum=Math.max(maximum,bright/138);
   }
   return maximum;
  }
  const corner=new Vector3();
  function highestPoint(root){
   if(!root?.visible)return null;
   root.updateWorldMatrix(true,true);
   let top=-Infinity;
   root.traverseVisible(mesh=>{
    const geometry=mesh.geometry;
    if(!geometry||mesh.segments||geometry.attributes.coilT||geometry.attributes.position.count<=4&&!mesh.material.map)return;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    const {min,max}=geometry.boundingBox;
    for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z])
     top=Math.max(top,corner.set(x,y,z).applyMatrix4(mesh.matrixWorld).project(w.camera).y);
   });
   return Number.isFinite(top)?top:null;
  }
  function composition(kind,host){
   if(kind==='classic-zombie-yeti'){
    const rig=w.yeti.entries.get(host.yetiCast?.id)?.rig;
    return {body:highestPoint(rig?.body)};
   }
   if(kind==='classic-pogo-zombie'){
    const pogo=w.pogo.casts.get(host.pogoCast?.id);
    const rail=Math.max(-1,...(pogo?.rails??[]).map(highestPoint).filter(top=>top!==null));
    return {platform:highestPoint(pogo?.launchers[1]?.root),jumper:highestPoint(pogo?.big?.root),core:highestPoint(pogo?.core),rail};
   }
   return {};
  }
  window.zombieFrameBatch=async(schedules)=>{
   const rows=[];
   const kinds=new Set();
   for(const {kind,star,lane} of schedules)for(const unit of frameTrial(kind,star,lane).battle.units){
    kinds.add(unit.kind??unit.type);kinds.add(unit.abilityId);
   }
   await Promise.all([...kinds].map(kind=>w.actors.ensureCatalogPack(kind)));
   for(const quality of palette){
    w.setQuality(quality,false);
    for(const schedule of schedules){
     const {kind,star,lane,actualLane}=schedule;
     const {battle:b,host}=frameTrial(kind,star,lane);
     // Opposite edges also exercise the opposing camera perspective.
     b.playerTeam=lane===8?'plants':'zombies';
     w.clear();w.visualTime=0;
     const issues=[];
     const terminal=schedule.terminal;
     const timings=star===5&&schedule.start!==null?holds[kind]:null;
     const holdTicks=timings?.map((t,i)=>Math.round((schedule.start+t+(i===0?.045:-.045))/frameDt));
     const frames=new Set([0,1,...(holdTicks??[])]);
     const compositionTicks=new Set();
     if(timings&&terminal&&finaleSamples[kind]){
      for(const age of finaleSamples[kind])compositionTicks.add(Math.round((schedule.start+age)/frameDt));
      for(const tick of [...holdTicks,terminal.tick-1,terminal.tick,terminal.tick+7])compositionTicks.add(tick);
      for(const tick of compositionTicks)frames.add(tick);
     }
     const framing=[];
     const impactFrames=schedule.contacts;
     // Step every combat tick. Render windows around the opening, middle and last hit, plus all holds and finishes.
     const selected=[impactFrames[0],impactFrames[Math.floor(impactFrames.length/2)],impactFrames.at(-1)];
     for(const tick of selected)if(tick!==undefined)for(const sample of [tick-1,tick,tick+1])frames.add(sample);
     if(terminal)for(const tick of [terminal.tick-1,terminal.tick,terminal.tick+1])frames.add(tick);
     const locks=terminal?.targets?.length?terminal.targets:schedule.lockedIds;
     let misses=0,offscreen=0,contacts=0,pulses=0,fragments=0,healthBefore=0,visibleBefore=0,primary=[];
     let brightBand=null;
     const hiddenTargets=[];
     let pending=[],last=0;
     for(let tick=0;tick<=Math.max(...frames);tick++){
      if(tick>0)b.step(frameDt);
      pending.push(...b.drain());
      if(!frames.has(tick))continue;
      const current=pending.filter(event=>event.at+frameDt+frameEps>=b.time);
      const direct=current.filter(event=>contactOf(event,host)&&event.type==='hit'&&Math.abs(event.at-b.time)<frameEps);
      const visualEvents=pending.filter(event=>event.at+.55>=b.time||/Start$/.test(event.type)&&belongs(event,host));
      pending=[];
      w.update(b,visualEvents,Math.min(.05,(tick-last)*frameDt),null);
      last=tick;
      for(const hit of direct){
       const victim=b.units.find(u=>u.id===hit.id&&u.hp>0);
       if(!victim)continue;
       contacts++;
       const actor=w.actors.entries.get(hit.id);
       if(actor?.contactPulse.value>.008)pulses++;
       else misses++;
       if(actor&&!inView(projected(actor.sprite)))offscreen++;
      }
      if(holdTicks?.includes(tick))primary.push(mainPose(kind,host));
      if(compositionTicks.has(tick))framing.push({age:b.time-schedule.start,...composition(kind,host)});
      if(terminal?.locked&&tick===terminal.tick-1){
       if(kind==='classic-balloon-zombie')brightBand=brightestBand();
       healthBefore=locks.filter(id=>b.units.some(u=>u.id===id&&u.hp>=1)).length;
       visibleBefore=locks.filter(id=>{
        const actor=w.actors.entries.get(id);
        const displaced=kind==='classic-bungee-zombie'?w.bungee.casts.get(host.bungeeCast?.id)?.targets.get(id)?.body:
         kind==='classic-balloon-zombie'?w.balloon.active.get(host.balloonCast?.id)?.targets.get(id)?.sprite:
         kind==='classic-pogo-zombie'?w.pogo.casts.get(host.pogoCast?.id)?.targets.get(id)?.body.sprite:null;
        const sprite=displaced?.parent.visible?displaced:actor?.sprite;
        const p=sprite?projected(sprite):null;
        const shown=actor?.root.visible&&sprite?.visible&&p&&inView(p);
        if(!shown)hiddenTargets.push({id,root:actor?.root.visible,sprite:sprite?.visible,view:p?.toArray()});
        return shown;
       }).length;
      }
      if(terminal?.locked&&tick===terminal.tick){
       fragments=fragmentCount(kind,host,terminal.at,locks);
       if(b.units.some(u=>locks.includes(u.id)&&u.hp>0))issues.push('late-death');
       if(locks.some(id=>{
        const cut=airborneBreak(kind,host,id);
        return cut!==null&&!(cut>0);
       }))issues.push('late-silhouette-break');
      }
     }
     const drift=primary.length===2&&primary[0].length&&primary[0].length===primary[1].length?
      Math.max(...primary[0].map((entry,i)=>Math.abs(entry-primary[1][i]))):null;
     if(!schedule.contacts.length)issues.push('no-contact');
     if(misses)issues.push('unmarked-contacts');
     if(offscreen)issues.push('offscreen-contact');
     if(timings&&(drift===null||!Number.isFinite(drift)||drift>.001))issues.push('hold-motion');
     if(framing.some(({body,platform,jumper,core,rail})=>[body,platform,jumper,core,rail].some(top=>top>1)))issues.push('clipped-finale-model');
     if(brightBand>.24)issues.push('overexposed-finale-band');
     if(terminal?.locked){
      if(healthBefore!==locks.length||schedule.early.length||locks.some(id=>schedule.deathFrames[id]!==terminal.tick))issues.push('death-frame');
      if(visibleBefore!==locks.length)issues.push('concealed-targets');
      if(fragments<locks.length)issues.push('missing-fragments');
     }
     rows.push({kind,star,lane,actualLane,quality,frames:frames.size,impactTicks:impactFrames.length,contacts,pulses,misses,offscreen,
      terminal:terminal?{time:terminal.at,type:terminal.type,cue:terminal.cue,locked:terminal.locked}:null,
      expected:locks.length,healthBefore,visibleBefore,hiddenTargets,fragments,hold:timings??null,drift,framing,brightBand,issues});
    }
   }
   w.clear();await frame();
   return rows;
  };
 });
 for(const [kind,cases] of profiles){
  const rows=await page.evaluate(cases=>zombieFrameBatch(cases),cases);
  report.cases.push(...rows);
  const counts={cases:rows.length,issues:rows.filter(row=>row.issues.length).length,offscreen:rows.filter(row=>row.offscreen).length};
  console.log(kind,JSON.stringify(counts));
  await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n');
 }
 assert.deepEqual(report.errors,[]);
 if(process.env.ZOMBIE_FRAME_REPORT_ONLY!=='1'){
  assert.deepEqual(report.cases.filter(row=>row.issues.length).map(({kind,star,lane,quality,issues})=>({kind,star,lane,quality,issues})),[]);
 }
}finally{
 await browser?.close();
 server?.kill();
 await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({out,renderer:report.renderer,cases:report.cases.length,
  frames:report.cases.reduce((n,row)=>n+row.frames,0),issues:report.cases.filter(row=>row.issues.length).length,errors:report.errors}));
}
