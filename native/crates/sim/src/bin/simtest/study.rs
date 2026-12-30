//! Tests 2, 2b, 2c, 4 and 20 of section 9: does placement decide a night?
//!
//! For every pair of armies both sides search strong layouts in turns. Each round ranks 200 random layouts, the
//! ten lazy ones and small changes of the leaders against a mixed batch of enemies: half strong layouts of the
//! round before, a quarter random, a quarter lazy.
//! Fights have no randomness, so repeating a matchup proves nothing: strong layouts that served as ranking
//! enemies are left out when the figures are taken, and the other enemies are drawn anew.

use crate::common::*;
use sim::board::{COLS, ROWS, TOWERS};
use sim::bots::formation::{army, crown, draw, is_tank, place, Style, Troop, LAZY, ORDERED};
use sim::bots::planner::{Bot, Glow};
use sim::rng::Rng;
use sim::{timeline, Battle, Cell, Event, Kind, Setup, Side, Spawn};

const LAYOUTS: usize = 200;
const FOES: usize = 12;
const ROUNDS: usize = 3;
const GAMES: usize = 6;
const NAMES: [&str; 2] = ["植物", "僵尸"];

type Layout = Vec<Spawn>;
/// Rates by night score and by who cleared the field.
type Two = [f64; 2];

/// Which armies take part.
#[derive(Clone, Copy, PartialEq)]
pub struct Carry {
    pub plants: bool,
    pub zombies: bool,
}

struct Pair {
    armies: [Vec<Troop>; 2],
    /// Random and lazy layouts, worst first.
    pool: [Vec<Layout>; 2],
    /// Strongest layouts found, without those used to rank the enemy.
    strong: [Vec<Layout>; 2],
    rng: Rng,
}

fn play(o: &Opt, side: Side, mine: &Layout, theirs: &Layout) -> Battle {
    let (p, z) = if side == Side::Plants { (mine, theirs) } else { (theirs, mine) };
    fight(o, &meet(p, z))
}

fn meet(p: &Layout, z: &Layout) -> Setup {
    Setup { units: p.iter().chain(z).copied().collect(), side_towers: [2, 2], ..Setup::default() }
}

/// Result for `side`: 1, one half or 0, by night score and by wipe-out.
fn result(b: &Battle, side: Side) -> Two {
    let night = b.night_score(&[TOWERS; 2]) * side.forward();
    [(night.signum() + 1) as f64 / 2.0, score(b, side)]
}

/// Cleared the field and still lost more points.
fn sour(b: &Battle, side: Side) -> bool {
    b.winner == Some(side) && b.night_score(&[TOWERS; 2]) * side.forward() < 0
}

fn add(a: &mut Two, b: Two, w: f64) {
    a[0] += b[0] * w;
    a[1] += b[1] * w;
}

impl Pair {
    /// Only the armies, nothing searched yet.
    fn draw(o: &Opt, i: usize, carry: Carry) -> Pair {
        let mut rng = Rng::new(o.seed.wrapping_mul(7_000_003) + i as u64);
        let (light, cap) = SIZES[i % SIZES.len()];
        // Star of the unit that will be the ace: the best of its main kind.
        let ace = |a: &[Troop], k: Kind| a.iter().filter(|t| t.0 == k).map(|t| t.1).max();
        let mut zombie_pool = ZOMBIES.to_vec();
        if o.catapult {
            zombie_pool.push(Kind::Catapult);
        }
        let armies = loop {
            let p = army(&o.rules, &PLANTS, light, cap, &mut rng);
            if ace(&p, Kind::Pea).is_some() != carry.plants {
                continue;
            }
            // A few tries for an enemy with an ace of the same star, else a new pair.
            let z = (0..200).map(|_| army(&o.rules, &zombie_pool, light, cap, &mut rng)).find(|z| {
                let star = ace(z, Kind::Newspaper);
                let fair = !(carry.plants && carry.zombies) || star == ace(&p, Kind::Pea);
                star.is_some() == carry.zombies && fair && (!o.catapult || z.iter().any(|t| t.0 == Kind::Catapult))
            });
            if let Some(z) = z {
                break [p, z];
            }
        };
        Pair { armies, pool: [vec![], vec![]], strong: [vec![], vec![]], rng }
    }

    fn new(o: &Opt, i: usize, carry: Carry) -> Pair {
        let mut p = Pair::draw(o, i, carry);
        let pool = Side::BOTH.map(|s| {
            let mut v: Vec<Layout> = (0..LAYOUTS).map(|_| p.lay(o, s, Style::Random)).collect();
            v.extend(LAZY.iter().chain(&ORDERED).map(|l| p.lay(o, s, *l)));
            v
        });
        let mut foes = Side::BOTH.map(|s| p.batch(o, s, &pool[s.i()]));
        let mut extra: [Vec<Layout>; 2] = [vec![], vec![]];
        for round in 0..ROUNDS {
            let last = round + 1 == ROUNDS;
            let mut next = foes.clone();
            for side in Side::BOTH {
                let s = side.i();
                let against = &foes[side.foe().i()];
                // Early rounds look at half of the layouts to save time; the lazy ones are at the end and always in.
                let from = if last { 0 } else { LAYOUTS / 2 };
                let ranked = rank(o, side, pool[s][from..].to_vec(), against);
                let mut lead: Vec<(f64, Layout)> = ranked.iter().rev().take(20).cloned().collect();
                lead.extend(rank(o, side, std::mem::take(&mut extra[s]), against));
                lead.sort_by(|a, b| b.0.total_cmp(&a.0));
                let changed: Vec<Layout> = lead.iter().take(10).flat_map(|l| [&l.1; 4]).map(|l| p.change(o, l)).collect();
                lead.extend(rank(o, side, changed, against));
                lead.sort_by(|a, b| b.0.total_cmp(&a.0));
                let mut best: Vec<Layout> = Vec::new();
                for (_, l) in lead {
                    if !best.contains(&l) {
                        best.push(l);
                    }
                }
                if last {
                    p.pool[s] = ranked.into_iter().map(|x| x.1).collect();
                    p.strong[s] = best.into_iter().filter(|l| !foes[s].contains(l)).take(20).collect();
                } else {
                    best.truncate(20);
                    next[s] = p.batch(o, side, &best);
                    extra[s] = best;
                }
            }
            foes = next;
        }
        p
    }

