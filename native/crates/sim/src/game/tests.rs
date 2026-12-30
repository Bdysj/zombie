use super::*;
use crate::board::{COLS, ROWS};
use crate::data::Kind::{self, *};
use crate::rng::Rng;

#[test]
fn garden_weights_are_symmetric_on_opening_and_later_nights() {
    let r = Rules::flat();
    for deck in Deck::garden(Pea, Charger) {
        let pool = deck.pool();
        assert_eq!(pool.len(), 18);
        assert!(pool.iter().all(|k| k.side() == deck.ace.side()));
        let mut count = vec![vec![0i32; pool.len()]; 3];
        for seed in 0..10000 {
            let mut p = Player::new(pool[0].side(), deck.clone(), seed, false);
            for (n, row) in count.iter_mut().enumerate() {
                p.dawn_of_night(&r, n as u8 + 1);
                assert!(!p.ace_due);
                let offered = if n == 0 { &p.hand } else { &p.shown };
                assert_eq!(offered.len(), 5);
                for (j, card) in offered.iter().enumerate() {
                    assert!(!offered[..j].contains(card));
                    row[pool.iter().position(|k| k == card).unwrap()] += 1;
                }
                p.shown.clear();
            }
        }
        for (n, row) in count.iter().enumerate() {
            let expected = 5 * 10000 / pool.len() as i32;
            assert!(row.iter().all(|x| (*x - expected).abs() < 200), "night {n}: {row:?}");
            println!("{:?} night {} {row:?}", pool[0].side(), n+1);
        }
    }
}

const FAIR: [Kind; 7] = [Pea, Nut, Frost, Sunflower, MelonPult, ThornPod, MistBell];

#[test]
fn five_card_drafts_accept_only_subsets_of_up_to_three_in_offer_order() {
    let r = Rules::default();
    let mut start = Player::new(P, Deck::fair(Pea, &FAIR), 318, true);
    start.dawn_of_night(&r, 1);
    assert_eq!(start.hand.len(), 5);
    assert_eq!(start.check(&r, Cmd::Draft { mask: 0 }), Err(Deny::NotNow));
    assert_eq!(start.check(&r, Cmd::Refresh), Err(Deny::NotNow));
    for n in 0..=5 {
        let mut p = start.clone();
        p.deck.bag.retain(|k| FAIR[..n].contains(k));
        p.dawn_of_night(&r, 2);
        assert_eq!(p.shown.len(), n);
        assert_eq!(p.check(&r, Cmd::Ready), if n == 0 { Ok(0) } else { Err(Deny::KeepFirst) });
        let before = p.clone();
        assert_eq!(p.apply(&r, Cmd::Refresh), Err(Deny::NotNow));
        assert_eq!(p, before, "no alternative means no charge or RNG step");
        for mask in 0u8..=255 {
            let mut q = p.clone();
            let result = q.apply(&r, Cmd::Draft { mask });
            if n == 0 || mask >> n != 0 || mask.count_ones() > 3 {
                assert_eq!(result, Err(if n == 0 { Deny::NotNow } else { Deny::NoSuchCard }));
                assert_eq!(q, p);
            } else {
                assert_eq!(result, Ok(None));
                let mut expected = p.hand.clone();
                expected.extend((0..n).filter(|i| mask & (1 << i) != 0).map(|i| p.shown[i]));
                assert_eq!(q.hand, expected);
                assert!(q.shown.is_empty() && q.bag.is_empty());
                assert_eq!(q.check(&r, Cmd::Draft { mask }), Err(Deny::NotNow));
                assert_eq!(q.check(&r, Cmd::Refresh), Err(Deny::NotNow));
                assert_eq!(q.check(&r, Cmd::Ready), Ok(0));
            }
        }
    }
}

#[test]
fn refresh_uses_real_light_once_and_undo_cannot_refund_it() {
    let r = Rules::default();
    for seed in 0..128 {
        let mut p = Player::new(P, Deck::fair(Pea, &FAIR[..6]), seed, false);
        p.dawn_of_night(&r, 1);
        p.dawn_of_night(&r, 2);
        p.light = 3;
        p.apply(&r, Cmd::Offer { card: 0 }).unwrap();
        assert!(!p.past.is_empty());
        for left in [2, 0] {
            let before = p.clone();
            assert_eq!(p.check(&r, Cmd::Refresh), Ok(2));
            assert_eq!(p, before);
            p.apply(&r, Cmd::Refresh).unwrap();
            assert_eq!((p.light, &p.hand), (left, &before.hand));
            assert_eq!(p.shown.len(), 5);
            assert_eq!(p.shown.iter().filter(|k| before.shown.contains(k)).count(), 4);
            assert!(p.shown.iter().enumerate().all(|(i, k)| !p.shown[..i].contains(k)));
            assert_eq!(p.apply(&r, Cmd::Ready), Err(Deny::KeepFirst));
            assert_eq!(p.apply(&r, Cmd::Undo), Err(Deny::NothingToUndo));
        }
        for light in [0, 1] {
            p.light = light;
            let before = p.clone();
            assert_eq!(p.apply(&r, Cmd::Refresh), Err(Deny::NoLight));
            assert_eq!(p, before);
        }
        p.apply(&r, Cmd::Draft { mask: 0b10101 }).unwrap();
        let before = p.clone();
        p.apply(&r, Cmd::Discard { card: 0 }).unwrap();
        p.apply(&r, Cmd::Undo).unwrap();
        assert_eq!(p, before);
    }
}

#[test]
fn locked_refresh_validates_slots_before_spending_and_replays_exactly() {
    let r = Rules::default();
    let mut start = Match::new(&r, 91, Deck::garden(Pea, Charger), Mode::ONLINE, &mut vec![]);
    start.begin_night(&r, &mut vec![]);
    for side in Side::BOTH {
        let before = &start.players[side.i()];
        let old = &before.shown;
        for mask in 0u8..=255 {
            let cmd = Cmd::RefreshLocked { mask };
            let mut g = start.clone();
            if mask >= 31 || mask.count_ones() > DRAFT_LIMIT {
                let denial = if mask == 31 { Deny::NotNow } else { Deny::NoSuchCard };
                assert_eq!(g.command(&r, side, cmd, &mut vec![]), Err(denial));
                assert_eq!(g, start);
                continue;
            }
            assert_eq!(g.check(&r, side, cmd), Ok(REFRESH_COST));
            assert_eq!(g, start, "checking a lock must not advance the RNG");
            let mut replay = Match::load(&g.save()).unwrap();
            for _ in 0..2 {
                let prior = g.players[side.i()].clone();
                g.command(&r, side, cmd, &mut vec![]).unwrap();
                replay.command(&r, side, if mask == 0 { Cmd::Refresh } else { cmd }, &mut vec![]).unwrap();
                assert_eq!(g, replay);
                let p = &g.players[side.i()];
                assert_eq!(p.light, prior.light - REFRESH_COST);
                assert_eq!(p.hand, before.hand);
                assert_eq!(p.shown.len(), old.len());
                assert!(p.shown.iter().any(|k| !prior.shown.contains(k)));
                for (i, k) in p.shown.iter().enumerate() {
                    if mask & (1 << i) != 0 { assert_eq!(*k, old[i]); }
                    assert!(!p.shown[..i].contains(k));
                }
                assert_eq!(g.players[side.foe().i()], start.players[side.foe().i()]);
                assert_eq!((g.time, g.reserve), (start.time, start.reserve));
                assert_eq!(p.check(&r, Cmd::Undo), Err(Deny::NothingToUndo));
            }
            g.players[side.i()].light = REFRESH_COST - 1;
            let empty = g.clone();
            assert_eq!(g.command(&r, side, cmd, &mut vec![]), Err(Deny::NoLight));
            assert_eq!(g, empty);
        }
    }
}

#[test]
fn locked_refresh_is_uniform_in_free_slots_including_the_ace() {
    let r = Rules::flat();
    // Lock slots one and five. Three draws from five kinds, excluding only the
    // unchanged three: each old kind occurs in five sets and each new kind in six.
    let mut counts = [[0i32; 5]; 3];
    for seed in 0..9000 {
        let mut p = Player::new(P, Deck::fair(Pea, &FAIR), seed, false);
        p.shown = vec![ThornPod, Pea, Nut, Frost, MistBell];
        p.light = REFRESH_COST;
        p.apply(&r, Cmd::RefreshLocked { mask: 0b10001 }).unwrap();
        for (i, k) in p.shown[1..4].iter().enumerate() {
            counts[i][FAIR[..5].iter().position(|x| x == k).unwrap()] += 1;
        }
    }
    for row in counts {
        for (count, weight) in row.into_iter().zip([5, 5, 5, 6, 6]) {
            assert!((count - 9000 * weight / 27).abs() < 180, "{row:?}");
        }
    }
}

