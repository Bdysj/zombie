# 植物大战僵尸初代素材库

范围：初代 PC/macOS 的 49 种图鉴植物、26 种图鉴僵尸，以及另列的特殊角色/变体。不是全系列素材全集；二代、三代、花园战争及所有平台独有角色未纳入本次范围。

## 已收集

- 原始文件 4,233 个，逻辑大小 113.1 MB；相同内容用硬链接节省磁盘空间。
- PNG 3047、JPG 125、PSD 11 个。
- GIF 783 个，其中多帧动画 653 个，单帧图片 130 个。
- 原版 reanim 时间轴 146 个；图鉴角色时间轴映射 75/75。部分角色共用基础时间轴，需要装备替换等规则。
- 经典网页 GIF 覆盖植物 38/49、僵尸 16/26；参考包不计入此覆盖数。
- 同时保留了卡片、背景、子弹、水花、爆炸/烟雾/冰冻等效果图片和粒子定义。未下载音频、可执行文件或第三方游戏代码。

- 上述图片格式按文件头统计；有 120 个原文件的扩展名与实际格式不符，保留原文件名并在索引标注 detected_format。

## 文件入口

- [角色索引](catalog/characters.json)：中英文名、GIF、拆件、时间轴、卡片及仅供参考文件。
- [动画索引](catalog/animations.json)：帧率、轨道、动作区间、图片依赖。
- [全部文件](catalog/assets.json)：尺寸、帧数、逐帧时长、SHA256、原始下载链接和使用限制分类。
- [下载溯源](acquisition.json)：来源、固定提交、压缩包校验值。
- [校验报告](catalog/validation.json)：覆盖范围、错误和未解析图片引用。

## 原文件组织

- raw/original/reanim/：原版角色的头、嘴、手臂、腿、装备等拆件及原始动画时间轴。
- raw/original/images/：场景、界面、子弹、卡片等图片。
- raw/original/particles/：粒子效果定义。
- raw/original/properties/resources.xml：IMAGE_* 资源 ID 到图片的映射。
- raw/web-classic/663/images/Plants/、Zombies/：经典网页 GIF，保留原文件名。
- raw/web-classic/663/images/Card/：植物和僵尸卡片。部分 PNG 是上下排列的两种卡片状态，不能当成独立角色立绘。
- raw/web-extended/：江南网页项目的补充动效与同人分组；许可限制单独拆分用于其他项目，只作参考。

## 接入 three.js 与合成新角色

GIF 保留用于直接预览及后续解帧。TextureLoader 不会自动播放 GIF；需要转为 PNG 序列或图集，并按逐帧时长驱动纹理。

.reanim 是 2D 部件时间轴，不是可直接导入 three.js 的 GLB、Spine 或 3D 骨骼文件。原始数据完整保留；播放器需处理稀疏数值继承、变换、透明度、图层、附件、动作区间和装备替换。

合成新角色时，可从 original/reanim 的拆件入手。此处特殊变体列出的是原材料及基础时间轴；没有将颜色、缩放、附件等规则烘焙成独立动画。

## 来源与许可

