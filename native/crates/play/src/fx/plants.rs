//! Skills and ultimates of the plants. Add a character to `has`, then draw it in `draw`.
//!
//! The pea is the model for the others: every star has its own size, colour and number of things, and every effect has
//! a warning (Windup), a blow (Cast, Strike, Burst) and something that stays for a moment.
use super::{Act, Fly, Moment, Wave};
use crate::{Happened, Session, to_ground};
use bevy::{ecs::system::SystemParam, mesh::{Indices, MeshTag, PrimitiveTopology}, prelude::*};
use sim::{Event, Kind, MatchEvent, Side, battle::Make, data::{BEAM_REACH, ICE_STEPS, PEAL_SPEED, PEAL_TURN, ROLL_GROW, ROLL_MOST, ROLL_REACH, ROLL_SLAM, Skill, WALL_AHEAD, WALL_DEEP, WALL_STEPS, peal_out, peal_steps}};
use stage::{actor::{Actor, Playback, STAR_SIZE}, look::{CELL, CharMat, Look}, quads::{Decals, Layer, Spark, Sparks}};

/// Characters that have a look of their own for this moment.
pub fn has(kind: Kind, _moment: Moment) -> bool { kind.talented() || matches!(kind, Kind::Pea | Kind::MelonPult | Kind::Frost | Kind::Nut | Kind::Sunflower | Kind::PotatoMine | Kind::Chomper) }

/// Called every frame from `age` 0 on; false when it is over.
pub fn draw(a: &Act, sparks: &mut Sparks, decals: &mut Decals) -> bool { if a.kind.talented(){return super::workshop::cast(a,sparks,decals);} match a.kind { Kind::Pea => pea(a, sparks, decals), Kind::MelonPult => melon(a, sparks, decals), Kind::Frost => frost(a, sparks, decals), Kind::Nut => nut(a, sparks, decals), Kind::Sunflower => sun(a, sparks, decals), Kind::PotatoMine => mine(a, sparks, decals), Kind::Chomper => chomp(a, sparks, decals), _ => false } }

/// Look of a straight shot in flight, called every frame; false leaves it to the plain look.
pub fn shot(f: &Fly, sparks: &mut Sparks, decals: &mut Decals) -> bool { if f.kind.talented(){return super::workshop::projectile(f,sparks);} match f.kind { Kind::Pea => pea_shot(f, sparks, decals), Kind::Chomper => bone_shot(f, sparks, decals), _ => false } }

/// Runs every frame, for looks that hang on a state of the fight rather than on a moment.
pub fn follow(wardrobe: Res<stage::skins::Wardrobe>, s: Res<Session>, time: Res<Time>, mut inbox: MessageReader<Happened>, mut melons: Local<Melons>, mut sparks: ResMut<Sparks>, mut decals: ResMut<Decals>, mut grove: Grove, mut own: MessageReader<Happened>, mut suns: Local<Suns>, mut bites: MessageReader<Happened>, mut jaws: Local<Jaws>) { chomp_holds(&s, time.delta_secs(), &mut bites, &mut jaws, &mut sparks, &mut decals, &mut grove); melons_fly(&wardrobe, &s, time.delta_secs(), &mut inbox, &mut melons, &mut sparks, &mut decals); frost_holds(&s, time.delta_secs(), &mut sparks, &mut decals); nut_holds(&s, time.delta_secs(), &mut sparks, &mut decals, &mut grove); mine_holds(&s, time.delta_secs(), &mut sparks, &mut decals, &mut grove); sun_holds(&s, time.delta_secs(), &mut own, &mut suns, &mut sparks, &mut decals); }

// ---- helpers for everybody

fn dim(c: LinearRgba, k: f32) -> LinearRgba { LinearRgba::new(c.red, c.green, c.blue, c.alpha * k.clamp(0.0, 1.0)) }
fn flat(d: Vec2) -> Vec3 { Vec3::new(d.x, 0.0, d.y) }
/// 0 to 1, fast at first.
fn out(k: f32) -> f32 { 1.0 - (1.0 - k.clamp(0.0, 1.0)).powi(3) }
/// Bits that fly in towards `at` and arrive together with the end of their life.
fn gather(sparks: &mut Sparks, at: Vec3, count: usize, far: f32, size: f32, c: LinearRgba) {
    for _ in 0..count {
        let d = Vec3::new(sparks.chance() - 0.5, sparks.chance() * 0.7 - 0.2, sparks.chance() - 0.5).normalize_or(Vec3::Y) * far * (0.7 + 0.5 * sparks.chance());
        let life = 0.16 + 0.10 * sparks.chance();
        sparks.add(Spark { at: at + d, speed: -d / life, drag: 0.0, life, size, long: 2.6, color: c, ..default() });
    }
}

// ---- pea

const LEAF: LinearRgba = LinearRgba::rgb(0.42, 0.86, 0.10);
const HOT: LinearRgba = LinearRgba::rgb(0.85, 1.0, 0.30);
const GOLD: LinearRgba = LinearRgba::rgb(1.0, 0.72, 0.18);
const POD: LinearRgba = LinearRgba::rgb(0.13, 0.36, 0.04);
const SMOKE: LinearRgba = LinearRgba::new(0.34, 0.36, 0.30, 0.5);
/// How big the heavy pea and all around it is, by star from three on.
fn pea_size(star: u8) -> f32 { [1.0, 1.45, 1.35][star.clamp(3, 5) as usize - 3] }
/// Three stars leaf green, four hot green, five gold.
fn pea_glow(star: u8) -> LinearRgba { match star { 5 => GOLD, 4 => HOT, _ => LEAF } }

fn pea_shot(f: &Fly, sparks: &mut Sparks, decals: &mut Decals) -> bool {
    let g = Vec2::new(f.at.x, f.at.z); let d = Vec2::new(f.dir.x, f.dir.z); let side = Vec3::Y.cross(f.dir); // the colour tells the star, also in the light of the own tower
    let glow = pea_glow(f.star);
    let (r, at) = match f.shot.make { Make::Plain => return false, Make::Heavy => (0.23 * pea_size(f.star), f.at), Make::Chip => (0.13, f.at), Make::Stream => (0.17, f.at), Make::Giant => (0.74, f.at.with_y(f.at.y.max(0.85))) };
    sparks.now.push(Spark { at, size: r, color: LEAF, ball: true, ..default() });
    decals.paint.spot(g, r * 1.3, LinearRgba::new(0.0, 0.0, 0.0, 0.45));
    let mut tail = |back: f32, wide: f32, long: f32, c: LinearRgba| sparks.now.push(Spark { at: at - f.dir * back, speed: f.dir * 30.0, size: wide, long, color: c, ..default() });
    match f.shot.make {
        Make::Chip => tail(r * 2.2, r * 1.2, 3.0, dim(HOT, 0.7)),
        Make::Stream => tail(r * 3.6, r * 1.3, 4.5, dim(GOLD, 0.8)),
        Make::Heavy => {
            tail(r * 3.0, r * 1.5, 4.0, dim(glow, 0.8));
            sparks.now.push(Spark { at, size: r * 2.3, color: dim(glow, 0.45), ..default() });
            decals.light.streak(g, g - d * (1.2 + 1.1 * (f.star as f32 - 3.0)), r * 1.5, dim(glow, 0.55));
            // from four stars on it carries the peas it will throw out
            if f.star >= 4 { for i in 0..3 { let a = f.age * 15.0 + i as f32 * 2.094; sparks.now.push(Spark { at: at + (side * a.cos() + Vec3::Y * a.sin()) * r * 1.45, size: 0.10, color: HOT, ball: true, ..default() }); } }
        }
        _ => {
            tail(r * 2.2, r * 1.5, 3.2, dim(GOLD, 0.9));
            sparks.now.push(Spark { at, size: r * 2.0, color: dim(GOLD, 0.5), ..default() });
            decals.light.streak(g, g - d * 4.5, r * 1.6, dim(GOLD, 0.8));
            for i in 0..5 { let a = f.age * 18.0 + i as f32 * 1.257; sparks.now.push(Spark { at: at + (side * a.cos() + Vec3::Y * a.sin()) * r * 1.35, size: 0.15, color: HOT, ball: true, ..default() }); }
        }
    }
    true
}

/// Flash at the muzzle, fire forward, smoke back.
fn pea_blast(m: Vec3, d: Vec2, k: f32, c: LinearRgba, sparks: &mut Sparks) {
    let d = flat(d);
    sparks.add(Spark { at: m + d * 0.1, life: 0.12, size: 0.62 * k, color: c, ..default() });
    sparks.burst(m, d, (9.0 * k) as usize, 0.32, Spark { speed: Vec3::X * 5.5 * k, drag: 5.0, life: 0.20, size: 0.10 * k, long: 2.6, color: c, ..default() });
    sparks.burst(m - d * 0.15, -d * 0.7 + Vec3::Y * 0.35, (6.0 * k) as usize, 0.5, Spark { speed: Vec3::X * 1.7 * k, fall: -0.7, drag: 2.6, life: 0.65, size: 0.17 * k, color: SMOKE, solid: true, ..default() });
}

fn pea(a: &Act, sparks: &mut Sparks, decals: &mut Decals) -> bool {
    let (m, k, c) = (a.mouth(), pea_size(a.star), pea_glow(a.star));
    match a.moment {
        Moment::Windup => {
            let t = (a.age / a.wait.max(0.01)).min(1.0);
            sparks.now.push(Spark { at: m, size: (0.12 + 0.42 * t * t) * k, color: dim(c, 0.35 + 0.65 * t), ..default() });
            sparks.now.push(Spark { at: m, size: (0.05 + 0.13 * t) * k, color: LEAF, ball: true, ..default() });
            if a.age < a.wait - 0.12 { gather(sparks, m, 1, 0.8 * k, 0.07 * k, c); }
            decals.light.wave(a.from, (1.25 - 0.75 * out(t)) * k, 0.06, dim(c, t));
            if a.star >= 4 { decals.light.streak(a.from + a.dir * 0.6, a.from + a.dir * (0.6 + 4.5 * t), 0.16 * k, dim(c, 0.6 * t)); }
            // one ball for every shot that is loaded
            if a.star == 5 { let side = flat(a.dir.perp()); for i in 0..3 { let w = a.age * 9.0 + i as f32 * 2.094; sparks.now.push(Spark { at: m + (side * w.cos() + Vec3::Y * w.sin()) * (0.75 - 0.35 * t), size: 0.12, color: HOT, ball: true, ..default() }); } }
            a.age < a.wait
        }
        Moment::Cast => {
            for i in 0..if a.star == 5 { 3 } else { 1 } { if a.passes(i as f32 * 4.0 / 30.0) { pea_blast(m, a.dir, k, c, sparks); } }
            let t = a.age / 0.45; decals.light.wave(a.from, (0.5 + 0.8 * out(t)) * k, 0.09, dim(c, 1.0 - t));
            a.age < 0.45
        }
        Moment::Strike => {
            // a ring of pressure around the body, across the flight
            if a.age == 0.0 { let (side, n) = (flat(a.dir.perp()), if a.star == 5 { 7 } else { 12 }); for i in 0..n { let w = i as f32 / n as f32 * std::f32::consts::TAU; let o = side * w.cos() + Vec3::Y * w.sin(); sparks.add(Spark { at: Vec3::new(a.to.x, 0.75, a.to.y) + o * 0.25, speed: o * 3.6 * k, drag: 5.0, life: 0.26, size: 0.085 * k, long: 1.9, color: c, ..default() }); } }
            let t = a.age / 0.26; decals.light.wave(a.to, (0.3 + 0.55 * out(t)) * k, 0.08, dim(c, 1.0 - t));
            a.age < 0.26
        }
        Moment::Burst => {
            let at = Vec3::new(a.to.x, 0.7, a.to.y);
            if a.age == 0.0 {
                sparks.add(Spark { at, life: 0.16, size: 0.95, color: HOT, ..default() });
                // the pod flies apart, its peas go to the sides on their own
                sparks.burst(at, Vec3::Y * 0.55, 15, 0.9, Spark { speed: Vec3::X * 3.6, fall: 10.0, drag: 0.7, life: 0.85, size: 0.13, long: 1.9, color: POD, solid: true, ..default() });
                for s in [-1.0, 1.0] { let side = flat(a.dir.perp()) * s; sparks.burst(at, side, 7, 0.35, Spark { speed: Vec3::X * 6.0, drag: 4.0, life: 0.32, size: 0.11, long: 2.6, color: c, ..default() }); }
            }
            let t = a.age / 0.6; let fade = 1.0 - t;
            decals.light.disc(a.to, 1.35 * out(t * 1.6), dim(c, 0.28 * fade)); decals.light.wave(a.to, 1.35 * out(t * 1.6), 0.13, dim(c, fade)); decals.light.wave(a.to, 0.85 * out(t * 1.3), 0.07, dim(HOT, fade));
            for s in [-1.0, 1.0] { decals.light.streak(a.to, a.to + a.dir.perp() * s * 2.4 * CELL * out(t * 1.8), 0.28, dim(c, 0.7 * fade)); }
            a.age < 0.6
        }
        Moment::UltStart => {
            if a.age == 0.0 { sparks.burst(a.head - Vec3::Y * 0.5, Vec3::Y, 40, 0.9, Spark { speed: Vec3::Y * 4.2, fall: 3.0, life: 0.9, size: 0.12, color: GOLD, ..default() }); }
            for i in 0..3 { let t = (a.age - i as f32 * 0.16) / 0.55; if (0.0..1.0).contains(&t) { decals.light.wave(a.from, 0.4 + 2.0 * out(t), 0.14, dim(if i == 1 { HOT } else { GOLD }, 1.0 - t)); } }
            a.age < 0.9
        }
        Moment::UltStroke => {
            if a.age == 0.0 {
                sparks.add(Spark { at: m, life: 0.08, size: 0.42, color: GOLD, ..default() });
                sparks.burst(m, flat(a.dir), 2, 0.3, Spark { speed: Vec3::X * 6.0, drag: 5.0, life: 0.16, size: 0.10, long: 2.4, color: HOT, ..default() });
                // an empty pod jumps out at the side for every shot
                let s = if sparks.chance() < 0.5 { -1.0 } else { 1.0 }; sparks.burst(m - flat(a.dir) * 0.3, flat(a.dir.perp()) * s * 0.7 + Vec3::Y, 1, 0.25, Spark { speed: Vec3::X * 2.6, fall: 9.0, drag: 0.5, life: 0.6, size: 0.10, long: 1.9, color: POD, solid: true, ..default() });
            }
            false
        }
        Moment::UltLast => pea_last(a, m, sparks, decals),
    }
}

