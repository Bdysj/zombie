//! Five-star ultimates. Built so far: the pea's sweep and the charger's slingshot.
//!
//! The damage multiples are the director's estimate of 2026-12-26 (section 8); tests 13 to 15 have to confirm them.

use super::{Battle, Blow, Cause, Event, Input, Life, Lob, Make, Shot, Ult};
use crate::board::{Side, HEIGHT, WIDTH};
use crate::bots::pilot;
use crate::data::{RIP_AT, RIP_COS, RIP_REACH, SLASHES};
use crate::data::{BEAM_BEAT, BEAM_REACH, BEAM_STEPS};
use crate::data::{CRATER_STEPS, SWELL_LEAP, SWELL_REACH, SWELL_SPEED, SWELL_STEPS};
use crate::data::{BED_BLAST, BED_REACH, BED_STEPS};
use crate::data::{MOLE_BLAST, MOLE_HALF, MOLE_LATE, MOLE_NOTE, MOLE_STEPS};
use crate::data::{Kind, Rules, BELL_AHEAD, BELL_BLOWS, ROLL_GROW, ROLL_MOST, ROLL_REACH, ROLL_SLAM, ROLL_STEPS, TUB_AIM, TUB_HOLD, TUB_REACH, TUB_ROUNDS, TUB_SHAKE, TUB_SHAKES, TUB_SLAM, TUB_VENT};
use crate::fx::{mc, pm, CELL, V2};

/// Steps the player has the wheel, without the entrance.
pub fn length(k: Kind) -> Option<i32> {
    match k {
        // The sweep, the gathering for the last shot, and its flight.
        Kind::LanternBerry | Kind::MothCatcher | Kind::StormIris | Kind::FistRadish | Kind::DrumZombie | Kind::SickleZombie => Some(90),
        k if k.trio() || k.talented() => Some(90),
        Kind::Pea => Some(SWEEP_STEPS + LAST_WAIT + 18),
        Kind::Charger => Some(240),
        Kind::Gargantuar => Some(BELL_BLOWS[2].at + 14),
        Kind::Buckethead => Some(TUB_ROUNDS * (TUB_AIM + TUB_HOLD) + 1),
        Kind::MelonPult => Some(MELON_FIRST + 4 * MELON_GAP + MELON_FLIGHT + 2),
        Kind::Frost => Some(TAP_STEPS + CRACK_WAIT + CRACK_REST + 1),
        Kind::Nut => Some(ROLL_STEPS + 1),
        Kind::Digger => Some(MOLE_STEPS + 1),
        Kind::Normal => Some(BED_STEPS + 1),
        Kind::Sunflower => Some(BEAM_STEPS + 1),
        Kind::Newspaper => Some(RIP_AT[1] + 1),
        Kind::Catapult => Some(crate::data::ZIP_LAST + crate::data::ZIP_FLIGHT[1] + 2),
        Kind::PotatoMine => Some(SWELL_STEPS + SWELL_LEAP + 2 * SWELL_GAP + SWELL_REACH / SWELL_SPEED + 3),
        Kind::Chomper => Some(crate::data::GAPE_STEPS + crate::data::GAPE_SUCK + crate::data::GAPE_SHUT + 1),
        _ => None,
    }
}

const SWEEP_RATE: i32 = 400; // 12 shots a second, in thousandths of a shot per step
/// The swollen mine: what a ring of the wave does in the middle and at its end, what the three of them are worth, the steps between
/// them, and how far each pushes in the middle and at the end.
const SWELL_DAMAGE: [i32; 2] = [900, 400];
const SWELL_RINGS: [i32; 3] = [1000, 500, 500];
const SWELL_GAP: i32 = 8;
const SWELL_PUSH: [i32; 2] = [1200, 500];
const SWEEP_DAMAGE: i32 = 330;
const SWEEP_STEPS: i32 = 150;
const LAST_WAIT: i32 = 12;
/// The last pea is worth ten of the sweep and reaches one cell to each side, bodies included.
const LAST_DAMAGE: i32 = 10 * SWEEP_DAMAGE;
const LAST_HALF_WIDTH: i32 = 600;
/// Five melons, one after the other, each bigger than the one before. The pace is that of the loop in his clip.
const MELON_FIRST: i32 = 10;
const MELON_GAP: i32 = 26;
const MELON_FLIGHT: i32 = 24;
const MELON_DAMAGE: [i32; 5] = [600, 800, 1000, 1200, 1500];
const MELON_RADIUS: [i32; 5] = [1000, 1250, 1500, 1750, 2000];
/// The frost bell: so many taps in so many steps, what a tap does and the ice it throws, then everything cracks.
const TAPS: i32 = 8;
const TAP_STEPS: i32 = 135;
const TAP_FREEZE: i32 = 60;
const TAP_DAMAGE: i32 = 4000;
/// How far from the pointer somebody may stand to be meant.
const TAP_NEAR: i32 = 1200;
const SHARD_DAMAGE: i32 = 1200;
const SHARD_REACH: i32 = 1600;
const CRACK_DAMAGE: i32 = 1500;
const CRACK_WAIT: i32 = 14;
const CRACK_REST: i32 = 8;
/// The rolling walnut: top speed and how quickly he follows the mouse, or runs out without it (units per step, and per step
/// again), what a blow does in permille of his life, and the steps until he can hit the same one again.
const ROLL_SPEED: i32 = 6000;
const ROLL_PULL: i32 = 450;
const ROLL_DRAG: i32 = 120;
/// His life for this: hit points at one star times six, scaled by the configured five-star multiplier.
const ROLL_LIFE: i32 = 6000;
const ROLL_DAMAGE: i32 = 120;
const ROLL_AGAIN: i32 = 24;
const ROLL_PUSH: i32 = 800;
const ROLL_TAUNT: i32 = 90;
const SLING_DAMAGE: i32 = 400;
/// The digging gravedigger: speed and how fast he turns (units per step, and per step again), what the falling ground and the
/// last blow do, the steps until the ground can strike the same one again, how long it holds him, and the last push.
const MOLE_SPEED: i32 = 5400;
const MOLE_PULL: i32 = 1100;
const MOLE_DAMAGE: i32 = 2000;
const MOLE_LAST: i32 = 3500;
const MOLE_AGAIN: i32 = 24;
const MOLE_DAZE: i32 = 12;
const MOLE_PUSH: i32 = 1000;
/// A point of his way in sixteen bits, to a twenty-fifth of a cell.
const MOLE_GRAIN: i32 = CELL / 25;
/// The sleepwalker's bed: speed, how quickly it follows the mouse and how it runs out without it (units per step, and per step
/// again), what it does to those it runs over and when it breaks, the steps until it can run over the same one again, how
/// drowsy they get, how long both hold them, the last push, and how many small ones fall out of it on the way at most.
const BED_SPEED: i32 = 6600;
const BED_PULL: i32 = 650;
const BED_DRAG: i32 = 150;
const BED_DAMAGE: i32 = 3000;
const BED_LAST: i32 = 4500;
const BED_AGAIN: i32 = 24;
const BED_DROWSY: i32 = 550;
const BED_DAZE: i32 = 12;
const BED_SLUMBER: i32 = 45;
const BED_PUSH: i32 = 800;
const BED_DREAMS: i32 = 4;
/// The sunflower's big beam: how fast it follows the mouse (units per step), what a beat gives back in permille of life and
/// takes from an enemy, and what everybody gets back when the sun goes down. She has no attack of her own, so the burn
/// counts from the strength of a pea.
const BEAM_SPEED: i32 = 9000;
const BEAM_HEAL: i32 = 80;
const BEAM_BURN: i32 = 300;
const BEAM_FORCE: i32 = 100;
const BEAM_LAST: i32 = 250;
/// The reader: what a blade of paper does, half its width on top of the body it cuts, and what the last great cut does and pushes.
const SLASH_DAMAGE: i32 = 900;
const SLASH_WIDE: i32 = 300;
const RIP_DAMAGE: i32 = 3000;
const RIP_PUSH: i32 = 1500;
/// Where the last flight comes down the ground shakes: damage, reach and push in thousandths, daze in steps.
const QUAKE_DAMAGE: i32 = 600;
const QUAKE_REACH: i32 = 2000;
const QUAKE_PUSH: i32 = 1000;
const QUAKE_DAZE: i32 = 30;
/// How far a unit killed by the slingshot flies, in thousandths of a cell.
const SLING_FLING: i32 = 2000;
const SLING_TRIES: i32 = 3;
/// Pulling back this far gives the full eight cells.
const SLING_PULL: i32 = 3 * CELL;

