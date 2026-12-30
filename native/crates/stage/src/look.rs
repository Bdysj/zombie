//! Materials and lights. One storage buffer holds the lights and the per-character values, so all
//! characters of a kind share a material and still glow, flash or grey out on their own.
use bevy::{
    asset::embedded_asset, light::DirectionalLightShadowMap, mesh::{MeshTag, MeshVertexBufferLayoutRef}, pbr::{MaterialPipeline, MaterialPipelineKey}, prelude::*, reflect::TypePath,
    render::{render_resource::{AsBindGroup, FrontFace, RenderPipelineDescriptor, SpecializedMeshPipelineError}, storage::ShaderBuffer}, shader::ShaderRef,
};

pub const MAX_UNITS: usize = 160;
const HEAD: usize = 20;
pub const CELL: f32 = 1.3;

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub struct CharKey(bool);
impl From<&CharMat> for CharKey { fn from(m: &CharMat) -> Self { CharKey(m.mirror) } }

#[derive(Asset, TypePath, AsBindGroup, Clone)]
#[bind_group_data(CharKey)]
pub struct CharMat {
    #[texture(0)] #[sampler(1)] pub base: Handle<Image>,
    #[texture(2)] pub normal: Handle<Image>,
    #[texture(3)] pub orm: Handle<Image>,
    #[texture(4)] pub glow: Handle<Image>,
    #[storage(5, read_only)] pub stage: Handle<ShaderBuffer>,
    /** For characters drawn with a negative X scale: the visible side of a triangle is the other one. */
    pub mirror: bool,
}
impl Material for CharMat {
    fn fragment_shader() -> ShaderRef { "embedded://stage/char.wesl".into() }
    fn specialize(_: &MaterialPipeline, d: &mut RenderPipelineDescriptor, _: &MeshVertexBufferLayoutRef, key: MaterialPipelineKey<Self>) -> Result<(), SpecializedMeshPipelineError> {
        if key.bind_group_data.0 { d.primitive.front_face = FrontFace::Cw; }
        Ok(())
    }
}

