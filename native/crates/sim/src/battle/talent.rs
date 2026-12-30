//! Stateful abilities live in the official frame loop. No renderer, sockets or wall-clock time here.
//! All lifetimes are simulation steps; all distances use the same fixed point grid as projectiles.
use super::{Battle, Blow, Cause, Event, Make, Shot, Spawn, Unit, NONE};
use crate::board::{HEIGHT, WIDTH};
use crate::fx::{mc, pm, sweep, CELL, V2};
use crate::tactics::talents as spec;
use crate::{codec_enum, codec_struct, Kind, Rules};

mod flight;
mod garden;
mod horde;
#[cfg(test)]
mod tests;

/// A renderer consumes a read-only view. FieldMark is also part of Battle::save/hash.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum FieldFx {
    Clock,
    Trap,
    Tether,
    Bee,
    GuardBee,
    Queen,
    Mirror,
    Orb,
    Vortex,
    Remains,
    Stitch,
    Portal,
    Thread,
    Bomb,
    Drone,
    Beat,
    Stage,
    Shard,
    Needle,
    Card,
    Burst,
}
codec_enum!(FieldFx {
    Clock,
    Trap,
    Tether,
    Bee,
    GuardBee,
    Queen,
    Mirror,
    Orb,
    Vortex,
    Remains,
    Stitch,
    Portal,
    Thread,
    Bomb,
    Drone,
    Beat,
    Stage,
    Shard,
    Needle,
    Card,
    Burst
});
use FieldFx::*;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FieldMark {
    pub kind: FieldFx,
    pub by: u16,
    pub target: u16,
    pub pos: V2,
    pub aim: V2,
    pub radius: i32,
    pub left: i32,
    pub power: i32,
    // Optional second endpoint; phase is local to an effect (e.g. returning worker).
    peer: u16,
    phase: i32,
}
codec_struct!(FieldMark {
    kind,
    by,
    target,
    pos,
    aim,
    radius,
    left,
    power,
    peer,
    phase
});
impl FieldMark {
    fn at(kind: FieldFx, by: usize, pos: V2, radius: i32, left: i32) -> Self {
        Self {
            kind,
            by: by as u16,
            target: NONE,
            pos,
            aim: pos,
            radius,
            left,
            power: 0,
            peer: NONE,
            phase: 0,
        }
    }
    fn to(mut self, n: usize, at: V2) -> Self {
        self.target = n as u16;
        self.aim = at;
        self
    }
    fn power(mut self, amount: i32) -> Self {
        self.power = amount;
        self
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
struct Memory {
    // Energy for VoidCap; consecutive hits for PuppetMaster; issued bee slots for HiveTree.
    charge: i32,
    last: Option<u16>,
    beat: i32,
    harvested: bool,
}
codec_struct!(Memory {
    charge,
    last,
    beat,
    harvested
});

#[derive(Clone, Debug, PartialEq, Eq)]
struct Snapshot {
    tick: i32,
    hp: Vec<i32>,
}
codec_struct!(Snapshot { tick, hp });

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(super) struct Field {
    marks: Vec<FieldMark>,
    memory: Vec<Memory>,
    past: Vec<Snapshot>,
}
codec_struct!(Field { marks, memory, past });

impl Field {
    pub(super) fn new(units: &[Unit]) -> Self {
        if units.iter().any(|u| u.kind.talented()) {
            Self {
                memory: vec![Memory::default(); units.len()],
                ..Self::default()
            }
        } else {
            Self::default()
        }
    }
    pub(super) fn joined(&mut self, n: usize, kind: Kind) {
        if kind.talented() || !self.memory.is_empty() {
            self.memory.resize(n, Memory::default());
        }
    }
    // Debiting earlier snapshots prevents an HP sacrifice being returned by a time rewind.
    pub(super) fn debit(&mut self, n: usize, amount: i32) {
        for frame in &mut self.past {
            if let Some(hp) = frame.hp.get_mut(n) {
                *hp = hp.saturating_sub(amount).max(0);
            }
        }
    }
    pub(super) fn cleanse(&mut self, n: usize) {
        for m in &mut self.marks {
            if matches!(m.kind, Thread | Tether | Portal) && (m.target as usize == n || m.peer as usize == n) {
                m.left = 0;
            }
        }
    }
    pub(super) fn interrupt(&mut self, n: usize) {
        for m in &mut self.marks {
            if m.by as usize == n && matches!(m.kind, Thread | Portal) {
                m.left = 0;
            }
        }
    }
    // Owners and endpoints must survive a save/load boundary.
    pub(super) fn valid(&self, units: &[Unit]) -> bool {
        if self.memory.is_empty() {
            return self.past.is_empty() && self.marks.is_empty() && !units.iter().any(|u| u.kind.talented());
        }
        let present = |id: u16| usize::from(id) < units.len();
        self.memory.len() == units.len()
            && self.marks.len() <= 1024
            && self.past.len() <= 181
            && self.past.iter().all(|s| s.hp.len() <= units.len())
            && self.marks.iter().all(|m| {
                present(m.by)
                    && (m.peer == NONE || present(m.peer))
                    && (m.target == NONE || present(m.target))
                    && (!matches!(m.kind, Bee | GuardBee | Portal | Thread | Stitch | Card | Tether) || present(m.target))
            })
    }
    fn add(&mut self, m: FieldMark) {
        // The longest attack stream is bounded by its lifetime as well as this global cap.
        if self.marks.len() < 1024 && m.left > 0 {
            self.marks.push(m);
        }
    }
    fn count(&self, i: usize, k: FieldFx) -> usize {
        self.marks
            .iter()
            .filter(|m| m.by as usize == i && m.kind == k && m.left > 0)
            .count()
    }
}

fn alive(u: &Unit) -> bool {
    u.up() && u.hp > 0
}
fn inside(p: V2) -> V2 {
    V2::new(p.x.clamp(0, WIDTH), p.y.clamp(0, HEIGHT))
}
fn dummy(r: &Rules, i: usize) -> bool {
    r.rehearsal.get(i).is_some_and(|c| c.dummy())
}
fn movable(r: &Rules, i: usize, u: &Unit) -> bool {
    alive(u)
        && !u.unstoppable()
        && !u.in_ult
        && !u.buried()
        && u.held_by == NONE
        && !u.rooted()
        && !r.rehearsal.get(i).is_some_and(|c| c.no_push)
}

impl Battle {
    pub fn marks(&self) -> impl Iterator<Item = FieldMark> + '_ {
        self.field
            .marks
            .iter()
            .copied()
            .filter(|m| m.left > 0)
            .chain(self.shots.iter().filter_map(|s| {
                let by = s.by as usize;
                let kind = match self.units.get(by)?.kind {
                    Kind::ChronoBloom | Kind::MirrorOrchid => Shard,
                    Kind::StitchDoc => Needle,
                    Kind::SwapMage => Card,
                    Kind::VoidCap => Orb,
                    Kind::PuppetMaster => Thread,
                    _ => return None,
                };
                Some(FieldMark {
                    aim: s.pos.add(s.vel),
                    ..FieldMark::at(kind, by, s.pos, mc(125), s.left)
                })
            }))
    }
    fn rivals(&self, i: usize, here: V2, radius: i32) -> Vec<usize> {
        let mut hit: Vec<_> = self
            .foes(self.units[i].side)
            .filter(|(_, u)| alive(u) && u.pos.within(here, radius))
            .map(|(n, _)| n)
            .collect();
        hit.sort_unstable_by_key(|&n| (self.units[n].pos.dist2(here), n));
        hit
    }
    fn allies(&self, i: usize, here: V2, radius: i32) -> Vec<usize> {
        let mut hit: Vec<_> = self
            .friends(self.units[i].side)
            .filter(|(_, u)| alive(u) && u.pos.within(here, radius))
            .map(|(n, _)| n)
            .collect();
        hit.sort_unstable_by_key(|&n| (self.units[n].pos.dist2(here), n));
        hit
    }
    fn impact(&self, i: usize, t: usize, amount: i32, cause: Cause, blows: &mut Vec<Blow>) {
        if amount > 0 {
            blows.push(Blow {
                by: i as u16,
                to: t as u16,
                amount,
                dir: self.units[t].pos.sub(self.units[i].pos),
                cause,
            });
        }
    }
    fn wave(&mut self, i: usize, at: V2, radius: i32, amount: i32, cause: Cause, blows: &mut Vec<Blow>) {
        for n in self.rivals(i, at, radius) {
            self.impact(i, n, amount, cause, blows);
        }
        self.field.add(FieldMark::at(Burst, i, at, radius, 11).power(amount));
    }
    fn strengthened(&self, r: &Rules, i: usize) -> i32 {
        let u = &self.units[i];
        pm(u.atk, r.skill_power[u.kind as usize])
    }
    fn relocate(&mut self, n: usize, p: V2) {
        let u = &mut self.units[n];
        u.pos = inside(p);
        u.lane = super::target::row_of(u.pos);
    }
    /// Resource and formation requirements shared by the real caster and the workbench.
    /// Aim/cooldown/energy checks are handled by cast(); the UI must never mint a missing resource.
    pub fn talent_requirement(&self, r: &Rules, i: usize) -> Option<&'static str> {
        let u = self.units.get(i)?;
        match u.kind {
            Kind::ChronoBloom if self.rewind_target(r, i).is_none() => {
                Some("让范围内的存活队友先受到伤害，再回溯最近的生命快照")
            }
            Kind::StitchDoc if self.field.count(i, Remains) == 0 => {
                Some("需要范围内我方正式僵尸退场留下残骸，召唤物和反复复活不计")
            }
            Kind::BlastEngineer if self.field.count(i, Bomb) == 0 => Some("先等待普攻投出的黏性炸药落地，再提前引爆"),
            Kind::SwapMage => {
                let range = mc(spec::SwapMage::read(r).radius);
                let ally = self
                    .friends(u.side)
                    .any(|(n, f)| n != i && movable(r, n, f) && f.pos.within(u.pos, range));
                let marked = u.star >= 4
                    && self.field.marks.iter().any(|m| {
                        let n = m.target as usize;
                        m.kind == Card
                            && m.left > 0
                            && m.by as usize == i
                            && self.units.get(n).is_some_and(|f| {
                                f.kind != Kind::PotatoMine && movable(r, n, f) && f.pos.within(u.pos, range)
                            })
                    });
                (!ally && !marked).then_some("需要可移动队友；四星起也可先用扑克牌标记敌军")
            }
            _ => None,
        }
    }
    pub(super) fn talent_aim(&self, r: &Rules, i: usize, preferred: Option<usize>) -> Option<V2> {
        if self.talent_requirement(r, i).is_some() {
            return None;
        }
        let u = &self.units[i];
        let range = mc(r.unit(u.kind).range.max(1600));
        match u.kind {
            Kind::ChronoBloom => self.rewind_target(r, i).map(|n| self.units[n].pos),
            Kind::HiveTree | Kind::MirrorOrchid | Kind::StitchDoc | Kind::SwapMage | Kind::BlastEngineer => Some(u.pos),
            _ => self
                .taunter(i)
                .or_else(|| r.rehearsal.get(i).and_then(|c| c.target))
                .or(preferred)
                .and_then(|n| self.units.get(n))
                .filter(|v| v.side != u.side && alive(v) && v.pos.within(u.pos, range))
                .map(|v| v.pos)
                .or_else(|| self.nearest(i, range, false).map(|n| self.units[n].pos)),
        }
    }
    pub(super) fn talent_spell(
        &mut self,
        r: &Rules,
        i: usize,
        at: V2,
        ultimate: bool,
        blows: &mut Vec<Blow>,
        ev: &mut Vec<Event>,
    ) {
        if dummy(r, i) {
            return;
        }
        let at = inside(at);
        if self.units[i].kind.side() == crate::Side::Plants {
            self.plant_spell(r, i, at, ultimate, blows, ev);
        } else {
            self.zombie_spell(r, i, at, ultimate, blows, ev);
        }
    }
    pub(super) fn talent_ultimate(
        &mut self,
        r: &Rules,
        i: usize,
        t: i32,
        aim: Option<V2>,
        blows: &mut Vec<Blow>,
        ev: &mut Vec<Event>,
    ) {
        let pos = self.units[i].pos;
        let at = aim
            .or_else(|| self.nearest(i, 20 * CELL, false).map(|n| self.units[n].pos))
            .unwrap_or(pos);
        if pos != at {
            self.units[i].face = at.sub(pos).with_len(1000);
        }
        // The first contact is global frame 30 (24 entrance + 6); the summoned devices then act on their own.
        if t == 6 {
            self.talent_spell(r, i, at, true, blows, ev);
        }
    }
    /// Tick existing entities once. Children emitted during a tick start on the following frame.
    pub(super) fn tick_talents(&mut self, r: &Rules, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        if self.field.memory.is_empty() {
            return;
        }
        self.record_history(r);
        for i in 0..self.units.len() {
            let u = &self.units[i];
            if !alive(u) || dummy(r, i) {
                continue;
            }
            match u.kind {
                Kind::SnareVine if u.free() && !u.silenced() => self.sow(r, i),
                Kind::DirgeBard if u.free() && !u.silenced() => self.rhythm(r, i),
                _ => {}
            }
        }
        // The original list stays readable for counts, shields, links and chained bomb detonation.
        let initial = self.field.marks.len();
        for index in 0..initial {
            let mut m = self.field.marks[index];
            if m.left <= 0 {
                continue;
            }
            let i = m.by as usize;
            if dummy(r, i) {
                self.field.marks[index].left = 0;
                continue;
            }
            match m.kind {
                Trap | Tether | Bee | GuardBee | Queen | Vortex | Mirror => self.tick_plant(r, &mut m, blows, ev),
                Card => {
                    if let Some(u) = self.units.get(m.target as usize).filter(|u| alive(u)) {
                        m.pos = u.pos;
                        m.aim = u.pos;
                    } else {
                        m.left = 0;
                    }
                }
                Portal | Thread | Drone | Bomb | Stage | Remains | Stitch => self.tick_zombie(r, &mut m, blows, ev),
                _ => {}
            }
            m.left -= 1;
            self.field.marks[index] = m;
        }
        self.field.marks.retain(|m| m.left > 0);
    }
}
