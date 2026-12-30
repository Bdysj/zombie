//! Shipped balance starts from the game’s own roster and unit definitions.
use super::*;

pub(crate) fn roster() -> Vec<Kind> {
    let mut kinds = Vec::new();
    for deck in crate::game::Deck::garden(Kind::Pea, Kind::Charger) {
        for k in deck.bag {
            if !kinds.contains(&k) { kinds.push(k); }
        }
    }
    kinds
}

fn status_book() -> Vec<StatusDef> {
    // Name, colour, duration, period, strength, maximum layers, reapplication policy.
    let rows = [
        ("灼烧", "#FF7348", 75, 25, 140, 2, "stack"),
        ("中毒", "#96D54F", 120, 30, 105, 3, "stack"),
        ("流血", "#F14D74", 60, 20, 125, 2, "stack"),
        ("感电", "#F4CD44", 45, 15, 90, 1, "refresh"),
        ("减速", "#83C9EB", 60, 30, 140, 1, "refresh"),
        ("冻结", "#89F4FF", 15, 15, 0, 1, "refresh"),
        ("眩晕", "#FFD655", 12, 12, 0, 1, "refresh"),
        ("定身", "#93BA65", 24, 24, 0, 1, "refresh"),
        ("沉默", "#A79CCB", 36, 18, 0, 1, "refresh"),
        ("嘲讽", "#F39762", 36, 18, 0, 1, "refresh"),
        ("虚弱", "#B194DC", 60, 30, 100, 1, "refresh"),
        ("易伤", "#F28D97", 45, 15, 80, 1, "refresh"),
        ("破甲", "#C8A68C", 75, 25, 120, 1, "refresh"),
        ("重伤", "#CB5E64", 90, 30, 180, 1, "refresh"),
        ("强攻", "#FFB94A", 60, 30, 100, 1, "refresh"),
        ("迅击", "#F8DB82", 60, 30, 100, 1, "refresh"),
        ("疾行", "#66DAD3", 60, 30, 120, 1, "extend"),
        ("坚守", "#94B7F6", 45, 15, 90, 1, "refresh"),
        ("护盾", "#86D7FF", 75, 25, 380, 1, "refresh"),
        ("再生", "#6ADC8D", 90, 30, 150, 1, "refresh"),
        ("霸体", "#FFE596", 30, 15, 0, 1, "refresh"),
        ("净化", "#C8FCEE", 1, 1, 0, 1, "refresh"),
    ];
    STATUS_IDS.into_iter().zip(rows).map(|(id, (name, color, duration, period, power, max_stacks, stack))| StatusDef {
        id: id.into(), name: name.into(), enabled: true, color: color.into(), duration, period, power, max_stacks, stack: stack.into(),
    }).collect()
}

fn pact_book() -> Vec<Pact> {
    // 每秒 30 帧。抽取参数依次为稀有度、权重、起始夜；互斥只需单向声明。
    fn pact(id: &str, name: &str, side: &str, (rarity, weight, from): (u8, u16, u8), exclude: &[&str], stages: Vec<Stage>) -> Pact {
        Pact {
            id: id.into(), name: name.into(), enabled: true, side: side.into(), rarity, weight, from,
            exclude: exclude.iter().map(|id| (*id).into()).collect(), stages,
        }
    }
    let stage = |duration, effects| Stage { duration, effects };
    let pulse = |kind: &str, value, every| Effect { kind: kind.into(), value, every, status: String::new() };
    let stat = |kind, value| pulse(kind, value, 0);
    let status = |id: &str, every| Effect { kind: "status".into(), value: 0, every, status: id.into() };
    vec![
        pact("break_boats", "破釜沉舟", "both", (3, 36, 2), &["rebirth"], vec![
            stage(300, vec![pulse("heal", 1000, 0), pulse("cost", 60, 30), stat("damage", 350)]),
        ]),
        pact("rebirth", "绝境重生", "both", (3, 36, 2), &["break_boats"], vec![
            stage(300, vec![pulse("cost", 80, 30)]),
            stage(0, vec![pulse("heal", 1000, 0), status("shield", 0)]),
        ]),
        pact("quick_string", "疾风连弦", "both", (1, 85, 2), &["heavy_bolt"], vec![
            stage(0, vec![stat("haste", 210), stat("damage", -90)]),
        ]),
        pact("heavy_bolt", "蓄力重击", "both", (1, 85, 2), &[], vec![
            stage(0, vec![stat("damage", 160), stat("haste", -110)]),
        ]),
        pact("lantern", "巡夜灯阵", "both", (1, 80, 2), &[], vec![
            stage(0, vec![stat("damage", -50), status("shield", 120)]),
        ]),
        pact("night_dew", "夜露回甘", "both", (1, 75, 2), &[], vec![
            stage(0, vec![stat("haste", -80), pulse("heal", 60, 180)]),
        ]),
        pact("deep_roots", "盘根固守", "plants", (2, 65, 2), &[], vec![
            stage(0, vec![stat("guard", 130), stat("haste", -100), stat("speed", -200)]),
        ]),
        pact("rush_hour", "疾步夜行", "zombies", (2, 65, 2), &[], vec![
            stage(150, vec![stat("speed", 320), stat("guard", -140)]),
            stage(90, vec![stat("haste", 130)]),
        ]),
        pact("molt", "金蝉脱壳", "both", (2, 65, 5), &[], vec![
            stage(0, vec![pulse("cost", 60, 0), status("cleanse", 105), stat("healing", 120)]),
        ]),
        pact("drum", "三鼓催战", "both", (2, 60, 5), &[], vec![
            stage(90, vec![stat("guard", 160), stat("damage", -250)]),
            stage(180, vec![stat("haste", 350), stat("guard", -100)]),
            stage(120, vec![stat("haste", -120), status("regen", 0)]),
        ]),
        pact("late_bloom", "迟开如火", "plants", (2, 65, 5), &[], vec![
            stage(180, vec![stat("haste", -200), stat("healing", 200)]),
            stage(0, vec![stat("damage", 140), status("attack", 150)]),
        ]),
        pact("iron_march", "铁甲踏阵", "zombies", (2, 65, 5), &[], vec![
            stage(240, vec![stat("speed", -180), stat("guard", 170), status("unstoppable", 90)]),
            stage(0, vec![stat("speed", 90), stat("healing", -150)]),
        ]),
        pact("silence", "噤声之誓", "both", (2, 55, 5), &[], vec![
            stage(0, vec![stat("damage", 120), status("silence", 120)]),
        ]),
        pact("glass", "琉璃锋芒", "both", (2, 65, 8), &[], vec![
            stage(0, vec![stat("damage", 230), stat("guard", -170), stat("healing", -300)]),
        ]),
        pact("last_ember", "焚身孤注", "both", (3, 40, 8), &["break_boats", "rebirth", "glass"], vec![
            stage(180, vec![pulse("cost", 750, 0), stat("damage", 700), stat("haste", 350), status("unstoppable", 0)]),
            stage(0, vec![pulse("heal", 350, 0), stat("guard", -100)]),
        ]),
        pact("daybreak", "破晓钟声", "both", (3, 45, 8), &[], vec![
            stage(240, vec![stat("damage", -180), stat("healing", -250)]),
            stage(120, vec![status("cleanse", 0), stat("guard", 350), pulse("heal", 50, 30)]),
            stage(0, vec![stat("haste", 180)]),
        ]),
    ]
}

