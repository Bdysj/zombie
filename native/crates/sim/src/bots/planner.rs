//! Computer players for whole matches.
//!
//! All of them buy in exactly the same way (`buy`), so a match between two of them compares placement, moves and
//! light only. They read their own side and `Match::seen`, the enemy's layout of the last night; never the
//! enemy's cards or tonight's changes.

use super::formation::{default_cells, is_tank};
use super::light::LightPlan;
use crate::battle::{Battle, Input};
use crate::board::{Cell, Side, COLS, ROWS};
use crate::data::{Kind, Rules};
use crate::game::{Cmd, Fighter, Match, MatchEvent, Phase, Player, DRAFT_LIMIT, REFRESH_COST};
use crate::rng::Rng;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Bot {
    /// Plays what it can pay for, always onto the next cell of a fixed order. Never moves a unit or the light.
    Default,
    /// Any free cell. Never moves a unit; follows the ace with the light.
    Random,
    /// Places and moves by the advice on the unit cards, looking at the enemy's last layout.
    Placer,
    /// Starts like the placer, then tries changes in its head against the enemy's last layout and keeps what works.
    Thinker,
    /// Keeps its ace in the last column and everybody else within two cells of it, from the first night on.
    Huddler,
}

/// Habits that have nothing to do with placing.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Habit {
    /// False: nobody touches skills or ultimates, they go off by themselves.
    pub hands: bool,
    pub glow: Glow,
}

/// What a careful bot does with its light.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Glow {
    /// Never moves it.
    Still,
    /// Lights its own units only.
    Own,
    /// Points at the enemy's ace once somebody can hit him.
    Ace,
    /// Points at whichever enemy does most harm for what is left of him.
    Call,
}

impl Bot {
    /// The placer holds the light the way that measured best for its side (test 3): plants on the ace, zombies on
    /// the foremost tank for five seconds and then on the ace.
    pub fn light(self, side: Side) -> LightPlan {
        match (self, side) {
            (Bot::Default, _) => LightPlan::Still,
            (Bot::Placer | Bot::Thinker | Bot::Huddler, Side::Zombies) => LightPlan::TankFiveSeconds,
            _ => LightPlan::Ace,
        }
    }

    /// Steps between seeing that a skill is full and letting it go; None for bots that leave it to the unit.
    fn reaction(self) -> Option<i32> {
        match self {
            Bot::Placer | Bot::Thinker | Bot::Huddler => Some(18),
            Bot::Default | Bot::Random => None,
        }
    }

    /// Everything the bot does with its hands in this step of the fight: the light, and four-star skills after its
    /// reaction time. Ultimates are left to the pilot in the simulation once they are started.
    pub fn hand(self, r: &Rules, b: &Battle, side: Side) -> Input {
        self.hand_with(r, b, side, Glow::Call)
    }

    pub fn hand_with(self, r: &Rules, b: &Battle, side: Side, glow: Glow) -> Input {
        let mut input = self.light(side).aim(b, side);
        let Some(wait) = self.reaction() else { return input };
        match glow {
            Glow::Still => input.mouse = None,
            Glow::Own => {}
            Glow::Ace => input.mouse = super::light::call_ace(r, b, side).or(input.mouse),
            Glow::Call => input.mouse = super::light::call(r, b, side).or(input.mouse),
        }
        // An ultimate goes where the light points, so there is nothing else to steer.

        let mine = || b.units.iter().enumerate().filter(|(_, u)| u.side == side && u.up());
        input.cast = mine().filter(|(_, u)| u.ready > 0 && u.ready <= r.cast_wait - wait && u.asked.is_none() && !r.idle.contains(&u.kind)).find_map(|(n, _)| Some((n as u16, b.auto_aim(r, n)?)));
        // A flare once at least two friends of its rows are in a fight there, or one of them is in trouble.
        input.flare = (0..2u8).filter(|t| b.tick > 60 + wait && b.flares[side.i()][*t as usize] == 0).find(|t| {
            let here = |p: crate::fx::V2| crate::board::Tower::of_row((p.y / crate::fx::CELL + 1).clamp(1, crate::board::ROWS as i32) as u8) as u8 == *t;
            if !b.foes(side).any(|(_, u)| here(u.pos)) { return false; }
            let near = |u: &crate::battle::Unit| b.foes(side).any(|(_, x)| x.pos.within(u.pos, crate::fx::mc(2500)));
            let (busy, hurt) = mine().filter(|(_, u)| here(u.pos) && near(u))
                .fold((0, 0), |(n, h), (_, u)| (n + 1, h + (u.hp * 2 < u.max_hp) as i32));
            // It costs the tower's own light for eight seconds: while that is at work, only a real need is worth it.
            if super::light::beam_at_work(r, b, side, *t as usize) {
                return busy >= 2 && hurt * 2 >= busy;
            }
            busy >= 2 || hurt > 0
        });
        input.ult = mine().find(|(_, u)| u.ult == 0 && u.ult_wait > 0 && u.ult_wait <= r.ult_wait - wait).map(|(n, _)| n as u16);
        // A pointer aimed at a focus-fire target must not waste a support ultimate.
        // Preserve deliberate no-light and own-light trials, as well as all non-aim actions.
        let caster = b.ult_of(side).map(|u| u.by).or(input.ult);
        if matches!(glow, Glow::Call | Glow::Ace) {
            if let Some(me) = caster.and_then(|n| b.units.get(n as usize)).filter(|u| u.kind.talented()) {
                input.mouse = super::pilot::talent_aim(b, me, Some(r));
                input.on = None;
            }
        }
        input
    }

