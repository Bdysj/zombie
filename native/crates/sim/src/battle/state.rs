//! State of one fight. Plain data, fully covered by the snapshot format.

use crate::board::{Cell, Side};
use crate::data::Kind;
use crate::fx::V2;
use crate::{codec_enum, codec_struct};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Life {
    Up,
    /// Lying down, will rise when `life_t` runs out.
    Down,
    /// Tunnelling, comes up when `life_t` runs out.
    Under,
    Dead,
}
codec_enum!(Life { Up, Down, Under, Dead });
codec_enum!(Side { Plants, Zombies });
codec_struct!(Cell { col, row });

pub const NONE: u16 = u16::MAX;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Unit {
    /// `Fighter::id` on its side; None for guests of one night.
    pub who: Option<u32>,
    pub kind: Kind,
    pub side: Side,
    pub star: u8,
    pub ace: bool,
    /// Sealed in a bud tonight. It fights as usual with more hit points and blooms if it lives through the night.
    pub bud: bool,
    /// Steps the bud still has to last, and whether it has done so. Safe stays safe, even if the unit falls later.
    pub bud_left: i32,
    pub bud_safe: bool,
    /// Cell chosen while setting up. Decides which tower is struck after a win.
    pub home: Cell,
    pub pos: V2,
    /// Direction it looks, length 1000.
    pub face: V2,
    pub hp: i32,
    pub max_hp: i32,
    pub armor: i32,
    pub max_armor: i32,
    pub atk: i32,
    pub life: Life,
    pub life_t: i32,
    /// Time until the next attack may start, in thousandths of a step.
    pub wait: i32,
    /// Steps until the current attack lands; 0 when not attacking.
    pub wind: i32,
    pub target: u16,
    pub stun: i32,
    pub slow: i32,
    pub slow_t: i32,
    /// Start step and length of recent stuns, for the control limit.
    pub controls: Vec<(i32, i32)>,
    pub push: V2,
    pub push_t: i32,
    pub push_by: u16,
    /// Killed by a slingshot and still in the air; falls when it lands.
    pub flung: bool,
    /// Stands in the light of its own side: faster, tougher, charges quicker.
    pub lit: bool,
    /// The enemy's light points at it: of all his targets it goes first. At most one unit per side.
    pub marked: bool,
    /// Burnt through: how long the enemy's light has pointed at it without a break, 0 to `Rules::expose_steps`. The longer, the
    /// more every blow hurts. Gone within a second once the light leaves.
    pub exposed: i32,
    /// Enemy it goes for only because that one stands in a light.
    pub called: u16,
    pub charging: bool,
    /// Steps it still stands still before a charge.
    pub crouch: i32,
    /// Has walked past the enemy and now simply hunts the nearest.
    pub turned: bool,
    pub held_by: u16,
    pub risen: bool,
    pub raging: bool,
    /// Has walked over the line.
    pub crossed: bool,
    pub frenzied: bool,
    pub focus: u16,
    pub focus_n: i32,
    pub tunnel: V2,
    pub last_by: u16,
    /// Row it fights in; changes when it moves over, while `home` stays.
    pub lane: u8,
    pub energy: i32,
    /// Steps left for the player to aim a full four-star skill; 0 while not ready.
    pub ready: i32,
    /// What was left of the wait when the skill started; given back if it is broken off.
    pub kept: i32,
    /// Steps the player has held it back by aiming.
    pub held: i32,
    /// Where the player has aimed it; carried out as soon as the attack under way is over.
    pub asked: Option<V2>,
    /// Steps until the skill under way takes effect, and where it is aimed.
    pub cast: i32,
    pub cast_at: V2,
    pub spin: i32,
    pub spin_dir: V2,
    pub duck: i32,
    pub duck_dir: V2,
    pub dash: V2,
    pub dash_left: i32,
    /// Whom the dash under way has met so far; from four stars on they are driven along.
    pub herd: Vec<u16>,
    pub taunt: i32,
    pub taunt_by: u16,
    pub shield: i32,
    pub shield_t: i32,
    pub regen: i32,
    pub regen_t: i32,
    /// Last healer that applied the current regeneration.
    pub regen_by: u16,
    /// Thousandths of a step until the ultimate is ready; negative when there is none or it is spent.
    pub ult: i32,
    /// Steps left for the player to start it; 0 while not ready.
    pub ult_wait: i32,
    pub in_ult: bool,
    /// Damage dealt to enemies this fight, armour included.
    pub dealt: i32,
    pub healed: i32,
    pub taken: i32,
    /// 承伤中由自身契约状态造成的部分，不记在敌方输出或自身输出中。
    pub pact_taken: i32,
    pub(super) pact: super::pacts::Boost,
    /// Finishing blows against enemies; a temporary fall is not a kill.
    pub kills: u16,
    pub mods: crate::tactics::Mods,
    pub(super) effects: Vec<super::status::Effect>,
    pub(super) procs: Vec<super::status::OnHit>,
}
codec_struct!(Unit {
    who, kind, side, star, ace, bud, bud_left, bud_safe, home, pos, face, hp, max_hp, armor, max_armor, atk, life, life_t, wait, wind, target,
    stun, slow, slow_t, controls, push, push_t, push_by, flung, lit, marked, exposed, called, charging, crouch, turned, held_by, risen, raging, crossed, frenzied, focus, focus_n,
    tunnel, last_by, lane, energy, ready, kept, held, asked, cast, cast_at, spin, spin_dir, duck, duck_dir, dash, dash_left, herd, taunt, taunt_by,
    shield, shield_t, regen, regen_t, regen_by, ult, ult_wait, in_ult, dealt, healed, taken, kills, mods, effects, procs,
    pact_taken, pact,
});

