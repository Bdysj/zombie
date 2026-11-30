# 经典植物素材动作检查

检查范围为 `assets/pvz1/raw/web-classic/663/images/Plants`。38 个角色目录及共用素材共 350 个文件，均已解码，包括 135 个 GIF、204 个 PNG 和 11 个 PSD 合成预览。75 个文件是多帧 GIF，解码共 1,252 帧。静态图条按实际内容单独辨认。

固定植物以待机、本职动作和退场为准。消耗型植物可用本职动作自然延续的消失、爆炸或压扁作为退场。附带弹丸、睡眠、受损和地面贴图归入对应状态。带移动动作的变体另查位移和首尾衔接。

咖啡豆、毁灭菇、窝瓜已加入游戏「植物技能」列表的动作预览。点击本职动作会接着播放退场，退场也可以单独查看。咖啡豆、窝瓜沿用原 GIF 的逐帧延时，毁灭菇的爆炸图条没有帧率，沿用蓄爆阶段的 100 毫秒每帧。触发消耗后，预览清空舞台。

| 目录 | 待机和本职动作 | 退场或缺项 |
| --- | --- | --- |
| `Blover` | `Blover.gif` 循环晃动，可作待机 | 缺独立吹风和退场 |
| `Cactus` | `Cactus.gif` 待机 | 缺独立射击、伸高和退场 |
| `CherryBomb` | `CherryBomb.gif` 逐步鼓胀，接 `Boom.gif` 爆炸 | 有爆炸消散，缺独立待机循环 |
| `Chomper` | `Chomper.gif` 待机，`ChomperAttack.gif` 啃咬，`ChomperDigest.gif` 消化 | 缺退场 |
| `CoffeeBean` | `CoffeeBean.gif` 待机，`CoffeeBeanEat.gif` 触发唤醒 | 源 GIF 后段化为碎屑并消失，已导入 |
| `DoomShroom` | `DoomShroom.gif` 待机，`Sleep.gif` 睡眠，`BeginBoom.gif` 蓄爆 | `Boom.png` 有 10 格爆炸序列，已导入 |
| `FlowerPot` | `FlowerPot.gif` 待机和承载外观 | 缺破损退场 |
| `FumeShroom` | 待机、睡眠，另有单帧喷射姿势和孢子图条 | 缺连贯喷射本体动作、退场 |
| `Garlic` | `Garlic.gif` 待机，两个单帧被咬阶段 | 缺受击过渡和退场 |
| `GatlingPea` | `GatlingPea.gif` 待机循环 | 缺独立连射和退场 |
| `GloomShroom` | 待机、睡眠、两帧攻击姿势及喷射图条 | 缺退场 |
| `GraveBuster` | `GraveBuster.gif` 连续啃墓 42 帧 | 缺独立待机，末帧本体仍在 |
| `HypnoShroom` | 待机、睡眠 | 缺触发催眠和退场 |
| `IceShroom` | 待机、睡眠，另有冰块和雪花贴图 | 缺连续施放和退场 |
| `Jalapeno` | `Jalapeno.gif` 变形蓄势，`JalapenoAttack.gif` 整行火焰衰减 | 缺独立待机循环 |
| `LilyPad` | `LilyPad.gif` 浮动和承载外观 | 缺破损退场 |
| `Peashooter` | `Peashooter.gif` 待机，共用豌豆弹丸 | 缺独立射击和退场 |
| `Plantern` | `Plantern.gif` 常亮循环 | 缺熄灭或破损退场 |
| `PotatoMine` | 就绪闪灯，未就绪、爆炸字样、土豆泥均为单帧 | 缺连贯引爆与退场 |
| `PuffShroom` | 待机、睡眠，共用孢子弹丸 | 缺独立射击和退场 |
| `PumpkinHead` | 待机、前后层、两级损伤姿态 | 缺破壳退场 |
| `Repeater` | `Repeater.gif` 待机，共用豌豆弹丸 | 缺独立连射和退场 |
| `ScaredyShroom` | 待机、躲藏、睡眠 | 缺独立射击和退场 |
| `SeaShroom` | 待机、睡眠，共用孢子弹丸 | 缺独立射击和退场 |
| `SnowPea` | `SnowPea.gif` 待机，共用冰豌豆弹丸 | 缺独立射击和退场 |
| `Spikerock` | 待机、两个尖刺损耗阶段 | 缺独立退场 |
| `Spikeweed` | `Spikeweed.gif` 循环 | 缺可区分的触发和退场 |
| `SplitPea` | `SplitPea.gif` 待机 | 缺独立两向射击和退场 |
| `Squash` | `Squash.gif` 待机，`SquashAttack.gif` 起跳压击 | 源 GIF 后两帧落地压扁，已导入 |
| `Starfruit` | `Starfruit.gif` 待机，`Star.gif` 弹丸 | 缺独立射击和退场 |
| `SunFlower` | 待机与点亮产出状态，`SunFlower.gif` 每帧上下叠放两状态 | 缺退场 |
| `SunShroom` | 大小两种待机、睡眠 | 缺独立产出动作和退场 |
| `TallNut` | 待机及两级裂纹循环 | 缺破碎退场 |
| `TangleKlep` | `Float.gif` 漂浮，`Grab.png` 单帧抓取及水花图条 | 缺连贯抓持、下沉本体动作 |
| `Threepeater` | `Threepeater.gif` 待机 | 缺独立三路出弹和退场 |
| `Torchwood` | 待机火焰、单帧火花图条 | 缺熄灭或破损退场 |
| `TwinSunflower` | 待机，`TwinSunflower.gif` 每帧上下叠放两种产出状态 | 缺退场 |
| `WallNut` | 待机、两级裂纹、三种滚动变体有连续帧 | 缺破碎退场 |

