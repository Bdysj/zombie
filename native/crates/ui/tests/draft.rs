//! Real rules and input only: no renderer, network sockets or window.
use sim::{Kind, Match, Phase, Rules, Side, game::{Cmd, Deck, Mode, REFRESH_COST}};
use ui::{Button, Command, Effect, Held, Hit, In, Key, Out, Reason, Seat};

fn second_night(online: bool) -> (Rules, Match) {
    use Kind::*;
    let r = Rules::default();
    let decks = [
        Deck::fair(Pea, &[Pea, Nut, Frost, Sunflower, ThornPod, FistRadish, StormIris]),
        Deck::fair(Normal, &[Normal, Buckethead, Digger, Charger, BellRunner, DrumZombie, MothCatcher]),
    ];
    let mode = if online { Mode::ONLINE } else { Mode::COMPUTER };
    let mut g = Match::new(&r, 51, decks, mode, &mut vec![]);
    for side in Side::BOTH {
        let p = &g.players[side.i()];
        assert!(p.hand.len() == 5 && p.shown.is_empty());
        g.command(&r, side, Cmd::Ready, &mut vec![]).unwrap();
    }
    for _ in 0..3000 {
        g.step(&r, &Default::default(), &mut vec![]);
        if g.night == 2 { break; }
    }
    assert_eq!((g.phase, g.night), (Phase::Plan, 2));
    assert!(g.players.iter().all(|p| p.shown.len() == 5));
    (r, g)
}

fn tap(key: Key) -> In { In::KeyDown { key, repeat: false, ctrl: false, alt: false } }
fn click(hit: Hit) -> [In; 3] { [In::Point { px: [100.0, 20.0], hit, ground: None }, In::Down, In::Up] }
fn input(s: &mut Seat, r: &Rules, g: &mut Match, events: impl IntoIterator<Item = In>) -> Vec<Cmd> {
    let mut sent = vec![];
    for (time, e) in events.into_iter().enumerate() {
        for out in s.feed(time as u64, e, r, g) {
            let Out::Do(c) = out else { continue };
            let cmd = s.cmd(g, &c).expect("only planning orders");
            g.command(r, s.me, cmd, &mut vec![]).unwrap();
            sent.push(cmd);
        }
    }
    s.end(20, r, g);
    sent
}

#[test]
fn selection_is_reversible_until_explicit_confirmation() {
    let (r, original) = second_night(true);
    for side in Side::BOTH {
        for mask in 0u8..32 {
            if mask.count_ones() > 3 { continue; }
            let mut g = original.clone();
            let mut s = Seat::new(side, 1);
            let i = side.i();
            let mut hand = g.players[i].hand.clone();
            for n in (0..5).rev().filter(|n| mask & (1 << n) != 0) {
                assert!(input(&mut s, &r, &mut g, [tap(Key::Digit(n + 1))]).is_empty());
            }
            assert_eq!(g, original);
            hand.extend(g.players[i].shown.iter().enumerate().filter_map(|(n, k)| (mask & (1 << n) != 0).then_some(*k)));
            assert_eq!(input(&mut s, &r, &mut g, click(Hit::Button(Button::Confirm))), [Cmd::Draft { mask }]);
            assert_eq!(g.players[i].hand, hand);
            assert!(g.players[i].shown.is_empty() && s.hands.kept().is_empty());
            assert_eq!(g.time, original.time);
            assert!(!g.players[i].ready);
        }
    }
}

#[test]
fn mouse_and_keys_share_the_limit_and_skip_discards_the_selection() {
    let (r, mut g) = second_night(false);
    let mut s = Seat::new(Side::Plants, 1);
    let before = g.clone();
    for i in [4, 3, 1, 0] { assert!(input(&mut s, &r, &mut g, click(Hit::Draft(i))).is_empty()); }
    assert_eq!(s.hands.kept(), [4, 3, 1]);
    assert!(input(&mut s, &r, &mut g, [tap(Key::Digit(2)), tap(Key::Digit(1))]).is_empty());
    assert_eq!(s.hands.kept(), [4, 3, 0]);
    assert_eq!(g, before);
    let mut skipped = g.clone();
    assert_eq!(input(&mut s, &r, &mut g, [tap(Key::Enter)]), [Cmd::Draft { mask: 0b11001 }]);
    assert!(input(&mut s, &r, &mut g, [tap(Key::Digit(8))]).is_empty());
    assert_eq!(s.hands.holding(), Some(Held::Card(7)));
    assert!(input(&mut s, &r, &mut g, [tap(Key::Esc), tap(Key::Enter)]).is_empty());
    assert_eq!(s.hands.discarding(), Some(2));
    let mut s = Seat::new(Side::Plants, 1);
    input(&mut s, &r, &mut skipped, [tap(Key::Digit(1))]);
    assert_eq!(input(&mut s, &r, &mut skipped, click(Hit::Button(Button::SkipDraft))), [Cmd::Draft { mask: 0 }]);
    assert_eq!(skipped.players[0].hand, before.players[0].hand);
}

