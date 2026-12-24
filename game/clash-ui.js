// DOM helpers for the card battle HUD: rules panel, opening mulligan, play feed, hot-seat P2 bar, match summary.
import {CARD_CLASH_CONFIG,getCardMeta} from './card-clash.js';
import {CLASH_RULES,RARITIES,FACTION_TRAITS,formatClock} from './clash-rules.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TEAM_NAME={plants:'🌿 植物守护军',zombies:'💀 僵尸破城军'};
const C=CARD_CLASH_CONFIG,R=CLASH_RULES;

export function rulesHtml(){
 const rate=k=>C.energyRates[k];
 return `
<section><h3>🎯 胜利条件</h3>
<ul>
<li>双方各有 <b>上 / 中 / 下 3 座防线塔</b>（${C.towerHp} 血）与 <b>1 座主核</b>（${C.coreHp} 血）。</li>
<li>单位沿所在分路推进；某路敌塔被摧毁后，该路单位才会转攻主核。<b>摧毁主核立即获胜</b>（四冠绝杀）。</li>
<li>每摧毁 1 座塔 = <b>+1 👑</b> 并立即获得 +${C.towerKillEnergyBonus}⚡；该路部署线向前推进 ${C.sectorForwardPush} 格。</li>
<li>常规 ${formatClock(C.regularDuration)} 结束时皇冠多者胜；平局进入 <b>${C.overtimeDuration} 秒绝杀加时</b>：率先破塔者立即获胜；仍平局则按「最残建筑血量比 → 建筑总血量 → 场上兵力」裁定。</li>
<li>单局约 <b>5–7 分钟</b>（含 ${R.openingMulliganDuration} 秒起手调度）。</li>
</ul></section>
<section><h3>🃏 卡组与稀有度</h3>
<ul>
<li>卡组 <b>${R.deckSize} 张不重复</b> 同阵营角色；每阵营 4 套预设流派，也可自定义。</li>
<li>稀有度由费用决定，对应 1–5★ 星阶：${RARITIES.map(r=>`<span class="rarity-chip r-${r.id}">${r.name} ${'★'.repeat(r.stars)}（${r.minCost}+⚡）</span>`).join(' ')}</li>
<li>构筑限制：传说及以上最多 <b>${R.maxLegendaryOrAbove}</b> 张，神话最多 <b>${R.maxMythic}</b> 张。</li>
</ul></section>
<section><h3>✋ 手牌、起手调度与换牌</h3>
<ul>
<li>手牌 <b>${C.handSize} 张</b> + 1 张「下一张」预告，出牌后从牌库循环补牌。</li>
<li>开局 <b>${R.openingMulliganDuration} 秒起手调度</b>：勾选任意手牌免费重抽一次，双方确认或倒计时结束即开战。</li>
<li>对局中可花 <b>${C.mulliganCost}⚡</b> 换掉一张手牌（冷却 ${C.mulliganCooldown} 秒）。</li>
</ul></section>
<section><h3>⚡ 灵能曲线</h3>
<ul>
<li>初始 ${C.startEnergy}⚡，上限 <b>${C.maxEnergy}⚡</b>，持续回复：</li>
<li>0:00–${formatClock(C.surgeAt)} <b>1×</b>（${rate('normal')}/秒） → ${formatClock(C.surgeAt)}–${formatClock(C.overdriveStageAt)} <b>2× 狂潮</b>（${rate('surge')}/秒） → ${formatClock(C.overdriveStageAt)}–${formatClock(C.regularDuration)} <b>3× 决胜</b>（${rate('overdrive')}/秒）· 加时 ${rate('overtime')}/秒。</li>
</ul></section>
<section><h3>🛡 部署与自动战斗</h3>
<ul>
<li><b>召唤卡</b>：拖到己方半场任意分路落点；<b>瞬发奇袭卡</b>：全图任意落点立即生效。</li>
<li>单位自动索敌、自动普攻、攒满能量自动释放星级大招；防线塔与被激活的主核会自动射击来犯者。</li>
<li><b>战场进化</b>：把同名卡投到场上友军身上使其 ★+1（回血并充能）。费用 = 卡费 +（目标星级−1）。进化上限随时段解锁：1× 期 3★ → 2× 期 4★ → 3× 决胜/加时 5★。</li>
<li><b>觉醒时刻</b>：3× 决胜与加时阶段召唤的单位直接以 2★ 登场。</li>
<li><b>指挥官战技</b>（Q，${C.overdriveCost}⚡，冷却 ${C.overdriveCooldown} 秒）：植物「阳光圣佑」回血护盾加攻速 / 僵尸「亡灵号角」护盾加移速攻速。</li>
</ul></section>
<section><h3>🔗 连携与反制</h3>
<ul>
<li><b>流派羁绊</b>：场上同流派 2 / 4 名单位激活射手风暴、极寒冰域、剧毒暗影、坚甲壁垒、机械重装、狂欢军团增益。</li>
<li><b>同流派连携</b>：${R.comboWindow} 秒内连续打出两张同流派卡，第二张返还 ${R.comboRefund}⚡。</li>
<li><b>完美反制</b>：奇袭法术命中 ≥${R.counterMinHits} 名敌人，返还 ${R.counterRefund}⚡。</li>
<li>克制关系：范围法术克制人海；空中单位越过地面防线但怕三叶草/香蒲；磁力菇拆铁桶护甲；魅惑菇反制高费巨坦。</li>
</ul></section>
<section><h3>🔥 翻盘机制</h3>
<ul>
<li><b>逆境之怒</b>：每落后 1 顶皇冠，灵能回复 +${Math.round(R.comebackPerCrown*100)}%（最多 +${Math.round(R.comebackMax*100)}%）。</li>
<li><b>核心怒吼</b>：主核首次跌破 ${Math.round(R.coreRageRatio*100)}% 血量时爆发冲击波，对半径 ${R.coreRageRadius} 内敌军造成 ${R.coreRageDamage} 真实伤害并眩晕 1.2 秒（每局一次）。</li>
</ul></section>
<section><h3>⚖ 阵营特性</h3>
<ul>
<li>🌿 植物「${FACTION_TRAITS.plants.name}」：${FACTION_TRAITS.plants.text}。</li>
<li>💀 僵尸「${FACTION_TRAITS.zombies.name}」：${FACTION_TRAITS.zombies.text}。</li>
</ul></section>
<section><h3>🎮 对战方式与操作</h3>
<ul>
<li><b>单人</b>：迎战战术 AI。<b>同屏双人</b>：P1 用下方手牌（拖放指定落点，或按 1–5 自动打出已有手牌，Q 战技），P2 用上方手牌（点牌后点战场，数字 7–0，P 战技）。<b>联机双人</b>：创建房间分享 6 位房间码。</li>
<li>对方手牌数、灵能、皇冠实时可见；E 发送表情；结束后显示数据统计与 MVP。</li>
</ul></section>`;
}

