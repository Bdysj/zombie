//! What a blow does. All blows of a step land together, so two units can kill each other.

use super::{star, Battle, Cause, Event, Life, NONE};
use crate::data::{Rules, Trait};
use crate::fx::{pm, V2};

#[derive(Clone, Copy, Debug)]
pub(crate) struct Blow {
    pub by: u16,
    pub to: u16,
    pub amount: i32,
    /// Direction the blow travels.
    pub dir: V2,
    pub cause: Cause,
}

/// From behind: more than 110 degrees off the direction the target looks (cos 110 = -0.342).
pub(crate) fn from_behind(face: V2, dir: V2) -> bool {
    let to_source = V2::new(-dir.x, -dir.y);
    face.dot(to_source) < -342 * to_source.len() as i64
}

impl Battle {
    pub(crate) fn land(&mut self, r: &Rules, blows: &[Blow], ev: &mut Vec<Event>) {
        self.resolve_blows(r, blows, false, ev);
    }

    // Resolve one secondary volley after all direct hits. No secondary may
    // generate another reaction (even when a thorns hit uses the skill channel).
    fn resolve_blows(&mut self, r: &Rules, blows: &[Blow], secondary: bool, ev: &mut Vec<Event>) {
        let mut spikes = Vec::new();
        for b in blows {
            let (by, to) = (b.by as usize, b.to as usize);
            if !self.units[to].up() {
                continue;
            }
            // A reflected projectile uses the new owner. Only opposing units are scaled;
            // the rest of the pipeline (cover, light, direction, guard, shields) is unchanged.
            let attacker = &self.units[by];
            let hostile = attacker.side != self.units[to].side;
            let status = b.cause == Cause::Status;
            let self_dot = status && by == to;
            let mut amount = if !hostile { b.amount } else {
                attacker.outgoing(r.damage.apply(self.night, attacker, b.cause, b.amount))
            };
            if hostile && !status && !secondary && attacker.pact.damage != 0 {
                amount = pm(amount, 1000 + attacker.pact.damage);
            }
            if self.units[to].buried() {
                if matches!(b.cause, Cause::Melee | Cause::Ram | Cause::Shot) {
                    self.tread(r, to, ev);
                    continue;
                }
                amount = pm(amount, crate::data::MINE_COVER);
            }
            let special = r.unit(self.units[by].kind).special;
            if let (Trait::Focus { per_hit, max }, Cause::Shot) = (&special, b.cause) {
                let me = &mut self.units[by];
                me.focus_n = if me.focus == b.to { me.focus_n + 1 } else { 0 };
                me.focus = b.to;
                amount = pm(amount, 1000 + (per_hit * me.focus_n).min(star(max, me.star)));
            }
            // Light on the attacker makes every blow heavier; the enemy a light points at takes more from everybody.
            if self.units[by].lit {
                let source = &self.units[by];
                let power = self.active_flare(source.side, source.pos).map_or(r.lit_power, |t| 1000 + r.tactics.flares[t].damage);
                amount = pm(amount, power);
            }
            amount = pm(amount, self.hurt_by_lights(r, to));
            let back = !status && from_behind(self.units[to].face, b.dir);
            if back {
                let sly = r.unit(self.units[by].kind).class == crate::data::Class::Flank;
                amount = pm(amount, 1000 + if sly { r.flank_bonus } else { r.back_bonus });
            }
            if self.boons[self.units[to].side.i()].safe {
                amount = 0;
            }
            amount = self.ducked(to, amount, back);
            let guards = self.beams_on(self.units[to].side, to).1;
            let u = &mut self.units[to];
            if u.lit {
                amount = pm(amount, r.lit_guard - guards * r.beam_guard);
            }
            if hostile { amount = u.incoming(amount); }
            let contact = hostile && !status && !secondary && amount > 0 && u.hp > 0;
            let shielded = u.has_barrier();
            amount = u.absorb(amount);
            let shield = amount.min(u.shield);
            u.shield -= shield;
            let mut amount = amount - shield;
            let mut protected = if back { 0 } else { u.protected(amount) };
            if !status && !back && matches!(special, Trait::Gauntlet) {
                // Breaker deals extra damage to armour only; it cannot spill into health.
                let extra = (u.armor - protected).max(0).min(if b.cause == Cause::Melee { amount / 2 } else { amount });
                protected += extra;
                amount += extra;
            }
            let armor = protected.min(u.armor);
            let lost = amount - armor;
            if armor > 0 {
                u.armor -= armor;
                if u.armor == 0 {
                    ev.push(Event::ArmorBroken { unit: b.to });
                }
            }
            let before = u.hp;
            if !r.rehearsal.get(to).is_some_and(|c| c.god) { u.hp = u.hp.saturating_sub(lost); }
            if u.in_ult {
                u.hp = u.hp.max(1);
            }
            // Combat keeps its original simultaneous-blow semantics. The report
            // only credits actual health and plate lost, not overkill or temporary shields.
            // Invulnerable workbench seats measure effective damage without consuming HP.
            let actual = if r.rehearsal.get(to).is_some_and(|c| c.god) { lost.max(0) } else { (before - u.hp).clamp(0, before.max(0)) } + armor;
            u.taken = u.taken.saturating_add(actual);
            if self_dot { u.pact_taken = u.pact_taken.saturating_add(actual); }
            let killed = before > 0 && u.hp <= 0;
            if killed {
                u.last_by = if self_dot { NONE } else { b.by };
            }
            let max_hp = u.max_hp;
            let at = u.pos;
            let broken = shielded && !u.has_barrier();
            if hostile {self.store(r,to,actual,broken);}
            if !self_dot { self.units[by].dealt = self.units[by].dealt.saturating_add(actual); }
            self.gain(r, to, (r.energy_life as i64 * lost as i64 / max_hp.max(1) as i64) as i32);
            if let Some(ult) = self.ults.iter_mut().flatten().find(|x| x.by == b.by && killed && !self_dot) {
                ult.kills += 1;
            }
            ev.push(Event::Hit { by: b.by, to: b.to, lost, armor, at, dir: b.dir, back, cause: b.cause });
            if !status && matches!(special, Trait::Reap) && lost > 0 {
                // Lifesteal only counts real HP removed, never shields, armour or overkill.
                let drained = (before - self.units[to].hp).clamp(0, before.max(0));
                let me = &mut self.units[by];
                let got = me.recover(pm(drained, if b.cause == Cause::Melee { 240 } else { 400 }), me.mods.healing).min(me.max_hp - me.hp);
                if me.up() && me.hp > 0 && got > 0 {
                    me.hp += got;
                    me.healed += got;
                    ev.push(Event::Heal { by: b.by, to: b.by, amount: got });
                }
            }
            if let Trait::Rage { leech, .. } = &special {
                let me = &mut self.units[by];
                if !status && me.raging && me.up() && me.hp > 0 {
                    let got = me.recover(pm(amount, star(leech, me.star)), me.mods.healing).min(me.max_hp - me.hp);
                    if got > 0 {
                        me.hp += got;
                        me.healed += got;
                        ev.push(Event::Heal { by: b.by, to: b.by, amount: got });
                    }
                }
            }
            let u = &mut self.units[to];
            if let Trait::Rage { below, .. } = &r.unit(u.kind).special {
                if !u.raging && u.hp > 0 && u.hp < pm(u.max_hp, *below) {
                    u.raging = true;
                    ev.push(Event::Enraged { unit: b.to });
                }
            }
            if !secondary && !r.rehearsal.get(to).is_some_and(|c| c.no_counter()) && matches!(r.unit(u.kind).special, Trait::Thorns) && matches!(b.cause, Cause::Melee | Cause::Ram) && lost > 0 {
                let share = if u.star >= 3 { 400 } else { 300 };
                spikes.push(Blow { by: b.to, to: b.by, amount: pm(lost.min(before.max(0)), share), dir: V2::new(-b.dir.x, -b.dir.y), cause: Cause::Skill });
            }
            if let (false, Trait::Chill { slow, ticks }) = (status || u.unstoppable(), &special) {
                let v = star(slow, self.units[by].star);
                let u = &mut self.units[to];
                u.slow = if u.slow_t > 0 { u.slow.max(v) } else { v };
                u.slow_t = *ticks;
                ev.push(Event::Chilled { unit: b.to, steps: *ticks });
            }
            if contact {
                self.adapter_hit(r, b, &mut spikes, ev);
                self.discharge(r, to, &mut spikes);
                self.on_contact(r, by, to, b.cause, ev);
                if special == Trait::Talent {self.talent_contact(r,by,to,b.cause,&mut spikes,ev);}
            }
        }
        if !spikes.is_empty() { self.resolve_blows(r, &spikes, true, ev); }
    }

