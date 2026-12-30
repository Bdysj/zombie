//! Runs the match. `play` opens a window; `film` plays off screen and saves pictures; `bench` measures frames in a window.
use bevy::{
    app::ScheduleRunnerPlugin, camera::{ImageRenderTarget, RenderTarget}, core_pipeline::tonemapping::{DebandDither, Tonemapping}, light::ShadowFilteringMethod, prelude::*,
    render::{render_resource::{TextureFormat, TextureUsages}, view::screenshot::{Screenshot, ScreenshotCaptured}}, text::FontSize, time::TimeUpdateStrategy, window::{ExitCondition, PresentMode, WindowResolution}, winit::{WinitPlugin, WinitSettings},
};
use play::{Happened, PlayPlugin, Session, field::FieldPlugin, sim::{MatchEvent, Phase, Side, board::Tower}};
use stage::{StagePlugin, pointer::{Flow, GameEye}, roster::{Gpu, Paths, Roster}};
use std::{path::PathBuf, time::Duration};

#[path = "workbench.rs"]
pub(crate) mod workbench;

pub const HELP: &str = "zombie [play] [--side plants|zombies] [--seed 7] [--auto] [--size 1920x1080]
zombie workbench --lab <absolute.json> [--out <images> --at 1,2,3] [--size 1280x720]
zombie film --out <folder> [--at 3,5.5,8] [--lobby-rooms 0..8] [--nights 2] [--seed 7] [--size 1920x1080]     off screen, both sides by computer;
    one picture per listed second of match time, or without --at at every important moment; prints the story of the match
zombie bench [--units 20] [--free]     frame times in a window; do not touch the machine meanwhile";

#[derive(Resource, Clone)]
struct Opt { side: Side, seed: u64, auto: bool, size: UVec2, out: Option<PathBuf>, at: Vec<f32>, nights: u8, units: usize, free: bool, gpu: bool, msaa: u32, lock: Option<u32>, hiccup: bool, again: u32, fresh: bool, minutes: f32, fail: f32, monitor: usize, put: Vec<(Side, String, u8, u8, u8)>, light_on: Option<String>, lobby_rooms: Option<u8> }

fn parse(args: &[String]) -> Result<Opt, String> {
    let mut o = Opt { side: Side::Plants, seed: std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(7, |d| d.as_nanos() as u64), auto: false, size: UVec2::ZERO, out: None, at: vec![], nights: 1, units: 20, free: false, gpu: false, msaa: 2, lock: None, hiccup: false, again: 0, fresh: false, minutes: 0.0, fail: 0.0, monitor: 0, put: vec![], light_on: None, lobby_rooms: None }; let mut it = args.iter();
    while let Some(a) = it.next() {
        let mut val = || it.next().cloned().ok_or_else(|| format!("{a} needs a value"));
        match a.as_str() {
            "--lobby-rooms" => {
                o.lobby_rooms = Some(val()?.parse::<u8>().ok().filter(|&n| n <= 8).ok_or("--lobby-rooms takes 0..8")?);
            }
            "--side" => o.side = match val()?.as_str() { "plants" => Side::Plants, "zombies" => Side::Zombies, x => return Err(format!("unknown side {x}")) },
            "--light-on" => o.light_on = Some(val()?), "--seed" => o.seed = val()?.parse().map_err(|_| "bad --seed")?, "--auto" => o.auto = true, "--free" => { o.free = true; o.lock = Some(0); } "--gpu" => o.gpu = true, "--hiccup" => o.hiccup = true, "--put" => o.put = val()?.split(',').map(|p| { let w: Vec<&str> = p.split('/').collect(); let n = |i: usize| w.get(i).and_then(|x| x.parse::<u8>().ok()); Some((if *w.first()? == "p" { Side::Plants } else { Side::Zombies }, w.get(1)?.to_string(), n(2)?, n(3)?, n(4)?)) }).collect::<Option<_>>().ok_or("--put takes p/pea/3/2/4,z/normal/1/1/4 (side/id/star/column/row)")?, "--new" => o.fresh = true, "--again" => o.again = val()?.parse().map_err(|_| "bad --again")?, "--minutes" => o.minutes = val()?.parse().map_err(|_| "bad --minutes")?, "--fail-after" => o.fail = val()?.parse().map_err(|_| "bad --fail-after")?, "--monitor" => o.monitor = val()?.parse().map_err(|_| "bad --monitor")?, "--lock" => o.lock = Some(val()?.parse().map_err(|_| "bad --lock")?), "--msaa" => o.msaa = val()?.parse().map_err(|_| "bad --msaa")?, "--units" => o.units = val()?.parse().map_err(|_| "bad --units")?, "--out" => o.out = Some(val()?.into()), "--nights" => o.nights = val()?.parse().map_err(|_| "bad --nights")?,
            "--at" => o.at = val()?.split(',').map(|x| x.parse::<f32>().map_err(|_| format!("bad time {x}"))).collect::<Result<_, _>>()?,
            "--size" => { let v = val()?; let (w, h) = v.split_once('x').ok_or("--size takes 1920x1080")?; o.size = UVec2::new(w.parse().map_err(|_| "bad size")?, h.parse().map_err(|_| "bad size")?); }
            x => return Err(format!("unknown option {x}")),
        }
    }
    Ok(o)
}