export function rarityBadge(meta){
 if(!meta?.rarity)return '';
 return `<span class="rarity-chip r-${meta.rarity}" title="${esc(meta.rarityName)}">${'★'.repeat(meta.rarityStars??1)}</span>`;
}

/** Opening mulligan overlay for each locally controlled team. */
export function renderMulligan(host,battle,teams,{portrait,onToggle,onConfirm}){
 const om=battle.openingMulligan;
 const show=battle.phase==='mulligan'&&Boolean(om)&&teams.length>0;
 host.hidden=!show;
 if(!show){host.dataset.sig='';return;}
 const sig=JSON.stringify([teams,om.ready,teams.map(t=>(battle.hands?.[t]??[]).map(c=>c.unit)),om.marked]);
 const timer=host.querySelector('.mull-timer');
 if(timer)timer.textContent=`${Math.ceil(om.timeLeft)}s`;
 if(host.dataset.sig===sig)return;
 host.dataset.sig=sig;
 const cols=teams.map(team=>{
  const hand=battle.hands?.[team]??[];
  const marked=om.marked?.[team]??[];
  const ready=om.ready?.[team];
  const cards=hand.map((c,i)=>{
   const m=getCardMeta(c.unit)||c;
   return `<button type="button" class="mull-card${marked.includes(i)?' marked':''}" data-team="${team}" data-index="${i}" ${ready?'disabled':''}>
    <span class="mull-face">${portrait(c.unit)}</span><b class="mull-cost">${m.cost}⚡</b>${rarityBadge(m)}
    <strong>${esc(m.name)}</strong><small>${marked.includes(i)?'↻ 将重抽':esc(m.role||'')}</small></button>`;
  }).join('');
  return `<div class="mull-col" data-team="${team}"><h3>${TEAM_NAME[team]}${teams.length>1?(team===battle.playerTeam?' · P1':' · P2'):''}</h3>
   <div class="mull-cards">${cards}</div>
   <button type="button" class="primary-button mull-confirm" data-team="${team}" ${ready?'disabled':''}>${ready?'✓ 已确认，等待对手…':marked.length?`↻ 重抽 ${marked.length} 张并确认`:'✓ 保留起手并确认'}</button></div>`;
 }).join('');
 const foe=teams.length===1?(teams[0]==='plants'?'zombies':'plants'):null;
 host.innerHTML=`<div class="mull-card-wrap"><div class="mull-head"><div><span class="eyebrow">OPENING MULLIGAN · 起手调度</span>
  <h2>选择要重抽的起手牌</h2></div><span class="mull-timer">${Math.ceil(om.timeLeft)}s</span></div>
  <p class="muted">点击卡牌标记重抽（免费一次）。${foe?`对手：${om.ready?.[foe]?'✓ 已就绪':'⏳ 调度中…'}`:'双方确认后立即开战。'}</p>
  <div class="mull-cols">${cols}</div></div>`;
 for(const b of host.querySelectorAll('.mull-card'))b.onclick=()=>onToggle(b.dataset.team,Number(b.dataset.index));
 for(const b of host.querySelectorAll('.mull-confirm'))b.onclick=()=>onConfirm(b.dataset.team);
}

