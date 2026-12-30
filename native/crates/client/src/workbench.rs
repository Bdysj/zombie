//! The training room has no menu, shell error dialogs, network or autosave systems.
//! Its isolated Session is consumed by the normal Field and Stage plugins.
use super::*;
use bevy::input::mouse::{AccumulatedMouseMotion, AccumulatedMouseScroll};
use play::{
    LabEpoch, STEP,
    field::Body,
    sim::{
        Battle, Rules,
        battle::arena::{Action, Arena, Cue},
        tactics::Config,
    },
};
use serde_json::Value;
use stage::{
    actor::{Actor, Playback},
    pointer::Pointer,
    rig,
    skins::Wardrobe,
};
use std::path::Path;
const HELP_LAB: &str =
    "workbench --lab <absolute.json> [--out <dir> --at 0.5,1.5,3.5] [--size 1280x720]";

struct Draft {
    revision: u64,
    scene: String,
    rules: Rules,
    skins: Option<String>,
}
impl Draft {
    fn read(file: &Path) -> Result<Self, String> {
        if !file.is_absolute() {
            return Err("试验场需要绝对文件路径".into());
        }
        if std::fs::metadata(file)
            .map_err(|_| "同步文件暂不可读")?
            .len()
            > 4 * 1024 * 1024
        {
            return Err("试验文件超过 4 MB".into());
        }
        let raw = std::fs::read(file).map_err(|_| "同步文件暂不可读")?;
        let v: Value = serde_json::from_slice(&raw).map_err(|_| "同步文件格式错误")?;
        if v["version"] != 1 {
            return Err("请使用新版管理中心打开试验场".into());
        }
        let revision = v["revision"].as_u64().ok_or("请重新发送试验配置")?;
        let cfg = Config::parse(&v["config"].to_string())?;
        Ok(Self {
            revision,
            scene: v["scene"].to_string(),
            rules: cfg.rules()?,
            skins: (!v["skins"].is_null()).then(|| v["skins"].to_string()),
        })
    }
    fn load(&self) -> Result<(Arena, Session), String> {
        let (a, r, b) = Arena::load(&self.rules, &self.scene)?;
        let mut s = Session::new(7, Side::Plants, false, &mut vec![]);
        s.rules = r;
        s.computer = [None, None];
        s.game.phase = Phase::Fight;
        s.game.night = b.night;
        s.game.battle = Some(b);
        s.paused = a.paused;
        s.cheated = true;
        Ok((a, s))
    }
    fn dress(&self, wardrobe: &mut Wardrobe) -> Result<(), String> {
        if let Some(json) = self.skins.as_deref() {
            wardrobe.preview(json)
        } else {
            wardrobe.clear_preview();
            Ok(())
        }
    }
}

#[derive(Resource)]
struct Desk {
    path: PathBuf,
    draft: Draft,
    original: bool,
    arena: Arena,
    delay: f32,
    stamp: Option<(std::time::SystemTime, u64)>,
    sync_note: String,
    step: bool,
    clock: f32,
    speed: usize,
    paused: bool,
    shot_time: f32,
    status: usize,
    source: usize,
    last_log: usize,
    pose: Option<&'static str>,
    pose_time: f32,
    orbit: f32,
    pitch: f32,
    zoom: f32,
    focus: bool,
    hide: bool,
}

fn stamp(path: &Path) -> Option<(std::time::SystemTime, u64)> {
    let meta = std::fs::metadata(path).ok()?;
    Some((meta.modified().ok()?, meta.len()))
}
const SPEED: [f32; 5] = [0.25, 0.5, 1., 2., 3.];
impl Desk {
    fn make(path: PathBuf, draft: Draft, arena: Arena) -> Self {
        let mut d = Self {
            path,
            draft,
            original: false,
            arena,
            delay: 0.,
            stamp: None,
            sync_note: String::new(),
            step: false,
            clock: 0.,
            speed: 2,
            paused: false,
            shot_time: 0.,
            status: 0,
            source: 0,
            last_log: 0,
            pose: None,
            pose_time: 0.,
            orbit: 0.,
            pitch: 0.,
            zoom: 1.,
            focus: false,
            hide: false,
        };
        d.restore();
        d
    }
    fn restore(&mut self) {
        self.sync_note = format!("已同步  ·  第 {} 版", self.draft.revision);
        self.step = false;
        self.paused = self.arena.paused;
        self.clock = 0.;
        self.last_log = 0;
        self.source = self.arena.selected;
        self.pose = self.arena.preview.then_some("idle");
        self.pose_time = 0.;
        self.orbit = 0.;
        self.zoom = 1.;
        self.focus = self.arena.preview;
        self.pitch = if self.focus { 17. } else { 44. };
    }
    fn reset(&mut self, s: &mut Session, epoch: &mut LabEpoch) {
        if let Ok((a, new)) = self.draft.load() {
            self.arena = a;
            *s = new;
            epoch.0 += 1;
            self.restore();
        }
    }
    fn select(&mut self, i: usize) {
        self.arena.selected = i;
        self.last_log = 0;
        self.pose_time = 0.;
    }
}

pub(crate) fn run(args: &[String]) -> i32 {
    match launch(args) {
        Ok(AppExit::Success) => 0,
        Ok(AppExit::Error(c)) => c.get() as i32,
        Err(e) => {
            eprintln!("试验场：{e}");
            2
        }
    }
}

