use super::*;
use crate::board::{Cell, Tower, COLS, HEIGHT, MIDDLE, ROWS, TOWERS, WIDTH};
use crate::data::{Crossing, Kind, March};
use crate::fx::CELL;

mod pursuit;

fn u(kind: Kind, col: u8, row: u8) -> Spawn {
    Spawn::new(kind, 1, col, row)
}

struct Run {
    r: Rules,
    b: Battle,
    ev: Vec<(i32, Event)>,
}

impl Run {
    fn with(r: Rules, units: &[Spawn]) -> Run {
        let b = Battle::new(&r, &Setup { units: units.to_vec(), side_towers: [2, 2], ..Setup::default() });
        Run { r, b, ev: Vec::new() }
    }
    fn new(units: &[Spawn]) -> Run {
        Run::with(Rules::flat(), units)
    }
    /// Light parked in a far corner so it does not disturb the case under test.
    fn dark(mut self) -> Run {
        for i in 0..2 {
            self.b.lights[i].lost = true;
        }
        self.r.ace_dead_rate = 1000;
        self
    }
    fn go(mut self, steps: i32) -> Run {
        for _ in 0..steps {
            let mut ev = Vec::new();
            self.b.step(&self.r, &[Input::default(); 2], &mut ev);
            let t = self.b.tick;
            self.ev.extend(ev.into_iter().map(|e| (t, e)));
        }
        self
    }
    fn first<T>(&self, f: impl Fn(&Event) -> Option<T>) -> Option<(i32, T)> {
        self.ev.iter().find_map(|(t, e)| f(e).map(|x| (*t, x)))
    }
    fn first_target(&self, unit: u16) -> Option<u16> {
        self.first(|e| match e {
            Event::Hit { by, to, .. } if *by == unit => Some(*to),
            _ => None,
        })
        .map(|x| x.1)
    }
}

use Kind::*;

#[test]
fn attack_lands_after_its_windup_and_repeats_at_its_interval() {
    let run = Run::new(&[u(Pea, 1, 3), u(Buckethead, 1, 3)]).dark().go(70);
    let fired: Vec<i32> = run.ev.iter().filter(|(_, e)| matches!(e, Event::ShotFired { by: 0, .. })).map(|x| x.0).collect();
    assert_eq!(fired[..3], [11, 38, 65]);
    let (_, hit_in) = run.first(|e| if let Event::AttackStart { unit: 0, hit_in, .. } = e { Some(*hit_in) } else { None }).unwrap();
    assert_eq!(hit_in, 10);
}

#[test]
fn straight_shot_is_stopped_by_the_first_enemy_body() {
    // Lit digger-free case: the lit normal behind the bucket is preferred, but the bucket stops the pea.
    let mut run = Run::new(&[u(Pea, 4, 3), u(Buckethead, 1, 3), u(Normal, 2, 3)]);
    run.b.lights[0].lost = true;
    run.b.units[2].ace = true;
    let p = run.b.units[2].pos;
    run.b.lights[1].pos = p;
    run.b.lights[1].radius = CELL / 3;
    run.b.aims[1] = p;
    let run = run.go(40);
    let aimed = run.first(|e| if let Event::AttackStart { unit: 0, target, .. } = e { *target } else { None }).unwrap().1;
    assert_eq!((aimed, run.first_target(0)), (2, Some(1)));
}

/// Lights put on a spot by hand.
fn shine(run: &mut Run, side: Side, at: V2) {
    let i = side.i();
    (run.b.lights[i].pos, run.b.aims[i], run.b.lights[i].radius, run.b.lights[i].lost) = (at, at, mc(500), false);
}

fn targets(run: &Run, unit: u16) -> Vec<u16> {
    run.ev.iter().filter_map(|(_, e)| if let Event::AttackStart { unit: n, target: Some(t), .. } = e { (*n == unit).then_some(*t) } else { None }).collect()
}

#[test]
fn melee_pressure_beats_the_beam_only_for_the_shooter_under_attack() {
    for (shooter, guard, back) in [(Pea, Normal, Buckethead), (MelonPult, Normal, Buckethead), (Catapult, Nut, Frost)] {
        let side = shooter.side();
        let mut run = Run::new(&[Spawn::new(shooter, 3, 1, 4), u(guard, 1, 4), u(back, 3, 6), u(shooter, 2, 3)]).dark();
        let mark = run.b.units[2].pos;
        shine(&mut run, side, mark);
        run.b.units[2].stun = 999;
        let mut run = run.go(2);
        assert_eq!(run.b.pointed[side.i()], 2);
        assert_eq!(run.b.units[1].target, 0, "{shooter:?}: genuinely engaged");
        assert_eq!(run.b.units[0].target, 1, "{shooter:?}: defend during windup");
        assert_eq!(run.b.units[3].target, 2, "{shooter:?}: free shooter follows");
        assert_eq!(run.b.auto_aim(&run.r, 0), Some(run.b.units[1].pos));
        assert!(!run.b.sight(&run.r, 0, 2).unwrap().reach);
        assert!(run.b.sight(&run.r, 3, 2).unwrap().reach);
        let prior_wind = run.b.units[0].wind;
        run.b.units[1].stun = 100;
        let mut run = run.go(1);
        assert_eq!(run.b.units[0].target, 2);
        assert_eq!(run.b.units[0].wind, prior_wind - 1);
        assert_eq!(run.b.auto_aim(&run.r, 0), Some(mark));
        (run.b.units[0].taunt, run.b.units[0].taunt_by) = (50, 1);
        let run = run.go(1);
        assert_eq!(run.b.units[0].target, 1);
        assert!(!run.b.sight(&run.r, 0, 2).unwrap().reach);
    }
}

#[test]
fn stale_melee_target_or_a_different_duel_does_not_bind_a_shooter() {
    let mut run = Run::new(&[u(Pea, 1, 4), u(Normal, 1, 4), u(Buckethead, 3, 5), u(Nut, 1, 3)]).dark();
    let point = run.b.units[2].pos;
    shine(&mut run, Side::Plants, point);
    run.b.units[1].target = 3;
    run.b.units[1].wind = 10;
    let mut run = run.go(1);
    assert_eq!(run.b.units[0].target, 2);
    run.b.units[1].target = 0;
    run.b.units[1].pos = run.b.units[1].pos.add(V2::mc(2100, 0));
    let run = run.go(1);
    assert_eq!(run.b.units[0].target, 2);
}

#[test]
fn a_light_on_an_enemy_turns_the_shooters_with_their_next_shot() {
    // Two sleepers in different rows; the near one is the natural target.
    let mut run = Run::new(&[u(Pea, 3, 3), u(Buckethead, 1, 3), u(Buckethead, 2, 5)]).dark();
    for z in [1, 2] {
        run.b.units[z].stun = 9999;
    }
    let mut run = run.go(30);
    assert_eq!(targets(&run, 0), [1, 1]);
    let far = run.b.units[2].pos;
    shine(&mut run, Side::Plants, far);
    let now = run.b.tick;
    let mut run = run.go(80);
    assert!(run.b.units[2].marked && !run.b.units[2].lit && !run.b.units[1].marked);
    assert_eq!(targets(&run, 0)[2..], [2, 2, 2], "every shot after the light goes there");
    let called: Vec<i32> = run.ev.iter().filter(|(_, e)| *e == Event::Called { unit: 0, target: 2 }).map(|x| x.0).collect();
    assert!(called.len() == 1 && called[0] - now <= 27, "told once, within one interval: {called:?}");
    // The light moves on and the shooter goes back to the nearest.
    shine(&mut run, Side::Plants, V2::default());
    let run = run.go(40);
    assert_eq!(targets(&run, 0).last(), Some(&1));
    assert!(run.ev.iter().any(|(_, e)| *e == Event::Marked { unit: 2, on: false }));
}

#[test]
fn the_shot_under_way_goes_to_the_one_just_pointed_at() {
    let mut run = Run::new(&[u(Pea, 3, 3), u(Buckethead, 1, 3), u(Buckethead, 2, 5)]).dark();
    (run.b.units[1].stun, run.b.units[2].stun) = (9999, 9999);
    let mut run = run.go(5);
    assert!(run.b.units[0].wind > 0 && run.b.units[0].target == 1);
    let at = run.b.units[2].pos;
    shine(&mut run, Side::Plants, at);
    let run = run.go(1);
    assert_eq!((run.b.units[0].target, run.b.units[0].face), (2, at.sub(run.b.units[0].pos).with_len(1000)));
    assert_eq!(run.go(30).first_target(0), Some(2));
}

#[test]
fn the_whole_team_goes_for_the_one_closest_to_the_centre_of_the_light() {
    let mut run = Run::new(&[u(Pea, 3, 3), u(Frost, 3, 5), u(Normal, 1, 3), u(Normal, 1, 4), u(Normal, 1, 5)]).dark();
    for z in 2..5 {
        run.b.units[z].stun = 9999;
    }
    let point = |run: &mut Run, y: i32| {
        let at = V2::new(run.b.units[3].pos.x, mc(y));
        shine(run, Side::Plants, at);
        run.b.lights[0].radius = mc(1100);
        run.b.step(&run.r, &Default::default(), &mut Vec::new());
        let marked: Vec<u16> = (2..5).filter(|n| run.b.units[*n as usize].marked).collect();
        assert_eq!(marked, [run.b.pointed[0]]);
        run.b.pointed[0]
    };
    // Rows 3, 4 and 5 have their middle at 2.5, 3.5 and 4.5.
    assert_eq!(point(&mut run, 3400), 3);
    assert_eq!(point(&mut run, 3100), 3, "0.2 closer is not enough");
    assert_eq!(point(&mut run, 3090), 3);
    assert_eq!(point(&mut run, 2870), 2, "0.26 closer is");
    assert_eq!(point(&mut run, 3100), 2, "and he is kept in turn");
    let run = run.go(60);
    assert_eq!((targets(&run, 0).last(), targets(&run, 1).last()), (Some(&2), Some(&2)));
}

#[test]
fn the_own_light_goes_before_the_one_the_enemy_holds_over_himself() {
    let mut run = Run::new(&[u(Pea, 3, 3), u(Buckethead, 1, 2), u(Buckethead, 1, 4), u(Buckethead, 1, 3)]).dark();
    for z in 1..4 {
        run.b.units[z].stun = 9999;
    }
    let (a, b) = (run.b.units[1].pos, run.b.units[2].pos);
    shine(&mut run, Side::Zombies, a);
    let mut run = run.go(40);
    assert_eq!(targets(&run, 0).last(), Some(&1), "lured by his own light");
    shine(&mut run, Side::Plants, b);
    let run = run.go(40);
    assert!(run.b.units[1].lit && run.b.units[2].marked);
    assert_eq!(targets(&run, 0).last(), Some(&2));
}

#[test]
fn held_and_taunted_zombies_do_not_hear_their_own_side_but_can_be_lured() {
    let last = |held: bool, side: Side| {
        let mut run = Run::new(&[u(Nut, 1, 3), u(Pea, 1, 5), u(Normal, 1, 2)]).dark().go(40);
        assert_eq!(run.b.units[2].held_by, 0);
        if !held {
            (run.b.units[2].held_by, run.b.units[2].turned, run.b.units[2].taunt, run.b.units[2].taunt_by) = (NONE, true, 9999, 0);
        }
        run.b.units[1].pos = run.b.units[2].pos.add(V2::mc(1000, -500));
        let at = run.b.units[1].pos;
        shine(&mut run, side, at);
        *targets(&run.go(60), 2).last().unwrap()
    };
    assert_eq!([last(true, Side::Zombies), last(false, Side::Zombies)], [0, 0]);
    assert_eq!([last(true, Side::Plants), last(false, Side::Plants)], [1, 1]);
}

#[test]
fn sights_tell_who_can_reach_and_who_is_in_the_way() {
    let run = Run::new(&[u(Pea, 4, 3), u(Pea, 3, 6), u(Nut, 1, 3), u(Sunflower, 5, 3), u(Buckethead, 1, 3), u(Newspaper, 2, 3)]).dark();
    let s = run.b.sights(&run.r, 5);
    assert_eq!(s.iter().map(|x| (x.unit, x.reach, x.blocked_by)).collect::<Vec<_>>(), [(0, true, Some(4)), (1, true, None), (2, false, None)]);
    assert_eq!(run.b.pointed_from(&run.r, Side::Plants, run.b.units[5].pos), Some(5));
    assert_eq!(run.b.pointed_from(&run.r, Side::Plants, V2::default()), None);
}

#[test]
fn a_flare_lights_and_shields_its_three_rows_once_and_slows_enemies() {
    let r = Rules::flat();
    let units = vec![Spawn::new(Kind::Nut, 1, 1, 1), Spawn::new(Kind::Nut, 1, 1, 7), Spawn::new(Kind::Normal, 1, 5, 2), Spawn::new(Kind::Normal, 1, 5, 6)];
    let mut b = Battle::new(&r, &Setup { units: units.clone(), side_towers: [2, 1], zombie_towers_broken: [true, false], ..Setup::default() });
    let mut ev = Vec::new();
    // Both ask for the upper one; that of the zombies is broken.
    let go = Input { mouse: Some(V2::new(5000, 6500)), flare: Some(0), ..Input::default() };
    b.step(&r, &[go, go], &mut ev);
    assert_eq!(ev.iter().filter(|e| matches!(e, Event::Flare { .. })).count(), 1);
    assert!(b.units[0].lit && b.units[0].shield > 0 && b.units[1].shield == 0);
    assert!(b.slowed(&r, 2) >= r.flare_slow && b.slowed(&r, 3) == 0);
    for _ in 0..r.flare_steps + 5 {
        b.step(&r, &[go, Input::default()], &mut ev);
    }
    assert_eq!((b.flares, ev.iter().filter(|e| matches!(e, Event::Flare { .. })).count()), ([[-1, 0], [-1, 0]], 1));
}

/// A plant, a target far away that stands still, and the plants' light on him from the start.
fn three_lights(broken: [bool; 2]) -> (Rules, Battle) {
    let r = Rules { mark_hurt: 1250, expose_hurt: 1600, beam_hurt: 150, beam_lock_hurt: 350, beam_rate: 150, beam_guard: 100, dawn: 99_999, ..Rules::flat() };
    let units = vec![Spawn::new(Sunflower, 1, 1, 1), Spawn::new(Sunflower, 1, 5, 7), Spawn::new(Buckethead, 1, 3, 4)];
    let mut b = Battle::new(&r, &Setup { units, side_towers: [2, 2], plant_towers_broken: broken, ..Setup::default() });
    b.units[2].stun = 99_999;
    b.lights[1].lost = true;
    b.lights[0].pos = b.units[2].pos;
    (r, b)
}
fn hold_light(r: &Rules, b: &mut Battle, at: V2, steps: i32) {
    (0..steps).for_each(|_| b.step(r, &[Input::light(at), Input::default()], &mut Vec::new()));
}

#[test]
fn the_hand_on_somebody_means_him_and_nobody_who_stands_closer_to_the_light() {
    let r = Rules::flat();
    let units = vec![Spawn::new(Pea, 1, 1, 3), Spawn::new(Buckethead, 1, 2, 3), Spawn::new(Buckethead, 1, 2, 4)];
    let mut b = Battle::new(&r, &Setup { units, side_towers: [2, 2], ..Setup::default() });
    b.lights[1].lost = true;
    b.units[2].pos = b.units[1].pos.add(V2::mc(0, 300));
    (b.units[1].stun, b.units[2].stun) = (99, 99);
    let at = b.units[1].pos;
    b.lights[0].pos = at;
    b.step(&r, &[Input::light(at), Input::default()], &mut Vec::new());
    assert_eq!((b.pointed[0], b.held[0]), (1, 1));
    // The mouse is a little off, as the drawn body is; who is meant decides all the same.
    let hand = Input { on: Some(2), ..Input::light(at) };
    (0..5).for_each(|_| b.step(&r, &[hand, Input::default()], &mut Vec::new()));
    assert_eq!((b.pointed[0], b.held[0], b.lights[0].pos), (2, 2, b.units[2].pos));
}

#[test]
fn three_seconds_of_light_call_the_side_lights_and_half_a_second_away_lets_them_go() {
    let (r, mut b) = three_lights([false; 2]);
    let him = b.units[2].pos;
    hold_light(&r, &mut b, him, 89);
    assert_eq!((b.held[0], b.locked[0]), (2, 89));
    assert!(b.beams[0].iter().all(|x| x.state == BeamState::Roam));
    hold_light(&r, &mut b, him, 1);
    assert!(b.beams[0].iter().all(|x| x.state == BeamState::Fly));
    hold_light(&r, &mut b, him, 58);
    assert!(b.beams[0].iter().all(|x| x.state == BeamState::Fly));
    hold_light(&r, &mut b, him, 1);
    assert!(b.beams[0].iter().all(|x| x.state == BeamState::Lock && x.pos == him));
    assert_eq!(b.hurt_by_lights(&r, 2), 2300);
    assert_eq!(Battle::load(&b.save()).unwrap(), b);
    // Away and back within half a second is forgiven.
    let off = him.add(V2::mc(0, 2500));
    let mut slip = 0;
    while b.away[0] < r.lock_slip {
        hold_light(&r, &mut b, off, 1);
        slip += 1;
        assert!(slip < 40 && b.beams[0].iter().all(|x| x.state == BeamState::Lock));
    }
    let mut back = b.clone();
    back.lights[0].pos = him;
    hold_light(&r, &mut back, him, 1);
    assert!(back.locked[0] > r.lock_steps && back.beams[0].iter().all(|x| x.state == BeamState::Lock));
    hold_light(&r, &mut b, off, 1);
    assert!(b.locked[0] == 0 && b.beams[0].iter().all(|x| x.state == BeamState::Roam));
}

#[test]
fn a_friend_held_by_all_three_lights_is_faster_and_tougher() {
    let (r, mut b) = three_lights([false; 2]);
    let at = b.units[0].pos;
    b.lights[0].pos = at;
    hold_light(&r, &mut b, at, 150);
    assert_eq!((b.held[0], b.beams_on(Side::Plants, 0)), (0, (2, 2)));
    assert_eq!(b.rate(&r, 0), r.lit_rate + 300);
    let mut ev = Vec::new();
    b.land(&r, &[Blow { by: 2, to: 0, amount: 1000, dir: V2::mc(-1000, 0), cause: Cause::Lob }], &mut ev);
    assert!(ev.iter().any(|e| matches!(e, Event::Hit { to: 0, lost, .. } if *lost == r.lit_guard - 200)), "{ev:?}");
}

