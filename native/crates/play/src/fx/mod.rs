//! Looks of skills and ultimates. One file per side, one block per character, so that both can be worked on at the same time.
//! `field.rs` only reports that something happened; everything that is seen of it is drawn here. Nothing here changes the rules.
//!
//! Three ways to draw, all optional per character:
//! 1. `has` + `draw`: an effect that starts at a `Moment` and lives as long as `draw` returns true.
//! 2. `shot`: the look of a straight shot in flight, called every frame; false leaves it to the plain look.
//! 3. `follow`: a system of its own, every frame, for looks that hang on a state of the fight.
use bevy::prelude::*;
use sim::{Kind, Side, battle::Shot};
use stage::{pointer::Flow, quads::{Decals, Spark, Sparks}};

pub mod plants;
pub mod zombies;
pub mod workshop;

/// When an effect starts. The rules give the time; answer true in `has` for those the character draws itself.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Moment {
    /** The skill is being prepared and takes effect after `Act::wait` seconds. Dropped at once if it is broken off. Replaces the plain gold dust. */ Windup,
    /** The skill takes effect. Replaces the plain ring. */ Cast,
    /** A skill or an ultimate of this character has hit somebody at `to`; once for every victim. Comes on top of the plain hit, so keep it small. */ Strike,
    /** A shot of this character has burst at `to`, flying along `dir`. */ Burst,
    /** Entrance of a five-star ultimate. */ UltStart,
    /** One shot or launch of it. */ UltStroke,
    /** The last blow of an ultimate is being prepared along `dir` and falls after `Act::wait` seconds. The act goes on, so `draw` shows the blow as well. */ UltLast,
}

/// One effect on the field. Places are metres on the ground, `head` is the top of the one who does it.
#[derive(Clone, Copy, Debug)]
pub struct Act {
    pub kind: Kind, pub star: u8, pub moment: Moment,
    /** Who does it: index into `Battle::units`. */ pub unit: u16,
    pub from: Vec2, pub to: Vec2, pub dir: Vec2, pub head: Vec3,
    /** Mouth of the gun when it began, or the chest of those without one. The body may still be turning: see `Act::mouth`. */ pub muzzle: Vec3,
    /** Seconds from the beginning until the blow falls; 0 except for `Windup` and `UltLast`. */ pub wait: f32,
    /** Seconds since it began; 0 on the first frame. */ pub age: f32, /** Length of the last frame. */ pub dt: f32,
}
impl Act {
    pub fn new(kind: Kind, star: u8, moment: Moment, unit: u16) -> Act { Act { kind, star, moment, unit, from: Vec2::ZERO, to: Vec2::ZERO, dir: Vec2::X, head: Vec3::ZERO, muzzle: Vec3::ZERO, wait: 0.0, age: 0.0, dt: 0.0 } }
    /// Where the mouth of the gun is once the body looks along `dir`.
    pub fn mouth(&self) -> Vec3 { let far = (Vec2::new(self.muzzle.x, self.muzzle.z) - self.from).length().clamp(0.35, 1.2); let at = self.from + self.dir * far; Vec3::new(at.x, self.muzzle.y, at.y) }
    /// True in the one frame in which the act passes `t` seconds.
    pub fn passes(&self, t: f32) -> bool { self.age >= t && (self.age - self.dt < t || self.age == 0.0) }
}

/// A straight shot in flight, for this frame. `shot.make` tells what kind of shot it is.
pub struct Fly<'a> { pub kind: Kind, /** Star of the one who fired it. */ pub star: u8, pub shot: &'a Shot, /** Smooth place in the air. */ pub at: Vec3, pub dir: Vec3, /** Seconds since it left the gun. */ pub age: f32, /** Fired in the light of the own tower. */ pub gold: bool }

