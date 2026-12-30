//! Tests over whole matches: 1 (placing against the default bot), 7 to 10 and 19.

use crate::common::*;
use sim::bots::planner::{play, Bot, Glow, Habit};
use sim::game::{Deck, Mode};
use sim::{Event, Kind, Match, MatchEvent, Phase, Side};

#[derive(Clone, Default)]
struct Record {
    winner: Option<Side>,
    nights: usize,
    /// Steps without planning.
    steps: i32,
    fights: Vec<i32>,
    late: usize,
    /// Side that lost the first side tower, and the night.
    first_down: Option<Side>,
    down_night: Option<usize>,
    /// Night scores of the plants.
    scores: Vec<i32>,
    /// Nights in which an ace fell first: side, and whether that side still came out ahead.
    ace_first: Vec<(Side, f64)>,
    ace_early: [usize; 2],
    ace_nights: [usize; 2],
    blooms: [usize; 2],
    /// Night of the first bloom per side, and nights played from then on.
    bloom_night: [Option<usize>; 2],
    /// Sealed nights: first try and later ones, each as tried and safe.
    buds: [[usize; 2]; 2],
    /// Highest star on each side at the end.
    top: [u8; 2],
    /// A match is decided by its last tower; a draw has no winner.
    sour: usize,
}

fn decks(ace: Kind) -> [Deck; 2] {
    Deck::garden(Kind::Pea, ace)
}

fn run(o: &Opt, seed: u64, bots: [Bot; 2], ace: Kind) -> Record {
    run_as(o, seed, bots, o.habits(), ace)
}

fn run_as(o: &Opt, seed: u64, bots: [Bot; 2], habits: [Habit; 2], ace: Kind) -> Record {
    let decks = decks(ace);
    let mut m = Match::new(&o.rules, seed, decks, Mode::COMPUTER, &mut Vec::new());
    let mut r = Record::default();
    let mut first_ace: Option<Side> = None;
    let mut tried = [std::collections::BTreeSet::new(), std::collections::BTreeSet::new()];
    play(&o.rules, &mut m, bots, habits, seed, |m, ev| {
        r.steps += (m.phase != Phase::Plan) as i32;
        for e in ev {
            match e {
                MatchEvent::Revealed => first_ace = None,
                MatchEvent::Fight(Event::Death { unit, .. }) => {
                    let b = m.battle.as_ref().expect("fight");
                    let u = &b.units[*unit as usize];
                    // The light has been passed on by now, so ask who carried it at the start.
                    let first = m.setup().units.iter().any(|s| s.ace && s.who == u.who && s.kind == u.kind);
                    if first && !u.bud {
                        first_ace = first_ace.or(Some(u.side));
                        r.ace_early[u.side.i()] += (b.tick <= 150) as usize;
                    }
                }
                MatchEvent::TowerBroken { side, tower } if *tower != sim::board::Tower::Main => {
                    r.first_down = r.first_down.or(Some(*side));
                    r.down_night = r.down_night.or(Some(m.night as usize));
                }
                MatchEvent::Bloomed { side, .. } => {
                    r.blooms[side.i()] += 1;
                    let first = &mut r.bloom_night[side.i()];
                    *first = first.or(Some(m.night as usize));
                }
                MatchEvent::BudSafe { side, id } | MatchEvent::BudTorn { side, id } => {
                    let safe = matches!(e, MatchEvent::BudSafe { .. });
                    // Second tries are those of a candidate that has been here before.
                    let k = !tried[side.i()].insert(*id) as usize;
                    r.buds[k][0] += 1;
                    r.buds[k][1] += safe as usize;
                }
                MatchEvent::NightEnds { score } => {
                    let b = m.battle.as_ref().expect("fight");
                    r.fights.push(b.tick);
                    r.late += (b.tick >= o.rules.dawn) as usize;
                    r.sour += b.winner.is_some_and(|w| score * w.forward() < 0) as usize;
                    for s in Side::BOTH {
                        r.ace_nights[s.i()] += m.setup().units.iter().any(|u| u.kind.side() == s && u.ace && u.bud.is_none()) as usize;
                    }
                    if let Some(s) = first_ace {
                        r.ace_first.push((s, ((score * s.forward()).signum() + 1) as f64 / 2.0));
                    }
                }
                _ => {}
            }
        }
    });
    r.winner = m.winner;
    r.nights = m.night as usize;
    r.scores = m.scores.clone();
    r.top = [0, 1].map(|i| m.players[i].units.iter().map(|u| u.star).max().unwrap_or(0));
    r
}

