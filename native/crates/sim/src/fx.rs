//! Integer geometry and scaling.
//!
//! One cell is 30 000 units, so a speed of 1.000 cell per second is exactly 1000 units per step.

/// Length of one cell in position units.
pub const CELL: i32 = 30_000;
/// Steps per second.
pub const TPS: i32 = 30;
/// Hit points, damage and healing are stored in tenths of a point.
pub const HP: i32 = 10;

/// Thousandths of a cell to position units.
pub const fn mc(milli_cells: i32) -> i32 {
    milli_cells * (CELL / 1000)
}

/// `v * permille / 1000`, rounded half away from zero.
pub fn pm(v: i32, permille: i32) -> i32 {
    let p = v as i64 * permille as i64;
    let half = if p >= 0 { 500 } else { -500 };
    ((p + half) / 1000) as i32
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct V2 {
    pub x: i32,
    pub y: i32,
}

impl V2 {
    pub const fn new(x: i32, y: i32) -> V2 {
        V2 { x, y }
    }
    /// From thousandths of a cell.
    pub const fn mc(x: i32, y: i32) -> V2 {
        V2 { x: mc(x), y: mc(y) }
    }
    pub fn add(self, o: V2) -> V2 {
        V2::new(self.x + o.x, self.y + o.y)
    }
    pub fn sub(self, o: V2) -> V2 {
        V2::new(self.x - o.x, self.y - o.y)
    }
    pub fn dot(self, o: V2) -> i64 {
        self.x as i64 * o.x as i64 + self.y as i64 * o.y as i64
    }
    pub fn cross(self, o: V2) -> i64 {
        self.x as i64 * o.y as i64 - self.y as i64 * o.x as i64
    }
    pub fn len2(self) -> i64 {
        self.dot(self)
    }
    pub fn len(self) -> i32 {
        (self.len2() as u64).isqrt() as i32
    }
    pub fn dist2(self, o: V2) -> i64 {
        self.sub(o).len2()
    }
    pub fn within(self, o: V2, r: i32) -> bool {
        self.dist2(o) <= r as i64 * r as i64
    }
    /// Same direction with length `n`. Truncates towards zero, so mirrored input gives mirrored output.
    pub fn with_len(self, n: i32) -> V2 {
        let l = self.len() as i64;
        if l == 0 {
            return V2::default();
        }
        V2::new((self.x as i64 * n as i64 / l) as i32, (self.y as i64 * n as i64 / l) as i32)
    }
    /// Cells as floats. For drawing only; never feed the result back into the simulation.
    pub fn to_cells(self) -> [f32; 2] {
        [self.x as f32 / CELL as f32, self.y as f32 / CELL as f32]
    }
}

/// Position along the segment `a -> a + d` (0 to 1000) where it first comes within `r` of `c`, by closest approach.
pub fn sweep(a: V2, d: V2, c: V2, r: i32) -> Option<i64> {
    let ac = c.sub(a);
    let dd = d.len2();
    if dd == 0 {
        return a.within(c, r).then_some(0);
    }
    let t = ac.dot(d).clamp(0, dd);
    let near = V2::new((d.x as i128 * t as i128 / dd as i128) as i32, (d.y as i128 * t as i128 / dd as i128) as i32);
    ac.sub(near).len2().le(&(r as i64 * r as i64)).then_some((t as i128 * 1000 / dd as i128) as i64)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn scaling_is_symmetric() {
        assert_eq!(pm(105, 1500), 158);
        assert_eq!(pm(-105, 1500), -158);
        let v = V2::new(12_345, -6_789);
        let w = V2::new(-12_345, -6_789);
        assert_eq!(v.with_len(1000).x, -w.with_len(1000).x);
        assert_eq!(v.with_len(1000).y, w.with_len(1000).y);
    }
    #[test]
    fn sweep_hits_bodies_on_the_path_only() {
        let a = V2::mc(0, 0);
        let d = V2::mc(2000, 0);
        assert!(sweep(a, d, V2::mc(1000, 390), mc(400)).is_some());
        assert!(sweep(a, d, V2::mc(1000, 410), mc(400)).is_none());
        assert!(sweep(a, d, V2::mc(2500, 0), mc(400)).is_none());
    }
}
