//! 动作档案只描述已交付的命中动作，配置不能改动画名、挂点、星级或出手帧。
use crate::{Kind, Rules};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Adapter {
    pub kind: String,
    pub style: String,
    pub template: String,
    pub power: i32,
}

/// 允许稀疏配置，原生角色无需配置条目。顺序不影响查找。
pub fn get(r: &Rules, kind: Kind) -> Option<&Adapter> {
    r.tactics.adapters.iter().find(|a| a.kind == kind.id())
}

const SUPPORT: &[&str] = &["native"];
const CLOSE: &[&str] = &["native", "impact", "splash"];
const LINE: &[&str] = &["native", "impact", "pierce", "echo"];
const AREA: &[&str] = &["native", "impact", "splash", "echo"];
const PULSE: &[&str] = &["native", "impact", "echo"];

struct Profile {
    action: &'static str,
    socket: &'static str,
    templates: &'static [&'static str],
}

// 贯穿需要有方向的直射；治疗无伤害模板；连锁和横扫类只开放单目标追加。
fn profile(k: Kind) -> Profile {
    use Kind::*;
    let (action, socket, templates) = match k {
        Pea => ("直射连弩", "弩口 · 随星级切换", LINE),
        Nut => ("近身盾击", "盾面", CLOSE),
        Frost => ("霜铃直射", "铃口 · 随星级切换", LINE),
        Sunflower => ("邻格治疗", "聚光灯 · 五星切换", SUPPORT),
        MelonPult => ("抛瓜溅射", "抛臂 · 随星级切换", AREA),
        PotatoMine => ("伏地起爆", "雷芯 · 随星级切换", PULSE),
        Chomper => ("咬击（吞食除外）", "花口 · 五星切换", CLOSE),
        LanternBerry => ("火种抛射", "果顶", AREA),
        StormIris => ("连锁雷击", "雷石", PULSE),
        FistRadish => ("左右交替拳击", "出拳点 · 随当前拳套", CLOSE),
        PrismLotus => ("棱镜射线", "镜心", LINE),
        ThornPod => ("刺壳反击", "刺尖", CLOSE),
        MistBell => ("范围治疗", "花铃", SUPPORT),
        Charger => ("近战（冲撞除外）", "武器前端", CLOSE),
        Normal => ("近身拍击", "手掌", CLOSE),
        Buckethead => ("近身铁拳", "手掌", CLOSE),
        Digger => ("绕后掘击", "铲尖", CLOSE),
        Gargantuar => ("重钟砸击", "钟沿", AREA),
        Newspaper => ("报纸挥击", "持报手", CLOSE),
        Catapult => ("抛棺与近击", "棺盖", AREA),
        MothCatcher => ("捕网挥击", "网口", PULSE),
        DrumZombie => ("鼓点震击", "鼓面", PULSE),
        SickleZombie => ("半月横扫", "镰刃", PULSE),
        LanternGuard => ("提灯近击", "灯头", CLOSE),
        FrostSmith => ("冰锤砸击", "锤头", AREA),
        BellRunner => ("三拍铃击", "铃铛", PULSE),
        ChronoBloom => ("时砂迟滞", "时钟指针", LINE),
        SnareVine => ("破土藤击", "藤索尖端", PULSE),
        HiveTree => ("工蜂出巢", "蜂巢出口", PULSE),
        MirrorOrchid => ("镜片折射", "镜心", LINE),
        VoidCap => ("暗能球", "星核", PULSE),
        StitchDoc => ("手术针", "针筒尖端", LINE),
        SwapMage => ("空间飞牌", "牌面", LINE),
        PuppetMaster => ("寄生丝线", "提线手杖", PULSE),
        BlastEngineer => ("黏性爆破", "投弹口", AREA),
        DirgeBard => ("节拍音浪", "喇叭口", PULSE),
        _ => ("未开放", "中心", SUPPORT),
    };
    Profile {
        action,
        socket,
        templates,
    }
}

/// 挂点名只从受信任的角色档案取；拳套的 muzzle 在两条动作中分别跟随对应拳头。
pub fn socket(k: Kind, star: u8) -> &'static str {
    use Kind::*;
    match k {
        Normal | Buckethead | Newspaper => "hand",
        MothCatcher => "netMouth",
        Pea | Frost | Sunflower | Chomper | MelonPult | PotatoMine if star == 5 => "muzzle_star5",
        _ => "muzzle",
    }
}

