use super::*;
use crate::codec::Codec;
use serde_json::{json, Value};
use Kind::*;

#[test]
fn old_roster_import_requires_all_and_only_the_original_cards() {
    let mut old = Config::factory();
    let original = |id: &str| Kind::from_id(id).unwrap() <= BellRunner;
    old.units.retain(|u| original(&u.kind));
    old.units.reverse();
    old.units[0].hp = 4789;
    old.units[1].skill = 777;
    old.adapters.retain(|a| original(&a.kind));
    old.adapters[1].style = "venom".into();
    old.triggers = vec![trigger()];
    for bond in &mut old.bonds { bond.members.retain(|id| original(id)); }
    old.bonds[0].tiers[0].mods.hp = 48;
    let mut raw = serde_json::to_value(&old).unwrap();
    raw.as_object_mut().unwrap().remove("flares");
    for u in raw["units"].as_array_mut().unwrap() {
        u.as_object_mut().unwrap().remove("stars");
        u.as_object_mut().unwrap().remove("params");
    }
    let upgraded = Config::parse(&raw.to_string()).unwrap();
    assert_eq!(&upgraded.units[..26], old.units);
    assert_eq!(&upgraded.adapters[..26], old.adapters);
    assert_eq!(upgraded.bonds, old.bonds);
    assert_eq!(upgraded.triggers[0], trigger());
    assert_eq!((upgraded.units.len(), upgraded.adapters.len(), upgraded.triggers.len()), (36, 36, 1));
    assert_eq!(upgraded.rules().unwrap().unit(BellRunner).hp, 4789);
    assert_eq!(Config::parse(&serde_json::to_string(&upgraded).unwrap()).unwrap(), upgraded);
    for invalid in [raw["units"][1].clone(), json!(upgraded.units[26])] {
        let mut bad = raw.clone();
        bad["units"][0] = invalid;
        assert!(Config::parse(&bad.to_string()).is_err());
    }
    raw["units"].as_array_mut().unwrap().pop();
    assert!(Config::parse(&raw.to_string()).is_err());
}

#[test]
fn skin_roster_import_retargets_bonds_and_removes_cosmetic_balance_hooks() {
    use migration::RETIRED;
    let mut old = Config::factory();
    old.units.retain(|r| !Kind::from_id(&r.kind).unwrap().talented());
    old.adapters.truncate(1);
    old.units.reverse();
    old.units[0].atk = 177;
    old.units[1].stars[4] = 2300;
    old.triggers.push(trigger());
    for (id, name, k) in RETIRED {
        let mut row = old.units.iter().find(|r| r.kind == k.id()).unwrap().clone();
        row.kind = id.into();
        row.name = name.into();
        row.hp = 9999;
        old.units.push(row);
        old.adapters.push(Adapter { kind: id.into(), style: "fire".into(), template: "native".into(), power: 0 });
        old.triggers.push(Trigger { kind: id.into(), ..trigger() });
    }
    old.balance = "# ember-pea\r\nplants * * * 1:40\r\nplants ember-pea * * 1:30\nzombies 灰烬行者 * * 1:10\nplants pea shot * 1:25".into();
    old.bonds.truncate(3);
    let b = &mut old.bonds[0];
    b.members = ["ember-pea", "pea", "nut", "jade-wall"].map(String::from).to_vec();
    b.tiers[0].target = "ember-pea".into();
    old.bonds[1].members = vec!["moon-bell".into(), "frost".into()];
    old.bonds[1].tiers.truncate(1);
    old.bonds[2].members = ["jade-wall", "nut", "ember-pea", "pea"].map(String::from).to_vec();
    old.bonds[2].tiers.remove(0);
    let mut raw = serde_json::to_value(&old).unwrap();
    for u in raw["units"].as_array_mut().unwrap() { u.as_object_mut().unwrap().remove("params"); }
    let migrated = Config::parse(&raw.to_string()).unwrap();
    assert_eq!(&migrated.units[..26], &old.units[..26]);
    assert_eq!(migrated.units.len(), 36);
    assert_eq!(migrated.adapters.len(), 11);
    assert_eq!(migrated.adapters[0], old.adapters[0]);
    assert_eq!(migrated.triggers, [trigger()]);
    assert_eq!(migrated.balance, "# ember-pea\r\nplants * * * 1:40\r\nplants pea shot * 1:25");
    assert_eq!(migrated.bonds.len(), 2);
    assert_eq!(migrated.bonds[0].members, ["pea", "nut"]);
    assert_eq!(migrated.bonds[0].tiers.len(), 1);
    assert_eq!(migrated.bonds[0].tiers[0].target, "pea");
    assert!(!migrated.bonds[1].enabled);
    assert_eq!(migrated.bonds[1].tiers[0].need, 2);
    assert_eq!(Config::parse(&serde_json::to_string(&migrated).unwrap()).unwrap(), migrated);
    for (id, _, _) in RETIRED { assert_eq!(Kind::from_id(id), None); }
    raw["units"][26] = raw["units"][27].clone();
    assert!(Config::parse(&raw.to_string()).is_err(), "mixed, duplicate or partial imports must not be repaired");
}

