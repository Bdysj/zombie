//! Simple ways to hold the light, for tests and for the weakest computer players.
//!
//! They only say where the mouse points. The simulation itself limits the light to its speed and puts it out.

use super::formation::is_tank;
use crate::battle::{Battle, BeamState, Goal, Heed, Input, Unit};
use crate::board::Side;
use crate::data::{Class, Rules, Trait};
use crate::fx::{mc, HP, V2};

/// Steps between two looks at the board: nobody re-aims faster than that.
const LOOK: i32 = 18;

/// Damage a unit does (or undoes) per second, in tenths.
fn power(r: &Rules, u: &Unit) -> i64 {
    let d = r.unit(u.kind);
    let hit = if let Trait::Heal { amount } = d.special { amount[u.star as usize - 1] * HP } else { u.atk };
    hit as i64 * 30 / d.interval.max(1) as i64
}

/// How much it matters that a unit falls soon: its power for every point it still has.
fn worth(r: &Rules, u: &Unit) -> i64 {
    power(r, u) * 10_000 / (u.hp + u.armor).max(1) as i64
}

/// Whether `a` would follow a light on `t` and really hit it.
fn follows(r: &Rules, b: &Battle, a: usize, t: usize) -> bool {
    b.sight(r, a, t).is_some_and(|s| s.reach && s.blocked_by.is_none())
}

/// The enemy the light is following: pointed at, and the mouse is on him.
fn pointing(b: &Battle, side: Side) -> Option<usize> {
    let t = b.pointed[side.i()] as usize;
    b.units.get(t).filter(|u| u.up() && u.pos.within(b.aims[side.i()], mc(350))).map(|_| t)
}

/// Mean of `f` over the next four seconds; `f` gets the steps from now.
fn ahead(f: impl Fn(i32) -> i64) -> i64 {
    (0..8).map(|k| f(k * 15 + 7)).sum::<i64>() / 8
}

/// How many side lights would rest on a unit after `s` more steps of the main light on him.
fn arrived(r: &Rules, b: &Battle, side: Side, unit: usize, s: i32) -> i32 {
    let i = side.i();
    let held = if b.held[i] as usize == unit { b.locked[i] } else { 0 };
    let beams = b.beams[i].iter().filter(|x| x.state == BeamState::Lock && held > 0 || x.out >= 0 && x.out <= s && held + s >= r.lock_steps + r.beam_fly);
    beams.count() as i32
}

/// Whether lighting up the tower now would tear its light away from somebody it is locked on to, or is about to be.
pub fn beam_at_work(r: &Rules, b: &Battle, side: Side, tower: usize) -> bool {
    matches!(b.beams[side.i()][tower].state, BeamState::Fly | BeamState::Lock) || b.beams[side.i()][tower].on() && b.locked[side.i()] * 2 >= r.lock_steps
}

/// The director's rule of thumb: light the own ace, and the enemy's as soon as a friend can reach him past nobody.
pub fn call_ace(r: &Rules, b: &Battle, side: Side) -> Option<V2> {
    if !r.mark || !r.mark_sides[side.i()] || !b.lights[side.i()].on() {
        return None;
    }
    if b.tick % LOOK != 0 {
        return pointing(b, side).map(|n| b.units[n].pos);
    }
    let (t, ace) = b.foes(side).find(|(_, u)| u.ace)?;
    b.friends(side).any(|(n, _)| follows(r, b, n, t)).then_some(ace.pos)
}

