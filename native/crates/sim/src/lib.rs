//! Rule simulation of the game. See README.md for the interface and the reading of the rules.
//!
//! Everything here is integer arithmetic: no floats in the state, no clock, no hash maps.
#![forbid(unsafe_code)]

pub mod adapters;
pub mod balance;
pub mod battle;
pub mod board;
pub mod bots;
pub mod codec;
pub mod data;
pub mod fx;
pub mod game;
pub mod preview;
pub mod rng;
pub mod tactics;
pub mod timeline;

pub use battle::{Battle, Event, Input, Life, Setup, Spawn, Unit};
pub use preview::{preview, Preview};
pub use board::{Cell, Side};
pub use data::{Kind, Rules};
pub use game::{Match, MatchEvent, Phase};
pub use fx::{V2, CELL, HP, TPS};
