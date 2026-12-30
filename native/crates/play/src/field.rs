//! What the player sees of the match: every unit as a character that follows the rules, plus hits, shots, towers, light and camera.
//! Nothing in here changes the match.
use crate::{fx::{self, Act, Acts, Moment}, merge::{self, Merges}, Happened, STEP, Session, cell_ground, scenery::{self, Crystal, ROAM, tower_at}, to_ground};
use bevy::{prelude::*, mesh::MeshTag};
use sim::{Event, Kind, Life, MatchEvent, Phase, Side, battle::{BeamState, Cause}, board::Tower};
use stage::{actor::{self, Actor, Playback, SPEED_OK, STAR_SIZE}, look::{CELL, CharMat, Look}, pointer::{Flow, GameEye}, quads::{Decals, Spark, Sparks}, rig::{self, View}, roster::Roster};
use std::collections::{BTreeMap, BTreeSet};

mod adapter;
mod bonds;
mod motes;

/// A unit on the field. `head` is where a health bar or a name belongs.
#[derive(Component)]
pub struct Body {
    pub side: Side, pub id: u32, pub kind: Kind, pub star: u8,
    right_next: bool,
    /** Index into `Battle::units` while a fight is on. */ pub unit: Option<usize>,
    pub head: Vec3, pub ground: Vec2, yaw: f32, freeze: f32, shove: Vec2, shove_v: Vec2, flash: f32, last_hit: f32, squash: f32,
    slot: Option<MeshTag>, gone: Option<f32>, home: Vec2, seen: bool, /** Drawn mirrored because he looks the other way. */ pub back: bool, sling: Sling, tug: f32, /** Seconds since a star was gained. */ rise: Option<f32>, called: Option<(usize, f32)>, last_stop: f32, lit: bool, apart: Vec2, /** 0 to 1: how much it makes room for the one in the row behind. */ room: f32, brace: Option<(f32, f32)>, busy: f32,
}
/// How hard a blow looks, by the star of the one who strikes (ART.md section 8). Only the picture: the rules do not move.
const HIT_WIDE: [f32; 5] = [0.4, 0.55, 0.75, 1.0, 1.5]; // cells
const HIT_PUSH: [f32; 5] = [0.05, 0.08, 0.12, 0.18, 0.28]; // cells
const HIT_STOP: [f32; 5] = [0.0, 1.0, 2.0, 3.0, 4.0]; // thirtieths of a second
const HIT_SHAKE: [f32; 5] = [0.0, 0.0, 0.0, 0.55, 1.1]; // about 0, 0, 0, 2 and 4 pixels
/// Drawn size in a full column, where a tall one would cover the face in the row behind. Every star stays bigger than the one before.
const CROWD_SIZE: [f32; 5] = [1.0, 0.94, 0.89, 0.82, 0.77];
/// In a full column every other row steps this far forward, the rest as far back. Metres.
const CROWD_STEP: f32 = 0.38;
/// What flies about when this character strikes: colour, and whether it is solid stuff or light.
fn stuff(k: Kind) -> (LinearRgba, bool) { match k { Kind::Pea => (LinearRgba::rgb(0.28, 0.75, 0.08), true), Kind::Frost => (LinearRgba::rgb(0.55, 0.9, 1.0), true), Kind::Nut => (LinearRgba::rgb(0.42, 0.22, 0.07), true), Kind::Normal => (LinearRgba::rgb(0.85, 0.82, 0.78), true), Kind::Digger => (LinearRgba::rgb(0.16, 0.10, 0.05), true), Kind::Charger => (LinearRgba::rgb(0.38, 0.20, 0.08), true), _ => (LinearRgba::rgb(1.0, 0.85, 0.5), false) } }

/// A shot of the rules is one; the picture shows one, two, three, or a giant with four small ones. The last always lands with the real one.
struct Flight { by: usize, star: u8, kind: Kind, gold: bool, from: Vec<Vec3>, age: f32, landed: u8 }
#[derive(Resource, Default)]
pub struct Flights { shots: BTreeMap<u32, Flight>, embers: BTreeMap<u32, Vec3>, bombs: BTreeMap<u32, (Vec3, LinearRgba)> }
/// Seconds by which each ball is ahead of the real one.
fn leads(star: u8) -> &'static [f32] { match star { 1 => &[0.0], 2 | 3 => &[0.066, 0.0], 4 => &[0.05, 0.025, 0.0], _ => &[0.0] } }

/// Mouth of the gun of a character, or its chest.
fn muzzle_of(b: &Body, a: Option<&Actor>, places: &Query<&GlobalTransform>) -> Vec3 { let place = |n: &str| a.and_then(|a| a.sockets.get(n)).and_then(|m| places.get(*m).ok()).map(|t| t.translation()); (if b.star == 5 { place("muzzle_star5") } else { None }).or_else(|| place("muzzle")).unwrap_or(b.head - Vec3::Y * 0.55) }

/// Where the charger's slingshot is.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Sling { Wait, Pull, Fly, Land }

/// Short marks on the ground: a skill landing, a warning.
#[derive(Resource, Default)]
pub struct Marks(Vec<(Mark, f32, f32)>);
#[derive(Clone, Copy)]
enum Mark { Ring(Vec2, f32, LinearRgba), Slice(Vec2, Vec2, f32, f32, LinearRgba), Lane(Vec2, Vec2, f32, LinearRgba), /** Broken ground. */ Crack(Vec2, f32, u32) }
#[derive(Resource, Default)]
pub struct Bodies { by_key: BTreeMap<(Side, u32), Entity>, told: BTreeSet<Kind>, /** Taken off the field by the toy box. */ taken: BTreeSet<usize>, /** Thrown melons in the air. */ melons: BTreeSet<u32> }
/// Camera wishes of the interface: free space for a panel at the right edge.
#[derive(Resource, Default)]
pub struct CameraWish { /** The camera goes after the fighters. Off unless the player asks for it: a moving picture spoils the aim of the light. */ pub follow: bool, pub right: f32, pub shake: f32, now: Option<View> }
#[derive(Resource)]
struct StandIn { mesh: Handle<Mesh>, mats: [Handle<CharMat>; 2] }

fn setup(mut commands: Commands, s: Res<Session>, mut roster: ResMut<Roster>, look: Res<Look>, mut images: ResMut<Assets<Image>>, mut meshes: ResMut<Assets<Mesh>>, mut mats: ResMut<Assets<CharMat>>) {
    let mut kinds: Vec<Kind> = s.game.players.iter().flat_map(|p| p.deck.bag.iter().copied()).collect();
    kinds.extend(crate::small_decks().into_iter().flat_map(|d| d.bag));
    kinds.sort(); kinds.dedup(); for k in kinds { roster.want(k.id()); }
    let mesh = meshes.add(Capsule3d::new(0.32, 0.55).mesh().build().translated_by(Vec3::Y * 0.6).with_generated_tangents().unwrap());
    let mats = [Srgba::rgb_u8(0x6F, 0xBF, 0x4A), Srgba::rgb_u8(0xC0, 0x84, 0x97)].map(|c| mats.add(look.plain(&mut images, c, 0.7, 0.0, 0.0)));
    commands.insert_resource(StandIn { mesh, mats });
}

/// Who a unit of the fight is: the fighter it stands for, or its place in the list for those who only joined tonight.
fn key_of(b: &sim::Battle, n: usize) -> (Side, u32) { let u = &b.units[n]; (u.side, u.who.unwrap_or(1 << 24 | n as u32)) }

/// Fighter ids are local to a match. Never reuse a corpse, projectile or queued
/// merge from the suspended single-player match for a new LAN board (or vice versa).
fn switch_board(epoch: Option<Res<crate::LabEpoch>>, mut last_epoch: Local<u64>, mut commands: Commands, s: Res<Session>, mut online: Local<bool>, mut waiting: Local<bool>,
    mut bodies: ResMut<Bodies>, mut look: ResMut<Look>, q: Query<&Body>,
    mut merges: ResMut<Merges>, mut flights: ResMut<Flights>, mut marks: ResMut<Marks>,
    mut acts: ResMut<Acts>, mut sparks: ResMut<Sparks>, mut arena: ResMut<scenery::Scenery>,
    mut crystals: Query<&mut Crystal>) {
    // Recovery replays no TowerHit FX. Refresh the persistent model directly
    // even if the missing ticks contained the last tower hit of the match.
    let resumed = std::mem::replace(&mut *waiting, s.game.mode.online && s.paused) && !s.paused;
    let key = epoch.as_ref().map_or(0, |x| x.0);
    let unchanged = std::mem::replace(&mut *last_epoch, key) == key;
    if *online == s.game.mode.online && unchanged {
        if resumed {
            for mut c in &mut crystals {
                let i = c.tower as usize;
                c.health = (s.game.players[c.side.i()].towers[i] as f32 / sim::board::TOWERS[i] as f32).clamp(0.0, 1.0);
                c.shock = 0.0;
            }
        }
        return;
    }
    *online = s.game.mode.online;
    for &entity in bodies.by_key.values() {
        if let Ok(body) = q.get(entity) {
            if let Some(slot) = &body.slot { look.give_back(slot.value); }
            commands.entity(entity).despawn();
        }
    }
    *bodies = default();
    *merges = default();
    *flights = default();
    *marks = default();
    *acts = default();
    *sparks = default();
    arena.broken = default();
    for mut crystal in &mut crystals {
        let n = crystal.tower as usize;
        crystal.shock = 0.0;
        crystal.health = (s.game.players[crystal.side.i()].towers[n] as f32 / sim::board::TOWERS[n] as f32).clamp(0.0, 1.0);
    }
}

