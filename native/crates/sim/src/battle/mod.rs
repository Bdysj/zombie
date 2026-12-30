//! One night of fighting. `step` advances 1/30 second.

mod adapter;
pub mod arena;
mod beam;
mod damage;
mod event;
#[cfg(test)]
mod growth_tests;
mod motion;
mod pacts;
mod score;
mod skill;
mod state;
mod status;
mod strike;
mod target;
mod talent;
pub use talent::{FieldFx, FieldMark};
mod ult;
#[cfg(test)]
mod tests;

pub use event::{Cause, Event};
pub use ult::length as ult_length;
pub use state::{Beam, BeamState, Boon, Input, Life, Light, Lob, Make, Setup, Shot, Spawn, Ult, Unit, NONE};

use crate::board::Side;
use crate::codec::{hash, Codec};
use crate::codec_struct;
use crate::data::{Rules, Trait};
use crate::fx::{mc, pm, HP, V2};
use crate::rng::Rng;
use damage::Blow;
pub(crate) use target::{Goal, Heed};
pub use target::Sight;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Battle {
    pub night: u8,
    /// Steps done.
    pub tick: i32,
    pub units: Vec<Unit>,
    pub shots: Vec<Shot>,
    pub lobs: Vec<Lob>,
    pub lights: [Light; 2],
    /// Where each light is heading.
    pub aims: [V2; 2],
    pub over: bool,
    pub winner: Option<Side>,
    pub next_shot: u32,
    /// Points the plants' towers (upper, lower, main) lost to zombies walking over the line.
    pub line_loss: [i32; 3],
    /// Side towers broken before this night (upper, lower), so a blow on their rows goes to the main tower.
    pub broken: [bool; 2],
    /// The ultimate in progress on each side.
    pub ults: [Option<Ult>; 2],
    /// Per light: the enemy it points at, or `NONE`.
    pub pointed: [u16; 2],
    pub boons: [Boon; 2],
    /// Flares of the side towers (side, upper or lower): -1 used up or tower broken, 0 ready, else steps still burning.
    pub flares: [[i32; 2]; 2],
    /// The lights of the side towers (side, upper or lower).
    pub beams: [[Beam; 2]; 2],
    /// Steps the main light of each side has held the same unit, friend or enemy, who that is or `NONE`, and the steps
    /// it has been off him.
    pub locked: [i32; 2],
    pub held: [u16; 2],
    pub away: [i32; 2],
    /// Only for the wandering of the side lights; starts from the setup, so a replay runs the same.
    pub dice: Rng,
    /// Tactics never consume the random stream used by lights.
    proc_dice: Rng,
    /// Frozen deployment. Guests may receive bonuses but never unlock a tier.
    lineup: Vec<crate::Kind>,
    /// Successful applications, in tactics::STATUS_IDS order.
    pub status_counts: Vec<u32>,
    /// Configuration indices and the next frame boundary with a pact event.
    pacts: [Vec<u8>; 2],
    pact_due: i32,
    field: talent::Field,
}
codec_struct!(Battle { night, tick, units, shots, lobs, lights, aims, over, winner, next_shot, line_loss, broken, ults, pointed, boons, flares, beams, locked, held, away, dice, proc_dice, lineup, status_counts, pacts, pact_due, field });

pub(crate) fn star(v: &crate::data::S5, star: u8) -> i32 {
    v[star.clamp(1, 5) as usize - 1]
}

/// Lifespan of full-board volleys. A launch at one corner must reach the other.
fn field_flight(speed: i32) -> i32 {
    crate::board::BOARD_REACH / speed.max(1) + 1
}

