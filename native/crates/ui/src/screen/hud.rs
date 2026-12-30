//! Panels and labels. Each part is rebuilt only when what it shows has changed; `place` moves things every frame.
use super::{Choice, Loading, Screen, kit::*, lan};
use crate::story::{Ink, Line};
use crate::types::{Button, Hit, *};
use crate::words;
use bevy::{prelude::*, ui::{UiScale, UiTransform, Val2}};
use play::{merge::Merges, Session, cell_ground, field::Body, scenery::tower_at};
use sim::{Kind, Side, board::{TOWERS, Tower}, game::Phase as Stage};
use stage::{pointer::{GameEye, Pointer}, rig::to_screen};
use std::collections::HashMap;

#[derive(Resource, Default)]
pub struct Parts(HashMap<String, (String, Entity)>, /** What the trainer covered when they were built. */ f32);

/// Hangs over a point of the world.
#[derive(Component)]
pub struct Over(Vec3);
/// Hangs over the head of a unit of the fight.
#[derive(Component)]
pub struct OverUnit(usize, f32);
/// Hangs over the head of a character while planning.
#[derive(Component)]
pub struct OverBody(Side, u32);
/// Head-label priority and a first-frame fallback before layout measures its children.
#[derive(Component)]
pub struct Stacks { priority: u8, estimate: Vec2 }
#[derive(Component)]
pub struct Fill(usize);
/// Opens from this size to its own within a moment, standing on its lower edge.
#[derive(Component)]
pub struct Grows(f32);
#[derive(Component)]
pub struct AtMouse;
/// Trembles when the rules refuse for this reason.
#[derive(Component)]
pub struct Trembles(pub Reason);

struct Make<'a, 'w, 's> { c: &'a mut Commands<'w, 's>, parts: &'a mut Parts, seen: Vec<String> }
impl Make<'_, '_, '_> {
    /// Shows a part; `sig` says everything its look depends on.
    fn part(&mut self, name: &str, sig: String, make: impl FnOnce(&mut Commands) -> Entity) {
        self.seen.push(name.to_string());
        if self.parts.0.get(name).is_some_and(|p| p.0 == sig) {
            return;
        }
        if let Some((_, e)) = self.parts.0.remove(name) {
            self.c.entity(e).despawn();
        }
        let e = make(self.c);
        self.parts.0.insert(name.to_string(), (sig, e));
    }
    /// Everything not shown this frame goes away.
    fn finish(self) {
        let (seen, c) = (self.seen, self.c);
        self.parts.0.retain(|k, v| {
            let keep = seen.contains(k);
            if !keep {
                c.entity(v.1).despawn();
            }
            keep
        });
    }
}

fn label() -> impl Bundle {
    (Node { position_type: PositionType::Absolute, column_gap: px(4), align_items: AlignItems::Center, ..default() }, UiTransform::from_translation(Val2::percent(-50.0, -100.0)))
}

/// The sign of an ultimate: over everything else its owner has over his head, or beside it at the edge of the screen.
#[derive(Component)]
pub struct Sign;

/// How long the way to the bench takes.
pub const SEAT_TIME: f32 = 0.38;
/// A seat of the bench: which, and whether it is free. Free ones wave when the bench is the way out, all shake when none is.
#[derive(Component)]
pub struct Seated(u8, bool);
/// A face on its way from the board to a seat: from where, which seat, since when.
#[derive(Component)]
pub struct Flies(Vec3, u8, f32);

/// What a seat shows: its owner and whether his face has arrived; whether it invites; whose face waits there half seen;
/// the price that is still due for him and whether there is too little light.
#[derive(Default)]
struct Chair<'a> { who: Option<(&'a sim::game::Fighter, bool)>, glow: bool, dream: Option<Kind>, price: Option<(i32, bool)> }

fn seat(p: &mut ChildSpawnerCommands, t: &Theme, r: &sim::Rules, i: usize, high: f32, x: Chair) {
    let wide = (high * 0.74).floor();
    let mut e = p.spawn((Hot(Hit::Bench(i as u8)), Seated(i as u8, x.who.is_none()), Node { width: px(wide), height: px(high), border: UiRect::all(px(2)), border_radius: BorderRadius::all(px(9)), ..default() }, UiTransform::default(), BorderColor::all(if x.glow { GOLD } else { Color::srgba(0.6, 0.58, 0.78, if x.who.is_some() { 0.0 } else { 0.3 }) }), BackgroundColor(if x.glow { Color::srgba(0.42, 0.32, 0.14, 0.75) } else { Color::srgba(0.106, 0.094, 0.21, 0.35) })));
    if x.glow { e.insert(BoxShadow::new(GOLD.with_alpha(0.55), px(0), px(0), px(1), px(12))); }
    let face = |k: Kind, a: f32| (ImageNode::new(t.face(k)).with_color(Color::WHITE.with_alpha(a)), Node { position_type: PositionType::Absolute, left: px(2), bottom: px(20), width: px(wide - 8.0), height: px(wide - 8.0), ..default() });
    if let Some(k) = x.dream { e.with_child(face(k, 0.62)); }
    let Some((u, there)) = x.who else { return };
    e.with_children(|c| {
        let base = if u.kind.side() == Side::Plants { Color::srgb(0.22, 0.27, 0.36) } else { Color::srgb(0.32, 0.24, 0.42) };
        c.spawn((Node { position_type: PositionType::Absolute, left: px(0), top: px(0), right: px(0), bottom: px(0), border_radius: BorderRadius::all(px(8)), ..default() }, BackgroundColor(base)));
        if !there { return; }
        c.spawn(face(u.kind, 1.0));
        c.spawn(Node { position_type: PositionType::Absolute, left: px(-6), right: px(-6), bottom: px(1), justify_content: JustifyContent::Center, ..default() }).with_children(|c| stars(c, t, u.star, false));
        // Not paid for yet: the price stands where it stood on his card.
        if let Some((n, poor)) = x.price { c.spawn((Node { position_type: PositionType::Absolute, left: px(5), top: px(-5), ..default() }, children![(bold(t, n.to_string(), 32.0, if poor { RED } else { GOLD }), shade())])); }
        // A candidate: the edge is lit as far round, clockwise from the top, as he has already held.
        if let Some(part) = super::halo::held(r, u) {
            let tint = if u.kind.side() == Side::Plants { Color::srgb(0.72, 1.0, 0.5) } else { Color::srgb(0.85, 0.65, 1.0) };
            let (cut, dark) = (part * std::f32::consts::TAU, Color::srgba(0.05, 0.05, 0.1, 0.85));
            let stops = [(tint, 0.0), (tint, cut), (dark, cut), (dark, std::f32::consts::TAU)].map(|(c, a)| AngularColorStop::new(c, a)).to_vec();
            c.spawn((Node { position_type: PositionType::Absolute, left: px(-3), top: px(-3), right: px(-3), bottom: px(-3), border: UiRect::all(px(5)), border_radius: BorderRadius::all(px(11)), ..default() }, BorderGradient::from(ConicGradient::new(UiPosition::CENTER, stops))));
        }
    });
}

/// Between two cards of the hand.
const GAP: f32 = 8.0;
/// The row with the light, over the bench.
const LIGHT_ROW: f32 = 54.0;

#[derive(Clone, Copy, PartialEq)]
enum Size {
    /// In the hand: price, face, kind of attack, name.
    Small(Strip),
    /// With the line that says what it does.
    Full(f32),
}

fn card(p: &mut ChildSpawnerCommands, t: &Theme, s: &Session, k: Kind, poor: bool, size: Size, hit: Option<Hit>) {
    let (ace, star) = (s.game.players[s.me.i()].deck.ace == k, s.game.players[s.me.i()].level);
    let def = s.rules.unit(k);
    let (w, h, z) = match size { Size::Small(s) => (s.wide(), s.0, 0.0), Size::Full(z) => (150.0 * z, 210.0 * z, z) };
    let mut e = p.spawn((
        Node { width: px(w), height: px(h), border_radius: BorderRadius::all(px(if z > 0.0 { 12.0 * z } else { 10.0 })), overflow: Overflow::clip(), ..default() },
        BackgroundGradient::from(LinearGradient::to_bottom(vec![ColorStop::percent(if k.side() == Side::Plants { Color::srgb(0.22, 0.2, 0.373) } else { Color::srgb(0.275, 0.227, 0.388) }, 0.0), ColorStop::percent(Color::srgb(0.125, 0.11, 0.255), 60.0)])),
        if ace { BoxShadow::new(GOLD, px(0), px(0), px(3), px(0)) } else { BoxShadow::new(Color::srgba(0.0, 0.0, 0.0, 0.45), px(0), px(4), px(0), px(12)) },
    ));
    if let Some(h) = hit {
        e.insert(Hot(h));
    }
    let at = |l: f32, tp: f32, w: f32, h: f32| Node { position_type: PositionType::Absolute, left: px(l), top: px(tp), width: px(w), height: px(h), ..default() };
    let price = if poor { RED } else { GOLD };
    e.with_children(|c| {
        if z == 0.0 {
            c.spawn((ImageNode::new(t.face(k)), at(6.0, h - w - 22.0, w - 12.0, w - 12.0)));
            c.spawn((Node { position_type: PositionType::Absolute, left: px(7), top: px(-5), ..default() }, children![(bold(t, def.cost.to_string(), 36.0, price), shade())]));
            c.spawn((ImageNode::new(t.icon(words::icon(def.class))).with_color(CREAM), at(w - 36.0, 6.0, 30.0, 30.0)));
            c.spawn(Node { position_type: PositionType::Absolute, left: px(0), right: px(0), bottom: px(31), justify_content: JustifyContent::Center, ..default() }).with_children(|c| stars(c, t, star, false));
            if ace {
                c.spawn((ImageNode::new(t.icon("ace")).with_color(GOLD), at(35.0, 9.0, 24.0, 24.0)));
            }
            let title_size = 22f32.min((w - 6.0) / k.zh().chars().count().max(4) as f32);
            c.spawn(Node { position_type: PositionType::Absolute, left: px(0), right: px(0), bottom: px(3), justify_content: JustifyContent::Center, ..default() }).with_child(bold(t, k.zh(), title_size, CREAM));
            return;
        }
        c.spawn((ImageNode::new(t.face(k)), at(12.0 * z, 26.0 * z, 126.0 * z, 116.0 * z)));
        c.spawn((Node { position_type: PositionType::Absolute, left: px(9.0 * z), top: px(-3.0 * z), ..default() }, children![(bold(t, def.cost.to_string(), 36.0 * z, price), shade())]));
        if ace {
            c.spawn((ImageNode::new(t.icon("ace")).with_color(GOLD), at(9.0 * z, 45.0 * z, 26.0 * z, 26.0 * z)));
        }
        c.spawn((ImageNode::new(t.icon(words::icon(def.class))).with_color(CREAM), at(106.0 * z, 7.0 * z, 36.0 * z, 36.0 * z)));
        c.spawn(Node { position_type: PositionType::Absolute, left: px(0), right: px(0), bottom: px(7.0 * z), flex_direction: FlexDirection::Column, align_items: AlignItems::Center, ..default() }).with_children(|c| {
            stars(c, t, star, false);
            let fit = |line: &str, size: f32| size.min(140.0 / line.chars().count().max(1) as f32) * z;
            let about = words::about(k).0;
            c.spawn(bold(t, k.zh(), fit(k.zh(), 24.0), CREAM));
            c.spawn(text(t, about, fit(about, 20.0), Color::srgb(0.847, 0.82, 0.933)));
        });
    });
}

