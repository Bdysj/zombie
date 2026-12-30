//! Zombies: spendable remains, portal telegraphs, one-shot possession, sticky charges and beats.
use super::*;

impl Battle {
    pub(in crate::battle) fn leave_remains(&mut self, r: &Rules, n: usize) {
        if self.field.memory.is_empty() {
            return;
        }
        self.field.interrupt(n);
        self.field.cleanse(n);
        // A second life, arena respawn or a summoned body never provides a second corpse.
        if self.field.memory[n].harvested
            || n >= self.lineup.len()
            || self.units[n].dreamt()
            || self.units[n].side != crate::Side::Zombies
        {
            return;
        }
        self.field.memory[n].harvested = true;
        let pos = self.units[n].pos;
        let doctor = self
            .units
            .iter()
            .enumerate()
            .filter(|(i, u)| u.kind == Kind::StitchDoc && alive(u) && !dummy(r, *i))
            .min_by_key(|(i, u)| (u.pos.dist2(pos), *i));
        if let Some((i, u)) = doctor {
            if u.pos.within(pos, mc(spec::StitchDoc::read(r).reach)) {
                self.field.add(FieldMark::at(Remains, i, pos, mc(450), 450).to(n, u.pos));
            }
        }
    }
    fn stitch(&mut self, r: &Rules, i: usize, ultimate: bool, ev: &mut Vec<Event>) {
        let p = spec::StitchDoc::read(r);
        let me = &self.units[i];
        let pos = me.pos;
        let four = me.star >= 4;
        let mut stock: Vec<_> = self
            .field
            .marks
            .iter()
            .enumerate()
            .filter(|(_, m)| m.kind == Remains && m.left > 0 && m.by as usize == i)
            .map(|(id, _)| id)
            .collect();
        stock.truncate(if ultimate {
            4
        } else if four {
            2
        } else {
            1
        });
        if ultimate {
            // Body budget shared with sleepers and coffin guests. A basic stitched husk is available
            // even in a duel; real remains multiply its durability, never the number of units spawned.
            if self.units.len() >= self.lineup.len() + crate::data::DREAM_CROWD {
                return;
            }
            let mass = stock.len() as i32;
            let hp = pm(me.max_hp, 400 + p.body * mass);
            let atk = pm(me.atk, p.strength);
            let home = me.home;
            let at = inside(pos.add(V2::mc(-850, 0)));
            let guest = self.join(
                r,
                &Spawn {
                    kind: Kind::Normal,
                    star: 1,
                    ace: false,
                    cell: home,
                    bud: None,
                    who: None,
                },
                at,
                ev,
            ) as usize;
            let f = &mut self.units[guest];
            // focus marks a non-roster guest: no resurrection, tower strike or death-chain.
            (f.hp, f.max_hp, f.atk, f.risen, f.focus, f.wait, f.turned, f.crossed) =
                (hp.max(1), hp.max(1), atk, true, i as u16, 9000, true, true);
            self.field
                .add(FieldMark::at(Stitch, i, at, mc(710), 60_000).to(guest, at).power(1 + mass));
        } else {
            if stock.is_empty() {
                return;
            }
            let n = self
                .allies(i, pos, mc(p.reach))
                .into_iter()
                .max_by_key(|&n| self.units[n].max_hp - self.units[n].hp)
                .unwrap_or(i);
            let hp = self.units[n].max_hp;
            self.mend(i, n, pm(hp, p.mend), false, ev);
            if stock.len() > 1 {
                let u = &mut self.units[n];
                let amount = pm(hp, p.armor);
                u.shield = u.shield.saturating_add(amount);
                u.shield_t = u.shield_t.max(90);
                ev.push(Event::Shielded { unit: n as u16, amount });
            }
            self.field
                .add(FieldMark::at(Stitch, i, pos, mc(400), 18).to(n, self.units[n].pos));
        }
        for index in stock {
            self.field.marks[index].left = 0;
        }
    }
    fn portal(&mut self, r: &Rules, i: usize, at: V2, ult: bool) {
        let p = spec::SwapMage::read(r);
        let pos = self.units[i].pos;
        let can = |n: usize| movable(r, n, &self.units[n]) && self.units[n].kind != Kind::PotatoMine;
        let allies: Vec<_> = self
            .allies(i, pos, mc(p.radius))
            .into_iter()
            .filter(|&n| n != i && can(n))
            .collect();
        let enemies: Vec<_> = self.rivals(i, pos, mc(p.radius)).into_iter().filter(|&n| can(n)).collect();
        let mut gates = Vec::new();
        if ult {
            // Swap pairs *within* each side, never change camps, never cross a tower line.
            for group in [&enemies, &allies] {
                if group.len() >= 2 {
                    let near = *group.iter().min_by_key(|&&n| (self.units[n].pos.dist2(at), n)).unwrap();
                    let far = *group
                        .iter()
                        .filter(|&&n| n != near)
                        .max_by_key(|&&n| (self.units[n].pos.dist2(at), n))
                        .unwrap();
                    gates.push((near, far));
                }
            }
            // In a duel, displace the lone opponent through a single gate instead of spending an empty ultimate.
            if enemies.len() == 1 {
                let n = enemies[0];
                let start = self.units[n].pos;
                self.field
                    .add(FieldMark::at(Portal, i, start, mc(600), p.warning).to(n, inside(start.add(V2::mc(-p.jump, 0)))));
            }
        } else {
            if let Some(&ally) = allies.iter().min_by_key(|&&n| (self.units[n].pos.dist2(at), n)) {
                gates.push((i, ally));
            }
            if self.units[i].star >= 4 {
                if let Some(&e) = enemies.iter().find(|&&n| {
                    self.field
                        .marks
                        .iter()
                        .any(|m| m.kind == Card && m.left > 0 && m.target as usize == n && m.by as usize == i)
                }) {
                    let start = self.units[e].pos;
                    let end = inside(start.add(V2::mc(-p.jump, 0)));
                    self.field.add(FieldMark::at(Portal, i, start, mc(550), p.warning).to(e, end));
                }
            }
        }
        for (a, b) in gates {
            let (start, end) = (self.units[a].pos, self.units[b].pos);
            self.field.add(FieldMark {
                peer: b as u16,
                ..FieldMark::at(Portal, i, start, mc(670), p.warning).to(a, end)
            });
        }
    }
    fn traverse(&mut self, r: &Rules, m: &mut FieldMark) {
        let owner = &self.units[m.by as usize];
        let a = m.target as usize;
        let b = m.peer as usize;
        if !alive(owner)
            || owner.silenced()
            || !movable(r, a, &self.units[a])
            || (m.peer != NONE && !movable(r, b, &self.units[b]))
        {
            m.left = 0;
            return;
        }
        m.pos = self.units[a].pos;
        if m.peer != NONE {
            m.aim = self.units[b].pos;
        }
        if m.left > 1 {
            return;
        }
        self.relocate(a, m.aim);
        if m.peer != NONE {
            self.relocate(b, m.pos);
        }
        self.field.add(FieldMark::at(Burst, m.by as usize, m.pos, mc(620), 10));
        self.field.add(FieldMark::at(Burst, m.by as usize, m.aim, mc(620), 10));
    }

