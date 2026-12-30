//! Plays the real game off screen with a real pointer and saves pictures. Nothing is faked behind the interface:
//! the script only moves the mouse, presses buttons and keys, and waits.
//!
//! cargo run -p ui --profile fast --example player -- <script> <out folder> [1920x1080] [seed]
use bevy::{app::ScheduleRunnerPlugin, camera::{ImageRenderTarget, RenderTarget}, core_pipeline::tonemapping::{DebandDither, Tonemapping}, input::{ButtonState, keyboard::{Key as Sign, KeyboardInput}, mouse::{MouseButtonInput, MouseScrollUnit, MouseWheel}}, light::ShadowFilteringMethod, prelude::*,
    render::{render_resource::{TextureFormat, TextureUsages}, view::screenshot::{Screenshot, ScreenshotCaptured}}, time::TimeUpdateStrategy, ui::UiGlobalTransform, window::{CursorMoved, ExitCondition}, winit::WinitPlugin};
use play::{PlayPlugin, Session, cell_ground, field::FieldPlugin, scenery::tower_at};
use sim::{Cell, Side, board::Tower, game::Phase};
use stage::{StagePlugin, pointer::GameEye, rig::to_screen, roster::{Gpu, Paths, Roster}};
use std::{collections::VecDeque, path::PathBuf, time::Duration};
use ui::{Button, Hit, ScreenPlugin, screen::{Choice, kit::Hot}};

#[derive(Clone, Debug)]
enum Do { /** For the picture of all outlines: every four-star is a candidate, each with other progress. */ Candidates, /** Writes the running match to a file, as the game does every second. */ Save(String), /** Changes a rule by name, as simtest does. */ Rule(String), Wheel(f32), Go(Aim), Down, Up, Right, Press(KeyCode), Release(KeyCode), Wait(f32), Until(Phase), Shot(String), Say(String), /** Where to go on once the match is over. */ Mark, /** Plays the rest of the match by itself, still only with mouse and keys. */ Match, Quit }
#[derive(Clone, Debug)]
enum Aim { /** Along the speed bar, 0 to 1. */ Bar(f32), On(Hit), Cell(u8, u8), Foe(u8, u8), Unit(usize), Tower, Garden, Pick(Choice), Metres(f32, f32) }

#[derive(Resource)]
struct Player { todo: VecDeque<Do>, wait: f32, at: Vec2, goal: Option<Vec2>, out: PathBuf, busy: bool, n: usize, calm: u32, patience: f32, seen: Vec<String> }
#[derive(Resource)]
struct Film(Handle<Image>);

