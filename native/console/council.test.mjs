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
  return {base,root,call,initial,config:structuredClone(initial.config)};
}

import {brief,patched,survival} from "./council.mjs";
import {execFileSync} from "node:child_process";
const factory=()=>JSON.parse(execFileSync(program,["factory"],{windowsHide:true}));
const edit=(u,v)=>({id:`unit:${u.kind}:hp`,before:u.hp,after:v});

test("本地估算使用对面的有效羁绊，按上限裁切，停用及同组低人数效果不相加",()=>{
  const config=factory();const b=config.bonds[0];config.bonds=[b];
  for(const t of b.tiers){t.mods.basic=500;t.mods.haste=0;}
  config.caps.basic=100;
  const rows=survival(config).changes;assert.equal(rows.length,18);
  for(const r of rows){const u=config.units[r.path[1]];assert.notEqual(b.side,u.side);assert.equal(Math.ceil(u.hp*1.06),r.after);}
  b.enabled=false;assert.deepEqual(survival(config).changes,[]);
});

test("跨对象原值校验，禁止属性穿透、重复指针与超出勾选范围",()=>{
  const config=factory(),u=config.units[0],a=edit(u,u.hp+1);
  for(const invalid of [{...a,after:999999},{...a,before:0},{...a,id:"unit:__proto__:hp"},{...a,id:"unit:pea:atk"},{...a,path:["caps","hp"]}]){
    assert.throws(()=>patched(config,"hp",[invalid]));
  }
  assert.throws(()=>patched(config,"hp",[a,a]));
  assert.throws(()=>brief({config,scope:"hp",intent:"提高",round:{selected:["wrong"],proposals:[a]}}));
  const b=config.bonds[0],s=config.statuses[0];
  const result=patched(config,"tactics",[a,{id:`bond:${b.id}:${b.tiers[0].need}:basic`,before:b.tiers[0].mods.basic,after:182},
    {id:`status:${s.id}:duration`,before:s.duration,after:17},{id:"cap:hp",before:config.caps.hp,after:202}]);
  assert.equal(result.bonds[0].tiers[0].mods.basic,182);assert.equal(result.statuses[0].duration,17);assert.equal(result.caps.hp,202);
  assert.equal(result.units[0].hp,u.hp+1);assert.notEqual(result.caps.hp,config.caps.hp);
});

test("模型跨阵营建议、手调后选中追问、局部应用、旧预览拒绝且全程不写入",async t=>{
  const {call,initial,config,base,root}=await fixture(t);
  for(const p of ["council.js","council.css"]) assert.equal((await fetch(`${base}/${p}`)).status,200);
  const requests=[];let result;
  const mock=createServer(async(req,res)=>{
    const data=[];for await(const part of req)data.push(part);requests.push(JSON.parse(Buffer.concat(data)));
    res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify(result)}}]}));
  });
  await new Promise(ok=>mock.listen(0,"127.0.0.1",ok));t.after(()=>{mock.closeAllConnections();mock.close();});
  const x=config.units[0],y=config.units.find(v=>v.side!==x.side);
  const a=edit(x,x.hp+100),b=edit(y,y.hp+100);
  const q={config,scope:"hp",baseUrl:`http://127.0.0.1:${mock.address().port}/v1`,model:"local-test",effort:"high",intent:"针对当前高伤羁绊调整双方生命"};
  config.bonds[0].tiers[0].mods.basic=390;
  const view=await call("team-preview",q);assert(view.context.bonds[0].tiers[0].mods.basic===390);
  assert.equal(view.context.sample,undefined);assert.equal(view.context.balance,undefined);
  assert.equal(view.context.units.length,36);assert.equal(requests.length,0);
  const send=(v,input,code=200)=>call("team-chat",{...input,apiKey:"fake-model-only-443",previewHash:v.previewHash},code);
  await send(view,{...q,model:"changed"},409);
  const altered=structuredClone(config);altered.units[0].hp++;await send(view,{...q,config:altered},409);
  assert.equal(requests.length,0);
  result={summary:"按 HP 和 DPS 增厚两边的前排",changes:[{...a,reason:"避免开场爆发"},{...b,reason:"平衡对手"}]};
  const reply=await send(view,q);assert.equal(reply.changes.length,2);
  assert.equal(requests[0].messages[1].content,JSON.stringify(view.context));assert.equal(requests[0].reasoning_effort,"high");
  assert(!JSON.stringify(requests).includes("fake-model-only-443"));
  const follow={...q,intent:"只提高所选项目",round:{history:[q.intent],proposals:[{...a,after:a.after+10},b],selected:[a.id]}};
  const second=await call("team-preview",follow);assert.equal(second.context.proposals[0].after,a.after+10);
  await send(second,follow,422); // repeats the previous two, including the now unselected row
  result.changes=[{...a,after:11000,reason:"超限"}];await send(second,follow,422);
  result.changes=[{...a,after:a.after+30,reason:"小幅提高"}];await send(second,follow);
  const body={config,scope:"hp",round:{proposals:[{...a,after:a.after+35}]}};
  const check=await call("team-apply",body);assert.deepEqual(check.config.units.find(v=>v.kind===y.kind),y);
  assert.equal(check.config.units[0].hp,a.after+35);
  await call("team-apply",{...body,config:altered},422);
  assert.deepEqual(await call("state"),initial);assert.deepEqual(readdirSync(join(root,"管理数据")),[]);
});
