use super::*;
use crate::{battle::{Blow, Cause, Input, Setup, Spawn}, tactics::Config, Kind::{Nut, Pea, Normal}, V2};

fn effect(kind: &str, value: i32, every: i32) -> Effect {
    Effect { kind: kind.into(), value, every, status: String::new() }
}

fn status(id: &str, every: i32) -> Effect {
    Effect { status: id.into(), ..effect("status", 0, every) }
}

fn stage(duration: i32, effects: Vec<Effect>) -> Stage { Stage { duration, effects } }

fn rules(books: Vec<Vec<Stage>>) -> Rules {
    let mut r = Rules::flat();
    r.lit_guard = 1000;
    r.lit_rate = 1000;
    r.tactics = Config::factory();
    r.tactics.bonds.clear();
    r.tactics.triggers.clear();
    r.tactics.adapters.clear();
    r.tactics.pacts = books.into_iter().enumerate().map(|(i, stages)| Pact {
        id: format!("test{i}"), name: "契约".into(), side: "both".into(), enabled: true,
        rarity: 1, weight: 1, from: 1, exclude: vec![], stages,
    }).collect();
    r
}

fn field(r: &Rules, picks: [Vec<u8>; 2]) -> Battle {
    let units = vec![Spawn::new(Pea, 1, 1, 2), Spawn::new(Normal, 1, 1, 2)];
    let mut b = Battle::new(r, &Setup { night: 2, units, ..Setup::default() });
    for u in &mut b.units {
        (u.wait, u.atk, u.hp, u.max_hp) = (5_000_000, 1000, 5000, 10000);
    }
    b.bind_pacts(r, picks);
    b
}

fn steps(b: &mut Battle, r: &Rules, n: i32) {
    for _ in 0..n { b.step(r, &[Input::default(); 2], &mut vec![]); }
}

fn hit(b: &mut Battle, r: &Rules, cause: Cause) -> i32 {
    let before = b.units[1].hp;
    let blow = Blow { by: 0, to: 1, amount: 100, dir: V2::default(), cause };
    b.land(r, &[blow], &mut vec![]);
    before - b.units[1].hp
}

#[test]
fn simultaneous_boundaries_pay_old_pulses_before_any_new_effects() {
    let r = rules(vec![
        vec![stage(15, vec![effect("healing", 500, 0)]),
             stage(1, vec![effect("heal", 100, 0), effect("healing", -500, 0)]),
             stage(0, vec![effect("haste", 100, 0)])],
        vec![stage(15, vec![effect("heal", 100, 15)]),
             stage(0, vec![effect("healing", 200, 0), effect("cost", 100, 15)])],
    ]);
    for picks in [vec![0, 1], vec![1, 0]] {
        let mut b = field(&r, [picks, vec![]]);
        steps(&mut b, &r, 14);
        assert_eq!((b.units[0].hp, b.pact_due), (5000, 15));
        steps(&mut b, &r, 1);
        assert_eq!((b.units[0].hp, b.units[0].healed, b.pact_due), (7200, 2200, 16));
        steps(&mut b, &r, 1);
        assert_eq!((b.units[0].pact.healing, b.rate(&r, 0), b.pact_due), (200, 1100, 30));
        steps(&mut b, &r, 14);
        assert_eq!((b.units[0].hp, b.pact_due), (6200, 45));
    }
}

#[test]
fn cost_ignores_shields_armor_and_reactions_but_never_raises_or_kills() {
    let r = rules(vec![vec![stage(15, vec![effect("cost", 1000, 0), effect("cost", 1000, 15)])]]);
    for hp in [5000, HP, 4, 1] {
        let mut b = field(&r, [vec![0], vec![]]);
        let u = &mut b.units[0];
        (u.hp, u.armor, u.shield, u.shield_t) = (hp, 650, 920, 120);
        let mut ev = vec![];
        b.step(&r, &[Input::default(); 2], &mut ev);
        assert!(!ev.iter().any(|e| matches!(e, Event::Hit { .. } | Event::Heal { .. })));
        steps(&mut b, &r, 14);
        let u = &b.units[0];
        assert_eq!((u.hp, u.armor, u.shield, u.dealt, u.taken, u.healed), (hp.min(HP), 650, 920, 0, 0, 0));
        assert_eq!(b.pact_due, i32::MAX);
    }
}

#[test]
fn all_direct_channels_but_not_dot_and_no_stale_stats_on_expiration() {
    let r = rules(vec![
        vec![stage(2, vec![effect("damage", 500, 0), effect("haste", -200, 0), effect("healing", 500, 0)])],
        vec![stage(2, vec![effect("guard", 200, 0), effect("speed", 300, 0)])],
    ]);
    let mut b = field(&r, [vec![0, 0], vec![1]]);
    let guest = b.join(&r, &Spawn::new(Nut, 1, 2, 3), V2::default(), &mut vec![]) as usize;
    steps(&mut b, &r, 1);
    assert_eq!((b.rate(&r, 0), b.units[1].stride(1000)), (800, 1300));
    for cause in [Cause::Melee, Cause::Shot, Cause::Ram, Cause::Lob, Cause::Skill, Cause::Ult] {
        assert_eq!(hit(&mut b, &r, cause), 120);
    }
    assert_eq!(hit(&mut b, &r, Cause::Status), 80);
    assert_eq!(b.units[guest].pact, Boost::default());
    b.mend(guest, 0, 100, false, &mut vec![]);
    assert_eq!(b.units[guest].healed, 150);
    b.restar(&r, 0, 2);
    assert_eq!(b.rate(&r, 0), 800);
    steps(&mut b, &r, 1);
    assert!(b.units.iter().all(|u| u.pact == Boost::default()));
    assert_eq!(hit(&mut b, &r, Cause::Melee), 100);
}

