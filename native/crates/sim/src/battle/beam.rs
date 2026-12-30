//! The lights of the side towers. They wander by themselves; once the main light has held somebody long enough they fly to
//! him and stay as long as it does.

use super::{Battle, Beam, BeamState, Input, NONE};
use crate::board::{Side, HEIGHT, WIDTH};
use crate::data::Rules;
use crate::fx::{mc, V2};
use crate::rng::Rng;

/// How softly a wandering light turns: the part of the wanted way it takes over per step is one in this many.
const TURN: i32 = 12;

/// Somewhere in the half of the field that `at` is not in, so both halves see every light in turn.
fn elsewhere(at: V2, dice: &mut Rng) -> V2 {
    let (from, to) = if at.x < WIDTH / 2 { (WIDTH / 2, WIDTH) } else { (0, WIDTH / 2) };
    let edge = mc(400);
    let pick = |a: i32, b: i32, dice: &mut Rng| a + dice.below((b - a).max(1) as usize) as i32;
    V2::new(pick(from + edge, to - edge, dice), pick(edge, HEIGHT - edge, dice))
}

impl Battle {
    pub(super) fn new_beam(r: &Rules, night: u8, side: Side, tower: usize, gone: bool, dice: &mut Rng) -> Beam {
        let x = if side == Side::Plants { mc(600) } else { WIDTH - mc(600) };
        let pos = V2::new(x, if tower == 0 { mc(1000) } else { HEIGHT - mc(1000) });
        let (state, out) = if gone { (BeamState::Off, -1) } else { (BeamState::Roam, 0) };
        Beam { pos, radius: mc(r.beam_radius_at(night)), state, out, goal: elsewhere(pos, dice), vel: V2::default(), fly: 0 }
    }

    /// Side lights of `side` that rest on or pass over a unit: all of them, and those that have locked on to him.
    pub fn beams_on(&self, side: Side, unit: usize) -> (i32, i32) {
        let at = self.units[unit].pos;
        let here = || self.beams[side.i()].iter().filter(|b| b.on() && at.within(b.pos, b.radius));
        let locked = if self.held[side.i()] as usize == unit { here().filter(|b| b.state == BeamState::Lock).count() } else { 0 };
        (here().count() as i32, locked as i32)
    }

    /// Damage a unit takes because of the enemy's three lights, in permille.
    pub fn hurt_by_lights(&self, r: &Rules, unit: usize) -> i32 {
        let u = &self.units[unit];
        let (all, locked) = self.beams_on(u.side.foe(), unit);
        r.hurt_by_light(u.marked, u.exposed) + (all - locked) * r.beam_hurt + locked * r.beam_lock_hurt
    }

    /// Whom the main light of `side` rests on, friend or enemy: the one closest to its centre. The one already held is only
    /// given up for somebody clearly closer.
    fn under_light(&self, r: &Rules, side: Side, meant: Option<u16>) -> Option<usize> {
        let light = &self.lights[side.i()];
        if !light.on() {
            return None;
        }
        let far = |n: usize| self.units[n].pos.sub(light.pos).len();
        let here = |n: usize| self.units[n].up() && self.units[n].pos.within(light.pos, light.radius);
        if let Some(n) = meant.map(|n| n as usize).filter(|n| *n < self.units.len() && here(*n)) {
            return Some(n);
        }
        let best = (0..self.units.len()).filter(|n| here(*n)).map(|n| (far(n), n)).min()?;
        let now = self.held[side.i()] as usize;
        Some(if now < self.units.len() && here(now) && far(now) - best.0 < mc(r.point_margin) { now } else { best.1 })
    }

    pub(super) fn move_beams(&mut self, r: &Rules, input: &[Input; 2]) {
        for side in Side::BOTH {
            let i = side.i();
            if !self.units.get(self.held[i] as usize).is_some_and(|u| u.alive()) {
                (self.held[i], self.locked[i], self.away[i]) = (NONE, 0, 0);
            }
            let now = self.under_light(r, side, input[i].on);
            if now.is_some_and(|n| n as u16 == self.held[i]) {
                (self.locked[i], self.away[i]) = (self.locked[i] + 1, 0);
            } else {
                self.away[i] += 1;
                // A short slip is forgiven; before the lock a new one is taken up at once.
                let slip = self.held[i] != NONE && self.away[i] <= r.lock_slip && (now.is_none() || self.locked[i] >= r.lock_steps);
                if !slip {
                    (self.held[i], self.locked[i], self.away[i]) = (now.map_or(NONE, |n| n as u16), now.is_some() as i32, 0);
                }
            }
            let prey = if self.locked[i] >= r.lock_steps { self.units.get(self.held[i] as usize).map(|u| u.pos) } else { None };
            for beam in &mut self.beams[i] {
                if beam.state == BeamState::Off {
                    if beam.out > 0 {
                        beam.out -= 1;
                    }
                    if beam.out != 0 {
                        continue;
                    }
                    beam.state = BeamState::Roam;
                }
                match (prey, beam.state) {
                    (Some(_), BeamState::Roam) => (beam.state, beam.fly) = (BeamState::Fly, r.beam_fly),
                    (None, BeamState::Fly | BeamState::Lock) => (beam.state, beam.vel, beam.goal) = (BeamState::Roam, V2::default(), elsewhere(beam.pos, &mut self.dice)),
                    _ => {}
                }
                match (prey, beam.state) {
                    // In equal parts of what is left, so it arrives in time however he moves.
                    (Some(to), BeamState::Fly) => {
                        let way = to.sub(beam.pos);
                        let n = beam.fly.max(1);
                        beam.pos = beam.pos.add(V2::new(way.x / n, way.y / n));
                        beam.fly -= 1;
                        if beam.fly <= 0 {
                            (beam.pos, beam.state, beam.fly) = (to, BeamState::Lock, 0);
                        }
                    }
                    (Some(to), _) => {
                        let way = to.sub(beam.pos);
                        beam.pos = if way.len() <= r.light_speed { to } else { beam.pos.add(way.with_len(r.light_speed)) };
                    }
                    (None, _) => {
                        if beam.pos.within(beam.goal, mc(600)) {
                            beam.goal = elsewhere(beam.pos, &mut self.dice);
                        }
                        let want = beam.goal.sub(beam.pos).with_len(r.beam_speed);
                        beam.vel = beam.vel.add(V2::new((want.x - beam.vel.x) / TURN, (want.y - beam.vel.y) / TURN));
                        beam.pos = beam.pos.add(beam.vel);
                    }
                }
            }
        }
    }
}
