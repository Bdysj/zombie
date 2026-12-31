//! Characters on disk -> characters ready to appear.
//! cook (worker thread) -> load (worker threads) -> upload (a few MB per frame) -> ready once the GPU has every mesh and texture.
//! Nothing is shown before "ready", so a character never appears in pieces and loading never costs a frame.
use crate::look::{CharMat, Look};
use bevy::{
    asset::{LoadContext, RenderAssetUsages}, gltf::{Gltf, GltfLoaderSettings, GltfMaterial, GltfMesh, GltfSkinnedMeshBoundsPolicy, extensions::{ErasedGltfExtensionHandler, GltfExtensionHandler, GltfExtensionHandlers}},
    pbr::PreparedMaterial, prelude::*, render::{Render, RenderApp, RenderSystems, erased_render_asset::ErasedRenderAssets, mesh::RenderMesh, render_asset::{RenderAssetBytesPerFrame, RenderAssets}, render_resource::PipelineCache},
    tasks::{AsyncComputeTaskPool, Task, block_on, poll_once}, world_serialization::WorldAsset,
};
use std::{collections::{BTreeMap, HashMap}, path::{Path, PathBuf}, sync::{Arc, Mutex}, time::SystemTime};

pub const UPLOAD_PER_FRAME: usize = 4_000_000;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Side { Plants, Zombies }
impl Side { pub fn folder(self) -> &'static str { match self { Side::Plants => "plants", Side::Zombies => "zombies" } } }

/// Where files live. In the shipped game only `data` exists; while developing, `art` is watched as well.
#[derive(Clone, Debug, Resource)]
pub struct Paths { pub data: PathBuf, pub art: Option<PathBuf> }

/// Finder may launch without HOME. Never resolve user files relative to the launch directory.
#[cfg(target_os = "macos")]
pub fn application_support() -> Option<PathBuf> {
    std::env::home_dir().filter(|p| p.is_absolute()).map(|p| p.join("Library/Application Support"))
}

impl Paths {
    pub fn find() -> Paths {
        if let Some(d) = std::env::var_os("ZOMBIE_DATA") { return Paths { data: d.into(), art: None }; }
        let beside = std::env::current_exe().ok().and_then(|e| Some(e.parent()?.join("data")));
        if let Some(d) = beside.filter(|d| d.is_dir()) { return Paths { data: d, art: None }; }
        if cfg!(feature = "ship") { let here = std::env::current_exe().ok().and_then(|e| Some(e.parent()?.to_path_buf())).unwrap_or_default(); return Paths { data: here.join(if cfg!(target_os = "macos") { "../Resources/data" } else { "data" }), art: None }; }
        let native = Path::new(env!("CARGO_MANIFEST_DIR")).ancestors().nth(2).unwrap().to_path_buf();
        let art = native.parent().unwrap().join("art");
        Paths { data: native.join("cooked").join(cook::VERSION), art: art.is_dir().then_some(art) }
    }
    /// On macOS the signed bundle is read-only. The editor publishes to Application Support.
    /// Select each override independently so editing a skin never changes battle rules.
    pub fn setting(&self, name: &str) -> PathBuf {
        #[cfg(all(target_os = "macos", feature = "ship"))]
        if let Some(support) = application_support() {
            let user = support.join("NightGardenConsoleWorkshop").join(name);
            if user.try_exists().unwrap_or(true) { return user; }
        }
        self.data.with_file_name(name)
    }
    /// The first file that is not there, if any.
    pub fn missing(&self) -> Option<String> { ["fonts/NotoSansSC-Medium.ttf", "arena/board.glb", "arena/tower-plants.glb"].into_iter().chain(self.art.is_none().then_some("plants/pea.glb")).find(|f| !self.data.join(f).is_file()).map(|f| format!("data/{f}")) }
    /// Development only: brings the fonts next to the cooked files.
    pub fn prepare(&self) {
        let Some(art) = &self.art else { return };
        for n in cook::ARENA { let src = art.join("out/arena").join(format!("{n}.glb")); if src.exists() && let Err(e) = cook::cook_file(&src, &self.data.join("arena").join(format!("{n}.glb")), true) { eprintln!("{e}"); } }
        let newer = |a: &Path, b: &Path| { let t = |p: &Path| std::fs::metadata(p).and_then(|m| m.modified()).ok(); t(b).is_none() || t(a) > t(b) };
        for (from, name, kind) in [("ui/fonts", "fonts", "ttf"), ("ui/out/icons", "icons", "png"), ("ui/out/portraits", "portraits", "png")] {
            let _ = std::fs::create_dir_all(self.data.join(name));
            for e in std::fs::read_dir(art.join(from)).into_iter().flatten().flatten() { let to = self.data.join(name).join(e.file_name()); if e.path().extension().is_some_and(|x| x == kind) && newer(&e.path(), &to) { let _ = std::fs::copy(e.path(), to); } }
        }
    }
}

#[test]
fn packaged_assets_are_read_only() {
    let root = std::env::temp_dir().join(format!("garden-roster-{}", std::process::id()));
    std::fs::create_dir(&root).unwrap();
    let paths = Paths { data: root.join("data"), art: None };
    paths.prepare();
    assert!(!paths.data.exists());
    std::fs::remove_dir(root).unwrap();
}

/// `<id>.cues.json`: frames at 30 per second.
#[derive(Clone, Default, Debug)]
pub struct Cues { pub hits: HashMap<String, Vec<u32>>, pub loop_part: Option<(u32, u32)>, pub hold: Option<(u32, u32)>, /** Every other named stretch of frames: ("cast", "windup") and so on. */ pub parts: HashMap<(String, String), (u32, u32)> }
impl Cues {
    pub fn read(path: &Path) -> Result<Cues, String> {
        let text = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
        let v: serde_json::Value = serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))?;
        let pair = |v: &serde_json::Value| Some((v.get(0)?.as_u64()? as u32, v.get(1)?.as_u64()? as u32));
        let mut c = Cues { loop_part: pair(&v["ultimate"]["loop"]), hold: pair(&v["ultimate"]["hold"]), ..default() };
        for (clip, d) in v.as_object().into_iter().flatten() {
            for (k, p) in d.as_object().into_iter().flatten() { if k != "hits" && let Some(p) = pair(p) { c.parts.insert((clip.clone(), k.clone()), p); } }
            if let Some(h) = d["hits"].as_array() { c.hits.insert(clip.clone(), h.iter().filter_map(|x| x.as_u64()).map(|x| x as u32).collect()); }
        }
        Ok(c)
    }
}

