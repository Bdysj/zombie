//! Only this seat’s contracts. Looking at a card never submits an order.
use super::{Choice, Raw, Screen, kit::*};
use crate::types::{Effect as Feedback, Hit, In, Key, Out};
use bevy::{input::ButtonState, prelude::*};
use play::{Order, Session};
use sim::{Phase, game::Cmd, tactics::{Config, Effect, Pact, StatusDef}};

const MINT: Color = Color::srgb(0.48, 0.94, 0.78);
const NIGHT: Color = Color::srgb(0.075, 0.068, 0.155);
const GLASS: Color = Color::srgb(0.155, 0.145, 0.28);
const PER_PAGE: usize = 6;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action {
    Inspect(u8, u8), // offer slot, configuration index
    Review(u8),
    Page(usize),
    Back,
    Sign(u8, u8),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Book {
    night: u8,
    phase: Phase,
    id: u8,
    slot: Option<u8>, // never present for a signed contract
    page: usize,
}

#[derive(Default, Debug)]
pub(super) struct View {
    book: Option<Book>,
    hover: Option<Action>,
}

pub(super) fn offering(game: &Session) -> bool {
    let i = game.me.i();
    game.phase() == Phase::Plan && game.computer[i].is_none() && !game.game.players[i].pact_offers.is_empty()
}

pub(super) fn badges(s: &Screen, game: &Session) -> bool {
    let hands = &s.seat.hands;
    !s.asking && !hands.menu() && hands.holding().is_none() && s.report.is_none()
        && matches!(game.phase(), Phase::Plan | Phase::Fight | Phase::Settle | Phase::Over)
        && !game.game.players[game.me.i()].pacts.is_empty()
}

fn current(s: &Screen, game: &Session) -> Option<Book> {
    let b = s.pacts.book?;
    let me = &game.game.players[game.me.i()];
    if b.phase != game.phase() || b.night != game.game.night { return None; }
    game.rules.tactics.pacts.get(b.id as usize)?;
    match b.slot {
        Some(i) if offering(game) && me.pact_offers.get(i as usize) == Some(&b.id) => Some(b),
        None if badges(s, game) && me.pacts.contains(&b.id) => Some(b),
        _ => None,
    }
}

pub(super) fn modal(s: &Screen, game: &Session) -> bool {
    !s.asking && !s.seat.hands.menu() && (offering(game) || current(s, game).is_some())
}

fn hand_event(s: &mut Screen, game: &Session, e: In, order: &mut MessageWriter<Order>) {
    for o in s.seat.feed(s.now(), e, &game.rules, &game.game) {
        if let Out::Show(effect) = o {
            if let Feedback::Menu(true) = effect && !game.game.mode.online && !game.paused {
                s.paused_by_menu = true;
                order.write(Order::Pause(true));
            }
            s.show(effect);
        }
    }
}

/// Require a fresh press and matching release. Clicks and keys in the same batch
/// refer to the same page; none can confirm a page the player has not seen yet.
pub(super) fn capture(s: &mut Screen, game: &Session, raw: &mut Raw, widget: Option<Choice>,
    blurred: bool, pending: bool, order: &mut MessageWriter<Order>) -> bool {
    use Action::*;
    let book = current(s, game);
    if s.pacts.book.is_some() && book.is_none() {
        s.pacts = default();
        s.chosen = None;
        return true;
    }
    if s.seat.hands.menu() { return false; }
    let over = match widget { Some(Choice::Pact(a)) => Some(a), _ => None };
    s.pacts.hover = over;
    let entry = matches!(over, Some(Review(_))) || matches!(s.chosen, Some(Choice::Pact(_)));
    let open = modal(s, game);
    if !open && !(entry && !raw.buttons.is_empty()) { return false; }
    if blurred || raw.left.read().next().is_some() {
        s.chosen = None;
        if blurred { s.pacts = default(); hand_event(s, game, In::Blur, order); }
        return true;
    }
    let mut action = None;
    for b in raw.buttons.read() {
        match (b.button, b.state) {
            (MouseButton::Left, ButtonState::Pressed) => s.chosen = widget,
            (MouseButton::Left, ButtonState::Released) => action = s.chosen.take().filter(|c| Some(*c) == widget),
            (MouseButton::Right, ButtonState::Pressed) => action = Some(Choice::Pact(Back)),
            _ => {}
        }
        if action.is_some() { break; }
    }
    let me = &game.game.players[game.me.i()];
    if open && action.is_none() && !raw.held.any_pressed([KeyCode::AltLeft, KeyCode::AltRight, KeyCode::ControlLeft, KeyCode::ControlRight, KeyCode::ShiftLeft, KeyCode::ShiftRight]) {
        for k in raw.keys.read().filter(|k| !k.repeat && k.state == ButtonState::Pressed) {
            action = match super::key(k.key_code) {
                Some(Key::Esc) if book.is_none() => Some(Choice::Menu),
                Some(Key::Esc) => Some(Choice::Pact(Back)),
                Some(Key::Digit(n @ 1..=3)) if offering(game) && book.is_none() => me.pact_offers.get(n as usize - 1).map(|&id| Choice::Pact(Inspect(n - 1, id))),
                Some(Key::Enter) if !game.game.mode.online => book.and_then(|b| Some(Choice::Pact(Sign(b.slot?, b.id)))),
                _ => None,
            };
            if action.is_some() { break; }
        }
    }
    if action.is_some() { s.chosen = None; }
    let new_book = |id, slot| Book { id, slot, phase: game.phase(), night: game.game.night, page: 0 };
    match action {
        Some(Choice::Menu) => {
            s.pacts = default();
            hand_event(s, game, super::tap(Key::Esc), order);
        }
        Some(Choice::Pact(Review(id))) if badges(s, game) && me.pacts.contains(&id) => {
            for e in [In::Blur, In::Leave] { hand_event(s, game, e, order); }
            s.pacts.book = Some(new_book(id, None));
        }
        Some(Choice::Pact(Inspect(i, id))) if offering(game) && !pending && me.pact_offers.get(i as usize) == Some(&id) => {
            s.pacts.book = Some(new_book(id, Some(i)));
        }
        Some(Choice::Pact(Back)) => s.pacts.book = None,
        Some(Choice::Pact(Page(page))) => if let Some(b) = book { s.pacts.book = Some(Book { page, ..b }); },
        Some(Choice::Pact(Sign(index, id))) if !pending && book.is_some_and(|b| b.slot == Some(index) && b.id == id) => {
            let cmd = Cmd::Pact { index };
            if game.game.check(&game.rules, game.me, cmd).is_ok() {
                s.pending = game.game.mode.online;
                order.write(Order::Plan(cmd));
                s.pacts = default();
            }
        }
        _ => {}
    }
    true
}

fn ratio(value: i32) -> String {
    let v = value.abs();
    if v % 10 == 0 { format!("{}%", v / 10) } else { format!("{}.{}%", v / 10, v % 10) }
}

fn time(frames: i32) -> String {
    let seconds = frames as f32 / sim::TPS as f32;
    if frames % sim::TPS == 0 { format!("{seconds} 秒") } else { format!("{seconds:.2} 秒 / {frames} 帧") }
}

fn status<'a>(cfg: &'a Config, e: &Effect) -> Option<&'a StatusDef> {
    cfg.statuses.iter().find(|d| d.id == e.status)
}

