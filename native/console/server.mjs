// Local administration only. The running game never calls this server or a model.
import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {randomBytes,createHash} from "node:crypto";
import {readFileSync,writeFileSync,renameSync,existsSync,mkdirSync,readdirSync,unlinkSync} from "node:fs";
import {dirname,join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createWorkbench} from "./workbench.mjs";
import {createSkins} from "./skins.mjs";
import {createProviders} from "./providers.mjs";
import {brief,propose,patched,survival} from "./council.mjs";
import {contextFor,recommend} from "./model.mjs";
import {designContext,design,actionContext,designAction} from "./designer.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const MAX = 1024 * 1024;
const digest = cfg => createHash("sha256").update(JSON.stringify(cfg)).digest("hex");
const idPattern = /^\d{13}-[a-f0-9]{12}$/;
const assetTypes = new Map([["/workbench.js","text/javascript"],["/workbench.css","text/css"],["/skins.js","text/javascript"],["/skins.css","text/css"],["/providers.js","text/javascript"],["/providers.css","text/css"],["/studio.js","text/javascript"],["/studio.css","text/css"],["/logo.png","image/png"],["/", "text/html"],["/index.html","text/html"],["/app.js","text/javascript"],["/style.css","text/css"],["/designer.js","text/javascript"],["/designer.css","text/css"],["/council.css","text/css"],["/council.js","text/javascript"]]);
class Problem extends Error {
  constructor(message,status=400) {super(message);this.status=status;}
}
function expect(ok,message,status=400){if(!ok) throw new Problem(message,status);}
function atomic(path,data){
  const tmp = `${path}.${randomBytes(6).toString("hex")}.tmp`;
  writeFileSync(tmp,JSON.stringify(data)+"\n",{flag:"wx",flush:true});
  try {renameSync(tmp,path);} catch(e) {unlinkSync(tmp);throw e;}
}
function load(file){return JSON.parse(readFileSync(file,"utf8").replace(/^\uFEFF/,""));}
function engine(program, op, config, n, onChild){
  const args=n==null?[op]:[op,String(n)];
  const text=JSON.stringify(config??null);
  expect(Buffer.byteLength(text)<MAX,"单份配置须小于 1 MiB");
  return new Promise((resolve,reject)=>{
    const child = spawn(program,args,{windowsHide:true,stdio:["pipe","pipe","pipe"]});
    onChild?.(child);
    const fail=(msg)=>reject(new Problem(msg,422));
    let out="",err="";
    const timer=setTimeout(()=>{child.kill();fail("模拟超时，请减少局数或检查战斗配置");},op==="simulate"?600000:20000);
    child.stdout.setEncoding("utf8").on("data",s=>{out+=s;if(out.length>MAX*(op==="arena"?8:1))child.kill();});
    child.stderr.setEncoding("utf8").on("data",s=>{if(err.length<1000)err+=s;});
    child.stdin.on("error",()=>{});
    child.once("error",()=>{clearTimeout(timer);fail("无法运行规则校验器，请确认已完整解压管理中心");});
    child.once("close",code=>{
      clearTimeout(timer);
      if(code!==0) return fail(code===2?err.trim().slice(0,400):"模拟器未正常完成，本次未发布");
      try {resolve(JSON.parse(out));} catch {fail("无法读取校验结果");}
    });
    child.stdin.end(text);
  });
}

async function body(req){
  expect(req.headers["content-type"]?.split(";")[0].trim()==="application/json","只接受 JSON",415);
  const chunks=[];let size=0;
  for await (const chunk of req) {size+=chunk.length;expect(size<=MAX+16384,"请求过大",413);chunks.push(chunk);}
  try {const v=JSON.parse(Buffer.concat(chunks).toString()); if(v && typeof v==="object"&&!Array.isArray(v))return v;} catch {}
  throw new Problem("请求内容无效");
}

// Only a validated numeric suggestion is replayed on a disposable copy.
function previewChanges(config,changes){
  const copy=structuredClone(config);
  for (const c of changes){
    const keys=c.path.slice(1).split("/");
    const name=keys.pop();let obj=copy;
    for (const k of keys){
      expect(obj && Object.hasOwn(obj,k),"建议中的路径已失效");obj=obj[k];
    }
    expect(Object.hasOwn(obj,name)&&obj[name]===c.before&&Number.isSafeInteger(c.after),"建议数据已过期");
    obj[name]=c.after;
  }
  return copy;
}