impl Battle {
    pub fn ult_of(&self, side: Side) -> Option<&Ult> {
        self.ults[side.i()].as_ref()
    }

    /// Readiness, start and course of the ultimates.
    pub(crate) fn ultimates(&mut self, r: &Rules, input: &[Input; 2], blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        if !r.skills || !r.ults {
            return;
        }
        for i in 0..self.units.len() {
            let u = &mut self.units[i];
            if u.ult < 0 || !u.up() {
                continue;
            }
            let (side, kind) = (u.side, u.kind);
            if u.ult > 0 {
                u.ult = (u.ult - if u.lit { 1250 } else { 1000 }).max(0);
                if u.ult == 0 {
                    u.ult_wait = r.ult_wait;
                    ev.push(Event::UltReady { unit: i as u16, steps: r.ult_wait });
                }
                continue;
            }
            u.ult_wait = (u.ult_wait - 1).max(0);
            let go = input[side.i()].ult == Some(i as u16) || u.ult_wait == 0;
            if go && u.free() && !u.silenced() && !u.busy() && self.ults[side.i()].is_none() && self.foes(side).next().is_some() {
                self.interrupt(i, ev);
                let u = &mut self.units[i];
                (u.ult, u.ult_wait, u.in_ult) = (-1, 0, true);
                self.ults[side.i()] = Some(Ult { by: i as u16, t: 0, load: 0, kills: 0, tries: if kind == Kind::Frost { TAPS } else { SLING_TRIES }, was_down: false, taken: false, idle: 0, last: V2::default(), played: false, trail: vec![], halt: 0, fly: V2::default(), fly_left: 0, hit: vec![] });
                ev.push(Event::UltStart { unit: i as u16, intro: r.ult_intro });
            }
        }
        for side in Side::BOTH {
            let Some(mut u) = self.ults[side.i()].take() else { continue };
            let i = u.by as usize;
            let given = input[side.i()];
            pilot::watch(self, side, &mut u);
            // The hand only points; the stand-in does the pulling, tapping and shaking.
            let mut spot = false;
            if let Some(m) = given.mouse {
                let (at, empty) = self.meant(i, m);
                (u.last, u.trail, spot) = (m, vec![at], empty);
            }
            let mut hand = pilot::stand_in(self, side, &u);
            if spot && matches!(self.units[i].kind, Kind::Nut | Kind::Digger | Kind::Normal) {
                // To an empty spot he goes and stays there; only through somebody he runs on.
                hand.mouse = u.trail.first().copied();
            }

            u.t += 1;
            let t = u.t - r.ult_intro;
            let end = length(self.units[i].kind).unwrap_or(0);
            // Time never cuts off a flight: he comes down first.
            let late = t >= end;
            let mut done = late && u.fly_left <= 0;
            if t > 0 && !done {
                match self.units[i].kind {
                    k if k.talented() => self.talent_ultimate(r, i, t, hand.mouse.or_else(||u.trail.last().copied()), blows, ev),
                    Kind::Pea if t < SWEEP_STEPS => self.sweep(r, i, &mut u, hand, ev),
                    Kind::Pea => self.last_pea(r, i, t - SWEEP_STEPS, ev),
                    k if k.trio() || matches!(k, Kind::StormIris | Kind::FistRadish | Kind::DrumZombie | Kind::SickleZombie) => {
                        if let Some(at) = hand.mouse.or_else(|| u.trail.last().copied()) {
                            if at != self.units[i].pos { self.units[i].face = at.sub(self.units[i].pos).with_len(1000); }
                            if matches!(t % 30, 6 | 16 | 26) {
                                self.storm_action(r, i, at, Cause::Ult, blows, ev);
                            }
                        }
                    }
                    Kind::LanternBerry | Kind::MothCatcher => {
                        if let Some(at) = hand.mouse.or_else(|| u.trail.last().copied()) {
                            self.garden_ult(r, i, t, at, blows, ev);
                        }
                    }
                    Kind::MelonPult => self.melons(r, i, &u, t, hand, ev),
                    Kind::Charger => done = self.sling(r, i, &mut u, hand, late, blows, ev),
                    Kind::Gargantuar => self.ring_out(r, i, &mut u, t, hand, blows, ev),
                    Kind::Buckethead => self.cover(r, i, &mut u, t, hand, blows, ev),
                    Kind::Frost => done = self.shatter(r, i, &mut u, t, hand, blows, ev),
                    Kind::Nut => done = self.roll(r, i, &mut u, t, hand, blows, ev),
                    Kind::Digger => done = self.undermine(r, i, &mut u, t, hand, blows, ev),
                    Kind::Normal => done = self.bed_ride(r, i, &mut u, t, hand, blows, ev),
                    Kind::Sunflower => done = self.beam(r, i, &mut u, t, hand, blows, ev),
                    Kind::Newspaper => done = self.rip(r, i, &u, t, hand, blows, ev),
                    Kind::Catapult => self.zip(r, i, &u, t, hand.mouse, ev),
                    Kind::PotatoMine => done = self.swell(r, i, &mut u, t, hand, blows, ev),
                    Kind::Chomper => done = self.inhale(r, i, &mut u, t, hand, blows, ev),
                    _ => done = true,
                }
            }
            u.was_down = hand.down;
            if done {
                self.units[i].in_ult = false;
                self.units[i].lane = super::target::row_of(self.units[i].pos);
                if self.units[i].kind.trio() || self.units[i].kind.talented() || matches!(self.units[i].kind, Kind::LanternBerry | Kind::MothCatcher | Kind::StormIris | Kind::FistRadish | Kind::DrumZombie | Kind::SickleZombie) {
                    self.units[i].wait = self.units[i].wait.max(24_000); // recovery after the loop
                }
                ev.push(Event::UltEnd { unit: i as u16, kills: u.kills });
            } else {
                self.ults[side.i()] = Some(u);
            }
        }
    }

