//! The computer player of the rules crate. It thinks on a worker thread, so a long thought never costs a frame.
use crate::Session;
use bevy::tasks::{AsyncComputeTaskPool, Task, block_on, poll_once};
use sim::{Battle, Input, Rules, Side, bots::planner::Bot as Mind, game::{Match, MatchEvent, Phase}, rng::Rng};

pub struct Bot { mind: Mind, rng: Rng, thought: Option<Task<(Match, Vec<MatchEvent>, Rng)>>, at_once: bool }
impl Bot {
    /// `at_once` thinks inside the step; for runs that must repeat exactly.
    pub fn new(mind: Mind, seed: u64, at_once: bool) -> Bot { Bot { mind, rng: Rng::new(seed), thought: None, at_once } }
    /// The match was changed under it: drop what it was thinking about.
    pub(crate) fn forget(&mut self) { self.thought = None; }
    pub fn hand(&self, r: &Rules, b: &Battle, side: Side) -> Input { self.mind.hand(r, b, side) }
    pub fn start(&self, b: &mut Battle, side: Side) { self.mind.light(side).start(b, side); }
    pub(crate) fn plan(&mut self, s: &mut Session, side: Side, out: &mut Vec<MatchEvent>) {
        if s.game.phase != Phase::Plan { self.thought = None; return; } if s.game.players[side.i()].ready { return; }
        if self.at_once { self.mind.plan(&s.rules, &mut s.game, side, &mut self.rng, out); return; }
        match &mut self.thought {
            None => { let (mind, r, mut m, mut rng) = (self.mind, s.rules.clone(), s.game.clone(), self.rng.clone()); self.thought = Some(AsyncComputeTaskPool::get().spawn(async move { let mut ev = Vec::new(); mind.plan(&r, &mut m, side, &mut rng, &mut ev); (m, ev, rng) })); }
            Some(t) => if let Some((m, ev, rng)) = block_on(poll_once(t)) {
                // planning touches only its own side, so taking that side over is all there is to do
                self.thought = None; self.rng = rng; let foe = side.foe().i(); s.game.players[side.i()] = m.players[side.i()].clone();
                if ev.iter().any(|e| matches!(e, MatchEvent::Sealed { .. })) && std::mem::take(&mut s.game.players[foe].ready) { out.push(MatchEvent::CalledBack { side: side.foe() }); } out.extend(ev);
            },
        }
    }
}