    fn lay(&mut self, o: &Opt, side: Side, style: Style) -> Layout {
        let mut l = place(&o.rules, side, &self.armies[side.i()], style, &mut self.rng);
        crown(&o.rules, &mut l);
        l
    }

    /// A mixed batch of layouts of `side`: half strong, a quarter random, a quarter lazy.
    fn batch(&mut self, o: &Opt, side: Side, strong: &[Layout]) -> Vec<Layout> {
        (0..FOES)
            .map(|n| match n % 4 {
                0 | 1 => strong[self.rng.below(strong.len())].clone(),
                2 => self.lay(o, side, Style::Random),
                _ => {
                    let l = LAZY[self.rng.below(LAZY.len())];
                    self.lay(o, side, l)
                }
            })
            .collect()
    }

    /// Moves one unit to another cell, changing places with whoever stands there.
    fn change(&mut self, _: &Opt, l: &Layout) -> Layout {
        let mut l = l.clone();
        let n = self.rng.below(l.len());
        let to = Cell::new(self.rng.below(COLS as usize) as u8 + 1, self.rng.below(ROWS as usize) as u8 + 1);
        let from = l[n].cell;
        if let Some(k) = l.iter().position(|s| s.cell == to) {
            l[k].cell = from;
        }
        l[n].cell = to;
        l
    }

    fn strong(&mut self, side: Side) -> Layout {
        let v = &self.strong[side.i()];
        v[self.rng.below(v.len())].clone()
    }

    /// Layouts of a share of the ranked pool, in percent from the worst.
    fn band(&mut self, side: Side, from: usize, to: usize) -> Layout {
        let v = &self.pool[side.i()];
        let (a, b) = (v.len() * from / 100, v.len() * to / 100);
        v[a + self.rng.below(b - a)].clone()
    }

    /// The three common mistakes of section 9. None when this army cannot make it.
    fn mistake(&mut self, o: &Opt, side: Side, n: usize) -> Option<Layout> {
        if side == Side::Plants && n == 2 && self.armies[0].len() < (ROWS - 2) as usize { return None; }
        let digger = self.armies[1].iter().any(|t| t.0 == Kind::Digger);
        for _ in 0..4000 {
            let l = match (side, n) {
                (Side::Zombies, 1) => {
                    let row = Style::MixedRow(self.rng.below(ROWS as usize) as u8 + 1);
                    self.lay(o, side, row)
                }
                (Side::Zombies, 2) => self.lay(o, side, Style::Col(COLS)),
                _ => self.lay(o, side, Style::Random),
            };
            let ace = *l.iter().find(|s| s.ace)?;
            let tanks: Vec<Cell> = l.iter().filter(|s| is_tank(s.kind)).map(|s| s.cell).collect();
            let rows = (1..=ROWS).filter(|r| l.iter().any(|s| s.cell.row == *r)).count();
            let fits = match (side, n) {
                (Side::Plants, 0) => ace.cell.col == 1 && tanks.iter().all(|t| t.col > 1),
                (Side::Plants, 1) => {
                    let near = |s: &&Spawn| s.cell != ace.cell && s.cell.row.abs_diff(ace.cell.row) <= 1 && s.cell.col >= ace.cell.col;
                    if !digger {
                        return None;
                    }
                    ace.cell.col >= 2 && l.iter().filter(near).count() == 0
                }
                (Side::Plants, _) => rows == (ROWS - 2) as usize,
                (Side::Zombies, 0) => tanks.iter().any(|t| t.row == ace.cell.row && t.col > ace.cell.col),
                _ => true,
            };
            if fits {
                return Some(l);
            }
        }
        None
    }
}

/// Scores layouts by night score against the given enemies, worst first.
fn rank(o: &Opt, side: Side, layouts: Vec<Layout>, foes: &[Layout]) -> Vec<(f64, Layout)> {
    let one = |mine: Layout| (foes.iter().map(|f| result(&play(o, side, &mine, f), side)[0]).sum::<f64>(), mine);
    let mut all: Vec<(f64, Layout)> = layouts.into_iter().map(one).collect();
    all.sort_by(|a, b| a.0.total_cmp(&b.0));
    all
}

fn show(label: &str, v: &[Two]) -> Share {
    let m = |k: usize| mean(&v.iter().map(|x| x[k]).collect::<Vec<_>>());
    let (night, wipe) = (m(0), m(1));
    let far = if (night.p - wipe.p).abs() > 10.0 { "  ←两种算法差超过 10 点" } else { "" };
    println!("  {label}  夜分 {night}；清场 {wipe}{far}");
    night
}

/// Facts about the fights between strong layouts.
#[derive(Default)]
struct Facts {
    ticks: Vec<i32>,
    strong: Two,
    /// Fights cleared by one side whose towers still lost more.
    sour: f64,
    carry: [f64; 2],
    ace_early: [f64; 2],
    ace_col: [f64; 2],
    line: f64,
    /// Per side: share of the fight the ace was standing, share of fights in which nobody ever hit it, damage per second while standing.
    ace_up: [f64; 2],
    ace_untouched: [f64; 2],
    ace_dps: [f64; 2],
    /// Zombie aces fallen within five seconds: killer, x in cells, whether lit, seconds, own tank close ahead.
    early: Vec<(Kind, f64, bool, f64, bool)>,
}

