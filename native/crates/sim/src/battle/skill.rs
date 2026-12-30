//! Energy and the skills from three stars on.

use super::damage::from_behind;
use super::target::row_of;
use super::{Battle, Blow, Cause, Event, Input, Life, Lob, Make, Shot, NONE};
use crate::board::{row_y, HEIGHT, WIDTH, BOARD_REACH};
use crate::data::{Class, GLIDE_GAP};
use crate::data::{Kind, DREAM_CROWD, DROWSY_STEPS, SLUMBER};
use crate::data::{SCRAP_BEAT, SCRAP_REACH, SCRAP_STEPS};
use crate::data::{DIVE_AGAIN, TRENCH_HALF, TRENCH_SLOW, TRENCH_STEPS, TRENCH_TRIP};
use crate::data::{peal_out, peal_steps, Rules, Skill, Trait, ICE_SLOW, ICE_STEPS, PEAL_SPEED, PEAL_TURN, TOLL_GAP, TOLL_SPEED, TOLL_WAVES, WALL_AHEAD, WALL_BEAT, WALL_DEEP, WALL_STEPS};
use crate::fx::{mc, pm, sweep, CELL, V2};

mod chomp;
mod coffin;
mod ember;
mod storm;
mod trio;
mod mine;

/// Within `reach` of the body's edge and at most the given angle off `dir` (cosine in permille).
fn in_front(from: V2, dir: V2, to: V2, reach: i32, cos: i64) -> bool {
    let way = to.sub(from);
    from.within(to, reach) && way.dot(dir) * 1000 >= cos * way.len() as i64 * dir.len() as i64
}
const COS_30: i64 = 866;
const COS_60: i64 = 500;
const COS_90: i64 = 0;
/// Steps from the blow of the bell until its last ring has died away.
fn toll_steps(reach: i32) -> i32 {
    (TOLL_WAVES - 1) * TOLL_GAP + (reach + TOLL_SPEED - 1) / TOLL_SPEED
}
/// Entry in `herd` for "ring `wave` has struck unit `n`".
fn toll_mark(wave: i32, n: usize) -> u16 {
    (wave as u16) << 12 | n as u16
}
/// Steps between the shots of a volley.
const VOLLEY_GAP: i32 = 4;
/// Bounces of the big melon from four stars on, and the steps each of them and a slice are in the air.
const MELON_HOPS: i32 = 2;
const HOP_TIME: i32 = 14;
const SLICES: usize = 4;
/// Entry in `herd` for "the gravedigger has dug to unit `n`"; the plain number stands for "has stumbled into the trench".
const DUG: u16 = 1 << 15;

impl super::Unit {
    /// The gravedigger's trench as far as it has fallen in: where he went down, where he turned at five stars, and its end.
    /// `dash` holds the first, `spin_dir` the second, `tunnel` where he is going and `focus_n` the steps it still stays.
    pub fn trench(&self) -> Option<[V2; 3]> {
        let Skill::Dig { steps, .. } = self.kind.skill() else { return None };
        if self.star < 4 || self.focus_n <= 0 || self.in_ult || !self.alive() {
            return None;
        }
        let way = self.tunnel.sub(self.spin_dir);
        let done = if self.life == Life::Under { (steps - self.life_t).clamp(0, steps) } else { steps };
        let part = |v: i32| (v as i64 * done as i64 / steps as i64) as i32;
        Some([self.dash, self.spin_dir, self.spin_dir.add(V2::new(part(way.x), part(way.y)))])
    }
}

impl Battle {
    pub(crate) fn gain(&mut self, r: &Rules, i: usize, amount: i32) {
        let u = &mut self.units[i];
        if r.skills && u.star >= 3 && !r.mute.contains(&u.kind) && u.kind.skill() != Skill::None && u.cast == 0 {
            let amount = if u.lit { pm(amount, r.lit_charge) } else { amount };
            // Beyond full only in the light, up to a second skill in store; leaving the light takes nothing away.
            let most = if u.lit { 2 * r.energy_full } else { r.energy_full.max(u.energy) };
            u.energy = (u.energy + amount).min(most);
        }
    }

