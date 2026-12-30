//! Skin IDs never resolve to gameplay kinds. Only exact legacy rosters enter this conversion.
use super::{Config, Kind, roster};

// These IDs only live at the import boundary, never in the draw pool, AI or battle.
pub(super) const RETIRED: [(&str, &str, Kind); 10] = [
    ("ember-pea", "烬星射手", Kind::Pea),
    ("jade-wall", "翠甲卫", Kind::Nut),
    ("tide-bloom", "潮汐花", Kind::Sunflower),
    ("comet-gourd", "彗星葫芦", Kind::MelonPult),
    ("moon-bell", "月影铃", Kind::Frost),
    ("ash-walker", "灰烬行者", Kind::Normal),
    ("copper-guard", "铜盔卫", Kind::Buckethead),
    ("rift-miner", "裂隙矿工", Kind::Digger),
    ("thunder-ram", "雷角冲锋手", Kind::Charger),
    ("dusk-hurler", "暮色炮手", Kind::Catapult),
];

fn base(id: &str) -> Option<Kind> {
    RETIRED.iter().find(|(old, _, _)| id == *old).map(|(_, _, k)| *k)
}

impl Config {
    pub(super) fn upgrade_roster(&mut self) {
        if self.schema != 1 || !matches!(self.units.len(), 26 | 36) { return; }
        let has = |id: &str| self.units.iter().any(|row| row.kind == id);
        let original = roster().into_iter().filter(|k| !k.talented()).collect::<Vec<_>>();
        if original.len() != 26 || !original.iter().all(|k| has(k.id())) { return; }
        if self.units.len() == 36 {
            if !RETIRED.iter().all(|(id, _, _)| has(id)) { return; }
            self.remove_retired_cards();
        }
        let current = Self::factory();
        let new = |id: &str| Kind::from_id(id).is_some_and(Kind::talented);
        self.units.extend(current.units.into_iter().filter(|row| new(&row.kind)));
        self.adapters.extend(current.adapters.into_iter().filter(|a| new(&a.kind)));
    }

    fn remove_retired_cards(&mut self) {
        self.units.retain(|r| base(&r.kind).is_none());
        self.triggers.retain(|r| base(&r.kind).is_none());
        self.adapters.retain(|r| base(&r.kind).is_none());
        self.bonds.retain_mut(|bond| {
            if !bond.members.iter().any(|id| base(id).is_some()) { return true; }
            // A skin alongside its base must not count twice. Preserve the first position.
            let mut seen = std::collections::BTreeSet::new();
            bond.members.retain_mut(|id| {
                if let Some(k) = base(id) { *id = k.id().into(); }
                seen.insert(id.clone())
            });
            if bond.members.len() < 2 { return false; }
            for tier in &mut bond.tiers {
                if let Some(k) = base(&tier.target) { tier.target = k.id().into(); }
            }
            let count = bond.members.len();
            // Avoid accidentally applying an unreachable high-tier bonus to fewer members.
            if bond.tiers.first().is_some_and(|row| row.need as usize > count) {
                bond.enabled = false;
                bond.tiers[0].need = count as u8;
            }
            bond.tiers.retain(|row| row.need as usize <= count);
            true
        });
        // Do not transfer skin-specific tuning onto a different combat unit. Keep comments,
        // blank lines, line endings and all generic or base-unit adjustments exactly as written.
        self.balance = self.balance.split_inclusive('\n').filter(|line| {
            let body = line.split('#').next().unwrap_or_default();
            !body.split_whitespace().nth(1).is_some_and(|key| {
                RETIRED.iter().any(|(id, name, _)| *id == key || *name == key)
            })
        }).collect();
    }
}
