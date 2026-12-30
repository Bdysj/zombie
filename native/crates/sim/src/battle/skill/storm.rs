//! Attacks shared by the storm set. Pulse events describe geometry only; health,
//! barriers and crowd control all go through the same resolution as older cards.
use super::super::{Battle, Blow, Cause, Event};
use crate::data::{Rules, Trait};
use crate::fx::{mc, pm, V2};

impl Battle {
    pub(crate) fn storm_action(&mut self, r: &Rules, i: usize, aim: V2, cause: Cause, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        if self.units[i].kind.trio() { return self.trio_action(r, i, aim, cause, blows, ev); }
        let u = &self.units[i];
        let (by, kind, side, pos, star) = (i as u16, u.kind, u.side, u.pos, u.star);
        let (skill, big) = (cause == Cause::Skill, cause == Cause::Ult);
        let power = if big { self.power(r, i) } else if skill { pm(u.atk, r.skill_power[kind as usize]) } else { u.atk };
        let hit = |n: usize, amount: i32, dir: V2| Blow { by, to: n as u16, amount, dir, cause };
        let pulse = |from, at, radius| Event::StormPulse { unit: by, from, at, radius, cause };
        let rank = i32::from(star.saturating_sub(3));
        match r.unit(kind).special {
            Trait::Chain => {
                // No second hit on the same enemy. Equal distances break by unit id.
                let count = if big { 4 } else if skill { 3 + rank } else { 2 };
                let mut seen = Vec::new();
                let mut from = pos;
                let mut damage = if big { pm(power, 455) } else if skill { pm(power, 1300) } else { power };
                for hop in 0..count {
                    let center = if hop == 0 { aim } else { from };
                    let reach = if hop == 0 { mc(1350) } else if skill || big { mc(2400) } else { mc(1650) };
                    let next = self.foes(side).filter(|(n, f)| f.hp > 0 && !seen.contains(n) && f.pos.within(center, reach))
                        .min_by_key(|(n, f)| (f.pos.dist2(center), *n));
                    let Some((n, f)) = next else {
                        if hop == 0 { ev.push(pulse(pos, aim, 0)); }
                        break;
                    };
                    ev.push(pulse(from, f.pos, 0));
                    blows.push(hit(n, damage, f.pos.sub(from)));
                    seen.push(n);
                    from = f.pos;
                    damage = pm(damage, if skill || big { 750 } else { 500 });
                }
            }
            Trait::Gauntlet => {
                let radius = if big { mc(1050) } else if skill { mc(850) } else { 0 };
                let at = if big || pos.within(aim, mc(1950)) { aim } else { pos.add(aim.sub(pos).with_len(mc(1950))) };
                ev.push(pulse(pos, at, radius));
                let mut targets: Vec<_> = self.foes(side).filter(|(_, f)| f.pos.within(at, radius))
                    .map(|(n, f)| (f.pos.dist2(at), n, f.pos.sub(pos))).collect();
                targets.sort_by_key(|v| (v.0, v.1));
                if !big && !skill { targets.truncate(1); }
                for (_, n, dir) in targets {
                    let amount = if big { pm(power, 570) } else if skill { pm(power, 1550 + 150 * rank) } else { power };
                    blows.push(hit(n, amount, dir));
                    if skill { self.stun(r, n, 12 + rank * 3, ev); }
                }
            }
            Trait::Drum => {
                let at = if skill { pos } else { aim };
                let radius = mc(if big { 1900 } else if skill { 2400 } else { 750 });
                ev.push(pulse(pos, at, radius));
                if big || skill {
                    for (n, ally) in self.units.iter_mut().enumerate().filter(|(_, f)| f.up() && f.side == side && f.pos.within(at, radius)) {
                        let shield = pm(ally.max_hp, if big { 120 } else { 150 + 35 * rank });
                        ally.shield = ally.shield.max(shield);
                        ally.shield_t = ally.shield_t.max(if big { 45 } else { 90 });
                        ev.push(Event::Shielded { unit: n as u16, amount: ally.shield });
                    }
                }
                for (n, f) in self.foes(side).filter(|(_, f)| f.pos.within(at, radius)) {
                    let amount = if big { pm(power, 420) } else if skill || f.pos == aim { power } else { pm(power, 450) };
                    blows.push(hit(n, amount, f.pos.sub(pos)));
                }
            }
            Trait::Reap => {
                let at = if big { aim } else { pos };
                let radius = mc(if big { 1650 } else if skill { 1950 } else { 1850 });
                ev.push(pulse(pos, if big { aim } else { aim.sub(pos).with_len(radius).add(pos) }, radius));
                for (n, f) in self.foes(side).filter(|(_, f)| f.pos.within(at, radius)) {
                    let dir = f.pos.sub(pos);
                    if !big && !skill && dir.dot(aim.sub(pos)) < 0 { continue; }
                    let amount = if big { pm(power, 480) } else if skill { pm(power, 1300 + rank * 150) } else { power };
                    blows.push(hit(n, amount, dir));
                }
            }
            _ => unreachable!("not a storm fighter"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::battle::{Spawn, Input, Setup};
    use crate::data::Kind::{self, *};

    fn field(k: Kind, foe: Kind, star: u8) -> (Rules, Battle) {
        let r = Rules { lit_rate: 1000, lit_guard: 1000, ..Rules::flat() };
        let units = vec![Spawn::new(k, star, 1, 4), Spawn::new(foe, 1, 1, 4)];
        let mut b = Battle::new(&r, &Setup { units, side_towers: [2, 2], ..Setup::default() });
        b.units[1].stun = 1;
        b.units[1].hp = 1_000_000;
        b.units[0].ult = -1;
        (r,b)
    }
    fn run(r: &Rules, b: &mut Battle, steps: i32) -> Vec<Event> {
        let mut ev = vec![];
        for _ in 0..steps { b.step(r, &[Input::default(); 2], &mut ev); }
        ev
    }
    const PAIRS: [(Kind,Kind);4] = [(StormIris, Normal),(FistRadish, Buckethead),(DrumZombie, Nut),(SickleZombie, Nut)];

    #[test]
    fn all_four_fighters_hit_on_frame_twelve_and_cast_on_fifteen() {
        for (k, foe) in PAIRS {
            for skill in [false,true] {
                let (r,mut b) = field(k,foe,if skill { 3 } else { 1 });
                if skill { b.units[0].energy = r.energy_full; }
                let wind = if skill { 15 } else { 12 };
                let ev = run(&r,&mut b,wind);
                assert!(!ev.iter().any(|e| matches!(e, Event::StormPulse { .. })), "{k:?}");
                let ev = run(&r,&mut b,1);
                assert!(ev.iter().any(|e| matches!(e, Event::Hit { by: 0, to: 1, cause, .. } if (*cause == Cause::Skill) == skill)), "{k:?} skill {skill}: {ev:?}");
                if k == DrumZombie && skill { assert!(b.units[0].shield > 0); }
                if k == FistRadish && skill { assert!(ev.iter().any(|e| matches!(e, Event::Stunned { unit: 1, .. }))); }
            }
        }
    }
    #[test]
    fn automatic_ultimates_hit_nine_times_and_release_control() {
        for (k, foe) in PAIRS {
            let (r,mut b) = field(k,foe,5);
            b.units[0].ult = 0;
            let ev = run(&r,&mut b,r.ult_intro+92);
            assert_eq!(ev.iter().filter(|e| matches!(e, Event::Hit {by: 0, cause: Cause::Ult, ..})).count(), 9, "{k:?}");
            assert!(!b.units[0].in_ult);
        }
    }
    #[test]
    fn lightning_jumps_only_once_on_a_plain_hit() {
        let (r,mut b) = field(StormIris,Normal,1);
        for row in [5,6] { let at = b.units[1].pos.add(V2::mc(0,1000*(row-4))); b.join(&r,&Spawn::new(Normal,1,1,row as u8),at,&mut vec![]); }
        let ev = run(&r,&mut b,13);
        let hits:Vec<_> = ev.iter().filter_map(|e| if let Event::Hit { by: 0, to, .. }=e {Some(*to)} else {None}).collect();
        assert_eq!(hits, [1,2]);
    }
    #[test]
    fn shield_stops_vampirism_and_low_armour_does_not_amplify_flesh_damage() {
        for shield in [0,100_000] {
            let (r,mut b)=field(SickleZombie,Nut,1);
            b.units[0].hp/=2;
            let hp=b.units[0].hp;
            b.units[1].shield=shield; b.units[1].shield_t=100;
            run(&r,&mut b,13);
            assert_eq!(b.units[0].hp > hp, shield==0);
        }
        let (r,mut b)=field(FistRadish,Buckethead,1);
        b.units[1].armor=1;
        let hp=b.units[1].hp;
        run(&r,&mut b,13);
        assert_eq!(hp-b.units[1].hp,b.units[0].atk-1);
    }
}
