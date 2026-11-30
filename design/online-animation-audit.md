# 公开动画素材复查

本次复查 28 组植物的剩余动作、小鬼僵尸的待机和冰车僵尸的独立攻击。验收条件为同一角色有对应动作、整组可连续播放，以及素材许可明确覆盖当前独立游戏的使用方式。通过全部条件的候选为 0 组。

## 植物

| 范围 | 仍待补齐的动作 | 公开候选与结果 |
| --- | --- | --- |
| `Blover`、`Plantern`、`Torchwood` | 吹风后退场、灯熄灭或本体破损、火熄灭或本体破损 | 图鉴和源码重制项目提供本体及常态资料，未核到对应的连续退场素材及复用许可。 |
| `Cactus`、`Chomper`、`GatlingPea`、`Peashooter`、`Repeater`、`SnowPea`、`SplitPea`、`Threepeater` | 本体退场 | 原版拆件和重制项目里的射击、啃咬、伸缩仍是这组的主要候选。未核到可导入的同角色退场素材。 |
| `FumeShroom`、`GloomShroom`、`PuffShroom`、`ScaredyShroom`、`SeaShroom` | 本体退场 | 查到原版喷雾、喷口与睡眠参考。另有明确标为 CC0 的原创蘑菇包，画的是独立角色，不能补这些本体的缺帧。 |
| `FlowerPot`、`LilyPad`、`PumpkinHead`、`TallNut`、`WallNut` | 承载物败亡、破损或破碎终态 | 公开图鉴、像素素材包和重制项目展示了普通外观及部分裂纹、承载状态。未核到兼容的连续退场及可复用许可。 |
| `Garlic` | 受击过渡、退场 | 扩展角色图的候选仍是受损状态循环，未找到可独立补入的过渡和退场。 |
| `Spikerock`、`Spikeweed`、`Starfruit` | 本体退场 | 已有尖刺、飞弹和命中参考，未核到对应的本体退场。 |
| `SunFlower`、`SunShroom`、`TwinSunflower` | 本体退场，阳光菇另缺独立产出姿态 | 公开复刻和图鉴提供待机、点亮、成长和产出参考。未核到可导入的完整补充动作。 |

主要交叉核对来源为原版拆件档案、重制项目的许可及资产准备说明，以及原创像素包的公开清单。重制项目的 MIT 许可明确覆盖项目自己的源码，原版图像和动画需由用户自己的正版文件提供。付费像素包的公开页未列出这批角色的缺失动作和具体复用条款。常规植物退场在公开的兼容实现中会移除本体及部件动画，这解释了为何原版档案中的射击、啃咬与受损片段远多于单独的败亡片段。[原版拆件档案](https://www.spriters-resource.com/pc_computer/plantsvszombies/asset/29115/page-1/) · [PvZ Remake 的素材与许可说明](https://github.com/cheng1559/pvz-remake#-license) · [像素素材包公开清单](https://ryugami.itch.io/plant-vs-zombies-pixel-assets) · [原创 CC0 蘑菇包](https://spritecanvas.com/free-sprite-sheets/mushroom/) · [植物退场实现](https://raw.githubusercontent.com/wszqkzqk/PvZ-Portable/main/src/Lawn/Plant.cpp#L4651) · [动画移除实现](https://raw.githubusercontent.com/wszqkzqk/PvZ-Portable/main/src/Lawn/Plant.cpp#L2161)

## 小鬼僵尸

逐帧解码了 GeeGuy 在 Newgrounds 公布的五个 GIF，帧数为 4、8、5、6、2。它们是戴橙帽的手绘短动画，与现有经典小鬼的外观和动作帧不衔接。作者页标注 CC BY-NC 3.0。经典版本最接近的候选仍为项目已有参考包中的 25 帧待机，参考包协议限制拆出局部用于其他项目。[Newgrounds 候选](https://www.newgrounds.com/art/view/discoguyoyeah/pvz-imp-gifs) · [CC BY-NC 3.0 条款](https://creativecommons.org/licenses/by-nc/3.0/) · [参考包本地协议](../assets/pvz1/raw/web-extended/LICENSE-CHINESE.md)

## 冰车僵尸

公开图鉴和拆件档案能确认行驶、受损和炸毁。公开兼容实现把碾压作为车辆行驶过程中的碰撞判定，未找到能单独导入的同角色攻击序列。[冰车图鉴](https://plantsvszombies.wiki.gg/wiki/Zomboni) · [行驶碾压判定](https://raw.githubusercontent.com/wszqkzqk/PvZ-Portable/main/src/Lawn/Zombie.cpp#L3997)

EA 的公开政策对付费版游戏模组有正版副本和游戏文件分发条件。素材档案站也说明，游戏拆包图像的权利归原权利方。以上用于判断候选的许可证据，其中公开下载和仓库源码许可都不足以确认候选原画可用于当前独立游戏。[EA 模组政策](https://help.ea.com/en/articles/plants-vs-zombies/mod-policy/) · [素材档案站说明](https://www.spriters-resource.com/page/help/)