pub fn run(mode: &str, args: &[String]) -> i32 {
    let mut opt = match parse(args) { Ok(o) => o, Err(e) => { eprintln!("{e}\n\n{HELP}"); return 2; } };
    if opt.lobby_rooms.is_some() && mode != "film" { return 2; }
    let soak = mode == "soak"; let play = mode == "play" || soak; if soak { opt.auto = true; } if play { crate::shell::start(opt.again); } let full = opt.size == UVec2::ZERO; if full { opt.size = if play { UVec2::new(1280, 720) } else { UVec2::new(1920, 1080) }; }
    // Do not silently run a different ruleset if a published file is corrupt.
    #[cfg(all(target_os = "macos", feature = "ship"))]
    let location: Result<PathBuf, String> = Ok(Paths::find().setting("garden.json"));
    #[cfg(not(all(target_os = "macos", feature = "ship")))]
    let location = std::env::current_exe().map_err(|e| e.to_string());
    let loaded = location.and_then(|p| play::configure_garden(p.parent().ok_or("找不到游戏目录")?));
    if let Err(reason) = loaded {
        crate::shell::tell(&format!("战斗配置无法载入：{reason}\n请通过管理中心校验并重新发布，或还原原版 garden.json。"));
        return 1;
    }
    let film = mode == "film"; let bench = mode == "bench"; if bench { opt.auto = true; } if film { opt.auto = true; if opt.out.is_none() { eprintln!("film needs --out <folder>"); return 2; } }
    let paths = Paths::find(); paths.prepare(); if let Some(lost) = paths.missing() { crate::shell::tell(&format!("游戏文件不完整，缺少：{lost}\n\n请把整个文件夹一起复制，不要只复制程序。")); return 1; } let mut app = App::new();
    let window = (!film).then(|| Window { title: "夜光花园".into(), resolution: WindowResolution::new(opt.size.x, opt.size.y), present_mode: if opt.free { PresentMode::AutoNoVsync } else { PresentMode::AutoVsync }, ime_enabled: false, decorations: !bench, focused: !bench && !soak, position: if soak { WindowPosition::Centered(bevy::window::MonitorSelection::Index(opt.monitor)) } else if bench { WindowPosition::At(IVec2::ZERO) } else { WindowPosition::Automatic }, ..default() });
    let base = DefaultPlugins.set(AssetPlugin { file_path: paths.data.to_string_lossy().into_owned(), ..default() })
        .set(WindowPlugin { primary_window: window, exit_condition: if film { ExitCondition::DontExit } else { ExitCondition::OnAllClosed }, ..default() })
        .set(bevy::pbr::PbrPlugin { gltf_enable_standard_materials: false, ..default() })
        .set(bevy::log::LogPlugin { filter: "warn,stage=info,play=info,zombie=info,wgpu=error,bevy_render::renderer=info".into(), custom_layer: crate::shell::layer, ..default() });
    if film { app.add_plugins(base.disable::<WinitPlugin>()).add_plugins(ScheduleRunnerPlugin::run_loop(Duration::ZERO)).insert_resource(TimeUpdateStrategy::ManualDuration(Duration::from_nanos(16_666_667))); }
    else { app.add_plugins(base).insert_resource(WinitSettings::continuous()); }
    app.add_plugins((StagePlugin(paths), PlayPlugin { seed: opt.seed, me: opt.side, auto: opt.auto }, FieldPlugin)).insert_resource(Hold(true)).insert_resource(ui::screen::Loading)
        .add_systems(Startup, setup).add_systems(First, hold).add_systems(Update, (story, words).in_set(Flow::Field));
    if let Some(n) = opt.lobby_rooms {
        // Deterministic layout fixture only; never query a real network in film mode.
        let rooms = (1..=n).map(|i| std::net::SocketAddrV4::new([192, 168, 100, 200 + i].into(), play::lan::PORT)).collect();
        app.insert_resource(ui::screen::LobbyPreview(rooms));
    }
    if film { stage::roster::wait_for_gpu(&mut app); app.init_resource::<Film>().add_systems(Last, shoot).add_systems(PreUpdate, (scene, light_on)); } if !bench { app.add_plugins(ui::ScreenPlugin); }
    if !film { app.add_plugins(stage::pace::PacePlugin(opt.lock)); } if bench { crate::bench::witness(&mut app); if opt.hiccup { app.add_systems(Update, crate::bench::hiccup); } }
    if bench && opt.gpu { app.add_plugins(bevy::render::diagnostic::RenderDiagnosticsPlugin); }
    if bench { app.insert_resource(crate::bench::Bench::new(opt.units, opt.out.as_ref().map(|o| o.join("bench.png")))).add_systems(Update, (crate::bench::fill, crate::bench::stir, crate::bench::measure).chain().after(Flow::Field)).add_systems(First, |mut s: ResMut<Session>| s.paused = true); }
    app.insert_resource(bevy::render::error_handler::RenderErrorHandler(|e, main, _| {
        // out of memory and lost devices cannot be repaired in place, because meshes live only on the GPU: start again and go on with the saved match
        crate::shell::note(&format!("render error {:?}", e.ty)); crate::shell::revive("render error"); main.write_message(AppExit::error()); bevy::render::error_handler::RenderErrorPolicy::StopRendering
    }));
    if play && !opt.auto && opt.again == 0 { app.insert_resource(ui::screen::AskToGoOn(false)); }
    if play { app.add_systems(Last, keep); if !soak && !opt.fresh || opt.again > 0 { app.add_systems(PreStartup, |mut commands: Commands, mut s: ResMut<Session>, opt: Res<Opt>| {
        // failing again right after going on: the moment itself may be the cause, so take the beginning of the night instead
        let now = crate::shell::save_file(); let night = now.with_extension("night"); for f in if opt.again >= 2 { vec![night] } else { vec![now, night] } { if let Ok(b) = std::fs::read(&f) { let ok = s.restore(&b); crate::shell::note(&format!("saved match {}: {}, night {}, {:?}, {} steps", f.display(), if ok { "goes on" } else { "not usable" }, s.game.night, s.game.phase, s.ticks)); if ok { if opt.again == 0 { commands.insert_resource(ui::screen::AskToGoOn(true)); } break; } } }
    }); } }
    if soak { app.insert_resource(Soak { until: opt.minutes * 60.0, next: 0.0, matches: 0, slow: 0, frames: 0, worst: 0.0 }).add_systems(Update, wear.after(Flow::Field)); }
    if !film {
        app.add_systems(Startup, |windows: Query<Entity, With<Window>>, _main: bevy::ecs::system::NonSendMarker| {
            bevy::winit::WINIT_WINDOWS.with_borrow(|native| {
                for entity in &windows {
                    if let Some(window) = native.get_window(entity) {
                        let pixels = include_bytes!("../../../console/branding/garden.rgba");
                        window.set_window_icon(winit::window::Icon::from_rgba(pixels.to_vec(),64,64).ok());
                    }
                }
            });
        });
    }
    if play && !soak { app.insert_resource(ui::screen::Memory(crate::shell::save_file().with_file_name("learnt.txt"))); }
    if play { app.add_systems(Startup, move |mut w: Query<&mut Window>| if full && !soak { for mut w in &mut w { w.set_maximized(true); } }).add_systems(Update, big_screen); }
    app.insert_resource(opt); let end = app.run(); crate::shell::note(&format!("end: {end:?}"));
    match end { AppExit::Success => 0, AppExit::Error(c) => { if play { crate::shell::revive("ended with an error"); crate::shell::tell("画面出错了，需要关闭。\n\n请重新打开；如果反复出现，请更新显卡驱动。"); } c.get() as i32 } }
}

