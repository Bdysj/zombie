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
test("Mac 工作台只启动相邻应用，通道留在可写用户目录",async t=>{
  const base=temp(t),apps=join(base,"Café Apps".normalize("NFD")),root=join(base,"Application Support"),dir=join(root,"管理数据");
  const resources=join(apps,"夜光花园管理中心.app","Contents","Resources");
  const exe=join(apps,"夜光花园.app","Contents","MacOS","zombie");
  for(const path of [resources,dir,dirname(exe)])mkdirSync(path,{recursive:true});
  const child=new EventEmitter();child.kill=()=>child.emit("close",0);
  let channel;
  const host=createWorkbench({root,dir,resources,platform:"darwin",atomic,run:async()=>{},appearance:()=>null,
    launch(file,args,opt){
      assert.equal(file,exe);assert.equal(opt.shell,false);assert.equal(opt.cwd,root);
      assert.deepEqual(args.slice(0,2),["workbench","--lab"]);channel=args[2];assert.equal(dirname(channel),dir);
      queueMicrotask(()=>child.emit("spawn"));return child;
    }});
  writeFileSync(join(root,"夜光花园.exe"),"ignored");
  const payload={op:"open",config:{schema:1},scene:{units:[]},game:"ignored"};
  assert.equal((await host.handle({op:"status"})).available,false);
  await assert.rejects(host.handle(payload),/同一个应用程序文件夹/);
  writeFileSync(exe,"test only");
  assert.equal((await host.handle({op:"status"})).available,true);
  assert.ok((await host.handle(payload)).running);
  assert.ok((await host.handle({...payload,op:"sync"})).synced);
  assert.equal(JSON.parse(readFileSync(channel)).revision,2);
  host.close();assert.ok(!existsSync(channel));
});
test("Mac 浏览器源码目录不得向上搜索并启动无关游戏",async t=>{
  const root=temp(t),resources=join(root,"checkout","native","console");
  const exe=join(root,"夜光花园.app","Contents","MacOS","zombie");
  mkdirSync(resources,{recursive:true});mkdirSync(dirname(exe),{recursive:true});writeFileSync(exe,"test only");
  const host=createWorkbench({root,dir:root,resources,platform:"darwin",atomic,run:async()=>{},appearance:()=>null,
    launch(){assert.fail("must not launch");}});
  assert.equal((await host.handle({op:"status"})).available,false);
  await assert.rejects(host.handle({op:"open",config:{schema:1},scene:{units:[]}}),/同一个应用程序文件夹/);
  host.close();
});
test("工作台：只启动固定客户端，一次创建、后续热同步；不打开真实窗口",async t=>{
  const root=temp(t),dir=join(root,"管理数据"),exe=join(root,"夜光花园.exe");mkdirSync(dir);
  let inputs=[],launches=0,channel;
  const launch=(app,args,opt)=>{
    assert.equal(app,exe);assert.deepEqual(args.slice(0,2),["workbench","--lab"]);
    assert.equal(opt.shell,false);channel=args[2];assert.equal(dirname(channel),dir);launches++;
    const fake=new EventEmitter();queueMicrotask(()=>fake.emit("spawn"));fake.kill=()=>fake.emit("close",0);return fake;
  };
  const host=createWorkbench({root,dir,platform:"win32",launch,atomic,appearance:()=>null,run:async(op,body)=>{inputs.push([op,body]);if(body.scene.invalid)throw Error("bad scene");return {};}});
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
