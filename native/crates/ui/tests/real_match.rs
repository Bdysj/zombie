//! The hands on the real rules: random play, previews against the fight itself, and how long previews take.

use sim::battle::{Battle, Event};
use sim::board::{Cell, COLS, ROWS, Side};
use sim::bots::light::LightPlan;
use sim::data::{Kind, Rules};
use sim::fx::V2;
use sim::game::{Cmd, Deck, Match, Mode, Phase as Stage};
use sim::rng::Rng;
use std::time::Instant;
use ui::desk::{Desk, board, cell_at, foe_id, metres, to_cmd};
use ui::foresight::try_out;
use ui::*;

const PLANTS: [Kind; 4] = [Kind::Pea, Kind::Nut, Kind::Sunflower, Kind::Frost];
const ZOMBIES: [Kind; 4] = [Kind::Charger, Kind::Buckethead, Kind::Normal, Kind::Digger];

fn start(r: &Rules, seed: u64, mode: Mode) -> Match {
    Match::new(r, seed, [Deck::small(Kind::Pea, &PLANTS, 2), Deck::small(Kind::Charger, &ZOMBIES, 2)], mode, &mut vec![])
}

/// The other side plays something, so that there is an enemy to look at.
fn foe_plays(r: &Rules, m: &mut Match, side: Side, rng: &mut Rng) {
    let _ = m.command(r, side, Cmd::Keep { a: 0, b: 1 }, &mut vec![]);
    for _ in 0..12 {
        let n = m.players[side.i()].hand.len();
        if n == 0 { break; }
        let cell = Cell::new(rng.below(COLS as usize) as u8 + 1, rng.below(ROWS as usize) as u8 + 1);
        let _ = m.command(r, side, Cmd::Play { card: rng.below(n) as u8, cell }, &mut vec![]);
    }
}

fn hit_at(d: &Desk, g: Ground) -> Hit {
    match cell_at(g, d.me) {
        Hit::Cell(c) => d.units().iter().find(|u| u.mine && u.cell == c).map_or(Hit::Cell(c), |u| Hit::Unit(u.id)),
        Hit::FoeCell(c) => d.units().iter().find(|u| !u.mine && u.cell == c).map_or(Hit::FoeCell(c), |u| Hit::Unit(u.id)),
        h => h,
    }
}

#[test]
fn metres_and_board_agree() {
    for side in Side::BOTH {
        for c in Cell::all() {
            let g = metres(c.center(side));
            assert_eq!(cell_at(g, side), Hit::Cell(c));
            assert_eq!(cell_at(g, side.foe()), Hit::FoeCell(c));
            let back = board(g);
            assert!(back.dist2(c.center(side)) < 100, "{back:?}");
        }
    }
    let edge = COLS as f32 * CELL_M;
    assert_eq!(cell_at([-edge - 0.1, 0.0], Side::Plants), Hit::Outside);
    assert_eq!(cell_at([edge + 0.1, 0.0], Side::Zombies), Hit::Outside);
    assert_eq!(cell_at([-edge + 0.1, 0.0], Side::Plants), Hit::Cell(Cell::new(COLS, sim::board::MIDDLE)));
    assert_eq!(cell_at([edge - 0.1, 0.0], Side::Plants), Hit::FoeCell(Cell::new(COLS, sim::board::MIDDLE)));
    assert_eq!(board([-50.0, 50.0]), V2::new(0, ROWS as i32 * sim::CELL));
}

/// Ten thousand number keys, pointer anywhere, no button: not one card may leave the hand.
#[test]
fn number_keys_never_place() {
    let r = Rules::default();
    let mut rng = Rng::new(5);
    let mut m = start(&r, 1, Mode::COMPUTER);
    foe_plays(&r, &mut m, Side::Zombies, &mut rng);
    let mut seat = Seat::new(Side::Plants, 1);
    seat.begin(&r, &m);
    for i in 0..10_000u64 {
        let g = [rng.below(1600) as f32 / 100.0 - 8.0, rng.below(800) as f32 / 100.0 - 4.0];
        let hit = hit_at(&Desk::new(&r, &m, Side::Plants, &seat.foresight, false), g);
        let mut out = seat.feed(i * 40, In::Point { px: [g[0] * 100.0, g[1] * 100.0], hit, ground: Some(g) }, &r, &m);
        let key = Key::Digit(rng.below(7) as u8);
        out.extend(seat.feed(i * 40 + 5, In::KeyDown { key, repeat: rng.chance(20), ctrl: false, alt: false }, &r, &m));
        out.extend(seat.feed(i * 40 + 20, In::KeyUp(key), &r, &m));
        assert!(out.iter().all(|o| !matches!(o, Out::Do(_))), "{out:?}");
    }
}

