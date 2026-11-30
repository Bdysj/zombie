const plantRows=[
 ['coffee-bean','咖啡豆','classic-plants','', '#b4815e',240,0,1,1.56,.60,1,'唤醒支援','解除邻格友军的普通眩晕或冰冻，随后消耗。'],
 ['squash','窝瓜','classic-plants','', '#9ab755',310,145,1,1.56,.95,.45,'跳跃压击','跳向近处同路敌人所在格，压击该格后退场。'],
 ['cherry-bomb','樱桃炸弹','reanim-previews','reanim-', '#ee5555',270,125,1,1.6,.85,.47,'九格引爆','敌人靠近时蓄爆，炸伤周围九格的敌人。'],
 ['jalapeno','火爆辣椒','reanim-previews','reanim-', '#df653b',280,105,1,20,.85,1.08,'整路火墙','点燃所在行道，伤害并灼烧行道内的敌人。'],
 ['tangle-kelp','缠绕水草','reanim-previews','reanim-', '#58b987',285,120,1,1.03,.68,.42,'缠绕拖拽','拖住近身地面敌人，伤害并短暂束缚目标。'],
 ['grave-buster','墓碑吞噬者','particle-previews','particle-', '#a6ae70',375,0,1,0,.80,4.2,'清理坑洞','吞噬邻格的一处普通坑洞，使该格恢复部署。'],
 ['hypno-shroom','魅惑菇','particle-previews','particle-', '#d29fdb',270,0,1,.83,.78,.7,'近身魅惑','使靠近的同路僵尸临时倒戈 5 秒，随后消耗。'],
 ['ice-shroom','寒冰菇','particle-previews','particle-', '#80d8fd',280,16,1,20,.78,.20,'全场冻结','冻结全场敌人 2.5 秒，并造成少量冰伤。'],
];

const zombieRows=[
 ['backup-dancer','伴舞僵尸','classic-zombies','',300,14,.53,0,.78,'节拍重击','从踏步挥拳和扫腿，升阶至三行舞台、六个镜像与终极返场。'],
 ['dancing-zombie','舞王僵尸','classic-zombies','',365,20,.40,0,1.2,'亡灵召集','召集四个护卫，升星后可指挥强化、迪斯科压制、复活与举办演唱会。'],
 ['dolphin-rider','海豚骑士僵尸','classic-zombies','',340,22,.55,0,1.2,'海豚飞跃','骑乘时使用飞跃、浪刃、潜袭、潮汐或水龙卷，下马后步行啃咬。'],
 ['snorkel','潜水僵尸','classic-zombies','',300,20,.43,0,1.2,'破水突袭','潜行、释放窒息水泡、分出诱饵、压缩水球或展开三行深海领域。'],
 ['jack-in-the-box','玩偶匣僵尸','classic-zombies','',295,103,.56,0,1,'惊喜自爆','由近身开匣、自爆、弹簧拳和反射弹幕进阶到末日马戏团。'],
 ['flag-zombie','旗帜僵尸','reanim-previews','reanim-',345,20,.48,0,1,'先锋号令','通过战吼、冲锋、战旗领域与亡灵军阵指挥友军。','reanim-shared-zombie-death'],
 ['conehead','路障僵尸','reanim-previews','reanim-',340,20,.40,85,1,'路障头槌','以路障发动头槌、弹跳、警戒封锁和钻击。护甲脱落后可使用能量路障。','reanim-shared-zombie-death'],
 ['buckethead','铁桶僵尸','reanim-previews','reanim-',390,20,.32,155,1,'钢铁头槌','操纵铁屑、液态钢铁和熔铁巨龙，五星组装机械神像并引发双极对撞。','reanim-shared-zombie-death'],
 ['ducky-tube','普通鸭子救生圈僵尸','classic-zombies','',315,19,.49,0,.90,'弹力撞击','以鸭圈弹射、橡胶鸭和水压气泡进攻。五星的悬浮水上乐园会化为两面迎头碰撞的巨浪。'],
 ['cone-ducky','路障救生圈僵尸','reanim-previews','reanim-',350,20,.44,80,1,'浮力头槌','弹射浮标并组织水上施工机械，五星冲开高压水坝。','reanim-shared-zombie-waterdeath'],
 ['bucket-ducky','铁桶救生圈僵尸','reanim-previews','reanim-',385,21,.38,145,1,'钢铁浮撞','挥动磁力水刃和深海铁锚，五星将幽灵战舰垂直撞入水面。','reanim-shared-zombie-waterdeath'],
];

function visuals(slug,folder,prefix,actions,death){
 const id='classic-'+slug;
 const clips=Object.fromEntries(actions.map(action=>[action,prefix+id+'-'+action]));
 if(death)clips.death=death;
 return {id,clips,portrait:`character-catalog/${folder}/${id}.png`};
}
export const RESERVE_PLANTS=Object.fromEntries(plantRows.map(row=>{
 const [slug,name,folder,prefix,css,hp,damage,interval,range,height,windup,trait,description]=row;
 const {id,clips,portrait}=visuals(slug,folder,prefix,['idle','attack','death']);
 if(slug==='hypno-shroom'){
  clips.attack='battle-classic-hypno-shroom-attack';
  clips.death='battle-classic-hypno-shroom-death';
 }
 return [id,{name,css,role:trait,color:Number.parseInt(css.slice(1),16),hp,damage,interval,range,height,windup,
  trait,description,clip:clips.idle,clips,portrait}];
}));
export const RESERVE_ZOMBIES=Object.fromEntries(zombieRows.map(row=>{
 const [slug,name,folder,prefix,hp,damage,speed,shield,interval,trait,description,death]=row;
 const extras=slug==='dolphin-rider'?['mount-walk','mount-swim','mount-lift','mount-land']:
  slug==='dancing-zombie'?['moonwalk','show-dance','summon']:[];
 const {id,clips,portrait}=visuals(slug,folder,prefix,['idle','walk','attack','death',...extras],death);
 return [id,{name,hp,damage,speed,shield,interval,trait,description,clips,portrait}];
}));
