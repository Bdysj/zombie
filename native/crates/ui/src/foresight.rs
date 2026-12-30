//! Previews computed ahead. The moment something is picked up, every place it could go is worked out on
//! background threads, the place under the pointer first, so changing cells only reads a finished answer.
//!
//! The trial layout is made by the rules themselves on a copy of the match; nothing here repeats a rule.

use crate::desk::{foe_id, to_cmd};
use crate::types::{Command, Held, Spot};
use sim::board::Side;
use sim::bots::light::LightPlan;
use sim::data::Rules;
use sim::game::Match;
use sim::preview::{Preview, preview_with_pacts};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Condvar, Mutex};

/// A thing in the hand and where it would go. None is the board as it stands.
pub type Trial = Option<(Held, Spot)>;

#[derive(Clone, Debug)]
pub struct Answer {
    /// None when the rules refuse the trial for good, for example a sealed unit dug up.
    pub preview: Option<Preview>,
    /// Interface number of each unit in `preview.units`.
    pub ids: Vec<u16>,
}

/// Runs one trial. What the player cannot pay for is shown all the same: looking is free.
pub fn try_out(r: &Rules, m: &Match, me: Side, trial: Trial) -> Answer {
    let mut m = m.clone();
    if let Some((held, at)) = trial {
        let p = &mut m.players[me.i()];
        (p.light, p.cap, p.ready) = (99, sim::board::COLS * sim::board::ROWS, false);
        let done = Command::of(held, at).and_then(|c| to_cmd(&m, me, &c)).is_some_and(|c| m.command(r, me, c, &mut vec![]).is_ok());
        if !done {
            return Answer { preview: None, ids: vec![] };
        }
    }
    let ids = Side::BOTH.into_iter().flat_map(|s| {
        let units = if s == me { &m.players[s.i()].units } else { &m.seen[s.i()] };
        units.iter().map(move |u| if s == me { u.id as u16 } else { foe_id(u.id) }).collect::<Vec<_>>()
    });
    let ids = ids.collect();
    let towers = [m.players[0].towers, m.players[1].towers];
    Answer { preview: Some(preview_with_pacts(r, &m.setup_seen_by(me), &towers, [LightPlan::Ace; 2], m.pact_picks())), ids }
}

struct Job { round: u64, trial: Trial, board: Arc<(Rules, Match, Side)> }

#[derive(Default)]
struct Queue { jobs: Mutex<(Vec<Job>, bool)>, bell: Condvar, round: AtomicU64 }

pub struct Foresight {
    queue: Arc<Queue>,
    answers: Mutex<Receiver<(u64, Trial, Answer)>>,
    /// Only answers from the current board revision.
    done: Vec<(Trial, Arc<Answer>)>,
    asked: Vec<Trial>,
    board: Option<Arc<(Rules, Match, Side)>>,
}

impl Foresight {
    pub fn new(threads: usize) -> Foresight {
        let queue = Arc::new(Queue::default());
        let (send, answers) = channel();
        for _ in 0..threads.max(1) {
            let (queue, send): (Arc<Queue>, Sender<_>) = (queue.clone(), send.clone());
            std::thread::Builder::new().name("foresight".into()).spawn(move || work(&queue, &send)).expect("a thread for previews");
        }
        Foresight { queue, answers: Mutex::new(answers), done: vec![], asked: vec![], board: None }
    }

    // A host echo or the other seat signing changes the forecast without a local hand action.
    pub(crate) fn pacts_changed(&self, m: &Match) -> bool {
        self.board.as_ref().is_some_and(|old| {
            old.1.players.iter().zip(&m.players).any(|(a, b)| a.pacts != b.pacts)
        })
    }

    /// The board changed: forget everything and look at the new one.
    pub fn renew(&mut self, r: &Rules, m: &Match, me: Side) {
        self.queue.round.fetch_add(1, Ordering::SeqCst);
        self.queue.jobs.lock().unwrap().0.clear();
        self.done.clear();
        self.asked.clear();
        self.board = Some(Arc::new((r.clone(), m.clone(), me)));
        self.ask([None]);
    }

    /// The last one asked for is answered first.
    pub fn ask(&mut self, trials: impl IntoIterator<Item = Trial>) {
        let Some(board) = &self.board else { return };
        let round = self.queue.round.load(Ordering::SeqCst);
        let mut jobs = self.queue.jobs.lock().unwrap();
        for trial in trials {
            if self.get(trial).is_some() {
                continue;
            }
            if self.asked.contains(&trial) {
                // Waiting already: move it to the front. Being worked on: nothing to do.
                let Some(i) = jobs.0.iter().position(|j| j.trial == trial) else { continue };
                let job = jobs.0.remove(i);
                jobs.0.push(job);
                continue;
            }
            self.asked.push(trial);
            jobs.0.push(Job { round, trial, board: board.clone() });
        }
        self.queue.bell.notify_all();
    }

    /// Takes in what has been finished. Call once per frame before the hands are updated.
    pub fn collect(&mut self) {
        let round = self.queue.round.load(Ordering::SeqCst);
        for (of, trial, a) in self.answers.get_mut().unwrap().try_iter() {
            if of == round {
                self.done.push((trial, Arc::new(a)));
            }
        }
    }

    pub fn get(&self, trial: Trial) -> Option<&Arc<Answer>> {
        self.done.iter().find(|d| d.0 == trial).map(|d| &d.1)
    }
}

impl Drop for Foresight {
    fn drop(&mut self) {
        self.queue.jobs.lock().unwrap().1 = true;
        self.queue.bell.notify_all();
    }
}

fn work(q: &Queue, send: &Sender<(u64, Trial, Answer)>) {
    loop {
        let job = {
            let mut jobs = q.jobs.lock().unwrap();
            loop {
                if jobs.1 {
                    return;
                }
                match jobs.0.pop() {
                    Some(j) => break j,
                    None => jobs = q.bell.wait(jobs).unwrap(),
                }
            }
        };
        if job.round != q.round.load(Ordering::SeqCst) {
            continue;
        }
        let (r, m, me) = &*job.board;
        if send.send((job.round, job.trial, try_out(r, m, *me, job.trial))).is_err() {
            return;
        }
    }
}
