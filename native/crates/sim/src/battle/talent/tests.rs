//! Fixtures enter through the same hooks as the playable client. Tests at frame boundaries also
//! checkpoint, load and replay in-flight abilities without using a graphics device.
use super::*;
use crate::{tactics::Config, Input, Setup};
use Kind::*;

fn make(kinds: &[Kind], star: u8) -> (Rules, Battle) {
    let mut r = Rules::flat();
    r.tactics = Config::factory();
    r.tactics.bonds.clear();
    r.tactics.triggers.clear();
    let units = kinds
        .iter()
        .enumerate()
        .map(|(i, &k)| Spawn::new(k, star, 1, (i % 7 + 1) as u8))
        .collect();
    let mut b = Battle::new(
        &r,
        &Setup {
            units,
            ..Default::default()
        },
    );
    for (i, u) in b.units.iter_mut().enumerate() {
        u.pos = V2::mc(6000 - 1100 * u.side.forward(), 2800 + (i as i32 / 2) * 760);
        u.atk = 1000;
        u.max_hp = 50_000;
        u.hp = 50_000;
        u.armor = 0;
        u.ult = -1;
    }
    (r, b)
}
fn advance(b: &mut Battle, r: &Rules, steps: i32) -> Vec<Event> {
    let mut events = Vec::new();
    for _ in 0..steps {
        b.step(r, &[Input::default(); 2], &mut events);
    }
    events
}
fn cast(b: &mut Battle, r: &Rules, at: V2, ult: bool) {
    let mut pending = vec![];
    let mut events = vec![];
    b.talent_spell(r, 0, at, ult, &mut pending, &mut events);
    b.land(r, &pending, &mut events);
}
fn tick(b: &mut Battle, r: &Rules, steps: i32) {
    for _ in 0..steps {
        let mut blows = vec![];
        let mut ev = vec![];
        b.tick_talents(r, &mut blows, &mut ev);
        b.land(r, &blows, &mut ev);
        b.tick += 1;
    }
}
fn checkpoint(b: &Battle, r: &Rules, frames: i32) {
    let mut left = b.clone();
    let mut right = Battle::load(&b.save()).unwrap();
    assert_eq!(b, &right);
    assert_eq!(b.hash(), right.hash());
    let a = advance(&mut left, r, frames);
    let c = advance(&mut right, r, frames);
    assert_eq!(a, c);
    assert_eq!(left.hash(), right.hash());
    assert_eq!(left, right);
}
fn contact(b: &mut Battle, r: &Rules, i: usize, n: usize) {
    b.land(
        r,
        &[Blow {
            by: i as u16,
            to: n as u16,
            amount: 300,
            dir: V2::default(),
            cause: Cause::Shot,
        }],
        &mut vec![],
    );
}

#[test]
fn time_rewind_uses_old_health_not_a_heal_or_resurrection() {
    let (r, mut b) = make(&[ChronoBloom, Normal, Pea, Nut], 4);
    tick(&mut b, &r, 64);
    b.units[2].hp -= 6500;
    b.units[3].hp = 0;
    b.field.debit(2, 2000); // the amount spent on a pact stays spent
    b.put_status(&r, 1, 1, 2, 1, false, &mut vec![]);
    b.put_status(&r, 2, 1, 2, 3, false, &mut vec![]);
    let pos = b.units[2].pos;
    let energy = b.units[2].energy;
    assert_eq!(b.auto_aim(&r, 0), Some(pos));
    cast(&mut b, &r, pos, true);
    assert_eq!(b.units[2].hp, 48000);
    assert_eq!(b.units[2].energy, energy);
    assert_eq!(b.units[3].hp, 0);
    assert_eq!(b.units[2].status_icons(), vec![1]);
    assert!(b.marks().any(|m| m.kind == Clock));
    contact(&mut b, &r, 0, 1);
    assert_eq!(b.units[1].slow, 160);
    checkpoint(&b, &r, 30);
}

