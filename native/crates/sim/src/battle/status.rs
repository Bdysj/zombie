//! Integer-only combat effects. Config strings are resolved once, never stored in snapshots.
//! One slot per effect, even with multiple casters. Layer owners are kept in FIFO order
//! so poison ticks and shock damage keep the correct report/kill credit after a death.
use super::{Battle, Blow, Cause, Event, Unit, NONE};
use crate::{codec_struct, fx::{pm, V2}, tactics::{Mods, STATUS_IDS}, Kind, Rules};

// Stable wire indices into the validated status book.
const BURN: u8 = 0;
const POISON: u8 = 1;
const BLEED: u8 = 2;
const SHOCK: u8 = 3;
const SLOW: u8 = 4;
const FREEZE: u8 = 5;
const STUN: u8 = 6;
const ROOT: u8 = 7;
const SILENCE: u8 = 8;
const TAUNT: u8 = 9;
const WEAK: u8 = 10;
const VULNERABLE: u8 = 11;
const SHRED: u8 = 12;
const WOUND: u8 = 13;
const ATTACK: u8 = 14;
const HASTE: u8 = 15;
const SPRINT: u8 = 16;
const GUARD: u8 = 17;
const SHIELD: u8 = 18;
const REGEN: u8 = 19;
const UNSTOPPABLE: u8 = 20;
const CLEANSE: u8 = 21;

#[cfg(test)]
mod tests;

#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct Effect {
    id: u8,
    // Each layer keeps both its owner and its own magnitude. A bond must not inherit
    // the personal multiplier of a previous application of the same effect.
    sources: Vec<(u16, i32)>,
    left: i32,
    applied: i32,
    next: i32,
    shield: i32,
}
codec_struct!(Effect { id, sources, left, applied, next, shield });

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct OnHit {
    id: u8,
    channel: u8,
    personal: bool,
    chance: i32,
    cooldown: i32,
    ready: i32,
}
codec_struct!(OnHit { id, channel, personal, chance, cooldown, ready });

impl Unit {
    pub(super) fn scale_body(&mut self, mods: Mods) {
        self.mods = mods;
        self.max_hp = pm(self.max_hp, 1000 + mods.hp);
        self.max_armor = pm(self.max_armor, 1000 + mods.armor);
        self.hp = self.max_hp;
        self.armor = self.max_armor;
    }

    pub(super) fn equip(&mut self, r: &Rules, lineup: &[Kind]) {
        let (mods, procs) = r.tactics.resolve_sources(self.kind, lineup);
        self.scale_body(mods);
        for (proc, personal) in procs {
            let Some(id) = STATUS_IDS.iter().position(|s| *s == proc.status) else { continue };
            let channel = match proc.event.as_str() {
                "basic" => 1, "skill" => 2, "ult" => 3, "hit" => 0, _ => continue,
            };
            self.procs.push(OnHit { id: id as u8, channel, personal, chance: proc.chance, cooldown: proc.cooldown, ready: 0 });
        }
    }

    fn effect(&self, id: u8) -> Option<&Effect> {
        self.effects.iter().find(|e| e.id == id)
    }

    fn strength(&self, id: u8) -> i32 {
        self.effect(id).map_or(0, |e| e.sources.iter().map(|&(_, power)| power).sum::<i32>().min(500))
    }

    /// Display disables first, then damage, other debuffs, and positive effects.
    pub fn status_icons(&self) -> Vec<usize> {
        let mut icons: Vec<_> = self.effects.iter().map(|e| e.id as usize).collect();
        icons.sort_unstable_by_key(|&id| (match id as u8 {
            FREEZE..=TAUNT => 0, BURN..=SHOCK => 1, SLOW..=WOUND => 2, _ => 3,
        }, id));
        icons
    }

