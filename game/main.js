import {PLANT_SLOTS,plantSlot} from './plant-layers.js';
import {Duel,ZOMBIES} from './duel.js';
import {GardenRenderer} from './world.js';
import {Library} from './library.js';
import {CardView,portrait3DMarkup} from './card-view.js';
import {Remote} from './remote.js';
import {PLANTS,cellX,laneZ} from './config.js';
import {autoAttackRange,autoUnitAt,unitBodyRadius} from './autochess.js';
import {ARENA_FLOOR} from './arena-layout.js';
import {columnAt,coversCell} from './board-occupancy.js';
import {Vector3} from './three.js';
import {newspaperDarkness} from './newspaper-zombie-skill.js';
import {createSkillTrial} from './balance-preview.js';
import {COB,cobReadiness} from './cob-skill.js';
import * as CardClash from './card-clash.js';
import {ARCHETYPE_DECKS,PVP_EMOTES,getCardMeta,validateDeck} from './card-clash.js';
import {rulesHtml,renderMulligan,pushPlayFeed,renderP2Bar,nextStageInfo,summaryHtml,rarityBadge} from './clash-ui.js';
import * as Models3D from './models3d-index.js';
import {getPortrait3D} from './models3d-index.js';

const $=id=>document.getElementById(id);
// Diffed DOM writes for per-frame HUD updates: unchanged values cause no DOM mutation, so the
// browser does not re-run style/layout for the HUD every animation frame.
function setText(el,value){
 if(!el)return;
 const text=String(value);
 if(el.textContent!==text)el.textContent=text;
}
function setStyle(el,prop,value){
 if(!el)return;
 const cache=el._styleCache??={};
 if(cache[prop]===value)return;
 cache[prop]=value;
 if(prop.startsWith('--'))el.style.setProperty(prop,value);
 else el.style[prop]=value;
}
function setProp(el,prop,value){
 if(el&&el[prop]!==value)el[prop]=value;
}
function setData(el,key,value){
 if(el&&el.dataset[key]!==String(value))el.dataset[key]=value;
}
function setAttr(el,name,value){
 if(el&&el.getAttribute(name)!==String(value))el.setAttribute(name,value);
}
const DECK_STORAGE_KEY='gardenClashDecksV1';
const SECTOR_NAMES=['上路','中路','下路'];
const RING_CIRCUMFERENCE=2*Math.PI*19;

const cardNames={...PLANTS,...ZOMBIES};
const PLANT_KEYS=Object.keys(PLANTS);
const ZOMBIE_KEYS=Object.keys(ZOMBIES);

let portraitsReady=false;
let hasChosenTeam=false;
let chosenFaction='plants';
let lobbyDeckFaction='plants';
let roomChosenSide='random';

let selectedDecks={plants:'',zombies:''};
let customDecks={plants:[],zombies:[]};

let builderFaction='plants';
let builderCards=[];
let builderSwapIndex=-1;
let builderCategory='all';
let builderSearch='';

let battle=createIdleBattle();
let world,library,cardView,remote=null,saved=null;
let paused=true,selectedCard=-1,hoveredCard=-1,selectedUnit=null,mulliganMode=false,drag=null;
let raf=0,last=0,acc=0,busy=false,shown=false,extraEvents=[];
let dragContext=0,ignoredPointerUp=null,cardGhost=null,cobAim=null;
let lastEmoteToken='';
let p2Selected=-1,lastLocalConfig=null;
let prevTowerHp={plants:[1200,1200,1200],zombies:[1200,1200,1200]};
let prevCoreHp={plants:2400,zombies:2400};
const opp=t=>t==='plants'?'zombies':'plants';
function localTeams(){
 if(remote||battle.training||!battle.playerTeam)return remote&&battle.playerTeam?[battle.playerTeam]:[];
 return battle.hotseat?[battle.playerTeam,opp(battle.playerTeam)]:[battle.playerTeam];
}
function shakeArena(strength='s'){
 const a=document.querySelector('.arena-shell');
 if(!a||$('reduce-shake')?.checked)return;
 a.classList.remove('impact-s','impact-l');void a.offsetWidth;a.classList.add(strength==='l'?'impact-l':'impact-s');
 clearTimeout(shakeArena.t);shakeArena.t=setTimeout(()=>a.classList.remove('impact-s','impact-l'),520);
}
let uiAudioCtx=null;

const reduced=matchMedia('(prefers-reduced-motion: reduce)');

function createIdleBattle(team='plants'){
 return new Duel({team,cardClash:true,starter:false,ai:false,fullBoard:true,waiting:true});
}

function clashConfig(){
 return CardClash.CARD_CLASH_CONFIG||{
  maxEnergy:10,
  overdriveCost:3,
  overdriveCooldown:30,
  mulliganCost:1,
 };
}

function getArchetypes(faction){
 const f=faction==='zombies'?'zombies':'plants';
 if(Array.isArray(ARCHETYPE_DECKS?.[f]))return ARCHETYPE_DECKS[f];
 if(Array.isArray(ARCHETYPE_DECKS))return ARCHETYPE_DECKS.filter(d=>(d.team||d.faction)===f);
 return [];
}

function normalizeDeck(raw,faction){
 const pool=faction==='zombies'?ZOMBIES:PLANTS;
 const fallback=Object.keys(pool);
 const list=Array.isArray(raw)?raw.filter(id=>Object.hasOwn(pool,id)):[];
 const unique=[];
 for(const id of list)if(!unique.includes(id)&&unique.length<12)unique.push(id);
 for(const id of fallback){
  if(unique.length>=12)break;
  if(!unique.includes(id))unique.push(id);
 }
 return unique.slice(0,12);
}

function initDeckStorage(){
 for(const faction of ['plants','zombies']){
  const archetypes=getArchetypes(faction);
  const first=archetypes[0];
  selectedDecks[faction]=first?.id??first?.key??'archetype-0';
  customDecks[faction]=normalizeDeck(first?.cards??first?.units,faction);
 }
 try{
  const stored=JSON.parse(localStorage.getItem(DECK_STORAGE_KEY)||'null');
  if(stored){
   for(const faction of ['plants','zombies']){
    if(Array.isArray(stored.customDecks?.[faction])&&stored.customDecks[faction].length===12){
     customDecks[faction]=normalizeDeck(stored.customDecks[faction],faction);
    }
    const want=stored.selectedDecks?.[faction];
    const archetypes=getArchetypes(faction);
    if(want==='custom'||archetypes.some(d=>(d.id??d.key)===want)){
     selectedDecks[faction]=want;
    }
   }
  }
 }catch{}
}

function saveDeckStorage(){
 try{
  localStorage.setItem(DECK_STORAGE_KEY,JSON.stringify({selectedDecks,customDecks}));
 }catch{}
}

function activeDeckPayload(faction){
 const f=faction==='zombies'?'zombies':'plants';
 const deckId=selectedDecks[f];
 const archetypes=getArchetypes(f);
 if(deckId==='custom'){
  const cards=normalizeDeck(customDecks[f],f);
  return {deckId:'custom',name:'自定义 12 卡组',cards,customCards:cards,isCustom:true};
 }
 const found=archetypes.find(d=>(d.id??d.key)===deckId)||archetypes[0];
 const id=found?.id??found?.key??deckId;
 const cards=normalizeDeck(found?.cards??found?.units,f);
 return {deckId:id,name:found?.name??'推荐卡组',cards,customCards:undefined,isCustom:false};
}

function metaFor(unit,entry=null){
 const m=(typeof getCardMeta==='function'?getCardMeta(unit):null)||{};
 const base=cardNames[unit]||{};
 return {
  unit,
  name:m.name||base.name||unit,
  cost:Number(entry?.cost??m.cost??3),
  category:entry?.category||m.category||'unit',
  spellRadius:m.spellRadius??1.8,
  tag:m.tag||'tactical',
  tagName:m.tagName||m.role||base.role||'主力',
  role:m.role||base.role||'',
  description:m.description||base.description||'',
 };
}

function has3DPortrait(key){
 if(!portraitsReady||!key)return false;
 if(typeof Models3D.hasCharacter3D==='function'&&!Models3D.hasCharacter3D(key))return false;
 return Boolean(getPortrait3D(key));
}

function portrait(key){
 return portrait3DMarkup(key,cardNames[key]?.name||key);
}

function getEmotes(){
 if(Array.isArray(PVP_EMOTES)){
  return PVP_EMOTES.map(e=>({
   id:e.id??e.key,
   emoji:e.emoji??e.icon??'🔥',
   text:e.text??e.label??e.name??e.id,
  }));
 }
 if(PVP_EMOTES&&typeof PVP_EMOTES==='object'){
  return Object.entries(PVP_EMOTES).map(([id,e])=>({
   id,
   emoji:e?.emoji??e?.icon??'🔥',
   text:e?.text??e?.label??e?.name??id,
  }));
 }
 return [
  {id:'good-luck',emoji:'🌻',text:'祝你好运！'},
  {id:'nice-move',emoji:'🔥',text:'精彩操作！'},
  {id:'watch-out',emoji:'⚡',text:'小心奇袭！'},
  {id:'evolve',emoji:'👑',text:'五星觉醒！'},
  {id:'oops',emoji:'😱',text:'失误了！'},
  {id:'gg',emoji:'🤝',text:'承让承让！'},
 ];
}

function playUiCue(kind){
 if(!world?.effects?.sound)return;
 try{
  uiAudioCtx??=new (window.AudioContext||window.webkitAudioContext)();
  if(uiAudioCtx.state==='suspended')uiAudioCtx.resume();
  const now=uiAudioCtx.currentTime;
  const notes={
   surge:[[523.25,0,.11],[659.25,.09,.12],[783.99,.18,.18]],
   overdrive:[[587.33,0,.1],[783.99,.08,.11],[987.77,.16,.12],[1174.66,.24,.22]],
   tower:[[220,0,.16],[329.63,.1,.16],[440,.2,.24]],
   evolve:[[523.25,0,.08],[659.25,.07,.09],[1046.5,.14,.18]],
   commander:[[392,0,.1],[587.33,.08,.12],[783.99,.17,.22]],
   emote:[[660,0,.06],[880,.06,.09]],
   mulligan:[[440,0,.06],[554.37,.05,.08]],
  }[kind]||[[520,0,.08]];
  for(const [freq,offset,dur] of notes){
   const osc=uiAudioCtx.createOscillator();
   const gain=uiAudioCtx.createGain();
   osc.type=kind==='overdrive'||kind==='tower'?'triangle':'sine';
   osc.frequency.setValueAtTime(freq,now+offset);
   gain.gain.setValueAtTime(.0001,now+offset);
   gain.gain.exponentialRampToValueAtTime(.09,now+offset+.015);
   gain.gain.exponentialRampToValueAtTime(.0001,now+offset+dur);
   osc.connect(gain).connect(uiAudioCtx.destination);
   osc.start(now+offset);
   osc.stop(now+offset+dur+.02);
  }
 }catch{}
}

function toast(t){
 const el=$('toast');
 if(!el)return;
 el.textContent=t;
 el.classList.add('show');
 clearTimeout(toast.timer);
 toast.timer=setTimeout(()=>el.classList.remove('show'),2600);
}

function banner(t){
 const el=$('wave-banner');
 if(!el)return;
 el.textContent=t;
 el.classList.add('show');
 clearTimeout(banner.timer);
 banner.timer=setTimeout(()=>el.classList.remove('show'),2400);
}

