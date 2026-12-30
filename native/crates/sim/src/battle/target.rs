//! Who a unit goes for. Pure functions of the state; the preview and the fight share them.

use super::{star, Battle, Unit, NONE};
use crate::board::{row_y, Side, LINE_X, ROWS, WIDTH};
use crate::data::{Class, March, Rules, Trait};
use crate::fx::{mc, sweep, CELL, V2};

/// Bodies count as standing in a row while their centre is within half a cell of it.
pub(crate) fn row_of(p: V2) -> u8 {
    (p.y.div_euclid(CELL) + 1).clamp(1, ROWS as i32) as u8
}

/// Which lights a unit listens to when it picks a target.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Heed {
    /// First the enemy its own side points at, then one that stands in his own side's light.
    All,
    /// Only the lure of an enemy standing in his own light.
    Lure,
    Nobody,
}

impl Heed {
    /// Lower goes first.
    fn rank(self, u: &Unit) -> u8 {
        match self {
            Heed::All if u.marked => 0,
            Heed::All | Heed::Lure if u.lit => 1,
            _ => 2,
        }
    }
}

/// Whether a unit could hit another one now, and who is in the way of a straight shot.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Sight {
    pub unit: u16,
    /// Close enough to attack, or for a walker close enough to turn to him.
    pub reach: bool,
    /// First body on the line, if it is somebody else.
    pub blocked_by: Option<u16>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Goal {
    Stay,
    Attack(usize),
    /// Move without attacking; follow the lane until turned.
    March(V2),
}

/// Result of a decision: the goal and the marks that go with it.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Plan {
    pub goal: Goal,
    pub turned: bool,
    pub held_by: Option<usize>,
}

impl Battle {
    pub(crate) fn foes(&self, side: Side) -> impl Iterator<Item = (usize, &Unit)> {
        self.units.iter().enumerate().filter(move |(_, u)| u.side != side && u.up())
    }
    pub(crate) fn friends(&self, side: Side) -> impl Iterator<Item = (usize, &Unit)> {
        self.units.iter().enumerate().filter(move |(_, u)| u.side == side && u.up())
    }

    /// Nearest first; ties: same row, lower share of hit points, lower number.
    fn near_key(&self, me: &Unit, i: usize) -> (i64, bool, i64, usize) {
        let u = &self.units[i];
        (me.pos.dist2(u.pos), row_of(me.pos) != row_of(u.pos), u.hp as i64 * 10_000 / u.max_hp.max(1) as i64, i)
    }

    /// Nearest enemy within `range`, those in a light first (see `Heed`).
    pub(crate) fn nearest(&self, i: usize, range: i32, lit_only: bool) -> Option<usize> {
        self.near(i, range, lit_only, Heed::All)
    }

    fn near(&self, i: usize, range: i32, lit_only: bool, heed: Heed) -> Option<usize> {
        let me = &self.units[i];
        let limit = range as i64 * range as i64;
        let mut best: Option<(u8, i64, usize)> = None;
        for (n, u) in self.foes(me.side) {
            let d = me.pos.dist2(u.pos);
            let rank = heed.rank(u);
            if d > limit || (lit_only && rank == 2) {
                continue;
            }
            // The full tie-break is only worked out for equal distances.
            let closer = best.is_none_or(|(br, bd, b)| (rank, d) < (br, bd) || ((rank, d) == (br, bd) && self.near_key(me, n) < self.near_key(me, b)));
            if closer {
                best = Some((rank, d, n));
            }
        }
        best.map(|b| b.2)
    }
    /// Farthest enemy within `range`, lit enemies first; ties as for the nearest.
    fn farthest(&self, i: usize, range: i32, heed: Heed) -> Option<usize> {
        let me = &self.units[i];
        self.foes(me.side)
            .filter(|(_, u)| me.pos.within(u.pos, range))
            .min_by_key(|(n, u)| {
                let (d, row, hp, n) = self.near_key(me, *n);
                (heed.rank(u), -d, row, hp, n)
            })
            .map(|(n, _)| n)
    }

    /// How far along its own attack direction a point lies.
    fn depth(side: Side, p: V2) -> i32 {
        p.x * side.forward()
    }

    /// Last enemy (farthest from the middle) among those accepted by `keep`.
    fn rearmost(&self, side: Side, keep: impl Fn(u8) -> bool) -> Option<usize> {
        self.foes(side).filter(|(_, u)| keep(row_of(u.pos))).max_by_key(|(n, u)| (Self::depth(side, u.pos), std::cmp::Reverse(*n))).map(|(n, _)| n)
    }

