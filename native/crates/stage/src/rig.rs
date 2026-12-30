//! Cameras. Perspective only; a different window shape changes how much is seen, never the shape of a character.
use crate::look::CELL;
use bevy::prelude::*;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct View { pub pitch: f32, pub fov: f32, pub distance: f32, pub target: Vec3, /** Pixels at the right edge covered by a panel. */ pub right: f32 }

/// Dimensions of the floor in art/arena/layout.py. COLS counts one side only.
pub const COLS: usize = 7;
pub const ROWS: usize = 7;
pub const HALF_WIDTH: f32 = COLS as f32 * CELL;
pub const MAIN_X: f32 = HALF_WIDTH + 1.12;
pub const SIDE_X: f32 = HALF_WIDTH + 0.65;
pub const UPPER_Z: f32 = -3.4;
pub const LOWER_Z: f32 = 3.45;

/// A longer lens brings the far ranks forward without stretching the near edge.
/// Keep the nearest tower’s 18 health pips and a clear strip below the last row.
pub const BOARD: View = View { pitch: 47.0, fov: 16.0, distance: 48.15, target: Vec3::new(0.0, 0.0, -0.3), right: 0.0 };
/// Use the same lens throughout play so that blending to the fight (or to a
/// lone survivor) never changes the focal length under the pointing ray.
pub const BATTLE: View = View { pitch: 44.0, distance: 47.2, target: Vec3::new(0.0, 0.0, -0.48), ..BOARD };
pub const WHOLE: View = BATTLE;
const WIDE: f32 = 16.0 / 9.0;

impl View {
    /// On wider monitors use some of the surplus width, but never trade away
    /// vertical space reserved for the hand. Do not zoom under the trainer.
    pub fn fixed(self, size: Vec2, panel: f32) -> Self {
        let aspect = (size.x - panel) / size.y.max(1.0);
        let zoom = (0.84 * (1.0 - WIDE / aspect.max(WIDE))).min(0.068);
        Self { distance: self.distance * (1.0 - zoom), ..self }
    }

    #[cfg(test)]
    /// Where a point ends up on a 16:9 picture: -1 to 1 to the right and up.
    fn seen(&self, p: Vec3) -> Vec2 { let a = self.pitch.to_radians(); let eye = self.target + Vec3::new(0.0, a.sin(), a.cos()) * self.distance; let d = p - eye; let f = Vec3::new(0.0, -a.sin(), -a.cos()); let u = Vec3::new(0.0, a.cos(), -a.sin()); let k = (self.fov.to_radians() / 2.0).tan() * d.dot(f); Vec2::new(d.x / (k * WIDE), d.dot(u) / k) }
    /// Fit fighters and their bars in one pass after finding the horizontal centre.
    pub fn battle(living: &[(Vec2, f32)]) -> View {
        if living.is_empty() { return WHOLE; }
        let (lo, hi) = living.iter().fold((f32::MAX, f32::MIN), |(lo, hi), (g, _)| (lo.min(g.x), hi.max(g.x)));
        let x = ((lo + hi) * 0.5).clamp(-HALF_WIDTH, HALF_WIDTH);
        let (s, c) = BATTLE.pitch.to_radians().sin_cos();
        let k = (BATTLE.fov.to_radians() * 0.5).tan();
        let (up, down) = (0.87 * k, 0.96 * k);
        // Each screen edge bounds the required distance by a linear function
        // of the target z. All bars share a slope, as do all feet and sides.
        let (mut top, mut bottom, mut side) = (f32::MIN, f32::MIN, f32::MIN);
        for &(g, high) in living {
            let h = high + 0.5;
            let depth = h * s + g.y * c;
            top = top.max(depth + (h * c - g.y * s) / up);
            bottom = bottom.max((g.y + 0.5 * CELL) * (c + s / down));
            side = side.max(depth + ((g.x - x).abs() + CELL) / (0.98 * WIDE * k));
        }
        // Balance the top and bottom margins, then back up for wide formations.
        let z = ((bottom - top) / (s / up + s / down)).clamp(-2.0 * CELL, 2.0 * CELL);
        let distance = top + z * (s / up - c);
        // The closest follow shot still spans seven metres at the focus plane.
        let distance = distance.max(bottom - z * (c + s / down)).max(side - z * c).max(3.55 / k);
        View { target: Vec3::new(x, 0.0, z), distance, ..BATTLE }
    }
    pub fn place(&self, size: Vec2) -> (Transform, Projection) {
        let aspect = (size.x / size.y.max(1.0)).max(0.2);
        let covered = (self.right / size.x.max(1.0)).clamp(0.0, 0.6);
        // narrower than 16:9: step back so the same width stays visible
        let d = self.distance * (WIDE / aspect).max(1.0) / (1.0 - covered);
        let half = (self.fov.to_radians() / 2.0).tan() * aspect;
        let target = self.target + Vec3::X * covered * d * half;
        let p = self.pitch.to_radians();
        let at = target + Vec3::new(0.0, p.sin(), p.cos()) * d;
        (Transform::from_translation(at).looking_at(target, Vec3::Y), Projection::Perspective(PerspectiveProjection { fov: self.fov.to_radians(), aspect_ratio: aspect, near: 0.1, far: (d + 40.0).max(120.0), ..default() }))
    }
}

