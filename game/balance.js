export const DEFAULT_BALANCE = Object.freeze({
  attackBase: 20, healthBase: 300, shieldBase: 100,
  directScale: 1, statusScale: 1, bleedScale: 1, burnScale: 1, poisonScale: 1,
  regularCriticalRate: 12, criticalRate: 0, criticalMultiplier: 2
});

export const BALANCE_FIELDS = Object.freeze([
  {key:'attackBase', label:'攻击基准', min:0, max:10000, step:'any'},
  {key:'healthBase', label:'生命基准', min:1, max:100000, step:'any'},
  {key:'shieldBase', label:'护盾基准', min:0, max:100000, step:'any'},
  {key:'directScale', label:'直接伤害倍率', min:0, max:10, step:'any'},
  {key:'statusScale', label:'异常伤害倍率', min:0, max:10, step:'any'},
  {key:'regularCriticalRate', label:'常规暴击率 %', min:0, max:100, step:'any'},
  {key:'criticalRate', label:'全局暴击率下限 %', min:0, max:100, step:'any'},
  {key:'criticalMultiplier', label:'暴击伤害倍率', min:1, max:10, step:'any'},
  {key:'bleedScale', label:'出血倍率', min:0, max:10, step:'any'},
  {key:'burnScale', label:'灼烧倍率', min:0, max:10, step:'any'},
  {key:'poisonScale', label:'中毒倍率', min:0, max:10, step:'any'}
]);

export const AUTO_BASIC_BALANCE = Object.freeze({
  damagePerSecond: Object.freeze([18,27,40,58,82]),
  minInterval: .70,
  maxInterval: 1.55,
  minRole: .76,
  maxRole: 1.17,
  roleExponent: .18,
  noAttackRole: .70,
  maxAttackBuff: 1.55,
  maxCriticalRate: 15,
  maxCriticalMultiplier: 1.45,
});

export function autoBasicInterval(unit) {
  return Math.max(AUTO_BASIC_BALANCE.minInterval, Math.min(AUTO_BASIC_BALANCE.maxInterval, unit.interval || 1.5));
}

export function autoBasicPower(unit, currentAttack, focusedShots=1) {
  const config=AUTO_BASIC_BALANCE;
  const reference=config.damagePerSecond[unit.star-1];
  const storedRate=unit.damage*focusedShots/(unit.interval||1.5);
  const role=storedRate>0
    ?Math.min(config.maxRole,Math.max(config.minRole,(storedRate/reference)**config.roleExponent))
    :config.noAttackRole;
  const modifier=unit.damage>0?currentAttack/unit.damage:1+currentAttack/reference;
  return reference*autoBasicInterval(unit)*role*Math.max(0,Math.min(config.maxAttackBuff,modifier));
}

const PLANT_ATTACK = [1, 1.7, 2.6, 4, 8];
const PLANT_HEALTH = [1, 1.4, 1.8666667, 2.4, 3.2];
const PLANT_INTERVAL = [1, .875, .75, .625, .625];
const LEVELS = [0, 1, 2, 3, 4];
const ZOMBIE_ATTACK = LEVELS.map(level => Math.pow(1.45, level));
const ZOMBIE_HEALTH = LEVELS.map(level => Math.pow(1.55, level));
const STATUS_SCALE = {bleed:'bleedScale', burn:'burnScale', poison:'poisonScale'};

export class BalanceRules {
  constructor(values = {}) {
    const config = {...DEFAULT_BALANCE};
    for (const {key, min, max} of BALANCE_FIELDS) {
      if (!Object.hasOwn(values, key)) continue;
      const value = values[key];
      if (!Number.isFinite(value) || value < min || value > max) {
        throw new RangeError(`Invalid balance setting: ${key}`);
      }
      config[key] = value;
    }
    this.config = Object.freeze(config);
    Object.freeze(this);
  }

  attackValue(value) { return value * (this.config.attackBase / DEFAULT_BALANCE.attackBase); }
  healthValue(value) { return value * (this.config.healthBase / DEFAULT_BALANCE.healthBase); }
  shieldValue(value) { return value * (this.config.shieldBase / DEFAULT_BALANCE.shieldBase); }

  unitStats(card, star, {plant = false} = {}) {
    const index = Math.max(0, Math.min(4, star - 1));
    const profile = card.balance ?? {};
    const tier = card.starStats?.[index];
    const attackCurve = profile.attackCurve ?? (plant ? PLANT_ATTACK : ZOMBIE_ATTACK);
    const healthCurve = profile.healthCurve ?? (plant ? PLANT_HEALTH : ZOMBIE_HEALTH);
    const intervalCurve = profile.intervalCurve ?? (plant ? PLANT_INTERVAL : null);
    const attack = attackCurve[index];
    const baseAttack = profile.attackRatio === undefined ? card.damage : profile.attackRatio * DEFAULT_BALANCE.attackBase;
    const baseHealth = profile.healthRatio === undefined ? card.hp : profile.healthRatio * DEFAULT_BALANCE.healthBase;
    const baseShield = profile.shieldRatio === undefined ? card.shield ?? 0 : profile.shieldRatio * DEFAULT_BALANCE.shieldBase;
    const interval = (card.interval ?? 1) * (intervalCurve?.[index] ?? 1);
    return {
      damage: this.attackValue(tier?.damage ?? baseAttack * attack),
      maxHp: this.healthValue(tier?.hp ?? baseHealth * healthCurve[index]),
      interval: tier?.intervalSeconds ?? interval,
      initialShield: this.shieldValue(tier?.shield ?? baseShield),
      speed: plant ? 0 : (card.speed ?? 0) * (profile.moveCurve?.[index] ?? 1)
    };
  }

  attackPower(base, frenzy = 0, lastStand = 0) {
    return base + frenzy + lastStand;
  }

  statusDps(kind, dps) {
    return dps * this.config.statusScale * (this.config[STATUS_SCALE[kind]] ?? 1);
  }

  rollCritical(random, regular = false) {
    const rate = regular ? Math.max(this.config.regularCriticalRate, this.config.criticalRate) : this.config.criticalRate;
    return rate > 0 && random() * 100 < rate;
  }

  prepareDamage(amount, options, random) {
    if (!Number.isFinite(amount) || amount < 0 || options.execute || options.cactusDrain ||
        options.damageStatus || options.guardAmounts || options.frontAmount !== undefined ||
        options.damageMode === 'fixed') {
      return {...options, amount};
    }
    const critical = options.critical ?? options.critDecision ?? (amount > 0 && options.source != null && this.rollCritical(random, options.regularCritical));
    // Existing callers may already include the critical bonus in the amount they pass.
    const multiplier = this.config.directScale * (critical && options.critical!==true ? this.config.criticalMultiplier : 1);
    const scaled = Math.min(amount * multiplier, options.damageCap ?? Infinity);
    const piercing = typeof options.armorPiercing === 'number' ? options.armorPiercing * multiplier : options.armorPiercing;
    return {...options, amount: scaled, critical, armorPiercing: piercing};
  }

  healthAfterDamage(current, amount, absorbed, keepsAlive) {
    let health=current-(amount-absorbed);
    if(health<=0&&keepsAlive)health=Math.min(current,1);
    return {health,damageAmount:current-Math.max(0,health)+absorbed};
  }
}

export const BASELINE_BALANCE = new BalanceRules();
