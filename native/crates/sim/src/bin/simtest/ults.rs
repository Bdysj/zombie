//! Tests 13 to 15: is the five-star ultimate overwhelming, spread out, and worth playing by hand?

use crate::common::*;
use sim::board::{HEIGHT, TOWERS, WIDTH};
use sim::bots::formation::{crown, place, Style, Troop};
use sim::bots::pilot;
use sim::bots::planner::Bot;
use sim::rng::Rng;
use sim::battle::Cause;
use sim::{Battle, Event, Input, Kind, Setup, Side, Spawn, V2};

/// Who has the wheel of the ultimate.
#[derive(Clone, Copy, PartialEq)]
enum Hand {
    /// Nobody does anything: the stand-in of the simulation.
    StandIn,
    /// A fair hand, the one computer opponents use.
    Medium,
    /// A practised hand.
    Good,
    /// Mouse and button jump about without looking.
    Wild,
    /// The ultimate is switched off; for comparison.
    None,
}

struct Night {
    /// 1 when its side came out ahead, one half when level.
    ahead: f64,
    /// Points the five-star side's enemy lost, and it lost itself.
    dealt: i32,
    lost: i32,
    /// Steps since the wheel was taken at which the ultimate killed somebody.
    kills: Vec<i32>,
    /// Steps the wheel lasted.
    length: i32,
    /// Shortest time between two strikes of the slingshot on different units.
    gap: Option<i32>,
    started: bool,
}

/// An army worth `light`: the ace at five stars or left out, the rest spread over the other kinds up to four stars.
fn army(o: &Opt, side: Side, ace: Option<Kind>, light: i32, rng: &mut Rng) -> Vec<Troop> {
    let pool: Vec<Kind> = if side == Side::Plants { PLANTS.to_vec() } else { vec![Kind::Charger, Kind::Normal, Kind::Buckethead, Kind::Digger] };
    let main = if side == Side::Plants { Kind::Pea } else { Kind::Charger };
    let cost = |k: Kind| o.rules.unit(k).cost;
    let mut a: Vec<Troop> = Vec::new();
    let mut left = light;
    if let Some(k) = ace {
        a.push((k, 5));
        left -= 5 * cost(k);
    } else {
        a.push((main, 1));
        left -= cost(main);
    }
    for _ in 0..200 {
        let k = pool[rng.below(pool.len())];
        if cost(k) > left {
            continue;
        }
        let twin = a.iter().position(|t| t.0 == k && t.1 < 4);
        if k == main {
            // One ace only.
            let Some(n) = twin else { continue };
            a[n].1 += 1;
        } else if a.len() < o.rules.night_cap[7] as usize && (twin.is_none() || rng.chance(40)) {
            a.push((k, 1));
        } else if let Some(n) = twin {
            a[n].1 += 1;
        } else {
            continue;
        }
        left -= cost(k);
    }
    a
}

fn night(o: &Opt, s: &Setup, side: Side, hand: Hand, seed: u64) -> Night {
    let mut b = Battle::new(&o.rules, s);
    let bots = [Bot::Placer; 2];
    Side::BOTH.into_iter().for_each(|x| bots[x.i()].light(x).start(&mut b, x));
    if hand == Hand::None {
        b.units.iter_mut().for_each(|u| u.ult = -1);
    }
    let mut rng = Rng::new(seed);
    let mut wild = Input::default();
    let mut out = Night { ahead: 0.0, dealt: 0, lost: 0, kills: vec![], length: 0, gap: None, started: false };
    let mut begun = 0;
    // Last strike of an ultimate on each unit, to credit those that fall later.
    let mut struck = vec![false; b.units.len()];
    let mut last_hit: Option<(i32, u16)> = None;
    while !b.over {
        let mut input = Side::BOTH.map(|x| bots[x.i()].hand(&o.rules, &b, x));
        let wheel = b.ult_of(side).map(|u| u.t);
        if let Some(u) = b.ult_of(side) {
            let wheel = match hand {
                Hand::Medium => pilot::medium(&b, side, u),
                Hand::Good => pilot::good(&b, side, u),
                _ => Input::default(),
            };
            (input[side.i()].mouse, input[side.i()].down) = (wheel.mouse, wheel.down);
        }
        if let (Some(t), Hand::Wild) = (wheel, hand) {
            if t % 8 == 0 {
                let at = V2::new(rng.below(WIDTH as usize) as i32, rng.below(HEIGHT as usize) as i32);
                wild = Input { mouse: Some(at), down: rng.chance(60), ..Input::default() };
            }
            input[side.i()] = wild;
        }
        let mut ev = Vec::new();
        b.step(&o.rules, &input, &mut ev);
        for e in ev {
            match e {
                Event::UltStart { unit, intro } if b.units[unit as usize].side == side => {
                    out.started = true;
                    begun = b.tick + intro;
                }
                Event::UltEnd { unit, .. } if b.units[unit as usize].side == side => out.length = b.tick - begun,
                Event::Hit { by, to, cause, .. } if b.units[by as usize].side == side => {
                    struck[to as usize] = cause == Cause::Ult;
                    if cause == Cause::Ult {
                        if let Some((t, _)) = last_hit.filter(|x| x.1 != to) {
                            out.gap = Some(out.gap.map_or(b.tick - t, |g| g.min(b.tick - t)));
                        }
                        last_hit = Some((b.tick, to));
                    }
                }
                Event::Death { unit, by: Some(by), .. } | Event::Fall { unit, by: Some(by), .. } if b.units[by as usize].side == side && struck[unit as usize] => out.kills.push(b.tick - begun),
                _ => {}
            }
        }
    }
    if out.started && out.length == 0 {
        out.length = b.tick - begun;
    }
    let loss = b.tower_loss(&[TOWERS; 2]).map(|l| l.iter().sum::<i32>());
    (out.dealt, out.lost) = (loss[side.foe().i()], loss[side.i()]);
    out.ahead = ((out.dealt - out.lost).signum() + 1) as f64 / 2.0;
    out
}

