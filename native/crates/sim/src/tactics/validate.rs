//! Validate every boundary before publishing any part of the rules, including disabled entries.
use super::*;
use std::collections::BTreeSet;

fn range(path: &str, n: i32, min: i32, max: i32) -> Result<(), String> {
    if (min..=max).contains(&n) { Ok(()) } else { Err(format!("{path} 必须在 {min} 至 {max} 之间，收到 {n}")) }
}

fn name(path: &str, s: &str, limit: usize) -> Result<(), String> {
    if s.trim() != s || s.is_empty() || s.chars().count() > limit || s.chars().any(char::is_control) {
        return Err(format!("{path} 须为 1 至 {limit} 字，不能有首尾空白或控制字符"));
    }
    Ok(())
}

impl Mods {
    fn check(&self, path: &str) -> Result<(), String> {
        range(&format!("{path}.basic"), self.basic, 0, 500)?;
        range(&format!("{path}.skill"), self.skill, 0, 500)?;
        range(&format!("{path}.ult"), self.ult, 0, 500)?;
        range(&format!("{path}.hp"), self.hp, 0, 500)?;
        range(&format!("{path}.armor"), self.armor, 0, 500)?;
        range(&format!("{path}.guard"), self.guard, 0, 500)?;
        range(&format!("{path}.haste"), self.haste, 0, 500)?;
        range(&format!("{path}.speed"), self.speed, 0, 500)?;
        range(&format!("{path}.healing"), self.healing, 0, 500)?;
        range(&format!("{path}.dot"), self.dot, 0, 500)?;
        Ok(())
    }
}

impl Proc {
    fn check(&self, path: &str) -> Result<(), String> {
        if !STATUS_IDS.contains(&self.status.as_str()) { return Err(format!("{path}.status 未知状态")); }
        if !matches!(self.event.as_str(), "basic" | "skill" | "ult" | "hit") {
            return Err(format!("{path}.event 必须是 basic、skill、ult 或 hit"));
        }
        range(&format!("{path}.chance"), self.chance, 1, 1000)?;
        range(&format!("{path}.cooldown"), self.cooldown, 0, 900)
    }
}

impl StatusDef {
    fn check(&self, index: usize) -> Result<(), String> {
        let path = format!("statuses[{index}]");
        if self.id != STATUS_IDS[index] { return Err(format!("{path}.id 必须是 {}，状态不可重排", STATUS_IDS[index])); }
        name(&format!("{path}.name"), &self.name, 12)?;
        if self.color.len() != 7 || !self.color.starts_with('#') || !self.color[1..].bytes().all(|c| c.is_ascii_hexdigit()) {
            return Err(format!("{path}.color 应为 #RRGGBB"));
        }
        range(&format!("{path}.duration"), self.duration, 1, 900)?;
        range(&format!("{path}.period"), self.period, 1, 900)?;
        range(&format!("{path}.power"), self.power, 0, 1000)?;
        range(&format!("{path}.max_stacks"), i32::from(self.max_stacks), 1, 5)?;
        if !matches!(self.stack.as_str(), "refresh" | "stack" | "extend") {
            return Err(format!("{path}.stack 必须是 refresh、stack 或 extend"));
        }
        Ok(())
    }
}

fn check_id(path: &str, id: &str) -> Result<(), String> {
    if !(1..=32).contains(&id.len()) || !id.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, b'-' | b'_')) {
        return Err(format!("{path}.id 只能用 1 至 32 位小写字母、数字、下划线或短横线"));
    }
    Ok(())
}

impl Bond {
    fn check(&self, index: usize, roster: &[Kind]) -> Result<(), String> {
        let path = format!("bonds[{index}]");
        check_id(&path, &self.id)?;
        name(&format!("{path}.name"), &self.name, 16)?;
        if !matches!(self.side.as_str(), "plants" | "zombies") { return Err(format!("{path}.side 阵营无效")); }
        if self.members.len() < 2 || self.members.len() > roster.iter().filter(|k| side(k.side()) == self.side).count() {
            return Err(format!("{path}.members 需选 2 至 18 名同阵营角色"));
        }
        for (i, id) in self.members.iter().enumerate() {
            if self.members[..i].contains(id) || !roster.iter().any(|k| k.id() == id && side(k.side()) == self.side) {
                return Err(format!("{path}.members[{i}] 角色重复、未开放或阵营不符"));
            }
        }
        if self.tiers.is_empty() || self.tiers.len() >= self.members.len() {
            return Err(format!("{path}.tiers 需要 1 至 {} 档", self.members.len() - 1));
        }
        let mut prev = 1;
        for (i, tier) in self.tiers.iter().enumerate() {
            let at = format!("{path}.tiers[{i}]");
            if tier.need <= prev || tier.need as usize > self.members.len() {
                return Err(format!("{at}.need 须从 2 起严格递增，不能超过成员数"));
            }
            prev = tier.need;
            if !matches!(tier.target.as_str(), "members" | "team") && !self.members.contains(&tier.target) {
                return Err(format!("{at}.target 必须是 members、team 或组内成员"));
            }
            tier.mods.check(&format!("{at}.mods"))?;
            if let Some(p) = &tier.proc { p.check(&format!("{at}.proc"))?; }
        }
        Ok(())
    }
}