/** Card-play feed: slide-in card for every card played (opponent highlighted). */
export function pushPlayFeed(host,e,myTeam,portrait){
 if(!host)return;
 const m=getCardMeta(e.unit)||{name:e.name,cost:e.cost};
 const mine=e.team===myTeam;
 const el=document.createElement('div');
 el.className=`play-feed-item side-${e.team}${mine?' mine':' foe'} r-${m.rarity||'common'}`;
 const verb=e.mode==='spell'?'施放奇袭':e.mode==='evolve'?`进化至 ${e.star}★`:e.star>1?`召唤 ${e.star}★`:'召唤';
 el.innerHTML=`<span class="pf-face">${portrait(e.unit)}</span><span class="pf-text"><small>${mine?'我方':'敌方'}${verb}</small><strong>${esc(m.name)}</strong></span><b class="pf-cost">${e.cost}⚡</b>`;
 host.prepend(el);
 while(host.children.length>4)host.lastElementChild.remove();
 setTimeout(()=>el.classList.add('fade'),3200);
 setTimeout(()=>el.remove(),3700);
}

/** Hot-seat P2 hand bar. */
export function renderP2Bar(host,battle,team,{portrait,selected,onPick,onOverdrive}){
 const show=Boolean(battle.hotseat&&team&&['combat','overtime'].includes(battle.phase));
 host.hidden=!show;
 if(!show)return;
 const energy=battle.energy?.[team]??0;
 const hand=battle.hands?.[team]??[];
 const od=battle.overdrive?.[team];
 const odLeft=Math.max(0,(od?.readyAt??0)-battle.time);
 const sig=JSON.stringify([team,hand.map(c=>c.unit),Math.floor(energy),selected,Math.ceil(odLeft)]);
 const fill=host.querySelector('.p2-energy-fill');
 if(fill)fill.style.width=`${Math.min(100,energy/C.maxEnergy*100)}%`;
 const num=host.querySelector('.p2-energy-num');
 if(num)num.textContent=`${energy.toFixed(1)}/${C.maxEnergy}⚡`;
 if(host.dataset.sig===sig)return;
 host.dataset.sig=sig;
 const keys=['7','8','9','0'];
 host.innerHTML=`<span class="p2-tag">P2 ${TEAM_NAME[team]}</span>
  <div class="p2-energy"><div class="p2-energy-fill" style="width:${Math.min(100,energy/C.maxEnergy*100)}%"></div><span class="p2-energy-num">${energy.toFixed(1)}/${C.maxEnergy}⚡</span></div>
  <div class="p2-cards">${hand.map((c,i)=>{const m=getCardMeta(c.unit)||c;const ok=energy+1e-6>=m.cost;
   return `<button type="button" class="p2-card${selected===i?' selected':''}${ok?'':' poor'}" data-index="${i}" title="${esc(m.name)} · ${esc(m.description||'')}"><span class="p2-face">${portrait(c.unit)}</span><b>${m.cost}⚡</b>${rarityBadge(m)}<small>${keys[i]??''} ${esc(m.name)}</small></button>`;}).join('')}</div>
  <button type="button" class="p2-od" ${odLeft>0.05||energy<C.overdriveCost?'disabled':''}>${odLeft>0.05?`战技 ${Math.ceil(odLeft)}s`:`P 战技 ${C.overdriveCost}⚡`}</button>`;
 for(const b of host.querySelectorAll('.p2-card'))b.onclick=()=>onPick(Number(b.dataset.index));
 host.querySelector('.p2-od').onclick=onOverdrive;
}

