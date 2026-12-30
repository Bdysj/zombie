//! Local constellation rail. Planning reads only this seat’s deployed fighters.
//! No bench, offers, bot knowledge or opposing player records enter its snapshot.
use super::{Choice, Screen, kit::*, runes};
use crate::types::Hit;
use bevy::prelude::*;
use play::Session;
use sim::{Kind, Phase, Side, tactics::{Bond, Config, Mods, StatusDef}};
use std::cmp::Reverse;

const PAGE: usize = 5;
const MINT: Color = Color::srgb(0.48, 0.94, 0.78);
const NIGHT: Color = Color::srgba(0.063, 0.055, 0.145, 0.97);
const GLASS: Color = Color::srgba(0.146, 0.133, 0.265, 0.92);
pub(super) const MARGIN: f32 = 100.0;

#[derive(Default, Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct Focus {
    page: usize,
    hover: Option<usize>,
    pin: Option<usize>,
    tier: Option<(usize, usize)>,
}

impl Focus {
    pub(super) fn point(&mut self, over: Option<Choice>) {
        self.hover = match over {
            Some(Choice::Bond(i) | Choice::Sheet(i) | Choice::Tier(i, _)) => Some(i),
            Some(Choice::Shelf(_)) => self.hover,
            _ => None,
        };
        if self.pin.is_none() && self.hover.is_none() { self.tier = None; }
    }

    pub(super) fn click(&mut self, action: Choice) {
        match action {
            Choice::Bond(i) => {
                self.pin = (self.pin != Some(i)).then_some(i);
                self.tier = None;
            }
            Choice::Tier(i, j) => { self.pin = Some(i); self.tier = Some((i, j)); }
            Choice::Shelf(page) => *self = Self { page, ..default() },
            _ => {}
        }
    }

    pub(super) fn dismiss(&mut self) { *self = Self { page: self.page, ..default() }; }
    pub(super) fn closed(&self) -> bool { self.pin.is_none() && self.hover.is_none() }
}

pub(super) fn on_rail(c: Option<Choice>) -> bool {
    matches!(c, Some(Choice::Bond(_) | Choice::Sheet(_) | Choice::Tier(..) | Choice::Shelf(_)))
}

fn faction(me: Side) -> &'static str { if me == Side::Plants { "plants" } else { "zombies" } }

pub(super) fn visible(s: &Screen, session: &Session) -> bool {
    let hands = &s.seat.hands;
    !s.asking && !hands.menu() && s.report.is_none() && hands.holding().is_none()
        && matches!(session.phase(), Phase::Plan | Phase::Fight)
        && (session.phase() != Phase::Plan || session.game.players[session.me.i()].shown.is_empty())
        && session.rules.tactics.bonds.iter().any(|b| b.enabled && b.side == faction(session.me))
}

/// Keep fallen starters. Neither summons nor guests added during combat count.
pub(super) fn lineup(session: &Session) -> Vec<Kind> {
    let mut list: Vec<_> = if let Some(b) = session.battle() {
        b.units.iter().filter(|u| u.side == session.me && u.who.is_some()).map(|u| u.kind).collect()
    } else {
        session.game.players[session.me.i()].units.iter().map(|u| u.kind).collect()
    };
    list.sort_unstable();
    list.dedup();
    list
}

fn ranked(config: &Config, me: Side, list: &[Kind]) -> Vec<usize> {
    let mut order: Vec<_> = config.bonds.iter().enumerate().filter_map(|(i, b)| {
        if !b.enabled || b.side != faction(me) || b.tiers.is_empty() { return None; }
        let count = b.count(list);
        let need = b.active(list).map_or(0, |t| t.need);
        let missing = b.tiers.iter().map(|t| t.need as usize).find(|&n| n > count).unwrap_or(count) - count;
        Some(((Reverse(need), missing, Reverse(count), i), i))
    }).collect();
    order.sort_unstable();
    order.into_iter().map(|(_, i)| i).collect()
}

