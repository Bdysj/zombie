//! A fire seed is a normal lob until a net actually meets it. Reservations live on the
//! defender (target NONE, focus_n = shot id) so interrupts and saved games use the same clock.
use super::super::{star, Battle, Blow, Cause, Event, Lob, Make, Unit, NONE};
use crate::data::{Kind, Rules, Trait, NET_RADIUS, RAIN_RADIUS};
use crate::fx::{mc, pm, V2};

impl Unit {
    pub fn net_target(&self) -> Option<u32> {
        (self.kind == Kind::MothCatcher && self.free() && self.wind > 0 && self.target == NONE).then_some(self.focus_n as u32)
    }

    fn net_reach(&self, r: &Rules) -> i32 {
        let Trait::CatchEmber { reach } = r.unit(self.kind).special else { return 0 };
        mc(star(&reach, self.star))
    }
}

impl Lob {
    /// Horizontal position now or `ahead` steps later, before movement on that tick.
    pub(super) fn ember_at(&self, r: &Rules, ahead: i32) -> V2 {
        let whole = r.lob_time.max(1) as i64;
        let travel = (whole - self.left as i64 + ahead as i64).clamp(0, whole);
        let along = |x: i32, y: i32| x + ((y - x) as i64 * travel / whole) as i32;
        V2::new(along(self.from.x, self.to.x), along(self.from.y, self.to.y))
    }
}

impl Battle {
    // A new lob advances once on its launch tick. Reserve it only if the remaining wind-up
    // fits the clip. The same shot cannot occupy two catchers, even when landing on both.
    pub(crate) fn ready_net(&mut self, r: &Rules, i: usize, ev: &mut Vec<Event>) -> bool {
        let u = &self.units[i];
        let def = r.unit(u.kind);
        let reach = u.net_reach(r);
        let incoming = self.lobs.iter().filter(|l| {
            l.side != u.side && self.units[l.by as usize].kind == Kind::LanternBerry
                && (def.windup * 3 / 4 + 1..=def.windup).contains(&(l.left - 1))
                && u.pos.within(l.to, reach)
                && !self.units.iter().any(|other| other.net_target() == Some(l.id))
        }).min_by_key(|l| (l.left, u.pos.dist2(l.to), l.id));
        let Some(l) = incoming else { return false };
        let u = &mut self.units[i];
        let dir = l.from.sub(u.pos);
        if dir != V2::default() { u.face = dir.with_len(1000); }
        u.target = NONE;
        u.focus_n = l.id as i32;
        u.wind = l.left - 1;
        u.wait = def.interval * 1000;
        ev.push(Event::AttackStart { unit: i as u16, target: None, hit_in: u.wind });
        true
    }

    pub(crate) fn close_net(&mut self, r: &Rules, i: usize, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        let id = u.focus_n as u32;
        let reach = u.net_reach(r);
        let Some(n) = self.lobs.iter().position(|l| l.id == id && l.left == 1 && u.pos.within(l.to, reach)) else {
            ev.push(Event::AttackCancel { unit: i as u16 });
            return;
        };
        let l = self.lobs.remove(n);
        ev.push(Event::EmberCaught { unit: i as u16, shot: id, at: l.to, swept: false });
    }

    // The large net also works when no lantern was drawn: it sweeps enemies at the aim point.
    pub(super) fn sweep_net(&mut self, r: &Rules, i: usize, at: V2, radius: i32, damage: i32, cause: Cause, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        let by = i as u16;
        ev.push(Event::NetSweep { unit: by, at, radius });
        self.lobs.retain(|l| {
            if l.side == u.side || self.units[l.by as usize].kind != Kind::LanternBerry { return true; }
            // Test the flight at this tick, not the future impact point. A wide sweep can
            // catch a seed crossing the circle on its way to a more distant target.
            let here = l.ember_at(r, 0);
            if here.within(at, radius) {
                ev.push(Event::EmberCaught { unit: by, shot: l.id, at: here, swept: true });
                return false;
            }
            true
        });
        for (n, foe) in self.foes(u.side).filter(|(_, foe)| foe.pos.within(at, radius)) {
            blows.push(Blow { by, to: n as u16, amount: damage, dir: foe.pos.sub(u.pos), cause });
        }
    }

