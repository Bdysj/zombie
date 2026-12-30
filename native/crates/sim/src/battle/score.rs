//! What a night does to the towers.

use super::Battle;
use crate::board::{Side, Tower};

impl Battle {
    /// Points lost by each side's towers (upper, lower, main), given what they had before the night.
    /// Line damage and the blow at the end of the night add up; damage beyond a tower's points is lost.
    pub fn tower_loss(&self, before: &[[i32; 3]; 2]) -> [[i32; 3]; 2] {
        let mut loss = [[0; 3]; 2];
        let plants = Side::Plants.i();
        for t in 0..3 {
            loss[plants][t] = self.line_loss[t];
        }
        if let Some(w) = self.winner {
            let foe = w.foe().i();
            for u in self.units.iter().filter(|u| u.side == w && u.alive() && !u.dreamt()) {
                loss[foe][Tower::of_row(u.home.row).standing(&before[foe]) as usize] += u.star as i32;
            }
        }
        for (l, b) in loss.iter_mut().zip(before) {
            l.iter_mut().zip(b).for_each(|(l, b)| *l = (*l).min(*b));
        }
        loss
    }

    /// Night score of the plants: points the zombies lost minus points the plants lost.
    pub fn night_score(&self, before: &[[i32; 3]; 2]) -> i32 {
        let [p, z] = self.tower_loss(before).map(|l| l.iter().sum::<i32>());
        z - p
    }
}