/// Writes the running match to disk about once a second, on another thread; a finished match leaves nothing behind.
fn keep(s: Res<Session>, h: Res<Hold>, mut last: Local<(u64, usize, u8)>, mut night: Local<u8>, mut left: Local<f32>, time: Res<Time<Real>>, screen: Res<ui::screen::Screen>, lan: Res<play::lan::Lan>) {
    // Before even considering deletion at Game Over, make sure this is a chosen solo match.
    if screen.asking || s.game.mode.online || !matches!(lan.status(), play::lan::LanStatus::Idle) { return; }
    *left -= time.delta_secs(); if h.0 || *left > 0.0 { return; } *left = 1.0; let file = crate::shell::save_file();
    if s.phase() == Phase::Over { let _ = std::fs::remove_file(file.with_extension("night")); let _ = std::fs::remove_file(file); return; }
    let me = &s.game.players[s.me.i()]; let now = (s.ticks, me.units.len() * 64 + me.hand.len() * 8 + me.moves as usize, me.light as u8); if *last == now { return; } *last = now;
    let bytes = s.save(); let first = *night != s.game.night && s.phase() == Phase::Plan; if first { *night = s.game.night; }
    // a temporary name first, so a crash while writing cannot spoil the old save
    bevy::tasks::IoTaskPool::get().spawn(async move { for (f, on) in [(file.with_extension("night"), first), (file, true)] { let tmp = f.with_extension(if first { "tmp1" } else { "tmp" }); if on && std::fs::write(&tmp, &bytes).is_ok() { let _ = std::fs::rename(tmp, f); } } }).detach();
}

