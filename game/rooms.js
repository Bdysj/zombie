import {randomBytes} from 'node:crypto';
import {Duel} from './duel.js';
export class Rooms{
 constructor(){this.rooms=new Map();}
 collect(){for(const [id,r] of this.rooms)if(Date.now()-r.touched>30*60*1000)this.rooms.delete(id);}
 create(team){this.collect();if(!['plants','zombies'].includes(team))throw Error('阵营无效');if(this.rooms.size>=8)throw Error('当前房间已满，请稍后再试');let code;do{code=randomBytes(3).toString('hex').toUpperCase();}while(this.rooms.has(code));const token=randomBytes(24).toString('hex'),battle=new Duel({team,ai:false,seed:randomBytes(4).readUInt32LE()});const r={code,battle,seats:{[team]:token},ready:{},history:[],seq:0,revision:0,touched:Date.now(),last:Date.now()};this.rooms.set(code,r);return {code,token,team,state:this.state(r,team,0)};}
 join(code){const r=this.rooms.get(code);if(!r)throw Error('房间不存在或已过期');const team=['plants','zombies'].find(t=>!r.seats[t]);if(!team)throw Error('房间已有两名玩家');const token=randomBytes(24).toString('hex');r.seats[team]=token;r.revision++;r.touched=Date.now();return {code,token,team,state:this.state(r,team,0)};}
 member(code,token){const r=this.rooms.get(code);if(!r)throw Error('房间不存在');const team=Object.keys(r.seats).find(t=>r.seats[t]===token);if(!team)throw Error('房间凭证无效');r.touched=Date.now();return {r,team};}
 flush(r){for(const e of r.battle.drain())r.history.push({...e,seq:++r.seq});r.history=r.history.slice(-800);}
 tick(dt){for(const r of this.rooms.values()){if(r.battle.phase!=='finished'){r.battle.step(dt);r.revision++;}this.flush(r);}this.collect();}
 state(r,team,after=0){this.flush(r);return {...r.battle.snapshot(team),revision:r.revision,room:{code:r.code,joined:Object.keys(r.seats).length,ready:r.ready},events:r.history.filter(e=>e.seq>after),seq:r.seq};}
 action(code,token,action,after=0){const {r,team}=this.member(code,token),b=r.battle;let result;
 switch(action.type){case 'ready':r.ready[team]=true;if(Object.keys(r.seats).length===2&&r.ready.plants&&r.ready.zombies)b.start();result={ok:true};break;case 'place':result=b.place(team,action.index,action.lane,action.col);break;case 'refresh':result=b.refresh(team);break;case 'upgradeLevel':result=b.upgradeLevel(team);break;case 'move':result=b.move(team,action.id,action.lane,action.col);break;case 'castCob':result=b.castCob(team,action);break;case 'enchant':result=b.enchant(team,action.id,action.abilityId);break;default:throw Error('不支持的房间操作');}r.revision++;return {result,state:this.state(r,team,after)};
 }
}