#[derive(Clone, Debug)]
pub struct Clip { pub nodes: [AnimationNodeIndex; 2], pub frames: f32 }

/// Everything needed to put one kind of character on the field.
pub struct Kit {
    pub id: String, pub side: Side, /** Metres and triangles by star, before the size of the star. */ pub heights: [f32; 5], pub triangles: [u32; 5],
    pub scene: Handle<WorldAsset>, pub graph: Handle<AnimationGraph>, pub clips: HashMap<String, Clip>, pub cues: Cues,
    pub materials: HashMap<AssetId<GltfMaterial>, [Handle<CharMat>; 2]>,
    pub generation: u32,
    _gltf: Handle<Gltf>,
}

struct Cooked { path: String, heights: [f32; 5], triangles: [u32; 5], cues: Cues }
enum Step { Idle, Cook(Task<Result<Cooked, String>>), Load(Cooked, Handle<Gltf>), Upload(Kit, Vec<AssetId<Mesh>>), Done }
struct Entry { side: Side, step: Step, kit: Option<Arc<Kit>>, error: Option<String>, stamp: Option<SystemTime>, generation: u32 }

#[derive(Resource)]
pub struct Roster { paths: Paths, entries: BTreeMap<String, Entry>, wanted: Vec<String>, next_look: f32, hot: Vec<PathBuf> }
impl Roster {
    fn new(paths: Paths) -> Roster {
        let mut entries = BTreeMap::new();
        for side in [Side::Plants, Side::Zombies] {
            let dirs = [paths.art.as_ref().map(|a| a.join("out").join(side.folder())), Some(paths.data.join(side.folder()))];
            for e in dirs.into_iter().flatten().filter_map(|d| std::fs::read_dir(d).ok()).flatten().flatten() {
                let p = e.path();
                if p.extension().is_some_and(|x| x == "glb") { entries.entry(p.file_stem().unwrap().to_string_lossy().into_owned()).or_insert(Entry { side, step: Step::Idle, kit: None, error: None, stamp: None, generation: 0 }); }
            }
        }
        Roster { paths, entries, wanted: vec![], next_look: 0.0, hot: vec![] }
    }
    pub fn ids(&self) -> impl Iterator<Item = (&str, Side)> { self.entries.iter().map(|(k, e)| (k.as_str(), e.side)) }
    /// Asks for a character. Order of asking is order of loading.
    pub fn want(&mut self, id: &str) { if self.entries.contains_key(id) && !self.wanted.iter().any(|w| w == id) { self.wanted.push(id.into()); } }
    pub fn kit(&self, id: &str) -> Option<&Arc<Kit>> { self.entries.get(id)?.kit.as_ref() }
    pub fn error(&self, id: &str) -> Option<&str> { match self.entries.get(id) { None => Some("no such character in art/out"), Some(e) => e.error.as_deref() } }
    pub fn settled(&self) -> bool { self.wanted.iter().all(|w| self.entries.get(w).is_some_and(|e| matches!(e.step, Step::Done))) }
    fn source(&self, id: &str, side: Side) -> Option<PathBuf> { self.paths.art.as_ref().map(|a| a.join("out").join(side.folder()).join(format!("{id}.glb"))).filter(|p| p.exists()) }
}
impl Drop for Roster { fn drop(&mut self) { for p in &self.hot { let _ = std::fs::remove_file(p); } } }

