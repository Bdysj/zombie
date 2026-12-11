# Perf baseline (before fixes) — 2026-12-11

Command: `node tools/bench-perf.mjs --counts 10,20,40 --seconds 8 --profile --label baseline`
(Chrome headless, ANGLE Metal on Apple M3, 1600x1000 @ DPR 2 → renderer pixelRatio 1.5; units are 5★, immortal, ~70% plants,
fighting in card-clash; AI disabled. NOTE: machine load average was ~60 during the run, so absolute ms are inflated.)

| units | frame avg ms | frame p95 ms | world.update avg ms | sim step avg ms | draw calls/frame | triangles | programs | scene meshes |
|---|---|---|---|---|---|---|---|---|
| 10 | 503.5 (compile stalls) | 177.3 | 559.0 | 1.6 | 1001 | 100k | 107 | 1442 |
| 20 | 174.8 | 153.0 | 155.2 | 3.8 | 1868 | 188k | 65 | 2251 |
| 40 | 174.9 | 208.3 | 163.9 | 4.6 | 4146 | 413k | 79 | 6270 |

## CPU profile highlights
- n=10/20: **`getProgramInfoLog` 22–64% self time** + `getProgram/getParameters/getProgramCacheKey` — shader programs are
  being re-linked continuously (40–64 `linkProgram` calls per 6 s in steady state, `tools/bench-perf.mjs --diagnose`).
  Cause: materials created per projectile / per flash and disposed again → program refcount hits 0 → program destroyed →
  next material recompiles. Top material creators (per 6 s @20 units):
  - actors.js shot visuals: 252+63 `makeGlow` SpriteMaterials + 63 MeshBasicMaterials (each projectile)
  - effects.js `flash`/`pulse`/`number` (makeGlow, ring → new TorusGeometry each time)
  - cactus-vfx.js, freeze-vfx.js `syncIceSurface`, stage-effects.js `StageBursts.spawn`
- n=40: three.js render loop dominates (getProgram/getParameters 17%, renderBufferDirect, projectObject, bindVertexArray,
  drawElements, sort) — **~4100 draw calls/frame** (≈100 per unit: 25–110 mesh parts per 3D model + bars/labels/proxies).
- Sim (battle.step) 1.6–4.6 ms/frame — not the bottleneck.