    /// Plans one night and reports ready.
    pub fn plan(self, r: &Rules, m: &mut Match, side: Side, rng: &mut Rng, ev: &mut Vec<MatchEvent>) {
        if m.phase != Phase::Plan || m.players[side.i()].ready {
            return;
        }
        choose_pact(r, m, side, ev);
        keep(r, m, side, ev);
        if m.night == 1 {
            // Vary the opening order, keeping the ace first if it was dealt.
            let p = &mut m.players[side.i()];
            let ace = p.deck.ace;
            for n in (1..p.hand.len()).rev() {
                p.hand.swap(n, rng.below(n + 1));
            }
            p.hand.sort_by_key(|k| *k != ace);
        }
        buy(r, m, side, ev);
        match self {
            Bot::Default => {}
            Bot::Random => scatter(r, m, side, rng, ev),
            Bot::Placer => arrange(r, m, side, ev),
            Bot::Huddler => huddle(r, m, side, ev),
            Bot::Thinker => {
                arrange(r, m, side, ev);
                think(r, m, side, rng, ev);
            }
        }
        if m.night == 1 && matches!(self, Bot::Placer | Bot::Thinker) {
            stray(r, m, side, rng, ev);
        }
        m.command(r, side, Cmd::Ready, ev).expect("cards were kept");
    }
}

/// 对昨夜可见阵型做最多三次实战预演。空场或平分看稀有度，不消耗布阵或选牌随机数。
fn choose_pact(r: &Rules, m: &mut Match, side: Side, ev: &mut Vec<MatchEvent>) {
    let p = &m.players[side.i()];
    if p.pact_offers.is_empty() { return; }
    let trial = (p.pact_offers.len() > 1 && !p.units.is_empty() && !m.seen[side.foe().i()].is_empty())
        .then(|| m.setup_seen_by(side));
    let best = p.pact_offers.iter().enumerate().max_by_key(|&(slot, &id)| {
        let score = trial.as_ref().map_or(0, |s| foresee(r, m, side, s, Some(id)));
        let rarity = r.tactics.pacts.get(id as usize).map_or(0, |x| x.rarity);
        (score, rarity, std::cmp::Reverse(slot))
    });
    if let Some((slot, _)) = best {
        m.command(r, side, Cmd::Pact { index: slot as u8 }, ev).expect("pact is in this offer");
    }
}

/// What a card is worth to its owner tonight: one that melts at once, then one that makes a pair, the ace before others.
fn wanted(p: &Player, k: Kind) -> i32 {
    let twin = p.twin(k).is_some() as i32;
    let pair = (p.hand.iter().chain(&p.shown).filter(|h| **h == k).count() > 1) as i32;
    let known = p.units.iter().filter(|u| u.kind == k && u.star < 5).count().min(2) as i32;
    6 * twin + 3 * pair + 2 * (k == p.deck.ace) as i32 + known
}

/// Roll once for a weak offer near the unit cap. Never give up a merge, pair or ace,
/// and keep enough light to buy two potential upgrades after paying for the roll.
fn reroll(r: &Rules, p: &Player) -> bool {
    if !p.deck.uniform || p.cap as usize > p.units.len() + 2 || p.shown.iter().any(|&k| wanted(p, k) >= 2) {
        return false;
    }
    let mut costs = p.units.iter().filter(|u| u.star == p.level && !u.bud && !u.fifth
        && !p.hand.contains(&u.kind) && p.deck.bag.contains(&u.kind)).map(|u| p.cost(r, u.kind)).collect::<Vec<_>>();
    costs.sort_unstable();
    costs.len() >= 2 && p.light >= REFRESH_COST + costs[0] + costs[1]
}

/// The best three on a fair offer, or two from the old three-card bags.
fn keep(r: &Rules, m: &mut Match, side: Side, ev: &mut Vec<MatchEvent>) {
    let p = &m.players[side.i()];
    if p.shown.is_empty() {
        return;
    }
    if reroll(r, p) {
        // A depleted pool can refuse a roll; in that case the original offer still stands.
        let _ = m.command(r, side, Cmd::Refresh, ev);
    }
    let p = &m.players[side.i()];
    let need_tank = !p.units.iter().any(|u| is_tank(u.kind) && !u.bud);
    let need_shooter = !p.units.iter().any(|u| shooter(u.kind) && !u.bud);
    let mut order: Vec<usize> = (0..p.shown.len()).collect();
    order.sort_by_key(|&n| {
        let k = p.shown[n];
        let missing = need_tank && is_tank(k) || need_shooter && shooter(k);
        (-wanted(p, k), !missing, p.cost(r, k), n)
    });
    let cmd = if p.deck.uniform {
        Cmd::Draft { mask: order.iter().take(DRAFT_LIMIT as usize).fold(0u8, |mask, &n| mask | (1 << n)) }
    } else {
        Cmd::Keep { a: order[0] as u8, b: order[1] as u8 }
    };
    m.command(r, side, cmd, ev).expect("ranked cards are from this offer");
}

