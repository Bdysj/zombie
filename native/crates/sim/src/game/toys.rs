//! The toy box: put anything anywhere, at any time. A match in which it was used is marked.

use super::{Deny, Fighter, Match, MatchEvent, Phase};
use crate::battle::{Boon, Spawn};
use crate::board::{row_y, Cell, Side, COLS, ROWS, WIDTH};
use crate::codec_struct;
use crate::data::{Kind, Rules};
use crate::fx::{mc, V2};

/// Most units a side may have on the field.
pub const CROWD: usize = 60;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cheat {
    /// Light never runs out.
    Light,
    /// Skills and ultimates are always ready.
    Ready,
    /// Nobody loses hit points.
    Safe,
    /// The fifth card makes five stars at once.
    Bloom,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Toy {
    /// Planning: a unit that stays. Fight: joins at once, for this night only.
    Put { side: Side, kind: Kind, star: u8, cell: Cell },
    /// Planning, by `Fighter::id`.
    Take { side: Side, id: u32 },
    SetStar { side: Side, id: u32, star: u8 },
    /// Fight, by number in the fight; for this night only.
    TakeUnit { unit: u16 },
    SetStarUnit { unit: u16, star: u8 },
    Clear { side: Side },
    /// A crowd from the back edge, spread over the rows, for one night.
    Horde { side: Side, kind: Kind, star: u8, count: u16 },
    Switch { cheat: Cheat, side: Side, on: bool },
}

/// Switches per side.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Cheats {
    pub light: [bool; 2],
    pub ready: [bool; 2],
    pub safe: [bool; 2],
    pub bloom: [bool; 2],
}
codec_struct!(Cheats { light, ready, safe, bloom });

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Horde {
    pub side: Side,
    pub kind: Kind,
    pub star: u8,
    pub count: u16,
}
codec_struct!(Horde { side, kind, star, count });

fn valid_star(star: u8) -> Result<(), Deny> {
    if (1..=5).contains(&star) { Ok(()) } else { Err(Deny::BadStar) }
}

impl Match {
    pub fn toy(&mut self, r: &Rules, toy: Toy, ev: &mut Vec<MatchEvent>) -> Result<(), Deny> {
        if matches!(self.phase, Phase::Settle | Phase::Over) {
            return Err(Deny::NotNow);
        }
        let fighting = self.phase == Phase::Fight;
        match toy {
            Toy::Put { side, kind, star, cell } => {
                valid_star(star)?;
                if kind.side() != side || !cell.valid() {
                    return Err(Deny::BadCell);
                }
                let at = cell.center(side);
                if fighting {
                    self.room(side, 1)?;
                    let b = self.battle.as_ref().ok_or(Deny::NotNow)?;
                    if b.units.iter().any(|u| u.up() && u.pos.within(at, mc(700))) {
                        return Err(Deny::BadCell);
                    }
                    self.guest(r, Spawn { kind, star, ace: false, cell, bud: None, who: None }, at, ev);
                } else {
                    let p = &mut self.players[side.i()];
                    if p.at(cell).is_some() {
                        return Err(Deny::BadCell);
                    }
                    p.units.push(Fighter { id: p.next_id, kind, star, cell, spent: 0, fresh: true, bud: false, fifth: false, torn: 0, owed: false });
                    p.next_id += 1;
                    p.past.clear();
                }
            }
            Toy::Take { side, id } => {
                let n = self.planned(side, id)?;
                let p = &mut self.players[side.i()];
                p.units.remove(n);
                p.past.clear();
            }
            Toy::SetStar { side, id, star } => {
                valid_star(star)?;
                let n = self.planned(side, id)?;
                let p = &mut self.players[side.i()];
                (p.units[n].star, p.units[n].bud, p.units[n].fifth) = (star, false, false);
                p.past.clear();
            }
            Toy::TakeUnit { unit } => {
                let mut out = Vec::new();
                let b = self.battle.as_mut().filter(|_| fighting).ok_or(Deny::NotNow)?;
                b.units.get(unit as usize).filter(|u| u.alive()).ok_or(Deny::NoSuchUnit)?;
                b.remove(unit, &mut out);
                ev.extend(out.into_iter().map(MatchEvent::Fight));
            }
            Toy::SetStarUnit { unit, star } => {
                valid_star(star)?;
                let b = self.battle.as_mut().filter(|_| fighting).ok_or(Deny::NotNow)?;
                b.units.get(unit as usize).filter(|u| u.alive()).ok_or(Deny::NoSuchUnit)?;
                b.restar(r, unit, star);
            }
            Toy::Clear { side } => {
                if fighting {
                    let b = self.battle.as_mut().ok_or(Deny::NotNow)?;
                    let mut out = Vec::new();
                    let gone: Vec<u16> = (0..b.units.len() as u16).filter(|n| b.units[*n as usize].side == side && b.units[*n as usize].alive()).collect();
                    gone.into_iter().for_each(|n| b.remove(n, &mut out));
                    ev.extend(out.into_iter().map(MatchEvent::Fight));
                } else {
                    let p = &mut self.players[side.i()];
                    p.units.clear();
                    p.bench.clear();
                    p.past.clear();
                    self.hordes.retain(|h| h.side != side);
                }
            }
            Toy::Horde { side, kind, star, count } => {
                valid_star(star)?;
                if kind.side() != side || count == 0 {
                    return Err(Deny::BadCell);
                }
                self.room(side, count as usize)?;
                let h = Horde { side, kind, star, count };
                if fighting { self.pour(r, h, ev) } else { self.hordes.push(h) }
            }
            Toy::Switch { cheat, side, on } => {
                let slot = match cheat {
                    Cheat::Light => &mut self.cheats.light,
                    Cheat::Ready => &mut self.cheats.ready,
                    Cheat::Safe => &mut self.cheats.safe,
                    Cheat::Bloom => &mut self.cheats.bloom,
                };
                slot[side.i()] = on;
                self.lend();
            }
        }
        self.toyed = true;
        self.show_all();
        Ok(())
    }

