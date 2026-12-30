//! What answers the eye: the number of every blow, what a new star brought, and whom the light calls.
use super::{Floats, Screen, kit::*};
use bevy::{prelude::*, text::FontSize, ui::{UiTransform, Val2}};
use play::{Happened, Session, field::Body};
use sim::{Event, MatchEvent, battle::Cause, fx::HP, game::Phase as Stage};
use stage::{pointer::GameEye, rig::to_screen};
use std::collections::BTreeMap;

/// A star gained: who, from which to which, when.
#[derive(Clone, Copy, Debug)]
pub struct Raise { pub id: u32, pub from: u8, pub to: u8, pub at: f32 }
pub const RAISE_TIME: f32 = 0.9;

/// Somebody of mine turns to the one the light points at: from whom, to whom, who stands in the way, since when.
#[derive(Clone, Copy, Debug)]
pub struct Call { pub from: u16, pub to: u16, pub blocked: Option<u16>, pub at: f32 }
pub const CALL_TIME: f32 = 0.4;
pub const SHIELD_TIME: f32 = 0.9;

// Damage numbers as ART section 8 has them.
const LIFE: f32 = 0.6;
const MERGE: f32 = 0.25;
const MOST: usize = 24;
const PER_TARGET: usize = 2;
/// By the star of the one who strikes, so that a raised star can be read off every blow.
const SIZE: [f32; 5] = [24.0, 28.0, 33.0, 40.0, 50.0];

#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct Blow { amount: i32, armor: i32, star: u8, back: bool, heal: bool, skill: bool, ult: bool, /** Struck somebody burnt through by the light of this side. */ hot: Option<sim::Side> }
impl Blow {
    fn join(&mut self, b: Blow) {
        self.amount += b.amount;
        self.armor += b.armor;
        self.star = self.star.max(b.star);
        self.back |= b.back;
        self.skill |= b.skill;
        self.ult |= b.ult;
        self.hot = self.hot.or(b.hot);
    }
    fn size(&self, on_me: bool) -> f32 {
        let v = if self.ult { 60.0 } else { SIZE[(self.star.max(1) as usize - 1).min(4)] * if self.skill { 1.3 } else { 1.0 } };
        (if self.heal { v * 1.25 } else if self.hot.is_some() { v * 1.35 } else if on_me { v * 0.8 } else { v }).round()
    }
    fn color(&self, on_me: bool) -> Color {
        if self.heal { Color::srgb_u8(0x8E, 0xF0, 0xA0) }
        else if let Some(by) = self.hot { if on_me { super::burn::heat(by, by.foe(), 0.8).into() } else { Color::WHITE } }
        else if on_me { Color::srgb_u8(0xFF, 0x8E, 0x8E) }
        else if self.armor * 2 > self.amount { Color::srgb_u8(0xC8, 0xC8, 0xD0) }
        else if self.back { Color::srgb_u8(0xFF, 0xC9, 0x4A) }
        else { Color::srgb_u8(0xFF, 0xF4, 0xD6) }
    }
    /// Behind it: dark, or the glow of the heat.
    fn edge(&self) -> Color {
        if self.hot.is_some() && !self.heal { Color::srgba(0.95, 0.3, 0.02, 0.95) } else { Color::srgba(0.03, 0.02, 0.08, 0.95) }
    }
    fn text(&self) -> String {
        let v = ((self.amount + HP / 2) / HP).max(1);
        if self.heal { format!("+{v}") } else { v.to_string() }
    }
    /// What may be dropped first when there is too much.
    fn weight(&self) -> (bool, i32) {
        (self.ult || self.skill, self.amount)
    }
}

#[derive(Component)]
pub struct Number {
    to: u16, on_me: bool, blow: Blow, born: f32, at: Vec3, lean: f32,
    /// Last free lane, relative to the moving camera. Prefer it while it still fits.
    offset: Option<Vec2>,
}

fn show_blow(hit: Blow, max_hp: i32, quiet: bool) -> bool {
    // Keep status ticks from turning into a curtain of one-point hits.
    let threshold = if quiet { 5 } else { 1 };
    hit.weight().0 || hit.hot.is_some() || i64::from(hit.amount) * 100 >= i64::from(max_hp) * threshold
}

