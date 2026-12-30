//! Character viewer. `view` opens a window; `shot` renders off screen into a file and never touches the desktop.
use bevy::{
    app::ScheduleRunnerPlugin, camera::{ImageRenderTarget, RenderTarget}, core_pipeline::tonemapping::{DebandDither, Tonemapping}, input::mouse::{AccumulatedMouseMotion, AccumulatedMouseScroll},
    light::ShadowFilteringMethod, prelude::*, render::{render_resource::{TextureFormat, TextureUsages}, view::screenshot::{Screenshot, ScreenshotCaptured}}, text::FontSize, window::{ExitCondition, WindowResolution}, winit::{WinitPlugin, WinitSettings},
};
use stage::{StagePlugin, actor::{self, Actor, Playback}, look::{CELL, GroundMat, Lighting, Look, Mode}, rig::{self, View}, roster::{Gpu, Paths, Roster, Side}};
use std::path::PathBuf;

pub const HELP: &str = "zombie view <id[,id..]> [options]     window: look at characters, reloads when a .glb changes
zombie shot <id[,id..]> --out <file.png> [options]     off screen: writes one picture (several shots become a sheet)
  --clip attack            clip (default idle)          --frames 0,6,10   frames at 30/s, one shot each
  --all                    sheet: every clip, 8 frames per row, hit frames included
  --yaws 0,45,90           turn, one shot each          --star 1..5       size and line brightness
  --cam close|board|battle (ART.md section 2)           --mode normal|silhouette|gray
  --light moon|tower|back                               --mirror          flip left to right
  --stars 1,2,3,4,5        every named character once per star, side by side
  --size 1920x1080         size of one shot             --cols 6          columns of the sheet
  --zoom 1.5               further away (below 1: closer)
  --plain                  no text in the picture       ids: all, plants, zombies or a list";

#[derive(Clone, Copy, PartialEq, Debug)]
enum Cam { Close, Board, Battle }

#[derive(Resource, Clone)]
struct Opt { ids: Vec<String>, clip: String, frames: Vec<f32>, yaws: Vec<f32>, star: u8, cam: Cam, mode: Mode, light: Lighting, size: UVec2, cols: usize, out: Option<PathBuf>, all: bool, plain: bool, mirror: bool, zoom: f32, stars: Vec<u8> }

