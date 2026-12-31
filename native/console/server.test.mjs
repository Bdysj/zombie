import {test} from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {existsSync,mkdtempSync,readFileSync,readdirSync,rmSync,mkdirSync,copyFileSync} from "node:fs";
import {start} from "./server.mjs";

const program=resolve(process.env.GARDENCTL??"crates/sim/target/release/gardenctl.exe");
async function fixture(t){
  const root=mkdtempSync(join(process.env.GARDEN_SCRATCH??tmpdir(),"garden-suite-"));
  const {server,url}=await start({root,program,providerDir:join(root,"mock-models")});
  t.after(()=>{server.closeAllConnections();server.close();
    if(root.startsWith(join(process.env.GARDEN_SCRATCH??tmpdir(),"garden-suite-"))) rmSync(root,{recursive:true,force:true});
  });
  const base=new URL(url).origin;
  const call=async(path,body,status=200,extra={})=>{
    const res=await fetch(base+"/api/"+path,{method:body?"POST":"GET",body:JSON.stringify(body),
      headers:{"Content-Type":"application/json","X-Garden-Token":url.split("#")[1],Origin:base,...extra}});
    const json=await res.json();assert.equal(res.status,status,`${path}: ${json.error}`);return json;
  };
  const initial=await call("state");
  return {base,root,call,initial,config:initial.config};
}

test("星辉版：旧 26 人完整迁移不写盘，缺人不自动修补",async t=>{
  const {config,call}=await fixture(t);
  const legacy=structuredClone(config);delete legacy.flares;
  const added=new Set(config.units.filter(x=>x.params?.length).map(x=>x.kind));
  legacy.units=legacy.units.filter(u=>!added.has(u.kind));
  assert.equal(legacy.units.length,26);
  for(const u of legacy.units)delete u.stars;
  legacy.units[0].hp=967;legacy.triggers=[];legacy.adapters=[];
  legacy.bonds=legacy.bonds.map(b=>({...b,members:b.members.filter(k=>!added.has(k))}));
  const {config:updated}=await call("import",{config:legacy});
  assert.equal(updated.units.length,36);assert.equal(updated.units[0].hp,967);
  assert.deepEqual(updated.bonds,legacy.bonds);assert.deepEqual(updated.flares,config.flares);
  assert.deepEqual(updated.units[0].stars,[1000,1400,1900,2600,5000]);
  legacy.units.pop();await call("import",{config:legacy},422);
  assert.deepEqual((await call("state")).config,config);
});

test("工作台：读取未发布成长参数、双方布阵、定时操作、主动出手和非法站位",async t=>{
  const {config,call}=await fixture(t);
  const hero={kind:"pea",star:5,col:1,row:4,behavior:"basic"},enemy={kind:"classic-buckethead",star:5,col:1,row:4,behavior:"dummy"};
  const scene={units:[hero,enemy],seconds:6,events:[{frame:20,action:"stun",unit:1,duration:20}]};
  const input={config,scene,op:"measure"},base=await call("workbench",input);
  assert.equal(base.fps,30);assert(base.frames>1);assert(base.events.length);
  assert(base.units[0].dealt>0);assert.equal(base.units[1].dealt,0);
  const subject=config.units.find(u=>u.kind===hero.kind);subject.stars[4]=2500;
  const changed=await call("workbench",input);assert(changed.units[0].atk<base.units[0].atk);
  assert.equal((await call("workbench",input)).summary.hash,changed.summary.hash);
  enemy.behavior="auto";assert((await call("workbench",input)).units[1].dealt>0);
  enemy.row=8;await call("workbench",input,422);
  const state=await call("state");assert(!state.draft);assert(!state.stats);
  assert.equal(state.config.units.find(u=>u.kind===hero.kind).stars[4],5000);
});

test("本机隔离、只提供前端静态资源、只读预览",async t=>{
  const {base,root,call,initial,config}=await fixture(t);
  assert.equal(config.units.length,36); assert.equal(config.statuses.length,22);
  assert.equal((await fetch(base+"/api/state")).status,403);
  assert.equal((await fetch(base+"/server.mjs")).status,404);
  assert.equal((await fetch(base+"/garden.json")).status,404);
  await call("state",undefined,403,{Origin:"https://outside.invalid"});
  await call("workbench",{op:"status"},403,{Origin:"null"});
  await call("workbench",{op:"status"},403,{"X-Garden-Token":"invalid"});
  await call("workbench",{op:"status"});
  await call("history",{id:"../data"},404);
  const homepage=await fetch(base);assert.match(await homepage.text(),/战斗管理中心/);
  for(const path of ["app.js","style.css"]) assert.equal((await fetch(`${base}/${path}`)).status,200);
  const k=config.units[0].kind;
  mkdirSync(join(root,"data","portraits"),{recursive:true});
  copyFileSync(`../art/ui/out/portraits/${k}.png`,join(root,"data","portraits",k+".png"));
  assert.equal((await fetch(`${base}/portraits/${k}.png`)).status,200);
  const preview=await call("context",{config,scope:"units",id:k});
  assert(!preview.context.totals);assert(preview.bytes<4096);assert.deepEqual(initial,await call("state"));
});

