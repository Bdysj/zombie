// Pure rule helpers for the 1v1 card battle (卡牌对决). No DOM / no Three.js.
// Everything here is deterministic and unit-tested in game/tests/card-clash-rules.test.js.

export const RARITIES = Object.freeze([
  Object.freeze({ id: 'common', name: '普通', stars: 1, minCost: 0, color: '#b8c4b0' }),
  Object.freeze({ id: 'rare', name: '稀有', stars: 2, minCost: 3, color: '#5fb7ff' }),
  Object.freeze({ id: 'epic', name: '史诗', stars: 3, minCost: 4, color: '#c77dff' }),
  Object.freeze({ id: 'legendary', name: '传说', stars: 4, minCost: 5, color: '#ffb23f' }),
  Object.freeze({ id: 'mythic', name: '神话', stars: 5, minCost: 7, color: '#ff5d73' }),
]);

export const CLASH_RULES = Object.freeze({
  deckSize: 12,
  maxLegendaryOrAbove: 4,
  maxMythic: 1,
  openingMulliganDuration: 15,
  comboWindow: 4,
  comboRefund: 1,
  counterMinHits: 3,
  counterRefund: 1,
  comebackPerCrown: 0.25,
  comebackMax: 0.5,
  coreRageRatio: 0.5,
  coreRageDamage: 320,
  coreRageRadius: 4.8,
  awakenStages: Object.freeze(['overdrive', 'overtime']),
});

/** Card rarity (and its star tier 1-5★) is derived from the card's energy cost. */
export function rarityOf(cost) {
  const c = Number(cost) || 0;
  let found = RARITIES[0];
  for (const r of RARITIES) if (c >= r.minCost) found = r;
  return found;
}

/**
 * Validate a 12-card deck. `metaOf(id)` must return {team, cost} or null.
 * Rules: exactly 12 unique cards of the chosen faction, ≤4 传说/神话 cards, ≤1 神话 card.
 */
export function validateDeck(team, cards, metaOf) {
  const errors = [];
  const list = Array.isArray(cards) ? cards : [];
  const unique = new Set(list);
  if (list.length !== CLASH_RULES.deckSize) errors.push(`卡组必须正好 ${CLASH_RULES.deckSize} 张（当前 ${list.length} 张）`);
  if (unique.size !== list.length) errors.push('同名卡在卡组中只能携带 1 张');
  let legendary = 0;
  let mythic = 0;
  let totalCost = 0;
  for (const id of unique) {
    const meta = metaOf(id);
    if (!meta) {
      errors.push(`未知卡牌：${id}`);
      continue;
    }
    if (meta.team !== team) errors.push(`${meta.name ?? id} 不属于本阵营`);
    const rarity = rarityOf(meta.cost);
    if (rarity.stars >= 4) legendary++;
    if (rarity.stars >= 5) mythic++;
    totalCost += meta.cost;
  }
  if (legendary > CLASH_RULES.maxLegendaryOrAbove) errors.push(`传说及以上卡最多 ${CLASH_RULES.maxLegendaryOrAbove} 张（当前 ${legendary} 张）`);
  if (mythic > CLASH_RULES.maxMythic) errors.push(`神话卡最多 ${CLASH_RULES.maxMythic} 张（当前 ${mythic} 张）`);
  return {
    ok: errors.length === 0,
    errors,
    legendary,
    mythic,
    avgCost: unique.size ? Number((totalCost / unique.size).toFixed(1)) : 0,
  };
}

/** Evolving onto a friendly unit costs the card cost plus 1⚡ per star above 1★ (2★=+1, 3★=+2, 4★=+3, 5★=+4). */
export function evolveCost(cost, nextStar) {
  return (Number(cost) || 0) + Math.max(0, (nextStar ?? 2) - 1);
}

/** Star ceiling for on-board evolution rises with the match: 1×→3★, 2×→4★, 3×/加时→5★. */
export function maxEvolveStar(energyStage, phase) {
  if (phase === 'overtime' || energyStage === 'overdrive' || energyStage === 'overtime') return 5;
  if (energyStage === 'surge') return 4;
  return 3;
}