fn parse(args: &[String], paths: &Paths) -> Result<Opt, String> {
    let shot = args[0] == "shot";
    let mut o = Opt { ids: vec![], clip: "idle".into(), frames: vec![], yaws: vec![], star: 1, cam: Cam::Close, mode: Mode::Normal, light: Lighting::Moon, size: UVec2::ZERO, cols: 0, out: None, all: false, plain: false, mirror: false, zoom: 0.0, stars: vec![] };
    let mut it = args[1..].iter();
    let nums = |s: &str| s.split(',').map(|x| x.trim().parse::<f32>().map_err(|_| format!("not a number: {x}"))).collect::<Result<Vec<_>, _>>();
    while let Some(a) = it.next() {
        let mut val = || it.next().cloned().ok_or_else(|| format!("{a} needs a value"));
        match a.as_str() {
            "--clip" => o.clip = val()?, "--frames" | "--frame" => o.frames = nums(&val()?)?, "--yaws" | "--yaw" => o.yaws = nums(&val()?)?,
            "--star" => o.star = val()?.parse().ok().filter(|s| (1..=5).contains(s)).ok_or("--star takes 1 to 5")?,
            "--cam" => o.cam = match val()?.as_str() { "close" => Cam::Close, "board" => Cam::Board, "battle" => Cam::Battle, x => return Err(format!("unknown camera {x}")) },
            "--mode" => o.mode = match val()?.as_str() { "normal" => Mode::Normal, "silhouette" => Mode::Silhouette, "gray" => Mode::Gray, x => return Err(format!("unknown mode {x}")) },
            "--light" => o.light = match val()?.as_str() { "moon" => Lighting::Moon, "tower" => Lighting::Tower, "back" => Lighting::Back, x => return Err(format!("unknown light {x}")) },
            "--size" => { let v = val()?; let (w, h) = v.split_once('x').ok_or("--size takes 1920x1080")?; o.size = UVec2::new(w.parse().map_err(|_| "bad size")?, h.parse().map_err(|_| "bad size")?); }
            "--cols" => o.cols = val()?.parse().map_err(|_| "bad --cols")?, "--out" => o.out = Some(val()?.into()),
            "--stars" => { o.stars = nums(&val()?)?.into_iter().map(|x| (x as u8).clamp(1, 5)).collect(); } "--zoom" => o.zoom = val()?.parse().ok().filter(|z| (0.2..=5.0).contains(z)).ok_or("--zoom takes 0.2 to 5")?, "--all" => o.all = true, "--plain" => o.plain = true, "--mirror" => o.mirror = true,
            x if x.starts_with("--") => return Err(format!("unknown option {x}")),
            ids => o.ids.extend(ids.split(',').map(str::to_string)),
        }
    }
    if shot && o.out.is_none() { return Err("shot needs --out <file.png>".into()); }
    if !shot { o.out = None; }
    let known: Vec<(String, String)> = paths.art.as_ref().map(|a| cook::list(&a.join("out"))).unwrap_or_default().into_iter().map(|(s, i, _)| (s, i)).collect();
    o.ids = o.ids.iter().flat_map(|id| match id.as_str() { "all" => known.iter().map(|k| k.1.clone()).collect(), "plants" | "zombies" => known.iter().filter(|k| &k.0 == id).map(|k| k.1.clone()).collect(), _ => vec![id.clone()] }).collect();
    if o.ids.is_empty() { return Err("name at least one character".into()); }
    if !o.stars.is_empty() { let n = o.stars.len(); o.ids = o.ids.iter().flat_map(|i| std::iter::repeat_n(i.clone(), n)).collect(); }
    if o.zoom == 0.0 { o.zoom = if o.all && o.cam == Cam::Close { 1.45 } else { 1.0 }; }
    if o.size == UVec2::ZERO { o.size = match (shot, o.cam) { (false, _) => UVec2::new(1600, 900), (_, Cam::Close) if o.ids.len() > 1 => UVec2::new(1920, 720), (_, Cam::Close) if o.all => UVec2::new(300, 340), (_, Cam::Close) => UVec2::new(720, 800), _ => UVec2::new(1920, 1080) }; }
    Ok(o)
}

pub fn run(args: &[String]) -> i32 {
    let paths = Paths::find(); paths.prepare();
    let opt = match parse(args, &paths) { Ok(o) => o, Err(e) => { eprintln!("{e}\n\n{HELP}"); return 2; } };
    let off = opt.out.is_some();
    let mut app = App::new();
    let window = (!off).then(|| Window { title: "zombie viewer".into(), resolution: WindowResolution::new(opt.size.x, opt.size.y).with_scale_factor_override(1.0), ..default() });
    let base = DefaultPlugins.set(AssetPlugin { file_path: paths.data.to_string_lossy().into_owned(), ..default() })
        .set(WindowPlugin { primary_window: window, exit_condition: if off { ExitCondition::DontExit } else { ExitCondition::OnAllClosed }, ..default() })
        .set(bevy::pbr::PbrPlugin { gltf_enable_standard_materials: false, ..default() })
        .set(bevy::log::LogPlugin { filter: "warn,stage=info,client=info,zombie=info,wgpu=error".into(), ..default() });
    if off { app.add_plugins(base.disable::<WinitPlugin>()).add_plugins(ScheduleRunnerPlugin::run_loop(std::time::Duration::from_millis(1))); } else { app.add_plugins(base).insert_resource(WinitSettings::continuous()); }
    app.add_plugins(StagePlugin(paths)).insert_resource(Now { yaw: 0.0, turning: false, zoom: opt.zoom, label: String::new(), ids: opt.ids.clone(), ready: false, warm: 0 }).insert_resource(opt)
        .add_systems(Startup, setup).add_systems(Update, (gather, place, words).chain());
    if off { stage::roster::wait_for_gpu(&mut app); app.init_resource::<Shoot>().add_systems(Update, shoot.after(gather).before(place)); } else { app.add_systems(Update, (keys.before(place), bar.after(place))); }
    match app.run() { AppExit::Success => 0, AppExit::Error(c) => c.get() as i32 }
}