#[test]
fn traps_bind_the_first_crossing_enemy_and_four_star_tethers_two() {
    let (r, mut b) = make(&[SnareVine, Normal, Buckethead], 4);
    let at = b.units[1].pos;
    cast(&mut b, &r, at, false);
    assert!(b.units[1].push_t > 0);
    assert!(b.units[1].stun > 0);
    assert!(b.marks().any(|m| m.kind == Tether && m.peer != NONE));
    cast(&mut b, &r, at, true);
    assert_eq!(b.field.count(0, Trap), 15);
    checkpoint(&b, &r, 45);
    tick(&mut b, &r, 1);
    assert!(b.field.count(0, Trap) < 15);
    assert!(b.units[2].hp < 50_000);
    b.units[0].star = 3;
    b.field.marks.clear();
    cast(&mut b, &r, at, false);
    assert_eq!(b.field.count(0, Tether), 0);
}

fn straight(b: &Battle, by: usize, id: u32, at: V2) -> Shot {
    let s = &b.units[by];
    Shot {
        id,
        by: by as u16,
        side: s.side,
        pos: at,
        vel: V2::new(12000 * s.side.forward(), 0),
        left: 33,
        damage: 1000,
        width: 0,
        pierce: false,
        hit: vec![],
        make: Make::Plain,
        burst: 0,
        wait: 0,
    }
}

#[test]
fn flying_workers_must_return_and_honey_and_guard_bees_are_real() {
    let (r, mut b) = make(&[HiveTree, Normal, Pea], 4);
    b.units[2].hp -= 5000;
    b.workers(&r, 0, 1, false);
    b.workers(&r, 0, 1, false);
    assert_eq!(b.field.count(0, Bee), 3);
    let at = b.units[2].pos;
    cast(&mut b, &r, at, false);
    let mut shot = straight(&b, 1, 7, at);
    assert_eq!(b.intercept_field(&r, &mut shot, None, &mut vec![], &mut vec![]), Some(false));
    assert!(b.marks().any(|m| m.kind == GuardBee && m.power == 2));
    checkpoint(&b, &r, 50);
    tick(&mut b, &r, 30);
    assert!(b.units[1].hp < 50_000);
    assert!(b.units[2].hp > 45_000);
    assert_eq!(b.field.count(0, Bee), 0);
    let foe = b.units[1].pos;
    cast(&mut b, &r, foe, true);
    tick(&mut b, &r, 1);
    assert!(b.field.count(0, Bee) >= 4);
}

#[test]
fn mirror_changes_ownership_once_splits_at_four_and_refracts_on_contact() {
    let (r, mut b) = make(&[MirrorOrchid, Normal, Buckethead], 4);
    let origin = b.units[0].pos;
    cast(&mut b, &r, origin, false);
    let spot = b.marks().find(|m| m.kind == Mirror).unwrap().pos;
    b.next_shot = 2;
    b.shots.push(straight(&b, 1, 1, spot));
    let mut ev = vec![];
    b.fly(&r, &mut vec![], &mut ev);
    assert!(ev.iter().any(|e| matches!(e, Event::Reflected { unit: 0, .. })));
    assert_eq!(b.shots.len(), 2);
    assert_eq!(b.shots.iter().map(|s| s.damage).sum::<i32>(), 850);
    assert!(b.shots.iter().all(|s| s.by == 0 && s.vel.x > 0 && s.hit.contains(&0)));
    assert!(b.shots[0].id != b.shots[1].id);
    let before = b.units[2].hp;
    contact(&mut b, &r, 0, 1);
    assert!(b.units[2].hp < before);
    cast(&mut b, &r, origin, true);
    assert_eq!(b.field.count(0, Mirror), 3);
    checkpoint(&b, &r, 40);
}