#[test]
fn refresh_resets_only_on_success_and_never_touches_the_foe_or_clock() {
    let (r, mut g) = second_night(true);
    let mut s = Seat::new(Side::Zombies, 1);
    g.players[1].light = REFRESH_COST;
    let before = g.clone();
    input(&mut s, &r, &mut g, click(Hit::Draft(4)));
    assert_eq!(input(&mut s, &r, &mut g, click(Hit::Button(Button::Refresh))), [Cmd::Refresh]);
    assert!(s.hands.kept().is_empty());
    assert_eq!(g.players[1].light, 0);
    assert_ne!(g.players[1].shown, before.players[1].shown);
    assert_eq!(g.players[0], before.players[0]);
    assert_eq!((g.time, g.reserve), (before.time, before.reserve));
    let empty = g.clone();
    input(&mut s, &r, &mut g, [tap(Key::Digit(3))]);
    let out = s.feed(30, tap(Key::R), &r, &g);
    assert!(out.contains(&Out::Show(Effect::Refuse(Reason::Light))));
    assert!(!out.contains(&Out::Do(Command::Refresh)));
    assert_eq!(s.hands.kept(), [2]);
    assert_eq!(g, empty);
}

#[test]
fn mouse_and_keyboard_lock_only_slots_and_preserve_them_through_paid_refreshes() {
    for (online, side) in [(false, Side::Plants), (true, Side::Zombies)] {
        let (r, mut g) = second_night(online);
        let i = side.i();
        let mut s = Seat::new(side, 1);
        g.players[i].light = REFRESH_COST * 2;
        let initial = g.clone();
        let lock = |n| click(Hit::Button(Button::LockDraft(n)));
        assert!(input(&mut s, &r, &mut g, lock(4)).is_empty());
        assert!(input(&mut s, &r, &mut g, [tap(Key::LockDigit(1)), tap(Key::Digit(2))]).is_empty());
        assert!(input(&mut s, &r, &mut g, lock(1)).is_empty());
        assert_eq!(s.hands.kept(), [1]);
        assert_eq!(s.hands.draft_locks(), 0b10011);
        assert!(input(&mut s, &r, &mut g, [tap(Key::LockDigit(2))]).is_empty());
        assert_eq!(s.hands.kept(), [1]);
        assert_eq!(g, initial);
        for refresh in [click(Hit::Button(Button::Refresh)).to_vec(), vec![tap(Key::R)]] {
            let prior = g.players[i].clone();
            assert_eq!(input(&mut s, &r, &mut g, refresh), [Cmd::RefreshLocked { mask: 0b10001 }]);
            assert_eq!(s.hands.draft_locks(), 0b10001);
            assert_eq!(s.hands.kept(), [0, 4]);
            let p = &g.players[i];
            assert_eq!(p.light, prior.light - REFRESH_COST);
            assert_eq!(p.hand, prior.hand);
            assert_ne!(p.shown, prior.shown);
            for i in [0, 4] { assert_eq!(p.shown[i], prior.shown[i]); }
        }
        input(&mut s, &r, &mut g, [tap(Key::Digit(4))]);
        let spent = g.clone();
        let out = s.feed(30, tap(Key::R), &r, &g);
        assert!(out.contains(&Out::Show(Effect::Refuse(Reason::Light))));
        assert_eq!(s.hands.draft_locks(), 0b10001);
        assert_eq!(s.hands.kept(), [0, 4, 3]);
        assert_eq!(g, spent);
        input(&mut s, &r, &mut g, [tap(Key::Digit(5))]);
        assert_eq!(input(&mut s, &r, &mut g, [tap(Key::Enter)]), [Cmd::Draft { mask: 0b01001 }]);
        assert_eq!(g.players[i].hand.last(), spent.players[i].shown.get(3));
        assert_eq!(s.hands.draft_locks(), 0);
    }
}

#[test]
fn three_lock_limit_and_skip_timeout_or_new_night_drop_locks() {
    for exit in 0..3 {
        let (r, mut g) = second_night(true);
        let mut s = Seat::new(Side::Plants, 1);
        input(&mut s, &r, &mut g, (1..=5).map(|i| tap(Key::LockDigit(i))));
        let initial = g.clone();
        assert!(input(&mut s, &r, &mut g, [tap(Key::LockDigit(5))]).is_empty());
        assert_eq!(g, initial);
        assert!(s.hands.kept().is_empty());
        assert_eq!(s.hands.draft_locks(), 7);
        match exit {
            0 => { assert_eq!(input(&mut s, &r, &mut g, click(Hit::Button(Button::SkipDraft))), [Cmd::Draft { mask: 0 }]); }
            1 => { input(&mut s, &r, &mut g, [In::TimeUp]); }
            _ => { g.night += 1; input(&mut s, &r, &mut g, [In::Tick]); }
        }
        assert_eq!(s.hands.draft_locks(), 0);
    }
}

