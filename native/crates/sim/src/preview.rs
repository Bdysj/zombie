//! What the current layouts would lead to: first blows, areas, rows left open, zombies over the line.
//!
//! The answer comes from running the real fight on a copy, so it cannot drift from the rules. It is a pure
//! function and may be called from several threads at once. Who would win the night is left out on purpose:
//! the player should read the board, not an answer.

use crate::battle::{Battle, Cause, Event, Setup};
use crate::board::{Cell, Side, Tower, COLS, ROWS, TOWERS};
use crate::bots::light::LightPlan;
use crate::data::{Class, Rules, Trait};
use crate::fx::V2;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Blow {
    pub by: u16,
    pub to: u16,
    /// Steps after the start at which the attack leaves the attacker and at which it lands.
    pub released: i32,
    pub lands: i32,
    pub from: V2,
    pub at: V2,
    pub cause: Cause,
    /// Comes up from below behind its victim.
    pub flank: bool,
    /// Aimed at this unit, but `to` stood in the way.
    pub meant_for: Option<u16>,
    /// Splash radius of a thrown shot, else 0.
    pub radius: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Area {
    Heal,
    Intercept,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Effect {
    pub area: Area,
    pub cells: Vec<Cell>,
    /// Friends that profit, or enemies that are stopped.
    pub units: Vec<u16>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct UnitPreview {
    /// None when it never lands a blow.
    pub first_hit: Option<Blow>,
    /// Up to three different enemies, in the order they first hit it.
    pub first_hit_by: Vec<Blow>,
    pub effects: Vec<Effect>,
    /// Tower it strikes if its side clears the field and it lives, and for how many points.
    pub tower: (Tower, i32),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Breach {
    pub unit: u16,
    pub row: u8,
    pub step: i32,
    pub tower: Tower,
    /// 0 while crossing the line means frenzy and not a blow at the tower.
    pub damage: i32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Preview {
    /// Same order as `Setup::units`.
    pub units: Vec<UnitPreview>,
    /// Per side: rows without anyone.
    pub open_rows: [Vec<u8>; 2],
    pub breaches: Vec<Breach>,
}

/// `towers` are the points both sides have now; `light` says how each side is assumed to hold its light.
pub fn preview(r: &Rules, setup: &Setup, towers: &[[i32; 3]; 2], light: [LightPlan; 2]) -> Preview {
    preview_with_pacts(r, setup, towers, light, Default::default())
}

/// Match-aware preview; standalone setups still use `preview`.
pub fn preview_with_pacts(r: &Rules, setup: &Setup, towers: &[[i32; 3]; 2], light: [LightPlan; 2], picks: [Vec<u8>; 2]) -> Preview {
    let n = setup.units.len();
    let mut b = Battle::new(r, setup);
    b.bind_pacts(r, picks);
    Side::BOTH.into_iter().for_each(|s| light[s.i()].start(&mut b, s));
    let mut units: Vec<UnitPreview> = (0..n)
        .map(|i| {
            let s = &setup.units[i];
            let foe = s.kind.side().foe().i();
            UnitPreview { first_hit: None, first_hit_by: vec![], effects: areas(r, &b, i), tower: (Tower::of_row(s.cell.row).standing(&towers[foe]), s.star as i32) }
        })
        .collect();
    let mut breaches = Vec::new();
    // Per unit: aim, step and place of the attack now under way.
    let mut aim: Vec<(Option<u16>, i32, V2)> = vec![(None, 0, V2::default()); n];
    let mut radius = vec![0; n];
    let mut ev = Vec::new();
    while !b.over {
        ev.clear();
        let input = Side::BOTH.map(|s| light[s.i()].aim(&b, s));
        b.step(r, &input, &mut ev);
        for e in &ev {
            // Somebody called up during the fight (a dream of the sleepwalker) is no part of the layout: nothing is said about him.
            let known = |u: u16| (u as usize) < n;
            let told = match *e {
                Event::AttackStart { unit, .. } | Event::LineCrossed { unit, .. } => known(unit),
                Event::LobThrown { by, .. } => known(by),
                Event::Intercepted { unit, by } | Event::Pushed { unit, by, .. } => known(unit) && known(by),
                // 契约自施的持续伤害不算对敌首击，也不应绘制指向自己的箭头。
                Event::Hit { by, to, .. } => by != to && known(by) && known(to),
                _ => true,
            };
            if !told {
                continue;
            }
            let blow = match *e {
                Event::AttackStart { unit, target, hit_in } => {
                    aim[unit as usize] = (target, b.tick + hit_in, b.units[unit as usize].pos);
                    continue;
                }
                Event::LobThrown { by, radius: size, .. } => {
                    radius[by as usize] = size;
                    continue;
                }
                Event::Intercepted { unit, by } => {
                    let hit = &mut units[by as usize].effects;
                    if let Some(f) = hit.iter_mut().find(|f| f.area == Area::Intercept && !f.units.contains(&unit)) {
                        f.units.push(unit);
                    }
                    continue;
                }
                Event::LineCrossed { unit, tower, damage, at } => {
                    let row = (at.y / crate::fx::CELL + 1) as u8;
                    breaches.push(Breach { unit, row, step: b.tick, tower, damage });
                    continue;
                }
                Event::Pushed { unit, by, from, .. } => Blow { by, to: unit, released: b.tick, lands: b.tick, from: b.units[by as usize].pos, at: from, cause: Cause::Ram, flank: false, meant_for: None, radius: 0 },
                Event::Hit { by, to, at, cause, .. } => {
                    let (target, released, from) = aim[by as usize];
                    let direct = cause == Cause::Shot;
                    Blow {
                        by,
                        to,
                        released: if cause == Cause::Ram { b.tick } else { released.min(b.tick) },
                        lands: b.tick,
                        from,
                        at,
                        cause,
                        flank: r.unit(b.units[by as usize].kind).class == Class::Flank,
                        meant_for: target.filter(|t| direct && *t != to),
                        radius: if cause == Cause::Lob { radius[by as usize] } else { 0 },
                    }
                }
                _ => continue,
            };
            let mine = &mut units[blow.by as usize].first_hit;
            *mine = mine.or(Some(blow));
            let theirs = &mut units[blow.to as usize].first_hit_by;
            if theirs.len() < 3 && theirs.iter().all(|x| x.by != blow.by) {
                theirs.push(blow);
            }
        }
    }
    let open = |side: Side| (1..=ROWS).filter(|row| !setup.units.iter().any(|s| s.kind.side() == side && s.cell.row == *row)).collect();
    Preview { units, open_rows: Side::BOTH.map(open), breaches }
}

/// With all towers whole.
pub fn preview_fresh(r: &Rules, setup: &Setup, light: [LightPlan; 2]) -> Preview {
    preview(r, setup, &[TOWERS; 2], light)
}

/// Areas on the ground around a unit at the start.
fn areas(r: &Rules, b: &Battle, i: usize) -> Vec<Effect> {
    let u = &b.units[i];
    let near = |dc: i32, dr: i32| {
        let (c, row) = (u.home.col as i32 + dc, u.home.row as i32 + dr);
        (1..=COLS as i32).contains(&c).then_some(())?;
        (1..=ROWS as i32).contains(&row).then_some(Cell::new(c as u8, row as u8))
    };
    match r.unit(u.kind).special {
        Trait::Heal { .. } => {
            let cells = (-1..=1).flat_map(|c| (-1..=1).map(move |w| (c, w))).filter(|x| *x != (0, 0)).filter_map(|(c, w)| near(c, w)).collect();
            vec![Effect { area: Area::Heal, cells, units: b.touching(i).into_iter().map(|n| n as u16).collect() }]
        }
        Trait::Intercept { .. } if r.intercept => {
            vec![Effect { area: Area::Intercept, cells: (-1..=1).filter_map(|w| near(0, w)).collect(), units: vec![] }]
        }
        _ => vec![],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::battle::Spawn;
    use crate::data::Kind::*;

    fn see(units: &[Spawn]) -> Preview {
        let s = Setup { units: units.to_vec(), side_towers: [2, 2], ..Setup::default() };
        preview_fresh(&Rules::default(), &s, [LightPlan::Ace; 2])
    }

    #[test]
    fn pact_preview_uses_the_confirmed_speed_and_leaves_standalone_setups_alone() {
        let mut r = Rules::default();
        r.tactics.pacts = crate::tactics::Config::factory().pacts;
        let rush = r.tactics.pacts.iter().position(|x| x.id == "rush_hour").unwrap() as u8;
        let units = vec![Spawn::new(Nut, 1, 2, 3), Spawn::new(Buckethead, 2, 1, 1)];
        let s = Setup { units, night: 2, side_towers: [2, 2], ..Setup::default() };
        let lights = [LightPlan::Ace; 2];
        let plain = preview_fresh(&r, &s, lights);
        let fast = preview_with_pacts(&r, &s, &[TOWERS; 2], lights, [vec![], vec![rush]]);
        assert!(fast.breaches[0].step < plain.breaches[0].step);
        assert_eq!(plain, preview_fresh(&r, &s, lights));
    }

    #[test]
    fn pact_self_damage_is_not_an_attack_arrow() {
        let mut r = crate::tactics::Config::factory().rules().unwrap();
        let burn = crate::tactics::Effect { kind: "status".into(), status: "burn".into(), value: 0, every: 0 };
        r.tactics.pacts[0].stages = vec![crate::tactics::Stage { duration: 0, effects: vec![burn] }];
        let units = vec![Spawn::new(Nut, 1, 2, 3), Spawn::new(Buckethead, 2, 1, 1)];
        let s = Setup { units, night: 2, side_towers: [2, 2], ..Setup::default() };
        let result = preview_with_pacts(&r, &s, &[TOWERS; 2], [LightPlan::Ace; 2], [vec![0], vec![0]]);
        for u in result.units {
            assert!(u.first_hit.iter().chain(&u.first_hit_by).all(|h| h.by != h.to));
        }
    }

    #[test]
    fn guests_called_up_in_the_fight_do_not_upset_a_preview() {
        let r = Rules::default();
        let mut units: Vec<Spawn> = (1..=4).map(|row| Spawn::new(crate::data::Kind::Normal, 5, 1, row)).collect();
        units.extend((1..=4).map(|row| Spawn::new(crate::data::Kind::Nut, 4, 1, row)));
        let s = Setup { units, side_towers: [2, 2], ..Setup::default() };
        let mut b = Battle::new(&r, &s);
        let mut ev = Vec::new();
        while !b.over {
            b.step(&r, &[Default::default(); 2], &mut ev);
        }
        assert!(b.units.len() > 8, "nobody was called up, so this shows nothing");
        assert_eq!(preview_fresh(&r, &s, [LightPlan::Still; 2]).units.len(), 8);
    }

    #[test]
    fn tells_first_blows_areas_open_rows_and_breaches() {
        let p = see(&[Spawn::new(Nut, 1, 2, 3), Spawn::new(Sunflower, 1, 3, 3), Spawn::new(Normal, 1, 1, 4), Spawn::new(Buckethead, 2, 1, 1), Spawn::new(Digger, 1, 1, 3)]);
        assert_eq!(p.open_rows, [vec![1, 2, 4, 5, 6, 7], vec![2, 5, 6, 7]]);
        assert_eq!(p.units[2].first_hit.map(|b| (b.to, b.cause)), Some((0, Cause::Melee)));
        assert_eq!(p.units[0].effects[0].cells, [Cell::new(2, 2), Cell::new(2, 3), Cell::new(2, 4)]);
        assert!(p.units[0].effects[0].units.contains(&2));
        assert_eq!(p.units[1].effects[0].cells.len(), 8);
        assert_eq!(p.units[1].effects[0].units, [0]);
        assert!(p.units[4].first_hit.is_some_and(|b| b.flank && b.to == 1));
        assert!(p.breaches.iter().any(|b| b.unit == 3 && b.row == 1 && b.tower == Tower::Upper));
        assert_eq!(p.units[3].tower, (Tower::Upper, 2));
    }

    #[test]
    fn names_the_body_that_stops_a_shot() {
        // Two cells behind the bucket, so the light covers the ace only.
        let mut lit = Spawn::new(Newspaper, 1, 3, 3);
        lit.ace = true;
        let p = see(&[Spawn::new(Pea, 1, 4, 3), Spawn::new(Buckethead, 1, 1, 3), lit]);
        let hit = p.units[0].first_hit.unwrap();
        assert_eq!((hit.to, hit.meant_for, hit.cause), (1, Some(2), Cause::Shot));
        // Without an ace the light rests on the first unit: 10 steps of wind-up at pace 1.35 make 7, raised to 8.
        assert!(hit.lands >= hit.released);
        assert_eq!(hit.released, 9);
    }
}
