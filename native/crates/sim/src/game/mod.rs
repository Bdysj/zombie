//! A whole match: nights of planning, reveal, fight and blows at the towers, until a main tower falls.

mod pacts;
mod player;
mod report;
pub mod toys;
#[cfg(test)]
mod tests;

pub use toys::{Cheat, Cheats, Horde, Toy};
pub use report::NightReport;
pub use player::{sell_value, Cmd, Deck, Deny, Fighter, Plan, Player, BENCH, DRAFT_LIMIT, OFFER_SIZE, REFRESH_COST};

use crate::battle::{Battle, Event, Input, Setup, Spawn};
use crate::board::{Cell, Side, Tower};
use crate::codec::{hash, Codec};
use crate::data::Rules;
use crate::fx::TPS;
use crate::{codec_enum, codec_struct};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Phase {
    Plan,
    Reveal,
    Fight,
    Settle,
    Over,
}
codec_enum!(Phase { Plan, Reveal, Fight, Settle, Over });

/// Planning time. Against the computer there is none.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Clock {
    Off,
    Standard,
    /// Everything twice as long.
    Relaxed,
}
codec_enum!(Clock { Off, Standard, Relaxed });

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Mode {
    pub clock: Clock,
    /// Two people. A bud then cannot be taken back, because the enemy reacts to it at once.
    pub online: bool,
}
codec_struct!(Mode { clock, online });