fn facts(o: &Opt, p: &mut Pair) -> Facts {
    let mut f = Facts::default();
    let w = 1.0 / GAMES as f64;
    for _ in 0..GAMES {
        let (a, b) = (p.strong(Side::Plants), p.strong(Side::Zombies));
        let s = meet(&a, &b);
        let (b, ace_down) = watch(o, &s);
        f.ticks.push(b.tick);
        add(&mut f.strong, result(&b, Side::Plants), w);
        f.sour += (sour(&b, Side::Plants) || sour(&b, Side::Zombies)) as i32 as f64 * w;
        f.line += b.line_loss.iter().sum::<i32>() as f64 * w;
        for side in Side::BOTH {
            let i = side.i();
            let d: Vec<i32> = b.units.iter().filter(|u| u.side == side).map(|u| u.dealt).collect();
            f.carry[i] += *d.iter().max().unwrap_or(&0) as f64 / d.iter().sum::<i32>().max(1) as f64 * w;
            f.ace_early[i] += ace_down[i].as_ref().is_some_and(|d| d.tick <= 150) as i32 as f64 * w;
            if let Some(ace) = b.units.iter().find(|u| u.ace && u.side == side) {
                let up = ace_down[i].as_ref().map_or(b.tick, |d| d.tick) as f64;
                f.ace_up[i] += up / b.tick as f64 * w;
                f.ace_untouched[i] += (ace.taken == 0) as i32 as f64 * w;
                f.ace_dps[i] += ace.dealt as f64 / 10.0 / (up / 30.0) * w;
            }
            if let (Side::Zombies, Some(d)) = (side, &ace_down[i]) {
                if let (true, Some(by)) = (d.tick <= 150, d.by) {
                    f.early.push((s.units[by as usize].kind, d.at.to_cells()[0] as f64, d.lit, d.tick as f64 / 30.0, d.covered));
                }
            }
            f.ace_col[i] += s.units.iter().find(|u| u.ace && u.kind.side() == side).map_or(0.0, |u| u.cell.col as f64) * w;
        }
    }
    f
}

fn show_facts(o: &Opt, all: &[&Facts]) {
    show("植物强阵 对 僵尸强阵，植物胜", &all.iter().map(|f| f.strong).collect::<Vec<_>>());
    let mut t: Vec<i32> = all.iter().flat_map(|f| f.ticks.clone()).collect();
    t.sort();
    let late = t.iter().filter(|x| **x >= o.rules.dawn).count() as f64 * 100.0 / t.len() as f64;
    let avg = |g: &dyn Fn(&Facts) -> f64| all.iter().map(|f| g(f)).sum::<f64>() / all.len() as f64;
    println!(
        "  交战中位数 {:.1} 秒，拖到天亮 {late:.0}%；主力占输出 植物 {:.0}% 僵尸 {:.0}%；王牌 5 秒内倒下 植物 {:.1}% 僵尸 {:.1}%",
        t[t.len() / 2] as f64 / 30.0,
        avg(&|f| f.carry[0]) * 100.0,
        avg(&|f| f.carry[1]) * 100.0,
        avg(&|f| f.ace_early[0]) * 100.0,
        avg(&|f| f.ace_early[1]) * 100.0
    );
    for s in 0..2 {
        println!(
            "  {} 王牌：站着的时间占整场 {:.0}%，整场没挨过打的占 {:.0}%，站着时每秒输出 {:.0}",
            NAMES[s],
            avg(&|f| f.ace_up[s]) * 100.0,
            avg(&|f| f.ace_untouched[s]) * 100.0,
            avg(&|f| f.ace_dps[s])
        );
    }
    let early: Vec<_> = all.iter().flat_map(|f| f.early.iter()).collect();
    if !early.is_empty() {
        let n = early.len() as f64;
        let by = |k: Kind| early.iter().filter(|e| e.0 == k).count() as f64 / n * 100.0;
        let middle = COLS as f64;
        let line = sim::board::LINE_X as f64 / sim::CELL as f64;
        let zone = |a: f64, b: f64| early.iter().filter(|e| e.1 >= a && e.1 < b).count() as f64 / n * 100.0;
        println!(
            "  僵尸王牌 5 秒内倒下 {} 次：被荚弩手 {:.0}% 霜铃花 {:.0}% 核桃 {:.0}%；倒在自己半场 {:.0}%，植物第 1-2 列 {:.0}%，线内 {:.0}%；当时照着光 {:.0}%；前方有自己坦克的占 {:.0}%；平均第 {:.1} 秒",
            early.len(),
            by(Kind::Pea),
            by(Kind::Frost),
            by(Kind::Nut),
            zone(middle, f64::INFINITY),
            zone(line, middle),
            zone(f64::NEG_INFINITY, line),
            early.iter().filter(|e| e.2).count() as f64 / n * 100.0,
            early.iter().filter(|e| e.4).count() as f64 / n * 100.0,
            early.iter().map(|e| e.3).sum::<f64>() / n
        );
    }
    println!("  强阵里主力平均在第几列：植物 {:.2}，僵尸 {:.2}；每夜越线砸塔 {:.2} 点；清场却吃亏 {:.1}%", avg(&|f| f.ace_col[0]), avg(&|f| f.ace_col[1]), avg(&|f| f.line), avg(&|f| f.sour) * 100.0);
}

/// The lazy layouts, then the sensible single rows that are only reported.
const ALL: [Style; LAZY.len() + ORDERED.len()] = {
    let mut all = [Style::Good; LAZY.len() + ORDERED.len()];
    let mut i = 0;
    while i < all.len() {
        all[i] = if i < LAZY.len() { LAZY[i] } else { ORDERED[i - LAZY.len()] };
        i += 1;
    }
    all
};

fn title(st: Style) -> String {
    match st {
        Style::Col(c) => format!("全放第 {c} 列"),
        Style::MixedRow(r) => format!("乱序挤第 {r} 行"),
        Style::Row(r) => format!("坦克在前挤第 {r} 行，不按 35 验收"),
        _ => String::new(),
    }
}

