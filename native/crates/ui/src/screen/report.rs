//! A local, read-only modal. No game orders, network messages or pause changes.
use super::{Choice, Loading, Raw, Screen, kit::*, lan};
use crate::types::{Hit, In, Out};
use bevy::{input::ButtonState, prelude::*};
use play::{Session, lan::Lan};
use sim::{HP, Phase, Side, Unit, game::NightReport};

const LIMIT: usize = 10;
const COLUMNS: [(&str, f32); 5] = [("伤害", 108.0), ("承伤", 108.0), ("治疗", 108.0), ("击杀", 76.0), ("贡献", 120.0)];
const SCORE: u8 = 4;

#[derive(Clone, Copy, PartialEq, Debug)]
pub(super) struct View {
    phase: Phase,
    page: usize,
    sort: u8,
}

fn available(s: &Screen, game: &Session) -> bool {
    let hands = &s.seat.hands;
    !s.asking && !hands.menu() && !hands.trainer() && hands.holding().is_none() && !super::pacts::modal(s, game)
        && matches!(game.phase(), Phase::Plan | Phase::Settle | Phase::Over)
        && game.game.last_report().is_some()
}

fn pages(report: NightReport<'_>) -> usize {
    let units = &report.battle.units;
    let plants = units.iter().filter(|u| u.side == Side::Plants).count();
    plants.max(units.len() - plants).div_ceil(LIMIT).max(1)
}

/// Never send a report press through to the hand. Require release on the original button.
/// A focus loss cancels the whole frame, not just the last event.
pub(super) fn capture(s: &mut Screen, game: &Session, raw: &mut Raw, over: Option<Choice>, blurred: bool) -> bool {
    let open = s.report.is_some();
    if !available(s, game) {
        s.report = None;
        if open || s.chosen == Some(Choice::Report) { s.chosen = None; }
        return open;
    }
    let modified = raw.held.any_pressed([KeyCode::AltLeft, KeyCode::AltRight, KeyCode::ControlLeft, KeyCode::ControlRight]);
    let toggle = !modified && raw.held.just_pressed(KeyCode::KeyB);
    let entry = over == Some(Choice::Report) || s.chosen == Some(Choice::Report);
    if !open && !toggle && !(entry && !raw.buttons.is_empty()) { return false; }
    if blurred || s.report.is_some_and(|v| v.phase != game.phase() && game.phase() != Phase::Over) {
        s.report = None;
        s.chosen = None;
        return true;
    }
    let mut action = None;
    for b in raw.buttons.read() {
        match (b.button, b.state) {
            (MouseButton::Left, ButtonState::Pressed) => s.chosen = over,
            (MouseButton::Left, ButtonState::Released) => action = s.chosen.take().filter(|c| Some(*c) == over),
            (MouseButton::Right, ButtonState::Pressed) if open => action = Some(Choice::ReportClose),
            _ => {}
        }
    }
    if toggle || open && raw.held.just_pressed(KeyCode::Escape) {
        action = Some(if open { Choice::ReportClose } else { Choice::Report });
        s.chosen = None;
    }
    match (action, &mut s.report) {
        (Some(Choice::Report), None) => {
            // Release any previous widget press or held preview key, but keep the draft selections.
            for e in [In::Blur, In::Leave] {
                for out in s.seat.feed(s.now(), e, &game.rules, &game.game) {
                    if let Out::Show(effect) = out { s.show(effect); }
                }
            }
            s.report = Some(View { phase: game.phase(), page: 0, sort: SCORE });
        }
        (Some(Choice::ReportClose), _) => s.report = None,
        (Some(Choice::ReportPage(delta)), Some(view)) => {
            let count = game.game.last_report().map_or(1, pages);
            view.page = view.page.saturating_add_signed(delta as isize).min(count - 1);
        }
        (Some(Choice::ReportSort(sort)), Some(view)) if sort <= SCORE => {
            view.sort = sort;
            view.page = 0;
        }
        _ => {}
    }
    true
}

#[derive(Component)]
pub(super) struct TimeLeft;