/// The last pea: everything is drawn into the muzzle, then a crack of light stays along the whole line.
fn pea_last(a: &Act, m: Vec3, sparks: &mut Sparks, decals: &mut Decals) -> bool {
    let half = Vec2::new(sim::board::COLS as f32, sim::board::ROWS as f32 / 2.0) * CELL;
    let to = |p: f32, d: f32, h: f32| if d.abs() < 1e-4 { f32::MAX } else { (h * d.signum() - p) / d };
    let long = to(a.from.x, a.dir.x, half.x).min(to(a.from.y, a.dir.y, half.y)).clamp(0.5, 12.0 * CELL);
    if a.age < a.wait {
        let t = a.age / a.wait;
        sparks.now.push(Spark { at: m, size: 0.3 + 1.0 * t * t, color: dim(GOLD, 0.4 + 0.6 * t), ..default() });
        sparks.now.push(Spark { at: m, size: 0.15 + 0.35 * t, color: LEAF, ball: true, ..default() });
        if a.age < a.wait - 0.1 { let c = if sparks.chance() < 0.5 { GOLD } else { HOT }; gather(sparks, m, 2, 1.7, 0.11, c); }
        decals.light.wave(a.from, 2.4 - 1.7 * out(t), 0.12, dim(GOLD, t));
        decals.light.line(a.from + a.dir * 0.6, a.from + a.dir * long, 0.10 + 0.5 * t, 0.0, 0.0, dim(GOLD, 0.35 * t), 0.0);
        return true;
    }
    let t = a.age - a.wait;
    if a.passes(a.wait) { pea_blast(m, a.dir, 2.3, GOLD, sparks); }
    if t < 0.4 { decals.light.wave(a.from, 0.6 + 2.0 * out(t / 0.4), 0.18, dim(GOLD, 1.0 - t / 0.4)); decals.light.streak(a.from, a.from + a.dir * long, 0.9, dim(HOT, 0.6 * (1.0 - t / 0.4))); }
    // the crack opens with the pea at 24 cells a second, burns for a second and closes
    let open = (t * 24.0 * CELL).min(long); let k = ((1.45 - t) / 0.45).clamp(0.0, 1.0); let side = a.dir.perp(); let bits = 16; let step = (long - 0.5) / bits as f32;
    let knot = |i: usize| { let w = (i as f32 * 12.9898 + a.from.y * 3.1).sin() * 43758.547; a.from + a.dir * (0.5 + step * i as f32) + side * (w.fract() * 0.34) };
    for i in 0..bits {
        if 0.5 + step * i as f32 > open { break; }
        let (p, q) = (knot(i), knot(i + 1));
        decals.paint.line(p, q, 0.34 * k, 0.0, 0.0, LinearRgba::new(0.02, 0.015, 0.0, 0.85 * k), 0.0);
        decals.light.line(p, q, 0.42 * k, 0.0, 0.0, dim(GOLD, 0.35 * k), 0.0);
        decals.light.line(p, q, 0.17 * k, 0.0, 0.0, dim(HOT, k), 0.0);
        if i % 3 == 1 { let s = if i % 2 == 0 { 1.0 } else { -1.0 }; decals.light.line(q, q + (a.dir * 0.6 + side * s) * 0.55, 0.10 * k, 0.0, 0.0, dim(GOLD, 0.8 * k), 0.0); }
    }
    if t < 1.0 && sparks.chance() < 0.7 { let g = a.from + a.dir * open * sparks.chance(); sparks.add(Spark { at: Vec3::new(g.x, 0.05, g.y), speed: Vec3::Y * 1.6, fall: -0.4, drag: 1.0, life: 0.6, size: 0.09, color: GOLD, ..default() }); }
    t < 1.45
}

// ---- melon thrower: everything he throws is in `Battle::lobs`; `melons_fly` draws it in the air, on the ground below, and where it came down

const FLESH: LinearRgba = LinearRgba::rgb(1.0, 0.16, 0.10);
const JUICE: LinearRgba = LinearRgba::rgb(1.0, 0.42, 0.26);
const PULP: LinearRgba = LinearRgba::rgb(0.80, 0.06, 0.045);
const RIND: LinearRgba = LinearRgba::rgb(0.05, 0.26, 0.06);
const SKIN: LinearRgba = LinearRgba::rgb(0.42, 0.78, 0.16);
const STRIPE: LinearRgba = LinearRgba::rgb(0.006, 0.055, 0.012);
const SHADE: LinearRgba = LinearRgba::new(0.0, 0.0, 0.0, 0.5);
/// Towards the eye of the camera, so that the stripes lie on the ball.
const NEAR: Vec3 = Vec3::new(0.0, 0.64, 0.77);

/// One melon in the air: what it is, how big it looks, and how long it flies.
#[derive(Clone, Copy)]
struct Toss { make: Make, star: u8, size: f32, reach: f32, steps: f32, start: f32, top: f32 }
/// Where one came down.
struct Splat { at: Vec2, toss: Toss, age: f32 }
#[derive(Default)]
pub struct Melons { air: std::collections::BTreeMap<u32, Toss>, down: Vec<Splat> }

/// Radius of the ball in metres.
fn melon_size(make: Make, star: u8, reach: f32) -> f32 { let n = star.clamp(1, 5) as usize - 1; match make { Make::Plain => [0.16, 0.17, 0.22, 0.24, 0.42][n], Make::Heavy => [0.38, 0.38, 0.40, 0.48, 0.64][n], Make::Chip => 0.14, _ => 0.16 + 0.29 * reach } }
/// Colour of the warning on the ground: the colour tells the star, as with the pea.
fn melon_glow(t: &Toss) -> LinearRgba { match (t.make, t.star) { (Make::Stream | Make::Giant, _) | (_, 5) => GOLD, (Make::Plain, _) => LEAF, (_, 4) => JUICE, _ => HOT } }

/// A striped ball that rolls over its own axis across the flight.
fn melon_ball(at: Vec3, r: f32, spin: f32, sparks: &mut Sparks) {
    sparks.now.push(Spark { at, size: r, color: SKIN, ball: true, ..default() });
    for i in 0..5 { let a = spin + i as f32 * 1.257; let (s, c) = a.sin_cos(); if s > 0.12 { sparks.now.push(Spark { at: at + Vec3::X * r * 0.80 * c + NEAR * r * 0.25, speed: Vec3::new(-c * 0.35, 1.0, -0.8), size: r * 0.24 * s, long: 2.9 * (1.0 - 0.30 * c * c) / s.max(0.35), color: STRIPE, solid: true, ..default() }); } }
}

fn melons_fly(wardrobe: &stage::skins::Wardrobe, s: &Session, dt: f32, inbox: &mut MessageReader<Happened>, m: &mut Melons, sparks: &mut Sparks, decals: &mut Decals) {
    let cells = |x: i32| x as f32 / sim::CELL as f32 * CELL;
    let Some(b) = s.battle() else { inbox.clear(); m.air.clear(); m.down.clear(); return };
    for x in b.lobs.iter().filter(|x| b.units[x.by as usize].kind == Kind::MelonPult) {
        let reach = cells(x.radius); let star = b.units[x.by as usize].star; let far = to_ground(x.from).distance(to_ground(x.to)); let thrown = x.from == b.units[x.by as usize].pos;
        m.air.entry(x.id).or_insert_with(|| Toss { make: x.make, star, size: melon_size(x.make, star, reach), reach, steps: x.left as f32 + 1.0, start: if thrown { 1.1 + 0.28 * star as f32 } else { 0.25 }, top: match x.make { Make::Plain => 0.9 + 0.10 * far, Make::Heavy if thrown => 1.3 + 0.13 * far, Make::Heavy => 1.6, Make::Chip => 0.9, _ => 2.4 + 0.08 * far } });
    }
    for Happened(e) in inbox.read() {
        match *e {
            MatchEvent::NightBegins { .. } => { m.air.clear(); m.down.clear(); }
            MatchEvent::Fight(Event::LobLanded { shot, at, .. }) => if let Some(toss) = m.air.remove(&shot) { let at = to_ground(at); stage::quads::skill_paint(wardrobe.fx(Kind::MelonPult.id(), toss.star), sparks, decals, |s, _| splash(at, &toss, s)); if m.down.len() < 24 { m.down.push(Splat { at, toss, age: 0.0 }); } },
            _ => {}
        }
    }
    let back = 1.0 - s.step_part();
    // What is still in the air when the fight is decided is gone, it hits nobody any more.
    for x in b.lobs.iter().filter(|_| !b.over) {
        let Some(t) = m.air.get(&x.id).copied() else { continue }; let k = (1.0 - (x.left as f32 - 1.0 + back) / t.steps).clamp(0.0, 1.0); let (f, g) = (to_ground(x.from), to_ground(x.to)); let c = melon_glow(&t); let d = (g - f).normalize_or(Vec2::X); let side = d.perp();
        let place = |k: f32| { let p = f.lerp(g, k); Vec3::new(p.x, t.start * (1.0 - k) + t.size * 0.8 * k + 4.0 * k * (1.0 - k) * t.top, p.y) };
        let at = place(k); let ult = matches!(t.make, Make::Stream | Make::Giant);
        // the warning: a ring that closes on the true reach, and a shadow that grows and darkens until it is there
        if t.make != Make::Chip {
            decals.paint.spot(g, t.reach * (0.35 + 0.75 * k) * if t.make == Make::Plain { 0.7 } else { 1.0 }, dim(SHADE, 0.35 + 0.95 * k));
            decals.paint.wave(g, t.reach, if ult { 0.11 } else { 0.07 }, dim(c, if t.make == Make::Plain { 0.45 } else { 0.9 }));
            if t.make != Make::Plain { decals.light.wave(g, t.reach * (1.35 - 0.35 * k), 0.07, dim(c, 0.25 + 0.6 * k)); decals.light.disc(g, t.reach * k, dim(FLESH, 0.10 + 0.12 * k)); }
            if t.make == Make::Giant { for i in 0..8 { let w = i as f32 * 0.785 + k * 1.2; let o = Vec2::from_angle(w); decals.light.streak(g + o * t.reach * 1.35, g + o * t.reach * (1.0 - 0.3 * k), 0.16, dim(GOLD, k)); } }
        }
        decals.paint.spot(Vec2::new(at.x, at.z), t.size * 1.2, dim(SHADE, 0.7));
        // at two stars two, at four three: the last one is the real one and lands on the beat
        stage::quads::skill_paint(wardrobe.fx(Kind::MelonPult.id(), t.star), sparks, decals, |sparks, _| {
            let more: &[(f32, f32)] = match (t.make, t.star) { (Make::Plain, 2 | 3) => &[(0.08, 1.0)], (Make::Plain, 4) => &[(0.10, 1.0), (0.05, -1.0)], _ => &[] };
            for (n, (lead, way)) in more.iter().enumerate() { let q = (k + lead).min(1.0); if q < 1.0 { let p = place(q) + flat(side) * *way * 0.30 * (std::f32::consts::PI * q).sin().max(0.35); melon_ball(p, t.size * 0.85, k * 9.0 + n as f32, sparks); } }
            melon_ball(at, t.size, k * if ult { 7.0 } else { 11.0 }, sparks);
            let move_by = (place((k + 0.02).min(1.0)) - place((k - 0.02).max(0.0))).normalize_or(Vec3::X);
            if t.star >= 3 || ult { sparks.now.push(Spark { at: at - move_by * t.size * 1.9, speed: move_by * 30.0, size: t.size * 0.95, long: 2.6, color: dim(c, 0.5), ..default() }); if sparks.chance() < 0.5 { let j = Vec3::new(sparks.chance() - 0.5, sparks.chance() - 0.5, 0.0) * t.size; let color = if sparks.chance() < 0.5 { c } else { JUICE }; sparks.add(Spark { at: at + j, speed: -move_by, fall: 3.0, life: 0.35, size: 0.06 + 0.06 * t.size, color, ..default() }); } }
            if t.star == 5 && t.make != Make::Chip { for i in 0..3 { let a = k * 14.0 + i as f32 * 2.094; let o = (flat(side) * a.cos() + Vec3::Y * a.sin()) * t.size * 1.45; sparks.now.push(Spark { at: at + o, size: 0.12, color: SKIN, ball: true, ..default() }); } }
        });
    }
    m.air.retain(|id, _| b.lobs.iter().any(|x| x.id == *id));
    m.down.retain_mut(|x| { x.age += dt; stage::quads::skill_paint(wardrobe.fx(Kind::MelonPult.id(), x.toss.star), sparks, decals, |_, d| puddle(x, d)) });
}

/// The melon flies apart: rind in heavy pieces, flesh and juice up and out, and one flash that tells the star.
fn splash(g: Vec2, t: &Toss, sparks: &mut Sparks) {
    let at = Vec3::new(g.x, 0.18, g.y); let r = t.reach; let c = melon_glow(t);
    let (rind, juice, force) = match (t.make, t.star) { (Make::Plain, s) => (4 + s as usize, 7 + 3 * s as usize, 1.0 + 0.10 * s as f32), (Make::Heavy, 3) => (10, 26, 1.5), (Make::Heavy, 4) => (12, 28, 1.6), (Make::Heavy, _) => (15, 34, 1.9), (Make::Chip, _) => (2, 7, 0.8), (Make::Giant, _) => (24, 62, 2.7), _ => (12, 28, 1.3 + 0.35 * r) };
    sparks.add(Spark { at: at + Vec3::Y * 0.25, life: 0.13, size: 0.30 + 0.38 * r * if t.make == Make::Plain { 0.6 } else { 1.0 }, color: c, ..default() });
    sparks.burst(at, Vec3::Y, rind, 0.9, Spark { speed: Vec3::Y * 2.7 * force, fall: 10.0, drag: 0.7, life: 0.80, size: 0.06 + 0.045 * force, long: 1.8, color: RIND, solid: true, ..default() });
    sparks.burst(at, Vec3::Y * 0.8, juice * 2 / 3, 1.0, Spark { speed: Vec3::Y * 2.9 * force, fall: 9.0, drag: 0.8, life: 0.62, size: 0.05 + 0.035 * force, long: 1.4, color: FLESH, solid: true, ..default() });
    // low and outwards, as far as it hurts
    let n = juice / 3; for i in 0..n { let a = (i as f32 + sparks.chance()) / n as f32 * std::f32::consts::TAU; let o = Vec3::new(a.cos(), 0.16, a.sin()); sparks.add(Spark { at: at + o * 0.15, speed: o * r * 4.6, drag: 4.5, fall: 0.6, life: 0.36, size: 0.05 + 0.025 * force, long: 2.6, color: JUICE, ..default() }); }
}

/// Juice on the ground, a wave out to the edge, and for the big ones a cracked field. False when it is dry.
fn puddle(x: &Splat, decals: &mut Decals) -> bool {
    let t = &x.toss; let r = t.reach; let c = melon_glow(t); let ult = matches!(t.make, Make::Stream | Make::Giant); let life = match (t.make, t.star) { (Make::Chip, _) => 0.35, (Make::Plain, s) => 0.45 + 0.08 * s as f32, (Make::Heavy, s) => 0.7 + 0.15 * (s as f32 - 2.0), (Make::Giant, _) => 1.9, _ => 1.2 };
    let k = x.age / life; if k >= 1.0 { return false; } let dry = ((1.0 - k) / 0.45).clamp(0.0, 1.0); let open = out(x.age / 0.16); let share = if t.make == Make::Plain { 0.42 } else { 0.60 };
    let turn = x.at.x * 5.3 + x.at.y * 2.7;
    decals.paint.disc(x.at, r * share * open, dim(PULP, 0.62 * dry));
    for i in 0..if t.make == Make::Chip { 3 } else { 7 } { let a = turn + i as f32 * 0.898; let q = (a * 7.7).sin() * 0.5 + 0.5; let p = x.at + Vec2::from_angle(a) * r * (share + 0.05 + 0.25 * q) * open; decals.paint.disc(p, r * (0.07 + 0.10 * (1.0 - q)), dim(PULP, 0.62 * dry)); }
    let w = x.age / 0.34; if w < 1.0 { decals.light.wave(x.at, r * (0.25 + 0.75 * out(w)), 0.07 + 0.05 * r, dim(c, 1.0 - w)); if t.make != Make::Plain { decals.light.disc(x.at, r * out(w), dim(JUICE, 0.30 * (1.0 - w))); } }
    if ult || (t.make == Make::Heavy && t.star == 5) {
        let n = if t.make == Make::Giant { 9 } else { 6 }; for i in 0..n { let a = turn + i as f32 / n as f32 * std::f32::consts::TAU; let o = Vec2::from_angle(a); let bend = Vec2::from_angle(a + 0.45 * if i % 2 == 0 { 1.0 } else { -1.0 }); let (p, q) = (x.at + o * r * 0.15, x.at + o * r * 0.60 * open); let e = q + bend * r * 0.42 * open;
            for (from, to, wide) in [(p, q, 0.16), (q, e, 0.10)] { decals.paint.line(from, to, wide * dry, 0.0, 0.0, LinearRgba::new(0.03, 0.005, 0.0, 0.8 * dry), 0.0); decals.light.line(from, to, wide * 0.45 * dry, 0.0, 0.0, dim(GOLD, 0.9 * dry), 0.0); } }
    }
    true
}