fn points(r: &Record, side: Side) -> f64 {
    r.winner.map_or(0.5, |w| (w == side) as i32 as f64)
}

fn percentile(v: &mut [f64], p: usize) -> f64 {
    v.sort_by(f64::total_cmp);
    v[(v.len() * p / 100).min(v.len() - 1)]
}

fn describe(o: &Opt, rs: &[Record]) {
    let mut min: Vec<f64> = rs.iter().map(|r| (r.steps as f64 / 30.0 + r.nights as f64 * 20.0) / 60.0).collect();
    let mut fights: Vec<f64> = rs.iter().flat_map(|r| r.fights.iter().map(|t| *t as f64 / 30.0)).collect();
    let nights = rs.iter().map(|r| r.nights).sum::<usize>() as f64;
    let sum = |f: &dyn Fn(&Record) -> usize| rs.iter().map(f).sum::<usize>() as f64;
    println!(
        "    每局 {:.1} 夜，时长（布阵按 20 秒）中位数 {:.1} 分钟，九成在 {:.1}–{:.1}；交战中位数 {:.1} 秒，拖到天亮 {:.0}%；清场却吃亏 {:.1}%；平局 {:.1}%",
        nights / rs.len() as f64,
        percentile(&mut min, 50),
        percentile(&mut min, 5),
        percentile(&mut min, 95),
        percentile(&mut fights, 50),
        sum(&|r| r.late) / nights * 100.0,
        sum(&|r| r.sour) / nights * 100.0,
        sum(&|r| r.winner.is_none() as usize) / rs.len() as f64 * 100.0
    );
    println!(
        "    绽放：每局 植物 {:.2} 僵尸 {:.2} 次；终局最高星平均 {:.1} / {:.1}；王牌 5 秒内倒下 {:.1}% / {:.1}%",
        sum(&|r| r.blooms[0]) / rs.len() as f64,
        sum(&|r| r.blooms[1]) / rs.len() as f64,
        sum(&|r| r.top[0] as usize) / rs.len() as f64,
        sum(&|r| r.top[1] as usize) / rs.len() as f64,
        sum(&|r| r.ace_early[0]) / sum(&|r| r.ace_nights[0]).max(1.0) * 100.0,
        sum(&|r| r.ace_early[1]) / sum(&|r| r.ace_nights[1]).max(1.0) * 100.0
    );
    let mut down: Vec<f64> = rs.iter().filter_map(|r| r.down_night.map(|n| n as f64)).collect();
    if !down.is_empty() {
        let one = down.len() as f64 / rs.len() as f64 * 100.0;
        println!("    第一座侧塔碎在第 {:.0} 夜（中位数，九成在 {:.0}–{:.0}）；整局没碎侧塔的 {:.0}%", percentile(&mut down, 50), percentile(&mut down, 5), percentile(&mut down, 95), 100.0 - one);
    }
    let share = |a: f64, b: f64| if b > 0.0 { a / b * 100.0 } else { f64::NAN };
    let n = rs.len() as f64;
    let first: Vec<usize> = rs.iter().flat_map(|r| r.bloom_night).flatten().collect();
    let mut night: Vec<f64> = first.iter().map(|x| *x as f64).collect();
    let after: usize = rs.iter().flat_map(|r| r.bloom_night.iter().flatten().map(|b| r.nights + 1 - b)).sum();
    if !night.is_empty() {
        println!(
            "    等到绽放的对局 植物 {:.0}% 僵尸 {:.0}%，任一方 {:.0}%；首次绽放夜中位数 {:.0}，之后还打 {:.1} 夜；花苞存活 第一次 {:.0}%，再次 {:.0}%",
            sum(&|r| r.bloom_night[0].is_some() as usize) / n * 100.0,
            sum(&|r| r.bloom_night[1].is_some() as usize) / n * 100.0,
            sum(&|r| r.bloom_night.iter().any(Option::is_some) as usize) / n * 100.0,
            percentile(&mut night, 50),
            after as f64 / first.len() as f64,
            share(sum(&|r| r.buds[0][1]), sum(&|r| r.buds[0][0])),
            share(sum(&|r| r.buds[1][1]), sum(&|r| r.buds[1][0]))
        );
    }
    let _ = o;
}

const ACES: [(Kind, &str); 2] = [(Kind::Charger, "撞门汉"), (Kind::Newspaper, "读报老头")];

fn aces(o: &Opt) -> Vec<(Kind, &'static str)> {
    ACES.into_iter().filter(|(k, _)| o.ace.is_none_or(|a| a == *k)).collect()
}

