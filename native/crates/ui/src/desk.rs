//! The `Table` of a real match: answers the hands from the rules and carries their commands over.

use crate::foresight::Foresight;
use crate::types::*;
use sim::battle::Unit;
use sim::board::{COLS, Cell, ROWS, Side};
use sim::data::{Kind, Rules};
use sim::fx::{CELL, V2};
use sim::game::{self, Cheat, Cmd, Deny, Match, Toy};

/// Enemy units are numbered from here on while planning. In a fight all numbers are those of the battle.
const FOE: u16 = 1000;
pub fn foe_id(id: u32) -> u16 {
    FOE + id as u16
}

/// Half the board in units of the rules: the middle of the field is the origin on the ground.
const HALF_X: i32 = COLS as i32 * CELL;
const HALF_Y: i32 = ROWS as i32 * CELL / 2;

/// Row of a point of the board, 1 is the far one.
pub fn row_of(v: V2) -> u8 {
    (v.y / CELL + 1).clamp(1, ROWS as i32) as u8
}

/// Middle of a row, metres towards the player.
pub fn row_z(row: u8) -> f32 {
    (row as f32 - (ROWS + 1) as f32 / 2.0) * CELL_M
}

/// Board position of the rules to metres on the ground.
pub fn metres(v: V2) -> Ground {
    let k = CELL_M / CELL as f32;
    [(v.x - HALF_X) as f32 * k, (v.y - HALF_Y) as f32 * k]
}

/// Metres on the ground to the position the rules expect, kept on the board.
pub fn board(g: Ground) -> V2 {
    let k = CELL as f32 / CELL_M;
    let on = |v: f32, half: i32| ((v * k) as i32 + half).clamp(0, 2 * half);
    V2::new(on(g[0], HALF_X), on(g[1], HALF_Y))
}

/// What lies on the ground here: a cell of either half, or the garden beside the board.
pub fn cell_at(g: Ground, me: Side) -> Hit {
    let (x, y) = (g[0] / CELL_M + COLS as f32, g[1] / CELL_M + ROWS as f32 / 2.0);
    if !(0.0..2.0 * COLS as f32).contains(&x) || !(0.0..ROWS as f32).contains(&y) {
        return Hit::Outside;
    }
    let (x, row) = (x as u8, y as u8 + 1);
    let (side, col) = if x < COLS { (Side::Plants, COLS - x) } else { (Side::Zombies, x - COLS + 1) };
    if side == me { Hit::Cell(Cell::new(col, row)) } else { Hit::FoeCell(Cell::new(col, row)) }
}

impl Command {
    /// The planning command a thing in the hand stands for at a place. Whether it is allowed is not asked here.
    pub fn of(held: Held, at: Spot) -> Option<Command> {
        Some(match (held, at) {
            (Held::Card(hand), Spot::Cell(cell)) => Command::Place { hand, cell },
            (Held::Card(_) | Held::Core, Spot::Unit(unit)) => Command::StarUp { with: held, unit },
            (Held::Bench(bench), Spot::Cell(cell)) => Command::Return { bench, cell },
            (Held::Bench(_), Spot::Unit(unit)) => Command::Replace { with: held, unit },
            (Held::Unit(unit), Spot::Cell(cell)) => Command::Move { unit, cell },
            (Held::Unit(a), Spot::Unit(b)) => Command::Swap { a, b },
            _ => return None,
        })
    }
    /// Selling the one in the hand. Only crystals cannot be sold.
    pub fn sale(held: Held) -> Option<Command> {
        match held {
            Held::Card(hand) => Some(Command::SellHand { hand }),
            Held::Unit(unit) => Some(Command::Sell { unit }),
            Held::Bench(bench) => Some(Command::SellBench { bench }),
            _ => None,
        }
    }
}