fn launch(args: &[String]) -> Result<AppExit, String> {
    let mut raw = vec![];
    let mut path = None;
    let mut it = args.iter();
    while let Some(k) = it.next() {
        let v = it.next().ok_or(HELP_LAB)?;
        match k.as_str() {
            "--lab" if path.is_none() => path = Some(PathBuf::from(v)),
            "--out" | "--size" | "--at" => {
                raw.push(k.clone());
                raw.push(v.clone());
            }
            _ => return Err(HELP_LAB.into()),
        }
    }
    let path = path.ok_or(HELP_LAB)?;
    let mut opt = parse(&raw)?;
    if opt.size == UVec2::ZERO {
        opt.size = UVec2::new(1280, 720)
    }
    if opt.size.x < 640 || opt.size.y < 360 || opt.size.max_element() > 4096 {
        return Err("尺寸应在 640×360 至 4096×4096 间".into());
    }
    let film = opt.out.is_some();
    if !film && !opt.at.is_empty() {
        return Err(HELP_LAB.into());
    }
    if let Some(dir) = opt.out.as_ref() {
        if opt.at.is_empty() {
            opt.at = vec![0.5, 1.5, 3.5]
        }
        if opt.at.len() > 64
            || opt
                .at
                .iter()
                .any(|x| !x.is_finite() || !(0.0..=180.0).contains(x))
        {
            return Err(HELP_LAB.into());
        }
        opt.at.sort_by(f32::total_cmp);
        std::fs::create_dir_all(dir).map_err(|_| "无法创建截图文件夹")?;
    }
    let file = Draft::read(&path)?;
    let (a, s) = file.load()?;
    let paths = Paths::find();
    if paths.art.is_some() {
        paths.prepare()
    }
    if let Some(lost) = paths.missing() {
        return Err(format!("缺少资源 {lost}"));
    }
    let window = (!film).then(|| Window {
        title: "夜光花园  ·  3D 技能试验场".into(),
        resolution: WindowResolution::new(opt.size.x, opt.size.y),
        present_mode: PresentMode::AutoVsync,
        ..default()
    });
    let base = DefaultPlugins
        .set(AssetPlugin {
            file_path: paths.data.to_string_lossy().into_owned(),
            ..default()
        })
        .set(WindowPlugin {
            primary_window: window,
            exit_condition: if film {
                ExitCondition::DontExit
            } else {
                ExitCondition::OnAllClosed
            },
            ..default()
        })
        .set(bevy::pbr::PbrPlugin {
            gltf_enable_standard_materials: false,
            ..default()
        })
        .set(bevy::log::LogPlugin {
            filter: "warn,stage=info,zombie=info,wgpu=error".into(),
            ..default()
        });
    let mut app = App::new();
    if film {
        // No primary or secondary window, no Winit and no interactive error path.
        app.add_plugins(base.disable::<WinitPlugin>())
            .add_plugins(ScheduleRunnerPlugin::run_loop(Duration::ZERO))
            .insert_resource(TimeUpdateStrategy::ManualDuration(Duration::from_nanos(
                16_666_667,
            )));
        stage::roster::wait_for_gpu(&mut app);
        app.init_resource::<Shots>().add_systems(Last, capture);
    } else {
        app.add_plugins(base)
            .insert_resource(WinitSettings::continuous())
            .add_systems(Update, big_screen);
    }
    app.add_plugins(StagePlugin(paths));
    file.dress(&mut app.world_mut().resource_mut::<Wardrobe>())?;
    app.insert_resource(opt)
        .insert_resource(s)
        .insert_resource(Desk::make(path, file, a))
        .insert_resource(Hold(true))
        .init_resource::<LabEpoch>()
        .add_message::<Happened>()
        .add_plugins(FieldPlugin)
        .add_systems(Startup, (setup, layout, gauges))
        .add_systems(First, hold)
        .add_systems(PreUpdate, reload)
        .add_systems(Update, frame.after(Flow::Camera).before(Flow::Pointer))
        .add_systems(Update, controls.in_set(Flow::Ui))
        .add_systems(Update, advance.in_set(Flow::Rules))
        .add_systems(
            Update,
            (words, pose, paint, point_gauges).after(Flow::Field),
        );
    Ok(app.run())
}

fn reload(
    mut d: ResMut<Desk>,
    mut s: ResMut<Session>,
    mut epoch: ResMut<LabEpoch>,
    mut wardrobe: ResMut<Wardrobe>,
    real: Res<Time<Real>>,
) {
    d.delay -= real.delta_secs();
    if d.delay > 0. {
        return;
    }
    d.delay = 0.25;
    let key = stamp(&d.path);
    if key == d.stamp && key.is_some() {
        return;
    }
    let result = (|| -> Result<(), String> {
        let file = Draft::read(&d.path)?;
        if file.revision <= d.draft.revision {
            return Ok(());
        }
        let (a, new) = file.load()?;
        file.dress(&mut wardrobe)?;
        let keep_pose = d.arena.preview && a.preview;
        let prev = (d.orbit, d.zoom, d.pitch, d.pose, d.pose_time, d.paused);
        d.arena = a;
        d.draft = file;
        d.original = false;
        *s = new;
        epoch.0 += 1;
        d.restore();
        if keep_pose {
            (d.orbit, d.zoom, d.pitch, d.pose, d.pose_time, d.paused) = prev;
        }
        Ok(())
    })();
    match result {
        Ok(()) => d.stamp = key,
        Err(e) => {
            d.sync_note = format!("保留上次场景 · {}", short(&e, 24));
            d.delay = 1.;
        }
    }
}

fn advance(
    mut d: ResMut<Desk>,
    mut session: ResMut<Session>,
    h: Res<Hold>,
    time: Res<Time<Real>>,
    mut happened: MessageWriter<Happened>,
    mut view: ResMut<Time>,
) {
    if h.0 {
        return;
    }
    let s = &mut *session;
    let dt = time.delta_secs().min(0.1);
    d.shot_time += dt;
    s.speed = SPEED[d.speed];
    let once = std::mem::take(&mut d.step);
    let seconds = if once {
        STEP
    } else if d.paused {
        0.
    } else {
        dt * s.speed
    };
    s.paused = d.paused || d.pose.is_some();
    if d.pose.is_some() {
        d.pose_time += seconds;
        return;
    }
    let mut ev = Vec::new();
    if once {
        // A paused Time<Virtual> has no delta. Give the actual actor and particle systems
        // exactly one step as well (not just a new damage value).
        view.advance_by(Duration::from_secs_f32(STEP));
    }
    if !once {
        d.clock += seconds;
    }
    let mut count = if once { 1 } else { (d.clock / STEP) as i32 };
    while count > 0 {
        let Some(b) = s.game.battle.as_mut() else {
            return;
        };
        if d.arena.finished(b) {
            d.paused = true;
            break;
        }
        s.before.clear();
        s.before.extend(b.units.iter().map(|u| u.pos));
        s.lights_before = b.lights.map(|l| l.pos);
        s.beams_before = b.beams.map(|x| x.map(|v| v.pos));
        d.arena.step(&mut s.rules, b, &mut ev);
        s.ticks += 1;
        if !once {
            d.clock -= STEP;
        }
        count -= 1;
    }
    s.blend = if d.paused {
        1.
    } else {
        (d.clock / STEP).clamp(0., 1.)
    };
    for e in ev {
        happened.write(Happened(MatchEvent::Fight(e)));
    }
}