impl Battle {
    pub fn new(r: &Rules, setup: &Setup) -> Battle {
        let lineup: Vec<_> = setup.units.iter().map(|s| s.kind).collect();
        let units: Vec<Unit> = setup.units.iter().map(|s| {
            let mut u = Battle::spawn(r, setup.night, s);
            u.equip(r, &lineup);
            u
        }).collect();
        let light = |side: Side| {
            let ace = units.iter().find(|u| u.side == side && u.ace).or_else(|| units.iter().find(|u| u.side == side));
            let radius = mc(r.light_radius_at(setup.night, setup.side_towers[side.i()]));
            Light { pos: ace.map_or(V2::default(), |u| u.pos), radius, out: 0, lost: false }
        };
        let lights = [light(Side::Plants), light(Side::Zombies)];
        let mut seed = Vec::new();
        setup.enc(&mut seed);
        let mut dice = Rng::new(hash(&seed));
        let gone = [setup.plant_towers_broken, setup.zombie_towers_broken];
        let beams = Side::BOTH.map(|s| [0, 1].map(|t| Battle::new_beam(r, setup.night, s, t, gone[s.i()][t], &mut dice)));
        Battle {
            night: setup.night,
            tick: 0,
            aims: [lights[0].pos, lights[1].pos],
            lights,
            field: talent::Field::new(&units),
            units,
            shots: Vec::new(),
            lobs: Vec::new(),
            over: false,
            winner: None,
            next_shot: 0,
            line_loss: [0; 3],
            broken: setup.plant_towers_broken,
            ults: [None, None],
            pointed: [NONE; 2],
            boons: Default::default(),
            beams,
            locked: [0; 2],
            held: [NONE; 2],
            away: [0; 2],
            dice,
            proc_dice: Rng::new(hash(&seed) ^ 0x7461_6374_6963_7301),
            lineup,
            status_counts: vec![0; crate::tactics::STATUS_IDS.len()],
            pacts: Default::default(),
            pact_due: i32::MAX,
            flares: gone.map(|side| side.map(|gone| if gone { -1 } else { 0 })),
        }
    }

    /// Produce the starting unit for both combat and the planning stats panel.
    pub fn spawn(r: &Rules, night: u8, s: &Spawn) -> Unit {
        let def = r.unit(s.kind);
        let side = s.kind.side();
        let pos = s.cell.center(side);
        let tough = if side == Side::Zombies {
            let scaling = pm(star(&r.zombie_star, s.star), 1000 + r.march_bonus(night, s.star));
            pm(pm(r.tough, r.zombie_tough), scaling)
        } else { r.tough };
        let scale = r.tactics.star_scale(s.kind, s.star);
        let body = scale.unwrap_or_else(|| star(&r.star_hp, s.star));
        let attack = scale.unwrap_or_else(|| star(&r.star_atk, s.star));
        let mut max_hp = pm(pm(def.hp * HP, body), tough).max(1);
        if let Some(torn) = s.bud {
            let regrow = if r.bud_timed { 0 } else { r.bud_regrow * torn as i32 };
            max_hp = pm(pm(max_hp, r.bud_hp), 1000 + regrow);
        }
        let max_armor = if let Trait::Plate { armor } = &def.special { pm(star(armor, s.star) * HP, tough) } else { 0 };
        Unit {
            who: s.who,
            kind: s.kind,
            side,
            star: s.star,
            ace: s.ace,
            bud: s.bud.is_some(),
            bud_left: s.bud.filter(|_| r.bud_timed).map_or(0, |held| (r.bud_time[0] - held as i32 * crate::TPS as i32).max(1)),
            bud_safe: false,
            home: s.cell,
            pos,
            face: V2::new(side.forward() * 1000, 0),
            hp: max_hp,
            max_hp,
            armor: max_armor,
            max_armor,
            atk: pm(def.atk * HP, attack),
            life: Life::Up,
            life_t: 0,
            wait: 0,
            wind: 0,
            target: NONE,
            stun: 0,
            slow: 0,
            slow_t: 0,
            controls: Vec::new(),
            push: V2::default(),
            push_t: 0,
            push_by: NONE,
            flung: false,
            lit: false,
            marked: false,
            exposed: 0,
            called: NONE,
            charging: matches!(def.special, Trait::Ram { .. }),
            crouch: if let Trait::Ram { wait, .. } = def.special { wait } else { 0 },
            turned: false,
            held_by: NONE,
            risen: false,
            raging: false,
            crossed: false,
            frenzied: false,
            focus: NONE,
            focus_n: 0,
            tunnel: pos,
            last_by: NONE,
            lane: s.cell.row,
            energy: if s.star >= 4 && s.kind.skill() != crate::data::Skill::None { r.energy_start } else { 0 },
            ready: 0,
            kept: 0,
            held: 0,
            asked: None,
            cast: 0,
            cast_at: pos,
            spin: 0,
            spin_dir: V2::default(),
            duck: 0,
            duck_dir: V2::default(),
            dash: V2::default(),
            dash_left: 0,
            herd: Vec::new(),
            taunt: 0,
            taunt_by: NONE,
            shield: 0,
            shield_t: 0,
            regen: 0,
            regen_t: 0,
            regen_by: NONE,
            ult: if s.star >= 5 && s.bud.is_none() && ult::length(s.kind).is_some() { r.ult_ready * 1000 } else { -1 },
            ult_wait: 0,
            in_ult: false,
            dealt: 0,
            healed: 0,
            taken: 0,
            pact_taken: 0,
            pact: Default::default(),
            kills: 0,
            mods: Default::default(),
            effects: Vec::new(),
            procs: Vec::new(),
        }
    }

