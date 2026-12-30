//! Match-wide damage tuning. Immutable during play; no dependence on score, wall time or RNG.
//! See native/balance.txt for the profile format used by the client and simulation tools.
use crate::{Kind, Side, battle::Cause, fx::pm};

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct DamagePlan(Vec<Band>);

#[derive(Clone, Debug, PartialEq, Eq)]
struct Band {
    side: Side,
    kind: Option<Kind>,
    cause: Option<Cause>,
    stars: std::ops::RangeInclusive<u8>,
    /// Additional permille, not a chain of multipliers.
    points: Vec<(u8, i32)>,
}

impl Band {
    fn parse(line: &str) -> Result<Self, &'static str> {
        let parts: Vec<_> = line.split_whitespace().collect();
        let [team, source, channel, rank, curve] = parts.as_slice() else { return Err("应为五列：阵营 角色 来源 星级 夜次曲线"); };
        let side = match *team {
            "plants" => Side::Plants, "zombies" => Side::Zombies, _ => return Err("阵营必须是 plants 或 zombies"),
        };
        let kind = if *source == "*" { None } else {
            Some(Kind::from_id(source).or_else(|| Kind::ALL.into_iter().find(|k| k.zh() == *source))
                .filter(|k| k.side() == side).ok_or("该阵营没有这个角色")?)
        };
        let cause = match *channel {
            "*" => None, "melee" => Some(Cause::Melee), "shot" => Some(Cause::Shot),
            "lob" => Some(Cause::Lob), "skill" => Some(Cause::Skill),
            "ult" => Some(Cause::Ult), "ram" => Some(Cause::Ram), "status" => Some(Cause::Status), _ => return Err("未知伤害来源"),
        };
        let star = |s: &str| s.parse::<u8>().ok().filter(|n| (1..=5).contains(n)).ok_or("星级须在 1 到 5 之间");
        let stars = if *rank == "*" { 1..=5 } else {
            let (a, b) = rank.split_once('-').unwrap_or((rank, rank));
            let range = star(a)?..=star(b)?;
            if range.is_empty() { return Err("星级区间必须递增"); }
            range
        };
        let mut points = Vec::new();
        for point in curve.split(',') {
            let (x, y) = point.split_once(':').ok_or("曲线格式为 夜次:千分点，以英文逗号分隔")?;
            let night = x.parse::<u8>().map_err(|_| "无效夜次")?;
            if night == 0 || points.last().is_some_and(|&(n, _)| n >= night) { return Err("夜次须为递增的正整数"); }
            let delta = y.parse::<i32>().ok().filter(|n| (-250..=250).contains(n)).ok_or("单项调整须在 -250 到 250 千分点之间")?;
            points.push((night, delta));
        }
        Ok(Self { side, kind, cause, stars, points })
    }

    fn delta(&self, night: u8) -> i32 {
        let i = self.points.partition_point(|p| p.0 <= night);
        if i == 0 { return 0; }
        let (a, start) = self.points[i - 1];
        let Some(&(b, end)) = self.points.get(i) else { return start };
        start + (end - start) * i32::from(night - a) / i32::from(b - a)
    }
}

impl DamagePlan {
    /// Parse all or nothing. Blank, comment and all-neutral lines do not affect room compatibility.
    pub fn parse(text: &str) -> Result<Self, String> {
        let mut plan = Self::default();
        for (i, raw) in text.trim_start_matches('\u{feff}').lines().enumerate() {
            let line = raw.split('#').next().unwrap().trim();
            if line.is_empty() { continue; }
            let rule = Band::parse(line).map_err(|e| format!("第 {} 行：{e}", i + 1))?;
            if rule.points.iter().all(|p| p.1 == 0) { continue; }
            if plan.0.len() >= 128 { return Err("最多支持 128 条规则".into()); }
            plan.0.push(rule);
        }
        Ok(plan)
    }

    /// Independent of rule order. Future formation effects can provide a signed bonus
    /// to this same final budget instead of scaling every individual skill twice.
    pub fn factor(&self, night: u8, kind: Kind, star: u8, cause: Cause, formation: i32) -> i32 {
        let mut delta = 0i32;
        for band in &self.0 {
            if band.side == kind.side() && band.kind.is_none_or(|k| k == kind)
                && band.cause.is_none_or(|c| c == cause) && band.stars.contains(&star) {
                delta += band.delta(night);
            }
        }
        1000 + delta.saturating_add(formation).clamp(-250, 250)
    }

    pub(crate) fn apply(&self, night: u8, source: &crate::Unit, cause: Cause, amount: i32) -> i32 {
        // The profile keeps its own +/-25% safety budget. A configured formation
        // can grant up to +50% independently, without multiplying skill ratios twice.
        let bonus = match cause {
            Cause::Skill => source.mods.skill,
            Cause::Ult => source.mods.ult,
            Cause::Status => source.mods.dot,
            _ => source.mods.basic,
        };
        let factor = self.factor(night, source.kind, source.star, cause, 0) + bonus;
        pm(amount, factor)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Kind::*;

    #[test]
    fn packaged_profile_is_neutral_but_its_examples_are_valid() {
        let file = include_str!("../../../balance.txt");
        let plan = DamagePlan::parse(file).unwrap();
        assert_eq!(plan, DamagePlan::default());
        for line in file.lines().filter_map(|s| s.strip_prefix("# ")).filter(|s| s.starts_with("plants ") || s.starts_with("zombies ")) {
            assert_ne!(DamagePlan::parse(line).unwrap(), plan);
        }
        for k in Kind::ALL {
            for cause in [Cause::Melee, Cause::Shot, Cause::Lob, Cause::Ram, Cause::Skill, Cause::Ult] {
                assert_eq!(plan.factor(8, k, 5, cause, 0), 1000);
            }
        }
    }

    #[test]
    fn combine_curves_without_a_hard_late_game_switch() {
        let p = DamagePlan::parse("\u{feff}plants * * * 2:0,6:-60\r\nplants 拳套萝卜 melee 3-4 4:50,8:150 # local\nzombies * ult 5 8:80").unwrap();
        let factor = |night| p.factor(night, FistRadish, 3, Cause::Melee, 0);
        assert_eq!([1, 3, 4, 6, 8, 12].map(factor), [1000, 985, 1020, 1040, 1090, 1090]);
        assert_eq!(p.factor(8, FistRadish, 5, Cause::Melee, 0), 940);
        assert_eq!(p.factor(8, FistRadish, 4, Cause::Skill, 0), 940);
        assert_eq!(p.factor(8, Pea, 4, Cause::Melee, 0), 940);
        assert_eq!(p.factor(8, Normal, 5, Cause::Ult, 0), 1080);
        assert_eq!(p.factor(8, Normal, 5, Cause::Shot, 0), 1000);
        assert_eq!(p.factor(8, Normal, 5, Cause::Ult, 200), 1250);
        assert_eq!(p.factor(8, Pea, 4, Cause::Ult, -225), 750);
    }

    #[test]
    fn invalid_profile_never_leaves_a_half_applied_ruleset() {
        let mut rules = crate::Rules::default();
        rules.set("damage=plants * shot * 1:-100").unwrap();
        let before = rules.damage.clone();
        for x in ["plants * melee * 0:0", "plants * melee * 1:90,1:50", "zombies pea * * 1:5",
                  "plants * skill * 1:-251", "plants * spell 2 2:7", "plants * * 4-2 1:123", "plants * * *"] {
            let error = rules.set(&format!("damage=zombies * * * 3:100\n{x}")).unwrap_err();
            assert!(error.contains("第 2 行"));
            assert_eq!(rules.damage, before);
        }
    }
}