/// A fair offer is a transaction: selecting the last card does not spend light or end the draft.
/// Use fixed-size targets so pressing a card or changing the selection never moves its neighbours.
fn offer(p: &mut ChildSpawnerCommands, t: &Theme, session: &Session, screen: &Screen, pending: bool) {
    use sim::game::{Cmd, Deny, DRAFT_LIMIT, REFRESH_COST};
    let me = &session.game.players[session.me.i()];
    let hands = &screen.seat.hands;
    let chosen = hands.kept().len();
    let limit = me.shown.len().min(DRAFT_LIMIT as usize);
    let locks = hands.draft_locks();
    let refresh = session.game.check(&session.rules, session.me, Cmd::RefreshLocked { mask: locks });
    let shell = Node { padding: UiRect::axes(px(20), px(14)), row_gap: px(14), flex_direction: FlexDirection::Column,
        align_items: AlignItems::Center, border_radius: BorderRadius::all(px(20)), border: UiRect::all(px(2)), ..default() };
    p.spawn((Hot(Hit::Panel), shell, BackgroundColor(Color::srgba(0.085, 0.074, 0.179, 0.96)), BorderColor::all(LILAC.with_alpha(0.4)))).with_children(|p| {
        let across = || Node { width: px(900), justify_content: JustifyContent::SpaceBetween, ..row(10.0) };
        p.spawn(across()).with_children(|p| {
            p.spawn((row(12.0), Trembles(Reason::Other), UiTransform::default())).with_children(|p| {
                p.spawn(bold(t, format!("选牌  {chosen} / {limit}"), 30.0, GOLD));
                let hint = if pending { "正在同步…".to_owned() }
                    else if locks.count_ones() >= DRAFT_LIMIT as u32 { format!("最多锁 {DRAFT_LIMIT} 张，换锁请先解锁。点牌可取消选择") }
                    else if chosen == limit { "已选满，再点已选牌可取消".to_owned() }
                    else { format!("点牌或按 1 到 {} 选取，再点取消", me.shown.len()) };
                p.spawn(text(t, hint, 21.0, CREAM));
            });
            p.spawn(row(18.0)).with_children(|p| {
                let total = me.hand.len() + chosen;
                p.spawn(text(t, format!("手牌 {total}/{}", session.rules.hand_limit), 21.0, if total > session.rules.hand_limit { RED } else { SOFT }));
                p.spawn((row(5.0), Trembles(Reason::Light), UiTransform::default())).with_children(|p| {
                    p.spawn(icon(t, "light", 32.0, GOLD));
                    p.spawn(bold(t, me.light.to_string(), 30.0, GOLD));
                });
            });
        });
        p.spawn(row(15.0)).with_children(|p| {
            for (i, k) in me.shown.iter().enumerate() {
                let selected = hands.kept().contains(&(i as u8));
                let hit = Hit::Draft(i as u8);
                let slot = i as u8;
                let locked = locks & (1 << slot) != 0;
                let control = Hit::Button(Button::LockDraft(slot));
                let hot = screen.over == control;
                let edge = if selected { GOLD } else if screen.over == hit { CREAM } else if locked { LEAF } else { LILAC.with_alpha(0.22) };
                let column = Node { flex_direction: FlexDirection::Column, align_items: AlignItems::Center, row_gap: px(6), ..default() };
                p.spawn(column).with_children(|p| {
                    let frame = Node { padding: UiRect::all(px(3)), border: UiRect::all(px(3)), border_radius: BorderRadius::all(px(17)), ..default() };
                    let mut slot_frame = p.spawn((Hot(hit), frame, BorderColor::all(edge), BackgroundColor(edge.with_alpha(0.10))));
                    if me.twin(*k).is_some() {
                        slot_frame.insert(BoxShadow::new(LEAF.with_alpha(0.42), px(0), px(0), px(3), px(14)));
                    }
                    slot_frame.with_children(|p| {
                        card(p, t, session, *k, me.cost(&session.rules, *k) > me.light, Size::Full(1.04), None);
                        let tab = Node { position_type: PositionType::Absolute, top: px(1), align_self: AlignSelf::Center,
                            left: px(52), width: px(58), height: px(32), border_radius: BorderRadius::bottom(px(10)),
                            justify_content: JustifyContent::Center, align_items: AlignItems::Center, ..default() };
                        let label = (i + 1).to_string();
                        p.spawn((tab, BackgroundColor(if selected { GOLD } else { DARK }))).with_child(bold(t, label, 20.0, if selected { INK } else { CREAM }));
                    });
                    // Separate hit regions: even a locked card can be selected and deselected normally.
                    let fill = if locked { LEAF } else if hot { LILAC.with_alpha(0.35) } else { LILAC.with_alpha(0.15) };
                    let stroke = if hot { CREAM } else if locked { LEAF } else { LILAC.with_alpha(0.58) };
                    let ink = if locked { INK } else { CREAM };
                    let key = Node { width: px(168), height: px(42), border_radius: round(), border: UiRect::all(px(2)),
                        justify_content: JustifyContent::Center, ..row(8.0) };
                    p.spawn((Hot(control), key, BorderColor::all(stroke), BackgroundColor(fill))).with_children(|p| {
                        // A simple padlock drawn with nodes, independent of emoji/font coverage.
                        p.spawn(Node { width: px(20), height: px(24), ..default() }).with_children(|p| {
                            let shackle = Node { position_type: PositionType::Absolute, left: px(if locked { 3 } else { 8 }), top: px(0),
                                width: px(14), height: px(13), border: UiRect::all(px(3)).with_bottom(px(0)),
                                border_radius: BorderRadius::top(px(7)), ..default() };
                            p.spawn((shackle, BorderColor::all(ink)));
                            p.spawn((Node { position_type: PositionType::Absolute, bottom: px(0), width: px(20), height: px(13),
                                border_radius: BorderRadius::all(px(3)), ..default() }, BackgroundColor(ink)));
                        });
                        let full = locks.count_ones() >= DRAFT_LIMIT as u32;
                        let word = if !locked && full { "锁牌已满" } else if !locked { "锁牌" } else if hot { "点击解锁" } else { "已锁定" };
                        p.spawn(bold(t, word, 22.0, ink));
                    });
                });
            }
        });
        if me.hand.len() + chosen > session.rules.hand_limit {
            p.spawn(bold(t, format!("开战仅留 {} 张，确认后请先上阵或卖出多余手牌。锁牌刷新后仍会自动选中。", session.rules.hand_limit), 20.0, GOLD));
        } else {
            p.spawn(text(t, "Shift + 数字 锁牌或解锁。刷新后自动选中原位锁牌，点击牌面可取消选择。", 20.0, SOFT));
        }
        p.spawn(across()).with_children(|p| {
            let status = match refresh {
                Err(_) if locks.count_ones() as usize == me.shown.len() => "请先解锁一张",
                Err(Deny::NoSuchCard) => "请解锁失效牌",
                Err(Deny::NoLight) => "光点不足",
                Err(_) => "没有新牌",
                Ok(_) if hands.trainer() => "",
                Ok(_) => "R",
            };
            let tint = if refresh.is_err() { RED } else { CREAM };
            p.spawn((Hot(Hit::Button(Button::Refresh)), plain_button(58.0))).with_children(|p| {
                p.spawn(bold(t, format!("刷新  {REFRESH_COST} 光源"), 25.0, tint));
                p.spawn(text(t, status, 20.0, tint));
            });
            p.spawn(row(18.0)).with_children(|p| {
                p.spawn((Hot(Hit::Button(Button::SkipDraft)), plain_button(58.0))).with_child(bold(t, "全部跳过", 24.0, CREAM));
                p.spawn((Hot(Hit::Button(Button::Confirm)), gold_button(58.0))).with_children(|p| {
                    p.spawn(bold(t, format!("确认选择 {chosen} 张"), 26.0, INK));
                    p.spawn(text(t, "回车", 20.0, INK));
                });
            });
        });
    });
}

fn sentence(p: &mut ChildSpawnerCommands, t: &Theme, l: &Line, size: f32) {
    p.spawn(row(0.0)).with_children(|c| {
        for (ink, s) in &l.parts {
            c.spawn(bold(t, s.as_str(), size, match ink { Ink::Plain => CREAM, Ink::Foe => RED, Ink::Mine => GOLD }));
        }
    });
}

/// One to five, always there.
fn stars(p: &mut ChildSpawnerCommands, t: &Theme, n: u8, dim: bool) {
    let z = if n == 5 { 22.0 } else { 18.0 };
    p.spawn((Node { padding: UiRect::axes(px(5), px(1)), column_gap: px(1), border_radius: BorderRadius::all(px(8)), ..default() }, BackgroundColor(Color::srgba(0.04, 0.04, 0.1, if dim { 0.4 } else { 0.62 })))).with_children(|p| {
        for _ in 0..n { p.spawn(icon(t, "star", z, if dim { GOLD.with_alpha(0.6) } else { GOLD })); }
    });
}

fn choice(p: &mut ChildSpawnerCommands, t: &Theme, c: Choice, words: &str, gold: bool) {
    let mut e = p.spawn((c, Hot(Hit::Panel)));
    let height = if matches!(c, Choice::Play(_)) { 100.0 } else { 82.0 };
    if gold { e.insert(gold_button(height)); } else { e.insert(plain_button(height)); }
    let b = bold(t, words, 42.0, if gold { INK } else { CREAM });
    e.with_children(|p| { p.spawn(Node { min_width: px(212), justify_content: JustifyContent::Center, ..default() }).with_child(b); });
}

/// Orange red: the one everybody goes for.
const NAMED: Color = Color::srgb(1.0, 0.42, 0.22);
const SWITCHES: [(Toggle, &str); 5] = [(Toggle::Light, "无限光"), (Toggle::NoCooldown, "大招不冷却"), (Toggle::NoBud, "免孕育"), (Toggle::MineSafe, "我方无敌"), (Toggle::FoeSafe, "对方无敌")];

