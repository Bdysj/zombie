//! Ground decals (rings, cells, lines, arcs) and sparks. Immediate mode: say every frame what should be visible.
//! All sizes in metres. Characters cover decals, decals never cover characters.
use bevy::{asset::{RenderAssetUsages, embedded_asset}, camera::visibility::NoFrustumCulling, light::NotShadowCaster, mesh::{Indices, MeshVertexBufferLayoutRef, PrimitiveTopology}, pbr::{MaterialPipeline, MaterialPipelineKey}, prelude::*, reflect::TypePath,
    render::{render_resource::{AsBindGroup, BlendState, RenderPipelineDescriptor, SpecializedMeshPipelineError}, storage::ShaderBuffer}, shader::ShaderRef};

const MAX: usize = 512;
const CUTS: usize = 10;
type Quad = [[f32; 4]; 4];

/// Two layers: `paint` covers what is below it, `light` adds to it.
#[derive(Resource, Default)]
pub struct Decals { pub paint: Layer, pub light: Layer, pub time: f32 }
#[derive(Default)]
pub struct Layer(Vec<Quad>);

const LIFT: f32 = 0.012;
impl Layer {
    fn add(&mut self, at: Vec2, kind: f32, size: [f32; 4], c: LinearRgba, extra: [f32; 4]) { let up = LIFT + self.0.len() as f32 * 2e-5; self.0.push([[at.x, up, at.y, kind], size, [c.red, c.green, c.blue, c.alpha], extra]); }
    pub fn disc(&mut self, at: Vec2, radius: f32, c: impl Into<LinearRgba>) { self.add(at, 1.0, [radius, radius, 0.0, 0.0], c.into(), [0.0; 4]); }
    pub fn ring(&mut self, at: Vec2, radius: f32, width: f32, c: impl Into<LinearRgba>) { self.add(at, 2.0, [radius, radius, 0.0, 0.0], c.into(), [width / 2.0, 0.0, 0.0, 0.0]); }
    /// A rounded square: `fill` 0 to 1 is how solid the inside is.
    pub fn cell(&mut self, at: Vec2, size: f32, fill: f32, border: f32, c: impl Into<LinearRgba>) { self.add(at, 3.0, [size / 2.0, size / 2.0, 0.0, 0.0], c.into(), [size * 0.12, fill, border / 2.0, 0.0]); }
    /// `dash` 0 is a solid line; dashes move from `from` to `to` with `flow` metres per second.
    pub fn line(&mut self, from: Vec2, to: Vec2, width: f32, dash: f32, flow: f32, c: impl Into<LinearRgba>, time: f32) { let d = to - from; self.add((from + to) / 2.0, 4.0, [d.length() / 2.0, width, d.y.atan2(d.x), 0.0], c.into(), [dash, time * flow, 0.0, 0.0]); }
    /// A broad streak that fades towards its end and its edges.
    pub fn streak(&mut self, from: Vec2, to: Vec2, width: f32, c: impl Into<LinearRgba>) { let d = to - from; self.add((from + to) / 2.0, 4.0, [d.length() / 2.0, width, d.y.atan2(d.x), 0.0], c.into(), [0.0, 0.0, 1.0, 0.0]); }
    /// A thrown path; `height` is its top.
    pub fn arc(&mut self, from: Vec2, to: Vec2, height: f32, width: f32, dash: f32, flow: f32, c: impl Into<LinearRgba>, time: f32) { let d = to - from; self.add((from + to) / 2.0, 5.0, [d.length() / 2.0, width, d.y.atan2(d.x), height], c.into(), [dash, time * flow, 0.0, 0.0]); }
    pub fn arrow(&mut self, at: Vec2, toward: Vec2, size: f32, c: impl Into<LinearRgba>) { self.add(at, 6.0, [size, size, toward.y.atan2(toward.x), 0.0], c.into(), [0.0; 4]); }
    /// A slice of a circle, `half` radians to each side of `toward`.
    pub fn sector(&mut self, at: Vec2, radius: f32, toward: Vec2, half: f32, c: impl Into<LinearRgba>) { self.add(at, 7.0, [radius, radius, toward.y.atan2(toward.x), 0.0], c.into(), [half, 0.0, 0.0, 0.0]); }
    /// Part of a ring, clockwise from the far side: `part` 0 to 1. For charge and time.
    pub fn dial(&mut self, at: Vec2, radius: f32, width: f32, part: f32, c: impl Into<LinearRgba>) { self.add(at, 9.0, [radius, radius, 0.0, 0.0], c.into(), [width / 2.0, part.clamp(0.0, 1.0), 0.0, 0.0]); }
    /// Soft round spot, used for contact shadows and glows.
    pub fn spot(&mut self, at: Vec2, radius: f32, c: impl Into<LinearRgba>) { self.add(at, 8.0, [radius, radius, 0.0, 0.0], c.into(), [0.0; 4]); }
}

