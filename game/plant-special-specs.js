import {EFFECTS} from './statuses.js';
import {LILY_PAD as LILY} from './plant-layers.js';
export {LILY};

export const TORCH='classic-torchwood',COFFEE='classic-coffee-bean',MAGNET='classic-magnet-shroom',
  UMBRELLA='classic-umbrella-leaf',IMITATER='classic-imitater',BLOVER='classic-blover',SQUASH='classic-squash',
  CHERRY='classic-cherry-bomb',PEPPER='classic-jalapeno',KELP='classic-tangle-kelp',
  GRAVE='classic-grave-buster',HYPNO='classic-hypno-shroom',ICE='classic-ice-shroom';
export const SPECIAL_VERDICT='specialPlantVerdict';
const caps=[2,4,7,12,20],cooldowns=[5,9,15,25,60];
const box=(rows,cols)=>({rows,cols});
const forward=(rows,cols)=>({rows,cols,forward:true});
const around=radius=>({radius});
const whole=box(Infinity,Infinity),three=box(1,Infinity),square=box(1,1),wide=box(1,2);
const stun=duration=>EFFECTS.stun(duration);
const bind=duration=>EFFECTS.bind(duration);
const spoil=(rate,time)=>EFFECTS.corrosion(time,{defenseReduction:rate});
const slow=(rate,time)=>EFFECTS.slow(time,{speedFactor:1-rate});
const freeze=(duration,then)=>EFFECTS.freeze(duration,{then});
const beat=(at,ratio,options)=>({at,ratio,...options});
const beats=(times,ratios,tail={})=>times.map((at,i)=>beat(at,ratios[i],i===times.length-1?tail:undefined));
const high=(ratio,last,options,times=[.98,1.46,1.94,2.32,3.86])=>beats(times,[ratio,ratio,ratio,ratio,last],options);

function plant(base,theme,palette,once,names,times,ranges,hits,finale){
  const [hold,verdict,edges,phases]=finale;
  const stars=names.map((name,i)=>({name,duration:times[i],cooldown:cooldowns[i],cap:caps[i],
    range:ranges[i]??whole,hits:hits[i]??[],
    ...(i===4?{hold,resume:hold+.3,verdict,edges,phases}:{})}));
  return {base,theme,palette,once,stars};
}

