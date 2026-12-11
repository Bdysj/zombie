# 交接说明（2026-12-11）

## 已完成
- 全部 87 名角色（53 植物 + 34 僵尸）改为多部件 3D 模型：`game/models3d-*.js`，注册入口 `game/models3d-index.js` / `game/models3d-shared.js`。
- 2D 贴图已清除：头像、图鉴预览、战场全部 3D；残影特效改为 3D 幽灵（`game/rig-afterimage.js`）。
- 规则重做为 1v1 卡牌对决（默认模式）：`game/card-clash.js`、`game/clash-rules.js`、`game/clash-ui.js`、`game/duel.js`、`game/rooms.js`。规则见 README「规则（卡牌对决）」。支持单人 / 同屏双人 / 联机双人。
- 战斗模拟与 UI 性能优化完成（`docs/perf/sim.md`，结果指纹不变：`node game/sim-bench.js fingerprint`）。

## 未完成：卡顿优化（渲染 + 特效）
目标：40 个 5★ 单位同屏，平均帧 ≤16.7ms，p95 ≤25ms。当前最佳约 35ms / 50ms（优化前 175ms / 208ms）。

基准测试：先 `npm start` 启动服务（端口 5666），然后
`node tools/bench-perf.mjs --counts 10,20,40 --seconds 8 [--profile] [--draws] [--churn] [--diagnose] --label X`
`?nobatch=1` 可关闭模型合批对比。特效基准：`node docs/perf/vfx-bench.mjs 12 soak --mem=180`。

渲染（`world.js`、`actors.js`、`perf-batch.js`、`skill-bloom.js`）剩余：
1. `actors.suppressAtlasMaterials` 每帧遍历整个场景 → 改为注册式。
2. 场景约 7–8k 个对象，`updateMatrixWorld`/投影开销大。
3. bloom 标记的特效材质在主画面与 bloom pass 之间切换 outputColorSpace（原因未明）。
4. 透明模型部件、粒子每帧 material.version 递增。
5. 合批后的模型外观尚未逐一目视核对（截图在旧机器 `.playwright-cli/perf/*/shot-40.png`，未上传）。
6. 尚未写 `game/tests/perf-*.test.js`。

特效（`*-vfx.js`、`stage-effects.js`、`status-vfx.js`）剩余：
1. `stage-effects.js` 约 101 行 captureStageFragments：每块碎片克隆几何体和材质，需池化（最大的剩余开销）。
2. `woodland-assassin-vfx.js`、`plant-special-vfx.js:780` releaseStage、`status-vfx.remove` 的资源反复创建/销毁。
3. `status-vfx.js` 新的 BadgeBatch（状态图标合批）未做画面核对。
4. 3 分钟内存浸泡测试、正式前后对比、`vfx-perf` 测试均未做。

## 注意
- 收尾时没有跑完整 `npm test`（只做了所有 JS 的语法检查和部分定向测试）。新机器上请先跑一次 `npm test`。
- 平衡：AI 对 AI 植物胜率约 55%；玩家手动下牌时植物能否拆塔尚未复测；单人模式玩家不操作约 49 秒即败，AI 可能偏强。