    /// Where the computer would aim the skill of `i`; None while it would do nothing.
    pub fn auto_aim(&self, r: &Rules, i: usize) -> Option<V2> {
        let u = &self.units[i];
        let four = (u.star >= 4) as usize;
        let edge = mc(r.body);
        // Whom the light of his side points at comes first, as long as the skill reaches him: one light leads everybody.
        let point = self.pointed[u.side.i()];
        let preferred = if point == NONE { None } else { self.ranged_tie(r, i).or(Some(point as usize)) };
        let named = preferred.and_then(|n| self.units.get(n)).filter(|f| f.side != u.side && f.up()).map(|f| f.pos);
        let named = |range: i32| named.filter(|p| u.pos.within(*p, range));
        let near = |range: i32| named(range).or_else(|| self.nearest(i, range, false).map(|t| self.units[t].pos));
        match u.kind.skill() {
            Skill::Talent => self.talent_aim(r, i, preferred),
            Skill::Pulse => match r.unit(u.kind).special {
                Trait::Mist => self.mist_target(i, mc(3500)),
                Trait::Prism => near(mc(7200)),
                Trait::Beacon => near(mc(2050)).or_else(|| self.mist_target(i, mc(2300))),
                _ => near(mc(2100)),
            },
            Skill::Arc => near(mc(r.unit(u.kind).range)),
            Skill::Breaker | Skill::Crescent => near(mc(1950)),
            Skill::Rally => near(mc(2400)).or_else(|| self.friends(u.side).find(|(_, f)| f.hp < f.max_hp && f.pos.within(u.pos, mc(2400))).map(|(_, f)| f.pos)),
            Skill::None => None,
            // The small mines fly with his next blast, see `go_off`.
            Skill::Mine { .. } => None,
            Skill::Fetch { reach, .. } => named(mc(reach)).or_else(|| self.fetchable(i, mc(reach))),
            // Through as many as possible; the nearest of equals.
            Skill::HeavyShot { half_width, .. } => {
                let foes: Vec<V2> = self.foes(u.side).map(|(_, f)| f.pos).filter(|p| u.pos.within(*p, BOARD_REACH)).collect();
                let struck = |at: V2| foes.iter().filter(|p| sweep(u.pos, at.sub(u.pos).with_len(BOARD_REACH), **p, edge + mc(half_width)).is_some()).count();
                named(BOARD_REACH).or_else(|| foes.iter().copied().max_by_key(|p| (struck(*p), std::cmp::Reverse(u.pos.dist2(*p)))))
            }
            Skill::Bash { reach, .. } => near(mc(reach) + edge),
            Skill::Swat { reach, .. } => near(mc(reach[(u.star as usize - 3).min(2)]) + edge),
            // Open the shield if a seed will cross this net when the cast really lands.
            Skill::Net { reach, .. } => {
                let radius = mc(reach[(u.star as usize - 3).min(2)]);
                near(radius).or_else(|| self.lobs.iter().find(|l| l.side != u.side && l.left > r.cast_time
                    && self.units[l.by as usize].kind == Kind::LanternBerry
                    && l.ember_at(r, r.cast_time).within(u.pos, radius)).map(|l| l.from))
            }
            // Where most enemies stand close together; the farthest of equals, as with his plain throw.
            Skill::Flare { radius, .. } | Skill::Melon { radius, .. } => {
                let wide = mc(radius[(u.star as usize - 3).min(2)]);
                let foes: Vec<V2> = self.foes(u.side).map(|(_, f)| f.pos).filter(|p| u.pos.within(*p, BOARD_REACH)).collect();
                named(BOARD_REACH).or_else(|| foes.iter().copied().max_by_key(|p| (foes.iter().filter(|q| q.within(*p, wide)).count(), u.pos.dist2(*p))))
            }
            // The same for the big coffin.
            Skill::Coffin { radius, .. } => {
                let wide = mc(radius[(u.star as usize - 3).min(2)]);
                let foes: Vec<V2> = self.foes(u.side).map(|(_, f)| f.pos).collect();
                named(BOARD_REACH).or_else(|| foes.iter().copied().max_by_key(|p| (foes.iter().filter(|q| q.within(*p, wide)).count(), u.pos.dist2(*p))))
            }
            Skill::Bell { reach, .. } => near(mc(reach[(u.star as usize - 3).min(2)])),
            Skill::Flail { radius, .. } => near(mc(radius) + edge),
            // Only when the blow itself will meet somebody, not just the rings.
            Skill::Toll { ahead, reach, .. } => near(mc(ahead + reach[0] * 3 / 4)),
            Skill::SpotHeal { .. } => {
                let share = |n: usize| self.units[n].hp as i64 * 10_000 / self.units[n].max_hp.max(1) as i64;
                let hurt = self.touching(i).into_iter().filter(|n| share(*n) < r.heal_below as i64 * 10).min_by_key(|n| (!self.units[*n].lit, share(*n), *n));
                // At five stars a fallen friend is reason enough.
                hurt.or_else(|| self.fallen(r, i)).map(|n| self.units[n].pos)
            }
            // From four stars on also when somebody stands close enough for the steam.
            Skill::Duck { reach, .. } => {
                let shot_at = self.shots.iter().any(|s| s.side != u.side && s.pos.within(u.pos, 5 * CELL));
                if shot_at || (four == 1 && near(mc(reach[0])).is_some()) { near(BOARD_REACH) } else { None }
            }
            Skill::Dig { .. } => {
                let side = u.side.forward();
                // Somebody else's back if there is somebody else.
                named(i32::MAX / 2).or_else(|| self.foes(u.side).max_by_key(|(n, f)| (*n != u.target as usize, f.pos.x * side, std::cmp::Reverse(*n))).map(|(_, f)| f.pos))
            }
            Skill::Rush { .. } => {
                let row = row_of(u.pos);
                let ahead = |f: &super::Unit| (f.pos.x - u.pos.x) * u.side.forward() > 0;
                named(8 * CELL).or_else(|| self.foes(u.side).min_by_key(|(n, f)| (!ahead(f), row_of(f.pos).abs_diff(row), u.pos.dist2(f.pos), *n)).map(|(_, f)| f.pos))
            }
        }
    }

    /// Starts and finishes skills.
    pub(crate) fn cast(&mut self, r: &Rules, input: &[Input; 2], blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        if !r.skills {
            return;
        }
        for u in self.units.iter_mut().filter(|u| self.boons[u.side.i()].ready && u.up()) {
            if u.star >= 3 && u.kind.skill() != Skill::None && u.cast == 0 {
                u.energy = u.energy.max(r.energy_full);
            }
            if u.star >= 5 && u.ult != 0 && !u.in_ult && super::ult_length(u.kind).is_some() {
                u.ult = 1;
            }
        }
        for i in 0..self.units.len() {
            let u = &self.units[i];
            if u.star < 3 || !u.free() || u.charging || u.silenced()
                || (u.rooted() && matches!(u.kind.skill(), Skill::Dig { .. } | Skill::Rush { .. })) {
                continue;
            }
            if u.cast > 0 {
                self.units[i].cast -= 1;
                if self.units[i].cast == 0 {
                    self.units[i].energy = (self.units[i].energy - r.energy_full).max(0);
                    self.effect(r, i, blows, ev);
                }
                continue;
            }
            if r.rehearsal.get(i).is_some_and(|c| !c.may_cast()) || u.busy() || u.energy < r.energy_full {
                continue;
            }
            let asked = input[u.side.i()].cast.filter(|c| c.0 == i as u16).map(|c| c.1);
            let held = input[u.side.i()].hold == Some(i as u16);
            if u.star >= 4 {
                // The wait runs on during an attack; only the skill itself has to let it finish.
                let u = &mut self.units[i];
                if u.ready == 0 {
                    u.ready = if r.plain.contains(&u.kind) { 1 } else { r.cast_wait };
                    ev.push(Event::SkillReady { unit: i as u16, steps: r.cast_wait });
                }
                // The count stops one step short while the player aims, for a limited time.
                let held = held && u.held < r.hold_max;
                u.held += held as i32;
                u.ready = (u.ready - 1).max(if held { 2 } else { 1 });
                if asked.is_some() {
                    u.asked = asked;
                }
            }
            let u = &self.units[i];
            if u.wind > 0 || self.siege_advance(r, i).is_some() {
                continue;
            }
            let alone = u.star == 3 || u.ready == 1;
            let aim = u.asked.or_else(|| if alone { self.auto_aim(r, i) } else { None });
            let Some(at) = aim else { continue };
            if u.asked.is_some() && u.kind.talented() && self.talent_requirement(r,i).is_some() {
                self.units[i].asked = None;
                continue;
            }
            let u = &mut self.units[i];
            (u.kept, u.ready, u.held, u.asked, u.cast, u.cast_at) = (u.ready, 0, 0, None, r.cast_time, at);
            if at != u.pos {
                u.face = at.sub(u.pos).with_len(1000);
            }
            ev.push(Event::CastStart { unit: i as u16, at, hit_in: r.cast_time });
        }
    }