export const SPECIAL_SPECS={
  [LILY]:plant(18,'water',[0x59b95b,0x6addde,0xddffdc],false,
    ['涟漪滋养','双荷护流','莲径回流','长泽浮桥','万叶浮泽·莲海同潮'],[1,2,3.1,4.5,7],
    [around(1.5),square,wide,three],
    [[beat(.56,2)],[beat(.64,2),beat(1.29,2)],
      [beat(.67,2.4),beat(1.48,2.6,{pull:.55}),beat(2.52,2,{statuses:[bind(2)]})],
      beats([2.50,2.95,3.40,3.82],[2.4,2.4,2.4,4.8],{statuses:[slow(.5,4)]})],
    [5,5.8,[.8,2.2,3.8,5.3,6.1],['泽心起伏','层层成洲','分流与托举','合叶止流','同潮合拍','退潮']]),
  [TORCH]:plant(22,'ember',[0xc73c17,0xff9b28,0xffdc6e],false,
    ['炭芯领火','双膛回火','火道接力','熔炉连塔','原火神炉·万炬同燃'],[1,2,3,4.6,6.9],
    [forward(0,4),forward(0,5),forward(1,5),three],
    [[beat(.31,1.6,{shot:true,burn:.4})],[beat(.46,1.6,{shot:true}),beat(1.38,2,{burn:.4})],
      [...[.64,1.17,1.70].map(at=>beat(at,1.4,{statuses:[spoil(.25,3)]})),beat(2.49,2.8)],
      high(1.9,4.4,{statuses:[spoil(.4,4)]},[2.44,2.78,3.10,3.44,3.96])],
    [5,5.8,[.8,2.2,3.9,5.3,6.1],['火芯压入','守炉列阵','热流回送','封炉','同燃','余焰']]),
  [COFFEE]:plant(20,'steam',[0x996143,0xf4c597,0xffedd5],true,
    ['温豆唤醒','双醒蒸汽','醒神三脉','蒸汽唤醒站','黎明唤醒令·万息归明'],[1.2,2,3,4.5,6.8],
    [square,square,wide,three],
    [[beat(.63,2,{radius:1})],[beat(.62,2),beat(1.41,2)],beats([.60,1.12,1.66,2.48],[1.5,1.5,1.5,2.5]),
      high(1.65,5.4,{side:.5})],
    [5,5.7,[.8,2.2,3.8,5.3,6],['入炉','层叠气桥','晨流分送','止沸','黎明令','豆香散场']]),
  [MAGNET]:plant(22,'steel',[0x594d94,0x62c7ff,0xd4eaff],false,
    ['拔铁回击','反极双投','钢屑拘束环','逆极磁轨','万铁反极·磁狱坍合'],[1.1,2,3,4.6,7],
    [around(3),around(4),wide,three],
    [[beat(.70,2)],[beat(.62,1.6),beat(1.43,2.4,{statuses:[spoil(.2,3)]})],
      beats([.65,1.16,1.71,2.49],[1.5,1.5,1.5,2.5],{statuses:[bind(2.5)]}),
      high(1.8,4.8,{statuses:[spoil(.45,4),stun(2)]})],
    [5.1,5.9,[.9,2.4,4,5.4,6.2],['磁核翻面','环极成形','磁铁折返','瞬时失磁','万铁反极','卸载']]),
  [UMBRELLA]:plant(20,'canopy',[0x397744,0x83dc8c,0xecffd0],false,
    ['撑叶反弹','双层斜伞','弧面回送','青穹护列','天伞倒悬·万矢回天'],[1,2,3,4.6,6.9],
    [around(3),around(4),forward(1,5),three],
    [[beat(.62,2)],[beat(.65,1.6),beat(1.39,2.4)],
      beats([.67,1.18,1.69,2.51],[1.4,1.4,1.4,2.8]),
      high(1.7,5.2,{statuses:[stun(2)]})],
    [5,5.8,[.8,2.3,3.9,5.3,6.1],['伞骨压弯','穹叶连成','弹幕倒流','悬伞','万矢回天','收伞']]),
  [IMITATER]:plant(22,'mirror',[0x707e8e,0xbaceda,0xfff9e6],false,
    ['邻格单印','双形串演','三谱复写','镜植交响','万象同台·原型收束'],[1.2,2,3,4.6,6.8],
    [forward(0,3),square,wide,three],
    [[beat(.60,2,{shot:true})],[beat(.66,1.7),beat(1.39,2.3)],
      beats([.67,1.19,1.72,2.51],[1.5,1.5,1.5,2.5],{statuses:[slow(.35,3)]}),
      high(1.8,4.8,{statuses:[spoil(.35,4),stun(1.5)]},[2.44,2.78,3.10,3.44,3.96])],
    [5,5.8,[.8,2.2,3.9,5.3,6],['白幕取样','动作浮台','分镜套合','原型归位','同台定格','落幕']]),
  [BLOVER]:plant(22,'wind',[0x56a948,0xa7eba3,0xf6ffd8],true,
    ['三叶起风','斜风剪阵','回压龙卷','折风墙·反压通廊','天风倒卷·万叶离垣'],[1,2,3,4.6,6.9],
    [forward(0,4),forward(1,4),forward(1,5),three],
    [[beat(.56,2,{push:.5,ground:1})],[beat(.65,2),beat(1.36,2,{push:.75,ground:1.5})],
      [beat(.68,2.6,{push:.25}),beat(1.33,2.2,{push:.25}),beat(2.35,2.2,{statuses:[stun(1.5)]})],
      [...[.99,1.42,1.85,2.28].map(at=>beat(at,1.8,{push:.25})),beat(3.86,4.8,{push:.25,statuses:[stun(2)]})]],
    [5.1,5.8,[.8,2.3,3.9,5.4,6.1],['低空抽风','三面风壁','回风托举','背风静止','倒卷','风落']]),
  [SQUASH]:plant(50,'quake',[0x7a9341,0xd5c471,0xffedbd],true,
    ['沉肩压顶','双弹重压','三落踏痕','瓜影重锤阵','天瓜重坠·万影同压'],[1.1,2,3,4.5,6.9],
    [forward(0,2),forward(0,3),forward(1,4),forward(1,5)],
    [[beat(.72,2,{radius:1,statuses:[stun(.5)]})],
      [beat(.69,1.6,{radius:1.25}),beat(1.43,2.4,{radius:1.25,statuses:[stun(1)]})],
      [beat(.64,1.8,{push:.5}),beat(1.16,1.8),beat(1.70,1.8),beat(2.52,1.6,{statuses:[slow(.35,3)]})],
      high(1.7,5.2,{statuses:[stun(2),spoil(.35,4)]})],
    [5,5.8,[.8,2.2,3.8,5.3,6.1],['沉重蓄势','逐层起跳','重落预演','高空剥离','万影同压','回弹散场']]),
  [CHERRY]:plant(50,'fruit',[0xc22443,0xff5b6e,0xffceb2],true,
    ['双果同响','串响裂果','核雨分裂','绛红果仓·交错殉爆','绛果天裂·双核殉爆'],[1,1.8,3,4.6,7],
    [square,around(2),wide,three],
    [[beat(.64,2,{statuses:[stun(.5)]})],
      [beat(.55,1.6,{groundOnly:true}),beat(1.24,2.4,{statuses:[spoil(.2,3)]})],
      beats([.69,1.14,1.62,2.48],[1.4,1.4,1.4,2.8],{statuses:[stun(1.5)]}),
      high(1.65,5.4,{statuses:[spoil(.4,4),stun(2)]})],
    [5,5.8,[.8,2.3,3.9,5.3,6.1],['绷梗','双果悬空','外层爆裂','琼浆内压','同果殉爆','果屑散场']]),
  [PEPPER]:plant(46,'blaze',[0x9d1715,0xf04a22,0xffc57a],true,
    ['一线赤火','反火回烧','三岔燃脉','赤渠熔潮','赤昼封界·地脉同焚'],[1.2,2,3,4.6,6.9],
    [box(0,Infinity),box(0,Infinity),three,three],
    [[beat(.57,1.5,{burn:.5})],[beat(.59,1.8),beat(1.38,1.8,{burn:.4,push:.5})],
      beats([.65,1.16,1.68,2.44],[1.6,1.6,1.6,2.2],{statuses:[spoil(.3,4)]}),
      high(1.8,3.6,{burn:1.2,statuses:[slow(.45,4),spoil(.4,4)]})],
    [5,5.8,[.8,2.2,3.9,5.3,6.1],['炭红蓄燃','潜火铺场','火壁对进','暗燃聚压','地脉同焚','炉灰退散']]),
  [KELP]:plant(42,'vine',[0x116c65,0x48c5a0,0x8be8eb],true,
    ['单蔓拖拽','双索拽浪','沉蔓浮结','暗涌潮索·水下缚阵','深蔓结界·万结同沉'],[1,2,3,4.6,7],
    [forward(0,1.5),forward(1,2),wide,three],
    [[beat(.57,2,{pull:.30,statuses:[bind(2)]})],[beat(.61,1.6),beat(1.37,2.4,{pull:.75,statuses:[bind(2)]})],
      [...[.67,1.17,1.69].map(at=>beat(at,1.4,{pull:.15})),beat(2.47,2.8,{pull:.45,statuses:[bind(3)]})],
      [...[.99,1.43,1.87,2.31].map(at=>beat(at,1.7,{pull:.375})),beat(3.86,5.2,{statuses:[bind(3),spoil(.35,4)]})]],
    [5.1,5.9,[.8,2.3,4,5.4,6.2],['伏流','蔓索生长','拔索缠结','压水定结','万结同沉','水面复平']]),
  [GRAVE]:plant(28,'stone',[0x644c43,0xa67c6c,0xe8bc98],true,
    ['嚼石开路','双口碎碑','石屑回填','地葬石磨·三路翻土','吞碑归土·万层归原'],[1.4,2,3,4.6,7],
    [around(2),square,wide,three],
    [[beat(.83,2)],[beat(.66,1.5),beat(1.42,2.5,{statuses:[slow(.3,3)]})],
      beats([.74,1.40,2.51],[2.3,2.3,2.4],{statuses:[bind(2)]}),
      high(1.85,4.6,{statuses:[spoil(.4,4),stun(2)]})],
    [5.1,5.9,[.8,2.3,3.9,5.4,6.2],['咬住地脉','石层分离','循环碎石','合层蓄压','归土','土面归平']]),
  [HYPNO]:plant(20,'dream',[0x572789,0xc076ed,0xffb8df],true,
    ['近身转念','双蝶迷向','错位幻廊','绮梦回廊·反向舞台','众梦倒映·镜幕终眠'],[1.2,2,3,4.6,6.9],
    [box(0,1),square,wide,three],
    [[beat(.42,1,{radius:2}),beat(.91,1,{radius:2})],[beat(.65,2),beat(1.43,2)],
      beats([.68,1.19,1.70,2.50],[1.4,1.4,1.4,2.8],{statuses:[EFFECTS.blind(3)]}),
      high(1.8,4.8,{statuses:[EFFECTS.blind(4),stun(1.5)]},[2.45,2.81,3.17,3.53,3.96])],
    [5,5.8,[.8,2.3,3.9,5.3,6.1],['黄昏入梦','镜廊展开','倒影接管','梦幕闭合','终眠','醒幕']]),
  [ICE]:plant(26,'frost',[0x3e9fce,0x91e9ff,0xf1fdff],true,
    ['霜息初降','双潮凝冻','链霜回传','冻雾时轮','极夜霜钟·万物止息'],[1,2,3,4.6,7.1],
    [around(3),three,box(2,Infinity),whole],
    [[beat(.57,2,{statuses:[freeze(1)]})],
      [beat(.64,2),beat(1.41,2,{statuses:[freeze(1.5)]})],
      beats([.68,1.16,1.69,2.51],[1.5,1.5,1.5,2.5],{statuses:[freeze(2,slow(.3,3))]}),
      high(1.75,5,{statuses:[freeze(3,slow(.5,4))]})],
    [5.1,5.9,[.8,2.3,3.9,5.4,6.2],['温度下坠','霜钟成形','逐层冻结','霜钟停摆','万物止息','极夜退霜']])
};

