//! Ground, garden, the line of stones and six crystal towers with their light, from art/out/arena.
use bevy::{camera::visibility::NoFrustumCulling, gltf::{Gltf, GltfMaterial, GltfMesh, GltfNode}, light::NotShadowCaster, mesh::MeshTag, prelude::*};
use sim::{Side, board::Tower};
use stage::{look::{BakedMat, BeamMat, CharMat, Look, cone_mesh}, pointer::Flow, quads::{Spark, Sparks}};
use std::collections::HashMap;

/// The mesh origin, cone apex, HUD and hit effects all use these same courts.
pub fn tower_at(side: Side, t: Tower) -> (Vec3, f32) {
    use stage::rig::{MAIN_X, SIDE_X, UPPER_Z, LOWER_Z};
    let s = -(side.forward() as f32);
    match t {
        Tower::Main => (Vec3::new(MAIN_X * s, 0.0, 0.0), 3.0),
        Tower::Upper => (Vec3::new(SIDE_X * s, 0.0, UPPER_Z), 2.3),
        Tower::Lower => (Vec3::new(SIDE_X * s, 0.0, LOWER_Z), 2.3),
    }
}

/// Strength of the light of a side tower while it wanders.
pub const ROAM: f32 = 0.55;

/// One tower. `shock` 1 right after a blow, `health` 0 to 1.
#[derive(Component)]
pub struct Crystal { pub side: Side, pub tower: Tower, home: Vec3, slot: MeshTag, pub shock: f32, pub health: f32, parts: HashMap<String, (Entity, Vec3)>, fall: Option<f32>, fly: Vec<Vec3> }
impl Crystal { pub fn middle(&self) -> Vec3 { self.home } }

/// True once everything stands; the match waits for it.
#[derive(Resource, Default)]
pub struct Scenery { files: Vec<Handle<Gltf>>, pub ready: bool, /** Rows whose stones are kicked aside, by row number. */ pub broken: [bool; sim::board::ROWS as usize + 1], lines: HashMap<(u8, bool), Entity> }

fn load(mut s: ResMut<Scenery>, server: Res<AssetServer>) { s.files = ["board", "garden", "tower-plants", "tower-zombies"].map(|n| server.load(format!("arena/{n}.glb"))).to_vec(); }

