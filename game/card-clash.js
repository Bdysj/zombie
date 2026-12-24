import {
  RULES,
  PLANTS,
  DOOM_SHROOM,
  POTATO_MINE,
  WOODLAND_MUSHROOM,
  UMBER_MUSHROOM,
  SNAPPING_VINE,
  MIRE_ZOMBIE,
  NEWSPAPER_ZOMBIE,
  POLE_ZOMBIE,
  RED_ZOMBIE,
  IMP_ZOMBIE,
  ZOMBONI_ZOMBIE,
  PIXEL_ZOMBIE,
  cellX,
  laneZ,
} from './config.js';
import { RESERVE_ZOMBIES } from './reserve-cards.js';
import { ALMANAC_ZOMBIES } from './almanac-cards.js';
import { MELEE_ZOMBIES, ZOMBIE_MELEE } from './melee-cards.js';
import {
  BOARD_MIN_X,
  BOARD_MAX_X,
  BOARD_MID_X,
  ROOM_ARENA,
  clampArenaPoint,
  inArena,
} from './arena-layout.js';
import { columnAt } from './board-occupancy.js';
import { plantSlot, syncPlantLayers } from './plant-layers.js';
import { startGarlic } from './garlic-skill.js';
import { stripMagnetEquipment } from './almanac-skills.js';
import { absorbShield, shieldValue } from './shield-zombie-skill.js';
import { attackRate, EFFECTS, isAirborne, statusOf } from './statuses.js';
import { autoBasicInterval } from './balance.js';
import {
  AUTOCHESS,
  autoAttackRange,
  autoMoveSpeed,
  euclideanEdgeDistance,
  findNearestAutoEnemy,
  findNearestAutoEnemyPair,
  isCastingSkill,
  laneToZ,
  lockSkillTimers,
  setUnitWorldPos,
  stepAutoChessUnit,
  unitBodyRadius,
  unitLayer,
  unitMaxMp,
  usesAutoMelee,
  zToLane,
} from './autochess.js';

import {
  CLASH_RULES,
  rarityOf,
  validateDeck,
  deployStarFor,
  evolveCost,
  maxEvolveStar,
  FACTION_TRAITS,
  comebackBonus,
  comboCheck,
  counterRefund,
  createMatchStats,
  recordCardPlay,
  recordDamage,
  recordKill,
  computeMvp,
} from './clash-rules.js';

export { CLASH_RULES, rarityOf, validateDeck, FACTION_TRAITS };

function applyFactionTrait(u) {
  const trait = FACTION_TRAITS[u.team];
  if (!trait) return;
  if (trait.hpScale !== 1) {
    const ratio = u.maxHp > 0 ? u.hp / u.maxHp : 1;
    u.maxHp = Math.round(u.maxHp * trait.hpScale);
    u.hp = u.maxHp * ratio;
  }
  if (trait.speedScale !== 1 && Number.isFinite(u.speed)) u.speed *= trait.speedScale;
}

const opposite = team => (team === 'plants' ? 'zombies' : 'plants');

export const CARD_CLASH_CONFIG = Object.freeze({
  deckSize: 12,
  handSize: 4,
  startEnergy: 5,
  maxEnergy: 10,
  mulliganCost: 1,
  mulliganCooldown: 4,
  openingMulliganDuration: CLASH_RULES.openingMulliganDuration,
  overdriveCost: 3,
  overdriveCooldown: 30,
  overdriveDuration: 5,
  evolveRadius: 1.25,
  evolveHealRatio: 0.45,
  evolveMpGainRatio: 0.60,
  sectorForwardPush: 2.4,
  towerHp: 1200,
  coreHp: 2400,
  towerKillEnergyBonus: 2,
  regularDuration: 300,
  surgeAt: 120,
  overdriveStageAt: 240,
  overtimeDuration: 90,
  totalMaxDuration: 390,
  maxBoardUnitsPerTeam: 16,
  towerDefenseDamage: 14,
  towerDefenseInterval: 1.4,
  towerDefenseRange: 4.15,
  energyRates: Object.freeze({
    normal: 0.6,
    surge: 1.2,
    overdrive: 1.8,
    overtime: 1.8,
  }),
});

export const SYNERGY_DEFS = Object.freeze({
  striker: Object.freeze({
    id: 'striker',
    tag: 'striker',
    name: '射手风暴',
    thresholds: [2, 4],
    tier1Text: '攻速 +16%',
    tier2Text: '攻速 +32% · 普攻回蓝+3',
    description: '2+: 射手攻速 +16% · 4+: 攻速 +32% 且普攻额外充能 +3 MP',
  }),
  frost: Object.freeze({
    id: 'frost',
    tag: 'frost',
    name: '极寒冰域',
    thresholds: [2, 4],
    tier1Text: '寒霜护盾 +14% · 冰控增幅',
    tier2Text: '寒霜护盾 +28% · 普攻附带减速',
    description: '2+: 登场获得 14% 寒霜护盾 · 4+: 28% 寒霜护盾且攻击减速敌人',
  }),
  shadow: Object.freeze({
    id: 'shadow',
    tag: 'shadow',
    name: '剧毒暗影',
    thresholds: [2, 4],
    tier1Text: '伤害 +16% · 移速 +12%',
    tier2Text: '伤害 +32% · 移速 +24%',
    description: '2+: 暗影菌群伤害 +16%、移速 +12% · 4+: 伤害 +32%、移速 +24%',
  }),
  bastion: Object.freeze({
    id: 'bastion',
    tag: 'bastion',
    name: '坚甲壁垒',
    thresholds: [2, 4],
    tier1Text: '减伤 15% · 每秒回血 1.5%',
    tier2Text: '减伤 28% · 每秒回血 3.0%',
    description: '2+: 壁垒单位减伤 15% 并持续回血 · 4+: 减伤 28% 并高速回血',
  }),
  siege: Object.freeze({
    id: 'siege',
    tag: 'siege',
    name: '机械重装',
    thresholds: [2, 4],
    tier1Text: '破塔伤害 +22%',
    tier2Text: '破塔伤害 +42% · 装甲减伤 18%',
    description: '2+: 对防线塔与主核伤害 +22% · 4+: 破塔 +42% 并获 18% 减伤',
  }),
  carnival: Object.freeze({
    id: 'carnival',
    tag: 'carnival',
    name: '狂欢军团',
    thresholds: [2, 4],
    tier1Text: '攻移速 +15% · 灵能 +0.15/秒',
    tier2Text: '攻移速 +28% · 灵能 +0.32/秒',
    description: '2+: 军团移速攻速 +15%，灵能 +0.15/秒 · 4+: +28% 且灵能 +0.32/秒',
  }),
});

export const OVERDRIVE_SPECS = Object.freeze({
  plants: Object.freeze({
    id: 'solar-blessing',
    team: 'plants',
    name: '阳光圣佑',
    cost: CARD_CLASH_CONFIG.overdriveCost,
    cooldown: CARD_CLASH_CONFIG.overdriveCooldown,
    duration: CARD_CLASH_CONFIG.overdriveDuration,
    description: '治疗全体友方植物 22% 生命并赋予圣光护盾，攻速提升 30%（5秒）',
  }),
  zombies: Object.freeze({
    id: 'undead-horn',
    team: 'zombies',
    name: '亡灵号角',
    cost: CARD_CLASH_CONFIG.overdriveCost,
    cooldown: CARD_CLASH_CONFIG.overdriveCooldown,
    duration: CARD_CLASH_CONFIG.overdriveDuration,
    description: '赋予全体友方僵尸狂怒护盾，移速与攻速提升 35%（5秒）',
  }),
});

export const PVP_EMOTES = Object.freeze([
  Object.freeze({ id: 'gg', icon: '🤝', label: '精彩对决', text: '打得漂亮！' }),
  Object.freeze({ id: 'charge', icon: '⚡', label: '全军出击', text: '全军突击，准备破塔！' }),
  Object.freeze({ id: 'evolve', icon: '🌟', label: '升星觉醒', text: '见证升星进化吧！' }),
  Object.freeze({ id: 'boom', icon: '💥', label: '奇袭降临', text: '小心脚下！战术奇袭！' }),
  Object.freeze({ id: 'cool', icon: '😎', label: '稳如泰山', text: '防线固若金汤～' }),
  Object.freeze({ id: 'oops', icon: '😱', label: '攻势好猛', text: '糟糕，这波攻势太猛了！' }),
]);

const BASE_ZOMBIE_INFO = {
  normal: { name: '普通僵尸', role: '先锋步兵', description: '均衡推进并撕咬防线，升星解锁狂暴连击。' },
  charger: { name: '冲锋僵尸', role: '突进破阵', description: '直线加速冲撞防线，高星可撞飞并碾压大片植物。' },
  shield: { name: '护盾僵尸', role: '重盾前排', description: '持钢盾吸收正面火力，升星展开钢铁反射领域。' },
  shell: { name: '驮壳僵尸', role: '重甲巨壳', description: '巨壳牵引弹幕并吸收重火力，是推进阵容的坚实肉盾。' },
  [MIRE_ZOMBIE]: { name: '沼地僵尸', role: '泥沼潜伏', description: '潜入泥潭规避火力并将植物拖入深渊。' },
  [NEWSPAPER_ZOMBIE]: { name: '读报僵尸', role: '狂怒反扑', description: '护报破碎后进入狂暴突进，高星可降下黑夜封锁视野。' },
  [POLE_ZOMBIE]: { name: '撑杆僵尸', role: '越障突袭', description: '撑杆跃过前排坚果直扑后排脆皮输出。' },
  [RED_ZOMBIE]: { name: '红衫僵尸', role: '重拳格斗', description: '高速贴身重拳连击，高星腾空陨落轰碎阵线。' },
  [IMP_ZOMBIE]: { name: '小鬼僵尸', role: '空投奇袭', description: '瞬发空投越过前线，以极高攻速骚扰后排与防线塔。' },
  [ZOMBONI_ZOMBIE]: { name: '冰车僵尸', role: '重型碾压', description: '重装冰车碾碎路线并铺设减速冰道，对防御塔造成毁灭打击。' },
  [PIXEL_ZOMBIE]: { name: '绿衣像素僵尸', role: '高频游击', description: '低费灵活像素奇兵，可快速过牌并组成人海攻势。' },
};

const CATEGORY_LABELS = Object.freeze({
  unit: '召唤',
  spell: '瞬发奇袭',
  support: '护甲底座',
});

// Complete authored metadata for all 53 Plants + 34 Zombies = 87 Characters
const RAW_CARD_META = Object.freeze({
  // === 53 PLANTS ===
  pea: { cost: 3, category: 'unit', tag: 'striker', role: '主力射手' },
  frost: { cost: 3, category: 'unit', tag: 'frost', role: '冰控射手' },
  bloom: { cost: 4, category: 'unit', tag: 'shadow', role: '毒爆法师' },
  nut: { cost: 3, category: 'unit', tag: 'bastion', role: '前排护卫' },
  [WOODLAND_MUSHROOM]: { cost: 4, category: 'unit', tag: 'shadow', role: '突进刺客' },
  [UMBER_MUSHROOM]: { cost: 3, category: 'unit', tag: 'shadow', role: '背刺奇兵' },
  [SNAPPING_VINE]: { cost: 4, category: 'unit', tag: 'bastion', role: '吞噬斗士' },
  [DOOM_SHROOM]: { cost: 6, category: 'spell', spellRadius: 3.2, tag: 'shadow', role: '终末核爆', description: '瞬发全场任意落点！引发毁灭蘑菇云巨额范围伤害并眩晕敌群。' },
  'classic-repeater': { cost: 4, category: 'unit', tag: 'striker', role: '双连射手' },
  'classic-gatling-pea': { cost: 5, category: 'unit', tag: 'striker', role: '火力核心' },
  'classic-threepeater': { cost: 5, category: 'unit', tag: 'striker', role: '多路压制' },
  'classic-split-pea': { cost: 3, category: 'unit', tag: 'striker', role: '前后防卫' },
  'classic-cactus': { cost: 4, category: 'unit', tag: 'striker', role: '穿透狙击' },
  'classic-puff-shroom': { cost: 2, category: 'unit', tag: 'shadow', role: '低费速攻' },
  'classic-sea-shroom': { cost: 2, category: 'unit', tag: 'frost', role: '潮汐减速' },
  'classic-scaredy-shroom': { cost: 2, category: 'unit', tag: 'shadow', role: '超远冷枪' },
  'classic-starfruit': { cost: 4, category: 'unit', tag: 'carnival', role: '五向弹幕' },
  'classic-chomper': { cost: 4, category: 'unit', tag: 'shadow', role: '近战巨口' },
  'classic-gloom-shroom': { cost: 5, category: 'unit', tag: 'shadow', role: '环形重喷' },
  'classic-spikeweed': { cost: 2, category: 'unit', tag: 'bastion', role: '地面尖刺' },
  'classic-spikerock': { cost: 4, category: 'unit', tag: 'bastion', role: '反车重刺' },
  'classic-garlic': { cost: 2, category: 'unit', tag: 'bastion', role: '偏转干扰' },
  'classic-tallnut': { cost: 5, category: 'unit', tag: 'bastion', role: '重装城墙' },
  'classic-pumpkin': { cost: 3, category: 'support', tag: 'bastion', role: '套盾护甲' },
  'classic-blover': { cost: 2, category: 'spell', spellRadius: 2.8, tag: 'frost', role: '飓风驱散', description: '瞬发全场任意落点！猛烈飓风击退范围内僵尸并重创飞行单位。' },
  'classic-sunflower': { cost: 2, category: 'support', tag: 'carnival', role: '灵能收集', description: '在场持续凝练阳光，周期爆发额外 +0.9⚡ 灵能并支援友军。' },
  'classic-twin-sunflower': { cost: 4, category: 'support', tag: 'carnival', role: '双倍灵能', description: '高效双核聚光，周期爆发 +1.5⚡ 灵能并为友军提供护盾。' },
  'classic-sun-shroom': { cost: 2, category: 'support', tag: 'shadow', role: '成长灵能', description: '低费灵能菌株，存活成长后灵能爆发从 +0.8⚡ 提升至 +1.4⚡。' },
  'classic-lily-pad': { cost: 2, category: 'support', tag: 'bastion', role: '滋养底座' },
  'classic-flower-pot': { cost: 2, category: 'support', tag: 'bastion', role: '增幅花盆' },
  'classic-plantern': { cost: 2, category: 'support', tag: 'carnival', role: '破隐光环' },
  'classic-torchwood': { cost: 3, category: 'support', tag: 'striker', role: '烈焰增伤' },
  [POTATO_MINE]: { cost: 2, category: 'spell', spellRadius: 1.55, tag: 'siege', role: '诡雷爆破', description: '瞬发任意落点！落点有敌立即引爆重创，空地则化为武装地雷待机炸裂。' },
  'classic-coffee-bean': { cost: 2, category: 'spell', spellRadius: 2.3, tag: 'carnival', role: '净化狂热', description: '瞬发任意落点！解除友军冰冻眩晕，赋予 35% 攻移速亢奋并充能 +15 MP。' },
  'classic-squash': { cost: 3, category: 'spell', spellRadius: 1.35, tag: 'bastion', role: '重锤天降', description: '瞬发全场任意落点！重重砸击目标区域地面敌人并造成破甲眩晕。' },
  'classic-cherry-bomb': { cost: 4, category: 'spell', spellRadius: 2.15, tag: 'siege', role: '爆裂双樱', description: '瞬发全场任意落点！大范围高额火焰爆破，瞬间瓦解敌方推进集群。' },
  'classic-jalapeno': { cost: 4, category: 'spell', spellRadius: 1.45, tag: 'striker', role: '整路火墙', description: '瞬发全场任意行道！烈焰横扫整条战线，造成高额伤害与持续灼烧。' },
  'classic-tangle-kelp': { cost: 3, category: 'spell', spellRadius: 1.45, tag: 'shadow', role: '深渊绞杀', description: '瞬发任意落点！藤蔓破土重创并定身目标，同时施加破甲腐蚀。' },
  'classic-grave-buster': { cost: 2, category: 'spell', spellRadius: 1.9, tag: 'bastion', role: '破甲吞噬', description: '瞬发任意落点！清除坑洞泥沼并粉碎范围内敌军护盾，成功破盾返还 1⚡。' },
  'classic-hypno-shroom': { cost: 4, category: 'spell', spellRadius: 1.6, tag: 'shadow', role: '心灵控制', description: '瞬发任意落点！魅惑目标僵尸倒戈为植物阵营作战 6 秒并恢复其生命。' },
  'classic-ice-shroom': { cost: 4, category: 'spell', spellRadius: 3.8, tag: 'frost', role: '极寒冰封', description: '瞬发任意落点！大范围急冻敌军 2.6 秒，并使全场其余敌军陷入寒霜减速。' },
  'classic-cabbage-pult': { cost: 3, category: 'unit', tag: 'siege', role: '曲射攻城' },
  'classic-kernel-pult': { cost: 3, category: 'unit', tag: 'frost', role: '黄油控场' },
  'classic-melon-pult': { cost: 5, category: 'unit', tag: 'siege', role: '重瓜轰炸' },
  'classic-winter-melon': { cost: 6, category: 'unit', tag: 'frost', role: '冰霜巨炮' },
  'classic-cob-cannon': { cost: 7, category: 'unit', tag: 'siege', role: '终极重炮' },
  'classic-cattail': { cost: 4, category: 'unit', tag: 'striker', role: '全图追踪' },
  'classic-magnet-shroom': { cost: 3, category: 'support', tag: 'siege', role: '磁力拆甲' },
  'classic-umbrella-leaf': { cost: 3, category: 'support', tag: 'bastion', role: '防空护伞' },
  'classic-marigold': { cost: 3, category: 'support', tag: 'carnival', role: '金瓣聚能', description: '周期凝结 +1.0⚡ 灵能脉冲，释放大招时用金印压制并腐蚀敌军。' },
  'classic-gold-magnet': { cost: 3, category: 'support', tag: 'siege', role: '战利虹吸', description: '周期回收 +0.95⚡ 灵能，并在附近敌军倒下时汲取额外灵能。' },
  'classic-imitater': { cost: 3, category: 'support', tag: 'shadow', role: '战术拟态' },
  'glassjaw-flower': { cost: 4, category: 'unit', tag: 'bastion', role: '晶颚近卫' },

  // === 34 ZOMBIES ===
  normal: { cost: 2, category: 'unit', tag: 'carnival', role: '先锋步兵' },
  charger: { cost: 3, category: 'unit', tag: 'striker', role: '极速冲锋' },
  shield: { cost: 4, category: 'unit', tag: 'bastion', role: '钢盾卫士' },
  shell: { cost: 5, category: 'unit', tag: 'bastion', role: '吸弹巨壳' },
  [MIRE_ZOMBIE]: { cost: 3, category: 'unit', tag: 'shadow', role: '泥沼潜袭' },
  [NEWSPAPER_ZOMBIE]: { cost: 3, category: 'unit', tag: 'shadow', role: '暴走狂徒' },
  [POLE_ZOMBIE]: { cost: 3, category: 'unit', tag: 'striker', role: '撑杆突进' },
  [RED_ZOMBIE]: { cost: 4, category: 'unit', tag: 'striker', role: '重拳武者' },
  [IMP_ZOMBIE]: { cost: 2, category: 'spell', spellRadius: 1.15, tag: 'shadow', role: '飞投奇兵', description: '瞬发空投奇袭！直接越过中线落入敌阵后排，落地造成冲击并高速撕咬。' },
  [ZOMBONI_ZOMBIE]: { cost: 6, category: 'unit', tag: 'siege', role: '冰原战车' },
  [PIXEL_ZOMBIE]: { cost: 2, category: 'unit', tag: 'carnival', role: '像素奇兵' },
  'classic-backup-dancer': { cost: 3, category: 'unit', tag: 'carnival', role: '节拍舞者' },
  'classic-dancing-zombie': { cost: 5, category: 'unit', tag: 'carnival', role: '舞台统帅' },
  'classic-dolphin-rider': { cost: 4, category: 'unit', tag: 'frost', role: '破浪骑兵' },
  'classic-snorkel': { cost: 3, category: 'unit', tag: 'shadow', role: '潜行猎手' },
  'classic-jack-in-the-box': { cost: 4, category: 'spell', spellRadius: 1.95, tag: 'carnival', role: '空降爆匣', description: '瞬发全场任意落点！玩偶匣天降引发范围惊爆与迷幻，随后继续在敌阵激战。' },
  'classic-flag-zombie': { cost: 3, category: 'support', tag: 'carnival', role: '战旗指挥' },
  'classic-conehead': { cost: 3, category: 'unit', tag: 'bastion', role: '路障前锋' },
  'classic-buckethead': { cost: 4, category: 'unit', tag: 'bastion', role: '铁桶重甲' },
  'classic-ducky-tube': { cost: 2, category: 'unit', tag: 'carnival', role: '激流游兵' },
  'classic-cone-ducky': { cost: 3, category: 'unit', tag: 'frost', role: '浮标先锋' },
  'classic-bucket-ducky': { cost: 4, category: 'unit', tag: 'bastion', role: '深海重甲' },
  'classic-bobsled-team': { cost: 5, category: 'unit', tag: 'frost', role: '雪橇车队' },
  'classic-balloon-zombie': { cost: 4, category: 'unit', tag: 'shadow', role: '高空轰炸' },
  'classic-digger-zombie': { cost: 3, category: 'spell', spellRadius: 1.25, tag: 'shadow', role: '掘地斩首', description: '瞬发地下奇袭！在全场任意位置破土而出震晕周围植物，从背后瓦解敌方防线。' },
  'classic-pogo-zombie': { cost: 4, category: 'unit', tag: 'siege', role: '弹簧越障' },
  'classic-zombie-yeti': { cost: 5, category: 'unit', tag: 'frost', role: '极寒巨兽' },
  'classic-bungee-zombie': { cost: 4, category: 'spell', spellRadius: 1.45, tag: 'shadow', role: '苍穹天降', description: '瞬发苍穹奇袭！全图任意位置从天而降猛击眩晕敌军，并留在原地贴身强攻。' },
  'classic-ladder-zombie': { cost: 4, category: 'unit', tag: 'bastion', role: '攻城扶梯' },
  'classic-catapult-zombie': { cost: 5, category: 'unit', tag: 'siege', role: '远程投石' },
  'classic-gargantuar': { cost: 6, category: 'unit', tag: 'siege', role: '灭世巨坦' },
  'classic-dr-zomboss': { cost: 7, category: 'unit', tag: 'siege', role: '僵王机甲' },
  'female-cartoon-zombie': { cost: 3, category: 'unit', tag: 'carnival', role: '利爪突袭' },
  'nes-zombie': { cost: 2, category: 'unit', tag: 'carnival', role: '复古快攻' },
});