// None for disabled templates: they should never be advertised as a benefit.
fn benefit(cfg: &Config, e: &Effect) -> Option<bool> {
    match e.kind.as_str() {
        "status" => status(cfg, e).filter(|x| x.enabled).map(StatusDef::positive),
        "cost" => Some(false),
        _ => Some(e.value >= 0),
    }
}

fn label(cfg: &Config, e: &Effect) -> String {
    let name = match e.kind.as_str() {
        "damage" => "直接伤害", "haste" => "攻速", "guard" => "减伤", "speed" => "移速", "healing" => "受疗",
        "cost" => return format!("扣除 {} 最大生命", ratio(e.value)),
        "heal" => return format!("回复 {} 最大生命", ratio(e.value)),
        "status" => return status(cfg, e).map_or_else(|| e.status.clone(), |x| x.name.clone()),
        _ => "属性",
    };
    format!("{name} {}{}", if e.value < 0 { "−" } else { "+" }, ratio(e.value))
}

fn timing(e: &Effect) -> String {
    if e.every > 0 { format!("每 {}", time(e.every)) }
    else if matches!(e.kind.as_str(), "status" | "cost" | "heal") { "进入本段时".into() }
    else { "本段持续".into() }
}

fn rarity(pact: &Pact) -> (Color, &'static str) {
    match pact.rarity { 3 => (GOLD, "传说"), 2 => (LILAC, "稀有"), _ => (MINT, "普通") }
}

