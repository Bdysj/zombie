//! Headless deployment helper. The console and the game share the same validator and battle engine.
#[path = "gardenctl/lab.rs"]
mod lab;
#[path = "gardenctl/arena.rs"]
mod arena;
use serde_json::{json, Value};
use sim::{
    bots::planner::Bot,
    game::{Deck, Mode},
    rng::Rng,
    tactics::Config,
    Kind, Match, MatchEvent, Phase, Rules, Side, HP,
};
use std::{
    env,
    io::{self, Read},
};

#[derive(Default)]
struct Tally {
    wins: [u32; 3],
    nights: u32,
    units: Vec<[u64; 10]>,
    bonds: Vec<[u32; 4]>,
    statuses: Vec<u32>,
    pacts: Vec<[u32; 3]>,
}

impl Tally {
    fn new(cfg: &Config) -> Self {
        Self {
            units: vec![[0; 10]; Kind::ALL.len()],
            bonds: vec![[0; 4]; cfg.bonds.len()],
            statuses: vec![0; cfg.statuses.len()],
            pacts: vec![[0; 3]; cfg.pacts.len()],
            ..Self::default()
        }
    }
    fn run(&mut self, r: &Rules, seed: u64, audit: bool) -> Result<(), String> {
        let mut ev = vec![];
        let mut rng = Rng::new(seed + 500);
        let mut m = Match::new(
            r,
            seed,
            Deck::garden(Kind::Pea, Kind::Charger),
            Mode::COMPUTER,
            &mut ev,
        );
        let mut fielded = [false; Kind::ALL.len()];
        let mut formed = vec![None; self.bonds.len()];
        for _ in 0..90000 {
            if m.phase == Phase::Over {
                self.wins[m.winner.map_or(2, Side::i)] += 1;
                // Count a dual-sided contract once per signing side, not once per game.
                for side in Side::BOTH {
                    for &id in &m.players[side.i()].pacts {
                        let row = &mut self.pacts[id as usize];
                        row[0] += 1;
                        row[1] += u32::from(m.winner == Some(side));
                    }
                }
                for k in Kind::ALL {
                    if fielded[k as usize] {
                        let row = &mut self.units[k as usize];
                        row[5] += 1;
                        row[6] += u64::from(Some(k.side()) == m.winner);
                    }
                }
                for (row, side) in self.bonds.iter_mut().zip(formed) {
                    if side.is_some() {
                        row[1] += 1;
                        row[2] += u32::from(side == m.winner);
                    }
                }
                return Ok(());
            }
            ev.clear();
            if m.phase == Phase::Plan {
                for side in Side::BOTH {
                    if !m.players[side.i()].ready {
                        Bot::Thinker.plan(r, &mut m, side, &mut rng, &mut ev);
                    }
                }
            }
            let hands = Side::BOTH.map(|s| {
                m.battle
                    .as_ref()
                    .filter(|_| m.phase == Phase::Fight)
                    .map(|b| Bot::Thinker.hand(r, b, s))
                    .unwrap_or_default()
            });
            let prev = m.phase;
            m.step(r, &hands, &mut ev);
            // Sample each deployed fighter exactly once after three seconds, or at
            // an earlier fight end. Exclude summons, and do not call a fallen
            // reviving fighter dead. This observer never changes the simulation.
            if prev == Phase::Fight {
                let b = m.battle.as_ref().ok_or("缺少当夜战斗")?;
                let window = sim::TPS * 3;
                if b.tick == window || (b.tick < window && m.phase != Phase::Fight) {
                    for u in b.units.iter().filter(|u| u.who.is_some()) {
                        let row = &mut self.units[u.kind as usize];
                        row[7] += 1;
                        row[8] += u64::from(!u.alive());
                        row[9] += u64::from(u.up() && i64::from(u.hp) * 4 <= i64::from(u.max_hp));
                    }
                }
            }
            if prev != Phase::Fight && m.phase == Phase::Fight {
                for side in Side::BOTH {
                    for &id in &m.players[side.i()].pacts {
                        self.pacts[id as usize][2] += 1;
                    }
                    let list: Vec<_> = m.players[side.i()].units.iter().map(|f| f.kind).collect();
                    for k in &list {
                        fielded[*k as usize] = true;
                    }
                    for (i, (n, rule)) in self.bonds.iter_mut().zip(&r.tactics.bonds).enumerate() {
                        if let Some(tier) = rule.active(&list) {
                            if Some(tier) == rule.tiers.last() {
                                n[3] += 1;
                            }
                            n[0] += 1;
                            formed[i] = Some(side);
                        }
                    }
                }
            }
            if ev.iter().any(|e| matches!(e, MatchEvent::NightEnds { .. })) {
                let report = m.last_report().ok_or("缺少回合战报")?;
                let b = report.battle;
                if audit {
                    let restored = Match::load(&m.save()).ok_or("恢复回合失败")?;
                    if restored.hash() != m.hash() {
                        return Err("恢复校验不符".into());
                    }
                    for s in Side::BOTH {
                        let dealt: i64 = report.ranked(s).iter().map(|u| u.dealt as i64).sum();
                        let taken: i64 = report
                            .ranked(s.foe())
                            .iter()
                            .map(|u| i64::from(u.taken) - i64::from(u.pact_taken))
                            .sum();
                        if dealt != taken || report.mvp(s) != restored.last_report().unwrap().mvp(s)
                        {
                            return Err(format!("种子 {seed} 第 {} 夜战报不符", b.night));
                        }
                    }
                }
                self.nights += 1;
                for u in &b.units {
                    let total = &mut self.units[u.kind as usize];
                    for (dst, src) in
                        total
                            .iter_mut()
                            .zip([1, u.dealt, u.taken, u.healed, u.kills as i32])
                    {
                        *dst += u64::try_from(src).map_err(|_| "战报负值")?;
                    }
                }
                for (dst, n) in self.statuses.iter_mut().zip(&b.status_counts) {
                    *dst += *n;
                }
            }
        }
        Err("单局模拟超过步数上限，请检查角色是否能正常结束战斗".into())
    }
    fn merge(&mut self, other: Self) {
        self.nights += other.nights;
        for (a, b) in self.wins.iter_mut().zip(other.wins) {
            *a += b;
        }
        for (a, b) in self
            .units
            .iter_mut()
            .flatten()
            .zip(other.units.into_iter().flatten())
        {
            *a += b;
        }
        for (a, b) in self
            .bonds
            .iter_mut()
            .flatten()
            .zip(other.bonds.into_iter().flatten())
        {
            *a += b;
        }
        for (a, b) in self
            .pacts
            .iter_mut()
            .flatten()
            .zip(other.pacts.into_iter().flatten())
        {
            *a += b;
        }
        for (a, b) in self.statuses.iter_mut().zip(other.statuses) {
            *a += b;
        }
    }
    fn result(self, cfg: &Config) -> Value {
        let [plants, zombies, draws] = self.wins;
        let units: Vec<_> = cfg
            .units
            .iter()
            .map(|u| {
                let [appearances, d, t, h, kills, fielded, won, deployed, dead3, low3] =
                    self.units[Kind::from_id(&u.kind).unwrap() as usize];
                json!({"kind":u.kind,"appearances":appearances,"dealt":d/HP as u64,
                "deployed":deployed,"dead3":dead3,"low3":low3,
                "taken":t/HP as u64,"healed":h/HP as u64,"kills":kills,"fielded":fielded,"won":won})
            })
            .collect();
        let bonds: Vec<_> = cfg.bonds.iter().zip(self.bonds)
            .map(|(b,[active,fielded,won,highest])| json!({"id":b.id,"active":active,"fielded":fielded,"won":won,"highest":highest}))
            .collect();
        let pacts: Vec<_> = cfg.pacts.iter().zip(self.pacts).map(|(p,[fielded,won,nights])|
            json!({"id":p.id,"fielded":fielded,"won":won,"nights":nights})).collect();
        let statuses: Vec<_> = cfg
            .statuses
            .iter()
            .zip(self.statuses)
            .map(|(s, n)| json!({"id":s.id,"applied":n}))
            .collect();
        json!({"games":plants+zombies+draws,"plants":plants,"zombies":zombies,"draws":draws,"nights":self.nights,"units":units,"bonds":bonds,"statuses":statuses,"pacts":pacts})
    }
}

