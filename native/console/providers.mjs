// Provider secrets and settings are separate from game data and release files.
import {createHash,randomBytes} from "node:crypto";
import {spawn} from "node:child_process";
import {existsSync,lstatSync,mkdirSync,readFileSync,renameSync,unlinkSync,writeFileSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
import {chat,endpoint} from "./model.mjs";

function check(ok,message="模型设置无效，请核对输入。") { if (!ok) throw new Error(message); }
function folder(){
  if(process.platform==="win32")return join(process.env.LOCALAPPDATA||join(homedir(),"AppData","Local"),"NightGardenConsole","Providers");
  if(process.platform==="darwin")return join(homedir(),"Library/Application Support/NightGardenConsole/Providers");
  return join(homedir(),".config/night-garden/providers");
}

// Static programs only. Secrets never go through argv, environment, shell, logs, or temp files.
const dpapi=[
  "$ErrorActionPreference='Stop'",
  "Add-Type -AssemblyName System.Security",
  "$q=([Console]::In.ReadToEnd() | ConvertFrom-Json)",
  "$scope=[Security.Cryptography.DataProtectionScope]::CurrentUser",
  "$entropy=[Text.Encoding]::ASCII.GetBytes($q.account)",
  "$data=[Convert]::FromBase64String($q.data)",
  "if ($q.op -eq 'put') { $out=[Security.Cryptography.ProtectedData]::Protect($data,$entropy,$scope) }",
  "else { $out=[Security.Cryptography.ProtectedData]::Unprotect($data,$entropy,$scope) }",
  "[Console]::Out.Write([Convert]::ToBase64String($out))",
].join("\n");

// Use the existing macOS build toolchain; never invoke installation stubs.
// Deny interactive Keychain prompts. A locked/unavailable vault falls back to session storage.
const keychain=[
  "import Foundation",
  "import Security",
  "SecKeychainSetUserInteractionAllowed(false)",
  "let input = FileHandle.standardInput.readDataToEndOfFile()",
  "let q = try JSONDecoder().decode([String:String].self, from: input)",
  "var item:[String:Any] = [kSecClass as String:kSecClassGenericPassword, kSecAttrService as String:\"NightGardenConsole.providers.v1\", kSecAttrAccount as String:q[\"account\"]!, kSecUseAuthenticationUI as String:kSecUseAuthenticationUIFail]",
  "switch q[\"op\"] {",
  "case \"put\":",
  "  item[kSecValueData as String] = Data(base64Encoded:q[\"data\"]!)!",
  "  guard SecItemAdd(item as CFDictionary,nil) == errSecSuccess else {exit(1)}",
  "case \"get\":",
  "  item[kSecReturnData as String] = true",
  "  var result: CFTypeRef?",
  "  guard SecItemCopyMatching(item as CFDictionary,&result) == errSecSuccess, let data = result as? Data else {exit(1)}",
  "  print(data.base64EncodedString())",
  "default:",
  "  let code = SecItemDelete(item as CFDictionary)",
  "  guard code == errSecSuccess || code == errSecItemNotFound else {exit(1)}",
  "}",
].join("\n");

function helper(file,args,payload){
  return new Promise((resolve,reject)=>{
    const child=spawn(file,args,{stdio:["pipe","pipe","ignore"],windowsHide:true,timeout:12000});
    let text="";
    child.stdout.setEncoding("utf8").on("data",s=>{text+=s;if(text.length>8192)child.kill();});
    child.once("error",reject);child.stdin.on("error",()=>{});
    child.once("close",code=>code===0?resolve(text.trim()):reject(new Error("保管库不可用")));
    child.stdin.end(JSON.stringify(payload));
  });
}

function osVault(){
  const win=process.platform==="win32";
  const mac=process.platform==="darwin";
  if(!win&&!mac)return null;
  async function run(op,account,data){
    if(win){
      const ps=join(process.env.SystemRoot||"C:/Windows","System32/WindowsPowerShell/v1.0/powershell.exe");
      return helper(ps,["-NoLogo","-NoProfile","-NonInteractive","-Command",dpapi],{op,account,data});
    }
    const dir=await helper("/usr/bin/xcode-select",["-p"],{});
    const swift=["usr/bin/swift","Toolchains/XcodeDefault.xctoolchain/usr/bin/swift"].map(rel=>join(dir,rel)).find(path=>existsSync(path));
    if(!swift)throw new Error("本机 Swift 不可用");
    return helper(swift,["-e",keychain],{op,account,data});
  }
  return {
    label:win?"Windows DPAPI":"macOS 钥匙串",
    async put(account,key){
      const encrypted=await run("put",account,Buffer.from(key).toString("base64"));
      if(win)check(encrypted.length>0);
      return win?encrypted:"keychain";
    },
    async get(account,stored){
      if(win)check(stored!=="keychain");else check(stored==="keychain");
      return Buffer.from(await run("get",account,win?stored:""),"base64").toString("utf8");
    },
    async remove(account){if(mac)await run("remove",account,"");},
  };
}

const token=()=>randomBytes(16).toString("hex");
const validId=id=>typeof id==="string" && /^[a-f0-9]{32}$/.test(id);
const sameSite=(a,b)=>a.protocol===b.protocol && a.baseUrl===b.baseUrl;
const account=row=>createHash("sha256").update(JSON.stringify([row.providerId,row.protocol,row.baseUrl,row.salt])).digest("hex");
const publicFields=({providerId,baseUrl,model,effort,protocol})=>({providerId,baseUrl,model,effort,protocol});
const profileName=(v)=>typeof v==="string" && v.trim()===v && v.length>0 && [...v].length<=40 && !/[<>\p{Cc}\p{Cf}]/u.test(v);
function rowFor(input,id){
  const {name,baseUrl,model,protocol,effort=""}=input;
  check(profileName(name),"请输入 1–40 字的设置名称。");
  const row={providerId:id,name,baseUrl,model,protocol,effort};
  check(validId(id) && typeof protocol==="string");
  endpoint(row,true);
  return row;
}

function load(file){
  if(!existsSync(file))return {version:1,active:"",profiles:[]};
  try {
    const info=lstatSync(file);check(info.isFile() && info.size<=256*1024);
    const {version,active,profiles}=JSON.parse(readFileSync(file,"utf8"));
    check(version===1 && Array.isArray(profiles) && profiles.length<=24);
    const ids=new Set();
    const rows=profiles.map(input=>{
      const row=rowFor(input,input.providerId);
      check(!ids.has(row.providerId));ids.add(row.providerId);
      if(input.stored){
        check(validId(input.salt) && typeof input.stored==="string" && input.stored.length<=8192);
        row.salt=input.salt;row.stored=input.stored;
      }
      return row;
    });
    check(rows.length?ids.has(active):active==="");
    return {version,active,profiles:rows};
  }catch{throw new Error("无法读取本机模型设置，请检查个人目录中的 providers.json；原文件未改动。");}
}

function write(dir,file,data){
  const tmp=join(dir,`.providers-${token()}.tmp`);
  try{
    mkdirSync(dir,{recursive:true,mode:0o700});
    check(lstatSync(dir).isDirectory());
    writeFileSync(tmp,JSON.stringify(data)+"\n",{mode:0o600,flag:"wx",flush:true});
    renameSync(tmp,file);
  }catch{
    try{unlinkSync(tmp);}catch{}
    throw new Error("无法保存本机模型设置，请检查用户目录是否可写。");
  }
}

const LOST="无法读取已记住的 API Key。请在模型设置中重新填写，或清除后再试。";
const REBOUND="地址或协议已改变，旧 API Key 不会被发送。请重新填写密钥或选择清除原密钥。";
export function createProviders({dir=folder(),vault=osVault()}={}) {
  const file=join(dir,"providers.json"),memory=new Map();
  let cached,writing=false,testing=false;
  const db=()=>cached??=load(file);
  function list(){
    const {active,profiles}=db();
    return {active,vault:vault?.label??null,profiles:profiles.map(row=>({
      ...publicFields(row),name:row.name,hasKey:!!row.stored||memory.has(row.providerId),remember:!!row.stored,
    }))};
  }
  function byId(id){
    const existing=db().profiles.find(row=>row.providerId===id);
    check(existing,"模型设置已变更，请刷新后重新选择。");
    return existing;
  }
  async function readKey(row){
    if(!row.stored)return memory.get(row.providerId)||"";
    try{
      const key=await vault.get(account(row),row.stored);
      check(typeof key==="string" && key);endpoint({...row,apiKey:key},true);
      return key;
    }catch{throw new Error(LOST);}

  }
  async function resolve(input,preview=false){
    if(input.providerId==null || input.providerId===""){
      // Existing direct callers and older integrations still pass an explicit service.
      const {model,baseUrl,effort="",protocol="openai",apiKey=""}=input;
      if(preview && !model && !baseUrl)return {};
      const options={model,baseUrl,effort,protocol};
      if(!preview)options.apiKey=apiKey;
      endpoint(options,preview);return options;
    }
    const row=byId(input.providerId);
    const options=publicFields(row);
    check(!input.apiKey && Object.keys(options).every(k=>input[k]===undefined||input[k]===options[k]),
      "已选服务与请求参数不一致，请重新预览。");
    if(!preview){options.apiKey=await readKey(row); endpoint(options);}
    return options;
  }
  async function forget(row){
    if(row?.stored){
      try{await vault.remove(account(row));}catch{return "旧密钥已解除关联，系统保管库暂不可用，请手动检查钥匙串。";}
    }
    return "";
  }
  async function manual(input){
    const old=input.providerId?byId(input.providerId):undefined;
    const row=rowFor(input,old?.providerId??token());
    check(typeof (input.apiKey??"")==="string");
    check(!(input.apiKey && input.clear),"新密钥和清除密钥不能同时使用。");
    const retained=old && !input.apiKey && !input.clear && (old.stored||memory.has(old.providerId));
    if(retained)check(sameSite(old,row),REBOUND);
    const key=retained?await readKey(old):input.apiKey||"";
    endpoint({...row,apiKey:key},true);
    check(!key||!row.name.includes(key),"请勿把 API Key 写进名称。");
    return {old,row,key,retained};
  }
  async function change(input){
    const current=db();
    if(input.action==="select"){
      const row=byId(input.providerId);
      const next={...current,active:row.providerId};
      write(dir,file,next);cached=next;return list();
    }
    if(input.action==="delete"){
      const old=byId(input.providerId);
      const profiles=current.profiles.filter(r=>r!==old);
      const active=current.active===old.providerId?profiles[0]?.providerId||"":current.active;
      const next={...current,profiles,active};
      write(dir,file,next);cached=next;memory.delete(old.providerId);
      return {...list(),warning:await forget(old)};
    }
    check(input.action==="save","未知的模型设置操作。");
    const {row,old,key,retained}=await manual(input);
    check(old || current.profiles.length<24,"最多保留 24 组模型设置。");
    check(!current.profiles.some(p=>p!==old && p.name===row.name),"设置名称已存在，请换一个名称。");
    let warning="";
    if(key && input.remember===true){
      if(retained && old.stored){row.salt=old.salt;row.stored=old.stored;}
      else{
        try{
          row.salt=token();row.stored=await vault.put(account(row),key);
          check(row.stored && row.stored!==key);
          check(await readKey(row)===key);
        }catch{
          await forget(row);delete row.stored;delete row.salt;
          warning="系统保管库不可用，API Key 仅在本次管理服务运行期间保留。";
        }
      }
    }
    const profiles=old?current.profiles.map(p=>p===old?row:p):[...current.profiles,row];
    const next={...current,profiles,active:row.providerId};
    try{write(dir,file,next);}catch(err){
      if(row.stored && row.salt!==old?.salt)await forget(row);
      throw err;
    }
    cached=next;memory.delete(row.providerId);
    if(key && !row.stored)memory.set(row.providerId,key);
    if(old?.stored && row.salt!==old.salt)warning+=await forget(old);
    return {...list(),warning};
  }
  async function handle(input){
    check(input && typeof input==="object");
    if(input.action==="list")return list();
    if(input.action==="test"){
      check(!testing && !writing,"已有测试或保存任务正在进行。");
      testing=true;
      try{
        const {row,key}=await manual(input);
        const t=Date.now();
        await chat({...publicFields(row),apiKey:key},'只回复 JSON 对象 {"ok":true}。','{"ping":true}',256);
        return {ok:true,ms:Date.now()-t};
      } finally{testing=false;}
    }
    check(!writing && !testing,"请等待当前模型设置操作完成。");
    writing=true;try{return await change(input);}finally{writing=false;}
  }
  return {handle,resolve};
}
