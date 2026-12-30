//! All numbers of the rules in one place. Times are in steps (30 per second), distances in thousandths
//! of a cell, hit points and damage in points, rates and multipliers in permille.

use crate::board::Side;
use crate::codec_enum;

/// One value per star level.
pub type S5 = [i32; 5];

macro_rules! kinds {
    ($($v:ident = $id:literal, $zh:literal;)*) => {
        #[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
        #[repr(u8)]
        pub enum Kind { $($v),* }
        impl Kind {
            pub const ALL: [Kind; 46] = [$(Kind::$v),*];
            /// Id shared with the art files.
            pub fn id(self) -> &'static str { match self { $(Kind::$v => $id),* } }
            pub fn zh(self) -> &'static str { match self { $(Kind::$v => $zh),* } }
            pub fn from_id(id: &str) -> Option<Kind> { Kind::ALL.into_iter().find(|k| k.id() == id) }
        }
        codec_enum!(Kind { $($v),* });
    };
}

kinds! {
    Pea = "pea", "荚弩手";
    Nut = "nut", "核桃门神";
    Sunflower = "classic-sunflower", "聚光葵";
    MelonPult = "classic-melon-pult", "抛瓜匠";
    Frost = "frost", "霜铃花";
    Torchwood = "classic-torchwood", "炉心桩";
    Chomper = "classic-chomper", "吞花";
    Umbrella = "classic-umbrella-leaf", "伞盖叶";
    Vine = "snapping-vine", "绞藤";
    Starfruit = "classic-starfruit", "五角星果";
    Bloom = "bloom", "孢子菇";
    PotatoMine = "classic-potato-mine", "地雷薯";
    Normal = "normal", "梦游汉";
    Buckethead = "classic-buckethead", "铁桶汉";
    Gargantuar = "classic-gargantuar", "敲钟人";
    Digger = "classic-digger-zombie", "掘墓工";
    Catapult = "classic-catapult-zombie", "投棺手";
    Charger = "charger", "撞门汉";
    Newspaper = "classic-newspaper", "读报老头";
    Flag = "classic-flag-zombie", "旗手";
    Pogo = "classic-pogo-zombie", "弹簧客";
    Shield = "shield", "门板盾卫";
    Jack = "classic-jack-in-the-box", "惊吓匣";
    Yeti = "classic-zombie-yeti", "雪屋怪";
    // Append rather than renumbering existing cards in the binary codec.
    LanternBerry = "lantern-berry", "灯笼果";
    MothCatcher = "moth-catcher", "扑灯僵尸";
    StormIris = "storm-iris", "雷鸢花";
    FistRadish = "fist-radish", "拳套萝卜";
    DrumZombie = "drum-zombie", "战鼓僵尸";
    SickleZombie = "sickle-zombie", "月镰僵尸";
    PrismLotus = "prism-lotus", "棱镜莲";
    ThornPod = "thorn-pod", "刺壳豆";
    MistBell = "mist-bell", "雾铃兰";
    LanternGuard = "lantern-guard", "巡灯卫";
    FrostSmith = "frost-smith", "冰锤匠";
    BellRunner = "bell-runner", "响铃快递员";
    ChronoBloom = "chrono-bloom", "时序花";
    SnareVine = "snare-vine", "捕兽藤";
    HiveTree = "hive-tree", "蜂巢树";
    MirrorOrchid = "mirror-orchid", "镜面兰";
    VoidCap = "void-cap", "吞星菇";
    StitchDoc = "stitch-doc", "缝合医生";
    SwapMage = "swap-mage", "换位魔术师";
    PuppetMaster = "puppet-master", "寄生傀儡师";
    BlastEngineer = "blast-engineer", "爆破工程师";
    DirgeBard = "dirge-bard", "送葬乐师";
}

impl Kind {
    pub fn talented(self) -> bool {
        matches!(self, Kind::ChronoBloom | Kind::SnareVine | Kind::HiveTree | Kind::MirrorOrchid | Kind::VoidCap | Kind::StitchDoc | Kind::SwapMage | Kind::PuppetMaster | Kind::BlastEngineer | Kind::DirgeBard)
    }
    pub fn trio(self) -> bool { matches!(self, Kind::PrismLotus | Kind::ThornPod | Kind::MistBell | Kind::LanternGuard | Kind::FrostSmith | Kind::BellRunner) }
    pub fn skill(self) -> Skill {
        match self {
            k if k.talented() => Skill::Talent,
            Kind::Pea => Skill::HeavyShot { damage: [2000, 3000, 2000], half_width: 200, chip: 1000 },
            Kind::Nut => Skill::Bash { reach: 1500, damage: [3000, 4000, 5000], push: [1000, 2000, 2000], taunt_radius: [2000, 2500, 3000], taunt: [60, 60, 90], wall: [600, 1500], thorn: [1500, 2000] },
            Kind::Sunflower => Skill::SpotHeal { share: [400, 600, 800], now: 600, steps: 90, shield: 300, shield_steps: 150, hops: [2, 3], hop: [500, 600], hop_reach: 2500, raise: 500 },
            Kind::MelonPult => Skill::Melon { damage: [1800, 1800, 2000], radius: [1700, 1700, 2000], hop: 700, hop_reach: 3000, slice: 600 },
            Kind::Frost => Skill::Bell { reach: [3000, 4000, 4000], damage: [1500, 1500, 1600], freeze: [30, 45, 45], shatter: [1000, 1300], shard: 400, shard_reach: 1200 },
            Kind::Normal => Skill::Flail { steps: 90, every: 9, radius: 1000, damage: [800, 1000, 1200], walk: [0, 3000], drowsy: [400, 550], dream: 500 },
            Kind::Buckethead => Skill::Duck { steps: [60, 90], share: [600, 900], guard: 500, reach: [1800, 2400], vent: 2000, back: [400, 600], most: 10_000, push: 800 },
            Kind::Digger => Skill::Dig { steps: 36, damage: [1500, 1800, 1800], stun: [15, 20, 24], ring: [1400, 1700], push: 700, trip: 600 },
            Kind::Charger => Skill::Rush { damage: [2000, 2000, 1600], drive: [3000, 5000], daze: [30, 45], slam: 600 },
            Kind::Gargantuar => Skill::Toll { ahead: 1000, reach: [1600, 2800, 3800], damage: [1500, 750, 900], daze: [24, 24, 30], push: 1000 },
            Kind::Newspaper => Skill::Swat { reach: [1500, 1700, 2000], damage: [1400, 1800, 2200], push: 500, cut: [300, 400], ward: [4, 6] },
            Kind::Chomper => Skill::Fetch { reach: 3000, damage: [800, 1000, 1200], bone: [1200, 1500] },
            Kind::Catapult => Skill::Coffin { damage: [1200, 1300, 1400], radius: [1400, 1600, 1900], daze: [24, 30, 36], guest: 600, grip: 1800 },
            Kind::PotatoMine => Skill::Mine { count: [2, 4, 4], damage: [400, 250, 300] },
            k if k.trio() => Skill::Pulse,
            Kind::StormIris => Skill::Arc,
            Kind::FistRadish => Skill::Breaker,
            Kind::DrumZombie => Skill::Rally,
            Kind::SickleZombie => Skill::Crescent,
            Kind::LanternBerry => Skill::Flare { damage: [1650, 1900, 2200], radius: [1350, 1550, 1750] },
            Kind::MothCatcher => Skill::Net { shield: [160, 230, 310], reach: [1650, 1900, 2150] },
            _ => Skill::None,
        }
    }
    pub fn side(self) -> Side {
        if (self as u8) < Kind::Normal as u8 || matches!(self, Kind::LanternBerry | Kind::StormIris | Kind::FistRadish | Kind::PrismLotus | Kind::ThornPod | Kind::MistBell
            | Kind::ChronoBloom | Kind::SnareVine | Kind::HiveTree | Kind::MirrorOrchid | Kind::VoidCap) { Side::Plants } else { Side::Zombies }
    }
}