    fn effect(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        let (by, side, pos, atk) = (i as u16, u.side, u.pos, pm(u.atk, r.skill_power[u.kind as usize]));
        let four = (u.star >= 4) as usize;
        let edge = mc(r.body);
        let mut dir = u.cast_at.sub(pos).with_len(1000);
        if dir == V2::default() {
            dir = V2::new(side.forward() * 1000, 0);
        }
        ev.push(Event::Cast { unit: by, from: pos, at: u.cast_at });
        let hit = |to: usize, share: i32, dir: V2| Blow { by, to: to as u16, amount: pm(atk, share), dir, cause: Cause::Skill };
        match u.kind.skill() {
            Skill::Pulse | Skill::Arc | Skill::Breaker | Skill::Rally | Skill::Crescent => {
                let at = u.cast_at;
                self.units[i].wait = self.units[i].wait.max(18_000);
                self.storm_action(r, i, at, Cause::Skill, blows, ev);
            }
            Skill::Talent => self.talent_spell(r, i, u.cast_at, false, blows, ev),
            Skill::None | Skill::Mine { .. } => {}
            Skill::Fetch { .. } => self.fetch(r, i, blows, ev),
            Skill::HeavyShot { damage, half_width, chip } => {
                // Three stars: one shot. Four: it bursts. Five: three of them in a row.
                let rank = (u.star as usize - 3).min(2);
                let burst = if rank > 0 { pm(atk, chip) } else { 0 };
                for n in 0..if rank == 2 { 3 } else { 1 } {
                    let shot = Shot {
                        id: self.next_shot, by, side, pos, vel: dir.with_len(r.shot_speed), left: super::field_flight(r.shot_speed), damage: pm(atk, damage[rank]), width: mc(half_width), pierce: true, hit: vec![],
                        make: Make::Heavy, burst, wait: n * VOLLEY_GAP,
                    };
                    if n == 0 {
                        ev.push(Event::ShotFired { shot: shot.id, by, at: pos, vel: shot.vel });
                    }
                    self.shots.push(shot);
                    self.next_shot += 1;
                }
            }
            Skill::Flare { damage, radius } => {
                let rank = (u.star as usize - 3).min(2);
                self.lob(Lob { id: 0, by, side, from: pos, to: u.cast_at, left: r.lob_time, damage: pm(atk, damage[rank]), radius: mc(radius[rank]), make: Make::Heavy, hops: 0 }, ev);
                self.units[i].wait = self.units[i].wait.max(17_000);
            }
            Skill::Net { shield, reach } => {
                let rank = (u.star as usize - 3).min(2);
                let u = &mut self.units[i];
                u.shield = u.shield.max(pm(u.max_hp, shield[rank]));
                u.shield_t = u.shield_t.max(90);
                u.wait = u.wait.max(19_000);
                ev.push(Event::Shielded { unit: by, amount: u.shield });
                self.sweep_net(r, i, pos, mc(reach[rank]), atk, Cause::Skill, blows, ev);
            }
            Skill::Melon { damage, radius, .. } => {
                let rank = (u.star as usize - 3).min(2);
                let to = u.cast_at;
                self.lob(Lob { id: 0, by, side, from: pos, to, left: r.lob_time, damage: pm(atk, damage[rank]), radius: mc(radius[rank]), make: Make::Heavy, hops: if rank > 0 { MELON_HOPS } else { 0 } }, ev);
            }
            Skill::Coffin { damage, radius, .. } => {
                let rank = (u.star as usize - 3).min(2);
                let to = u.cast_at;
                self.units[i].focus_n = 1;
                self.lob(Lob { id: 0, by, side, from: pos, to, left: crate::data::COFFIN_FLIGHT, damage: pm(atk, damage[rank]), radius: mc(radius[rank]), make: Make::Heavy, hops: 0 }, ev);
            }
            Skill::Bash { reach, damage, push, taunt_radius, taunt, .. } => {
                let rank = (u.star as usize - 3).min(2);
                let front: Vec<usize> = self.foes(side).filter(|(_, f)| in_front(pos, dir, f.pos, mc(reach) + edge, COS_60)).map(|(n, _)| n).collect();
                let around: Vec<usize> = self.foes(side).filter(|(_, f)| pos.within(f.pos, mc(taunt_radius[rank]) + edge)).map(|(n, _)| n).collect();
                for n in front {
                    blows.push(hit(n, damage[rank], dir));
                    self.shove(r, n, dir, push[rank], by, ev);
                }
                for n in around {
                    if self.units[n].unstoppable() { continue; }
                    (self.units[n].taunt, self.units[n].taunt_by) = (taunt[rank], by);
                    ev.push(Event::Taunted { unit: n as u16, by, steps: taunt[rank] });
                }
                if rank > 0 {
                    // The hedge stands by itself, see `thorns`.
                    let u = &mut self.units[i];
                    (u.focus_n, u.spin_dir, u.tunnel) = (WALL_STEPS, dir, pos.add(dir.with_len(mc(WALL_AHEAD))));
                    u.herd.clear();
                }
            }
            Skill::SpotHeal { share, raise, .. } => {
                let (at, rank) = (u.cast_at, (u.star as usize - 3).min(2));
                let raised = self.fallen(r, i);
                if let Some(n) = raised {
                    self.raise(i, n, raise, ev);
                }
                let first = self.touching(i).into_iter().min_by_key(|n| (self.units[*n].pos.dist2(at), *n)).or(raised);
                self.units[i].herd.clear();
                if let Some(n) = first {
                    self.shine(i, n, share[rank], ev);
                }
            }
            Skill::Bell { reach, damage, freeze, .. } => {
                if four == 1 {
                    // The sound runs by itself, see `peal`.
                    let rank = (u.star as usize - 3).min(2);
                    let u = &mut self.units[i];
                    (u.spin, u.spin_dir, u.tunnel) = (peal_steps(reach[rank]), dir, pos);
                    u.focus_n = if rank == 2 { peal_out(reach[2]) + ICE_STEPS } else { 0 };
                    u.herd.clear();
                    return;
                }
                let cone: Vec<usize> = self.foes(side).filter(|(_, f)| in_front(pos, dir, f.pos, mc(reach[0]), COS_30)).map(|(n, _)| n).collect();
                for n in cone {
                    blows.push(hit(n, damage[0], self.units[n].pos.sub(pos)));
                    self.stun(r, n, freeze[0], ev);
                }
            }
            Skill::Flail { steps, .. } => {
                let u = &mut self.units[i];
                (u.spin, u.spin_dir) = (steps, dir);
            }
            Skill::Duck { steps, .. } => {
                let u = &mut self.units[i];
                // `spin_dir.y` holds what he saves up.
                (u.duck, u.duck_dir, u.spin_dir) = (steps[four], dir, V2::default());
            }
            Skill::Dig { steps, .. } => {
                let at = u.cast_at;
                let Some((n, goal)) = self.foes(side).min_by_key(|(n, f)| (f.pos.dist2(at), *n)).map(|(n, f)| (n, f.pos)) else { return };
                let u = &mut self.units[i];
                // The trench falls in by itself, see `fall_in`.
                (u.dash, u.dash_left) = (pos, 0);
                u.herd.clear();
                self.dive(i, n, goal, steps, ev);
            }
            Skill::Rush { .. } => {
                let u = &mut self.units[i];
                (u.dash, u.dash_left) = (dir, 8 * CELL);
                u.herd.clear();
            }
            Skill::Toll { ahead, reach, damage, daze, .. } => {
                let spot = pos.add(dir.with_len(mc(ahead)));
                let u = &mut self.units[i];
                u.spin_dir = spot;
                u.herd.clear();
                if four == 1 {
                    // The rings run by themselves, see `toll`.
                    u.spin = toll_steps(reach[(u.star as usize - 3).min(2)]);
                } else {
                    let near: Vec<usize> = self.foes(side).filter(|(_, f)| f.pos.within(spot, mc(reach[0]) + edge)).map(|(n, _)| n).collect();
                    for n in near {
                        let way = self.units[n].pos.sub(spot);
                        blows.push(hit(n, damage[0], if way == V2::default() { dir } else { way }));
                        self.stun(r, n, daze[0], ev);
                    }
                }
            }
            Skill::Swat { reach, damage, push, ward, .. } => {
                let rank = (u.star as usize - 3).min(2);
                // Below -1000 everybody around counts.
                let cos = if rank == 2 { -2000 } else { COS_90 };
                if rank > 0 {
                    // The scraps whirl by themselves, see `scraps`.
                    let u = &mut self.units[i];
                    (u.focus_n, u.spin_dir) = (SCRAP_STEPS, V2::new(ward[rank - 1], 0));
                }
                let half: Vec<usize> = self.foes(side).filter(|(_, f)| in_front(pos, dir, f.pos, mc(reach[rank]) + edge, cos)).map(|(n, _)| n).collect();
                for n in half {
                    let way = self.units[n].pos.sub(pos);
                    blows.push(hit(n, damage[rank], way));
                    self.shove(r, n, way, push, by, ev);
                }
            }
        }
    }