function lookupZombieSpec(unitId) {
  return (
    BASE_ZOMBIE_INFO[unitId] ??
    RESERVE_ZOMBIES[unitId] ??
    ALMANAC_ZOMBIES[unitId] ??
    MELEE_ZOMBIES[unitId] ??
    null
  );
}

const META_CACHE = new Map();

export function getCardMeta(unitOrEntry) {
  const unitId = typeof unitOrEntry === 'string' ? unitOrEntry : unitOrEntry?.unit;
  if (!unitId || typeof unitId !== 'string') return null;
  if (META_CACHE.has(unitId)) return META_CACHE.get(unitId);

  const isPlant = Object.hasOwn(PLANTS, unitId);
  const zombieSpec = isPlant ? null : lookupZombieSpec(unitId);
  if (!isPlant && !zombieSpec) return null;

  const team = isPlant ? 'plants' : 'zombies';
  const baseSpec = isPlant ? PLANTS[unitId] : zombieSpec;
  const raw = RAW_CARD_META[unitId] ?? { cost: 3, category: 'unit', tag: isPlant ? 'striker' : 'carnival' };
  const syn = SYNERGY_DEFS[raw.tag] ?? SYNERGY_DEFS.striker;
  const category = raw.category ?? 'unit';
  const rarity = rarityOf(raw.cost ?? 3);
  const meta = Object.freeze({
    unit: unitId,
    team,
    name: baseSpec.name ?? unitId,
    cost: raw.cost ?? 3,
    rarity: rarity.id,
    rarityName: rarity.name,
    rarityStars: rarity.stars,
    category,
    categoryLabel: CATEGORY_LABELS[category] ?? CATEGORY_LABELS.unit,
    spellRadius: category === 'spell' ? (raw.spellRadius ?? 1.6) : 0,
    tag: syn.id,
    tagName: syn.name,
    role: raw.role ?? baseSpec.role ?? baseSpec.trait ?? (isPlant ? '战术植物' : '破城僵尸'),
    description: raw.description ?? baseSpec.description ?? `${baseSpec.name}，实时参战并累积灵力释放星级大招。`,
  });
  META_CACHE.set(unitId, meta);
  return meta;
}

function buildArchetypeDeck({ id, team, name, badge, tag, summary, strategy, cards }) {
  const avgCost = Number(
    (cards.reduce((sum, unitId) => sum + (getCardMeta(unitId)?.cost ?? 3), 0) / cards.length).toFixed(1),
  );
  return Object.freeze({
    id,
    team,
    name,
    badge,
    tag,
    summary,
    strategy,
    avgCost,
    cards: Object.freeze([...cards]),
  });
}

export const ARCHETYPE_DECKS = Object.freeze({
  plants: Object.freeze([
    buildArchetypeDeck({
      id: 'plants-flame-pea',
      team: 'plants',
      name: '烈焰豆阵',
      badge: '🔥 高频火力',
      tag: 'striker',
      summary: '火炬树桩点燃机枪与双发弹幕，配合火爆辣椒与樱桃炸弹瞬间融化推进线。',
      strategy: '前排坚果+南瓜头稳住阵脚，后排豌豆进化升星，利用射手风暴羁绊打出暴雨火力。',
      cards: [
        'pea',
        'classic-repeater',
        'classic-gatling-pea',
        'classic-threepeater',
        'classic-torchwood',
        'classic-sunflower',
        'nut',
        'classic-pumpkin',
        'classic-jalapeno',
        'classic-cherry-bomb',
        'classic-coffee-bean',
        'classic-cactus',
      ],
    }),
    buildArchetypeDeck({
      id: 'plants-arctic-artillery',
      team: 'plants',
      name: '极寒重炮',
      badge: '❄️ 冰封重炮',
      tag: 'frost',
      summary: '寒冰射手与冰瓜投手层层减速，寒冰菇全场急冻，掩护玉米加农炮毁灭轰炸。',
      strategy: '双子向日葵加速灵能循环，高坚果顶住冲锋，进入双倍灵能期后重炮碾压破塔。',
      cards: [
        'frost',
        'classic-winter-melon',
        'classic-melon-pult',
        'classic-cob-cannon',
        'classic-kernel-pult',
        'classic-ice-shroom',
        'classic-tallnut',
        'classic-twin-sunflower',
        'classic-umbrella-leaf',
        'classic-blover',
        'classic-cattail',
        'classic-sea-shroom',
      ],
    }),
    buildArchetypeDeck({
      id: 'plants-shadow-spores',
      team: 'plants',
      name: '暗影刺客菌群',
      badge: '🍄 毒影突袭',
      tag: 'shadow',
      summary: '林地红菇与褐伞菇主动跨中线斩首，爆裂菇与毁灭菇制造大范围剧毒毁灭。',
      strategy: '低费蘑菇快速过牌刷出高星刺客，魅惑菇反制敌方巨坦，打乱对手节奏直取防线塔。',
      cards: [
        'bloom',
        WOODLAND_MUSHROOM,
        UMBER_MUSHROOM,
        DOOM_SHROOM,
        'classic-gloom-shroom',
        'classic-puff-shroom',
        'classic-scaredy-shroom',
        'classic-sun-shroom',
        'classic-hypno-shroom',
        SNAPPING_VINE,
        'classic-chomper',
        POTATO_MINE,
      ],
    }),
    buildArchetypeDeck({
      id: 'plants-iron-bastion',
      team: 'plants',
      name: '钢铁坚果堡垒',
      badge: '🛡️ 铜墙反击',
      tag: 'bastion',
      summary: '高坚果、南瓜头与地刺王构筑不灭反伤防线，磁力菇拆甲，杨桃与卷心菜稳步反推。',
      strategy: '激活 4 坚甲壁垒获得高额减伤与回血，粉碎敌方攻势后推进战区边界压制敌塔。',
      cards: [
        'classic-tallnut',
        'nut',
        'classic-pumpkin',
        'classic-spikerock',
        'classic-spikeweed',
        'classic-starfruit',
        'classic-cabbage-pult',
        'classic-magnet-shroom',
        'classic-squash',
        'classic-lily-pad',
        'classic-plantern',
        'glassjaw-flower',
      ],
    }),
  ]),
  zombies: Object.freeze([
    buildArchetypeDeck({
      id: 'zombies-iron-siege',
      team: 'zombies',
      name: '钢铁破城洪流',
      badge: '🛡️ 重甲推进',
      tag: 'bastion',
      summary: '护盾、铁桶与驮壳僵尸组成钢铁洪流，掩护巨人僵尸重锤砸塔，蹦极奇袭拔除后排。',
      strategy: '前排重甲吸引火力并进化升星，配合亡灵号角集体冲锋，一举击穿防线塔与主核。',
      cards: [
        'shield',
        'classic-buckethead',
        'classic-conehead',
        'classic-gargantuar',
        'classic-bungee-zombie',
        'classic-ladder-zombie',
        'charger',
        'shell',
        'classic-flag-zombie',
        'normal',
        IMP_ZOMBIE,
        'classic-bucket-ducky',
      ],
    }),
    buildArchetypeDeck({
      id: 'zombies-arctic-mech',
      team: 'zombies',
      name: '极地机械重装',
      badge: '⚙️ 冰原机甲',
      tag: 'siege',
      summary: '冰车碾压、投石车远程轰炸、雪人控场，最终召唤僵王机甲主宰决胜超载时刻！',
      strategy: '前期用盾卫与矿工稳住交换，双倍灵能期启动机械重装羁绊，远程+重坦双线破城。',
      cards: [
        ZOMBONI_ZOMBIE,
        'normal',
        'classic-gargantuar',
        'classic-dr-zomboss',
        'classic-pole-vaulting',
        'classic-buckethead',
        'classic-conehead',
        'classic-digger-zombie',
        'classic-flag-zombie',
        NEWSPAPER_ZOMBIE,
        'charger',
        'shield',
      ],
    }),
    buildArchetypeDeck({
      id: 'zombies-disco-carnival',
      team: 'zombies',
      name: '亡灵舞台狂潮',
      badge: '🕺 狂欢召唤',
      tag: 'carnival',
      summary: '舞王与伴舞军团掀起全场狂欢，激活额外灵能增速，配合玩偶匣空降奇袭引爆防线！',
      strategy: '依靠狂欢军团的高移速与回能优势多路铺场施压，让对手防不胜防。',
      cards: [
        'classic-dancing-zombie',
        'classic-backup-dancer',
        POLE_ZOMBIE,
        'classic-jack-in-the-box',
        'classic-flag-zombie',
        'classic-dolphin-rider',
        'classic-ducky-tube',
        'female-cartoon-zombie',
        'nes-zombie',
        PIXEL_ZOMBIE,
        'classic-conehead',
        IMP_ZOMBIE,
      ],
    }),
    buildArchetypeDeck({
      id: 'zombies-night-ambush',
      team: 'zombies',
      name: '暗夜奇袭军团',
      badge: '🌙 潜行斩首',
      tag: 'shadow',
      summary: '矿工掘地、气球越顶、小鬼飞投、蹦极天降，全维度立体奇袭直接瘫痪植物后排！',
      strategy: '精准投放奇袭卡斩首敌方高星射手与向日葵，再由冲锋与红衫武者收割防线塔。',
      cards: [
        'classic-digger-zombie',
        'classic-balloon-zombie',
        IMP_ZOMBIE,
        'classic-flag-zombie',
        'classic-gargantuar',
        'classic-conehead',
        'normal',
        'nes-zombie',
        'classic-buckethead',
        'charger',
        'classic-dolphin-rider',
        NEWSPAPER_ZOMBIE,
      ],
    }),
  ]),
});

const ECONOMY_ENERGY_BURSTS = Object.freeze({
  'classic-sunflower': { interval: 6.5, amount: 0.9, starBonus: 0.15 },
  'classic-twin-sunflower': { interval: 7.0, amount: 1.5, starBonus: 0.18 },
  'classic-sun-shroom': { interval: 6.5, amount: 0.8, matureAmount: 1.4, growAfter: 18, starBonus: 0.12 },
  'classic-marigold': { interval: 7.0, amount: 1.0, starBonus: 0.14 },
  'classic-gold-magnet': { interval: 7.2, amount: 0.95, starBonus: 0.14 },
});

export function sectorOfLane(lane) {
  if (lane < 2.5) return 0;
  if (lane > 5.5) return 2;
  return 1;
}

export function sectorOfZ(z) {
  return sectorOfLane(zToLane(z));
}

export function deploymentLimitX(battle, team, z) {
  const sector = sectorOfZ(z);
  const enemyFort = battle.fortress?.[opposite(team)];
  const pushed = enemyFort && enemyFort.towers[sector] && !enemyFort.towers[sector].alive;
  const bonus = pushed ? CARD_CLASH_CONFIG.sectorForwardPush : 0;
  return team === 'plants' ? BOARD_MID_X + bonus : BOARD_MID_X - bonus;
}

export function isInsideDeployTerritory(battle, team, x, z) {
  const limit = deploymentLimitX(battle, team, z);
  return team === 'plants' ? x <= limit + 1e-6 : x >= limit - 1e-6;
}

function makeHandCard(battle, unitId) {
  const meta = getCardMeta(unitId);
  return {
    cardInstanceId: battle.nextId++,
    unit: unitId,
    name: meta.name,
    team: meta.team,
    cost: meta.cost,
    rarity: meta.rarity,
    rarityName: meta.rarityName,
    rarityStars: meta.rarityStars,
    category: meta.category,
    categoryLabel: meta.categoryLabel,
    spellRadius: meta.spellRadius,
    tag: meta.tag,
    tagName: meta.tagName,
    role: meta.role,
  };
}