/// How a unit picks and reaches its targets.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Class {
    /// Straight shot at the nearest enemy, stopped by the first enemy body.
    Direct,
    /// Thrown over all bodies at the farthest enemy in range.
    Lob,
    Melee,
    /// Comes up behind the last enemy of its row.
    Flank,
    /// Works on touching friends.
    Support,
    /// Hurts everyone around it.
    Aura,
    /// Fixed directions, no aiming.
    Star,
    /// Goes off once.
    Bomb,
}

/// The one idea of each unit. Arrays hold the value per star.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Trait {
    Talent,
    Chain, Gauntlet, Drum, Reap,
    Prism, Thorns, Mist, Beacon, IceMaul, Express,
    Focus { per_hit: i32, max: S5 },
    Intercept { slow: S5 },
    Heal { amount: S5 },
    Splash { radius: S5 },
    Chill { slow: S5, ticks: i32 },
    Kindle { bonus: S5 },
    Devour { line: S5, heal: i32 },
    Canopy { damage: S5 },
    Drag { first: i32, every: i32, bind: S5 },
    FiveWays { pierce: S5 },
    Miasma { ground: S5 },
    Buried { arm: S5 },
    Rise { delay: i32, hp: S5 },
    Plate { armor: S5 },
    Hammer { splash: S5 },
    Tunnel { ticks: i32, stun: S5 },
    /// Stands still for `wait` steps, then runs.
    Ram { wait: i32, speed: i32, push: i32, crash_stun: i32, damage: S5 },
    Rage { below: i32, rate: i32, speed: i32, leech: S5 },
    Banner { bonus: S5 },
    Vault { stun: S5 },
    Cover { direct: S5 },
    Fuse { ticks: i32, haste: S5 },
    FirstTouch { radius: i32, freeze: S5 },
    CatchEmber { reach: S5 },
}

/// Skills from three stars on. Two values: three stars, four stars and up. Damage in permille of the attack.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Skill {
    Talent,
    Arc, Breaker, Rally, Crescent, Pulse,
    Flare { damage: [i32; 3], radius: [i32; 3] },
    Net { shield: [i32; 3], reach: [i32; 3] },
    /// Not built yet.
    None,
    /// A heavy shot through everybody. At four stars it bursts at the last enemy of its line and throws six chips to
    /// the sides, at five there are three such shots in a row. `damage` is per shot, by star from three on.
    HeavyShot { damage: [i32; 3], half_width: i32, chip: i32 },
    /// Knocks back what stands in front and makes everyone near attack this unit; by star from three on. From four stars on
    /// a hedge of thorns comes up `WALL_AHEAD` of him for `WALL_STEPS`: whoever walks into it takes `thorn` and is held,
    /// again every `WALL_BEAT` (values for four and five). `wall` is how far it reaches to each side.
    Bash { reach: i32, damage: [i32; 3], push: [i32; 3], taunt_radius: [i32; 3], taunt: [i32; 3], wall: [i32; 2], thorn: [i32; 2] },
    /// A beam of light falls on one touching friend and gives back `share` of his life, `now` of that at once and the rest over
    /// `steps`; by star from three on. From four stars on (values for four and five) the excess becomes a shield and the beam
    /// glides on to up to `hops` wounded friends, each within `hop_reach` of the one before, with `hop` of its force. At five
    /// stars it also raises one fallen friend a night with `raise` of his life.
    SpotHeal { share: [i32; 3], now: i32, steps: i32, shield: i32, shield_steps: i32, hops: [i32; 2], hop: [i32; 2], hop_reach: i32, raise: i32 },
    /// Cone that freezes. From four stars on the sound runs out to `reach`, waits there and comes back: whoever is still
    /// frozen then is shattered (`shatter`, for four and five stars) and throws ice (`shard`) at friends within
    /// `shard_reach`. At five stars it is a full circle that leaves ice on the ground. By star from three on.
    Bell { reach: [i32; 3], damage: [i32; 3], freeze: [i32; 3], shatter: [i32; 2], shard: i32, shard_reach: i32 },
    /// Hits everyone around it again and again, by star from three on; at four stars while walking. From four stars on (values
    /// for four and five) the pillow bursts: whoever it meets grows `drowsy`, and after the last swing a small sleepwalker with
    /// `dream` of his life stands up beside him, at five stars two; that last swing then puts everybody to sleep.
    Flail { steps: i32, every: i32, radius: i32, damage: [i32; 3], walk: [i32; 2], drowsy: [i32; 2], dream: i32 },
    /// Pulls his head in: straight shots from the front fly back with `share` of their force and of every other blow from
    /// there only `guard` gets through. From four stars on (values for four and five) he saves up what he is dealt and lets
    /// it out as a ring of steam when he comes up: `vent` of his attack plus `back` of what he has saved, at most `most` of
    /// his attack. At five stars the friend right behind him is covered as well and the steam throws everybody back.
    Duck { steps: [i32; 2], share: [i32; 2], guard: i32, reach: [i32; 2], vent: i32, back: [i32; 2], most: i32, push: i32 },
    /// Tunnels to another victim's back; `damage` and `stun` by star from three on. From four stars on (values for four and
    /// five) he comes up like a geyser and throws over everybody within `ring`, and the way he dug falls in: whoever stands
    /// on the trench is tripped once (`trip`) and slowed. At five stars he dives again at once to a second victim.
    Dig { steps: i32, damage: [i32; 3], stun: [i32; 3], ring: [i32; 2], push: i32, trip: i32 },
    /// Runs up to eight cells. Three stars: the first body flies two cells back. From four stars on (values for four and
    /// five) it does not stop: everybody it meets is driven along for `drive`, then all are dazed. Five stars end in a slam.
    Rush { damage: [i32; 3], drive: [i32; 2], daze: [i32; 2], slam: i32 },
    /// One big melon over all heads. At four stars it bounces on to a second and a third enemy, each time with `hop` of the
    /// force before; at five every landing also throws slices at the enemies around. By star from three on.
    Melon { damage: [i32; 3], radius: [i32; 3], hop: i32, hop_reach: i32, slice: i32 },
    /// Sets the bell down `ahead` of him; everybody within `reach` is struck and dazed. Values for three, four and five
    /// stars. From four on the ground carries it outwards in `TOLL_WAVES` rings, one after the other, and each of them
    /// strikes (`damage` is per ring). At five stars the last ring throws everybody back by `push`.
    Toll { ahead: i32, reach: [i32; 3], damage: [i32; 3], daze: [i32; 3], push: i32 },
    /// Rolls his paper up and sweeps the half circle in front of him, at five stars the whole circle; by star from three on. From
    /// four stars on (values for four and five) the torn scraps stay in the air around him for `SCRAP_STEPS`: every `SCRAP_BEAT`
    /// they `cut` everybody within `SCRAP_REACH`, and they catch up to `ward` plain straight shots meant for him.
    Swat { reach: [i32; 3], damage: [i32; 3], push: i32, cut: [i32; 2], ward: [i32; 2] },
    /// His next blast throws `count` small mines (by star from three on) onto the cells around him, each worth `damage`. They lie
    /// there until somebody steps on them. From four stars on one of them sets off the others, one after the other.
    Mine { count: [i32; 3], damage: [i32; 3] },
    /// His neck shoots out up to `reach` and fetches the weakest enemy; by star from three on. From four stars on (values for four
    /// and five) the bones of everybody he has chewed up fly out again, straight through a whole line (`bone`).
    Fetch { reach: i32, damage: [i32; 3], bone: [i32; 2] },
    /// One big coffin over all heads that dazes everybody within `radius`; by star from three on. From four stars on its lid flies
    /// off and a small sleepwalker with `guest` of his life sits up: whoever is within `grip` of him has to deal with him first.
    Coffin { damage: [i32; 3], radius: [i32; 3], daze: [i32; 3], guest: i32, grip: i32 },
}