    pub(super) fn rehearsal_effects(&self, tick: i32) -> impl Iterator<Item=(usize,usize)> + '_ {
        self.effects.iter().filter_map(move |e| {
            (e.applied==tick).then_some((e.id as usize,e.sources.last()?.0 as usize))
        })
    }

    pub fn status_detail(&self, index: usize) -> Option<(u8, i32)> {
        let e = self.effect(u8::try_from(index).ok()?)?;
        Some((e.sources.len() as u8, e.left))
    }

    pub fn status_shield(&self) -> i32 { self.effect(SHIELD).map_or(0, |e| e.shield) }
    pub(super) fn disabled(&self) -> bool { self.effect(STUN).is_some() || self.effect(FREEZE).is_some() }
    pub(super) fn rooted(&self) -> bool { self.effect(ROOT).is_some() }
    pub(super) fn silenced(&self) -> bool { self.effect(SILENCE).is_some() }
    pub(super) fn unstoppable(&self) -> bool { self.effect(UNSTOPPABLE).is_some() }
    pub(super) fn chill(&self) -> i32 { self.strength(SLOW) }
    pub(super) fn hasted(&self, rate: i32) -> i32 {
        let rate = pm(rate, 1000 + (self.mods.haste + self.strength(HASTE)).min(750));
        if self.pact.haste == 0 { rate } else { pm(rate, 1000 + self.pact.haste) }
    }
    pub(super) fn stride(&self, speed: i32) -> i32 {
        let speed = pm(speed, 1000 + (self.mods.speed + self.strength(SPRINT)).min(750));
        if self.pact.speed == 0 { speed } else { pm(speed, 1000 + self.pact.speed) }
    }
    pub(super) fn outgoing(&self, amount: i32) -> i32 { pm(amount, 1000 + self.strength(ATTACK) - self.strength(WEAK)) }
    pub(super) fn incoming(&self, amount: i32) -> i32 {
        let amount = pm(amount, 1000 + self.strength(VULNERABLE) - (self.mods.guard + self.strength(GUARD)).min(750));
        if self.pact.guard == 0 { amount } else { pm(amount, 1000 - self.pact.guard) }
    }
    pub(super) fn protected(&self, amount: i32) -> i32 { pm(amount, 1000 - self.strength(SHRED)) }
    pub(super) fn recover(&self, amount: i32, healing: i32) -> i32 {
        let amount = pm(pm(amount, 1000 + healing), 1000 - self.strength(WOUND));
        if self.pact.healing == 0 { amount } else { pm(amount, 1000 + self.pact.healing) }
    }
    pub(super) fn absorb(&mut self, amount: i32) -> i32 {
        let Some(effect) = self.effects.iter_mut().find(|e| e.id == SHIELD) else { return amount };
        let block = amount.min(effect.shield);
        effect.shield -= block;
        if effect.shield == 0 { self.effects.retain(|e| e.id != SHIELD); }
        amount - block
    }

    /// Remove one newest negative status, not all crowd control or the rolling stun budget.
    pub(super) fn clean_latest(&mut self) {
        if let Some((index,_)) = self.effects.iter().enumerate().filter(|(_,e)| e.id < ATTACK)
            .max_by_key(|(i,e)| (e.applied,*i)) { self.effects.remove(index); }
    }

    pub(super) fn copy_boost(&mut self, from: &Unit, by: usize, share:i32, tick:i32) {
        let Some(source) = from.effects.iter().filter(|e| (ATTACK..=GUARD).contains(&e.id))
            .max_by_key(|e| e.applied) else {return};
        let power = pm(from.strength(source.id),share);
        if self.strength(source.id) >= power {return;}
        self.effects.retain(|e| e.id != source.id);
        self.effects.push(Effect {id:source.id, sources:vec![(by as u16,power)],left:source.left,applied:tick,next:tick+1,shield:0});
    }

    pub(super) fn has_barrier(&self) -> bool { self.shield > 0 || self.effect(SHIELD).is_some() }

    fn purge(&mut self, all: bool) {
        self.effects.retain(|e| if all { e.id >= ATTACK } else { !(SLOW..=TAUNT).contains(&e.id) });
        (self.stun, self.slow_t, self.slow, self.taunt, self.taunt_by) = (0, 0, 0, 0, NONE);
        (self.held_by, self.push_t, self.flung) = (NONE, 0, false);
        // Never clear the rolling control budget: a dispel must not re-arm a stunlock.
    }
}