/// Test 20: lazy layouts against strong ones, and the balance between the sides.
pub fn lazy(o: &Opt, brief: bool) {
    let both = Carry { plants: true, zombies: true };
    let rows = par(o, o.games, |i| {
        let mut p = Pair::new(o, i, both);
        let f = facts(o, &mut p);
        let wins = Side::BOTH.map(|side| {
            ALL.map(|st| {
                let (mut r, mut bad) = ([0.0; 2], 0.0);
                for _ in 0..GAMES {
                    let (a, b) = (p.lay(o, side, st), p.strong(side.foe()));
                    let b = play(o, side, &a, &b);
                    add(&mut r, result(&b, side), 1.0 / GAMES as f64);
                    bad += sour(&b, side) as i32 as f64 / GAMES as f64;
                }
                (r, bad)
            })
        });
        (f, wins)
    });
    if let Some(path) = &o.dump {
        let mut out = String::new();
        for (i, (f, wins)) in rows.iter().enumerate() {
            out += &format!("{i}\t植物强阵\t{}\t{}\n", f.strong[0], f.strong[1]);
            for s in 0..2 {
                for (k, st) in ALL.iter().enumerate() {
                    out += &format!("{i}\t{}{}\t{}\t{}\n", NAMES[s], title(*st), wins[s][k].0[0], wins[s][k].0[1]);
                }
            }
        }
        std::fs::write(path, out).expect("dump");
    }
    show_facts(o, &rows.iter().map(|r| &r.0).collect::<Vec<_>>());
    for s in 0..2 {
        let mut worst = 0.0f64;
        for (k, st) in ALL.iter().enumerate() {
            let v: Vec<Two> = rows.iter().map(|r| r.1[s][k].0).collect();
            let bad = rows.iter().map(|r| r.1[s][k].1).sum::<f64>() / rows.len() as f64 * 100.0;
            let hi = [0, 1].map(|n| mean(&v.iter().map(|x| x[n]).collect::<Vec<_>>()).hi);
            if k < LAZY.len() {
                worst = worst.max(hi[0]).max(hi[1]);
            }
            let key = (s == 0 && *st == Style::Col(COLS)) || (s == 1 && *st == Style::Col(1));
            if key || !brief {
                let name = title(*st);
                let ok = hi[0] <= 35.0 && hi[1] <= 35.0 && bad <= 10.0;
                show(&format!("{}{name}（清场却吃亏 {bad:.0}%，{}）", NAMES[s], if ok { "过" } else { "不过" }), &v);
            }
        }
        println!("  {} 所有无脑阵里最高的区间上限（夜分和清场率取大）{worst:.1}%，要求 ≤35  {}", NAMES[s], if worst <= 35.0 { "过" } else { "不过" });
    }
}

struct Row {
    digger: bool,
    facts: Facts,
    /// Per side: best tenth, worst tenth, middle, mistakes 1 to 3; win rates against one common batch.
    rate: [[Option<Two>; 6]; 2],
}

fn row(o: &Opt, i: usize, carry: Carry) -> Row {
    let mut p = Pair::new(o, i, carry);
    let facts = facts(o, &mut p);
    let rate = Side::BOTH.map(|side| {
        let strong = p.strong[side.foe().i()].clone();
        let foes = p.batch(o, side.foe(), &strong);
        [0, 1, 2, 3, 4, 5].map(|g| {
            let mut r = [0.0; 2];
            for f in &foes {
                let mine = match g {
                    0 => p.band(side, 90, 100),
                    1 => p.band(side, 0, 10),
                    2 => p.band(side, 40, 60),
                    _ => p.mistake(o, side, g - 3)?,
                };
                add(&mut r, result(&play(o, side, &mine, f), side), 1.0 / FOES as f64);
            }
            Some(r)
        })
    });
    Row { digger: p.armies[1].iter().any(|t| t.0 == Kind::Digger), facts, rate }
}

const WRONG: [[&str; 3]; 2] = [
    ["主力在最前、坦克在后", "有掘墓工而主力身后旁边没人", "两整行没人"],
    ["主力走在坦克前面", "全挤一行", "全在最后列"],
];

/// Tests 2, 2b and 2c.
pub fn placement(o: &Opt, carry: Carry) {
    let rows = par(o, o.games, |i| row(o, i, carry));
    if let Some(path) = &o.dump {
        let mut out = String::new();
        for (i, r) in rows.iter().enumerate() {
            for s in 0..2 {
                for g in 1..6 {
                    if let (Some(a), Some(b)) = (r.rate[s][0], r.rate[s][g]) {
                        out += &format!("{i}\t{s}\t{g}\t{}\t{}\n", a[0], b[0]);
                    }
                }
            }
        }
        std::fs::write(path, out).expect("dump");
    }
    println!("{} 对军队；植物{}荚弩手，僵尸{}读报老头", rows.len(), if carry.plants { "有" } else { "无" }, if carry.zombies { "有" } else { "无" });
    show_facts(o, &rows.iter().map(|r| &r.facts).collect::<Vec<_>>());
    for (label, want) in [("全部", None), ("有掘墓工", Some(true)), ("无掘墓工", Some(false))] {
        let some: Vec<&Row> = rows.iter().filter(|r| want.is_none_or(|w| w == r.digger)).collect();
        if some.len() < 2 {
            continue;
        }
        println!(" [{label}] 最好一成对各种摆法");
        for s in 0..2 {
            for g in 1..6 {
                let pick = |k: usize| some.iter().filter_map(|r| Some((r.rate[s][0]?[k], r.rate[s][g]?[k]))).collect::<Vec<_>>();
                let v = pick(0);
                if v.len() < 2 {
                    continue;
                }
                let (night, wipe) = (versus_all(&v), versus_all(&pick(1)));
                let need = if g == 2 { 62.0 } else { 75.0 };
                let name = match g {
                    1 => "2  最差一成".to_string(),
                    2 => "2b 中位附近".to_string(),
                    _ => format!("2c {}", WRONG[s][g - 3]),
                };
                let far = if (night.p - wipe.p).abs() > 10.0 { "  ←两种算法差超过 10 点" } else { "" };
                println!("  {} {name}  夜分 {night} 要求 {need} {}；清场 {wipe}{far}", NAMES[s], if night.lo >= need { "过" } else { "不过" });
            }
        }
    }
}

/// Difference B minus A of two `place` runs, redrawing whole army pairs that are in both.
pub fn compare(a: &str, b: &str) {
    type Rows = std::collections::BTreeMap<(usize, usize, usize), (f64, f64)>;
    let read = |p: &str| -> Rows {
        let text = std::fs::read_to_string(p).expect("dump file");
        text.lines()
            .map(|l| {
                let v: Vec<f64> = l.split('\t').map(|x| x.parse().expect("number")).collect();
                ((v[1] as usize, v[2] as usize, v[0] as usize), (v[3], v[4]))
            })
            .collect()
    };
    let (a, b) = (read(a), read(b));
    for s in 0..2 {
        for g in 1..6 {
            let both: Vec<_> = a.iter().filter(|(k, _)| k.0 == s && k.1 == g).filter_map(|(k, x)| Some((*x, *b.get(k)?))).collect();
            if both.len() < 2 {
                continue;
            }
            let value = |pick: &mut dyn FnMut(usize) -> usize| {
                let mut t = [0.0; 4];
                for i in 0..both.len() {
                    let (x, y) = both[pick(i)];
                    [x.0, x.1, y.0, y.1].iter().zip(&mut t).for_each(|(v, t)| *t += v / both.len() as f64);
                }
                [versus(t[0], t[1]) * 100.0, versus(t[2], t[3]) * 100.0]
            };
            let mut rng = Rng::new(78);
            let mut boot: Vec<f64> = (0..2000)
                .map(|_| {
                    let v = value(&mut |_| rng.below(both.len()));
                    v[1] - v[0]
                })
                .collect();
            boot.sort_by(f64::total_cmp);
            let [x, y] = value(&mut |i| i);
            let name = ["2  最差一成", "2b 中位附近"].get(g - 1).map_or_else(|| format!("2c {}", WRONG[s][g - 3]), |n| n.to_string());
            println!("  {} {name}：{x:.1} → {y:.1}，差 {:+.1} [{:+.1}, {:+.1}] n={}", NAMES[s], y - x, boot[50], boot[1949], both.len());
        }
    }
}