export const SPECIAL_PLANTS=Object.keys(SPECIAL_SPECS);
export const specialRank=(kind,star)=>SPECIAL_SPECS[kind]?.stars[star-1];
export const umbrellaRange=star=>[square,square,wide,three,whole][star-1];
export const umbrellaLimit=star=>[1,2,3,8,16][star-1];
const meleeForms=new Set(['glassjaw-flower','classic-chomper','snapping-vine','woodland-mushroom','umber-mushroom']);
export const borrowedMelee=kind=>meleeForms.has(kind);

function rangeLabel(r){
  if(r.radius)return '半径 '+r.radius+' 格';
  if(!Number.isFinite(r.rows))return '全场';
  const lane=r.rows?'本行及上下各 '+r.rows+' 行':'本行';
  if(!Number.isFinite(r.cols))return lane+'完整行道';
  return lane+(r.forward?'前方 '+r.cols+' 格':'前后各 '+r.cols+' 格');
}

export function specialInfo(kind,star){
  const p=SPECIAL_SPECS[kind],s=p.stars[star-1];
  const extra={
    [LILY]:['滋养同格或相邻主体','为周围友军提供水膜','回流牵引并治疗','浮桥连浪与护盾','全场治疗 25%，护盾 45%，持续 8 秒'],
    [TORCH]:['直击及两次灼烧','友方豌豆可接力灼烧','友方豌豆可提前点燃一拍','交错炉道与腐蚀','每株友方射手的首颗合格豌豆伤害为 1.75 倍'],
    [COFFEE]:['优先解除剩余时间最长的普通控制','最多唤醒两株友军','净化并提升攻速 20%','净化并提升攻速 35%','两次净化，终结后攻速提升 50%'],
    [MAGNET]:['拆除一件可移除金属装备','最多拆除两件','最多拆除三件','最多拆除四件','以磁片代理表现拆解，终结前保留装备'],
    [IMITATER]:['采样最近友方主体','采样最多两种姿态','采样最多三种姿态','镜框回放，可借用弹道或近战轮廓','采样全场最多六种动作，维持自身身份'],
    [ICE]:['冰冻 1 秒','冰冻 1.5 秒','冰冻 2 秒，解冻后减速','冰冻 3 秒，解冻后减速','终结后六秒内，新入场僵尸减速']
  }[kind]?.[star-1];
  return {name:s.name,timing:'演出 '+s.duration+' 秒 · 结束后冷却 '+s.cooldown+' 秒',
    steps:[rangeLabel(s.range),star===5?'第 '+s.verdict+' 秒统一处决起手锁定的敌人。':'单体伤害上限 '+s.cap*100+'% B。',
      ...(kind===UMBRELLA?['最多反弹 '+umbrellaLimit(star)+' 发抛射物。']:extra?[extra+'。']:[])],
    note:p.once?'一次性卡牌，演出后退场，同队同名共享冷却。':'一星技能基础攻击力 '+p.base+'，随星级成长。'};
}

export function specialPhase(c,age){
  const s=specialRank(c.kind,c.star);
  if(c.star!==5)return s.name;
  if(age>=s.hold&&age<s.resume)return '终结前 · 停顿';
  const i=s.edges.findIndex(at=>age<at);
  return s.phases[i<0?5:i];
}