#[test]
fn independent_talents_publish_named_limits_and_round_trip_parameters() {
    use crate::data::{Skill, Trait};
    let c = Config::factory();
    let r = c.rules().unwrap();
    let mut count = 0;
    for (i, row) in c.units.iter().enumerate() {
        let k = Kind::from_id(&row.kind).unwrap();
        let metadata = talents::catalog(k);
        assert_eq!(k.talented(), !metadata.is_empty());
        assert_eq!(row.params, talents::defaults(k));
        if !k.talented() { continue; }
        count += 1;
        assert_eq!(k.skill(), Skill::Talent);
        assert_eq!(r.unit(k).special, Trait::Talent);
        assert_eq!(r.unit(k).windup, 12);
        assert_eq!(crate::adapters::socket(k, 5), "muzzle");
        for (j, param) in metadata.iter().enumerate() {
            assert!(!param.key.is_empty() && !param.name.is_empty() && param.min < param.max);
            assert!(metadata[..j].iter().all(|p| p.key != param.key));
            for invalid in [param.max+1, param.min-1] {
                let mut bad = c.clone();
                bad.units[i].params[j] = invalid;
                assert!(bad.rules().is_err());
            }
        }
        let mut bad = c.clone();
        bad.units[i].params.clear();
        assert!(Config::parse(&serde_json::to_string(&bad).unwrap()).is_err());
    }
    assert_eq!(count, 10);
    let mut mixed = c.clone();
    mixed.units[0].params.push(1);
    assert!(mixed.rules().is_err());
    let hive = mixed.units.iter_mut().find(|u| u.kind == HiveTree.id()).unwrap();
    let schema = talents::catalog(HiveTree);
    hive.params[0] = schema[0].max;
    hive.params[1] = schema[1].min;
    assert!(talents::check(HiveTree, &hive.params, "蜂巢树").is_err());
    let mut tune = c;
    tune.units.iter_mut().find(|u| u.kind == ChronoBloom.id()).unwrap().params[0] += 1;
    let decoded = Config::parse(&serde_json::to_string(&tune).unwrap()).unwrap();
    assert_eq!(decoded.rules().unwrap().tactics, tune);
}

fn trigger() -> Trigger {
    Trigger { kind: "nut".into(), proc: Proc { status: "guard".into(), event: "basic".into(), chance: 150, cooldown: 60 } }
}