/// Test 1: the placing bot against another one, each side half of the time.
pub fn placing(o: &Opt, good: Bot, good_name: &str, other: Bot, name: &str) {
    println!("{good_name} 对 {name}，整局，每种王牌 {} 局（双方各用一半植物一半僵尸），买牌方式完全相同", o.games);
    for (ace, ace_name) in aces(o) {
        let rows = par(o, o.games, |i| {
            // The same cards are dealt twice, with the bots on opposite sides.
            let seed = o.seed.wrapping_mul(9_000_011) + (i / 2) as u64;
            let side = Side::BOTH[i % 2];
            let bots = if side == Side::Plants { [good, other] } else { [other, good] };
            (side, run(o, seed, bots, ace))
        });
        // Both matches of one deal count as one observation.
        let deals: Vec<f64> = rows.chunks(2).map(|c| c.iter().map(|(s, r)| points(r, *s)).sum::<f64>() / c.len() as f64).collect();
        let all = mean(&deals);
        println!("  僵尸王牌 {ace_name}：{good_name}赢 {all} 组牌  {}", if all.lo >= 85.0 { "过" } else { "不过" });
        for s in Side::BOTH {
            let v: Vec<f64> = rows.iter().filter(|x| x.0 == s).map(|(s, r)| points(r, *s)).collect();
            let nights: Vec<f64> = rows.iter().filter(|x| x.0 == s).flat_map(|(s, r)| r.scores.iter().map(|n| ((n * s.forward()).signum() + 1) as f64 / 2.0)).collect();
            println!("    {good_name}用{}：整局 {}；单夜占便宜 {:.1}%", if s == Side::Plants { "植物" } else { "僵尸" }, mean(&v), nights.iter().sum::<f64>() / nights.len() as f64 * 100.0);
        }
        for s in Side::BOTH {
            // The other bot plays side `s` here.
            let v: Vec<f64> = rows.iter().filter(|x| x.0 != s).map(|(_, r)| points(r, s)).collect();
            let m = mean(&v);
            println!("    漏洞：{name}的{}打赢{good_name}的{} {m}  {}", SIDES[s.i()], SIDES[s.foe().i()], if m.hi <= 15.0 { "过" } else { "不过，要求 ≤15" });
        }
        describe(o, &rows.into_iter().map(|x| x.1).collect::<Vec<_>>());
    }
}

const SIDES: [&str; 2] = ["植物", "僵尸"];

/// Tests 7 to 10 and 19 with one and the same bot on both sides.
pub fn mirror(o: &Opt, bot: Bot, name: &str) {
    println!("{name} 对 {name}，整局，每种王牌 {} 局", o.games);
    for (ace, ace_name) in aces(o) {
        let rs = par(o, o.games, |i| run(o, o.seed.wrapping_mul(9_000_011) + i as u64, [bot; 2], ace));
        println!("  僵尸王牌 {ace_name}：植物赢 {}", mean(&rs.iter().map(|r| points(r, Side::Plants)).collect::<Vec<_>>()));
        let down: Vec<f64> = rs.iter().filter_map(|r| r.first_down.map(|s| points(r, s))).collect();
        if down.len() > 1 {
            println!("    先碎侧塔的一方最后赢 {}", mean(&down));
        }
        let ace: Vec<f64> = rs.iter().flat_map(|r| r.ace_first.iter().map(|x| x.1)).collect();
        if ace.len() > 1 {
            println!("    王牌先倒的一方仍占便宜 {}（按夜算，同一局的夜并不独立）", mean(&ace));
        }
        describe(o, &rs);
    }
}

