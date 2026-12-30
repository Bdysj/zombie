//! The potato mine. He lies in the ground and goes off when an enemy comes near, then he sits on top of it, dizzy, digs himself in
//! again and gets ready for the next one: several times a night.
//!
//! His state lives in fields nobody else of his kind needs: `risen` he is out of the ground, `focus_n` steps in the present state
//! (counted double in the light while he gets ready), `herd` the small mines he has thrown (place and state of each), `tunnel` and
//! `spin_dir.x` the crater of five stars and how long it stays.

use crate::battle::{Battle, Blow, Cause, Event, Unit, NONE};
use crate::board::{HEIGHT, WIDTH};
use crate::data::{Kind, Rules, Skill, Trait, CRATER_REACH, CRATER_SLOW, CRATER_STEPS, MINELET_FLIGHT, MINELET_REACH, MINE_DIG, MINE_GAIN, MINE_OUT};
use crate::fx::{mc, pm, CELL, V2};

/// A place in sixteen bits, to a twenty-fifth of a cell.
const GRAIN: i32 = CELL / 25;
/// State of a small mine: above this it is in the air for so many steps more, 0 it lies and waits, else it goes off in so many steps.
const AIR: u16 = 1000;
/// Steps from being stepped on until a small mine goes off, and between two of a chain.
const FUSE: u16 = 6;
const CHAIN: u16 = 5;
/// How far a small mine that goes off sets off others, from four stars on.
const SPREAD: i32 = 3000;
const MOST: usize = 8;
/// The eight cells around him, in cells.
const AROUND: [(i32, i32); 8] = [(1000, 0), (1000, -1000), (1000, 1000), (0, -1000), (0, 1000), (-1000, -1000), (-1000, 1000), (-1000, 0)];

fn pack(p: V2) -> u16 {
    let g = |v: i32| ((v + GRAIN / 2) / GRAIN).clamp(0, 255) as u16;
    g(p.x) << 8 | g(p.y)
}
fn unpack(c: u16) -> V2 {
    V2::new((c >> 8) as i32 * GRAIN, (c & 255) as i32 * GRAIN)
}

/// One small mine: where it lies or will come down, steps it still flies, steps until it goes off (0 while it waits).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Minelet {
    pub at: V2,
    pub air: i32,
    pub fuse: i32,
}

impl Unit {
    /// In the ground: blows of hand and straight shots do not reach him, everything else only half.
    pub fn buried(&self) -> bool {
        self.kind == Kind::PotatoMine && self.up() && !self.risen && !self.in_ult
    }
    /// How far he is with getting ready in the ground, in permille; 1000 is armed.
    pub fn arming(&self, r: &Rules) -> i32 {
        let Trait::Buried { arm } = &r.unit(self.kind).special else { return 0 };
        if self.buried() { (self.focus_n * 1000 / crate::battle::star(arm, self.star).max(1)).min(1000) } else { 0 }
    }
    /// The small mines he has thrown; they stay when he falls.
    pub fn minelets(&self) -> Vec<Minelet> {
        if self.kind != Kind::PotatoMine {
            return vec![];
        }
        self.herd.chunks_exact(2).map(|c| Minelet { at: unpack(c[0]), air: c[1].saturating_sub(AIR) as i32, fuse: if c[1] < AIR { c[1] as i32 } else { 0 } }).collect()
    }
    /// Where his crater is and the steps it still stays.
    pub fn crater(&self) -> Option<(V2, i32)> {
        (self.kind == Kind::PotatoMine && self.spin_dir.x > 0).then_some((self.tunnel, self.spin_dir.x))
    }
}

impl Battle {
    /// One step of everything that belongs to him.
    pub(super) fn mine(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        if self.units[i].kind != Kind::PotatoMine {
            return;
        }
        self.small_mines(r, i, blows, ev);
        let side = self.units[i].side;
        if let Some((at, left)) = self.units[i].crater() {
            self.units[i].spin_dir.x = left - 1;
            for f in self.units.iter_mut().filter(|f| f.side != side && f.up() && !f.unstoppable() && f.pos.within(at, mc(CRATER_REACH))) {
                (f.slow, f.slow_t) = (if f.slow_t > 0 { f.slow.max(CRATER_SLOW) } else { CRATER_SLOW }, f.slow_t.max(10));
            }
        }
        let ready = self.units[i].arming(r) >= 1000;
        let u = &mut self.units[i];
        if !u.up() || u.in_ult || u.stun > 0 || u.disabled() {
            return;
        }
        if u.risen {
            u.focus_n += 1;
            if u.focus_n >= MINE_OUT + MINE_DIG {
                (u.risen, u.focus_n) = (false, 0);
            }
        } else if !ready {
            u.focus_n += if u.lit { 2 } else { 1 };
        }
    }

