import {execFile} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {readFile, readdir, readlink, realpath, stat, unlink, writeFile} from 'node:fs/promises';
import {connect} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const root=await realpath(fileURLToPath(new URL('..',import.meta.url)));
const run=promisify(execFile);
const address='127.0.0.1';
const gameScript=/(?:^|[\s"'\\/])tools[\\/](?:serve_game|game_service)\.mjs(?=["'\s]|$)/i;
const checkoutId=createHash('sha256').update(process.platform==='win32'?root.toLowerCase():root).digest('hex').slice(0,24);
const lockFile=path.join(tmpdir(),`bloom-after-dark-${checkoutId}.lock`);

function parseArgs([action,...args]){
  if(!['start','stop'].includes(action))throw Error('请选择 start 或 stop');
  let port,open=action==='start',help=false;
  for(let i=0;i<args.length;i++){
    const arg=args[i];
    if(arg==='--help'||arg==='-h'){help=true;continue;}
    if(action==='start'&&(arg==='--open'||arg==='--no-open')){open=arg==='--open';continue;}
    if(arg!=='--port'||port!==undefined)throw Error(`未知或重复的参数 ${arg}`);
    const value=args[++i];
    if(!/^\d+$/.test(value??'')||Number(value)<1||Number(value)>65535)throw Error('--port 需要 1 到 65535 之间的端口号');
    port=Number(value);
  }
  return {action,port,open,help};
}

async function windowsListeners(){
  const [processes,connections]=await Promise.all([
    run('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); ConvertTo-Json -InputObject @(Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Select-Object ProcessId, CommandLine) -Compress"],{windowsHide:true}),
    run('netstat.exe',['-ano','-p','tcp'],{windowsHide:true})
  ]);
  const commands=new Map(JSON.parse(processes.stdout).map(p=>[p.ProcessId,p.CommandLine??'']));
  return connections.stdout.split(/\r?\n/).flatMap(line=>{
    const match=line.match(/^\s*TCP\s+127\.0\.0\.1:(\d+)\s+0\.0\.0\.0:0\s+\S+\s+(\d+)\s*$/);
    if(!match)return [];
    const [,port,pid]=match.map(Number),command=commands.get(pid);
    return command&&gameScript.test(command)?[{port,pid,command}]:[];
  });
}

async function unixProcesses(){
  const {stdout}=await run('ps',['-ax','-o','pid=','-o','args=']);
  return stdout.split(/\r?\n/).flatMap(line=>{
    const match=line.match(/^\s*(\d+)\s+(.*)$/);
    return match&&/^(?:\S*\/)?node(?:\s|$)/.test(match[2])&&gameScript.test(match[2])?[[Number(match[1]),match[2]]]:[];
  });
}

async function linuxListeners(processes){
  const sockets=new Map();
  for(const line of (await readFile('/proc/net/tcp','utf8')).split('\n').slice(1)){
    const [,local,,state,,,,,,inode]=line.trim().split(/\s+/);
    if(state==='0A'&&local?.startsWith('0100007F:'))sockets.set(inode,parseInt(local.split(':')[1],16));
  }
  const listeners=await Promise.all(processes.map(async([pid,command])=>{
    const dir=`/proc/${pid}/fd`;
    const descriptors=await readdir(dir).catch(()=>[]);
    const ports=new Set(await Promise.all(descriptors.map(async fd=>{
      const link=await readlink(path.join(dir,fd)).catch(()=>null);
      return sockets.get(link?.match(/^socket:\[(\d+)\]$/)?.[1]);
    })));
    return [...ports].filter(Boolean).map(port=>({port,pid,command}));
  }));
  return listeners.flat();
}

async function unixListeners(){
  const processes=await unixProcesses();
  if(process.platform==='linux')return linuxListeners(processes);
  if(!processes.length)return [];
  const {stdout}=await run('lsof',['-nP','-a','-p',processes.map(([pid])=>pid).join(','),'-iTCP','-sTCP:LISTEN','-Fpn'])
    .catch(error=>{if(error.code===1&&!error.stderr)return {stdout:''};throw error;});
  const commands=new Map(processes),listeners=[];
  let pid;
  for(const line of stdout.split('\n')){
    if(line.startsWith('p'))pid=Number(line.slice(1));
    const match=line.match(/^n127\.0\.0\.1:(\d+)$/);
    if(match&&commands.has(pid))listeners.push({port:Number(match[1]),pid,command:commands.get(pid)});
  }
  return listeners;
}

function runsFromHere(command){
  const normalize=value=>process.platform==='win32'?value.replaceAll('\\','/').toLowerCase():value;
  const args=normalize(command);
  return ['serve_game.mjs','game_service.mjs'].some(file=>{
    const script=normalize(path.join(root,'tools',file)),i=args.indexOf(script);
    return i>=0&&(i===0||/[\s"']/.test(args[i-1]))&&
      (i+script.length===args.length||/[\s"']/.test(args[i+script.length]));
  });
}

async function findService(port){
  const listeners=(await (process.platform==='win32'?windowsListeners():unixListeners()))
    .filter(service=>service.pid!==process.pid&&(port===undefined||service.port===port))
    .sort((a,b)=>a.port-b.port);
  if(!listeners.length)return null;
  const direct=listeners.find(service=>runsFromHere(service.command));
  if(direct&&direct===listeners[0])return direct;

  // Older launchers used a relative path. Only this checkout can serve the one-time file.
  const name=`game-service-probe-${randomUUID()}.json`,file=path.join(root,'game',name);
  const value=randomUUID();
  await writeFile(file,JSON.stringify(value),{flag:'wx',mode:0o600});
  try{
    const matches=await Promise.all(listeners.map(async service=>{
      if(runsFromHere(service.command))return true;
      try{
        const response=await fetch(`http://${address}:${service.port}/game/${name}`,{signal:AbortSignal.timeout(1000)});
        return response.ok&&await response.json()===value;
      }catch{return false;}
    }));
    return listeners.find((_,index)=>matches[index])??null;
  }finally{await unlink(file);}
}

function portIsOpen(port){
  return new Promise(resolve=>{
    const socket=connect(port,address);
    const done=open=>{socket.destroy();resolve(open);};
    socket.once('connect',()=>done(true));
    socket.once('error',()=>done(false));
    socket.setTimeout(250,()=>done(true));
  });
}

async function stopService(service){
  try{process.kill(service.pid,'SIGTERM');}
  catch(error){if(error.code!=='ESRCH')throw error;}
  const deadline=Date.now()+5000;
  while(await portIsOpen(service.port)){
    if(Date.now()>=deadline)throw Error(`端口 ${service.port} 尚未释放，请稍后重试`);
    await delay(100);
  }
}

async function acquireLock(){
  const token=`${process.pid}:${randomUUID()}`,deadline=Date.now()+10000;
  const readLock=()=>readFile(lockFile,'utf8').catch(error=>{if(error.code!=='ENOENT')throw error;});
  const unlock=async owner=>{
    if(await readLock()===owner)await unlink(lockFile).catch(error=>{if(error.code!=='ENOENT')throw error;});
  };
  while(true){
    try{
      await writeFile(lockFile,token,{flag:'wx',mode:0o600});
      return ()=>unlock(token);
    }catch(error){if(error.code!=='EEXIST')throw error;}
    const owner=await readLock();
    if(owner===undefined)continue;
    const pid=Number(owner.split(':')[0]);
    if(Number.isInteger(pid)&&pid>0){
      try{process.kill(pid,0);}
      catch(error){if(error.code==='ESRCH'){await unlock(owner);continue;}}
    }else{
      const info=await stat(lockFile).catch(error=>{if(error.code!=='ENOENT')throw error;});
      if(info&&Date.now()-info.mtimeMs>5000){await unlock(owner);continue;}
    }
    if(Date.now()>=deadline)throw Error('另一个启动或停止命令仍在执行，请稍后重试');
    await delay(100);
  }
}

async function main(){
  const {action,port,open,help}=parseArgs(process.argv.slice(2));
  if(help){
    console.log(action==='start'?'bash ./start.sh [--port 端口] [--no-open]':'bash ./stop.sh [--port 端口]');
    return;
  }
  const unlock=await acquireLock();
  try{
    const service=await findService(port);
    if(service){
      console.log(`${action==='start'?'正在重启':'正在停止'} ${address}:${service.port}`);
      await stopService(service);
    }
    if(action==='stop'){
      console.log(service?'游戏服务已停止':'当前没有匹配的游戏服务在运行');
      return;
    }
    const target=port??service?.port;
    process.argv=[process.execPath,path.join(root,'tools','serve_game.mjs'),
      ...(target?['--port',String(target)]:[]),...(open?['--open']:[])];
    const {ready}=await import('./serve_game.mjs');
    await ready;
  }finally{
    await unlock();
  }
}

main().catch(error=>{console.error(`游戏服务管理失败：${error.message}`);process.exitCode=1;});