function resolveDeckSpec(team, spec) {
  const factionDecks = ARCHETYPE_DECKS[team];
  const defaultDeck = factionDecks[0];

  let requestedId = null;
  let customList = null;
  if (typeof spec === 'string') {
    requestedId = spec;
  } else if (Array.isArray(spec)) {
    customList = spec;
  } else if (spec && typeof spec === 'object') {
    requestedId = spec.deckId ?? spec.id ?? null;
    if (Array.isArray(spec.customCards)) customList = spec.customCards;
    else if (Array.isArray(spec.cards)) customList = spec.cards;
  }

  if (customList && customList.length > 0) {
    const valid = [];
    for (const raw of customList) {
      const id = typeof raw === 'string' ? raw : raw?.unit;
      const meta = getCardMeta(id);
      if (meta && meta.team === team && !valid.includes(id)) {
        valid.push(id);
      }
      if (valid.length >= CARD_CLASH_CONFIG.deckSize) break;
    }
    if (valid.length < CARD_CLASH_CONFIG.deckSize) {
      for (const fallbackId of defaultDeck.cards) {
        if (!valid.includes(fallbackId)) valid.push(fallbackId);
        if (valid.length >= CARD_CLASH_CONFIG.deckSize) break;
      }
    }
    if (valid.length === CARD_CLASH_CONFIG.deckSize && validateDeck(team, valid, getCardMeta).ok) {
      return {
        id: requestedId && requestedId !== 'custom' ? requestedId : `${team}-custom`,
        name: spec?.name || '自定义战术卡组',
        badge: '✨ 自定义 12 卡',
        custom: true,
        cards: valid,
      };
    }
  }

  if (requestedId) {
    const found = factionDecks.find(d => d.id === requestedId || d.name === requestedId);
    if (found) {
      return {
        id: found.id,
        name: found.name,
        badge: found.badge,
        custom: false,
        cards: [...found.cards],
      };
    }
  }

  return {
    id: defaultDeck.id,
    name: defaultDeck.name,
    badge: defaultDeck.badge,
    custom: false,
    cards: [...defaultDeck.cards],
  };
}

function shuffleWithRng(items, rng) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function buildTeamFortress(team) {
  const towerX = team === 'plants' ? BOARD_MIN_X + 0.55 : BOARD_MAX_X - 0.55;
  const coreX = team === 'plants' ? BOARD_MIN_X - 0.35 : BOARD_MAX_X + 0.35;
  const sectorRows = [
    { sector: 0, name: '上路防线塔', shortName: '上', lanes: [0, 1, 2], centerLane: 1 },
    { sector: 1, name: '中路防线塔', shortName: '中', lanes: [3, 4, 5], centerLane: 4 },
    { sector: 2, name: '下路防线塔', shortName: '下', lanes: [6, 7, 8], centerLane: 7 },
  ];
  return {
    team,
    crowns: 0,
    coreHp: CARD_CLASH_CONFIG.coreHp,
    coreMaxHp: CARD_CLASH_CONFIG.coreHp,
    coreAlive: true,
    coreX,
    coreZ: laneZ(4),
    coreCooldown: 0.6,
    towers: sectorRows.map(row => ({
      id: `${team}-tower-${row.sector}`,
      sector: row.sector,
      name: row.name,
      shortName: row.shortName,
      lanes: row.lanes,
      hp: CARD_CLASH_CONFIG.towerHp,
      maxHp: CARD_CLASH_CONFIG.towerHp,
      alive: true,
      x: towerX,
      z: laneZ(row.centerLane),
      cooldown: 0.4 + row.sector * 0.25,
    })),
  };
}

export function cloneFortressState(fort) {
  if (!fort) return null;
  return {
    team: fort.team,
    crowns: fort.crowns,
    coreHp: fort.coreHp,
    coreMaxHp: fort.coreMaxHp,
    coreAlive: fort.coreAlive,
    coreX: fort.coreX,
    coreZ: fort.coreZ,
    towers: (fort.towers ?? []).map(t => ({
      id: t.id,
      sector: t.sector,
      name: t.name,
      shortName: t.shortName,
      lanes: [...t.lanes],
      hp: t.hp,
      maxHp: t.maxHp,
      alive: t.alive,
      x: t.x,
      z: t.z,
    })),
  };
}

export function selectCardClashDeck(battle, team, spec) {
  if (!['plants', 'zombies'].includes(team)) return { ok: false, message: '阵营无效' };
  const resolved = resolveDeckSpec(team, spec);
  const shuffled = shuffleWithRng(resolved.cards, battle.rng);
  battle.decks[team] = [...resolved.cards];
  battle.deckMeta[team] = {
    id: resolved.id,
    name: resolved.name,
    badge: resolved.badge,
    custom: resolved.custom,
    size: resolved.cards.length,
  };
  battle.hands[team] = shuffled.slice(0, CARD_CLASH_CONFIG.handSize).map(u => makeHandCard(battle, u));
  battle.nextCard[team] = makeHandCard(battle, shuffled[CARD_CLASH_CONFIG.handSize]);
  battle.deckQueues[team] = shuffled.slice(CARD_CLASH_CONFIG.handSize + 1);
  return { ok: true, deckId: resolved.id, name: resolved.name };
}

export function initCardClash(battle, opts = {}) {
  battle.cardClash = true;
  battle.autoChess = false;
  battle.fullBoard = true;
  battle.soloArena = false;
  battle.arena = ROOM_ARENA;
  battle.phase = opts.waiting ? 'waiting' : opts.skipMulligan ? 'combat' : 'mulligan';
  battle.combatStartedAt = 0;
  battle.time = 0;
  battle.matchTimeLeft = CARD_CLASH_CONFIG.regularDuration;
  battle.phaseTimeLeft = CARD_CLASH_CONFIG.regularDuration;

  battle.energy = {
    plants: CARD_CLASH_CONFIG.startEnergy,
    zombies: CARD_CLASH_CONFIG.startEnergy,
  };
  battle.maxEnergy = CARD_CLASH_CONFIG.maxEnergy;
  battle.energyStage = 'normal';
  battle.energyStageLabel = '1× 常规交锋';
  battle.energyMultiplier = 1;
  battle.energyRate = CARD_CLASH_CONFIG.energyRates.normal;

  battle.decks = { plants: [], zombies: [] };
  battle.deckMeta = { plants: null, zombies: null };
  battle.hands = { plants: [], zombies: [] };
  battle.nextCard = { plants: null, zombies: null };
  battle.deckQueues = { plants: [], zombies: [] };
  battle.deckCycleCount = { plants: 0, zombies: 0 };
  battle.cardsPlayed = { plants: 0, zombies: 0 };
  battle.mulliganReadyAt = { plants: 0, zombies: 0 };

  const playerTeam = battle.playerTeam || 'plants';
  const aiTeam = opposite(playerTeam);
  const plantSpec =
    opts.decks?.plants ??
    (playerTeam === 'plants'
      ? (opts.customCards ? { deckId: opts.deckId, customCards: opts.customCards } : opts.deckId)
      : opts.aiDeckId);
  const zombieSpec =
    opts.decks?.zombies ??
    (playerTeam === 'zombies'
      ? (opts.customCards ? { deckId: opts.deckId, customCards: opts.customCards } : opts.deckId)
      : opts.aiDeckId);

  // If AI gets no explicit deck, pick a varied archetype deck using battle.rng!
  const pickDefaultAiSpec = faction => {
    const list = ARCHETYPE_DECKS[faction];
    return list[Math.floor(battle.rng() * list.length)].id;
  };

  selectCardClashDeck(battle, 'plants', plantSpec ?? (aiTeam === 'plants' ? pickDefaultAiSpec('plants') : null));
  selectCardClashDeck(battle, 'zombies', zombieSpec ?? (aiTeam === 'zombies' ? pickDefaultAiSpec('zombies') : null));

  battle.fortress = {
    plants: buildTeamFortress('plants'),
    zombies: buildTeamFortress('zombies'),
  };
  battle.crowns = { plants: 0, zombies: 0 };
  battle.scores = { plants: 0, zombies: 0 };

  battle.synergies = { plants: [], zombies: [] };
  battle.synergyMap = { plants: {}, zombies: {} };

  battle.overdrive = {
    plants: {
      ...OVERDRIVE_SPECS.plants,
      readyAt: 0,
      activeUntil: 0,
      cooldownLeft: 0,
      active: false,
      casts: 0,
    },
    zombies: {
      ...OVERDRIVE_SPECS.zombies,
      readyAt: 0,
      activeUntil: 0,
      cooldownLeft: 0,
      active: false,
      casts: 0,
    },
  };

  battle.lastEmote = null;
  battle.emoteReadyAt = { plants: 0, zombies: 0 };
  battle.consumedIds = new Set();
  battle.clashAiState = {
    nextThinkAt: 0.75,
    lastEmoteAt: -20,
    savedTargetCost: 0,
  };
  battle.clashStats = createMatchStats();
  battle.comboState = { plants: null, zombies: null };
  battle.coreRageUsed = { plants: false, zombies: false };
  battle.comeback = { plants: 0, zombies: 0 };
  battle.openingMulligan = {
    timeLeft: CARD_CLASH_CONFIG.openingMulliganDuration,
    duration: CARD_CLASH_CONFIG.openingMulliganDuration,
    marked: { plants: [], zombies: [] },
    ready: { plants: false, zombies: false },
    redrawn: { plants: 0, zombies: 0 },
  };
  if (battle.phase === 'mulligan' && battle.aiTeam) aiOpeningMulligan(battle, battle.aiTeam);
}

// === OPENING MULLIGAN (起手调度) ===
export function toggleOpeningMulligan(battle, team, handIndex) {
  const om = battle.openingMulligan;
  if (battle.phase !== 'mulligan' || !om) return { ok: false, message: '起手调度阶段已结束' };
  if (om.ready[team]) return { ok: false, message: '你已确认起手牌' };
  const hand = battle.hands?.[team];
  if (!Array.isArray(hand) || !Number.isInteger(handIndex) || handIndex < 0 || handIndex >= hand.length) {
    return { ok: false, message: '手牌槽位无效' };
  }
  const marked = om.marked[team];
  const at = marked.indexOf(handIndex);
  if (at >= 0) marked.splice(at, 1);
  else marked.push(handIndex);
  return { ok: true, marked: [...marked] };
}

export function confirmOpeningMulligan(battle, team) {
  const om = battle.openingMulligan;
  if (battle.phase !== 'mulligan' || !om) return { ok: false, message: '起手调度阶段已结束' };
  if (om.ready[team]) return { ok: true, already: true };
  const hand = battle.hands[team];
  const marked = [...new Set(om.marked[team])].filter(i => i >= 0 && i < hand.length).sort((a, b) => a - b);
  // Swap each marked card with the top of the draw queue; returned cards go to the bottom.
  const returned = [];
  for (const i of marked) {
    const queue = battle.deckQueues[team];
    if (!queue.length) break;
    const fresh = queue.shift();
    returned.push(hand[i].unit);
    hand[i] = makeHandCard(battle, fresh);
  }
  battle.deckQueues[team].push(...returned);
  om.redrawn[team] = returned.length;
  om.marked[team] = [];
  om.ready[team] = true;
  battle.emit('mulliganReady', { team, redrawn: returned.length });
  if (om.ready.plants && om.ready.zombies) startCardClashCombat(battle);
  return { ok: true, redrawn: returned.length };
}

export function startCardClashCombat(battle) {
  if (battle.phase !== 'mulligan' && battle.phase !== 'waiting') return false;
  const om = battle.openingMulligan;
  if (om && battle.phase === 'mulligan') {
    for (const team of ['plants', 'zombies']) {
      if (!om.ready[team]) {
        om.ready[team] = true;
        om.marked[team] = [];
      }
    }
  }
  battle.phase = 'combat';
  battle.time = 0;
  battle.combatStartedAt = 0;
  battle.matchTimeLeft = CARD_CLASH_CONFIG.regularDuration;
  battle.phaseTimeLeft = CARD_CLASH_CONFIG.regularDuration;
  battle.emit('clashStart', { duration: CARD_CLASH_CONFIG.regularDuration });
  return true;
}

export function stepOpeningMulligan(battle, dt) {
  const om = battle.openingMulligan;
  if (battle.phase !== 'mulligan' || !om) return;
  om.timeLeft = Math.max(0, om.timeLeft - dt);
  if (om.timeLeft <= 1e-8) {
    for (const team of ['plants', 'zombies']) if (!om.ready[team]) confirmOpeningMulligan(battle, team);
    if (battle.phase === 'mulligan') startCardClashCombat(battle);
  }
}

export function aiOpeningMulligan(battle, team) {
  const hand = battle.hands[team] ?? [];
  hand.forEach((card, i) => {
    if ((card.cost ?? 3) >= 6) battle.openingMulligan.marked[team].push(i);
  });
  return confirmOpeningMulligan(battle, team);
}

function cycleHandSlot(battle, team, handIndex) {
  const hand = battle.hands[team];
  const current = hand[handIndex];
  const oldUnit = typeof current === 'string' ? current : current.unit;
  battle.deckQueues[team].push(oldUnit);
  const incoming = battle.nextCard[team] ?? makeHandCard(battle, battle.deckQueues[team].shift());
  hand[handIndex] = incoming;
  const nextUnit = battle.deckQueues[team].shift();
  battle.nextCard[team] = makeHandCard(battle, nextUnit);
  battle.deckCycleCount[team] = (battle.deckCycleCount[team] ?? 0) + 1;
  return { oldUnit, drawn: incoming };
}

let SYNERGY_LIST_CACHE = null;
const SYNERGY_LIST_GET = () => (SYNERGY_LIST_CACHE ??= Object.values(SYNERGY_DEFS));
export function computeSynergies(battle) {
  for (const team of ['plants', 'zombies']) {
    const counts = {};
    for (const u of battle.units) {
      if (u.team !== team || u.hp <= 0 || u.isPhantom || u.clone || u.spellCameo || u.jackRetreat) continue;
      const meta = getCardMeta(u.kind ?? u.type);
      if (!meta) continue;
      counts[meta.tag] = (counts[meta.tag] ?? 0) + 1;
    }
    // Runs several times per tick: keep the previous objects when the active counts are unchanged.
    let sig = '';
    for (const def of SYNERGY_LIST_GET()) {
      const count = counts[def.id] ?? 0;
      if (count >= 2) sig += `${def.id}:${count}|`;
    }
    const cache = (battle.synergySig ??= {});
    if (cache[team] === sig && battle.synergies[team] && battle.synergyMap[team]) continue;
    cache[team] = sig;
    const activeList = [];
    const byTag = {};
    for (const def of SYNERGY_LIST_GET()) {
      const count = counts[def.id] ?? 0;
      const tier = count >= 4 ? 2 : count >= 2 ? 1 : 0;
      if (tier > 0) {
        const entry = {
          id: def.id,
          tag: def.id,
          name: def.name,
          count,
          tier,
          threshold: tier === 2 ? 4 : 2,
          nextThreshold: tier === 2 ? null : 4,
          active: true,
          bonusText: tier === 2 ? def.tier2Text : def.tier1Text,
          description: def.description,
        };
        activeList.push(entry);
        byTag[def.id] = entry;
      }
    }
    activeList.sort((a, b) => b.tier - a.tier || b.count - a.count);
    battle.synergies[team] = activeList;
    battle.synergyMap[team] = byTag;
  }
  return battle.synergies;
}

function findEvolveCandidate(battle, team, unitId, x, z) {
  let best = null;
  let bestDist = Infinity;
  let maxedNearby = null;
  let maxedDist = Infinity;

  for (const u of battle.units) {
    if (u.team !== team || u.hp <= 0 || u.isPhantom || u.clone || u.spellCameo || u.jackRetreat) continue;
    if ((u.kind ?? u.type) !== unitId) continue;
    if (u.finaleLock || u.repeaterExecution) continue;
    // Never change star level while a skill is mid-cast (star-specific cast state would desync).
    if (u.meleeCast || u.manaWindup || u.manaCastActive || isCastingSkill(u)) continue;
    const uz = u.z ?? laneToZ(u.lane);
    const dist = Math.hypot(u.x - x, uz - z);
    if (u.star < 5 && dist <= CARD_CLASH_CONFIG.evolveRadius && dist < bestDist) {
      best = u;
      bestDist = dist;
    } else if (u.star >= 5 && dist <= unitBodyRadius(u) + 0.35 && dist < maxedDist) {
      maxedNearby = u;
      maxedDist = dist;
    }
  }
  return { candidate: best, maxedNearby };
}

