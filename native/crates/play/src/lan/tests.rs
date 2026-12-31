//! Real TCP, ephemeral loopback only. Drive the clock explicitly, without a window.
use super::*;
use sim::{Cell, V2, codec::Codec, game::Deny};
use std::{io::Write, time::Instant};

struct Seat {
    lan: Lan,
    s: Session,
    events: Vec<MatchEvent>,
    denied: Vec<Refused>,
}

impl Seat {
    fn new(me: Side) -> Self {
        let mut s = Session::new(37, me, true, &mut vec![]);
        s.paused = true;
        s.speed = 2.5;
        Self { lan: Lan::default(), s, events: vec![], denied: vec![] }
    }

    fn listen(&mut self) -> String {
        self.lan.host(SocketAddrV4::new(Ipv4Addr::LOCALHOST, 0)).unwrap();
        let LanStatus::Hosting(addr) = self.lan.status() else { panic!() };
        assert!(addr.starts_with("127.0.0.1:"));
        addr.clone()
    }

    fn request(&mut self, request: LanRequest) {
        self.lan.request(&request, &mut self.s);
    }
    fn pump(&mut self, dt: f32) {
        self.lan.advance(&mut self.s, dt, &mut self.events, &mut self.denied);
    }
    fn plan(&mut self, cmd: Cmd) {
        assert!(self.lan.queue(Order::Plan(cmd)));
        assert!(self.lan.plan_pending());
    }
    fn healthy(&self) {
        assert!(!matches!(self.lan.status(), LanStatus::Error(_)), "{:?}", self.lan.status());
    }
}

fn until(mut ready: impl FnMut() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(5);
    while !ready() {
        assert!(Instant::now() < deadline, "loopback test timed out");
        thread::yield_now();
    }
}

fn connect(host: &mut Seat, guest: &mut Seat) {
    let addr = host.listen();
    guest.request(LanRequest::Join(addr));
    until(|| {
        host.pump(0.);
        guest.pump(0.);
        host.healthy();
        guest.healthy();
        host.lan.status() == &LanStatus::Playing && guest.lan.status() == &LanStatus::Playing
    });
    assert_eq!(host.s.game, guest.s.game);
    assert_eq!(host.s.me, Side::Plants);
    assert_eq!(guest.s.me, Side::Zombies);
    for client in [host, guest] {
        assert_eq!(client.s.game.mode, Mode::ONLINE);
        assert_eq!((client.s.ticks, client.s.game.night), (0, 1));
        assert!(!client.lan.plan_pending());
        for p in &client.s.game.players {
            assert!(p.deck.uniform && !p.ready && p.shown.is_empty());
            assert_eq!((p.light, p.hand.len(), p.units.len()), (8, 5, 0));
        }
        assert!(client.s.computer.iter().all(Option::is_none));
        assert!(!client.s.paused);
        assert!(!client.lan.queue(Order::Restart(Side::Plants)));
        assert!(!client.lan.queue(Order::Pause(true)));
        assert!(!client.lan.queue(Order::SwitchSide));
        assert!(!client.lan.queue(Order::StepOnce));
        assert!(!client.lan.queue(Order::Rewind));
        assert!(!client.lan.queue(Order::Speed(3.0)));
    }
}

// Let TCP fragment or combine packets as it likes. Never wait for wall-clock
// game time; wait only for the real network to deliver this tick and its reply.
fn step(host: &mut Seat, guest: &mut Seat) {
    let tick = host.s.ticks + 1;
    host.pump(STEP);
    until(|| {
        guest.pump(0.075);
        host.pump(0.);
        host.healthy();
        guest.healthy();
        matches!(&host.lan.state, Some(State::Playing(peer)) if peer.ack == tick)
    });
    assert_eq!((host.s.ticks, guest.s.ticks), (tick, tick));
    assert_eq!(host.s.game, guest.s.game, "tick {tick}");
    assert_eq!(host.events, guest.events);
    host.events.clear();
    guest.events.clear();
}

fn playing(seat: &mut Seat) -> &mut Peer {
    let Some(State::Playing(peer)) = &mut seat.lan.state else { panic!("not connected") };
    peer
}

// Discard TCP data *before* simulating it, as when a connection fails between
// the host committing a tick locally and the guest reading the broadcast.
fn lose_steps(guest: &mut Seat, count: usize) {
    let link = &mut playing(guest).link;
    for _ in 0..count {
        until(|| {
            link.read().unwrap();
            matches!(link.next().unwrap(), Some(Packet::Step { .. }))
        });
    }
}

fn cut(host: &mut Seat, guest: &mut Seat) {
    playing(guest).link.shutdown();
    for seat in [host, guest] {
        until(|| {
            seat.pump(0.);
            seat.healthy();
            matches!(seat.lan.status(), LanStatus::Reconnecting { .. })
        });
        assert!(seat.s.paused);
        assert!(!seat.lan.queue(Order::Plan(Cmd::Ready)));
    }
}

