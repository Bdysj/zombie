//! The same confirmed lineup that drives the bond rail, not the drag ghost,
//! bench, or an online opponent’s unrevealed purchases. No simulation events.
use super::{Kind, Phase, Session, Side};
use bevy::prelude::*;
use sim::tactics::Bond;
use stage::look::UnitLook;

const SPAN: f32 = 1.08;

#[derive(Default)]
pub(super) struct Pulses {
    plan: Option<(Side, u64, u8, bool)>,
    lineup: Vec<(u32, Kind)>,
    levels: Vec<u8>,
    playing: Vec<Pulse>,
}

struct Pulse {
    bond: usize,
    members: Vec<u32>,
    age: f32,
    upgrade: bool,
}

#[derive(Clone, Copy)]
pub(super) struct Light {
    pub strength: f32,
    pub color: LinearRgba,
}

impl Light {
    // `follow` resets flash and tint from gameplay every frame. Never edit
    // a shared material, star glow, five-star aura, cracks or status tint.
    pub fn paint(self, slot: &mut UnitLook) {
        slot.flash = slot.flash.max(0.44 * self.strength);
        if slot.tint[3] == 0.0 {
            let c = self.color;
            slot.tint = [c.red, c.green, c.blue, 0.82 * self.strength];
        }
    }
}

impl Pulses {
    pub fn advance(&mut self, s: &Session, dt: f32) {
        if s.phase() != Phase::Plan || (s.game.mode.online && s.paused) {
            self.plan = None;
            self.playing.clear();
            return;
        }
        let plan = (s.me, s.seed, s.game.night, s.game.mode.online);
        let units = &s.game.players[s.me.i()].units;
        let bonds = &s.rules.tactics.bonds;
        let reset = self.plan != Some(plan) || self.levels.len() != bonds.len();
        if reset {
            // New night, save, seat swap or reconnect: establish a baseline silently.
            self.plan = Some(plan);
            self.playing.clear();
            self.levels.resize(bonds.len(), 0);
        } else {
            self.playing.retain_mut(|p| { p.age += dt; p.age < SPAN });
            if self.lineup.iter().copied().eq(units.iter().map(|f| (f.id, f.kind))) { return; }
        }
        self.lineup.clear();
        self.lineup.extend(units.iter().map(|f| (f.id, f.kind)));
        let kinds: Vec<_> = units.iter().map(|f| f.kind).collect();
        for (i, b) in bonds.iter().enumerate() {
            let tier = b.active(&kinds);
            let level = tier.map_or(0, |t| t.need);
            let was = std::mem::replace(&mut self.levels[i], level);
            if reset || level == was { continue; }
            self.playing.retain(|p| p.bond != i);
            if let Some(tier) = tier.filter(|_| level > was) {
                let members = self.lineup.iter().filter_map(|&(id, kind)| {
                    involved(b, kind, &tier.target).then_some(id)
                }).collect();
                self.playing.push(Pulse { bond: i, members, age: 0.0, upgrade: was > 0 });
            }
        }
    }

    pub fn light(&self, side: Side, id: u32) -> Option<Light> {
        if self.playing.is_empty() || self.plan?.0 != side || !self.lineup.iter().any(|p| p.0 == id) {
            return None;
        }
        // Multiple groups may unlock on one drop. Keep the brightest pulse
        // rather than adding flashes until the character is a white silhouette.
        self.playing.iter().filter(|p| p.members.contains(&id)).map(|p| {
            let t = p.age / SPAN;
            let wave = (std::f32::consts::TAU * (t + 0.085)).sin().powi(2);
            let strength = (0.24 + 0.76 * wave) * (1.0 - t * t) * if p.upgrade { 1.0 } else { 0.84 };
            let color = if p.upgrade { LinearRgba::rgb(1.0, 0.66, 0.15) }
                else { LinearRgba::rgb(0.25, 1.0, 0.77) };
            Light { strength, color }
        }).max_by(|a, b| a.strength.total_cmp(&b.strength))
    }
}

fn involved(bond: &Bond, kind: Kind, target: &str) -> bool {
    // Include contributors even when the reward is restricted to a single carry.
    target == "team" || target == kind.id() || bond.members.iter().any(|m| m == kind.id())
}

#[cfg(test)]
mod tests {
    use super::*;
    use sim::{Cell, game::Fighter, tactics::Config};