/// A monkey at the board: whatever it does, every planning command the hands send is accepted by the rules,
/// and nothing is ever put down without a mouse button.
#[test]
fn random_play_sends_only_legal_commands() {
    let r = Rules::default();
    let (mut sent, mut nights, mut matches) = ([0usize; 15], 0, 0);
    for seed in 0..60u64 {
        let mut rng = Rng::new(900 + seed);
        let me = Side::BOTH[seed as usize % 2];
        let online = seed % 3 == 0;
        let mut m = start(&r, seed, if online { Mode { online: true, ..Mode::COMPUTER } } else { Mode::COMPUTER });
        let mut seat = Seat::new(me, 1);
        let (mut now, mut played, mut button) = (0u64, 0, false);
        for _ in 0..6000 {
            if m.phase == Stage::Plan && played != m.night {
                played = m.night;
                nights += 1;
                foe_plays(&r, &mut m, me.foe(), &mut rng);
                m.command(&r, me.foe(), Cmd::Ready, &mut vec![]).unwrap();
            }
            if m.phase == Stage::Over { matches += 1; break; }
            now += rng.below(260) as u64;
            seat.begin(&r, &m);
            let e = if m.phase != Stage::Plan { In::Tick } else {
                match rng.below(24) {
                    0..=7 => {
                        let mut g = [rng.below(1900) as f32 / 100.0 - 9.5, rng.below(1000) as f32 / 100.0 - 5.0];
                        let desk = Desk::new(&r, &m, me, &seat.foresight, false);
                        // Half of the time it goes for somebody or for a cell of its own half.
                        let mine: Vec<Ground> = desk.units().iter().filter(|u| u.mine).map(|u| u.at).collect();
                        if rng.chance(30) && !mine.is_empty() { g = mine[rng.below(mine.len())]; }
                        else if rng.chance(30) { g = metres(Cell::new(rng.below(COLS as usize) as u8 + 1, rng.below(ROWS as usize) as u8 + 1).center(me)); }
                        let hit = match rng.below(15) {
                            0..=3 => Hit::Hand(rng.below(7) as u8),
                            4 => Hit::Core,
                            5 => Hit::MyMainTower,
                            6 => Hit::Draft(rng.below(3) as u8),
                            7 => if rng.chance(50) { Hit::Outside } else { Hit::Furnace },
                            _ if desk.bench() > 0 && rng.chance(35) => Hit::Bench(rng.below(desk.bench()) as u8),
                            _ => hit_at(&desk, g),
                        };
                        In::Point { px: [rng.below(1920) as f32, rng.below(1080) as f32], hit, ground: Some(g) }
                    }
                    8..=12 => { button = true; In::Down }
                    13..=17 => In::Up,
                    18 => In::RightDown,
                    19 | 20 => In::KeyDown { key: Key::Digit(rng.below(7) as u8), repeat: false, ctrl: false, alt: false },
                    21 => In::KeyDown { key: Key::Z, repeat: false, ctrl: true, alt: false },
                    22 => if rng.chance(10) { In::Blur } else { In::KeyDown { key: Key::V, repeat: false, ctrl: false, alt: false } },
                    _ => if rng.chance(35) { In::KeyDown { key: Key::Enter, repeat: false, ctrl: false, alt: false } } else { In::KeyUp(Key::V) },
                }
            };
            for o in seat.feed(now, e, &r, &m) {
                let Out::Do(c) = o else { continue };
                let Some(cmd) = to_cmd(&m, me, &c) else { continue };
                if !matches!(c, Command::Undo | Command::Ready | Command::Unready) { assert!(button, "{c} without a button"); }
                m.command(&r, me, cmd, &mut vec![]).unwrap_or_else(|d| panic!("seed {seed}, night {}: {c} refused: {d:?}", m.night));
                sent[match cmd { Cmd::Keep { .. } => 0, Cmd::Play { .. } => 1, Cmd::PlayCrystal { .. } => 2, Cmd::Offer { .. } => 3, Cmd::Move { .. } => 4, Cmd::Recall { .. } => 5, Cmd::Return { .. } => 10, Cmd::Reserve { .. } => 11, Cmd::Sell { .. } => 12, Cmd::SellBench { .. } => 13, Cmd::SellHand { .. } => 14, Cmd::Discard { .. } => 6, Cmd::Undo => 7, Cmd::Ready => 8, Cmd::NotReady => 9, #[allow(unreachable_patterns)] _ => unreachable!("{cmd:?}") }] += 1;
            }
            seat.end(now, &r, &m);
            if m.phase == Stage::Plan { m.step(&r, &Default::default(), &mut vec![]); } else {
                while !matches!(m.phase, Stage::Plan | Stage::Over) {
                    seat.begin(&r, &m);
                    seat.feed(now, In::Step, &r, &m);
                    let mut both = [Default::default(); 2];
                    both[me.i()] = seat.input();
                    m.step(&r, &both, &mut vec![]);
                }
            }
        }
    }
    println!("{nights} nights, {matches} matches to the end; keep play crystal offer move recall discard undo ready unready return reserve sell sell-bench sell-hand = {sent:?}");
    assert!([0, 1, 3, 4, 5, 7, 8].iter().all(|i| sent[*i] > 20) && sent[10] > 15 && sent[11] > 15 && sent[12] > 5 && sent[13] > 0, "the monkey left something out: {sent:?}");
}

/// What the ground shows while something is held is what the fight then does: put it down for real, fight, compare.
#[test]
fn preview_is_what_happens() {
    let r = Rules::default();
    let (mut compared, mut with_target) = (0, 0);
    for seed in 0..if cfg!(debug_assertions) { 10 } else { 150u64 } {
        let mut rng = Rng::new(seed);
        let me = Side::BOTH[seed as usize % 2];
        let mut m = start(&r, seed, Mode::COMPUTER);
        for _ in 0..1 + rng.below(6) {
            for s in Side::BOTH {
                foe_plays(&r, &mut m, s, &mut rng);
                m.command(&r, s, Cmd::Ready, &mut vec![]).unwrap();
            }
            while m.phase != Stage::Over && (m.phase != Stage::Plan || m.players[0].ready) { m.step(&r, &Default::default(), &mut vec![]); }
        }
        if m.phase == Stage::Over { continue; }
        let _ = m.command(&r, me, Cmd::Keep { a: 0, b: 1 }, &mut vec![]);
        let idle = ui::foresight::Foresight::new(1);
        let desk = Desk::new(&r, &m, me, &idle, false);
        let mut held: Vec<Held> = (0..desk.hand() as u8).map(Held::Card).collect();
        held.extend(desk.units().iter().filter(|u| u.mine).map(|u| Held::Unit(u.id)));
        for h in held {
            for at in desk.places(h) {
                let Some(cmd) = Command::of(h, at).and_then(|c| to_cmd(&m, me, &c)) else { continue };
                let mut real = m.clone();
                if real.command(&r, me, cmd, &mut vec![]).is_err() { continue; }
                let told = try_out(&r, &m, me, Some((h, at)));
                let p = told.preview.expect("the rules accepted it");
                // Numbers of the fight: my units as they stand after the command, the enemy as last seen.
                let setup = real.setup_seen_by(me);
                let mut ids: Vec<u16> = vec![];
                for s in Side::BOTH {
                    if s == me { ids.extend(real.players[s.i()].units.iter().map(|u| u.id as u16)) } else { ids.extend(real.seen[s.i()].iter().map(|u| foe_id(u.id))) }
                }
                assert_eq!(told.ids, ids);
                let mut b = Battle::new(&r, &setup);
                let plan = [LightPlan::Ace; 2];
                for s in Side::BOTH { plan[s.i()].start(&mut b, s); }
                let mut first: Vec<Option<u16>> = vec![None; setup.units.len()];
                let mut crossed = vec![];
                while !b.over {
                    let mut ev = vec![];
                    let input = Side::BOTH.map(|s| plan[s.i()].aim(&b, s));
                    b.step(&r, &input, &mut ev);
                    for e in ev {
                        match e {
                            // Whoever is called up during the fight is no part of the layout.
                            Event::Hit { by, to, .. } | Event::Pushed { by, unit: to, .. } if (by as usize) < first.len() && (to as usize) < first.len() => { first[by as usize].get_or_insert(to); }
                            Event::LineCrossed { unit, .. } if (unit as usize) < first.len() => crossed.push(unit),
                            _ => {}
                        }
                    }
                }
                for (i, u) in p.units.iter().enumerate() { assert_eq!(u.first_hit.map(|x| x.to), first[i], "seed {seed} {h} {at}"); }
                assert_eq!(p.breaches.iter().map(|b| b.unit).collect::<Vec<_>>(), crossed);
                compared += 1;
                with_target += p.units.iter().filter(|u| u.first_hit.is_some()).count();
            }
        }
    }
    println!("{compared} layouts compared, {with_target} first blows, all equal");
    assert!(compared > 500);
}

/// Times a pickup on a full board. Run in release: cargo test --release --test real_match -- --ignored --nocapture
#[test]
#[ignore]
fn how_long_a_pickup_takes() {
    let r = Rules::default();
    let mut rng = Rng::new(77);
    for threads in [1, 2, 3, 4] {
        let (mut first, mut all) = (vec![], vec![]);
        for seed in 0..120u64 {
            let mut m = start(&r, seed, Mode::COMPUTER);
            for (i, kinds) in [PLANTS, ZOMBIES].iter().enumerate() {
                let p = &mut m.players[i];
                p.light = 99;
                p.cap = *r.night_cap.last().unwrap();
                p.hand = kinds.iter().copied().cycle().take(p.cap as usize).collect();
            }
            for s in Side::BOTH {
                let cap = m.players[s.i()].cap as usize;
                while m.players[s.i()].units.len() < cap - (s == Side::Plants) as usize && !m.players[s.i()].hand.is_empty() {
                    let cell = Cell::new(rng.below(COLS as usize) as u8 + 1, rng.below(ROWS as usize) as u8 + 1);
                    let _ = m.command(&r, s, Cmd::Play { card: 0, cell }, &mut vec![]);
                }
            }
            m.seen[1] = m.players[1].units.clone();
            m.players[0].hand = vec![Kind::Frost; 3];
            let mut seat = Seat::new(Side::Plants, threads);
            seat.begin(&r, &m);
            while seat.foresight.get(None).is_none() { std::thread::yield_now(); seat.foresight.collect(); }
            let free = Cell::all().find(|c| m.players[0].at(*c).is_none()).unwrap();
            seat.feed(0, In::Point { px: [0.0; 2], hit: Hit::Cell(free), ground: Some(metres(free.center(Side::Plants))) }, &r, &m);
            let places = Desk::new(&r, &m, Side::Plants, &seat.foresight, false).places(Held::Card(0));
            let t = Instant::now();
            seat.feed(1, In::KeyDown { key: Key::Digit(1), repeat: false, ctrl: false, alt: false }, &r, &m);
            let under = seat.hands.trial();
            while seat.foresight.get(under).is_none() { seat.foresight.collect(); std::hint::spin_loop(); }
            first.push(t.elapsed().as_secs_f64() * 1e3);
            while places.iter().any(|s| seat.foresight.get(Some((Held::Card(0), *s))).is_none()) { seat.foresight.collect(); std::hint::spin_loop(); }
            all.push(t.elapsed().as_secs_f64() * 1e3);
        }
        let stat = |v: &mut Vec<f64>| { v.sort_by(f64::total_cmp); format!("median {:5.2}  p95 {:5.2}  worst {:5.2} ms", v[v.len() / 2], v[v.len() * 95 / 100], v[v.len() - 1]) };
        println!("{threads} thread(s): under the pointer {}   every place {}", stat(&mut first), stat(&mut all));
    }
}
/// After two of three cards were kept the hand is another one: the very first pickup must show the new card.
#[test]
fn previews_know_the_cards_just_kept() {
    let r = Rules::default();
    let mut rng = Rng::new(3);
    let mut seen = 0;
    for seed in 0..20u64 {
        let mut m = start(&r, seed, Mode::COMPUTER);
        for s in Side::BOTH {
            foe_plays(&r, &mut m, s, &mut rng);
            m.command(&r, s, Cmd::Ready, &mut vec![]).unwrap();
        }
        while m.phase != Stage::Plan || m.players[0].ready { m.step(&r, &Default::default(), &mut vec![]); }
        let mut seat = Seat::new(Side::Plants, 1);
        seat.end(0, &r, &m);
        for (i, at) in [(0u8, 100u64), (2, 400)] {
            seat.feed(at, In::Point { px: [i as f32 * 100.0, 900.0], hit: Hit::Draft(i), ground: None }, &r, &m);
            let mut out = seat.feed(at + 20, In::Down, &r, &m);
            out.extend(seat.feed(at + 80, In::Up, &r, &m));
            for o in out { if let Out::Do(c) = o { m.command(&r, Side::Plants, seat.cmd(&m, &c).unwrap(), &mut vec![]).unwrap(); } }
        }
        seat.end(600, &r, &m);
        let last = m.players[0].hand.len() - 1;
        let Some(cell) = Cell::all().find(|c| m.players[0].at(*c).is_none()) else { continue };
        seat.feed(700, In::KeyDown { key: Key::Digit(last as u8 + 1), repeat: false, ctrl: false, alt: false }, &r, &m);
        seat.feed(720, In::Point { px: [500.0, 300.0], hit: Hit::Cell(cell), ground: Some(metres(cell.center(Side::Plants))) }, &r, &m);
        let Some(trial) = seat.hands.trial() else { continue };
        let t = Instant::now();
        while seat.foresight.get(Some(trial)).is_none() { assert!(t.elapsed().as_secs() < 5); seat.foresight.collect(); }
        let told = seat.foresight.get(Some(trial)).unwrap();
        let real = try_out(&r, &m, Side::Plants, Some(trial));
        assert_eq!(told.preview, real.preview, "seed {seed}");
        seen += 1;
    }
    assert!(seen > 10, "{seen}");
}

/// Every button of the trainer does something in the real rules, while planning and in the middle of a fight.
#[test]
fn the_trainer_reaches_the_rules() {
    use ui::desk::to_toys;
    let r = Rules::default();
    let mut rng = Rng::new(9);
    for me in Side::BOTH {
        let mut m = start(&r, 4, Mode::COMPUTER);
        let run = |m: &mut Match, c: Command| {
            let toys = to_toys(m, me, &c);
            assert!(!toys.is_empty(), "{c}");
            for t in toys { m.toy(&r, t, &mut vec![]).unwrap_or_else(|e| panic!("{me:?} {c}: {e:?}")); }
        };
        let (mine, foe) = if me == Side::Plants { (Kind::Pea, Kind::Charger) } else { (Kind::Charger, Kind::Pea) };
        let count = |m: &Match, s: Side| m.players[s.i()].units.len();
        run(&mut m, Command::Trainer(true));
        assert!(m.toyed);
        run(&mut m, Command::Spawn { pick: Pick { kind: mine, star: 5 }, at: Spot::Cell(Cell::new(3, 4)) });
        run(&mut m, Command::Spawn { pick: Pick { kind: foe, star: 2 }, at: Spot::Foe(Cell::new(2, 4)) });
        assert_eq!((count(&m, me), count(&m, me.foe())), (1, 1));
        let (a, b) = (m.players[me.i()].units[0].id as u16, foe_id(m.players[me.foe().i()].units[0].id));
        run(&mut m, Command::SetStar { unit: b, star: 4 });
        assert_eq!(m.players[me.foe().i()].units[0].star, 4);
        run(&mut m, Command::Remove { unit: b });
        assert_eq!(count(&m, me.foe()), 0);
        run(&mut m, Command::Cheat(Toggle::NoCooldown, true));
        run(&mut m, Command::Cheat(Toggle::MineSafe, true));
        run(&mut m, Command::Horde);
        foe_plays(&r, &mut m, me.foe(), &mut rng);
        for s in Side::BOTH { let _ = m.command(&r, s, Cmd::Ready, &mut vec![]); }
        while m.phase != Stage::Fight { m.step(&r, &Default::default(), &mut vec![]); }
        for _ in 0..10 { m.step(&r, &Default::default(), &mut vec![]); }
        let alive = |m: &Match, s: Side| m.battle.as_ref().unwrap().units.iter().filter(|u| u.side == s && u.alive()).count();
        assert!(alive(&m, me.foe()) >= if me == Side::Plants { 40 } else { 25 }, "{}", alive(&m, me.foe()));
        // The first ultimate still takes its five seconds, then it goes off by itself.
        for _ in 0..r.ult_ready { if m.battle.as_ref().unwrap().ult_of(me).is_none() { m.step(&r, &Default::default(), &mut vec![]); } }
        let b = m.battle.as_ref().unwrap();
        assert_eq!(b.ult_of(me).map(|x| x.by as usize), b.units.iter().position(|u| u.side == me && u.who == Some(a as u32)));
        run(&mut m, Command::Spawn { pick: Pick { kind: mine, star: 3 }, at: Spot::Cell(Cell::new(COLS, ROWS)) });
        assert_eq!(alive(&m, me), 2);
        run(&mut m, Command::ClearAll);
        assert_eq!((alive(&m, me), alive(&m, me.foe())), (0, 0));
    }
}