#[test]
fn locked_refresh_refuses_depleted_pools_and_nonexistent_slots() {
    let r = Rules::default();
    for n in 1..=5 {
        let mut p = Player::new(P, Deck::fair(Pea, &FAIR[..n]), 11, true);
        p.dawn_of_night(&r, 2);
        let initial = p.clone();
        assert_eq!(p.apply(&r, Cmd::RefreshLocked { mask: 1 }), Err(Deny::NotNow));
        assert_eq!(p.apply(&r, Cmd::RefreshLocked { mask: 1 << n }), Err(Deny::NoSuchCard));
        assert_eq!(p, initial);
    }
}

#[test]
fn bench_and_undo_cannot_reintroduce_an_ineligible_refresh() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.me().deck = Deck::fair(Pea, &FAIR[..6]);
    g.unit(Nut, 5, 7, 7);
    g.plants(Cmd::Recall { cell: C(7, 7) }).unwrap();
    let r = g.r.clone();
    g.me().dawn_of_night(&r, 2);
    assert_eq!(g.me().shown.len(), 5);
    assert!(!g.me().shown.contains(&Nut));
    g.plants(Cmd::SellBench { bench: 0 }).unwrap();
    assert_eq!(g.me().check(&r, Cmd::Refresh), Ok(2));
    let lock_three = Cmd::RefreshLocked { mask: 0b11001 };
    assert_eq!(g.me().check(&r, lock_three), Ok(REFRESH_COST));
    g.plants(Cmd::Undo).unwrap();
    assert_eq!(g.plants(Cmd::Refresh), Err(Deny::NotNow));
    let before = g.me().clone();
    assert_eq!(g.plants(lock_three), Err(Deny::NotNow));
    assert_eq!(*g.me(), before);
}

#[test]
fn paid_refresh_replays_after_saving_and_auto_draft_handles_sparse_pools() {
    let r = Rules::default();
    let mut m = Match::new(&r, 113, [Deck::fair(Pea, &FAIR), decks()[1].clone()], Mode::ONLINE, &mut vec![]);
    m.begin_night(&r, &mut vec![]);
    assert_eq!((m.setup().night, m.setup_seen_by(Z).night), (2, 2));
    assert_eq!(m.check(&r, Z, Cmd::Refresh), Err(Deny::NotNow));
    assert_eq!(m.check(&r, Z, Cmd::RefreshLocked { mask: 1 }), Err(Deny::NotNow));
    assert_eq!(m.check(&r, Z, Cmd::Draft { mask: 0 }), Err(Deny::NotNow));
    let mut copy = Match::load(&m.save()).unwrap();
    for game in [&mut m, &mut copy] {
        game.command(&r, P, Cmd::Refresh, &mut vec![]).unwrap();
    }
    assert_eq!(m, copy);
    assert_eq!(Match::load(&m.save()).unwrap(), m);
    for n in 0..=5 {
        let mut timed = m.clone();
        timed.players[0].shown = [Nut, Frost, Sunflower, MistBell, Pea][..n].to_vec();
        timed.players[1].shown = vec![Normal, Digger, Charger];
        for p in &mut timed.players { p.hand.clear(); }
        timed.time = [0, 0];
        timed.reserve = [0, 0];
        timed.step(&r, &Default::default(), &mut vec![]);
        assert_eq!(timed.phase, Phase::Reveal);
        assert!(timed.players.iter().all(|p| p.shown.is_empty() && p.ready));
        assert_eq!(timed.players[1].hand, [Normal, Charger]);
        let expected = if n == 5 { &[Nut, Frost, Pea][..] } else { &[Nut, Frost, Sunflower][..n.min(3)] };
        assert_eq!(timed.players[0].hand, expected);
    }
}

#[test]
fn late_nights_reach_ten_units_including_the_new_back_columns() {
    let r = Rules::default();
    let mut p = Player::new(P, Deck::fair(Pea, &FAIR), 2, false);
    for (i, (income, cap)) in [8, 7, 8, 9, 9, 10, 10, 11, 11].into_iter().zip([3, 4, 5, 6, 7, 8, 9, 10, 10]).enumerate() {
        p.light = 0;
        p.dawn_of_night(&r, i as u8 + 1);
        assert_eq!((p.light, p.cap), (income, cap));
        if !p.shown.is_empty() { p.apply(&r, Cmd::Draft { mask: 0 }).unwrap(); }
    }
    p.hand = vec![Pea, Nut, Frost, Sunflower, MelonPult, ThornPod, MistBell, PotatoMine, LanternBerry, StormIris, PrismLotus];
    p.light = 100;
    for n in 0..10 { p.apply(&r, Cmd::Play { card: 0, cell: C(7 - n / 7, 1 + n % 7) }).unwrap(); }
    assert_eq!(p.units.len(), 10);
    assert_eq!(p.apply(&r, Cmd::Play { card: 0, cell: C(1, 1) }), Err(Deny::BoardFull));
}

fn decks() -> [Deck; 2] {
    [Deck::small(Pea, &[Pea, Nut, Frost, Sunflower], 2), Deck::small(Charger, &[Charger, Normal, Buckethead, Digger], 2)]
}

struct Game {
    r: Rules,
    m: Match,
    ev: Vec<MatchEvent>,
}

impl Game {
    fn new(seed: u64, mode: Mode) -> Game {
        let (r, mut ev) = (Rules::flat(), Vec::new());
        let m = Match::new(&r, seed, decks(), mode, &mut ev);
        Game { r, m, ev }
    }
    fn cmd(&mut self, side: Side, cmd: Cmd) -> Result<(), Deny> {
        self.m.command(&self.r, side, cmd, &mut self.ev)
    }
    fn plants(&mut self, cmd: Cmd) -> Result<(), Deny> {
        self.cmd(Side::Plants, cmd)
    }
    fn me(&mut self) -> &mut Player {
        &mut self.m.players[0]
    }
    /// Puts a unit on the plants' board without paying.
    fn unit(&mut self, kind: Kind, star: u8, col: u8, row: u8) {
        let p = self.me();
        p.units.push(Fighter { id: p.next_id, kind, star, cell: Cell::new(col, row), spent: 3 * star as i32, fresh: false, bud: false, fifth: false, torn: 0, owed: false });
        p.next_id += 1;
    }
    fn go(&mut self) {
        self.m.step(&self.r, &Default::default(), &mut self.ev);
    }
    /// Both ready, then on to the next planning phase or the end.
    fn night(&mut self) {
        for side in Side::BOTH {
            let _ = self.cmd(side, Cmd::Keep { a: 0, b: 1 });
            self.cmd(side, Cmd::Ready).unwrap();
        }
        self.go();
        while !matches!(self.m.phase, Phase::Plan | Phase::Over) {
            self.go();
        }
    }
}

const C: fn(u8, u8) -> Cell = Cell::new;

#[test]
fn deep_nights_hit_the_towers_harder_every_time() {
    let r = Rules::default();
    let struck = |night: u8| {
        let mut m = Match::new(&r, 5, [Deck::small(Pea, &[Nut], 2), Deck::small(Charger, &[Normal], 2)], Mode::COMPUTER, &mut vec![]);
        m.night = night;
        let mut b = Battle::new(&r, &Setup { units: vec![Spawn::new(Nut, 4, 1, 4)], side_towers: [2, 2], ..Setup::default() });
        (b.over, b.winner) = (true, Some(Side::Plants));
        m.battle = Some(b);
        m.settle(&r, &mut vec![]);
        crate::board::TOWERS[2] - m.players[1].towers[2]
    };
    assert_eq!([1, r.deep_night - 1, r.deep_night, r.deep_night + 3].map(struck), [4, 4, 5, 8]);
}