function resolveDeployPoint(battle, team, unitId, x, z, radius) {
  const incoming = { team, ...(team === 'plants' ? { kind: unitId } : { type: unitId }), star: 1 };
  const layer = unitLayer(incoming);

  // Support/armor/base plants (Pumpkin, Flower Pot, Lily Pad, Plantern) snap onto nearby friendly main plant!
  if (team === 'plants' && ['armor', 'base', 'support'].includes(layer)) {
    let host = null;
    let hostDist = Infinity;
    for (const u of battle.units) {
      if (u.team !== team || u.hp <= 0 || u.spellCameo || !u.kind) continue;
      if (unitLayer(u) === layer) continue;
      const uz = u.z ?? laneToZ(u.lane);
      const d = Math.hypot(u.x - x, uz - z);
      if (d <= 0.95 && d < hostDist) {
        const occupiedSameLayer = battle.units.some(
          other =>
            other.team === team &&
            other.hp > 0 &&
            unitLayer(other) === layer &&
            Math.hypot(other.x - u.x, (other.z ?? laneToZ(other.lane)) - uz) < 0.45,
        );
        if (!occupiedSameLayer) {
          host = u;
          hostDist = d;
        }
      }
    }
    if (host) {
      return { ok: true, x: host.x, z: host.z ?? laneToZ(host.lane) };
    }
  }

  const overlapsSameLayer = (px, pz) =>
    battle.units.some(u => {
      if (u.team !== team || u.hp <= 0 || u.spellCameo || u.jackRetreat) return false;
      if (unitLayer(u) !== layer) return false;
      const uz = u.z ?? laneToZ(u.lane);
      return Math.hypot(u.x - px, uz - pz) < (radius + unitBodyRadius(u)) * 0.72;
    });

  if (!overlapsSameLayer(x, z)) return { ok: true, x, z };

  // Smoothly nudge within a small ring in valid territory so real-time combat drops never feel sticky!
  const offsets = [
    [0, 0.72],
    [0, -0.72],
    [team === 'plants' ? -0.72 : 0.72, 0],
    [team === 'plants' ? 0.65 : -0.65, 0],
    [team === 'plants' ? -0.62 : 0.62, 0.62],
    [team === 'plants' ? -0.62 : 0.62, -0.62],
    [0, 1.15],
    [0, -1.15],
  ];
  for (const [ox, oz] of offsets) {
    const nx = x + ox;
    const nz = z + oz;
    if (!inArena(nx, nz, radius * 0.6, battle.arena)) continue;
    if (!isInsideDeployTerritory(battle, team, nx, nz)) continue;
    if (!overlapsSameLayer(nx, nz)) return { ok: true, x: nx, z: nz };
  }
  return { ok: false, x, z, message: '该位置友军过于密集，请稍移落点' };
}

export function cardPreviewAt(battle, team, handIndex, x, z) {
  if (!battle.cardClash || !['combat', 'overtime'].includes(battle.phase)) {
    return {
      ok: false,
      mode: 'deploy',
      x: x ?? 0,
      z: z ?? 0,
      radius: 0.52,
      range: 0,
      targetUnitId: null,
      nextStar: null,
      cost: 0,
      message: '当前不在实时交锋阶段',
    };
  }
  const hand = battle.hands?.[team];
  if (!Array.isArray(hand) || !Number.isInteger(handIndex) || handIndex < 0 || handIndex >= hand.length) {
    return {
      ok: false,
      mode: 'deploy',
      x: x ?? 0,
      z: z ?? 0,
      radius: 0.52,
      range: 0,
      targetUnitId: null,
      nextStar: null,
      cost: 0,
      message: '手牌槽位无效',
    };
  }
  const card = hand[handIndex];
  const meta = getCardMeta(card);
  if (!meta) {
    return {
      ok: false,
      mode: 'deploy',
      x: x ?? 0,
      z: z ?? 0,
      radius: 0.52,
      range: 0,
      targetUnitId: null,
      nextStar: null,
      cost: 0,
      message: '未知卡牌',
    };
  }
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    return {
      ok: false,
      mode: meta.category === 'spell' ? 'spell' : 'deploy',
      x: 0,
      z: 0,
      radius: meta.category === 'spell' ? meta.spellRadius : 0.52,
      range: meta.category === 'spell' ? meta.spellRadius : 0,
      targetUnitId: null,
      nextStar: null,
      cost: meta.cost,
      message: '落点坐标无效',
    };
  }

  const energy = battle.energy?.[team] ?? 0;
  const hasEnergy = energy + 1e-6 >= meta.cost;

  // Mode A: Instant Tactical / Ambush Spell (playable ANYWHERE on the 3D arena!)
  if (meta.category === 'spell') {
    if (!inArena(x, z, 0, battle.arena)) {
      return {
        ok: false,
        mode: 'spell',
        unit: meta.unit,
        x,
        z,
        radius: meta.spellRadius,
        range: meta.spellRadius,
        targetUnitId: null,
        nextStar: null,
        cost: meta.cost,
        message: '请将瞬发奇袭卡投放在竞技场内',
      };
    }
    const clamped = clampArenaPoint(x, z, 0.32, battle.arena);
    if (!hasEnergy) {
      return {
        ok: false,
        mode: 'spell',
        unit: meta.unit,
        x: clamped.x,
        z: clamped.z,
        radius: meta.spellRadius,
        range: meta.spellRadius,
        targetUnitId: null,
        nextStar: null,
        cost: meta.cost,
        message: `灵能不足（需要 ${meta.cost}⚡，当前 ${Math.floor(energy)}⚡）`,
      };
    }
    return {
      ok: true,
      mode: 'spell',
      unit: meta.unit,
      x: clamped.x,
      z: clamped.z,
      radius: meta.spellRadius,
      range: meta.spellRadius,
      targetUnitId: null,
      nextStar: null,
      cost: meta.cost,
      message: `瞬发奇袭 · ${meta.name}（覆盖半径 ${meta.spellRadius.toFixed(1)}）`,
    };
  }

  // Mode B: Live On-Board 1★ -> 5★ Evolution!
  const { candidate, maxedNearby } = findEvolveCandidate(battle, team, meta.unit, x, z);
  const starCap = maxEvolveStar(battle.energyStage, battle.phase);
  if (candidate && candidate.star >= starCap) {
    return {
      ok: false,
      mode: 'evolve',
      unit: meta.unit,
      x: candidate.x,
      z: candidate.z ?? laneToZ(candidate.lane),
      radius: unitBodyRadius(candidate),
      range: autoAttackRange(candidate),
      targetUnitId: candidate.id,
      nextStar: candidate.star + 1,
      cost: meta.cost,
      message: `当前时段进化上限 ${starCap}★（${starCap === 3 ? '2× 狂潮解锁 4★' : '3× 决胜解锁 5★'}），可换位置召唤新单位`,
    };
  }
  if (candidate) {
    const nextStar = candidate.star + 1;
    const evoCost = evolveCost(meta.cost, nextStar);
    const canEvolve = energy + 1e-6 >= evoCost;
    const tx = candidate.x;
    const tz = candidate.z ?? laneToZ(candidate.lane);
    const radius = unitBodyRadius(candidate);
    const range = autoAttackRange(candidate);
    if (!canEvolve) {
      return {
        ok: false,
        mode: 'evolve',
        unit: meta.unit,
        x: tx,
        z: tz,
        radius,
        range,
        targetUnitId: candidate.id,
        nextStar,
        cost: evoCost,
        message: `进化升至 ${nextStar}★ 需要 ${evoCost}⚡ 灵能`,
      };
    }
    return {
      ok: true,
      mode: 'evolve',
      unit: meta.unit,
      x: tx,
      z: tz,
      radius,
      range,
      targetUnitId: candidate.id,
      nextStar,
      cost: evoCost,
      message: `⚡ 进化升至 ${nextStar}★ · 恢复45%生命并充能大招!`,
    };
  }
  if (maxedNearby) {
    return {
      ok: false,
      mode: 'evolve',
      unit: meta.unit,
      x: maxedNearby.x,
      z: maxedNearby.z ?? laneToZ(maxedNearby.lane),
      radius: unitBodyRadius(maxedNearby),
      range: autoAttackRange(maxedNearby),
      targetUnitId: maxedNearby.id,
      nextStar: 5,
      cost: meta.cost,
      message: `${meta.name}已达最高 5★`,
    };
  }

  // Mode C: Territory Summon & Pushed Sector Frontline!
  const incoming = { team, ...(team === 'plants' ? { kind: meta.unit } : { type: meta.unit }), star: 1 };
  const radius = unitBodyRadius(incoming);
  const range = autoAttackRange(incoming);
  if (!inArena(x, z, radius * 0.55, battle.arena)) {
    return {
      ok: false,
      mode: 'deploy',
      unit: meta.unit,
      x,
      z,
      radius,
      range,
      targetUnitId: null,
      nextStar: 1,
      cost: meta.cost,
      message: '请将单位完整部署在竞技场边界内',
    };
  }
  if (!isInsideDeployTerritory(battle, team, x, z)) {
    const sector = sectorOfZ(z);
    const sectorLabel = ['上路', '中路', '下路'][sector];
    return {
      ok: false,
      mode: 'deploy',
      unit: meta.unit,
      x,
      z,
      radius,
      range,
      targetUnitId: null,
      nextStar: 1,
      cost: meta.cost,
      message: `超出${sectorLabel}领地边界（摧毁敌方${sectorLabel}防线塔可前推战线 +2.4）`,
    };
  }

  const activeCount = battle.units.filter(
    u => u.team === team && u.hp > 0 && !u.isPhantom && !u.clone && !u.spellCameo && !u.jackRetreat,
  ).length;
  if (activeCount >= CARD_CLASH_CONFIG.maxBoardUnitsPerTeam) {
    return {
      ok: false,
      mode: 'deploy',
      unit: meta.unit,
      x,
      z,
      radius,
      range,
      targetUnitId: null,
      nextStar: 1,
      cost: meta.cost,
      message: '场上在战单位已达上限，可将同名卡拖至友军身上进化升星！',
    };
  }

  const spot = resolveDeployPoint(battle, team, meta.unit, x, z, radius);
  if (!spot.ok) {
    return {
      ok: false,
      mode: 'deploy',
      unit: meta.unit,
      x,
      z,
      radius,
      range,
      targetUnitId: null,
      nextStar: 1,
      cost: meta.cost,
      message: spot.message,
    };
  }
  if (!hasEnergy) {
    return {
      ok: false,
      mode: 'deploy',
      unit: meta.unit,
      x: spot.x,
      z: spot.z,
      radius,
      range,
      targetUnitId: null,
      nextStar: 1,
      cost: meta.cost,
      message: `灵能不足（需要 ${meta.cost}⚡，当前 ${Math.floor(energy)}⚡）`,
    };
  }
  return {
    ok: true,
    mode: 'deploy',
    unit: meta.unit,
    x: spot.x,
    z: spot.z,
    radius,
    range,
    targetUnitId: null,
    nextStar: 1,
    cost: meta.cost,
    message: `部署 ${meta.name}（消耗 ${meta.cost}⚡ · 射程 ${range.toFixed(1)}）`,
  };
}

// Keep the original coordinates so playCard can repeat the same snap and legality checks.
export function quickCardPoint(battle, team, index) {
  const card = battle.hands?.[team]?.[index];
  if (!card) return { ok: false, message: '该槽位没有手牌' };
  const meta = getCardMeta(card);
  const preview = (x, z) => cardPreviewAt(battle, team, index, x, z);
  if (!meta || !['combat', 'overtime'].includes(battle.phase) || (battle.energy?.[team] ?? 0) + 1e-6 < meta.cost) {
    return preview(cellX(team === 'plants' ? 0 : RULES.cols - 1), laneZ(0));
  }

  if (meta.category === 'spell') {
    const targetTeam = meta.unit === 'classic-coffee-bean' ? team : opposite(team);
    const groundOnly = meta.unit === 'classic-squash' || meta.unit === 'classic-tangle-kelp';
    for (const u of battle.units) {
      if (u.team !== targetTeam || u.hp <= 0 || u.spellCameo || u.jackRetreat) continue;
      if (groundOnly && isAirborne(u, battle.time)) continue;
      const z = u.z ?? laneToZ(u.lane);
      if (preview(u.x, z).ok) return { ok: true, x: u.x, z };
    }
    // Mines arm on empty ground and zombie ambush cards deploy a fighter.
    if (meta.unit !== POTATO_MINE && team !== 'zombies') return { ok: false, message: '场上没有适合这张法术牌的目标' };
  }

  const lanes = Array.from({ length: RULES.lanes }, (_, lane) => lane);
  const middle = (RULES.lanes - 1) / 2;
  lanes.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  for (const lane of lanes) {
    const z = laneZ(lane);
    for (let depth = 0; depth < RULES.cols; depth++) {
      const x = cellX(team === 'plants' ? RULES.cols - 1 - depth : depth);
      if (!isInsideDeployTerritory(battle, team, x, z)) continue;
      const result = preview(x, z);
      if (result.ok && result.mode !== 'evolve') return { ok: true, x, z };
    }
  }
  return { ok: false, message: '没有可部署的位置；可手动拖到同名友军上进化' };
}

export function gainClashMana(battle, u, amount = AUTOCHESS.mpPerBasicAttack) {
  if (!u || u.hp <= 0 || u.isPhantom || u.clone || u.spellCameo || u.abilityId === ZOMBIE_MELEE) return false;
  if (isCastingSkill(u)) return false;
  const maxMp = u.maxMp ?? unitMaxMp(u);
  const prev = u.mp ?? 0;
  if (maxMp <= 0 || prev >= maxMp) return false;
  const strikerTier = battle.synergyMap?.[u.team]?.striker?.tier ?? 0;
  const meta = getCardMeta(u.kind ?? u.type);
  const bonus = strikerTier >= 2 && meta?.tag === 'striker' ? 3 : 0;
  u.mp = Math.min(maxMp, prev + amount + bonus);
  if (u.mp >= maxMp) {
    u.manaReadyToCast = true;
    battle.emit('manaFull', { id: u.id, team: u.team, kind: u.kind ?? u.type, x: u.x, lane: u.lane, mp: u.mp, maxMp });
  }
  return true;
}

function applySpawnSynergyBonuses(battle, u) {
  const meta = getCardMeta(u.kind ?? u.type);
  if (!meta) return;
  const syn = battle.synergyMap?.[u.team];
  if (!syn) return;
  if (meta.tag === 'frost' && syn.frost) {
    const ratio = syn.frost.tier >= 2 ? 0.28 : 0.14;
    const cap = Math.round(u.maxHp * ratio);
    if (cap > 0) {
      battle.applyStatus(u, EFFECTS.barrier(18, { capacity: cap, source: u.id, feedback: 'frostSynergy' }));
    }
  }
}

function spawnSpellCameo(battle, team, unitId, x, z, duration = 0.55) {
  const cameo = battle.addUnit(team, unitId, 1, zToLane(z), columnAt(x));
  setUnitWorldPos(cameo, x, z, battle.arena);
  cameo.z = z;
  cameo.invulnerable = true;
  cameo.spellCameo = true;
  cameo.spellCameoUntil = battle.time + duration;
  cameo.skipBoardOccupancy = true;
  cameo.speed = 0;
  cameo.maxMp = 0;
  cameo.mp = 0;
  cameo.mode = 'attack';
  cameo.reserveActionAt = battle.time;
  cameo.classicActionAt = battle.time;
  lockSkillTimers(cameo);
  return cameo;
}

function enemiesInRadius(battle, team, x, z, radius) {
  const foeTeam = opposite(team);
  return battle.units.filter(u => {
    if (u.team !== foeTeam || u.hp <= 0 || u.spellCameo || u.jackRetreat) return false;
    const uz = u.z ?? laneToZ(u.lane);
    return Math.hypot(u.x - x, uz - z) <= radius + unitBodyRadius(u) * 0.55;
  });
}

function alliesInRadius(battle, team, x, z, radius) {
  return battle.units.filter(u => {
    if (u.team !== team || u.hp <= 0 || u.spellCameo || u.jackRetreat) return false;
    const uz = u.z ?? laneToZ(u.lane);
    return Math.hypot(u.x - x, uz - z) <= radius + unitBodyRadius(u) * 0.55;
  });
}

function maybeSplashFortressWithSpell(battle, team, x, z, radius, spellDamage, factor = 0.32) {
  const foeFort = battle.fortress?.[opposite(team)];
  if (!foeFort) return;
  for (const tower of foeFort.towers) {
    if (!tower.alive) continue;
    if (Math.hypot(tower.x - x, tower.z - z) <= radius + 0.85) {
      hitFortress(battle, team, tower.sector, Math.round(spellDamage * factor));
      return;
    }
  }
  if (foeFort.coreAlive && Math.hypot(foeFort.coreX - x, foeFort.coreZ - z) <= radius + 0.95) {
    hitFortress(battle, team, 1, Math.round(spellDamage * factor), { targetCore: true });
  }
}

