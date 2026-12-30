//! What happened in a step. The client draws from these; nothing in here feeds back into the rules.

use crate::board::{Side, Tower};
use crate::fx::V2;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cause {
    Melee,
    Shot,
    Lob,
    Skill,
    Ult,
    Ram,
    /// Periodic damage, shock discharge or an adapter follow-up, credited to its owner.
    Status,
}

/// Unit numbers are indices into `Battle::units`. Amounts are tenths of a point.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event {
    /// The effect lands exactly `hit_in` steps later unless `AttackCancel` follows.
    AttackStart { unit: u16, target: Option<u16>, hit_in: i32 },
    AttackCancel { unit: u16 },
    ShotFired { shot: u32, by: u16, at: V2, vel: V2 },
    ShotGone { shot: u32, at: V2, hit: Option<u16> },
    /// A shot burst at `at` while flying along `dir`; the bits it throws are shots of their own.
    ShotBurst { shot: u32, by: u16, at: V2, dir: V2 },
    /// Lands at `to` in `land_in` steps and hurts everyone within `radius`.
    LobThrown { shot: u32, by: u16, from: V2, to: V2, land_in: i32, radius: i32 },
    LobLanded { shot: u32, at: V2, radius: i32 },
    EmberCaught { unit: u16, shot: u32, at: V2, swept: bool },
    NetSweep { unit: u16, at: V2, radius: i32 },
    StormPulse { unit: u16, from: V2, at: V2, radius: i32, cause: Cause },
    /// Visual path of a secondary hit, from the original contact to the actual recipient.
    AdapterHit { by: u16, to: u16, from: V2, at: V2 },
    /// `dir` points the way the blow travels. `lost` is taken from hit points, `armor` from armour.
    Hit { by: u16, to: u16, lost: i32, armor: i32, at: V2, dir: V2, back: bool, cause: Cause },
    Heal { by: u16, to: u16, amount: i32 },
    ArmorBroken { unit: u16 },
    Chilled { unit: u16, steps: i32 },
    Stunned { unit: u16, steps: i32 },
    Pushed { unit: u16, by: u16, from: V2, to: V2, steps: i32 },
    /// A pushed unit ran into `into`.
    Crash { unit: u16, into: u16, at: V2 },
    /// Braces itself on the spot for `steps`, then `ChargeStart` follows.
    ChargeBrace { unit: u16, steps: i32 },
    ChargeStart { unit: u16 },
    ChargeEnd { unit: u16, rammed: Option<u16> },
    /// Dirt track of a tunneller: where it will come up and when.
    Tunnel { unit: u16, exit: V2, steps: i32 },
    Emerge { unit: u16, at: V2 },
    /// Held up by an intercepting unit in a neighbouring row.
    Intercepted { unit: u16, by: u16 },
    /// Came into a fight that was already going on; it has the next free number.
    Joined { unit: u16, at: V2 },
    /// Taken off the field by the toy box.
    Removed { unit: u16 },
    Fall { unit: u16, by: Option<u16>, at: V2 },
    Rise { unit: u16, at: V2 },
    /// `by` is None when the dawn did it.
    Death { unit: u16, by: Option<u16>, at: V2 },
    /// A zombie walked over the line. With the strike rule `tower` loses `damage` points at once, otherwise it is 0.
    LineCrossed { unit: u16, tower: Tower, damage: i32, at: V2 },
    /// Attacks faster for the rest of the night.
    Frenzied { unit: u16 },
    Enraged { unit: u16 },
    Lit { unit: u16, on: bool },
    /// The enemy's light points at this unit, or no longer does. Everybody who can reach it goes for it first.
    Marked { unit: u16, on: bool },
    /// `unit` turns to `target` only because that one stands in a light, whoever holds it.
    Called { unit: u16, target: u16 },
    /// `steps` is None when the light stays out for the rest of the night.
    LightOut { side: Side, steps: Option<i32> },
    LightOn { side: Side },
    /// A side tower floods its three rows with light for `steps`.
    Flare { side: Side, tower: Tower, steps: i32 },
    /// A four-star skill is full and waits for the player.
    SkillReady { unit: u16, steps: i32 },
    /// The effect comes in `hit_in` steps unless `CastBroken` follows.
    CastStart { unit: u16, at: V2, hit_in: i32 },
    CastBroken { unit: u16 },
    /// The skill takes effect: from the unit towards `at`.
    Cast { unit: u16, from: V2, at: V2 },
    Taunted { unit: u16, by: u16, steps: i32 },
    Shielded { unit: u16, amount: i32 },
    /// A shot was thrown back by `unit`; it goes on under the same number for the other side.
    Reflected { shot: u32, unit: u16, at: V2, vel: V2 },
    DashEnd { unit: u16, at: V2, hit: Option<u16> },
    UltReady { unit: u16, steps: i32 },
    UltStart { unit: u16, intro: i32 },
    /// One stroke of an ultimate: a volley shot or a launch.
    UltStroke { unit: u16, from: V2, dir: V2 },
    /// The last blow of an ultimate falls in `hit_in` steps, along `dir`.
    UltLast { unit: u16, from: V2, dir: V2, hit_in: i32 },
    UltEnd { unit: u16, kills: i32 },
    /// A bud has lasted long enough: it will bloom whatever happens to it now.
    BudHeld { unit: u16 },
    Dawn { stage: i32 },
    End { winner: Option<Side> },
}