/** Faction traits: 僵尸「尸潮」 attackers march with +60% max HP and +15% move speed; 植物「扎根」 defend from range. */
export const FACTION_TRAITS = Object.freeze({
  plants: Object.freeze({ name: '扎根', hpScale: 1, speedScale: 1, siegeReach: 0.6, text: '植物原地扎根，远程单位对敌方建筑射程 +0.6，可从己方半场直接轰击防线塔' }),
  zombies: Object.freeze({ name: '尸潮', hpScale: 1.75, speedScale: 1.15, siegeReach: 0, text: '僵尸单位生命 +75%、移速 +15%，以人海强攻防线' }),
});

/** Units deployed during 3× 决胜 or overtime arrive one star higher (觉醒时刻). */
export function deployStarFor(energyStage, phase) {
  return CLASH_RULES.awakenStages.includes(phase === 'overtime' ? 'overtime' : energyStage) ? 2 : 1;
}

/** Comeback: each crown behind adds +25% energy regeneration (max +50%). */
export function comebackBonus(myCrowns, foeCrowns) {
  const deficit = Math.max(0, (foeCrowns ?? 0) - (myCrowns ?? 0));
  return Math.min(CLASH_RULES.comebackMax, deficit * CLASH_RULES.comebackPerCrown);
}

/**
 * Combo (同流派连携): playing a card of the same synergy tag as your previous card within 4s refunds 1⚡.
 * `state` = {lastTag, lastAt}. Returns {combo, refund, state}.
 */
export function comboCheck(state, tag, time) {
  const combo = Boolean(state && state.lastTag && state.lastTag === tag && time - state.lastAt <= CLASH_RULES.comboWindow);
  return { combo, refund: combo ? CLASH_RULES.comboRefund : 0, state: { lastTag: combo ? null : tag, lastAt: time } };
}

/** Counter (完美反制): a spell that hits ≥3 enemies refunds 1⚡. */
export function counterRefund(hits) {
  return (hits ?? 0) >= CLASH_RULES.counterMinHits ? CLASH_RULES.counterRefund : 0;
}

export function emptyTeamStats() {
  return {
    cardsPlayed: 0,
    energySpent: 0,
    deploys: 0,
    spells: 0,
    evolves: 0,
    combos: 0,
    counters: 0,
    structureDamage: 0,
    unitDamage: 0,
    kills: 0,
    towersDestroyed: 0,
  };
}

export function createMatchStats() {
  return { teams: { plants: emptyTeamStats(), zombies: emptyTeamStats() }, cards: {} };
}

function cardRow(stats, team, card) {
  const key = `${team}:${card}`;
  stats.cards[key] ??= { team, card, structureDamage: 0, unitDamage: 0, kills: 0, plays: 0 };
  return stats.cards[key];
}

export function recordCardPlay(stats, team, card, { cost = 0, mode = 'deploy', combo = false, counter = false } = {}) {
  const t = stats.teams[team];
  if (!t) return;
  t.cardsPlayed++;
  t.energySpent += cost;
  if (mode === 'spell') t.spells++;
  else if (mode === 'evolve') t.evolves++;
  else t.deploys++;
  if (combo) t.combos++;
  if (counter) t.counters++;
  cardRow(stats, team, card).plays++;
}

export function recordDamage(stats, team, card, amount, { structure = false } = {}) {
  const t = stats.teams[team];
  if (!t || !(amount > 0)) return;
  if (structure) t.structureDamage += amount;
  else t.unitDamage += amount;
  if (card) {
    const row = cardRow(stats, team, card);
    if (structure) row.structureDamage += amount;
    else row.unitDamage += amount;
  }
}

export function recordKill(stats, team, card) {
  const t = stats.teams[team];
  if (!t) return;
  t.kills++;
  if (card) cardRow(stats, team, card).kills++;
}

export function mvpScore(row) {
  return row.structureDamage * 1.2 + row.unitDamage * 0.5 + row.kills * 90 + row.plays * 15;
}

/** MVP card per team and overall (prefers the winner's side). */
export function computeMvp(stats, winner) {
  const best = { plants: null, zombies: null };
  for (const row of Object.values(stats.cards)) {
    const score = mvpScore(row);
    if (!best[row.team] || score > best[row.team].score) best[row.team] = { ...row, score: Math.round(score) };
  }
  let overall = null;
  if (winner === 'plants' || winner === 'zombies') overall = best[winner] ?? best[winner === 'plants' ? 'zombies' : 'plants'];
  else overall = [best.plants, best.zombies].filter(Boolean).sort((a, b) => b.score - a.score)[0] ?? null;
  return { ...best, overall };
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds ?? 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
