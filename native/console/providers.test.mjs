import {test} from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdtempSync,readFileSync,readdirSync,rmSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,dirname,basename} from "node:path";
import {createProviders} from "./providers.mjs";
import {chat,contextFor,endpoint} from "./model.mjs";

const secret="mock-key-no-real-credentials-982346";
const sample={model:"demo-1",name:"本机测试",baseUrl:"http://127.0.0.1:54321/v1",protocol:"openai",effort:"high"};
function tmp(t){
  const parent=process.env.GARDEN_SCRATCH||tmpdir();
  const dir=mkdtempSync(join(parent,"night-providers-"));
  t.after(()=>{
    if(dirname(dir)===join(parent) && basename(dir).startsWith("night-providers-"))rmSync(dir,{recursive:true,force:true});
  });
  return dir;
}
async function mock(t,reply){
  const requests=[];
  const server=createServer(async (req,res)=>{
    const chunks=[];for await(const c of req)chunks.push(c);
    requests.push({url:req.url,headers:req.headers,body:JSON.parse(Buffer.concat(chunks))});
    reply(res,requests.length);
  });
  await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
  t.after(()=>{server.closeAllConnections();server.close();});
  return {base:`http://127.0.0.1:${server.address().port}`,requests};
}

test("18 人 17 档羁绊单独使用 8192 字节预算，不影响其他对象",t=>{
  const members=Array.from({length:18},(_,i)=>`local-character-${i}`);
  const mods=Object.fromEntries(["basic","skill","ult","hp","armor","guard","haste","speed","healing","dot"].map(k=>[k,500]));
  const tiers=Array.from({length:17},(_,i)=>({need:i+2,target:members[i],mods,proc:{status:"unstoppable",event:"skill",chance:1000,cooldown:900}}));
  const config={schema:1,bonds:[{id:"all",side:"plants",enabled:true,members,tiers}]};
  const input={config,scope:"bonds",id:"all",windups:new Map(members.map(id=>[id,10])),intent:"测".repeat(400)};
  const {context,bytes}=contextFor(input);
  assert(bytes>4096 && bytes<=8192);assert.equal(context.values.tiers.length,17);assert.equal(context.related.members.length,18);
  t.diagnostic(`18 人 17 档 + 400 字目标，${bytes}/8192 B`);
  members.push("nineteenth");input.windups.set("nineteenth",10);assert.throws(()=>contextFor(input));
});

test("三协议分别使用专属请求契约，统一回复解析；隐藏思考内容与密钥",async t=>{
  const msg=JSON.stringify({summary:"测试",changes:[]});
  const replies=[
    {choices:[{message:{content:msg},finish_reason:"stop"}]},
    {content:[{type:"thinking",thinking:"private"},{type:"text",text:"```json\r\n"+msg+"\r\n```"}],stop_reason:"end_turn"},
    {candidates:[{content:{parts:[{thought:true,text:"private"},{text:msg}]},finishReason:"STOP"}]},
  ];
  const {base,requests}=await mock(t,(res,n)=>res.end(JSON.stringify(replies[n-1])));
  for(const protocol of ["openai","anthropic","gemini"]){
    const options={...sample,apiKey:secret,protocol,effort:protocol==="openai"?"high":"",baseUrl:protocol==="openai"?base+"/v1":base};
    const raw=await chat(options,"返回JSON",'{"test":1}');
    assert.equal(JSON.parse(raw).choices[0].message.content,msg);
    assert(!raw.includes("private"));
    const req=requests.at(-1);assert(!req.url.includes(secret));assert(!JSON.stringify(req.body).includes(secret));
  }
  const [o,a,g]=requests;
  assert.equal(o.url,"/v1/chat/completions");assert.equal(o.headers.authorization,"Bearer "+secret);
  assert.equal(o.body.reasoning_effort,"high");assert.equal(o.body.messages[0].content,"返回JSON");
  assert.equal(a.url,"/v1/messages");assert.equal(a.headers["x-api-key"],secret);
  assert.equal(a.headers["anthropic-version"],"2023-06-01");assert.equal(a.headers.authorization,undefined);
  assert.equal(a.body.system,"返回JSON");assert.deepEqual(a.body.messages,[{role:"user",content:'{"test":1}'}]);
  assert.equal(g.url,"/v1beta/models/demo-1:generateContent");assert.equal(g.headers["x-goog-api-key"],secret);
  assert.equal(g.body.systemInstruction.parts[0].text,"返回JSON");assert.equal(g.body.contents[0].parts[0].text,'{"test":1}');
  assert.equal(g.body.generationConfig.responseMimeType,"application/json");assert.equal(g.headers.authorization,undefined);
});

