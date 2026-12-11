#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const args=['--ignore-gpu-blocklist'];
if(process.argv.includes('--software'))args.push('--use-angle=swiftshader','--enable-unsafe-swiftshader');
const url=new URL('?qa=1',process.env.GAME_QA_URL||'http://127.0.0.1:5666/');
const output=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../.playwright-cli/perf/visual');
fs.mkdirSync(output,{recursive:true});
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_BROWSER||'chrome',headless:true,args});
try{
  const page=await browser.newPage({viewport:{width:1400,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
  await page.goto(url.href,{waitUntil:'commit',timeout:120000});
  await page.waitForFunction(()=>window.__garden,null,{timeout:120000});
  await page.addStyleTag({content:'#wave-banner { visibility: hidden !important }'});
  const roster=await page.evaluate(async()=>{
    const T=await import('/game/three.js');
    const {createCharacter3D,listRegistered3DIds}=await import('/game/models3d-index.js');
    const {setModelBatching,characterBatchInfo}=await import('/game/perf-batch.js');
    const {PLANTS}=await import('/game/config.js');
    const size=86,renderer=new T.WebGLRenderer({antialias:false}),scene=new T.Scene();
    const camera=new T.OrthographicCamera(),target=new T.WebGLRenderTarget(size,size);
    scene.add(new T.HemisphereLight(0xe4ffe5,0x3b3154,2.1));
    const sun=new T.DirectionalLight(0xfff0d5,2.2);
    sun.position.set(2,4,3);scene.add(sun);
    scene.background=new T.Color(0x202b2b);
    function image(model){
      scene.add(model.root);
      renderer.setRenderTarget(target);renderer.render(scene,camera);
      const data=new Uint8Array(size*size*4);
      renderer.readRenderTargetPixels(target,0,0,size,size,data);
      model.root.removeFromParent();
      return data;
    }
    function align(root){
      root.updateMatrixWorld(true);
      const bounds=new T.Box3().setFromObject(root);
      const center=bounds.getCenter(new T.Vector3()),extent=bounds.getSize(new T.Vector3());
      const r=Math.max(.3,extent.x,extent.y,extent.z)*.76;
      Object.assign(camera,{left:-r,right:r,bottom:-r,top:r,near:.05,far:40});
      camera.position.copy(center).add(new T.Vector3(2,1.3,3).multiplyScalar(Math.max(1,r)));
      camera.lookAt(center);camera.updateProjectionMatrix();
    }
    function compare(a,b){
      let differing=0,sum=0,foreground=0;
      for(let i=0;i<a.length;i+=4){
        const delta=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
        foreground+=Number(a[i]!==a[0]||a[i+1]!==a[1]||a[i+2]!==a[2]);
        if(delta>12)differing++;
        sum+=delta;
      }
      return {foreground,differing,mean:sum/(a.length/4)};
    }
    function tile(canvas,data,dx,dy){
      const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(size,size);
      for(let r=0;r<size;r++)pixels.data.set(data.subarray((size-1-r)*size*4,(size-r)*size*4),r*size*4);
      for(let i=0;i<pixels.data.length;i++)if(i%4!==3)pixels.data[i]=srgb[pixels.data[i]];
      ctx.putImageData(pixels,dx,dy);
    }
    const srgb=Uint8Array.from({length:256},(_,i)=>{
      const linear=i/255;
      return Math.round(255*(linear<=.00313?linear*12.92:1.055*linear**(1/2.4)-.055));
    });
    const ids=listRegistered3DIds().sort(),rows=[];
    const columns=6,width=184,height=112;
    const sheet=document.createElement('canvas');sheet.width=columns*width;sheet.height=Math.ceil(ids.length/columns)*height;
    sheet.id='roster-sheet';
    const paint=sheet.getContext('2d');paint.fillStyle='#162423';paint.fillRect(0,0,sheet.width,sheet.height);
    paint.font='11px sans-serif';paint.fillStyle='#efffea';
    const actions=['idle','walk','attack','hurt','cast'];
    try{
      for(const [i,id] of ids.entries()){
        const entity=Object.hasOwn(PLANTS,id)?{kind:id,star:5,direction:1}:{type:id,star:5,direction:1};
        setModelBatching(false);const plain=createCharacter3D(id,entity);
        setModelBatching(true);const batched=createCharacter3D(id,entity);
        const checks=[];
        for(const action of actions){
          const ctx={time:1.37,visualTime:1.37,frame:.53,dt:.016,star:5,action,entity,hpRatio:.62,shieldRatio:.8,
            moving:action==='walk',attacking:action==='attack',hurt:action==='hurt',casting:action==='cast'};
          plain.update(ctx);batched.update(ctx);align(plain.root);
          const a=image(plain),b=image(batched);
          checks.push(compare(a,b));
          if(action==='cast'){
            const x=i%columns*width,y=Math.floor(i/columns)*height;
            tile(sheet,a,x+3,y+2);tile(sheet,b,x+92,y+2);
            paint.fillText(id,x+4,y+104,width-8);
          }
        }
        rows.push({id,...characterBatchInfo(batched),checks});
        for(const item of [plain,batched])item.root.traverse(node=>{
          if(node.geometry&&!node.geometry.userData.shared3D)node.geometry.dispose();
          if(node.material&&!node.material.userData.shared3D)node.material.dispose();
        });
      }
    }finally{
      setModelBatching(true);target.dispose();renderer.dispose();
    }
    document.body.append(sheet);
    return rows;
  });
  const png=await page.locator('#roster-sheet').evaluate(sheet=>sheet.toDataURL('image/png').split(',')[1]);
  fs.writeFileSync(path.join(output,'roster.png'),Buffer.from(png,'base64'));
  await page.evaluate(async()=>{
    document.getElementById('roster-sheet').remove();
    const {setupBench}=await import('/game/perf-bench.js');
    const {EFFECTS}=await import('/game/statuses.js');
    await setupBench({count:10,star:3});
    __garden.pause(true);
    const {battle:b,world:w}=__garden;
    const ailments=['stun','slow','bleed','burn','corrosion','shock','frenzy','fear','wet','poison'];
    for(const [i,unit] of b.units.entries()){
      const kind=ailments[i%ailments.length];
      b.applyStatus(unit,EFFECTS[kind](3,{damagePerSecond:8,attackRate:.35}));
    }
    w.update(b,b.drain(),0,null);
  });
  await page.screenshot({path:path.join(output,'status-badges.png')});
  const badges=await page.evaluate(()=>{
    const batch=__garden.world.actors.statusVfx.badges;
    return [...batch.batches.values()].map(value=>value.cloud?.count??0).filter(Boolean);
  });
  const healthBars=await page.evaluate(async()=>{
    const T=await import('/game/three.js');
    const {actors,renderer,scene,camera}=__garden.world;
    const batch=actors.barBatches,previous=renderer.getRenderTarget();
    const target=new T.WebGLRenderTarget(640,320);
    const parts=[...actors.entries.values()].flatMap(e=>e.bars.children);
    const overlays=batch.layers.map(layer=>layer.batch.cloud).filter(Boolean);
    const capture=()=>{
      renderer.setRenderTarget(target);renderer.render(scene,camera);
      const pixels=new Uint8Array(target.width*target.height*4);
      renderer.readRenderTargetPixels(target,0,0,target.width,target.height,pixels);
      return pixels;
    };
    const hook=scene.onBeforeRender;
    const samples=[];
    try{
      for(const mirror of [false,true]){
        for(const {bars} of actors.entries.values())bars.scale.x=mirror?-1:1;
        const batched=capture();
        scene.onBeforeRender=batch.previous;
        for(const part of parts)part.layers.enable(0);
        for(const overlay of overlays)overlay.visible=false;
        const plain=capture();
        let differing=0,sum=0;
        for(let i=0;i<batched.length;i+=4){
          const delta=Math.max(Math.abs(batched[i]-plain[i]),Math.abs(batched[i+1]-plain[i+1]),Math.abs(batched[i+2]-plain[i+2]));
          if(delta>5)differing++;
          sum+=delta;
        }
        samples.push({mirror,differing,mean:sum/(batched.length/4)});
        for(const part of parts)part.layers.disable(0);
        for(const overlay of overlays)overlay.visible=true;
        scene.onBeforeRender=hook;
      }
      return samples;
    }finally{renderer.setRenderTarget(previous);scene.onBeforeRender=hook;target.dispose();}
  });
  const failures=roster.filter(row=>row.checks.some(check=>check.foreground<30||check.mean>4||check.differing>650));
  fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({roster,badges,healthBars,failures,errors},null,2));
  console.log(JSON.stringify({models:roster.length,batched:roster.filter(row=>row.skins>0).length,badges,healthBars,failures,errors},null,2));
  assert.equal(roster.length,87);
  assert.ok(badges.reduce((sum,count)=>sum+count,0)>=15);
  assert.ok(healthBars.every(check=>check.differing<=32&&check.mean<.05),'Batched bars differ from the source overlays');
  assert.deepEqual(failures,[]);
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