fn clock(game: &Session) -> Option<String> {
    let g = &game.game;
    if !g.mode.online || g.phase != Phase::Plan { return None; }
    let i = game.me.i();
    let secs = |n: i32| (n.max(0) as u32).div_ceil(sim::TPS as u32);
    Some(if g.players[i].ready { "已准备 · 联机不暂停".into() }
        else { format!("联机不暂停 · 距开战 {} 秒", secs(g.time[i])) })
}

#[derive(PartialEq)]
pub(super) struct Snapshot {
    phase: Phase,
    night: u8,
    ticks: i32,
    score: i32,
    online: bool,
    me: Side,
    view: Option<View>,
}

/// Rebuild only for a changed result or local control, not for each clock tick.
#[allow(clippy::too_many_arguments)]
pub(super) fn build(mut commands: Commands, mut s: ResMut<Screen>, game: Res<Session>, t: Res<Theme>,
    net: Res<Lan>, room: Res<lan::Lobby>, loading: Option<Res<Loading>>,
    mut drawn: Local<Option<(Snapshot, Entity)>>, mut timers: Query<&mut Text, With<TimeLeft>>) {
    if loading.is_some() || room.visible(net.status(), &game) || !available(&s, &game) {
        if let Some((_, e)) = drawn.take() { commands.entity(e).despawn(); }
        if s.report.take().is_some() { s.chosen = None; }
        return;
    }
    // A new draft always owns the screen, even if the last settlement was inspected.
    if s.report.is_some_and(|v| v.phase != game.phase() && game.phase() != Phase::Over) {
        s.report = None;
        s.chosen = None;
    }
    let Some(r) = game.game.last_report() else { return };
    let key = Snapshot { phase: game.phase(), night: r.night, ticks: r.battle.tick, score: r.score,
        online: game.game.mode.online, me: game.me, view: s.report };
    if drawn.as_ref().is_some_and(|(old, _)| *old == key) {
        if let Ok(mut timer) = timers.single_mut() && let Some(now) = clock(&game) && timer.0 != now { timer.0 = now; }
        return;
    }
    if let Some((_, e)) = drawn.take() { commands.entity(e).despawn(); }
    let e = if let Some(view) = s.report {
        commands.spawn((GlobalZIndex(15), Hot(Hit::Panel), Node { position_type: PositionType::Absolute,
            width: percent(100), height: percent(100), justify_content: JustifyContent::Center,
            align_items: AlignItems::Center, ..default() }, BackgroundColor(Color::srgba(0.02, 0.02, 0.06, 0.84))))
            .with_children(|p| details(p, &t, &game, r, view)).id()
    } else {
        let plan = game.phase() == Phase::Plan;
        let at = if plan { Node { position_type: PositionType::Absolute, top: px(18),
            left: px(if key.online { 320 } else { 90 }), ..default() } } else {
            Node { position_type: PositionType::Absolute, bottom: px(if key.phase == Phase::Settle { 18 } else { 130 }), width: percent(100),
                justify_content: JustifyContent::Center, ..default() }
        };
        commands.spawn((GlobalZIndex(9), at)).with_children(|p| {
            p.spawn((Choice::Report, Hot(Hit::Panel), plain_button(56.0))).with_children(|p| {
                if plan {
                    p.spawn(bold(&t, format!("第 {} 夜战报  B", r.night), 25.0, GOLD));
                } else {
                    p.spawn(bold(&t, "本场 MVP", 29.0, GOLD));
                    for side in Side::BOTH {
                        let (name, tint) = team(side);
                        let best = r.mvp(side).map_or("暂无", |u| u.kind.zh());
                        p.spawn(bold(&t, format!("{name} · {best}"), 25.0, tint));
                    }
                    p.spawn(text(&t, "战报  B", 20.0, SOFT));
                }
            });
        }).id()
    };
    *drawn = Some((key, e));
}

fn team(side: Side) -> (&'static str, Color) {
    if side == Side::Plants { ("植物", LEAF) } else { ("僵尸", LILAC) }
}

