# 原版时间轴缺项复查

复查了 35 组植物和 8 组僵尸。范围以 `assets/pvz1/raw/original/reanim` 的时间轴和贴图为主，配合第一轮已经通过检查的经典 GIF。待机和移动检查循环接缝，触发、倒地和消耗按单次序列检查。源帧按原时间轴的帧率播放。

## 植物

| 角色目录 | 原版时间轴补到的动作 | 结论 |
| --- | --- | --- |
| `Blover` | `anim_idle`、`anim_blow`、`anim_loop`。吹风后仍保留完整本体 | 缺退场 |
| `Cactus` | 高低形态切换 `anim_rise` / `anim_lower`，两套待机和射击 | 缺退场 |
| `CherryBomb` | `anim_idle` 13 帧、`anim_explode` 14 帧，末段接 `Boom.gif` 13 帧 | 已导入 |
| `Chomper` | 咬、嚼、吞咽 | 缺退场 |
| `FlowerPot` | 禅境花园、浇水状态 | 缺破损退场 |
| `FumeShroom` | `anim_shooting` 30 帧及睡眠 | 缺退场 |
| `Garlic` | 待机、眨眼 | 缺受击过渡和退场 |
| `GatlingPea` | `anim_shooting` 39 帧及炮头待机 | 缺退场 |
| `GloomShroom` | `anim_shooting` 28 帧及睡眠 | 缺退场 |
| `GraveBuster` | `anim_land` 落地和 `anim_idle` 循环 | 缺消耗后的退场 |
| `HypnoShroom` | 待机、睡眠 | 缺催眠触发与退场 |
| `IceShroom` | 待机、眨眼、睡眠 | 缺施放与退场 |
| `Jalapeno` | `anim_idle` 7 帧、`anim_explode` 13 帧，末段接整行火焰 8 帧 | 已导入 |
| `LilyPad` | 眨眼和浮动姿态 | 缺破损退场 |
| `Peashooter` | 茎部与炮头分轨，`anim_shooting` 25 帧 | 缺退场 |
| `Plantern` | 待机与灯光相关分轨 | 缺熄灭或破损退场 |
| `PotatoMine` | 破土、就绪和土豆泥姿势 | `anim_mashed` 仅一帧，缺连续引爆与退场 |
| `PuffShroom` | `anim_shooting` 13 帧及睡眠 | 缺退场 |
| `PumpkinHead` | 南瓜壳前后层分轨 | 缺破壳退场 |
| `Repeater` | 共用豌豆射手的茎部和射击时间轴 | 缺退场 |
| `ScaredyShroom` | 射击、缩起、恢复、睡眠 | 缺退场 |
| `SeaShroom` | 水线、不同环境的待机和 `anim_shooting` | 缺退场 |
| `SnowPea` | 茎部与炮头分轨，`anim_shooting` 25 帧 | 缺退场 |
| `Spikerock` | `anim_attack` 15 帧 | 缺退场 |
| `Spikeweed` | `anim_attack` 10 帧 | 缺退场 |
| `SplitPea` | 前后两套炮头动作 | 缺退场 |
| `Starfruit` | `anim_shoot` 17 帧 | 缺退场 |
| `SunFlower` | 待机、眨眼。经典 GIF 已含点亮状态 | 缺退场 |
| `SunShroom` | 早期和成熟待机、成长、睡眠 | 缺独立产出动作和退场 |
| `TallNut` | 待机、分段眨眼。经典 GIF 已含两段裂纹 | 缺破碎退场 |
| `TangleKlep` | `anim_idle` 22 帧、前后两层 `anim_grab` 5 帧，末段接 `splash.reanim` 14 帧 | 已导入 |
| `Threepeater` | 三个炮头的待机和射击均有独立轨道 | 缺退场 |
| `Torchwood` | 常燃待机 | 缺熄灭或破损退场 |
| `TwinSunflower` | 双头待机、脸部轨道。经典 GIF 已含点亮状态 | 缺退场 |
| `WallNut` | 常态和眨眼轨。经典 GIF 已含两段裂纹及滚动变体 | 缺破碎退场 |

## 僵尸

| 角色目录 | 原版时间轴补到的动作 | 结论 |
| --- | --- | --- |
| `BucketheadZombie` | `Zombie.reanim` 的 `anim_death`，39 帧 | 已导入 |
| `ConeheadZombie` | `Zombie.reanim` 的 `anim_death`，39 帧 | 已导入 |
| `DuckyTubeZombie2` | `Zombie.reanim` 的 `anim_waterdeath`，25 帧 | 已导入 |
| `DuckyTubeZombie3` | `Zombie.reanim` 的 `anim_waterdeath`，25 帧 | 已导入 |
| `FlagZombie` | `Zombie.reanim` 的 `anim_death`，39 帧 | 已导入 |
| `ScreenDoorZombie` | `Zombie.reanim` 的 `anim_death`，39 帧 | 已接入现有护盾僵尸卡片 |
| `Imp` | `Zombie_imp.reanim` 有走路、啃咬、倒地、被抛和落地 | 缺独立待机循环 |
| `Zomboni` | `Zombie_zamboni.reanim` 有 `anim_drive` 和两个抬车身区段 | 缺可确认的独立攻击 |

六组僵尸保留各自的经典待机、行走和攻击 GIF。原版陆地倒地片段从本体断头、无护具状态开始，水中沉没片段保留救生圈与水花。这六组复用两张死亡图集。

时间轴解析参考了稀疏帧字段继承和仿射变换定义。[PvZ-Portable Reanimator](https://github.com/wszqkzqk/PvZ-Portable/blob/main/src/PvzpLib/Reanimator.cpp#L2534)