/// First every card that melts into somebody, then new ones while there is room.
fn buy(r: &Rules, m: &mut Match, side: Side, ev: &mut Vec<MatchEvent>) {
    let cells = default_cells();
    for melt in [true, false, true] {
        let mut card = 0;
        while card < m.players[side.i()].hand.len() {
            let p = &m.players[side.i()];
            let twin = p.twin(p.hand[card]).map(|n| p.units[n].cell);
            let cell = twin.or_else(|| {
                if melt || p.units.len() >= p.cap as usize { return None; }
                cells.iter().copied().find(|c| p.at(*c).is_none())
            });
            if !cell.is_some_and(|cell| m.command(r, side, Cmd::Play { card: card as u8, cell }, ev).is_ok()) {
                card += 1;
            }
        }
    }
    // Sell the least useful surplus card at the same rate as a human player.
    let p = &m.players[side.i()];
    if p.hand.len() > r.hand_limit.saturating_sub(DRAFT_LIMIT as usize) {
        let least = (0..p.hand.len()).min_by_key(|n| (wanted(p, p.hand[*n]), std::cmp::Reverse(*n))).expect("cards are there");
        let _ = m.command(r, side, Cmd::SellHand { card: least as u8 }, ev);
    }
    // A crystal goes to the best one that can still grow.
    while m.players[side.i()].crystals > 0 {
        let p = &m.players[side.i()];
        let Some(cell) = p.units.iter().filter(|u| u.star < 5 && !u.bud).max_by_key(|u| (u.star, u.kind == p.deck.ace, std::cmp::Reverse(u.id))).map(|u| u.cell) else { break };
        if m.command(r, side, Cmd::PlayCrystal { cell }, ev).is_err() {
            break;
        }
    }
}


/// The enemy's layout as last seen, with his candidates where they are now.
fn known(m: &Match, side: Side) -> Vec<Fighter> {
    let foe = side.foe().i();
    let mut v = m.seen[foe].clone();
    for b in m.players[foe].units.iter().filter(|u| u.bud) {
        v.retain(|u| u.id != b.id && u.cell != b.cell);
        v.push(*b);
    }
    v
}

fn close(a: Cell, b: Cell) -> bool {
    a != b && a.col.abs_diff(b.col) <= 2 && a.row.abs_diff(b.row) <= 2
}

/// Everybody around the ace, which goes to the last column.
fn huddle(r: &Rules, m: &mut Match, side: Side, ev: &mut Vec<MatchEvent>) {
    let ace = m.players[side.i()].deck.ace;
    let Some(u) = m.players[side.i()].units.iter().find(|u| u.kind == ace).copied() else { return };
    let to = Cell::new(COLS, u.cell.row.clamp(2, ROWS - 1));
    let _ = m.command(r, side, Cmd::Move { from: u.cell, to }, ev);
    let home = m.players[side.i()].units.iter().find(|x| x.id == u.id).expect("still there").cell;
    let others: Vec<u32> = m.players[side.i()].units.iter().filter(|x| x.id != u.id && !close(x.cell, home)).map(|x| x.id).collect();
    for id in others {
        let p = &m.players[side.i()];
        let from = p.units.iter().find(|x| x.id == id).expect("still there").cell;
        let spot = Cell::all().filter(|c| close(*c, home) && p.at(*c).is_none()).min_by_key(|c| (c.col, c.row.abs_diff(home.row)));
        if let Some(to) = spot {
            let _ = m.command(r, side, Cmd::Move { from, to }, ev);
        }
    }
}
/// Nothing is known of the enemy on the first night, so nobody should be able to count on the same rows every time:
/// each unit keeps its column and takes any free row.
fn stray(r: &Rules, m: &mut Match, side: Side, rng: &mut Rng, ev: &mut Vec<MatchEvent>) {
    for n in 0..m.players[side.i()].units.len() {
        let p = &m.players[side.i()];
        let from = p.units[n].cell;
        let free: Vec<Cell> = (1..=ROWS).map(|row| Cell::new(from.col, row)).filter(|c| p.at(*c).is_none()).collect();
        if free.is_empty() { continue; }
        let to = free[rng.below(free.len())];
        m.command(r, side, Cmd::Move { from, to }, ev).expect("everybody moves freely");
    }
}
fn scatter(r: &Rules, m: &mut Match, side: Side, rng: &mut Rng, ev: &mut Vec<MatchEvent>) {
    let fresh: Vec<u32> = m.players[side.i()].units.iter().filter(|u| u.fresh && !u.bud).map(|u| u.id).collect();
    for id in fresh {
        let p = &m.players[side.i()];
        let free: Vec<Cell> = Cell::all().filter(|c| p.at(*c).is_none()).collect();
        if free.is_empty() { break; }
        let from = p.units.iter().find(|u| u.id == id).expect("unit is there").cell;
        let to = free[rng.below(free.len())];
        m.command(r, side, Cmd::Move { from, to }, ev).expect("new units move freely");
    }
}

/// Improves the layout step by step: the single move or swap that gains most, until none is worth it.
fn arrange(r: &Rules, m: &mut Match, side: Side, ev: &mut Vec<MatchEvent>) {
    let foes = known(m, side);
    for _ in 0..40 {
        let p = &m.players[side.i()];
        let now = judge(side, &p.units, &foes, p.deck.ace);
        let mut best: Option<(i32, Cell, Cell)> = None;
        // Reuse one scratch layout for every destination and score each swap only once.
        let mut units = p.units.clone();
        for a in 0..p.units.len() {
            for to in Cell::all() {
                let from = units[a].cell;
                let b = p.at(to);
                if b.is_some_and(|b| b <= a) {
                    continue;
                }
                units[a].cell = to;
                if let Some(b) = b {
                    units[b].cell = from;
                }
                let gain = judge(side, &units, &foes, p.deck.ace) - now;
                units[a].cell = from;
                if let Some(b) = b { units[b].cell = to; }
                if gain > 0 && best.is_none_or(|x| gain > x.0) {
                    best = Some((gain, from, to));
                }
            }
        }
        let Some((_, from, to)) = best else { break };
        m.command(r, side, Cmd::Move { from, to }, ev).expect("checked above");
    }
}