/// The coffin thrower: steps a coffin is in the air, how much later the second one of five stars comes down, how close is too close
/// for the machine, how long a plain coffin pins its victim, and how long the one who climbs out clings to those around.
pub const COFFIN_FLIGHT: i32 = 34;
pub const COFFIN_SECOND: i32 = 8;
pub const COFFIN_CLOSE: i32 = 1800;
pub const COFFIN_PIN: S5 = [12, 15, 15, 18, 18];
pub const COFFIN_GRIP: i32 = 90;
/// His ultimate: the steps at which the coffins of the line leave the machine, faster and faster, and the giant after them; how long
/// they fly, and how long the line is.
pub const ZIP_AT: [i32; 11] = [6, 22, 36, 48, 58, 66, 73, 79, 84, 88, 92];
pub const ZIP_LAST: i32 = 108;
pub const ZIP_FLIGHT: [i32; 2] = [22, 30];
pub const ZIP_LONG: i32 = 5000;

/// The reader's scraps of paper: how long they whirl around him, the steps between two cuts, and how far they reach at four and five
/// stars. His ultimate: the steps at which the blades of paper leave his hand, faster and faster; the steps of the last great cut
/// (when it is announced, when it falls), how far it goes and the cosine of half its width in permille.
pub const SCRAP_STEPS: i32 = 90;
pub const SCRAP_BEAT: i32 = 15;
pub const SCRAP_REACH: [i32; 2] = [1300, 1600];
pub const SLASHES: [i32; 14] = [6, 21, 35, 48, 60, 71, 81, 90, 98, 105, 111, 117, 122, 127];
pub const RIP_AT: [i32; 2] = [134, 144];
pub const RIP_REACH: i32 = 4500;
pub const RIP_COS: i64 = 643;

/// The potato mine: steps he sits dizzy on the ground after a blast and steps he needs to dig in, what gets through to him in the
/// ground (permille), and the energy a blast gives.
pub const MINE_OUT: i32 = 75;
pub const MINE_DIG: i32 = 30;
pub const MINE_COVER: i32 = 500;
pub const MINE_GAIN: i32 = 2500;
/// His small mines: steps they fly, and how near somebody has to come; that is also how far they reach, to the edge of a body.
pub const MINELET_FLIGHT: i32 = 14;
pub const MINELET_REACH: i32 = 900;
/// The crater of five stars: how far, how slow in permille, how long.
pub const CRATER_REACH: i32 = 1900;
pub const CRATER_SLOW: i32 = 500;
pub const CRATER_STEPS: i32 = 90;
/// His ultimate: steps he swells, steps of the leap, how fast the wave runs outwards (thousandths of a cell per step) and how far.
pub const SWELL_STEPS: i32 = 48;
pub const SWELL_LEAP: i32 = 18;
pub const SWELL_SPEED: i32 = 267;
pub const SWELL_REACH: i32 = 4500;

/// The chomper: steps he chews (every step counts twice in the light), steps he waits for a second one at five stars, and the most
/// bones he spits out at once. His ultimate: steps until his mouth is open, steps he draws them in, steps after the bite, how far
/// it draws and the cosine of half its width in permille.
pub const CHEW_STEPS: i32 = 90;
pub const SECOND_STEPS: i32 = 60;
pub const BONES: usize = 3;
pub const GAPE_STEPS: i32 = 16;
pub const GAPE_SUCK: i32 = 60;
pub const GAPE_SHUT: i32 = 14;
pub const GAPE_REACH: i32 = 5500;
pub const GAPE_COS: i64 = 766;

/// Rings of the bell ringer's skill from four stars on, the steps between two of them, and how fast they run outwards
/// (thousandths of a cell per step).
pub const TOLL_WAVES: i32 = 3;
pub const TOLL_GAP: i32 = 9;
pub const TOLL_SPEED: i32 = 200;

/// The gravedigger's trench from four stars on: steps it stays once he is up, half its width, its slow in permille, how long
/// it holds whoever stumbles into it, and the steps he needs at five stars to dive again.
pub const TRENCH_STEPS: i32 = 90;
pub const TRENCH_HALF: i32 = 400;
pub const TRENCH_SLOW: i32 = 500;
pub const TRENCH_TRIP: i32 = 12;
pub const DIVE_AGAIN: i32 = 12;

/// The sleepwalker: steps somebody stays drowsy, steps the last swing of five stars puts to sleep, and how many of his side may
/// be on the field for him to dream up another one.
pub const DROWSY_STEPS: i32 = 60;
pub const SLUMBER: i32 = 36;
pub const DREAM_CROWD: usize = 10;
/// His ultimate: steps he rides the bed, how far around it somebody is run over, and the reach of the blow with which it breaks.
pub const BED_STEPS: i32 = 150;
pub const BED_REACH: i32 = 1000;
pub const BED_BLAST: i32 = 2500;

/// The gravedigger's ultimate: steps he digs after the mouse, steps until the ground behind him falls in, how far to each side,
/// the steps between two noted points of his way, and the reach of the blow with which he comes up.
pub const MOLE_STEPS: i32 = 150;
pub const MOLE_LATE: i32 = 24;
pub const MOLE_HALF: i32 = 900;
pub const MOLE_NOTE: i32 = 3;
pub const MOLE_BLAST: i32 = 2500;

/// The walnut's hedge of thorns: how long it stands, how far in front of him, half its depth, and the steps between two pricks.
pub const WALL_STEPS: i32 = 90;
pub const WALL_AHEAD: i32 = 1400;
pub const WALL_DEEP: i32 = 250;
pub const WALL_BEAT: i32 = 30;

/// The walnut's ultimate: steps he rolls, how far around him he meets somebody, what every kill adds to that (`ROLL_MOST`
/// times at most), and the reach of the blow at the end.
pub const ROLL_STEPS: i32 = 180;
pub const ROLL_REACH: i32 = 900;
pub const ROLL_GROW: i32 = 100;
pub const ROLL_MOST: i32 = 6;
pub const ROLL_SLAM: i32 = 2500;

/// The sunflower's beam: steps it needs from one friend to the next. Her ultimate: steps the big beam stays, how far around its
/// middle it reaches, and the steps between two beats of it.
pub const GLIDE_GAP: i32 = 9;
pub const BEAM_STEPS: i32 = 180;
pub const BEAM_REACH: i32 = 1500;
pub const BEAM_BEAT: i32 = 6;

