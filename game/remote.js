import {Duel} from './duel.js';
export class Remote{
 constructor(onState,onError){this.onState=onState;this.onError=onError;this.seq=0;this.revision=-1;this.closed=false;}
 async json(url,body){const res=await fetch(url,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(this.token?{Authorization:'Bearer '+this.token}:{})},...(body?{body:JSON.stringify(body)}:{})});const data=await res.json();if(!res.ok)throw Error(data.error||'对战服务未响应');return data;}
 accept(state){if(state.revision<this.revision)return;this.revision=state.revision;const b=Object.assign(new Duel({ai:false,starter:false}),state);b.events=[];this.seq=state.seq;this.onState(b,(state.events||[]).filter(e=>state.time-e.at<=.6));}
 async connect(mode,team,code){const data=await this.json(mode==='create'?'/api/rooms':`/api/rooms/${code}/join`,mode==='create'?{team}:{});Object.assign(this,{code:data.code,team:data.team,token:data.token});sessionStorage.setItem('gardenRoom',JSON.stringify({code:this.code,team:this.team,token:this.token}));this.accept(data.state);this.poll();return data;}
 async restore(){const s=JSON.parse(sessionStorage.getItem('gardenRoom')||'null');if(!s)return false;Object.assign(this,s);try{const state=await this.json(`/api/rooms/${this.code}?after=0`);state.events=[];this.accept(state);this.poll();return true;}catch{sessionStorage.removeItem('gardenRoom');return false;}}
 async action(action){const data=await this.json(`/api/rooms/${this.code}/action`,{action,after:this.seq});this.accept(data.state);return data.result;}
 async poll(){if(this.closed)return;try{const data=await this.json(`/api/rooms/${this.code}?after=${this.seq}`);if(!this.closed)this.accept(data);this.failures=0;}catch(e){this.failures=(this.failures||0)+1;if(this.failures===3)this.onError('连接中断，正在重连；服务端对战继续计时。');}if(!this.closed)this.timer=setTimeout(()=>this.poll(),100);}
 close(){this.closed=true;clearTimeout(this.timer);sessionStorage.removeItem('gardenRoom');}
}