/// One character per unit that should be visible now.
fn sync(mut commands: Commands, s: Res<Session>, merges: Res<Merges>, mut roster: ResMut<Roster>, mut look: ResMut<Look>, mut bodies: ResMut<Bodies>, stand: Res<StandIn>, mut q: Query<(&mut Body, Option<&mut Actor>, Option<&mut Playback>)>) {
    let mut want: BTreeMap<(Side, u32), (Kind, u8, Option<usize>, Vec2)> = BTreeMap::new(); let gone: BTreeSet<usize> = bodies.taken.clone();
    match s.battle() {
        Some(b) => for (n, u) in b.units.iter().enumerate() { if gone.contains(&n) { continue; } let home = u.who.and_then(|w| s.game.players[u.side.i()].units.iter().find(|f| f.id == w)).map_or(to_ground(u.pos), |f| cell_ground(f.cell, u.side)); want.insert(key_of(b, n), (u.kind, u.star, Some(n), home)); },
        None => { bodies.taken.clear(); for side in Side::BOTH { for f in s.visible(side) { want.insert((side, f.id), (f.kind, merges.star(side, f.id).unwrap_or(f.star), None, cell_ground(f.cell, side))); } } for (side, f) in merges.waiting() { want.insert((side, f.id), (f.kind, merges.star(side, f.id).unwrap_or(f.star), None, cell_ground(f.cell, side))); } }
    }
    bodies.by_key.retain(|k, e| { let keep = want.get(k).is_some_and(|(kind, ..)| q.get(*e).is_ok_and(|(body, ..)| body.kind == *kind)); if !keep { commands.entity(*e).despawn(); if let Ok((b, ..)) = q.get(*e) && let Some(t) = &b.slot { look.give_back(t.value); } } keep });
    for (key, (kind, star, unit, home)) in want {
        if let Some(e) = bodies.by_key.get(&key) {
            let Ok((mut b, a, p)) = q.get_mut(*e) else { continue };
            if b.star != star { if star > b.star { b.rise = Some(0.0); } else if let Some(mut a) = a { a.star = star; } b.star = star; }
            if b.unit != unit { b.unit = unit; if unit.is_none() { b.gone = None; b.freeze = 0.0; if let (Some(mut p), Some(k)) = (p, roster.kit(kind.id())) { p.play(k, "idle", 0.2); } } }
            if b.home != home { b.home = home; if unit.is_none() { b.squash = 1.0; } }
            continue;
        }
        let forward = if key.0 == Side::Plants { 1.0 } else { -1.0 }; let at = Transform::from_xyz(home.x, 0.0, home.y).with_rotation(Quat::from_rotation_y(forward * std::f32::consts::FRAC_PI_2));
        let mut slot = None;
        let e = if roster.kit(kind.id()).is_some() { let Some(e) = actor::spawn(&mut commands, &roster, &mut look, kind.id(), star, at) else { continue }; e }
            else if roster.error(kind.id()).is_some() { let Some(t) = look.take() else { continue }; slot = Some(t.clone()); commands.spawn((Mesh3d(stand.mesh.clone()), MeshMaterial3d(stand.mats[key.0.i()].clone()), t, at)).id() }
            else { roster.want(kind.id()); continue };
        commands.entity(e).insert(Body { side: key.0, id: key.1, kind, star, unit, right_next: false, head: Vec3::ZERO, ground: home, yaw: forward * std::f32::consts::FRAC_PI_2, freeze: 0.0, shove: Vec2::ZERO, shove_v: Vec2::ZERO, flash: 0.0, last_hit: -9.0, squash: 1.0, slot, gone: None, home, seen: false, back: false, sling: Sling::Wait, tug: 0.0, rise: None, called: None, last_stop: -9.0, lit: false, apart: Vec2::ZERO, room: 0.0, brace: None, busy: 0.0 });
        if unit.is_none() && matches!(kind, Kind::LanternBerry | Kind::StormIris | Kind::FistRadish | Kind::PrismLotus | Kind::ThornPod | Kind::MistBell | Kind::ChronoBloom | Kind::SnareVine | Kind::HiveTree | Kind::MirrorOrchid | Kind::VoidCap) && let Some(kit) = roster.kit(kind.id()) {
            let mut p = Playback::default();
            if p.play(kit, "deploy", 0.0) { commands.entity(e).insert(p); }
        }
        bodies.by_key.insert(key, e);
    }
}

/// Each actor keeps its own hand so simultaneous attackers never steal a turn.
fn attack_clip(kind: Kind, right_next: &mut bool) -> &'static str {
    if kind != Kind::FistRadish { return "attack"; }
    let clip = if *right_next { "attack_right" } else { "attack" };
    *right_next = !*right_next;
    clip
}

#[test]
fn radishes_take_independent_left_and_right_turns() {
    let (mut a, mut b) = (false, false);
    for _ in 0..3 {
        assert_eq!(attack_clip(Kind::FistRadish, &mut a), "attack");
        assert_eq!(attack_clip(Kind::FistRadish, &mut a), "attack_right");
    }
    assert_eq!(attack_clip(Kind::FistRadish, &mut b), "attack");
    assert_eq!(attack_clip(Kind::Nut, &mut a), "attack");
    assert_eq!(attack_clip(Kind::FistRadish, &mut b), "attack_right");
}

/// The sprite sheet has 512 slots shared with projectiles and light effects.
/// Thin only secondary chips and smoke; every strike still gets its flash,
/// impact motion and skills. No world positions or trajectories are changed.
struct Debris { divisor: usize, left: usize }
impl Debris {
    fn for_frame(living: usize, events: usize) -> Self {
        match (living, events) {
            (18.., _) | (_, 12..) => Self { divisor: 3, left: 96 },
            (12.., _) | (_, 6..) => Self { divisor: 2, left: 144 },
            _ => Self { divisor: 1, left: usize::MAX },
        }
    }
    fn spray(&mut self, count: usize) -> usize {
        let amount = count.div_ceil(self.divisor).min(self.left);
        self.left -= amount;
        amount
    }
}

#[test]
fn debris_leaves_room_for_twenty_simultaneous_strikes() {
    let mut small = Debris::for_frame(8, 2);
    assert_eq!((small.spray(26), small.spray(10)), (26, 10));
    let mut full = Debris::for_frame(20, 20);
    assert_eq!(full.spray(3), 1);
    let used: usize = (0..20).map(|_| full.spray(26) + full.spray(10)).sum();
    assert_eq!(used, 95);
    assert_eq!(full.spray(12), 0);
    assert!(Debris::for_frame(4, 20).spray(26) < 26);
}

