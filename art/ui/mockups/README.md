# 美术导出与界面样稿

这些脚本只在开发时使用；不提供可玩的网页游戏，也不参与 Windows 或 Mac 管理端的构建。预览从 `art/out` 读取两阵营的 GLB 和正式塔模型。Playwright 只在本机启动无头浏览器，服务仅监听回环地址。

Node.js ≥ 22，系统需有 Edge，或通过 `MOCKUPS_BROWSER_PATH` 指定兼容 Chromium 的可执行文件。从项目根目录运行：

```powershell
npm ci --prefix art/ui/mockups --ignore-scripts --no-audit --no-fund
$out = Join-Path $env:TEMP ("garden-art-" + [guid]::NewGuid())
node art/ui/mockups/render.mjs "$out/boards" place,tower 1280x720
node art/ui/mockups/export.mjs "$out/cards"
```

- `place,tower` 可改为 `all` 导出全部分镜。可以在输出目录前加一个已有的 `node_modules` 路径，此时无需在项目内安装依赖。
- 卡片导出按 360×360 生成全部模型的头像，按 128×128 生成 `art/ui/icons` 里的 SVG 图标。它不重建由角色制作脚本单独生成的技能图标。
- 只把审核过的文件复制进 `art/ui/out`，不要用临时目录整体替换正式资源。既有 `png` 是历史参考图，部分图已没有对应分镜脚本。
- 模型和角色专属美术另见 [构造器](../../constellation/README.md) 和 [流水线](../../pipeline/README.md)。
