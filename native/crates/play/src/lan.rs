//! Two human seats, one clock. The guest never predicts a command or steps on
//! its own clock. It replies once per host tick; only the host assembles ticks.
mod deal;
mod discovery;
mod recovery;
#[cfg(test)]
mod tests;
mod wire;

use crate::{Order, Refused, STEP, Session, small_decks};
use bevy::prelude::*;
use deal::Deal;
pub use discovery::RoomBrowser;
use recovery::Recovery;
use sim::{
    Input, MatchEvent, Phase, Side,
    codec::hash,
    game::{Cmd, Mode},
};
use std::{
    collections::VecDeque,
    io::{self, ErrorKind},
    net::{Ipv4Addr, SocketAddrV4, TcpListener, TcpStream},
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};
use wire::{Channel, MAX_PLANS, Packet, Sample, Ticket};

// Bound both unacknowledged game time (400 ms) and the entire replay buffer.
const MAX_LAG: usize = 12;
const LEFT: &str = "对方已离开对局";
const DESYNC: &str = "双方对局不同步，请重新连接";

pub const PORT: u16 = 47631;
// Shared by discovery and TCP. Bump for incompatible wire or simulation changes.
const PROTOCOL: u8 = 10;
const INVALID: &str = "收到无效的联机数据";
const INCOMPATIBLE: &str = "游戏版本不同，请双方更新到同一版本";
const CONNECT_FAILED: &str = "连接失败，请检查房主地址和网络";
type Failure = &'static str;

#[derive(Message, Clone, Debug)]
pub enum LanRequest {
    Host,
    Join(String),
    Retry,
    Leave,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub enum LanStatus {
    #[default]
    Idle,
    Hosting(String),
    Connecting(String),
    Playing,
    Reconnecting {
        seconds: u8,
        host: bool,
    },
    Error(String),
}

#[derive(Resource, Default)]
pub struct Lan {
    status: LanStatus,
    state: Option<State>,
    // Keep the original server port bound during play; a retry is never a new match.
    listener: Option<TcpListener>,
    recovery: Option<Recovery>,
    // Keep the whole offline session, including bot state, pause and rewind.
    offline: Option<Box<Session>>,
}

enum State {
    Listening(discovery::Room),
    Connecting(JoinHandle<io::Result<TcpStream>>),
    Handshake(Channel, Option<u64>, Ticket),
    Dealing(Deal),
    Playing(Peer),
}

fn dial(addr: SocketAddrV4, timeout: Duration) -> Result<JoinHandle<io::Result<TcpStream>>, Failure> {
    thread::Builder::new()
        .name("garden-lan".into())
        .spawn(move || TcpStream::connect_timeout(&addr.into(), timeout))
        .map_err(|_| CONNECT_FAILED)
}

fn local(ip: Ipv4Addr) -> bool {
    ip.is_private() || ip.is_link_local() || ip.is_loopback()
}

fn address(text: &str) -> Result<SocketAddrV4, Failure> {
    let text = text.trim();
    text.parse::<SocketAddrV4>()
        .ok()
        .or_else(|| text.parse().ok().map(|ip| SocketAddrV4::new(ip, PORT)))
        .filter(|a| a.port() != 0 && local(*a.ip()))
        .ok_or("请填写局域网地址和有效端口")
}

pub fn valid_address(text: &str) -> bool {
    address(text).is_ok()
}

/// The program only: a different profile is fine, because the guest borrows the host's.
fn version() -> u64 {
    static VERSION: std::sync::OnceLock<u64> = std::sync::OnceLock::new();
    *VERSION.get_or_init(|| {
        let built_in = crate::fingerprint(&sim::Rules::default());
        hash(format!("Night-LAN/{PROTOCOL} {built_in} {:?}", small_decks()).as_bytes())
    })
}

pub(super) fn requests(mut messages: MessageReader<LanRequest>, mut lan: ResMut<Lan>, mut s: ResMut<Session>) {
    for request in messages.read() {
        lan.request(request, &mut s);
    }
}

impl Lan {
    pub fn status(&self) -> &LanStatus {
        &self.status
    }

    pub fn plan_pending(&self) -> bool {
        self.recovery.is_some()
            || matches!(&self.state, Some(State::Playing(p)) if p.local.plans.iter().chain(&p.in_flight)
                .any(|cmd| !matches!(cmd, Cmd::MarkDraft { .. })))
    }

