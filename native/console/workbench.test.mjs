import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,existsSync,mkdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,dirname,basename} from "node:path";
import {EventEmitter} from "node:events";
import {createWorkbench} from "./workbench.mjs";
function temp(t){
  const parent=process.env.GARDEN_SCRATCH||tmpdir(),root=mkdtempSync(join(parent,"workshop-only-"));
  t.after(()=>{if(dirname(root)===join(parent)&&basename(root).startsWith("workshop-only-"))rmSync(root,{recursive:true,force:true});});return root;
}
const atomic=(file,data)=>writeFileSync(file,JSON.stringify(data));
test("工作台：只启动固定客户端，一次创建、后续热同步；不打开真实窗口",async t=>{
  const root=temp(t),dir=join(root,"管理数据"),exe=join(root,"夜光花园.exe");mkdirSync(dir);
  let inputs=[],launches=0,channel;
  const launch=(app,args,opt)=>{
    assert.equal(app,exe);assert.deepEqual(args.slice(0,2),["workbench","--lab"]);
    assert.equal(opt.shell,false);channel=args[2];assert.equal(dirname(channel),dir);launches++;
    const fake=new EventEmitter();queueMicrotask(()=>fake.emit("spawn"));fake.kill=()=>fake.emit("close",0);return fake;
  };
  const host=createWorkbench({root,dir,launch,atomic,appearance:()=>null,run:async(op,body)=>{inputs.push([op,body]);if(body.scene.invalid)throw Error("bad scene");return {};}});
  const start={config:{schema:1},scene:{units:[{kind:"nut"}]},op:"open",game:"fake.exe"};
  await assert.rejects(host.handle(start),/Windows/);writeFileSync(exe,"test only");
  assert.equal((await host.handle({...start,op:"sync"})).skipped,true);
  const r=await host.handle(start);assert(!r.synced&&r.running);
  assert((await host.handle({...start,op:"sync",scene:{units:[{kind:"pea"}]}})).synced);
  assert.equal(launches,1);const packet=JSON.parse(readFileSync(channel));assert.equal(packet.revision,2);assert.equal(packet.scene.units[0].kind,"pea");
  await assert.rejects(host.handle({...start,scene:{units:[],invalid:true}}),/bad scene/);
  assert.equal(JSON.parse(readFileSync(channel)).revision,2);assert.equal(inputs.at(-1)[0],"check-scene");
  const saved=await host.handle({...start,op:"save",title:"开场打断"});assert.equal((await host.handle({op:"list"})).records.length,1);
  assert.deepEqual((await host.handle({op:"load",id:saved.id})).scene,start.scene);
  await host.handle({op:"remove",id:saved.id});assert.equal((await host.handle({op:"list"})).records.length,0);
  host.close();assert(!existsSync(channel));
});

import {createSkins,stock,variants} from "./skins.mjs";
test("关闭、换原型、伪造调色参数与并发覆写：皮肤从不写战斗规则", async t=>{
  const root=temp(t),factory={units:variants.map(([kind])=>({kind}))};
  const book=createSkins({root,atomic,factory});const data=await book.handle({op:"list"});
  const item=data.file.items[0];assert.equal(data.file.items.length,10);
  for(const bad of [{id:"../pearl"},{model:"nut"},{kind:"ember-pea"},{metallic:101},{emission:201},{stars:[49,90,100,120,130]},{colors:{...item.colors,gear:"not-rgb"}}]){
    assert.throws(()=>book.appearance({version:1,items:[{...item,...bad}],defaults:{}}));
  }
  data.file.defaults[item.kind]=item.id;item.enabled=false;assert.throws(()=>book.appearance(data.file));
  item.enabled=true;item.atk=777;item.colors.body="#ABCDEF";
  const saved=await book.handle({...data,op:"save"});assert.equal(saved.file.items[0].atk,undefined);
  assert.equal(saved.file.defaults.pea,"ember-pea");
  await assert.rejects(book.handle({...data,op:"save"}),/其他窗口/);
  assert(!existsSync(join(root,"garden.json")));assert.notEqual(saved.revision,data.revision);
});