/// 只公布带动作标记的片段。windup 是模拟基础帧数，播放时按事件 hit_in 对齐。
pub fn catalog() -> Value {
    let rules = Rules::default();
    Value::Array(
        crate::tactics::roster()
            .into_iter()
            .map(|k| {
                let p = profile(k);
                let mut clips = vec!["attack"];
                if k == Kind::FistRadish {
                    clips.push("attack_right");
                }
                clips.extend(["cast", "ultimate"]);
                if k == Kind::Chomper {
                    clips.extend(["gulp", "spit"]);
                }
                if k == Kind::PotatoMine {
                    clips.push("slam");
                }
                json!({
                    "kind": k.id(), "action": p.action, "socket": p.socket,
                    "clips": clips, "templates": p.templates, "windup": rules.unit(k).windup
                })
            })
            .collect(),
    )
}

pub fn check(entries: &[Adapter]) -> Result<(), String> {
    let roster = crate::tactics::roster();
    if entries.len() > roster.len() {
        return Err(format!("adapters 最多 {} 项，每名角色限一项", roster.len()));
    }
    for (i, a) in entries.iter().enumerate() {
        let path = format!("adapters[{i}]");
        let k = Kind::from_id(&a.kind)
            .filter(|k| roster.contains(k))
            .ok_or_else(|| format!("{path}.kind 不是正式角色"))?;
        if entries[..i].iter().any(|prev| prev.kind == a.kind) {
            return Err(format!("{path}.kind 重复：{}", k.zh()));
        }
        if !matches!(
            a.style.as_str(),
            "native" | "fire" | "frost" | "spark" | "venom"
        ) {
            return Err(format!("{path}.style 未知视觉样式"));
        }
        if !profile(k).templates.contains(&a.template.as_str()) {
            return Err(format!("{path}.template 与{}的动作不兼容", k.zh()));
        }
        if !(0..=500).contains(&a.power) || (a.template == "native" && a.power != 0) {
            return Err(format!("{path}.power 应在 0..500，原生模板必须为 0"));
        }
    }
    Ok(())
}

pub fn factory() -> Vec<Adapter> {
    crate::tactics::roster()
        .into_iter()
        .map(|k| {
            let style = match k {
                Kind::Pea => "spark",
                Kind::FistRadish => "fire",
                Kind::FrostSmith => "frost",
                Kind::MothCatcher => "venom",
                _ => "native",
            };
            Adapter {
                kind: k.id().into(),
                style: style.into(),
                template: "native".into(),
                power: 0,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_matches_validation_and_fixed_sockets() {
        let list = catalog();
        let cfg = factory();
        assert_eq!(list.as_array().unwrap().len(), 36);
        assert_eq!(cfg.len(), 36);
        check(&cfg).unwrap();
        check(&[]).unwrap();
        for (row, item) in list.as_array().unwrap().iter().zip(&cfg) {
            assert_eq!(row["kind"], item.kind);
            assert_eq!((&*item.template, item.power), ("native", 0));
            for id in ["native", "impact", "pierce", "splash", "echo"] {
                let a = Adapter {
                    template: id.into(),
                    ..item.clone()
                };
                assert_eq!(
                    check(&[a]).is_ok(),
                    row["templates"].as_array().unwrap().contains(&json!(id))
                );
            }
        }
        assert_eq!(socket(Kind::FistRadish, 5), "muzzle");
        assert_eq!(socket(Kind::MothCatcher, 4), "netMouth");
        assert_eq!(socket(Kind::Pea, 5), "muzzle_star5");
        assert_eq!(socket(Kind::Pea, 4), "muzzle");
    }

    #[test]
    fn reject_unsafe_and_incompatible_overrides() {
        let base = Adapter {
            kind: "pea".into(),
            style: "spark".into(),
            template: "pierce".into(),
            power: 500,
        };
        check(std::slice::from_ref(&base)).unwrap();
        assert!(check(&[base.clone(), base.clone()]).is_err());
        for bad in [
            Adapter {
                kind: Kind::Sunflower.id().into(),
                ..base.clone()
            },
            Adapter {
                kind: Kind::FistRadish.id().into(),
                ..base.clone()
            },
            Adapter {
                kind: Kind::Torchwood.id().into(),
                ..base.clone()
            },
            Adapter {
                style: "unknown".into(),
                ..base.clone()
            },
            Adapter {
                template: "native".into(),
                ..base.clone()
            },
            Adapter {
                template: "reuse_cast".into(),
                ..base.clone()
            },
            Adapter {
                power: -1,
                ..base.clone()
            },
            Adapter {
                power: 501,
                ..base.clone()
            },
        ] {
            assert!(check(&[bad]).unwrap_err().contains("adapters[0]"));
        }
        let mut v = json!(base);
        for key in ["clip", "socket", "windup", "star"] {
            v[key] = json!(1);
            assert!(serde_json::from_value::<Adapter>(v.clone()).is_err());
            v.as_object_mut().unwrap().remove(key);
        }
    }
}
