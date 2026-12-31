//! The room plays by the host's numbers. Between the handshake and the first tick the
//! guest borrows them for this match only: nothing is written to disk, and its own
//! session, rules included, comes back when it leaves.
use super::*;
use crate::fingerprint;
use sim::{Rules, tactics::Config};

const LIMIT: usize = 1 << 20; // Same as the editor accepts.
const PART: usize = 1000;
const WINDOW: Duration = Duration::from_secs(10);

pub(super) struct Deal {
    pub link: Channel,
    pub addr: SocketAddrV4,
    pub me: Side,
    pub seed: u64,
    pub mine: Ticket,
    pub theirs: Ticket,
    since: Instant,
    /// Host: the config was asked for. Guest: the fingerprint it must have.
    expect: Option<u64>,
    /// Host: what is still to be sent, last byte first. Guest: what has arrived.
    config: Vec<u8>,
}

impl Deal {
    pub fn new(mut link: Channel, me: Side, seed: u64, [mine, theirs]: [Ticket; 2], local: &Rules) -> Result<Self, Failure> {
        let addr = link.peer()?;
        if me == Side::Plants {
            link.send(Packet::Profile(fingerprint(local)))?;
            link.flush()?;
        }
        Ok(Self { link, addr, me, seed, mine, theirs, since: Instant::now(), expect: None, config: vec![] })
    }

    /// The rules of the match, once both seats hold the same ones.
    pub fn pump(&mut self, local: &Rules) -> Result<Option<Rules>, Failure> {
        if self.since.elapsed() > WINDOW {
            return Err(wire::TIMED_OUT);
        }
        // One read is 4 KB; several per frame keep a normal profile well under a second.
        for _ in 0..8 {
            self.link.read_available()?;
            while let Some(packet) = self.link.next()? {
                if let Some(rules) = self.take(packet, local)? {
                    self.link.flush()?;
                    return Ok(Some(rules));
                }
            }
        }
        while self.me == Side::Plants && !self.config.is_empty() && self.link.roomy() {
            let keep = self.config.len().saturating_sub(PART);
            let mut bytes = self.config.split_off(keep);
            bytes.reverse();
            self.link.send(Packet::Part { last: keep == 0, bytes })?;
        }
        self.link.flush()?;
        Ok(None)
    }

    fn take(&mut self, packet: Packet, local: &Rules) -> Result<Option<Rules>, Failure> {
        match (self.me, packet) {
            (Side::Plants, Packet::Want) if self.expect.is_none() => {
                self.expect = Some(fingerprint(local));
                self.config = local.tactics.json().into_bytes();
                self.config.reverse();
                Ok(None)
            }
            (Side::Plants, Packet::Ready) if self.config.is_empty() => Ok(Some(local.clone())),
            (Side::Zombies, Packet::Profile(tag)) if self.expect.is_none() => {
                if tag == fingerprint(local) {
                    self.link.send(Packet::Ready)?;
                    return Ok(Some(local.clone()));
                }
                self.expect = Some(tag);
                self.link.send(Packet::Want)?;
                Ok(None)
            }
            (Side::Zombies, Packet::Part { last, bytes }) if self.expect.is_some() => {
                self.config.extend(bytes);
                if self.config.len() > LIMIT {
                    return Err(INVALID);
                }
                if !last {
                    return Ok(None);
                }
                // The same checks as for a local file, so a peer cannot smuggle in odd numbers.
                let text = std::str::from_utf8(&self.config).map_err(|_| INVALID)?;
                let rules = Config::parse(text).and_then(|c| c.rules()).map_err(|_| INVALID)?;
                if self.expect != Some(fingerprint(&rules)) {
                    return Err(INVALID);
                }
                self.link.send(Packet::Ready)?;
                Ok(Some(rules))
            }
            (_, Packet::Leave) => Err(LEFT),
            _ => Err(INVALID),
        }
    }
}