#[test]
fn silence_interrupts_cast_not_attack_and_expires_after_exact_frame_count() {
    let mut r = rules(vec![vec![stage(0, vec![status("silence", 0), status("burn", 0)])]]);
    r.tactics.statuses[0].enabled = false;
    r.tactics.statuses[8].duration = 2;
    let mut b = field(&r, [vec![0], vec![]]);
    let u = &mut b.units[0];
    (u.cast, u.wind, u.ult, u.star) = (7, 6, 0, 5);
    steps(&mut b, &r, 1);
    let u = &b.units[0];
    assert_eq!((u.cast, u.wind, u.status_detail(8)), (0, 5, Some((1, 1))));
    assert!(!u.in_ult && u.silenced());
    assert_eq!((b.status_counts[8], b.status_counts[0]), (1, 0));
    steps(&mut b, &r, 1);
    assert!(!b.units[0].silenced() && !b.units[0].in_ult);
    steps(&mut b, &r, 1);
    assert!(b.units[0].in_ult);
}

#[test]
fn shared_control_budget_and_no_self_taunt() {
    let mut r = rules(vec![vec![stage(0, vec![status("taunt", 0), status("stun", 0)])]]);
    r.control_max = 6;
    r.tactics.statuses[9].duration = 4;
    let mut b = field(&r, [vec![0], vec![]]);
    b.units[0].wind = 8;
    steps(&mut b, &r, 1);
    assert_eq!(b.taunter(0), Some(1));
    assert_eq!((b.units[0].wind, b.units[0].status_detail(6)), (0, Some((1, 1))));
    b.stun(&r, 0, 30, &mut vec![]);
    steps(&mut b, &r, 1);
    assert!(b.units[0].free());
    steps(&mut b, &r, 2);
    assert_eq!(b.taunter(0), None);
}

#[test]
fn self_poison_is_not_hostile_damage_or_a_kill() {
    let mut r = rules(vec![vec![stage(0, vec![status("poison", 0)])]]);
    let d = &mut r.tactics.statuses[1];
    (d.period, d.duration, d.power) = (15, 30, 100);
    let mut b = field(&r, [vec![0], vec![]]);
    b.units[0].hp = 145;
    steps(&mut b, &r, 14);
    assert_eq!(b.units[0].hp, 145);
    steps(&mut b, &r, 1);
    assert_eq!(b.units[0].hp, 45);
    steps(&mut b, &r, 15);
    assert!(b.over);
    let u = &b.units[0];
    assert_eq!((u.dealt, u.taken, u.pact_taken, u.kills), (0, 145, 145, 0));
    assert_eq!(b.units[1].dealt, u.taken - u.pact_taken);
}

#[test]
fn empty_invalid_disabled_and_wrong_side_picks_leave_baseline_unchanged() {
    let mut r = rules(vec![vec![stage(0, vec![effect("cost", 1000, 0)])]; 2]);
    r.tactics.pacts[0].enabled = false;
    r.tactics.pacts[1].side = "zombies".into();
    let mut a = field(&r, [vec![], vec![]]);
    let mut b = field(&r, [vec![0, 1, 127], vec![0]]);
    for _ in 0..32 {
        assert_eq!(a, b);
        steps(&mut a, &r, 1);
        steps(&mut b, &r, 1);
    }
}

#[test]
fn snapshot_restores_mid_stage_pulses_statuses_and_deterministic_events() {
    let r = rules(vec![vec![
        stage(30, vec![effect("cost", 200, 15), effect("guard", -200, 0), status("poison", 0)]),
        stage(60, vec![status("shield", 15), effect("heal", 1000, 0), status("regen", 0)]),
        stage(0, vec![effect("haste", 200, 0), status("silence", 30)]),
    ]]);
    let mut b = field(&r, [vec![0], vec![0]]);
    let mut copy = b.clone();
    for n in 0..160 {
        if [0, 14, 15, 29, 30, 44, 53, 90, 119].contains(&n) {
            copy = Battle::load(&b.save()).unwrap();
            assert_eq!(b, copy);
        }
        let (mut a, mut c) = (vec![], vec![]);
        b.step(&r, &[Input::default(); 2], &mut a);
        copy.step(&r, &[Input::default(); 2], &mut c);
        assert_eq!(a, c);
        assert_eq!(b.hash(), copy.hash());
    }
    assert_eq!(b.status_counts[18], 8);
    assert_eq!(b.status_counts[8], 4);
}
