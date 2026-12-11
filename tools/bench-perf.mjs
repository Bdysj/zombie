#!/usr/bin/env node
// Repeatable frame-time benchmark: N units (mostly plants, 5★, immortal, fighting) in a card-clash match.
//   node tools/bench-perf.mjs [--counts 10,20,40] [--seconds 8] [--dpr 2] [--profile] [--label name]
//                             [--url http://127.0.0.1:5666/] [--star 5] [--headed] [--no-shot]
// Writes JSON + screenshots (+ .cpuprofile with --profile) to .playwright-cli/perf/<label>/ and prints a table.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const argv=process.argv.slice(2),opt=(k,d)=>{const i=argv.indexOf('--'+k);return i<0?d:(argv[i+1]&&!argv[i+1].startsWith('--')?argv[i+1]:true);};
const counts=String(opt('counts','10,20,40')).split(',').map(Number),seconds=Number(opt('seconds',8)),dpr=Number(opt('dpr',2)),star=Number(opt('star',5));
const label=String(opt('label','run')),base=String(opt('url','http://127.0.0.1:5666/')),profile=Boolean(opt('profile',false)),shot=!opt('no-shot',false);
const outDir=path.join(root,'.playwright-cli/perf',label);fs.mkdirSync(outDir,{recursive:true});
const channel=String(opt('browser',process.env.PLAYWRIGHT_BROWSER||'chrome'));
const args=['--ignore-gpu-blocklist','--disable-gpu-vsync','--disable-frame-rate-limit'];
if(opt('software',false))args.push('--use-angle=swiftshader','--enable-unsafe-swiftshader');
const browser=await chromium.launch({channel,headless:!opt('headed',false),args});
const viewport={width:Number(opt('width',1600)),height:Number(opt('height',1000))};
const results=[];
function topSelf(prof,n=25){
 const self=new Map(),byId=new Map(prof.nodes.map(x=>[x.id,x]));const dts=prof.timeDeltas;let total=0;
 for(let i=0;i<prof.samples.length;i++){const node=byId.get(prof.samples[i]);const dt=dts[i]||0;total+=dt;const cf=node.callFrame;const key=`${cf.functionName||'(anon)'} ${cf.url.split('/').pop()}:${cf.lineNumber+1}`;self.set(key,(self.get(key)||0)+dt);}
 return [...self.entries()].sort((a,b)=>b[1]-a[1]).slice(0,n).map(([k,v])=>({fn:k,ms:+(v/1000).toFixed(1),pct:+(100*v/total).toFixed(1)}));
}
function topFiles(prof,n=20){
 const self=new Map(),byId=new Map(prof.nodes.map(x=>[x.id,x]));let total=0;
 for(let i=0;i<prof.samples.length;i++){const cf=byId.get(prof.samples[i]).callFrame;const dt=prof.timeDeltas[i]||0;total+=dt;const k=cf.url.split('/').pop()||cf.functionName||'(native)';self.set(k,(self.get(k)||0)+dt);}
 return [...self.entries()].sort((a,b)=>b[1]-a[1]).slice(0,n).map(([k,v])=>({file:k,pct:+(100*v/total).toFixed(1)}));
}
try{
 for(const count of counts){
  const ctx=await browser.newContext({viewport,deviceScaleFactor:dpr});
  const page=await ctx.newPage();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'?qa=1',{waitUntil:'commit',timeout:180000});
  await page.waitForFunction(()=>!!window.__garden,null,{timeout:180000});
  const gpu=await page.evaluate(()=>{
   const gl=window.__garden.world.renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
   return gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER);
  });
  const setup=await page.evaluate(async({count,star})=>{const m=await import('./game/perf-bench.js');return m.setupBench({count,star});},{count,star});
  if(opt('diagnose',false)){
   const d=await page.evaluate(async()=>{const m=await import('./game/perf-bench.js');await m.measure({seconds:1,warmup:2});return m.diagnose({seconds:6});});
   console.log(JSON.stringify(d,null,1));fs.writeFileSync(path.join(outDir,`diagnose-${count}.json`),JSON.stringify(d,null,1));
  }
  if(opt('draws',false)){
   const d=await page.evaluate(async()=>{const m=await import('./game/perf-bench.js');await m.measure({seconds:1,warmup:2});return m.drawBreakdown();});
   console.log('draw calls by kind:');for(const [k,v] of d)console.log(String(v).padStart(6),k);
  }
  if(opt('churn',false)){
   const d=await page.evaluate(async()=>{const m=await import('./game/perf-bench.js');await m.measure({seconds:1,warmup:2});return m.programChurn({frames:20});});
   console.log('material program-state flips over 20 frames:',d.renders,'renders',d.materials,'materials');for(const [k,v] of d.changes)console.log(String(v).padStart(6),k);
  }
  let cdp,prof=null;
  if(profile){cdp=await ctx.newCDPSession(page);await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:200});}
  const stats=await page.evaluate(async({seconds,profile})=>{const m=await import('./game/perf-bench.js');
   if(profile)window.__benchProfileStart?.();return m.measure({seconds,warmup:2});},{seconds,profile:false}).catch(e=>({error:String(e)}));
  if(profile){
   await cdp.send('Profiler.start');
   await page.evaluate(async()=>{const m=await import('./game/perf-bench.js');return m.measure({seconds:4,warmup:0});});
   prof=(await cdp.send('Profiler.stop')).profile;
   fs.writeFileSync(path.join(outDir,`profile-${count}.cpuprofile`),JSON.stringify(prof));
  }
  if(shot){await page.evaluate(()=>window.__garden.pause(true));await page.waitForTimeout(200);await page.screenshot({path:path.join(outDir,`shot-${count}.png`),timeout:120000}).catch(e=>errors.push('screenshot: '+e.message.split('\n')[0]));}
  const row={count,setup,gpu,...stats,errors:errors.slice(0,5)};
  if(prof){row.topSelf=topSelf(prof);row.topFiles=topFiles(prof);}
  results.push(row);
  console.log(`Renderer: ${gpu}`);
  console.log(`[${label}] n=${count} frame avg ${stats.frameAvg?.toFixed(2)}ms p95 ${stats.frameP95?.toFixed(2)} | world.update avg ${stats.updateAvg?.toFixed(2)} p95 ${stats.updateP95?.toFixed(2)} | sim step ${stats.stepAvg?.toFixed(2)} | calls ${stats.callsAvg?.toFixed(0)} tris ${(stats.trisAvg/1000)?.toFixed(0)}k programs ${stats.programs} meshes ${stats.meshes}/${stats.visibleMeshes}vis units ${stats.units}${errors.length?' ERR '+errors[0]:''}`);
  if(prof){console.log('  top self:');for(const r of row.topSelf.slice(0,15))console.log(`   ${r.pct.toString().padStart(5)}%  ${r.fn}`);console.log('  by file:',row.topFiles.slice(0,12).map(r=>`${r.file} ${r.pct}%`).join(', '));}
  await ctx.close();
 }
}finally{await browser.close();}
fs.writeFileSync(path.join(outDir,'results.json'),JSON.stringify({label,date:new Date().toISOString(),channel,viewport,dpr,seconds,star,results},null,1));
console.log('wrote',path.relative(root,outDir));
