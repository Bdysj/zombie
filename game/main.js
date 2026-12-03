import {PLANT_SLOTS,plantSlot,plantLayerLabel} from './plant-layers.js';
import {spriteSilhouetteBounds} from './freeze-vfx.js';
import {Duel,ZOMBIES,MATCH} from './duel.js';
import {GardenRenderer} from './world.js';
import {Library} from './library.js';
import {CardView} from './card-view.js';
let cardView;
import {Remote} from './remote.js';
import {PLANTS,RULES,cellX,laneZ} from './config.js';
import {nextLevelCost,shopOdds,autochessNextLevelCost,autochessPopCap,autochessShopOdds} from './shop-rules.js';
import {AUTOCHESS,autoAttackRange,autoUnitAt,laneToZ,roundPoints,sellPriceFor,teamPopCap,teamPopCount,unitBodyRadius} from './autochess.js';
import {ARENA_FLOOR} from './arena-layout.js';
import {columnAt,coversCell,footprintRadius} from './board-occupancy.js';
import {Vector3} from './three.js';
import {newspaperDarkness} from './newspaper-zombie-skill.js';
import {createSkillTrial} from './balance-preview.js';
import {COB,cobReadiness} from './cob-skill.js';

const $=id=>document.getElementById(id);
let hasChosenTeam=false;
let battle=new Duel({autoChess:true,starter:false,fullBoard:true});
let world,library,remote=null,saved=null,paused=true,selectedCard=-1,selectedBench=-1,selectedUnit=null,drag=null;
let raf=0,last=0,acc=0,busy=false,shown=false,extraEvents=[];
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let dragContext=0,ignoredPointerUp=null,cardGhost=null;
let cobAim=null;

function setCobAim(id){
 cobAim=id;
 $('arena').classList.toggle('cob-aiming',id!==null);
 world?.cob.preview(null,0);
 world?.hoverCell(null);
}
function aimPoint(clientX,clientY){
 const u=battle.units.find(u=>u.id===cobAim&&u.team===battle.playerTeam);
 const cell=world.pickCob(clientX,clientY);
 world.cob.preview(cell,u?.star??1);
 return cell;
}
function clickCob(unit){
 if(unit?.abilityId!==COB||unit.team!==battle.playerTeam||battle.phase!=='combat')return false;
 const problem=cobReadiness(battle,unit);
 selectedUnit=unit.id;selectedCard=-1;selectedBench=-1;
 setCobAim(problem?null:unit.id);
 if(problem)toast(problem);
 ui();frameSoon();
 return true;
}
async function aimClick(current,event){
 if(cobAim!==current.aim)return;
 if(current.unit&&clickCob(battle.units.find(u=>u.id===current.unit)))return;
 const destination=aimPoint(event.clientX,event.clientY);
 if(destination&&(await act({type:'castCob',id:current.aim,...destination}))?.ok)setCobAim(null);
}
function toast(t){
 $('toast').textContent=t;
 $('toast').classList.add('show');
 clearTimeout(toast.timer);
 toast.timer=setTimeout(()=>$('toast').classList.remove('show'),2600);
}
function banner(t){
 const el=$('wave-banner');
 if(!el)return;
 el.textContent=t;
 el.classList.add('show');
 clearTimeout(banner.timer);
 banner.timer=setTimeout(()=>el.classList.remove('show'),2200);
}
function frameSoon(){if(!raf&&!document.hidden)raf=requestAnimationFrame(frame);}
function setPause(v){if(remote&&!battle.training)return;paused=v;last=performance.now();frameSoon();ui();}

function events(es){
 for(const e of es){
  if(e.type==='rush')toast('最后2分钟 · 封场清场，不能再上场');
  if(e.type==='merge')toast('升星 · '+e.star+'星');
  if(e.type==='ascendFiveStar')banner('定向升星 · 5★觉醒!');
  if(e.type==='roundPrepStart'){
   const ov=e.overtime?'加赛':'第 '+e.round+' 轮';
   banner(`${ov}备战 · +${e.gold}金币${e.round===AUTOCHESS.ascensionRound?' · 定向升五星开放':''}`);
  }
  if(e.type==='roundCombatStart'){
   banner(`第 ${e.round} 轮开战 · 胜者 +${e.points} 分`);
  }
  if(e.type==='roundEnd'){
   const who=e.winner==='draw'?'本轮平局':(e.winner==='plants'?'植物':'僵尸')+`获胜 (+${e.points}分)`;
   banner(`第 ${e.round} 轮结束 · ${who}`);
   toast(`${who}（${e.reason} · 植物 ${e.pRatio}% vs 僵尸 ${e.zRatio}%）`);
  }
 }
 if(battle.phase==='finished'&&!shown){
  shown=true;clearDrag();
  const w=battle.winner;
  $('result-title').textContent=w==='draw'?'双方平局':w===battle.playerTeam?'你的阵容获胜！':'对方阵容获胜。';
  $('result-detail').textContent=battle.autoChess
   ?`${battle.resultReason}。最终比分：植物 ${battle.scores?.plants??0} : ${battle.scores?.zombies??0} 僵尸。`
   :`${battle.resultReason}。植物剩余生命 ${Math.ceil(battle.totalHp('plants'))}，僵尸剩余生命 ${Math.ceil(battle.totalHp('zombies'))}。`;
  $('result').showModal();
 }
}