/// Where the imbalance of whole matches comes from: every night on its own.
pub fn nights(o: &Opt, bot: Bot, name: &str) {
    #[derive(Clone, Copy, Default)]
    struct Night {
        units: [f64; 2],
        stars: [f64; 2],
        worth: [f64; 2],
        clear: [f64; 2],
        loss: [f64; 2],
        bud: [f64; 2],
        ahead: f64,
        open: [f64; 2],
    }
    for (ace, ace_name) in aces(o) {
        let all = par(o, o.games, |i| {
            let decks = decks(ace);
            let seed = o.seed.wrapping_mul(9_000_011) + i as u64;
            let mut m = Match::new(&o.rules, seed, decks, Mode::COMPUTER, &mut Vec::new());
            let mut v: Vec<Night> = Vec::new();
            let mut before = [[0; 3]; 2];
            play(&o.rules, &mut m, [bot; 2], o.habits(), seed, |m, ev| {
                for e in ev {
                    match e {
                        MatchEvent::Revealed => before = [m.players[0].towers, m.players[1].towers],
                        MatchEvent::NightEnds { score } => {
                            let b = m.battle.as_ref().expect("fight");
                            let of = |s: usize| m.players[s].units.iter();
                            let both = |f: &dyn Fn(usize) -> f64| [f(0), f(1)];
                            v.push(Night {
                                units: both(&|s| of(s).count() as f64),
                                stars: both(&|s| of(s).map(|u| u.star as f64).sum::<f64>() / of(s).count().max(1) as f64),
                                worth: both(&|s| of(s).map(|u| u.spent as f64).sum()),
                                clear: both(&|s| (b.winner.map(Side::i) == Some(s)) as i32 as f64),
                                loss: both(&|s| before[s].iter().sum::<i32>() as f64 - m.players[s].towers.iter().sum::<i32>() as f64),
                                bud: both(&|s| b.units.iter().any(|x| x.bud && x.side.i() == s) as i32 as f64),
                                ahead: (score.signum() + 1) as f64 / 2.0,
                                open: both(&|s| (1..=sim::board::ROWS).filter(|r| of(s).all(|u| u.cell.row != *r)).count() as f64),
                            });
                        }
                        _ => {}
                    }
                }
            });
            v
        });
        println!("{name} 对 {name}，僵尸王牌 {ace_name}，{} 局，植物 / 僵尸", o.games);
        println!("  夜  局数  人数       平均星     投入的光     没人的行   植物占便宜          清场%      塔损       有花苞%");
        for n in 0..o.rules.last_night as usize {
            let v: Vec<Night> = all.iter().filter_map(|m| m.get(n).copied()).collect();
            if v.len() < 20 {
                break;
            }
            let m = |f: &dyn Fn(&Night) -> f64| v.iter().map(f).sum::<f64>() / v.len() as f64;
            let two = |f: &dyn Fn(&Night) -> [f64; 2], d: usize| format!("{:.d$}/{:.d$}", m(&|x| f(x)[0]), m(&|x| f(x)[1]));
            println!(
                "  {:2} {:5}  {:9}  {:9}  {:11}  {:8}  {}  {:8}  {:9}  {}",
                n + 1,
                v.len(),
                two(&|x| x.units, 1),
                two(&|x| x.stars, 2),
                two(&|x| x.worth, 1),
                two(&|x| x.open, 1),
                mean(&v.iter().map(|x| x.ahead).collect::<Vec<_>>()),
                two(&|x| x.clear.map(|c| c * 100.0), 0),
                two(&|x| x.loss, 2),
                two(&|x| x.bud.map(|c| c * 100.0), 0)
            );
        }
        // Nights by who has a bud standing idle.
        let v: Vec<Night> = all.iter().flatten().copied().collect();
        for (label, want) in [("双方都没有花苞", [0.0, 0.0]), ("只有植物有", [1.0, 0.0]), ("只有僵尸有", [0.0, 1.0]), ("双方都有", [1.0, 1.0])] {
            let w: Vec<f64> = v.iter().filter(|x| x.bud == want).map(|x| x.ahead).collect();
            if w.len() > 1 {
                println!("  {label}：{} 夜，植物占便宜 {}", w.len(), mean(&w));
            }
        }
    }
}