fn script(name: &str) -> Vec<Do> {
    let mut v = vec![];
    for line in std::fs::read_to_string(name).unwrap_or_else(|e| panic!("{name}: {e}")).lines() {
        let line = line.split('#').next().unwrap().trim();
        let w: Vec<&str> = line.split_whitespace().collect();
        let cell = |s: &str| { let (a, b) = s.split_once(',').unwrap(); (a.parse().unwrap(), b.parse().unwrap()) };
        let key = |s: &str| match s { "enter" => KeyCode::Enter, "esc" => KeyCode::Escape, "space" => KeyCode::Space, "v" => KeyCode::KeyV, "z" => KeyCode::KeyZ, "ctrl" => KeyCode::ControlLeft, "p" => KeyCode::KeyP, "q" => KeyCode::KeyQ, "1" => KeyCode::Digit1, "2" => KeyCode::Digit2, "3" => KeyCode::Digit3, "4" => KeyCode::Digit4, "5" => KeyCode::Digit5, "6" => KeyCode::Digit6, "f1" => KeyCode::F1, "r" => KeyCode::KeyR, "tab" => KeyCode::Tab, "period" => KeyCode::Period, _ => panic!("key {s}") };
        match w[..] {
            [] => {}
            ["go", "card", n] => v.push(Do::Go(Aim::On(Hit::Hand(n.parse().unwrap())))),
            ["candidates"] => v.push(Do::Candidates),
            ["go", "bench", n] => v.push(Do::Go(Aim::On(Hit::Bench(n.parse().unwrap())))),
            ["go", "draft", n] => v.push(Do::Go(Aim::On(Hit::Draft(n.parse().unwrap())))),
            ["go", "lock", n] => v.push(Do::Go(Aim::On(Hit::Button(Button::LockDraft(n.parse().unwrap()))))),
            ["go", "fight"] => v.push(Do::Go(Aim::On(Hit::Button(Button::Go)))),
            ["go", "cell", c] => { let (a, b) = cell(c); v.push(Do::Go(Aim::Cell(a, b))) }
            ["go", "foe", c] => { let (a, b) = cell(c); v.push(Do::Go(Aim::Foe(a, b))) }
            ["go", "unit", n] => v.push(Do::Go(Aim::Unit(n.parse().unwrap()))),
            ["go", "metres", x, z] => v.push(Do::Go(Aim::Metres(x.parse().unwrap(), z.parse().unwrap()))),
            ["go", "furnace"] => v.push(Do::Go(Aim::On(Hit::Furnace))),
            ["go", "tower"] => v.push(Do::Go(Aim::Tower)),
            ["go", "garden"] => v.push(Do::Go(Aim::Garden)),
            ["go", "head", k] => v.push(Do::Go(Aim::On(Hit::Head(sim::Kind::from_id(k).unwrap())))),
            ["go", "star", n] => v.push(Do::Go(Aim::On(Hit::Star(n.parse().unwrap())))),
            ["go", "switch", n] => v.push(Do::Go(Aim::On(Hit::Toggle(match n { "light" => ui::Toggle::Light, "ready" => ui::Toggle::NoCooldown, "bloom" => ui::Toggle::NoBud, "safe" => ui::Toggle::MineSafe, "foesafe" => ui::Toggle::FoeSafe, _ => panic!("{n}") })))),
            ["go", "button", n] => v.push(Do::Go(Aim::On(Hit::Button(match n { "confirm" => Button::Confirm, "refresh" => Button::Refresh, "skip" => Button::SkipDraft, "pause" => Button::Pause, "step" => Button::StepOnce, "rewind" => Button::Rewind, "clear" => Button::Clear, "horde" => Button::Horde, "side" => Button::SwitchSide, _ => panic!("{n}") })))),
            ["go", "speed", k] => v.push(Do::Go(Aim::Bar(k.parse().unwrap()))),
            ["go", "trainer"] => v.push(Do::Go(Aim::Pick(Choice::Trainer))),
            ["save", f] => v.push(Do::Save(f.into())),
            ["go", "goon"] => v.push(Do::Go(Aim::Pick(Choice::Continue))),
            ["rule", r] => v.push(Do::Rule(r.into())),
            ["wheel", n] => v.push(Do::Wheel(n.parse().unwrap())),
            ["go", "follow"] => v.push(Do::Go(Aim::Pick(Choice::Follow))),
            ["go", "again"] => v.push(Do::Go(Aim::Pick(Choice::Again))),
            ["go", "flare", n] => v.push(Do::Go(Aim::Pick(Choice::Flare(n.parse().unwrap())))),
            ["go", "other"] => v.push(Do::Go(Aim::Pick(Choice::OtherSide))),
            ["down"] => v.push(Do::Down),
            ["up"] => v.push(Do::Up),
            ["click"] => v.extend([Do::Down, Do::Wait(0.05), Do::Up]),
            ["right"] => v.push(Do::Right),
            ["press", k] => v.push(Do::Press(key(k))),
            ["release", k] => v.push(Do::Release(key(k))),
            ["tap", k] => v.extend([Do::Press(key(k)), Do::Wait(0.05), Do::Release(key(k))]),
            ["wait", t] => v.push(Do::Wait(t.parse().unwrap())),
            ["until", p] => v.push(Do::Until(match p { "plan" => Phase::Plan, "reveal" => Phase::Reveal, "fight" => Phase::Fight, "settle" => Phase::Settle, "over" => Phase::Over, _ => panic!("phase {p}") })),
            ["match"] => v.push(Do::Match),
            ["mark"] => v.push(Do::Mark),
            ["shot", n] => v.push(Do::Shot(n.into())),
            ["say", ref rest @ ..] => v.push(Do::Say(rest.join(" "))),
            _ => panic!("line: {line}"),
        }
    }
    v.push(Do::Quit);
    v
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let (w, h) = a.get(2).map_or((1920, 1080), |s| { let (w, h) = s.split_once('x').unwrap(); (w.parse().unwrap(), h.parse().unwrap()) });
    let seed = a.get(3).map_or(7, |s| s.parse().unwrap());
    let side = if a.get(4).is_some_and(|s| s == "zombies") { Side::Zombies } else { Side::Plants };
    let paths = Paths::find();
    paths.prepare();
    let mut app = App::new();
    let base = DefaultPlugins.set(AssetPlugin { file_path: paths.data.to_string_lossy().into_owned(), ..default() })
        .set(WindowPlugin { primary_window: None, exit_condition: ExitCondition::DontExit, ..default() })
        .set(bevy::pbr::PbrPlugin { gltf_enable_standard_materials: false, ..default() })
        .set(bevy::log::LogPlugin { filter: "warn,wgpu=error".into(), ..default() });
    app.add_plugins(base.disable::<WinitPlugin>()).add_plugins(ScheduleRunnerPlugin::run_loop(Duration::ZERO)).insert_resource(TimeUpdateStrategy::ManualDuration(Duration::from_nanos(16_666_667)))
        .add_plugins((StagePlugin(paths), PlayPlugin { seed, me: side, auto: false }, FieldPlugin, ScreenPlugin))
        .insert_resource(Player { todo: script(&a[0]).into(), wait: 0.0, at: Vec2::new(w as f32 / 2.0, h as f32 * 0.72), goal: None, out: a[1].clone().into(), busy: false, n: 0, calm: 0, patience: 0.0, seen: vec![] })
        .add_systems(Startup, move |mut c: Commands, mut images: ResMut<Assets<Image>>, mut s: ResMut<Session>| {
            s.paused = true;
            let mut t = Image::new_target_texture(w, h, TextureFormat::Rgba8UnormSrgb, None);
            t.texture_descriptor.usage |= TextureUsages::COPY_SRC;
            let t = images.add(t);
            c.spawn((GameEye, Camera3d::default(), Msaa::Sample4, Tonemapping::None, DebandDither::Disabled, ShadowFilteringMethod::Gaussian, IsDefaultUiCamera, Transform::from_xyz(0.0, 14.7, 17.2).looking_at(Vec3::new(0.0, 0.0, 0.9), Vec3::Y), RenderTarget::Image(ImageRenderTarget { handle: t.clone(), scale_factor: 1.0 })));
            c.insert_resource(Film(t));
        })
        .add_systems(First, act);
    // Opened again with a saved match: the question comes first.
    if a.get(5).is_some_and(|f| f == "ask") { app.insert_resource(ui::screen::AskToGoOn(false)); }
    if let Some(f) = a.get(5).filter(|f| *f != "ask" && *f != "-") {
        let ok = app.world_mut().resource_mut::<Session>().restore(&std::fs::read(f).unwrap());
        println!("saved match goes on: {ok}");
        if ok { app.insert_resource(ui::screen::AskToGoOn(true)); }
    }
    if let Some(f) = a.get(6) { app.insert_resource(ui::screen::Memory(f.into())); }
    stage::roster::wait_for_gpu(&mut app);
    std::fs::create_dir_all(&a[1]).unwrap();
    app.run();
}