    /// Somebody strikes at him in the ground: no harm done, but he goes off if he is ready.
    pub(crate) fn tread(&mut self, r: &Rules, i: usize, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        if u.arming(r) < 1000 || u.wind > 0 || !u.free() {
            return;
        }
        let hit_in = r.unit(u.kind).windup;
        (self.units[i].wind, self.units[i].target) = (hit_in, NONE);
        ev.push(Event::AttackStart { unit: i as u16, target: None, hit_in });
    }

    /// The blast. With a full charge he throws small mines onto the cells around him, at five stars he leaves a crater.
    pub(crate) fn go_off(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        let (by, side, pos, atk, star) = (i as u16, u.side, u.pos, u.atk, u.star);
        let reach = mc(r.unit(u.kind).range) + mc(r.body);
        ev.push(Event::Cast { unit: by, from: pos, at: pos });
        blows.extend(self.foes(side).filter(|(_, f)| f.pos.within(pos, reach)).map(|(n, f)| Blow { by, to: n as u16, amount: atk, dir: f.pos.sub(pos), cause: Cause::Lob }));
        // Whatever still lies around goes up with him.
        self.set_off(i, pos, None);
        let u = &mut self.units[i];
        (u.risen, u.focus_n) = (true, 0);
        if star >= 5 {
            (u.tunnel, u.spin_dir) = (pos, V2::new(CRATER_STEPS, 0));
        }
        if r.skills && !u.silenced() && star >= 3 && u.energy >= r.energy_full {
            u.energy -= r.energy_full;
            (u.ready, u.held, u.asked) = (0, 0, None);
            self.throw_mines(i);
        }
        self.gain(r, i, MINE_GAIN);
    }

    /// Small mines fly to the free cells around him that are closest to an enemy.
    fn throw_mines(&mut self, i: usize) {
        let u = &self.units[i];
        let Skill::Mine { count, .. } = u.kind.skill() else { return };
        let count = count[(u.star as usize - 3).min(2)] as usize;
        let lying = u.minelets();
        let far = |p: V2| self.foes(u.side).map(|(_, f)| f.pos.dist2(p)).min().unwrap_or(0);
        let inside = |p: &V2| (0..=WIDTH).contains(&p.x) && (0..=HEIGHT).contains(&p.y);
        let mut spots: Vec<V2> = AROUND.iter().map(|(x, y)| u.pos.add(V2::mc(x * u.side.forward(), *y))).filter(inside).collect();
        spots.sort_by_key(|p| (lying.iter().any(|m| m.at.within(*p, mc(500))), far(*p)));
        let new: Vec<u16> = spots.into_iter().take(count).flat_map(|p| [pack(p), AIR + MINELET_FLIGHT as u16]).collect();
        let herd = &mut self.units[i].herd;
        herd.extend(new);
        let over = herd.len().saturating_sub(2 * MOST);
        herd.drain(..over);
    }

    /// Those that lie within reach of `at` go off one after the other, the nearest first.
    fn set_off(&mut self, i: usize, at: V2, but: Option<usize>) {
        let herd = &mut self.units[i].herd;
        let mut near: Vec<(i64, usize)> = herd.chunks_exact(2).enumerate().filter(|(n, c)| Some(*n) != but && c[1] == 0 && unpack(c[0]).within(at, mc(SPREAD))).map(|(n, c)| (unpack(c[0]).dist2(at), n)).collect();
        near.sort();
        for (k, (_, n)) in near.into_iter().enumerate() {
            herd[2 * n + 1] = CHAIN * (k as u16 + 1);
        }
    }