/// Turns events into motion. Damage has already happened; this shows it.
#[allow(clippy::too_many_arguments)]
fn react(wardrobe: Res<stage::skins::Wardrobe>, mut inbox: MessageReader<Happened>, s: Res<Session>, time: Res<Time>, mut bodies: ResMut<Bodies>, mut q: Query<(&mut Body, Option<&Actor>, Option<&mut Playback>)>, mut crystals: Query<&mut Crystal>, mut sparks: ResMut<Sparks>, mut wish: ResMut<CameraWish>, places: Query<&GlobalTransform>, mut marks: ResMut<Marks>, mut arena: ResMut<scenery::Scenery>, mut flights: ResMut<Flights>, mut acts: ResMut<Acts>) {
    let now = time.elapsed_secs(); let entity = |b: &Bodies, n: u16| -> Option<Entity> { let x = s.game.battle.as_ref()?; (n as usize) .lt(&x.units.len()).then(|| b.by_key.get(&key_of(x, n as usize)).copied())? };
    let up = |p: sim::V2, y: f32| { let g = to_ground(p); Vec3::new(g.x, y, g.y) };
    let living = s.battle().map_or(0, |b| b.units.iter().filter(|u| u.up()).count());
    let mut debris = Debris::for_frame(living, inbox.len());
    for Happened(e) in inbox.read() {
        let MatchEvent::Fight(e) = *e else {
            match *e {
                MatchEvent::TowerHit { side, tower, to, from } => for mut c in &mut crystals { if c.side == side && c.tower == tower { c.shock = 1.0; let full = sim::board::TOWERS[tower as usize] as f32; c.health = (to.max(0) as f32 / full).clamp(0.0, 1.0); let col = if side == Side::Plants { LinearRgba::rgb(0.2, 1.0, 0.45) } else { LinearRgba::rgb(0.65, 0.3, 1.0) }; sparks.burst(c.middle(), Vec3::Y * 0.4, 14 + (from - to).max(0) as usize * 6, 1.0, Spark { speed: Vec3::Y * 3.0, fall: 6.0, life: 0.9, size: 0.10, color: col, ..default() }); wish.shake = wish.shake.max(0.5); } },
                MatchEvent::NightBegins { .. } => { bodies.taken.clear(); bodies.melons.clear(); flights.embers.clear(); flights.bombs.clear(); arena.broken = Default::default(); for mut c in &mut crystals { c.health = (s.game.players[c.side.i()].towers[c.tower as usize].max(0) as f32 / sim::board::TOWERS[c.tower as usize] as f32).min(1.0); } },
                _ => {}
            }
            continue;
        };
        match e {
            Event::AttackStart { unit, hit_in, .. } => if let Some((mut b, Some(a), Some(mut p))) = entity(&bodies, unit).and_then(|e| q.get_mut(e).ok()) {
                let clip = attack_clip(b.kind, &mut b.right_next);
                if !adapter::play(&mut p, a, clip, hit_in) && bodies.told.insert(b.kind) {
                    warn!("{} 缺少 {clip} 动作或命中标记", b.kind.id());
                }
            },
            Event::AttackCancel { unit } => if let Some((_, Some(a), Some(mut p))) = entity(&bodies, unit).and_then(|e| q.get_mut(e).ok()) {
                if matches!(p.clip(), "attack" | "attack_right") { p.play(&a.kit, "idle", 0.12); }
            },
            Event::ShotFired { shot, by, vel, .. } => if let Some((mut b, Some(a), _)) = entity(&bodies, by).and_then(|e| q.get_mut(e).ok()) {
                let place = |n: &str| a.sockets.get(n).and_then(|m| places.get(*m).ok()).map(|t| t.translation()); let one = place("muzzle").unwrap_or(b.head);
                let from: Vec<Vec3> = match b.star { _ if b.kind.talented() => vec![one], 5 => vec![place("muzzle_star5").unwrap_or(one)], 2 | 3 => vec![place("muzzle2").unwrap_or(one + Vec3::Y * 0.12), one], 4 => vec![place("muzzle3").unwrap_or(one + Vec3::Y * 0.14), place("muzzle2").unwrap_or(one - Vec3::Y * 0.12), one], _ => vec![one] };
                let g = to_ground(vel) - to_ground(sim::V2::default()); let d = Vec3::new(g.x, 0.0, g.y).normalize_or_zero(); let k = STAR_SIZE[b.star as usize - 1]; let gold = b.lit; let c = if gold { LinearRgba::rgb(1.0, 0.75, 0.25) } else { stuff(b.kind).0 * 1.4 };
                let c = wardrobe.fx(b.kind.id(), b.star).unwrap_or(c);
                for m in &from { sparks.burst(*m, d, debris.spray(5 + 2 * b.star as usize), 0.35, Spark { speed: Vec3::X * 2.4 * k, life: 0.20 + 0.03 * b.star as f32, size: 0.07 * k, color: c, ..default() }); sparks.add(Spark { at: *m, life: 0.10, size: 0.16 * k * k, color: c * 1.3, ..default() }); }
                // the shooter is thrown back a little, more with every star
                let kick = [0.5, 0.9, 1.4, 2.0, 3.6][b.star as usize - 1]; b.shove_v -= Vec2::new(d.x, d.z) * kick; if b.star == 5 { wish.shake = wish.shake.max(0.35); }
                flights.shots.insert(shot, Flight { by: by as usize, star: b.star, kind: b.kind, gold, from, age: 0.0, landed: 0 });
            },
            Event::Called { unit, target } => if let Some((mut b, ..)) = entity(&bodies, unit).and_then(|e| q.get_mut(e).ok()) { b.called = Some((target as usize, 1.0)); },
            // a light has just found an enemy: everyone who can reach him looks at him at once, not only those who change target
            Event::Marked { unit, on: true } => if let Some(x) = s.game.battle.as_ref() { for sight in x.sights(&s.rules, unit).into_iter().filter(|x| x.reach) { if let Some((mut b, ..)) = entity(&bodies, sight.unit).and_then(|e| q.get_mut(e).ok()) { b.called = Some((unit as usize, b.called.map_or(0.6, |c| c.1.max(0.6)))); } } },
            Event::AdapterHit { by, from, at, .. } => {
                if let Some(u) = s.battle().and_then(|b| b.units.get(by as usize)) {
                    adapter::follow_up(&s.rules, u.kind, to_ground(from), to_ground(at), &mut marks);
                }
            }
            // A periodic status tick is not a new melee hit. Do not shake the
            // camera, interrupt the attacker, or spend another spray of chips.
            Event::Hit { cause: Cause::Status, to, .. } => {
                if let Some((mut b, ..)) = entity(&bodies, to).and_then(|e| q.get_mut(e).ok()) {
                    b.flash = b.flash.max(0.085);
                }
            }
            Event::Hit { by, to, lost, armor, at, dir, back, cause } => {
                let d = { let [x, y] = dir.to_cells(); Vec2::new(x, y).normalize_or_zero() };
                let Some(v) = entity(&bodies, to) else { continue }; let part = s.game.battle.as_ref().map_or(0.0, |b| (lost + armor) as f32 / b.units[to as usize].max_hp.max(1) as f32);
                let hitter = entity(&bodies, by).and_then(|e| q.get(e).ok()).map(|x| (x.0.star, x.0.kind, x.0.lit)); let (star, kind, lit) = hitter.unwrap_or((1, Kind::Normal, false)); let big = matches!(cause, Cause::Lob | Cause::Ram | Cause::Skill | Cause::Ult);
                // skills look one star stronger than a plain blow
                let n = (star as usize - 1 + big as usize).min(4); let stop = HIT_STOP[n] / 30.0; let wide = HIT_WIDE[n] * CELL / 2.0;
                if let Ok((mut b, a, p)) = q.get_mut(v) {
                    b.flash = 0.14 + 0.05 * n as f32; if now - b.last_stop > 0.3 && stop > 0.0 { b.last_stop = now; b.freeze = b.freeze.max(stop); }
                    // speed that makes the spring swing out by the wanted distance
                    let want = HIT_PUSH[n] * CELL / 0.029; let has = b.shove_v.dot(d).max(0.0); b.shove_v += d * (want - has).max(0.0);
                    let free = b.busy <= 0.0 && b.brace.is_none() && s.game.battle.as_ref().is_none_or(|x| x.units[to as usize].wind == 0); if free && now - b.last_hit > 0.35 && b.gone.is_none() { b.last_hit = now; if let (Some(a), Some(mut p)) = (a, p) { p.play(&a.kit, "hit", 0.03); } }
                }
                if let Some((mut b, a, p)) = entity(&bodies, by).and_then(|e| q.get_mut(e).ok()) {
                    if matches!(cause, Cause::Melee | Cause::Ram) && now - b.last_stop > 0.3 && stop > 0.0 { b.last_stop = now; b.freeze = b.freeze.max(stop); }
                    if cause == Cause::Ult && b.sling == Sling::Fly && let (Some(a), Some(mut p)) = (a, p) && let Some(r) = a.kit.cues.parts.get(&("ultimate".into(), "ram".into())) { p.play_from(&a.kit, "ultimate", r.0 as f32, 1.0, 0.03); }
                }
                let (c, solid) = stuff(kind); let light = if armor > lost { LinearRgba::rgb(1.0, 0.75, 0.4) } else if back { LinearRgba::rgb(1.0, 0.45, 0.25) } else if lit { LinearRgba::rgb(1.0, 0.78, 0.3) } else { LinearRgba::rgb(1.0, 0.95, 0.75) };
                let c = wardrobe.fx(kind.id(), star).unwrap_or(c);
                let spot = up(at, 0.72); let way = Vec3::new(d.x, 0.35, d.y); let k = wide / 0.26;
                sparks.add(Spark { at: spot, life: 0.09 + 0.02 * n as f32, size: wide * 0.95, color: light * 1.2, ..default() });
                if hitter.is_some() { adapter::contact(&s.rules, kind, star, spot, &mut sparks, &mut debris); }
                sparks.burst(spot, way, debris.spray([5, 8, 12, 17, 26][n]), 0.6, Spark { speed: Vec3::X * (1.8 + 1.1 * k), fall: 7.0, life: 0.30 + 0.05 * n as f32, size: 0.045 + 0.02 * k, long: 1.8, color: light, ..default() });
                // few and heavy: they drop to the ground next to the one who was hit and lie there for a moment
                sparks.burst(spot, way, debris.spray([2, 3, 4, 6, 10][n]), 0.6, Spark { speed: Vec3::X * (1.2 + 0.25 * k), fall: 14.0, drag: 0.8, life: 0.60 + 0.04 * n as f32, size: 0.04 + 0.014 * k, color: c, solid, ..default() });
                if n >= 3 { marks.0.push((Mark::Ring(to_ground(at), wide, LinearRgba::new(light.red, light.green, light.blue, 0.8)), 0.28, 0.28)); }
                if n == 4 { marks.0.push((Mark::Crack(to_ground(at), wide, (now * 997.0) as u32), 1.0, 1.0)); }
                if matches!(cause, Cause::Skill | Cause::Ult) && let Some((h, a, _)) = entity(&bodies, by).and_then(|e| q.get(e).ok()) { acts.begin(Act { from: h.ground, to: to_ground(at), dir: d, head: h.head, muzzle: muzzle_of(h, a, &places), ..Act::new(h.kind, h.star, Moment::Strike, by) }); }
                wish.shake = wish.shake.max(HIT_SHAKE[n]).max(if part > 0.30 { 0.5 } else { 0.0 });
            }
            Event::Heal { by, to, .. } => if let Some((b, ..)) = entity(&bodies, to).and_then(|e| q.get(e).ok()) {
                let at = b.head - Vec3::Y * 0.6;
                if let Some(u) = s.battle().and_then(|x| x.units.get(by as usize)) && matches!(u.kind, Kind::Sunflower | Kind::MistBell) {
                    adapter::contact(&s.rules, u.kind, u.star, at, &mut sparks, &mut debris);
                }
                sparks.burst(at, Vec3::Y, 4, 0.5, Spark { speed: Vec3::Y * 0.9, fall: -0.6, life: 0.7, size: 0.06, color: LinearRgba::rgb(0.5, 1.0, 0.4), ..default() });
            },
            // the charger: breathes faster and faster, holds still, runs, crashes
            Event::ChargeBrace { unit, steps } => if let Some((mut b, a, p)) = entity(&bodies, unit).and_then(|e| q.get_mut(e).ok()) { let t = steps as f32 * STEP; b.brace = Some((t, t)); let to = Vec2::new(b.side.forward() as f32 * crate::HALF.x * CELL, b.ground.y); marks.0.push((Mark::Lane(b.ground, to, 0.5, LinearRgba::new(1.0, 0.35, 0.15, 0.5)), t, t)); if let (Some(a), Some(mut p)) = (a, p) { p.cycle(&a.kit, "cast", "windup", 1.0, 0.15); } },
            Event::ChargeStart { unit } => if let Some((mut b, a, p)) = entity(&bodies, unit).and_then(|e| q.get_mut(e).ok()) { b.brace = None; b.busy = 9.0; if let (Some(a), Some(mut p)) = (a, p) && !p.cycle(&a.kit, "cast", "dash", 1.0, 0.06) { p.play(&a.kit, "move", 0.06); p.speed = 2.6; } sparks.burst(Vec3::new(b.ground.x, 0.1, b.ground.y), Vec3::Y, 16, 0.9, Spark { speed: Vec3::Y * 2.2, fall: 7.0, life: 0.5, size: 0.10, color: LinearRgba::rgb(0.22, 0.17, 0.12), solid: true, ..default() }); },
            Event::ChargeEnd { unit, rammed } => if let Some((mut b, a, p)) = entity(&bodies, unit).and_then(|e| q.get_mut(e).ok()) { b.busy = 0.5; if let (Some(a), Some(mut p)) = (a, p) { let hit = a.kit.cues.hits.get("cast").and_then(|h| h.first()).copied(); let end = a.kit.cues.parts.get(&("cast".into(), "dash".into())).map(|d| d.1); match (rammed, hit, end) { (Some(_), Some(h), _) => { p.play_from(&a.kit, "cast", h.saturating_sub(1) as f32, 1.0, 0.03); } (None, _, Some(e)) => { p.play_from(&a.kit, "cast", e as f32, 1.0, 0.08); } _ => { p.play(&a.kit, "idle", 0.15); } } } if rammed.is_some() { wish.shake = 1.0; } },
            Event::CastStart { unit, hit_in, at: aim } => if let Some((mut b, a, p)) = entity(&bodies, unit).and_then(|e| q.get_mut(e).ok()) { b.busy = hit_in as f32 * STEP + 0.3; if let (Some(a), Some(mut p)) = (a, p) { adapter::play(&mut p, a, "cast", hit_in); } let t = to_ground(aim); if acts.begin(Act { from: b.ground, to: t, dir: (t - b.ground).normalize_or_zero(), head: b.head, muzzle: muzzle_of(&b, a, &places), wait: hit_in as f32 * STEP, ..Act::new(b.kind, b.star, Moment::Windup, unit) }) { continue; } let at = b.head - Vec3::Y * 0.4; sparks.burst(at, Vec3::Y, 12, 0.8, Spark { speed: Vec3::Y * 1.4, fall: -1.0, life: 0.5, size: 0.07, color: wardrobe.fx(b.kind.id(), b.star).unwrap_or(LinearRgba::rgb(1.0, 0.85, 0.4)), ..default() }); },
            Event::CastBroken { unit } => {
                acts.halt(unit);
                if let Some((mut b, a, p)) = entity(&bodies, unit).and_then(|e| q.get_mut(e).ok()) {
                    b.busy = 0.0;
                    if let (Some(a), Some(mut p)) = (a, p) && p.clip() == "cast" { p.play(&a.kit, "idle", 0.12); }
                }
            },
            Event::Cast { unit, from, at } => if let Some((b, a, _)) = entity(&bodies, unit).and_then(|e| q.get(e).ok()) {
                if b.kind.trio() || matches!(b.kind, Kind::LanternBerry | Kind::MothCatcher | Kind::StormIris | Kind::FistRadish | Kind::DrumZombie | Kind::SickleZombie) { continue; } // drawn at the actual seed or net
                let (f, t) = (to_ground(from), to_ground(at)); let d = (t - f).normalize_or_zero(); if acts.begin(Act { from: f, to: t, dir: d, head: b.head, muzzle: muzzle_of(b, a, &places), ..Act::new(b.kind, b.star, Moment::Cast, unit) }) { wish.shake = wish.shake.max(0.5); continue; } let gold = LinearRgba::new(1.0, 0.75, 0.3, 0.8); let cold = LinearRgba::new(0.4, 0.85, 1.0, 0.8);
                let m = match b.kind { Kind::Frost => Mark::Slice(f, d, 3.0 * CELL, 0.52, cold), Kind::Nut => Mark::Slice(f, d, 1.6 * CELL, 0.9, gold), Kind::Charger | Kind::Gargantuar => Mark::Lane(f, f + d * 3.0 * CELL, 0.8, gold), Kind::Sunflower => Mark::Ring(t, 0.7, LinearRgba::new(0.5, 1.0, 0.35, 0.8)), _ => Mark::Ring(if b.kind == Kind::Digger { t } else { f }, 1.1 * CELL, gold) }; marks.0.push((m, 0.45, 0.45)); wish.shake = wish.shake.max(0.5);
                let col = wardrobe.fx(b.kind.id(), b.star).unwrap_or(if b.kind == Kind::Frost { cold } else { gold }); sparks.burst(Vec3::new(f.x, 0.6, f.y), Vec3::new(d.x, 0.25, d.y), 26, 0.45, Spark { speed: Vec3::X * 6.0, fall: 3.0, life: 0.45, size: 0.10, long: 1.6, color: col, ..default() });
            },
            Event::Shielded { unit, .. } => if let Some((b, ..)) = entity(&bodies, unit).and_then(|e| q.get(e).ok()) { marks.0.push((Mark::Ring(b.ground, 0.6, LinearRgba::new(0.96, 0.9, 0.75, 0.7)), 0.5, 0.5)); },
            Event::UltStart { unit, .. } => if let Some((mut b, a, p)) = entity(&bodies, unit).and_then(|e| q.get_mut(e).ok()) { b.busy = 99.0; b.squash = 1.0; if let (Some(a), Some(mut p)) = (a, p) { p.play(&a.kit, "ultimate", 0.08); } if acts.begin(Act { from: b.ground, to: b.ground, dir: Vec2::X * if b.side == Side::Plants { 1.0 } else { -1.0 }, head: b.head, muzzle: muzzle_of(&b, a, &places), ..Act::new(b.kind, b.star, Moment::UltStart, unit) }) { wish.shake = 1.0; continue; } marks.0.push((Mark::Ring(b.ground, 1.8, LinearRgba::new(1.0, 0.85, 0.45, 0.9)), 0.8, 0.8)); let at = b.head; sparks.burst(at, Vec3::Y, 60, 1.2, Spark { speed: Vec3::Y * 4.0, fall: 2.0, life: 0.9, size: 0.12, color: wardrobe.fx(b.kind.id(), b.star).unwrap_or(LinearRgba::rgb(1.0, 0.85, 0.4)), ..default() }); wish.shake = 1.0; },
            Event::UltStroke { unit, from, dir } => { let f = to_ground(from); let d = { let [x, y] = dir.to_cells(); Vec2::new(x, y).normalize_or_zero() }; if let Some((b, a, p)) = entity(&bodies, unit).and_then(|e| q.get_mut(e).ok()) { if acts.begin(Act { from: f, to: f + d, dir: d, head: b.head, muzzle: muzzle_of(&b, a, &places), ..Act::new(b.kind, b.star, Moment::UltStroke, unit) }) { wish.shake = wish.shake.max(0.6); continue; } if b.kind == Kind::Charger { let left = s.game.battle.as_ref().and_then(|x| x.ult_of(b.side)).map_or(0.0, |x| x.fly_left as f32 / sim::CELL as f32 * CELL); for w in crate::fly_path(f, d, left).windows(2) { marks.0.push((Mark::Lane(w[0], w[1], 0.7, LinearRgba::new(1.0, 0.6, 0.3, 0.9)), 0.4, 0.4)); } let _ = (a, p); wish.shake = 0.8; } } sparks.burst(Vec3::new(f.x, 0.8, f.y), Vec3::new(d.x, 0.1, d.y), 5, 0.3, Spark { speed: Vec3::X * 5.0, life: 0.2, size: 0.09, color: LinearRgba::rgb(1.0, 0.9, 0.5), ..default() }); },
            Event::UltLast { unit, from, dir, hit_in } => if let Some((b, a, _)) = entity(&bodies, unit).and_then(|e| q.get(e).ok()) { let f = to_ground(from); let d = { let [x, y] = dir.to_cells(); Vec2::new(x, y).normalize_or_zero() }; acts.begin(Act { from: f, to: f + d, dir: d, head: b.head, muzzle: muzzle_of(b, a, &places), wait: hit_in as f32 * STEP, ..Act::new(b.kind, b.star, Moment::UltLast, unit) }); },
            Event::ShotBurst { by, at, dir, .. } => if let Some((b, a, _)) = entity(&bodies, by).and_then(|e| q.get(e).ok()) { let g = to_ground(at); let d = { let [x, y] = dir.to_cells(); Vec2::new(x, y).normalize_or_zero() }; acts.begin(Act { from: b.ground, to: g, dir: d, head: b.head, muzzle: muzzle_of(b, a, &places), ..Act::new(b.kind, b.star, Moment::Burst, by) }); wish.shake = wish.shake.max(0.5); },
            Event::UltEnd { unit, .. } => if let Some((mut b, a, p)) = entity(&bodies, unit).and_then(|e| q.get_mut(e).ok()) { b.busy = 0.8; if let (Some(a), Some(mut p)) = (a, p) { p.finish(&a.kit); } },
            Event::LineCrossed { at, .. } => arena.broken[(at.y / sim::CELL + 1).clamp(1, sim::board::ROWS as i32) as usize] = true,
            Event::Removed { unit } => { bodies.taken.insert(unit as usize); }
            Event::ArmorBroken { unit } => if let Some((b, ..)) = entity(&bodies, unit).and_then(|e| q.get(e).ok()) { sparks.burst(b.head - Vec3::Y * 0.4, Vec3::Y, 24, 1.0, Spark { speed: Vec3::Y * 3.5, fall: 9.0, life: 0.8, size: 0.09, color: LinearRgba::rgb(0.9, 0.55, 0.3), solid: true, ..default() }); },
            Event::Death { unit, .. } | Event::Fall { unit, .. } => if let Some((mut b, a, p)) = entity(&bodies, unit).and_then(|e| q.get_mut(e).ok()) { if matches!(e, Event::Death { .. }) { b.gone = Some(0.0); } if let (Some(a), Some(mut p)) = (a, p) { p.play(&a.kit, "death", 0.05); } },
            Event::Rise { unit, .. } => if let Some((mut b, a, p)) = entity(&bodies, unit).and_then(|e| q.get_mut(e).ok()) { b.gone = None; b.squash = 1.0; if let (Some(a), Some(mut p)) = (a, p) { p.play(&a.kit, "idle", 0.35); } },
            Event::Emerge { at, .. } | Event::Crash { at, .. } => sparks.burst(up(at, 0.1), Vec3::Y, debris.spray(26), 0.8, Spark { speed: Vec3::Y * 3.2, fall: 9.0, life: 0.6, size: 0.11, color: LinearRgba::rgb(0.20, 0.14, 0.09), solid: true, ..default() }),
            // the melon thrower and the coffin thrower draw their own shots, see fx/plants.rs and fx/zombies.rs
            Event::LobThrown { shot, by, from, .. } => {
                let Some(battle) = s.battle() else { continue };
                match battle.units[by as usize].kind {
                    Kind::MelonPult | Kind::Catapult => { bodies.melons.insert(shot); }
                    Kind::BlastEngineer => {
                        let u = &battle.units[by as usize];
                        let at = entity(&bodies, by).and_then(|e| q.get(e).ok()).map_or_else(|| up(from, 1.0), |(b, a, _)| muzzle_of(b, a, &places));
                        let color = wardrobe.fx(u.kind.id(), u.star).unwrap_or(LinearRgba::rgb(1.0, 0.28, 0.03));
                        flights.bombs.insert(shot, (at, color));
                    }
                    Kind::LanternBerry => {
                        let at = entity(&bodies, by).and_then(|e| q.get(e).ok())
                            .map_or_else(|| up(from, 1.2), |(b, a, _)| muzzle_of(b, a, &places));
                        flights.embers.insert(shot, at);
                        sparks.burst(at, Vec3::Y, 9, 1.0, Spark { speed: Vec3::Y * 1.8, size: 0.085, life: 0.23, color: LinearRgba::rgb(1.0, 0.72, 0.14), ..default() });
                    }
                    _ => {}
                }
            }
            Event::StormPulse { unit, from, at, radius, cause } => {
                let Some((b, a, _)) = entity(&bodies, unit).and_then(|e| q.get(e).ok()) else { continue };
                let origin = if s.battle().is_some_and(|x| x.units[unit as usize].pos == from) {
                    muzzle_of(b, a, &places)
                } else { up(from, 0.7) };
                storm_pulse(&mut sparks, &mut marks, b.kind, origin, up(at, 0.7), radius as f32 * CELL / sim::CELL as f32, cause);
            }
            Event::NetSweep { unit, at, radius } => {
                let center = to_ground(at);
                let r = radius as f32 / sim::CELL as f32 * CELL;
                let gold = LinearRgba::new(1.0, 0.76, 0.26, 0.85);
                marks.0.push((Mark::Ring(center, r, gold), 0.32, 0.32));
                if let Some((b, ..)) = entity(&bodies, unit).and_then(|e| q.get(e).ok()) && b.ground.distance_squared(center) > 0.01 {
                    marks.0.push((Mark::Lane(b.ground, center, 0.36, gold), 0.21, 0.21));
                }
                for n in 0..6 {
                    let ray = Vec2::from_angle(n as f32 * std::f32::consts::PI / 3.0) * r;
                    marks.0.push((Mark::Lane(center, center + ray, 0.08, gold), 0.28, 0.28));
                }
            }
            Event::EmberCaught { unit, shot, at, swept } => {
                flights.embers.remove(&shot);
                let rim = if swept { up(at, 0.85) } else { entity(&bodies, unit).and_then(|e| q.get(e).ok())
                    .and_then(|(_, a, _)| a?.sockets.get("netMouth"))
                    .and_then(|e| places.get(*e).ok()).map_or_else(|| up(at, 0.7), |t| t.translation()) };
                sparks.burst(rim, Vec3::Y, debris.spray(18), 1.6, Spark { speed: Vec3::Y * 2.2, life: 0.32, fall: 6.0, size: 0.1, long: 1.65, color: LinearRgba::rgb(1.0, 0.72, 0.11), ..default() });
            }
            Event::LobLanded { at, shot, radius } if flights.embers.remove(&shot).is_some() => {
                marks.0.push((Mark::Ring(to_ground(at), radius as f32 / sim::CELL as f32 * CELL, LinearRgba::new(1.0, 0.38, 0.04, 0.88)), 0.36, 0.36));
                sparks.burst(up(at, 0.18), Vec3::Y, debris.spray(22), 1.5, Spark { speed: Vec3::Y * 3.4, fall: 8.0, life: 0.46, size: 0.13, color: LinearRgba::rgb(1.0, 0.53, 0.06), ..default() });
            }
            Event::LobLanded { at, shot, .. } => if !bodies.melons.remove(&shot) { sparks.burst(up(at, 0.15), Vec3::Y, debris.spray(26), 0.9, Spark { speed: Vec3::Y * 3.6, fall: 8.0, life: 0.5, size: 0.12, color: flights.bombs.remove(&shot).map_or(LinearRgba::rgb(1.0, 0.6, 0.3), |b| b.1), ..default() }) },
            _ => {}
        }
    }
}

