import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {checkRoomRecovery,checkZombieLegacy} from './zombie-legacy-qa.mjs';

const modulePath=process.env.PLAYWRIGHT_MODULE;
const {chromium}=await import(modulePath?pathToFileURL(modulePath).href:'playwright');
const port=Number(process.env.ZOMBIE_QA_PORT??5972);
const base=process.env.GAME_QA_URL??`http://127.0.0.1:${port}/`;
const out=process.env.ZOMBIE_QA_OUTPUT??join(tmpdir(),'zombie-stage-qa');
const server=process.env.GAME_QA_URL?null:spawn(process.execPath,['tools/serve_game.mjs','--port',String(port)],{windowsHide:true,stdio:'inherit'});
const software=process.env.ZOMBIE_QA_SOFTWARE==='1';
const cases=['classic-catapult-zombie','classic-gargantuar','classic-ladder-zombie','classic-dr-zomboss'];
const tiers=['full','light','still'];
const report={checkedAt:new Date().toISOString(),cases:[],timing:[],errors:[]};
let browser;

try {
 await mkdir(out,{recursive:true});
 for(let i=0;i<80;i++){
  if(await fetch(new URL('/api/health',base)).then(r=>r.ok).catch(()=>false))break;
  await delay(100);
 }
 browser=await chromium.launch({
  executablePath:process.env.ZOMBIE_QA_BROWSER,
  args:software?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]
 });
 const page=await browser.newPage({viewport:{width:1360,height:850},reducedMotion:'no-preference'});
 page.on('pageerror',error=>report.errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error')report.errors.push(message.text());});
 await page.goto(new URL('?qa=1',base).href);
 await page.waitForFunction(()=>window.__garden&&document.querySelector('#loader').hidden,undefined,{timeout:60000});
 report.renderer=await page.evaluate(()=>{
  const gl=__garden.world.renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
  return debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
 });
 await page.locator('#welcome-zombies').click();
 report.library=await page.evaluate(()=>{
  const ids=[...document.querySelectorAll('[data-zombie]')].map(node=>node.dataset.zombie);
  const cards=ids.map(id=>{
   document.querySelector(`[data-zombie="${id}"]`).click();
   return [1,2,3,4,5].map(star=>{
    document.querySelector(`[data-star="${star}"]`).click();
    return document.querySelector('#skill-steps').children.length?document.querySelector('#skill-name').textContent:'';
   });
  });
  return {cards:ids.length,starCards:cards.flat().filter(Boolean).length};
 });
 assert.equal(report.library.starCards,report.library.cards*5);
 await page.locator('[data-zombie="classic-bungee-zombie"]').evaluate(node=>node.click());
 await page.locator('[data-star="1"]').evaluate(node=>node.click());
 await page.locator('#replay-skill').evaluate(node=>node.click());
 await page.evaluate(async()=>{
  const {FINAL_ROSTER,CATAPULT,GIANT,LADDER,MECH}=await import('/game/final-roster-cards.js');
  const {ALMANAC_ZOMBIES}=await import('/game/almanac-cards.js');
  const {Vector3,Box3}=await import('/game/three.js');
  const {setCell}=await import('/game/board-occupancy.js');
  const {laneZ}=await import('/game/config.js');
  const {battle:b,world:w}=__garden;
  const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const view=()=>w.finalRoster.casts.get(b.demoHost.rosterCast?.id);
  const screen=point=>{
   const p=point.clone().project(w.camera),r=w.renderer.domElement.getBoundingClientRect();
   return {x:(p.x+1)*r.width/2,y:(1-p.y)*r.height/2,w:r.width,h:r.height};
  };
  const screenError=(from,to)=>{
   const a=screen(from),z=screen(to);
   return Math.hypot(a.x-z.x,a.y-z.y);
  };
  const setup=async(kind,star,lane=4,side='zombies')=>{
   __garden.pause(true);w.clear();
   b.configureLab({kind,star,catalog:'zombies'});
   b.playerTeam=side;
   if(lane!==4){
    setCell(b.demoHost,lane,5);
    const t=b.addUnit('plants','pea',1,lane,4);
    Object.assign(t,{hp:6500,maxHp:6500,speed:0,range:0,damage:0,abilityId:'bite'});
   }
   b.events.length=0;
   b.step(1/60);await frame();
   const clip=ALMANAC_ZOMBIES[kind]?.clips.attack;
   if(clip){
    const deadline=performance.now()+6000;
    while(!w.actors.meta[clip]&&performance.now()<deadline)await frame();
    if(!w.actors.meta[clip])throw new Error('Attack atlas unavailable: '+clip);
    await frame();
   }
   return FINAL_ROSTER[kind]?.[star-1];
  };
  const age=async to=>{
   const end=b.demoHost.rosterCast.start+to;
   while(end-b.time>1/60+1e-8)b.step(1/60);
   if(end-b.time>1e-8)b.step(end-b.time);
   await frame();
  };
  const principal=c=>({
   [CATAPULT]:()=>[...c.props.rigs.map(rig=>rig.base),c.props.chief],
   [GIANT]:()=>[c.props.hammer,...c.props.cliffs],
   [LADDER]:()=>[...c.props.spans.map(span=>span.node),...c.props.posts],
   [MECH]:()=>[...c.props.arms.flatMap(arm=>[arm.fist,arm.upper,arm.lower,arm.coolant,arm.heat]),
    ...c.props.tanks.map(tank=>tank.node),c.props.pylons.at(-1)]
  })[c.kind]();
  const pose=()=>principal(view()).filter(node=>node?.visible).map(node=>
   [...node.getWorldPosition(new Vector3()).toArray(),...node.quaternion.toArray(),...node.scale.toArray()]);
  const framing=nodes=>{
   let overflow=0;
   for(const node of nodes.filter(node=>node?.visible)){
    const {min,max}=new Box3().setFromObject(node);
    for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
     const p=screen(new Vector3(x,y,z));
     overflow=Math.max(overflow,-p.x,p.x-p.w,-p.y,p.y-p.h);
    }
   }
   return overflow;
  };
  const alive=t=>Boolean(b.units.find(unit=>unit.id===t.id)?.hp);
  const intact=targets=>targets.filter(target=>{
   const sprite=w.actors.entries.get(target.id)?.sprite;
   if(!sprite?.visible||sprite.material.opacity<.6)return false;
   const point=screen(sprite.localToWorld(new Vector3(0,.55,0)));
   return point.x>=0&&point.x<=point.w&&point.y>=0&&point.y<=point.h;
  }).length;
  const contacts=()=>{
   const c=view(),p=c.props;
   if(c.kind===GIANT){
    const grip=c.root.worldToLocal(p.grip.localToWorld(new Vector3(0,-.5,0)));
    const head=c.root.worldToLocal(p.striker.getWorldPosition(new Vector3()));
    return {gripError:grip.distanceTo(c.hand),groundError:head.distanceTo(new Vector3(c.focus.x,.08,laneZ(c.focus.lane)))};
   }
   if(c.kind===MECH){
    const cap=c.root.worldToLocal(p.cap.getWorldPosition(new Vector3()));
    const fist=p.arms[0].fist.position.clone().lerp(p.arms[1].fist.position,.5);
    return {pinError:cap.distanceTo(fist)};
   }
   if(c.kind===LADDER){
    const heights=p.spans.map(span=>Math.min(...span.feet.map(foot=>foot.getWorldPosition(new Vector3()).y)));
    return {groundError:Math.max(...heights.map(y=>Math.abs(y-.08)))};
   }
   return {};
  };
  window.__stageQA={setup,age,frame,view,pose,framing,principal,alive,intact,contacts,screenError,Vector3,CATAPULT,GIANT,LADDER,MECH};
 });

 report.bungee=await page.evaluate(async()=>{
  const {battle:b}=__garden;
  await __stageQA.setup('classic-bungee-zombie',1);
  const target=b.units.find(unit=>unit.team==='plants');
  for(let i=0;i<60;i++)b.step(1/60);
  return {tookDamage:target.hp<target.maxHp};
 });
 assert.ok(report.bungee.tookDamage);

 report.launches=await page.evaluate(async()=>{
  const q=__stageQA,result=[];
  for(const [kind,star,lane,side] of [[q.CATAPULT,1,4,'zombies'],[q.CATAPULT,4,0,'plants'],[q.MECH,1,4,'zombies']]){
   const spec=await q.setup(kind,star,lane,side);
   await q.age(spec.hits[0].arc[0]);
   const c=q.view();
   const pixels=[...c.projectiles.values()].filter(p=>p.shot.visible).map(p=>{
    const origin=kind===q.CATAPULT?c.props.rigs[p.rig??0].tray.getWorldPosition(new q.Vector3()):
     c.root.localToWorld(c.muzzle.clone());
    return q.screenError(p.shot.getWorldPosition(new q.Vector3()),origin);
   });
   result.push({kind,star,lane,side,pixels});
  }
  return result;
 });
 for(const row of report.launches){
  assert.ok(row.pixels.length>0,row.kind);
  assert.ok(Math.max(...row.pixels)<2,JSON.stringify(row));
 }

 for(const quality of tiers){
  await page.locator('#quality').selectOption(quality);
  for(const kind of cases){
   for(const lane of [4,0,8]){
    const side=lane===8?'plants':'zombies';
    const [row,verdict]=await page.evaluate(async({kind,lane,side})=>{
     const q=__stageQA,{world:w}=__garden,spec=await q.setup(kind,5,lane,side);
     const c=q.view(),targets=c.targets;
     await q.age(spec.hold-.45);
     const approach=q.framing(q.principal(c));
     await q.age(spec.hold+.04);
     const before=q.pose();
     await q.age(spec.hold+.26);
     const after=q.pose(),overflow=Math.max(approach,q.framing(q.principal(c))),visible=q.intact(targets);
     const holdMovement=Math.max(0,...after.flatMap((row,i)=>row.map((x,j)=>Math.abs(x-before[i]?.[j]))));
     return [{kind,lane,side,holdMovement,overflow,visible,targets:targets.length,
      hiddenOnHold:w.damageNumbers.layer.style.visibility==='hidden'},spec.verdict];
    },{kind,lane,side});
    if(quality==='full'&&(lane===4||lane===0))await page.locator('#arena').screenshot({path:join(out,`${kind}-${lane}-hold.png`)});
    Object.assign(row,await page.evaluate(async({kind,verdict})=>{
     const q=__stageQA,{world:w}=__garden,c=q.view();
     const impact=c.spec.impact??(kind===q.LADDER?5.49:verdict);
     await q.age(impact);
     const contacts=q.contacts(),impactOverflow=q.framing(q.principal(c));
     await q.age(verdict-1/60);
     const aliveBefore=c.targets.filter(q.alive).length;
     await q.age(verdict);
     return {verdict,aliveBefore,aliveAfter:c.targets.filter(q.alive).length,contacts,impactOverflow,
      shards:w.finalRoster.frags.filter(f=>f.pieces&&Math.abs(f.from-c.finaleAt)<1e-7).length,
      hiddenOnVerdict:w.damageNumbers.layer.style.visibility==='hidden',
      numbers:w.damageNumbers.layer.children.length};
    },{kind,verdict}),{quality});
    if(lane===4&&quality==='full')await page.locator('#arena').screenshot({path:join(out,`${kind}-verdict.png`)});
    report.cases.push(row);
   }
  }
 }

 await page.locator('#quality').selectOption('full');
 await page.locator('.visual-comfort summary').click();
 await page.locator('#reduce-flashes').check();
 assert.deepEqual(await page.evaluate(()=>[__garden.world.reduceFlashes,__garden.world.reduceShake]),[true,false]);
 await page.locator('#reduce-shake').check();
 await page.locator('#reduce-flashes').uncheck();
 assert.deepEqual(await page.evaluate(()=>[__garden.world.reduceFlashes,__garden.world.reduceShake]),[false,true]);
 await page.locator('#reduce-shake').uncheck();
 await page.locator('.visual-comfort summary').click();

 for(const quality of tiers){
  await page.locator('#quality').selectOption(quality);
  report.timing.push(await page.evaluate(async quality=>{
   const q=__stageQA,{battle:b,world:w}=__garden;
   await q.setup(q.MECH,5);
   await q.age(4.65);
   for(const [i,kind] of [q.CATAPULT,q.LADDER,q.GIANT].entries()){
    b.addUnit('zombies',kind,4,3+i,5);
    const t=b.addUnit('plants','pea',1,3+i,4);
    Object.assign(t,{hp:8500,maxHp:8500,speed:0,range:0,damage:0,abilityId:'bite'});
   }
   await q.age(5.05);
   __garden.pause(false);
   const times=[];
   let peakCasts=0,verdictDuringSample=false,last=await new Promise(requestAnimationFrame);
   const cast=q.view();
   while(times.length<150||!verdictDuringSample&&times.length<480){
    const next=await new Promise(requestAnimationFrame);
    times.push(next-last);last=next;
    peakCasts=Math.max(peakCasts,w.finalRoster.casts.size);
    verdictDuringSample||=cast.finaleAt!==undefined;
   }
   __garden.pause(true);
   times.sort((a,b)=>a-b);
   const percentile=p=>+times[Math.ceil(times.length*p)-1].toFixed(1);
   return {quality,frames:times.length,peakCasts,verdictDuringSample,p50:percentile(.5),p95:percentile(.95),max:+times.at(-1).toFixed(1)};
  },quality));
 }
 for(const row of report.cases){
  const message=JSON.stringify(row);
  assert.equal(row.aliveBefore,row.targets,message);
  assert.equal(row.aliveAfter,0,message);
  assert.ok(row.shards>0,message);
  assert.ok(row.holdMovement<.001,message);
  assert.ok(Math.max(row.overflow,row.impactOverflow)<2,message);
  assert.equal(row.visible,row.targets,message);
  assert.ok(row.hiddenOnHold&&row.hiddenOnVerdict&&row.numbers===0,message);
  for(const error of Object.values(row.contacts))assert.ok(error<.025,message);
 }
 for(const sample of report.timing)assert.ok(sample.peakCasts===4&&sample.verdictDuringSample,JSON.stringify(sample));
 report.recovery=await checkRoomRecovery(browser,base);
 report.legacy=await checkZombieLegacy(page);
 await page.setViewportSize({width:390,height:844});
 await page.locator('#quality').selectOption('full');
 await page.locator('.visual-comfort summary').click();
 report.mobile=await page.evaluate(async()=>{
  const q=__stageQA,spec=await q.setup(q.MECH,5,0);
  await q.age(spec.hold+.20);
  const element=document.querySelector('.visual-comfort>div').getBoundingClientRect();
  return {menuInView:element.left>=0&&element.right<=innerWidth,overflow:q.framing(q.principal(q.view()))};
 });
 assert.ok(report.mobile.menuInView&&report.mobile.overflow<2,JSON.stringify(report.mobile));
 assert.deepEqual(report.errors,[]);
}finally{
 await browser?.close();
 server?.kill();
 await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({out,renderer:report.renderer,library:report.library,launches:report.launches,
  stages:report.cases.length,timing:report.timing,recovery:report.recovery,
  legacy:report.legacy&&{trials:report.legacy.trialSmoke,anchors:report.legacy.anchors.length,
   verdicts:report.legacy.verdicts.length,comfort:report.legacy.comfort},errors:report.errors},null,2));
}
