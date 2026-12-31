//! Little-endian, length-prefixed TCP messages. No state snapshots or arbitrary
//! allocations from the peer: only a handshake, a slice of the host's profile, one
//! hand, or a pair of hands.
use super::{Failure, INVALID};
use sim::{
    Cell, Input, V2, board,
    codec::Codec,
    game::{BENCH, Cmd, DRAFT_LIMIT, OFFER_SIZE},
};
use std::{
    io::{ErrorKind, Read, Write},
    net::TcpStream,
    time::{Duration, Instant},
};

pub(super) const CLOSED: &str = "连接已断开，对方可能已离开";
pub(super) const TIMED_OUT: &str = "对方长时间未响应，连接超时";
pub(super) const CONGESTED: &str = "网络拥堵，请重新连接";
pub(super) type Ticket = [u8; 16];
const PACKET: usize = 1024;
const BUFFER: usize = 16 * 1024;
pub(super) const MAX_PLANS: usize = 8;

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(super) struct Sample {
    pub plans: Vec<Cmd>,
    pub hand: Input,
}

fn write_cmd(c: Cmd, out: &mut Vec<u8>) {
    use Cmd::*;
    match c {
        Keep { a, b } => out.extend([0, a, b]),
        Play { card, cell } => out.extend([1, card, cell.col, cell.row]),
        Reserve { card } => out.extend([2, card]),
        PlayCrystal { cell } => out.extend([3, cell.col, cell.row]),
        Offer { card } => out.extend([4, card]),
        Move { from, to } => out.extend([5, from.col, from.row, to.col, to.row]),
        Recall { cell } => out.extend([6, cell.col, cell.row]),
        Sell { cell } => out.extend([7, cell.col, cell.row]),
        SellBench { bench } => out.extend([8, bench]),
        Return { bench, cell } => out.extend([9, bench, cell.col, cell.row]),
        Discard { card } => out.extend([10, card]),
        Undo => out.push(11),
        Ready => out.push(12),
        NotReady => out.push(13),
        Draft { mask } => out.extend([14, mask]),
        Refresh => out.push(15),
        RefreshLocked { mask } => out.extend([16, mask]),
        Pact { index } => out.extend([17, index]),
        SellHand { card } => out.extend([18, card]),
        MarkDraft { mask } => out.extend([19, mask]),
    }
}

fn read_cmd(b: &mut &[u8]) -> Option<Cmd> {
    use Cmd::*;
    fn cell(b: &mut &[u8]) -> Option<Cell> {
        let c = Cell::new(u8::dec(b)?, u8::dec(b)?);
        c.valid().then_some(c)
    }
    let bench = |b: &mut &[u8]| u8::dec(b).filter(|i| (*i as usize) < BENCH);
    // Hand indices and the price of every operation are checked by Match::command
    // against the state *after* earlier commands in the same batch.
    Some(match u8::dec(b)? {
        0 => {
            let (a, b) = (u8::dec(b)?, u8::dec(b)?);
            if a == b || a.max(b) as usize >= OFFER_SIZE {
                return None;
            }
            Keep { a, b }
        }
        1 => Play { card: u8::dec(b)?, cell: cell(b)? },
        2 => Reserve { card: u8::dec(b)? },
        3 => PlayCrystal { cell: cell(b)? },
        4 => Offer { card: u8::dec(b)? },
        5 => Move { from: cell(b)?, to: cell(b)? },
        6 => Recall { cell: cell(b)? },
        7 => Sell { cell: cell(b)? },
        8 => SellBench { bench: bench(b)? },
        9 => Return { bench: bench(b)?, cell: cell(b)? },
        10 => Discard { card: u8::dec(b)? },
        11 => Undo,
        12 => Ready,
        13 => NotReady,
        tag @ (14 | 16 | 19) => {
            let mask = u8::dec(b)?;
            if mask >> OFFER_SIZE != 0 || mask.count_ones() > DRAFT_LIMIT {
                return None;
            }
            match tag {
                14 => Draft { mask },
                16 => RefreshLocked { mask },
                _ => MarkDraft { mask },
            }
        }
        15 => Refresh,
        17 => Pact { index: u8::dec(b).filter(|&i| i < 3)? },
        18 => SellHand { card: u8::dec(b)? },
        _ => return None,
    })
}

impl Codec for Sample {
    fn enc(&self, out: &mut Vec<u8>) {
        self.hand.enc(out);
        out.push(self.plans.len() as u8);
        for &cmd in &self.plans {
            write_cmd(cmd, out);
        }
    }