    fn setup() -> (Session, Pulses) {
        let mut s = Session::new(7, Side::Plants, false, &mut vec![]);
        s.rules.tactics = Config::factory();
        s.rules.tactics.bonds.retain(|b| b.id == "hedge");
        assert_eq!(s.rules.tactics.bonds.len(), 1);
        (s, Pulses::default())
    }

    fn put(s: &mut Session, kind: Kind) -> u32 {
        let units = &mut s.game.players[kind.side().i()].units;
        let id = units.len() as u32 + 1;
        let cell = Cell::new(1, id as u8);
        units.push(Fighter { id, kind, star: 1, cell, spent: 0, fresh: true, bud: false, fifth: false, torn: 0, owed: false });
        id
    }

    #[test]
    fn activations_and_upgrades_only_light_the_confirmed_lineup() {
        let (mut s, mut q) = setup();
        let nut = put(&mut s, Kind::Nut);
        let other = put(&mut s, Kind::Pea);
        q.advance(&s, 0.0);
        let nut2 = put(&mut s, Kind::Nut);
        q.advance(&s, 0.0);
        assert!(q.light(s.me, nut).is_none()); // duplicate does not count
        let thorn = put(&mut s, Kind::ThornPod);
        q.advance(&s, 0.0);
        for id in [nut, nut2, thorn] { assert!(q.light(s.me, id).is_some()); }
        assert!(q.light(s.me, other).is_none());
        assert!(q.light(s.me.foe(), nut).is_none());
        q.advance(&s, SPAN);
        assert!(q.light(s.me, nut).is_none());
        let fist = put(&mut s, Kind::FistRadish);
        q.advance(&s, 0.0);
        assert!(q.light(s.me, fist).is_none()); // between tiers
        let last = put(&mut s, Kind::Chomper);
        q.advance(&s, 0.0);
        assert!(q.playing[0].upgrade);
        for id in [nut, nut2, thorn, fist, last] { assert!(q.light(s.me, id).is_some()); }
        s.game.players[0].units.pop();
        q.advance(&s, 0.0);
        assert!(q.light(s.me, nut).is_none()); // downgrade cancels the old flash
    }

    #[test]
    fn team_target_includes_nonmembers_but_no_replay_after_restore() {
        let (mut s, mut q) = setup();
        s.rules.tactics.bonds[0].tiers[0].target = "team".into();
        let other = put(&mut s, Kind::Pea);
        put(&mut s, Kind::Nut);
        q.advance(&s, 0.0);
        put(&mut s, Kind::ThornPod);
        q.advance(&s, 0.0);
        assert!(q.light(s.me, other).is_some());
        s.game.phase = Phase::Reveal;
        q.advance(&s, 0.0);
        assert!(q.light(s.me, other).is_none());
        s.game.phase = Phase::Plan;
        s.game.night += 1;
        q.advance(&s, 0.0);
        assert!(q.light(s.me, other).is_none());
        s.game.players[0].units[0].cell = Cell::new(3, 4);
        q.advance(&s, 0.0);
        assert!(q.light(s.me, other).is_none());
    }

    #[test]
    fn real_time_pulses_are_bounded_and_preserve_other_material_channels() {
        let (mut s, mut q) = setup();
        let id = put(&mut s, Kind::Nut);
        q.advance(&s, 0.0);
        put(&mut s, Kind::ThornPod);
        let initial = UnitLook { glow: 1.5, full: 0.5, aura: [0.2; 4], crack: [0.3; 4], ..default() };
        let mut peaks = 0;
        let mut high = false;
        for _ in 0..80 {
            q.advance(&s, 1.0 / 60.0);
            let mut l = initial;
            if let Some(light) = q.light(s.me, id) {
                light.paint(&mut l);
                assert!(l.flash > 0.0 && l.flash <= 0.44 && l.tint[3] > 0.0);
                if !high && l.flash > 0.15 { peaks += 1; }
                high = l.flash > 0.15;
                l.flash = 0.9; l.tint = [0.5; 4];
                light.paint(&mut l);
                assert_eq!((l.flash, l.tint), (0.9, [0.5; 4]));
            } else { assert_eq!((l.flash, l.tint), (0.0, [0.0; 4])); }
            assert_eq!((l.glow, l.full, l.aura, l.crack), (initial.glow, initial.full, initial.aura, initial.crack));
        }
        assert_eq!(peaks, 2);
        assert!(q.playing.is_empty());
    }
}