/// Where two bots put their zombies against default plants, to find out what the rule of thumb gets wrong.
pub fn habits(o: &Opt) {
    let kinds = [Kind::Charger, Kind::Normal, Kind::Buckethead, Kind::Digger];
    for (bot, name) in [(Bot::Default, "默认"), (Bot::Placer, "会摆"), (Bot::Thinker, "试摆")] {
        let rows = par(o, o.games, |i| {
            let mut m = Match::new(&o.rules, o.seed.wrapping_mul(9_000_011) + i as u64, decks(Kind::Charger), Mode::COMPUTER, &mut Vec::new());
            // Per kind: count, column, in the ace's row, next to it, in a nut's row, an own unit ahead.
            let mut v = [[0.0; 6]; 4];
            play(&o.rules, &mut m, [Bot::Default, bot], o.habits(), i as u64, |m, ev| {
                if !ev.contains(&MatchEvent::Revealed) || m.night < 2 {
                    return;
                }
                let plants = &m.players[0].units;
                let pea = plants.iter().find(|u| u.kind == Kind::Pea).map(|u| u.cell.row);
                let mine = &m.players[1].units;
                for u in mine {
                    let Some(k) = kinds.iter().position(|k| *k == u.kind) else { continue };
                    let row = u.cell.row;
                    let add = [
                        1.0,
                        u.cell.col as f64,
                        (pea == Some(row)) as i32 as f64,
                        pea.is_some_and(|p| p.abs_diff(row) == 1) as i32 as f64,
                        plants.iter().any(|p| p.kind == Kind::Nut && p.cell.row == row) as i32 as f64,
                        mine.iter().any(|f| f.cell.row == row && f.cell.col < u.cell.col && f.kind != Kind::Digger) as i32 as f64,
                    ];
                    v[k].iter_mut().zip(add).for_each(|(a, b)| *a += b);
                }
            });
            (points_of(&m, Side::Zombies), v)
        });
        println!("{name}僵尸 对 默认植物：整局赢 {}", mean(&rows.iter().map(|r| r.0).collect::<Vec<_>>()));
        for (k, kind) in kinds.iter().enumerate() {
            let s = |n: usize| rows.iter().map(|r| r.1[k][n]).sum::<f64>();
            let p = |n: usize| s(n) / s(0).max(1.0) * 100.0;
            println!("  {}：平均第 {:.1} 列；在荚弩手那行 {:.0}%，紧邻一行 {:.0}%；在核桃那行 {:.0}%；前面有自己人 {:.0}%", kind.zh(), s(1) / s(0).max(1.0), p(2), p(3), p(4), p(5));
        }
    }
}

fn points_of(m: &Match, side: Side) -> f64 {
    m.winner.map_or(0.5, |w| (w == side) as i32 as f64)
}

/// How often every skill is used from three stars on, when first, and what it adds.
pub fn casts(o: &Opt) {
    #[derive(Clone, Copy, Default)]
    struct Use {
        nights: f64,
        cast_nights: f64,
        casts: f64,
        first: f64,
        skill: f64,
        dealt: f64,
        attacks: f64,
        ready_nights: f64,
        ready: f64,
    }
    let kinds = Kind::ALL;
    for (ace, ace_name) in aces(o) {
        let all = par(o, o.games, |i| {
            // Three stars first, then four.
            let mut v = vec![Use::default(); 2 * kinds.len()];
            let mut full: Vec<bool> = Vec::new();
            let seed = o.seed.wrapping_mul(9_000_011) + i as u64;
            let mut m = Match::new(&o.rules, seed, decks(ace), Mode::COMPUTER, &mut Vec::new());
            let mut first: Vec<Option<i32>> = Vec::new();
            play(&o.rules, &mut m, [Bot::Placer; 2], o.habits(), seed, |m, ev| {
                let Some(b) = &m.battle else { return };
                let slot = |n: u16| {
                    let u = &b.units[n as usize];
                    matches!(u.star, 3 | 4).then(|| kinds.iter().position(|k| *k == u.kind).expect("known kind") + (u.star as usize - 3) * kinds.len())
                };
                for e in ev {
                    match e {
                        MatchEvent::Revealed => {
                            first.clear();
                            full.clear();
                        }
                        MatchEvent::Fight(Event::SkillReady { unit, .. }) => {
                            full.resize(b.units.len(), false);
                            if let (Some(k), false) = (slot(*unit), full[*unit as usize]) {
                                full[*unit as usize] = true;
                                v[k].ready_nights += 1.0;
                                v[k].ready += b.tick as f64 / 30.0;
                            }
                        }
                        MatchEvent::Fight(Event::Cast { unit, .. }) => {
                            if let Some(k) = slot(*unit) {
                                v[k].casts += 1.0;
                                first.resize(b.units.len(), None);
                                if first[*unit as usize].is_none() {
                                    first[*unit as usize] = Some(b.tick);
                                    v[k].cast_nights += 1.0;
                                    v[k].first += b.tick as f64 / 30.0;
                                }
                            }
                        }
                        MatchEvent::Fight(Event::AttackStart { unit, .. }) => slot(*unit).into_iter().for_each(|k| v[k].attacks += 1.0),
                        MatchEvent::Fight(Event::Hit { by, lost, armor, cause, .. }) => {
                            if let Some(k) = slot(*by) {
                                let d = (lost + armor) as f64 / 10.0;
                                v[k].dealt += d;
                                if *cause == sim::battle::Cause::Skill {
                                    v[k].skill += d;
                                }
                            }
                        }
                        MatchEvent::NightEnds { .. } => (0..b.units.len() as u16).filter_map(slot).for_each(|k| v[k].nights += 1.0),
                        _ => {}
                    }
                }
            });
            v
        });
        println!("会摆 对 会摆，僵尸王牌 {ace_name}，{} 局；{}", o.games, if o.hands { "会手动放，反应 0.6 秒" } else { "没人管，等满时间自动放" });
        println!("      角色        夜数  一次都没放的夜  每夜几次  第一次放(秒)  第一次能放(秒，占夜数)  技能占输出  每夜普攻");
        let n = kinds.len();
        let far = |k: usize| matches!(o.rules.unit(kinds[k % n]).class, sim::data::Class::Direct | sim::data::Class::Lob);
        let aid = |k: usize| o.rules.unit(kinds[k % n]).class == sim::data::Class::Support;
        for star in 0..2 {
            let mut rows: Vec<(String, Vec<usize>)> = vec![
                ("远程".into(), (star * n..(star + 1) * n).filter(|k| far(*k)).collect()),
                ("近战".into(), (star * n..(star + 1) * n).filter(|k| !far(*k) && !aid(*k)).collect()),
            ];
            rows.extend((star * n..(star + 1) * n).map(|k| (kinds[k % n].zh().to_string(), vec![k])));
            for (name, which) in rows {
                let s = |f: &dyn Fn(&Use) -> f64| all.iter().map(|v| which.iter().map(|k| f(&v[*k])).sum::<f64>()).sum::<f64>();
                let nights = s(&|u| u.nights);
                if nights < 1.0 {
                    continue;
                }
                let ready = if star == 1 { format!("{:5.1}，{:3.0}%", s(&|u| u.ready) / s(&|u| u.ready_nights).max(1.0), s(&|u| u.ready_nights) / nights * 100.0) } else { "—".to_string() };
                println!(
                    "  {}★  {:　<5} {:6.0}  {:12.0}%  {:8.2}  {:10.1}  {:>18}  {:8.0}%  {:8.1}",
                    star + 3,
                    name,
                    nights,
                    100.0 - s(&|u| u.cast_nights) / nights * 100.0,
                    s(&|u| u.casts) / nights,
                    s(&|u| u.first) / s(&|u| u.cast_nights).max(1.0),
                    ready,
                    s(&|u| u.skill) / s(&|u| u.dealt).max(1.0) * 100.0,
                    s(&|u| u.attacks) / nights
                );
            }
        }
    }
}