/// Test 4: both sides are one unit short. Group A misses its carry, group B another unit; the enemy misses the
/// same unit in both. The enemy is scaled so that group B stands near one half.
pub fn carry(o: &Opt) {
    let both = Carry { plants: true, zombies: true };
    struct Case {
        fights: Vec<[Setup; 2]>,
        exact: bool,
        carry: Kind,
    }
    let prepare = |side: Side, shift: usize| {
        par(o, o.games, |i| {
            let mut p = Pair::new(o, i + shift, both);
            let worth = |t: &Troop| o.rules.unit(t.0).cost * t.1 as i32;
            // Who is the carry: twelve fights that are not used again.
            let mut dealt: Vec<(Troop, f64)> = p.armies[side.i()].iter().map(|t| (*t, 0.0)).collect();
            for _ in 0..12 {
                let b = fight(o, &meet(&p.strong(Side::Plants), &p.strong(Side::Zombies)));
                for d in &mut dealt {
                    d.1 += b.units.iter().filter(|u| u.side == side && (u.kind, u.star) == d.0).map(|u| u.dealt).max().unwrap_or(0) as f64;
                }
            }
            let top = dealt.iter().max_by(|a, b| a.1.total_cmp(&b.1))?.0;
            let twin = |same_star: bool| {
                let fits = |t: &&Troop| t.0 != top.0 && if same_star { t.1 == top.1 && o.rules.unit(t.0).cost == o.rules.unit(top.0).cost } else { worth(t) == worth(&top) };
                p.armies[side.i()].iter().find(fits).copied()
            };
            let (other, exact) = match (twin(true), side) {
                (Some(t), _) => (t, true),
                (None, Side::Zombies) => (twin(false)?, false),
                _ => return None,
            };
            // The enemy misses the unit closest in worth that is not of his main kind.
            let main = if side == Side::Plants { Kind::Newspaper } else { Kind::Pea };
            let gone = *p.armies[side.foe().i()].iter().filter(|t| t.0 != main).min_by_key(|t| ((worth(t) - worth(&top)).abs(), t.0))?;
            let without = |l: &Layout, t: Troop| {
                let mut l = l.clone();
                let n = l.iter().position(|s| (s.kind, s.star) == t).expect("unit of the army");
                l.remove(n);
                l
            };
            let fights = (0..GAMES)
                .map(|_| {
                    let (mine, foe) = (p.strong(side), without(&p.strong(side.foe()), gone));
                    [top, other].map(|t| {
                        let m = without(&mine, t);
                        if side == Side::Plants { meet(&m, &foe) } else { meet(&foe, &m) }
                    })
                })
                .collect();
            Some(Case { fights, exact, carry: top.0 })
        })
    };
    for side in Side::BOTH {
        let rate = |cases: &[&Case], k: i32| -> Vec<[f64; 2]> {
            let mut strength = [1000; 2];
            strength[side.foe().i()] = k;
            par(o, cases.len(), |i| {
                let f = &cases[i].fights;
                [0, 1].map(|g| f.iter().map(|s| result(&fight_with(o, &s[g], o.light, strength), side)[0]).sum::<f64>() / f.len() as f64)
            })
        };
        let trial: Vec<Option<Case>> = prepare(side, 1_000_000);
        let trial: Vec<&Case> = trial.iter().flatten().collect();
        let (mut lo, mut hi) = (400, 2500);
        while hi - lo > 10 {
            let k = (lo + hi) / 2;
            let b = rate(&trial, k).iter().map(|r| r[1]).sum::<f64>() / trial.len() as f64;
            if b > 0.5 { lo = k } else { hi = k }
        }
        let k = (lo + hi) / 2;
        let all = prepare(side, 0);
        let missing = all.iter().filter(|c| c.is_none()).count();
        let cases: Vec<&Case> = all.iter().flatten().collect();
        for (label, want) in [("全部", None), ("同费同星", Some(true)), ("投入的光相同", Some(false))] {
            let some: Vec<&Case> = cases.iter().copied().filter(|c| want.is_none_or(|w| w == c.exact)).collect();
            if some.len() < 2 || (want.is_some() && some.len() == cases.len()) {
                continue;
            }
            let r = rate(&some, k);
            let gap = mean(&r.iter().map(|x| x[1] - x[0]).collect::<Vec<_>>());
            let main = some.iter().filter(|c| matches!(c.carry, Kind::Pea | Kind::Newspaper)).count() * 100 / some.len();
            println!(
                "  {} {label}：缺主力 {}；缺其他 {}；差 {gap}  {}（主力是荚弩手/读报老头的占 {main}%）",
                NAMES[side.i()],
                mean(&r.iter().map(|x| x[0]).collect::<Vec<_>>()),
                mean(&r.iter().map(|x| x[1]).collect::<Vec<_>>()),
                if gap.lo >= 25.0 { "过" } else { "不过" }
            );
        }
        println!("  {} 对手生命和攻击 ×{:.3}；{} 对军队里 {missing} 对找不到替代者，没有算", NAMES[side.i()], k as f64 / 1000.0, o.games);
    }
}

/// How an ace fell.
struct Down {
    tick: i32,
    by: Option<u16>,
    at: sim::V2,
    lit: bool,
    /// A tank of its own side stood within 1.5 cells ahead in the same row.
    covered: bool,
}