#[test]
fn factory_round_trip_preserves_original_units_and_inert_baseline() {
    let base = Rules::default();
    let config = Config::factory();
    let text = serde_json::to_string_pretty(&config).unwrap();
    let parsed = Config::parse(&text).unwrap();
    assert_eq!(parsed, config);
    assert_eq!(serde_json::to_string_pretty(&parsed).unwrap(), text);
    let rules = parsed.rules().unwrap();
    assert_eq!(rules.tactics, config);
    // Profiles apply the same five-star curve to healing and armour as to attacks.
    let mut expected = base.units;
    for u in &mut expected {
        if let crate::data::Trait::Heal { amount } | crate::data::Trait::Plate { armor: amount } = &mut u.special {
            let one = amount[0];
            *amount = default_stars().map(|scale| crate::fx::pm(one, scale));
        }
    }
    assert_eq!(rules.units, expected);
    assert_eq!(rules.skill_power, base.skill_power);
    assert_eq!(rules.damage, base.damage);
    assert_eq!(config.units.len(), 36);
    assert_eq!(config.statuses.len(), 22);
    for (i, s) in config.statuses.iter().enumerate() {
        assert_eq!(s.id, STATUS_IDS[i]);
        assert_eq!(s.positive(), i >= 14);
    }
    let roster = factory::roster();
    for k in &roster {
        assert_eq!(base.tactics.resolve(*k, &roster), (Mods::default(), vec![]));
        assert_ne!(config.resolve(*k, &roster).0, Mods::default(), "{}", k.id());
    }
    assert!((6..=8).contains(&config.bonds.len()));
    for side in Side::BOTH {
        assert!(roster.iter().any(|k| k.side() == side && config.bonds.iter().filter(|b| b.members.iter().any(|id| id == k.id())).count() >= 2));
        assert!(roster.iter().any(|k| k.side() == side && !config.resolve(*k, &roster).1.is_empty()));
    }
}

#[test]
fn custom_units_and_global_balance_are_applied_by_id() {
    let mut cfg = Config::factory();
    let p = cfg.units.iter_mut().find(|u| u.kind == Pea.id()).unwrap();
    (p.hp, p.atk, p.interval, p.range, p.speed, p.skill) = (10000, 2000, 300, 16000, 5000, 30000);
    cfg.units.reverse();
    cfg.balance = "plants pea shot 1 1:-50,3:10".into();
    let r = cfg.rules().unwrap();
    let d = r.unit(Pea);
    assert_eq!((d.hp, d.atk, d.interval, d.range, d.speed, r.skill_power[Pea as usize]), (10000, 2000, 300, 16000, 5000, 30000));
    assert_eq!(r.damage.factor(2, Pea, 1, crate::battle::Cause::Shot, 0), 980);
    assert_eq!(r.unit(Nut), Rules::default().unit(Nut));
    cfg.balance.push_str("\nzombies pea shot 1 1:0");
    assert!(cfg.rules().unwrap_err().contains("balance"));
}

#[test]
fn every_modifier_caps_independently_and_round_trips_in_compact_codec() {
    let mut cfg = Config::factory();
    let mut b = cfg.bonds[0].clone();
    b.tiers.truncate(1);
    b.tiers[0].mods = Mods { basic: 260, skill: 260, ult: 260, hp: 260, armor: 260, guard: 260, haste: 260, speed: 260, healing: 260, dot: 260 };
    cfg.bonds = vec![b.clone(), b];
    cfg.bonds[1].id = "hedge_b".into();
    cfg.caps = Mods { basic: 500, skill: 0, ult: 300, hp: 50, armor: 123, guard: 205, haste: 80, speed: 1, healing: 260, dot: 490 };
    cfg.rules().unwrap();
    let lineup = [Nut, ThornPod, ThornPod, Nut, Charger];
    let (resolved, triggers) = cfg.resolve(Nut, &lineup);
    assert_eq!(resolved, cfg.caps);
    assert!(triggers.is_empty());
    let mut bytes = vec![];
    resolved.enc(&mut bytes);
    assert_eq!(bytes.len(), 40);
    assert_eq!(Mods::dec(&mut &bytes[..]), Some(resolved));
    assert!(Mods::dec(&mut &bytes[..39]).is_none());
    for field in ["basic", "skill", "ult", "hp", "armor", "guard", "haste", "speed", "healing", "dot"] {
        for path in ["/caps", "/bonds/0/tiers/0/mods"] {
            let mut v = serde_json::to_value(&cfg).unwrap();
            for n in [-1, 501] {
                v.pointer_mut(path).unwrap()[field] = json!(n);
                let error = Config::parse(&v.to_string()).unwrap_err();
                assert!(error.contains(field), "{error}");
            }
        }
    }
}

