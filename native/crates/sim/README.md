# sim：规则模拟

纯规则，无图形、无外部依赖。每秒 30 步，全部整数运算；战斗里没有随机数。所有数值在 `src/data.rs`。

## 坐标和单位
| 量 | 存法 |
|---|---|
| 位置 | `V2 {x, y}`，1 格 = 30 000。x 从 0（植物后沿）到 10 格（僵尸后沿），y 从 0（远）到 5 格（近） |
| 速度 | 千分之一格每秒，正好等于每步走的位置单位 |
| 生命、伤害 | 十分之一点 |
| 时间 | 步，30 步 = 1 秒 |
| 倍率 | 千分比 |

`V2::to_cells()` 给画面用的浮点格坐标；它的结果不许再送回模拟。

## 一夜战斗
```rust
let rules = Rules::default();
let mut battle = Battle::new(&rules, &Setup { units, side_towers: [2, 2] });
let mut events = Vec::new();
while !battle.over {
    events.clear();
    battle.step(&rules, &[plant_input, zombie_input], &mut events); // 1/30 秒
}
let bytes = battle.save();            // 快照；Battle::load(&bytes) 读回
let check = battle.hash();            // 联机时比对
```
- 输入：`Input { mouse, down }`，每方每步一个。塔光追着 `mouse` 走，`None` 表示保持原目标。
- 状态：`battle.units`（下标就是角色编号，整夜不变）、`shots`、`lights`。画面读状态，插值自己做。
- 事件：`Event`，说明见 `src/battle/event.rs`。`AttackStart.hit_in` 在出手时就定死，动画按它对齐；中途被打断会收到 `AttackCancel`。
- 画面和界面不得修改 `Battle`。

## 整局
```rust
let mut ev = Vec::new();
let decks = [Deck::small(Kind::Pea, &plants, 2), Deck::small(Kind::Charger, &zombies, 2)]; // 灰盒；正式用 Deck::new
let mut m = Match::new(&rules, seed, decks, Mode::COMPUTER, &mut ev); // 联机用 Mode::ONLINE
m.command(&rules, Side::Plants, Cmd::Play { card: 0, cell: Cell::new(3, 3) }, &mut ev)?;  // 布阵
m.step(&rules, &[plant_input, zombie_input], &mut ev);                                  // 每 1/30 秒，所有阶段都调
```
- 阶段 `m.phase`：`Plan` → `Reveal` → `Fight` → `Settle` → 下一夜，或 `Over`。`m.left` 是揭晓、砸塔剩余的步数。
- 布阵命令 `Cmd`：`Keep`（三张留两张，必须先做）、`Play`、`PlayCrystal`、`Offer`（献给塔）、`Move`、`Remove`、`Seal`（被拆后再次孕育）、`Discard`、`Undo`、`Ready`、`NotReady`。
- 被拒绝时返回 `Deny`，状态不变。原因有：光不够、人满、已有王牌、挪动用完、孕育中、已有花苞、满星等。
- `m.check(rules, side, cmd)`：不执行，只问行不行、花多少光（负数是返还）。`player.legal_cells(rules, |c| Cmd::Play { card, cell: c })`：手里这张牌能放的格子，含能升星的队友。
- `m.setup_seen_by(side)`：自己现在的阵加上对手上一次亮出的阵，直接交给 `preview`。
- `m.setup()` 是今夜真正的开战阵容。战斗里的角色编号 = 只在开战时按双方阵容排列，中途会有人加入；请用 `Unit::who` 加 `side` 对应 `Fighter::id`。
- 双方抽牌用各自的随机数，布阵只动自己的数据，先后顺序不影响结果。联机时可以把对手的命令扣到双方都准备好再执行；**唯一的例外是花苞**，封苞要立刻告诉对手。
- 封苞能不能撤销看模式：联机不能；打电脑可以，撤销时有 `Unsealed` 事件。封苞之后的新操作两种模式都能撤销。
- `m.players[对手]` 里有对手的手牌和当夜改动。画面和电脑对手不许读，只能用 `m.seen` 和公开信息（王牌、塔、`Sealed` 事件）。
- `m.save()` / `Match::load()` / `m.hash()` 同战斗。

修改器命令见 `game/toys.rs`，用过之后 `m.toyed` 为真，布阵时双方阵容公开。登顶目前只有 pea 和 charger。电脑对手见 `bots/planner.rs`：布阵 `Bot::Thinker.plan(...)`，战斗中每步 `Bot::Thinker.hand(...)`。

## 预览
`preview(rules, &setup, &towers, light)`：把真实战斗在副本上跑完，返回第一下打谁、先被谁打、影响格子、砸哪座塔、空行、越线。纯函数，可多线程。不返回谁会赢。

## 对条文的理解
director 已确认：空行走法、掘墓工出土点、减速同时减移速和攻速、冲锋不吃空地快走。
以下简报没写，是我取的值，不是条文：
- 直射子弹每秒 12 格，不追踪；飞过射程 1 格后消失。
- 近战出手后目标退开不超过 0.4 格仍算打中；目标没了就换一个够得着的，没有就取消，不进入间隔。
- 被推开或被晕会打断正在进行的出手。
- 减速不叠加，取最强的一个。
- 封苞的角色照常战斗。撑满 `bud_left` 就护住了（`Event::BudHeld`，`Unit::bud_safe`），之后倒下也会绽放：第一次 14 秒，被拆过一次 8 秒，两次以上 5 秒。提前打完而它还活着也算。
- 晶核只能用来升星，不能用来上场新角色。
- 拆苞的 2 光下一夜发，不受“最多留 3 点”限制。
- 牌袋里没有王牌、又轮到王牌保底时，先把一整套牌加进袋里再取王牌。
- 没在自己那一行走路时可以绕过同伴；在自己那一行只会排队。

## 测试工具
```
cargo run --release --bin simtest -- place games=400           # 测试 2、2b、2c、4、18
cargo run --release --bin simtest -- lazy games=400            # 测试 20
cargo run --release --bin simtest -- lights games=200          # 测试 3 的单夜版
cargo run --release --bin simtest -- tell games=2              # 布阵图和文字过程
cargo run --release --bin simtest -- lazy pea.atk=110 line=off # 临时改数值或规则，不改文件
```
每张表第一行写明工具版本和参数。加 `pause=文件` 后，该文件存在时批量会停住不占 CPU。
