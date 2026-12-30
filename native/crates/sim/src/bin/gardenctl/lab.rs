//! Paired single-night experiment. Only the signing side gets the selected pact.
use serde::Deserialize;
use serde_json::{json, Value};
use sim::{bots::planner::Bot, Battle, Kind, Rules, Setup, Side, Spawn, HP};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Seat {
    kind: String,
    star: u8,
    col: u8,
    row: u8,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Duel {
    id: String,
    side: String,
    night: u8,
    teams: [Vec<Seat>; 2],
}

fn fight(r: &Rules, setup: &Setup, picks: [Vec<u8>; 2]) -> Result<Value, String> {
    let mut b = Battle::new(r, setup);
    b.bind_pacts(r, picks);
    let mut events = Vec::new();
    while !b.over {
        if b.tick > 18000 {
            return Err("对照战斗超时".into());
        }
        events.clear();
        let input = Side::BOTH.map(|s| Bot::Thinker.hand(r, &b, s));
        b.step(r, &input, &mut events);
    }
    let sides=Side::BOTH.map(|s| {
        let mut dmg=0i64; let mut heal=0i64; let mut left=0i64; let mut live=0;
        for u in b.units.iter().filter(|u|u.side==s) {
            dmg+=i64::from(u.dealt); heal+=i64::from(u.healed);
            if u.who.is_some() && u.hp>0 && u.life!=sim::Life::Dead {left+=i64::from(u.hp); live+=1;}
        }
        json!({"damage":dmg/i64::from(HP),"heal":heal/i64::from(HP),"hp":left/i64::from(HP),"live":live})
    });
    Ok(json!({"winner":b.winner.map(Side::i),"frames":b.tick,"sides":sides}))
}

pub fn compare(r: &Rules, input: &str) -> Result<Value, String> {
    let req: Duel = serde_json::from_str(input).map_err(|_| "实验参数无效")?;
    let index = r
        .tactics
        .pacts
        .iter()
        .position(|p| p.id == req.id)
        .ok_or("契约不存在")?;
    let pact = &r.tactics.pacts[index];
    let side = match req.side.as_str() {
        "plants" => 0,
        "zombies" => 1,
        _ => return Err("请选择签订阵营".into()),
    };
    if !(pact.side == "both" || pact.side == req.side) {
        return Err("请选择契约适用的签订方".into());
    }
    if !(1..=30).contains(&req.night) {
        return Err("实验夜次为 1 至 30".into());
    }
    let mut setup = Setup {
        night: req.night,
        side_towers: [2, 2],
        ..Setup::default()
    };
    for (i, team) in req.teams.iter().enumerate() {
        if !(1..=10).contains(&team.len()) {
            return Err("每方需要 1 到 10 个角色".into());
        }
        let mut taken = [[false; 8]; 8];
        for (j, row) in team.iter().enumerate() {
            let kind = Kind::from_id(&row.kind)
                .filter(|k| k.side().i() == i && r.tactics.units.iter().any(|u| u.kind == row.kind))
                .ok_or("参战角色与阵营不符")?;
            if !(1..=5).contains(&row.star) || !sim::Cell::new(row.col, row.row).valid() {
                return Err("星级或坐标不合法".into());
            }
            if std::mem::replace(&mut taken[row.col as usize][row.row as usize], true) {
                return Err("同阵营内站位不能重叠".into());
            }
            let mut unit = Spawn::new(kind, row.star, row.col, row.row);
            unit.who = Some((j + 1) as u32);
            setup.units.push(unit);
        }
    }
    let mut picks: [Vec<u8>; 2] = Default::default();
    let before = fight(r, &setup, picks.clone())?;
    picks[side].push(index as u8);
    // A disabled draft can be tried in isolation without adding it to the live draw pool.
    let mut trial = r.clone();
    trial.tactics.pacts[index].enabled = true;
    let after = fight(&trial, &setup, picks)?;
    Ok(json!({"before":before,"after":after}))
}