    /// Throws `l` under the next free number.
    pub(crate) fn lob(&mut self, l: Lob, ev: &mut Vec<Event>) {
        let l = Lob { id: self.next_shot, ..l };
        self.next_shot += 1;
        ev.push(Event::LobThrown { shot: l.id, by: l.by, from: l.from, to: l.to, land_in: l.left, radius: l.radius });
        self.lobs.push(l);
    }

    /// The big melon has come down: it bounces on and throws slices.
    pub(crate) fn melon_landed(&mut self, l: Lob, ev: &mut Vec<Event>) {
        let u = &self.units[l.by as usize];
        let Skill::Melon { hop, hop_reach, slice, .. } = u.kind.skill() else { return };
        let five = u.star >= 5;
        // Nearest first.
        let mut near: Vec<(i64, usize, V2)> = self.foes(l.side).filter(|(_, f)| f.hp > 0 && f.pos.within(l.to, mc(hop_reach))).map(|(n, f)| (f.pos.dist2(l.to), n, f.pos)).collect();
        near.sort_by_key(|x| (x.0, x.1));
        if five {
            for (_, _, at) in near.iter().take(SLICES) {
                self.lob(Lob { from: l.to, to: *at, left: HOP_TIME, damage: pm(l.damage, slice), radius: mc(600), make: Make::Chip, hops: 0, ..l }, ev);
            }
        }
        if l.hops > 0 {
            // Not back to where it has just been. With nobody else about it rolls on the way it was flying.
            let apart = l.radius / 2;
            let next = near.iter().map(|x| x.2).find(|p| !p.within(l.to, apart) && !p.within(l.from, apart));
            let on = l.to.add(l.to.sub(l.from).with_len(mc(1200)));
            let to = next.unwrap_or(V2::new(on.x.clamp(0, WIDTH), on.y.clamp(0, HEIGHT)));
            self.lob(Lob { from: l.to, to, left: HOP_TIME, damage: pm(l.damage, hop), hops: l.hops - 1, ..l }, ev);
        }
    }

    /// Skills that go on for a while: spinning, dashing, healing over time.
    pub(crate) fn carry_on(&mut self, r: &Rules, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        for i in 0..self.units.len() {
            self.regrow(i, ev);
            self.glide(i, ev);
            self.toll(r, i, blows, ev);
            self.peal(r, i, blows, ev);
            self.thorns(r, i, blows, ev);
            self.fall_in(r, i, blows, ev);
            self.let_off(r, i, blows, ev);
            self.scraps(r, i, blows);
            self.mine(r, i, blows, ev);
            self.chomp(r, i, ev);
            let u = &self.units[i];
            if !u.free() || (u.rooted() && u.dash_left > 0) {
                continue;
            }
            let four = (u.star >= 4) as usize;
            let (side, atk) = (u.side, pm(u.atk, r.skill_power[u.kind as usize]));
            if let (true, Skill::Flail { steps, every, radius, damage, walk, drowsy, .. }) = (u.spin > 0, u.kind.skill()) {
                let left = u.spin - 1;
                let to = u.pos.add(u.spin_dir.with_len(mc(walk[four]) / steps));
                let from = u.pos.x;
                if !u.rooted() && walk[four] > 0 && self.blocker(r, i, to).is_none() && to.y > 0 && to.y < HEIGHT && to.x > -CELL && to.x < WIDTH + CELL {
                    self.units[i].pos = to;
                    self.cross(r, i, from, ev);
                }
                self.units[i].spin = left;
                if left % every == 0 {
                    let (pos, rank) = (self.units[i].pos, (self.units[i].star as usize - 3).min(2));
                    let met: Vec<(usize, V2)> = self.foes(side).filter(|(_, f)| pos.within(f.pos, mc(radius) + mc(r.body))).map(|(n, f)| (n, f.pos.sub(pos))).collect();
                    for (n, dir) in met {
                        blows.push(Blow { by: i as u16, to: n as u16, amount: pm(atk, damage[rank]), dir, cause: Cause::Skill });
                        if rank > 0 {
                            self.lull(n, drowsy[rank - 1]);
                        }
                        if rank == 2 && left == 0 {
                            self.stun(r, n, SLUMBER, ev);
                        }
                    }
                    if left == 0 {
                        self.dream(r, i, rank, ev);
                    }
                }
            } else if let (true, true, Skill::Rush { .. }) = (u.dash_left > 0, four == 1, u.kind.skill()) {
                self.plough(r, i, blows, ev);
            } else if let (true, Skill::Rush { damage, .. }) = (u.dash_left > 0, u.kind.skill()) {
                let step = self.units[i].dash.with_len(3500);
                let to = self.units[i].pos.add(step);
                let from = self.units[i].pos.x;
                let struck = self.foes(side).filter(|(_, f)| f.pos.within(to, mc(900))).min_by_key(|(n, f)| (f.pos.dist2(to), *n)).map(|(n, _)| n);
                let out = to.x < -CELL || to.x > WIDTH + CELL || to.y < 0 || to.y > HEIGHT;
                if let Some(n) = struck {
                    blows.push(Blow { by: i as u16, to: n as u16, amount: pm(atk, damage[0]), dir: step, cause: Cause::Skill });
                    self.shove(r, n, step, 2000, i as u16, ev);
                }
                let u = &mut self.units[i];
                u.dash_left -= 3500;
                if struck.is_some() || out || u.dash_left <= 0 {
                    u.dash_left = 0;
                    u.lane = row_of(u.pos);
                    ev.push(Event::DashEnd { unit: i as u16, at: u.pos, hit: struck.map(|n| n as u16) });
                } else {
                    u.pos = to;
                    self.cross(r, i, from, ev);
                }
            }
        }
    }

    /// Feathers in his eyes: `n` grows drowsy and does everything more slowly for a while.
    pub(crate) fn lull(&mut self, n: usize, slow: i32) {
        let f = &mut self.units[n];
        if f.unstoppable() { return; }
        (f.slow, f.slow_t) = (if f.slow_t > 0 { f.slow.max(slow) } else { slow }, f.slow_t.max(DROWSY_STEPS));
    }

