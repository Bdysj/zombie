//! Skills and ultimates of the zombies. Add a character to `has`, then draw it in `draw` (one spot) or `follow` (moves along).
use super::{Act, Fly, Moment, Wave};
use crate::{field::Body, Happened, STEP, Session, to_ground};
use bevy::{ecs::system::SystemParam, mesh::{Indices, MeshTag, PrimitiveTopology}, prelude::*};
use sim::{Event, Kind, MatchEvent, Side, battle::{Cause, Make}, data::{ZIP_AT, ZIP_LAST, BELL_AHEAD, BELL_BLOWS, Skill, TOLL_GAP, TOLL_SPEED, TOLL_WAVES, TUB_AIM, TUB_REACH, TUB_ROUNDS, MOLE_BLAST, MOLE_LATE, MOLE_NOTE, TRENCH_STEPS, BED_BLAST, BED_REACH, RIP_AT, RIP_REACH, SCRAP_BEAT, SCRAP_REACH, SCRAP_STEPS}};
use stage::{actor::{Actor, Playback, STAR_SIZE}, look::{CELL, CharMat, Look}, quads::{Decals, Spark, Sparks}};

/// Characters that have a look of their own for this moment.
pub fn has(kind: Kind, moment: Moment) -> bool { kind.talented() || matches!(kind, Kind::Charger | Kind::Gargantuar | Kind::Buckethead | Kind::Digger | Kind::Normal | Kind::Newspaper | Kind::Catapult) && matches!(moment, Moment::Windup | Moment::Cast | Moment::UltStart | Moment::UltStroke) }

/// Called every frame from `age` 0 on; false when it is over. The charger is drawn by `follow`.
pub fn draw(a: &Act, sparks: &mut Sparks, decals: &mut Decals) -> bool { if a.kind.talented(){return super::workshop::cast(a,sparks,decals);} match a.kind { Kind::Gargantuar => ringer(a, sparks, decals), Kind::Buckethead => clang(a, sparks, decals), Kind::Digger => spit(a, sparks, decals), Kind::Normal => pillow(a, sparks, decals), Kind::Catapult => bier(a, sparks, decals), _ => false } }

/// Look of a straight shot in flight, called every frame; false leaves it to the plain look.
pub fn shot(f: &Fly, sparks: &mut Sparks, decals: &mut Decals) -> bool { super::workshop::projectile(f,sparks) || f.kind == Kind::Newspaper && paper_blade(f, sparks, decals) }

// ---- bell ringer ----

/// Bronze at three stars, glowing at four, nearly white at five; the sound itself is the green of old copper.
fn bronze(star: u8) -> LinearRgba { match star { 0..=3 => LinearRgba::rgb(1.0, 0.62, 0.22), 4 => LinearRgba::rgb(1.0, 0.48, 0.12), _ => LinearRgba::rgb(1.0, 0.72, 0.34) } }
const VERDIGRIS: LinearRgba = LinearRgba::rgb(0.25, 1.0, 0.72);

/// The bell has struck the ground at `at`. Lengths in metres, times in seconds.
struct Toll { at: Vec2, star: u8, reach: f32, waves: i32, gap: f32, speed: f32, seed: u32 }
impl Toll {
    fn travel(&self) -> f32 { (self.waves - 1) as f32 * self.gap + self.reach / self.speed }
    /// The cracks stay for a second after the last ring.
    fn life(&self) -> f32 { self.travel() + 1.0 }
}

fn toll(o: &Toll, age: f32, dt: f32, s: &mut Sparks, d: &mut Decals) {
    let n = o.star as usize - 1; let (size, c) = (STAR_SIZE[n], bronze(o.star)); let k = ((o.life() - age) / 0.45).clamp(0.0, 1.0); let first = age == 0.0;
    let near = |t: f32| age >= t && (age - dt < t || first);
    // the hole and the cracks open with the first ring
    let open = (age * o.speed / o.reach).min(1.0); let hot = (1.0 - age / (o.travel() + 0.35)).max(0.0);
    d.paint.spot(o.at, 0.95 * size, LinearRgba::new(0.012, 0.008, 0.005, 0.8 * k));
    let mut h = o.seed | 1; let mut dice = || { h = h.wrapping_mul(1_103_515_245).wrapping_add(12_345); ((h >> 16) % 1000) as f32 / 1000.0 };
    let arms = 5 + 2 * (o.star as usize - 3); for arm in 0..arms { let (mut p, mut a) = (o.at, (arm as f32 + dice() * 0.5) * std::f32::consts::TAU / arms as f32);
        for bit in 0..4 { a += dice() * 0.9 - 0.45; let to = p + Vec2::from_angle(a) * o.reach * (0.17 + 0.09 * dice()) * open; let w = (0.17 - 0.035 * bit as f32) * size * 0.8; let lap = (to - p).normalize_or_zero() * w * 0.8;
            d.paint.line(p - lap, to + lap, w, 0.0, 0.0, LinearRgba::new(0.006, 0.004, 0.003, 0.95 * k), 0.0); if bit < o.star as usize - 1 { d.light.line(p - lap, to + lap, w * 0.4, 0.0, 0.0, dim(c, 0.9 * hot), 0.0); } p = to; } }
    // the ground lifts in rings, one behind the other
    for w in 0..o.waves {
        let t = age - w as f32 * o.gap; if t < 0.0 { continue; } let far = t * o.speed; let r = far.min(o.reach); let late = (1.0 - (far - o.reach).max(0.0) / o.speed / 0.22).max(0.0);
        // the last ring is the heaviest
        let heavy = 1.0 + 0.35 * w as f32;
        if late > 0.0 { d.paint.wave(o.at, (r - 0.12).max(0.05), 0.34 * size * heavy, LinearRgba::new(0.03, 0.02, 0.012, 0.65 * late)); d.light.wave(o.at, r, 0.11 * size * heavy, dim(c, late)); d.light.wave(o.at, (r - 0.22 * size).max(0.05), 0.30 * size * heavy, dim(c, 0.28 * late)); }
        let steps = if o.waves > 1 { 2 } else { 3 }; let puffs = if o.waves > 1 { 8 } else { 11 };
        for j in 1..=steps { let at = o.reach * j as f32 / (steps as f32 + 0.3); if near(w as f32 * o.gap + at / o.speed) { let turn = w as f32 * 0.4 + j as f32 * 0.3; for i in 0..puffs { let v = Vec2::from_angle(turn + i as f32 * std::f32::consts::TAU / puffs as f32); earth(s, o.at + v * at, v, 1.1, 2, 2.2 + 0.3 * o.star as f32, 0.12 * size * heavy.min(1.4)); } } }
        // what is heard: thin rings that run ahead and on beyond the blow
        for e in 0..2 { let t = t - 0.05 * e as f32; let r = t * o.speed * 1.35; let far = o.reach * 1.25; if t > 0.0 && r < far { d.light.wave(o.at, r, 0.035 * size, dim(VERDIGRIS, 0.75 * (1.0 - r / far))); } }
        if near(w as f32 * o.gap) { s.add(Spark { at: high(o.at, 0.55 * size), life: 0.13, size: 0.55 * size * heavy, color: c, ..default() }); }
    }
    if first { s.burst(high(o.at, 0.3), Vec3::Y, 12, 1.1, Spark { speed: Vec3::Y * (3.2 + 0.5 * o.star as f32), fall: 8.0, life: 0.6, size: 0.06 * size, long: 2.4, color: c, ..default() }); }
}

fn ringer(a: &Act, s: &mut Sparks, d: &mut Decals) -> bool {
    let n = a.star as usize - 1; let (size, c) = (STAR_SIZE[n], bronze(a.star)); let Skill::Toll { ahead, reach, .. } = a.kind.skill() else { return false };
    let cells = |x: i32| x as f32 / 1000.0 * CELL; let dir = if a.dir == Vec2::ZERO { Vec2::NEG_X } else { a.dir }; let at = a.from + dir * cells(ahead); let rank = (n.max(2) - 2).min(2);
    match a.moment {
        Moment::Windup => { let k = (a.age / a.wait.max(0.01)).min(1.0); let far = cells(reach[rank]);
            // the shadow of the bell closes in while the edge shows how far the ground will shake
            d.paint.spot(at, 0.95 * size * (0.4 + 0.6 * k), LinearRgba::new(0.02, 0.014, 0.008, 0.75 * k)); d.light.wave(at, far, 0.05, dim(c, 0.25 + 0.35 * k)); d.light.wave(at, far * (1.0 - 0.85 * k * k), 0.04 + 0.06 * k, dim(c, 0.85 * k));
            if a.passes(a.wait * 0.5) { for i in 0..7 { let v = Vec2::from_angle(i as f32 * 0.898); earth(s, at + v * 0.45 * size, v, 0.5, 2, 1.8, 0.11 * size); } }
            if a.star >= 4 && s.chance() < a.dt * 40.0 { let v = Vec2::from_angle(s.chance() * std::f32::consts::TAU); s.add(Spark { at: high(at + v * far * 0.6, 0.1), speed: high(-v * far * 1.6, 0.6), life: 0.35, size: 0.06 * size, long: 2.0, color: c, ..default() }); }
            a.age < a.wait }
        Moment::Cast => { let o = Toll { at, star: a.star, reach: cells(reach[rank]), waves: if a.star >= 4 { TOLL_WAVES } else { 1 }, gap: TOLL_GAP as f32 * STEP, speed: cells(TOLL_SPEED) / STEP, seed: a.unit as u32 * 977 + (a.from.x * 100.0) as i32 as u32 }; toll(&o, a.age, a.dt, s, d); a.age < o.life() }
        Moment::UltStart => { let k = (a.age / 0.8).min(1.0); let far = 1.0 + 3.6 * k; d.light.wave(a.from, far, 0.06 + 0.12 * (1.0 - k), dim(c, 1.0 - k)); d.light.wave(a.from, far * 0.7, 0.04, dim(VERDIGRIS, 0.8 * (1.0 - k))); d.light.spot(a.from, 1.9 * size, dim(c, 0.55 * (1.0 - k)));
            if a.age == 0.0 { for i in 0..10 { let v = Vec2::from_angle(i as f32 * 0.628); earth(s, a.from + v * 0.5, v, 0.8, 3, 3.2, 0.14); } s.burst(a.head, Vec3::Y, 24, 1.1, Spark { speed: Vec3::Y * 3.4, fall: 2.0, life: 0.8, size: 0.09, color: c, ..default() }); }
            k < 1.0 }
        // three different blows: `follow` knows which one it is
        _ => false,
    }
}

// ---- bucket man ----

const STEAM: LinearRgba = LinearRgba::new(0.70, 0.76, 0.90, 0.62);
const COPPER: LinearRgba = LinearRgba::rgb(0.95, 0.46, 0.18);
/// From copper over red to nearly white, the more he has saved up.
fn embers(k: f32) -> LinearRgba { let mix = |a: [f32; 3], b: [f32; 3], t: f32| LinearRgba::rgb(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); if k < 0.6 { mix([0.95, 0.34, 0.08], [1.0, 0.10, 0.02], k / 0.6) } else { mix([1.0, 0.10, 0.02], [1.0, 0.42, 0.12], (k - 0.6) / 0.4) } }
fn cells(x: i32) -> f32 { x as f32 / 1000.0 * CELL }

/// The tub shuts around him, and the entrance of his ultimate.
fn clang(a: &Act, s: &mut Sparks, d: &mut Decals) -> bool {
    let n = a.star as usize - 1; let size = STAR_SIZE[n]; let plates = 3 + a.star as usize;
    match a.moment {
        // plates of light close in on him from all sides
        Moment::Windup => { let k = (a.age / a.wait.max(0.01)).min(1.0); let r = (1.75 - 1.20 * k * k) * size;
            for i in 0..plates { let v = Vec2::from_angle(i as f32 * std::f32::consts::TAU / plates as f32 + 1.2 * (1.0 - k)); let half = v.perp() * r * 0.42; d.light.line(a.from + v * r - half, a.from + v * r + half, 0.05 + 0.09 * k, 0.0, 0.0, dim(COPPER, 0.25 + 0.7 * k), 0.0); }
            a.age < a.wait }
        Moment::Cast => { let k = 1.0 - a.age / 0.35; let open = 1.0 - k * k;
            if a.age == 0.0 { s.add(Spark { at: high(a.from, 0.65 * size), life: 0.12, size: 0.85 * size, color: LinearRgba::rgb(1.0, 0.86, 0.66), ..default() }); s.burst(high(a.from, 0.35 * size), Vec3::Y * 0.4, 8 + 3 * a.star as usize, 1.0, Spark { speed: Vec3::Y * 4.2, fall: 7.0, life: 0.45, size: 0.055 * size, long: 2.6, color: COPPER, ..default() }); for i in 0..8 { let v = Vec2::from_angle(i as f32 * 0.785); earth(s, a.from + v * 0.3 * size, v, 0.4, 2, 2.0, 0.09 * size); } }
            if k > 0.0 { d.light.wave(a.from, (0.5 + 0.55 * open) * size, 0.04 + 0.12 * k, dim(LinearRgba::rgb(1.0, 0.8, 0.55), k)); }
            k > 0.0 }
        Moment::UltStart => { let k = (a.age / 0.8).min(1.0); let c = embers(1.0 - k); d.light.wave(a.from, 0.8 + 3.0 * k, 0.05 + 0.14 * (1.0 - k), dim(c, 1.0 - k)); d.light.spot(a.from, 2.0 * size, dim(c, 0.6 * (1.0 - k)));
            if a.age == 0.0 { for i in 0..14 { let v = Vec2::from_angle(i as f32 * 0.449); s.add(Spark { at: high(a.from + v * 0.5, 0.3), speed: high(v * 4.0, 0.8), drag: 3.0, life: 0.8, size: 0.34, color: STEAM, ..default() }); } }
            if a.passes(0.42) { s.burst(high(a.from, 1.2), Vec3::Y, 26, 0.35, Spark { speed: Vec3::Y * 7.0, fall: 3.0, life: 0.6, size: 0.09, long: 2.4, color: COPPER, ..default() }); }
            k < 1.0 }
        // the falling tub is drawn by `boilers`
        _ => false,
    }
}

/// How high the giant tub hovers while it aims. Low and small there, or it hides half the field; it grows to its true
/// size as it comes down.
const HOVER: f32 = 1.9;

/// The giant tub of the ultimate.
#[derive(Component)]
pub struct Tub;
/// What it takes to build it.
#[derive(SystemParam)]
pub struct Forge<'w, 's> { commands: Commands<'w, 's>, look: ResMut<'w, Look>, images: ResMut<'w, Assets<Image>>, meshes: ResMut<'w, Assets<Mesh>>, mats: ResMut<'w, Assets<CharMat>> }
/// Steam let off at `at`; `heat` 0 to 1 is how much had been saved up.
struct Vent { at: Vec2, star: u8, reach: f32, heat: f32, age: f32 }
/// The tub of one side: seconds since it began to fall, where it was last, how it was shaken and how long ago.
#[derive(Default, Clone, Copy)]
struct Fall { spot: Vec2, left: i32, load: i32, drop: f32, up: f32, sway: f32, knock: f32 }
#[derive(Default)]
pub struct Pots { ducks: std::collections::BTreeMap<usize, (i32, f32)>, vents: Vec<Vent>, falls: [Option<Fall>; 2], built: Option<MeshTag> }

/// Turns outlines (radius, height; upwards on the outside) round the middle. Flat facets, so it looks made of staves.
fn turned(lines: &[&[(f32, f32)]]) -> Mesh {
    const N: u32 = 26; let (mut p, mut n, mut uv, mut ix) = (vec![], vec![], vec![], vec![]);
    let at = |(r, y): (f32, f32), k: u32| { let a = k as f32 / N as f32 * std::f32::consts::TAU; Vec3::new(r * a.cos(), y, r * a.sin()) };
    for l in lines { for w in l.windows(2) { for k in 0..N { let q = [at(w[0], k), at(w[1], k), at(w[0], k + 1), at(w[1], k + 1)]; let f = ((q[1] - q[0]).cross(q[2] - q[0]) + (q[3] - q[1]).cross(q[3] - q[2])).normalize_or(Vec3::Y); let i = p.len() as u32; for (j, v) in q.iter().enumerate() { p.push(v.to_array()); n.push(f.to_array()); uv.push([(j / 2) as f32, 1.0 - (j % 2) as f32]); } ix.extend([i, i + 1, i + 2, i + 2, i + 1, i + 3]); } } }
    Mesh::new(PrimitiveTopology::TriangleList, default()).with_inserted_attribute(Mesh::ATTRIBUTE_POSITION, p).with_inserted_attribute(Mesh::ATTRIBUTE_NORMAL, n).with_inserted_attribute(Mesh::ATTRIBUTE_UV_0, uv).with_inserted_indices(Indices::U32(ix))
}
fn build(f: &mut Forge) -> Option<MeshTag> {
    let tag = f.look.take()?; let r = cells(TUB_REACH); let hoop = |r: f32, y: f32, wide: f32| [(r, y), (r + 0.07, y), (r + 0.06, y + wide), (r - 0.05, y + wide)];
    let (a, b, c) = (hoop(r * 0.955, 0.42, 0.16), hoop(r * 0.865, 1.12, 0.16), [(r * 0.93, 0.0), (r * 1.05, 0.0), (r * 1.06, 0.10), (r * 1.03, 0.18), (r * 0.95, 0.18)]);
    let shapes = [
        (turned(&[&[(r, 0.05), (r * 0.80, 1.62), (r * 0.76, 1.70), (r * 0.70, 1.70), (r * 0.68, 1.60), (0.01, 1.60)]]), Srgba::rgb_u8(0xA8, 0x56, 0x38), 0.42, 0.55),
        (turned(&[&a, &b]), Srgba::rgb_u8(0x5C, 0x56, 0x68), 0.50, 0.60),
        (turned(&[&c, &[(0.42, 1.60), (0.42, 1.74), (0.34, 1.80), (0.01, 1.80)]]), Srgba::rgb_u8(0xD8, 0x98, 0x48), 0.35, 0.65),
    ];
    let body = f.commands.spawn((Tub, Transform::default(), Visibility::Hidden)).id();
    for (m, c, rough, metal) in shapes { let paint = f.look.plain(&mut f.images, c, rough, metal, 0.0); let mesh = f.meshes.add(m.with_generated_tangents().ok()?); let mat = f.mats.add(paint); let e = f.commands.spawn((Mesh3d(mesh), MeshMaterial3d(mat), tag.clone(), Transform::default(), Visibility::default())).id(); f.commands.entity(body).add_child(e); }
    Some(tag)
}

