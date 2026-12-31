# 夜光花园 · 造境工坊 0.6.2

[![构建安装包](https://github.com/Bdysj/zombie/actions/workflows/installers.yml/badge.svg?branch=main)](https://github.com/Bdysj/zombie/actions/workflows/installers.yml)

一款用 Rust 和 Bevy 制作的 3D 布阵对战游戏。选择植物或僵尸，在每夜开战前调整前后排、分配塔光、合成升星。可以离线挑战电脑，也可以和同一局域网里的朋友对战。

![报纸僵尸的五个星级](design/v2/shots-news/stars.png)

## 下载安装

在 [v0.6.2 正式发布页](https://github.com/Bdysj/zombie/releases/tag/v0.6.2) 的 **Assets** 中下载对应平台的安装包。**Source code** 和仓库的 **Code → Download ZIP** 都是源码，不是安装包。

| 平台 | 安装包 | 使用方法 |
| --- | --- | --- |
| Windows 10/11 x64 | [NightGarden-0.6.2-windows-x64-setup.exe](https://github.com/Bdysj/zombie/releases/download/v0.6.2/NightGarden-0.6.2-windows-x64-setup.exe) | 按当前用户安装。完成时可选择把游戏（默认勾选）和管理中心（默认不勾选）放到桌面，开始菜单里两者都有。管理中心需要系统 WebView2 Runtime。 |
| macOS 13+ · Apple Silicon | [NightGarden-0.6.2-macos-arm64.dmg](https://github.com/Bdysj/zombie/releases/download/v0.6.2/NightGarden-0.6.2-macos-arm64.dmg) | 打开磁盘映像，将同版游戏和管理中心一起拖入「应用程序」，保留原名以便管理中心启动独立 3D 工作台。不适用于 Intel Mac。 |

安装包旁有同名 `.sha256` 文件。可用 PowerShell 的 `Get-FileHash` 或 macOS 的 `shasum -a 256` 核对。当前 CI 没有配置 Windows 商业代码签名、Apple Developer ID 签名或 Apple 公证；系统可能拦截未验证的应用。请先核对来源，不要关闭系统安全保护。

## 这一版可以做什么

- **布阵对战**：36 名战斗角色、10 套独立皮肤。外观与战斗数值分开，换皮肤不会增加抽卡池或改变联机强度。
- **管理中心**：编辑成长、羁绊、契约与战斗参数，先模拟再发布。游戏本身不需要管理服务、模型账户或外部网络。
- **独立 3D 试验工作台（Windows、macOS）**：选择「试验与外观 → 3D 试验工作台 → 新十人同场 → 打开 3D 工作台」，可暂停、逐帧观察或对照两套配置。
- **战斗修复**：修复了部分残局找不到目标或无法接敌、双方原地等到超时的问题。可移动单位会重新寻敌、跨行追击并尝试绕过阻挡；攻击射程和固定布阵规则不变。

## 局域网联机

**两台电脑要安装同一版游戏。** 本版使用第 10 版联机协议，不能与旧版联机或接续旧房间。

数值以房主为准：双方的战斗配置不同也能直接联机，本局使用房主的数值；退出房间后，各自恢复本机的数值。

1. 双方打开「局域网联机」。植物方点击「创建房间」，停留在等待页。
2. 僵尸方稍等几秒，点击列表中自动发现的房间即可加入。
3. 如果列表中没有房间，点击手动输入框，输入房主的内网 IPv4 地址，按回车加入。

自动发现依赖同一 IPv4 子网内的 **UDP 47631** 广播。网络禁用广播时可手动加入，但两种方式都需要通过 **TCP 47631** 连接房主。若仍无法连接，请参阅[联机说明](native/console/lan.txt)。

![布阵与战斗实景](design/v2/shots-news/fight.png)

## 升级和备份

先从管理中心「版本记录」导出当前配置，再通过「导入配置」读取旧版 `garden.json`，查看迁移报告后再发布。配置和皮肤需分别备份。对局进度与游戏版本和规则绑定，不保证旧局能在新版本中续玩。

- **Windows**：配置位于安装目录下的 `garden.json`、`skins.json`、`balance.txt` 和 `管理数据/`；本机进度在 `%LOCALAPPDATA%\夜光花园`。安装器不会覆盖已有配置。
- **macOS**：管理中心在 `~/Library/Application Support/NightGardenConsoleWorkshop/` 发布配置。游戏优先读取该目录，未发布的文件使用应用内默认值。进度在 `~/Library/Application Support/夜光花园/`。

## 从源码构建

仓库包含游戏、原生管理端、制作脚本和已导出的资源。保持 `native`、`art`、`design/v2` 的相对位置。无需恢复旧网页游戏或在仓库根目录执行 npm 安装。

最直接的复现方式是打开[安装包工作流](.github/workflows/installers.yml)，在有权限的仓库上选择 **Run workflow**。两个平台独立构建，成功后分别提供安装包和校验值。

### Windows 本地打包

需要 Rust 稳定版 MSVC、Windows SDK、Python 3.10+、Node.js 22+ 及对应 LICENSE；生成安装包另需 Inno Setup 6.3+。首次构建先准备 Cargo 依赖：

```powershell
Push-Location native
cargo fetch --locked
cargo fetch --locked --manifest-path crates/sim/Cargo.toml
cargo fetch --locked --manifest-path console/desktop/Cargo.toml
Pop-Location
python -B native/release.py native/dist-next --node (Get-Command node.exe).Source
rustup target add i686-pc-windows-msvc
python -B native/packaging/windows/build_installer.py native/dist-next
```

输出必须是新目录。`release.py` 生成便携版和 ZIP，`build_installer.py` 编译[异形安装窗口](native/packaging/windows/skin)并用 [Inno Setup 脚本](native/packaging/windows/setup.iss) 生成 EXE。可选 `--mac-kit` 仅导出管理端离线源码，不会跨平台生成 DMG。

安装包支持 `/VERYSILENT` 静默安装；`/CLASSIC=1` 使用普通向导，适合读屏软件。改动安装界面后可运行 `python -B native/packaging/windows/test_installer.py`：它用替身程序在隐藏桌面上走完安装、停止、更新和卸载，不显示窗口。修改[界面画面](native/packaging/windows/skin/art/scene.html)后用同目录的 `render.py` 重新导出。

### macOS 本地打包

在 Apple Silicon Mac 上安装 Xcode Command Line Tools、Rust 稳定版、Python 3.11+ 和 Node.js 22 arm64（含 LICENSE），从仓库根目录执行：

```bash
export MACOSX_DEPLOYMENT_TARGET=13.0
cd native
cargo build --locked --release --manifest-path crates/sim/Cargo.toml --bin gardenctl
cargo build --locked --release -p cook --bin pack
cargo build --locked --release -p client --features ship
cd ..
python3 native/packaging/macos/package.py --version 0.6.2 --output dist
```

## 开发文档

- [原生项目与无窗口测试](native/README.md) · [规则引擎](native/crates/sim) · [管理中心](native/console/desktop/README.md)
- [美术流水线](art/pipeline/README.md) · [新增角色与动作](art/constellation/README.md) · [UI 离屏预览](art/ui/mockups/README.md)
- [设计资料](design/v2) · [代码许可](LICENSE)

`art/out`、`art/ui/out`、`art/ui/fonts` 是打包输入。模型服务凭据、玩家进度、私人配置、备份和本机发行目录都不属于发布源码。
