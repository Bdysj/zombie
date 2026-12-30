use super::*;
use crate::{battle::{Goal, Input, Life, Setup, Spawn}, tactics::{Bond, Config, Proc, Tier, Trigger}, Kind::*};

fn rules() -> Rules {
    let mut r = Rules::flat();
    r.tactics = Config::factory();
    r.tactics.bonds.clear();
    r.tactics.triggers.clear();
    r
}

fn field(r: &Rules, kinds: &[Kind]) -> Battle {
    let units = kinds.iter().enumerate().map(|(i, &k)| Spawn::new(k, 1, 1, 2 + i as u8)).collect();
    let mut b = Battle::new(r, &Setup { units, ..Default::default() });
    for u in &mut b.units {
        u.atk = 1000;
        u.max_hp = 50000;
        u.hp = 40000;
        u.armor = 0;
    }
    b
}

fn trigger(r: &mut Rules, k: Kind, id: u8, event: &str, cooldown: i32) {
    r.tactics.triggers.push(Trigger { kind: k.id().into(), proc: Proc {
        status: STATUS_IDS[id as usize].into(), event: event.into(), chance: 1000, cooldown,
    }});
}

fn hit(b: &mut Battle, r: &Rules, cause: Cause) -> i32 {
    let old = b.units[1].hp;
    b.land(r, &[Blow { by: 0, to: 1, amount: 1000, dir: V2::default(), cause }], &mut vec![]);
    old - b.units[1].hp
}

fn apply(b: &mut Battle, r: &Rules, id: u8) {
    let target = if id >= ATTACK { 0 } else { 1 };
    assert!(b.apply_status(r, id, 0, target, &mut vec![]));
}

fn pulse(b: &mut Battle, r: &Rules, tick: i32) {
    b.tick = tick;
    let mut blows = vec![];
    b.pulse_statuses(r, &mut blows, &mut vec![]);
    b.land(r, &blows, &mut vec![]);
    b.expire_statuses();
}

#[test]
fn all_22_trigger_on_correct_side_with_independent_cooldowns() {
    for id in 0..22 {
        let mut r = rules();
        trigger(&mut r, Pea, id, "hit", 20);
        let mut b = field(&r, &[Pea, Normal]);
        hit(&mut b, &r, Cause::Melee);
        let target = if id >= ATTACK { 0 } else { 1 };
        assert_eq!(b.units[target].status_icons(), [id as usize]);
        assert!(b.units[1-target].status_icons().is_empty());
        hit(&mut b, &r, Cause::Skill);
        assert_eq!(b.status_counts[id as usize], 1);
        b.tick = 20;
        hit(&mut b, &r, Cause::Ult);
        assert_eq!(b.status_counts[id as usize], 2);
    }
}

