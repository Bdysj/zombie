// Only the desktop service selects a bundled executable; tests inject launch.
// No path, arguments or executable come from the browser.
import {spawn} from "node:child_process";
import {randomBytes} from "node:crypto";
import {existsSync,readFileSync,unlinkSync} from "node:fs";
import {join,resolve,dirname,basename} from "node:path";
import {fileURLToPath} from "node:url";

function check(condition,message){ if(!condition)throw new Error(message); }
// In a packaged Mac app this module lives in Contents/Resources, not the writable profile.
export function createWorkbench({root,dir,atomic,onChild,run,launch=spawn,appearance,
  platform=process.platform,resources=dirname(fileURLToPath(import.meta.url))}){
  const mac=platform==="darwin";
  // Never walk up from a loose source/browser checkout. Keep the original path
  // spelling (including decomposed Unicode on HFS+) for filesystem operations.
  const bundle=resolve(resources,"../..");
  const packaged=basename(resources)==="Resources" && basename(dirname(resources))==="Contents" && basename(bundle).endsWith(".app");
  const game=mac ? (packaged ? join(dirname(bundle),"夜光花园.app/Contents/MacOS/zombie") : null) : resolve(root,"夜光花园.exe");
  const hasGame=()=>game!==null && existsSync(game);
  const missing=mac ? "请将同版「夜光花园」和「夜光花园管理中心」放在同一个应用程序文件夹，保留原名，再检查连接。"
    : "3D 工作台需要完整版 Windows 游戏。请在游戏目录中的管理中心打开。";
  const archive=join(dir,"试验布阵.json");
  const records=()=>existsSync(archive)?JSON.parse(readFileSync(archive,"utf8")):[];
  const channel=resolve(dir,`workbench-${randomBytes(12).toString("hex")}.json`);
  let worker=null,version=0,issue="",locked=false,disposed=false;
  const status=()=>{
    const available=hasGame();
    return {available,running:!!worker,version,issue:available?issue:missing};
  };
  function reset(){
    if(existsSync(channel))try{unlinkSync(channel);}catch{}
  }
  function close(){disposed=true;if(worker)worker.kill();reset();}
  async function start(config,scene,skins,onlyLive){
    if(onlyLive&&!worker)return {...status(),skipped:true};
    check(hasGame(),missing);
    check(!disposed,"管理窗口已关闭。");
    const revision=++version;
    const packet={version:1,revision,config,scene,skins};
    atomic(channel,packet);
    if(worker)return {...status(),synced:true};
    issue="";
    const child=launch(game,["workbench","--lab",channel],{cwd:resolve(root),windowsHide:false,stdio:"ignore",shell:false});
    worker=child;onChild?.(child);
    const fail="工作台启动失败，请检查游戏文件、显卡驱动和试验布阵。";
    const exited=(code)=>{if(worker!==child)return;worker=null;reset();if(code!==0)issue=fail;};
    child.once("close",exited);
    await new Promise((ok,bad)=>{
      child.once("error",()=>{exited(-1);bad(new Error(fail));});
      child.once("spawn",ok);
    });
    return {...status(),synced:false};
  }
  async function handle(payload){
    const {op,config,scene}=payload;
    if(op==="status")return status();
    if(op==="list")return {...status(),records:records().map(({id,title,updated})=>({id,title,updated}))};
    if(op==="load"){
      const found=records().find(x=>x.id===payload.id);check(found,"这份布阵已不存在。");return found;
    }
    check(!locked,"工作台正在核对配置，请稍后再试。");locked=true;
    try{
      if(op==="remove"){
        const rows=records();const next=rows.filter(r=>r.id!==payload.id);
        check(next.length<rows.length,"布阵已被移除。");atomic(archive,next);return {ok:true};
      }
      check(["save","open","sync","measure"].includes(op),"未知工作台操作。");
      check(config?.schema===1 && scene && Array.isArray(scene.units) && Buffer.byteLength(JSON.stringify(scene))<131072,"请选择有效的试验配置和出战角色。");
      const input={config,scene};
      if(op==="measure")return await run("arena",input);
      await run("check-scene",input);
      if(op==="save"){
        const title=payload.title?.trim();check(title&&[...title].length<=40,"请为布阵填写 1–40 字的名称。");
        const rows=records();check(rows.length<100,"最多可保存 100 份布阵，请先移除不再使用的记录。");
        const entry={id:randomBytes(12).toString("hex"),title,scene,updated:Date.now()};
        atomic(archive,[entry,...rows]);return entry;
      }
      const skins=appearance(payload.skins);
      return await start(config,scene,skins,op==="sync");
    }finally{locked=false;}
  }
  return {handle,close};
}
