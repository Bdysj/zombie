//! 动作附加层：预热只看当前模拟状态，命中只看已落地事件。没有定时器、
//! 第二次播放或独立的命中判定，取消动作和回放恢复时不会残留待发特效。
use super::*;
use sim::adapters;

fn playable_steps(cue: f32) -> i32 {
    (cue / *SPEED_OK.start()).floor() as i32
}

/// 太快时跳过一小段准备姿势；太慢时在开始姿势等待，不把命中点提前。
fn timing(cue: f32, steps: i32) -> (f32, f32) {
    let length = steps.min(playable_steps(cue)).max(1) as f32;
    let speed = (cue / length).clamp(*SPEED_OK.start(), *SPEED_OK.end());
    ((cue - speed * length).max(0.0), speed)
}

pub(super) fn play(p: &mut Playback, a: &Actor, clip: &str, steps: i32) -> bool {
    let Some(&cue) = a.kit.cues.hits.get(clip).and_then(|hits| hits.first()) else {
        return false;
    };
    let (frame, speed) = timing(cue as f32, steps);
    p.play_from(&a.kit, clip, frame, speed, 0.06)
}

pub(super) fn paused(p: &Playback, a: &Actor, u: Option<&sim::Unit>, freeze: bool) -> bool {
    let Some(u) = u else { return freeze };
    let left = match p.clip() {
        "attack" | "attack_right" => u.wind,
        "cast" => u.cast,
        _ => 0,
    };
    if left <= 0 {
        return freeze;
    }
    // 受击停顿不能拖慢已经确定的出手帧。
    a.kit
        .cues
        .hits
        .get(p.clip())
        .and_then(|hits| hits.first())
        .is_some_and(|cue| left > playable_steps(*cue as f32))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Style {
    Fire,
    Frost,
    Spark,
    Venom,
}

impl Style {
    fn of(r: &sim::Rules, k: Kind) -> Option<Self> {
        match adapters::get(r, k)?.style.as_str() {
            "fire" => Some(Self::Fire),
            "frost" => Some(Self::Frost),
            "spark" => Some(Self::Spark),
            "venom" => Some(Self::Venom),
            _ => None,
        }
    }

    fn color(self) -> LinearRgba {
        match self {
            Self::Fire => LinearRgba::rgb(1.65, 0.25, 0.025),
            Self::Frost => LinearRgba::rgb(0.23, 1.05, 1.6),
            Self::Spark => LinearRgba::rgb(1.45, 1.08, 0.13),
            Self::Venom => LinearRgba::rgb(0.48, 1.2, 0.065),
        }
    }
}

fn socket_names(k: Kind, star: u8) -> [&'static str; 3] {
    let mut names = [adapters::socket(k, star), "", ""];
    if matches!(
        k,
        Kind::Pea | Kind::Frost | Kind::MelonPult | Kind::PotatoMine
    ) {
        if (2..=4).contains(&star) {
            names[1] = "muzzle2";
        }
        if star == 4 {
            names[2] = "muzzle3";
        }
    }
    names
}

fn charging(u: &sim::Unit) -> bool {
    u.free() && u.hp > 0 && (u.wind > 0 || (u.star >= 3 && u.cast > 0))
}

/// 每帧读取骨架变换，继承镜像、左右手、升星和移动。额外喷口缺失则跳过。
pub(super) fn windups(
    b: &sim::Battle,
    r: &sim::Rules,
    bodies: &Bodies,
    actors: &Query<&Actor>,
    places: &Query<&GlobalTransform>,
    sparks: &mut Sparks,
) {
    if b.over || r.tactics.adapters.is_empty() {
        return;
    }
    for (n, u) in b.units.iter().enumerate().filter(|(_, u)| charging(u)) {
        let Some(style) = Style::of(r, u.kind) else {
            continue;
        };
        let Some(a) = bodies
            .by_key
            .get(&key_of(b, n))
            .and_then(|e| actors.get(*e).ok())
        else {
            continue;
        };
        let scale = STAR_SIZE[a.star as usize - 1];
        let intensity = 1.0 / (1.0 + (u.wind.max(u.cast) as f32) * 0.14);
        let socket = |name: &str| {
            a.sockets
                .get(name)
                .and_then(|e| places.get(*e).ok())
                .map(|t| t.translation())
        };
        for (i, name) in socket_names(u.kind, a.star)
            .into_iter()
            .enumerate()
            .filter(|(_, s)| !s.is_empty())
        {
            let Some(at) = socket(name).or_else(|| {
                if i == 0 {
                    socket("muzzle").or_else(|| socket("center"))
                } else {
                    None
                }
            }) else {
                continue;
            };
            sparks.now.push(Spark {
                at,
                size: (0.085 + 0.14 * intensity) * scale,
                color: style.color() * (0.5 + intensity),
                ..default()
            });
        }
    }
}

/// 贴着原弹道叠画短尾，不生成第二枚投射物。
pub(super) fn trail(r: &sim::Rules, k: Kind, star: u8, at: Vec3, dir: Vec3, sparks: &mut Sparks) {
    let Some(style) = Style::of(r, k) else { return };
    let size = 0.1 * STAR_SIZE[star as usize - 1];
    sparks.now.push(Spark {
        at: at - dir * size * 2.6,
        speed: dir,
        long: 3.5,
        size,
        color: style.color(),
        ..default()
    });
}

pub(super) fn contact(
    r: &sim::Rules,
    kind: Kind,
    star: u8,
    at: Vec3,
    sparks: &mut Sparks,
    debris: &mut Debris,
) {
    let Some(style) = Style::of(r, kind) else {
        return;
    };
    let k = STAR_SIZE[star as usize - 1];
    let color = style.color();
    let count = debris.spray(4 + star as usize);
    match style {
        Style::Fire => sparks.burst(
            at,
            Vec3::Y,
            count,
            0.6,
            Spark {
                speed: Vec3::Y * 2.4,
                fall: -1.3,
                life: 0.32,
                size: 0.115 * k,
                long: 1.7,
                color,
                ..default()
            },
        ),
        Style::Venom => sparks.burst(
            at,
            Vec3::Y * 0.7,
            count,
            1.1,
            Spark {
                speed: Vec3::Y * 0.85,
                drag: 2.8,
                life: 0.48,
                size: 0.095 * k,
                ball: true,
                color,
                ..default()
            },
        ),
        Style::Frost | Style::Spark => {
            for n in 0..count {
                let d = Vec2::from_angle(n as f32 * std::f32::consts::TAU / count as f32);
                let dir = Vec3::new(d.x, d.y, 0.0);
                let cold = style == Style::Frost;
                sparks.add(Spark {
                    at: at + dir * 0.08,
                    speed: dir * if cold { 1.25 } else { 3.5 },
                    life: if cold { 0.31 } else { 0.14 },
                    size: if cold { 0.065 } else { 0.035 } * k,
                    long: if cold { 2.2 } else { 5.5 },
                    solid: cold,
                    color,
                    ..default()
                });
            }
        }
    }
}

/// 即使只选择了额外伤害、不换原生配色，也能看到真实的二次命中路径。
pub(super) fn follow_up(r: &sim::Rules, kind: Kind, from: Vec2, at: Vec2, marks: &mut Marks) {
    // 预留地表绘制槽给技能预警，集火时只裁掉额外印记。
    if marks.0.len() >= 96 {
        return;
    }
    let color = Style::of(r, kind).map_or(LinearRgba::rgb(1.0, 0.76, 0.38), Style::color);
    if from != at {
        marks
            .0
            .push((Mark::Lane(from, at, 0.11, color), 0.18, 0.18));
    }
    marks
        .0
        .push((Mark::Ring(at, 0.37 * CELL, color), 0.23, 0.23));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn socket_plan_keeps_star_variants_and_alternating_gloves() {
        for k in [Kind::ChronoBloom, Kind::SnareVine, Kind::HiveTree, Kind::MirrorOrchid, Kind::VoidCap,
            Kind::StitchDoc, Kind::SwapMage, Kind::PuppetMaster, Kind::BlastEngineer, Kind::DirgeBard] {
            for star in 1..=5 {
                assert_eq!(socket_names(k, star), ["muzzle", "", ""]);
            }
        }
        assert_eq!(socket_names(Kind::Pea, 1), ["muzzle", "", ""]);
        assert_eq!(socket_names(Kind::Frost, 3), ["muzzle", "muzzle2", ""]);
        assert_eq!(socket_names(Kind::Pea, 4), ["muzzle", "muzzle2", "muzzle3"]);
        assert_eq!(socket_names(Kind::Pea, 5), ["muzzle_star5", "", ""]);
        assert_eq!(socket_names(Kind::FistRadish, 4), ["muzzle", "", ""]);
        assert_eq!(socket_names(Kind::MothCatcher, 5), ["netMouth", "", ""]);
    }

    #[test]
    fn windup_does_not_outlive_cancel_death_or_demotion() {
        let r = sim::Rules::default();
        let mut b = sim::Battle::new(
            &r,
            &sim::Setup {
                units: vec![sim::Spawn::new(Kind::FistRadish, 3, 1, 4)],
                ..default()
            },
        );
        b.units[0].wind = 5;
        assert!(charging(&b.units[0]));
        b.units[0].wind = 0;
        assert!(!charging(&b.units[0]));
        b.units[0].cast = 3;
        assert!(charging(&b.units[0]));
        b.restar(&r, 0, 2);
        assert!(!charging(&b.units[0]));
        b.units[0].wind = 2;
        b.units[0].hp = 0;
        assert!(!charging(&b.units[0]));
    }

    #[test]
    fn every_release_stays_on_cue_even_at_extreme_rates() {
        for hit in [
            6.0, 10.0, 12.0, 14.0, 15.0, 16.0, 17.0, 19.0, 22.0, 26.0, 100.0,
        ] {
            for steps in 1..=60 {
                let (start, speed) = timing(hit, steps);
                assert!(SPEED_OK.contains(&speed));
                let playing = (1..=steps)
                    .filter(|&left| left <= playable_steps(hit))
                    .count();
                assert!((start + speed * playing as f32 - hit).abs() < 0.0001);
            }
        }
    }

    #[test]
    fn follow_up_does_not_overflow_the_warning_budget() {
        let r = sim::Rules::default();
        let mut marks = Marks::default();
        follow_up(&r, Kind::Pea, Vec2::ZERO, Vec2::ZERO, &mut marks);
        assert!(matches!(marks.0[0].0, Mark::Ring(..)));
        follow_up(&r, Kind::Pea, Vec2::ZERO, Vec2::X, &mut marks);
        assert!(matches!(marks.0[1].0, Mark::Lane(..)));
        for _ in 0..100 {
            follow_up(&r, Kind::Pea, Vec2::ZERO, Vec2::X, &mut marks);
        }
        assert!(marks.0.len() <= 97);
    }

    #[test]
    fn visual_templates_have_distinct_colours_and_native_stays_silent() {
        let mut r = sim::Rules::default();
        assert!(Style::of(&r, Kind::Pea).is_none());
        r.tactics.adapters = adapters::factory();
        let mut colors = Vec::new();
        for k in [
            Kind::Pea,
            Kind::MothCatcher,
            Kind::FistRadish,
            Kind::FrostSmith,
        ] {
            let c = Style::of(&r, k).unwrap().color();
            assert!(!colors.contains(&c));
            colors.push(c);
        }
        assert!(Style::of(&r, Kind::Normal).is_none());
    }
}