    /// In a marked match nothing is hidden while planning: what a player puts on the other side can be seen at once.
    pub(super) fn show_all(&mut self) {
        if self.toyed && self.phase == Phase::Plan {
            self.seen = [self.players[0].units.clone(), self.players[1].units.clone()];
        }
    }

    /// Passes the switches on to the fight and to the players.
    pub(super) fn lend(&mut self) {
        for i in 0..2 {
            self.players[i].free_light = self.cheats.light[i];
            self.players[i].blooms = self.cheats.bloom[i];
            if let Some(b) = &mut self.battle {
                b.boons[i] = Boon { ready: self.cheats.ready[i], safe: self.cheats.safe[i] };
            }
        }
    }

    fn planned(&self, side: Side, id: u32) -> Result<usize, Deny> {
        if self.phase != Phase::Plan {
            return Err(Deny::NotNow);
        }
        self.players[side.i()].units.iter().position(|u| u.id == id).ok_or(Deny::NoSuchUnit)
    }

    fn room(&self, side: Side, more: usize) -> Result<(), Deny> {
        let now = match &self.battle {
            Some(b) if self.phase == Phase::Fight => b.units.iter().filter(|u| u.side == side && u.alive()).count(),
            _ => self.players[side.i()].units.len() + self.hordes.iter().filter(|h| h.side == side).map(|h| h.count as usize).sum::<usize>(),
        };
        if now + more > CROWD { Err(Deny::BoardFull) } else { Ok(()) }
    }

    fn guest(&mut self, r: &Rules, s: Spawn, at: V2, ev: &mut Vec<MatchEvent>) {
        let Some(b) = &mut self.battle else { return };
        let mut out = Vec::new();
        b.join(r, &s, at, &mut out);
        ev.extend(out.into_iter().map(MatchEvent::Fight));
    }

    /// Lines a crowd up behind the back edge: walkers outside it, plants on the free cells, back column first.
    pub(super) fn pour(&mut self, r: &Rules, h: Horde, ev: &mut Vec<MatchEvent>) {
        let spawn = |cell| Spawn { kind: h.kind, star: h.star, ace: false, cell, bud: None, who: None };
        let free = |m: &Match, at: V2| m.battle.as_ref().is_some_and(|b| b.units.iter().all(|u| !u.up() || !u.pos.within(at, mc(700))));
        let mut left = h.count;
        for line in 0..200 {
            for row in 1..=ROWS {
                if left == 0 {
                    return;
                }
                let (cell, at) = if h.side == Side::Zombies {
                    (Cell::new(COLS, row), V2::new(WIDTH + mc(400 + 850 * line), row_y(row)))
                } else if line < COLS as i32 {
                    let c = Cell::new(COLS - line as u8, row);
                    (c, c.center(h.side))
                } else {
                    return;
                };
                if free(self, at) {
                    self.guest(r, spawn(cell), at, ev);
                    left -= 1;
                }
            }
        }
    }
}