    /// Up to `count` small sleepwalkers stand up next to `i`, as long as there is room beside him and his side is not a crowd.
    /// They belong to this night only, see `Unit::dreamt`.
    pub(crate) fn dream(&mut self, r: &Rules, i: usize, count: usize, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        let Skill::Flail { dream, .. } = u.kind.skill() else { return };
        let (side, pos, cell, star) = (u.side, u.pos, u.home, if u.star >= 5 { 2 } else { 1 });
        if u.dreamt() {
            return;
        }
        // Beside him first, towards the middle of the board; then behind him.
        let (back, away) = (-side.forward(), if pos.y * 2 < HEIGHT { 1 } else { -1 });
        let places = [(200, 950), (200, -950), (950, 500), (950, -500), (1100, 1200), (1100, -1200)].map(|(x, y)| pos.add(V2::mc(x * back, y * away)));
        for _ in 0..count {
            if self.units.iter().filter(|f| f.side == side && f.alive()).count() >= DREAM_CROWD {
                return;
            }
            let free = |p: &V2| (0..=WIDTH).contains(&p.x) && (0..=HEIGHT).contains(&p.y) && self.units.iter().all(|f| !f.up() || !f.pos.within(*p, mc(700)));
            let Some(at) = places.iter().copied().find(free) else { return };
            let n = self.join(r, &super::Spawn { kind: Kind::Normal, star, ace: false, cell, bud: None, who: None }, at, ev);
            let f = &mut self.units[n as usize];
            // He has to rub his eyes before his first blow.
            (f.hp, f.risen, f.focus, f.wait) = (pm(f.max_hp, dream), true, i as u16, 20_000);
        }
    }

    /// What is left of a blow for somebody under a tub: the bucket man himself, or at five stars his friend right behind him.
    /// From four stars on the tub saves up the whole blow.
    pub(crate) fn ducked(&mut self, to: usize, amount: i32, back: bool) -> i32 {
        let u = &self.units[to];
        let covers = |f: &super::Unit| {
            let ahead = (f.pos.x - u.pos.x) * u.side.forward();
            f.side == u.side && f.star >= 5 && f.duck > 0 && f.up() && (1..=mc(1600)).contains(&ahead) && (f.pos.y - u.pos.y).abs() <= mc(600)
        };
        let by = if u.duck > 0 { (u.star >= 3 && !back).then_some(to) } else { self.units.iter().position(covers) };
        let Some(by) = by else { return amount };
        let Skill::Duck { guard, .. } = self.units[by].kind.skill() else { return amount };
        self.units[by].spin_dir.y += amount;
        pm(amount, guard)
    }

    /// The last step under the tub from four stars on: everything he has saved up goes off around him. Pressure does not
    /// care whether he is dazed.
    fn let_off(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        let (true, true, Skill::Duck { reach, vent, back, most, push, .. }) = (u.up() && u.star >= 4, u.duck == 1, u.kind.skill()) else { return };
        let five = (u.star >= 5) as usize;
        let (side, pos, atk) = (u.side, u.pos, pm(u.atk, r.skill_power[u.kind as usize]));
        let amount = (pm(atk, vent) + pm(u.spin_dir.y, back[five])).min(pm(atk, most));
        let near: Vec<usize> = self.foes(side).filter(|(_, f)| f.pos.within(pos, mc(reach[five]) + mc(r.body))).map(|(n, _)| n).collect();
        for n in near {
            let way = self.units[n].pos.sub(pos);
            let way = if way == V2::default() { V2::new(side.forward() * 1000, 0) } else { way };
            blows.push(Blow { by: i as u16, to: n as u16, amount, dir: way, cause: Cause::Skill });
            if five == 1 {
                self.shove(r, n, way, push, i as u16, ev);
            }
        }
    }

    /// One step of the bell ringer's rings. `spin` counts the steps left, `spin_dir` is where the bell came down and `herd`
    /// holds who was struck by which ring. The ground carries them: they run on while he is dazed.
    fn toll(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        let (true, true, Skill::Toll { reach, damage, daze, push, .. }) = (u.up(), u.spin > 0, u.kind.skill()) else { return };
        let rank = (u.star as usize - 3).min(2);
        let (side, spot, atk) = (u.side, u.spin_dir, pm(u.atk, r.skill_power[u.kind as usize]));
        let t = toll_steps(reach[rank]) - u.spin + 1;
        self.units[i].spin -= 1;
        for wave in 0..TOLL_WAVES {
            let far = (t - wave * TOLL_GAP) * TOLL_SPEED;
            if far <= 0 || far >= reach[rank] + TOLL_SPEED {
                continue;
            }
            let far = far.min(reach[rank]);
            // Whoever walks in behind a ring is not struck by it.
            let inner = mc((far - 1000).max(0));
            let met: Vec<usize> = self.foes(side).filter(|(n, f)| f.pos.within(spot, mc(far) + mc(r.body)) && (inner == 0 || !f.pos.within(spot, inner)) && !self.units[i].herd.contains(&toll_mark(wave, *n))).map(|(n, _)| n).collect();
            for n in met {
                self.units[i].herd.push(toll_mark(wave, n));
                let way = self.units[n].pos.sub(spot);
                let way = if way == V2::default() { V2::new(side.forward() * 1000, 0) } else { way };
                blows.push(Blow { by: i as u16, to: n as u16, amount: pm(atk, damage[rank]), dir: way, cause: Cause::Skill });
                if wave == 0 {
                    self.stun(r, n, daze[rank], ev);
                }
                if wave == TOLL_WAVES - 1 && rank == 2 {
                    self.shove(r, n, way, push, i as u16, ev);
                }
            }
        }
    }