async function act(a){
 if(busy)return {ok:false};
 busy=true;
 const context=dragContext;
 try{
  let r;
  if(remote&&!battle.training)r=await remote.action(a);
  else{
   const t=battle.playerTeam;
   if(a.type==='start')r={ok:battle.start()};
   else if(a.type==='ready')r=battle.setReady(t,a.ready??true);
   else if(a.type==='place')r=battle.place(t,a.index,a.lane,a.col);
   else if(a.type==='placeAt')r=battle.placeAt(t,a.index,a.x,a.z);
   else if(a.type==='move')r=battle.move(t,a.id,a.lane,a.col);
   else if(a.type==='moveAt')r=battle.moveAt(t,a.id,a.x,a.z);
   else if(a.type==='buyBench')r=battle.buyToBench(t,a.index);
   else if(a.type==='deployBench')r=battle.deployFromBench(t,a.benchIndex,a.x,a.z);
   else if(a.type==='recallBench')r=battle.recallToBench(t,a.id);
   else if(a.type==='sellUnit')r=battle.sellUnit(t,a.id);
   else if(a.type==='sellBench')r=battle.sellBench(t,a.benchIndex);
   else if(a.type==='ascendUnit')r=battle.ascendUnit(t,a.id);
   else if(a.type==='ascendBench')r=battle.ascendBench(t,a.benchIndex);
   else if(a.type==='shovel')r=battle.shovel(t,a.id,a.slot);
   else if(a.type==='refresh')r=battle.refresh(t);
   else if(a.type==='upgradeLevel')r=battle.upgradeLevel(t);
   else if(a.type==='castCob')r=battle.castCob(t,a);
   else if(a.type==='enchant')r=battle.enchant(t,a.id,a.abilityId);
  }
  if(context!==dragContext)return {ok:false};
  if(r?.ok){
   if(a.type==='refresh')selectedCard=-1;
   if(a.type==='sellUnit'||a.type==='recallBench')selectedUnit=null;
   if(a.type==='sellBench'||a.type==='deployBench')selectedBench=-1;
  }else toast(r?.message||'暂时不能操作');
  ui();frameSoon();
  return r;
 }catch(e){
  toast(e.message);return {ok:false};
 }finally{busy=false;}
}

function stopRemote(){remote?.close({leave:true});remote=null;}
function resetBoard(next){
 clearDrag();setCobAim(null);saved=null;extraEvents=[];shown=false;selectedCard=-1;selectedBench=-1;selectedUnit=null;
 acc=0;last=performance.now();world.clear();battle=next;
}
function lobby(){
 clearDrag();if($('result').open)$('result').close();
 if(remote){
  stopRemote();resetBoard(new Duel({starter:false,ai:false,autoChess:true,fullBoard:true}));hasChosenTeam=false;
 }
 paused=true;library.render();if(!$('welcome').open)$('welcome').showModal();ui();frameSoon();
}
function single(){
 stopRemote();
 resetBoard(new Duel({team:$('team-select').value,autoChess:true,starter:false,fullBoard:true,ai:true}));
 hasChosenTeam=true;paused=false;
 $('welcome').close();library.render();ui();frameSoon();
 banner('第 1 轮备战 · 自由摆阵');
}
function roomClient(){
 return new Remote((next,ev)=>{
  hasChosenTeam=Boolean(next.playerTeam);
  if(battle.training&&saved)saved=next;
  else{battle=next;extraEvents.push(...ev);ui();frameSoon();}
 },(message,ended)=>{
  if(ended){lobby();$('lobby-feedback').textContent=message;}
  else toast(message);
 });
}
async function connect(mode){
 if(busy)return;
 busy=true;$('lobby-feedback').textContent='正在连接本机对战服务…';
 try{
  stopRemote();resetBoard(new Duel({starter:false,ai:false,autoChess:true,fullBoard:true}));hasChosenTeam=false;
  const client=remote=roomClient();
  if(!await client.connect(mode,$('room-code').value.trim().toUpperCase())||remote!==client)return;
  paused=false;$('welcome').close();library.render();ui();frameSoon();
 }catch(e){
  stopRemote();$('lobby-feedback').textContent='连接失败：'+e.message+'。双人模式请使用 npm start 启动对战服务。';
 }finally{busy=false;}
}
function enterTrial(opts,balance){
 clearDrag();if($('welcome').open)$('welcome').close();
 if(!battle.training)saved=battle;
 battle=createSkillTrial(opts,balance);
 world.clear();extraEvents=[];paused=false;selectedCard=-1;selectedBench=-1;selectedUnit=null;shown=false;acc=0;last=performance.now();
 ui();frameSoon();
}
function exitTrial(){
 if(!battle.training)return;
 clearDrag();battle=saved||new Duel({autoChess:true,starter:false,fullBoard:true});saved=null;
 world.clear();paused=false;selectedCard=-1;selectedBench=-1;selectedUnit=null;shown=false;last=performance.now();
 library.render();ui();frameSoon();
}
function choose(i){
 const card=battle.shops[battle.playerTeam]?.[i];
 if(cobAim!==null||busy||battle.training||!battle.canArrange()||!card)return;
 world.actors.ensureCatalogPack(card.unit);
 selectedCard=selectedCard===i?-1:i;selectedBench=-1;selectedUnit=null;ui();frameSoon();
}
function chooseBench(i){
 const item=battle.bench?.[battle.playerTeam]?.[i];
 if(cobAim!==null||busy||battle.training||!battle.canArrange()||!item)return;
 world.actors.ensureCatalogPack(item.unit);
 selectedBench=selectedBench===i?-1:i;selectedCard=-1;selectedUnit=null;ui();frameSoon();
}

function unitInCell(units,cell,event){
 const onTile=units.filter(u=>u.hp>0&&coversCell(u,cell));
 if(onTile.length<2)return onTile[0];
 const main=onTile.find(u=>plantSlot(u)==='main');
 const armor=onTile.find(u=>plantSlot(u)==='armor');
 const hit=event&&world.pickUnit(onTile,event.clientX,event.clientY,hit=>{
  const p=hit.object.worldToLocal(hit.point.clone()),box=spriteSilhouetteBounds(hit.object);
  if(box&&(p.x+.5<box.left||p.x+.5>box.right||p.y<box.bottom||p.y>box.top))return false;
  if(hit.object===world.actors.entries.get(armor?.id)?.sprite&&main)return Math.abs(p.x)>.23||p.y<.25;
  return true;
 });
 return event?.shiftKey&&armor?armor:hit||main||onTile[0];
}