    /// What the ultimate of `i` is to hit when the light points at `m`, and whether that is empty ground. Whoever is nearest to
    /// the pointer is meant. A light that only strengthens a friend is no aim: then it is the enemy nearest to `i`. The
    /// frost bell can only tap somebody, so she always takes the one nearest to the pointer. The sunflower's beam is the light.
    fn meant(&self, i: usize, m: V2) -> (V2, bool) {
        let me = &self.units[i];
        if matches!(me.kind, Kind::Sunflower | Kind::ChronoBloom | Kind::MirrorOrchid) {
            return (m, true);
        }
        let nearest = |to: V2| self.foes(me.side).filter(|(_, f)| f.hp > 0).min_by_key(|(n, f)| (f.pos.dist2(to), *n)).map(|(_, f)| f.pos);
        let near = nearest(m).filter(|p| me.kind == Kind::Frost || p.within(m, 2 * CELL));
        let helps = m.within(me.pos, CELL) || self.friends(me.side).any(|(_, f)| f.pos.within(m, CELL));
        match near.or_else(|| if helps { nearest(me.pos) } else { None }) {
            Some(p) => (p, false),
            None => (m, true),
        }
    }

    /// Strength of ultimates: a multiple of the attack at one star, scaled by the configured five-star multiplier.
    pub(super) fn power(&self, r: &Rules, i: usize) -> i32 {
        pm(r.unit(self.units[i].kind).atk * crate::fx::HP, r.tactics.ultimate_scale(self.units[i].kind, r.ult_power))
    }

    /// Hold the button: a stream of piercing peas follows the mouse. Every kill makes it 10% faster.
    fn sweep(&mut self, r: &Rules, i: usize, u: &mut Ult, hand: Input, ev: &mut Vec<Event>) {
        let pos = self.units[i].pos;
        let Some(way) = hand.mouse.map(|m| m.sub(pos)).filter(|w| hand.down && *w != V2::default()) else { return };
        self.units[i].face = way.with_len(1000);
        u.load += pm(SWEEP_RATE, 1000 + 100 * u.kills);
        while u.load >= 1000 {
            u.load -= 1000;
            let shot = Shot {
                id: self.next_shot,
                by: i as u16,
                side: self.units[i].side,
                pos,
                vel: way.with_len(r.shot_speed),
                left: super::field_flight(r.shot_speed),
                damage: pm(self.power(r, i), SWEEP_DAMAGE),
                width: 0,
                pierce: true,
                hit: vec![],
                make: Make::Stream,
                burst: 0,
                wait: 0,
            };
            ev.push(Event::UltStroke { unit: i as u16, from: pos, dir: shot.vel });
            ev.push(Event::ShotFired { shot: shot.id, by: shot.by, at: pos, vel: shot.vel });
            self.shots.push(shot);
            self.next_shot += 1;
        }
    }

    /// Follows the mouse and drops a melon on it at every beat, each bigger than the one before. Without a mouse on the nearest enemy.
    fn melons(&mut self, r: &Rules, i: usize, u: &Ult, t: i32, hand: Input, ev: &mut Vec<Event>) {
        let pos = self.units[i].pos;
        let Some(to) = hand.mouse.or_else(|| u.trail.last().copied()) else { return };
        let way = to.sub(pos);
        if way != V2::default() {
            self.units[i].face = way.with_len(1000);
        }
        let n = (t - MELON_FIRST) / MELON_GAP;
        if t < MELON_FIRST || (t - MELON_FIRST) % MELON_GAP != 0 || n > 4 {
            return;
        }
        let n = n as usize;
        ev.push(Event::UltStroke { unit: i as u16, from: pos, dir: way });
        let l = Lob { id: 0, by: i as u16, side: self.units[i].side, from: pos, to, left: MELON_FLIGHT, damage: pm(self.power(r, i), MELON_DAMAGE[n]), radius: mc(MELON_RADIUS[n]), make: if n == 4 { Make::Giant } else { Make::Stream }, hops: 0 };
        self.lob(l, ev);
    }

    /// Everybody freezes. Each press breaks the enemy nearest to the mouse and throws ice at those around him; whom the ice
    /// kills breaks as well. After the last tap, or when time is up, the whole field cracks. `hit` holds whom ice has struck
    /// in the step before, `halt` counts down the end. Returns true when it is over.
    #[allow(clippy::too_many_arguments)]
    fn shatter(&mut self, r: &Rules, i: usize, u: &mut Ult, t: i32, hand: Input, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) -> bool {
        let (by, side, pos) = (i as u16, self.units[i].side, self.units[i].pos);
        if t == 1 {
            for n in self.foes(side).map(|(n, _)| n).collect::<Vec<_>>() {
                self.stun(r, n, TAP_FREEZE, ev);
                let f = &mut self.units[n];
                if f.unstoppable() { continue; }
                f.slow = if f.slow_t > 0 { f.slow.max(r.ult_slow) } else { r.ult_slow };
                f.slow_t = f.slow_t.max(TAP_FREEZE);
            }
        }
        for n in std::mem::take(&mut u.hit) {
            if matches!(self.units[n as usize].life, Life::Dead | Life::Down) {
                self.crumble(r, i, n, u, blows, ev);
            }
        }
        if u.halt > 0 {
            u.halt -= 1;
            if u.halt == CRACK_REST {
                for (n, f) in self.foes(side).filter(|(_, f)| f.hp > 0) {
                    blows.push(Blow { by, to: n as u16, amount: pm(self.power(r, i), CRACK_DAMAGE), dir: f.pos.sub(pos), cause: Cause::Ult });
                }
            }
            return u.halt == 0;
        }
        if t >= TAP_STEPS || (u.tries == 0 && u.hit.is_empty()) {
            u.halt = CRACK_WAIT + CRACK_REST;
            ev.push(Event::UltLast { unit: by, from: pos, dir: self.units[i].face, hit_in: CRACK_WAIT });
            return false;
        }
        let Some(m) = hand.mouse.filter(|_| hand.down && !u.was_down && u.tries > 0) else { return false };
        // A press on empty ground is not a tap.
        let near = self.foes(side).filter(|(_, f)| f.hp > 0 && f.pos.within(m, mc(TAP_NEAR))).min_by_key(|(n, f)| (f.pos.dist2(m), *n)).map(|(n, _)| n);
        let Some(n) = near else { return false };
        u.tries -= 1;
        let way = self.units[n].pos.sub(pos);
        if way != V2::default() {
            self.units[i].face = way.with_len(1000);
        }
        blows.push(Blow { by, to: n as u16, amount: pm(self.power(r, i), TAP_DAMAGE), dir: way, cause: Cause::Ult });
        self.crumble(r, i, n as u16, u, blows, ev);
        false
    }