#[test]
fn a_broken_tower_has_no_light_and_a_flare_puts_it_out_for_eight_seconds() {
    let (r, mut b) = three_lights([true, false]);
    let him = b.units[2].pos;
    hold_light(&r, &mut b, him, 160);
    assert_eq!((b.beams[0][0].state, b.beams[0][1].state), (BeamState::Off, BeamState::Lock));
    assert_eq!(b.hurt_by_lights(&r, 2), 1950);
    let flare = Input { flare: Some(1), ..Input::light(him) };
    b.step(&r, &[flare, Input::default()], &mut Vec::new());
    assert_eq!(b.hurt_by_lights(&r, 2), 1600);
    hold_light(&r, &mut b, him, 238);
    assert_eq!(b.beams[0][1].state, BeamState::Off);
    hold_light(&r, &mut b, him, 1);
    // Back again, and at once on its way.
    assert_eq!((b.beams[0][0].state, b.beams[0][1].state), (BeamState::Off, BeamState::Fly));
}

#[test]
fn side_lights_wander_over_both_halves_at_two_cells_a_second_and_the_same_again_every_time() {
    let run = |reload: bool| {
        let (r, mut b) = three_lights([false; 2]);
        b.lights[0].lost = true;
        let mut seen = Vec::new();
        for t in 0..900 {
            b.step(&r, &Default::default(), &mut Vec::new());
            if reload && t % 50 == 0 {
                b = Battle::load(&b.save()).unwrap();
            }
            seen.push(b.beams);
        }
        seen
    };
    let seen = run(false);
    assert_eq!(seen, run(true));
    for side in 0..2 {
        for tower in 0..2 {
            let way: Vec<V2> = seen.iter().map(|x| x[side][tower].pos).collect();
            let home = way.iter().filter(|p| p.x < WIDTH / 2).count();
            assert!((225..=675).contains(&home), "{home}");
            assert!(way.iter().all(|p| p.x > 0 && p.x < WIDTH && p.y > 0 && p.y < HEIGHT));
            let long: i64 = way.windows(2).map(|w| w[1].sub(w[0]).len() as i64).sum();
            assert!((45..=60).contains(&(long / CELL as i64)), "{}", long / CELL as i64);
        }
    }
}

#[test]
fn light_stores_a_second_skill_and_each_one_costs_a_whole() {
    let r = Rules::flat();
    let mut b = Battle::new(&r, &Setup { units: vec![Spawn::new(Pea, 3, 1, 3), Spawn::new(Normal, 1, 1, 3)], side_towers: [2, 2], ..Setup::default() });
    b.units[0].lit = true;
    b.gain(&r, 0, 99_999);
    assert_eq!(b.units[0].energy, 2 * r.energy_full);
    b.units[0].lit = false;
    b.gain(&r, 0, 50);
    assert_eq!(b.units[0].energy, 2 * r.energy_full, "leaving the light takes nothing away");
    b.lights[0].lost = true;
    let mut casts = 0;
    while casts == 0 {
        let mut ev = Vec::new();
        b.step(&r, &Default::default(), &mut ev);
        casts += ev.iter().filter(|e| matches!(e, Event::Cast { unit: 0, .. })).count();
        assert!(b.tick < 200);
    }
    assert_eq!(b.units[0].energy, r.energy_full);
    b.units[0].energy = 0;
    b.gain(&r, 0, 99_999);
    assert_eq!(b.units[0].energy, r.energy_full, "in the dark there is no second one");
}

#[test]
fn a_charger_with_nobody_ahead_goes_for_the_closest_row_and_rams_somebody() {
    let rammed = |units: &[Spawn]| {
        let run = Run::new(units).dark().go(75 + 90);
        run.first(|e| if let Event::ChargeEnd { rammed, .. } = e { Some(*rammed) } else { None }).map(|x| x.1)
    };
    assert_eq!(rammed(&[u(Charger, 1, 3), u(Sunflower, 3, 5), u(Nut, 1, 7)]), Some(Some(1)));
    // Somebody ahead in his own row: straight on.
    assert_eq!(rammed(&[u(Charger, 1, 3), u(Nut, 1, 2), u(Sunflower, 5, 3)]), Some(Some(2)));
    // Nobody ahead at all: straight on in his row.
    let mut run = Run::new(&[u(Charger, 1, 3), u(Sunflower, 1, 6)]).dark();
    run.b.units[1].pos = run.b.units[0].pos.add(V2::mc(1500, 2500));
    let y = run.b.units[0].pos.y;
    let run = run.go(75 + 20);
    assert!(run.b.units[0].charging && run.b.units[0].pos.y == y);
}

#[test]
fn a_marked_enemy_gets_no_help_from_the_light_and_its_death_does_not_put_it_out() {
    let mut run = Run::new(&[u(Pea, 3, 3), u(Buckethead, 1, 3)]).dark();
    let at = run.b.units[1].pos;
    shine(&mut run, Side::Plants, at);
    run.b.units[1].stun = 9999;
    let mut run = run.go(2);
    assert!(run.b.units[1].marked && run.b.rate(&run.r, 1) == 1000);
    run.b.land(&run.r, &[Blow { by: 0, to: 1, amount: 1000, dir: V2::new(1000, 0), cause: Cause::Shot }], &mut Vec::new());
    assert_eq!(run.b.units[1].max_armor - run.b.units[1].armor, 1000);
    run.b.units[1].hp = 0;
    let run = run.go(1);
    assert_eq!((run.b.lights[0].out, run.b.units[1].marked), (0, false));
}

#[test]
fn melee_heeds_a_light_from_one_and_a_half_cells_only_even_after_turning() {
    // The zombies' light on a pea beside the nut their friend is gnawing at.
    let near = |gap: i32| {
        let mut run = Run::new(&[u(Nut, 1, 3), u(Pea, 1, 4), u(Normal, 1, 3)]).dark().go(40);
        assert_eq!(targets(&run, 2)[0], 0);
        run.b.units[1].pos = run.b.units[2].pos.add(V2::new(0, mc(gap)));
        let at = run.b.units[1].pos;
        shine(&mut run, Side::Zombies, at);
        let run = run.go(60);
        (*targets(&run, 2).last().unwrap(), run.ev.iter().any(|(_, e)| *e == Event::Called { unit: 2, target: 1 }))
    };
    assert_eq!((near(1400), near(1700)), ((1, true), (0, false)));
    let mut run = Run::new(&[u(Nut, 4, 3), u(Pea, 5, 6), u(Normal, 1, 2)]).dark();
    (run.b.units[2].turned, run.b.units[2].pos) = (true, run.b.units[0].pos.add(V2::mc(0, -2000)));
    let far = run.b.units[1].pos;
    shine(&mut run, Side::Zombies, far);
    assert_eq!(targets(&run.go(80), 2)[0], 0, "no running across the board");
}

#[test]
fn a_lob_goes_for_the_marked_one_and_bodies_still_stop_a_straight_shot() {
    let mut run = Run::new(&[u(Nut, 1, 3), u(Pea, 5, 3), u(Catapult, 2, 3)]).dark();
    let nut = run.b.units[0].pos;
    shine(&mut run, Side::Zombies, nut);
    let run = run.go(24);
    assert_eq!(run.first(|e| if let Event::LobThrown { to, .. } = e { Some(*to) } else { None }).unwrap().1, nut);
    let mut run = Run::new(&[u(Pea, 4, 3), u(Buckethead, 1, 3), u(Newspaper, 3, 3)]).dark();
    let at = run.b.units[2].pos;
    shine(&mut run, Side::Plants, at);
    let run = run.go(20);
    assert_eq!((targets(&run, 0)[0], run.first_target(0)), (2, Some(1)));
}

#[test]
fn friends_do_not_stop_shots() {
    let run = Run::new(&[u(Pea, 3, 3), u(Nut, 1, 3), u(Buckethead, 1, 3)]).dark().go(30);
    assert_eq!(run.first_target(0), Some(2));
}

#[test]
fn shooter_aims_at_the_nearest_and_same_row_wins_a_tie() {
    let run = Run::new(&[u(Pea, 2, 3), u(Buckethead, 2, 2), u(Buckethead, 1, 4)]).dark().go(25);
    assert_eq!(run.first_target(0), Some(2));
    let mut run = Run::new(&[u(Pea, 1, 3), u(Buckethead, 1, 2), u(Buckethead, 2, 3)]).dark();
    run.b.units[2].pos = run.b.units[0].pos.add(V2::new(CELL, 0));
    run.b.units[1].pos = run.b.units[0].pos.add(V2::new(0, -CELL));
    assert_eq!(run.b.nearest(0, i32::MAX, false), Some(2));
}

#[test]
fn pea_builds_up_on_one_target_and_starts_over_on_another() {
    let mut run = Run::new(&[u(Pea, 1, 3), u(Gargantuar, 1, 3)]).dark();
    run.b.units[0].hp = 1_000_000;
    let run = run.go(400);
    let hits: Vec<i32> = run.ev.iter().filter_map(|(_, e)| if let Event::Hit { by: 0, lost, back: false, .. } = e { Some(*lost) } else { None }).collect();
    assert_eq!(hits[..3], [930, 967, 1004]);
    assert_eq!(*hits.iter().max().unwrap(), 1302);
}

#[test]
fn frost_slows_walking_and_attacks() {
    let calm = Rules { crossing: Crossing::Nothing, ..Rules::flat() };
    let run = Run::with(calm, &[u(Frost, 5, 3), u(Buckethead, 1, 3)]).dark().go(60);
    let i = 1;
    assert!(run.b.units[i].slow_t > 0);
    assert_eq!(run.b.rate(&run.r, i), 700);
}

#[test]
fn sunflower_heals_touching_friends_only() {
    let mut run = Run::new(&[u(Sunflower, 4, 3), u(Nut, 3, 2), u(Nut, 2, 3), u(Digger, 5, 5)]).dark();
    run.b.units[1].hp -= 1000;
    run.b.units[2].hp -= 1000;
    let run = run.go(12);
    let nut = run.b.units[1].max_hp;
    assert_eq!((run.b.units[1].hp, run.b.units[2].hp), (nut - 660, nut - 1000));
}

#[test]
fn zombie_walks_its_row_and_waits_behind_a_friend() {
    let run = Run::new(&[u(Nut, 1, 3), u(Buckethead, 1, 3), u(Normal, 2, 3)]).dark().go(90);
    let (a, b) = (&run.b.units[1], &run.b.units[2]);
    assert_eq!(a.pos.y, b.pos.y);
    assert!(b.pos.x - a.pos.x >= 2 * mc(run.r.body) - 1);
    assert_eq!(b.dealt, 0);
}

#[test]
fn empty_row_leads_behind_the_neighbours() {
    // Row 2 is empty, a pea stands deep in row 3: the normal walks past it and bites from behind.
    let old = Rules { march: March::PastNeighbours, ..Rules::flat() };
    let mut run = Run::with(old, &[u(Pea, 4, 3), u(Normal, 1, 2)]).dark();
    run.b.units[1].hp = 1_000_000;
    let run = run.go(400);
    let (_, back) = run.first(|e| if let Event::Hit { by: 1, back, .. } = e { Some(*back) } else { None }).unwrap();
    let deepest = run.b.units[1].pos.x;
    assert!(deepest < Cell::new(4, 3).center(Side::Plants).x, "{deepest}");
    assert!(back || run.b.units[0].face.x < 0);
}

#[test]
fn march_depth_depends_on_the_neighbouring_rows() {
    let units = [u(Nut, 2, 3), u(Pea, 5, 5), u(Normal, 1, 2)];
    let far = |m: March| {
        let r = Rules { march: m, intercept: false, ..Rules::flat() };
        let mut run = Run::with(r, &units).dark();
        run.b.units[1].atk = 0;
        let run = run.go(400);
        run.first(|e| if let Event::AttackStart { unit: 2, .. } = e { Some(()) } else { None }).map(|x| x.0)
    };
    let (near, all, once) = (far(March::PastNeighbours).unwrap(), far(March::PastAll).unwrap(), far(March::TurnAtOnce).unwrap());
    assert!(once < near && near < all, "{once} {near} {all}");
}

#[test]
fn nut_intercepts_walkers_in_both_neighbouring_rows() {
    let mut run = Run::new(&[u(Nut, 2, 3), u(Pea, 5, 2), u(Normal, 2, 2), u(Normal, 2, 4)]).dark();
    run.b.units[2].hp = 1_000_000;
    let run = run.go(120);
    assert_eq!((run.b.units[2].held_by, run.b.units[3].held_by), (0, 0));
    assert_eq!(run.first_target(2), Some(0));
    let r = Rules { intercept: false, ..Rules::flat() };
    let mut run = Run::with(r, &[u(Nut, 2, 3), u(Pea, 5, 2), u(Normal, 2, 2)]).dark();
    run.b.units[2].hp = 1_000_000;
    let run = run.go(300);
    assert_eq!(run.first_target(2), Some(1));
}

#[test]
fn gatekeeper_answers_every_new_melee_unit_from_its_real_stopping_distance() {
    for foe in [MothCatcher, DrumZombie, SickleZombie, LanternGuard, FrostSmith, BellRunner, Gargantuar] {
        for row in [1, MIDDLE, ROWS] {
            let mut run = Run::with(Rules::default(), &[u(Nut, COLS, row), u(foe, 1, row)]).dark();
            let start = run.b.units[0].pos;
            // Let the walker arrive and land the first hit. The defender must acquire it unaided.
            run.b.units[0].wait = 440_000;
            let run = run.go(570);
            assert_eq!(run.first_target(1), Some(0), "{foe:?} never reached the gate");
            assert_eq!(run.first_target(0), Some(1), "walnut ignored {foe:?}, row {row}");
            assert_eq!(run.b.units[0].pos, start);
        }
    }
}

#[test]
fn night_lights_grow_in_two_stages_but_do_not_repair_broken_towers() {
    let r = Rules::default();
    for (night, radius, beam) in [(1, 1100, 800), (3, 1100, 800), (4, 1300, 950), (7, 1300, 950), (8, 1500, 1100), (30, 1500, 1100)] {
        let b = Battle::new(&r, &Setup { night, side_towers: [2, 1], zombie_towers_broken: [true, false], ..Setup::default() });
        assert_eq!(b.lights[0].radius, mc(radius));
        assert_eq!(b.lights[1].radius, mc(radius - r.light_per_tower));
        assert_eq!(b.beams[1][1].radius, mc(beam));
        assert!(!b.beams[1][0].on());
        assert_eq!(Battle::load(&b.save()).unwrap(), b);
    }
}

#[test]
fn late_march_matches_setup_join_restar_and_saved_battle() {
    let r = Rules::default();
    let mut before = 0;
    for night in [1, 4, 8] {
        let spawn = Spawn::new(Buckethead, 4, COLS, ROWS);
        let mut b = Battle::new(&r, &Setup { night, units: vec![spawn], ..Setup::default() });
        let mut ev = vec![];
        let n = b.join(&r, &Spawn { star: 1, ..spawn }, V2::default(), &mut ev);
        b.restar(&r, n, 4);
        let start = &b.units[0];
        assert!(start.max_hp > before);
        assert_eq!((start.max_hp, start.max_armor), (b.units[1].max_hp, b.units[1].max_armor));
        before = start.max_hp;
        assert_eq!(Battle::load(&b.save()).unwrap(), b);
    }
}

#[test]
fn heavy_shot_reaches_the_opposite_corner_across_the_whole_garden() {
    let mut run = full(3, u(Pea, COLS, 1), &[u(Buckethead, COLS, ROWS)]);
    run.b.units[1].stun = 500;
    let run = run.go(75);
    assert_eq!(run.first_target(0), Some(1));
}

#[test]
fn intercept_ignores_chargers_and_those_already_fighting() {
    let run = Run::new(&[u(Nut, 1, 3), u(Pea, 5, 2), u(Charger, 1, 2)]).dark().go(75 + 45);
    assert!(run.b.units[2].pos.x < crate::board::LINE_X - CELL);
    let run = Run::new(&[u(Nut, 1, 3), u(Nut, 1, 2), u(Normal, 1, 2)]).dark().go(60);
    assert_eq!(run.first_target(2), Some(1));
}

#[test]
fn charger_waits_then_pushes_two_cells_or_stuns_both_on_a_crash() {
    let run = Run::new(&[u(Nut, 1, 3), u(Charger, 3, 3)]).dark().go(74);
    assert_eq!(run.b.units[1].pos, Cell::new(3, 3).center(Side::Zombies));
    let run = run.go(60);
    assert_eq!(run.b.units[0].pos.x, Cell::new(3, 3).center(Side::Plants).x);
    let run = Run::new(&[u(Nut, 1, 3), u(Pea, 2, 3), u(Charger, 3, 3)]).dark().go(75 + 60);
    let stunned: Vec<u16> = run.ev.iter().filter_map(|(_, e)| if let Event::Stunned { unit, steps: 24 } = e { Some(*unit) } else { None }).collect();
    assert_eq!(stunned, [0, 1]);
}

#[test]
fn a_bracing_charger_can_be_hit_frozen_and_pushed() {
    let start = |run: &Run| run.first(|e| matches!(e, Event::ChargeStart { .. }).then_some(())).map(|x| x.0);
    let run = Run::new(&[u(Pea, 3, 3), u(Charger, 2, 3)]).dark().go(76);
    assert!(run.ev.iter().any(|(t, e)| *t == 1 && matches!(e, Event::ChargeBrace { unit: 1, steps: 75 })));
    assert!(run.b.units[1].taken > 0 && start(&run) == Some(75));
    let mut run = Run::new(&[u(Nut, 5, 3), u(Charger, 2, 3)]).dark().go(10);
    run.b.stun(&run.r, 1, 30, &mut Vec::new());
    run.b.shove(&run.r, 1, V2::new(1000, 0), 1000, 0, &mut Vec::new());
    let run = run.go(130);
    // Thirty steps frozen are thirty steps later; the push itself falls into them.
    assert!((104..=106).contains(&start(&run).unwrap()), "{:?}", start(&run));
}

#[test]
fn the_light_follows_the_hand_during_an_ultimate_too() {
    let mut run = full(5, u(Pea, 5, 3), &[u(Buckethead, 1, 3)]);
    (run.b.units[0].energy, run.b.units[0].ult, run.b.lights[0].lost) = (0, 1, false);
    let (before, there) = (run.b.lights[0].pos, V2::mc(9000, 500));
    let mut strokes = 0;
    for t in 0..100 {
        let mut ev = Vec::new();
        // The mouse leaves for the far corner once the ultimate runs.
        let far = Input { mouse: Some(if t < 3 { before } else { there }), ..Input::default() };
        run.b.step(&run.r, &[far, Input::default()], &mut ev);
        strokes += ev.iter().filter(|e| matches!(e, Event::UltStroke { .. })).count();
    }
    assert!(strokes > 20 && run.b.lights[0].pos == there, "{strokes}");
}

#[test]
fn digger_comes_up_behind_the_last_enemy_of_its_row_and_hits_its_back() {
    let run = Run::new(&[u(Nut, 1, 3), u(Pea, COLS - 1, 3), u(Pea, COLS, 1), u(Digger, 2, 3)]).dark().go(140);
    let (t, at) = run.first(|e| if let Event::Emerge { at, .. } = e { Some(*at) } else { None }).unwrap();
    assert_eq!((t, at.x), (60, -mc(400)));
    assert_eq!(run.first_target(3), Some(1));
    let run = Run::new(&[u(Pea, 5, 1), u(Digger, 2, 4)]).dark().go(5);
    assert_eq!(super::target::row_of(run.b.units[1].tunnel), 1);
}