#[test]
fn highest_tier_replaces_lower_tier_and_counts_distinct_kinds_only() {
    let mut c = Config::factory();
    c.bonds.truncate(1);
    let b = &mut c.bonds[0];
    b.tiers[0].mods = Mods { basic: 90, ..Mods::default() };
    b.tiers[1].mods = Mods { speed: 60, ..Mods::default() };
    b.tiers[1].target = "team".into();
    let small = [Nut, Nut, Charger, Normal];
    let pair = [Nut, ThornPod, Nut, Charger];
    let full = [Chomper, ThornPod, FistRadish, Nut, Pea, Normal];
    assert_eq!(b.count(&small), 1);
    assert!(b.active(&small).is_none());
    assert_eq!(b.active(&pair).unwrap().need, 2);
    assert_eq!(b.active(&full).unwrap().need, 4);
    assert_eq!(c.resolve(Nut, &pair).0.basic, 90);
    assert_eq!(c.resolve(Pea, &pair).0, Mods::default());
    assert_eq!(c.resolve(Nut, &full).0, Mods { speed: 60, ..Mods::default() });
    assert_eq!(c.resolve(Pea, &full).0.speed, 60);
    assert_eq!(c.resolve(Normal, &full).0, Mods::default());
    c.bonds[0].tiers[1].target = Nut.id().into();
    assert_eq!(c.resolve(Nut, &full).0.speed, 60);
    assert_eq!(c.resolve(Chomper, &full).0, Mods::default());
    c.bonds[0].enabled = false;
    assert!(c.bonds[0].active(&full).is_none());
    assert_eq!(c.resolve(Nut, &full).0, Mods::default());
}

#[test]
fn personal_effects_and_bonds_stack_only_when_enabled_and_eligible() {
    let mut c = Config::factory();
    c.triggers = vec![trigger()];
    c.bonds.truncate(1);
    let p = Proc { status: "slow".into(), event: "hit".into(), chance: 1000, cooldown: 0 };
    c.bonds[0].tiers[0].proc = Some(p.clone());
    let pair = [Nut, ThornPod];
    assert_eq!(c.resolve(Nut, &[Nut]).1, [trigger().proc]);
    assert_eq!(c.resolve(Nut, &pair).1, [trigger().proc, p.clone()]);
    assert_eq!(c.resolve(ThornPod, &pair).1, [p.clone()]);
    assert!(c.resolve(Pea, &pair).1.is_empty());
    c.statuses.iter_mut().find(|s| s.id == "guard").unwrap().enabled = false;
    assert_eq!(c.resolve(Nut, &pair).1, [p]);
    c.bonds[0].enabled = false;
    assert!(c.resolve(Nut, &pair).1.is_empty());
    c.triggers.push(trigger());
    assert!(c.rules().is_err());
    c.triggers[1].proc.event = "ult".into();
    c.rules().unwrap();
}

#[test]
fn inclusive_limits_utf8_and_disabled_rules_are_validated_before_use() {
    let mut cfg = Config::factory();
    let first = &mut cfg.units[0];
    (first.hp, first.atk, first.interval, first.range, first.speed, first.skill) = (1, 0, 11, 0, 0, 0);
    let mine = cfg.units.iter_mut().find(|u| u.kind == PotatoMine.id()).unwrap();
    mine.interval = 12;
    let status = &mut cfg.statuses[0];
    status.name = "火".repeat(12);
    status.color = "#aBc123".into();
    status.enabled = false;
    (status.duration, status.period, status.power, status.max_stacks) = (1, 900, 1000, 5);
    let b = &mut cfg.bonds[0];
    b.id = "a-_0".repeat(8);
    b.name = "光".repeat(16);
    b.enabled = false;
    cfg.triggers = vec![trigger()];
    let p = &mut cfg.triggers[0].proc;
    (p.chance, p.cooldown) = (1, 900);
    let json = serde_json::to_string(&cfg).unwrap();
    let parsed = Config::parse(&format!("\u{feff}{json}")).unwrap();
    assert_eq!(parsed.rules().unwrap().unit(PotatoMine).interval, 12);
    let rejected = |edit: fn(&mut Config)| {
        let mut invalid = parsed.clone();
        edit(&mut invalid);
        assert!(invalid.rules().is_err());
        assert!(Config::parse(&serde_json::to_string(&invalid).unwrap()).is_err());
    };
    rejected(|c| c.bonds[0].id.push('0'));
    rejected(|c| c.bonds[0].name.push('夜'));
    rejected(|c| c.bonds[0].tiers[0].mods.hp = 501);
    rejected(|c| c.bonds.resize(129, c.bonds[0].clone()));
    rejected(|c| c.triggers.resize(129, trigger()));
    rejected(|c| c.triggers[0].kind = Torchwood.id().into());
    rejected(|c| c.triggers[0].proc.chance = 1001);
    rejected(|c| c.triggers[0].proc.cooldown = -1);
    rejected(|c| c.statuses[0].name.push('焰'));
    rejected(|c| c.statuses[0].power = -1);
    rejected(|c| c.statuses.swap(0, 1));
    rejected(|c| c.units[0].interval = 10);
    rejected(|c| c.units[0].hp = 10001);
    rejected(|c| c.units[0].atk = 2001);
    rejected(|c| c.units[0].speed = 5001);
}