/// In the words of the rules. None for commands that are no planning commands.
pub fn to_cmd(m: &Match, me: Side, c: &Command) -> Option<Cmd> {
    let cell = |id: u16| m.players[me.i()].units.iter().find(|u| u.id as u16 == id).map(|u| u.cell);
    Some(match *c {
        Command::Place { hand, cell } => Cmd::Play { card: hand, cell },
        Command::StarUp { with: Held::Card(card), unit } | Command::Replace { with: Held::Card(card), unit } => Cmd::Play { card, cell: cell(unit)? },
        Command::StarUp { with: Held::Core, unit } => Cmd::PlayCrystal { cell: cell(unit)? },
        Command::Offer { hand } => Cmd::Offer { card: hand },
        Command::StarUp { with: Held::Bench(bench), unit } | Command::Replace { with: Held::Bench(bench), unit } => Cmd::Return { bench, cell: cell(unit)? },
        Command::Return { bench, cell } => Cmd::Return { bench, cell },
        Command::Reserve { hand } => Cmd::Reserve { card: hand },
        Command::Recall { unit } => Cmd::Recall { cell: cell(unit)? },
        Command::Move { unit, cell: to } => Cmd::Move { from: cell(unit)?, to },
        Command::Swap { a, b } => Cmd::Move { from: cell(a)?, to: cell(b)? },
        Command::Sell { unit } => Cmd::Sell { cell: cell(unit)? },
        Command::SellBench { bench } => Cmd::SellBench { bench },
        Command::SellHand { hand } => Cmd::SellHand { card: hand },
        Command::Undo => Cmd::Undo,
        Command::Keep { a, b } => Cmd::Keep { a, b },
        Command::Draft { mask } => Cmd::Draft { mask },
        Command::Refresh => Cmd::Refresh,
        Command::RefreshLocked { mask } => Cmd::RefreshLocked { mask },
        Command::Discard { hand } => Cmd::Discard { card: hand },
        Command::Ready => Cmd::Ready,
        Command::Unready => Cmd::NotReady,
        _ => return None,
    })
}

/// How many come at once with the big button of the trainer.
pub fn horde(me: Side) -> (Kind, u16) {
    // Plants cannot walk in, they take the free cells of their half.
    if me == Side::Plants { (Kind::Normal, 40) } else { (Kind::Frost, 30) }
}

/// Commands of the trainer in the words of the rules. Empty for everything else.
pub fn to_toys(m: &Match, me: Side, c: &Command) -> Vec<Toy> {
    let fight = m.phase == game::Phase::Fight;
    let who = |id: u16| if id >= FOE { (me.foe(), (id - FOE) as u32) } else { (me, id as u32) };
    let switch = |cheat, side, on| vec![Toy::Switch { cheat, side, on }];
    match *c {
        // Opening the trainer already shows what the enemy has put down tonight, so from here on the match is marked.
        Command::Trainer(true) => switch(Cheat::Light, me, m.cheats.light[me.i()]),
        Command::Spawn { pick, at } => match at {
            Spot::Cell(cell) => vec![Toy::Put { side: me, kind: pick.kind, star: pick.star, cell }],
            Spot::Foe(cell) => vec![Toy::Put { side: me.foe(), kind: pick.kind, star: pick.star, cell }],
            Spot::Unit(_) => vec![],
        },
        Command::Remove { unit } if fight => vec![Toy::TakeUnit { unit }],
        Command::Remove { unit } => vec![Toy::Take { side: who(unit).0, id: who(unit).1 }],
        Command::SetStar { unit, star } if fight => vec![Toy::SetStarUnit { unit, star }],
        Command::SetStar { unit, star } => vec![Toy::SetStar { side: who(unit).0, id: who(unit).1, star }],
        Command::ClearAll => Side::BOTH.map(|side| Toy::Clear { side }).to_vec(),
        Command::Horde => vec![Toy::Horde { side: me.foe(), kind: horde(me).0, star: 1, count: horde(me).1 }],
        Command::Cheat(Toggle::Light, on) => switch(Cheat::Light, me, on),
        Command::Cheat(Toggle::NoBud, on) => switch(Cheat::Bloom, me, on),
        Command::Cheat(Toggle::NoCooldown, on) => switch(Cheat::Ready, me, on),
        Command::Cheat(Toggle::MineSafe, on) => switch(Cheat::Safe, me, on),
        Command::Cheat(Toggle::FoeSafe, on) => switch(Cheat::Safe, me.foe(), on),
        _ => vec![],
    }
}

fn reason(d: Deny) -> Reason {
    match d {
        Deny::NoLight => Reason::Light,
        Deny::BoardFull => Reason::Full,
        Deny::BenchFull => Reason::Bench,
        Deny::Sealed => Reason::Bud,
        _ => Reason::Other,
    }
}

/// Would this card or crystal raise him? A card knows only one: the same name with the star of tonight's cards.
pub fn fits(p: &game::Player, with: Held, u: &game::Fighter) -> bool {
    match with {
        Held::Card(i) => p.hand.get(i as usize).and_then(|k| p.twin(*k)).is_some_and(|n| p.units[n].id == u.id),
        Held::Core => p.crystals > 0 && u.star < 5 && !u.bud && !u.fifth,
        Held::Bench(i) => p.bench.get(i as usize).filter(|b| !b.bud && !b.fifth).and_then(|b| p.twin_of(b.kind, b.star)).is_some_and(|n| p.units[n].id == u.id),
        Held::Unit(_) => false,
    }
}