#[derive(Asset, TypePath, AsBindGroup, Clone)]
pub struct GroundMat { #[storage(0, read_only)] pub stage: Handle<ShaderBuffer> }
impl Material for GroundMat { fn fragment_shader() -> ShaderRef { "embedded://stage/ground.wesl".into() } fn enable_shadows() -> bool { false } }

/// Everything whose light is already in its picture. `shadows`: characters throw their shadow on it.
#[derive(Asset, TypePath, AsBindGroup, Clone)]
#[bind_group_data(BakedKey)]
pub struct BakedMat { #[texture(0)] #[sampler(1)] pub base: Handle<Image>, #[storage(2, read_only)] pub stage: Handle<ShaderBuffer>, pub shadows: bool }
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub struct BakedKey(bool);
impl From<&BakedMat> for BakedKey { fn from(m: &BakedMat) -> Self { BakedKey(m.shadows) } }
impl Material for BakedMat {
    fn fragment_shader() -> ShaderRef { "embedded://stage/baked.wesl".into() }
    fn enable_shadows() -> bool { false }
    fn specialize(_: &MaterialPipeline, d: &mut RenderPipelineDescriptor, _: &MeshVertexBufferLayoutRef, key: MaterialPipelineKey<Self>) -> Result<(), SpecializedMeshPipelineError> {
        if key.bind_group_data.0 && let Some(f) = &mut d.fragment { f.shader_defs.push("MOVING_SHADOWS".into()); } Ok(())
    }
}

/// The visible cone of one tower light. Draw it on `cone_mesh()`; `apex` is the crystal, w = 0 or 1 picks the main light of a side, 2 to 5 a side lamp.
#[derive(Asset, TypePath, AsBindGroup, Clone)]
pub struct BeamMat { #[storage(0, read_only)] pub stage: Handle<ShaderBuffer>, #[uniform(1)] pub apex: Vec4 }
impl Material for BeamMat {
    fn vertex_shader() -> ShaderRef { "embedded://stage/beam.wesl".into() }
    fn fragment_shader() -> ShaderRef { "embedded://stage/beam.wesl".into() }
    fn alpha_mode(&self) -> AlphaMode { AlphaMode::Add }
    fn enable_prepass() -> bool { false }
    fn enable_shadows() -> bool { false }
    fn specialize(_: &MaterialPipeline, d: &mut RenderPipelineDescriptor, layout: &MeshVertexBufferLayoutRef, _: MaterialPipelineKey<Self>) -> Result<(), SpecializedMeshPipelineError> {
        d.vertex.buffers = vec![layout.0.get_layout(&[Mesh::ATTRIBUTE_POSITION.at_shader_location(0)])?]; Ok(())
    }
}
pub fn cone_mesh() -> Mesh {
    use bevy::{asset::RenderAssetUsages, mesh::{Indices, PrimitiveTopology}};
    const N: u32 = 48; let mut p = Vec::new(); let mut i = Vec::new();
    for k in 0..=N { let a = k as f32 / N as f32 * std::f32::consts::TAU; for y in 0..=6 { p.push([a.cos(), y as f32 / 6.0, a.sin()]); } }
    for k in 0..N { for y in 0..6 { let a = k * 7 + y; i.extend([a, a + 1, a + 7, a + 7, a + 1, a + 8]); } }
    let n = p.len(); Mesh::new(PrimitiveTopology::TriangleList, RenderAssetUsages::RENDER_WORLD).with_inserted_attribute(Mesh::ATTRIBUTE_POSITION, p).with_inserted_attribute(Mesh::ATTRIBUTE_NORMAL, vec![[0.0f32, 1.0, 0.0]; n]).with_inserted_indices(Indices::U32(i))
}

#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub enum Mode { #[default] Normal, Silhouette, Gray }

#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub enum Lighting { #[default] Moon, Tower, Back }

/// One tower light: a circle on the ground. `strength` 0 turns it off.
#[derive(Clone, Copy, Debug)]
pub struct Tower { pub at: Vec2, pub radius: f32, pub strength: f32, pub color: LinearRgba }

/// What each character adds to the shared paint. Written by the game, read by the shader through `MeshTag`.
#[derive(Clone, Copy, Debug, Default)]
pub struct UnitLook { pub glow: f32, pub flash: f32, pub gray: f32, /** Light from inside: 0 none, below 1 it still fills, 1 the whole body. */ pub full: f32, pub tint: [f32; 4], /** Its colour, and how high above the ground it reaches. */ pub aura: [f32; 4], /** Cracks burnt into the skin: the colour of their light, and how far they have run, 0 to 1. */ pub crack: [f32; 4], pub palette: [[f32; 4]; 5] }

#[derive(Resource)]
pub struct Look {
    pub buffer: Handle<ShaderBuffer>,
    pub mode: Mode,
    pub lighting: Lighting,
    pub towers: [Tower; 2],
    /** Lights of the side towers: upper and lower of the plants, then of the zombies. */ pub lamps: [Tower; 4],
    pub units: Vec<UnitLook>,
    free: Vec<u32>,
    pub white: Handle<Image>, pub black: Handle<Image>, pub flat: Handle<Image>,
}
impl Look {
    /// Paint without a picture, for simple shapes: one colour, how rough, how much metal, how much it glows.
    pub fn plain(&self, images: &mut Assets<Image>, c: Srgba, rough: f32, metal: f32, glow: f32) -> CharMat {
        use bevy::{asset::RenderAssetUsages, render::render_resource::{Extent3d, TextureDimension, TextureFormat}};
        let b = |v: f32| (v.clamp(0.0, 1.0) * 255.0) as u8; let mut px = |p: [u8; 4], f| images.add(Image::new_fill(Extent3d { width: 1, height: 1, depth_or_array_layers: 1 }, TextureDimension::D2, &p, f, RenderAssetUsages::RENDER_WORLD));
        CharMat { base: px([b(c.red), b(c.green), b(c.blue), 255], TextureFormat::Rgba8UnormSrgb), normal: self.flat.clone(), orm: px([255, b(rough), b(metal), 255], TextureFormat::Rgba8Unorm), glow: px([b(c.red * glow), b(c.green * glow), b(c.blue * glow), 255], TextureFormat::Rgba8UnormSrgb), stage: self.buffer.clone(), mirror: false }
    }
    /// A place in the per-character table; `None` when all are taken.
    pub fn take(&mut self) -> Option<MeshTag> { let i = self.free.pop()?; self.units[i as usize] = UnitLook::default(); Some(MeshTag::new(i)) }
    pub fn give_back(&mut self, i: u32) { if !self.free.contains(&i) { self.free.push(i); } }
}

#[derive(Component)]
pub struct Moon;

/// The shadow map covers only the depth around the board, so its texels stay small and shadows start at the feet.
pub fn shadow_slice(distance: f32) -> bevy::light::CascadeShadowConfig {
    let deep = (distance * 0.42).clamp(2.5, 10.0);
    bevy::light::CascadeShadowConfigBuilder { num_cascades: 1, minimum_distance: (distance - deep).max(0.1), first_cascade_far_bound: distance + deep, maximum_distance: distance + deep, ..default() }.build()
}

/// Direction towards the light, colour (already multiplied by strength), warm fill, sky, earth.
fn set(l: Lighting) -> (Vec3, Vec3, Vec3, Vec3, Vec3) {
    match l {
        // behind the garden, high on the left
        Lighting::Moon | Lighting::Tower => (Vec3::new(-0.52, 0.86, -0.36), Vec3::new(0.86, 1.02, 1.42), Vec3::new(0.98, 0.78, 0.56), Vec3::new(0.30, 0.36, 0.54), Vec3::new(0.24, 0.19, 0.20)),
        Lighting::Back => (Vec3::new(-0.15, 0.45, -0.88), Vec3::new(1.05, 1.25, 1.75), Vec3::new(0.22, 0.18, 0.14), Vec3::new(0.24, 0.29, 0.44), Vec3::new(0.17, 0.14, 0.16)),
    }
}

fn setup(mut commands: Commands, mut buffers: ResMut<Assets<ShaderBuffer>>, mut images: ResMut<Assets<Image>>) {
    use bevy::{asset::RenderAssetUsages, render::render_resource::{Extent3d, TextureDimension, TextureFormat}};
    let mut px = |c: [u8; 4], f| images.add(Image::new_fill(Extent3d { width: 1, height: 1, depth_or_array_layers: 1 }, TextureDimension::D2, &c, f, RenderAssetUsages::RENDER_WORLD));
    let (white, black, flat) = (px([255, 200, 0, 255], TextureFormat::Rgba8Unorm), px([0, 0, 0, 255], TextureFormat::Rgba8UnormSrgb), px([128, 128, 255, 255], TextureFormat::Rgba8Unorm));
    let off = |c: Srgba| Tower { at: Vec2::ZERO, radius: 1.0, strength: 0.0, color: c.into() };
    commands.insert_resource(Look {
        buffer: buffers.add(ShaderBuffer::from(vec![[0f32; 4]; HEAD + MAX_UNITS * 9])), lamps: [Tower { at: Vec2::ZERO, radius: 0.01, strength: 0.0, color: LinearRgba::WHITE }; 4], mode: Mode::Normal, lighting: Lighting::Moon,
        towers: [off(Srgba::rgb_u8(0xFF, 0xF3, 0xC9)), off(Srgba::rgb_u8(0xD9, 0xC8, 0xFF))],
        units: vec![UnitLook::default(); MAX_UNITS], free: (0..MAX_UNITS as u32).rev().collect(), white, black, flat,
    });
    commands.spawn((Moon, DirectionalLight { shadow_maps_enabled: true, shadow_normal_bias: 0.9, shadow_depth_bias: 0.012, ..default() }, shadow_slice(crate::rig::BOARD.distance), Transform::default()));
}

/// The game can pull back for narrow screens and side panels. Track the actual
/// intersection with the ground, not the nominal distance of the full-board view.
fn follow_shadows(
    camera: Query<&Transform, With<crate::pointer::GameEye>>,
    mut moon: Query<&mut bevy::light::CascadeShadowConfig, With<Moon>>,
    mut last: Local<f32>,
) {
    let Ok(eye) = camera.single() else { return };
    let distance = eye.translation.y / -eye.forward().y;
    if distance.is_finite() && distance > 0.0 && (distance - *last).abs() > 0.05 {
        for mut config in &mut moon { *config = shadow_slice(distance); }
        *last = distance;
    }
}

pub(crate) fn upload(look: Res<Look>, time: Res<Time>, mut buffers: ResMut<Assets<ShaderBuffer>>, mut moon: Query<&mut Transform, With<Moon>>) {
    let (dir, moon_c, fill_c, sky, earth) = set(look.lighting); let dir = dir.normalize(); let fill = Vec3::new(0.32, 0.42, 0.85).normalize();
    let v3 = |v: Vec3, w: f32| [v.x, v.y, v.z, w];
    let tw = |t: &Tower| [t.at.x, t.at.y, t.radius, t.strength]; let tc = |t: &Tower| [t.color.red * 1.15, t.color.green * 1.15, t.color.blue * 1.15, 1.0];
    let mode = match look.mode { Mode::Normal => 0.0, Mode::Silhouette => 1.0, Mode::Gray => 2.0 };
    let mut d = Vec::with_capacity(HEAD + MAX_UNITS * 9);
    d.extend([v3(dir, 0.0), v3(moon_c, 0.0), v3(fill, 0.0), v3(fill_c, 0.0), v3(sky, 0.0), v3(earth, 0.0), tw(&look.towers[0]), tc(&look.towers[0]), tw(&look.towers[1]), tc(&look.towers[1]), [mode, time.elapsed_secs(), 0.0, 0.0], [0.0; 4]]);
    d.extend(look.lamps.iter().map(tw)); d.extend(look.lamps.iter().map(tc));
    for u in &look.units { d.push([u.glow, u.flash, u.gray, u.full]); d.push(u.tint); d.push(u.aura); d.push(u.crack); d.extend(u.palette); }
    if let Some(mut b) = buffers.get_mut(&look.buffer) { *b = ShaderBuffer::from(d); }
    for mut t in &mut moon { let want = Transform::from_translation(dir).looking_at(Vec3::ZERO, Vec3::Y); if t.rotation.angle_between(want.rotation) > 1e-4 { *t = want; } }
}

pub struct LookPlugin;
impl Plugin for LookPlugin {
    fn build(&self, app: &mut App) {
        embedded_asset!(app, "char.wesl");
        embedded_asset!(app, "ground.wesl");
        embedded_asset!(app, "beam.wesl");
        embedded_asset!(app, "baked.wesl");
        app.insert_resource(DirectionalLightShadowMap { size: 2048 })
            .insert_resource(ClearColor(Color::linear_rgb(0.012, 0.015, 0.026)))
            .add_plugins((MaterialPlugin::<CharMat>::default(), MaterialPlugin::<GroundMat>::default(), MaterialPlugin::<BeamMat>::default(), MaterialPlugin::<BakedMat>::default()))
            .add_systems(PreStartup, setup)
            .add_systems(Update, follow_shadows.after(crate::pointer::Flow::Camera))
            .add_systems(PostUpdate, upload);
    }
}
