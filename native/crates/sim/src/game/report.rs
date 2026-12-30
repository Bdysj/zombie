//! A view of the last completed battle, never of tonight’s hidden planning boards.
//! The match already saves this battle through planning (including after a reconnect).
//! Keep a single source of truth: no event counters, no extra save or wire fields.

use super::{Match, Phase};
use crate::{Battle, Side, Unit, HP};

#[derive(Clone, Copy, Debug)]
pub struct NightReport<'a> {
    pub night: u8,
    /// Tower score from the plants’ perspective, after late-night multipliers.
    pub score: i32,
    pub battle: &'a Battle,
}

impl Match {
    /// Settling and final results refer to this night; planning refers to the previous one.
    /// Never present a live battle under the last score, even during a partial restore.
    pub fn last_report(&self) -> Option<NightReport<'_>> {
        let night = match self.phase {
            Phase::Settle | Phase::Over => self.night,
            Phase::Plan | Phase::Reveal => self.night.checked_sub(1)?,
            Phase::Fight => return None,
        };
        let battle = self.battle.as_ref().filter(|b| b.over)?;
        if self.scores.len() != usize::from(night) { return None; }
        Some(NightReport { night, score: *self.scores.last()?, battle })
    }
}

impl<'a> NightReport<'a> {
    /// In 1/(2*HP) points: effective damage + half damage taken + effective healing
    /// + 100 points per final kill. Keep the half-tenths for ranking, even on ties.
    pub fn contribution(u: &Unit) -> i64 {
        2 * (i64::from(u.dealt) + i64::from(u.healed) + i64::from(u.kills) * 100 * i64::from(HP)) + i64::from(u.taken)
    }

    /// Include the fallen, guests and duplicate kinds. A stable sort leaves exact ties
    /// in original battle order, independent of the viewer, frame rate or language.
    pub fn ranked(self, side: Side) -> Vec<&'a Unit> {
        let mut rows: Vec<_> = self.battle.units.iter().filter(|u| u.side == side).collect();
        rows.sort_by_key(|u| std::cmp::Reverse((Self::contribution(u), u.kills, u.dealt, u.healed)));
        rows
    }

    /// No MVP for an empty team or a team that never contributed.
    pub fn mvp(self, side: Side) -> Option<&'a Unit> {
        self.ranked(side).first().copied().filter(|u| Self::contribution(u) > 0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::game::{Cmd, Deck, Mode, Toy};
    use crate::{Kind, Rules, Setup, Spawn};

    fn start() -> (Rules, Match) {
        let r = Rules::default();
        let decks = Deck::garden(Kind::Pea, Kind::Charger);
        let m = Match::new(&r, 45, decks, Mode::ONLINE, &mut vec![]);
        (r, m)
    }

    #[test]
    fn contribution_uses_effective_points_and_deterministic_ties() {
        let (r, mut m) = start();
        let units = [Kind::Pea, Kind::Nut, Kind::Sunflower, Kind::Pea, Kind::Pea]
            .into_iter().enumerate().map(|(i, k)| Spawn::new(k, 1, i as u8 + 1, 1)).collect();
        let mut b = Battle::new(&r, &Setup { units, ..Setup::default() });
        b.over = true;
        m.battle = Some(b);
        m.phase = Phase::Settle;
        m.scores.push(0);
        let report = m.last_report().unwrap();
        assert!(report.mvp(Side::Zombies).is_none());
        assert!(report.mvp(Side::Plants).is_none());
        let units = &mut m.battle.as_mut().unwrap().units;
        units[0].dealt = 100 * HP;
        units[1].taken = 200 * HP;
        units[2].healed = 100 * HP;
        units[3].kills = 1;
        units[4].kills = 1;
        let report = m.last_report().unwrap();
        let cols = |r: NightReport<'_>| r.ranked(Side::Plants).iter().map(|u| u.home.col).collect::<Vec<_>>();
        assert_eq!(cols(report), [4, 5, 1, 3, 2]);
        assert_eq!(report.mvp(Side::Plants).unwrap().home.col, 4);
        let tank = &mut m.battle.as_mut().unwrap().units[1];
        tank.taken += 1;
        assert_eq!(NightReport::contribution(tank), i64::from(200 * HP + 1));
        assert_eq!(m.last_report().unwrap().mvp(Side::Plants).unwrap().kind, Kind::Nut);
        let tank = &mut m.battle.as_mut().unwrap().units[1];
        tank.healed = i32::MAX;
        assert!(NightReport::contribution(tank) > i64::from(i32::MAX));
    }

    #[test]
    fn completed_night_survives_save_and_planning_without_observing_new_units() {
        let (mut r, mut m) = start();
        r.last_night = 2;
        assert!(m.last_report().is_none());
        for night in 1..=2 {
            for side in Side::BOTH {
                if night == 1 {
                    let cell = crate::Cell::new(1, 4);
                    let kind = if side == Side::Plants { Kind::Pea } else { Kind::Normal };
                    m.toy(&r, Toy::Put { side, cell, kind, star: 1 }, &mut vec![]).unwrap();
                } else {
                    m.command(&r, side, Cmd::Draft { mask: 0 }, &mut vec![]).unwrap();
                }
                m.command(&r, side, Cmd::Ready, &mut vec![]).unwrap();
            }
            for _ in 0..10_000 {
                m.step(&r, &Default::default(), &mut vec![]);
                if m.phase == Phase::Fight { assert!(m.last_report().is_none()); }
                if m.phase == Phase::Settle { break; }
            }
            assert_eq!(m.phase, Phase::Settle);
            let bytes = m.save();
            let loaded = Match::load(&bytes).unwrap();
            assert_eq!(loaded.hash(), m.hash());
            assert!(Match::load(&bytes[..bytes.len() - 1]).is_none());
            let result = loaded.last_report().unwrap();
            assert_eq!(result.night, night);
            assert_eq!(result.score, m.scores[usize::from(night - 1)]);
            assert_eq!(result.ranked(Side::Plants).len(), usize::from(night));
            assert!(result.mvp(Side::Plants).is_some());
            assert!(result.mvp(Side::Zombies).is_some());
            for _ in 0..=r.settle {
                if m.phase != Phase::Settle { break; }
                m.step(&r, &Default::default(), &mut vec![]);
            }
            assert_eq!(m.phase, if night == 1 { Phase::Plan } else { Phase::Over });
            if m.phase == Phase::Plan {
                let side = Side::Plants;
                let cell = crate::Cell::new(7, 7);
                m.toy(&r, Toy::Put { side, cell, kind: Kind::Nut, star: 1 }, &mut vec![]).unwrap();
                assert_eq!(m.players[0].units.len(), 2);
                assert_eq!(m.last_report().unwrap().ranked(side).len(), 1);
            }
            let restored = Match::load(&m.save()).unwrap();
            assert_eq!(restored.last_report().unwrap().battle, result.battle);
            m = restored;
        }
        m.scores.clear();
        assert!(m.last_report().is_none());
        m.battle = None;
        assert!(m.last_report().is_none());
    }
}