/// Test 3 over whole matches, with three and four stars: only the light of one side differs.
pub fn glow(o: &Opt) {
    let plans = [(Glow::Still, "光不动"), (Glow::Own, "只照自己人"), (Glow::Ace, "能打到就点对方王牌"), (Glow::Call, "点又脆又疼的")];
    for (ace, ace_name) in aces(o) {
        println!("测试 3，整局，僵尸王牌 {ace_name}，会摆 对 会摆，每格 {} 局；对手能打到就点对方王牌", o.games);
        for side in Side::BOTH {
            let wins: Vec<Vec<(f64, f64)>> = plans
                .iter()
                .map(|(g, _)| {
                    par(o, o.games, |i| {
                        let mut h = o.habits();
                        h[side.foe().i()].glow = Glow::Ace;
                        h[side.i()].glow = *g;
                        let r = run_as(o, o.seed.wrapping_mul(9_000_011) + i as u64, [Bot::Placer; 2], h, ace);
                        let nights = r.scores.iter().map(|n| ((n * side.forward()).signum() + 1) as f64 / 2.0).sum::<f64>() / r.scores.len() as f64;
                        (points(&r, side), nights)
                    })
                })
                .collect();
            for (k, (_, name)) in plans.iter().enumerate() {
                let col = |f: &dyn Fn(&(f64, f64)) -> f64| (wins[k].iter().map(f).collect::<Vec<_>>(), wins[0].iter().map(f).collect::<Vec<_>>());
                let ((a, b), (na, nb)) = (col(&|x| x.0), col(&|x| x.1));
                let vs = |a: &[f64], b: &[f64]| versus_all(&a.iter().copied().zip(b.iter().copied()).collect::<Vec<_>>());
                println!("  {} {name}：整局赢 {}，换算成对光不动 {}；单夜占便宜 {:.1}%，换算 {:.1}", SIDES[side.i()], mean(&a), vs(&a, &b), mean(&na).p, vs(&na, &nb).p);
            }
        }
    }
}