fn vent(o: &Vent, dt: f32, s: &mut Sparks, d: &mut Decals) {
    let n = o.star as usize - 1; let size = STAR_SIZE[n]; let c = embers(0.35 + 0.65 * o.heat); let far = 1.0 - (1.0 - (o.age / 0.30).min(1.0)).powi(3); let k = (1.0 - o.age / 0.75).max(0.0); let hot = (1.0 - o.age / 0.40).max(0.0);
    d.paint.spot(o.at, o.reach * far, LinearRgba::new(0.02, 0.015, 0.015, 0.45 * k)); d.light.disc(o.at, o.reach * far, dim(c, (0.16 + 0.22 * o.heat) * hot));
    d.light.wave(o.at, o.reach * far, (0.08 + 0.20 * hot) * size, dim(c, k)); d.light.wave(o.at, o.reach * far * 0.90, 0.40 * size * hot + 0.02, dim(LinearRgba::rgb(0.75, 0.80, 0.95), 0.35 * k));
    if o.star == 5 { let late = ((o.age - 0.10) / 0.34).clamp(0.0, 1.0); d.light.wave(o.at, o.reach * 0.72 * late, 0.14 * k + 0.02, dim(LinearRgba::rgb(1.0, 0.75, 0.42), 0.8 * k)); }
    if o.age == 0.0 {
        let puffs = [0, 0, 0, 18, 26][n]; for i in 0..puffs { let v = Vec2::from_angle(i as f32 * std::f32::consts::TAU / puffs as f32); for (y, fast) in [(0.22, 1.0), (0.60, 0.72)] { let f = o.reach * 3.4 * fast * (0.85 + 0.3 * s.chance()); let life = 0.55 + 0.35 * s.chance(); s.add(Spark { at: high(o.at + v * 0.35 * size, y * size), speed: high(v * f, 0.35), fall: -0.3, drag: 3.6, life, size: 0.42 * size, color: STEAM, ..default() }); } }
        s.burst(high(o.at, 0.5 * size), Vec3::Y * 0.3, 12 + (16.0 * o.heat) as usize, 1.0, Spark { speed: Vec3::Y * 6.0, fall: 6.0, life: 0.5, size: 0.06 * size, long: 3.0, color: c, ..default() });
        for i in 0..8 { let v = Vec2::from_angle(i as f32 * 0.785); earth(s, o.at + v * 0.5, v, 0.4, 2, 3.0, 0.11 * size); }
    } else if o.age < 0.4 && s.chance() < dt * 30.0 { let v = Vec2::from_angle(s.chance() * std::f32::consts::TAU); let out = s.chance(); s.add(Spark { at: high(o.at + v * o.reach * far * out, 0.1), speed: Vec3::Y * 0.9, fall: -0.4, life: 0.7, size: 0.20 * size, color: dim(STEAM, 0.2), ..default() }); }
}

/// Smoke from the chimneys, the closed tub and what it saves up, the steam, and the giant tub.
#[allow(clippy::too_many_arguments)]
fn boilers(s: &Session, dt: f32, news: &mut MessageReader<Happened>, sparks: &mut Sparks, d: &mut Decals, me: &mut Pots, forge: &mut Forge, bodies: &mut Query<(&Body, &Actor, &mut Playback, &Transform), Without<Tub>>, tubs: &mut Query<(&mut Transform, &mut Visibility), With<Tub>>) {
    let hide = |tubs: &mut Query<(&mut Transform, &mut Visibility), With<Tub>>| for (_, mut v) in tubs.iter_mut() { if *v != Visibility::Hidden { *v = Visibility::Hidden; } };
    let Some(b) = s.battle() else { (me.ducks, me.falls) = default(); me.vents.clear(); news.clear(); hide(tubs); return };
    let ours = |n: usize| b.units.get(n).filter(|u| u.kind == Kind::Buckethead); let ground = |v: sim::V2| { let [x, y] = v.to_cells(); Vec2::new(x, y) };
    let heat = |n: usize| { let u = &b.units[n]; let Skill::Duck { vent, back, most, .. } = u.kind.skill() else { return 0.0 }; let atk = (u.atk as f32 * s.rules.skill_power[u.kind as usize] as f32 / 1000.0).max(1.0); let share = back[(u.star >= 5) as usize] as f32 / 1000.0; (u.spin_dir.y as f32 * share / atk / ((most - vent) as f32 / 1000.0)).clamp(0.0, 1.0) };
    for Happened(e) in news.read() {
        let MatchEvent::Fight(e) = *e else { if matches!(e, MatchEvent::NightBegins { .. }) { (me.ducks, me.falls) = default(); me.vents.clear(); } continue };
        // struck while the tub is shut: iron rings and sparks fly the way the blow came
        let (n, way) = match e { Event::Hit { to, dir, .. } => (to as usize, -ground(dir).normalize_or_zero()), Event::Reflected { unit, vel, .. } => (unit as usize, ground(vel).normalize_or_zero()), _ => continue };
        if let Some(u) = ours(n).filter(|u| u.duck > 1) { let size = STAR_SIZE[u.star as usize - 1]; let k = heat(n); let at = s.unit_at(n) + way * 0.42 * size; sparks.add(Spark { at: high(at, 0.7 * size), life: 0.08, size: 0.30 * size, color: LinearRgba::rgb(1.0, 0.9, 0.7), ..default() }); sparks.burst(high(at, 0.7 * size), high(way, 0.45), 6 + (6.0 * k) as usize, 0.7, Spark { speed: Vec3::X * 4.0, fall: 9.0, life: 0.4, size: 0.05 * size, long: 2.8, color: embers(k), ..default() }); }
    }

    for (body, actor, mut play, place) in bodies.iter_mut().filter(|x| x.0.kind == Kind::Buckethead) {
        let Some((n, u)) = body.unit.and_then(|n| Some((n, ours(n)?))) else { continue }; let at = Vec2::new(place.translation.x, place.translation.z); let i = u.star as usize - 1; let size = STAR_SIZE[i]; let dir = ground(u.face).normalize_or_zero(); let shut = u.duck > 1 && u.up() && !b.over; let k = heat(n);
        // the clip opens the tub again after a moment; here it stays shut until the rules open it
        if shut && u.duck > 3 { if play.clip() != "cast" { play.play_from(&actor.kit, "cast", 22.0, 0.0, 0.0); } else if play.frame() >= 22.0 { play.speed = 0.0; } } else if play.clip() == "cast" && play.speed == 0.0 { play.speed = 1.0; }
        // smoke; a full boiler smokes harder
        if u.star >= 3 && u.up() && !u.in_ult && !b.over && sparks.chance() < dt * (4.0 + 1.5 * u.star as f32) * if shut { 2.0 + 2.0 * k } else { 1.0 } {
            let (y, side) = if u.star == 5 { if sparks.chance() < 0.5 { (1.62, 0.185) } else { (1.47, -0.185) } } else { (1.40, 0.0) }; let top = at - dir * 0.41 * size + dir.perp() * side * size; let grey = if shut { STEAM } else { LinearRgba::new(0.30, 0.29, 0.35, 0.26) };
            sparks.add(Spark { at: high(top, y * size), speed: high(-dir * 0.25, 0.9), fall: -0.3, drag: 0.8, life: 1.0, size: 0.16 * size, color: grey, ..default() }); if shut && k > 0.3 { sparks.add(Spark { at: high(top, y * size), speed: Vec3::Y * 2.0, fall: 1.0, life: 0.5, size: 0.05 * size, color: embers(k), ..default() }); }
        }
        let was = me.ducks.insert(n, (u.duck, k)).unwrap_or((0, 0.0)); let Skill::Duck { reach, steps, .. } = u.kind.skill() else { continue }; let far = cells(reach[(u.star >= 5) as usize]);
        if was.0 > 1 && u.duck <= 1 && u.up() && u.star >= 4 { me.vents.push(Vent { at, star: u.star, reach: far, heat: was.1.max(k), age: 0.0 }); }
        if !shut { continue; }
        let c = embers(k); let beat = 0.5 + 0.5 * (d.time * (7.0 + 16.0 * k)).sin(); let late = 1.0 - u.duck as f32 / steps[(u.star >= 4) as usize] as f32;
        d.light.spot(at, (0.95 + 0.35 * k) * size, dim(c, 0.35 + 0.45 * k)); d.light.wave(at, 0.62 * size, 0.04 + 0.05 * k, dim(c, 0.6 + 0.4 * beat * k)); d.light.sector(at, 1.05 * size, dir, 1.05, dim(COPPER, 0.28));
        // the iron itself begins to glow
        sparks.now.push(Spark { at: high(at, 0.48 * size), size: (0.45 + 0.20 * k) * size, color: dim(c, (0.10 + 0.55 * k) * (0.8 + 0.2 * beat)), ..default() });
        if u.star >= 4 { d.light.wave(at, far, 0.04, dim(c, 0.20 + 0.25 * late)); d.light.dial(at, far, 0.10, late, dim(c, 0.55 + 0.35 * k)); }
        if u.star >= 5 && let Some((f, _)) = b.units.iter().enumerate().find(|(m, f)| { let ahead = (f.pos.x - u.pos.x) * u.side.forward(); *m != n && f.side == u.side && f.up() && (-1600 * sim::CELL / 1000..0).contains(&-ahead) && (f.pos.y - u.pos.y).abs() <= 600 * sim::CELL / 1000 }) { let to = s.unit_at(f); d.light.wave(to, 0.72, 0.06, dim(COPPER, 0.6 + 0.3 * beat)); d.light.streak(at, to, 0.9, dim(COPPER, 0.45)); }
    }

    for o in &mut me.vents { vent(o, dt, sparks, d); o.age += dt.max(1e-4) * if b.over { 3.0 } else { 1.0 }; }
    me.vents.retain(|o| o.age < 0.75);

    let mut seen = false;
    for side in Side::BOTH {
        let x = b.ult_of(side).filter(|x| ours(x.by as usize).is_some() && x.t > s.rules.ult_intro && !b.over); let old = me.falls[side.i()];
        // lifted, or everybody under it fell with the last blast
        let burst = |f: &Fall| Vent { at: f.spot, star: 5, reach: cells(TUB_REACH) * 1.25, heat: 0.5 + 0.125 * f.load as f32, age: 0.0 };
        let Some(x) = x else { if let Some(f) = old && f.left > 0 && f.left <= 3 { me.vents.push(burst(&f)); } me.falls[side.i()] = None; continue };
        let mut f = old.unwrap_or(Fall { up: 6.0, ..default() }); let reach = cells(TUB_REACH); let spot = to_ground(x.fly); let c = embers(0.25 * x.load.clamp(0, 4) as f32);
        if x.fly_left > 0 {
            if f.left <= 0 { f.up = 0.0; f.knock = 0.0; f.sway = 0.0; sparks.add(Spark { at: high(spot, 0.4), life: 0.12, size: 1.5, color: LinearRgba::rgb(1.0, 0.8, 0.55), ..default() }); for i in 0..16 { let v = Vec2::from_angle(i as f32 * 0.3927); earth(sparks, spot + v * reach, v, 0.6, 4, 3.4, 0.16); } }
            if x.load > f.load { f.sway = if x.halt == -1 { -1.0 } else { 1.0 }; f.knock = 0.0; let v = Vec2::X * f.sway; sparks.burst(high(spot + v * reach * 0.8, 0.8), high(v, 0.6), 14, 0.7, Spark { speed: Vec3::X * 5.0, fall: 8.0, life: 0.5, size: 0.09, long: 2.6, color: c, ..default() }); earth(sparks, spot + v * reach, v, 0.5, 8, 3.0, 0.15); }
            f.knock += dt; let since = (f.knock / 0.45).min(1.0); f.spot = spot; d.paint.spot(spot, reach * 1.35, LinearRgba::new(0.01, 0.008, 0.006, 0.7)); d.light.wave(spot, reach * (1.06 + 0.35 * since), 0.05 + 0.18 * (1.0 - since), dim(c, 1.0 - since)); d.light.wave(spot, reach * 1.08, 0.12, dim(c, 0.55 + 0.1 * x.load as f32));
            if sparks.chance() < dt * (10.0 + 10.0 * x.load as f32) { let v = Vec2::from_angle(sparks.chance() * std::f32::consts::TAU); sparks.add(Spark { at: high(spot + v * reach, 0.1), speed: high(v * 1.6, 0.8), drag: 2.0, life: 0.6, size: 0.20, color: STEAM, ..default() }); }
        } else {
            if f.left > 0 { me.vents.push(burst(&f)); f.drop = 0.0; }
            // hangs over the place, then comes down in the last five steps
            let k = 1.0 - (x.halt as f32 / TUB_AIM as f32).clamp(0.0, 1.0); if x.halt > 5 { f.up += (HOVER - f.up) * (1.0 - (-dt * 14.0).exp()); f.drop = 0.0; } else { f.drop += dt; f.up = HOVER * (1.0 - (f.drop / (5.0 * STEP)).min(1.0).powi(2)); }
            f.spot = if old.is_none() || f.left > 0 { spot } else { f.spot.lerp(spot, 1.0 - (-dt * 18.0).exp()) }; f.sway = 0.0; f.knock = 9.0;
            d.paint.spot(f.spot, reach * (0.5 + 0.8 * k), LinearRgba::new(0.01, 0.008, 0.006, 0.25 + 0.5 * k)); d.light.wave(f.spot, reach, 0.08, dim(COPPER, 0.45 + 0.5 * k)); d.light.wave(f.spot, reach * (1.9 - 0.9 * k), 0.05, dim(COPPER, 0.8 * k)); d.light.disc(f.spot, reach, dim(COPPER, 0.06 + 0.10 * k));
        }
        (f.left, f.load) = (x.fly_left, x.load); me.falls[side.i()] = Some(f);
        if me.built.is_none() { me.built = build(forge); }
        if x.tries <= TUB_ROUNDS && let Some((mut t, mut v)) = tubs.iter_mut().next() { seen = true; if *v != Visibility::Inherited { *v = Visibility::Inherited; }
            let shake = f.sway * (-f.knock * 7.0).exp() * (f.knock * 24.0).cos(); t.translation = Vec3::new(f.spot.x + 0.30 * shake, f.up + 0.10 * shake.abs(), f.spot.y); t.scale = Vec3::splat(1.0 - 0.52 * (f.up / HOVER).clamp(0.0, 1.0)); t.rotation = Quat::from_rotation_z(-0.16 * shake) * Quat::from_rotation_y(if f.up > 0.5 { d.time * 0.8 } else { 0.4 });
            if let Some(tag) = &me.built { let l = &mut forge.look.units[tag.value as usize]; l.flash = (0.16 - f.knock * 1.6).max(0.0); l.tint = [1.0, 0.28, 0.08, 0.14 * x.load.clamp(0, 4) as f32]; } }
    }
    if !seen { hide(tubs); }
}

// ---- gravedigger ----

const LOAM: LinearRgba = LinearRgba::rgb(0.30, 0.19, 0.10);
const PIT: LinearRgba = LinearRgba::new(0.008, 0.005, 0.003, 0.92);
/// Lamp light at three stars, embers at four, molten at five.
fn lamp(star: u8) -> LinearRgba { match star { 0..=3 => LinearRgba::rgb(1.0, 0.70, 0.30), 4 => LinearRgba::rgb(1.0, 0.45, 0.12), _ => LinearRgba::rgb(1.0, 0.60, 0.20) } }
/// Fixed dice for the shape of something that stays: the same number gives the same crack in every frame.
fn die(n: u32) -> f32 { let h = n.wrapping_mul(2_654_435_761) ^ 0x5bd1; ((h ^ (h >> 15)).wrapping_mul(2_246_822_519) >> 12) as f32 / 1_048_576.0 }
/// Clods: round, heavy, they bounce once.
fn clods(s: &mut Sparks, at: Vec2, dir: Vec3, count: usize, speed: f32, size: f32) { s.burst(high(at, 0.1), dir, count, 0.40, Spark { speed: Vec3::X * speed, fall: 11.0, drag: 0.5, life: 0.95, size, color: LOAM, solid: true, ball: true, ..default() }); }