/// Upper bound on layouts tried each night per side. Diagnosis only: the test tool may change it.
pub static TRIES: [std::sync::atomic::AtomicUsize; 2] = [std::sync::atomic::AtomicUsize::new(60), std::sync::atomic::AtomicUsize::new(60)];

/// Tries small changes against the enemy's layout of the last night and keeps those that end better.
fn think(r: &Rules, m: &mut Match, side: Side, rng: &mut Rng, ev: &mut Vec<MatchEvent>) {
    if m.seen[side.foe().i()].is_empty() || m.players[side.i()].units.is_empty() {
        return;
    }
    // Rollouts need the public setup only, not the old battle, hands and undo histories.
    let mut best = m.setup_seen_by(side);
    for u in best.units.iter_mut().filter(|u| u.kind.side() != side) {
        if let Some(b) = m.players[side.foe().i()].units.iter().find(|b| b.bud && Some(b.id) == u.who) {
            (u.cell, u.star, u.bud) = (b.cell, b.star, Some(b.torn));
        }
    }
    let mine: Vec<_> = (0..best.units.len()).filter(|&n| best.units[n].kind.side() == side).collect();
    let mut value = foresee(r, m, side, &best, None);
    // Target searches in battle are quadratic. Keep roughly the old 14-body work budget.
    let tries = TRIES[side.i()].load(std::sync::atomic::Ordering::Relaxed);
    let budget = tries.saturating_mul(14 * 14) / best.units.len().max(14).pow(2);
    for _ in 0..budget {
        let mut trial = best.clone();
        let mut steps = Vec::new();
        for _ in 0..=rng.below(2) {
            let n = mine[rng.below(mine.len())];
            let from = trial.units[n].cell;
            let to = Cell::new(rng.below(COLS as usize) as u8 + 1, rng.below(ROWS as usize) as u8 + 1);
            if from == to { continue; }
            if let Some(&other) = mine.iter().find(|&&j| trial.units[j].cell == to) {
                trial.units[other].cell = from;
            }
            trial.units[n].cell = to;
            steps.push(Cmd::Move { from, to });
        }
        if steps.is_empty() { continue; }
        let v = foresee(r, m, side, &trial, None);
        if v > value {
            value = v;
            best = trial;
            for c in steps {
                m.command(r, side, c, ev).expect("tried on a copy");
            }
        }
    }
}

/// Outcome of tonight if the enemy changed nothing: points first, then what is left standing, then its own bud.
fn foresee(r: &Rules, m: &Match, side: Side, s: &crate::battle::Setup, candidate: Option<u8>) -> i32 {
    let mut b = Battle::new(r, s);
    let mut picks = m.pact_picks();
    if let Some(id) = candidate { picks[side.i()].push(id); }
    b.bind_pacts(r, picks);
    // The enemy's light is unknown; it is taken to rest on his ace.
    let light = Side::BOTH.map(|s| if s == side { Bot::Thinker.light(s) } else { LightPlan::Ace });
    Side::BOTH.into_iter().for_each(|s| light[s.i()].start(&mut b, s));
    let mut ev = Vec::new();
    while !b.over {
        ev.clear();
        let input = Side::BOTH.map(|s| light[s.i()].aim(&b, s));
        b.step(r, &input, &mut ev);
    }
    let towers = [m.players[0].towers, m.players[1].towers];
    let left = |s: Side| {
        let v = b.units.iter().filter(|u| u.side == s);
        let (hp, max) = v.fold((0i64, 1i64), |(a, c), u| (a + u.hp.max(0) as i64, c + u.max_hp as i64));
        (hp * 50 / max) as i32
    };
    let bud = b.units.iter().filter(|u| u.bud && (u.alive() || u.bud_safe)).map(|u| if u.side == side { 300 } else { -300 }).sum::<i32>();
    b.night_score(&towers) * side.forward() * 100 + left(side) - left(side.foe()) + bud
}

fn shooter(k: Kind) -> bool {
    matches!(k, Kind::Pea | Kind::Frost | Kind::MelonPult | Kind::LanternBerry | Kind::StormIris | Kind::PrismLotus | Kind::HiveTree | Kind::MirrorOrchid | Kind::VoidCap)
}

/// Front to back. A board-size change must update every positional rule.
fn depth(cell: Cell, scores: [i32; COLS as usize]) -> i32 {
    scores[cell.col as usize - 1]
}

/// How well a layout follows the advice in ROSTER.md against the enemy's last layout. The weights are guesses.
fn judge(side: Side, mine: &[Fighter], foes: &[Fighter], ace: Kind) -> i32 {
    let base = match side {
        Side::Plants => judge_plants(mine, foes, ace),
        Side::Zombies => judge_zombies(mine, foes),
    };
    base + hunt(side, mine, foes)
}

