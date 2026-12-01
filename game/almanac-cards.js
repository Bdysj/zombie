const plantRows=[
 ['cabbage-pult','卷心菜投手','抛射','#85b84c',310,29,2.45,20,1,'越障投掷','向本路前方抛出卷心菜，越过前排，命中锁定目标。'],
 ['kernel-pult','玉米投手','抛射控制','#eac65a',310,23,2.3,20,1,'玉米与黄油','向本路投掷玉米。每第三发换成黄油，并眩晕目标 1.4 秒。'],
 ['melon-pult','西瓜投手','范围抛射','#71b84d',370,42,3,20,1,'重瓜轰击','重型果实抛射、空中裂变与巨藤炮阵。'],
 ['winter-melon','冰瓜投手','范围减速','#87d7f0',380,36,3.15,20,1,'寒霜重炮','冰瓜溅射、冰霜传播和冰川断裂。'],
 ['cob-cannon','玉米加农炮','范围爆发','#e4ae47',530,100,6,20,1.07,'主动瞄准','点击本体进入瞄准，再点击战场发射。升星解锁集束轰炸、钻地炮和轨道火力。'],
 ['cattail','香蒲','跨路追踪','#8dd4b3',300,24,1.9,5.2,.77,'追踪尖刺','跨路追踪范围内最近的敌人，优先瞄准空中单位。'],
 ['magnet-shroom','磁力菇','拆除护具','#b48cc8',330,0,4.5,3.2,.86,'吸取金属护具','拆除一名敌人的金属装备，可夺走跳跳僵尸的弹簧。'],
 ['umbrella-leaf','叶子保护伞','抛射防御','#82c55e',400,0,3,0,1,'撑伞弹开','弹开落在自身周围九格内的一发敌方抛射物。'],
 ['marigold','金盏花','金币生产','#f6cd62',280,0,8.5,0,1,'产出金币','进入战斗后定期产出 1 金币。封场后停止产出。'],
 ['gold-magnet','吸金磁','金币支援','#ead162',340,0,3.5,4.6,.8,'拾取击败奖励','范围内的敌人被友军击败时拾取 1 金币，同一敌人只掉落一次。封场后停止拾取。'],
 ['imitater','模仿者','邻格复制','#d8d5c6',295,0,1.4,0,.94,'模仿邻格植物','准备后变成邻格植物，继承其技能、外观和基础面板，维持自己的星级。'],
];
const zombieRows=[
 ['bobsled-team','雪橇僵尸小队',510,26,.64,0,1.5,.92,'四人冲锋','四人推橇接近，沿真实冰道滑行。升星解锁漂移、接力、立体竞速和全场雪崩。'],
 ['balloon-zombie','气球僵尸',280,19,.50,0,1.5,1.05,'高空气压弹','空中越过地面陷阱，升星解锁弹性空袭、浮力逆转、飓风舰队与大气层崩解。'],
 ['digger-zombie','矿工僵尸',345,21,.43,0,1.55,.96,'破岩矿镐','先潜行绕到植物背后，再用矿镐、矿灯和掘进装置开采地下。磁力菇可夺走原始矿镐。'],
 ['pogo-zombie','跳跳僵尸',355,20,.50,0,1.65,1,'弹簧重踏','装备弹簧时可跳过低矮障碍。升星解锁分身、机械弹球和重力回弹。'],
 ['zombie-yeti','雪人僵尸',500,26,.43,0,1.5,1.12,'雪域巨兽','负伤后撤并觉醒雪兽蛮力，升星解锁冰岩、暴雪伏击、远古雪兽和雪神。'],
 ['bungee-zombie','蹦极僵尸',305,115,0,0,1,1,'苍穹劫盗','从上方抓取植物。升星解锁悬索网络、运输笼、机械抓钩军团与全场强制回收。'],
 ['ladder-zombie','扶梯僵尸',410,21,.40,70,1.6,1,'架梯越障','梯子能吸收正面伤害。梯子仍在且前方有空位时，可架梯越过一个障碍。'],
 ['catapult-zombie','投石车僵尸',600,38,.27,0,3.1,1.13,'投掷后排','用抛射物攻击本路前方距离最远的敌人。'],
 ['gargantuar','巨人僵尸',860,78,.29,0,2.7,1.18,'重砸前排','砸击近处目标，并伤害和眩晕落点周围的敌人。'],
 ['dr-zomboss','僵王博士及僵王机甲',1150,82,.23,0,4.7,1.32,'燃烧火球','向本路发射火球，对落点周围敌人造成伤害并灼烧。'],
];

function art(id,actions){
 const clips=Object.fromEntries(actions.map(action=>[action,`remaining-${id}-${action}`]));
 return {clip:clips.idle,clips,portrait:`character-catalog/remaining-previews/${id}.png`};
}
export const ALMANAC_PLANTS=Object.fromEntries(plantRows.map(([slug,name,role,css,hp,damage,interval,range,height,trait,description])=>{
 const id='classic-'+slug;
 return [id,{name,role,css,color:Number.parseInt(css.slice(1),16),hp,damage,interval,range,height,trait,description,
  ...art(id,['idle','attack','death'])}];
}));
export const ALMANAC_ZOMBIES=Object.fromEntries(zombieRows.map(([slug,name,hp,damage,speed,shield,interval,height,trait,description])=>{
 const id='classic-'+slug;
 return [id,{name,hp,damage,speed,shield,interval,height,trait,description,ability:['bobsled-team','balloon-zombie','digger-zombie','pogo-zombie','bungee-zombie'].includes(slug)?id:'almanac-zombie',
  ...art(id,['idle','walk','attack','death'])}];
}));