    /// The ice on `n` breaks: everybody near gets a piece of it.
    fn crumble(&self, r: &Rules, i: usize, n: u16, u: &mut Ult, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let (by, at) = (i as u16, self.units[n as usize].pos);
        ev.push(Event::UltStroke { unit: by, from: at, dir: at.sub(self.units[i].pos) });
        for (m, f) in self.foes(self.units[i].side).filter(|(m, f)| *m != n as usize && f.hp > 0 && f.pos.within(at, mc(SHARD_REACH))) {
            blows.push(Blow { by, to: m as u16, amount: pm(self.power(r, i), SHARD_DAMAGE), dir: f.pos.sub(self.units[i].pos), cause: Cause::Ult });
            if !u.hit.contains(&(m as u16)) {
                u.hit.push(m as u16);
            }
        }
    }

    /// The end of the sweep: gathers for a moment, then one giant pea goes through the whole line it aimed at last.
    fn last_pea(&mut self, r: &Rules, i: usize, t: i32, ev: &mut Vec<Event>) {
        let (pos, face) = (self.units[i].pos, self.units[i].face);
        if t == 0 {
            ev.push(Event::UltLast { unit: i as u16, from: pos, dir: face, hit_in: LAST_WAIT });
        } else if t == LAST_WAIT {
            let shot = Shot {
                id: self.next_shot, by: i as u16, side: self.units[i].side, pos, vel: face.with_len(r.shot_speed * 2), left: super::field_flight(2 * r.shot_speed), damage: pm(self.power(r, i), LAST_DAMAGE), width: mc(LAST_HALF_WIDTH),
                pierce: true, hit: vec![], make: Make::Giant, burst: 0, wait: 0,
            };
            ev.push(Event::ShotFired { shot: shot.id, by: shot.by, at: pos, vel: shot.vel });
            self.shots.push(shot);
            self.next_shot += 1;
        }
    }

    /// Hold the button: the shut walnut rolls after the mouse and cannot stop or turn at once; he bounces off the edges. Every
    /// kill makes him bigger and heavier. Where he stops the ground shakes and everybody around goes for him. `hit` holds
    /// whom he has met and when. Returns true after the last blow.
    #[allow(clippy::too_many_arguments)]
    fn roll(&mut self, r: &Rules, i: usize, u: &mut Ult, t: i32, hand: Input, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) -> bool {
        let (by, side, pos) = (i as u16, self.units[i].side, self.units[i].pos);
        let big = u.kills.min(ROLL_MOST);
        let amount = pm(pm(pm(pm(r.unit(self.units[i].kind).hp * crate::fx::HP, r.tactics.ultimate_scale(self.units[i].kind, ROLL_LIFE)), r.tough), ROLL_DAMAGE), 1000 + 100 * big);
        if t >= ROLL_STEPS {
            let dir = if u.fly == V2::default() { self.units[i].face } else { u.fly };
            ev.push(Event::UltLast { unit: by, from: pos, dir, hit_in: 0 });
            let near: Vec<usize> = self.foes(side).filter(|(_, f)| f.hp > 0 && f.pos.within(pos, mc(ROLL_SLAM) + mc(r.body))).map(|(n, _)| n).collect();
            for n in near {
                let way = self.units[n].pos.sub(pos);
                let way = if way == V2::default() { dir } else { way };
                blows.push(Blow { by, to: n as u16, amount, dir: way, cause: Cause::Ult });
                self.shove(r, n, way, ROLL_PUSH, by, ev);
                if self.units[n].unstoppable() { continue; }
                (self.units[n].taunt, self.units[n].taunt_by) = (ROLL_TAUNT, by);
                ev.push(Event::Taunted { unit: n as u16, by, steps: ROLL_TAUNT });
            }
            return true;
        }
        if t == 1 {
            ev.push(Event::UltStroke { unit: by, from: pos, dir: self.units[i].face });
        }
        if u.halt > 0 {
            u.halt -= 1;
            return false;
        }
        let (want, grip) = match hand.mouse.filter(|_| hand.down) {
            // Slower only on the last bit, so that he comes to rest on the mouse instead of circling around it.
            Some(m) => (m.sub(pos).with_len(ROLL_SPEED.min(m.sub(pos).len() / 3)), ROLL_PULL),
            None => (V2::default(), ROLL_DRAG),
        };
        let change = want.sub(u.fly);
        u.fly = u.fly.add(if change.len() > grip { change.with_len(grip) } else { change });
        let mut to = pos.add(u.fly);
        let edge = V2::new(to.x.clamp(0, WIDTH), to.y.clamp(0, HEIGHT));
        if edge != to {
            let hard = u.fly.len() > ROLL_SPEED / 3;
            u.fly = V2::new(if edge.x != to.x { -pm(u.fly.x, 700) } else { u.fly.x }, if edge.y != to.y { -pm(u.fly.y, 700) } else { u.fly.y });
            to = edge;
            if hard {
                ev.push(Event::UltStroke { unit: by, from: to, dir: u.fly });
            }
        }
        self.units[i].pos = to;
        if u.fly.len() > ROLL_SPEED / 20 {
            self.units[i].face = u.fly.with_len(1000);
        }
        u.hit.retain(|x| t - ((x >> 8) as i32) < ROLL_AGAIN);
        let reach = mc(ROLL_REACH + ROLL_GROW * big);
        let met: Vec<usize> = self.foes(side).filter(|(n, f)| f.hp > 0 && f.pos.within(to, reach) && !u.hit.iter().any(|x| x & 255 == *n as u16)).map(|(n, _)| n).collect();
        for n in &met {
            let way = if u.fly == V2::default() { self.units[i].face } else { u.fly };
            u.hit.push((t as u16) << 8 | *n as u16);
            blows.push(Blow { by, to: *n as u16, amount, dir: way, cause: Cause::Ult });
            self.shove(r, *n, way, ROLL_PUSH, by, ev);
            self.units[*n].flung = r.sling_late;
        }
        if !met.is_empty() {
            // The weight of the blow: a moment's stop and a little less speed.
            (u.halt, u.fly) = (2, V2::new(pm(u.fly.x, 850), pm(u.fly.y, 850)));
        }
        false
    }