fn bond(id: &str, name: &str, members: &[Kind], threshold: u8, first: Mods, full: Mods, proc: Option<Proc>) -> Bond {
    Bond {
        id: id.into(), name: name.into(), enabled: true, side: side(members[0].side()).into(),
        members: members.iter().map(|k| k.id().into()).collect(),
        tiers: vec![
            Tier { need: 2, target: "members".into(), mods: first, proc: None },
            Tier { need: threshold, target: "members".into(), mods: full, proc },
        ],
    }
}

fn on_hit(status: &str) -> Proc {
    Proc { status: status.into(), event: "hit".into(), chance: 180, cooldown: 120 }
}

impl Config {
    /// 出厂配置在双方基础羁绊之上提供分夜解锁的可选契约。
    pub fn factory() -> Self {
        use Kind::*;
        let base = Rules::default();
        let units = roster().into_iter().map(|k| {
            let u = base.unit(k);
            UnitRule {
                kind: k.id().into(), name: k.zh().into(), side: side(k.side()).into(), hp: u.hp, atk: u.atk,
                // A single-use mine has no repeating attacks. Give the editor a legal interval.
                interval: u.interval.max(u.windup + 1), range: u.range, speed: u.speed, skill: base.skill_power[k as usize], stars: default_stars(), params: talents::defaults(k),
            }
        }).collect();
        let caps = Mods { basic: 150, skill: 150, ult: 120, hp: 150, armor: 180, guard: 100, haste: 120, speed: 150, healing: 150, dot: 150 };
        let zero = Mods::default();
        let line = [Mods { hp: 35, ..zero }, Mods { hp: 60, guard: 20, ..zero }];
        let burst = [Mods { skill: 45, ..zero }, Mods { skill: 75, ult: 30, ..zero }];
        let assault = [Mods { basic: 30, ..zero }, Mods { basic: 45, haste: 25, ..zero }];
        let triggers = Vec::new();
        let bonds = vec![
            bond("hedge", "荆棘门阵", &[Nut, ThornPod, FistRadish, Chomper, SnareVine], 4, line[0], line[1], None),
            bond("prism", "折光花火", &[PrismLotus, StormIris, Frost, LanternBerry, MirrorOrchid], 4, burst[0], burst[1], Some(on_hit("burn"))),
            bond("volley", "果实齐射", &[Pea, MelonPult, LanternBerry, PotatoMine, HiveTree, VoidCap], 4, assault[0], assault[1], None),
            bond("dew", "晨露花房", &[Sunflower, MistBell, Nut, ChronoBloom], 3,
                Mods { healing: 50, ..zero }, Mods { healing: 85, hp: 25, ..zero }, None),
            bond("vanguard", "重装夜巡", &[Buckethead, LanternGuard, Charger, Gargantuar, StitchDoc], 4, line[0], line[1], None),
            bond("crescent", "月下铁器", &[SickleZombie, FrostSmith, Catapult, Digger, BlastEngineer], 3, burst[0], burst[1], Some(on_hit("bleed"))),
            bond("rush", "夜行急递", &[Normal, BellRunner, Charger, Newspaper, SwapMage], 4, assault[0], assault[1], None),
            bond("watch", "巡灯鼓阵", &[MothCatcher, DrumZombie, LanternGuard, DirgeBard, PuppetMaster], 3,
                Mods { speed: 30, ..zero }, Mods { speed: 55, hp: 25, ..zero }, None),
        ];
        Self {
            schema: 1, units, caps, bonds, statuses: status_book(), triggers, balance: String::new(),
            pacts: pact_book(), adapters: crate::adapters::factory(), flares: Default::default(),
        }
    }
}
