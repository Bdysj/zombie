//! Where the player points, on the screen and on the ground, always seen through the camera of the same frame.
use crate::{look::CELL, rig};
use bevy::{input::mouse::MouseButtonInput, prelude::*, window::CursorMoved};
use std::time::Instant;

/// Order of work inside `Update`. Add systems to the set they belong to.
#[derive(SystemSet, Debug, Clone, PartialEq, Eq, Hash)]
pub enum Flow { /** Moves the camera. */ Camera, /** `Pointer` is filled in. */ Pointer, /** Screens and controls; sends orders. */ Ui, /** The rules advance. */ Rules, /** Characters follow the rules. */ Field }

/// The camera the game is seen through.
#[derive(Component)]
pub struct GameEye;

#[derive(Resource)]
pub struct Pointer {
    /** Logical pixels, from the newest mouse event of this frame. */ pub screen: Vec2,
    /** Metres on the ground: x to the right, y towards the player. */ pub ground: Option<Vec2>,
    /** When the mouse last moved. */ pub moved: Instant, /** When a button last changed. */ pub clicked: Instant,
    /** Set by the interface while the mouse is over a panel. */ pub over_ui: bool,
}
impl Pointer {
    /// Board column 0..14 from the left and row 0..rows from the back.
    pub fn cell(&self, rows: usize) -> Option<(usize, usize)> {
        let c = self.ground? / CELL + Vec2::new(rig::COLS as f32, rows as f32 / 2.0);
        ((0.0..(2 * rig::COLS) as f32).contains(&c.x) && (0.0..rows as f32).contains(&c.y))
            .then_some((c.x as usize, c.y as usize))
    }
}

fn update(mut p: ResMut<Pointer>, mut moves: MessageReader<CursorMoved>, mut clicks: MessageReader<MouseButtonInput>, eye: Query<(&Camera, &Transform), With<GameEye>>) {
    if let Some(m) = moves.read().last() { p.screen = m.position; p.moved = Instant::now(); }
    if clicks.read().last().is_some() { p.clicked = Instant::now(); }
    // the camera has already moved this frame; its GlobalTransform has not, so use the fresh Transform
    p.ground = eye.single().ok().and_then(|(c, t)| rig::ground_at(c, &GlobalTransform::from(*t), p.screen));
}

pub struct PointerPlugin;
impl Plugin for PointerPlugin {
    fn build(&self, app: &mut App) {
        app.insert_resource(Pointer { screen: Vec2::ZERO, ground: None, moved: Instant::now(), clicked: Instant::now(), over_ui: false })
            .configure_sets(Update, (Flow::Camera, Flow::Pointer, Flow::Ui, Flow::Rules, Flow::Field).chain()).add_systems(Update, update.in_set(Flow::Pointer));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_all_98_centres_and_rejects_the_courts() {
        let mut p = Pointer { screen: Vec2::ZERO, ground: None, moved: Instant::now(), clicked: Instant::now(), over_ui: false };
        assert!(p.cell(rig::ROWS).is_none());
        for x in 0..14 {
            for z in 0..7 {
                p.ground = Some(rig::cell(x as f32, z as f32).xz());
                assert_eq!(p.cell(7), Some((x, z)));
            }
        }
        for x in [-rig::MAIN_X, -rig::SIDE_X, rig::SIDE_X, rig::MAIN_X] {
            p.ground = Some(Vec2::new(x, 0.0));
            assert!(p.cell(7).is_none());
        }
    }
}