/// Keep original team colours and hit flashes visible under the leading status.
fn status_tint(def: &sim::tactics::StatusDef) -> [f32; 4] {
    let Ok(colour) = Srgba::hex(&def.color) else { return [0.0; 4] };
    let alpha = match def.id.as_str() {
        "freeze" | "stun" => 0.52,
        "root" | "taunt" | "silence" => 0.40,
        _ if def.positive() => 0.20,
        _ => 0.28,
    };
    let rgb = LinearRgba::from(colour);
    [rgb.red, rgb.green, rgb.blue, alpha]
}

#[test]
fn status_tint_reads_the_config_without_washing_out_the_team() {
    let t = sim::tactics::Config::factory();
    let mut cold = t.statuses.iter().find(|x| x.id == "freeze").unwrap().clone();
    cold.color = "#00FF00".into();
    assert_eq!(status_tint(&cold), [0.0, 1.0, 0.0, 0.52]);
    let boon = t.statuses.iter().find(|s| s.positive()).unwrap();
    assert!(status_tint(boon)[3] < status_tint(&cold)[3]);
}

/// Position, facing, walking, squash and light on every character, once per frame.
#[allow(clippy::too_many_arguments)]
fn follow(real: Res<Time<Real>>, mut pulse: Local<bonds::Pulses>, mut commands: Commands, mut session: ResMut<Session>, time: Res<Time>, mut look: ResMut<Look>, mut decals: ResMut<Decals>, mut marks: ResMut<Marks>, mut sparks: ResMut<Sparks>, mut q: Query<(Entity, &mut Body, &mut Transform, &mut Visibility, Option<&mut Actor>, Option<&mut Playback>)>) {
    let mut drawn = std::mem::take(&mut session.drawn); let s = &*session;
    pulse.advance(s, real.delta_secs());
    let dt = time.delta_secs(); let battle = s.battle(); drawn.clear(); drawn.resize(battle.map_or(0, |b| b.units.len()), Vec2::ZERO);
    for (m, left, len) in &mut marks.0 { *left -= dt; let k = (*left / *len).clamp(0.0, 1.0); let fade = |c: LinearRgba, k: f32| LinearRgba::new(c.red, c.green, c.blue, c.alpha * k); let t = decals.time; match *m { Mark::Ring(at, r, c) => { decals.light.ring(at, r * (1.15 - 0.55 * k * k), 0.08, fade(c, k)); decals.light.disc(at, r * (1.1 - 0.5 * k), fade(c, k * 0.18)); } Mark::Slice(at, d, r, half, c) => decals.light.sector(at, r * (1.05 - 0.45 * k * k), d, half, fade(c, k * 0.6)), Mark::Crack(at, r, seed) => { let (mut h, open) = (seed | 1, (1.0 - k).min(0.12) / 0.12); for arm in 0..7 { let mut p = at; let mut a = arm as f32 * 0.9; for bit in 0..3 { h = h.wrapping_mul(1_103_515_245).wrapping_add(12_345); a += ((h >> 16) % 100) as f32 / 100.0 * 0.9 - 0.45; let to = p + Vec2::from_angle(a) * r * 0.36 * open; decals.paint.line(p, to, 0.10 - 0.028 * bit as f32, 0.0, 0.0, LinearRgba::new(0.01, 0.008, 0.006, 0.9 * (k * 3.0).min(1.0)), 0.0); if bit == 0 { decals.light.line(p, to, 0.05, 0.0, 0.0, LinearRgba::new(1.0, 0.5, 0.15, 0.7 * (k * 2.0 - 1.0).max(0.0)), 0.0); } p = to; } } }
        Mark::Lane(a, b, w, c) if *len <= 1.0 => decals.light.streak(a, b, w * 0.8, fade(c, k * 0.55)), Mark::Lane(a, b, w, c) => decals.light.line(a, b, w * 0.5, if *len > 1.0 { 0.5 } else { 0.0 }, 2.5, fade(c, if *len > 1.0 { 0.25 + 0.6 * (1.0 - k) } else { k * 0.7 }), t) } }
    marks.0.retain(|m| m.1 > 0.0);
    // bodies that fight chest to chest are drawn a little apart, or nobody can be told from anybody; the rules do not move
    let spots: Vec<(Entity, Vec2, bool, f32)> = q.iter().filter(|x| x.1.gone.is_none()).map(|x| (x.0, x.1.ground, x.1.side == Side::Plants, STAR_SIZE[x.1.star as usize - 1])).collect();
    let whole: BTreeMap<usize, Vec2> = q.iter().filter_map(|x| Some((x.1.unit?, x.1.ground))).collect();
    for (e, mut b, mut t, mut v, a, mut p) in &mut q {
        let u = b.unit.and_then(|n| battle.and_then(|x| x.units.get(n))); let was = b.ground;
        b.ground = match (b.unit, u) { (Some(n), Some(_)) => s.rule_at(n), _ => { let k = 1.0 - (-dt * 14.0).exp(); b.ground.lerp(b.home, k) } }; if !b.seen { b.seen = true; b.ground = u.and(b.unit).map_or(b.home, |n| s.rule_at(n)); }
        // a spring for being knocked: only looks, the rules know nothing of it
        let f = -b.shove * 260.0 - b.shove_v * 22.0; b.shove_v += f * dt.min(0.033); let sv = b.shove_v; b.shove += sv * dt.min(0.033); b.shove = b.shove.clamp_length_max(0.35);
        let mut away = Vec2::ZERO; if b.gone.is_none() { let own = STAR_SIZE[b.star as usize - 1]; for (o, at, plant, wide) in &spots { if *o == e { continue; } let d = b.ground - *at; let l = d.length(); let room = 0.45 * (own + wide); if l < room { let dir = if l > 0.05 { Vec2::new(d.x * 0.7, d.y + if d.y.abs() < 0.1 { 0.35 * if e > *o { 1.0 } else { -1.0 } } else { 0.0 }).normalize_or_zero() } else if e > *o { Vec2::Y } else { Vec2::NEG_Y }; let share = if (b.side == Side::Plants) == *plant { 0.5 } else if *plant { 1.0 } else { 0.0 }; away += dir * (room - l) * share; } } }
        // a full column: every other row steps aside and whoever covers a friend behind gets smaller, so each face and its stars can be seen
        let near = |back: bool| spots.iter().any(|(o, at, plant, _)| { let d = b.ground - *at; *o != e && *plant == (b.side == Side::Plants) && d.x.abs() < 0.8 && (0.6..2.0).contains(&if back { d.y } else { -d.y }) }); let calm = b.gone.is_none() && shot_by(battle, b.unit).is_none(); let (behind, before) = (calm && near(true), calm && near(false));
        if (behind || before) && s.phase() != Phase::Plan { let row = (b.home.y / CELL).round() as i32; away.x += if row.rem_euclid(2) == 0 { CROWD_STEP } else { -CROWD_STEP }; }
        let k9 = 1.0 - (-dt * 8.0).exp(); let more = (behind as u8 as f32 - b.room) * k9; b.room += more; let part = (away.clamp_length_max(0.5) - b.apart) * k9; b.apart += part; b.busy = (b.busy - dt).max(0.0);
        if let Some(d) = b.unit.and_then(|n| drawn.get_mut(n)) { *d = b.apart; }
        // the fight is decided: whoever was in the middle of a skill or ultimate lets go of it
        if battle.is_some_and(|x| x.over) && b.busy > 0.4 { b.busy = 0.0; b.sling = Sling::Wait; if let (Some(a), Some(p)) = (a.as_ref(), p.as_mut()) { p.play(&a.kit, "idle", 0.25); } }
        b.freeze = (b.freeze - dt).max(0.0); b.flash = (b.flash - dt * 4.0).max(0.0); b.squash = (b.squash - dt * 4.0).max(0.0);
        let front = if b.side == Side::Plants { std::f32::consts::FRAC_PI_2 } else { -std::f32::consts::FRAC_PI_2 };
        // the slingshot: while it is pulled it looks where it will fly, in the air it looks where it flies
        let shot = b.unit.and_then(|n| battle.and_then(|x| x.ult_of(b.side)).filter(|x| x.by as usize == n && x.t > s.rules.ult_intro && b.kind == Kind::Charger));
        // called by the light: turn at once, not only with the next blow
        if let Some((_, t)) = &mut b.called { *t -= dt; if *t <= 0.0 { b.called = None; } } let calls = b.called.and_then(|c| whole.get(&c.0)).map(|at| *at - b.ground).filter(|d| d.length() > 0.1);
        let toward = calls.or_else(|| shot.and_then(|x| if x.fly_left > 0 { Some(Vec2::new(x.fly.x as f32, x.fly.y as f32)) } else if b.sling == Sling::Pull { x.trail.first().map(|p| to_ground(*p) - b.ground).filter(|d| d.length() > 0.2) } else { None }));
        let want = toward.map(|d| d.x.atan2(d.y)).unwrap_or_else(|| u.map_or(front, |u| (u.face.x as f32).atan2(u.face.y as f32))); let turn = |from: f32, to: f32| (to - from + std::f32::consts::PI).rem_euclid(std::f32::consts::TAU) - std::f32::consts::PI;
        // Faces are modelled turned towards the camera for the usual direction. Looking the other way the body is mirrored, not turned,
        // so the face stays in view; a small dead zone keeps it from flipping to and fro.
        let ahead = want.sin() * front.signum(); if ahead < -0.25 { b.back = true; } else if ahead > 0.05 { b.back = false; } let home = if b.back { -front } else { front };
        // plants keep their roots and turn only the upper part
        let (body, aim) = if b.side == Side::Plants { (home, turn(home, want).clamp(-1.35, 1.35)) } else { (want, 0.0) };
        let k = 1.0 - (-dt * 12.0).exp(); b.yaw += turn(b.yaw, body) * k;
        let speed = if dt > 0.0 && u.is_some() { (b.ground - was).length() / dt } else { 0.0 }; let hidden = u.is_some_and(|u| u.life == Life::Under) && battle.is_some_and(|x| !x.over);
        let mut size = 1.0;
        // a new star: draw in, burst into the new shape, settle. The parts change at the smallest moment.
        if let Some(r) = &mut b.rise { let was = *r; *r += dt; let r = *r; size = if r < 0.16 { 1.0 - 0.26 * (r / 0.16) } else { let x = (r - 0.16) / 0.54; 1.0 + 0.34 * (-4.5 * x).exp() * (x * 11.0 + 1.0).cos() * if x < 0.05 { x / 0.05 } else { 1.0 } };
            if was < 0.16 && r >= 0.16 { let c = if b.side == Side::Plants { LinearRgba::rgb(0.55, 1.0, 0.25) } else { LinearRgba::rgb(0.75, 0.45, 1.0) }; let k = STAR_SIZE[b.star as usize - 1]; let mid = Vec3::new(b.ground.x, 0.7 * k, b.ground.y);
                b.flash = 0.9; marks.0.push((Mark::Ring(b.ground, 1.25 * k, LinearRgba::new(1.0, 0.82, 0.4, 1.0)), 0.55, 0.55)); sparks.add(Spark { at: mid, life: 0.22, size: 1.3 * k, color: LinearRgba::rgb(1.0, 0.85, 0.5), ..default() });
                sparks.burst(mid, Vec3::Y * 0.6, 22 + 8 * b.star as usize, 1.1, Spark { speed: Vec3::Y * 3.4 * k, fall: 5.0, life: 0.7, size: 0.075 * k, color: c, solid: true, ..default() }); sparks.burst(mid, Vec3::Y, 20, 1.0, Spark { speed: Vec3::Y * 4.2 * k, fall: 3.0, life: 0.55, size: 0.07, long: 2.2, color: LinearRgba::rgb(1.0, 0.8, 0.35), ..default() }); }
            if r > 0.70 { b.rise = None; } }
        let show = if b.rise.is_some_and(|r| r < 0.16) { b.star.max(2) - 1 } else { b.star }; b.lit = u.is_some_and(|u| u.lit);
        if let Some(g) = &mut b.gone { *g += dt; let len = a.as_ref().and_then(|a| a.kit.clips.get("death")).map_or(0.6, |c| c.frames / 30.0); size = 1.0 - ((*g - len + 0.15) / 0.25).clamp(0.0, 1.0); }
        let sq = (b.squash * std::f32::consts::PI * 2.0).sin() * 0.13 * b.squash; let own = if a.is_some() { 1.0 } else { STAR_SIZE[b.star as usize - 1] }; let tight = 1.0 + (CROWD_SIZE[b.star as usize - 1] - 1.0) * b.room;
        t.translation = Vec3::new(b.ground.x + b.shove.x + b.apart.x, 0.0, b.ground.y + b.shove.y + b.apart.y); t.rotation = Quat::from_rotation_y(b.yaw); t.scale = Vec3::new(1.0 + sq * 0.5, 1.0 - sq, 1.0 + sq * 0.5) * size.max(0.001) * own * tight;
        let vis = if hidden || size <= 0.0 { Visibility::Hidden } else { Visibility::Inherited }; if *v != vis { *v = vis; }
        let slot = b.slot.as_ref().map(|x| x.value).or(a.as_ref().map(|a| a.slot.value)); let high = a.as_ref().map_or(1.2, |a| a.kit.heights[a.star as usize - 1]) * STAR_SIZE[b.star as usize - 1] * tight;
        b.head = t.translation + Vec3::Y * (high + 0.12);
        if let Some(i) = slot {
            let l = &mut look.units[i as usize];
            l.flash = b.flash;
            l.gray = if s.phase() == Phase::Plan && b.side != s.me { 0.35 } else { 0.0 };
            l.tint = if let Some(u) = u {
                let statuses = u.status_icons();
                if !statuses.is_empty() && u.up() && !hidden && s.phase() == Phase::Fight {
                    let at = motes::Anchor { foot: t.translation, height: high, time: decals.time,
                        seed: b.unit.unwrap_or(0), stride: (b.ground - was) / dt.max(0.001) };
                    let budget = if spots.len() > 24 { 2 } else if spots.len() > 12 { 3 } else { 5 };
                    at.status(&mut sparks, &statuses, &s.rules.tactics.statuses, budget);
                }
                let first = statuses.first().and_then(|&id| s.rules.tactics.statuses.get(id));
                if u.stun > 0 && first.is_none_or(|d| !matches!(d.id.as_str(), "freeze" | "stun")) { [1.0, 0.85, 0.4, 0.6] }
                else if let Some(def) = first { status_tint(def) }
                else if u.slow_t > 0 { [0.45, 0.85, 1.0, 0.35] }
                else { [0.0; 4] }
            } else { [0.0; 4] };
            if let Some(light) = pulse.light(b.side, b.id) {
                light.paint(l);
                decals.light.ring(t.translation.xz(), CELL * 0.45, 0.055, light.color.with_alpha(0.72 * light.strength));
            }
        }
        if let (Some(mut a), Some(mut p)) = (a, p) {
            if a.star != show { a.star = show; }
            if a.mirror != b.back { a.mirror = b.back; a.aim = 0.0; b.yaw = body; b.squash = b.squash.max(0.5); } a.aim += (aim - a.aim) * k; p.paused = adapter::paused(&p, &a, u, b.freeze > 0.0);
            // Finish the winner’s whole victory clip, even after a cast, hit-stop or sling.
            if s.phase() == Phase::Settle && b.gone.is_none() && u.is_some_and(|u| u.up())
                && battle.and_then(|x| x.winner) == Some(b.side)
                && let Some(clip) = a.kit.clips.get("victory")
            {
                b.brace = None; b.sling = Sling::Wait; b.busy = 0.0; b.freeze = 0.0;
                p.celebrate(motes::victory_frame(clip.frames, s.game.left, s.rules.settle, s.blend));
            } else {
                if let Some(x) = shot && a.kit.cues.parts.contains_key(&("ultimate".into(), "pull".into())) {
                    let part = |n: &str| a.kit.cues.parts.get(&("ultimate".into(), n.into())).map_or((0.0, 0.0), |p| (p.0 as f32, p.1 as f32)); let hit = a.kit.cues.hits.get("ultimate").and_then(|h| h.first()).map_or(0.0, |h| *h as f32);
                    let held = x.was_down; p.paused = b.freeze > 0.0 && b.sling != Sling::Pull;
                    if x.fly_left > 0 {
                        if b.sling != Sling::Fly { b.sling = Sling::Fly; p.play_from(&a.kit, "ultimate", part("pull").1 + 1.0, 1.0, 2.0 / 30.0); } else if p.frame() >= part("dash").0 && !(part("ram").1 > 0.0 && (part("ram").0..part("ram").1).contains(&p.frame())) { p.cycle(&a.kit, "ultimate", "dash", 1.0, 0.0); }
                        if sparks.chance() < 0.8 { let c = LinearRgba::rgb(1.0, 0.6, 0.25); sparks.add(Spark { at: Vec3::new(b.ground.x, 0.5, b.ground.y), life: 0.35, size: 0.22, drag: 5.0, color: c, ..default() }); }
                    } else if held && x.tries > 0 {
                        b.tug = if b.sling != Sling::Pull { 0.0 } else { (b.tug + dt * 1.6).min(1.0) }; b.sling = Sling::Pull; let k = b.tug; p.pull(&a.kit, "ultimate", "pull", k);
                    } else if b.sling == Sling::Fly { b.sling = Sling::Land; b.tug = 0.0; p.play_from(&a.kit, "ultimate", (hit - 1.0).max(0.0), 1.0, 0.04); }
                    else if b.sling == Sling::Pull || (b.sling == Sling::Land && p.frame() >= part("loop").1) { b.sling = Sling::Wait; b.tug = 0.0; p.cycle(&a.kit, "ultimate", "hold", 1.0, 0.1); }
                } else if b.sling != Sling::Wait { b.sling = Sling::Wait; }
                if let Some((left, len)) = &mut b.brace { *left -= dt; let k = 1.0 - *left / *len; if *left <= 0.3 && let Some((f, _)) = a.kit.cues.parts.get(&("cast".into(), "brace".into())).copied() { if *left + dt > 0.3 { p.play_from(&a.kit, "cast", f as f32, 1.0, 0.04); } } else { let long = a.kit.cues.parts.get(&("cast".into(), "windup".into())).is_some_and(|w| w.1 - w.0 > 40); p.cycle(&a.kit, "cast", "windup", if long { 1.0 } else { 1.0 + 0.6 * k }, 0.1); } if *left <= -0.5 || u.is_none_or(|u| u.life != Life::Up) { b.brace = None; } }
                if b.gone.is_none() && b.busy <= 0.0 && b.brace.is_none() && u.is_none_or(|u| u.life == Life::Up) {
                    let going = speed > 0.25 && u.is_some_and(|u| u.push_t == 0); let clip = p.clip().to_string();
                    if going && (matches!(clip.as_str(), "idle" | "victory") || p.done) { p.play(&a.kit, "move", 0.12); }
                    if !going && (clip == "move" || p.done) { p.play(&a.kit, "idle", 0.15); }
                    // the move clip is made for about one cell per second
                    if going && p.clip() == "move" { p.speed = (speed / CELL).clamp(0.5, 2.6); }
                }
            }
        }
        if !hidden && size > 0.3 {
            let c = if b.side == Side::Plants { LinearRgba::new(0.16, 0.52, 0.07, 0.5) } else { LinearRgba::new(0.45, 0.36, 0.68, 0.5) }; let r = 0.42 * STAR_SIZE[b.star as usize - 1]; let at = b.ground + b.shove + b.apart;
            if u.is_some_and(|u| u.slow_t > 0) && battle.is_some_and(|x| !x.over) { decals.light.disc(at, r * 1.05, LinearRgba::new(0.25, 0.65, 0.9, 0.22)); decals.light.ring(at, r * 1.05, 0.05, LinearRgba::new(0.5, 0.9, 1.0, 0.7)); }
            decals.paint.spot(at, r * 1.25, LinearRgba::new(0.0, 0.0, 0.0, 0.55 * size)); decals.paint.ring(at, r, 0.035, c); if b.star >= 2 { decals.paint.ring(at, r * 1.16, 0.022, c); }
        }
        let t9 = decals.time;
        // The same ring remains visible from the first frame to the last.
        if b.lit && !hidden && b.gone.is_none() && s.phase() == Phase::Fight {
            let k = STAR_SIZE[b.star as usize - 1];
            let flooded = battle.is_some_and(|battle| u.is_some_and(|u| battle.flared(b.side, u.pos)));
            let color = if b.side == Side::Plants { LinearRgba::rgb(1.0, 0.84, 0.32) } else { LinearRgba::rgb(0.75, 0.49, 1.0) };
            let width = if flooded { 0.083 } else { 0.036 };
            decals.light.ring(t.translation.xz(), 0.50 * k, width, color.with_alpha(0.75));
            for i in 0..if flooded { 2 } else { 1 } {
                let a = t9 * 6.2 + i as f32 * std::f32::consts::PI;
                let up = (t9 * 1.35 + i as f32 * 0.5).fract();
                let offset = Vec3::new(a.cos() * 0.52, 0.1 + up, a.sin() * 0.52) * k;
                sparks.ambient(Spark { at: t.translation + offset, speed: Vec3::new(-a.sin(), 0.22, a.cos()),
                    size: 0.09 * k, long: 3.1, color: color.with_alpha(1.0 - up * 0.5), ..default() });
            }
        }
        let _ = (e, &mut commands);
    }
    session.drawn = drawn;
}

