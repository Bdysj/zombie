//! Attacks: wind-up, the moment of effect, flying shots.

use super::target::Goal;
use super::{star, Battle, Blow, Cause, Event, Lob, Make, Shot, NONE};
use crate::data::{Class, Rules, Trait};
use crate::board::{HEIGHT, WIDTH};
use crate::fx::{mc, pm, sweep, HP, V2};

/// Where the six chips of a burst go, along and across the flight: 60, 90 and 120 degrees off, to both sides.
const CHIP_WAYS: [(i64, i64); 6] = [(500, 866), (0, 1000), (-500, 866), (500, -866), (0, -1000), (-500, -866)];

impl Battle {
    pub(crate) fn strike(&mut self, r: &Rules, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        for i in 0..self.units.len() {
            if !self.units[i].free() || self.units[i].charging || self.units[i].busy() {
                continue;
            }
            // In the ground he waits until he is ready again; on top of it he can do nothing.
            if self.units[i].kind == crate::data::Kind::PotatoMine && self.units[i].arming(r) < 1000 {
                continue;
            }
            self.swing_round(r, i, ev);
            if self.units[i].wind > 0 {
                self.units[i].wind -= 1;
                if self.units[i].wind == 0 {
                    self.release(r, i, blows, ev);
                }
            } else if self.units[i].wait == 0 && r.rehearsal.get(i).is_none_or(|c| c.may_attack()) {
                self.begin(r, i, ev);
            }
        }
    }

    /// Those who shoot turn to the enemy their light points at in the same step, and the shot under way goes to him.
    fn swing_round(&mut self, r: &Rules, i: usize, ev: &mut Vec<Event>) {
        let me = &self.units[i];
        let t = self.pointed[me.side.i()];
        let shoots = matches!(r.unit(me.kind).class, Class::Direct | Class::Lob);
        if t == NONE || !shoots { return; }
        // Re-evaluate pressure while winding up, even when the cursor did not move.
        let t = self.ranged_tie(r, i).map_or(t, |foe| foe as u16);
        if (me.wind > 0 && me.target == t) || self.reach(r, i) != Some(t as usize) { return; }
        self.heed(r, i, Some(t as usize), ev);
        let way = self.units[t as usize].pos.sub(self.units[i].pos);
        let u = &mut self.units[i];
        u.target = t;
        if way != Default::default() {
            u.face = way.with_len(1000);
        }
    }

    /// Target of an attack that could start now.
    fn reach(&self, r: &Rules, i: usize) -> Option<usize> {
        if self.siege_advance(r, i).is_some() { return None; }
        if let Some(t) = self.morsel(r, i) {
            return Some(t);
        }
        let range = mc(r.unit(self.units[i].kind).range);
        match self.plan(r, i).goal {
            Goal::Attack(t) if self.units[i].pos.within(self.units[t].pos, range) => Some(t),
            _ => None,
        }
    }

