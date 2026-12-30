//! Bounded, numeric A/B report. The workbench renders the original Battle, not a 2D tape.
use serde_json::{json, Value};
use sim::{battle::arena::Arena, Rules, Side, HP, TPS};
fn team(s: Side) -> &'static str {
    if s == Side::Plants {
        "plants"
    } else {
        "zombies"
    }
}
fn points(n: i64) -> f64 {
    n as f64 / f64::from(HP)
}
pub fn simulate(r: &Rules, input: &str) -> Result<Value, String> {
    let (mut lab, mut rules, mut b) = Arena::load(r, input)?;
    let mut events = vec![];
    while !lab.finished(&b) {
        events.clear();
        lab.step(&mut rules, &mut b, &mut events);
    }
    let units:Vec<_>=b.units.iter().zip(&lab.meters).enumerate().map(|(i,(u,m))|json!({
        "index":i,"kind":u.kind.id(),"star":u.star,"side":team(u.side),
        "hp":points(u.hp.into()),"max":points(u.max_hp.into()),"atk":points(u.atk.into()),
        "dealt":points(u.dealt.into()),"taken":points(u.taken.into()),"heal":points(u.healed.into()),
        "kills":u.kills,"casts":m.casts,"applied":m.applied,"firstSkill":m.first_skill,"aliveFrames":m.alive,
    })).collect();
    let log: Vec<_> = lab
        .log
        .into_iter()
        .map(|(frame, unit, text)| {
            let name = b.units.get(unit).map_or("场地", |u| u.kind.zh());
            let text = format!("{}号 {} · {}", unit + 1, name, text);
            json!({"frame":frame,"unit":unit,"text":text})
        })
        .collect();
    let total = |f: fn(&sim::Unit) -> i32| b.units.iter().map(|u| i64::from(f(u))).sum::<i64>();
    Ok(json!({
        "fps":TPS,"frames":b.tick,"summary":{"hash":format!("{:016x}",b.hash()),
        "frames":b.tick,"seconds":f64::from(b.tick)/f64::from(TPS),"winner":b.winner.map(team),"over":b.over,
        "dealt":points(total(|u|u.dealt)),"taken":points(total(|u|u.taken)),"heal":points(total(|u|u.healed)),
        "kills":total(|u|u.kills.into()),"casts":lab.meters.iter().map(|m|m.casts).sum::<i32>(),
        "applied":b.status_counts.iter().sum::<u32>()},
        "units":units,"events":log,"synergies":lab.synergies,"contracts":lab.contracts
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn same_seed_same_report_and_no_recorded_frames() {
        let base = sim::tactics::Config::factory().rules().unwrap();
        let scene=json!({"seconds":4,"units":[
            {"kind":"pea","star":4,"row":4,"col":1},{"kind":"normal","star":1,"row":4,"col":1,"god":true,"behavior":"dummy"}
        ]}).to_string();
        let a = simulate(&base, &scene).unwrap();
        assert_eq!(a, simulate(&base, &scene).unwrap());
        assert_eq!(a["frames"], 4 * TPS);
        assert!(a["units"][0]["dealt"].as_f64().unwrap() > 0.0);
        assert_eq!(a["units"][1]["dealt"], 0.0);
        assert_eq!(a["summary"]["dealt"], a["summary"]["taken"]);
    }
}