#[test]
fn first_night_gives_four_cards_with_an_ace_later_nights_two_of_three() {
    for seed in 0..200 {
        let mut g = Game::new(seed, Mode::COMPUTER);
        for p in &g.m.players {
            assert_eq!((p.hand.len(), p.light, p.cap, p.shown.len()), (4, 8, 3, 0));
            assert!(p.hand.contains(&p.deck.ace));
        }
        g.night();
        assert_eq!((g.m.night, g.m.players[0].shown.len()), (2, 3));
        assert_eq!(g.plants(Cmd::Ready), Err(Deny::KeepFirst));
        assert_eq!(g.plants(Cmd::Keep { a: 1, b: 1 }), Err(Deny::NoSuchCard));
        g.plants(Cmd::Keep { a: 0, b: 2 }).unwrap();
        assert_eq!(g.m.players[0].hand.len(), 6);
    }
}

#[test]
fn the_ace_never_stays_away_two_nights_in_a_row() {
    let r = Rules::flat();
    for seed in 0..300 {
        let mut p = Player::new(Side::Plants, Deck::new(Pea, &[Pea, Nut, Frost, Sunflower, Chomper, Bloom, Vine, Umbrella]).unwrap(), seed, true);
        let mut away = 0;
        for night in 1..=12 {
            p.dawn_of_night(&r, night);
            let cards = if night == 1 { p.hand.clone() } else { std::mem::take(&mut p.shown) };
            away = if cards.contains(&Pea) { 0 } else { away + 1 };
            assert!(away <= 1 && p.ace_due == (away == 1), "seed {seed} night {night}");
        }
    }
    assert!(Deck::new(Pea, &[Pea, Nut, Frost, Sunflower, Chomper, Bloom, Vine, Vine]).is_none());
    assert!(Deck::new(Pea, &[Pea, Nut, Frost, Sunflower, Chomper, Bloom, Vine, Normal]).is_none());
}

#[test]
fn cards_cost_light_and_same_names_gain_stars() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.me().hand = vec![Nut, Nut, Frost, Pea, Pea];
    g.me().light = 9;
    g.plants(Cmd::Play { card: 0, cell: C(1, 2) }).unwrap();
    assert_eq!(g.plants(Cmd::Play { card: 1, cell: C(COLS + 1, 2) }), Err(Deny::BadCell));
    // Dropped anywhere it flies to its twin, who stays where he is.
    g.plants(Cmd::Play { card: 0, cell: C(5, 5) }).unwrap();
    assert_eq!((g.me().light, g.me().units[0].star, g.me().units[0].spent, g.me().units[0].cell), (3, 2, 6, C(1, 2)));
    g.plants(Cmd::Play { card: 1, cell: C(3, 3) }).unwrap();
    assert_eq!(g.plants(Cmd::Play { card: 0, cell: C(4, 3) }), Err(Deny::NoLight));
    assert_eq!((g.me().light, g.me().hand.len()), (0, 2), "a refused command changes nothing");
    g.me().light = 9;
    g.plants(Cmd::Play { card: 1, cell: C(4, 4) }).unwrap();
    assert_eq!((g.me().units.len(), g.me().units[1].star, g.me().units[1].cell), (2, 2, C(3, 3)));
    g.plants(Cmd::Play { card: 0, cell: C(4, 4) }).unwrap();
    // Two stars are no partner for a card of one star, and there is no room for a fourth.
    g.me().hand.push(Nut);
    assert_eq!(g.plants(Cmd::Play { card: 0, cell: C(5, 5) }), Err(Deny::BoardFull));
}

#[test]
fn a_card_dropped_on_somebody_else_sends_him_to_the_bench() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.unit(Frost, 4, 1, 1);
    g.unit(Pea, 2, 2, 2);
    g.unit(Nut, 1, 3, 3);
    (g.me().units[0].bud, g.me().units[0].fifth, g.me().units[0].torn) = (true, true, 7);
    g.me().hand = vec![Sunflower, Nut];
    g.me().light = 9;
    let frost = g.me().units[0];
    // The board is full (three), and changing one for another is still allowed. Even a candidate goes and keeps his seconds.
    g.plants(Cmd::Play { card: 0, cell: C(1, 1) }).unwrap();
    assert_eq!((g.me().units.len(), g.me().units[2].kind, g.me().units[2].cell, &g.me().bench), (3, Sunflower, C(1, 1), &vec![frost]));
    assert!(!g.ev.contains(&MatchEvent::Unsealed { side: Side::Plants }));
    // With a twin on the board nobody is replaced.
    g.plants(Cmd::Play { card: 0, cell: C(2, 2) }).unwrap();
    assert_eq!((g.me().units.len(), g.me().bench.len(), g.me().units[1].star), (3, 1, 2));
    let light = g.me().light;
    assert_eq!(g.plants(Cmd::Return { bench: 0, cell: C(5, 5) }), Err(Deny::BoardFull));
    assert_eq!(g.plants(Cmd::Return { bench: 1, cell: C(1, 1) }), Err(Deny::NoSuchUnit));
    assert_eq!(g.plants(Cmd::Return { bench: 0, cell: C(COLS + 1, 1) }), Err(Deny::BadCell));
    assert_eq!((g.me().bench.len(), g.me().light), (1, light), "a refused command changes nothing");
    // Back again for nothing, in exchange for the sunflower.
    assert_eq!(g.m.check(&g.r, Side::Plants, Cmd::Return { bench: 0, cell: C(1, 1) }), Ok(0));
    g.plants(Cmd::Return { bench: 0, cell: C(1, 1) }).unwrap();
    assert_eq!((g.me().units[2], g.me().bench[0].kind, g.me().bench.len()), (frost, Sunflower, 1));
    let copy = Match::load(&g.m.save()).unwrap();
    assert_eq!(copy, g.m);
    for _ in 0..3 {
        g.plants(Cmd::Undo).unwrap();
    }
    assert_eq!((g.me().units[0], g.me().bench.len(), g.me().hand.len(), g.me().light), (frost, 0, 2, 9));
}

#[test]
fn a_card_waits_on_the_bench_for_nothing_and_is_paid_when_he_comes_onto_the_board() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.unit(Nut, 4, 1, 1);
    g.unit(Pea, 1, 1, 2);
    g.me().hand = vec![Frost, Pea, Frost, Sunflower];
    // Not enough for anything: that is what the bench is for.
    g.me().light = 1;
    for _ in 0..3 {
        g.plants(Cmd::Reserve { card: 0 }).unwrap();
    }
    assert_eq!((g.me().light, g.me().hand.len(), g.me().bench.iter().all(|u| u.owed && u.spent == 0)), (1, 1, true));
    assert_eq!(g.plants(Cmd::Reserve { card: 0 }), Err(Deny::BenchFull));
    assert_eq!((g.me().hand.len(), g.me().bench.len()), (1, 3), "a refused command changes nothing");
    assert_eq!(Match::load(&g.m.save()).unwrap(), g.m);
    assert_eq!(g.plants(Cmd::Return { bench: 1, cell: C(2, 2) }), Err(Deny::NoLight));
    assert_eq!(g.me().bench.len(), 3);
    // Paid now, and it is still an upgrade.
    g.me().light = 9;
    g.plants(Cmd::Return { bench: 1, cell: C(2, 2) }).unwrap();
    assert_eq!((g.me().light, g.me().units[1].star, g.me().units[1].spent), (6, 2, 6));
    // Once paid, going and coming is free.
    g.plants(Cmd::Return { bench: 0, cell: C(3, 3) }).unwrap();
    let light = g.me().light;
    g.plants(Cmd::Recall { cell: C(3, 3) }).unwrap();
    let n = g.me().bench.len() as u8 - 1;
    g.plants(Cmd::Return { bench: n, cell: C(4, 4) }).unwrap();
    assert_eq!((light, g.me().light), (3, 3));
}

#[test]
fn hand_and_unpaid_bench_use_the_same_price_and_cannot_be_sold_twice() {
    for star in 1..=5 {
        let mut g = Game::new(3, Mode::COMPUTER);
        g.me().level = star;
        g.me().hand = vec![Pea];
        let before = g.me().clone();
        let sell = Cmd::SellHand { card: 0 };
        assert_eq!(g.m.check(&g.r, P, sell), Ok(-2 * star as i32));
        g.plants(sell).unwrap();
        let after = before.light + 2 * star as i32;
        assert_eq!(g.plants(sell), Err(Deny::NoSuchCard));
        assert_eq!(g.me().light, after);
        g.plants(Cmd::Undo).unwrap();
        assert_eq!(*g.me(), before);
        g.plants(Cmd::Reserve { card: 0 }).unwrap();
        g.plants(Cmd::SellBench { bench: 0 }).unwrap();
        assert_eq!(g.me().light, after);
    }
}