    /// Row with enemies closest to `row`; ties go to the lower row number.
    fn closest_row(&self, side: Side, row: u8) -> Option<u8> {
        self.foes(side).map(|(_, u)| row_of(u.pos)).min_by_key(|r| (r.abs_diff(row), *r))
    }

    /// Where a tunneller comes up: behind the back edge of its row, or of the closest row with enemies.
    pub(crate) fn tunnel_exit(&self, i: usize) -> V2 {
        let me = &self.units[i];
        let row = self.closest_row(me.side, me.home.row).unwrap_or(me.home.row);
        let x = match me.side {
            Side::Zombies => -mc(400),
            Side::Plants => WIDTH + mc(400),
        };
        V2::new(x, row_y(row))
    }

    /// After one opening volley an unscreened engine must give a fighter a chance
    /// to retaliate. Approach the longest-reaching threat, never a nearby decoy.
    pub(super) fn siege_advance(&self, r: &Rules, i: usize) -> Option<usize> {
        let me = &self.units[i];
        if me.kind != crate::data::Kind::Catapult || me.focus_n == 0 { return None; }
        if self.friends(me.side).any(|(_, u)| u.kind != me.kind && u.hp > 0) { return None; }
        let (n, foe) = self.foes(me.side)
            .filter(|(_, f)| f.hp > 0 && f.atk > 0)
            .min_by_key(|(n, f)| (std::cmp::Reverse(r.unit(f.kind).range), me.pos.dist2(f.pos), *n))?;
        (!me.pos.within(foe.pos, mc(r.unit(foe.kind).range))).then_some(n)
    }

    pub(crate) fn plan(&self, r: &Rules, i: usize) -> Plan {
        if let Some(t) = r.rehearsal.get(i).and_then(|c| c.target) {
            let me = &self.units[i];
            if self.taunter(i).is_none() && self.units.get(t).is_some_and(|u| u.side != me.side && u.up()) {
                return Plan { goal: Goal::Attack(t), turned: true, held_by: None };
            }
        }
        self.plan_by(r, i, Heed::All)
    }

    /// Actual pressure, not just a body standing nearby. A melee opponent in another duel
    /// does not prevent a shooter from following its own light. No recursive decisions:
    /// we consult only a live melee attack already committed to this unit.
    pub(super) fn ranged_tie(&self, r: &Rules, i: usize) -> Option<usize> {
        let me = &self.units[i];
        let d = r.unit(me.kind);
        if !matches!(d.class, Class::Direct | Class::Lob) { return None; }
        let in_reach = |n: &usize| self.units.get(*n).is_some_and(|f| {
            f.side != me.side && f.up() && f.hp > 0 && me.pos.within(f.pos, mc(d.range))
        });
        if let Some(taunt) = self.taunter(i).filter(in_reach) { return Some(taunt); }
        let gate = me.held_by as usize;
        if !me.unstoppable() && in_reach(&gate) { return Some(gate); }
        self.foes(me.side).filter(|(n, f)| {
            if f.target != i as u16 || (f.wind == 0 && f.wait == 0) || !f.free() || f.busy() || f.charging { return false; }
            let attacker = r.unit(f.kind);
            matches!(attacker.class, Class::Melee | Class::Flank) && in_reach(n) && me.pos.within(f.pos, mc(attacker.range))
        }).min_by_key(|(n, _)| self.near_key(me, *n)).map(|(n, _)| n)
    }