fn recover(host: &mut Seat, guest: &mut Seat) {
    let snapshot = host.s.game.clone();
    let tick = host.s.ticks;
    until(|| {
        if host.lan.recovery.is_some() {
            host.pump(0.25);
        }
        if guest.lan.recovery.is_some() {
            guest.pump(0.25);
        }
        host.healthy();
        guest.healthy();
        matches!(host.lan.status(), LanStatus::Playing) && matches!(guest.lan.status(), LanStatus::Playing)
    });
    for seat in [host, guest] {
        assert_eq!(seat.s.ticks, tick);
        assert_eq!(seat.s.game, snapshot);
        assert!(!seat.s.paused && !seat.lan.plan_pending());
        assert!(seat.events.is_empty() && seat.denied.is_empty(), "no historical FX");
    }
}

#[test]
fn simultaneous_pact_picks_survive_reconnect_before_and_after_commit() {
    let (mut host, mut guest) = (Seat::new(Side::Plants), Seat::new(Side::Zombies));
    connect(&mut host, &mut guest);
    for seat in [&mut host, &mut guest] {
        seat.s.rules = sim::tactics::Config::factory().rules().unwrap();
        seat.plan(Cmd::Ready);
    }
    while host.s.game.night == 1 { step(&mut host, &mut guest); }
    let expected = [host.s.game.players[0].pact_offers[1], guest.s.game.players[1].pact_offers[2]];
    cut(&mut host, &mut guest);
    recover(&mut host, &mut guest);
    host.plan(Cmd::Pact { index: 1 });
    guest.plan(Cmd::Pact { index: 2 });
    step(&mut host, &mut guest);
    step(&mut host, &mut guest);
    for (side, p) in host.s.game.players.iter().enumerate() {
        assert_eq!(p.pacts, vec![expected[side]]);
        assert!(p.pact_offers.is_empty());
        assert_eq!(p.shown.len(), 5);
    }
    cut(&mut host, &mut guest);
    recover(&mut host, &mut guest);
    step(&mut host, &mut guest);
    assert_eq!(guest.s.game.pact_picks(), expected.map(|id| vec![id]));
}

#[test]
fn sale_and_tentative_draft_round_trip_without_blocking_confirmation() {
    let (mut host, mut guest) = (Seat::new(Side::Plants), Seat::new(Side::Zombies));
    connect(&mut host, &mut guest);
    let initial = guest.s.game.players[1].clone();
    guest.plan(Cmd::SellHand { card: 2 });
    for _ in 0..2 { step(&mut host, &mut guest); }
    assert_eq!(host.s.game.players[1].light, initial.light + 2);
    guest.plan(Cmd::Undo);
    for _ in 0..2 { step(&mut host, &mut guest); }
    assert_eq!(host.s.game.players[1], initial);
    host.plan(Cmd::Ready);
    guest.plan(Cmd::Ready);
    while host.s.game.night == 1 { step(&mut host, &mut guest); }
    let mut expected = guest.s.game.players[1].hand.clone();
    let picked = guest.s.game.players[1].shown[3];
    expected.push(picked);
    for mask in [1, 3, 2, 0, 8] {
        assert!(guest.lan.queue(Order::Plan(Cmd::MarkDraft { mask })));
        assert!(!guest.lan.plan_pending());
    }
    assert_eq!(playing(&mut guest).local.plans, [Cmd::MarkDraft { mask: 8 }]);
    step(&mut host, &mut guest);
    assert!(!guest.lan.plan_pending());
    step(&mut host, &mut guest);
    assert_eq!(host.s.game.players[1].marked, Some(8));
    cut(&mut host, &mut guest);
    recover(&mut host, &mut guest);
    for seat in [&mut host, &mut guest] { seat.s.game.time = [1; 2]; }
    step(&mut host, &mut guest);
    assert_eq!(guest.s.phase(), Phase::Reveal);
    assert_eq!(guest.s.game.players[1].hand, expected);
}

#[test]
fn repeated_breaks_preserve_paid_locks_and_consume_draft_exactly_once() {
    let (mut host, mut guest) = (Seat::new(Side::Plants), Seat::new(Side::Zombies));
    connect(&mut host, &mut guest);
    for seat in [&mut host, &mut guest] {
        seat.plan(Cmd::Ready);
    }
    while host.s.game.night == 1 {
        step(&mut host, &mut guest);
    }
    let original = host.s.game.players.clone();
    let lock = Cmd::RefreshLocked { mask: 0b10010 };
    guest.plan(lock);
    step(&mut host, &mut guest);
    // Host received the request but has not applied it. Neither seat resubmits.
    assert!(guest.lan.plan_pending());
    cut(&mut host, &mut guest);
    recover(&mut host, &mut guest);
    step(&mut host, &mut guest);
    assert_eq!(guest.s.game.players, original);
    host.plan(lock);
    guest.plan(lock);
    step(&mut host, &mut guest);
    host.pump(STEP);
    lose_steps(&mut guest, 1);
    cut(&mut host, &mut guest);
    recover(&mut host, &mut guest);
    for (p, was) in guest.s.game.players.iter().zip(&original) {
        assert_eq!(p.light, was.light - 2);
        assert_eq!([p.shown[1], p.shown[4]], [was.shown[1], was.shown[4]]);
        assert_eq!(p.hand, was.hand);
    }
    let prior = guest.s.game.players[1].clone();
    guest.plan(Cmd::Draft { mask: 0b01101 });
    step(&mut host, &mut guest);
    host.plan(Cmd::Draft { mask: 0 });
    host.pump(STEP);
    lose_steps(&mut guest, 1);
    cut(&mut host, &mut guest);
    recover(&mut host, &mut guest);
    for _ in 0..3 {
        step(&mut host, &mut guest);
    }
    let after = &guest.s.game.players[1];
    assert_eq!(after.light, prior.light);
    assert_eq!(after.hand.len(), prior.hand.len() + 3);
    assert_eq!(&after.hand[prior.hand.len()..], &[prior.shown[0], prior.shown[2], prior.shown[3]]);
    assert!(after.shown.is_empty() && guest.denied.is_empty());
}