fn brief_time(frames: i32) -> String {
    if frames % sim::TPS == 0 { format!("{} 秒", frames / sim::TPS) }
    else { format!("{:.2} 秒", frames as f32 / sim::TPS as f32) }
}

fn card(p: &mut ChildSpawnerCommands, t: &Theme, cfg: &Config, i: u8, id: u8, hover: Option<Action>) {
    let Some(pact) = cfg.pacts.get(id as usize) else { return };
    let (ink, title) = rarity(pact);
    let action = Action::Inspect(i, id);
    let hot = hover == Some(action);
    p.spawn((Hot(Hit::Panel), Choice::Pact(action), Node { width: px(452), height: px(423),
        flex_direction: FlexDirection::Column, align_items: AlignItems::Center, justify_content: JustifyContent::SpaceBetween,
        border: UiRect::all(px(3)), padding: UiRect::axes(px(15), px(22)), border_radius: BorderRadius::all(px(24)), ..default() },
        BorderColor::all(if hot { CREAM } else { ink.with_alpha(0.6) }),
        BackgroundGradient::from(LinearGradient::to_bottom(vec![
            ColorStop::percent(ink.with_alpha(if hot { 0.38 } else { 0.2 }), 0.0), ColorStop::percent(NIGHT, 70.0),
        ])))).with_children(|p| {
        p.spawn(bold(t, title, 19.0, ink));
        let font = if pact.name.chars().count() > 12 { 24.0 } else { 32.0 };
        p.spawn(bold(t, &pact.name, font, CREAM));
        // Lead with the timeline, not one arbitrarily chosen bonus. Reserve at least two
        // lines per stage so a long opening stage cannot hide the delayed payoff.
        let n = pact.stages.len();
        let count: usize = pact.stages.iter().map(|s| s.effects.len()).sum();
        let max = 6usize;
        let mut lines: Vec<usize> = pact.stages.iter().map(|s| s.effects.len().min(2)).collect();
        let mut room = max.saturating_sub(lines.iter().sum());
        for (limit, stage) in lines.iter_mut().zip(&pact.stages) {
            let more = room.min(stage.effects.len() - *limit);
            *limit += more;
            room -= more;
        }
        let tall = count + n <= 6;
        let height = if tall { 37.0 } else { 27.0 };
        let mut start = 0;
        p.spawn(Node { width: px(402), flex_direction: FlexDirection::Column, row_gap: px(3), ..default() }).with_children(|p| {
            for (i, stage) in pact.stages.iter().enumerate() {
                let end = start + stage.duration;
                let stamp = match (start, stage.duration) {
                    (0, 0) => "整场战斗".into(),
                    (0, _) => format!("前 {}", brief_time(end)),
                    (_, 0) => format!("{}后", brief_time(start)),
                    _ => format!("{} 至 {}", brief_time(start), brief_time(end)),
                };
                start = end;
                p.spawn((Node { height: px(24), ..row(0.) }, text(t, stamp, 17., ink)));
                for e in stage.effects.iter().take(lines[i]) {
                    let (tag, tint) = match benefit(cfg, e) {
                        Some(true) => ("收益", MINT), Some(false) => ("代价", RED), None => ("停用", SOFT),
                    };
                    let cadence = if e.every > 0 { format!("每 {}", brief_time(e.every)) }
                        else if matches!(e.kind.as_str(), "cost" | "heal" | "status") { "立即".into() }
                        else { "持续".into() };
                    let desc = label(cfg, e);
                    let size = (if tall { 21.0f32 } else { 18.0 }).min(224. / desc.chars().count().max(1) as f32);
                    p.spawn((Node { height: px(height), padding: UiRect::horizontal(px(10)), border_radius: round(), ..row(7.) },
                        BackgroundColor(tint.with_alpha(0.09)))).with_children(|p| {
                        p.spawn(bold(t, tag, 17., tint));
                        p.spawn((Node { width: px(104), ..default() }, text(t, cadence, 16., SOFT)));
                        p.spawn(bold(t, desc, size, CREAM));
                    });
                }
            }
        });
        let caption = if count > max { format!("{}   另有 {} 项，查看全部", i + 1, count - max) }
            else { format!("{}   查看详情", i + 1) };
        p.spawn(bold(t, caption, 20., if hot { CREAM } else { ink }));
    });
}