/// He spins himself into the ground: preparing, and the hole he leaves. The rest hangs on the state of the fight, see `burrows`.
fn spit(a: &Act, s: &mut Sparks, d: &mut Decals) -> bool {
    let n = a.star as usize - 1; let (size, c) = (STAR_SIZE[n], lamp(a.star));
    match a.moment {
        Moment::Windup => { let k = (a.age / a.wait.max(0.01)).min(1.0); let r = 0.62 * size;
            d.paint.spot(a.from, r * (0.5 + 0.9 * k), LinearRgba::new(0.01, 0.007, 0.004, 0.85 * k));
            // earth flies off in a turning fan
            for i in 0..3 { if s.chance() < a.dt * 24.0 { let v = Vec2::from_angle(a.age * 16.0 + i as f32 * 2.094); earth(s, a.from + v * 0.35 * size, v, 0.9, 2, 2.2 + 0.25 * a.star as f32, 0.10 * size); } }
            d.light.dial(a.from, r * 1.25, 0.06, k, dim(c, 0.8));
            // where he will come up
            d.light.wave(a.to, (1.5 - 0.8 * k) * 0.8 * size, 0.05, dim(c, 0.7 * k)); if a.star >= 4 { d.light.streak(a.from, a.from.lerp(a.to, k), 0.55, dim(c, 0.35 * k)); }
            a.age < a.wait }
        Moment::Cast | Moment::UltStroke => { let k = 1.0 - a.age / 0.9; let big = if a.moment == Moment::Cast { size } else { 2.0 };
            if a.age == 0.0 { for i in 0..8 { let v = Vec2::from_angle(i as f32 * 0.785); earth(s, a.from + v * 0.3 * big, v, 1.0, 3, 2.8, 0.12 * big); } clods(s, a.from, Vec3::Y, 4 + 2 * a.star as usize, 3.6, 0.10 * big); }
            d.paint.spot(a.from, 0.75 * big, LinearRgba::new(0.008, 0.005, 0.003, 0.9 * (k * 2.0).clamp(0.0, 1.0))); d.paint.wave(a.from, 0.62 * big, 0.16 * big, dim(LOAM, 0.7 * k.max(0.0)));
            k > 0.0 }
        Moment::UltStart => { let k = (a.age / 0.8).min(1.0); d.light.wave(a.from, 0.8 + 3.2 * k, 0.05 + 0.14 * (1.0 - k), dim(c, 1.0 - k)); d.light.spot(a.from, 2.0 * size, dim(c, 0.6 * (1.0 - k)));
            for i in 0..3 { if s.chance() < a.dt * 30.0 { let v = Vec2::from_angle(a.age * 20.0 + i as f32 * 2.094); earth(s, a.from + v * 0.5 * size, v, 1.0, 3, 3.6, 0.15); } }
            k < 1.0 }
        _ => false,
    }
}

/// Where he has come up: `reach` metres of ground are thrown about.
struct Geyser { at: Vec2, star: u8, reach: f32, huge: bool, age: f32 }
/// What he has left on the ground, fading.
struct Scar { path: Vec<Vec2>, wide: f32, star: u8, age: f32 }
#[derive(Default)]
struct Mole { /** Steps under ground when it began, 0 while he is up. */ whole: i32, head: Vec2, trench: Vec<Vec2>, way: Vec<Vec2>, sunk: usize }
#[derive(Default)]
pub struct Moles { of: std::collections::BTreeMap<usize, Mole>, geysers: Vec<Geyser>, scars: Vec<Scar> }

/// A torn gap along `path` in short round-ended pieces: soft rim of loose earth, black inside, from four stars on with fire at the bottom.
fn gap(d: &mut Decals, path: &[Vec2], wide: f32, star: u8, k: f32, hot: f32) {
    let c = lamp(star); let mut n = 0u32;
    for w in path.windows(2) { let (way, long) = ((w[1] - w[0]).normalize_or_zero(), (w[1] - w[0]).length()); if long < 0.02 { continue; } let bits = (long / 0.8).ceil() as u32; let side = way.perp();
        // every joint is shared by its two pieces, so the tear has no holes
        let joint = |j: u32| { let o = if j == 0 || j == bits { 0.0 } else { (die(n + j) - 0.5) * wide * 0.42 }; w[0].lerp(w[1], j as f32 / bits as f32) + side * o };
        for j in 0..bits { let (a, b) = (joint(j), joint(j + 1)); let fat = wide * (0.70 + 0.40 * die(n + j + 77));
            d.paint.spot((a + b) / 2.0, fat * 1.25 + 0.2, dim(LOAM, 0.85 * k)); d.paint.line(a, b, fat * 0.72, 0.0, 0.0, dim(PIT, 0.95 * k), 0.0); d.paint.disc(b, fat * 0.44, dim(PIT, 0.95 * k));
            if star >= 4 { d.light.line(a, b, fat * 0.16, 0.0, 0.0, dim(c, (0.35 + 0.65 * hot) * k), 0.0); } }
        n += bits + 1; }
}

/// The heap of earth that runs along above him. `big` 1 at one star.
fn heap(s: &mut Sparks, d: &mut Decals, at: Vec2, way: Vec2, big: f32, dt: f32) {
    let side = way.perp(); let t = d.time;
    d.paint.spot(at, 0.75 * big, LinearRgba::new(0.01, 0.007, 0.004, 0.75));
    for i in 0..9 { let f = i as f32 / 8.0; let sway = ((i as f32 * 2.4) + t * 9.0).sin(); let p = at - way * 0.95 * big * f + side * 0.20 * big * sway * (0.4 + f); s.now.push(Spark { at: high(p, 0.05 * big), size: big * (0.30 - 0.17 * f) * (0.9 + 0.1 * (t * 31.0 + i as f32).sin()), color: LOAM * (0.8 + 0.4 * die(i)), solid: true, ball: true, ..default() }); }
    if s.chance() < dt * 26.0 { let o = if s.chance() < 0.5 { 1.0 } else { -1.0 }; earth(s, at + side * 0.2 * big * o, side * o - way * 0.5, 1.0, 3, 2.0, 0.10 * big); }
}

fn geyser(o: &Geyser, s: &mut Sparks, d: &mut Decals) {
    let n = o.star as usize - 1; let size = STAR_SIZE[n] * if o.huge { 1.35 } else { 1.0 }; let c = lamp(o.star); let k = (1.0 - o.age / 1.1).max(0.0); let far = 1.0 - (1.0 - (o.age / 0.26).min(1.0)).powi(3); let hot = (1.0 - o.age / 0.45).max(0.0);
    let show = (k * 2.0).min(1.0); d.paint.spot(o.at, o.reach * 0.85 * far, LinearRgba::new(0.014, 0.009, 0.005, 0.60 * show)); d.paint.spot(o.at, 0.7 * size, dim(PIT, 0.95 * show)); d.paint.wave(o.at, 0.72 * size, 0.22 * size, dim(LOAM, 0.8 * show));
    if o.star >= 3 { d.light.wave(o.at, o.reach * far, (0.05 + 0.16 * hot) * size, dim(c, k)); }
    if o.star >= 4 { d.light.wave(o.at, o.reach * 0.62 * far, 0.05 + 0.10 * hot, dim(c, 0.6 * k)); d.light.disc(o.at, o.reach * far, dim(c, 0.26 * hot * hot));
        let arms = if o.huge { 11 } else { 3 + o.star as usize }; let mut m = (o.at.x * 91.0) as i32 as u32 ^ (o.at.y * 57.0) as i32 as u32;
        for arm in 0..arms { let (mut p, mut a) = (o.at, (arm as f32 + 0.5 * die(m)) * std::f32::consts::TAU / arms as f32); for bit in 0..3 { m = m.wrapping_add(1); a += die(m) * 0.9 - 0.45; let to = p + Vec2::from_angle(a) * o.reach * (0.22 + 0.14 * die(m + 500)) * far; let w = (0.17 - 0.045 * bit as f32) * size; d.paint.line(p, to, w, 0.0, 0.0, dim(PIT, 0.95 * show), 0.0); if bit < 2 { d.light.line(p, to, w * 0.35, 0.0, 0.0, dim(c, 0.9 * hot), 0.0); } p = to; } } }
    if o.age == 0.0 {
        // a column straight up, and a crown that falls outwards
        let count = [6, 8, 12, 18, 24][n] + if o.huge { 12 } else { 0 }; let rise = 4.6 + 0.6 * o.star as f32 + if o.huge { 2.0 } else { 0.0 };
        s.burst(high(o.at, 0.2), Vec3::Y, count, 0.16, Spark { speed: Vec3::Y * rise, fall: 9.0, drag: 0.4, life: 1.0, size: 0.15 * size, color: LOAM, solid: true, ball: true, ..default() });
        s.burst(high(o.at, 0.3), Vec3::Y, count, 0.22, Spark { speed: Vec3::Y * rise * 0.8, fall: 4.0, drag: 1.6, life: 0.8, size: 0.24 * size, color: dim(DUST, 0.5), solid: true, ..default() });
        let puffs = 6 + 2 * n; for i in 0..puffs { let v = Vec2::from_angle(i as f32 * std::f32::consts::TAU / puffs as f32); earth(s, o.at + v * 0.4 * size, v, 0.8, 3, 2.0 + o.reach * 0.7, 0.13 * size); }
        if o.star >= 4 { s.burst(high(o.at, 0.3), Vec3::Y, 14, 0.5, Spark { speed: Vec3::Y * rise, fall: 7.0, life: 0.7, size: 0.07 * size, long: 2.6, color: c, ..default() }); }
    }
}

/// The heap above him, the trench, the falling ground of his ultimate, and how he comes up.
fn burrows(s: &Session, dt: f32, news: &mut MessageReader<Happened>, sparks: &mut Sparks, d: &mut Decals, me: &mut Moles, bodies: &mut Query<(&Body, &Actor, &mut Playback, &Transform), Without<Tub>>) {
    let Some(b) = s.battle() else { *me = default(); news.clear(); return };
    let ours = |n: usize| b.units.get(n).filter(|u| u.kind == Kind::Digger); let mut up: Vec<usize> = vec![];
    for Happened(e) in news.read() {
        let MatchEvent::Fight(e) = *e else { if matches!(e, MatchEvent::NightBegins { .. }) { *me = default(); } continue };
        match e {
            Event::Emerge { unit, at } => if let Some(u) = ours(unit as usize) { let Skill::Dig { ring, .. } = u.kind.skill() else { continue }; up.push(unit as usize);
                // the ultimate ends in `UltLast`, right after this one
                me.geysers.push(Geyser { at: to_ground(at), star: u.star, reach: match u.star { 4 => cells(ring[0]), 5 => cells(ring[1]), _ => 0.7 * CELL }, huge: false, age: 0.0 }); },
            Event::UltLast { unit, .. } => if ours(unit as usize).is_some() && let Some(g) = me.geysers.last_mut() { (g.huge, g.reach) = (true, cells(MOLE_BLAST)); },
            _ => {}
        }
    }
    // his clip dives and comes up in one go; here the first half ends with the hole and the second begins when he is out again
    for (body, actor, mut play, _) in bodies.iter_mut().filter(|x| x.0.kind == Kind::Digger) { let Some((n, u)) = body.unit.and_then(|n| Some((n, ours(n)?))) else { continue };
        if up.contains(&n) && !b.over { play.play_from(&actor.kit, "cast", 23.0, 1.0, 0.0); }
        else if (u.cast > 0 || u.dash_left > 0) && u.up() && !b.over { let whole = if u.cast > 0 { s.rules.cast_time } else { sim::data::DIVE_AGAIN }; let left = u.cast.max(u.dash_left); if left < whole - 1 && (play.clip() != "cast" || play.frame() > 19.0) { play.play_from(&actor.kit, "cast", 5.0, 1.0, 0.05); } if play.clip() == "cast" { play.speed = ((18.0 - play.frame()) / left.max(1) as f32).clamp(0.2, 2.5); } } }

    for (n, u) in b.units.iter().enumerate().filter(|(_, u)| u.kind == Kind::Digger) {
        let m = me.of.entry(n).or_default(); let i = u.star as usize - 1; let size = STAR_SIZE[i]; let c = lamp(u.star); let under = u.life == sim::battle::Life::Under;
        // decided, or he has fallen: what is there fades, nothing new begins
        let trench = if b.over { None } else { u.trench() };
        let line = |p: [sim::V2; 3]| -> Vec<Vec2> { let p = p.map(to_ground); if (p[0] - p[1]).length() < 0.05 { vec![p[1], p[2]] } else { p.to_vec() } };
        match trench { Some(p) => m.trench = line(p), None => if !m.trench.is_empty() { me.scars.push(Scar { path: std::mem::take(&mut m.trench), wide: 0.62 * CELL * size / 1.42, star: u.star, age: 0.0 }); } }
        if !m.trench.is_empty() { let hot = u.focus_n as f32 / TRENCH_STEPS as f32; gap(d, &m.trench, 0.62 * CELL * size / 1.42, u.star, 1.0, hot.min(1.0)); if sparks.chance() < dt * 9.0 && let Some(w) = m.trench.windows(2).last() { let p = w[0].lerp(w[1], sparks.chance()); clods(sparks, p, Vec3::Y * 0.5, 2, 1.8, 0.06 * size); } }
        let way = if b.over { vec![] } else { b.mole_way(n) };
        if way.is_empty() && !m.way.is_empty() { me.scars.push(Scar { path: std::mem::take(&mut m.way).into_iter().step_by(2).collect(), wide: 0.95 * CELL, star: 5, age: 0.0 }); m.sunk = 0; }
        if !under || b.over { m.whole = 0; continue; }
        if !way.is_empty() {
            m.way = way.into_iter().map(to_ground).collect(); let t = b.ult_of(u.side).map_or(0, |x| x.t - s.rules.ult_intro); let sunk = (((t - 1 - MOLE_LATE) / MOLE_NOTE + 1).max(0) as usize).min(m.way.len()); let at = to_ground(u.pos);
            if t >= 1 + MOLE_LATE { let mut hole: Vec<Vec2> = m.way[..sunk].iter().copied().step_by(2).collect(); if sunk % 2 == 0 && sunk > 0 { hole.push(m.way[sunk - 1]); } gap(d, &hole, 0.95 * CELL, 5, 1.0, 0.6); }
            // what falls in next glows brighter and brighter
            let fresh: Vec<Vec2> = m.way[sunk.saturating_sub(1)..].iter().copied().chain([at]).collect(); let len = fresh.len().max(2) as f32;
            for (j, w) in fresh.windows(2).enumerate() { let k = 1.0 - j as f32 / len; d.paint.line(w[0], w[1], 0.55, 0.0, 0.0, dim(LOAM, 0.85), 0.0); d.light.line(w[0], w[1], 0.10 + 0.22 * k, 0.0, 0.0, dim(c, 0.15 + 0.85 * k * k), 0.0); }
            for p in m.sunk..sunk { let at = m.way[p]; earth(sparks, at, Vec2::from_angle(die(p as u32) * 6.28), 1.4, 4, 2.6, 0.15); if p % 2 == 0 { clods(sparks, at, Vec3::Y, 3, 3.4, 0.13); } } m.sunk = sunk;
            heap(sparks, d, at, (to_ground(u.pos.add(u.face)) - at).normalize_or(Vec2::NEG_X), 1.75, dt); m.head = at; continue;
        }
        if u.in_ult { continue; }
        // on his way to `tunnel`: the first dig of the night, or his skill
        if m.whole == 0 { m.whole = u.life_t.max(1); } let k = 1.0 - (u.life_t as f32 / m.whole as f32).clamp(0.0, 1.0); let (from, to) = (to_ground(u.pos), to_ground(u.tunnel)); let at = from.lerp(to, k); let dir = (to - from).normalize_or_zero(); m.head = at;
        if m.trench.is_empty() { d.paint.line(from, at, 0.34 * size, 0.0, 0.0, dim(LOAM, 0.8), 0.0); d.paint.line(from, at, 0.10 * size, 0.0, 0.0, dim(PIT, 0.6), 0.0); }
        heap(sparks, d, at, dir, size, dt);
        // the place where he comes up trembles
        let late = ((k - 0.4) / 0.6).max(0.0); d.paint.spot(to, 0.8 * size * late, LinearRgba::new(0.01, 0.007, 0.004, 0.8 * late)); d.light.wave(to, (0.55 + 0.5 * (1.0 - late)) * size, 0.05, dim(c, 0.8 * late));
        if u.star >= 4 && m.whole < 60 { let Skill::Dig { ring, .. } = u.kind.skill() else { continue }; d.light.wave(to, cells(ring[i - 3]), 0.06, dim(c, 0.55 * late)); }
        if late > 0.0 && sparks.chance() < dt * 22.0 * late { let v = Vec2::from_angle(sparks.chance() * std::f32::consts::TAU); earth(sparks, to + v * 0.3 * size, v, 1.3, 2, 1.8, 0.09 * size); }
    }
    let fast = if b.over { 3.0 } else { 1.0 }; let step = dt.max(1e-4) * fast;
    for x in &mut me.scars { gap(d, &x.path, x.wide * (1.0 - 0.35 * x.age / 0.8), x.star, (1.0 - x.age / 0.8).max(0.0), 0.0); x.age += step; } me.scars.retain(|x| x.age < 0.8);
    for o in &mut me.geysers { geyser(o, sparks, d); o.age += step; } me.geysers.retain(|o| o.age < 1.1);
}