#[test]
fn bounded_low_fps_catch_up_replays_only_missing_battle_ticks_without_fx() {
    let (mut host, mut guest) = (Seat::new(Side::Plants), Seat::new(Side::Zombies));
    connect(&mut host, &mut guest);
    for seat in [&mut host, &mut guest] {
        seat.plan(Cmd::Play { card: 0, cell: Cell::new(7, 4) });
        seat.plan(Cmd::Ready);
    }
    while host.s.phase() != Phase::Fight {
        step(&mut host, &mut guest);
    }
    host.s.steer = Some(Input { flare: Some(1), ..Input::light(V2::mc(12000, 4500)) });
    host.pump(STEP);
    host.s.steer = None;
    for _ in 0..30 {
        host.pump(0.8);
    }
    assert_eq!(host.s.ticks - guest.s.ticks, MAX_LAG as u64);
    assert_eq!(playing(&mut host).history.len(), MAX_LAG);
    assert!(host.s.battle().unwrap().flares[0][1] > 0);
    host.events.clear();
    lose_steps(&mut guest, MAX_LAG);
    cut(&mut host, &mut guest);
    recover(&mut host, &mut guest);
    assert!(playing(&mut host).history.is_empty());
    step(&mut host, &mut guest);
}

#[test]
fn resume_across_night_end_restores_report_but_not_old_effects() {
    let (mut host, mut guest) = (Seat::new(Side::Plants), Seat::new(Side::Zombies));
    connect(&mut host, &mut guest);
    for seat in [&mut host, &mut guest] {
        seat.plan(Cmd::Ready);
    }
    while host.s.phase() != Phase::Fight {
        step(&mut host, &mut guest);
    }
    host.pump(STEP);
    assert_eq!(host.s.phase(), Phase::Settle);
    assert!(host.events.iter().any(|e| matches!(e, MatchEvent::NightEnds { .. })));
    host.events.clear();
    lose_steps(&mut guest, 1);
    cut(&mut host, &mut guest);
    recover(&mut host, &mut guest);
    let report = guest.s.game.last_report().unwrap();
    assert_eq!(report.night, 1);
    assert_eq!(report.score, host.s.game.scores[0]);
    step(&mut host, &mut guest);
}

#[test]
fn stranger_on_same_address_cannot_take_seat_or_cancel_its_window() {
    let (mut host, mut guest) = (Seat::new(Side::Plants), Seat::new(Side::Zombies));
    connect(&mut host, &mut guest);
    step(&mut host, &mut guest);
    cut(&mut host, &mut guest);
    let addr = playing(&mut guest).addr;
    let mut impostor = Channel::new(TcpStream::connect(addr).unwrap()).unwrap();
    impostor.send(Packet::Rejoin { version: version(), seed: host.s.seed }).unwrap();
    impostor.flush().unwrap();
    until(|| {
        host.pump(1.);
        impostor.read().unwrap();
        matches!(impostor.next().unwrap(), Some(Packet::Proof(_)))
    });
    impostor.send(Packet::Recover { ticket: [0; 16], tick: 1 }).unwrap();
    impostor.flush().unwrap();
    until(|| {
        host.pump(1.);
        impostor.read().is_err()
    });
    assert_eq!(host.s.ticks, 1);
    assert!(matches!(host.lan.status(), LanStatus::Reconnecting { host: true, .. }));
    recover(&mut host, &mut guest);
    step(&mut host, &mut guest);
}