#[test]
fn malformed_schema_and_unknown_or_missing_fields_never_pass() {
    let c = Config::factory();
    let data = serde_json::to_value(c).unwrap();
    let bad = |v: &Value| assert!(Config::parse(&v.to_string()).is_err());
    let mut v = data.clone();
    v["bonds"][0]["tiers"][0].as_object_mut().unwrap().remove("proc");
    bad(&v);
    for path in ["", "/caps", "/units/0", "/bonds/1", "/bonds/1/tiers/0", "/bonds/1/tiers/1/proc", "/statuses/0"] {
        let mut v = data.clone();
        v.pointer_mut(path).unwrap()["unexpected"] = json!(123);
        bad(&v);
    }
    assert!(Config::parse(&data.to_string().replacen('{', "{\"schema\":1,", 1)).is_err());
    for invalid in ["", "[]", "null", "{}", "{", "1.5"] { assert!(Config::parse(invalid).is_err()); }
    for (path, value) in [
        ("/schema", json!(2)), ("/units/0/hp", json!(0)), ("/units/0/atk", json!(20.5)),
        ("/units/0/interval", json!(10)), ("/units/0/skill", json!(30001)), ("/units/0/range", json!(16001)),
        ("/units/0/speed", json!(-1)), ("/units/0/name", json!("其他")), ("/units/0/side", json!("zombies")),
        ("/units/0/kind", json!("classic-torchwood")), ("/units/1", data["units"][0].clone()),
        ("/units", json!([])), ("/statuses", json!([])), ("/statuses/0/id", json!("poison")),
        ("/statuses/0/color", json!("#a12gff")), ("/statuses/0/max_stacks", json!(6)),
        ("/statuses/0/name", json!(" ")), ("/statuses/0/period", json!(0)), ("/statuses/0/duration", json!(901)),
        ("/statuses/0/power", json!(1001)), ("/statuses/0/stack", json!("bad")),
        ("/bonds/0/id", json!("New bond")), ("/bonds/0/id", data["bonds"][1]["id"].clone()),
        ("/bonds/0/side", json!("zombies")), ("/bonds/0/members/1", json!("nut")),
        ("/bonds/0/members/0", json!("charger")), ("/bonds/0/tiers", json!([])),
        ("/bonds/0/tiers/1/need", json!(2)), ("/bonds/0/tiers/0/need", json!(1)),
        ("/bonds/0/tiers/1/target", json!("pea")), ("/bonds/1/tiers/1/proc/cooldown", json!(901)),
        ("/bonds/1/tiers/1/proc/chance", json!(0)), ("/bonds/1/tiers/1/proc/status", json!("unknown")),
        ("/bonds/1/tiers/1/proc/event", json!("dot")), ("/triggers", json!([{"kind":"nut"}])),
        ("/caps", json!([0,0,0,0,0,0,0,0,0,0])),
    ] {
        let mut v = data.clone();
        *v.pointer_mut(path).unwrap() = value;
        assert!(Config::parse(&v.to_string()).is_err(), "accepted {path}");
    }
}

