# 经典僵尸素材动作检查

检查范围为 `assets/pvz1/raw/web-classic/663/images/Zombies`。18 个目录共 173 张图，其中 146 张多帧图和 27 张静态图，全部解码成功，共 2,378 帧。按画面区分卡面、行走、攻击、待机、死亡、部件和特效。走路核对了步态与循环接缝，攻击核对了起手和实际出招，死亡核对了倒地、沉没或爆炸的终态。

合格角色进入游戏右侧「僵尸技能」菜单。待机、行走可循环，攻击播完回到待机，死亡播完停在终帧。普通僵尸与冲锋僵尸沿用现有卡片。其余合格角色为菜单动作预览。

| 角色目录 | 待机 | 行走 | 攻击 | 死亡 | 结论 |
| --- | --- | --- | --- | --- | --- |
| `BackupDancer` | `Dancing.gif` 原地舞步 | `BackupDancer.gif` | `Attack.gif` | `Die.gif` | 已导入 |
| `BucketheadZombie` | `1.gif` | `BucketheadZombie.gif` | `BucketheadZombieAttack.gif` | 缺 | 待补死亡 |
| `ConeheadZombie` | `1.gif` | `ConeheadZombie.gif` | `ConeheadZombieAttack.gif` | 缺 | 待补死亡 |
| `DancingZombie` | `Dancing.gif` 原地舞步 | `SlidingStep.gif` | `Attack.gif` | `Die.gif` | 已导入 |
| `DolphinRiderZombie` | `1.gif` 持海豚 | `Walk4.gif` 卸下海豚后的陆地步态 | `Attack.gif` 水中 | `Die2.gif` 水中沉没 | 已导入，包含不同形态 |
| `DuckyTubeZombie1` | `1.gif` | `Walk1.gif` 陆地 | `Attack.gif` 水中 | `Die.gif` 水中沉没 | 已导入 |
| `DuckyTubeZombie2` | `1.gif` | `Walk1.gif`、`Walk2.gif` | `Attack.gif` | 缺 | 待补死亡 |
| `DuckyTubeZombie3` | `1.gif` | `Walk1.gif`、`Walk2.gif` | `Attack.gif` | 缺 | 待补死亡 |
| `FlagZombie` | `1.gif` | `FlagZombie.gif` | `FlagZombieAttack.gif` | 缺 | 断头后仍在活动，缺倒地动作 |
| `FootballZombie` | `1.gif` | `FootballZombie.gif` 跑步 | `FootballZombieAttack.gif` | `Die.gif` | 已接入冲锋僵尸卡片 |
| `Imp` | 缺 | `1.gif` | `Attack.gif` | `Die.gif` | 待补待机 |
| `JackinTheBoxZombie` | `1.gif` | `Walk.gif` | `Attack.gif` | `Die.gif` | 已导入 |
| `NewspaperZombie` | `1.gif` | `HeadWalk1.gif` | `HeadAttack1.gif` | `Die.gif` | 已导入 |
| `PoleVaultingZombie` | `1.gif` 持杆 | `PoleVaultingZombieWalk.gif` 弃杆后步态 | `PoleVaultingZombieAttack.gif` | `PoleVaultingZombieDie.gif` | 已导入，包含不同形态 |
| `ScreenDoorZombie` | `1.gif` | `ScreenDoorZombie.gif` | `ScreenDoorZombieAttack.gif` | 缺 | 断头后仍在活动，缺倒地动作 |
| `SnorkelZombie` | `1.gif` | `Walk1.gif` 陆地 | `Attack.gif` 水中 | `Die.gif` 水中沉没 | 已导入 |
| `Zombie` | `3.gif` | `Zombie.gif` | `ZombieAttack.gif` | `ZombieDie.gif` | 已接入普通僵尸卡片 |
| `Zomboni` | `1.gif` | `2.gif`、`3.gif` 冰车行驶 | 缺独立攻击 | `5.gif`、`BoomDie.gif` | 待补独立攻击 |

海豚骑士的 `Walk1.gif` 首尾有可见位移跳变，预览选用接缝更平滑的 `Walk4.gif`。`gamecapture-20120614-1046406.gif` 是无逐帧延时的录制残片。玩偶匣的 `Attack.gif` 首尾姿态差异较大，作为单次攻击播放。铁栅门僵尸的 `HeadWalk1.gif` 和 `HeadAttack1.gif` 分别与该目录的具名行走、攻击文件画面重复。

## 逐图记录