impl Unit {
    /// Dreamt up by a sleepwalker in this fight: he does not rise again, dreams up nobody and strikes no tower. `focus` holds
    /// whose dream he is; nothing else uses it for his kind.
    pub fn dreamt(&self) -> bool {
        self.kind == Kind::Normal && self.focus != NONE
    }
    /// Can be seen, aimed at and hit.
    pub fn up(&self) -> bool {
        self.life == Life::Up
    }
    pub fn alive(&self) -> bool {
        self.life != Life::Dead
    }
    /// Stands in any light, so its enemies go for it first.
    pub fn glows(&self) -> bool {
        self.lit || self.marked
    }
    /// In the middle of a skill or an ultimate.
    pub fn busy(&self) -> bool {
        self.cast > 0 || self.spin > 0 || self.duck > 0 || self.dash_left > 0 || self.in_ult || self.chewing()
    }
    /// Able to act on its own.
    pub fn free(&self) -> bool {
        self.up() && self.stun == 0 && self.push_t == 0 && !self.disabled()
    }
}

/// What kind of straight shot it is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Make {
    Plain,
    /// Of a skill.
    Heavy,
    /// Thrown out by a bursting one.
    Chip,
    /// One of many of an ultimate.
    Stream,
    /// Last shot of an ultimate; nobody throws it back.
    Giant,
}
codec_enum!(Make { Plain, Heavy, Chip, Stream, Giant });

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Shot {
    pub id: u32,
    pub by: u16,
    pub side: Side,
    pub pos: V2,
    pub vel: V2,
    pub left: i32,
    pub damage: i32,
    /// Extra half width on top of the body it hits.
    pub width: i32,
    /// Goes through bodies and hurts each of them once.
    pub pierce: bool,
    pub hit: Vec<u16>,
    pub make: Make,
    /// Damage of each chip it throws when it bursts behind its last victim; 0 when it does not burst.
    pub burst: i32,
    /// Steps until it leaves the gun, for volleys.
    pub wait: i32,
}
codec_struct!(Shot { id, by, side, pos, vel, left, damage, width, pierce, hit, make, burst, wait });

/// An ultimate in progress; at most one per side.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Ult {
    pub by: u16,
    /// Steps since it began, entrance included.
    pub t: i32,
    /// Thousandths of a shot ready to fire.
    pub load: i32,
    pub kills: i32,
    /// Launches left.
    pub tries: i32,
    pub was_down: bool,
    /// The player has pressed the button; until then the computer steers.
    pub taken: bool,
    /// Steps since the player last did something, his last mouse position, and whether he ever pressed.
    pub idle: i32,
    pub last: V2,
    pub played: bool,
    /// Where the nearest enemy was in the last half second; the stand-in aims at the oldest entry.
    pub trail: Vec<V2>,
    /// Steps the flight is halted.
    pub halt: i32,
    pub fly: V2,
    pub fly_left: i32,
    pub hit: Vec<u16>,
}
codec_struct!(Ult { by, t, load, kills, tries, was_down, taken, idle, last, played, trail, halt, fly, fly_left, hit });