/// The ultimate this unit is in the middle of, if any: then it keeps its full size and place.
fn shot_by(battle: Option<&sim::Battle>, unit: Option<usize>) -> Option<usize> { unit.filter(|n| battle.is_some_and(|b| b.units.get(*n).is_some_and(|u| u.in_ult))) }

/// Colour of the lights of a side: at rest, all on an enemy, all on a friend.
fn beam_color(side: Side, on: Option<bool>) -> LinearRgba {
    match (side, on) { (Side::Plants, None) => Srgba::rgb_u8(0xFF, 0xF3, 0xC9).into(), (Side::Zombies, None) => Srgba::rgb_u8(0xD9, 0xC8, 0xFF).into(), (Side::Plants, Some(false)) => LinearRgba::rgb(1.0, 0.52, 0.14), (Side::Zombies, Some(false)) => LinearRgba::rgb(1.0, 0.22, 0.26), (Side::Plants, Some(true)) => LinearRgba::rgb(0.45, 1.0, 0.25), (Side::Zombies, Some(true)) => LinearRgba::rgb(0.62, 0.32, 1.0) }
}
/// What the side lights looked like a moment ago: strength of each, how far each side is towards its locked colour and which, the last closing.
#[derive(Default)]
struct Lamps { strength: [f32; 4], warm: [f32; 2], friend: [bool; 2], shut: [bool; 2], click: [Option<(f32, usize)>; 2] }
const CLICK: f32 = 0.35;