fn badges_row(p: &mut ChildSpawnerCommands, t: &Theme, game: &Session, hover: Option<Action>) {
    let cfg = &game.rules.tactics;
    p.spawn((Hot(Hit::Panel), pane(UiRect::axes(px(13), px(7)), 9.0))).with_children(|p| {
        p.spawn(bold(t, "已签契约", 19.0, CREAM));
        for &id in &game.game.players[game.me.i()].pacts {
            let Some(pact) = cfg.pacts.get(id as usize) else { continue };
            let a = Action::Review(id);
            let (ink, _) = rarity(pact);
            let name = if pact.name.chars().count() > 6 {
                format!("{}…", pact.name.chars().take(5).collect::<String>())
            } else { pact.name.clone() };
            p.spawn((Hot(Hit::Panel), Choice::Pact(a), Node { padding: UiRect::all(px(5)), border_radius: round(), ..default() },
                BackgroundColor(if hover == Some(a) { GLASS } else { ink.with_alpha(0.11) })))
                .with_child(bold(t, name, 19.0, if hover == Some(a) { CREAM } else { ink }));
        }
    });
}

fn exclusions<'a>(cfg: &'a Config, pact: &Pact) -> Vec<&'a Pact> {
    cfg.pacts.iter().filter(|x| pact.exclude.contains(&x.id) || x.exclude.contains(&pact.id)).collect()
}

fn status_line(d: &StatusDef) -> String {
    if !d.enabled { return "状态已停用，不会触发".into(); }
    let stack = match d.stack.as_str() { "extend" => "延时".into(), "stack" => format!("最多 {} 层", d.max_stacks), _ => "刷新".to_owned() };
    let mut words = format!("持续 {}  ·  {stack}", time(d.duration));
    if d.power > 0 { words.push_str(&format!("  ·  强度 {}", ratio(d.power))); }
    if matches!(d.id.as_str(), "burn" | "poison" | "bleed" | "shock" | "regen") {
        words.push_str(&format!("  ·  间隔 {}", time(d.period)));
    }
    words
}

fn effect_row(p: &mut ChildSpawnerCommands, t: &Theme, cfg: &Config, e: &Effect) {
    let (tag, tint) = match benefit(cfg, e) { Some(true) => ("收益", MINT), Some(false) => ("代价", RED), None => ("无效", SOFT) };
    p.spawn((Node { width: px(1370), height: px(47), padding: UiRect::horizontal(px(18)), border_radius: round(), ..row(18.0) },
        BackgroundColor(tint.with_alpha(0.075)))).with_children(|p| {
        p.spawn(bold(t, tag, 21.0, tint));
        p.spawn(Node { width: px(325), ..row(10.0) }).with_children(|p| {
            if let Some(def) = status(cfg, e) { super::runes::icon(p, t, def, 27.0); }
            p.spawn(bold(t, label(cfg, e), 22.0, CREAM));
        });
        p.spawn((Node { width: px(236), ..default() }, text(t, timing(e), 20.0, tint)));
        if let Some(def) = status(cfg, e) { p.spawn(text(t, status_line(def), 18.0, SOFT)); }
        if e.kind == "cost" { p.spawn(text(t, "无视护甲和护盾，不致死", 19.0, SOFT)); }
    });
}

fn tab(p: &mut ChildSpawnerCommands, t: &Theme, label: String, page: usize, active: bool) {
    p.spawn((Hot(Hit::Panel), Choice::Pact(Action::Page(page)), Node { height: px(46), padding: UiRect::horizontal(px(18)),
        border_radius: round(), ..row(0.0) }, BackgroundColor(if active { LILAC } else { GLASS })))
        .with_child(bold(t, label, 20.0, if active { INK } else { CREAM }));
}