#[derive(Resource)] struct Soak { until: f32, next: f32, matches: u32, slow: u32, frames: u32, worst: f32 }
/// `soak`: the game plays itself in a real window, match after match, and notes memory twice a minute.
#[allow(clippy::too_many_arguments)]
fn wear(mut k: ResMut<Soak>, s: Res<Session>, mut order: MessageWriter<play::Order>, time: Res<Time<Real>>, opt: Res<Opt>, gpu: Res<bevy::render::renderer::RenderDevice>, mut exit: MessageWriter<AppExit>, mut over: Local<f32>, bodies: Query<(), With<play::field::Body>>, all: Query<()>) {
    let t = time.elapsed_secs(); let ms = time.delta_secs() * 1000.0; k.frames += 1; if t > 5.0 { if ms > 33.4 { k.slow += 1; } k.worst = k.worst.max(ms); }
    if s.phase() == Phase::Over { *over += time.delta_secs(); if *over > 3.0 { *over = 0.0; k.matches += 1; order.write(play::Order::Restart(s.me)); } }
    if t > k.next { k.next = t + 30.0; let m = memory(); let i = gpu.wgpu_device().get_internal_counters(); let line = format!("soak {:6.0}s matches {} night {} private {} MB, video {} MB, bodies {} entities {} | frames {} over33ms {} worst {:.0} ms | buffers {} textures {} bindgroups {}", t, k.matches, s.game.night, m.0, m.1, bodies.iter().count(), all.iter().count(), k.frames, k.slow, k.worst, i.hal.buffers.read(), i.hal.textures.read(), i.hal.bind_groups.read()); crate::shell::note(&line); println!("{line}"); k.worst = 0.0; }
    if opt.fail > 0.0 && t > opt.fail && opt.again == 0 { crate::shell::note("soak: losing the device on purpose"); gpu.wgpu_device().destroy(); }
    if k.until > 0.0 && t > k.until { crate::shell::note("soak finished"); println!("soak finished"); exit.write(AppExit::Success); }
}
/// Private memory of the program and what it keeps on the graphics card, in MB.
#[cfg(windows)]
fn memory() -> (u64, u64) {
    #[repr(C)] #[derive(Default)] struct Pmc { cb: u32, faults: u32, sizes: [usize; 9] }
    #[link(name = "kernel32")] unsafe extern "system" { fn GetCurrentProcess() -> isize; fn K32GetProcessMemoryInfo(p: isize, m: *mut Pmc, n: u32) -> i32; }
    let mut m = Pmc { cb: size_of::<Pmc>() as u32, ..Default::default() };
    // SAFETY: the struct is PROCESS_MEMORY_COUNTERS_EX and its size is passed along.
    let ok = unsafe { K32GetProcessMemoryInfo(GetCurrentProcess(), &mut m, m.cb) } != 0; (if ok { m.sizes[8] as u64 >> 20 } else { 0 }, 0)
}
#[cfg(not(windows))]
fn memory() -> (u64, u64) { (0, 0) }