/// The lights of both sides. They only show what the rules say: wandering, flying to the one the main light holds, resting on him.
fn beams(s: &Session, b: &sim::Battle, dt: f32, on: f32, look: &mut Look, m: &mut Lamps, sparks: &mut Sparks, decals: &mut Decals, wish: &mut CameraWish) {
    for side in Side::BOTH {
        let i = side.i(); let unit = b.units.get(b.held[i] as usize).map(|_| b.held[i] as usize); let locked = unit.is_some() && b.locked[i] >= s.rules.lock_steps;
        if locked && let Some(n) = unit { m.friend[i] = b.units[n].side == side; }
        m.warm[i] += (locked as u8 as f32 - m.warm[i]) * (1.0 - (-dt * 5.0).exp()); let rest = beam_color(side, None); let hot = beam_color(side, Some(m.friend[i])); let c = rest * (1.0 - m.warm[i]) + hot * m.warm[i];
        look.towers[i].color = c; let mut there = 0; let mut alive = 0;
        for (t, beam) in b.beams[i].iter().enumerate() {
            let n = i * 2 + t; let back = 1.0 - beam.out as f32 / s.rules.beam_out.max(1) as f32;
            // out for a while: it comes back slowly, so that the return can be seen coming
            let want = match beam.state { BeamState::Off if beam.out > 0 => ROAM * 0.8 * back.clamp(0.0, 1.0).powi(2), BeamState::Off => 0.0, BeamState::Roam => ROAM, BeamState::Fly => 0.9, BeamState::Lock => 1.0 };
            alive += (beam.state != BeamState::Off) as u8; there += (beam.state == BeamState::Lock) as u8;
            m.strength[n] += (want - m.strength[n]) * (1.0 - (-dt * 6.0).exp()); let at = s.beam_at(side, t); let r = beam.radius as f32 / sim::CELL as f32 * CELL; let k = m.strength[n] * on;
            look.lamps[n] = stage::look::Tower { at, radius: r, strength: k, color: c };
            if k > 0.02 { decals.light.ring(at, r, 0.05, c.with_alpha(0.5 * k)); }
            // on its way it draws a tail over the ground towards where it is going
            if beam.state == BeamState::Fly && let Some(u) = unit { let to = s.unit_at(u); if at.distance(to) > 0.3 { decals.light.streak(to, at, 0.22, c.with_alpha(0.55 * k)); } }
        }
        // the last one snaps in: a flash, a ring that closes, a small jolt
        let shut = locked && alive > 0 && there == alive;
        if shut && !m.shut[i] && let Some(n) = unit { m.click[i] = Some((0.0, n)); let g = s.unit_at(n); for a in 0..14 { let d = Vec2::from_angle(a as f32 / 14.0 * std::f32::consts::TAU); let o = Vec3::new(d.x, 0.0, d.y); sparks.add(Spark { at: Vec3::new(g.x, 0.25, g.y) + o * 0.7, speed: o * 4.5, drag: 6.0, life: 0.3, size: 0.09, long: 3.0, color: c * 1.3, ..default() }); } wish.shake = wish.shake.max(if side == s.me { 0.45 } else { 0.25 }); }
        m.shut[i] = shut;
        if let Some((age, n)) = &mut m.click[i] {
            *age += dt; let (k, n) = (*age / CLICK, *n); if k >= 1.0 || n >= b.units.len() { m.click[i] = None; continue; }
            let g = s.unit_at(n); let left = (1.0 - k).powi(2); let close = (k * 3.0).min(1.0);
            decals.light.ring(g, 2.2 - 1.35 * close, 0.12, (c + LinearRgba::rgb(0.3, 0.3, 0.3)).with_alpha(left)); decals.light.spot(g, 1.7, c.with_alpha(left));
            sparks.now.push(Spark { at: Vec3::new(g.x, 0.8, g.y), size: 1.5, color: (c + LinearRgba::rgb(0.25, 0.25, 0.25)) * left, ..default() });
        }
    }
}