/// The fight and how each side's ace fell.
fn watch(o: &Opt, s: &Setup) -> (Battle, [Option<Down>; 2]) {
    let mut b = Battle::new(&o.rules, s);
    Side::BOTH.into_iter().for_each(|s| o.light[s.i()].start(&mut b, s));
    let mut down = [None, None];
    let mut lit = vec![false; s.units.len()];
    let mut ev = Vec::new();
    while !b.over {
        ev.clear();
        let input = Side::BOTH.map(|s| o.light[s.i()].aim(&b, s));
        b.step(&o.rules, &input, &mut ev);
        for e in &ev {
            if let Event::Death { unit, by, at } = e {
                let u = &b.units[*unit as usize];
                if u.ace {
                    let ahead = |t: &sim::Unit| (t.pos.x - at.x) * u.side.forward();
                    let covered = b.units.iter().any(|t| {
                        t.side == u.side && t.up() && is_tank(t.kind) && (t.pos.y - at.y).abs() < sim::CELL / 2 && ahead(t) > 0 && ahead(t) <= sim::CELL * 3 / 2
                    });
                    down[u.side.i()] = Some(Down { tick: b.tick, by: *by, at: *at, lit: lit[*unit as usize], covered });
                }
            }
        }
        // Taken after the events: the light leaves a unit in the step it dies.
        lit.iter_mut().zip(&b.units).for_each(|(l, u)| *l = u.lit);
    }
    (b, down)
}

/// What the random armies look like on each side, to spot a bias in the draw.
pub fn audit(o: &Opt) {
    let rows = par(o, o.games, |i| {
        let p = Pair::draw(o, i, Carry { plants: true, zombies: true });
        let light = SIZES[i % SIZES.len()].0;
        Side::BOTH.map(|s| {
            let a = &p.armies[s.i()];
            let sum = |f: &dyn Fn(&Troop) -> f64| a.iter().map(f).sum::<f64>();
            let def = |t: &Troop| *o.rules.unit(t.0);
            let times = |v: &sim::data::S5, t: &Troop| v[t.1 as usize - 1] as f64 / 1000.0;
            let mut l = place(&o.rules, s, a, Style::Default, &mut Rng::new(1));
            crown(&o.rules, &mut l);
            let ace = *l.iter().find(|u| u.ace).expect("ace");
            let main = |k: Kind| matches!(k, Kind::Pea | Kind::Newspaper);
            [
                a.len() as f64,
                a.iter().filter(|t| t.1 == 2).count() as f64,
                light as f64 - sum(&|t| (def(t).cost * t.1 as i32) as f64),
                sum(&|t| def(t).hp as f64 * times(&o.rules.star_hp, t)),
                sum(&|t| def(t).atk as f64 * times(&o.rules.star_atk, t) * 30.0 / def(t).interval as f64),
                (ace.star == 2) as i32 as f64,
                main(ace.kind) as i32 as f64,
                a.iter().filter(|t| main(t.0)).count() as f64,
                a.iter().filter(|t| is_tank(t.0)).count() as f64,
            ]
        })
    });
    let names = ["人数", "其中 2★", "没花掉的光", "总生命（不含甲）", "纸面每秒输出", "王牌是 2★ 的比例", "王牌是荚弩手/读报老头的比例", "荚弩手/读报老头个数", "坦克个数（含撞门汉）"];
    println!("{} 对军队，每方平均：植物 / 僵尸", rows.len());
    for (k, name) in names.iter().enumerate() {
        let m = |s: usize| rows.iter().map(|r| r[s][k]).sum::<f64>() / rows.len() as f64;
        println!("  {name}：{:.2} / {:.2}", m(0), m(1));
    }
}

/// A fight in which both sides handle the light as told; nothing else differs.
fn fight_glow(o: &Opt, s: &Setup, glow: [Glow; 2]) -> Battle {
    let mut b = Battle::new(&o.rules, s);
    Side::BOTH.into_iter().for_each(|x| Bot::Placer.light(x).start(&mut b, x));
    let mut ev = Vec::new();
    while !b.over {
        ev.clear();
        let input = Side::BOTH.map(|x| Bot::Placer.hand_with(&o.rules, &b, x, glow[x.i()]));
        b.step(&o.rules, &input, &mut ev);
    }
    b
}

/// Upper bound: every half second `side` tries in its head to keep the light on each living unit until the end.
fn fight_seer(o: &Opt, s: &Setup, side: Side, foe: Glow) -> Battle {
    fight_seer_with(o, s, side, foe, &mut |_, _| {})
}

fn fight_seer_with(o: &Opt, s: &Setup, side: Side, foe: Glow, watch: &mut dyn FnMut(&Battle, usize)) -> Battle {
    let input = |b: &Battle, on: Option<usize>| {
        let mut i = Side::BOTH.map(|x| Bot::Placer.hand_with(&o.rules, b, x, foe));
        i[side.i()].mouse = on.map(|n| b.units[n].pos);
        i
    };
    let mut b = Battle::new(&o.rules, s);
    Side::BOTH.into_iter().for_each(|x| Bot::Placer.light(x).start(&mut b, x));
    let mut on = None;
    let mut ev = Vec::new();
    while !b.over {
        if b.tick % 15 == 0 && !b.lights[side.i()].lost {
            let value = |n: usize| {
                let mut c = b.clone();
                let mut ev = Vec::new();
                while !c.over {
                    ev.clear();
                    c.step(&o.rules, &input(&c, Some(n)), &mut ev);
                }
                let hp = |s: Side| c.units.iter().filter(|u| u.side == s).map(|u| u.hp.max(0) as i64).sum::<i64>();
                (c.night_score(&[TOWERS; 2]) * side.forward(), hp(side) - hp(side.foe()))
            };
            on = (0..b.units.len()).filter(|n| b.units[*n].up()).max_by_key(|n| (value(*n), Some(*n) == on, std::cmp::Reverse(*n)));
            if let Some(n) = on {
                watch(&b, n);
            }
        }
        ev.clear();
        let i = input(&b, on);
        b.step(&o.rules, &i, &mut ev);
    }
    b
}

const GLOWS: [(Glow, &str); 4] = [(Glow::Still, "光不动"), (Glow::Own, "只照自己人"), (Glow::Ace, "能打到就点对方王牌"), (Glow::Call, "点又脆又疼的")];

