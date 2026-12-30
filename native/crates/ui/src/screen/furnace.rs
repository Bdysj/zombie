//! The furnace beside the hand: it takes somebody back and gives light for him. There only while one of mine is in the
//! hand. Whoever is given to it turns into specks that fly to the number of the light, which grows as they land.
use super::{Screen, kit::*};
use crate::types::{Hit, Reason};
use bevy::{prelude::*, ui::{UiGlobalTransform, UiTransform}};
use std::f32::consts::{PI, TAU};

/// Somebody sold: where he was let go in the measure of the interface, what he gives, his colour, since when.
#[derive(Clone, Copy, Debug)]
pub struct Sale { pub from: Vec2, pub worth: i32, pub tint: Color, pub at: f32 }
/// The first specks land after this; all have landed `LANDING` later.
const FLIGHT: f32 = 0.55;
const LANDING: f32 = 0.35;
pub const SALE_TIME: f32 = FLIGHT + LANDING + 0.25;
const SPECKS: usize = 44;

impl Sale {
    fn landed(&self, now: f32) -> f32 { ((now - self.at - FLIGHT) / LANDING).clamp(0.0, 1.0) }
    /// Light that is still in the air.
    pub fn coming(&self, now: f32) -> i32 { self.worth - (self.worth as f32 * self.landed(now)) as i32 }
    /// How much the number swells right now.
    pub fn swell(&self, now: f32) -> f32 { if self.worth > 0 { (((now - self.at - FLIGHT) / (LANDING + 0.2)).clamp(0.0, 1.0) * PI).sin() } else { 0.0 } }
}

/// The round opening; its rim fills for somebody dear.
#[derive(Component)]
pub struct Rim(bool);
/// A spark that rises out of the opening.
#[derive(Component)]
pub struct Ember(f32, f32);
#[derive(Component)]
pub struct Speck(Sale, usize);

/// `x` from the middle of the screen, as high as the cards.
pub fn mouth(c: &mut Commands, t: &Theme, worth: i32, dear: bool, x: f32, high: f32) -> Entity {
    let z = (high * 0.64).floor();
    c.spawn((Hot(Hit::Furnace), Node { position_type: PositionType::Absolute, left: percent(50), margin: UiRect::left(px(x)), bottom: px(EDGE), width: px(z + 26.0), height: px(high), flex_direction: FlexDirection::Column, align_items: AlignItems::Center, justify_content: JustifyContent::End, ..default() }, GlobalZIndex(2))).with_children(|p| {
        let hot = |a: f32| vec![ColorStop::percent(Color::srgba(1.0, 0.97, 0.8, a), 0.0), ColorStop::percent(Color::srgba(1.0, 0.72, 0.25, a), 38.0), ColorStop::percent(Color::srgba(0.62, 0.2, 0.06, a), 78.0), ColorStop::percent(Color::srgba(0.12, 0.05, 0.1, 1.0), 100.0)];
        p.spawn((Rim(dear), UiTransform::default(), Node { width: px(z), height: px(z), flex_shrink: 0.0, margin: UiRect::bottom(px(-10)), border: UiRect::all(px(9)), border_radius: BorderRadius::MAX, ..default() },
            BackgroundGradient::from(RadialGradient::new(UiPosition::CENTER, RadialGradientShape::ClosestSide, hot(1.0))), BorderGradient::from(rim(1.0, dear)), BoxShadow::new(GOLD.with_alpha(0.5), px(0), px(0), px(2), px(18)))).with_children(|p| {
            for i in 0..7 { p.spawn((Ember(i as f32 * 0.618, z), Node { position_type: PositionType::Absolute, width: px(5), height: px(5), border_radius: BorderRadius::MAX, ..default() }, BackgroundColor(GOLD))); }
        });
        p.spawn((Node { padding: UiRect::axes(px(12), px(1)), column_gap: px(3), align_items: AlignItems::Center, border_radius: round(), ..default() }, BackgroundColor(Color::srgb(0.17, 0.13, 0.27)), BoxShadow::new(Color::srgba(0.0, 0.0, 0.0, 0.5), px(0), px(4), px(0), px(8)))).with_children(|p| {
            p.spawn(bold(t, "出售", 18.0, CREAM));
            p.spawn(icon(t, "light", 22.0, if worth > 0 { GOLD } else { SOFT }));
            p.spawn(bold(t, format!("+{worth}"), 26.0, if worth > 0 { GOLD } else { SOFT }));
        });
    }).id()
}