function showAutoPlacement(point,{cardIndex=-1,benchIndex=-1,unitId=null}={}){
 const hint=$('layer-preview'),team=battle.playerTeam;
 if(!point||!battle.autoChess||battle.training){
  hint.hidden=true;world.setRangePreview(null);return;
 }
 if(cardIndex>=0){
  const card=battle.shops[team]?.[cardIndex];
  if(!card){hint.hidden=true;world.setRangePreview(null);return;}
  const res=battle.placementPreviewAt(team,cardIndex,point.x,point.z);
  const name=(team==='plants'?PLANTS:ZOMBIES)[card.unit].name;
  const r=res.radius??unitBodyRadius(card.unit),rng=res.range??autoAttackRange(card.unit);
  world.setRangePreview({x:res.x??point.x,z:res.z??point.z,bodyRadius:r,rangeRadius:rng,ok:res.ok,merge:Boolean(res.q)});
  hint.hidden=false;
  hint.textContent=res.ok
   ?`${card.star}★ ${name} · 射程 ${rng.toFixed(1)} · ${res.q?`合并升至 ${card.star+1}★`:'可部署'}`
   :res.message;
  cardGhost?.toggleAttribute('data-blocked',!res.ok);
  return;
 }
 if(benchIndex>=0){
  const item=battle.bench?.[team]?.[benchIndex];
  if(!item){hint.hidden=true;world.setRangePreview(null);return;}
  const name=(team==='plants'?PLANTS:ZOMBIES)[item.unit].name;
  const res=battle.benchPreviewAt(team,benchIndex,point.x,point.z);
  const r=res.radius??unitBodyRadius(item),rng=res.range??autoAttackRange(item);
  world.setRangePreview({x:res.x??point.x,z:res.z??point.z,bodyRadius:r,rangeRadius:rng,ok:res.ok,merge:Boolean(res.q)});
  hint.hidden=false;
  hint.textContent=res.ok?`备战席 ${item.star}★ ${name} · 射程 ${rng.toFixed(1)} · ${res.q?'可合并':'可部署'}`:res.message;
  cardGhost?.toggleAttribute('data-blocked',!res.ok);
  return;
 }
 if(unitId!=null){
  const u=battle.units.find(x=>x.id===unitId&&x.team===team&&x.hp>0);
  if(!u){hint.hidden=true;world.setRangePreview(null);return;}
  const res=battle.movePreviewAt(team,unitId,point.x,point.z);
  const name=(u.kind?PLANTS[u.kind]:ZOMBIES[u.type]).name;
  const r=res.radius??unitBodyRadius(u),rng=res.range??autoAttackRange(u);
  world.setRangePreview({x:res.x??point.x,z:res.z??point.z,bodyRadius:r,rangeRadius:rng,ok:res.ok,merge:Boolean(res.merge)});
  hint.hidden=false;
  hint.textContent=res.ok
   ?`${u.star}★ ${name} · 射程 ${rng.toFixed(1)} · ${res.merge?`合并升至 ${u.star+1}★`:res.swap?'交换站位':'移动至此'}`
   :res.message;
  return;
 }
 hint.hidden=true;world.setRangePreview(null);
}

function showPlacement(cell,index=selectedCard,point=null){
 if(battle.autoChess&&!battle.training){
  world.hoverCell(null);
  showAutoPlacement(point,{cardIndex:index,benchIndex:selectedBench});
  return;
 }
 const hint=$('layer-preview'),team=battle.playerTeam;
 if(!cell||index<0){hint.hidden=true;world.hoverCell(cell);return;}
 const card=battle.shops[team]?.[index];
 if(!card){hint.hidden=true;world.hoverCell(null);return;}
 const result=battle.placementPreview(team,index,cell.lane,cell.col);
 const slot=team==='plants'?plantLayerLabel({kind:card.unit}):'';
 const name=(team==='plants'?PLANTS:ZOMBIES)[card.unit].name;
 const action=result.q?`可升至 ${card.star+1} 星`:'可部署';
 hint.hidden=false;
 hint.textContent=result.ok?[`${card.star} 星${name}`,slot,action].filter(Boolean).join(' · '):result.message;
 cardGhost?.toggleAttribute('data-blocked',!result.ok);
 world.hoverCell(cell,result.ok?(slot==='底座'?0xe4ad74:slot==='辅助'?0xffe593:slot==='护甲'?0xefac7d:undefined):0xff8872);
}

function showPlantSlots(unit){
 const panel=$('plant-layer-picker'),shovel=$('shovel-plant'),team=battle.playerTeam,slot=plantSlot(unit);
 if(!slot||unit.team!==team||battle.training||unit.hp<=0||battle.autoChess){panel.hidden=true;shovel.hidden=true;return;}
 const stack=battle.plantSlots(Math.round(unit.lane),columnAt(unit.x),team);
 const key=Object.values(stack).map(u=>u?.id??0).join('-');
 if(panel.dataset.ids!==key){
  panel.dataset.ids=key;
  panel.replaceChildren(...Object.entries(stack).filter(([,u])=>u).map(([name,u])=>{
   const button=document.createElement('button');
   button.type='button';button.dataset.unit=u.id;button.textContent=PLANT_SLOTS[name];button.title=PLANTS[u.kind].name;
   return button;
  }));
 }
 for(const button of panel.children)button.setAttribute('aria-pressed',String(Number(button.dataset.unit)===unit.id));
 panel.hidden=Object.values(stack).filter(Boolean).length<2;
 shovel.hidden=!battle.canArrange();shovel.disabled=busy||!!unit.finaleLock;
 shovel.textContent='铲除'+PLANT_SLOTS[slot];
}