#[derive(Resource, Default)]
struct Shots {
    next: usize,
    busy: bool,
    idle: u32,
    frames: u32,
}
fn capture(
    mut commands: Commands,
    d: Res<Desk>,
    s: Res<Session>,
    h: Res<Hold>,
    mut q: ResMut<Shots>,
    opt: Res<Opt>,
    target: Res<Target>,
    windows: Query<&Window>,
    mut exit: MessageWriter<AppExit>,
) {
    q.frames += 1;
    if !windows.is_empty() {
        eprintln!("离屏模式不可包含窗口");
        exit.write(AppExit::error());
        return;
    }
    if q.frames > 14000 {
        eprintln!("试验渲染超时");
        exit.write(AppExit::error());
        return;
    }
    if q.busy || h.0 {
        return;
    }
    if q.next == opt.at.len() {
        q.idle += 1;
        if q.idle >= 3 {
            println!(
                "workbench: {} pictures, revision {}, tick {}, hash {:016x}",
                q.next,
                d.draft.revision,
                s.ticks,
                s.battle().unwrap().hash()
            );
            exit.write(AppExit::Success);
        }
        return;
    }
    if d.shot_time < opt.at[q.next] {
        return;
    }
    let file = opt
        .out
        .as_ref()
        .unwrap()
        .join(format!("{:03}_{:06.2}s.png", q.next, opt.at[q.next]));
    q.next += 1;
    q.busy = true;
    commands.spawn(Screenshot::image(target.0.clone())).observe(
        move |image: On<ScreenshotCaptured>,
              mut shots: ResMut<Shots>,
              mut exit: MessageWriter<AppExit>| {
            let saved = image
                .image
                .clone()
                .try_into_dynamic()
                .is_ok_and(|img| img.to_rgb8().save(&file).is_ok());
            if !saved {
                eprintln!("试验截图写入失败");
                exit.write(AppExit::error());
            }
            shots.busy = false;
        },
    );
}

use bevy::ui::UiScale;

// The normal game HUD is intentionally not installed here (it owns network/save commands).
// The light-weight seat badges still use the same 3D head anchors and current camera.
#[derive(Component)]
struct Gauge(usize);
fn gauges(mut cmds: Commands, server: Res<AssetServer>) {
    let face = server.load("fonts/NotoSansSC-Medium.ttf");
    for n in 0..20 {
        cmds.spawn((
            Gauge(n),
            GlobalZIndex(-1),
            Text::new(""),
            font(&face, 13.),
            TextColor(PAPER),
            BackgroundColor(PANE),
            Node {
                position_type: PositionType::Absolute,
                display: Display::None,
                padding: UiRect::axes(px(6.), px(1.)),
                border_radius: BorderRadius::all(px(6)),
                ..default()
            },
        ));
    }
}
fn point_gauges(
    d: Res<Desk>,
    s: Res<Session>,
    eye: Query<(&Camera, &Transform), With<GameEye>>,
    scale: Res<UiScale>,
    actors: Query<&Body>,
    mut gauges: Query<(&Gauge, &mut Node, &mut Text, &mut TextColor)>,
) {
    let Ok((cam, tr)) = eye.single() else { return };
    let Some(size) = cam.logical_viewport_size() else {
        return;
    };
    let Some(b) = s.battle() else { return };
    let xf = GlobalTransform::from(*tr);
    let mut occupied: Vec<Vec2> = vec![];
    for (Gauge(i), mut node, mut text, mut color) in &mut gauges {
        let anchor = (|| {
            if d.hide || d.pose.is_some() {
                return None;
            }
            let u = b.units.get(*i).filter(|u| u.up())?;
            let head = actors.iter().find(|a| a.unit == Some(*i))?.head;
            let mut xy = cam.world_to_viewport(&xf, head).ok()? / scale.0 - Vec2::new(34., 23.);
            for _ in 0..3 {
                if occupied
                    .iter()
                    .any(|p| (p.x - xy.x).abs() < 69. && (p.y - xy.y).abs() < 21.)
                {
                    xy.y -= 21.;
                }
            }
            if xy.x < 8.
                || xy.y < 81.
                || xy.x > size.x / scale.0 - RAIL - 74.
                || xy.y > size.y / scale.0 - 166.
            {
                return None;
            }
            occupied.push(xy);
            let label = format!(
                "{}★   {}%",
                u.star,
                (100_i64 * i64::from(u.hp) / i64::from(u.max_hp.max(1))).max(0)
            );
            if text.0 != label {
                text.0 = label;
            }
            color.0 = if *i == d.arena.selected {
                GOLD
            } else if u.side == Side::Plants {
                MINT
            } else {
                LILAC
            };
            Some(xy)
        })();
        if let Some(pt) = anchor {
            node.left = px(pt.x);
            node.top = px(pt.y);
            node.display = Display::Flex;
        } else if node.display != Display::None {
            node.display = Display::None;
        }
    }
}
const RAIL: f32 = 310.;
const MIN_W: f32 = 1366.;
const MIN_H: f32 = 800.;
fn frame(
    mut d: ResMut<Desk>,
    s: Res<Session>,
    mut scale: ResMut<UiScale>,
    models: Query<(&Body, &Actor)>,
    mouse: Res<ButtonInput<MouseButton>>,
    motion: Res<AccumulatedMouseMotion>,
    scroll: Res<AccumulatedMouseScroll>,
    mut eye: Query<(&Camera, &mut Transform, &mut Projection), With<GameEye>>,
) {
    let Ok((cam, mut t, mut p)) = eye.single_mut() else {
        return;
    };
    let Some(size) = cam.logical_viewport_size() else {
        return;
    };
    let k = (size.x / MIN_W).min(size.y / MIN_H).max(0.15);
    if (scale.0 - k).abs() > 0.0001 {
        scale.0 = k;
    }
    if mouse.pressed(MouseButton::Right) {
        d.orbit -= motion.delta.x * 0.008;
        d.pitch = (d.pitch + motion.delta.y * 0.2).clamp(5., 78.);
    }
    d.zoom = (d.zoom * (1. - 0.1 * scroll.delta.y.clamp(-3., 3.))).clamp(0.32, 1.6);
    let mut v = rig::WHOLE;
    v.right = if d.hide { 0. } else { RAIL * k };
    v.pitch = d.pitch;
    if d.focus {
        if let Some(u) = s.battle().and_then(|b| b.units.get(d.arena.selected)) {
            let feet = play::to_ground(u.pos);
            let height = models
                .iter()
                .find(|(m, _)| m.unit == Some(d.arena.selected))
                .map_or(1.3, |(_, a)| a.kit.heights[u.star as usize - 1])
                .clamp(1., 2.6);
            let h = height * stage::actor::STAR_SIZE[u.star as usize - 1];
            v.target = Vec3::new(feet.x, h * 0.5, feet.y);
            v.distance = if d.arena.preview { 5.8 * h } else { 6.9 * h };
        }
    } else if !d.hide {
        v.target.z += 0.58;
    }
    v.distance *= d.zoom;
    let (mut camera, lens) = v.place(size);
    camera.rotate_around(v.target, Quat::from_rotation_y(d.orbit));
    *t = camera;
    *p = lens;
}

