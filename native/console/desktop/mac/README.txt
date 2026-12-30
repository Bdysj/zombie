夜光花园 · Mac 管理中心离线构建包（不是 Mac 游戏客户端）

仅含管理端、角色头像和规则引擎源代码；无模型密钥、玩家配置、历史或客户数据。
运行环境：macOS 13 或更新版本，Intel 或 Apple Silicon。准备好匹配当前 CPU 的 Node.js 22+、Rust 稳定版（建议 1.90+）、Xcode Command Line Tools。
首次安装这些环境不在离线构建范围内。请先确认 cargo、rustc、node 和 clang 在终端中可用。

1. 把压缩包解压到有写权限、已信任的目录。不能将文件单独拎出。
2. 双击 build-mac.command，或在终端中进入本文件所在目录执行 bash ./build-mac.command。
   脚本仅本地编译：Cargo 读取随包 vendor，clang 链接系统 WKWebView，生成并临时签名「夜光花园管理中心.app」。
   已存在同名应用时拒绝覆盖。重建前请将旧应用移到其他目录。
3. 打开上述 .app，无需浏览器。窗口被关闭时，其本机服务同时退出。
   应用引用构建时的本机 Node 可执行文件路径，不携带 Node；若切换 Node 版本、移动运行时或换机器，请在目标机器重新构建。
4. 在管理端手动导入 Windows 游戏的 garden.json，测试后导出 JSON，再回到 Windows 端导入、检查并发布。两端不自动同步。
   Mac 使用 ~/Library/Application Support/NightGardenConsoleWorkshop/；首次启动会生成出厂配置。重新构建不会覆盖该目录的已有配置。
   在 Mac 端发布仅会修改该目录，不会直接更新另一台机器的游戏。
   可管理皮肤、布阵及数值对照。3D 渲染需要 Windows 完整游戏，Mac 包不含客户端。
   要转移皮肤，请先备份 Windows 端 skins.json，再把 Mac 管理数据根目录下同名文件复制过去，重启游戏。

若系统网页组件不可用，可在本目录执行 bash ./browser-mac.command 后按终端提示将一次性地址复制到本机浏览器。结束时按 Ctrl+C。
仅使用可信来源的源代码和本机模型。浏览器回退与原生窗口不要同时编辑同一配置。
此为本机自编译应用，未经 Apple 开发者公证；不提供预编译通用包，也不建议关闭系统安全保护。