function spawnEmoteBubble(team,emoteId,customText=''){
 const host=$('emote-bubbles');
 if(!host)return;
 const list=getEmotes();
 const spec=list.find(e=>e.id===emoteId)||{emoji:'💬',text:customText||emoteId||'嘿！'};
 const side=team==='zombies'?'zombies':'plants';
 for(const old of host.querySelectorAll(`.side-${side}`))old.remove();
 const bubble=document.createElement('div');
 bubble.className=`emote-bubble side-${side}`;
 bubble.innerHTML=`<span class="bubble-emoji">${spec.emoji}</span><span>${customText||spec.text}</span>`;
 host.append(bubble);
 playUiCue('emote');
 setTimeout(()=>bubble.classList.add('fade-out'),2600);
 setTimeout(()=>bubble.remove(),2900);
}

function setCobAim(id){
 cobAim=id;
 $('arena')?.classList.toggle('cob-aiming',id!==null);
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
 if(unit?.abilityId!==COB||unit.team!==battle.playerTeam||(battle.phase!=='combat'&&battle.phase!=='overtime'))return false;
 const problem=cobReadiness(battle,unit);
 selectedUnit=unit.id;selectedCard=-1;mulliganMode=false;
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

function frameSoon(){if(!raf&&!document.hidden)raf=requestAnimationFrame(frame);}
function setPause(v){if(remote&&!battle.training)return;paused=v;last=performance.now();frameSoon();ui();}

function clearRangePreviews(){
 world?.setRangePreview(null);
 world?.hoverCell(null);
 const hint=$('layer-preview');
 if(hint){
  hint.hidden=true;
  delete hint.dataset.mode;
  delete hint.dataset.blocked;
 }
}

function events(es){
 const myTeam=battle.playerTeam||'plants';
 for(const e of es){
  if(e.type==='energySurge'){
   banner('⚡ 双倍灵能狂潮 · 2× 极速回能!');
   toast('战局升温！双方灵能恢复速度翻倍 (2.5⚡/秒)');
   playUiCue('surge');
  }else if(e.type==='energyOverdrive'){
   banner('🔥 决胜超载 · 3× 灵能沸腾!');
   toast('最后冲刺！三倍灵能超载 (3.5⚡/秒)');
   playUiCue('overdrive');
  }else if(e.type==='clashStart'){
   banner('⚔ 开战！摧毁敌方主核即胜');
   playUiCue('commander');
  }else if(e.type==='cardPlayed'){
   pushPlayFeed($('play-feed'),e,myTeam,portrait);
   if(e.team!==myTeam||battle.hotseat)playUiCue('emote');
  }else if(e.type==='cardCombo'){
   toast(`🔗 ${e.team===myTeam?'我方':'敌方'}同流派连携「${e.tagName}」· 返还 ${e.refund}⚡`);
   playUiCue('evolve');
  }else if(e.type==='cardCounter'){
   banner(`🎯 完美反制！${e.name} 命中 ${e.hits} 名敌军 · +${e.refund}⚡`);
   shakeArena('s');
  }else if(e.type==='comeback'){
   toast(`🔥 ${e.team===myTeam?'我方':'敌方'}触发逆境之怒 · 灵能回复 +${Math.round(e.bonus*100)}%`);
  }else if(e.type==='coreRage'){
   banner(`💢 ${e.team==='plants'?'植物':'僵尸'}主核怒吼！冲击波震退 ${e.hits} 名敌军`);
   shakeArena('l');playUiCue('tower');
  }else if(e.type==='mulliganReady'){
   if(e.team!==myTeam&&!battle.hotseat)toast('对手已确认起手牌');
  }else if(e.type==='coreDestroyed'){
   shakeArena('l');
  }else if(e.type==='overtimeStart'||e.type==='overtime'||e.type==='suddenDeath'){
   banner('⚡ 绝杀加时 · 下一座皇冠直接制胜!');
   playUiCue('overdrive');
  }else if(e.type==='towerDestroyed'){
   const sec=SECTOR_NAMES[e.sector]||'前线';
   const enemyDown=e.team&&e.team!==myTeam;
   const attackerScored=e.attacker===myTeam||enemyDown;
    shakeArena('l');
    banner(battle.hotseat?`👑 ${e.attackerTeam==='plants'?'植物':'僵尸'}攻破${sec}防线塔! +1 皇冠`:attackerScored?`👑 攻破敌方${sec}防区塔! +1 皇冠 · 战线前推!`:`⚠ 我方${sec}防区塔失守!`);
   toast(attackerScored?`夺得 1 顶皇冠并获灵能奖励，${sec}部署领地向前推进！`:`注意防守${sec}，敌方部署线已前推！`);
   playUiCue('tower');
  }else if(e.type==='fortressHit'){
   if(e.amount>=60)shakeArena('s');
   const panel=$(e.team==='zombies'?'zombies-fortress':'plants-fortress');
   if(panel){
    panel.classList.add('hit-flash');
    clearTimeout(panel._hitTimer);
    panel._hitTimer=setTimeout(()=>panel.classList.remove('hit-flash'),240);
   }
  }else if(e.type==='cardEvolve'||e.type==='merge'){
   const unitId=e.unit||e.card||e.kind||e.zombieType;
   const nm=cardNames[unitId]?.name||'角色';
   if(!e.team||e.team===myTeam){
    toast(`✨ ${nm} 战场进化至 ${e.star}★ · 回血并充能大招!`);
    playUiCue('evolve');
   }
  }else if(e.type==='overdriveCast'){
   const isPlant=(e.team||myTeam)==='plants';
   const title=isPlant?'☀ 阳光圣佑 · 全军护盾与攻速觉醒!':'📯 亡灵号角 · 全军狂暴冲锋!';
   if(e.team===myTeam)banner(title);
   else toast(`敌方发动指挥官战技：${isPlant?'阳光圣佑':'亡灵号角'}!`);
   playUiCue('commander');
  }else if(e.type==='emote'){
   const tok=`${e.team}:${e.emoteId??e.id}:${Math.round((e.at??battle.time??0)*20)}`;
   if(tok!==lastEmoteToken){
    lastEmoteToken=tok;
    spawnEmoteBubble(e.team,e.emoteId??e.id,e.text);
   }
  }else if(e.type==='ascendFiveStar'){
   banner('5★ 终极觉醒!');
   playUiCue('evolve');
  }
 }

 if(battle.lastEmote){
  const le=battle.lastEmote;
  const tok=`${le.team}:${le.emoteId??le.id}:${Math.round((le.at??0)*20)}`;
  if(tok!==lastEmoteToken){
   lastEmoteToken=tok;
   spawnEmoteBubble(le.team,le.emoteId??le.id,le.text);
  }
 }

 if(battle.phase==='finished'&&!shown){
  shown=true;
  clearDrag();
  const w=battle.winner;
  const pCrowns=getTeamCrowns(battle,'plants');
  const zCrowns=getTeamCrowns(battle,'zombies');
  $('result-crowns').textContent=`🌿 👑 ${pCrowns} : ${zCrowns} 👑 💀`;
  $('result-title').textContent=w==='draw'?'势均力敌 · 平局':battle.hotseat?`🏆 ${w==='plants'?'植物守护军':'僵尸破城军'}（${w===battle.playerTeam?'P1':'P2'}）获胜！`:w===battle.playerTeam?'🏆 你的军团夺冠获胜！':'💀 对手夺得本场胜利';
  const pCore=Math.max(0,Math.ceil(battle.fortress?.plants?.coreHp??battle.totalHp('plants')));
  const zCore=Math.max(0,Math.ceil(battle.fortress?.zombies?.coreHp??battle.totalHp('zombies')));
 const reason=String(battle.resultReason||'对决结束').replace(/[！!。.\s]+$/u,'');
 $('result-detail').textContent=`${reason}。主核剩余生命：植物 ${pCore} · 僵尸 ${zCore}。`;
  const summary=typeof battle.summary==='function'?battle.summary():battle.summary;
  $('result-summary').innerHTML=summaryHtml(summary,battle.hotseat?null:battle.playerTeam,u=>cardNames[u]?.name||getCardMeta(u)?.name||u);
  $('rematch-quick').hidden=false;
  $('rematch-quick').textContent=remote?'⚡ 申请再战（交换阵营）':'⚡ 再战一局';
  if(!$('result').open)$('result').showModal();
 }
}

async function act(a){
 if(busy)return {ok:false};
 busy=true;
 const context=dragContext;
 try{
  let r;
  if(remote&&!battle.training){
   r=await remote.action(a);
  }else{
    const t=a.team||battle.playerTeam||'plants';
    if(a.type==='start')r={ok:typeof battle.start==='function'?battle.start():true};
    else if(a.type==='confirmMulligan')r=battle.confirmMulligan(t);
   else if(a.type==='playCard'){
    const idx=a.handIndex??a.index;
    r=typeof battle.playCard==='function'
     ?battle.playCard(t,idx,a.x,a.z)
     :battle.placeAt(t,idx,a.x,a.z);
   }else if(a.type==='mulliganCard'){
    const idx=a.handIndex??a.index;
    r=typeof battle.mulliganCard==='function'
     ?battle.mulliganCard(t,idx)
     :{ok:false,message:'当前模式不支持换牌'};
   }else if(a.type==='castOverdrive'){
    r=typeof battle.castOverdrive==='function'
     ?battle.castOverdrive(t)
     :{ok:false,message:'指挥官战技尚未就绪'};
   }else if(a.type==='emote'){
    const id=a.emoteId??a.id;
    r=typeof battle.sendEmote==='function'
     ?battle.sendEmote(t,id)
     :{ok:true};
    if(r?.ok&&!battle.lastEmote)spawnEmoteBubble(t,id);
   }else if(a.type==='selectDeck'){
    r=typeof battle.selectDeck==='function'
     ?battle.selectDeck(t,a.deckId,a.customCards??a.cards)
     :{ok:true};
   }else if(a.type==='castCob'){
    r=battle.castCob(t,a);
   }else if(a.type==='placeAt'){
    r=battle.placeAt(t,a.index,a.x,a.z);
   }else if(a.type==='moveAt'){
    r=battle.moveAt(t,a.id,a.x,a.z);
   }else if(a.type==='shovel'){
    r=battle.shovel(t,a.id,a.slot);
   }
  }
  if(context!==dragContext)return {ok:false};
  if(r?.ok){
   if(a.type==='mulliganCard'){
    mulliganMode=false;
    selectedCard=-1;
    playUiCue('mulligan');
   }
   if(a.type==='playCard')selectedCard=-1;
  }else if(r?.message){
   toast(r.message);
  }
  ui();
  frameSoon();
  return r??{ok:false};
 }catch(e){
  toast(e.message||'操作失败');
  return {ok:false};
 }finally{
  busy=false;
 }
}

function stopRemote(){
 remote?.close({leave:true});
 remote=null;
}

function resetBoard(next){
 clearDrag();
 setCobAim(null);
 saved=null;
 extraEvents=[];
 shown=false;
 selectedCard=-1;
 hoveredCard=-1;
 selectedUnit=null;
 mulliganMode=false;
 lastEmoteToken='';
 clearTimeout(toast.timer);$('toast')?.classList.remove('show');
 clearTimeout(banner.timer);$('wave-banner')?.classList.remove('show');
 $('emote-bubbles')?.replaceChildren();
 acc=0;
 last=performance.now();
 world?.clear();
 battle=next;
}

function lobby(){
 clearDrag();
 if($('result').open)$('result').close();
 if(remote){
  stopRemote();
  resetBoard(createIdleBattle(chosenFaction==='zombies'?'zombies':'plants'));
  hasChosenTeam=false;
 }
 paused=true;
 renderLobbyUI();
 library?.render();
 if(!$('welcome').open)$('welcome').showModal();
 ui();
 frameSoon();
}

function startSoloMatch(opts={}){
 startLocalMatch({hotseat:false,...opts});
}

function startLocalMatch({hotseat=false,team=null}={}){
 stopRemote();
 const resolvedTeam=team||(chosenFaction==='random'?(Math.random()<.5?'plants':'zombies'):chosenFaction);
 const deck=activeDeckPayload(resolvedTeam);
 const foeDeck=activeDeckPayload(opp(resolvedTeam));
 const spec=d=>d.isCustom?{deckId:'custom',customCards:d.cards}:d.deckId;
 const seed=(Date.now()^(Math.random()*0x7fffffff))>>>0;
 const decks={[resolvedTeam]:spec(deck)};
 if(hotseat)decks[opp(resolvedTeam)]=spec(foeDeck);
 const next=new Duel({team:resolvedTeam,cardClash:true,fullBoard:true,ai:!hotseat,hotseat,seed,decks});
 lastLocalConfig={hotseat,team:resolvedTeam};
 resetBoard(next);
 p2Selected=-1;
 hasChosenTeam=true;
 paused=false;
 if($('welcome').open)$('welcome').close();
 if($('result').open)$('result').close();
 library?.hide();
 library?.render();
 ui();
 frameSoon();
 banner(hotseat?'👥 同屏双人对决 · 先完成起手调度':`${resolvedTeam==='plants'?'🌿 植物守护军':'💀 僵尸破城军'} · ${deck.name} · 起手调度`);
}

function roomClient(){
 return new Remote((next,ev)=>{
  hasChosenTeam=Boolean(next.playerTeam);
  if(battle.training&&saved)saved=next;
  else{
   if(battle.phase==='finished'&&next.phase!=='finished'){
    shown=false;
    if($('result').open)$('result').close();
    world?.clear();
   }
   battle=next;
   extraEvents.push(...ev);
   ui();
   frameSoon();
  }
 },(message,ended)=>{
  if(ended){
   lobby();
   $('lobby-feedback').textContent=message;
  }else toast(message);
 });
}

function buildJoinUrl(code){
 const url=new URL(location.href);
 url.searchParams.set('join',code);
 return url.href;
}

function openSecondPlayerWindow(code){
 if(!code)return;
 const win=window.open(buildJoinUrl(code),'_blank','noopener');
 if(win)toast(`已在新窗口启动 P2 对手端（房间码 ${code}）！`);
 else toast(`浏览器拦截了弹窗，请手动复制链接打开：?join=${code}`);
}

async function syncRoomPreMatchLoadout(){
 if(!remote||!['waiting','finished'].includes(battle.phase))return;
 try{
  await remote.action({type:'setMode',mode:'clash'});
  await remote.action({type:'chooseSide',side:roomChosenSide});
  // Send both faction decks so a random side draw still uses the player's chosen deck.
  for(const faction of ['plants','zombies']){
   const deck=activeDeckPayload(faction);
   await remote.action({type:'selectDeck',deckId:deck.isCustom?'custom':deck.deckId,customCards:deck.isCustom?deck.cards:undefined,faction});
  }
 }catch{}
}

async function connect(mode,explicitCode='',{openDual=false}={}){
 if(busy)return false;
 const code=(explicitCode||$('room-code').value).trim().toUpperCase();
 if(mode==='join'&&!/^[A-Z0-9]{6}$/.test(code)){
  $('lobby-feedback').textContent='请输入 6 位有效房间码（例如 A1B2C3）。';
  return false;
 }
 busy=true;
 $('lobby-feedback').textContent=mode==='create'?'正在创建 1v1 实时房间…':`正在加入房间 ${code}…`;
 try{
  stopRemote();
  resetBoard(createIdleBattle());
  hasChosenTeam=false;
  roomChosenSide=chosenFaction;
  const client=remote=roomClient();
  if(!await client.connect(mode,code)||remote!==client)return false;
  paused=false;
  if($('welcome').open)$('welcome').close();
  // Clean ?join= param from address bar once joined so reloads use session token cleanly
  if(new URLSearchParams(location.search).has('join')){
   const cleanUrl=new URL(location.href);
   cleanUrl.searchParams.delete('join');
   history.replaceState(null,'',cleanUrl.pathname+cleanUrl.search);
  }
  await syncRoomPreMatchLoadout();
  library?.hide();
  library?.render();
  ui();
  frameSoon();
  if(openDual&&remote?.code)openSecondPlayerWindow(remote.code);
  return true;
 }catch(e){
  stopRemote();
  $('lobby-feedback').textContent='连接失败：'+e.message+'。双人联机请运行 npm start 或 bash ./start.sh 启动服务。';
  if(!$('welcome').open)$('welcome').showModal();
  return false;
 }finally{
  busy=false;
 }
}

function enterTrial(opts,balance){
 clearDrag();
 if($('welcome').open)$('welcome').close();
 if(!battle.training)saved=battle;
 battle=createSkillTrial(opts,balance);
 world.clear();
 extraEvents=[];
 paused=false;
 selectedCard=-1;
 selectedUnit=null;
 mulliganMode=false;
 shown=false;
 acc=0;
 last=performance.now();
 ui();
 frameSoon();
}

function exitTrial(){
 if(!battle.training)return;
 clearDrag();
 battle=saved||createIdleBattle();
 saved=null;
 world.clear();
 paused=false;
 selectedCard=-1;
 selectedUnit=null;
 mulliganMode=false;
 shown=false;
 last=performance.now();
 library.render();
 ui();
 frameSoon();
}

function getHand(b=battle,team=b.playerTeam){
 if(!team)return [];
 if(Array.isArray(b.hands?.[team]))return b.hands[team];
 if(Array.isArray(b.shops?.[team]))return b.shops[team];
 return [];
}

function getHandUnit(b,team,index){
 const entry=getHand(b,team)[index];
 return typeof entry==='string'?entry:entry?.unit??null;
}

function getTeamEnergy(b=battle,team=b.playerTeam){
 if(!team)return 0;
 const raw=b.energy?.[team]??b.economy?.[team]??0;
 return typeof raw==='number'?raw:Number(raw?.current??0);
}

function getEnergyStageInfo(b=battle){
 const stage=b.energyStage||(b.phase==='overtime'?'overtime':b.combatTime>=150?'3x':b.combatTime>=90?'2x':'1x');
 if(stage==='overtime'||b.phase==='overtime'){
  return {key:'overtime',label:'⚡ 绝杀加时',rate:b.energyRate??3.5};
 }
 if(stage==='3x'||stage==='overdrive'||stage===3){
  return {key:'3x',label:'3× 决胜超载',rate:b.energyRate??3.5};
 }
 if(stage==='2x'||stage==='surge'||stage===2){
  return {key:'2x',label:'2× 双倍灵能狂潮',rate:b.energyRate??2.5};
 }
 return {key:'1x',label:'1× 常规交锋',rate:b.energyRate??1.25};
}

function getTeamCrowns(b,team){
 if(typeof b.crowns?.[team]==='number')return b.crowns[team];
 if(typeof b.fortress?.[team]?.crowns==='number')return b.fortress[team].crowns;
 if(typeof b.scores?.[team]==='number')return b.scores[team];
 return 0;
}

function getBoardEvolveMap(b,team){
 const map=new Map();
 if(!team||!Array.isArray(b.units))return map;
 for(const u of b.units){
  if(u.team!==team||u.hp<=0||(u.star??1)>=5)continue;
  const key=u.kind??u.type;
  if(!key)continue;
  const prev=map.get(key)??0;
  if((u.star??1)>prev)map.set(key,u.star??1);
 }
 return map;
}

function canPlayHand(){
 if(battle.training||!battle.playerTeam)return false;
  if(battle.cardClash)return battle.phase==='combat'||battle.phase==='overtime';

 return typeof battle.canArrange==='function'?battle.canArrange():false;
}

async function quickPlayCard(index){
 const team=battle.playerTeam;
 if(paused||busy||drag||cobAim!==null||!canPlayHand()||!getHandUnit(battle,team,index))return;
 if(mulliganMode||!battle.cardClash)return chooseCard(index);
 const point=CardClash.quickCardPoint(battle,team,index);
 if(!point.ok){toast(point.message);return;}
 world.actors.ensureCatalogPack?.(getHandUnit(battle,team,index));
 const result=await act({type:'playCard',handIndex:index,index,x:point.x,z:point.z});
 if(result?.ok){
  p2Selected=-1;
  selectedUnit=result.id??null;
  clearRangePreviews();
  ui();
 }
}

async function chooseCard(i){
 const team=battle.playerTeam;
 const unit=getHandUnit(battle,team,i);
 if(cobAim!==null||busy||battle.training||!canPlayHand()||!unit)return;
 world.actors.ensureCatalogPack?.(unit);
 if(mulliganMode){
  await act({type:'mulliganCard',handIndex:i,index:i});
  return;
 }
  selectedCard=selectedCard===i?-1:i;
 p2Selected=-1;
 selectedUnit=null;
 if(selectedCard<0)clearRangePreviews();
 ui();
 frameSoon();
}

function isOverElement(el,x,y){
 if(!el||el.hidden)return false;
 const r=el.getBoundingClientRect();
 return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;
}

function showCardPreview(point,cardIndex=selectedCard,team=battle.playerTeam){
 const hint=$('layer-preview');
 if(!point||cardIndex<0||!team||battle.training||!canPlayHand()){
  clearRangePreviews();
  return;
 }
 const entry=getHand(battle,team)[cardIndex];
 const unit=typeof entry==='string'?entry:entry?.unit;
 if(!unit){clearRangePreviews();return;}
 const meta=metaFor(unit,entry);

 let res;
 if(typeof battle.cardPreviewAt==='function'){
  res=battle.cardPreviewAt(team,cardIndex,point.x,point.z);
 }else if(typeof battle.placementPreviewAt==='function'){
  res=battle.placementPreviewAt(team,cardIndex,point.x,point.z);
  res={...res,mode:res.q?'evolve':'deploy',nextStar:res.q?(entry?.star??1)+1:1,cost:meta.cost};
 }else{
  res={ok:true,mode:meta.category==='spell'?'spell':'deploy',x:point.x,z:point.z,radius:unitBodyRadius(unit),range:autoAttackRange(unit),cost:meta.cost};
 }

 const mode=res.mode||(meta.category==='spell'?'spell':'deploy');
 const px=res.x??point.x,pz=res.z??point.z;
 const bodyR=mode==='spell'?(res.radius??meta.spellRadius??1.8):(res.radius??unitBodyRadius(unit));
 const rangeR=mode==='spell'?bodyR:(res.range??autoAttackRange(unit));

 world.setRangePreview({
  x:px,
  z:pz,
  mode,
  bodyRadius:bodyR,
  rangeRadius:Math.max(bodyR,rangeR),
  spellRadius:res.radius??meta.spellRadius??1.8,
  ok:Boolean(res.ok),
  merge:mode==='evolve',
  evolve:mode==='evolve',
  spell:mode==='spell',
  targetUnitId:res.targetUnitId??null,
  nextStar:res.nextStar??null,
 });

 hint.hidden=false;
 hint.dataset.mode=mode;
 if(!res.ok){
  hint.dataset.blocked='true';
  hint.textContent=res.message||'此处无法投放';
 }else{
  delete hint.dataset.blocked;
  if(mode==='spell'){
   hint.textContent=`☄ 瞬发奇袭 · ${meta.name} · 覆盖半径 ${bodyR.toFixed(1)} (⚡${res.cost??meta.cost})`;
   }else if(mode==='evolve'){
    hint.textContent=`⚡ 进化升至 ${res.nextStar??2}★ ${meta.name} · 回血并充能大招 (⚡${res.cost??meta.cost})`;
   }else{
    const awaken=battle.energyStage==='overdrive'||battle.phase==='overtime';
    hint.textContent=`召唤 ${awaken?'2★ 觉醒':'1★'} ${meta.name} · 射程 ${rangeR.toFixed(1)} · ⚡${res.cost??meta.cost}`;
   }
 }
 cardGhost?.toggleAttribute('data-blocked',!res.ok);
}

async function boardClick(point,event){
 if(!point||battle.training)return;
 if(p2Selected>=0&&battle.hotseat&&canPlayHand()){
  const r=await act({type:'playCard',team:opp(battle.playerTeam),handIndex:p2Selected,index:p2Selected,x:point.x,z:point.z});
  if(r?.ok){p2Selected=-1;clearRangePreviews();}
  ui();
  return;
 }
 if(selectedCard>=0&&canPlayHand()){
  const r=await act({type:'playCard',handIndex:selectedCard,index:selectedCard,x:point.x,z:point.z});
  if(r?.ok){
   selectedCard=-1;
   if(r.id)selectedUnit=r.id;
   clearRangePreviews();
  }
  ui();
  return;
 }
 const visible=battle.units.filter(u=>u.hp>0);
 const picked=world.pickUnit(visible,event.clientX,event.clientY)??autoUnitAt(visible,point,{preferArmor:event.shiftKey});
 if(picked){
  if(!clickCob(picked)){
   selectedUnit=picked.id;
   selectedCard=-1;
   mulliganMode=false;
  }
 }else{
  selectedUnit=null;
 }
 ui();
 frameSoon();
}

function takeDrag(){
 const current=drag;
 drag=null;
 if(current?.button?.hasPointerCapture?.(current.id))current.button.releasePointerCapture(current.id);
 $('arena')?.classList.remove('carrying-unit');
 $('mulligan-btn')?.classList.remove('drop-hover');
 return current;
}

function removeCardGhost(){
 cardGhost?.remove();
 cardGhost=null;
}

function clearDrag(){
 dragContext++;
 const current=takeDrag();
 if(current)ignoredPointerUp=current.id;
 removeCardGhost();
 world?.unitDrag.clear();
 setCobAim(null);
 if(world)clearRangePreviews();
}

function followCard(current,x,y){
 if(!cardGhost){
  const face=current.button.querySelector('img,.portrait-fallback');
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
 const point=world.arenaPoint(event.clientX,event.clientY)||world.boardPoint(event.clientX,event.clientY);
 const owned=battle.units.filter(u=>u.hp>0&&u.team===battle.playerTeam&&!u.knockFlight&&!u.chargeHeldBy);
 const cannons=(battle.phase==='combat'||battle.phase==='overtime')?owned.filter(u=>u.abilityId===COB):[];
 const cannon=world.pickCobUnit(cannons,event.clientX,event.clientY);
  const picked=selectedCard>=0||p2Selected>=0?null:(cannon??world.pickUnit(owned,event.clientX,event.clientY)??(point?autoUnitAt(owned,point,{preferArmor:event.shiftKey}):null));
 const unit=cobAim!==null?cannon:picked;
 drag={
  unit:unit?.id,
  aim:cobAim,
  board:!unit,
  startPoint:point,
  x:event.clientX,
  y:event.clientY,
  id:event.pointerId,
  button:$('arena'),
  moved:false,
  context:dragContext,
 };
 drag.button.setPointerCapture(drag.id);
 event.preventDefault();
}

function trackDrag(event){
 const current=drag;
 if(!current||current.id!==event.pointerId)return;
 const {clientX,clientY}=event;
 if(!current.moved){
  if(Math.hypot(clientX-current.x,clientY-current.y)<=7)return;
  current.moved=true;
 }
 if(current.card!==undefined){
  followCard(current,clientX,clientY);
  const overRecycle=isOverElement($('mulligan-btn'),clientX,clientY);
  $('mulligan-btn')?.classList.toggle('drop-hover',overRecycle);
  if(overRecycle){
   world?.setRangePreview(null);
   const hint=$('layer-preview');
   hint.hidden=false;
   delete hint.dataset.blocked;
   hint.dataset.mode='deploy';
   hint.textContent='↻ 松手花费 1⚡ 将此牌洗回牌库并重抽下一张';
   cardGhost?.removeAttribute('data-blocked');
  }else{
   const livePt=world.arenaPoint(clientX,clientY);
   if(livePt)showCardPreview(livePt,current.card);
   else clearRangePreviews();
  }
  frameSoon();
 }
}

async function endDrag(event,cancel=false){
 if(!drag||drag.id!==event.pointerId)return;
 if(!cancel)trackDrag(event);
 const current=takeDrag();
 clearRangePreviews();
 if(cancel){
  ignoredPointerUp=current.id;
  removeCardGhost();
  if(current.pose)world.unitDrag.land(current.pose);
 }else if(current.moved&&current.card!==undefined){
  const overRecycle=isOverElement($('mulligan-btn'),event.clientX,event.clientY);
  let result=null;
  if(overRecycle){
   result=await act({type:'mulliganCard',handIndex:current.card,index:current.card});
  }else{
   const dropPoint=world.arenaPoint(event.clientX,event.clientY);
   if(dropPoint){
    result=await act({type:'playCard',handIndex:current.card,index:current.card,x:dropPoint.x,z:dropPoint.z});
    if(current.context===dragContext&&result?.ok&&result.id){
     const u=battle.units.find(x=>x.id===result.id);
     if(u&&!u.rebirthLeft)world.unitDrag.deploy(u,dropPoint,true,battle.arena);
    }
   }
  }
  if(current.context!==dragContext)return;
  removeCardGhost();
  if(result?.ok){
   selectedCard=-1;
   if(result.id)selectedUnit=result.id;
  }
 }else if(!current.moved){
  removeCardGhost();
  if(current.aim!=null)await aimClick(current,event);
  else if(current.unit){
   const unit=battle.units.find(u=>u.id===current.unit);
   if(unit&&!clickCob(unit)){selectedUnit=unit.id;selectedCard=-1;mulliganMode=false;}
  }else if(current.board){
   const pt=world.arenaPoint(event.clientX,event.clientY)||world.boardPoint(event.clientX,event.clientY);
   await boardClick(pt,event);
  }else if(current.card!==undefined){
   await chooseCard(current.card);
  }
 }
 ui();
 frameSoon();
}

function ensureEnergyCells(){
 const host=$('energy-cells');
 const n=clashConfig().maxEnergy??10;
 if(!host||host.children.length===n)return;
 host.replaceChildren(...Array.from({length:n},(_,i)=>{
  const cell=document.createElement('div');
  cell.className='energy-cell';
  cell.dataset.cell=i;
  const fill=document.createElement('div');
  fill.className='energy-cell-fill';
  cell.append(fill);
  return cell;
 }));
}

function renderEnergyBar(energy,maxEnergy,stageInfo,previewCost=0){
 ensureEnergyCells();
 const clamped=Math.max(0,Math.min(maxEnergy,energy));
 const full=Math.floor(clamped+1e-6);
 setText($('energy-int'),String(full));
 setText($('energy-float'),`${clamped.toFixed(1)} / ${maxEnergy}`);
 const rateEl=$('energy-rate');
 setText(rateEl,`+${Number(stageInfo.rate).toFixed(2).replace(/\.?0+$/,'')}⚡/s`);
 setData(rateEl,'stage',stageInfo.key);

 const cells=$('energy-cells').children;
 const canAffordPreview=previewCost>0&&full>=previewCost;
 for(let i=0;i<cells.length;i++){
  const cell=cells[i];
  const pct=i<full?100:i===full?((clamped-full)*100):0;
  setStyle(cell.firstElementChild,'--cell-fill',`${pct.toFixed(1)}%`);
  cell.classList.toggle('is-full',i<full);
  const inPreview=previewCost>0&&(canAffordPreview?(i>=full-previewCost&&i<full):(i<previewCost));
  cell.classList.toggle('cost-preview',inPreview);
 }
}

function renderFortressSide(team,playerTeam){
 const f=battle.fortress?.[team];
 const isPlants=team==='plants';
 const prefix=isPlants?'plant':'zombie';
 const panel=$(isPlants?'plants-fortress':'zombies-fortress');
 const tag=$(isPlants?'plants-seat-tag':'zombies-seat-tag');
 panel?.classList.toggle('is-player',playerTeam===team);
 if(tag){
  setProp(tag,'hidden',!playerTeam);
  setText(tag,playerTeam===team?'我方':'敌方');
 }

  const maxCore=f?.coreMaxHp??f?.maxCoreHp??f?.core?.maxHp??clashConfig().coreHp??2400;
 const coreHp=f&&!battle.training?Math.max(0,Math.min(maxCore,Math.ceil(f.coreHp??f.core?.hp??maxCore))):maxCore;
 setText($(`${prefix}-core-hp`),String(coreHp));
 setText($(`${prefix}-core-max`),String(maxCore));
 setStyle($(`${prefix}-core-fill`),'width',`${Math.max(0,Math.min(100,(coreHp/Math.max(1,maxCore))*100)).toFixed(1)}%`);

 if(coreHp<prevCoreHp[team]&&battle.time>.2){
  panel?.classList.add('hit-flash');
  clearTimeout(panel._hitTimer);
  panel._hitTimer=setTimeout(()=>panel?.classList.remove('hit-flash'),220);
 }
 prevCoreHp[team]=coreHp;

 const towersHost=$(`${prefix}-towers`);
 const towers=f?.towers||[];
 for(let s=0;s<3;s++){
  const pip=towersHost?.children[s];
  if(!pip)continue;
  const tw=towers[s];
   const maxTw=tw?.maxHp??clashConfig().towerHp??1200;
   const hp=tw===undefined?maxTw:typeof tw==='number'?Math.max(0,Math.ceil(tw)):Math.max(0,Math.ceil(tw.hp??0));
  const alive=tw===undefined?true:(tw?.alive!==undefined?Boolean(tw.alive&&hp>0):hp>0);
  pip.classList.toggle('destroyed',!alive);
  const bar=pip.querySelector('.tower-mini-bar i');
  if(bar)setStyle(bar,'width',alive?`${Math.max(0,Math.min(100,(hp/Math.max(1,maxTw))*100)).toFixed(1)}%`:'0%');
  const txt=pip.querySelector('.tower-hp-text');
  if(txt)setText(txt,alive?String(hp):'💥已破');
  prevTowerHp[team][s]=hp;
 }
}

function renderSynergies(team){
 const host=$('synergy-bar');
 if(!host)return;
 const raw=team?battle.synergies?.[team]:null;
 let items=[];
 if(Array.isArray(raw)){
  items=raw;
 }else if(raw&&typeof raw==='object'){
  items=Object.entries(raw).map(([tag,v])=>typeof v==='object'?{tag,...v}:{tag,count:Number(v)});
 }
 const visible=items.filter(s=>(s.count??0)>0||(s.tier??0)>0||s.active);
 if(!visible.length){
  const sig='empty';
  if(host.dataset.sig!==sig){
   host.dataset.sig=sig;
   host.innerHTML=`<span class="synergy-placeholder">场上同流派满 2 / 4 名角色自动激活阵营羁绊增益</span>`;
  }
  return;
 }
 visible.sort((a,b)=>((b.tier??0)-(a.tier??0))||((b.count??0)-(a.count??0)));
 const sig=visible.map(s=>`${s.tag||s.id}:${s.count}:${s.tier}`).join('|');
 if(host.dataset.sig===sig)return;
 host.dataset.sig=sig;
 host.replaceChildren(...visible.map(s=>{
  const count=s.count??0;
  const tier=s.tier??(count>=4?2:count>=2?1:0);
  const chip=document.createElement('span');
  chip.className=`synergy-chip tier-${Math.min(2,tier)}`;
  const name=s.name||s.tagName||s.label||s.tag;
  const bonus=s.bonus||s.effect||s.description||(tier>=2?'4人满阶增益生效中':tier>=1?'2人羁绊增益生效中':'再上场同系激活');
  chip.title=`${name} (${count}) · ${bonus}`;
  chip.innerHTML=`<span>${s.icon||'✦'} ${name}</span><b>${count}/${count>=4?4:2}</b>`;
  return chip;
 }));
}

function renderNextAndControls(team,energy,playable){
 const cfg=clashConfig();
 const nextRaw=team?battle.nextCard?.[team]:null;
 const nextUnit=typeof nextRaw==='string'?nextRaw:nextRaw?.unit;
 const nextSlot=$('next-card-slot');
 const nextSig=nextUnit?`${nextUnit}:${has3DPortrait(nextUnit)?'3d':'2d'}`:'empty';
 if(nextSlot.dataset.sig!==nextSig){
  nextSlot.dataset.sig=nextSig;
  if(nextUnit){
   const m=metaFor(nextUnit,typeof nextRaw==='object'?nextRaw:null);
   nextSlot.innerHTML=`${portrait(nextUnit)}<div class="next-card-meta"><strong>${m.name}</strong><small>⚡ ${m.cost} · ${m.category==='spell'?'奇袭':m.tagName}</small></div>`;
  }else{
   nextSlot.innerHTML=`<span class="next-empty">等待发牌…</span>`;
  }
 }

 const deckRem=battle.deckRemaining?.[team]??battle.decks?.[team]?.length??12;
  setText($('deck-cycle-info'),`12 卡循环 · 已出 ${battle.cardsPlayed?.[team]??0} 张`);

 // Mulligan button
 const mCost=cfg.mulliganCost??1;
 const mCd=Math.max(0,(battle.mulliganReadyAt?.[team]??0)-(battle.time??0),battle.mulliganCooldown?.[team]??0);
 const canMulligan=playable&&energy>=mCost-1e-6&&mCd<=0.05;
 const mBtn=$('mulligan-btn');
 setProp(mBtn,'disabled',!canMulligan);
 mBtn.classList.toggle('active-mode',mulliganMode&&canMulligan);
 setText($('mulligan-cost'),mCd>0.05?`${mCd.toFixed(1)}s`:`${mCost}⚡`);
 setText($('mulligan-label'),mulliganMode?'点击手牌重抽':'换牌重抽');
 setText($('mulligan-sub'),mCd>0.05?'换牌冷却中':selectedCard>=0?'点击立即换当前牌':'点选或拖入手牌');

 // Commander Overdrive button
 const isZombie=team==='zombies';
 const ov=team?battle.overdrive?.[team]:null;
 const ovCost=ov?.cost??cfg.overdriveCost??3;
 const ovTotalCd=ov?.cooldown??cfg.overdriveCooldown??22;
 const ovCdLeft=Math.max(0,ov?.cooldownLeft??((ov?.readyAt??0)-(battle.time??0)));
 const ovActiveLeft=Math.max(0,ov?.activeLeft??((ov?.activeUntil??0)-(battle.time??0)));
 const canOverdrive=playable&&ovCdLeft<=0.05&&energy>=ovCost-1e-6;

 const ovBtn=$('overdrive-btn');
 ovBtn.classList.toggle('zombie-theme',isZombie);
 ovBtn.classList.toggle('is-ready',canOverdrive&&ovActiveLeft<=0);
 ovBtn.classList.toggle('is-active',ovActiveLeft>0.05);
 setProp(ovBtn,'disabled',!canOverdrive);

 setText($('overdrive-icon'),isZombie?'📯':'☀');
 setText($('overdrive-title'),isZombie?'亡灵号角':'阳光圣佑');
 setText($('overdrive-desc'),ovActiveLeft>0.05
  ?`战技生效中 · ${ovActiveLeft.toFixed(1)}s`
  :isZombie?'全军狂暴护盾 +35%移速攻速':'全军回血护盾 +30%攻速');
 setText($('overdrive-cost'),ovCdLeft>0.05?`${Math.ceil(ovCdLeft)}s`:`${ovCost}⚡`);

 const ringFg=$('overdrive-ring-fg');
 if(ringFg){
  const ratio=ovCdLeft>0.05?Math.min(1,ovCdLeft/Math.max(1,ovTotalCd)):0;
  setStyle(ringFg,'strokeDashoffset',(RING_CIRCUMFERENCE*ratio).toFixed(2));
 }

 return {canMulligan};
}

function renderHand(team,energy,playable,canMulligan){
 if(drag)return;
 cardView??=new CardView($('cards'),{
  portrait,
  has3D:has3DPortrait,
  metaFor,
  onKeyboard:i=>chooseCard(i),
  onMulligan:i=>act({type:'mulliganCard',handIndex:i,index:i}),
  onPointer:(e,i,el)=>{
   const unit=getHandUnit(battle,battle.playerTeam,i);
   if(e.button!==0||!e.isPrimary||drag||busy||cobAim!==null||el.disabled||!unit)return;
   if(mulliganMode){
    e.preventDefault();
    act({type:'mulliganCard',handIndex:i,index:i});
    return;
   }
   world.actors.ensureCatalogPack?.(unit);
   drag={card:i,x:e.clientX,y:e.clientY,id:e.pointerId,button:el,moved:false,context:dragContext};
   el.setPointerCapture(e.pointerId);
   e.preventDefault();
  },
 });

 const hand=getHand(battle,team);
 const evolveMap=getBoardEvolveMap(battle,team);
 cardView.update(hand,{
  selected:selectedCard,
  disabled:!playable,
  names:cardNames,
  energy,
  evolveMap,
  mulliganMode,
  canMulligan,
 });
}

function renderRoomWaiting(){
 const overlay=$('room-waiting-overlay');
 const room=battle.room;
 const show=Boolean(remote&&battle.phase==='waiting'&&!battle.training);
 setProp(overlay,'hidden',!show);
 if(!show)return;

 const code=remote.code||room?.code||'------';
 const joined=room?.joined??1;
 const isHost=Boolean(room?.host);
 setText($('waiting-room-code'),code);
 setText($('waiting-seat-count'),`${joined}/2 人`);

 for(const btn of $('room-side-picker').querySelectorAll('[data-room-side]')){
  btn.setAttribute('aria-pressed',String(btn.dataset.roomSide===roomChosenSide));
 }

 const deckFaction=roomChosenSide==='zombies'?'zombies':'plants';
 const archetypes=getArchetypes(deckFaction);
 const activeId=selectedDecks[deckFaction];
 const listHost=$('room-deck-list');
 const sig=`${deckFaction}:${activeId}:${customDecks[deckFaction].join(',')}`;
 if(listHost.dataset.sig!==sig){
  listHost.dataset.sig=sig;
  const items=archetypes.map(d=>{
   const id=d.id??d.key;
   const cards=d.cards??d.units??[];
   const avg=(cards.reduce((s,u)=>s+metaFor(u).cost,0)/Math.max(1,cards.length)).toFixed(1);
   const btn=document.createElement('button');
   btn.type='button';
   btn.className='room-deck-item'+(activeId===id?' active':'');
   btn.innerHTML=`<strong>${d.name} · 均费${avg}⚡</strong><small>${d.summary||d.description||'12张精选战术流派'}</small>`;
   btn.onclick=async()=>{
    selectedDecks[deckFaction]=id;
    saveDeckStorage();
    renderRoomWaiting();
    await syncRoomPreMatchLoadout();
   };
   return btn;
  });
  const customCards=customDecks[deckFaction];
  const customAvg=(customCards.reduce((s,u)=>s+metaFor(u).cost,0)/Math.max(1,customCards.length)).toFixed(1);
  const cBtn=document.createElement('button');
  cBtn.type='button';
  cBtn.className='room-deck-item'+(activeId==='custom'?' active':'');
  cBtn.innerHTML=`<strong>🛠 自定义 12 卡组 · 均费${customAvg}⚡</strong><small>${customCards.slice(0,4).map(u=>cardNames[u]?.name||u).join('、')} 等12张</small>`;
  cBtn.onclick=async()=>{
   selectedDecks[deckFaction]='custom';
   saveDeckStorage();
   renderRoomWaiting();
   await syncRoomPreMatchLoadout();
  };
  items.push(cBtn);
  listHost.replaceChildren(...items);
 }

 const seatsInfo=room?.seats||battle.seatsInfo;
 const sideLabel=s=>s==='plants'?'🌿植物':s==='zombies'?'💀僵尸':'🎲随机';
 if(seatsInfo){
  const h=seatsInfo.host||{},g=seatsInfo.guest;
  $('room-seats-summary').innerHTML=`<div>房主 (P1)：${sideLabel(h.side||h.team)}${h.deckName?` · ${h.deckName}`:''}</div><div>挑战者 (P2)：${g?`${sideLabel(g.side||g.team)}${g.deckName?` · ${g.deckName}`:''}`:'等待加入…'}</div>`;
 }else{
  setText($('room-seats-summary'),joined===2
   ?`双方玩家已就位！你的偏好：${sideLabel(roomChosenSide)} · 出战卡组：${activeDeckPayload(deckFaction).name}`
   :`等待第 2 名玩家输入房间码 ${code} 加入，或点击上方「同机一键开新窗口联机」！`);
 }

 const startBtn=$('room-start-btn');
 setProp(startBtn,'disabled',!(isHost&&joined>=2));
 setText(startBtn,isHost
  ?(joined>=2?'🔥 开始 3D 双人对决 ▶':'等待第 2 名玩家加入…')
  :'✓ 已入房就绪 · 等待房主开战…');
}

function pickP2(i){
 if(!battle.hotseat||!canPlayHand())return;
 const team=opp(battle.playerTeam);
 if(!battle.hands?.[team]?.[i])return;
 p2Selected=p2Selected===i?-1:i;
 selectedCard=-1;mulliganMode=false;selectedUnit=null;
 if(p2Selected<0)clearRangePreviews();
 ui();frameSoon();
}

function ui(){
 if(!world)return;
 const t=battle.playerTeam,training=battle.training,room=battle.room;
 const waiting=battle.phase==='waiting',finished=battle.phase==='finished';
 const overtime=battle.phase==='overtime';
 const playable=canPlayHand();

 if(cobAim!==null&&(finished||battle.newsBlackout?.landed||cobReadiness(battle,battle.units.find(u=>u.id===cobAim&&u.team===t))))setCobAim(null);
 world.setPerspective(t||'plants');

 document.querySelector('.match-hud')?.classList.toggle('is-training',Boolean(training));
 renderFortressSide('plants',t);
 renderFortressSide('zombies',t);

 setText($('plant-crowns'),String(getTeamCrowns(battle,'plants')));
 setText($('zombie-crowns'),String(getTeamCrowns(battle,'zombies')));

 const stageInfo=getEnergyStageInfo(battle);
 const stageBadge=$('energy-stage-badge');
 setData(stageBadge,'stage',stageInfo.key);
 setText(stageBadge,training?'3D 技能靶场':waiting?'等待开战':stageInfo.label);

 let remSecs=0;
 if(typeof battle.timeLeft==='number')remSecs=Math.max(0,battle.timeLeft);
 else if(typeof battle.matchTimeLeft==='number')remSecs=Math.max(0,battle.matchTimeLeft);
 else if(typeof battle.phaseTimeLeft==='number')remSecs=Math.max(0,battle.phaseTimeLeft);
 else{
  const limit=overtime?240:180;
  remSecs=Math.max(0,limit-(battle.combatTime??0));
 }
  if(battle.phase==='mulligan')remSecs=battle.openingMulligan?.timeLeft??0;
 const cs=Math.ceil(remSecs);
 setText($('clock'),training?'靶场':`${String(Math.floor(cs/60)).padStart(2,'0')}:${String(cs%60).padStart(2,'0')}`);
 $('clock').classList.toggle('clock-urgent',!training&&(overtime||battle.phase==='combat'&&remSecs<=30));
 setText($('stage-next'),training?'':nextStageInfo(battle));

  setText($('phase-label'),training?'3D 独立技能演示':waiting?'双人准备室':battle.phase==='mulligan'?'起手调度':finished?'对局结束':paused?'已暂停':overtime?'绝杀加时 · 下一冠即胜':battle.hotseat?'同屏双人 · 实时交锋':'实时卡牌交锋');
 setText($('team-label'),waiting?'WAITING FOR KICKOFF':t==='zombies'?'ZOMBIES / 僵尸破城军':'PLANTS / 植物守护军');
 setText($('mission-text'),training?'右侧自由切换 1–5★ 星级与动作预览':waiting?'双方挑选阵营与 12 张战术卡组，房主一键开战':overtime?'绝杀加时！率先攻破任一防区塔或主基地核心立即获胜':'拖放手牌入场 · 同名卡落在友军身上进化 ★+1 · 奇袭卡全图瞬发');

  const oppCount=battle.opponentHandCount??(t?battle.hands?.[opp(t)]?.length:4)??4;
 const oppEnergy=t?(battle.energy?.[opp(t)]??0):0;
 setText($('opponent-info'),remote
  ?`房间 ${remote.code} · ${room?.joined??1}/2 人 · 敌方手牌 ${oppCount} 张`
  :battle.hotseat?`同屏双人 · P2 手牌 ${oppCount} 张`:`战术卡牌 AI · 敌方手牌 ${oppCount} 张`);
 const oe=$('opponent-energy');
 setProp(oe,'hidden',!t||waiting);
 setText(oe.querySelector('b'),`敌方 ⚡ ${oppEnergy.toFixed(1)}`);
 setStyle(oe.querySelector('i'),'width',`${Math.min(100,oppEnergy/(clashConfig().maxEnergy??10)*100)}%`);
 const cb=t?(battle.comeback?.[t]??0):0;
 setProp($('comeback-chip'),'hidden',!(cb>0));
 setText($('comeback-chip'),`🔥 逆境之怒 +${Math.round(cb*100)}%`);

 renderSynergies(t);

 const energy=getTeamEnergy(battle,t);
  const maxEnergy=clashConfig().maxEnergy??10;
 const previewIdx=drag?.card??(selectedCard>=0?selectedCard:hoveredCard);
 const previewUnit=previewIdx>=0?getHandUnit(battle,t,previewIdx):null;
 const previewCost=mulliganMode?1:(previewUnit?metaFor(previewUnit,getHand(battle,t)[previewIdx]).cost:0);
 renderEnergyBar(energy,maxEnergy,stageInfo,playable?previewCost:0);

 const {canMulligan}=renderNextAndControls(t,energy,playable);
 renderHand(t,energy,playable,canMulligan);

 setProp($('pause'),'disabled',Boolean(remote&&!training));
 setText($('pause'),paused?'▶':'Ⅱ');
 setAttr($('pause'),'aria-label',paused?'继续':'暂停');

  setText($('mode-label'),remote?`1V1 ONLINE · ${remote.code}`:battle.hotseat?'1V1 HOT-SEAT · P1 视角':'SOLO VS AI');
 setText($('room-info'),waiting?(room?.host?'房主可开始对决':'等待房主开始'):overtime?'绝杀加时 · 率先破塔即胜':'破塔得冠 · 碎核即胜');
 renderMulligan($('mulligan-overlay'),battle,localTeams(),{
  portrait,
  onToggle:(team,i)=>act({type:'mulliganCard',team,handIndex:i,index:i}),
  onConfirm:team=>act({type:'confirmMulligan',team}),
 });
 renderP2Bar($('p2-bar'),battle,battle.hotseat?opp(t):null,{
  portrait,
  selected:p2Selected,
  onPick:i=>pickP2(i),
  onOverdrive:()=>act({type:'castOverdrive',team:opp(battle.playerTeam)}),
 });

 const startEl=$('start');
 setProp(startEl,'hidden',!waiting);
  setProp(startEl,'disabled',!(waiting&&room?.host&&(room?.joined??0)>=2));
 setText(startEl,room?.host?'开始对决 ▶':'等待房主');

 const u=battle.units.find(unit=>unit.id===selectedUnit&&unit.hp>0);
 if(cobAim!==null){
  setText($('battle-note-text'),'玉米加农炮瞄准中：点击战场任意落点发射重炮 · ESC 或右键取消');
 }else{
  setText($('battle-note-text'),training
   ?'独立 3D 技能演示中，点击右侧「返回卡牌对战」恢复原战局'
    :battle.hotseat?'P1：下方手牌按槽号自动出牌，Q 战技· P2：点上方手牌再点战场（7–0 / P）':'拖放手牌部署 · 同名卡拖到友军身上进化 ★+1 · 4 秒内同流派连出返 1⚡');
 }

 if(u){
  const nm=PLANTS[u.kind]?.name||ZOMBIES[u.type]?.name;
  const mpTxt=(u.maxMp??0)>0?` · MP ${Math.floor(u.mp??0)}/${u.maxMp}`:'';
  const shTxt=(u.shield??0)>0?` · 护甲 ${Math.ceil(u.shield)}`:'';
  setText($('context-hint'),`已选中：${nm} · ${u.star}★ · HP ${Math.ceil(u.hp)}/${Math.ceil(u.maxHp)}${shTxt}${mpTxt} · 射程 ${autoAttackRange(u).toFixed(1)}${u.team===t&&(u.star??1)<5?'（拖入同名手牌可进化升星！）':''}`);
 }else if(selectedCard>=0&&t){
  const unit=getHandUnit(battle,t,selectedCard);
  const m=unit?metaFor(unit,getHand(battle,t)[selectedCard]):null;
  setText($('context-hint'),m
   ?`已选 [${m.name} · ⚡${m.cost}]：${m.category==='spell'?'瞬发奇袭卡，可点击全图任意坐标立即施放！':'点击己方领地召唤，或点击场上同名友军直接进化 ★+1！'} ${m.description}`
   :'点击战场目标位置投放卡牌');
 }else{
  setText($('context-hint'),'按 1–5 自动打出对应手牌；拖放或点牌后点战场可指定落点，同名卡投到友军身上可进化。');
 }

 renderRoomWaiting();
 library?.update();
}

/* =========================================================
   Pre-Match Lobby & Custom 12-Card Deck Builder UI
   ========================================================= */
function setChosenFaction(faction){
 chosenFaction=['plants','zombies','random'].includes(faction)?faction:'plants';
 $('team-select').value=chosenFaction;
 for(const card of $('faction-cards').querySelectorAll('[data-faction]')){
  const active=card.dataset.faction===chosenFaction;
  card.classList.toggle('active',active);
  card.setAttribute('aria-pressed',String(active));
 }
 if(chosenFaction==='plants'||chosenFaction==='zombies'){
  lobbyDeckFaction=chosenFaction;
 }
 renderLobbyDecks();
}

function miniCardChipsHtml(cards){
 return cards.slice(0,12).map(unit=>{
  const m=metaFor(unit);
  return `<span class="mini-card-chip" title="${m.name} (⚡${m.cost} · ${m.tagName})">
   <b class="mini-chip-cost">⚡${m.cost}</b>
   ${portrait(unit)}
   <span class="mini-chip-name">${m.name}</span>
  </span>`;
 }).join('');
}

function renderLobbyDecks(){
 for(const tab of $('deck-faction-tabs').querySelectorAll('[data-deck-faction]')){
  tab.setAttribute('aria-pressed',String(tab.dataset.deckFaction===lobbyDeckFaction));
 }
 const host=$('archetype-list');
 const archetypes=getArchetypes(lobbyDeckFaction);
 const activeId=selectedDecks[lobbyDeckFaction];

 const cardsEl=archetypes.map(d=>{
  const id=d.id??d.key;
  const cards=normalizeDeck(d.cards??d.units,lobbyDeckFaction);
  const avg=(cards.reduce((s,u)=>s+metaFor(u).cost,0)/Math.max(1,cards.length)).toFixed(1);
  const badge=d.badge||d.tagName||d.tag||'推荐流派';
  const summary=d.summary||d.description||'攻守兼备的 12 张精选战术编队。';
  const el=document.createElement('button');
  el.type='button';
  el.className='archetype-card'+(activeId===id?' active':'');
  el.setAttribute('role','radio');
  el.setAttribute('aria-checked',String(activeId===id));
  el.innerHTML=`
   <div class="archetype-top">
    <span class="archetype-title-wrap">
     <span class="archetype-badge">${badge}</span>
     <strong>${d.name}</strong>
    </span>
    <span class="archetype-avg">均费 ${avg}⚡</span>
   </div>
   <p class="archetype-summary">${summary}</p>
   <div class="archetype-chips">${miniCardChipsHtml(cards)}</div>`;
  el.onclick=()=>{
   selectedDecks[lobbyDeckFaction]=id;
   saveDeckStorage();
   renderLobbyDecks();
  };
  return el;
 });

 // Custom 12-card deck entry
 const cCards=normalizeDeck(customDecks[lobbyDeckFaction],lobbyDeckFaction);
 const cAvg=(cCards.reduce((s,u)=>s+metaFor(u).cost,0)/Math.max(1,cCards.length)).toFixed(1);
 const customEl=document.createElement('button');
 customEl.type='button';
 customEl.className='archetype-card custom-archetype'+(activeId==='custom'?' active':'');
 customEl.setAttribute('role','radio');
 customEl.setAttribute('aria-checked',String(activeId==='custom'));
 customEl.innerHTML=`
  <div class="archetype-top">
   <span class="archetype-title-wrap">
    <span class="archetype-badge">自定义编队</span>
    <strong>我的专属 12 张战术卡组</strong>
   </span>
   <span class="archetype-avg">均费 ${cAvg}⚡ · 点击选用</span>
  </div>
  <p class="archetype-summary">自由从全部 ${lobbyDeckFaction==='plants'?'53 名 3D 植物':'34 名 3D 僵尸'} 中混搭召唤主力与瞬发奇袭卡（点击右上角「自定义 12 张卡组」随时换牌）。</p>
  <div class="archetype-chips">${miniCardChipsHtml(cCards)}</div>`;
 customEl.onclick=()=>{
  selectedDecks[lobbyDeckFaction]='custom';
  saveDeckStorage();
  renderLobbyDecks();
 };
 cardsEl.push(customEl);

 host.replaceChildren(...cardsEl);
}

function renderLobbyUI(){
 setChosenFaction(chosenFaction);
}

function openDeckBuilder(faction=lobbyDeckFaction){
 builderFaction=faction==='zombies'?'zombies':'plants';
 const active=activeDeckPayload(builderFaction);
 builderCards=[...(selectedDecks[builderFaction]==='custom'?customDecks[builderFaction]:active.cards)];
 builderSwapIndex=-1;
 builderCategory='all';
 builderSearch='';
 $('roster-search').value='';
 syncBuilderPresets();
 renderDeckBuilder();
 if(!$('deck-builder').open)$('deck-builder').showModal();
}

function syncBuilderPresets(){
 const sel=$('builder-preset-select');
 const archetypes=getArchetypes(builderFaction);
 sel.innerHTML=`<option value="">从推荐流派载入模板…</option>`+
  archetypes.map(d=>`<option value="${d.id??d.key}">载入：${d.name}</option>`).join('');
}

function renderDeckBuilder(){
 for(const tab of $('builder-faction-tabs').querySelectorAll('[data-builder-faction]')){
  tab.setAttribute('aria-pressed',String(tab.dataset.builderFaction===builderFaction));
 }
 for(const btn of $('roster-filters').querySelectorAll('[data-cat-filter]')){
  btn.setAttribute('aria-pressed',String(btn.dataset.catFilter===builderCategory));
 }

 const count=builderCards.length;
 const avg=count?(builderCards.reduce((s,u)=>s+metaFor(u).cost,0)/count).toFixed(1):'0.0';
 const spells=builderCards.filter(u=>metaFor(u).category==='spell').length;
 $('builder-count-badge').textContent=`${count} / 12`;
 $('builder-avg-cost').textContent=`${avg} ⚡`;
 $('builder-mix-summary').textContent=count===12
  ?`主力/辅助 ${12-spells} 张 · 瞬发奇袭 ${spells} 张（点选卡槽可指定替换位，或直接点 × 移除）`
  :`还需选入 ${12-count} 张角色卡凑满 12 张出战卡组`;
  const check=validateDeck(builderFaction,builderCards,getCardMeta);
 if(count===12&&!check.ok)$('builder-mix-summary').textContent='⚠ '+check.errors.join('；');
 $('builder-mix-summary').classList.toggle('builder-invalid',count===12&&!check.ok);
 $('save-custom-deck').disabled=count!==12||!check.ok;

 // 12 deck slots
 const slotsHost=$('custom-deck-slots');
 slotsHost.replaceChildren(...Array.from({length:12},(_,i)=>{
  const unit=builderCards[i];
  const btn=document.createElement('button');
  btn.type='button';
  if(!unit){
   btn.className='deck-slot-tile empty';
   btn.textContent=`空卡槽 #${i+1}`;
   btn.onclick=()=>{builderSwapIndex=-1;renderDeckBuilder();};
   return btn;
  }
  const m=metaFor(unit);
  btn.className='deck-slot-tile'+(builderSwapIndex===i?' swap-focus':'');
  btn.title=builderSwapIndex===i?'再次点击移除此卡，或点击下方卡池替换此槽':'点击选中替换，或点右侧 × 移除';
  btn.innerHTML=`
   ${portrait(unit)}
   <span class="slot-tile-info">
    <strong>${m.name}</strong>
     <small>⚡${m.cost} · ${m.category==='spell'?'奇袭':m.tagName}</small>
    </span>${rarityBadge(getCardMeta(unit))}
   <span class="slot-remove-x" data-remove-slot="${i}" aria-hidden="true">×</span>`;
  btn.onclick=e=>{
   if(e.target.closest('[data-remove-slot]')||builderSwapIndex===i){
    builderCards.splice(i,1);
    builderSwapIndex=-1;
   }else{
    builderSwapIndex=i;
   }
   renderDeckBuilder();
  };
  return btn;
 }));

 // Full roster grid (53 plants or 34 zombies)
 const poolKeys=builderFaction==='zombies'?ZOMBIE_KEYS:PLANT_KEYS;
 const q=builderSearch.trim().toLowerCase();
 const filtered=poolKeys.filter(unit=>{
  const m=metaFor(unit);
  if(builderCategory!=='all'&&m.category!==builderCategory)return false;
  if(q&&!`${m.name} ${m.tagName} ${m.role} ${unit}`.toLowerCase().includes(q))return false;
  return true;
 });

 const grid=$('custom-roster-grid');
 grid.replaceChildren(...filtered.map(unit=>{
  const m=metaFor(unit);
  const idxInDeck=builderCards.indexOf(unit);
  const inDeck=idxInDeck>=0;
  const btn=document.createElement('button');
  btn.type='button';
  btn.className='pool-card-btn'+(inDeck?' in-deck':'');
  btn.dataset.poolUnit=unit;
  btn.title=m.description||m.name;
  btn.innerHTML=`
   <span class="pool-card-cost">⚡${m.cost}</span>${rarityBadge(getCardMeta(unit))}
   ${inDeck?'<span class="pool-card-check">✓已选</span>':''}
   ${portrait(unit)}
   <strong>${m.name}</strong>
   <small>${m.category==='spell'?'☄ 瞬发奇袭':m.tagName}</small>`;
  btn.onclick=()=>{
   if(inDeck){
    builderCards.splice(idxInDeck,1);
    if(builderSwapIndex===idxInDeck)builderSwapIndex=-1;
   }else if(builderCards.length<12){
    builderCards.push(unit);
   }else if(builderSwapIndex>=0&&builderSwapIndex<12){
    builderCards[builderSwapIndex]=unit;
    builderSwapIndex=-1;
   }else{
    toast('卡组已满 12 张！先点击上方某张卡牌移除或选中替换。');
    return;
   }
   renderDeckBuilder();
  };
  return btn;
 }));
}

function renderEmotePopover(){
 const pop=$('emote-popover');
 if(!pop)return;
 pop.replaceChildren(...getEmotes().map(e=>{
  const btn=document.createElement('button');
  btn.type='button';
  btn.className='emote-option';
  btn.dataset.emote=e.id;
  btn.innerHTML=`<span class="emote-emoji">${e.emoji}</span><span>${e.text}</span>`;
  btn.onclick=()=>{
   pop.hidden=true;
   $('emote-btn').setAttribute('aria-expanded','false');
   act({type:'emote',emoteId:e.id,id:e.id});
  };
  return btn;
 }));
}

function bindVisualComfort(){
 const flashes=$('reduce-flashes'),shake=$('reduce-shake');
 const update=()=>{world.setVisualComfort({reduceFlashes:flashes.checked,reduceShake:shake.checked});frameSoon();};
 flashes.onchange=shake.onchange=update;
 update();
}

function renderBlackout(){
 const screen=$('news-blackout');
 const blocked=(battle.phase==='combat'||battle.phase==='overtime')&&Boolean(battle.newsBlackout?.landed);
 if(screen.hidden===blocked){screen.hidden=!blocked;document.querySelector('.app').inert=blocked;}
 if(blocked)screen.style.opacity=newspaperDarkness(battle.newsBlackout,battle.time);
}

// Opt-in frame cost probe: __garden.perf.start(); …; __garden.perf.report()
const perfProbe={on:false,frames:0,steps:0,sim:0,ui:0,world:0,events:0,
 start(){Object.assign(this,{on:true,frames:0,steps:0,sim:0,ui:0,world:0,events:0});},
 report(){const f=Math.max(1,this.frames),r=v=>Number((v/f).toFixed(3));
  return {frames:this.frames,stepsPerFrame:r(this.steps),simMs:r(this.sim),eventsMs:r(this.events),uiMs:r(this.ui),worldMs:r(this.world),units:battle.units.length};}};
function frame(now){
 raf=0;
 const elapsed=last?Math.min(.1,(now-last)/1000):0;
 last=now;
 const dt=paused?0:elapsed;
 const probe=perfProbe.on,t0=probe?performance.now():0;
 if((!remote||battle.training)&&!paused){
  acc+=dt;
  while(acc>=1/60){
   battle.step(1/60);
   acc-=1/60;
   if(probe)perfProbe.steps++;
  }
 }
 const t1=probe?performance.now():0;
 const es=[...extraEvents.splice(0),...battle.drain()];
 events(es);
 const t2=probe?performance.now():0;
 ui();
 const t3=probe?performance.now():0;
 world.update(battle,es,dt,selectedUnit,elapsed);
 renderBlackout();
 if(probe){
  const t4=performance.now();
  perfProbe.frames++;perfProbe.sim+=t1-t0;perfProbe.events+=t2-t1;perfProbe.ui+=t3-t2;perfProbe.world+=t4-t3;
 }
 frameSoon();
}

async function init(){
 try{
  initDeckStorage();
  renderLobbyUI();
  renderEmotePopover();

  world=new GardenRenderer($('arena'));
  await world.load();
  portraitsReady=true;

  library=new Library({
   get battle(){return battle;},
   get team(){return hasChosenTeam?(saved||battle).playerTeam:null;},
   portrait,
   enterTrial,
   exitTrial,
   frame:frameSoon,
  });

  // Refresh 3D portraits across Lobby, Hand & Almanac once WebGL & 3D rigs are loaded!
  renderLobbyDecks();
  library.render();
  $('loader').hidden=true;

  const quality=()=>{world.setQuality($('quality').value,reduced.matches);frameSoon();};
  $('quality').onchange=quality;
  reduced.addEventListener('change',quality);
  quality();
  bindVisualComfort();

  const arena=$('arena');
  arena.onpointerdown=beginArenaGesture;
  arena.onpointermove=e=>{
   if(cobAim!==null)aimPoint(e.clientX,e.clientY);
   else if(!drag&&selectedCard>=0){
    showCardPreview(world.arenaPoint(e.clientX,e.clientY),selectedCard);
   }else if(!drag&&p2Selected>=0&&battle.hotseat){
    showCardPreview(world.arenaPoint(e.clientX,e.clientY),p2Selected,opp(battle.playerTeam));
   }
  };
  arena.onpointerleave=()=>{
   if(cobAim!==null)world.cob.preview(null,0);
   else if(!drag)clearRangePreviews();
  };

  $('cards').addEventListener('pointerover',e=>{
   const card=e.target.closest('[data-card]');
   hoveredCard=card?Number(card.dataset.card):-1;
   ui();
  });
  $('cards').addEventListener('pointerleave',()=>{
   hoveredCard=-1;
   ui();
  });

  // Lobby bindings
  $('team-select').onchange=e=>setChosenFaction(e.target.value);
  $('faction-cards').onclick=e=>{
   const btn=e.target.closest('[data-faction]');
   if(btn)setChosenFaction(btn.dataset.faction);
  };
  $('deck-faction-tabs').onclick=e=>{
   const btn=e.target.closest('[data-deck-faction]');
   if(btn){
    lobbyDeckFaction=btn.dataset.deckFaction;
    renderLobbyDecks();
   }
  };

  $('open-deck-builder').onclick=()=>openDeckBuilder(lobbyDeckFaction);
  $('room-open-deck-builder').onclick=()=>openDeckBuilder(roomChosenSide==='zombies'?'zombies':'plants');
  $('close-deck-builder').onclick=()=>$('deck-builder').close();
  $('cancel-deck-builder').onclick=()=>$('deck-builder').close();
  $('builder-faction-tabs').onclick=e=>{
   const btn=e.target.closest('[data-builder-faction]');
   if(btn&&btn.dataset.builderFaction!==builderFaction){
    builderFaction=btn.dataset.builderFaction;
    builderCards=[...customDecks[builderFaction]];
    builderSwapIndex=-1;
    syncBuilderPresets();
    renderDeckBuilder();
   }
  };
  $('builder-preset-select').onchange=e=>{
   const id=e.target.value;
   if(!id)return;
   const found=getArchetypes(builderFaction).find(d=>(d.id??d.key)===id);
   if(found){
    builderCards=normalizeDeck(found.cards??found.units,builderFaction);
    builderSwapIndex=-1;
    renderDeckBuilder();
   }
   e.target.value='';
  };
  $('roster-filters').onclick=e=>{
   const btn=e.target.closest('[data-cat-filter]');
   if(btn){
    builderCategory=btn.dataset.catFilter;
    renderDeckBuilder();
   }
  };
  $('roster-search').oninput=e=>{
   builderSearch=e.target.value;
   renderDeckBuilder();
  };
  $('save-custom-deck').onclick=async()=>{
   if(builderCards.length!==12)return;
   customDecks[builderFaction]=normalizeDeck(builderCards,builderFaction);
   selectedDecks[builderFaction]='custom';
   lobbyDeckFaction=builderFaction;
   saveDeckStorage();
   $('deck-builder').close();
   renderLobbyDecks();
   renderRoomWaiting();
   if(remote&&battle.phase==='waiting')await syncRoomPreMatchLoadout();
   toast(`已保存并启用 ${builderFaction==='plants'?'植物':'僵尸'}自定义 12 卡组！`);
  };

  // Match & Room bindings
  $('single-play').onclick=()=>startSoloMatch();
  $('hotseat-play').onclick=()=>startLocalMatch({hotseat:true});
  const openRules=()=>{$('rules-body').innerHTML=rulesHtml();if(!$('rules-panel').open)$('rules-panel').showModal();};
  $('rules-btn').onclick=openRules;
  $('welcome-rules').onclick=openRules;
  $('close-rules').onclick=()=>$('rules-panel').close();
  $('rules-panel').addEventListener('click',e=>{if(e.target===$('rules-panel'))$('rules-panel').close();});
  $('create-room').onclick=()=>connect('create');
  $('create-dual-window').onclick=()=>connect('create','',{openDual:true});
  $('join-room').onclick=()=>connect('join');
  $('room-code').onkeydown=e=>{if(e.key==='Enter')connect('join');};

  $('copy-room-code').onclick=async()=>{
   const code=remote?.code;
   if(!code)return;
   const link=buildJoinUrl(code);
   try{
    await navigator.clipboard.writeText(link);
    toast(`已复制房间码 ${code} 与一键加入链接！`);
   }catch{
    toast(`房间码：${code}（链接：?join=${code}）`);
   }
  };
  $('open-dual-window').onclick=()=>{if(remote?.code)openSecondPlayerWindow(remote.code);};
  $('room-side-picker').onclick=async e=>{
   const btn=e.target.closest('[data-room-side]');
   if(!btn)return;
   roomChosenSide=btn.dataset.roomSide;
   renderRoomWaiting();
   await syncRoomPreMatchLoadout();
  };
  $('leave-room-btn').onclick=lobby;

  const triggerStart=async()=>{
   const r=await act({type:'start',mode:'clash'});
   if(r?.ok){paused=false;frameSoon();}
  };
  $('room-start-btn').onclick=triggerStart;
  $('start').onclick=triggerStart;

  $('new-match').onclick=lobby;
  $('restart').onclick=lobby;
  $('again').onclick=lobby;
  $('rematch-quick').onclick=async()=>{
   if(remote){
    const r=await act({type:'rematch'});
    if(r?.ok){if($('result').open)$('result').close();shown=false;toast(r.waiting?'已申请再战，等待对手同意…':'再战开始！双方交换阵营');}
    return;
   }
   if($('result').open)$('result').close();
   startLocalMatch(lastLocalConfig?{...lastLocalConfig,team:lastLocalConfig.hotseat?opp(lastLocalConfig.team):lastLocalConfig.team}:{});
  };

  // Command Deck Tactical Controls
  $('mulligan-btn').onclick=async()=>{
   if(drag)return;
   if(selectedCard>=0){
    await act({type:'mulliganCard',handIndex:selectedCard,index:selectedCard});
   }else{
    mulliganMode=!mulliganMode;
    ui();
   }
  };
  $('overdrive-btn').onclick=()=>act({type:'castOverdrive'});

  // Emote popover
  $('emote-btn').onclick=e=>{
   e.stopPropagation();
   const pop=$('emote-popover');
   const nextHidden=!pop.hidden;
   pop.hidden=nextHidden;
   $('emote-btn').setAttribute('aria-expanded',String(!nextHidden));
  };
  document.addEventListener('click',e=>{
   const pop=$('emote-popover');
   if(pop&&!pop.hidden&&!e.target.closest('.emote-widget')){
    pop.hidden=true;
    $('emote-btn').setAttribute('aria-expanded','false');
   }
  });

  $('pause').onclick=()=>setPause(!paused);
  $('welcome-trial').onclick=()=>{$('welcome').close();library.show('plants');};
  $('welcome-zombies').onclick=()=>{$('welcome').close();library.show('zombies');};
  $('sound').onclick=()=>{
   world.effects.setSound(!world.effects.sound);
   $('sound').textContent='音效 '+(world.effects.sound?'开':'关');
  };

  // Global pointer & keyboard gestures
  document.addEventListener('contextmenu',e=>{
   if(cobAim!==null){e.preventDefault();setCobAim(null);ui();return;}
   if(selectedCard>=0||p2Selected>=0||mulliganMode){e.preventDefault();selectedCard=-1;p2Selected=-1;mulliganMode=false;clearRangePreviews();ui();}
  });
  document.addEventListener('pointermove',trackDrag);
  document.addEventListener('pointerdown',e=>{if(e.pointerId===ignoredPointerUp)ignoredPointerUp=null;},true);
  document.addEventListener('pointerup',e=>{if(e.pointerId===ignoredPointerUp){ignoredPointerUp=null;return;}endDrag(e);});
  document.addEventListener('pointercancel',e=>endDrag(e,true));
  document.addEventListener('lostpointercapture',e=>endDrag(e,true));

  document.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&cobAim!==null){e.preventDefault();setCobAim(null);ui();return;}
   if(e.key==='Escape'&&drag){endDrag({pointerId:drag.id},true);return;}
   if(e.target.closest('input,select,textarea')||$('welcome').open||$('deck-builder').open||$('result').open||$('rules-panel').open)return;
   if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();setPause(!paused);}
   if(/^[1-5]$/.test(e.key)){
    if(e.repeat||e.isComposing||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    if(e.target.isContentEditable||e.target.closest('[role="textbox"],[role="menu"],#library')||
       document.querySelector('details.visual-comfort[open]')||!$('emote-popover').hidden)return;
    e.preventDefault();
    quickPlayCard(Number(e.key)-1);
    return;
   }
   if(battle.hotseat&&/^[7890]$/.test(e.key))pickP2(e.key==='0'?3:Number(e.key)-7);
   if(battle.hotseat&&(e.key==='p'||e.key==='P'))act({type:'castOverdrive',team:opp(battle.playerTeam)});
   if(e.key==='q'||e.key==='Q')act({type:'castOverdrive'});
   if(e.key==='r'||e.key==='R'){
    if(selectedCard>=0)act({type:'mulliganCard',handIndex:selectedCard,index:selectedCard});
    else{mulliganMode=!mulliganMode;ui();}
   }
   if(e.key==='e'||e.key==='E'){
    const pop=$('emote-popover');
    pop.hidden=!pop.hidden;
    $('emote-btn').setAttribute('aria-expanded',String(!pop.hidden));
   }
   if(e.key==='Escape'){
    selectedCard=-1;
    p2Selected=-1;
    selectedUnit=null;
    mulliganMode=false;
    $('emote-popover').hidden=true;
    clearRangePreviews();
    ui();
   }
  });

  document.addEventListener('visibilitychange',()=>{
   if(document.hidden){clearDrag();if(!remote)paused=true;}
   last=performance.now();
   frameSoon();
  });
  window.addEventListener('pagehide',()=>{
   clearDrag();
   if(raf)cancelAnimationFrame(raf);
   world.dispose();
  });

  window.__garden={
   perf:perfProbe,
   get battle(){return battle;},
   world,
   get library(){return library;},
   get remote(){return remote;},
   pause:setPause,
   act,
   cellScreen(lane,col){
    const v=new Vector3(cellX(col),.12,laneZ(lane)).applyMatrix4(world.scene.matrixWorld).project(world.camera);
    const r=world.renderer.domElement.getBoundingClientRect();
    return {x:r.left+(v.x+1)*r.width/2,y:r.top+(1-v.y)*r.height/2};
   },
   worldScreen(x,z){
    const v=new Vector3(x,ARENA_FLOOR,z).applyMatrix4(world.scene.matrixWorld).project(world.camera);
    const r=world.renderer.domElement.getBoundingClientRect();
    return {x:r.left+(v.x+1)*r.width/2,y:r.top+(1-v.y)*r.height/2};
   },
   advance(seconds){
    for(let t=0;t<seconds;t+=1/60)battle.step(1/60);
    frameSoon();
   },
  };

  // Auto-fill & auto-join room if URL has ?join=XXXXXX
  const joinParam=new URLSearchParams(location.search).get('join')?.trim().toUpperCase();
  if(joinParam&&/^[A-Z0-9]{6}$/.test(joinParam)){
   $('room-code').value=joinParam;
   sessionStorage.removeItem('gardenRoom');
   if(!await connect('join',joinParam)){
    $('welcome').showModal();
   }
  }else{
   remote=roomClient();
   if(await remote.restore()){
    paused=false;
   }else{
    remote=null;
    $('welcome').showModal();
   }
  }

  ui();
  frameSoon();
 }catch(e){
  console.error(e);
  $('load-detail').textContent=e.message;
 }
}

init();