/// Everything on one page. The field next to it stays in sight and in use.
#[allow(clippy::too_many_arguments)]
fn trainer(c: &mut Commands, t: &Theme, s: &Session, kinds: &[Kind], picked: Option<Kind>, star: u8, on: &[bool], plan: bool) -> Entity {
    let dim = Color::srgb(0.29, 0.267, 0.47);
    let button = |h: Hit, lit: bool, wide: f32, high: f32| (Hot(h), Node { width: px(wide), height: px(high), flex_direction: FlexDirection::Column, justify_content: JustifyContent::Center, align_items: AlignItems::Center, border_radius: round(), ..default() }, BackgroundColor(if lit { GOLD } else { dim }));
    c.spawn((Hot(Hit::Panel), GlobalZIndex(4), Node { position_type: PositionType::Absolute, right: px(0), top: px(0), bottom: px(0), width: px(TRAINER), padding: UiRect::axes(px(18), px(16)), flex_direction: FlexDirection::Column, row_gap: px(8), border_radius: BorderRadius::left(px(12)), ..default() }, BackgroundColor(Color::srgba(0.11, 0.098, 0.22, 0.95)))).with_children(|p| {
        let between = || Node { justify_content: JustifyContent::SpaceBetween, align_items: AlignItems::Center, ..default() };
        p.spawn(between()).with_children(|p| {
            let first = if s.paused { ("play", "继续") } else { ("pause", "暂停") };
            for (b, (i, w)) in [(Button::Pause, first), (Button::StepOnce, ("step", "单步")), (Button::Rewind, ("rewind", "倒带")), (Button::Clear, ("clear", "清场"))] {
                p.spawn(button(Hit::Button(b), false, 78.0, 70.0)).with_children(|p| { p.spawn(icon(t, i, 28.0, CREAM)); p.spawn(text(t, w, 20.0, CREAM)); });
            }
        });
        p.spawn(between()).with_children(|p| {
            p.spawn(text(t, "速度", 22.0, SOFT));
            // A tall bar to grab, a thin one to see.
            let k = (s.speed - 0.1) / 2.9;
            p.spawn((Track(Slider::Speed), Hot(Hit::Slider(Slider::Speed)), Node { width: px(208), height: px(36), align_items: AlignItems::Center, ..default() })).with_children(|p| {
                p.spawn((Node { width: percent(100), height: px(10), border_radius: BorderRadius::all(px(5)), ..default() }, BackgroundColor(Color::srgb(0.07, 0.06, 0.165)))).with_child((Node { width: percent(k * 100.0), height: percent(100), border_radius: BorderRadius::all(px(5)), ..default() }, BackgroundColor(GOLD)));
                p.spawn((Node { position_type: PositionType::Absolute, left: percent(k * 100.0), margin: UiRect::left(px(-14)), top: px(4), width: px(28), height: px(28), border_radius: BorderRadius::MAX, ..default() }, BackgroundColor(CREAM)));
            });
            p.spawn(Node { width: px(58), justify_content: JustifyContent::End, ..default() }).with_child(bold(t, format!("×{}", s.speed), 26.0, CREAM));
        });
        p.spawn(Node { flex_wrap: FlexWrap::Wrap, column_gap: px(6), row_gap: px(6), ..default() }).with_children(|p| {
            for k in kinds {
                let lit = picked == Some(*k);
                p.spawn((button(Hit::Head(*k), false, 51.0, 51.0), BoxShadow::new(if lit { GOLD } else { Color::NONE }, px(0), px(0), px(if lit { 4 } else { 0 }), px(0)))).insert(BackgroundColor(if lit { Color::srgb(0.48, 0.4, 0.18) } else if k.side() == Side::Plants { Color::srgb(0.23, 0.27, 0.36) } else { Color::srgb(0.33, 0.25, 0.44) })).with_child((ImageNode::new(t.face(*k)), Node { width: px(49), height: px(49), ..default() }));
            }
        });
        p.spawn(between()).with_children(|p| {
            for n in 1..=5u8 {
                let lit = star == n;
                let c = if lit { INK } else { CREAM };
                p.spawn(button(Hit::Star(n), lit, 62.0, 46.0)).with_children(|p| {
                    p.spawn(row(2.0)).with_children(|p| { p.spawn(bold(t, n.to_string(), 26.0, c)); p.spawn(icon(t, "star", 20.0, c)); });
                });
            }
        });
        p.spawn(text(t, "点格子放，右键删，滚轮改星", 20.0, SOFT));
        for ((x, w), on) in SWITCHES.iter().zip(on) {
            p.spawn((Hot(Hit::Toggle(*x)), Node { height: px(40), ..between() })).with_children(|p| {
                p.spawn(text(t, *w, 23.0, CREAM));
                p.spawn((Node { width: px(60), height: px(32), padding: UiRect::all(px(3)), justify_content: if *on { JustifyContent::End } else { JustifyContent::Start }, border_radius: BorderRadius::all(px(16)), ..default() }, BackgroundColor(if *on { GOLD } else { Color::srgb(0.07, 0.06, 0.165) }))).with_child((Node { width: px(26), height: px(26), border_radius: BorderRadius::MAX, ..default() }, BackgroundColor(if *on { INK } else { Color::srgb(0.56, 0.54, 0.7) })));
            });
        }
        p.spawn(Node { flex_grow: 1.0, ..default() });
        let n = crate::desk::horde(s.me).1;
        p.spawn((Hot(Hit::Button(Button::Horde)), gold_button(76.0))).with_children(|p| {
            p.spawn(icon(t, "horde", 46.0, INK));
            p.spawn(bold(t, format!("来 {n} 个"), 34.0, INK));
            if plan { p.spawn(text(t, "开战时到", 20.0, INK)); }
        });
    }).id()
}