/// Several fights at once and the ground is all circles. Only this many big ones are drawn in full in a frame, those of an
/// ultimate first; the others are thin and faint and gone sooner.
const LOUD: usize = 2;
/// Metres from which on a circle counts as big.
const BIG: f32 = 1.2;
struct Voice { ults: Vec<Vec2>, left: usize, loud: Vec<(Vec2, f32)> }
static VOICE: std::sync::Mutex<Voice> = std::sync::Mutex::new(Voice { ults: vec![], left: LOUD, loud: vec![] });
impl Voice {
    /// May this circle stand out? Two layers of the same circle count once.
    fn hear(&mut self, at: Vec2, r: f32) -> bool {
        if self.loud.iter().any(|x| x.0.distance(at) < 0.3 && (x.1 - r).abs() < 0.35) { return true; }
        if self.left == 0 || !self.ults.is_empty() && self.ults.iter().all(|u| u.distance(at) > 1.0) { return false; }
        self.left -= 1; self.loud.push((at, r)); true
    }
}
/// The circles of skills and ultimates: like `ring`, but a big one steps back when there are too many.
pub(crate) trait Wave { fn wave(&mut self, at: Vec2, r: f32, width: f32, c: LinearRgba); }
impl Wave for stage::quads::Layer {
    fn wave(&mut self, at: Vec2, r: f32, width: f32, c: LinearRgba) {
        if r < BIG || c.alpha < 0.05 || VOICE.lock().is_ok_and(|mut v| v.hear(at, r)) { return self.ring(at, r, width, c); }
        // Grows quiet smoothly while it opens. The fainter it already is, the more it loses: so it is gone sooner.
        let k = ((r - BIG) / 0.6).min(1.0); let a = c.alpha.min(1.0);
        self.ring(at, r, width * (1.0 - 0.55 * k), c.with_alpha(a * (1.0 - k * (1.0 - 0.45 * a))));
    }
}
/// A new frame. The aim of the own ultimate, drawn by the interface, is one of the big circles.
fn hush(s: Res<crate::Session>) {
    let Ok(mut v) = VOICE.lock() else { return }; (v.left, v.loud, v.ults) = (LOUD, vec![], vec![]);
    let Some(b) = s.battle().filter(|b| !b.over) else { return };
    for side in Side::BOTH { if let Some(u) = b.ult_of(side) { if side == s.me { v.left -= 1; } v.ults.push(s.unit_at(u.by as usize)); v.ults.extend(u.trail.first().map(|p| crate::to_ground(*p))); } }
}

#[derive(Resource, Default)]
pub struct Acts(Vec<Act>);
impl Acts {
    /// False when the character has no look of its own yet; the caller then shows the plain one.
    pub fn begin(&mut self, a: Act) -> bool { let own = match a.kind.side() { Side::Plants => plants::has(a.kind, a.moment), Side::Zombies => zombies::has(a.kind, a.moment) }; if own { self.0.push(a); } own }
    /// The skill of this unit was broken off.
    pub fn halt(&mut self, unit: u16) { self.0.retain(|a| a.unit != unit || a.moment != Moment::Windup); }
}

/// Draws a shot in flight; false when the character leaves it to the plain look.
pub fn shot(f: &Fly, sparks: &mut Sparks, decals: &mut Decals) -> bool { match f.kind.side() { Side::Plants => plants::shot(f, sparks, decals), Side::Zombies => zombies::shot(f, sparks, decals) } }

fn draw(s: Res<crate::Session>, time: Res<Time>, wardrobe: Res<stage::skins::Wardrobe>, mut acts: ResMut<Acts>, mut sparks: ResMut<Sparks>, mut decals: ResMut<Decals>) {
    let dt = time.delta_secs();
    // The fight is decided: nobody winds up or fires any more; only what has already struck may fade.
    if s.battle().is_none_or(|b| b.over) { acts.0.retain(|a| !matches!(a.moment, Moment::Windup | Moment::UltStart | Moment::UltStroke | Moment::UltLast)); }
    acts.0.retain_mut(|a| {
        a.dt = dt;
        let on = stage::quads::skill_paint(wardrobe.fx(a.kind.id(), a.star), &mut sparks, &mut decals, |sparks, decals| {
            match a.kind.side() { Side::Plants => plants::draw(a, sparks, decals), Side::Zombies => zombies::draw(a, sparks, decals) }
        });
        a.age += dt; on
    });
    workshop::fields(&s, &mut sparks, &mut decals, &wardrobe);
}