    /// One step of the frost bell's sound, and of the ice it leaves at five stars. `spin` counts the steps left, `spin_dir`
    /// is where it was rung to, `tunnel` where she stood, `herd` holds whom it has frozen and `focus_n` the steps of ice left.
    fn peal(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        let (true, Skill::Bell { reach, damage, freeze, shatter, shard, shard_reach }) = (u.up() && u.star >= 4, u.kind.skill()) else { return };
        let rank = (u.star as usize - 3).min(2);
        let (by, side, spot, dir, atk) = (i as u16, u.side, u.tunnel, u.spin_dir, pm(u.atk, r.skill_power[u.kind as usize]));
        let (reach, spin, ice) = (reach[rank], u.spin, u.focus_n);
        if ice > 0 {
            self.units[i].focus_n -= 1;
            let far = mc(((peal_out(reach) + ICE_STEPS - ice + 1) * PEAL_SPEED).min(reach));
            for f in self.units.iter_mut().filter(|f| f.side != side && f.up() && !f.unstoppable() && f.pos.within(spot, far)) {
                (f.slow, f.slow_t) = (if f.slow_t > 0 { f.slow.max(ICE_SLOW) } else { ICE_SLOW }, f.slow_t.max(10));
            }
        }
        if spin <= 0 {
            return;
        }
        self.units[i].spin -= 1;
        let (out, t) = (peal_out(reach), peal_steps(reach) - spin + 1);
        if t <= out {
            // Below -1000 everybody around counts, also straight behind her.
            let cos = if rank == 2 { -2000 } else { COS_30 };
            let far = mc((t * PEAL_SPEED).min(reach));
            let met: Vec<usize> = self.foes(side).filter(|(n, f)| in_front(spot, dir, f.pos, far, cos) && !self.units[i].herd.contains(&(*n as u16))).map(|(n, _)| n).collect();
            for n in met {
                self.units[i].herd.push(n as u16);
                blows.push(Blow { by, to: n as u16, amount: pm(atk, damage[rank]), dir: self.units[n].pos.sub(spot), cause: Cause::Skill });
                self.stun(r, n, freeze[rank], ev);
            }
        } else if t > out + PEAL_TURN {
            let far = mc(reach - (t - out - PEAL_TURN) * PEAL_SPEED);
            let herd = std::mem::take(&mut self.units[i].herd);
            let (wait, back): (Vec<u16>, Vec<u16>) = herd.into_iter().partition(|n| far > 0 && self.units[*n as usize].pos.within(spot, far));
            self.units[i].herd = wait;
            // Who has thawed by now, or never froze, does not break.
            for n in back.into_iter().filter(|n| self.units[*n as usize].up() && self.units[*n as usize].stun > 0) {
                let at = self.units[n as usize].pos;
                let way = at.sub(spot);
                ev.push(Event::ShotBurst { shot: u32::MAX, by, at, dir: way });
                blows.push(Blow { by, to: n, amount: pm(atk, shatter[rank - 1]), dir: way, cause: Cause::Skill });
                for (m, f) in self.foes(side).filter(|(m, f)| *m != n as usize && f.pos.within(at, mc(shard_reach))) {
                    blows.push(Blow { by, to: m as u16, amount: pm(atk, shard), dir: f.pos.sub(spot), cause: Cause::Skill });
                }
            }
        }
    }

    /// One step of the walnut's hedge. `focus_n` counts the steps left, `tunnel` is its middle, `spin_dir` points across it and
    /// `herd` holds who was pricked and when. Whoever is still flying from the blow passes over it.
    fn thorns(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        let (true, Skill::Bash { wall, thorn, .. }) = (u.up() && u.star >= 4 && u.focus_n > 0, u.kind.skill()) else { return };
        let five = (u.star >= 5) as usize;
        let (side, mid, dir, atk) = (u.side, u.tunnel, u.spin_dir, pm(u.atk, r.skill_power[u.kind as usize]));
        let age = (WALL_STEPS - u.focus_n) as u16;
        self.units[i].focus_n -= 1;
        self.units[i].herd.retain(|x| age < (x >> 8) + WALL_BEAT as u16);
        let len = dir.len().max(1) as i64;
        let inside = |p: V2| {
            let way = p.sub(mid);
            way.dot(dir).abs() <= (mc(WALL_DEEP) + mc(r.body)) as i64 * len && way.cross(dir).abs() <= (mc(wall[five]) + mc(r.body) / 2) as i64 * len
        };
        let met: Vec<usize> = self.foes(side).filter(|(n, f)| f.push_t == 0 && !f.in_ult && inside(f.pos) && !self.units[i].herd.iter().any(|x| x & 255 == *n as u16)).map(|(n, _)| n).collect();
        for n in met {
            self.units[i].herd.push(age << 8 | n as u16);
            blows.push(Blow { by: i as u16, to: n as u16, amount: pm(atk, thorn[five]), dir, cause: Cause::Skill });
            self.stun(r, n, WALL_BEAT, ev);
        }
    }

    /// One step of the scraps of paper around the reader. `focus_n` counts the steps left, `spin_dir.x` the shots they still catch.
    fn scraps(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>) {
        let u = &self.units[i];
        let (true, Skill::Swat { cut, .. }) = (u.star >= 4 && u.focus_n > 0, u.kind.skill()) else { return };
        let five = (u.star >= 5) as usize;
        let (up, left, side, pos, atk) = (u.up(), u.focus_n - 1, u.side, u.pos, pm(u.atk, r.skill_power[u.kind as usize]));
        self.units[i].focus_n = if up { left } else { 0 };
        if !up || left % SCRAP_BEAT != 0 {
            return;
        }
        for (n, f) in self.foes(side).filter(|(_, f)| f.pos.within(pos, mc(SCRAP_REACH[five]) + mc(r.body))) {
            // They come from everywhere, so nobody is struck in the back.
            blows.push(Blow { by: i as u16, to: n as u16, amount: pm(atk, cut[five]), dir: V2::new(-f.face.x, -f.face.y), cause: Cause::Skill });
        }
    }

    /// Do the scraps around `n` catch a plain shot that is about to hit him?
    pub(crate) fn caught(&mut self, n: usize) -> bool {
        let u = &mut self.units[n];
        let yes = u.kind == Kind::Newspaper && u.star >= 4 && u.focus_n > 0 && u.spin_dir.x > 0;
        u.spin_dir.x -= yes as i32;
        yes
    }