#[test]
fn invalid_locks_and_menu_input_do_not_change_the_offer() {
    let (r, mut g) = second_night(true);
    let mut s = Seat::new(Side::Plants, 1);
    g.players[0].shown.truncate(2);
    let initial = g.clone();
    input(&mut s, &r, &mut g, [tap(Key::LockDigit(3)), tap(Key::LockDigit(0)), tap(Key::LockDigit(9))]);
    input(&mut s, &r, &mut g, click(Hit::Button(Button::LockDraft(255))));
    input(&mut s, &r, &mut g, [tap(Key::Esc), tap(Key::LockDigit(1)), tap(Key::R)]);
    assert!(s.hands.menu());
    input(&mut s, &r, &mut g, click(Hit::Button(Button::LockDraft(1))));
    assert_eq!(s.hands.draft_locks(), 0);
    assert_eq!(g, initial);
}

#[test]
fn locked_refresh_then_immediate_confirm_keeps_exact_slots() {
    let (r, mut g) = second_night(true);
    let mut seat = Seat::new(Side::Plants, 1);
    let shown = g.players[0].shown.clone();
    let initial = g.players[0].hand.len();
    let keys = [Key::LockDigit(2), Key::LockDigit(4), Key::R, Key::Enter];
    assert_eq!(input(&mut seat, &r, &mut g, keys.map(tap)), [Cmd::RefreshLocked { mask: 10 }, Cmd::Draft { mask: 10 }]);
    assert_eq!(g.players[0].hand[initial..], [shown[1], shown[3]]);
}

#[test]
fn overflow_hand_supports_ninth_eighth_and_seventh_card_sales() {
    let (r, mut g) = second_night(true);
    let mut s = Seat::new(Side::Zombies, 1);
    g.players[1].hand.push(Kind::Charger);
    assert_eq!(g.players[1].hand.len(), 6);
    let keys = [Key::Digit(1), Key::Digit(2), Key::Digit(3), Key::Enter];
    assert_eq!(input(&mut s, &r, &mut g, keys.map(tap)), [Cmd::Draft { mask: 7 }]);
    assert_eq!(g.players[1].hand.len(), 9);
    for n in (7..=9u8).rev() {
        let drag = [click(Hit::Hand(n - 1))[0], In::Down, In::Point { px:[300.,80.], hit:Hit::Furnace, ground:None }, In::Up];
        assert_eq!(input(&mut s, &r, &mut g, drag), [Cmd::SellHand { card:n - 1 }]);
        assert_eq!(g.players[1].hand.len(), n as usize - 1);
    }
    assert_eq!(input(&mut s, &r, &mut g, [tap(Key::Enter)]), [Cmd::Ready]);
}

#[test]
fn drag_hand_to_furnace_pays_actual_star_value() {
    let (r, mut g) = second_night(false);
    let mut seat = Seat::new(Side::Plants, 1);
    input(&mut seat, &r, &mut g, [tap(Key::Enter)]);
    for star in 1..=5 {
        g.players[0].level = star;
        let light = g.players[0].light;
        let drag = [click(Hit::Hand(0))[0], In::Down, In::Point { px:[300.,80.], hit:Hit::Furnace, ground:None }, In::Up];
        assert_eq!(input(&mut seat, &r, &mut g, drag), [Cmd::SellHand { card: 0 }]);
        assert_eq!(g.players[0].light - light, i32::from(star) * 2);
    }
    assert!(g.players[0].hand.is_empty());
}

#[test]
fn depleted_pool_still_needs_confirmation_and_rejects_stale_keys() {
    let (r, mut g) = second_night(false);
    let mut s = Seat::new(Side::Zombies, 1);
    let p = &mut g.players[1];
    p.shown.truncate(2);
    p.deck.bag.retain(|k| p.shown.contains(k));
    let inputs = [tap(Key::Digit(3)), tap(Key::Digit(2)), tap(Key::R), tap(Key::Digit(1))];
    assert!(input(&mut s, &r, &mut g, inputs).is_empty());
    assert_eq!(s.hands.kept(), [1, 0]);
    assert_eq!(input(&mut s, &r, &mut g, [tap(Key::Enter)]), [Cmd::Draft { mask: 3 }]);
}
