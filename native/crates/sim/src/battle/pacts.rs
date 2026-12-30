//! 夜幕契约：阶段以战斗已完成帧数为唯一时钟。
use super::{Battle, Event, Rules, Side};
use crate::{codec_struct, fx::{pm, HP}, tactics::{Effect, Pact, Stage, STATUS_IDS}};

#[cfg(test)]
mod tests;

/// 同属性先加算再限幅；与羁绊和模板独立，换段不反推旧数值。
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(super) struct Boost {
    pub damage: i32,
    pub haste: i32,
    pub guard: i32,
    pub speed: i32,
    pub healing: i32,
}
codec_struct!(Boost { damage, haste, guard, speed, healing });

impl Boost {
    fn add(&mut self, effect: &Effect) {
        let slot = match effect.kind.as_str() {
            "damage" => &mut self.damage,
            "haste" => &mut self.haste,
            "guard" => &mut self.guard,
            "speed" => &mut self.speed,
            "healing" => &mut self.healing,
            _ => return,
        };
        *slot = slot.saturating_add(effect.value);
    }

    fn limit(&mut self) {
        for v in [&mut self.damage, &mut self.haste, &mut self.guard, &mut self.speed, &mut self.healing] {
            *v = (*v).clamp(-900, 1000);
        }
    }
}

/// 段区间左闭右开。用上一帧求到期项，避免漏掉恰在换段时刻的末跳。
fn stage_at(pact: &Pact, mut tick: i32) -> Option<(&Stage, i32)> {
    if !pact.enabled || tick < 0 { return None; }
    for stage in &pact.stages {
        if stage.duration == 0 || tick < stage.duration { return Some((stage, tick)); }
        tick -= stage.duration;
    }
    None
}

impl Battle {
    /// 每夜建场后、首帧前绑定双方已选的契约，不改变开战种子。
    pub fn bind_pacts(&mut self, r: &Rules, picks: [Vec<u8>; 2]) {
        if self.tick != 0 || self.over { return; }
        self.pacts = Default::default();
        for (side, ids) in Side::BOTH.into_iter().zip(picks) {
            let team = if side == Side::Plants { "plants" } else { "zombies" };
            let accepted = &mut self.pacts[side.i()];
            for id in ids {
                let Some(p) = r.tactics.pacts.get(id as usize) else { continue };
                if p.enabled && (p.side == "both" || p.side == team) && !accepted.contains(&id) {
                    accepted.push(id);
                }
            }
        }
        self.pact_due = if self.pacts.iter().all(Vec::is_empty) { i32::MAX } else { 0 };
    }

    /// 仅在首帧、周期或段边界唤醒。先用旧属性结算所有末跳，再整体
    /// 替换双方的属性，最后按选取顺序和配置顺序执行入段项。
    pub(super) fn advance_pacts(&mut self, r: &Rules, ev: &mut Vec<Event>) {
        let now = self.tick;
        let mut next = i32::MAX;
        let mut boosts = [Boost::default(); 2];
        for side in Side::BOTH {
            let s = side.i();
            for i in 0..self.pacts[s].len() {
                let Some(p) = r.tactics.pacts.get(self.pacts[s][i] as usize) else { continue };
                if let Some((stage, age)) = stage_at(p, now - 1) {
                    for e in &stage.effects {
                        if e.every > 0 && (age + 1) % e.every == 0 {
                            self.pact_pulse(r, side, e, ev);
                        }
                    }
                }
                let Some((stage, age)) = stage_at(p, now) else { continue };
                if stage.duration > 0 { next = next.min(now.saturating_add(stage.duration - age)); }
                for e in &stage.effects {
                    boosts[s].add(e);
                    if e.every > 0 { next = next.min(now.saturating_add(e.every - age % e.every)); }
                }
            }
            boosts[s].limit();
        }
        self.pact_due = next;
        // lineup 固定为开战编制，后续 join 的援军、召唤物不参与。
        for u in self.units.iter_mut().take(self.lineup.len()) {
            u.pact = boosts[u.side.i()];
        }
        for side in Side::BOTH {
            for i in 0..self.pacts[side.i()].len() {
                let Some(p) = r.tactics.pacts.get(self.pacts[side.i()][i] as usize) else { continue };
                let Some((stage, 0)) = stage_at(p, now) else { continue };
                for e in &stage.effects {
                    if e.every == 0 { self.pact_pulse(r, side, e, ev); }
                }
            }
        }
    }

    fn pact_pulse(&mut self, r: &Rules, side: Side, e: &Effect, ev: &mut Vec<Event>) {
        let status = match e.kind.as_str() {
            "status" => {
                let Some(id) = STATUS_IDS.iter().position(|&id| id == e.status) else { return };
                Some(id as u8)
            }
            "heal" | "cost" => None,
            _ => return,
        };
        for n in 0..self.lineup.len().min(self.units.len()) {
            let u = &mut self.units[n];
            if u.side != side || !u.up() || u.hp <= 0 { continue; }
            if let Some(id) = status {
                self.pact_status(r, id, n, ev);
            } else {
                let amount = pm(u.max_hp, e.value.clamp(0, 1000));
                if e.kind == "heal" {
                    self.mend(n, n, amount, false, ev);
                } else if u.hp > HP && !self.boons[side.i()].safe {
                    // 代价不是命中：不碰护盾、护甲，不回能、不计战报、不触发被动。
                    let debit = amount.min(u.hp - HP);
                    u.hp -= debit;
                    self.field.debit(n, debit);
                }
            }
        }
    }
}
