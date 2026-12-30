//! A character on the field: which kind, how strong, and which frame of which clip it shows.
use crate::{look::Look, roster::{Kit, Painted, Roster}};
use bevy::{camera::visibility::NoFrustumCulling, mesh::MeshTag, prelude::*, world_serialization::{WorldAssetRoot, WorldInstanceReady}};
use std::{collections::HashMap, sync::Arc};

/// ART.md section 5: size and brightness of the energy lines by star.
pub const STAR_SIZE: [f32; 5] = [1.0, 1.12, 1.25, 1.42, 1.7];
pub const STAR_GLOW: [f32; 5] = [0.2, 0.5, 0.9, 1.4, 2.2];
/// Mesh nodes that belong to stars (CONTRACT.md 13): `star3` from three up, `star1to2` only from one to two, everything else always.
pub fn worn(node: &str, star: u8) -> bool {
    // what somebody holds only in a rage; the game shows it when it is time (fx/zombies.rs)
    if node.starts_with("rage") { return false; }
    let Some(r) = node.strip_prefix("star") else { return true }; let d = |s: &str| s.chars().next().and_then(|c| c.to_digit(10)).map(|n| n as u8);
    let Some(from) = d(r) else { return true }; let to = r[1..].strip_prefix("to").and_then(d).unwrap_or(5); (from..=to).contains(&star)
}
/// Playing a clip outside this range looks wrong; the numbers or the clip must change instead (CONTRACT.md).
pub const SPEED_OK: std::ops::RangeInclusive<f32> = 0.75..=1.35;