fn details(p: &mut ChildSpawnerCommands, t: &Theme, game: &Session, b: Book, pending: bool) {
    let cfg = &game.rules.tactics;
    let pact = &cfg.pacts[b.id as usize];
    let (ink, level) = rarity(pact);
    let side = match pact.side.as_str() { "plants" => "植物", "zombies" => "僵尸", _ => "双方可选" };
    let banned = exclusions(cfg, pact);
    let stages = pact.stages.len();
    let pages = banned.len().div_ceil(PER_PAGE);
    let index = b.page.min((stages + pages).saturating_sub(1));
    p.spawn(row(22.0)).with_children(|p| {
        p.spawn(bold(t, &pact.name, 34.0, CREAM));
        let title = if b.slot.is_some() { level.to_string() } else { format!("已签订  ·  {level}") };
        p.spawn(text(t, format!("{title}    {side}    第 {} 夜起", pact.from), 20.0, ink));
    });
    p.spawn(row(14.0)).with_children(|p| {
        for (i, stage) in pact.stages.iter().enumerate() {
            let duration = if stage.duration == 0 { "至战斗结束".into() } else { time(stage.duration) };
            tab(p, t, format!("第 {} 段  ·  {duration}", i + 1), i, index == i);
        }
        if !banned.is_empty() { tab(p, t, format!("互斥  {}", banned.len()), stages, index >= stages); }
    });
    p.spawn(Node { height: px(316), flex_direction: FlexDirection::Column, row_gap: px(6), ..default() }).with_children(|p| {
        if let Some(stage) = pact.stages.get(index) {
            for e in &stage.effects { effect_row(p, t, cfg, e); }
        } else if pages > 0 {
            let page = index - stages;
            p.spawn(row(12.0)).with_children(|p| {
                p.spawn(bold(t, format!("签订后不再出现以下契约    {} / {}", page + 1, pages), 21.0, GOLD));
                if page > 0 { tab(p, t, "上一页".into(), index - 1, false); }
                if page + 1 < pages { tab(p, t, "下一页".into(), index + 1, false); }
            });
            for other in banned.iter().skip(page * PER_PAGE).take(PER_PAGE) {
                p.spawn(text(t, format!("{}    ·    {}", other.name, other.id), 22.0, CREAM));
            }
        }
    });
    // Keep the confirmation row below every offer card, including on a one-card night.
    p.spawn((Node { margin: UiRect::top(px(52)), ..default() },
        text(t, "每夜开战重新执行，依次进入各段。仅影响己方开场单位；周期效果首次在间隔结束时触发。", 20.0, SOFT)));
    p.spawn(row(28.0)).with_children(|p| {
        p.spawn((Hot(Hit::Panel), Choice::Pact(Action::Back), plain_button(60.0))).with_child(bold(t, "返回  Esc", 24.0, CREAM));
        if let Some(i) = b.slot {
            if pending { p.spawn(bold(t, "正在同步…", 24.0, GOLD)); } else {
                let word = if game.game.mode.online { "确认签订" } else { "确认签订  回车" };
                p.spawn((Hot(Hit::Panel), Choice::Pact(Action::Sign(i, b.id)), gold_button(60.0))).with_child(bold(t, word, 25.0, INK));
                p.spawn(text(t, "签订后本局不可撤销", 20.0, GOLD));
            }
        } else if game.phase() == Phase::Fight { p.spawn(text(t, "战斗仍在进行", 21.0, GOLD)); }
    });
}

pub(super) fn draw(c: &mut Commands, t: &Theme, game: &Session, s: &Screen, pending: bool) -> Entity {
    let g = &game.game;
    let me = &g.players[game.me.i()];
    let hover = s.pacts.hover;
    if !modal(s, game) {
        let right = if s.seat.hands.trainer() { TRAINER + 18.0 } else { 18.0 };
        let top = if g.mode.online && g.phase == Phase::Plan { 87 } else { 18 };
        return c.spawn((GlobalZIndex(8), Node { position_type: PositionType::Absolute, right: px(right), top: px(top), ..default() }))
            .with_children(|p| badges_row(p, t, game, hover)).id();
    }
    c.spawn((GlobalZIndex(10), Hot(Hit::Panel), Node { position_type: PositionType::Absolute, width: percent(100), height: percent(100),
        justify_content: JustifyContent::Center, align_items: AlignItems::Center, ..default() },
        BackgroundColor(Color::srgba(0.024, 0.024, 0.066, 0.78)))).with_children(|p| {
        p.spawn((Node { padding: UiRect::axes(px(32), px(26)), flex_direction: FlexDirection::Column, align_items: AlignItems::Center,
            row_gap: px(20), border_radius: BorderRadius::all(px(28)), border: UiRect::all(px(2)), ..default() },
            BackgroundColor(NIGHT), BorderColor::all(LILAC.with_alpha(0.46)))).with_children(|p| {
            if let Some(b) = current(s, game) { details(p, t, game, b, pending); return; }
            p.spawn(bold(t, format!("第 {} 夜    ·    夜幕契约", g.night), 37.0, GOLD));
            p.spawn(text(t, "选择一份契约，每夜开战对己方开场单位生效。点击或按对应数字查看，确认后再选牌。", 21.0, CREAM));
            p.spawn(row(20.0)).with_children(|p| {
                for (i, &id) in me.pact_offers.iter().enumerate() { card(p, t, &game.rules.tactics, i as u8, id, hover); }
            });
            p.spawn(row(24.0)).with_children(|p| {
                if !me.pacts.is_empty() { badges_row(p, t, game, hover); }
                let hint = if pending { "正在同步…" } else if g.mode.online { "联机计时继续，超时自动签订第一份" } else { "Esc  打开菜单" };
                p.spawn(text(t, hint, 20.0, if g.mode.online { GOLD } else { SOFT }));
            });
        });
    }).id()
}