    /// The way the digging gravedigger has taken so far, one point every `MOLE_NOTE` steps; empty outside his ultimate.
    pub fn mole_way(&self, i: usize) -> Vec<V2> {
        let u = &self.units[i];
        let back = |c: &u16| V2::new((c >> 8) as i32 * MOLE_GRAIN, (c & 255) as i32 * MOLE_GRAIN);
        if u.kind == Kind::Digger && u.in_ult { u.herd.iter().map(back).collect() } else { vec![] }
    }

    /// Hold the button: he digs after the mouse, out of everybody's reach, and the ground he has passed falls in a moment
    /// later. When time is up he comes out like a geyser. `herd` of the unit holds his way, `hit` whom the ground has struck
    /// and when. Returns true after the last blow.
    #[allow(clippy::too_many_arguments)]
    fn undermine(&mut self, r: &Rules, i: usize, u: &mut Ult, t: i32, hand: Input, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) -> bool {
        let (by, side, pos) = (i as u16, self.units[i].side, self.units[i].pos);
        if t == 1 {
            let me = &mut self.units[i];
            // His trench from before is gone; the notes are needed for this.
            (me.focus_n, me.dash_left, me.life) = (0, 0, Life::Under);
            me.herd.clear();
            ev.push(Event::UltStroke { unit: by, from: pos, dir: me.face });
        }
        // Long enough never to run out by itself.
        self.units[i].life_t = MOLE_STEPS;
        let last = t >= MOLE_STEPS;
        if !last {
            let want = hand.mouse.filter(|_| hand.down).map_or(V2::default(), |m| m.sub(pos).with_len(MOLE_SPEED.min(m.sub(pos).len() / 3)));
            let change = want.sub(u.fly);
            u.fly = u.fly.add(if change.len() > MOLE_PULL { change.with_len(MOLE_PULL) } else { change });
            let to = pos.add(u.fly);
            let to = V2::new(to.x.clamp(0, WIDTH), to.y.clamp(0, HEIGHT));
            self.units[i].pos = to;
            if u.fly.len() > MOLE_SPEED / 20 {
                self.units[i].face = u.fly.with_len(1000);
            }
            if t % MOLE_NOTE == 1 {
                let grain = |v: i32| ((v + MOLE_GRAIN / 2) / MOLE_GRAIN).min(255) as u16;
                self.units[i].herd.push(grain(to.x) << 8 | grain(to.y));
            }
        }
        // What was dug `MOLE_LATE` steps ago falls in; at the end all the rest at once.
        u.hit.retain(|x| t - ((x >> 8) as i32) < MOLE_AGAIN);
        let due = |k: usize| k as i32 * MOLE_NOTE + 1 + MOLE_LATE;
        let falls: Vec<V2> = self.mole_way(i).into_iter().enumerate().filter(|(k, _)| due(*k) == t || (last && due(*k) > t)).map(|x| x.1).collect();
        let met: Vec<usize> = self.foes(side).filter(|(n, f)| f.hp > 0 && !u.hit.iter().any(|x| x & 255 == *n as u16) && falls.iter().any(|p| f.pos.within(*p, mc(MOLE_HALF)))).map(|(n, _)| n).collect();
        for n in met {
            u.hit.push((t as u16) << 8 | n as u16);
            let dir = V2::new(-self.units[n].face.x, -self.units[n].face.y);
            blows.push(Blow { by, to: n as u16, amount: pm(self.power(r, i), MOLE_DAMAGE), dir, cause: Cause::Ult });
            self.stun(r, n, MOLE_DAZE, ev);
        }
        if !last {
            return false;
        }
        let me = &mut self.units[i];
        (me.life, me.life_t) = (Life::Up, 0);
        me.herd.clear();
        let (at, face) = (me.pos, me.face);
        ev.push(Event::Emerge { unit: by, at });
        ev.push(Event::UltLast { unit: by, from: at, dir: face, hit_in: 0 });
        let near: Vec<usize> = self.foes(side).filter(|(_, f)| f.hp > 0 && f.pos.within(at, mc(MOLE_BLAST) + mc(r.body))).map(|(n, _)| n).collect();
        for n in near {
            let way = self.units[n].pos.sub(at);
            let way = if way == V2::default() { V2::new(side.forward() * 1000, 0) } else { way };
            blows.push(Blow { by, to: n as u16, amount: pm(self.power(r, i), MOLE_LAST), dir: way, cause: Cause::Ult });
            self.shove(r, n, way, MOLE_PUSH, by, ev);
            self.stun(r, n, 2 * MOLE_DAZE, ev);
        }
        true
    }