test("完整接口不会重复拼接，限制远程 HTTP、非法模型、协议和混入密钥",()=>{
  const base="https://example.invalid";
  const url=(protocol,path,model=sample.model)=>endpoint({protocol,baseUrl:base+path,model,apiKey:secret}).pathname;
  assert.equal(url("anthropic","/proxy/v1/messages/"),"/proxy/v1/messages");
  assert.equal(url("anthropic","/v1"),"/v1/messages");
  assert.equal(url("gemini","/proxy/v1beta/models/demo-1:generateContent"),"/proxy/v1beta/models/demo-1:generateContent");
  assert.equal(url("gemini","/v1/models","models/test"),"/v1/models/test:generateContent");
  assert.throws(()=>url("gemini","/v1beta/models/stale:generateContent"));
  for(const change of [{protocol:"other"},{protocol:"gemini",effort:"",model:"../foo"},{baseUrl:base+"/?key=x"},{baseUrl:"http://example.invalid"},{baseUrl:base+"/"+secret},{apiKey:"bad\nkey"}]){
    assert.throws(()=>endpoint({...sample,apiKey:secret,...change}),e=>!e.message.includes(secret));
  }
  assert.throws(()=>endpoint({...sample,baseUrl:base}),/API Key/);
});

test("设置文件只存公开信息，临时密钥不跨重启，不允许更换地址或协议转发",async t=>{
  const dir=tmp(t),p=createProviders({dir,vault:null});
  const saved=await p.handle({action:"save",...sample,apiKey:secret,remember:true});
  assert.match(saved.warning,/仅在本次/);const providerId=saved.active;
  assert.equal(saved.profiles[0].hasKey,true);
  assert(!JSON.stringify(saved).includes(secret));
  assert.deepEqual(readdirSync(dir),["providers.json"]);const file=join(dir,"providers.json");
  assert(!readFileSync(file,"utf8").includes(secret));
  if(process.platform!=="win32")assert.equal(statSync(file).mode&0o077,0);
  assert.equal((await p.resolve({providerId})).apiKey,secret);
  assert.equal((await p.resolve({providerId},true)).apiKey,undefined);
  assert.deepEqual(await p.resolve({},true),{});
  assert.equal((await createProviders({dir,vault:null}).resolve({providerId})).apiKey,"");
  for(const field of [{protocol:"anthropic",effort:""},{baseUrl:"http://127.0.0.1:54321/v2"}]){
    await assert.rejects(p.resolve({providerId,...field}),/不一致/);
    for(const action of ["save","test"])await assert.rejects(p.handle({...sample,providerId,action,...field}),/旧 API Key/);
  }
  await assert.rejects(p.handle({...sample,providerId,action:"save",name:secret}));
  const result=await p.handle({...sample,providerId,action:"save",clear:true});
  assert(!result.profiles[0].hasKey);
  assert.equal((await p.resolve({providerId})).apiKey,"");
});

test("多配置按协议、地址绑定密钥；记住、切换、移除和保管库故障安全降级",async t=>{
  const dir=tmp(t),entries=new Map();
  const vault={label:"fake",async put(account,key){ entries.set(account,key);return "fake-handle"; },
    async get(account){return entries.get(account);},async remove(account){entries.delete(account);}};
  const p=createProviders({dir,vault});
  const {active:providerId}=await p.handle({...sample,action:"save",apiKey:secret,remember:true});
  const second=await p.handle({...sample,name:"模型二",action:"save"});
  assert.notEqual(second.active,providerId);
  const next=createProviders({dir,vault});
  assert.equal((await next.resolve({providerId})).apiKey,secret);
  assert.equal((await next.handle({action:"select",providerId})).active,providerId);
  assert.equal((await next.handle({action:"delete",providerId})).active,second.active);
  assert.equal(entries.size,0);await assert.rejects(next.resolve({providerId}));
  const locked=createProviders({dir,vault:{...vault,put:async()=>{throw new Error(secret);}}});
  const state=await locked.handle({...sample,action:"save",apiKey:secret,remember:true});
  assert.match(state.warning,/仅在本次/);assert(!JSON.stringify(state).includes(secret));
  assert.equal((await locked.resolve({providerId:state.active})).apiKey,secret);
});