/// A thrown shot on its way to a fixed point.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Lob {
    pub id: u32,
    pub by: u16,
    pub side: Side,
    pub from: V2,
    pub to: V2,
    pub left: i32,
    pub damage: i32,
    pub radius: i32,
    pub make: Make,
    /// How often it still bounces on to another enemy.
    pub hops: i32,
}
codec_struct!(Lob { id, by, side, from, to, left, damage, radius, make, hops });

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Light {
    pub pos: V2,
    pub radius: i32,
    /// Steps until it comes back on.
    pub out: i32,
    /// The ace has fallen: no light and a slower team for the rest of the night.
    pub lost: bool,
}
codec_struct!(Light { pos, radius, out, lost });

/// What the light of a side tower is doing.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum BeamState {
    /// Wanders over the whole field on its own.
    Roam,
    /// On its way to whom the main light holds.
    Fly,
    /// Rests on him together with the main light.
    Lock,
    /// Dark: for a while after a flare (`out` > 0), or for good because the tower is broken (`out` < 0).
    Off,
}
codec_enum!(BeamState { Roam, Fly, Lock, Off });

/// The light of a side tower.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Beam {
    pub pos: V2,
    pub radius: i32,
    pub state: BeamState,
    /// Steps until it comes back on; negative when the tower is gone.
    pub out: i32,
    /// Where it is wandering to, its way per step, and the steps left of a flight.
    pub goal: V2,
    pub vel: V2,
    pub fly: i32,
}
codec_struct!(Beam { pos, radius, state, out, goal, vel, fly });

impl Beam {
    pub fn on(&self) -> bool {
        self.state != BeamState::Off
    }
}

impl Light {
    pub fn on(&self) -> bool {
        self.out == 0 && !self.lost
    }
}

/// What a player does in one step.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Input {
    /// Mouse position on the board; the light follows it. None leaves the light where it is heading.
    pub mouse: Option<V2>,
    /// The unit the hand is on, friend or enemy: the light goes exactly to him and means nobody else, however many stand
    /// close by.
    pub on: Option<u16>,
    pub down: bool,
    /// Releases the full skill of a unit towards a point.
    pub cast: Option<(u16, V2)>,
    /// Starts the ultimate of a unit. While it runs, `mouse` and `down` steer it; without a mouse the computer does.
    pub ult: Option<u16>,
    /// The player is aiming the skill of this unit right now, so it does not go off by itself.
    pub hold: Option<u16>,
    /// Sets off the flare of a side tower: 0 upper, 1 lower.
    pub flare: Option<u8>,
}
codec_struct!(Input { mouse, on, down, cast, ult, hold, flare });

impl Input {
    pub fn light(p: V2) -> Input {
        Input { mouse: Some(p), ..Input::default() }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Spawn {
    pub kind: Kind,
    pub star: u8,
    pub ace: bool,
    pub cell: Cell,
    /// Sealed tonight; the number says how often its bud was torn down before.
    pub bud: Option<u8>,
    pub who: Option<u32>,
}
codec_struct!(Spawn { kind, star, ace, cell, bud, who });

impl Spawn {
    pub fn new(kind: Kind, star: u8, col: u8, row: u8) -> Spawn {
        Spawn { kind, star, ace: false, cell: Cell::new(col, row), bud: None, who: None }
    }
}

/// Help for one side, only from the toy box.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Boon {
    /// Skills and ultimates are always ready.
    pub ready: bool,
    /// Nobody of this side loses hit points.
    pub safe: bool,
}
codec_struct!(Boon { ready, safe });

/// Everything a fight starts from. Index 0 is the plant side.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Setup {
    /// Zero in standalone encounters is equivalent to the first night.
    pub night: u8,
    pub units: Vec<Spawn>,
    /// Side towers still standing; each one widens the light.
    pub side_towers: [u8; 2],
    /// Which of the plants' side towers (upper, lower) are already broken.
    pub plant_towers_broken: [bool; 2],
    /// The same for the zombies.
    pub zombie_towers_broken: [bool; 2],
}
codec_struct!(Setup { night, units, side_towers, plant_towers_broken, zombie_towers_broken });