#[test]
fn active_tier_survives_death_guests_and_restar_and_all_mods_apply() {
    let mut r = rules();
    let mods = Mods { basic: 111, skill: 112, ult: 113, dot: 114, hp: 115, armor: 116,
                      guard: 117, haste: 118, speed: 119, healing: 120 };
    r.tactics.caps = mods;
    r.tactics.bonds.push(Bond { id: "group".into(), name: "group".into(), side: "zombies".into(),
        enabled: true, members: [Buckethead, Charger].map(|k| k.id().to_string()).to_vec(),
        tiers: vec![Tier { need: 2, target: "team".into(), mods, proc: None }],
    });
    let spawn = |k| Spawn::new(k, 1, 1, 3);
    let setup = |k| Setup { units: vec![spawn(Buckethead), spawn(Pea), spawn(k)], ..Default::default() };
    let mut b = Battle::new(&r, &setup(Charger));
    let mut no = Battle::new(&r, &setup(Buckethead));
    no.join(&r, &spawn(Charger), V2::default(), &mut vec![]);
    assert!(no.units.iter().all(|u| u.mods == Mods::default()));
    assert_eq!(b.units[0].mods, mods);
    assert_eq!(b.units[0].max_hp, pm(no.units[0].max_hp, 1115));
    assert!(b.units[0].armor > 0);
    assert_eq!(b.units[0].max_armor, pm(no.units[0].max_armor, 1116));
    assert_eq!(b.units[0].incoming(1000), 883);
    assert_eq!(b.rate(&r, 0), 1118);
    assert_eq!(b.units[0].stride(1000), 1119);
    b.remove(2, &mut vec![]);
    let guest = b.join(&r, &spawn(Normal), V2::default(), &mut vec![]) as usize;
    assert_eq!(b.units[guest].mods, mods);
    b.units[0].hp /= 2;
    b.restar(&r, 0, 3);
    no.restar(&r, 0, 3);
    assert_eq!(b.units[0].max_armor, pm(no.units[0].max_armor, 1116));
    assert_eq!(b.units[0].max_hp, pm(no.units[0].max_hp, 1115));
    assert!((b.units[0].hp * 2 - b.units[0].max_hp).abs() <= 5);
    b.mend(0, 0, 1000, false, &mut vec![]);
    assert_eq!(b.units[0].healed, 1120);
    b.units[1].hp = 100_000;
    for (cause, expected) in [(Cause::Melee,1111), (Cause::Ram,1111), (Cause::Lob,1111),
        (Cause::Shot,1111), (Cause::Skill,1112), (Cause::Ult,1113), (Cause::Status,1114)] {
        assert_eq!(hit(&mut b, &r, cause), expected);
    }
}

#[test]
fn burn_bleed_poison_tick_on_final_frame_and_stack_owners_receive_credit() {
    for id in [BURN, BLEED, POISON] {
        let mut r = rules();
        let d = &mut r.tactics.statuses[id as usize];
        (d.duration, d.period, d.power, d.max_stacks, d.stack) = (6, 3, 100, 2, "stack".into());
        let mut b = field(&r, &[Pea, Normal, Nut]);
        apply(&mut b, &r, id);
        pulse(&mut b, &r, 1);
        apply(&mut b, &r, id);
        assert!(b.apply_status(&r, id, 2, 1, &mut vec![]));
        assert_eq!(b.units[1].status_detail(id as usize), Some((2, 6)));
        b.units[2].atk = 2000;
        b.remove(2, &mut vec![]);
        for t in 2..=7 { pulse(&mut b, &r, t); }
        assert_eq!((b.units[0].dealt, b.units[2].dealt, b.units[1].taken), (200, 400, 600));
        assert_eq!(b.units[1].status_detail(id as usize), None);
        // A classic zombie may rise once. Effects clear on the fall; only the
        // second lethal tick credits a kill, even if its original owner died.
        b.units[1].hp = 60;
        assert!(b.apply_status(&r, id, 2, 1, &mut vec![]));
        pulse(&mut b, &r, 10);
        b.bury(&r, &mut vec![]);
        assert_eq!(b.units[1].life, Life::Down);
        assert!(b.units[1].status_icons().is_empty());
        assert_eq!((b.units[2].kills, b.units[2].dealt), (0, 460));
        b.units[1].life_t = 1;
        b.run_timers(&r, &mut vec![], &mut vec![]);
        assert_eq!(b.units[1].life, Life::Up);
        assert!(b.units[1].status_icons().is_empty());
        b.units[1].hp = 60;
        assert!(b.apply_status(&r, id, 2, 1, &mut vec![]));
        pulse(&mut b, &r, 13);
        b.bury(&r, &mut vec![]);
        assert_eq!(b.units[1].life, Life::Dead);
        assert_eq!((b.units[2].kills, b.units[2].dealt), (1, 520));
    }
}

