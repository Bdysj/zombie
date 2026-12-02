import {EFFECTS} from './statuses.js';

export const PINK='female-cartoon-zombie',ARCADE='nes-zombie',LADDER='classic-ladder-zombie',
 CATAPULT='classic-catapult-zombie',GIANT='classic-gargantuar',MECH='classic-dr-zomboss';
export const ROSTER_VERDICT='rosterVerdict';
export const ROSTER_HOLD=.30;
export const CATAPULT_FINALE_RELEASES=[2.65,3.06,3.62,5.14];
export const CATAPULT_FINALE_LANDINGS=[3.19,3.89,4.49];
export const LADDER_FINALE_LANDINGS=[5.10,5.28,5.46];
export const MECH_FINALE_PINS=[2.65,3.19,3.70];
export const inRosterHold=(spec,age)=>age>=spec.hold&&age<spec.hold+ROSTER_HOLD;
const stun=seconds=>EFFECTS.stun(seconds);
const armor=(rate,seconds)=>EFFECTS.corrosion(seconds,{defenseReduction:rate});
const slow=(attackRate,seconds)=>EFFECTS.attackSlow(seconds,{attackRate});
const hit=(at,ratio,cue,statuses=[],options={})=>({at,ratio,cue,statuses,...options});
const rank=(name,duration,cooldown,rows,reach,hits,brief,options={})=>
 ({name,duration,cooldown,rows,reach,hits,brief,...options});
const finale=(name,duration,cooldown,rows,reach,verdict,phases,brief,shake,options={})=>
 rank(name,duration,cooldown,rows,reach,[],brief,{verdict,phases,shake,hold:phases.at(-2)[0]-ROSTER_HOLD,...options});