#[allow(clippy::too_many_arguments)]
pub(super) fn build(mut commands: Commands, mut parts: ResMut<Parts>, s: Res<Screen>, session: Res<Session>, merges: Res<Merges>, t: Res<Theme>, strip: Res<Strip>,
    net: Res<play::lan::Lan>, room: Res<lan::Lobby>, loading: Option<Res<Loading>>, mut last: Local<Option<(Side, bool)>>, mut seals: Local<super::ceremony::Signatures>) {
    let strip = *strip;
    let (t, g, r) = (&*t, &session.game, &session.rules);
    let me = &g.players[session.me.i()];
    let hands = &s.seat.hands;
    let inset = if hands.trainer() { TRAINER } else { 0.0 };
    let online = g.mode.online;
    let perspective = (session.me, online);
    if last.replace(perspective) != Some(perspective) || parts.1 != inset {
        parts.1 = inset;
        for (_, (_, e)) in parts.0.drain() {
            commands.entity(e).despawn();
        }
    }
    let mid = |top, bottom| centered(top, bottom, inset);
    let mut m = Make { c: &mut commands, parts: &mut parts, seen: vec![] };
    if room.visible(net.status(), &session) {
        m.part("lobby", room.signature(net.status()), |c| room.panel(c, t, net.status()));
        m.finish();
        return;
    }
    if let Some((id, at)) = seals.update(session.me, g.night, &me.pacts, s.time)
        && let Some(pact) = r.tactics.pacts.get(id as usize) {
        m.part("signature", format!("{id} {at}"), |c| super::ceremony::signed(c, t, &pact.name, at));
    }
    let plan = g.phase == Stage::Plan;
    let draft = plan && !me.shown.is_empty();
    let fair = draft && me.deck.uniform;
    let planning = plan && !draft && !hands.locked();
    let contract = loading.is_none() && super::pacts::modal(&s, &session);
    if !contract && loading.is_none() && super::bonds::visible(&s, &session) {
        let roster = super::bonds::lineup(&session);
        m.part("constellations", format!("{roster:?} {:?}", s.bonds), |c| {
            super::bonds::draw(c, t, &r.tactics, session.me, &roster, s.bonds)
        });
    }
    if online {
        let (name, color) = if session.me == Side::Plants { ("植物", LEAF) } else { ("僵尸", LILAC) };
        m.part("lan", name.into(), |c| c.spawn((Choice::Menu, Hot(Hit::Panel), GlobalZIndex(11), Node { position_type: PositionType::Absolute, top: px(18), left: px(18), ..default() })).with_children(|p| {
            p.spawn(pane(UiRect::axes(px(18), px(9)), 14.0)).with_children(|p| {
                p.spawn(bold(t, format!("联机 · {name}"), 26.0, color));
                p.spawn(text(t, "菜单 Esc", 22.0, CREAM));
            });
        }).id());
        if plan {
            let (i, j) = (session.me.i(), session.me.foe().i());
            let seconds = |ticks: i32| (ticks + sim::TPS - 1) / sim::TPS;
            let foe = if g.players[j].ready { "对手已准备" } else { "对手布阵中" };
            let clock = format!("{}距开战 {} 秒", if me.ready { "已准备 · " } else { "" }, seconds(g.time[i]));
            let seconds_left = seconds(g.time[i]);
            let urgent = (1..=3).contains(&seconds_left);
            if urgent {
                m.part("last_seconds", seconds_left.to_string(), |c| super::ceremony::countdown(c, t, seconds_left, s.time));
            }
            let tint = if me.ready { LEAF } else if urgent { RED } else { GOLD };
            m.part("clock", format!("{clock} {foe}"), |c| c.spawn((GlobalZIndex(11), Node { position_type: PositionType::Absolute, top: px(18), right: px(18), ..default() })).with_children(|p| {
                p.spawn(pane(UiRect::axes(px(18), px(9)), 20.0)).with_children(|p| {
                    p.spawn(bold(t, clock, 26.0, tint));
                    p.spawn(text(t, foe, 23.0, CREAM));
                });
            }).id());
        }
    }

    if contract || loading.is_none() && super::pacts::badges(&s, &session) {
        let pending = online && net.plan_pending();
        let sig = format!("{:?} {} {:?} {:?} {:?} {pending}", g.phase, g.night, me.pact_offers, me.pacts, s.pacts);
        m.part("pacts", sig, |c| super::pacts::draw(c, t, &session, &s, pending));
        if contract { m.finish(); return; }
    }

    if matches!(g.phase, Stage::Plan | Stage::Reveal) {
        m.part("night", g.night.to_string(), |c| c.spawn(mid(Some(22.0), None)).with_children(|p| {
            p.spawn(pane(UiRect::axes(px(26), px(4)), 10.0)).with_children(|p| {
                // Deep in the night the towers are struck harder: the sign turns red and shows by how much.
                let deep = 1000 + r.deep_step * (g.night as i32 + 1 - r.deep_night as i32).max(0);
                p.spawn(bold(t, format!("第 {} 夜", g.night), 30.0, if deep > 1000 { Color::srgb(1.0, 0.62, 0.5) } else { CREAM }));
                if deep > 1000 { p.spawn(row(4.0)).with_children(|p| { p.spawn(icon(t, "tower", 28.0, RED)); p.spawn(bold(t, format!("×{}", deep as f32 / 1000.0), 28.0, RED)); }); }
            });
        }).id());
    }
    // ---- towers ----
    if g.phase != Stage::Fight {
        for side in Side::BOTH {
            for tower in [Tower::Upper, Tower::Lower, Tower::Main] {
                let (have, full) = (g.players[side.i()].towers[tower as usize].max(0), TOWERS[tower as usize]);
                let (at, high) = tower_at(side, tower);
                m.part(&format!("tower{}{}", side.i(), tower as usize), have.to_string(), |c| c.spawn((label(), Over(at + Vec3::Y * (high + 0.05)))).with_children(|p| {
                    p.spawn(Node { flex_direction: FlexDirection::Column, align_items: AlignItems::Center, ..default() }).with_children(|p| {
                        p.spawn((bold(t, have.to_string(), 34.0, CREAM), shade()));
                        // Whole rows, never wrapped: rounding at small sizes must not push one crystal out.
                        // One crystal stands for several points on a big tower; the number above is exact.
                        let each = (full + 31) / 32; let (have, full) = ((have + each - 1) / each, (full + each - 1) / each);
                        let across = if full > 18 { (full + 1) / 2 } else { full };
                        for line in 0..(full + across - 1) / across {
                            p.spawn(Node { margin: UiRect::bottom(px(3)), ..default() }).with_children(|p| {
                                for i in line * across..((line + 1) * across).min(full) {
                                    let c = if i >= have { DARK } else if side == Side::Plants { Color::srgb(0.5, 0.94, 0.706) } else { Color::srgb(0.78, 0.608, 1.0) };
                                    p.spawn((Node { width: px(8), height: px(13), margin: UiRect::horizontal(px(1.5)), flex_shrink: 0.0, border_radius: BorderRadius::all(px(4)), ..default() }, BackgroundColor(c)));
                                }
                            });
                        }
                    });
                }).id());
            }
        }
    }
    // ---- the strip: light on the left, hand in the middle, the button on the right ----
    if plan && !fair {
        let next = r.night_light[(g.night as usize).min(8)];
        let half = if planning { (me.hand.len() as f32 * (strip.wide() + GAP) - GAP).max(0.0) / 2.0 } else { 370.0 };
        // What is still flying to it is not counted yet.
        let light = (me.light - s.sales.iter().map(|x| x.coming(s.time)).sum::<i32>()).max(0);
        let sig = format!("{light} {} {} {} {}/{} {half}", me.crystals, me.ace_due, next, me.units.len(), me.cap);
        m.part("light", sig, |c| c.spawn(Node { position_type: PositionType::Absolute, left: px(20), right: percent(50), margin: UiRect::right(px(half + 14.0 + inset / 2.0)), bottom: px(EDGE), height: px(strip.0), justify_content: JustifyContent::End, align_items: AlignItems::Start, ..default() }).with_child(()).with_children(|p| { p.spawn(Node { height: px(LIGHT_ROW), column_gap: px(7), align_items: AlignItems::Center, ..default() }).with_children(|p| {
            p.spawn((Trembles(Reason::Light), UiTransform::default(), Node { column_gap: px(3), margin: UiRect::right(px(5)), align_items: AlignItems::Center, flex_shrink: 0.0, ..default() })).with_children(|p| {
                p.spawn(icon(t, "light", 40.0, GOLD));
                p.spawn((bold(t, light.to_string(), 48.0, GOLD), shade()));
            });
            p.spawn(Node { column_gap: px(7), row_gap: px(8), align_items: AlignItems::Center, ..default() }).with_children(|p| {
            let mut tag = |hot: Option<Hit>, name: &str, c: Color, s: String, why: Option<Reason>| {
                let mut e = p.spawn((pane(UiRect::new(px(7), px(9), px(3), px(4)), 5.0), UiTransform::default()));
                if let Some(h) = hot { e.insert(Hot(h)); }
                if let Some(w) = why { e.insert(Trembles(w)); }
                e.with_children(|p| { p.spawn(icon(t, name, 24.0, c)); p.spawn(text(t, s, 21.0, c)); });
            };
            tag(None, "cap", CREAM, format!("{}/{}", me.units.len(), me.cap), Some(Reason::Full));
            if me.crystals > 0 { tag(Some(Hit::Core), "core", Color::srgb(0.66, 0.96, 0.816), me.crystals.to_string(), None); }
            tag(None, "light", SOFT, format!("下夜 +{next}"), None);
            // A tag of its own: the ace is certain to be among tomorrow's cards.
            if me.ace_due { tag(None, "ace", GOLD, "王牌必来".into(), None); }
            });
        });         }).id());
        // The bench, next to the hand and under the light.
        let high = strip.0 - LIGHT_ROW - 4.0;
        let free = me.bench.len() < sim::game::BENCH;
        let card = if let Some(Held::Card(i)) = hands.holding() { me.hand.get(i as usize).copied() } else { None };
        let glow = free && (card.is_some() || matches!(hands.holding(), Some(Held::Unit(_))) && (matches!(s.over, Hit::Hand(_) | Hit::Bench(_)) || s.over == Hit::Outside && !hands.sticky()));
        let dream = card.filter(|_| s.beckons);
        let away = if let Some(Held::Bench(i)) = hands.holding() { me.bench.get(i as usize).map(|u| u.id) } else { None };
        let price = |u: &sim::game::Fighter| u.owed.then(|| { let n = me.cost(r, u.kind); (n, n > me.light) });
        let sig = format!("{:?} {glow} {dream:?} {away:?} {:?} {half} {high}", me.bench.iter().map(|u| (u.id, u.star, u.torn, u.bud || u.fifth, price(u))).collect::<Vec<_>>(), s.seated);
        m.part("bench", sig, |c| c.spawn((Node { position_type: PositionType::Absolute, right: percent(50), margin: UiRect::right(px(half + 14.0 + inset / 2.0)), bottom: px(EDGE), height: px(high), column_gap: px(7), ..default() }, GlobalZIndex(1))).with_children(|p| {
            for i in 0..sim::game::BENCH {
                seat(p, t, r, i, high, match me.bench.get(i) {
                    None => Chair { glow, dream: dream.filter(|_| i == me.bench.len()), ..default() },
                    Some(u) if away == Some(u.id) => Chair::default(),
                    Some(u) => Chair { who: Some((u, !s.seated.iter().any(|x| x.0 == u.id))), price: price(u), ..default() },
                });
            }
        }).id());
        for (id, at) in &s.seated {
            if let Some((n, u)) = me.bench.iter().enumerate().find(|x| x.1.id == *id) {
                let from = cell_ground(u.cell, session.me);
                m.part(&format!("sits{id}"), String::new(), |c| c.spawn((Flies(Vec3::new(from.x, 0.9, from.y), n as u8, *at), ImageNode::new(t.face(u.kind)), Node { position_type: PositionType::Absolute, left: px(-400), width: px(110), height: px(110), ..default() }, UiTransform::from_translation(Val2::percent(-50.0, -50.0)), GlobalZIndex(6))).id());
            }
        }
    }
    if planning {
        let held = match hands.holding() { Some(Held::Card(i)) => Some(i as usize), _ => None };
        let wide = me.hand.len() as f32 * (strip.wide() + GAP) - GAP;
        m.part("hand", format!("{:?} {:?} {} {} {}", me.hand, held, me.light, strip.0, me.level), |c| c.spawn(mid(None, Some(EDGE))).with_children(|p| {
            p.spawn(Node { column_gap: px(GAP), ..default() }).with_children(|p| {
                for (i, k) in me.hand.iter().enumerate() {
                    if held == Some(i) {
                        p.spawn((Hot(Hit::Hand(i as u8)), Node { width: px(strip.wide()), height: px(strip.0), border_radius: round(), ..default() }, BackgroundColor(Color::srgba(0.106, 0.094, 0.21, 0.45))));
                    } else {
                        card(p, t, &session, *k, me.cost(r, *k) > me.light, Size::Small(strip), Some(Hit::Hand(i as u8)));
                    }
                }
            });
        }).id());
        // Somebody of mine in the hand: the furnace opens and says what he gives.
        if let Some(h) = hands.holding() && let Some((worth, dear)) = crate::desk::sale_quote(me, h) {
            let x = wide.max(0.0) / 2.0 + 14.0 - inset / 2.0;
            m.part("furnace", format!("{worth} {dear} {x} {}", strip.0), |c| super::furnace::mouth(c, t, worth, dear, x, strip.0));
        }
        // Under the mouse the card opens to its full size, drawn sharp and not stretched.
        if let (Hit::Hand(i), None) = (s.over, hands.holding()) && let Some(k) = me.hand.get(i as usize) {
            let x = (i as f32 - (me.hand.len() as f32 - 1.0) / 2.0) * (strip.wide() + GAP);
            m.part("big", format!("{i} {k:?} {}", me.light), |c| c.spawn((Node { position_type: PositionType::Absolute, left: percent(50), bottom: px(EDGE), margin: UiRect::left(px(x - 105.0 - inset / 2.0)), ..default() }, GlobalZIndex(3), Grows(s.time), UiTransform::from_scale(Vec2::splat(0.5)))).with_children(|p| {
                card(p, t, &session, *k, me.cost(r, *k) > me.light, Size::Full(1.4), None);
            }).id());
        }
        let over = hands.discarding();
        if over.is_none() && me.hand.len() > r.hand_limit && hands.holding().is_none() {
            let extra = me.hand.len() - r.hand_limit;
            m.part("overflow", format!("{extra} {}", strip.0), |c| c.spawn(mid(None, Some(EDGE + strip.0 + 6.0))).with_children(|p| {
                p.spawn(pane(UiRect::axes(px(14), px(5)), 0.0))
                    .with_child(bold(t, format!("开战仅留 {} 张 · 多出 {extra} 张，请上阵或拖至熔炉出售", r.hand_limit), 20., GOLD));
            }).id());
        }
        let x = wide / 2.0 + 14.0;
        if let Some(n) = over { m.part("spare", format!("{n} {x}"), |c| c.spawn(Node { position_type: PositionType::Absolute, left: percent(50), bottom: px(EDGE), height: px(strip.0), width: px(250), margin: UiRect::left(px(x - inset / 2.0)), align_items: AlignItems::Center, ..default() }).with_children(|p| {
            p.spawn(pane(UiRect::axes(px(12), px(5)), 5.0)).with_child(bold(t, format!("点选弃掉 {n} 张 · Esc 返回"), 18.0, RED));
        }).id()); }
        if over.is_none() {
            m.part("go", String::new(), |c| c.spawn((Node { position_type: PositionType::Absolute, right: px(22.0 + inset), bottom: px(EDGE), height: px(strip.0), align_items: AlignItems::Center, ..default() }, Trembles(Reason::Other), UiTransform::default())).with_children(|p| {
                p.spawn((Hot(Hit::Button(Button::Go)), gold_button(88.0))).with_children(|p| {
                    p.spawn(bold(t, if online { "准备" } else { "开战" }, 44.0, INK));
                    p.spawn((Node { padding: UiRect::axes(px(9), px(2)), border_radius: BorderRadius::all(px(7)), ..default() }, BackgroundColor(Color::srgba(0.227, 0.133, 0.024, 0.13)))).with_child(text(t, "回车", 20.0, INK));
                });
            }).id());
        }
    }
    if online && plan && hands.locked() {
        let cancel = me.ready && !g.players[session.me.foe().i()].ready;
        m.part("waiting", cancel.to_string(), |c| c.spawn(mid(None, Some(36.0))).with_children(|p| {
            if cancel {
                p.spawn((Hot(Hit::Button(Button::Go)), plain_button(72.0))).with_child(bold(t, "取消准备  回车", 30.0, CREAM));
            } else { p.spawn(pane(UiRect::axes(px(20), px(10)), 0.0)).with_child(bold(t, "正在同步…", 28.0, GOLD)); }
        }).id());
    }
    let upgrades = me.shown.iter().enumerate().fold(0u8, |bits, (i, k)| {
        if i < 8 && me.twin(*k).is_some() { bits | (1 << i) } else { bits }
    });
    if fair {
        let pending = online && net.plan_pending();
        let hover = matches!(s.over, Hit::Draft(_) | Hit::Button(Button::LockDraft(_))).then_some(s.over);

        let sig = format!("{:?} {:?} {hover:?} {} {} {} {} {pending} {upgrades:?}", me.shown, hands.kept(), hands.draft_locks(), me.light, me.level, me.hand.len());
        m.part("offer", sig, |c| c.spawn((mid(None, Some(18.0)), GlobalZIndex(7))).with_children(|p| offer(p, t, &session, &s, pending)).id());
    } else if draft {
        // Bigger than the hand for this one choice; both armies stay in sight.
        m.part("draft", format!("{:?} {:?} {upgrades}", me.shown, hands.kept()), |c| c.spawn((mid(None, Some(10.0)), GlobalZIndex(2))).with_children(|p| {
            p.spawn(Node { column_gap: px(18), align_items: AlignItems::End, ..default() }).with_children(|p| {
                for (i, k) in me.shown.iter().enumerate() {
                    let kept = hands.kept().contains(&(i as u8));
                    let mut frame = p.spawn(Node { margin: UiRect::bottom(px(if kept { 14 } else { 0 })), border_radius: round(), ..default() });
                    if kept || me.twin(*k).is_some() {
                        let glow = if kept { GOLD.with_alpha(0.8) } else { LEAF.with_alpha(0.42) };
                        frame.insert(BoxShadow::new(glow, px(0), px(0), px(3), px(14)));
                    }
                    frame.with_children(|p| card(p, t, &session, *k, false, Size::Full(1.15), Some(Hit::Draft(i as u8))));
                }
                p.spawn(pane(UiRect::axes(px(16), px(5)), 0.0)).with_child(bold(t, "选两张", 26.0, CREAM));
            });
        }).id());
    }
    for x in &s.sales { m.part(&format!("sale{}", x.at), String::new(), |c| super::furnace::specks(c, *x)); }
    // ---- while something is in the hand ----
    if let Some(h) = hands.holding().filter(|_| planning) {
        for u in &me.units {
            let id = u.id as u16;
            if crate::desk::fits(me, h, u) {
                let on = hands.trial().is_some_and(|x| x.1 == Spot::Unit(id));
                let at = cell_ground(u.cell, session.me);
                m.part(&format!("up{id}"), format!("{on} {:?}", u.cell), |c| c.spawn((label(), Over(Vec3::new(at.x, 1.75, at.y)))).with_children(|p| {
                    // The stars it will have, the new one bigger; the fifth still has to be earned.
                    let z = if on { 38.0 } else { 26.0 };
                    for _ in 0..u.star { p.spawn(icon(t, "star", z, GOLD)); }
                    p.spawn(icon(t, "star", z * 1.5, if u.star == 4 { GOLD.with_alpha(0.45) } else { GOLD }));
                }).id());
            }
        }
        // In with this one, out with that one.
        if let Some(u) = super::ground::ousted(&s, &session) {
            let at = cell_ground(u.cell, session.me);
            m.part("oust", format!("{:?}", u.cell), |c| c.spawn((label(), Over(Vec3::new(at.x, 1.8, at.y)), GlobalZIndex(5))).with_child((pane(UiRect::all(px(6)), 0.0), children![icon(t, "swap", 50.0, GOLD)])).id());
        }
    }
    // ---- stars, and what a new one brought ----
    if matches!(g.phase, Stage::Plan | Stage::Reveal) {
        for side in Side::BOTH {
            for u in session.visible(side) {
                let mine = side == session.me;
                let id = u.id as u16;
                let raised = s.raises.iter().rev().find(|x| mine && x.id == u.id);
                if let Some(x) = raised {
                    m.part(&format!("raise{id}"), x.to.to_string(), |c| c.spawn((label(), OverBody(side, u.id), GlobalZIndex(4))).with_children(|p| {
                        p.spawn((Grows(x.at), UiTransform::from_scale(Vec2::splat(0.5)))).insert(Node { flex_direction: FlexDirection::Column, align_items: AlignItems::Center, row_gap: px(5), ..default() }).with_children(|p| {
                            p.spawn(row(3.0)).with_children(|p| for i in 0..x.to { p.spawn(icon(t, "star", if i < x.from { 34.0 } else { 52.0 }, GOLD)); });
                        });
                    }).id());
                    continue;
                }
                // The hand is about this one, or it already carries its promise.
                let busy = mine && (hands.holding() == Some(Held::Unit(id)) || hands.holding().is_some_and(|h| crate::desk::fits(me, h, u)));
                if !busy {
                    m.part(&format!("stars{}{id}", side.i()), format!("{} {plan}", merges.star(side, u.id).unwrap_or(u.star)), |c| c.spawn((label(), OverBody(side, u.id))).with_children(|p| stars(p, t, merges.star(side, u.id).unwrap_or(u.star), !mine && plan)).id());
                }
            }
        }
    }
    // ---- who a character is ----
    if let Some(id) = s.tip {
        let own = me.units.iter().find(|u| u.id as u16 == id).map(|u| (u, session.me));
        let foe = g.seen[session.me.foe().i()].iter().find(|u| crate::desk::foe_id(u.id) == id).map(|u| (u, session.me.foe()));
        if let Some((u, side)) = own.or(foe) {
            let at = cell_ground(u.cell, side);
            // For the other side use only the last revealed formation, never private orders.
            let list: Vec<_> = session.visible(side).iter().map(|f| f.kind).collect();
            let (mods, _) = r.tactics.resolve(u.kind, &list);
            m.part("tip", format!("{id} {mods:?} {} {:?} {} {} {}", u.star, u.cell, g.night, u.bud, u.torn), |c| c.spawn((Node { position_type: PositionType::Absolute, ..default() }, UiTransform::from_translation(Val2::new(px(74), percent(-40))), Over(Vec3::new(at.x, 0.9, at.y)), GlobalZIndex(5))).with_children(|p| {
                p.spawn((Node { padding: UiRect::all(px(16)), flex_direction: FlexDirection::Column, row_gap: px(4), width: px(330), border_radius: round(), ..default() }, BackgroundColor(Color::srgba(0.11, 0.098, 0.22, 0.94)))).with_children(|p| {
                    // Use the same rounding, tower phase, armour and bud scaling as real combat.
                    let mut spawn = sim::Spawn::new(u.kind, u.star, u.cell.col, u.cell.row);
                    spawn.bud = u.bud.then_some(u.torn);
                    let unit = sim::Battle::spawn(r, g.night, &spawn);
                    let hit_points = sim::fx::pm(unit.max_hp, 1000 + mods.hp) / sim::HP;
                    let plate = sim::fx::pm(unit.max_armor, 1000 + mods.armor) / sim::HP;
                    p.spawn(row(5.0)).with_children(|p| { p.spawn(bold(t, format!("{} ", u.kind.zh()), 28.0, CREAM)); for _ in 0..u.star { p.spawn(icon(t, "star", 24.0, GOLD)); } });
                    p.spawn(row(8.0)).with_children(|p| {
                        for (w, v) in [("血", hit_points), ("攻", unit.atk / sim::HP)] { p.spawn(text(t, w, 20.0, SOFT)); p.spawn(bold(t, format!("{v}  "), 32.0, CREAM)); }
                        if unit.max_armor > 0 { p.spawn(text(t, format!("甲 {plate}"), 20.0, SOFT)); }
                    });
                    let (what, fear) = words::about(u.kind);
                    p.spawn(text(t, what, 22.0, CREAM));
                    p.spawn(text(t, format!("怕：{fear}"), 22.0, RED));
                });
            }).id());
        }
    }
    // ---- rows that let them in ----
    if plan {
        for (row, points) in s.red.iter().filter(|r| *r.1 > 0) {
            let z = crate::desk::row_z(*row);
            m.part(&format!("red{row}"), points.to_string(), |c| c.spawn((label(), Over(Vec3::new(-2.0, 0.0, z + 0.32)))).with_children(|p| {
                p.spawn(icon(t, if *points > 0 { "tower" } else { "rage" }, 48.0, Color::srgb(1.0, 0.604, 0.47)));
                if *points > 0 { p.spawn((bold(t, format!("-{points}"), 32.0, RED), shade())); }
            }).id());
        }
    }
    // ---- fight ----
    if let (Stage::Fight, Some(b)) = (g.phase, &g.battle) {
        m.part("dawn", String::new(), |c| c.spawn(mid(Some(22.0), None)).with_children(|p| {
            p.spawn(row(10.0)).with_children(|p| {
                p.spawn(icon(t, "dawn", 30.0, Color::srgb(1.0, 0.85, 0.63)));
                p.spawn((Node { width: px(300), height: px(9), border_radius: BorderRadius::all(px(5)), overflow: Overflow::clip(), ..default() }, BackgroundColor(Color::srgba(1.0, 1.0, 1.0, 0.18)))).with_child((Fill(usize::MAX), Node { width: percent(100), height: percent(100), border_radius: BorderRadius::all(px(5)), ..default() }, BackgroundColor(Color::srgb(1.0, 0.76, 0.48))));
            });
        }).id());
        // Explicit enemy focus is a player command, not a status icon.
        let side = session.me.i();
        if b.lights[side].on() {
            if let Some(n) = b.pointed.get(side).map(|n| *n as usize).filter(|n| b.units.get(*n).is_some_and(|u| u.up())) {
                let heard = b.sights(r, n as u16).iter().any(|x| x.reach);
                m.part("focus_word", format!("{n} {heard}"), |c| c.spawn((label(), OverUnit(n, 0.55), GlobalZIndex(6))).with_children(|p| {
                    p.spawn(pane(UiRect::axes(px(10), px(1)), 4.0)).with_children(|p| { p.spawn(icon(t, "focus", 30.0, if heard { NAMED } else { SOFT })); p.spawn(bold(t, "集火", 30.0, if heard { NAMED } else { SOFT })); });
                }).id());
            }
        }
        // A shield where a body stops the shots of somebody who was told to strike another one.
        for c in &s.calls {
            if let Some(n) = c.blocked {
                m.part(&format!("block{n}"), String::new(), |c| c.spawn((label(), OverUnit(n as usize, -0.55), GlobalZIndex(3))).with_child(icon(t, "shield", 40.0, Color::srgb(1.0, 0.86, 0.5))).id());
            }
        }
        // Side towers have independent tuning. Only the remaining tenths invalidate a card.
        for tw in 0..2u8 {
            let rule = r.tactics.flares[tw as usize];
            let left = b.flares[session.me.i()][tw as usize];
            let gone = g.players[session.me.i()].towers[tw as usize] <= 0;
            let tenths = (left.max(1) * 10 + sim::TPS - 1) / sim::TPS;
            let active = left > 0;
            let color = if active { GOLD } else if gone { RED } else if left < 0 { SOFT } else { CREAM };
            let side = px(16.0 + 206.0 * tw as f32);
            let title = if tw == 0 { "上路强光  [1]" } else { "下路强光  [2]" };
            m.part(&format!("flare{tw}"), format!("{tenths} {active} {gone} {} {rule:?}", left < 0), |c| {
                let node = Node {
                    position_type: PositionType::Absolute, bottom: px(16),
                    left: if session.me == Side::Plants { side } else { auto() },
                    right: if session.me == Side::Plants { auto() } else { side },
                    width: px(198), padding: UiRect::axes(px(6), px(7)),
                    flex_direction: FlexDirection::Column, align_items: AlignItems::Center, row_gap: px(3),
                    border: UiRect::all(px(2)), border_radius: BorderRadius::all(px(14)), ..default()
                };
                let mut block = c.spawn((Choice::Flare(tw), Hot(Hit::Panel), node,
                    BackgroundColor(if active { Color::srgb(0.26, 0.16, 0.06) } else { PANE }),
                    BorderColor::all(if active || (!gone && left == 0) { GOLD } else { DARK })));
                if active { block.insert(BoxShadow::new(GOLD.with_alpha(0.55), px(0), px(0), px(3), px(15))); }
                block.with_children(|p| {
                    p.spawn(row(6.0)).with_children(|p| {
                        p.spawn(icon(t, "tower", 26.0, color));
                        p.spawn(bold(t, title, 22.0, color));
                    });
                    let range = if tw == 0 { "1–3 行" } else { "5–7 行" };
                    let info = if active { format!("照亮中 · 剩 {:.1} 秒", tenths as f32 / 10.0) }
                        else if gone { "副塔已碎".into() } else if left < 0 { "本夜已用".into() }
                        else { format!("{range} · {} 秒", flare_seconds(rule.duration)) };
                    p.spawn(bold(t, info, 18.0, color));
                    if active || (!gone && left == 0) {
                        let [buff, cost] = flare_details(rule);
                        p.spawn(text(t, buff, 15.0, LEAF));
                        p.spawn(text(t, cost, 15.0, CREAM));
                    }
                    if active {
                        let width = 176.0 * left as f32 / rule.duration.max(1) as f32;
                        p.spawn((Node { width: px(width), height: px(4), border_radius: BorderRadius::MAX, ..default() }, BackgroundColor(GOLD)));
                    }
                }).id()
            });
        }
        // The first fights teach the one thing the hand does. At the bottom, where the hand was while planning and
        // neither heads nor bars of the first row are; each half goes for good once it has been done three times.
        if s.learnt != [true; 2] && b.ult_of(session.me).is_none() {
            m.part("teach", format!("{:?}", s.learnt), |c| c.spawn(mid(None, Some(122.0))).with_children(|p| {
                p.spawn(pane(UiRect::axes(px(20), px(7)), 30.0)).with_children(|p| {
                    for (i, w, c, ok) in [("focus", "光照敌人：集火", NAMED, s.learnt[0]), ("haste", "光照队友：强化", GOLD, s.learnt[1])] {
                        if !ok { p.spawn(row(8.0)).with_children(|p| { p.spawn(icon(t, i, 32.0, c)); p.spawn(bold(t, w, 28.0, c)); }); }
                    }
                });
            }).id());
        }
        // Only shrink ordinary labels. A hovered, targeted or wounded fighter
        // must still show a readable bar even in a full formation.
        let crowded = b.units.iter().filter(|u| u.up()).count() >= 12;
        for (n, u) in b.units.iter().enumerate().filter(|(_, u)| u.up()) {
            let asked = s.over == Hit::Unit(n as u16);
            let named = b.pointed.contains(&(n as u16));
            let locked = b.held.iter().zip(b.locked).any(|(&held, steps)| held as usize == n && steps >= r.lock_steps);
            let low = i64::from(u.hp) * 10 <= i64::from(u.max_hp) * 3;
            // The full ordered list belongs to the inspection panel, not the health bar.
            if asked && !hands.menu() && !s.asking && !hands.trainer() && s.bonds.closed() {
                let list = u.status_icons().into_iter().filter_map(|i| u.status_detail(i).map(|(layers, time)| {
                    (i, layers, (time + sim::TPS - 1) / sim::TPS)
                })).collect::<Vec<_>>();
                let lit = u.lit.then(|| {
                    if b.flared(u.side, u.pos) {
                        let lane = usize::from(u.pos.y >= 4 * sim::fx::CELL);
                        let source = if lane == 0 { "上路强光" } else { "下路强光" };
                        let buff = flare_details(r.tactics.flares[lane]);
                        format!("{source} · {}", buff[0])
                    } else {
                        format!("照亮 · 攻速{:+}%  伤害{:+}%", (r.lit_rate - 1000) as f32 / 10.0, (r.lit_power - 1000) as f32 / 10.0)
                    }
                });
                if !list.is_empty() || lit.is_some() || u.shield > 0 {
                    m.part("status_list", format!("{n} {list:?} {lit:?} {}", u.status_shield() + u.shield), |c| {
                        super::runes::inspect(c, t, u, &r.tactics.statuses, &list, lit.as_deref(), inset)
                    });
                }
            }
            let priority = head_priority(asked, named || locked, low, u.frenzied || u.bud || u.in_ult, u.hp < u.max_hp);
            let compact = (priority < 2 || (priority == 2 && !u.bud && !u.in_ult)) && {
                let at = session.unit_at(n);
                let neighbours = b.units.iter().enumerate().filter(|(j, other)| {
                    *j != n && other.up() && at.distance_squared(session.unit_at(*j)) < 3.6
                }).take(3).count();
                neighbours >= 3 || (crowded && neighbours > 0)
            };
            let bar = u.hp < u.max_hp || asked || named || locked || u.bud;
            let show_stars = u.star > 1 || u.who.is_some();
            if !show_stars && !bar && !u.frenzied { continue; }
            let (w, h) = if u.bud { (110.0, 17.0) } else if compact { (54.0, 9.0) } else { (74.0, 11.0) };
            let sig = format!("{priority} {low} {bar} {} {} {} {show_stars} {named} {locked} {compact}", u.star, u.frenzied, u.bud);
            let stars_w = if !show_stars { 0.0 } else if compact { 6.0 + 11.0 * u.star as f32 } else { 10.0 + 23.0 * u.star as f32 };
            let width = if bar { w } else { 0.0 } + if u.frenzied { 42.0 } else { 0.0 };
            let height = if named { 40.0 } else { 0.0 } + if !show_stars { 0.0 } else if compact { 14.0 } else { 26.0 };
            let estimate = Vec2::new(stars_w.max(width).max(38.0), height + if u.frenzied { 38.0 } else if bar { h } else { 0.0 });
            m.part(&format!("head{n}"), sig, |c| c.spawn((label(), OverUnit(n, 0.0), Stacks { priority, estimate }, GlobalZIndex(2))).with_children(|p| {
                p.spawn(Node { flex_direction: FlexDirection::Column, align_items: AlignItems::Center, row_gap: px(2), ..default() }).with_children(|p| {
                    if named { p.spawn(icon(t, "named", 38.0, if u.side != session.me { NAMED } else if u.side == Side::Plants { Color::srgb(0.85, 0.72, 1.0) } else { Color::srgb(1.0, 0.95, 0.75) })); }
                    if compact && show_stars {
                        p.spawn((Node { padding: UiRect::horizontal(px(3)), border_radius: BorderRadius::all(px(5)), ..default() }, BackgroundColor(DARK))).with_children(|p| {
                            for _ in 0..u.star { p.spawn(icon(t, "star", 11.0, GOLD)); }
                        });
                    } else if show_stars { stars(p, t, u.star, false); }
                    if bar || u.frenzied {
                        p.spawn(row(4.0)).with_children(|p| {
                            if u.frenzied { p.spawn(icon(t, "rage", if bar { 28.0 } else { 38.0 }, Color::srgb(1.0, 0.48, 0.37))); }
                            if bar {
                                let rim = if asked { CREAM } else if locked { GOLD } else if low { RED } else { Color::srgb(0.043, 0.051, 0.1) };
                                p.spawn((Node { width: px(w), height: px(h), border: UiRect::all(px(2)), border_radius: BorderRadius::all(px(6)), overflow: Overflow::clip(), ..default() }, BorderColor::all(rim), BackgroundColor(Color::srgb(0.34, 0.318, 0.5)))).with_child((
                                    Fill(n), Node { width: percent(100), height: percent(100), ..default() }, BackgroundColor(if low { RED } else if u.side == Side::Plants { LEAF } else { LILAC }),
                                ));
                            }
                        });
                    }
                });
            }).id());
        }
        // Whose ultimate begins: its sign over his head for a moment.
        for u in Side::BOTH.into_iter().filter_map(|x| b.ult_of(x)).filter(|u| u.t < r.ult_intro + 24) {
            let k = b.units[u.by as usize].kind;
            m.part(&format!("sign{}", u.by), k.id().into(), |c| c.spawn((label(), OverUnit(u.by as usize, 0.75), Sign, GlobalZIndex(7))).with_children(|p| {
                p.spawn((Grows(s.time), UiTransform::from_scale(Vec2::splat(0.5)))).insert(Node { padding: UiRect::all(px(9)), border: UiRect::all(px(4)), border_radius: BorderRadius::MAX, ..default() }).insert((BackgroundColor(PANE), BorderColor::all(if k.side() == Side::Plants { GOLD } else { RED }))).with_child(icon(t, &format!("ult-{}", k.id()), 66.0, CREAM));
            }).id());
        }
        // Mine one after the other: the one at work, then those whose turn comes.
        if let Some(u) = b.ult_of(session.me) {
            let line: Vec<Kind> = std::iter::once(u.by).chain(s.ults.iter().copied()).take(4).map(|n| b.units[n as usize].kind).collect();
            m.part("queue", format!("{line:?}"), |c| c.spawn(mid(None, Some(14.0))).with_children(|p| {
                p.spawn(row(12.0)).with_children(|p| for (i, k) in line.iter().enumerate() {
                    let (z, edge, c) = if i == 0 { (78.0, GOLD, CREAM) } else { (46.0, DARK, SOFT) };
                    p.spawn((Node { padding: UiRect::all(px(7)), border: UiRect::all(px(4)), border_radius: BorderRadius::MAX, ..default() }, BackgroundColor(PANE), BorderColor::all(edge))).with_child(icon(t, &format!("ult-{}", k.id()), z, c));
                });
            }).id());
        }
    }
    // Let the winning cast and the two MVP names take centre stage during settlement.
    if let Some(l) = s.line.as_ref().filter(|_| g.phase == Stage::Plan) {
        m.part("why", l.text(), |c| c.spawn(mid(Some(92.0), None)).with_children(|p| {
            p.spawn(pane(UiRect::axes(px(32), px(9)), 0.0)).with_children(|p| sentence(p, t, l, 30.0));
        }).id());
    }
    if g.phase == Stage::Settle && s.bonus > 0 {
        m.part("bonus", s.bonus.to_string(), |c| c.spawn(Node { position_type: PositionType::Absolute, left: px(22), bottom: px(18), column_gap: px(12), align_items: AlignItems::Center, ..default() }).with_children(|p| {
            p.spawn(icon(t, "light", 32.0, GOLD));
            p.spawn((bold(t, format!("下夜 +{} 光", s.bonus), 26.0, GOLD), shade()));
        }).id());
    }
    // ---- the end of the match ----
    if g.phase == Stage::Over {
        let (word, c0) = match g.winner { Some(w) if w == session.me => ("赢", GOLD), Some(_) => ("输", RED), None => ("平", CREAM) };
        m.part("over", word.into(), |c| c.spawn(mid(Some(-14.0), None)).with_child((bold(t, word, 124.0, c0), shade())).id());
        if let Some(l) = &s.line {
            m.part("reason", l.text(), |c| c.spawn(mid(Some(156.0), None)).with_children(|p| { p.spawn(pane(UiRect::axes(px(30), px(8)), 0.0)).with_children(|p| sentence(p, t, l, 34.0)); }).id());
        }
        m.part("end", String::new(), |c| c.spawn(mid(None, Some(28.0))).with_children(|p| {
            p.spawn(Node { ..default() }).with_children(|p| {
                p.spawn(row(22.0)).with_children(|p| {
                    if online {
                        choice(p, t, Choice::Leave, "退出联机", true);
                        return;
                    }
                    choice(p, t, Choice::Again, "再来一局", true);
                    // The first build has one ace per side, so another ace means the other side.
                    choice(p, t, Choice::OtherSide, if session.me == Side::Plants { "换僵尸再来" } else { "换植物再来" }, false);
                });
            });
        }).id());
    }
    if s.asking && loading.is_none() {
        let main = |side: Side| g.players[side.i()].towers[2].max(0);
        let (word, a, b) = (if session.me == Side::Plants { "植物" } else { "僵尸" }, main(session.me), main(session.me.foe()));
        m.part("go_on", format!("{} {word} {a} {b}", g.night), |c| c.spawn((Hot(Hit::Panel), Node { position_type: PositionType::Absolute, width: percent(100), height: percent(100), flex_direction: FlexDirection::Column, row_gap: px(26), justify_content: JustifyContent::Center, align_items: AlignItems::Center, ..default() }, BackgroundColor(Color::srgba(0.02, 0.02, 0.06, 0.66)), GlobalZIndex(20))).with_children(|p| {
            p.spawn(row(26.0)).with_children(|p| {
                if s.saved { choice(p, t, Choice::Continue, &format!("继续上一局（第 {} 夜）", g.night), true); }
            });
            if s.saved { p.spawn((bold(t, format!("你是{word}，主塔 {a} 比 {b}"), 28.0, CREAM), shade())); }
            p.spawn((bold(t, if s.saved { "或者开新的一局" } else { "你要玩哪一边？" }, 40.0, CREAM), shade()));
            p.spawn(row(60.0)).with_children(|p| {
                for (side, words, what, c) in [(Side::Plants, "玩植物", "站稳阵脚，远处集火", LEAF), (Side::Zombies, "玩僵尸", "冲过守线，绕后拆阵", LILAC)] {
                    p.spawn(Node { flex_direction: FlexDirection::Column, align_items: AlignItems::Center, row_gap: px(12), ..default() }).with_children(|p| {
                        choice(p, t, Choice::Play(side), words, !s.saved && side == Side::Plants);
                        p.spawn((bold(t, what, 26.0, c), shade()));
                    });
                }
            });
            p.spawn(row(24.0)).with_children(|p| {
                lan::entry(p, t);
                choice(p, t, Choice::Outfit(super::wardrobe::Action::Open), "角色皮肤", false);
            });
        }).id());
    }
    if hands.menu() {
        m.part("menu", format!("{} {:?}", s.follow, s.numbers), |c| c.spawn((Hot(Hit::Panel), Node { position_type: PositionType::Absolute, width: percent(100), height: percent(100), flex_direction: FlexDirection::Column, row_gap: px(17), justify_content: JustifyContent::Center, align_items: AlignItems::Center, ..default() }, BackgroundColor(Color::srgba(0.02, 0.02, 0.06, 0.6)), GlobalZIndex(20))).with_children(|p| {
            choice(p, t, Choice::Continue, "继续", true);
            if !online { choice(p, t, Choice::Trainer, "修改器 F1", false); }
            choice(p, t, Choice::Follow, if s.follow { "镜头跟随：开" } else { "镜头跟随：关" }, false);
            choice(p, t, Choice::Numbers, s.numbers.label(), false);
            choice(p, t, Choice::Outfit(super::wardrobe::Action::Open), "角色皮肤", false);
            if online {
                p.spawn(bold(t, "联机对战不会暂停", 28.0, GOLD));
                choice(p, t, Choice::Leave, "退出联机", false);
            } else {
                choice(p, t, Choice::Again, "重新开局", false);
                choice(p, t, Choice::OtherSide, if session.me == Side::Plants { "改玩僵尸" } else { "改玩植物" }, false);
                lan::entry(p, t);
            }
        }).id());
    }
    if !online && session.cheated {
        m.part("wrench", String::new(), |c| c.spawn(Node { position_type: PositionType::Absolute, left: px(20), top: px(18), ..default() }).with_children(|p| { p.spawn((Choice::Trainer, Hot(Hit::Panel), pane(UiRect::all(px(9)), 0.0))).with_child(icon(t, "wrench", 32.0, GOLD)); }).id());
    }
    if !online && hands.trainer() {
        let kinds: Vec<Kind> = g.players.iter().flat_map(|p| { let mut v: Vec<Kind> = vec![]; for k in &p.deck.bag { if !v.contains(k) { v.push(*k); } } v }).collect();
        let desk = crate::desk::Desk::new(r, g, session.me, &s.seat.foresight, session.paused);
        let on: Vec<bool> = SWITCHES.iter().map(|x| desk.toggle(x.0)).collect();
        let sig = format!("{:?} {} {on:?} {} {} {}", hands.picked(), hands.star(), session.speed, session.paused, plan);
        m.part("trainer", sig, |c| trainer(c, t, &session, &kinds, hands.picked().map(|p| p.kind), hands.star(), &on, plan));
        // A crowd ordered while planning comes when the fight begins.
        for side in Side::BOTH {
            let n: u16 = g.hordes.iter().filter(|h| h.side == side).map(|h| h.count).sum();
            if plan && n > 0 {
                m.part(&format!("horde{}", side.i()), n.to_string(), |c| c.spawn((label(), Over(Vec3::new(-side.forward() as f32 * (sim::board::COLS as f32 - 0.7) * CELL_M, 0.4, 0.0)))).with_children(|p| {
                    p.spawn(icon(t, "horde", 54.0, if side == Side::Plants { LEAF } else { LILAC }));
                    p.spawn((bold(t, format!("+{n}"), 46.0, CREAM), shade()));
                }).id());
            }
        }
    }
    m.finish();
}