    /// Brings a unit into a fight that is going on, at any point of the field, in the row it stands in.
    pub fn join(&mut self, r: &Rules, s: &Spawn, at: V2, ev: &mut Vec<Event>) -> u16 {
        let mut u = Battle::spawn(r, self.night, s);
        u.equip(r, &self.lineup);
        (u.pos, u.lane) = (at, target::row_of(at));
        // It has missed the opening: no bracing, no tunnel.
        (u.charging, u.crouch) = (false, 0);
        self.units.push(u);
        self.field.joined(self.units.len(), s.kind);
        let unit = self.units.len() as u16 - 1;
        ev.push(Event::Joined { unit, at });
        unit
    }

    /// Takes a unit off the field without a death: no light goes out, nobody is credited.
    pub fn remove(&mut self, unit: u16, ev: &mut Vec<Event>) {
        let Some(u) = self.units.get_mut(unit as usize).filter(|u| u.alive()) else { return };
        (u.life, u.hp, u.lit, u.marked, u.in_ult) = (Life::Dead, 0, false, false, false);
        u.effects.clear();
        let side = u.side.i();
        if self.ults[side].as_ref().is_some_and(|x| x.by == unit) {
            self.ults[side] = None;
        }
        ev.push(Event::Removed { unit });
    }

    /// Changes the star of a unit in the fight; wounds stay in proportion. Five stars may begin their ultimate at once.
    pub fn restar(&mut self, r: &Rules, unit: u16, star: u8) {
        let Some(u) = self.units.get_mut(unit as usize).filter(|u| u.alive()) else { return };
        let mut new = Battle::spawn(r, self.night, &Spawn { kind: u.kind, star, ace: u.ace, cell: u.home, bud: None, who: u.who });
        new.scale_body(u.mods);
        let part = |now: i32, old: i32, max: i32| if old == 0 { max } else { (now as i64 * max as i64 / old as i64) as i32 };
        (u.hp, u.armor) = (part(u.hp, u.max_hp, new.max_hp).max(1), part(u.armor, u.max_armor, new.max_armor));
        (u.star, u.max_hp, u.max_armor, u.atk, u.bud) = (star, new.max_hp, new.max_armor, new.atk, false);
        if star < 3 {
            // Too small for a skill now: whatever is going on stops.
            (u.cast, u.spin, u.duck, u.dash_left, u.energy, u.ready, u.asked) = (0, 0, 0, 0, 0, 0, None);
        }
        if !u.in_ult {
            u.ult = if new.ult < 0 { -1 } else { 1 };
        }
    }

