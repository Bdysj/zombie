//! New ordinary attacks use the same wind-up, projectile sweep and contact pipeline as older cards.
use super::*;

impl Battle {
    pub(in crate::battle) fn talent_attack(
        &mut self,
        r: &Rules,
        i: usize,
        t: usize,
        blows: &mut Vec<Blow>,
        ev: &mut Vec<Event>,
    ) {
        let u = &self.units[i];
        let target = self.units[t].pos;
        let way = target.sub(u.pos);
        match u.kind {
            Kind::HiveTree => self.workers(r, i, t, false),
            Kind::BlastEngineer => {
                let p = spec::BlastEngineer::read(r);
                self.lob(
                    super::super::Lob {
                        id: 0,
                        by: i as u16,
                        side: u.side,
                        from: u.pos,
                        to: target,
                        left: r.lob_time,
                        damage: 0,
                        radius: mc(p.radius),
                        make: Make::Plain,
                        hops: 0,
                    },
                    ev,
                );
            }
            Kind::SnareVine => {
                self.impact(i, t, u.atk, Cause::Melee, blows);
                for n in self.rivals(i, u.pos, mc(r.unit(u.kind).range)) {
                    if n != t && sweep(u.pos, way, self.units[n].pos, mc(400)).is_some() {
                        self.impact(i, n, u.atk / 2, Cause::Melee, blows);
                    }
                }
                self.field.add(FieldMark::at(Tether, i, u.pos, mc(300), 9).to(t, target));
            }
            Kind::DirgeBard => {
                let dir = way.with_len(1000);
                for n in self.rivals(i, u.pos, mc(r.unit(u.kind).range + 400)) {
                    let delta = self.units[n].pos.sub(u.pos);
                    if n == t || delta.dot(dir) >= i64::from(delta.len()) * 680 {
                        self.impact(i, n, u.atk, Cause::Melee, blows);
                    }
                }
                self.field
                    .add(FieldMark::at(Beat, i, u.pos, mc(r.unit(u.kind).range), 9).to(t, target));
            }
            _ => {
                let speed = if u.kind == Kind::VoidCap {
                    spec::VoidCap::read(r).speed
                } else {
                    r.shot_speed
                };
                let vel = way.with_len(speed);
                let left = (mc(r.unit(u.kind).range + 1400) / speed.max(1)).max(1);
                let mut shot = Shot {
                    id: self.next_shot,
                    by: i as u16,
                    side: u.side,
                    pos: u.pos,
                    vel,
                    left,
                    damage: u.atk,
                    width: 0,
                    pierce: false,
                    hit: vec![],
                    make: Make::Plain,
                    burst: 0,
                    wait: 0,
                };
                if u.kind == Kind::VoidCap {
                    shot.width = mc(160);
                }
                ev.push(Event::ShotFired {
                    shot: shot.id,
                    by: shot.by,
                    at: shot.pos,
                    vel,
                });
                self.shots.push(shot);
                self.next_shot += 1;
            }
        }
    }
    pub(in crate::battle) fn talent_contact(
        &mut self,
        r: &Rules,
        i: usize,
        n: usize,
        cause: Cause,
        extra: &mut Vec<Blow>,
        ev: &mut Vec<Event>,
    ) {
        if cause != Cause::Shot || !alive(&self.units[i]) || dummy(r, i) {
            return;
        }
        let at = self.units[n].pos;
        match self.units[i].kind {
            Kind::ChronoBloom => {
                let u = &mut self.units[n];
                if !u.in_ult && !u.unstoppable() {
                    let slow = spec::ChronoBloom::read(r).slow;
                    u.slow = if u.slow_t > 0 { u.slow.max(slow) } else { slow };
                    u.slow_t = u.slow_t.max(25);
                    ev.push(Event::Chilled {
                        unit: n as u16,
                        steps: 25,
                    });
                }
            }
            Kind::MirrorOrchid => {
                // Only a primary hit may refract. Secondary hits never re-enter the contact pipeline.
                let bonus = spec::MirrorOrchid::read(r).bounce;
                if let Some(t) = self.rivals(i, at, mc(2300)).into_iter().find(|&t| t != n) {
                    extra.push(Blow {
                        by: i as u16,
                        to: t as u16,
                        amount: pm(self.units[i].atk, bonus),
                        dir: self.units[t].pos.sub(at),
                        cause: Cause::Shot,
                    });
                    self.field
                        .add(FieldMark::at(Shard, i, at, mc(180), 9).to(t, self.units[t].pos));
                }
                let charge = &mut self.field.memory[i].charge;
                *charge = (*charge + 1).min(3);
                if *charge >= 3 && self.field.count(i, Mirror) == 0 {
                    self.field.memory[i].charge = 0;
                    let pos = self.units[i].pos.add(V2::mc(self.units[i].side.forward() * 640, 0));
                    self.field
                        .add(FieldMark::at(Mirror, i, inside(pos), mc(spec::MirrorOrchid::read(r).range), 60).power(1));
                }
            }
            Kind::StitchDoc => {
                self.wound(r, i, n, ev);
            }
            Kind::SwapMage => {
                self.field
                    .add(FieldMark::at(Card, i, at, mc(380), spec::SwapMage::read(r).mark).to(n, at));
            }
            Kind::PuppetMaster => {
                let mem = &mut self.field.memory[i];
                let target = Some(n as u16);
                mem.charge = if mem.last == target { mem.charge + 1 } else { 1 };
                mem.last = target;
                if mem.charge >= spec::PuppetMaster::read(r).stacks {
                    mem.charge = 0;
                    self.possess(r, i, n);
                }
            }
            _ => {}
        }
    }
    /// Resolve the first intercept *along* the segment. Never steal a hit already inside a closer body.
    /// Some(true) = reflected in place; Some(false) = destroyed; None = ordinary collision handling.
    pub(in crate::battle) fn intercept_field(
        &mut self,
        r: &Rules,
        s: &mut Shot,
        first: Option<i64>,
        chips: &mut Vec<Shot>,
        ev: &mut Vec<Event>,
    ) -> Option<bool> {
        if s.pierce || s.make == Make::Giant || self.field.marks.is_empty() {
            return None;
        }
        // A reflected non-piercing shot records its new owner in hit. It cannot bounce again.
        let reflected = s.hit.contains(&s.by);
        let (_, index) = self
            .field
            .marks
            .iter()
            .enumerate()
            .filter_map(|(idx, m)| {
                if !matches!(m.kind, GuardBee | Mirror) || m.left <= 0 || m.power <= 0 {
                    return None;
                }
                let i = m.by as usize;
                let owner = &self.units[i];
                if s.side == owner.side || !alive(owner) || r.rehearsal.get(i).is_some_and(|c| c.no_counter()) {
                    return None;
                }
                if m.kind == Mirror && (reflected || s.vel.x * owner.side.forward() >= 0) {
                    return None;
                }
                let along = sweep(s.pos, s.vel, m.pos, m.radius + s.width)?;
                if first.is_some_and(|t| along > t) {
                    return None;
                }
                Some((along, idx))
            })
            .min()?;
        let m = &mut self.field.marks[index];
        m.power -= 1;
        if m.power == 0 {
            m.left = 0;
        }
        let i = m.by as usize;
        let pos = m.pos;
        if m.kind == GuardBee {
            ev.push(Event::ShotGone {
                shot: s.id,
                at: pos,
                hit: None,
            });
            return Some(false);
        }
        let p = spec::MirrorOrchid::read(r);
        let owner = &self.units[i];
        let speed = s.vel.len().max(1);
        let source = self.units[s.by as usize].pos;
        let way = if source != pos {
            source.sub(pos)
        } else {
            V2::new(-s.vel.x, -s.vel.y)
        };
        let split = owner.star >= 4;
        s.vel = way.with_len(speed);
        s.side = owner.side;
        s.by = i as u16;
        s.pos = pos;
        s.hit.clear();
        s.hit.push(s.by);
        s.burst = 0;
        s.left = super::super::field_flight(speed);
        s.damage = pm(s.damage, p.share) / if split { 2 } else { 1 };
        ev.push(Event::Reflected {
            shot: s.id,
            unit: s.by,
            at: pos,
            vel: s.vel,
        });
        if split {
            let mut second = s.clone();
            let next = self
                .rivals(i, source, mc(3000))
                .into_iter()
                .map(|n| self.units[n].pos)
                .find(|&v| v != source && v != pos);
            let offset = next.unwrap_or_else(|| source.add(V2::mc(0, 250)));
            second.vel = offset.sub(pos).with_len(speed);
            // IDs are assigned in order by fly(), after the current sweep.
            ev.push(Event::ShotFired {
                shot: self.next_shot + chips.len() as u32,
                by: s.by,
                at: pos,
                vel: second.vel,
            });
            chips.push(second);
        }
        Some(true)
    }
}
