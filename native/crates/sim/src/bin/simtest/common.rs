//! Statistics and shared helpers of the test tool.

use sim::bots::formation::{army, Troop};
use sim::bots::light::LightPlan;
use sim::bots::planner::{Glow, Habit};
use sim::rng::Rng;
use sim::{Battle, Kind, Rules, Setup, Side};

pub const PLANTS: [Kind; 4] = [Kind::Pea, Kind::Nut, Kind::Frost, Kind::Sunflower];
pub const ZOMBIES: [Kind; 5] = [Kind::Normal, Kind::Buckethead, Kind::Digger, Kind::Charger, Kind::Newspaper];
/// Synthetic budgets for one- and two-star armies at the night 2 to 8 unit caps.
pub const SIZES: [(i32, usize); 7] = [(11, 4), (17, 5), (23, 6), (30, 7), (37, 8), (42, 9), (48, 10)];

/// Printed above every table. Raise it whenever a default of the tool changes.
/// v1 swapped layouts; v2 searched layouts, light left on the ace's first cell; v3 light follows the ace, rows split;
/// v4 both aces have the same star; v5 each side lights in the way that measured best for it, new test 4;
/// v6 four kinds against four, skills, sealed units fight, wind-ups of 8 to 13 steps;
/// v7 careful bots use four-star skills by hand after 0.6 seconds;
/// v8 seven rows. No figure from five rows can be compared with it;
/// v9 each side buys in the way that pays for it, bots hide their own bud and hunt the other one;
/// v10 lights mark enemies, careful bots point at them;
/// v11 the decks of the game (five kinds each), twins melt, skills go off by themselves.
/// v12 seven columns each, full garden decks for matches and five-card drafts.
pub const TOOL: &str = "测试工具 v12，每方 7×7，最多 10 人";

pub struct Opt {
    pub rules: Rules,
    pub games: usize,
    pub threads: usize,
    pub seed: u64,
    /// Per side.
    pub light: [LightPlan; 2],
    /// File for the result of every army pair, for paired comparisons.
    pub dump: Option<std::path::PathBuf>,
    /// Diagnosis: every zombie army has a catapult.
    pub catapult: bool,
    /// Whether careful bots use skills by hand.
    pub hands: bool,
    pub glow: [Glow; 2],
    /// While this file exists the workers sleep; delete it to go on.
    pub pause: Option<std::path::PathBuf>,
    /// Whole matches: only this zombie ace, or both when None.
    pub ace: Option<sim::Kind>,
}

/// Share with its 95% interval, in percent.
#[derive(Clone, Copy)]
pub struct Share {
    pub p: f64,
    pub lo: f64,
    pub hi: f64,
    pub n: usize,
}

impl std::fmt::Display for Share {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        write!(f, "{:5.1}% [{:.1}, {:.1}] n={}", self.p, self.lo, self.hi, self.n)
    }
}


/// Mean of one value per army pair, interval from the spread between pairs (games of one pair are not independent).
pub fn mean(v: &[f64]) -> Share {
    let n = v.len().max(1) as f64;
    let m = v.iter().sum::<f64>() / n;
    let sd = (v.iter().map(|x| (x - m) * (x - m)).sum::<f64>() / (n - 1.0).max(1.0)).sqrt();
    let half = 1.96 * sd / n.sqrt();
    Share { p: m * 100.0, lo: (m - half) * 100.0, hi: (m + half) * 100.0, n: v.len() }
}

impl Opt {
    pub fn habits(&self) -> [Habit; 2] {
        [0, 1].map(|i| Habit { hands: self.hands, glow: self.glow[i] })
    }
}

/// Runs `f` for 0..n on several threads and returns the results in order.
pub fn par<T: Send>(o: &Opt, n: usize, f: impl Fn(usize) -> T + Sync) -> Vec<T> {
    let k = o.threads.max(1);
    let f = &f;
    let mut parts: Vec<Vec<(usize, T)>> = std::thread::scope(|s| {
        let hs: Vec<_> = (0..k).map(|t| s.spawn(move || (t..n).step_by(k).map(|i| {
            while o.pause.as_ref().is_some_and(|p| p.exists()) {
                std::thread::sleep(std::time::Duration::from_millis(500));
            }
            (i, f(i))
        }).collect())).collect();
        hs.into_iter().map(|h| h.join().expect("worker")).collect()
    });
    let mut all: Vec<(usize, T)> = parts.drain(..).flatten().collect();
    all.sort_by_key(|x| x.0);
    all.into_iter().map(|x| x.1).collect()
}

pub fn fight(o: &Opt, setup: &Setup) -> Battle {
    fight_lit(o, setup, o.light)
}

/// A fight with a light plan per side.
pub fn fight_lit(o: &Opt, setup: &Setup, light: [LightPlan; 2]) -> Battle {
    fight_with(o, setup, light, [1000; 2])
}

/// `strength` scales hit points, armour and attack of each side in permille.
pub fn fight_with(o: &Opt, setup: &Setup, light: [LightPlan; 2], strength: [i32; 2]) -> Battle {
    let mut b = Battle::new(&o.rules, setup);
    for u in &mut b.units {
        let k = strength[u.side.i()];
        for v in [&mut u.hp, &mut u.max_hp, &mut u.armor, &mut u.max_armor, &mut u.atk] {
            *v = sim::fx::pm(*v, k);
        }
    }
    Side::BOTH.into_iter().for_each(|s| light[s.i()].start(&mut b, s));
    let mut ev = Vec::new();
    while !b.over {
        ev.clear();
        let input = Side::BOTH.map(|s| light[s.i()].aim(&b, s));
        b.step(&o.rules, &input, &mut ev);
    }
    b
}
/// 1 for a win of `side`, 0 for a loss, one half when both are wiped out.
pub fn score(b: &Battle, side: Side) -> f64 {
    b.winner.map_or(0.5, |w| (w == side) as i32 as f64)
}


pub fn armies(o: &Opt, i: usize) -> ([Vec<Troop>; 2], Rng) {
    let mut rng = Rng::new(o.seed.wrapping_mul(1_000_003) + i as u64);
    let (light, cap) = SIZES[i % SIZES.len()];
    let a = army(&o.rules, &PLANTS, light, cap, &mut rng);
    let b = army(&o.rules, &ZOMBIES, light, cap, &mut rng);
    ([a, b], rng)
}
/// Chance that layout A beats layout B, from their win rates against the same enemies.
pub fn versus(a: f64, b: f64) -> f64 {
    let (x, y) = (a * (1.0 - b), b * (1.0 - a));
    if x + y == 0.0 { 0.5 } else { x / (x + y) }
}

/// `versus` over all pairs with a 95% bootstrap interval that redraws whole army pairs.
pub fn versus_all(rows: &[(f64, f64)]) -> Share {
    let avg = |pick: &mut dyn FnMut(usize) -> usize| {
        let (mut a, mut b) = (0.0, 0.0);
        for i in 0..rows.len() {
            let r = rows[pick(i)];
            a += r.0;
            b += r.1;
        }
        versus(a / rows.len() as f64, b / rows.len() as f64) * 100.0
    };
    let mut rng = Rng::new(77);
    let mut boot: Vec<f64> = (0..1000).map(|_| avg(&mut |_| rng.below(rows.len()))).collect();
    boot.sort_by(f64::total_cmp);
    Share { p: avg(&mut |i| i), lo: boot[25], hi: boot[974], n: rows.len() }
}