async function boardClick(point,cell,event){
 if(battle.autoChess&&!battle.training){
  if(!point)return;
  if(selectedCard>=0){
   const r=await act({type:'placeAt',index:selectedCard,x:point.x,z:point.z});
   if(r?.ok){selectedCard=-1;selectedUnit=r.id;}
   ui();return;
  }
  if(selectedBench>=0){
   const r=await act({type:'deployBench',benchIndex:selectedBench,x:point.x,z:point.z});
   if(r?.ok){selectedBench=-1;selectedUnit=r.id;}
   ui();return;
  }
  const visible=battle.units.filter(u=>u.hp>0&&(!battle.autoChess||battle.phase!=='prep'||u.team===battle.playerTeam));
  const picked=autoUnitAt(visible,point,{preferArmor:event.shiftKey})??
   (battle.phase!=='prep'?world.pickUnit(visible,event.clientX,event.clientY):null);
  if(picked){selectedUnit=picked.id;selectedCard=-1;selectedBench=-1;}
  else if(selectedUnit&&battle.canArrange()){
   const r=await act({type:'moveAt',id:selectedUnit,x:point.x,z:point.z});
   if(r?.ok)selectedUnit=r.id;
  }else{selectedUnit=null;}
  ui();frameSoon();
  return;
 }
 if(!cell)return;
 if(selectedCard>=0){
  const r=await act({type:'place',index:selectedCard,...cell});
  if(r.ok){selectedCard=-1;selectedUnit=r.id;}
  ui();return;
 }
 const u=unitInCell(battle.units,cell,event);
 if(u)selectedUnit=u.id;
 else if(selectedUnit){
  const selected=battle.units.find(unit=>unit.id===selectedUnit&&unit.hp>0&&unit.team===battle.playerTeam);
  if(selected?.skill?.kind===COB)return;
  await act({type:'move',id:selectedUnit,lane:cell.lane,col:cell.col});
  selectedUnit=null;
 }
 ui();frameSoon();
}

function portrait(key){
 const plant=PLANTS[key],custom=plant?.portrait??ZOMBIES[key]?.portrait;
 if(plant||custom)return `<img src="./game/assets/${custom??plant.clip+'.png'}" alt="">`;
 const clip=key==='charger'?'charger-walk':key==='shield'?'shield-walk':'normal-walk',m=world.actors.meta[clip],scale=60/m.height;
 return `<span class="zombie-portrait" aria-hidden="true" style="width:${m.width*scale}px;height:60px;background-image:url('./game/assets/${m.file}');background-repeat:no-repeat;background-size:${m.cols*m.cellWidth*scale}px ${m.rows*m.cellHeight*scale}px;background-position:${-m.padding*scale}px ${-m.padding*scale}px"></span>`;
}
function takeDrag(){
 const current=drag;drag=null;
 if(current?.button.hasPointerCapture(current.id))current.button.releasePointerCapture(current.id);
 $('arena').classList.remove('carrying-unit');
 return current;
}
function clearDrag(){
 dragContext++;
 const current=takeDrag();
 if(current)ignoredPointerUp=current.id;
 removeCardGhost();
 world?.unitDrag.clear();
 world?.setRangePreview(null);
 setCobAim(null);
 if(world)showPlacement(null);
}
function removeCardGhost(){cardGhost?.remove();cardGhost=null;}
function followCard(current,x,y){
 if(!cardGhost){
  const face=current.button.querySelector('img,.zombie-portrait');
  if(!face)return;
  cardGhost=document.createElement('div');
  cardGhost.className='drag-ghost deployment-preview';
  cardGhost.setAttribute('aria-hidden','true');
  cardGhost.append(face.cloneNode(true));
  document.body.append(cardGhost);
 }
 cardGhost.style.left=x+'px';
 cardGhost.style.top=y+'px';
}
function beginArenaGesture(event){
 if(event.button!==0||!event.isPrimary||drag||busy)return;
 const free=battle.autoChess&&!battle.training;
 const point=free?world.arenaPoint(event.clientX,event.clientY):world.boardPoint(event.clientX,event.clientY);
 const cell=free&&cobAim===null?null:world.pick(event.clientX,event.clientY);
 const owned=battle.units.filter(u=>u.hp>0&&u.team===battle.playerTeam&&!u.knockFlight&&!u.chargeHeldBy);
 const cannons=battle.phase==='combat'?owned.filter(u=>u.abilityId===COB):[];
 const cannon=world.pickCobUnit(cannons,event.clientX,event.clientY)??(cell&&cannons.find(u=>coversCell(u,cell)));
 const selectable=free&&battle.phase==='prep'?autoUnitAt(owned,point,{preferArmor:event.shiftKey}):
  (world.pickUnit(owned,event.clientX,event.clientY)??(cell&&unitInCell(owned,cell,event)));
 const unit=cobAim!==null?cannon:(selectedCard>=0||selectedBench>=0)?null:
  (selectable??cannon);
 const grip=unit&&cell&&footprintRadius(unit)&&coversCell(unit,cell);
 drag={unit:unit?.id,aim:cobAim,board:!unit,free,startCell:cell,startPoint:point,
  laneOffset:grip?Math.round(unit.lane)-cell.lane:0,colOffset:grip?columnAt(unit.x)-cell.col:0,
  x:event.clientX,y:event.clientY,id:event.pointerId,button:$('arena'),moved:false,context:dragContext};
 drag.button.setPointerCapture(drag.id);
 event.preventDefault();
}
function dragCell(current,clientX,clientY){
 const cell=world.pick(clientX,clientY);
 if(!cell||!current.unit)return cell;
 return {lane:cell.lane+current.laneOffset,col:cell.col+current.colOffset};
}
function trackDrag(event){
 const current=drag;
 if(!current||current.id!==event.pointerId)return;
 const {clientX,clientY}=event;
 const unit=current.unit?battle.units.find(u=>u.id===current.unit&&u.hp>0&&u.team===battle.playerTeam):null;
 if(!current.moved){
  if(Math.hypot(clientX-current.x,clientY-current.y)<=7)return;
  current.moved=true;
  if(current.aim!=null||current.board)return;
  if(unit&&battle.canArrange()&&!battle.arrangeLocked(unit)&&battle.canMove(unit)){
   const point=world.boardPoint(current.x,current.y,true);
   if(point){
    current.pose=world.unitDrag.begin(unit,point,current.free);
    current.button.classList.add('carrying-unit');
   }
  }
 }
 if(current.aim!=null||current.board)return;
 const pt=world.boardPoint(clientX,clientY,true);
 if(current.pose)world.unitDrag.follow(current.pose,pt);
 if(current.card!==undefined)followCard(current,clientX,clientY);
 if(battle.autoChess&&!battle.training){
  const livePt=world.arenaPoint(clientX,clientY);
  if(livePt){
   if(current.card!==undefined)showAutoPlacement(livePt,{cardIndex:current.card});
   else if(current.bench!==undefined)showAutoPlacement(livePt,{benchIndex:current.bench});
   else if(current.unit)showAutoPlacement(livePt,{unitId:current.unit});
  }else showAutoPlacement(null);
  frameSoon();
  return;
 }
 const cell=dragCell(current,clientX,clientY);
 if(cell&&cell.lane>=0&&cell.lane<RULES.lanes&&cell.col>=0&&cell.col<RULES.cols){
  if(current.card!==undefined)showPlacement(cell,current.card);
  else world.hoverCell(cell,current.unit&&(!unit||!battle.movePreview(battle.playerTeam,unit.id,cell.lane,cell.col).ok)?0xff8872:undefined);
 }else showPlacement(null);
 frameSoon();
}
async function endDrag(event,cancel=false){
 if(!drag||drag.id!==event.pointerId)return;
 if(!cancel)trackDrag(event);
 const current=takeDrag();
 showPlacement(null);
 world.setRangePreview(null);
 if(cancel){
  ignoredPointerUp=current.id;
  removeCardGhost();
  if(current.pose)world.unitDrag.land(current.pose);
 }else if(current.moved&&(current.pose||current.card!==undefined||current.bench!==undefined)){
  if(battle.autoChess&&!battle.training){
   const dropPoint=world.arenaPoint(event.clientX,event.clientY);
   let result=null;
   if(dropPoint){
    if(current.unit)result=await act({type:'moveAt',id:current.unit,x:dropPoint.x,z:dropPoint.z});
    else if(current.bench!==undefined)result=await act({type:'deployBench',benchIndex:current.bench,x:dropPoint.x,z:dropPoint.z});
    else result=await act({type:'placeAt',index:current.card,x:dropPoint.x,z:dropPoint.z});
   }
   if(current.context!==dragContext)return;
   removeCardGhost();
   if(result?.ok){selectedUnit=result.id;selectedCard=-1;selectedBench=-1;}
   if(dropPoint&&result?.ok&&(current.card!==undefined||current.bench!==undefined)){
    const u=battle.units.find(x=>x.id===result.id);
    if(u&&!u.rebirthLeft)world.unitDrag.deploy(u,dropPoint,true);
   }
   if(current.pose&&world.unitDrag.active===current.pose){
    if(result?.ok&&result.id!==current.unit)world.unitDrag.clear();
    else world.unitDrag.land(current.pose);
   }
  }else{
   const cell=dragCell(current,event.clientX,event.clientY);
   const dropPoint=cell&&current.card!==undefined?world.boardPoint(event.clientX,event.clientY):null;
   const result=cell&&await act(current.unit?{type:'move',id:current.unit,...cell}:{type:'place',index:current.card,...cell});
   if(current.context!==dragContext)return;
   removeCardGhost();
   if(result?.ok){selectedUnit=result.id;selectedCard=-1;}
   if(dropPoint&&result?.ok){
    const unit=battle.units.find(u=>u.id===result.id);
    if(unit&&!unit.rebirthLeft)world.unitDrag.deploy(unit,dropPoint);
   }
   if(current.pose&&world.unitDrag.active===current.pose){
    if(result?.ok&&result.id!==current.unit)world.unitDrag.clear();
    else world.unitDrag.land(current.pose);
   }
  }
 }else if(!current.moved){
  if(current.aim!=null)await aimClick(current,event);
  else if(current.unit){
   const unit=battle.units.find(u=>u.id===current.unit);
   if(unit&&!clickCob(unit)){selectedUnit=unit.id;selectedCard=-1;selectedBench=-1;}
  }else if(current.board){
   const pt=current.free?world.arenaPoint(event.clientX,event.clientY):world.boardPoint(event.clientX,event.clientY);
   const cell=current.free?null:world.pick(event.clientX,event.clientY);
   await boardClick(pt,cell,event);
  }else if(current.bench!==undefined)chooseBench(current.bench);
  else choose(current.card);
 }
 ui();frameSoon();
}

