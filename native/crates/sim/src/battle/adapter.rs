//! 只在原生普攻命中时结算。所有追加都进同一批二次伤害，不再触发命中、反伤或职业被动。
use super::{Battle, Blow, Cause, Event};
use crate::{
    adapters,
    fx::{mc, pm},
    Rules,
};

impl Battle {
    pub(super) fn adapter_hit(
        &self,
        r: &Rules,
        b: &Blow,
        secondary: &mut Vec<Blow>,
        ev: &mut Vec<Event>,
    ) {
        if !matches!(b.cause, Cause::Shot | Cause::Lob | Cause::Melee) {
            return;
        }
        let owner = &self.units[b.by as usize];
        let Some(a) = adapters::get(r, owner.kind) else {
            return;
        };
        if a.power <= 0 || a.template == "native" {
            return;
        }
        let damage = pm(b.amount, a.power.min(500));
        if damage <= 0 {
            return;
        }
        let origin = self.units[b.to as usize].pos;
        let mut emit = |to: u16| {
            let at = self.units[to as usize].pos;
            // Status 保留伤害归属、护甲、护盾与战报，不叠专注、吸血、背刺或技能。
            secondary.push(Blow {
                by: b.by,
                to,
                amount: damage,
                dir: at.sub(origin),
                cause: Cause::Status,
            });
            ev.push(Event::AdapterHit {
                by: b.by,
                to,
                from: origin,
                at,
            });
        };
        if a.template == "impact" {
            if self.units[b.to as usize].hp > 0 {
                emit(b.to);
            }
            return;
        }
        let (radius, cap, pierce) = match a.template.as_str() {
            "splash" => (mc(1250), 3, false),
            "echo" => (mc(2500), 1, false),
            "pierce" if b.cause == Cause::Shot => (mc(2500), 1, true),
            _ => return,
        };
        let width = i64::from(mc(r.body)) * i64::from(b.dir.len());
        let mut targets: Vec<_> = self
            .foes(owner.side)
            .filter_map(|(n, foe)| {
                if n == b.to as usize
                    || foe.hp <= 0
                    || foe.buried()
                    || !foe.pos.within(origin, radius)
                {
                    return None;
                }
                let delta = foe.pos.sub(origin);
                if pierce && (delta.dot(b.dir) <= 0 || delta.cross(b.dir).abs() > width) {
                    return None;
                }
                Some((delta.len2(), n))
            })
            .collect();
        // 快照内单位序号是等距目标的稳定次序，不依赖客户端视角或散列表。
        targets.sort_unstable();
        for (_, n) in targets.into_iter().take(cap) {
            emit(n as u16);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        battle::{Input, Setup, Spawn},
        Kind, V2,
    };

    fn board(template: &str) -> (Rules, Battle) {
        let mut r = Rules::flat();
        let attacker = if template == "splash" {
            Kind::MelonPult
        } else {
            Kind::Pea
        };
        r.tactics.adapters = vec![adapters::Adapter {
            kind: attacker.id().into(),
            template: template.into(),
            power: 250,
            style: "native".into(),
        }];
        let mut units = vec![Spawn::new(attacker, 1, 1, 4)];
        units.extend((1..=5).map(|i| Spawn::new(Kind::Normal, 1, 1, i)));
        units.push(Spawn::new(Kind::Nut, 1, 2, 4));
        let mut b = Battle::new(
            &r,
            &Setup {
                units,
                ..Setup::default()
            },
        );
        for (u, (x, y)) in b.units.iter_mut().zip([
            (-2000, 0),
            (0, 0),
            (-600, 0),
            (0, 600),
            (1100, 0),
            (1200, 0),
            (300, 0),
        ]) {
            u.pos = V2::mc(4500 + x, 4500 + y);
        }
        (r, b)
    }

    fn hit() -> Blow {
        Blow {
            by: 0,
            to: 1,
            amount: 400,
            dir: V2::mc(1000, 0),
            cause: Cause::Shot,
        }
    }

    #[test]
    fn templates_bound_targets_and_break_distance_ties_by_unit() {
        for (template, expected) in [
            ("impact", vec![1]),
            ("pierce", vec![4]),
            ("splash", vec![2, 3, 4]),
            ("echo", vec![2]),
        ] {
            let (r, mut b) = board(template);
            adapters::check(&r.tactics.adapters).unwrap();
            let mut ev = vec![];
            let cause = if template == "splash" {
                Cause::Lob
            } else {
                Cause::Shot
            };
            b.land(&r, &[Blow { cause, ..hit() }], &mut ev);
            let extra = ev
                .iter()
                .filter_map(|e| match e {
                    Event::AdapterHit {
                        by: 0,
                        to,
                        from,
                        at,
                    } => {
                        assert_eq!((*from, *at), (b.units[1].pos, b.units[*to as usize].pos));
                        Some(*to)
                    }
                    _ => None,
                })
                .collect::<Vec<_>>();
            assert_eq!(extra, expected, "{template}");
            assert_eq!(b.units[0].dealt, 400 + 100 * expected.len() as i32);
            assert_eq!(b.units[0].focus_n, 0);
            assert_eq!(
                ev.iter()
                    .filter(|e| matches!(
                        e,
                        Event::Hit {
                            cause: Cause::Status,
                            ..
                        }
                    ))
                    .count(),
                expected.len()
            );
            assert_eq!(Battle::load(&b.save()).unwrap(), b);
        }
    }

    #[test]
    fn no_follow_up_from_skill_status_friendly_fire_or_cancelled_attack() {
        let (r, mut b) = board("impact");
        let mut ev = vec![];
        for cause in [Cause::Skill, Cause::Ult, Cause::Ram, Cause::Status] {
            b.land(&r, &[Blow { cause, ..hit() }], &mut ev);
        }
        b.land(&r, &[Blow { to: 6, ..hit() }], &mut ev);
        b.units[0].wind = 1;
        b.stun(&r, 0, 10, &mut ev);
        b.step(&r, &[Input::default(); 2], &mut ev);
        assert!(ev
            .iter()
            .any(|e| matches!(e, Event::AttackCancel { unit: 0 })));
        assert!(b.shots.is_empty());
        assert!(!ev.iter().any(|e| matches!(e, Event::AdapterHit { .. })));
    }

    #[test]
    fn projectile_waits_for_contact_and_replays_from_midflight() {
        let (r, mut b) = board("impact");
        b.units[0].wind = 1;
        b.units[0].target = 1;
        for u in &mut b.units[1..] {
            u.stun = 100;
        }
        let mut ev = vec![];
        b.step(&r, &[Input::default(); 2], &mut ev);
        assert!(ev
            .iter()
            .any(|e| matches!(e, Event::ShotFired { by: 0, .. })));
        assert!(!ev.iter().any(|e| matches!(e, Event::AdapterHit { .. })));
        assert_eq!(b.shots.len(), 1);
        let mut restored = Battle::load(&b.save()).unwrap();
        for _ in 0..30 {
            ev.clear();
            let mut replay = vec![];
            b.step(&r, &[Input::default(); 2], &mut ev);
            restored.step(&r, &[Input::default(); 2], &mut replay);
            assert_eq!(ev, replay);
            assert_eq!(b.hash(), restored.hash());
            let struck = ev.iter().find_map(|e| match e {
                Event::ShotGone { hit, .. } => *hit,
                _ => None,
            });
            let extras = ev
                .iter()
                .filter_map(|e| match e {
                    Event::AdapterHit { by: 0, to, .. } => Some(*to),
                    _ => None,
                })
                .collect::<Vec<_>>();
            assert_eq!(extras, struck.into_iter().collect::<Vec<_>>());
            if struck.is_some() {
                return;
            }
        }
        panic!("shot never landed");
    }

    #[test]
    fn impact_respects_shields_and_visual_only_preserves_baseline() {
        let (mut r, mut b) = board("impact");
        b.units[1].shield = 450;
        let mut base = b.clone();
        b.land(&r, &[hit()], &mut vec![]);
        assert_eq!(b.units[0].dealt, 50);
        assert_eq!(b.units[1].shield, 0);
        let mut visual = base.clone();
        r.tactics.adapters[0].power = 0;
        r.tactics.adapters[0].style = "venom".into();
        let mut ev = vec![];
        visual.land(&r, &[hit()], &mut ev);
        r.tactics.adapters.clear();
        let mut plain = vec![];
        base.land(&r, &[hit()], &mut plain);
        assert_eq!(base.save(), visual.save());
        assert_eq!(plain, ev);
    }
}
