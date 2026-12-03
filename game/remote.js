import {Duel} from './duel.js';

export class Remote{
 constructor(onState,onError){
  this.onState=onState;this.onError=onError;this.seq=0;this.revision=-1;this.closed=false;
 }
 async json(url,body,{keepalive=false}={}){
  const res=await fetch(url,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),
   ...(this.token?{Authorization:'Bearer '+this.token}:{})},...(body?{body:JSON.stringify(body)}:{}),keepalive});
  const data=await res.json();
  if(!res.ok)throw Object.assign(Error(data.error||'对战服务未响应'),{status:res.status});
  return data;
 }
 accept(state){
  if(this.closed||state.revision<this.revision)return;
  const previous=this.seq;
  this.revision=state.revision;this.seq=Math.max(previous,state.seq??0);this.team=state.playerTeam;
  const b=Object.assign(new Duel({ai:false,starter:false,autoChess:Boolean(state.autoChess)}),state);
  b.events=[];
  const events=(state.events??[]).filter(e=>(e.seq??state.seq)>previous&&state.time-e.at<=.6);
  this.onState(b,events);
 }
 async connect(mode,code){
  const data=await this.json(mode==='create'?'/api/rooms':`/api/rooms/${code}/join`,{});
  Object.assign(this,{code:data.code,token:data.token});
  if(this.closed){this.leave();return false;}
  sessionStorage.setItem('gardenRoom',JSON.stringify({code:this.code,token:this.token}));
  this.accept(data.state);this.poll();return true;
 }
 async restore(){
  try{
   const session=JSON.parse(sessionStorage.getItem('gardenRoom')||'null');
   if(!session)return false;
   Object.assign(this,{code:session.code,token:session.token});
   const state=await this.json(`/api/rooms/${this.code}?after=0`);
   state.events=[];this.accept(state);this.poll();return true;
  }catch{sessionStorage.removeItem('gardenRoom');return false;}
 }
 async action(action){
  const data=await this.json(`/api/rooms/${this.code}/action`,{action,after:this.seq});
  this.accept(data.state);return data.result;
 }
 async poll(){
  if(this.closed)return;
  try{
   const state=await this.json(`/api/rooms/${this.code}?after=${this.seq}`);
   if(this.closed)return;
   this.accept(state);this.failures=0;
   if(state.phase==='finished')return;
  }catch(error){
   if(this.closed)return;
   if(error.status===404||error.message==='房间不存在'||error.message==='房间凭证无效'){
    this.close();
    this.onError('房间已关闭，请重新加入或创建房间。',true);
    return;
   }
   this.failures=(this.failures||0)+1;
   if(this.failures===3)this.onError('连接中断，正在重连；服务端对战继续计时。');
  }
  if(!this.closed)this.timer=setTimeout(()=>this.poll(),100);
 }
 leave(){
  if(this.code&&this.token)this.json(`/api/rooms/${this.code}/leave`,{},{keepalive:true}).catch(()=>{});
 }
 close({leave=false}={}){
  if(this.closed)return;
  this.closed=true;clearTimeout(this.timer);sessionStorage.removeItem('gardenRoom');
  if(leave)this.leave();
 }
}