    fn dec(b: &mut &[u8]) -> Option<Self> {
        let hand = Input::dec(b)?;
        let valid = |p: V2| (0..=board::WIDTH).contains(&p.x) && (0..=board::HEIGHT).contains(&p.y);
        if !hand.mouse.is_none_or(valid) || !hand.cast.is_none_or(|(_, p)| valid(p)) || hand.flare.is_some_and(|tower| tower >= 2) {
            return None;
        }
        let count = u8::dec(b)? as usize;
        if count > MAX_PLANS {
            return None;
        }
        let plans = (0..count).map(|_| read_cmd(b)).collect::<Option<_>>()?;
        Some(Self { plans, hand })
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) enum Packet {
    Hello { version: u64, host_seed: Option<u64>, ticket: Ticket },
    Reply { tick: u64, sample: Sample },
    Step { tick: u64, batch: [Sample; 2], hash: Option<u64> },
    Leave,
    Rejoin { version: u64, seed: u64 },
    Proof(Ticket),
    Recover { ticket: Ticket, tick: u64 },
    Check { tick: u64, hash: u64 },
    Go,
    /** Host: fingerprint of the rules of this room. */ Profile(u64),
    /** Guest: mine differ, send yours. */ Want,
    /** Host: a slice of its garden.json. */ Part { last: bool, bytes: Vec<u8> },
    /** Guest: same rules now. */ Ready,
}

impl Codec for Packet {
    fn enc(&self, out: &mut Vec<u8>) {
        match self {
            Self::Hello { version, host_seed, ticket } => {
                out.push(0);
                version.enc(out);
                host_seed.enc(out);
                ticket.enc(out);
            }
            Self::Reply { tick, sample } => {
                out.push(1);
                tick.enc(out);
                sample.enc(out);
            }
            Self::Step { tick, batch, hash } => {
                out.push(2);
                tick.enc(out);
                batch.enc(out);
                hash.enc(out);
            }
            Self::Leave => out.push(3),
            Self::Rejoin { version, seed } => {
                out.push(4);
                version.enc(out);
                seed.enc(out);
            }
            Self::Proof(ticket) => {
                out.push(5);
                ticket.enc(out);
            }
            Self::Recover { ticket, tick } => {
                out.push(6);
                ticket.enc(out);
                tick.enc(out);
            }
            Self::Check { tick, hash } => {
                out.push(7);
                tick.enc(out);
                hash.enc(out);
            }
            Self::Go => out.push(8),
            Self::Profile(tag) => {
                out.push(9);
                tag.enc(out);
            }
            Self::Want => out.push(10),
            Self::Part { last, bytes } => {
                out.push(11);
                last.enc(out);
                out.extend(bytes);
            }
            Self::Ready => out.push(12),
        }
    }
    fn dec(b: &mut &[u8]) -> Option<Self> {
        let packet = match u8::dec(b)? {
            0 => Self::Hello {
                version: u64::dec(b)?,
                host_seed: Option::dec(b)?,
                // Old handshakes have no ticket; report a version error, never admit them.
                ticket: if b.is_empty() { [0; 16] } else { Ticket::dec(b)? },
            },
            1 => Self::Reply { tick: u64::dec(b)?, sample: Sample::dec(b)? },
            2 => Self::Step { tick: u64::dec(b)?, batch: <[Sample; 2]>::dec(b)?, hash: Option::dec(b)? },
            3 => Self::Leave,
            4 => Self::Rejoin { version: u64::dec(b)?, seed: u64::dec(b)? },
            5 => Self::Proof(Ticket::dec(b)?),
            6 => Self::Recover { ticket: Ticket::dec(b)?, tick: u64::dec(b)? },
            7 => Self::Check { tick: u64::dec(b)?, hash: u64::dec(b)? },
            8 => Self::Go,
            9 => Self::Profile(u64::dec(b)?),
            10 => Self::Want,
            11 => Self::Part { last: bool::dec(b)?, bytes: std::mem::take(b).to_vec() },
            12 => Self::Ready,
            _ => return None,
        };
        b.is_empty().then_some(packet)
    }
}

pub(super) struct Channel {
    socket: TcpStream,
    rx: Vec<u8>,
    tx: Vec<u8>,
    last: Instant,
}

impl Channel {
    pub fn peer(&self) -> Result<super::SocketAddrV4, Failure> {
        match self.socket.peer_addr() {
            Ok(std::net::SocketAddr::V4(addr)) => Ok(addr),
            _ => Err(CLOSED),
        }
    }

    pub fn goodbye(&mut self) {
        // Best effort only: never wait for writes or linger on the render thread.
        let _ = self.send(Packet::Leave).and_then(|_| self.flush());
    }

    pub fn shutdown(&self) {
        let _ = self.socket.shutdown(std::net::Shutdown::Both);
    }
    pub fn drained(&self) -> bool {
        self.tx.is_empty()
    }
    /// Bulk data waits here instead of filling the buffer to `CONGESTED`.
    pub fn roomy(&self) -> bool {
        self.tx.len() < BUFFER / 2
    }

