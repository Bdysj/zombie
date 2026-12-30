//! What a fight and the end of a night put on the screen. Reads events of the simulation, changes nothing.
//! A night never says won, lost or drawn: those words belong to the whole match.

use crate::types::{Effect, Word};
use sim::battle::Event;
use sim::board::{Side, ROWS};

pub struct Night {
    me: Side,
    broken: [bool; ROWS as usize + 1],
    lost_by_line: i32,
}

/// Totals the rules hand over when the fight is done.
#[derive(Clone, Copy, Debug)]
pub struct Ending {
    /// Side that wiped the other one out.
    pub cleared: Option<Side>,
    pub lost_mine: i32,
    pub lost_foe: i32,
    /// Extra light for me tomorrow.
    pub bonus: i32,
    /// Crossing the line strikes a tower, so a night can be cleared and still cost more than it gave.
    pub line_strikes: bool,
}

impl Night {
    pub fn new(me: Side) -> Night {
        Night { me, broken: Default::default(), lost_by_line: 0 }
    }

    pub fn see(&mut self, e: &Event) -> Vec<Effect> {
        match *e {
            Event::LineCrossed { tower, damage, at, .. } => {
                let row = crate::desk::row_of(at);
                let mut out = vec![];
                if !std::mem::replace(&mut self.broken[row as usize], true) {
                    out.push(Effect::LedgeBreak(row));
                }
                if damage > 0 {
                    self.lost_by_line += damage;
                    out.push(Effect::ShardOnLand { tower, points: damage });
                    let (mine, foe) = if self.me == Side::Plants { (self.lost_by_line, 0) } else { (0, self.lost_by_line) };
                    out.push(Effect::Tally { mine, foe, cross: self.lost_by_line });
                }
                out
            }
            Event::Frenzied { unit } => vec![Effect::RageLook(unit)],
            Event::LightOut { side, steps } => vec![Effect::LightOut { side, whole_night: steps.is_none() }],
            _ => vec![],
        }
    }

    pub fn end(&self, e: Ending) -> Vec<Effect> {
        let mut out = vec![];
        if let Some(s) = e.cleared {
            out.push(Effect::Say(if s == self.me { Word::ClearedByMe } else { Word::ClearedByFoe }));
        }
        if e.line_strikes {
            out.push(if e.lost_mine == e.lost_foe { Effect::Say(Word::Level) } else { Effect::Diff((e.lost_mine - e.lost_foe).abs()) });
        }
        if e.lost_mine > e.lost_foe {
            out.push(Effect::Sentence { line: e.line_strikes && e.cleared == Some(self.me) });
        }
        if e.bonus > 0 {
            out.push(Effect::Bonus(e.bonus));
        }
        out
    }
}