    pub(super) fn possess(&mut self, r: &Rules, i: usize, n: usize) {
        if self.units[n].in_ult || self.units[n].unstoppable() || self.units[n].buried() || !self.units[i].free() {
            return;
        }
        let p = spec::PuppetMaster::read(r);
        if self
            .field
            .marks
            .iter()
            .any(|m| m.kind == Thread && m.target as usize == n && m.left > 0)
        {
            return;
        }
        let hold = self.reserve_control(r, n, p.hold, 0);
        if hold <= 0 {
            return;
        }
        self.field.add(
            FieldMark::at(Thread, i, self.units[i].pos, mc(170), hold)
                .to(n, self.units[n].pos)
                .power(1),
        );
        if self.units[i].star >= 4 {
            let donor = self.units[n].clone();
            self.units[i].copy_boost(&donor, i, p.copy, self.tick);
        }
    }
    /// Consume exactly one ordinary attack. The possessed body remains in its own lineup.
    pub(in crate::battle) fn diverted(&mut self, r: &Rules, n: usize, blows: &mut Vec<Blow>) -> bool {
        let Some(index) = self
            .field
            .marks
            .iter()
            .position(|m| m.kind == Thread && m.target as usize == n && m.left > 0)
        else {
            return false;
        };
        let by = self.field.marks[index].by as usize;
        let me = &self.units[n];
        if me.unstoppable() || me.in_ult || !self.units[by].free() || self.units[by].silenced() || !alive(&self.units[by]) {
            return false;
        }
        let Some(t) = self
            .allies(n, me.pos, mc(r.unit(me.kind).range.max(2000)))
            .into_iter()
            .find(|&t| t != n)
        else {
            return false;
        };
        let victim = self.units[t].pos;
        let dir = victim.sub(me.pos);
        self.field.marks[index].left = 0;
        blows.push(Blow {
            by: by as u16,
            to: t as u16,
            amount: me.atk,
            dir,
            cause: Cause::Skill,
        });
        self.field.add(FieldMark::at(Shard, by, me.pos, mc(200), 9).to(t, victim));
        self.units[n].face = dir.with_len(1000);
        true
    }