#[test]
fn schema_one_omissions_keep_legacy_profiles_inert() {
    let baseline = Rules::default().tactics;
    assert!(baseline.pacts.is_empty() && baseline.adapters.is_empty());
    let mut raw = serde_json::to_value(Config::factory()).unwrap();
    let mut no_pacts = raw.clone();
    no_pacts.as_object_mut().unwrap().remove("pacts");
    let parsed = Config::parse(&no_pacts.to_string()).unwrap();
    assert!(parsed.pacts.is_empty());
    assert_eq!(parsed.adapters.len(), 36);
    raw.as_object_mut().unwrap().remove("adapters");
    let parsed = Config::parse(&raw.to_string()).unwrap();
    assert!(parsed.adapters.is_empty());
    assert_eq!(parsed.pacts.len(), 16);
    raw.as_object_mut().unwrap().remove("pacts");
    let legacy = Config::parse(&raw.to_string()).unwrap();
    assert!(legacy.pacts.is_empty() && legacy.adapters.is_empty());
    assert_eq!(legacy.rules().unwrap().tactics, legacy);
    for field in ["pacts", "adapters"] {
        let mut bad = raw.clone();
        bad[field] = Value::Null;
        assert!(Config::parse(&bad.to_string()).is_err());
    }
    raw.as_object_mut().unwrap().remove("triggers");
    assert!(Config::parse(&raw.to_string()).is_err());
}

#[test]
fn adapter_validation_is_required_for_json_and_in_memory_edits() {
    let mut cfg = Config::factory();
    cfg.adapters[0].power = 501;
    assert!(cfg.rules().unwrap_err().contains("adapters[0].power"));
    let text = serde_json::to_string(&cfg).unwrap();
    assert!(Config::parse(&text).unwrap_err().contains("adapters[0].power"));
}

#[test]
fn every_factory_draft_path_has_three_choices_on_each_side() {
    fn visit(pacts: &[Pact], side: &str, picked: &mut Vec<usize>) {
        let Some(&night) = [2, 5, 8].get(picked.len()) else { return };
        let mut choices = 0;
        for (i, p) in pacts.iter().enumerate() {
            if !p.enabled || p.from > night || (p.side != "both" && p.side != side) { continue; }
            if picked.iter().any(|&j| i == j || p.exclude.contains(&pacts[j].id) || pacts[j].exclude.contains(&p.id)) {
                continue;
            }
            choices += 1;
            picked.push(i);
            visit(pacts, side, picked);
            picked.pop();
        }
        assert!(choices >= 3, "{side} 第 {night} 夜，已选 {picked:?}，只剩 {choices} 项");
    }
    let pacts = Config::factory().pacts;
    assert_eq!(pacts.len(), 16);
    assert!(pacts.iter().any(|p| p.stages.len() == 3));
    for (i, p) in pacts.iter().enumerate() {
        assert!(!pacts[..i].iter().any(|other| other.name == p.name || other.stages == p.stages));
    }
    for side in Side::BOTH { visit(&pacts, super::side(side), &mut Vec::new()); }
}

#[test]
fn factory_blood_pacts_have_ten_cost_ticks_and_distinct_payoffs() {
    let pacts = Config::factory().pacts;
    let boats = pacts.iter().find(|p| p.name == "破釜沉舟").unwrap();
    let rebirth = pacts.iter().find(|p| p.name == "绝境重生").unwrap();
    assert!(boats.exclude.contains(&rebirth.id) || rebirth.exclude.contains(&boats.id));
    for (p, cost) in [(boats, 60), (rebirth, 80)] {
        let first = &p.stages[0];
        let drain = first.effects.iter().find(|e| e.kind == "cost").unwrap();
        assert_eq!((first.duration, drain.every, drain.value), (300, 30, cost));
    }
    let heals = |s: &Stage| s.effects.iter().any(|e| e.kind == "heal" && e.value == 1000 && e.every == 0);
    assert!(heals(&boats.stages[0]));
    assert!(boats.stages[0].effects.iter().any(|e| e.kind == "damage" && e.value == 350));
    assert!(heals(&rebirth.stages[1]));
    assert!(rebirth.stages[1].effects.iter().any(|e| e.kind == "status" && e.status == "shield" && e.every == 0));
}

