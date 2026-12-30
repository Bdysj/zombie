//! Frame times of the real game in a real window, with the same rules as the engine decision:
//! 20 characters, both tower lights, vsync; then characters keep arriving while the fight runs.
use bevy::prelude::*;
use play::sim::{Kind, Side, board::{COLS, ROWS}};
use stage::{actor::{self, Actor, Playback}, look::Look, quads::{Spark, Sparks}, rig, roster::{Gpu, Roster}};
use std::{sync::{Arc, Mutex}, time::{Duration, Instant}};

/// A witness outside the game loop notes every vertical blank; `Finished` notes when the GPU was done with each frame.
/// A frame is on screen at the first blank after it was finished; that is what the eye sees.
#[derive(Resource, Clone, Default)]
pub struct Blanks(Arc<Mutex<Vec<Instant>>>);
pub fn witness(app: &mut App) {
    let s = Blanks::default(); app.insert_resource(s.clone());
    app.add_systems(Update, move |p: Res<stage::pace::Pace>, mut on: Local<bool>| { if *on || p.screen.is_empty() { return; } *on = true; let (b, name) = (s.0.clone(), p.screen.clone()); std::thread::spawn(move || { let mut v = stage::pace::vblank::Source::open(&name); while v.wait() { b.lock().unwrap().push(Instant::now()); } }); });
}
/// `--hiccup`: every 40th frame takes 25 ms longer, to prove that the measurement notices.
pub fn hiccup(mut n: Local<u32>) { *n += 1; if n.is_multiple_of(40) { std::thread::sleep(Duration::from_millis(25)); } }
/// How many refreshes each frame stayed on screen, between two moments.
fn on_screen(blanks: &Blanks, d: &[Instant], from: Instant, to: Instant) -> Vec<usize> {
    let b = blanks.0.lock().unwrap(); let mut at: Vec<usize> = d.iter().filter(|t| **t >= from && **t <= to).map(|t| b.partition_point(|x| x <= t)).collect(); at.dedup(); at.windows(2).map(|w| w[1] - w[0]).collect()
}

#[derive(Resource)]
pub struct Bench { pub units: usize, pub out: Option<std::path::PathBuf>, pub seconds: f32, last: Option<Instant>, t0: Option<Instant>, times: Vec<f32>, spawned: bool, shot: bool }
impl Bench { pub fn new(units: usize, out: Option<std::path::PathBuf>) -> Bench { Bench { units, out, seconds: 12.0, last: None, t0: None, times: vec![], spawned: false, shot: false } } }
#[derive(Component)] pub struct Extra(usize);

pub fn fill(mut commands: Commands, mut b: ResMut<Bench>, mut roster: ResMut<Roster>, mut look: ResMut<Look>) {
    if b.spawned { return; } let all: Vec<(String, bool)> = roster.ids().map(|(i, s)| (i.to_string(), s == stage::roster::Side::Plants)).collect(); for (i, _) in &all { roster.want(i); } if !roster.settled() { return; }
    let p: Vec<_> = all.iter().filter(|a| a.1 && roster.kit(&a.0).is_some()).collect(); let z: Vec<_> = all.iter().filter(|a| !a.1 && roster.kit(&a.0).is_some()).collect(); if p.is_empty() || z.is_empty() { return; }
    let rows = ROWS as usize;
    let middle = COLS as f32;
    for n in 0..b.units { let plant = n % 2 == 0; let k = n / 2; let list = if plant { &p } else { &z }; let id = &list[k % list.len()].0; let col = (k / rows) as f32; let row = (k % rows) as f32;
        let step = if b.units > 50 { 0.55 } else { 1.0 }; let at = rig::cell(if plant { middle - 1.0 - col * step } else { middle + col * step }, row); let yaw = if plant { 1.0 } else { -1.0 } * std::f32::consts::FRAC_PI_2;
        if let Some(e) = actor::spawn(&mut commands, &roster, &mut look, id, 1 + (k % 5) as u8, Transform::from_translation(at).with_rotation(Quat::from_rotation_y(yaw))) { commands.entity(e).insert(Extra(n)); } }
    b.spawned = true;
}