#[test]
fn a_light_that_stays_on_one_enemy_burns_through_and_fades_within_a_second() {
    let mut run = Run::new(&[u(Pea, 5, 3), u(Buckethead, 3, 3), u(Buckethead, 1, 7)]);
    run.b.lights[1].lost = true;
    run.r = Rules { mark_hurt: 1250, expose_hurt: 2300, expose_steps: 60, ..run.r };
    for n in [1, 2] {
        run.b.units[n].stun = 9999;
    }
    let hold = |run: &mut Run, n: usize, steps: i32| {
        for _ in 0..steps {
            let hand = Input { mouse: Some(run.b.units[n].pos), ..Input::default() };
            run.b.step(&run.r, &[hand, Input::default()], &mut Vec::new());
        }
    };
    (run.b.lights[0].pos, run.b.aims[0]) = (run.b.units[1].pos, run.b.units[1].pos);
    hold(&mut run, 1, 30);
    assert_eq!((run.b.units[1].exposed, run.r.hurt_by_light(true, 30)), (30, 1775));
    hold(&mut run, 1, 60);
    assert_eq!((run.b.units[1].exposed, run.r.hurt_by_light(true, 60)), (60, 2300));
    let mut ev = Vec::new();
    run.b.land(&run.r, &[Blow { by: 2, to: 1, amount: 1000, dir: V2::mc(1000, 0), cause: Cause::Lob }], &mut ev);
    assert!(ev.iter().any(|e| matches!(e, Event::Hit { to: 1, lost, armor, .. } if lost + armor == 2300)), "{ev:?}");
    assert_eq!(Battle::load(&run.b.save()).unwrap(), run.b);
    // The next one starts from nothing, and the first is whole again a second after the light has left him.
    while run.b.units[1].marked {
        hold(&mut run, 2, 1);
    }
    assert_eq!(run.b.units[2].exposed, 0);
    hold(&mut run, 2, 30);
    assert_eq!((run.b.units[1].exposed, run.r.hurt_by_light(false, 0)), (0, 1000));
}

/// Seconds until `n` friends in different rows have felled one enemy of their star, and what life they keep. The light stays
/// on the enemy, or on the first of them. Nobody has an ultimate, the enemy no light.
fn last_one(foe: Kind, star: u8, n: usize, on_foe: bool) -> (f32, i64) {
    let places = [(5, 4), (5, 1), (5, 7), (3, 6)];
    let mut units: Vec<Spawn> = places[..n].iter().map(|p| Spawn::new(Pea, star, p.0, p.1)).collect();
    units.push(Spawn::new(foe, star, 2, 4));
    let mut run = Run::with(Rules::default(), &units);
    run.b.lights[1].lost = true;
    run.b.units.iter_mut().for_each(|u| u.ult = -1);
    while !run.b.over {
        let hand = Input { mouse: Some(run.b.units[if on_foe { n } else { 0 }].pos), ..Input::default() };
        run.b.step(&run.r, &[hand, Input::default()], &mut Vec::new());
    }
    assert_eq!(run.b.winner, Some(Side::Plants));
    (run.b.tick as f32 / 30.0, run.b.units[..n].iter().map(|u| u.hp as i64).sum())
}

#[test]
fn against_the_last_enemy_the_light_on_him_is_about_as_good_as_on_the_own_even_in_short_fights() {
    for foe in [Buckethead, Gargantuar] {
        for star in [1, 3, 4] {
            for n in [2, 4] {
                let (him, own) = (last_one(foe, star, n, true), last_one(foe, star, n, false));
                // These fights are over before or soon after all three lights have come together, so it may be a little slower.
                assert!(him.0 <= own.0 + if n == 2 { 1.0 } else { 0.4 }, "{foe:?} {star} star, {n} of ours: {him:?} {own:?}");
            }
            // One alone does better in the light himself, but it is no waste either way.
            let (him, own) = (last_one(foe, star, 1, true), last_one(foe, star, 1, false));
            assert!(own.0 <= him.0 + 1.5 && him.0 <= own.0 * 1.5 && own.1 * 100 >= him.1 * 95, "{foe:?} {star} star, alone: {him:?} {own:?}");
        }
    }
}

/// The winner when a gravedigger meets these plants, all of the same star, with the numbers of the game and no light.
fn hunt(star: u8, plants: &[(Kind, u8, u8)], row: u8) -> Option<Side> {
    let mut units: Vec<Spawn> = plants.iter().map(|p| Spawn::new(p.0, star, p.1, p.2)).collect();
    units.push(Spawn::new(Digger, star, 2, row));
    let mut run = Run::with(Rules::default(), &units).dark();
    while !run.b.over {
        run = run.go(1);
    }
    run.b.winner
}

#[test]
fn a_digger_kills_a_lonely_back_but_not_one_with_a_guard_or_an_armed_friend() {
    let mut wrong = vec![];
    for star in 1..=4 {
        for back in [Pea, Frost, Sunflower] {
            if hunt(star, &[(back, COLS, 4)], 4) != Some(Side::Zombies) {
                wrong.push(format!("{star} star: {back:?} alone wins"));
            }
            if hunt(star, &[(back, COLS - 1, 4), (Nut, COLS, 4)], 4) != Some(Side::Plants) {
                wrong.push(format!("{star} star: {back:?} and a nut lose"));
            }
        }
        for two in [[Pea, Pea], [Pea, Frost], [Frost, Frost], [Sunflower, Pea]] {
            if hunt(star, &[(two[0], COLS, 4), (two[1], COLS, 3)], 4) != Some(Side::Plants) {
                wrong.push(format!("{star} star: {two:?} lose"));
            }
        }
    }
    // With the longer intercept the rear walnut now saves the healer at all four tiers.
    // The four-star pea still gets its skill off in time to win a lone duel.
    assert_eq!(wrong, ["4 star: Pea alone wins"]);
}

#[test]
fn a_guard_behind_the_shooter_takes_the_digger() {
    let run = Run::new(&[u(Pea, 4, 3), u(Nut, 5, 3), u(Digger, 2, 3)]).dark().go(140);
    assert_eq!(run.first_target(2), Some(1));
}

#[test]
fn normal_rises_once_with_part_of_its_health() {
    let mut run = Run::new(&[u(Pea, 5, 3), u(Normal, 5, 3)]).dark().go(1);
    run.b.units[1].hp = 0;
    let mut run = run.go(32);
    assert!(run.b.units[1].risen && run.b.units[1].hp == run.b.units[1].max_hp * 2 / 5);
    run.b.units[1].hp = 0;
    assert_eq!(run.go(2).b.winner, Some(Side::Plants));
}

#[test]
fn plate_covers_the_front_only() {
    let run = Run::new(&[u(Pea, 5, 3), u(Buckethead, 1, 3)]).dark();
    let hit = |dir: V2| {
        let mut b = run.b.clone();
        b.land(&run.r, &[Blow { by: 0, to: 1, amount: 1000, dir, cause: Cause::Shot }], &mut Vec::new());
        (b.units[1].max_hp - b.units[1].hp, b.units[1].max_armor - b.units[1].armor)
    };
    assert_eq!(hit(V2::new(1000, 0)), (0, 1000));
    assert_eq!(hit(V2::new(-1000, 0)), (1400, 0));
    // Straight from the side is not from behind.
    assert_eq!(hit(V2::new(0, 1000)), (0, 1000));
}

#[test]
fn control_is_limited_to_two_seconds_in_six() {
    let mut b = Run::new(&[u(Nut, 5, 3), u(Normal, 5, 3)]).dark().b;
    let r = Rules::flat();
    b.stun(&r, 0, 45, &mut Vec::new());
    b.tick = 60;
    b.units[0].stun = 0;
    b.stun(&r, 0, 45, &mut Vec::new());
    assert_eq!(b.units[0].stun, 15);
    b.tick = 400;
    b.stun(&r, 0, 45, &mut Vec::new());
    assert_eq!(b.units[0].stun, 45);
}

#[test]
fn light_helps_its_own_side_and_passes_to_the_strongest_when_its_bearer_falls() {
    let mut units = vec![u(Pea, 3, 3), Spawn::new(Nut, 2, 3, 1), u(Normal, 5, 3), u(Nut, 3, 7)];
    units[0].ace = true;
    let run = Run::new(&units).go(1);
    assert!(run.b.units[0].lit && !run.b.units[1].lit);
    assert_eq!(run.b.rate(&run.r, 0), 1500);
    let mut dead = run;
    dead.b.units[0].hp = 0;
    let dead = dead.go(1);
    assert!(!dead.b.lights[0].on() && !dead.b.units[0].ace && dead.b.units[1].ace && !dead.b.units[3].ace);
    assert_eq!(dead.b.rate(&dead.r, 1), 1000, "losing the light does not slow the others");
    let mut dead = dead.go(60);
    assert!(dead.b.lights[0].on(), "out for two seconds, not for the night");
    // The last one left carries it as well.
    dead.b.units[1].hp = 0;
    let last = dead.go(1);
    assert!(last.b.units[3].ace && last.go(60).b.lights[0].on());
}

#[test]
fn light_moves_at_most_seven_cells_a_second() {
    let mut b = Run::new(&[u(Pea, 5, 3), u(Normal, 5, 3)]).b;
    let r = Rules::flat();
    let from = b.lights[0].pos;
    let far = Input { mouse: Some(from.add(V2::mc(5000, 0))), ..Input::default() };
    (0..15).for_each(|_| b.step(&r, &[far, Input::default()], &mut Vec::new()));
    assert_eq!(b.lights[0].pos.x - from.x, mc(3500));
}

fn strike() -> Rules {
    Rules { crossing: Crossing::Strike, ..Rules::flat() }
}

#[test]
fn crossing_the_line_drives_a_zombie_into_a_frenzy() {
    let run = Run::new(&[u(Pea, 5, 1), u(Buckethead, 1, 1), u(Digger, 1, 3)]).dark().go(100);
    assert_eq!((run.b.units[1].frenzied, run.b.units[2].frenzied, run.b.line_loss), (true, false, [0; 3]));
    assert_eq!(run.b.rate(&run.r, 1), 1600);
    let mut b = run.b;
    (b.units[1].kind, b.units[1].raging) = (Newspaper, true);
    assert_eq!(b.rate(&run.r, 1), 2500);
    let calm = Run::with(Rules { crossing: Crossing::Nothing, ..Rules::flat() }, &[u(Pea, 5, 1), u(Buckethead, 1, 1)]).dark().go(100);
    assert_eq!(calm.b.rate(&calm.r, 1), 1000);
}

#[test]
fn walking_over_the_line_strikes_the_tower_of_that_row_once() {
    let run = Run::with(strike(), &[u(Pea, 5, 1), Spawn::new(Buckethead, 2, 1, 1), u(Normal, 1, MIDDLE)]).dark().go(400);
    let hits: Vec<(u16, Tower, i32)> = run.ev.iter().filter_map(|(_, e)| if let Event::LineCrossed { unit, tower, damage, .. } = e { Some((*unit, *tower, *damage)) } else { None }).collect();
    assert!(hits.contains(&(1, Tower::Upper, 2)) && hits.contains(&(2, Tower::Main, 1)) && hits.len() == 2, "{hits:?}");
    assert_eq!(run.b.line_loss, [2, 0, 1]);
}

#[test]
fn a_zombie_held_in_front_of_the_line_or_coming_from_below_does_not_strike() {
    let run = Run::with(strike(), &[u(Nut, 3, 3), u(Normal, 1, 3)]).dark().go(200);
    assert_eq!((run.first_target(1), run.b.line_loss), (Some(0), [0; 3]));
    let run = Run::with(strike(), &[u(Nut, 1, 3), u(Digger, 1, 3)]).dark().go(60 + i32::from(COLS) * crate::fx::TPS);
    assert_eq!((run.first_target(1), run.b.line_loss), (Some(0), [0; 3]));
}

#[test]
fn a_charge_over_the_line_counts_and_a_broken_side_tower_passes_it_on() {
    let mut run = Run::with(strike(), &[u(Pea, 5, 1), u(Charger, 1, 2)]).dark();
    run.b.broken = [true, false];
    assert_eq!(run.go(75 + 60).b.line_loss, [0, 0, 1]);
}

#[test]
fn zombies_hurry_over_empty_ground_and_slow_down_near_a_plant() {
    let hurry = Rules { rush: 2000, ..Rules::flat() };
    let run = Run::with(hurry, &[u(Pea, 5, 3), u(Buckethead, 5, 3)]).dark();
    assert_eq!(run.b.pace(&run.r, 1), 1800);
    let mut near = run;
    near.b.units[1].pos = near.b.units[0].pos.add(V2::mc(2500, 0));
    assert_eq!(near.b.pace(&near.r, 1), 900);
    // Rage gives 1.8, the hurry 2.0: the larger one counts.
    (near.b.units[1].kind, near.b.units[1].raging) = (Newspaper, true);
    assert_eq!(near.b.pace(&near.r, 1), 1710);
    near.b.units[1].pos.x += 3 * CELL;
    assert_eq!(near.b.pace(&near.r, 1), 1900);
}

#[test]
fn newspaper_rages_below_sixty_percent_and_stays_angry() {
    let mut b = Run::new(&[u(Pea, 5, 3), u(Newspaper, 1, 3)]).dark().b;
    let r = Rules { ace_dead_rate: 1000, ..Rules::flat() };
    let blow = |amount| [Blow { by: 0, to: 1, amount, dir: V2::new(1000, 0), cause: Cause::Melee }];
    // 680 points: at 408, exactly 60%, it is still calm.
    b.land(&r, &blow(2720), &mut Vec::new());
    assert!(!b.units[1].raging);
    b.land(&r, &blow(1), &mut Vec::new());
    assert_eq!((b.units[1].raging, b.rate(&r, 1)), (true, 1700));
}

#[test]
fn night_score_adds_line_and_final_blow_up_to_what_a_tower_has() {
    let mut b = Run::new(&[Spawn::new(Pea, 3, 5, 1), Spawn::new(Nut, 2, 2, MIDDLE), u(Normal, 1, 5)]).dark().b;
    (b.winner, b.over, b.line_loss) = (Some(Side::Plants), true, [0, 1, 0]);
    b.units[2].life = Life::Dead;
    assert_eq!(b.tower_loss(&[TOWERS; 2]), [[0, 1, 0], [3, 0, 2]]);
    assert_eq!(b.night_score(&[TOWERS; 2]), 4);
    assert_eq!(b.tower_loss(&[[8, 8, 20], [0, 8, 4]])[1], [0, 0, 4]);
}

#[test]
fn dawn_ends_every_fight() {
    let run = Run::new(&[u(Sunflower, 1, 1), u(Sunflower, 1, 5), u(Buckethead, 5, 3)]).dark().go(1200);
    assert!(run.b.over && run.b.tick < 1000);
}

#[test]
fn a_lob_goes_over_the_front_and_splashes_around_the_farthest() {
    let run = Run::new(&[u(Nut, 1, 3), u(Pea, 4, 3), u(Pea, 4, 4), u(Pea, 4, 1), u(Catapult, 4, 3)]).dark().go(41);
    let (_, to) = run.first(|e| if let Event::LobThrown { to, land_in: 34, .. } = e { Some(*to) } else { None }).unwrap();
    // Same column, two rows away: 7.3 cells, the farthest of them.
    assert_eq!(to, run.b.units[3].pos);
    let run = Run::new(&[u(Nut, 1, 3), u(Pea, 4, 3), u(Pea, 4, 4), u(Catapult, 5, 3)]).dark().go(60);
    let lost: Vec<i32> = run.b.units[..3].iter().map(|x| x.max_hp - x.hp).collect();
    // Row 4 is a little farther away. A coffin is for one: a cell beside it nobody feels it.
    assert_eq!(lost, [0, 0, 3000]);
}

#[test]
fn every_corner_of_the_board_is_in_play() {
    // Walkers fight in the outer rows, and a nut in row 6 also closes row 7.
    let run = Run::new(&[u(Nut, 1, ROWS), u(Normal, 1, ROWS), u(Nut, 1, 1), u(Normal, 1, 1)]).dark().go(60);
    assert_eq!((run.first_target(1), run.first_target(3)), (Some(0), Some(2)));
    let run = Run::new(&[u(Nut, 2, ROWS - 1), u(Pea, 5, ROWS), u(Buckethead, 1, ROWS)]).dark().go(90);
    assert_eq!(run.b.units[2].held_by, 0);
    // A pushed unit and a slinging charger stay on the board.
    let mut run = full(5, u(Charger, 1, ROWS), &[u(Nut, 3, ROWS)]);
    (run.b.units[0].charging, run.b.units[0].energy, run.b.units[0].ult) = (false, 0, 1);
    for t in 0..230 {
        let me = run.b.units[0].pos;
        let hand = Input { mouse: Some(me.add(V2::mc(1500, -2500))), down: t % 50 < 40, ult: Some(0), ..Input::default() };
        run.b.step(&run.r, &[Input::default(), hand], &mut Vec::new());
        assert!(run.b.units.iter().all(|u| (0..=WIDTH).contains(&u.pos.x) && (0..=HEIGHT).contains(&u.pos.y)));
    }
}

#[test]
fn a_catapult_walks_on_until_the_far_corner_is_in_range() {
    let run = Run::new(&[u(Pea, COLS, 1), u(Catapult, COLS, ROWS)]).dark().go(400);
    let (t, from) = run.first(|e| if let Event::LobThrown { from, .. } = e { Some(*from) } else { None }).unwrap();
    // Walk along the original lane until the target is in range, then wind up.
    let dx = (2 * COLS as i32 - 1) * CELL;
    let dy = (ROWS as i32 - 1) * CELL;
    let lob = run.r.unit(Catapult);
    let reach_x = (i64::from(mc(lob.range)).pow(2) - i64::from(dy).pow(2)).isqrt() as i32;
    let contact = (dx - reach_x + lob.speed - 1) / lob.speed;
    assert!((contact + lob.windup - 1..=contact + lob.windup + 1).contains(&t));
    assert!(from.within(run.b.units[0].pos, mc(lob.range)));
}

#[test]
fn march_line_turns_right_behind_the_line() {
    let r = Rules { march: March::TurnAtLine, ..Rules::flat() };
    let mut run = Run::with(r, &[u(Pea, 5, 3), u(Buckethead, 1, 1)]).dark();
    run.b.units[1].hp = 1_000_000;
    let run = run.go(200);
    let turned = run.first(|e| if let Event::Frenzied { unit: 1 } = e { Some(()) } else { None }).unwrap().0;
    let hit = run.first(|e| if let Event::AttackStart { unit: 1, .. } = e { Some(()) } else { None }).unwrap().0;
    // 2.5 cells at 0.9 cells per second are 84 steps.
    assert!((84..=86).contains(&turned) && hit > turned && run.b.units[1].pos.y > Cell::new(1, 1).center(Side::Plants).y);
}