`_PAlbTN` 中樱桃、火爆辣椒的编号 PNG 延续同一套单向蓄势。轮播回首帧时大小明显跳变，无法作为自然的独立待机循环。植物角色的连贯性按步态或姿态检查，同时查看了相邻帧、循环首尾以及触发至终态的衔接。

## 逐文件记录

帧数按文件格式可直接解码的帧计；横排图条、上下叠放的双状态和 PSD 合成预览依旧保留其文件级计数。毫秒和接缝差只记录多帧 GIF。接缝差越大表示首尾变化越明显，一次动作可在不同姿态结束。

### _PAlbTN

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `AwardSelector_Back.png` | PNG | 1／1 | — | — | 图鉴或选卡界面图 |
| `bbb.psd` | PSD | 1／1 | — | — | 分层工程，核查合成预览 |
| `bbb1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `bbb2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `bbb3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `bbb4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `bbb5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `bbb6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `bbb7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `bbb8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `ccc1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `ccc2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `ccc3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `ccc4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `ccc5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `ccc6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `ccc7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `ccc8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `FumeShroom1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `FumeShroom2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `FumeShroom3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `FumeShroom4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `FumeShroom5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `FumeShroom6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `FumeShroom7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `FumeShroom8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `HypnoShroom1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `HypnoShroom2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `HypnoShroom3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `HypnoShroom4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `HypnoShroom5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `HypnoShroom6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `HypnoShroom7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `HypnoShroom8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `nm.psd` | PSD | 1／1 | — | — | 分层工程，核查合成预览 |
| `nm1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `nm2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `nm3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `nm4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `nm5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `nm6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `nm7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `nm8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Peashooter.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Peashooter.psd` | PSD | 1／1 | — | — | 分层工程，核查合成预览 |
| `Peashooter1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Peashooter2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Peashooter3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Peashooter4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Peashooter5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Peashooter6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Peashooter7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Peashooter8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `plant_0.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_1.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_10.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_11.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_12.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_13.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_14.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_15.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_16.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_17.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_18.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_19.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_2.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_3.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_4.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_5.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_6.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_7.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_8.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_9.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `PotatoMine1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `PotatoMine2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `PotatoMine3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `PotatoMine4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `PotatoMine5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `PotatoMine6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `PotatoMine7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `PotatoMine8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqq1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqq2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqq3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqq4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqq5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqq6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqq7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqq8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqqq.psd` | PSD | 1／1 | — | — | 分层工程，核查合成预览 |
| `qqqq1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqqq2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqqq3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqqq4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqqq5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqqq6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqqq7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qqqq8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qw1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qw2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qw3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qw4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qw5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qw6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qw7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `qw8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Repeater.psd` | PSD | 1／1 | — | — | 分层工程，核查合成预览 |
| `Repeater1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Repeater2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Repeater3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Repeater4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Repeater5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Repeater6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Repeater7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Repeater8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sa.psd` | PSD | 1／1 | — | — | 分层工程，核查合成预览 |
| `sa1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sa2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sa3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sa4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sa5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sa6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sa7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sa8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Selector_Back.png` | PNG | 1／1 | — | — | 图鉴或选卡界面图 |
| `SelectorScreen_Almanac.png` | PNG | 1／1 | — | — | 图鉴或选卡界面图 |
| `SnowPea.psd` | PSD | 1／1 | — | — | 分层工程，核查合成预览 |
| `SnowPea1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SnowPea2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SnowPea2.psd` | PSD | 1／1 | — | — | 分层工程，核查合成预览 |
| `SnowPea3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SnowPea4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SnowPea5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SnowPea6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SnowPea7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SnowPea8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Spikerock1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Spikerock2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Spikerock3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Spikerock4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Spikerock5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Spikerock6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Spikerock7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Spikerock8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sss1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sss2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sss3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sss4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sss5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sss6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sss7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `sss8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SunFlower1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SunFlower1.psd` | PSD | 1／1 | — | — | 分层工程，核查合成预览 |
| `SunFlower2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SunFlower3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SunFlower4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SunFlower5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SunFlower6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SunFlower7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `SunFlower8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `TallNut.psd` | PSD | 1／1 | — | — | 分层工程，核查合成预览 |
| `TallNut1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `TallNut2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `TallNut3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `TallNut4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `TallNut5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `TallNut6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `TallNut7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `TallNut8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Threepeater1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Threepeater2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Threepeater3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Threepeater4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Threepeater5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Threepeater6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Threepeater7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Threepeater8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Torchwood1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Torchwood2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Torchwood3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Torchwood4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Torchwood5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Torchwood6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Torchwood7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `Torchwood8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `zz.psd` | PSD | 1／1 | — | — | 分层工程，核查合成预览 |
| `zz1.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `zz2.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `zz3.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `zz4.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `zz5.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `zz6.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `zz7.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |
| `zz8.png` | PNG | 1／1 | — | — | 单张分帧或工作图 |