// ---- sleepwalker ----

const DOWN: LinearRgba = LinearRgba::rgb(1.0, 0.93, 0.80);
const NIGHT: LinearRgba = LinearRgba::rgb(0.52, 0.20, 1.0);
/// Moonlight on linen: pale at three stars, violet at four, violet with gold at five.
fn moon(star: u8) -> LinearRgba { match star { 0..=3 => LinearRgba::rgb(0.72, 0.68, 0.95), 4 => LinearRgba::rgb(0.66, 0.42, 1.0), _ => LinearRgba::rgb(1.0, 0.74, 0.40) } }
/// Feathers: thrown fast, stopped by the air at once, then they sail down.
fn feathers(s: &mut Sparks, at: Vec3, dir: Vec3, count: usize, speed: f32, size: f32) {
    for i in 0..count { let v = Vec3::new(s.chance() - 0.5, s.chance() * 0.8, s.chance() - 0.5) * 1.8 + dir; let k = 0.5 + 0.7 * s.chance(); let (life, size) = (0.8 + 0.7 * s.chance(), size * (0.7 + 0.5 * s.chance())); s.add(Spark { at, speed: v * speed * k, fall: 1.3, drag: 3.2, life, size: size * 0.72, long: 3.4, color: DOWN * if i % 3 == 0 { 0.72 } else { 1.0 }, solid: true, ..default() }); }
}
/// A letter Z that floats up. Made of three strokes that face the camera.
struct Zed { at: Vec3, age: f32, life: f32, size: f32, color: LinearRgba, lean: f32 }
fn zed(z: &Zed, s: &mut Sparks) {
    let k = z.age / z.life; let grow = (k * 6.0).min(1.0) * (0.75 + 0.45 * k); let show = (1.0 - k).min(0.35) / 0.35; let h = z.size * grow; let turn = Vec2::from_angle(z.lean + 0.22 * (z.age * 3.4 + z.lean * 9.0).sin());
    // sideways and upwards as the camera sees it
    let to = |x: f32, y: f32| { let p = turn.rotate(Vec2::new(x, y)) * h; Vec3::new(p.x, p.y * 0.76, -p.y * 0.65) }; let mid = z.at + Vec3::new(0.16 * (z.age * 2.6 + z.lean * 5.0).sin(), 0.75 * z.age, 0.0);
    for (a, b) in [(to(-0.75, 1.0), to(0.75, 1.0)), (to(0.75, 1.0), to(-0.75, -1.0)), (to(-0.75, -1.0), to(0.75, -1.0))] { let way = b - a; let thick = 0.30 * h; let long = (way.length() * 0.66 / thick).max(1.01); let at = mid + (a + b) / 2.0;
        // a dark edge first, so that it can be read on bright ground too
        s.now.push(Spark { at, speed: way, size: thick * 1.5, long: long * 0.8, color: LinearRgba::new(0.03, 0.01, 0.08, 0.75 * show), solid: true, ..default() }); s.now.push(Spark { at, speed: way, size: thick, long, color: LinearRgba::new(z.color.red, z.color.green, z.color.blue, show), solid: true, ..default() }); }
}

/// The pillow is raised, bursts for the first time, and the start of the ultimate. The rest hangs on the state of the fight, see `slumber`.
fn pillow(a: &Act, s: &mut Sparks, d: &mut Decals) -> bool {
    let n = a.star as usize - 1; let (size, c) = (STAR_SIZE[n], moon(a.star)); let Skill::Flail { radius, .. } = a.kind.skill() else { return false }; let far = cells(radius) + 0.3;
    match a.moment {
        Moment::Windup => { let k = (a.age / a.wait.max(0.01)).min(1.0); d.light.wave(a.from, far * (1.5 - 0.5 * k), 0.04 + 0.05 * k, dim(c, 0.75 * k)); d.light.disc(a.from, far, dim(c, 0.12 * k));
            if s.chance() < a.dt * (6.0 + 6.0 * a.star as f32) { let v = Vec2::from_angle(s.chance() * std::f32::consts::TAU); feathers(s, high(a.from + v * 0.5 * size, 0.9 * size), Vec3::Y * 0.5, 1, 1.0, 0.07 * size); }
            a.age < a.wait }
        Moment::Cast => { let k = 1.0 - a.age / 0.4; if a.age == 0.0 { feathers(s, high(a.from, 0.8 * size), Vec3::Y * 0.3, [0, 0, 6, 16, 22][n], 4.6, 0.085 * size); s.add(Spark { at: high(a.from, 0.8 * size), life: 0.12, size: 0.6 * size, color: DOWN, ..default() }); }
            d.light.wave(a.from, far * (1.15 - 0.5 * k.max(0.0)), 0.04 + 0.10 * k.max(0.0), dim(c, k.max(0.0))); k > 0.0 }
        Moment::UltStart => { let k = (a.age / 0.8).min(1.0); d.light.wave(a.from, 0.8 + 3.2 * k, 0.05 + 0.14 * (1.0 - k), dim(c, 1.0 - k)); d.light.wave(a.from, 0.5 + 2.0 * k, 0.05, dim(NIGHT, 1.0 - k)); d.light.spot(a.from, 2.2 * size, dim(NIGHT, 0.6 * (1.0 - k)));
            if a.age == 0.0 { feathers(s, high(a.from, 1.0), Vec3::Y * 0.8, 22, 4.5, 0.13); }
            k < 1.0 }
        // the bed sets off
        Moment::UltStroke => { if a.age == 0.0 { feathers(s, high(a.from, 0.6), high(-a.dir, 0.4), 16, 5.0, 0.13); for i in 0..6 { earth(s, a.from + Vec2::from_angle(i as f32 * 1.047) * 0.6, -a.dir, 0.6, 3, 3.4, 0.14); } } let k = 1.0 - a.age / 0.35; d.light.streak(a.from, a.from - a.dir * 2.6, 1.5, dim(c, 0.6 * k.max(0.0))); k > 0.0 }
        _ => false,
    }
}

#[derive(Clone, Copy)]
enum Stir { /** Stands up again. */ Rise, /** A small one appears. */ Pop, /** The bed breaks. */ Wreck }
#[derive(Default)]
pub struct Dreams { zeds: Vec<Zed>, /** Seconds until the next letter, by unit. */ next: std::collections::BTreeMap<usize, f32>, /** Whom he has made drowsy, and for how long yet. */ drowsy: std::collections::BTreeMap<usize, (f32, f32)>, swings: std::collections::BTreeMap<usize, i32>, stirs: Vec<(Stir, Vec2, u8, f32)>, /** Way of the bed of each side: place and age. */ tracks: [Vec<(Vec2, f32)>; 2] }

/// Snoring, the whirling pillow, drowsy victims, standing up again, the small ones and the bed.
fn slumber(s: &Session, dt: f32, news: &mut MessageReader<Happened>, sparks: &mut Sparks, d: &mut Decals, me: &mut Dreams, bodies: &mut Query<(&Body, &Actor, &mut Playback, &Transform), Without<Tub>>) {
    let Some(b) = s.battle() else { *me = default(); news.clear(); return }; let ours = |n: usize| b.units.get(n).filter(|u| u.kind == Kind::Normal);
    for Happened(e) in news.read() {
        let MatchEvent::Fight(e) = *e else { if matches!(e, MatchEvent::NightBegins { .. }) { *me = default(); } continue };
        match e {
            Event::Rise { unit, at } => if let Some(u) = ours(unit as usize) { me.stirs.push((Stir::Rise, to_ground(at), u.star, 0.0)); },
            Event::Joined { unit, at } => if let Some(u) = ours(unit as usize).filter(|u| u.dreamt()) { me.stirs.push((Stir::Pop, to_ground(at), u.star, 0.0)); },
            Event::UltLast { unit, from, .. } => if let Some(u) = ours(unit as usize) { me.stirs.push((Stir::Wreck, to_ground(from), u.star, 0.0)); },
            Event::Hit { by, to, cause: Cause::Skill | Cause::Ult, .. } => if ours(by as usize).is_some_and(|u| u.star >= 4) { me.drowsy.entry(to as usize).or_insert((0.0, 0.1)).0 = sim::data::DROWSY_STEPS as f32 * STEP; },
            _ => {}
        }
    }
    let fast = if b.over { 4.0 } else { 1.0 };
    if !b.over {
        for (body, actor, mut play, _) in bodies.iter_mut().filter(|x| x.0.kind == Kind::Normal) { let Some(u) = body.unit.and_then(ours) else { continue };
            // the clip turns once; here he goes on turning until the rules let him stop
            if u.spin > 0 && u.up() { if play.clip() != "cast" || play.frame() >= 25.5 || play.frame() < 13.0 { play.play_from(&actor.kit, "cast", 14.0, 0.66, 0.05); } } else if play.clip() == "cast" && play.speed == 0.66 { play.speed = 1.0; } }
        for (n, u) in b.units.iter().enumerate().filter(|(_, u)| u.kind == Kind::Normal) {
            let i = u.star as usize - 1; let (size, c, at) = (STAR_SIZE[i], moon(u.star), s.unit_at(n));
            if u.life == sim::battle::Life::Down { let k = 1.0 - (u.life_t as f32 / 30.0).clamp(0.0, 1.0); let beat = 0.8 + 0.2 * (d.time * 22.0 * (0.4 + k)).sin(); d.light.spot(at, (0.8 + 0.8 * k) * size, dim(NIGHT, (0.3 + 0.7 * k) * beat)); d.light.wave(at, (1.5 - 0.9 * k) * size, 0.03 + 0.05 * k, dim(NIGHT, 0.9 * k)); if u.star >= 3 { d.light.dial(at, 0.95 * size, 0.06, k, dim(NIGHT, 0.9)); }
                if sparks.chance() < dt * (8.0 + 5.0 * u.star as f32) { let v = Vec2::from_angle(sparks.chance() * std::f32::consts::TAU); sparks.add(Spark { at: high(at + v * 0.6 * size, 0.05), speed: Vec3::Y * (0.8 + 1.4 * k), fall: -0.6, drag: 0.5, life: 0.7, size: 0.06 * size, long: 2.2, color: NIGHT, ..default() }); } continue; }
            if !u.up() { continue; }
            // asleep all the time, except in his ultimate
            if u.spin <= 0 && !u.in_ult && u.cast <= 0 { let t = me.next.entry(n).or_insert(0.3 + 0.37 * (n % 5) as f32); *t -= dt; if *t <= 0.0 { *t = 1.7 - 0.12 * u.star as f32; if me.zeds.len() < 18 { me.zeds.push(Zed { at: high(at, 1.18 * size) + Vec3::X * 0.22 * size, age: 0.0, life: 1.25, size: 0.12 * size, color: LinearRgba::rgb(0.80, 0.68, 1.0), lean: 0.25 }); } } }
            let was = me.swings.insert(n, u.spin).unwrap_or(0); if u.spin <= 0 { continue; }
            let Skill::Flail { every, radius, .. } = u.kind.skill() else { continue }; let far = cells(radius) + 0.3 + 0.12 * (u.star - 3) as f32; let k = (u.spin % every) as f32 / every as f32; let turn = -d.time * 7.0; let v = Vec2::from_angle(turn);
            d.paint.spot(at, far, LinearRgba::new(0.02, 0.012, 0.03, 0.35)); d.light.wave(at, far, 0.04 + 0.10 * k, dim(c, 0.35 + 0.5 * k));
            // a pillow in each hand; the bright edge runs ahead of a fading tail
            for arm in 0..if u.star >= 4 { 2 } else { 1 } { let o = Vec2::from_angle(turn + std::f32::consts::PI * arm as f32); for t in 0..3 { d.light.sector(at, far * (1.0 - 0.05 * t as f32), o.rotate(Vec2::from_angle(0.42 * t as f32)), 0.24, dim(c, [0.60, 0.32, 0.14][t])); } }
            if u.star >= 5 { d.light.wave(at, far * 1.18, 0.05, dim(NIGHT, 0.4 + 0.4 * k)); }
            if was > u.spin && (was - 1) / every != (u.spin - 1) / every { feathers(sparks, high(at + v * 0.55 * far, 0.75 * size), high(v, 0.15), [0, 0, 3, 7, 9][i], 3.6 + 0.3 * u.star as f32, 0.08 * size); }
        }
        // drowsy ones: letters over their heads for as long as it lasts
        for (n, (left, wait)) in &mut me.drowsy { *left -= dt; *wait -= dt; let Some(u) = b.units.get(*n).filter(|u| u.up() && u.slow_t > 0) else { continue }; if *wait <= 0.0 { *wait = 0.55; if me.zeds.len() < 18 { let size = STAR_SIZE[u.star as usize - 1]; me.zeds.push(Zed { at: high(s.unit_at(*n), 1.25 * size), age: 0.0, life: 1.0, size: 0.16 * size.min(1.3), color: LinearRgba::rgb(0.55, 0.88, 1.0), lean: if (*wait * 1000.0) as i32 % 2 == 0 { 0.2 } else { -0.2 } }); } } }
        me.drowsy.retain(|_, x| x.0 > 0.0);
        // the bed: a dark furrow with a violet glow behind it, feathers and dust
        for side in Side::BOTH { let Some(x) = b.ult_of(side).filter(|x| ours(x.by as usize).is_some() && x.t > s.rules.ult_intro) else { continue }; let at = s.unit_at(x.by as usize); let way = { let [p, q] = x.fly.to_cells(); Vec2::new(p, q) } * CELL / STEP; let dir = way.normalize_or_zero(); let quick = (way.length() / (6.0 * CELL)).min(1.0); let c = moon(5);
            let track = &mut me.tracks[side.i()]; if track.last().is_none_or(|p| p.0.distance(at) > 0.45) { track.push((at, 0.0)); if track.len() > 16 { track.remove(0); } }
            let far = cells(BED_REACH); d.paint.spot(at, far * 1.25, LinearRgba::new(0.015, 0.008, 0.025, 0.65)); d.light.wave(at, far, 0.07, dim(c, 0.75)); d.light.spot(at, far * 1.3, dim(NIGHT, 0.45)); if quick > 0.15 { d.light.sector(at, far * 1.45, dir, 0.75, dim(c, 0.45 * quick)); }
            let mut want = dt * 34.0 * quick; while want > 0.0 { if sparks.chance() < want { let o = dir.perp() * (sparks.chance() - 0.5) * 1.3; earth(sparks, at - dir * 0.5 + o, -dir, 0.4, 2, 2.4, 0.13); if sparks.chance() < 0.7 { feathers(sparks, high(at + o, 0.9), high(-dir * 0.5, 0.5), 1, 2.4, 0.12); } } want -= 1.0; }
        }
    }
    for track in &mut me.tracks { for p in track.iter_mut() { p.1 += dt * fast; } track.retain(|p| p.1 < 1.1);
        for w in track.windows(2) { let k = 1.0 - w[1].1 / 1.1; let o = (w[1].0 - w[0].0).normalize_or_zero(); let side = o.perp() * 0.48; for q in [-side, side] { d.paint.line(w[0].0 + q - o * 0.05, w[1].0 + q + o * 0.05, 0.15, 0.0, 0.0, LinearRgba::new(0.01, 0.006, 0.012, 0.85 * k), 0.0); } d.light.line(w[0].0, w[1].0, 0.75, 0.0, 0.0, dim(NIGHT, 0.24 * k), 0.0); } }
    for z in &mut me.zeds { if !b.over { zed(z, sparks); } z.age += dt * fast; } if b.over { me.zeds.clear(); } me.zeds.retain(|z| z.age < z.life);
    for (what, at, star, age) in &mut me.stirs {
        let i = *star as usize - 1; let size = STAR_SIZE[i]; let c = moon(*star); let first = *age == 0.0; let k = (1.0 - *age / 0.9).max(0.0); let open = 1.0 - (1.0 - (*age / 0.28).min(1.0)).powi(3);
        match what {
            Stir::Rise => { let far = (0.9 + 0.28 * *star as f32) * size; d.light.spot(*at, far * 1.2, dim(NIGHT, 0.9 * k)); d.light.wave(*at, far * open, 0.05 + 0.13 * k, dim(NIGHT, k)); if *star >= 3 { d.light.wave(*at, far * 0.6 * open, 0.05, dim(c, 0.8 * k)); }
                if first { let count = 8 + 4 * *star as usize; for j in 0..count { let v = Vec2::from_angle(j as f32 * std::f32::consts::TAU / count as f32); sparks.add(Spark { at: high(*at + v * 0.5 * size, 0.05), speed: high(v * 0.4, 2.6 + 0.4 * *star as f32), fall: 1.0, drag: 1.6, life: 0.8, size: 0.07 * size, long: 3.2, color: NIGHT, ..default() }); } for j in 0..6 { let v = Vec2::from_angle(j as f32 * 1.047); earth(sparks, *at + v * 0.4 * size, v, 0.8, 2, 2.2, 0.10 * size); } } }
            Stir::Pop => { d.light.spot(*at, 1.1 * size, dim(NIGHT, 0.8 * k)); d.light.wave(*at, 1.0 * size * open, 0.04 + 0.08 * k, dim(LinearRgba::rgb(0.8, 0.7, 1.0), k)); if first { sparks.add(Spark { at: high(*at, 0.6 * size), life: 0.16, size: 0.7 * size, color: LinearRgba::rgb(0.75, 0.6, 1.0), ..default() }); feathers(sparks, high(*at, 0.6 * size), Vec3::Y * 0.6, 12, 3.2, 0.10); } }
            Stir::Wreck => { let far = cells(BED_BLAST); let hot = (1.0 - *age / 0.5).max(0.0); d.paint.spot(*at, far * 0.9 * open, LinearRgba::new(0.012, 0.006, 0.02, 0.6 * (k * 2.0).min(1.0))); d.light.disc(*at, far * open, dim(NIGHT, 0.35 * hot)); d.light.wave(*at, far * open, 0.07 + 0.22 * hot, dim(c, k)); d.light.wave(*at, far * 0.65 * open, 0.06 + 0.10 * hot, dim(NIGHT, k));
                if first { feathers(sparks, high(*at, 0.8), Vec3::Y * 0.5, 55, 8.0, 0.15); sparks.add(Spark { at: high(*at, 0.8), life: 0.14, size: 1.7, color: LinearRgba::rgb(1.0, 0.85, 0.7), ..default() }); sparks.burst(high(*at, 0.5), Vec3::Y * 0.7, 16, 0.9, Spark { speed: Vec3::Y * 5.5, fall: 9.0, drag: 0.6, life: 0.9, size: 0.10, long: 3.0, color: WOOD, solid: true, ..default() }); for j in 0..10 { let v = Vec2::from_angle(j as f32 * 0.628); earth(sparks, *at + v * 0.7, v, 0.6, 3, 4.0, 0.15); } } }
        }
        *age += dt.max(1e-4) * fast;
    }
    me.stirs.retain(|x| x.3 < 0.9);
}