    /// One step of the charger's rush from four stars on: whoever is met joins the heap in front of him.
    fn plough(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        let Skill::Rush { damage, drive, daze, slam } = u.kind.skill() else { return };
        let five = (u.star >= 5) as usize;
        let (side, from, atk) = (u.side, u.pos, pm(u.atk, r.skill_power[u.kind as usize]));
        let step = u.dash.with_len([3500, 4500][five]);
        let to = from.add(step);
        let mut herd = std::mem::take(&mut self.units[i].herd);
        // Who has fallen or is in an ultimate stays in the list, so that he is hit only once, but does not move.
        let moves = |b: &Battle, n: u16| { let f = &b.units[n as usize]; f.up() && f.hp > 0 && !f.in_ult && !f.unstoppable() };
        let wall = to.x < -CELL || to.x > WIDTH + CELL || to.y < 0 || to.y > HEIGHT || herd.iter().any(|n| moves(self, *n) && !(0..=WIDTH).contains(&(self.units[*n as usize].pos.x + step.x)));
        if !wall {
            self.units[i].pos = to;
            self.cross(r, i, from.x, ev);
            for n in herd.iter().copied().filter(|n| moves(self, *n)).collect::<Vec<_>>() {
                let f = &mut self.units[n as usize];
                f.pos = V2::new(f.pos.x + step.x, (f.pos.y + step.y).clamp(0, HEIGHT));
            }
            let touch = |f: &super::Unit| f.pos.within(to, mc([900, 1300][five])) || herd.iter().any(|n| moves(self, *n) && self.units[*n as usize].pos.within(f.pos, 2 * mc(r.body)));
            let met: Vec<usize> = self.foes(side).filter(|(n, f)| f.hp > 0 && !herd.contains(&(*n as u16)) && touch(f)).map(|(n, _)| n).collect();
            if herd.is_empty() && !met.is_empty() {
                self.units[i].dash_left = mc(drive[five]) + step.len();
            }
            let steps = (self.units[i].dash_left / step.len().max(1)).max(1);
            for n in met {
                blows.push(Blow { by: i as u16, to: n as u16, amount: pm(atk, damage[1 + five]), dir: step, cause: Cause::Skill });
                herd.push(n as u16);
                if moves(self, n as u16) {
                    self.interrupt(n, ev);
                    let at = self.units[n].pos;
                    ev.push(Event::Pushed { unit: n as u16, by: i as u16, from: at, to: at.add(V2::new(step.x * steps, step.y * steps)), steps });
                }
            }
            // Being pushed keeps them from acting; if he is stopped they are free again two steps later.
            for n in herd.iter().copied().filter(|n| moves(self, *n)).collect::<Vec<_>>() {
                let f = &mut self.units[n as usize];
                (f.push, f.push_t, f.push_by) = (V2::default(), 2, i as u16);
            }
        }
        self.units[i].dash_left -= step.len();
        if wall || self.units[i].dash_left <= 0 {
            let u = &mut self.units[i];
            (u.dash_left, u.lane) = (0, row_of(u.pos));
            let at = u.pos;
            ev.push(Event::DashEnd { unit: i as u16, at, hit: herd.first().copied() });
            for n in &herd {
                self.stun(r, *n as usize, daze[five], ev);
            }
            if five == 1 && !herd.is_empty() {
                let mid = at.add(step.with_len(mc(900)));
                let near: Vec<usize> = self.foes(side).filter(|(_, f)| f.pos.within(mid, mc(1800))).map(|(n, _)| n).collect();
                for n in near {
                    blows.push(Blow { by: i as u16, to: n as u16, amount: pm(atk, slam), dir: step, cause: Cause::Skill });
                    self.stun(r, n, daze[five], ev);
                }
            }
        }
        self.units[i].herd = herd;
    }

    /// Whom the sunflower `i` can still raise tonight: the ace first, then the highest star. `risen` says of her that she has
    /// done it, and of a friend that he was raised: nobody comes back twice, and two sunflowers cannot raise each other for ever.
    /// A bud that fell is torn down, whatever happens later.
    fn fallen(&self, r: &Rules, i: usize) -> Option<usize> {
        let u = &self.units[i];
        if u.star < 5 || u.risen {
            return None;
        }
        let dead = self.units.iter().enumerate().filter(|(_, f)| f.side == u.side && f.life == Life::Dead && !f.bud && !f.risen && r.unit(f.kind).class != Class::Bomb);
        dead.max_by_key(|(n, f)| (f.star, std::cmp::Reverse(*n))).map(|(n, _)| n)
    }

    /// `n` stands up again where he fell. If he had the light, somebody else has it by now and keeps it.
    fn raise(&mut self, i: usize, n: usize, share: i32, ev: &mut Vec<Event>) {
        self.units[i].risen = true;
        let f = &mut self.units[n];
        (f.life, f.life_t, f.hp, f.target, f.risen) = (Life::Up, 0, pm(f.max_hp, share), NONE, true);
        f.lane = row_of(f.pos);
        ev.push(Event::Rise { unit: n as u16, at: f.pos });
    }

    /// Gives `n` back `amount` at once; what he has no room for becomes a shield if `over`.
    pub(crate) fn mend(&mut self, by: usize, n: usize, amount: i32, over: bool, ev: &mut Vec<Event>) {
        let Skill::SpotHeal { shield, shield_steps, .. } = crate::data::Kind::Sunflower.skill() else { return };
        let amount = self.units[n].recover(amount, self.units[by].mods.healing);
        let f = &mut self.units[n];
        let got = amount.min(f.max_hp - f.hp).max(0);
        f.hp += got;
        let more = (f.shield + amount - got).min(pm(f.max_hp, shield));
        if over && more > f.shield {
            (f.shield, f.shield_t) = (more, f.shield_t.max(shield_steps));
            ev.push(Event::Shielded { unit: n as u16, amount: more });
        }
        if got > 0 {
            self.units[by].healed = self.units[by].healed.saturating_add(got);
            ev.push(Event::Heal { by: by as u16, to: n as u16, amount: got });
        }
    }

    /// The beam of sunflower `i` falls on `n`. `herd` of hers holds whom it has met, `focus_n` the steps until it glides on.
    fn shine(&mut self, i: usize, n: usize, share: i32, ev: &mut Vec<Event>) {
        let Skill::SpotHeal { now, steps, .. } = self.units[i].kind.skill() else { return };
        let four = self.units[i].star >= 4;
        let whole = pm(self.units[n].max_hp, share);
        let first = pm(whole, now);
        self.mend(i, n, first, four, ev);
        let f = &mut self.units[n];
        (f.regen, f.regen_t, f.regen_by) = ((whole - first) / steps, steps, i as u16);
        // Marks that the rest may become a shield as well.
        if four && f.shield == 0 {
            f.shield_t = -1;
        }
        let u = &mut self.units[i];
        u.herd.push(n as u16);
        u.focus_n = if four { GLIDE_GAP } else { 0 };
    }

    /// One step of the beam on its way to the next wounded friend; herself included. It needs nobody to hold it.
    fn glide(&mut self, i: usize, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        let Skill::SpotHeal { share, hops, hop, hop_reach, .. } = u.kind.skill() else { return };
        if u.star < 4 || u.focus_n <= 0 || !u.up() || u.hp <= 0 {
            return;
        }
        let rank = (u.star as usize - 4).min(1);
        let (left, met, side) = (u.focus_n - 1, u.herd.len() as i32, u.side);
        self.units[i].focus_n = left;
        if left > 0 || met > hops[rank] {
            return;
        }
        let Some(last) = self.units[i].herd.last().map(|n| self.units[*n as usize].pos) else { return };
        let me = &self.units[i];
        let hurt = self.units.iter().enumerate().filter(|(n, f)| f.side == side && f.up() && f.hp > 0 && f.hp < f.max_hp && f.pos.within(last, mc(hop_reach)) && !me.herd.contains(&(*n as u16)));
        let next = hurt.min_by_key(|(n, f)| (f.hp as i64 * 10_000 / f.max_hp.max(1) as i64, *n)).map(|(n, _)| n);
        if let Some(n) = next {
            self.shine(i, n, pm(share[rank + 1], hop[rank]), ev);
        }
    }

    fn regrow(&mut self, i: usize, ev: &mut Vec<Event>) {
        let healing = self.units.get(self.units[i].regen_by as usize).map_or(0, |u| u.mods.healing);
        let u = &mut self.units[i];
        if u.regen_t == 0 || !u.up() || u.hp <= 0 {
            return;
        }
        u.regen_t -= 1;
        let room = u.max_hp - u.hp;
        let amount = u.recover(u.regen, healing);
        let got = amount.min(room);
        u.hp += got;
        let Skill::SpotHeal { shield, shield_steps, .. } = crate::data::Kind::Sunflower.skill() else { return };
        if u.shield_t == -1 || u.shield > 0 {
            let before = u.shield;
            u.shield = (u.shield + amount - got).min(pm(u.max_hp, shield));
            if u.shield > before {
                u.shield_t = shield_steps;
                if u.regen_t % 15 == 0 {
                    ev.push(Event::Shielded { unit: i as u16, amount: u.shield });
                }
            }
        }
        if u.regen_t == 0 && u.shield_t == -1 {
            u.shield_t = 0;
        }
        let healer = u.regen_by;
        if got > 0 {
            if let Some(source) = self.units.get_mut(healer as usize) { source.healed += got; }
        }
    }