#[derive(Resource)]
struct Now { yaw: f32, turning: bool, zoom: f32, label: String, ids: Vec<String>, ready: bool, warm: u32 }
#[derive(Component)] struct Eye;
#[derive(Component)] struct Words;
#[derive(Component)] struct Seat(usize);
#[derive(Component)] struct Bar;
#[derive(Component)] struct Needle;
#[derive(Component)] struct Marks(String);
#[derive(Resource)] struct Target(Handle<Image>);

fn setup(mut commands: Commands, opt: Res<Opt>, server: Res<AssetServer>, look: ResMut<Look>, mut images: ResMut<Assets<Image>>, mut meshes: ResMut<Assets<Mesh>>, mut ground: ResMut<Assets<GroundMat>>, mut roster: ResMut<Roster>) {
    for id in &opt.ids { roster.want(id); }
    commands.spawn((Mesh3d(meshes.add(Plane3d::default().mesh().size(80.0, 80.0))), MeshMaterial3d(ground.add(GroundMat { stage: look.buffer.clone() }))));
    let mut cam = commands.spawn((Eye, Camera3d::default(), Msaa::Sample4, Tonemapping::None, DebandDither::Disabled, ShadowFilteringMethod::Gaussian, IsDefaultUiCamera, Transform::default()));
    if opt.out.is_some() {
        let mut t = Image::new_target_texture(opt.size.x, opt.size.y, TextureFormat::Rgba8UnormSrgb, None);
        t.texture_descriptor.usage |= TextureUsages::COPY_SRC;
        let h = images.add(t); cam.insert(RenderTarget::Image(ImageRenderTarget { handle: h.clone(), scale_factor: 1.0 })); commands.insert_resource(Target(h));
    }
    let face: Handle<Font> = server.load("fonts/NotoSansSC-Medium.ttf"); 
    let small = opt.size.x < 500;
    if !opt.plain { commands.spawn((Words, Text::new(""), TextFont { font: face.into(), font_size: FontSize::Px(if small { 15.0 } else { 20.0 }), ..default() }, TextColor(if opt.mode == Mode::Silhouette { Color::BLACK } else { Color::srgb(0.96, 0.91, 0.76) }), Node { position_type: PositionType::Absolute, left: px(if small { 8 } else { 18 }), top: px(if small { 5 } else { 12 }), ..default() })); }
    if opt.out.is_none() {
        commands.spawn((Bar, Node { position_type: PositionType::Absolute, left: percent(20), right: percent(20), bottom: px(34), height: px(10), ..default() }, BackgroundColor(Color::srgba(1.0, 1.0, 1.0, 0.16)), Marks(String::new())))
            .with_child((Needle, Node { position_type: PositionType::Absolute, width: px(3), top: px(-7), bottom: px(-7), ..default() }, BackgroundColor(Color::WHITE), ZIndex(5)));
    }
}

/// Spawns the characters when all of them are ready.
fn gather(mut commands: Commands, opt: Res<Opt>, mut now: ResMut<Now>, mut roster: ResMut<Roster>, mut look: ResMut<Look>, seats: Query<(Entity, &Actor), With<Seat>>, gpu: Res<Gpu>, mut exit: MessageWriter<AppExit>) {
    if now.ready { now.warm = if seats.iter().all(|s| s.1.complete) && gpu.shaders_pending() == 0 { now.warm + 1 } else { 0 }; return; }
    if opt.out.is_some() { let bad: Vec<String> = now.ids.iter().filter_map(|i| Some(format!("{i}: {}", roster.error(i)?))).collect(); if !bad.is_empty() { eprintln!("{}", bad.join("\n")); exit.write(AppExit::from_code(1)); return; } }
    for i in &now.ids { roster.want(i); }
    if !now.ids.iter().all(|i| roster.kit(i).is_some()) { return; }
    for s in &seats { commands.entity(s.0).despawn(); }
    for (n, id) in now.ids.iter().enumerate() {
        let Some(e) = actor::spawn(&mut commands, &roster, &mut look, id, opt.star, Transform::default()) else { eprintln!("too many characters"); break };
        commands.entity(e).insert(Seat(n));
    }
    now.ready = true; now.warm = 0;
}