/// Screen position (logical pixels) to the ground.
pub fn ground_at(camera: &Camera, at: &GlobalTransform, screen: Vec2) -> Option<Vec2> {
    let ray = camera.viewport_to_world(at, screen).ok()?;
    let t = -ray.origin.y / ray.direction.y;
    (t > 0.0 && t.is_finite()).then(|| { let p = ray.origin + *ray.direction * t; Vec2::new(p.x, p.z) })
}

/// World position to screen (logical pixels).
pub fn to_screen(camera: &Camera, at: &GlobalTransform, world: Vec3) -> Option<Vec2> { camera.world_to_viewport(at, world).ok() }

/// Zero-based from the far left: both teams form one continuous grid.
pub fn cell(column: f32, row: f32) -> Vec3 {
    Vec3::new((column + 0.5 - COLS as f32) * CELL, 0.0, (row + 0.5 - ROWS as f32 * 0.5) * CELL)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn fixed_views_show_all_towers_and_the_back_row() {
        for view in [BOARD, WHOLE] {
            let top = view.seen(Vec3::new(0.0, 3.5, cell(0.0, 0.0).z)).y;
            assert!(top < 0.88, "{top}");
            for (x, y, z) in [(MAIN_X, 3.0, 0.0), (SIDE_X, 2.3, UPPER_Z),
                              (SIDE_X, 2.3, LOWER_Z), (SIDE_X, 0.0, LOWER_Z), (HALF_WIDTH, 0.0, 4.55)] {
                let p = view.seen(Vec3::new(x + 0.6, y, z));
                assert!(p.x < 0.98 && p.y.abs() < 0.92, "{x} {y} {z}: {p}");
            }
        }
        assert!(BOARD.seen(Vec3::new(SIDE_X, 2.35, LOWER_Z)).x + 198.0 / 1920.0 < 1.0);
    }

    #[test]
    fn screen_round_trip_includes_both_back_ranks() {
        // Real Bevy projection without a renderer, surface or OS window.
        for (width, height, scale, right) in [(1920, 1080, 1.0, 0.0), (2560, 1080, 1.0, 350.0),
                                             (3440, 1440, 1.25, 0.0), (1280, 720, 1.0, 0.0),
                                             (1366, 768, 1.25, 210.0), (1024, 768, 1.0, 0.0)] {
            let info = bevy::camera::RenderTargetInfo { physical_size: UVec2::new(width, height), scale_factor: scale };
            let size = info.physical_size.as_vec2() / scale;
            let mut cam = Camera::default();
            cam.computed.target_info = Some(info);
            for layout in [BOARD, WHOLE] {
                let (t, lens) = View { right, ..layout.fixed(size, right) }.place(size);
                let at = GlobalTransform::from(t);
                cam.computed.clip_from_view = lens.get_clip_from_view();
                for x in 0..2 * COLS {
                    for z in 0..ROWS {
                        let from = cell(x as f32, z as f32);
                        let pixel = to_screen(&cam, &at, from).unwrap();
                        assert!((0.0..size.x-right).contains(&pixel.x) && (0.0..size.y).contains(&pixel.y));
                        assert!(ground_at(&cam, &at, pixel).unwrap().distance(from.xz()) < 0.001);
                    }
                }
            }
        }
    }

    #[test]
    fn standard_and_wide_framing_reserve_hud_hand_and_tower_edges() {
        for (width, height, panel) in [(1280, 720, 0.0), (1920, 1080, 0.0), (2560, 1080, 0.0),
                (3440, 1440, 360.0), (1366, 768, 210.0), (1024, 768, 0.0), (1600, 900, 400.0)] {
            let size = Vec2::new(width as f32, height as f32);
            let mut cam = Camera::default();
            cam.computed.target_info = Some(bevy::camera::RenderTargetInfo {
                physical_size: UVec2::new(width, height), scale_factor: 1.0,
            });
            for base in [BOARD, WHOLE] {
                let view = View { right: panel, ..base.fixed(size, panel) };
                let (at, lens) = view.place(size);
                let at = GlobalTransform::from(at);
                cam.computed.clip_from_view = lens.get_clip_from_view();
                let pixel = |x, y, z| to_screen(&cam, &at, Vec3::new(x, y, z)).unwrap();
                let safe = |p: Vec2| p.x > 0.0 && p.x < size.x - panel && p.y > 0.06 * size.y && p.y < 0.815 * size.y;
                for sign in [-1.0, 1.0] {
                    for (x, y, z) in [(MAIN_X, 3.0, 0.0), (SIDE_X, 2.3, UPPER_Z), (SIDE_X, 2.3, LOWER_Z)] {
                        for high in [0.0, y] {
                            let p = pixel(sign * (x + 0.6), high, z);
                            assert!(safe(p), "tower {p:?}, {size:?} panel={panel}");
                        }
                    }
                    for z in [-4.55, 4.55] {
                        let p = pixel(sign * HALF_WIDTH, 0.0, z);
                        assert!(safe(p), "ground {p:?}, {size:?}");
                        let p = pixel(sign * HALF_WIDTH, 3.5, z);
                        assert!(safe(p), "head {p:?}, {size:?}");
                    }
                }
                if width == 1920 {
                    let bottom = pixel(0.0, 0.0, 4.55).y;
                    let top = pixel(0.0, 0.0, -4.55).y;
                    assert!(bottom - top > 500.0, "the seven rows should occupy at least 500 px");
                }
            }
        }
    }

    #[test]
    fn follow_fits_extremes_and_single_fighters() {
        let corners = [Vec2::new(-9.1, -4.55), Vec2::new(9.1, -4.55),
                       Vec2::new(9.1, 4.55), Vec2::new(-9.1, 4.55)];
        for mask in 0..16 {
            let living: Vec<_> = (0..4).filter(|i| mask & (1 << i) != 0).map(|i| (corners[i], 3.0)).collect();
            let view = View::battle(&living);
            let half_height = view.distance * (view.fov.to_radians() * 0.5).tan();
            assert!((3.54..8.48).contains(&half_height), "half height: {half_height}");
            for (g, h) in living {
                let foot = view.seen(Vec3::new(g.x, 0.0, g.y + CELL * 0.5));
                assert!(foot.y > -0.97);
                for dx in [-CELL, CELL] {
                    let p = view.seen(Vec3::new(g.x + dx, h + 0.5, g.y));
                    assert!(p.x.abs() < 0.981 && p.y < 0.88, "{g}: {p}");
                }
            }
        }
    }
}