fn melon(a: &Act, sparks: &mut Sparks, decals: &mut Decals) -> bool {
    let rank = a.star.clamp(3, 5) as usize - 3; let c = [HOT, JUICE, GOLD][rank]; let k = [1.0, 1.2, 1.5][rank]; let m = a.head + Vec3::Y * 0.35;
    match a.moment {
        Moment::Windup => {
            // juice is drawn into the cup while the place it will hit lights up
            let t = (a.age / a.wait.max(0.01)).min(1.0); if a.age < a.wait - 0.12 { gather(sparks, a.muzzle, 1, 0.9 * k, 0.08 * k, c); }
            decals.light.wave(a.from, (1.25 - 0.75 * out(t)) * k, 0.06, dim(c, t));
            if let Skill::Melon { radius, .. } = a.kind.skill() { let r = radius[rank] as f32 / 1000.0 * CELL; decals.paint.wave(a.to, r, 0.06, dim(c, 0.7 * t)); decals.light.wave(a.to, r * (1.9 - 0.2 * t), 0.05, dim(c, 0.4 * t)); }
            a.age < a.wait
        }
        Moment::Cast => {
            if a.age == 0.0 { sparks.burst(m, flat(a.dir) + Vec3::Y * 0.8, (9.0 * k) as usize, 0.4, Spark { speed: Vec3::X * 4.0 * k, drag: 4.0, life: 0.28, size: 0.10 * k, long: 2.4, color: c, ..default() }); sparks.burst(Vec3::new(a.from.x, 0.1, a.from.y), Vec3::Y * 0.4 - flat(a.dir), 8, 0.6, Spark { speed: Vec3::X * 1.8 * k, fall: -0.4, drag: 2.6, life: 0.6, size: 0.16 * k, color: SMOKE, solid: true, ..default() }); }
            let t = a.age / 0.4; decals.light.wave(a.from, (0.5 + 0.8 * out(t)) * k, 0.09, dim(c, 1.0 - t)); a.age < 0.4
        }
        Moment::Strike => { if a.age == 0.0 { sparks.burst(Vec3::new(a.to.x, 0.7, a.to.y), Vec3::Y * 0.6, 4, 0.8, Spark { speed: Vec3::X * 2.4 * k, fall: 8.0, life: 0.40, size: 0.08, color: FLESH, solid: true, ..default() }); } false }
        Moment::UltStart => {
            if a.age == 0.0 { sparks.burst(a.head - Vec3::Y * 0.5, Vec3::Y, 36, 0.9, Spark { speed: Vec3::Y * 4.2, fall: 3.0, life: 0.9, size: 0.12, color: GOLD, ..default() }); }
            for i in 0..3 { let t = (a.age - i as f32 * 0.16) / 0.55; if (0.0..1.0).contains(&t) { decals.light.wave(a.from, 0.4 + 2.0 * out(t), 0.14, dim(if i == 1 { JUICE } else { GOLD }, 1.0 - t)); } }
            a.age < 0.9
        }
        Moment::UltStroke => { if a.age == 0.0 { sparks.burst(m, Vec3::Y + flat(a.dir) * 0.4, 10, 0.4, Spark { speed: Vec3::Y * 5.0, drag: 4.0, life: 0.3, size: 0.12, long: 2.6, color: GOLD, ..default() }); } let t = a.age / 0.35; decals.light.wave(a.from, 0.6 + 1.1 * out(t), 0.12, dim(GOLD, 1.0 - t)); a.age < 0.35 }
        Moment::Burst | Moment::UltLast => false,
    }
}

// ---- frost bell: `frost` draws the moments; `frost_holds` reads the fight every frame and draws the sound on its way, the ice on the ground and whoever is frozen

const ICE: LinearRgba = LinearRgba::rgb(0.22, 0.68, 1.0);
const SNOW: LinearRgba = LinearRgba::rgb(0.74, 0.93, 1.0);
const DEEP: LinearRgba = LinearRgba::rgb(0.05, 0.24, 0.52);
const MIST: LinearRgba = LinearRgba::new(0.62, 0.82, 1.0, 0.22);
/// Half the opening of the cone at three and four stars, in radians.
const CONE: f32 = 0.5236;
fn frost_size(star: u8) -> f32 { [1.0, 1.3, 1.65][star.clamp(3, 5) as usize - 3] }
fn frost_reach(star: u8) -> f32 { match Kind::Frost.skill() { Skill::Bell { reach, .. } => reach[star.clamp(3, 5) as usize - 3] as f32 / 1000.0 * CELL, _ => 0.0 } }

/// One ripple: a piece of a circle for the cone, a whole one at five stars.
fn ripple(l: &mut Layer, at: Vec2, dir: Vec2, r: f32, wide: f32, round: bool, c: LinearRgba) {
    if r <= 0.05 { return; } if round { l.wave(at, r, wide, c); return; }
    let n = 6; let p = |i: usize| at + Vec2::from_angle(CONE * (i as f32 / n as f32 * 2.0 - 1.0)).rotate(dir) * r; for i in 0..n { l.line(p(i), p(i + 1), wide, 0.0, 0.0, c, 0.0); }
}
/// Cracks that run out from `at`: dark in the paint, bright along the edge. Each layer shows 160 pieces at most, so few and long.
fn frost_cracks(d: &mut Decals, at: Vec2, reach: f32, arms: usize, bits: usize, open: f32, wide: f32, k: f32) {
    let half = Vec2::new(sim::board::COLS as f32, sim::board::ROWS as f32 / 2.0) * CELL; let turn = at.x * 3.7 + at.y * 5.1;
    for i in 0..arms { let mut a = turn + i as f32 / arms as f32 * std::f32::consts::TAU; let mut p = at; for bit in 0..bits { a += ((turn + i as f32 * 2.3 + bit as f32 * 4.1).sin()) * 0.45; let q = (p + Vec2::from_angle(a) * reach / bits as f32 * open).clamp(-half, half); if q.distance(p) < 0.03 { break; } let w = wide * (1.0 - 0.6 * bit as f32 / bits as f32);
        d.paint.line(p, q, w, 0.0, 0.0, dim(DEEP, 0.85 * k), 0.0); d.light.line(p, q, w * 0.38, 0.0, 0.0, dim(SNOW, 0.9 * k), 0.0); p = q; } }
}
/// Ice flies apart: heavy splinters that fall, bright needles that shoot out flat, cold air that stays.
fn ice_burst(g: Vec2, k: f32, count: usize, s: &mut Sparks) {
    let at = Vec3::new(g.x, 0.65, g.y); s.add(Spark { at, life: 0.12, size: 0.30 * k.min(1.5), color: ICE, ..default() });
    s.burst(at, Vec3::Y * 0.7, count / 2, 0.95, Spark { speed: Vec3::X * 3.8 * k, fall: 10.0, drag: 0.7, life: 0.75, size: 0.085 * k, long: 2.3, color: SNOW, solid: true, ..default() });
    let n = count / 2; for i in 0..n { let w = (i as f32 + s.chance()) / n as f32 * std::f32::consts::TAU; let o = Vec3::new(w.cos(), 0.18, w.sin()); s.add(Spark { at: at + o * 0.2, speed: o * 6.2 * k, drag: 5.0, life: 0.34, size: 0.075 * k, long: 3.2, color: ICE, ..default() }); }
    s.burst(at.with_y(0.15), Vec3::Y * 0.2, 4, 1.0, Spark { speed: Vec3::X * 1.3 * k, fall: -0.2, drag: 2.0, life: 0.8, size: 0.20 * k, color: MIST, solid: true, ..default() });
}

fn frost(a: &Act, sparks: &mut Sparks, decals: &mut Decals) -> bool {
    let k = frost_size(a.star); let far = frost_reach(a.star); let round = a.star == 5;
    match a.moment {
        Moment::Windup => {
            // cold light is drawn into the bell while the ground shows how far it will be heard
            let t = (a.age / a.wait.max(0.01)).min(1.0); let m = a.muzzle;
            sparks.now.push(Spark { at: m, size: (0.10 + 0.30 * t * t) * k, color: dim(ICE, 0.35 + 0.6 * t), ..default() }); sparks.now.push(Spark { at: m, size: (0.04 + 0.09 * t) * k, color: SNOW, ..default() });
            if a.age < a.wait - 0.12 { gather(sparks, m, 1 + (a.star == 5) as usize, 0.95 * k, 0.065 * k, SNOW); }
            decals.light.wave(a.from, (1.35 - 0.85 * out(t)) * k, 0.06, dim(ICE, t)); ripple(&mut decals.light, a.from, a.dir, far, 0.05, round, dim(ICE, 0.55 * t));
            for i in 0..3 { let q = (t * 1.4 + i as f32 / 3.0).fract(); ripple(&mut decals.light, a.from, a.dir, far * (1.0 - q), 0.04, round, dim(ICE, 0.35 * t * q)); }
            a.age < a.wait
        }
        Moment::Cast => {
            if a.age == 0.0 {
                sparks.add(Spark { at: a.muzzle, life: 0.14, size: 0.55 * k, color: SNOW, ..default() });
                let n = [16, 22, 34][a.star.clamp(3, 5) as usize - 3]; for i in 0..n { let w = if round { i as f32 / n as f32 * std::f32::consts::TAU } else { CONE * (i as f32 / (n - 1) as f32 * 2.0 - 1.0) }; let o = Vec2::from_angle(w).rotate(a.dir); let v = 0.6 + 0.6 * sparks.chance(); sparks.add(Spark { at: Vec3::new(a.from.x, 0.35, a.from.y) + flat(o) * 0.4, speed: flat(o) * far * 2.3 * v + Vec3::Y * 0.5, drag: 2.4, fall: 1.0, life: 0.55, size: 0.065 * k, long: 2.4, color: if i % 3 == 0 { ICE } else { SNOW }, ..default() }); }
            }
            // three stars: three quick ripples; from four on `frost_holds` draws the true one
            if a.star == 3 {
                decals.light.sector(a.from, far * out(a.age / 0.25), a.dir, CONE, dim(ICE, 0.30 * (1.0 - a.age / 0.75)));
                for i in 0..3 { let t = (a.age - i as f32 * 0.11) / 0.42; if (0.0..1.0).contains(&t) { let r = far * out(t); ripple(&mut decals.paint, a.from, a.dir, r - 0.10, 0.22, false, dim(DEEP, 0.55 * (1.0 - t))); ripple(&mut decals.light, a.from, a.dir, r, 0.13, false, dim(if i == 0 { SNOW } else { ICE }, 1.0 - t * t)); } }
            }
            let t = a.age / 0.45; decals.light.wave(a.from, (0.5 + 0.8 * out(t)) * k, 0.09, dim(SNOW, 1.0 - t));
            a.age < 0.75
        }
        Moment::Strike => { if a.age == 0.0 { sparks.burst(Vec3::new(a.to.x, 0.55, a.to.y), Vec3::Y * 0.6, 4, 0.9, Spark { speed: Vec3::X * 2.4, fall: 7.0, life: 0.45, size: 0.06 * k, long: 1.8, color: SNOW, solid: true, ..default() }); } false }
        // the ice around somebody breaks
        Moment::Burst => {
            let r = match Kind::Frost.skill() { Skill::Bell { shard_reach, .. } => shard_reach as f32 / 1000.0 * CELL, _ => 1.0 };
            if a.age == 0.0 { ice_burst(a.to, 0.85 * k, if round { 22 } else { 18 }, sparks); }
            let t = a.age / 0.7; let open = out(a.age / 0.18); decals.light.disc(a.to, r * open, dim(ICE, 0.10 * (1.0 - t))); decals.light.wave(a.to, r * open, 0.10 * k, dim(SNOW, 1.0 - t)); frost_cracks(decals, a.to, r, 6, 2, open, 0.12 * k, 1.0 - t * t);
            a.age < 0.7
        }
        Moment::UltStart => {
            if a.age == 0.0 { sparks.burst(a.head - Vec3::Y * 0.5, Vec3::Y, 40, 0.9, Spark { speed: Vec3::Y * 4.2, fall: 3.0, life: 0.9, size: 0.12, color: SNOW, ..default() }); }
            if a.age < 0.6 { gather(sparks, a.muzzle, 1, 1.8, 0.10, ICE); }
            for i in 0..3 { let t = (a.age - i as f32 * 0.16) / 0.55; if (0.0..1.0).contains(&t) { decals.light.wave(a.from, 0.4 + 2.4 * out(t), 0.15, dim(if i == 1 { SNOW } else { ICE }, 1.0 - t)); } }
            a.age < 0.9
        }
        // `from` is the place of the one who breaks, not hers
        Moment::UltStroke => {
            let r = 1.6 * CELL; if a.age == 0.0 { ice_burst(a.from, 1.7, 34, sparks); }
            let t = a.age / 0.8; let open = out(a.age / 0.2); decals.light.disc(a.from, r * open, dim(ICE, 0.14 * (1.0 - t))); decals.light.wave(a.from, r * open, 0.16, dim(SNOW, 1.0 - t)); decals.light.wave(a.from, r * 0.6 * open, 0.07, dim(ICE, 1.0 - t));
            frost_cracks(decals, a.from, r, 7, 2, open, 0.18, 1.0 - t * t);
            a.age < 0.8
        }
        Moment::UltLast => frost_last(a, sparks, decals),
    }
}

/// The last ring: it draws the cold back into the bell, then the whole field cracks.
fn frost_last(a: &Act, sparks: &mut Sparks, decals: &mut Decals) -> bool {
    let half = Vec2::new(sim::board::COLS as f32, sim::board::ROWS as f32 / 2.0) * CELL; let long = half.x * 1.6;
    if a.age < a.wait {
        let t = a.age / a.wait; gather(sparks, a.muzzle, 2, 2.2, 0.11, SNOW); sparks.now.push(Spark { at: a.muzzle, size: 0.25 + 0.7 * t * t, color: dim(ICE, 0.4 + 0.6 * t), ..default() });
        for i in 0..3 { let q = (t + i as f32 / 3.0).min(1.0); decals.light.wave(a.from, long * (1.0 - q) + 0.5, 0.12, dim(ICE, 0.8 * t)); }
        return true;
    }
    let t = a.age - a.wait; let open = out(t / 0.35); let k = ((1.4 - t) / 0.5).clamp(0.0, 1.0);
    // long cracks from her to every edge, and four places where the ground bursts as the sound gets there
    frost_cracks(decals, a.from, long, 10, 5, open, 0.30, k);
    for i in 0..4 {
        let g = Vec2::new((i as f32 / 3.0 * 1.4 - 0.55) * half.x, if i % 2 == 0 { -0.5 } else { 0.45 } * half.y); let late = g.distance(a.from) / long * 0.3; if t < late { continue; } let open = out((t - late) / 0.25); if a.passes(a.wait + late) { ice_burst(g, 1.4, 22, sparks); }
        frost_cracks(decals, g, 1.4 * CELL, 5, 2, open, 0.16, k); decals.light.disc(g, 1.3 * CELL * open, dim(ICE, 0.10 * k));
    }
    for i in 0..3 { let t = (t - i as f32 * 0.10) / 0.6; if (0.0..1.0).contains(&t) { let r = long * out(t); decals.paint.wave(a.from, r - 0.2, 0.5, dim(DEEP, 0.5 * (1.0 - t))); decals.light.wave(a.from, r, 0.26, dim(if i == 0 { SNOW } else { ICE }, 1.0 - t)); } }
    t < 1.4
}

/// Ice on the ground with an edge that is not quite round, cracks in it and cold air above.
fn ice_sheet(d: &mut Decals, s: &mut Sparks, at: Vec2, r: f32, k: f32, dt: f32) {
    d.paint.disc(at, r, LinearRgba::new(0.20, 0.48, 0.72, 0.42 * k)); d.paint.wave(at, r, 0.10, dim(SNOW, 0.75 * k)); d.light.wave(at, r * 0.985, 0.22, dim(ICE, 0.35 * k));
    for i in 0..12 { let w = i as f32 * 0.5236 + (i as f32 * 5.3).sin() * 0.12; let o = Vec2::from_angle(w); let q = (i as f32 * 3.1).sin() * 0.5 + 0.5; d.paint.line(at + o * r * (0.90 - 0.10 * q), at + o * r, 0.10 + 0.08 * q, 0.0, 0.0, dim(SNOW, 0.6 * k), 0.0); }
    frost_cracks(d, at, r * 0.95, 8, 2, 1.0, 0.10, 0.65 * k);
    if s.chance() < dt * 16.0 * k { let o = Vec2::from_angle(s.chance() * std::f32::consts::TAU) * r * s.chance().sqrt(); s.add(Spark { at: Vec3::new(at.x + o.x, 0.1, at.y + o.y), speed: Vec3::new(0.25, 0.25, 0.0), drag: 0.3, life: 1.1, size: 0.24, color: MIST, solid: true, ..default() }); }
}

