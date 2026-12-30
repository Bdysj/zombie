//! Who is on the way to five stars, and who has got there. No outlines: the body itself is lit from inside (char.wesl). A
//! candidate fills with light from the feet up to the top with the time he has held, all nights together. When he falls it
//! stays behind on the ground. Five stars: the whole body, breathing slowly, in a soft glow. Both players see the same.
use super::Screen;
use bevy::prelude::*;
use play::{Session, field::Body, merge::Merges};
use sim::{Side, TPS, game::Phase as Stage};
use stage::{actor::Actor, look::{CELL, Look}, pointer::GameEye, quads::{Decals, Spark, Sparks}};
use std::{collections::BTreeMap, f32::consts::TAU};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum News { /** Has held long enough. */ Held, /** Fell; what he has held stays his. */ Kept }

pub(super) fn tint(side: Side) -> LinearRgba {
    if side == Side::Plants { LinearRgba::rgb(0.45, 1.0, 0.18) } else { LinearRgba::rgb(0.7, 0.35, 1.0) }
}
/// Light of a five-star: warm gold or dark red.
fn crown(side: Side) -> LinearRgba {
    if side == Side::Plants { LinearRgba::rgb(1.0, 0.62, 0.16) } else { LinearRgba::rgb(1.0, 0.08, 0.06) }
}
/// In a fight everything here is half as strong, or nobody can be seen for light.
const FIGHT: f32 = 0.5;
/// How long a candidate flashes when he is full.
const FULL: f32 = 0.6;

#[derive(Clone, Copy, PartialEq)]
enum Rank { Candidate(f32), Top }

/// What a body wears now, and whether he still stands.
fn rank(s: &Session, merges: &Merges, body: &Body) -> Option<(Rank, bool)> {
    let whole = s.rules.bud_time[0].max(1) as f32;
    if let Some(b) = s.battle() {
        let u = b.units.get(body.unit?)?;
        if u.alive() && !u.up() || u.star < 5 && !u.bud { return None; }
        if u.star == 5 { return u.up().then_some((Rank::Top, true)); }
        let run = if u.alive() && !b.over { s.blend } else { 0.0 };
        let part = if u.bud_safe { 1.0 } else if s.rules.bud_timed { (1.0 - (u.bud_left as f32 - run) / whole).clamp(0.0, 1.0) } else { b.tick as f32 / s.rules.dawn.max(1) as f32 };
        return Some((Rank::Candidate(part), u.alive()));
    }
    let f = s.visible(body.side).iter().find(|f| f.id == body.id)?;
    if body.star == 5 { return Some((Rank::Top, true)); }
    held(&s.rules, f).filter(|_| !merges.sealing(body.side, body.id)).map(|part| (Rank::Candidate(part), true))
}

/// How much of his time a candidate has already held, seen from the board or the bench; None for everybody else.
pub fn held(r: &sim::Rules, f: &sim::game::Fighter) -> Option<f32> {
    (f.star == 4 && (f.bud || f.fifth)).then(|| (f.torn as f32 * TPS as f32 / r.bud_time[0].max(1) as f32).min(1.0))
}

/// Since when somebody wears what he wears, and when he fell.
#[derive(Clone, Copy)]
pub struct Worn { top: bool, since: f32, fell: Option<f32> }