fn combine(news: &mut BTreeMap<(u16, bool), Blow>, to: u16, blow: Blow) {
    news.entry((to, blow.heal)).and_modify(|x| x.join(blow)).or_insert(blow);
}

// Start simultaneous impacts in four short waves. An ultimate always answers immediately.
fn stagger(blow: Blow, local_rank: usize) -> f32 {
    if blow.ult { 0.0 } else { (local_rank % 4) as f32 * 0.038 }
}

fn number_slot(area: Rect, origin: Vec2, size: Vec2, old: Option<Vec2>, taken: &[Rect]) -> Rect {
    if let Some(offset) = old {
        let rect = Rect::from_center_size(origin + offset, size);
        if rect.min.cmpge(area.min).all() && rect.max.cmple(area.max).all()
            && taken.iter().all(|r| r.intersect(rect.inflate(0.5)).is_empty()) { return rect; }
    }
    super::hud::free_box(area, origin, size, taken)
}

#[allow(clippy::too_many_arguments, clippy::type_complexity)]
pub fn numbers(mut commands: Commands, s: Res<Screen>, session: Res<Session>, t: Res<Theme>, scale: Res<UiScale>, eye: Query<(&Camera, &Transform), With<GameEye>>, bodies: Query<&Body>, mut inbox: MessageReader<Happened>, mut turn: Local<bool>, mut burnt: Local<Vec<bool>>,
    heads: Query<(&Node, &ComputedNode), (With<super::hud::OverUnit>, Without<Number>)>,
    mut all: Query<(Entity, &mut Number, &mut Node, &mut UiTransform, &mut Text, &mut TextFont, &mut TextColor, &mut TextShadow)>) {
    let star = |n: u16| session.game.battle.as_ref().and_then(|b| b.units.get(n as usize)).map_or(1, |u| u.star);
    let mut news: BTreeMap<(u16, bool), Blow> = BTreeMap::new();
    // Whoever falls loses his heat at once, but the blow that felled him still had it: so the last frame counts as well.
    let now: Vec<bool> = session.battle().map_or(vec![], |b| b.units.iter().map(|u| u.marked && u.exposed >= session.rules.expose_steps).collect());
    let was = std::mem::replace(&mut *burnt, now);
    let hot = |n: u16| [&was, &*burnt].iter().any(|x| x.get(n as usize) == Some(&true)).then(|| session.battle().and_then(|b| b.units.get(n as usize)).map(|u| u.side.foe())).flatten();
    for Happened(e) in inbox.read() {
        let (to, b) = match *e {
            MatchEvent::Fight(Event::Hit { by, to, lost, armor, back, cause, .. }) => (to, Blow { amount: lost + armor, armor, star: star(by), back, heal: false, skill: cause == Cause::Skill, ult: cause == Cause::Ult, hot: hot(to) }),
            MatchEvent::Fight(Event::Heal { by, to, amount }) => (to, Blow { amount, star: star(by), heal: true, ..default() }),
            _ => continue,
        };
        combine(&mut news, to, b);
    }
    let Ok((cam, at)) = eye.single() else { return };
    let at = GlobalTransform::from(*at);
    let on = matches!(session.game.phase, Stage::Fight | Stage::Settle) && s.numbers != Floats::Off;
    let quiet = s.numbers == Floats::Quiet;
    let mut live: Vec<(Entity, u16, (bool, i32), f32)> = vec![];
    let viewport = cam.logical_viewport_size().unwrap_or(Vec2::new(1920.0, 1080.0)) / scale.0;
    let mut area = super::hud::fight_area(viewport, s.seat.hands.trainer());
    if super::bonds::visible(&s, &session) { area.min.x = super::bonds::MARGIN.min(area.max.x * 0.2); }
    // HUD ran first. Its roots are bottom-centred; number roots are centred.
    let mut taken: Vec<Rect> = heads.iter().filter_map(|(node, measured)| {
        let (Val::Px(x), Val::Px(y)) = (node.left, node.top) else { return None };
        let size = measured.size() * measured.inverse_scale_factor();
        (x >= 0.0 && size.min_element() > 0.0).then(|| Rect::from_center_size(Vec2::new(x, y - 0.5 * size.y), size))
    }).collect();
    let dense = news.len() >= 6 || all.iter().take(10).count() >= 10 || taken.len() >= 12;
    let merge_time = if quiet { 0.43 } else if dense { 0.38 } else { MERGE };
    let mut order: Vec<_> = all.iter().map(|(e, n, ..)| (n.born, e)).collect();
    order.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
    for (_, e) in order {
        let Ok((_, mut n, mut node, mut tr, mut text, mut font, mut color, mut shadow)) = all.get_mut(e) else { continue };
        let age = s.time - n.born;
        if age > LIFE || !on {
            commands.entity(e).despawn();
            continue;
        }
        // A pending wave also accepts follow-up hits. Opposite signs never cancel.
        if age < merge_time && let Some(more) = news.remove(&(n.to, n.blow.heal)) {
            n.blow.join(more);
            text.0 = n.blow.text();
            font.font_size = FontSize::Px(n.blow.size(n.on_me));
            if more.ult && age < 0.0 { n.born = s.time; }
        }
        live.push((e, n.to, n.blow.weight(), n.lean));
        let age = s.time - n.born;
        if age < 0.0 { continue; }
        let Some(p) = to_screen(cam, &at, n.at) else { node.left = px(-1000); continue };
        let rise = 28.0 * (1.0 - (1.0 - age / LIFE).powi(2));
        let origin = p / scale.0 + Vec2::new(n.lean, -rise);
        let pop = if age < 0.08 { age / 0.08 * 0.25 } else { 0.25 * (1.0 - (age - 0.08) / 0.12).max(0.0) };
        let size = n.blow.size(n.on_me);
        let ceiling = if n.blow.ult || n.blow.hot.is_some() { 52.0 } else { 36.0 };
        let fit = if quiet && !n.blow.weight().0 { (26.0 / size).min(1.0) } else if dense { (ceiling / size).min(1.0) } else { 1.0 };
        tr.scale = Vec2::splat(fit * (1.0 + pop));
        // Reserve the full pop, not just the smaller text before it swells.
        let dims = Vec2::new(0.64 * text.0.len() as f32, 1.02) * size * fit * 1.25;
        let rect = number_slot(area, origin, dims, n.offset, &taken);
        taken.push(rect);
        n.offset = Some(rect.center() - origin);
        (node.left, node.top) = (px(rect.center().x), px(rect.center().y));
        let seen = ((LIFE - age) / 0.18).clamp(0.0, 1.0);
        color.0 = n.blow.color(n.on_me).with_alpha(seen);
        shadow.color = n.blow.edge().with_alpha(0.95 * seen);
    }
    let Some(b) = session.game.battle.as_ref().filter(|_| on) else { return };
    // Preserve high-priority hits even when they dealt less than 1% damage.
    let mut news: Vec<_> = news.into_iter().filter(|((to, _), x)| b.units.get(*to as usize)
        .is_some_and(|u| show_blow(*x, u.max_hp, quiet))).collect();
    news.sort_by_key(|n| std::cmp::Reverse(n.1.weight()));
    let mut starts: Vec<Vec2> = Vec::with_capacity(news.len());
    for ((to, _), blow) in news {
        // Room is made by dropping the smallest one, on this target first; skills and ultimates are never dropped.
        let here = live.iter().filter(|x| x.1 == to).count() >= if quiet { 1 } else { PER_TARGET };
        if here || live.len() >= if quiet { 10 } else { MOST } {
            let small = (0..live.len()).filter(|i| !here || live[*i].1 == to).min_by_key(|i| live[*i].2);
            match small {
                Some(i) if live[i].2 < blow.weight() && !live[i].2.0 => { commands.entity(live.swap_remove(i).0).try_despawn(); }
                _ if blow.weight().0 => {}
                _ => continue,
            }
        }
        let u = &b.units[to as usize];
        let head = bodies.iter().find(|x| x.unit == Some(to as usize)).map(|x| x.head).unwrap_or_else(|| { let g = session.unit_at(to as usize); Vec3::new(g.x, 1.2, g.y) });
        // The other side of the one that is still there.
        *turn = live.iter().rev().find(|x| x.1 == to).map_or(!*turn, |x| x.3 < 0.0);
        let on_me = u.side == session.me;
        // Beside the bar, never over it.
        let point = to_screen(cam, &at, head).unwrap_or_default() / scale.0;
        let rank = starts.iter().filter(|q| point.distance_squared(**q) < 148.0 * 148.0).count();
        starts.push(point);
        let n = Number {
            to, on_me, blow, born: s.time + stagger(blow, rank), at: head - Vec3::Y * 0.45,
            lean: (blow.size(on_me) * 0.6).max(16.0) * if *turn { 1.0 } else { -1.0 }, offset: None,
        };
        let e = commands.spawn((bold(&t, blow.text(), blow.size(on_me), blow.color(on_me)), TextShadow { offset: Vec2::splat(2.0), color: blow.edge() }, Node { position_type: PositionType::Absolute, left: px(-400), ..default() }, UiTransform::from_translation(Val2::percent(-50.0, -50.0)), GlobalZIndex(1), n)).id();
        live.push((e, to, blow.weight(), if *turn { 1.0 } else { -1.0 }));
    }
}