#[test]
fn selling_pays_two_per_star_and_undo_restores_retired_cards() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.unit(Nut, 3, 1, 1);
    g.unit(Pea, 5, 1, 2);
    g.me().hand = vec![Frost];
    g.me().light = 0;
    g.me().deck.bag.retain(|k| *k != Pea);
    g.plants(Cmd::Reserve { card: 0 }).unwrap();
    assert_eq!(g.plants(Cmd::Sell { cell: C(5, 5) }), Err(Deny::BadCell));
    assert_eq!(g.plants(Cmd::SellBench { bench: 1 }), Err(Deny::NoSuchUnit));
    // A card on the bench is worth the same as a card in hand.
    g.plants(Cmd::SellBench { bench: 0 }).unwrap();
    assert_eq!((g.me().light, g.me().bench.len()), (2, 0));
    g.plants(Cmd::Sell { cell: C(1, 1) }).unwrap();
    assert_eq!((g.me().light, g.me().units.len()), (8, 1));
    g.plants(Cmd::Undo).unwrap();
    assert_eq!((g.me().light, g.me().units.len()), (2, 2));
    g.plants(Cmd::Sell { cell: C(1, 2) }).unwrap();
    assert_eq!((g.me().light, g.me().deck.bag.iter().filter(|k| **k == Pea).count()), (12, 2));
    g.plants(Cmd::Undo).unwrap();
    assert!(!g.me().deck.bag.contains(&Pea));
    assert_eq!((g.me().light, g.me().units.len()), (2, 2));
}

#[test]
fn the_bench_holds_three_and_whoever_comes_back_melts_into_his_twin() {
    let mut g = Game::new(1, Mode::ONLINE);
    for (n, k) in [Nut, Frost, Pea, Sunflower].into_iter().enumerate() {
        g.unit(k, 4, 1, n as u8 + 1);
    }
    assert_eq!(g.plants(Cmd::Recall { cell: C(5, 5) }), Err(Deny::BadCell));
    for row in 1..=3 {
        g.plants(Cmd::Recall { cell: C(1, row) }).unwrap();
    }
    let kinds = |g: &mut Game| g.me().bench.iter().map(|u| u.kind).collect::<Vec<_>>();
    assert_eq!(g.plants(Cmd::Recall { cell: C(1, 4) }), Err(Deny::BenchFull), "nobody is pushed out");
    assert_eq!((kinds(&mut g), g.me().units.len()), (vec![Nut, Frost, Pea], 1));

    // A full bench: he leaves his seat before the other one takes it, so nobody is pushed out.
    g.plants(Cmd::Return { bench: 0, cell: C(1, 4) }).unwrap();
    assert_eq!(kinds(&mut g), [Frost, Pea, Sunflower]);
    // Two of four stars are a candidate, wherever he is dropped, and the enemy hears of it.
    g.unit(Pea, 4, 5, 3);
    g.plants(Cmd::Return { bench: 1, cell: C(2, 2) }).unwrap();
    let u = *g.me().units.last().unwrap();
    assert_eq!((u.kind, u.cell, u.bud, u.spent, kinds(&mut g)), (Pea, C(5, 3), true, 24, vec![Frost, Sunflower]));
    assert!(g.ev.contains(&MatchEvent::Sealed { side: Side::Plants, cell: C(5, 3) }));
}

#[test]
fn the_bench_stays_over_night_and_grows_with_the_cards() {
    let r = Rules::flat();
    let mut g = Game::new(3, Mode::COMPUTER);
    for (n, k) in [Nut, Frost, Sunflower].into_iter().enumerate() {
        g.unit(k, 1, 1, n as u8 + 1);
        g.plants(Cmd::Recall { cell: C(1, n as u8 + 1) }).unwrap();
    }
    for night in 2..12 {
        g.me().dawn_of_night(&r, night);
    }
    assert_eq!((g.me().bench.len(), g.me().bench.iter().map(|u| u.star).min()), (3, Some(3)));
}

#[test]

fn everybody_may_be_moved_as_often_as_one_likes_even_a_candidate() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.unit(Nut, 1, 1, 1);
    g.unit(Frost, 4, 2, 2);
    (g.me().units[1].bud, g.me().units[1].fifth) = (true, true);
    for _ in 0..4 {
        g.plants(Cmd::Move { from: C(1, 1), to: C(2, 2) }).unwrap();
        assert_eq!((g.me().units[0].cell, g.me().units[1].cell), (C(2, 2), C(1, 1)), "they change places");
        g.plants(Cmd::Move { from: C(2, 2), to: C(5, 5) }).unwrap();
        g.plants(Cmd::Move { from: C(1, 1), to: C(2, 2) }).unwrap();
        g.plants(Cmd::Move { from: C(5, 5), to: C(1, 1) }).unwrap();
    }
    g.plants(Cmd::Undo).unwrap();
    assert_eq!(g.me().units[0].cell, C(5, 5));
}

#[test]
fn offering_gives_light_once_a_night() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.unit(Nut, 3, 1, 1);
    g.me().hand = vec![Frost, Frost];
    g.plants(Cmd::Offer { card: 0 }).unwrap();
    assert_eq!(g.plants(Cmd::Offer { card: 0 }), Err(Deny::OfferedAlready));
    assert_eq!((g.me().light, g.me().units.len()), (8 + 1, 1));
}

#[test]
fn all_light_is_carried_over_and_only_machine_overflow_is_capped() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.me().light = 97;
    g.me().behind = 1;
    let r = g.r.clone();
    g.me().dawn_of_night(&r, 2);
    assert_eq!(g.me().light, 97 + 7 + 1);
    (g.me().light, g.me().behind, g.me().bonus) = (1, 4, 2);
    g.me().dawn_of_night(&r, 10);
    assert_eq!((g.me().light, g.me().bonus, g.me().cap), (1 + 11 + 2 + 2, 0, 10));
    g.me().light = i32::MAX - 1;
    g.me().bonus = i32::MAX;
    g.me().dawn_of_night(&r, 20);
    assert_eq!(g.me().light, i32::MAX);
    g.me().shown.clear();
    g.me().hand = vec![Pea];
    g.plants(Cmd::SellHand { card: 0 }).unwrap();
    assert_eq!(g.me().light, i32::MAX);
}

#[test]
fn offline_and_lan_settle_for_two_seconds_then_begin_the_next_night() {
    for mode in [Mode::COMPUTER, Mode::ONLINE] {
        let mut g = Game::new(7, mode);
        for side in Side::BOTH { g.cmd(side, Cmd::Ready).unwrap(); }
        for _ in 0..3000 {
            if g.m.phase == Phase::Settle { break; }
            g.go();
        }
        assert_eq!((g.m.phase, g.m.left), (Phase::Settle, 60));
        for _ in 1..60 { g.go(); }
        assert_eq!((g.m.phase, g.m.left, g.m.night), (Phase::Settle, 1, 1));
        g.go();
        assert_eq!((g.m.phase, g.m.night), (Phase::Plan, 2));
    }
}

#[test]
fn the_hand_is_cut_to_six_newest_first_and_the_ace_last() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.me().hand = vec![Nut, Frost, Nut, Frost, Nut, Sunflower, Nut, Pea];
    g.me().trim_hand(6);
    assert_eq!(g.me().hand, [Nut, Frost, Nut, Frost, Nut, Pea]);
}