/// A short-lived glowing bit. Moves on its own; `drag` slows it, `fall` pulls it down.
#[derive(Clone, Copy)]
pub struct Spark { pub at: Vec3, pub speed: Vec3, pub fall: f32, pub drag: f32, pub life: f32, pub size: f32, pub long: f32, pub color: LinearRgba, pub solid: bool, /** Drawn as a round ball with light and shade. */ pub ball: bool }
impl Default for Spark { fn default() -> Self { Spark { at: Vec3::ZERO, speed: Vec3::ZERO, fall: 0.0, drag: 2.0, life: 0.4, size: 0.08, long: 1.0, color: LinearRgba::WHITE, solid: false, ball: false } } }
#[derive(Resource, Default)]
pub struct Sparks {
    list: Vec<(Spark, f32)>,
    /// Current frame projectiles and essential cues always have first priority.
    pub now: Vec<Spark>,
    ambient: Vec<Spark>,
    seed: u32,
}

/// Scope a colour override to geometry emitted by *one* skill. Keep existing particles,
/// shadow decals, status motes, team lights, targeting and hazard overlays untouched.
pub fn skill_paint<T>(color: Option<LinearRgba>, sparks: &mut Sparks, decals: &mut Decals,
    emit: impl FnOnce(&mut Sparks, &mut Decals) -> T) -> T {
    let Some(color) = color else { return emit(sparks, decals) };
    let start = (sparks.now.len(), sparks.list.len(), decals.light.0.len());
    let result = emit(sparks, decals);
    let dye = |s: &mut Spark| {
        let c = &mut s.color; let value = c.red.max(c.green).max(c.blue);
        c.red = color.red * value; c.green = color.green * value; c.blue = color.blue * value;
    };
    for s in sparks.now.iter_mut().skip(start.0) { dye(s); }
    for (s,_) in sparks.list.iter_mut().skip(start.1) { dye(s); }
    for q in decals.light.0.iter_mut().skip(start.2) {
        let c = &mut q[2]; let v = c[0].max(c[1]).max(c[2]);
        *c = [color.red * v, color.green * v, color.blue * v, c[3]];
    }
    result
}

