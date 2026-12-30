//! The shared 3D layer: paint and light, loading, characters, cameras, decals, pointer. Used by the viewer, the game and the interface.
pub mod actor;
pub mod look;
pub mod pace;
pub mod pointer;
pub mod quads;
pub mod rig;
pub mod roster;
pub mod skins;

pub use bevy;
use bevy::prelude::*;

pub struct StagePlugin(pub roster::Paths);
impl Plugin for StagePlugin {
    fn build(&self, app: &mut App) {
        app.insert_resource(skins::Wardrobe::load(&self.0.setting("skins.json")))
            .add_plugins((look::LookPlugin, roster::RosterPlugin(self.0.clone()), actor::ActorPlugin, quads::QuadsPlugin, pointer::PointerPlugin));
    }
}
