//! Runs the acceptance tests of design/v2/RULES_BRIEF.md section 9.
//!
//! simtest <test> [games=N] [threads=N] [seed=N] [pause=FILE] [dump=FILE]
//! [light=still|ace|tank-first|tank-5s, or plants/zombies] [catapult=on] [hands=on|off] [glow=still|own|ace|call, or plants/zombies] [rule overrides such as pea.hp=500 march=all]
//! simtest compare <dump A> <dump B>: paired difference of two `place` runs over the same armies.
//! tests: think nights carry t1 mirror speed preview audit trace lights lock scan lazy place place-nopea place-nonews tell t16 t17

mod common;
mod matches;
mod ults;
mod study;

use common::*;
use sim::bots::formation::{place, Style, Troop};
use sim::bots::light::LightPlan;
use sim::bots::planner::{Bot, Glow};
use sim::rng::Rng;
use sim::{Battle, Event, Input, Rules, Setup, Side};
use std::time::Instant;

fn setup(o: &Opt, a: &[Vec<Troop>; 2], styles: [Style; 2], rng: &Rng) -> Setup {
    let mut units = place(&o.rules, Side::Plants, &a[0], styles[0], &mut rng.clone());
    units.extend(place(&o.rules, Side::Zombies, &a[1], styles[1], &mut rng.clone()));
    Setup { units, side_towers: [2, 2], ..Setup::default() }
}


fn t16(o: &Opt) {
    let n = o.games.max(1000);
    let bad: usize = par(o, n, |i| {
        let (a, rng) = armies(o, i);
        let s = setup(o, &a, [Style::Good, Style::Random], &rng);
        let trace = |reload: bool| {
            let mut b = Battle::new(&o.rules, &s);
            let (mut h, mut ev): (Vec<u64>, Vec<Event>) = (Vec::new(), Vec::new());
            while !b.over {
                let m = |k: usize| Input { mouse: Some(s.units[(b.tick as usize / 40 + k) % s.units.len()].cell.center(Side::BOTH[k])), ..Input::default() };
                b.step(&o.rules, &[m(0), m(1)], &mut ev);
                h.push(b.hash());
                if reload && b.tick % 50 == 0 {
                    b = Battle::load(&b.save()).expect("snapshot");
                }
            }
            (h, ev)
        };
        (trace(false) != trace(true)) as usize
    })
    .into_iter()
    .sum();
    println!("测试 16：{n} 局重放（第二遍每 50 步存档再读回，塔光一直在动），不一致 {bad} 局  {}", if bad == 0 { "过" } else { "不过" });
}

/// Time of one preview query with two full late-game armies.
fn preview_speed(o: &Opt) {
    let cap = o.rules.night_cap[7] as usize;
    let mut ms: Vec<f64> = (0..o.games.max(400))
        .map(|i| {
            let mut rng = Rng::new(i as u64);
            let mut units = Vec::new();
            for (side, kinds) in [(Side::Plants, &PLANTS[..]), (Side::Zombies, &ZOMBIES[..])] {
                let troops: Vec<Troop> = (0..cap).map(|_| (kinds[rng.below(kinds.len())], rng.below(2) as u8 + 1)).collect();
                units.extend(place(&o.rules, side, &troops, Style::Random, &mut rng));
            }
            let s = Setup { night: 8, units, side_towers: [2, 2], ..Setup::default() };
            let t = Instant::now();
            let p = sim::preview::preview_fresh(&o.rules, &s, o.light);
            assert_eq!(p.units.len(), 2 * cap);
            t.elapsed().as_secs_f64() * 1000.0
        })
        .collect();
    ms.sort_by(f64::total_cmp);
    let q = |p: usize| ms[(ms.len() * p / 100).min(ms.len() - 1)];
    println!("预览查询，{cap} 对 {cap}，{} 次，单线程：中位数 {:.2} 毫秒，p99 {:.2}，最慢 {:.2}", ms.len(), q(50), q(99), q(100));
}

fn t17(o: &Opt) {
    let t = Instant::now();
    let n = 400;
    let steps: i64 = (0..n)
        .map(|i| {
            let (a, rng) = armies(o, i);
            fight(o, &setup(o, &a, [Style::Good; 2], &rng)).tick as i64
        })
        .sum();
    let ms = t.elapsed().as_secs_f64() * 1000.0 / n as f64;
    println!("测试 17：单线程每夜 {ms:.3} 毫秒，平均交战 {:.1} 秒；按 12 夜折算每局 {:.2} 毫秒（整局流程还没做，只算战斗）", steps as f64 / n as f64 / 30.0, ms * 12.0);
}