/// The frost bell from four stars on: how fast its sound runs (thousandths of a cell per step), how long it waits at the
/// edge, and how long the ice of five stars stays once the sound has reached the edge, with its slow in permille.
pub const PEAL_SPEED: i32 = 250;
pub const PEAL_TURN: i32 = 8;
pub const ICE_STEPS: i32 = 90;
pub const ICE_SLOW: i32 = 500;
/// Steps of the way out.
pub const fn peal_out(reach: i32) -> i32 {
    (reach + PEAL_SPEED - 1) / PEAL_SPEED
}
/// Steps from the blow of the bell until its sound is back.
pub const fn peal_steps(reach: i32) -> i32 {
    2 * peal_out(reach) + PEAL_TURN
}

/// One of the three blows of the bell ringer's ultimate. Steps count from the end of the entrance, lengths in
/// thousandths of a cell, damage in permille of the ultimate's strength.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BellBlow {
    pub at: i32,
    pub windup: i32,
    pub reach: i32,
    pub damage: i32,
    pub daze: i32,
    pub push: i32,
}
/// How far in front of him the bell comes down in his ultimate.
pub const BELL_AHEAD: i32 = 1800;
pub const BELL_BLOWS: [BellBlow; 3] = [
    BellBlow { at: 20, windup: 19, reach: 1700, damage: 300, daze: 20, push: 0 },
    BellBlow { at: 56, windup: 20, reach: 2500, damage: 400, daze: 20, push: 0 },
    BellBlow { at: 94, windup: 22, reach: 3400, damage: 700, daze: 30, push: 1500 },
];

/// The ultimate of the bucket man: three times the tub hangs over the mouse for `TUB_AIM` steps, comes down and holds
/// everybody within `TUB_REACH` for `TUB_HOLD` steps. Damage in permille of the ultimate's strength.
pub const TUB_ROUNDS: i32 = 3;
pub const TUB_AIM: i32 = 16;
pub const TUB_HOLD: i32 = 32;
pub const TUB_REACH: i32 = 1600;
pub const TUB_SLAM: i32 = 2000;
pub const TUB_SHAKE: i32 = 1600;
pub const TUB_SHAKES: i32 = 4;
pub const TUB_VENT: i32 = 3000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct UnitDef {
    pub kind: Kind,
    pub cost: i32,
    pub class: Class,
    pub hp: i32,
    pub atk: i32,
    /// Steps between two attacks.
    pub interval: i32,
    /// Steps from the start of an attack to its effect.
    pub windup: i32,
    pub range: i32,
    /// Thousandths of a cell per second; 0 for plants.
    pub speed: i32,
    pub special: Trait,
}

/// How a zombie goes on when nobody is left ahead in its row.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum March {
    /// The rule on five rows, kept for comparison: walk on until deeper than the last enemy of the neighbouring
    /// rows, then turn on it.
    PastNeighbours,
    /// Test variant: walk on until deeper than every enemy.
    PastAll,
    /// Test variant: turn to the nearest enemy at once.
    TurnAtOnce,
    /// The rule: walk just over the line, then turn to the nearest enemy.
    TurnAtLine,
}

/// What happens to a zombie that walks over the line between plant columns 2 and 3.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Crossing {
    Nothing,
    /// It attacks faster for the rest of the night.
    Frenzy,
    /// It strikes the tower of its row at once.
    Strike,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Rules {
    pub damage: crate::balance::DamagePlan,
    pub tactics: crate::tactics::Config,
    pub units: [UnitDef; Kind::ALL.len()],
    pub star_hp: S5,
    pub star_atk: S5,
    pub march: March,
    pub intercept: bool,
    pub crossing: Crossing,
    /// Tower damage per star for `Crossing::Strike`.
    pub line_damage: i32,
    /// Attack pace in permille for `Crossing::Frenzy`.
    pub frenzy: i32,
    /// Upper limit of all attack pace boosts together.
    pub rate_cap: i32,
    /// Walking pace in permille while no plant is within `rush_range`; 1000 switches the rule off.
    pub rush: i32,
    pub rush_range: i32,
    /// How far past the last enemy a marching zombie goes before it turns.
    pub march_past: i32,
    pub body: i32,
    pub shot_speed: i32,
    /// Steps a thrown shot is in the air.
    pub lob_time: i32,
    pub back_bonus: i32,
    /// Assassins: extra damage from behind, and the cover of earth (share of hit points, steps) when they come up.
    pub flank_bonus: i32,
    pub flank_cover: i32,
    pub flank_steps: i32,
    pub bait_range: i32,
    /// A light also points at the enemy closest to its centre, who is then attacked first.
    pub mark: bool,
    /// Comparison with older figures: zombies that have turned run to a lit plant from anywhere, not from
    /// `bait_range` only.
    pub chase: bool,
    /// Which sides' lights point at enemies.
    pub mark_sides: [bool; 2],
    /// How much closer to the centre of the light another enemy must be to be pointed at instead.
    pub point_margin: i32,
    pub push_speed: i32,
    pub light_speed: i32,
    pub light_radius: i32,
    pub light_per_tower: i32,
    pub lit_rate: i32,
    pub lit_guard: i32,
    /// Damage dealt by a lit unit, and damage taken by the enemy the light points at, in permille.
    pub lit_power: i32,
    pub mark_hurt: i32,
    /// Steps of being pointed at without a break until the damage taken has grown from `mark_hurt` to `expose_hurt`.
    pub expose_steps: i32,
    pub expose_hurt: i32,
    /// Lights of the side towers: size, wandering speed, steps the main light must hold somebody until they come and how long
    /// it may slip off him, steps of their flight, steps they are dark after a flare.
    pub beam_radius: i32,
    pub beam_speed: i32,
    pub lock_steps: i32,
    pub lock_slip: i32,
    pub beam_fly: i32,
    pub beam_out: i32,
    /// What each of them adds, in permille: damage taken by an enemy it passes over or has locked on to, attack pace of a
    /// friend under it, and protection of a friend it has locked on to.
    pub beam_hurt: i32,
    pub beam_lock_hurt: i32,
    pub beam_rate: i32,
    pub beam_guard: i32,
    /// Flare of a side tower: how long, shield for friends (permille of hit points), slow for enemies.
    pub flare_steps: i32,
    pub flare_shield: i32,
    pub flare_slow: i32,
    pub lit_charge: i32,
    pub light_out: i32,
    pub ace_dead_rate: i32,
    pub dawn: i32,
    pub dawn_loss: i32,
    /// Skills and ultimates; off only for comparisons with older figures.
    pub skills: bool,
    pub ults: bool,
    /// Damage of each kind's skill in permille of the table in `Kind::skill`.
    pub skill_power: [i32; Kind::ALL.len()],
    /// Hit points and armour of everybody in permille: longer fights, in which skills weigh more than plain attacks.
    pub tough: i32,
    /// Extra hit points and armour of the zombies on top, in permille: what keeps the two sides even.
    pub zombie_tough: i32,
    /// The same again by star: the two sides do not gain alike from every star.
    pub zombie_star: S5,
    /// Ultimates in permille of the attack at one star.
    pub ult_power: i32,
    /// Diagnosis: kinds whose four-star units charge and fire like three-star ones.
    pub plain: Vec<Kind>,
    /// Diagnosis: kinds whose skill the bots never release by hand.
    pub idle: Vec<Kind>,
    /// Diagnosis: kinds that never fill their energy.
    pub mute: Vec<Kind>,
    /// Keeps wind-ups within what the animations can follow.
    pub windup_clamp: bool,
    /// Hundredths of energy: full, per attack, per whole life lost.
    pub energy_full: i32,
    pub energy_hit: i32,
    /// Per step while standing on the field, for everyone alike.
    pub energy_tick: i32,
    /// The same for four stars and up.
    pub energy_four: i32,
    /// For a charger that rams somebody.
    pub energy_ram: i32,
    /// What a unit of four stars and up starts the night with.
    pub energy_start: i32,
    /// The computer heals below this share of hit points, in permille.
    pub heal_below: i32,
    pub energy_life: i32,
    /// Steps from the start of a skill to its effect, and how long a four-star skill waits for the player.
    pub cast_time: i32,
    pub cast_wait: i32,
    /// Longest time the player may hold a skill back by aiming.
    pub hold_max: i32,
    /// Ultimate: steps until ready (a lit step counts 1.25), wait for the player, entrance.
    pub ult_ready: i32,
    pub ult_wait: i32,
    pub ult_intro: i32,
    pub ult_slow: i32,
    /// Steps without input after which the stand-in takes the wheel back.
    pub ult_idle: i32,
    /// Slingshot: flight per step, steps it halts at every body, and whether the killed fall only when they land.
    pub sling_speed: i32,
    pub sling_pause: i32,
    pub sling_late: bool,
    pub control_window: i32,
    pub control_max: i32,
    /// Light gained per night, nights 9 and later share the last value.
    pub night_light: [i32; 9],
    pub night_cap: [u8; 9],
    /// Unspent light that may be carried over.
    pub light_kept: i32,
    /// Empty outside an isolated workbench session. Never part of a published profile.
    pub rehearsal: Vec<crate::battle::arena::Control>,
    /// Extra light after 0, 1, 2 or more nights in a row with a negative score.
    pub catch_up: [i32; 3],
    /// Crystals for whoever loses a side tower.
    pub tower_crystals: u8,
    /// Nights from which cards come with two and with three stars.
    pub card_nights: [u8; 2],
    pub hand_limit: usize,
    pub last_night: u8,
    /// From this night on every night hits the towers this much harder (permille), so that a long match comes to its end.
    pub deep_night: u8,
    pub deep_step: i32,
    /// Hit points of a bud in permille of the four-star unit, and what each earlier tearing adds.
    pub bud_hp: i32,
    pub bud_regrow: i32,
    /// A bud is safe once it has lasted this long, by how often it was torn down before. False: it must live to the
    /// end of the night.
    pub bud_timed: bool,
    pub bud_time: [i32; 3],
    /// Light for the enemy of a candidate that fell before its time.
    pub torn_light: i32,
    /// Steps of the reveal and of the blow at the towers.
    pub reveal: i32,
    pub settle: i32,
}