const cardNames={...PLANTS,...ZOMBIES};
function cards(odds,disabled){
 if(drag)return;
 cardView??=new CardView($('cards'),{portrait,onKeyboard:choose,onPointer(e,i,el){
  const card=battle.shops[battle.playerTeam]?.[i];
  if(e.button!==0||!e.isPrimary||drag||busy||cobAim!==null||el.disabled||!card)return;
  world.actors.ensureCatalogPack(card.unit);
  drag={card:i,x:e.clientX,y:e.clientY,id:e.pointerId,button:el,moved:false,context:dragContext};
  el.setPointerCapture(e.pointerId);e.preventDefault();
 }});
 cardView.update(battle.shops[battle.playerTeam],selectedCard,disabled,cardNames,odds);
}

function updateBench(team,locked){
 const row=$('bench-row');
 if(!battle.autoChess||battle.training||!team){row.hidden=true;return;}
 row.hidden=false;
 const bench=battle.bench?.[team]??[];
 $('bench-count').textContent=`${bench.length}/${AUTOCHESS.benchCap}`;
 const host=$('bench-slots');
 const sig=bench.map((b,i)=>`${i}:${b.id}:${b.unit}:${b.star}:${selectedBench===i}`).join('|')+'|'+locked;
 if(host.dataset.sig!==sig){
  host.dataset.sig=sig;
  host.replaceChildren(...Array.from({length:AUTOCHESS.benchCap},(_,i)=>{
   const item=bench[i];
   const btn=document.createElement('button');
   btn.type='button';
   btn.className='bench-slot'+(item?'':' empty')+(selectedBench===i?' selected':'');
   btn.disabled=locked||!item;
   if(item){
    const nm=cardNames[item.unit]?.name??item.unit;
    btn.innerHTML=`<span class="bench-stars">${'★'.repeat(item.star)}</span><span>${nm}</span>`;
    btn.onpointerdown=e=>{
     if(e.button!==0||!e.isPrimary||drag||busy||btn.disabled)return;
     world.actors.ensureCatalogPack(item.unit);
     drag={bench:i,x:e.clientX,y:e.clientY,id:e.pointerId,button:btn,moved:false,context:dragContext};
     btn.setPointerCapture(e.pointerId);e.preventDefault();
    };
    btn.onclick=e=>{if(e.detail===0)chooseBench(i);};
   }else{
    btn.textContent='空位';
   }
   return btn;
  }));
 }
 const u=battle.units.find(x=>x.id===selectedUnit&&x.team===team&&x.hp>0);
 const bItem=selectedBench>=0?bench[selectedBench]:null;
 $('buy-bench').hidden=locked||selectedCard<0;
 $('recall-unit').hidden=locked||!u;
 $('sell-unit').hidden=locked||(!u&&!bItem);
 if(u)$('sell-unit').textContent=`出售 (+◈${sellPriceFor(u.star)})`;
 else if(bItem)$('sell-unit').textContent=`出售 (+◈${sellPriceFor(bItem.star)})`;

 // Always-visible Round-5+ Targeted 5★ Ascension button
 const round=battle.round??1,used=Boolean(battle.ascensionUsed?.[team]);
 const unlocked=round>=AUTOCHESS.ascensionRound;
 const target4=(u?.star===4)||(bItem?.star===4);
 const canAscend=!locked&&unlocked&&!used&&target4&&(battle.economy[team]??0)>=AUTOCHESS.ascensionCost;
 const btn=$('ascend-five');
 $('ascend-cost').textContent=used?'已用':`◈ ${AUTOCHESS.ascensionCost}`;
 $('ascend-label').textContent=used?'定向升五星 · 本局已用':!unlocked?`定向升五星 · 第${AUTOCHESS.ascensionRound}轮开放`:target4?'点击将4★定向升至5★':'定向升五星 · 请选中4★';
 btn.disabled=!canAscend;
 btn.classList.toggle('ready-glow',canAscend);
}