export function nextStageInfo(battle){
 if(battle.phase==='overtime')return '⚡ 绝杀加时：率先破塔即胜';
 if(battle.phase==='mulligan')return '起手调度中';
 if(battle.phase!=='combat')return '';
 const t=battle.time??0;
 if(t<C.surgeAt)return `距 2× 狂潮 ${formatClock(C.surgeAt-t)}`;
 if(t<C.overdriveStageAt)return `距 3× 决胜 ${formatClock(C.overdriveStageAt-t)}`;
 return '觉醒时刻 · 召唤 2★ 登场';
}

export function summaryHtml(summary,playerTeam,cardName){
 if(!summary?.teams)return '';
 const rows=[
  ['出牌数','cardsPlayed'],['消耗灵能','energySpent'],['召唤 / 进化 / 法术',null],['连携 / 反制',null],
  ['击杀单位','kills'],['对建筑伤害','structureDamage'],['对单位伤害','unitDamage'],['摧毁防线塔','towersDestroyed'],
 ];
 const v=(t,key,label)=>{
  const s=summary.teams[t];
  if(label==='召唤 / 进化 / 法术')return `${s.deploys} / ${s.evolves} / ${s.spells}`;
  if(label==='连携 / 反制')return `${s.combos} / ${s.counters}`;
  return Math.round(s[key]??0);
 };
 const mvp=t=>{const m=summary.mvp?.[t];return m?`${esc(cardName(m.card))}<small>（建筑 ${Math.round(m.structureDamage)} · 击杀 ${m.kills}）</small>`:'—';};
 const overall=summary.mvp?.overall;
 return `${overall?`<div class="mvp-banner"><span>🏅 全场 MVP</span><strong>${esc(cardName(overall.card))}</strong><small>${TEAM_NAME[overall.team]} · 评分 ${overall.score}</small></div>`:''}
 <table class="summary-table"><thead><tr><th></th><th>${TEAM_NAME.plants}${playerTeam==='plants'?' (我)':''}</th><th>${TEAM_NAME.zombies}${playerTeam==='zombies'?' (我)':''}</th></tr></thead>
 <tbody>${rows.map(([label,key])=>`<tr><td>${label}</td><td>${v('plants',key,label)}</td><td>${v('zombies',key,label)}</td></tr>`).join('')}
 <tr><td>阵营 MVP</td><td>${mvp('plants')}</td><td>${mvp('zombies')}</td></tr></tbody></table>
 <p class="muted">对局时长 ${formatClock(summary.duration)}</p>`;
}