#[test]
fn guest_rejects_another_host_before_releasing_its_ticket() {
    let (mut host, mut guest) = (Seat::new(Side::Plants), Seat::new(Side::Zombies));
    connect(&mut host, &mut guest);
    step(&mut host, &mut guest);
    cut(&mut host, &mut guest);
    let addr = playing(&mut guest).addr;
    let fake = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
    let std::net::SocketAddr::V4(wrong) = fake.local_addr().unwrap() else { panic!() };
    playing(&mut guest).addr = wrong;
    guest.pump(0.);
    let mut fake = Channel::new(fake.accept().unwrap().0).unwrap();
    until(|| {
        guest.pump(0.);
        fake.read().unwrap();
        matches!(fake.next().unwrap(), Some(Packet::Rejoin { .. }))
    });
    fake.send(Packet::Proof([0; 16])).unwrap();
    fake.flush().unwrap();
    until(|| {
        guest.pump(0.);
        let done = fake.read().is_err();
        assert!(fake.next().unwrap().is_none());
        done
    });
    assert!(matches!(guest.lan.status(), LanStatus::Reconnecting { host: false, .. }));
    playing(&mut guest).addr = addr;
    guest.request(LanRequest::Retry);
    recover(&mut host, &mut guest);
    step(&mut host, &mut guest);
}

#[test]
fn losing_the_final_step_never_turns_the_result_into_a_fresh_game() {
    let (mut host, mut guest) = (Seat::new(Side::Plants), Seat::new(Side::Zombies));
    connect(&mut host, &mut guest);
    for seat in [&mut host, &mut guest] {
        seat.s.rules.last_night = 1;
        seat.plan(Cmd::Ready);
    }
    while host.s.phase() != Phase::Settle || host.s.game.left > 1 {
        step(&mut host, &mut guest);
    }
    host.pump(STEP);
    assert_eq!(host.s.phase(), Phase::Over);
    host.events.clear();
    lose_steps(&mut guest, 1);
    cut(&mut host, &mut guest);
    recover(&mut host, &mut guest);
    let result_tick = host.s.ticks;
    for seat in [&mut host, &mut guest] {
        seat.pump(1.);
        assert_eq!(seat.s.ticks, result_tick);
        assert_eq!(seat.s.phase(), Phase::Over);
        assert_eq!(seat.s.game.last_report().unwrap().night, 1);
    }
}

#[test]
fn manual_leave_is_terminal_and_recovery_window_cannot_be_extended() {
    let (mut host, mut guest) = (Seat::new(Side::Plants), Seat::new(Side::Zombies));
    let offline = guest.s.save();
    connect(&mut host, &mut guest);
    step(&mut host, &mut guest);
    host.request(LanRequest::Leave);
    until(|| {
        guest.pump(0.);
        matches!(guest.lan.status(), LanStatus::Error(_))
    });
    assert_eq!(guest.lan.status(), &LanStatus::Error(LEFT.into()));
    guest.request(LanRequest::Leave);
    connect(&mut host, &mut guest);
    step(&mut host, &mut guest);
    cut(&mut host, &mut guest);
    host.request(LanRequest::Leave);
    assert!(!host.s.game.mode.online);
    guest.lan.recovery.as_mut().unwrap().expire();
    guest.request(LanRequest::Retry);
    guest.pump(1.);
    assert!(matches!(guest.lan.status(), LanStatus::Error(e) if e.contains("超时")));
    guest.request(LanRequest::Leave);
    assert_eq!(guest.s.save(), offline);
    connect(&mut host, &mut guest);
    step(&mut host, &mut guest);
}

#[test]
fn reconnect_refuses_divergent_state_even_between_periodic_checks() {
    let (mut host, mut guest) = (Seat::new(Side::Plants), Seat::new(Side::Zombies));
    connect(&mut host, &mut guest);
    step(&mut host, &mut guest);
    cut(&mut host, &mut guest);
    guest.s.game.players[0].light += 1;
    until(|| {
        host.pump(0.);
        guest.pump(0.);
        matches!(guest.lan.status(), LanStatus::Error(_))
    });
    assert_eq!(guest.lan.status(), &LanStatus::Error(DESYNC.into()));
    assert_eq!(guest.s.ticks, 1);
}