    fn request(&mut self, request: &LanRequest, s: &mut Session) {
        if matches!(request, LanRequest::Leave) {
            if let Some(recovery) = &mut self.recovery {
                recovery.leave();
            } else if let Some(State::Playing(p)) = &mut self.state {
                p.link.goodbye();
            }
            if let Some(offline) = self.offline.take() {
                *s = *offline;
            }
            *self = Self::default();
            return;
        }
        if let LanRequest::Retry = request {
            if let Some(recovery) = &mut self.recovery {
                recovery.retry();
            }
            return;
        }
        if self.offline.is_some() || self.state.is_some() {
            return;
        }
        let started = match request {
            LanRequest::Host => self.host(SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, PORT)),
            LanRequest::Join(text) => self.join(text),
            LanRequest::Leave | LanRequest::Retry => unreachable!(),
        };
        if let Err(reason) = started {
            self.status = LanStatus::Error(reason.into());
        }
    }

    fn host(&mut self, addr: SocketAddrV4) -> Result<(), Failure> {
        let socket = TcpListener::bind(addr).map_err(|_| "创建失败，请检查端口是否被占用")?;
        socket.set_nonblocking(true).map_err(|_| "无法开始监听")?;
        let Ok(std::net::SocketAddr::V4(bound)) = socket.local_addr() else {
            return Err("无法读取房间地址");
        };
        self.listener = Some(socket);
        self.listen(bound);
        Ok(())
    }

    fn listen(&mut self, bound: SocketAddrV4) {
        let room = discovery::Room::new(bound);
        self.status = LanStatus::Hosting(room.addresses());
        self.state = Some(State::Listening(room));
    }

    fn join(&mut self, text: &str) -> Result<(), Failure> {
        let addr = address(text)?;
        // Only connect can wait. Leaving drops this handle without joining; the
        // result (and socket) cannot be delivered to any subsequent request.
        let dial = dial(addr, Duration::from_secs(5))?;
        self.status = LanStatus::Connecting(addr.to_string());
        self.state = Some(State::Connecting(dial));
        Ok(())
    }

    pub(super) fn queue(&mut self, order: Order) -> bool {
        if self.recovery.is_some() {
            return false;
        }
        let (Some(State::Playing(peer)), Order::Plan(cmd)) = (&mut self.state, order) else { return false };
        // A checkbox is not a purchase. Only its latest value this tick matters;
        // never replace a mark across a confirmation or a reroll.
        if matches!(cmd, Cmd::MarkDraft { .. })
            && let Some(last @ Cmd::MarkDraft { .. }) = peer.local.plans.last_mut()
        {
            *last = cmd;
            return true;
        }
        if peer.local.plans.len() + peer.in_flight.len() >= MAX_PLANS {
            return false;
        }
        peer.local.plans.push(cmd);
        true
    }

    pub(super) fn advance(&mut self, s: &mut Session, dt: f32, events: &mut Vec<MatchEvent>, denied: &mut Vec<Refused>) {
        if let Err(reason) = self.pump(s, dt, events, denied) {
            if self.recovery.is_none()
                && matches!(reason, wire::CLOSED | wire::TIMED_OUT | wire::CONGESTED)
                && let Some(State::Playing(peer)) = &mut self.state
                && (s.phase() != Phase::Over || peer.ack < s.ticks && s.me == Side::Plants)
            {
                peer.link.shutdown();
                s.paused = true;
                s.steer = None;
                let recovery = Recovery::new();
                self.status = recovery.status(s.me);
                self.recovery = Some(recovery);
                return;
            }
            if let Some(State::Playing(peer)) = &mut self.state {
                s.paused = true;
                if reason != LEFT {
                    peer.link.goodbye();
                }
            }
            self.listener = None;
            self.recovery = None;
            self.state = None;
            self.status = LanStatus::Error(reason.into());
        }
    }

