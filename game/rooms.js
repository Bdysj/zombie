import {randomBytes,randomInt} from 'node:crypto';
import {Duel} from './duel.js';

const opposite=team=>team==='plants'?'zombies':'plants';
const makeToken=()=>randomBytes(24).toString('hex');

export class Rooms{
 constructor(drawSide=()=>randomInt(2)){this.rooms=new Map();this.drawSide=drawSide;}
 collect(){
  for(const [code,room] of this.rooms)if(Date.now()-room.touched>30*60*1000)this.rooms.delete(code);
 }
 create(){
  this.collect();
  if(this.rooms.size>=8)throw Error('当前房间已满，请稍后再试');
  let code;
  do{code=randomBytes(3).toString('hex').toUpperCase();}while(this.rooms.has(code));
  const token=makeToken();
  const r={code,battle:null,seats:{host:{token,team:null}},history:[],seq:0,revision:0,touched:Date.now()};
  this.rooms.set(code,r);
  return {code,token,state:this.state(r,'host')};
 }
 join(code){
  this.collect();
  const r=this.rooms.get(code);
  if(!r)throw Error('房间不存在或已过期');
  if(r.seats.guest||r.battle)throw Error('房间已有两名玩家或已开局');
  const token=makeToken();
  r.seats.guest={token,team:null};
  r.revision++;r.touched=Date.now();
  return {code,token,state:this.state(r,'guest')};
 }
 member(code,token){
  const r=this.rooms.get(code);
  if(!r)throw Error('房间不存在');
  const seat=Object.keys(r.seats).find(key=>r.seats[key].token===token);
  if(!seat)throw Error('房间凭证无效');
  r.touched=Date.now();
  return {r,seat};
 }
 leave(code,token){
  const {r,seat}=this.member(code,token);
  if(!r.battle&&seat==='guest'){
   delete r.seats.guest;r.revision++;
  }else if(!r.battle){
   this.rooms.delete(code);
  }else{
   if(r.battle.phase!=='finished')r.battle.finish(opposite(r.seats[seat].team),'对手已离开房间');
   delete r.seats[seat];r.revision++;
   if(!Object.keys(r.seats).length)this.rooms.delete(code);
  }
  return {ok:true};
 }
 flush(r){
  if(!r.battle)return;
  for(const e of r.battle.drain())r.history.push({...e,seq:++r.seq});
  if(r.history.length>800)r.history=r.history.slice(-800);
 }
 tick(dt){
  for(const r of this.rooms.values()){
   if(r.battle&&['prep','combat','settlement'].includes(r.battle.phase)){r.battle.step(dt);r.revision++;}
   this.flush(r);
  }
  this.collect();
 }
 state(r,seat,after=0){
  const team=r.seats[seat]?.team??null;
  const room={code:r.code,joined:Object.keys(r.seats).length,host:seat==='host'};
  this.flush(r);
  const snapshot=r.battle?r.battle.snapshot(team):{phase:'waiting',playerTeam:null,aiTeam:null,
   fullBoard:true,autoChess:true,shops:{},economy:{},levels:{},scores:{plants:0,zombies:0},round:1,maxRounds:6};
  return {...snapshot,revision:r.revision,room,events:r.history.filter(e=>e.seq>after),seq:r.seq};
 }
 start(r,seat){
  if(seat!=='host')return {ok:false,message:'由房主开始对战'};
  if(!r.seats.guest)return {ok:false,message:'等另一名玩家加入后再开始'};
  if(r.battle)return {ok:false,message:'对战已经开始'};
  const team=this.drawSide()===0?'plants':'zombies';
  r.seats.host.team=team;r.seats.guest.team=opposite(team);
  r.battle=new Duel({team,ai:false,starter:false,fullBoard:true,autoChess:true,seed:randomBytes(4).readUInt32LE()});
  return {ok:true};
 }
 action(code,token,action,after=0){
  const {r,seat}=this.member(code,token),team=r.seats[seat].team,b=r.battle;
  let result;
  if(action?.type==='start')result=this.start(r,seat);
  else if(!b)result={ok:false,message:'开始对战并分配阵营后才能操作'};
  else switch(action?.type){
   case 'place':result=b.place(team,action.index,action.lane,action.col);break;
   case 'placeAt':result=b.placeAt(team,action.index,action.x,action.z);break;
   case 'refresh':result=b.refresh(team);break;
   case 'upgradeLevel':result=b.upgradeLevel(team);break;
   case 'move':result=b.move(team,action.id,action.lane,action.col);break;
   case 'moveAt':result=b.moveAt(team,action.id,action.x,action.z);break;
   case 'buyBench':result=b.buyToBench(team,action.index);break;
   case 'deployBench':result=b.deployFromBench(team,action.benchIndex,action.x,action.z);break;
   case 'recallBench':result=b.recallToBench(team,action.id);break;
   case 'sellUnit':result=b.sellUnit(team,action.id);break;
   case 'sellBench':result=b.sellBench(team,action.benchIndex);break;
   case 'ascendUnit':result=b.ascendUnit(team,action.id);break;
   case 'ascendBench':result=b.ascendBench(team,action.benchIndex);break;
   case 'ready':result=b.setReady(team,action.ready??true);break;
   case 'shovel':result=b.shovel(team,action.id,action.slot);break;
   case 'castCob':result=b.castCob(team,action);break;
   case 'enchant':result=b.enchant(team,action.id,action.abilityId);break;
   default:throw Error('不支持的房间操作');
  }
  r.revision++;
  return {result,state:this.state(r,seat,after)};
 }
}