#[test]
fn two_humans_plan_fight_choose_and_disconnect() {
    let mut host = Seat::new(Side::Zombies);
    let mut guest = Seat::new(Side::Plants);
    let saved = [host.s.save(), guest.s.save()];
    connect(&mut host, &mut guest);
    guest.pump(1.);
    assert_eq!(guest.s.ticks, 0);
    assert!(!Session::new(0, Side::Plants, false, &mut vec![]).restore(&host.s.save()));
    let places = [Cell::new(7, 7), Cell::new(7, 1)];
    for (seat, cell) in [(&mut host, places[0]), (&mut guest, places[1])] {
        let play =
            (0..5).map(|card| Cmd::Play { card, cell }).find(|c| seat.s.game.check(&seat.s.rules, seat.s.me, *c).is_ok()).unwrap();
        seat.plan(play);
        seat.plan(Cmd::Ready);
    }
    step(&mut host, &mut guest);
    assert!(guest.lan.plan_pending());
    assert!(host.s.game.players[0].ready);
    assert!(!host.s.game.players[1].ready);
    step(&mut host, &mut guest);
    assert!(!guest.lan.plan_pending());
    assert_eq!(host.s.phase(), Phase::Reveal);
    for (i, cell) in places.into_iter().enumerate() {
        assert_eq!(host.s.game.players[i].units[0].cell, cell);
    }
    let start = [V2::mc(1200, 500), V2::mc(13800, 6000)];
    host.s.steer = Some(Input::light(start[0]));
    guest.s.steer = Some(Input::light(start[1]));
    while host.s.phase() == Phase::Reveal {
        step(&mut host, &mut guest);
    }
    assert_eq!(host.s.battle().unwrap().aims, start);
    let targets = [V2::mc(4400, 3100), V2::mc(6600, 4500)];
    host.s.steer = Some(Input { flare: Some(0), ..Input::light(targets[0]) });
    guest.s.steer = Some(Input { flare: Some(1), ..Input::light(targets[1]) });
    // A render frame can set a one-shot and clear it before the next tick.
    host.pump(0.);
    guest.pump(0.);
    host.s.steer = Some(Input::light(targets[0]));
    guest.s.steer = Some(Input::light(targets[1]));
    step(&mut host, &mut guest);
    host.s.steer = None;
    guest.s.steer = None;
    step(&mut host, &mut guest);
    let b = guest.s.battle().unwrap();
    assert_eq!(b.aims, targets);
    assert!(b.flares[0][0] > 0 && b.flares[1][1] > 0);
    while host.s.game.night == 1 {
        assert!(host.s.ticks < 5000);
        step(&mut host, &mut guest);
    }
    assert_eq!(host.s.phase(), Phase::Plan);
    let prior = host.s.game.players.clone();
    host.plan(Cmd::Refresh);
    guest.plan(Cmd::Refresh);
    step(&mut host, &mut guest);
    assert!(guest.lan.plan_pending());
    step(&mut host, &mut guest);
    assert!(!guest.lan.plan_pending());
    for (before, after) in prior.iter().zip(&guest.s.game.players) {
        assert_eq!((before.shown.len(), after.shown.len()), (5, 5));
        assert!(after.shown.iter().any(|k| !before.shown.contains(k)));
        assert_eq!(after.light, before.light - 2);
        assert_eq!(after.hand, before.hand);
    }
    let mut expected = vec![];
    for (seat, mask) in [(&mut host, 0), (&mut guest, 0b10101)] {
        let p = &seat.s.game.players[seat.s.me.i()];
        let mut cards = p.hand.clone();
        if mask != 0 {
            cards.extend([p.shown[0], p.shown[2], p.shown[4]]);
        }
        expected.push(cards);
        seat.plan(Cmd::Draft { mask });
    }
    step(&mut host, &mut guest);
    step(&mut host, &mut guest);
    for (p, hand) in host.s.game.players.iter().zip(expected) {
        assert_eq!(p.hand, hand);
        assert!(p.shown.is_empty());
    }
    assert!(host.denied.is_empty() && guest.denied.is_empty());
    guest.plan(Cmd::Play { card: 255, cell: places[0] });
    step(&mut host, &mut guest);
    step(&mut host, &mut guest);
    assert!(matches!(guest.denied.as_slice(), [Refused(_, Deny::NoSuchCard)]));
    assert!(host.denied.is_empty());
    guest.denied.clear();
    // A draw can last all 30 nights; dawn + reveal + settlement alone can
    // already use 49,950 ticks, before the escalating dawn damage finishes.
    let mut night = host.s.game.night;
    let mut started = host.s.ticks;
    while host.s.phase() != Phase::Over {
        if night != host.s.game.night {
            night = host.s.game.night;
            started = host.s.ticks;
        }
        assert!(night <= host.s.rules.last_night && host.s.ticks - started < 5000, "night {night}, {:?}", host.s.phase());
        for seat in [&mut host, &mut guest] {
            let p = &seat.s.game.players[seat.s.me.i()];
            if seat.s.phase() == Phase::Plan && !p.ready && !seat.lan.plan_pending() {
                if !p.shown.is_empty() {
                    seat.plan(Cmd::Draft { mask: if seat.s.me == Side::Plants { 0b11010 } else { 0 } });
                }
                seat.plan(Cmd::Ready);
            }
        }
        step(&mut host, &mut guest);
    }
    assert!(host.s.game.night > 1);
    assert!(host.denied.is_empty() && guest.denied.is_empty());
    assert_eq!(host.s.game.winner, guest.s.game.winner);
    guest.request(LanRequest::Leave);
    until(|| {
        host.pump(0.);
        matches!(host.lan.status(), LanStatus::Error(_))
    });
    assert!(host.s.game.mode.online);
    host.request(LanRequest::Leave);
    // A fresh connection must not inherit pending, spent or chosen cards.
    connect(&mut host, &mut guest);
    step(&mut host, &mut guest);
    host.request(LanRequest::Leave);
    guest.request(LanRequest::Leave);
    for (seat, original) in [host, guest].into_iter().zip(saved) {
        assert_eq!(*seat.lan.status(), LanStatus::Idle);
        assert_eq!(seat.s.save(), original);
        assert!(seat.s.paused && seat.s.speed == 2.5);
    }
}