/// Runs on a worker thread.
fn cook_one(id: String, side: Side, paths: Paths, src: Option<PathBuf>, generation: u32) -> Result<Cooked, String> {
    let mut rel = format!("{}/{id}.glb", side.folder());
    if let Some(src) = &src {
        if generation == 0 { cook::cook_file(src, &paths.data.join(&rel), true)?; }
        else {
            // a changed file gets a new name, so characters still on screen keep their old one
            rel = format!("hot/{id}-{}-{generation}.glb", std::process::id());
            let to = paths.data.join(&rel);
            std::fs::create_dir_all(to.parent().unwrap()).map_err(|e| e.to_string())?;
            std::fs::write(&to, cook::cook_glb(&std::fs::read(src).map_err(|e| e.to_string())?, false)?).map_err(|e| e.to_string())?;
        }
    }
    let file = paths.data.join(&rel);
    let bytes = std::fs::read(&file).map_err(|e| format!("{}: {e}", file.display()))?;
    let (j, _) = cook::split_glb(&bytes)?;
    let (mut heights, mut triangles) = ([0f32; 5], [0u32; 5]);
    for n in j["nodes"].as_array().into_iter().flatten() { let Some(m) = n["mesh"].as_u64() else { continue };
        for p in j["meshes"][m as usize]["primitives"].as_array().into_iter().flatten() { for star in 0..5 { if !crate::actor::worn(n["name"].as_str().unwrap_or(""), star as u8 + 1) { continue; }
            heights[star] = heights[star].max(j["accessors"][p["attributes"]["POSITION"].as_u64().unwrap_or(0) as usize]["max"][1].as_f64().unwrap_or(1.0) as f32);
            triangles[star] += j["accessors"][p["indices"].as_u64().unwrap_or(0) as usize]["count"].as_u64().unwrap_or(0) as u32 / 3;
        } } }
    let cue_src = src.as_ref().map(|s| s.with_extension("cues.json")).unwrap_or_else(|| file.with_extension("cues.json"));
    let cues = Cues::read(&cue_src)?;
    if src.is_some() && generation == 0 { let _ = std::fs::copy(&cue_src, file.with_extension("cues.json")); }
    Ok(Cooked { path: rel, heights, triangles, cues })
}