    /// Advances one step. `input` is indexed by side. Events are appended to `ev`.
    pub fn step(&mut self, r: &Rules, input: &[Input; 2], ev: &mut Vec<Event>) {
        if self.over {
            return;
        }
        if self.tick == 0 {
            if self.pact_due == 0 { self.advance_pacts(r, ev); }
            self.open(r, ev);
        }
        self.burn_flares(r, input, ev);
        self.move_lights(r, input, ev);
        self.move_beams(r, input);
        let mut blows: Vec<Blow> = Vec::new();
        self.run_timers(r, &mut blows, ev);
        self.slide(r, ev);
        self.cast(r, input, &mut blows, ev);
        self.carry_on(r, &mut blows, ev);
        self.ultimates(r, input, &mut blows, ev);
        self.walk(r, &mut blows, ev);
        self.tick_talents(r, &mut blows, ev);
        self.strike(r, &mut blows, ev);
        self.fly(r, &mut blows, ev);
        self.pulse_statuses(r, &mut blows, ev);
        self.land(r, &blows, ev);
        self.expire_statuses();
        self.dawn(r, ev);
        self.bury(r, ev);
        self.tick += 1;
        if self.tick == self.pact_due { self.advance_pacts(r, ev); }
        self.check_end(ev);
    }

    fn open(&mut self, r: &Rules, ev: &mut Vec<Event>) {
        for i in 0..self.units.len() {
            if r.rehearsal.get(i).is_some_and(|c| c.rooted()) { continue; }
            match &r.unit(self.units[i].kind).special {
                Trait::Tunnel { ticks, .. } => {
                    let exit = self.tunnel_exit(i);
                    let u = &mut self.units[i];
                    (u.life, u.life_t, u.tunnel) = (Life::Under, *ticks, exit);
                    ev.push(Event::Tunnel { unit: i as u16, exit, steps: *ticks });
                }
                Trait::Ram { wait, .. } => ev.push(Event::ChargeBrace { unit: i as u16, steps: *wait }),
                _ => {}
            }
        }
    }

    /// The boundary is shared by the HUD and every lane effect, including the initial shield.
    fn flare_lane(at: V2) -> Option<usize> {
        let row = (at.y / crate::fx::CELL + 1).clamp(1, crate::board::ROWS as i32) as u8;
        match crate::board::Tower::of_row(row) {
            crate::board::Tower::Upper => Some(0),
            crate::board::Tower::Lower => Some(1),
            crate::board::Tower::Main => None,
        }
    }

    fn active_flare(&self, side: Side, at: V2) -> Option<usize> {
        Self::flare_lane(at).filter(|&lane| self.flares[side.i()][lane] > 0)
    }

    pub fn flared(&self, side: Side, at: V2) -> bool {
        self.active_flare(side, at).is_some()
    }

    /// Once a night every standing side tower can light its three rows: friends there are lit and shielded, enemies slowed.
    fn burn_flares(&mut self, r: &Rules, input: &[Input; 2], ev: &mut Vec<Event>) {
        for side in Side::BOTH {
            let i = side.i();
            for left in &mut self.flares[i] {
                if *left > 0 {
                    *left = if *left == 1 { -1 } else { *left - 1 };
                }
            }
            let Some(t) = input[i].flare.map(|t| t as usize).filter(|t| *t < 2 && self.flares[i][*t] == 0) else { continue };
            let effect = r.tactics.flares[t];
            self.flares[i][t] = effect.duration;
            // The tower has spent its light: its own beam is dark for a while.
            let beam = &mut self.beams[i][t];
            (beam.state, beam.out, beam.fly) = (BeamState::Off, r.beam_out, 0);
            let tower = if t == 0 { crate::board::Tower::Upper } else { crate::board::Tower::Lower };
            ev.push(Event::Flare { side, tower, steps: effect.duration });
            for n in 0..self.units.len() {
                if self.units[n].side == side && self.units[n].up() && Self::flare_lane(self.units[n].pos) == Some(t) {
                    let u = &mut self.units[n];
                    let amount = pm(u.max_hp, effect.shield);
                    if amount == 0 { continue; }
                    // run_timers consumes a tick before combat later in this very frame.
                    (u.shield, u.shield_t) = (u.shield.max(amount), u.shield_t.max(effect.duration + 1));
                    ev.push(Event::Shielded { unit: n as u16, amount });
                }
            }
        }
    }