/// What the seer lights, to learn from it.
pub fn seer(o: &Opt) {
    for side in Side::BOTH {
        let all: Vec<Vec<(String, i32, i32)>> = par(o, o.games, |i| {
            let mut p = Pair::new(o, i, Carry { plants: true, zombies: true });
            let s = meet(&p.strong(Side::Plants), &p.strong(Side::Zombies));
            let mut log = Vec::new();
            let mut last = None;
            fight_seer_with(o, &s, side, Glow::Ace, &mut |b, on| {
                let u = &b.units[on];
                let near = |a: &sim::Unit, r: i32| a.pos.within(u.pos, r * sim::CELL / 10);
                let who = if u.side == side {
                    let bitten = b.units.iter().any(|f| f.side != side && f.up() && near(f, 15));
                    let role = if u.ace { "自己王牌" } else if is_tank(u.kind) { "自己坦克" } else { "自己其他" };
                    format!("{role}{}", if bitten { "，有敌人贴身" } else { "" })
                } else {
                    let front = b.units.iter().filter(|f| f.side != side && f.up()).all(|f| (f.pos.x - u.pos.x) * side.forward() >= 0 || f.pos == u.pos);
                    let hurt = u.hp * 2 < u.max_hp;
                    format!("敌方{}{}{}", u.kind.zh(), if hurt { "，血不到一半" } else { "" }, if front { "，走在最前" } else { "" })
                };
                log.push((who, b.tick / 150, (last.is_some() && last != Some(on)) as i32));
                last = Some(on);
            });
            log
        });
        let flat: Vec<_> = all.iter().flatten().collect();
        let mut n: std::collections::BTreeMap<&str, [f64; 4]> = Default::default();
        for (w, t, _) in &flat {
            let e = n.entry(w).or_default();
            e[0] += 1.0;
            e[1 + (*t).min(2) as usize] += 1.0;
        }
        let total = flat.len() as f64;
        let each = [0, 1, 2].map(|k| n.values().map(|v| v[1 + k]).sum::<f64>().max(1.0));
        println!("先知照谁，{}，{} 夜；每半秒看一次，平均每夜换 {:.1} 次", NAMES[side.i()], o.games, flat.iter().map(|x| x.2).sum::<i32>() as f64 / o.games as f64);
        let mut v: Vec<_> = n.into_iter().collect();
        v.sort_by(|a, b| b.1[0].total_cmp(&a.1[0]));
        for (w, c) in v.iter().take(14) {
            println!("  {:4.0}%  头 5 秒 {:3.0}%  5–10 秒 {:3.0}%  之后 {:3.0}%  {w}", c[0] / total * 100.0, c[1] / each[0] * 100.0, c[2] / each[1] * 100.0, c[3] / each[2] * 100.0);
        }
    }
}

/// How long somebody with full life stands once the light has locked on to him: small fields, both sides with the same number
/// of units, all of the same star and without ultimates. The light of one side stays on the first enemy its bot points at; when it
/// locks he is healed up, and the clock runs until he falls. Those who outlive the fight count as longer than all others.
pub fn lock(o: &Opt) {
    locked_for(o, o.rules.lock_steps, "主光锁定（照满 3 秒）");
    // The stricter reading, which leaves nobody out: from the first moment of light.
    locked_for(o, 1, "主光照上");
}

fn locked_for(o: &Opt, held: i32, from: &str) {
    println!("从{from}到倒下：同星同数量，{} 场一格；开始计时那一刻补满血；中位数（四分位）秒", o.games);
    let q = |v: &[f64], p: usize| v.get(v.len() * p / 100).map_or("-".into(), |x| if x.is_finite() { format!("{x:.1}") } else { "未倒".into() });
    let mut whole: [Vec<f64>; 4] = Default::default();
    for count in [3, 5, 7, 10] {
        for star in 1..=5u8 {
            let rows = par(o, o.games, |i| {
                let mut rng = Rng::new(o.seed.wrapping_mul(7_000_003) + i as u64 * 64 + count as u64 * 8 + star as u64);
                let side = Side::BOTH[i % 2];
                let mut units: Layout = Vec::new();
                for (s, pool) in [(Side::Plants, &PLANTS[..]), (Side::Zombies, &ZOMBIES[..])] {
                    // Normal line-ups: at least one tank and one who hits.
                    let troops = loop {
                        let t: Vec<Troop> = (0..count).map(|_| (pool[rng.below(pool.len())], star)).collect();
                        if t.iter().any(|t| is_tank(t.0)) && t.iter().any(|t| !is_tank(t.0) && t.0 != Kind::Sunflower) {
                            break t;
                        }
                    };
                    let mut v = place(&o.rules, s, &troops, Style::Good, &mut rng);
                    crown(&o.rules, &mut v);
                    units.extend(v);
                }
                let mut b = Battle::new(&o.rules, &Setup { night: count - 2, units, side_towers: [2, 2], ..Setup::default() });
                b.units.iter_mut().for_each(|u| u.ult = -1);
                // Whom a player would pick: the first enemy the bot points at.
                let (mut him, mut since, mut ev) = (usize::MAX, None, Vec::new());
                while !b.over {
                    let mut input = Side::BOTH.map(|s| Bot::Thinker.hand(&o.rules, &b, s));
                    if him == usize::MAX {
                        let t = sim::bots::light::call(&o.rules, &b, side);
                        him = b.units.iter().position(|u| u.side != side && u.up() && Some(u.pos) == t).unwrap_or(him);
                    }
                    if let Some(u) = b.units.get(him) {
                        input[side.i()].mouse = Some(u.pos);
                    }
                    ev.clear();
                    b.step(&o.rules, &input, &mut ev);
                    if ev.iter().any(|e| matches!(e, Event::Death { unit, .. } | Event::Fall { unit, .. } if *unit as usize == him)) {
                        // Below zero: fell before the lock.
                        return Some((is_tank(b.units[him].kind), since.map_or(-1.0, |t: i32| (b.tick - t) as f64 / 30.0)));
                    }
                    if since.is_none() && him < b.units.len() && b.held[side.i()] as usize == him && b.locked[side.i()] >= held && b.units[him].up() {
                        since = Some(b.tick);
                        let u = &mut b.units[him];
                        (u.hp, u.armor) = (u.max_hp, u.max_armor);
                    }
                }
                since.map(|_| (is_tank(b.units[him].kind), f64::INFINITY)).or((him < b.units.len()).then_some((false, -1.0)))
            });
            let early = rows.iter().flatten().filter(|x| x.1 < 0.0).count();
            let mut line = format!("  {count} 对 {count}，{star} 星：计时前就倒 {early}/{}；", rows.iter().flatten().count());
            for (k, name) in [(false, "非坦克"), (true, "坦克")] {
                let mut v: Vec<f64> = rows.iter().flatten().filter(|x| x.0 == k && x.1 >= 0.0).map(|x| x.1).collect();
                v.sort_by(f64::total_cmp);
                line += &format!(" {name} n={} {}（{} 到 {}）", v.len(), q(&v, 50), q(&v, 25), q(&v, 75));
                whole[k as usize + if star == 5 { 2 } else { 0 }].extend(v);
            }
            println!("{line}");
        }
    }
    for (v, name) in whole.iter_mut().zip(["1 到 4 星非坦克", "1 到 4 星坦克", "5 星非坦克", "5 星坦克"]) {
        v.sort_by(f64::total_cmp);
        // 95% interval of a median from the order of the values.
        let half = (0.98 * (v.len() as f64).sqrt()) as usize;
        let at = |n: usize| v.get(n).copied().unwrap_or(f64::NAN);
        println!("  合计 {name}：n={} 中位数 {} [{:.1}, {:.1}]", v.len(), q(v, 50), at((v.len() / 2).saturating_sub(half)), at(v.len() / 2 + half));
    }
}