function executeSpellCard(battle, team, unitId, x, z, meta) {
  const lane = zToLane(z);
  battle.emit('spellCast', {
    team,
    unit: unitId,
    name: meta.name,
    x,
    z,
    lane,
    radius: meta.spellRadius,
    cost: meta.cost,
  });

  // === ZOMBIE TACTICAL AMBUSH SPELLS (deploy a live fighter anywhere + dramatic ambush arrival!) ===
  if (team === 'zombies') {
    const u = battle.addUnit(team, unitId, 1, lane, columnAt(x));
    setUnitWorldPos(u, x, z, battle.arena);
    u.z = z;
    u.direction = -1;
    u.maxMp = unitMaxMp(u);
    u.mp = Math.min(u.maxMp, Math.round(u.maxMp * 0.5));
    lockSkillTimers(u);

    const victims = enemiesInRadius(battle, team, x, z, meta.spellRadius);
    let impactDmg = 85;
    let stunSec = 0.45;
    if (unitId === 'classic-bungee-zombie') {
      impactDmg = 175;
      stunSec = 1.05;
    } else if (unitId === 'classic-jack-in-the-box') {
      impactDmg = 150;
      stunSec = 0.65;
    } else if (unitId === 'classic-digger-zombie') {
      impactDmg = 105;
      stunSec = 0.75;
    } else if (unitId === IMP_ZOMBIE) {
      impactDmg = 75;
      stunSec = 0.3;
    }

    for (const foe of victims) {
      battle.strike(u, foe, impactDmg, {
        shieldFace: 'top',
        status: stunSec > 0 ? EFFECTS.stun(stunSec) : undefined,
      });
    }
    battle.emit('plant', {
      id: u.id,
      x: u.x,
      z: u.z,
      lane: u.lane,
      kind: 'nut',
      card: unitId,
      zombieType: unitId,
      star: 1,
      team,
      ambush: true,
    });
    battle.emit('reserveImpact', { id: u.id, kind: unitId, x: u.x, lane: u.lane });
    return { id: u.id, hits: victims.length };
  }

  // === PLANT INSTANT TACTICAL SPELL CARDS ===
  if (unitId === POTATO_MINE) {
    const immediateFoes = enemiesInRadius(battle, team, x, z, meta.spellRadius);
    if (immediateFoes.length > 0) {
      const cameo = spawnSpellCameo(battle, team, unitId, x, z, 0.48);
      for (const foe of immediateFoes) {
        battle.strike(cameo, foe, 275, {
          armorPiercing: 80,
          status: EFFECTS.stun(0.9),
        });
      }
      battle.emit('reserveImpact', { id: cameo.id, kind: unitId, x, lane });
      return { id: cameo.id, hits: immediateFoes.length };
    }
    // No enemy on spot yet -> plant armed live proximity mine anywhere on the board!
    const mine = battle.addUnit(team, unitId, 1, lane, columnAt(x));
    setUnitWorldPos(mine, x, z, battle.arena);
    mine.z = z;
    mine.terrainSupported = true;
    mine.maxMp = unitMaxMp(mine);
    mine.mp = mine.maxMp;
    mine.manaReadyToCast = true;
    lockSkillTimers(mine);
    battle.emit('plant', { id: mine.id, x: mine.x, z: mine.z, lane: mine.lane, kind: unitId, card: unitId, star: 1, team });
    return { id: mine.id, hits: 0 };
  }

  const cameo = spawnSpellCameo(battle, team, unitId, x, z, 0.55);
  let hits = 0;

  if (unitId === 'classic-cherry-bomb') {
    const victims = enemiesInRadius(battle, team, x, z, meta.spellRadius);
    for (const foe of victims) {
      battle.strike(cameo, foe, 325, { shieldFace: 'top', status: EFFECTS.stun(0.55) });
      hits++;
    }
    maybeSplashFortressWithSpell(battle, team, x, z, meta.spellRadius, 325, 0.34);
    battle.emit('reserveImpact', { id: cameo.id, kind: unitId, x, lane });
  } else if (unitId === 'classic-jalapeno') {
    const foeTeam = opposite(team);
    const laneBandVictims = battle.units.filter(u => {
      if (u.team !== foeTeam || u.hp <= 0 || u.spellCameo || u.jackRetreat) return false;
      const uz = u.z ?? laneToZ(u.lane);
      return Math.abs(uz - z) <= meta.spellRadius;
    });
    for (const foe of laneBandVictims) {
      battle.strike(cameo, foe, 235, {
        shieldFace: 'top',
        status: EFFECTS.burn(3.5, { damagePerSecond: 30 }),
      });
      hits++;
    }
    // Jalapeno fire wall reaches the enemy sector tower in that lane!
    hitFortress(battle, team, sectorOfZ(z), 78, { source: cameo.id });
    battle.emit('reserveImpact', { id: cameo.id, kind: unitId, x, lane });
  } else if (unitId === 'classic-ice-shroom') {
    const foeTeam = opposite(team);
    for (const foe of battle.units) {
      if (foe.team !== foeTeam || foe.hp <= 0 || foe.spellCameo || foe.jackRetreat) continue;
      const uz = foe.z ?? laneToZ(foe.lane);
      const dist = Math.hypot(foe.x - x, uz - z);
      if (dist <= meta.spellRadius) {
        battle.strike(cameo, foe, 118, {
          shieldFace: 'top',
          status: EFFECTS.freeze(2.6),
        });
        hits++;
      } else {
        battle.applyStatus(foe, EFFECTS.slow(3.0, { speedFactor: 0.55, source: cameo.id }));
        battle.applyStatus(foe, EFFECTS.attackSlow(3.0, { attackRate: 0.30, source: cameo.id }));
      }
    }
    battle.emit('reserveImpact', { id: cameo.id, kind: unitId, x, lane });
  } else if (unitId === DOOM_SHROOM) {
    const victims = enemiesInRadius(battle, team, x, z, meta.spellRadius);
    for (const foe of victims) {
      battle.strike(cameo, foe, 480, {
        armorPiercing: 160,
        shieldFace: 'top',
        feedback: 'doomCataclysm',
        status: EFFECTS.stun(1.15),
      });
      hits++;
    }
    maybeSplashFortressWithSpell(battle, team, x, z, meta.spellRadius, 480, 0.30);
    battle.doomCraters.push({
      id: battle.nextId++,
      lane: Math.round(lane),
      col: columnAt(x),
      x,
      start: battle.time,
      until: battle.time + 6,
      contacts: [],
    });
    battle.emit('reserveImpact', { id: cameo.id, kind: unitId, x, lane });
  } else if (unitId === 'classic-squash') {
    const victims = enemiesInRadius(battle, team, x, z, meta.spellRadius).filter(
      foe => !isAirborne(foe, battle.time),
    );
    for (const foe of victims) {
      battle.strike(cameo, foe, 365, {
        armorPiercing: 130,
        shieldFace: 'top',
        status: EFFECTS.stun(0.85),
      });
      hits++;
    }
    maybeSplashFortressWithSpell(battle, team, x, z, meta.spellRadius, 365, 0.28);
    battle.emit('reserveImpact', { id: cameo.id, kind: unitId, x, lane });
  } else if (unitId === 'classic-blover') {
    const victims = enemiesInRadius(battle, team, x, z, meta.spellRadius);
    const pushDir = team === 'plants' ? 1 : -1;
    for (const foe of victims) {
      const airborne = isAirborne(foe, battle.time) || foe.type === 'classic-balloon-zombie';
      if (foe.almanacFlying) {
        foe.almanacFlying = false;
        foe.groundedUntil = battle.time + 8;
      }
      battle.strike(cameo, foe, airborne ? 210 : 80, {
        shieldFace: 'front',
        status: EFFECTS.stun(0.65),
      });
      const fz = foe.z ?? laneToZ(foe.lane);
      setUnitWorldPos(foe, foe.x + pushDir * (airborne ? 2.6 : 1.95), fz, battle.arena);
      hits++;
    }
    battle.emit('classicPlantAction', { id: cameo.id, kind: unitId, x, lane, label: '飓风吹退' });
  } else if (unitId === 'classic-coffee-bean') {
    const friends = alliesInRadius(battle, team, x, z, meta.spellRadius);
    const cleanseKinds = ['stun', 'freeze', 'slow', 'attackSlow', 'daze', 'fear', 'bind', 'butter'];
    for (const ally of friends) {
      ally.frozenUntil = 0;
      ally.slowUntil = 0;
      for (const kind of cleanseKinds) {
        const active = (ally.statuses ?? []).filter(s => s.kind === kind);
        for (const st of active) battle.statuses.remove(ally, kind, st.source, st);
      }
      battle.applyStatus(
        ally,
        EFFECTS.frenzy(5.5, { attackRate: 0.35, moveRate: 0.25, frenzyStyle: 'coffee', source: cameo.id }),
      );
      gainClashMana(battle, ally, 15);
      hits++;
    }
    battle.emit('reserveImpact', { id: cameo.id, kind: unitId, x, lane });
  } else if (unitId === 'classic-hypno-shroom') {
    const candidates = enemiesInRadius(battle, team, x, z, meta.spellRadius + 0.3)
      .filter(foe => foe.type && !foe.reserveCharm && foe.type !== 'classic-dr-zomboss')
      .sort((a, b) => b.star - a.star || b.hp - a.hp);
    const primary = candidates[0];
    if (primary) {
      battle.cancelSkill(primary);
      primary.reserveCharm = {
        team: primary.team,
        direction: primary.direction,
        started: battle.time,
        until: battle.time + 6.0,
      };
      primary.team = team;
      primary.direction = team === 'plants' ? 1 : -1;
      primary.hp = Math.min(primary.maxHp, primary.hp + primary.maxHp * 0.25);
      battle.applyStatus(primary, EFFECTS.frenzy(6.0, { attackRate: 0.25, moveRate: 0.20, source: cameo.id }));
      hits = 1;
    } else {
      for (const foe of enemiesInRadius(battle, team, x, z, meta.spellRadius)) {
        battle.strike(cameo, foe, 155, { status: EFFECTS.daze(2.2) });
        hits++;
      }
    }
    battle.emit('reserveImpact', { id: cameo.id, kind: unitId, x, lane });
  } else if (unitId === 'classic-tangle-kelp') {
    const victims = enemiesInRadius(battle, team, x, z, meta.spellRadius + 0.2)
      .filter(foe => !isAirborne(foe, battle.time))
      .sort((a, b) => b.hp - a.hp);
    for (const [idx, foe] of victims.entries()) {
      const dmg = idx === 0 ? 265 : 125;
      battle.strike(cameo, foe, dmg, {
        armorPiercing: true,
        statuses: [EFFECTS.bind(2.8), EFFECTS.corrosion(4.0, { defenseReduction: 0.25 })],
      });
      hits++;
    }
    battle.emit('reserveImpact', { id: cameo.id, kind: unitId, x, lane });
  } else if (unitId === 'classic-grave-buster') {
    let brokeHazardOrShield = false;
    const beforeCraters = battle.doomCraters.length;
    battle.doomCraters = battle.doomCraters.filter(c => Math.hypot(c.x - x, laneToZ(c.lane) - z) > meta.spellRadius + 0.6);
    if (battle.doomCraters.length < beforeCraters) brokeHazardOrShield = true;

    const beforeMires = battle.mires.length;
    battle.mires = battle.mires.filter(m => Math.hypot((m.x ?? x) - x, laneToZ(m.lane ?? lane) - z) > meta.spellRadius + 0.6);
    if (battle.mires.length < beforeMires) brokeHazardOrShield = true;

    const victims = enemiesInRadius(battle, team, x, z, meta.spellRadius);
    for (const foe of victims) {
      if (stripMagnetEquipment(battle, cameo, foe)) brokeHazardOrShield = true;
      for (const face of ['front', 'top', 'rear']) {
        const val = shieldValue(foe, face);
        if (val > 0) {
          absorbShield(foe, face, Math.min(val, 260));
          brokeHazardOrShield = true;
        }
      }
      battle.strike(cameo, foe, 165, {
        armorPiercing: true,
        status: EFFECTS.corrosion(4.0, { defenseReduction: 0.25 }),
      });
      hits++;
    }
    if (brokeHazardOrShield) {
      battle.energy[team] = Math.min(CARD_CLASH_CONFIG.maxEnergy, battle.energy[team] + 1);
      battle.emit('energyBurst', { id: cameo.id, team, unit: unitId, amount: 1, x, z, lane });
    }
    battle.emit('reserveImpact', { id: cameo.id, kind: unitId, x, lane });
  }

  return { id: cameo.id, hits };
}

export function playCard(battle, team, handIndex, x, z, rosterStatsFn) {
  const preview = cardPreviewAt(battle, team, handIndex, x, z);
  if (!preview.ok) return preview;

  const card = battle.hands[team][handIndex];
  const meta = getCardMeta(card);
  battle.energy[team] = Math.max(0, battle.energy[team] - preview.cost);
  const { drawn } = cycleHandSlot(battle, team, handIndex);
  battle.cardsPlayed[team] = (battle.cardsPlayed[team] ?? 0) + 1;
  const comboRes = comboCheck(battle.comboState?.[team], meta.tag, battle.time);
  if (battle.comboState) battle.comboState[team] = comboRes.state;
  const finishPlay = (result, extra = {}) => {
    let refund = comboRes.refund;
    const counter = extra.hits !== undefined && counterRefund(extra.hits) > 0;
    if (counter) refund += counterRefund(extra.hits);
    if (refund > 0) battle.energy[team] = Math.min(CARD_CLASH_CONFIG.maxEnergy, battle.energy[team] + refund);
    if (battle.clashStats) {
      recordCardPlay(battle.clashStats, team, meta.unit, { cost: preview.cost, mode: result.mode, combo: comboRes.combo, counter });
    }
    battle.emit('cardPlayed', {
      team,
      unit: meta.unit,
      name: meta.name,
      cost: preview.cost,
      rarity: meta.rarity,
      mode: result.mode,
      star: result.star ?? null,
      x: result.x ?? preview.x,
      z: result.z ?? preview.z,
    });
    if (comboRes.combo) battle.emit('cardCombo', { team, tag: meta.tag, tagName: meta.tagName, refund: comboRes.refund, x: preview.x, z: preview.z });
    if (counter) battle.emit('cardCounter', { team, unit: meta.unit, name: meta.name, hits: extra.hits, refund: counterRefund(extra.hits), x: preview.x, z: preview.z });
    return { ...result, combo: comboRes.combo, counter, refund };
  };

  if (preview.mode === 'evolve') {
    const u = battle.units.find(unit => unit.id === preview.targetUnitId && unit.hp > 0);
    if (!u) return { ok: false, message: '进化目标已退场' };
    const oldRatio = u.hp / Math.max(1, u.maxHp);
    u.star = preview.nextStar;
    const nextStats = rosterStatsFn(meta.unit, u.star, battle.balance);
    Object.assign(u, {
      damage: nextStats.damage,
      maxHp: nextStats.maxHp,
      interval: nextStats.interval,
      initialShield: nextStats.initialShield,
    });
    if (nextStats.speed !== undefined && u.type) u.speed = nextStats.speed;
    applyFactionTrait(u);
    u.hp = Math.min(u.maxHp, u.maxHp * oldRatio + u.maxHp * CARD_CLASH_CONFIG.evolveHealRatio);
    if ((nextStats.initialShield ?? 0) > (u.shield ?? 0)) {
      u.shield = Math.max(u.shield ?? 0, nextStats.initialShield);
    }
    u.rebirthLeft = 0;
    u.maxMp = unitMaxMp(u);
    if (u.maxMp > 0) {
      if (u.star >= 4) {
        u.mp = u.maxMp;
      } else {
        u.mp = Math.min(u.maxMp, (u.mp ?? 0) + Math.ceil(u.maxMp * CARD_CLASH_CONFIG.evolveMpGainRatio));
      }
      if (u.mp >= u.maxMp) {
        u.manaReadyToCast = true;
        battle.emit('manaFull', { id: u.id, team, kind: meta.unit, x: u.x, lane: u.lane, mp: u.mp, maxMp: u.maxMp });
      }
    }
    if (u.kind) syncPlantLayers(battle);
    computeSynergies(battle);
    const uz = u.z ?? laneToZ(u.lane);
    battle.emit('cardEvolve', {
      id: u.id,
      team,
      unit: meta.unit,
      star: u.star,
      x: u.x,
      z: uz,
      lane: u.lane,
    });
    battle.emit('merge', {
      id: u.id,
      x: u.x,
      lane: u.lane,
      fromId: u.id,
      fromX: u.x,
      fromLane: u.lane,
      star: u.star,
      kind: u.kind || 'nut',
      card: meta.unit,
      team,
    });
    return finishPlay({
      ok: true,
      mode: 'evolve',
      id: u.id,
      unit: meta.unit,
      star: u.star,
      x: u.x,
      z: uz,
      cost: preview.cost,
      drawn: drawn.unit,
    });
  }

  if (preview.mode === 'spell') {
    const res = executeSpellCard(battle, team, meta.unit, preview.x, preview.z, meta);
    computeSynergies(battle);
    return finishPlay({
      ok: true,
      mode: 'spell',
      id: res.id,
      unit: meta.unit,
      hits: res.hits,
      x: preview.x,
      z: preview.z,
      cost: preview.cost,
      drawn: drawn.unit,
    }, { hits: res.hits ?? 0 });
  }

  // Mode: 'deploy'
  const deployStar = deployStarFor(battle.energyStage, battle.phase);
  const u = battle.addUnit(team, meta.unit, deployStar, zToLane(preview.z), columnAt(preview.x));
  setUnitWorldPos(u, preview.x, preview.z, battle.arena);
  u.z = preview.z;
  applyFactionTrait(u);
  u.maxMp = unitMaxMp(u);
  u.mp = 0;
  lockSkillTimers(u);
  if (ECONOMY_ENERGY_BURSTS[meta.unit]) {
    u.clashEnergyClock = ECONOMY_ENERGY_BURSTS[meta.unit].interval * 0.45;
    u.clashSpawnedAt = battle.time;
  }
  if (u.kind) {
    u.terrainSupported = true;
    syncPlantLayers(battle);
    if (meta.unit === 'classic-garlic') startGarlic(battle, u);
  }
  computeSynergies(battle);
  applySpawnSynergyBonuses(battle, u);
  battle.emit('plant', {
    id: u.id,
    x: u.x,
    z: u.z,
    lane: u.lane,
    kind: u.kind || 'nut',
    card: meta.unit,
    zombieType: u.type,
    star: u.star,
    team,
  });
  battle.emit('cardDeploy', {
    id: u.id,
    team,
    unit: meta.unit,
    star: u.star,
    x: u.x,
    z: u.z,
    lane: u.lane,
    cost: preview.cost,
  });
  return finishPlay({
    ok: true,
    mode: 'deploy',
    id: u.id,
    unit: meta.unit,
    star: u.star,
    x: u.x,
    z: u.z,
    cost: preview.cost,
    drawn: drawn.unit,
  });
}