/// Points for sending the right units at an enemy bud.
fn hunt(side: Side, mine: &[Fighter], foes: &[Fighter]) -> i32 {
    let Some(b) = foes.iter().find(|f| f.bud) else { return 0 };
    let row = b.cell.row;
    mine.iter()
        .map(|u| {
            let near = 2 - (u.cell.row.abs_diff(row) as i32).min(2);
            match (side, u.kind) {
                (Side::Zombies, Kind::Digger) => 8 * (dug_row(foes, u.cell.row).and_then(|r| last_in(foes, r)).is_some_and(|v| v.id == b.id)) as i32,
                (Side::Zombies, Kind::Charger) => 6 * (first_in(foes, u.cell.row).is_some_and(|v| v.id == b.id)) as i32 + near,
                (Side::Zombies, _) => near,
                (Side::Plants, k) if shooter(k) => 2 * near,
                _ => 0,
            }
        })
        .sum()
}
/// Row that a tunneller from `row` comes up in: the closest one with somebody in it.
fn dug_row(units: &[Fighter], row: u8) -> Option<u8> {
    units.iter().map(|u| u.cell.row).min_by_key(|r| (r.abs_diff(row), *r))
}
fn last_in(units: &[Fighter], row: u8) -> Option<&Fighter> {
    units.iter().filter(|u| u.cell.row == row).max_by_key(|u| u.cell.col)
}
fn first_in(units: &[Fighter], row: u8) -> Option<&Fighter> {
    units.iter().filter(|u| u.cell.row == row).min_by_key(|u| u.cell.col)
}
/// A nut in this or a neighbouring row that stops walkers in front of the line.
fn gated(units: &[Fighter], row: u8) -> bool {
    units.iter().any(|u| u.kind == Kind::Nut && !u.bud && u.cell.row.abs_diff(row) <= 1 && u.cell.col <= 3)
}

fn judge_plants(mine: &[Fighter], foes: &[Fighter], ace: Kind) -> i32 {
    let mut s = 0;
    let walks = |row: u8| foes.iter().any(|f| f.cell.row == row && f.kind != Kind::Digger);
    for row in 1..=ROWS {
        s += gated(mine, row) as i32 * if walks(row) { 4 } else { 2 };
    }
    for u in mine {
        let w = u.star as i32 + (u.kind == ace) as i32;
        let score = |weights| depth(u.cell, weights);
        let friends = || mine.iter().filter(|f| f.cell.touches(u.cell));
        s += match u.kind {
            k if shooter(k) => {
                let shielded = mine.iter().any(|n| n.kind == Kind::Nut && n.cell.row.abs_diff(u.cell.row) <= 1 && n.cell.col < u.cell.col);
                let range = match k {
                    // Keep guarded bees in the back, but put mirrors and charge collectors close to the line.
                    Kind::HiveTree => score([-5, -2, 2, 3, 2, 1, 0]),
                    Kind::MirrorOrchid => score([-2, 3, 3, 1, -1, -2, -4]),
                    Kind::VoidCap => score([-4, 2, 3, 2, 0, -2, -4]) + friends().count() as i32,
                    Kind::MelonPult => score([-5, -2, 1, 2, 3, 3, 2]),
                    Kind::LanternBerry | Kind::PrismLotus => score([-5, -2, 2, 3, 3, 2, 0]),
                    _ => score([-5, -2, 2, 3, 2, 0, -2]),
                };
                w * (range + if shielded { 3 } else { -3 })
            }
            Kind::Sunflower | Kind::MistBell | Kind::ChronoBloom => friends().map(|f| 1 + 2 * shooter(f.kind) as i32 + (f.kind == Kind::Nut) as i32).sum::<i32>() + score([-3, -1, 1, 2, 1, 0, -1]),
            Kind::SnareVine => w * score([3, 2, 0, -2, -4, -6, -7]) + 4 * walks(u.cell.row) as i32,
            Kind::Nut => score([1, 3, 1, -2, -3, -4, -5]),
            // Right where they have to come through, best in a row where somebody walks and not behind a friend.
            Kind::PotatoMine => w * score([3, 2, -1, -4, -5, -6, -7]) + if walks(u.cell.row) { 4 } else { 0 } - 2 * mine.iter().any(|f| f.cell.row == u.cell.row && f.cell.col < u.cell.col) as i32,
            // In front, where somebody comes through, with a gate keeper beside him who holds them up at his mouth.
            Kind::Chomper | Kind::FistRadish | Kind::ThornPod => w * score([2, 3, 0, -4, -5, -6, -7]) + if walks(u.cell.row) { 4 } else { 0 } + 3 * friends().any(|f| f.kind == Kind::Nut) as i32 - 2 * mine.iter().any(|f| f.cell.row == u.cell.row && f.cell.col < u.cell.col && f.kind != Kind::Nut) as i32,
            _ => 0,
        };
    }
    for f in foes {
        match f.kind {
            Kind::Digger => {
                if let Some(v) = dug_row(mine, f.cell.row).and_then(|row| last_in(mine, row)) {
                    s += if shooter(v.kind) { -4 * v.star as i32 } else if v.kind == Kind::Nut { 5 } else { -2 };
                }
            }
            Kind::Charger => {
                // The first in his row is thrown back; somebody right behind it is stunned with it.
                if let Some(v) = first_in(mine, f.cell.row) {
                    let behind = mine.iter().any(|b| b.cell.row == v.cell.row && b.cell.col == v.cell.col + 1);
                    s -= 4 * behind as i32;
                }
            }
            _ => {}
        }
    }
    s
}