// ---- reader ----

const NEWS: LinearRgba = LinearRgba::rgb(0.62, 0.55, 0.42);
const EMBER: LinearRgba = LinearRgba::rgb(1.0, 0.30, 0.05);
const RAGE: LinearRgba = LinearRgba::rgb(1.0, 0.10, 0.04);
/// Stretches of his `cast` clip: the sweep ends here, the outburst ends there.
const SWEEP_END: f32 = 36.0;
const BURST_END: f32 = 60.0;
/// Seconds the outburst is seen, and seconds the sweep takes to go round.
const BURST: f32 = 0.8;
const ROUND: f32 = 0.17;

/// A sweep of the roll, or the last great cut (`rip`): where, which way, age.
struct Sweep { at: Vec2, dir: Vec2, star: u8, rip: bool, reach: f32, age: f32 }
#[derive(Default)]
pub struct Readers { /** Age of the outburst, by unit. */ bursts: std::collections::BTreeMap<usize, f32>, sweeps: Vec<Sweep>, /** Where each was and how fast he goes. */ pace: std::collections::BTreeMap<usize, (Vec2, f32)>, /** Seconds until the next puff. */ puff: std::collections::BTreeMap<usize, f32> }
/// What the reader needs beyond the others: his paper and his roll are parts of the model that come and go.
#[derive(SystemParam)]
pub struct Press<'w, 's> { wardrobe: Res<'w, stage::skins::Wardrobe>, mail: MessageReader<'w, 's, Happened>, me: Local<'s, Readers>, seen: Query<'w, 's, &'static mut Visibility, (Without<Tub>, Without<Casket>)>, places: Query<'w, 's, &'static GlobalTransform>, dirge: MessageReader<'w, 's, Happened>, graves: Local<'s, Graves>, caskets: Query<'w, 's, (&'static mut Transform, &'static mut Visibility, &'static Casket), (Without<Tub>, Without<Body>)> }

/// Torn paper: big light flakes that sail down.
fn scraps(s: &mut Sparks, at: Vec3, dir: Vec3, count: usize, speed: f32, size: f32) {
    s.burst(at, dir, count, 1.0, Spark { speed: Vec3::Y * speed, fall: 2.2, drag: 2.6, life: 1.1, size: size * 0.85, long: 2.6, color: NEWS, solid: true, ..default() });
}

/// A blade of paper in flight: a glowing crescent across its way, white hot in the middle, with a tail.
fn paper_blade(f: &Fly, s: &mut Sparks, d: &mut Decals) -> bool {
    let side = Vec3::Y.cross(f.dir); let at = f.at; let ground = Vec2::new(at.x, at.z); let dir = Vec2::new(f.dir.x, f.dir.z); let tilt = if f.shot.id % 2 == 0 { 0.50 } else { 0.22 } * if side.z > 0.0 { -1.0 } else { 1.0 }; let open = (f.age / 0.08).min(1.0);
    // whole while it is new, two strokes once it is among the enemies: many are in the air at the end
    let bits = if f.age < 0.2 { 7 } else { 2 }; for i in 0..bits { let k = if bits == 7 { (i as f32 - 3.0) / 3.0 } else { i as f32 - 0.5 }; let out = side * k * 0.95 * open + Vec3::Y * k * tilt * open; let p = at + out - f.dir * k * k * 0.55; let way = side * (1.0 - 0.3 * k.abs()) + Vec3::Y * tilt - f.dir * k * 1.1; s.now.push(Spark { at: p, speed: way * 10.0, size: 0.17 * (1.15 - 0.6 * k * k), long: if bits == 7 { 2.3 } else { 4.6 }, color: LinearRgba::rgb(1.0, 0.86, 0.62), solid: true, ..default() }); }
    d.light.streak(ground, ground - dir * (2.6 * (f.age / 0.2).min(1.0)), 0.9, dim(EMBER, 0.42)); d.paint.spot(ground, 0.7, LinearRgba::new(0.0, 0.0, 0.0, 0.4));
    if s.chance() < 0.25 { s.add(Spark { at, speed: -f.dir * 1.5 + Vec3::Y, fall: 2.0, life: 0.6, size: 0.10, long: 1.6, color: NEWS, solid: true, ..default() }); }
    true
}

fn sweep(x: &Sweep, s: &mut Sparks, d: &mut Decals) {
    let n = x.star as usize - 1; let size = STAR_SIZE[n]; let whole = if x.rip { 0.45 } else { 0.42 }; let k = (1.0 - x.age / whole).clamp(0.0, 1.0); let go = (x.age / ROUND).min(1.0); let first = x.age == 0.0;
    if x.rip {
        // one fan of blades runs out over the ground
        let far = x.reach * (1.0 - (1.0 - (x.age / 0.26).min(1.0)).powi(2)); d.light.sector(x.at, far, x.dir, 0.87, dim(EMBER, 0.5 * k)); d.light.sector(x.at, far * 0.6, x.dir, 0.87, dim(LinearRgba::rgb(1.0, 0.8, 0.5), 0.35 * k * k));
        for i in 0..10 { let a = (i as f32 / 4.5 - 1.0) * 0.82; let v = x.dir.rotate(Vec2::from_angle(a)); let y = 0.5 + 0.28 * (i % 3) as f32; s.now.push(Spark { at: high(x.at + v * far, y), speed: high(v * 12.0, 0.0), size: 0.30 * k.sqrt(), long: 2.8, color: if i % 2 == 0 { LinearRgba::rgb(1.0, 0.86, 0.62) } else { EMBER * 1.2 }, solid: i % 2 == 0, ..default() }); }
        if first { for i in 0..4 { let v = x.dir.rotate(Vec2::from_angle((i as f32 - 1.5) * 0.45)); scraps(s, high(x.at + v * 0.9, 0.9), high(v, 0.35), 2, 6.0, 0.17); } }
        return;
    }
    // the roll goes round once: from his right hand side over the front, at five stars all the way
    let half = if x.star == 5 { std::f32::consts::PI } else { std::f32::consts::FRAC_PI_2 }; let now = -half + 2.0 * half * go; let c = if x.star >= 4 { EMBER } else { LinearRgba::rgb(1.0, 0.62, 0.28) };
    let bits = 8; for i in 0..bits { let b = i as f32 / bits as f32; let a = now - b * half * 1.25; if a < -half { break; } let v = x.dir.rotate(Vec2::from_angle(a)); let w = v.perp(); s.now.push(Spark { at: high(x.at + v * x.reach * (0.94 - 0.10 * b), 0.72 * size.min(1.35)), speed: high(w * 14.0, 0.0), size: 0.21 * size * (1.0 - b * 0.75) * k.sqrt(), long: if x.star == 5 { 5.0 } else { 3.6 }, color: if i < 2 { LinearRgba::rgb(1.0, 0.92, 0.75) } else { c * (1.1 - 0.8 * b) }, ..default() }); }
    let mid = x.dir.rotate(Vec2::from_angle((now - half) * 0.5)); d.light.sector(x.at, x.reach, mid, ((now + half) * 0.5).max(0.05), dim(c, 0.42 * k * k)); if x.star >= 4 { d.light.wave(x.at, x.reach * (0.9 + 0.1 * go), 0.09 * k + 0.02, dim(c, 0.8 * k)); }
    if first { scraps(s, high(x.at + x.dir * 0.6 * size, 0.8 * size), high(x.dir, 0.5), 8, 3.4, 0.11 * size); }
}

/// Which of his two looks is seen, how he moves in a rage, and everything around him that hangs on the state of the fight.
fn readers(s: &Session, dt: f32, press: &mut Press, sparks: &mut Sparks, d: &mut Decals, bodies: &mut Query<(&Body, &Actor, &mut Playback, &Transform), Without<Tub>>) {
    let Press { mail, me, seen, places, .. } = press; let me = &mut **me; let fight = s.battle(); let over = fight.is_none_or(|b| b.over);
    let ours = |n: usize| fight.and_then(|b| b.units.get(n)).filter(|u| u.kind == Kind::Newspaper); let cells = |v: i32| v as f32 / 1000.0 * CELL;
    let ground = |v: sim::V2| { let [x, y] = v.to_cells(); Vec2::new(x, y).normalize_or_zero() }; let mut last: Vec<usize> = vec![];
    for Happened(e) in mail.read() {
        let MatchEvent::Fight(e) = *e else { if matches!(e, MatchEvent::NightBegins { .. }) { *me = Readers::default(); } continue }; if over { continue; }
        match e {
            Event::Enraged { unit } => if let Some(u) = ours(unit as usize) { let n = unit as usize; let size = STAR_SIZE[u.star as usize - 1]; let at = s.unit_at(n); me.bursts.insert(n, 0.0);
                scraps(sparks, high(at + ground(u.face) * 0.45 * size, 0.85 * size), Vec3::Y * 0.6, 10, 5.2, 0.13 * size.min(1.4)); sparks.add(Spark { at: high(at, 0.85 * size), life: 0.16, size: 1.2 * size, color: LinearRgba::rgb(1.0, 0.45, 0.2), ..default() }); },
            Event::Cast { unit, from, at } => if let Some(u) = ours(unit as usize) && let Skill::Swat { reach, .. } = u.kind.skill() { let f = to_ground(from); let dir = (to_ground(at) - f).normalize_or_zero(); me.sweeps.push(Sweep { at: s.unit_at(unit as usize), dir: if dir == Vec2::ZERO { ground(u.face) } else { dir }, star: u.star, rip: false, reach: cells(reach[(u.star.max(3) as usize - 3).min(2)]) + 0.3, age: 0.0 }); },
            Event::UltStart { unit, .. } => if let Some(u) = ours(unit as usize) { let at = s.unit_at(unit as usize); let size = STAR_SIZE[u.star as usize - 1]; scraps(sparks, high(at, 1.0 * size), Vec3::Y, 18, 5.0, 0.18); me.bursts.remove(&(unit as usize)); },
            Event::UltLast { unit, .. } => if ours(unit as usize).is_some() { last.push(unit as usize); },
            Event::UltEnd { unit, .. } => if let Some(u) = ours(unit as usize) { me.sweeps.push(Sweep { at: s.unit_at(unit as usize), dir: ground(u.face), star: 5, rip: true, reach: cells(RIP_REACH), age: 0.0 }); },
            Event::Death { unit, .. } | Event::Removed { unit } => { me.bursts.remove(&(unit as usize)); }
            _ => {}
        }
    }
    if over { me.bursts.clear(); me.sweeps.clear(); }
    for (body, actor, mut p, _) in bodies.iter_mut().filter(|x| x.0.kind == Kind::Newspaper) {
        let n = body.unit; let u = n.and_then(ours); let frame = p.frame(); let casting = p.clip() == "cast"; let angry = u.is_some_and(|u| u.raging || u.cast > 0 || u.in_ult) || casting || p.clip() == "ultimate";
        for (name, e) in &actor.parts { let want = match name.as_str() { "paper" | "paper_mesh" => !angry, "rage" => angry && actor.star < 5, "rage5" => angry && actor.star == 5, _ => continue }; let want = if want { Visibility::Inherited } else { Visibility::Hidden }; if let Ok(mut v) = seen.get_mut(*e) && *v != want { *v = want; } }
        let (Some(n), Some(u)) = (n, u) else { if casting && p.done { p.play(&actor.kit, "idle", 0.15); } continue };
        let (was, mut speed) = me.pace.get(&n).copied().unwrap_or((body.ground, 0.0)); if dt > 0.0 { speed += ((body.ground - was).length() / dt - speed) * (1.0 - (-dt * 12.0).exp()); } me.pace.insert(n, (body.ground, speed)); let size = STAR_SIZE[actor.star as usize - 1];
        // how he moves: the outburst first, then he stands shaking or runs until the next blow
        if u.up() && !over && !u.in_ult && u.cast == 0 && p.clip() != "ultimate" {
            let burst = me.bursts.get(&n).copied();
            if let Some(age) = burst { let f = SWEEP_END + 1.0 + age * 30.0; if u.wind == 0 && (!casting || frame < SWEEP_END) { p.play_from(&actor.kit, "cast", f, 1.0, if age == 0.0 { 0.0 } else { 0.05 }); } }
            else if u.raging { let free = p.done || matches!(p.clip(), "idle" | "move") || (casting && !(frame < SWEEP_END || (SWEEP_END + 1.0..BURST_END).contains(&frame))); if free { let run = speed > 0.35 && u.push_t == 0; p.cycle(&actor.kit, "cast", if run { "dash" } else { "windup" }, if run { (speed / size).clamp(0.9, 2.2) } else { 1.0 }, 0.10); } }
            else if casting && frame >= SWEEP_END { p.play(&actor.kit, "idle", 0.15); }
        } else if over && casting { p.play(&actor.kit, "idle", 0.15); }
        if last.contains(&n) { p.finish(&actor.kit); }
        if u.in_ult && p.clip() == "ultimate" && let Some(x) = fight.and_then(|b| b.ult_of(u.side)) && (24.0..54.0).contains(&frame) { p.speed = 1.0 + 0.9 * ((x.t - s.rules.ult_intro) as f32 / RIP_AT[0] as f32).clamp(0.0, 1.0); }
        if over || !u.up() { continue; }
        let at = body.ground;
        if let Some(age) = me.bursts.get(&n).copied() {
            // seen across the whole field: red light bursts out of him, and it rains paper
            let k = (1.0 - age / BURST).max(0.0); let open = 1.0 - (1.0 - (age / 0.3).min(1.0)).powi(3); d.light.spot(at, 2.6 * size, dim(RAGE, 0.95 * k)); d.light.wave(at, (0.5 + 2.4 * open) * size, 0.08 + 0.22 * k, dim(EMBER, k)); d.light.wave(at, (0.3 + 1.4 * open) * size, 0.06, dim(RAGE, k));
            for i in 0..6 { let v = Vec2::from_angle(i as f32 * 1.047 + 0.3); sparks.now.push(Spark { at: high(at + v * (0.5 + 1.2 * open) * size, 0.9 * size + 0.5 * open), speed: high(v * 10.0, 4.0), size: 0.13 * size * k, long: 5.0, color: RAGE * (1.6 * k), ..default() }); }
            if age < 0.25 && age > 0.0 && sparks.chance() < dt * 60.0 { scraps(sparks, high(at, 1.1 * size), Vec3::Y, 6, 5.0, 0.11 * size.min(1.4)); }
        }
        if u.raging {
            // steam from both ears, and eyes like coals
            let head = actor.sockets.get("muzzle").and_then(|e| places.get(*e).ok()); let puff = me.puff.entry(n).or_insert(0.0); *puff -= dt;
            if let Some(h) = head { for o in [-1.0, 1.0] { let eye = h.transform_point(Vec3::new(0.064 * o, 0.150, -0.030)); sparks.now.push(Spark { at: eye, size: 0.085 * size, color: RAGE * 1.5, ..default() }); }
                if *puff <= 0.0 { *puff = if me.bursts.contains_key(&n) { 0.10 } else { 0.20 }; for o in [-1.0, 1.0] { let ear = h.transform_point(Vec3::new(0.17 * o, 0.20, -0.22)); let out = (ear - h.transform_point(Vec3::new(0.0, 0.10, -0.22))).normalize_or_zero(); sparks.add(Spark { at: ear, speed: out * 0.9 + Vec3::Y * 1.3, fall: -0.7, drag: 2.0, life: 0.5, size: 0.085 * size, color: LinearRgba::new(0.80, 0.74, 0.76, 0.45), solid: true, ..default() }); } } }
            d.light.spot(at, 0.95 * size, dim(RAGE, 0.35 + 0.12 * (d.time * 9.0).sin()));
        }
        // the scraps in the air; each shot they catch thins them out
        if u.star >= 4 && u.focus_n > 0 { let five = (u.star >= 5) as usize; let far = cells(SCRAP_REACH[five]); let k = (u.focus_n as f32 / 15.0).min(1.0) * ((SCRAP_STEPS - u.focus_n) as f32 / 6.0).min(1.0); let left = u.spin_dir.x.max(0) as usize; let count = 4 + left.min(6); let beat = 1.0 - (u.focus_n % SCRAP_BEAT) as f32 / SCRAP_BEAT as f32;
            for i in 0..count { let lane = i % 3; let a = d.time * (6.5 - lane as f32 * 1.1) + i as f32 * 2.399; let v = Vec2::from_angle(a); let r = far * (0.60 + 0.19 * lane as f32) * (0.4 + 0.6 * k); let y = (0.45 + 0.38 * lane as f32 + 0.12 * (a * 1.7).sin()) * size.min(1.5); sparks.now.push(Spark { at: high(at + v * r, y), speed: high(v.perp() * 9.0, 2.0 * (a * 2.0).cos()), size: 0.08 * k * (1.0 + 0.2 * five as f32), long: 2.6, color: if i % 4 == 3 { EMBER * 1.1 } else { NEWS }, solid: i % 4 != 3, ..default() }); }
            d.light.ring(at, far, 0.05, dim(EMBER, 0.55 * k)); d.light.disc(at, far, dim(EMBER, (0.05 + 0.12 * (1.0 - beat).powi(2)) * k)); }
    }
    for x in &mut me.sweeps { sweep(x, sparks, d); x.age += dt.max(1e-4); } me.sweeps.retain(|x| x.age < 0.45);
    for age in me.bursts.values_mut() { *age += dt.max(1e-4); } me.bursts.retain(|_, age| *age < BURST);
}