#[cfg(test)]
mod crowd_tests {
    use super::*;

    #[test]
    fn quiet_default_keeps_critical_feedback_and_old_preferences() {
        let chip = Blow { amount: 2 * HP, star: 1, ..default() };
        assert!(!show_blow(chip, 100 * HP, true));
        assert!(show_blow(chip, 100 * HP, false));
        assert!(show_blow(Blow { skill: true, ..chip }, 100 * HP, true));
        assert_eq!(Floats::read(None), Floats::Quiet);
        for mode in [Floats::Quiet, Floats::All, Floats::Off] {
            assert_eq!(Floats::read(Some(&(mode.save() as u8))), mode);
        }
    }

    #[test]
    fn crowd_queries_allow_battle_bars_and_numbers_in_the_same_world() {
        // Detect conflicting ECS borrows without starting any rendering plugin.
        let mut world = World::new();
        let mut place = IntoSystem::into_system(super::super::hud::place);
        let mut floats = IntoSystem::into_system(numbers);
        let _ = place.initialize(&mut world);
        let _ = floats.initialize(&mut world);
    }

    #[test]
    fn merges_by_target_and_sign_without_losing_special_hits() {
        let mut news = BTreeMap::new();
        for i in 0..20 {
            combine(&mut news, i, Blow { amount: HP * 2, armor: HP, star: 1, ..default() });
            combine(&mut news, i, Blow { amount: HP, star: 4, skill: true, back: true, ..default() });
            combine(&mut news, i, Blow { amount: HP, star: 1, heal: true, ..default() });
        }
        assert_eq!(news.len(), 40);
        let hit = news[&(9, false)];
        assert_eq!((hit.amount, hit.armor, hit.star), (HP * 3, HP, 4));
        assert!(hit.skill && hit.back);
        assert_eq!(news[&(9, true)].text(), "+1");
        assert!(stagger(hit, 1) > stagger(hit, 0));
        assert!(stagger(hit, 3) < 0.12);
        assert_eq!(stagger(Blow { ult: true, ..hit }, 3), 0.0);
    }

    #[test]
    fn numbers_keep_out_of_bars_and_stay_inside_the_view() {
        let area = Rect::new(8.0, 66.0, 1200.0, 644.0);
        let focus = Vec2::new(1156.0, 84.0);
        let mut taken = vec![Rect::from_center_size(focus, Vec2::new(80.0, 34.0))];
        for _ in 0..20 {
            let size = Vec2::new(56.0, 34.0);
            let slot = number_slot(area, focus, size, None, &taken);
            assert!(slot.min.cmpge(area.min).all() && slot.max.cmple(area.max).all());
            assert!(taken.iter().all(|r| r.intersect(slot).is_empty()));
            assert_eq!(number_slot(area, focus, size, Some(slot.center() - focus), &taken), slot);
            taken.push(slot);
        }
    }
}