/// 0.4 seconds in which most of the kills fall, as a share, and the share in the last fifth.
fn burst(n: &Night) -> f64 {
    n.kills.iter().map(|t| n.kills.iter().filter(|u| (*t..=*t + 12).contains(*u)).count()).max().unwrap_or(0) as f64 / n.kills.len() as f64
}
fn late(n: &Night) -> f64 {
    n.kills.iter().filter(|t| **t > n.length * 4 / 5).count() as f64 / n.kills.len() as f64
}

pub fn ults(o: &Opt) {
    const LIGHT: i32 = 46;
    const HANDS: [(Hand, &str); 5] = [(Hand::None, "不放登顶"), (Hand::Wild, "乱放"), (Hand::StandIn, "没人操作，代打"), (Hand::Medium, "放得一般"), (Hand::Good, "放得好")];
    println!("测试 13、13b、14、15：一方有 5★ 王牌，双方投入都是 {LIGHT} 光（约第 8 夜），最多 {} 人；{} 对军队；胜率按夜分", o.rules.night_cap[7], o.games);
    let mark = |ok: bool| if ok { "过" } else { "不过" };
    for (side, ace) in [(Side::Plants, Kind::Pea), (Side::Zombies, Kind::Charger)] {
        let rows = par(o, o.games, |i| {
            let mut rng = Rng::new(o.seed.wrapping_mul(11_000_027) + i as u64);
            let mine = army(o, side, Some(ace), LIGHT, &mut rng);
            let theirs = army(o, side.foe(), None, LIGHT, &mut rng);
            let lay = |s: Side, a: &[Troop], style: Style, rng: &mut Rng| {
                let mut l = place(&o.rules, s, a, style, rng);
                crown(&o.rules, &mut l);
                l
            };
            let me = lay(side, &mine, Style::Good, &mut rng);
            let meet = |me: &[Spawn], foe: &[Spawn]| {
                let (p, z) = if side == Side::Plants { (me, foe) } else { (foe, me) };
                Setup { night: 8, units: p.iter().chain(z).copied().collect(), side_towers: [2, 2], ..Setup::default() }
            };
            let foe = lay(side.foe(), &theirs, Style::Random, &mut rng);
            let careless = meet(&me, &foe);
            // The same army and cells with the ace one star lower.
            let four: Vec<Spawn> = me.iter().map(|s| Spawn { star: s.star.min(4), ..*s }).collect();
            // Prepared: the enemy has seen this very layout and tries sixty answers in his head.
            let mut best: Option<(i32, Setup)> = None;
            for n in 0..60 {
                let foe = lay(side.foe(), &theirs, if n < 5 { Style::Good } else { Style::Random }, &mut rng);
                let s = meet(&me, &foe);
                let r = night(o, &s, side, Hand::Medium, 0);
                let v = r.lost * 10 - r.dealt * 10;
                if best.as_ref().is_none_or(|b| v > b.0) {
                    best = Some((v, s));
                }
            }
            let seed = i as u64 + 77;
            let ready = night(o, &best.expect("sixty tries").1, side, Hand::Medium, seed);
            (HANDS.map(|h| night(o, &careless, side, h.0, seed)), night(o, &meet(&four, &foe), side, Hand::None, seed), ready)
        });
        println!(" [{}]", ace.zh());
        let base = mean(&rows.iter().map(|r| r.1.ahead).collect::<Vec<_>>());
        println!("  13b 换成 4★：{base}");
        let win = [0, 1, 2, 3, 4].map(|k| mean(&rows.iter().map(|r| r.0[k].ahead).collect::<Vec<_>>()));
        let kills = [0, 1, 2, 3, 4].map(|k| rows.iter().map(|r| r.0[k].kills.len() as f64).sum::<f64>() / rows.len() as f64);
        for (k, (_, name)) in HANDS.iter().enumerate() {
            let need = match k {
                0 => (55.0, 70.0),
                1 | 2 => (80.0, 90.0),
                3 => (95.0, 100.1),
                _ => (0.0, 100.1),
            };
            let w = win[k];
            let verdict = if k == 4 { "只记录" } else if w.lo >= need.0 && w.hi <= need.1 { "过" } else if w.hi >= need.0 && w.lo <= need.1 { "接近" } else { "不过" };
            println!("  13b {name}：{w}，要求 {:.0}–{:.0}  {verdict}；平均杀 {:.2} 个", need.0, need.1.min(100.0), kills[k]);
        }
        let step = |a: usize, b: usize| win[b].p - win[a].p;
        println!(
            "  13b 差距：不放比 4★ 高 {:.1}（≥8 {}）；乱放比不放 {:.1}（≥8 {}）；代打比乱放 {:+.1}（≤3 {}）；一般比代打 {:.1}（≥8 {}）；一般比代打多杀 {:.0}%（≥20 {}）",
            win[0].p - base.p,
            mark(win[0].p - base.p >= 8.0),
            step(0, 1),
            mark(step(0, 1) >= 8.0),
            step(1, 2),
            mark(step(1, 2) <= 3.0),
            step(2, 3),
            mark(step(2, 3) >= 8.0),
            (kills[3] / kills[2].max(0.01) - 1.0) * 100.0,
            mark(kills[3] >= kills[2] * 1.2)
        );
        let ready = mean(&rows.iter().map(|r| r.2.ahead).collect::<Vec<_>>());
        let avg = |f: &dyn Fn(&([Night; 5], Night, Night)) -> f64| rows.iter().map(f).sum::<f64>() / rows.len() as f64;
        let (d0, d1) = (avg(&|r| r.0[3].dealt as f64), avg(&|r| r.2.dealt as f64));
        println!("  13 有准备的对手，放得一般：{ready}，要求 80  {}；挨的塔伤害少 {:.0}%，要求少 30  {}", mark(ready.lo >= 80.0), (1.0 - d1 / d0) * 100.0, mark(d1 <= d0 * 0.7));
        println!("  15 放得一般比乱放多杀 {:.0}%（≥30 {}）；放得好比放得一般多杀 {:.0}%（≥30 {}）", (kills[3] / kills[1].max(0.01) - 1.0) * 100.0, mark(kills[3] >= kills[1] * 1.3), (kills[4] / kills[3].max(0.01) - 1.0) * 100.0, mark(kills[4] >= kills[3] * 1.3));
        for k in [2, 3, 4] {
            let big: Vec<&Night> = rows.iter().map(|r| &r.0[k]).filter(|n| n.kills.len() >= 4).collect();
            if big.len() < 10 {
                println!("  14 {}：杀满 4 个的只有 {} 次，没法判", HANDS[k].1, big.len());
                continue;
            }
            let m = |f: &dyn Fn(&Night) -> f64| big.iter().map(|n| f(n)).sum::<f64>() / big.len() as f64 * 100.0;
            let ok = big.iter().filter(|n| burst(n) <= 0.4 && late(n) <= 0.3).count() as f64 / big.len() as f64 * 100.0;
            let (a, b) = (m(&burst), m(&late));
            let gaps: Vec<i32> = rows.iter().filter_map(|r| r.0[k].gap).collect();
            let close = gaps.iter().filter(|g| **g < 6).count() as f64 / gaps.len().max(1) as f64 * 100.0;
            let gap = if ace == Kind::Charger { format!("；两次撞击不到 0.2 秒的登顶 {close:.0}%") } else { String::new() };
            println!("  14 {}，杀满 4 个 {} 次：最密 0.4 秒平均占 {a:.0}%（≤40 {}）；最后五分之一 {b:.0}%（≤30 {}）；两项都合格的登顶 {ok:.0}%{gap}", HANDS[k].1, big.len(), mark(a <= 40.0), mark(b <= 30.0));
        }
    }
}