impl Mode {
    pub const COMPUTER: Mode = Mode { clock: Clock::Off, online: false };
    pub const ONLINE: Mode = Mode { clock: Clock::Standard, online: true };
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MatchEvent {
    NightBegins { night: u8 },
    /// A unit was sealed in its bud. The enemy sees it at once.
    Sealed { side: Side, cell: Cell },
    /// The sealing was undone (only against the computer).
    Unsealed { side: Side },
    /// This player had been ready and was called back because of the enemy's bud.
    CalledBack { side: Side },
    Revealed,
    Fight(Event),
    /// Points of a tower at the end of a night.
    TowerHit { side: Side, tower: Tower, from: i32, to: i32 },
    TowerBroken { side: Side, tower: Tower },
    Crystal { side: Side },
    BudTorn { side: Side, id: u32 },
    BudSafe { side: Side, id: u32 },
    Bloomed { side: Side, id: u32 },
    /// Night score of the plants; the zombies have the opposite.
    NightEnds { score: i32 },
    Over { winner: Option<Side> },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Match {
    pub night: u8,
    pub phase: Phase,
    /// Steps left in the reveal or the settling.
    pub left: i32,
    pub players: [Player; 2],
    /// Derive pact rolls from the initial seed and night, never the mutable card RNG.
    pact_seed: u64,
    pub battle: Option<Battle>,
    /// Night scores of the plants so far.
    pub scores: Vec<i32>,
    pub winner: Option<Side>,
    pub mode: Mode,
    /// Both seats see the same planning deadline, even after one is ready.
    pub time: [i32; 2],
    /// Retained for callers of the previous API; always zero.
    pub reserve: [i32; 2],
    /// Each side's layout as the enemy last saw it.
    pub seen: [Vec<Fighter>; 2],
    /// Crowds that come when the next fight starts.
    pub hordes: Vec<Horde>,
    pub cheats: Cheats,
    /// The toy box was used: no lamps, no records.
    pub toyed: bool,
}
codec_struct!(Match { night, phase, left, players, pact_seed, battle, scores, winner, mode, time, reserve, seen, hordes, cheats, toyed });

impl Match {
    /// `decks[0]` is the plants'. The two sides draw from separate random streams, so neither depends on the
    /// other's choices.
    pub fn new(r: &Rules, seed: u64, decks: [Deck; 2], mode: Mode, ev: &mut Vec<MatchEvent>) -> Match {
        let [p, z] = decks;
        let mut m = Match {
            night: 0,
            phase: Phase::Plan,
            left: 0,
            players: [Player::new(Side::Plants, p, seed.wrapping_mul(2), mode.online), Player::new(Side::Zombies, z, seed.wrapping_mul(2).wrapping_add(1), mode.online)],
            pact_seed: seed,
            battle: None,
            scores: Vec::new(),
            winner: None,
            mode,
            time: [0; 2],
            reserve: [0; 2],
            seen: [Vec::new(), Vec::new()],
            hordes: Vec::new(),
            cheats: Cheats::default(),
            toyed: false,
        };
        m.begin_night(r, ev);
        m
    }

    fn stretch(clock: Clock) -> i32 {
        if clock == Clock::Relaxed { 2 } else { 1 }
    }

    fn begin_night(&mut self, r: &Rules, ev: &mut Vec<MatchEvent>) {
        self.night += 1;
        self.phase = Phase::Plan;
        ev.push(MatchEvent::NightBegins { night: self.night });
        for p in &mut self.players {
            for u in p.units.iter_mut().filter(|u| u.bud) {
                (u.bud, u.fifth, u.star) = (false, false, 5);
                ev.push(MatchEvent::Bloomed { side: p.side, id: u.id });
            }
            p.dawn_of_night(r, self.night);
        }
        self.offer_pacts(r);
        self.show_all();
        let signing = self.players.iter().any(|p| !p.pact_offers.is_empty());
        let seconds = if signing { 40 } else { 30 };
        self.time = [seconds * TPS * Match::stretch(self.mode.clock); 2];
    }

    /// A planning command of one side.
    pub fn command(&mut self, r: &Rules, side: Side, cmd: Cmd, ev: &mut Vec<MatchEvent>) -> Result<(), Deny> {
        if self.phase != Phase::Plan {
            return Err(Deny::NotNow);
        }
        // Going to the bench does not break a seal.
        let bud = |m: &Match| { let p = &m.players[side.i()]; p.units.iter().chain(&p.bench).any(|u| u.bud) };
        let had = bud(self);
        let sealed = self.players[side.i()].apply(r, cmd)?;
        if had && !bud(self) {
            ev.push(MatchEvent::Unsealed { side });
        }
        if let Some(cell) = sealed {
            ev.push(MatchEvent::Sealed { side, cell });
            let foe = side.foe();
            if std::mem::take(&mut self.players[foe.i()].ready) {
                ev.push(MatchEvent::CalledBack { side: foe });
            }
        }
        self.show_all();
        Ok(())
    }

    /// Whether a command is allowed, and the light it costs.
    pub fn check(&self, r: &Rules, side: Side, cmd: Cmd) -> Result<i32, Deny> {
        if self.phase != Phase::Plan { Err(Deny::NotNow) } else { self.players[side.i()].check(r, cmd) }
    }

    /// Advances 1/30 second. `input` is used during the fight.
    pub fn step(&mut self, r: &Rules, input: &[Input; 2], ev: &mut Vec<MatchEvent>) {
        match self.phase {
            Phase::Plan => {
                self.run_clock();
                if self.players.iter().all(|p| p.ready) {
                    for p in &mut self.players {
                        p.trim_hand(r.hand_limit);
                        p.past.clear();
                    }
                    self.seen = [self.players[0].units.clone(), self.players[1].units.clone()];
                    (self.phase, self.left) = (Phase::Reveal, r.reveal);
                    ev.push(MatchEvent::Revealed);
                }
            }
            Phase::Reveal => {
                self.left -= 1;
                if self.left <= 0 {
                    let mut battle = Battle::new(r, &self.setup());
                    battle.bind_pacts(r, self.pact_picks());
                    self.battle = Some(battle);
                    self.phase = Phase::Fight;
                    self.lend();
                    for h in std::mem::take(&mut self.hordes) {
                        self.pour(r, h, ev);
                    }
                }
            }
            Phase::Fight => {
                let Some(b) = &mut self.battle else { return };
                let mut fight = Vec::new();
                b.step(r, input, &mut fight);
                let over = b.over;
                ev.extend(fight.into_iter().map(MatchEvent::Fight));
                if over {
                    self.settle(r, ev);
                }
            }
            Phase::Settle => {
                self.left -= 1;
                if self.left <= 0 {
                    self.after_night(r, ev);
                }
            }
            Phase::Over => {}
        }
    }

    fn run_clock(&mut self) {
        if self.mode.clock == Clock::Off {
            return;
        }
        let remaining = self.time[0].min(self.time[1]).saturating_sub(1).max(0);
        self.time = [remaining; 2];
        if remaining == 0 {
            for p in &mut self.players {
                if !p.ready { p.timed_out(); }
            }
        }
    }

    /// Only confirmed pacts are public; never pass pending offers to a preview.
    pub fn pact_picks(&self) -> [Vec<u8>; 2] {
        self.players.each_ref().map(|p| p.pacts.clone())
    }

    /// Starting point of tonight's fight. `battle::Unit::who` names the fighter; do not count positions, because
    /// guests may join.
    pub fn setup(&self) -> Setup {
        let units = [&self.players[0].units, &self.players[1].units];
        self.setup_of(units)
    }

    /// What `side` may know while planning: its own layout and the enemy's as last seen, for `preview`.
    pub fn setup_seen_by(&self, side: Side) -> Setup {
        let mut units = [&self.seen[0], &self.seen[1]];
        units[side.i()] = &self.players[side.i()].units;
        self.setup_of(units)
    }

    fn setup_of(&self, units: [&Vec<Fighter>; 2]) -> Setup {
        let spawn = |i: usize| {
            let ace = self.players[i].deck.ace;
            // Several of the ace's kind may stand there: the best of them carries the light.
            let best = units[i].iter().filter(|u| u.kind == ace).max_by_key(|u| (u.star, u.bud, std::cmp::Reverse(u.id))).map(|u| u.id);
            units[i].iter().map(move |u| Spawn { kind: u.kind, star: u.star, ace: Some(u.id) == best, cell: u.cell, bud: u.bud.then_some(u.torn), who: Some(u.id) })
        };
        let whole = |i: usize| self.players[i].towers[..2].iter().filter(|t| **t > 0).count() as u8;
        let gone = |i: usize| [self.players[i].towers[0] <= 0, self.players[i].towers[1] <= 0];
        Setup { night: self.night, units: spawn(0).chain(spawn(1)).collect(), side_towers: [whole(0), whole(1)], plant_towers_broken: gone(0), zombie_towers_broken: gone(1) }
    }

    fn settle(&mut self, r: &Rules, ev: &mut Vec<MatchEvent>) {
        let Some(b) = &self.battle else { return };
        let before = [self.players[0].towers, self.players[1].towers];
        let mut loss = b.tower_loss(&before);
        // The longer the match, the heavier the blow.
        let heavy = 1000 + r.deep_step * (self.night as i32 + 1 - r.deep_night as i32).max(0);
        for (l, b) in loss.iter_mut().zip(&before) {
            l.iter_mut().zip(b).for_each(|(l, b)| *l = crate::fx::pm(*l, heavy).min(*b));
        }
        let score = loss[1].iter().sum::<i32>() - loss[0].iter().sum::<i32>();
        let mut torn = [0; 2];
        for (i, p) in self.players.iter_mut().enumerate() {
            for u in p.units.iter_mut().filter(|u| u.bud) {
                // Alive at the end, or held long enough before it fell.
                if b.units.iter().any(|x| x.side == p.side && x.who == Some(u.id) && (x.alive() || x.bud_safe)) {
                    ev.push(MatchEvent::BudSafe { side: p.side, id: u.id });
                } else {
                    // What it has held is not lost: it goes on from there tomorrow, without cards or light.
                    let left = b.units.iter().find(|x| x.side == p.side && x.who == Some(u.id)).map_or(r.bud_time[0], |x| x.bud_left);
                    u.bud = false;
                    u.torn = u.torn.max(((r.bud_time[0] - left) / crate::TPS as i32).clamp(0, 250) as u8);
                    torn[1 - i] += r.torn_light;
                    ev.push(MatchEvent::BudTorn { side: p.side, id: u.id });
                }
            }
            for t in [Tower::Upper, Tower::Lower, Tower::Main] {
                let k = t as usize;
                if loss[i][k] == 0 {
                    continue;
                }
                p.towers[k] -= loss[i][k];
                ev.push(MatchEvent::TowerHit { side: p.side, tower: t, from: before[i][k], to: p.towers[k] });
                if p.towers[k] == 0 {
                    ev.push(MatchEvent::TowerBroken { side: p.side, tower: t });
                    if t != Tower::Main {
                        p.crystals += r.tower_crystals;
                        ev.push(MatchEvent::Crystal { side: p.side });
                    }
                }
            }
            match (score * p.side.forward()).signum() {
                -1 => p.behind = p.behind.saturating_add(1),
                1 => p.behind = 0,
                _ => {}
            }
        }
        for (p, n) in self.players.iter_mut().zip(torn) {
            p.bonus = p.bonus.saturating_add(n);
        }
        self.scores.push(score);
        ev.push(MatchEvent::NightEnds { score });
        (self.phase, self.left) = (Phase::Settle, 2 * TPS);
    }

    fn after_night(&mut self, r: &Rules, ev: &mut Vec<MatchEvent>) {
        let main = [self.players[0].towers[2], self.players[1].towers[2]];
        let last = self.scores.last().copied().unwrap_or(0);
        let lead = match [main[0] <= 0, main[1] <= 0] {
            [true, true] => last,
            [true, false] => -1,
            [false, true] => 1,
            _ if self.night < r.last_night => return self.begin_night(r, ev),
            _ => {
                // Out of nights: main towers, side towers, then night by night backwards.
                let sides = |i: usize| self.players[i].towers[0] + self.players[i].towers[1];
                let by_night = self.scores.iter().rev().copied().find(|s| *s != 0).unwrap_or(0);
                [main[0] - main[1], sides(0) - sides(1), by_night].into_iter().find(|d| *d != 0).unwrap_or(0)
            }
        };
        self.winner = match lead.signum() {
            1 => Some(Side::Plants),
            -1 => Some(Side::Zombies),
            _ => None,
        };
        self.phase = Phase::Over;
        ev.push(MatchEvent::Over { winner: self.winner });
    }

    pub fn save(&self) -> Vec<u8> {
        let mut out = Vec::new();
        self.enc(&mut out);
        out
    }
    pub fn load(mut bytes: &[u8]) -> Option<Match> {
        let m = Match::dec(&mut bytes)?;
        (bytes.is_empty() && m.players.iter().all(|p| p.valid_pacts() && p.valid_mark())).then_some(m)
    }
    pub fn hash(&self) -> u64 {
        hash(&self.save())
    }
}