    pub(in crate::battle) fn explosive(&mut self, r: &Rules, i: usize, at: V2, drone: bool) {
        let p = spec::BlastEngineer::read(r);
        let target = self.rivals(i, at, mc(780)).first().copied();
        let fuse = if drone { p.fuse.max(p.payload * 4 + 8) } else { p.fuse };
        let mut mark = FieldMark::at(Bomb, i, at, mc(p.radius), fuse).power(pm(self.units[i].atk, p.power));
        if let Some(n) = target {
            mark = mark.to(n, self.units[n].pos);
        }
        mark.phase = i32::from(drone);
        self.field.add(mark);
    }
    fn trigger_all(&mut self, i: usize) {
        for b in &mut self.field.marks {
            if b.by as usize == i && b.kind == Bomb && b.left > 0 {
                b.left = 1;
                if b.phase == 0 {
                    b.phase = 2;
                }
            }
        }
    }
    fn detonate(&mut self, r: &Rules, m: &mut FieldMark, blows: &mut Vec<Blow>) {
        let i = m.by as usize;
        let n = m.target as usize;
        if let Some(victim) = self.units.get(n).filter(|u| alive(u)) {
            m.pos = victim.pos;
        } else {
            m.target = NONE;
        }
        if m.left > 1 {
            return;
        }
        let cause = if m.phase == 1 {
            Cause::Ult
        } else if m.phase == 2 {
            Cause::Skill
        } else {
            Cause::Lob
        };
        self.wave(i, m.pos, m.radius, m.power, cause, blows);
        if self.units[i].star >= 4 {
            let chain = mc(spec::BlastEngineer::read(r).chain);
            for other in &mut self.field.marks {
                if other.kind == Bomb
                    && other.left > 3
                    && other.pos.within(m.pos, chain)
                    && self.units[other.by as usize].side == self.units[i].side
                {
                    other.left = 3;
                    other.phase = 2;
                }
            }
        }
    }
    fn drone(&mut self, r: &Rules, m: &mut FieldMark) {
        let i = m.by as usize;
        let p = spec::BlastEngineer::read(r);
        if m.phase % 4 == 0 && m.phase / 4 < p.payload {
            // A deterministic spiral around the commanded point; the drone does not home after launch.
            let d = [
                (0, 0),
                (850, 0),
                (450, 800),
                (-500, 800),
                (-900, 0),
                (-450, -850),
                (450, -850),
            ];
            let (x, y) = d[(m.phase as usize / 4) % d.len()];
            let scale = 1 + m.phase / 28;
            m.pos = inside(m.aim.add(V2::mc(x * scale, y * scale)));
            self.explosive(r, i, m.pos, true);
        }
        m.phase += 1;
        if m.left == 1 {
            self.trigger_all(i);
        }
    }