/// Test 3 on single nights: the same strong layouts, only the light of one side is handled differently.
pub fn lights(o: &Opt) {
    let rows = par(o, o.games, |i| {
        let mut p = Pair::new(o, i, Carry { plants: true, zombies: true });
        let fights: Vec<Setup> = (0..GAMES).map(|_| meet(&p.strong(Side::Plants), &p.strong(Side::Zombies))).collect();
        Side::BOTH.map(|side| {
            let rate = |f: &dyn Fn(&Setup) -> Battle| fights.iter().map(|s| result(&f(s), side)[0]).sum::<f64>() / GAMES as f64;
            let mut v = GLOWS.map(|g| {
                let mut both = [Glow::Ace; 2];
                both[side.i()] = g.0;
                rate(&|s| fight_glow(o, s, both))
            })
            .to_vec();
            v.push(rate(&|s| fight_seer(o, s, side, Glow::Ace)));
            v
        })
    });
    println!("测试 3，单夜，1–2★：{} 对军队，每对 {GAMES} 组强阵，只换一方的照光方法；对手能打到就点对方王牌", rows.len());
    for s in 0..2 {
        for (k, name) in GLOWS.iter().map(|g| g.1).chain(["先知（上限，人做不到）"]).enumerate() {
            let rate = mean(&rows.iter().map(|r| r[s][k]).collect::<Vec<_>>());
            let v = versus_all(&rows.iter().map(|r| (r[s][k], r[s][0])).collect::<Vec<_>>());
            let verdict = if k == 0 { "" } else if k == 4 { "  只记录" } else if v.lo >= 60.0 && v.hi <= 75.0 { "  过" } else if v.hi >= 60.0 && v.lo <= 75.0 { "  接近" } else { "  不过" };
            println!("  {} {name}：胜率 {rate}；换算成对光不动 {v}{verdict}", NAMES[s]);
        }
    }
}
/// Second by second: where each light is, whom it covers, how much each side has dealt.
pub fn trace(o: &Opt) {
    let mut p = Pair::new(o, o.seed as usize, Carry { plants: true, zombies: true });
    let s = meet(&p.strong(Side::Plants), &p.strong(Side::Zombies));
    println!("{}", draw(&s.units));
    let name = |n: usize| format!("{}{}★#{n}{}", s.units[n].kind.zh(), s.units[n].star, if s.units[n].ace { "王牌" } else { "" });
    let mut b = Battle::new(&o.rules, &s);
    Side::BOTH.into_iter().for_each(|s| o.light[s.i()].start(&mut b, s));
    let mut ev = Vec::new();
    loop {
        if b.tick % 30 == 0 || b.over {
            let side = |i: usize| {
                let l = &b.lights[i];
                let at = l.pos.to_cells();
                let lit: Vec<String> = b.units.iter().enumerate().filter(|(_, u)| u.side.i() == i && u.lit).map(|(n, _)| name(n)).collect();
                let ace = b.units.iter().find(|u| u.side.i() == i && u.ace).map_or(String::new(), |u| {
                    let c = u.pos.to_cells();
                    if u.alive() { format!("王牌在({:.1},{:.1})", c[0], c[1]) } else { "王牌已倒".to_string() }
                });
                let dealt: i32 = b.units.iter().filter(|u| u.side.i() == i).map(|u| u.dealt / 10).sum();
                let state = if l.lost { "熄灭到本夜结束" } else if l.out > 0 { "熄灭中" } else { "亮" };
                format!("{} 光({:.1},{:.1}){state} 照到[{}] {ace} 总输出{dealt}", NAMES[i], at[0], at[1], lit.join(" "))
            };
            println!("{:4.1}s {}\n      {}", b.tick as f64 / 30.0, side(0), side(1));
        }
        if b.over {
            break;
        }
        let input = Side::BOTH.map(|s| o.light[s.i()].aim(&b, s));
        b.step(&o.rules, &input, &mut ev);
    }
}

/// A few telling fights as text.
pub fn tell(o: &Opt) {
    for i in 0..o.games.min(6) {
        let mut p = Pair::new(o, i + 1000, Carry { plants: true, zombies: true });
        let back = p.lay(o, Side::Plants, Style::Col(COLS));
        let (sp, sz) = (p.strong(Side::Plants), p.strong(Side::Zombies));
        let worst = [p.band(Side::Plants, 0, 10), p.band(Side::Zombies, 0, 10)];
        for (name, a, b) in [("强阵 对 强阵", &sp, &sz), ("植物全放最后列 对 僵尸强阵", &back, &sz), ("植物最差 对 僵尸强阵", &worst[0], &sz), ("植物强阵 对 僵尸最差", &sp, &worst[1])] {
            let s = meet(a, b);
            println!("== 第 {i} 组，{name}\n{}{}", draw(&s.units), timeline::tell(&o.rules, &s));
        }
    }
}