#[allow(clippy::too_many_arguments)]
fn build(mut commands: Commands, mut s: ResMut<Scenery>, server: Res<AssetServer>, gltfs: Res<Assets<Gltf>>, nodes: Res<Assets<GltfNode>>, gm: Res<Assets<GltfMesh>>, gmat: Res<Assets<GltfMaterial>>, mut look: ResMut<Look>, mut meshes: ResMut<Assets<Mesh>>, mut baked: ResMut<Assets<BakedMat>>, mut chars: ResMut<Assets<CharMat>>, mut beams: ResMut<Assets<BeamMat>>) {
    if s.ready { return; } for h in &s.files { if let bevy::asset::LoadState::Failed(e) = server.load_state(h) { error!("arena: {e}"); s.ready = true; return; } if !server.is_loaded_with_dependencies(h) { return; } }
    s.ready = true; let files = s.files.clone();
    // name -> (its mesh and paint, place)
    let parts = |h: &Handle<Gltf>| -> Vec<(String, Vec<(Handle<Mesh>, Option<Handle<GltfMaterial>>)>, Transform)> { let g = gltfs.get(h).unwrap(); g.named_nodes.iter().filter_map(|(n, h)| { let n2 = nodes.get(h)?; let m = n2.mesh.as_ref().and_then(|m| gm.get(m)).map(|m| m.primitives.iter().map(|p| (p.mesh.clone(), p.material.clone())).collect()).unwrap_or_default(); Some((n.to_string(), m, n2.transform)) }).collect() };
    for (i, h) in files[..2].iter().enumerate() {
        let mut paint: HashMap<AssetId<GltfMaterial>, Handle<BakedMat>> = HashMap::new();
        for (name, prims, at) in parts(h) { for (mesh, m) in prims {
            let Some(m) = m else { continue }; let mat = paint.entry(m.id()).or_insert_with(|| baked.add(BakedMat { base: gmat.get(&m).and_then(|x| x.base_color_texture.clone()).unwrap_or(look.white.clone()), stage: look.buffer.clone(), shadows: i == 0 })).clone();
            let e = commands.spawn((Mesh3d(mesh), MeshMaterial3d(mat), at, NotShadowCaster)).id();
            if let Some(r) = name.strip_prefix("line_") { let (n, broken) = (r.chars().next().and_then(|c| c.to_digit(10)).unwrap_or(0) as u8, r.ends_with("_broken")); s.lines.insert((n, broken), e); if broken { commands.entity(e).insert(Visibility::Hidden); } }
        } }
    }
    let cone = meshes.add(cone_mesh());
    for side in Side::BOTH {
        let list = parts(&files[2 + side.i()]); let mut paint: HashMap<AssetId<GltfMaterial>, Handle<CharMat>> = HashMap::new();
        for t in [Tower::Upper, Tower::Lower, Tower::Main] {
            let (at, high) = tower_at(side, t); let k = high / 3.0; let Some(slot) = look.take() else { return }; let mut found = HashMap::new(); let mut home = at + Vec3::Y * 2.4 * k;
            let root = commands.spawn((Transform::from_translation(at).with_scale(Vec3::splat(k)), Visibility::default())).id();
            for (name, prims, place) in &list {
                if name == "light" { home = at + place.translation * k; continue; }
                let hidden = name.starts_with("crack") || name.starts_with("shard") || (name == "halo" && t != Tower::Main);
                let e = commands.spawn((*place, if hidden { Visibility::Hidden } else { Visibility::Inherited })).id();
                for (mesh, m) in prims { let Some(m) = m else { continue }; let mat = paint.entry(m.id()).or_insert_with(|| { let g = gmat.get(m).unwrap(); chars.add(CharMat { base: g.base_color_texture.clone().unwrap_or(look.white.clone()), normal: g.normal_map_texture.clone().unwrap_or(look.flat.clone()), orm: g.metallic_roughness_texture.clone().unwrap_or(look.white.clone()), glow: g.emissive_texture.clone().unwrap_or(look.black.clone()), stage: look.buffer.clone(), mirror: false }) }).clone(); let c = commands.spawn((Mesh3d(mesh.clone()), MeshMaterial3d(mat), slot.clone(), NotShadowCaster)).id(); commands.entity(e).add_child(c); }
                found.insert(name.clone(), (e, place.translation));
            }
            // the crack belongs to the upper half and tilts with it
            let top = found.get("top").map(|x| x.0); for (n, (e, _)) in &found { let up = if n == "crack_1" { top } else { None }; commands.entity(up.unwrap_or(root)).add_child(*e); }
            commands.spawn(Crystal { side, tower: t, home, slot, shock: 0.0, health: 1.0, parts: found, fall: None, fly: vec![] });
            { let n = match t { Tower::Main => side.i(), Tower::Upper => 2 + side.i() * 2, Tower::Lower => 3 + side.i() * 2 }; commands.spawn((Mesh3d(cone.clone()), MeshMaterial3d(beams.add(BeamMat { stage: look.buffer.clone(), apex: home.extend(n as f32) })), NoFrustumCulling, NotShadowCaster)); }
        }
    }
}

