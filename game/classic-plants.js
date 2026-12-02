// Ordered in the same batches used to integrate the cards into the match.
const batches = [
  [
    ['repeater','双发射手','连射','#8bd24a',310,13,1.7,20,85,'两连射','同路连续发射两颗豌豆。',{shots:2,pea:true}],
    ['gatling-pea','机枪豌豆','连射','#82ab62',330,10,1.5,20,86,'零秒领域','四连射，升星后可贯穿多个敌人、环射或悬停时空能量弹。',{shots:4,pea:true}],
    ['threepeater','三线射手','多路输出','#76ba49',330,14,1.9,20,89,'三路齐射','向本路及棋盘内的相邻两路各发射一颗豌豆。',{sideLanes:true,pea:true}],
    ['split-pea','裂荚射手','双向输出','#9dd957',310,15,1.75,20,79,'双向射击','前方发射一颗豌豆，后方有敌人时向后连射两颗。',{rearShots:2,pea:true}],
    ['cactus','仙人掌','穿透出血','#72a448',350,21,1.65,20,82,'穿刺尖针','尖针穿透多个敌人并造成出血。高星巨刺会追踪折返，五星针雨在命中后引发急速失血。',{}],
    ['puff-shroom','小喷菇','短程输出','#b990d8',235,16,1.35,3.05,48,'短程孢子','向前方两格内的同路敌人喷射孢子。',{}],
    ['sea-shroom','海蘑菇','短程减速','#5fc5ae',260,13,1.65,3.05,63,'潮湿孢子','向前方两格内喷射孢子，命中后短暂减速。',{slow:1.4}],
    ['scaredy-shroom','胆小菇','远程输出','#be88d1',240,20,1.75,20,73,'远程孢子','远距离普攻，近身缩藏。升星解锁反刺、夜哨和警戒网，五星在第 5.4 秒收束哨光。',{hideAt:1.56}],
    ['starfruit','杨桃','多向输出','#f5d958',310,16,2.1,0,77,'五向星弹','向后方、上下方与前方两侧发射五枚星弹。',{action:'star'}],
  ],
  [
    ['chomper','大嘴花','近身爆发','#b26cd8',390,145,5,1.56,88,'近身啃咬','重咬同路的一名近身敌人，咬完需要短暂恢复。',{action:'area',forward:true,limit:1}],
    ['gloom-shroom','忧郁菇','近身范围','#a669bd',360,32,1.85,1.56,67,'环形喷雾','喷雾伤害自身周围一格内的敌人。',{action:'area',rows:1}],
    ['spikeweed','地刺','地面陷阱','#bc954c',430,23,1.1,.68,39,'地刺顶击','持续伤害经过本格的地面敌人。',{action:'area',ground:true}],
    ['spikerock','地刺王','抗碾压地刺','#b3b0b8',720,31,1.15,.68,53,'反碾压尖刺','伤害本格地面敌人，对冰车伤害翻倍，受到的冰车碾压伤害减半。',{action:'area',ground:true,vehicleCounter:true}],
    ['garlic','大蒜','换路干扰','#e7d9a3',540,0,2.2,0,64,'辛辣驱逐','出场喷发气味，驱赶附近地面僵尸。升星解锁蒜瓣发酵、气味传染和全场嗅觉处决。',{action:'deploy'}],
    ['tallnut','高坚果','前排坦克','#c89d5c',1550,18,0,0,94,'磐石震踏','以岩层、城墙和重力防守，平时格挡 20% 的直接伤害。',{action:'react',brace:.2}],
    ['pumpkin','南瓜头','护盾支援','#f4a33f',850,0,6,0,67,'南瓜反震','与同格植物共存，代它承受伤害。升星后扩大护盾范围，并将吸收的攻击转化为反击。',{action:'attach'}],
    ['blover','三叶草','一次性驱赶','#9cd65a',250,0,1,4.52,77,'吹风驱赶','将本路与相邻路前方的敌人向后吹，吹风后自行退场。',{action:'wind'}],
  ],
  [
    ['sunflower','向日葵','金币生产','#ffd35d',280,0,8,0,84,'阳光产出','定期产出 1 金币。升星解锁折光、治疗和追日镜田。',{action:'sun',amount:1}],
    ['twin-sunflower','双子向日葵','金币生产','#ffdb61',350,0,10,0,88,'双倍阳光','定期产出 2 金币。双光轨交叉攻击，为友军提供护盾。',{action:'sun',amount:2}],
    ['sun-shroom','阳光菇','成长产金','#eeb449',245,0,10,0,51,'成长阳光','每次产出 1 金币，满 24 秒后每次产出 2 金币。高星菌丝额外强化友军普攻。',{action:'sun',amount:1,growAfter:24}],
    ['lily-pad','睡莲','治疗支援','#81cd49',380,0,5,0,43,'邻格滋养','定期为相邻受伤最重的一株友方植物恢复生命。',{action:'heal',amount:45}],
    ['flower-pot','花盆','底座培育','#d88742',420,0,5,0,49,'肥沃土壤','独立底座，提高承载主体生命上限，主动治疗、护盾与缩短技能冷却。',{action:'support'}],
    ['plantern','路灯花','辅助照明','#f5d476',350,0,3.5,0,81,'暖光庇护','位于主体侧后方，破隐并为友军提供光能强化。',{action:'support'}],
    ['torchwood','火炬树桩','弹道增伤','#ffad51',490,0,0,0,91,'火焰豌豆','点燃经过的同阵营普通豌豆，使伤害提高 50%。一颗豌豆只点燃一次。',{action:'torch'}],
  ],
];

export const CLASSIC_PLANTS = Object.fromEntries(batches.flat().map(
  ([slug,name,role,css,hp,damage,interval,range,height,trait,description,behavior])=>{
    const id='classic-'+slug;
    return [id,{name,role,css,color:Number.parseInt(css.slice(1),16),hp,damage,interval,range,
      clip:`completed-${id}-idle`,portrait:`character-catalog/completed-previews/${id}.png`,
      trait,description,atlasHeight:height,behavior:{action:'bolt',...behavior}}];
  }));

export const COMPLETED_PLANT_HEIGHTS={pea:87,frost:85,bloom:70,nut:77,
  ...Object.fromEntries(Object.entries(CLASSIC_PLANTS).map(([id,plant])=>[id,plant.atlasHeight]))};

export const FLAME_PEA_COLOR=0xffa348;