export function mulliganCard(battle, team, handIndex) {
  if (!battle.cardClash || !['combat', 'overtime'].includes(battle.phase)) {
    return { ok: false, message: '当前不能换牌' };
  }
  const hand = battle.hands?.[team];
  if (!Array.isArray(hand) || !Number.isInteger(handIndex) || handIndex < 0 || handIndex >= hand.length) {
    return { ok: false, message: '手牌槽位无效' };
  }
  const readyAt = battle.mulliganReadyAt?.[team] ?? 0;
  if (battle.time + 1e-6 < readyAt) {
    return { ok: false, message: `换牌冷却中（${(readyAt - battle.time).toFixed(1)}秒）` };
  }
  if ((battle.energy?.[team] ?? 0) + 1e-6 < CARD_CLASH_CONFIG.mulliganCost) {
    return { ok: false, message: `换牌需要 ${CARD_CLASH_CONFIG.mulliganCost}⚡ 灵能` };
  }
  battle.energy[team] = Math.max(0, battle.energy[team] - CARD_CLASH_CONFIG.mulliganCost);
  battle.mulliganReadyAt[team] = battle.time + CARD_CLASH_CONFIG.mulliganCooldown;
  const { oldUnit, drawn } = cycleHandSlot(battle, team, handIndex);
  battle.emit('cardMulligan', {
    team,
    handIndex,
    discarded: oldUnit,
    drawn: drawn.unit,
    cost: CARD_CLASH_CONFIG.mulliganCost,
  });
  return {
    ok: true,
    handIndex,
    discarded: oldUnit,
    drawn: drawn.unit,
    cooldown: CARD_CLASH_CONFIG.mulliganCooldown,
  };
}

export function castOverdrive(battle, team) {
  if (!battle.cardClash || !['combat', 'overtime'].includes(battle.phase)) {
    return { ok: false, message: '当前不能发动指挥官超载' };
  }
  const od = battle.overdrive?.[team];
  if (!od) return { ok: false, message: '阵营无效' };
  if (battle.time + 1e-6 < od.readyAt) {
    return { ok: false, message: `${od.name}冷却中（${Math.ceil(od.readyAt - battle.time)}秒）` };
  }
  if ((battle.energy?.[team] ?? 0) + 1e-6 < od.cost) {
    return { ok: false, message: `发动${od.name}需要 ${od.cost}⚡ 灵能` };
  }

  battle.energy[team] = Math.max(0, battle.energy[team] - od.cost);
  od.readyAt = battle.time + od.cooldown;
  od.activeUntil = battle.time + od.duration;
  od.cooldownLeft = od.cooldown;
  od.active = true;
  od.casts += 1;

  const allies = battle.units.filter(
    u => u.team === team && u.hp > 0 && !u.spellCameo && !u.jackRetreat,
  );
  for (const u of allies) {
    if (team === 'plants') {
      u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.22);
      battle.applyStatus(
        u,
        EFFECTS.barrier(od.duration, {
          capacity: Math.round(u.maxHp * 0.20 + 65),
          source: u.id,
          feedback: 'overdriveSolar',
        }),
      );
      battle.applyStatus(
        u,
        EFFECTS.frenzy(od.duration, {
          attackRate: 0.30,
          frenzyStyle: 'overdrive',
          source: u.id,
        }),
      );
    } else {
      battle.applyStatus(
        u,
        EFFECTS.barrier(od.duration, {
          capacity: Math.round(u.maxHp * 0.22 + 70),
          source: u.id,
          feedback: 'overdriveHorn',
        }),
      );
      battle.applyStatus(
        u,
        EFFECTS.moveHaste(od.duration, {
          moveRate: 0.35,
          source: u.id,
        }),
      );
      battle.applyStatus(
        u,
        EFFECTS.frenzy(od.duration, {
          attackRate: 0.35,
          moveRate: 0.35,
          frenzyStyle: 'overdrive',
          source: u.id,
        }),
      );
    }
  }

  battle.emit('overdriveCast', {
    team,
    id: od.id,
    name: od.name,
    duration: od.duration,
    buffedCount: allies.length,
  });
  return { ok: true, name: od.name, buffedCount: allies.length, cooldown: od.cooldown };
}

export function sendEmote(battle, team, emoteId) {
  if (!['plants', 'zombies'].includes(team)) return { ok: false, message: '阵营无效' };
  const readyAt = battle.emoteReadyAt?.[team] ?? 0;
  if (battle.time + 1e-6 < readyAt && battle.time > 0) {
    return { ok: false, message: '表情发送过于频繁' };
  }
  const found = PVP_EMOTES.find(e => e.id === emoteId) ?? PVP_EMOTES[0];
  if (battle.emoteReadyAt) battle.emoteReadyAt[team] = battle.time + 0.75;
  const payload = {
    id: found.id,
    emoteId: found.id,
    team,
    icon: found.icon,
    label: found.label,
    text: found.text,
    at: battle.time ?? 0,
  };
  battle.lastEmote = payload;
  battle.emit('emote', payload);
  return { ok: true, emote: payload };
}

export function hitFortress(battle, attackerTeam, sector, rawAmount, opts = {}) {
  if (!battle.cardClash || battle.phase === 'finished') return false;
  const amount = Math.max(0, Number(rawAmount) || 0);
  if (amount <= 0) return false;

  const defenderTeam = opposite(attackerTeam);
  const defFort = battle.fortress?.[defenderTeam];
  const attFort = battle.fortress?.[attackerTeam];
  if (!defFort || !attFort) return false;

  const clampedSector = Math.max(0, Math.min(2, Number.isInteger(sector) ? sector : 1));
  const tower = !opts.targetCore ? defFort.towers[clampedSector] : null;

  const credit = applied => {
    if (!battle.clashStats || !(applied > 0)) return;
    const src = opts.source != null ? battle.units.find(u => u.id === opts.source) : null;
    recordDamage(battle.clashStats, attackerTeam, src ? (src.kind ?? src.type) : opts.card ?? null, applied, { structure: true });
  };

  if (tower && tower.alive) {
    if (amount < tower.hp - 1e-6) {
      credit(amount);
      tower.hp = Math.max(0, tower.hp - amount);
      battle.emit('fortressHit', {
        team: defenderTeam,
        attackerTeam,
        target: 'tower',
        sector: clampedSector,
        hp: tower.hp,
        maxHp: tower.maxHp,
        amount: Math.round(amount),
        x: tower.x,
        z: tower.z,
        source: opts.source ?? null,
      });
      return true;
    }

    const overflow = Math.max(0, amount - tower.hp);
    credit(tower.hp);
    if (battle.clashStats) battle.clashStats.teams[attackerTeam].towersDestroyed++;
    tower.hp = 0;
    tower.alive = false;
    attFort.crowns = Math.min(4, attFort.crowns + 1);
    battle.crowns[attackerTeam] = attFort.crowns;
    battle.scores[attackerTeam] = attFort.crowns;
    battle.energy[attackerTeam] = Math.min(
      CARD_CLASH_CONFIG.maxEnergy,
      (battle.energy[attackerTeam] ?? 0) + CARD_CLASH_CONFIG.towerKillEnergyBonus,
    );

    battle.emit('fortressHit', {
      team: defenderTeam,
      attackerTeam,
      target: 'tower',
      sector: clampedSector,
      hp: 0,
      maxHp: tower.maxHp,
      amount: Math.round(amount),
      x: tower.x,
      z: tower.z,
      source: opts.source ?? null,
    });
    battle.emit('towerDestroyed', {
      team: defenderTeam,
      attackerTeam,
      sector: clampedSector,
      towerName: tower.name,
      crowns: attFort.crowns,
      energyBonus: CARD_CLASH_CONFIG.towerKillEnergyBonus,
      x: tower.x,
      z: tower.z,
    });

    if (battle.phase === 'overtime') {
      battle.finish(attackerTeam, `绝杀加时 · 率先攻破${tower.name}夺冠获胜！`);
      return true;
    }

    if (overflow > 1e-4 && defFort.coreAlive) {
      return hitFortress(battle, attackerTeam, 1, overflow, { ...opts, targetCore: true });
    }
    return true;
  }

  if (defFort.coreAlive) {
    credit(Math.min(amount, defFort.coreHp));
    defFort.coreHp = Math.max(0, defFort.coreHp - amount);
    battle.emit('fortressHit', {
      team: defenderTeam,
      attackerTeam,
      target: 'core',
      sector: 1,
      hp: defFort.coreHp,
      maxHp: defFort.coreMaxHp,
      amount: Math.round(amount),
      x: defFort.coreX,
      z: defFort.coreZ,
      source: opts.source ?? null,
    });
    if (defFort.coreHp <= 1e-6) {
      defFort.coreHp = 0;
      defFort.coreAlive = false;
      attFort.crowns = 4;
      battle.crowns[attackerTeam] = 4;
      battle.scores[attackerTeam] = 4;
      battle.emit('coreDestroyed', {
        team: defenderTeam,
        attackerTeam,
        crowns: 4,
        x: defFort.coreX,
        z: defFort.coreZ,
      });
      battle.emit('towerDestroyed', {
        team: defenderTeam,
        attackerTeam,
        sector: 'core',
        core: true,
        towerName: defenderTeam === 'plants' ? '植物主基地核心' : '僵尸主基地核心',
        crowns: 4,
        x: defFort.coreX,
        z: defFort.coreZ,
      });
      battle.finish(attackerTeam, '摧毁敌方主基地核心 · 四冠绝杀！');
    } else {
      maybeTriggerCoreRage(battle, defenderTeam);
    }
    return true;
  }
  return false;
}

// Comeback (核心怒吼): the first time a core drops to ≤50% it erupts, blasting nearby attackers.
export function maybeTriggerCoreRage(battle, team) {
  const fort = battle.fortress?.[team];
  if (!fort || !fort.coreAlive || battle.coreRageUsed?.[team]) return false;
  if (fort.coreHp / Math.max(1, fort.coreMaxHp) > CLASH_RULES.coreRageRatio + 1e-9) return false;
  battle.coreRageUsed[team] = true;
  const foes = battle.units.filter(u => {
    if (u.team === team || u.hp <= 0 || u.spellCameo || u.jackRetreat) return false;
    const uz = u.z ?? laneToZ(u.lane);
    return Math.hypot(u.x - fort.coreX, uz - fort.coreZ) <= CLASH_RULES.coreRageRadius;
  });
  for (const foe of foes) {
    battle.settleHit(foe, { amount: CLASH_RULES.coreRageDamage, source: -98, sourceTeam: team, front: true, trueDamage: true });
    if (foe.hp > 0) battle.applyStatus(foe, EFFECTS.stun(1.2, { source: -98 }));
  }
  battle.emit('coreRage', { team, hits: foes.length, x: fort.coreX, z: fort.coreZ, radius: CLASH_RULES.coreRageRadius });
  return true;
}

function siegeMultiplierFor(battle, u) {
  const meta = getCardMeta(u.kind ?? u.type);
  const siegeTier = battle.synergyMap?.[u.team]?.siege?.tier ?? 0;
  if (meta?.tag === 'siege' && siegeTier > 0) {
    return siegeTier >= 2 ? 1.42 : 1.22;
  }
  return 1;
}

function steerTowardPoint2D(battle, u, tx, tz, dt) {
  const speed = autoMoveSpeed(u) * battle.statuses.movementFactor(u);
  if (speed <= 0 || !battle.canMove(u)) return;
  const uz = u.z ?? laneToZ(u.lane);
  const dx = tx - u.x;
  const dz = tz - uz;
  const dist = Math.hypot(dx, dz);
  if (dist <= 0.2) return;

  let vx = dx / dist;
  let vz = dz / dist;
  const myR = unitBodyRadius(u);
  const myLayer = unitLayer(u);
  let sepX = 0;
  let sepZ = 0;
  for (const other of battle.units) {
    if (other === u || other.hp <= 0 || other.spellCameo || other.jackRetreat) continue;
    const ozPos = other.z ?? laneToZ(other.lane);
    const ox = u.x - other.x;
    const oz = uz - ozPos;
    const od = Math.hypot(ox, oz);
    const minSep = myR + unitBodyRadius(other) + 0.12;
    if (od < minSep && od > 1e-4 && unitLayer(other) === myLayer) {
      const push = (minSep - od) / minSep;
      sepX += (ox / od) * push * 1.35;
      sepZ += (oz / od) * push * 1.35;
    }
  }
  let mvX = vx + sepX;
  let mvZ = vz + sepZ;
  const len = Math.hypot(mvX, mvZ);
  if (len > 1e-5) {
    mvX /= len;
    mvZ /= len;
  }
  const stepDist = Math.min(dist, speed * dt);
  setUnitWorldPos(u, u.x + mvX * stepDist, uz + mvZ * stepDist, battle.arena);
  u.z = laneToZ(u.lane);
  if (Math.abs(dx) > 0.05) u.direction = Math.sign(dx);
  u.mode = 'walk';
}

function fireFortressProjectile(battle, u, struct, damage, sector) {
  const uz = u.z ?? laneToZ(u.lane);
  const dx = struct.x - u.x;
  const dz = struct.z - uz;
  const dist = Math.max(0.05, Math.hypot(dx, dz));
  const speed = 9.2;
  const vx = (dx / dist) * speed;
  const vz = (dz / dist) * speed;
  const kind = u.kind ?? u.type;
  const shot = {
    id: battle.nextId++,
    source: u.id,
    team: u.team,
    direction: Math.sign(dx) || u.direction,
    attack: battle.attackContext(u),
    lifted: false,
    kind: u.abilityId || kind,
    star: u.star,
    mode: 'autoBolt',
    lane: u.lane,
    startLane: u.lane,
    targetLane: zToLane(struct.z),
    x: u.x,
    startX: u.x,
    z: uz,
    startZ: uz,
    vx,
    vz,
    targetX: struct.x,
    targetZ: struct.z,
    t: 0,
    duration: Math.max(0.24, dist / speed),
    damage,
    normalAttack: true,
    maxDistance: dist + 1.2,
    fortressShot: true,
    fortressSector: sector,
    fortressCore: Boolean(struct.isCore),
  };
  u.mouthAttackAt = battle.time;
  battle.projectiles.push(shot);
  battle.emit('attack', { id: u.id, x: u.x, lane: u.lane, kind: shot.kind, star: u.star });
  battle.emit('fire', { ...shot });
}

export function stepFortressProjectiles(battle) {
  for (const s of battle.projectiles) {
    if (s.done || !s.fortressShot) continue;
    const distToGoal = Math.hypot((s.targetX ?? 0) - s.x, (s.targetZ ?? 0) - (s.z ?? laneToZ(s.lane)));
    const crossedEdge =
      s.team === 'plants' ? s.x >= (s.targetX ?? BOARD_MAX_X) - 0.35 : s.x <= (s.targetX ?? BOARD_MIN_X) + 0.35;
    if (distToGoal <= 0.55 || crossedEdge) {
      hitFortress(battle, s.team, s.fortressSector ?? 1, s.damage, {
        source: s.source,
        targetCore: Boolean(s.fortressCore),
      });
      s.done = true;
    }
  }
  battle.projectiles = battle.projectiles.filter(s => !s.done);
}