impl Sparks {
    pub fn add(&mut self, s: Spark) { if self.list.len() < 700 { self.list.push((s, s.life)); } }
    /// Stable, short-lived overlays (statuses, illuminated units). Leave room for impacts.
    pub fn ambient(&mut self, spark: Spark) {
        if self.ambient.len() < 96 { self.ambient.push(spark); }
    }
    fn visible(&self) -> impl Iterator<Item = Quad> + '_ {
        self.now.iter().chain(&self.ambient).map(|p| Self::quad(p, 1.0))
            .chain(self.list.iter().map(|(p, left)| Self::quad(p, left / p.life))).take(MAX)
    }
    /// 0 to 1; for looks only, never for rules.
    pub fn chance(&mut self) -> f32 { self.seed = self.seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223); (self.seed >> 8) as f32 / 16_777_216.0 }
    /// A spray from `at` around `dir`.
    pub fn burst(&mut self, at: Vec3, dir: Vec3, count: usize, spread: f32, base: Spark) {
        for _ in 0..count { let r = Vec3::new(self.chance() - 0.5, self.chance() - 0.35, self.chance() - 0.5) * 2.0 * spread; let k = 0.5 + self.chance(); let v = (dir + r) * base.speed.length() * k; let life = base.life * (0.6 + 0.7 * self.chance()); let size = base.size * (0.6 + 0.8 * self.chance()); self.add(Spark { at, speed: v, life, size, ..base }); }
    }
    fn quad(s: &Spark, k: f32) -> Quad { let c = s.color; let z = s.size * (0.35 + 0.65 * k); let v = if s.long > 1.0 { s.speed } else { Vec3::ZERO }; [[s.at.x, s.at.y, s.at.z, if s.ball { 22.0 } else { 20.0 }], [z, z * s.long, 0.0, 0.0], [c.red, c.green, c.blue, c.alpha * k.min(1.0)], [v.x, v.y, v.z, if s.solid { 1.25 } else { 0.0 }]] }
}

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub struct Adds(bool);
impl From<&QuadMat> for Adds { fn from(m: &QuadMat) -> Self { Adds(m.adds) } }
#[derive(Asset, TypePath, AsBindGroup, Clone)]
#[bind_group_data(Adds)]
pub struct QuadMat { #[storage(0, read_only)] list: Handle<ShaderBuffer>, adds: bool, bias: f32 }
impl Material for QuadMat {
    fn vertex_shader() -> ShaderRef { "embedded://stage/quads.wesl".into() }
    fn fragment_shader() -> ShaderRef { "embedded://stage/quads.wesl".into() }
    fn alpha_mode(&self) -> AlphaMode { AlphaMode::Premultiplied }
    fn depth_bias(&self) -> f32 { self.bias }
    fn enable_prepass() -> bool { false }
    fn enable_shadows() -> bool { false }
    fn specialize(_: &MaterialPipeline, d: &mut RenderPipelineDescriptor, layout: &MeshVertexBufferLayoutRef, key: MaterialPipelineKey<Self>) -> Result<(), SpecializedMeshPipelineError> {
        d.vertex.buffers = vec![layout.0.get_layout(&[Mesh::ATTRIBUTE_POSITION.at_shader_location(0)])?];
        d.primitive.cull_mode = None;
        if key.bind_group_data.0 && let Some(Some(t)) = d.fragment.as_mut().and_then(|f| f.targets.get_mut(0)) { t.blend = Some(BlendState::ADDITIVE_PREMULTIPLIED()); }
        Ok(())
    }
}
trait AddBlend { #[allow(non_snake_case)] fn ADDITIVE_PREMULTIPLIED() -> BlendState; }
impl AddBlend for BlendState { fn ADDITIVE_PREMULTIPLIED() -> BlendState { use bevy::render::render_resource::{BlendComponent, BlendFactor, BlendOperation}; let c = BlendComponent { src_factor: BlendFactor::One, dst_factor: BlendFactor::One, operation: BlendOperation::Add }; BlendState { color: c, alpha: c } } }

#[derive(Resource)]
struct Buffers([Handle<ShaderBuffer>; 3]);

fn setup(mut commands: Commands, mut meshes: ResMut<Assets<Mesh>>, mut buffers: ResMut<Assets<ShaderBuffer>>, mut mats: ResMut<Assets<QuadMat>>) {
    // arcs bend, so decals are cut into strips; sparks are single quads
    let mut make = |cuts: usize, count: usize| { let mut p = Vec::new(); let mut idx: Vec<u32> = Vec::new();
    for i in 0..count { let b = p.len() as u32; for c in 0..=cuts { let x = c as f32 / cuts as f32 * 2.0 - 1.0; p.push([x, -1.0, i as f32]); p.push([x, 1.0, i as f32]); } for c in 0..cuts as u32 { let a = b + c * 2; idx.extend([a, a + 2, a + 1, a + 1, a + 2, a + 3]); } }
    let n = p.len();
    meshes.add(Mesh::new(PrimitiveTopology::TriangleList, RenderAssetUsages::RENDER_WORLD).with_inserted_attribute(Mesh::ATTRIBUTE_POSITION, p).with_inserted_attribute(Mesh::ATTRIBUTE_NORMAL, vec![[0.0f32, 1.0, 0.0]; n]).with_inserted_indices(Indices::U32(idx))) };
    let (strips, dots) = (make(CUTS, 160), make(1, MAX));
    let hs = [0, 1, 2].map(|_| buffers.add(ShaderBuffer::from(vec![[[0f32; 4]; 4]; MAX])));
    for (i, h) in hs.iter().enumerate() { commands.spawn((Mesh3d(if i == 2 { dots.clone() } else { strips.clone() }), MeshMaterial3d(mats.add(QuadMat { list: h.clone(), adds: i == 1, bias: i as f32 * 10.0 })), NoFrustumCulling, NotShadowCaster)); }
    commands.insert_resource(Buffers(hs));
}

fn clear(mut d: ResMut<Decals>, mut s: ResMut<Sparks>, time: Res<Time>) {
    d.paint.0.clear(); d.light.0.clear(); d.time = time.elapsed_secs(); s.now.clear(); s.ambient.clear(); let dt = time.delta_secs();
    for (p, left) in &mut s.list { *left -= dt; p.speed *= (-p.drag * dt).exp(); p.speed.y -= p.fall * dt; p.at += p.speed * dt; if p.at.y < 0.02 && p.speed.y < 0.0 { p.at.y = 0.02; p.speed.y *= -0.35; } }
    s.list.retain(|p| p.1 > 0.0);
}

fn upload(d: Res<Decals>, s: Res<Sparks>, b: Res<Buffers>, mut buffers: ResMut<Assets<ShaderBuffer>>, mut was: Local<[usize; 3]>) {
    let sparks: Vec<Quad> = s.visible().collect();
    for (i, list) in [&d.paint.0, &d.light.0, &sparks].into_iter().enumerate() {
        if list.is_empty() && was[i] == 0 { continue; } was[i] = list.len();
        let mut v: Vec<Quad> = list.iter().take(if i == 2 { MAX } else { 160 }).copied().collect(); v.resize(MAX, [[0.0; 4]; 4]);
        if let Some(mut x) = buffers.get_mut(&b.0[i]) { *x = ShaderBuffer::from(v); }
    }
}

pub struct QuadsPlugin;
impl Plugin for QuadsPlugin { fn build(&self, app: &mut App) { embedded_asset!(app, "quads.wesl"); app.init_resource::<Decals>().init_resource::<Sparks>().add_plugins(MaterialPlugin::<QuadMat>::default()).add_systems(Startup, setup).add_systems(First, clear.after(bevy::time::TimeSystems)).add_systems(PostUpdate, upload); } }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ambient_load_cannot_displace_projectiles_or_grow_the_gpu_batch() {
        let mut pool = Sparks::default();
        for _ in 0..2048 { pool.ambient(Spark::default()); }
        assert_eq!(pool.ambient.len(), 96);
        for i in 0..500 {
            pool.now.push(Spark { at: Vec3::X * i as f32, ..default() });
            pool.add(Spark::default());
        }
        let frame: Vec<_> = pool.visible().collect();
        assert_eq!(frame.len(), MAX);
        for (i, q) in frame.iter().take(500).enumerate() { assert_eq!(q[0][0], i as f32); }
    }
}

#[cfg(test)]
#[test]
fn clothing_does_not_recolour_status_or_team_signals() {
    let mut sparks = Sparks::default(); let mut decals = Decals::default();
    let original = LinearRgba::new(0.9, 0.25, 0.52, 0.43);
    let spark = Spark { color:original,..default() };
    sparks.now.push(spark.clone());
    skill_paint(Some(LinearRgba::rgb(0.0,0.0,1.2)),&mut sparks,&mut decals, |s,d| {
        s.ambient(spark.clone()); s.now.push(spark.clone()); s.add(spark);
        d.light.disc(Vec2::ZERO,1.0,original); d.paint.disc(Vec2::ZERO,1.0,original);
    });
    assert_eq!(sparks.now[0].color,original); assert_eq!(sparks.ambient[0].color,original);
    assert_eq!(sparks.now[1].color.red,0.0); assert_eq!(sparks.list[0].0.color.alpha,original.alpha);
    assert_eq!(decals.light.0[0][2][0],0.0); assert_eq!(decals.paint.0[0][2][0],original.red);
}