#[test]
fn void_cap_stores_only_nearby_actual_damage_and_enemy_barrier_breaks() {
    let (r, mut b) = make(&[VoidCap, Normal, Pea], 4);
    contact(&mut b, &r, 1, 2);
    assert_eq!(b.field.memory[0].charge, 75);
    b.units[1].shield = 250;
    contact(&mut b, &r, 0, 1);
    assert_eq!(b.field.memory[0].charge, 575);
    let at = b.units[0].pos;
    cast(&mut b, &r, at, false);
    assert_eq!(b.field.memory[0].charge, 288);
    let (pos, hp) = (b.units[1].pos, b.units[1].hp);
    cast(&mut b, &r, at, true);
    assert_eq!(b.field.memory[0].charge, 0);
    tick(&mut b, &r, 12);
    assert!(b.units[1].pos.dist2(at) < pos.dist2(at));
    checkpoint(&b, &r, 60);
    tick(&mut b, &r, 44);
    assert!(b.units[1].hp < hp);
}

#[test]
fn stitched_husk_is_targetable_but_not_a_lineup_member_or_a_second_corpse() {
    let (r, mut b) = make(&[StitchDoc, Pea, Buckethead, Buckethead, Buckethead], 5);
    b.units[0].hp -= 3000;
    for n in [2, 3] {
        b.units[n].hp = 0;
    }
    b.bury(&r, &mut vec![]);
    assert_eq!(b.field.count(0, Remains), 2);
    let here = b.units[0].pos;
    cast(&mut b, &r, here, false);
    assert_eq!(b.units[0].hp, 50_000);
    assert!(b.units[0].shield > 0);
    assert_eq!(b.field.count(0, Remains), 0);
    b.units[4].hp = 0;
    b.bury(&r, &mut vec![]);
    let lineup = b.lineup.clone();
    cast(&mut b, &r, here, true);
    assert_eq!(b.units.len(), 6);
    assert_eq!(b.lineup, lineup);
    assert!(b.units[5].dreamt());
    assert!(b.units[5].hp > 50_000);
    contact(&mut b, &r, 0, 1);
    assert!(b.units[1].status_icons().contains(&13));
    checkpoint(&b, &r, 30);
    b.units[5].hp = 0;
    b.bury(&r, &mut vec![]);
    assert_eq!(b.field.count(0, Remains), 0);
}

#[test]
fn delayed_portal_preserves_affiliations_and_interrupt_cancels_the_warning() {
    let (r, mut b) = make(&[SwapMage, Pea, Buckethead, Nut, Buckethead], 5);
    let (start, end, marked) = (b.units[0].pos, b.units[2].pos, b.units[1].pos);
    contact(&mut b, &r, 0, 1);
    cast(&mut b, &r, end, false);
    assert_eq!(b.units[0].pos, start);
    assert_eq!(b.field.count(0, Portal), 2);
    b.interrupt(0, &mut vec![]);
    tick(&mut b, &r, 16);
    assert_eq!(b.units[0].pos, start);
    cast(&mut b, &r, end, false);
    checkpoint(&b, &r, 20);
    tick(&mut b, &r, 15);
    assert_eq!(b.units[0].pos, end);
    assert_eq!(b.units[2].pos, start);
    assert_ne!(b.units[1].pos, marked);
    let before = b.units[1].pos;
    cast(&mut b, &r, end, true);
    tick(&mut b, &r, 15);
    assert_eq!(b.units[3].pos, before);
    assert!(b.units.iter().all(|u| u.side == u.kind.side()));
}

#[test]
fn puppet_redirects_only_one_basic_and_cleanse_or_a_stun_breaks_the_thread() {
    let (r, mut b) = make(&[PuppetMaster, Pea, Nut], 4);
    b.put_status(&r, 14, 1, 1, 0, false, &mut vec![]);
    for _ in 0..3 {
        contact(&mut b, &r, 0, 1);
    }
    assert_eq!(b.field.count(0, Thread), 1);
    assert!(b.units[0].status_icons().contains(&14));
    let mut hits = Vec::new();
    assert!(b.diverted(&r, 1, &mut hits));
    assert!(!b.diverted(&r, 1, &mut hits));
    assert_eq!((hits[0].by, hits[0].to, hits[0].amount), (0, 2, 1000));
    let p = b.units[1].pos;
    b.units[1].controls.clear();
    cast(&mut b, &r, p, true);
    assert_eq!(b.field.count(0, Thread), 2);
    b.put_status(&r, 21, 1, 1, 0, false, &mut vec![]);
    assert_eq!(b.field.count(0, Thread), 1);
    b.interrupt(0, &mut vec![]);
    assert_eq!(b.field.count(0, Thread), 0);
}