#[test]
fn two_of_four_stars_make_a_candidate_that_the_enemy_sees_at_once() {
    let mut g = Game::new(1, Mode::ONLINE);
    g.unit(Pea, 4, 5, 3);
    g.unit(Pea, 3, 2, 2);
    g.unit(Frost, 4, 4, 3);
    g.unit(Frost, 3, 4, 4);
    g.me().hand = vec![Pea, Frost];
    (g.me().light, g.me().level) = (9, 3);
    g.m.time[1] = 10;
    g.cmd(Side::Zombies, Cmd::Ready).unwrap();
    // Three and three are four, four and four are a candidate, on the cell of the one who was there first.
    g.plants(Cmd::Play { card: 0, cell: C(1, 1) }).unwrap();
    assert!(g.ev.contains(&MatchEvent::Sealed { side: Side::Plants, cell: C(5, 3) }) && g.ev.contains(&MatchEvent::CalledBack { side: Side::Zombies }));
    assert_eq!((g.m.time[1], g.m.players[1].ready), (10, false));
    assert_eq!(g.plants(Cmd::Undo), Err(Deny::NothingToUndo));
    g.plants(Cmd::Move { from: C(5, 3), to: C(5, 4) }).unwrap();
    // A second candidate at the same time is allowed.
    g.plants(Cmd::Play { card: 0, cell: C(1, 1) }).unwrap();
    assert_eq!(g.me().units.iter().map(|u| (u.kind, u.star, u.cell, u.bud, u.fifth)).collect::<Vec<_>>(), [(Pea, 4, C(5, 4), true, true), (Frost, 4, C(4, 3), true, true)]);
    let s = g.m.setup();
    assert_eq!(s.units[0].bud, Some(0));
    // Four stars: 360 x 3.1, sealed x 1.5.
    assert_eq!(Battle::new(&g.r, &s).units[0].max_hp, 16_740);
}

#[test]
fn melting_goes_on_and_on_and_the_first_one_stays_where_he_is() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.unit(Nut, 3, 2, 6);
    g.unit(Nut, 2, 1, 2);
    g.me().hand = vec![Nut];
    (g.me().light, g.me().level) = (9, 2);
    g.plants(Cmd::Play { card: 0, cell: C(4, 4) }).unwrap();
    let u = g.me().units[0];
    assert_eq!((g.me().units.len(), u.id, u.star, u.cell, u.bud, u.spent), (1, 0, 4, C(2, 6), false, 9 + 6 + 3));
    g.plants(Cmd::Undo).unwrap();
    assert_eq!((g.me().units.len(), g.me().hand.len(), g.me().light), (2, 1, 9));
}

#[test]
fn small_ones_grow_with_the_cards_and_melt_at_dawn() {
    let mut g = Game::new(1, Mode::COMPUTER);
    let r = g.r.clone();
    g.unit(Nut, 1, 3, 1);
    g.unit(Nut, 2, 1, 1);
    g.unit(Frost, 1, 2, 2);
    g.me().dawn_of_night(&r, r.card_nights[0] - 1);
    assert_eq!((g.me().level, g.me().units.len()), (1, 3));
    g.me().dawn_of_night(&r, r.card_nights[0]);
    assert_eq!((g.me().level, g.me().units.iter().map(|u| (u.id, u.star, u.cell)).collect::<Vec<_>>()), (2, vec![(0, 3, C(3, 1)), (2, 2, C(2, 2))]));
    g.me().dawn_of_night(&r, r.card_nights[1]);
    assert_eq!((g.me().level, g.me().units.iter().map(|u| u.star).collect::<Vec<_>>()), (3, vec![3, 3]));
}

#[test]
fn a_kind_with_five_stars_brings_no_more_cards() {
    for seed in 0..50 {
        let mut g = Game::new(seed, Mode::COMPUTER);
        let r = g.r.clone();
        g.unit(Pea, 5, 5, 3);
        for night in 2..30 {
            g.me().dawn_of_night(&r, night);
            assert!(!g.me().shown.contains(&Pea) && !g.me().bag.contains(&Pea) && g.me().shown.len() == 3);
        }
    }
}

#[test]
fn sealing_can_be_undone_against_the_computer_and_later_steps_always() {
    for (mode, free) in [(Mode::COMPUTER, true), (Mode::ONLINE, false)] {
        let mut g = Game::new(1, mode);
        g.unit(Pea, 4, 5, 3);
        g.unit(Pea, 3, 2, 2);
        g.unit(Nut, 1, 1, 3);
        g.me().hand = vec![Pea];
        g.me().level = 3;
        g.plants(Cmd::Play { card: 0, cell: C(5, 3) }).unwrap();
        g.plants(Cmd::Move { from: C(1, 3), to: C(1, 2) }).unwrap();
        g.plants(Cmd::Undo).unwrap();
        assert_eq!((g.me().units[1].cell, g.me().units[0].bud), (C(1, 3), true));
        assert_eq!(g.plants(Cmd::Undo), if free { Ok(()) } else { Err(Deny::NothingToUndo) });
        assert_eq!((g.me().units[0].bud, g.me().hand.len()), (!free, free as usize));
        assert_eq!(g.ev.contains(&MatchEvent::Unsealed { side: Side::Plants }), free);
    }
}

#[test]
fn a_bud_is_healed_and_keeps_its_trait() {
    let r = Rules::flat();
    let bud = |k, c, w| Spawn { bud: Some(0), ..Spawn::new(k, 4, c, w) };
    let mut b = Battle::new(&r, &Setup { units: vec![bud(Nut, 3, 3), Spawn::new(Sunflower, 1, 4, 3), Spawn::new(Normal, 1, 1, 2)], side_towers: [2, 2], ..Setup::default() });
    // Light away from everyone, so nothing but the trait can stop the walker.
    (b.lights[0].pos, b.aims[0]) = (Default::default(), Default::default());
    b.units[0].hp -= 1000;
    let (hurt, mut ev) = (b.units[0].hp, Vec::new());
    (0..12).for_each(|_| b.step(&r, &Default::default(), &mut ev));
    assert_eq!(b.units[0].hp, hurt + 340);
    (0..80).for_each(|_| b.step(&r, &Default::default(), &mut ev));
    assert!(ev.iter().any(|e| matches!(e, Event::Intercepted { by: 0, .. })));
}

#[test]
fn a_candidate_goes_on_the_next_night_from_the_seconds_it_has_held() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.unit(Pea, 4, 5, 3);
    g.me().units[0].bud = true;
    g.me().units[0].fifth = true;
    g.night();
    assert_eq!((g.me().units[0].star, g.me().units[0].bud, g.me().units[0].fifth), (5, false, false));

    let mut g = Game::new(1, Mode::COMPUTER);
    g.unit(Pea, 4, 5, 3);
    g.me().units[0].bud = true;
    g.me().units[0].fifth = true;
    let r = g.r.clone();
    let light = g.m.players[1].light + r.night_light[1];
    let mut b = Battle::new(&r, &g.m.setup());
    // Five seconds and a bit, then he fell.
    b.units[0].bud_left -= 160;
    b.units[0].life = crate::battle::Life::Dead;
    b.over = true;
    (g.m.phase, g.m.battle) = (Phase::Fight, Some(b));
    let mut ev = Vec::new();
    g.m.settle(&r, &mut ev);
    assert!(ev.contains(&MatchEvent::BudTorn { side: Side::Plants, id: 0 }));
    while g.m.phase != Phase::Plan {
        g.go();
    }
    // Nobody is paid for it, and he goes on by himself: no card, no light.
    assert_eq!(g.m.players[1].light, light);
    let u = g.me().units[0];
    assert_eq!((u.star, u.bud, u.fifth, u.torn), (4, true, true, 5));
    let mut b = Battle::new(&r, &g.m.setup());
    assert_eq!((b.units[0].max_hp, b.units[0].bud_left), (16_740, 420 - 150));
    // The other nine seconds in the second night, and falling after that does no harm.
    (b.units[0].bud_left, b.units[0].bud_safe, b.units[0].life, b.over) = (0, true, crate::battle::Life::Dead, true);
    (g.m.phase, g.m.battle) = (Phase::Fight, Some(b));
    g.m.settle(&r, &mut ev);
    assert!(ev.contains(&MatchEvent::BudSafe { side: Side::Plants, id: 0 }));
    while g.m.phase != Phase::Plan {
        g.go();
    }
    assert_eq!((g.me().units[0].star, g.me().units[0].bud, g.me().units[0].fifth), (5, false, false));
}

#[test]
fn a_sealed_unit_fights_blooms_if_it_lives_and_strikes_the_tower() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.unit(Pea, 4, 5, crate::board::MIDDLE);
    (g.me().units[0].bud, g.me().units[0].fifth) = (true, true);
    g.m.players[1].units.push(Fighter { id: 0, kind: Normal, star: 1, cell: C(5, crate::board::MIDDLE), spent: 2, fresh: false, bud: false, fifth: false, torn: 0, owed: false });
    g.night();
    let shots = g.ev.iter().filter(|e| matches!(e, MatchEvent::Fight(Event::ShotFired { .. }))).count();
    assert!(shots > 2 && g.ev.contains(&MatchEvent::BudSafe { side: Side::Plants, id: 0 }) && g.ev.contains(&MatchEvent::Bloomed { side: Side::Plants, id: 0 }));
    assert_eq!((g.me().units[0].star, g.m.players[1].towers[2]), (5, crate::board::TOWERS[2] - 4));
}

