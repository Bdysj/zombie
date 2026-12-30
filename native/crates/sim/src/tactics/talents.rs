//! The order is persisted by UnitRule::params. Append fields, never silently reinterpret old slots.
use crate::{Kind, Rules};

#[derive(Clone, Copy, Debug, serde::Serialize)]
pub struct Parameter {
    pub key: &'static str,
    pub name: &'static str,
    pub value: i32,
    pub min: i32,
    pub max: i32,
    pub unit: &'static str,
    pub note: &'static str,
}

// One declaration provides both editor metadata and the named, checked runtime view.
macro_rules! abilities {
    ($($kind:ident { $($field:ident: ($name:literal, $value:literal, $min:literal, $max:literal, $unit:literal, $note:literal),)* })*) => {
        fn schema(k: Kind) -> &'static [Parameter] {
            match k {
                $(Kind::$kind => &[$(Parameter { key: stringify!($field), name: $name, value: $value, min: $min, max: $max, unit: $unit, note: $note },)*],)*
                _ => &[],
            }
        }
        $(
            pub(crate) struct $kind { $(pub $field: i32,)* }
            impl $kind {
                pub(crate) fn read(r: &Rules) -> Self {
                    let mut data = r.tactics.units.iter().find(|u| u.kind == Kind::$kind.id())
                        .into_iter().flat_map(|u| u.params.iter().copied());
                    Self { $($field: data.next().unwrap_or($value).clamp($min, $max),)* }
                }
            }
        )*
    };
}

