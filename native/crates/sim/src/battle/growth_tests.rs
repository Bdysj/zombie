//! Cross-boundary checks for configured growth, layer origin, and side tower effects.
use super::*;
use crate::{Kind::*, tactics::{Config, Bond, FlareRule, Mods, Proc, Tier, Trigger}};

fn base() -> Config {
    let mut cfg = Config::factory();
    cfg.bonds.clear();
    cfg.triggers.clear();
    cfg
}

#[test]
fn legacy_fields_default_but_malformed_and_out_of_bounds_do_not() {
    use serde_json::{json, to_value};
    let cfg = base();
    let mut data = to_value(&cfg).unwrap();
    data.as_object_mut().unwrap().remove("flares");
    for old in data["units"].as_array_mut().unwrap() { old.as_object_mut().unwrap().remove("stars"); }
    assert_eq!(Config::parse(&data.to_string()).unwrap(), cfg);
    for (ptr, invalid) in [
        ("/units/0/stars", json!([1000, 3000])), ("/units/0/stars/0", json!(1200)),
        ("/units/0/stars/1", json!(99)), ("/units/0/stars/4", json!(10001)),
        ("/flares", json!(null)), ("/flares/0", json!([120,200,400,500,300])),
        ("/flares/0/duration", json!(0)), ("/flares/1/duration", json!(1801)),
        ("/flares/1/shield", json!(1001)), ("/flares/0/slow", json!(901)),
        ("/flares/1/haste", json!(-1)), ("/flares/0/damage", json!(1001)),
    ] {
        let mut raw = to_value(&cfg).unwrap();
        *raw.pointer_mut(ptr).unwrap() = invalid;
        assert!(Config::parse(&raw.to_string()).is_err(), "accepted {ptr}");
    }
}

#[test]
fn levels_are_independent_of_prior_stars_and_of_other_units() {
    let mut cfg = base();
    let original = cfg.rules().unwrap();
    let stars = [1000, 2500, 1800, 100, 10000];
    for row in &mut cfg.units {
        if [Pea, Sunflower, Buckethead].iter().any(|k| k.id() == row.kind) { row.stars = stars; }
    }
    let r = cfg.rules().unwrap();
    let spawn = |r: &Rules, kind, level| Battle::spawn(r, 1, &Spawn::new(kind, level, 1, 2));
    let pea = spawn(&r, Pea, 1);
    for (i, &factor) in stars.iter().enumerate() {
        let level = (i + 1) as u8;
        let card = spawn(&r, Pea, level);
        assert_eq!(card.atk, pm(pea.atk, factor));
        assert_eq!(card.max_hp, pm(pea.max_hp, factor));
        assert_eq!(spawn(&r, Frost, level), spawn(&original, Frost, level));
        let bucket = spawn(&r, Buckethead, level);
        let toughness = pm(pm(r.tough, r.zombie_tough), r.zombie_star[i]);
        assert_eq!(bucket.max_armor, pm(pm(650, factor) * HP, toughness));
        let Trait::Heal { amount } = r.unit(Sunflower).special else { panic!() };
        assert_eq!(amount[i], pm(amount[0], factor));
    }
    assert_eq!(r.tactics.ultimate_scale(Pea, r.ult_power), 2 * r.ult_power);
    assert_eq!(r.tactics.ultimate_scale(Frost, r.ult_power), r.ult_power);
}