impl Battle {
    /// Surgery needles use the configured anti-heal definition without a duplicate random trigger.
    pub(super) fn wound(&mut self, r: &Rules, by: usize, to: usize, ev: &mut Vec<Event>) {
        if self.put_status(r, WOUND, by, to, self.tick, false, ev) {
            let hits = &mut self.status_counts[WOUND as usize];
            *hits = hits.saturating_add(1);
        }
    }

    /// Called for *direct* enemy impacts only. A failed roll or an immune
    /// target consumes no cooldown; a cooldown belongs to one resolved proc.
    pub(super) fn on_contact(&mut self, r: &Rules, by: usize, to: usize, cause: Cause, ev: &mut Vec<Event>) {
        let channel = match cause {
            Cause::Skill => 2, Cause::Ult => 3, Cause::Status => return, _ => 1,
        };
        for i in 0..self.units[by].procs.len() {
            let p = self.units[by].procs[i];
            if self.tick < p.ready || (p.channel != 0 && p.channel != channel) { continue; }
            if p.chance < 1000 && self.proc_dice.below(1000) >= p.chance as usize { continue; }
            let target = if p.id >= ATTACK { by } else { to };
            if self.put_status(r, p.id, by, target, self.tick, p.personal, ev) {
                self.units[by].procs[i].ready = self.tick + p.cooldown;
                if let Some(count) = self.status_counts.get_mut(p.id as usize) { *count = count.saturating_add(1); }
            }
        }
    }

    #[cfg(test)]
    fn apply_status(&mut self, r: &Rules, id: u8, by: usize, to: usize, ev: &mut Vec<Event>) -> bool {
        self.put_status(r, id, by, to, self.tick, false, ev)
    }

    /// 契约发生在两帧之间，上一帧已结算过期；首帧也应占用一帧状态时长。
    pub(super) fn pact_status(&mut self, r: &Rules, id: u8, to: usize, ev: &mut Vec<Event>) {
        // 嘲讽需要一个敌方目标，不能让契约持有者锁定自己。
        let by = if id == TAUNT {
            let me = &self.units[to];
            let Some((n, _)) = self.foes(me.side).filter(|(_, u)| u.hp > 0)
                .min_by_key(|(n, u)| (me.pos.dist2(u.pos), *n)) else { return };
            n
        } else { to };
        if self.put_status(r, id, by, to, self.tick - 1, false, ev) {
            if let Some(count) = self.status_counts.get_mut(id as usize) { *count = count.saturating_add(1); }
        }
    }

    pub(super) fn put_status(&mut self, r: &Rules, id: u8, by: usize, to: usize, applied: i32, personal: bool, ev: &mut Vec<Event>) -> bool {
        let Some(def) = r.tactics.statuses.get(id as usize).filter(|d| d.enabled) else { return false };
        let source = &self.units[by];
        let atk = source.atk;
        // DoT, shock, shields and regeneration already use the scaled attack. Other
        // personal modifiers grow once; chance/cooldown and crowd control remain bounded.
        let power = if personal && matches!(id, SLOW | WEAK..=GUARD) {
            pm(def.power, r.tactics.star_scale(source.kind, source.star).unwrap_or(1000))
        } else { def.power };
        let u = &self.units[to];
        if !u.up() || u.hp <= 0 { return false; }
        let control = (FREEZE..=TAUNT).contains(&id);
        if (control || id == SLOW) && (u.unstoppable() || u.in_ult || u.buried()) { return false; }
        if id == TAUNT && (!self.units[by].up() || self.units[by].hp <= 0) { return false; }
        // An application at the end of a step must not count today twice.
        let old = u.effect(id).map_or(0, |e| e.left - i32::from(applied == self.tick && e.applied != self.tick));
        let mut duration = if def.stack == "extend" { (old + def.duration).min(900) } else { def.duration };
        if control {
            // Native stuns and configurable control share the same rolling window.
            // Charge only *new* frames when an existing control is refreshed.
            let extra = self.reserve_control(r, to, duration - old, old);
            if extra == 0 { return false; }
            duration = old + extra;
            match id {
                FREEZE | STUN => {
                    self.interrupt(to, ev);
                    ev.push(Event::Stunned { unit: to as u16, steps: duration });
                }
                SILENCE => self.break_cast(to, ev),
                TAUNT => ev.push(Event::Taunted { unit: to as u16, by: by as u16, steps: duration }),
                _ => {}
            }
        }
        let u = &mut self.units[to];
        if matches!(id, CLEANSE | UNSTOPPABLE) { u.purge(id == CLEANSE); self.field.cleanse(to); }
        let slot = u.effects.iter().position(|e| e.id == id).unwrap_or_else(|| {
            u.effects.push(Effect { id, left: 0, applied, sources: vec![], shield: 0,
                next: if id == SHOCK { applied } else { applied + def.period } });
            u.effects.len() - 1
        });
        let e = &mut u.effects[slot];
        e.left = duration;
        e.applied = applied;
        // A refresh never postpones an already scheduled tick or recharges shock.
        let max = if def.stack == "stack" { def.max_stacks.clamp(1, 5) } else { 1 };
        if e.sources.len() == max as usize { e.sources.remove(0); }
        e.sources.push((by as u16, power));
        if id == SHIELD {
            let fresh = pm(atk, def.power).min(u.max_hp / 2);
            e.shield = if max > 1 { (e.shield + fresh).min((fresh * i32::from(max)).min(u.max_hp / 2)) } else { fresh };
            ev.push(Event::Shielded { unit: to as u16, amount: e.shield });
        }
        true
    }

