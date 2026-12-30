//! Interface and input. This part knows no engine: it turns raw input into commands for the rules and into
//! effects for the screen. Behaviour is specified in art/ui/INTERACTION.md and art/ui/input-cases.json.

pub mod desk;
pub mod foresight;
pub mod hands;
pub mod night;
#[cfg(feature = "screen")]
pub mod screen;
pub mod seat;
pub mod story;
pub mod types;
pub mod words;

pub use hands::Hands;
#[cfg(feature = "screen")]
pub use screen::ScreenPlugin;
pub use seat::Seat;
pub use types::*;
