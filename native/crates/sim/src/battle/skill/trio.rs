//! Abilities of the two trios. Positions and damage are simulation units; no
//! visual effect, network packet or wall clock participates in hit detection.
use super::super::{Battle, Blow, Cause, Event};
use crate::data::{Rules, Trait};
use crate::fx::{V2, mc, pm, sweep};

impl Battle {
    pub(crate) fn mist_target(&self, i: usize, reach: i32) -> Option<V2> {
        let u = &self.units[i];
        self.friends(u.side)
            .filter(|(_, f)| f.hp > 0 && f.hp < f.max_hp && f.pos.within(u.pos, reach))
            .min_by_key(|(n, f)| (f.hp as i64 * 1000 / f.max_hp.max(1) as i64, *n))
            .map(|(_, f)| f.pos)
    }

    pub(crate) fn trio_action(
        &mut self,
        r: &Rules,
        i: usize,
        aim: V2,
        cause: Cause,
        blows: &mut Vec<Blow>,
        ev: &mut Vec<Event>,
    ) {
        let u = &self.units[i];
        let (from, by, side, kind, star) = (u.pos, i as u16, u.side, u.kind, u.star);
        let (skill, big) = (cause == Cause::Skill, cause == Cause::Ult);
        let rank = i32::from(star.saturating_sub(3));
        let power = if big {
            self.power(r, i)
        } else if skill {
            pm(u.atk, r.skill_power[kind as usize])
        } else {
            u.atk
        };
        let pulse = |at, radius| Event::StormPulse {
            unit: by,
            from,
            at,
            radius: mc(radius),
            cause,
        };
        let blow = |to: usize, amount, at: V2| Blow {
            by,
            to: to as u16,
            amount,
            dir: at.sub(from),
            cause,
        };
        let def = r.unit(kind);
        match def.special {
            Trait::Prism => {
                let direction = if aim == from {
                    V2::new(side.forward(), 0)
                } else {
                    aim.sub(from)
                };
                let path = direction.with_len(mc(if big {
                    crate::board::BOARD_REACH / mc(1)
                } else if skill {
                    7200
                } else {
                    def.range
                }));
                let width = mc(if big {
                    620
                } else if skill {
                    500
                } else {
                    300
                });
                let mut line: Vec<_> = self
                    .foes(side)
                    .filter_map(|(n, f)| sweep(from, path, f.pos, width).map(|t| (t, n)))
                    .collect();
                line.sort_unstable();
                let mut damage = if big {
                    pm(power, 460)
                } else if skill {
                    pm(power, 1500 + rank * 100)
                } else {
                    power
                };
                for (_, n) in line {
                    blows.push(blow(n, damage, self.units[n].pos));
                    damage = pm(damage, if big || skill { 900 } else { 710 });
                }
                ev.push(pulse(from.add(path), 0));
            }
            Trait::Mist => {
                // A rooted healer never has to find an enemy to heal its team.
                let at = if big {
                    aim
                } else if skill && from.within(aim, mc(3500)) {
                    aim
                } else {
                    from
                };
                let radius = if big {
                    1900
                } else if skill {
                    1700
                } else {
                    def.range
                };
                let share = if big {
                    65
                } else if skill {
                    165 + 25 * rank
                } else {
                    65
                };
                let mut healed = 0;
                let healing = self.units[i].mods.healing;
                for (n, f) in self.units.iter_mut().enumerate().filter(|(_, f)| {
                    f.side == side && f.up() && f.hp > 0 && f.pos.within(at, mc(radius))
                }) {
                    let got = f.recover(pm(f.max_hp, share), healing).min(f.max_hp - f.hp).max(0);
                    if got > 0 {
                        healed += got;
                        f.hp += got;
                        ev.push(Event::Heal {
                            by,
                            to: n as u16,
                            amount: got,
                        });
                    }
                    if skill || big {
                        (f.slow_t, f.slow) = (0, 0);
                    }
                }
                self.units[i].healed += healed;
                ev.push(pulse(at, radius));
            }
            Trait::Thorns => {
                let at = if big {
                    aim
                } else if skill {
                    from
                } else {
                    aim
                };
                let radius = if big {
                    1550
                } else if skill {
                    2100
                } else {
                    0
                };
                if skill || big {
                    let u = &mut self.units[i];
                    u.shield = u
                        .shield
                        .max(pm(u.max_hp, if big { 90 } else { 170 + 30 * rank }));
                    u.shield_t = u.shield_t.max(if big { 45 } else { 90 });
                    ev.push(Event::Shielded {
                        unit: by,
                        amount: u.shield,
                    });
                }
                let damage = if big { pm(power, 520) } else { power };
                for (n, f) in self
                    .foes(side)
                    .filter(|(_, f)| f.pos.within(at, mc(radius)))
                {
                    blows.push(blow(n, damage, f.pos));
                }
                ev.push(pulse(at, radius));
            }
            Trait::Beacon => {
                let at = if big {
                    aim
                } else if skill {
                    from
                } else {
                    aim
                };
                let radius = if big {
                    1750
                } else if skill {
                    2300
                } else {
                    0
                };
                // Ordinary hits charge the lantern. A cast also covers nearby allies.
                for (n, f) in self.units.iter_mut().enumerate().filter(|(n, f)| {
                    f.side == side
                        && f.up()
                        && (*n == i || ((skill || big) && f.pos.within(at, mc(radius))))
                }) {
                    let cap = pm(f.max_hp, if skill { 230 + 30 * rank } else { 150 });
                    let strength = if skill {
                        cap
                    } else {
                        (f.shield + pm(f.max_hp, 45)).min(cap)
                    };
                    if strength > f.shield {
                        f.shield = strength;
                        f.shield_t = f.shield_t.max(75);
                        ev.push(Event::Shielded {
                            unit: n as u16,
                            amount: strength,
                        });
                    }
                }
                for (n, f) in self
                    .foes(side)
                    .filter(|(_, f)| f.pos.within(at, mc(radius)))
                {
                    blows.push(blow(n, if big { pm(power, 410) } else { power }, f.pos));
                }
                ev.push(pulse(at, radius));
            }
            Trait::IceMaul => {
                let at = if big {
                    aim
                } else if skill {
                    from
                } else {
                    aim
                };
                let radius = if big {
                    1600
                } else if skill {
                    2100
                } else {
                    850
                };
                for (n, f) in self
                    .units
                    .iter_mut()
                    .enumerate()
                    .filter(|(_, f)| f.side != side && f.up() && f.pos.within(at, mc(radius)))
                {
                    let chilled = f.slow_t > 0;
                    let damage = if big {
                        pm(power, 450)
                    } else if skill && chilled {
                        pm(power, 1600)
                    } else if !skill && f.pos != aim {
                        pm(power, 500)
                    } else {
                        power
                    };
                    blows.push(blow(n, damage, f.pos));
                    if f.unstoppable() { continue; }
                    let slow = if big || skill { 450 } else { 230 };
                    f.slow = if chilled { f.slow.max(slow) } else { slow };
                    f.slow_t = f.slow_t.max(if skill { 75 } else { 42 });
                    ev.push(Event::Chilled {
                        unit: n as u16,
                        steps: f.slow_t,
                    });
                }
                ev.push(pulse(at, radius));
            }
            Trait::Express => {
                let u = &mut self.units[i];
                if !skill && !big {
                    u.focus_n = (u.focus_n + 1) % 3;
                }
                let charged = u.focus_n == 0;
                let radius = if big {
                    1200
                } else if skill {
                    1450
                } else if charged {
                    1100
                } else {
                    0
                };
                let at = if !big && !from.within(aim, mc(2100)) {
                    from.add(aim.sub(from).with_len(mc(2100)))
                } else {
                    aim
                };
                let damage = if big {
                    pm(power, 620)
                } else if skill {
                    pm(power, 1750 + 150 * rank)
                } else if charged {
                    pm(power, 2000)
                } else {
                    power
                };
                for (n, f) in self
                    .foes(side)
                    .filter(|(_, f)| f.pos.within(at, mc(radius)))
                {
                    blows.push(blow(n, damage, f.pos));
                }
                ev.push(pulse(at, radius));
            }
            _ => unreachable!("not a trio fighter"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Input, Kind, Kind::*, Setup, Spawn};
    const SIX: [Kind; 6] = [
        PrismLotus,
        ThornPod,
        MistBell,
        LanternGuard,
        FrostSmith,
        BellRunner,
    ];

    fn field(k: Kind, star: u8) -> (Rules, Battle) {
        let r = Rules {
            lit_rate: 1000,
            lit_guard: 1000,
            ..Rules::flat()
        };
        let foe = if k.side() == crate::Side::Plants {
            Normal
        } else {
            Nut
        };
        let units = vec![Spawn::new(k, star, 1, 4), Spawn::new(foe, 1, 1, 4)];
        let mut b = Battle::new(
            &r,
            &Setup {
                units,
                side_towers: [2, 2],
                ..Setup::default()
            },
        );
        b.units[0].ult = -1;
        b.units[1].stun = 450;
        b.units[1].hp = 1_000_000;
        if k == MistBell {
            b.units[0].hp /= 2;
        }
        (r, b)
    }

    fn run(r: &Rules, b: &mut Battle, n: i32) -> Vec<Event> {
        let mut ev = vec![];
        for _ in 0..n {
            b.step(r, &[Input::default(); 2], &mut ev);
        }
        ev
    }

    #[test]
    fn all_six_attack_and_cast_on_the_clip_frame() {
        for k in SIX {
            for skill in [false, true] {
                let (r, mut b) = field(k, if skill { 3 } else { 1 });
                if skill {
                    b.units[0].energy = r.energy_full;
                }
                let ev = run(&r, &mut b, if skill { 15 } else { 12 });
                assert!(!ev.iter().any(|e| matches!(e, Event::StormPulse { .. })));
                let mut peer = Battle::load(&b.save()).unwrap();
                let ev = run(&r, &mut b, 1);
                assert_eq!(ev, run(&r, &mut peer, 1));
                assert_eq!(b, peer);
                assert!(ev.iter().any(|e| matches!(e, Event::StormPulse { unit: 0, cause, .. } if (*cause == Cause::Skill) == skill)), "{k:?} skill={skill} {ev:?}");
                if k == MistBell {
                    assert!(ev.iter().any(|e| matches!(e, Event::Heal { by: 0, .. })));
                } else {
                    assert!(
                        ev.iter()
                            .any(|e| matches!(e, Event::Hit { by: 0, to: 1, .. })),
                        "{k:?}"
                    );
                }
                if k == LanternGuard || (skill && k == ThornPod) {
                    assert!(b.units[0].shield > 0);
                }
                if k == FrostSmith {
                    assert!(b.units[1].slow_t > 0);
                }
            }
        }
    }

    #[test]
    fn six_ultimates_follow_both_sides_and_finish_after_three_loops() {
        for k in SIX {
            for automatic in [false, true] {
                let (r, mut b) = field(k, 5);
                let mut hands = [Input::default(); 2];
                if !automatic {
                    hands[k.side().i()].mouse = Some(b.units[usize::from(k != MistBell)].pos);
                }
                b.units[0].ult = 0;
                let mut ev = vec![];
                for _ in 0..r.ult_intro + 92 {
                    b.step(&r, &hands, &mut ev);
                }
                assert_eq!(
                    ev.iter()
                        .filter(|e| matches!(
                            e,
                            Event::StormPulse {
                                unit: 0,
                                cause: Cause::Ult,
                                ..
                            }
                        ))
                        .count(),
                    9,
                    "{k:?}"
                );
                if k == MistBell {
                    assert!(ev.iter().any(|e| matches!(e, Event::Heal { by: 0, .. })));
                } else {
                    assert_eq!(
                        ev.iter()
                            .filter(|e| matches!(
                                e,
                                Event::Hit {
                                    by: 0,
                                    cause: Cause::Ult,
                                    ..
                                }
                            ))
                            .count(),
                        9,
                        "{k:?}"
                    );
                }
                assert!(!b.units[0].in_ult);
            }
        }
    }

    #[test]
    fn prism_pierces_in_order_but_spares_the_adjacent_row() {
        let (r, mut b) = field(PrismLotus, 1);
        let front = b.units[1].pos;
        for y in [0, 1000] {
            let id = b.join(
                &r,
                &Spawn::new(Normal, 1, 2, 4),
                front.add(V2::mc(1000, y)),
                &mut vec![],
            );
            b.units[id as usize].stun = 100;
        }
        let ev = run(&r, &mut b, 13);
        let hits: Vec<_> = ev
            .iter()
            .filter_map(|e| {
                if let Event::Hit {
                    by: 0, to, lost, ..
                } = e
                {
                    Some((*to, *lost))
                } else {
                    None
                }
            })
            .collect();
        assert_eq!(hits, [(1, b.units[0].atk), (2, pm(b.units[0].atk, 710))]);
    }

    #[test]
    fn thorns_respond_to_melee_but_not_shots_or_shielded_damage() {
        for (cause, shield, reflects) in [
            (Cause::Melee, 0, true),
            (Cause::Melee, 1000, false),
            (Cause::Shot, 0, false),
        ] {
            let (r, mut b) = field(ThornPod, 1);
            b.units[0].shield = shield;
            let hp = b.units[1].hp;
            b.land(
                &r,
                &[Blow {
                    by: 1,
                    to: 0,
                    amount: 500,
                    dir: V2::new(-1, 0),
                    cause,
                }],
                &mut vec![],
            );
            assert_eq!(hp - b.units[1].hp, if reflects { 150 } else { 0 });
        }
    }

    #[test]
    fn third_delivery_hits_twice_as_hard_then_resets() {
        let (r, mut b) = field(BellRunner, 1);
        let base = b.units[0].atk;
        let hits: Vec<_> = run(&r, &mut b, 104)
            .iter()
            .filter_map(|e| match e {
                Event::Hit { by: 0, lost, .. } => Some(*lost),
                _ => None,
            })
            .collect();
        assert_eq!(hits, [base, base, base * 2, base]);
    }

    #[test]
    fn mist_restores_only_friends_and_removes_their_slow() {
        let (r, mut b) = field(MistBell, 3);
        let at = b.units[0].pos;
        b.join(
            &r,
            &Spawn::new(Nut, 1, 2, 4),
            at.sub(V2::mc(1000, 0)),
            &mut vec![],
        );
        for u in &mut b.units {
            u.hp = 100;
            u.slow = 300;
            u.slow_t = 90;
        }
        b.trio_action(&r, 0, at, Cause::Skill, &mut vec![], &mut vec![]);
        for n in [0, 2] {
            assert!(b.units[n].hp > 100 && b.units[n].slow_t == 0);
        }
        assert_eq!((b.units[1].hp, b.units[1].slow_t), (100, 90));
    }
}
