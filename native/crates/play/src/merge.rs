//! Two of the same name and star become one: the newcomer turns into a light, flies into the one that was there first,
//! and only then does that one grow. A chain plays one step after the other. The rules have done it all at once; this
//! works out the steps again and checks that they lead to the very board the rules made. Only the picture waits.
use crate::{Session, cell_ground};
use bevy::prelude::*;
use sim::{Phase, Side, game::Fighter};
use stage::{pointer::Pointer, quads::{Decals, Spark, Sparks}};
use std::collections::VecDeque;

/// Seconds for one step of a chain, and the part of it in which the light flies.
pub const EACH: f32 = 0.45;
const FLY: f32 = 0.26;

#[derive(Clone, Debug)]
struct Step { side: Side, to: u32, /** Stars before. */ was: u8, /** It becomes a candidate for five stars instead of growing. */ seal: bool, /** Who melts into it; None: a card or a crystal. */ who: Option<Fighter>, from: Vec2 }

/// Steps still to be shown; the first one is playing.
#[derive(Resource, Default)]
pub struct Merges { queue: VecDeque<Step>, t: f32, landed: bool, last: [Vec<Fighter>; 2], night: u8, me: Option<Side> }
impl Merges {
    fn ahead(&self) -> impl Iterator<Item = &Step> { self.queue.iter().skip(self.landed as usize) }
    /// Stars to show while it still waits for its light. None: as the rules say.
    pub fn star(&self, side: Side, id: u32) -> Option<u8> { self.ahead().find(|x| x.side == side && x.to == id).map(|x| x.was) }
    /// Will be a candidate as soon as its light arrives.
    pub fn sealing(&self, side: Side, id: u32) -> bool { self.ahead().any(|x| x.side == side && x.to == id && x.seal) }
    /// Those the rules have already taken off the board and whose turn has not come.
    pub fn waiting(&self) -> impl Iterator<Item = (Side, &Fighter)> { self.queue.iter().skip(1).filter_map(|x| Some((x.side, x.who.as_ref()?))) }
    pub fn playing(&self) -> bool { !self.queue.is_empty() }
}

fn grow(side: Side, u: &mut Fighter, who: Option<Fighter>, blooms: bool, out: &mut Vec<Step>) {
    let was = u.star;
    let seal = u.star == 4 && !blooms;
    if seal { (u.fifth, u.bud) = (true, true); } else { u.star += 1; }
    out.push(Step { side, to: u.id, was, seal, from: cell_ground(who.map_or(u.cell, |w| w.cell), side), who });
}

/// The way the rules melt a board together, written down step by step.
fn melt(side: Side, units: &mut Vec<Fighter>, blooms: bool, out: &mut Vec<Step>) {
    loop {
        let open = |u: &Fighter| u.star < 5 && !u.bud && !u.fifth;
        let pair = (0..units.len()).flat_map(|a| (a + 1..units.len()).map(move |b| (a, b))).find(|(a, b)| { let (a, b) = (&units[*a], &units[*b]); a.kind == b.kind && a.star == b.star && open(a) && open(b) });
        let Some((a, b)) = pair else { return };
        let (stay, go) = if units[a].id < units[b].id { (a, b) } else { (b, a) };
        let who = units[go];
        grow(side, &mut units[stay], Some(who), blooms, out);
        units.remove(go);
    }
}

fn same(a: &[Fighter], b: &[Fighter]) -> bool { a.len() == b.len() && a.iter().zip(b).all(|(a, b)| (a.id, a.star, a.bud) == (b.id, b.star, b.bud)) }

/// A card or a crystal went into somebody. None: something else happened.
fn played(side: Side, before: &[Fighter], after: &[Fighter], blooms: bool) -> Option<Vec<Step>> {
    (0..before.len()).filter(|n| before[*n].star < 5 && !before[*n].bud).find_map(|n| {
        let (mut units, mut out) = (before.to_vec(), vec![]);
        grow(side, &mut units[n], None, blooms, &mut out);
        melt(side, &mut units, blooms, &mut out);
        same(&units, after).then_some(out)
    })
}

