//! 契约与卡牌分流。每夜只在双方都已结算后报价；一方确认时不再改变另一方的选项。
use super::{Deny, Match, Player};
use crate::{rng::Rng, tactics::Pact, Rules, Side};

const NIGHTS: [u8; 3] = [2, 5, 8];
const SLOTS: usize = 3;
const MAX_PACTS: usize = 64;

fn eligible(p: &Player, pact: &Pact, all: &[Pact], night: u8) -> bool {
    let side = match p.side { Side::Plants => "plants", Side::Zombies => "zombies" };
    pact.enabled && pact.from <= night && pact.weight > 0 && (1..=3).contains(&pact.rarity)
        && (pact.side == "both" || pact.side == side)
        && p.pacts.iter().all(|&i| all.get(i as usize).is_some_and(|old| {
            old.id != pact.id && !old.exclude.contains(&pact.id) && !pact.exclude.contains(&old.id)
        }))
}

/// 零权重永不入选；总权重为零时不消耗随机数。
fn weighted(rng: &mut Rng, weights: &[usize]) -> Option<usize> {
    let total = weights.iter().sum();
    if total == 0 { return None; }
    let mut n = rng.below(total);
    weights.iter().position(|&w| {
        if n < w { return true; }
        n -= w;
        false
    })
}

impl Match {
    pub(super) fn offer_pacts(&mut self, r: &Rules) {
        for p in &mut self.players { p.pact_offers.clear(); }
        let all = &r.tactics.pacts;
        if all.is_empty() || !NIGHTS.contains(&self.night) { return; }
        let mut pools = self.players.each_ref().map(|p| {
            all.iter().take(MAX_PACTS).enumerate().filter(|(_, x)| eligible(p, x, all, self.night))
                .map(|(i, _)| i as u8).collect::<Vec<_>>()
        });
        let mut shared = Rng::new(self.pact_seed ^ 0x7061_6374_0000_0000 ^ (u64::from(self.night) << 24));
        let mut dice = [Rng::new(shared.next()), Rng::new(shared.next())];
        for _ in 0..SLOTS {
            // 每槽优先取双方都有的稀有度。取较小权重，避免某一方的专属池主导整轮。
            let totals = pools.each_ref().map(|pool| {
                let mut weights = [0usize; 3];
                for &id in pool {
                    let x = &all[id as usize];
                    weights[x.rarity as usize - 1] += x.weight as usize;
                }
                weights
            });
            let common = [0, 1, 2].map(|i| totals[0][i].min(totals[1][i]));
            let tier = weighted(&mut shared, &common).map(|i| i as u8 + 1);
            let first = shared.below(2);
            let mut previous = None;
            for i in [first, 1 - first] {
                let mut weights: Vec<_> = pools[i].iter().map(|&id| {
                    let x = &all[id as usize];
                    if tier.is_none_or(|t| t == x.rarity) { x.weight as usize } else { 0 }
                }).collect();
                // 同档有其他备选时，尽量不让另一方出现完全相同的槽位。
                if weights.iter().filter(|&&w| w > 0).count() > 1 {
                    if let Some(k) = pools[i].iter().position(|&id| Some(id) == previous) { weights[k] = 0; }
                }
                if let Some(k) = weighted(&mut dice[i], &weights) {
                    let id = pools[i].remove(k);
                    self.players[i].pact_offers.push(id);
                    previous = Some(id);
                }
            }
        }
    }
}

impl Player {
    /// 存档只保留索引。每个已选或待选索引最多出现一次，避免坏档让机器人重复签约。
    pub(super) fn valid_pacts(&self) -> bool {
        let pending = !self.pact_offers.is_empty();
        if self.pact_offers.len() > SLOTS || self.pacts.len() + usize::from(pending) > NIGHTS.len() {
            return false;
        }
        let mut used = [false; MAX_PACTS];
        self.pacts.iter().chain(&self.pact_offers).all(|&id| {
            used.get_mut(id as usize).is_some_and(|seen| !std::mem::replace(seen, true))
        })
    }

