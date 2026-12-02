import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {Rooms} from '../game/rooms.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),args=process.argv.slice(2),port=Number(args[args.indexOf('--port')+1])||5666,rooms=new Rooms();
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml'};
let listenPort=port,attempts=0;const server=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://127.0.0.1');res.setHeader('Cache-Control','no-store');const json=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
 try{if(url.pathname.startsWith('/api/')){const origin=req.headers.origin;if(origin&&new URL(origin).host!==req.headers.host)return json(403,{error:'跨来源请求已拒绝'});if(req.method==='POST'&&!req.headers['content-type']?.includes('application/json'))return json(415,{error:'需要JSON请求'});let body={};if(req.method==='POST'){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096)return json(413,{error:'请求过大'});}body=JSON.parse(raw||'{}');}
  if(url.pathname==='/api/health')return json(200,{duelServer:true});
  if(req.method==='POST'&&url.pathname==='/api/rooms')return json(200,rooms.create());
  const match=url.pathname.match(/^\/api\/rooms\/([A-F0-9]{6})(?:\/(join|action|leave))?$/);if(!match)return json(404,{error:'接口不存在'});const [,code,op]=match;
  if(req.method==='POST'&&op==='join')return json(200,rooms.join(code));const token=(req.headers.authorization||'').replace(/^Bearer /,'');
  if(req.method==='POST'&&op==='leave')return json(200,rooms.leave(code,token));
  if(req.method==='POST'&&op==='action')return json(200,rooms.action(code,token,body.action,body.after));if(req.method==='GET'&&!op){const {r,seat}=rooms.member(code,token);return json(200,rooms.state(r,seat,Number(url.searchParams.get('after'))||0));}return json(405,{error:'方法不支持'});
 }
 let name=decodeURIComponent(url.pathname);if(name==='/')name='/index.html';const safe=name==='/index.html'||name.startsWith('/game/')||name.startsWith('/design/plants/vendor/three/');if(!safe||name.split('/').includes('..')||name.includes('\\')){res.writeHead(404);res.end();return;}const file=path.resolve(root,'.'+name);if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}const stat=fs.statSync(file);if(!stat.isFile())throw Error('文件不存在');res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Content-Length':stat.size});if(req.method==='HEAD')res.end();else fs.createReadStream(file).pipe(res);
 }catch(error){if(!res.headersSent)json(req.url.startsWith('/api/')?400:404,{error:error.message});else res.end();}
});
let previous=performance.now(),accumulator=0;const timer=setInterval(()=>{const now=performance.now();accumulator+=(now-previous)/1000;previous=now;while(accumulator>=1/30){rooms.tick(1/30);accumulator-=1/30;}},1000/30);timer.unref();
export const ready=new Promise(resolve=>{
 server.on('error',e=>{
  if(e.code==='EADDRINUSE'&&!args.includes('--port')&&attempts++<8){listenPort++;server.listen(listenPort,'127.0.0.1');return;}
  console.error('端口无法启动：'+e.message+'；可用 --port 5768 指定独立端口。');
  process.exitCode=1;clearInterval(timer);resolve();
 });
 server.on('listening',()=>{
  const url=`http://127.0.0.1:${server.address().port}/`;
  console.log('异变花园对战服务：'+url+'（Ctrl+C停止）');resolve();
  if(args.includes('--open')){
   const opener=spawn(process.platform==='darwin'?'open':process.platform==='win32'?'explorer':'xdg-open',[url],{stdio:'ignore'});
   opener.on('error',()=>console.log('请在浏览器中打开 '+url));
  }
 });
});
server.listen(port,'127.0.0.1');
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{clearInterval(timer);server.close(()=>process.exit(0));});