#[allow(clippy::too_many_arguments)]
pub fn halos(mut s: ResMut<Screen>, session: Res<Session>, merges: Res<Merges>, eye: Query<&Transform, With<GameEye>>, bodies: Query<(&Body, Option<&Actor>)>, mut worn: Local<BTreeMap<(Side, u32), Worn>>, mut look: ResMut<Look>, mut sparks: ResMut<Sparks>, mut decals: ResMut<Decals>) {
    let Ok(eye) = eye.single() else { return };
    let time = s.time;
    for (n, what) in std::mem::take(&mut s.buds) {
        let Some(u) = session.game.battle.as_ref().and_then(|b| b.units.get(n as usize)) else { continue };
        let g = session.unit_at(n as usize);
        match what {
            News::Held => s.held.push((n, time)),
            // Nothing flies away: the light gathers in the spot that stays.
            News::Kept => for i in 0..14 {
                let a = Vec2::from_angle(i as f32 / 14.0 * TAU);
                let out = Vec3::new(a.x, 0.35 * a.y, a.y) * 1.5;
                sparks.add(Spark { at: Vec3::new(g.x, 0.9, g.y) + out, speed: -out / 0.45, drag: 0.0, life: 0.45, size: 0.1, color: tint(u.side), ..default() });
            },
        }
    }
    let near = *eye.back();
    let fight = session.game.phase == Stage::Fight;
    // Violet is dark to the eye and needs more.
    let fill = |side: Side| if side == Side::Plants { LinearRgba::rgb(0.3, 0.95, 0.12) } else { LinearRgba::rgb(0.95, 0.36, 1.7) };
    let mut now = BTreeMap::new();
    let tops: Vec<Vec2> = bodies.iter().filter(|b| matches!(rank(&session, &merges, b.0), Some((Rank::Top, _)))).map(|b| b.0.ground).collect();
    for (body, actor) in &bodies {
        let slot = actor.map(|a| a.slot.value as usize);
        let Some((rank, stands)) = rank(&session, &merges, body) else {
            if let Some(i) = slot { look.units[i].full = 0.0; }
            continue;
        };
        let key = (body.side, body.id);
        let top = rank == Rank::Top;
        let mut w = worn.get(&key).copied().filter(|w| w.top == top && (w.fell.is_none() || !stands)).unwrap_or(Worn { top, since: time, fell: None });
        if !stands { w.fell.get_or_insert(time); }
        now.insert(key, w);
        // Comes up softly.
        let come = ((time - w.since) / 0.5).min(1.0);
        let high = (body.head.y - 0.12).clamp(0.8, 3.4);
        // Behind the body, so that only what reaches past it is seen.
        let behind = |part: f32| Vec3::new(body.head.x, high * part, body.head.z) - near * 0.55;
        let much = come * if fight { FIGHT } else { 1.0 };
        let (c, full, line) = match rank {
            Rank::Top => {
                // Shoulder to shoulder each takes back his own; himself he counts for one.
                let crowd: f32 = tops.iter().map(|p| ((1.1 * CELL - p.distance(body.ground)) / (0.4 * CELL)).clamp(0.0, 1.0)).sum::<f32>() - 1.0;
                let c = crown(body.side) * 0.78 * much * (1.0 / (1.0 + 0.45 * crowd.max(0.0))).max(0.35);
                let breath = 0.84 + 0.16 * (time * 1.9 + body.id as f32).sin();
                for (part, wide) in [(0.25, 0.62), (0.52, 0.78), (0.82, 0.6)] {
                    sparks.now.push(Spark { at: behind(part), size: high * wide, color: c * breath * 0.55, ..default() });
                }
                decals.light.spot(body.ground, 0.75 * high, c.with_alpha(0.32 * breath * much));
                (c, 1.0, 99.0)
            }
            Rank::Candidate(part) if stands => {
                let c = fill(body.side);
                let k = body.unit.and_then(|n| s.held.iter().find(|h| h.0 as usize == n)).and_then(|h| s.since(h.1, FULL)).map_or(0.0, |t| (t / FULL * std::f32::consts::PI).sin());
                if k > 0.0 { sparks.now.push(Spark { at: behind(0.5), size: high * 0.95, color: c * k, ..default() }); }
                // What is not filled yet stays as it is: that is how much is missing.
                if part >= 1.0 { (c * (much + 0.8 * k), 1.0, 99.0) } else { (c * much, 0.5, part * high) }
            }
            Rank::Candidate(part) => {
                // Fallen: his light lies on the spot for the rest of the night, the wider the more he had.
                let sunk = ((time - w.fell.unwrap_or(time)) / 0.55).min(1.0);
                decals.light.spot(body.ground, (0.5 + 0.7 * part) * sunk, tint(body.side).with_alpha(0.55 + 0.1 * (time * 1.9).sin()));
                (LinearRgba::BLACK, 0.0, 0.0)
            }
        };
        if let Some(i) = slot {
            let l = &mut look.units[i];
            (l.full, l.aura) = (full, [c.red, c.green, c.blue, line]);
        }
    }
    *worn = now;
}
