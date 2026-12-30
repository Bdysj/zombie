//! Brief, non-interactive HUD signals. Their lifetime never changes a simulation clock.
use super::{Screen, kit::*};
use bevy::{prelude::*, ui::{UiTransform, Val2}};
use sim::Side;

#[derive(Default)]
pub(super) struct Signatures {
    previous: Option<(Side, u8, usize)>,
    seal: Option<(u8, f32)>,
}

impl Signatures {
    // React to the simulation echo, never just to pressing a button or opening an old save.
    pub fn update(&mut self, side: Side, night: u8, signed: &[u8], now: f32) -> Option<(u8, f32)> {
        let last = self.previous.replace((side, night, signed.len()));
        if let Some((me, n, count)) = last && me == side && night == n {
            if signed.len() > count { self.seal = signed.last().map(|id| (*id, now)); }
        } else { self.seal = None; }
        self.seal.filter(|&(id, at)| signed.last() == Some(&id) && (0.0..1.65).contains(&(now - at)))
    }
}

#[derive(Component)]
pub(super) enum Pulse {
    Seal(f32),
    Rays(f32, Vec2),
    Urgent(f32),
}

pub(super) fn signed(c: &mut Commands, t: &Theme, name: &str, at: f32) -> Entity {
    c.spawn((GlobalZIndex(13), Node { position_type: PositionType::Absolute, top: px(113), left: percent(50),
        margin: UiRect::left(px(-338)), width: px(676), height: px(85), justify_content: JustifyContent::Center,
        align_items: AlignItems::Center, ..default() })).with_children(|p| {
        for i in 0..20 {
            let a = std::f32::consts::TAU * (i as f32 / 20.0);
            let direction = Vec2::new(a.cos() * 350., a.sin() * 72.);
            let size = if i % 2 == 0 { 8 } else { 5 };
            p.spawn((Pulse::Rays(at, direction), UiTransform::default(), BackgroundColor(GOLD),
                Node { position_type: PositionType::Absolute, width: px(size), height: px(size), border_radius: BorderRadius::MAX, ..default() },
                BoxShadow::new(GOLD.with_alpha(0.65), px(0), px(0), px(2), px(10))));
        }
        p.spawn((Pulse::Seal(at), UiTransform::default(), BackgroundColor(DARK), BorderColor::all(GOLD),
            BoxShadow::new(GOLD.with_alpha(0.35), px(0), px(0), px(6), px(30)),
            Node { padding: UiRect::axes(px(27), px(13)), border: UiRect::all(px(2)), border_radius: round(), ..row(18.) }))
            .with_children(|p| {
                p.spawn(bold(t, "契约已签订", 24., GOLD));
                p.spawn(bold(t, name, if name.chars().count() > 12 { 25. } else { 32. }, CREAM));
            });
    }).id()
}

pub(super) fn countdown(c: &mut Commands, t: &Theme, secs: i32, at: f32) -> Entity {
    c.spawn((GlobalZIndex(19), Pulse::Urgent(at), UiTransform::default(),
        Node { position_type: PositionType::Absolute, top: px(14), left: percent(50), margin: UiRect::left(px(-152)),
            width: px(304), height: px(75), justify_content: JustifyContent::Center, border_radius: round(),
            border: UiRect::all(px(3)), ..row(14.) },
        BackgroundColor(Color::srgb(0.63, 0.075, 0.115)), BorderColor::all(CREAM),
        BoxShadow::new(RED.with_alpha(0.55), px(0), px(0), px(7), px(33))))
        .with_children(|p| {
            p.spawn(bold(t, "即将开战", 27., CREAM));
            p.spawn(bold(t, secs.to_string(), 51., GOLD));
            p.spawn(text(t, "秒", 23., CREAM));
        }).id()
}

pub(super) fn animate(s: Res<Screen>, mut nodes: Query<(&Pulse, &mut UiTransform)>) {
    for (kind, mut transform) in &mut nodes {
        let scale = match *kind {
            Pulse::Seal(at) => {
                let age = s.time - at;
                let press = (1.0 - age / 0.22).clamp(0., 1.);
                (1.0 + 0.35 * press * press) * ((1.65 - age) / 0.19).clamp(0., 1.)
            }
            Pulse::Rays(at, dir) => {
                let f = ((s.time - at) / 0.86).clamp(0., 1.);
                let offset = dir * (1.22 - 0.86 * (1. - f).powi(3));
                transform.translation = Val2::px(offset.x, offset.y);
                1.7 * (1. - f)
            }
            Pulse::Urgent(at) => 1. + 0.22 * (1. - (s.time - at) / 0.42).clamp(0., 1.).powi(2),
        };
        transform.scale = Vec2::splat(scale);
    }
}
