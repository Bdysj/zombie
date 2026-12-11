// Render/sim performance benchmark harness (dev only; never imported by the game itself).
//
// Usage from a page that has loaded the game (window.__garden present):
//   const bench=await import('./game/perf-bench.js');
//   await bench.setupBench({count:40,star:5});
//   const stats=await bench.measure({seconds:8});
// tools/bench-perf.mjs drives this through Playwright/Chromium.
import {startCardClashCombat,computeSynergies} from './card-clash.js';
import {setUnitWorldPos,lockSkillTimers,unitMaxMp} from './autochess.js';
import {syncPlantLayers} from './plant-layers.js';
import {BOARD_MID_X} from './arena-layout.js';

// Plants that stay on the board and fight (no self-destructing one-shots / pure terrain).
export const BENCH_PLANTS=['pea','frost','bloom','nut','woodland-mushroom','umber-mushroom','snapping-vine','classic-repeater','classic-gatling-pea','classic-threepeater','classic-split-pea','classic-cactus','classic-puff-shroom','classic-sea-shroom','classic-scaredy-shroom','classic-starfruit','classic-chomper','classic-gloom-shroom','classic-spikeweed','classic-tallnut','classic-garlic','classic-sunflower','classic-twin-sunflower','classic-torchwood','classic-cabbage-pult','classic-kernel-pult','classic-melon-pult','classic-winter-melon','classic-cattail','classic-magnet-shroom','classic-umbrella-leaf','classic-marigold','classic-plantern','glassjaw-flower','classic-doom-shroom','classic-cob-cannon'];
export const BENCH_ZOMBIES=['normal','charger','shield','shell','classic-conehead','classic-buckethead','classic-newspaper','classic-flag-zombie','male-cartoon-zombie','female-cartoon-zombie','chibi-zombie','classic-pole-vaulting','classic-dancing-zombie','classic-gargantuar','mire-zombie','classic-ladder-zombie'];

const wait=ms=>new Promise(r=>setTimeout(r,ms));
const g=()=>window.__garden;

function immortal(u){u.maxHp=u.hp=1e9;}

export async function setupBench({count=40,star=5,plantShare=.7,seed=7}={}){
 if(!g())throw Error('window.__garden missing');
 const welcome=document.getElementById('welcome');
 if(g().battle.phase!=='combat'||!g().battle.cardClash){
  document.getElementById('single-play').click();
  for(let i=0;i<100&&!['mulligan','waiting','combat'].includes(g().battle.phase);i++)await wait(50);
 }
 if(welcome?.open)welcome.close();
 const b=g().battle;
 startCardClashCombat(b);
 b.aiTeam=null;b.autoPilot=null;
 for(const team of ['plants','zombies']){
  const f=b.fortress?.[team];
  if(!f)continue;
  f.coreHp=f.coreMaxHp=1e9;
  for(const t of f.towers??[])t.hp=t.maxHp=1e9;
 }
 b.matchTimeLeft=b.phaseTimeLeft=1e6;
 let rnd=seed>>>0;const rand=()=>((rnd=(rnd*1664525+1013904223)>>>0)/4294967296);
 const plants=Math.round(count*plantShare),zombies=count-plants;
 const spawn=(team,key,i,n)=>{
  const cols=team==='plants'?4:3,rows=Math.ceil(n/cols);
  const c=i%cols,r=Math.floor(i/cols);
  const x=team==='plants'?BOARD_MID_X-5.2+c*1.15+rand()*.2:BOARD_MID_X+1.8+c*1.25+rand()*.2;
  const z=-4.6+(rows>1?r*(9.2/(rows-1)):4.6)+rand()*.2;
  const u=b.addUnit(team,key,star,0,0);
  setUnitWorldPos(u,x,z,b.arena);
  u.maxMp=unitMaxMp(u);u.mp=0;
  lockSkillTimers(u);
  immortal(u);
  if(u.kind){u.terrainSupported=true;syncPlantLayers(b);}
  b.emit('plant',{id:u.id,x:u.x,z:u.z,lane:u.lane,kind:u.kind||'nut',card:key,zombieType:u.type,star:u.star,team});
  return u;
 };
 const roster=[];
 for(let i=0;i<plants;i++)roster.push(['plants',BENCH_PLANTS[i%BENCH_PLANTS.length],i,plants]);
 for(let i=0;i<zombies;i++)roster.push(['zombies',BENCH_ZOMBIES[i%BENCH_ZOMBIES.length],i,zombies]);
 const slots=roster.map(args=>({args,unit:spawn(...args)}));
 // Skills can execute/swallow/vanish units regardless of hp: respawn so the count stays constant.
 benchState={battle:b,refill(){for(const slot of slots){const u=slot.unit;if(!b.units.includes(u)||u.hp<=0){slot.unit=spawn(...slot.args);computeSynergies(b);}}}};
 computeSynergies(b);
 g().pause(false);
 return {units:b.units.length,plants,zombies};
}

