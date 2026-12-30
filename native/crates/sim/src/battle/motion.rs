//! Walking, charging, being pushed. Plants never walk; they can only be moved by others.

use super::target::Goal;
use super::{Battle, Blow, Cause, Event, Life, NONE};
use crate::board::{Side, Tower, HEIGHT, LINE_X, WIDTH};
use crate::data::{Crossing, Rules, Trait};
use crate::fx::{mc, pm, CELL, V2};

/// Turns by +45, -45, +90, -90 degrees, tried in this order when the straight way is blocked.
const DETOURS: [(i32, i32); 4] = [(707, 707), (707, -707), (0, 1000), (0, -1000)];

fn turn(v: V2, (c, s): (i32, i32)) -> V2 {
    V2::new(pm(v.x, c) - pm(v.y, s), pm(v.x, s) + pm(v.y, c))
}

/// `with_len` divides by a floored length: a diagonal can exceed the budget by
/// a fraction of one position unit. Only shorten steps that actually overshoot.
fn stride(way: V2, step: i32) -> V2 {
    if step <= 0 { return V2::default(); }
    let d = if way.len() <= step { way } else { way.with_len(step) };
    if d.len2() <= i64::from(step).pow(2) { d } else { way.with_len(step - 1) }
}

impl Battle {
    /// A body that would be run into on the way from `i` to `to`.
    pub(crate) fn blocker(&self, r: &Rules, i: usize, to: V2) -> Option<usize> {
        let from = self.units[i].pos;
        let gap = 2 * mc(r.body);
        let hit = |(n, u): &(usize, &super::Unit)| *n != i && u.up() && u.pos.within(to, gap - 1) && u.pos.dist2(to) < u.pos.dist2(from);
        self.units.iter().enumerate().find(hit).map(|(n, _)| n)
    }

    pub(crate) fn walk(&mut self, r: &Rules, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        // The unit in front moves first, so a column advances without gaps.
        let mut order: Vec<usize> = (0..self.units.len()).filter(|i| self.units[*i].free() && r.unit(self.units[*i].kind).speed > 0).collect();
        order.sort_by_key(|i| (-self.units[*i].pos.x * self.units[*i].side.forward(), *i));
        for i in order {
            if r.rehearsal.get(i).is_some_and(|c| c.rooted()) || self.units[i].rooted() || self.units[i].wind > 0 || self.units[i].crouch > 0 || self.units[i].busy() {
                continue;
            }
            if let Some(t) = self.siege_advance(r, i) {
                // Cross rows directly, using the same collision, slow and line rules as walkers.
                let from = self.units[i].pos.x;
                let foe = &self.units[t];
                let range = mc(r.unit(foe.kind).range);
                // A tiny allowance for integer direction rounding, not another full stride.
                let remaining = (foe.pos.sub(self.units[i].pos).len() - range + 3).max(1);
                let step = pm(self.units[i].stride(1350), 1000 - self.slowed(r, i)).min(remaining);
                self.go(r, i, foe.pos, step, true);
                self.cross(r, i, from, ev);
                continue;
            }
            if self.units[i].charging {
                self.pick_row(i);
            }
            let plan = self.plan(r, i);
            if let Goal::Attack(t) = plan.goal {
                self.heed(r, i, Some(t), ev);
            }
            let held = plan.held_by.map_or(NONE, |n| n as u16);
            let u = &mut self.units[i];
            if held != NONE && held != u.held_by {
                ev.push(Event::Intercepted { unit: i as u16, by: held });
            }
            (u.held_by, u.turned) = (held, plan.turned);
            let from = u.pos.x;
            if u.charging {
                self.charge(r, i, plan.goal, blows, ev);
                self.cross(r, i, from, ev);
                continue;
            }
            let def = r.unit(u.kind);
            let (dest, detour) = match plan.goal {
                Goal::Stay => continue,
                Goal::Attack(t) => {
                    let to = self.units[t].pos;
                    let u = &self.units[i];
                    if u.pos.within(to, mc(def.range)) {
                        continue;
                    }
                    let own_row = !u.turned && super::target::row_of(to) == u.lane;
                    (to, !own_row)
                }
                Goal::March(p) => (p, self.units[i].turned),
            };
            let step = self.pace(r, i);
            self.go(r, i, dest, step, detour);
            self.cross(r, i, from, ev);
        }
    }

    /// Walking distance per step.
    pub(crate) fn pace(&self, r: &Rules, i: usize) -> i32 {
        let u = &self.units[i];
        if u.rooted() { return 0; }
        let def = r.unit(u.kind);
        // Rage and the hurry over empty ground do not add up; the faster one counts.
        let mut boost = 1000;
        if let (true, Trait::Rage { speed, .. }) = (u.raging, &def.special) {
            boost = *speed;
        }
        if u.side == Side::Zombies && r.rush != 1000 && self.nearest(i, mc(r.rush_range), false).is_none() {
            boost = boost.max(r.rush);
        }
        pm(u.stride(pm(def.speed, boost)), 1000 - self.slowed(r, i))
    }