fn pose(
    d: Res<Desk>,
    mut q: Query<(&Body, &Actor, &mut Playback)>,
    mut decals: ResMut<stage::quads::Decals>,
) {
    for (body, actor, mut player) in &mut q {
        if body.unit != Some(d.arena.selected) {
            continue;
        }
        if !d.hide {
            decals.light.ring(
                body.ground,
                0.79,
                0.033,
                LinearRgba::new(1., 0.77, 0.32, 0.82),
            );
        }
        if let Some(clip) = d.pose {
            let key = if actor.kit.clips.contains_key(clip) {
                clip
            } else {
                "idle"
            };
            let frames = actor.kit.clips.get(key).map_or(1., |c| c.frames.max(1.));
            player.freeze_at(&actor.kit, key, (d.pose_time * 30.) % frames);
        }
    }
}

#[derive(Clone, Copy, Debug, Component, PartialEq)]
enum Tool {
    Pause,
    Step,
    Reset,
    Speed,
    Focus,
    Hide,
    Prev,
    Next,
    God,
    Debug,
    Behavior,
    Play(Action),
    Status,
    Source,
    Pose(&'static str),
    Star(u8),
    Compare(bool),
    Angle(i8),
    LogPrev,
    LogNext,
}
#[derive(Component)]
struct Panel;
#[derive(Component)]
struct Section(bool);
#[derive(Component, Clone, Copy)]
enum Label {
    Title,
    Info,
    Stats,
    Details,
    Conditions,
    Note,
    Captions,
    Log,
    Team,
    Skin,
    Instructions,
    Button(Tool),
}

const PAPER: Color = Color::srgb(0.93, 0.95, 0.94);
const MINT: Color = Color::srgb(0.52, 0.95, 0.78);
const GOLD: Color = Color::srgb(1., 0.81, 0.48);
const SOFT: Color = Color::srgb(0.66, 0.76, 0.84);
const LILAC: Color = Color::srgb(0.83, 0.72, 1.);
const PANE: Color = Color::srgba(0.034, 0.077, 0.12, 0.95);
const DIM: Color = Color::srgba(0.14, 0.21, 0.28, 0.97);
const ON: Color = Color::srgb(0.08, 0.35, 0.34);
const HOVER: Color = Color::srgb(0.18, 0.42, 0.45);
fn short(t: &str, n: usize) -> String {
    if t.chars().count() > n {
        format!(
            "{}…",
            t.chars().take(n.saturating_sub(1)).collect::<String>()
        )
    } else {
        t.into()
    }
}
fn active(d: &Desk, s: &Session, t: Tool) -> bool {
    match t {
        Tool::Pause => d.paused,
        Tool::Focus => d.focus,
        Tool::Debug => d.arena.debug,
        Tool::God => s.rules.rehearsal[d.arena.selected].god,
        Tool::Pose("") if d.arena.preview => matches!(d.pose, Some("move" | "deploy")),
        Tool::Pose(k) => d.pose == Some(k),
        Tool::Compare(original) => original == d.original,
        Tool::Star(star) => s
            .battle()
            .is_some_and(|b| b.units[d.arena.selected].star == star),
        _ => false,
    }
}
fn row() -> Node {
    Node {
        width: percent(100),
        align_items: AlignItems::Center,
        column_gap: px(6),
        ..default()
    }
}
fn card() -> Node {
    Node {
        position_type: PositionType::Absolute,
        flex_direction: FlexDirection::Column,
        row_gap: px(9),
        padding: UiRect::all(px(14)),
        border_radius: BorderRadius::all(px(13)),
        overflow: Overflow::clip(),
        ..default()
    }
}
fn font(face: &Handle<Font>, size: f32) -> TextFont {
    TextFont {
        font: face.clone().into(),
        font_size: FontSize::Px(size),
        ..default()
    }
}
fn label(p: &mut ChildSpawnerCommands, face: &Handle<Font>, key: Label, size: f32, color: Color) {
    p.spawn((Text::new(""), font(face, size), TextColor(color), key));
}
fn line(p: &mut ChildSpawnerCommands, face: &Handle<Font>, title: &str) {
    p.spawn(Node {
        margin: UiRect::top(px(5)),
        ..row()
    })
    .with_children(|q| {
        q.spawn((Text::new(title), font(face, 14.), TextColor(SOFT)));
        q.spawn((
            Node {
                height: px(1),
                flex_grow: 1.,
                ..default()
            },
            BackgroundColor(DIM),
        ));
    });
}
fn button(p: &mut ChildSpawnerCommands, face: &Handle<Font>, t: Tool, w: f32, h: f32) {
    p.spawn((
        t,
        Node {
            flex_grow: if w > 0. { 0. } else { 1. },
            width: px(w),
            height: px(h),
            justify_content: JustifyContent::Center,
            align_items: AlignItems::Center,
            border_radius: BorderRadius::all(px(7)),
            ..default()
        },
        BackgroundColor(DIM),
    ))
    .with_children(|q| label(q, face, Label::Button(t), 15., PAPER));
}
fn buttons(p: &mut ChildSpawnerCommands, face: &Handle<Font>, tools: &[Tool]) {
    p.spawn(row()).with_children(|q| {
        for t in tools {
            button(q, face, *t, 0., 34.)
        }
    });
}
fn layout(mut cmds: Commands, server: Res<AssetServer>) {
    let face: Handle<Font> = server.load("fonts/NotoSansSC-Medium.ttf");
    let f = &face;
    use Tool::*;
    cmds.spawn((
        Panel,
        Node {
            left: px(14),
            top: px(14),
            right: px(RAIL + 8.),
            height: px(66),
            flex_direction: FlexDirection::Row,
            align_items: AlignItems::Center,
            column_gap: px(8),
            ..card()
        },
        BackgroundColor(PANE),
    ))
    .with_children(|p| {
        p.spawn(Node {
            flex_direction: FlexDirection::Column,
            flex_grow: 1.,
            ..default()
        })
        .with_children(|q| {
            label(q, f, Label::Title, 19., MINT);
            label(q, f, Label::Info, 14., SOFT)
        });
        for (tool, w) in [
            (Pause, 92.),
            (Step, 62.),
            (Reset, 62.),
            (Speed, 64.),
            (Focus, 76.),
            (Hide, 84.),
        ] {
            button(p, f, tool, w, 38.);
        }
    });
    cmds.spawn((
        Panel,
        Node {
            right: px(14),
            top: px(14),
            bottom: px(14),
            width: px(RAIL - 20.),
            ..card()
        },
        BackgroundColor(PANE),
    ))
    .with_children(|p| {
        p.spawn(row()).with_children(|q| {
            button(q, f, Prev, 32., 32.);
            q.spawn(Node {
                flex_grow: 1.,
                justify_content: JustifyContent::Center,
                ..default()
            })
            .with_children(|t| label(t, f, Label::Captions, 18., GOLD));
            button(q, f, Next, 32., 32.)
        });
        p.spawn((
            Section(true),
            Node {
                flex_direction: FlexDirection::Column,
                row_gap: px(10),
                ..default()
            },
        ))
        .with_children(|p| {
            line(p, f, "外观对照   /   仅本次试穿");
            label(p, f, Label::Skin, 19., MINT);
            buttons(p, f, &[Compare(false), Compare(true)]);
            line(p, f, "星级外观");
            buttons(p, f, &[Star(1), Star(2), Star(3), Star(4), Star(5)]);
            line(p, f, "观察角度");
            buttons(p, f, &[Angle(-1), Angle(0), Angle(1)]);
            label(p, f, Label::Instructions, 15., SOFT);
        });
        p.spawn((
            Section(false),
            Node {
                flex_direction: FlexDirection::Column,
                row_gap: px(9),
                ..default()
            },
        ))
        .with_children(|p| {
            label(p, f, Label::Stats, 15., PAPER);
            label(p, f, Label::Details, 14., SOFT);
            buttons(p, f, &[Behavior, God, Debug]);
            line(p, f, "实战指令  /  Q  W  E");
            buttons(
                p,
                f,
                &[Play(Action::Basic), Play(Action::Skill), Play(Action::Ult)],
            );
            buttons(
                p,
                f,
                &[
                    Play(Action::Heal),
                    Play(Action::Energy),
                    Play(Action::Reset),
                ],
            );
            buttons(p, f, &[Play(Action::Upper), Play(Action::Lower)]);
            line(p, f, "状态试验  /  目标为当前角色");
            buttons(p, f, &[Status, Source]);
            buttons(
                p,
                f,
                &[
                    Play(Action::Status),
                    Play(Action::Stun),
                    Play(Action::Clear),
                ],
            );
            p.spawn(Node {
                height: px(47),
                overflow: Overflow::clip(),
                ..default()
            })
            .with_children(|q| label(q, f, Label::Conditions, 14., LILAC));
        });
        line(p, f, "动作预览  /  不结算伤害");
        buttons(
            p,
            f,
            &[Pose("idle"), Pose("attack"), Pose("cast"), Pose("ultimate")],
        );
        buttons(
            p,
            f,
            &[Pose("hit"), Pose("death"), Pose("victory"), Pose("")],
        );
        p.spawn(Node {
            flex_grow: 1.,
            ..default()
        });
        label(p, f, Label::Note, 14., MINT);
    });
    cmds.spawn((
        Panel,
        Section(false),
        Node {
            left: px(14),
            right: px(RAIL + 8.),
            bottom: px(14),
            height: px(129),
            flex_direction: FlexDirection::Row,
            column_gap: px(15),
            ..card()
        },
        BackgroundColor(PANE),
    ))
    .with_children(|p| {
        p.spawn(Node {
            flex_direction: FlexDirection::Column,
            row_gap: px(4),
            width: percent(53),
            overflow: Overflow::clip(),
            ..default()
        })
        .with_children(|q| {
            q.spawn(row()).with_children(|a| {
                a.spawn((
                    Text::new("战斗事件   /   秒"),
                    font(f, 15.),
                    TextColor(GOLD),
                ));
                button(a, f, LogPrev, 60., 24.);
                button(a, f, LogNext, 60., 24.)
            });
            label(q, f, Label::Log, 15., PAPER);
        });
        p.spawn((
            Node {
                height: percent(100),
                width: px(1),
                ..default()
            },
            BackgroundColor(DIM),
        ));
        p.spawn(Node {
            flex_direction: FlexDirection::Column,
            width: percent(45),
            row_gap: px(6),
            overflow: Overflow::clip(),
            ..default()
        })
        .with_children(|q| {
            q.spawn((
                Text::new("羁绊与契约   /   由场景同步"),
                font(f, 15.),
                TextColor(MINT),
            ));
            label(q, f, Label::Team, 14., PAPER);
        });
    });
}
fn command(
    d: &mut Desk,
    s: &mut Session,
    epoch: &mut LabEpoch,
    wardrobe: &mut Wardrobe,
    tool: Tool,
) {
    use Tool::*;
    let i = d.arena.selected;
    let n = s.rules.rehearsal.len();
    match tool {
        Pause => d.paused = !d.paused,
        Step => {
            d.step = true;
            d.paused = true;
        }
        Reset => {
            d.reset(s, epoch);
            d.original = false;
            let _ = d.draft.dress(wardrobe);
        }
        Compare(original) => {
            if original {
                let _ = wardrobe.preview(r#"{"version":1,"items":[]}"#);
            } else {
                let _ = d.draft.dress(wardrobe);
            }
            d.original = original;
        }
        Angle(direction) => {
            if direction == 0 {
                d.pitch = 17.;
                d.zoom = 1.;
                d.orbit = 0.;
                d.focus = true;
            } else {
                d.orbit += direction as f32 * 0.5;
            }
        }
        Star(star) => {
            if d.arena.preview
                && let Some(b) = s.game.battle.as_mut()
            {
                b.units[i].star = star;
                epoch.0 += 1;
            }
        }
        Speed => d.speed = (d.speed + 1) % SPEED.len(),
        Hide => d.hide = !d.hide,
        Focus => {
            d.focus = !d.focus;
            d.orbit = 0.;
            d.pitch = if d.focus { 17. } else { 44. };
            d.zoom = 1.;
        }
        Prev => d.select((i + n - 1) % n),
        Next => d.select((i + 1) % n),
        Debug => d.arena.debug = !d.arena.debug,
        God => s.rules.rehearsal[i].god ^= true,
        Behavior => s.rules.rehearsal[i].cycle(),
        Status => d.status = (d.status + 1) % s.rules.tactics.statuses.len(),
        Source => d.source = (d.source + 1) % n,
        Play(action) => {
            let Some(b) = s.battle() else { return };
            if d.arena.preview {
                d.sync_note = "单人展示不结算，请使用动作预览".into();
                return;
            }
            if d.arena.finished(b) {
                d.sync_note = "试验已结束，请先重置".into();
                return;
            }
            d.pose = None;
            d.arena.queue(
                b,
                Cue {
                    unit: i,
                    action,
                    source: Some(d.source),
                    status: s.rules.tactics.statuses[d.status].id.clone(),
                    ..default()
                },
            );
            if d.paused {
                d.step = true;
            }
            d.last_log = 0;
        }
        Pose(clip) => {
            let clip = if clip.is_empty() && d.arena.preview {
                if s.battle().unwrap().units[i].side == Side::Plants {
                    "deploy"
                } else {
                    "move"
                }
            } else {
                clip
            };
            if d.pose.is_none() {
                d.focus = true;
                d.pitch = 17.;
                d.zoom = 1.;
            }
            d.pose = (!clip.is_empty()).then_some(clip);
            d.pose_time = 0.;
            if clip.is_empty() {
                d.focus = false;
                d.orbit = 0.;
                d.pitch = 44.;
                d.zoom = 1.;
            } else {
                d.paused = false;
            }
        }
        LogPrev => d.last_log = (d.last_log + 3).min(d.arena.log.len().saturating_sub(1)),
        LogNext => d.last_log = d.last_log.saturating_sub(3),
    }
}

fn controls(
    mut d: ResMut<Desk>,
    mut s: ResMut<Session>,
    mut epoch: ResMut<LabEpoch>,
    h: Res<Hold>,
    mut wardrobe: ResMut<Wardrobe>,
    keys: Res<ButtonInput<KeyCode>>,
    buttons: Res<ButtonInput<MouseButton>>,
    pointer: Res<Pointer>,
    hit: Query<(
        &ComputedNode,
        &bevy::ui::UiGlobalTransform,
        &InheritedVisibility,
        &Tool,
    )>,
    windows: Query<&Window>,
    eye: Query<(&Camera, &Transform), With<GameEye>>,
    scale: Res<UiScale>,
    bodies: Query<&Body>,
) {
    if h.0 {
        return;
    }
    use Tool::*;
    let mut action = None;
    let pt = pointer.screen * windows.single().map_or(1., |w| w.scale_factor());
    if buttons.just_pressed(MouseButton::Left) && !d.hide {
        action = hit
            .iter()
            .find(|(n, t, v, _)| v.get() && n.contains_point(**t, pt))
            .map(|(_, _, _, tool)| *tool);
    }
    for (key, tool) in [
        (KeyCode::Space, Pause),
        (KeyCode::Tab, Next),
        (KeyCode::Period, Step),
        (KeyCode::KeyR, Reset),
        (KeyCode::KeyQ, Play(Action::Basic)),
        (KeyCode::KeyW, Play(Action::Skill)),
        (KeyCode::KeyE, Play(Action::Ult)),
        (KeyCode::KeyF, Focus),
        (KeyCode::KeyH, Hide),
        (KeyCode::KeyS, Speed),
    ] {
        if keys.just_pressed(key) {
            action = Some(tool);
        }
    }
    if let Some(tool) = action {
        command(&mut d, &mut s, &mut epoch, &mut wardrobe, tool);
        return;
    }
    if buttons.just_pressed(MouseButton::Left)
        && let Ok((cam, tr)) = eye.single()
        && let Some(size) = cam.logical_viewport_size()
    {
        let pt = pointer.screen;
        let k = scale.0;
        if !d.hide && (pt.y < 82. * k || pt.y > size.y - 148. * k || pt.x > size.x - RAIL * k) {
            return;
        }
        let selected = bodies
            .iter()
            .filter_map(|body| {
                let i = body.unit?;
                if i >= s.rules.rehearsal.len() {
                    return None;
                }
                let base = Vec3::new(body.ground.x, 0., body.ground.y);
                let p = cam
                    .world_to_viewport(&GlobalTransform::from(*tr), base.lerp(body.head, 0.5))
                    .ok()?;
                let head = cam
                    .world_to_viewport(&GlobalTransform::from(*tr), body.head)
                    .ok()?;
                let dist = p.distance(pt);
                (dist <= p.distance(head).max(27. * k)).then_some((i, dist))
            })
            .min_by(|a, b| a.1.total_cmp(&b.1));
        if let Some((i, _)) = selected {
            d.select(i);
        }
    }
}

fn caption(t: Tool, d: &Desk, s: &Session, b: &Battle) -> String {
    use Tool::*;
    let i = d.arena.selected;
    match t {
        Pause => {
            if d.paused {
                "继续播放"
            } else {
                "暂停"
            }
        }
        Step => "单帧",
        Reset => "重置",
        Speed => return format!("{}×", SPEED[d.speed]),
        Focus => {
            if d.focus {
                "全景"
            } else {
                "聚焦"
            }
        }
        Hide => "隐藏 H",
        Prev => "<",
        Next => ">",
        God => {
            if s.rules.rehearsal[i].god {
                "无敌开"
            } else {
                "无敌关"
            }
        }
        Behavior => s.rules.rehearsal[i].behavior(),
        Debug => {
            if d.arena.debug {
                "调试模式"
            } else {
                "真实规则"
            }
        }
        Compare(true) => "原版外观",
        Compare(false) => "试穿方案",
        Star(value) => return format!("{}星", value),
        Angle(-1) => "左转",
        Angle(0) => "回正",
        Angle(_) => "右转",
        Status => return format!("状态 · {}", s.rules.tactics.statuses[d.status].name),
        Source => {
            return format!(
                "来源 · {}号 {}",
                d.source + 1,
                short(b.units[d.source].kind.zh(), 3)
            );
        }
        Play(a) => match a {
            Action::Basic => "普攻",
            Action::Skill => "技能",
            Action::Ult => "大招",
            Action::Status => "施加",
            Action::Clear => "清除",
            Action::Stun => "眩晕",
            Action::Reset => "重置冷却",
            Action::Heal => "恢复",
            Action::Energy => "充能",
            Action::Upper => "上路强光",
            Action::Lower => "下路强光",
        },
        Pose(k) => match k {
            "idle" => "待机",
            "attack" => "普攻",
            "cast" => "技能",
            "ultimate" => "大招",
            "victory" => "庆祝",
            "death" => "退场",
            "hit" => "受击",
            _ if d.arena.preview => {
                if b.units[i].side == Side::Plants {
                    "登场"
                } else {
                    "行走"
                }
            }
            _ => "回实战",
        },
        LogPrev => "较早",
        LogNext => "较新",
    }
    .into()
}

fn paint(
    d: Res<Desk>,
    s: Res<Session>,
    mut labels: Query<(&Label, &mut Text)>,
    mut sections: Query<(&Section, &mut Node)>,
    wardrobe: Res<Wardrobe>,
    mut buttons: Query<(
        &Tool,
        &ComputedNode,
        &bevy::ui::UiGlobalTransform,
        &mut BackgroundColor,
    )>,
    windows: Query<&Window>,
    pointer: Res<Pointer>,
    mut panels: Query<&mut Visibility, With<Panel>>,
) {
    let Some(b) = s.battle() else { return };
    let i = d.arena.selected;
    let u = &b.units[i];
    for (section, mut node) in &mut sections {
        let display = if section.0 == d.arena.preview {
            Display::Flex
        } else {
            Display::None
        };
        if node.display != display {
            node.display = display;
        }
    }
    for mut v in &mut panels {
        *v = if d.hide {
            Visibility::Hidden
        } else {
            Visibility::Inherited
        };
    }
    if d.hide {
        return;
    }
    let pt = pointer.screen * windows.single().map_or(1., |w| w.scale_factor());
    for (&tool, node, xform, mut color) in &mut buttons {
        color.0 = if node.contains_point(*xform, pt) {
            HOVER
        } else if active(&d, &s, tool) {
            ON
        } else {
            DIM
        };
    }
    let title = if d.arena.preview {
        "皮肤预览"
    } else if d.pose.is_some() {
        "动作预览"
    } else if d.arena.finished(b) {
        "试验结束"
    } else if d.paused {
        "已暂停"
    } else {
        "实战中"
    };
    for (&field, mut text) in &mut labels {
        let out = match field {
            Label::Skin=>wardrobe.active(u.kind.id()).map_or_else(||"原始外观".into(),|skin|short(&skin.name,12)),
            Label::Instructions=>"右键拖动可环绕角色，滚轮缩放。\n按 H 隐藏或恢复面板。\n\n在管理中心修改配色或材质，\n此处会自动同步。".into(),
            Label::Title if d.pose.is_some()=>format!("3D 技能试验场    /    {title}     {}",if d.paused{"暂停"}else{"循环展示"}),
            Label::Title => format!(
                "3D 技能试验场    /    {title}     {:.2} 秒 · {} 帧",
                b.tick as f32 / 30.,
                b.tick
            ),
            Label::Info => "点选角色  ·  右键环绕  ·  滚轮缩放  ·  空格暂停  ·  F11 全屏".into(),
            Label::Note => format!(
                "{}\n{}",
                d.sync_note,
                if d.arena.preview {
                    "选择任一动作循环展示"
                } else if let Some(hint)=b.talent_requirement(&s.rules,i) {
                    hint
                } else if d.arena.debug {
                    "调试：允许手动跳过蓄能与冷却"
                } else {
                    "按实战规则检查目标、距离与控制"
                }
            ),
            Label::Button(t) => caption(t, &d, &s, b),
            Label::Captions => format!("{}号  {}  {}星", i + 1, u.kind.zh(), u.star),
            Label::Stats => format!(
                "生命  {} / {}     护盾  {}\n能量  {} / {}     护甲  {}",
                u.hp / 10,
                u.max_hp / 10,
                (u.shield + u.status_shield()) / 10,
                u.energy.min(s.rules.energy_full),
                s.rules.energy_full,
                u.armor / 10
            ),
            Label::Details => format!(
                "伤害 {}   承伤 {}   治疗 {}\n攻击 {}  ·  前摇 {} 帧  ·  {}",
                u.dealt / 10,
                u.taken / 10,
                u.healed / 10,
                u.atk / 10,
                u.wind.max(u.cast),
                if !u.alive() {
                    "退场"
                } else if u.in_ult {
                    "大招中"
                } else if !u.free() {
                    "受控"
                } else if u.busy() {
                    "施法中"
                } else {
                    "就绪"
                }
            ),
            Label::Conditions => {
                let icons = u.status_icons();
                if icons.is_empty() {
                    "当前没有附加状态".into()
                } else {
                    short(
                        &icons
                            .iter()
                            .filter_map(|&j| {
                                let (count, left) = u.status_detail(j)?;
                                Some(format!(
                                    "{}×{} {:.1}s",
                                    s.rules.tactics.statuses[j].name,
                                    count,
                                    left as f32 / 30.
                                ))
                            })
                            .collect::<Vec<_>>()
                            .join("   "),
                        46,
                    )
                }
            }
            Label::Team => ["植物", "僵尸"]
                .iter()
                .enumerate()
                .map(|(j, label)| {
                    let bonds = &d.arena.synergies[j];
                    let cards = &d.arena.contracts[j];
                    let list = bonds
                        .iter()
                        .chain(cards)
                        .map(String::as_str)
                        .collect::<Vec<_>>()
                        .join("   ");
                    format!(
                        "{label}    {}",
                        if list.is_empty() {
                            "未激活".into()
                        } else {
                            short(&list, 26)
                        }
                    )
                })
                .collect::<Vec<_>>()
                .join("\n"),
            Label::Log => {
                let rows = d
                    .arena
                    .log
                    .iter()
                    .rev()
                    .skip(d.last_log)
                    .take(3)
                    .map(|(tick, index, t)| {
                        let name = b.units.get(*index).map_or("场地", |c| c.kind.zh());
                        format!(
                            "{:05.2}     {:02}  {}    {}",
                            *tick as f32 / 30.,
                            index + 1,
                            name,
                            short(t, 16)
                        )
                    })
                    .collect::<Vec<_>>();
                if rows.is_empty() {
                    "等待实战事件…".into()
                } else {
                    rows.join("\n")
                }
            }
        };
        if text.0 != out {
            text.0 = out;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn fixture(preview: bool) -> (Desk, Session, LabEpoch, Wardrobe) {
        let draft = Draft {
            revision: 1,
            rules: Config::factory().rules().unwrap(),
            skins: None,
            scene: json!({"preview":preview,"paused":true,"debug":true,"units":[
        {"kind":"pea","star":5,"row":4,"col":1,"behavior":"manual"},
        {"kind":"normal","star":1,"row":4,"col":1,"behavior":"dummy"}]})
            .to_string(),
        };
        let (arena, s) = draft.load().unwrap();
        (
            Desk::make(PathBuf::new(), draft, arena),
            s,
            LabEpoch::default(),
            Wardrobe::default(),
        )
    }
    #[test]
    fn command_routes_and_reset_do_not_touch_published_configuration() {
        let (mut d, mut s, mut epoch, mut w) = fixture(false);
        let b = s.battle().unwrap().hash();
        command(&mut d, &mut s, &mut epoch, &mut w, Tool::Next);
        assert_eq!(d.arena.selected, 1);
        command(&mut d, &mut s, &mut epoch, &mut w, Tool::God);
        assert!(s.rules.rehearsal[1].god);
        command(
            &mut d,
            &mut s,
            &mut epoch,
            &mut w,
            Tool::Play(Action::Status),
        );
        assert!(d.step);
        d.arena
            .step(&mut s.rules, s.game.battle.as_mut().unwrap(), &mut vec![]);
        assert!(s.battle().unwrap().units[1].status_detail(0).is_some());
        command(&mut d, &mut s, &mut epoch, &mut w, Tool::Reset);
        assert_eq!(b, s.battle().unwrap().hash());
        assert_eq!(epoch.0, 1);
        assert!(!s.rules.rehearsal[1].god);
        assert!(d.draft.rules.rehearsal.is_empty());
    }
    #[test]
    fn preview_only_changes_appearance_and_never_advances_a_solo_fight() {
        let (mut d, mut s, mut epoch, mut w) = fixture(true);
        for tool in [
            Tool::Star(2),
            Tool::Pose("attack"),
            Tool::Play(Action::Ult),
            Tool::Compare(true),
        ] {
            command(&mut d, &mut s, &mut epoch, &mut w, tool);
        }
        assert_eq!(d.pose, Some("attack"));
        assert_eq!(s.battle().unwrap().units[0].star, 2);
        assert_eq!(s.battle().unwrap().tick, 0);
        assert_eq!(d.draft.load().unwrap().1.battle().unwrap().units[0].star, 5);
    }
    #[test]
    fn malformed_requests_exit_before_initializing_any_platform_plugins() {
        assert!(launch(&["--lab".into(), "relative.json".into()]).is_err());
        assert!(launch(&["--lab".into(), "invalid.json".into(), "--out".into()]).is_err());
        assert!(launch(&["--at".into(), "1".into()]).is_err());
    }
}