#[test]
fn shock_requires_direct_contact_and_never_triggers_from_thorns_or_another_status() {
    let mut r = rules();
    trigger(&mut r, Normal, SHOCK, "basic", 0);
    trigger(&mut r, ThornPod, BURN, "hit", 0);
    let mut b = field(&r, &[Normal, ThornPod]);
    assert_eq!(hit(&mut b, &r, Cause::Melee), 1000);
    assert_eq!(b.units[0].taken, 300);
    assert_eq!(hit(&mut b, &r, Cause::Status), 1000);
    assert_eq!(hit(&mut b, &r, Cause::Skill), 1090);
    assert_eq!(hit(&mut b, &r, Cause::Melee), 1000);
    assert_eq!(hit(&mut b, &r, Cause::Ult), 1000);
    b.tick += 15;
    assert_eq!(hit(&mut b, &r, Cause::Melee), 1090);
    assert_eq!(b.status_counts[SHOCK as usize], 3);
    assert_eq!(b.status_counts[BURN as usize], 0);
}

#[test]
fn haste_sprint_slow_attack_guard_weak_vulnerable_shred_and_extend() {
    let r = rules();
    let mut b = field(&r, &[Pea, Normal]);
    apply(&mut b, &r, HASTE);
    assert_eq!(b.rate(&r, 0), 1100);
    apply(&mut b, &r, SPRINT);
    apply(&mut b, &r, SPRINT);
    assert_eq!(b.units[0].status_detail(SPRINT as usize), Some((1, 120)));
    assert_eq!(b.units[0].stride(1000), 1120);
    let pace = b.pace(&r, 1);
    apply(&mut b, &r, SLOW);
    assert!(b.pace(&r, 1) < pace);
    assert_eq!(b.rate(&r, 1), 860);
    apply(&mut b, &r, WEAK);
    apply(&mut b, &r, GUARD);
    assert_eq!(b.units[1].outgoing(1000), 900);
    assert_eq!(b.units[0].incoming(1000), 910);
    apply(&mut b, &r, ATTACK);
    apply(&mut b, &r, VULNERABLE);
    assert_eq!(hit(&mut b, &r, Cause::Skill), 1188);
    b.units[1].armor = 5000;
    apply(&mut b, &r, SHRED);
    assert_eq!(hit(&mut b, &r, Cause::Skill), 143);
    assert_eq!(b.units[1].armor, 3955);
}

#[test]
fn shield_regeneration_wound_and_cleanse_respect_native_layers() {
    let mut r = rules();
    let mut b = field(&r, &[Pea, Normal]);
    b.units[0].shield = 300;
    apply(&mut b, &r, SHIELD);
    assert_eq!(b.units[0].status_shield(), 380);
    let strike = |amount| Blow { by: 1, to: 0, amount, dir: V2::default(), cause: Cause::Melee };
    b.land(&r, &[strike(250)], &mut vec![]);
    assert_eq!((b.units[0].status_shield(), b.units[0].shield), (130, 300));
    b.land(&r, &[strike(500)], &mut vec![]);
    assert_eq!((b.units[0].status_shield(), b.units[0].shield, b.units[0].taken), (0, 0, 70));
    r.tactics.statuses[REGEN as usize].period = 1;
    apply(&mut b, &r, REGEN);
    assert!(b.apply_status(&r, WOUND, 1, 0, &mut vec![]));
    pulse(&mut b, &r, 1);
    assert_eq!(b.units[0].healed, 123);
    b.stun(&r, 0, 15, &mut vec![]);
    b.units[0].slow_t = 30;
    apply(&mut b, &r, CLEANSE);
    assert!(b.units[0].free());
    assert_eq!(b.units[0].slow_t, 0);
    assert_eq!(b.units[0].status_icons(), [REGEN as usize, CLEANSE as usize]);
    pulse(&mut b, &r, 2);
    assert_eq!(b.units[0].healed, 273);
}