/// First star, then the value from two stars on.
const fn up(a: i32, b: i32) -> S5 {
    [a, b, b, b, b]
}

/// From three stars on the brief gives no values for these two; they grow with the hit points.
const SUNFLOWER: S5 = [34, 51, 75, 105, 204];
const PLATE: S5 = [650, 1000, 1467, 2067, 4000];

#[allow(clippy::too_many_arguments)]
const fn unit(kind: Kind, cost: i32, class: Class, hp: i32, atk: i32, interval: i32, windup: i32, range: i32, speed: i32, special: Trait) -> UnitDef {
    UnitDef { kind, cost, class, hp, atk, interval, windup, range, speed, special }
}

use Class::*;
use Kind::*;
use Trait::*;

#[rustfmt::skip]
const UNITS: [UnitDef; Kind::ALL.len()] = [
    //   kind       cost class     hp   atk  every wind range speed
    unit(Pea,        3, Direct,   360, 100,  27, 10, 6000,    0, Focus { per_hit: 40, max: up(400, 600) }),
    unit(Nut,        3, Melee,   1200,  60,  48, 12, 1500,    0, Intercept { slow: up(0, 150) }),
    unit(Sunflower,  2, Support,  400,   0,  30, 10, 1500,    0, Heal { amount: SUNFLOWER }),
    unit(MelonPult,  5, Lob,      560, 170,  72, 15, 8000,    0, Splash { radius: up(1200, 1400) }),
    unit(Frost,      3, Direct,   400,  55,  33, 10, 5500,    0, Chill { slow: up(300, 400), ticks: 60 }),
    unit(Torchwood,  3, Melee,    800,  18,  36, 10, 1200,    0, Kindle { bonus: up(450, 650) }),
    unit(Chomper,    4, Melee,    640, 240,  72, 12, 1500,    0, Devour { line: up(300, 400), heal: 250 }),
    unit(Umbrella,   2, Melee,    560,  10,  36, 10, 1200,    0, Canopy { damage: up(0, 80) }),
    unit(Vine,       4, Melee,    640,  72,  36, 10, 1400,    0, Drag { first: 60, every: 240, bind: up(0, 30) }),
    unit(Starfruit,  4, Star,     460, 140,  36, 10, 7000,    0, FiveWays { pierce: up(0, 1) }),
    unit(Bloom,      3, Aura,     540,  19,  15,  6, 1600,    0, Miasma { ground: up(150, 240) }),
    unit(PotatoMine, 2, Bomb,     320, 300,   0, 10, 1300,    0, Buried { arm: up(90, 60) }),
    unit(Normal,     2, Melee,    420,  45,  33, 10, 1100, 1100, Rise { delay: 30, hp: up(400, 600) }),
    unit(Buckethead, 3, Melee,   1000,  25,  39, 12, 1100,  900, Plate { armor: PLATE }),
    unit(Gargantuar, 5, Melee,   2000, 230,  78, 18, 1400,  600, Hammer { splash: up(1000, 1300) }),
    unit(Digger,     3, Flank,    460, 130,  30, 10, 1100, 1000, Tunnel { ticks: 60, stun: up(18, 24) }),
    unit(Catapult,   5, Lob,      560, 300, 105, 20, 9500,  450, Splash { radius: up(700, 800) }),
    unit(Charger,    3, Melee,    680, 150,  33, 10, 1100, 1050, Ram { wait: 75, speed: 3500, push: 2000, crash_stun: 24, damage: up(0, 120) }),
    unit(Newspaper,  4, Melee,    680,  90,  30, 10, 1100,  950, Rage { below: 600, rate: 1700, speed: 1800, leech: up(0, 150) }),
    unit(Flag,       2, Melee,    440,  24,  36, 10, 1100, 1000, Banner { bonus: up(200, 300) }),
    unit(Pogo,       3, Melee,    480,  95,  36, 10, 1100, 1100, Vault { stun: up(0, 18) }),
    unit(Shield,     3, Melee,   1300,  17,  42, 12, 1100,  700, Cover { direct: up(600, 750) }),
    unit(Jack,       3, Bomb,     420, 340,   0,  6, 1500, 1200, Fuse { ticks: 180, haste: up(0, 400) }),
    unit(Yeti,       4, Melee,   1200,  90,  45, 12, 1200,  700, FirstTouch { radius: 1500, freeze: up(36, 48) }),
    unit(LanternBerry, 3, Lob,   380, 115,  45, 15, 6800,    0, Splash { radius: up(950, 1100) }),
    unit(MothCatcher, 3, Melee,  650,  82,  42, 22, 1450,  900, CatchEmber { reach: up(1400, 1650) }),
    unit(StormIris,   4, Direct,  395,  92,  40, 12, 5800,    0, Chain),
    unit(FistRadish,  2, Melee,   790, 103,  32, 12, 1550,    0, Gauntlet),
    unit(DrumZombie,  3, Melee,   760,  68,  41, 12, 1350,  950, Drum),
    unit(SickleZombie,4, Melee,   690,  83,  36, 12, 1450, 1150, Reap),
    unit(PrismLotus,   4, Direct,   380, 100,  45, 12, 6500,    0, Prism),
    unit(ThornPod,     3, Melee,    940,  65,  39, 12, 1350,    0, Thorns),
    unit(MistBell,     3, Support,  410,   0,  42, 12, 2150,    0, Mist),
    unit(LanternGuard, 3, Melee,    980,  65,  45, 12, 1250,  850, Beacon),
    unit(FrostSmith,   4, Melee,    775, 128,  53, 12, 1400,  920, IceMaul),
    unit(BellRunner,   2, Melee,    380,  53,  30, 12, 1100, 1850, Express),
    unit(ChronoBloom,   4, Direct,  425,  57, 36, 12, 5600,    0, Talent),
    unit(SnareVine,     3, Melee,   860,  69, 42, 12, 3000,    0, Talent),
    unit(HiveTree,      4, Direct,  547,  90, 35, 12, 6600,    0, Talent),
    unit(MirrorOrchid,  4, Direct,  520,  76, 36, 12, 4800,    0, Talent),
    unit(VoidCap,       4, Direct,  760,  98, 49, 12, 6000,    0, Talent),
    unit(StitchDoc,     4, Direct,  640,  62, 36, 12, 5000,  875, Talent),
    unit(SwapMage,      3, Direct,  615,  68, 35, 12, 5000,  975, Talent),
    unit(PuppetMaster,  4, Direct,  570,  52, 32, 12, 4900,  955, Talent),
    unit(BlastEngineer, 5, Lob,     650, 126, 49, 12, 5500,  810, Talent),
    unit(DirgeBard,     3, Melee,   800,  88, 40, 12, 3400, 1075, Talent),
];