/// A full unit of the given star next to others that hold still and do not die.
fn full(star: u8, me: Spawn, others: &[Spawn]) -> Run {
    let mut units = vec![Spawn { star, ..me }];
    units.extend_from_slice(others);
    let mut run = Run::new(&units).dark();
    run.b.units[0].energy = run.r.energy_full;
    for u in &mut run.b.units[1..] {
        (u.hp, u.max_hp, u.atk, u.charging) = (1_000_000, 1_000_000, 0, false);
    }
    run
}

impl Run {
    fn skill_hits(&self) -> Vec<(u16, i32)> {
        self.ev.iter().filter_map(|(_, e)| if let Event::Hit { to, lost, cause: Cause::Skill, .. } = e { Some((*to, *lost)) } else { None }).collect()
    }
    fn casts(&self) -> usize {
        self.ev.iter().filter(|(_, e)| matches!(e, Event::Cast { .. })).count()
    }
}

#[test]
fn windups_stay_within_what_the_animations_can_follow() {
    let hit_in = |kind: Kind, slow: i32, lit: bool| {
        let mut run = Run::new(&[u(Nut, 1, 3), u(kind, 1, 3)]).dark();
        (run.b.units[1].slow, run.b.units[1].slow_t, run.b.units[1].raging) = (slow, 900, lit);
        run.b.units[1].charging = false;
        run.go(5).first(|e| if let Event::AttackStart { unit: 1, hit_in, .. } = e { Some(*hit_in) } else { None }).unwrap().1
    };
    assert_eq!((hit_in(Newspaper, 0, true), hit_in(Buckethead, 400, false), hit_in(Buckethead, 0, false)), (8, 13, 12));
    assert_eq!(hit_in(Gargantuar, 400, false), 22);
}

#[test]
fn energy_comes_from_attacks_and_wounds_from_three_stars_on() {
    // The older way of charging, still there as a switch.
    let r = Rules { energy_hit: 800, energy_life: 10_000, energy_tick: 0, ..Rules::flat() };
    let mut run = Run::with(r, &[Spawn::new(Pea, 3, 4, 3), Spawn::new(Pea, 2, 4, 1), u(Buckethead, 1, 3)]).dark().go(11);
    assert_eq!((run.b.units[0].energy, run.b.units[1].energy), (800, 0));
    let blow = Blow { by: 2, to: 0, amount: run.b.units[0].max_hp / 10, dir: V2::new(-1000, 0), cause: Cause::Melee };
    run.b.land(&run.r, &[blow], &mut Vec::new());
    // A tenth of its life is worth ten of a hundred.
    assert_eq!(run.b.units[0].energy, 1800);
}

#[test]
fn skills_go_off_by_themselves_and_a_wait_leaves_time_for_the_player() {
    let foe = [u(Buckethead, 1, 3)];
    let cast = |star: u8, wait: i32| {
        let mut run = full(star, u(Pea, 3, 3), &foe);
        run.r.cast_wait = wait;
        run.go(160).first(|e| if let Event::CastStart { .. } = e { Some(()) } else { None }).unwrap().0
    };
    // The rule: everybody casts by himself as soon as he is full.
    assert_eq!([3, 4, 5].map(|star| cast(star, Rules::flat().cast_wait)), [1, 1, 1]);
    // With a wait of one and a half seconds the attack under way at that moment is finished first.
    assert!((44..=57).contains(&cast(4, 45)), "{}", cast(4, 45));
    // The player aims straight up and misses on purpose.
    let mut run = full(4, u(Pea, 3, 3), &foe);
    let up = Input { cast: Some((0, V2::mc(2500, 0))), ..Input::default() };
    run.b.step(&run.r, &[up, Input::default()], &mut Vec::new());
    assert!(run.b.units[0].cast > 0);
    let run = run.go(60);
    assert_eq!((run.casts(), run.skill_hits()), (1, vec![]));
}

#[test]
fn aiming_holds_the_skill_back_until_the_player_lets_go() {
    let mut run = full(4, u(Pea, 3, 3), &[u(Buckethead, 1, 3)]);
    run.r.cast_wait = 45;
    let step = |run: &mut Run, input: Input| {
        let mut ev = Vec::new();
        run.b.step(&run.r, &[input, Input::default()], &mut ev);
        ev.iter().any(|e| matches!(e, Event::CastStart { .. }))
    };
    let hold = Input { hold: Some(0), ..Input::default() };
    assert!((0..110).all(|_| !step(&mut run, hold)));
    let go = Input { cast: Some((0, V2::mc(9000, 2500))), ..Input::default() };
    // An attack under way is finished first.
    assert!(step(&mut run, go) || (0..12).any(|_| step(&mut run, Input::default())));
    // Nobody can hold it for ever: four seconds from the press, then at most one attack.
    let mut run = full(4, u(Pea, 3, 3), &[u(Buckethead, 1, 3)]);
    run.r.cast_wait = 45;
    let at = (0..400).position(|_| step(&mut run, hold)).unwrap();
    assert!((119..=135).contains(&at), "{at}");
}

#[test]
fn a_broken_cast_is_tried_again_without_a_new_wait() {
    let again = |star: u8| {
        let mut run = full(star, u(Pea, 3, 3), &[u(Buckethead, 1, 3)]);
        run.b.units[0].ready = 1;
        let mut starts = Vec::new();
        for t in 0..80 {
            let mut ev = Vec::new();
            run.b.step(&run.r, &Default::default(), &mut ev);
            if ev.iter().any(|e| matches!(e, Event::CastStart { .. })) {
                starts.push(t);
                if starts.len() == 1 {
                    run.b.stun(&run.r, 0, 6, &mut ev);
                    assert!(ev.contains(&Event::CastBroken { unit: 0 }));
                }
            }
        }
        starts[1] - starts[0]
    };
    assert_eq!(again(3), again(4));
}

/// Hard rule: raising a unit must not make it use its skill less when nobody touches it.
#[test]
fn four_stars_left_alone_cast_at_least_as_often_as_three() {
    let casts = |kind: Kind, star: u8, lit: bool, four: i32, wait: i32| {
        let foe = if kind.side() == Side::Plants { u(Buckethead, 1, 3) } else { u(Nut, 1, 3) };
        let mut run = full(star, u(kind, 1, 3), &[foe, u(if kind.side() == Side::Plants { Nut } else { Normal }, 2, 2)]);
        (run.r.energy_tick, run.r.energy_four, run.r.cast_wait, run.r.energy_hit, run.r.energy_life, run.r.dawn) = (40, four, wait, 0, 0, 99_999);
        run.b.units[0].energy = 0;
        (run.b.units[0].hp, run.b.units[0].max_hp) = (5_000_000, 5_000_000);
        if lit {
            let side = run.b.units[0].side.i();
            run.b.lights[side].lost = false;
        }
        for _ in 0..1800 {
            let at = run.b.units[0].pos;
            let mut ev = Vec::new();
            run.b.step(&run.r, &[Input::light(at), Input::light(at)], &mut ev);
            run.ev.extend(ev.into_iter().map(|e| (0, e)));
        }
        run.ev.iter().filter(|(_, e)| matches!(e, Event::Cast { unit: 0, .. })).count()
    };
    for kind in [Pea, Frost, Nut, Normal, Charger, Newspaper] {
        for lit in [false, true] {
            let d = Rules::flat();
            let (three, four) = (casts(kind, 3, lit, d.energy_four, d.cast_wait), casts(kind, 4, lit, d.energy_four, d.cast_wait));
            assert!(three >= 5 && four >= three, "{kind:?} lit {lit}: {three} against {four}");
        }
    }
    // In the light the next skill is put in store during the wait, so waiting costs nothing.
    assert!(casts(Pea, 4, true, 50, 60) >= casts(Pea, 3, true, 50, 60));
}

#[test]
fn energy_over_time_is_the_same_for_all_and_more_in_the_light() {
    let mut r = Rules::flat();
    (r.energy_tick, r.energy_hit, r.energy_life, r.energy_ram, r.energy_start) = (40, 0, 0, 5000, 1000);
    r.energy_four = 40;
    let units = [Spawn::new(Pea, 3, 5, 1), Spawn::new(Nut, 3, 1, 3), Spawn::new(Charger, 4, 1, 3), u(Pea, 4, 5)];
    let run = Run::with(r.clone(), &units).dark().go(60);
    assert_eq!([0, 1, 2, 3].map(|i| run.b.units[i].energy), [2400, 2400, 1000 + 2400, 0]);
    // The ram gives half a charge at once.
    let run = run.go(30);
    assert_eq!(run.b.units[2].energy, 1000 + 90 * 40 + 5000);
    let mut lit = Run::with(r, &units);
    lit.b.lights[1].lost = true;
    let lit = lit.go(50);
    assert_eq!((lit.b.units[0].lit, lit.b.units[0].energy, lit.b.units[1].energy), (true, 3000, 2000));
}

#[test]
fn heavy_pea_goes_through_everybody() {
    let run = full(3, u(Pea, 4, 3), &[u(Buckethead, 1, 3), u(Normal, 2, 3), u(Normal, 3, 3)]).go(45);
    let atk = run.b.units[0].atk;
    assert_eq!(run.skill_hits().iter().map(|h| h.0).collect::<Vec<_>>(), [1, 2, 3]);
    assert_eq!(run.skill_hits()[1].1, atk * 2);
    // Cast in step 1, emptied in step 16, then 29 steps of 40.
    assert_eq!(run.b.units[0].energy, 29 * 40);
}

#[test]
fn the_big_melon_goes_over_the_front_and_bounces_on_from_four_stars_on() {
    // A wall in front, a crowd of two behind it, two more in reach of a bounce, one far off.
    let foes = [u(Buckethead, 1, 3), u(Normal, 4, 3), u(Normal, 4, 4), u(Normal, 4, 1), u(Normal, 1, 7)];
    let throw = |star: u8| {
        let mut run = full(star, u(MelonPult, 4, 3), &foes);
        (run.b.units[0].ready, run.b.units[0].ult) = (1, -1);
        for z in 1..=foes.len() {
            run.b.units[z].stun = 9999;
            run.b.units[z].hp = 1_000_000;
        }
        run.go(75)
    };
    let lobs = |run: &Run| run.ev.iter().filter(|(t, e)| *t >= 16 && matches!(e, Event::LobThrown { by: 0, .. })).count();
    let three = throw(3);
    let hit: Vec<u16> = three.skill_hits().iter().map(|h| h.0).collect();
    assert!(hit.contains(&2) && hit.contains(&3) && !hit.contains(&1) && !hit.contains(&5), "{hit:?}");
    assert_eq!(three.skill_hits().iter().map(|h| h.1).max(), Some(three.b.units[0].atk * 1800 / 1000));
    let four = throw(4);
    let hit: Vec<u16> = four.skill_hits().iter().map(|h| h.0).collect();
    assert!(hit.contains(&4) && !hit.contains(&5), "the bounce reaches the next one: {hit:?}");
    assert!(lobs(&four) > lobs(&three));
    let five = throw(5);
    assert!(lobs(&five) > lobs(&four) && five.skill_hits().len() > four.skill_hits().len());
    assert_eq!(Battle::load(&five.b.save()).unwrap(), five.b);
}

#[test]
fn five_melons_fall_where_the_mouse_is_each_bigger_than_the_last() {
    let mut run = in_ult(u(MelonPult, 5, 3), &[u(Buckethead, 3, 3), u(Buckethead, 3, 4)], "");
    (run.b.units[1].stun, run.b.units[2].stun) = (9999, 9999);
    let mut thrown = Vec::new();
    for t in 0..200 {
        // Far from everybody it is the spot itself.
        let at = V2::mc(9000 + 2 * t, 6500);
        let mut ev = Vec::new();
        run.b.step(&run.r, &[Input { mouse: Some(at), down: true, ..Input::default() }, Input::default()], &mut ev);
        for e in &ev {
            if let Event::LobThrown { by: 0, to, radius, .. } = e {
                assert_eq!(*to, at);
                thrown.push(*radius);
            }
        }
        run.ev.extend(ev.into_iter().map(|e| (t, e)));
        if run.ev.iter().any(|(_, e)| matches!(e, Event::UltEnd { .. })) {
            break;
        }
    }
    assert_eq!(thrown, [1000, 1250, 1500, 1750, 2000].map(mc));
    assert!(run.b.lobs.is_empty(), "the last one is down before it ends");
    let mut run = in_ult(u(MelonPult, 5, 3), &[u(Buckethead, 3, 3), u(Buckethead, 3, 4)], "");
    (run.b.units[1].stun, run.b.units[2].stun) = (9999, 9999);
    let near = Input { mouse: Some(run.b.units[2].pos.add(V2::mc(500, 700))), ..Input::default() };
    for _ in 0..200 {
        let mut ev = Vec::new();
        run.b.step(&run.r, &[near, Input::default()], &mut ev);
        run.ev.extend(ev.into_iter().map(|e| (0, e)));
    }
    assert!(run.ev.iter().filter(|(_, e)| matches!(e, Event::Hit { by: 0, to: 2, cause: Cause::Ult, .. })).count() >= 5, "near somebody it is him");
}

#[test]
fn heavy_pea_bursts_at_the_last_enemy_from_four_stars_on() {
    // Two in a line, one above and one below the last of them, one far off.
    let foes = [u(Normal, 1, 3), u(Normal, 3, 3), u(Normal, 3, 2), u(Normal, 3, 4), u(Normal, 1, 1)];
    let fire = |star: u8| {
        let mut run = full(star, u(Pea, 3, 3), &foes);
        (run.b.units[0].ready, run.b.units[0].ult) = (1, -1);
        run.go(75)
    };
    let sum = |run: &Run, n: u16| run.skill_hits().iter().filter(|h| h.0 == n).map(|h| h.1).sum::<i32>();
    let bursts = |run: &Run| run.ev.iter().filter_map(|(_, e)| if let Event::ShotBurst { at, .. } = e { Some(*at) } else { None }).collect::<Vec<_>>();
    let three = fire(3);
    let a = three.b.units[0].atk;
    assert_eq!((bursts(&three).len(), [1, 2, 3, 4, 5].map(|n| sum(&three, n))), (0, [2 * a, 2 * a, 0, 0, 0]));
    let four = fire(4);
    let a = four.b.units[0].atk;
    // They walk, so the last one is a little nearer by then.
    let (at, home) = (bursts(&four), Cell::new(3, 3).center(Side::Zombies));
    assert!(at.len() == 1 && at[0].y == home.y && (home.x - CELL..home.x).contains(&at[0].x), "{at:?}");
    assert_eq!([1, 2, 5].map(|n| sum(&four, n)), [3 * a, 3 * a, 0]);
    // The neighbours get at least the chip that flies straight at them, and both the same.
    assert!(sum(&four, 3) >= a && sum(&four, 3) == sum(&four, 4), "{:?}", four.skill_hits());
    let five = fire(5);
    let a5 = five.b.units[0].atk;
    assert_eq!((bursts(&five).len(), sum(&five, 1), sum(&five, 2)), (3, 6 * a5, 6 * a5));
    assert!(sum(&five, 3) >= 3 * a5 && sum(&five, 3) == sum(&five, 4));
}

#[test]
fn left_alone_the_heavy_pea_goes_where_most_enemies_stand_in_line() {
    // The nearest stands by himself in row 1, three others behind each other in row 4.
    let run = full(3, u(Pea, 2, 3), &[u(Normal, 1, 1), u(Normal, 3, 4), u(Normal, 4, 4), u(Normal, 5, 4)]);
    let at = run.b.auto_aim(&run.r, 0).unwrap();
    assert!(run.b.units[2..].iter().any(|f| f.pos == at));
}

#[test]
fn a_heavy_pea_that_misses_bursts_at_the_edge_and_a_volley_stops_with_its_gunner() {
    let mut run = full(4, u(Pea, 3, 3), &[u(Buckethead, 1, 3)]);
    let edge = V2::new(run.b.units[0].pos.x, 0);
    let up = Input { cast: Some((0, edge)), ..Input::default() };
    run.b.step(&run.r, &[up, Input::default()], &mut Vec::new());
    let run = run.go(40);
    let at = run.first(|e| if let Event::ShotBurst { at, .. } = e { Some(*at) } else { None }).unwrap().1;
    assert_eq!(at, edge);

    let mut run = full(5, u(Pea, 3, 3), &[u(Buckethead, 1, 3)]);
    (run.b.units[0].ready, run.b.units[0].ult) = (1, -1);
    let mut run = run.go(16);
    assert_eq!((run.casts(), run.b.shots.len()), (1, 3));
    let half_way = Battle::load(&run.b.save()).unwrap();
    assert_eq!(half_way, run.b);
    run.b.units[0].hp = 0;
    let run = run.go(8);
    assert_eq!(run.ev.iter().filter(|(_, e)| matches!(e, Event::ShotFired { by: 0, .. })).count(), 1);
}

#[test]
fn the_sweep_ends_with_a_giant_pea_along_the_last_aim_that_nobody_throws_back() {
    // The bucket ducks: he throws the sweep back, but not the last pea.
    let mut run = in_ult(u(Pea, 5, 3), &[u(Normal, 1, 3), u(Buckethead, 3, 3), u(Normal, 5, 3), u(Normal, 3, 1)], "");
    let mut fired = 0;
    for t in 0..230 {
        (run.b.units[2].duck, run.b.units[2].duck_dir, run.b.units[2].face) = (9, V2::new(-1000, 0), V2::new(-1000, 0));
        let hand = Input { mouse: Some(V2::mc(9500, 2500)), down: true, ..Input::default() };
        let mut ev = Vec::new();
        run.b.step(&run.r, &[hand, Input::default()], &mut ev);
        fired += run.b.shots.iter().filter(|s| s.make == Make::Giant && s.left == 14).count();
        run.ev.extend(ev.into_iter().map(|e| (t, e)));
    }
    assert_eq!(fired, 1);
    let (gather, _) = run.first(|e| matches!(e, Event::UltLast { hit_in: 12, .. }).then_some(())).unwrap();
    let want = pm(run.b.power(&run.r, 0), 3300);
    let big: Vec<(i32, u16)> = run.ev.iter().filter_map(|(t, e)| if let Event::Hit { to, lost, armor, cause: Cause::Ult, .. } = e { (lost + armor == want).then_some((*t, *to)) } else { None }).collect();
    assert_eq!(big.iter().map(|x| x.1).collect::<Vec<_>>(), [1, 2, 3]);
    assert!(big[0].0 >= gather + 12);
}