/// Somebody of mine in the hand, from the board or from the bench.
pub fn person(p: &game::Player, held: Held) -> Option<&game::Fighter> {
    match held {
        Held::Unit(id) => p.units.iter().find(|u| u.id as u16 == id),
        Held::Bench(i) => p.bench.get(i as usize),
        _ => None,
    }
}

/// All sale surfaces, including the particle feedback, quote the same engine price.
pub fn sale_quote(p: &game::Player, held: Held) -> Option<(i32, bool)> {
    if let Held::Card(i) = held {
        return p.hand.get(i as usize).map(|_| (game::sell_value(p.level), false));
    }
    person(p, held).map(|u| (game::Player::worth(u), u.star >= 5 || u.bud || u.fifth))
}

/// Would he have to leave the board for this one? Only when it melts into nobody.
pub fn ousts(p: &game::Player, with: Held) -> bool {
    matches!(with, Held::Card(_) | Held::Bench(_)) && !p.units.iter().any(|u| fits(p, with, u))
}

/// Left and right end of each slider on the screen, in the pixels of `In::Point`.
pub type Bars = [(f32, f32); 4];

/// Speed 1 sits a third of the way along; close to it the slider snaps.
pub fn speed_at(k: f32) -> f32 {
    let v = 0.1 + k.clamp(0.0, 1.0) * 2.9;
    if (v - 1.0).abs() < 0.08 { 1.0 } else { (v * 10.0).round() / 10.0 }
}

pub struct Desk<'a> {
    pub rules: &'a Rules,
    pub game: &'a Match,
    pub me: Side,
    pub foresight: &'a Foresight,
    pub paused: bool,
    pub bars: Bars,
    units: Vec<UnitView>,
}