fn judge_zombies(mine: &[Fighter], foes: &[Fighter]) -> i32 {
    let mut s = 0;
    for u in mine {
        let w = u.star as i32;
        let (row, col) = (u.cell.row, u.cell.col);
        let ahead = |k: fn(Kind) -> bool| mine.iter().any(|f| k(f.kind) && f.cell.col < col && f.cell.row == row);
        let beside = |k: Kind| mine.iter().any(|f| f.kind == k && f.cell.col <= col && f.cell.row.abs_diff(row) == 1);
        let open = !gated(foes, row);
        s -= mine.iter().filter(|f| f.cell.row == row && f.id != u.id && f.kind != Kind::Digger).count() as i32;
        s += match u.kind {
            Kind::Digger => match dug_row(foes, row).and_then(|r| last_in(foes, r)) {
                Some(v) if shooter(v.kind) => 5 * v.star as i32,
                Some(v) if v.kind == Kind::Nut => -4,
                Some(_) => 3,
                None => 0,
            },
            Kind::Charger => {
                let hit = first_in(foes, row).map_or(0, |v| {
                    let behind = foes.iter().any(|b| b.cell.row == row && b.cell.col > v.cell.col && b.cell.col <= v.cell.col + 2);
                    if shooter(v.kind) { 3 } else { 1 + 4 * behind as i32 }
                });
                hit - 6 * ahead(|_| true) as i32 - col as i32
            }
            Kind::Newspaper => 3 * w * open as i32 + 4 * beside(Kind::Buckethead) as i32 - 3 * (col == 1) as i32 - (col as i32 - 2).max(0) - 2 * ahead(|k| k != Kind::Digger) as i32,
            // Far back, behind somebody who takes the blows.
            Kind::Catapult => w * depth(u.cell, [-6, -4, -1, 2, 3, 4, 3]) + 3 * ahead(|k| matches!(k, Kind::Buckethead | Kind::Gargantuar)) as i32 + ahead(|k| k != Kind::Digger) as i32,
            Kind::StitchDoc => 3 * ahead(|_| true) as i32 + mine.iter()
                .filter(|f| f.cell.touches(u.cell)).count() as i32 - (col as i32 - 3).abs(),
            Kind::SwapMage => 3 * !open as i32 + 4 * ahead(|_| true) as i32 - (col as i32 - 3).abs(),
            Kind::PuppetMaster => w * foes.iter().filter(|f| shooter(f.kind) && f.cell.row == row).count() as i32
                + 2 * ahead(|_| true) as i32 - (col as i32 - 3).abs(),
            Kind::BlastEngineer => w * depth(u.cell, [-5, -2, 0, 2, 3, 2, 0])
                + foes.iter().filter(|f| f.cell.row.abs_diff(row) <= 1).count() as i32,
            Kind::DirgeBard => 2 * ahead(|_| true) as i32 + 2 * mine.iter()
                .filter(|f| f.cell.touches(u.cell)).count() as i32 - (col as i32 - 2).abs(),
            Kind::DrumZombie => 3 * ahead(|_| true) as i32 + 2 * beside(Kind::SickleZombie) as i32 - (col as i32 - 2).abs(),
            Kind::LanternGuard => 3 * beside(Kind::FrostSmith) as i32 + 3 * open as i32 - col as i32,
            Kind::BellRunner => 5 * open as i32 - 3 * ahead(|_| true) as i32,
            Kind::FrostSmith | Kind::SickleZombie => 4 * open as i32 - (col as i32 - 1),
            Kind::MothCatcher => 3 * beside(Kind::Catapult) as i32 + 2 * ahead(|_| true) as i32 - (col as i32 - 3).abs(),
            Kind::Normal => 4 * open as i32 - (col as i32 - 1),
            Kind::Buckethead | Kind::Gargantuar => 2 * !open as i32 - 2 * (col as i32 - 1),
            _ => 0,
        };
    }
    s
}