    /// What a unit would do if it listened to these lights only.
    pub(crate) fn plan_by(&self, r: &Rules, i: usize, heed: Heed) -> Plan {
        let me = &self.units[i];
        let def = r.unit(me.kind);
        let range = mc(def.range);
        let go = |goal| Plan { goal, turned: me.turned, held_by: None };
        let or_stay = |t: Option<usize>| go(t.map_or(Goal::Stay, Goal::Attack));
        if self.pointed[me.side.i()] != NONE {
            if let Some(t) = self.ranged_tie(r, i) { return go(Goal::Attack(t)); }
        }
        if let Some(taunter) = self.taunter(i) {
            let n = &self.units[taunter];
            if n.up() && (def.speed > 0 || me.pos.within(n.pos, range)) {
                // A taunted walker does not hear his own side, but the enemy's lure still works.
                let lure = if def.speed > 0 && heed != Heed::Nobody { self.near(i, mc(r.bait_range), true, Heed::Lure) } else { None };
                if let Some(t) = lure {
                    return go(Goal::Attack(t));
                }
                return go(Goal::Attack(taunter));
            }
        }
        match def.class {
            Class::Flank => {
                if let Some(t) = self.near(i, mc(r.bait_range), true, heed) {
                    return go(Goal::Attack(t));
                }
                or_stay(self.closest_row(me.side, me.lane).and_then(|row| self.rearmost(me.side, |x| x == row)))
            }
            Class::Melee if def.speed > 0 => self.plan_walker(r, i, heed),
            _ => {
                let in_range = if def.class == Class::Lob {
                    self.farthest(i, range, heed)
                } else {
                    self.near(i, range, false, heed)
                };
                // Buried bodies are transparent to straight shots. Prefer a hittable
                // opponent (even outside range); if none remain, enter trigger range
                // and wait for the mine to surface instead of firing forever.
                if let Some(t) = in_range.filter(|&t| def.class == Class::Direct && def.speed > 0 && self.units[t].buried()) {
                    let exposed = self.foes(me.side).filter(|(_, u)| !u.buried())
                        .min_by_key(|(n, u)| (!me.pos.within(u.pos, range), heed.rank(u), self.near_key(me, *n)));
                    if let Some((n, _)) = exposed { return go(Goal::Attack(n)); }
                    let mine = &self.units[t];
                    let close = me.pos.within(mine.pos, mc(r.unit(mine.kind).range));
                    return Plan { goal: if close { Goal::Stay } else { Goal::March(mine.pos) }, turned: true, held_by: None };
                }
                if in_range.is_some() || def.speed <= 0 {
                    return or_stay(in_range);
                }
                let pursuit = self.pursuit(r, i);
                if let (Class::Lob, Goal::Attack(t)) = (def.class, pursuit.goal) {
                    // Preserve the opening march only if this lane intersects the firing circle.
                    let to = self.units[t].pos;
                    if !me.turned && me.pos.y == row_y(me.lane) && (to.x - me.pos.x) * me.side.forward() > 0 && (to.y - me.pos.y).abs() < range {
                        return go(Goal::March(V2::new(to.x, me.pos.y)));
                    }
                }
                pursuit
            }
        }
    }

    /// Detection is board-wide. It grants a destination, not permission to attack:
    /// `reach` still requires the actual range, and distant lights cannot redirect a march.
    fn pursuit(&self, r: &Rules, i: usize) -> Plan {
        let heed = if r.chase { Heed::Lure } else { Heed::Nobody };
        let t = self.near(i, i32::MAX, false, heed);
        Plan { goal: t.map_or(Goal::Stay, Goal::Attack), turned: true, held_by: None }
    }

    fn plan_walker(&self, r: &Rules, i: usize, heed: Heed) -> Plan {
        let me = &self.units[i];
        let range = mc(r.unit(me.kind).range);
        let side = me.side;
        let row = me.lane;
        let here = Self::depth(side, me.pos);
        let plan = |goal, turned, held_by| Plan { goal, turned, held_by };

        if !me.charging {
            let held = self.units.get(me.held_by as usize).is_some_and(|n| n.up() && me.pos.within(n.pos, range + mc(300)));
            // Held by a gate keeper he does not hear his own side, but the enemy's lure still works.
            let ears = if held && heed == Heed::All { Heed::Lure } else { heed };
            if let Some(t) = self.near(i, mc(r.bait_range), true, ears) {
                // If the light drew him into the neighbouring gate, the gate still
                // caught him. Do not silently drop the intercept in previews or play.
                let gate = &self.units[t];
                let caught = !me.unstoppable() && r.intercept && matches!(r.unit(gate.kind).special, Trait::Intercept { .. })
                    && row_of(gate.pos).abs_diff(row) == 1 && me.pos.within(gate.pos, range);
                return plan(Goal::Attack(t), me.turned && !caught, caught.then_some(t));
            }
            if held {
                let n = me.held_by as usize;
                return plan(Goal::Attack(n), false, Some(n));
            }
            if me.turned {
                // A light calls from `bait_range` only; that has been looked at above.
                return self.pursuit(r, i);
            }
        }

        let ahead = self
            .foes(side)
            .filter(|(_, u)| row_of(u.pos) == row && Self::depth(side, u.pos) >= here - mc(300))
            .min_by_key(|(n, _)| self.near_key(me, *n))
            .map(|(n, _)| n);
        let reachable = ahead.is_some_and(|t| me.pos.within(self.units[t].pos, range));
        if !me.charging && !reachable && r.intercept && !me.unstoppable() {
            let gate = self.foes(side).find(|(_, u)| {
                matches!(r.unit(u.kind).special, Trait::Intercept { .. })
                    && row_of(u.pos).abs_diff(row) == 1
                    && (u.pos.x - me.pos.x).abs() <= mc(450)
                    && me.pos.within(u.pos, range)
            });
            if let Some((n, _)) = gate {
                return plan(Goal::Attack(n), false, Some(n));
            }
        }
        if let Some(t) = ahead {
            return plan(Goal::Attack(t), false, None);
        }

        let last = match r.march {
            March::PastNeighbours => self.rearmost(side, |x| x.abs_diff(row) == 1).or_else(|| self.rearmost(side, |_| true)),
            March::PastAll => self.rearmost(side, |_| true),
            March::TurnAtOnce | March::TurnAtLine => None,
        };
        let mut past = last.map(|t| Self::depth(side, self.units[t].pos) + mc(r.march_past));
        if r.march == March::TurnAtLine {
            past = Some((LINE_X + side.forward() * mc(50)) * side.forward());
        }
        match past {
            Some(d) if here < d => plan(Goal::March(V2::new(d * side.forward(), row_y(row))), false, None),
            _ => self.pursuit(r, i),
        }
    }