#[derive(Component)]
pub struct Actor {
    pub kit: Arc<Kit>, pub star: u8, /** Extra size, used by the cheat panel. */ pub size: f32,
    original: String, // never changes, even when a different GLB is attached
    /** Mirrored left to right instead of turned, so the face stays towards the camera. */ pub mirror: bool,
    /** Radians the upper part turns towards its target. */ pub aim: f32,
    pub slot: MeshTag, body: Entity, pub complete: bool,
    player: Option<Entity>, aim_joint: Option<(Entity, Quat)>, rest: Vec<(Entity, Transform)>, paint: Vec<(Entity, [Handle<crate::look::CharMat>; 2])>, painted: bool, wears: u8, head_joint: Option<Entity>,
    /** muzzle, hand, head, center, ground */ pub sockets: HashMap<String, Entity>,
    /** Mesh nodes by name, for armour that falls off. */ pub parts: Vec<(String, Entity)>,
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Run { Cycle, Once, /** ultimate */ Intro, Hold, Swing, Section, Out, /** a named stretch, over and over */ Part(f32, f32), /** stands on one frame chosen from outside */ Still }

#[derive(Clone, Debug)]
struct Layer { clip: String, copy: usize, frame: f32, run: Run }

/// Frame-exact playback. The simulation decides when things happen; this only follows.
#[derive(Component)]
pub struct Playback { now: Layer, old: Option<Layer>, fade: f32, fade_len: f32, pub speed: f32, pub paused: bool, pub done: bool, shown: Vec<AnimationNodeIndex> }
impl Default for Playback { fn default() -> Self { Playback { now: Layer { clip: "idle".into(), copy: 0, frame: 0.0, run: Run::Cycle }, old: None, fade: 0.0, fade_len: 0.0, speed: 1.0, paused: false, done: false, shown: vec![] } } }
impl Playback {
    pub fn clip(&self) -> &str { &self.now.clip }
    pub fn frame(&self) -> f32 { self.now.frame }
    pub fn waiting(&self) -> bool { self.now.run == Run::Hold }
    fn switch(&mut self, clip: &str, frame: f32, run: Run, fade: f32) {
        let copy = 1 - self.now.copy;
        let was = std::mem::replace(&mut self.now, Layer { clip: clip.into(), copy, frame, run });
        self.old = (fade > 0.0).then_some(was); self.fade = fade; self.fade_len = fade; self.done = false;
    }
    /// Starts a clip. idle, move and victory repeat; ultimate runs to its waiting or looping part; the rest play once.
    pub fn play(&mut self, kit: &Kit, clip: &str, fade: f32) -> bool {
        if !kit.clips.contains_key(clip) { return false; }
        let run = match clip { "idle" | "move" | "victory" => Run::Cycle, "ultimate" if kit.cues.loop_part.is_some() => Run::Intro, _ => Run::Once };
        self.speed = 1.0; self.switch(clip, 0.0, run, fade); true
    }
    /// Plays a clip so that its hit frame falls exactly `seconds` from now. Returns the speed; outside `SPEED_OK` it is a data problem to report.
    pub fn play_to_hit(&mut self, kit: &Kit, clip: &str, seconds: f32, fade: f32) -> Option<f32> {
        let hit = *kit.cues.hits.get(clip)?.first()? as f32;
        if !self.play(kit, clip, fade) { return None; }
        self.speed = hit / 30.0 / seconds.max(1.0 / 60.0); Some(self.speed)
    }
    /// Repeats a named stretch of a clip, such as ("cast", "windup"). False when the character has none.
    pub fn cycle(&mut self, kit: &Kit, clip: &str, part: &str, speed: f32, fade: f32) -> bool {
        let Some((a, b)) = kit.cues.parts.get(&(clip.to_string(), part.to_string())) else { return false }; let (a, b) = (*a as f32, *b as f32);
        if self.now.clip != clip || self.now.run != Run::Part(a, b) { self.switch(clip, a, Run::Part(a, b), fade); } self.speed = speed; true
    }
    /// Goes on from any frame to the end of the clip.
    pub fn play_from(&mut self, kit: &Kit, clip: &str, frame: f32, speed: f32, fade: f32) -> bool { if !kit.clips.contains_key(clip) { return false; } self.switch(clip, frame, Run::Once, fade); self.speed = speed; true }
    /// Shows how far something is pulled: 0 to 1 of a named stretch.
    pub fn pull(&mut self, kit: &Kit, clip: &str, part: &str, k: f32) -> bool {
        let Some((a, b)) = kit.cues.parts.get(&(clip.to_string(), part.to_string())) else { return false }; let f = *a as f32 + (*b - *a) as f32 * k.clamp(0.0, 1.0);
        if self.now.clip != clip || self.now.run != Run::Still { self.switch(clip, f, Run::Still, 0.08); } self.now.frame = f; true
    }
    /// One press during a click ultimate: strikes at once, also in the middle of the last recoil.
    pub fn tap(&mut self, kit: &Kit) { if let (true, Some(_), Some((a, _))) = (self.now.clip == "ultimate", kit.cues.hold, kit.cues.loop_part) { self.switch("ultimate", a as f32, Run::Swing, 1.5 / 30.0); } }
    /// Leaves the ultimate: plays from the end of the looping part to the end.
    pub fn finish(&mut self, kit: &Kit) { if let (true, Some((_, b))) = (self.now.clip == "ultimate" && self.now.run != Run::Out, kit.cues.loop_part) { self.switch("ultimate", b as f32, Run::Out, 2.0 / 30.0); } }
    /// Drive a single ceremony from the match clock, not the previous clip or a local loop.
    pub fn celebrate(&mut self, frame: f32) {
        if self.now.clip != "victory" || self.now.run != Run::Still {
            self.switch("victory", frame, Run::Still, 0.09);
        }
        self.now.frame = frame;
        self.paused = false;
    }
    /// Shows exactly this frame and stops.
    pub fn freeze_at(&mut self, kit: &Kit, clip: &str, frame: f32) { if let Some(c) = kit.clips.get(clip) { let copy = self.now.copy; self.now = Layer { clip: clip.into(), copy, frame: frame.clamp(0.0, c.frames), run: Run::Once }; self.old = None; self.fade = 0.0; self.paused = true; } }
    fn advance(&mut self, kit: &Kit, dt: f32) {
        if self.fade > 0.0 { self.fade -= dt; if self.fade <= 0.0 { self.old = None; } }
        let len = kit.clips.get(&self.now.clip).map_or(1.0, |c| c.frames.max(1.0));
        let wrap = |f: f32, a: f32, b: f32| a + (f - a).rem_euclid((b - a).max(1.0));
        let l = &mut self.now; if l.run != Run::Still { l.frame += dt * 30.0 * self.speed; }
        let part = kit.cues.loop_part.map(|(a, b)| (a as f32, b as f32)); let hold = kit.cues.hold.map(|(a, b)| (a as f32, b as f32));
        match (l.run, part, hold) {
            (Run::Cycle, ..) => l.frame = wrap(l.frame, 0.0, len),
            (Run::Part(a, b), ..) => l.frame = wrap(l.frame, a, b),
            (Run::Intro, _, Some((a, _))) if l.frame >= a => l.run = Run::Hold,
            (Run::Intro, Some((a, _)), None) if l.frame >= a => l.run = Run::Section,
            (Run::Hold, _, Some((a, b))) => l.frame = wrap(l.frame, a, b),
            (Run::Section, Some((a, b)), _) => l.frame = wrap(l.frame, a, b),
            // first and last frame of the strike have the pose of the waiting part, so this is seamless
            (Run::Swing, Some((_, b)), Some((a, _))) if l.frame >= b => { l.frame = a + (l.frame - b); l.run = Run::Hold; }
            (Run::Once | Run::Out, ..) if l.frame >= len => { l.frame = len; self.done = true; }
            _ => {}
        }
    }
}

/// Puts a character on the field. `None` until its files are ready (ask with `Roster::want`).
pub fn spawn(commands: &mut Commands, roster: &Roster, look: &mut Look, id: &str, star: u8, at: Transform) -> Option<Entity> {
    let kit = roster.kit(id)?.clone(); let slot = look.take()?;
    let body = commands.spawn((WorldAssetRoot(kit.scene.clone()), Transform::default())).observe(dress).id();
    Some(commands.spawn((Actor { original: id.into(), kit, star: star.clamp(1, 5), size: 1.0, mirror: false, aim: 0.0, slot, body, complete: false, player: None, aim_joint: None, rest: vec![], paint: vec![], painted: false, wears: 0, head_joint: None, sockets: HashMap::new(), parts: vec![] }, Playback::default(), at, Visibility::default())).add_child(body).id())
}

/// The skeleton exists now: find its parts by name and give the meshes their paint.
fn dress(e: On<WorldInstanceReady>, mut commands: Commands, parent: Query<&ChildOf>, mut actors: Query<&mut Actor>, children: Query<&Children>, names: Query<&Name>, painted: Query<&Painted>, players: Query<(), With<AnimationPlayer>>, places: Query<&Transform>) {
    let Ok(p) = parent.get(e.entity) else { return }; let Ok(mut a) = actors.get_mut(p.parent()) else { return };
    let side = a.mirror as usize; a.painted = a.mirror;
    for d in children.iter_descendants(e.entity) {
        if let Ok(t) = places.get(d) { a.rest.push((d, *t)); }
        if players.contains(d) { a.player = Some(d); commands.entity(d).insert(AnimationGraphHandle(a.kit.graph.clone())); }
        if let Ok(m) = painted.get(d) {
            if let Some(m) = a.kit.materials.get(&m.0.id()).cloned() { a.paint.push((d, m.clone())); commands.entity(d).insert((MeshMaterial3d(m[side].clone()), a.slot.clone(), NoFrustumCulling)); }
            let node = parent.get(d).ok().and_then(|q| names.get(q.parent()).ok()).map(|n| n.to_string()).unwrap_or_default(); a.parts.push((node, d));
        }
        if let Ok(n) = names.get(d) { match n.as_str() {
            "aim" => a.aim_joint = Some((d, places.get(d).map_or(Quat::IDENTITY, |t| t.rotation))),
            n if n.starts_with("muzzle") => { a.sockets.insert(n.to_string(), d); }
            // the joint and the socket may both be called head; the socket is deeper and comes later
            "hand" | "head" | "center" | "ground" | "netMouth" => { if n.as_str() == "head" && a.head_joint.is_none() { a.head_joint = Some(d); } a.sockets.insert(n.to_string(), d); }
            _ => {}
        } }
    }
    a.complete = true;
}

fn drive(wardrobe: Res<crate::skins::Wardrobe>, time: Res<Time>, mut look: ResMut<Look>, mut actors: Query<(&mut Actor, &mut Playback)>, mut players: Query<&mut AnimationPlayer>, mut places: Query<&mut Transform>, mut coats: Query<&mut MeshMaterial3d<crate::look::CharMat>>, mut seen: Query<&mut Visibility>) {
    for (mut a, mut p) in &mut actors {
        if a.painted != a.mirror { let m = a.mirror; a.painted = m; for (e, c) in &a.paint { if let Ok(mut x) = coats.get_mut(*e) { x.0 = c[m as usize].clone(); } } }
        if a.complete && a.wears != a.star { a.wears = a.star; for (n, e) in &a.parts { if let Ok(mut v) = seen.get_mut(*e) { *v = if worn(n, a.star) { Visibility::Inherited } else { Visibility::Hidden }; } } }
        let a = &*a;
        let Some(mut player) = a.player.and_then(|e| players.get_mut(e).ok()) else { continue };
        if !p.paused { p.advance(&a.kit, time.delta_secs()); }
        let k = if p.old.is_some() && p.fade_len > 0.0 { let x = 1.0 - (p.fade / p.fade_len).clamp(0.0, 1.0); x * x * (3.0 - 2.0 * x) } else { 1.0 };
        let want: Vec<(AnimationNodeIndex, f32, f32)> = [(Some(&p.now), k), (p.old.as_ref(), 1.0 - k)].into_iter().filter_map(|(l, w)| { let l = l?; Some((a.kit.clips.get(&l.clip)?.nodes[l.copy], l.frame / 30.0, w)) }).filter(|w| w.2 > 0.001).collect();
        // a clip may leave out joints it does not move; without this they would keep the pose of the clip before
        if want.iter().map(|w| w.0).ne(p.shown.iter().copied()) { for (e, r) in &a.rest { if let Ok(mut t) = places.get_mut(*e) { *t = *r; } } }
        for n in p.shown.iter().filter(|n| !want.iter().any(|w| w.0 == **n)) { player.stop(*n); }
        for (n, t, w) in &want { player.play(*n).pause().seek_to(*t).set_weight(*w); }
        p.shown = want.iter().map(|w| w.0).collect();
        if let Some((e, rest)) = a.aim_joint && let Ok(mut t) = places.get_mut(e) { let r = rest * Quat::from_rotation_y((if a.mirror { -a.aim } else { a.aim }).clamp(-1.4, 1.4)); if t.rotation != r { t.rotation = r; } }
        let s = STAR_SIZE[a.star as usize - 1] * a.size; let scale = Vec3::new(if a.mirror { -s } else { s }, s, s);
        if let Ok(mut t) = places.get_mut(a.body) && t.scale != scale { t.scale = scale; }
        look.units[a.slot.value as usize].glow = STAR_GLOW[a.star as usize - 1];
        look.units[a.slot.value as usize].palette = wardrobe.palette(&a.original, a.star);
    }
}

/// Aiming away from the camera would turn the face away with the weapon; the head turns back (plants only, agreed with their author).
fn keep_face(actors: Query<(&Actor, &Playback)>, mut places: Query<&mut Transform>) {
    for (a, p) in &actors { if a.kit.side != crate::roster::Side::Plants || p.shown.is_empty() { continue; } let aim = if a.mirror { -a.aim } else { a.aim }; if aim <= 0.01 { continue; }
        if let Some(mut t) = a.head_joint.and_then(|h| places.get_mut(h).ok()) { t.rotation *= Quat::from_rotation_y((-1.1 * aim).clamp(-1.134, 1.134)); } }
}

fn release(e: On<Remove<Actor>>, actors: Query<&Actor>, mut look: ResMut<Look>) { if let Ok(a) = actors.get(e.entity) { look.give_back(a.slot.value); } }

/// A character whose file changed is replaced in place, keeping its clip and frame.
fn refresh(mut commands: Commands, wardrobe: Res<crate::skins::Wardrobe>, mut roster: ResMut<Roster>, mut actors: Query<(Entity, &mut Actor, &mut Playback)>) {
    if wardrobe.is_changed() {
        for (kind, model) in crate::skins::ALTERNATES {
            if wardrobe.model(kind) == model { roster.want(model); }
        }
    }
    for (e, mut a, mut p) in &mut actors {
        let target = wardrobe.model(&a.original);
        if target != a.kit.id && roster.kit(target).is_none() && roster.error(target).is_none() {
            roster.want(target);
        }
        // Keep the visible body until the replacement is fully loaded. An unavailable
        // optional model must never make a fighter vanish or change its actual identity.
        let Some(new) = roster.kit(target).or_else(|| roster.kit(&a.original)) else { continue };
        if Arc::ptr_eq(new, &a.kit) { continue; }
        commands.entity(a.body).despawn();
        a.kit = new.clone(); a.complete = false; a.player = None; a.aim_joint = None; a.rest.clear(); a.paint.clear(); a.wears = 0; a.head_joint = None; a.sockets.clear(); a.parts.clear(); p.shown.clear();
        a.body = commands.spawn((WorldAssetRoot(new.scene.clone()), Transform::default())).observe(dress).id();
        let b = a.body; commands.entity(e).add_child(b);
    }
}

pub struct ActorPlugin;
impl Plugin for ActorPlugin { fn build(&self, app: &mut App) { app.add_observer(release).add_systems(PostUpdate, (refresh, drive).chain().before(bevy::app::AnimationSystems).before(crate::look::upload)).add_systems(PostUpdate, keep_face.after(bevy::app::AnimationSystems).before(bevy::transform::TransformSystems::Propagate)); } }