    pub fn new(socket: TcpStream) -> Result<Self, Failure> {
        socket.set_nonblocking(true).map_err(|_| CLOSED)?;
        socket.set_nodelay(true).map_err(|_| CLOSED)?;
        Ok(Self { socket, rx: Vec::new(), tx: Vec::new(), last: Instant::now() })
    }

    // At most one socket read and write per pump. Partial messages survive frames.
    pub fn read(&mut self) -> Result<(), Failure> {
        if self.last.elapsed() > Duration::from_secs(3) {
            return Err(TIMED_OUT);
        }
        self.read_available()
    }

    pub fn read_available(&mut self) -> Result<(), Failure> {
        let mut bytes = [0; 4096];
        if self.rx.len() + bytes.len() > BUFFER {
            return Err(INVALID);
        }
        match self.socket.read(&mut bytes) {
            Ok(0) => return Err(CLOSED),
            Ok(n) => self.rx.extend_from_slice(&bytes[..n]),
            Err(e) if e.kind() == ErrorKind::WouldBlock => (),
            Err(_) => return Err(CLOSED),
        }
        Ok(())
    }

    pub fn next(&mut self) -> Result<Option<Packet>, Failure> {
        let mut b = self.rx.as_slice();
        let Some(len) = u16::dec(&mut b) else { return Ok(None) };
        if !(1..=PACKET).contains(&(len as usize)) {
            return Err(INVALID);
        }
        let Some(mut body) = b.get(..len as usize) else { return Ok(None) };
        let packet = Packet::dec(&mut body).ok_or(INVALID)?;
        self.rx.drain(..2 + len as usize);
        self.last = Instant::now();
        Ok(Some(packet))
    }

    pub fn send(&mut self, packet: Packet) -> Result<(), Failure> {
        if self.tx.len() + PACKET + 2 > BUFFER {
            return Err(CONGESTED);
        }
        let at = self.tx.len();
        self.tx.extend([0, 0]);
        packet.enc(&mut self.tx);
        let len = self.tx.len() - at - 2;
        if len > PACKET {
            return Err(INVALID);
        }
        self.tx[at..at + 2].copy_from_slice(&(len as u16).to_le_bytes());
        Ok(())
    }

    pub fn flush(&mut self) -> Result<(), Failure> {
        if self.tx.is_empty() {
            return Ok(());
        }
        match self.socket.write(&self.tx) {
            Ok(0) => return Err(CLOSED),
            Ok(n) => {
                self.tx.drain(..n);
            }
            Err(e) if e.kind() == ErrorKind::WouldBlock => (),
            Err(_) => return Err(CLOSED),
        }
        Ok(())
    }
}

#[test]
fn hand_sales_and_draft_markers_validate_every_wire_value() {
    for value in 0..=u8::MAX {
        for cmd in [Cmd::SellHand { card: value }, Cmd::MarkDraft { mask: value }, Cmd::RefreshLocked { mask: value }] {
            let mut bytes = vec![];
            write_cmd(cmd, &mut bytes);
            let valid = matches!(cmd, Cmd::SellHand { .. }) || value >> OFFER_SIZE == 0 && value.count_ones() <= DRAFT_LIMIT;
            assert_eq!(read_cmd(&mut bytes.as_slice()), valid.then_some(cmd));
            assert_eq!(read_cmd(&mut &bytes[..1]), None);
        }
    }
}

#[test]
fn pact_command_only_transmits_a_valid_slot() {
    for index in 0..=u8::MAX {
        let cmd = Cmd::Pact { index };
        let mut encoded = Vec::new();
        write_cmd(cmd, &mut encoded);
        assert_eq!(encoded, [17, index]);
        assert_eq!(read_cmd(&mut encoded.as_slice()), (index < 3).then_some(cmd));
    }
    assert_eq!(read_cmd(&mut &[17][..]), None);
}

#[test]
fn incomplete_frame_waits_but_does_not_renew_timeout() {
    use std::net::{Ipv4Addr, TcpListener};
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
    let _guest = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
    let mut link = Channel::new(listener.accept().unwrap().0).unwrap();
    let hello = Packet::Hello { version: 42, host_seed: None, ticket: [1; 16] };
    let mut body = vec![];
    hello.enc(&mut body);
    link.rx.extend((body.len() as u16).to_le_bytes());
    let initial = link.last;
    for byte in body {
        assert!(link.next().unwrap().is_none());
        assert_eq!(initial, link.last);
        link.rx.push(byte);
    }
    assert_eq!(link.next().unwrap(), Some(hello));
    link.last -= Duration::from_secs(11);
    assert!(link.read_available().is_ok(), "the result screen may be idle");
    assert!(link.read().unwrap_err().contains("超时"));
}