/// Reads the fight, never changes it. Stops with the fight, because what it draws hangs on the state of it.
fn frost_holds(s: &Session, dt: f32, sparks: &mut Sparks, decals: &mut Decals) {
    let Some(b) = s.battle().filter(|b| !b.over) else { return }; let part = s.step_part(); let time = decals.time; let speed = PEAL_SPEED as f32 / 1000.0 * CELL;
    for u in b.units.iter().filter(|u| u.kind == Kind::Frost && u.star >= 4 && u.up() && (u.spin > 0 || u.focus_n > 0)) {
        let Skill::Bell { reach, .. } = u.kind.skill() else { continue }; let reach = reach[u.star as usize - 3]; let far = reach as f32 / 1000.0 * CELL; let (at, k, round) = (to_ground(u.tunnel), frost_size(u.star), u.star == 5); let [x, y] = u.spin_dir.to_cells(); let dir = Vec2::new(x, y).normalize_or(Vec2::X);
        if u.focus_n > 0 { let left = u.focus_n as f32 - part; let grown = ((peal_out(reach) + ICE_STEPS) as f32 - left) * speed; ice_sheet(decals, sparks, at, grown.clamp(0.1, far), (left / 14.0).clamp(0.0, 1.0), dt); }
        if u.spin > 0 {
            let t = (peal_steps(reach) - u.spin) as f32 + part; let way = peal_out(reach) as f32; let turn = way + PEAL_TURN as f32; let home = t > turn;
            let r = if t <= way { t * speed } else if home { far - (t - turn) * speed } else { far }.clamp(0.0, far);
            if !round { decals.light.sector(at, if home { far } else { r }, dir, CONE, dim(ICE, 0.16 * if home { r / far } else { 1.0 })); }
            // out: blue ripples follow the front. back: the front is white and sharp, the ripples run behind it
            let (front, step) = if home { (SNOW, 0.34) } else { (ICE, -0.34) }; let beat = if (way..turn).contains(&t) { 0.7 + 0.3 * (time * 40.0).sin() } else { 1.0 };
            ripple(&mut decals.paint, at, dir, r + step * 0.5, 0.34 * k, round, dim(DEEP, 0.6)); ripple(&mut decals.light, at, dir, r, (if home { 0.20 } else { 0.15 }) * k, round, dim(front, beat));
            for i in 1..4 { let q = r + step * i as f32 * k; if q > 0.0 && q <= far { ripple(&mut decals.light, at, dir, q, 0.07 * k, round, dim(ICE, 0.75 - 0.2 * i as f32)); } }
            if home { for i in 0..if round { 16 } else { 5 } { let w = if round { i as f32 * 0.3927 } else { CONE * (i as f32 / 2.0 - 1.0) * 0.9 }; let o = Vec2::from_angle(w).rotate(dir); decals.light.streak(at + o * r, at + o * (r + 1.3 * k).min(far), 0.10 * k, dim(SNOW, 0.6)); } }
            if sparks.chance() < dt * 40.0 { let w = if round { sparks.chance() * std::f32::consts::TAU } else { CONE * (sparks.chance() * 2.0 - 1.0) }; let p = at + Vec2::from_angle(w).rotate(dir) * r; sparks.add(Spark { at: Vec3::new(p.x, 0.12, p.y), speed: Vec3::Y * 1.5, fall: 2.0, life: 0.5, size: 0.07 * k, color: SNOW, ..default() }); }
        }
    }
    // whoever is frozen keeps his colours: the ice is around his feet, only a little frost flies about him
    for (n, u) in b.units.iter().enumerate().filter(|(_, u)| u.side == Side::Zombies && u.up() && u.stun > 0 && u.slow_t > 0) {
        let at = s.unit_at(n); let k = (u.stun as f32 / 6.0).min(1.0); let size = stage::actor::STAR_SIZE[u.star as usize - 1].max(0.9); let r = 0.62 * size;
        decals.paint.disc(at, r, LinearRgba::new(0.30, 0.62, 0.85, 0.65 * k)); decals.paint.wave(at, r, 0.07, dim(SNOW, 0.9 * k)); decals.light.wave(at, r * 1.12, 0.10, dim(ICE, 0.5 * k));
        for i in 0..7 { let w = i as f32 * 0.8976 + n as f32; let o = Vec2::from_angle(w); let q = (i as f32 * 2.9 + n as f32).sin() * 0.5 + 0.5; let g = at + o * r * 0.86; let high = (0.16 + 0.15 * q) * size * k; sparks.now.push(Spark { at: Vec3::new(g.x, high * 0.7, g.y), speed: Vec3::new(o.x * 0.45, 1.0, o.y * 0.45), size: 0.10 * size, long: 1.2 + 2.0 * high, color: if i % 2 == 0 { SNOW } else { LinearRgba::rgb(0.40, 0.74, 0.95) }, solid: true, ..default() }); }
        if sparks.chance() < dt * 7.0 { let o = Vec3::new(sparks.chance() - 0.5, 0.5 + sparks.chance() * 0.7, sparks.chance() - 0.3) * size; sparks.add(Spark { at: Vec3::new(at.x, 0.0, at.y) + o, speed: Vec3::Y * 0.3, fall: 0.3, life: 0.7, size: 0.05, color: SNOW, ..default() }); }
    }
    // the ultimate: the cold runs over the whole field, the taps that are left circle around her, the one meant is ringed
    for x in b.ults.iter().flatten().filter(|x| b.units[x.by as usize].kind == Kind::Frost) {
        let t = (x.t - s.rules.ult_intro) as f32 + part; if t < 0.0 { continue; } let at = s.unit_at(x.by as usize); let half = Vec2::new(sim::board::COLS as f32, sim::board::ROWS as f32 / 2.0) * CELL;
        let q = t / 16.0; if q < 1.0 { let r = half.x * 1.9 * out(q); decals.light.wave(at, r, 0.35, dim(SNOW, 1.0 - q)); decals.light.wave(at, r * 0.9, 0.14, dim(ICE, 1.0 - q)); }
        let k = (t / 12.0).min(1.0); decals.light.line(Vec2::new(-half.x, 0.0), Vec2::new(half.x, 0.0), half.y / 0.7, 0.0, 0.0, dim(ICE, 0.11 * k), 0.0);
        if sparks.chance() < dt * 22.0 { let g = Vec2::new((sparks.chance() * 2.0 - 1.0) * half.x, (sparks.chance() * 2.0 - 1.0) * half.y); sparks.add(Spark { at: Vec3::new(g.x, 0.1, g.y), speed: Vec3::Y * 0.7, fall: -0.2, life: 1.0, size: 0.07, color: SNOW, ..default() }); }
        for i in 0..x.tries { let w = time * 1.6 + i as f32 * 0.785; let o = Vec2::from_angle(w) * 1.15; sparks.now.push(Spark { at: Vec3::new(at.x + o.x, 0.55, at.y + o.y), speed: Vec3::Y, size: 0.10, long: 1.9, color: SNOW, ..default() }); }
        let m = if x.taken { to_ground(x.last) } else { x.trail.first().map_or(at, |p| to_ground(*p)) };
        if x.halt == 0 && let Some(g) = b.units.iter().enumerate().filter(|(_, u)| u.side == Side::Zombies && u.up()).map(|(n, _)| s.unit_at(n)).filter(|g| g.distance(m) < 1.2 * CELL).min_by(|p, q| p.distance(m).total_cmp(&q.distance(m))) { decals.light.wave(g, 0.85 + 0.05 * (time * 12.0).sin(), 0.08, SNOW); decals.light.wave(g, 1.6 * CELL, 0.04, dim(ICE, 0.6)); }
    }
}

// ---- walnut doorkeeper: `nut` draws the moments; `nut_holds` reads the fight every frame and draws the hedge, who is taunted, and the rolling ball

const HUSK: LinearRgba = LinearRgba::rgb(0.50, 0.25, 0.08);
const EARTH: LinearRgba = LinearRgba::rgb(0.20, 0.13, 0.07);
const DUST: LinearRgba = LinearRgba::new(0.55, 0.43, 0.29, 0.40);
const CALL: LinearRgba = LinearRgba::rgb(1.0, 0.30, 0.10);
const PIT: LinearRgba = LinearRgba::new(0.015, 0.009, 0.004, 0.85);
fn nut_glow(star: u8) -> LinearRgba { match star { 5 => LinearRgba::rgb(1.0, 0.80, 0.34), 4 => LinearRgba::rgb(1.0, 0.62, 0.16), _ => LinearRgba::rgb(1.0, 0.46, 0.14) } }
fn nut_cells(x: i32) -> f32 { x as f32 / 1000.0 * CELL }
fn on_ground(p: Vec2, y: f32) -> Vec3 { Vec3::new(p.x, y, p.y) }

/// Broken shell and soil thrown along `way`.
fn husks(at: Vec2, way: Vec3, k: f32, count: usize, s: &mut Sparks) {
    s.burst(on_ground(at, 0.45 * k), way, count / 2, 0.55, Spark { speed: Vec3::X * 4.6 * k, fall: 10.0, drag: 0.8, life: 0.75, size: 0.085 * k, long: 1.7, color: HUSK, solid: true, ..default() });
    s.burst(on_ground(at, 0.10), way * 0.7 + Vec3::Y * 0.3, count - count / 2, 0.7, Spark { speed: Vec3::X * 2.6 * k, fall: 0.3, drag: 3.2, life: 0.65, size: 0.17 * k, color: DUST, solid: true, ..default() });
}
/// Cracks in the soil: dark, with a glow in them while they are young.
fn soil_cracks(d: &mut Decals, at: Vec2, reach: f32, arms: usize, open: f32, wide: f32, k: f32, c: LinearRgba) {
    let turn = at.x * 3.7 + at.y * 5.1;
    for i in 0..arms { let a = turn + i as f32 / arms as f32 * std::f32::consts::TAU; let bend = (turn + i as f32 * 2.3).sin() * 0.5; let p = at + Vec2::from_angle(a) * reach * 0.12; let q = p + Vec2::from_angle(a + bend * 0.4) * reach * 0.45 * open; let e = q + Vec2::from_angle(a + bend) * reach * 0.43 * open;
        for (from, to, w) in [(p, q, wide), (q, e, wide * 0.55)] { d.paint.line(from, to, w, 0.0, 0.0, dim(PIT, k), 0.0); d.light.line(from, to, w * 0.35, 0.0, 0.0, dim(c, k * k), 0.0); } }
}

fn nut(a: &Act, sparks: &mut Sparks, decals: &mut Decals) -> bool {
    let rank = a.star.clamp(3, 5) as usize - 3; let (k, c) = ([1.0, 1.25, 1.6][rank], nut_glow(a.star)); let Skill::Bash { reach, taunt_radius, wall, .. } = a.kind.skill() else { return false }; let half = 60f32.to_radians();
    match a.moment {
        Moment::Windup => {
            // he sinks into the soil: rings close in on him, dust is pressed out, and the ground tears where the thorns will come
            let t = (a.age / a.wait.max(0.01)).min(1.0); let far = nut_cells(reach + 400);
            decals.paint.spot(a.from, (0.5 + 0.55 * t) * k, dim(PIT, 0.8 * t)); decals.light.wave(a.from, (1.45 - 0.85 * out(t)) * k, 0.05 + 0.05 * t, dim(c, t)); decals.light.sector(a.from, far * (0.35 + 0.65 * t), a.dir, half, dim(c, 0.16 * t));
            if a.age < a.wait - 0.10 && sparks.chance() < 0.7 { let o = Vec2::from_angle(sparks.chance() * std::f32::consts::TAU); sparks.add(Spark { at: on_ground(a.from + o * 0.45 * k, 0.06), speed: on_ground(o * 1.5 * k, 0.25), drag: 3.0, life: 0.45, size: 0.13 * k, color: DUST, solid: true, ..default() }); }
            if rank > 0 { let mid = a.from + a.dir * nut_cells(WALL_AHEAD); let side = a.dir.perp() * nut_cells(wall[rank - 1]) * out(t); decals.paint.line(mid - side, mid + side, 0.05 + 0.13 * t, 0.0, 0.0, dim(PIT, t), 0.0); decals.light.line(mid - side, mid + side, 0.05, 0.0, 0.0, dim(c, 0.8 * t), 0.0); }
            a.age < a.wait
        }
        Moment::Cast => {
            let far = nut_cells(reach + 400); let front = a.from + a.dir * 0.55 * k;
            if a.age == 0.0 {
                sparks.add(Spark { at: on_ground(front, 0.6 * k), life: 0.12, size: 0.55 * k, color: c, ..default() }); husks(front, flat(a.dir) + Vec3::Y * 0.45, k, [18, 24, 34][rank], sparks);
                let n = [9, 12, 16][rank]; for i in 0..n { let o = Vec2::from_angle(half * (i as f32 / (n - 1) as f32 * 2.0 - 1.0)).rotate(a.dir); sparks.add(Spark { at: on_ground(a.from + o * 0.5, 0.25), speed: on_ground(o * far * 4.0, 0.2), drag: 4.5, life: 0.32, size: 0.085 * k, long: 3.0, color: c, ..default() }); }
            }
            // the blow: a heavy front that runs through the slice
            let t = a.age / 0.40; if t < 1.0 { let r = far * out(t); decals.light.sector(a.from, r, a.dir, half, dim(c, 0.42 * (1.0 - t))); for i in 0..6 { let p = |i: usize| a.from + Vec2::from_angle(half * (i as f32 / 3.0 - 1.0)).rotate(a.dir) * r; decals.paint.line(p(i), p(i + 1), 0.30 * k * (1.0 - 0.5 * t), 0.0, 0.0, dim(PIT, 0.55 * (1.0 - t)), 0.0); decals.light.line(p(i), p(i + 1), 0.17 * k * (1.0 - 0.5 * t), 0.0, 0.0, dim(c, 1.0 - t * t), 0.0); } }
            let q = a.age / 0.9; soil_cracks(decals, a.from, 1.0 * k, 5 + rank, out(a.age / 0.12), 0.10 * k, 1.0 - q, c);
            // the call: ripples to everybody who now has to go for him
            let call = nut_cells(taunt_radius[rank] + 400); for i in 0..3 { let t = (a.age - 0.08 - i as f32 * 0.13) / 0.55; if (0.0..1.0).contains(&t) { decals.light.wave(a.from, 0.4 + (call - 0.4) * out(t), (0.13 - 0.03 * i as f32) * k, dim(CALL, 1.0 - t * t)); } }
            a.age < 0.9
        }
        Moment::Strike => {
            if a.age == 0.0 { let at = on_ground(a.to, 0.6); sparks.add(Spark { at, life: 0.09, size: 0.34 * k, color: c, ..default() }); sparks.burst(at, flat(a.dir) * 0.6 + Vec3::Y * 0.5, 5, 0.8, Spark { speed: Vec3::X * 3.2 * k, fall: 9.0, life: 0.5, size: 0.065 * k, long: 1.9, color: HUSK, solid: true, ..default() }); }
            let t = a.age / 0.28; decals.light.wave(a.to, (0.30 + 0.50 * out(t)) * k, 0.09, dim(c, 1.0 - t));
            a.age < 0.28
        }
        Moment::UltStart => {
            if a.age == 0.0 { sparks.burst(a.head - Vec3::Y * 0.5, Vec3::Y, 36, 0.9, Spark { speed: Vec3::Y * 4.2, fall: 3.0, life: 0.9, size: 0.12, color: GOLD, ..default() }); husks(a.from, Vec3::Y * 0.6, 1.4, 20, sparks); }
            for i in 0..3 { let t = (a.age - i as f32 * 0.16) / 0.55; if (0.0..1.0).contains(&t) { decals.light.wave(a.from, 2.4 - 1.9 * out(t), 0.14, dim(if i == 1 { c } else { GOLD }, 1.0 - t)); } }
            a.age < 0.9
        }
        // he starts to roll, or bounces off the edge
        Moment::UltStroke => {
            if a.age == 0.0 { husks(a.from, flat(a.dir) * -0.5 + Vec3::Y * 0.5, 1.5, 22, sparks); }
            let t = a.age / 0.45; decals.light.wave(a.from, 0.7 + 1.3 * out(t), 0.16, dim(c, 1.0 - t)); a.age < 0.45
        }
        // the stop
        Moment::UltLast => {
            let r = nut_cells(ROLL_SLAM + 400);
            if a.age == 0.0 { sparks.add(Spark { at: on_ground(a.from, 0.8), life: 0.14, size: 1.3, color: c, ..default() }); husks(a.from, Vec3::Y * 0.7, 2.0, 46, sparks); for i in 0..20 { let o = Vec2::from_angle(i as f32 * 0.31416); sparks.add(Spark { at: on_ground(a.from + o * 0.8, 0.12), speed: on_ground(o * r * 2.6, 0.5), drag: 3.4, life: 0.6, size: 0.24, color: DUST, solid: true, ..default() }); } }
            let t = a.age / 1.3; soil_cracks(decals, a.from, r, 9, out(a.age / 0.16), 0.22, 1.0 - t * t, c); decals.light.disc(a.from, r * out(a.age / 0.25), dim(c, 0.22 * (1.0 - a.age / 0.5)));
            for i in 0..3 { let t = (a.age - i as f32 * 0.12) / 0.6; if (0.0..1.0).contains(&t) { decals.light.wave(a.from, r * out(t), 0.24 - 0.06 * i as f32, dim(if i == 0 { c } else { CALL }, 1.0 - t)); } }
            a.age < 1.3
        }
        Moment::Burst => false,
    }
}