    /// Whether a straight shot flying along `vel` is thrown back by unit `n`, and with what share of its damage.
    pub(crate) fn reflects(&self, n: usize, vel: V2) -> Option<(V2, i32)> {
        let u = &self.units[n];
        match u.kind.skill() {
            Skill::Duck { share, .. } if u.duck > 0 && !from_behind(u.face, vel) => {
                let four = u.star >= 4;
                // At three stars back along its path, at four where the player pointed.
                let way = if four { u.duck_dir } else { V2::new(-vel.x, -vel.y) };
                Some((way, share[four as usize]))
            }
            _ => None,
        }
    }

    /// Goes under to come up behind unit `n`, who stands at `goal`.
    fn dive(&mut self, i: usize, n: usize, goal: V2, steps: i32, ev: &mut Vec<Event>) {
        let row = row_of(goal);
        let u = &mut self.units[i];
        let exit = V2::new(goal.x + u.side.forward() * mc(900), row_y(row));
        (u.life, u.life_t, u.tunnel, u.lane) = (Life::Under, steps, exit, row);
        if u.star >= 4 {
            (u.spin_dir, u.focus_n) = (u.pos, steps + TRENCH_STEPS);
            u.herd.push(DUG | n as u16);
        }
        if std::mem::take(&mut u.lit) {
            ev.push(Event::Lit { unit: i as u16, on: false });
        }
        ev.push(Event::Tunnel { unit: i as u16, exit, steps });
    }

    /// One step of the gravedigger's trench, and at five stars his second dive. `herd` holds to whom he has dug and who has
    /// stumbled, `dash_left` the steps until he goes down again; a daze stops that, but not the trench.
    fn fall_in(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        let Skill::Dig { steps, trip, .. } = u.kind.skill() else { return };
        let (side, atk) = (u.side, pm(u.atk, r.skill_power[u.kind as usize]));
        if let Some([a, b, c]) = u.trench() {
            self.units[i].focus_n -= 1;
            let wide = mc(TRENCH_HALF) + mc(r.body) / 2;
            let on = |p: V2| sweep(a, b.sub(a), p, wide).is_some() || sweep(b, c.sub(b), p, wide).is_some();
            let met: Vec<usize> = self.foes(side).filter(|(_, f)| f.hp > 0 && on(f.pos)).map(|(n, _)| n).collect();
            for n in met {
                let f = &mut self.units[n];
                if !f.unstoppable() {
                    (f.slow, f.slow_t) = (if f.slow_t > 0 { f.slow.max(TRENCH_SLOW) } else { TRENCH_SLOW }, f.slow_t.max(10));
                }
                // The ground gives way under him, so nobody is struck in the back.
                let dir = V2::new(-f.face.x, -f.face.y);
                if !self.units[i].herd.contains(&(n as u16)) {
                    self.units[i].herd.push(n as u16);
                    blows.push(Blow { by: i as u16, to: n as u16, amount: pm(atk, trip), dir, cause: Cause::Skill });
                    self.stun(r, n, TRENCH_TRIP, ev);
                }
            }
        }
        let u = &self.units[i];
        if u.dash_left > 0 && u.free() && !u.rooted() {
            self.units[i].dash_left -= 1;
            if self.units[i].dash_left == 0 {
                let Some((n, goal)) = self.next_back(i) else { return };
                ev.push(Event::Cast { unit: i as u16, from: self.units[i].pos, at: goal });
                self.dive(i, n, goal, steps, ev);
            }
        }
    }

    /// Whom he digs to next: the rearmost he has not been to, or the same one again when nobody else is left.
    fn next_back(&self, i: usize) -> Option<(usize, V2)> {
        let u = &self.units[i];
        self.foes(u.side).max_by_key(|(n, f)| (!u.herd.contains(&(DUG | *n as u16)), f.pos.x * u.side.forward(), std::cmp::Reverse(*n))).map(|(n, f)| (n, f.pos))
    }

    /// Second half of a skill dig: the blow on coming up. From four stars on it meets everybody around.
    pub(crate) fn dug_up(&mut self, r: &Rules, i: usize, ev: &mut Vec<Event>) -> Vec<Blow> {
        let u = &self.units[i];
        let Skill::Dig { damage, stun, ring, push, .. } = u.kind.skill() else { return vec![] };
        if self.tick <= self.first_tunnel(r, i) {
            return vec![];
        }
        let rank = (u.star as usize).saturating_sub(3).min(2);
        let (by, side, pos, amount) = (i as u16, u.side, u.pos, pm(pm(u.atk, r.skill_power[u.kind as usize]), damage[rank]));
        let reach = if rank == 0 { mc(1500) } else { mc(ring[rank - 1]) + mc(r.body) };
        let mut met: Vec<(i64, usize, V2)> = self.foes(side).filter(|(_, f)| f.pos.within(pos, reach)).map(|(n, f)| (f.pos.dist2(pos), n, f.pos.sub(pos))).collect();
        met.sort_by_key(|x| (x.0, x.1));
        met.truncate(if rank == 0 { 1 } else { usize::MAX });
        let mut blows = vec![];
        for (_, n, way) in met {
            let dir = if way == V2::default() { V2::new(-side.forward() * 1000, 0) } else { way };
            blows.push(Blow { by, to: n as u16, amount, dir, cause: Cause::Skill });
            if rank > 0 {
                self.shove(r, n, dir, push, by, ev);
            }
            self.stun(r, n, stun[rank], ev);
        }
        // Five stars: he hardly shows his face before he is gone again.
        if rank == 2 && self.units[i].herd.iter().filter(|x| **x & DUG != 0).count() == 1 {
            if let Some((_, at)) = self.next_back(i) {
                self.units[i].dash_left = DIVE_AGAIN;
                ev.push(Event::CastStart { unit: by, at, hit_in: DIVE_AGAIN });
            }
        }
        blows
    }

    fn first_tunnel(&self, r: &Rules, i: usize) -> i32 {
        match r.unit(self.units[i].kind).special {
            Trait::Tunnel { ticks, .. } => ticks,
            _ => 0,
        }
    }

    /// Stops a skill that has not taken effect yet; its energy is kept.
    pub(crate) fn break_cast(&mut self, i: usize, ev: &mut Vec<Event>) {
        let u = &mut self.units[i];
        if u.cast > 0 {
            (u.cast, u.ready) = (0, u.kept);
            ev.push(Event::CastBroken { unit: i as u16 });
        }
        u.dash_left = 0;
    }
}