/// A new night: who lasted blooms, the small ones grow with the cards, then equals melt.
fn dawn(side: Side, before: &[Fighter], after: &[Fighter], level: u8, blooms: bool) -> Option<Vec<Step>> {
    let (mut units, mut out) = (before.to_vec(), vec![]);
    for u in &mut units {
        if u.bud { (u.bud, u.fifth, u.star) = (false, false, 5); }
        u.star = u.star.max(level);
        u.bud |= u.fifth && u.star == 4;
    }
    melt(side, &mut units, blooms, &mut out);
    same(&units, after).then_some(out)
}

/// Notices what has melted and plays it.
pub fn watch(mut m: ResMut<Merges>, s: Res<Session>, pointer: Res<Pointer>, time: Res<Time>, mut sparks: ResMut<Sparks>, mut decals: ResMut<Decals>) {
    let m = &mut *m;
    let night = s.game.night;
    if s.phase() == Phase::Plan && m.me == Some(s.me) {
        for side in Side::BOTH {
            let (now, last) = (s.visible(side), &m.last[side.i()]);
            if now == &last[..] { continue; }
            let p = &s.game.players[side.i()];
            let steps = if night == m.night + 1 { dawn(side, last, now, p.level, p.blooms) } else if night == m.night && side == s.me { played(side, last, now, p.blooms) } else { None };
            match steps {
                Some(mut v) => {
                    // The card comes from the hand that let go of it.
                    if let (Some(x), Some(g)) = (v.first_mut().filter(|x| x.who.is_none()), pointer.ground) { x.from = g; }
                    m.queue.extend(v);
                }
                // Taken back or dug up: nothing old may play on. Somebody who only walked changes nothing.
                None if !same(last, now) => m.queue.retain(|x| x.side != side),
                None => {}
            }
        }
    } else {
        m.queue.clear();
    }
    (m.me, m.night, m.last) = (Some(s.me), night, Side::BOTH.map(|x| s.visible(x).to_vec()));
    if m.queue.is_empty() { (m.t, m.landed) = (0.0, false); return; }
    m.t += time.delta_secs();
    if m.t >= EACH { m.queue.pop_front(); (m.t, m.landed) = (m.t - EACH, false); }
    let Some(x) = m.queue.front() else { return };
    let Some(cell) = s.visible(x.side).iter().find(|u| u.id == x.to).or_else(|| m.waiting().map(|w| w.1).find(|u| u.id == x.to)).map(|u| u.cell) else { return };
    let to = cell_ground(cell, x.side);
    let c = if x.side == Side::Plants { LinearRgba::rgb(0.65, 1.0, 0.3) } else { LinearRgba::rgb(0.75, 0.45, 1.0) };
    let gold = LinearRgba::rgb(1.0, 0.85, 0.45);
    let k = (m.t / FLY).min(1.0);
    if k < 1.0 {
        let on = |k: f32| { let e = k * k * (3.0 - 2.0 * k); let g = x.from.lerp(to, e); Vec3::new(g.x, 0.75 + 4.4 * e * (1.0 - e), g.y) };
        let at = on(k);
        sparks.now.push(Spark { at, size: 0.55, color: c, ..default() });
        sparks.now.push(Spark { at, size: 0.26, color: gold * 1.4, ..default() });
        for i in 1..9 { let p = on((k - i as f32 * 0.05).max(0.0)); sparks.now.push(Spark { at: p, size: 0.36 - 0.03 * i as f32, color: c * (1.0 - i as f32 * 0.1), ..default() }); }
        for _ in 0..2 { let j = Vec3::new(sparks.chance() - 0.5, sparks.chance() - 0.5, sparks.chance() - 0.5); sparks.add(Spark { at: at + j * 0.3, speed: j * 1.4, life: 0.45, size: 0.09, color: gold, ..default() }); }
        decals.light.spot(to, 0.7 + 0.4 * k, c.with_alpha(0.5 * k));
        decals.light.ring(to, 1.5 - 0.8 * k, 0.07, gold.with_alpha(k));
        if x.who.is_some() { decals.light.ring(x.from, 0.5 * (1.0 - k), 0.08, c.with_alpha(1.0 - k)); }
    } else if !m.landed {
        // From here the body itself draws in and bursts into its new shape.
        m.landed = true;
        let at = Vec3::new(to.x, 0.8, to.y);
        sparks.add(Spark { at, life: 0.25, size: 1.1, color: gold, ..default() });
        if x.seal { sparks.burst(at, Vec3::Y * 0.5, 34, 1.0, Spark { speed: Vec3::X * 3.4, fall: 2.0, life: 0.7, size: 0.09, color: c, ..default() }); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sim::{Cell, Rules, game::{Cmd, Match, Mode}, rng::Rng};
    /// Whatever melts in the rules is explained to the last star, and a chain is seen as a chain.
    #[test]
    fn every_merge_is_explained() {
        let r = Rules::default();
        let (mut cards, mut dawns, mut chains, mut back) = (0, 0, 0, 0);
        for seed in 0..40u64 {
            let mut rng = Rng::new(seed);
            let mut m = Match::new(&r, seed, crate::small_decks(), Mode::COMPUTER, &mut vec![]);
            for _ in 0..12 {
                for side in Side::BOTH {
                    let shown = m.players[side.i()].shown.len();
                    if shown > 0 {
                        let mask = (1 << shown.min(sim::game::DRAFT_LIMIT as usize)) - 1;
                        m.command(&r, side, Cmd::Draft { mask }, &mut vec![]).unwrap();
                    }
                    for _ in 0..14 {
                        let before = m.players[side.i()].units.clone();
                        let hand = m.players[side.i()].hand.len();
                        if hand == 0 { break; }
                        let cell = Cell::new(rng.below(sim::board::COLS as usize) as u8 + 1, rng.below(sim::board::ROWS as usize) as u8 + 1);
                        if m.command(&r, side, Cmd::Play { card: rng.below(hand) as u8, cell }, &mut vec![]).is_err() { continue; }
                        let after = &m.players[side.i()].units;
                        if after.len() > before.len() || after.iter().any(|u| before.iter().all(|b| b.id != u.id)) { assert!(played(side, &before, after, false).is_none()); continue; }
                        let v = played(side, &before, after, false).expect("a card melted");
                        cards += 1;
                        chains += (v.len() > 1) as usize;
                    }
                    // Off to the bench and back again: whoever meets his twin there melts like a card.
                    for _ in 0..4 {
                        let cell = Cell::new(rng.below(sim::board::COLS as usize) as u8 + 1, rng.below(sim::board::ROWS as usize) as u8 + 1);
                        let _ = m.command(&r, side, Cmd::Recall { cell }, &mut vec![]);
                        let before = m.players[side.i()].units.clone();
                        if m.command(&r, side, Cmd::Return { bench: 0, cell }, &mut vec![]).is_err() { continue; }
                        let after = &m.players[side.i()].units;
                        if after.iter().any(|u| before.iter().all(|b| b.id != u.id)) { continue; }
                        assert!(played(side, &before, after, false).is_some_and(|v| !v.is_empty()), "somebody from the bench melted");
                        back += 1;
                    }
                    let _ = m.command(&r, side, Cmd::Ready, &mut vec![]);
                }
                // A new candidate calls the other side back.
                for side in Side::BOTH { m.command(&r, side, Cmd::Ready, &mut vec![]).unwrap(); }
                let night = m.night;
                let mut before = Side::BOTH.map(|s| m.players[s.i()].units.clone());
                while m.night == night && m.phase != Phase::Over { before = Side::BOTH.map(|s| m.players[s.i()].units.clone()); m.step(&r, &Default::default(), &mut vec![]); }
                if m.phase == Phase::Over { break; }
                for side in Side::BOTH { let p = &m.players[side.i()]; let v = dawn(side, &before[side.i()], &p.units, p.level, false).expect("a dawn"); dawns += (!v.is_empty()) as usize; chains += (v.len() > 1) as usize; }
            }
        }
        println!("{cards} cards, {dawns} dawns, {chains} chains, {back} from the bench");
        assert!(cards > 50 && dawns > 5 && chains > 5, "{cards} {dawns} {chains}");
    }
}