/// One thorn of the hedge; true for the gilded ones of five stars.
#[derive(Component)]
pub struct Thorn(bool);
/// Where the ball has rolled, and how long ago.
#[derive(Default)]
pub struct Rolls { track: Vec<(Vec2, f32)>, tag: Option<MeshTag> }
#[derive(SystemParam)]
pub struct Grove<'w, 's> {
    commands: Commands<'w, 's>, look: ResMut<'w, Look>, images: ResMut<'w, Assets<Image>>, meshes: ResMut<'w, Assets<Mesh>>, mats: ResMut<'w, Assets<CharMat>>, me: Local<'s, Rolls>,
    thorns: Query<'w, 's, (&'static Thorn, &'static mut Transform, &'static mut Visibility), Without<crate::field::Body>>, bodies: Query<'w, 's, (&'static crate::field::Body, &'static mut Actor, &'static mut Playback, &'static mut Transform)>,
}

/// A piece of a bent thorn one metre high, from `a` to `b` of its height, in flat facets like the wood of his shell.
fn thorn_mesh(a: f32, b: f32, fat: f32) -> Mesh {
    const N: usize = 7; const M: usize = 5; let (mut p, mut n, mut uv, mut ix) = (vec![], vec![], vec![], vec![]);
    let at = |j: usize, k: usize| { let t = a + (b - a) * j as f32 / M as f32; let k = k % N; let w = k as f32 / N as f32 * std::f32::consts::TAU; let r = fat * (1.0 - t).max(0.0).powf(0.75) * (1.0 + 0.10 * (k as f32 * 2.4 + t * 5.0).sin()); Vec3::new(0.30 * t * t + r * w.cos(), t, r * w.sin()) };
    for j in 0..M { for k in 0..N { let q = [at(j, k), at(j + 1, k), at(j, k + 1), at(j + 1, k + 1)]; let f = ((q[1] - q[0]).cross(q[2] - q[0]) + (q[3] - q[1]).cross(q[3] - q[2])).normalize_or(Vec3::Y); let i = p.len() as u32; for (x, v) in q.iter().enumerate() { p.push(v.to_array()); n.push(f.to_array()); uv.push([(x / 2) as f32, 1.0 - (x % 2) as f32]); } ix.extend([i, i + 1, i + 2, i + 2, i + 1, i + 3]); } }
    Mesh::new(PrimitiveTopology::TriangleList, default()).with_inserted_attribute(Mesh::ATTRIBUTE_POSITION, p).with_inserted_attribute(Mesh::ATTRIBUTE_NORMAL, n).with_inserted_attribute(Mesh::ATTRIBUTE_UV_0, uv).with_inserted_indices(Indices::U32(ix))
}
/// Makes `count` more thorns; they show from the next frame on.
fn plant_thorns(g: &mut Grove, gold: bool, count: usize) -> Option<()> {
    if g.me.tag.is_none() { g.me.tag = g.look.take(); } let tag = g.me.tag.clone()?;
    let tip = if gold { (Srgba::rgb_u8(0xFF, 0xC8, 0x4A), 0.32, 0.45, 0.35) } else { (Srgba::rgb_u8(0xE8, 0xBE, 0x7C), 0.60, 0.0, 0.0) };
    let parts = [(thorn_mesh(0.0, 0.72, 0.17), (Srgba::rgb_u8(0x7A, 0x4C, 0x26), 0.78, 0.0, 0.0)), (thorn_mesh(0.64, 1.0, 0.20), tip)];
    let mut kit = vec![]; for (m, (c, rough, metal, glow)) in parts { let paint = g.look.plain(&mut g.images, c, rough, metal, glow); kit.push((g.meshes.add(m.with_generated_tangents().ok()?), g.mats.add(paint))); }
    for _ in 0..count { let e = g.commands.spawn((Thorn(gold), Transform::default(), Visibility::Hidden)).id(); for (mesh, mat) in &kit { let c = g.commands.spawn((Mesh3d(mesh.clone()), MeshMaterial3d(mat.clone()), tag.clone(), Transform::default(), Visibility::default())).id(); g.commands.entity(e).add_child(c); } }
    Some(())
}

/// Reads the fight, never changes it. With the end of the fight the hedge is gone and the ball is a walnut again.
fn nut_holds(s: &Session, dt: f32, sparks: &mut Sparks, decals: &mut Decals, g: &mut Grove) {
    let fight = s.battle().filter(|b| !b.over); let part = s.step_part(); let time = decals.time; let mut want: [Vec<Transform>; 2] = default(); let mut rolling: Option<(usize, f32, f32)> = None;
    if let Some(b) = fight {
        for (i, u) in b.units.iter().enumerate().filter(|(_, u)| u.kind == Kind::Nut && u.star >= 4 && u.up() && u.focus_n > 0) {
            let Skill::Bash { wall, .. } = u.kind.skill() else { continue }; let five = u.star >= 5; let c = nut_glow(u.star); let half = nut_cells(wall[five as usize]); let mid = to_ground(u.tunnel); let [x, y] = u.spin_dir.to_cells(); let dir = Vec2::new(x, y).normalize_or(Vec2::X); let side = dir.perp();
            let age = ((WALL_STEPS - u.focus_n) as f32 + part) / 30.0; let left = (u.focus_n as f32 - part) / 30.0; let open = out(age / 0.22); let k = (left / 0.35).clamp(0.0, 1.0); let deep = nut_cells(WALL_DEEP);
            decals.paint.line(mid - side * half * open, mid + side * half * open, deep * 1.1, 0.0, 0.0, dim(PIT, 0.62 * k), 0.0); let beat = 0.55 + 0.25 * (time * 6.0).sin();
            for z in [-1.0, 1.0] { let o = dir * deep * 1.25 * z; decals.light.line(mid - side * half * open + o, mid + side * half * open + o, 0.055, 0.0, 0.0, dim(c, beat * k), 0.0); }
            let n = if five { 17 } else { 8 };
            for j in 0..n {
                let q = j as f32 / (n - 1) as f32 * 2.0 - 1.0; let seed = (j * 7 + i * 3) as f32; let (r1, r2) = ((seed * 12.9898).sin(), (seed * 78.233).sin()); let late = q.abs() * if five { 0.30 } else { 0.16 };
                // shoots up past its height, sways back, and sinks again at the end
                let t = (age - late) / 0.20; if t <= 0.0 { continue; } let up = if t < 1.0 { 1.18 * out(t) } else { 1.0 + 0.18 * (-(t - 1.0) * 2.4).exp() * ((t - 1.0) * 5.0).cos() } * k; if up < 0.02 { continue; }
                let row = if j % 2 == 0 { 1.0 } else { -1.0 }; let at = mid + side * (q * half + 0.05 * r2) + dir * (row * deep * 0.55 + 0.04 * r1); let high = (if five { 1.30 } else { 1.08 }) * (1.0 + 0.22 * r1) * if j % 2 == 0 { 0.82 } else { 1.0 }; let wide = high * (0.68 + 0.12 * r2);
                // bent towards the enemy, spread a little to the sides
                let turn = Quat::from_rotation_y((-dir.y).atan2(dir.x) + 0.5 * r2); let lean = Quat::from_rotation_z(-0.22 - 0.10 * r1);
                want[five as usize].push(Transform { translation: on_ground(at, -0.04), rotation: turn * lean, scale: Vec3::new(wide, high * up, wide) });
                if t * 0.20 <= dt.max(1e-3) { sparks.burst(on_ground(at, 0.08), Vec3::Y * 0.9, 3, 0.7, Spark { speed: Vec3::Y * 2.6, fall: 9.0, life: 0.5, size: 0.09, color: EARTH, solid: true, ..default() }); sparks.add(Spark { at: on_ground(at, 0.15), speed: Vec3::Y * 0.6, drag: 2.0, life: 0.5, size: 0.20, color: DUST, solid: true, ..default() }); }
            }
        }
        // whoever has to go for him: a ring under his feet and an arrow that beats towards the walnut
        for (n, u) in b.units.iter().enumerate().filter(|(_, u)| u.up() && u.taunt > 0 && b.units.get(u.taunt_by as usize).is_some_and(|x| x.kind == Kind::Nut && x.up())) {
            let (at, to) = (s.unit_at(n), s.unit_at(u.taunt_by as usize)); let d = (to - at).normalize_or(Vec2::NEG_X); let size = STAR_SIZE[u.star as usize - 1]; let k = (u.taunt as f32 / 8.0).min(1.0); let beat = 0.5 + 0.5 * (time * 11.0).sin();
            decals.light.wave(at, 0.56 * size, 0.06, dim(CALL, 0.8 * k)); decals.light.arrow(at + d * (0.66 + 0.12 * beat) * size, d, 0.17 * size, dim(CALL, k));
        }
        for x in b.ults.iter().flatten().filter(|x| b.units[x.by as usize].kind == Kind::Nut && x.t > s.rules.ult_intro) {
            let n = x.by as usize; let at = s.unit_at(n); let v = x.fly.len() as f32 * 30.0 / sim::CELL as f32 * CELL; let big = x.kills.min(ROLL_MOST); let r = nut_cells(ROLL_REACH + ROLL_GROW * big); let c = nut_glow(5); let [dx, dy] = x.fly.to_cells(); let dir = Vec2::new(dx, dy).normalize_or(Vec2::X); rolling = Some((n, v, 1.0 + 0.07 * big as f32));
            if g.me.track.last().is_none_or(|p| p.0.distance(at) > 0.45) { g.me.track.push((at, 0.0)); if g.me.track.len() > 24 { g.me.track.remove(0); } }
            let fast = (v / 7.8).min(1.0); decals.paint.spot(at, r * 1.05, dim(PIT, 0.7)); decals.light.wave(at, r, 0.06 + 0.05 * fast, dim(c, 0.55 + 0.35 * fast)); decals.light.streak(at, at - dir * 2.6 * fast, r * 0.85, dim(c, 0.55 * fast));
            // where the hand pulls him: the difference to where he rolls is his weight
            if x.taken && x.was_down { let m = to_ground(x.last); let far = m.distance(at); if far > r { let w = (m - at) / far; decals.light.line(at + w * r, m, 0.05, 0.25, 2.0, dim(c, 0.6), time); } decals.light.wave(m, 0.28, 0.06, c); }
            if v > 1.0 && sparks.chance() < dt * 55.0 { let o = dir.perp() * (sparks.chance() - 0.5) * r * 1.4; let kick = on_ground(-dir * v * 0.25, 1.6 + sparks.chance() * 1.4); let j = sparks.chance() < 0.5; sparks.add(Spark { at: on_ground(at + o - dir * r * 0.5, 0.1), speed: kick, fall: if j { 8.0 } else { 0.4 }, drag: 1.4, life: 0.55, size: if j { 0.10 } else { 0.24 }, color: if j { EARTH } else { DUST }, solid: true, ..default() }); }
            // what he has rolled over sticks to him and goes round with him
            let ball = 0.98 * (1.0 + 0.07 * big as f32); for j in 0..(big * 3) as usize { let w = time * 7.0 * fast + j as f32 * 2.4; let z = ((j as f32 * 1.7).sin() * 0.75) * ball; let q = (ball * ball - z * z).max(0.01).sqrt(); let p = at + dir * w.sin() * q + dir.perp() * z; let y = ball + w.cos() * q; if y > 0.1 { sparks.now.push(Spark { at: on_ground(p, y), size: 0.13 + 0.03 * (j % 3) as f32, color: if j % 3 == 0 { LinearRgba::rgb(0.42, 0.36, 0.52) } else if j % 3 == 1 { EARTH } else { HUSK }, ball: true, ..default() }); } }
        }
    }
    // the furrow behind the ball
    if fight.is_none() { g.me.track.clear(); } for p in &mut g.me.track { p.1 += dt; } g.me.track.retain(|p| p.1 < 1.3);
    for w in g.me.track.windows(2) { let k = 1.0 - w[0].1 / 1.3; if w[0].0.distance(w[1].0) < 1.6 { decals.paint.line(w[0].0, w[1].0, 0.62, 0.0, 0.0, dim(PIT, 0.55 * k), 0.0); decals.light.line(w[0].0, w[1].0, 0.10, 0.0, 0.0, dim(GOLD, 0.45 * k * k), 0.0); } }
    // the clip turns once in a second, which fits 6.8 metres of ground
    for (body, mut a, mut p, _) in g.bodies.iter_mut().filter(|x| x.0.kind == Kind::Nut) {
        let mine = rolling.filter(|x| body.unit == Some(x.0)); let to = mine.map_or(1.0, |x| x.2); if (a.size - to).abs() > 0.002 { let now = a.size + (to - a.size) * (1.0 - (-dt * 9.0).exp()); a.size = now; } else if a.size != to { a.size = to; }
        if p.clip() == "ultimate" { let speed = mine.filter(|_| (26.0..=56.0).contains(&p.frame())).map_or(1.0, |x| (x.1 / 6.8).clamp(0.12, 1.6)); if p.speed != speed { p.speed = speed; } }
    }
    // the thorns of all hedges share one stock per star
    let mut have = [0usize; 2]; for (t, mut place, mut v) in &mut g.thorns { let i = t.0 as usize; let to = want[i].get(have[i]); have[i] += 1; let vis = if to.is_some() { Visibility::Inherited } else { Visibility::Hidden }; if *v != vis { *v = vis; } if let Some(to) = to { *place = *to; } }
    for i in 0..2 { if want[i].len() > have[i] && have[i] < 72 { let _ = plant_thorns(g, i == 1, want[i].len() - have[i]); } }
}

// ---- potato mine: `mine` draws what goes off; `mine_holds` reads the fight every frame: the lamp in the ground, the stars round his head, the heap he
// digs, his small mines, the crater, and which clip he shows

const SPUD: LinearRgba = LinearRgba::rgb(0.60, 0.34, 0.11);
const MASH: LinearRgba = LinearRgba::rgb(0.95, 0.74, 0.36);
const FUSE: LinearRgba = LinearRgba::rgb(1.0, 0.24, 0.10);
const STARS: LinearRgba = LinearRgba::rgb(1.0, 0.76, 0.20);
const CLODS: LinearRgba = LinearRgba::rgb(0.34, 0.19, 0.08);
fn mine_glow(star: u8) -> LinearRgba { match star { 5 => GOLD, 4 => LinearRgba::rgb(1.0, 0.46, 0.10), _ => FUSE } }
/// How far his blast reaches, to the edge of a body.
fn mine_reach() -> f32 { nut_cells(sim::Rules::default().unit(Kind::PotatoMine).range + 200) }

/// Earth goes straight up in a column, mash flies out in lumps, and one flash tells the star. `k` is the size, `count` the number of bits.
fn mine_burst(g: Vec2, r: f32, k: f32, count: usize, c: LinearRgba, s: &mut Sparks) {
    s.add(Spark { at: on_ground(g, 0.5 * k), life: 0.14, size: 0.55 * r, color: c, ..default() }); s.add(Spark { at: on_ground(g, 0.4 * k), life: 0.09, size: 0.34 * r, color: LinearRgba::rgb(1.0, 0.92, 0.7), ..default() });
    s.burst(on_ground(g, 0.15), Vec3::Y, count * 3 / 10, 0.15, Spark { speed: Vec3::Y * 6.4 * k.sqrt(), fall: 10.0, drag: 0.4, life: 0.95, size: 0.15 * k, color: CLODS, solid: true, ball: true, ..default() });
    s.burst(on_ground(g, 0.3), Vec3::Y * 0.9, count * 3 / 10, 0.75, Spark { speed: Vec3::Y * 4.2 * k.sqrt(), fall: 10.0, drag: 0.6, life: 0.85, size: 0.10 * k, long: 1.4, color: MASH, solid: true, ..default() });
    s.burst(on_ground(g, 0.2), Vec3::Y, count / 10, 0.35, Spark { speed: Vec3::Y * 2.6 * k, fall: 0.6, drag: 1.8, life: 0.9, size: 0.30 * k, color: DUST, solid: true, ..default() });
    let n = count * 3 / 10; for i in 0..n { let o = Vec2::from_angle((i as f32 + s.chance()) / n as f32 * std::f32::consts::TAU); s.add(Spark { at: on_ground(g + o * 0.2, 0.15), speed: on_ground(o * r * 4.4, 0.7), drag: 4.2, life: 0.34, size: 0.075 * k, long: 2.8, color: c, ..default() }); }
}
/// The spot afterwards: a scorched hole with lumps of mash around it, and the wave. `t` from 0 to 1.
fn mine_scar(g: Vec2, r: f32, age: f32, life: f32, c: LinearRgba, d: &mut Decals) {
    let t = age / life; let dry = ((1.0 - t) / 0.5).clamp(0.0, 1.0); let open = out(age / 0.12); d.paint.spot(g, r * 0.75 * open, dim(PIT, dry));
    let turn = g.x * 5.3 + g.y * 2.7; for i in 0..7 { let a = turn + i as f32 * 0.898; let q = (a * 7.7).sin() * 0.5 + 0.5; d.paint.disc(g + Vec2::from_angle(a) * r * (0.45 + 0.42 * q) * open, r * (0.05 + 0.055 * (1.0 - q)), dim(LinearRgba::rgb(0.66, 0.42, 0.15), 0.8 * dry)); }
    let w = age / 0.36; if w < 1.0 { d.light.wave(g, r * (0.2 + 0.8 * out(w)), 0.06 + 0.07 * r, dim(c, 1.0 - w)); d.light.disc(g, r * out(w), dim(c, 0.30 * (1.0 - w))); }
}

fn mine(a: &Act, sparks: &mut Sparks, decals: &mut Decals) -> bool {
    let i = a.star.clamp(1, 5) as usize - 1; let c = mine_glow(a.star);
    match a.moment {
        Moment::Cast => {
            let r = mine_reach(); let k = [0.85, 0.95, 1.1, 1.3, 1.6][i];
            if a.age == 0.0 { mine_burst(a.from, r, k, [40, 46, 58, 68, 84][i], c, sparks); }
            if a.star >= 3 { soil_cracks(decals, a.from, r * 0.9, 4 + i, out(a.age / 0.12), 0.07 * k, (1.0 - a.age / 0.9).max(0.0), c); }
            mine_scar(a.from, r, a.age, 0.9, c, decals); a.age < 0.9
        }
        // one of the small ones
        Moment::Burst => { let r = nut_cells(sim::data::MINELET_REACH + 200); if a.age == 0.0 { mine_burst(a.to, r, 0.8, 24, c, sparks); } mine_scar(a.to, r, a.age, 0.6, c, decals); a.age < 0.6 }
        Moment::Strike => { if a.age == 0.0 { sparks.burst(on_ground(a.to, 0.6), Vec3::Y * 0.6, 4, 0.8, Spark { speed: Vec3::X * 2.6, fall: 8.0, life: 0.45, size: 0.08, color: MASH, solid: true, ..default() }); } false }
        Moment::UltStart => {
            if a.age == 0.0 { mine_burst(a.from, 1.2, 1.1, 40, GOLD, sparks); }
            for i in 0..3 { let t = (a.age - i as f32 * 0.16) / 0.55; if (0.0..1.0).contains(&t) { decals.light.wave(a.from, 2.4 - 1.9 * out(t), 0.14, dim(if i == 1 { FUSE } else { GOLD }, 1.0 - t)); } }
            a.age < 0.9
        }
        // off he goes
        Moment::UltStroke => { if a.age == 0.0 { husks(a.from, Vec3::Y * 0.5 - flat(a.dir) * 0.4, 1.7, 24, sparks); } let t = a.age / 0.45; decals.light.wave(a.from, 0.7 + 1.5 * out(t), 0.16, dim(GOLD, 1.0 - t)); a.age < 0.45 }
        // down: one ring after the other, as fast as the rules let them run
        Moment::UltLast => {
            let far = nut_cells(sim::data::SWELL_REACH); let speed = nut_cells(sim::data::SWELL_SPEED) * 30.0;
            if a.age == 0.0 { mine_burst(a.from, 2.4, 2.4, 96, GOLD, sparks); }
            for i in 0..3 { let gap = i as f32 * 8.0 / 30.0; let r = (a.age - gap) * speed; if r <= 0.0 || a.age - gap > far / speed + 0.25 { continue; } let gone = ((a.age - gap - far / speed) / 0.25).clamp(0.0, 1.0); let r = r.min(far); let k = (1.0 - gone) * [1.0, 0.7, 0.55][i];
                decals.paint.ring(a.from, (r - 0.18).max(0.05), 0.34, dim(PIT, 0.6 * k)); decals.light.ring(a.from, r, [0.34, 0.22, 0.16][i], dim(if i == 1 { FUSE } else { GOLD }, k));
                if gone == 0.0 && i < 2 { for _ in 0..2 { let o = Vec2::from_angle(sparks.chance() * std::f32::consts::TAU); sparks.add(Spark { at: on_ground(a.from + o * r, 0.1), speed: on_ground(o * 2.0, 2.8), fall: 9.0, drag: 0.6, life: 0.5, size: 0.13, color: if i == 0 { EARTH } else { MASH }, solid: true, ..default() }); } } }
            let t = a.age / 1.5; soil_cracks(decals, a.from, 2.6, 9, out(a.age / 0.14), 0.20, (1.0 - t * t).max(0.0), GOLD); decals.light.disc(a.from, far * out(a.age / 0.4), dim(GOLD, 0.20 * (1.0 - a.age / 0.45))); a.age < 1.5
        }
        Moment::Windup => false,
    }
}

/// A small mine: a potato with a red lamp. `lit` is how bright the lamp is.
fn minelet(at: Vec3, lit: f32, c: LinearRgba, s: &mut Sparks) {
    s.now.push(Spark { at, size: 0.17, color: SPUD, ball: true, ..default() }); let top = at + Vec3::Y * 0.19; s.now.push(Spark { at: top, size: 0.062, color: c * (0.35 + 0.65 * lit), ball: true, ..default() });
    if lit > 0.05 { s.now.push(Spark { at: top, size: 0.24, color: dim(c, 0.75 * lit), ..default() }); }
}

fn mine_holds(s: &Session, dt: f32, sparks: &mut Sparks, decals: &mut Decals, g: &mut Grove) {
    use sim::data::{CRATER_REACH, CRATER_STEPS, MINELET_FLIGHT, MINELET_REACH, MINE_DIG, MINE_OUT, SWELL_LEAP, SWELL_STEPS};
    let time = decals.time; let part = s.step_part(); let Some(b) = s.battle().filter(|b| !b.over) else { for (_, mut a, _, _) in g.bodies.iter_mut().filter(|x| x.0.kind == Kind::PotatoMine && x.1.size != 1.0) { a.size = 1.0; } return };
    for (n, u) in b.units.iter().enumerate().filter(|(_, u)| u.kind == Kind::PotatoMine) {
        let at = s.unit_at(n); let size = STAR_SIZE[u.star as usize - 1]; let c = mine_glow(u.star);
        if let Some((spot, left)) = u.crater() && !u.in_ult { let spot = to_ground(spot); let left = left as f32 - part; let k = (left / 12.0).clamp(0.0, 1.0); let open = out((CRATER_STEPS as f32 - left) / 8.0); let r = nut_cells(CRATER_REACH) * open;
            decals.paint.disc(spot, r, LinearRgba::new(0.035, 0.022, 0.012, 0.50 * k)); decals.paint.spot(spot, r * 0.8, dim(PIT, 0.8 * k)); decals.paint.ring(spot, r, 0.24, dim(EARTH, k)); decals.light.ring(spot, r, 0.05, dim(c, 0.55 * k)); for i in 0..12 { let w = i as f32 * 0.5236 + 0.2; let o = Vec2::from_angle(w); decals.paint.disc(spot + o * r, 0.13 + 0.06 * (w * 5.0).sin(), dim(SPUD, 0.85 * k)); } }
        for m in u.minelets() { let to = to_ground(m.at);
            if m.air > 0 { let k = (1.0 - (m.air as f32 - part) / MINELET_FLIGHT as f32).clamp(0.0, 1.0); let p = at.lerp(to, k); decals.paint.spot(to, 0.25 + 0.2 * k, dim(SHADE, 0.4 + k)); minelet(on_ground(p, 0.6 * (1.0 - k) + 0.14 * k + 4.0 * k * (1.0 - k) * 1.3), 1.0, c, sparks); sparks.now.push(Spark { at: on_ground(p, 0.5 + 4.0 * k * (1.0 - k) * 1.2), size: 0.26, color: dim(c, 0.4), ..default() }); }
            else { let hot = m.fuse > 0; let lit = if hot { if (time * 14.0).fract() < 0.6 { 1.0 } else { 0.1 } } else { ((time * 1.3 + to.x).fract() * 6.0 - 5.0).max(0.0) }; decals.paint.spot(to, 0.30, SHADE); minelet(on_ground(to, 0.13), lit, c, sparks); decals.light.ring(to, nut_cells(MINELET_REACH), 0.04, dim(c, if hot { 0.9 } else { 0.22 })); } }
        if !u.up() || u.in_ult { continue; }
        if u.buried() { let ready = u.arming(&s.rules); let reach = nut_cells(s.rules.unit(u.kind).range); let head = on_ground(at, 0.62 * size);
            if u.wind > 0 { let k = 1.0 - (u.wind as f32 - part).max(0.0) / s.rules.unit(u.kind).windup as f32; let on = (k * k * 6.0).fract() < 0.6; if on { decals.light.disc(at, reach * (0.35 + 0.65 * k), dim(FUSE, 0.42)); sparks.now.push(Spark { at: head, size: 0.55 * size, color: FUSE, ..default() }); } decals.light.ring(at, reach, 0.10, dim(FUSE, 0.5 + 0.5 * k)); if sparks.chance() < dt * 60.0 { let o = Vec2::from_angle(sparks.chance() * 6.283); sparks.add(Spark { at: on_ground(at + o * 0.4 * size, 0.08), speed: on_ground(o * 0.8, 2.2), fall: 8.0, life: 0.4, size: 0.08, color: EARTH, solid: true, ..default() }); } }
            else if ready < 1000 { decals.paint.dial(at, 0.58 * size, 0.07, ready as f32 / 1000.0, dim(c, 0.75)); }
            else { let k = (time * 0.9 + n as f32 * 0.37).fract(); let lit = if k < 0.14 { 1.0 } else { (1.0 - (k - 0.14) / 0.3).max(0.0) }; decals.light.ring(at, reach, 0.04, dim(c, 0.20 + 0.18 * lit)); if lit > 0.02 { sparks.now.push(Spark { at: head, size: 0.36 * size, color: dim(c, 0.8 * lit), ..default() }); decals.light.spot(at, 0.95 * size, dim(c, 0.40 * lit)); } } }
        else if u.focus_n < MINE_OUT { for i in 0..4 { let w = time * 4.6 + i as f32 * 1.5708; let p = on_ground(at, 1.12 * size) + Vec3::new(w.cos(), 0.10 * (w * 2.0).sin(), w.sin() * 0.6) * 0.46 * size; let q = time * 5.0 + i as f32; for z in [0.0, 1.5708] { sparks.now.push(Spark { at: p, speed: Vec3::new((q + z).cos(), (q + z).sin(), 0.0), size: 0.045 * size, long: 2.6, color: STARS, ..default() }); } } }
        else { let k = (u.focus_n - MINE_OUT) as f32 / MINE_DIG as f32; decals.paint.spot(at, 0.75 * size, dim(PIT, 0.8)); if sparks.chance() < dt * 70.0 { let w = Vec2::from_angle(time * 21.0 + sparks.chance()); sparks.add(Spark { at: on_ground(at + w * 0.34 * size, 0.12), speed: on_ground(w * 1.9, 2.6 - k), fall: 8.0, drag: 0.6, life: 0.6, size: 0.10 * size, color: CLODS, solid: true, ball: true, ..default() }); if sparks.chance() < 0.4 { sparks.add(Spark { at: on_ground(at + w * 0.4 * size, 0.1), speed: on_ground(w * 0.9, 0.5), life: 0.6, size: 0.20 * size, color: DUST, solid: true, ..default() }); } } }
    }
    for (body, mut a, mut p, mut place) in g.bodies.iter_mut().filter(|x| x.0.kind == Kind::PotatoMine) {
        let Some(u) = body.unit.and_then(|n| b.units.get(n)).filter(|u| u.up()) else { if a.size != 1.0 { a.size = 1.0; } continue }; let mut size = 1.0; let clip = p.clip().to_string(); let kit = a.kit.clone();
        if u.in_ult { let t = b.ult_of(u.side).map_or(0.0, |x| (x.t - s.rules.ult_intro) as f32 + part); let (full, down) = (SWELL_STEPS as f32, (SWELL_STEPS + SWELL_LEAP) as f32); let big = 0.75;
            if t < down { let k = (t / full).clamp(0.0, 1.0); size = 1.0 + big * k.powf(0.8) + 0.05 * k * (t * 1.9).sin(); let q = (t - full) / (down - full); if q > 0.0 { place.translation.y += 4.0 * q * (1.0 - q) * 2.6; }
                let me = Vec2::new(place.translation.x, place.translation.z); decals.paint.spot(me, 0.8 * size, SHADE); if t > 0.0 && q <= 0.0 { if sparks.chance() < dt * 45.0 { gather(sparks, on_ground(me, 1.2 * size), 1, 2.4, 0.10, if sparks.now.len() % 2 == 0 { GOLD } else { FUSE }); } decals.light.wave(me, (2.2 - 1.2 * k) * (1.0 + 0.05 * (t * 1.3).sin()), 0.10, dim(GOLD, 0.4 + 0.6 * k)); }
                // where he will come down, and how far it will be felt
                if t > 0.0 { let to = to_ground(u.tunnel); let far = nut_cells(sim::data::SWELL_REACH); decals.paint.spot(to, 1.6 * k, dim(SHADE, 1.2)); decals.light.ring(to, far * k, 0.07, dim(GOLD, 0.65)); decals.light.ring(to, 1.5 * (1.6 - 0.6 * q.max(0.0)), 0.12, dim(FUSE, 0.9 * k)); } }
            else { size = 1.0 + big * (1.0 - (t - down) / 12.0).max(0.0); if clip != "slam" { p.play_from(&kit, "slam", 0.0, 1.0, 0.0); } } }
        else if u.risen { if u.focus_n >= MINE_OUT { if clip != "cast" && !(clip == "hit" && !p.done) { p.play_from(&kit, "cast", (u.focus_n - MINE_OUT) as f32, 1.0, 0.08); } }
            else if !(matches!(clip.as_str(), "attack" | "hit" | "dazed") && !p.done) || (clip == "dazed" && p.frame() >= 47.0) { let on = clip == "dazed" || clip == "idle" && p.frame() < 2.0; p.play_from(&kit, "dazed", 0.0, 1.0, if on { 0.0 } else { 0.12 }); } }
        // in the ground nobody sees him flinch; after his leap he digs in where he is
        else if clip == "slam" { p.play_from(&kit, "cast", 5.0, 1.0, 0.1); } else if matches!(clip.as_str(), "hit" | "dazed") { p.play(&kit, "idle", 0.1); }
        if a.size != size { a.size = size; }
    }
}

// ---- chomper: `chomp` draws the moments of skill and ultimate; `chomp_holds` reads the fight every frame: the jaws that close, whom he
// swallows, the crumbs, how long he still chews, the wind he draws, and which clip he shows. At most 20 bits a frame for each of them.

const CORAL: LinearRgba = LinearRgba::rgb(1.0, 0.24, 0.13);
const TOOTH: LinearRgba = LinearRgba::rgb(1.0, 0.88, 0.62);
const BONE: LinearRgba = LinearRgba::rgb(0.86, 0.74, 0.52);
const CRUMB: LinearRgba = LinearRgba::rgb(0.40, 0.32, 0.52);
const GUST: LinearRgba = LinearRgba::rgb(1.0, 0.58, 0.34);
fn chomp_glow(star: u8) -> LinearRgba { match star { 5 => GOLD, 4 => LinearRgba::rgb(1.0, 0.46, 0.18), _ => CORAL } }

/// Two rows of teeth that close round somebody. `age` in seconds; false when they are gone.
struct Snap { at: Vec2, dir: Vec2, size: f32, star: u8, age: f32 }
/// Somebody on his way down, and the one who has him.
struct Morsel { unit: usize, by: usize, age: f32 }
#[derive(Default)]
pub struct Jaws { snaps: Vec<Snap>, down: Vec<Morsel>, spit: Vec<usize> }

fn snap_shut(x: &Snap, sparks: &mut Sparks, decals: &mut Decals) -> bool {
    const SHUT: f32 = 0.09; const LIFE: f32 = 0.30; let c = chomp_glow(x.star); let r = 0.52 * x.size; let k = (x.age / SHUT).min(1.0); let fade = (1.0 - (x.age - SHUT) / (LIFE - SHUT)).clamp(0.0, 1.0); let side = x.dir.perp();
    let n = if x.star >= 5 { 4 } else { 3 }; let gap = 1.15 * r * (1.0 - k * k);
    for i in 0..n { let q = (i as f32 + 0.5) / n as f32 * 2.0 - 1.0; let p = x.at + side * q * r - x.dir * q * q * r * 0.5;
        for up in [1.0f32, -1.0] { let y = 0.62 * x.size + up * (gap + 0.13 * x.size); sparks.now.push(Spark { at: on_ground(p, y.max(0.08)), speed: Vec3::Y * -up, size: 0.085 * x.size, long: 2.2, color: dim(TOOTH, 0.9 * fade), ..default() }); } }
    for z in [-1.0, 1.0] { let o = Vec2::from_angle(z * 1.3 * (1.0 - k) + z * 0.12).rotate(x.dir); decals.light.streak(x.at - x.dir * r * 0.6, x.at - x.dir * r * 0.6 + o * 2.1 * r, 0.20 * x.size, dim(c, 0.9 * fade)); }
    if x.age >= SHUT { decals.light.wave(x.at, r * (0.7 + 0.9 * out((x.age - SHUT) / (LIFE - SHUT))), 0.09 * x.size, dim(c, fade)); }
    x.age < LIFE
}

fn chomp(a: &Act, sparks: &mut Sparks, decals: &mut Decals) -> bool {
    let size = STAR_SIZE[a.star.clamp(1, 5) as usize - 1]; let c = chomp_glow(a.star);
    match a.moment {
        // he crouches: the way his neck will take, and a mouth that opens round the one he means
        Moment::Windup => { let t = (a.age / a.wait.max(0.01)).min(1.0); decals.paint.line(a.from, a.from.lerp(a.to, out(t)), 0.16 * size, 0.0, 0.0, dim(PIT, 0.45 * t), 0.0); decals.light.ring(a.to, 0.95 - 0.35 * out(t), 0.07, dim(c, t)); decals.light.arrow(a.to + a.dir * (0.95 - 0.2 * t), -a.dir, 0.20, dim(c, t)); if a.age < a.wait - 0.1 { gather(sparks, a.muzzle, 1, 0.7 * size, 0.06, c); } a.age < a.wait }
        // the neck is out: his tongue reaches the rest of the way, then everything snaps back
        Moment::Cast => {
            let far = (a.to - a.from).length(); let back = (1.0 - (a.age - 0.10) / 0.20).clamp(0.0, 1.0); let (near, tip) = (0.7 * size, (far * back).max(0.7 * size));
            if a.age < 0.30 { for i in 0..12 { let q = i as f32 / 11.0; let p = a.from + a.dir * (near + (tip - near) * q); sparks.now.push(Spark { at: on_ground(p, 0.85 * size * (1.0 - q) + 0.62 * q), size: (0.10 + 0.05 * q) * size, color: LinearRgba::rgb(0.86, 0.17, 0.24), solid: true, ball: true, ..default() }); } }
            if a.age == 0.0 { sparks.burst(on_ground(a.to, 0.6), -flat(a.dir), 6, 0.6, Spark { speed: Vec3::X * 3.0, fall: 6.0, life: 0.4, size: 0.08, color: TOOTH, ..default() }); }
            let k = 1.0 - a.age / 0.4; decals.light.streak(a.to, a.from, 0.30 * size, dim(c, 0.8 * k)); decals.light.wave(a.to, 0.4 + 0.6 * out(a.age / 0.4), 0.10, dim(c, k)); a.age < 0.4
        }
        Moment::Strike => { if a.age == 0.0 { sparks.burst(on_ground(a.to, 0.7), flat(a.dir) + Vec3::Y * 0.6, 4, 0.6, Spark { speed: Vec3::X * 2.8, fall: 8.0, life: 0.45, size: 0.075, color: CRUMB, solid: true, ..default() }); } false }
        Moment::UltStart => {
            if a.age == 0.0 { sparks.burst(a.head - Vec3::Y * 0.4, Vec3::Y, 18, 0.9, Spark { speed: Vec3::Y * 4.0, fall: 3.5, life: 0.9, size: 0.13, long: 1.6, color: CORAL, solid: true, ..default() }); }
            for i in 0..3 { let t = (a.age - i as f32 * 0.16) / 0.55; if (0.0..1.0).contains(&t) { decals.light.wave(a.from, 0.4 + 2.2 * out(t), 0.14, dim(if i == 1 { CORAL } else { GOLD }, 1.0 - t)); } } a.age < 0.9
        }
        Moment::UltStroke => { let t = a.age / 0.5; decals.light.sector(a.from, nut_cells(sim::data::GAPE_REACH) * out(t), a.dir, 0.70, dim(GUST, 0.30 * (1.0 - t))); a.age < 0.5 }
        // the bite, as big as the maw itself
        Moment::UltLast => {
            let at = a.from + a.dir * nut_cells(1100); if a.age < a.wait { let t = a.age / a.wait; decals.light.ring(at, 2.6 - 0.8 * t, 0.12, dim(GOLD, t)); return true; } let t = a.age - a.wait;
            if a.passes(a.wait) { sparks.add(Spark { at: on_ground(at, 0.9), life: 0.12, size: 1.1, color: TOOTH, ..default() }); sparks.burst(on_ground(at, 0.6), Vec3::Y * 0.7, 18, 0.9, Spark { speed: Vec3::Y * 5.0, fall: 9.0, drag: 0.5, life: 0.8, size: 0.13, color: CRUMB, solid: true, ..default() }); }
            let k = (1.0 - t / 0.8).max(0.0); let r = nut_cells(1500); decals.light.wave(at, r * (0.35 + 0.65 * out(t / 0.3)), 0.24, dim(GOLD, k)); soil_cracks(decals, at, r, 7, out(t / 0.12), 0.13, k, GOLD);
            snap_shut(&Snap { at, dir: a.dir, size: 2.9, star: 5, age: t }, sparks, decals); t < 0.8
        }
        Moment::Burst => false,
    }
}

/// A bone, end over end, with a dusty trail.
fn bone_shot(f: &Fly, sparks: &mut Sparks, decals: &mut Decals) -> bool {
    if f.shot.make != Make::Heavy { return false; }
    let k = if f.star >= 5 { 1.35 } else { 1.0 }; let spin = f.age * 21.0; let way = f.dir * spin.cos() + Vec3::Y * spin.sin(); let side = way.cross(Vec3::Y.cross(f.dir)).normalize_or(Vec3::Y); let long = 0.30 * k;
    for i in 0..3 { sparks.now.push(Spark { at: f.at + way * long * (i as f32 - 1.0) * 0.55, size: 0.085 * k, color: BONE, solid: true, ball: true, ..default() }); }
    for z in [-1.0, 1.0] { for y in [-1.0, 1.0] { sparks.now.push(Spark { at: f.at + way * long * z + side * 0.075 * k * y, size: 0.115 * k, color: BONE, solid: true, ball: true, ..default() }); } }
    let g = Vec2::new(f.at.x, f.at.z); let d = Vec2::new(f.dir.x, f.dir.z); let c = chomp_glow(f.star); let tail = (f.age * 15.0).min(1.7 * k);
    decals.paint.spot(g, 0.34 * k, SHADE); decals.light.streak(g, g - d * tail, 0.30 * k, dim(c, 0.85)); if sparks.chance() < 0.5 { sparks.add(Spark { at: f.at, speed: -f.dir * 1.2, drag: 1.5, life: 0.28, size: 0.13 * k, color: dim(c, 0.7), ..default() }); } true
}

fn chomp_holds(s: &Session, dt: f32, inbox: &mut MessageReader<Happened>, m: &mut Jaws, sparks: &mut Sparks, decals: &mut Decals, g: &mut Grove) {
    use sim::data::{CHEW_STEPS, GAPE_REACH, GAPE_STEPS, GAPE_SUCK};
    let Some(b) = s.battle() else { inbox.clear(); *m = default(); return }; let time = decals.time; let part = s.step_part(); let his = |n: usize| b.units.get(n).filter(|u| u.kind == Kind::Chomper); let way = |u: &sim::battle::Unit| { let [x, y] = u.face.to_cells(); Vec2::new(x, y).normalize_or(Vec2::X) };
    m.spit.clear();
    for Happened(e) in inbox.read() { match *e {
        MatchEvent::NightBegins { .. } => *m = default(),
        MatchEvent::Fight(Event::Hit { by, to, cause, .. }) => if let Some(u) = his(by as usize) {
            let (at, size) = (s.unit_at(to as usize), STAR_SIZE[u.star as usize - 1]); let dir = (at - s.unit_at(by as usize)).normalize_or(way(u));
            if cause == sim::battle::Cause::Melee && !b.over { m.snaps.push(Snap { at, dir, size, star: u.star, age: 0.0 }); }
            if u.belly().contains(&to) && !m.down.iter().any(|x| x.unit == to as usize) { m.down.push(Morsel { unit: to as usize, by: by as usize, age: 0.0 }); }
        },
        MatchEvent::Fight(Event::ShotFired { by, .. }) => if his(by as usize).is_some_and(|u| !u.chewing()) && !m.spit.contains(&(by as usize)) { m.spit.push(by as usize); },
        _ => {}
    } }
    // whoever has gone down is gone: he shrinks into the mouth and leaves nobody lying on the ground
    let mouths: Vec<(usize, Vec3)> = m.down.iter().filter_map(|x| { let u = his(x.by)?; let size = STAR_SIZE[u.star as usize - 1]; Some((x.by, on_ground(s.unit_at(x.by) + way(u) * 0.62 * size, 0.85 * size))) }).collect();
    let mouth = |by: usize| mouths.iter().find(|q| q.0 == by).map(|q| q.1);
    for (body, _, _, mut place) in g.bodies.iter_mut() {
        let Some(x) = m.down.iter().find(|x| body.unit == Some(x.unit)) else { continue }; let Some(to) = mouth(x.by) else { continue }; let k = (x.age / 0.16).min(1.0); place.translation = place.translation.lerp(to, k * k); place.scale *= (1.0 - k).max(0.001);
    }
    for x in &mut m.down { if x.age == 0.0 && !b.over && let Some(to) = mouth(x.by) { let c = his(x.by).map_or(CORAL, |u| chomp_glow(u.star)); gather(sparks, to, 9, 1.0, 0.08, c); } if x.age < 0.3 && !b.over && let Some(u) = his(x.by) { let t = x.age / 0.3; decals.light.wave(s.unit_at(x.by), (1.7 - 1.2 * out(t)) * STAR_SIZE[u.star as usize - 1], 0.12, dim(chomp_glow(u.star), 1.0 - t)); } x.age += dt; }
    if b.over { m.snaps.clear(); for (_, _, mut p, _) in g.bodies.iter_mut().filter(|x| x.0.kind == Kind::Chomper && x.2.clip() == "chew") { p.done = true; } return; }
    m.snaps.retain_mut(|x| { let on = snap_shut(x, sparks, decals); x.age += dt; on });
    for (n, u) in b.units.iter().enumerate().filter(|(_, u)| u.kind == Kind::Chomper && u.up()) {
        let (at, size, dir, c) = (s.unit_at(n), STAR_SIZE[u.star as usize - 1], way(u), chomp_glow(u.star)); let lips = on_ground(at + dir * 0.42 * size, 0.86 * size);
        if u.chewing() {
            // how long he still has his mouth full: his enemies want to know it as well
            let left = (u.focus_n as f32 / CHEW_STEPS as f32).clamp(0.0, 1.0); decals.paint.dial(at, 0.60 * size, 0.09, left, dim(c, 0.85));
            if sparks.chance() < dt * if u.lit { 26.0 } else { 14.0 } { let o = Vec3::new(sparks.chance() - 0.5, 0.5 * sparks.chance(), sparks.chance() - 0.5); let bone = sparks.chance() < 0.35; sparks.add(Spark { at: lips + o * 0.3 * size, speed: flat(dir) * 0.8 + o * 2.2 + Vec3::Y * 0.8, fall: 7.0, life: 0.6, size: if bone { 0.075 } else { 0.06 } * size, color: if bone { BONE } else { CRUMB }, solid: true, ..default() }); }
        } else if u.in_ult {
            let t = b.ult_of(u.side).map_or(0.0, |x| (x.t - s.rules.ult_intro) as f32 + part) - GAPE_STEPS as f32; let whole = GAPE_SUCK as f32; if !(0.0..whole).contains(&t) { continue; }
            // the wind: long lines that run into his mouth, faster and faster
            let far = nut_cells(GAPE_REACH); let k = (t / 6.0).min(1.0) * ((whole - t) / 5.0).clamp(0.0, 1.0); let mid = at + dir * 0.8 * size; decals.light.sector(at, far, dir, 0.70, dim(GUST, 0.16 * k)); let pace = 1.5 + 1.3 * t / whole;
            for i in 0..9 { let q = 1.0 - (time * pace + i as f32 * 0.379).fract(); let o = Vec2::from_angle(((i as f32 * 0.618).fract() - 0.5) * 1.35).rotate(dir); let head = at + o * (far * q * q).max(0.7 * size); let tail = head + o * (0.5 + 1.5 * q); decals.light.streak(head, tail, 0.12 + 0.08 * q, dim(if i % 3 == 0 { GOLD } else { GUST }, 0.9 * k * (1.0 - q * q * 0.5))); }
            for i in 0..3 { let q = 1.0 - (time * 1.6 + i as f32 / 3.0).fract(); decals.light.wave(mid, (0.5 + 1.3 * q) * size * 0.7, 0.08, dim(GOLD, k * (1.0 - q))); }
            if sparks.chance() < dt * 55.0 { let o = Vec2::from_angle((sparks.chance() - 0.5) * 1.3).rotate(dir); let d = far * (0.35 + 0.6 * sparks.chance()); let from = on_ground(at + o * d, 0.1 + 0.9 * sparks.chance()); let life = 0.30 + 0.05 * d; let leaf = sparks.chance() < 0.4; sparks.add(Spark { at: from, speed: (lips - from) / life, life, size: if leaf { 0.10 } else { 0.07 }, long: if leaf { 1.6 } else { 4.0 }, color: if leaf { LEAF } else { GUST }, ..default() }); }
        } else {
            // whom he could swallow whole right now: a small mouth under his feet, wide open
            for (f, _) in b.units.iter().enumerate().filter(|(f, x)| x.side != u.side && x.up() && x.pos.within(u.pos, 3 * sim::CELL) && b.edible(&s.rules, n, *f)) { let p = s.unit_at(f); let beat = 0.5 + 0.5 * (time * 9.0).sin(); for z in 0..4 { let o = Vec2::from_angle(z as f32 * 1.5708 + 0.785); decals.light.arrow(p + o * (0.72 - 0.10 * beat), -o, 0.16, dim(CORAL, 0.55 + 0.45 * beat)); } }
        }
    }
    for (body, a, mut p, _) in g.bodies.iter_mut().filter(|x| x.0.kind == Kind::Chomper) {
        let Some((n, u)) = body.unit.and_then(|n| Some((n, b.units.get(n)?))).filter(|x| x.1.up()) else { continue }; let clip = p.clip().to_string(); let f = p.frame(); let kit = a.kit.clone();
        if m.spit.contains(&n) { p.play_from(&kit, "spit", 4.0, 1.0, 0.04); }
        else if u.in_ult { let t = b.ult_of(u.side).map_or(0, |x| x.t - s.rules.ult_intro); if t >= GAPE_STEPS + GAPE_SUCK - 2 { p.finish(&kit); } }
        else if u.chewing() {
            // the bite itself comes to its end first
            if (clip == "attack" && f < 15.0) || (clip == "cast" && f < 25.0) || (clip == "ultimate" && f < 74.0) || (clip == "hit" && !p.done) { continue; }
            let left = u.focus_n as f32 / if u.lit { 2.0 } else { 1.0 }; if left <= 15.0 { if clip != "gulp" { p.play_from(&kit, "gulp", 15.0 - left, 1.0, 0.08); } }
            else if clip != "chew" || p.done || f >= 29.5 { let on = clip == "chew" || (clip == "idle" && f < 2.0); p.play_from(&kit, "chew", 0.0, if u.lit { 1.7 } else { 1.0 }, if on { 0.0 } else { 0.10 }); }
        } else if clip == "chew" { p.play(&kit, "idle", 0.12); }
    }
}

// ---- sunflower: `sun` draws the moments at herself; `sun_holds` reads the fight and draws every beam that falls on a friend, the light that goes on healing, and the big beam

/// Green gold, so that it is never taken for the pale yellow of the towers.
const RAY: LinearRgba = LinearRgba::rgb(0.66, 0.92, 0.16);
const LIFE: LinearRgba = LinearRgba::rgb(0.26, 1.0, 0.24);
const PETAL: LinearRgba = LinearRgba::rgb(1.0, 0.62, 0.08);
const SCORCH: LinearRgba = LinearRgba::rgb(1.0, 0.34, 0.06);
fn sun_size(star: u8) -> f32 { [1.0, 1.25, 1.6][star.clamp(3, 5) as usize - 3] }

/// One beam on its way down to a friend.
struct Pillar { unit: usize, k: f32, age: f32, /** Where the beam was before. */ from: Option<Vec2>, raise: bool }
#[derive(Default)]
pub struct Suns { down: Vec<Pillar>, /** How many of `herd` have been drawn. */ seen: std::collections::BTreeMap<usize, usize>, beam: Option<Vec2>, on: f32 }

/// Petals that sail down from above.
fn petals(at: Vec2, wide: f32, high: f32, count: usize, size: f32, s: &mut Sparks) {
    for _ in 0..count { let o = Vec2::from_angle(s.chance() * std::f32::consts::TAU) * wide * s.chance().sqrt(); let w = Vec3::new(s.chance() - 0.5, -0.9 - 0.7 * s.chance(), s.chance() - 0.5); let y = high * (0.45 + 0.55 * s.chance()); let p = Spark { at: on_ground(at + o, y), speed: w * 1.5, drag: 0.5, fall: 0.5, life: 0.9 + 0.5 * s.chance(), size: size * (0.7 + 0.6 * s.chance()), long: 1.9, color: PETAL, solid: true, ..default() }; s.add(p); }
}
/// Points of light that rise from somebody who gets better.
fn motes(at: Vec2, wide: f32, count: usize, size: f32, s: &mut Sparks) {
    for i in 0..count { let o = Vec2::from_angle(s.chance() * std::f32::consts::TAU) * wide * (0.5 + 0.5 * s.chance()); let p = Spark { at: on_ground(at + o, 0.1 + 0.5 * s.chance()), speed: Vec3::Y * (1.2 + 1.2 * s.chance()), drag: 0.8, fall: -0.5, life: 0.7 + 0.4 * s.chance(), size, long: if i % 3 == 0 { 2.2 } else { 1.0 }, color: if i % 4 == 0 { RAY } else { LIFE }, ..default() }; s.add(p); }
}
/// An upright shaft of light: broad and faint outside, narrow and bright inside. Never so bright that the face under it is lost.
fn shaft(at: Vec2, wide: f32, high: f32, k: f32, s: &mut Sparks) {
    for (w, c) in [(1.0, dim(RAY, 0.30 * k)), (0.5, dim(PETAL, 0.24 * k))] { let size = wide * w; s.now.push(Spark { at: on_ground(at, high * 0.5), speed: Vec3::Y, size, long: high * 0.62 / size, color: c, ..default() }); }
}

fn sun(a: &Act, sparks: &mut Sparks, decals: &mut Decals) -> bool {
    let k = sun_size(a.star);
    match a.moment {
        Moment::Windup => {
            // light is drawn into the lamp while a ring closes around the one she means
            let t = (a.age / a.wait.max(0.01)).min(1.0); if a.age < a.wait - 0.12 { gather(sparks, a.muzzle, 1 + (a.star == 5) as usize, 0.95 * k, 0.07 * k, RAY); }
            sparks.now.push(Spark { at: a.muzzle, size: (0.08 + 0.24 * t * t) * k, color: dim(RAY, 0.3 + 0.5 * t), ..default() });
            decals.light.wave(a.from, (1.2 - 0.7 * out(t)) * k, 0.06, dim(RAY, t)); decals.light.wave(a.to, (1.5 - 0.8 * t) * k.min(1.3), 0.06, dim(LIFE, 0.8 * t));
            a.age < a.wait
        }
        Moment::Cast => {
            if a.age == 0.0 { sparks.add(Spark { at: a.muzzle, life: 0.16, size: 0.42 * k, color: RAY, ..default() }); sparks.burst(a.muzzle, Vec3::Y, (10.0 * k) as usize, 0.25, Spark { speed: Vec3::Y * 6.0, drag: 1.5, life: 0.4, size: 0.08 * k, long: 3.4, color: RAY, ..default() }); }
            let t = a.age / 0.45; decals.light.wave(a.from, (0.5 + 0.8 * out(t)) * k, 0.09, dim(RAY, 1.0 - t)); a.age < 0.45
        }
        // only her ultimate strikes anybody: they smoulder
        Moment::Strike => { if a.age == 0.0 { sparks.burst(on_ground(a.to, 0.5), Vec3::Y, 4, 0.6, Spark { speed: Vec3::Y * 2.2, fall: -0.6, life: 0.45, size: 0.085, long: 1.7, color: SCORCH, ..default() }); } false }
        Moment::UltStart => {
            if a.age == 0.0 { sparks.burst(a.head - Vec3::Y * 0.5, Vec3::Y, 24, 0.9, Spark { speed: Vec3::Y * 4.2, fall: 3.0, life: 0.9, size: 0.12, color: RAY, ..default() }); petals(a.from, 1.8, 4.0, 16, 0.11, sparks); }
            for i in 0..3 { let t = (a.age - i as f32 * 0.16) / 0.55; if (0.0..1.0).contains(&t) { decals.light.wave(a.from, 0.4 + 2.4 * out(t), 0.14, dim(if i == 1 { LIFE } else { RAY }, 1.0 - t)); } }
            shaft(a.from, 0.9, 6.0, (a.age / 0.3).min(1.0) * ((0.9 - a.age) / 0.3).clamp(0.0, 1.0), sparks);
            a.age < 0.9
        }
        Moment::UltStroke => { let t = a.age / 0.5; decals.light.wave(a.from, nut_cells(BEAM_REACH) * out(t), 0.16, dim(RAY, 1.0 - t)); a.age < 0.5 }
        // the sun goes down over the whole field: everybody of hers gets a last share
        Moment::UltLast => {
            let half = Vec2::new(sim::board::COLS as f32, sim::board::ROWS as f32 / 2.0) * CELL; if a.age == 0.0 { for i in 0..5 { let x = -half.x + half.x * 0.22 * (i as f32 + 0.5); petals(Vec2::new(x, 0.0), half.y, 3.6, 12, 0.12, sparks); } sparks.add(Spark { at: a.muzzle, life: 0.25, size: 1.1, color: RAY, ..default() }); }
            for i in 0..3 { let t = (a.age - i as f32 * 0.14) / 0.8; if (0.0..1.0).contains(&t) { decals.light.wave(a.from, half.x * out(t), 0.24 - 0.05 * i as f32, dim(if i == 1 { LIFE } else { RAY }, 1.0 - t)); } }
            a.age < 1.1
        }
        Moment::Burst => false,
    }
}

/// Reads the fight, never changes it. When the fight is decided every light goes out at once.
fn sun_holds(s: &Session, dt: f32, inbox: &mut MessageReader<Happened>, m: &mut Suns, sparks: &mut Sparks, decals: &mut Decals) {
    let Some(b) = s.battle().filter(|b| !b.over) else { inbox.clear(); *m = default(); return };
    let hers = |n: usize| b.units.get(n).is_some_and(|u| u.kind == Kind::Sunflower); let time = decals.time;
    for Happened(e) in inbox.read() {
        match *e {
            MatchEvent::NightBegins { .. } => *m = default(),
            MatchEvent::Fight(Event::Cast { unit, .. }) if hers(unit as usize) => { m.seen.insert(unit as usize, 0); }
            // no plant gets up but by her
            MatchEvent::Fight(Event::Rise { unit, .. }) if b.units.get(unit as usize).is_some_and(|u| u.side == Side::Plants) => m.down.push(Pillar { unit: unit as usize, k: 1.7, age: 0.0, from: None, raise: true }),
            _ => {}
        }
    }
    for (n, seen) in &mut m.seen { let Some(u) = b.units.get(*n) else { continue }; while *seen < u.herd.len() {
        let from = seen.checked_sub(1).and_then(|i| u.herd.get(i)).map(|i| s.unit_at(*i as usize)); m.down.push(Pillar { unit: u.herd[*seen] as usize, k: sun_size(u.star) * if from.is_some() { 0.85 } else { 1.0 }, age: 0.0, from, raise: false }); *seen += 1;
    } }
    m.down.retain_mut(|p| {
        let life = if p.raise { 1.5 } else { 0.75 + 0.25 * p.k }; if p.unit >= b.units.len() { return false; } let at = s.unit_at(p.unit); let t = p.age / life; let k = p.k; let r = 0.62 * k; let fall = out(p.age / 0.14); let fade = ((1.0 - t) / 0.6).clamp(0.0, 1.0);
        if p.age == 0.0 { sparks.add(Spark { at: on_ground(at, 0.5), life: 0.14, size: 0.45 * k, color: RAY, ..default() }); motes(at, r, (12.0 * k) as usize, 0.075 * k.min(1.3), sparks); petals(at, r * 1.3, 3.0, (7.0 * k) as usize, 0.085 * k.min(1.3), sparks);
            if let Some(f) = p.from { for i in 0..12 { let q = i as f32 / 11.0; let w = f.lerp(at, q); sparks.add(Spark { at: on_ground(w, 0.9 + 1.5 * (q * std::f32::consts::PI).sin()), speed: on_ground((at - f) * 0.6, 0.3), life: 0.25 + 0.35 * q, size: 0.10 * k, color: RAY, ..default() }); } } }
        // comes down as a thin line and opens
        shaft(at, (0.18 + 0.42 * fall) * k, 5.0, fade * if p.raise { 1.4 } else { 1.0 }, sparks);
        decals.light.disc(at, r * fall, dim(RAY, 0.34 * fade)); decals.light.wave(at, r * (0.6 + 0.7 * out(t)), 0.10 * k, dim(LIFE, fade));
        for i in 0..8 { let o = Vec2::from_angle(i as f32 * 0.7854 + time * 0.8); decals.light.streak(at + o * r * 1.05, at + o * r * (1.2 + 0.5 * fall), 0.12 * k, dim(PETAL, 0.8 * fade)); }
        if let Some(f) = p.from { let w = 1.0 - p.age / 0.45; if w > 0.0 { decals.light.line(f, at, 0.20 * k * w, 0.0, 0.0, dim(RAY, w), 0.0); } }
        if p.raise && sparks.chance() < dt * 45.0 { motes(at, r, 1, 0.10, sparks); }
        p.age += dt; p.age < life
    });
    // whoever is still getting better: a dial of what is left, and a few points of light
    for (n, u) in b.units.iter().enumerate().filter(|(_, u)| u.up() && u.regen_t > 0) {
        let at = s.unit_at(n); let size = STAR_SIZE[u.star as usize - 1]; decals.light.dial(at, 0.50 * size, 0.06, u.regen_t as f32 / 90.0, dim(LIFE, 0.75)); if sparks.chance() < dt * 7.0 { motes(at, 0.40 * size, 1, 0.065, sparks); }
    }
    // the big beam
    let big = b.ults.iter().flatten().find(|x| hers(x.by as usize) && x.t > s.rules.ult_intro); let Some(x) = big else { (m.beam, m.on) = (None, 0.0); return };
    let to = to_ground(x.fly); let at = m.beam.map_or(to, |p| p.lerp(to, 1.0 - (-dt * 22.0).exp())); m.beam = Some(at); let aim = if x.was_down { 1.0 } else { 0.0 }; m.on += (aim - m.on) * (1.0 - (-dt * 10.0).exp()); let on = m.on; let r = nut_cells(BEAM_REACH); let beat = 0.5 + 0.5 * (time * 10.0).sin();
    decals.light.disc(at, r, dim(RAY, 0.20 * on)); decals.light.wave(at, r, 0.12, dim(RAY, 0.35 + 0.65 * on)); decals.light.wave(at, r * (0.55 + 0.40 * beat), 0.06, dim(LIFE, 0.5 * on * (1.0 - beat)));
    for i in 0..16 { let o = Vec2::from_angle(i as f32 * 0.3927 + time * 0.5); let long = if i % 2 == 0 { 0.42 } else { 0.24 }; decals.light.streak(at + o * r * 1.04, at + o * r * (1.10 + long * (0.6 + 0.4 * beat)), 0.24, dim(PETAL, 0.9 * on)); }
    if on > 0.05 {
        shaft(at, r * 0.85, 7.0, 0.8 * on, sparks);
        for i in 0..5 { let o = Vec2::from_angle(i as f32 * 1.2566 - time * 0.7) * r * 0.72; let w = 0.6 + 0.4 * (time * 3.0 + i as f32 * 2.1).sin(); sparks.now.push(Spark { at: on_ground(at + o, 2.6), speed: Vec3::Y, size: 0.16, long: 17.0, color: dim(RAY, 0.32 * on * w), ..default() }); }
        if sparks.chance() < dt * 26.0 { petals(at, r, 4.2, 1, 0.12, sparks); } if sparks.chance() < dt * 30.0 { motes(at, r * 0.95, 1, 0.08, sparks); }
        for (n, u) in b.units.iter().enumerate().filter(|(_, u)| u.up() && u.pos.within(x.fly, sim::CELL / 1000 * BEAM_REACH)) { let p = s.unit_at(n); if u.side == Side::Plants { decals.light.wave(p, 0.50, 0.07, dim(LIFE, on)); if sparks.chance() < dt * 9.0 { motes(p, 0.4, 1, 0.10, sparks); } } else { decals.light.wave(p, 0.48, 0.07, dim(SCORCH, on * (0.5 + 0.5 * beat))); if sparks.chance() < dt * 8.0 { sparks.add(Spark { at: on_ground(p, 0.9), speed: Vec3::Y * 1.2, fall: -0.4, life: 0.7, size: 0.17, color: SMOKE, solid: true, ..default() }); } } }
    }
    // where the hand wants it, while it is still on its way
    if x.taken && x.was_down { let g = to_ground(x.last); if g.distance(at) > 0.3 { decals.light.wave(g, 0.28, 0.06, RAY); } }
}