#[allow(clippy::too_many_arguments, clippy::type_complexity)]
fn act(mut commands: Commands, mut p: ResMut<Player>, mut s: ResMut<Session>, roster: Res<Roster>, gpu: Res<Gpu>, film: Option<Res<Film>>, eye: Query<(&Camera, &Transform), With<GameEye>>,
    hot: Query<(&ComputedNode, &UiGlobalTransform, Option<&Hot>, Option<&Choice>)>, mut moved: MessageWriter<CursorMoved>, mut buttons: MessageWriter<MouseButtonInput>, mut keys: MessageWriter<KeyboardInput>, mut wheel: MessageWriter<MouseWheel>, mut exit: MessageWriter<AppExit>) {
    let (Some(film), Ok((cam, at))) = (film, eye.single()) else { return };
    if p.calm < 25 {
        p.calm = if roster.settled() && gpu.shaders_pending() == 0 { p.calm + 1 } else { 0 };
        if p.calm == 25 { s.paused = false; }
        return;
    }
    if p.busy { return; }
    let window = Entity::PLACEHOLDER;
    let dt = 1.0 / 60.0;
    // The hand moves like a hand: quickly there, never a jump.
    if let Some(g) = p.goal {
        let d = g - p.at;
        let to = if d.length() < 60.0 { p.goal = None; g } else { p.at + d * 0.42 };
        p.at = to;
        moved.write(CursorMoved { window, position: to, delta: None });
        return;
    }
    if p.wait > 0.0 { p.wait -= dt; return; }
    let Some(next) = p.todo.pop_front() else { return };
    let view = GlobalTransform::from(*at);
    let button = |button, state| MouseButtonInput { button, state, window };
    let mut key = |k: KeyCode, state| { keys.write(KeyboardInput { key_code: k, logical_key: Sign::Unidentified(bevy::input::keyboard::NativeKey::Unidentified), state, text: None, repeat: false, window }); };
    match next.clone() {
        Do::Go(aim) => {
            let node = |f: &dyn Fn(Option<&Hot>, Option<&Choice>) -> bool| hot.iter().find(|x| f(x.2, x.3)).map(|(_, t, ..)| t.transform_point2(Vec2::ZERO));
            let world = |g: Vec2, up: f32| to_screen(cam, &view, Vec3::new(g.x, up, g.y));
            let to = match aim {
                Aim::On(h) => node(&|x, _| x.is_some_and(|x| x.0 == h)),
                Aim::Bar(k) => hot.iter().find(|x| x.2.is_some_and(|x| x.0 == Hit::Slider(ui::Slider::Speed))).map(|(n, t, ..)| t.transform_point2(Vec2::new((k - 0.5) * n.size().x, 0.0))),
                Aim::Pick(c) => node(&|_, x| x.is_some_and(|x| *x == c)),
                Aim::Cell(c, r) => world(cell_ground(Cell::new(c, r), s.me), 0.0),
                Aim::Foe(c, r) => world(cell_ground(Cell::new(c, r), s.me.foe()), 0.0),
                Aim::Unit(n) => world(s.unit_at(n), 0.0),
                Aim::Tower => world(Vec2::new(tower_at(s.me, Tower::Main).0.x, 0.0), 1.2),
                Aim::Garden => world(Vec2::new(-1.0, sim::board::ROWS as f32 * 0.65 + 0.45), 0.0),
                Aim::Metres(x, z) => world(Vec2::new(x, z), 0.0),
            };
            match to { Some(t) => p.goal = Some(t), None => println!("!! nothing to point at: {aim:?}") }
        }
        Do::Down => { buttons.write(button(MouseButton::Left, ButtonState::Pressed)); }
        Do::Up => { buttons.write(button(MouseButton::Left, ButtonState::Released)); }
        Do::Right => { buttons.write(button(MouseButton::Right, ButtonState::Pressed)); buttons.write(button(MouseButton::Right, ButtonState::Released)); }
        Do::Save(f) => std::fs::write(f, s.save()).unwrap(),
        Do::Rule(r) => s.rules.set(&r).unwrap(),
        Do::Candidates => {
            let g = &mut s.game;
            for list in g.players.iter_mut().map(|p| &mut p.units).chain(g.seen.iter_mut()) { for (i, u) in list.iter_mut().filter(|u| u.star == 4).enumerate() { (u.bud, u.fifth, u.torn) = (true, true, [3, 6, 9, 12, 14][i % 5]); } }
        }
        Do::Wheel(n) => { wheel.write(MouseWheel { unit: MouseScrollUnit::Line, x: 0.0, y: n, window, phase: bevy::input::touch::TouchPhase::Moved }); }
        Do::Press(k) => key(k, ButtonState::Pressed),
        Do::Release(k) => key(k, ButtonState::Released),
        Do::Wait(t) => p.wait = t,
        Do::Mark => {}
        Do::Match => {
            let more = think(&mut p, &s);
            if s.phase() != Phase::Over { p.todo.push_front(Do::Match); }
            for d in more.into_iter().rev() { p.todo.push_front(d); }
        }
        Do::Until(ph) if s.phase() == Phase::Over && ph != Phase::Over => while p.todo.pop_front().is_some_and(|d| !matches!(d, Do::Mark | Do::Quit)) {},
        Do::Until(ph) => if s.phase() != ph { p.patience += dt; if p.patience > 90.0 { println!("!! still {:?}, wanted {ph:?}", s.phase()); p.patience = 0.0; } else { p.todo.push_front(next); } } else { p.patience = 0.0; },
        Do::Say(t) => { let me = &s.game.players[s.me.i()]; println!("{t}: night {} {:?} light {} hand {:?} units {:?} towers {:?}", s.game.night, s.phase(), me.light, me.hand, me.units.iter().map(|u| (u.kind, u.star, u.cell.col, u.cell.row, u.fifth, u.torn)).collect::<Vec<_>>(), [s.game.players[0].towers, s.game.players[1].towers]); }
        Do::Shot(name) => {
            p.busy = true;
            p.n += 1;
            let file = p.out.join(format!("{name}.png"));
            commands.spawn(Screenshot::image(film.0.clone())).observe(move |e: On<ScreenshotCaptured>, mut p: ResMut<Player>| {
                if let Ok(d) = e.image.clone().try_into_dynamic() { d.to_rgb8().save(&file).unwrap(); }
                p.busy = false;
            });
        }
        Do::Quit => { println!("{} pictures", p.n); exit.write(AppExit::Success); }
    }
}