/// Plays a whole match between two bots. `watch` sees every step.
pub fn play(r: &Rules, m: &mut Match, bots: [Bot; 2], habits: [Habit; 2], seed: u64, mut watch: impl FnMut(&Match, &[MatchEvent])) {
    let mut rng = [Rng::new(seed ^ 0xA5), Rng::new(seed ^ 0x5A)];
    let mut ev = Vec::new();
    while m.phase != Phase::Over {
        ev.clear();
        if m.phase == Phase::Plan {
            for side in Side::BOTH {
                if !m.players[side.i()].ready {
                    bots[side.i()].plan(r, m, side, &mut rng[side.i()], &mut ev);
                }
            }
        }
        let fresh = m.battle.as_ref().is_none_or(|b| b.over);
        let input = match &m.battle {
            Some(b) if m.phase == Phase::Fight => Side::BOTH.map(|s| {
                let h = habits[s.i()];
                let mut input = bots[s.i()].hand_with(r, b, s, h.glow);
                if !h.hands {
                    (input.cast, input.ult) = (None, None);
                }
                input
            }),
            _ => Default::default(),
        };
        m.step(r, &input, &mut ev);
        // The light is placed while setting up, so it starts where the bot wants it.
        if let (Phase::Fight, true, Some(b)) = (m.phase, fresh, m.battle.as_mut()) {
            if b.tick == 0 {
                Side::BOTH.into_iter().for_each(|s| bots[s.i()].light(s).start(b, s));
            }
        }
        watch(m, &ev);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::battle::{Setup, Spawn};
    use crate::game::{Deck, Mode};

    fn start(seed: u64) -> (Rules, Match) {
        let r = Rules::default();
        let decks = [Deck::small(Kind::Pea, &[Kind::Nut, Kind::Frost, Kind::Sunflower], 2), Deck::small(Kind::Charger, &[Kind::Normal, Kind::Buckethead, Kind::Digger, Kind::Newspaper], 2)];
        let m = Match::new(&r, seed, decks, Mode::COMPUTER, &mut Vec::new());
        (r, m)
    }

    #[test]
    fn talent_pilot_aims_for_the_correct_side_without_firing_or_altering_the_board() {
        use Kind::*;
        let mut r = crate::tactics::Config::factory().rules().unwrap();
        r.ult_wait = 60;
        for kind in Kind::ALL.into_iter().filter(|k| k.talented()) {
            let side = kind.side();
            let (ally, foe) = if side == Side::Plants { (Nut, Buckethead) } else { (Buckethead, Nut) };
            let units = vec![Spawn::new(kind, 5, 1, 4), Spawn::new(ally, 2, 2, 4), Spawn::new(foe, 2, 1, 4)];
            let mut b = Battle::new(&r, &Setup { units, ..Setup::default() });
            b.units[0].ult = 0;
            b.units[0].ult_wait = 1;
            b.units[1].hp /= 2;
            let snapshot = b.clone();
            let wanted = match kind { ChronoBloom | MirrorOrchid => 1, StitchDoc => 0, _ => 2 };
            let input = Bot::Thinker.hand(&r, &b, side);
            assert_eq!(input.ult, Some(0));
            assert_eq!(input.mouse, Some(b.units[wanted].pos), "{kind:?}");
            assert!(input.on.is_none() && input.flare.is_none());
            assert_eq!(Bot::Thinker.hand_with(&r, &b, side, Glow::Still).mouse, None);
            assert_eq!(b, snapshot);
        }
    }

    #[test]
    fn fair_draft_uses_all_five_slots_and_handles_a_depleted_pool() {
        use Kind::*;
        let (r, mut m) = start(1);
        let side = Side::Plants;
        let p = &mut m.players[0];
        p.deck = Deck::fair(Pea, &[Frost, Chomper, MistBell, Nut, Sunflower]);
        p.hand = vec![Nut, Sunflower];
        p.shown = vec![Chomper, Frost, Pea, Nut, Sunflower];
        let light = p.light;
        keep(&r, &mut m, side, &mut vec![]);
        assert_eq!(m.players[0].hand, [Nut, Sunflower, Pea, Nut, Sunflower]);
        assert_eq!(m.players[0].light, light);
        for count in 1..=4 {
            m.players[0].hand.clear();
            m.players[0].shown = [Pea, Frost, Nut, Sunflower][..count].to_vec();
            keep(&r, &mut m, side, &mut vec![]);
            assert_eq!(m.players[0].hand.len(), count.min(3));
            assert!(m.players[0].shown.is_empty());
        }
    }

    #[test]
    fn fair_bot_rolls_a_weak_offer_once_only_with_upgrade_money_left() {
        use Kind::*;
        let (r, mut m) = start(2);
        let side = Side::Plants;
        let mut ev = vec![];
        let p = &mut m.players[0];
        p.deck = Deck::fair(Pea, &[Nut, Chomper, Frost, MistBell, LanternBerry, MelonPult]);
        p.hand = vec![Pea, Nut];
        buy(&r, &mut m, side, &mut ev);
        m.night = 2;
        m.players[0].cap = 4;
        m.players[0].shown = vec![Chomper, Frost, MistBell, LanternBerry, MelonPult];
        let enough = REFRESH_COST + r.unit(Pea).cost + r.unit(Nut).cost;
        for (light, spent) in [(enough - 1, 0), (enough, REFRESH_COST), (20, REFRESH_COST)] {
            let mut case = m.clone();
            case.players[0].light = light;
            keep(&r, &mut case, side, &mut ev);
            let p = &case.players[0];
            assert_eq!((p.light, p.hand.len()), (light - spent, 3));
            assert_eq!(p.hand.iter().any(|&k| p.twin(k).is_some()), spent > 0);
        }
    }

    #[test]
    fn bot_sells_spare_cards_for_current_stars_without_consuming_offer() {
        let (r, mut m) = start(22);
        let p = &mut m.players[0];
        p.light = 0;
        p.level = 3;
        p.hand = vec![Kind::Nut, Kind::Pea, Kind::Sunflower, Kind::Frost];
        buy(&r, &mut m, Side::Plants, &mut vec![]);
        let p = &m.players[0];
        assert_eq!((p.light, p.hand.len(), p.offered), (6, 3, false));
    }

    #[test]
    fn ten_per_side_can_place_and_judge_every_column() {
        use Kind::*;
        let (r, mut m) = start(3);
        m.night = 8;
        for (p, hand) in m.players.iter_mut().zip([
            [Pea, Nut, Chomper, Frost, MistBell, MelonPult, PotatoMine, FistRadish, PrismLotus, ThornPod],
            [Charger, Normal, Buckethead, Gargantuar, Digger, Catapult, MothCatcher, LanternGuard, BellRunner, SickleZombie],
        ]) {
            p.light = 60;
            p.cap = r.night_cap[7];
            p.hand = hand.to_vec();
        }
        for side in Side::BOTH {
            Bot::Placer.plan(&r, &mut m, side, &mut Rng::new(2), &mut vec![]);
            let p = &m.players[side.i()];
            assert_eq!(p.units.len(), 10);
            assert!(p.units.iter().enumerate().all(|(i, u)| u.cell.valid() && p.at(u.cell) == Some(i)));
        }
    }

    #[test]
    fn bots_buy_the_same_and_only_place_differently() {
        for seed in 0..50 {
            let bought = [Bot::Default, Bot::Placer, Bot::Random, Bot::Thinker].map(|bot| {
                let (r, mut m) = start(seed);
                for side in Side::BOTH {
                    bot.plan(&r, &mut m, side, &mut Rng::new(seed), &mut Vec::new());
                }
                m.players.map(|p| (p.light, p.hand, p.units.iter().map(|u| (u.kind, u.star)).collect::<Vec<_>>()))
            });
            assert!(bought.iter().all(|b| *b == bought[0]));
        }
    }

    #[test]
    fn side_flare_recognizes_an_engagement_two_cells_away() {
        let r = Rules::default();
        let units = vec![Spawn::new(Kind::Nut, 1, 1, 1), Spawn::new(Kind::Normal, 1, 2, 1)];
        let mut b = Battle::new(&r, &Setup { units, side_towers: [2, 2], ..Setup::default() });
        b.tick = 90;
        b.units[0].hp /= 3;
        assert_eq!(Bot::Placer.hand(&r, &b, Side::Plants).flare, Some(0));
        b.units[1].pos = Cell::new(COLS, 1).center(Side::Zombies);
        assert_eq!(Bot::Placer.hand(&r, &b, Side::Plants).flare, None);
    }

    #[test]
    fn a_careful_bot_casts_after_its_reaction_time_and_a_careless_one_never() {
        let asked = |wait: i32| {
            let r = Rules { cast_wait: wait, ..Rules::default() };
            let units = vec![Spawn::new(Kind::Pea, 4, 4, 3), Spawn::new(Kind::Buckethead, 1, 1, 3)];
            let mut b = Battle::new(&r, &Setup { units, side_towers: [2, 2], ..Setup::default() });
            b.units[0].energy = r.energy_full;
            let mut asked = Vec::new();
            for t in 0..60 {
                assert_eq!(Bot::Default.hand(&r, &b, Side::Plants).cast, None);
                let input = Bot::Placer.hand(&r, &b, Side::Plants);
                if input.cast.is_some() {
                    asked.push(t);
                }
                b.step(&r, &[input, Input::default()], &mut Vec::new());
            }
            asked
        };
        assert_eq!(asked(45), [18]);
        // The rule: skills go off by themselves, there is nothing to ask for.
        assert!(asked(Rules::default().cast_wait).is_empty());
    }

    #[test]
    fn bots_fill_the_board_and_leave_no_twins() {
        for seed in 0..30 {
            let (r, mut m) = start(seed);
            let habit = Habit { hands: true, glow: Glow::Call };
            let mut most = 0;
            play(&r, &mut m, [Bot::Placer; 2], [habit; 2], seed, |m, _| {
                let p = &m.players[0];
                let open = |u: &Fighter| u.star < 5 && !u.bud && !u.fifth;
                assert!(p.units.iter().enumerate().all(|(i, u)| p.units[..i].iter().all(|v| (v.kind, v.star) != (u.kind, u.star) || !open(u) || !open(v))));
                most = most.max(p.units.len());
            });
            // Melting makes room again, so the board is not always full to the last place.
            assert!(most >= 5, "seed {seed}: {most}");
        }
    }

    #[test]
    fn default_bot_uses_the_fixed_cells_and_never_moves() {
        let (r, mut m) = start(3);
        let mut last: Vec<(u32, Cell)> = Vec::new();
        play(&r, &mut m, [Bot::Default; 2], [Habit { hands: true, glow: Glow::Call }; 2], 3, |m, _| {
            let p = &m.players[0];
            assert!(last.iter().all(|(id, c)| p.units.iter().all(|u| u.id != *id || u.cell == *c)));
            last = p.units.iter().map(|u| (u.id, u.cell)).collect();
        });
        let cells: Vec<Cell> = m.players[0].units.iter().map(|u| u.cell).collect();
        // Melting leaves gaps, so not every one of them is taken.
        assert!(!cells.is_empty() && cells.iter().all(|c| default_cells()[..*r.night_cap.iter().max().unwrap() as usize].contains(c)), "{cells:?}");
    }

    #[test]
    fn placer_does_not_react_to_hidden_things() {
        for seed in 0..20 {
            let (r, a) = start(seed);
            let mut b = a.clone();
            b.players[1].hand.reverse();
            b.players[1].light += 5;
            Bot::Placer.plan(&r, &mut b, Side::Zombies, &mut Rng::new(1), &mut Vec::new());
            // From the second night on there is a layout to think about.
            let (first, second) = (a.players[1].units.clone(), b.players[1].units.clone());
            assert!(first != second || first.is_empty() || a.players[1].hand != b.players[1].hand);
            for bot in [Bot::Placer, Bot::Thinker] {
                let (mut a, mut b) = (a.clone(), b.clone());
                for m in [&mut a, &mut b] {
                    m.seen[1] = vec![Fighter { id: 0, kind: Kind::Digger, star: 1, cell: Cell::new(1, 3), spent: 3, fresh: false, bud: false, fifth: false, torn: 0, owed: false }];
                    bot.plan(&r, m, Side::Plants, &mut Rng::new(1), &mut Vec::new());
                }
                assert_eq!(a.players[0], b.players[0]);
            }
        }
    }
}