### Blover

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Blover.gif` | GIF | 30／30 | 2970 | 5.16% | 角色动作 |

### Cactus

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Cactus.gif` | GIF | 11／11 | 990 | 2.63% | 角色动作 |

### CherryBomb

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Boom.gif` | GIF | 13／13 | 11200 | 7.84% | 攻击、蓄势或爆炸 |
| `CherryBomb.gif` | GIF | 7／7 | 630 | 15.82% | 角色动作 |

### Chomper

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Chomper.gif` | GIF | 13／13 | 2250 | 5.90% | 角色动作 |
| `ChomperAttack.gif` | GIF | 9／9 | 900 | 9.44% | 攻击、蓄势或爆炸 |
| `ChomperDigest.gif` | GIF | 6／6 | 990 | 4.98% | 角色动作 |

### CoffeeBean

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `CoffeeBean.gif` | GIF | 7／7 | 700 | 2.24% | 角色动作 |
| `CoffeeBeanEat.gif` | GIF | 17／16 | 1700 | 16.68% | 触发及退场 |

### DoomShroom

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `BeginBoom.gif` | GIF | 10／10 | 1000 | 12.31% | 攻击、蓄势或爆炸 |
| `Boom.png` | PNG | 1／1 | — | — | 特效图条 |
| `crater10.png` | PNG | 1／1 | — | — | 弹坑贴图 |
| `crater11.png` | PNG | 1／1 | — | — | 弹坑贴图 |
| `crater20.png` | PNG | 1／1 | — | — | 弹坑贴图 |
| `crater21.png` | PNG | 1／1 | — | — | 弹坑贴图 |
| `crater30.png` | PNG | 1／1 | — | — | 弹坑贴图 |
| `crater31.png` | PNG | 1／1 | — | — | 弹坑贴图 |
| `DoomShroom.gif` | GIF | 13／13 | 1300 | 1.39% | 角色动作 |
| `Sleep.gif` | GIF | 18／17 | 1800 | 3.47% | 睡眠 |