fn main() {
    let mut o = Opt { rules: Rules::default(), games: 400, threads: 6, seed: 1, light: [LightPlan::Ace, LightPlan::TankFiveSeconds], dump: None, catapult: false, hands: true, glow: [Glow::Call; 2], pause: None, ace: None };
    let mut tests: Vec<String> = Vec::new();
    for a in std::env::args().skip(1) {
        match a.split_once('=') {
            None => tests.push(a),
            Some(("games", v)) => o.games = v.parse().expect("games"),
            Some(("threads", v)) => o.threads = v.parse().expect("threads"),
            Some(("glow", v)) => {
                let how = |v: &str| match v {
                    "still" => Glow::Still,
                    "own" => Glow::Own,
                    "ace" => Glow::Ace,
                    "call" => Glow::Call,
                    _ => panic!("glow=still|own|call, or plants/zombies"),
                };
                let (p, z) = v.split_once('/').unwrap_or((v, v));
                o.glow = [how(p), how(z)];
            }
            Some(("hands", v)) => o.hands = v == "on",
            // Diagnosis: layouts the trying bot tests each night, e.g. tries=60/240 for plants/zombies.
            Some(("tries", v)) => {
                let (p, z) = v.split_once('/').unwrap_or((v, v));
                for (i, n) in [p, z].into_iter().enumerate() {
                    sim::bots::planner::TRIES[i].store(n.parse().expect("tries"), std::sync::atomic::Ordering::Relaxed);
                }
            }
            Some(("ace", v)) => o.ace = Some(sim::Kind::from_id(v).expect("ace=charger|classic-newspaper")),
            Some(("catapult", v)) => o.catapult = v == "on",
            Some(("light", v)) => {
                let plan = |v: &str| match v {
                    "still" => LightPlan::Still,
                    "ace" => LightPlan::Ace,
                    "tank-first" => LightPlan::TankFirst,
                    "tank-5s" => LightPlan::TankFiveSeconds,
                    _ => panic!("light=still|ace|tank-first|tank-5s, or plants/zombies"),
                };
                let (p, z) = v.split_once('/').unwrap_or((v, v));
                o.light = [plan(p), plan(z)];
            }
            Some(("dump", v)) => o.dump = Some(v.into()),
            Some(("pause", v)) => o.pause = Some(v.into()),
            Some(("seed", v)) => o.seed = v.parse().expect("seed"),
            Some(_) => {
                if let Err(e) = o.rules.set(&a) {
                    eprintln!("{e}");
                    std::process::exit(2);
                }
            }
        }
    }
    let changed: Vec<String> = std::env::args().skip(1).filter(|a| a.contains('=') && !a.starts_with("pause") && !a.starts_with("threads") && !a.starts_with("dump")).collect();
    println!("[{TOOL}；参数：{}]", if changed.is_empty() { "默认".to_string() } else { changed.join(" ") });
    if let [t, a, b] = &tests[..] {
        if t == "compare" {
            study::compare(a, b);
            return;
        }
    }
    for t in &tests {
        match t.as_str() {
            "place" => study::placement(&o, study::Carry { plants: true, zombies: true }),
            "place-nopea" => study::placement(&o, study::Carry { plants: false, zombies: true }),
            "place-nonews" => study::placement(&o, study::Carry { plants: true, zombies: false }),
            "lazy" => study::lazy(&o, false), // every column and row
            "scan" => study::lazy(&o, true),
            "audit" => study::audit(&o),
            "glow" => matches::glow(&o),
            "seer" => study::seer(&o),
            "lights" => study::lights(&o),
            "lock" => study::lock(&o),
            "t1" => {
                matches::placing(&o, Bot::Placer, "会摆", Bot::Default, "默认");
                matches::placing(&o, Bot::Placer, "会摆", Bot::Random, "乱摆");
            }
            "think" => {
                matches::placing(&o, Bot::Thinker, "试摆", Bot::Default, "默认");
                matches::placing(&o, Bot::Thinker, "试摆", Bot::Placer, "会摆");
                matches::mirror(&o, Bot::Thinker, "试摆");
            }
            // Only the third table of `think`: the trying bot on both sides.
            "think-mirror" => matches::mirror(&o, Bot::Thinker, "试摆"),
            "think-placer" => matches::placing(&o, Bot::Thinker, "试摆", Bot::Placer, "会摆"),
            "think-buds" => matches::buds_of(&o, Bot::Thinker, "试摆"),
            "habits" => matches::habits(&o),
            "casts" => matches::casts(&o),
            "even" => matches::even(&o),
            "mirror" => {
                matches::mirror(&o, Bot::Placer, "会摆");
                matches::mirror(&o, Bot::Default, "默认");
            }
            "nights" => {
                matches::nights(&o, Bot::Placer, "会摆");
                matches::nights(&o, Bot::Default, "默认");
            }
            "think-nights" => matches::nights(&o, Bot::Thinker, "试摆"),
            "ults" => ults::ults(&o),
            "buds" => matches::buds(&o),
            "huddle" => matches::huddle(&o),
            "plan-time" => matches::plan_time(&o),
            "speed" => matches::speed(&o),
            "preview" => preview_speed(&o),
            "trace" => study::trace(&o),
            "carry" => study::carry(&o),
            "tell" => study::tell(&o),
            "t16" => t16(&o),
            "t17" => t17(&o),
            _ => eprintln!("unknown test {t}"),
        }
    }
}