/// Sideways tremble that dies out within its 0.16 seconds.
fn tremble(t: f32) -> f32 {
    (t * 90.0).sin() * 9.0 * (1.0 - t / 0.16)
}

#[cfg(test)]
mod crowd_tests {
    use super::*;

    #[test]
    fn dense_heads_fit_even_at_screen_edges() {
        let area = fight_area(Vec2::new(1280.0, 720.0), true);
        for anchor in [area.center(), area.min, area.max, Vec2::new(area.min.x, area.max.y)] {
            let mut taken = Vec::new();
            for i in 0..20 {
                let size = if i < 3 { Vec2::new(86.0, 38.0) } else { Vec2::new(57.0, 22.0) };
                let slot = free_box(area, anchor, size, &taken);
                assert!(slot.min.cmpge(area.min).all() && slot.max.cmple(area.max).all());
                assert!(taken.iter().all(|r| r.intersect(slot).is_empty()), "{anchor}: {i} {slot:?}");
                taken.push(slot);
            }
        }
    }

    #[test]
    fn critical_bars_get_first_choice() {
        let hover = head_priority(true, false, false, false, false);
        let target = head_priority(false, true, false, false, false);
        let low = head_priority(false, false, true, false, true);
        assert!(hover > target && target > low && low > head_priority(false, false, false, true, true));
        let area = fight_area(Vec2::new(1366.0, 768.0), false);
        let head = Vec2::new(116.0, 341.0);
        let dim = Vec2::new(74.0, 30.0);
        let first = free_box(area, head, dim, &[]);
        assert_eq!(first.center(), head);
        let later = free_box(area, head, dim, &[first]);
        assert!(later.max.y < first.min.y);
    }
}

