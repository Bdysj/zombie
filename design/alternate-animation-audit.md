# 其他素材目录动作复查

复查对象为原版时间轴扫描后仍有缺项的 32 组植物、小鬼僵尸和冰车僵尸。比对了 `raw/original/particles`、`raw/original/images`、两套网页素材中的角色和共用效果目录，以及项目内已有图集。动作仍按待机、角色本职动作和退场验收，僵尸另查移动和独立攻击。四组消耗型植物使用现有特效作为触发或退场。

## 补齐并导入的角色

| 植物 | 待机 | 触发与退场 |
| --- | --- | --- |
| 墓碑吞噬者 | `Gravebuster.reanim` 的 `anim_idle`，28 帧 | 经典吞噬序列 42 帧，接 `GraveBusterDie.xml` 的碎屑 13 帧 |
| 魅惑菇 | `HypnoShroom.gif`，15 帧 | 经典僵尸 9 帧啃咬与魅惑菇原图合成，接 `MindControl.xml` 25 帧。蘑菇消耗后，目标转向并显示催眠光效 |
| 寒冰菇 | `IceShroom.gif`，11 帧 | `IceTrap.xml` 的冰蓝闪光、飘落雪花及消散，共 10 帧 |
| 土豆地雷 | `PotatoMine.gif`，8 帧 | `PotatoMine.xml` 的闪光、炸飞碎屑、地面残渣与淡出，共 50 帧 |

粒子片段沿用本地 XML 和贴图，并以固定随机种子在菜单画布中预渲染。菜单每 40 毫秒采样一帧，寒冰菇的全屏光效在预览画布内播放。魅惑片段使用现有普通僵尸素材作为被魅惑目标。[墓碑吞噬者退场调用](https://raw.githubusercontent.com/wszqkzqk/PvZ-Portable/main/src/Lawn/Plant.cpp#L1038) · [寒冰菇与土豆地雷的触发调用](https://raw.githubusercontent.com/wszqkzqk/PvZ-Portable/main/src/Lawn/Plant.cpp#L4110) · [魅惑触发调用](https://raw.githubusercontent.com/wszqkzqk/PvZ-Portable/main/src/Lawn/Zombie.cpp#L4549)

## 其余植物

| 角色目录 | 检查结论 |
| --- | --- |
| `Blover` | 吹风本体已在原版时间轴中找到，其他本地目录仍无对应退场序列 |
| `Cactus`、`Chomper`、`GatlingPea`、`Peashooter`、`Repeater`、`SnowPea`、`SplitPea`、`Threepeater` | 参考包或既有时间轴可确认射击、啃咬或变形，仍缺独立退场 |
| `FumeShroom`、`GloomShroom`、`PuffShroom`、`ScaredyShroom`、`SeaShroom` | 补查喷射、孢子、喷口粒子和相关素材，仍缺本体退场 |
| `FlowerPot`、`LilyPad`、`PumpkinHead`、`TallNut`、`WallNut` | 播放候选素材为承载、受损、格挡或啃咬碎屑，仍缺破碎或败亡终态 |
| `Garlic` | 参考包中有被咬后状态循环，缺本体的受击过渡和退场 |
| `Plantern`、`Torchwood` | 可确认常亮、常燃及灯光、火花，缺熄灭或破损退场 |
| `Spikerock`、`Spikeweed` | 既有时间轴提供触发，其他本地目录缺本体退场 |
| `Starfruit` | 星形飞弹和命中粒子齐全，缺本体退场 |
| `SunFlower`、`SunShroom`、`TwinSunflower` | 补查产出、成熟状态和阳光图，三组仍无退场，阳光菇也缺独立产出姿态 |

## 小鬼僵尸和冰车僵尸

- 小鬼僵尸的 `web-extended/images/Zombies/Imp/1.gif` 有 25 帧。抽帧可见身体微动且脚步基本原地，和同目录 `Zombie.gif` 的迈步循环可区分。这次未找到可从其他本地来源使用的同一待机片段。保留参考包自身的拆分复用限制。[本地协议](../assets/pvz1/raw/web-extended/LICENSE-CHINESE.md)
- 冰车僵尸的额外原版粒子包括爆炸、烟雾和轮胎碎屑。两套网页目录的替代文件覆盖行驶、抬车身、损伤及炸毁，仍缺可确认的独立攻击。
