//! One player at the board: hands, previews and the match put together. The client keeps one of these.
//!
//! Per frame: `begin`, then `feed` for each input event, carry out the returned commands, then `end`.
//! In a fight also `feed(In::Step)` and hand `input()` to the rules.

use crate::desk::{Bars, Desk, board, to_cmd, to_toys};
use crate::foresight::{Foresight, Trial};
use crate::hands::Hands;
use crate::types::*;
use sim::battle::Input;
use sim::board::Side;
use sim::data::Rules;
use sim::game::{Cmd, Match, Phase as Stage};

pub struct Seat {
    pub me: Side,
    pub hands: Hands,
    pub foresight: Foresight,
    pub paused: bool,
    pub bars: Bars,
    /// Where the thing in the hand may go.
    pub places: Vec<Spot>,
    looked_at: Option<(u8, Stage)>,
    stale: bool,
    input: Input,
}

impl Seat {
    pub fn new(me: Side, threads: usize) -> Seat {
        Seat {
            me, hands: Hands::default(), foresight: Foresight::new(threads), paused: false, bars: Bars::default(), places: vec![], looked_at: None, stale: true,
            input: Input::default(),
        }
    }

    /// Takes in finished previews and notices a new night.
    pub fn begin(&mut self, r: &Rules, m: &Match) {
        if self.looked_at != Some((m.night, m.phase)) {
            self.looked_at = Some((m.night, m.phase));
            self.stale = true;
            self.input = Input::default();
        }
        if m.phase == Stage::Plan && (std::mem::take(&mut self.stale) || self.foresight.pacts_changed(m)) {
            self.foresight.renew(r, m, self.me);
        }
        self.foresight.collect();
    }

    pub fn feed(&mut self, now: Ms, e: In, r: &Rules, m: &Match) -> Vec<Out> {
        let mut desk = Desk::new(r, m, self.me, &self.foresight, self.paused);
        desk.bars = self.bars;
        let out = self.hands.update(now, e, &desk);
        let mut ask: Vec<Trial> = vec![];
        for o in &out {
            // Whatever changes hand or board voids the previews, including a new offer.
            if let Out::Do(c) = o && !matches!(c, Command::Ready | Command::Unready) && (to_cmd(m, self.me, c).is_some() || !to_toys(m, self.me, c).is_empty()) {
                self.stale = true;
            }
            match *o {
                Out::Show(Effect::Recompute) => self.stale = true,
                Out::Show(Effect::Pickup(held)) => {
                    self.places = desk.places(held);
                    ask = self.places.iter().map(|s| Some((held, *s))).collect();
                }
                Out::Do(Command::Light(g)) => self.input.mouse = Some(board(g)),
                _ => {}
            }
        }
        // The place under the pointer jumps the queue.
        ask.extend(self.hands.trial().map(Some));
        if !ask.is_empty() && !self.stale {
            self.foresight.ask(ask);
        }
        out
    }

    /// The match was put back to an earlier moment.
    pub fn rewound(&mut self) {
        self.looked_at = None;
    }

    /// The planning command for the rules, if this is one.
    pub fn cmd(&self, m: &Match, c: &Command) -> Option<Cmd> {
        to_cmd(m, self.me, c)
    }

    /// Closes the frame: whatever follows from the commands just carried out becomes visible now.
    pub fn end(&mut self, now: Ms, r: &Rules, m: &Match) -> Vec<Out> {
        self.begin(r, m);
        self.feed(now, In::Tick, r, m)
    }

    /// What this player does in the next simulation step: he points, in an ultimate as well, and nothing else.
    pub fn input(&self) -> Input {
        self.input
    }
}
