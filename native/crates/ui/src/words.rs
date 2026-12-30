//! Every text about a character, in one place.
use sim::data::{Class, Kind};

/// The one line on the card, and what it is afraid of.
pub fn about(k: Kind) -> (&'static str, &'static str) {
    match k {
        Kind::ChronoBloom => ("回溯友军失去的生命", "持续施压，优先切断时序花"),
        Kind::SnareVine => ("埋设藤索，拖回越线敌人", "远程清场或霸体突进"),
        Kind::HiveTree => ("工蜂往返，蜂卫拦截来袭弹道", "近身压制蜂巢"),
        Kind::MirrorOrchid => ("镜片折射，镜面反射来弹", "近战贴身，错开镜阵"),
        Kind::VoidCap => ("友军受击蓄能，牵引周围敌人", "分散火力、绕后集火"),
        Kind::StitchDoc => ("收集残骸缝合友军", "开场优先击倒医生"),
        Kind::SwapMage => ("飞牌标记，交换战场位置", "分散站位，保护后排"),
        Kind::PuppetMaster => ("寄生积累，扰乱攻击目标", "及时净化或打断"),
        Kind::BlastEngineer => ("布设黏弹，连锁爆破", "分开部署，远离爆点"),
        Kind::DirgeBard => ("音浪打乱攻击节拍", "远程牵制，持续挂伤"),
        Kind::Pea => ("越打越疼", "分散站、厚前排"),
        Kind::Nut => ("拦住上下两行", "地下、天上来的"),
        Kind::Sunflower => ("给四周回血", "绕后"),
        Kind::Frost => ("打中就减速", "分散站"),
        Kind::LanternBerry => ("弹射火种，落地炸开", "用扑灯僵尸接住火种"),
        Kind::MothCatcher => ("挥网截火种，蓄能开盾", "多枚齐射、眩晕打断"),
        Kind::MelonPult => ("越过前排砸一片", "分散站"),
        Kind::PotatoMine => ("踩近就炸，再埋回去", "趁他晕在外面打"),
        Kind::Chomper => ("残血的一口吞掉", "趁他嚼的时候冲"),
        Kind::Normal => ("倒下再爬起", "拉开距离"),
        Kind::Buckethead => ("正面有铁甲", "从背后打"),
        Kind::Gargantuar => ("一锤砸一片", "分散站、拖住他"),
        Kind::Digger => ("钻到后排", "后排有护卫"),
        Kind::Charger => ("开场撞退人", "空着的行"),
        Kind::Newspaper => ("越挨打越疯", "别只打破报纸不打倒"),
        Kind::PrismLotus => ("棱镜光束穿透一整排", "分散站，避开同一直线"),
        Kind::ThornPod => ("受到近战攻击会反刺", "从远处打破刺壳"),
        Kind::MistBell => ("群体回血，蓄能解减速", "集火或绕后打铃兰"),
        Kind::LanternGuard => ("打中蓄盾，提灯护队友", "拉开阵型，集中破盾"),
        Kind::FrostSmith => ("冰锤减速，蓄能碎冰", "分散站，及时解除减速"),
        Kind::BellRunner => ("跑得快，第三下翻倍", "用前排拦住他"),
        Kind::StormIris => ("雷击会跳到附近敌人", "分开站，别让雷串起来"),
        Kind::FistRadish => ("拳头碎甲，蓄力打晕", "远程集火、绕开拳头"),
        Kind::DrumZombie => ("鼓震伤敌，蓄能护队友", "分隔阵型，先打鼓手"),
        Kind::SickleZombie => ("月镰横扫，伤敌回血", "用护甲挡，别挤在一起"),
        Kind::Catapult => ("隔阵投棺，落单后推进", "先清护卫，逼它接近"),
        _ => ("", ""),
    }
}

pub fn icon(c: Class) -> &'static str {
    match c {
        Class::Flank => "atk-backline",
        Class::Support => "atk-support",
        Class::Direct => "atk-direct",
        Class::Lob => "atk-lob",
        Class::Bomb => "atk-ambush",
        _ => "atk-melee",
    }
}

/// What the hand does during the ultimate.
pub fn ult(k: Kind) -> &'static str {
    match k {
        Kind::ChronoBloom => "指向友军，展开回溯领域",
        Kind::SnareVine => "选定区域，藤墙封路",
        Kind::HiveTree => "指向蜂群围攻区域",
        Kind::MirrorOrchid => "拖动镜阵，反射来弹",
        Kind::VoidCap => "拖动黑洞，牵引引爆",
        Kind::StitchDoc => "收集残骸，在身边拼起巨兽",
        Kind::SwapMage => "指向换位舞台",
        Kind::PuppetMaster => "选定区域，操控敌军攻击",
        Kind::BlastEngineer => "指定爆破无人机投弹区",
        Kind::DirgeBard => "选定区域，释放节拍领域",
        Kind::Pea => "按住，扫",
        Kind::LanternBerry => "拖动落点，连降火雨",
        Kind::MothCatcher => "指哪扫哪，连扫六次",
        Kind::PrismLotus => "转动棱镜，扫穿整排",
        Kind::ThornPod => "拖动刺阵，给自己护盾",
        Kind::MistBell => "拖动雾团，给队友治疗",
        Kind::LanternGuard => "灯阵护友，灼烧敌人",
        Kind::FrostSmith => "拖动落冰，冻慢敌人",
        Kind::BellRunner => "指向敌群，连环鸣铃",
        Kind::StormIris => "指向敌人，连锁落雷",
        Kind::FistRadish => "移动落点，九连重拳",
        Kind::DrumZombie => "鼓阵护友，震伤敌人",
        Kind::SickleZombie => "拖动月镰，横扫吸血",
        Kind::MelonPult => "按住，指落点",
        Kind::Gargantuar => "指方向，敲三下",
        Kind::Charger => "往后拉，松手",
        Kind::Frost => "点谁谁碎",
        Kind::Buckethead => "扣住，左右晃",
        Kind::Nut => "按住，滚过去",
        Kind::Sunflower => "按住，拖光柱",
        Kind::PotatoMine => "憋一口气，跳过去砸",
        Kind::Chomper => "指方向，全吸进嘴",
        Kind::Digger => "按住，钻地走",
        Kind::Normal => "按住，骑床碾人",
        Kind::Newspaper => "指哪，纸刃飞哪",
        Kind::Catapult => "指哪，棺材一路砸到哪",
        _ => "登顶",
    }
}