#[test]
fn same_status_from_personal_bond_and_pact_has_three_independent_powers() {
    let mut cfg = base();
    cfg.units.iter_mut().find(|u| u.kind == Pea.id()).unwrap().stars[2] = 3000;
    let idx = cfg.statuses.iter().position(|x| x.id == "attack").unwrap();
    let attack = &mut cfg.statuses[idx];
    (attack.power, attack.stack, attack.max_stacks) = (60, "stack".into(), 3);
    let proc = Proc { event: "basic".into(), chance: 1000, cooldown: 0, status: "attack".into() };
    cfg.triggers.push(Trigger { kind: Pea.id().into(), proc: proc.clone() });
    cfg.bonds.push(Bond { id: "both".into(), enabled: true, name: "联合".into(), side: "plants".into(),
        members: vec![Pea.id().into(), Nut.id().into()],
        tiers: vec![Tier { need: 2, target: "members".into(), mods: Mods::default(), proc: Some(proc) }],
    });
    let r = cfg.rules().unwrap();
    let mut b = Battle::new(&r, &Setup { units: vec![Spawn::new(Pea, 3, 1, 1), Spawn::new(Nut, 1, 1, 2), Spawn::new(Normal, 1, 1, 1)], ..Setup::default() });
    b.on_contact(&r, 0, 2, Cause::Shot, &mut vec![]);
    assert_eq!(b.units[0].outgoing(1000), 1240);
    b.pact_status(&r, idx as u8, 0, &mut vec![]);
    assert_eq!(b.units[0].outgoing(1000), 1300);
    let mut raw = vec![]; b.enc(&mut raw);
    let mut copy = Battle::dec(&mut raw.as_slice()).unwrap();
    assert_eq!(copy, b);
    copy.pact_status(&r, idx as u8, 0, &mut vec![]);
    assert_eq!(copy.units[0].outgoing(1000), 1180); // FIFO evicts the personal 180, not a bond layer.
}

#[test]
fn two_lanes_have_independent_clocks_shields_damage_haste_and_slow() {
    let mut r = Rules::flat();
    r.ace_dead_rate = 1000;
    r.tactics.flares = [
        FlareRule { duration: 4, shield: 250, slow: 500, haste: 300, damage: 240 },
        FlareRule { duration: 1, shield: 100, slow: 100, haste: 80, damage: 140 },
    ];
    let mut b = Battle::new(&r, &Setup { units: vec![Spawn::new(Pea, 1, 1, 1), Spawn::new(Pea, 1, 1, 7),
        Spawn::new(Pea, 1, 1, 4), Spawn::new(Normal, 1, 4, 1), Spawn::new(Normal, 1, 4, 7)],
        side_towers: [2, 2], ..Setup::default() });
    for light in &mut b.lights { light.lost = true; }
    let mut events = vec![];
    let fire = |which| [Input { flare: which, ..Input::default() }, Input::default()];
    b.step(&r, &fire(Some(0)), &mut events);
    assert_eq!(b.units[0].shield, pm(b.units[0].max_hp, 250));
    b.units[0].shield = 1;
    b.step(&r, &fire(Some(1)), &mut events);
    assert_eq!(b.units[0].shield, 1, "lower flare cannot refill upper shield");
    assert_eq!(b.units[1].shield, pm(b.units[1].max_hp, 100));
    assert!(!b.units[2].lit);
    assert_eq!((b.flares[0], b.rate(&r, 0), b.rate(&r, 1)), ([3,1],1300,1080));
    assert_eq!((b.slowed(&r, 3), b.slowed(&r, 4)), (500,100));
    for (by, to, expected) in [(0,3,1240),(1,4,1140)] {
        let prior = b.units[to].hp;
        b.land(&r, &[Blow { by, to: to as u16, amount: 1000, dir: V2::default(), cause: Cause::Shot }], &mut events);
        assert_eq!(prior - b.units[to].hp, expected);
    }
    b.step(&r, &fire(None), &mut events);
    assert_eq!((b.flares[0], b.units[1].shield, b.slowed(&r, 4)), ([2,-1],0,0));
    for _ in 0..2 { b.step(&r, &fire(Some(1)), &mut events); }
    assert_eq!((b.flares[0], b.units[0].shield), ([-1,-1],0));
    assert_eq!(events.iter().filter_map(|e| if let Event::Flare { steps, .. } = e { Some(*steps) } else { None }).collect::<Vec<_>>(), [4,1]);
}