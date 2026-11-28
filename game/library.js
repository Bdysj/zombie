import {availableCatalogs,selectedCatalog,catalogCards} from './catalog-policy.js';
import {ZOMBIES} from './duel.js';
import {PLANTS,statsFor} from './config.js';
import {abilityInfo} from './abilities.js';
import {loadZombieSkills,zombieSkillInfo} from './zombie-library.js';
const $=id=>document.getElementById(id);
export class Library{
 constructor(api){this.api=api;this.kind='frost';this.star=5;this.host='native';this.open=true;this.catalog='plants';this.zombieKind='normal';this.lastTeam=null;this.zombieSkills=null;this.zombieError=false;
 $('open-library').onclick=()=>this.show();$('close-library').onclick=()=>{this.open=false;document.querySelector('.app').classList.add('sidebar-closed');$('open-library').focus();};
 $('library-categories').onclick=e=>{const button=e.target.closest('[data-catalog]');if(button)this.show(button.dataset.catalog);};
 $('plant-list').onclick=e=>{const b=e.target.closest('[data-kind]');if(b&&this.catalog==='plants'){this.kind=b.dataset.kind;this.render();if(this.api.battle.training)this.demo();}const z=e.target.closest('[data-zombie]');if(z&&this.catalog==='zombies'){this.zombieKind=z.dataset.zombie;this.render();if(this.api.battle.training)this.demo();}};
 $('star-picker').onclick=e=>{const button=e.target.closest('[data-star]');if(button){this.star=Number(button.dataset.star);this.render();if(this.api.battle.training)this.demo();}};
 $('skill-host').onchange=e=>{this.host=e.target.value;if(this.api.battle.training)this.demo();};$('replay-skill').onclick=()=>this.demo();$('return-match').onclick=()=>this.api.exitTrial();
 $('preview-upgrade').onclick=()=>{if(this.catalog!=='plants')return;this.demo();const b=this.api.battle,u=b.units.find(u=>u.invulnerable);u.star=Math.max(1,this.star-1);Object.assign(u,u.kind?statsFor(u.kind,u.star):{maxHp:u.maxHp/1.55});u.hp=u.maxHp;b.merge(u,null);this.api.frame();};this.render();
 this.zombieReady=loadZombieSkills().then(skills=>{this.zombieSkills=skills;if(this.catalog==='zombies')this.render();}).catch(()=>{this.zombieError=true;if(this.catalog==='zombies')this.render();});
 }
 show(catalog=this.catalog){this.catalog=selectedCatalog(catalog,this.api.team);this.open=true;document.querySelector('.app').classList.remove('sidebar-closed');this.render();$('library').scrollTop=0;if(matchMedia('(max-width:760px)').matches)$('library').scrollIntoView({block:'start'});}
 demo(){this.api.enterTrial(this.catalog==='zombies'?{catalog:'zombies',kind:this.zombieKind,star:this.star,host:'native'}:{kind:this.kind,star:this.star,host:this.host});this.render();}
 render(){
  this.catalog=selectedCatalog(this.catalog,this.api.team);this.lastTeam=this.api.team;const zombie=this.catalog==='zombies';$('welcome-trial').hidden=this.api.team==='zombies';$('welcome-zombies').hidden=this.api.team==='plants';
  $('library').setAttribute('aria-label',zombie?'僵尸技能':'植物技能');$('library-title').textContent=zombie?'僵尸技能':'植物技能';$('library-eyebrow').textContent=zombie?'ZOMBIE SKILL ATLAS':'ENCHANTMENT ATLAS';$('library-intro').textContent=zombie?'按星级查看普通僵尸的攻击、伸手与拖拽能力。':'技能可以附魔给任意植物或僵尸。';$('close-library').setAttribute('aria-label',zombie?'收起僵尸技能':'收起植物技能');
  for(const button of $('library-categories').querySelectorAll('[data-catalog]')){button.hidden=!availableCatalogs(this.api.team).includes(button.dataset.catalog);button.setAttribute('aria-pressed',String(button.dataset.catalog===this.catalog));}
  $('skill-host').closest('.field').hidden=zombie;$('replay-skill').closest('.lab-actions').hidden=false;$('preview-upgrade').hidden=zombie;
  $('star-picker').innerHTML=[1,2,3,4,5].map(n=>`<button data-star="${n}" aria-pressed="${n===this.star}">${n}星</button>`).join('');
  let skill,stats;
  if(zombie){
   $('plant-list').innerHTML=catalogCards('zombies').map(key=>`<button data-zombie="${key}" class="${key===this.zombieKind?'active':''}" aria-pressed="${key===this.zombieKind}">${this.api.portrait(key)}<span>${ZOMBIES[key].name}</span></button>`).join('');
   if(this.zombieKind!=='normal'){const d=ZOMBIES[this.zombieKind];skill={name:d.name+' · '+this.star+'星',timing:'本路近身攻击',steps:['沿本路接近敌方角色',this.zombieKind==='shield'?'正面护盾优先吸收伤害':this.zombieKind==='charger'?'以更高移动速度接近目标':'以较高生命承受前排伤害','进入近身范围后持续啃咬'],note:'当前展示该卡牌的基础能力；独立专属技能待后续设计。'};stats=`生命 ${Math.round(d.hp*Math.pow(1.55,this.star-1))} · 伤害 ${Math.round(d.damage*Math.pow(1.45,this.star-1))}`;}else if(this.zombieSkills){skill=zombieSkillInfo(this.zombieSkills.normal,this.star);stats=skill.stats;}
   else{skill={name:this.zombieError?'暂时无法读取技能':'正在读取技能',timing:'',steps:[],note:this.zombieError?'请刷新页面后重试。':''};stats='';}
  }else{const s=statsFor(this.kind,this.star);skill=abilityInfo(this.kind,this.star);stats=`原生生命 ${Math.round(s.maxHp)} · 面板伤害 ${Math.round(s.damage)}`;$('plant-list').innerHTML=catalogCards('plants').map(k=>{const v=PLANTS[k];return `<button data-kind="${k}" class="${k===this.kind?'active':''}"><img alt="" src="./game/assets/${v.clip}.png"><span>${v.name}</span></button>`;}).join('');}
  $('skill-name').textContent=skill.name;$('skill-stats').textContent=stats;$('skill-timing').textContent=skill.timing;$('skill-timing').hidden=!skill.timing;$('skill-steps').replaceChildren(...skill.steps.map((text,i)=>{const row=document.createElement('li'),number=document.createElement('b'),description=document.createElement('span');number.textContent=`0${i+1}`;description.textContent=text;row.append(number,description);return row;}));$('skill-note').textContent=skill.note;
  $('preview-upgrade').disabled=this.star===1;$('return-match').hidden=!this.api.battle.training;$('replay-skill').textContent=this.api.battle.training?'重播技能':'进入技能演示';$('skill-phase').textContent=zombie?`${ZOMBIES[this.zombieKind].name} · ${this.star}星技能说明`:'选择技能后可进入独立演示';
 }
 update(){if(this.api.team!==this.lastTeam)this.render();const b=this.api.battle;$('return-match').hidden=!b.training;if(!b.training)return;const u=b.units.find(u=>u.invulnerable);if(!u)return;if(b.lab?.catalog==='zombies'){const g=u.grab;$('skill-phase').textContent=g?g.age<.2?'锁定目标':g.age<.45?'伸长手臂':g.age<1?'拖拽植物':'收回手臂':u.mode==='bite'?'近身持续啃咬':u.grabCooldown>0?`抓取冷却 · ${u.grabCooldown.toFixed(1)}秒`:'自动接近目标';return;}const s=u.skill;let text=u.rebirthLeft>0?'消散 → 光柱重塑 → 星级揭示':s?s.kind==='nut'?(s.age<.65?'蓄力锁区':s.age<1.45?'旋转腾空':'重砸驻留'):s.kind==='frost'?`持续喷射 · ${s.age.toFixed(1)} / 3秒`:`万向散射 · ${s.tick}/20轮`:b.projectiles.some(p=>p.mode==='firework')?'毒烟花正在升空':b.zones.some(z=>z.global)?'全屏毒域 · 所有地块染毒':u.cooldown>0?`冷却 · ${u.cooldown.toFixed(1)}秒`:'寻找目标';$('skill-phase').textContent=text;}
}
