//! All traffic stays on 127.0.0.1, never directed at an actual LAN.
use super::*;

fn endpoint() -> SocketAddrV4 { SocketAddrV4::new(Ipv4Addr::LOCALHOST, 0) }

fn addr(s: &UdpSocket) -> SocketAddrV4 {
    let SocketAddr::V4(local) = s.local_addr().unwrap() else { unreachable!() };
    local
}

fn until(mut ready: impl FnMut() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(5);
    while !ready() {
        assert!(Instant::now() < deadline, "UDP loopback timeout");
        thread::yield_now();
    }
}

#[test]
fn only_usable_private_broadcast_subnets() {
    for (ip, prefix) in [("0.0.0.0", 0), ("127.0.0.1", 8), ("203.0.113.4", 24), ("224.1.1.4", 24),
                         ("10.1.0.4", 7), ("172.16.0.4", 11), ("192.168.1.4", 15), ("10.0.0.0", 24),
                         ("192.168.1.255", 24), ("10.0.0.1", 31), ("10.0.0.1", 32)] {
        assert!(Link::new(ip.parse().unwrap(), prefix).is_none(), "{ip}/{prefix}");
    }
    let private = Link::new(Ipv4Addr::new(192, 168, 20, 74), 26).unwrap();
    assert_eq!(private.broadcast, Ipv4Addr::new(192, 168, 20, 127));
    assert!(private.accepts(Ipv4Addr::new(192, 168, 20, 90)));
    for last in [1, 64, 127, 128, 255] {
        assert!(!private.accepts(Ipv4Addr::new(192, 168, 20, last)));
    }
    assert!(Link::new(Ipv4Addr::new(169, 254, 3, 5), 16).is_some());
}

#[test]
fn discovery_recognises_only_current_round_and_actual_sender() {
    let mut room = Room::new(endpoint());
    let server = room.socket.as_ref().unwrap();
    let host = addr(server);
    let mut link = room.interfaces.current[0];
    // Unicast instead of broadcast for the probe, keeping normal sender validation.
    link.broadcast = Ipv4Addr::LOCALHOST;
    let request = query();
    let mut probe = Probe::start(link, host.port(), &request).unwrap();
    probe.link = room.interfaces.current[0];
    let target = addr(&probe.socket);
    let other = bind(endpoint()).unwrap();
    let mut reply = request;
    reply[16..].copy_from_slice(&room.id);
    let mut stale = reply;
    stale[8] ^= 1;
    let mut previous = reply;
    previous[7] -= 1;
    let mut oversized = reply.to_vec();
    oversized.push(1);
    for frame in [&reply[..21], &oversized, &stale, &previous, &request] {
        server.send_to(frame, target).unwrap();
    }
    other.send_to(&reply, target).unwrap();
    let mut browser = RoomBrowser { request, probes: vec![probe], ..Default::default() };
    let now = Instant::now();
    browser.collect(now);
    assert!(browser.rooms().is_empty());
    until(|| { room.poll(); browser.collect(now); !browser.rooms().is_empty() });
    assert_eq!(browser.rooms(), &[host]);
    assert!(!browser.unavailable());
    assert_eq!(room.replied, vec![Ipv4Addr::LOCALHOST]);
    browser.collect(now + EXPIRE);
    assert!(browser.rooms().is_empty());
    browser.poll(false);
    assert!(!browser.unavailable());
    let _released = UdpSocket::bind(target).unwrap();
    drop(room);
    let _released = UdpSocket::bind(host).unwrap();
}

#[test]
fn malformed_requests_and_replays_do_not_amplify() {
    let mut room = Room::new(endpoint());
    let host = addr(room.socket.as_ref().unwrap());
    let first = bind(endpoint()).unwrap();
    let mut reflected = query();
    reflected[16] = 1;
    let mut wrong = query();
    wrong[0] ^= 1;
    let mut empty = query();
    empty[8..16].fill(0);
    let valid = query();
    for packet in [wrong, reflected, empty, valid, valid] {
        first.send_to(&packet, host).unwrap();
    }
    let mut replies = 0;
    room.reset = Instant::now() + Duration::from_secs(10);
    until(|| {
        room.poll();
        receive(&first, |source, packet| {
            assert_eq!(source, host);
            assert_eq!(packet[..16], valid[..16]);
            assert_eq!(packet[16..], room.id);
            replies += 1;
        });
        replies > 0
    });
    assert_eq!(replies, 1);
    assert_eq!(room.replied.len(), 1);
}

#[test]
fn stable_bounded_deduplication_and_alternate_route_expiry() {
    let now = Instant::now();
    let mut results = Results::default();
    let a = SocketAddrV4::new(Ipv4Addr::new(192, 168, 3, 76), PORT);
    let b = SocketAddrV4::new(Ipv4Addr::new(10, 0, 2, 57), PORT);
    let c = SocketAddrV4::new(Ipv4Addr::new(10, 0, 2, 39), PORT);
    results.record(a, [1; 8], now);
    results.record(b, [1; 8], now + PERIOD);
    results.record(c, [2; 8], now);
    results.record(c, [2; 8], now + PERIOD);
    results.refresh(now + PERIOD);
    assert_eq!(results.rooms, vec![c, a]);
    results.refresh(now + EXPIRE);
    assert_eq!(results.rooms, vec![c, b]);
    for i in 1..100 {
        results.record(SocketAddrV4::new(Ipv4Addr::new(10, 0, 1, i), PORT), [i; 8], now + EXPIRE);
    }
    assert_eq!(results.seen.len(), LIMIT);
    results.refresh(now + EXPIRE * 2);
    assert!(results.rooms.is_empty());
}

#[test]
fn no_interfaces_falls_back_to_manual_and_closing_clears_state() {
    fn check<T: Send + Sync + Default>() {}
    check::<RoomBrowser>();
    let mut browser = RoomBrowser::default();
    until(|| { browser.poll(true); browser.unavailable() });
    assert!(browser.rooms().is_empty());
    browser.poll(false);
    assert!(!browser.unavailable());
    assert!(browser.interfaces.job.is_none());
}
