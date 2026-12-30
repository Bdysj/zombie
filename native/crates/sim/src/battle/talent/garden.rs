//! Plant mechanics: history snapshots, physical traps, returning workers, mirrors and stored force.
use super::*;

impl Battle {
    pub(super) fn record_history(&mut self, r: &Rules) {
        if !self.units.iter().any(|u| u.kind == Kind::ChronoBloom && alive(u)) {
            self.field.past.clear();
            return;
        }
        let p = spec::ChronoBloom::read(r);
        if self.tick % p.interval != 0 {
            return;
        }
        // Keep one sample on either side of the requested timestamp. Never record a dead body as a healer.
        self.field.past.retain(|s| s.tick > self.tick - p.window - p.interval);
        self.field.past.push(Snapshot {
            tick: self.tick,
            hp: self.units.iter().map(|u| if alive(u) { u.hp } else { 0 }).collect(),
        });
    }
    fn rewind_amount(&self, p: &spec::ChronoBloom, n: usize) -> i32 {
        let u = &self.units[n];
        if !alive(u) {
            return 0;
        }
        let before = self
            .field
            .past
            .iter()
            .rev()
            .find(|s| s.tick <= self.tick - p.window)
            .or_else(|| self.field.past.first());
        let old = before.and_then(|s| s.hp.get(n)).copied().unwrap_or(0);
        (old.min(u.max_hp) - u.hp).clamp(0, pm(u.max_hp, p.cap))
    }
    pub(super) fn rewind_target(&self, r: &Rules, i: usize) -> Option<usize> {
        let p = spec::ChronoBloom::read(r);
        self.allies(i, self.units[i].pos, mc(p.radius))
            .into_iter()
            .filter_map(|n| {
                let amount = self.rewind_amount(&p, n);
                (amount > 0).then_some((amount, std::cmp::Reverse(n)))
            })
            .max()
            .map(|(_, n)| n.0)
    }
    fn rewind(&mut self, r: &Rules, i: usize, at: V2, ultimate: bool, ev: &mut Vec<Event>) {
        let p = spec::ChronoBloom::read(r);
        let center = if ultimate { at } else { self.units[i].pos };
        let targets = if ultimate {
            self.allies(i, center, mc(p.radius))
        } else {
            self.rewind_target(r, i).into_iter().collect()
        };
        for n in targets {
            let amount = self.rewind_amount(&p, n);
            let u = &self.units[n];
            // A positive healing modifier may not rewind more HP than was actually lost.
            let got = u.recover(amount, self.units[i].mods.healing).clamp(0, amount);
            if got > 0 {
                self.units[n].hp += got;
                self.units[i].healed = self.units[i].healed.saturating_add(got);
                ev.push(Event::Heal {
                    by: i as u16,
                    to: n as u16,
                    amount: got,
                });
            }
            if self.units[i].star >= 4 {
                self.units[n].clean_latest();
            }
            self.field.add(
                FieldMark::at(Clock, i, self.units[n].pos, mc(650), 22)
                    .to(n, self.units[n].pos)
                    .power(got),
            );
        }
        if ultimate {
            self.field.add(FieldMark::at(Clock, i, center, mc(p.radius), 45));
        }
    }

    pub(super) fn sow(&mut self, r: &Rules, i: usize) {
        let p = spec::SnareVine::read(r);
        if self.field.memory[i].beat > self.tick || self.field.count(i, Trap) >= 4 {
            return;
        }
        let Some(n) = self.nearest(i, mc(r.unit(Kind::SnareVine).range + 2000), false) else {
            return;
        };
        let foe = &self.units[n];
        // Predict one half-second of walking. A stationary attacker leaves a trap under its feet.
        let lead = if foe.wind > 0 || foe.busy() {
            0
        } else {
            r.unit(foe.kind).speed / 2
        };
        let pos = inside(foe.pos.add(V2::mc(lead * foe.side.forward(), 0)));
        self.field
            .add(FieldMark::at(Trap, i, pos, mc(p.reach), 180).power(pm(self.units[i].atk, 600)));
        self.field.memory[i].beat = self.tick + p.interval;
    }
    fn bind(&mut self, r: &Rules, n: usize, ev: &mut Vec<Event>) {
        let p = spec::SnareVine::read(r);
        if !movable(r, n, &self.units[n]) {
            return;
        }
        let accepted = self.reserve_control(r, n, p.bind, 0);
        if accepted <= 0 {
            return;
        }
        self.interrupt(n, ev);
        self.units[n].stun = self.units[n].stun.max(accepted);
        ev.push(Event::Stunned {
            unit: n as u16,
            steps: accepted,
        });
    }
    fn vine(&mut self, r: &Rules, i: usize, at: V2, ultimate: bool, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let p = spec::SnareVine::read(r);
        let atk = self.strengthened(r, i);
        if ultimate {
            // Stagger the rows so one straight sprint cannot thread the entire maze.
            for x in -1..=1 {
                for y in -2..=2 {
                    let pos = at.add(V2::mc(x * 1150, y * 980 + if x == 0 { 490 } else { 0 }));
                    if inside(pos) == pos {
                        self.field.add(FieldMark {
                            phase: 1,
                            ..FieldMark::at(Trap, i, pos, mc(p.reach), 120).power(pm(atk, 500))
                        });
                    }
                }
            }
            return;
        }
        let targets = self.rivals(i, at, mc(2700));
        let Some(&n) = targets.first() else { return };
        self.impact(i, n, atk, Cause::Skill, blows);
        if movable(r, n, &self.units[n]) {
            self.bind(r, n, ev);
            if self.units[n].stun > 0 {
                self.shove(r, n, V2::new(-self.units[n].side.forward() * 1000, 0), p.pull, i as u16, ev);
            }
        }
        if self.units[i].star >= 4 {
            if let Some(&other) = targets.get(1) {
                let a = self.units[n].pos;
                let b = self.units[other].pos;
                self.field.add(FieldMark {
                    peer: other as u16,
                    ..FieldMark::at(Tether, i, a, mc(p.leash), 75).to(n, b)
                });
            }
        }
    }