    fn move_lights(&mut self, r: &Rules, input: &[Input; 2], ev: &mut Vec<Event>) {
        for side in Side::BOTH {
            let i = side.i();
            // The light follows the hand always; a running ultimate goes where the light goes.
            if let Some(m) = input[i].mouse {
                self.aims[i] = m;
            }
            let meant = input[i].on.map(|n| n as usize).filter(|n| self.units.get(*n).is_some_and(|u| u.up()));
            if let Some(n) = meant {
                self.aims[i] = self.units[n].pos;
            }
            let light = &mut self.lights[i];
            let way = self.aims[i].sub(light.pos);
            light.pos = if way.len() <= r.light_speed { self.aims[i] } else { light.pos.add(way.with_len(r.light_speed)) };
            if light.out > 0 {
                light.out -= 1;
                if light.out == 0 && !light.lost {
                    ev.push(Event::LightOn { side });
                }
            }
            let light = *light;
            let flooded: Vec<bool> = self.units.iter().map(|u| self.flared(side, u.pos)).collect();
            for (n, u) in self.units.iter_mut().enumerate().filter(|(_, u)| u.side == side) {
                let on = u.up() && (light.on() && u.pos.within(light.pos, light.radius) || flooded[n]);
                if on != u.lit {
                    u.lit = on;
                    ev.push(Event::Lit { unit: n as u16, on });
                }
            }
            let old = self.pointed[i];
            let new = if light.on() && r.mark && r.mark_sides[i] {
                let named = meant.filter(|n| self.units[*n].side != side && self.units[*n].pos.within(light.pos, light.radius));
                named.map(|n| n as u16).or_else(|| self.pointed_from(r, side, light.pos)).unwrap_or(NONE)
            } else {
                NONE
            };
            self.pointed[i] = new;
            for (unit, on) in [(old, false), (new, true)] {
                if let Some(u) = self.units.get_mut(unit as usize).filter(|u| old != new && u.marked != on) {
                    u.marked = on;
                    ev.push(Event::Marked { unit, on });
                }
            }
            let fade = (r.expose_steps / crate::TPS as i32).max(1);
            for u in self.units.iter_mut().filter(|u| u.side != side) {
                u.exposed = if u.marked { (u.exposed + 1).min(r.expose_steps) } else { (u.exposed - fade).max(0) };
            }
        }
    }

    /// Notes when a unit turns to somebody only because of a light.
    pub(crate) fn heed(&mut self, r: &Rules, i: usize, target: Option<usize>, ev: &mut Vec<Event>) {
        let glowing = target.filter(|t| self.units[*t].glows());
        let Some(t) = glowing else {
            self.units[i].called = NONE;
            return;
        };
        if self.units[i].called != t as u16 && self.plan_by(r, i, Heed::Nobody).goal != target::Goal::Attack(t) {
            self.units[i].called = t as u16;
            ev.push(Event::Called { unit: i as u16, target: t as u16 });
        }
    }

    /// Attack and walking pace in permille.
    pub(crate) fn rate(&self, r: &Rules, i: usize) -> i32 {
        let u = &self.units[i];
        let mut rate = 1000 + self.beams_on(u.side, i).0 * r.beam_rate;
        if u.lit {
            rate += self.active_flare(u.side, u.pos).map_or(r.lit_rate - 1000, |t| r.tactics.flares[t].haste);
        }
        if let (true, Trait::Rage { rate: fury, .. }) = (u.raging, &r.unit(u.kind).special) {
            rate = pm(rate, *fury);
        }
        if u.frenzied {
            rate = pm(rate, r.frenzy);
        }
        rate = u.hasted(rate).min(r.rate_cap);
        if self.lights[u.side.i()].lost {
            rate = pm(rate, r.ace_dead_rate);
        }
        pm(rate, 1000 - self.slowed(r, i))
    }