/// Puts characters, camera and light where the current settings want them.
fn place(opt: Res<Opt>, now: Res<Now>, mut look: ResMut<Look>, mut seats: Query<(&Seat, &mut Actor, &mut Transform), Without<Eye>>, mut eye: Query<(&mut Transform, &mut Projection, &Camera), With<Eye>>, mut moon: Query<&mut bevy::light::CascadeShadowConfig>, mut slice: Local<f32>) {
    look.mode = opt.mode; look.lighting = opt.light;
    let count = seats.iter().count().max(1); let (mut tall, mut plants, mut zombies) = (0.6f32, 0, 0);
    let wide1 = 1.55 * actor::STAR_SIZE[opt.stars.iter().copied().max().unwrap_or(opt.star) as usize - 1].max(1.0);
    let mut at: [Option<Vec2>; 2] = [None; 2];
    for (s, mut a, mut t) in &mut seats {
        a.star = if opt.stars.is_empty() { opt.star } else { opt.stars[s.0 % opt.stars.len()] }; a.mirror = opt.mirror;
        tall = tall.max(a.kit.heights[a.star as usize - 1] * actor::STAR_SIZE[a.star as usize - 1]);
        let side = if a.kit.side == Side::Plants { 1.0 } else { -1.0 };
        let (p, base) = match opt.cam {
            Cam::Close => (Vec3::new((s.0 as f32 - (count - 1) as f32 / 2.0) * wide1, 0.0, 0.0), 35.0),
            _ => {
                let n = if side > 0.0 { plants += 1; plants - 1 } else { zombies += 1; zombies - 1 };
                let rows = play::sim::board::rows_from_middle();
                let row = (rows[n % rows.len()] - 1) as f32;
                let back = (n / rows.len()) as f32 * 2.0 + matches!(n % rows.len(), 1 | 2) as u32 as f32;
                let middle = play::sim::board::COLS as f32;
                (rig::cell(if side > 0.0 { middle - 2.0 - back } else { middle + 1.0 + back }, row), 90.0)
            }
        };
        t.translation = p; t.rotation = Quat::from_rotation_y((base * side + now.yaw).to_radians());
        at[(side < 0.0) as usize].get_or_insert(Vec2::new(p.x, p.z));
    }
    // each tower lights the first character of its side; close up, one pool covers the whole line
    for i in 0..2 {
        let close = opt.cam == Cam::Close;
        look.towers[i].at = if close { Vec2::ZERO } else { at[i].unwrap_or_default() };
        look.towers[i].radius = if close { count as f32 * 0.8 + 0.4 } else { 1.1 * CELL };
        look.towers[i].strength = if opt.light == Lighting::Tower && at[i].is_some() && !(close && i == 1 && at[0].is_some()) { 1.0 } else { 0.0 };
    }
    let Ok((mut t, mut pr, cam)) = eye.single_mut() else { return };
    let size = cam.logical_viewport_size().unwrap_or(opt.size.as_vec2());
    let view = match opt.cam {
        Cam::Board => rig::BOARD, Cam::Battle => rig::BATTLE,
        Cam::Close => { let fov = 26.0f32; let k = 2.0 * (fov / 2.0).to_radians().tan(); let high = tall * 1.42 / k; let wide = (count as f32 * wide1 + 0.5) / (k * size.x / size.y) * (size.x / size.y / (16.0 / 9.0)).min(1.0); View { pitch: 15.0, fov, distance: (high * (size.x / size.y / (16.0 / 9.0)).min(1.0)).max(wide), target: Vec3::new(0.0, tall * 0.5, 0.0), right: 0.0 } }
    };
    let (nt, np) = View { distance: view.distance * now.zoom, ..view }.place(size); *t = nt; *pr = np;
    let d = t.translation.distance(view.target); if (d - *slice).abs() > 0.05 { *slice = d; for mut m in &mut moon { *m = stage::look::shadow_slice(d); } }
}

