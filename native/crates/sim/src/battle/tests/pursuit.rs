use super::*;

#[test]
fn melon_has_first_shot_but_the_doctor_walks_into_range_and_answers() {
    // Seven cells: outside needle range but inside the melon arc.
    let run = Run::new(&[u(MelonPult, 4, 4), u(StitchDoc, 4, 4)]).dark();
    let home = run.b.units[0].pos;
    let start = run.b.units[1].pos;
    let run = run.go(135);
    assert_eq!(run.b.units[0].pos, home);
    assert_ne!(run.b.units[1].pos, start);
    assert_eq!(run.first(|e| match e { Event::AttackStart { unit, .. } => Some(*unit), _ => None }), Some((1, 0)));
    assert_eq!(run.first_target(1), Some(0));
    let d = run.b.units[1].pos.sub(home).len();
    let def = run.r.unit(StitchDoc);
    assert!((mc(def.range) - def.speed..=mc(def.range)).contains(&d));
}

#[test]
fn mobile_attackers_reach_a_lone_rooted_enemy_across_the_board() {
    for kind in [StitchDoc, SwapMage, PuppetMaster, BlastEngineer, Normal, Buckethead, DirgeBard, Digger, Jack] {
        let run = Run::new(&[u(FistRadish, COLS, 1), u(kind, COLS, ROWS)]).dark();
        let home = run.b.units[0].pos;
        let run = run.go(620);
        assert_eq!(run.b.units[0].pos, home);
        assert_eq!(run.first_target(1), Some(0), "{kind:?} stopped at {:?}", run.b.units[1].pos);
    }
}

#[test]
fn lobber_recovers_when_the_only_enemy_is_behind_and_too_far_across_rows() {
    let mut run = Run::new(&[u(Chomper, 1, 1), u(BlastEngineer, 1, ROWS)]).dark();
    run.b.units[1].pos.x = CELL;
    let run = run.go(240);
    assert_eq!(run.first_target(1), Some(0));
    assert!(run.b.units[1].pos.x > CELL);
}

#[test]
fn a_melee_column_can_get_around_a_stationary_shooter() {
    for row in [1, MIDDLE, ROWS] {
        let mut run = Run::new(&[u(Nut, 3, row), u(StitchDoc, 2, row), u(Normal, 3, row)]).dark();
        let guard = run.b.units[1].pos;
        run.b.units[0].hp = 1_000_000;
        for _ in 0..260 {
            let prev = run.b.units[2].pos;
            let pace = run.b.pace(&run.r, 2);
            run = run.go(1);
            let pos = run.b.units[2].pos;
            assert!(pos.within(prev, pace));
            assert!((0..=HEIGHT).contains(&pos.y));
            assert!(!pos.within(guard, 2 * mc(run.r.body) - 1));
        }
        assert_eq!(run.b.units[1].pos, guard);
        assert_eq!(run.first_target(2), Some(0), "row {row}");
    }
}

#[test]
fn retarget_after_losses_ignores_inactive_enemies_and_keeps_attack_priorities() {
    let mut run = Run::new(&[u(Nut, 1, 3), u(Chomper, 2, 5), u(FistRadish, 1, 1), u(StitchDoc, 7, 3)]).dark();
    let b = &mut run.b;
    assert_eq!(b.plan(&run.r, 3).goal, Goal::Attack(0));
    b.units[0].life = Life::Dead;
    assert_eq!(b.plan(&run.r, 3).goal, Goal::Attack(2));
    b.units[2].life = Life::Down;
    assert_eq!(b.plan(&run.r, 3).goal, Goal::Attack(1));
    b.units[1].life = Life::Under;
    assert_eq!(b.plan(&run.r, 3).goal, Goal::Stay);
    b.units[0].life = Life::Up;
    b.units[1].life = Life::Up;
    b.units[3].pos = Cell::new(2, 3).center(Side::Zombies);
    assert_eq!(b.plan(&run.r, 3).goal, Goal::Attack(0));
    b.units[1].marked = true;
    assert_eq!(b.plan(&run.r, 3).goal, Goal::Attack(1));
    b.units[1].marked = false;
    b.units[3].kind = BlastEngineer;
    assert_eq!(b.plan(&run.r, 3).goal, Goal::Attack(1));
}

#[test]
fn pursuit_obeys_control_pace_and_range_without_moving_the_defender() {
    let mut run = Run::new(&[u(Chomper, 3, 1), u(StitchDoc, 3, ROWS)]).dark();
    let start = run.b.units[1].pos;
    let home = run.b.units[0].pos;
    run.b.units[1].stun = 10;
    let mut run = run.go(9);
    assert_eq!(run.b.units[1].pos, start);
    run.b.units[1].slow = 500;
    run.b.units[1].slow_t = 500;
    let mut last = start;
    let range = mc(run.r.unit(StitchDoc).range);
    for _ in 0..300 {
        let pace = run.b.pace(&run.r, 1);
        run = run.go(1);
        let now = run.b.units[1].pos;
        assert_eq!(run.b.units[0].pos, home);
        assert!(now.within(last, pace));
        assert!(now.dist2(home) < last.dist2(home));
        if now.within(home, range) {
            assert_eq!(targets(&run, 1), [0]);
            return;
        }
        assert!(!run.b.sight(&run.r, 1, 0).unwrap().reach);
        assert!(targets(&run, 1).is_empty());
        last = now;
    }
    panic!("never reached the target");
}

#[test]
fn moving_shooters_pass_over_buried_targets_then_trigger_the_last_mine() {
    for kind in [StitchDoc, SwapMage, PuppetMaster] {
        let mut run = Run::new(&[u(PotatoMine, 1, 1), u(Nut, 3, 1), u(kind, 1, 1)]).dark();
        assert_eq!(run.b.plan(&run.r, 2).goal, Goal::Attack(1));
        assert_eq!(run.b.sight(&run.r, 2, 1).unwrap().blocked_by, None);
        assert!(!run.b.sight(&run.r, 2, 0).unwrap().reach);
        run.b.units[1].life = Life::Dead;
        run.b.units[2].pos = Cell::new(COLS, ROWS).center(Side::Zombies);
        let run = run.go(650);
        assert_eq!(run.first_target(0), Some(2), "{kind:?} never triggered the mine");
    }
}