#[test]
fn a_broken_side_tower_gives_two_crystals_worth_a_star_each() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.unit(Nut, 1, 1, 1);
    g.me().towers = [1, 8, 20];
    let r = g.r.clone();
    let mut b = Battle::new(&r, &Setup { units: vec![Spawn::new(Nut, 1, 1, 1), Spawn::new(Normal, 3, 1, 1)], side_towers: [2, 2], ..Setup::default() });
    (b.over, b.winner, b.units[0].life) = (true, Some(Side::Zombies), crate::battle::Life::Dead);
    g.m.battle = Some(b);
    let mut ev = Vec::new();
    g.m.settle(&r, &mut ev);
    // Two of the three points are lost: damage does not spill over.
    assert_eq!((g.me().towers, g.me().crystals, g.m.scores[0], g.me().behind), ([0, 8, 20], 2, -1, 1));
    assert!(ev.contains(&MatchEvent::TowerBroken { side: Side::Plants, tower: Tower::Upper }));
    assert_eq!(g.m.setup().side_towers, [1, 2]);
    g.m.phase = Phase::Plan;
    let light = g.me().light;
    g.plants(Cmd::PlayCrystal { cell: C(1, 1) }).unwrap();
    assert_eq!((g.me().units[0].star, g.me().crystals, g.me().light), (2, 1, light));
    g.plants(Cmd::PlayCrystal { cell: C(1, 1) }).unwrap();
    assert_eq!((g.me().units[0].star, g.me().crystals), (3, 0));
    assert_eq!(g.plants(Cmd::PlayCrystal { cell: C(1, 1) }), Err(Deny::NoCrystal));
}

#[test]
fn the_end_goes_by_main_towers_then_side_towers_then_the_latest_uneven_night() {
    let end = |night: u8, towers: [[i32; 3]; 2], scores: &[i32]| {
        let mut g = Game::new(1, Mode::COMPUTER);
        (g.m.night, g.m.phase, g.m.scores) = (night, Phase::Settle, scores.to_vec());
        (g.m.players[0].towers, g.m.players[1].towers) = (towers[0], towers[1]);
        g.m.after_night(&g.r, &mut g.ev);
        (g.m.phase, g.m.winner)
    };
    let (p, z) = (Some(Side::Plants), Some(Side::Zombies));
    assert_eq!(end(5, [[8, 8, 20], [0, 0, 0]], &[1]), (Phase::Over, p));
    assert_eq!(end(5, [[8, 8, 0], [0, 0, 1]], &[1]), (Phase::Over, z));
    assert_eq!(end(5, [[8, 8, 0], [8, 8, 0]], &[2, -1]), (Phase::Over, z));
    assert_eq!(end(5, [[8, 8, 0], [8, 8, 0]], &[2, 0]), (Phase::Over, None));
    assert_eq!(end(5, [[8, 8, 9], [0, 0, 1]], &[1]).0, Phase::Plan);
    assert_eq!(end(12, [[0, 0, 9], [8, 8, 8]], &[1]), (Phase::Over, p));
    assert_eq!(end(12, [[0, 5, 9], [0, 6, 9]], &[1]), (Phase::Over, z));
    assert_eq!(end(12, [[0, 6, 9], [6, 0, 9]], &[-1, 3, 0]), (Phase::Over, p));
    assert_eq!(end(12, [[0, 6, 9], [6, 0, 9]], &[0, 0]), (Phase::Over, None));
}

#[test]
fn one_deadline_per_round_no_reserve_or_ready_time_bank() {
    let mut g = Game::new(1, Mode::ONLINE);
    assert_eq!((g.m.time, g.m.reserve), ([30 * TPS; 2], [0; 2]));
    g.cmd(Side::Zombies, Cmd::Ready).unwrap();
    for _ in 1..30 * TPS { g.go(); }
    assert_eq!((g.m.phase, g.m.time), (Phase::Plan, [1; 2]));
    g.cmd(Side::Zombies, Cmd::NotReady).unwrap();
    g.go();
    assert_eq!((g.m.phase, g.m.time), (Phase::Reveal, [0; 2]));
    let mut solo = Game::new(1, Mode::COMPUTER);
    for _ in 0..180 * TPS { solo.go(); }
    assert_eq!(solo.m.phase, Phase::Plan);
    for side in Side::BOTH { solo.cmd(side, Cmd::Ready).unwrap(); }
    solo.go();
    assert_eq!(solo.m.phase, Phase::Reveal);
}

#[test]
fn signing_round_deadline_uses_real_offers_and_honours_checkboxes() {
    let mut r = crate::tactics::Config::factory().rules().unwrap();
    let mut m = Match::new(&r, 89, Deck::garden(Pea, Charger), Mode::ONLINE, &mut vec![]);
    m.begin_night(&r, &mut vec![]);
    assert_eq!(m.time, [40 * TPS; 2]);
    let first = m.players[1].pact_offers[0];
    m.command(&r, P, Cmd::Pact { index: 1 }, &mut vec![]).unwrap();
    m.command(&r, P, Cmd::RefreshLocked { mask: 0b10010 }, &mut vec![]).unwrap();
    assert_eq!(m.players[0].marked, Some(0b10010));
    // Leave space for both picks; normal end-of-planning hand trimming still applies.
    m.players[0].hand.clear();
    let mut expected = m.players[0].hand.clone();
    expected.extend([m.players[0].shown[1], m.players[0].shown[4]]);
    let enemy = m.players[1].hand.clone();
    m.command(&r, Z, Cmd::MarkDraft { mask: 0 }, &mut vec![]).unwrap();
    let mut restored = Match::load(&m.save()).unwrap();
    assert_eq!(restored, m);
    assert_eq!(restored.command(&r, Z, Cmd::MarkDraft { mask: 0b1111 }, &mut vec![]), Err(Deny::NoSuchCard));
    assert_eq!(restored, m);
    for _ in 1..40 * TPS { restored.step(&r, &Default::default(), &mut vec![]); }
    assert_eq!(restored.phase, Phase::Plan);
    restored.step(&r, &Default::default(), &mut vec![]);
    assert_eq!(restored.phase, Phase::Reveal);
    assert_eq!(restored.players[0].hand, expected);
    assert_eq!(restored.players[1].hand, enemy);
    assert_eq!(restored.players[1].pacts, [first]);
    assert!(restored.players.iter().all(|p| p.marked.is_none()));
    r.tactics.pacts.clear();
    m.night = 4;
    m.begin_night(&r, &mut vec![]);
    assert_eq!(m.time, [30 * TPS; 2]);
}

impl Game {
    fn toy(&mut self, t: Toy) -> Result<(), Deny> {
        self.m.toy(&self.r, t, &mut self.ev)
    }
    /// On to the first step of the fight.
    fn into_fight(&mut self) {
        for side in Side::BOTH {
            let _ = self.cmd(side, Cmd::Keep { a: 0, b: 1 });
            self.cmd(side, Cmd::Ready).unwrap();
        }
        while self.m.phase != Phase::Fight {
            self.go();
        }
        self.go();
    }
    fn on_field(&self, side: Side) -> usize {
        self.m.battle.as_ref().unwrap().units.iter().filter(|u| u.side == side && u.alive()).count()
    }
}

const P: Side = Side::Plants;
const Z: Side = Side::Zombies;

#[test]
fn toys_in_planning_ignore_light_limits_and_the_single_ace() {
    let mut g = Game::new(1, Mode::COMPUTER);
    for row in 1..=5 {
        g.toy(Toy::Put { side: P, kind: Pea, star: 5, cell: C(4, row) }).unwrap();
    }
    assert_eq!((g.me().units.len(), g.me().light, g.m.toyed), (5, 8, true));
    assert_eq!(g.toy(Toy::Put { side: P, kind: Pea, star: 1, cell: C(4, 1) }), Err(Deny::BadCell));
    assert_eq!(g.toy(Toy::Put { side: P, kind: Normal, star: 1, cell: C(1, 1) }), Err(Deny::BadCell));
    assert_eq!(g.toy(Toy::Put { side: P, kind: Pea, star: 6, cell: C(1, 1) }), Err(Deny::BadStar));
    g.toy(Toy::SetStar { side: P, id: 2, star: 3 }).unwrap();
    g.toy(Toy::Take { side: P, id: 0 }).unwrap();
    assert_eq!(g.me().units.iter().map(|u| (u.id, u.star)).collect::<Vec<_>>(), [(1, 5), (2, 3), (3, 5), (4, 5)]);
    assert_eq!(g.toy(Toy::Take { side: P, id: 0 }), Err(Deny::NoSuchUnit));
    g.toy(Toy::Clear { side: P }).unwrap();
    assert!(g.me().units.is_empty() && !Game::new(1, Mode::COMPUTER).m.toyed);
}