    /// Hold the button: he rides his bed after the mouse, right over everybody in the way; it is heavy and slides on in the
    /// curves. Who is run over gets drowsy, and for everybody it fells a small sleepwalker tumbles out. When time is up the bed
    /// breaks: whoever is near falls asleep, and two more climb out. `hit` holds whom it has met and when, `load` how many small
    /// ones have come for the kills. Returns true after the last blow.
    #[allow(clippy::too_many_arguments)]
    fn bed_ride(&mut self, r: &Rules, i: usize, u: &mut Ult, t: i32, hand: Input, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) -> bool {
        let (by, side, pos) = (i as u16, self.units[i].side, self.units[i].pos);
        if t == 1 {
            ev.push(Event::UltStroke { unit: by, from: pos, dir: self.units[i].face });
        }
        if u.load < u.kills.min(BED_DREAMS) {
            u.load += 1;
            self.dream(r, i, 1, ev);
        }
        // From above, so nobody is struck in the back.
        let down = |f: &super::Unit| V2::new(-f.face.x, -f.face.y);
        if t >= BED_STEPS {
            ev.push(Event::UltLast { unit: by, from: pos, dir: self.units[i].face, hit_in: 0 });
            let near: Vec<usize> = self.foes(side).filter(|(_, f)| f.hp > 0 && f.pos.within(pos, mc(BED_BLAST) + mc(r.body))).map(|(n, _)| n).collect();
            for n in near {
                let way = self.units[n].pos.sub(pos);
                let way = if way == V2::default() { V2::new(side.forward() * 1000, 0) } else { way };
                blows.push(Blow { by, to: n as u16, amount: pm(self.power(r, i), BED_LAST), dir: down(&self.units[n]), cause: Cause::Ult });
                self.shove(r, n, way, BED_PUSH, by, ev);
                self.lull(n, BED_DROWSY);
                self.stun(r, n, BED_SLUMBER, ev);
            }
            self.dream(r, i, 2, ev);
            return true;
        }
        let (want, grip) = match hand.mouse.filter(|_| hand.down) {
            Some(m) => (m.sub(pos).with_len(BED_SPEED.min(m.sub(pos).len() / 3)), BED_PULL),
            None => (V2::default(), BED_DRAG),
        };
        let change = want.sub(u.fly);
        u.fly = u.fly.add(if change.len() > grip { change.with_len(grip) } else { change });
        let to = pos.add(u.fly);
        let edge = V2::new(to.x.clamp(0, WIDTH), to.y.clamp(0, HEIGHT));
        // It scrapes along the edge.
        u.fly = V2::new(if edge.x == to.x { u.fly.x } else { 0 }, if edge.y == to.y { u.fly.y } else { 0 });
        self.units[i].pos = edge;
        if u.fly.len() > BED_SPEED / 20 {
            self.units[i].face = u.fly.with_len(1000);
        }
        u.hit.retain(|x| t - ((x >> 8) as i32) < BED_AGAIN);
        let met: Vec<usize> = self.foes(side).filter(|(n, f)| f.hp > 0 && f.pos.within(edge, mc(BED_REACH)) && !u.hit.iter().any(|x| x & 255 == *n as u16)).map(|(n, _)| n).collect();
        for n in met {
            u.hit.push((t as u16) << 8 | n as u16);
            blows.push(Blow { by, to: n as u16, amount: pm(self.power(r, i), BED_DAMAGE), dir: down(&self.units[n]), cause: Cause::Ult });
            self.lull(n, BED_DROWSY);
            self.stun(r, n, BED_DAZE, ev);
        }
        false
    }

    /// He tears his paper into blades and throws them where the light points, one after the other, faster and faster; each goes
    /// through everybody on its line. At the end he brings the great one down on all in front of him. Whoever still had a whole paper
    /// is furious from here on. Returns true after the last cut.
    #[allow(clippy::too_many_arguments)]
    fn rip(&mut self, r: &Rules, i: usize, u: &Ult, t: i32, hand: Input, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) -> bool {
        let (by, side, pos) = (i as u16, self.units[i].side, self.units[i].pos);
        if t == 1 && !self.units[i].raging {
            self.units[i].raging = true;
            ev.push(Event::Enraged { unit: by });
        }
        // Once the last cut is on its way its direction is fixed, so that it can be seen coming.
        let aim = hand.mouse.or_else(|| u.trail.last().copied()).map(|m| m.sub(pos)).filter(|w| *w != V2::default());
        if let Some(way) = aim.filter(|_| t <= RIP_AT[0]) {
            self.units[i].face = way.with_len(1000);
        }
        let face = self.units[i].face;
        if SLASHES.contains(&t) {
            let shot = Shot {
                id: self.next_shot, by, side, pos, vel: face.with_len(r.shot_speed), left: super::field_flight(r.shot_speed), damage: pm(self.power(r, i), SLASH_DAMAGE), width: mc(SLASH_WIDE),
                pierce: true, hit: vec![], make: Make::Stream, burst: 0, wait: 0,
            };
            ev.push(Event::UltStroke { unit: by, from: pos, dir: shot.vel });
            ev.push(Event::ShotFired { shot: shot.id, by, at: pos, vel: shot.vel });
            self.shots.push(shot);
            self.next_shot += 1;
        }
        if t == RIP_AT[0] {
            ev.push(Event::UltLast { unit: by, from: pos, dir: face, hit_in: RIP_AT[1] - RIP_AT[0] });
        }
        if t < RIP_AT[1] {
            return false;
        }
        let edge = mc(r.body);
        let ahead = |f: &super::Unit| { let way = f.pos.sub(pos); way.dot(face) * 1000 >= RIP_COS * way.len() as i64 * face.len() as i64 };
        let met: Vec<usize> = self.foes(side).filter(|(_, f)| f.hp > 0 && (f.pos.within(pos, 2 * edge) || (f.pos.within(pos, mc(RIP_REACH) + edge) && ahead(f)))).map(|(n, _)| n).collect();
        for n in met {
            let way = self.units[n].pos.sub(pos);
            let way = if way == V2::default() { face } else { way };
            blows.push(Blow { by, to: n as u16, amount: pm(self.power(r, i), RIP_DAMAGE), dir: way, cause: Cause::Ult });
            self.shove(r, n, way, RIP_PUSH, by, ev);
        }
        true
    }