    // Three 30-step loops following the 24-frame introduction. Hits are relative to the loop.
    pub(crate) fn garden_ult(&mut self, r: &Rules, i: usize, t: i32, at: V2, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let u = &mut self.units[i];
        let (from, side, kind) = (u.pos, u.side, u.kind);
        let dir = at.sub(from);
        if dir != V2::default() { u.face = dir.with_len(1000); }
        let power = self.power(r, i);
        match (kind, t % 30) {
            (Kind::LanternBerry, 3 | 13 | 23) => {
                ev.push(Event::UltStroke { unit: i as u16, from, dir });
                self.lob(Lob { id: 0, by: i as u16, side, from, to: at, left: r.lob_time, damage: pm(power, 510),
                    radius: mc(RAIN_RADIUS), make: Make::Stream, hops: 0 }, ev);
            }
            (Kind::MothCatcher, 6 | 21) => {
                self.sweep_net(r, i, at, mc(NET_RADIUS), pm(power, 720), Cause::Ult, blows, ev);
            }
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Input, Setup, Spawn, CELL};
    use crate::data::Kind::{LanternBerry, MothCatcher, MelonPult, Normal};

    fn pair(p: Kind, z: Kind, star: u8) -> (Rules, Battle) {
        let r = Rules::flat();
        let units = vec![Spawn::new(p, star, 3, 4), Spawn::new(z, star, 2, 4)];
        let b = Battle::new(&r, &Setup { units, ..Setup::default() });
        (r, b)
    }

    fn run(r: &Rules, b: &mut Battle, steps: i32) -> Vec<Event> {
        let mut events = vec![];
        for _ in 0..steps { b.step(r, &[Input::default(); 2], &mut events); }
        events
    }

    #[test]
    fn reserve_at_windup_and_catch_once_across_save() {
        let (r, mut b) = pair(LanternBerry, MothCatcher, 1);
        let mut start = None;
        let mut throw = None;
        for tick in 0..50 {
            for event in run(&r, &mut b, 1) {
                match event {
                    Event::LobThrown { by: 0, shot: 0, .. } => throw = Some(tick),
                    Event::AttackStart { unit: 1, target: None, hit_in } => start = Some(tick + hit_in),
                    _ => {}
                }
            }
            if start.is_some() { break; }
        }
        assert_eq!(b.units[1].net_target(), Some(0));
        let mut copy = Battle::load(&b.save()).unwrap();
        while b.tick < start.unwrap() {
            let step = run(&r, &mut b, 1);
            assert_eq!(step, run(&r, &mut copy, 1));
            assert!(!step.iter().any(|e| matches!(e, Event::EmberCaught { .. })));
        }
        let ev = run(&r, &mut b, 1);
        assert_eq!(ev, run(&r, &mut copy, 1));
        assert_eq!(b, copy);
        assert_eq!(start.unwrap(), throw.unwrap() + r.lob_time - 1);
        assert_eq!(ev.iter().filter(|e| matches!(e, Event::EmberCaught { shot: 0, .. })).count(), 1);
        assert!(!ev.iter().any(|e| matches!(e, Event::LobLanded { shot: 0, .. })));
        assert_eq!(b.units[1].hp, b.units[1].max_hp);
    }

    #[test]
    fn only_one_catcher_commits_even_when_the_thrower_moves_last() {
        let r = Rules::default();
        for swap in [false, true] {
            let mut units = vec![Spawn::new(MothCatcher, 1, 2, 4), Spawn::new(MothCatcher, 1, 2, 5), Spawn::new(LanternBerry, 1, 3, 4)];
            if swap { units.reverse(); }
            let mut b = Battle::new(&r, &Setup { units, ..Setup::default() });
            // In tower light the next seed can already be in flight by tick 45.
            let mut ev = vec![];
            for _ in 0..45 {
                b.step(&r, &[Input::default(); 2], &mut ev);
                if ev.iter().any(|e| matches!(e, Event::EmberCaught { .. })) { break; }
            }
            for e in &ev {
                if let Event::AttackStart { unit, hit_in, .. } = *e {
                    let hit = r.unit(b.units[unit as usize].kind).windup;
                    assert!((75 * hit_in..=135 * hit_in).contains(&(100 * hit)));
                }
            }
            assert_eq!(ev.iter().filter(|e| matches!(e, Event::AttackStart { target: None, .. })).count(), 1);
            assert_eq!(ev.iter().filter(|e| matches!(e, Event::EmberCaught { .. })).count(), 1);
        }
    }

    #[test]
    fn stun_or_displacement_breaks_reservation() {
        let (r, mut b) = pair(LanternBerry, MothCatcher, 1);
        run(&r, &mut b, 30);
        assert_eq!(b.units[1].net_target(), Some(0));
        let mut moved = b.clone();
        moved.units[1].pos.y += 2 * CELL;
        b.stun(&r, 1, 20, &mut vec![]);
        for (battle, hurt) in [(&mut b, true), (&mut moved, false)] {
            let ev = run(&r, battle, 12);
            assert!(ev.iter().any(|e| matches!(e, Event::LobLanded { shot: 0, .. })));
            assert!(!ev.iter().any(|e| matches!(e, Event::EmberCaught { .. })));
            assert_eq!(battle.units[1].hp < battle.units[1].max_hp, hurt);
        }
    }

    #[test]
    fn sweep_checks_current_position_not_a_future_landing() {
        let (r, mut b) = pair(LanternBerry, MothCatcher, 3);
        let from = b.units[0].pos;
        let to = b.units[1].pos;
        let mut ev = vec![];
        for left in [r.lob_time, r.lob_time / 2, 1] {
            b.lob(Lob { id: 0, by: 0, side: b.units[0].side, from, to, left, damage: 1000, radius: CELL, make: Make::Heavy, hops: 0 }, &mut ev);
        }
        let mid = from.add(to.sub(from).with_len(2 * CELL));
        b.sweep_net(&r, 1, mid, CELL, 100, Cause::Ult, &mut vec![], &mut ev);
        assert!(ev.contains(&Event::EmberCaught { unit: 1, shot: 1, at: mid, swept: true }));
        assert_eq!(b.lobs.iter().map(|l| l.id).collect::<Vec<_>>(), [0, 2]);
    }

    #[test]
    fn ordinary_melons_are_not_fire_seeds() {
        let (r, mut b) = pair(MelonPult, MothCatcher, 1);
        let ev = run(&r, &mut b, 60);
        assert!(ev.iter().any(|e| matches!(e, Event::LobLanded { .. })));
        assert!(!ev.iter().any(|e| matches!(e, Event::EmberCaught { .. })));
    }

    #[test]
    fn volley_consumes_one_attack_not_both_lobs() {
        let (r, mut b) = pair(LanternBerry, MothCatcher, 1);
        let extra = Spawn::new(LanternBerry, 1, 3, 5);
        b.join(&r, &extra, b.units[0].pos.add(V2::new(0,CELL)), &mut vec![]);
        let ev = run(&r, &mut b, 45);
        assert_eq!(ev.iter().filter(|e| matches!(e, Event::EmberCaught { .. })).count(), 1);
        assert_eq!(ev.iter().filter(|e| matches!(e, Event::LobLanded { .. })).count(), 1);
        assert!(ev.iter().any(|e| matches!(e, Event::Hit { to: 1, cause: Cause::Lob, .. })));
    }

    #[test]
    fn charged_seed_and_net_have_real_damage_and_shield() {
        let (r, mut b) = pair(LanternBerry, Normal, 3);
        b.units[0].energy = r.energy_full;
        b.units[1].stun = 100;
        let ev = run(&r, &mut b, 41);
        assert!(ev.iter().any(|e| matches!(e, Event::Hit { by: 0, cause: Cause::Skill, .. })));
        let (r, mut b) = pair(LanternBerry, MothCatcher, 3);
        b.units[1].energy = r.energy_full;
        b.units[1].pos = b.units[0].pos.add(V2::new(CELL, 0));
        let ev = run(&r, &mut b, r.cast_time + 2);
        assert!(b.units[1].shield > 0);
        assert!(ev.iter().any(|e| matches!(e, Event::Hit { by: 1, cause: Cause::Skill, .. })));
        b.units[1].stun = 150;
        run(&r, &mut b, 91);
        assert_eq!(b.units[1].shield, 0);
    }

    #[test]
    fn charged_sweep_intercepts_the_incoming_seed_before_it_hits() {
        let (r, mut b) = pair(LanternBerry, MothCatcher, 3);
        b.units[1].energy = r.energy_full;
        let ev = run(&r, &mut b, 40);
        assert!(ev.iter().any(|e| matches!(e, Event::EmberCaught { shot: 0, swept: true, .. })));
        assert!(!ev.iter().any(|e| matches!(e, Event::LobLanded { shot: 0, .. })));
        assert!(b.units[1].shield > 0);
    }

    #[test]
    fn manual_four_star_aim_overrides_the_automatic_target() {
        let (r, mut b) = pair(LanternBerry, Normal, 4);
        b.units[0].energy = r.energy_full;
        let aim = b.units[1].pos.add(V2::new(0, CELL * 2));
        let mut input = [Input::default(); 2];
        input[0].cast = Some((0, aim));
        b.step(&r, &input, &mut vec![]);
        let ev = run(&r, &mut b, r.cast_time);
        assert!(ev.iter().any(|e| matches!(e, Event::LobThrown { by: 0, to, .. } if *to == aim)));
        assert_eq!(b.lobs[0].make, Make::Heavy);
    }

    #[test]
    fn without_input_both_ultimates_acquire_a_target() {
        let (r, mut b) = pair(LanternBerry, MothCatcher, 5);
        for u in &mut b.units { u.ult = 0; }
        let ev = run(&r, &mut b, r.ult_intro + 7);
        assert!(ev.iter().any(|e| matches!(e, Event::LobThrown { by: 0, to, .. } if *to == b.units[1].pos)));
        assert!(ev.iter().any(|e| matches!(e, Event::NetSweep { unit: 1, at, .. } if *at == b.units[0].pos)));
    }

    #[test]
    fn ultimates_follow_aim_for_three_loops_and_end() {
        for caster in 0..2 {
            let (r, mut b) = pair(LanternBerry, MothCatcher, 5);
            b.units[caster].ult = 0;
            b.units[1-caster].ult = -1;
            b.units[1-caster].stun = 300;
            b.units[1-caster].hp = 1_000_000;
            let mut marks = vec![];
            let mut hits = 0;
            for tick in 1..=r.ult_intro+90+r.lob_time {
                let mut ev=vec![];
                let mut input = [Input::default(); 2];
                let target = b.units[1-caster].pos;
                input[caster].mouse = Some(target);
                b.step(&r, &input, &mut ev);
                for e in ev {
                    match e {
                        Event::LobThrown { by: 0, to, .. } if caster == 0 && b.units[0].in_ult => { assert_eq!(to, target); marks.push(tick); }
                        Event::NetSweep { unit: 1, at, .. } if caster == 1 => { assert_eq!(at, target); marks.push(tick); }
                        Event::Hit { cause: Cause::Ult, .. } => hits+=1,
                        _ => {}
                    }
                }
            }
            let expected = if caster == 0 { vec![27,37,47,57,67,77,87,97,107] } else { vec![30,45,60,75,90,105] };
            assert_eq!(marks, expected);
            assert_eq!(hits, marks.len());
            assert!(!b.units[caster].in_ult);
        }
    }
}
