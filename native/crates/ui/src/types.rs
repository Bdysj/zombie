//! Words shared by the input logic and the client. `Display` gives the short text used in the test cases and in logs.

use sim::board::{Cell, Side, Tower};
use sim::data::Kind;
use std::fmt::{self, Display, Formatter};

/// Milliseconds since the start, taken from the input event and not from the frame.
pub type Ms = u64;
pub type Px = [f32; 2];
/// World metres on the ground: x to the right, z towards the player.
pub type Ground = [f32; 2];
pub const CELL_M: f32 = 1.3;

/// What lies under the pointer. Interface parts win over the board.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Hit {
    Nothing,
    /// Ground beside the board.
    Outside,
    Hand(u8),
    /// A seat of the bench, taken or free.
    Bench(u8),
    Core,
    /// The furnace that takes somebody back for light. There only while one of mine is in the hand.
    Furnace,
    /// A free cell of my half; a cell with somebody in it reports the unit.
    Cell(Cell),
    FoeCell(Cell),
    Unit(u16),
    MyMainTower,
    Draft(u8),
    Button(Button),
    Toggle(Toggle),
    Head(Kind),
    Star(u8),
    Slider(Slider),
    Panel,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Button { Go, Confirm, SkipDraft, Refresh, LockDraft(u8), Pause, StepOnce, Rewind, Clear, SwitchSide, Horde }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Toggle { Light, NoBud, NoCooldown, MineSafe, FoeSafe, FlyingDead }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Slider { Speed, Size, Damage, Push }

