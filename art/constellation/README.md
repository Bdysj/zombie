# 星座演员：独立制作与离线验收

在仓库根目录执行（Python 3.10+、numpy、Pillow，另需 Node 运行仓库自带的 glTF 校验器）：

```powershell
python -B art/constellation/build.py --out $env:TEMP/constellation
python -B art/constellation/check.py --root $env:TEMP/constellation --sheet $env:TEMP/constellation/poses.png
node art/pipeline/validate.mjs $env:TEMP/constellation/out/plants/chrono-bloom.glb
```

省略 `--out` 只写入十个新角色的模型、侧车、头像和大招图标；`--root` 缺省从 `art` 验收。生成命令末尾可跟一个或多个新 ID。程序不启动图形界面，也不读取旧角色 GLB、游戏配置或密钥。角色名单与头像镜头见 `build.py`，传给 `validate.mjs` 的输入可为多个 GLB 路径。

## 资产协议

- 从脚下原点开始构造独立的网格和蒙皮，Y 向上、+Z 朝前、单位米。共用的是曲面、法线、合批、四元数和 glTF 写入等基础算法；不复用旧模型骨架或重定向其动画。植物由 `greenhouse.py` 构造，僵尸由 `midnight.py` 的新布偶结构和分职业专用骨骼构造。
- `root → aim` 保留给引擎；角色特有的脊柱、眼睑、关节和道具根据 `motion.py` 的本地姿态运动。`base` 为一星，`star2` 至 `star5` 逐级叠加。所有人具备 `muzzle`、`hand`、`head`、`center`、`ground` 挂点。
- 30 fps。攻击命中第 12 帧，技能第 15 帧；大招在 24–54 帧循环，30/40/50 为提示帧。待机和庆祝闭合，另有受击、倒下、植物入场或僵尸行走。侧车是表现校验资料，不负责决定联机命中。
- `garden-zones` 使用单一材质和 4×4 贴图：自上而下是主体、辅色、装备、光效。底行右半为固定眼珠与高光。三角形不跨区，UV 留出像素内边距。头像从生成完毕的 GLB 脱机蒙皮、光栅化、按深度提取透明背景，图标为单色透明蒙版。

| ID | 发生动作的角色器官或道具 | 出手挂点 |
| --- | --- | --- |
| `chrono-bloom` | 齿圈、双针、种摆 | 表心 |
| `snare-vine` | 左右鞭枝和四个铰接夹瓣 | 右捕夹 |
| `hive-tree` | 巢体、多节枝、双工蜂 | 巢门 |
| `mirror-orchid` | 翼瓣和手镜 | 右镜面 |
| `void-cap` | 星幕菌盖、引力核、双手 | 黑洞前缘 |
| `stitch-doc` | 医用放大镜和针筒 | 针尖 |
| `swap-mage` | 手牌、镜环和礼帽 | 牌面 |
| `puppet-master` | 提线十字杆与悬挂人偶 | 控线杆 |
| `blast-engineer` | 引信炸弹和压杆 | 投弹手 |
| `dirge-bard` | 铜管号、指挥棒和帽羽 | 喇叭口 |

`check.py` 逐帧检查坐标和法线、动画非静止、UV 与着色区、图标边距和提示帧；可选联系表每行一个角色，从左至右依次为一星待机、五星待机、三星普攻蓄力及命中、四星施法、五星大招、庆祝。