/// A pulse is drawn only for a resolved combat event; arcs never select targets.
fn storm_pulse(sparks: &mut Sparks, marks: &mut Marks, kind: Kind, origin: Vec3, end: Vec3, radius: f32, cause: Cause) {
    let color = match kind {
        Kind::PrismLotus => LinearRgba::rgb(0.23, 0.94, 1.0),
        Kind::ThornPod => LinearRgba::rgb(0.93, 0.69, 0.14),
        Kind::MistBell => LinearRgba::rgb(0.40, 1.0, 0.68),
        Kind::LanternGuard => LinearRgba::rgb(0.56, 0.96, 0.21),
        Kind::FrostSmith => LinearRgba::rgb(0.40, 0.68, 1.0),
        Kind::BellRunner => LinearRgba::rgb(1.0, 0.47, 0.04),
        Kind::StormIris => LinearRgba::rgb(0.49, 0.71, 1.0),
        Kind::FistRadish => LinearRgba::rgb(1.0, 0.28, 0.08),
        Kind::DrumZombie => LinearRgba::rgb(1.0, 0.63, 0.12),
        _ => LinearRgba::rgb(0.17, 0.95, 0.83),
    };
    let big = cause == Cause::Ult;
    let size = if big { 0.12 } else { 0.077 };
    let at = Vec2::new(end.x, end.z);
    let way = end - origin;
    let dash = |p, v, size| Spark { at: p, speed: v, life: 0.14, long: 2.2, size, color, ..default() };
    match kind {
        Kind::PrismLotus => {
            let count = (way.length() * 12.0).clamp(8.0, 116.0) as usize;
            let normal = way.cross(Vec3::Y).normalize_or_zero();
            for j in 0..=count {
                let p = origin.lerp(end, j as f32 / count as f32);
                sparks.add(dash(p, Vec3::ZERO, size));
                if j % 2 == 0 {
                    let offset = normal * (j as f32 * 0.3).sin() * size * 1.2;
                    sparks.add(Spark { color: LinearRgba::rgb(0.80, 0.44, 1.0), ..dash(p + offset, offset, size * 0.75) });
                }
            }
        }
        Kind::ThornPod | Kind::FrostSmith => {
            let r = radius.max(0.48);
            for j in 0..10 {
                let v = Vec2::from_angle(j as f32 * std::f32::consts::TAU / 10.0);
                let outward = Vec3::new(v.x, 0.0, v.y);
                let p = Vec3::new(at.x, 0.09, at.y) + outward * (0.55 * r);
                sparks.add(Spark { at: p, speed: Vec3::Y * 3.0 + outward * 1.5, fall: 10.0, life: 0.27, long: 3.0, size, color, ..default() });
            }
            if kind == Kind::FrostSmith { marks.0.push((Mark::Crack(at, r, 53), 0.36, 0.36)); }
        }
        Kind::MistBell | Kind::LanternGuard => {
            for j in 0..18 {
                let v = Vec2::from_angle(j as f32 * 2.4);
                let p = at + v * (radius.max(0.4) * ((j + 1) as f32 / 19.0).sqrt());
                sparks.add(Spark { at: Vec3::new(p.x, 0.1, p.y), speed: Vec3::Y * (1.25 + j as f32 * 0.06), life: 0.42, size, color, ..default() });
            }
        }
        Kind::BellRunner => {
            marks.0.push((Mark::Ring(at, radius.max(0.40) * 0.62, color), 0.19, 0.19));
        }
        Kind::StormIris => {
            let count = ((way.length() * 9.0) as usize).clamp(7, 80);
            for j in 0..=count {
                let t = j as f32 / count as f32;
                let zig = (t * 3.141593).sin() * (t * 29.0).sin() * 0.18;
                sparks.add(dash(origin.lerp(end, t) + Vec3::new(0.0, zig, zig * 0.5), way.normalize_or_zero() * 0.2, size));
            }
        }
        Kind::SickleZombie => {
            let axis = Vec2::new(way.x, way.z).normalize_or(Vec2::NEG_X);
            let center = if big { at } else { at - axis * radius };
            let angle = axis.y.atan2(axis.x);
            for j in 0..26 {
                let v = Vec2::from_angle(angle + (j as f32 / 25.0 - 0.5) * if cause == Cause::Melee { 2.95 } else { std::f32::consts::TAU });
                let point = center + v * (radius * 0.9);
                sparks.add(dash(Vec3::new(point.x, 0.55, point.y), Vec3::new(-v.y, 0.0, v.x), size));
            }
        }
        Kind::FistRadish => {
            if big { marks.0.push((Mark::Crack(at, radius, 37), 0.29, 0.29)); }
            sparks.burst(origin, way.normalize_or_zero(), 7, 0.45, Spark { speed: Vec3::Y * 2.8, life: 0.2, size, color, ..default() });
        }
        _ => {}
    }
    if radius > 0.0 && (kind.trio() || kind == Kind::DrumZombie || big) {
        marks.0.push((Mark::Ring(at, radius, color), 0.26, 0.26));
    }
    sparks.burst(end, Vec3::Y, if big { 12 } else { 6 }, 1.4, Spark { speed: Vec3::Y * 2.4, life: 0.24, fall: 6.0, size, color, ..default() });
}