#[test]
fn pact_validation_rejects_invalid_metadata_references_and_stage_shapes() {
    let mut cfg = Config::factory();
    let mut first = cfg.pacts[1].clone();
    first.enabled = false;
    first.exclude.clear();
    first.id = "a-_0".repeat(8);
    first.name = "夜".repeat(16);
    first.weight = 100;
    first.from = 1;
    cfg.pacts = vec![first];
    for i in 1..64 {
        let mut next = cfg.pacts[0].clone();
        next.id = format!("pact_{i}");
        next.weight = 1;
        cfg.pacts[0].exclude.push(next.id.clone());
        cfg.pacts.push(next);
    }
    cfg.rules().unwrap();
    cfg.pacts.push(cfg.pacts[0].clone());
    assert!(cfg.rules().unwrap_err().contains("64"));
    cfg.pacts.truncate(2);
    cfg.pacts[0].exclude.truncate(1);
    let good = serde_json::to_value(&cfg).unwrap();
    let p = &good["pacts"][0];
    let stage = &p["stages"][0];
    let effects = &stage["effects"];
    for (key, value) in [
        ("id", json!("")), ("id", json!("A")), ("id", json!("a".repeat(33))), ("id", json!("pact_1")),
        ("name", json!("")), ("name", json!("夜".repeat(17))), ("name", json!(" 夜")),
        ("side", json!("all")), ("rarity", json!(0)), ("rarity", json!(4)), ("weight", json!(0)),
        ("weight", json!(101)), ("from", json!(0)), ("from", json!(9)),
        ("exclude", json!([p["id"]])), ("exclude", json!(["pact_1", "pact_1"])), ("exclude", json!(["missing"])),
        ("stages", json!([])), ("stages", json!([stage, stage, stage, stage])),
        ("stages/0/duration", json!(0)), ("stages/1/duration", json!(-1)), ("stages/0/duration", json!(1801)),
        ("stages/0/effects", json!([])), ("stages/0/effects", json!(vec![&effects[0]; 7])),
        ("stages/0/effects/0", json!(["cost", 80, 30, ""])),
    ] {
        let mut bad = good.clone();
        *bad.pointer_mut(&format!("/pacts/0/{key}")).unwrap() = value;
        assert!(Config::parse(&bad.to_string()).is_err(), "accepted {key}");
    }
    for path in ["/pacts/0", "/pacts/0/stages/0", "/pacts/0/stages/0/effects/0"] {
        let mut raw = good.clone();
        raw.pointer_mut(path).unwrap()["extra"] = json!(false);
        assert!(Config::parse(&raw.to_string()).is_err());
    }
}

#[test]
fn pact_effect_limits_distinguish_persistent_entry_and_periodic_effects() {
    let mut cfg = Config::factory();
    cfg.pacts.truncate(1);
    cfg.pacts[0].exclude.clear();
    cfg.pacts[0].stages[0].effects.truncate(1);
    let mut check = |kind: &str, value, every, status: &str, duration, valid| {
        let s = &mut cfg.pacts[0].stages[0];
        s.duration = duration;
        s.effects[0] = Effect { kind: kind.into(), value, every, status: status.into() };
        assert_eq!(cfg.rules().is_ok(), valid, "{kind} {value} {every} {status} {duration}");
    };
    for k in ["damage", "haste", "guard", "speed", "healing"] {
        check(k, -900, 0, "", 1, true);
        check(k, 1000, 0, "", 0, true);
        check(k, -901, 0, "", 0, false);
        check(k, 1001, 0, "", 0, false);
        check(k, 1, 15, "", 0, false);
        check(k, 1, 0, "burn", 0, false);
    }
    for k in ["heal", "cost"] {
        check(k, 1, 0, "", 1, true);
        check(k, 1000, 15, "", 15, true);
        check(k, 1, 1800, "", 0, true);
        check(k, 0, 0, "", 0, false);
        check(k, 1001, 0, "", 0, false);
        check(k, 1, 0, "regen", 0, false);
        for every in [-1, 1, 14, 1801] { check(k, 1, every, "", 0, false); }
        check(k, 1, 15, "", 14, false);
    }
    for id in STATUS_IDS { check("status", 0, 1800, id, 1800, true); }
    check("status", 1, 0, "shield", 0, false);
    check("status", 0, 0, "unknown", 0, false);
    check("status", 0, 14, "shield", 0, false);
    check("status", 0, 30, "shield", 29, false);
    check("unknown", 0, 0, "", 0, false);
}
