//! A mirrored board, `COLS` columns on each side of the river and `ROWS` rows.

use crate::fx::{CELL, V2};

pub const ROWS: u8 = 7;
/// The middle row.
pub const MIDDLE: u8 = ROWS / 2 + 1;
/// Columns per side. Column 1 is the front.
pub const COLS: u8 = 7;
/// Size of the board in position units.
pub const WIDTH: i32 = 2 * COLS as i32 * CELL;
pub const HEIGHT: i32 = ROWS as i32 * CELL;
/// Full-field effects: round the corner-to-corner distance up to a cell.
pub const BOARD_REACH: i32 = (((2 * COLS as i32).pow(2) + (ROWS as i32).pow(2) - 1).isqrt() + 1) * CELL;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u8)]
pub enum Side {
    Plants = 0,
    Zombies = 1,
}

impl Side {
    pub const BOTH: [Side; 2] = [Side::Plants, Side::Zombies];
    pub fn foe(self) -> Side {
        match self {
            Side::Plants => Side::Zombies,
            Side::Zombies => Side::Plants,
        }
    }
    pub fn i(self) -> usize {
        self as usize
    }
    /// x direction of the enemy: +1 for plants, -1 for zombies.
    pub fn forward(self) -> i32 {
        match self {
            Side::Plants => 1,
            Side::Zombies => -1,
        }
    }
}

/// A cell of one side. `col` 1 (front) to `COLS` (back), `row` 1 (far) to `ROWS` (near).
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Cell {
    pub col: u8,
    pub row: u8,
}

impl Cell {
    pub const fn new(col: u8, row: u8) -> Cell {
        Cell { col, row }
    }
    pub fn all() -> impl Iterator<Item = Cell> {
        (1..=COLS).flat_map(|c| (1..=ROWS).map(move |r| Cell::new(c, r)))
    }
    pub fn valid(self) -> bool {
        (1..=COLS).contains(&self.col) && (1..=ROWS).contains(&self.row)
    }
    pub fn center(self, side: Side) -> V2 {
        let half = CELL / 2;
        let x = match side {
            Side::Plants => (COLS as i32 - self.col as i32) * CELL + half,
            Side::Zombies => (COLS as i32 + self.col as i32 - 1) * CELL + half,
        };
        V2::new(x, row_y(self.row))
    }
    /// Touching cells, diagonals included.
    pub fn touches(self, o: Cell) -> bool {
        self != o && self.col.abs_diff(o.col) <= 1 && self.row.abs_diff(o.row) <= 1
    }
}

/// Towers of one side.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Tower {
    Upper = 0,
    Lower = 1,
    Main = 2,
}

impl Tower {
    /// The tower a unit from this row strikes while all towers stand.
    pub fn of_row(row: u8) -> Tower {
        match row {
            r if r < MIDDLE => Tower::Upper,
            r if r > MIDDLE => Tower::Lower,
            _ => Tower::Main,
        }
    }
    /// A broken side tower passes the blow on to the main tower.
    pub fn standing(self, points: &[i32; 3]) -> Tower {
        if points[self as usize] > 0 { self } else { Tower::Main }
    }
}

/// Points of the upper, lower and main tower at the start of a match.
pub const TOWERS: [i32; 3] = [18, 18, 140];

/// x of the line between plant columns 2 and 3.
pub const LINE_X: i32 = (COLS as i32 - 2) * CELL;

/// All rows from the middle outwards, the far one of a pair first.
pub fn rows_from_middle() -> [u8; ROWS as usize] {
    std::array::from_fn(|n| {
        let away = (n as u8).div_ceil(2);
        if n % 2 == 1 { MIDDLE - away } else { MIDDLE + away }
    })
}

pub fn row_y(row: u8) -> i32 {
    (row as i32 - 1) * CELL + CELL / 2
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sides_mirror_each_other() {
        for c in Cell::all() {
            let p = c.center(Side::Plants);
            let z = c.center(Side::Zombies);
            assert_eq!(p.x + z.x, WIDTH);
            assert_eq!(p.y, z.y);
        }
        assert_eq!(Cell::new(1, 3).center(Side::Plants), V2::mc(6500, 2500));
        assert_eq!((MIDDLE, rows_from_middle()), (4, [4, 3, 5, 2, 6, 1, 7]));
        assert_eq!(Cell::all().count(), 49);
    }
}