#[test]
fn skill_power_scales_only_the_skill() {
    let mut run = full(3, u(Pea, 4, 3), &[u(Normal, 1, 3)]);
    run.r.set("pea.skill=500").unwrap();
    let run = run.go(45);
    let atk = run.b.units[0].atk;
    // Half the attack, rounded, then two attacks' worth of it.
    assert_eq!(run.skill_hits(), [(1, pm(pm(atk, 500), 2000))]);
    let plain = run.first(|e| if let Event::Hit { cause: Cause::Shot, armor, lost, .. } = e { Some(armor + lost) } else { None }).unwrap().1;
    assert_eq!(plain, atk);
}

#[test]
fn nut_bashes_back_and_draws_everyone_near() {
    let run = full(3, u(Nut, 1, 3), &[u(Normal, 1, 3), u(Pea, 5, 2), u(Normal, 1, 2)]).go(17);
    assert_eq!(run.skill_hits(), [(1, run.b.units[0].atk * 3)]);
    assert!(run.b.units[1].push_t > 0 && run.b.units[1].push.x > 0);
    assert_eq!((run.b.units[1].taunt_by, run.b.units[3].taunt_by), (0, 0));
    let run = run.go(40);
    assert_eq!(run.b.plan(&run.r, 3).goal, super::target::Goal::Attack(0));
}

#[test]
fn damage_profile_applies_once_before_shields_per_source_and_survives_restore() {
    let mut r = Rules::flat();
    r.set("damage=plants pea shot 1 4:0,8:200").unwrap();
    let setup = Setup { night: 6, units: vec![u(Pea, 1, 1), u(Buckethead, 1, 1)], ..Setup::default() };
    let mut b = Battle::new(&r, &setup);
    let hit = |cause| Blow { by: 0, to: 1, amount: 1000, dir: V2::mc(1000, 0), cause };
    b.units[1].shield = 300;
    b.land(&r, &[hit(Cause::Shot)], &mut Vec::new());
    assert_eq!((b.units[0].dealt, b.units[1].taken), (800, 800));
    let mut copy = Battle::load(&b.save()).unwrap();
    for game in [&mut b, &mut copy] {
        game.land(&r, &[hit(Cause::Skill), hit(Cause::Shot)], &mut Vec::new());
        // The second plain shot still gets Pea’s native 4% consecutive-hit bonus.
        assert_eq!(game.units[0].dealt, 800 + 1000 + pm(1100, 1040));
    }
    assert_eq!(b, copy);
}

#[test]
fn combat_totals_exclude_overkill_temporary_down_and_ultimate_protection() {
    let mut run = Run::new(&[u(Pea, 1, 1), u(Normal, 1, 1), u(Pea, 1, 2)]).dark();
    let b = &mut run.b;
    let hit = |by| Blow { by, to: 1, amount: 1000, dir: V2::mc(1000, 0), cause: Cause::Skill };
    let mut ev = vec![];
    b.units[1].hp = 10;
    b.units[1].in_ult = true;
    b.land(&run.r, &[hit(0)], &mut ev);
    assert_eq!((b.units[0].dealt, b.units[1].taken), (9, 9));
    b.units[1].in_ult = false;
    b.land(&run.r, &[hit(2), hit(0)], &mut ev);
    b.bury(&run.r, &mut ev);
    assert_eq!((b.units[1].life, b.units[2].dealt, b.units[2].kills), (Life::Down, 1, 0));
    let mut b = Battle::load(&b.save()).unwrap();
    b.units[1].life = Life::Up;
    b.units[1].risen = true;
    b.units[1].hp = 37;
    b.land(&run.r, &[hit(0), hit(2)], &mut ev);
    b.bury(&run.r, &mut ev);
    assert_eq!((b.units[0].kills, b.units[2].kills, b.units[1].taken), (1, 0, 47));
    assert_eq!(b.units[0].dealt + b.units[2].dealt, b.units[1].taken);
}

#[test]
fn sunflower_heals_one_friend_and_shields_only_at_four_stars() {
    let heal = |star: u8, hp: i32| {
        let mut run = full(star, u(Sunflower, 4, 3), &[u(Nut, 3, 3), u(Digger, 5, 5)]);
        (run.b.units[1].hp, run.b.units[1].max_hp) = (hp, 100_000);
        run.b.units[0].ready = (star == 4) as i32;
        let run = run.go(15 + 91);
        // Immediate heals emit events; the report also credits quiet regeneration, never excess shield.
        let direct = run.ev.iter().filter_map(|(_, e)| if let Event::Heal { by: 0, to: 1, amount } = e { Some(*amount) } else { None });
        let recovered = run.b.units[1].hp - hp;
        assert_eq!(run.b.units[0].healed, recovered);
        (direct.clone().max().unwrap(), recovered - direct.sum::<i32>(), run.b.units[1].shield)
    };
    // Forty percent: 24 at once, 16 over time.
    let (first, later, shield) = heal(3, 10_000);
    assert!(first == 24_000 && (15_900..=16_000).contains(&later) && shield == 0, "{first} {later} {shield}");
    // Sixty percent from two thirds of its life: a third is healed, the rest is a shield of at most 30%.
    let (_, _, shield) = heal(4, 66_000);
    assert!((25_000..=30_000).contains(&shield), "{shield}");
}

/// A sunflower of `star` with one friend at her side and four more in a line away from her, all with a tenth of their life.
fn beam_line(star: u8) -> Run {
    let mut run = full(star, u(Sunflower, 5, 4), &[u(Nut, 4, 4), u(Nut, 2, 4), u(Nut, 1, 5), u(Nut, 1, 3), u(Pea, 5, 1), u(Digger, 5, 7)]);
    run.b.units[0].ready = 1;
    for f in &mut run.b.units[1..5] {
        (f.hp, f.max_hp) = (10_000, 100_000);
    }
    run
}
/// Whom the beam met, in order, and what each got at once.
fn beamed(run: &Run) -> Vec<(u16, i32)> {
    run.ev.iter().filter_map(|(_, e)| if let Event::Heal { to, amount, .. } = e { (*amount > 10_000).then_some((*to, *amount)) } else { None }).collect()
}

#[test]
fn skills_left_alone_go_where_the_own_light_points() {
    for star in 3..=5 {
        for (kind, near, far) in [(Pea, (1, 3), (2, 6)), (MelonPult, (5, 3), (1, 6)), (Digger, (5, 3), (2, 5)), (Charger, (3, 3), (3, 5)), (Frost, (1, 3), (1, 4))] {
            let foe = if kind.side() == Side::Plants { Buckethead } else { Nut };
            let me = if kind == Frost { u(Frost, 1, 3) } else { u(kind, 2, 3) };
            let run = full(star, me, &[Spawn::new(foe, 1, near.0, near.1), Spawn::new(foe, 1, near.0, near.1), Spawn::new(foe, 1, far.0, far.1)]);
            let (mut b, side) = (run.b, kind.side().i());
            let there = b.units[3].pos;
            assert_ne!(b.auto_aim(&run.r, 0), Some(there), "{kind:?}");
            b.pointed[side] = 3;
            assert_eq!(b.auto_aim(&run.r, 0), Some(there), "{kind:?} {star}");
            // The other side's light means nothing, and nobody aims at the dead.
            (b.pointed[side], b.pointed[1 - side]) = (NONE, 3);
            assert_ne!(b.auto_aim(&run.r, 0), Some(there));
            (b.pointed[side], b.units[3].life) = (3, Life::Dead);
            assert_ne!(b.auto_aim(&run.r, 0), Some(there));
        }
    }
    // Out of reach it is of no use to a short skill: the one in front of him is struck.
    let mut run = full(3, u(Nut, 1, 3), &[u(Buckethead, 1, 3), u(Buckethead, 5, 6)]);
    run.b.units[1].pos = run.b.units[0].pos.add(V2::mc(900, 0));
    run.b.pointed[0] = 2;
    assert_eq!(run.b.auto_aim(&run.r, 0), Some(run.b.units[1].pos));
}

#[test]
fn a_light_put_on_somebody_leads_the_next_skill() {
    let mut run = full(4, u(Pea, 3, 3), &[u(Buckethead, 1, 3), u(Buckethead, 2, 6)]);
    let at = run.b.units[2].pos;
    shine(&mut run, Side::Plants, at);
    run.b.units[2].stun = 999;
    let to = run.go(3).first(|e| if let Event::CastStart { unit: 0, at, .. } = e { Some(*at) } else { None }).unwrap().1;
    assert_eq!(to, at);
}

#[test]
fn the_sunflower_looks_first_after_wounded_friends_in_the_light() {
    let mut run = full(3, u(Sunflower, 4, 3), &[u(Nut, 3, 3), u(Nut, 4, 4), u(Nut, 4, 2), u(Digger, 5, 7)]);
    (run.b.units[1].hp, run.b.units[2].hp) = (100_000, 700_000);
    assert_eq!(run.b.auto_aim(&run.r, 0), Some(run.b.units[1].pos));
    run.b.units[2].lit = true;
    assert_eq!(run.b.auto_aim(&run.r, 0), Some(run.b.units[2].pos));
    // Lit but whole: the wounded one after all.
    (run.b.units[2].lit, run.b.units[3].lit) = (false, true);
    assert_eq!(run.b.auto_aim(&run.r, 0), Some(run.b.units[1].pos));
}

#[test]
fn from_four_stars_on_the_beam_glides_on_to_wounded_friends_near_the_last_one() {
    // Sixty percent, 36 of it at once; then twice half of that.
    let run = beam_line(4).go(60);
    assert_eq!(beamed(&run), [(1, 36_000), (2, 18_000), (3, 18_000)]);
    assert_eq!(run.b.units[0].herd, [1, 2, 3]);
    // Eighty percent, 48 at once; then three times 60% of that.
    let run = beam_line(5).go(60);
    assert_eq!(beamed(&run), [(1, 48_000), (2, 28_800), (3, 28_800), (4, 28_800)]);
    // Nobody else is hurt: it stays where it is.
    let mut run = beam_line(4);
    for f in &mut run.b.units[2..5] {
        f.hp = f.max_hp;
    }
    assert_eq!(beamed(&run.go(60)).len(), 1);
}

#[test]
fn a_five_star_sunflower_raises_one_fallen_friend_a_night() {
    let run = |star: u8| {
        let mut run = full(star, u(Sunflower, 5, 4), &[u(Pea, 2, 2), u(Nut, 1, 4), u(Digger, 5, 7)]);
        run.b.units[0].ready = 1;
        run.b.units[0].ult = -1;
        run.b.units[1].star = 4;
        run.b.units[1].ace = true;
        for f in &mut run.b.units[1..3] {
            (f.hp, f.life) = (0, Life::Dead);
        }
        run
    };
    let rises = |run: &Run| run.ev.iter().filter_map(|(_, e)| if let Event::Rise { unit, .. } = e { Some(*unit) } else { None }).collect::<Vec<_>>();
    assert!(rises(&run(4).go(60)).is_empty());
    let run = run(5).go(17);
    // The one with most stars first, with half of his life and the beam on top.
    assert_eq!(rises(&run), [1]);
    assert!(run.b.units[1].up() && run.b.units[1].hp > run.b.units[1].max_hp / 2);
    let mut run = run;
    (run.b.units[1].hp, run.b.units[1].life) = (0, Life::Dead);
    run.b.units[0].energy = run.r.energy_full;
    assert_eq!(rises(&run.go(120)), [1], "only once");
}

/// A five-star sunflower about to cast, a second friend who has just been struck dead, and an enemy.
fn after_a_fall(star: u8, change: impl Fn(&mut Battle)) -> Run {
    let mut run = full(star, u(Sunflower, 5, 4), &[Spawn { ace: true, ..u(Pea, 2, 2) }, u(Digger, 5, 7)]);
    (run.b.units[0].ready, run.b.units[0].ult, run.b.units[1].hp) = (1, -1, 0);
    run.b.lights[0].lost = false;
    change(&mut run.b);
    run
}

#[test]
fn an_ace_that_is_raised_does_not_take_the_light_back() {
    let run = after_a_fall(5, |_| {}).go(3);
    assert!(!run.b.lights[0].on() && run.b.units[1].life == Life::Dead && run.b.units[0].ace);
    let run = run.go(20);
    assert!(run.b.units[1].up() && !run.b.units[1].ace && run.b.units[0].ace && !run.b.lights[0].on());
    let run = run.go(40);
    assert!(run.b.lights[0].on() && run.first(|e| matches!(e, Event::LightOut { side: Side::Plants, steps: Some(60) }).then_some(())).is_some());
}

#[test]
fn a_torn_bud_is_not_raised() {
    let run = after_a_fall(5, |b| b.units[1].bud = true).go(60);
    assert!(run.b.units[1].life == Life::Dead && !run.b.units[0].risen);
}

#[test]
fn nobody_stands_up_once_the_fight_is_decided() {
    // She falls in the very step in which she would raise him, and a step before.
    for steps in [15, 16] {
        let mut run = after_a_fall(5, |_| {}).go(steps);
        run.b.units[0].hp = 0;
        let run = run.go(60);
        let rose = run.ev.iter().position(|(_, e)| matches!(e, Event::Rise { .. }));
        let end = run.ev.iter().position(|(_, e)| matches!(e, Event::End { .. }));
        assert!(rose.is_none() || end.is_none_or(|end| rose.unwrap() < end));
        assert_eq!(run.b.over, !run.b.units[1].up(), "decided exactly when nobody of hers stands");
    }
}

#[test]
fn two_sunflowers_do_not_raise_the_same_friend_or_each_other_for_ever() {
    let mut run = full(5, u(Sunflower, 5, 4), &[Spawn { star: 5, ..u(Sunflower, 1, 1) }, u(Pea, 2, 2), u(Digger, 5, 7)]);
    let mut rises = Vec::new();
    for t in 0..900 {
        for n in 0..2 {
            (run.b.units[n].energy, run.b.units[n].ult) = (run.r.energy_full, -1);
        }
        // The friend falls again and again.
        if t % 60 == 0 && run.b.units[2].up() {
            run.b.units[2].hp = 0;
        }
        let mut ev = Vec::new();
        run.b.step(&run.r, &[Input::default(); 2], &mut ev);
        rises.extend(ev.into_iter().filter_map(|e| if let Event::Rise { unit, .. } = e { Some(unit) } else { None }));
    }
    assert_eq!(rises, [2]);
}

#[test]
fn the_ultimate_of_the_sunflower_is_a_beam_that_heals_friends_and_burns_enemies() {
    let mut run = in_ult(u(Sunflower, 5, 4), &[u(Nut, 1, 4), u(Nut, 5, 1), u(Buckethead, 1, 4), u(Buckethead, 5, 7)], "");
    for n in 1..3 {
        (run.b.units[n].hp, run.b.units[n].max_hp) = (100_000, 1_000_000);
    }
    run.b.units[3].armor = 0;
    run.b.units[3].pos = run.b.units[1].pos;
    let at = run.b.units[1].pos;
    let mut far = Vec::new();
    for t in 0..260 {
        let mut ev = Vec::new();
        run.b.step(&run.r, &[Input { mouse: Some(at), down: t > 2, ..Input::default() }, Input::default()], &mut ev);
        run.ev.extend(ev.into_iter().map(|e| (t, e)));
        if let Some(x) = run.b.ult_of(Side::Plants).filter(|x| x.t > run.r.ult_intro) {
            far.push(x.fly.dist2(at));
        }
        if !run.b.units[0].in_ult && t > 30 {
            break;
        }
    }
    // It takes its time to get there and then stays.
    assert!(far[3] > 0 && far[60] == 0);
    let burnt: Vec<i32> = run.ev.iter().filter_map(|(_, e)| if let Event::Hit { to: 3, lost, cause: Cause::Ult, .. } = e { Some(*lost) } else { None }).collect();
    assert!((24..=29).contains(&burnt.len()) && burnt.iter().all(|x| *x == 1500), "{burnt:?}");
    assert!(!run.ev.iter().any(|(_, e)| matches!(e, Event::Hit { to: 4, cause: Cause::Ult, .. })));
    // The one in the light is full with a shield on top; the other one gets the last share only.
    assert!(run.b.units[1].hp > 900_000 && run.b.units[1].shield == 300_000, "{} {}", run.b.units[1].hp, run.b.units[1].shield);
    let last: Vec<i32> = run.ev.iter().filter_map(|(_, e)| if let Event::Heal { to: 2, amount, .. } = e { (*amount > 100_000).then_some(*amount) } else { None }).collect();
    assert_eq!(last, [250_000]);
    // Left alone the stand-in takes the light to the wounded.
    let mut run = in_ult(u(Sunflower, 5, 4), &[u(Nut, 1, 1), u(Buckethead, 5, 7)], "");
    run.b.units[1].hp = 100_000;
    let run = run.go(90);
    assert!(run.b.units[1].hp > 400_000);
}

#[test]
fn frost_bell_freezes_a_cone_only() {
    let run = full(3, u(Frost, 1, 3), &[u(Normal, 1, 3), u(Normal, 1, 1), u(Buckethead, 3, 3)]).go(16);
    assert_eq!(run.skill_hits().iter().map(|h| h.0).collect::<Vec<_>>(), [1, 3]);
    assert!(run.b.units[1].stun >= 29 && run.b.units[2].stun == 0);
}

/// The sound of a frost bell in the middle, foes at the given distance from her in thousandths of a cell.
fn peal(star: u8, places: &[(i32, i32)]) -> Run {
    let foes: Vec<Spawn> = (0..places.len()).map(|n| u(Buckethead, 1 + n as u8, 1)).collect();
    let mut run = full(star, u(Frost, 3, 3), &foes);
    (run.r.cast_wait, run.b.units[0].ult, run.b.units[0].wait) = (1, -1, 1_000_000);
    let me = run.b.units[0].pos;
    for (n, (x, y)) in places.iter().enumerate() {
        run.b.units[n + 1].pos = me.add(V2::mc(*x, *y));
        (run.b.units[n + 1].hp, run.b.units[n + 1].max_hp, run.b.units[n + 1].armor, run.b.units[n + 1].wait) = (900_000, 900_000, 0, 1_000_000);
    }
    run
}

#[test]
fn the_four_star_bell_freezes_on_the_way_out_and_shatters_on_the_way_back() {
    // Two side by side ahead of her, one behind her.
    let run = peal(4, &[(2500, 0), (2500, 900), (-2500, 0)]).go(60);
    let atk = run.b.units[0].atk;
    let of = |n: u16| run.skill_hits().iter().filter(|h| h.0 == n).map(|h| h.1).collect::<Vec<_>>();
    let mut one = of(1);
    one.sort();
    assert_eq!(one, [pm(atk, 400), pm(atk, 1000), pm(atk, 1500)]);
    assert_eq!((of(2).len(), of(3).len()), (3, 0));
    let burst = run.first(|e| matches!(e, Event::ShotBurst { by: 0, .. }).then_some(())).unwrap().0;
    let froze = run.first(|e| matches!(e, Event::Stunned { unit: 1, steps: 45 }).then_some(())).unwrap().0;
    assert!(burst - froze > 10 && burst - froze < 45, "{froze} {burst}");
    assert!(run.casts() == 1 && run.b.units[0].spin == 0);
}