// ---- coffin thrower: everything he throws is in `Battle::lobs`; `funerals` draws it in the air, where it will come down, and what is left of it ----

const VIOLET: LinearRgba = LinearRgba::rgb(0.52, 0.16, 1.0);
const PALL: LinearRgba = LinearRgba::rgb(0.82, 0.70, 0.95);
/// Coffins that can be seen at the same time.
const CASKETS: usize = 18;
/// One half of a coffin on the field: the box or its lid.
#[derive(Component)]
pub struct Casket { slot: usize, lid: bool }
/// A coffin in the air: how long it is in metres, how far it hurts, how long it flies, where it leaves the machine and how high it goes.
#[derive(Clone, Copy)]
struct Bier { make: Make, star: u8, size: f32, reach: f32, steps: f32, start: f32, top: f32 }
/// Where one came down, and the way it was flying.
struct Grave { at: Vec2, dir: Vec2, bier: Bier, seed: f32, age: f32 }
#[derive(Default)]
pub struct Graves { air: std::collections::BTreeMap<u32, (Bier, Vec2)>, down: Vec<Grave>, built: bool }
impl Bier {
    fn big(&self) -> bool { self.make != Make::Plain }
    fn life(&self) -> f32 { match self.make { Make::Plain => 0.75, Make::Giant => 2.0, Make::Stream => 0.8, _ => 1.3 } }
    fn glow(&self) -> LinearRgba { match self.make { Make::Plain => PALL, _ => VIOLET } }
}
fn bier_size(make: Make, star: u8) -> f32 { let n = star.clamp(1, 5) as usize - 1; match make { Make::Plain => [0.80, 0.86, 0.94, 1.02, 1.30][n], Make::Giant => 2.7, Make::Stream => 1.15, _ => [1.1, 1.1, 1.15, 1.35, 1.65][n] } }

/// Six-sided boards, one on the other: outline in the ground plane, bottom and top. Flat facets.
fn boards(list: &[(&[(f32, f32)], f32, f32)]) -> Mesh {
    let (mut p, mut n, mut uv, mut ix) = (vec![], vec![], vec![], vec![]);
    for (line, low, top) in list { let k = line.len(); let at = |i: usize, y: f32| { let (x, z) = line[i % k]; Vec3::new(x, y, z) };
        let mut face = |v: &[Vec3], out: Vec3| { let i = p.len() as u32; let turn = (v[1] - v[0]).cross(v[2] - v[0]).dot(out) < 0.0; for (j, q) in v.iter().enumerate() { p.push(q.to_array()); n.push(out.to_array()); uv.push(if out.y.abs() > 0.5 { [q.x, q.z] } else { [(j / 2) as f32, ((j + 1) / 2 % 2) as f32] }); } for j in 1..v.len() as u32 - 1 { ix.extend(if turn { [i, i + j + 1, i + j] } else { [i, i + j, i + j + 1] }); } };
        let ring = |y: f32| (0..k).map(|i| at(i, y)).collect::<Vec<_>>(); face(&ring(*top), Vec3::Y); face(&ring(*low), Vec3::NEG_Y);
        for i in 0..k { let (a, b) = (at(i, *low), at(i + 1, *low)); let side = (b - a).cross(Vec3::Y).normalize_or(Vec3::X); let side = if side.dot((a + b) * 0.5) < 0.0 { -side } else { side }; face(&[a, b, at(i + 1, *top), at(i, *top)], side); } }
    Mesh::new(PrimitiveTopology::TriangleList, default()).with_inserted_attribute(Mesh::ATTRIBUTE_POSITION, p).with_inserted_attribute(Mesh::ATTRIBUTE_NORMAL, n).with_inserted_attribute(Mesh::ATTRIBUTE_UV_0, uv).with_inserted_indices(Indices::U32(ix))
}
/// The outline of a coffin one metre long, `k` times as large; the shoulders point along +z.
fn casket(k: f32) -> [(f32, f32); 6] { [(-0.155, 0.5), (0.155, 0.5), (0.245, 0.2), (0.125, -0.5), (-0.125, -0.5), (-0.245, 0.2)].map(|(x, z)| (x * k, z * (1.0 + (k - 1.0) * 0.5))) }
fn joiner(f: &mut Forge) -> Option<()> {
    let (one, wide, inner) = (casket(1.0), casket(1.10), casket(0.86)); let bar = |x: f32, z0: f32, z1: f32| [(-x, z0), (x, z0), (x, z1), (-x, z1)]; let (long, short) = (bar(0.028, -0.36, 0.36), bar(0.10, 0.13, 0.19));
    let tag = f.look.take()?; let mut coat = |c: Srgba, rough: f32, metal: f32, glow: f32| { let m = f.look.plain(&mut f.images, c, rough, metal, glow); f.mats.add(m) };
    let (wood, brass, ghost) = (coat(Srgba::rgb_u8(0x96, 0x62, 0x3E), 0.8, 0.0, 0.0), coat(Srgba::rgb_u8(0xE0, 0xA8, 0x52), 0.4, 0.5, 0.0), coat(Srgba::rgb_u8(0xB0, 0x60, 0xFF), 0.6, 0.0, 1.0));
    let mut cut = |m: Mesh| Some(f.meshes.add(m.with_generated_tangents().ok()?));
    let base = [(cut(boards(&[(&one, -0.135, 0.055)]))?, wood.clone()), (cut(boards(&[(&wide, -0.145, -0.105)]))?, brass.clone()), (cut(boards(&[(&inner, 0.050, 0.062)]))?, ghost)];
    let lid = [(cut(boards(&[(&wide, 0.066, 0.125)]))?, wood), (cut(boards(&[(&long, 0.120, 0.150), (&short, 0.120, 0.150)]))?, brass)];
    for slot in 0..CASKETS { for is_lid in [false, true] { let body = f.commands.spawn((Casket { slot, lid: is_lid }, Transform::default(), Visibility::Hidden)).id(); for (m, c) in if is_lid { &lid[..] } else { &base[..] } { let e = f.commands.spawn((Mesh3d(m.clone()), MeshMaterial3d(c.clone()), tag.clone(), Transform::default(), Visibility::default())).id(); f.commands.entity(body).add_child(e); } } }
    Some(())
}

/// The skill in his hands, the kick of the machine, and the entrance of his ultimate.
fn bier(a: &Act, s: &mut Sparks, d: &mut Decals) -> bool {
    let size = STAR_SIZE[a.star as usize - 1]; let dir = if a.dir == Vec2::ZERO { Vec2::NEG_X } else { a.dir };
    match a.moment {
        Moment::Windup => { let k = (a.age / a.wait.max(0.01)).min(1.0); let Skill::Coffin { radius, .. } = a.kind.skill() else { return false }; let r = cells(radius[(a.star.max(3) as usize - 3).min(2)]);
            d.light.wave(a.from, (1.3 - 0.8 * k) * size, 0.05 + 0.05 * k, dim(VIOLET, k)); d.paint.wave(a.to, r, 0.06, dim(PALL, 0.6 * k)); d.light.wave(a.to, r * (1.8 - 0.6 * k), 0.05, dim(VIOLET, 0.5 * k));
            if s.chance() < a.dt * 40.0 { let v = Vec2::from_angle(s.chance() * std::f32::consts::TAU); let to = a.muzzle; let at = high(a.from + v * 0.9 * size, 0.2); s.add(Spark { at, speed: (to - at) * 2.6, drag: 0.0, life: 0.36, size: 0.08 * size, long: 1.8, color: VIOLET, ..default() }); }
            a.age < a.wait }
        Moment::Cast => { let k = 1.0 - a.age / 0.4; if a.age == 0.0 { kick(s, a.from, dir, a.star, 1.5); } d.light.spot(a.from, 1.3 * size, dim(VIOLET, 0.6 * k.max(0.0))); k > 0.0 }
        // the ground around him opens in a ring of graves
        Moment::UltStart => { let k = (a.age / 0.8).min(1.0); let far = 0.8 + 2.4 * (1.0 - (1.0 - k).powi(3)); d.light.wave(a.from, far, 0.05 + 0.12 * (1.0 - k), dim(VIOLET, 1.0 - k)); d.light.spot(a.from, 2.0 * size, dim(VIOLET, 0.6 * (1.0 - k)));
            for i in 0..8 { let v = Vec2::from_angle(i as f32 * 0.785 + 0.39); d.light.streak(a.from + v * far * 0.5, a.from + v * far, 0.3, dim(VIOLET, 0.8 * (1.0 - k))); }
            if a.age == 0.0 { s.burst(a.head, Vec3::Y, 16, 1.0, Spark { speed: Vec3::Y * 3.2, fall: 2.0, life: 0.8, size: 0.10, color: VIOLET, ..default() }); } if a.passes(0.5) { for i in 0..5 { earth(s, a.from + Vec2::from_angle(i as f32 * 1.257) * 0.6, Vec2::from_angle(i as f32 * 1.257), 0.7, 3, 3.0, 0.13); } }
            k < 1.0 }
        _ => false,
    }
}
/// The cart jumps back: dirt flies out behind the wheels.
fn kick(s: &mut Sparks, at: Vec2, dir: Vec2, star: u8, force: f32) { let size = STAR_SIZE[star as usize - 1]; let n = 2 + star as usize / 2; for o in [-0.3, 0.3] { earth(s, at - dir * 0.1 + dir.perp() * o * size, -dir, 0.35, (n as f32 * force) as usize, 2.0 * force, 0.09 * size); } }

/// It hits the ground: splinters, dust, and the light that was shut in.
fn thud(g: &Grave, s: &mut Sparks) {
    let b = &g.bier; let at = high(g.at, 0.15); let force = 0.8 + 0.45 * b.size; let (chips, dust) = match b.make { Make::Plain => (5 + b.star as usize / 2, 6), Make::Stream => (6, 6), _ => (9, 8) };
    s.add(Spark { at: high(g.at, 0.25), life: 0.12, size: 0.35 + 0.45 * b.size, color: b.glow(), ..default() });
    s.burst(at, Vec3::Y * 0.8, chips, 1.0, Spark { speed: Vec3::Y * 3.0 * force, fall: 9.0, drag: 0.7, life: 0.7, size: 0.05 + 0.02 * force, long: 3.2, color: WOOD, solid: true, ..default() });
    for i in 0..dust { let v = Vec2::from_angle(i as f32 / dust as f32 * std::f32::consts::TAU + g.seed); s.add(Spark { at: high(g.at + v * 0.25 * b.size, 0.10), speed: high(v * b.reach * 2.6, 0.5), drag: 4.0, fall: -0.2, life: 0.55, size: 0.14 + 0.07 * b.size, color: dim(DUST, 0.45), solid: true, ..default() }); }
}

/// The hole, the wave and the violet light out of the open box. False when the ground has closed again.
fn wake(g: &Grave, dt: f32, s: &mut Sparks, d: &mut Decals) -> bool {
    let b = &g.bier; let k = g.age / b.life(); if k >= 1.0 { return false; } let fade = ((1.0 - k) / 0.4).min(1.0); let open = 1.0 - (1.0 - (g.age / 0.16).min(1.0)).powi(3); let c = b.glow();
    d.paint.spot(g.at, b.size * 0.85 * open, LinearRgba::new(0.012, 0.008, 0.012, 0.85 * fade));
    let w = g.age / 0.34; if w < 1.0 { d.light.wave(g.at, b.reach * (0.3 + 0.7 * (1.0 - (1.0 - w).powi(3))), 0.06 + 0.07 * b.size, dim(c, 1.0 - w)); if b.big() { d.light.disc(g.at, b.reach * w.sqrt(), dim(VIOLET, 0.26 * (1.0 - w))); } }
    if b.big() {
        let n = if b.make == Make::Giant { 9 } else { 5 }; for i in 0..n { let v = Vec2::from_angle(g.seed + i as f32 / n as f32 * std::f32::consts::TAU); let bend = Vec2::from_angle(0.5 * if i % 2 == 0 { 1.0 } else { -1.0 }); let (p, q) = (g.at + v * b.size * 0.3, g.at + v * b.reach * 0.62 * open); let e = q + v.rotate(bend) * b.reach * 0.32 * open;
            for (from, to, wide) in [(p, q, 0.14), (q, e, 0.09)] { d.paint.line(from, to, wide * fade, 0.0, 0.0, LinearRgba::new(0.01, 0.005, 0.015, 0.85 * fade), 0.0); d.light.line(from, to, wide * 0.4 * fade, 0.0, 0.0, dim(VIOLET, 0.9 * fade), 0.0); } }
        // the light stands up out of the box while the lid is in the air
        let up = (g.age / 0.12).min(1.0) * fade; for i in 0..3 { s.now.push(Spark { at: high(g.at, 0.35 * b.size + 0.40 * b.size * i as f32), speed: Vec3::Y * 9.0, size: b.size * (0.26 - 0.05 * i as f32) * up, long: 2.2, color: dim(VIOLET, 0.55 - 0.13 * i as f32), ..default() }); }
        if s.chance() < dt * 22.0 { let v = Vec2::from_angle(s.chance() * std::f32::consts::TAU) * s.chance() * 0.3 * b.size; s.add(Spark { at: high(g.at + v, 0.2), speed: Vec3::Y * 2.0, fall: -0.6, life: 0.6, size: 0.10, long: 1.6, color: VIOLET, ..default() }); }
    }
    if b.make == Make::Giant { for (i, t) in [0.05, 0.10, 0.15, 0.20].into_iter().enumerate() { if g.age >= t && g.age - dt < t { let r = b.reach * (0.3 + 0.2 * i as f32); for j in 0..6 { let v = Vec2::from_angle(j as f32 * 1.047 + i as f32 * 0.5); earth(s, g.at + v * r, v, 1.1, 3, 3.6, 0.16); } } } }
    true
}