/// F11 or Alt+Enter: whole screen and back.
fn big_screen(keys: Res<ButtonInput<KeyCode>>, mut w: Query<&mut Window>) {
    use bevy::window::{MonitorSelection, WindowMode}; let alt = keys.pressed(KeyCode::AltLeft) || keys.pressed(KeyCode::AltRight);
    if keys.just_pressed(KeyCode::F11) || (alt && keys.just_pressed(KeyCode::Enter)) { for mut w in &mut w { w.mode = if matches!(w.mode, WindowMode::Windowed) { WindowMode::BorderlessFullscreen(MonitorSelection::Current) } else { WindowMode::Windowed }; } }
}

#[derive(Resource)] struct Target(Handle<Image>);
#[derive(Component)] struct Words;
/// The match waits until every character is on the GPU and every shader is built, so the first second is smooth too.
#[derive(Resource)] struct Hold(bool);

fn setup(mut commands: Commands, opt: Res<Opt>, server: Res<AssetServer>, mut images: ResMut<Assets<Image>>, mut s: ResMut<Session>, bench: Option<Res<crate::bench::Bench>>, gpu: Res<bevy::render::renderer::RenderAdapter>) {
    s.paused = true;
    // not every card can do 2x; all can do 4x
    let can = |n: u32| [TextureFormat::Rgba8UnormSrgb, TextureFormat::Bgra8UnormSrgb, TextureFormat::Depth32Float].iter().all(|f| gpu.get_texture_format_features(*f).flags.sample_count_supported(n)); let msaa = if can(opt.msaa) { opt.msaa } else { 4 };
    let mut cam = commands.spawn((GameEye, Camera3d::default(), Msaa::from_samples(msaa), Tonemapping::None, DebandDither::Disabled, ShadowFilteringMethod::Gaussian, IsDefaultUiCamera, Transform::from_xyz(0.0, 14.7, 17.2).looking_at(Vec3::new(0.0, 0.0, 0.9), Vec3::Y)));
    if opt.out.is_some() && bench.is_none() { let mut t = Image::new_target_texture(opt.size.x, opt.size.y, TextureFormat::Rgba8UnormSrgb, None); t.texture_descriptor.usage |= TextureUsages::COPY_SRC; let h = images.add(t); cam.insert(RenderTarget::Image(ImageRenderTarget { handle: h.clone(), scale_factor: 1.0 })); commands.insert_resource(Target(h)); }
    let face: Handle<Font> = server.load("fonts/NotoSansSC-Medium.ttf");
    if opt.out.is_none() {
        let logo = image::load_from_memory(include_bytes!("../../../console/branding/garden.png")).unwrap();
        let handle = images.add(Image::from_dynamic(logo, true, Default::default()));
        commands.spawn((Words, GlobalZIndex(300), BackgroundColor(Color::srgb(0.043,0.082,0.119)),
            Node {position_type:PositionType::Absolute,width:percent(100),height:percent(100),flex_direction:FlexDirection::Column,align_items:AlignItems::Center,justify_content:JustifyContent::Center,row_gap:px(20),..default()}))
            .with_children(|p| {
                p.spawn((ImageNode::new(handle), Node { width:px(108),height:px(108),..default() }));
                for (text,size) in [("夜 光 花 园",34.0),("正在准备战场与角色…",18.0)] {
                    p.spawn((Text::new(text),TextFont { font:face.clone().into(),font_size:FontSize::Px(size),..default() },TextColor(Color::srgb(0.96,0.91,0.76))));
                }
            });
    }
}
#[derive(Component)] struct Sample;
/// Shows one tiny copy of every kind while loading, so that all shaders for characters are built before the first real one appears.
#[allow(clippy::too_many_arguments)]
fn hold(mut commands: Commands, mut h: ResMut<Hold>, arena: Res<play::scenery::Scenery>, roster: Res<Roster>, gpu: Res<Gpu>, mut s: ResMut<Session>, mut calm: Local<u32>, mut look: ResMut<stage::look::Look>, samples: Query<(Entity, &stage::actor::Actor), With<Sample>>, mut done: Local<bool>) {
    if !h.0 || !roster.settled() || !arena.ready { return; }
    if !*done { *done = true; let ids: Vec<String> = roster.ids().filter(|(i, _)| roster.kit(i).is_some()).map(|(i, _)| i.to_string()).collect(); for (n, id) in ids.iter().enumerate() { if let Some(e) = stage::actor::spawn(&mut commands, &roster, &mut look, id, 1, Transform::from_xyz(n as f32 * 0.02, 0.3, 0.9).with_scale(Vec3::splat(0.004))) { commands.entity(e).insert(Sample); } } return; }
    *calm = if samples.iter().all(|x| x.1.complete) && gpu.shaders_pending() == 0 { *calm + 1 } else { 0 };
    if *calm > 20 { for (e, _) in &samples { commands.entity(e).despawn(); } h.0 = false; s.paused = false; commands.remove_resource::<ui::screen::Loading>(); }
}