/// The flare of a side tower: its three rows lie in bright light, brightest at the start, and a curtain of sparks rises along them.
fn floods(s: Res<crate::Session>, mut sparks: ResMut<Sparks>, mut decals: ResMut<Decals>, mut own: MessageReader<crate::Happened>) {
    let Some(b) = s.battle() else { own.clear(); return };
    let color = |side: Side| if side == Side::Plants { LinearRgba::rgb(1.0, 0.86, 0.38) } else { LinearRgba::rgb(0.72, 0.45, 1.0) };
    for crate::Happened(e) in own.read() {
        if let sim::MatchEvent::Fight(sim::Event::Flare { side, tower, .. }) = e {
            let (at, high) = crate::scenery::tower_at(*side, *tower);
            sparks.burst(at + Vec3::Y * high, Vec3::Y, 50, 1.4, Spark { speed: Vec3::Y * 5.0, fall: 3.0, life: 0.9, size: 0.14, color: color(*side), ..default() });
        }
    }
    let cell = sim::board::COLS as f32 * 2.0; let size = stage::look::CELL;
    for side in Side::BOTH { for t in 0..2 {
        let left = b.flares[side.i()][t]; if left <= 0 || b.over { continue; }
        // One continuous sweep and two rails per lane, not 42 cell decals.
        // All four flares can overlap without starving targeting or hit warnings.
        let whole = s.rules.tactics.flares[t].duration.max(1);
        let age = (whole - left).max(0) as f32 / sim::TPS as f32;
        let flash = (1.0 - age * 3.0).max(0.0);
        let fade = (left as f32 / 6.0).min(1.0);
        let c = color(side);
        let from = -(side.forward() as f32) * size * cell * 0.5;
        let mid = if t == 0 { -2.0 } else { 2.0 } * size;
        let a = Vec2::new(from, mid);
        let b = Vec2::new(-from, mid);
        let wave = (age * 0.74).fract();
        let alpha = (0.17 + 0.26 * flash + 0.045 * (age * 6.0).sin()) * fade;
        decals.light.line(a, b, size * 1.5 / 0.7, 0.0, 0.0, c.with_alpha(alpha), age);
        for sign in [-1.0, 1.0] {
            let d = Vec2::Y * (sign * size * 1.46);
            decals.light.line(a + d, b + d, 0.055, 0.52, 1.85, c.with_alpha(0.64 * fade), age);
        }
        let centre = a.lerp(b, wave);
        let d = Vec2::Y * (1.5 * size);
        decals.light.line(centre - d, centre + d, 0.26, 0.0, 0.0, c.with_alpha(0.32 * fade), age);
        for i in 0..3 {
            let h = (age * 1.25 + i as f32 * 0.37).fract();
            let z = mid + (i as f32 - 1.0) * size;
            sparks.ambient(Spark { at: Vec3::new(centre.x, 0.1 + h, z), speed: Vec3::Y,
                long: 2.4, size: 0.13, color: c.with_alpha((1.0 - h) * fade), ..default() });
        }
    } }
}

pub struct FxPlugin;
impl Plugin for FxPlugin { fn build(&self, app: &mut App) { app.init_resource::<Acts>().add_systems(Update, (hush, draw, floods, plants::follow, zombies::follow).chain().after(Flow::Field)); } }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn two_big_circles_stand_out_and_an_ultimate_goes_first() {
        let mut v = Voice { ults: vec![], left: LOUD, loud: vec![] };
        let at = |x: f32| Vec2::new(x, 0.0);
        assert!(v.hear(at(0.0), 2.0) && v.hear(at(0.0), 2.1) && v.hear(at(5.0), 2.0));
        assert!(!v.hear(at(9.0), 2.0) && v.hear(at(5.0), 2.0));
        let mut v = Voice { ults: vec![at(9.0)], left: LOUD, loud: vec![] };
        assert!(!v.hear(at(0.0), 2.0) && v.hear(at(9.2), 2.0));
    }
}