#[test]
fn whoever_has_no_freeze_left_is_not_shattered() {
    let mut run = peal(4, &[(2500, 0)]);
    // Has just been held as long as the limit allows.
    run.b.units[1].controls.push((0, 60));
    let run = run.go(60);
    assert_eq!(run.skill_hits().len(), 1);
}

#[test]
fn the_five_star_bell_rings_all_around_and_leaves_ice_for_three_seconds() {
    let mut run = peal(5, &[(2500, 0), (-2500, 0), (6000, 0)]).go(60);
    assert_eq!(run.skill_hits().iter().filter(|h| h.0 == 2).count(), 2);
    assert!(run.skill_hits().iter().all(|h| h.0 != 3));
    assert_eq!(Battle::load(&run.b.save()).unwrap(), run.b);
    // Somebody who was not struck walks onto the ice.
    assert_eq!(run.b.slowed(&run.r, 3), 0);
    run.b.units[3].pos = run.b.units[0].pos.add(V2::mc(0, 1500));
    run.b.units[0].energy = -1_000_000;
    let run = run.go(2);
    assert_eq!(run.b.slowed(&run.r, 3), 500);
    let run = run.go(80);
    assert_eq!((run.b.units[0].focus_n, run.b.slowed(&run.r, 3)), (0, 0));
}

#[test]
fn the_ultimate_of_the_frost_bell_taps_whoever_the_light_points_at_and_ends_with_a_crack() {
    let mut run = in_ult(u(Frost, 5, 3), &[u(Buckethead, 1, 3), u(Buckethead, 1, 4), u(Buckethead, 5, 3)], "");
    for n in 1..4 {
        (run.b.units[n].hp, run.b.units[n].max_hp, run.b.units[n].armor) = (90_000_000, 90_000_000, 0);
    }
    // The neighbour dies of the ice and breaks in his turn.
    run.b.units[2].hp = 1;
    let at = run.b.units[1].pos;
    let mut taps = 0;
    for t in 0..220 {
        // No button: she taps by herself, eight times.
        let hand = Input { mouse: Some(at.add(V2::mc(300, -300))), ..Input::default() };
        let mut ev = Vec::new();
        run.b.step(&run.r, &[hand, Input::default()], &mut ev);
        run.ev.extend(ev.into_iter().map(|e| (t, e)));
        if let Some(x) = run.b.ult_of(Side::Plants) {
            taps = 8 - x.tries;
        }
    }
    let power = run.b.power(&run.r, 0);
    let hits = |n: u16| run.ev.iter().filter_map(|(_, e)| if let Event::Hit { to, lost, cause: Cause::Ult, .. } = e { (*to == n).then_some(*lost) } else { None }).collect::<Vec<_>>();
    assert_eq!(taps, 8);
    let count = |share: i32| hits(1).iter().filter(|h| **h == pm(power, share)).count();
    assert_eq!([count(4000), count(1200), count(1500), hits(1).len()], [8, 1, 1, 10]);
    assert_eq!(hits(3), [pm(power, 1500)]);
    assert_eq!(run.ev.iter().filter(|(_, e)| matches!(e, Event::UltStroke { .. })).count(), 9);
    let frozen: i32 = run.ev.iter().filter_map(|(_, e)| if let Event::Stunned { unit: 3, steps } = e { Some(*steps) } else { None }).sum();
    assert_eq!(frozen, 60);
    let last = run.first(|e| if let Event::UltLast { hit_in, .. } = e { Some(*hit_in) } else { None }).unwrap();
    let end = run.first(|e| matches!(e, Event::UltEnd { .. }).then_some(())).unwrap().0;
    assert!(last.1 == 14 && end - last.0 == 22 && !run.b.units[0].in_ult);
}

#[test]
fn normal_flails_ten_times_and_walks_at_four_stars() {
    let run = full(3, u(Normal, 1, 3), &[u(Nut, 1, 3)]).go(15 + 91);
    assert_eq!(run.skill_hits().len(), 10);
    let mut run = full(4, u(Normal, 5, 3), &[u(Nut, 1, 1)]);
    run.b.units[0].ready = 5;
    let from = run.b.units[0].pos;
    let left = Input { cast: Some((0, V2::mc(0, 2500))), ..Input::default() };
    run.b.step(&run.r, &[Input::default(), left], &mut Vec::new());
    let run = run.go(15 + 90);
    assert!((from.x - run.b.units[0].pos.x - 3 * CELL).abs() < CELL / 5);
}

/// The sleepwalker flails once next to a nut; a second nut stands far off.
fn flail(star: u8, friends: u8) -> Run {
    let mut foes = vec![u(Nut, 1, 3), u(Nut, 5, 7)];
    foes.extend((0..friends).map(|n| u(Buckethead, 5, n % 7 + 1)));
    let mut run = full(star, u(Normal, 1, 3), &foes);
    (run.b.units[0].ready, run.b.units[0].ult, run.b.units[0].wait) = (1, -1, 1_000_000);
    run.go(15 + 90)
}
fn joined(run: &Run) -> Vec<usize> {
    run.ev.iter().filter_map(|(_, e)| if let Event::Joined { unit, .. } = e { Some(*unit as usize) } else { None }).collect()
}

#[test]
fn from_four_stars_on_the_pillow_makes_drowsy_and_a_small_sleepwalker_stands_up() {
    let three = flail(3, 0);
    assert!(joined(&three).is_empty() && three.b.units[1].slow_t == 0);
    let run = flail(4, 0);
    assert_eq!(run.skill_hits(), vec![(1, run.b.units[0].atk); 10]);
    assert_eq!((run.b.slowed(&run.r, 1), run.b.slowed(&run.r, 2)), (400, 0));
    assert_eq!(joined(&run), [3]);
    let kid = &run.b.units[3];
    assert!(kid.dreamt() && kid.who.is_none() && kid.star == 1 && kid.hp * 2 == kid.max_hp && !run.b.units[0].dreamt());
    assert_eq!(Battle::load(&run.b.save()).unwrap(), run.b);
    // He lies down once and for all, and dreams up nobody himself.
    let mut run = run;
    run.b.dream(&run.r, 3, 2, &mut Vec::new());
    assert_eq!(run.b.units.len(), 4);
    run.b.units[3].hp = 0;
    let run = run.go(1);
    assert_eq!(run.b.units[3].life, Life::Dead);
}

#[test]
fn a_five_star_sleepwalker_dreams_up_two_and_his_last_swing_puts_to_sleep() {
    let run = flail(5, 0);
    assert_eq!(joined(&run), [3, 4]);
    assert!(run.b.units[3].star == 2 && run.b.units[3].pos != run.b.units[4].pos);
    assert!(run.b.units[1].stun >= 35 && run.b.units[2].stun == 0 && run.b.slowed(&run.r, 1) == 550);
    // Ten on a side are enough: he, eight friends and one more.
    assert_eq!(joined(&flail(5, 8)).len(), 1);
}

#[test]
fn whom_a_sleepwalker_has_dreamt_up_strikes_no_tower() {
    let mut run = flail(5, 0);
    run.b.winner = Some(Side::Zombies);
    let full = [TOWERS; 2];
    assert_eq!(run.b.tower_loss(&full)[0].iter().sum::<i32>(), 5);
}

#[test]
fn the_ultimate_of_the_sleepwalker_runs_people_over_and_small_ones_tumble_out() {
    let mut run = in_ult(u(Normal, 1, 4), &[u(Nut, 2, 4), u(Pea, 4, 4), u(Pea, 5, 1)], "");
    run.b.units[2].hp = 1;
    let mut end = None;
    for t in 0..260 {
        let hand = Input { mouse: Some(V2::new(-2 * CELL, row_mid(4))), ..Input::default() };
        let mut ev = Vec::new();
        run.b.step(&run.r, &[Input::default(), hand], &mut ev);
        run.ev.extend(ev.into_iter().map(|e| (t, e)));
        if run.ev.iter().any(|(_, e)| matches!(e, Event::UltEnd { .. })) {
            end = Some(t);
            break;
        }
    }
    let power = run.b.power(&run.r, 0);
    let hits: Vec<(u16, i32)> = run.ev.iter().filter_map(|(_, e)| if let Event::Hit { to, lost, cause: Cause::Ult, .. } = e { Some((*to, *lost)) } else { None }).collect();
    assert_eq!(hits.iter().filter(|h| **h == (1, pm(power, 3000))).count(), 1, "{hits:?}");
    assert!(hits.contains(&(2, pm(power, 3000))) && hits.iter().all(|h| h.0 != 3), "{hits:?}");
    let start = run.first(|e| matches!(e, Event::UltStroke { .. }).then_some(())).unwrap().0;
    assert_eq!(end.unwrap() - start, crate::data::BED_STEPS - 1);
    // One for the pea he has run over, two when the bed breaks.
    assert_eq!(joined(&run).len(), 3);
    assert!(!run.b.units[0].in_ult && run.b.units[0].pos.x < CELL);
    // Left alone the stand-in finds somebody, and whoever stands where the bed breaks falls asleep.
    let mut run = in_ult(u(Normal, 1, 4), &[u(Nut, 2, 4)], "");
    let mut slept = false;
    for _ in 0..200 {
        let mut ev = Vec::new();
        run.b.step(&run.r, &Default::default(), &mut ev);
        slept |= ev.iter().any(|e| matches!(e, Event::Hit { to: 1, lost, cause: Cause::Ult, .. } if *lost == pm(power, 4500)));
        run.ev.extend(ev.into_iter().map(|e| (0, e)));
    }
    assert!(slept && run.ev.iter().filter(|(_, e)| matches!(e, Event::Hit { to: 1, cause: Cause::Ult, .. })).count() >= 3);
}

#[test]
fn ducking_bucket_throws_straight_shots_back() {
    let mut run = full(3, u(Buckethead, 1, 3), &[u(Pea, 4, 3)]);
    (run.b.units[0].duck, run.b.units[0].energy) = (60, 0);
    run.b.units[1].atk = 1000;
    let run = run.go(55);
    let (_, vel) = run.first(|e| if let Event::Reflected { unit: 0, vel, .. } = e { Some(*vel) } else { None }).unwrap();
    assert!(vel.x < 0);
    let back = run.first(|e| if let Event::Hit { by: 0, to: 1, lost, .. } = e { Some(*lost) } else { None }).unwrap().1;
    assert_eq!(back, 600);
    assert_eq!(run.b.units[0].armor, run.b.units[0].max_armor);
}

/// A bucket man who ducks at once next to a nut that hits hard; a second one stands two cells away, a third far off.
fn steam(star: u8) -> (Run, i32) {
    let mut run = full(star, u(Buckethead, 1, 4), &[u(Nut, 1, 4), u(Nut, 2, 1), u(Nut, 3, 1)]);
    let me = V2::mc(5000, 3500);
    (run.b.units[0].pos, run.b.units[0].ult, run.b.units[0].hp, run.b.units[0].max_hp) = (me, -1, 900_000, 900_000);
    (run.b.units[0].armor, run.b.units[0].max_armor, run.b.units[1].atk, run.r.cast_wait) = (900_000, 900_000, 1000, 1);
    for (n, at) in [(1, V2::mc(-800, 0)), (2, V2::mc(0, 2000)), (3, V2::mc(0, 3400))] {
        run.b.units[n].pos = me.add(at);
    }
    run.b.units[0].wait = 1_000_000;
    let mut saved = 0;
    // Three stars have to be shot at before they duck.
    if star == 3 {
        (run.b.units[0].duck, run.b.units[0].energy) = (60, 0);
    }
    for _ in 0..125 {
        run = run.go(1);
        saved = if run.b.units[0].duck > 0 { run.b.units[0].spin_dir.y } else { saved };
    }
    (run, saved)
}

#[test]
fn from_four_stars_on_the_bucket_man_pays_back_what_he_was_dealt_with_a_ring_of_steam() {
    let (run, saved) = steam(3);
    assert!(run.skill_hits().is_empty());
    let dealt: Vec<i32> = run.ev.iter().filter_map(|(_, e)| if let Event::Hit { to: 0, armor, .. } = e { Some(*armor) } else { None }).collect();
    assert!(saved >= 1000 && dealt.first() == Some(&500) && dealt.last() == Some(&1000), "half while he ducks: {dealt:?}");
    let (run, saved) = steam(4);
    let atk = run.b.units[0].atk;
    let blow = (pm(atk, 2000) + pm(saved, 400)).min(pm(atk, 10_000));
    assert!(saved >= 1000 && blow > pm(atk, 2000));
    assert_eq!(run.skill_hits(), [(1, blow), (2, blow)], "the third stands too far away");
}

#[test]
fn a_five_star_bucket_man_covers_the_friend_behind_him_and_his_steam_throws_back() {
    let (run, saved) = steam(5);
    let atk = run.b.units[0].atk;
    let blow = (pm(atk, 2000) + pm(saved, 600)).min(pm(atk, 10_000));
    assert_eq!(run.skill_hits(), [(1, blow), (2, blow)]);
    assert_eq!(run.ev.iter().filter(|(_, e)| matches!(e, Event::Pushed { by: 0, .. })).count(), 2);

    let mut run = full(5, u(Buckethead, 1, 4), &[u(Normal, 2, 4), u(Normal, 2, 1), u(Nut, 1, 4)]);
    let me = run.b.units[0].pos;
    run.b.units[1].pos = me.add(V2::mc(1000, 0));
    run.b.units[0].duck = 30;
    let mut ev = Vec::new();
    let blow = |to: u16| Blow { by: 3, to, amount: 1000, dir: V2::mc(1000, 0), cause: Cause::Lob };
    run.b.land(&run.r, &[blow(1), blow(2)], &mut ev);
    let lost: Vec<i32> = ev.iter().filter_map(|e| if let Event::Hit { lost, .. } = e { Some(*lost) } else { None }).collect();
    assert_eq!((lost, run.b.units[0].spin_dir.y), (vec![500, 1000], 1000));
}

#[test]
fn the_ultimate_of_the_bucket_man_traps_whoever_is_in_the_light_and_shakes_them_by_itself() {
    let play = || {
        let mut run = in_ult(u(Buckethead, 1, 4), &[u(Nut, 2, 2), u(Pea, 3, 2), u(Pea, 3, 7)], "");
        let at = run.b.units[1].pos;
        run.b.units[2].pos = at.add(V2::mc(1000, 0));
        let mut falls = 0;
        for t in 0..(run.r.ult_intro + 160) {
            let hand = Input { mouse: Some(at), ..Input::default() };
            let mut ev = Vec::new();
            run.b.step(&run.r, &[Input::default(), hand], &mut ev);
            falls += ev.iter().filter(|e| matches!(e, Event::UltStroke { .. })).count();
            if run.b.ult_of(Side::Zombies).is_some_and(|x| x.fly_left > 0 && x.tries == 3) {
                assert!(!run.b.units[1].free() && !run.b.units[2].free() && run.b.units[3].free());
            }
            run.ev.extend(ev.into_iter().map(|e| (t, e)));
        }
        assert!(falls == 3 && !run.b.units[0].in_ult);
        let hits: Vec<(u16, i32)> = run.ev.iter().filter_map(|(_, e)| if let Event::Hit { to, lost, cause: Cause::Ult, .. } = e { Some((*to, *lost)) } else { None }).collect();
        assert!(hits.iter().all(|h| h.0 != 3));
        let power = run.b.power(&run.r, 0);
        [2000, 1600, 3000].map(|share| hits.iter().filter(|h| h.0 == 1 && h.1 == pm(power, share)).count())
    };
    let hits = play();
    assert!(hits[0] >= 1 && hits[1] >= 3 && hits[2] >= 1, "{hits:?}");
}

#[test]
fn digger_moves_to_another_back_and_keeps_its_tower_row() {
    let mut run = full(3, u(Digger, 1, 3), &[u(Pea, COLS, 3), u(Frost, COLS - 1, 1)]);
    run.b.units[0].energy = 0;
    let mut run = run.go(120);
    run.b.units[0].energy = run.r.energy_full;
    let run = run.go(60);
    assert_eq!(run.skill_hits().first().map(|h| h.0), Some(2));
    // With one enemy left he digs behind that one.
    let mut alone = full(3, u(Digger, 1, 3), &[u(Nut, COLS - 2, 3)]);
    alone.b.units[0].energy = 0;
    let mut alone = alone.go(130);
    alone.b.units[0].energy = alone.r.energy_full;
    assert_eq!(alone.go(70).skill_hits().first().map(|h| h.0), Some(1));
    assert_eq!((run.b.units[0].lane, run.b.units[0].home.row), (1, 3));
}

/// One dig from row 3 to the pea in the back corner; a nut stands on the way, a frost bell next to the pea, a nut far off.
fn dig(star: u8) -> Run {
    let mut run = full(star, u(Digger, 1, 3), &[u(Pea, 5, 3), u(Nut, 2, 3), u(Frost, 5, 4), u(Nut, 1, 7)]);
    (run.b.units[0].energy, run.b.units[0].ult) = (0, -1);
    // Up from his opening tunnel; then he stands before their front.
    let mut run = run.go(80);
    run.ev.clear();
    let at = run.b.units[2].pos.add(V2::mc(1200, 0));
    let me = &mut run.b.units[0];
    (me.pos, me.target, me.wind, me.wait) = (at, NONE, 0, 0);
    run.b.boons[1].safe = true;
    for f in &mut run.b.units[1..] {
        f.controls.clear();
    }
    run.b.units[0].cast = 1;
    run.b.units[0].cast_at = run.b.units[1].pos;
    run
}

#[test]
fn a_four_star_digger_leaves_a_trench_and_comes_up_under_everybody_around() {
    let mut run = dig(4).go(20);
    assert!(run.b.units[0].life == Life::Under);
    // The trench grows behind him: the nut near his hole has stumbled, the pea at the end not yet.
    let trip = pm(run.b.units[0].atk, 600);
    assert_eq!(run.skill_hits(), [(2, trip)]);
    assert!(run.b.units[2].slow_t > 0 && run.b.units[1].slow_t == 0);
    run = run.go(30);
    let blast = pm(run.b.units[0].atk, 1800);
    let hits = run.skill_hits();
    let back = pm(blast, 1000 + run.r.flank_bonus);
    for n in [1, 3] {
        assert!(hits.iter().any(|h| h.0 == n && [blast, back].contains(&h.1)), "{hits:?}");
        assert!(run.ev.iter().any(|(_, e)| matches!(e, Event::Pushed { unit, by: 0, .. } if *unit == n)));
    }
    assert!(hits.iter().all(|h| h.0 != 4) && hits.iter().filter(|h| h.0 == 2).count() == 1, "{hits:?}");
    assert!(run.b.units[2].slow_t > 0 && run.b.units[0].trench().is_some());
    // The trench closes again, and nobody is held by it any longer.
    let run = run.go(120);
    assert!(run.b.units[0].trench().is_none() || run.casts() > 1);
}

