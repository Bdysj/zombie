# 植物与僵尸动画素材

首批 4 种植物／菌类和 5 种僵尸，共 23 个动作、710 帧。每个角色都有一张透明卡面，以及独立的待命和攻击图集。部分僵尸另有行走或奔跑图集。

## 目录

- [角色索引](characters.json)记录头像文件、阵营、朝向、动作键、作者、许可和下载包的 SHA-256。
- [图集索引](atlases.json)记录图片文件、帧格尺寸、透明边距、帧数与每帧时长。图集从左到右、从上到下排列，使用项目现有的 `Actors.frame()` 能读取的网格规格。
- [卡面和动作抽帧](preview.png)展示每个角色的一帧待命和一帧攻击。

| 类别 | 角色 | 待命帧 | 攻击帧 | 来源 |
| --- | --- | ---: | ---: | --- |
| 植物 | 林地红菇 | 21 | 19 | [SpriteCanvas](https://spritecanvas.com/free-sprite-sheets/mushroom/) |
| 植物 | 褐伞菇 | 4 | 8 | [LuizMelo](https://luizmelo.itch.io/monsters-creatures-fantasy) |
| 植物 | 咬合藤 | 4 | 5 | [Zesh](https://zeshant.itch.io/carnivorous-plant-enemy-pixel-art) |
| 植物 | 玻璃颚花 | 8 | 8 | [Bevouliin](https://opengameart.org/content/bevouliin-free-sprite-sheets-plant-monster) |
| 僵尸 | 沼地僵尸 | 264 | 92 | [Cethiel](https://opengameart.org/content/zombie-fully-animated) |
| 僵尸 | 绿衣像素僵尸 | 5 | 7 | [stealthix](https://opengameart.org/content/animated-monsters) |
| 僵尸 | 复古像素僵尸 | 4 | 4 | [Chasersgaming](https://opengameart.org/content/rpg-asset-character-zombie-nes) |
| 僵尸 | 红衫僵尸 | 10 | 8 | [GameArt2D](https://www.gameart2d.com/the-zombies-free-sprites.html) |
| 僵尸 | 粉发僵尸 | 10 | 8 | [GameArt2D](https://www.gameart2d.com/the-zombies-free-sprites.html) |

玻璃颚花的作者提供了两张姿态图。这里用位移、转动和缩放离线合成待命和前扑，图集标为 `derived`。其余角色使用来源中的动作帧。林地红菇的作者披露使用了 AI 生成和人工逐帧处理。

咬合藤可用于游戏项目，作者对单独分发素材有限制。其余条目按各来源标明的 CC0 1.0 收录。[咬合藤许可](LICENSE-Zesh.txt) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [GameArt2D 免费素材许可](https://www.gameart2d.com/license.html)

## 图鉴参考

提供的融合版图鉴在提交 `554d9110ad4a73916f3ab9686e63a78434c36e80` 下列出 575 张 PNG 头像和 1,001 个角色图文件。该仓库的公开说明记录了数据提取来源，角色图目录中未发现逐角色的待命、攻击时间轴，也未找到美术再利用许可。[仓库说明](https://github.com/dasewing/pages.pvzrh-almanac) · [头像目录](https://github.com/dasewing/pages.pvzrh-almanac/tree/main/images/portraits) · [角色图目录](https://github.com/dasewing/pages.pvzrh-almanac/tree/main/images/bodies)

## 技能面板

植物和僵尸的动作卡片各自进入对应的技能标签。面板先读取角色索引和卡面，选中角色后才加载待命图集，点击「攻击」时加载攻击图集。攻击播完后返回待命。预览在面板内通过 Canvas 绘制，点击卡片只切换预览角色。