    /// Breaks off a wind-up.
    pub(crate) fn interrupt(&mut self, i: usize, ev: &mut Vec<Event>) {
        self.break_cast(i, ev);
        self.field.interrupt(i);
        let u = &mut self.units[i];
        if u.wind > 0 {
            (u.wind, u.wait) = (0, 0);
            ev.push(Event::AttackCancel { unit: i as u16 });
        }
    }

    /// Stuns within the limit: at most `control_max` steps in any `control_window`.
    pub(crate) fn stun(&mut self, r: &Rules, i: usize, steps: i32, ev: &mut Vec<Event>) {
        let steps = self.reserve_control(r, i, steps, 0);
        if steps == 0 { return; }
        let u = &mut self.units[i];
        u.stun = u.stun.max(steps);
        ev.push(Event::Stunned { unit: i as u16, steps });
        self.interrupt(i, ev);
    }

    pub(super) fn reserve_control(&mut self, r: &Rules, i: usize, steps: i32, after: i32) -> i32 {
        let now = self.tick;
        let u = &mut self.units[i];
        if u.in_ult || u.buried() || u.unstoppable() { return 0; }
        u.controls.retain(|(t, n)| t + n > now - r.control_window);
        let used: i32 = u.controls.iter().map(|(t, n)| (t + n).min(now + r.control_window) - (*t).max(now - r.control_window)).sum();
        let steps = steps.min(r.control_max - used);
        if steps <= 0 || !u.up() { return 0; }
        u.controls.push((now + after, steps));
        steps
    }