#[test]
fn a_five_star_digger_dives_again_to_a_second_victim_unless_he_is_dazed() {
    let run = dig(5).go(110);
    let ups: Vec<V2> = run.ev.iter().filter_map(|(_, e)| if let Event::Emerge { at, .. } = e { Some(*at) } else { None }).collect();
    assert_eq!(ups.len(), 2);
    assert!(ups[0] != ups[1]);
    let three = dig(4).go(110);
    assert_eq!(three.ev.iter().filter(|(_, e)| matches!(e, Event::Emerge { .. })).count(), 1);
    let mut run = dig(5);
    while run.b.units[0].dash_left == 0 {
        assert!(run.b.tick < 200);
        run = run.go(1);
    }
    run.b.stun(&run.r, 0, 30, &mut Vec::new());
    let run = run.go(40);
    assert_eq!(run.ev.iter().filter(|(_, e)| matches!(e, Event::Emerge { .. })).count(), 1);
}

#[test]
fn the_ultimate_of_the_digger_undermines_his_way_and_ends_in_a_geyser() {
    let mut run = in_ult(u(Digger, 1, 4), &[u(Pea, 3, 4), u(Nut, 1, 1)], "");
    run = run.go(80);
    (run.b.units[0].ult, run.b.units[0].ult_wait, run.b.units[0].pos, run.b.units[0].energy) = (0, 1, V2::new(WIDTH / 2, row_mid(4)), 0);
    run.ev.clear();
    let pea = run.b.units[1].pos;
    let (mut under, mut first) = (0, None);
    for t in 0..230 {
        let hand = Input { mouse: Some(V2::new(0, pea.y)), down: true, ..Input::default() };
        let mut ev = Vec::new();
        run.b.step(&run.r, &[Input::default(), hand], &mut ev);
        let me = &run.b.units[0];
        under += (me.in_ult && !me.up()) as i32;
        if first.is_none() && me.in_ult && me.pos.within(pea, mc(900)) {
            first = Some(t);
        }
        run.ev.extend(ev.into_iter().map(|e| (t, e)));
        if run.ev.iter().any(|(_, e)| matches!(e, Event::UltEnd { .. })) {
            break;
        }
    }
    assert!((140..=150).contains(&under) && run.b.units[0].up() && !run.b.units[0].in_ult, "{under}");
    let hits: Vec<(i32, u16, i32)> = run.ev.iter().filter_map(|(t, e)| if let Event::Hit { to, lost, cause: Cause::Ult, .. } = e { Some((*t, *to, *lost)) } else { None }).collect();
    let power = run.b.power(&run.r, 0);
    // The ground falls in behind him, not under him; the pea is struck by that and, two and a half cells from his exit, not by the last blow.
    assert_eq!((hits[0].1, hits[0].2), (1, pm(power, 2000)));
    assert!(hits[0].0 >= first.unwrap() + 20 && hits.iter().all(|h| h.1 == 1), "{hits:?}");
    assert_eq!(run.ev.iter().filter(|(_, e)| matches!(e, Event::UltLast { .. })).count(), 1);
}

fn row_mid(row: u8) -> i32 {
    crate::board::row_y(row)
}

#[test]
fn charger_rushes_again_into_the_next_row() {
    let run = full(3, u(Charger, 3, 3), &[u(Nut, 2, 2)]);
    let mut run = run;
    run.b.units[0].charging = false;
    let run = run.go(70);
    assert_eq!(run.skill_hits(), [(1, run.b.units[0].atk * 2)]);
    assert!(run.b.units[1].pos.x < Cell::new(2, 2).center(Side::Plants).x);
}

/// Dashes through two bodies one behind the other; a third stands two rows away.
fn plough(star: u8) -> (Run, [i32; 2]) {
    let mut run = full(star, u(Charger, 2, 3), &[u(Nut, 1, 3), u(Pea, 2, 3), u(Pea, 1, 5)]);
    (run.b.units[0].charging, run.b.units[0].ult) = (false, -1);
    let old = [run.b.units[1].pos.x, run.b.units[2].pos.x];
    while !run.ev.iter().any(|(_, e)| matches!(e, Event::DashEnd { .. })) {
        assert!(run.b.tick < 200);
        run = run.go(1);
    }
    (run, old)
}

#[test]
fn a_four_star_charger_drives_everybody_he_meets_along_and_dazes_them_at_the_end() {
    let (run, old) = plough(4);
    let atk = run.b.units[0].atk;
    assert_eq!(run.skill_hits(), [(1, pm(atk, 2000)), (2, pm(atk, 2000))], "each once, the one in the other row not at all");
    let x = |n: usize| run.b.units[n].pos.x;
    assert!((old[0] - x(1) - 3 * CELL).abs() < CELL / 5, "three cells: {}", old[0] - x(1));
    assert!(x(2) < old[1] - 2 * CELL && x(2) < x(1) && x(1) < x(0), "still in a line in front of him");
    let dazed: Vec<u16> = run.ev.iter().filter_map(|(_, e)| if let Event::Stunned { unit, steps: 30 } = e { Some(*unit) } else { None }).collect();
    assert_eq!(dazed, [1, 2]);
}

#[test]
fn a_five_star_charger_drives_farther_and_ends_in_a_slam() {
    let (run, old) = plough(5);
    let atk = run.b.units[0].atk;
    assert!(run.b.units[2].pos.x >= 0 && old[1] - run.b.units[2].pos.x > 3 * CELL - CELL / 5);
    let hits = run.skill_hits();
    assert_eq!(hits[..2], [(1, pm(atk, 1600)), (2, pm(atk, 1600))]);
    assert!(hits[2..].contains(&(1, pm(atk, 600))) && hits.iter().all(|h| h.0 != 3), "{hits:?}");
    assert!(run.b.units[1].stun > 30);
}

#[test]
fn a_charger_stopped_in_his_run_lets_go_of_the_heap() {
    let mut run = full(4, u(Charger, 2, 3), &[u(Nut, 1, 3)]);
    run.b.units[0].charging = false;
    while run.b.units[0].herd.is_empty() {
        assert!(run.b.tick < 200);
        run = run.go(1);
    }
    run.b.stun(&run.r, 0, 30, &mut Vec::new());
    let at = run.b.units[1].pos;
    let run = run.go(3);
    assert!(run.b.units[1].free() && run.b.units[1].pos == at);
}

#[test]
fn the_last_flight_of_the_slingshot_shakes_the_ground_where_it_ends() {
    let mut run = in_ult(u(Charger, 5, 4), &[u(Nut, 5, 1), u(Nut, 5, 7)], "");
    let mut quake = None;
    for t in 0..330 {
        let me = run.b.units[0].pos;
        // To and fro along row 4, where nobody stands; before the last landing somebody is put beside him.
        let hand = Input { mouse: Some(V2::new(-5 * CELL, row_mid(4))), ..Input::default() };
        let mut ev = Vec::new();
        if run.b.ult_of(Side::Zombies).is_some_and(|x| x.tries == 0) && quake.is_none() {
            run.b.units[1].pos = me.add(V2::mc(0, 1500));
        }
        run.b.step(&run.r, &[Input::default(), hand], &mut ev);
        run.ev.extend(ev.iter().filter(|e| matches!(e, Event::UltStroke { .. })).map(|e| (t, *e)));
        if let Some(Event::DashEnd { at, .. }) = ev.iter().find(|e| matches!(e, Event::DashEnd { .. })) {
            assert_eq!(run.ev.len(), 3, "only the last landing");
            quake = Some((t, *at));
            let hit: Vec<u16> = ev.iter().filter_map(|e| if let Event::Hit { to, cause: Cause::Ult, .. } = e { Some(*to) } else { None }).collect();
            assert_eq!(hit, [1]);
            assert!(run.b.units[1].stun > 0 && run.b.units[1].push_t > 0 && !run.b.units[0].in_ult);
            // What he does with his ordinary skill afterwards is another matter.
            break;
        }
    }
    assert!(quake.is_some());
}

/// A full bell ringer in the middle of the board; the bell comes down one cell in front of him.
fn toll(star: u8, places: &[(i32, i32)]) -> (Run, V2) {
    let foes: Vec<Spawn> = (0..places.len()).map(|n| u(Nut, 1 + n as u8, 1)).collect();
    let mut run = full(star, u(Gargantuar, 1, 4), &foes);
    let me = run.b.units[0].pos;
    let spot = me.add(V2::mc(-1000, 0));
    run.b.units[0].ult = -1;
    run.b.units[0].wait = 1_000_000;
    for (n, (x, y)) in places.iter().enumerate() {
        run.b.units[n + 1].pos = spot.add(V2::mc(*x, *y));
    }
    (run, spot)
}

#[test]
fn a_three_star_bell_ringer_shakes_everybody_around_the_bell_once() {
    let (run, _) = toll(3, &[(0, 0), (0, 1500), (-1800, 0), (0, 2300)]);
    let run = run.go(16);
    let blow = pm(run.b.units[0].atk, 1500);
    assert_eq!(run.skill_hits(), [(1, blow), (2, blow), (3, blow)]);
    let dazed: Vec<u16> = run.ev.iter().filter_map(|(_, e)| if let Event::Stunned { unit, steps: 24 } = e { Some(*unit) } else { None }).collect();
    assert_eq!(dazed, [1, 2, 3]);
}

#[test]
fn from_four_stars_on_three_rings_run_outwards_and_each_strikes_once() {
    let (run, _) = toll(4, &[(0, 0), (0, 2500), (0, 3500)]);
    let mut run = run;
    run.r.cast_wait = 1;
    let run = run.go(60);
    let when = |n: u16| run.ev.iter().filter_map(|(t, e)| if let Event::Hit { to, cause: Cause::Skill, .. } = e { (*to == n).then_some(*t) } else { None }).collect::<Vec<_>>();
    let (near, far) = (when(1), when(2));
    assert_eq!((near.len(), far.len(), when(3).len()), (3, 3, 0));
    assert_eq!([near[1] - near[0], near[2] - near[1]], [9, 9]);
    assert!(far[0] - near[0] >= 8, "it takes the ring a while to get there: {near:?} {far:?}");
    assert!(run.skill_hits().iter().all(|h| h.1 == pm(run.b.units[0].atk, 750)));
    assert!(run.casts() == 1 && run.b.units[0].spin == 0);
}

#[test]
fn the_last_ring_of_a_five_star_bell_ringer_throws_everybody_back() {
    let (run, spot) = toll(5, &[(-500, 0), (-3000, 0)]);
    let mut run = run;
    run.r.cast_wait = 1;
    let run = run.go(70);
    assert_eq!(run.skill_hits().len(), 6);
    let pushed = |n: u16| run.ev.iter().filter(|(_, e)| matches!(e, Event::Pushed { unit, by: 0, .. } if *unit == n)).count();
    assert_eq!((pushed(1), pushed(2)), (1, 1));
    assert!(!run.b.units[2].pos.within(spot, mc(3500)));
}

#[test]
fn the_ultimate_of_the_bell_ringer_is_three_growing_blows_towards_the_mouse() {
    // Units 1 to 3 stand 1.5, 2.6 and 3.6 cells above the place of the blows, unit 4 far behind him.
    let mut run = in_ult(u(Gargantuar, 1, 4), &[u(Nut, 1, 1), u(Nut, 2, 1), u(Nut, 3, 1), u(Nut, 5, 1)], "");
    run.b.units[0].pos = V2::mc(5500, 4500);
    let spot = run.b.units[0].pos.add(V2::mc(0, 1800));
    let places = [V2::mc(1500, 0), V2::mc(-2600, 0), V2::mc(3600, 0)].map(|p| spot.add(p));
    let mut blows: Vec<(i32, Vec<(u16, i32)>)> = Vec::new();
    for t in 0..(run.r.ult_intro + 120) {
        for (n, p) in places.iter().enumerate() {
            run.b.units[n + 1].pos = *p;
        }
        run.b.units[4].pos = V2::mc(5500, 0);
        let hand = Input { mouse: Some(V2::mc(5500, 9000)), down: true, ..Input::default() };
        let mut ev = Vec::new();
        run.b.step(&run.r, &[Input::default(), hand], &mut ev);
        if ev.iter().any(|e| matches!(e, Event::UltStroke { .. })) {
            blows.push((t, ev.iter().filter_map(|e| if let Event::Hit { to, lost, cause: Cause::Ult, .. } = e { Some((*to, *lost)) } else { None }).collect()));
        }
        run.ev.extend(ev.into_iter().map(|e| (t, e)));
    }
    assert_eq!(blows.iter().map(|b| b.1.iter().map(|h| h.0).collect::<Vec<_>>()).collect::<Vec<_>>(), [vec![1], vec![1, 2], vec![1, 2, 3]]);
    assert!(blows[0].1[0].1 < blows[1].1[0].1 && blows[1].1[0].1 < blows[2].1[0].1, "{blows:?}");
    // The swing seen on the screen starts exactly as long before the blow as it says.
    let swings: Vec<i32> = run.ev.iter().filter_map(|(t, e)| if let Event::AttackStart { unit: 0, hit_in, .. } = e { Some(t + hit_in) } else { None }).take(3).collect();
    assert_eq!(swings, blows.iter().map(|b| b.0).collect::<Vec<_>>());
    assert!(!run.b.units[0].in_ult);
}

#[test]
fn the_hammer_of_the_bell_ringer_hurts_the_neighbours_as_well() {
    let mut run = full(1, u(Gargantuar, 1, 3), &[u(Nut, 1, 3), u(Nut, 1, 2), u(Nut, 1, 5)]);
    let at = run.b.units[1].pos;
    run.b.units[2].pos = at.add(V2::mc(0, -900));
    let run = run.go(60);
    let hit: Vec<u16> = run.ev.iter().filter_map(|(_, e)| if let Event::Hit { by: 0, to, cause: Cause::Melee, .. } = e { Some(*to) } else { None }).collect();
    assert_eq!(hit, [1, 2]);
}

#[test]
fn newspaper_swats_a_half_circle() {
    let run = full(3, u(Newspaper, 1, 3), &[u(Nut, 1, 3), u(Pea, 1, 2), u(Pea, 5, 4)]).go(16);
    assert_eq!(run.skill_hits().iter().map(|h| h.0).collect::<Vec<_>>(), [1, 2]);
    assert_eq!(run.b.units[0].focus_n, 0);
}

#[test]
fn scraps_of_paper_cut_whoever_is_near_and_catch_four_shots() {
    let mut run = full(4, u(Newspaper, 1, 3), &[u(Nut, 1, 3), u(Pea, 5, 3)]);
    // The nut does not stand in the way of the pea, and nobody is hurt enough to change anything.
    run.b.units[0].pos = run.b.units[1].pos.add(V2::mc(0, 900));
    (run.b.units[0].hp, run.b.units[0].max_hp) = (1_000_000, 1_000_000);
    let run = run.go(17);
    let (at, shots) = (run.b.units[0].pos, run.b.units[0].spin_dir.x);
    assert!(run.b.units[0].focus_n > 80 && shots == 4);
    let mut run = run;
    for k in 0..5 {
        run.b.shots.push(Shot { id: 900 + k, by: 2, side: Side::Plants, pos: at.add(V2::mc(-600, 0)), vel: V2::new(12_000, 0), left: 5, damage: 77, width: 0, pierce: false, hit: vec![], make: Make::Plain, burst: 0, wait: 0 });
    }
    let run = run.go(100);
    let through = run.ev.iter().filter(|(_, e)| matches!(e, Event::Hit { to: 0, lost: 77, .. })).count();
    assert_eq!((through, run.b.units[0].focus_n), (1, 0));
    // The sweep, then a cut every half second for three seconds.
    assert_eq!(run.skill_hits().iter().filter(|h| h.0 == 1).count(), 7);
}

#[test]
fn newspaper_sweeps_all_around_at_five_stars() {
    let mut run = full(5, u(Newspaper, 1, 3), &[u(Nut, 1, 3), u(Pea, 1, 2)]);
    let at = run.b.units[0].pos;
    run.b.units[1].pos = at.add(V2::mc(1000, 0));
    run.b.units[2].pos = at.add(V2::mc(-1500, 0));
    run.b.units[0].ult = -1;
    let run = run.go(17);
    let mut hit: Vec<u16> = run.skill_hits().iter().map(|h| h.0).collect();
    hit.sort();
    assert_eq!(hit, [1, 2]);
}

#[test]
fn only_a_furious_reader_drinks_from_his_blows() {
    let mut b = Run::new(&[u(Nut, 5, 3), Spawn::new(Newspaper, 2, 1, 3)]).dark().b;
    let blow = [Blow { by: 1, to: 0, amount: 1000, dir: V2::new(-1000, 0), cause: Cause::Melee }];
    b.units[1].hp -= 500;
    let hp = b.units[1].hp;
    b.land(&Rules::flat(), &blow, &mut Vec::new());
    assert_eq!(b.units[1].hp, hp);
    b.units[1].raging = true;
    b.land(&Rules::flat(), &blow, &mut Vec::new());
    assert_eq!(b.units[1].hp, hp + 150);
}

#[test]
fn blades_of_paper_fly_at_the_light_faster_and_faster_and_the_last_cut_takes_all_in_front() {
    let mut run = full(5, u(Newspaper, 1, 3), &[u(Nut, 3, 3), u(Pea, 4, 3), u(Nut, 2, 1)]);
    (run.b.units[0].energy, run.b.units[0].ult) = (0, 1);
    let mut thrown: Vec<i32> = vec![];
    for t in 0..220 {
        let hand = Input { mouse: Some(run.b.units[2].pos), ..Input::default() };
        let mut ev = Vec::new();
        run.b.step(&run.r, &[Input::default(), hand], &mut ev);
        thrown.extend(ev.iter().filter(|e| matches!(e, Event::UltStroke { .. })).map(|_| t));
        run.ev.extend(ev.into_iter().map(|e| (t, e)));
    }
    assert_eq!(thrown.len(), 14);
    assert!(thrown.windows(3).all(|w| w[2] - w[1] <= w[1] - w[0]), "{thrown:?}");
    let hits = |n: u16| run.ev.iter().filter(|(_, e)| matches!(e, Event::Hit { to, cause: Cause::Ult, .. } if *to == n)).count();
    // Through the first on the line to the second.
    assert!(hits(1) == 15 && hits(2) >= 14, "{} {}", hits(1), hits(2));
    assert!(run.b.units[0].raging && !run.b.units[0].in_ult);
}

