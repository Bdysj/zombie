import {KERNEL,kernelPhase} from './kernel-skill.js';
import {CABBAGE,cabbagePhase} from './cabbage-skill.js';
import {SUPPORT_PLANTS,supportPhase} from './support-plants.js';
import {OFFENSE_PLANTS,offensePhase} from './plant-offense.js';
import {SPECIAL_PLANTS,specialPhase} from './plant-special-specs.js';
import {ECONOMY_PLANTS,economyPhase} from './economy-plants.js';
import {PUMPKIN,pumpkinPhase,pumpkinCompanion} from './pumpkin-skill.js';
import {SPIKE_PLANTS,spikePhase} from './spike-skills.js';
import {DOOM_SKILL_BASE,doomPhase} from './doom-skill.js';
import {woodlandPhase} from './woodland-mushroom-skill.js';
import {BLOOM,BLOOM_STARS,bloomPhase} from './bloom-skill.js';
import {SHELL_STARS,shellInfo} from './shell-zombie-skill.js';
import {availableCatalogs,selectedCatalog,catalogCards} from './catalog-policy.js';
import {ZOMBIES,rosterStats} from './duel.js';
import {BASELINE_BALANCE,autoBasicInterval} from './balance.js';
import {BalancePanel} from './balance-panel.js';
import {PLANTS,DOOM_SHROOM,IMP_ZOMBIE,MIRE_ZOMBIE,NEWSPAPER_ZOMBIE,PIXEL_ZOMBIE,POLE_ZOMBIE,POTATO_MINE,RED_ZOMBIE,SNAPPING_VINE,UMBER_MUSHROOM,WOODLAND_MUSHROOM,ZOMBONI_ZOMBIE,statsFor} from './config.js';
import {mireSkillInfo} from './mire-zombie-skill.js';
import {newspaperSkillInfo} from './newspaper-zombie-skill.js';
import {poleSkillInfo} from './pole-zombie-skill.js';
import {redSkillInfo} from './red-zombie-skill.js';
import {impSkillInfo} from './imp-zombie-skill.js';
import {BALLOON,balloonInfo,balloonPhase} from './balloon-skill.js';
import {POGO,pogoInfo,pogoPhase} from './pogo-skill.js';
import {BUNGEE,bungeeInfo,bungeePhase} from './bungee-skill.js';
import {YETI,yetiInfo,yetiPhase} from './yeti-skill.js';
import {FINAL_ROSTER,finalRosterInfo} from './final-roster-cards.js';
import {DIGGER,diggerInfo,diggerPhase} from './digger-skill.js';
import {BOBSLED,bobsledInfo,sledPhase} from './bobsled-skill.js';
import {CRUSH_RECOIL,zomboniSkillInfo} from './zomboni-zombie-skill.js';
import {pixelSkillInfo} from './pixel-zombie-skill.js';
import {CLASSIC_PLANTS} from './classic-plants.js';
import {RESERVE_PLANTS,RESERVE_ZOMBIES} from './reserve-cards.js';
import {ALMANAC_PLANTS,ALMANAC_ZOMBIES} from './almanac-cards.js';
import {CACTUS} from './cactus-skill.js';
import {REPEATER} from './repeater-skill.js';
import {THREEPEATER} from './shooter-mouth.js';
import {threepeaterPhase} from './threepeater-skill.js';
import {CHOMPER,GLOOM_SHROOM,PUFF_SHROOM,SEA_SHROOM,SPLIT_PEA,STARFRUIT} from './plant-skill-projectiles.js';
import {SPLIT_STARS,splitBeamStart,splitBeamMeeting,splitCoreHoldAt,splitFinaleAt} from './split-pea-skill.js';
import {PUFF_STARS,puffRainAt,puffFinaleAt} from './puff-shroom-skill.js';
import {seaPhase} from './sea-shroom-skill.js';
import {STAR_STARS,starPhase} from './starfruit-skill.js';
import {CHOMP_STARS,chompPhase} from './chomper-skill.js';
import {GLOOM_STARS,gloomPhase} from './gloom-shroom-skill.js';
import {FORTRESS_PLANTS,FORTRESS_STARS,fortressPhase} from './nut-fortress-skill.js';
import {MELON_PLANTS,MELON_STARS,melonPhase} from './melon-skill.js';
import {GARLIC,GARLIC_BASE,garlicPhase} from './garlic-skill.js';
import {COB,COB_SKILL_POWER,cobPhase,cobReadiness} from './cob-skill.js';
import {GATLING} from './gatling-skill.js';
import {BACKUP_DANCER,DANCE,backupDancerInfo} from './backup-dancer-skill.js';
import {DOLPHIN_RIDER,DOLPHIN,dolphinInfo,dolphinMounted} from './dolphin-skill.js';
import {DANCE_KING,KING,danceKingInfo} from './dance-king-skill.js';
import {SNORKEL,SNORKEL_SKILLS,snorkelInfo} from './snorkel-skill.js';
import {JACK,JACK_SKILLS,jackBlastAt,jackInfo} from './jack-skill.js';
import {FLAG,FLAG_SKILLS,flagInfo} from './flag-skill.js';
import {CONE,CONE_STARS,coneInfo} from './cone-skill.js';
import {BUCKET,BUCKET_STARS,bucketInfo} from './bucket-skill.js';
import {DUCKY,DUCKY_STARS,duckInfo} from './ducky-skill.js';
import {ARMORED_DUCK,armoredDuckInfo,armoredDuckPhase,armoredDucky} from './armored-ducky-skill.js';
import {abilityInfo} from './abilities.js';
import {NORMAL_STARS,normalSkillInfo} from './normal-zombie-skill.js';
import {STATUS_TYPES,statusOf} from './statuses.js';
import {STATUS_TRIALS} from './status-trial.js';
import {chargerSkillInfo} from './charger-zombie-skill.js';
import {SHIELD_STARS,shieldSkillInfo} from './shield-zombie-skill.js';
import {CharacterPreview,characterPortrait,loadPreviewCharacters} from './character-preview.js';
import {autoAttackRange,usesAutoMelee} from './autochess.js';
import {basicMeleeProfile} from './melee-basic.js';
import {ZOMBIE_MELEE} from './melee-cards.js';
const $=id=>document.getElementById(id);
export class Library{
 constructor(api){this.api=api;this.kind='frost';this.star=5;this.host='native';this.status='';this.open=true;this.catalog='plants';this.zombieKind='normal';this.lastTeam=null;
 this.balanceMode='baseline';this.trialAction='skill';
 this.balancePanel=new BalancePanel($('library-intro'),{
  scenario:()=>$('skill-details').hidden?null:this.trialOptions(),
  preview:(mode,balance)=>this.demo(mode,balance)
 });
 this.characterPreview=new CharacterPreview($('character-preview'));this.previewCharacters=[];
 $('open-library').onclick=()=>this.show();$('close-library').onclick=()=>{this.hide();$('open-library').focus();};
 $('library-categories').onclick=e=>{const button=e.target.closest('[data-catalog]');if(button)this.show(button.dataset.catalog);};
 $('plant-list').onclick=e=>{
  const card=e.target.closest('button');
  if(!card)return;
  const {previewCharacter,kind,zombie}=card.dataset;
  if(previewCharacter){
   const character=this.previewCharacters.find(item=>item.id===previewCharacter);
   if(!character)return;
   this.characterPreview.select(character);
   this.renderSelection();
   $('character-preview').scrollIntoView({block:'nearest'});
   return;
  }
  this.characterPreview.clear();
  if(kind)this.kind=kind;
  if(zombie)this.zombieKind=zombie;
  const character=this.previewCharacters.find(item=>item.id===(kind??zombie));
  if(character)this.characterPreview.select(character,usesAutoMelee(kind??zombie)?basicMeleeProfile(kind??zombie):null);
  this.render();
  if(character)$('character-preview').scrollIntoView({block:'nearest'});
  if(this.api.battle.training)this.demo();
 };
 $('star-picker').onclick=e=>{const button=e.target.closest('[data-star]');if(button){this.star=Number(button.dataset.star);this.render();if(this.api.battle.training)this.demo();}};
 $('skill-host').onchange=e=>{this.host=e.target.value;if(this.api.battle.training)this.demo();};
 $('replay-skill').onclick=()=>{this.trialAction='skill';this.demo();};
 $('preview-basic').onclick=()=>{this.trialAction='basic';this.demo();};
 $('return-match').onclick=()=>{this.trialAction='skill';this.api.exitTrial();};
 for(const [label,positive,advanced] of [['负面',false,false],['高级负面',false,true],['正面',true,false],['高级正面',true,true]]){
  const group=document.createElement('optgroup');group.label=label;
  for(const [kind,spec] of Object.entries(STATUS_TYPES)){
   if(Boolean(spec.positive)===positive&&Boolean(spec.advanced)===advanced)group.append(new Option(spec.name,kind));
  }
  $('skill-status').append(group);
 }
 $('skill-status').onchange=e=>{this.status=e.target.value;if(this.api.battle.training)this.demo();else this.renderStatusDetail();};
 $('preview-upgrade').onclick=()=>{if(this.star<2||!this.demo())return;const b=this.api.battle,u=b.demoHost;u.star=this.star-1;const {damage,maxHp,interval}=rosterStats(u.kind||u.type,u.star,b.balance);Object.assign(u,{damage,maxHp,interval,hp:maxHp});b.merge(u,null);this.api.frame();};this.render();
 loadPreviewCharacters().then(characters=>{this.previewCharacters=characters;this.render();},()=>{$('character-catalog-status').hidden=false;});
 }
 show(catalog=this.catalog){this.catalog=catalog==='zombies'?'zombies':'plants';this.open=true;document.querySelector('.app').classList.remove('sidebar-closed');this.render();$('library').scrollTop=0;if(matchMedia('(max-width:760px)').matches)$('library').scrollIntoView({block:'start'});}
 hide(){
  this.open=false;
  this.characterPreview.clear();
  this.renderSelection();
  document.querySelector('.app').classList.add('sidebar-closed');
 }
 trialOptions(){
  const kind=this.catalog==='zombies'?this.zombieKind:this.kind;
  const action=this.trialAction==='basic'&&usesAutoMelee(kind)?'basic':'skill';
  return {catalog:this.catalog,kind,star:this.star,host:this.host,status:this.status,action};
 }
 demo(mode=this.balanceMode,balance=mode==='draft'?this.balancePanel.draft(true):BASELINE_BALANCE){
  if(!balance)return false;
  this.balanceMode=mode;
  this.api.enterTrial(this.trialOptions(),balance);
  this.render();
  return true;
 }
 renderPreviewCards(category){
  const list=$('plant-list');
  for(const character of this.previewCharacters){
   if(character.category!==category||Object.hasOwn(PLANTS,character.id)||Object.hasOwn(ZOMBIES,character.id))continue;
   const button=document.createElement('button'),portrait=document.createElement('img'),label=document.createElement('span');
   button.type='button';
   button.dataset.previewCharacter=character.id;
   button.setAttribute('aria-controls','character-preview');
   portrait.alt='';
   portrait.src=characterPortrait(character);
   if(character.pixelArt)portrait.classList.add('pixel-art');
   label.textContent=character.name;
   button.append(portrait,label);
   list.append(button);
  }
 }
 renderSelection(){
  const selected=this.characterPreview.character;
  const previewOnly=selected&&!Object.hasOwn(PLANTS,selected.id)&&!Object.hasOwn(ZOMBIES,selected.id);
  $('skill-details').hidden=Boolean(previewOnly);
  this.balancePanel.sync(previewOnly?null:this.trialOptions());
  for(const card of $('plant-list').querySelectorAll('button')){
   const active=previewOnly?card.dataset.previewCharacter===selected.id:card.dataset.kind===this.kind||card.dataset.zombie===this.zombieKind;
   card.classList.toggle('active',active);
   card.setAttribute('aria-pressed',String(active));
  }
 }
 renderStatusDetail(){
  const detail=$('skill-status-detail'),spec=STATUS_TYPES[this.status],example=STATUS_TRIALS[this.status];
  detail.hidden=!spec;
  if(!spec)return;
  const parts=[spec.positive?'施放时作用于自身':'命中时作用于目标',`${example.duration}秒`];
  const balance=this.api.battle.training?this.api.battle.balance:BASELINE_BALANCE;
  if(example.damagePerSecond)parts.push(`每秒伤害 ${Number(balance.statusDps(this.status,balance.attackValue(example.damagePerSecond)).toFixed(2))}`);
  if(example.attackBonus)parts.push(`攻击力 +${Number(balance.attackValue(example.attackBonus).toFixed(2))}`);
  if(example.defenseReduction)parts.push(`防御力 -${Math.round(example.defenseReduction*100)}%`);
  if(example.reduction)parts.push(`受到的伤害 -${Math.round(example.reduction*100)}%`);
  if(example.attackReduction)parts.push(`攻击力 -${Math.round(example.attackReduction*100)}%`);
  detail.textContent=parts.join(' · ');
 }
 statusPhase(b,u){
  const kind=b.lab?.status,spec=STATUS_TYPES[kind];
  if(!spec)return '';
  const target=spec.positive?u:b.units.find(unit=>unit.id===b.lab.targetId);
  const status=target&&statusOf(target,kind,b.time);
  if(!status)return u.skillStatusUsed?`${spec.name}已结束 · 可重播技能`:`等待技能${spec.positive?'施放':'命中'}`;
  const seconds=(status.until-b.time).toFixed(1);
  const deferred=kind==='lastStand'?` · 待结算伤害 ${Math.round(status.deferred)}`:'';
  return `${target===u?'施法者':'目标'} · ${spec.name} ${seconds}秒${deferred}`;
 }
 render(){
  if(this.api.team!==this.lastTeam){
   if(this.api.team==='plants'||this.api.team==='zombies')this.catalog=this.api.team;
   this.lastTeam=this.api.team;
  }
  const zombie=this.catalog==='zombies';
  $('welcome-trial').hidden=false;$('welcome-zombies').hidden=false;
  const category=zombie?'zombie':'plant';
  if(this.characterPreview.character&&this.characterPreview.character.category!==category)this.characterPreview.clear();
  $('library').setAttribute('aria-label',zombie?'僵尸技能':'植物技能');$('library-title').textContent=zombie?'僵尸技能':'植物技能';$('library-eyebrow').textContent=zombie?'3D ZOMBIE ALMANAC':'3D PLANT ALMANAC';$('library-intro').textContent=zombie?'浏览全部 34 名 3D 僵尸模型动作，自由测试 1–5★ 技能演示。':'浏览全部 53 名 3D 植物模型动作，自由测试 1–5★ 技能演示。';$('close-library').setAttribute('aria-label',zombie?'收起僵尸技能':'收起植物技能');
  for(const button of $('library-categories').querySelectorAll('[data-catalog]')){button.hidden=false;button.setAttribute('aria-pressed',String(button.dataset.catalog===this.catalog));}
  const basicPreview=this.api.battle.lab?.action==='basic'&&this.api.battle.training;
  const key=zombie?this.zombieKind:this.kind;
  const basic=usesAutoMelee(key)?basicMeleeProfile(key):null;
  const basicOnly=zombie&&ZOMBIES[key]?.ability===ZOMBIE_MELEE;
  $('skill-host').closest('.field').hidden=zombie||basicPreview;
  $('skill-status').closest('.field').hidden=basicPreview;
  $('replay-skill').closest('.lab-actions').hidden=false;
  $('replay-skill').hidden=basicOnly;
  $('preview-basic').hidden=!basic;
  $('preview-basic').textContent=basicPreview?'重播近身普攻':'演示近身普攻';
  $('skill-basic-info').hidden=!basic||basicPreview;
  if(basic)$('skill-basic-info').textContent=`近身普攻：${basic.name} · 前摇 ${basic.windup} 秒`;
  this.renderStatusDetail();
  $('star-picker').innerHTML=[1,2,3,4,5].map(n=>`<button data-star="${n}" aria-pressed="${n===this.star}">${n}星</button>`).join('');
  let skill,stats;
  if(zombie){
   $('plant-list').innerHTML=catalogCards('zombies').map(key=>`<button data-zombie="${key}">${this.api.portrait(key)}<span>${ZOMBIES[key].name}</span></button>`).join('');
   const d=ZOMBIES[this.zombieKind];
   skill=this.zombieKind==='normal'?normalSkillInfo(this.star):this.zombieKind==='charger'?chargerSkillInfo(this.star):this.zombieKind==='shield'?shieldSkillInfo(this.star):this.zombieKind==='shell'?shellInfo(this.star):
    this.zombieKind===MIRE_ZOMBIE?mireSkillInfo(this.star):this.zombieKind===NEWSPAPER_ZOMBIE?newspaperSkillInfo(this.star):
    this.zombieKind===POLE_ZOMBIE?poleSkillInfo(this.star):
    this.zombieKind===RED_ZOMBIE?redSkillInfo(this.star):
    this.zombieKind===IMP_ZOMBIE?impSkillInfo(this.star):
    this.zombieKind===BALLOON?balloonInfo(this.star):
    this.zombieKind===BUNGEE?bungeeInfo(this.star):
    this.zombieKind===POGO?pogoInfo(this.star):
    Object.hasOwn(FINAL_ROSTER,this.zombieKind)?finalRosterInfo(this.zombieKind,this.star):
    this.zombieKind===YETI?yetiInfo(this.star):
    this.zombieKind===DIGGER?diggerInfo(this.star):
    this.zombieKind===BOBSLED?bobsledInfo(this.star):
    this.zombieKind===ZOMBONI_ZOMBIE?zomboniSkillInfo(this.star):
    this.zombieKind===PIXEL_ZOMBIE?pixelSkillInfo(this.star):
    this.zombieKind===BACKUP_DANCER?backupDancerInfo(this.star):
    this.zombieKind===DOLPHIN_RIDER?dolphinInfo(this.star):
    this.zombieKind===DANCE_KING?danceKingInfo(this.star):
    this.zombieKind===SNORKEL?snorkelInfo(this.star):
    this.zombieKind===JACK?jackInfo(this.star):
    this.zombieKind===FLAG?flagInfo(this.star):
    this.zombieKind===CONE?coneInfo(this.star):
    this.zombieKind===BUCKET?bucketInfo(this.star):
    this.zombieKind===DUCKY?duckInfo(this.star):
    armoredDucky(this.zombieKind)?armoredDuckInfo(this.zombieKind,this.star):
    d.trait?{name:d.trait,timing:'满足条件时自动触发',steps:[d.description],note:''}:
     {name:d.name+' · '+this.star+'星',timing:'本路近身攻击',steps:['沿本路接近敌方角色','以较高生命承受前排伤害','进入近身范围后持续啃咬'],note:'当前展示该卡牌的基础能力。'};
   const s=rosterStats(this.zombieKind,this.star);
   stats=`生命 ${Math.round(s.maxHp)} · 伤害 ${Math.round(s.damage)}`;

  }else{const s=statsFor(this.kind,this.star);skill=abilityInfo(this.kind,this.star,this.api.battle.balance);stats=`原生生命 ${Math.round(s.maxHp)} · 面板伤害 ${Math.round(s.damage)}`;$('plant-list').innerHTML=catalogCards('plants').map(k=>`<button data-kind="${k}">${this.api.portrait(k)}<span>${PLANTS[k].name}</span></button>`).join('');}
  this.renderPreviewCards(category);
  if(this.open&&!this.characterPreview.character&&this.previewCharacters.length){
   const activeChar=this.previewCharacters.find(item=>item.id===key);
   if(activeChar)this.characterPreview.select(activeChar,basic);
  }
  this.renderSelection();
  if(!zombie&&this.kind===REPEATER&&this.star===5)stats='每颗命中 · 当前生命 20% · 每目标最多 20 颗';
  const battle=this.api.battle,lab=battle.lab,host=battle.demoHost;
  if(battle.training&&host&&lab.catalog===this.catalog&&lab.kind===(zombie?this.zombieKind:this.kind)&&lab.star===this.star){
   const value=n=>Number(n.toFixed(2));
   const shield=host.shield+(host.classicWard??0);
   stats=`${this.balanceMode==='draft'?'草稿':'基线'} · 生命 ${value(host.maxHp)} · 攻击 ${value(host.damage)} · 护盾 ${value(shield)}`;
  }
  if(!zombie&&this.kind===DOOM_SHROOM&&this.star<5)stats+=` · 技能基础攻击 ${Number((battle.balance??BASELINE_BALANCE).attackValue(DOOM_SKILL_BASE).toFixed(2))}`;
  if(!zombie&&this.kind===GARLIC)stats+=` · 技能基础攻击 ${battle.balance.attackValue(GARLIC_BASE)}`;
  if(!zombie&&this.kind===COB)stats+=` · 技能基础攻击 ${COB_SKILL_POWER}`;
  if(basicOnly&&!basicPreview)skill={...skill,timing:'近身普攻 · 升星提升面板',note:'此角色没有独立的满蓝技能。'};
  if(basicPreview&&host&&basic){
   skill={name:`${basic.name} · 近身普攻`,timing:`前摇 ${basic.windup} 秒 · 普攻间隔 ${autoBasicInterval(host).toFixed(2)} 秒`,
    steps:[`普攻距离 ${autoAttackRange(key).toFixed(2)}，从单位边缘计算`,'接触帧判定伤害，挥空后收招'],
    note:'使用自走棋的普攻动作和命中规则。'};
  }
  $('skill-name').textContent=skill.name;$('skill-stats').textContent=stats;$('skill-timing').textContent=skill.timing;$('skill-timing').hidden=!skill.timing;$('skill-steps').replaceChildren(...skill.steps.map((text,i)=>{const row=document.createElement('li'),number=document.createElement('b'),description=document.createElement('span');number.textContent=`0${i+1}`;description.textContent=text;row.append(number,description);return row;}));$('skill-note').textContent=skill.note;
  $('preview-upgrade').disabled=this.star===1||basicPreview;$('return-match').hidden=!this.api.battle.training;$('replay-skill').textContent=this.api.battle.training&&!basicPreview?'重播技能':'进入技能演示';$('skill-phase').textContent=zombie?`${ZOMBIES[this.zombieKind].name} · ${this.star}星技能说明`:'选择技能后可进入独立演示';
 }
 update(){
  if(this.api.team!==this.lastTeam)this.render();
  const b=this.api.battle;
  $('return-match').hidden=!b.training;
  if(!b.training)return;
  const u=b.demoHost;
  if(b.lab?.action==='basic'){
   const swing=u?.basicMelee;
   $('skill-phase').textContent=swing?(b.time<swing.hitAt?'普攻前摇':'命中后收招'):'等待下一次普攻';
   return;
  }
  if(b.lab?.kind===GARLIC&&(!b.lab.status||!u)){
   const cast=b.garlicCasts?.find(c=>c.source===b.lab.hostId);
   $('skill-phase').textContent=cast?garlicPhase(cast,b.garlicTime-cast.start):u?'出场准备':'已消耗 · 可重播技能';
   return;
  }
  if(b.lab?.kind===DOOM_SHROOM){
   const cast=b.doomCasts?.find(item=>item.source===b.lab.hostId);
   if(cast){$('skill-phase').textContent=doomPhase(cast,b.time);return;}
   const crater=b.doomCraters.reduce((until,tile)=>Math.max(until,tile.until),0);
   $('skill-phase').textContent=b.doomNuke?(b.doomNuke.wiped?`全图深坑 · ${(b.doomNuke.until-b.time).toFixed(1)} 秒后复原`:'全屏引爆'):
    u?.skill?.phase==='ignite'?'黑红引爆':u?.skill?`蓄力 · ${(u.skill.until-b.time).toFixed(1)} 秒`:
    crater>b.time?`坑洞 · ${(crater-b.time).toFixed(1)} 秒后恢复`:u?'等待敌人靠近':'爆炸结束 · 可重播技能';
   return;
  }
  if(b.lab?.kind===POTATO_MINE&&!b.lab.status){
   const clones=b.potatoClones??[];
   const wave=clones.find(clone=>clone.waveId!==null);
   $('skill-phase').textContent=u?.skill?.kind===POTATO_MINE?`蓄力 · ${Math.max(0,u.skill.until-b.time).toFixed(1)} 秒`:
    wave?`${clones.length} 枚分身 · ${wave.landAt>b.time?'抛洒中':`${(wave.detonateAt-b.time).toFixed(1)} 秒后齐爆`}`:
    clones.length?`${clones.length} 枚分身 · 独立感应`:u?(u.star>=3?'追踪目标':'等待踩踏'):'引爆结束 · 可重播技能';
   return;
  }
  if(!u){
   if(b.lab?.kind===JACK)$('skill-phase').textContent='已退场 · 可重播技能';
   return;
  }
  const status=this.statusPhase(b,u);
  if(status){$('skill-phase').textContent=status;return;}
  if(b.lab.catalog==='zombies'&&Object.hasOwn(FINAL_ROSTER,u.type)){
   const c=u.rosterCast,spec=FINAL_ROSTER[u.type][u.star-1],remaining=(u.rosterReadyAt??0)-b.time;
   const phase=spec.phases?.[c?.phase]?.[1]??spec.name;
   $('skill-phase').textContent=c?`${phase} · ${Math.max(0,c.start+spec.duration-b.time).toFixed(1)} 秒`:
    remaining>0?`技能冷却 · ${remaining.toFixed(1)} 秒`:'等待目标进入技能范围';
   return;
  }
  if(u.type===BACKUP_DANCER){
   const cast=u.danceCast,spec=DANCE[u.star];
   $('skill-phase').textContent=cast?`${spec.name} · ${Math.max(0,spec.duration-(b.time-cast.start)).toFixed(1)} 秒`:
    u.danceReadyAt>b.time?`冷却 · ${(u.danceReadyAt-b.time).toFixed(1)} 秒`:'等待目标进入舞步范围';
   return;
  }
  if(u.type===SNORKEL){
   const cast=u.snorkelCast,spec=SNORKEL_SKILLS[cast?.star??u.star];
   $('skill-phase').textContent=cast?`${spec.name} · ${Math.max(0,spec.duration-(b.time-cast.start)).toFixed(1)} 秒`:
    u.snorkelReadyAt>b.time?`冷却 · ${(u.snorkelReadyAt-b.time).toFixed(1)} 秒`:'等待目标进入施放范围';
   return;
  }
  if(u.type===JACK){
   const cast=u.jackCast,spec=JACK_SKILLS[cast?.star??u.star],age=b.time-(cast?.start??b.time);
   const hold=cast?.star===5&&age>=spec.holdAt&&age<jackBlastAt(spec);
   $('skill-phase').textContent=u.jackRetreat?'抱匣退场中':hold?'万物坍缩 · 全场静止':cast?
    `${spec.name} · ${Math.max(0,spec.duration-age).toFixed(1)} 秒`:'等待开箱 · 每次登场一次';
   return;
  }
  if(u.type===FLAG){
   const cast=u.flagCast,spec=FLAG_SKILLS[cast?.star??u.star],age=b.time-(cast?.start??b.time);
   $('skill-phase').textContent=cast?.star===5&&age>=spec.silence&&age<spec.slam?'终焉战旗 · 世界静默':cast?
    `${spec.name} · ${Math.max(0,spec.duration-age).toFixed(1)} 秒`:
    u.flagReadyAt>b.time?`冷却 · ${(u.flagReadyAt-b.time).toFixed(1)} 秒`:'等待目标进入施放范围';
   return;
  }
  if(u.type===CONE){
   const cast=u.meleeCast,s=CONE_STARS[u.star-1],age=b.time-(cast?.started??b.time);
   let phase=cast?s.name:u.meleeReadyAt>b.time?`冷却 · ${(u.meleeReadyAt-b.time).toFixed(1)} 秒`:'寻找目标';
   if(cast?.star===4)phase=age<s.dashStart?'灾厄钻阵 · 蓄力':age<s.split?'施工风暴 · 冲锋':
    age<s.brake?'交叉封路':age<s.finish?'反转收束':'钻芯贯入';
   if(cast?.star===5)phase=age<s.launch?'一级封锁':age<s.bombard?'天降障碍':age<s.fuse?'施工轰炸 · 全面瘫痪':
    age<s.hold?'超限组装 · 灭城钻核':age<s.drop?'钻核静止':age<s.recall?'天罚贯城 · 绝对处决':'解除封锁';
   $('skill-phase').textContent=`${phase} · 护甲 ${Math.ceil(u.shield)}`;
   return;
  }
  if(u.type===BUCKET){
   const cast=u.meleeCast,s=BUCKET_STARS[u.star-1],age=b.time-(cast?.started??b.time);
   let phase=cast?s.name:u.meleeReadyAt>b.time?`冷却 · ${(u.meleeReadyAt-b.time).toFixed(1)} 秒`:'寻找目标';
   if(cast?.star===4)phase=age<s.forge?'地底熔炉':age<s.weave?'钢铁巨兽':age<s.hammer?'熔铁铸造':'钢铁地震';
   if(cast?.star===5)phase=age<s.levitate?'铁元素觉醒':age<s.assemble?'万铁升空':age<s.awaken?'万铁铸神':
    age<s.converge?'万物磁化':age<s.hold?'双极归零':age<s.collision?'磁极悬停':age<s.recall?'磁极对撞':'钢铁归位';
   const ward=statusOf(u,'barrier',b.time);
   $('skill-phase').textContent=`${phase} · 护甲 ${Math.ceil(u.shield)}${ward?` · 临时护盾 ${Math.ceil(ward.capacity)}`:''}`;
   return;
  }
  if(armoredDucky(u.type)){
   const cast=u.meleeCast,ward=statusOf(u,'barrier',b.time),s=ARMORED_DUCK[u.type][u.star-1];
   const phase=cast?armoredDuckPhase(u.type,u.star,b.time-cast.started):
    u.meleeReadyAt>b.time?`冷却 · ${(u.meleeReadyAt-b.time).toFixed(1)} 秒`:s.name+' · 等待目标';
   $('skill-phase').textContent=`${phase} · 护甲 ${Math.ceil(u.shield)}${ward?` · 临时护盾 ${Math.ceil(ward.capacity)}`:''}`;
   return;
  }
  if(u.type===DUCKY){
   const cast=u.meleeCast,s=DUCKY_STARS[u.star-1],age=b.time-(cast?.started??b.time);
   let phase=cast?s.name:u.meleeReadyAt>b.time?`冷却 · ${(u.meleeReadyAt-b.time).toFixed(1)} 秒`:'寻找目标';
   if(cast?.star===5)phase=age<s.launch?'超级充气':age<s.park?'高空水上乐园':age<s.pull?'乐园失控 · 鸭潮':
    age<s.split?'超级浮力失衡':age<s.collapse?'末日水闸':age<s.recall?'巨浪闭合':'鸭鸭归位';
   $('skill-phase').textContent=phase;
   return;
  }
  if(u.type===DOLPHIN_RIDER||u.type===DANCE_KING){
   const rider=u.type===DOLPHIN_RIDER,cast=rider?u.dolphinCast:u.kingCast,spec=(rider?DOLPHIN:KING)[cast?.star??u.star];
   const ready=rider?u.dolphinReadyAt:u.star===1?u.kingSummonReadyAt:u.kingReadyAt;
   const vortex=rider&&b.dolphinWater?.find(water=>water.kind==='vortex'&&water.source===u.id);
   $('skill-phase').textContent=cast?`${spec.name} · ${Math.max(0,spec.duration-(b.time-cast.start)).toFixed(1)} 秒`:
    vortex?`深海漩涡 · ${Math.max(0,vortex.until-b.time).toFixed(1)} 秒`:
    rider&&!dolphinMounted(u)?'已下马 · 步行啃食':ready>b.time?`冷却 · ${(ready-b.time).toFixed(1)} 秒`:'等待施放';
   return;
  }
  if(u.abilityId===GATLING){
   const skill=u.skill?.kind===GATLING?u.skill:null;
   const field=b.gatlingFields.find(zone=>zone.source===u.id);
   $('skill-phase').textContent=field?b.time<field.freezeAt?
    `枪管蓄能 · ${field.rounds.filter(round=>round.arrive<=b.time).length} / 60 枚悬停`:
    b.time<field.releaseAt?'零秒领域 · 时间凝固':b.time<field.convergeAt?'时间恢复 · 贯穿弹幕':
    b.time<field.collapseAt?'能量回卷 · 聚向主目标':'时空坍缩 · 环形冲击波':
    skill?`原地环射 · ${Math.max(0,skill.end-b.time).toFixed(1)} 秒`:
     u.star===4&&u.gatlingReadyAt>b.time?`冷却 · ${(u.gatlingReadyAt-b.time).toFixed(1)} 秒`:'四连射';
   return;
  }
  if(u.abilityId===REPEATER){
   const skill=u.skill?.kind===REPEATER?u.skill:null;
   $('skill-phase').textContent=skill?`${skill.phase==='charge'?'双枪蓄力':'半球枪流圈'} · ${Math.max(0,skill.until-b.time).toFixed(1)} 秒`:
    u.star===5&&u.cooldown>0?`冷却 · ${u.cooldown.toFixed(1)} 秒`:
    b.repeaterVines?.length?`${b.repeaterVines.length} 处地面藤蔓`:u.repeaterFollow?'双豆连射':'寻找目标';
   return;
  }
  if(u.abilityId===CACTUS){
   const enemies=b.enemies(u),hunts=b.projectiles.filter(shot=>shot.mode==='cactusHunt'&&shot.source===u.id);
   $('skill-phase').textContent=u.star===5&&u.cactusCast?`后仰蓄力 · ${Math.max(0,u.cactusCast.releaseAt-b.time).toFixed(1)} 秒`:
    enemies.some(unit=>unit.cactusWound?.drainAt<=b.time&&unit.cactusWound.restoreAt>b.time)?'急速失血':
    enemies.some(unit=>unit.cactusWound?.drainAt>b.time)?'伤口逐渐变暗':
    hunts.length?`${hunts.length} 根巨刺正在穿插`:u.cooldown>0?`下次发射 · ${u.cooldown.toFixed(1)} 秒`:'等待目标';
   return;
  }
  if(u.abilityId===THREEPEATER){
   const cast=u.skill?.kind===THREEPEATER?u.skill:null;
   $('skill-phase').textContent=cast?threepeaterPhase(cast,b.time):u.threepeaterReadyAt>b.time?
    `普通三线射击 · 技能冷却 ${(u.threepeaterReadyAt-b.time).toFixed(1)} 秒`:'等待目标';
   return;
  }
  if(u.abilityId===COB){
   const cast=u.skill?.kind===COB?u.skill:null;
   $('skill-phase').textContent=cast?cobPhase(cast,b.time):cobReadiness(b,u)||'点击玉米加农炮进入瞄准';
   return;
  }
  if(u.abilityId===KERNEL){
   const c=u.skill?.kind===KERNEL?u.skill:null;
   $('skill-phase').textContent=c?`${kernelPhase(c,b.time-c.start)} · ${Math.max(0,c.end-b.time).toFixed(1)} 秒`:
    u.kernelReadyAt>b.time?`技能冷却 ${(u.kernelReadyAt-b.time).toFixed(1)} 秒`:'等待目标';
   return;
  }
  if(u.abilityId===PUMPKIN){
   const c=u.skill?.kind===PUMPKIN?u.skill:null;
   $('skill-phase').textContent=c?`${pumpkinPhase(c,b.time-c.start)} · ${Math.max(0,c.end-b.time).toFixed(1)} 秒`:
    u.pumpkinReadyAt>b.time?`护甲冷却 ${(u.pumpkinReadyAt-b.time).toFixed(1)} 秒`:pumpkinCompanion(b,u)?'守护同格植物':'等待敌人进入范围';
   return;
  }
  if(SPIKE_PLANTS.includes(u.abilityId)){
   const cast=u.skill?.kind===u.abilityId?u.skill:null;
   $('skill-phase').textContent=cast?`${spikePhase(cast,b.time-cast.start)} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    u.spikeReadyAt>b.time?`贴地普攻 · 技能冷却 ${(u.spikeReadyAt-b.time).toFixed(1)} 秒`:'等待目标';
   return;
  }
  if(SUPPORT_PLANTS.includes(u.abilityId)){
   const cast=u.skill?.kind===u.abilityId?u.skill:null;
   $('skill-phase').textContent=cast?`${supportPhase(cast,b.time-cast.start)} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    u.supportReadyAt>b.time?`辅助 · 冷却 ${(u.supportReadyAt-b.time).toFixed(1)} 秒`:'等待辅助目标';
   return;
  }
  if(OFFENSE_PLANTS.includes(u.abilityId)){
   const cast=u.skill?.offense?u.skill:null;
   $('skill-phase').textContent=cast?`${offensePhase(cast,b.time-cast.start)} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    u.offenseReadyAt>b.time?`普通攻击 · 冷却 ${(u.offenseReadyAt-b.time).toFixed(1)} 秒`:'等待目标';
   return;
  }
  if(SPECIAL_PLANTS.includes(u.abilityId)){
   const cast=u.skill?.specialPlant?u.skill:null,remaining=(u.specialReadyAt??0)-b.time;
   $('skill-phase').textContent=cast?specialPhase(cast,b.time-cast.start):u.specialDepartedUntil>b.time?'已退场 · 等待重播':
    remaining>0?'技能冷却 · '+remaining.toFixed(1)+' 秒':'等待触发';
   return;
  }
  if(ECONOMY_PLANTS.includes(u.abilityId)){
   const cast=u.skill?.economyPlant?u.skill:null;
   $('skill-phase').textContent=cast?`${economyPhase(cast,b.time-cast.start)} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    u.economyReadyAt>b.time?`技能冷却 ${(u.economyReadyAt-b.time).toFixed(1)} 秒`:'等待技能目标';
   return;
  }
  if(u.abilityId===CABBAGE){
   const cast=u.skill?.kind===CABBAGE?u.skill:null;
   $('skill-phase').textContent=cast?`${cabbagePhase(cast,b.time-cast.start)} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    u.cabbageReadyAt>b.time?`普通投掷 · 冷却 ${(u.cabbageReadyAt-b.time).toFixed(1)} 秒`:'等待投掷';
   return;
  }
  if(MELON_PLANTS.includes(u.abilityId)){
   const cast=u.skill?.kind===u.abilityId?u.skill:null,s=MELON_STARS[u.abilityId][u.star-1];
   $('skill-phase').textContent=cast?`${u.star===5?melonPhase(u.abilityId,b.time-cast.start):s.name} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    u.melonReadyAt>b.time?`普通投掷 · 冷却 ${(u.melonReadyAt-b.time).toFixed(1)} 秒`:'等待投掷';
   return;
  }
  if(FORTRESS_PLANTS.includes(u.abilityId)){
   const cast=u.skill?.kind===u.abilityId?u.skill:null,s=FORTRESS_STARS[u.abilityId][u.star-1];
   $('skill-phase').textContent=cast?`${u.star===5?fortressPhase(u.abilityId,b.time-cast.start):s.name} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    u.fortressReadyAt>b.time?`防守 · 冷却 ${(u.fortressReadyAt-b.time).toFixed(1)} 秒`:'寻找目标';
   return;
  }
  if(u.abilityId===GLOOM_SHROOM){
   const cast=u.skill?.kind===GLOOM_SHROOM?u.skill:null,s=GLOOM_STARS[u.star-1];
   $('skill-phase').textContent=cast?`${u.star===5?gloomPhase(b.time-cast.start):s.name} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    u.gloomReadyAt>b.time?`普通环形喷雾 · 冷却 ${(u.gloomReadyAt-b.time).toFixed(1)} 秒`:'寻找目标';
   return;
  }
  if(u.abilityId===CHOMPER){
   const cast=u.skill?.kind===CHOMPER?u.skill:null,s=CHOMP_STARS[u.star-1];
   $('skill-phase').textContent=cast?`${u.star===5?chompPhase(b.time-cast.start):s.name} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    u.chompReadyAt>b.time?`普通近身啃咬 · 冷却 ${(u.chompReadyAt-b.time).toFixed(1)} 秒`:'寻找目标';
   return;
  }
  if(u.abilityId===STARFRUIT){
   const cast=u.skill?.kind===STARFRUIT?u.skill:null,s=STAR_STARS[u.star-1];
   $('skill-phase').textContent=cast?`${u.star===5?starPhase(b.time-cast.start,s):s.name} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    u.starReadyAt>b.time?`技能冷却 ${(u.starReadyAt-b.time).toFixed(1)} 秒`:'等待目标';
   return;
  }
  if(u.abilityId===SEA_SHROOM){
   const cast=u.skill?.kind===SEA_SHROOM?u.skill:null;
   $('skill-phase').textContent=cast?`${seaPhase(cast,b.time)} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    b.seaRites.some(rite=>rite.source===u.id&&rite.resolved)?'海神审判 · 海水退去':
    u.seaReadyAt>b.time?`技能冷却 ${(u.seaReadyAt-b.time).toFixed(1)} 秒`:'等待目标';
   return;
  }
  if(u.abilityId===SPLIT_PEA||u.abilityId===PUFF_SHROOM){
   const split=u.abilityId===SPLIT_PEA,s=(split?SPLIT_STARS:PUFF_STARS)[u.star-1];
   const cast=u.skill?.kind===u.abilityId?u.skill:null;
   const age=cast?b.time-cast.start:0;
   const cooldown=(split?u.splitReadyAt:u.puffReadyAt)??0;
   let label=s.name;
   if(cast&&u.star===5){
    label=split?(age<splitBeamStart(s)?'双头聚能与裂缝展开':age<splitBeamMeeting(s)?'金紫光束夹击':
     age<splitCoreHoldAt(s)?'对撞凝聚黑金球':age<splitFinaleAt(s)?'黑金球蓄爆停顿':'裂界冲击波'):
     age<puffRainAt(s)?'菌丝生长与孢子核心升空':age<puffRainAt(s)+s.rain?'孢子雨 · 深度感染':
     age<puffFinaleAt(s)?'巨菇回收孢子':'深渊感染引爆';
   }
   $('skill-phase').textContent=cast?`${label} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    cooldown>b.time?`技能冷却 ${(cooldown-b.time).toFixed(1)} 秒`:'等待目标';
   return;
  }
  const classic=CLASSIC_PLANTS[u.abilityId];
  if(u.type===BALLOON&&b.lab?.catalog==='zombies'){
   const cast=u.balloonCast,remaining=(u.balloonReadyAt??0)-b.time;
   $('skill-phase').textContent=cast?`${balloonPhase(cast,b.time)} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    remaining>0?`技能冷却 · ${remaining.toFixed(1)} 秒`:u.almanacFlying?'高空接近':u.balloonPopped?'气球已破 · 地面接近':'地面接近';
   return;
  }
  if(u.type===BUNGEE&&b.lab?.catalog==='zombies'){
   const c=u.bungeeCast,remaining=(u.bungeeReadyAt??0)-b.time;
   $('skill-phase').textContent=c?'状态 · '+bungeePhase(c,b.time)+' · '+Math.max(0,c.end-b.time).toFixed(1)+' 秒':remaining>0?'技能冷却 · '+remaining.toFixed(1)+' 秒':'高空悬吊接近';
   return;
  }
  if(u.type===POGO&&b.lab?.catalog==='zombies'){
   const c=u.pogoCast,remaining=(u.pogoReadyAt??0)-b.time;
   $('skill-phase').textContent=c?`${pogoPhase(c,b.time)} · ${Math.max(0,c.end-b.time).toFixed(1)} 秒`:
    remaining>0?`技能冷却 · ${remaining.toFixed(1)} 秒`:u.pogoDisarmed?'弹簧被夺 · 徒步接近':'弹跳接近';
   return;
  }
  if(u.type===YETI&&b.lab?.catalog==='zombies'){
   const cast=u.yetiCast,remaining=(u.yetiReadyAt??0)-b.time;
   $('skill-phase').textContent=cast?`${yetiPhase(cast,b.time)} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    remaining>0?`技能冷却 · ${remaining.toFixed(1)} 秒`:
    statusOf(u,'barrier',b.time)?'冰雪护甲 · 等待目标':'雪域潜伏 · 等待目标';
   return;
  }
  if(u.type===DIGGER&&b.lab?.catalog==='zombies'){
   const cast=u.diggerCast,remaining=(u.diggerReadyAt??0)-b.time;
   $('skill-phase').textContent=cast?`${diggerPhase(cast,b.time)} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    u.knockFlight?.kind==='almanacTunnel'?'地下潜行':remaining>0?`技能冷却 · ${remaining.toFixed(1)} 秒`:
    u.diggerPickLost?'矿镐已被夺走 · 临时能量矿镐可用':'等待开采目标';
   return;
  }
  if(u.type===BOBSLED&&b.lab?.catalog==='zombies'){
   const cast=u.sledCast,remaining=(u.sledReadyAt??0)-b.time;
   $('skill-phase').textContent=cast?`${sledPhase(cast,b.time)} · ${Math.max(0,cast.end-b.time).toFixed(1)} 秒`:
    u.sledDisbanded?'小队解体 · 步行啃咬':remaining>0?`技能冷却 · ${remaining.toFixed(1)} 秒`:u.sledOnIce?'冰道滑行':'推橇接近';
   return;
  }
  const reserve=RESERVE_PLANTS[u.abilityId]??RESERVE_ZOMBIES[u.type]??ALMANAC_PLANTS[u.abilityId]??ALMANAC_ZOMBIES[u.type];
  if(reserve){
   $('skill-phase').textContent=u.reserveCast||u.almanacCast?reserve.trait:u.almanacFlying?'飞行接近':
    u.reserveSubmerged?'潜行接近':u.mode==='walk'?'接近目标':'等待触发';
   return;
  }
  if(classic){
   $('skill-phase').textContent=u.classicRetireAt?'吹风后退场':u.classicHiding?'缩身避敌':
    b.time-(u.classicActionAt??-Infinity)<1.15?classic.trait:
     u.cooldown>0?`冷却 · ${u.cooldown.toFixed(1)} 秒`:'等待触发';
   return;
  }
  if(b.lab?.catalog==='zombies'){
   if(u.type===PIXEL_ZOMBIE){
    const cast=u.pixelCast,time=b.time,remaining=(u.pixelReadyAt??0)-time;
    let phase=remaining>0?`冷却 · ${remaining.toFixed(1)} 秒`:'近身出拳';
    if(cast?.kind==='dash')phase='冲到目标面前';
    if(cast?.kind==='jump')phase='跃向目标';
    if(cast?.kind==='foil')phase=time<cast.tossAt?`箔片蓄力 · ${(cast.tossAt-time).toFixed(1)} 秒`:
     time<cast.landAt?'箔片升空':time<cast.collectAt?'逐步二维化':time<cast.disappearAt?'吸收线条':'箔片淡出';
    if(!cast&&b.units.some(target=>target.pixelCollapse?.source===u.id))phase='马赛克压平与碎裂';
    $('skill-phase').textContent=phase;
    return;
   }
   if(u.type===ZOMBONI_ZOMBIE){
    const cast=u.zomboniCast;
    const phase={rev:'原地轰油门',rush:u.star===5?'横车侧撞 · 三路漂移':'本路加速冲撞',brake:'漂移刹车 · 冰屑飞溅',settle:'停稳',scoop:'车铲扬起冰雪'};
    $('skill-phase').textContent=cast?phase[cast.phase]:
     b.time-(u.zomboniCrushAt??-Infinity)<CRUSH_RECOIL?'碾压命中':u.mode==='walk'?'本路行驶':'待机';
    return;
   }
   if(u.type===IMP_ZOMBIE){
    const action=u.impAction,stance=statusOf(u,'lastStand',b.time);
    const phase=action?.kind==='dash'?(u.star===5?'红温疾冲':'疾冲'):
     action?.kind==='leap'?'跳向头顶':action?.kind==='ride'?`缠头连咬 · ${Math.max(0,action.end-b.time).toFixed(1)} 秒`:
     action?.kind==='tear'?'红温撕裂':
     b.time-(u.impAttackAt??-Infinity)<u.interval?'近身啃咬':u.mode==='walk'?'接近目标':'寻找目标';
    $('skill-phase').textContent=stance?`${phase} · 破釜沉舟 ${Math.max(0,stance.until-b.time).toFixed(1)} 秒`:phase;
    return;
   }
   if(u.type==='charger'){
    const remaining=Math.max(0,(u.chargeReadyAt??0)-b.time);
    $('skill-phase').textContent=u.mode==='chargeWindup'?`原地蓄力 · ${Math.max(0,u.charge.startsAt-b.time).toFixed(1)} 秒`:
     u.mode==='charge'?'冲撞中':b.units.some(target=>target.knockFlight?.source===u.id)?'目标腾空 · 落地后眩晕':
      u.mode==='bite'?'近身啃咬':remaining>0?`冲锋冷却 · ${remaining.toFixed(1)} 秒`:'寻找冲锋目标';
    return;
   }
   if(['normal','shield','shell'].includes(u.type)){
    const cast=u.meleeCast,shield=u.type==='shield',shell=u.type==='shell';
    const spec=(shell?SHELL_STARS:shield?SHIELD_STARS:NORMAL_STARS)[u.star-1];
    const age=b.time-(cast?.started??b.time),remaining=Math.max(0,(u.meleeReadyAt??0)-b.time);
    let phase=cast?spec.name:u.mode==='bite'?'近身啃食':'寻找目标';
    if(!cast&&remaining>0)phase+=` · 冷却 ${remaining.toFixed(1)} 秒`;
    if(cast?.star===5){
     if(shield)phase=age<spec.deploy?'钢铁觉醒':age<spec.orbitStart?'万盾降临':age<spec.compress?'绝对领域·万物反射':
      age<spec.drop?'天穹合盾·极限压缩':age<spec.recall?'天穹崩灭·绝对处决':'神盾归位';
     else if(shell)phase=age<spec.throwAt?'远古重力觉醒':age<spec.land?'泰坦巨壳降临':age<spec.compress?'地脉碾压':
      age<spec.drop?'万钧归一':age<spec.recall?'大地崩陷·绝对处决':'重壳归位';
     else phase=age<.8?'本能觉醒':age<2.2?'疯狂猎杀':age<3?'亡者处决':'恢复本能';
    }
    $('skill-phase').textContent=shield?`${phase} · 正面护盾 ${Math.ceil(u.shield)}`:phase;
    return;
   }
   if(u.type===MIRE_ZOMBIE){
    const cast=u.mireCast,remaining=Math.max(0,(u.mireReadyAt??0)-b.time);
    const local=b.mires.find(zone=>zone.source===u.id&&!zone.full&&!zone.resolved);
    const phase=cast?b.time<cast.dropAt?'举手蓄势':b.time<cast.spreadAt?'施法者沉入':
     b.time<cast.coveredAt?'黑泥向四周扩散':b.time<cast.submergedAt?`目标挣扎下沉 · ${(cast.finishAt-b.time).toFixed(1)} 秒`:
     b.time<cast.finishAt?'目标完全没入': '施法者从原位浮现':
     local?`泥潭下陷 · ${Math.max(0,local.finishAt-b.time).toFixed(1)} 秒`:
      remaining?`泥潭冷却 · ${remaining.toFixed(1)} 秒`:u.mode==='bite'?'近身啃咬':'寻找目标';
    $('skill-phase').textContent=phase;
    return;
   }
   if(u.type===NEWSPAPER_ZOMBIE){
    const scene=b.newsBlackout,remaining=Math.max(0,(u.newsReadyAt??0)-b.time);
    const hats=b.units.filter(unit=>unit.newsHat?.until>b.time).length;
    const phase=scene?scene.landed?'遮天巨报':'巨报落下':u.newsTear?'撕碎报纸':
     u.newsRageUntil>b.time?`亢奋 · ${(u.newsRageUntil-b.time).toFixed(1)} 秒`:
     b.newsSheets.length?'报纸随风飘落':hats?`${hats} 个单位被报纸遮眼`:
     remaining?`冷却 · ${remaining.toFixed(1)} 秒`:u.mode==='bite'?'近身啃咬':'寻找目标';
    $('skill-phase').textContent=phase;
    return;
   }
   if(u.type===POLE_ZOMBIE){
    const cast=u.poleCast,remaining=(u.poleReadyAt??0)-b.time;
    const countdown=(label,until)=>`${label} · ${Math.max(0,until-b.time).toFixed(1)} 秒`;
    let phase=u.mode==='bite'?'近身啃咬':'寻找目标';
    if(remaining>0)phase=countdown('投掷冷却',u.poleReadyAt);
    if(b.poleShots.some(shot=>shot.source===u.id&&shot.kind==='split'&&!shot.embedded))phase='三杆抛落';
    if(b.poleShots.some(shot=>shot.source===u.id&&shot.kind==='line'&&!shot.embedded))phase='撑杆贯穿飞行';
    if(cast?.mode===5){
     phase=!cast.launched?b.time<cast.forgedAt?countdown('后仰蓄力 · 撑杆化剑',cast.forgedAt):
      b.time<cast.swingAt?'宝剑成形':'挥臂掷剑':
      b.time<cast.rainAt?countdown('宝剑升空',cast.rainAt):countdown('剑雨落下',cast.end);
    }else if(cast&&!cast.launched)phase=cast.mode===4?'斜向举杆瞄准':'举手聚出撑杆';
    else if(cast?.mode===3&&b.time>=cast.outAt)phase=cast.caught?'接杆后退，重新站稳':'伸手吸回撑杆';
    $('skill-phase').textContent=phase;
    return;
   }
   if(u.type===RED_ZOMBIE){
    const cast=u.redAscend,remaining=(u.redReadyAt??0)-b.time;
    let phase=u.mode==='bite'?'近身出拳':'寻找目标';
    if(remaining>0)phase=`冷却 · ${remaining.toFixed(1)} 秒`;
    if(u.redFlash)phase=u.redFlash.hit?'背后出拳':'闪现到目标身后';
    if(b.redRingouts.length)phase='重拳击飞';
    if(cast)phase=b.time<cast.strikeAt?'展开双臂 · 缓慢升空':
     b.time<=cast.end?`阳光普照 · ${cast.pulse} / 20 次`:'回到原位';
    $('skill-phase').textContent=phase;
    return;
   }
   $('skill-phase').textContent=u.mode==='bite'?'近身持续啃食':'自动接近目标';
   return;
  }
  if(u.abilityId===BLOOM){
   const cast=u.skill?.kind===BLOOM?u.skill:null,remaining=Math.max(0,(u.bloomReadyAt??0)-b.time);
   if(u.star===3){
    const shot=b.projectiles.some(p=>p.source===u.id&&p.mode==='firework');
    const field=b.zones.some(zone=>zone.source===u.id);
    $('skill-phase').textContent=shot?'烟花升空':field?'万象毒域':u.cooldown>0?`冷却 · ${u.cooldown.toFixed(1)} 秒`:'准备发射';
   }else $('skill-phase').textContent=cast?u.star===5?bloomPhase(b.time-cast.start):BLOOM_STARS[u.star-1].name:
    remaining>0?`冷却 · ${remaining.toFixed(1)} 秒`:'等待目标';
   return;
  }
  const s=u.skill;
  if(b.lab?.kind==='frost'){
   const prisoners=b.units.filter(target=>target.frostPrison?.source===u.id).length;
   const cells=b.frostFields.filter(field=>field.attack.source===u.id).flatMap(field=>field.cells).filter(tile=>tile.start<=b.time&&tile.until>b.time).length;
   $('skill-phase').textContent=s?.phase==='charge'?`嘴部蓄力 · ${(s.releaseAt-b.time).toFixed(1)} 秒`:s?.phase==='exhale'?'寒冰豆化作冰雾':prisoners?`${prisoners} 个目标冰封中`:u.frostSpray?'抛射冰晶 · 每秒4颗':
    cells?`冰霜覆盖 ${cells} 格`:u.star===5&&u.cooldown>0?`冷却 · ${u.cooldown.toFixed(1)} 秒`:'寻找目标';
   return;
  }
  if(b.lab?.kind===SNAPPING_VINE){
   const roller=b.vineRollers.find(item=>item.source===u.id);
   const swallowing=b.units.some(item=>item.vineSwallow?.source===u.id);
   $('skill-phase').textContent=roller?roller.phase==='seeds'?'五片抛射':roller.phase==='gather'?'碎片依次滚向中心':roller.phase==='break'?'球体解体':
    roller.fullUntil?`${roller.crush?'重砸':'满载滚动'} · ${(roller.fullUntil-b.time).toFixed(1)} 秒`:roller.incoming.length?`吸收部件 · ${roller.parts.length}/20 片`:`滚动追击 · ${roller.parts.length}/20 片`:
    swallowing?'吞咽':s?s.star>=4?(s.fired?'喷出碎片':'张嘴蓄力'):(s.fired?'收口':'张嘴咬合'):
    Math.max(u.cooldown,(u.vineReadyAt??0)-b.time)>0?`冷却 · ${Math.max(u.cooldown,(u.vineReadyAt??0)-b.time).toFixed(1)} 秒`:'寻找目标';
   return;
  }
  if(b.lab?.kind===UMBER_MUSHROOM){
   const debuffs=b.units.flatMap(target=>['bleed','blind'].map(kind=>statusOf(target,kind,b.time))
    .filter(status=>status?.source===u.id));
   const statusText=debuffs.map(status=>`${STATUS_TYPES[status.kind].name} ${(status.until-b.time).toFixed(1)} 秒`).join(' · ');
   const action=s?.hit?(s.landing?'背刺暴击':'挥击命中'):s?.landing?'移至目标身后':s?.held?'抓住目标':s?'准备挥击':
    u.cooldown>0?`冷却 · ${u.cooldown.toFixed(1)} 秒`:'寻找目标';
   $('skill-phase').textContent=[action,statusText].filter(Boolean).join(' · ');
   return;
  }
  if(b.lab?.kind===WOODLAND_MUSHROOM){
   const marks=b.units.reduce((total,target)=>total+(target.woodlandMarks??[]).filter(mark=>mark.source===u.id&&!mark.resolved).length,0);
   const ready=Math.max(0,(u.woodlandReadyAt??0)-b.time);
   const fast=u.woodlandBoost?.until>b.time;
   $('skill-phase').textContent=u.rebirthLeft>0?'升星重塑':s?.kind===WOODLAND_MUSHROOM?woodlandPhase(s,b.time):
    marks?`${marks} 个目标等待十字结算`:fast?`极速普攻 · ${(u.woodlandBoost.until-b.time).toFixed(1)} 秒`:
    ready>0?`冷却 · ${ready.toFixed(1)} 秒`:'寻找目标';
   return;
  }
  $('skill-phase').textContent=u.rebirthLeft>0?'消散 → 光柱重塑 → 星级揭示':s?s.kind==='nut'?(s.age<.65?'蓄力锁区':s.age<1.45?'旋转腾空':'重砸驻留'):`万向散射 · ${s.tick}/20轮`:b.projectiles.some(p=>p.mode==='firework')?'毒烟花正在升空':b.zones.some(z=>z.global)?'全屏毒域 · 所有地块染毒':u.cooldown>0?`冷却 · ${u.cooldown.toFixed(1)}秒`:'寻找目标';
 }
}