fn crystals(time: Res<Time>, mut look: ResMut<Look>, mut q: Query<&mut Crystal>, mut places: Query<(&mut Transform, &mut Visibility)>, mut sparks: ResMut<Sparks>) {
    let (t, dt) = (time.elapsed_secs(), time.delta_secs());
    for mut c in &mut q {
        let c = &mut *c; c.shock = (c.shock - dt * 2.2).max(0.0); let phase = c.home.x + c.home.z; let gone = c.health <= 0.0;
        let mut set = |name: &str, on: bool, f: &mut dyn FnMut(&mut Transform, Vec3)| if let Some((e, rest)) = c.parts.get(name) && let Ok((mut p, mut v)) = places.get_mut(*e) { let want = if on { Visibility::Inherited } else { Visibility::Hidden }; if *v != want { *v = want; } if on { f(&mut p, *rest); } };
        let jolt = Vec3::new((t * 61.0).sin(), 0.0, (t * 53.0).cos()) * 0.05 * c.shock; let loose = if c.health < 0.34 { 1.0 } else { 0.0 };
        set("crystal", !gone, &mut |p, r| { p.translation = r + jolt + Vec3::Y * ((t * 1.3 + phase).sin() * 0.05 - 0.08 * loose); p.rotation = Quat::from_rotation_y(t * 0.35 + phase) * Quat::from_rotation_z(0.28 * loose); });
        set("top", !gone, &mut |p, r| { p.translation = r + jolt * 0.4; p.rotation = Quat::from_rotation_z(0.10 * loose * if c.side == Side::Plants { 1.0 } else { -1.0 }); });
        set("halo", !gone && c.tower == Tower::Main, &mut |p, r| { p.translation = r + jolt * 0.6; p.rotation = Quat::from_rotation_y(-t * 0.25); });
        set("crack_0", c.health < 0.67, &mut |_, _| {}); set("crack_1", c.health < 0.67 && !gone, &mut |_, _| {});
        // the tower breaks: splinters fly towards its own back wall
        if gone && c.fall.is_none() { c.fall = Some(0.0); let away = -(c.side.forward() as f32); c.fly = (0..8).map(|_| Vec3::new(away * (0.6 + sparks.chance() * 1.8), 2.0 + sparks.chance() * 2.5, (sparks.chance() - 0.5) * 3.0)).collect(); let col = if c.side == Side::Plants { LinearRgba::rgb(0.2, 1.0, 0.45) } else { LinearRgba::rgb(0.65, 0.3, 1.0) }; sparks.burst(c.home, Vec3::Y, 70, 1.2, Spark { speed: Vec3::Y * 4.0, fall: 6.0, life: 1.2, size: 0.13, color: col, ..default() }); }
        if !gone { c.fall = None; }
        if let Some(f) = &mut c.fall { *f += dt; } let f = c.fall.unwrap_or(9.0); let fly = c.fly.clone();
        for i in 0..8 { set(&format!("shard_{i}"), gone && f < 1.8, &mut |p, r| { let v = fly.get(i).copied().unwrap_or(Vec3::Y); let mut q = r + v * f - Vec3::Y * 4.9 * f * f; q.y = q.y.max(0.06); p.translation = q; p.rotation = Quat::from_euler(EulerRot::XYZ, f * 5.0 + i as f32, f * 3.0, 0.0); p.scale = Vec3::splat(((1.8 - f) / 0.4).clamp(0.0, 1.0)); }); }
        // a side tower whose light is out is dark as well
        let lamp = match c.tower { Tower::Main => 1.0, t => { let l = &look.lamps[c.side.i() * 2 + (t == Tower::Lower) as usize]; if l.radius > 0.1 { 0.2 + 0.8 * (l.strength / ROAM).min(1.0) } else { 1.0 } } };
        let u = &mut look.units[c.slot.value as usize]; u.glow = (0.35 + 0.45 * c.health) * lamp * if gone { 0.0 } else { 1.0 } + c.shock * 1.1; u.flash = c.shock * 0.35;
    }
}

fn stones(s: Res<Scenery>, mut v: Query<&mut Visibility>) { for ((row, broken), e) in &s.lines { let gone = s.broken[*row as usize] && s.lines.contains_key(&(*row, true)); let want = if gone == *broken { Visibility::Inherited } else { Visibility::Hidden }; if let Ok(mut v) = v.get_mut(*e) && *v != want { *v = want; } } }

pub struct SceneryPlugin;
impl Plugin for SceneryPlugin { fn build(&self, app: &mut App) { app.init_resource::<Scenery>().add_systems(Startup, load).add_systems(Update, (build, crystals, stones).chain().in_set(Flow::Field)); } }
