//! Absolute multipliers relative to the unmodified one-star card.
use super::{Config, Kind};
use serde::{Deserialize, Serialize};

pub(super) const fn default_stars() -> [i32; 5] { [1000, 1400, 1900, 2600, 5000] }

/// Duration in simulation frames; all other fields are bonuses in permille.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FlareRule {
    pub duration: i32,
    pub shield: i32,
    pub slow: i32,
    pub haste: i32,
    pub damage: i32,
}

impl Default for FlareRule {
    fn default() -> Self {
        Self { duration: 120, shield: 200, slow: 400, haste: 500, damage: 300 }
    }
}

impl Config {
    /// Ultimate damage is specified against a five-star reference unit. Preserve
    /// the original skill coefficient and only replace its embedded x5 growth.
    pub fn ultimate_scale(&self, kind: Kind, base: i32) -> i32 {
        let scale = self.star_scale(kind, 5).unwrap_or(5000);
        ((base as i64 * scale as i64 + 2500) / 5000) as i32
    }

    /// No profile is used by the legacy rule harness; it still owns its star tables.
    pub fn star_scale(&self, kind: Kind, star: u8) -> Option<i32> {
        let idx = star.clamp(1, 5) as usize - 1;
        self.units.iter().find(|row| row.kind == kind.id()).map(|row| row.stars[idx])
    }
}