function stepDefensiveTowers(battle, dt) {
  for (const team of ['plants', 'zombies']) {
    const fort = battle.fortress[team];
    const foeTeam = opposite(team);
    const dir = team === 'plants' ? 1 : -1;

    for (const tower of fort.towers) {
      if (!tower.alive) continue;
      tower.cooldown = Math.max(0, (tower.cooldown ?? 0) - dt);
      if (tower.cooldown > 1e-6) continue;
      let target = null;
      let bestDist = Infinity;
      for (const foe of battle.units) {
        if (foe.team !== foeTeam || foe.hp <= 0 || foe.spellCameo || foe.jackRetreat) continue;
        const fz = foe.z ?? laneToZ(foe.lane);
        if (Math.abs(fz - tower.z) > 2.35) continue;
        const d = Math.hypot(foe.x - tower.x, fz - tower.z);
        if (d <= CARD_CLASH_CONFIG.towerDefenseRange && d < bestDist) {
          target = foe;
          bestDist = d;
        }
      }
      if (target) {
        tower.cooldown = CARD_CLASH_CONFIG.towerDefenseInterval;
        const fz = target.z ?? laneToZ(target.lane);
        const dx = target.x - tower.x;
        const dz = fz - tower.z;
        const len = Math.max(0.05, Math.hypot(dx, dz));
        const speed = 10.5;
        const shot = {
          id: battle.nextId++,
          source: -10 - tower.sector,
          team,
          direction: dir,
          attack: { source: -10 - tower.sector, targetTeam: foeTeam, melee: false, airborne: isAirborne(target, battle.time) },
          kind: team === 'plants' ? 'pea' : 'classic-dr-zomboss',
          star: 2,
          mode: 'autoBolt',
          lane: zToLane(tower.z),
          startLane: zToLane(tower.z),
          targetLane: target.lane,
          x: tower.x,
          startX: tower.x,
          z: tower.z,
          startZ: tower.z,
          vx: (dx / len) * speed,
          vz: (dz / len) * speed,
          targetId: target.id,
          targetX: target.x,
          targetZ: fz,
          t: 0,
          duration: Math.max(0.18, len / speed),
          damage: CARD_CLASH_CONFIG.towerDefenseDamage,
          normalAttack: false,
          maxDistance: CARD_CLASH_CONFIG.towerDefenseRange + 1.5,
          towerGuardianShot: true,
        };
        battle.projectiles.push(shot);
        battle.emit('towerAttack', { team, sector: tower.sector, targetId: target.id, x: tower.x, z: tower.z });
      }
    }

    // Main Core guardian activates once any Sector Tower falls or Core is damaged!
    const coreActivated = fort.coreHp < fort.coreMaxHp || fort.towers.some(t => !t.alive);
    if (fort.coreAlive && coreActivated) {
      fort.coreCooldown = Math.max(0, (fort.coreCooldown ?? 0) - dt);
      if (fort.coreCooldown <= 1e-6) {
        let target = null;
        let bestDist = Infinity;
        for (const foe of battle.units) {
          if (foe.team !== foeTeam || foe.hp <= 0 || foe.spellCameo || foe.jackRetreat) continue;
          const fz = foe.z ?? laneToZ(foe.lane);
          const d = Math.hypot(foe.x - fort.coreX, fz - fort.coreZ);
          if (d <= CARD_CLASH_CONFIG.towerDefenseRange + 1.0 && d < bestDist) {
            target = foe;
            bestDist = d;
          }
        }
        if (target) {
          fort.coreCooldown = 1.25;
          battle.settleHit(target, {
            amount: 42,
            source: -99,
            sourceTeam: team,
            front: true,
            projectile: true,
          });
          battle.emit('towerAttack', { team, sector: 'core', core: true, targetId: target.id, x: fort.coreX, z: fort.coreZ });
        }
      }
    }
  }
}

function applyUnitSynergyAura(battle, u, dt) {
  const meta = getCardMeta(u.kind ?? u.type);
  if (!meta) return;
  const syn = battle.synergyMap?.[u.team];
  if (!syn) return;

  if (meta.tag === 'bastion' && syn.bastion) {
    const regenRate = syn.bastion.tier >= 2 ? 0.03 : 0.015;
    const red = syn.bastion.tier >= 2 ? 0.28 : 0.15;
    u.hp = Math.min(u.maxHp, u.hp + u.maxHp * regenRate * dt);
    if (!statusOf(u, 'damageReduction', battle.time)) {
      battle.applyStatus(u, EFFECTS.damageReduction(1.6, { reduction: red, source: u.id }));
    }
  } else if (meta.tag === 'siege' && syn.siege?.tier >= 2) {
    if (!statusOf(u, 'damageReduction', battle.time)) {
      battle.applyStatus(u, EFFECTS.damageReduction(1.6, { reduction: 0.18, source: u.id }));
    }
  }

  if (meta.tag === 'striker' && syn.striker) {
    const rate = syn.striker.tier >= 2 ? 0.32 : 0.16;
    if (!u.statuses?.some(s => s.kind === 'frenzy' && s.frenzyStyle === 'synergyStriker' && s.until > battle.time + 0.2)) {
      battle.applyStatus(u, EFFECTS.frenzy(1.5, { attackRate: rate, frenzyStyle: 'synergyStriker', source: u.id }));
    }
  } else if (meta.tag === 'shadow' && syn.shadow) {
    const dmgBonus = Math.round(u.damage * (syn.shadow.tier >= 2 ? 0.32 : 0.16));
    const mv = syn.shadow.tier >= 2 ? 0.24 : 0.12;
    if (!u.statuses?.some(s => s.kind === 'frenzy' && s.frenzyStyle === 'synergyShadow' && s.until > battle.time + 0.2)) {
      battle.applyStatus(
        u,
        EFFECTS.frenzy(1.5, { attackBonus: dmgBonus, moveRate: mv, frenzyStyle: 'synergyShadow', source: u.id }),
      );
    }
  } else if (meta.tag === 'carnival' && syn.carnival) {
    const boost = syn.carnival.tier >= 2 ? 0.28 : 0.15;
    if (!u.statuses?.some(s => s.kind === 'frenzy' && s.frenzyStyle === 'synergyCarnival' && s.until > battle.time + 0.2)) {
      battle.applyStatus(
        u,
        EFFECTS.frenzy(1.5, { attackRate: boost, moveRate: boost, frenzyStyle: 'synergyCarnival', source: u.id }),
      );
    }
  }
}

function tickEconomyEnergyPlant(battle, u, dt) {
  const key = u.kind;
  const spec = key && ECONOMY_ENERGY_BURSTS[key];
  if (!spec || u.hp <= 0 || u.spellCameo) return;
  u.clashEnergyClock = (u.clashEnergyClock ?? 0) + dt;
  if (u.clashEnergyClock < spec.interval) return;
  u.clashEnergyClock -= spec.interval;

  const mature = spec.growAfter && battle.time - (u.clashSpawnedAt ?? 0) >= spec.growAfter;
  const base = mature ? spec.matureAmount : spec.amount;
  const rawGain = Math.min(1.6, base + (u.star - 1) * (spec.starBonus ?? 0.12));
  const amount = Number(rawGain.toFixed(2));
  battle.energy[u.team] = Math.min(CARD_CLASH_CONFIG.maxEnergy, (battle.energy[u.team] ?? 0) + amount);
  gainClashMana(battle, u, 8);
  battle.emit('energyBurst', {
    id: u.id,
    team: u.team,
    unit: key,
    amount,
    x: u.x,
    z: u.z ?? laneToZ(u.lane),
    lane: u.lane,
  });
  battle.emit('classicPlantAction', {
    id: u.id,
    kind: key,
    x: u.x,
    lane: u.lane,
    label: '灵能',
    amount,
  });
}

function targetEnemyFortressInSector(battle, team, sector) {
  const foeFort = battle.fortress?.[opposite(team)];
  if (!foeFort) return null;
  const tower = foeFort.towers[sector];
  if (tower && tower.alive) return { isCore: false, sector, x: tower.x, z: tower.z, hp: tower.hp };
  if (foeFort.coreAlive) return { isCore: true, sector: 1, x: foeFort.coreX, z: foeFort.coreZ, hp: foeFort.coreHp };
  return null;
}

export function stepCardClashUnit(battle, u, dt, runNativeUnit) {
  if (u.spellCameo) {
    if (battle.time >= (u.spellCameoUntil ?? 0)) {
      u.hp = 0;
      u.skipBoardOccupancy = true;
    }
    return;
  }
  if (u.hp <= 0) return;

  u.z = laneToZ(u.lane);
  applyUnitSynergyAura(battle, u, dt);
  tickEconomyEnergyPlant(battle, u, dt);

  const range = autoAttackRange(u);
  const melee = usesAutoMelee(u);
  const [inRangeEnemy, anyEnemy] = findNearestAutoEnemyPair(battle, u, range, melee);
  const uz = u.z;
  const sector = sectorOfZ(uz);
  const struct = targetEnemyFortressInSector(battle, u.team, sector);
  const forwardDir = u.team === 'plants' ? 1 : -1;

  // Check if an enemy unit is nearby / blocking ahead in the same or adjacent sector
  const distToStruct = struct ? Math.hypot(struct.x - u.x, struct.z - uz) : Infinity;
  const hasCloserEnemyToChase =
    anyEnemy &&
    (anyEnemy.distance <= Math.min(4.6, distToStruct - 0.35) ||
      (sectorOfZ(anyEnemy.target.z ?? laneToZ(anyEnemy.target.lane)) === sector &&
        (anyEnemy.target.x - u.x) * forwardDir > -0.6));

  const busyWithUnitCombat =
    Boolean(u.basicMelee) ||
    Boolean(u.manaWindup) ||
    isCastingSkill(u) ||
    Boolean(inRangeEnemy) ||
    (autoMoveSpeed(u) > 0 && Boolean(hasCloserEnemyToChase));

  if (busyWithUnitCombat) {
    // Enable auto-mana gain cleanly inside the synchronous stepAutoChessUnit call!
    const prevAuto = battle.autoChess;
    const prevMp = u.mp ?? 0;
    battle.autoChess = true;
    try {
      stepAutoChessUnit(battle, u, dt, runNativeUnit);
    } finally {
      battle.autoChess = prevAuto;
    }
    if ((u.mp ?? 0) > prevMp) {
      const strikerTier = battle.synergyMap?.[u.team]?.striker?.tier ?? 0;
      const meta = getCardMeta(u.kind ?? u.type);
      if (strikerTier >= 2 && meta?.tag === 'striker') {
        const maxMp = u.maxMp ?? unitMaxMp(u);
        u.mp = Math.min(maxMp, (u.mp ?? 0) + 3);
        if (u.mp >= maxMp) u.manaReadyToCast = true;
      }
    }
    u.z = laneToZ(u.lane);
    return;
  }

  // No blocking enemy unit: march toward or bombard the opposing Sector Tower / Main Core!
  if (!struct || statusOf(u, 'timeStop', battle.time)) return;
  if (u.jackRetreat || u.rebirthLeft > 0 || u.vineSwallow || u.grabbedBy || u.chargeHeldBy || u.knockFlight) return;

  u.basicCooldown = Math.max(0, (u.basicCooldown ?? 0) - dt * attackRate(u, battle.time, true));
  const moveSpeed = autoMoveSpeed(u);

  if (moveSpeed > 0) {
    const atEnemyEdge = u.team === 'plants' ? u.x >= BOARD_MAX_X - 1.15 : u.x <= BOARD_MIN_X + 1.15;
    const strikeReach = Math.max(1.15, Math.min(range, 5.8)) + unitBodyRadius(u) + 0.55;
    if (distToStruct <= strikeReach || atEnemyEdge) {
      u.direction = forwardDir;
      if (u.basicCooldown <= 1e-8 && battle.canBasicAttack(u)) {
        u.basicCooldown = autoBasicInterval(u);
        const dmg = battle.damage(u) * siegeMultiplierFor(battle, u);
        if (melee) {
          u.mode = 'bite';
          battle.emit('attack', { id: u.id, x: u.x, lane: u.lane, kind: u.kind ?? u.type, star: u.star, basicMelee: true });
          hitFortress(battle, u.team, sector, dmg, { source: u.id, targetCore: struct.isCore });
          gainClashMana(battle, u);
        } else {
          fireFortressProjectile(battle, u, struct, dmg, sector);
          gainClashMana(battle, u);
        }
      } else {
        u.mode = 'idle';
      }
    } else {
      steerTowardPoint2D(battle, u, struct.x, struct.z, dt);
    }
    return;
  }

  // Rooted ranged / siege plant with clear sector ahead: fire breakthrough / siege shots at enemy Tower/Core!
  if ((u.damage ?? 0) > 0 && range >= 3.0 && battle.canBasicAttack(u)) {
    u.direction = forwardDir;
    if (u.basicCooldown <= 1e-8) {
      u.basicCooldown = autoBasicInterval(u) * 1.15;
      const inDirectRange = distToStruct <= range + 0.85 + (FACTION_TRAITS[u.team]?.siegeReach ?? 0);
      if (!inDirectRange) return;
      const factor = 0.5;
      const dmg = battle.damage(u) * factor * siegeMultiplierFor(battle, u);
      fireFortressProjectile(battle, u, struct, dmg, sector);
      if (inDirectRange) gainClashMana(battle, u, 5);
    }
  }
}

function minAliveStructureRatio(fort) {
  const ratios = [];
  for (const t of fort.towers) {
    if (t.alive) ratios.push(t.hp / Math.max(1, t.maxHp));
  }
  if (fort.coreAlive) ratios.push(fort.coreHp / Math.max(1, fort.coreMaxHp));
  return ratios.length ? Math.min(...ratios) : 0;
}

function totalRemainingFortressHp(fort) {
  let sum = fort.coreAlive ? fort.coreHp : 0;
  for (const t of fort.towers) if (t.alive) sum += t.hp;
  return sum;
}

function resolveOvertimeTiebreaker(battle) {
  const pCrowns = battle.fortress.plants.crowns;
  const zCrowns = battle.fortress.zombies.crowns;
  if (pCrowns !== zCrowns) {
    const winner = pCrowns > zCrowns ? 'plants' : 'zombies';
    battle.finish(winner, `加时结束 · 皇冠数 ${pCrowns} : ${zCrowns} 获胜`);
    return;
  }
  // Lowest single damaged surviving Tower/Core HP%: whoever left the opponent with a lower % structure wins!
  const pLowest = minAliveStructureRatio(battle.fortress.plants);
  const zLowest = minAliveStructureRatio(battle.fortress.zombies);
  if (Math.abs(pLowest - zLowest) > 1e-5) {
    const winner = pLowest > zLowest ? 'plants' : 'zombies';
    battle.finish(
      winner,
      `决胜加时裁定 · 最残防线血量比（植物 ${Math.round(pLowest * 100)}% vs 僵尸 ${Math.round(zLowest * 100)}%）`,
    );
    return;
  }
  const pFortHp = totalRemainingFortressHp(battle.fortress.plants);
  const zFortHp = totalRemainingFortressHp(battle.fortress.zombies);
  if (Math.abs(pFortHp - zFortHp) > 1e-4) {
    const winner = pFortHp > zFortHp ? 'plants' : 'zombies';
    battle.finish(winner, `决胜加时裁定 · 堡垒总剩余生命（${Math.ceil(pFortHp)} vs ${Math.ceil(zFortHp)}）`);
    return;
  }
  const pBoard = battle.totalHp('plants');
  const zBoard = battle.totalHp('zombies');
  if (Math.abs(pBoard - zBoard) > 1e-4) {
    battle.finish(pBoard > zBoard ? 'plants' : 'zombies', '决胜加时裁定 · 场上存活部队总生命优势');
    return;
  }
  battle.finish('draw', '四分钟激战旗鼓相当 · 双方平局');
}

export function stepCardClashClockAndEnergy(battle, dt) {
  const prevTime = battle.time;
  const maxTime =
    battle.phase === 'overtime' ? CARD_CLASH_CONFIG.totalMaxDuration : CARD_CLASH_CONFIG.regularDuration;
  const stepDt = Math.min(dt, Math.max(0, maxTime - prevTime));
  battle.time += stepDt;
  battle.garlicTime += stepDt;

  // Stage transitions & banner events:
  // 0:00 - 1:30 normal (1.25/s), 1:30 - 2:30 surge (2.5/s), 2:30 - 3:00 overdrive (3.5/s), 3:00 - 4:00 overtime (3.5/s)
  if (battle.phase === 'overtime') {
    battle.energyStage = 'overtime';
    battle.energyStageLabel = '⚡ 绝杀加时';
    battle.energyMultiplier = 3;
    battle.energyRate = CARD_CLASH_CONFIG.energyRates.overtime;
    battle.matchTimeLeft = Math.max(0, CARD_CLASH_CONFIG.totalMaxDuration - battle.time);
  } else if (battle.time >= CARD_CLASH_CONFIG.overdriveStageAt) {
    if (prevTime < CARD_CLASH_CONFIG.overdriveStageAt) {
      battle.emit('energyOverdrive', {
        stage: 'overdrive',
        rate: CARD_CLASH_CONFIG.energyRates.overdrive,
        multiplier: 3,
        label: '3× 决胜超载',
      });
    }
    battle.energyStage = 'overdrive';
    battle.energyStageLabel = '3× 决胜超载';
    battle.energyMultiplier = 3;
    battle.energyRate = CARD_CLASH_CONFIG.energyRates.overdrive;
    battle.matchTimeLeft = Math.max(0, CARD_CLASH_CONFIG.regularDuration - battle.time);
  } else if (battle.time >= CARD_CLASH_CONFIG.surgeAt) {
    if (prevTime < CARD_CLASH_CONFIG.surgeAt) {
      battle.emit('energySurge', {
        stage: 'surge',
        rate: CARD_CLASH_CONFIG.energyRates.surge,
        multiplier: 2,
        label: '2× 双倍灵能狂潮',
      });
    }
    battle.energyStage = 'surge';
    battle.energyStageLabel = '2× 双倍灵能狂潮';
    battle.energyMultiplier = 2;
    battle.energyRate = CARD_CLASH_CONFIG.energyRates.surge;
    battle.matchTimeLeft = Math.max(0, CARD_CLASH_CONFIG.regularDuration - battle.time);
  } else {
    battle.energyStage = 'normal';
    battle.energyStageLabel = '1× 常规交锋';
    battle.energyMultiplier = 1;
    battle.energyRate = CARD_CLASH_CONFIG.energyRates.normal;
    battle.matchTimeLeft = Math.max(0, CARD_CLASH_CONFIG.regularDuration - battle.time);
  }
  battle.phaseTimeLeft = battle.matchTimeLeft;

  // Continuous float Energy regeneration (+ Carnival synergy bonus!)
  computeSynergies(battle);
  for (const team of ['plants', 'zombies']) {
    const carnivalTier = battle.synergyMap[team]?.carnival?.tier ?? 0;
    const synBonus = carnivalTier >= 2 ? 0.32 : carnivalTier === 1 ? 0.15 : 0;
    const foe = opposite(team);
    const bonus = comebackBonus(battle.fortress[team].crowns, battle.fortress[foe].crowns);
    if (battle.comeback && bonus > (battle.comeback[team] ?? 0) + 1e-9) {
      battle.emit('comeback', { team, bonus, label: `逆境之怒 · 灵能回复 +${Math.round(bonus * 100)}%` });
    }
    if (battle.comeback) battle.comeback[team] = bonus;
    const rate = (battle.energyRate + synBonus) * (1 + bonus);
    battle.energy[team] = Math.min(CARD_CLASH_CONFIG.maxEnergy, (battle.energy[team] ?? 0) + rate * stepDt);

    const od = battle.overdrive[team];
    if (od) {
      od.cooldownLeft = Math.max(0, od.readyAt - battle.time);
      od.active = battle.time < od.activeUntil;
    }
  }

  stepDefensiveTowers(battle, stepDt);
  return stepDt;
}

