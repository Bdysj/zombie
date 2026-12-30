// Cosmetics have their own persistence and revision. No gameplay edits, paths or free-form shaders.
import {existsSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {chat,objective} from "./model.mjs";

export const variants=[
  ["pea","ember-pea","烬星射手"],
  ["nut","jade-wall","翠甲卫"],
  ["classic-sunflower","tide-bloom","潮汐花"],
  ["classic-melon-pult","comet-gourd","彗星葫芦"],
  ["frost","moon-bell","月影铃"],
  ["normal","ash-walker","灰烬行者"],
  ["classic-buckethead","copper-guard","铜盔卫"],
  ["classic-digger-zombie","rift-miner","裂隙矿工"],
  ["charger","thunder-ram","雷角冲锋手"],
  ["classic-catapult-zombie","dusk-hurler","暮色炮手"],
];
const zones=["body","trim","gear","glow","fx"];
const color=v=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v);
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const range=(v,min,max)=>Number.isInteger(v)&&min<=v&&v<=max;
const title=v=>typeof v==="string"&&v.trim()&&[...v].length<=32&&!/[\u0000-\u001f\u007f<>]/.test(v);
export function stock(){
  return {version:1,defaults:{},items:variants.map(([kind,model,name],i)=>({id:model,model,kind,name,enabled:true,
    colors:{body:"",trim:"",gear:"",glow:"",fx:["#FF893F","#49DB96","#63DDF9","#CF96FF","#BE9CFF","#FA704C","#FBB867","#BB70F4","#FFC951","#EB72A4"][i]},
    metallic:-1,roughness:-1,emission:100,stars:[100,105,110,120,135]}))};
}
function valid(input,factory){
  check(input?.version===1&&Array.isArray(input.items)&&input.defaults&&typeof input.defaults==="object"&&!Array.isArray(input.defaults),"请选择有效的皮肤清单。");
  const ids=new Map();
  const items=input.items.map(row=>{
    const {kind,model,name,id,enabled,colors,metallic,roughness,emission,stars}=row??{};
    check(factory.units.some(u=>u.kind===kind)&&(model===kind||variants.some(([k,m])=>k===kind&&model===m)),"外观与角色不匹配，请重新选择模型。");
    check(typeof id==="string"&&/^[a-z0-9-]{1,48}$/.test(id)&&!ids.has(id)&&typeof enabled==="boolean","皮肤编号重复或不可用。");
    check(title(name),"皮肤名称请填写 1–32 个可见字符。");
    check(zones.every(z=>colors?.[z]===""||color(colors?.[z])),"请使用 #RRGGBB 格式的颜色，或恢复原色。");
    check(range(metallic,-1,100)&&range(roughness,-1,100)&&range(emission,0,200)&&Array.isArray(stars)&&stars.length===5&&stars.every(v=>range(v,50,200)),"请检查材质以及 1–5 星的亮度范围。");
    ids.set(id,{kind,enabled});
    return {id,model,kind,name:name.trim(),enabled,colors:Object.fromEntries(zones.map(k=>[k,colors[k]])),metallic,roughness,emission,stars};
  });
  const defaults={};for(const [k,id] of Object.entries(input.defaults)){
    const ref=ids.get(id);check(ref?.enabled&&ref.kind===k,"默认皮肤须先对玩家开放，并属于对应角色。");defaults[k]=id;
  }
  const file={version:1,defaults,items};check(Buffer.byteLength(JSON.stringify(file))<=768*1024,"皮肤清单已超过 768 KiB。请减少重复配色再保存。");return file;
}
const SYSTEM="你是游戏角色配色师。用户描述仅用于美术配色，不能改动模型、阵营、属性或技能。保留明暗层次及识别特征；body主体、trim辅色、gear装备、glow发光、fx自身技能。只回复 JSON {\"ideas\":[{\"name\":\"方案名\",\"colors\":{\"body\":\"#446688\",\"trim\":\"#88ccaa\",\"gear\":\"#ff9955\",\"glow\":\"#ffeecc\",\"fx\":\"#ffddee\"}}]}。提供三组各异配色；每个颜色都是#RRGGBB，方案名不超过16字。不要附说明。";
export function createSkins({root,atomic,providers,factory}){
  const path=join(root,"skins.json");
  function appearance(preview){
    const source=preview??(existsSync(path)?JSON.parse(readFileSync(path,"utf8").replace(/^\ufeff/,"")):stock());
    return valid(source,factory);
  }
  function view(){const file=appearance();return {file,revision:hash(file),variants};}
  let thinking=false;
  async function handle(p){
    if(p.op==="list")return view();
    if(p.op==="save"){
      const next=appearance(p.file);check(p.file&&p.revision===view().revision,"皮肤清单已在其他窗口变更，请先重新载入。");
      atomic(path,next);return view();
    }
    check(["preview","ideas"].includes(p.op),"未知皮肤操作。");
    const item=valid({version:1,items:[p.item],defaults:{}},factory).items[0];
    const intent=objective(p.intent);check(intent,"请先描述你想要的风格。");
    const context={character:factory.units.find(u=>u.kind===item.kind).name,style:item.name,colors:item.colors,intent};
    const options=await providers.resolve(p,true);
    const previewHash=hash({context,options,providerId:p.providerId});
    if(p.op==="preview")return {previewHash,context};
    check(p.providerId&&p.previewHash===previewHash,"服务或配色已变化，请重新预览。");
    check(!thinking,"请等待当前的配色请求完成。");thinking=true;
    try{
      const target=await providers.resolve(p);
      check(["protocol","baseUrl","model","effort"].every(k=>target[k]===options[k]),"服务已切换，请重新预览。");
      const response=await chat(target,SYSTEM,JSON.stringify(context),1600);
      const message=JSON.parse(response).choices[0].message.content.trim();
      let raw;try{raw=JSON.parse(message.replace(/^```(?:json)?\s*|\s*```$/gi,""));}catch{}
      const error="模型没有给出完整的颜色方案。本次不修改皮肤，可以调整描述后重试。";
      check(Array.isArray(raw?.ideas)&&raw.ideas.length>0&&raw.ideas.length<=3,error);
      const ideas=raw.ideas.map(x=>{
        check(title(x?.name)&&!(target.apiKey&&x.name.includes(target.apiKey))&&zones.every(k=>color(x.colors?.[k])),error);
        return {name:x.name,colors:Object.fromEntries(zones.map(k=>[k,x.colors[k]]))};
      });
      return {ideas};
    }finally{thinking=false;}
  }
  return {appearance,handle};
}