export async function start({root=resolve(here,".."),program=join(here,process.platform==="win32"?"gardenctl.exe":"gardenctl"),onChild,providerDir,launch}={}){
  const garden=join(root,"garden.json"),dir=join(root,"管理数据"),draft=join(dir,"draft.json"),report=join(dir,"sample.json");
  const token=randomBytes(24).toString("hex");
  const run=(op,cfg,n)=>engine(program,op,cfg,n,onChild);
  const {factory,roster,actions,talents}=await run("catalog");
  const windups=new Map(roster);
  const providers=createProviders({dir:providerDir});
  mkdirSync(dir,{recursive:true});
  const skins=createSkins({root,atomic,providers,factory});
  const bench=createWorkbench({root,dir,atomic,onChild,run,launch,appearance:skins.appearance});
  const history=()=>readdirSync(dir).filter(s=>s.endsWith(".json")&&idPattern.test(s.slice(0,-5))).sort().reverse().map(s=>({id:s.slice(0,-5),at:new Date(+s.slice(0,13)).toISOString()}));
  const active=()=>existsSync(garden)?load(garden):factory;
  const sample=cfg=>{
    if(existsSync(report)) {const row=load(report); if(row.revision===digest(cfg)) return row.engine==="workshop-8"?row.stats:null;}
    return null;
  };
  const upgrade=async cfg=>cfg && (cfg.units?.length!==factory.units.length || !cfg.flares || cfg.units.some(u=>!u.stars||!Array.isArray(u.params)))?run("upgrade",cfg):cfg;
  const state=async()=>{
    const prior=active(),config=await upgrade(prior),work=existsSync(draft)?await upgrade(load(draft)):null;
    return {config,draft:work,revision:digest(prior),history:history(),stats:sample(work??config),actions,talents,presets:factory.pacts};
  };
  let simulating=false,thinking=false,lastDuel=null;
  async function action(path,req){
    if(path==="/api/state"&&req.method==="GET")return state();
    expect(req.method==="POST","操作方法不支持",405);
    const payload=await body(req);
    if(path==="/api/providers"){
      try{return await providers.handle(payload);}catch(e){throw new Problem(e.message,422);}
    }
    if(path==="/api/workbench"||path==="/api/skins"){
      try{return await (path==="/api/workbench"?bench:skins).handle(payload);}catch(e){
        if(e instanceof Problem)throw e;
        throw new Problem(e.code?"文件不可用，请核对本地目录权限及游戏文件。":e.message,422);
      }
    }
    const {config,scope,id,games,revision,previewHash,intent,duel,round,providerId}=payload;
    let options={};
    const resolveTarget=async()=>{
      const target=await providers.resolve(payload);
      if(providerId && ["baseUrl","protocol","model","effort"].some(k=>target[k]!==options[k]))throw new Error("模型设置已改变，请重新预览。");
      return target;
    };
    if(providerId){
      try{options=await providers.resolve(payload,true);}catch(e){throw new Problem(e.message,422);}
    }
    const binding=providerId?{providerId,baseUrl:options.baseUrl,model:options.model,protocol:options.protocol,effort:options.effort}:undefined;
    if(path==="/api/history"){
      expect(typeof id==="string"&&idPattern.test(id)&&history().some(x=>x.id===id),"找不到历史版本",404);
      return {config:await upgrade(load(join(dir,id+".json")))};
    }
    expect(config?.schema===1,"请选择有效的战斗配置");
    if(path==="/api/import")return {config:await run("upgrade",config)};
    await run("validate",config);
    switch(path){
      case "/api/validate": return {ok:true};
      case "/api/draft": atomic(draft,config);return {ok:true};
      case "/api/publish": {
        // No asynchronous work between optimistic revision check and replacement.
        const prior=active();
        expect(revision===digest(prior),"发布版本已变化，请刷新后核对改动",409);
        if(digest(config)!==revision){
          atomic(join(dir,`${Date.now()}-${revision.slice(0,12)}.json`),prior);
        }
        atomic(garden,config);
        if(existsSync(draft)) unlinkSync(draft);
        return state();
      }
      case "/api/simulate": {
        expect(Number.isInteger(games)&&games>=1&&games<=100,"只支持 1 至 100 局");
        expect(!simulating,"有一组模拟正在进行",409);simulating=true;
        try {
          const stats=await run("simulate",config,games);
          atomic(report,{engine:"workshop-8",revision:digest(config),stats});return stats;
        } finally {simulating=false;}
      }

      case "/api/compare": {
        expect(!simulating,"有一组实验正在进行，请稍后再试",409);
        expect(duel && typeof duel==="object" && JSON.stringify(duel).length<5000,"实验条件无效");
        simulating=true;
        try {
          const result=await run("compare",config,JSON.stringify(duel));
          lastDuel={id:duel.id,revision:digest(config),summary:{side:duel.side,night:duel.night,...result}};
          return result;
        } finally {simulating=false;}
      }
      case "/api/team-local": return survival(config);
      case "/api/team-apply": {
        let result;
        try {result=patched(config,scope,round?.proposals);}catch(e){throw new Problem(e.message,422);}
        await run("validate",result);return {config:result};
      }
      case "/api/team-preview":
      case "/api/team-chat": {
        let view;
        try {view=brief({config,scope,intent,round,windups,stats:sample(config)});}catch(e){throw new Problem(e.message);}
        const hash=digest({revision:digest(config),context:view.context,binding,baseUrl:payload.baseUrl,model:payload.model,effort:payload.effort,protocol:payload.protocol});
        if(path==="/api/team-preview")return {...view,previewHash:hash};
        expect(hash===previewHash,"配置、勾选项或服务已变化，请重新预览。",409);
        expect(!thinking,"有模型请求正在进行",409);thinking=true;
        try {
          const {summary,changes,merged}=await propose(await resolveTarget(),config,view.context);
          if(merged.length)await run("validate",patched(config,scope,merged));
          return {summary,changes};
        }catch(e){throw new Problem(e.message,422);}finally{thinking=false;}
      }
      case "/api/design-preview":
      case "/api/design": {
        const snapshot=lastDuel?.id===id && lastDuel.revision===digest(config)?lastDuel.summary:null;
        let view;
        const adapter=scope==="adapters";
        try {view=adapter?actionContext({config,id,actions,intent,stats:sample(config)}):designContext({config,id,intent,stats:sample(config),duel:snapshot});}
        catch(e){throw new Problem(e.message);}
        const hash=digest({id,context:view.context,revision:digest(config),binding});
        if(path==="/api/design-preview")return {...view,previewHash:hash};
        expect(previewHash===hash,"对象或实验结果有变化，请重新预览",409);
        expect(!thinking,"有模型请求正在进行",409);thinking=true;
        try {
          const generate=adapter?designAction:design;
          const {reason,...values}=await generate(await resolveTarget(),view.context);
          const proposed=structuredClone(config);
          const target=adapter?proposed.adapters.find(a=>a.kind===id):proposed.pacts.find(p=>p.id===id);
          Object.assign(target,values);
          await run("validate",proposed);
          return {...values,reason,bytes:view.bytes};
        }catch(e){throw new Problem(e.message,422);}finally{thinking=false;}
      }
      case "/api/context":
      case "/api/recommend": {
        const input={config,scope,id,intent,windups,stats:sample(config)};
        let view;
        try{view=contextFor(input);}catch(e){throw new Problem(e.message);}
        const hash=digest({context:view.context,binding});
        if(path==="/api/context")return {...view,previewHash:hash};
        expect(previewHash===hash,"预览已变化，请重新预览后再发送",409);
        expect(!thinking,"正在等待上一次模型建议",409);thinking=true;
        try {
          const result=await recommend({...input,...await resolveTarget()});
          await run("validate",previewChanges(config,result.changes));
          return result;
        }catch(e){throw new Problem(e.message,422);}finally{thinking=false;}
      }
      default: throw new Problem("找不到操作",404);
    }
  }
  let host;
  const server=createServer(async(req,res)=>{
    const send=(status,obj)=>{res.writeHead(status,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify(obj));};
    try {
      res.setHeader("Cache-Control","no-store");
      res.setHeader("Referrer-Policy","no-referrer");
      res.setHeader("X-Content-Type-Options","nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
      expect(req.headers.host===host && (!req.headers.origin||req.headers.origin===`http://${host}`),"仅接受本机管理请求",403);
      const path=req.url;
      if(path.startsWith("/api/")){
        expect(req.headers["x-garden-token"]===token,"管理会话已失效，请从启动窗口重新打开",403);
        return send(200,await action(path,req));
      }
      const portrait=/^\/portraits\/[a-z0-9_-]+\.png$/.test(path);
      expect(req.method==="GET" && (portrait||assetTypes.has(path)),"资源不存在",404);
      const file=portrait?join(root,"data",path):join(here,"public",path==="/"?"index.html":path);
      expect(existsSync(file),"文件缺失，请完整解压",404);
      const data=readFileSync(file);
      res.writeHead(200,{"Content-Type":portrait?"image/png":assetTypes.get(path)+"; charset=utf-8"});res.end(data);
    } catch(e){send(e instanceof Problem?e.status:500,{error:e instanceof Problem?e.message:"无法读写配置，请检查目录权限及文件完整性"});}
  });
  server.once("close",bench.close);
  await new Promise((ok,fail)=>{server.once("error",fail);server.listen(0,"127.0.0.1",ok);});
  host=`127.0.0.1:${server.address().port}`;
  return {server,url:`http://${host}/#${token}`};
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try {
    const {url}=await start();
    console.log("夜光花园 · 战斗管理中心\n仅在本机运行。请保留此窗口；结束时按 Ctrl+C。\n\n"+url+"\n");
    if(process.argv.includes("--open"))spawn("explorer.exe",[url],{windowsHide:true,stdio:"ignore"}).on("error",()=>console.log("请复制上方地址到本机浏览器。"));
  }catch(e){console.error(e instanceof Problem?e.message:"请完整解压到有写入权限的目录后再启动。");process.exitCode=1;}
}