#[test]
fn addresses_enforce_lan_and_host_cancel_releases_socket() {
    for invalid in ["", "example.com", "8.8.8.8", "127.0.0.1:0", "::1", "192.168.1.256", "0.0.0.0"] {
        assert!(address(invalid).is_err());
    }
    assert_eq!(address("192.168.0.10").unwrap().port(), PORT);
    assert_eq!(address("10.0.0.1:3333").unwrap().port(), 3333);
    let mut seat = Seat::new(Side::Plants);
    let addr = seat.listen();
    seat.request(LanRequest::Leave);
    assert_eq!(seat.lan.status(), &LanStatus::Idle);
    let _reused = TcpListener::bind(addr).unwrap();
}

#[test]
fn incompatible_version_and_oversized_packet_fail_closed() {
    let mut packet = vec![];
    let previous = hash(format!("Night-LAN/9 {:?} {:?}", Session::mark(), small_decks()).as_bytes());
    Packet::Hello { version: previous, host_seed: None, ticket: [0; 16] }.enc(&mut packet);
    let frame = |packet: &[u8]| {
        let mut framed = (packet.len() as u16).to_le_bytes().to_vec();
        framed.extend_from_slice(packet);
        framed
    };
    let v3 = frame(&packet);
    packet.truncate(packet.len() - 16); // version 2 predates reconnect tickets
    let v2 = frame(&packet);
    for (data, error) in [(v3, INCOMPATIBLE), (v2, INCOMPATIBLE), (vec![255, 255], INVALID)] {
        let mut host = Seat::new(Side::Plants);
        let addr = host.listen();
        let mut bad = TcpStream::connect(&addr).unwrap();
        bad.write_all(&data).unwrap();
        until(|| {
            host.pump(0.);
            matches!(host.lan.status(), LanStatus::Error(_))
        });
        assert_eq!(host.lan.status(), &LanStatus::Error(error.into()));
        assert!(!host.s.game.mode.online);
        drop(bad);
        host.request(LanRequest::Leave);
        host.lan.host(address(&addr).unwrap()).unwrap();
        assert_eq!(host.lan.status(), &LanStatus::Hosting(addr));
    }
}

#[test]
fn reject_bad_coordinates_unknown_commands_and_trailing_bytes() {
    for value in [
        Sample { hand: Input::light(V2::new(i32::MAX, 0)), ..default() },
        Sample { hand: Input { flare: Some(2), ..default() }, ..default() },
        Sample { plans: vec![Cmd::Recall { cell: Cell::new(0, 0) }], ..default() },
        Sample { plans: vec![Cmd::Keep { a: 1, b: 1 }], ..default() },
        Sample { plans: vec![Cmd::Draft { mask: 0b1111 }], ..default() },
        Sample { plans: vec![Cmd::Draft { mask: 0b100000 }], ..default() },
        Sample { plans: vec![Cmd::RefreshLocked { mask: 0b100000 }], ..default() },
        Sample { plans: vec![Cmd::Recall { cell: Cell::new(8, 1) }], ..default() },
        Sample { plans: vec![Cmd::Ready; MAX_PLANS + 1], ..default() },
    ] {
        let mut buf = vec![];
        value.enc(&mut buf);
        assert!(Sample::dec(&mut buf.as_slice()).is_none());
    }
    let mut body = vec![];
    let reply = Packet::Reply { tick: 1, sample: Sample { plans: vec![Cmd::Ready], ..default() } };
    reply.enc(&mut body);
    assert_eq!(Packet::dec(&mut body.as_slice()), Some(reply));
    body.push(0);
    assert!(Packet::dec(&mut body.as_slice()).is_none());
    body.pop();
    *body.last_mut().unwrap() = 255;
    assert!(Packet::dec(&mut body.as_slice()).is_none());
}

#[test]
fn delayed_acknowledgements_preserve_each_command_and_pulse() {
    let mut host = Seat::new(Side::Plants);
    let mut guest = Seat::new(Side::Zombies);
    connect(&mut host, &mut guest);
    // Guest sends two replies before the host reads again. The first tick must
    // not disappear into the second one even though both are already available.
    for (tick, cmd) in [(1, Cmd::Reserve { card: 0 }), (2, Cmd::Undo)] {
        if tick == 1 {
            host.pump(STEP * 2.);
        }
        guest.plan(cmd);
        if let Some(State::Playing(p)) = &mut guest.lan.state {
            // Assemble the two replies directly to force a single TCP write.
            let plans = std::mem::take(&mut p.local.plans);
            p.in_flight.extend(&plans);
            let sample = Sample { plans, hand: Input { flare: Some((tick - 1) as u8), ..default() } };
            p.link.send(Packet::Reply { tick, sample }).unwrap();
            if tick == 2 {
                p.link.flush().unwrap();
            }
        }
    }
    until(|| {
        host.pump(0.);
        host.healthy();
        matches!(&host.lan.state, Some(State::Playing(p)) if p.ack == 2)
    });
    let Some(State::Playing(p)) = &host.lan.state else { panic!() };
    assert_eq!(p.replies.iter().map(|s| s.hand.flare).collect::<Vec<_>>(), [Some(0), Some(1)]);
    host.pump(STEP);
    assert_eq!(host.s.game.players[1].bench.len(), 1);
    host.pump(STEP);
    assert!(host.s.game.players[1].bench.is_empty());
    assert_eq!(host.s.game.players[1].hand.len(), 5);
}