    fn begin(&mut self, r: &Rules, i: usize, ev: &mut Vec<Event>) {
        let def = r.unit(self.units[i].kind);
        if self.units[i].kind == crate::data::Kind::MothCatcher && self.ready_net(r, i, ev) {
            return;
        }
        let target = match def.class {
            Class::Support if def.special == Trait::Mist => {
                if self.mist_target(i, mc(def.range)).is_none() { return; }
                None
            }
            Class::Support => {
                if !self.touching(i).into_iter().any(|n| {
                    let f = &self.units[n];
                    f.hp < f.max_hp
                }) {
                    return;
                }
                None
            }
            _ => match self.reach(r, i) {
                Some(t) => Some(t),
                None => return,
            },
        };
        self.heed(r, i, target, ev);
        // The pace at the start fixes when the blow lands, so the client can fit the animation once.
        // Kept within what the animations can follow without looking rushed or frozen.
        let (least, most) = if def.windup <= 13 { (8.min(def.windup), 13) } else { (def.windup * 3 / 4, def.windup * 5 / 4) };
        // Round the lower limit up for the seed and net clips: 15/11 and 22/16
        // would both exceed the animator’s 1.35x speed limit in tower light.
        let least = if def.kind.trio() || matches!(def.kind, crate::data::Kind::LanternBerry | crate::data::Kind::MothCatcher | crate::data::Kind::StormIris | crate::data::Kind::FistRadish | crate::data::Kind::DrumZombie | crate::data::Kind::SickleZombie) {
            least.max((def.windup * 100 + 134) / 135)
        } else { least };
        let pure = (def.windup * 1000 / self.rate(r, i).max(1)).max(1);
        let hit_in = if r.windup_clamp { pure.clamp(least, most) } else { pure };
        if let Some(t) = target {
            let way = self.units[t].pos.sub(self.units[i].pos);
            if way != Default::default() {
                self.units[i].face = way.with_len(1000);
            }
        }
        let u = &mut self.units[i];
        (u.wind, u.wait, u.target) = (hit_in, def.interval * 1000, target.map_or(NONE, |t| t as u16));
        ev.push(Event::AttackStart { unit: i as u16, target: target.map(|t| t as u16), hit_in });
    }

    fn release(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let def = r.unit(self.units[i].kind);
        self.gain(r, i, r.energy_hit);
        self.on_beat(r,i);
        if self.diverted(r,i,blows) { return; }
        let me = &self.units[i];
        if me.kind == crate::data::Kind::MothCatcher && me.target == NONE {
            return self.close_net(r, i, ev);
        }
        if me.kind == crate::data::Kind::PotatoMine {
            return self.go_off(r, i, blows, ev);
        }
        if def.special == Trait::Mist {
            return self.trio_action(r, i, me.pos, Cause::Shot, blows, ev);
        }
        if def.class == Class::Support {
            return self.tend(r, i, ev);
        }
        let slack = if def.class == Class::Melee || def.class == Class::Flank { mc(400) } else { mc(1000) };
        let kept = Some(me.target as usize).filter(|t| self.units.get(*t).is_some_and(|u| u.up() && me.pos.within(u.pos, mc(def.range) + slack)));
        let Some(t) = kept.or_else(|| self.reach(r, i)) else {
            self.units[i].wait = 0;
            ev.push(Event::AttackCancel { unit: i as u16 });
            return;
        };
        if me.kind.talented() {return self.talent_attack(r,i,t,blows,ev);}
        let way = self.units[t].pos.sub(me.pos);
        match def.class {
            _ if me.kind.trio() || matches!(me.kind, crate::data::Kind::StormIris | crate::data::Kind::FistRadish | crate::data::Kind::DrumZombie | crate::data::Kind::SickleZombie) => {
                let cause = if def.class == Class::Direct { Cause::Shot } else { Cause::Melee };
                self.storm_action(r, i, self.units[t].pos, cause, blows, ev);
            }
            Class::Direct => {
                let vel = way.with_len(r.shot_speed);
                let left = (def.range + 1000) * crate::fx::TPS / r.shot_speed;
                let shot = Shot { id: self.next_shot, by: i as u16, side: me.side, pos: me.pos, vel, left, damage: me.atk, width: 0, pierce: false, hit: vec![], make: Make::Plain, burst: 0, wait: 0 };
                ev.push(Event::ShotFired { shot: shot.id, by: shot.by, at: shot.pos, vel });
                self.shots.push(shot);
                self.next_shot += 1;
            }
            Class::Lob if me.kind == crate::data::Kind::Catapult => self.hurl(r, i, t, blows, ev),
            Class::Lob => {
                let radius = if let Trait::Splash { radius } = &def.special { mc(star(radius, me.star)) } else { mc(1000) };
                let lob = Lob { id: self.next_shot, by: i as u16, side: me.side, from: me.pos, to: self.units[t].pos, left: r.lob_time, damage: me.atk, radius, make: Make::Plain, hops: 0 };
                ev.push(Event::LobThrown { shot: lob.id, by: lob.by, from: lob.from, to: lob.to, land_in: lob.left, radius });
                self.lobs.push(lob);
                self.next_shot += 1;
            }
            _ if me.kind == crate::data::Kind::Chomper => self.bite(r, i, t, blows, ev),
            _ => {
                blows.push(Blow { by: i as u16, to: t as u16, amount: me.atk, dir: way, cause: Cause::Melee });
                // The bell comes down on the neighbours as well.
                if let Trait::Hammer { splash } = &def.special {
                    let (at, reach) = (self.units[t].pos, mc(star(splash, me.star)));
                    let near = self.foes(me.side).filter(|(n, f)| *n != t && f.pos.within(at, reach));
                    blows.extend(near.map(|(n, f)| Blow { by: i as u16, to: n as u16, amount: me.atk, dir: f.pos.sub(me.pos), cause: Cause::Melee }));
                }
            }
        }
    }