/// The render world answers one question per frame: are these meshes and materials on the GPU, and are all shaders built?
#[derive(Default)]
struct Asked { meshes: Vec<AssetId<Mesh>>, mats: Vec<AssetId<CharMat>>, ready: bool, shaders_pending: usize }
#[derive(Resource, Clone, Default)]
pub struct Gpu(Arc<Mutex<Asked>>);
impl Gpu { pub fn shaders_pending(&self) -> usize { self.0.lock().unwrap().shaders_pending } }
fn answer(gpu: Res<Gpu>, meshes: Res<RenderAssets<RenderMesh>>, mats: Res<ErasedRenderAssets<PreparedMaterial>>, pipes: Res<PipelineCache>) {
    let mut a = gpu.0.lock().unwrap();
    a.ready = !a.meshes.is_empty() && a.meshes.iter().all(|m| meshes.get(*m).is_some()) && a.mats.iter().all(|m| mats.get(m.untyped()).is_some());
    a.shaders_pending = pipes.waiting_pipelines().count();
}

#[allow(clippy::too_many_arguments)]
fn advance(mut r: ResMut<Roster>, look: Res<Look>, gpu: Res<Gpu>, server: Res<AssetServer>, gltfs: Res<Assets<Gltf>>, gmeshes: Res<Assets<GltfMesh>>, gmats: Res<Assets<GltfMaterial>>, clips: Res<Assets<AnimationClip>>, mut graphs: ResMut<Assets<AnimationGraph>>, mut mats: ResMut<Assets<CharMat>>, time: Res<Time<Real>>) {
    let r = &mut *r;
    // changed files, looked at twice a second
    if r.paths.art.is_some() && time.elapsed_secs() > r.next_look {
        r.next_look = time.elapsed_secs() + 0.5;
        for id in r.wanted.clone() {
            let side = r.entries[&id].side;
            let now = r.source(&id, side).and_then(|p| std::fs::metadata(p).ok()?.modified().ok());
            let e = r.entries.get_mut(&id).unwrap();
            if matches!(e.step, Step::Done) && now.is_some() && now != e.stamp && SystemTime::now().duration_since(now.unwrap()).is_ok_and(|d| d.as_millis() > 400) { e.generation += 1; e.step = Step::Idle; info!("{id} changed on disk, reloading"); }
        }
    }
    // one character at a time: steady frames matter more than the last tenth of a second of loading
    let Some(id) = r.wanted.iter().find(|w| !matches!(r.entries[*w].step, Step::Done)).cloned() else { return };
    let side = r.entries[&id].side; let src = r.source(&id, side); let paths = r.paths.clone();
    let e = r.entries.get_mut(&id).unwrap();
    let mut fail = None;
    match std::mem::replace(&mut e.step, Step::Done) {
        Step::Idle => { e.stamp = src.as_ref().and_then(|p| std::fs::metadata(p).ok()?.modified().ok()); let (i, g) = (id.clone(), e.generation); e.step = Step::Cook(AsyncComputeTaskPool::get().spawn(async move { cook_one(i, side, paths, src, g) })); }
        Step::Cook(mut t) => match block_on(poll_once(&mut t)) {
            None => e.step = Step::Cook(t),
            Some(Err(x)) => fail = Some(x),
            Some(Ok(c)) => {
                if c.path.starts_with("hot/") { r.hot.push(paths.data.join(&c.path)); }
                let h = server.load_builder().with_settings(|s: &mut GltfLoaderSettings| {
                    s.load_meshes = RenderAssetUsages::RENDER_WORLD; s.load_materials = RenderAssetUsages::RENDER_WORLD; s.load_cameras = false; s.load_lights = false;
                    s.skinned_mesh_bounds_policy = Some(GltfSkinnedMeshBoundsPolicy::NoFrustumCulling);
                }).load::<Gltf>(c.path.clone());
                e.step = Step::Load(c, h);
            }
        },
        Step::Load(c, h) => {
            if let bevy::asset::LoadState::Failed(x) = server.load_state(&h) { fail = Some(x.to_string()); }
            else if !server.is_loaded_with_dependencies(&h) { e.step = Step::Load(c, h); }
            else {
                let g = gltfs.get(&h).unwrap();
                let mut graph = AnimationGraph::new(); let root = graph.root; let mut table = HashMap::new();
                for (name, clip) in &g.named_animations {
                    let nodes = [graph.add_clip(clip.clone(), 1.0, root), graph.add_clip(clip.clone(), 1.0, root)];
                    table.insert(name.to_string(), Clip { nodes, frames: (clips.get(clip).map_or(0.0, |c| c.duration()) * 30.0).round() });
                }
                let mut materials = HashMap::new();
                for m in &g.materials {
                    let s = gmats.get(m).unwrap();
                    let mut make = |mirror| mats.add(CharMat { base: s.base_color_texture.clone().unwrap_or(look.white.clone()), normal: s.normal_map_texture.clone().unwrap_or(look.flat.clone()), orm: s.metallic_roughness_texture.clone().unwrap_or(look.white.clone()), glow: s.emissive_texture.clone().unwrap_or(look.black.clone()), stage: look.buffer.clone(), mirror });
                    materials.insert(m.id(), [make(false), make(true)]);
                }
                let meshes: Vec<AssetId<Mesh>> = g.meshes.iter().filter_map(|m| gmeshes.get(m)).flat_map(|m| m.primitives.iter().map(|p| p.mesh.id())).collect();
                *gpu.0.lock().unwrap() = Asked { meshes: meshes.clone(), mats: materials.values().flatten().map(|m| m.id()).collect(), ready: false, shaders_pending: 0 };
                let kit = Kit { id: id.clone(), side, heights: c.heights, triangles: c.triangles, scene: g.scenes[0].clone(), graph: graphs.add(graph), clips: table, cues: c.cues, materials, generation: e.generation, _gltf: h };
                e.step = Step::Upload(kit, meshes);
            }
        }
        Step::Upload(kit, meshes) => {
            if gpu.0.lock().unwrap().ready { for want in ["idle", "attack", "hit", "death"] { if !kit.clips.contains_key(want) { warn!("{id}: clip {want} is missing"); } } e.kit = Some(Arc::new(kit)); e.error = None; }
            else { e.step = Step::Upload(kit, meshes); }
        }
        Step::Done => {}
    }
    if let Some(x) = fail { error!("{id}: {x}"); e.error = Some(x); }
}