#[cfg(test)]
mod tests {
    use super::*;
    use sim::{Side, game::Mode};

    fn snapshot(game: &Session, s: &Screen) -> (String, Vec<Choice>, usize) {
        let mut world = World::new();
        draw(&mut world.commands(), &Theme::default(), game, s, false);
        world.flush();
        let labels = world.query::<&Text>().iter(&world).map(|t| t.0.clone()).collect::<Vec<_>>().join("|");
        let actions = world.query::<&Choice>().iter(&world).copied().collect();
        let icons = world.query::<&ImageNode>().iter(&world).count();
        (labels, actions, icons)
    }

    #[test]
    fn offers_are_local_details_are_complete_and_badges_read_only() {
        let mut game = Session::new(3, Side::Plants, false, &mut vec![]);
        game.rules.tactics = Config::factory();
        game.game.mode = Mode::ONLINE;
        game.computer = [None, None];
        game.game.night = 2;
        game.game.players[0].pact_offers = vec![2, 1, 0];
        game.game.players[1].pact_offers = vec![3];
        let mut screen = Screen::new(game.me);
        let custom = "自定契约名称可达十六个字完整显示";
        game.rules.tactics.pacts[1].name = custom.into();
        let (labels, actions, icons) = snapshot(&game, &screen);
        assert_eq!(icons, 0);
        assert!(labels.contains("回复 100% 最大生命") && labels.contains("护盾"));
        assert!(labels.contains("10 秒后") && labels.contains("扣除 8% 最大生命"));
        assert!(labels.contains(custom) && !labels.contains(&game.rules.tactics.pacts[3].name));
        assert!(labels.contains("直接伤害 +35%") && labels.contains("每 1 秒"));
        assert_eq!(actions.len(), 3);
        let mut book = Book { id: 1, slot: Some(1), phase: Phase::Plan, night: 2, page: 0 };
        screen.pacts.book = Some(book);
        let (labels, actions, _) = snapshot(&game, &screen);
        assert!(labels.contains("扣除 8% 最大生命") && labels.contains("10 秒"));
        assert!(actions.contains(&Choice::Pact(Action::Sign(1, 1))));
        book.page = 1;
        screen.pacts.book = Some(book);
        assert!(snapshot(&game, &screen).0.contains("回复 100% 最大生命"));
        game.game.command(&game.rules, game.me, Cmd::Pact { index: 1 }, &mut vec![]).unwrap();
        assert!(!modal(&screen, &game));
        let (labels, actions, icons) = snapshot(&game, &screen);
        assert!(labels.contains("自定契约名…") && icons == 0);
        assert_eq!(actions, vec![Choice::Pact(Action::Review(1))]);
        book.slot = None;
        screen.pacts.book = Some(book);
        let (labels, actions, _) = snapshot(&game, &screen);
        assert!(labels.contains(custom));
        assert!(actions.iter().all(|c| !matches!(c, Choice::Pact(Action::Sign(..)))));
    }

    #[test]
    fn hidden_costs_and_disabled_status_are_not_misrepresented() {
        let mut cfg = Config::factory();
        let mut e = Effect { kind: "haste".into(), value: -1, every: 0, status: String::new() };
        assert_eq!(label(&cfg, &e), "攻速 −0.1%");
        assert_eq!(benefit(&cfg, &e), Some(false));
        e = Effect { kind: "status".into(), value: 0, every: 17, status: "shield".into() };
        assert!(timing(&e).contains("17 帧"));
        cfg.statuses.iter_mut().find(|d| d.id == "shield").unwrap().enabled = false;
        assert_eq!(benefit(&cfg, &e), None);
        cfg.pacts[0].exclude.clear();
        assert!(exclusions(&cfg, &cfg.pacts[0]).contains(&&cfg.pacts[1]));
    }
}
