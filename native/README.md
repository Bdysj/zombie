# native：游戏本体（Rust + Bevy 0.20.1）

## 角色查看器

查看器是游戏客户端内置子命令。以下 `viewer.exe` 可替换为 `target/fast/zombie.exe`。开发版直接读 `art/out/` 的 .glb 和 .cues.json，自动烘焙贴图。

### 直接存图（不弹窗口，不抢桌面，推荐）
```
viewer.exe shot pea --all --out <文件.png>                      # 一张总表：8 个角度 + 每个动作 8 帧，命中帧一定在内并标“●命中”
viewer.exe shot pea --clip attack --frames 0,6,9,10,12,20 --out a.png
viewer.exe shot pea --yaws 0,45,90,135,180,225,270,315 --out turn.png
viewer.exe shot plants --out row.png                             # 同族站一排；也可写 all、zombies、pea,nut,normal
viewer.exe shot all --cam board --mode silhouette --out s.png    # 布阵镜头，1920×1080，真实屏幕大小
```
| 选项 | 值 |
|---|---|
| --cam | close（默认）、board（布阵镜头）、battle（交战镜头），后两个参数照 ART 第 2 节，植物朝右、僵尸朝左 |
| --mode | normal、silhouette（纯黑剪影）、gray（灰度） |
| --light | moon（只有月光）、tower（塔光照着）、back（逆光） |
| --star | 1 到 5，体型和走线亮度按 ART 第 5 节 |
| --mirror | 左右镜像 |
| --size、--cols、--zoom、--plain | 单张大小、列数、远近（大于 1 更远）、不要文字 |

失败时会写明原因，返回码不是 0。

### 开窗口看
`viewer.exe view pea`：改了 .glb 或 .cues.json 会自动重新载入，动作和角度保持不变。
1–9 动作（idle move deploy attack hit cast ultimate death victory），空格暂停，←→ 逐帧，左键点一下是大招出招（`hold` 型），回车收招；拖动转身，T 转台，滚轮远近，C 镜头，M 剪影/灰度，L 灯光，S 星级，Tab 换角色，P 截图。底部时间条：黄线是命中帧，绿段是循环，蓝段是待命。

## 独立编译与验证

下面的命令从 `native/` 执行。Windows 需 Rust MSVC 工具链、Windows SDK 和可用的 `rust-lld.exe`；若 Cargo 不在 PATH，请用 `$env:USERPROFILE\.cargo\bin\cargo.exe`。`--offline` 要求已缓存各锁文件指定的依赖。

```powershell
cargo build --locked --offline -p client --profile fast
cargo build --locked --offline --release --manifest-path crates/sim/Cargo.toml --bin gardenctl
cargo test --locked --offline --release --manifest-path crates/sim/Cargo.toml --lib --bin gardenctl
cargo test --locked --offline --profile fast -p cook -p stage -p play -p ui -p client
node --test (Get-ChildItem console/*.test.mjs).FullName
```

`crates/sim` 和 `console/desktop` 有自己的 Cargo 工程。独立编译时请将 `gardenctl.exe` 放在 `crates/sim/target/release`，或给管理端测试指定 `GARDENCTL`。管理端测试使用隔离目录与回环模拟服务。

## 无窗口 3D 工作台验收

使用临时发行副本，准备 UTF-8 JSON，根对象包含 `version: 1`、`revision: 1`、`config`（完整出厂配置）及 `scene`（如 `{"units":[{"kind":"pea","star":5,"col":1,"row":4},{"kind":"normal","star":5,"col":1,"row":4,"behavior":"dummy"}]}`）。以下参数中的路径均为绝对路径示例：

```powershell
& "D:\test\夜光花园\夜光花园.exe" workbench --lab "D:\test\scene.json" --out "D:\test\frames" --at 0.5,1.5,3.5 --size 1280x720
```

`--out` 必须保留，并指向新的输出目录；该模式不创建窗口。不要通过无参数启动、正常对局或管理端交互入口做静默测试。

## 完整发行

```powershell
python -B release.py dist-next --node "D:\node\node.exe" --mac-kit
```

只使用本地依赖，自动查找 `node.exe` 同目录或 `bin` 上一级的 LICENSE，可用 `--license` 覆盖。脚本调用规则引擎构建、ship 客户端构建、资源烘焙、管理服务和原生桌面安装脚本，再进行 ZIP 校验。`--mac-kit` 是可选的 Mac 管理端离线源码包。

输出必须是新路径，不允许覆盖已有游戏和用户配置。`CARGO_TARGET_DIR` 可指定客户端缓存；其余组件使用各自的默认缓存。底层 `pack` 只处理游戏和美术，不是完整发行命令，不能对现有发行目录调用。

## 目录
| 目录 | 内容 |
|---|---|
| crates/sim | 规则（rules 负责）。独立编译，不在工作区里，跑测试不会等客户端 |
| crates/stage | 共用的三维层：材质和灯光、载入、角色和动作、镜头 |
| crates/client | 游戏程序和查看器 |
| crates/cook | 贴图烘焙：PNG → BC7 + 完整 mipmap |
| crates/play | 实战、对局进度、战场和特效 |
| crates/ui | 输入和游戏交互 |
| console | 战斗管理中心、3D 工作台与皮肤管理 |
| vendor/bevy_pbr、vendor/wgpu-hal | 锁定的渲染补丁，构建需要 |
| cooked/、target/、bin/ | 自动生成，可以删 |