#[test]
fn layered_stuns_cannot_occupy_more_than_the_shared_control_budget() {
    let r = rules();
    for id in [FREEZE, STUN] {
        let mut b = field(&r, &[Pea, Normal]);
        b.units[1].wind = 10;
        b.units[1].cast = 7;
        apply(&mut b, &r, id);
        assert_eq!((b.units[1].wind, b.units[1].cast), (0, 0));
        let mut locked = 0;
        for t in 1..=r.control_window {
            b.tick = t;
            locked += i32::from(!b.units[1].free());
            b.apply_status(&r, id, 0, 1, &mut vec![]);
            b.expire_statuses();
        }
        assert_eq!(locked, r.control_max);
    }
    let mut b = field(&r, &[Pea, Normal]);
    b.stun(&r, 1, r.control_max, &mut vec![]);
    assert!(!b.apply_status(&r, STUN, 0, 1, &mut vec![]));
    assert!(b.apply_status(&r, UNSTOPPABLE, 1, 1, &mut vec![]));
    assert!(b.units[1].free());
    b.tick = 300;
    for id in SLOW..=TAUNT { assert!(!b.apply_status(&r, id, 0, 1, &mut vec![])); }
    b.shove(&r, 1, V2::new(1, 0), 1000, 0, &mut vec![]);
    b.stun(&r, 1, 10, &mut vec![]);
    assert!(b.units[1].free());
    apply(&mut b, &r, POISON);
    assert!(b.units[1].status_icons().contains(&(POISON as usize)));
}

#[test]
fn root_only_blocks_movement_silence_stops_cast_and_taunt_chooses_its_source() {
    let r = rules();
    let mut b = field(&r, &[Pea, Normal, Nut]);
    apply(&mut b, &r, ROOT);
    assert_eq!(b.pace(&r, 1), 0);
    let start = b.units[1].pos;
    b.walk(&r, &mut vec![], &mut vec![]);
    assert_eq!(start, b.units[1].pos);
    assert!(b.units[1].free());
    let mut b = field(&r, &[Pea, Normal, Nut]);
    b.units[1].star = 5;
    b.units[1].wind = 8;
    b.units[1].cast = 8;
    b.units[1].ult = 0;
    apply(&mut b, &r, SILENCE);
    assert_eq!((b.units[1].wind, b.units[1].cast), (8, 0));
    b.ultimates(&r, &[Input::default(); 2], &mut vec![], &mut vec![]);
    assert!(!b.units[1].in_ult);
    let mut b = field(&r, &[Pea, Normal, Nut]);
    assert!(b.apply_status(&r, TAUNT, 2, 1, &mut vec![]));
    assert_eq!(b.plan(&r, 1).goal, Goal::Attack(2));
    b.remove(2, &mut vec![]);
    assert_eq!(b.taunter(1), None);
}

#[test]
fn disabled_rules_and_saved_cooldowns_are_deterministic_and_rng_isolated() {
    let mut r = rules();
    for (id, channel) in [(SLOW,"skill"), (SILENCE,"ult"), (BURN,"basic"), (BLEED,"hit")] {
        trigger(&mut r, Pea, id, channel, 8);
    }
    r.tactics.statuses[BURN as usize].enabled = false;
    r.tactics.triggers.last_mut().unwrap().proc.chance = 534;
    let mut b = field(&r, &[Pea, Normal]);
    let original = b.dice;
    hit(&mut b, &r, Cause::Melee);
    assert_eq!(b.status_counts[BURN as usize], 0);
    assert_eq!(b.status_counts[SLOW as usize], 0);
    hit(&mut b, &r, Cause::Skill);
    hit(&mut b, &r, Cause::Ult);
    assert_eq!(b.status_counts[SLOW as usize], 1);
    assert_eq!(b.status_counts[SILENCE as usize], 1);
    assert_eq!(b.dice, original);
    let mut restored = Battle::load(&b.save()).unwrap();
    assert_eq!(restored, b);
    for t in 1..=30 {
        let mut x = vec![];
        let mut y = vec![];
        b.step(&r, &[Input::default(); 2], &mut x);
        restored.step(&r, &[Input::default(); 2], &mut y);
        assert_eq!(x, y);
        if t % 2 == 0 { assert_eq!(hit(&mut b, &r, Cause::Skill), hit(&mut restored, &r, Cause::Skill)); }
        assert_eq!(b.hash(), restored.hash());
    }
    assert!(b.status_counts[BLEED as usize] > 0);
}