    pub(super) fn workers(&mut self, r: &Rules, i: usize, t: usize, swarm: bool) {
        let p = spec::HiveTree::read(r);
        let stock = (p.stock + self.field.memory[i].charge).min(p.limit);
        let count = if swarm { p.limit } else { stock };
        let room = count.saturating_sub(self.field.count(i, Bee) as i32).max(0);
        let power = if swarm { self.strengthened(r, i) } else { self.units[i].atk };
        for j in 0..room.min(if swarm { 4 } else { p.stock }) {
            let from = inside(self.units[i].pos.add(V2::mc(0, (j * 2 - room.min(p.stock) + 1) * 95)));
            let mut m = FieldMark::at(Bee, i, from, mc(105), 540)
                .to(t, self.units[t].pos)
                .power(pm(power, p.sting));
            m.phase = if swarm { 2 } else { 0 };
            self.field.add(m);
        }
    }
    fn bee_tick(&mut self, r: &Rules, m: &mut FieldMark, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let i = m.by as usize;
        let p = spec::HiveTree::read(r);
        if !alive(&self.units[i]) {
            m.left = 0;
            return;
        }
        let n = m.target as usize;
        if m.phase != 1 && !alive(&self.units[n]) {
            m.phase = 1;
        }
        m.aim = if m.phase == 1 { self.units[i].pos } else { self.units[n].pos };
        let dir = m.aim.sub(m.pos);
        if dir.len() > p.speed {
            m.pos = m.pos.add(dir.with_len(p.speed));
            return;
        }
        m.pos = m.aim;
        if m.phase != 1 {
            self.impact(i, n, m.power, if m.phase == 2 { Cause::Ult } else { Cause::Shot }, blows);
            m.phase = 1;
            m.target = i as u16;
        } else {
            self.field.memory[i].charge = (self.field.memory[i].charge + 1).min(p.limit - p.stock);
            if self.units[i].star >= 4 {
                if let Some(n) = self
                    .allies(i, m.pos, mc(2000))
                    .into_iter()
                    .max_by_key(|&n| self.units[n].max_hp - self.units[n].hp)
                {
                    self.mend(i, n, pm(self.units[i].atk, 175), false, ev);
                }
            }
            m.left = 0;
        }
    }
    pub(in crate::battle) fn store(&mut self, r: &Rules, to: usize, actual: i32, broken: bool) {
        if self.field.memory.is_empty() || actual <= 0 && !broken {
            return;
        }
        let target = &self.units[to];
        for (i, u) in self.units.iter().enumerate() {
            if u.kind != Kind::VoidCap || !alive(u) || dummy(r, i) {
                continue;
            }
            let p = spec::VoidCap::read(r);
            if !u.pos.within(target.pos, mc(p.radius)) {
                continue;
            }
            let delta = if target.side == u.side {
                pm(actual, p.gain)
            } else if broken && u.star >= 4 {
                u.atk / 2
            } else {
                0
            };
            let energy = &mut self.field.memory[i].charge;
            *energy = energy.saturating_add(delta).min(pm(u.atk, p.capacity));
        }
    }
    pub(super) fn plant_spell(
        &mut self,
        r: &Rules,
        i: usize,
        at: V2,
        ult: bool,
        blows: &mut Vec<Blow>,
        ev: &mut Vec<Event>,
    ) {
        let me = &self.units[i];
        let pos = me.pos;
        match me.kind {
            Kind::ChronoBloom => self.rewind(r, i, at, ult, ev),
            Kind::SnareVine => self.vine(r, i, at, ult, blows, ev),
            Kind::HiveTree => {
                let p = spec::HiveTree::read(r);
                if ult {
                    self.field.add(FieldMark::at(Queen, i, at, mc(2000), p.queen));
                } else {
                    let n = self
                        .allies(i, pos, mc(4600))
                        .into_iter()
                        .min_by_key(|&n| {
                            let u = &self.units[n];
                            (u.hp as i64 * 1000 / u.max_hp.max(1) as i64, u.pos.dist2(at), n)
                        })
                        .unwrap_or(i);
                    self.field.add(
                        FieldMark::at(GuardBee, i, self.units[n].pos, mc(1050), p.guard)
                            .to(n, self.units[n].pos)
                            .power(p.blocks),
                    );
                }
            }
            Kind::MirrorOrchid => {
                let p = spec::MirrorOrchid::read(r);
                for y in if ult { -1..=1 } else { 0..=0 } {
                    let center = if ult { at } else { pos };
                    let spot = inside(center.add(V2::mc(750 * me.side.forward(), y * 1500)));
                    let mut mark =
                        FieldMark::at(Mirror, i, spot, mc(p.range), p.duration).power(if ult { p.charges } else { 1 });
                    mark.phase = i32::from(ult);
                    self.field.add(mark);
                }
            }
            Kind::VoidCap => {
                let p = spec::VoidCap::read(r);
                let charge = &mut self.field.memory[i].charge;
                let spend = if ult { *charge } else { *charge / 2 };
                *charge -= spend;
                let power = self.strengthened(r, i).saturating_add(spend);
                if ult {
                    self.field
                        .add(FieldMark::at(Vortex, i, at, mc(p.well), p.duration).power(power));
                } else {
                    self.wave(i, pos, mc(p.radius), power, Cause::Skill, blows);
                }
            }
            _ => {}
        }
    }
    pub(super) fn tick_plant(&mut self, r: &Rules, m: &mut FieldMark, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let i = m.by as usize;
        let n = m.target as usize;
        match m.kind {
            Trap => {
                if let Some(&t) = self.rivals(i, m.pos, m.radius).first() {
                    self.impact(i, t, m.power, if m.phase == 1 { Cause::Ult } else { Cause::Skill }, blows);
                    self.bind(r, t, ev);
                    m.left = 0;
                    self.field
                        .add(FieldMark::at(Tether, i, m.pos, mc(250), 12).to(t, self.units[t].pos));
                }
            }
            Tether if m.peer != NONE => {
                let b = m.peer as usize;
                let (a, x) = (&self.units[n], &self.units[b]);
                if !alive(a) || !alive(x) || a.unstoppable() || x.unstoppable() {
                    m.left = 0;
                    return;
                }
                m.pos = a.pos;
                m.aim = x.pos;
                let delta = m.aim.sub(m.pos);
                let excess = delta.len() - m.radius;
                if excess > 0 {
                    let half = delta.with_len((excess / 2).min(2200));
                    if movable(r, n, a) {
                        self.relocate(n, m.pos.add(half));
                    }
                    if movable(r, b, &self.units[b]) {
                        self.relocate(b, m.aim.sub(half));
                    }
                }
            }
            Bee => self.bee_tick(r, m, blows, ev),
            GuardBee => {
                if alive(&self.units[n]) && alive(&self.units[i]) {
                    m.pos = self.units[n].pos;
                    m.aim = m.pos;
                } else {
                    m.left = 0;
                }
            }
            Mirror => {
                if !alive(&self.units[i]) {
                    m.left = 0;
                }
            }
            Queen => {
                if !alive(&self.units[i]) {
                    m.left = 0;
                } else if m.phase % 12 == 0 {
                    if let Some(&n) = self.rivals(i, m.pos, m.radius).first() {
                        m.aim = self.units[n].pos;
                        self.workers(r, i, n, true);
                    }
                }
                m.phase += 1;
            }
            Vortex => {
                for foe in self.rivals(i, m.pos, m.radius) {
                    let u = &self.units[foe];
                    if movable(r, foe, u) {
                        let dir = m.pos.sub(u.pos);
                        let new = u.pos.add(dir.with_len(1250.min(dir.len())));
                        self.relocate(foe, new);
                    }
                }
                if m.left <= 1 {
                    self.wave(i, m.pos, m.radius, m.power, Cause::Ult, blows);
                }
            }
            _ => {}
        }
    }
}
