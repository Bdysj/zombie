// DOM-only regression, no browser or model required.
import {test} from "node:test";
import assert from "node:assert/strict";

class Element {
  constructor(tag){this.tag=tag;this.children=[];this.value="";}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  setAttribute(k,v){this[k]=v;}
  addEventListener(event,listener){this["on"+event]=listener;}
  elements(){return [this,...this.children.flatMap(v=>v instanceof Element?v.elements():[])];}
  get(label){
    const e=this.elements().find(x=>x.children.includes(label));assert(e,"missing: "+label);return e;
  }
  fields(tag){return this.elements().filter(x=>x.tag===tag);}
}

globalThis.document={createElement:tag=>new Element(tag)};globalThis.window={providerPicker:()=>({element:new Element("div"),read:()=>({providerId:"sample",baseUrl:"http://127.0.0.1:8317/v1",model:"test",protocol:"openai",effort:"high"})})};
await import("./public/designer.js");
const sample=()=>({pacts:[{id:"a",side:"both",name:"自定义契约",stages:[]}],statuses:[],
  units:[{kind:"pea",side:"plants",name:"荚弩手"},{kind:"normal",side:"zombies",name:"梦游汉"}]});

test("一键采用只更新指定契约，保留名称可选，共用模型且不传密钥，过期结果不写入",async()=>{
  const config=sample(), pact=config.pacts[0]; const calls=[],changes=[],errors=[];
  const next={name:"冒险",reason:"快速回血",stages:[{duration:60,effects:[{kind:"heal",status:"",value:200,every:0}]}]};
  const api=async(path,args)=>{calls.push([path,args]);return path==="design-preview"?{previewHash:"bound",bytes:20,context:{intent:args.intent}}:next;};
  const widget=window.pactDesigner({config,pact,api,notice:msg=>errors.push(msg),apply:d=>changes.push(d)});
  const ask=widget.fields("textarea")[0],key=widget.fields("input").find(i=>i.type==="password");
  const preview=widget.get("预览发送内容"),send=widget.get("确认发送并生成");
  assert(send.disabled); ask.value="开场为队友回血"; assert.equal(key,undefined);
  await preview.onclick();assert(!send.disabled);assert.equal(calls[0][1].apiKey,undefined);
  await send.onclick();assert.equal(calls[1][1].apiKey,undefined);assert.equal(calls[1][1].providerId,"sample");assert.equal(changes.length,0);
  assert.equal(calls[1][1].previewHash,"bound");assert.equal(calls[1][1].effort,"high");
  widget.fields("input").find(i=>i.type==="checkbox").checked=true;
  const use=widget.get("一键应用到编辑区");use.onclick();
  assert.deepEqual(changes,[{...pact,stages:next.stages}]);assert.notEqual(changes[0].stages,next.stages);
  pact.name="已编辑"; use.onclick();assert.equal(changes.length,1);assert.equal(errors.length,1);
  assert.deepEqual(calls.map(q=>q[0]),["design-preview","design"]);
});

test("动作建议应用仅限表现、命中模板和倍率；不更改动作、角色 ID 或战斗配置",async()=>{
  const config=sample(),a={kind:"pea",power:0,template:"native",style:"native"};config.adapters=[a];
  const result={template:"pierce",style:"spark",power:150};let changed;
  const api=async(path,args)=>{assert.equal(args.id,a.kind);assert.equal(args.scope,"adapters");
    return path==="design-preview"?{previewHash:"valid",bytes:205,context:{}}:{...result,reason:"穿透同一路径"};};
  const widget=window.pactDesigner({config,pact:a,adapter:true,api,apply:values=>{changed=values;}});
  widget.fields("textarea")[0].value="电弧穿透";
  await widget.get("预览发送内容").onclick();await widget.get("确认发送并生成").onclick();
  assert.equal(changed,undefined);widget.get("一键应用到编辑区").onclick();
  assert.deepEqual(changed,result);assert.equal(a.template,"native");
});

test("模拟实验参数独立于草稿；推理选项由统一模型设置提供",async()=>{
  const {element,read}=window.tuningPrompt({intent:"增加生存能力",effort:"high"});
  assert.deepEqual(read(),{intent:"增加生存能力"});
  assert.equal(element.fields("select").length,0);
  const config=sample(); const copy=structuredClone(config); let duel;
  const api=async(path,args)=>{assert.equal(path,"compare");duel=args.duel;const s={damage:55,heal:10,live:1,hp:10};
    const result={frames:100,winner:0,sides:[s,s]};return {before:result,after:result};};
  const box=window.pactCompare({config,pact:config.pacts[0],api});
  await box.get("对比相同阵容").onclick();assert.equal(duel.night,8);assert.equal(duel.teams.length,2);
  assert.deepEqual(config,copy);assert(box.get("A · 无契约"));
});