#[test]
fn guest_detects_divergence_and_can_rejoin_after_error() {
    let mut host = Seat::new(Side::Plants);
    let mut guest = Seat::new(Side::Zombies);
    connect(&mut host, &mut guest);
    for _ in 1..30 {
        step(&mut host, &mut guest);
    }
    guest.s.game.time[0] -= 1;
    host.pump(STEP);
    until(|| {
        guest.pump(0.);
        matches!(guest.lan.status(), LanStatus::Error(_))
    });
    assert!(matches!(guest.lan.status(), LanStatus::Error(msg) if msg.contains("不同步")));
    host.request(LanRequest::Leave);
    guest.request(LanRequest::Leave);
    assert!(!guest.s.game.mode.online);
    connect(&mut host, &mut guest);
    step(&mut host, &mut guest);
}

#[test]
fn cancelled_dial_cannot_replace_a_session() {
    let mut host = Seat::new(Side::Plants);
    let mut guest = Seat::new(Side::Zombies);
    let original = guest.s.save();
    guest.request(LanRequest::Join(host.listen()));
    until(|| matches!(&guest.lan.state, Some(State::Connecting(job)) if job.is_finished()));
    // Even a completed connect is not a match until the handshake is complete.
    guest.request(LanRequest::Leave);
    guest.pump(STEP);
    assert_eq!(guest.s.save(), original);
    assert_eq!(guest.lan.status(), &LanStatus::Idle);
}

#[test]
fn plugin_processes_requests_before_orders_without_a_window() {
    let mut app = App::new();
    app.init_resource::<Time<Real>>()
        .init_resource::<ButtonInput<MouseButton>>()
        .insert_resource(crate::Pointer {
            screen: Vec2::ZERO,
            ground: None,
            moved: Instant::now(),
            clicked: Instant::now(),
            over_ui: true,
        })
        .add_plugins(crate::PlayPlugin { seed: 93, me: Side::Plants, auto: false });
    assert_eq!(app.world().resource::<Lan>().status(), &LanStatus::Idle);
    app.world_mut().write_message(LanRequest::Join("invalid".into()));
    app.world_mut().write_message(Order::SwitchSide);
    app.update();
    assert!(matches!(app.world().resource::<Lan>().status(), LanStatus::Error(_)));
    assert_eq!(app.world().resource::<Session>().me, Side::Plants);
    app.world_mut().write_message(LanRequest::Leave);
    app.world_mut().write_message(Order::Pause(true));
    app.update();
    assert_eq!(app.world().resource::<Lan>().status(), &LanStatus::Idle);
    assert!(app.world().resource::<Session>().paused);
}

#[test]
fn guest_cannot_send_steps_or_ack_future_ticks() {
    for forged in [Packet::Step { tick: 1, batch: default(), hash: None }, Packet::Reply { tick: 1, sample: Sample::default() }] {
        let mut host = Seat::new(Side::Plants);
        let mut guest = Seat::new(Side::Zombies);
        connect(&mut host, &mut guest);
        let Some(State::Playing(peer)) = &mut guest.lan.state else { panic!() };
        peer.link.send(forged).unwrap();
        peer.link.flush().unwrap();
        until(|| {
            host.pump(0.);
            matches!(host.lan.status(), LanStatus::Error(_))
        });
        assert_eq!(host.lan.status(), &LanStatus::Error(INVALID.into()));
        assert_eq!(host.s.ticks, 0);
    }
}

// Both clients see the same cards; from placement onwards use only LAN orders.
// step() checks complete match state and events on both peers at every tick.
#[test]
fn distant_duels_close_and_land_hits_on_both_peers() {
    use sim::Kind::*;
    for (plant, zombie) in [(MelonPult, StitchDoc), (FistRadish, StitchDoc), (FistRadish, Normal), (FistRadish, BlastEngineer)] {
        let mut host = Seat::new(Side::Plants);
        let mut guest = Seat::new(Side::Zombies);
        connect(&mut host, &mut guest);
        for seat in [&mut host, &mut guest] {
            seat.s.game.players[0].hand[0] = plant;
            seat.s.game.players[1].hand[0] = zombie;
        }
        for (seat, cell) in [(&mut host, Cell::new(4, 4)), (&mut guest, Cell::new(3, 5))] {
            seat.plan(Cmd::Play { card: 0, cell });
            seat.plan(Cmd::Ready);
        }
        while host.s.phase() != Phase::Fight {
            assert!(host.s.ticks < 300 && host.denied.is_empty() && guest.denied.is_empty());
            step(&mut host, &mut guest);
        }
        let start = host.s.battle().unwrap().units[1].pos;
        let mut hit = false;
        for _ in 0..(12 * sim::TPS) {
            step(&mut host, &mut guest);
            let Some(b) = host.s.battle() else { break };
            let attacker = &b.units[1];
            assert_eq!(attacker.kind, zombie);
            if attacker.dealt > 0 {
                assert_ne!(attacker.pos, start);
                hit = true;
                break;
            }
        }
        assert!(hit, "{zombie:?} never reached {plant:?}");
    }
}