impl Effect {
    fn check(&self, path: &str, duration: i32) -> Result<(), String> {
        let value = format!("{path}.value");
        if self.kind != "status" && !self.status.is_empty() {
            return Err(format!("{path}.status 仅状态效果可填写模板"));
        }
        match self.kind.as_str() {
            "damage" | "haste" | "guard" | "speed" | "healing" => {
                if self.every != 0 { return Err(format!("{path}.every 持续属性的间隔必须为 0")); }
                return range(&value, self.value, -900, 1000);
            }
            "heal" | "cost" => range(&value, self.value, 1, 1000)?,
            "status" => {
                if self.value != 0 { return Err(format!("{value} 状态效果的数值必须为 0")); }
                if !STATUS_IDS.contains(&self.status.as_str()) { return Err(format!("{path}.status 未知状态")); }
            }
            _ => return Err(format!("{path}.kind 未知契约效果")),
        }
        if self.every != 0 {
            range(&format!("{path}.every"), self.every, 15, 1800)?;
            if duration != 0 && self.every > duration {
                return Err(format!("{path}.every 周期间隔不能超过阶段时长"));
            }
        }
        Ok(())
    }
}

fn check_pacts(pacts: &[Pact]) -> Result<(), String> {
    if pacts.len() > 64 { return Err("pacts 最多支持 64 组契约".into()); }
    let mut ids = BTreeSet::new();
    for (i, pact) in pacts.iter().enumerate() {
        check_id(&format!("pacts[{i}]"), &pact.id)?;
        if !ids.insert(&pact.id) { return Err(format!("pacts[{i}].id 契约编号重复")); }
    }
    for (i, pact) in pacts.iter().enumerate() {
        let path = format!("pacts[{i}]");
        name(&format!("{path}.name"), &pact.name, 16)?;
        if !matches!(pact.side.as_str(), "both" | "plants" | "zombies") {
            return Err(format!("{path}.side 阵营无效"));
        }
        range(&format!("{path}.rarity"), i32::from(pact.rarity), 1, 3)?;
        range(&format!("{path}.weight"), i32::from(pact.weight), 1, 100)?;
        range(&format!("{path}.from"), i32::from(pact.from), 1, 8)?;
        for (j, id) in pact.exclude.iter().enumerate() {
            if id == &pact.id || !ids.contains(id) || pact.exclude[..j].contains(id) {
                return Err(format!("{path}.exclude[{j}] 互斥契约不能重复、引用自身或不存在的编号"));
            }
        }
        if !(1..=3).contains(&pact.stages.len()) { return Err(format!("{path}.stages 需设置 1 至 3 个阶段")); }
        for (j, stage) in pact.stages.iter().enumerate() {
            let at = format!("{path}.stages[{j}]");
            let min = if j + 1 == pact.stages.len() { 0 } else { 1 };
            range(&format!("{at}.duration"), stage.duration, min, 1800)?;
            if !(1..=6).contains(&stage.effects.len()) { return Err(format!("{at}.effects 需设置 1 至 6 个效果")); }
            for (k, effect) in stage.effects.iter().enumerate() {
                effect.check(&format!("{at}.effects[{k}]"), stage.duration)?;
            }
        }
    }
    Ok(())
}

impl Config {
    /// Parse directly into the typed schema first so duplicate keys are never silently overwritten.
    pub fn parse(input: &str) -> Result<Self, String> {
        let text = input.strip_prefix('\u{feff}').unwrap_or(input);
        let mut parsed: Self = serde_json::from_str(text).map_err(|e| format!("配置 JSON 格式不正确：{e}"))?;
        // Derived serde structs also accept positional arrays. JSON profiles require named fields.
        let mut raw: serde_json::Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
        // 只补齐旧版 schema 1 缺失的字段；显式 null 和位置数组仍不合法。
        if let Some(fields) = raw.as_object_mut() {
            for key in ["pacts", "adapters"] {
                fields.entry(key).or_insert_with(|| serde_json::Value::Array(Vec::new()));
            }
            fields.entry("flares").or_insert_with(|| serde_json::json!([FlareRule::default(), FlareRule::default()]));
            if let Some(rows) = fields.get_mut("units").and_then(serde_json::Value::as_array_mut) {
                for row in rows.iter_mut().filter_map(serde_json::Value::as_object_mut) {
                    row.entry("stars").or_insert_with(|| serde_json::json!(default_stars()));
                    row.entry("params").or_insert_with(|| serde_json::json!([]));
                }
            }
        }
        if raw != serde_json::to_value(&parsed).map_err(|e| e.to_string())? {
            return Err("配置对象须按字段名填写，不能用位置数组代替".into());
        }
        parsed.upgrade_roster();
        parsed.checked_rules()?;
        Ok(parsed)
    }