    /// He sits on the ground, holds his breath and swells; then he leaps to where the light points and comes down with all his
    /// weight. Three rings run outwards from there, each strikes and pushes everybody once, the nearer the harder. He leaves a
    /// crater and digs in where he has landed. `tunnel` is where he comes down, `hit` who was struck by which ring.
    #[allow(clippy::too_many_arguments)]
    fn swell(&mut self, r: &Rules, i: usize, u: &mut Ult, t: i32, hand: Input, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) -> bool {
        let (by, side, pos) = (i as u16, self.units[i].side, self.units[i].pos);
        let down = SWELL_STEPS + SWELL_LEAP;
        if t <= SWELL_STEPS {
            let to = hand.mouse.or_else(|| u.trail.last().copied()).unwrap_or(pos);
            let to = V2::new(to.x.clamp(0, WIDTH), to.y.clamp(0, HEIGHT));
            let me = &mut self.units[i];
            me.tunnel = to;
            // The crater he sat in is where he is going now.
            me.spin_dir.x = 0;
            if to != pos {
                me.face = to.sub(pos).with_len(1000);
            }
            if t == SWELL_STEPS {
                ev.push(Event::UltStroke { unit: by, from: pos, dir: me.face });
            }
            return false;
        }
        if t <= down {
            let me = &mut self.units[i];
            let (way, left) = (me.tunnel.sub(pos), down - t + 1);
            me.pos = pos.add(V2::new(way.x / left, way.y / left));
            if t < down {
                return false;
            }
            (me.risen, me.focus_n, me.spin_dir) = (false, 0, V2::new(CRATER_STEPS, 0));
            ev.push(Event::UltLast { unit: by, from: me.pos, dir: me.face, hit_in: 0 });
        }
        let (at, power) = (self.units[i].pos, self.power(r, i));
        for (k, share) in SWELL_RINGS.iter().enumerate() {
            let far = ((t - down + 1 - k as i32 * SWELL_GAP) * SWELL_SPEED).min(SWELL_REACH);
            if far <= 0 {
                continue;
            }
            let mark = |n: usize| (k as u16) << 12 | n as u16;
            let met: Vec<(usize, V2)> = self.foes(side).filter(|(n, f)| f.hp > 0 && f.pos.within(at, mc(far) + mc(r.body)) && !u.hit.contains(&mark(*n))).map(|(n, f)| (n, f.pos.sub(at))).collect();
            for (n, way) in met {
                u.hit.push(mark(n));
                let part = (way.len() as i64 * 1000 / mc(SWELL_REACH) as i64).min(1000) as i32;
                let mid = |v: [i32; 2]| v[0] + pm(v[1] - v[0], part);
                let way = if way == V2::default() { V2::new(side.forward() * 1000, 0) } else { way };
                // From above, so nobody is struck in the back.
                let dir = V2::new(-self.units[n].face.x, -self.units[n].face.y);
                blows.push(Blow { by, to: n as u16, amount: pm(pm(power, mid(SWELL_DAMAGE)), *share), dir, cause: Cause::Ult });
                self.shove(r, n, way, mid(SWELL_PUSH), by, ev);
            }
        }
        false
    }

    /// Hold the button: a wide beam of sunlight glides after the mouse. Friends in it are healed again and again, enemies are
    /// burnt. When the sun goes down everybody of hers gets a last share. `fly` is the middle of the beam on the board. Returns
    /// true after that.
    #[allow(clippy::too_many_arguments)]
    fn beam(&mut self, r: &Rules, i: usize, u: &mut Ult, t: i32, hand: Input, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) -> bool {
        let (by, side, pos) = (i as u16, self.units[i].side, self.units[i].pos);
        if t == 1 {
            u.fly = pos;
            ev.push(Event::UltStroke { unit: by, from: pos, dir: self.units[i].face });
        }
        let friends = |b: &Battle| b.units.iter().enumerate().filter(|(_, f)| f.side == side && f.up() && f.hp > 0).map(|(n, f)| (n, f.pos, f.max_hp)).collect::<Vec<_>>();
        if t >= BEAM_STEPS {
            ev.push(Event::UltLast { unit: by, from: pos, dir: self.units[i].face, hit_in: 0 });
            for (n, _, life) in friends(self) {
                self.mend(i, n, pm(life, BEAM_LAST), true, ev);
            }
            return true;
        }
        let Some(m) = hand.mouse.filter(|_| hand.down) else { return false };
        let way = m.sub(u.fly);
        let to = if way.len() <= BEAM_SPEED { m } else { u.fly.add(way.with_len(BEAM_SPEED)) };
        u.fly = V2::new(to.x.clamp(0, WIDTH), to.y.clamp(0, HEIGHT));
        if u.fly != pos {
            self.units[i].face = u.fly.sub(pos).with_len(1000);
        }
        if t % BEAM_BEAT != 0 {
            return false;
        }
        for (n, _, life) in friends(self).into_iter().filter(|x| x.1.within(u.fly, mc(BEAM_REACH))) {
            self.mend(i, n, pm(life, BEAM_HEAL), true, ev);
        }
        let amount = pm(pm(BEAM_FORCE * crate::fx::HP, r.tactics.ultimate_scale(self.units[i].kind, r.ult_power)), BEAM_BURN);
        for (n, f) in self.foes(side).filter(|(_, f)| f.hp > 0 && f.pos.within(u.fly, mc(BEAM_REACH))) {
            // From above, so nobody is struck in the back.
            blows.push(Blow { by, to: n as u16, amount, dir: V2::new(-f.face.x, -f.face.y), cause: Cause::Ult });
        }
        false
    }

    /// Press, pull back, let go: flies the other way, bounces off the edges, hits everyone on the way once.
    /// The last landing shakes the ground. Returns true after it.
    #[allow(clippy::too_many_arguments)]
    fn sling(&mut self, r: &Rules, i: usize, u: &mut Ult, hand: Input, late: bool, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) -> bool {
        if u.fly_left <= 0 {
            if u.tries == 0 {
                return true;
            }
            let pos = self.units[i].pos;
            if let (true, false, Some(m)) = (u.was_down, hand.down, hand.mouse) {
                let pull = pos.sub(m);
                let far = pull.len().min(SLING_PULL);
                if far > mc(200) {
                    u.fly = pull.with_len(r.sling_speed);
                    u.fly_left = (8 * CELL as i64 * far as i64 / SLING_PULL as i64) as i32;
                    u.tries -= 1;
                    u.hit.clear();
                    self.units[i].face = pull.with_len(1000);
                    ev.push(Event::UltStroke { unit: i as u16, from: pos, dir: u.fly });
                }
            }
            return false;
        }
        if u.halt > 0 {
            u.halt -= 1;
            return false;
        }
        let mut to = self.units[i].pos.add(u.fly);
        if to.x < 0 || to.x > WIDTH {
            to.x = if to.x < 0 { -to.x } else { 2 * WIDTH - to.x };
            u.fly.x = -u.fly.x;
        }
        if to.y < 0 || to.y > HEIGHT {
            to.y = if to.y < 0 { -to.y } else { 2 * HEIGHT - to.y };
            u.fly.y = -u.fly.y;
        }
        u.fly_left -= r.sling_speed;
        self.units[i].pos = to;
        let mut struck: Vec<usize> = self.foes(self.units[i].side).filter(|(n, f)| f.hp > 0 && !u.hit.contains(&(*n as u16)) && f.pos.within(to, mc(900))).map(|(n, _)| n).collect();
        // With a halt he meets them one after the other, the nearest first.
        struck.sort_by_key(|n| (self.units[*n].pos.dist2(to), *n));
        struck.truncate(if r.sling_pause > 0 { 1 } else { usize::MAX });
        for n in struck {
            u.hit.push(n as u16);
            u.halt = r.sling_pause;
            let amount = pm(self.power(r, i), SLING_DAMAGE);
            blows.push(Blow { by: i as u16, to: n as u16, amount, dir: u.fly, cause: Cause::Ult });
            self.shove(r, n, u.fly, if r.sling_late { SLING_FLING } else { 1000 }, i as u16, ev);
            self.units[n].flung = r.sling_late;
        }
        let last = u.fly_left <= 0 && (u.tries == 0 || late);
        if last {
            self.quake(r, i, blows, ev);
        }
        last
    }