/// Everyone fights all the time: attack, hit, walk, with sparks as in a busy moment.
pub fn stir(time: Res<Time>, session: Res<play::Session>, mut q: Query<(&Extra, &Actor, &mut Playback, &Transform)>, mut look: ResMut<Look>, mut sparks: ResMut<Sparks>) {
    let t = time.elapsed_secs();
    for (x, a, mut p, at) in &mut q { if p.done || p.clip() == "idle" { let c = ["attack", "move", "cast", "attack"][(x.0 + (t * 0.7) as usize) % 4]; if !p.play(&a.kit, c, 0.1) { p.play(&a.kit, "attack", 0.1); } sparks.burst(at.translation + Vec3::Y * 0.8, Vec3::X, 14, 0.7, Spark { speed: Vec3::X * 3.0, fall: 6.0, life: 0.5, ..default() }); } }
    for (i, l) in look.towers.iter_mut().enumerate() { let s = if i == 0 { -1.0 } else { 1.0 }; l.at = Vec2::new(s * (2.6 + (t * 0.9).sin() * 1.5), (t * 1.1).cos() * 1.6); l.radius = session.rules.light_radius_at(8, 2) as f32 * stage::look::CELL / 1000.0; l.strength = 1.0; }
}

#[allow(clippy::too_many_arguments)]
pub fn measure(mut commands: Commands, mut b: ResMut<Bench>, gpu: Res<Gpu>, actors: Query<&Actor>, seen: Query<&ViewVisibility, With<Mesh3d>>, mut exit: MessageWriter<AppExit>, diag: Res<bevy::diagnostic::DiagnosticsStore>, blanks: Res<Blanks>, finished: Res<stage::pace::Finished>, pace: Res<stage::pace::Pace>) {
    let now = Instant::now(); let dt = b.last.map(|l| (now - l).as_secs_f32() * 1000.0); b.last = Some(now); if !b.spawned { return; }
    if b.t0.is_none() { if actors.iter().count() == b.units && actors.iter().all(|a| a.complete) && gpu.shaders_pending() == 0 { b.t0 = Some(now); } return; }
    let t = (now - b.t0.unwrap()).as_secs_f32(); if t < 2.0 { return; } let quiet = (2.0 + b.seconds * 0.5..3.0 + b.seconds * 0.5).contains(&t); if !quiet && let Some(d) = dt { b.times.push(d); }
    if quiet && !b.shot { b.shot = true; if let Some(o) = &b.out { commands.spawn(bevy::render::view::screenshot::Screenshot::primary_window()).observe(bevy::render::view::screenshot::save_to_disk(o.clone())); } }
    if t > 3.0 + b.seconds { let mut v = b.times.clone(); v.sort_by(f32::total_cmp); let n = v.len(); let at = |q: f32| v[((n as f32 * q) as usize).min(n - 1)]; let parts: usize = actors.iter().map(|a| a.parts.iter().filter(|p| actor::worn(&p.0, a.star)).count()).sum(); let vis = actors.iter().flat_map(|a| a.parts.iter().filter(|p| actor::worn(&p.0, a.star))).filter(|p| seen.get(p.1).is_ok_and(|v| v.get())).count(); let tris: u32 = actors.iter().map(|a| a.kit.triangles[a.star as usize - 1]).sum();
        println!("units {} parts visible {vis}/{parts} triangles {tris} | frames {n} avg {:.1} p50 {:.1} p95 {:.1} p99 {:.1} max {:.1} | over 16.7: {} over 33.3: {}", b.units, v.iter().sum::<f32>() / n as f32, at(0.5), at(0.95), at(0.99), v[n - 1], v.iter().filter(|x| **x > 16.7).count(), v.iter().filter(|x| **x > 33.3).count()); let end = Instant::now(); let done = finished.all(); let t0 = b.t0.unwrap(); let half = b.seconds * 0.5; let mut st = on_screen(&blanks, &done, t0 + Duration::from_secs_f32(2.0), t0 + Duration::from_secs_f32(2.0 + half)); st.extend(on_screen(&blanks, &done, t0 + Duration::from_secs_f32(3.0 + half), end)); let n = pace.steps().max(1) as usize; let mut hist = std::collections::BTreeMap::new(); for x in &st { *hist.entry(*x).or_insert(0) += 1; }
        println!("  units on screen: locked to every {} refresh of {:.1} Hz = {:.1} ms; refreshes per frame {hist:?}; longer than locked: {:.2}%; shift {:.2}", pace.steps(), pace.refresh, pace.frame() * 1000.0, st.iter().filter(|x| **x > n).count() as f32 / st.len().max(1) as f32 * 100.0, pace.shift);
        for d in diag.iter().filter(|d| d.path().as_str().contains("elapsed_gpu") || d.path().as_str().contains("clipper_inv")) { if let Some(v) = d.average().filter(|v| *v > 0.05) { println!("  units-gpu {} {v:.2}", d.path()); } } exit.write(if vis == parts { AppExit::Success } else { AppExit::from_code(1) }); }
}

#[allow(dead_code)]
fn unused(_: Kind, _: Side) {}
