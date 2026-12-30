//! The game's own mouse pointer. The system draws it on top of the finished picture and without delay, so no light, spark or
//! number can ever cover it. Light inside, with a thick dark border: it stands out on bright and on dark.
use super::{Screen, hud_side};
use bevy::{asset::RenderAssetUsages, prelude::*, render::render_resource::{Extent3d, TextureDimension, TextureFormat}, window::{CursorIcon, CustomCursor, CustomCursorImage, PrimaryWindow}};
use play::Session;
use sim::game::Phase as Stage;
use std::collections::BTreeMap;

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
pub enum Shape { /** Menus, cards, planning. */ Arrow, /** In a fight, over nobody. */ Sight, /** On an enemy: he is the one. */ Foe, /** On one of mine. */ Friend }

/// Edge of the picture in logical pixels, and where its middle is.
const SIZE: f32 = 48.0;
const DARK: [f32; 3] = [0.03, 0.02, 0.06];

/// Distance to a line from `a` to `b`.
fn line(p: Vec2, a: Vec2, b: Vec2) -> f32 { let (w, d) = (p - a, b - a); (w - d * (w.dot(d) / d.length_squared()).clamp(0.0, 1.0)).length() }

/// Distance to the edge of the arrow, negative inside.
fn arrow(p: Vec2) -> f32 {
    const P: [Vec2; 7] = [Vec2::new(4.0, 3.0), Vec2::new(4.0, 30.0), Vec2::new(10.5, 24.0), Vec2::new(15.0, 34.5), Vec2::new(20.5, 32.0), Vec2::new(16.0, 21.8), Vec2::new(25.0, 21.5)];
    let (mut d, mut inside) = (f32::MAX, false);
    for i in 0..P.len() {
        let (a, b) = (P[i], P[(i + 1) % P.len()]);
        d = d.min(line(p, a, b));
        if (a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x { inside = !inside; }
    }
    if inside { -d } else { d }
}

/// Distance to the strokes of a sight.
fn sight(p: Vec2, shape: Shape) -> f32 {
    let q = p - Vec2::splat(SIZE / 2.0);
    let dot = q.length() - 2.0;
    let a = q.abs();
    // Four strokes towards the middle; on somebody they reach further in and a ring closes.
    let (from, to) = if shape == Shape::Sight { (8.0, 16.0) } else { (6.0, 19.0) };
    let ticks = line(Vec2::new(a.max_element(), a.min_element()), Vec2::new(from, 0.0), Vec2::new(to, 0.0)) - 1.3;
    let ring = (q.length() - 13.0).abs() - 1.5;
    dot.min(ticks).min(if shape == Shape::Sight { f32::MAX } else { ring })
}

fn paint(shape: Shape, scale: f32) -> (Image, u16) {
    let n = (SIZE * scale).round() as u32;
    let fill = match shape { Shape::Arrow | Shape::Sight => [1.0, 0.97, 0.86], Shape::Foe => [1.0, 0.36, 0.12], Shape::Friend => [0.35, 0.95, 1.0] };
    let mut px = Vec::with_capacity((n * n * 4) as usize);
    for y in 0..n {
        for x in 0..n {
            let p = Vec2::new(x as f32 + 0.5, y as f32 + 0.5) / scale;
            let d = if shape == Shape::Arrow { arrow(p) } else { sight(p, shape) };
            // One screen pixel of soft edge; the border is two and a half logical pixels wide.
            let (inner, outer) = ((0.5 - d * scale).clamp(0.0, 1.0), (0.5 - (d - 2.5) * scale).clamp(0.0, 1.0));
            for (f, k) in fill.iter().zip(DARK) { px.push(((k + (f - k) * inner) * 255.0) as u8); }
            px.push((outer * 255.0) as u8);
        }
    }
    let hot = if shape == Shape::Arrow { 4.0 } else { SIZE / 2.0 };
    (Image::new(Extent3d { width: n, height: n, depth_or_array_layers: 1 }, TextureDimension::D2, px, TextureFormat::Rgba8UnormSrgb, RenderAssetUsages::MAIN_WORLD), (hot * scale) as u16)
}

#[allow(clippy::type_complexity)]
pub fn cursor(mut commands: Commands, s: Res<Screen>, session: Res<Session>, window: Query<(Entity, &Window), With<PrimaryWindow>>, mut images: ResMut<Assets<Image>>, mut made: Local<BTreeMap<(Shape, u32), (Handle<Image>, u16)>>, mut now: Local<Option<(Shape, u32)>>) {
    let Ok((e, w)) = window.single() else { return };
    let aims = session.phase() == Stage::Fight && !s.asking && !session.paused && !s.seat.hands.menu();
    let shape = if !aims { Shape::Arrow } else { match hud_side(&s, &session) { Some(true) => Shape::Friend, Some(false) => Shape::Foe, None if s.on_panel() => Shape::Arrow, None => Shape::Sight } };
    let want = (shape, (w.scale_factor() * 100.0) as u32);
    if *now == Some(want) { return; }
    *now = Some(want);
    let (handle, hot) = made.entry(want).or_insert_with(|| { let (i, hot) = paint(shape, w.scale_factor().clamp(1.0, 4.0)); (images.add(i), hot) }).clone();
    commands.entity(e).insert(CursorIcon::Custom(CustomCursor::Image(CustomCursorImage { handle, hotspot: (hot, hot), ..default() })));
}

#[cfg(test)]
mod tests {
    use super::*;
    /// The place that clicks must lie on the picture, on every screen, and the corners must be clear.
    #[test]
    fn every_pointer_has_its_tip_where_it_points() {
        for scale in [1.0, 1.25, 1.5, 2.0] {
            for shape in [Shape::Arrow, Shape::Sight, Shape::Foe, Shape::Friend] {
                let (i, hot) = paint(shape, scale);
                let (n, px) = (i.width() as usize, i.data.as_ref().unwrap());
                let alpha = |x: usize, y: usize| px[(y * n + x) * 4 + 3];
                assert!(alpha(hot as usize, hot as usize) > 200, "{shape:?} {scale}");
                assert_eq!(alpha(n - 1, n - 1), 0);
                if let Ok(to) = std::env::var("CURSOR_OUT") { image::save_buffer(format!("{to}/{shape:?}_{scale}.png"), px, n as u32, n as u32, image::ColorType::Rgba8).unwrap(); }
            }
        }
    }
}