    fn pump(&mut self, s: &mut Session, dt: f32, events: &mut Vec<MatchEvent>, denied: &mut Vec<Refused>) -> Result<(), Failure> {
        let (socket, seed) = match self.state.as_mut() {
            None => return Ok(()),
            Some(State::Listening(room)) => match self.listener.as_ref().ok_or(INVALID)?.accept() {
                Ok((socket, std::net::SocketAddr::V4(peer))) if local(*peer.ip()) => {
                    let seed = bevy::asset::uuid::Uuid::new_v4().as_u64_pair().0;
                    (socket, Some(seed))
                }
                Ok(_) => return Ok(()),
                Err(e) if e.kind() == ErrorKind::WouldBlock => {
                    if room.poll() {
                        self.status = LanStatus::Hosting(room.addresses());
                    }
                    return Ok(());
                }
                Err(_) => return Err("监听失败，请重新创建房间"),
            },
            Some(State::Connecting(job)) => {
                if !job.is_finished() {
                    return Ok(());
                }
                let Some(State::Connecting(job)) = self.state.take() else { unreachable!() };
                (job.join().ok().and_then(Result::ok).ok_or(CONNECT_FAILED)?, None)
            }
            Some(State::Handshake(link, seed, _)) => {
                link.flush()?;
                link.read()?;
                let Some(packet) = link.next()? else { return Ok(()) };
                if seed.is_some() && matches!(packet, Packet::Rejoin { .. }) {
                    let Ok(std::net::SocketAddr::V4(bound)) = self.listener.as_ref().ok_or(INVALID)?.local_addr() else {
                        return Err(INVALID);
                    };
                    self.listen(bound);
                    return Ok(());
                }
                let Packet::Hello { version: tag, host_seed, ticket: theirs } = packet else { return Err(INVALID) };
                if tag != version() {
                    return Err(INCOMPATIBLE);
                }
                if theirs == [0; 16] {
                    return Err(INVALID);
                }
                let (me, seed) = match (*seed, host_seed) {
                    (Some(n), None) => (Side::Plants, n),
                    (None, Some(n)) => (Side::Zombies, n),
                    _ => return Err(INVALID),
                };
                let Some(State::Handshake(link, _, mine)) = self.state.take() else { unreachable!() };
                self.state = Some(State::Dealing(Deal::new(link, me, seed, [mine, theirs], &s.rules)?));
                return Ok(());
            }
            Some(State::Dealing(deal)) => {
                let Some(rules) = deal.pump(&s.rules)? else { return Ok(()) };
                let Some(State::Dealing(Deal { link, addr, me, seed, mine, theirs, .. })) = self.state.take() else { unreachable!() };
                let online = Session::start(rules, seed, me, Mode::ONLINE, [None, None], events);
                // Leaving swaps this back, and with it the player's own rules.
                self.offline = Some(Box::new(std::mem::replace(s, online)));
                self.state = Some(State::Playing(Peer {
                    link,
                    addr,
                    mine,
                    theirs,
                    history: VecDeque::new(),
                    ack: 0,
                    local: Sample::default(),
                    remote: Sample::default(),
                    in_flight: VecDeque::new(),
                    replies: VecDeque::new(),
                }));
                self.status = LanStatus::Playing;
                return Ok(());
            }
            Some(State::Playing(peer)) => {
                if let Some(recovery) = &mut self.recovery {
                    if recovery.pump(peer, self.listener.as_ref(), s)? {
                        self.recovery = None;
                        self.status = LanStatus::Playing;
                    } else {
                        self.status = recovery.status(s.me);
                    }
                    return Ok(());
                }
                // Reject new players while the two established seats are healthy.
                if let Some(listener) = &self.listener {
                    let _ = listener.accept();
                }
                return peer.advance(s, dt, events, denied);
            }
        };
        let mut link = Channel::new(socket)?;
        let ticket = *bevy::asset::uuid::Uuid::new_v4().as_bytes();
        link.send(Packet::Hello { version: version(), host_seed: seed, ticket })?;
        link.flush()?;
        self.state = Some(State::Handshake(link, seed, ticket));
        Ok(())
    }
}

struct Peer {
    link: Channel,
    addr: SocketAddrV4,
    mine: Ticket,
    theirs: Ticket,
    history: VecDeque<Packet>,
    ack: u64,
    local: Sample,
    in_flight: VecDeque<Cmd>,
    remote: Sample,
    replies: VecDeque<Sample>,
}

impl Sample {
    // Continuous controls persist across ticks. A skill or flare is a pulse.
    fn take(&mut self) -> Sample {
        let sample = Sample { plans: std::mem::take(&mut self.plans), hand: self.hand };
        self.hand.cast = None;
        self.hand.ult = None;
        self.hand.flare = None;
        sample
    }

    // UI input arrives each render frame, even between simulation steps.
    fn point(&mut self, hand: Input) {
        self.hand = Input {
            cast: hand.cast.or(self.hand.cast),
            ult: hand.ult.or(self.hand.ult),
            flare: hand.flare.or(self.hand.flare),
            ..hand
        };
    }

    fn motion_only(&self) -> bool {
        self.plans.is_empty() && self.hand.cast.is_none() && self.hand.ult.is_none() && self.hand.flare.is_none()
    }
}