/// One line per ace: the balance between equal bots, for comparing settings on the same deals.
pub fn even(o: &Opt) {
    for (ace, ace_name) in aces(o) {
        for (bot, name) in [(Bot::Placer, "会摆"), (Bot::Default, "默认")] {
            let rs = par(o, o.games, |i| run(o, o.seed.wrapping_mul(9_000_011) + i as u64, [bot; 2], ace));
            let nights: Vec<f64> = rs.iter().map(|r| r.scores.iter().map(|n| (n.signum() + 1) as f64 / 2.0).sum::<f64>() / r.scores.len() as f64).collect();
            println!("  {ace_name} {name}：植物整局赢 {}，单夜占便宜 {:.1}%", mean(&rs.iter().map(|r| points(r, Side::Plants)).collect::<Vec<_>>()), mean(&nights).p);
        }
    }
}

#[derive(Clone, Copy)]
struct Bud {
    side: Side,
    again: bool,
    safe: bool,
    alive: bool,
    cleared: bool,
    /// 1 when its side came out ahead that night, one half when level.
    ahead: f64,
    /// Share of its friends that stood within two cells of it.
    near: f64,
    game: usize,
}

/// Sealed units over whole matches between the given bots.
fn sealed(o: &Opt, bots: [Bot; 2], ace: Kind) -> Vec<Bud> {
    par(o, o.games, |i| {
        let mut m = Match::new(&o.rules, o.seed.wrapping_mul(9_000_011) + i as u64, decks(ace), Mode::COMPUTER, &mut Vec::new());
        let mut out: Vec<Bud> = Vec::new();
        let mut tried = std::collections::BTreeSet::new();
        play(&o.rules, &mut m, bots, o.habits(), i as u64, |m, ev| {
            for e in ev {
                let (MatchEvent::NightEnds { score }, Some(b)) = (e, &m.battle) else { continue };
                for u in b.units.iter().filter(|u| u.bud) {
                    let f = m.players[u.side.i()].units.iter().find(|f| Some(f.id) == u.who).expect("sealed unit");
                    let safe = u.alive() || u.bud_safe;
                    let mates: Vec<_> = b.units.iter().filter(|x| x.side == u.side && x.who != u.who && x.who.is_some()).collect();
                    let near = mates.iter().filter(|x| x.home.col.abs_diff(u.home.col) <= 2 && x.home.row.abs_diff(u.home.row) <= 2).count();
                    out.push(Bud {
                        near: near as f64 / mates.len().max(1) as f64,
                        side: u.side,
                        again: !tried.insert((u.side.i(), f.id)),
                        safe,
                        alive: u.alive(),
                        cleared: b.winner == Some(u.side),
                        ahead: ((score * u.side.forward()).signum() + 1) as f64 / 2.0,
                        game: i,
                    });
                }
            }
        });
        out
    })
    .into_iter()
    .flatten()
    .collect()
}

/// Mean over matches, because nights of one match are not independent.
fn by_game(v: &[&Bud], f: &dyn Fn(&Bud) -> f64) -> Share {
    let mut per: std::collections::BTreeMap<usize, (f64, f64)> = Default::default();
    for b in v {
        let e = per.entry(b.game).or_default();
        *e = (e.0 + f(b), e.1 + 1.0);
    }
    // Ratio of sums with the spread of the matches around it.
    let n: f64 = per.values().map(|x| x.1).sum();
    let p = per.values().map(|x| x.0).sum::<f64>() / n.max(1.0);
    let k = per.len().max(2) as f64;
    let var = per.values().map(|x| (x.0 - p * x.1).powi(2)).sum::<f64>() * k / (k - 1.0) / (n * n).max(1.0);
    let half = 1.96 * var.sqrt();
    Share { p: p * 100.0, lo: (p - half) * 100.0, hi: (p + half) * 100.0, n: v.len() }
}

/// Test 12: how many sealed units are held, first try and later.
pub fn buds(o: &Opt) {
    buds_of(o, Bot::Placer, "会摆")
}