fn flare_seconds(frames: i32) -> String {
    let seconds = format!("{:.2}", frames as f32 / sim::TPS as f32);
    seconds.trim_end_matches('0').trim_end_matches('.').to_owned()
}

fn flare_details(r: sim::tactics::FlareRule) -> [String; 2] {
    let pct = |v: i32| format!("{}%", v as f32 / 10.0);
    [format!("攻速+{}  伤害+{}", pct(r.haste), pct(r.damage)),
        format!("施放盾{}  敌减速{}", pct(r.shield), pct(r.slow))]
}


fn head_priority(hover: bool, targeted: bool, low: bool, special: bool, hurt: bool) -> u8 {
    if hover { 6 } else if targeted { 5 } else if low { 4 } else if special { 2 } else { hurt as u8 }
}

/// Screen-space coordinates, after UiScale. Leave the clock, flare buttons
/// and trainer panel clear; keep a usable centre even in a tiny viewport.
pub(super) fn fight_area(size: Vec2, trainer: bool) -> Rect {
    let w = (size.x - if trainer { TRAINER } else { 0.0 }).max(1.0);
    let edge = 8.0f32.min(w * 0.04);
    Rect::new(edge, 66.0f32.min(size.y * 0.14), w - edge, size.y - 116.0f32.min(size.y * 0.2))
}