test("单夜对照只改变所选契约，报告可复现，阵营、格位和星级由 Rust 校验",async t=>{
  const {call,config,initial,base}=await fixture(t);
  assert.equal(initial.actions.length,36); assert.equal(initial.presets.length,16);
  for(const file of ["designer.js","designer.css"]) assert.equal((await fetch(base+"/"+file)).status,200);
  const duel={id:"break_boats",side:"plants",night:8,teams:[[{kind:"pea",col:3,row:7,star:3}],[{kind:"normal",col:1,row:7,star:3}]]};
  const run=()=>call("compare",{config,duel});
  const a=await run();assert.deepEqual(a,await run());
  assert.notDeepEqual(a.before,a.after);
  const entry=config.pacts.find(p=>p.id===duel.id);
  entry.enabled=false; assert.deepEqual(await run(),a);
  entry.stages=[{duration:0,effects:[{kind:"guard",value:0,every:0,status:""}]}];
  const unchanged=await run(); assert.deepEqual(unchanged.before,unchanged.after);
  for (const change of [{star:0},{row:8},{col:0},{kind:"normal"}]){
    const bad=structuredClone(duel);Object.assign(bad.teams[0][0],change);
    await call("compare",{config,duel:bad},422);
  }
  const doubled=structuredClone(duel);doubled.teams[0].push(duel.teams[0][0]);
  await call("compare",{config,duel:doubled},422);
  assert.deepEqual((await call("state")).config.pacts,initial.presets);
});

test("契约描述经预览绑定摘要，支持 high，生成不发布，拒绝无效反馈及越权字段",async t=>{
  const {call,initial,config,root}=await fixture(t);
  const p=config.pacts[0];const input={config,id:p.id,intent:"开场高风险，十秒后回满。"};
  const good={name:"月落重生",reason:"先扣血后恢复",stages:[{duration:300,effects:[{kind:"cost",value:80,every:30,status:""}]},{duration:0,effects:[{kind:"heal",value:1000,every:0,status:""}]}]};
  let output=good;const requests=[];
  const model=createServer(async(req,res)=>{
    const parts=[];for await(const c of req)parts.push(c);
    requests.push(JSON.parse(Buffer.concat(parts)));
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(output)},finish_reason:"stop"}]}));
  });
  await new Promise(ok=>model.listen(0,"127.0.0.1",ok));t.after(()=>{model.closeAllConnections();model.close();});
  const service={model:"gpt-6.2-sol",effort:"high",baseUrl:`http://127.0.0.1:${model.address().port}/v1`};
  const empty=await call("design-preview",input); assert.equal(requests.length,0);
  await call("compare",{config,duel:{id:p.id,side:"plants",night:8,teams:[[{kind:"nut",col:1,row:3,star:2}],[{kind:"charger",col:2,row:3,star:3}]]}});
  await call("design",{...input,...service,previewHash:empty.previewHash},409);
  const view=await call("design-preview",input); assert(view.context.duel);
  const request={...input,...service,previewHash:view.previewHash};
  await call("design",{...request,intent:"目标变化"},409);
  await call("design-preview",{...input,intent:"甲".repeat(401)},400);
  await call("design",{...request,effort:"invalid"},422);assert.equal(requests.length,0);
  const result=await call("design",request);assert.deepEqual(result,{...good,bytes:view.bytes});
  assert.equal(requests[0].reasoning_effort,"high");assert.equal(requests[0].model,service.model);
  const raw=requests[0].messages[1].content;assert.equal(JSON.stringify(view.context),raw);
  assert.equal(view.bytes,Buffer.byteLength(raw));assert(view.bytes<=4096);
  assert(!raw.includes(config.units[0].name)&&!raw.includes(config.pacts[1].name));
  for(const bad of [{...good,enabled:false},{...good,name:"<script>"},{...good,stages:[{duration:0,effects:[{kind:"cost",value:1001,every:30,status:""}]}]},
      {...good,stages:[{duration:0,effects:[{kind:"status",value:0,every:0,status:"unknown"}]}]}]){
    output=bad;await call("design",request,422);
  }
  const action={id:config.adapters[0].kind,config,intent:"只调整冰晶配色",scope:"adapters"};
  const av=await call("design-preview",action);
  output={style:"frost",template:"native",power:0,reason:"只改配色"};
  const generateAction=code=>call("design",{...action,...service,previewHash:av.previewHash},code);
  assert.deepEqual(await generateAction(200),{...output,bytes:av.bytes});
  output.power=10;await generateAction(422);
  output.template="wrong-clip";await generateAction(422);
  assert.deepEqual(await call("state"),initial); assert.deepEqual(readdirSync(join(root,"管理数据")),[]);
  const proposed=structuredClone(config);Object.assign(proposed.pacts[0],{name:result.name,stages:result.stages});
  await call("draft",{config:proposed});const saved=await call("state");assert.deepEqual(saved.config,initial.config);assert.deepEqual(saved.draft,proposed);
  console.log("design + duel bytes:",view.bytes);
});