    pub(super) fn taunter(&self, i: usize) -> Option<usize> {
        let me = &self.units[i];
        if me.unstoppable() { return None; }
        let current = me.effect(TAUNT).and_then(|e| e.sources.last()).map(|&(by, _)| by);
        let active = current.filter(|&n| self.units.get(n as usize).is_some_and(|u| u.up()));
        active.or_else(|| (me.taunt > 0).then_some(me.taunt_by)).map(usize::from).filter(|&n| n < self.units.len())
    }

    /// Schedule secondary damage without any direct-hit properties. Stored layer
    /// owners stay valid because battle indices are stable even after removal.
    fn status_blow(&self, by: u16, to: usize, power: i32) -> Option<Blow> {
        let source = self.units.get(by as usize)?;
        let amount = pm(source.atk, power);
        (amount > 0).then_some(Blow { by, to: to as u16, amount, dir: V2::default(), cause: Cause::Status })
    }

    pub(super) fn discharge(&mut self, r: &Rules, to: usize, blows: &mut Vec<Blow>) {
        let Some(k) = self.units[to].effects.iter().position(|e| e.id == SHOCK && self.tick >= e.next) else { return };
        let Some(def) = r.tactics.statuses.get(SHOCK as usize) else { return };
        self.units[to].effects[k].next = self.tick + def.period.max(1);
        let e = &self.units[to].effects[k];
        blows.extend(e.sources.iter().filter_map(|&(by, power)| self.status_blow(by, to, power)));
    }

    pub(super) fn pulse_statuses(&mut self, r: &Rules, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        if r.tactics.statuses.is_empty() { return; }
        for n in 0..self.units.len() {
            if !self.units[n].up() || self.units[n].hp <= 0 { continue; }
            for k in 0..self.units[n].effects.len() {
                let e = &mut self.units[n].effects[k];
                if !matches!(e.id, BURN | POISON | BLEED | REGEN) || self.tick < e.next { continue; }
                let Some(def) = r.tactics.statuses.get(e.id as usize) else { continue };
                e.next = self.tick + def.period.max(1);
                if e.id == REGEN {
                    for m in 0..e.sources.len() {
                        let (by, power) = self.units[n].effects[k].sources[m];
                        let by = by as usize;
                        if let Some(source) = self.units.get(by) { self.mend(by, n, pm(source.atk, power), false, ev); }
                    }
                } else {
                    let e = &self.units[n].effects[k];
                    blows.extend(e.sources.iter().filter_map(|&(by, power)| self.status_blow(by, n, power)));
                }
            }
        }
    }

    pub(super) fn expire_statuses(&mut self) {
        for u in &mut self.units {
            u.effects.retain_mut(|e| {
                if e.applied != self.tick { e.left -= 1; }
                e.left > 0
            });
        }
    }
}