#[test]
fn sticky_fuse_tracks_target_and_drone_salvo_does_not_hurt_friends() {
    let (r, mut b) = make(&[BlastEngineer, Pea, Normal], 5);
    let at = b.units[1].pos;
    b.talent_attack(&r, 0, 1, &mut vec![], &mut vec![]);
    let mut hits = vec![];
    for _ in 0..r.lob_time {
        b.fly(&r, &mut hits, &mut vec![]);
    }
    assert!(hits.is_empty());
    assert_eq!(b.field.count(0, Bomb), 1);
    b.units[1].pos = b.units[1].pos.add(V2::mc(300, 0));
    tick(&mut b, &r, 1);
    assert_eq!(b.marks().find(|m| m.kind == Bomb).unwrap().pos, b.units[1].pos);
    cast(&mut b, &r, at, false);
    tick(&mut b, &r, 1);
    assert_eq!(b.field.count(0, Bomb), 0);
    let hp = b.units[1].hp;
    assert!(hp < 50_000);
    cast(&mut b, &r, at, true);
    tick(&mut b, &r, 20);
    assert!(b.field.count(0, Bomb) > 3);
    checkpoint(&b, &r, 40);
    tick(&mut b, &r, 20);
    assert_eq!(b.field.count(0, Bomb), 0);
    assert!(b.units[1].hp < hp);
    assert_eq!(b.units[2].hp, 50_000);
}

#[test]
fn bard_delays_only_attacks_in_windup_and_gives_energy_on_beat() {
    let (r, mut b) = make(&[DirgeBard, Pea, Normal, Nut], 4);
    b.units[1].wind = 4;
    let pos = b.units[0].pos;
    cast(&mut b, &r, pos, false);
    assert_eq!(b.units[1].wind, 16);
    assert_eq!(b.units[3].wind, 0);
    let energy = b.units[2].energy;
    b.on_beat(&r, 2);
    assert_eq!(b.units[2].energy - energy, 1250);
    b.units[2].hp -= 2900;
    cast(&mut b, &r, pos, true);
    tick(&mut b, &r, 46);
    assert!(b.units[2].hp > 47_100);
    let hp = b.units[1].hp;
    tick(&mut b, &r, 46);
    assert!(b.units[1].hp < hp);
}

#[test]
fn every_new_kind_launches_in_the_actual_loop_and_roundtrips_mid_ultimate() {
    for (k, marker) in [
        (ChronoBloom, Clock),
        (SnareVine, Trap),
        (HiveTree, Queen),
        (MirrorOrchid, Mirror),
        (VoidCap, Vortex),
        (StitchDoc, Stitch),
        (SwapMage, Portal),
        (PuppetMaster, Thread),
        (BlastEngineer, Drone),
        (DirgeBard, Stage),
    ] {
        let kinds = if k.side() == crate::Side::Plants {
            [k, Normal, Buckethead, Pea]
        } else {
            [k, Pea, Nut, Normal]
        };
        let (r, mut b) = make(&kinds, 5);
        b.units[0].ult = 0;
        b.units[0].ult_wait = 0;
        let e = advance(&mut b, &r, r.ult_intro + 6);
        assert!(e.iter().any(|e| matches!(e, Event::UltStart { unit: 0, .. })), "{k:?}");
        assert!(
            b.marks().any(|m| m.kind == marker),
            "{k:?}: {:?}",
            b.marks().collect::<Vec<_>>()
        );
        checkpoint(&b, &r, 120);
        let (r, mut b) = make(&kinds, 1);
        let ev = advance(&mut b, &r, 165);
        assert!(
            ev.iter().any(|e| matches!(e, Event::AttackStart { unit: 0, .. })),
            "{k:?} did not swing"
        );
        assert!(
            ev.iter().any(|e| matches!(e, Event::Hit { by: 0, .. })),
            "{k:?} did not deal damage"
        );
        assert!(ev
            .iter()
            .all(|e| !matches!(e, Event::Cast { unit: 0, .. } | Event::UltStart { unit: 0, .. })));
    }
}

