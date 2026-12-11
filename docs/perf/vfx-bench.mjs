// VFX perf bench (perf-vfx / task-15). Uses game/perf-bench.js (setupBench: N immortal 5★ units fighting).
// usage: [BEFORE=1] [WARM=20] node vfx-bench.mjs [seconds=12] [label] [--count=40] [--mem=180]
//   BEFORE=1 serves the pre-optimisation copies in ./before/ for the VFX files (A/B in the same machine window).
// Reports: frame stats, draw calls, CPU self-time by file (CDP), VFX self-time, shader compiles, dispose churn,
// and with --mem a renderer.info.memory time series.
import fs from 'node:fs';
const {chromium}=await import('/opt/homebrew/lib/node_modules/@playwright/cli/node_modules/playwright/index.mjs');
const secs=Number(process.argv[2]??12),label=process.argv[3]??'run';
const argOf=k=>{const a=process.argv.find(a=>a.startsWith(`--${k}=`));return a?Number(a.split('=')[1]):0;};
const memSecs=argOf('mem'),count=argOf('count')||40;
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--ignore-gpu-blocklist','--disable-gpu-vsync','--disable-frame-rate-limit']});
const ctx=await browser.newContext({viewport:{width:1600,height:1000},deviceScaleFactor:2});
const p=await ctx.newPage();
const errors=[];p.on('pageerror',e=>errors.push(e.message));
if(process.env.BEFORE){const dir=new URL('./before/',import.meta.url);for(const f of fs.readdirSync(dir))await p.route(new RegExp('/game/'+f.replace('.','\\.')+'(\\?.*)?$'),r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(new URL(f,dir))}));}
await p.addInitScript(()=>{window.__compiles=0;const o=WebGL2RenderingContext.prototype.compileShader;WebGL2RenderingContext.prototype.compileShader=function(s){window.__compiles++;return o.call(this,s);};});
await p.goto('http://127.0.0.1:5666/?qa=1',{waitUntil:'commit',timeout:240000});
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
const out={label,secs,count,setup,frame:{fps:+frame.fps.toFixed(1),avg:+frame.frameAvg.toFixed(1),p95:+frame.frameP95.toFixed(1),update:+frame.updateAvg.toFixed(2),step:+frame.stepAvg.toFixed(2),calls:Math.round(frame.callsAvg),callsMax:frame.callsMax,tris:Math.round(frame.trisAvg),programs:frame.programs,units:frame.units},
 ...extra,churnPerSec:Object.fromEntries(Object.entries(extra.churn).map(([k,v])=>[k,ps(v)])),compilesPerSec:ps(extra.compiles),
 cpuBusyMsPerSec:ps(total-idle),vfxSelfMsPerSec:ps(vfx),gpuSyncMsPerSec:ps([...self].filter(([k])=>/^\((getProgramInfoLog|getShaderInfoLog|getProgramParameter|linkProgram|compileShader)\)$/.test(k)).reduce((s,[,v])=>s+v,0)),
 vfxFiles:[...self].filter(([k])=>isVfx(k)).sort((a,b)=>b[1]-a[1]).slice(0,12).map(([k,v])=>[k,ps(v)]),
 topFiles:[...self].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([k,v])=>[k,ps(v)]),
 topFns:[...fns].sort((a,b)=>b[1]-a[1]).slice(0,30).map(([k,v])=>[k,ps(v)]),errors:errors.slice(0,5)};
if(memSecs){const mem=[];const t0=Date.now();for(;;){const t=Math.round((Date.now()-t0)/1000);mem.push(await p.evaluate(async t=>{const m=await import('/game/perf-bench.js');const w=__garden.world;return {t,...w.renderer.info.memory,programs:w.renderer.info.programs?.length,scene:(()=>{let n=0;w.scene.traverse(()=>n++);return n;})(),heapMB:Math.round(performance.memory?.usedJSHeapSize/1e6),units:__garden.battle.units.length};},t));if(t>=memSecs)break;
 await p.evaluate(async()=>{const m=await import('/game/perf-bench.js');await m.measure({seconds:15,warmup:0});});}out.mem=mem;}
fs.writeFileSync(new URL(`./vfx-${label}.json`,import.meta.url),JSON.stringify(out,null,1));
const {topFns,topFiles,...brief}=out;console.log(JSON.stringify(brief));
await browser.close();