    /// Removes the fallen and puts out the light where it was theirs.
    pub(crate) fn bury(&mut self, r: &Rules, ev: &mut Vec<Event>) {
        for i in 0..self.units.len() {
            let u = &mut self.units[i];
            if u.push_t == 0 && u.hp > 0 {
                u.flung = false;
            }
            if !u.up() || u.hp > 0 || (u.flung && u.push_t > 0) {
                continue;
            }
            (u.flung, u.exposed) = (false, 0);
            let u = &mut self.units[i];
            let by = Some(u.last_by).filter(|b| *b != NONE);
            (u.hp, u.wind, u.wait, u.stun, u.push_t, u.slow_t, u.held_by) = (0, 0, 0, 0, 0, 0, NONE);
            u.effects.clear();
            u.last_by = NONE;
            u.asked = None;
            (u.cast, u.spin, u.duck, u.dash_left, u.ready, u.taunt, u.shield, u.regen_t, u.energy) = (0, 0, 0, 0, 0, 0, 0, 0, 0);
            let (side, at, was_lit) = (u.side, u.pos, std::mem::take(&mut u.lit));
            if was_lit {
                ev.push(Event::Lit { unit: i as u16, on: false });
            }
            if std::mem::take(&mut self.units[i].marked) {
                ev.push(Event::Marked { unit: i as u16, on: false });
            }
            let u = &mut self.units[i];
            if let (Trait::Rise { delay, .. }, false) = (&r.unit(u.kind).special, u.risen) {
                (u.life, u.life_t) = (Life::Down, *delay);
                ev.push(Event::Fall { unit: i as u16, by, at });
                continue;
            }
            u.life = Life::Dead;
            let ace = std::mem::take(&mut u.ace);
            ev.push(Event::Death { unit: i as u16, by, at });
            self.leave_remains(r,i);
            if let Some(killer) = by.and_then(|n| self.units.get_mut(n as usize)).filter(|u| u.side != side) {
                killer.kills = killer.kills.saturating_add(1);
            }
            // Somebody else takes the light over: the strongest who still stands. It is out for a moment, never for the night.
            if ace {
                let next = (0..self.units.len()).filter(|n| *n != i && self.units[*n].side == side && self.units[*n].alive() && !self.units[*n].dreamt()).max_by_key(|n| (self.units[*n].star, self.units[*n].hp, std::cmp::Reverse(*n)));
                if let Some(n) = next {
                    self.units[n].ace = true;
                }
            }
            let light = &mut self.lights[side.i()];
            if ace || was_lit {
                light.out = r.light_out;
                ev.push(Event::LightOut { side, steps: Some(r.light_out) });
            }
        }
    }
}