/// The simulation decides who catches each seed. Only the last part of its arc
/// bends toward the animated rim, never the other way round.
fn ember_arc(sparks: &mut Sparks, decals: &mut Decals, start: Vec3, to: Vec2, net: Option<Vec3>, k: f32, radius: f32, heavy: bool) {
    let amber = LinearRgba::rgb(1.0, 0.38, 0.04);
    let size = if heavy { 0.22 } else { 0.145 };
    let end = Vec3::new(to.x, 0.15, to.y);
    let arc = |t: f32| {
        let p = start.lerp(end, t) + Vec3::Y * (6.4 * t * (1.0 - t));
        let w = ((t - 0.76) / 0.24).clamp(0.0, 1.0);
        net.map_or(p, |rim| p.lerp(rim, w * w * (3.0 - 2.0 * w)))
    };
    for n in 1..=7 {
        let tail = k - n as f32 * 0.019;
        if tail < 0.0 { break; }
        sparks.now.push(Spark { at: arc(tail), size: size * (1.1 - n as f32 * 0.12), color: amber, ..default() });
    }
    let at = arc(k);
    sparks.now.push(Spark { at, size: size * 2.3, color: LinearRgba::new(1.0, 0.25, 0.02, 0.32), ..default() });
    sparks.now.push(Spark { at, size, ball: true, color: LinearRgba::rgb(1.0, 0.86, 0.24), ..default() });
    decals.light.ring(to, radius, 0.045, LinearRgba::new(1.0, 0.5, 0.08, 0.6));
}
fn air(wardrobe: Res<stage::skins::Wardrobe>, bodies: Res<Bodies>, actors: Query<&Actor>, places: Query<&GlobalTransform>, mut after: Local<f32>, s: Res<Session>, mut sparks: ResMut<Sparks>, mut decals: ResMut<Decals>, mut look: ResMut<Look>, mut held: Local<f32>, time: Res<Time>, mut flights: ResMut<Flights>, mut lamps: Local<Lamps>, mut wish: ResMut<CameraWish>) {
    let on = s.battle().is_some() && s.phase() == Phase::Fight; *held = (*held + time.delta_secs() * if on { 3.0 } else { -3.0 }).clamp(0.0, 1.0);
    let Some(b) = s.battle() else { look.towers[0].strength = 0.0; look.towers[1].strength = 0.0; for l in &mut look.lamps { (l.strength, l.radius) = (0.0, 0.01); } *lamps = Lamps::default(); return }; let back = 1.0 - s.blend;
    // the rules stand still once the fight is decided; what is in the air flies on out of the picture
    let dt = time.delta_secs(); *after = if b.over { *after + dt } else { 0.0 }; if s.phase() == Phase::Over { *after = 1.0; } if *after > 0.25 { flights.shots.clear(); }
    if on { adapter::windups(b, &s.rules, &bodies, &actors, &places, &mut sparks); }
    flights.shots.retain(|id, _| b.shots.iter().any(|x| x.id == *id));
    for x in b.shots.iter().filter(|x| x.wait == 0 && *after <= 0.25) {
        let v = to_ground(x.vel) - to_ground(sim::V2::default()); let p = to_ground(x.pos) + if b.over { v * *after / STEP } else { -v * back }; let dir = Vec3::new(v.x, 0.0, v.y).normalize_or_zero(); let fast = v.length() / STEP; let u = &b.units[x.by as usize];
        let f = flights.shots.entry(x.id).or_insert_with(|| Flight { by: x.by as usize, star: u.star, kind: u.kind, gold: u.lit, from: vec![], age: 1.0, landed: 0 }); f.age += dt; let _ = f.by;
        let start = Vec3::new(p.x, 0.72, p.y) - dir * fast * f.age;
        // it leaves the gun and swings onto its line
        let own = start + dir * fast * f.age + f.from.last().map_or(Vec3::ZERO, |m| *m - start) * (1.0 - (f.age / 0.28).min(1.0)).powi(2);
        let tint = wardrobe.fx(f.kind.id(), f.star);
        if stage::quads::skill_paint(tint, &mut sparks, &mut decals, |sparks, decals| {
            adapter::trail(&s.rules, u.kind, f.star, own, dir, sparks);
            fx::shot(&fx::Fly { kind: f.kind, star: f.star, shot: x, at: own, dir, age: f.age, gold: f.gold }, sparks, decals)
        }) { continue; }
        let c = if f.gold { LinearRgba::rgb(1.0, 0.66, 0.12) } else { match f.kind {
            Kind::Frost => LinearRgba::rgb(0.45, 0.85, 1.0),
            _ => LinearRgba::rgb(0.42, 0.86, 0.10),
        } };
        let c = tint.unwrap_or(c);
        let big = if f.gold { 1.3 } else { 1.0 } * if f.star >= 3 { 1.4 } else { 1.0 }; let r = if f.star == 5 { 0.36 } else { 0.115 * big }; let tail = f.star >= 3 || f.gold; let balls = leads(if f.kind.talented() { 1 } else { f.star });
        for (n, lead) in balls.iter().enumerate() {
            let t = f.age + lead; let off = f.from.get(n).map_or(Vec3::ZERO, |m| *m - (start - Vec3::ZERO)) * (1.0 - (t / 0.28).min(1.0)).powi(2); let last = n + 1 == balls.len(); if f.landed >> n & 1 == 1 { continue; }
            // side by side in flight, together where they land
            let spread = (n as f32 - (balls.len() - 1) as f32 / 2.0) * 0.13; let at = start + dir * fast * t + off + Vec3::Y * spread;
            if !last && !x.pierce && b.units.iter().any(|e| e.up() && e.side != x.side && (to_ground(e.pos) - Vec2::new(at.x, at.z)).length() < 0.40 * STAR_SIZE[e.star as usize - 1]) { f.landed |= 1 << n; sparks.burst(at, dir, 3, 0.6, Spark { speed: Vec3::X * 1.6, fall: 14.0, life: 0.40, size: 0.06 * big, color: c, ..default() }); continue; }
            sparks.now.push(Spark { at, size: r, color: c, ball: true, ..default() }); if tail { sparks.now.push(Spark { at: at - dir * r * 3.2, speed: dir * 30.0, size: r * 1.05, long: 4.2, color: c * 0.75, ..default() }); } else { sparks.now.push(Spark { at, size: r * 1.8, color: c * 0.35, ..default() }); }
            decals.paint.spot(Vec2::new(at.x, at.z), r * 1.3, LinearRgba::new(0.0, 0.0, 0.0, 0.45));
        }
        if f.star == 5 { let side = Vec3::Y.cross(dir); let at = start + dir * fast * f.age + f.from.first().map_or(Vec3::ZERO, |m| *m - start) * (1.0 - (f.age / 0.28).min(1.0)).powi(2); for i in 0..4 { let a = f.age * 13.0 + i as f32 * std::f32::consts::FRAC_PI_2; let q = at + (side * a.cos() + Vec3::Y * a.sin()) * 0.56; sparks.now.push(Spark { at: q, size: 0.13, color: c, ball: true, ..default() }); sparks.now.push(Spark { at: q - dir * 0.3, speed: dir * 30.0, size: 0.11, long: 3.0, color: c * 0.6, ..default() }); } if sparks.chance() < 0.7 { let j = sparks.chance() - 0.5; sparks.add(Spark { at: at + Vec3::new(j, j, -j) * 0.4, speed: -dir * 1.5, life: 0.35, size: 0.12, color: c * 0.6, ..default() }); } }
    }
    flights.embers.retain(|id, _| b.lobs.iter().any(|x| x.id == *id));
    flights.bombs.retain(|id, _| b.lobs.iter().any(|x| x.id == *id));
    for x in b.lobs.iter().filter(|x| b.units[x.by as usize].kind == Kind::LanternBerry && !b.over) {
        let start = *flights.embers.entry(x.id).or_insert_with(|| {
            let f = to_ground(x.from);
            Vec3::new(f.x, 1.2, f.y)
        });
        let net = b.units.iter().enumerate().find(|(_, u)| u.net_target() == Some(x.id))
            .and_then(|(i, _)| bodies.by_key.get(&key_of(b, i)))
            .and_then(|e| actors.get(*e).ok())
            .and_then(|a| a.sockets.get("netMouth"))
            .and_then(|e| places.get(*e).ok()).map(|t| t.translation());
        // Launch and contact are 23 steps apart for a 24-step lob: it advances on the launch tick.
        let k = 1.0 - ((x.left as f32 - 1.0 + back) / (s.rules.lob_time - 1).max(1) as f32).clamp(0.0, 1.0);
        let caster = &b.units[x.by as usize];
        stage::quads::skill_paint(wardrobe.fx(caster.kind.id(), caster.star), &mut sparks, &mut decals, |sparks, decals| {
            ember_arc(sparks, decals, start, to_ground(x.to), net, k, x.radius as f32 * CELL / sim::CELL as f32, x.make != sim::battle::Make::Plain);
        });
    }
    for x in b.lobs.iter().filter(|x| !b.over && !matches!(b.units[x.by as usize].kind, Kind::LanternBerry | Kind::MelonPult | Kind::Catapult)) {
        let u = &b.units[x.by as usize];
        let k = 1.0 - ((x.left as f32 - 1.0 + back) / (s.rules.lob_time - 1).max(1) as f32).clamp(0.0, 1.0);
        let (f,t) = (to_ground(x.from), to_ground(x.to));
        let (origin, base) = flights.bombs.get(&x.id).copied().unwrap_or((Vec3::new(f.x, 0.9, f.y), LinearRgba::rgb(1.0, 0.6, 0.3)));
        let color = wardrobe.fx(u.kind.id(), u.star).unwrap_or(base);
        let arc = |k: f32| origin.lerp(Vec3::new(t.x, 0.12, t.y), k) + Vec3::Y * (8.8 * k * (1.0 - k));
        let at = arc(k);
        if u.kind == Kind::BlastEngineer {
            // A dark canister, pulsing fuse and smoke trail. The real danger radius stays orange.
            sparks.now.push(Spark { at, size: 0.24, color: LinearRgba::rgb(0.16, 0.13, 0.1), ball: true, solid: true, ..default() });
            let fuse = Vec3::new((k * 18.0).cos(), (k * 18.0).sin(), 0.0) * 0.22;
            sparks.now.push(Spark { at: at + fuse, size: 0.13, color: color * 1.9, ball: true, ..default() });
            for i in 1..=5 { let trail = k - i as f32 * 0.025; if trail < 0.0 { break; }
                sparks.now.push(Spark { at: arc(trail), size: 0.15 - 0.02 * i as f32, color: color * (1.0 - 0.15 * i as f32), ..default() });
            }
        } else { sparks.now.push(Spark { at, size: 0.24, color, solid: true, ..default() }); }
        decals.paint.ring(t, x.radius as f32 / sim::CELL as f32 * CELL, 0.05, LinearRgba::new(1.0, 0.4, 0.2, 0.7));
    }
    for side in Side::BOTH { let l = &b.lights[side.i()]; let t = &mut look.towers[side.i()]; t.at = s.light_at(side); t.radius = l.radius as f32 / sim::CELL as f32 * CELL; t.strength = if l.on() { *held } else { 0.0 }; }
    beams(&s, b, dt, *held, &mut look, &mut lamps, &mut sparks, &mut decals, &mut wish);
}

fn camera(s: Res<Session>, time: Res<Time<Real>>, mut wish: ResMut<CameraWish>, bodies: Query<&Body>, mut eye: Query<(&mut Transform, &mut Projection, &Camera), With<GameEye>>) {
    let Ok((mut t, mut p, cam)) = eye.single_mut() else { return }; let Some(size) = cam.logical_viewport_size() else { return }; let dt = time.delta_secs().min(0.05);
    let goal = match (s.phase(), s.battle()) {
        (Phase::Fight, Some(b)) => { let living: Vec<(Vec2, f32)> = bodies.iter().filter(|x| x.unit.is_some_and(|n| b.units.get(n).is_some_and(|u| u.alive()))).map(|x| (x.ground, x.head.y.clamp(1.0, 3.0))).collect();
            // the light tells an ultimate where to strike, and that may be anywhere, so the whole board has to be there
            if !wish.follow || b.ult_of(s.me).is_some() || living.is_empty() {
                rig::WHOLE.fixed(size, wish.right)
            } else { View::battle(&living) }
        }
        _ => rig::BOARD.fixed(size, wish.right),
    };
    let goal = View { right: wish.right, ..goal }; let mut now = wish.now.unwrap_or(goal);
    // sideways at most 1.5 m/s while fighting; back to the whole board within 0.6 s
    let fight = s.phase() == Phase::Fight; let k = 1.0 - (-dt * if fight { 1.6 } else { 7.0 }).exp(); let mut step = (goal.target - now.target) * k; if fight { step = step.clamp_length_max(1.5 * dt); }
    now.target += step; now.distance += (goal.distance - now.distance) * k; now.fov += (goal.fov - now.fov) * k; now.pitch += (goal.pitch - now.pitch) * k; now.right += (goal.right - now.right) * (1.0 - (-dt * 10.0).exp());
    wish.now = Some(now); let (nt, np) = now.place(size); *t = nt; *p = np;
    wish.shake = (wish.shake - dt / 0.15 * 0.6).max(0.0); if wish.shake > 0.0 { let e = time.elapsed_secs(); let a = wish.shake * 0.045; let o = t.right() * (e * 71.0).sin() * a + t.up() * (e * 83.0).cos() * a; t.translation += o; }
}

fn clock(s: Res<Session>, mut t: ResMut<Time<Virtual>>) { if t.relative_speed() != s.speed { t.set_relative_speed(s.speed); } if s.paused && !t.is_paused() { t.pause(); } if !s.paused && t.is_paused() { t.unpause(); } }

pub struct FieldPlugin;
impl Plugin for FieldPlugin {
    fn build(&self, app: &mut App) {
        app.init_resource::<Bodies>().init_resource::<CameraWish>().init_resource::<Marks>().init_resource::<Flights>().init_resource::<Merges>().add_plugins((scenery::SceneryPlugin, crate::fx::FxPlugin)).add_systems(Startup, setup)
            .add_systems(Update, (clock, camera).chain().in_set(Flow::Camera)).add_systems(Update, (switch_board, merge::watch, sync, react, follow, air).chain().in_set(Flow::Field));
        let _ = (tower_at, Tower::Main);
    }
}

#[cfg(test)]
mod garden_fx {
    use super::*;

    #[test]
    fn seed_path_starts_at_the_socket_and_only_bends_at_the_rim() {
        let start = Vec3::new(-2.2, 1.1, 0.25);
        let to = Vec2::new(2.8, 0.4);
        let rim = Vec3::new(1.9, 0.96, 0.6);
        let tip = |t, net| {
            let mut sparks = Sparks::default();
            ember_arc(&mut sparks, &mut Decals::default(), start, to, net, t, 1.0, false);
            assert!(sparks.now.iter().all(|s| s.at.is_finite() && s.size > 0.0));
            sparks.now.iter().find(|s| s.ball).unwrap().at
        };
        assert_eq!(tip(0.0, Some(rim)), start);
        assert_eq!(tip(0.65, None), tip(0.65, Some(rim)));
        assert!(tip(0.5, None).y > start.y);
        assert!(tip(1.0, Some(rim)).distance(rim) < 0.0001);
        assert!(tip(1.0, None).distance(Vec3::new(to.x, 0.15, to.y)) < 0.0001);
    }
}