test("连接测试发送短消息，拒绝重定向与未完成回复，不回显服务原文",async t=>{
  const dir=tmp(t);let answer;
  const {base,requests}=await mock(t,res=>answer(res));
  const p=createProviders({dir,vault:null});
  const input={...sample,action:"test",baseUrl:base,protocol:"anthropic",effort:""};
  answer=res=>res.writeHead(401).end(secret);
  await assert.rejects(p.handle(input),e=>e.message.includes("401")&&e.message.includes("API Key")&&!e.message.includes(secret));
  answer=res=>res.writeHead(307,{Location:base+"/other"}).end(secret);
  await assert.rejects(p.handle({...input,apiKey:secret}),/重定向/);
  answer=res=>res.end(JSON.stringify({stop_reason:"max_tokens",content:[{type:"text",text:"partial"}]}));
  await assert.rejects(p.handle({...input,apiKey:secret}),/模型建议/);
  answer=res=>res.end(JSON.stringify({stop_reason:"end_turn",content:[{type:"text",text:"OK"}]}));
  assert.equal((await p.handle({...input,apiKey:secret})).ok,true);
  assert.equal(requests.length,4);assert.equal(requests.at(-1).body.messages[0].content,'{"ping":true}');
  assert.deepEqual(readdirSync(dir),[]);
});

test("Windows DPAPI 只处理隔离测试的合成值，无用户设置读写",{skip:process.platform!=="win32"},async t=>{
  const dir=tmp(t);const p=createProviders({dir});
  const first=await p.handle({...sample,action:"save",apiKey:secret,remember:true});
  const disk=readFileSync(join(dir,"providers.json"),"utf8");assert(!disk.includes(secret));
  assert(!disk.includes(Buffer.from(secret).toString("base64")));
  if(first.warning){assert.equal(first.profiles[0].remember,false);t.diagnostic("DPAPI 不可用，已验证降级行为");return;}
  const next=createProviders({dir});
  assert.equal((await next.resolve({providerId:first.active})).apiKey,secret);
  await next.handle({action:"delete",providerId:first.active});
  t.diagnostic("DPAPI 合成值加密和重启解密通过");
});

test("设置面板不回显旧密钥，选择器无配置可本机预览，改选后重挂保留",async t=>{
  class Element {
    constructor(tag){this.tag=tag;this.children=[];this.value="";}
    append(...items){this.children.push(...items);}
    replaceChildren(...items){this.children=items;}
    setAttribute(k,v){this[k]=v;}
    all(){return [this,...this.children.flatMap(c=>c instanceof Element?c.all():[])];}
    querySelectorAll(selector){return this.all().filter(e=>selector.split(",").includes(e.tag));}
    get(label){return this.all().find(e=>e.children.includes(label));}
  }
  globalThis.window={};globalThis.document={createElement:name=>new Element(name)};
  t.after(()=>{delete globalThis.window;delete globalThis.document;});
  await import("./public/providers.js");
  const p=createProviders({dir:tmp(t),vault:null});
  const api=async(path,payload)=>{assert.equal(path,"providers");return p.handle(payload);};
  await window.loadProviders(api);
  const empty=window.providerPicker();assert.deepEqual(empty.read(true),{});assert.throws(()=>empty.read());
  const panel=window.providersView({api});
  const password=()=>panel.querySelectorAll("input").find(i=>i.type==="password");
  password().value=secret;await panel.get("保存并设为默认").onclick();
  assert.equal(password().value,"");
  const original=window.providerPicker().read();assert(!JSON.stringify(original).includes(secret));
  assert.equal((await p.resolve(original)).apiKey,secret);
  await api("providers",{action:"save",...sample});await window.loadProviders(api);
  let calls=0;const pick=window.providerPicker({onChange:()=>calls++});
  const field=pick.element.querySelectorAll("select")[0];
  field.value=(await p.handle({action:"list"})).active;field.onchange();
  assert.equal(calls,1);assert.notEqual(pick.read().providerId,original.providerId);
  assert.deepEqual(window.providerPicker().read(),pick.read());
});

