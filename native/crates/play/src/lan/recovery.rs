//! Resume the live session only. Neither side accepts a remote snapshot, restarts
//! the simulation, or resubmits an input. Keep the original deadline across retries.
use super::*;

const WINDOW: Duration = Duration::from_secs(30);
const ATTEMPT: Duration = Duration::from_secs(3);
const BACKOFF: Duration = Duration::from_millis(750);
const EXPIRED: &str = "重连超时，本局已结束";

pub(super) struct Recovery {
    deadline: Instant,
    next: Instant,
    dial: Option<JoinHandle<io::Result<TcpStream>>>,
    attempt: Option<Attempt>,
}

// Only reveal the guest ticket after verifying the old host. These are private
// LAN bearer tickets, not encryption: both processes must still be running.
#[derive(Clone, Copy)]
enum Stage {
    HostRoom,
    HostTicket,
    HostCheck,
    HostGo,
    GuestProof,
    GuestReplay(usize),
    GuestGo,
}

struct Attempt {
    link: Channel,
    stage: Stage,
    started: Instant,
}

impl Recovery {
    pub fn new() -> Self {
        let now = Instant::now();
        Self { deadline: now + WINDOW, next: now, dial: None, attempt: None }
    }

    pub fn status(&self, me: Side) -> LanStatus {
        let left = self.deadline.saturating_duration_since(Instant::now());
        LanStatus::Reconnecting { seconds: left.as_millis().div_ceil(1000).max(1) as u8, host: me == Side::Plants }
    }

    pub fn retry(&mut self) {
        self.next = Instant::now();
    }

    #[cfg(test)]
    pub fn expire(&mut self) {
        self.deadline = Instant::now();
    }

    pub fn leave(&mut self) {
        if let Some(a) = &mut self.attempt
            && a.authenticated()
        {
            a.link.goodbye();
        }
    }

    fn connect(&mut self, peer: &Peer, listener: Option<&TcpListener>, seed: u64) -> Result<Option<Attempt>, Failure> {
        let now = Instant::now();
        let (socket, stage) = if let Some(listener) = listener {
            match listener.accept() {
                Ok((socket, std::net::SocketAddr::V4(addr))) if addr.ip() == peer.addr.ip() => (socket, Stage::HostRoom),
                Ok(_) => return Ok(None),
                Err(e) if e.kind() == ErrorKind::WouldBlock => return Ok(None),
                Err(_) => return Err("房间监听已中断，请重新创建"),
            }
        } else {
            if let Some(job) = &self.dial {
                if !job.is_finished() {
                    return Ok(None);
                }
                let job = self.dial.take().unwrap();
                let Ok(Ok(socket)) = job.join() else {
                    self.next = now + BACKOFF;
                    return Ok(None);
                };
                (socket, Stage::GuestProof)
            } else {
                if now >= self.next {
                    self.dial = Some(dial(peer.addr, ATTEMPT)?);
                }
                return Ok(None);
            }
        };
        let Ok(mut link) = Channel::new(socket) else {
            self.next = now + BACKOFF;
            return Ok(None);
        };
        if listener.is_none() {
            link.send(Packet::Rejoin { version: version(), seed })?;
        }
        Ok(Some(Attempt { link, stage, started: now }))
    }

    pub fn pump(&mut self, peer: &mut Peer, listener: Option<&TcpListener>, s: &mut Session) -> Result<bool, Failure> {
        if Instant::now() >= self.deadline {
            self.leave();
            return Err(EXPIRED);
        }
        if self.attempt.is_none() {
            self.attempt = self.connect(peer, listener, s.seed)?;
        }
        let Some(mut attempt) = self.attempt.take() else { return Ok(false) };
        match attempt.exchange(peer, s) {
            Ok(true) => {
                // The host has committed every tick through this one. Any other
                // queued commands, clicks and unacknowledged replies are stale.
                peer.link = attempt.link;
                peer.ack = s.ticks;
                peer.history.clear();
                peer.local = Sample::default();
                peer.remote = Sample::default();
                peer.replies.clear();
                peer.in_flight.clear();
                s.clock = 0.0;
                s.blend = 1.0;
                s.paused = false;
                s.steer = None;
                Ok(true)
            }
            Ok(false) => {
                self.attempt = Some(attempt);
                Ok(false)
            }
            Err(reason) if attempt.authenticated() && !matches!(reason, wire::CLOSED | wire::TIMED_OUT | wire::CONGESTED) => {
                if reason != LEFT {
                    attempt.link.goodbye();
                }
                Err(reason)
            }
            // A stranger, stale room, or another socket loss cannot reset the
            // deadline or end the match. The owner may still come back.
            Err(_) => {
                self.next = Instant::now() + BACKOFF;
                Ok(false)
            }
        }
    }
}

impl Attempt {
    fn authenticated(&self) -> bool {
        matches!(self.stage, Stage::HostCheck | Stage::HostGo | Stage::GuestReplay(_) | Stage::GuestGo)
    }

    fn exchange(&mut self, peer: &mut Peer, s: &mut Session) -> Result<bool, Failure> {
        if self.started.elapsed() >= ATTEMPT {
            return Err(wire::TIMED_OUT);
        }
        self.link.read()?;
        for _ in 0..8 {
            let Some(packet) = self.link.next()? else { break };
            self.stage = match (self.stage, packet) {
                (_, Packet::Leave) if self.authenticated() => return Err(LEFT),
                (Stage::HostRoom, Packet::Rejoin { version: tag, seed }) if tag == version() && seed == s.seed => {
                    self.link.send(Packet::Proof(peer.mine))?;
                    Stage::HostTicket
                }
                (Stage::GuestProof, Packet::Proof(ticket)) if ticket == peer.theirs => {
                    self.link.send(Packet::Recover { ticket: peer.mine, tick: s.ticks })?;
                    Stage::GuestReplay(0)
                }
                (Stage::HostTicket, Packet::Recover { ticket, tick }) if ticket == peer.theirs => {
                    self.stage = Stage::HostCheck;
                    if !(peer.ack..=s.ticks).contains(&tick) {
                        return Err(DESYNC);
                    }
                    for step in peer.history.iter().skip((tick - peer.ack) as usize) {
                        self.link.send(step.clone())?;
                    }
                    self.link.send(Packet::Check { tick: s.ticks, hash: s.game.hash() })?;
                    Stage::HostCheck
                }
                (Stage::GuestReplay(n), Packet::Step { tick, batch, hash }) if n < MAX_LAG && tick == s.ticks + 1 => {
                    // Advance only missing ticks. The UI reads the resulting Match
                    // (including battle stats), never a burst of historical FX.
                    let mut missed = Vec::new();
                    peer.replay(s, &batch, hash, &mut missed, &mut Vec::new())?;
                    s.remember_transitions(missed);
                    Stage::GuestReplay(n + 1)
                }
                (Stage::GuestReplay(_), Packet::Check { tick, hash }) => {
                    if tick != s.ticks || hash != s.game.hash() {
                        return Err(DESYNC);
                    }
                    self.link.send(Packet::Check { tick, hash })?;
                    Stage::GuestGo
                }
                (Stage::HostCheck, Packet::Check { tick, hash }) => {
                    if tick != s.ticks || hash != s.game.hash() {
                        return Err(DESYNC);
                    }
                    self.link.send(Packet::Go)?;
                    Stage::HostGo
                }
                (Stage::GuestGo, Packet::Go) => return Ok(true),
                _ => return Err(INVALID),
            };
        }
        self.link.flush()?;
        Ok(matches!(self.stage, Stage::HostGo) && self.link.drained())
    }
}