「帧／不同画面」按解码后的透明图像计算。全透明帧保留在计数里。单帧卡面和特效贴图也列入检查。

### BackupDancer

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `Attack.gif` | 9／8 | 900 | 攻击 |
| `BackupDancer.gif` | 28／21 | 2800 | 行走 |
| `BoomDie.gif` | 20／18 | 2500 | 爆炸死亡，与库内其他文件画面重复 |
| `Dancing.gif` | 22／20 | 2200 | 原地舞步，可作待机 |
| `Die.gif` | 25／16 | 2500 | 死亡 |
| `Head.gif` | 8／8 | 800 | 脱落头部 |
| `LostHead.gif` | 24／20 | 2400 | 断头后移动 |
| `LostHeadAttack.gif` | 18／17 | 1800 | 断头后攻击 |
| `LostHeadDancing.gif` | 22／19 | 2200 | 断头后原地舞步 |
| `Mound.gif` | 22／20 | 2200 | 召唤土堆特效 |

### BucketheadZombie

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 6／6 | 900 | 待机 |
| `BucketheadZombie.gif` | 15／15 | 2700 | 行走 |
| `BucketheadZombieAttack.gif` | 11／11 | 990 | 攻击 |

### ConeheadZombie

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 8／6 | 1000 | 待机 |
| `ConeheadZombie.gif` | 21／21 | 3690 | 行走 |
| `ConeheadZombieAttack.gif` | 11／11 | 990 | 攻击 |

### DancingZombie

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `Attack.gif` | 11／10 | 1100 | 攻击 |
| `BoomDie.gif` | 20／18 | 2500 | 爆炸死亡，与库内其他文件画面重复 |
| `Dancing.gif` | 22／21 | 2200 | 原地舞步，可作待机 |
| `DancingZombie.gif` | 27／18 | 2700 | 舞步移动 |
| `DancingZombie1.gif` | 22／18 | 2200 | 舞步移动变体 |
| `Die.gif` | 12／12 | 2100 | 死亡 |
| `Head.gif` | 9／9 | 900 | 脱落头部 |
| `LostHead.gif` | 23／21 | 2300 | 断头后移动 |
| `LostHeadAttack.gif` | 10／10 | 1000 | 断头后攻击 |
| `LostHeadDancing.gif` | 22／19 | 2200 | 断头后原地舞步 |
| `LostHeadSlidingStep.gif` | 16／15 | 1840 | 断头后移动 |
| `LostHeadSummon.gif` | 3／3 | 2200 | 断头后召唤 |
| `SlidingStep.gif` | 21／21 | 2100 | 滑步行走 |
| `spotlight.png` | 1／1 | — | 舞台灯光贴图 |
| `spotlight2.png` | 1／1 | — | 舞台灯光贴图 |
| `spotlight2_8.png` | 1／1 | — | 舞台灯光贴图 |
| `spotlight_8.png` | 1／1 | — | 舞台灯光贴图 |
| `Summon.gif` | 3／3 | 2200 | 召唤动作 |
| `Summon1.gif` | 1／1 | — | 召唤关键姿势 |
| `Summon2.gif` | 1／1 | — | 召唤关键姿势 |
| `Summon3.gif` | 1／1 | — | 召唤关键姿势 |

### DolphinRiderZombie

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 12／12 | 1200 | 待机 |
| `Attack.gif` | 13／13 | 1300 | 攻击 |
| `Die.gif` | 9／9 | 900 | 骑乘阶段死亡素材 |
| `Die2.gif` | 32／30 | 13100 | 非骑乘沉没，末尾透明 |
| `gamecapture-20120614-1046406.gif` | 222／203 | 0 | 录制残片，无逐帧延时 |
| `Head.gif` | 10／9 | 1000 | 脱落头部 |
| `Jump.gif` | 26／26 | 12500 | 跳跃 |
| `Jump2.gif` | 5／5 | 10400 | 跳跃 |
| `Jump3.gif` | 18／18 | 11700 | 跳跃 |
| `Walk1.gif` | 14／14 | 1400 | 持海豚步态，首尾有位移跳变 |
| `Walk2.gif` | 5／5 | 500 | 骑海豚水面移动 |
| `Walk3.gif` | 58／39 | 5800 | 水中游动 |
| `Walk4.gif` | 14／14 | 1680 | 卸下海豚后行走 |

### DuckyTubeZombie1

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 10／10 | 1000 | 待机 |
| `Attack.gif` | 10／10 | 1100 | 攻击 |
| `Die.gif` | 19／19 | 2500 | 水中沉没 |
| `Walk1.gif` | 16／16 | 3200 | 行走 |
| `Walk2.gif` | 30／29 | 4000 | 行走 |