/// Search in screen space, not by world row: different rows can project to
/// the same pixel. Prefer a short lift to a lateral jump or covering a face.
/// Inspect only a bounded neighbourhood, including the inward side at edges.
pub(super) fn free_box(area: Rect, want: Vec2, size: Vec2, occupied: &[Rect]) -> Rect {
    let half = size * 0.5;
    let min = (area.min + half).min(area.center());
    let max = (area.max - half).max(area.center());
    let anchor = want.clamp(min, max);
    let stride = size + Vec2::splat(4.0);
    let mut best = Rect::from_center_size(anchor, size);
    let mut cost = f32::INFINITY;
    for ring in 0_i32..=6 {
        if (ring as f32 * stride.min_element()).powi(2) > cost { break; }
        for y in -ring..=ring {
            for x in -ring..=ring {
                if x.abs().max(y.abs()) != ring { continue; }
                let shift = Vec2::new(x as f32, y as f32) * stride;
                let centre = anchor + shift;
                if centre.cmplt(min).any() || centre.cmpgt(max).any() { continue; }
                let distance = shift.length_squared() + 18.0 * shift.y.max(0.0);
                if distance >= cost { continue; }
                let rect = Rect::from_center_size(centre, size);
                let mut score = distance;
                for other in occupied {
                    let overlap = other.intersect(rect.inflate(1.5));
                    if !overlap.is_empty() {
                        score += 1.0e6 + overlap.width() * overlap.height() * 100.0;
                        if score >= cost { break; }
                    }
                }
                if score < cost { best = rect; cost = score; }
            }
        }
    }
    best
}

