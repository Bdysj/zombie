//! Ways to put one and the same army on the board, used to measure how much placement matters.

use crate::battle::Spawn;
use crate::board::{rows_from_middle, Cell, Side, COLS, ROWS};
use crate::data::{Kind, Rules, Trait};
use crate::rng::Rng;

/// A unit without a place.
pub type Troop = (Kind, u8);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Style {
    /// Tanks in front, damage behind them, support next to as many friends as possible, rows spread.
    Good,
    /// Any free cell.
    Random,
    /// Fixed order of cells, middle front first, in the order the cards come.
    Default,
    /// Everyone in this column, what does not fit in the next one.
    Col(u8),
    /// Everyone in this row, tanks in front, what does not fit in the next one.
    Row(u8),
    /// Everyone in this row in any order.
    MixedRow(u8),
}

fn beside(n: u8, last: u8) -> u8 {
    if n < last { n + 1 } else { n - 1 }
}

/// Layouts that need no thought: one column, or one row in any order.
pub const LAZY: [Style; COLS as usize + ROWS as usize] = {
    let mut all = [Style::Col(1); COLS as usize + ROWS as usize];
    let mut i = 0;
    while i < all.len() {
        all[i] = if i < COLS as usize { Style::Col(i as u8 + 1) } else { Style::MixedRow(i as u8 - COLS + 1) };
        i += 1;
    }
    all
};

/// One row with the tanks in front: a sensible plan, reported next to the lazy ones.
pub const ORDERED: [Style; ROWS as usize] = {
    let mut all = [Style::Row(1); ROWS as usize];
    let mut i = 0;
    while i < all.len() {
        all[i] = Style::Row(i as u8 + 1);
        i += 1;
    }
    all
};

/// Fixed order of the default bot: front column from the middle outwards, then the next column.
pub fn default_cells() -> Vec<Cell> {
    (1..=COLS).flat_map(|c| rows_from_middle().map(|r| Cell::new(c, r))).collect()
}

pub fn is_tank(k: Kind) -> bool {
    matches!(k, Kind::Nut | Kind::SnareVine | Kind::ThornPod | Kind::LanternGuard | Kind::Torchwood | Kind::Umbrella | Kind::Buckethead | Kind::Gargantuar | Kind::Charger | Kind::Shield | Kind::Yeti)
}

pub fn is_support(r: &Rules, k: Kind) -> bool {
    matches!(k, Kind::ChronoBloom | Kind::StitchDoc | Kind::DirgeBard)
        || matches!(r.unit(k).special, Trait::Heal { .. } | Trait::Mist | Trait::Banner { .. })
}

/// A random army worth `light`, at most `cap` units of one or two stars, from the given kinds.
pub fn army(r: &Rules, pool: &[Kind], light: i32, cap: usize, rng: &mut Rng) -> Vec<Troop> {
    loop {
        let mut a: Vec<Troop> = Vec::new();
        let mut left = light;
        for _ in 0..40 {
            let k = pool[rng.below(pool.len())];
            let cost = r.unit(k).cost;
            if cost > left {
                continue;
            }
            let twin = a.iter().position(|t| t.0 == k && t.1 == 1);
            match twin {
                Some(n) if a.len() >= cap || rng.chance(50) => a[n].1 = 2,
                _ if a.len() < cap => a.push((k, 1)),
                _ => continue,
            }
            left -= cost;
        }
        let tanks = a.iter().filter(|t| is_tank(t.0)).count();
        let hitters = a.iter().filter(|t| !is_tank(t.0) && !is_support(r, t.0)).count();
        if left <= 1 && tanks > 0 && hitters > 0 {
            return a;
        }
    }
}

fn put(out: &mut Vec<Spawn>, t: Troop, want: impl Fn(&[Spawn], Cell) -> i32) {
    let free = Cell::all().filter(|c| out.iter().all(|s| s.cell != *c));
    if let Some(cell) = free.max_by_key(|c| (want(out, *c), std::cmp::Reverse(*c))) {
        out.push(Spawn { kind: t.0, star: t.1, ace: false, cell, bud: None, who: None });
    }
}

fn in_row(out: &[Spawn], row: u8) -> i32 {
    out.iter().filter(|s| s.cell.row == row).count() as i32
}