// Keep the bench units alive (skills may execute / swallow regardless of hp; we just refill).
let benchState=null;
function keepAlive(){if(benchState?.battle===g().battle)benchState.refill();for(const u of g().battle.units)if(u.hp>0&&u.hp<1e8)u.hp=u.maxHp;}

// Diagnose shader-program churn: counts program links, material (re)builds and light-count changes.
export async function diagnose({seconds=5}={}){
 const T=await import('./three.js');
 const world=g().world,gl=world.renderer.getContext();
 const out={links:0,builds:new Map(),creates:new Map(),lightCounts:new Map(),frames:0};
 const link=gl.linkProgram.bind(gl);gl.linkProgram=p=>{out.links++;return link(p);};
 const proto=T.Material.prototype,origOBC=proto.onBeforeCompile,origSet=proto.setValues;
 const site=()=>{const s=new Error().stack.split('\n').slice(2).map(l=>l.trim().replace(/^at /,'').replace(/\(?https?:\/\/[^/]+\/game\//,'').replace(/\)$/,'')).filter(l=>!/three\.(module|core)\.js|perf-bench/.test(l));return s.slice(0,3).join(' < ');};
 out.diffs=new Map();const lastParams=new WeakMap();
 proto.onBeforeCompile=function(p){
  const prev=lastParams.get(this);const snap={};for(const [key,val] of Object.entries(p))if(typeof val!=='object'||val===null)snap[key]=val;
  lastParams.set(this,snap);
  if(prev){const d=Object.keys(snap).filter(key=>prev[key]!==snap[key]).map(key=>`${key}:${prev[key]}->${snap[key]}`).join(',');const dk=`${this.type} ${d}`;out.diffs.set(dk,(out.diffs.get(dk)||0)+1);}
  else{const rt=world.renderer.getRenderTarget();const dk=`${this.type} first rt=${rt?rt.width+'x'+rt.height:'screen'} tm=${snap.toneMapping}`;out.diffs.set(dk,(out.diffs.get(dk)||0)+1);}
  const k=`${this.type}${this.name?':'+this.name:''} lights(p${p.numPointLights},s${p.numSpotLights},d${p.numDirLights}) ${this.__site||'?'}`;out.builds.set(k,(out.builds.get(k)||0)+1);};
 proto.setValues=function(v){this.__site=site();out.creates.set(this.__site,(out.creates.get(this.__site)||0)+1);return origSet.call(this,v);};
 const start=performance.now();
 await new Promise(r=>{const tick=()=>{keepAlive();out.frames++;let p=0,s=0,d=0;world.scene.traverseVisible(o=>{if(o.isPointLight)p++;else if(o.isSpotLight)s++;else if(o.isDirectionalLight)d++;});const k=`p${p}s${s}d${d}`;out.lightCounts.set(k,(out.lightCounts.get(k)||0)+1);if(performance.now()-start>seconds*1000)return r();requestAnimationFrame(tick);};requestAnimationFrame(tick);});
 gl.linkProgram=link;proto.onBeforeCompile=origOBC;proto.setValues=origSet;
 const top=m=>[...m.entries()].sort((a,b)=>b[1]-a[1]).slice(0,25);
 return {frames:out.frames,links:out.links,programs:world.renderer.info.programs.length,builds:top(out.builds),diffs:top(out.diffs),creates:top(out.creates),lightCounts:top(out.lightCounts)};
}

function makeClassifier(world){
 const topOwners=new Map();const actorRoots=new Map();for(const [id,e] of world.actors.entries)actorRoots.set(e.root,e);
 const classify=o=>{
  let p=o,inModel=false;
  while(p){if(p.userData?.isCharacter3D)inModel=true;if(actorRoots.has(p))break;p=p.parent;}
  if(p){if(inModel)return o.isSkinnedMesh?'unit:model-skin':`unit:model-part(${o.material?.transparent?'transparent':o.material?.type})`;{const e=actorRoots.get(p);const role=Object.entries(e).find(([k,v])=>v===o)?.[0]??(o.parent===e.root?'root-child':o.parent&&Object.entries(e).find(([k,v])=>v===o.parent)?.[0]+'/*')??'?';return `unit:chrome ${o.type} ${role} ${o.geometry?.type??''} ${o.material?.type}`;}}
  for(p=o;p;p=p.parent)if(p.userData?.isCharacter3D)return 'other-model '+(o.isSkinnedMesh?'skin':'part');
  let top=o;while(top.parent&&top.parent!==world.scene)top=top.parent;
  let owner=topOwners.get(top);
  if(owner===undefined){owner='';for(const [k,v] of Object.entries(world)){if(v&&typeof v==='object'){if(v===top||v.root===top||v.group===top||v.scene===top){owner=k;break;}for(const [k2,v2] of Object.entries(v)){if(v2===top||(v2&&typeof v2==='object'&&(v2.root===top||v2.group===top))){owner=k+'.'+k2;break;}}if(owner)break;}}topOwners.set(top,owner);}
  return `scene[${owner||top.type+(top.name?':'+top.name:'')}] ${o.type} ${o.material?.type}`;
 };
 return classify;
}

// One frame's draw calls grouped by what is drawn (unit model skins/parts, actor chrome, VFX...).
export async function drawBreakdown(){
 const world=g().world,r=world.renderer,orig=r.renderBufferDirect,counts=new Map();
 const classify=makeClassifier(world);
 const origRender=r.render;let pass='?';
 r.render=function(scene,camera){const rt=this.getRenderTarget();const site=new Error().stack.split('\n')[2]?.trim().replace(/\(?https?:\/\/[^/]+\/game\//,'').replace(/\)$/,'');pass=`${rt?rt.width+'x'+rt.height:'screen'} ${scene.isScene?'scene':scene.type} cam:${camera.layers.mask} ${site}`;counts.set('PASS '+pass,(counts.get('PASS '+pass)||0)+1);return origRender.apply(this,arguments);};
 r.renderBufferDirect=function(camera,scene,geometry,material,object,group){const k=classify(object);counts.set(k,(counts.get(k)||0)+1);return orig.apply(this,arguments);};
 await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));
 counts.clear();
 await new Promise(res=>requestAnimationFrame(res));
 r.renderBufferDirect=orig;r.render=origRender;
 return [...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,30);
}

// Which renderer-side material state flips between render calls (each flip = getProgram/getParameters).
export async function programChurn({frames=20}={}){
 const world=g().world,r=world.renderer,props=r.properties,orig=r.render;
 const fields=['__version','lightsStateVersion','outputColorSpace','toneMapping','skinning','instancing','batching','envMap','fog','numClippingPlanes','vertexAlphas','currentProgram'];
 const last=new WeakMap(),changes=new Map();let calls=0;
 const mats=new Set(),owner=new Map(),classify=makeClassifier(world);
 world.scene.traverse(o=>{const m=o.material;for(const x of Array.isArray(m)?m:m?[m]:[]){mats.add(x);if(!owner.has(x))owner.set(x,o);}});
 r.render=function(scene,camera){
  const res=orig.apply(this,arguments);calls++;
  const rt=this.getRenderTarget();
  for(const m of mats){
   const p=props.get(m);if(!p?.programs)continue;
   const now=fields.map(f=>p[f]);const prev=last.get(m);last.set(m,now);
   if(prev)fields.forEach((f,i)=>{if(prev[i]!==now[i]){const k=`${f} ${m.type} ${classify(owner.get(m))}`;changes.set(k,(changes.get(k)||0)+1);}});
  }
  return res;
 };
 for(let i=0;i<frames;i++)await new Promise(res=>requestAnimationFrame(res));
 r.render=orig;
 return {renders:calls,materials:mats.size,changes:[...changes.entries()].sort((a,b)=>b[1]-a[1]).slice(0,25)};
}

export async function measure({seconds=8,warmup=2,collectFrames=false}={}){
 const world=g().world,renderer=world.renderer,info=renderer.info;
 const prevAuto=info.autoReset;info.autoReset=false;
 const origUpdate=world.update;
 const b0=g().battle,origStep=b0.step;
 let updateMs=0,stepMs=0;
 world.update=function(...a){const t=performance.now();try{return origUpdate.apply(this,a);}finally{updateMs+=performance.now()-t;}};
 b0.step=function(...a){const t=performance.now();try{return origStep.apply(this,a);}finally{stepMs+=performance.now()-t;}};
 const frames=[];let last=0,phase='warm',start=performance.now();
 await new Promise(resolve=>{
  const tick=now=>{
   keepAlive();
   if(phase==='warm'&&now-start>=warmup*1000){phase='run';start=now;last=0;}
   if(phase==='run'){
    if(last)frames.push({dt:now-last,update:updateMs,step:stepMs,calls:info.render.calls,tris:info.render.triangles,units:g().battle.units.length});
    if(now-start>=seconds*1000){resolve();return;}
   }
   last=now;updateMs=0;stepMs=0;info.reset();
   requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
 });
 world.update=origUpdate;delete b0.step;if(b0.step!==origStep)b0.step=origStep;
 info.autoReset=prevAuto;
 const pct=(arr,p)=>{const s=[...arr].sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.floor(p*(s.length-1)))]??0;};
 const avg=arr=>arr.reduce((a,b)=>a+b,0)/Math.max(1,arr.length);
 const dts=frames.map(f=>f.dt),ups=frames.map(f=>f.update),sts=frames.map(f=>f.step);
 let meshes=0,visibleMeshes=0,objects=0;
 world.scene.traverse(o=>{objects++;if(o.isMesh||o.isPoints||o.isLine||o.isSprite){meshes++;let v=true,p=o;while(p){if(!p.visible){v=false;break;}p=p.parent;}if(v)visibleMeshes++;}});
 return {
  frames:frames.length,fps:1000/avg(dts),
  frameAvg:avg(dts),frameP95:pct(dts,.95),frameP99:pct(dts,.99),frameMax:Math.max(...dts),
  updateAvg:avg(ups),updateP95:pct(ups,.95),stepAvg:avg(sts),stepP95:pct(sts,.95),
  callsAvg:avg(frames.map(f=>f.calls)),callsMax:Math.max(...frames.map(f=>f.calls)),
  trisAvg:avg(frames.map(f=>f.tris)),
  programs:info.programs?.length??0,geometries:info.memory.geometries,textures:info.memory.textures,
  units:g().battle.units.length,objects,meshes,visibleMeshes,
  pixelRatio:renderer.getPixelRatio(),canvas:[renderer.domElement.width,renderer.domElement.height],
  ...(collectFrames?{frameTimings:dts}:{}),
 };
}