fn numbers(u: &Unit) -> [i64; 5] {
    [i64::from(u.dealt), i64::from(u.taken), i64::from(u.healed), i64::from(u.kills), NightReport::contribution(u)]
}

/// HP and healing in tenths; contribution in twentieths, shown without trailing zeroes.
fn amount(n: i64, column: usize) -> String {
    let divisor = match column { 3 => 1, 4 => 2 * HP, _ => HP } as i64;
    if n % divisor == 0 { return (n / divisor).to_string(); }
    let fraction = (n % divisor) * 100 / divisor;
    format!("{}.{fraction:02}", n / divisor).trim_end_matches('0').to_owned()
}

fn label(p: &mut ChildSpawnerCommands, t: &Theme, text: &str, width: f32, color: Color, action: Option<Choice>) {
    let mut e = p.spawn(Node { width: px(width), height: px(39), justify_content: JustifyContent::Center,
        align_items: AlignItems::Center, border_radius: round(), overflow: Overflow::clip(), ..default() });
    if let Some(action) = action { e.insert((action, Hot(Hit::Panel), BackgroundColor(Color::srgba(0.42, 0.36, 0.65, 0.20)))); }
    e.with_child(bold(t, text, if text.len() > 8 && text.is_ascii() { 17.0 } else { 23.0 }, color));
}

fn details(p: &mut ChildSpawnerCommands, t: &Theme, game: &Session, r: NightReport<'_>, view: View) {
    p.spawn((Node { flex_direction: FlexDirection::Column, padding: UiRect::all(px(22)), row_gap: px(14),
        border_radius: BorderRadius::all(px(22)), border: UiRect::all(px(2)), ..default() },
        BorderColor::all(LILAC.with_alpha(0.4)), BackgroundColor(Color::srgb(0.09, 0.078, 0.17)))).with_children(|p| {
        p.spawn(Node { justify_content: JustifyContent::SpaceBetween, ..row(14.0) }).with_children(|p| {
            p.spawn(bold(t, format!("第 {} 夜战报", r.night), 34.0, GOLD));
            let score = i64::from(r.score) * i64::from(game.me.forward());
            p.spawn(text(t, format!("交战 {:.1} 秒   我方塔分差 {score:+}", r.battle.tick as f32 / sim::TPS as f32), 24.0, CREAM));
            if let Some(now) = clock(game) { p.spawn((TimeLeft, bold(t, now, 24.0, GOLD))); }
            label(p, t, "关闭  Esc", 152.0, CREAM, Some(Choice::ReportClose));
        });
        p.spawn(Node { column_gap: px(16), align_items: AlignItems::Start, ..default() }).with_children(|p| {
            for side in Side::BOTH { table(p, t, r, view, side, side == game.me); }
        });
        p.spawn(Node { justify_content: JustifyContent::SpaceBetween, ..row(10.0) }).with_children(|p| {
            p.spawn(bold(t, "MVP 按贡献评选：伤害 + 承伤 × 0.5 + 治疗 + 击杀 × 100", 23.0, GOLD));
            let count = pages(r);
            if count > 1 {
                p.spawn(row(10.0)).with_children(|p| {
                    label(p, t, "上一页", 115.0, CREAM, (view.page > 0).then_some(Choice::ReportPage(-1)));
                    p.spawn(text(t, format!("{} / {count}", view.page + 1), 22.0, CREAM));
                    label(p, t, "下一页", 115.0, CREAM, (view.page + 1 < count).then_some(Choice::ReportPage(1)));
                });
            }
            p.spawn(text(t, "点击列名排序 · 坐标为列 / 行", 22.0, SOFT));
        });
        p.spawn(text(t, "伤害与承伤按实际扣除的生命和护甲统计，不含临时护盾。治疗仅计有效回血，击杀不计可复生的倒地。", 21.0, SOFT));
    });
}