/// Radius of the player-directed rain and net sweeps, in thousandths of a cell.
pub const RAIN_RADIUS: i32 = 1350;
pub const NET_RADIUS: i32 = 1950;

/// Skill strength by kind.
const SKILL_POWER: [i32; Kind::ALL.len()] = {
    let mut p = [1800; Kind::ALL.len()];
    let mut k = 0;
    while k < Kind::Normal as usize {
        p[k] = 1500;
        k += 1;
    }
    // His plain blow is strong enough to fell a gravedigger; the skill counts from it.
    p[Kind::Nut as usize] = 500;
    p[Kind::LanternBerry as usize] = 1500;
    p[Kind::StormIris as usize] = 1500;
    p[Kind::FistRadish as usize] = 1500;
    p[Kind::PrismLotus as usize] = 1500;
    p[Kind::ThornPod as usize] = 1500;
    p[Kind::MistBell as usize] = 1500;
    p[Kind::ChronoBloom as usize] = 1500;
    p[Kind::SnareVine as usize] = 1500;
    p[Kind::HiveTree as usize] = 1500;
    p[Kind::MirrorOrchid as usize] = 1500;
    p[Kind::VoidCap as usize] = 1500;
    p
};

impl Default for Rules {
    fn default() -> Rules {
        Rules {
            damage: Default::default(),
            tactics: Default::default(),
            units: UNITS,
            star_hp: [1000, 1500, 2200, 3100, 6000],
            star_atk: [1000, 1400, 1900, 2600, 5000],
            march: March::TurnAtLine,
            intercept: true,
            crossing: Crossing::Frenzy,
            line_damage: 1,
            frenzy: 1600,
            rate_cap: 2500,
            // Off in the version for the first playable build; the brief allows 2000.
            rush: 1000,
            rush_range: 2500,
            march_past: 500,
            body: 400,
            shot_speed: 12_000,
            lob_time: 24,
            back_bonus: 400,
            flank_bonus: 1000,
            flank_cover: 600,
            flank_steps: 120,
            bait_range: 1500,
            mark: true,
            chase: false,
            mark_sides: [true; 2],
            point_margin: 250,
            push_speed: 10_000,
            light_speed: 7000,
            light_radius: 900,
            light_per_tower: 100,
            lit_rate: 1500,
            lit_guard: 750,
            lit_power: 1300,
            mark_hurt: 1250,
            expose_steps: 90,
            expose_hurt: 1600,
            beam_radius: 800,
            beam_speed: 2000,
            lock_steps: 90,
            lock_slip: 15,
            beam_fly: 60,
            beam_out: 240,
            beam_hurt: 150,
            beam_lock_hurt: 350,
            beam_rate: 150,
            beam_guard: 100,
            flare_steps: 120,
            flare_shield: 200,
            flare_slow: 400,
            lit_charge: 1500,
            light_out: 60,
            // Somebody else takes the light over; nobody is slowed.
            ace_dead_rate: 1000,
            dawn: 1500,
            dawn_loss: 50,
            skills: true,
            ults: true,
            skill_power: SKILL_POWER,
            tough: 2700,
            zombie_tough: 1000,
            zombie_star: [740, 720, 480, 445, 775],
            ult_power: 8000,
            plain: Vec::new(),
            idle: Vec::new(),
            mute: Vec::new(),
            windup_clamp: true,
            energy_full: 10_000,
            energy_hit: 0,
            energy_tick: 40,
            energy_four: 55,
            energy_ram: 5000,
            energy_start: 0,
            heal_below: 850,
            energy_life: 0,
            cast_time: 15,
            cast_wait: 1,
            hold_max: 120,
            ult_ready: 150,
            ult_wait: 1,
            ult_intro: 24,
            ult_slow: 350,
            ult_idle: 45,
            sling_speed: 9000,
            sling_pause: 5,
            sling_late: true,
            control_window: 180,
            control_max: 60,
            night_light: [8, 7, 8, 9, 9, 10, 10, 11, 11],
            night_cap: [3, 4, 5, 6, 7, 8, 9, 10, 10],
            light_kept: i32::MAX,
            rehearsal: Vec::new(),
            catch_up: [0, 1, 2],
            tower_crystals: 2,
            card_nights: [4, 8],
            hand_limit: 6,
            last_night: 30,
            deep_night: 18,
            deep_step: 250,
            bud_hp: 1500,
            bud_regrow: 250,
            bud_timed: true,
            bud_time: [420, 240, 150],
            torn_light: 0,
            reveal: 75,
            settle: 60,
        }
    }
}