    fn small_mines(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        if self.units[i].herd.is_empty() {
            return;
        }
        let u = &self.units[i];
        let (by, side, star, atk) = (i as u16, u.side, u.star, pm(u.atk, r.skill_power[u.kind as usize]));
        let Skill::Mine { damage, .. } = u.kind.skill() else { return };
        let mut gone = vec![];
        for n in 0..u.herd.len() / 2 {
            let (at, state) = (unpack(self.units[i].herd[2 * n]), self.units[i].herd[2 * n + 1]);
            let trodden = || self.foes(side).any(|(_, f)| f.hp > 0 && f.pos.within(at, mc(MINELET_REACH)));
            let next = match state {
                0 => if trodden() { FUSE } else { 0 },
                s if s == AIR + 1 => 0,
                s => s - 1,
            };
            self.units[i].herd[2 * n + 1] = next;
            if state != 1 {
                continue;
            }
            gone.push(n);
            ev.push(Event::ShotBurst { shot: self.next_shot, by, at, dir: V2::new(side.forward() * 1000, 0) });
            self.next_shot += 1;
            let amount = pm(atk, damage[(star as usize).clamp(3, 5) - 3]);
            blows.extend(self.foes(side).filter(|(_, f)| f.pos.within(at, mc(MINELET_REACH) + mc(r.body))).map(|(m, f)| Blow { by, to: m as u16, amount, dir: f.pos.sub(at), cause: Cause::Skill }));
            if star >= 4 {
                self.set_off(i, at, Some(n));
            }
        }
        for n in gone.into_iter().rev() {
            self.units[i].herd.drain(2 * n..2 * n + 2);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::battle::{Input, Life, Setup, Spawn};
    use crate::board::Side;
    use crate::data::{Kind::*, SWELL_STEPS};

    fn at(star: u8, foes: &[Spawn]) -> (Rules, Battle) {
        let mut units = vec![Spawn::new(PotatoMine, star, 1, 3)];
        units.extend_from_slice(foes);
        let r = Rules::flat();
        let mut b = Battle::new(&r, &Setup { units, side_towers: [2, 2], ..Setup::default() });
        for l in &mut b.lights {
            l.lost = true;
        }
        b.units[0].ult = -1;
        (r, b)
    }
    /// Enemies who stand where they are and do not die.
    fn still(b: &mut Battle, places: &[(i32, i32)]) {
        let me = b.units[0].pos;
        for (f, (x, y)) in b.units[1..].iter_mut().zip(places) {
            (f.pos, f.stun, f.hp, f.max_hp, f.armor) = (me.add(V2::mc(*x, *y)), 9999, 90_000_000, 90_000_000, 0);
        }
    }
    fn go(r: &Rules, b: &mut Battle, steps: i32) -> Vec<(i32, Event)> {
        let mut out = vec![];
        for _ in 0..steps {
            let mut ev = vec![];
            b.step(r, &[Input::default(); 2], &mut ev);
            out.extend(ev.into_iter().map(|e| (b.tick, e)));
        }
        out
    }
    fn blasts(ev: &[(i32, Event)]) -> Vec<i32> {
        ev.iter().filter(|(_, e)| matches!(e, Event::Cast { unit: 0, .. })).map(|x| x.0).collect()
    }
    fn bursts(ev: &[(i32, Event)]) -> Vec<i32> {
        ev.iter().filter(|(_, e)| matches!(e, Event::ShotBurst { by: 0, .. })).map(|x| x.0).collect()
    }

    #[test]
    fn he_goes_off_again_and_again_and_sooner_in_the_light() {
        let rounds = |star: u8, lit: bool| {
            let (r, mut b) = at(star, &[Spawn::new(Buckethead, 1, 1, 3), Spawn::new(Buckethead, 1, 1, 6)]);
            still(&mut b, &[(1200, 0), (5000, 3000)]);
            if lit {
                let p = b.units[0].pos;
                (b.lights[0].lost, b.lights[0].pos, b.aims[0], b.lights[0].radius) = (false, p, p, mc(500));
            }
            let ev = go(&r, &mut b, 700);
            assert!(ev.iter().any(|(_, e)| matches!(e, Event::Hit { by: 0, to: 1, .. })) && !ev.iter().any(|(_, e)| matches!(e, Event::Hit { to: 2, .. })));
            blasts(&ev)
        };
        let (dark, light, two) = (rounds(1, false), rounds(1, true), rounds(2, false));
        // 2.5 seconds dizzy, one to dig in, three to get ready, a third of a second of fuse.
        assert!((200..=210).contains(&(dark[1] - dark[0])), "{dark:?}");
        assert!((155..=162).contains(&(light[1] - light[0])), "{light:?}");
        assert!((170..=180).contains(&(two[1] - two[0])), "{two:?}");
        assert!(dark[0] >= 95 && dark.len() == 3);
    }

    #[test]
    fn in_the_ground_only_what_comes_from_above_or_all_around_reaches_him() {
        let (r, mut b) = at(1, &[Spawn::new(Buckethead, 1, 1, 3)]);
        still(&mut b, &[(4000, 0)]);
        let hurt = |b: &mut Battle, cause: Cause| {
            let was = b.units[0].hp;
            b.land(&r, &[Blow { by: 1, to: 0, amount: 100, dir: V2::new(-1000, 0), cause }], &mut vec![]);
            was - b.units[0].hp
        };
        assert_eq!([Cause::Melee, Cause::Ram, Cause::Shot, Cause::Lob, Cause::Skill, Cause::Ult].map(|c| hurt(&mut b, c)), [0, 0, 0, 50, 50, 50]);
        b.units[0].risen = true;
        assert_eq!(hurt(&mut b, Cause::Melee), 100);
        b.units[0].risen = false;
        b.shove(&r, 0, V2::new(-1000, 0), 2000, 1, &mut vec![]);
        assert_eq!(b.units[0].push_t, 0, "nobody moves him");
    }

    #[test]
    fn a_fight_against_him_alone_always_ends_before_dawn() {
        for kind in [Normal, Buckethead, Gargantuar, Digger, Catapult, Charger, Newspaper] {
            for star in [1, 5] {
                let (mut r, mut b) = at(1, &[Spawn::new(kind, star, 2, 5)]);
                r.dawn = 100_000;
                let ev = go(&r, &mut b, 3000);
                assert!(b.over, "{kind:?} with {star} stars and the mine never finish: {:?}", blasts(&ev));
                assert!(star == 5 || kind == Catapult || !blasts(&ev).is_empty(), "{kind:?} never steps on him");
            }
        }
    }

    #[test]
    fn small_mines_come_with_a_full_charge_and_set_each_other_off_at_four_stars() {
        let run = |star: u8, full: bool| {
            let (r, mut b) = at(star, &[Spawn::new(Buckethead, 1, 1, 3)]);
            still(&mut b, &[(1250, 0)]);
            (b.units[0].energy, b.units[0].focus_n) = (if full { r.energy_full } else { 0 }, 90);
            let ev = go(&r, &mut b, 80);
            (b, ev)
        };
        assert!(bursts(&run(3, false).1).is_empty() && bursts(&run(2, true).1).is_empty());
        let (b, ev) = run(3, true);
        // Both are thrown; only who is stepped on goes off.
        assert!(!bursts(&ev).is_empty() && bursts(&ev).len() + b.units[0].minelets().len() == 2);
        let (b, ev) = run(4, true);
        let all = bursts(&ev);
        assert!(all.len() == 4 && all[3] > all[0] && b.units[0].minelets().is_empty(), "one after the other: {all:?}");
        assert_eq!(Battle::load(&b.save()).unwrap(), b);
        // His charge grows without a single blow of hand.
        assert!(b.units[0].energy > MINE_GAIN);
    }

    #[test]
    fn five_stars_leave_a_crater_that_holds_them_up() {
        for star in [4, 5] {
            let (r, mut b) = at(star, &[Spawn::new(Buckethead, 1, 1, 3)]);
            still(&mut b, &[(1250, 0)]);
            b.units[0].focus_n = 90;
            go(&r, &mut b, 40);
            assert_eq!((b.units[0].crater().is_some(), b.units[1].slow), if star == 5 { (true, CRATER_SLOW) } else { (false, 0) });
            go(&r, &mut b, CRATER_STEPS);
            assert_eq!((b.units[0].crater(), b.units[1].slow_t), (None, 0));
        }
    }

    #[test]
    fn he_swells_leaps_to_the_light_and_the_wave_pushes_everybody_away() {
        let (r, mut b) = at(5, &[Spawn::new(Buckethead, 1, 1, 3), Spawn::new(Buckethead, 1, 1, 6)]);
        still(&mut b, &[(3000, 0), (4500, 500)]);
        b.units[0].ult = 1;
        let (from, goal, second) = (b.units[0].pos, b.units[1].pos, b.units[2].pos);
        let (mut ev, mut end) = (vec![], false);
        for _ in 0..200 {
            let mut now = vec![];
            b.step(&r, &[Input::light(goal), Input::default()], &mut now);
            end |= now.iter().any(|e| matches!(e, Event::UltEnd { .. }));
            ev.extend(now);
            if end {
                break;
            }
            if b.ult_of(Side::Plants).is_some_and(|x| x.t < r.ult_intro + SWELL_STEPS) {
                assert_eq!(b.units[0].pos, from);
            }
        }
        let sum = |n: u16| ev.iter().map(|e| if let Event::Hit { by: 0, to, lost, cause: Cause::Ult, .. } = e { if *to == n { *lost } else { 0 } } else { 0 }).sum::<i32>();
        assert!(end && b.units[0].pos.within(goal, mc(50)) && b.units[0].life == Life::Up);
        assert!(sum(1) > sum(2) && sum(2) > 0, "{} in the middle, {} further out", sum(1), sum(2));
        assert!(b.units[2].pos.x > second.x && b.units[0].buried(), "he digs in where he has landed");
    }
}