    /// Three blows with the bell towards the mouse, each heavier and wider than the one before. `fly` is where the next
    /// one comes down, seen from him, `halt` how many steps are left until then.
    #[allow(clippy::too_many_arguments)]
    fn ring_out(&mut self, r: &Rules, i: usize, u: &mut Ult, t: i32, hand: Input, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let Some(b) = BELL_BLOWS.get((SLING_TRIES - u.tries) as usize) else { return };
        let (pos, side) = (self.units[i].pos, self.units[i].side);
        let way = hand.mouse.map(|m| m.sub(pos)).filter(|w| *w != V2::default()).unwrap_or_else(|| if u.fly == V2::default() { V2::new(side.forward() * CELL, 0) } else { u.fly });
        self.units[i].face = way.with_len(1000);
        u.fly = way.with_len(mc(BELL_AHEAD));
        u.halt = b.at - t;
        if u.halt == b.windup {
            ev.push(Event::AttackStart { unit: i as u16, target: None, hit_in: b.windup });
        }
        if u.halt > 0 {
            return;
        }
        u.tries -= 1;
        let spot = pos.add(u.fly);
        ev.push(Event::UltStroke { unit: i as u16, from: pos, dir: u.fly });
        let near: Vec<usize> = self.foes(side).filter(|(_, f)| f.hp > 0 && f.pos.within(spot, mc(b.reach) + mc(r.body))).map(|(n, _)| n).collect();
        for n in near {
            let out = self.units[n].pos.sub(spot);
            let out = if out == V2::default() { u.fly } else { out };
            blows.push(Blow { by: i as u16, to: n as u16, amount: pm(self.power(r, i), b.damage), dir: out, cause: Cause::Ult });
            if b.push > 0 {
                self.shove(r, n, out, b.push, i as u16, ev);
            }
            self.stun(r, n, b.daze, ev);
        }
    }

    /// Three times the tub comes down on the mouse. Whoever is under it cannot move; shaking the mouse from side to side
    /// knocks them about, and when the tub lifts the steam throws them out. `fly` is the place on the board, `halt` the steps
    /// until it comes down (under the tub: 0, or -1 and -2 for the way it was shaken last), `fly_left` the steps it still
    /// stays, `load` the shakes so far and `hit` who is under it. `dash` of the unit holds the turning point of the mouse and
    /// the step of the last shake.
    #[allow(clippy::too_many_arguments)]
    fn cover(&mut self, r: &Rules, i: usize, u: &mut Ult, t: i32, hand: Input, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let round = TUB_AIM + TUB_HOLD;
        let (n, k) = ((t - 1) / round, (t - 1) % round);
        let (pos, side) = (self.units[i].pos, self.units[i].side);
        u.tries = TUB_ROUNDS - n;
        if k < TUB_AIM {
            (u.halt, u.fly_left, u.load) = (TUB_AIM - k, 0, 0);
            // The last moment before it falls the place is fixed, so that it can be seen coming.
            if k < TUB_AIM - 5 {
                let to = hand.mouse.or(u.trail.last().copied()).unwrap_or(pos);
                u.fly = V2::new(to.x.clamp(0, WIDTH), to.y.clamp(0, HEIGHT));
            }
            let way = u.fly.sub(pos);
            if way != V2::default() {
                self.units[i].face = way.with_len(1000);
            }
            return;
        }
        let spot = u.fly;
        u.fly_left = round - 1 - k;
        let mut share = 0;
        if k == TUB_AIM {
            u.halt = 0;
            u.hit = self.foes(side).filter(|(_, f)| f.hp > 0 && f.pos.within(spot, mc(TUB_REACH))).map(|(n, _)| n as u16).collect();
            self.units[i].dash = V2::new(hand.mouse.map_or(spot.x, |m| m.x), k);
            ev.push(Event::UltStroke { unit: i as u16, from: pos, dir: spot.sub(pos) });
            for n in u.hit.clone() {
                if !self.units[n as usize].unstoppable() { self.interrupt(n as usize, ev); }
            }
            share = TUB_SLAM;
        } else if u.fly_left == 0 {
            share = TUB_VENT;
        } else if let Some(m) = hand.mouse {
            let turn = self.units[i].dash;
            let way = m.x - turn.x;
            let on = if way < 0 { -1 } else { -2 };
            if on == u.halt {
                self.units[i].dash.x = m.x;
            } else if way.abs() >= mc(250) {
                (u.halt, self.units[i].dash.x) = (on, m.x);
                if u.load < TUB_SHAKES && k - turn.y >= 5 {
                    u.load += 1;
                    self.units[i].dash.y = k;
                    share = TUB_SHAKE;
                }
            }
        }
        for n in u.hit.iter().map(|n| *n as usize) {
            let f = &mut self.units[n];
            if !f.up() || f.hp <= 0 {
                continue;
            }
            let out = f.pos.sub(spot);
            if !f.in_ult && !f.unstoppable() {
                (f.push, f.push_t, f.push_by) = (V2::default(), 2, i as u16);
            }
            if share == 0 {
                continue;
            }
            // From above, so nobody is struck in the back.
            let dir = V2::new(-f.face.x, -f.face.y);
            blows.push(Blow { by: i as u16, to: n as u16, amount: pm(self.power(r, i), share), dir, cause: Cause::Ult });
            if share == TUB_VENT {
                self.shove(r, n, if out == V2::default() { V2::new(side.forward() * 1000, 0) } else { out }, 1000, i as u16, ev);
            }
        }
    }

    fn quake(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let at = self.units[i].pos;
        ev.push(Event::DashEnd { unit: i as u16, at, hit: None });
        let near: Vec<usize> = self.foes(self.units[i].side).filter(|(_, f)| f.hp > 0 && f.pos.within(at, mc(QUAKE_REACH))).map(|(n, _)| n).collect();
        for n in near {
            let way = self.units[n].pos.sub(at);
            let way = if way == V2::default() { V2::new(self.units[i].side.forward() * 1000, 0) } else { way };
            blows.push(Blow { by: i as u16, to: n as u16, amount: pm(self.power(r, i), QUAKE_DAMAGE), dir: way, cause: Cause::Ult });
            // Whom he has just struck is already flying.
            if !self.units[n].flung {
                self.shove(r, n, way, QUAKE_PUSH, i as u16, ev);
            }
            self.stun(r, n, QUAKE_DAZE, ev);
        }
    }
}