function updateShop(team){
 const {training}=battle,coins=battle.economy[team]??0,level=battle.levels[team]??(battle.autoChess?1:0);
 const cost=battle.autoChess?autochessNextLevelCost(level):nextLevelCost(level);
 const odds=battle.autoChess?autochessShopOdds(level):shopOdds(level);
 const locked=training||!battle.canArrange();
 const refreshCost=battle.autoChess?AUTOCHESS.refreshCost:MATCH.refreshCost;
 $('coins').textContent=training?'∞':team?coins:'—';
 $('refresh-cost').textContent=refreshCost;
 $('refresh').disabled=locked||coins<refreshCost;
 $('shop-level').textContent=level?`${level} 级${battle.autoChess?' · 人口'+autochessPopCap(level):''}`:'未升级';
 $('shop-level').title=odds.map((chance,index)=>`${index+1} 星 ${chance}%`).join(' · ');
 $('shop-upgrade-label').textContent=cost===undefined?'已满级':`升至 ${level+1} 级`;
 $('shop-upgrade-cost').textContent=cost===undefined?'':`◈ ${cost}`;
 $('shop-upgrade').disabled=locked||cost===undefined||coins<cost;
 cards(odds,locked);
 updateBench(team,locked);
}

function ui(){
 if(!world)return;
 const t=battle.playerTeam,training=battle.training,room=battle.room;
 const waiting=battle.phase==='waiting',finished=battle.phase==='finished',auto=Boolean(battle.autoChess&&!training);
 document.querySelector('.lane-legend').hidden=auto;
 if(cobAim!==null&&(finished||battle.newsBlackout?.landed||cobReadiness(battle,battle.units.find(u=>u.id===cobAim&&u.team===t))))setCobAim(null);
 world.setPerspective(t);

 if(auto){
  const secs=Math.ceil(Math.max(0,battle.phaseTimeLeft??0));
  const round=battle.round??1,pts=roundPoints(round),ov=round>(battle.maxRounds??6);
  $('clock').textContent=`00:${String(secs).padStart(2,'0')}`;
  $('round-badge').hidden=false;
  $('round-badge').textContent=ov?`加赛第 ${round} 轮 · ${pts}分`:`第 ${round}/${battle.maxRounds??6} 轮 · ${pts}分`;
  $('round-badge').classList.toggle('high-stakes',pts>=2);
  $('score-pill').hidden=false;
  $('plant-score').textContent=battle.scores?.plants??0;
  $('zombie-score').textContent=battle.scores?.zombies??0;
  const pop=t?teamPopCount(battle,t):0,cap=t?teamPopCap(battle,t):4;
  $('pop-count').textContent=`${pop}/${cap}`;
  $('phase-label').textContent=waiting?'等待开局':battle.phase==='prep'?'备战摆阵':battle.phase==='settlement'?'本轮结算':finished?'对局结束':paused?'已暂停':'自动交战';
  $('rush-label').textContent=battle.phase==='prep'?'本轮布阵隐藏 · 开战同揭晓':battle.phase==='combat'?'阵容已锁定 · 普攻回蓝':'保留星级 · 即将进入下轮';
  $('mission-text').textContent=waiting?'房主开局随机分边':battle.phase==='prep'?(round>1?'可观察敌方上轮虚影，自由调整半场站位':'在己方半场连续坐标自由摆阵'):battle.phase==='settlement'?(battle.lastRoundResult?.reason??'本轮结算中'):'单位自动移动、斜向索敌、普攻回蓝';
  $('battle-note-text').textContent=`商店1–10级（7级起刷4★）· 第${AUTOCHESS.ascensionRound}轮起开放1次4★→5★定向升星(◈${AUTOCHESS.ascensionCost})`;
  const canReady=waiting?Boolean(room?.host&&room.joined===2):battle.phase==='prep';
  const myReady=Boolean(t&&battle.ready?.[t]);
  $('start').disabled=!canReady||(remote&&myReady);
  $('start').textContent=waiting?(room?.host?'开始对决 ▶':'等待房主开始'):finished?'对局结束':battle.phase==='prep'?(myReady?'已锁定 · 等待对手…':remote?'锁定阵型 · 准备开战 ▶':'锁定开战 ▶'):battle.phase==='settlement'?'进入下一轮…':'交战进行中';
  $('start-hint').textContent=waiting?(room?.joined===2?'房主开局随机分边':'发送房间码给好友'):battle.phase==='prep'?`第${round}轮胜者计 ${pts} 分 · 满蓝自动放技`:`当前比分 植物 ${battle.scores?.plants??0} : ${battle.scores?.zombies??0} 僵尸`;
 }else{
  $('round-badge').hidden=true;
  $('score-pill').hidden=true;
  $('pop-count').textContent='∞';
  const canStart=!training&&(waiting?room?.host&&room.joined===2:battle.phase==='prep');
  const total=Math.max(0,MATCH.duration-battle.combatTime);
  $('clock').textContent=training?'试炼':`${String(Math.floor(total/60)).padStart(2,'0')}:${String(Math.floor(total%60)).padStart(2,'0')}`;
  $('phase-label').textContent=training?'技能演示':waiting?'等待开局':battle.phase==='prep'?'备战':finished?'对局结束':battle.rush?'封场清场':paused?'已暂停':'对战中';
  $('rush-label').textContent=waiting?'开局后可部署':battle.rush?'禁止上场 · 等待清场':'前8分钟可部署';
  $('mission-text').textContent=training?'同一技能，不同承载者':waiting?'房主开局时随机分配阵营':battle.rush?'最后两分钟，决出胜负':'双方均可部署到全场七列';
  $('battle-note-text').textContent=training?(remote?'技能演示中，房间对战继续计时':'独立技能演示，不影响当前阵容'):'10:00按存活总生命判定 · 最后2分钟禁止上场';
  $('start').disabled=!canStart;
  $('start').textContent=waiting?(room?.host?'开始对战 ▶':'等待房主开始'):finished?'对局结束':battle.phase==='prep'?'开始对战 ▶':'对战进行中';
  $('start-hint').textContent=waiting?(room?.joined===2?'开局随机分配植物和僵尸':'将房间码发给另一名玩家'):'最后2分钟不能再上场角色';
 }

 $('phase-note').textContent=t?(t==='plants'?'植物':'僵尸')+'阵容':'阵营待抽签';
 const hideEnemyHp=auto&&battle.phase==='prep'&&t;
 $('plant-hp').textContent=hideEnemyHp&&t!=='plants'?'—':Math.ceil(battle.totalHp('plants'));
 $('zombie-hp').textContent=hideEnemyHp&&t!=='zombies'?'—':Math.ceil(battle.totalHp('zombies'));
 $('team-label').textContent=waiting?'等待阵营分配':t==='plants'?'PLANTS / 植物阵容':'ZOMBIES / 僵尸阵容';
 $('pause').disabled=!!remote&&!training;
 $('pause').textContent=paused?'▶':'Ⅱ';
 $('pause').setAttribute('aria-label',paused?'继续':'暂停');
 $('enchant').disabled=training||!selectedUnit||!battle.canArrange();
 $('mode-label').textContent=remote?'TWO PLAYERS · 1V1':'SINGLE PLAYER · 1V1';
 $('room-info').textContent=remote?`房间 ${remote.code} · ${room?.joined??saved?.room?.joined??1}/2 人${room?.host?' · 房主':''}`:'对手每轮自动升星与调整站位';

 const u=battle.units.find(u=>u.id===selectedUnit&&(!auto||battle.phase!=='prep'||u.team===t));
 if(cobAim!==null)$('battle-note-text').textContent='点击战场确认轰炸 · ESC 或右键取消';
 $('context-hint').textContent=u
  ?`${PLANTS[u.kind]?.name||ZOMBIES[u.type]?.name} · ${u.star}★ · HP ${Math.ceil(u.hp)}/${Math.ceil(u.maxHp)}${auto?` · MP ${Math.floor(u.mp??0)}/${u.maxMp??30} · 射程 ${autoAttackRange(u).toFixed(1)}`:''}${u.abilityId!==u.nativeAbility?' · 附魔'+PLANTS[u.abilityId]?.name:''}`
  :waiting?'阵营分配后开放商店':auto?(battle.phase==='prep'?'拖放卡牌到己方半场摆阵，预览占地与射程；同卡同星可拖拽合并':'本轮阵容已锁定 · 观察普攻回蓝、起手、打断与处决'):'点击或拖放卡牌上场；选中己方角色可附魔';
 showPlantSlots(u);
 if(u?.supportLostAt!==undefined)$('context-hint').textContent+=' · 需补种底座';
 updateShop(t);library?.update();
}