/// The enemy a player should point at now, if that is better than lighting his own: one that is weak for the damage
/// it does, and that several friends can reach who are busy with something less urgent.
pub fn call(r: &Rules, b: &Battle, side: Side) -> Option<V2> {
    if !r.mark || !r.mark_sides[side.i()] || !b.lights[side.i()].on() {
        return None;
    }
    // Between two looks the light stays with the enemy it was put on.
    let current = pointing(b, side);
    if b.tick % LOOK != 0 {
        return current.map(|n| b.units[n].pos);
    }
    let mine: Vec<(usize, i64, i64)> = b
        .friends(side)
        .filter(|(_, u)| power(r, u) > 0 && r.unit(u.kind).class != Class::Support)
        .map(|(n, u)| {
            let now = if let Goal::Attack(t) = b.plan_by(r, n, Heed::Nobody).goal { worth(r, &b.units[t]) } else { 0 };
            (n, power(r, u), now)
        })
        .collect();
    let gain = |t: usize| {
        let w = worth(r, &b.units[t]);
        // What the light adds to every blow over the next seconds, on top of calling the others to him. Somebody new starts
        // from nothing, so leaving a locked one has to be worth it.
        let e = b.units[t].exposed;
        let burn = ahead(|s| (r.hurt_by_light(true, e + s) - 1000) as i64 + (arrived(r, b, side, t, s) * r.beam_lock_hurt) as i64);
        let sum: i64 = mine.iter().filter(|m| follows(r, b, m.0, t)).map(|m| m.1 * (w - m.2) + m.1 * w * burn / 1000).sum();
        if current == Some(t) { sum * 6 / 5 } else { sum }
    };
    let (best, t) = b.foes(side).map(|(n, _)| (gain(n), std::cmp::Reverse(n))).max()?;
    // What the light would do for the ace instead: faster, harder, and tougher, which counts once he is in trouble.
    let lit = |n: usize| ahead(|s| (r.lit_rate + arrived(r, b, side, n, s) * r.beam_rate) as i64 * r.lit_power as i64 / 1000 - 1000);
    let ace = mine.iter().find(|m| b.units[m.0].ace).map_or(0, |m| {
        let u = &b.units[m.0];
        let lit = lit(m.0);
        m.1 * m.2 * if u.hp * 3 < u.max_hp { 2 * lit + 1000 } else { lit } / 1000
    });
    (best > ace.max(0)).then(|| b.units[t.0].pos)
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum LightPlan {
    /// Stays on the cell where the ace stood at the start.
    Still,
    /// Follows the ace.
    Ace,
    /// Lights the foremost tank until the ace begins its first attack, then the ace.
    TankFirst,
    /// Lights the foremost tank for five seconds, then the ace.
    TankFiveSeconds,
}

impl LightPlan {
    fn who(self, b: &Battle, side: Side) -> Option<&Unit> {
        // A fair deal need not include the named ace. Track a real fighter instead
        // of leaving the light on an empty starting cell as the army advances.
        let ace = b.units.iter().find(|u| u.side == side && u.ace && u.alive()).or_else(|| {
            b.friends(side).max_by_key(|(i, u)| (u.star, u.atk, std::cmp::Reverse(*i))).map(|(_, u)| u)
        });
        let engaged = ace.is_none_or(|a| a.dealt > 0 || a.wind > 0);
        let tank_now = match self {
            LightPlan::TankFirst => !engaged,
            LightPlan::TankFiveSeconds => b.tick < 150,
            _ => false,
        };
        if !tank_now { return ace; }
        b.friends(side).filter(|(_, u)| is_tank(u.kind)).max_by_key(|(_, u)| u.pos.x * side.forward()).map(|(_, u)| u).or(ace)
    }
    /// Input of one side for this step.
    pub fn aim(self, b: &Battle, side: Side) -> Input {
        let mouse = if self == LightPlan::Still { None } else { self.who(b, side).map(|u| u.pos) };
        Input { mouse, ..Input::default() }
    }
    /// The light is placed while setting up, so at the start it does not have to travel.
    pub fn start(self, b: &mut Battle, side: Side) {
        if let Some(p) = self.aim(b, side).mouse {
            b.lights[side.i()].pos = p;
            b.aims[side.i()] = p;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::battle::{Setup, Spawn};
    use crate::data::Kind;
    use crate::fx::CELL;

    fn start(units: &[Spawn], plan: LightPlan) -> Battle {
        let mut b = Battle::new(&Rules::default(), &Setup { units: units.to_vec(), side_towers: [2, 2], ..Setup::default() });
        Side::BOTH.into_iter().for_each(|s| plan.start(&mut b, s));
        b
    }
    fn step(b: &mut Battle, plan: LightPlan) {
        let input = Side::BOTH.map(|s| plan.aim(b, s));
        b.step(&Rules::default(), &input, &mut Vec::new());
    }
    fn ace(kind: Kind, col: u8, row: u8) -> Spawn {
        Spawn { ace: true, ..Spawn::new(kind, 1, col, row) }
    }

    #[test]
    fn a_player_points_at_the_frail_hitter_not_at_the_tank_in_front() {
        let r = Rules::default();
        let units = [ace(Kind::Pea, 4, 3), Spawn::new(Kind::Buckethead, 1, 1, 3), Spawn::new(Kind::Newspaper, 2, 1, 5)];
        let mut b = start(&units, LightPlan::Ace);
        b.units[1].pos = b.units[0].pos.add(V2::mc(1500, 0));
        b.units[2].pos = b.units[0].pos.add(V2::mc(2500, 2000));
        assert_eq!(call(&r, &b, Side::Plants), Some(b.units[2].pos));
        // Behind the tank he cannot be hit, so the light stays at home.
        b.units[2].pos = b.units[0].pos.add(V2::mc(3000, 0));
        assert_eq!(call(&r, &b, Side::Plants), None);
        // Between two looks nothing changes.
        b.units[2].pos = b.units[0].pos.add(V2::mc(2500, 2000));
        b.tick = 5;
        assert_eq!(call(&r, &b, Side::Plants), None);
        (b.aims[0], b.pointed[0]) = (b.units[1].pos, 1);
        assert_eq!(call(&r, &b, Side::Plants), Some(b.units[1].pos));
        // The rule of thumb asks for the ace only, and only with a clear line.
        b.tick = 0;
        assert_eq!(call_ace(&r, &b, Side::Plants), None);
        b.units[2].ace = true;
        assert_eq!(call_ace(&r, &b, Side::Plants), Some(b.units[2].pos));
        b.units[2].pos = b.units[0].pos.add(V2::mc(3000, 0));
        assert_eq!(call_ace(&r, &b, Side::Plants), None);
    }

    #[test]
    fn no_named_ace_follows_the_strongest_fighter_out_of_the_back_corner() {
        let units = [Spawn::new(Kind::Normal, 1, 1, 1), Spawn::new(Kind::BellRunner, 2, 7, 7), Spawn::new(Kind::Nut, 1, 7, 7)];
        let mut b = start(&units, LightPlan::Ace);
        let from = b.units[1].pos;
        assert_eq!(b.lights[1].pos, from);
        for _ in 0..30 { step(&mut b, LightPlan::Ace); }
        assert!(b.units[1].pos.x < from.x && b.units[1].lit);
    }

    #[test]
    fn light_stays_on_an_ace_that_walks_three_cells() {
        let units = [Spawn::new(Kind::Sunflower, 1, 5, 1), ace(Kind::Newspaper, 5, 5)];
        let mut b = start(&units, LightPlan::Ace);
        let from = b.units[1].pos.x;
        while from - b.units[1].pos.x < 3 * CELL {
            step(&mut b, LightPlan::Ace);
            assert!(b.units[1].lit, "step {}", b.tick);
        }
        let mut still = start(&units, LightPlan::Still);
        (0..60).for_each(|_| step(&mut still, LightPlan::Still));
        assert!(!still.units[1].lit);
    }

    #[test]
    fn changing_the_target_takes_travel_time_and_the_light_goes_to_the_next_when_the_ace_falls() {
        let units = [ace(Kind::Pea, 5, 1), Spawn::new(Kind::Nut, 1, 1, 5), Spawn::new(Kind::Buckethead, 1, 5, 3)];
        let plan = LightPlan::TankFiveSeconds;
        let mut b = start(&units, plan);
        assert!(b.lights[0].pos == b.units[1].pos);
        b.tick = 150;
        let (mut last, mut steps) = (b.lights[0].pos, 0);
        while b.lights[0].pos != b.units[0].pos {
            step(&mut b, plan);
            assert!(b.lights[0].pos.within(last, Rules::default().light_speed + 1));
            last = b.lights[0].pos;
            steps += 1;
        }
        // 5.66 cells at 7 cells per second.
        assert_eq!(steps, 25);
        b.units[0].hp = 0;
        step(&mut b, plan);
        assert!(!b.lights[0].on() && b.units[1].ace);
        step(&mut b, plan);
        assert!(b.units.iter().all(|u| u.side == Side::Zombies || !u.lit));
        (0..90).for_each(|_| step(&mut b, plan));
        assert!(b.units[1].lit);
    }
}