    /// What follows when a zombie has just moved over the line on its own feet.
    pub(crate) fn cross(&mut self, r: &Rules, i: usize, from: i32, ev: &mut Vec<Event>) {
        let u = &mut self.units[i];
        if r.crossing == Crossing::Nothing || u.side != Side::Zombies || u.crossed || from < LINE_X || u.pos.x >= LINE_X {
            return;
        }
        u.crossed = true;
        let mut tower = Tower::of_row(super::target::row_of(u.pos));
        if tower != Tower::Main && self.broken[tower as usize] {
            tower = Tower::Main;
        }
        let strike = r.crossing == Crossing::Strike;
        let damage = if strike { u.star as i32 * r.line_damage } else { 0 };
        self.line_loss[tower as usize] += damage;
        u.frenzied = !strike;
        ev.push(Event::LineCrossed { unit: i as u16, tower, damage, at: u.pos });
        if !strike {
            ev.push(Event::Frenzied { unit: i as u16 });
        }
    }

    /// Follow a moving column or a friend holding the front, not a stationary backliner.
    fn queue_behind(&self, r: &Rules, i: usize, n: usize) -> bool {
        let me = &self.units[i];
        let front = &self.units[n];
        if front.side != me.side || !front.free() || front.rooted() || r.rehearsal.get(n).is_some_and(|c| c.rooted()) {
            return false;
        }
        let def = r.unit(front.kind);
        if def.speed <= 0 { return false; }
        match self.plan(r, n).goal {
            Goal::March(_) => true,
            Goal::Attack(t) => {
                let to = self.units[t].pos;
                !front.pos.within(to, mc(def.range)) || front.pos.within(to, mc(r.unit(me.kind).range + 2 * r.body))
            }
            Goal::Stay => false,
        }
    }

    /// One step towards `dest`. Never cross a body or spend a second stride on a detour.
    fn go(&mut self, r: &Rules, i: usize, dest: V2, step: i32, detour: bool) {
        let u = &self.units[i];
        let mut way = dest.sub(u.pos);
        if !detour && way.y != 0 {
            // Get back to the middle of the row within about one cell of walking.
            way = V2::new(way.x.clamp(-CELL, CELL), way.y);
        }
        let d = stride(way, step);
        let from = u.pos;
        if way != V2::default() {
            self.units[i].face = way.with_len(1000);
        }
        let pick = if let Some(n) = self.blocker(r, i, from.add(d)) {
            if !detour {
                // Replan from here next step; do not continually snap back to a blocked lane.
                if !self.queue_behind(r, i, n) { self.units[i].turned = true; }
                return;
            }
            // Follow the nearer tangent around a body. Turning 90° relative to the goal
            // instead can alternate left/right at the same obstruction indefinitely.
            let obstacle = self.units[n].pos;
            let away = from.sub(obstacle);
            let tangent = stride(V2::new(-away.y, away.x), step);
            let gap = 2 * mc(r.body);
            [tangent, V2::new(-tangent.x, -tangent.y)].into_iter()
                .map(|v| from.add(v))
                .filter(|p| (0..=HEIGHT).contains(&p.y) && self.blocker(r, i, *p).is_none())
                .min_by_key(|p| {
                    // Reject the narrow side of an edge-row blocker before walking into a dead end.
                    let pinched = (obstacle.y < gap && from.y < gap && p.y < from.y)
                        || (obstacle.y > HEIGHT - gap && from.y > HEIGHT - gap && p.y > from.y);
                    (pinched, p.dist2(dest))
                })
        } else {
            Some(from.add(d))
        };
        if let Some(pos) = pick {
            self.units[i].pos = pos;
        }
    }

    /// Whoever sets off by himself does not run into the void: with nobody ahead in his row he changes to the closest row where
    /// somebody is. With nobody ahead anywhere he keeps straight on.
    fn pick_row(&mut self, i: usize) {
        let me = &self.units[i];
        let fwd = me.side.forward();
        let ahead = |u: &super::Unit| u.pos.x * fwd >= me.pos.x * fwd - mc(300);
        let row = |u: &super::Unit| super::target::row_of(u.pos);
        let best = self.foes(me.side).filter(|(_, u)| ahead(u)).min_by_key(|(n, u)| (row(u).abs_diff(me.lane), me.pos.dist2(u.pos), *n)).map(|(_, u)| row(u));
        if let Some(row) = best {
            self.units[i].lane = row;
        }
    }