export const FINAL_ROSTER={
 [PINK]:[
  rank('桃刃双爪',.9,5,0,1,[hit(.29,.8,'clawUp'),hit(.57,1.2,'clawDown')],
   '左爪斜挑，转髋后右爪下劈同一目标',{single:true}),
  rank('回缎斩',1.8,9,0,4,[hit(.66,1.6,'ribbonOut'),hit(1.27,2.4,'ribbonIn',[EFFECTS.bind(1.5)])],
   '甩带绕过线轴，收腕沿来路回扫并束缚'),
  rank('交叉绊舞',2.7,15,1,3,[hit(.88,1.8,'ribbonLow'),hit(1.50,2.2,'ribbonHigh',[slow(.25,3)]),
    hit(2.20,3,'scissor',[stun(1)])],'四只线轴交叉牵引，低扫、斜挑后反手合剪',{dash:[.48,.82,1]}),
  rank('绯幕封场·飞梭齐剪',3.8,23,1,5,[hit(1.03,2,'shuttleLow'),hit(1.72,2,'shuttleRise'),
    hit(2.43,2,'shuttleHigh'),hit(3.32,6,'scissor',[armor(.35,4),stun(1.5)])],'六把飞梭按三种高度交错，双刃从两侧合剪',
   {phases:[[0,'布阵'],[.7,'飞梭穿行'],[2.7,'双刃合剪']]}),
  finale('绯色绝裁·天幕剪庭',6.1,48,1,5,5.2,[[0,'落梭开卷'],[1,'三层织庭'],[2.7,'剪轮倾落'],[4.6,'绝裁'],[5.4,'收梭']],
   '从近地丝线编到半透明幕布，巨型银色剪轮闭合后统一剪落',.12)
 ],
 [ARCADE]:[
  rank('逐帧双击',.8,4.5,0,1,[hit(.22,.75,'jab'),hit(.56,1.25,'hook')],
   '第一拳快出，第二拳停一拍后重击同一目标',{single:true}),
  rank('残帧追打',1.7,8,0,3,[hit(.51,1.6,'jab'),hit(.74,.8,'recordCyan'),hit(1.00,.8,'recordPink'),hit(1.28,.8,'recordGold')],
   '突进急停，在起点、中点和终点依次回放挥击',{dash:[.14,.47,2],buff:[EFFECTS.moveHaste(3,{moveRate:.25})]}),
  rank('三声道故障',2.6,14,1,4,[hit(.64,1.2,'recordCyan'),hit(1.04,1.2,'recordPink'),hit(1.46,1.6,'recordGold'),
    hit(2.04,3,'frameJoin',[slow(.30,3)])],'青、品红、琥珀轨迹错开扫过三行，随后对齐'),
  rank('双人机台·回放围击',3.6,22,1,5,[hit(.94,1.4,'recordCyan'),hit(1.20,1.4,'recordGold'),
    hit(1.47,1.4,'recordPink'),hit(1.78,1.4,'recordPink'),hit(2.12,1.4,'recordGold'),hit(2.45,1.4,'recordCyan'),
    hit(3.06,3.6,'frameJoin',[stun(1.5),EFFECTS.blind(3,{missChance:.35})])],'正序与倒序回放各打三段，最后两侧精灵与本体同时砸拳',
   {phases:[[0,'记录'],[.8,'交错回放'],[2.7,'追打结算']]}),
  finale('街机溢出·最后一帧',6,50,1,5,5.1,[[0,'选色'],[1,'双屏错位'],[2.6,'最后一轮'],[4.5,'清屏卷轴'],[5.4,'恢复']],
   '赤色和青色卷轴由不同高度推进，最后一帧对齐时锁定目标散成精灵图块',.085,{centerFull:true})
 ],
 [LADDER]:[
  rank('架梯横拍',1,6,0,1,[hit(.55,2,'ladderSweep',[stun(.75)])],
   '梯脚点地为支点，梯顶横拍最近植物后扛回肩上',{single:true}),
  rank('斜架突穿',1.8,10,0,2,[hit(.40,1.2,'setLadder'),hit(1.35,2.8,'ladderBack',[stun(1.5)])],
   '落梯后越到目标身后转身抽梯。不可越障或无空位时弹回再抽梯',{single:true,vault:[.48,1.19]}),
  rank('折梯围栏',3,16,1,4,[hit(.83,1.75,'railLow'),hit(1.57,1.75,'railHigh'),hit(2.40,3.5,'bridgeDrop',[EFFECTS.bind(2)])],
   '三组折梯从相邻行伸开，两次扫击后侧翻并给友军加速',{ally:EFFECTS.moveHaste(4,{moveRate:.25})}),
  rank('钢梯推进·悬臂突围',3.9,24,1,5,[hit(1.20,3.5,'railLow'),hit(2.13,3.5,'railHigh'),
    hit(3.34,5,'bridgeDrop',[armor(.5,4),stun(2)])],'打桩后两侧梯桥交替摆下，最后落下中央压梁',
   {phases:[[0,'打桩'],[.8,'双摆推进'],[2.6,'中梁压落']]}),
  finale('万梯合围·坠桥封城',6.7,55,2,6,5.6,[[0,'标定桥墩'],[1,'悬臂架桥'],[2.7,'卸载准备'],[4.8,'坠桥封城'],[5.8,'折桥回肩']],
   '近、中、远三跨逐个扣合，桥脚触地后桥面由近到远压下',.19)
 ],
 [CATAPULT]:[
  rank('后排定抛',1.35,6,0,Infinity,[hit(.99,2,'stoneHigh',[],{arc:[.36,2.4],splash:.8})],
   '高抛越过前排，直击最远敌人格，溅射覆盖四邻格',{farthest:true}),
  rank('双弧校射',2.1,10,0,Infinity,[hit(.80,1.4,'stoneLow',[],{arc:[.28,1.1]}),
    hit(1.78,2.6,'stoneHigh',[stun(1)],{arc:[.95,3.15]})],'低弧先校射、高弧随后重击，同一落点覆盖四邻格',{farthest:true}),
  rank('跳弹破阵',3.2,16,1,Infinity,[hit(1.06,3,'stoneHigh',[armor(.3,4)],{arc:[.38,2.75]}),
    hit(1.72,2,'stoneBounce',[],{arc:[1.06,1.05],bounce:1}),
    hit(2.49,2,'stoneBounce',[stun(1.25)],{arc:[1.72,1.3],bounce:2})],
   '首弹砸向本行后排，折回一格后再弹向相邻行',{farthest:true}),
  rank('三臂围城·岩雨轮射',4.3,26,1,Infinity,[hit(1.37,3,'stoneLow',[],{arc:[.84,1.24],coverage:true}),
    hit(1.97,3,'stoneHigh',[],{arc:[.98,3.10],coverage:true}),
    hit(2.66,2,'stoneSplit',[],{arc:[1.45,3.75],coverage:true}),
    hit(3.77,4,'chiefStone',[stun(2),armor(.4,4)],{arc:[2.97,2.5],coverage:true})],
   '左右托篮先后校射并裂岩覆盖，主配重反抛终弹',
   {phases:[[0,'展开'],[.8,'覆盖射击'],[2.9,'配重反抛']]}),
  finale('万石落城·三层天坠',7,60,0,Infinity,6,[[0,'炮位锚定'],[1,'攻城阵升起'],[2.5,'三波凿点'],[4.8,'终弹贯城'],[6.2,'退炮']],
   '低、中、高三波逐批着地凿出中心落点，终弹贯入后震波清场',.235,{all:true,hold:4.8,impact:5.72})
 ],
 [GIANT]:[
  rank('沉肩砸击',1.2,6,0,1.5,[hit(.66,2,'hammer',[stun(.75)],{splash:.8})],
   '沉肩抬起重物，下砸最近敌人并震到两侧同列'),
  rank('开路抡扫',2.1,10,1,3,[hit(.78,1.6,'hammerLow'),hit(1.57,2.4,'hammerHigh',[slow(.25,3)])],
   '以不同脚为支点完成低位拖扫和高位反抡'),
  rank('双踏震脊',3,16,1,4,[hit(.77,2,'stompLeft'),hit(1.43,2,'stompRight'),hit(2.35,3,'hammer',[stun(1.5)])],
   '左右脚先后震开地脊，双手握重物砸中交点',{guard:.35}),
  rank('移山崩阵·巨脊冲城',4.2,25,1,5,[hit(1.45,3.5,'rockNear'),hit(2.29,3.5,'rockFar'),
    hit(3.55,5,'hammer',[stun(2),armor(.5,4)])],'撬起地层，带岩最多冲两格，用双脚站稳后的重砸收尾',
   {dash:[.9,2.5,2],phases:[[0,'起石'],[.9,'带岩推进'],[2.6,'撬峰砸落']]}),
  finale('擎地之怒·断层合葬',7.1,58,1,Infinity,5.9,[[0,'落脚定势'],[1,'断层抬升'],[2.9,'双手托举'],[4.8,'断层合压'],[6.1,'放下重物']],
   '先抬近侧断层再抬远侧，重物砸实后推进三行震波',.27,{centerFull:true,impact:5.27})
 ],
 [MECH]:[
  rank('炉芯火球',1.35,6,0,Infinity,[hit(1.13,1.7,'fireOrb',[],{arc:[.45,.45],burn:[3,.1],direct:true})],
   '打开炉盖，火球直射第一个敌人，命中后灼烧',{single:true}),
  rank('冷热对炮',2.3,11,1,Infinity,[hit(1.00,1.4,'iceRound',[EFFECTS.freeze(.75)],{arc:[.35,1.3],column:true}),
    hit(1.83,2.2,'fireOrb',[],{arc:[1.01,1.85],burn:[4,.1],column:true})],'先开冷却炮，再向同一列投热弹'),
  rank('液压镇场',3.3,17,1,4,[hit(.88,1.8,'pistonLeft'),hit(1.62,1.8,'pistonRight'),
    hit(2.74,3.4,'steamBurst',[stun(1.5),armor(.35,4)])],'两侧支脚承重，左右机械臂依次击打后发射胸炮'),
  rank('攻城模式·双炉歼击',4.5,28,2,Infinity,[hit(1.56,3,'coldSpray',[EFFECTS.freeze(1)]),
    hit(2.52,3,'hotSpray'),hit(3.87,6,'steamBurst',[stun(2),armor(.5,5)])],'冷流低扫、火流高抛，经胸口炮架合成贯射',
   {phases:[[0,'换装'],[1,'交叉轰击'],[3.1,'反应贯射']]}),
  finale('终局机甲·双炉地桩歼灭',8,70,0,Infinity,6.6,
   [[0,'驾驶舱接管'],[1,'重装展开'],[2.5,'预埋地桩'],[4.2,'双炉并联'],[5.8,'地网引爆'],[6.9,'泄压复位']],
   '冷热炉流经独立管路，双臂同时压下主桩，地网逐行亮起后清场',.245,{all:true,impact:6.05})
 ]
};

export function finalRosterInfo(kind,star){
 const s=FINAL_ROSTER[kind][star-1];
 const range=s.all?'全场':s.centerFull?
  (kind===ARCADE?'本行完整行道及相邻行前方 5 格':'本行及相邻两行完整行道'):
  `${s.rows?`本行及上下各 ${s.rows} 行`:'本行'}${Number.isFinite(s.reach)?`前方 ${s.reach} 格`:'前方完整行道'}`;
 const power=s.verdict?`第 ${s.verdict} 秒统一处决锁定目标`:`单体最高 ${[200,400,700,1200][star-1]}% 基础攻击力`;
 return {name:s.name,timing:`演出 ${s.duration} 秒 · 结束后冷却 ${s.cooldown} 秒`,steps:[s.brief,range,power]};
}
