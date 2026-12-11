// VFX perf bench (perf-vfx / task-15). Uses game/perf-bench.js (setupBench: N immortal 5★ units fighting).
// usage: [PLAYWRIGHT_MODULE=...] [PLAYWRIGHT_BROWSER=msedge] [WARM=20] node vfx-bench.mjs [seconds=12] [label]
//        [--url=http://127.0.0.1:5666/] [--count=40] [--mem=180] [--software] [--width=1600] [--height=1000] [--dpr=2]
// Reports: frame stats, draw calls, CPU self-time by file (CDP), VFX self-time, shader compiles, dispose churn,
// and with --mem a renderer.info.memory time series.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const secs=Number(process.argv[2]??12),label=process.argv[3]??'run';
const argOf=(k,fallback)=>process.argv.find(a=>a.startsWith(`--${k}=`))?.slice(k.length+3)??fallback;
const memSecs=Number(argOf('mem',0)),count=Number(argOf('count',40));
const channel=process.env.PLAYWRIGHT_BROWSER||'chrome';
const viewport={width:Number(argOf('width',1600)),height:Number(argOf('height',1000))},dpr=Number(argOf('dpr',2));
const url=argOf('url','http://127.0.0.1:5666/');
const args=['--ignore-gpu-blocklist','--disable-gpu-vsync','--disable-frame-rate-limit','--enable-precise-memory-info'];
if(process.argv.includes('--software'))args.push('--use-angle=swiftshader','--enable-unsafe-swiftshader');
const browser=await chromium.launch({channel,headless:true,args});
try{
const ctx=await browser.newContext({viewport,deviceScaleFactor:dpr});
const p=await ctx.newPage();
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.addInitScript(()=>{window.__compiles=0;const o=WebGL2RenderingContext.prototype.compileShader;WebGL2RenderingContext.prototype.compileShader=function(s){window.__compiles++;return o.call(this,s);};});
await p.goto(new URL('?qa=1',url).href,{waitUntil:'commit',timeout:240000});
await p.waitForFunction(()=>!!window.__garden,null,{timeout:240000});
const setup=await p.evaluate(async count=>{const m=await import('/game/perf-bench.js');return m.setupBench({count,star:5});},count);
console.log('setup',JSON.stringify(setup));
// warm up (first-time shader compiles, texture uploads) while keeping units alive
await p.evaluate(async w=>{const m=await import('/game/perf-bench.js');await m.measure({seconds:w,warmup:0});},Number(process.env.WARM??20));
await p.evaluate(async()=>{const T=await import('/game/three.js');const c=window.__churn={geo:0,mat:0,tex:0,span:0,canvas:0,compiles0:window.__compiles};
 for(const [k,C] of [['geo',T.BufferGeometry],['mat',T.Material],['tex',T.Texture]]){const o=C.prototype.dispose;C.prototype.dispose=function(){c[k]++;return o.call(this);};}
 const oc=document.createElement.bind(document);document.createElement=(t,...a)=>{if(t==='span')c.span++;if(t==='canvas')c.canvas++;return oc(t,...a);};});
const cdp=await ctx.newCDPSession(p);
await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:200});await cdp.send('Profiler.start');
const frame=await p.evaluate(async s=>{const m=await import('/game/perf-bench.js');return m.measure({seconds:s,warmup:0});},secs);
const {profile}=await cdp.send('Profiler.stop');
const extra=await p.evaluate(()=>{const w=__garden.world,c=window.__churn;return {compiles:window.__compiles-c.compiles0,churn:{geo:c.geo,mat:c.mat,tex:c.tex,span:c.span,canvas:c.canvas},
 memory:{...w.renderer.info.memory},particles:w.effects.particles.length,active:w.effects.active.length,domNumbers:document.querySelectorAll('.damage-number').length};});
