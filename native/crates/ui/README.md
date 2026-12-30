# ui：界面与操作

| 文件 | 内容 | 需要 Bevy |
|---|---|---|
| types.rs | 输入、命令、画面反应的词汇；`Table` 是手能问规则的全部问题 | 否 |
| hands.rs | 操作状态机：拿起、吸附、放下、瞄准、登顶、修改器 | 否 |
| night.rs | 战斗事件和一夜结束时画面该出现什么 | 否 |
| desk.rs | 把 `sim::game::Match` 接成 `Table`；坐标换算 | 否 |
| foresight.rs | 后台线程提前算好每个落点的预览 | 否 |
| seat.rs | 上面几样合在一起，客户端只用它 | 否 |

## 客户端怎么用
```rust
let mut seat = Seat::new(Side::Plants, 3);              // 3 个预览线程
// 每帧：
seat.begin(&rules, &game);
for e in inputs { for o in seat.feed(ms, e, &rules, &game) { /* Out::Do 交给规则，Out::Show 交给画面 */ } }
if let Some(cmd) = seat.cmd(&game, &command) { game.command(&rules, seat.me, cmd, &mut events)?; }
seat.end(ms, &rules, &game);                            // 命令执行之后
// 交战每一步：
let (input, out) = seat.step(ms, &rules, &game);
```
- `In::Point` 每帧都要发，鼠标没动也要发，因为镜头可能动了。
- 时间用输入事件自己的时间戳，不用帧时间。
- 界面不推算规则：能不能放问 `Match::check`，预览来自 `sim::preview`。

## 测试
```
cargo test -p ui --no-default-features                                             # 几秒，不编译 Bevy
cargo test -p ui --no-default-features --release --test real_match -- --ignored --nocapture   # 拿起时的预览耗时
```
- `tests/cases.rs` 逐条跑 art/ui/input-cases.json。改操作先改那份清单。
- `tests/real_match.rs` 用真实规则：随机乱点、数字键一万次、预览与实战比对。

## 还没有
规则层还没有 4★ 技能、登顶和修改器，`desk.rs` 里 `ready`、`ults`、`toggle` 暂时返回空。画面部分还没写。
