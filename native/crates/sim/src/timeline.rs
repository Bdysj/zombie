//! A fight as short text, so a person can see why a side won.

use crate::battle::{Battle, Event, Input, Setup};
use crate::board::{Side, TOWERS};
use crate::data::Rules;
use crate::fx::{CELL, HP, V2};

fn at(p: V2) -> String {
    format!("({:.1},{:.1})", p.x as f32 / CELL as f32, p.y as f32 / CELL as f32)
}

/// Runs the set-up without player input and tells the turning points.
pub fn tell(r: &Rules, setup: &Setup) -> String {
    let mut b = Battle::new(r, setup);
    let name = |i: u16| {
        let s = &setup.units[i as usize];
        format!("{}{}★#{}", s.kind.zh(), s.star, i)
    };
    let mut out = String::new();
    let mut first: Vec<bool> = vec![false; setup.units.len()];
    let mut ev = Vec::new();
    while !b.over {
        ev.clear();
        b.step(r, &[Input::default(); 2], &mut ev);
        let t = b.tick as f32 / 30.0;
        for e in &ev {
            let line = match e {
                Event::Hit { by, to, back, .. } if !first[*by as usize] => {
                    first[*by as usize] = true;
                    format!("{} 第一下打中 {}{}", name(*by), name(*to), if *back { "（背击）" } else { "" })
                }
                Event::Pushed { unit, by, .. } => format!("{} 把 {} 撞退", name(*by), name(*unit)),
                Event::Crash { unit, into, .. } => format!("{} 撞上身后的 {}，一起晕", name(*unit), name(*into)),
                Event::Emerge { unit, at: p } => format!("{} 从 {} 钻出", name(*unit), at(*p)),
                Event::Intercepted { unit, by } => format!("{} 被 {} 拦下", name(*unit), name(*by)),
                Event::LineCrossed { unit, damage, .. } => format!("{} 越线，{}", name(*unit), if *damage > 0 { format!("砸塔 {damage} 点") } else { "发狂".to_string() }),
                Event::Enraged { unit } => format!("{} 暴怒", name(*unit)),
                Event::Fall { unit, .. } => format!("{} 倒下（会爬起）", name(*unit)),
                Event::Death { unit, by, at: p } => match by {
                    Some(k) => format!("{} 倒下 {}，被 {} 打死", name(*unit), at(*p), name(*k)),
                    None => format!("{} 倒下 {}", name(*unit), at(*p)),
                },
                Event::Dawn { stage: 1 } => "天亮，开始掉血".to_string(),
                Event::End { winner } => match winner {
                    Some(Side::Plants) => "植物赢".to_string(),
                    Some(Side::Zombies) => "僵尸赢".to_string(),
                    None => "同归于尽".to_string(),
                },
                _ => continue,
            };
            out += &format!("{t:5.1}s {line}\n");
        }
    }
    let mut score: Vec<String> = Vec::new();
    for (i, u) in b.units.iter().enumerate() {
        score.push(format!("{} 打出{} 剩{}%", name(i as u16), u.dealt / HP, u.hp.max(0) as i64 * 100 / u.max_hp as i64));
    }
    let [p, z] = b.tower_loss(&[TOWERS; 2]).map(|l| l.iter().sum::<i32>());
    out + "战果：" + &score.join("；") + &format!("\n塔：植物掉 {p}，僵尸掉 {z}\n")
}
