import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'/opt/homebrew/lib/node_modules/@playwright/cli/node_modules/playwright/index.mjs');const base=process.env.GAME_QA_URL||'http://127.0.0.1:5770/',dir=path.join(process.env.KIROCREW_SCRATCH||root,'v3-qa');fs.mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});const checks=[],errors=[],bad=[],screenshots={};const record=(name,data=true)=>{checks.push({name,data});console.log('PASS',name);};
function observe(p){p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});p.on('response',r=>{if(r.status()>=400)bad.push({url:r.url(),status:r.status()});});}
async function ready(p){observe(p);await p.goto(base+'?qa=1');await p.waitForFunction(()=>!!window.__garden,{timeout:20000});}
async function state(p,fn){await p.evaluate(fn);await p.waitForTimeout(120);}
async function snap(p,key,file){screenshots[key]=dir+'/'+file;await p.screenshot({path:screenshots[key]});}
try{
 const c=await browser.newContext({viewport:{width:1600,height:1000}}),p=await c.newPage();await ready(p);await p.locator('#single-play').click();assert.equal(await p.locator('#zombie-library').count(),0);assert.equal(await p.locator('.side-panel h2').textContent(),'植物技能');const layout=await p.evaluate(()=>{const a=document.getElementById('arena').getBoundingClientRect(),s=document.getElementById('library').getBoundingClientRect();return {width:a.width,height:a.height,separate:a.right<=s.left};});assert.ok(layout.width>1100&&layout.height>500&&layout.separate);record('enlarged field with separate skill catalogs; zombie tuning remains removed',layout);
 assert.deepEqual(await p.locator('.card-odds').allTextContents(),Array(4).fill('100%'));await p.locator('[data-card="0"]').click();let xy=await p.evaluate(()=>__garden.cellScreen(0,0));await p.mouse.click(xy.x,xy.y);await p.waitForFunction(()=>__garden.battle.units.some(u=>u.team==='plants'&&u.lane===0&&u.col===0));assert.equal(await p.evaluate(()=>__garden.battle.economy.plants),27);record('face-up cards can be deployed directly and charged once');
 const from=await p.evaluate(()=>__garden.cellScreen(0,0)),to=await p.evaluate(()=>__garden.cellScreen(2,0));await p.mouse.move(from.x,from.y);await p.mouse.down();await p.mouse.move(to.x,to.y,{steps:10});await p.mouse.up();await p.waitForFunction(()=>__garden.battle.units.some(u=>u.team==='plants'&&u.lane===2&&u.col===0));record('real pointer drag still rearranges deployed units');
 await p.locator('#replay-skill').click();await p.waitForFunction(()=>__garden.battle.units.find(u=>u.invulnerable)?.skill?.kind==='frost');await state(p,()=>__garden.pause(true));
 const mouth=await p.evaluate(()=>{
  const {battle,world}=__garden,u=battle.demoHost,skill=u.skill;
  const charge=skill.releaseAt-skill.start;
  const progress=Math.max(0,Math.min(1,(battle.time-skill.start)/charge));
  const socket=world.actors.mouthSocket(u.id,'frost',skill.direction,progress);
  const head=world.actors.entries.get(u.id).frostPose.head;
  const glow=world.frost.charges.get(u.id);
  return {error:socket.distanceTo(glow.position),head:head.visible||Boolean(head.mouthMesh?.visible),charge};
 });assert.ok(mouth.error<1e-5);assert.equal(mouth.head,true);assert.ok(Math.abs(mouth.charge-2)<1e-8);await snap(p,'frost','frost-mouth.png');record('frost charges at the animated mouth before releasing the board wave',mouth);
 await p.locator('[data-kind="bloom"]').click();for(const star of [1,2,3,4,5]){await p.locator(`[data-star="${star}"]`).click();await state(p,()=>{__garden.pause(true);__garden.advance(.15);});assert.equal(await p.evaluate(()=>__garden.battle.demoHost.star),star);assert.ok((await p.locator('#skill-steps li').count())>=2);}record('all five bloom tiers have dedicated release steps and working simulations');
 await p.locator('[data-star="4"]').click();await state(p,()=>{__garden.pause(true);__garden.advance(1.5);});assert.equal(await p.evaluate(()=>__garden.battle.demoHost.skill.sites.length),12);await snap(p,'zone','bloom-mycelium-pods.png');record('star-4 establishes twelve linked pods across three rows');
 await p.locator('[data-star="3"]').click();await state(p,()=>{__garden.pause(true);__garden.advance(1.35);});assert.equal(await p.evaluate(()=>__garden.world.toxic.coveredCells),63);assert.ok(await p.evaluate(()=>__garden.battle.zombies.every(z=>z.poisons.length>0)));await snap(p,'firework','toxic-firework.png');record('migrated star-3 firework covers all 63 cells and applies legacy poison');
 await p.locator('[data-star="5"]').click();await state(p,()=>{__garden.pause(true);__garden.advance(5.9);});assert.ok(await p.evaluate(()=>__garden.battle.zombies.length>0&&__garden.battle.zombies.every(z=>z.finaleLock&&z.hp>=1)));await state(p,()=>__garden.advance(.24));assert.equal(await p.evaluate(()=>__garden.battle.zombies.length),0);await snap(p,'bloom-verdict','bloom-toxic-flower.png');record('star-5 holds its victims until the sixth-second verdict');
 await p.locator('[data-kind="pea"]').click();await p.locator('#skill-host').selectOption('normal');await state(p,()=>{__garden.pause(true);__garden.advance(.65);});const mount=await p.evaluate(()=>{const u=__garden.battle.units.find(u=>u.invulnerable),e=__garden.world.actors.entries.get(u.id);return {body:u.type,team:u.team,ability:u.abilityId,opacity:e.ghost?.material.opacity,enemyHit:__garden.battle.plants.some(z=>z.hp<3000),shots:__garden.world.actors.radials.count};});assert.equal(mount.body,'normal');assert.equal(mount.ability,'pea');assert.ok(mount.opacity>0&&mount.opacity<1&&mount.enemyHit&&mount.shots>0);await snap(p,'enchant','zombie-pea-enchantment.png');record('zombie carries a translucent pea apparition and fires real enemy-damaging bullets',mount);
 await p.locator('#return-match').click();assert.equal(await p.evaluate(()=>__garden.battle.training),false);assert.ok(await p.evaluate(()=>__garden.battle.units.some(u=>u.lane===2&&u.col===0)));record('leaving skill demonstration restores the original deployed formation');
 await p.locator('#new-match').click();await p.locator('#team-select').selectOption('zombies');await p.locator('#single-play').click();assert.equal(await p.evaluate(()=>__garden.battle.playerTeam),'zombies');assert.equal(await p.evaluate(()=>__garden.battle.aiTeam),'plants');await p.locator('#start').click();await p.waitForFunction(()=>__garden.battle.time>.1);record('single-player zombie selection starts combat against plant AI');
 // Current match rules at the exact boundary, via the same client simulation.
 await state(p,()=>{const b=__garden.battle;b.time=b.combatStartedAt+479.99;__garden.pause(true);__garden.advance(.04);});assert.equal(await p.locator('#refresh').isDisabled(),true);assert.equal(await p.locator('.plant-card:not(:disabled)').count(),0);assert.equal(await p.evaluate(()=>__garden.battle.rush),true);record('8-minute transition seals placement and refresh controls');
 await state(p,()=>{const b=__garden.battle;b.units=b.units.slice(0,2);b.units[0].team='plants';b.units[0].hp=100;b.units[0].lane=0;b.units[0].range=0;b.units[1].team='zombies';b.units[1].hp=200;b.units[1].lane=8;b.units[1].range=0;b.units.forEach(u=>{u.abilityId='bite';u.speed=0;});b.time=b.combatStartedAt+599.99;__garden.advance(.04);});await p.locator('#result').waitFor({state:'visible'});assert.equal(await p.evaluate(()=>__garden.battle.winner),'zombies');record('10-minute timer resolves unreachable units by total surviving HP');await c.close();
 const ca=await browser.newContext({viewport:{width:1280,height:900}}),cb=await browser.newContext({viewport:{width:1280,height:900}}),a=await ca.newPage(),b=await cb.newPage();
 await ready(a);await a.locator('#quality').selectOption('light');await a.locator('#create-room').click();
 await a.waitForFunction(()=>__garden.battle.phase==='waiting');
 const code=await a.evaluate(()=>__garden.remote.code);
 assert.equal(await a.locator('#start').isDisabled(),true);
 await ready(b);await b.locator('#quality').selectOption('light');await b.locator('#room-code').fill(code);await b.locator('#join-room').click();
 await Promise.all([a,b].map(p=>p.waitForFunction(()=>__garden.battle.room?.joined===2)));
 assert.equal(await a.evaluate(()=>__garden.remote.team),null);
 assert.equal(await b.locator('#start').isDisabled(),true);
 await a.locator('#start').click();
 await Promise.all([a,b].map(p=>p.waitForFunction(()=>__garden.battle.phase==='combat')));
 await b.waitForFunction(()=>__garden.battle.time>.1);
 const team=await a.evaluate(()=>__garden.remote.team);
 assert.notEqual(await b.evaluate(()=>__garden.remote.team),team);
 assert.equal(await a.locator('#pause').isDisabled(),true);
 record('the host starts an actual two-client room and the server assigns opposite factions');
 const [plant,zombie]=team==='plants'?[a,b]:[b,a];
 await plant.locator('[data-card="0"]').click();xy=await plant.evaluate(()=>__garden.cellScreen(0,6));await plant.mouse.click(xy.x,xy.y);
 await zombie.waitForFunction(()=>__garden.battle.units.some(u=>u.team==='plants'&&u.lane===0&&u.col===6));
 const ownId=await zombie.evaluate(()=>__garden.battle.units.find(u=>u.team==='plants'&&u.lane===0&&u.col===6).id);
 const denied=await zombie.evaluate(id=>__garden.remote.action({type:'move',id,lane:8,col:6}),ownId);assert.equal(denied.ok,false);
 await zombie.locator('[data-card="0"]').click();xy=await zombie.evaluate(()=>__garden.cellScreen(8,0));await zombie.mouse.click(xy.x,xy.y);
 await plant.waitForFunction(()=>__garden.battle.units.some(u=>u.team==='zombies'&&u.lane===8&&u.col===0));
 record('both factions can deploy on opposite edges while ownership is enforced');
 await a.reload();await a.waitForFunction(code=>window.__garden?.remote?.code===code,code);await a.waitForFunction(()=>__garden.battle.phase==='combat');record('room credential restores after page reload without resetting the match');await snap(a,'room','multiplayer-room.png');await cb.close();
 await a.emulateMedia({reducedMotion:'reduce'});await a.waitForFunction(()=>__garden.world.reduced);assert.equal(await a.evaluate(()=>__garden.world.effects.particles.length),0);record('reduced motion disables nonessential bursts');await a.setViewportSize({width:390,height:844});await a.waitForTimeout(180);assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await a.locator('#replay-skill').scrollIntoViewIfNeeded();assert.equal(await a.locator('#replay-skill').isVisible(),true);await snap(a,'mobile','mobile-skills.png');record('390px layout preserves reachable skills and has no horizontal overflow');await ca.close();
 assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);record('no browser exceptions, console errors, or failed resources');const report={checkedAt:new Date().toISOString(),backend:'Scripted Playwright; system Chrome headless, SwiftShader WebGL2',checks,errors,failedResponses:bad,screenshots,limits:'Software-rendered visual and behavior QA; not a hardware FPS benchmark. Match-boundary checks use accelerated local simulation; two-client room checks use the real HTTP server and independent browser contexts.'};fs.writeFileSync(root+'/game/qa/browser-check.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
}catch(e){console.error('FAILED',e.message,'ERRORS',errors,'HTTP',bad);throw e;}finally{await browser.close();}