/// Physical keys. Reading characters instead would lose every letter while a Chinese input method is on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Key { Digit(u8), LockDigit(u8), V, P, R, Z, Enter, Esc, Tab, F1, Period }

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum In {
    /// Send this every frame, also when the mouse rests: the camera may have moved under it.
    Point { px: Px, hit: Hit, ground: Option<Ground> },
    Leave,
    Down,
    Up,
    RightDown,
    KeyDown { key: Key, repeat: bool, ctrl: bool, alt: bool },
    KeyUp(Key),
    Wheel(i8),
    Blur,
    /// Once per frame, after the commands of this frame were applied.
    Tick,
    /// Once per simulation step of a fight.
    Step,
    TimeUp,
    FoeBud,
    TrainerGranted,
    Pick(Option<Pick>),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
/// `Reveal` takes no orders; the two and a half seconds belong to the changes on the board.
pub enum Phase { Draft, Place, Reveal, Battle, TowerHit, Result }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Held { Card(u8), Core, Unit(u16), /** Somebody from the bench. */ Bench(u8) }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Pick { pub kind: Kind, pub star: u8 }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Spot { Cell(Cell), Foe(Cell), Unit(u16) }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Reason { Light, Full, /** No free seat. */ Bench, Bud, Other }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Undo { Nothing, Yes, No(Reason) }

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Command {
    Place { hand: u8, cell: Cell },
    Move { unit: u16, cell: Cell },
    Swap { a: u16, b: u16 },
    StarUp { with: Held, unit: u16 },
    Offer { hand: u8 },
    /// Somebody else takes his cell; he goes to the bench.
    Replace { with: Held, unit: u16 },
    /// From the hand straight to the bench.
    Reserve { hand: u8 },
    /// From the board to the bench.
    Recall { unit: u16 },
    /// From the bench to a cell.
    Return { bench: u8, cell: Cell },
    /// For good, for half the light spent on him.
    Sell { unit: u16 },
    SellBench { bench: u8 },
    SellHand { hand: u8 },
    Undo,
    Keep { a: u8, b: u8 },
    Draft { mask: u8 },
    Refresh,
    RefreshLocked { mask: u8 },
    Discard { hand: u8 },
    Ready,
    Unready,
    Skip,
    /// Where the light should go; one per step.
    Light(Ground),
    Pause,
    Resume,
    StepOnce,
    Rewind,
    ClearAll,
    SwitchSide,
    Horde,
    Spawn { pick: Pick, at: Spot },
    Remove { unit: u16 },
    SetStar { unit: u16, star: u8 },
    Cheat(Toggle, bool),
    Slide(Slider, f32),
    Trainer(bool),
    TrainerAsk,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Word { ClearedByMe, ClearedByFoe, Level }

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Effect {
    Pickup(Held),
    /// Flies back to where it came from.
    Return,
    Drop,
    Offer,
    Recall,
    /// He turns into light.
    Sell,
    Bud,
    Refuse(Reason),
    Shake,
    Snap(u16),
    Unsnap,
    /// Network game, fifth card: say before the release that it cannot be taken back.
    WarnNoUndo,
    /// Let go here and he goes to the bench.
    BenchHint,
    OfferHint,
    Preview(Spot),
    Clear(Spot),
    /// The board changed: results computed for the old one are void.
    Recompute,
    Gap(u8),
    ClearGap,
    Rehearse(Option<Spot>),
    RehearseOff,
    Tip(u16),
    TipOff,
    LedgeRed(u8),
    LedgeClear(u8),
    Toll { row: u8, points: i32 },
    RageIcon(u8),
    Reverse { skip: bool },
    Fly,
    AutoKeep,
    AutoDiscard,
    Lift,
    HandAway,
    HandBack,
    Banner,
    Menu(bool),
    PanelOff,
    /// Something of the trainer was used in this match.
    Wrench,
    // fight and end of the night, see night.rs
    LedgeBreak(u8),
    RageLook(u16),
    ShardOnLand { tower: Tower, points: i32 },
    Tally { mine: i32, foe: i32, cross: i32 },
    LightOut { side: Side, whole_night: bool },
    Say(Word),
    Diff(i32),
    /// The one sentence; `line` when it must be about the line that was not held.
    Sentence { line: bool },
    Bonus(i32),
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Out { Do(Command), Show(Effect) }

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct UnitView { pub id: u16, pub mine: bool, pub at: Ground, pub cell: Cell, pub star: u8, pub bud: bool }

/// Everything the hands may ask. The client answers from the rules; nothing here is decided by the interface.
pub trait Table {
    fn phase(&self) -> Phase;
    fn night(&self) -> u8;
    fn lan(&self) -> bool;
    fn foe_ready(&self) -> bool;
    fn paused(&self) -> bool;
    fn hand(&self) -> usize;
    fn hand_limit(&self) -> usize { 6 }
    /// Some for a fair draft, even when fewer than five kinds are left in the pool.
    /// Legacy tables pick two of three and close immediately.
    fn draft_size(&self) -> Option<usize> { None }
    fn draft_marked(&self) -> Option<u8> { None }
    fn cores(&self) -> u8;
    /// How many sit on the bench.
    fn bench(&self) -> usize;
    fn units(&self) -> &[UnitView];
    /// Same name and below five stars; a core fits everybody below five stars.
    fn can_star(&self, with: Held, unit: u16) -> bool;
    fn allows(&self, c: &Command) -> Result<(), Reason>;
    /// Five stars or on the way there: not to be sold by a slip of the hand.
    fn dear(&self, held: Held) -> bool;
    fn undo(&self) -> Undo;
    fn open_rows(&self) -> Vec<u8>;
    /// Rows that would be crossed and the points lost there (0 = frenzy). None while still being computed.
    fn breaches(&self, with: Option<(Held, Spot)>) -> Option<Vec<(u8, i32)>>;
    fn preview_ready(&self, held: Held, at: Spot) -> bool;
    fn toggle(&self, t: Toggle) -> bool;
    fn slider(&self, s: Slider, px: Px) -> f32;
}

struct C(Cell);
impl Display for C {
    fn fmt(&self, f: &mut Formatter) -> fmt::Result { write!(f, "{},{}", self.0.col, self.0.row) }
}
impl Display for Spot {
    fn fmt(&self, f: &mut Formatter) -> fmt::Result {
        match *self { Spot::Cell(c) => write!(f, "cell:{}", C(c)), Spot::Foe(c) => write!(f, "foe:{}", C(c)), Spot::Unit(u) => write!(f, "unit:{u}") }
    }
}
impl Display for Held {
    fn fmt(&self, f: &mut Formatter) -> fmt::Result {
        match self { Held::Card(i) => write!(f, "hand:{i}"), Held::Core => write!(f, "core"), Held::Unit(u) => write!(f, "unit:{u}"), Held::Bench(i) => write!(f, "bench:{i}") }
    }
}
impl Display for Pick {
    fn fmt(&self, f: &mut Formatter) -> fmt::Result { write!(f, "{}:{}", self.kind.id(), self.star) }
}
fn low(x: impl fmt::Debug) -> String { format!("{x:?}").to_lowercase() }

impl Display for Command {
    fn fmt(&self, f: &mut Formatter) -> fmt::Result {
        use Command::*;
        match *self {
            Place { hand, cell } => write!(f, "place hand:{hand} cell:{}", C(cell)),
            Move { unit, cell } => write!(f, "move unit:{unit} cell:{}", C(cell)),
            Swap { a, b } => write!(f, "swap unit:{a} unit:{b}"),
            StarUp { with, unit } => write!(f, "starup {with} unit:{unit}"),
            Offer { hand } => write!(f, "offer hand:{hand}"),
            Replace { with, unit } => write!(f, "replace {with} unit:{unit}"),
            Reserve { hand } => write!(f, "reserve hand:{hand}"),
            Recall { unit } => write!(f, "recall unit:{unit}"),
            Return { bench, cell } => write!(f, "return bench:{bench} cell:{}", C(cell)),
            Sell { unit } => write!(f, "sell unit:{unit}"),
            SellBench { bench } => write!(f, "sell bench:{bench}"),
            SellHand { hand } => write!(f, "sell hand:{hand}"),
            Undo => write!(f, "undo"),
            Keep { a, b } => write!(f, "keep draft:{a} draft:{b}"),
            Draft { mask } => write!(f, "draft {mask:05b}"),
            Refresh => write!(f, "refresh"),
            RefreshLocked { mask } => write!(f, "refresh locked:{mask:05b}"),
            Discard { hand } => write!(f, "discard hand:{hand}"),
            Ready => write!(f, "ready"),
            Unready => write!(f, "unready"),
            Skip => write!(f, "skip"),
            Light(g) => write!(f, "light {:.1},{:.1}", g[0], g[1]),
            Pause => write!(f, "pause"),
            Resume => write!(f, "resume"),
            StepOnce => write!(f, "step"),
            Rewind => write!(f, "rewind"),
            ClearAll => write!(f, "clear"),
            SwitchSide => write!(f, "side"),
            Horde => write!(f, "horde"),
            Spawn { pick, at } => write!(f, "spawn {pick} {at}"),
            Remove { unit } => write!(f, "remove unit:{unit}"),
            SetStar { unit, star } => write!(f, "star unit:{unit} {star}"),
            Cheat(t, on) => write!(f, "cheat {} {}", low(t), if on { "on" } else { "off" }),
            Slide(s, v) => write!(f, "{} {v:.1}", low(s)),
            Trainer(on) => write!(f, "trainer {}", if on { "on" } else { "off" }),
            TrainerAsk => write!(f, "trainer ask"),
        }
    }
}

impl Display for Effect {
    fn fmt(&self, f: &mut Formatter) -> fmt::Result {
        use Effect::*;
        match *self {
            Pickup(_) => write!(f, "pickup"),
            Return => write!(f, "return"),
            Drop => write!(f, "drop"),
            Offer => write!(f, "offer"),
            Recall => write!(f, "recall"),
            Sell => write!(f, "sell"),
            Bud => write!(f, "bud"),
            Refuse(r) => write!(f, "refuse {}", low(r)),
            Shake => write!(f, "shake"),
            Snap(_) => write!(f, "snap"),
            Unsnap => write!(f, "unsnap"),
            WarnNoUndo => write!(f, "warn-no-undo"),
            BenchHint => write!(f, "bench-hint"),
            OfferHint => write!(f, "offer-hint"),
            Preview(s) => write!(f, "preview {s}"),
            Clear(s) => write!(f, "clear {s}"),
            Recompute => write!(f, "recompute"),
            Gap(r) => write!(f, "gap row:{r}"),
            ClearGap => write!(f, "clear gap"),
            Rehearse(None) => write!(f, "rehearse on"),
            Rehearse(Some(s)) => write!(f, "rehearse on {s}"),
            RehearseOff => write!(f, "rehearse off"),
            Tip(u) => write!(f, "tip unit:{u}"),
            TipOff => write!(f, "tip off"),
            LedgeRed(r) => write!(f, "ledge-red row:{r}"),
            LedgeClear(r) => write!(f, "ledge-clear row:{r}"),
            Toll { row, .. } => write!(f, "toll row:{row}"),
            RageIcon(r) => write!(f, "rage-icon row:{r}"),
            Reverse { skip } => write!(f, "reverse{}", if skip { " skip" } else { "" }),
            Fly => write!(f, "fly"),
            AutoKeep => write!(f, "auto-keep"),
            AutoDiscard => write!(f, "auto-discard from-rules"),
            Lift => write!(f, "lift"),
            HandAway => write!(f, "hand-away"),
            HandBack => write!(f, "hand-back"),
            Banner => write!(f, "banner"),
            Menu(on) => write!(f, "menu {}", if on { "on" } else { "off" }),
            PanelOff => write!(f, "panel-off"),
            Wrench => write!(f, "wrench"),
            LedgeBreak(r) => write!(f, "ledge-break row:{r}"),
            RageLook(u) => write!(f, "rage-look unit:{u}"),
            ShardOnLand { tower, points } => write!(f, "shard-on-land tower:{} {points}", match tower { Tower::Upper => "up", Tower::Lower => "down", Tower::Main => "main" }),
            Tally { mine, foe, cross } => {
                if mine > 0 { write!(f, "tally mine {mine}")? } else { write!(f, "tally foe {foe}")? }
                if cross > 0 { write!(f, " cross") } else { Ok(()) }
            }
            LightOut { .. } => write!(f, "light-out"),
            Say(Word::ClearedByMe) => write!(f, "word cleared"),
            Say(Word::ClearedByFoe) => write!(f, "word cleared foe"),
            Say(Word::Level) => write!(f, "word level"),
            Diff(n) => write!(f, "diff {n}"),
            Sentence { line } => write!(f, "sentence{}", if line { " line" } else { "" }),
            Bonus(n) => write!(f, "bonus {n}"),
        }
    }
}
