# 夜光花园 · 独立管理窗口

游戏与管理服务相互独立。正常编辑使用原生桌面入口，浏览器只作为用户手动选择的兼容方案。

## Windows 10/11 x64

- 用户打开 `夜光花园/管理中心/管理中心.exe`。需要系统 Microsoft Edge WebView2 Runtime；未安装时可自行运行同目录的 `start.cmd`。不必另外装浏览器内核或 Node。
- 桌面宿主只使用自身目录的 Node、服务脚本和校验器，不搜索 PATH，不使用命令解释器。窗口以独立的 WebView2 私密会话加载回环页面，禁止打开弹窗和外部导航。
- 服务被纳入带 `KILL_ON_JOB_CLOSE` 的作业对象，确认成功后才握手启动。会话地址仅经匿名管道传递；退出时停止服务和子模拟器。不应同时打开多个窗口编辑同一个目录。
- 构建：需要 Windows x64 Rust MSVC、Windows SDK、Python 3 和锁文件所列的本地 Cargo 依赖。先按游戏的发行流程安装便携服务，然后在项目根目录运行：

```text
python -B native/console/desktop/install_windows.py "新构建的夜光花园目录" --target-dir "独立缓存目录"
```

离线脚本新增 `管理中心.exe`、`Desktop-LICENSES.txt`、`desktop.mjs`，拒绝覆盖已安装的桌面管理端。只在临时副本执行以下命令检查本机组件及管理服务，不显示窗口；服务会在游戏目录下建立管理数据目录。

```powershell
$proc = Start-Process -FilePath "临时目录/夜光花园/管理中心/管理中心.exe" -ArgumentList "--self-check" -Wait -PassThru -WindowStyle Hidden
$proc.ExitCode
```

返回 0 表示检测到系统运行库并通过真实 `/api/state` 请求；20 路径异常、21 运行库不可用、22 启动异常、23–25 本机回环或授权状态异常。此测试不创建 WebView，不能替代实机交互验收。

## macOS 13+

在 Windows 构建机上先构建 `sim/gardenctl.exe` 并生成出厂游戏目录，再从项目根目录运行：

```text
python -B native/console/desktop/pack_mac.py "新构建的夜光花园目录" "新建的离线管理中心源码.zip"
```

Mac 源包仅取出厂头像、管理端源码、`sim` 源码与锁定的开源依赖及许可，不捎带任何当前玩家配置、管理记录、Windows 二进制或其他平台运行时。Mac 端使用自带 Cocoa/WKWebView、Xcode Command Line Tools、Rust 和本机 Node.js 22+，执行 `build-mac.command` 即可本地编译和临时签名。详见 `mac/README.txt`。

## 与管理网页的约定

- 服务：`start({root,program,onChild})` 仅绑定临时回环端口，返回 `{server,url}`，且为每个引擎进程调用 onChild。
- 编辑状态：未保存时 `document.title` 以 `*` 开头。原生窗口结束前据此确认是否放弃。
- 两平台导入均用标准文件控件；Windows 导出用 Blob 下载，Mac 使用 `window.webkit.messageHandlers.gardenExport.postMessage(JSON字符串)`。Mac 只接受可信本机主框架发送的 JSON 对象，保存位置由用户选择。