    /// Whom a light of `side` standing at `at` would point at: the enemy closest to its centre. The one already
    /// pointed at is only given up for somebody a quarter of a cell closer.
    pub fn pointed_from(&self, r: &Rules, side: Side, at: V2) -> Option<u16> {
        let radius = self.lights[side.i()].radius;
        let far = |n: usize| self.units[n].pos.sub(at).len();
        let best = self.foes(side).filter(|(_, u)| u.pos.within(at, radius)).map(|(n, _)| (far(n), n)).min()?;
        let now = self.pointed[side.i()] as usize;
        let keep = self.units.get(now).is_some_and(|u| u.up() && u.side != side && u.pos.within(at, radius)) && far(now) - best.0 < mc(r.point_margin);
        Some(if keep { now } else { best.1 } as u16)
    }

    /// For every living friend that attacks at all: can it hit `target` now, and who would stop its shot?
    pub fn sights(&self, r: &Rules, target: u16) -> Vec<Sight> {
        let Some(foe) = self.units.get(target as usize) else { return vec![] };
        self.friends(foe.side.foe()).filter_map(|(n, _)| self.sight(r, n, target as usize)).collect()
    }

    pub(crate) fn sight(&self, r: &Rules, i: usize, t: usize) -> Option<Sight> {
        let (me, to) = (&self.units[i], self.units[t].pos);
        let d = r.unit(me.kind);
        let near = |range: i32| me.pos.within(to, mc(range));
        let (reach, blocked_by) = match d.class {
            Class::Lob if self.siege_advance(r, i).is_some() => (false, None),
            Class::Direct if matches!(me.kind, crate::data::Kind::StormIris | crate::data::Kind::PrismLotus) => (near(d.range), None),
            Class::Direct => {
                let way = to.sub(me.pos);
                let first = self.foes(me.side).filter(|(_, u)| !u.buried())
                    .filter_map(|(n, u)| sweep(me.pos, way, u.pos, mc(r.body)).map(|s| (s, n))).min();
                (near(d.range) && !self.units[t].buried(), first.map(|x| x.1).filter(|n| *n != t).map(|n| n as u16))
            }
            Class::Lob => (near(d.range), None),
            // Held or taunted walkers do not listen.
            Class::Melee | Class::Flank => (near(if d.speed > 0 { r.bait_range } else { d.range }) && self.taunter(i).is_none() && me.held_by == NONE, None),
            _ => return None,
        };
        // The tactical preview and the bot must not promise a turn that cannot happen.
        let reach = reach && self.ranged_tie(r, i).is_none_or(|forced| forced == t);
        Some(Sight { unit: i as u16, reach, blocked_by })
    }

    /// Friends on the eight cells around a unit.
    pub(crate) fn touching(&self, i: usize) -> Vec<usize> {
        let me = &self.units[i];
        let reach = mc(1500);
        self.friends(me.side)
            .filter(|(n, u)| *n != i && (u.pos.x - me.pos.x).abs() < reach && (u.pos.y - me.pos.y).abs() < reach)
            .map(|(n, _)| n)
            .collect()
    }

    pub(crate) fn trait_at(&self, r: &Rules, i: usize, f: impl Fn(&Trait) -> Option<crate::data::S5>) -> Option<i32> {
        f(&r.unit(self.units[i].kind).special).map(|v| star(&v, self.units[i].star))
    }
}