function bindVisualComfort(){
 const flashes=$('reduce-flashes'),shake=$('reduce-shake');
 const update=()=>{world.setVisualComfort({reduceFlashes:flashes.checked,reduceShake:shake.checked});frameSoon();};
 flashes.onchange=shake.onchange=update;
 update();
}
function renderBlackout(){
 const screen=$('news-blackout');
 const blocked=battle.phase==='combat'&&Boolean(battle.newsBlackout?.landed);
 if(screen.hidden===blocked){screen.hidden=!blocked;document.querySelector('.app').inert=blocked;}
 if(blocked)screen.style.opacity=newspaperDarkness(battle.newsBlackout,battle.time);
}
function frame(now){
 raf=0;
 const elapsed=last?Math.min(.1,(now-last)/1000):0;last=now;
 const dt=paused?0:elapsed;
 if((!remote||battle.training)&&!paused){acc+=dt;while(acc>=1/60){battle.step(1/60);acc-=1/60;}}
 const es=[...extraEvents.splice(0),...battle.drain()];
 events(es);ui();world.update(battle,es,dt,selectedUnit,elapsed);renderBlackout();frameSoon();
}

async function init(){
 try{
  world=new GardenRenderer($('arena'));await world.load();
  library=new Library({get battle(){return battle;},get team(){return hasChosenTeam?(saved||battle).playerTeam:null;},portrait,enterTrial,exitTrial,frame:frameSoon});
  $('loader').hidden=true;
  const quality=()=>{world.setQuality($('quality').value,reduced.matches);frameSoon();};
  $('quality').onchange=quality;reduced.addEventListener('change',quality);quality();bindVisualComfort();
  $('enchant-choice').innerHTML=Object.entries(PLANTS).map(([k,v])=>`<option value="${k}">${v.name}技能</option>`).join('');
  const arena=$('arena');
  arena.onpointerdown=beginArenaGesture;
  arena.onpointermove=e=>{
   if(cobAim!==null)aimPoint(e.clientX,e.clientY);
   else if(!drag){
    const free=battle.autoChess&&!battle.training;
    showPlacement(free?null:world.pick(e.clientX,e.clientY),selectedCard,free?world.arenaPoint(e.clientX,e.clientY):null);
   }
  };
  arena.onpointerleave=()=>{if(cobAim!==null)world.cob.preview(null,0);else if(!drag){showPlacement(null);world.setRangePreview(null);}};
  $('plant-layer-picker').onclick=event=>{
   const button=event.target.closest('[data-unit]');
   if(!button)return;
   selectedCard=-1;selectedBench=-1;selectedUnit=Number(button.dataset.unit);setCobAim(null);ui();frameSoon();
  };
  $('shovel-plant').onclick=async()=>{
   const u=battle.units.find(unit=>unit.id===selectedUnit&&unit.hp>0);
   if(!u)return;
   const stack=battle.plantSlots(Math.round(u.lane),columnAt(u.x),u.team);
   const result=await act({type:'shovel',id:u.id,slot:plantSlot(u)});
   if(result?.ok)selectedUnit=[stack.main,stack.base,stack.support,stack.armor].find(other=>other&&other!==u&&other.hp>0)?.id??null;
   ui();frameSoon();
  };
  $('buy-bench').onclick=async()=>{
   if(selectedCard<0)return;
   const r=await act({type:'buyBench',index:selectedCard});
   if(r?.ok)selectedCard=-1;
  };
  $('recall-unit').onclick=async()=>{
   if(!selectedUnit)return;
   await act({type:'recallBench',id:selectedUnit});
  };
  $('sell-unit').onclick=async()=>{
   if(selectedUnit)await act({type:'sellUnit',id:selectedUnit});
   else if(selectedBench>=0)await act({type:'sellBench',benchIndex:selectedBench});
  };
  $('ascend-five').onclick=async()=>{
   if(selectedUnit)await act({type:'ascendUnit',id:selectedUnit});
   else if(selectedBench>=0)await act({type:'ascendBench',benchIndex:selectedBench});
  };
  document.addEventListener('contextmenu',e=>{if(cobAim!==null){e.preventDefault();setCobAim(null);ui();}});
  document.addEventListener('pointermove',trackDrag);
  document.addEventListener('pointerdown',e=>{if(e.pointerId===ignoredPointerUp)ignoredPointerUp=null;},true);
  document.addEventListener('pointerup',e=>{if(e.pointerId===ignoredPointerUp){ignoredPointerUp=null;return;}endDrag(e);});
  document.addEventListener('pointercancel',e=>endDrag(e,true));
  document.addEventListener('lostpointercapture',e=>endDrag(e,true));
  $('single-play').onclick=single;$('create-room').onclick=()=>connect('create');$('join-room').onclick=()=>connect('join');
  $('new-match').onclick=lobby;$('restart').onclick=lobby;$('again').onclick=lobby;
  $('start').onclick=async()=>{
   const action=battle.phase==='waiting'?{type:'start'}:battle.autoChess?{type:'ready',ready:true}:{type:'start'};
   const r=await act(action);
   if(r?.ok){paused=false;frameSoon();}
  };
  $('refresh').onclick=()=>{if(!drag)act({type:'refresh'});};
  $('shop-upgrade').onclick=()=>act({type:'upgradeLevel'});
  $('enchant').onclick=()=>act({type:'enchant',id:selectedUnit,abilityId:$('enchant-choice').value});
  $('pause').onclick=()=>setPause(!paused);
  $('welcome-trial').onclick=()=>{$('welcome').close();library.show('plants');};
  $('welcome-zombies').onclick=()=>{$('welcome').close();library.show('zombies');};
  $('sound').onclick=()=>{world.effects.setSound(!world.effects.sound);$('sound').textContent='音效 '+(world.effects.sound?'开':'关');};
  document.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&cobAim!==null){e.preventDefault();setCobAim(null);ui();return;}
   if(e.key==='Escape'&&drag){endDrag({pointerId:drag.id},true);return;}
   if(e.target.closest('input,select,button')||$('welcome').open||$('result').open)return;
   if(e.code==='Space'){e.preventDefault();setPause(!paused);}
   if(/^[1-4]$/.test(e.key))choose(Number(e.key)-1);
   if(e.key==='Escape'){selectedCard=-1;selectedBench=-1;selectedUnit=null;ui();}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden){clearDrag();if(!remote)paused=true;}last=performance.now();frameSoon();});
  window.addEventListener('pagehide',()=>{clearDrag();if(raf)cancelAnimationFrame(raf);world.dispose();});
  if(new URLSearchParams(location.search).has('qa'))window.__garden={
   get battle(){return battle;},world,get library(){return library;},get remote(){return remote;},pause:setPause,
   cellScreen(lane,col){const v=new Vector3(cellX(col),.12,laneZ(lane)).applyMatrix4(world.scene.matrixWorld).project(world.camera),r=world.renderer.domElement.getBoundingClientRect();return {x:r.left+(v.x+1)*r.width/2,y:r.top+(1-v.y)*r.height/2};},
   worldScreen(x,z){const v=new Vector3(x,ARENA_FLOOR,z).applyMatrix4(world.scene.matrixWorld).project(world.camera),r=world.renderer.domElement.getBoundingClientRect();return {x:r.left+(v.x+1)*r.width/2,y:r.top+(1-v.y)*r.height/2};},
   advance(seconds){for(let t=0;t<seconds;t+=1/60)battle.step(1/60);frameSoon();}
  };
  remote=roomClient();
  if(await remote.restore()){paused=false;}
  else{remote=null;$('welcome').showModal();}
  ui();frameSoon();
 }catch(e){console.error(e);$('load-detail').textContent=e.message;}
}
init();