#[test]
fn three_star_real_cast_obeys_resource_gate_then_finishes_on_the_clip_frame() {
    for k in [
        ChronoBloom,
        SnareVine,
        HiveTree,
        MirrorOrchid,
        VoidCap,
        StitchDoc,
        SwapMage,
        PuppetMaster,
        BlastEngineer,
        DirgeBard,
    ] {
        let foe = if k.side() == crate::Side::Plants { Normal } else { Pea };
        let (r, mut b) = make(&[k, foe, Buckethead], 3);
        b.units[0].energy = r.energy_full;
        let empty = matches!(k, ChronoBloom | BlastEngineer | StitchDoc);
        assert_eq!(b.talent_requirement(&r, 0).is_some(), empty, "{k:?}");
        if empty {
            assert_eq!(b.auto_aim(&r, 0), None);
        }
        match k {
            ChronoBloom => {
                b.record_history(&r);
                b.units[0].hp -= 1200;
            }
            BlastEngineer => {
                b.explosive(&r, 0, b.units[1].pos, false);
            }
            StitchDoc => {
                b.units[2].hp = 0;
                b.bury(&r, &mut vec![]);
                b.units[0].hp -= 1500;
            }
            _ => {}
        }
        assert!(b.talent_requirement(&r, 0).is_none(), "{k:?}");
        let mut events = advance(&mut b, &r, 1);
        assert!(
            events
                .iter()
                .any(|e| matches!(e, Event::CastStart { unit: 0, hit_in: 15, .. })),
            "{k:?} {events:?}"
        );
        events = advance(&mut b, &r, r.cast_time - 1);
        assert!(events.iter().all(|e| !matches!(e, Event::Cast { unit: 0, .. })));
        events = advance(&mut b, &r, 1);
        assert!(
            events.iter().any(|e| matches!(e, Event::Cast { unit: 0, .. })),
            "{k:?} {events:?}"
        );
        checkpoint(&b, &r, 40);
    }
}

#[test]
fn skill_without_its_resource_cannot_be_forced_or_spend_energy() {
    for k in [ChronoBloom, StitchDoc, BlastEngineer, SwapMage] {
        let (r, mut b) = make(&[k, if k.side() == crate::Side::Plants { Normal } else { Pea }], 4);
        let unit = &mut b.units[0];
        unit.energy = r.energy_full;
        unit.ready = 1;
        let mut input = [Input::default(); 2];
        input[unit.side.i()].cast = Some((0, unit.pos));
        assert!(b.talent_requirement(&r, 0).is_some());
        b.cast(&r, &input, &mut vec![], &mut vec![]);
        assert_eq!(b.units[0].energy, r.energy_full);
        assert_eq!(b.units[0].cast, 0);
        assert_eq!(b.units[0].asked, None);
    }
}