- [original](https://github.com/FregD156/PvZ_Assets)：固定提交 `8ba94e95cfe7d0de5682f8258d3b932dbdac885c`，2682 个文件。
- [web-classic](https://github.com/MissingYoung/Plants-vs-zombies)：固定提交 `e3df3561298bf2520587aef7df74b535b90bf34b`，753 个文件。
- [web-extended](https://github.com/jiangnangame/New-Plants-vs-Zombies-JavaScript)：固定提交 `592dfbe16b9b43a795d1c774e62ebad965fb0c1c`，798 个文件。

原作美术、角色和品牌的权利未因公开下载而转移。本次没有取得 EA/PopCap 的商业使用授权。各来源的原始 README/LICENSE 均保留。

original 未发现独立 LICENSE。web-classic 提供 MIT 模板（年份/版权人为空），README 同时有学习研究及版权注意事项；不能据此确认原版美术可商用。

web-extended 的长江开源协议第三版限制盈利用途、要求保留作者等信息，并明确禁止单独拆分作品的局部用于其他项目。因此该包只列为参考，没有当作新游戏可直接复用的已授权素材。

## 图鉴清单

下表 GIF 只使用 web-classic 的多帧素材。没有经典 GIF 的角色有原版 reanim/拆件，但需要播放器才能播放。

### 植物（49）

| 中文 | English | GIF | 原版时间轴 |
|---|---|---|---|
| 豌豆射手 | Peashooter | [预览](raw/web-classic/663/images/Plants/Peashooter/Peashooter.gif) | [PeaShooter.reanim](raw/original/reanim/PeaShooter.reanim) |
| 向日葵 | Sunflower | [预览](raw/web-classic/663/images/Plants/SunFlower/SunFlower.gif) | [SunFlower.reanim](raw/original/reanim/SunFlower.reanim) |
| 樱桃炸弹 | Cherry Bomb | [预览](raw/web-classic/663/images/Plants/CherryBomb/CherryBomb.gif) | [CherryBomb.reanim](raw/original/reanim/CherryBomb.reanim) |
| 坚果 | Wall-nut | [预览](raw/web-classic/663/images/Plants/WallNut/WallNut.gif) | [Wallnut.reanim](raw/original/reanim/Wallnut.reanim) |
| 土豆雷 | Potato Mine | [预览](raw/web-classic/663/images/Plants/PotatoMine/PotatoMine.gif) | [PotatoMine.reanim](raw/original/reanim/PotatoMine.reanim) |
| 寒冰射手 | Snow Pea | [预览](raw/web-classic/663/images/Plants/SnowPea/SnowPea.gif) | [SnowPea.reanim](raw/original/reanim/SnowPea.reanim) |
| 大嘴花 | Chomper | [预览](raw/web-classic/663/images/Plants/Chomper/Chomper.gif) | [Chomper.reanim](raw/original/reanim/Chomper.reanim) |
| 双发射手 | Repeater | [预览](raw/web-classic/663/images/Plants/Repeater/Repeater.gif) | [PeaShooter.reanim](raw/original/reanim/PeaShooter.reanim) |
| 小喷菇 | Puff-shroom | [预览](raw/web-classic/663/images/Plants/PuffShroom/PuffShroom.gif) | [PuffShroom.reanim](raw/original/reanim/PuffShroom.reanim) |
| 阳光菇 | Sun-shroom | [预览](raw/web-classic/663/images/Plants/SunShroom/SunShroom.gif) | [SunShroom.reanim](raw/original/reanim/SunShroom.reanim) |
| 大喷菇 | Fume-shroom | [预览](raw/web-classic/663/images/Plants/FumeShroom/FumeShroom.gif) | [FumeShroom.reanim](raw/original/reanim/FumeShroom.reanim) |
| 墓碑吞噬者 | Grave Buster | [预览](raw/web-classic/663/images/Plants/GraveBuster/GraveBuster.gif) | [Gravebuster.reanim](raw/original/reanim/Gravebuster.reanim) |
| 魅惑菇 | Hypno-shroom | [预览](raw/web-classic/663/images/Plants/HypnoShroom/HypnoShroom.gif) | [HypnoShroom.reanim](raw/original/reanim/HypnoShroom.reanim) |
| 胆小菇 | Scaredy-shroom | [预览](raw/web-classic/663/images/Plants/ScaredyShroom/ScaredyShroom.gif) | [ScaredyShroom.reanim](raw/original/reanim/ScaredyShroom.reanim) |
| 寒冰菇 | Ice-shroom | [预览](raw/web-classic/663/images/Plants/IceShroom/IceShroom.gif) | [IceShroom.reanim](raw/original/reanim/IceShroom.reanim) |
| 毁灭菇 | Doom-shroom | [预览](raw/web-classic/663/images/Plants/DoomShroom/DoomShroom.gif) | [DoomShroom.reanim](raw/original/reanim/DoomShroom.reanim) |
| 睡莲 | Lily Pad | [预览](raw/web-classic/663/images/Plants/LilyPad/LilyPad.gif) | [LilyPad.reanim](raw/original/reanim/LilyPad.reanim) |
| 窝瓜 | Squash | [预览](raw/web-classic/663/images/Plants/Squash/Squash.gif) | [Squash.reanim](raw/original/reanim/Squash.reanim) |
| 三线射手 | Threepeater | [预览](raw/web-classic/663/images/Plants/Threepeater/Threepeater.gif) | [ThreePeater.reanim](raw/original/reanim/ThreePeater.reanim) |
| 缠绕海草 | Tangle Kelp | [预览](raw/web-classic/663/images/Plants/TangleKlep/Float.gif) | [Tanglekelp.reanim](raw/original/reanim/Tanglekelp.reanim) |
| 火爆辣椒 | Jalapeno | [预览](raw/web-classic/663/images/Plants/Jalapeno/Jalapeno.gif) | [Jalapeno.reanim](raw/original/reanim/Jalapeno.reanim) |
| 地刺 | Spikeweed | [预览](raw/web-classic/663/images/Plants/Spikeweed/Spikeweed.gif) | [Caltrop.reanim](raw/original/reanim/Caltrop.reanim) |
| 火炬树桩 | Torchwood | [预览](raw/web-classic/663/images/Plants/Torchwood/Torchwood.gif) | [Torchwood.reanim](raw/original/reanim/Torchwood.reanim) |
| 高坚果 | Tall-nut | [预览](raw/web-classic/663/images/Plants/TallNut/TallNut.gif) | [Tallnut.reanim](raw/original/reanim/Tallnut.reanim) |
| 海蘑菇 | Sea-shroom | [预览](raw/web-classic/663/images/Plants/SeaShroom/SeaShroom.gif) | [SeaShroom.reanim](raw/original/reanim/SeaShroom.reanim) |
| 路灯花 | Plantern | [预览](raw/web-classic/663/images/Plants/Plantern/Plantern.gif) | [Plantern.reanim](raw/original/reanim/Plantern.reanim) |
| 仙人掌 | Cactus | [预览](raw/web-classic/663/images/Plants/Cactus/Cactus.gif) | [Cactus.reanim](raw/original/reanim/Cactus.reanim) |
| 三叶草 | Blover | [预览](raw/web-classic/663/images/Plants/Blover/Blover.gif) | [Blover.reanim](raw/original/reanim/Blover.reanim) |
| 裂荚射手 | Split Pea | [预览](raw/web-classic/663/images/Plants/SplitPea/SplitPea.gif) | [SplitPea.reanim](raw/original/reanim/SplitPea.reanim) |
| 杨桃 | Starfruit | [预览](raw/web-classic/663/images/Plants/Starfruit/Starfruit.gif) | [Starfruit.reanim](raw/original/reanim/Starfruit.reanim) |
| 南瓜头 | Pumpkin | [预览](raw/web-classic/663/images/Plants/PumpkinHead/PumpkinHead.gif) | [Pumpkin.reanim](raw/original/reanim/Pumpkin.reanim) |
| 磁力菇 | Magnet-shroom | 需解码 reanim | [Magnetshroom.reanim](raw/original/reanim/Magnetshroom.reanim) |
| 卷心菜投手 | Cabbage-pult | 需解码 reanim | [Cabbagepult.reanim](raw/original/reanim/Cabbagepult.reanim) |
| 花盆 | Flower Pot | [预览](raw/web-classic/663/images/Plants/FlowerPot/FlowerPot.gif) | [Pot.reanim](raw/original/reanim/Pot.reanim) |
| 玉米投手 | Kernel-pult | 需解码 reanim | [Cornpult.reanim](raw/original/reanim/Cornpult.reanim) |
| 咖啡豆 | Coffee Bean | [预览](raw/web-classic/663/images/Plants/CoffeeBean/CoffeeBean.gif) | [Coffeebean.reanim](raw/original/reanim/Coffeebean.reanim) |
| 大蒜 | Garlic | [预览](raw/web-classic/663/images/Plants/Garlic/Garlic.gif) | [Garlic.reanim](raw/original/reanim/Garlic.reanim) |
| 叶子保护伞 | Umbrella Leaf | 需解码 reanim | [Umbrellaleaf.reanim](raw/original/reanim/Umbrellaleaf.reanim) |
| 金盏花 | Marigold | 需解码 reanim | [Marigold.reanim](raw/original/reanim/Marigold.reanim) |
| 西瓜投手 | Melon-pult | 需解码 reanim | [Melonpult.reanim](raw/original/reanim/Melonpult.reanim) |
| 机枪射手 | Gatling Pea | [预览](raw/web-classic/663/images/Plants/GatlingPea/GatlingPea.gif) | [GatlingPea.reanim](raw/original/reanim/GatlingPea.reanim) |
| 双子向日葵 | Twin Sunflower | [预览](raw/web-classic/663/images/Plants/TwinSunflower/TwinSunflower.gif) | [TwinSunflower.reanim](raw/original/reanim/TwinSunflower.reanim) |
| 忧郁菇 | Gloom-shroom | [预览](raw/web-classic/663/images/Plants/GloomShroom/GloomShroom.gif) | [GloomShroom.reanim](raw/original/reanim/GloomShroom.reanim) |
| 香蒲 | Cattail | 需解码 reanim | [Cattail.reanim](raw/original/reanim/Cattail.reanim) |
| 冰瓜投手 | Winter Melon | 需解码 reanim | [WinterMelon.reanim](raw/original/reanim/WinterMelon.reanim) |
| 吸金磁 | Gold Magnet | 需解码 reanim | [GoldMagnet.reanim](raw/original/reanim/GoldMagnet.reanim) |
| 地刺王 | Spikerock | [预览](raw/web-classic/663/images/Plants/Spikerock/Spikerock.gif) | [SpikeRock.reanim](raw/original/reanim/SpikeRock.reanim) |
| 玉米加农炮 | Cob Cannon | 需解码 reanim | [CobCannon.reanim](raw/original/reanim/CobCannon.reanim) |
| 模仿者 | Imitater | 需解码 reanim | [Imitater.reanim](raw/original/reanim/Imitater.reanim) |

### 僵尸（26）

| 中文 | English | GIF | 原版时间轴 |
|---|---|---|---|
| 普通僵尸 | Zombie | [预览](raw/web-classic/663/images/Zombies/Zombie/Zombie.gif) | [Zombie.reanim](raw/original/reanim/Zombie.reanim) |
| 旗帜僵尸 | Flag Zombie | [预览](raw/web-classic/663/images/Zombies/FlagZombie/FlagZombie.gif) | [Zombie.reanim](raw/original/reanim/Zombie.reanim) |
| 路障僵尸 | Conehead Zombie | [预览](raw/web-classic/663/images/Zombies/ConeheadZombie/ConeheadZombie.gif) | [Zombie.reanim](raw/original/reanim/Zombie.reanim) |
| 撑杆僵尸 | Pole Vaulting Zombie | [预览](raw/web-classic/663/images/Zombies/PoleVaultingZombie/PoleVaultingZombie.gif) | [Zombie_polevaulter.reanim](raw/original/reanim/Zombie_polevaulter.reanim) |
| 铁桶僵尸 | Buckethead Zombie | [预览](raw/web-classic/663/images/Zombies/BucketheadZombie/BucketheadZombie.gif) | [Zombie.reanim](raw/original/reanim/Zombie.reanim) |
| 读报僵尸 | Newspaper Zombie | [预览](raw/web-classic/663/images/Zombies/NewspaperZombie/1.gif) | [Zombie_paper.reanim](raw/original/reanim/Zombie_paper.reanim) |
| 铁栅门僵尸 | Screen Door Zombie | [预览](raw/web-classic/663/images/Zombies/ScreenDoorZombie/ScreenDoorZombie.gif) | [Zombie.reanim](raw/original/reanim/Zombie.reanim) |
| 橄榄球僵尸 | Football Zombie | [预览](raw/web-classic/663/images/Zombies/FootballZombie/FootballZombie.gif) | [Zombie_football.reanim](raw/original/reanim/Zombie_football.reanim) |
| 舞王僵尸 | Dancing Zombie | [预览](raw/web-classic/663/images/Zombies/DancingZombie/DancingZombie.gif) | [Zombie_disco.reanim](raw/original/reanim/Zombie_disco.reanim) |
| 伴舞僵尸 | Backup Dancer | [预览](raw/web-classic/663/images/Zombies/BackupDancer/BackupDancer.gif) | [Zombie_backup.reanim](raw/original/reanim/Zombie_backup.reanim) |
| 鸭子救生圈僵尸 | Ducky Tube Zombie | [预览](raw/web-classic/663/images/Zombies/DuckyTubeZombie1/1.gif) | [Zombie.reanim](raw/original/reanim/Zombie.reanim) |
| 潜水僵尸 | Snorkel Zombie | [预览](raw/web-classic/663/images/Zombies/SnorkelZombie/1.gif) | [Zombie_snorkle.reanim](raw/original/reanim/Zombie_snorkle.reanim) |
| 冰车僵尸 | Zomboni | [预览](raw/web-classic/663/images/Zombies/Zomboni/1.gif) | [Zombie_zamboni.reanim](raw/original/reanim/Zombie_zamboni.reanim) |
| 雪橇僵尸小队 | Zombie Bobsled Team | 需解码 reanim | [Zombie_bobsled.reanim](raw/original/reanim/Zombie_bobsled.reanim) |
| 海豚骑士僵尸 | Dolphin Rider Zombie | [预览](raw/web-classic/663/images/Zombies/DolphinRiderZombie/1.gif) | [Zombie_dolphinrider.reanim](raw/original/reanim/Zombie_dolphinrider.reanim) |
| 玩偶匣僵尸 | Jack-in-the-Box Zombie | [预览](raw/web-classic/663/images/Zombies/JackinTheBoxZombie/1.gif) | [Zombie_jackbox.reanim](raw/original/reanim/Zombie_jackbox.reanim) |
| 气球僵尸 | Balloon Zombie | 需解码 reanim | [Zombie_balloon.reanim](raw/original/reanim/Zombie_balloon.reanim) |
| 矿工僵尸 | Digger Zombie | 需解码 reanim | [Zombie_digger.reanim](raw/original/reanim/Zombie_digger.reanim) |
| 跳跳僵尸 | Pogo Zombie | 需解码 reanim | [Zombie_pogo.reanim](raw/original/reanim/Zombie_pogo.reanim) |
| 雪人僵尸 | Zombie Yeti | 需解码 reanim | [Zombie_yeti.reanim](raw/original/reanim/Zombie_yeti.reanim) |
| 蹦极僵尸 | Bungee Zombie | 需解码 reanim | [Zombie_bungi.reanim](raw/original/reanim/Zombie_bungi.reanim) |
| 扶梯僵尸 | Ladder Zombie | 需解码 reanim | [Zombie_ladder.reanim](raw/original/reanim/Zombie_ladder.reanim) |
| 投石车僵尸 | Catapult Zombie | 需解码 reanim | [Zombie_catapult.reanim](raw/original/reanim/Zombie_catapult.reanim) |
| 巨人僵尸 | Gargantuar | 需解码 reanim | [Zombie_gargantuar.reanim](raw/original/reanim/Zombie_gargantuar.reanim) |
| 小鬼僵尸 | Imp | [预览](raw/web-classic/663/images/Zombies/Imp/1.gif) | [Zombie_imp.reanim](raw/original/reanim/Zombie_imp.reanim) |
| 僵王博士及僵王机甲 | Dr. Zomboss / Zombot | 需解码 reanim | [Zombie_boss.reanim](raw/original/reanim/Zombie_boss.reanim) |

### 特殊角色/变体（12）

| 中文 | English | GIF | 原版时间轴 |
|---|---|---|---|
| 爆炸坚果 | Explode-o-nut | [预览](raw/web-classic/663/images/Plants/WallNut/BoomWallNutRoll.gif) | [Wallnut.reanim](raw/original/reanim/Wallnut.reanim) |
| 巨大坚果 | Giant Wall-nut | [预览](raw/web-classic/663/images/Plants/WallNut/HugeWallNutRoll.gif) | [Wallnut.reanim](raw/original/reanim/Wallnut.reanim) |
| 巨大向日葵 | Giant Sunflower | 需解码 reanim | [SunFlower.reanim](raw/original/reanim/SunFlower.reanim) |
| 巨大金盏花 | Giant Marigold | 需解码 reanim | [Marigold.reanim](raw/original/reanim/Marigold.reanim) |
| 禅境花园幼苗 | Sprout | 需解码 reanim | [ZenGarden_sprout.reanim](raw/original/reanim/ZenGarden_sprout.reanim) |
| 智慧树 | Tree of Wisdom | 需解码 reanim | [treeofWisdom.reanim](raw/original/reanim/treeofWisdom.reanim) |
| 红眼巨人僵尸 | Giga-gargantuar | 需解码 reanim | [Zombie_gargantuar.reanim](raw/original/reanim/Zombie_gargantuar.reanim) |
| 豌豆僵尸 | Peashooter Zombie | 需解码 reanim | [Zombie.reanim](raw/original/reanim/Zombie.reanim) |
| 坚果僵尸 | Wall-nut Zombie | 需解码 reanim | [Zombie.reanim](raw/original/reanim/Zombie.reanim) |
| 机枪僵尸 | Gatling Pea Zombie | 需解码 reanim | [Zombie.reanim](raw/original/reanim/Zombie.reanim) |
| 辣椒僵尸 | Jalapeno Zombie | 需解码 reanim | [Zombie.reanim](raw/original/reanim/Zombie.reanim) |
| 高坚果僵尸 | Tall-nut Zombie | 需解码 reanim | [Zombie.reanim](raw/original/reanim/Zombie.reanim) |

## 参考包中的其他分组

以下保留原文件夹名，含同人角色、改版内容和未核实分组，不算入初代官方图鉴：

BigChomper, FlamesMushroom, LaserPea, Ling, LotusRoot, Oxygen, SeaAnemone, SnowRepeater, TTS, TenManNut, gun, star, CX, DuckyTubeZombie4, HeiFootballZombie, JX, JY, LGBOSS, LionDanceZombie, MustacheZombie, SubZombie, TrashZombie, WJY, WarshipsZombie, XB, wall

## 校验与重建

全部下载文件已做 SHA256 校验。检查了 GIF 块结构/帧数/时长、PNG/JPEG/PSD 文件头、全部 reanim 的 XML、角色映射和图片依赖。未做全部图片像素解码，未验证 reanim 实际播放效果。

校验错误：0；未解析图片引用：25。详情见校验报告。

系统 Python 无需安装依赖即可重建索引：在项目根目录运行 python3 -B tools/catalog_assets.py。脚本只读取本地素材，不联网、不执行第三方代码。
