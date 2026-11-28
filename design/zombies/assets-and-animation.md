# 现有素材、动效与 three.js 对接

## 素材依据与映射

以下路径相对项目根目录，已核对文件存在；素材入口为 [素材库说明](../../assets/pvz1/README.md)、[角色索引](../../assets/pvz1/catalog/characters.json) 和 [动画索引](../../assets/pvz1/catalog/animations.json)。原库的 web-extended 组保持参考用途，本设计引用 original 和 web-classic。

| 游戏类型 | 现有外观 | 行走/啃咬/死亡来源 | 额外表现 |
|---|---|---|---|
| 普通尸 | 普通僵尸 | Zombie.reanim；经典 Zombie GIF 组 | 受击提示与品阶/等级标签 |
| 冲锋尸 | 橄榄球僵尸，暂定映射 | Zombie_football.reanim；经典 FootballZombie GIF 组 | 路线入口提前 2 秒提示；不从外观继承额外护甲 |
| 护盾尸 | 铁栅门僵尸，暂定映射 | Zombie.reanim 配铁栅门装备；经典 ScreenDoorZombie GIF 组 | 60 点独立盾条、受盾击反馈、盾碎后卸装备 |
| 驮壳尸 | 普通僵尸加现有坚果外壳，组合提案 | Zombie.reanim + Wallnut_body.png | 背部壳层开合、两格保护提示、35 点额度读数 |

驮壳尸没有已经完成的独立原版开壳素材。角色索引虽有 wall-nut-zombie 原材料组合，也没有独立 GIF；这里只借现有零件构成新的背壳表现，不将其称为原版驮壳动作，不生成新美术或替换原素材。

### 具体路径

- 普通尸：`assets/pvz1/raw/original/reanim/Zombie.reanim`。
- 冲锋尸：`assets/pvz1/raw/original/reanim/Zombie_football.reanim`。
- 护盾装备：`assets/pvz1/raw/original/reanim/Zombie_screendoor1.png`；配套持门手臂需按索引中的图片依赖加载。
- 驮壳外壳：`assets/pvz1/raw/original/reanim/Wallnut_body.png`。
- 普通尸 GIF：`assets/pvz1/raw/web-classic/663/images/Zombies/Zombie/Zombie.gif`、`ZombieAttack.gif`、`ZombieDie.gif`。
- 冲锋尸 GIF：`assets/pvz1/raw/web-classic/663/images/Zombies/FootballZombie/FootballZombie.gif`、`FootballZombieAttack.gif`、`Die.gif`。
- 护盾尸 GIF：`assets/pvz1/raw/web-classic/663/images/Zombies/ScreenDoorZombie/ScreenDoorZombie.gif`、`ScreenDoorZombieAttack.gif`；盾碎后切普通尸动作。整个 GIF 内的盾不能直接单独隐藏。

## 原时间轴与游戏事件

动画索引中 Zombie.reanim 与 Zombie_football.reanim 的源帧率均为 12 FPS。下列区间使用零起点、末端不包含的 [start, end) 表示，仅作为片段选择，不能把源动画时长当作伤害冷却。

| 逻辑状态/事件 | 普通底座源动作 | 橄榄球底座源动作 | 游戏表现与唯一结算点 |
|---|---|---|---|
| 移动 | anim_walk [44, 91) | anim_walk [21, 51) | 循环走路；位置由战斗路径推进，不靠素材根位移 |
| 啃咬 | anim_eat [138, 178) | anim_eat [51, 87) | 适配为每秒一次的攻击周期；每周期末的 bite 事件扣 10 点一次 |
| 死亡 | anim_death [178, 217) | anim_death [87, 105) | HP 归零立即移出战斗；死亡动作只显示，不再次造成伤害 |
| 正面盾击 | 底座继续当前动作 | 不适用 | shieldHit 提示；逻辑已扣盾，不再由画面重复扣 |
| 护盾破碎 | 卸铁栅门附件 | 不适用 | shieldBreak 只触发一次，余伤仍在同笔伤害内扣生命 |
| 首次范围命中开壳 | 底座动作 + 壳层变换 | 不适用 | shellOpen 与技能窗口同时开始，同笔范围攻击即可受保护 |
| 壳保护结束 | 壳层合拢、范围提示移除 | 不适用 | 从结束时刻起不再分担，收尾动效不能延长保护 |
| 生存升级 | 品阶不变、等级标签更新 | 同左 | levelUp 展示一次，数值由逻辑层更新，动效不重置计时 |
| 越线 | 退出场景/淡出 | 同左 | escape 只扣 1 点防线，不播放第二次伤害结算 |