fn table(p: &mut ChildSpawnerCommands, t: &Theme, r: NightReport<'_>, view: View, side: Side, mine: bool) {
    let (name, tint) = team(side);
    let mut rows: Vec<_> = r.ranked(side).into_iter().enumerate().collect();
    let mvp = rows.first().filter(|(_, u)| NightReport::contribution(u) > 0).map(|(_, u)| u.kind.zh());
    let sums = rows.iter().fold([0i64; 5], |mut total, (_, u)| {
        for (n, v) in total.iter_mut().zip(numbers(u)) { *n += v; }
        total
    });
    let by = usize::from(view.sort).min(COLUMNS.len() - 1);
    if by != SCORE as usize { rows.sort_by_key(|(_, u)| std::cmp::Reverse(numbers(u)[by])); }
    const NAME: f32 = 286.0;
    p.spawn((Node { flex_direction: FlexDirection::Column, padding: UiRect::all(px(8)),
        row_gap: px(3), border_radius: round(), ..default() }, BackgroundColor(tint.with_alpha(0.06)))).with_children(|p| {
        p.spawn(Node { justify_content: JustifyContent::SpaceBetween, ..row(10.0) }).with_children(|p| {
            p.spawn(bold(t, format!("{name} · {}   {} 人", if mine { "我方" } else { "对方" }, rows.len()), 28.0, tint));
            p.spawn(bold(t, format!("MVP  {}", mvp.unwrap_or("暂无")), 25.0, GOLD));
        });
        p.spawn(row(2.0)).with_children(|p| {
            label(p, t, "参战单位", NAME, SOFT, None);
            for (i, (heading, width)) in COLUMNS.iter().enumerate() {
                label(p, t, heading, *width, if i == by { GOLD } else { CREAM }, Some(Choice::ReportSort(i as u8)));
            }
        });
        if rows.is_empty() { p.spawn(text(t, "本夜没有参战单位", 24.0, SOFT)); }
        for &(rank, u) in rows.iter().skip(view.page * LIMIT).take(LIMIT) {
            let best = rank == 0 && mvp.is_some();
            let bg = if best { GOLD.with_alpha(0.13) } else { DARK };
            p.spawn((Node { height: px(45), border_radius: round(), ..row(2.0) }, BackgroundColor(bg))).with_children(|p| {
                p.spawn(Node { width: px(NAME), padding: UiRect::left(px(7)), ..row(7.0) }).with_children(|p| {
                    p.spawn((ImageNode::new(t.face(u.kind)), Node { width: px(40), height: px(40), ..default() }));
                    p.spawn(bold(t, format!("{} {}★", u.kind.zh(), u.star), 22.0, if best { GOLD } else { CREAM }));
                    p.spawn(text(t, format!("{}/{}", u.home.col, u.home.row), 20.0, SOFT));
                });
                for (i, n) in numbers(u).into_iter().enumerate() {
                    label(p, t, &amount(n, i), COLUMNS[i].1, if i == by { tint } else if n == 0 { SOFT } else { CREAM }, None);
                }
            });
        }
        p.spawn(row(2.0)).with_children(|p| {
            label(p, t, "阵营合计", NAME, tint, None);
            for (i, n) in sums.into_iter().enumerate() { label(p, t, &amount(n, i), COLUMNS[i].1, tint, None); }
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use bevy::{input::{keyboard::{Key, KeyboardInput}, mouse::{MouseButtonInput, MouseWheel}},
        ui::{ComputedNode, ComputedStackIndex, UiGlobalTransform, UiScale}, window::{CursorLeft, WindowFocused}};
    use play::{Order, lan::LanRequest};
    use sim::{Battle, Kind, Setup, Spawn, game::{Cmd, Mode}};
    use stage::pointer::Pointer;
    use std::time::Instant;

    // Real screen input and hierarchy, no window, sockets, renderer or game loop.
    fn fixture(per_side: usize, phase: Phase) -> App {
        let mut session = Session::new(3, Side::Zombies, false, &mut vec![]);
        session.computer = [None, None];
        let g = &mut session.game;
        g.mode = Mode::ONLINE;
        g.night = if phase == Phase::Plan { 2 } else { 1 };
        g.phase = phase;
        g.scores.push(3);
        let p = &mut g.players[1];
        p.shown = std::mem::take(&mut p.hand);
        let mut units = vec![];
        for kind in [Kind::Nut, Kind::BellRunner] {
            for cell in sim::Cell::all().take(per_side) { units.push(Spawn::new(kind, 2, cell.col, cell.row)); }
        }
        let mut b = Battle::new(&session.rules, &Setup { units, ..Setup::default() });
        for (i, u) in b.units.iter_mut().enumerate() {
            u.dealt = 10 * (i + 1) as i32;
            u.taken = i as i32;
            u.healed = 21;
            u.kills = 1;
        }
        b.over = true;
        g.battle = Some(b);
        let mut app = App::new();
        app.insert_resource(session).insert_resource(Screen::new(Side::Zombies))
            .insert_resource(Pointer { screen: Vec2::ZERO, ground: None, moved: Instant::now(), clicked: Instant::now(), over_ui: false })
            .init_resource::<Theme>().init_resource::<lan::Lobby>().init_resource::<Lan>()
            .init_resource::<Time<Real>>().init_resource::<UiScale>().init_resource::<ButtonInput<KeyCode>>()
            .add_message::<Order>().add_message::<LanRequest>().add_message::<KeyboardInput>()
            .add_message::<MouseButtonInput>().add_message::<MouseWheel>().add_message::<WindowFocused>().add_message::<CursorLeft>()
            .add_systems(Update, (super::super::listen, build).chain());
        app.update();
        app
    }

    fn key(app: &mut App, key_code: KeyCode) {
        app.world_mut().write_message(KeyboardInput { key_code, logical_key: Key::Escape, state: ButtonState::Pressed,
            text: None, repeat: false, window: Entity::PLACEHOLDER });
    }

    fn tap(app: &mut App, code: KeyCode) {
        app.world_mut().resource_mut::<ButtonInput<KeyCode>>().press(code);
        key(app, code);
        app.update();
        app.world_mut().resource_mut::<ButtonInput<KeyCode>>().reset(code);
    }

    fn labels(app: &mut App) -> Vec<String> {
        app.world_mut().query::<&Text>().iter(app.world()).map(|t| t.0.clone()).collect()
    }

    // Fake only the computed hit box; the button must actually have been mounted.
    fn click(app: &mut App, action: Choice) {
        let button = app.world_mut().query::<(Entity, &Choice)>().iter(app.world()).find(|(_, c)| **c == action).unwrap().0;
        app.world_mut().entity_mut(button).insert((ComputedNode { size: Vec2::splat(80.0), ..default() },
            ComputedStackIndex(10), InheritedVisibility::VISIBLE, UiGlobalTransform::default()));
        for state in [ButtonState::Pressed, ButtonState::Released] {
            app.world_mut().write_message(MouseButtonInput { button: MouseButton::Left, state, window: Entity::PLACEHOLDER });
            app.update();
        }
    }

    #[test]
    fn summary_during_settlement_keeps_the_b_key_and_both_actual_mvp_names() {
        let mut app = fixture(3, Phase::Settle);
        let words = labels(&mut app);
        assert!(words.contains(&format!("植物 · {}", Kind::Nut.zh())));
        assert!(words.contains(&format!("僵尸 · {}", Kind::BellRunner.zh())));
        tap(&mut app, KeyCode::KeyB);
        assert!(app.world().resource::<Screen>().report.is_some());
        tap(&mut app, KeyCode::KeyB);
        assert!(app.world().resource::<Screen>().report.is_none());
        assert!(app.world().resource::<Messages<Order>>().is_empty());
    }

    #[test]
    fn dual_tables_fit_twenty_and_only_larger_crowds_paginate() {
        assert_eq!(amount(1, 4), "0.05");
        assert_eq!(amount(12, 2), "1.2");
        assert_eq!(amount(3, 3), "3");
        let mut app = fixture(10, Phase::Over);
        let content = labels(&mut app);
        assert!(content.iter().any(|s| s == "本场 MVP"));
        for prefix in ["植物 · ", "僵尸 · ", "战报  B"] {
            assert!(content.iter().any(|s| s.starts_with(prefix)));
        }
        click(&mut app, Choice::Report);
        let words = labels(&mut app);
        assert_eq!(words.iter().filter(|w| w.ends_with("2★")).count(), 20);
        for col in ["伤害", "承伤", "治疗", "击杀", "贡献", "阵营合计"] {
            assert_eq!(words.iter().filter(|w| w.as_str() == col).count(), 2);
        }
        assert!(words.iter().any(|s| s.contains("我方塔分差 -3")));
        assert!(!words.iter().any(|s| s == "下一页"));
        click(&mut app, Choice::ReportSort(1));
        assert_eq!(app.world().resource::<Screen>().report.unwrap().sort, 1);
        click(&mut app, Choice::ReportClose);
        assert!(app.world().resource::<Screen>().report.is_none());
        let mut app = fixture(11, Phase::Settle);
        click(&mut app, Choice::Report);
        click(&mut app, Choice::ReportPage(1));
        assert_eq!(labels(&mut app).iter().filter(|w| w.ends_with("2★")).count(), 2);
        assert!(app.world().resource::<Messages<Order>>().is_empty());
        let g = &mut app.world_mut().resource_mut::<Session>().game;
        g.phase = Phase::Plan;
        g.night = 2;
        app.update();
        assert!(app.world().resource::<Screen>().report.is_none());
    }

    #[test]
    fn modal_keeps_online_draft_locks_and_does_not_send_orders_or_stop_the_clock() {
        let mut app = fixture(10, Phase::Plan);
        tap(&mut app, KeyCode::Digit2);
        app.world_mut().resource_mut::<ButtonInput<KeyCode>>().press(KeyCode::ShiftLeft);
        tap(&mut app, KeyCode::Numpad5);
        app.world_mut().resource_mut::<ButtonInput<KeyCode>>().reset(KeyCode::ShiftLeft);
        let hash = app.world().resource::<Session>().game.hash();
        tap(&mut app, KeyCode::KeyB);
        assert!(app.world().resource::<Screen>().report.is_some());
        for k in [KeyCode::KeyR, KeyCode::Digit3, KeyCode::Enter, KeyCode::F1] { key(&mut app, k); }
        app.update();
        assert_eq!(app.world().resource::<Session>().game.hash(), hash);
        assert!(app.world().resource::<Messages<Order>>().is_empty());
        app.world_mut().resource_mut::<Session>().game.time[1] = 1;
        app.update();
        assert!(labels(&mut app).iter().any(|s| s.contains("联机不暂停 · 距开战 1 秒")));
        tap(&mut app, KeyCode::Escape);
        let s = app.world().resource::<Screen>();
        assert!(s.report.is_none() && !s.seat.hands.menu());
        assert_eq!((s.seat.hands.kept(), s.seat.hands.draft_locks()), (&[1][..], 16));
        for k in [KeyCode::KeyR, KeyCode::Enter, KeyCode::KeyR] { key(&mut app, k); }
        app.update();
        let orders: Vec<_> = app.world_mut().resource_mut::<Messages<Order>>().drain().collect();
        assert!(matches!(orders.as_slice(), [Order::Plan(Cmd::RefreshLocked { mask: 16 })]));
    }

    #[test]
    fn focus_loss_lobby_and_new_fight_take_precedence() {
        let mut app = fixture(1, Phase::Plan);
        tap(&mut app, KeyCode::KeyB);
        app.world_mut().write_message(WindowFocused { window: Entity::PLACEHOLDER, focused: false });
        key(&mut app, KeyCode::Enter);
        app.update();
        assert!(app.world().resource::<Screen>().report.is_none());
        assert!(app.world().resource::<Messages<Order>>().is_empty());
        click(&mut app, Choice::Report);
        app.world_mut().resource_mut::<lan::Lobby>().open = true;
        tap(&mut app, KeyCode::KeyB);
        assert!(app.world().resource::<Screen>().report.is_none());
        assert!(labels(&mut app).is_empty());
        app.world_mut().resource_mut::<lan::Lobby>().open = false;
        app.world_mut().resource_mut::<Session>().game.phase = Phase::Fight;
        app.update();
        assert!(labels(&mut app).is_empty());
    }
}