impl Peer {
    fn receive(&mut self, sample: Sample) -> Result<(), Failure> {
        // A hitch can deliver several replies together. Supersede old pointer
        // positions, never a command, button edge, or one-shot input.
        if let Some(last) = self.replies.back_mut()
            && last.motion_only()
            && last.hand.down == sample.hand.down
        {
            *last = sample;
        } else {
            if self.replies.len() >= 64 {
                return Err("输入延迟过高，请重新连接");
            }
            self.replies.push_back(sample);
        }
        Ok(())
    }

    fn advance(&mut self, s: &mut Session, dt: f32, events: &mut Vec<MatchEvent>, denied: &mut Vec<Refused>) -> Result<(), Failure> {
        // The result page has no heartbeat. Once the last tick is confirmed,
        // neither a long read of the report nor an idle opponent is a timeout.
        if s.phase() == Phase::Over && self.history.is_empty() {
            self.link.read_available()?;
            return match self.link.next()? {
                Some(Packet::Leave) => Err(LEFT),
                Some(_) => Err(INVALID),
                None => self.link.flush(),
            };
        }
        self.link.read()?;
        self.local.point(s.hand());
        // Even after a hitch, consume the bounded backlog and a possible Leave.
        for _ in 0..=MAX_LAG {
            let Some(packet) = self.link.next()? else { break };
            match (s.me, packet) {
                (_, Packet::Leave) => return Err(LEFT),
                (Side::Plants, Packet::Reply { tick, sample }) if tick == self.ack + 1 && tick <= s.ticks => {
                    self.ack = tick;
                    self.history.pop_front();
                    self.receive(sample)?;
                }
                (Side::Zombies, Packet::Step { tick, batch, hash }) if tick == s.ticks + 1 => {
                    self.replay(s, &batch, hash, events, denied)?;
                    s.clock = 0.0;
                    self.in_flight.extend(&self.local.plans);
                    self.link.send(Packet::Reply { tick, sample: self.local.take() })?;
                }
                _ => return Err(INVALID),
            }
        }
        s.clock += dt.min(0.1);
        if s.me == Side::Plants {
            while s.clock >= STEP && s.phase() != Phase::Over {
                if self.history.len() == MAX_LAG {
                    s.clock = 0.0;
                    break;
                }
                s.clock -= STEP;
                if let Some(next) = self.replies.pop_front() {
                    self.remote = next;
                }
                let batch = [self.local.take(), self.remote.take()];
                let hash = simulate(s, &batch, events, denied);
                let step = Packet::Step { tick: s.ticks, batch, hash };
                self.history.push_back(step.clone());
                self.link.send(step)?;
            }
        }
        if s.phase() == Phase::Over {
            s.clock = STEP;
        }
        s.blend = (s.clock / STEP).min(1.0);
        self.link.flush()
    }

    fn replay(
        &mut self,
        s: &mut Session,
        batch: &[Sample; 2],
        hash: Option<u64>,
        events: &mut Vec<MatchEvent>,
        denied: &mut Vec<Refused>,
    ) -> Result<(), Failure> {
        for &cmd in &batch[1].plans {
            if self.in_flight.pop_front() != Some(cmd) {
                return Err(INVALID);
            }
        }
        if simulate(s, batch, events, denied) != hash {
            return Err(DESYNC);
        }
        Ok(())
    }
}

fn simulate(s: &mut Session, batch: &[Sample; 2], events: &mut Vec<MatchEvent>, denied: &mut Vec<Refused>) -> Option<u64> {
    let mut hands = [Input::default(); 2];
    for side in Side::BOTH {
        let sample = &batch[side.i()];
        for &cmd in &sample.plans {
            if let Err(reason) = s.game.command(&s.rules, side, cmd, events)
                && side == s.me
            {
                denied.push(Refused(Order::Plan(cmd), reason));
            }
        }
        // The wire has no side selector. Hover may point to either army, but
        // abilities belong to their owner. Ignore stale unit IDs after a fight.
        let mut hand = sample.hand;
        if s.phase() == Phase::Fight
            && let Some(b) = s.battle()
        {
            let owns = |n: &u16| b.units.get(*n as usize).is_some_and(|u| u.side == side);
            hand.on = hand.on.filter(|n| (*n as usize) < b.units.len());
            hand.ult = hand.ult.filter(owns);
            hand.hold = hand.hold.filter(owns);
            hand.cast = hand.cast.filter(|(n, _)| owns(n));
        } else {
            hand = Input { mouse: hand.mouse, ..default() };
        }
        hands[side.i()] = hand;
    }
    s.simulate(hands, events);
    s.ticks.is_multiple_of(30).then(|| s.game.hash())
}