fn card(p: &mut ChildSpawnerCommands, t: &Theme, b: &Bond, list: &[Kind], index: usize, open: bool) {
    let count = b.count(list);
    let lit = b.active(list).is_some();
    let ink = if lit { MINT } else if count > 0 { GOLD } else { SOFT };
    let edge = if open { CREAM } else if lit { MINT } else { ink.with_alpha(0.38) };
    let mut cast: Vec<_> = b.members.iter().filter_map(|id| Kind::from_id(id)).collect();
    cast.sort_by_key(|k| !list.contains(k));
    p.spawn((Hot(Hit::Panel), Choice::Bond(index), Node {
        width: px(76), height: px(75), flex_direction: FlexDirection::Column, align_items: AlignItems::Center,
        justify_content: JustifyContent::Center, row_gap: px(5), border: UiRect::all(px(2)),
        border_radius: BorderRadius::all(px(17)), ..default() }, BorderColor::all(edge),
        BackgroundGradient::from(LinearGradient::to_bottom(vec![
            ColorStop::percent(if lit { Color::srgb(0.12, 0.36, 0.35) } else { GLASS }, 0.0),
            ColorStop::percent(NIGHT, 100.0),
        ])), BoxShadow::new(if lit { MINT.with_alpha(0.25) } else { DARK }, px(0), px(3), px(8), px(0)),
    )).with_children(|p| {
        // Three portrait pearls: joining the formation moves a face to the front.
        p.spawn(Node { width: px(68), height: px(43), ..default() }).with_children(|p| {
            for (j, k) in cast.iter().take(3).enumerate().rev() {
                let have = list.contains(k);
                let size = if j == 0 { 37 } else { 29 };
                let (x, y) = match j { 0 => (2, 1), 1 => (37, 0), _ => (29, 15) };
                p.spawn((Node { position_type: PositionType::Absolute, left: px(x), top: px(y), width: px(size), height: px(size),
                    border_radius: BorderRadius::MAX, overflow: Overflow::clip(), border: UiRect::all(px(2)), ..default() },
                    BackgroundColor(DARK), BorderColor::all(if have { ink } else { GLASS })))
                    .with_child((ImageNode::new(t.face(*k)).with_color(if have { Color::WHITE } else { SOFT.with_alpha(0.56) }),
                        Node { width: percent(100), height: percent(100), ..default() }));
            }
        });
        let n = b.tiers.last().map_or(1, |tier| tier.need.max(1));
        p.spawn(row(2.0)).with_children(|p| for j in 1..=n {
            let gate = b.tiers.iter().any(|tier| tier.need == j);
            let on = j as usize <= count;
            p.spawn((Node { width: px(60.0 / n as f32 - 2.0), height: px(if gate { 9 } else { 5 }),
                border_radius: BorderRadius::all(px(3)), ..default() }, BackgroundColor(if on { ink } else { Color::srgb(0.33, 0.3, 0.48) })));
        });
    });
}

fn ratio(x: i32) -> String {
    if x % 10 == 0 { format!("{}%", x / 10) } else { format!("{}.{}%", x / 10, x % 10) }
}

fn effects(m: Mods) -> Vec<String> {
    [("普攻伤害", m.basic), ("技能伤害", m.skill), ("大招伤害", m.ult), ("生命", m.hp), ("护甲", m.armor),
     ("减伤", m.guard), ("攻速", m.haste), ("移速", m.speed), ("治疗", m.healing), ("持续伤害", m.dot)]
        .into_iter().filter(|&(_, x)| x > 0).map(|(name, x)| format!("{name} +{}", ratio(x))).collect()
}

fn describe(def: &StatusDef) -> String {
    let policy = match def.stack.as_str() { "extend" => "延时".to_owned(), "stack" => format!("最多 {} 层", def.max_stacks), _ => "刷新".to_owned() };
    let duration = def.duration as f32 / sim::TPS as f32;
    format!("{duration:.2} 秒  ·  {policy}")
}