/// Test 12 with one and the same bot on both sides.
pub fn buds_of(o: &Opt, bot: Bot, name: &str) {
    for (ace, ace_name) in aces(o) {
        let all = sealed(o, [bot; 2], ace);
        println!("测试 12，僵尸王牌 {ace_name}，{name} 对 {name}，{} 局；目标：第一次 45 到 65，再次 60 到 80", o.games);
        for again in [false, true] {
            for side in [None, Some(Side::Plants), Some(Side::Zombies)] {
                let v: Vec<&Bud> = all.iter().filter(|b| b.again == again && side.is_none_or(|s| s == b.side)).collect();
                if v.len() < 20 {
                    continue;
                }
                let held = by_game(&v, &|b| b.safe as i32 as f64);
                let (lo, hi) = if again { (60.0, 80.0) } else { (45.0, 65.0) };
                let verdict = if held.lo >= lo && held.hi <= hi { "过" } else if held.hi >= lo && held.lo <= hi { "接近" } else { "不过" };
                println!(
                    "  {}{}：护住 {held}  {verdict}；其中靠撑过时间、随后倒下的 {:.0}%；那一夜占便宜 {}",
                    side.map_or("双方", |s| SIDES[s.i()]),
                    if again { "再次" } else { "第一次" },
                    by_game(&v, &|b| (b.safe && !b.alive) as i32 as f64).p,
                    by_game(&v, &|b| b.ahead)
                );
            }
        }
    }
}

/// Test 21: hiding the bud in the last column with everybody around it, against the usual way.
pub fn huddle(o: &Opt) {
    for (ace, ace_name) in aces(o) {
        println!("测试 21 抱团藏苞，僵尸王牌 {ace_name}，{} 局；要求那一夜占便宜的上限 ≤45，护住不比平常高 15 点以上", o.games);
        let usual = sealed(o, [Bot::Placer; 2], ace);
        for side in Side::BOTH {
            let mut bots = [Bot::Placer; 2];
            bots[side.i()] = Bot::Huddler;
            let huddled = sealed(o, bots, ace);
            let pick = |v: &[Bud]| v.iter().filter(|b| b.side == side).copied().collect::<Vec<_>>();
            let (a, b) = (pick(&usual), pick(&huddled));
            let show = |v: &[Bud], f: &dyn Fn(&Bud) -> f64| by_game(&v.iter().collect::<Vec<_>>(), f);
            let (h0, h1) = (show(&a, &|b| b.safe as i32 as f64), show(&b, &|b| b.safe as i32 as f64));
            let (w0, w1) = (show(&a, &|b| b.ahead), show(&b, &|b| b.ahead));
            println!(
                "  {}：护住 平常 {h0}，抱团 {h1}，差 {:+.1}  {}；那一夜占便宜 平常 {w0}，抱团 {w1}  {}；清场 平常 {:.0}% 抱团 {:.0}%；队友在 2 格内的 平常 {:.0}% 抱团 {:.0}%",
                SIDES[side.i()],
                h1.p - h0.p,
                if h1.p - h0.p <= 15.0 { "过" } else { "不过" },
                if w1.hi <= 45.0 { "过" } else if w1.lo <= 45.0 { "接近" } else { "不过" },
                show(&a, &|b| b.cleared as i32 as f64).p,
                show(&b, &|b| b.cleared as i32 as f64).p,
                show(&a, &|b| b.near).p,
                show(&b, &|b| b.near).p
            );
        }
    }
}
/// How long one planning of a night takes, per bot, over whole matches.
pub fn plan_time(o: &Opt) {
    for (bot, name) in [(Bot::Placer, "会摆"), (Bot::Thinker, "试摆")] {
        let mut ms: Vec<f64> = Vec::new();
        for i in 0..o.games.min(60) as u64 {
            let mut m = Match::new(&o.rules, o.seed * 1000 + i, decks(Kind::Charger), Mode::COMPUTER, &mut Vec::new());
            let mut rng = sim::rng::Rng::new(i);
            let mut ev = Vec::new();
            while m.phase != Phase::Over {
                if m.phase == Phase::Plan {
                    Bot::Placer.plan(&o.rules, &mut m, Side::Plants, &mut rng, &mut ev);
                    let t = std::time::Instant::now();
                    bot.plan(&o.rules, &mut m, Side::Zombies, &mut rng, &mut ev);
                    ms.push(t.elapsed().as_secs_f64() * 1000.0);
                }
                m.step(&o.rules, &Default::default(), &mut ev);
                ev.clear();
            }
        }
        let n = ms.len();
        println!("{name}：布一夜阵 {n} 次，单线程，中位数 {:.1} 毫秒，p99 {:.1}，最慢 {:.1}", percentile(&mut ms, 50), percentile(&mut ms, 99), percentile(&mut ms, 100));
    }
}

pub fn speed(o: &Opt) {
    let t = std::time::Instant::now();
    let n = 100;
    (0..n).for_each(|i| {
        run(o, i, [Bot::Placer; 2], Kind::Charger);
    });
    println!("测试 17：整局单线程平均 {:.1} 毫秒（会摆对会摆，{n} 局），要求 ≤50", t.elapsed().as_secs_f64() * 1000.0 / n as f64);
}
