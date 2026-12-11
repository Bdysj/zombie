import {randomBytes,randomInt} from 'node:crypto';
import {Duel} from './duel.js';
import {ARCHETYPE_DECKS} from './card-clash.js';

const opposite=team=>team==='plants'?'zombies':'plants';
const makeToken=()=>randomBytes(24).toString('hex');
const SIDES=['plants','zombies','random'];

function deckNameFor(team,pref){
 if(!pref)return ARCHETYPE_DECKS[team]?.[0]?.name??'推荐卡组';
 if(pref.deckId==='custom')return '自定义 12 卡组';
 return ARCHETYPE_DECKS[team]?.find(d=>d.id===pref.deckId)?.name??'推荐卡组';
}

// Resolve seat sides: honour distinct explicit picks, otherwise draw.
export function resolveSides(hostSide,guestSide,draw=()=>randomInt(2)){
 const h=SIDES.includes(hostSide)?hostSide:'random',g=SIDES.includes(guestSide)?guestSide:'random';
 if(h!=='random'&&g!=='random'&&h!==g)return {host:h,guest:g};
 if(h!=='random'&&g==='random')return {host:h,guest:opposite(h)};
 if(g!=='random'&&h==='random')return {host:opposite(g),guest:g};
 const host=draw()===0?'plants':'zombies';
 return {host,guest:opposite(host)};
}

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
  const r={code,battle:null,seats:{host:{token,team:null,side:'random',decks:{}}},history:[],seq:0,revision:0,touched:Date.now()};
  this.rooms.set(code,r);
  return {code,token,state:this.state(r,'host')};
 }
 join(code){
  this.collect();
  const r=this.rooms.get(code);
  if(!r)throw Error('房间不存在或已过期');
  if(r.seats.guest||r.battle)throw Error('房间已有两名玩家或已开局');
  const token=makeToken();
  r.seats.guest={token,team:null,side:'random',decks:{}};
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
   if(r.battle&&['prep','combat','settlement','mulligan','overtime'].includes(r.battle.phase)){r.battle.step(dt);r.revision++;}
   this.flush(r);
  }
  this.collect();
 }
 seatsInfo(r){
  const info={};
  for(const [key,seat] of Object.entries(r.seats)){
   const team=seat.team??(seat.side==='random'?null:seat.side);
   info[key]={side:seat.side,team:seat.team,deckName:team?deckNameFor(team,seat.decks[team]):null};
  }
  return info;
 }
 state(r,seat,after=0){
  const team=r.seats[seat]?.team??null;
  const room={mode:r.mode??'autochess',code:r.code,joined:Object.keys(r.seats).length,host:seat==='host',seats:this.seatsInfo(r),rematch:{...(r.rematch??{})}};
  this.flush(r);
  const snapshot=r.battle?r.battle.snapshot(team):r.mode==='clash'?{phase:'waiting',playerTeam:null,aiTeam:null,
   fullBoard:true,cardClash:true,autoChess:false,scores:{plants:0,zombies:0},crowns:{plants:0,zombies:0}}:{phase:'waiting',playerTeam:null,aiTeam:null,
   fullBoard:true,autoChess:true,shops:{},economy:{},levels:{},scores:{plants:0,zombies:0},round:1,maxRounds:6};
  return {...snapshot,revision:r.revision,room,events:r.history.filter(e=>e.seq>after),seq:r.seq};
 }
 start(r,seat){
  if(seat!=='host')return {ok:false,message:'由房主开始对战'};
  if(!r.seats.guest)return {ok:false,message:'等另一名玩家加入后再开始'};
  if(r.battle&&r.battle.phase!=='finished')return {ok:false,message:'对战已经开始'};
  if(r.mode!=='clash'){
   if(r.battle)return {ok:false,message:'对战已经开始'};
   const team=this.drawSide()===0?'plants':'zombies';
   r.seats.host.team=team;r.seats.guest.team=opposite(team);
   r.battle=new Duel({team,ai:false,starter:false,fullBoard:true,autoChess:true,seed:randomBytes(4).readUInt32LE()});
   return {ok:true};
  }
  const sides=resolveSides(r.seats.host.side,r.seats.guest.side,this.drawSide);
  r.seats.host.team=sides.host;r.seats.guest.team=sides.guest;
  const decks={};
  for(const key of ['host','guest']){
   const s=r.seats[key],pref=s.decks[s.team];
   decks[s.team]=pref?(pref.deckId==='custom'&&Array.isArray(pref.cards)?{deckId:'custom',customCards:pref.cards}:pref.deckId):undefined;
  }
  r.history=[];r.seq=0;r.rematch={};
  r.battle=new Duel({team:sides.host,ai:false,starter:false,cardClash:true,decks,seed:randomBytes(4).readUInt32LE()});
  return {ok:true};
 }
 action(code,token,action,after=0){
  const {r,seat}=this.member(code,token),s=r.seats[seat],team=s.team,b=r.battle;
  let result;
  const type=action?.type;
  if(type==='start'){
   if(action.mode==='clash'&&!r.battle)r.mode='clash';
   result=this.start(r,seat);
  }else if(type==='setMode'){
   if(r.battle&&r.battle.phase!=='finished')result={ok:false,message:'开局后不能切换模式'};
   else{r.mode=action.mode==='clash'?'clash':'autochess';r.revision++;result={ok:true,mode:r.mode};}
  }
  else if(type==='chooseSide'){
   if(b&&b.phase!=='finished')result={ok:false,message:'开局后不能更换阵营'};
   else{s.side=SIDES.includes(action.side)?action.side:'random';result={ok:true};}
  }else if(type==='selectDeck'&&(!b||b.phase==='finished')){
   const faction=['plants','zombies'].includes(action.faction)?action.faction:null;
   if(!faction)result={ok:false,message:'阵营无效'};
   else{
    const cards=Array.isArray(action.customCards)?action.customCards.filter(x=>typeof x==='string').slice(0,12):undefined;
    s.decks[faction]={deckId:String(action.deckId||''),cards};
    result={ok:true};
   }
  }else if(type==='rematch'){
   if(!b||b.phase!=='finished')result={ok:false,message:'对局尚未结束'};
   else{
    r.rematch={...(r.rematch??{}),[seat]:true};
    if(r.rematch.host&&r.rematch.guest&&r.seats.guest){
     // swap sides for fairness on rematch
     for(const k of ['host','guest'])r.seats[k].side=opposite(r.seats[k].team);
     r.battle=null;result=this.start(r,'host');
    }else result={ok:true,waiting:true};
   }
  }
  else if(!b)result={ok:false,message:'开始对战并分配阵营后才能操作'};
  else switch(type){
   case 'playCard':result=b.playCard(team,action.handIndex??action.index,Number(action.x),Number(action.z));break;
   case 'mulliganCard':result=b.mulliganCard(team,action.handIndex??action.index);break;
   case 'confirmMulligan':result=b.confirmMulligan(team);break;
   case 'castOverdrive':result=b.castOverdrive(team);break;
   case 'emote':result=b.sendEmote(team,action.emoteId??action.id);break;
   case 'selectDeck':result=b.selectDeck(team,action.deckId,action.customCards);break;
   case 'castCob':result=b.castCob(team,action);break;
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
   case 'enchant':result=b.enchant(team,action.id,action.abilityId);break;
   case 'surrender':
    if(b.phase==='finished')result={ok:false,message:'对局已结束'};
    else{b.finish(opposite(team),`${team==='plants'?'植物':'僵尸'}方认输`);result={ok:true};}
    break;
   default:throw Error('不支持的房间操作');
  }
  r.revision++;
  return {result:r.mode==='clash'?sanitize(result):result,state:this.state(r,seat,after)};
 }
}

function sanitize(result){
 if(!result||typeof result!=='object')return result;
 const {ok,message,id,mode,star,combo,counter,refund,marked,redrawn,waiting,x,z,ready}=result;
 return {ok,message,id,mode,star,combo,counter,refund,marked,redrawn,waiting,x,z,ready};
}