/// Remembers which painted material a mesh uses; the actor code attaches the real one.
#[derive(Component, Reflect, Clone)]
#[reflect(Component)]
pub struct Painted(pub Handle<GltfMaterial>);
#[derive(Clone)]
struct Mark;
impl GltfExtensionHandler for Mark {
    fn dyn_clone(&self) -> Box<dyn ErasedGltfExtensionHandler> { Box::new(self.clone()) }
    fn on_spawn_mesh_and_material(&mut self, lc: &mut LoadContext<'_>, _: &bevy::gltf::gltf::Primitive, _: &bevy::gltf::gltf::Mesh, _: &bevy::gltf::gltf::Material, e: &mut EntityWorldMut, label: &str) {
        let h = lc.get_label_handle::<GltfMaterial>(label.to_string()); e.insert(Painted(h));
    }
}

/// For runs without a window: nothing else makes the CPU wait for the GPU, and queued frames would fill the memory.
pub fn wait_for_gpu(app: &mut App) {
    app.sub_app_mut(RenderApp).add_systems(Render, (|d: Res<bevy::render::renderer::RenderDevice>| { let _ = d.poll(bevy::render::render_resource::PollType::wait_indefinitely()); }).in_set(RenderSystems::Cleanup));
}

pub struct RosterPlugin(pub Paths);
impl Plugin for RosterPlugin {
    fn build(&self, app: &mut App) {
        let gpu = Gpu::default();
        app.insert_resource(self.0.clone()).insert_resource(Roster::new(self.0.clone())).insert_resource(gpu.clone()).insert_resource(RenderAssetBytesPerFrame::new(UPLOAD_PER_FRAME)).register_type::<Painted>().add_systems(PreUpdate, advance);
        app.world_mut().resource_mut::<GltfExtensionHandlers>().0.write_blocking().push(Box::new(Mark));
        app.sub_app_mut(RenderApp).insert_resource(gpu).add_systems(Render, answer.in_set(RenderSystems::Cleanup));
    }
}