impl Rules {
    /// Fixed plain numbers for tests of the mechanics, so that balancing does not disturb them.
    #[cfg(test)]
    pub fn flat() -> Rules {
        let mut r = Rules { tough: 1000, zombie_tough: 1000, zombie_star: [1000; 5], lit_power: 1000, mark_hurt: 1000, expose_hurt: 1000, beam_hurt: 0, beam_lock_hurt: 0, beam_rate: 0, beam_guard: 0, skill_power: [1000; Kind::ALL.len()], ult_power: 5000, dawn: 750, last_night: 12, ..Rules::default() };
        r.units[Kind::Pea as usize].atk = 93;
        r.units[Kind::Nut as usize].atk = 15;
        r.units[Kind::Charger as usize].atk = 150;
        r
    }
    /// Damage taken by somebody the enemy's light points at, or has just left, in permille.
    pub fn hurt_by_light(&self, marked: bool, exposed: i32) -> i32 {
        let from = if marked { self.mark_hurt } else { 1000 };
        from + (self.expose_hurt - from) * exposed.min(self.expose_steps) / self.expose_steps.max(1)
    }
    /// Radius in thousandths of a cell. One growth step at nights 4 and 8,
    /// the same nights on which incoming cards gain a star.
    pub fn light_radius_at(&self, night: u8, side_towers: u8) -> i32 {
        self.light_radius + self.light_per_tower * i32::from(side_towers) + 200 * self.light_tier(night)
    }
    pub fn beam_radius_at(&self, night: u8) -> i32 {
        self.beam_radius + 150 * self.light_tier(night)
    }
    /// Larger formations focus more fire and the approach is longer. Offset that
    /// only as the tower lights grow. Five-star ultimates need less help.
    pub fn march_bonus(&self, night: u8, star: u8) -> i32 {
        self.light_tier(night) * match star { 3 | 4 => 200, 5 => 100, _ => 0 }
    }
    fn light_tier(&self, night: u8) -> i32 {
        self.card_nights.iter().filter(|&&n| night >= n).count() as i32
    }
    pub fn unit(&self, k: Kind) -> &UnitDef {
        &self.units[k as usize]
    }
    /// Overrides one number by name, e.g. `pea.hp=500` or `lit_rate=1400`. For experiments on the command line.
    pub fn set(&mut self, expr: &str) -> Result<(), String> {
        let bad = || format!("cannot set {expr}");
        let (key, val) = expr.split_once('=').ok_or_else(bad)?;
        match (key, val) {
            ("damage", spec) => self.damage = crate::balance::DamagePlan::parse(spec)?,
            ("march", "neighbours") => self.march = March::PastNeighbours,
            ("march", "all") => self.march = March::PastAll,
            ("march", "at-once") => self.march = March::TurnAtOnce,
            ("march", "line") => self.march = March::TurnAtLine,
            // Diagnosis: a flat star table, or the same star growth for everyone.
            ("stars", v) => {
                let v: i32 = v.parse().map_err(|_| bad())?;
                for k in 0..5 {
                    self.star_atk[k] = 1000 + (self.star_atk[k] - 1000) * v / 1000;
                    self.star_hp[k] = 1000 + (self.star_hp[k] - 1000) * v / 1000;
                }
            }
            ("zombie_star", v) => {
                for (slot, n) in self.zombie_star.iter_mut().zip(v.split(',')) {
                    *slot = n.parse().map_err(|_| bad())?;
                }
            }
            ("tower_crystals", v) => self.tower_crystals = v.parse().map_err(|_| bad())?,
            ("catch_up", v) => {
                for (slot, n) in self.catch_up.iter_mut().zip(v.split(',')) {
                    *slot = n.parse().map_err(|_| bad())?;
                }
            }
            ("caps", v) => {
                for (slot, n) in self.night_cap.iter_mut().zip(v.split(',')) {
                    *slot = n.parse().map_err(|_| bad())?;
                }
            }
            ("lights", v) => {
                for (slot, n) in self.night_light.iter_mut().zip(v.split(',')) {
                    *slot = n.parse().map_err(|_| bad())?;
                }
            }
            ("cards", v) => {
                for (slot, n) in self.card_nights.iter_mut().zip(v.split(',')) {
                    *slot = n.parse().map_err(|_| bad())?;
                }
            }
            ("early_cap", v) => {
                let v: u8 = v.parse().map_err(|_| bad())?;
                self.night_cap.iter_mut().for_each(|c| *c = (*c).max(v));
            }
            ("early_light", v) => {
                let v: i32 = v.parse().map_err(|_| bad())?;
                self.night_light[0] += v;
            }
            ("bud", v) => {
                self.bud_timed = v != "night";
                // `bud=timed` or the seconds, e.g. `bud=14,10,6`.
                for (slot, n) in self.bud_time.iter_mut().zip(v.split(',')).filter(|x| x.1.parse::<i32>().is_ok()) {
                    *slot = n.parse::<i32>().map_err(|_| bad())? * 30;
                }
            }
            // Five stars: hit points and attack in permille of one star; armour and healing follow the hit points.
            ("five", v) => {
                let (hp, atk) = v.split_once('/').ok_or_else(bad)?;
                self.star_hp[4] = hp.parse().map_err(|_| bad())?;
                self.star_atk[4] = atk.parse().map_err(|_| bad())?;
                for u in &mut self.units {
                    if let Trait::Plate { armor: s } | Trait::Heal { amount: s } = &mut u.special {
                        s[4] = crate::fx::pm(s[0], self.star_hp[4]);
                    }
                }
            }
            ("late", _) => self.sling_late = val == "on",
            ("intercept", _) => self.intercept = val == "on",
            ("line", "off") => self.crossing = Crossing::Nothing,
            ("line", "frenzy") => self.crossing = Crossing::Frenzy,
            ("line", "strike") => self.crossing = Crossing::Strike,
            ("chase", _) => self.chase = val == "on",
            // `mark=on|off|plants|zombies`: whose light points at enemies.
            ("mark", v) => {
                self.mark = v != "off";
                self.mark_sides = [v != "zombies", v != "plants"];
            }
            ("skills", _) => self.skills = val == "on",
            // Diagnosis: ultimates or buds as they were, one at a time.
            ("plain", ids) => self.plain = ids.split(',').map(|id| Kind::from_id(id).ok_or_else(bad)).collect::<Result<_, _>>()?,
            ("idle", ids) => self.idle = ids.split(',').map(|id| Kind::from_id(id).ok_or_else(bad)).collect::<Result<_, _>>()?,
            ("mute", ids) => self.mute = ids.split(',').map(|id| Kind::from_id(id).ok_or_else(bad)).collect::<Result<_, _>>()?,
            ("ults", _) => self.ults = val == "on",
            ("clamp", _) => self.windup_clamp = val == "on",
            ("rush", "off") => self.rush = 1000,
            ("rush", "on") => self.rush = 2000,
            _ => {
                let v: i32 = val.parse().map_err(|_| bad())?;
                if let Some(id) = key.strip_suffix(".skill") {
                    // `plants.skill` and `zombies.skill` set a whole side.
                    for k in Kind::ALL {
                        let side = if k.side() == Side::Plants { "plants" } else { "zombies" };
                        if k.id() == id || side == id {
                            self.skill_power[k as usize] = v;
                        }
                    }
                } else if let Some((id, field)) = key.rsplit_once('.') {
                    // `plants.hp=1100` scales a whole side by permille.
                    let group: Vec<Kind> = match id {
                        "plants" => Kind::ALL.into_iter().filter(|k| k.side() == Side::Plants).collect(),
                        "zombies" => Kind::ALL.into_iter().filter(|k| k.side() == Side::Zombies).collect(),
                        _ => vec![Kind::from_id(id).ok_or_else(bad)?],
                    };
                    let scale = matches!(id, "plants" | "zombies");
                    for k in group {
                        let u = &mut self.units[k as usize];
                        // Star arrays keep their proportions; the value given is the one for one star.
                        if let ("armor", Trait::Plate { armor: s5 }) | ("heal", Trait::Heal { amount: s5 }) = (field, &mut u.special) {
                            let one = s5[0];
                            s5.iter_mut().for_each(|x| *x = *x * v / one);
                            continue;
                        }
                        let slot = match field {
                            "hp" => &mut u.hp,
                            "atk" => &mut u.atk,
                            "interval" => &mut u.interval,
                            "windup" => &mut u.windup,
                            "range" => &mut u.range,
                            "speed" => &mut u.speed,
                            "cost" => &mut u.cost,
                            _ => return Err(bad()),
                        };
                        *slot = if scale { crate::fx::pm(*slot, v) } else { v };
                    }
                } else {
                    let slot = match key {
                        "energy_tick" => &mut self.energy_tick,
                        "energy_four" => &mut self.energy_four,
                        "energy_ram" => &mut self.energy_ram,
                        "energy_start" => &mut self.energy_start,
                        "heal_below" => &mut self.heal_below,
                        "cast_wait" => &mut self.cast_wait,
                        "energy_life" => &mut self.energy_life,
                        "energy_hit" => &mut self.energy_hit,
                        "sling_speed" => &mut self.sling_speed,
                        "sling_pause" => &mut self.sling_pause,
                        "frenzy" => &mut self.frenzy,
                        "line_damage" => &mut self.line_damage,
                        "rush" => &mut self.rush,
                        "rush_range" => &mut self.rush_range,
                        "dawn" => &mut self.dawn,
                        "march_past" => &mut self.march_past,
                        "shot_speed" => &mut self.shot_speed,
                        "back_bonus" => &mut self.back_bonus,
            "flank_bonus" => &mut self.flank_bonus,
            "flank_cover" => &mut self.flank_cover,
            "flank_steps" => &mut self.flank_steps,
                        "lit_rate" => &mut self.lit_rate,
                        "lit_charge" => &mut self.lit_charge,
                        "light_per_tower" => &mut self.light_per_tower,
                        "lit_guard" => &mut self.lit_guard,
            "tough" => &mut self.tough,
            "zombie_tough" => &mut self.zombie_tough,
            "ult_power" => &mut self.ult_power,
            "lit_power" => &mut self.lit_power,
            "mark_hurt" => &mut self.mark_hurt,
            "expose_steps" => &mut self.expose_steps,
            "expose_hurt" => &mut self.expose_hurt,
            "beam_radius" => &mut self.beam_radius,
            "beam_speed" => &mut self.beam_speed,
            "lock_steps" => &mut self.lock_steps,
            "beam_fly" => &mut self.beam_fly,
            "beam_out" => &mut self.beam_out,
            "beam_hurt" => &mut self.beam_hurt,
            "beam_lock_hurt" => &mut self.beam_lock_hurt,
            "beam_rate" => &mut self.beam_rate,
            "beam_guard" => &mut self.beam_guard,
            "flare_steps" => &mut self.flare_steps,
            "deep_step" => &mut self.deep_step,
            "flare_shield" => &mut self.flare_shield,
            "flare_slow" => &mut self.flare_slow,
                        "light_radius" => &mut self.light_radius,
                        "light_speed" => &mut self.light_speed,
                        "ace_dead_rate" => &mut self.ace_dead_rate,
                        "bait_range" => &mut self.bait_range,
                        _ => return Err(bad()),
                    };
                    *slot = v;
                }
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn table_is_in_kind_order_and_attacks_fit_their_interval() {
        let r = Rules::default();
        for (i, u) in r.units.iter().enumerate() {
            assert_eq!(u.kind as usize, i);
            assert!(u.windup > 0 && (u.interval == 0 || u.windup < u.interval), "{:?}", u.kind);
            assert_eq!(u.speed == 0, u.kind.side() == Side::Plants);
            assert_eq!(Kind::from_id(u.kind.id()), Some(u.kind));
        }
    }
    /// The version the playable build runs on. Change it together with the log in RULES_BRIEF.md, and tell the
    /// engine agent and the director.
    #[test]
    fn defaults_are_the_approved_grey_box_version() {
        let r = Rules::default();
        let u = |k: Kind| (r.unit(k).hp, r.unit(k).atk);
        assert_eq!([u(Pea), u(Charger), u(Newspaper)], [(360, 100), (680, 150), (680, 90)]);
        assert_eq!([u(Nut), u(Sunflower), u(Frost)], [(1200, 60), (400, 0), (400, 55)]);
        assert_eq!([u(Normal), u(Buckethead), u(Digger)], [(420, 45), (1000, 25), (460, 130)]);
        assert_eq!(Pea.skill(), Skill::HeavyShot { damage: [2000, 3000, 2000], half_width: 200, chip: 1000 });
        assert_eq!(Newspaper.skill(), Skill::Swat { reach: [1500, 1700, 2000], damage: [1400, 1800, 2200], push: 500, cut: [300, 400], ward: [4, 6] });
        assert_eq!((r.energy_hit, r.energy_life, r.energy_tick, r.energy_four, r.energy_ram, r.energy_start), (0, 0, 40, 55, 5000, 0));
        assert_eq!((r.cast_wait, r.ace_dead_rate, r.heal_below, r.card_nights), (1, 1000, 850, [4, 8]));
        assert_eq!((r.night_light, r.night_cap, r.light_speed), ([8, 7, 8, 9, 9, 10, 10, 11, 11], [3, 4, 5, 6, 7, 8, 9, 10, 10], 7000));
        assert_eq!((r.mark, r.bait_range, r.lit_rate, r.lit_guard, r.lit_charge), (true, 1500, 1500, 750, 1500));
        assert_eq!((r.bud_timed, r.bud_time, r.bud_hp), (true, [420, 240, 150], 1500));
        assert_eq!((r.back_bonus, r.flank_bonus, r.flank_cover, r.flank_steps, r.light_out), (400, 1000, 600, 120, 60));
        assert_eq!((r.mark_hurt, r.expose_steps, r.expose_hurt, r.skill_power[Nut as usize]), (1250, 90, 1600, 500));
        assert_eq!((r.beam_radius, r.beam_speed, r.lock_steps, r.lock_slip, r.beam_fly, r.beam_out), (800, 2000, 90, 15, 60, 240));
        assert_eq!((r.beam_hurt, r.beam_lock_hurt, r.beam_rate, r.beam_guard), (150, 350, 150, 100));
        assert_eq!((&r.unit(Digger).special, r.ult_wait), (&Trait::Tunnel { ticks: 60, stun: up(18, 24) }, 1));
        // What keeps the two sides even, see the last section of HANDOVER.md.
        assert_eq!((r.tough, r.zombie_tough, r.zombie_star, u(Gargantuar)), (2700, 1000, [740, 720, 480, 445, 775], (2000, 230)));
        assert_eq!((r.skill_power[Pea as usize], r.skill_power[Normal as usize], r.ult_power), (1500, 1800, 8000));
        assert_eq!((r.light_radius, r.light_per_tower, r.tower_crystals, r.catch_up, crate::board::TOWERS), (900, 100, 2, [0, 1, 2], [18, 18, 140]));
        assert_eq!((r.crossing, r.march, r.rush), (Crossing::Frenzy, March::TurnAtLine, 1000));
    }
    #[test]
    fn overrides() {
        let mut r = Rules::default();
        r.set("pea.hp=500").unwrap();
        r.set("zombies.atk=900").unwrap();
        assert_eq!(r.unit(Pea).hp, 500);
        assert_eq!(r.unit(Normal).atk, 41);
        assert!(r.set("pea.colour=1").is_err());
    }
}
