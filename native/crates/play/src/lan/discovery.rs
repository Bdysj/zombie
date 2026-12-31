//! UDP only advertises vacant seats. The address is always the sender, never
//! supplied by a packet. TCP still checks the game version and shares the battle rules.
use super::{PORT, PROTOCOL};
use std::{
    io,
    net::{Ipv4Addr, SocketAddr, SocketAddrV4, UdpSocket},
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

#[cfg(test)]
mod tests;

const PERIOD: Duration = Duration::from_secs(1);
const EXPIRE: Duration = Duration::from_secs(4);
const REFRESH: Duration = Duration::from_secs(5);
const LIMIT: usize = 32;
const READ_BUDGET: usize = 8;

// magic | protocol | random query nonce | random room ID (zero in queries).
// No peer may request a response larger than its query. Neither ID is a TCP
// reconnect ticket, user identifier, machine name or settings fingerprint.
const MAGIC: &[u8; 7] = b"NightFD";
type Frame = [u8; 24];

fn random_id() -> [u8; 8] {
    bevy::asset::uuid::Uuid::new_v4().as_u64_pair().0.to_be_bytes()
}

fn query() -> Frame {
    let mut frame = [0; 24];
    frame[..7].copy_from_slice(MAGIC);
    frame[7] = PROTOCOL;
    frame[8..16].copy_from_slice(&random_id());
    frame
}

fn bind(addr: SocketAddrV4) -> io::Result<UdpSocket> {
    let socket = UdpSocket::bind(addr)?;
    socket.set_nonblocking(true)?;
    socket.set_ttl(1)?;
    Ok(socket)
}

// An extra byte prevents truncated oversized datagrams being accepted on POSIX.
fn receive(socket: &UdpSocket, mut handle: impl FnMut(SocketAddrV4, Frame)) {
    let mut buf = [0; 25];
    for _ in 0..READ_BUDGET {
        let Ok((len, SocketAddr::V4(peer))) = socket.recv_from(&mut buf) else { break };
        if len == 24 && &buf[..7] == MAGIC && buf[7] == PROTOCOL && buf[8..16] != [0; 8] {
            handle(peer, buf[..24].try_into().unwrap());
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Link {
    ip: Ipv4Addr,
    mask: Ipv4Addr,
    broadcast: Ipv4Addr,
}

impl Link {
    fn new(ip: Ipv4Addr, prefix: u8) -> Option<Self> {
        if !(8..=30).contains(&prefix) { return None; }
        // Windows may list a /32 route before the adapter subnet in FirstPrefix.
        // Use its actual OnLinkPrefixLength instead of the first matching route.
        let mask = Ipv4Addr::from_bits(u32::MAX << (32 - prefix));
        let network = ip & mask;
        let broadcast = ip | !mask;
        let private = |a: Ipv4Addr| a.is_private() || a.is_link_local();
        if !private(ip) || !private(network) || !private(broadcast) || ip == network || ip == broadcast {
            return None;
        }
        Some(Self { ip, mask, broadcast })
    }

    fn accepts(self, sender: Ipv4Addr) -> bool {
        let network = self.ip & self.mask;
        (sender & self.mask) == network && sender != network && sender != self.broadcast
    }
}

fn links() -> Vec<Link> {
    // Production interfaces are never used by unit tests.
    if cfg!(test) { return Vec::new(); }
    let mut result = Vec::new();
    for iface in if_addrs::get_if_addrs().unwrap_or_default() {
        if iface.is_p2p() || !iface.is_oper_up() { continue; }
        if let if_addrs::IfAddr::V4(a) = iface.addr
            && a.broadcast.is_some()
            && let Some(link) = Link::new(a.ip, a.prefixlen)
        {
            result.push(link);
        }
    }
    result.sort_by_key(|link| link.ip);
    result.dedup_by_key(|link| link.ip);
    result.truncate(16);
    result
}

// Never enumerate network adapters on the render thread. Dropping an unfinished
// lookup is safe: the worker owns no sockets and never sends a packet.
#[derive(Default)]
struct Interfaces {
    current: Vec<Link>,
    job: Option<JoinHandle<Vec<Link>>>,
    next: Option<Instant>,
}

impl Interfaces {
    fn poll(&mut self, now: Instant) -> bool {
        if let Some(job) = &self.job {
            if !job.is_finished() { return false; }
            self.current = self.job.take().unwrap().join().unwrap_or_default();
            self.next = Some(now + REFRESH);
            return true;
        }
        if self.next.is_none_or(|t| t <= now) {
            self.job = thread::Builder::new().name("garden-interfaces".into()).spawn(links).ok();
            if self.job.is_none() {
                self.current.clear();
                self.next = Some(now + REFRESH);
                return true;
            }
        }
        false
    }
}

/// Owned by State::Listening only, so handshaking, playing and reconnecting
/// drop the UDP listener even while the TCP listener remains bound.
pub(super) struct Room {
    bound: SocketAddrV4,
    socket: Option<UdpSocket>,
    interfaces: Interfaces,
    id: [u8; 8],
    replied: Vec<Ipv4Addr>,
    reset: Instant,
}

impl Room {
    pub(super) fn new(bound: SocketAddrV4) -> Self {
        let mut interfaces = Interfaces::default();
        if bound.ip().is_loopback() {
            // Local tests use only ephemeral ports and never enumerate system adapters.
            interfaces.current.push(Link { ip: *bound.ip(), mask: Ipv4Addr::new(255, 0, 0, 0), broadcast: Ipv4Addr::new(127, 255, 255, 255) });
        } else {
            interfaces.poll(Instant::now());
        }
        Self { bound, socket: bind(bound).ok(), interfaces, id: random_id(), replied: vec![], reset: Instant::now() }
    }

    pub(super) fn addresses(&self) -> String {
        if !self.bound.ip().is_unspecified() { return self.bound.to_string(); }
        if self.interfaces.current.is_empty() {
            return format!("请用系统设置查看本机 IPv4\n端口：{}", self.bound.port());
        }
        self.interfaces.current.iter().map(|link| SocketAddrV4::new(link.ip, self.bound.port()).to_string())
            .collect::<Vec<_>>().join("\n")
    }

    pub(super) fn poll(&mut self) -> bool {
        let now = Instant::now();
        let changed = !self.bound.ip().is_loopback() && self.interfaces.poll(now);
        if changed && self.socket.is_none() { self.socket = bind(self.bound).ok(); }
        if now >= self.reset {
            self.replied.clear();
            self.reset = now + PERIOD;
        }
        if let Some(socket) = &self.socket {
            receive(socket, |peer, mut request| {
                if request[16..] != [0; 8] || peer.port() < 1024 || self.replied.len() >= LIMIT
                    || self.replied.contains(peer.ip()) || !self.interfaces.current.iter().any(|link| link.accepts(*peer.ip()))
                {
                    return;
                }
                self.replied.push(*peer.ip());
                request[16..].copy_from_slice(&self.id);
                let _ = socket.send_to(&request, peer);
            });
        }
        changed
    }
}

struct Probe {
    link: Link,
    socket: UdpSocket,
    port: u16,
}

impl Probe {
    fn start(link: Link, port: u16, request: &Frame) -> io::Result<Self> {
        let socket = bind(SocketAddrV4::new(link.ip, 0))?;
        socket.set_broadcast(true)?;
        socket.send_to(request, (link.broadcast, port))?;
        Ok(Self { link, socket, port })
    }
}

#[derive(Default)]
struct Results {
    // Associate each sender with a short-lived room ID. A host may be reachable
    // on two interfaces; keep its previous address until that route goes stale.
    seen: Vec<(SocketAddrV4, [u8; 8], Instant)>,
    rooms: Vec<SocketAddrV4>,
}

impl Results {
    fn record(&mut self, peer: SocketAddrV4, id: [u8; 8], now: Instant) {
        if let Some(entry) = self.seen.iter_mut().find(|r| r.0 == peer) {
            *entry = (peer, id, now);
        } else if self.seen.len() < LIMIT {
            self.seen.push((peer, id, now));
        }
    }

    fn refresh(&mut self, now: Instant) {
        self.seen.retain(|r| now.duration_since(r.2) < EXPIRE);
        self.rooms.clear();
        for (i, &(addr, id, _)) in self.seen.iter().enumerate() {
            if !self.seen[..i].iter().any(|r| r.1 == id) { self.rooms.push(addr); }
        }
        self.rooms.sort_unstable();
    }
}

/// Poll only while the join panel is open. Discovery is optional: manual TCP
/// connections do not depend on the availability of UDP or an adapter list.
#[derive(Default)]
pub struct RoomBrowser {
    interfaces: Interfaces,
    probes: Vec<Probe>,
    request: Frame,
    next: Option<Instant>,
    results: Results,
}

impl RoomBrowser {
    pub fn rooms(&self) -> &[SocketAddrV4] {
        &self.results.rooms
    }

    pub fn unavailable(&self) -> bool {
        self.next.is_some() && self.probes.is_empty()
    }

    pub fn poll(&mut self, active: bool) {
        if !active {
            *self = Self::default();
            return;
        }
        let now = Instant::now();
        if self.interfaces.poll(now) || self.next.is_some_and(|t| t <= now) {
            self.request = query();
            self.probes.clear();
            for &link in &self.interfaces.current {
                if let Ok(probe) = Probe::start(link, PORT, &self.request) {
                    self.probes.push(probe);
                }
            }
            self.next = Some(now + PERIOD);
        }
        self.collect(now);
    }

    fn collect(&mut self, now: Instant) {
        for probe in &self.probes {
            receive(&probe.socket, |peer, reply| {
                if peer.port() == probe.port && probe.link.accepts(*peer.ip())
                    && reply[..16] == self.request[..16] && reply[16..] != [0; 8]
                {
                    self.results.record(peer, reply[16..].try_into().unwrap(), now);
                }
            });
        }
        self.results.refresh(now);
    }
}