fn tuned(edit: impl FnOnce(&mut sim::tactics::Config)) -> sim::Rules {
    let mut cfg = sim::tactics::Config::factory();
    edit(&mut cfg);
    cfg.rules().unwrap()
}

fn attack(cfg: &mut sim::tactics::Config, kind: sim::Kind, value: i32) {
    cfg.units.iter_mut().find(|u| u.kind == kind.id()).unwrap().atk = value;
}

#[test]
fn room_uses_host_rules_silently_and_leaving_restores_each_players_own() {
    use sim::Kind::*;
    let plants = tuned(|c| { attack(c, Pea, 88); c.bonds[0].name = "房主的羁绊".into(); c.flares[0].duration += 30; });
    let zombies = tuned(|c| { attack(c, Pea, 1); attack(c, Normal, 77); c.pacts.pop(); });
    let (mut a, mut b) = (Seat::new(Side::Plants), Seat::new(Side::Zombies));
    a.s.rules = plants.clone();
    b.s.rules = zombies.clone();
    // Whoever opens the room decides, whatever the other seat has published.
    {
        let (mut host, mut guest, room) = (&mut a, &mut b, &plants);
        connect(&mut host, &mut guest);
        assert!(host.s.rules == *room && guest.s.rules == *room);
        assert_eq!(guest.lan.status(), &LanStatus::Playing, "no notice of any kind");
        for seat in [&mut host, &mut guest] {
            seat.s.game.players[0].hand[0] = Pea;
            seat.s.game.players[1].hand[0] = Normal;
        }
        for (seat, cell) in [(&mut host, Cell::new(1, 4)), (&mut guest, Cell::new(1, 4))] {
            seat.plan(Cmd::Play { card: 0, cell });
            seat.plan(Cmd::Ready);
        }
        while host.s.phase() != Phase::Fight { step(&mut host, &mut guest); }
        assert_eq!(guest.s.battle().unwrap().hash(), host.s.battle().unwrap().hash());
        for _ in 0..60 { step(&mut host, &mut guest); }
        // Reconnecting must not compare the two local profiles either.
        cut(&mut host, &mut guest);
        recover(&mut host, &mut guest);
        assert!(guest.s.rules == *room);
        while host.s.game.night == 1 { step(&mut host, &mut guest); }
        guest.request(LanRequest::Leave);
        until(|| { host.pump(0.); matches!(host.lan.status(), LanStatus::Error(_)) });
        host.request(LanRequest::Leave);
    }
    assert!(a.s.rules == plants && b.s.rules == zombies);
    assert!(!a.s.game.mode.online && !b.s.game.mode.online);
    connect(&mut b, &mut a);
    assert!(a.s.rules == zombies && b.s.rules == zombies);
    step(&mut b, &mut a);
    // Losing the host for good also gives the guest its own numbers back.
    cut(&mut b, &mut a);
    a.lan.recovery.as_mut().unwrap().expire();
    a.pump(0.);
    assert!(matches!(a.lan.status(), LanStatus::Error(_)));
    a.request(LanRequest::Leave);
    assert!(a.s.rules == plants);
}

#[test]
fn guest_refuses_forged_or_endless_profiles_and_keeps_its_own() {
    let good = sim::tactics::Config::factory().json();
    let absurd = good.replacen("\"atk\":", "\"atk\":9", 1).into_bytes();
    for (body, finish) in [(b"{broken}".to_vec(), true), (absurd, true), (good.into_bytes(), true), (vec![b' '; 2 << 20], false)] {
        let mut guest = Seat::new(Side::Zombies);
        let own = guest.s.save();
        let rules = guest.s.rules.clone();
        let fake = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        guest.request(LanRequest::Join(fake.local_addr().unwrap().to_string()));
        let mut link = Channel::new(fake.accept().unwrap().0).unwrap();
        link.send(Packet::Hello { version: version(), host_seed: Some(5), ticket: [1; 16] }).unwrap();
        link.send(Packet::Profile(42)).unwrap(); // even a valid profile has another fingerprint
        let mut parts = body.chunks(1000).peekable();
        until(|| {
            while link.roomy() && let Some(part) = parts.next() {
                link.send(Packet::Part { last: finish && parts.peek().is_none(), bytes: part.to_vec() }).unwrap();
            }
            let _ = link.flush();
            guest.pump(0.);
            matches!(guest.lan.status(), LanStatus::Error(_))
        });
        assert_eq!(guest.lan.status(), &LanStatus::Error(INVALID.into()));
        guest.request(LanRequest::Leave);
        assert!(guest.s.rules == rules && guest.s.save() == own);
    }
}