#[test]
fn a_marked_match_shows_both_layouts_while_planning_and_an_honest_one_does_not() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.m.players[1].hand = vec![Normal];
    g.cmd(Z, Cmd::Play { card: 0, cell: C(2, 2) }).unwrap();
    assert!(g.m.seen[1].is_empty());
    g.toy(Toy::Switch { cheat: Cheat::Light, side: P, on: false }).unwrap();
    assert_eq!(g.m.seen[1], g.m.players[1].units);
    g.toy(Toy::Put { side: Z, kind: Digger, star: 2, cell: C(1, 7) }).unwrap();
    g.cmd(Z, Cmd::Move { from: C(2, 2), to: C(3, 3) }).unwrap();
    assert_eq!((g.m.seen[1].len(), g.m.seen[1][0].cell), (2, C(3, 3)));
    assert_eq!(g.m.setup_seen_by(P).units.len(), 2);
}

#[test]
fn a_candidate_is_safe_once_all_its_seconds_together_make_fourteen() {
    let mut r = Rules::flat();
    r.set("bud=14,10,6").unwrap();
    let held = |torn: u8, foe: Spawn| {
        let bud = Spawn { bud: Some(torn), ..Spawn::new(Nut, 4, 1, 3) };
        let mut b = Battle::new(&r, &Setup { units: vec![bud, foe], side_towers: [2, 2], ..Setup::default() });
        // The same toughness however long it has held already.
        assert_eq!(b.units[0].max_hp, 1200 * 10 * 31 / 10 * 3 / 2);
        let mut at = None;
        while !b.over {
            let mut ev = Vec::new();
            b.step(&r, &Default::default(), &mut ev);
            if ev.contains(&Event::BudHeld { unit: 0 }) {
                at = Some(b.tick);
            }
        }
        (at, b.units[0].bud_safe, b.units[0].alive())
    };
    let wall = Spawn::new(Buckethead, 5, 1, 3);
    assert_eq!([0, 1, 5, 13].map(|t| held(t, wall).0), [Some(420), Some(390), Some(270), Some(30)]);
    // It fell later on, and is safe all the same.
    let (_, safe, alive) = held(10, Spawn::new(Newspaper, 5, 1, 3));
    assert!(safe && !alive);
}

#[test]
fn a_candidate_who_falls_every_night_still_gets_there_in_the_end() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.unit(Pea, 4, 5, 3);
    (g.me().units[0].bud, g.me().units[0].fifth) = (true, true);
    for row in [2, 3, 4] {
        g.toy(Toy::Put { side: Z, kind: Newspaper, star: 5, cell: C(1, row) }).unwrap();
    }
    let mut held = vec![0];
    while g.me().units[0].star == 4 {
        g.night();
        let u = g.me().units[0];
        assert!(u.star == 5 || u.bud && u.fifth && u.torn > held[held.len() - 1], "{held:?} {u:?}");
        held.push(u.torn);
    }
    assert!(held.len() > 2 && g.me().hand.len() >= 4 && g.m.scores.iter().all(|s| *s < 0), "{held:?}");
}

#[test]
fn a_bud_that_lasted_blooms_although_its_side_was_wiped_out() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.r.set("bud=2,2,2").unwrap();
    g.unit(Pea, 4, 5, 3);
    (g.me().units[0].bud, g.me().units[0].fifth) = (true, true);
    g.toy(Toy::Put { side: Z, kind: Newspaper, star: 5, cell: C(1, 3) }).unwrap();
    g.night();
    assert!(g.m.scores[0] < 0 && g.me().units[0].star == 5);
}

#[test]
fn guests_join_a_fight_for_one_night_and_keep_the_numbers_of_the_others() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.toy(Toy::Put { side: P, kind: Nut, star: 3, cell: C(1, 3) }).unwrap();
    g.toy(Toy::Put { side: Z, kind: Buckethead, star: 3, cell: C(1, 3) }).unwrap();
    g.into_fight();
    let who = |g: &Game| g.m.battle.as_ref().unwrap().units.iter().map(|u| (u.side, u.who)).collect::<Vec<_>>();
    let before = who(&g);
    assert_eq!(before, [(P, Some(0)), (Z, Some(0))]);
    g.toy(Toy::Put { side: P, kind: Pea, star: 5, cell: C(4, 3) }).unwrap();
    assert_eq!(who(&g), [(P, Some(0)), (Z, Some(0)), (P, None)]);
    assert!(g.ev.contains(&MatchEvent::Fight(Event::Joined { unit: 2, at: C(4, 3).center(P) })));
    assert_eq!(g.toy(Toy::Put { side: P, kind: Pea, star: 1, cell: C(4, 3) }), Err(Deny::BadCell));
    (0..60).for_each(|_| g.go());
    assert!(g.m.battle.as_ref().unwrap().units[2].dealt > 0);
    g.toy(Toy::TakeUnit { unit: 2 }).unwrap();
    assert_eq!((g.on_field(P), g.toy(Toy::TakeUnit { unit: 2 })), (1, Err(Deny::NoSuchUnit)));
    while g.m.phase != Phase::Plan {
        g.go();
    }
    assert_eq!(g.me().units.len(), 1);
}

#[test]
fn five_stars_in_the_middle_of_a_fight_may_begin_their_ultimate_at_once() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.toy(Toy::Put { side: P, kind: Pea, star: 1, cell: C(5, 3) }).unwrap();
    g.toy(Toy::Put { side: Z, kind: Buckethead, star: 5, cell: C(5, 3) }).unwrap();
    g.into_fight();
    g.m.battle.as_mut().unwrap().units[0].hp /= 2;
    g.toy(Toy::SetStarUnit { unit: 0, star: 5 }).unwrap();
    let u = &g.m.battle.as_ref().unwrap().units[0];
    assert_eq!((u.max_hp, u.hp, u.atk), (3600 * 6, 3600 * 3, 930 * 5));
    let press = Input { ult: Some(0), ..Input::default() };
    (0..15).for_each(|_| g.m.step(&g.r, &[press, Input::default()], &mut g.ev));
    assert!(g.m.battle.as_ref().unwrap().units[0].in_ult);
}

#[test]
fn a_horde_waits_for_the_fight_spreads_over_the_rows_and_is_gone_next_night() {
    let mut g = Game::new(1, Mode::COMPUTER);
    g.toy(Toy::Put { side: P, kind: Nut, star: 5, cell: C(1, 3) }).unwrap();
    g.toy(Toy::Horde { side: Z, kind: Normal, star: 1, count: 40 }).unwrap();
    assert_eq!(g.toy(Toy::Horde { side: Z, kind: Normal, star: 1, count: 21 }), Err(Deny::BoardFull));
    g.into_fight();
    let rows: Vec<usize> = (1..=crate::board::ROWS).map(|r| g.m.battle.as_ref().unwrap().units.iter().filter(|u| u.side == Z && u.lane == r).count()).collect();
    assert_eq!(rows, [6, 6, 6, 6, 6, 5, 5]);
    g.toy(Toy::Horde { side: Z, kind: Normal, star: 1, count: 20 }).unwrap();
    assert_eq!((g.on_field(Z), g.toy(Toy::Horde { side: Z, kind: Normal, star: 1, count: 1 })), (60, Err(Deny::BoardFull)));
    // A wider board means the horde has farther to walk. Stop on the first hit,
    // before the crowd can overrun the lone defender.
    let hit = |g: &Game| g.m.battle.as_ref().unwrap().units.iter().any(|u| u.side == Z && u.dealt > 0);
    for _ in 0..30 * TPS {
        if hit(&g) || g.m.phase != Phase::Fight { break; }
        g.go();
    }
    assert!(hit(&g), "they arrive and fight");
    g.toy(Toy::Clear { side: Z }).unwrap();
    g.go();
    assert_eq!(g.m.battle.as_ref().unwrap().winner, Some(P));
    while g.m.phase != Phase::Plan {
        g.go();
    }
    assert!(g.m.players[1].units.is_empty() && g.m.hordes.is_empty());
}