/// Rows from the middle to the edges.
fn middle_out() -> Vec<u8> {
    let mid = (sim::board::ROWS as i32 + 1) / 2;
    let mut v: Vec<u8> = (1..=sim::board::ROWS).collect();
    v.sort_by_key(|r| (*r as i32 - mid).abs());
    v
}

/// One decision at a time, from what a player can see. Pictures are taken the first time something happens.
fn think(p: &mut Player, s: &Session) -> Vec<Do> {
    let g = &s.game;
    let me = &g.players[s.me.i()];
    let click = || vec![Do::Down, Do::Wait(0.05), Do::Up];
    let mut v = vec![];
    let mut first = |name: &str| { let new = !p.seen.iter().any(|x| x == name); if new { p.seen.push(name.into()); } new };
    match g.phase {
        Phase::Plan if !me.shown.is_empty() => {
            let worth = |k: &sim::Kind| (*k == me.deck.ace) as i32 * 10 + me.units.iter().filter(|u| u.kind == *k && u.star < 5).map(|u| u.star as i32).max().unwrap_or(0);
            let mut order: Vec<usize> = (0..me.shown.len()).collect();
            order.sort_by_key(|i| -worth(&me.shown[*i]));
            if first("draft") { v.extend([Do::Wait(0.4), Do::Shot("m01_draft".into())]); }
            let take = if me.deck.uniform { sim::game::DRAFT_LIMIT as usize } else { 2 };
            for (n, i) in order.iter().take(take).enumerate() {
                v.push(Do::Go(Aim::On(Hit::Draft(*i as u8))));
                v.extend(click());
                v.push(Do::Wait(0.15));
                if n == 0 && first("kept") { v.push(Do::Shot("m02_kept_one".into())); }
            }
            if me.deck.uniform {
                v.push(Do::Go(Aim::On(Hit::Button(Button::Confirm))));
                v.extend(click());
            }
        }
        Phase::Plan => {
            let taken = |c: Cell| me.units.iter().any(|u| u.cell == c);
            // The ace first, then stars, then new bodies: walnuts in front, the others behind them.
            let mut best: Option<(i32, usize, Cell, bool)> = None;
            for (i, k) in me.hand.iter().enumerate() {
                let ace = *k == me.deck.ace;
                let price = me.cost(&s.rules, *k);
                if price > me.light { continue; }
                if let Some(u) = me.twin(*k).map(|n| &me.units[n]) {
                    let w = 20 + ace as i32 * 30 + u.star as i32;
                    if best.is_none_or(|b| w > b.0) { best = Some((w, i, u.cell, true)); }
                } else if me.units.len() < me.cap as usize {
                    let front = matches!(k, sim::Kind::Nut | sim::Kind::Buckethead | sim::Kind::Normal);
                    let cols: &[u8] = if front { &[1, 2] } else { &[4, 3, 5, 6, 7] };
                    let cell = middle_out().iter().flat_map(|r| cols.iter().map(move |c| Cell::new(*c, *r))).find(|c| !taken(*c));
                    let w = 10 + ace as i32 * 45 + front as i32 * 5;
                    if let Some(c) = cell.filter(|_| best.is_none_or(|b| w > b.0)) { best = Some((w, i, c, false)); }
                }
            }
            if me.units.iter().any(|u| u.fifth) && first("candidate_plan") { v.extend([Do::Wait(0.6), Do::Shot("m06_candidate_plan".into())]); }
            if let Some((_, i, c, up)) = best {
                // Anywhere will do for a card that melts into somebody: it finds him by itself.
                let to = Cell::all().filter(|x| up && !taken(*x)).max_by_key(|x| x.row.abs_diff(c.row) + x.col.abs_diff(c.col)).unwrap_or(c);
                v.extend([Do::Go(Aim::On(Hit::Hand(i as u8))), Do::Down, Do::Go(Aim::Cell(to.col, to.row)), Do::Wait(0.15)]);
                let fifth = up && me.at(c).is_some_and(|n| me.units[n].star == 4);
                let name = if fifth { "m05_fifth_card" } else if up && me.units.iter().any(|u| u.kind == me.hand[i] && u.star == me.level + 1 && !u.fifth) { "m17_chain" } else if up { "m04_star_up" } else { "m03_drag" };
                if first(name) { v.extend([Do::Wait(0.2), Do::Shot(name.into())]); }
                v.push(Do::Up);
                if name == "m17_chain" && first("chain") { v.extend([Do::Wait(0.12), Do::Shot("m17a_flying".into()), Do::Wait(0.42), Do::Shot("m17b_second".into()), Do::Wait(0.5), Do::Shot("m17c_done".into())]); }
                v.push(Do::Wait(0.3));
                if fifth { v.extend([Do::Go(Aim::Garden), Do::Shot("m06_bud".into())]); }
            } else {
                // Once per match somebody is moved, to see that too.
                let free = Cell::all().find(|c| c.col == 3 && !taken(*c));
                if let (Some(u), Some(to), true) = (me.units.iter().find(|u| u.cell.col > 3), free, g.night >= 3 && first("moved")) {
                    v.extend([Do::Go(Aim::Cell(u.cell.col, u.cell.row)), Do::Down, Do::Go(Aim::Cell(to.col, to.row)), Do::Wait(0.35), Do::Shot("m07_move".into()), Do::Up, Do::Wait(0.3)]);
                } else {
                    println!("night {}: light {} hand {:?} units {:?} towers {:?}", g.night, me.light, me.hand, me.units.iter().map(|u| (u.kind, u.star, u.cell.col, u.cell.row, u.bud)).collect::<Vec<_>>(), [g.players[0].towers, g.players[1].towers]);
                    v.push(Do::Go(Aim::On(Hit::Button(Button::Go))));
                    if first("go") { v.push(Do::Shot("m08_go".into())); }
                    v.extend(click());
                    for i in (s.rules.hand_limit..me.hand.len()).rev() {
                        v.push(Do::Go(Aim::On(Hit::Hand(i as u8))));
                        v.extend(click());
                    }
                    v.push(Do::Wait(0.5));
                }
            }
        }
        Phase::Fight => {
            let Some(b) = &g.battle else { return v };
            let mine = |n: &usize| b.units[*n].side == s.me && b.units[*n].up();
            let foe = (0..b.units.len()).filter(|n| b.units[*n].side != s.me && b.units[*n].up()).min_by_key(|n| b.units[*n].hp);
            let at = |n: usize| { let p = s.unit_at(n); Aim::Metres(p.x, p.y) };
            if let (Some(u), Some(f)) = (b.ult_of(s.me), foe) {
                // It goes off by itself; the hand only points.
                let f = s.unit_at(f);
                v.extend([Do::Go(Aim::Metres(f.x, f.y)), Do::Wait(0.15)]);
                if u.t > 40 && first("ult") { v.push(Do::Shot("m12_ultimate".into())); }
                return v;
            }
            if b.units.iter().any(|u| u.bud && !u.alive() && !u.bud_safe) && first("fallen") {
                v.extend([Do::Wait(0.8), Do::Shot("m10_fallen_candidate".into())]);
            } else if b.units.iter().any(|u| u.bud && u.alive() && u.bud_left * 2 < s.rules.bud_time[0]) && first("candidate") {
                v.push(Do::Shot("m09_candidate".into()));
            } else {
                let ace = (0..b.units.len()).filter(mine).max_by_key(|n| (b.units[*n].ace, b.units[*n].atk));
                if let Some(n) = ace { v.push(Do::Go(at(n))); }
                let crowd = b.units.iter().filter(|u| u.up() && u.hp < u.max_hp).count();
                if crowd >= 5 && first("crowd") { v.push(Do::Shot("m13_crowd".into())); }
                if b.tick > 60 && first("fight") { v.push(Do::Shot("m14_fight".into())); }
                v.push(Do::Wait(0.25));
            }
        }
        Phase::Settle => {
            let worse = g.scores.last().is_some_and(|x| x * s.me.forward() < 0);
            let name = if worse { "m15_night_lost" } else { "m16_night_won" };
            if first(name) { v.extend([Do::Wait(1.4), Do::Shot(name.into())]); }
            v.push(Do::Wait(0.2));
        }
        _ => v.push(Do::Wait(0.1)),
    }
    v
}