fn sheet(p: &mut ChildSpawnerCommands, t: &Theme, config: &Config, list: &[Kind], i: usize, focus: Focus) {
    let b = &config.bonds[i];
    let count = b.count(list);
    let now = b.active(list).map(|t| t.need);
    let selected = focus.tier.filter(|x| x.0 == i).map(|x| x.1)
        .or_else(|| b.tiers.iter().position(|x| Some(x.need) == now)).unwrap_or(0);
    let Some(tier) = b.tiers.get(selected) else { return };
    let name = if now.is_some() { MINT } else { GOLD };
    p.spawn((Hot(Hit::Panel), Choice::Sheet(i), Node {
        position_type: PositionType::Absolute, left: px(84), top: px(0), width: px(506),
        border: UiRect::all(px(2)), padding: UiRect::all(px(16)), flex_direction: FlexDirection::Column,
        row_gap: px(9), border_radius: BorderRadius::all(px(20)), ..default() },
        BorderColor::all(name.with_alpha(0.72)), BackgroundColor(NIGHT),
        BoxShadow::new(DARK, px(0), px(6), px(22), px(3)),
    )).with_children(|p| {
        p.spawn(Node { justify_content: JustifyContent::SpaceBetween, ..row(6.0) }).with_children(|p| {
            p.spawn(bold(t, &b.name, 22.0, CREAM));
            let tier = now.map_or_else(|| "待激活".into(), |v| format!("{v} 人效果已生效"));
            p.spawn(bold(t, tier, 19.0, name));
        });
        p.spawn(text(t, format!("{} / {} 种已上阵    同名只计一次，开战后锁定", count, b.members.len()), 17.0, SOFT));
        for group in b.members.chunks(3) {
            p.spawn(row(4.0)).with_children(|p| for k in group.iter().filter_map(|id| Kind::from_id(id)) {
                let has = list.contains(&k);
                p.spawn((Node { width: px(152), height: px(32), padding: UiRect::horizontal(px(5)),
                    border_radius: BorderRadius::all(px(9)), ..row(6.0) }, BackgroundColor(if has { GLASS } else { DARK }))).with_children(|p| {
                    p.spawn((ImageNode::new(t.face(k)).with_color(if has { Color::WHITE } else { SOFT.with_alpha(0.45) }),
                        Node { width: px(30), height: px(30), ..default() }));
                    p.spawn(text(t, k.zh(), 17.0, if has { MINT } else { SOFT }));
                });
            });
        }
        // Show the actual payout at each reachable headcount, not an editor-style selector.
        let width = 468.;
        let detailed = b.tiers.len() <= 4;
        if detailed {
            for (j, option) in b.tiers.iter().enumerate() {
                let active = now == Some(option.need);
                let mut prizes = effects(option.mods);
                if let Some(proc) = &option.proc
                    && let Some(def) = config.statuses.iter().find(|x| x.id == proc.status && x.enabled) {
                    prizes.push(format!("{} {}", ratio(proc.chance), def.name));
                }
                let caption = if prizes.is_empty() { "无额外效果".to_string() } else {
                    let mut caption = prizes.iter().take(2).cloned().collect::<Vec<_>>().join("，");
                    if prizes.len() > 2 { caption.push_str(&format!(" 等 {} 项", prizes.len())); }
                    caption
                };
                p.spawn((Hot(Hit::Panel), Choice::Tier(i, j), Node { width: px(width), height: px(38),
                    padding: UiRect::horizontal(px(9)), border: UiRect::all(px(1)), border_radius: round(), ..row(9.) },
                    BackgroundColor(if active { MINT.with_alpha(0.15) } else { GLASS }),
                    BorderColor::all(if selected == j { name } else { GLASS }))).with_children(|p| {
                    p.spawn(bold(t, format!("{} 人", option.need), 18., if active { MINT } else { CREAM }));
                    let size = 17.0f32.min(373. / caption.chars().count().max(1) as f32);
                    p.spawn(text(t, caption, size, if active { MINT } else { CREAM }));
                });
            }
        } else {
            // A custom roster can expose up to twelve breakpoints. Keep the entire list reachable.
            p.spawn(row(4.0)).with_children(|p| for (j, option) in b.tiers.iter().enumerate() {
                let active = now == Some(option.need);
                p.spawn((Hot(Hit::Panel), Choice::Tier(i, j), Node { width: px(35), height: px(32),
                    justify_content: JustifyContent::Center, border_radius: round(), border: UiRect::all(px(1)), ..row(0.) },
                    BorderColor::all(if selected == j { CREAM } else { GLASS }), BackgroundColor(if active { MINT } else { GLASS })))
                    .with_child(bold(t, option.need.to_string(), 17., if active { INK } else { CREAM }));
            });
        }
        let target = match tier.target.as_str() { "team" => "全队", "members" => "羁绊成员", id => Kind::from_id(id).map_or("成员", Kind::zh) };
        let state = if now == Some(tier.need) { "已生效".into() } else if count >= tier.need as usize { "已获得更强效果".into() }
            else { format!("还缺 {} 人", tier.need as usize - count) };
        p.spawn(bold(t, format!("{} 人   ·   {target}   ·   {state}", tier.need), 19.0, name));
        if !detailed || effects(tier.mods).len() + usize::from(tier.proc.is_some()) > 2 {
            for line in effects(tier.mods).chunks(3) { p.spawn(text(t, line.join("   "), 16.0, CREAM)); }
        }
        if let Some(proc) = &tier.proc && let Some(def) = config.statuses.iter().find(|x| x.id == proc.status) {
            let event = match proc.event.as_str() { "basic" => "普攻", "skill" => "技能", "ult" => "大招", _ => "命中" };
            let who = if def.positive() { "自身" } else { "目标" };
            let chance = if def.enabled { ratio(proc.chance) } else { "已停用".into() };
            p.spawn(row(7.0)).with_children(|p| {
                runes::icon(p, t, def, 25.0);
                p.spawn(bold(t, &def.name, 18.0, CREAM));
                p.spawn(text(t, format!("{event}  {chance}  ·  {who}"), 16.0, SOFT));
            });
            p.spawn(text(t, format!("{}  ·  冷却 {:.2} 秒", describe(def), proc.cooldown as f32 / sim::TPS as f32), 16.0, SOFT));
            if def.power > 0 {
                let power = ratio(def.power);
                let interval = def.period as f32 / sim::TPS as f32;
                let detail = match def.id.as_str() {
                    "burn" | "poison" | "bleed" => format!("每 {interval:.2} 秒，造成攻击力 {power} 的伤害"),
                    "regen" => format!("每 {interval:.2} 秒，恢复攻击力 {power} 的生命"),
                    "shock" => format!("受击时追加攻击力 {power} 的伤害，间隔 {interval:.2} 秒"),
                    "shield" => format!("护盾值为攻击力的 {power}"),
                    _ => format!("状态强度 {power}"),
                };
                p.spawn(text(t, detail, 16.0, SOFT));
            }
        }
        p.spawn(text(t, "同一羁绊只取已达成的最强效果。点人数查看详情。", 16.0, SOFT));
    });
}