#[test]
fn sweep_follows_the_light_without_any_button() {
    let foes: Vec<Spawn> = (1..=ROWS).map(|r| u(Normal, 3, r)).collect();
    let mut run = full(5, u(Pea, 5, 3), &foes);
    run.b.units[0].energy = 0;
    run.b.units[0].ult = 1;
    let mut shots = 0;
    for t in 0..240 {
        let hand = Input { mouse: Some(V2::mc(9000, 500)), ..Input::default() };
        let mut ev = Vec::new();
        run.b.step(&run.r, &[hand, Input::default()], &mut ev);
        shots += ev.iter().filter(|e| matches!(e, Event::UltStroke { .. })).count();
        run.ev.extend(ev.into_iter().map(|e| (t, e)));
    }
    // Five seconds, twelve shots each, a few more for the kills.
    assert!((59..=80).contains(&shots), "{shots}");
    let last = run.first(|e| matches!(e, Event::UltLast { .. }).then_some(())).unwrap().0;
    let hit: Vec<u16> = run.ev.iter().filter_map(|(t, e)| if let Event::Hit { to, cause: Cause::Ult, .. } = e { (*t < last).then_some(*to) } else { None }).collect();
    assert!(!hit.is_empty() && hit.iter().all(|n| *n <= 2), "only the far rows lie on the line: {hit:?}");
    let (start, end) = (run.first(|e| matches!(e, Event::UltStart { .. }).then_some(())).unwrap().0, run.first(|e| matches!(e, Event::UltEnd { .. }).then_some(())).unwrap().0);
    // Five seconds of sweeping, then the last pea.
    assert_eq!(end - start, 203);
}

#[test]
fn sling_flies_at_the_light_three_times_by_itself_and_bounces() {
    let mut run = full(5, u(Charger, 1, 3), &[u(Nut, 3, 3), u(Nut, 3, 1)]);
    run.b.units[0].charging = false;
    (run.b.units[0].energy, run.b.units[0].ult) = (0, 1);
    let mut launches = 0;
    for t in 0..230 {
        let hand = Input { mouse: Some(run.b.units[1].pos), ..Input::default() };
        let mut ev = Vec::new();
        run.b.step(&run.r, &[Input::default(), hand], &mut ev);
        launches += ev.iter().filter(|e| matches!(e, Event::UltStroke { .. })).count();
        run.ev.extend(ev.into_iter().map(|e| (t, e)));
        let p = run.b.units[0].pos;
        assert!(p.x >= 0 && p.x <= WIDTH);
    }
    assert_eq!(launches, 3);
    let hit: Vec<u16> = run.ev.iter().filter_map(|(_, e)| if let Event::Hit { to, cause: Cause::Ult, .. } = e { Some(*to) } else { None }).collect();
    assert!(hit.contains(&1) && !hit.contains(&2), "{hit:?}");
}

/// A walnut that strikes at once: one enemy right in front of him, one in the next row beside the hedge, one far down his row.
fn bash(star: u8) -> Run {
    let mut run = full(star, u(Nut, 1, 4), &[u(Buckethead, 1, 4), u(Buckethead, 1, 5), u(Buckethead, 5, 4)]);
    run.r.cast_wait = 1;
    let me = run.b.units[0].pos;
    for (n, at) in [(1, V2::mc(1000, 0)), (2, V2::mc(1000, 1000)), (3, V2::mc(4500, 0))] {
        (run.b.units[n].pos, run.b.units[n].armor) = (me.add(at), 0);
    }
    (run.b.units[0].ult, run.b.units[0].wait) = (-1, 1_000_000);
    run
}

#[test]
fn from_four_stars_on_the_walnut_raises_a_hedge_that_pricks_and_holds() {
    let run = bash(3).go(110);
    assert_eq!(run.skill_hits(), [(1, pm(run.b.units[0].atk, 3000))], "three stars: the blow only");
    let mut run = bash(4);
    let atk = run.b.units[0].atk;
    let (blow, prick) = (pm(atk, 4000), pm(atk, 1500));
    run = run.go(18);
    assert_eq!(run.skill_hits(), [(1, blow)], "whoever flies away from the blow is not pricked, the next row stands free");
    run = run.go(95);
    let hits = run.skill_hits();
    assert!(hits.iter().filter(|h| **h == (1, prick)).count() >= 1, "he walks back into it: {hits:?}");
    let caught = run.first(|e| matches!(e, Event::Stunned { unit: 1, .. }).then_some(())).unwrap().0;
    let first = run.first(|e| matches!(e, Event::Hit { to: 1, lost, .. } if *lost == prick).then_some(())).unwrap().0;
    assert_eq!(caught, first);
    assert_eq!(run.b.units[0].focus_n, 0, "gone after three seconds");
}

#[test]
fn at_five_stars_the_hedge_closes_three_rows() {
    let mut run = bash(5);
    // Beside the blow, so that it does not throw him away: in the next row, right at the hedge.
    run.b.units[2].pos = run.b.units[0].pos.add(V2::mc(800, 1500));
    run.b.units[2].stun = 60;
    let run = run.go(40);
    let atk = run.b.units[0].atk;
    let hits = run.skill_hits();
    assert!(hits.contains(&(1, pm(atk, 5000))) && hits.contains(&(2, pm(atk, 2000))), "{hits:?}");
}

/// Lets him roll with this hand; returns the run after the ultimate.
fn rolls(foes: &[Spawn], hand: impl Fn(&Battle, i32) -> Input) -> Run {
    let mut run = in_ult(u(Nut, 1, 4), foes, "");
    for t in 0..230 {
        let mut ev = Vec::new();
        let hand = hand(&run.b, t);
        run.b.step(&run.r, &[hand, Input::default()], &mut ev);
        assert!((0..=WIDTH).contains(&run.b.units[0].pos.x) && (0..=HEIGHT).contains(&run.b.units[0].pos.y));
        run.ev.extend(ev.into_iter().map(|e| (t, e)));
        if run.ev.iter().any(|(_, e)| matches!(e, Event::UltEnd { .. })) {
            break;
        }
    }
    run
}

#[test]
fn the_rolling_walnut_follows_the_mouse_and_hits_by_his_life() {
    let run = rolls(&[u(Normal, 2, 4), u(Normal, 5, 1)], |b, _| Input { mouse: Some(b.units[1].pos), down: true, ..Input::default() });
    let hits: Vec<(u16, i32)> = run.ev.iter().filter_map(|(_, e)| if let Event::Hit { to, lost, cause: Cause::Ult, .. } = e { Some((*to, *lost)) } else { None }).collect();
    // 1200 points at one star, times six, 12% of it, in tenths.
    assert!(hits.len() >= 3 && hits.iter().all(|h| h.0 == 1 && (h.1 == 8640 || h.1 == pm(8640, 1400))), "{hits:?}");
    let (start, end) = (run.first(|e| matches!(e, Event::UltStart { .. }).then_some(())).unwrap().0, run.first(|e| matches!(e, Event::UltEnd { .. }).then_some(())).unwrap().0);
    assert_eq!(end - start, run.r.ult_intro + 179);
    assert_eq!(run.b.units[1].taunt_by, 0, "where he stops they go for him");
}

#[test]
fn the_rolling_walnut_has_weight_and_the_stand_in_hits_too() {
    // Steers to the enemy's edge, then back: he does not turn on the spot.
    let run = rolls(&[u(Buckethead, 5, 1)], |b, t| Input { mouse: Some(if t < 45 { V2::new(WIDTH, b.units[0].pos.y) } else { V2::new(0, b.units[0].pos.y) }), down: t > 2, ..Input::default() });
    assert!(run.b.units[0].pos.x < WIDTH / 4);
    let mut run = in_ult(u(Nut, 1, 4), &[u(Buckethead, 5, 6)], "");
    let mut far = 0;
    for t in 0..60 {
        let before = run.b.units[0].pos;
        run.b.step(&run.r, &[Input { mouse: Some(V2::new(if t < 45 { WIDTH } else { 0 }, before.y)), down: t > 2, ..Input::default() }, Input::default()], &mut Vec::new());
        far = far.max((run.b.units[0].pos.x - before.x) * (t >= 45) as i32);
    }
    assert!(far > 3000, "still rolling on after the mouse has turned: {far}");
    let run = rolls(&[u(Normal, 2, 2), u(Normal, 2, 6)], |_, _| Input::default());
    assert!(run.ev.iter().any(|(_, e)| matches!(e, Event::Hit { by: 0, cause: Cause::Ult, .. })));
}

/// A five-star unit whose ultimate has just begun, against foes that do not die.
fn in_ult(me: Spawn, foes: &[Spawn], set: &str) -> Run {
    let mut run = full(5, me, foes);
    set.split_whitespace().for_each(|s| run.r.set(s).unwrap());
    // The attack is worked out when a unit appears, so it has to follow the numbers just set.
    run.b.units[0].atk = Run::with(run.r.clone(), &[Spawn { star: 5, ..me }]).b.units[0].atk;
    (run.b.units[0].charging, run.b.units[0].energy, run.b.units[0].ult, run.b.units[0].ult_wait) = (false, 0, 0, 1);
    run
}

/// Runs until the ultimate of unit 0 is over and returns whom it has struck, with the damage.
fn struck(mut run: Run, mouse: impl Fn(&Battle) -> Option<V2>) -> std::collections::BTreeMap<u16, i64> {
    let side = run.b.units[0].side;
    let mut out = std::collections::BTreeMap::new();
    for _ in 0..400 {
        let mut input = [Input::default(); 2];
        input[side.i()].mouse = mouse(&run.b);
        let mut ev = Vec::new();
        run.b.step(&run.r, &input, &mut ev);
        for e in &ev {
            if let Event::Hit { by: 0, to, lost, cause: Cause::Ult, .. } = e {
                *out.entry(*to).or_default() += *lost as i64;
            }
        }
        if ev.iter().any(|e| matches!(e, Event::UltEnd { unit: 0, .. })) {
            return out;
        }
    }
    panic!("it never ends");
}

/// Two enemies who stand still and cannot die: unit 1 close by, unit 2 far off in another row. Unit 3 is a friend at the back.
fn field(kind: Kind) -> Run {
    let (foe, friend) = if kind.side() == Side::Plants { (Buckethead, Nut) } else { (Nut, Buckethead) };
    let mut run = in_ult(u(kind, 3, 4), &[u(foe, 3, 4), u(foe, 4, 1), u(friend, 5, 7)], "");
    for n in [1, 2] {
        (run.b.units[n].hp, run.b.units[n].max_hp, run.b.units[n].armor, run.b.units[n].stun) = (900_000_000, 900_000_000, 0, 9999);
    }
    run
}

#[test]
fn every_ultimate_goes_where_the_light_points_and_never_at_a_friend() {
    let get = |v: &std::collections::BTreeMap<u16, i64>, n: u16| v.get(&n).copied().unwrap_or(0);
    for kind in [Pea, MelonPult, Frost, Nut, Normal, Buckethead, Digger, Charger, Gargantuar] {
        // The bell ringer stays where he is, so his far one stands in reach.
        let mut far = field(kind);
        if kind == Gargantuar {
            far.b.units[2].pos = far.b.units[0].pos.add(V2::mc(0, -2500));
        }
        let aimed = struck(far, |b| Some(b.units[2].pos.add(V2::mc(400, 300))));
        assert!(get(&aimed, 2) > 0 && get(&aimed, 2) >= get(&aimed, 1), "{kind:?} at the far one: {aimed:?}");
        // On himself, on a friend, or no hand at all: the enemy nearest to him.
        for mouse in [|b: &Battle| Some(b.units[0].pos), |b: &Battle| Some(b.units[3].pos), |_: &Battle| None] {
            let near = struck(field(kind), mouse);
            assert!(get(&near, 1) > 0, "{kind:?} at the near one: {near:?}");
        }
    }
    // The beam of the sunflower goes where the light goes, enemy or friend.
    let mut run = field(Sunflower);
    run.b.units[3].hp = 1000;
    let there = run.b.units[3].pos;
    for _ in 0..100 {
        run.b.step(&run.r, &[Input { mouse: Some(there), ..Input::default() }, Input::default()], &mut Vec::new());
    }
    assert!(run.b.ult_of(Side::Plants).unwrap().fly == there && run.b.units[3].hp > 50_000);
    assert!(struck(field(Sunflower), |b| Some(b.units[2].pos)).contains_key(&2));
}

#[test]
fn ultimates_of_one_side_follow_each_other_and_a_dazed_one_only_waits() {
    let mut run = full(5, u(Pea, 5, 2), &[Spawn::new(Frost, 5, 5, 4), Spawn::new(Nut, 5, 1, 4), Spawn::new(Pea, 5, 5, 6), Spawn::new(Charger, 5, 2, 4), Spawn::new(Digger, 5, 3, 4)]);
    run.b.boons = [Boon { ready: false, safe: true }; 2];
    run.r.dawn = 9999;
    for x in &mut run.b.units {
        (x.ult, x.charging, x.energy, x.ready) = (1, false, 0, 0);
    }
    for t in 0..1500 {
        run = run.go(1);
        if t == 30 {
            // Nobody can daze the one who is at it; the next one is dazed when his turn comes.
            run.b.stun(&run.r, 0, 60, &mut Vec::new());
            assert!(run.b.units[0].in_ult && run.b.units[0].stun == 0);
            run.b.units[1].stun = 260;
        }
    }
    let mut on = [None; 2];
    let mut order = [vec![], vec![]];
    for (_, e) in &run.ev {
        match e {
            Event::UltStart { unit, .. } => {
                let s = run.b.units[*unit as usize].side.i();
                assert_eq!(on[s], None, "one at a time");
                on[s] = Some(*unit);
                order[s].push(*unit);
            }
            Event::UltEnd { unit, .. } => {
                let s = run.b.units[*unit as usize].side.i();
                assert_eq!(on[s].take(), Some(*unit), "to its end");
            }
            _ => {}
        }
    }
    order[0].sort();
    order[1].sort();
    assert_eq!(order, [vec![0, 1, 2, 3], vec![4, 5]], "nobody is left out");
}
#[test]
fn the_stand_in_aims_where_the_nearest_enemy_was_half_a_second_ago() {
    let mut run = in_ult(u(Pea, 5, 4), &[u(Buckethead, 1, 4)], "");
    let mut seen = Vec::new();
    for _ in 0..80 {
        // The enemy is carried upwards at two cells a second.
        run.b.units[1].pos = run.b.units[1].pos.sub(V2::new(0, 2000));
        seen.push(run.b.units[1].pos);
        run.b.step(&run.r, &Default::default(), &mut Vec::new());
        if let Some(x) = run.b.ult_of(Side::Plants).filter(|x| x.t > 30) {
            let late = seen.iter().rev().position(|p| p.y == x.trail[0].y).unwrap();
            assert_eq!(late, 14);
        }
    }
}

#[test]
fn the_slingshot_halts_at_every_body_and_the_killed_fall_when_they_land() {
    let foes = [u(Nut, 1, 4), u(Pea, 2, 4), u(Frost, 3, 4)];
    let fly = |set: &str| {
        let mut run = in_ult(u(Charger, 1, 4), &foes, set);
        run.b.units[1..].iter_mut().for_each(|f| f.hp = 1);
        for t in 0..110 {
            let hand = Input { mouse: Some(V2::new(0, row_mid(4))), ..Input::default() };
            let mut ev = Vec::new();
            run.b.step(&run.r, &[Input::default(), hand], &mut ev);
            run.ev.extend(ev.into_iter().map(|e| (t, e)));
        }
        let at = |f: &dyn Fn(&Event) -> bool| run.ev.iter().filter(|(_, e)| f(e)).map(|x| x.0).collect::<Vec<i32>>();
        (at(&|e| matches!(e, Event::Hit { cause: Cause::Ult, .. })), at(&|e| matches!(e, Event::Death { .. })))
    };
    let (hits, deaths) = fly("sling_speed=14000 sling_pause=0 late=off");
    assert_eq!(hits, deaths, "now they fall on the spot");
    let (slow, _) = fly("late=off");
    assert!(slow.len() == 3 && slow.windows(2).all(|w| w[1] - w[0] >= 6), "{slow:?}");
    let (hits, deaths) = fly("");
    assert!(hits.len() == 3 && deaths.len() == 3 && hits.iter().zip(&deaths).all(|(h, d)| (1..=7).contains(&(d - h))), "{hits:?} {deaths:?}");
}

#[test]
fn ultimates_do_not_depend_on_what_five_stars_are_worth() {
    let hit = |set: &str| {
        let mut run = in_ult(u(Pea, 5, 4), &[u(Normal, 1, 4)], set);
        (0..60).for_each(|_| {
            let mut ev = Vec::new();
            run.b.step(&run.r, &Default::default(), &mut ev);
            run.ev.extend(ev.into_iter().map(|e| (0, e)));
        });
        let power = run.first(|e| if let Event::Hit { cause: Cause::Ult, lost, .. } = e { Some(*lost) } else { None }).unwrap().1;
        (power, run.b.units[0].atk)
    };
    let (a, b) = (hit(""), hit("five=4000/3300"));
    assert_eq!((a, b), ((pm(4650, 330), 4650), (pm(4650, 330), 3069)));
}

#[test]
fn an_ultimate_starts_by_itself_slows_the_enemy_and_its_owner_cannot_die() {
    let mut run = full(5, u(Pea, 5, 3), &[u(Buckethead, 1, 3)]);
    run.b.units[0].energy = 0;
    let run = run.go(303);
    assert!(run.b.units[0].in_ult, "five seconds to get ready, five to wait");
    assert_eq!(run.b.slowed(&run.r, 1), 350);
    let mut b = run.b;
    b.land(&run.r, &[Blow { by: 1, to: 0, amount: 9_999_999, dir: V2::new(-1000, 0), cause: Cause::Melee }], &mut Vec::new());
    assert_eq!(b.units[0].hp, 1);
    let saved = Battle::load(&b.save()).unwrap();
    assert_eq!(saved, b);
}

#[test]
fn skills_change_nothing_below_three_stars() {
    let mut rng = crate::rng::Rng::new(5);
    let kinds = [Pea, Nut, Frost, Sunflower, Normal, Buckethead, Digger, Charger, Newspaper];
    for _ in 0..200 {
        let mut units: Vec<Spawn> = Vec::new();
        while units.len() < 10 {
            let s = Spawn::new(kinds[rng.below(9)], rng.below(2) as u8 + 1, rng.below(5) as u8 + 1, rng.below(5) as u8 + 1);
            if units.iter().all(|x| x.cell != s.cell || x.kind.side() != s.kind.side()) {
                units.push(s);
            }
        }
        let run = |skills: bool| Run::with(Rules { skills, ..Rules::flat() }, &units).go(900);
        let (on, off) = (run(true), run(false));
        assert!(on.b == off.b && on.ev == off.ev);
    }
}

#[test]
fn snapshot_round_trip_and_replay() {
    let units = [u(Pea, 3, 3), u(Nut, 1, 3), u(Frost, 4, 2), u(Charger, 1, 3), u(Digger, 2, 2), u(Normal, 1, 4)];
    let run = Run::new(&units).go(100);
    let copy = Battle::load(&run.b.save()).unwrap();
    assert_eq!(copy, run.b);
    assert_eq!(Run::new(&units).go(300).b.hash(), Run::new(&units).go(300).b.hash());
    assert!(Battle::load(&run.b.save()[1..]).is_none());
}