impl<'a> Desk<'a> {
    pub fn new(rules: &'a Rules, game: &'a Match, me: Side, foresight: &'a Foresight, paused: bool) -> Desk<'a> {
        let mut units = vec![];
        if let (game::Phase::Fight, Some(b)) = (game.phase, &game.battle) {
            for (i, u) in b.units.iter().enumerate().filter(|(_, u)| u.up()) {
                units.push(UnitView { id: i as u16, mine: u.kind.side() == me, at: metres(u.pos), cell: u.home, star: u.star, bud: false });
            }
        } else {
            let view = |u: &game::Fighter, side: Side| UnitView { id: if side == me { u.id as u16 } else { foe_id(u.id) }, mine: side == me, at: metres(u.cell.center(side)), cell: u.cell, star: u.star, bud: u.bud };
            units.extend(game.players[me.i()].units.iter().map(|u| view(u, me)));
            units.extend(game.seen[me.foe().i()].iter().map(|u| view(u, me.foe())));
        }
        Desk { rules, game, me, foresight, paused, bars: Bars::default(), units }
    }

    /// My units in the running fight that can act and fit.
    fn fighters(&self, fits: impl Fn(&Unit) -> bool) -> Vec<(u16, &'a Unit)> {
        let Some(b) = self.game.battle.as_ref().filter(|_| self.game.phase == game::Phase::Fight) else { return vec![] };
        b.units.iter().enumerate().filter(|(_, u)| u.side == self.me && u.up() && fits(u)).map(|(n, u)| (n as u16, u)).collect()
    }

    /// My five-stars that are ready and wait for their turn, in the order the rules will let them go.
    pub fn ults(&self) -> Vec<u16> {
        self.fighters(|u| u.ult == 0 && !u.in_ult).into_iter().map(|x| x.0).collect()
    }

    /// Every place the thing in the hand could go, for the highlight and for the previews.
    pub fn places(&self, held: Held) -> Vec<Spot> {
        let free = Cell::all().filter(|c| self.units.iter().all(|u| !u.mine || u.cell != *c)).map(Spot::Cell);
        let mates = self.units.iter().filter(|u| u.mine).filter(|u| match held {
            Held::Unit(a) => a != u.id,
            _ => self.can_star(held, u.id) || ousts(&self.game.players[self.me.i()], held),
        });
        let all: Vec<Spot> = if held == Held::Core { vec![] } else { free.collect() };
        // Not enough light or room may change; a sealed unit is out of the question tonight, and so is a change without a free seat.
        let never = |s: &Spot| Command::of(held, *s).is_some_and(|c| matches!(self.allows(&c), Err(Reason::Bud | Reason::Bench | Reason::Other)));
        all.into_iter().chain(mates.map(|u| Spot::Unit(u.id))).filter(|s| !never(s)).collect()
    }
}

impl Table for Desk<'_> {
    fn phase(&self) -> Phase {
        match self.game.phase {
            game::Phase::Plan if !self.game.players[self.me.i()].shown.is_empty() => Phase::Draft,
            game::Phase::Plan => Phase::Place,
            game::Phase::Reveal => Phase::Reveal,
            game::Phase::Fight => Phase::Battle,
            game::Phase::Settle => Phase::TowerHit,
            game::Phase::Over => Phase::Result,
        }
    }
    fn night(&self) -> u8 { self.game.night }
    fn lan(&self) -> bool { self.game.mode.online }
    fn foe_ready(&self) -> bool { self.game.players[self.me.foe().i()].ready }
    fn paused(&self) -> bool { self.paused }
    fn hand(&self) -> usize { self.game.players[self.me.i()].hand.len() }
    fn hand_limit(&self) -> usize { self.rules.hand_limit }
    fn draft_size(&self) -> Option<usize> {
        let p = &self.game.players[self.me.i()];
        p.deck.uniform.then_some(p.shown.len())
    }
    fn draft_marked(&self) -> Option<u8> { self.game.players[self.me.i()].marked }
    fn cores(&self) -> u8 { self.game.players[self.me.i()].crystals }
    fn bench(&self) -> usize { self.game.players[self.me.i()].bench.len() }
    fn units(&self) -> &[UnitView] { &self.units }
    fn can_star(&self, with: Held, unit: u16) -> bool {
        let p = &self.game.players[self.me.i()];
        let Some(u) = p.units.iter().find(|u| u.id as u16 == unit) else { return false };
        fits(p, with, u)
    }
    fn allows(&self, c: &Command) -> Result<(), Reason> {
        let toys = to_toys(self.game, self.me, c);
        if !toys.is_empty() {
            // Tried on a copy, so that this never becomes a second set of rules.
            let mut m = self.game.clone();
            return toys.into_iter().try_for_each(|t| m.toy(self.rules, t, &mut vec![])).map_err(reason);
        }
        let cmd = to_cmd(self.game, self.me, c).ok_or(Reason::Other)?;
        self.game.check(self.rules, self.me, cmd).map(|_| ()).map_err(reason)
    }
    fn dear(&self, held: Held) -> bool { person(&self.game.players[self.me.i()], held).is_some_and(|u| u.star >= 5 || u.bud || u.fifth) }
    fn undo(&self) -> Undo {
        let p = &self.game.players[self.me.i()];
        match self.game.check(self.rules, self.me, Cmd::Undo) {
            Ok(_) => Undo::Yes,
            Err(_) if p.seal_final && p.units.iter().any(|u| u.bud) => Undo::No(Reason::Bud),
            Err(_) => Undo::Nothing,
        }
    }
    fn open_rows(&self) -> Vec<u8> {
        self.foresight.get(None).and_then(|a| a.preview.as_ref()).map_or(vec![], |p| p.open_rows[self.me.i()].clone())
    }
    fn breaches(&self, with: Option<(Held, Spot)>) -> Option<Vec<(u8, i32)>> {
        if self.me != Side::Plants {
            return Some(vec![]);
        }
        let p = self.foresight.get(with)?.preview.as_ref();
        // A trial the rules refuse leaves the board as it is.
        let p = match p { Some(p) => p, None => self.foresight.get(None)?.preview.as_ref()? };
        let mut rows: Vec<(u8, i32)> = vec![];
        for b in &p.breaches {
            match rows.iter_mut().find(|r| r.0 == b.row) {
                Some(r) => r.1 += b.damage,
                None => rows.push((b.row, b.damage)),
            }
        }
        rows.sort_unstable();
        Some(rows)
    }
    fn preview_ready(&self, held: Held, at: Spot) -> bool { self.foresight.get(Some((held, at))).is_some() }
    fn toggle(&self, t: Toggle) -> bool {
        let (c, me) = (&self.game.cheats, self.me.i());
        match t {
            Toggle::Light => c.light[me],
            Toggle::NoBud => c.bloom[me],
            Toggle::NoCooldown => c.ready[me],
            Toggle::MineSafe => c.safe[me],
            Toggle::FoeSafe => c.safe[1 - me],
            Toggle::FlyingDead => false,
        }
    }
    fn slider(&self, s: Slider, px: Px) -> f32 {
        let (a, b) = self.bars[s as usize];
        speed_at((px[0] - a) / (b - a).max(1.0))
    }
}