fn funerals(s: &Session, dt: f32, press: &mut Press, forge: &mut Forge, sparks: &mut Sparks, d: &mut Decals, bodies: &mut Query<(&Body, &Actor, &mut Playback, &Transform), Without<Tub>>) {
    let Press { wardrobe, dirge, graves, caskets, .. } = press; let me = &mut **graves; let mut show: Vec<(Transform, Transform)> = vec![];
    let fight = s.battle(); if fight.is_none() { me.air.clear(); me.down.clear(); dirge.clear(); }
    if let Some(b) = fight {
        let ours = |n: u16| b.units.get(n as usize).filter(|u| u.kind == Kind::Catapult);
        for x in b.lobs.iter().filter(|x| ours(x.by).is_some()) {
            let star = b.units[x.by as usize].star; let (f, g) = (to_ground(x.from), to_ground(x.to)); let far = f.distance(g);
            me.air.entry(x.id).or_insert_with(|| (Bier { make: x.make, star, size: bier_size(x.make, star), reach: x.radius as f32 / sim::CELL as f32 * CELL, steps: x.left as f32 + 1.0, start: 0.7 + 0.42 * star as f32, top: match x.make { Make::Plain => 1.5 + 0.12 * far, Make::Stream => 1.8 + 0.05 * far, Make::Giant => 2.9, _ => 1.6 + 0.12 * far } }, (g - f).normalize_or(Vec2::NEG_X)));
        }
        let mut last: Vec<usize> = vec![];
        for Happened(e) in dirge.read() { match *e {
            MatchEvent::NightBegins { .. } => { me.air.clear(); me.down.clear(); }
            MatchEvent::Fight(Event::LobThrown { by, from, to, .. }) => if let Some(u) = ours(by) && !u.in_ult && u.wind == 0 && u.cast == 0 && !b.over { let f = to_ground(from); kick(sparks, s.unit_at(by as usize), (to_ground(to) - f).normalize_or(Vec2::NEG_X), u.star, 1.0); },
            // only his own coffins are in `air`; everybody else draws what he has thrown himself
            MatchEvent::Fight(Event::LobLanded { shot, at, .. }) => if let Some((bier, dir)) = me.air.remove(&shot) { let g = Grave { at: to_ground(at), dir, bier, seed: shot as f32 * 2.399, age: 0.0 }; stage::quads::skill_paint(wardrobe.fx(Kind::Catapult.id(), g.bier.star), sparks, d, |s, _| thud(&g, s)); if me.down.len() < CASKETS { me.down.push(g); } },
            MatchEvent::Fight(Event::UltLast { unit, .. }) => if ours(unit).is_some() { last.push(unit as usize); },
            _ => {}
        } }
        let back = 1.0 - s.step_part();
        // what is still in the air when the fight is decided is gone, it hits nobody any more
        for x in b.lobs.iter().filter(|_| !b.over) {
            let Some((t, dir)) = me.air.get(&x.id).copied() else { continue }; let k = (1.0 - (x.left as f32 - 1.0 + back) / t.steps).clamp(0.0, 1.0); let (f, g) = (to_ground(x.from), to_ground(x.to)); let c = t.glow(); let giant = t.make == Make::Giant;
            let p = f.lerp(g, k); let low = 0.145 * t.size; let at = high(p, t.start * (1.0 - k) + low * k + 4.0 * k * (1.0 - k) * t.top);
            // the place it will hit: a cross in a ring that closes, and a shadow that grows; brighter for the big ones, but always there
            let strong = if t.big() { 0.95 } else { 0.75 }; d.paint.spot(g, t.size * (0.35 + 0.6 * k), LinearRgba::new(0.0, 0.0, 0.0, 0.30 + 0.45 * k)); d.paint.wave(g, t.reach, if giant { 0.13 } else { 0.07 }, dim(c, strong)); d.light.wave(g, t.reach * (1.5 - 0.5 * k), 0.05, dim(c, 0.25 + 0.55 * k));
            let arm = t.reach * 0.42; let v = dir; d.paint.line(g - v * arm, g + v * arm * 0.7, 0.09, 0.0, 0.0, dim(c, 0.35 + 0.5 * k), 0.0); d.paint.line(g + v * arm * 0.15 - v.perp() * arm * 0.45, g + v * arm * 0.15 + v.perp() * arm * 0.45, 0.09, 0.0, 0.0, dim(c, 0.35 + 0.5 * k), 0.0);
            if t.big() { d.light.disc(g, t.reach * k, dim(VIOLET, 0.08 + 0.12 * k)); } if giant { for i in 0..8 { let o = Vec2::from_angle(i as f32 * 0.785 + k); d.light.streak(g + o * t.reach * 1.35, g + o * t.reach * (1.0 - 0.3 * k), 0.16, dim(VIOLET, k)); } }
            // head over heels, flat on its back when it arrives
            let turns = match t.make { Make::Giant => 1.0, Make::Heavy => 2.0, _ => 1.0 + (x.id % 2) as f32 }; let yaw = Quat::from_rotation_y(dir.x.atan2(dir.y) + if giant { 0.0 } else { (1.0 - k) * 1.2 }); let place = Transform { translation: at, rotation: yaw * Quat::from_rotation_x(-std::f32::consts::TAU * turns * (1.0 - k)), scale: Vec3::splat(t.size * (0.55 + 0.45 * (k * 5.0).min(1.0))) }; show.push((place, place));
            let c = wardrobe.fx(Kind::Catapult.id(), t.star).unwrap_or(c);
            if t.star >= 3 || t.big() || wardrobe.active(Kind::Catapult.id()).is_some() { sparks.now.push(Spark { at, size: t.size * 0.55, color: dim(c, 0.28), ..default() }); if sparks.chance() < dt * 45.0 { let j = Vec3::new(sparks.chance() - 0.5, sparks.chance() - 0.5, 0.0) * 0.5 * t.size; sparks.add(Spark { at: at + j, speed: Vec3::Y * 0.4, fall: 1.0, life: 0.4, size: 0.07 + 0.06 * t.size, color: c, ..default() }); } }
        }
        me.air.retain(|id, _| b.lobs.iter().any(|x| x.id == *id));
        // his ultimate: the whole line lies on the ground from the start and opens like a zip fastener
        for side in Side::BOTH { let Some(x) = b.ult_of(side).filter(|x| !b.over && ours(x.by).is_some() && x.t - s.rules.ult_intro < ZIP_LAST) else { continue };
            let Some(aim) = x.trail.first().copied() else { continue }; let t = (x.t - s.rules.ult_intro) as f32 + s.step_part(); let [a, e] = sim::Battle::coffin_line(b.units[x.by as usize].pos, aim).map(to_ground); let dir = (e - a).normalize_or(Vec2::NEG_X); let len = a.distance(e); let side = dir.perp();
            let done = ZIP_AT.iter().filter(|x| (**x as f32) <= t).count() as f32 / ZIP_AT.len() as f32; let grow = ((t + 14.0) / 14.0).clamp(0.0, 1.0); if grow <= 0.0 { continue; }
            d.paint.line(a, a + dir * len * grow, 0.34, 0.0, 0.0, LinearRgba::new(0.01, 0.004, 0.02, 0.6), 0.0); d.light.line(a, a + dir * len * done, 0.12, 0.0, 0.0, VIOLET, 0.0);
            let teeth = 16; for i in 0..teeth { let q = (i as f32 + 0.5) / teeth as f32; if q > grow { break; } let p = a + dir * len * q; let gap = if q < done { 0.34 } else { 0.06 }; let o = side * if i % 2 == 0 { 1.0 } else { -1.0 }; d.paint.line(p + o * gap, p + o * (gap + 0.22), 0.09, 0.0, 0.0, if q < done { VIOLET } else { PALL }, 0.0); } }
        // the clip has two throws in every round; it keeps up with the rules, faster and faster
        for (body, actor, mut p, _) in bodies.iter_mut().filter(|x| x.0.kind == Kind::Catapult) { let Some(n) = body.unit else { continue };
            if last.contains(&n) { p.finish(&actor.kit); } else if p.clip() == "ultimate" && (24.0..54.0).contains(&p.frame()) && let Some(x) = b.ult_of(body.side).filter(|x| x.by as usize == n) { let t = x.t - s.rules.ult_intro; let i = ZIP_AT.partition_point(|x| *x <= t); let gap = if i == 0 { 15 } else if i < ZIP_AT.len() { ZIP_AT[i] - ZIP_AT[i - 1] } else { 15 }; p.speed = (15.0 / gap as f32).clamp(0.9, 3.4); } }
        // the boxes on the ground: the lid is blown off, the box sinks in at the end
        for g in &mut me.down { stage::quads::skill_paint(wardrobe.fx(Kind::Catapult.id(), g.bier.star), sparks, d, |s, d| wake(g, dt, s, d)); let b2 = &g.bier; let k = g.age / b2.life(); let sink = ((k - 0.65) / 0.35).max(0.0); let jolt = (1.0 - (g.age / 0.14).min(1.0)) * 0.10 * b2.size; let yaw = Quat::from_rotation_y(g.dir.x.atan2(g.dir.y)); let low = 0.145 * b2.size;
            let base = Transform { translation: high(g.at, low + jolt - sink * 0.34 * b2.size), rotation: yaw * Quat::from_rotation_z(0.10 * (g.seed * 3.0).sin()), scale: Vec3::splat(b2.size) };
            let t = g.age / 0.6; let fly = (g.dir.rotate(Vec2::from_angle(0.9 * (g.seed * 5.0).sin()))) * b2.size * (0.55 + 0.35 * b2.size.min(1.6)); let down = t.min(1.0); let y = low + 4.0 * down * (1.0 - down) * (0.45 + 0.55 * b2.size) - sink * 0.30 * b2.size; let lid = Transform { translation: high(g.at + fly * down, y), rotation: yaw * Quat::from_rotation_y(1.4 * down) * Quat::from_rotation_x(std::f32::consts::TAU * down), scale: Vec3::splat(b2.size) };
            show.push((base, lid)); g.age += dt.max(1e-4) * if b.over { 3.0 } else { 1.0 }; }
        me.down.retain(|g| g.age < g.bier.life());
    }
    if !show.is_empty() && !me.built { me.built = joiner(forge).is_some(); }
    for (mut t, mut v, c) in caskets.iter_mut() { let want = show.get(c.slot).map(|x| if c.lid { x.1 } else { x.0 }); let on = if want.is_some() { Visibility::Inherited } else { Visibility::Hidden }; if *v != on { *v = on; } if let Some(w) = want { *t = w; } }
}

// ---- charger ----

const DUST: LinearRgba = LinearRgba::rgb(0.60, 0.46, 0.31);
const DIRT: LinearRgba = LinearRgba::rgb(0.24, 0.16, 0.09);
const WOOD: LinearRgba = LinearRgba::rgb(0.55, 0.30, 0.12);
/// Amber at three stars, orange at four, white hot at five.
fn heat(star: u8) -> LinearRgba { match star { 0..=2 => LinearRgba::rgb(0.75, 0.62, 0.45), 3 => LinearRgba::rgb(1.0, 0.66, 0.25), 4 => LinearRgba::rgb(1.0, 0.42, 0.10), _ => LinearRgba::rgb(1.0, 0.80, 0.42) } }
fn dim(c: LinearRgba, a: f32) -> LinearRgba { LinearRgba::new(c.red, c.green, c.blue, a) }
fn high(p: Vec2, y: f32) -> Vec3 { Vec3::new(p.x, y, p.y) }

#[derive(Clone, Copy, PartialEq)]
enum How { Ram, Dash, Sling }
/// He is on his way: `path` holds the corners so far, `grip` the place where he met the first body.
struct Run { unit: usize, star: u8, how: How, path: Vec<Vec2>, grip: Option<Vec2>, fly: Vec2 }
struct Brace { unit: usize, star: u8, left: f32, whole: f32, puff: f32 }
#[derive(Clone, Copy)]
enum Shape { /** The track that stays behind. */ Track { from: Vec2, to: Vec2, star: u8, deep: bool, /** Grows behind somebody who is flying back. */ grow: bool }, /** Running into somebody. */ Blow { at: Vec2, dir: Vec2, star: u8 }, /** The ground breaks open. */ Quake { at: Vec2, reach: f32, seed: u32 }, /** Letting go of the slingshot. */ Snap { at: Vec2, dir: Vec2 } }
struct Mark { shape: Shape, age: f32, life: f32 }
#[derive(Default)]
pub struct Chargers { braces: Vec<Brace>, runs: Vec<Run>, marks: Vec<Mark>, /** Blows of the bell ringer's ultimate and their age. */ tolls: Vec<(Toll, f32)> }

impl Chargers {
    fn mark(&mut self, shape: Shape, life: f32) { self.marks.push(Mark { shape, age: 0.0, life }); }
    /// The run of `unit` is over; its track stays for a second.
    fn stop(&mut self, unit: usize, at: Vec2) {
        let Some(i) = self.runs.iter().position(|r| r.unit == unit) else { return };
        let mut r = self.runs.swap_remove(i); r.path.push(at);
        for w in r.path.windows(2) { self.mark(Shape::Track { from: w[0], to: w[1], star: r.star, deep: false, grow: false }, 1.0); }
        if let Some(g) = r.grip { self.mark(Shape::Track { from: g, to: at, star: r.star, deep: true, grow: false }, 1.4); }
    }
}

/// Dug-up ground, thrown the way `dir` points.
fn earth(s: &mut Sparks, at: Vec2, dir: Vec2, up: f32, count: usize, speed: f32, size: f32) {
    let d = Vec3::new(dir.x, up, dir.y);
    s.burst(high(at, 0.08), d, count - count / 2, 0.45, Spark { speed: Vec3::X * speed, fall: 8.0, drag: 1.2, life: 0.55, size: size * 0.7, color: DIRT, solid: true, ..default() });
    s.burst(high(at, 0.12), d * 0.6, count / 2, 0.5, Spark { speed: Vec3::X * speed * 0.7, fall: 0.6, drag: 3.5, life: 0.6, size: size * 1.5, color: dim(DUST, 0.45), solid: true, ..default() });
}

/// Two furrows, one under each shoulder.
fn furrows(d: &mut Decals, from: Vec2, to: Vec2, star: u8, deep: bool, k: f32) {
    let way = (to - from).normalize_or_zero(); if way == Vec2::ZERO { return; } let side = way.perp();
    let n = star as usize - 1; let (gap, wide) = if deep { (0.34 * STAR_SIZE[n], [0.10, 0.11, 0.13, 0.19, 0.27][n]) } else { (0.20 * STAR_SIZE[n], [0.05, 0.055, 0.07, 0.08, 0.10][n]) };
    for s in [-1.0, 1.0] { let o = side * gap * s; d.paint.line(from + o, to + o, wide, 0.0, 0.0, LinearRgba::new(0.012, 0.008, 0.005, 0.85 * k), 0.0);
        if deep || star == 5 { d.light.line(from + o * 1.35, to + o * 1.35, wide * 0.32, 0.0, 0.0, dim(heat(star), 0.55 * k * k), 0.0); } }
}