test("从已存服务经管理路由跨三种协议预览及应用，设置与游戏配置分离",async t=>{
  const {existsSync}=await import("node:fs");
  const {resolve}=await import("node:path");
  const program=process.env.GARDENCTL||resolve(import.meta.dirname,"../crates/sim/target/release",process.platform==="win32"?"gardenctl.exe":"gardenctl");
  if(!existsSync(program)){t.skip("缺独立规则程序");return;}
  const {start}=await import("./server.mjs");
  const root=tmp(t),providerDir=tmp(t);
  const {server,url}=await start({root,providerDir,program});
  t.after(()=>{server.closeAllConnections();server.close();});
  const origin=new URL(url).origin;
  const call=async(path,body,code=200)=>{
    const response=await fetch(origin+"/api/"+path,{method:body?"POST":"GET",body:JSON.stringify(body),
      headers:{Origin:origin,"Content-Type":"application/json","X-Garden-Token":url.split("#")[1]}});
    const obj=await response.json();assert.equal(response.status,code,obj.error||path);
    assert(!JSON.stringify(obj).includes(secret));return obj;
  };
  const initial=await call("state"),config=initial.config;
  let text,protocol;
  const {base,requests}=await mock(t,res=>{
    const reply=protocol==="openai"?{choices:[{message:{content:text},finish_reason:"stop"}]}:protocol==="anthropic"?
      {content:[{type:"text",text:"```json\n"+text+"\n```"}],stop_reason:"end_turn"}:{candidates:[{content:{parts:[{text}]},finishReason:"STOP"}]};
    res.end(JSON.stringify(reply));
  });
  const intent="微调当前配置";
  for(protocol of ["openai","anthropic","gemini"]){
    const saved=await call("providers",{...sample,action:"save",baseUrl:base,model:"demo",protocol,name:protocol,effort:"",apiKey:secret});
    const auth={providerId:saved.active};
    const item=(await call("skins",{op:"list"})).file.items[0];
    const skinInput={...auth,item,intent};
    const preview=await call("skins",{...skinInput,op:"preview"});
    const paint={name:"月下青瓷",colors:{body:"#AAAABB",trim:"#6699EE",gear:"#345678",glow:"#FEEDAA",fx:"#BDAF6E"}};
    text=JSON.stringify({ideas:[{...paint,atk:222}]});
    const req={...skinInput,op:"ideas",previewHash:preview.previewHash};
    await call("skins",{...req,intent:"更换主题"},422);
    const result=await call("skins",req);assert.deepEqual(result.ideas,[paint]);
    const body=requests.at(-1).body;
    assert.deepEqual(JSON.parse(body.messages?.at(-1).content??body.contents[0].parts[0].text),preview.context);
    text=JSON.stringify({ideas:[{...paint,colors:{...paint.colors,fx:"url(...)"}}]});
    await call("skins",req,422);
    assert.deepEqual((await call("skins",{op:"list"})).file.items[0],item);
    const cases=[
      ["context","recommend",{id:config.units[0].kind,scope:"units"},{summary:"保留原值",changes:[]}],
      ["design-preview","design",{id:config.pacts[0].id,scope:"pacts"},{name:"未知旅途",stages:config.pacts[0].stages,reason:"保留原值"}],
      ["design-preview","design",{id:config.adapters[0].kind,scope:"adapters"},{style:"native",template:"native",power:0,reason:"保留原值"}],
      ["team-preview","team-chat",{scope:"hp"},{summary:"保留原值",changes:[]}],
    ];
    for(const [start,end,where,sampleReply] of cases){
      const body={...auth,...where,intent,config};text=JSON.stringify(sampleReply);
      const view=await call(start,body);assert(view.previewHash);
      await call(end,{...body,baseUrl:base+"/spoof",previewHash:view.previewHash},422);
      await call(end,{...body,previewHash:view.previewHash});
      const sent=requests.at(-1);
      assert(!JSON.stringify(sent.body).includes(secret));
      const user=sent.body.messages?.at(-1).content??sent.body.contents?.[0].parts[0].text;
      assert.deepEqual(JSON.parse(user),view.context);
    }
  }
  assert.equal(requests.length,18);assert.deepEqual(await call("state"),initial);
  assert.deepEqual(readdirSync(root),["管理数据"]);
});