背壳开合没有对应的源动作名：使用独立 Group 中的贴图平面做小幅旋转和位移，显示壳层展开与回收。保护覆盖为逻辑上的同路后方两格，显示范围必须跟随实际位置和存活状态。35 点为整个窗口剩余额度；受保护队友显示简短分担提示，避免看成无敌。

## three.js 渲染方案

采用已有植物样片相同的 Scene、OrthographicCamera、WebGLRenderer 主场景；一只僵尸对应一个 Group。原有二维美术以 Sprite 或贴图平面进入场景，不把角色改画成替代性的简单几何外观。Sprite 是面向相机的平面，SpriteMaterial 可承载透明贴图，适合这一类素材。[官方 Sprite 文档](https://threejs.org/docs/pages/Sprite.html)、[官方 SpriteMaterial 文档](https://threejs.org/docs/pages/SpriteMaterial.html)。

优先落地路线为：经典 GIF 离线解帧 → 带逐帧时长的 PNG 图集 → 按战斗时间选择 UV 帧。GIF 不直接交给 TextureLoader 期待自动播放。图集使用边缘留白防止串帧；纹理偏移和重复值可用于选择图集区域。[官方 Texture 文档](https://threejs.org/docs/pages/Texture.html)。

装备独立显示、局部开合需求进一步使用原版部件。原版 .reanim 是二维部件时间轴，不能作为 GLB 或现成 three.js 骨骼直接导入；播放器需要处理稀疏值继承、图层、变换、透明度、装备替换和资源 ID。仅加载 Zombie.reanim 不会自动得到完整持门角色。转换器与播放器尚未实现。

暂定视图接口为 ZombieView(scene, assetCache)，提供 update(snapshot, events)、remove(entityId)、dispose()；控制器持有实体状态与唯一战斗时钟。每只只创建展示 Group，不单独建 Renderer 或 requestAnimationFrame。实际模块命名在实现时确定。

- 数值、碰撞、啃咬、出怪和技能窗由逻辑层结算。动效按事件消费，不在渲染循环内扣血；同一事件 ID 不重复处理。
- 普通攻击与范围攻击使用明确的伤害类型。现有五星豌豆荚虽然画面巨大，植物设计仍定义为单体，不能因为形状大而触发驮壳。
- 品阶显示“一品”至“五品”，生存等级显示“Lv.N”，分别更新；暂不靠放大角色改变碰撞尺寸或隐藏增伤。
- 暂停和页面隐藏冻结战斗时钟，恢复不补墙钟时间；减少动态时保留静态路线、护盾与保护范围提示，结算时机和结果相同。
- 美术纹理可缓存共享；各实例若使用不同 UV 动画帧，不得互相修改同一个 Texture 的 offset，可使用独立纹理视图或每实例 UV 参数。实例移除时仅释放自己持有的资源，共享资源由缓存统一管理。
- 本地已有 three.js 依赖在植物样片目录，版本以其 provenance.json 为准；正式工程再统一依赖位置，不在僵尸设计阶段升级或复制多套库。

现有植物预览服务器只服务植物目录，不能用其当前地址假设能够访问本目录或根素材库；后续做僵尸预览时须明确静态资源根目录与 HTTP 地址。

## 后续动作验收

检查四类动作可识别、护盾破碎卸装备、开壳当次受击有效、两秒准确结束、死亡即时撤保护、单体不误触发、生存等级不误改品阶；再检查暂停继续、不同帧率与减少动态下伤害一致。当前只核对了素材索引和路径，未声称已经完成这些播放验收。
