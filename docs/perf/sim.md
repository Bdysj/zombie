# perf-sim (task-16): battle simulation + HUD/UI

Machine was heavily loaded (load avg 25–160 on 8 cores; other agents running Chrome). Node figures are
**min of 3 runs** of 300 ticks at dt=1/60; before = pristine copy of `game/` taken before any edits
(`/tmp/zombie-orig`), after = working tree. Scenarios come from `game/sim-bench.js`
(`node game/sim-bench.js perf 10 20 40`): N units, half per team, mixed shooters/tanks vs. zombies,
HP ×40 so the unit count stays at N while they fight.

## Simulation — CPU ms per `battle.step(1/60)` (node, headless)

| mode | units | before cpu ms/tick | after cpu ms/tick | before wall p50 | after wall p50 |
|---|---|---|---|---|---|
| card clash | 10 | 0.390 | 0.247 | 0.254 | 0.154 |
| card clash | 20 | 1.043 | 0.776 | 0.712 | 0.434 |
| **card clash** | **40** | **2.940** | **1.070** (−64%) | **3.075** | **0.781** (−75%) |
| auto-chess | 10 | 0.228 | 0.168 | 0.164 | 0.075 |
| auto-chess | 20 | 0.401 | 0.261 | 0.316 | 0.185 |
| **auto-chess** | **40** | **1.269** | **0.603** (−52%) | **1.197** | **0.517** (−57%) |

`snapshot()` is a shallow view (0.003–0.04 ms) — no deep clone per frame, nothing to fix.

## Browser frame breakdown, 40 units (card clash, `__garden.perf` probe + CDP Performance metrics)

| per frame | before (load ~126) | after (load ~30) |
|---|---|---|
| ui() JS | 0.46–0.66 ms | 0.20–0.28 ms |
| Recalc style (CDP) | 1.37 ms, 1.9×/frame | 0.48–0.59 ms, 1.0×/frame |
| Layout (CDP) | 2.59 ms, 1.9×/frame | 0.22–0.33 ms, 1.0×/frame |
| sim per step | ~1.9 ms | ~0.5 ms |

(World render dominates frame time — that is perf-render's task-14. Because the frame loop catches up
with fixed 1/60 steps, slow render frames ran up to 6 sim steps/frame; cheaper steps shrink that spiral.)

## What changed

* `duel.js` `targets()` → pure `isTarget()` predicate with cheap team/hp/id checks first
  (mire/pumpkin/layer/airborne only for survivors), no `filter` closure.
* `autochess.js` `findNearestAutoEnemy` scans `battle.units` once, distance first, predicate only for
  candidates that would win, plus an exact lower-bound skip (`max(|dx|,|dz|) − r − 0.8`) before `hypot`;
  new `findNearestAutoEnemyPair` merges the "in range" and "anywhere" searches (were 2–4 scans/unit/tick);
  `stepAutoBolt` same treatment; separation steering checks distance before layer; `unitBodyRadius` one Map lookup.
* `card-clash.js` uses the pair search; `computeSynergies` (2×/tick) reuses objects when counts are
  unchanged; separation check reordered.
* `plant-layers.js` `syncPlantLayers` (3×/tick, O(n²)) skips per-plant cell scans when the team has no
  flower pot / lily pad (baseUnder is provably null).
* `main.js` HUD: all per-frame `textContent` / `style` / `hidden` / `disabled` / `dataset` / aria writes go
  through diffing setters (`setText/setStyle/setProp/setData/setAttr`). `card-view.js` hand cards likewise.
  Opt-in probe `__garden.perf.start()/report()`.
* `style.css`: removed `backdrop-filter` from `.round-button, select` (over the live WebGL canvas → re-blur
  every frame); card spark motes (12/card, `infinite` + box-shadow) only animate when visible
  (selected / can-evolve) instead of always.
* perf-vfx fixed `damage-numbers.js` reading `clientWidth` each frame (forced layout after HUD writes).

## Determinism

`node game/sim-bench.js fingerprint` hashes 12 full AI-vs-AI card-clash matches (balance-test seeds/decks),
3 auto-chess combats (10/20/40 units) and 2 card-clash army fights (20/32 units): winners, times, crowns,
kills, every event type and unit state digests every 10–15 ticks. Before and after are byte-identical:
`d93606b16783a99afa8a81864ebe433da846b53a`. `game/tests/sim-perf.test.js` checks the fast scans against the
verbatim legacy filter during 40-unit fights.