/// The rim, lit clockwise from the top as far as `k`. Whoever is not dear needs no wait: his rim is whole.
fn rim(k: f32, dear: bool) -> ConicGradient {
    let (lit, dark) = (if dear { CREAM } else { Color::srgb(0.78, 0.47, 0.2) }, Color::srgb(0.2, 0.15, 0.3));
    let cut = k.clamp(0.0, 1.0) * TAU;
    ConicGradient::new(UiPosition::CENTER, [(lit, 0.0), (lit, cut), (dark, cut), (dark, TAU)].map(|(c, a)| AngularColorStop::new(c, a)).to_vec())
}

pub fn specks(c: &mut Commands, s: Sale) -> Entity {
    c.spawn((Node { position_type: PositionType::Absolute, left: px(0), top: px(0), ..default() }, GlobalZIndex(8))).with_children(|p| {
        for i in 0..SPECKS {
            let z = 9.0 + (i * 7 % 5) as f32 * 2.5;
            let tint = if i % 3 == 0 { s.tint } else { GOLD };
            p.spawn((Speck(s, i), Node { position_type: PositionType::Absolute, left: px(-400), width: px(z), height: px(z), border_radius: BorderRadius::MAX, ..default() }, BackgroundColor(tint), BoxShadow::new(tint.with_alpha(0.7), px(0), px(0), px(1), px(9))));
        }
    }).id()
}

#[allow(clippy::type_complexity)]
pub fn burn(s: Res<Screen>, light: Query<(&super::hud::Trembles, &ComputedNode, &UiGlobalTransform)>, mut rims: Query<(&Rim, &mut UiTransform, &mut BorderGradient)>, mut embers: Query<(&Ember, &mut Node, &mut BackgroundColor), Without<Speck>>, mut specks: Query<(&Speck, &mut Node, &mut BackgroundColor, &mut BoxShadow), Without<Ember>>) {
    let near = s.over == Hit::Furnace;
    for (r, mut t, mut g) in &mut rims {
        // It opens for the one who comes near.
        let z = if near { 1.1 + 0.03 * (s.time * 14.0).sin() } else { 1.0 + 0.03 * (s.time * 4.0).sin() };
        *t = UiTransform { scale: Vec2::splat(z), ..default() };
        if r.0 { *g = BorderGradient::from(rim(s.seat.hands.melting(), true)); }
    }
    for (e, mut n, mut c) in &mut embers {
        let f = (s.time * if near { 1.3 } else { 0.6 } + e.0).fract();
        let mid = e.1 / 2.0 - 11.0;
        (n.left, n.top) = (px(mid + ((e.0 * 5.3).fract() - 0.5) * e.1 * 0.5 + (f * 6.0 + e.0 * 9.0).sin() * 5.0), px(mid - e.1 * 0.62 * f));
        c.0.set_alpha((1.0 - f) * (f * 6.0).min(1.0));
    }
    let to = light.iter().find(|x| x.0.0 == Reason::Light).map(|x| x.2.transform_point2(Vec2::ZERO) * x.1.inverse_scale_factor());
    for (x, mut n, mut c, mut glow) in &mut specks {
        let (sale, i) = (&x.0, x.1 as f32);
        let r = |k: f32| (i * k + 0.37).fract();
        let age = s.time - sale.at;
        // First they are still in his shape, as they come apart; then one after the other they are drawn away.
        let apart = (age / 0.3).clamp(0.0, 1.0);
        let body = Vec2::new((r(0.618) - 0.5) * 96.0, (r(0.414) - 0.72) * 140.0);
        let start = sale.from + body * (0.75 + 0.55 * apart) - Vec2::Y * 24.0 * apart;
        let (p, a) = match to.filter(|_| sale.worth > 0) {
            Some(to) => {
                let k = ((age - 0.18 - LANDING * i / SPECKS as f32) / (FLIGHT - 0.18)).clamp(0.0, 1.0);
                let e = k * k * (3.0 - 2.0 * k);
                (start.lerp(to, e) - Vec2::Y * (120.0 + 90.0 * r(0.77)) * 4.0 * e * (1.0 - e) * 0.6, if k >= 1.0 { 0.0 } else { 1.0 })
            }
            // Worth nothing: they only go out.
            None => (start - Vec2::Y * 60.0 * age, (1.0 - age / 0.7).clamp(0.0, 1.0) * 0.8),
        };
        (n.left, n.top) = (px(p.x - 5.0), px(p.y - 5.0));
        c.0.set_alpha(a);
        for g in &mut glow.0 { g.color.set_alpha(0.7 * a); }
    }
}