fn words(opt: Res<Opt>, now: Res<Now>, roster: Res<Roster>, seats: Query<(&Seat, &Actor, &Playback)>, mut w: Query<&mut Text, With<Words>>) {
    let Ok(mut w) = w.single_mut() else { return };
    let text = if let Some(e) = now.ids.iter().find_map(|i| roster.error(i)) { format!("读取失败：{e}") } else if !now.ready { "载入中…".to_string() } else {
        seats.iter().find(|s| s.0.0 == 0).map_or(String::new(), |(_, a, p)| {
            let hits = a.kit.cues.hits.get(p.clip()).cloned().unwrap_or_default(); let f = p.frame().round(); let total = a.kit.clips.get(p.clip()).map_or(0.0, |c| c.frames);
            let hit = if hits.contains(&(f as u32)) { "  ●命中" } else { "" };
            if !now.label.is_empty() { return format!("{}{}{hit}", if now.ids.len() == 1 { format!("{} ", a.kit.id) } else { String::new() }, now.label); }
            let extra = if p.clip() == "ultimate" { format!("  循环 {:?}{}", a.kit.cues.loop_part.unwrap_or_default(), a.kit.cues.hold.map_or(String::new(), |h| format!("  待命 {h:?}"))) } else { String::new() };
            format!("{}  {} 面  {}★  {:?} {:?} {:?}\n{}  第 {f:.0} / {total:.0} 帧{hit}  命中 {hits:?}{extra}{}\n\n1–9 动作  空格 暂停  ←→ 逐帧  点击 出招（大招）  回车 收招\n拖动 转身  T 转台  滚轮 远近  C 镜头  M 剪影/灰度  L 灯光  S 星级  Tab 换角色  P 截图", now.ids.join(" "), a.kit.triangles[a.star as usize - 1], a.star, opt.cam, opt.mode, opt.light, p.clip(), if p.paused { "  已暂停" } else { "" })
        })
    };
    if w.0 != text { w.0 = text; }
}

const ORDER: [&str; 9] = ["idle", "move", "deploy", "attack", "hit", "cast", "ultimate", "death", "victory"];

#[allow(clippy::too_many_arguments)]
fn keys(mut commands: Commands, mut opt: ResMut<Opt>, mut now: ResMut<Now>, roster: Res<Roster>, keys: Res<ButtonInput<KeyCode>>, mouse: Res<ButtonInput<MouseButton>>, motion: Res<AccumulatedMouseMotion>, wheel: Res<AccumulatedMouseScroll>, time: Res<Time>, mut seats: Query<(&Actor, &mut Playback)>, mut dragged: Local<f32>) {
    const DIGITS: [KeyCode; 9] = [KeyCode::Digit1, KeyCode::Digit2, KeyCode::Digit3, KeyCode::Digit4, KeyCode::Digit5, KeyCode::Digit6, KeyCode::Digit7, KeyCode::Digit8, KeyCode::Digit9];
    for (i, k) in DIGITS.iter().enumerate() { if keys.just_pressed(*k) { for (a, mut p) in &mut seats { p.paused = false; p.play(&a.kit, ORDER[i], 0.1); } } }
    if keys.just_pressed(KeyCode::Space) { for (_, mut p) in &mut seats { p.paused = !p.paused; } }
    let step = keys.just_pressed(KeyCode::ArrowRight) as i32 - keys.just_pressed(KeyCode::ArrowLeft) as i32;
    if step != 0 { for (a, mut p) in &mut seats { let c = p.clip().to_string(); let f = p.frame().round() + step as f32; p.freeze_at(&a.kit, &c, f); } }
    if mouse.just_pressed(MouseButton::Left) { *dragged = 0.0; }
    if mouse.pressed(MouseButton::Left) { now.yaw += motion.delta.x * 0.4; *dragged += motion.delta.length(); }
    if mouse.just_released(MouseButton::Left) && *dragged < 5.0 { for (a, mut p) in &mut seats { p.tap(&a.kit); } }
    if keys.just_pressed(KeyCode::Enter) { for (a, mut p) in &mut seats { p.finish(&a.kit); } }
    for (a, mut p) in &mut seats { if p.done && !p.paused && p.clip() != "death" { p.play(&a.kit, "idle", 0.15); } }
    if keys.just_pressed(KeyCode::KeyT) { now.turning = !now.turning; }
    if now.turning { now.yaw += time.delta_secs() * 40.0; }
    now.zoom = (now.zoom * (1.0 - wheel.delta.y * 0.08)).clamp(0.3, 3.0);
    if keys.just_pressed(KeyCode::KeyC) { opt.cam = match opt.cam { Cam::Close => Cam::Board, Cam::Board => Cam::Battle, Cam::Battle => Cam::Close }; now.zoom = 1.0; now.yaw = 0.0; }
    if keys.just_pressed(KeyCode::KeyM) { opt.mode = match opt.mode { Mode::Normal => Mode::Silhouette, Mode::Silhouette => Mode::Gray, Mode::Gray => Mode::Normal }; }
    if keys.just_pressed(KeyCode::KeyL) { opt.light = match opt.light { Lighting::Moon => Lighting::Tower, Lighting::Tower => Lighting::Back, Lighting::Back => Lighting::Moon }; }
    if keys.just_pressed(KeyCode::KeyS) { opt.star = opt.star % 5 + 1; }
    if keys.just_pressed(KeyCode::Tab) {
        let all: Vec<String> = roster.ids().map(|x| x.0.to_string()).collect();
        let i = all.iter().position(|x| x == &now.ids[0]).map_or(0, |i| (i + 1) % all.len()); now.ids = vec![all[i].clone()]; now.ready = false;
    }
    if keys.just_pressed(KeyCode::KeyP) {
        let f = std::env::temp_dir().join(format!("zombie-{}-{}.png", now.ids[0], std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs())));
        info!("screenshot: {}", f.display()); commands.spawn(Screenshot::primary_window()).observe(bevy::render::view::screenshot::save_to_disk(f));
    }
}