### FlowerPot

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `FlowerPot.gif` | GIF | 7／7 | 660 | 5.91% | 角色动作 |

### FumeShroom

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `FumeShroom.gif` | GIF | 16／15 | 1600 | 0.70% | 角色动作 |
| `FumeShroomAttack.gif` | GIF | 1／1 | — | — | 攻击、蓄势或爆炸 |
| `FumeShroomBullet.gif` | GIF | 1／1 | — | — | 特效图条 |
| `FumeShroomSleep.gif` | GIF | 14／13 | 1400 | 5.66% | 睡眠 |

### Garlic

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Garlic.gif` | GIF | 12／12 | 1080 | 5.31% | 角色动作 |
| `Garlic_body2.gif` | GIF | 1／1 | — | — | 受损状态 |
| `Garlic_body3.gif` | GIF | 1／1 | — | — | 受损状态 |

### GatlingPea

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `GatlingPea.gif` | GIF | 13／13 | 1170 | 6.98% | 角色动作 |

### GloomShroom

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `GloomShroom.gif` | GIF | 12／12 | 1200 | 4.74% | 角色动作 |
| `GloomShroomAttack.gif` | GIF | 2／2 | 1170 | 4.15% | 攻击、蓄势或爆炸 |
| `GloomShroomBullet.gif` | GIF | 1／1 | — | — | 特效图条 |
| `GloomShroomSleep.gif` | GIF | 13／12 | 1300 | 2.94% | 睡眠 |

### GraveBuster

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `GraveBuster.gif` | GIF | 42／42 | 4200 | 27.29% | 角色动作 |

### HypnoShroom

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `HypnoShroom.gif` | GIF | 15／14 | 1350 | 4.88% | 角色动作 |
| `HypnoShroomSleep.gif` | GIF | 13／13 | 1300 | 3.74% | 睡眠 |

### IceShroom

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `IceShroom.gif` | GIF | 11／9 | 1100 | 4.97% | 角色动作 |
| `IceShroomSleep.gif` | GIF | 12／12 | 1200 | 2.68% | 睡眠 |
| `icetrap.gif` | GIF | 1／1 | — | — | 静态姿势、分层或贴图 |
| `icetrap.png` | PNG | 1／1 | — | — | 静态姿势、分层或贴图 |
| `Snow.gif` | GIF | 1／1 | — | — | 静态姿势、分层或贴图 |

### Jalapeno

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Jalapeno.gif` | GIF | 8／8 | 720 | 13.93% | 角色动作 |
| `JalapenoAttack.gif` | GIF | 8／8 | 1350 | 25.21% | 攻击、蓄势或爆炸 |

### LilyPad

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `LilyPad.gif` | GIF | 3／3 | 4700 | 0.43% | 角色动作 |