fn simulate(r: &Rules, games: usize, audit: bool) -> Result<Value, String> {
    let workers = std::thread::available_parallelism()
        .map_or(1, usize::from)
        .min(5)
        .min(games);
    std::thread::scope(|scope| {
        let mut jobs = vec![];
        for i in 0..workers {
            jobs.push(scope.spawn(move || {
                let mut t = Tally::new(&r.tactics);
                for seed in (1 + i..=games).step_by(workers) {
                    t.run(r, seed as u64, audit)?;
                }
                Ok::<_, String>(t)
            }));
        }
        let mut combined = Tally::new(&r.tactics);
        for j in jobs {
            combined.merge(j.join().map_err(|_| "模拟异常终止")??);
        }
        Ok(combined.result(&r.tactics))
    })
}

fn run() -> Result<Value, String> {
    let mut args = env::args().skip(1);
    let cmd = args.next().unwrap_or_default();
    if cmd == "factory" || cmd == "catalog" {
        let cfg = Config::factory();
        let v = json!(cfg);
        let rules = Config::parse(&v.to_string())?.rules()?;
        if cmd == "catalog" {
            let roster: Vec<_> = cfg
                .units
                .iter()
                .map(|u| {
                    let k = Kind::from_id(&u.kind).unwrap();
                    (k.id(), rules.unit(k).windup)
                })
                .collect();
            let talents: std::collections::BTreeMap<_,_> = cfg.units.iter().map(|u| {
                let kind = Kind::from_id(&u.kind).unwrap();
                (u.kind.clone(), sim::tactics::talents::catalog(kind))
            }).collect();
            return Ok(json!({"factory": v, "roster": roster, "actions":sim::adapters::catalog(), "talents":talents}));
        }
        return Ok(v);
    }
    if !matches!(cmd.as_str(), "validate" | "simulate" | "audit" | "compare" | "arena" | "check-scene" | "upgrade") {
        return Err("请选择有效的规则引擎操作".into());
    }
    let mut raw = String::new();
    io::stdin()
        .take(1_048_577)
        .read_to_string(&mut raw)
        .map_err(|_| "配置必须使用 UTF-8")?;
    if raw.len() > 1_048_576 {
        return Err("配置过大".into());
    }
    if matches!(cmd.as_str(), "arena" | "check-scene") {
        let packet: Value = serde_json::from_str(&raw).map_err(|_| "试验数据格式无效")?;
        let r = Config::parse(&packet["config"].to_string())?.rules()?;
        let scene = packet["scene"].to_string();
        if cmd == "check-scene" {
            sim::battle::arena::validate(&r, &scene)?;
            return Ok(json!({"ok":true}));
        }
        return arena::simulate(&r, &scene);
    }
    let cfg = Config::parse(raw.trim_start_matches('\u{feff}'))?;
    if cmd == "upgrade" { return Ok(json!(cfg)); }
    let r = cfg.rules()?;

    if cmd == "compare" {
        return lab::compare(&r, &args.next().ok_or("缺少实验条件")?);
    }
    if cmd == "validate" {
        return Ok(json!({"ok":true}));
    }
    let games = args
        .next()
        .and_then(|n| n.parse().ok())
        .filter(|n| (1..=100).contains(n))
        .ok_or("仅支持 1 到 100 局")?;
    simulate(&r, games, cmd == "audit")
}

fn main() {
    match run() {
        Ok(v) => println!("{v}"),
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(2)
        }
    }
}