    /// Strongest slow in permille; slows do not add up.
    pub(crate) fn slowed(&self, r: &Rules, i: usize) -> i32 {
        let u = &self.units[i];
        if u.unstoppable() { return 0; }
        let chill = u.chill().max(if u.slow_t > 0 { u.slow } else { 0 });
        let held = match self.units.get(u.held_by as usize) {
            Some(n) => match &r.unit(n.kind).special {
                Trait::Intercept { slow } => star(slow, n.star),
                _ => 0,
            },
            None => 0,
        };
        // An enemy in the middle of an ultimate slows everyone down.
        let awe = if self.ults[u.side.foe().i()].is_some() && self.ults[u.side.i()].is_none() { r.ult_slow } else { 0 };
        let glare = self.active_flare(u.side.foe(), u.pos).map_or(0, |t| r.tactics.flares[t].slow);
        chill.max(held).max(awe).max(glare)
    }

    fn run_timers(&mut self, r: &Rules, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        for i in 0..self.units.len() {
            let rate = self.rate(r, i);
            if self.units[i].up() {
                let tick = if self.units[i].star >= 4 && !r.plain.contains(&self.units[i].kind) { r.energy_four } else { r.energy_tick };
                self.gain(r, i, tick);
            }
            let u = &mut self.units[i];
            if u.bud_left > 0 && u.alive() {
                u.bud_left -= 1;
                if u.bud_left == 0 {
                    u.bud_safe = true;
                    ev.push(Event::BudHeld { unit: i as u16 });
                }
            }
            u.stun = (u.stun - 1).max(0);
            u.slow_t = (u.slow_t - 1).max(0);
            u.taunt = (u.taunt - 1).max(0);
            u.duck = (u.duck - 1).max(0);
            if u.shield_t > 0 {
                u.shield_t -= 1;
                if u.shield_t == 0 {
                    u.shield = 0;
                }
            }
            if u.free() {
                u.wait = (u.wait - rate).max(0);
                if u.crouch > 0 {
                    u.crouch -= 1;
                    if u.crouch == 0 && u.charging {
                        ev.push(Event::ChargeStart { unit: i as u16 });
                    }
                }
            }
            match u.life {
                Life::Down => {
                    u.life_t -= 1;
                    if u.life_t <= 0 {
                        if let Trait::Rise { hp, .. } = &r.unit(u.kind).special {
                            u.hp = pm(u.max_hp, star(hp, u.star));
                        }
                        (u.life, u.risen) = (Life::Up, true);
                        ev.push(Event::Rise { unit: i as u16, at: u.pos });
                    }
                }
                Life::Under => {
                    u.life_t -= 1;
                    if u.life_t <= 0 {
                        self.emerge(r, i, ev);
                        blows.extend(self.dug_up(r, i, ev));
                    }
                }
                _ => {}
            }
        }
    }

    fn dawn(&mut self, r: &Rules, ev: &mut Vec<Event>) {
        let late = self.tick - r.dawn;
        if late < 0 || late % 30 != 0 {
            return;
        }
        let stage = late / 30 + 1;
        ev.push(Event::Dawn { stage });
        for u in self.units.iter_mut().filter(|u| u.up() && !self.boons[u.side.i()].safe) {
            u.hp -= pm(u.max_hp, r.dawn_loss * stage);
            if u.in_ult {
                u.hp = u.hp.max(1);
            }
        }
    }

    fn check_end(&mut self, ev: &mut Vec<Event>) {
        let left = Side::BOTH.map(|s| self.units.iter().any(|u| u.side == s && u.alive()));
        self.winner = match left {
            [true, true] => return,
            [true, false] => Some(Side::Plants),
            [false, true] => Some(Side::Zombies),
            [false, false] => None,
        };
        self.over = true;
        ev.push(Event::End { winner: self.winner });
    }

    pub fn save(&self) -> Vec<u8> {
        let mut out = Vec::new();
        self.enc(&mut out);
        out
    }
    pub fn load(mut bytes: &[u8]) -> Option<Battle> {
        let b = Battle::dec(&mut bytes)?;
        (bytes.is_empty() && b.field.valid(&b.units)).then_some(b)
    }
    pub fn hash(&self) -> u64 {
        hash(&self.save())
    }
}