    fn tend(&mut self, r: &Rules, i: usize, ev: &mut Vec<Event>) {
        let Some(amount) = self.trait_at(r, i, |t| if let Trait::Heal { amount } = t { Some(*amount) } else { None }) else { return };
        let healing = self.units[i].mods.healing;
        for n in self.touching(i) {
            let f = &mut self.units[n];
            let got = f.recover(amount * HP, healing).min(f.max_hp - f.hp);
            if got > 0 && f.hp > 0 {
                f.hp += got;
                self.units[i].healed += got;
                ev.push(Event::Heal { by: i as u16, to: n as u16, amount: got });
            }
        }
    }

    pub(crate) fn fly(&mut self, r: &Rules, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let mut shots = std::mem::take(&mut self.shots);
        let mut chips: Vec<Shot> = Vec::new();
        shots.retain_mut(|s| {
            if s.wait > 0 {
                let gun = &self.units[s.by as usize];
                (s.wait, s.pos) = (s.wait - 1, gun.pos);
                if s.wait == 0 && gun.up() {
                    ev.push(Event::ShotFired { shot: s.id, by: s.by, at: s.pos, vel: s.vel });
                }
                return gun.up();
            }
            if self.units[s.by as usize].kind == crate::data::Kind::VoidCap {
                // A slow orb tracks the closest living target ahead. It cannot turn around
                // after passing a victim, gain velocity or extend its original lifetime.
                let near = self.foes(s.side).filter(|(_, u)| u.hp > 0 && !u.buried() && u.pos.sub(s.pos).dot(s.vel) > 0)
                    .min_by_key(|(n, u)| (u.pos.dist2(s.pos), *n));
                if let Some((_, u)) = near { s.vel = u.pos.sub(s.pos).with_len(s.vel.len()); }
            }
            let mut path: Vec<(i64, usize)> =
                self.foes(s.side).filter(|(n, u)| !u.buried() && !s.hit.contains(&(*n as u16))).filter_map(|(n, u)| sweep(s.pos, s.vel, u.pos, mc(r.body) + s.width).map(|t| (t, n))).collect();
            path.sort();
            if let Some(keep) = self.intercept_field(r,s,path.first().map(|x|x.0),&mut chips,ev) {return keep;}
            for (_, n) in path {
                if !s.pierce && self.caught(n) {
                    ev.push(Event::ShotGone { shot: s.id, at: self.units[n].pos, hit: None });
                    return false;
                }
                if let Some((way, share)) = self.reflects(n, s.vel).filter(|_| s.make != Make::Giant && !s.hit.contains(&s.by)) {
                    let who = &self.units[n];
                    let thrown = s.damage;
                    (s.pos, s.vel, s.side, s.by, s.left) = (who.pos, way.with_len(r.shot_speed), who.side, n as u16, 20);
                    (s.damage, s.burst) = (pm(s.damage, share), 0);
                    s.hit.clear();
                    if !s.pierce { s.hit.push(s.by); }
                    // The bucket man saves up what he throws back as well.
                    self.units[n].spin_dir.y += thrown;
                    ev.push(Event::Reflected { shot: s.id, unit: n as u16, at: s.pos, vel: s.vel });
                    return true;
                }
                let cause = match () {
                    _ if !s.pierce => Cause::Shot,
                    _ if matches!(s.make, Make::Stream | Make::Giant) => Cause::Ult,
                    _ => Cause::Skill,
                };
                blows.push(Blow { by: s.by, to: n as u16, amount: s.damage, dir: s.vel, cause });
                if !s.pierce {
                    ev.push(Event::ShotGone { shot: s.id, at: self.units[n].pos, hit: Some(n as u16) });
                    return false;
                }
                s.hit.push(n as u16);
            }
            s.pos = s.pos.add(s.vel);
            s.left -= 1;
            if s.burst > 0 {
                // At its last victim as soon as nobody is left ahead; without any, at the edge of the board.
                let rest = s.vel.with_len(s.vel.len() * s.left.max(1));
                let last = s.hit.last().map(|n| self.units[*n as usize].pos);
                let ahead = self.foes(s.side).any(|(n, u)| !s.hit.contains(&(n as u16)) && sweep(s.pos, rest, u.pos, mc(r.body) + s.width).is_some());
                let out = s.left <= 0 || s.pos.x < 0 || s.pos.x > WIDTH || s.pos.y < 0 || s.pos.y > HEIGHT;
                if out || (last.is_some() && !ahead) {
                    let at = last.unwrap_or(V2::new(s.pos.x.clamp(0, WIDTH), s.pos.y.clamp(0, HEIGHT)));
                    ev.push(Event::ShotBurst { shot: s.id, by: s.by, at, dir: s.vel });
                    chips.extend(CHIP_WAYS.map(|(along, across)| {
                        let turn = |a: i32, b: i32| ((a as i64 * along + b as i64 * across) / 1000) as i32;
                        let vel = V2::new(turn(s.vel.x, -s.vel.y), turn(s.vel.y, s.vel.x)).with_len(r.shot_speed * 2 / 3);
                        // The one it burst on has had his share.
                        let hit = s.hit.last().copied().into_iter().collect();
                        Shot { id: 0, by: s.by, side: s.side, pos: at, vel, left: 9, damage: s.burst, width: 0, pierce: true, hit, make: Make::Chip, burst: 0, wait: 0 }
                    }));
                    ev.push(Event::ShotGone { shot: s.id, at, hit: None });
                    return false;
                }
            }
            if s.left <= 0 {
                ev.push(Event::ShotGone { shot: s.id, at: s.pos, hit: None });
            }
            s.left > 0
        });
        for mut c in chips {
            c.id = self.next_shot;
            self.next_shot += 1;
            shots.push(c);
        }
        self.shots = shots;
        let mut lobs = std::mem::take(&mut self.lobs);
        let mut down = Vec::new();
        lobs.retain_mut(|l| {
            l.left -= 1;
            if l.left > 0 {
                return true;
            }
            ev.push(Event::LobLanded { shot: l.id, at: l.to, radius: l.radius });
            if self.units[l.by as usize].kind == crate::data::Kind::BlastEngineer {
                self.explosive(r,l.by as usize,l.to,false);
                return false;
            }
            for (n, u) in self.foes(l.side) {
                let d = u.pos.sub(l.to).len();
                if d <= l.radius {
                    // Full damage in the middle, half at the edge.
                    let share = 1000 - (500 * d as i64 / l.radius as i64) as i32;
                    blows.push(Blow { by: l.by, to: n as u16, amount: pm(l.damage, share), dir: l.to.sub(l.from), cause: match l.make { Make::Plain => Cause::Lob, Make::Heavy | Make::Chip => Cause::Skill, Make::Stream | Make::Giant => Cause::Ult } });
                }
            }
            if l.make == Make::Heavy || self.units[l.by as usize].kind == crate::data::Kind::Catapult {
                down.push(*l);
            }
            false
        });
        self.lobs = lobs;
        for l in down {
            self.melon_landed(l, ev);
            self.coffin_landed(r, l, ev);
        }
    }
}