const byId=new Map(profile.nodes.map(n=>[n.id,n]));const self=new Map(),fns=new Map();const dt=profile.timeDeltas;let total=0;
for(let i=0;i<profile.samples.length;i++){const n=byId.get(profile.samples[i]);const d=(dt[i]??0)/1000;total+=d;const url=n.callFrame.url.replace(/^.*\/(game|three)\//,'').replace(/\?.*$/,'')||('('+n.callFrame.functionName+')');self.set(url,(self.get(url)??0)+d);
 const k=(n.callFrame.functionName||'(anon)')+' @'+url+':'+(n.callFrame.lineNumber+1);fns.set(k,(fns.get(k)??0)+d);}
const ps=v=>+(v/secs).toFixed(1);
const isVfx=k=>/(-vfx\.js|^effects\.js|additive-particles\.js|damage-numbers\.js|stage-effects\.js|visuals\.js|vfx-pool.*\.js|-vfx-[a-z-]+\.js)$/.test(k);
const vfx=[...self].filter(([k])=>isVfx(k)).reduce((s,[,v])=>s+v,0);
const idle=(self.get('((idle))')??0)+(self.get('((program))')??0);
const out={label,secs,count,setup,channel,viewport,dpr,frame:{fps:+frame.fps.toFixed(1),avg:+frame.frameAvg.toFixed(1),p95:+frame.frameP95.toFixed(1),update:+frame.updateAvg.toFixed(2),step:+frame.stepAvg.toFixed(2),calls:Math.round(frame.callsAvg),callsMax:frame.callsMax,tris:Math.round(frame.trisAvg),programs:frame.programs,units:frame.units},
 ...extra,churnPerSec:Object.fromEntries(Object.entries(extra.churn).map(([k,v])=>[k,ps(v)])),compilesPerSec:ps(extra.compiles),
 cpuBusyMsPerSec:ps(total-idle),vfxSelfMsPerSec:ps(vfx),gpuSyncMsPerSec:ps([...self].filter(([k])=>/^\((getProgramInfoLog|getShaderInfoLog|getProgramParameter|linkProgram|compileShader)\)$/.test(k)).reduce((s,[,v])=>s+v,0)),
 vfxFiles:[...self].filter(([k])=>isVfx(k)).sort((a,b)=>b[1]-a[1]).slice(0,12).map(([k,v])=>[k,ps(v)]),
 topFiles:[...self].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([k,v])=>[k,ps(v)]),
 topFns:[...fns].sort((a,b)=>b[1]-a[1]).slice(0,30).map(([k,v])=>[k,ps(v)]),errors:errors.slice(0,5)};
if(memSecs){
 const mem=[],timings=[],t0=Date.now();let windowStats=null;
 for(;;){
  const t=Math.round((Date.now()-t0)/1000);
  const sample=await p.evaluate(t=>{
   const {world:w,battle}=__garden;let scene=0;w.scene.traverse(()=>scene++);
   return {t,sim:Math.round(battle.time),...w.renderer.info.memory,programs:w.renderer.info.programs?.length,
    scene,heapMB:Math.round(performance.memory?.usedJSHeapSize/1e6),units:battle.units.length};
  },t);
  const previous=mem.at(-1);
  mem.push({...sample,frame:windowStats});
  if(sample.units!==count)errors.push(`Expected ${count} live units at ${t}s, got ${sample.units}`);
  if(previous&&t-previous.t>=5&&sample.sim<=previous.sim)errors.push(`Combat stopped advancing at ${sample.sim}s`);
  if(t>=memSecs||errors.length)break;
  const sampleFrame=await p.evaluate(async seconds=>{
   const {measure}=await import('/game/perf-bench.js');
   const {frameAvg,frameP95,callsAvg,frames,frameTimings}=await measure({seconds,warmup:0,collectFrames:true});
   return {avg:+frameAvg.toFixed(2),p95:+frameP95.toFixed(2),calls:Math.round(callsAvg),frames,frameTimings};
  },Math.min(15,memSecs-t));
  const {frameTimings,...stats}=sampleFrame;
  timings.push(...frameTimings);
  windowStats=stats;
 }
 out.mem=mem;
 if(timings.length){
  timings.sort((a,b)=>a-b);
  out.soakFrame={frames:timings.length,avg:+(timings.reduce((sum,dt)=>sum+dt,0)/timings.length).toFixed(2),
   p95:+timings[Math.floor(.95*(timings.length-1))].toFixed(2)};
 }
}
out.errors=errors.slice(0,5);
const outDir=fileURLToPath(new URL('../../.playwright-cli/perf/',import.meta.url));
fs.mkdirSync(outDir,{recursive:true});
fs.writeFileSync(path.join(outDir,`vfx-${label}.json`),JSON.stringify(out,null,1));
const {topFns,topFiles,...brief}=out;console.log(JSON.stringify(brief));
if(errors.length)process.exitCode=1;
}finally{await browser.close();}