    pub(super) fn pick_pact(&mut self, index: u8) -> Result<(), Deny> {
        if self.pact_offers.is_empty() || self.pacts.len() >= NIGHTS.len() { return Err(Deny::NotNow); }
        let &id = self.pact_offers.get(index as usize).ok_or(Deny::NoSuchCard)?;
        self.pacts.push(id);
        self.pact_offers.clear();
        Ok(())
    }

    /// 旧版命令或倒计时结束：只有正常确认的路径才能兜底，拒绝的命令不消耗报价。
    pub(super) fn default_pact(&mut self) {
        if !self.pact_offers.is_empty() { let _ = self.pick_pact(0); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Battle, Input, Kind, Phase, bots::planner::Bot, game::{Cmd, Deck, Mode}, tactics::Config};

    fn start(r: &Rules, seed: u64) -> Match {
        Match::new(r, seed, Deck::garden(Kind::Pea, Kind::Charger), Mode::ONLINE, &mut vec![])
    }

    #[test]
    fn paired_tiers_never_touch_the_card_stream() {
        let r = Config::factory().rules().unwrap();
        let mut plain = r.clone();
        plain.tactics.pacts.clear();
        for seed in 0..128 {
            let mut m = start(&r, seed);
            let mut base = start(&plain, seed);
            for night in 1..=9 {
                if night > 1 {
                    m.begin_night(&r, &mut vec![]);
                    base.begin_night(&plain, &mut vec![]);
                }
                for (p, reference) in m.players.iter().zip(&base.players) {
                    assert_eq!((&p.hand, &p.shown, p.rng), (&reference.hand, &reference.shown, reference.rng));
                    assert!(reference.pact_offers.is_empty());
                    assert_eq!(p.pact_offers.len(), if matches!(night, 2 | 5 | 8) { 3 } else { 0 });
                    for (k, &id) in p.pact_offers.iter().enumerate() {
                        assert!(!p.pact_offers[..k].contains(&id));
                        assert!(!p.pacts.contains(&id));
                        let x = &r.tactics.pacts[id as usize];
                        assert!(x.enabled && x.from <= night);
                        assert!(p.pacts.iter().all(|&i| {
                            let y = &r.tactics.pacts[i as usize];
                            !x.exclude.contains(&y.id) && !y.exclude.contains(&x.id)
                        }));
                    }
                }
                let [a, b] = m.players.each_ref().map(|p| &p.pact_offers);
                for (&i, &j) in a.iter().zip(b) {
                    assert_eq!(r.tactics.pacts[i as usize].rarity, r.tactics.pacts[j as usize].rarity);
                }
                if night == 2 { assert_ne!(a, b); }
                if !a.is_empty() {
                    for side in Side::BOTH {
                        m.command(&r, side, Cmd::Pact { index: side.i() as u8 }, &mut vec![]).unwrap();
                    }
                }
            }
            assert!(m.players.iter().all(|p| p.pacts.len() == 3));
        }
    }

    #[test]
    fn short_pools_honor_side_unlock_and_either_direction_of_exclusion() {
        let mut r = Config::factory().rules().unwrap();
        let pool = &mut r.tactics.pacts;
        pool.truncate(5);
        pool[0].exclude = vec![pool[1].id.clone()];
        pool[1].exclude.clear();
        pool[2].enabled = false;
        pool[3].side = "plants".into();
        pool[4].from = 8;
        let mut m = start(&r, 7);
        m.players[0].pacts.push(0);
        m.players[1].pacts.push(1);
        m.night = 5;
        m.offer_pacts(&r);
        assert_eq!(m.players[0].pact_offers, [3]);
        assert!(m.players[1].pact_offers.is_empty());
        assert_eq!(m.check(&r, Side::Plants, Cmd::Pact { index: 1 }), Err(Deny::NoSuchCard));
        assert_eq!(m.check(&r, Side::Zombies, Cmd::Pact { index: 0 }), Err(Deny::NotNow));
        m.night = 8;
        m.offer_pacts(&r);
        assert_eq!(m.players[1].pact_offers, [4]);
        assert_eq!(m.players[0].pact_offers.len(), 2);
    }

    #[test]
    fn pact_commands_are_atomic_and_survive_replay_and_timeout() {
        let r = Config::factory().rules().unwrap();
        let mut m = start(&r, 9);
        m.begin_night(&r, &mut vec![]);
        let before = m.clone();
        let side = Side::Plants;
        for bad in [Cmd::Pact { index: 3 }, Cmd::Pact { index: 255 }, Cmd::Keep { a: 1, b: 1 }, Cmd::Ready] {
            assert!(m.command(&r, side, bad, &mut vec![]).is_err());
            assert_eq!(m, before);
        }
        let mut replay = Match::load(&m.save()).unwrap();
        for (game, order) in [(&mut m, Side::BOTH), (&mut replay, [Side::Zombies, side])] {
            for s in order {
                let pick = Cmd::Pact { index: 2 };
                assert_eq!(game.check(&r, s, pick), Ok(0));
                game.command(&r, s, pick, &mut vec![]).unwrap();
                assert_eq!(game.command(&r, s, pick, &mut vec![]), Err(Deny::NotNow));
                assert_eq!(game.check(&r, s, Cmd::Undo), Err(Deny::NothingToUndo));
                let p = &game.players[s.i()];
                assert!(p.pact_offers.is_empty());
                assert_eq!(p.pacts, [before.players[s.i()].pact_offers[2]]);
                assert_eq!(p.shown, before.players[s.i()].shown);
            }
        }
        assert_eq!(m.hash(), replay.hash());
        let mut expired = before.clone();
        expired.time = [0; 2];
        expired.reserve = [0; 2];
        expired.step(&r, &[Input::default(); 2], &mut vec![]);
        assert_eq!(expired.phase, Phase::Reveal);
        for (p, prev) in expired.players.iter().zip(&before.players) {
            assert!(p.ready && p.shown.is_empty() && p.pact_offers.is_empty());
            assert_eq!(p.pacts, [prev.pact_offers[0]]);
        }
        for cmd in [Cmd::Draft { mask: 0 }, Cmd::Keep { a: 0, b: 2 }, Cmd::Ready] {
            let mut old = before.clone();
            if cmd == Cmd::Ready { old.players[0].shown.clear(); }
            old.command(&r, side, cmd, &mut vec![]).unwrap();
            assert_eq!(old.players[0].pacts, expired.players[0].pacts);
        }
    }

    #[test]
    fn save_rejects_duplicate_and_out_of_bounds_pacts() {
        let r = Config::factory().rules().unwrap();
        let mut game = start(&r, 5);
        game.begin_night(&r, &mut vec![]);
        let id = game.players[0].pact_offers[0];
        for invalid in [vec![id, id], vec![64], vec![1, 2, 3, 4]] {
            game.players[0].pact_offers = invalid;
            assert!(Match::load(&game.save()).is_none());
        }
    }

    #[test]
    fn bot_choices_reach_the_real_fight_and_save() {
        let r = Config::factory().rules().unwrap();
        let mut m = start(&r, 27);
        let mut rng = Rng::new(88);
        for s in Side::BOTH { Bot::Placer.plan(&r, &mut m, s, &mut rng, &mut vec![]); }
        m.seen = m.players.each_ref().map(|p| p.units.clone());
        assert!(m.seen.iter().all(|units| !units.is_empty()));
        m.begin_night(&r, &mut vec![]);
        for s in Side::BOTH { Bot::Placer.plan(&r, &mut m, s, &mut rng, &mut vec![]); }
        assert!(m.players.iter().all(|p| p.pacts.len() == 1 && p.ready && p.pact_offers.is_empty()));
        let mut expected = Battle::new(&r, &m.setup());
        expected.bind_pacts(&r, m.pact_picks());
        for _ in 0..=r.reveal { m.step(&r, &[Input::default(); 2], &mut vec![]); }
        assert_eq!(m.phase, Phase::Fight);
        assert_eq!(m.battle.as_ref(), Some(&expected));
        m.step(&r, &[Input::default(); 2], &mut vec![]);
        assert_eq!(Match::load(&m.save()), Some(m));
    }
}