    /// What `parse` reads back into an equal profile.
    pub fn json(&self) -> String {
        serde_json::to_string(self).expect("plain data always serializes")
    }

    /// Also validate edits made programmatically: never rely on a previous parse.
    pub fn rules(&self) -> Result<Rules, String> {
        let mut rules = self.checked_rules()?;
        rules.tactics = self.clone();
        Ok(rules)
    }

    fn checked_rules(&self) -> Result<Rules, String> {
        if self.schema != 1 { return Err("schema 仅支持版本 1".into()); }
        let roster = roster();
        if self.units.len() != roster.len() { return Err(format!("units 必须包含全部 {} 名正式角色", roster.len())); }
        let mut rules = Rules::default();
        for (i, f) in self.flares.iter().enumerate() {
            let path = format!("flares[{i}]");
            range(&format!("{path}.duration"), f.duration, 1, 1800)?;
            range(&format!("{path}.shield"), f.shield, 0, 1000)?;
            range(&format!("{path}.slow"), f.slow, 0, 900)?;
            range(&format!("{path}.haste"), f.haste, 0, 1000)?;
            range(&format!("{path}.damage"), f.damage, 0, 1000)?;
        }
        let mut seen = BTreeSet::new();
        for (i, row) in self.units.iter().enumerate() {
            let path = format!("units[{i}]");
            let k = Kind::from_id(&row.kind).filter(|k| roster.contains(k)).ok_or_else(|| format!("{path}.kind 不是正式角色"))?;
            if !seen.insert(k) { return Err(format!("{path}.kind 角色重复")); }
            if k.zh() != row.name || side(k.side()) != row.side { return Err(format!("{path} 的角色名称和阵营不可改动")); }
            let u = &mut rules.units[k as usize];
            range(&format!("{path}.hp"), row.hp, 1, 10000)?;
            range(&format!("{path}.atk"), row.atk, 0, 2000)?;
            range(&format!("{path}.interval"), row.interval, u.windup + 1, 300)?;
            range(&format!("{path}.range"), row.range, 0, 16000)?;
            range(&format!("{path}.speed"), row.speed, 0, 5000)?;
            range(&format!("{path}.skill"), row.skill, 0, 30000)?;
            talents::check(k, &row.params, &path)?;
            range(&format!("{path}.stars[0]"), row.stars[0], 1000, 1000)?;
            for (j, &value) in row.stars.iter().enumerate().skip(1) {
                range(&format!("{path}.stars[{j}]"), value, 100, 10000)?;
            }
            // Flat, star-indexed amounts (e.g. sunflower healing and bucket armor)
            // follow the same curve. Do not multiply percentages, ranges or timers.
            if let crate::data::Trait::Heal { amount } | crate::data::Trait::Plate { armor: amount } = &mut u.special {
                let base = amount[0];
                *amount = row.stars.map(|scale| crate::fx::pm(base, scale));
            }
            u.hp = row.hp;
            u.atk = row.atk;
            // Round-trip the one-shot mine’s original sentinel to avoid changing AI heuristics.
            if u.interval != 0 || row.interval != u.windup + 1 { u.interval = row.interval; }
            u.range = row.range;
            u.speed = row.speed;
            rules.skill_power[k as usize] = row.skill;
        }
        self.caps.check("caps")?;
        if self.statuses.len() != STATUS_IDS.len() { return Err("statuses 必须包含固定的 22 种状态".into()); }
        for (i, status) in self.statuses.iter().enumerate() { status.check(i)?; }
        if self.bonds.len() > 128 { return Err("bonds 最多支持 128 组羁绊".into()); }
        let mut ids = BTreeSet::new();
        for (i, bond) in self.bonds.iter().enumerate() {
            if !ids.insert(&bond.id) { return Err(format!("bonds[{i}].id 重复")); }
            bond.check(i, &roster)?;
        }
        if self.triggers.len() > 128 { return Err("triggers 最多支持 128 条个人触发".into()); }
        let mut keys = BTreeSet::new();
        for (i, trigger) in self.triggers.iter().enumerate() {
            if !roster.iter().any(|k| k.id() == trigger.kind) { return Err(format!("triggers[{i}].kind 不是正式角色")); }
            let p = &trigger.proc;
            p.check(&format!("triggers[{i}].proc"))?;
            if !keys.insert((&trigger.kind, &p.event, &p.status)) {
                return Err(format!("triggers[{i}] 同一角色、事件和状态不能重复"));
            }
        }
        check_pacts(&self.pacts)?;
        crate::adapters::check(&self.adapters)?;
        rules.damage = crate::balance::DamagePlan::parse(&self.balance).map_err(|e| format!("balance {e}"))?;
        Ok(rules)
    }
}