#[test]
fn switches_give_free_light_instant_bloom_safety_and_endless_skills() {
    let mut g = Game::new(1, Mode::COMPUTER);
    let on = |cheat| Toy::Switch { cheat, side: P, on: true };
    for c in [Cheat::Light, Cheat::Bloom, Cheat::Safe, Cheat::Ready] {
        g.toy(on(c)).unwrap();
    }
    g.unit(Pea, 4, 5, 3);
    g.unit(Pea, 3, 1, 1);
    g.me().hand = vec![Pea];
    (g.me().light, g.me().level) = (0, 3);
    g.plants(Cmd::Play { card: 0, cell: C(5, 3) }).unwrap();
    assert_eq!((g.me().units[0].star, g.me().units[0].bud, g.me().light), (5, false, 0));
    g.toy(Toy::Put { side: Z, kind: Buckethead, star: 5, cell: C(1, 3) }).unwrap();
    // Nobody may die here, or the fight is over before the second ultimate.
    g.toy(Toy::Switch { cheat: Cheat::Safe, side: Z, on: true }).unwrap();
    g.into_fight();
    let mut starts = 0;
    for _ in 0..700 {
        g.ev.clear();
        let press = Input { ult: Some(0), ..Input::default() };
        g.m.step(&g.r, &[press, Input::default()], &mut g.ev);
        starts += g.ev.iter().filter(|e| matches!(e, MatchEvent::Fight(Event::UltStart { unit: 0, .. }))).count();
        if g.m.phase != Phase::Fight {
            break;
        }
    }
    let u = &g.m.battle.as_ref().unwrap().units[0];
    // 700 steps hold three ultimates of 174 steps and part of a fourth.
    assert!((3..=4).contains(&starts) && u.hp == u.max_hp, "{starts}");
    // Switched off again, damage counts at once.
    g.toy(Toy::Switch { cheat: Cheat::Safe, side: Z, on: false }).unwrap();
    (0..60).for_each(|_| g.go());
    let z = &g.m.battle.as_ref().unwrap().units[1];
    assert!(z.hp + z.armor < z.max_hp + z.max_armor);
}

#[test]
fn the_ready_switch_also_skips_the_first_countdown_whenever_it_is_thrown() {
    let ready = |g: &Game, unit: u16| g.ev.iter().any(|e| matches!(e, MatchEvent::Fight(Event::UltReady { unit: n, .. }) if *n == unit));
    let start = |early: bool| {
        let mut g = Game::new(1, Mode::COMPUTER);
        if early {
            g.toy(Toy::Switch { cheat: Cheat::Ready, side: P, on: true }).unwrap();
        }
        g.toy(Toy::Put { side: P, kind: Pea, star: 5, cell: C(5, 3) }).unwrap();
        g.toy(Toy::Put { side: Z, kind: Buckethead, star: 5, cell: C(5, 3) }).unwrap();
        g.into_fight();
        g
    };
    // On before the fight: ready in its first step.
    assert!(ready(&start(true), 0));
    // Thrown in the middle, and for a guest who comes later.
    let mut g = start(false);
    (0..30).for_each(|_| g.go());
    assert!(!ready(&g, 0));
    g.toy(Toy::Switch { cheat: Cheat::Ready, side: P, on: true }).unwrap();
    g.go();
    assert!(ready(&g, 0));
    g.toy(Toy::Put { side: P, kind: Pea, star: 5, cell: C(5, 5) }).unwrap();
    g.go();
    assert!(ready(&g, 2));
}

#[test]
fn toyed_matches_replay_exactly_and_survive_saving() {
    let run = |seed: u64, reload: bool| {
        let mut g = Game::new(seed, Mode::COMPUTER);
        let mut rng = Rng::new(seed);
        for t in 0..2500 {
            if rng.below(12) == 0 {
                let side = Side::BOTH[rng.below(2)];
                let kind = [[Pea, Nut, Frost, Sunflower], [Normal, Charger, Digger, Buckethead]][side.i()][rng.below(4)];
                let (star, cell, unit) = (rng.below(5) as u8 + 1, random_cell(&mut rng), rng.below(30) as u16);
                let toy = match rng.below(8) {
                    0 | 1 => Toy::Put { side, kind, star, cell },
                    2 => Toy::Take { side, id: unit as u32 },
                    3 => Toy::SetStarUnit { unit, star },
                    4 => Toy::TakeUnit { unit },
                    5 => Toy::Horde { side, kind, star, count: unit },
                    6 => Toy::Clear { side },
                    _ => Toy::Switch { cheat: [Cheat::Light, Cheat::Ready, Cheat::Safe, Cheat::Bloom][rng.below(4)], side, on: rng.chance(50) },
                };
                let before = g.m.clone();
                if g.toy(toy).is_err() {
                    assert!(before == g.m, "a refused toy changes nothing: {toy:?}");
                }
            }
            if g.m.phase == Phase::Plan {
                for side in Side::BOTH {
                    let _ = g.cmd(side, Cmd::Keep { a: 0, b: 1 });
                    let _ = g.cmd(side, Cmd::Ready);
                }
            }
            if reload && t % 97 == 0 {
                g.m = Match::load(&g.m.save()).unwrap();
            }
            g.go();
        }
        g.m.hash()
    };
    for seed in 0..25 {
        assert_eq!(run(seed, false), run(seed, true), "seed {seed}");
    }
}

fn random_cell(rng: &mut Rng) -> Cell {
    C(rng.below(COLS as usize) as u8 + 1, rng.below(ROWS as usize) as u8 + 1)
}

/// Tries random commands, legal or not.
fn fumble(g: &mut Game, side: Side, rng: &mut Rng) {
    for _ in 0..12 {
        let (a, b, n) = (random_cell(rng), random_cell(rng), rng.below(7) as u8);
        let cmd = match rng.below(10) {
            0 => Cmd::Move { from: a, to: b },
            1 => Cmd::Offer { card: n },
            2 if n % 2 == 0 => Cmd::Recall { cell: a },
            2 => Cmd::Return { bench: n % 3, cell: a },
            3 => Cmd::Undo,
            4 => Cmd::PlayCrystal { cell: a },
            _ => Cmd::Play { card: n, cell: a },
        };
        let before = g.m.players[side.i()].clone();
        let foreseen = g.m.check(&g.r, side, cmd);
        let done = g.cmd(side, cmd);
        let p = &g.m.players[side.i()];
        match done {
            Ok(()) => assert_eq!(foreseen, Ok(before.light - p.light)),
            Err(e) => assert!(foreseen == Err(e) && before == *p),
        }
        assert!(p.light >= 0 && p.units.len() <= p.cap as usize);
        assert!(p.units.iter().enumerate().all(|(i, u)| p.units[..i].iter().all(|v| v.cell != u.cell)));
        let open = |u: &Fighter| u.star < 5 && !u.bud;
        assert!(p.units.iter().enumerate().all(|(i, u)| p.units[..i].iter().all(|v| (v.kind, v.star) != (u.kind, u.star) || !open(u) || !open(v))), "twins melt at once");
    }
}

#[test]
fn random_matches_end_replay_exactly_and_survive_saving() {
    let run = |seed: u64, zombies_first: bool, reload: bool| {
        let mut g = Game::new(seed, Mode::COMPUTER);
        let mut rng = [Rng::new(seed + 1), Rng::new(seed + 2)];
        while g.m.phase != Phase::Over {
            let order = if zombies_first { [Side::Zombies, Side::Plants] } else { Side::BOTH };
            for side in order {
                let _ = g.cmd(side, Cmd::Keep { a: 0, b: 2 });
                fumble(&mut g, side, &mut rng[side.i()]);
            }
            if reload {
                g.m = Match::load(&g.m.save()).unwrap();
            }
            g.night();
        }
        assert!(g.m.night <= 12 && g.m.scores.len() == g.m.night as usize);
        g.m.hash()
    };
    for seed in 0..60 {
        let h = run(seed, false, false);
        assert_eq!(h, run(seed, false, true));
        // The order in which the sides plan does not matter.
        assert_eq!(h, run(seed, true, false));
    }
}