abilities! {
    ChronoBloom {
        window: ("回溯时长", 60, 10, 180, "帧", "仅恢复这段时间内损失的生命，不返还契约代价"),
        interval: ("快照间隔", 6, 1, 30, "帧", "快照频率，最远回看六秒"),
        radius: ("回溯半径", 3500, 1000, 8500, "千分格", "以自身为中心寻找受伤队友"),
        cap: ("单次恢复上限", 450, 50, 1000, "‰", "按目标最大生命限制，不能复活"),
        slow: ("碎片减速", 160, 0, 600, "‰", "命中后短暂降低动作速度"),
    }
    SnareVine {
        interval: ("布设间隔", 75, 20, 300, "帧", "在敌人行进方向埋下藤索"),
        reach: ("陷阱触发半径", 660, 300, 1500, "千分格", "敌人进入范围时触发"),
        bind: ("束缚时间", 24, 1, 90, "帧", "服从霸体和控制保护"),
        pull: ("回拉距离", 1300, 100, 3000, "千分格", "沿目标推进的反方向拉回"),
        leash: ("双藤牵引长度", 1800, 500, 4000, "千分格", "四星技能限制两名敌人间距"),
    }
    HiveTree {
        stock: ("初始工蜂", 3, 1, 8, "只", "派出的工蜂返回后才能再次出发"),
        limit: ("蜂群上限", 8, 1, 12, "只", "每批蜂群包含的工蜂上限"),
        speed: ("工蜂飞行速度", 6800, 1500, 16000, "千分格每秒", "飞往目标并返回蜂巢"),
        sting: ("单蜂伤害", 470, 100, 1200, "‰", "按攻击力计算"),
        guard: ("守卫时间", 150, 30, 300, "帧", "守卫蜂在友军身边保护"),
        blocks: ("拦截上限", 3, 1, 8, "次", "截断迎面的直射弹道"),
        queen: ("蜂王持续", 105, 30, 300, "帧", "定期引导多只工蜂集火"),
    }
    MirrorOrchid {
        bounce: ("折射伤害", 420, 0, 1000, "‰", "折射至附近另一名敌人"),
        duration: ("镜面持续", 100, 10, 300, "帧", "技能镜面存在时间"),
        share: ("反射强度", 850, 100, 1600, "‰", "相对入射弹道威力，分裂时平分"),
        range: ("拦截半径", 950, 300, 2400, "千分格", "镜面能拦截的正面直射弹道距离"),
        charges: ("镜阵反射次数", 4, 1, 10, "次", "每面大招镜的独立耐久"),
    }
    VoidCap {
        radius: ("储能范围", 3700, 1000, 8000, "千分格", "以自身为中心吸收友军承伤"),
        gain: ("储能转化率", 250, 10, 750, "‰", "实际受损生命和护甲转成能量"),
        capacity: ("储能上限", 3200, 500, 8500, "‰", "相对自身攻击力"),
        speed: ("暗球飞行速度", 3900, 900, 9000, "千分格每秒", "缓慢追踪弹道"),
        well: ("黑洞半径", 2700, 1000, 4800, "千分格", "结束时依储能爆发"),
        duration: ("牵引持续时间", 55, 10, 120, "帧", "持续牵引非霸体目标"),
    }
    StitchDoc {
        reach: ("收集范围", 5000, 1500, 12000, "千分格", "附近阵亡的正式友军提供残骸"),
        mend: ("缝合量", 260, 10, 650, "‰", "按目标最大生命恢复，受减疗影响"),
        armor: ("拼装护盾", 230, 10, 600, "‰", "四星后消耗第二份残骸获得护盾"),
        body: ("巨兽体力", 900, 200, 2000, "‰", "每份残骸增加的体力，相对医生生命"),
        strength: ("巨兽攻击", 1300, 300, 3000, "‰", "相对医生攻击力"),
    }
    SwapMage {
        mark: ("印记时长", 95, 15, 300, "帧", "扑克牌命中的敌人可被传送"),
        jump: ("敌方位移", 1250, 300, 2400, "千分格", "四星起可移动空间标记对象"),
        warning: ("传送预警", 15, 5, 45, "帧", "倒计时后移位，可被打断"),
        radius: ("空间门半径", 5100, 1000, 9500, "千分格", "选择可交换的队友和敌人"),
    }
    PuppetMaster {
        stacks: ("寄生阈值", 3, 2, 8, "次", "连续命中同一人后自动完成寄生"),
        hold: ("控制时长", 75, 15, 150, "帧", "仅改写下一次普攻；净化、霸体、打断可解除"),
        copy: ("增益复制比例", 450, 100, 1000, "‰", "四星起复制数值型强化"),
        crowd: ("大招目标上限", 3, 1, 6, "个", "不改变目标阵营、技能或羁绊"),
    }
    BlastEngineer {
        fuse: ("引爆延迟", 105, 30, 300, "帧", "黏附后开始倒计时，可用技能提前引爆"),
        radius: ("爆炸范围", 1450, 500, 2800, "千分格", "对范围内敌军造成伤害"),
        power: ("炸药威力", 1250, 100, 3000, "‰", "相对工程师攻击力"),
        chain: ("连锁距离", 2500, 500, 5000, "千分格", "四星可连锁引爆附近地雷"),
        payload: ("无人机载弹", 6, 2, 12, "个", "分批布设，最后统一引爆"),
    }
    DirgeBard {
        tempo: ("节拍间隔", 45, 15, 150, "帧", "独立节拍，不随个人攻速改变"),
        radius: ("节奏半径", 3100, 1000, 6800, "千分格", "节拍生效区域"),
        delay: ("前摇延迟", 12, 2, 30, "帧", "只延迟正在执行的普通攻击"),
        window: ("同步窗口", 8, 1, 20, "帧", "四星起此窗口命中会获得能量"),
        gain: ("同步能量", 1250, 100, 3500, "点", "不对召唤攻击或反击重复结算"),
    }
}

pub fn catalog(kind: Kind) -> Vec<Parameter> {
    schema(kind).to_vec()
}
pub fn defaults(kind: Kind) -> Vec<i32> {
    schema(kind).iter().map(|p| p.value).collect()
}

pub fn check(kind: Kind, data: &[i32], path: &str) -> Result<(), String> {
    let refs = schema(kind);
    if refs.len() != data.len() {
        return Err(format!("{path} 的专属参数应为 {} 项，请恢复默认值后再试", refs.len()));
    }
    for (p, v) in refs.iter().zip(data) {
        if !(p.min..=p.max).contains(v) {
            return Err(format!(
                "{}的{}必须在 {} 至 {} {}之间，当前为 {v}",
                kind.zh(),
                p.name,
                p.min,
                p.max,
                p.unit
            ));
        }
    }
    if kind == Kind::HiveTree && data[0] > data[1] {
        return Err("蜂巢树的初始工蜂数量不能大于蜂群上限".into());
    }
    Ok(())
}