### 共用图像

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `PB-10.gif` | GIF | 1／1 | — | — | 共用弹丸或命中特效 |
| `PB00.gif` | GIF | 1／1 | — | — | 共用弹丸或命中特效 |
| `PB01.gif` | GIF | 1／1 | — | — | 共用弹丸或命中特效 |
| `PB10.gif` | GIF | 2／2 | 200 | 13.24% | 共用弹丸或命中特效 |
| `PB11.gif` | GIF | 2／2 | 200 | 13.24% | 共用弹丸或命中特效 |
| `PeaBulletHit.gif` | GIF | 1／1 | — | — | 共用弹丸或命中特效 |
| `plant_0.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_1.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_2.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_3.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_4.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_5.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_6.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `plant_7.png` | PNG | 1／1 | — | — | 编号植物图条 |
| `ShroomBullet.gif` | GIF | 6／5 | 540 | 22.84% | 共用弹丸或命中特效 |
| `ShroomBulletHit.gif` | GIF | 1／1 | — | — | 共用弹丸或命中特效 |

### Peashooter

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Peashooter.gif` | GIF | 13／13 | 1170 | 7.55% | 角色动作 |

### Plantern

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Plantern.gif` | GIF | 19／19 | 1710 | 3.55% | 角色动作 |

### PotatoMine

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `ExplosionSpudow.gif` | GIF | 1／1 | — | — | 静态姿势、分层或贴图 |
| `PotatoMine.gif` | GIF | 8／5 | 1600 | 3.84% | 角色动作 |
| `PotatoMine_mashed.gif` | GIF | 1／1 | — | — | 静态姿势、分层或贴图 |
| `PotatoMineNotReady.gif` | GIF | 1／1 | — | — | 静态姿势、分层或贴图 |

### PuffShroom

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `PuffShroom.gif` | GIF | 14／13 | 1260 | 1.79% | 角色动作 |
| `PuffShroomSleep.gif` | GIF | 17／17 | 1530 | 6.61% | 睡眠 |

### PumpkinHead

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Pumpkin_back.gif` | GIF | 1／1 | — | — | 静态姿势、分层或贴图 |
| `pumpkin_damage1.gif` | GIF | 1／1 | — | — | 受损状态 |
| `Pumpkin_damage2.gif` | GIF | 1／1 | — | — | 受损状态 |
| `PumpkinHead.gif` | GIF | 16／13 | 1440 | 7.55% | 角色动作 |
| `PumpkinHead1.gif` | GIF | 16／16 | 1440 | 7.73% | 角色动作 |
| `PumpkinHead2.gif` | GIF | 16／15 | 1440 | 13.39% | 角色动作 |

### Repeater

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Repeater.gif` | GIF | 15／15 | 1350 | 7.35% | 角色动作 |

### ScaredyShroom

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `ScaredyShroom.gif` | GIF | 17／16 | 1530 | 0.26% | 角色动作 |
| `ScaredyShroomCry.gif` | GIF | 11／11 | 990 | 3.44% | 角色动作 |
| `ScaredyShroomSleep.gif` | GIF | 16／14 | 1440 | 5.02% | 睡眠 |

### SeaShroom

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `SeaShroom.gif` | GIF | 25／23 | 2250 | 5.34% | 角色动作 |
| `SeaShroomSleep.gif` | GIF | 22／22 | 3960 | 7.09% | 睡眠 |

### SnowPea

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `SnowPea.gif` | GIF | 15／14 | 1350 | 8.14% | 角色动作 |

### Spikerock

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `2.gif` | GIF | 10／9 | 1600 | 3.27% | 角色动作 |
| `3.gif` | GIF | 9／9 | 1620 | 8.59% | 角色动作 |
| `Spikerock.gif` | GIF | 8／7 | 1350 | 0.00% | 角色动作 |

### Spikeweed

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Spikeweed.gif` | GIF | 19／15 | 1710 | 3.07% | 角色动作 |