#[allow(clippy::type_complexity, clippy::too_many_arguments)]
pub fn place(
    s: Res<Screen>, session: Res<Session>, scale: Res<UiScale>, pointer: Res<Pointer>, eye: Query<(&Camera, &Transform), With<GameEye>>, bodies: Query<&Body>,
    mut labels: Query<(Entity, &mut Node, Option<&Over>, Option<&OverUnit>, Option<&AtMouse>, &ComputedNode, Option<&Stacks>, Option<&OverBody>, Has<Sign>), (Or<(With<Over>, With<OverUnit>, With<AtMouse>, With<OverBody>)>, Without<Fill>)>,
    mut fills: Query<(&Fill, &mut Node), (Without<Over>, Without<OverUnit>, Without<AtMouse>, Without<OverBody>)>, mut shaky: Query<(&Trembles, &mut UiTransform)>,
) {
    let Ok((cam, at)) = eye.single() else { return };
    let at = GlobalTransform::from(*at);
    let viewport = cam.logical_viewport_size().unwrap_or(Vec2::new(1920.0, 1080.0)) / scale.0;
    let wide = viewport.x - if s.seat.hands.trainer() { TRAINER } else { 0.0 };
    let screen = |p: Vec3| to_screen(cam, &at, p).map(|v| v / scale.0);
    let mut area = fight_area(viewport, s.seat.hands.trainer());
    if super::bonds::visible(&s, &session) { area.min.x = super::bonds::MARGIN.min(area.max.x * 0.2); }
    let mut heads = Vec::new();
    for (e, mut n, over, unit, mouse, size, stack, who, sign) in &mut labels {
        let own = size.size() * size.inverse_scale_factor();
        if let Some(u) = unit {
            let p = bodies.iter().find(|b| b.unit == Some(u.0)).and_then(|b| screen(b.head + Vec3::Y * u.1));
            let Some(p) = p else { n.left = px(-1000); continue };
            // New roots are arranged before Bevy has measured their children.
            let (priority, estimate) = if sign { (7, Vec2::splat(102.0)) }
                else if let Some(h) = stack { (h.priority, h.estimate) }
                else { (3, if u.1 < 0.0 { Vec2::splat(40.0) } else { Vec2::new(128.0, 46.0) }) };
            let dim = if own.min_element() > 0.0 { own } else { estimate };
            heads.push((std::cmp::Reverse(priority), u.0, e, p, dim));
            continue;
        }
        let p = if mouse.is_some() { Some(pointer.screen / scale.0 + Vec2::new(26.0, -20.0)) }
            else if let Some(o) = over { screen(o.0) }
            else { who.and_then(|w| bodies.iter().find(|b| b.side == w.0 && b.id == w.1)).and_then(|b| screen(b.head)) };
        let Some(p) = p else { continue };
        let half = own.x / 2.0 + 8.0;
        let x = if over.is_some() && half < 300.0 { p.x.clamp(half.min(wide / 2.0), (wide - half).max(wide / 2.0)) } else { p.x };
        (n.left, n.top) = (px(x), px(p.y));
    }
    // Use battle indices rather than the changing spawn order of UI roots.
    heads.sort_unstable_by_key(|&(priority, unit, e, ..)| (priority, unit, e));
    let mut taken = Vec::with_capacity(heads.len());
    for (std::cmp::Reverse(priority), _, e, p, dim) in heads {
        let want = p - Vec2::Y * (dim.y * 0.5);
        let slot = free_box(area, want, dim, &taken);
        let Ok((_, mut n, ..)) = labels.get_mut(e) else { continue };
        // A distant star-only badge would point at the wrong fighter. Never
        // suppress HP, a focus mark, a shield, or an ultimate this way.
        if priority == 0 && slot.center().distance(want) > 108.0 {
            n.left = px(-1000);
            continue;
        }
        (n.left, n.top) = (px(slot.center().x), px(slot.max.y));
        taken.push(slot);
    }
    if let Some(b) = &session.game.battle {
        for (f, mut n) in &mut fills {
            let k = if f.0 == usize::MAX { 1.0 - b.tick as f32 / session.rules.dawn.max(1) as f32 } else { b.units.get(f.0).map_or(0.0, |u| u.hp.max(0) as f32 / u.max_hp.max(1) as f32) };
            n.width = percent(k.clamp(0.0, 1.0) * 100.0);
        }
    }
    for (w, mut tr) in &mut shaky {
        let since = match s.refused { Some((r, at)) if r == w.0 && r != Reason::Other => s.since(at, 0.16), _ if w.0 == Reason::Other => s.since(s.shaken, 0.16), _ => None };
        let x = since.map_or(0.0, tremble);
        // While the hand holds something that this forbids, the cause itself hops, again and again.
        let hop = if s.blocked == Some(w.0) { ((s.time * 1.6).fract() * std::f32::consts::PI * 2.0).sin().max(0.0) } else { 0.0 };
        // It swells as light comes in for somebody sold.
        let swell = if w.0 == Reason::Light { s.sales.iter().map(|x| x.swell(s.time)).fold(0.0, f32::max) } else { 0.0 };
        *tr = UiTransform { translation: Val2::px(x, -12.0 * hop), scale: Vec2::splat(1.0 + 0.22 * hop + 0.4 * swell), ..default() };
    }
}

/// Everything about the bench that moves.
#[allow(clippy::type_complexity)]
pub fn drift(s: Res<Screen>, scale: Res<UiScale>, eye: Query<(&Camera, &Transform), With<GameEye>>, seats: Query<(&Hot, &ComputedNode, &UiGlobalTransform)>, mut flies: Query<(&Flies, &mut Node)>, mut chairs: Query<(&Seated, &mut UiTransform)>) {
    let refused = s.refused.filter(|x| x.0 == Reason::Bench).and_then(|x| s.since(x.1, 0.5));
    for (c, mut t) in &mut chairs {
        let want = if s.crowded || refused.is_some() {
            // A gentle shake of the head: no seat free.
            let k = (s.time * 13.0).sin();
            UiTransform { translation: Val2::px(4.0 * k, 0.0), rotation: Rot2::radians(0.035 * k), ..default() }
        } else if s.beckons && c.1 {
            // One after the other they jump and wave.
            let k = (s.time * 6.0 - c.0 as f32 * 0.9).sin().max(0.0);
            UiTransform { translation: Val2::px(0.0, -11.0 * k), rotation: Rot2::radians((s.time * 15.0 - c.0 as f32).sin() * 0.07 * k), scale: Vec2::splat(1.0 + 0.07 * k) }
        } else { UiTransform::default() };
        if *t != want { *t = want; }
    }
    let Ok((cam, at)) = eye.single() else { return };
    for (f, mut n) in &mut flies {
        let Some(from) = to_screen(cam, &GlobalTransform::from(*at), f.0).map(|v| v / scale.0) else { continue };
        let Some(to) = seats.iter().find(|x| x.0.0 == Hit::Bench(f.1)).map(|x| x.2.transform_point2(Vec2::ZERO) * x.1.inverse_scale_factor()) else { continue };
        let k = ((s.time - f.2) / SEAT_TIME).clamp(0.0, 1.0);
        let e = k * k * (3.0 - 2.0 * k);
        let p = from.lerp(to, e) - Vec2::Y * 130.0 * e * (1.0 - e) * 2.0;
        (n.left, n.top) = (px(p.x), px(p.y));
        (n.width, n.height) = (px(120.0 - 50.0 * e), px(120.0 - 50.0 * e));
    }
}

pub fn grow(s: Res<Screen>, mut all: Query<(&Grows, &ComputedNode, &mut UiTransform)>) {
    for (g, n, mut t) in &mut all {
        let k = 1.0 - (1.0 - ((s.time - g.0) / 0.12).clamp(0.0, 1.0)).powi(3);
        let z = 0.5 + 0.5 * k;
        let high = n.size().y * n.inverse_scale_factor();
        let want = UiTransform { translation: Val2::px(0.0, high * (1.0 - z) / 2.0), scale: Vec2::splat(z), ..default() };
        if *t != want {
            *t = want;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sim::game::{Cmd, Mode};

    /// Build actual node hierarchies with empty image handles; no window, renderer or game loop.
    #[test]
    fn flare_tooltips_use_independent_values_and_fractional_lifetimes() {
        let upper = sim::tactics::FlareRule::default();
        let lower = sim::tactics::FlareRule { duration: 1, haste: 275, shield: 365, slow: 360, damage: 20 };
        assert_eq!(flare_seconds(120), "4");
        assert_eq!(flare_seconds(1), "0.03");
        assert_eq!(flare_details(upper), ["攻速+50%  伤害+30%", "施放盾20%  敌减速40%"]);
        assert_eq!(flare_details(lower), ["攻速+27.5%  伤害+2%", "施放盾36.5%  敌减速36%"]);
    }

    #[test]
    fn offer_replaces_inactive_controls_but_keeps_the_online_clock() {
        let mut session = Session::new(51, Side::Plants, false, &mut vec![]);
        session.game.mode = Mode::ONLINE;
        let me = &mut session.game.players[0];
        me.shown = std::mem::take(&mut me.hand);
        me.light = 1;
        let mut app = App::new();
        app.insert_resource(session).insert_resource(Screen::new(Side::Plants))
            .init_resource::<Theme>().init_resource::<Merges>().init_resource::<Parts>()
            .init_resource::<play::lan::Lan>().init_resource::<lan::Lobby>()
            .insert_resource(Strip(172.0)).add_systems(Update, build);
        let hits = |a: &mut App| a.world_mut().query::<&Hot>().iter(a.world()).map(|h| h.0).collect::<Vec<_>>();
        let labels = |a: &mut App| a.world_mut().query::<&Text>().iter(a.world()).map(|t| t.0.clone()).collect::<Vec<_>>();
        let s = &mut *app.world_mut().resource_mut::<Session>();
        s.rules.tactics = sim::tactics::Config::factory();
        s.game.night = 2;
        s.game.players[0].pact_offers = vec![0];
        app.update();
        let words = labels(&mut app);
        assert!(words.iter().any(|line| line.contains("距开战")));
        assert!(words.iter().any(|line| line.contains("夜幕契约")));
        assert!(hits(&mut app).iter().all(|h| *h == Hit::Panel));
        let s = &mut *app.world_mut().resource_mut::<Session>();
        s.game.command(&s.rules, s.me, Cmd::Pact { index: 0 }, &mut vec![]).unwrap();
        app.update();
        let offered = hits(&mut app);
        for i in 0..5 {
            assert!(offered.contains(&Hit::Draft(i)));
            assert!(offered.contains(&Hit::Button(Button::LockDraft(i))));
        }
        for action in [Button::Confirm, Button::Refresh, Button::SkipDraft] {
            assert!(offered.contains(&Hit::Button(action)));
        }
        assert!(!offered.iter().any(|h| matches!(h, Hit::Hand(_) | Hit::Bench(_) | Hit::Button(Button::Go))));
        let words = labels(&mut app);
        assert!(words.iter().any(|line| line.contains("距开战")));
        assert!(words.iter().any(|line| line == "契约已签订"));
        assert!(words.iter().any(|line| line == "刷新  2 光源"));
        assert!(words.iter().all(|line| !line.contains("储备")));
        assert!(words.iter().any(|line| line == "光点不足"));
        assert_eq!(words.iter().filter(|w| w.as_str() == "锁牌").count(), 5);
        app.world_mut().resource_scope(|world, mut screen: Mut<Screen>| {
            let s = world.resource::<Session>();
            for slot in 1..=5 {
                let key = crate::types::In::KeyDown { key: Key::LockDigit(slot), repeat: false, ctrl: false, alt: false };
                screen.seat.feed(0, key, &s.rules, &s.game);
            }
        });
        app.update();
        let words = labels(&mut app);
        assert_eq!(words.iter().filter(|w| w.as_str() == "已锁定").count(), 3);
        assert_eq!(words.iter().filter(|w| w.as_str() == "锁牌已满").count(), 2);
        app.world_mut().resource_mut::<Session>().game.time[0] = sim::TPS * 3;
        app.update();
        assert!(labels(&mut app).iter().any(|line| line == "即将开战"));
        app.world_mut().resource_mut::<Session>().game.time[0] = sim::TPS * 3 + 1;
        app.update();
        assert!(!labels(&mut app).iter().any(|line| line == "即将开战"));
        let s = &mut *app.world_mut().resource_mut::<Session>();
        s.game.command(&s.rules, s.me, Cmd::Draft { mask: 0b10101 }, &mut vec![]).unwrap();
        app.update();
        let placed = hits(&mut app);
        assert!(placed.contains(&Hit::Button(Button::Go)));
        assert_eq!(placed.iter().filter(|h| matches!(h, Hit::Hand(_))).count(), 3);
        assert!(!placed.iter().any(|h| matches!(h, Hit::Draft(_) | Hit::Button(Button::Refresh | Button::Confirm | Button::SkipDraft | Button::LockDraft(_)))));
    }
}