/// Timeline: hit frames as yellow marks, looping part green, waiting part blue.
fn bar(mut commands: Commands, mut bars: Query<(Entity, &mut Marks), With<Bar>>, mut needle: Query<&mut Node, With<Needle>>, old: Query<Entity, With<OldMark>>, seats: Query<(&Seat, &Actor, &Playback)>) {
    let (Ok((e, mut m)), Some((_, a, p)), Ok(mut n)) = (bars.single_mut(), seats.iter().find(|s| s.0.0 == 0), needle.single_mut()) else { return };
    let len = a.kit.clips.get(p.clip()).map_or(1.0, |c| c.frames.max(1.0)); n.left = percent(p.frame() / len * 100.0);
    let key = format!("{} {} {}", a.kit.id, a.kit.generation, p.clip()); if m.0 == key { return; } m.0 = key;
    for o in &old { commands.entity(o).despawn(); }
    let mut add = |from: f32, to: f32, c: Color, up: f32| { let id = commands.spawn((OldMark, Node { position_type: PositionType::Absolute, left: percent(from / len * 100.0), width: if to > from { percent((to - from) / len * 100.0) } else { px(4) }, top: px(-up), bottom: px(-up), ..default() }, BackgroundColor(c))).id(); commands.entity(e).add_child(id); };
    if p.clip() == "ultimate" { for (s, c) in [(a.kit.cues.loop_part, Color::srgba(0.45, 0.85, 0.45, 0.45)), (a.kit.cues.hold, Color::srgba(0.45, 0.7, 1.0, 0.45))] { if let Some((x, y)) = s { add(x as f32, y as f32, c, 0.0); } } }
    for h in a.kit.cues.hits.get(p.clip()).into_iter().flatten() { add(*h as f32, *h as f32, Color::srgb(1.0, 0.8, 0.25), 4.0); }
}
#[derive(Component)] struct OldMark;

#[derive(Clone)] struct Shot { clip: String, frame: f32, yaw: f32 }
#[derive(Resource, Default)] struct Shoot { list: Vec<Shot>, at: usize, wait: u32, busy: bool, got: Vec<image::RgbaImage>, t0: Option<std::time::Instant> }