fn good(r: &Rules, side: Side, army: &[Troop], rng: &mut Rng) -> Vec<Spawn> {
    let mut out: Vec<Spawn> = Vec::new();
    let (tanks, rest): (Vec<Troop>, Vec<Troop>) = army.iter().partition(|t| is_tank(t.0));
    let (support, hitters): (Vec<Troop>, Vec<Troop>) = rest.iter().partition(|t| is_support(r, t.0));
    let flip = rng.chance(50);
    // A gate keeper closes its own row and both next to it: one stands in the middle, more spread out.
    let rows: Vec<u8> = if tanks.len() == 1 {
        rows_from_middle().to_vec()
    } else {
        let mut v: Vec<u8> = (2..=ROWS).step_by(3).collect();
        if v.last().is_some_and(|r| r + 1 < ROWS) {
            v.push(ROWS);
        }
        v.extend(rows_from_middle().into_iter().filter(|r| !v.contains(r)).collect::<Vec<_>>());
        v.into_iter().map(|r| if flip { ROWS + 1 - r } else { r }).collect()
    };
    for (n, t) in tanks.iter().enumerate() {
        let row = rows[n % rows.len()];
        put(&mut out, *t, |_, c| (c.row == row) as i32 * 10 - c.col as i32 * 3);
    }
    for t in &hitters {
        let jitter = rng.below(ROWS as usize) as u8 + 1;
        let deep = match (side, r.unit(t.0).class) {
            (_, crate::data::Class::Lob) => COLS - 1,
            (Side::Plants, crate::data::Class::Melee | crate::data::Class::Bomb) => 1,
            (Side::Plants, _) => COLS.div_ceil(2),
            (Side::Zombies, _) => 2,
        };
        put(&mut out, *t, |out, c| {
            let covered = out_has_tank(out, c.row) as i32;
            let near_cover = (out_has_tank(out, c.row - 1) || out_has_tank(out, c.row + 1)) as i32;
            let crowd = out.iter().filter(|s| !is_tank(s.kind) && s.cell.row == c.row).count() as i32;
            let cover = if side == Side::Plants { covered * 4 + near_cover * 3 } else { -in_row(out, c.row) * 4 };
            cover - crowd * 5 - (c.col.abs_diff(deep) as i32) * 6 + (c.row == jitter) as i32
        });
    }
    for t in &support {
        put(&mut out, *t, |out, c| out.iter().filter(|s| s.cell.touches(c)).map(|s| 2 + !is_support(r, s.kind) as i32).sum::<i32>() * 4 + c.col as i32);
    }
    out
}

/// Marks the unit with the highest damage per second on paper as the ace.
pub fn crown(r: &Rules, units: &mut [Spawn]) {
    let power = |s: &Spawn| {
        let d = r.unit(s.kind);
        let scale = r.tactics.star_scale(s.kind, s.star).unwrap_or(r.star_atk[s.star as usize - 1]);
        d.atk as i64 * scale as i64 / d.interval.max(1) as i64
    };
    if let Some(n) = (0..units.len()).max_by_key(|n| (power(&units[*n]), std::cmp::Reverse(*n))) {
        units[n].ace = true;
    }
}

fn out_has_tank(out: &[Spawn], row: u8) -> bool {
    out.iter().any(|s| s.cell.row == row && is_tank(s.kind))
}

pub fn place(r: &Rules, side: Side, army: &[Troop], style: Style, rng: &mut Rng) -> Vec<Spawn> {
    let on = |cells: Vec<Cell>| army.iter().zip(cells).map(|(t, cell)| Spawn { kind: t.0, star: t.1, ace: false, cell, bud: None, who: None }).collect();
    match style {
        Style::Good => good(r, side, army, rng),
        Style::Random => {
            let mut cells: Vec<Cell> = Cell::all().collect();
            rng.shuffle(&mut cells);
            on(cells)
        }
        Style::Default => on(default_cells()),
        Style::Col(c) => on([c, beside(c, COLS)].iter().flat_map(|c| rows_from_middle().map(|r| Cell::new(*c, r))).collect()),
        Style::Row(row) | Style::MixedRow(row) => {
            let mut sorted = army.to_vec();
            if let Style::Row(_) = style {
                sorted.sort_by_key(|t| !is_tank(t.0));
            } else {
                rng.shuffle(&mut sorted);
            }
            let cells = [row, beside(row, ROWS)].into_iter().flat_map(|r| (1..=COLS).map(move |c| Cell::new(c, r)));
            sorted.iter().zip(cells).map(|(t, cell)| Spawn { kind: t.0, star: t.1, ace: false, cell, bud: None, who: None }).collect()
        }
    }
}

/// The layout as text, plants left, front columns meeting in the middle.
pub fn draw(units: &[Spawn]) -> String {
    let mut s = String::new();
    for row in 1..=ROWS {
        for side in Side::BOTH {
            let cols: Vec<u8> = if side == Side::Plants { (1..=COLS).rev().collect() } else { (1..=COLS).collect() };
            for col in cols {
                match units.iter().find(|u| u.kind.side() == side && u.cell == Cell::new(col, row)) {
                    Some(u) => s += &format!("[{}{}]", u.kind.zh().chars().take(2).collect::<String>(), u.star),
                    None => s += "[  .  ]",
                }
            }
            if side == Side::Plants {
                s += " | ";
            }
        }
        s.push('\n');
    }
    s
}