/// Everything of the charger and the bucket man that moves with them. Reads the match, never changes it.
#[allow(clippy::too_many_arguments)]
pub fn follow(s: Res<Session>, time: Res<Time>, mut inbox: MessageReader<Happened>, mut sparks: ResMut<Sparks>, mut decals: ResMut<Decals>, mut me: Local<Chargers>, mut news: MessageReader<Happened>, mut pots: Local<Pots>, mut forge: Forge, mut bodies: Query<(&Body, &Actor, &mut Playback, &Transform), Without<Tub>>, mut tubs: Query<(&mut Transform, &mut Visibility), With<Tub>>, mut mail: MessageReader<Happened>, mut moles: Local<Moles>, mut post: MessageReader<Happened>, mut dreams: Local<Dreams>, mut press: Press) {
    readers(&s, time.delta_secs(), &mut press, &mut sparks, &mut decals, &mut bodies);
    funerals(&s, time.delta_secs(), &mut press, &mut forge, &mut sparks, &mut decals, &mut bodies);
    slumber(&s, time.delta_secs(), &mut post, &mut sparks, &mut decals, &mut dreams, &mut bodies);
    burrows(&s, time.delta_secs(), &mut mail, &mut sparks, &mut decals, &mut moles, &mut bodies);
    boilers(&s, time.delta_secs(), &mut news, &mut sparks, &mut decals, &mut pots, &mut forge, &mut bodies, &mut tubs);
    let dt = time.delta_secs(); let Some(b) = s.battle() else { *me = Chargers::default(); inbox.clear(); return };
    let me = &mut *me; let (sparks, d) = (&mut *sparks, &mut *decals); let t = d.time;
    let ours = |n: u16| b.units.get(n as usize).filter(|u| u.kind == Kind::Charger); let place = |n: usize| if n < b.units.len() { s.unit_at(n) } else { Vec2::ZERO };
    let ground = |v: sim::V2| { let [x, y] = v.to_cells(); Vec2::new(x, y).normalize_or_zero() };
    // whose slam has just come down: the blows of it need no rings of their own
    let mut slam: Option<u16> = None;
    for Happened(e) in inbox.read() {
        let MatchEvent::Fight(e) = *e else { if matches!(e, MatchEvent::NightBegins { .. }) { *me = Chargers::default(); } continue };
        if let Event::UltStroke { unit, from, dir } = e && let Some(u) = b.units.get(unit as usize).filter(|u| u.kind == Kind::Gargantuar) {
            let blow = 2 - b.ult_of(u.side).map_or(0, |x| x.tries).clamp(0, 2); let at = to_ground(from) + { let [x, y] = dir.to_cells(); Vec2::new(x, y) } * CELL;
            let reach = BELL_BLOWS[blow as usize].reach as f32 / 1000.0 * CELL; me.tolls.push((Toll { at, star: 3 + blow as u8, reach, waves: 1, gap: 0.0, speed: 15.0, seed: b.tick as u32 * 31 }, 0.0)); continue;
        }
        match e {
            Event::ChargeBrace { unit, steps } | Event::CastStart { unit, hit_in: steps, .. } => if let Some(u) = ours(unit) { let whole = steps as f32 * STEP; me.braces.retain(|x| x.unit != unit as usize); me.braces.push(Brace { unit: unit as usize, star: u.star, left: whole, whole, puff: 0.0 }); },
            Event::CastBroken { unit } | Event::Death { unit, .. } | Event::Removed { unit } => { me.braces.retain(|x| x.unit != unit as usize); me.stop(unit as usize, place(unit as usize)); }
            Event::ChargeStart { unit } | Event::Cast { unit, .. } => if let Some(u) = ours(unit) {
                let n = unit as usize; me.braces.retain(|x| x.unit != n); me.stop(n, place(n)); let how = if matches!(e, Event::Cast { .. }) { How::Dash } else { How::Ram }; let at = place(n);
                me.runs.push(Run { unit: n, star: u.star, how, path: vec![at], grip: None, fly: Vec2::ZERO }); earth(sparks, at, -ground(u.face), 0.7, 10 + 3 * u.star as usize, 3.0, 0.10 * STAR_SIZE[u.star as usize - 1]);
            },
            Event::ChargeEnd { unit, rammed } => if let Some(u) = ours(unit) { let n = unit as usize; me.stop(n, place(n)); if let Some(v) = rammed { let dir = Vec2::X * u.side.forward() as f32; me.mark(Shape::Blow { at: place(v as usize), dir, star: u.star }, 0.5); let a = place(v as usize); me.mark(Shape::Track { from: a, to: a + dir * 2.0 * CELL, star: u.star, deep: true, grow: true }, 1.0); } },
            Event::DashEnd { unit, at, hit } => if let Some(u) = ours(unit) {
                let n = unit as usize; let at = to_ground(at); let sling = me.runs.iter().any(|r| r.unit == n && r.how == How::Sling); me.stop(n, at);
                let dir = ground(u.dash); let seed = b.tick as u32 * 31 + n as u32;
                if sling { slam = Some(unit); me.mark(Shape::Quake { at, reach: 2.0 * CELL, seed }, 1.3); }
                else if hit.is_some() && u.star == 5 { slam = Some(unit); me.mark(Shape::Quake { at: at + dir * 0.9 * CELL, reach: 1.8 * CELL, seed }, 1.1); }
                else if hit.is_some() && u.star == 4 { me.mark(Shape::Blow { at: at + dir * 1.2 * CELL, dir, star: 4 }, 0.6); }
            },
            Event::Hit { by, at, dir, cause, .. } if matches!(cause, Cause::Skill | Cause::Ult) => if let Some(u) = ours(by) && slam != Some(by) {
                let at = to_ground(at); me.mark(Shape::Blow { at, dir: ground(dir), star: u.star }, 0.5);
                if let Some(r) = me.runs.iter_mut().find(|r| r.unit == by as usize) && r.grip.is_none() && r.how == How::Dash && u.star >= 4 { r.grip = Some(at); }
            },
            Event::UltStart { unit, .. } => if let Some(u) = ours(unit) { let n = unit as usize; let at = place(n); me.braces.retain(|x| x.unit != n); me.stop(n, at); me.mark(Shape::Blow { at, dir: Vec2::X * u.side.forward() as f32, star: 5 }, 0.8); },
            Event::UltStroke { unit, from, dir } => if ours(unit).is_some() { let n = unit as usize; let (at, dir) = (to_ground(from), ground(dir)); me.stop(n, at); me.runs.push(Run { unit: n, star: 5, how: How::Sling, path: vec![at], grip: None, fly: dir }); me.mark(Shape::Snap { at, dir }, 0.45); },
            Event::UltEnd { unit, .. } => me.stop(unit as usize, place(unit as usize)),
            _ => {}
        }
    }

    // the ultimate of the bell ringer: where the next blow falls and how far it will reach
    for side in Side::BOTH { let Some(x) = b.ult_of(side).filter(|x| x.t > s.rules.ult_intro && x.tries > 0 && b.units[x.by as usize].kind == Kind::Gargantuar) else { continue };
        let blow = BELL_BLOWS[(3 - x.tries).clamp(0, 2) as usize]; let at = place(x.by as usize) + ground(x.fly) * BELL_AHEAD as f32 / 1000.0 * CELL; let k = 1.0 - (x.halt as f32 / blow.windup as f32).clamp(0.0, 1.0); let far = blow.reach as f32 / 1000.0 * CELL; let c = bronze(6 - x.tries.clamp(1, 3) as u8);
        d.paint.spot(at, 1.9 * (0.3 + 0.7 * k), LinearRgba::new(0.02, 0.014, 0.008, 0.8 * k)); d.light.wave(at, far, 0.07, dim(c, 0.35 + 0.5 * k)); d.light.disc(at, far, dim(c, 0.05 + 0.08 * k)); d.light.wave(at, far * (1.0 - 0.8 * k * k), 0.05 + 0.08 * k, dim(c, 0.9 * k)); }
    for (o, age) in &mut me.tolls { toll(o, *age, dt, sparks, d); *age += dt.max(1e-4); }
    me.tolls.retain(|(o, age)| *age < o.life());

    // paws the ground and snorts, faster and faster
    for x in &mut me.braces {
        x.left -= dt; let Some(u) = b.units.get(x.unit) else { continue }; let (at, dir) = (place(x.unit), ground(u.face)); let n = x.star as usize - 1; let size = STAR_SIZE[n]; let k = 1.0 - (x.left / x.whole).clamp(0.0, 1.0); let c = heat(x.star);
        if sparks.chance() < dt * (11.0 + 14.0 * k + 2.0 * x.star as f32) { earth(sparks, at - dir * 0.35 * size, -dir, 0.6, 3 + x.star as usize / 3, 2.6 + k, 0.11 * size); }
        x.puff -= dt; if x.puff <= 0.0 { x.puff = 0.62 - 0.36 * k; let nose = high(at + dir * 0.32 * size, 0.92 * size); let side = dir.perp();
            for o in [-1.0, 1.0] { let w = dir + side * 0.55 * o; for i in 0..3 { let v = 1.0 + 0.55 * i as f32; sparks.add(Spark { at: nose, speed: Vec3::new(w.x, -0.35, w.y) * v, fall: -0.5, drag: 2.2, life: 0.50, size: 0.11 * size, color: if x.star >= 4 { dim(c * 0.8, 0.7) } else { LinearRgba::new(0.75, 0.75, 0.80, 0.6) }, solid: x.star < 4, ..default() }); } } }
        d.paint.spot(at - dir * 0.3 * size, 0.45 * size * (0.5 + 0.5 * k), LinearRgba::new(0.02, 0.014, 0.008, 0.7));
        if x.star >= 3 { d.light.wave(at, (1.5 - 0.95 * k) * size, 0.03 + 0.03 * k, dim(c, 0.25 + 0.6 * k)); }
        // from four stars on the way he will take glows
        if x.star >= 4 && x.whole < 1.0 { d.light.streak(at, at + dir * (1.0 + 3.0 * k) * CELL, if x.star == 5 { 1.1 } else { 0.8 }, dim(c, 0.4 * k)); }
    }
    me.braces.retain(|x| x.left > -0.3);

    // the slingshot under tension: a band between two pegs of light in front of him
    for side in Side::BOTH { let Some(x) = b.ult_of(side).filter(|x| x.fly_left <= 0 && x.tries > 0 && x.t > s.rules.ult_intro && x.was_down && ours(x.by).is_some()) else { continue };
        let n = x.by as usize; let at = place(n); let pull = x.trail.first().map_or(Vec2::ZERO, |p| (to_ground(*p) - at).normalize_or_zero() * 2.4 * CELL); let k = (pull.length() / (3.0 * CELL)).min(1.0); let dir = pull.normalize_or_zero(); if k < 0.07 { continue; }
        let shake = dir.perp() * (t * 95.0).sin() * 0.035 * k; let c = LinearRgba::rgb(1.0, 0.45 + 0.4 * k, 0.12 + 0.5 * k); let back = at - dir * (0.35 + 0.45 * k) + shake;
        for o in [-1.0, 1.0] { let peg = at + dir * (0.7 + 0.5 * k) + dir.perp() * 1.05 * o; d.light.line(peg, back, 0.15 - 0.06 * k, 0.0, 0.0, dim(c, 0.95), 0.0); d.light.line(peg, back, 0.36, 0.0, 0.0, dim(c, 0.16 + 0.2 * k), 0.0); d.light.disc(peg, 0.14, dim(c, 0.9)); for i in 0..9 { let p = peg.lerp(back, i as f32 / 8.0); sparks.now.push(Spark { at: high(p, 0.75), size: 0.10 + 0.04 * k, color: c * (0.5 + 0.5 * k), ..default() }); } d.light.wave(peg, 0.22 + 0.05 * (t * 20.0).sin(), 0.04, dim(c, 0.7)); }
        if sparks.chance() < dt * 30.0 * k { earth(sparks, at, -dir, 0.4, 2, 2.0, 0.10); }
    }

    // running, pushing, flying
    let mut over: Vec<usize> = vec![];
    for r in &mut me.runs {
        let Some(u) = b.units.get(r.unit) else { over.push(r.unit); continue }; let at = place(r.unit); let n = r.star as usize - 1; let size = STAR_SIZE[n]; let c = heat(r.star); let ult = b.ult_of(u.side).filter(|x| x.by as usize == r.unit);
        let (on, dir) = match r.how { How::Ram => (u.charging, Vec2::X * u.side.forward() as f32), How::Dash => (u.dash_left > 0, ground(u.dash)), How::Sling => (ult.is_some_and(|x| x.fly_left > 0), ult.map_or(r.fly, |x| ground(x.fly))) };
        if !on { over.push(r.unit); continue; }
        if r.how == How::Sling && dir.dot(r.fly) < 0.99 { r.path.push(at); r.fly = dir; me.marks.push(Mark { shape: Shape::Blow { at, dir, star: 4 }, age: 0.0, life: 0.35 }); }
        let last = *r.path.last().unwrap_or(&at); let halted = ult.is_some_and(|x| x.halt > 0); let side = dir.perp();
        for w in r.path.windows(2) { furrows(d, w[0], w[1], r.star, false, 0.8); if r.how == How::Sling { d.light.streak(w[1], w[0], 0.8, dim(c, 0.35)); } }
        furrows(d, last, at, r.star, false, 0.8); if let Some(g) = r.grip { furrows(d, g, at, r.star, true, 1.0); }
        // the wake
        let long: f32 = [1.2, 1.4, 2.0, 2.8, 3.6][n] * if r.how == How::Sling { 1.3 } else { 1.0 }; let tail = at - dir * long.min((at - last).length()); d.light.streak(at, tail, [0.35, 0.4, 0.7, 1.0, 1.5][n], dim(c, [0.12, 0.16, 0.35, 0.5, 0.6][n]));
        if !halted {
            let lines = [2, 2, 4, 5, 7][n]; for i in 0..lines { let f = (t * 3.1 + i as f32 * 0.377).fract(); let o = side * ((i as f32 * 2.399).sin() * 0.55 * size); let y = 0.25 + 1.1 * size * ((i as f32 * 1.7).cos() * 0.5 + 0.5); sparks.now.push(Spark { at: high(at - dir * (0.55 + long * 0.75 * f) + o, y), speed: high(dir * 20.0, 0.0), size: 0.035 * size * (1.2 - f), long: 11.0, color: c * (0.9 * (1.0 - f)), ..default() }); }
            let mut want = dt * [22.0, 26.0, 34.0, 44.0, 55.0][n]; while want > 0.0 { if sparks.chance() < want { let o = side * (sparks.chance() - 0.5) * 0.7 * size; earth(sparks, at - dir * 0.2 + o, -dir, 0.45, 2, 1.8, 0.095 * size); } want -= 1.0; }
        }
        // the blade of pressure in front of him, wider once he has bodies on it
        if r.star >= 4 && r.how == How::Dash { let wide = if r.grip.is_some() { 1.15 } else { 0.85 }; let p = 0.9 + 0.1 * (t * 40.0).sin(); d.light.sector(at - dir * 0.3, 1.25 * size * p, dir, wide, dim(c, 0.40)); if r.grip.is_some() && sparks.chance() < dt * 45.0 { for o in [-1.0, 1.0] { earth(sparks, at + dir * 0.7 + side * 0.55 * o, side * o + dir * 0.4, 0.6, 2, 2.4, 0.09 * size); } } }
        if r.how == How::Sling { d.light.wave(at, 0.75 + 0.06 * (t * 50.0).sin(), 0.07, dim(c, 0.8)); }
    }
    for n in over { me.stop(n, place(n)); }

    for m in &mut me.marks {
        let first = m.age == 0.0; let k = 1.0 - (m.age / m.life).clamp(0.0, 1.0); let open = 1.0 - (1.0 - (m.age / 0.16).min(1.0)).powi(2);
        match m.shape {
            Shape::Track { from, to, star, deep, grow } => furrows(d, from, if grow { from.lerp(to, (m.age / 0.2).min(1.0)) } else { to }, star, deep, (k * 1.6).min(1.0)),
            Shape::Blow { at, dir, star } => { let n = star as usize - 1; let (size, c) = (STAR_SIZE[n], heat(star)); let r = [0.55, 0.62, 0.85, 1.05, 1.35][n];
                d.light.wave(at, r * (0.35 + 0.8 * open), 0.03 + 0.10 * k * size, dim(c, 0.9 * k)); if star >= 4 { d.light.wave(at, r * (0.2 + 0.5 * open), 0.05, dim(c, 0.6 * k)); } d.light.sector(at - dir * 0.2, r * 1.3 * open, dir, 0.6, dim(c, 0.5 * k * k));
                if first { let way = Vec3::new(dir.x, 0.55, dir.y); sparks.add(Spark { at: high(at - dir * 0.25, 0.75), life: 0.10, size: 0.30 * size, color: c, ..default() });
                    sparks.burst(high(at - dir * 0.2, 0.75), way, [6, 7, 9, 10, 12][n], 0.7, Spark { speed: Vec3::X * (2.6 + 0.35 * star as f32), fall: 9.0, drag: 0.8, life: 0.7, size: 0.05 * size, long: 2.6, color: WOOD, solid: true, ..default() }); earth(sparks, at, dir, 0.7, 6 + star as usize, 2.0, 0.09 * size); } }
            Shape::Snap { at, dir } => { let c = heat(5); d.light.streak(at, at + dir * 3.0 * CELL * open, 1.3, dim(c, 0.8 * k)); d.light.wave(at, 0.4 + 1.3 * open, 0.05 + 0.14 * k, dim(c, k)); d.light.sector(at, 1.9 * open, -dir, 0.7, dim(LinearRgba::rgb(1.0, 0.45, 0.12), 0.55 * k));
                if first { earth(sparks, at, -dir, 0.5, 18, 4.0, 0.15); sparks.burst(high(at, 0.6), high(-dir, 0.2), 16, 0.5, Spark { speed: Vec3::X * 5.0, life: 0.35, size: 0.07, long: 3.0, color: c, ..default() }); } }
            Shape::Quake { at, reach, seed } => { let hot = (1.0 - m.age / 0.7).max(0.0); let c = heat(5); let far = 1.0 - (1.0 - (m.age / 0.32).min(1.0)).powi(3);
                d.paint.spot(at, reach * 0.85 * far, LinearRgba::new(0.012, 0.008, 0.005, 0.55 * (k * 2.0).min(1.0)));
                d.light.wave(at, reach * (0.15 + 0.85 * far), 0.06 + 0.22 * hot, dim(c, (k * 1.2).min(1.0))); d.light.wave(at, reach * 0.62 * far, 0.05 + 0.08 * hot, dim(LinearRgba::rgb(1.0, 0.42, 0.10), 0.7 * k)); d.light.disc(at, reach * far, dim(LinearRgba::rgb(1.0, 0.45, 0.12), 0.30 * hot * hot));
                let mut h = seed | 1; let mut dice = || { h = h.wrapping_mul(1_103_515_245).wrapping_add(12_345); ((h >> 16) % 1000) as f32 / 1000.0 };
                for arm in 0..9 { let (mut p, mut a) = (at, arm as f32 * 0.698 + dice() * 0.4); for bit in 0..3 { a += dice() * 0.9 - 0.45; let to = p + Vec2::from_angle(a) * reach * (0.24 + 0.14 * dice()) * far; let w = 0.15 - 0.04 * bit as f32;
                    d.paint.line(p, to, w, 0.0, 0.0, LinearRgba::new(0.006, 0.004, 0.003, 0.95 * (k * 2.5).min(1.0)), 0.0); if bit < 2 { d.light.line(p, to, w * 0.42, 0.0, 0.0, dim(LinearRgba::rgb(1.0, 0.46, 0.12), 0.9 * (k * 1.4).min(1.0)), 0.0); } p = to; } }
                if first { for i in 0..12 { let w = Vec2::from_angle(i as f32 * 0.5236); earth(sparks, at + w * 0.4, w, 0.75, 5, 3.6, 0.14); } sparks.burst(high(at, 0.2), Vec3::Y, 16, 0.8, Spark { speed: Vec3::Y * 4.5, fall: 7.0, life: 0.7, size: 0.07, long: 2.4, color: c, ..default() }); } }
        }
        m.age += dt.max(1e-4);
    }
    me.marks.retain(|m| m.age < m.life);
}