    fn charge(&mut self, r: &Rules, i: usize, goal: Goal, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let Trait::Ram { speed, push, damage, .. } = &r.unit(self.units[i].kind).special else { return };
        let fwd = V2::new(self.units[i].side.forward() * 1000, 0);
        let step = pm(self.units[i].stride(*speed), 1000 - self.slowed(r, i));
        // Straight at him, slantwise if he stands in another row.
        let way = match goal {
            Goal::Attack(t) if self.units[t].pos != self.units[i].pos => self.units[t].pos.sub(self.units[i].pos).with_len(1000),
            _ => fwd,
        };
        self.units[i].face = way;
        let to = self.units[i].pos.add(way.with_len(step));
        let done = |b: &mut Battle, rammed: Option<u16>, ev: &mut Vec<Event>| {
            b.units[i].charging = false;
            ev.push(Event::ChargeEnd { unit: i as u16, rammed });
        };
        let contact = match goal {
            Goal::Attack(t) if !self.units[i].turned && self.units[t].pos.within(to, mc(900)) => Some(t),
            Goal::Attack(_) if self.units[i].turned => return done(self, None, ev),
            // Somebody else in the way is run into all the same.
            _ => self.blocker(r, i, to).filter(|n| self.units[*n].side != self.units[i].side),
        };
        if let Some(t) = contact {
            let extra = super::star(damage, self.units[i].star);
            if extra > 0 {
                blows.push(Blow { by: i as u16, to: t as u16, amount: extra * crate::fx::HP, dir: way, cause: Cause::Ram });
            }
            self.shove(r, t, fwd, *push, i as u16, ev);
            self.gain(r, i, r.energy_ram);
            self.units[i].wait = 10_000;
            return done(self, Some(t as u16), ev);
        }
        // Around a friend who stands in the way; only when boxed in the run is over.
        let from = self.units[i].pos;
        let free = |b: &Battle, d: V2| b.blocker(r, i, from.add(d)).is_none();
        let straight = way.with_len(step);
        match std::iter::once(straight).chain(DETOURS.iter().map(|t| turn(straight, *t))).find(|d| free(self, *d)) {
            Some(d) => self.units[i].pos = from.add(d),
            None => done(self, None, ev),
        }
    }

    /// Pushes a unit `dist` thousandths of a cell along `dir`.
    pub(crate) fn shove(&mut self, r: &Rules, i: usize, dir: V2, dist: i32, by: u16, ev: &mut Vec<Event>) {
        if r.rehearsal.get(i).is_some_and(|c| c.no_push) || self.units[i].in_ult || self.units[i].buried() || self.units[i].unstoppable() {
            return;
        }
        let steps = (dist * crate::fx::TPS / r.push_speed).max(1);
        self.interrupt(i, ev);
        let u = &mut self.units[i];
        (u.push, u.push_t, u.push_by) = (dir.with_len(mc(dist) / steps), steps, by);
        ev.push(Event::Pushed { unit: i as u16, by, from: u.pos, to: u.pos.add(dir.with_len(mc(dist))), steps });
    }

    /// Moves pushed units and stops them at friends and at the edge of the board.
    pub(crate) fn slide(&mut self, r: &Rules, ev: &mut Vec<Event>) {
        for i in 0..self.units.len() {
            let u = &self.units[i];
            if u.push_t == 0 || !u.up() {
                continue;
            }
            let side = u.side;
            let to = u.pos.add(u.push);
            if let Some(n) = self.blocker(r, i, to).filter(|n| self.units[*n].side == side) {
                let by = self.units[i].push_by;
                let steps = match self.units.get(by as usize).map(|b| &r.unit(b.kind).special) {
                    Some(Trait::Ram { crash_stun, .. }) => *crash_stun,
                    _ => 0,
                };
                self.units[i].push_t = 0;
                ev.push(Event::Crash { unit: i as u16, into: n as u16, at: self.units[i].pos });
                self.stun(r, i, steps, ev);
                self.stun(r, n, steps, ev);
                continue;
            }
            let u = &mut self.units[i];
            u.push_t -= 1;
            if to.x < 0 || to.x > WIDTH || to.y < 0 || to.y > HEIGHT {
                u.push_t = 0;
            } else {
                u.pos = to;
            }
        }
    }

    pub(crate) fn emerge(&mut self, r: &Rules, i: usize, ev: &mut Vec<Event>) {
        let side = self.units[i].side;
        let mut at = self.units[i].tunnel;
        while self.friends(side).any(|(_, f)| f.pos.within(at, 2 * mc(r.body) - 1)) {
            at.x += side.forward() * 2 * mc(r.body);
        }
        let u = &mut self.units[i];
        (u.life, u.pos, u.face) = (Life::Up, at, V2::new(-side.forward() * 1000, 0));
        ev.push(Event::Emerge { unit: i as u16, at });
                    let u = &mut self.units[i];
                    (u.shield, u.shield_t) = (u.shield.max(pm(u.max_hp, r.flank_cover)), u.shield_t.max(r.flank_steps));
                    ev.push(Event::Shielded { unit: i as u16, amount: pm(u.max_hp, r.flank_cover) });
        if let Some(steps) = self.trait_at(r, i, |t| if let Trait::Tunnel { stun, .. } = t { Some(*stun) } else { None }).filter(|s| *s > 0) {
            let near: Vec<usize> = self.foes(side).filter(|(_, f)| f.pos.within(at, mc(1200))).map(|(n, _)| n).collect();
            near.into_iter().for_each(|n| self.stun(r, n, steps, ev));
        }
    }
}