/// Loading text; the interface of the ui crate shows everything else.
fn words(mut commands: Commands, h: Res<Hold>, w: Query<Entity, With<Words>>) { if !h.0 { for e in &w { commands.entity(e).despawn(); } } }

/// The match in words, for checking pictures against facts.
fn story(mut inbox: MessageReader<Happened>, s: Res<Session>, film: Option<ResMut<Film>>, opt: Res<Opt>) {
    let Some(mut f) = film else { return }; let secs = s.ticks as f32 / 30.0; let _ = &opt;
    let name = |n: u16| s.game.battle.as_ref().and_then(|b| b.units.get(n as usize)).map_or("?".to_string(), |u| format!("{}{}★", u.kind.zh(), u.star));
    for Happened(e) in inbox.read() { use play::sim::Event as E; let line = match *e {
        MatchEvent::NightBegins { night } => format!("night {night} begins"), MatchEvent::Revealed => "revealed".into(), MatchEvent::TowerHit { side, tower, from, to } => format!("tower {side:?} {} {from} -> {to}", match tower { Tower::Upper => "upper", Tower::Lower => "lower", Tower::Main => "main" }),
        MatchEvent::Fight(E::Death { unit, by, .. }) => format!("{} falls, by {}", name(unit), by.map_or("dawn".into(), name)), MatchEvent::Fight(E::End { winner }) => format!("fight ends, winner {winner:?}"), MatchEvent::Fight(E::LineCrossed { unit, .. }) => format!("{} crosses the line", name(unit)), MatchEvent::Fight(E::ChargeEnd { unit, rammed: Some(r) }) => format!("{} rams {}", name(unit), name(r)),
        MatchEvent::Over { winner } => format!("match over, winner {winner:?}"), _ => continue };
        println!("{secs:7.2}s  {line}"); if opt.at.is_empty() && matches!(e, MatchEvent::Revealed | MatchEvent::TowerHit { .. } | MatchEvent::Fight(E::Death { .. } | E::ChargeEnd { .. } | E::LineCrossed { .. })) { let at = secs + 0.12; if f.queue.last().is_none_or(|q| at - q > 0.35) { f.queue.push(at); } }
    }
}