    pub(super) fn rhythm(&mut self, r: &Rules, i: usize) {
        if self.field.memory[i].beat > self.tick {
            return;
        }
        let p = spec::DirgeBard::read(r);
        let pos = self.units[i].pos;
        self.field.memory[i].beat = self.tick + p.tempo;
        self.field
            .add(FieldMark::at(Beat, i, pos, mc(p.radius), p.window.min(p.tempo)).power(p.gain));
        for n in self.allies(i, pos, mc(p.radius)) {
            self.units[n].wait = (self.units[n].wait - 2500).max(0);
        }
    }
    pub(in crate::battle) fn on_beat(&mut self, r: &Rules, i: usize) {
        let u = &self.units[i];
        if u.dreamt() {
            return;
        }
        let extra = self
            .field
            .marks
            .iter()
            .filter(|m| m.kind == Beat && m.left > 0 && u.pos.within(m.pos, m.radius))
            .filter(|m| {
                let source = &self.units[m.by as usize];
                source.side == u.side && source.star >= 4 && alive(source)
            })
            .map(|m| m.power)
            .max()
            .unwrap_or(0);
        if extra > 0 {
            self.gain(r, i, extra);
        }
    }
    fn dissonance(&mut self, r: &Rules, i: usize, pos: V2, stage: bool, blows: &mut Vec<Blow>) {
        let p = spec::DirgeBard::read(r);
        let power = self.strengthened(r, i);
        for n in self.rivals(i, pos, mc(p.radius)) {
            self.impact(
                i,
                n,
                pm(power, if stage { 540 } else { 850 }),
                if stage { Cause::Ult } else { Cause::Skill },
                blows,
            );
            let u = &self.units[n];
            if u.wind > 0 && !u.in_ult && !u.unstoppable() {
                let frames = self.reserve_control(r, n, p.delay, 0);
                self.units[n].wind = (self.units[n].wind + frames).min(75);
            }
        }
        self.field
            .add(FieldMark::at(Beat, i, pos, mc(p.radius), p.window.min(p.tempo)).power(p.gain));
    }
    fn stage_tick(&mut self, r: &Rules, m: &mut FieldMark, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let i = m.by as usize;
        let p = spec::DirgeBard::read(r);
        if m.phase % p.tempo == 0 {
            match m.phase / p.tempo {
                0 => self.dissonance(r, i, m.pos, true, blows),
                1 => {
                    for n in self.allies(i, m.pos, m.radius) {
                        self.gain(r, n, p.gain);
                        self.mend(i, n, self.units[i].atk / 2, false, ev);
                    }
                }
                _ => self.wave(i, m.pos, m.radius, self.strengthened(r, i), Cause::Ult, blows),
            }
        }
        m.phase += 1;
    }
    pub(super) fn zombie_spell(
        &mut self,
        r: &Rules,
        i: usize,
        at: V2,
        ult: bool,
        blows: &mut Vec<Blow>,
        ev: &mut Vec<Event>,
    ) {
        match self.units[i].kind {
            Kind::StitchDoc => self.stitch(r, i, ult, ev),
            Kind::SwapMage => self.portal(r, i, at, ult),
            Kind::PuppetMaster => {
                let p = spec::PuppetMaster::read(r);
                let count = if ult { p.crowd as usize } else { 1 };
                let targets = self.rivals(i, at, mc(2400));
                for n in targets.into_iter().take(count) {
                    self.possess(r, i, n);
                    self.impact(
                        i,
                        n,
                        self.strengthened(r, i) / 2,
                        if ult { Cause::Ult } else { Cause::Skill },
                        blows,
                    );
                }
            }
            Kind::BlastEngineer => {
                if ult {
                    let p = spec::BlastEngineer::read(r);
                    self.field.add(FieldMark::at(Drone, i, at, mc(2000), p.payload * 4 + 6));
                } else {
                    self.trigger_all(i);
                }
            }
            Kind::DirgeBard => {
                if ult {
                    let p = spec::DirgeBard::read(r);
                    self.field.add(FieldMark::at(Stage, i, at, mc(p.radius), p.tempo * 2 + 12));
                } else {
                    self.dissonance(r, i, self.units[i].pos, false, blows);
                }
            }
            _ => {}
        }
    }
    pub(super) fn tick_zombie(&mut self, r: &Rules, m: &mut FieldMark, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let i = m.by as usize;
        let n = m.target as usize;
        match m.kind {
            Bomb => self.detonate(r, m, blows),
            Drone => self.drone(r, m),
            Stage => self.stage_tick(r, m, blows, ev),
            Portal => self.traverse(r, m),
            Thread => {
                let (source, victim) = (&self.units[i], &self.units[n]);
                if !alive(source) || !alive(victim) || source.silenced() || victim.unstoppable() || victim.in_ult {
                    m.left = 0;
                } else {
                    m.pos = source.pos;
                    m.aim = victim.pos;
                }
            }
            Remains => {
                if !alive(&self.units[i]) {
                    m.left = 0;
                } else {
                    m.aim = self.units[i].pos;
                }
            }
            Stitch if m.power > 0 => {
                if !alive(&self.units[n]) {
                    m.left = 0;
                } else {
                    m.pos = self.units[n].pos;
                    m.aim = m.pos;
                }
            }
            _ => {}
        }
    }
}