### DuckyTubeZombie2

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 10／10 | 1000 | 待机 |
| `Attack.gif` | 10／10 | 1100 | 攻击 |
| `Walk1.gif` | 16／16 | 2400 | 行走 |
| `Walk2.gif` | 30／30 | 3000 | 行走 |

### DuckyTubeZombie3

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 5／5 | 750 | 待机 |
| `Attack.gif` | 9／9 | 1100 | 攻击 |
| `Walk1.gif` | 21／21 | 4000 | 行走 |
| `Walk2.gif` | 29／29 | 3700 | 行走 |

### FlagZombie

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 16／16 | 1600 | 待机 |
| `FlagZombie.gif` | 12／12 | 2160 | 行走 |
| `FlagZombieAttack.gif` | 11／11 | 990 | 攻击 |
| `FlagZombieLostHead.gif` | 12／12 | 2300 | 断头后移动 |
| `FlagZombieLostHeadAttack.gif` | 11／11 | 990 | 断头后攻击 |

### FootballZombie

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 15／14 | 1500 | 待机 |
| `Attack.gif` | 10／10 | 900 | 攻击，与库内其他文件画面重复 |
| `BoomDie.gif` | 20／18 | 2500 | 爆炸死亡，与库内其他文件画面重复 |
| `Die.gif` | 7／6 | 1600 | 死亡 |
| `FootballZombie.gif` | 11／11 | 990 | 行走 |
| `FootballZombieAttack.gif` | 10／10 | 900 | 攻击，与库内其他文件画面重复 |
| `FootballZombieOrnLost.gif` | 11／11 | 990 | 卸甲后移动，与库内其他文件画面重复 |
| `FootballZombieOrnLostAttack.gif` | 11／11 | 990 | 卸甲后攻击，与库内其他文件画面重复 |
| `LostHead.gif` | 10／10 | 1000 | 断头后移动 |
| `LostHeadAttack.gif` | 10／10 | 1000 | 断头后攻击 |
| `OrnLost.gif` | 11／11 | 990 | 卸甲后移动，与库内其他文件画面重复 |
| `OrnLostAttack.gif` | 11／11 | 990 | 卸甲后攻击，与库内其他文件画面重复 |

### Imp

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 12／12 | 2300 | 行走，双腿反复迈步 |
| `Attack.gif` | 7／7 | 1400 | 攻击 |
| `BoomDie.gif` | 13／13 | 2400 | 爆炸死亡 |
| `Die.gif` | 13／13 | 1300 | 死亡 |

### JackinTheBoxZombie

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 14／14 | 1400 | 待机 |
| `Attack.gif` | 7／7 | 700 | 攻击，按单次出招播放 |
| `Boom.gif` | 6／6 | 1350 | 爆炸特效 |
| `BoomDie.gif` | 20／18 | 12400 | 爆炸死亡，与库内其他文件画面重复 |
| `Die.gif` | 9／9 | 900 | 死亡 |
| `GoOut.gif` | 7／7 | 1450 | 开盒动作，短时序版本，与库内其他文件画面重复 |
| `LostHead.gif` | 6／6 | 600 | 断头后移动 |
| `LostHeadAttack.gif` | 8／7 | 800 | 断头后攻击 |
| `OpenBox.gif` | 7／7 | 10600 | 开盒动作，长时序版本，与库内其他文件画面重复 |
| `Walk.gif` | 8／8 | 800 | 行走 |

### NewspaperZombie

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 19／13 | 1900 | 待机 |
| `BoomDie.gif` | 20／18 | 2500 | 爆炸死亡，与库内其他文件画面重复 |
| `Die.gif` | 11／9 | 1100 | 死亡 |
| `Head.gif` | 10／9 | 1000 | 脱落头部 |
| `HeadAttack0.gif` | 7／7 | 700 | 攻击 |
| `HeadAttack1.gif` | 8／8 | 800 | 攻击 |
| `HeadWalk0.gif` | 14／14 | 1400 | 行走 |
| `HeadWalk1.gif` | 19／19 | 3700 | 行走 |
| `LostHeadAttack0.gif` | 7／7 | 700 | 断头后攻击 |
| `LostHeadAttack1.gif` | 8／7 | 800 | 断头后攻击 |
| `LostHeadWalk0.gif` | 16／15 | 1600 | 断头后移动 |
| `LostHeadWalk1.gif` | 38／36 | 3800 | 断头后移动 |
| `LostNewspaper.gif` | 11／11 | 1500 | 丢弃报纸过渡 |