/// `--light-on normal`: the own light follows the first living enemy of that kind, to film what pointing at him looks like.
fn light_on(mut s: ResMut<Session>, opt: Res<Opt>) {
    let Some(id) = &opt.light_on else { return }; let me = s.me;
    let at = s.battle().and_then(|b| b.units.iter().find(|u| u.side != me && u.up() && u.kind.id() == id.as_str()).map(|u| u.pos)); s.force_aim = at;
}
#[derive(Resource, Default)] struct Film { queue: Vec<f32>, next: usize, busy: bool, stop: bool, idle: u32 }
/// `--put`: a scene made with the toy box, for looking at one thing.
fn scene(mut s: ResMut<Session>, opt: Res<Opt>, mut done: Local<bool>, h: Res<Hold>) {
    if *done || h.0 || opt.put.is_empty() || s.phase() != Phase::Plan { return; } *done = true; let s = &mut *s; let mut ev = vec![];
    for side in Side::BOTH { let _ = s.game.toy(&s.rules, play::sim::game::Toy::Clear { side }, &mut ev); }
    for (side, id, star, col, row) in &opt.put { let Some(kind) = s.rules.units.iter().map(|u| u.kind).find(|k| k.id() == id) else { eprintln!("no kind {id}"); continue }; if let Err(e) = s.game.toy(&s.rules, play::sim::game::Toy::Put { side: *side, kind, star: *star, cell: play::sim::Cell::new(*col, *row) }, &mut ev) { eprintln!("{id}: {e:?}"); } }
    for side in Side::BOTH { let _ = s.game.command(&s.rules, side, play::sim::game::Cmd::Ready, &mut ev); }
}

fn shoot(mut commands: Commands, mut f: ResMut<Film>, s: Res<Session>, opt: Res<Opt>, target: Res<Target>, mut exit: MessageWriter<AppExit>) {
    if f.queue.is_empty() && !opt.at.is_empty() { f.queue = opt.at.clone(); } let secs = s.ticks as f32 / 30.0; let dir = opt.out.clone().unwrap(); if s.ticks == 1 { let _ = std::fs::create_dir_all(&dir); }
    if !opt.at.is_empty() && f.next >= f.queue.len() { f.stop = true; } if s.game.night > opt.nights || s.phase() == Phase::Over { f.stop = true; }
    if f.stop && !f.busy { f.idle += 1; if f.idle > 3 { println!("{} pictures in {}", f.next, dir.display()); exit.write(AppExit::Success); } return; }
    if f.busy || f.next >= f.queue.len() || secs < f.queue[f.next] || s.ticks == 0 { return; }
    let file = dir.join(format!("{:03}_{:06.2}s.png", f.next, secs)); f.next += 1; f.busy = true;
    commands.spawn(Screenshot::image(target.0.clone())).observe(move |e: On<ScreenshotCaptured>, mut f: ResMut<Film>| { if let Ok(d) = e.image.clone().try_into_dynamic() && let Err(x) = d.to_rgb8().save(&file) { eprintln!("{}: {x}", file.display()); } f.busy = false; });
}
