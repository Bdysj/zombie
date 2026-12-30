//! Why a night went the way it did: one sentence that points at one place. Built from events only.
use sim::battle::Event;
use sim::board::{Cell, Side};
use sim::data::{Class, Rules};
use sim::fx::TPS;
use sim::game::Match;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ink { Plain, Foe, Mine }

#[derive(Clone, Debug, PartialEq, Default)]
pub struct Line {
    pub parts: Vec<(Ink, String)>,
    /// My cells that light up with it.
    pub cells: Vec<Cell>,
}

impl Line {
    pub fn text(&self) -> String {
        self.parts.iter().map(|p| p.1.as_str()).collect()
    }
}

#[derive(Clone, Debug)]
pub struct Night {
    pub night: u8,
    /// Night score for me.
    pub score: i32,
    pub line: Line,
    /// The one of mine that did most.
    pub best: Option<(String, Cell)>,
}

#[derive(Clone, Debug)]
pub struct Teller {
    me: Side,
    /// Who fell, by whom, at which step.
    deaths: Vec<(u16, Option<u16>, i32)>,
    crossed: Vec<u8>,
    pub nights: Vec<Night>,
}

impl Teller {
    pub fn new(me: Side) -> Teller {
        Teller { me, deaths: vec![], crossed: vec![], nights: vec![] }
    }
    pub fn night_begins(&mut self) {
        self.deaths.clear();
        self.crossed.clear();
    }
    /// Back to before the fight of this night: it has not happened.
    pub fn rewind(&mut self, night: u8) {
        self.nights.retain(|n| n.night < night);
        self.night_begins();
    }
    pub fn see(&mut self, tick: i32, e: &Event) {
        match *e {
            Event::Death { unit, by, .. } => self.deaths.push((unit, by, tick)),
            Event::LineCrossed { at, .. } => self.crossed.push(crate::desk::row_of(at)),
            _ => {}
        }
    }

    /// Call when the night ends, while the battle can still be read.
    pub fn night_ends(&mut self, r: &Rules, m: &Match, score_of_plants: i32) {
        let Some(b) = &m.battle else { return };
        let best = b.units.iter().filter(|u| u.side == self.me && u.dealt > 0).max_by_key(|u| u.dealt).map(|u| (u.kind.zh().to_string(), u.home));
        self.nights.push(Night { night: m.night, score: score_of_plants * self.me.forward(), line: self.why(r, m), best });
    }

    fn why(&self, r: &Rules, m: &Match) -> Line {
        let Some(b) = &m.battle else { return Line::default() };
        let unit = |n: u16| &b.units[n as usize];
        let name = |n: u16| unit(n).kind.zh().to_string();
        let plain = |s: String| (Ink::Plain, s);
        let secs = |t: i32| (t + TPS - 1) / TPS;
        let mut mine = self.deaths.iter().filter(|d| unit(d.0).side == self.me);
        let first = mine.clone().next();
        let ace = mine.find(|d| unit(d.0).ace);
        let ace_line = |&(who, by, t): &(u16, Option<u16>, i32)| {
            let mut parts = match by {
                Some(k) if r.unit(unit(k).kind).class == Class::Flank => vec![(Ink::Foe, name(k)), plain(format!("从第 {} 行绕后，", unit(k).lane))],
                Some(k) => vec![(Ink::Foe, name(k)), plain("盯上了 ".into())],
                None => vec![],
            };
            parts.extend([(Ink::Mine, name(who)), plain(format!(" {} 秒倒下", secs(t)))]);
            Line { parts, cells: vec![unit(who).home] }
        };
        if let Some(d) = ace.filter(|d| d.2 < 10 * TPS) {
            return ace_line(d);
        }
        if self.me == Side::Plants && !self.crossed.is_empty() {
            let mut rows = self.crossed.clone();
            rows.sort_unstable();
            rows.dedup();
            let list = if rows.len() > 3 { format!("{} 行", rows.len()) } else { format!("第 {} 行", rows.iter().map(|r| r.to_string()).collect::<Vec<_>>().join("、")) };
            let parts = vec![(Ink::Foe, list), plain(format!("没守住，闯进来 {} 个", self.crossed.len()))];
            return Line { parts, cells: rows.iter().flat_map(|r| [Cell::new(1, *r), Cell::new(2, *r)]).collect() };
        }
        if let Some(d) = ace {
            return ace_line(d);
        }
        let Some(d) = first else { return Line::default() };
        let u = unit(d.0);
        Line { parts: vec![(Ink::Foe, format!("第 {} 行", u.home.row)), plain("最先倒下：".into()), (Ink::Mine, name(d.0)), plain(format!(" {} 秒", secs(d.2)))], cells: vec![u.home] }
    }

    /// The night that decided the match, for the last screen.
    pub fn decisive(&self, won: bool) -> Option<Line> {
        let late_first = self.nights.iter().rev();
        let n = if won { late_first.max_by_key(|n| n.score) } else { late_first.min_by_key(|n| n.score) }?;
        let head = format!("第 {} 夜，", n.night);
        if won {
            let (who, cell) = n.best.clone()?;
            return Some(Line { parts: vec![(Ink::Mine, format!("{head}{who}")), (Ink::Plain, "打得最狠，从这里赢的".into())], cells: vec![cell] });
        }
        let mut l = n.line.clone();
        l.parts.insert(0, (Ink::Foe, head));
        l.parts.push((Ink::Plain, "，从这里输的".into()));
        Some(l)
    }
}