### PoleVaultingZombie

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 9／7 | 900 | 待机 |
| `BoomDie.gif` | 20／18 | 2500 | 爆炸死亡，与库内其他文件画面重复 |
| `PoleVaultingZombie.gif` | 10／10 | 1000 | 持杆跑动 |
| `PoleVaultingZombieAttack.gif` | 14／14 | 1400 | 攻击 |
| `PoleVaultingZombieDie.gif` | 9／9 | 900 | 死亡 |
| `PoleVaultingZombieHead.gif` | 8／8 | 900 | 脱落头部 |
| `PoleVaultingZombieJump.gif` | 10／10 | 1000 | 跳跃 |
| `PoleVaultingZombieJump2.gif` | 7／7 | 700 | 跳跃 |
| `PoleVaultingZombieLostHead.gif` | 10／10 | 1000 | 断头后移动 |
| `PoleVaultingZombieLostHeadAttack.gif` | 14／14 | 1400 | 断头后攻击 |
| `PoleVaultingZombieLostHeadWalk.gif` | 29／29 | 5800 | 断头后移动 |
| `PoleVaultingZombieWalk.gif` | 25／25 | 5000 | 弃杆后行走 |

### ScreenDoorZombie

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 8／5 | 800 | 待机 |
| `HeadAttack1.gif` | 12／12 | 1080 | 攻击，与库内其他文件画面重复 |
| `HeadWalk1.gif` | 23／23 | 4050 | 行走，与库内其他文件画面重复 |
| `LostHeadAttack1.gif` | 12／12 | 1200 | 断头后攻击 |
| `LostHeadWalk1.gif` | 15／15 | 3000 | 断头后移动 |
| `ScreenDoorZombie.gif` | 23／23 | 4050 | 行走，与库内其他文件画面重复 |
| `ScreenDoorZombieAttack.gif` | 12／12 | 1080 | 攻击，与库内其他文件画面重复 |

### SnorkelZombie

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 15／15 | 1500 | 待机 |
| `Attack.gif` | 12／12 | 1200 | 攻击 |
| `Die.gif` | 31／31 | 4100 | 水中沉没，末尾透明 |
| `Head.gif` | 4／4 | 400 | 脱落头部 |
| `Jump.gif` | 16／15 | 1600 | 跳跃 |
| `Risk.gif` | 5／5 | 20400 | 浮出水面过渡 |
| `Sink.gif` | 7／7 | 20600 | 潜入水中过渡 |
| `Walk1.gif` | 20／19 | 1000 | 行走 |
| `Walk2.gif` | 10／9 | 1000 | 行走 |

### Zombie

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 11／11 | 1650 | 待机 |
| `2.gif` | 22／21 | 2200 | 替代待机 |
| `3.gif` | 11／8 | 1100 | 待机 |
| `BoomDie.gif` | 20／18 | 2500 | 爆炸死亡，与库内其他文件画面重复 |
| `Zombie.gif` | 22／21 | 2970 | 行走 |
| `Zombie2.gif` | 31／31 | 3100 | 第二套行走 |
| `Zombie3.gif` | 18／18 | 3500 | 第三套行走 |
| `ZombieAttack.gif` | 21／21 | 2150 | 攻击 |
| `ZombieDie.gif` | 10／10 | 2000 | 死亡 |
| `ZombieHead.gif` | 12／12 | 560 | 脱落头部 |
| `ZombieLostHead.gif` | 18／18 | 3240 | 断头后移动 |
| `ZombieLostHeadAttack.gif` | 11／11 | 1100 | 断头后攻击 |

### Zomboni

| 文件 | 帧／不同画面 | 毫秒 | 画面内容 |
| --- | ---: | ---: | --- |
| `0.gif` | 1／1 | — | 静态卡面 |
| `1.gif` | 12／12 | 1200 | 待机 |
| `2.gif` | 11／11 | 1100 | 行驶 |
| `3.gif` | 11／11 | 1100 | 受损行驶 |
| `4.gif` | 29／23 | 2900 | 受击与故障过渡 |
| `5.gif` | 7／7 | 700 | 车辆炸毁 |
| `BoomDie.gif` | 16／16 | 3200 | 爆炸死亡 |
| `ice.png` | 1／1 | — | 冰痕贴图 |
| `ice_cap.png` | 1／1 | — | 冰痕贴图 |