pub(super) fn draw(c: &mut Commands, t: &Theme, config: &Config, me: Side, list: &[Kind], focus: Focus) -> Entity {
    let order = ranked(config, me, list);
    let pages = order.len().div_ceil(PAGE).max(1);
    let page = focus.page.min(pages - 1);
    let open = focus.hover.or(focus.pin);
    c.spawn((GlobalZIndex(6), Hot(Hit::Panel), Choice::Shelf(page), Node {
        position_type: PositionType::Absolute, left: px(8), top: px(116), width: px(84),
        flex_direction: FlexDirection::Column, align_items: AlignItems::Center, row_gap: px(8),
        padding: UiRect::vertical(px(9)), border_radius: BorderRadius::all(px(22)), ..default() },
        BackgroundColor(DARK))).with_children(|p| {
        p.spawn((bold(t, "羁绊", 18.0, CREAM), shade()));
        for &i in order.iter().skip(page * PAGE).take(PAGE) {
            card(p, t, &config.bonds[i], list, i, open == Some(i));
        }
        if pages > 1 {
            p.spawn(row(5.0)).with_children(|p| for (to, text) in [((page + pages - 1) % pages, "‹"), ((page + 1) % pages, "›")] {
                p.spawn((Choice::Shelf(to), Hot(Hit::Panel), Node { width: px(33), height: px(33),
                    border_radius: BorderRadius::MAX, justify_content: JustifyContent::Center, ..row(0.0) }, BackgroundColor(GLASS)))
                    .with_child(bold(t, text, 24.0, CREAM));
            });
        }
        if let Some(i) = open.filter(|i| order.contains(i)) { sheet(p, t, config, list, i, focus); }
    }).id()
}