fn plan(opt: &Opt, a: &Actor) -> (Vec<Shot>, usize) {
    let yaws = if opt.yaws.is_empty() { vec![0.0] } else { opt.yaws.clone() };
    if opt.all {
        let mut v: Vec<Shot> = (0..8).map(|i| Shot { clip: "idle".into(), frame: 0.0, yaw: i as f32 * 45.0 }).collect();
        for c in ORDER { let Some(k) = a.kit.clips.get(c) else { continue };
            let mut f: Vec<f32> = (0..8).map(|i| (k.frames * i as f32 / 7.0).round()).collect();
            // move the nearest sample onto each hit frame
            for h in a.kit.cues.hits.get(c).into_iter().flatten().take(3) { let h = *h as f32; let i = (0..8).min_by(|x, y| (f[*x] - h).abs().total_cmp(&(f[*y] - h).abs())).unwrap(); f[i] = h; }
            v.extend(f.into_iter().map(|frame| Shot { clip: c.into(), frame, yaw: yaws[0] })); }
        return (v, if opt.cols > 0 { opt.cols } else { 8 });
    }
    let frames = if opt.frames.is_empty() { vec![0.0] } else { opt.frames.clone() };
    let v: Vec<Shot> = yaws.iter().flat_map(|y| frames.iter().map(|f| Shot { clip: opt.clip.clone(), frame: *f, yaw: *y })).collect();
    let cols = if opt.cols > 0 { opt.cols } else if yaws.len() > 1 && frames.len() > 1 { frames.len() } else { v.len().min(6) }; (v, cols)
}

fn shoot(mut commands: Commands, opt: Res<Opt>, mut now: ResMut<Now>, mut s: ResMut<Shoot>, target: Res<Target>, mut seats: Query<(&Seat, &Actor, &mut Playback)>, mut exit: MessageWriter<AppExit>) {
    let t0 = *s.t0.get_or_insert_with(std::time::Instant::now);
    if t0.elapsed().as_secs() > 120 { eprintln!("gave up after 120 s"); exit.write(AppExit::from_code(1)); return; }
    if !now.ready || now.warm < 12 || s.busy { return; }
    let first = seats.iter().find(|x| x.0.0 == 0).map(|x| plan(&opt, x.1)); let Some((list, cols)) = first else { return };
    if s.list.is_empty() { if let Some(b) = list.iter().find(|q| !seats.iter().all(|x| x.1.kit.clips.contains_key(&q.clip))) { eprintln!("clip {} is missing", b.clip); exit.write(AppExit::from_code(1)); return; } s.list = list; }
    if s.got.len() == s.list.len() {
        let (w, h) = (opt.size.x, opt.size.y); let n = s.got.len(); let rows = n.div_ceil(cols);
        let mut sheet = image::RgbaImage::new(w * cols.min(n) as u32, h * rows as u32);
        for (i, im) in s.got.iter().enumerate() { image::imageops::replace(&mut sheet, im, ((i % cols) as u32 * w) as i64, ((i / cols) as u32 * h) as i64); }
        let out = opt.out.as_ref().unwrap(); if let Some(d) = out.parent() { let _ = std::fs::create_dir_all(d); }
        match sheet.save(out) { Ok(()) => { println!("{} ({}x{}, {} shots, {:.1} s)", out.display(), sheet.width(), sheet.height(), n, t0.elapsed().as_secs_f32()); exit.write(AppExit::Success); } Err(e) => { eprintln!("{}: {e}", out.display()); exit.write(AppExit::from_code(1)); } }
        s.busy = true; return;
    }
    let q = s.list[s.at].clone();
    if s.wait == 0 { now.yaw = q.yaw; now.label = format!("{} {:.0}{}", q.clip, q.frame, if q.yaw != 0.0 { format!("  {:.0}°", q.yaw) } else { String::new() }); for (_, a, mut p) in &mut seats { p.freeze_at(&a.kit, &q.clip, q.frame); } }
    s.wait += 1;
    // pose, transforms, extraction and drawing take a few frames to reach the picture
    if s.wait == 5 { s.busy = true; commands.spawn(Screenshot::image(target.0.clone())).observe(|e: On<ScreenshotCaptured>, mut s: ResMut<Shoot>| {
        if let Ok(d) = e.image.clone().try_into_dynamic() { s.got.push(d.to_rgba8()); } s.at += 1; s.wait = 0; s.busy = false; }); }
}