### SplitPea

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `SplitPea.gif` | GIF | 14／13 | 1260 | 3.24% | 角色动作 |

### Squash

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Squash.gif` | GIF | 17／17 | 1530 | 0.58% | 角色动作 |
| `SquashAttack.gif` | GIF | 4／4 | 1620 | 21.07% | 触发及退场 |
| `SquashL.PNG` | PNG | 1／1 | — | — | 静态姿势、分层或贴图 |
| `SquashR.png` | PNG | 1／1 | — | — | 静态姿势、分层或贴图 |

### Starfruit

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Star.gif` | GIF | 3／3 | 270 | 13.29% | 角色动作 |
| `Starfruit.gif` | GIF | 13／12 | 1170 | 2.10% | 角色动作 |

### SunFlower

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `SunFlower.gif` | GIF | 18／18 | 1800 | 2.89% | 两种状态上下排在同一帧 |
| `SunFlower1.gif` | GIF | 18／18 | 1980 | 2.45% | 角色动作 |
| `SunFlower2.gif` | GIF | 18／18 | 1980 | 3.63% | 角色动作 |

### SunShroom

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `SunShroom.gif` | GIF | 10／10 | 1000 | 7.76% | 角色动作 |
| `SunShroom2.gif` | GIF | 10／10 | 1000 | 7.41% | 角色动作 |
| `SunShroomSleep.gif` | GIF | 14／13 | 1400 | 6.59% | 睡眠 |

### TallNut

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `TallNut.gif` | GIF | 14／14 | 1260 | 1.76% | 角色动作 |
| `TallnutCracked1.gif` | GIF | 13／13 | 1530 | 1.41% | 受损状态 |
| `TallnutCracked2.gif` | GIF | 12／12 | 1350 | 2.59% | 受损状态 |

### TangleKlep

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Float.gif` | GIF | 17／15 | 1700 | 7.78% | 角色动作 |
| `Grab.png` | PNG | 1／1 | — | — | 静态姿势、分层或贴图 |
| `splash.png` | PNG | 1／1 | — | — | 特效图条 |
| `TangleKlep.gif` | GIF | 1／1 | — | — | 静态姿势、分层或贴图 |

### Threepeater

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `Threepeater.gif` | GIF | 16／16 | 1440 | 8.66% | 角色动作 |

### Torchwood

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `SputteringFire.gif` | GIF | 1／1 | — | — | 特效图条 |
| `Torchwood.gif` | GIF | 9／9 | 900 | 5.78% | 角色动作 |

### TwinSunflower

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `TwinSunflower.gif` | GIF | 20／20 | 1800 | 8.68% | 两种状态上下排在同一帧 |
| `TwinSunflower1.gif` | GIF | 20／20 | 1800 | 8.37% | 角色动作 |

### WallNut

| 文件 | 格式 | 帧／不同画面 | 毫秒 | 接缝差 | 内容 |
| --- | --- | ---: | ---: | ---: | --- |
| `0.gif` | GIF | 1／1 | — | — | 静态角色预览 |
| `1.gif` | GIF | 1／1 | — | — | 静态姿势、分层或贴图 |
| `2.gif` | GIF | 1／1 | — | — | 静态姿势、分层或贴图 |
| `BoomWallNutRoll.gif` | GIF | 8／8 | 800 | 5.33% | 攻击、蓄势或爆炸 |
| `HugeWallNutRoll.gif` | GIF | 8／8 | 1200 | 9.86% | 滚动变体 |
| `WallNut.gif` | GIF | 16／16 | 1440 | 3.70% | 角色动作 |
| `Wallnut_cracked1.gif` | GIF | 11／11 | 1100 | 5.16% | 受损状态 |
| `Wallnut_cracked2.gif` | GIF | 15／15 | 1500 | 5.08% | 受损状态 |
| `WallNutRoll.gif` | GIF | 8／8 | 800 | 9.85% | 滚动变体 |