#[cfg(test)]
mod tests {
    use super::*;
    use sim::game::{Fighter, Mode};

    fn setup() -> Session {
        let mut session = Session::new(71, Side::Plants, false, &mut vec![]);
        session.rules.tactics = Config::factory();
        session.game.mode = Mode::ONLINE;
        session.game.players[0].shown.clear();
        session
    }

    fn fighter(kind: Kind) -> Fighter {
        Fighter { kind, star: 1, id: 0, cell: sim::Cell::new(1, 1), fresh: true, spent: 1,
            bud: false, fifth: false, torn: 0, owed: false }
    }

    #[test]
    fn private_roster_excludes_hand_bench_duplicates_and_opponent() {
        let mut session = setup();
        let screen = Screen::new(session.me);
        assert!(visible(&screen, &session));
        session.game.players[0].units = vec![fighter(Kind::Pea); 3];
        session.game.players[0].bench.push(fighter(Kind::Nut));
        session.game.players[1].units.push(fighter(Kind::Normal));
        assert_eq!(lineup(&session), [Kind::Pea]);
        let order = ranked(&session.rules.tactics, session.me, &lineup(&session));
        assert!(order.iter().all(|&i| session.rules.tactics.bonds[i].side == "plants"));
        session.game.players[0].shown.push(Kind::Nut);
        assert!(!visible(&screen, &session));
    }

    #[test]
    fn portraits_only_until_inspected_then_tiers_can_be_pinned() {
        let session = setup();
        let config = &session.rules.tactics;
        let i = ranked(config, session.me, &[])[0];
        let b = &config.bonds[i];
        let list: Vec<_> = b.members.iter().filter_map(|k| Kind::from_id(k)).collect();
        let first = ranked(config, session.me, &list)[0];
        assert!(config.bonds[first].active(&list).is_some());
        let mut focus = Focus::default();
        let render = |f| {
            let mut world = World::new();
            draw(&mut world.commands(), &Theme::default(), config, session.me, &list, f);
            world.flush();
            assert!(world.query::<&ImageNode>().iter(&world).count() > 0);
            world.query::<&Text>().iter(&world).map(|label| label.0.clone()).collect::<Vec<_>>()
        };
        let idle = render(focus);
        assert!(!idle.contains(&b.name) && idle.iter().all(|t| !t.chars().any(|x| x.is_ascii_digit())));
        focus.point(Some(Choice::Bond(i)));
        let entries = render(focus);
        assert!(entries.contains(&b.name));
        assert!(entries.iter().all(|x| !x.contains('档')));
        for tier in &b.tiers {
            assert!(entries.contains(&format!("{} 人", tier.need)));
            assert!(effects(tier.mods).iter().any(|prize| entries.iter().any(|row| row.contains(prize))));
        }
        focus.click(Choice::Tier(i, 0));
        focus.point(None);
        assert!(render(focus).contains(&b.name));
        focus.dismiss();
        assert_eq!(render(focus), idle);
    }
}