#[test]
fn every_parameter_boundary_can_drive_a_crowded_live_match() {
    for high in [false, true] {
        let mut cfg = Config::factory();
        let mut units = vec![];
        for row in &mut cfg.units {
            let k = Kind::from_id(&row.kind).unwrap();
            if !k.talented() {
                continue;
            }
            row.params = spec::catalog(k)
                .into_iter()
                .map(|p| if high { p.max } else { p.min })
                .collect();
            row.hp = 10000;
            row.atk = 2000;
            row.interval = 13;
            row.skill = 30_000;
            row.stars[4] = 10_000;
            units.push(Spawn::new(k, 5, 1, (units.len() % 5 + 2) as u8));
        }
        let r = cfg.rules().unwrap();
        let mut b = Battle::new(
            &r,
            &Setup {
                units,
                ..Default::default()
            },
        );
        for u in &mut b.units {
            u.energy = r.energy_full;
            u.ready = 1;
            u.ult = 0;
            u.ult_wait = 0;
        }
        b.boons[0].safe = true;
        b.boons[1].safe = true;
        advance(&mut b, &r, 145);
        assert_eq!(b.tick, 145);
        assert!(b.marks().all(|m| m.left > 0));
        checkpoint(&b, &r, 240);
        b.boons = Default::default();
        for u in &mut b.units {
            u.ult = 0;
            u.ult_wait = 0;
        }
        let events = advance(&mut b, &r, 600);
        assert!(events.iter().any(|e| matches!(e,Event::Hit{lost,..} if *lost>0)));
        assert!(events
            .iter()
            .all(|e| !matches!(e,Event::Hit{lost,armor,..} if *lost<0||*armor<0)));
        assert!(b.units.len() <= b.lineup.len() + crate::data::DREAM_CROWD);
    }
}

#[test]
fn low_and_high_fuses_change_timing_and_four_star_detonations_can_chain() {
    let (mut r, mut b) = make(&[BlastEngineer, Pea], 4);
    let at = b.units[1].pos;
    let config = r.tactics.units.iter_mut().find(|u| u.kind == BlastEngineer.id()).unwrap();
    config.params[0] = 30;
    b.explosive(&r, 0, at, false);
    tick(&mut b, &r, 15);
    b.explosive(&r, 0, at, false);
    tick(&mut b, &r, 14);
    assert_eq!(b.field.count(0, Bomb), 2);
    tick(&mut b, &r, 1);
    assert_eq!(b.field.count(0, Bomb), 1);
    tick(&mut b, &r, 3);
    assert_eq!(b.field.count(0, Bomb), 0);
}

#[test]
fn dummy_cannot_build_a_trap_or_intercept_a_projectile() {
    let (mut r, mut b) = make(&[SnareVine, Normal, MirrorOrchid], 4);
    r.rehearsal=serde_json::from_str(r#"[{"kind":"snare-vine","col":1,"row":1,"star":4,"behavior":"dummy"},{"kind":"normal","col":1,"row":2,"star":4},{"kind":"mirror-orchid","col":1,"row":3,"star":4,"noCounter":true}]"#).unwrap();
    let pos = b.units[2].pos;
    b.field.add(FieldMark::at(Mirror, 2, pos, mc(950), 60).power(2));
    let mut shot = straight(&b, 1, 99, pos);
    assert!(b.intercept_field(&r, &mut shot, None, &mut vec![], &mut vec![]).is_none());
    tick(&mut b, &r, 10);
    assert_eq!(b.field.count(0, Trap), 0);
}

#[test]
fn rising_units_yield_only_one_corpse_on_final_death_and_guests_yield_none() {
    let (r, mut b) = make(&[StitchDoc, Normal, Pea], 5);
    b.units[1].hp = 0;
    b.bury(&r, &mut vec![]);
    assert_eq!(b.units[1].life, crate::Life::Down);
    assert_eq!(b.field.count(0, Remains), 0);
    b.units[1].life = crate::Life::Up;
    b.units[1].risen = true;
    b.bury(&r, &mut vec![]);
    assert_eq!(b.field.count(0, Remains), 1);
    let pos = b.units[0].pos;
    cast(&mut b, &r, pos, true);
    assert!(b.units[3].dreamt());
    b.units[3].hp = 0;
    b.units[1].life = crate::Life::Up;
    b.bury(&r, &mut vec![]);
    assert_eq!(b.field.count(0, Remains), 0);
}

#[test]
fn invalid_field_owners_or_missing_links_do_not_load() {
    let (r, mut b) = make(&[HiveTree, Normal], 5);
    b.workers(&r, 0, 1, false);
    assert!(Battle::load(&b.save()).is_some());
    b.field.marks[0].by = NONE;
    assert!(Battle::load(&b.save()).is_none());
    b.field.marks[0].by = 0;
    b.field.marks[0].target = NONE;
    assert!(Battle::load(&b.save()).is_none());
}