test("草稿与发布隔离，旧版本回取，错误配置和并发覆盖被拒绝",async t=>{
  const {root,call,initial,config}=await fixture(t);
  const next=structuredClone(config);next.bonds[0].name="月下重逢";next.units[0].atk++;next.statuses[1].power++;
  await call("draft",{config:next});assert.deepEqual((await call("state")).config,config);
  const revision=initial.revision;
  const bad=structuredClone(next);bad.bonds[0].members.push(bad.bonds[0].members[0]);
  await call("publish",{config:bad,revision},422);
  assert(!existsSync(join(root,"garden.json")));
  const published=await call("publish",{config:next,revision});
  assert.deepEqual(published.config,next); assert(!published.draft);assert.equal(published.history.length,1);
  assert.deepEqual(JSON.parse(readFileSync(join(root,"garden.json"))),next);
  await call("publish",{config,revision},409);
  const prev=await call("history",{id:published.history[0].id});assert.deepEqual(prev.config,config);
  const restored=await call("publish",{...prev,revision:published.revision});assert.equal(restored.revision,revision);
  assert.equal(restored.history.length,2);
});

test("全量配置在本机模拟，模型只收到单个对象，预览与实发字节一致，结果不自动发布",async t=>{
  const {call,initial,config,root}=await fixture(t);
  await call("simulate",{config,games:101},400);
  const stats=await call("simulate",{config,games:2});
  assert.equal(stats.plants+stats.zombies+stats.draws,2);assert(stats.nights>=2);
  assert(stats.bonds.some(b=>b.active>0));assert(stats.units.every(u=>u.won<=u.fielded&&u.fielded<=2));
  const group=await call("team-preview",{config,scope:"hp",intent:"根据前三秒阵亡和残血数据调整生命"});
  assert(group.context.sample.units.some(u=>u.deployed>0));
  assert(group.context.sample.units.every(u=>u.deployed>=u.dead3+u.low3));
  const contexts=[]; let response;const key="local-test-only-78357";
  const endpoint=createServer(async(req,res)=>{
    assert.equal(req.url,"/v1/chat/completions");assert.equal(req.headers.authorization,"Bearer "+key);
    const parts=[];for await(const c of req)parts.push(c);
    const data=JSON.parse(Buffer.concat(parts));assert.equal(data.messages.length,2);
    contexts.push(data.messages[1].content);
    res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify(response)}}]}));
  });
  await new Promise(ok=>endpoint.listen(0,"127.0.0.1",ok));t.after(()=>{endpoint.closeAllConnections();endpoint.close();});
  for(const [scope,id,path,before] of [["units",config.units[0].kind,"/units/0/hp",config.units[0].hp],
      ["bonds",config.bonds[0].id,"/bonds/0/tiers/0/mods/basic",config.bonds[0].tiers[0].mods.basic],
      ["statuses",config.statuses[0].id,"/statuses/0/power",config.statuses[0].power]]){
    const input={config,scope,id};
    const preview=await call("context",input);
    assert.equal(preview.context.totals.games,2);
    response={summary:"只调整当前对象",changes:[{path,before,after:before+1,reason:"检验小幅调整"}]};
    await call("recommend",{...input,previewHash:"stale"},409);
    const reply=await call("recommend",{...input,previewHash:preview.previewHash,apiKey:key,baseUrl:`http://127.0.0.1:${endpoint.address().port}/v1`,model:"mock"});
    const raw=contexts.at(-1);assert.equal(raw,JSON.stringify(preview.context));
    assert.equal(Buffer.byteLength(raw),reply.bytes);assert(reply.bytes<=4096);
    assert(!raw.includes(key));assert(!raw.includes(config.bonds[0].name));assert.equal(reply.changes[0].path,path);
    console.log(`${scope}: ${reply.bytes} bytes`);
  }
  const different=structuredClone(config);different.units[0].hp++;
  const alt=await call("context",{config:different,scope:"units",id:different.units[0].kind});assert(!alt.context.totals);
  const final=await call("state");assert.deepEqual(final.config,initial.config);assert.equal(final.draft,null);
  assert.deepEqual(readdirSync(join(root,"管理数据")),["sample.json"]);assert(!readFileSync(join(root,"管理数据","sample.json"),"utf8").includes(key));
});
