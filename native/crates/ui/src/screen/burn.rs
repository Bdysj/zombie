//! Burnt through: whoever stays in the light of the other side is hurt more and more. The sight around him closes and
//! turns from orange to white heat, light breaks out of his body, and once it is complete he flashes. The light of the
//! enemy on one of mine looks the same in the colour of the enemy.
use super::{Screen, halo::tint};
use bevy::prelude::*;
use play::{Session, field::Body};
use sim::{Side, battle::Unit};
use stage::{actor::Actor, look::Look, pointer::GameEye, quads::{Decals, Spark, Sparks}};
use std::collections::BTreeMap;

/// How long the flash takes.
const FLASH: f32 = 0.35;

/// 0 to 1, smooth between two steps.
pub fn part(s: &Session, u: &Unit) -> f32 {
    let whole = s.rules.expose_steps.max(1) as f32;
    if u.exposed <= 0 { return 0.0; }
    if u.exposed >= s.rules.expose_steps { return 1.0; }
    let way = if u.marked { 1.0 } else { -whole / sim::TPS as f32 };
    ((u.exposed as f32 + way * (s.blend - 1.0)) / whole).clamp(0.0, 1.0)
}

/// Colour of the light of `by` after `k` of the way.
pub fn heat(by: Side, me: Side, k: f32) -> LinearRgba {
    let mix = |a: LinearRgba, b: LinearRgba, k: f32| a * (1.0 - k) + b * k;
    if by != me { return mix(tint(by), LinearRgba::rgb(1.0, 1.0, 1.0), 0.6 * k * k); }
    let (cold, warm, white) = (LinearRgba::rgb(1.0, 0.24, 0.02), LinearRgba::rgb(1.0, 0.6, 0.16), LinearRgba::rgb(1.0, 0.96, 0.84));
    if k < 0.5 { mix(cold, warm, k * 2.0) } else { mix(warm, white, k * 2.0 - 1.0) }
}

#[allow(clippy::too_many_arguments)]
pub fn burns(s: Res<Screen>, session: Res<Session>, eye: Query<&Transform, With<GameEye>>, bodies: Query<(&Body, Option<&Actor>)>, mut look: ResMut<Look>, mut full: Local<BTreeMap<usize, f32>>, mut sparks: ResMut<Sparks>, mut decals: ResMut<Decals>) {
    // The cracks are in the skin, drawn by the paint of the character itself: nothing hangs in front of him.
    for actor in bodies.iter().filter_map(|b| b.1) { look.units[actor.slot.value as usize].crack = [0.0; 4]; }
    let (Ok(eye), Some(b)) = (eye.single(), session.battle()) else { full.clear(); return };
    let up = *eye.up();
    full.retain(|n, _| b.units.get(*n).is_some_and(|u| u.up() && u.exposed >= session.rules.expose_steps));
    for (body, actor) in &bodies {
        let Some((n, u)) = body.unit.and_then(|n| Some((n, b.units.get(n)?))) else { continue };
        let k = part(&session, u);
        if k <= 0.0 || !u.up() { continue; }
        let c = heat(u.side.foe(), session.me, k);
        let high = body.head.y - 0.12;
        let beat = if k >= 1.0 { 0.85 + 0.15 * (s.time * 11.0).sin() } else { 1.0 };
        // The main light alone gets half way; the rest opens with every side light that has locked on.
        let open = k * (0.5 + 0.25 * b.beams_on(u.side.foe(), n).1 as f32).min(1.0);
        if let Some(a) = actor { look.units[a.slot.value as usize].crack = [c.red * 1.5 * beat, c.green * 1.5 * beat, c.blue * 1.5 * beat, open]; }

        if k >= 1.0 {
            let t = (s.time - *full.entry(n).or_insert(s.time)) / FLASH;
            if t < 1.0 {
                let left = (1.0 - t) * (1.0 - t);
                sparks.now.push(Spark { at: Vec3::new(body.head.x, 0.0, body.head.z) + up * 0.3 * high, size: 0.44 * high * (0.9 + 0.5 * t), color: c * 0.7 * left, ..default() });
                decals.light.ring(body.ground, 0.6 + 1.3 * t, 0.16 * (1.0 - t) + 0.02, c.with_alpha(1.0 - t));
            }
        }
    }
}
