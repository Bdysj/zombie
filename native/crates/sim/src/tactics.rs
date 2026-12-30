//! Versioned garden configuration. JSON ends at this boundary; combat uses integer values only.
use crate::{Kind, Rules, Side};
pub use crate::adapters::Adapter;
use serde::{Deserialize, Serialize};

mod factory;
mod growth;
mod migration;
pub mod talents;

/// Highlight the aim area, in thousandths of a cell. Pilots only have the current board,
/// not the profile; they use the default spread as a formation heuristic.
pub fn talent_radius(kind: Kind, rules: Option<&Rules>) -> i32 {
    use Kind::*;
    match kind {
        ChronoBloom => rules.map_or(3500, |r| talents::ChronoBloom::read(r).radius),
        SnareVine => 2500,
        HiveTree | StitchDoc | BlastEngineer => 2000,
        MirrorOrchid => 1900,
        VoidCap => rules.map_or(2700, |r| talents::VoidCap::read(r).well),
        SwapMage => rules.map_or(5100, |r| talents::SwapMage::read(r).radius),
        PuppetMaster => 2400,
        DirgeBard => rules.map_or(3100, |r| talents::DirgeBard::read(r).radius),
        _ => 0,
    }
}

pub use growth::FlareRule;
use growth::default_stars;
pub(crate) use factory::roster;
mod validate;
#[cfg(test)]
mod tests;

pub const STATUS_IDS: [&str; 22] = [
    "burn", "poison", "bleed", "shock", "slow", "freeze", "stun", "root", "silence", "taunt",
    "weak", "vulnerable", "shred", "wound", "attack", "haste", "sprint", "guard", "shield",
    "regen", "unstoppable", "cleanse",
];

/// Default is the lightweight, inert baseline used by Rules::default(), not a publishable profile.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Config {
    pub schema: u8,
    pub units: Vec<UnitRule>,
    pub caps: Mods,
    pub bonds: Vec<Bond>,
    pub statuses: Vec<StatusDef>,
    pub triggers: Vec<Trigger>,
    pub balance: String,
    #[serde(default)]
    pub pacts: Vec<Pact>,
    #[serde(default)]
    pub adapters: Vec<Adapter>,
    /// Upper and lower side-tower effects. Both factions use the same pair.
    #[serde(default)]
    pub flares: [FlareRule; 2],
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pact {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub side: String,
    pub rarity: u8,
    pub weight: u16,
    pub from: u8,
    pub exclude: Vec<String>,
    pub stages: Vec<Stage>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Stage {
    /// 帧数；仅末段允许 0，表示持续至本夜战斗结束。
    pub duration: i32,
    pub effects: Vec<Effect>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Effect {
    pub kind: String,
    pub value: i32,
    /// 间隔帧数；非持续属性填 0 表示进入阶段时仅执行一次。
    pub every: i32,
    pub status: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UnitRule {
    pub kind: String,
    pub name: String,
    pub side: String,
    pub hp: i32,
    pub atk: i32,
    pub interval: i32,
    pub range: i32,
    pub speed: i32,
    pub skill: i32,
    #[serde(default = "default_stars")]
    pub stars: [i32; 5],
    /// Ordered integer values described by talents::catalog for this character.
    #[serde(default)]
    pub params: Vec<i32>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Mods {
    pub basic: i32,
    pub skill: i32,
    pub ult: i32,
    pub hp: i32,
    pub armor: i32,
    pub guard: i32,
    pub haste: i32,
    pub speed: i32,
    pub healing: i32,
    pub dot: i32,
}
crate::codec_struct!(Mods { basic, skill, ult, hp, armor, guard, haste, speed, healing, dot });

impl Mods {
    fn accumulate(&mut self, add: Self, caps: Self) {
        let sum = |a: i32, b: i32, cap: i32| a.saturating_add(b).clamp(0, cap.clamp(0, 500));
        self.basic = sum(self.basic, add.basic, caps.basic);
        self.skill = sum(self.skill, add.skill, caps.skill);
        self.ult = sum(self.ult, add.ult, caps.ult);
        self.hp = sum(self.hp, add.hp, caps.hp);
        self.armor = sum(self.armor, add.armor, caps.armor);
        self.guard = sum(self.guard, add.guard, caps.guard);
        self.haste = sum(self.haste, add.haste, caps.haste);
        self.speed = sum(self.speed, add.speed, caps.speed);
        self.healing = sum(self.healing, add.healing, caps.healing);
        self.dot = sum(self.dot, add.dot, caps.dot);
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Bond {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub side: String,
    pub members: Vec<String>,
    pub tiers: Vec<Tier>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Tier {
    pub need: u8,
    pub target: String,
    pub mods: Mods,
    // Explicit null is meaningful. Unlike a normal serde Option, omission is a schema error.
    #[serde(deserialize_with = "Option::deserialize")]
    pub proc: Option<Proc>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Proc {
    pub status: String,
    pub event: String,
    pub chance: i32,
    pub cooldown: i32,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Trigger {
    pub kind: String,
    pub proc: Proc,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StatusDef {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub color: String,
    pub duration: i32,
    pub period: i32,
    pub power: i32,
    pub max_stacks: u8,
    pub stack: String,
}

impl StatusDef {
    pub fn positive(&self) -> bool { STATUS_IDS[14..].contains(&self.id.as_str()) }
}

fn side(id: Side) -> &'static str {
    match id { Side::Plants => "plants", Side::Zombies => "zombies" }
}

impl Bond {
    /// `lineup` is a list of deployed kinds, not the later array of units with summons.
    pub fn count(&self, lineup: &[Kind]) -> usize {
        self.members.iter().filter(|id| lineup.iter().any(|k| k.id() == *id && side(k.side()) == self.side)).count()
    }

    pub fn active(&self, lineup: &[Kind]) -> Option<&Tier> {
        if !self.enabled { return None; }
        let count = self.count(lineup);
        self.tiers.iter().filter(|t| t.need as usize <= count).max_by_key(|t| t.need)
    }
}

impl Config {
    /// Resolve in declaration order. Only one tier of each bond contributes. Disabled
    /// status references remain editable but never enter combat or consume RNG draws.
    pub fn resolve(&self, kind: Kind, lineup: &[Kind]) -> (Mods, Vec<Proc>) {
        let (mods, triggers) = self.resolve_sources(kind, lineup);
        (mods, triggers.into_iter().map(|(p, _)| p).collect())
    }

    /// Keep personal triggers distinct even when a bond grants the very same status.
    pub(crate) fn resolve_sources(&self, kind: Kind, lineup: &[Kind]) -> (Mods, Vec<(Proc, bool)>) {
        let mut mods = Mods::default();
        let mut procs = Vec::new();
        let mut grant = |p: &Proc, personal| {
            if self.statuses.iter().any(|s| s.enabled && s.id == p.status) { procs.push((p.clone(), personal)); }
        };
        for trigger in &self.triggers {
            if trigger.kind == kind.id() { grant(&trigger.proc, true); }
        }
        for bond in &self.bonds {
            if side(kind.side()) != bond.side { continue; }
            let Some(tier) = bond.active(lineup) else { continue };
            let eligible = match tier.target.as_str() {
                "team" => true,
                "members" => bond.members.iter().any(|id| id == kind.id()),
                target => target == kind.id(),
            };
            if eligible {
                mods.accumulate(tier.mods, self.caps);
                if let Some(p) = &tier.proc { grant(p, false); }
            }
        }
        (mods, procs)
    }
}