export function checkCardClashMatchTransition(battle) {
  if (!battle.cardClash || battle.phase === 'finished') return;
  computeSynergies(battle);

  if (battle.phase === 'combat' && battle.time >= CARD_CLASH_CONFIG.regularDuration - 1e-8) {
    const pCrowns = battle.fortress.plants.crowns;
    const zCrowns = battle.fortress.zombies.crowns;
    if (pCrowns !== zCrowns) {
      const winner = pCrowns > zCrowns ? 'plants' : 'zombies';
      battle.finish(winner, `常规时间结束 · 皇冠比分 ${pCrowns} : ${zCrowns} 获胜！`);
      return;
    }
    battle.phase = 'overtime';
    battle.energyStage = 'overtime';
    battle.energyStageLabel = '⚡ 绝杀加时';
    battle.energyMultiplier = 3;
    battle.energyRate = CARD_CLASH_CONFIG.energyRates.overtime;
    battle.matchTimeLeft = CARD_CLASH_CONFIG.overtimeDuration;
    battle.phaseTimeLeft = CARD_CLASH_CONFIG.overtimeDuration;
    battle.emit('overtimeStart', {
      duration: CARD_CLASH_CONFIG.overtimeDuration,
      rate: CARD_CLASH_CONFIG.energyRates.overtime,
      label: '⚡ 绝杀加时 · 下一冠直接获胜！',
    });
    return;
  }

  if (battle.phase === 'overtime' && battle.time >= CARD_CLASH_CONFIG.totalMaxDuration - 1e-8) {
    resolveOvertimeTiebreaker(battle);
  }
}

// === SMART REAL-TIME TACTICAL CARD AI ===
export function stepCardClashAI(battle, rosterStatsFn, team = battle.aiTeam) {
  if (!battle.cardClash || !team || !['combat', 'overtime'].includes(battle.phase)) return;
  battle.clashAiStates ??= {};
  const aiState = (battle.clashAiStates[team] ??= { nextThinkAt: 0.75 + (team === 'plants' ? 0.2 : 0), lastEmoteAt: -20 });
  if (battle.time < aiState.nextThinkAt) return;
  aiState.nextThinkAt = battle.time + (battle.energyMultiplier >= 2 ? 0.55 : 0.82);

  const hand = battle.hands[team];
  if (!hand?.length) return;
  const energy = battle.energy[team] ?? 0;
  const foeTeam = opposite(team);
  const ownUnits = battle.units.filter(u => u.team === team && u.hp > 0 && !u.spellCameo && !u.jackRetreat);
  const foeUnits = battle.units.filter(u => u.team === foeTeam && u.hp > 0 && !u.spellCameo && !u.jackRetreat);

  // Measure sector threats (enemies crossing or nearing AI's side)
  const sectorThreats = [0, 0, 0];
  for (const foe of foeUnits) {
    const s = sectorOfZ(foe.z ?? laneToZ(foe.lane));
    const deepInOurSide = team === 'plants' ? foe.x < BOARD_MID_X + 0.5 : foe.x > BOARD_MID_X - 0.5;
    const mobile = autoMoveSpeed(foe) > 0;
    sectorThreats[s] += (deepInOurSide ? 2.2 : mobile ? 1.0 : 0.25) * (1 + (foe.star - 1) * 0.45);
  }
  const urgentSector = [0, 1, 2].sort((a, b) => sectorThreats[b] - sectorThreats[a])[0];
  const urgentDefense = sectorThreats[urgentSector] >= 2.2;

  // 1. Tactical Commander Overdrive when clashing with 3+ units or defending heavy push!
  const od = battle.overdrive[team];
  if (
    od &&
    battle.time >= od.readyAt &&
    energy >= od.cost + (urgentDefense ? 0 : 2) &&
    ownUnits.length >= 3 &&
    foeUnits.length >= 2
  ) {
    if (castOverdrive(battle, team).ok) {
      if (battle.time - aiState.lastEmoteAt > 18 && battle.rng() < 0.45) {
        aiState.lastEmoteAt = battle.time;
        sendEmote(battle, team, 'charge');
      }
      return;
    }
  }

  // 2. High-value Spell Counterplay against clusters or high-star enemy carries!
  for (let i = 0; i < hand.length; i++) {
    const meta = getCardMeta(hand[i]);
    if (!meta || meta.category !== 'spell' || energy + 1e-6 < meta.cost) continue;

    if (meta.unit === 'classic-coffee-bean') {
      const disabledAlly = ownUnits.find(u => statusOf(u, 'freeze', battle.time) || statusOf(u, 'stun', battle.time));
      const target = disabledAlly ?? (ownUnits.length >= 3 ? ownUnits[0] : null);
      if (target) {
        playCard(battle, team, i, target.x, target.z ?? laneToZ(target.lane), rosterStatsFn);
        return;
      }
      continue;
    }

    if (team === 'zombies' && (meta.unit === 'classic-digger-zombie' || meta.unit === IMP_ZOMBIE)) {
      const backlineTarget = foeUnits
        .filter(f => (f.kind && ECONOMY_ENERGY_BURSTS[f.kind]) || autoAttackRange(f) >= 5.5)
        .sort((a, b) => b.star - a.star || a.hp - b.hp)[0];
      if (backlineTarget) {
        const tz = backlineTarget.z ?? laneToZ(backlineTarget.lane);
        const tx = Math.max(BOARD_MIN_X + 0.7, backlineTarget.x - 0.55);
        if (playCard(battle, team, i, tx, tz, rosterStatsFn).ok) return;
      }
    }

    // Cluster / carry targeting for offensive spells
    let bestTarget = null;
    let bestScore = 0;
    for (const foe of foeUnits) {
      const fz = foe.z ?? laneToZ(foe.lane);
      const cluster = enemiesInRadius(battle, team, foe.x, fz, Math.max(1.3, meta.spellRadius));
      const score = cluster.reduce((sum, e) => sum + 1 + (e.star - 1) * 0.8, 0);
      if (score > bestScore) {
        bestScore = score;
        bestTarget = { x: foe.x, z: fz };
      }
    }
    const threshold = meta.cost >= 5 ? 3.2 : meta.cost >= 4 ? 2.2 : 1.8;
    if (bestTarget && bestScore >= threshold) {
      if (playCard(battle, team, i, bestTarget.x, bestTarget.z, rosterStatsFn).ok) {
        if (battle.time - aiState.lastEmoteAt > 20 && battle.rng() < 0.35) {
          aiState.lastEmoteAt = battle.time;
          sendEmote(battle, team, 'boom');
        }
        return;
      }
    }
  }

  // 3. On-Board 1★ -> 5★ Live Evolution on matching friendly carries / frontliners!
  for (let i = 0; i < hand.length; i++) {
    const meta = getCardMeta(hand[i]);
    if (!meta || meta.category === 'spell' || energy + 1e-6 < meta.cost) continue;
    const match = ownUnits
      .filter(u => (u.kind ?? u.type) === meta.unit && u.star < maxEvolveStar(battle.energyStage, battle.phase) && !u.finaleLock && !u.meleeCast && !u.manaWindup && !u.manaCastActive && !isCastingSkill(u))
      .sort((a, b) => b.star - a.star || a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (match) {
      const res = playCard(battle, team, i, match.x, match.z ?? laneToZ(match.lane), rosterStatsFn);
      if (res.ok) {
        if (res.star >= 3 && battle.time - aiState.lastEmoteAt > 18 && battle.rng() < 0.5) {
          aiState.lastEmoteAt = battle.time;
          sendEmote(battle, team, 'evolve');
        }
        return;
      }
    }
  }

  // 4. Save Energy briefly for stronger combos unless defending urgently or near high energy!
  const pushing = aiState.pushUntil > battle.time;
  const reserveFloor = urgentDefense || pushing ? 0 : battle.energyMultiplier === 1 ? 7 : 6;
  if (energy < reserveFloor) return;

  // Pick a smart sector & unit card to deploy
  const foeFort = battle.fortress[foeTeam];
  let chosenSector = urgentDefense ? urgentSector : 1;
  if (!urgentDefense && pushing) chosenSector = aiState.pushSector;
  else if (!urgentDefense) {
    // Prefer weak enemy tower or pushed sector!
    const aliveTowers = foeFort.towers.filter(t => t.alive).sort((a, b) => a.hp - b.hp);
    if (aliveTowers.length && battle.rng() < 0.72) chosenSector = aliveTowers[0].sector;
    else chosenSector = Math.floor(battle.rng() * 3);
  }

  const playableUnits = hand
    .map((c, index) => ({ meta: getCardMeta(c), index }))
    .filter(({ meta }) => meta && meta.category !== 'spell' && energy + 1e-6 >= meta.cost);

  if (!playableUnits.length) {
    // If capped on energy with only uncastable spells, spend 1 Energy to mulligan!
    if (energy >= 9.5 && battle.time >= (battle.mulliganReadyAt[team] ?? 0)) {
      mulliganCard(battle, team, 0);
    }
    return;
  }

  // Prioritize economy early, tanks on frontline, ranged DPS behind tanks!
  playableUnits.sort((a, b) => {
    const aEcon = Boolean(ECONOMY_ENERGY_BURSTS[a.meta.unit]) && battle.time < 75 ? 3 : 0;
    const bEcon = Boolean(ECONOMY_ENERGY_BURSTS[b.meta.unit]) && battle.time < 75 ? 3 : 0;
    if (aEcon !== bEcon) return bEcon - aEcon;
    if (urgentDefense) {
      const aTank = a.meta.tag === 'bastion' ? 2 : 0;
      const bTank = b.meta.tag === 'bastion' ? 2 : 0;
      if (aTank !== bTank) return bTank - aTank;
    }
    return b.meta.cost - a.meta.cost;
  });

  const pick = playableUnits[0];
  const centerLane = [1, 4, 7][chosenSector] + (battle.rng() < 0.35 ? -1 : battle.rng() < 0.7 ? 1 : 0);
  const clampedLane = Math.max(0, Math.min(8, centerLane));
  const targetZ = laneZ(clampedLane);

  const limitX = deploymentLimitX(battle, team, targetZ);
  const isFrontliner =
    pick.meta.tag === 'bastion' || usesAutoMelee({ ...(team === 'plants' ? { kind: pick.meta.unit } : { type: pick.meta.unit }) });
  const isEcon = Boolean(ECONOMY_ENERGY_BURSTS[pick.meta.unit]);

  let targetX;
  if (team === 'plants') {
    targetX = isEcon
      ? BOARD_MIN_X + 1.45
      : urgentDefense
        ? Math.min(limitX - 0.5, BOARD_MIN_X + 2.35)
        : isFrontliner
          ? limitX - 0.75
          : Math.max(BOARD_MIN_X + 1.55, limitX - 2.45);
  } else {
    targetX = urgentDefense
      ? Math.max(limitX + 0.5, BOARD_MAX_X - 2.35)
      : isFrontliner
        ? limitX + 0.75
        : Math.min(BOARD_MAX_X - 1.55, limitX + 2.45);
  }

  const played = playCard(battle, team, pick.index, targetX, targetZ, rosterStatsFn);
  if (played.ok && !urgentDefense && !pushing) {
    // Start a coordinated push: follow-up cards join the same lane for a few seconds.
    aiState.pushSector = chosenSector;
    aiState.pushUntil = battle.time + 4.5;
  }
}

export function snapshotCardClash(battle, viewerTeam) {
  const validTeam = viewerTeam === 'plants' || viewerTeam === 'zombies' ? viewerTeam : null;
  const foeTeam = validTeam ? opposite(validTeam) : null;
  return {
    cardClash: true,
    matchTimeLeft: battle.matchTimeLeft,
    phaseTimeLeft: battle.matchTimeLeft,
    energy: { ...battle.energy },
    maxEnergy: battle.maxEnergy,
    energyRate: battle.energyRate,
    energyStage: battle.energyStage,
    energyStageLabel: battle.energyStageLabel,
    energyMultiplier: battle.energyMultiplier,
    hands: validTeam ? { [validTeam]: (battle.hands[validTeam] ?? []).map(c => ({ ...c })) } : {},
    nextCard: validTeam
      ? { [validTeam]: battle.nextCard[validTeam] ? { ...battle.nextCard[validTeam] } : null }
      : {},
    opponentHandCount: foeTeam ? (battle.hands[foeTeam]?.length ?? 0) : CARD_CLASH_CONFIG.handSize,
    deckMeta: {
      plants: battle.deckMeta.plants ? { ...battle.deckMeta.plants } : null,
      zombies: battle.deckMeta.zombies ? { ...battle.deckMeta.zombies } : null,
    },
    deckCycleCount: { ...battle.deckCycleCount },
    cardsPlayed: { ...battle.cardsPlayed },
    mulliganReadyAt: validTeam ? { [validTeam]: battle.mulliganReadyAt[validTeam] ?? 0 } : {},
    mulliganCooldownLeft: validTeam ? Math.max(0, (battle.mulliganReadyAt[validTeam] ?? 0) - battle.time) : 0,
    fortress: {
      plants: cloneFortressState(battle.fortress.plants),
      zombies: cloneFortressState(battle.fortress.zombies),
    },
    crowns: { ...battle.crowns },
    scores: { ...battle.scores },
    synergies: {
      plants: (battle.synergies.plants ?? []).map(s => ({ ...s })),
      zombies: (battle.synergies.zombies ?? []).map(s => ({ ...s })),
    },
    overdrive: {
      plants: { ...battle.overdrive.plants },
      zombies: { ...battle.overdrive.zombies },
    },
    lastEmote: battle.lastEmote ? { ...battle.lastEmote } : null,
    comeback: { ...(battle.comeback ?? {}) },
    coreRageUsed: { ...(battle.coreRageUsed ?? {}) },
    openingMulligan: battle.openingMulligan
      ? {
          timeLeft: battle.openingMulligan.timeLeft,
          duration: battle.openingMulligan.duration,
          ready: { ...battle.openingMulligan.ready },
          marked: validTeam ? { [validTeam]: [...battle.openingMulligan.marked[validTeam]] } : {},
          redrawn: { ...battle.openingMulligan.redrawn },
        }
      : null,
    clashStats: battle.phase === 'finished' ? cloneStats(battle.clashStats) : null,
    statsLite: battle.clashStats ? {
      plants: { ...battle.clashStats.teams.plants },
      zombies: { ...battle.clashStats.teams.zombies },
    } : null,
    mvp: battle.phase === 'finished' && battle.clashStats ? computeMvp(battle.clashStats, battle.winner) : null,
    summary: battle.phase === 'finished' ? matchSummary(battle) : null,
    hotseat: Boolean(battle.hotseat),
  };
}

function cloneStats(stats) {
  return stats ? JSON.parse(JSON.stringify(stats)) : null;
}

/** End-of-match summary for both teams (used by result screen). */
export function matchSummary(battle) {
  const stats = battle.clashStats;
  if (!stats) return null;
  return {
    winner: battle.winner,
    reason: battle.resultReason,
    duration: battle.time,
    teams: { plants: { ...stats.teams.plants }, zombies: { ...stats.teams.zombies } },
    crowns: { ...battle.crowns },
    mvp: computeMvp(stats, battle.winner),
  };
}

/** Credit a unit kill / damage to the attacker's card (called by Duel). */
export function creditUnitDamage(battle, sourceId, amount, target) {
  if (!battle.clashStats || !(amount > 0) || !target) return;
  const src = battle.units.find(u => u.id === sourceId);
  const team = src?.team ?? opposite(target.team);
  if (src && src.team === target.team) return;
  recordDamage(battle.clashStats, team, src ? (src.kind ?? src.type) : null, Math.min(amount, Math.max(0, target.hp)));
  if (src) target.lastHitCard = { team: src.team, card: src.kind ?? src.type };
}

export function creditUnitDeath(battle, u) {
  if (!battle.clashStats || u.creditedDeath || u.spellCameo) return;
  u.creditedDeath = true;
  const by = u.lastHitCard;
  recordKill(battle.clashStats, by?.team ?? opposite(u.team), by?.card ?? null);
}
