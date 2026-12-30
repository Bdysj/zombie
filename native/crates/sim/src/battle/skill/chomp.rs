//! The chomper. Whoever is weak enough goes down whole; then he chews and can do nothing else, twice as fast in the light. When he
//! has done he is better, and from four stars on the bones fly out again.
//!
//! His state lives in fields nobody else of his kind needs: `herd` whom he has in his belly, `focus_n` steps he still chews,
//! `spin_dir.x` steps he still keeps his mouth open for a second one at five stars.

use super::{in_front, VOLLEY_GAP};
use crate::battle::target::row_of;
use crate::battle::{Battle, Blow, Cause, Event, Input, Make, Shot, Ult, Unit};
use crate::board::Side;
use crate::data::{Kind, Rules, Skill, Trait, BONES, CHEW_STEPS, GAPE_COS, GAPE_REACH, GAPE_SHUT, GAPE_STEPS, GAPE_SUCK, SECOND_STEPS};
use crate::fx::{mc, pm, sweep, CELL, V2};

/// Steps until he snaps at somebody he can swallow, however long the wait after the last bite would still be.
const SNAP: i32 = 12;
/// What he does to somebody weak enough who is too big or too strong to go down, in permille of a bite.
const HARD_BITE: i32 = 3000;
/// How far from him somebody he fetches is put down, and how long that one is dazed.
const PLATE: i32 = 1000;
const FETCHED: i32 = 15;
/// Half the width of a bone on top of the body it meets, and the steps it flies.
const BONE_WIDE: i32 = 250;
const BONE_FLIGHT: i32 = 22;
/// His ultimate: how far before him the mouth is, how fast it draws somebody in (thousandths of a cell per step, far off and at the
/// mouth), how far the bite reaches, below which share of life he swallows whom it meets, what it does to the others, how far
/// they are thrown, and the steps he announces it.
const MOUTH: i32 = 1100;
const DRAW: [i32; 2] = [60, 150];
const BITE_REACH: i32 = 1500;
const BITE_LINE: i32 = 500;
const BITE_DAMAGE: i32 = 3500;
const BITE_PUSH: i32 = 1300;
const BITE_NOTE: i32 = 6;

/// Too big to go down.
fn bulky(k: Kind) -> bool {
    matches!(k, Kind::Gargantuar | Kind::Yeti)
}

impl Unit {
    /// Has somebody in his mouth and can do nothing else.
    pub fn chewing(&self) -> bool {
        self.kind == Kind::Chomper && self.up() && self.focus_n > 0 && !self.in_ult
    }
    /// Whom he has swallowed and not yet digested.
    pub fn belly(&self) -> &[u16] {
        if self.kind == Kind::Chomper { &self.herd } else { &[] }
    }
}

impl Battle {
    /// What is left of `n`, armour and shield included, is at most `line` permille, and nothing protects him.
    fn weak(&self, n: usize, line: i32) -> bool {
        let f = &self.units[n];
        let left = f.hp as i64 + f.armor as i64 + f.shield as i64 + f.status_shield() as i64;
        f.up() && f.hp > 0 && !f.in_ult && !self.boons[f.side.i()].safe && left * 1000 <= line as i64 * (f.max_hp as i64 + f.max_armor as i64)
    }
    fn line(&self, r: &Rules, i: usize) -> i32 {
        self.trait_at(r, i, |t| if let Trait::Devour { line, .. } = t { Some(*line) } else { None }).unwrap_or(0)
    }
    fn fits(&self, n: usize) -> bool {
        !bulky(self.units[n].kind) && self.units[n].star < 5
    }
    /// `i` could swallow `n` right now, were he close enough.
    pub fn edible(&self, r: &Rules, i: usize, n: usize) -> bool {
        self.units[i].kind == Kind::Chomper && self.fits(n) && self.weak(n, self.line(r, i))
    }
    /// Whom he goes for instead of the nearest: one he can swallow. Whom the light points at always comes first.
    pub(crate) fn morsel(&self, r: &Rules, i: usize) -> Option<usize> {
        let me = &self.units[i];
        if me.kind != Kind::Chomper || self.taunter(i).is_some() {
            return None;
        }
        let range = mc(r.unit(me.kind).range);
        let named = self.pointed[me.side.i()] as usize;
        if self.units.get(named).is_some_and(|f| f.up() && f.side != me.side && f.pos.within(me.pos, range)) {
            return Some(named);
        }
        self.foes(me.side).filter(|(n, f)| f.pos.within(me.pos, range) && self.edible(r, i, *n)).min_by_key(|(n, f)| (f.pos.dist2(me.pos), *n)).map(|(n, _)| n)
    }

    /// One step of everything that belongs to him.
    pub(super) fn chomp(&mut self, r: &Rules, i: usize, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        if u.kind != Kind::Chomper || !u.free() || u.in_ult {
            return;
        }
        if u.focus_n > 0 {
            let u = &mut self.units[i];
            u.focus_n = (u.focus_n - if u.lit { 2 } else { 1 }).max(0);
            if u.focus_n == 0 {
                self.digest(r, i, ev);
            }
            return;
        }
        if u.spin_dir.x > 0 {
            let u = &mut self.units[i];
            u.spin_dir.x -= 1;
            // Nobody else has come: he shuts his mouth.
            if u.spin_dir.x == 0 && u.wind == 0 {
                u.focus_n = CHEW_STEPS;
                return;
            }
            u.spin_dir.x = u.spin_dir.x.max(1);
        }
        let u = &self.units[i];
        if u.wind == 0 && u.wait > SNAP * 1000 && self.morsel(r, i).is_some_and(|n| self.edible(r, i, n)) {
            self.units[i].wait = SNAP * 1000;
        }
    }

    /// His bite: down in one if `t` is weak enough.
    pub(crate) fn bite(&mut self, r: &Rules, i: usize, t: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        if self.edible(r, i, t) {
            return self.gulp(r, i, t, Cause::Melee, ev);
        }
        let me = &self.units[i];
        let share = if self.weak(t, self.line(r, i)) { HARD_BITE } else { 1000 };
        blows.push(Blow { by: i as u16, to: t as u16, amount: pm(me.atk, share), dir: self.units[t].pos.sub(me.pos), cause: Cause::Melee });
    }

    /// `n` is gone, whole. He never rises again.
    fn gulp(&mut self, r: &Rules, i: usize, n: usize, cause: Cause, ev: &mut Vec<Event>) {
        let dir = self.units[n].pos.sub(self.units[i].pos);
        let f = &mut self.units[n];
        let (lost, armor, at) = (f.hp.max(0), f.armor, f.pos);
        f.taken += lost + armor;
        (f.hp, f.armor, f.shield, f.risen, f.flung, f.last_by) = (0, 0, 0, true, false, i as u16);
        ev.push(Event::Hit { by: i as u16, to: n as u16, lost, armor: 0, at, dir, back: false, cause });
        self.on_contact(r, i, n, cause, ev);
        let u = &mut self.units[i];
        u.dealt += lost + armor;
        u.herd.push(n as u16);
        if u.star >= 5 && u.herd.len() < 2 {
            u.spin_dir.x = SECOND_STEPS;
        } else {
            (u.focus_n, u.spin_dir.x) = (CHEW_STEPS, 0);
        }
    }

    /// Chewed up: every one of them does him good, and from four stars on their bones fly at the enemy.
    fn digest(&mut self, r: &Rules, i: usize, ev: &mut Vec<Event>) {
        let count = std::mem::take(&mut self.units[i].herd).len();
        if let Trait::Devour { heal, .. } = &r.unit(Kind::Chomper).special {
            let share = (heal * count as i32).min(1000);
            self.mend(i, i, pm(self.units[i].max_hp, share), false, ev);
        }
        let u = &self.units[i];
        let Skill::Fetch { bone, .. } = u.kind.skill() else { return };
        if !r.skills || u.star < 4 {
            return;
        }
        let (side, pos, damage) = (u.side, u.pos, pm(pm(u.atk, r.skill_power[u.kind as usize]), bone[u.star as usize - 4]));
        let named = self.pointed[side.i()] as usize;
        // Whom the light points at, then the way through as many as possible, the nearest of equals.
        let met = |to: V2| self.foes(side).filter(|(_, f)| sweep(pos, to.sub(pos).with_len(mc(r.shot_speed / 30 * BONE_FLIGHT)), f.pos, mc(r.body + BONE_WIDE)).is_some()).count();
        let mut goals: Vec<(bool, usize, i64, V2)> = self.foes(side).filter(|(_, f)| f.pos != pos).map(|(n, f)| (n != named, usize::MAX - met(f.pos), f.pos.dist2(pos), f.pos)).collect();
        goals.sort_by_key(|g| (g.0, g.1, g.2));
        if goals.is_empty() {
            return;
        }
        for k in 0..count.min(BONES) {
            let way = goals[k % goals.len()].3.sub(pos);
            let shot = Shot {
                id: self.next_shot, by: i as u16, side, pos, vel: way.with_len(r.shot_speed), left: BONE_FLIGHT, damage, width: mc(BONE_WIDE), pierce: true, hit: vec![], make: Make::Heavy, burst: 0,
                wait: k as i32 * VOLLEY_GAP,
            };
            if k == 0 {
                self.units[i].face = way.with_len(1000);
                ev.push(Event::ShotFired { shot: shot.id, by: shot.by, at: pos, vel: shot.vel });
            }
            self.shots.push(shot);
            self.next_shot += 1;
        }
    }

    /// Whom he would fetch: the weakest within reach.
    pub(super) fn fetchable(&self, i: usize, reach: i32) -> Option<V2> {
        let me = &self.units[i];
        let share = |f: &Unit| (f.hp as i64 + f.armor as i64) * 10_000 / (f.max_hp as i64 + f.max_armor as i64).max(1);
        self.foes(me.side).filter(|(_, f)| f.hp > 0 && !f.in_ult && f.pos.within(me.pos, reach)).min_by_key(|(n, f)| (share(f), f.pos.dist2(me.pos), *n)).map(|(_, f)| f.pos)
    }

    /// The neck shoots out: whoever is weak enough goes down at once, anybody else is bitten and put down in front of his mouth.
    pub(super) fn fetch(&mut self, r: &Rules, i: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        let u = &self.units[i];
        let Skill::Fetch { reach, damage, .. } = u.kind.skill() else { return };
        let (pos, at, amount) = (u.pos, u.cast_at, pm(pm(u.atk, r.skill_power[u.kind as usize]), damage[(u.star as usize - 3).min(2)]));
        // He may have walked on a little in the meantime.
        let Some(n) = self.foes(u.side).filter(|(_, f)| f.hp > 0 && f.pos.within(pos, mc(reach + 600))).min_by_key(|(n, f)| (f.pos.dist2(at), *n)).map(|(n, _)| n) else { return };
        if self.edible(r, i, n) {
            return self.gulp(r, i, n, Cause::Skill, ev);
        }
        let way = pos.sub(self.units[n].pos);
        blows.push(Blow { by: i as u16, to: n as u16, amount, dir: V2::new(-way.x, -way.y), cause: Cause::Skill });
        let far = ((way.len() as i64 * 1000 / CELL as i64) as i32 - PLATE).max(0);
        let far = if bulky(self.units[n].kind) { far / 2 } else { far };
        if far > 100 {
            self.shove(r, n, way, far, i as u16, ev);
        }
        self.stun(r, n, FETCHED, ev);
        let u = &mut self.units[i];
        u.wait = u.wait.min(SNAP * 1000);
    }

    /// He opens his mouth as wide as it goes and draws in everybody before him; then it shuts. Whoever is weak goes down, however
    /// many they are. He turns after the light, slowly once he draws. `hit` holds whom he has got hold of.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn inhale(&mut self, r: &Rules, i: usize, u: &mut Ult, t: i32, hand: Input, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) -> bool {
        let (by, side, pos) = (i as u16, self.units[i].side, self.units[i].pos);
        let shut = GAPE_STEPS + GAPE_SUCK;
        let want = hand.mouse.or_else(|| u.trail.last().copied()).map(|m| m.sub(pos)).filter(|w| *w != V2::default());
        if let Some(w) = want.filter(|_| t < shut) {
            let (face, w) = (self.units[i].face, w.with_len(1000));
            let on = if t <= GAPE_STEPS { w } else { V2::new(face.x * 11 + w.x, face.y * 11 + w.y).with_len(1000) };
            if on != V2::default() {
                self.units[i].face = on;
            }
        }
        let face = self.units[i].face;
        let mouth = pos.add(face.with_len(mc(MOUTH)));
        if t == GAPE_STEPS {
            ev.push(Event::UltStroke { unit: by, from: pos, dir: face });
        }
        if t > GAPE_STEPS && t < shut {
            let drawn: Vec<usize> = self.foes(side).filter(|(_, f)| f.hp > 0 && !f.in_ult && !f.unstoppable() && in_front(pos, face, f.pos, mc(GAPE_REACH) + mc(r.body), GAPE_COS)).map(|(n, _)| n).collect();
            for n in drawn {
                if !u.hit.contains(&(n as u16)) {
                    u.hit.push(n as u16);
                    self.interrupt(n, ev);
                }
                let f = &mut self.units[n];
                let way = mouth.sub(f.pos);
                let near = 1000 - (way.len() as i64 * 1000 / mc(GAPE_REACH) as i64).min(1000) as i32;
                let speed = mc(DRAW[0] + pm(DRAW[1] - DRAW[0], near)) / if bulky(f.kind) { 2 } else { 1 };
                f.pos = if way.len() <= speed { mouth } else { f.pos.add(way.with_len(speed)) };
                (f.push, f.push_t, f.push_by, f.lane) = (V2::default(), 2, by, row_of(f.pos));
            }
        }
        if t == shut - BITE_NOTE {
            ev.push(Event::UltLast { unit: by, from: pos, dir: face, hit_in: BITE_NOTE });
        }
        if t == shut {
            let met: Vec<usize> = self.foes(side).filter(|(_, f)| f.hp > 0 && f.pos.within(mouth, mc(BITE_REACH) + mc(r.body))).map(|(n, _)| n).collect();
            for (k, n) in met.into_iter().enumerate() {
                if self.fits(n) && self.weak(n, BITE_LINE) {
                    self.gulp(r, i, n, Cause::Ult, ev);
                    u.kills += 1;
                    continue;
                }
                let f = &self.units[n];
                // From above, so nobody is struck in the back.
                blows.push(Blow { by, to: n as u16, amount: pm(self.power(r, i), BITE_DAMAGE), dir: V2::new(-f.face.x, -f.face.y), cause: Cause::Ult });
                // Thrown apart like a fan, for they lie on one heap.
                let turn = [0, 500, -500, 1000, -1000][k % 5];
                self.shove(r, n, V2::new(face.x - pm(face.y, turn), face.y + pm(face.x, turn)), BITE_PUSH, by, ev);
            }
        }
        let done = t >= shut + GAPE_SHUT;
        let me = &mut self.units[i];
        if done && !me.herd.is_empty() {
            (me.focus_n, me.spin_dir.x) = (CHEW_STEPS, 0);
        }
        done
    }

    /// How many of the enemies of `side` somebody at `from` would draw in if he opened his mouth towards `at`.
    pub fn drawn_in(&self, side: Side, from: V2, at: V2) -> usize {
        self.foes(side).filter(|(_, f)| f.hp > 0 && in_front(from, at.sub(from), f.pos, mc(GAPE_REACH), GAPE_COS)).count()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::battle::{Life, Setup, Spawn};
    use crate::data::Kind::*;

    /// The chomper at (0, 0) and enemies who stand where they are told, in cells from him, with so much of their life left (permille).
    fn at(star: u8, foes: &[(Spawn, (i32, i32), i32)]) -> (Rules, Battle) {
        let mut units = vec![Spawn::new(Chomper, star, 2, 3)];
        units.extend(foes.iter().map(|f| f.0.clone()));
        let r = Rules::flat();
        let mut b = Battle::new(&r, &Setup { units, side_towers: [2, 2], ..Setup::default() });
        b.lights.iter_mut().for_each(|l| l.lost = true);
        b.units[0].ult = -1;
        (b.units[0].hp, b.units[0].max_hp) = (b.units[0].max_hp / 2, b.units[0].max_hp);
        let me = b.units[0].pos;
        for (u, (_, (x, y), left)) in b.units[1..].iter_mut().zip(foes) {
            (u.pos, u.stun, u.armor, u.charging, u.life) = (me.add(V2::mc(*x, *y)), 9999, 0, false, Life::Up);
            u.hp = pm(u.max_hp + u.max_armor, *left);
            u.ult = -1;
        }
        (r, b)
    }
    fn go(r: &Rules, b: &mut Battle, steps: i32) -> Vec<(i32, Event)> {
        let mut out = vec![];
        for _ in 0..steps {
            let mut ev = vec![];
            b.step(r, &[Input::default(); 2], &mut ev);
            out.extend(ev.into_iter().map(|e| (b.tick, e)));
        }
        out
    }
    fn dead(b: &Battle, n: usize) -> bool {
        b.units[n].life == Life::Dead
    }
    /// Somebody far away and healthy, so that the fight goes on.
    fn far() -> (Spawn, (i32, i32), i32) {
        (Spawn::new(Buckethead, 1, 5, 7), (7000, 0), 1000)
    }

    #[test]
    fn the_weak_go_down_whole_and_never_rise_and_the_rest_is_bitten() {
        for (star, left, down) in [(1, 290, true), (1, 350, false), (2, 390, true), (2, 450, false)] {
            let (r, mut b) = at(star, &[(Spawn::new(Normal, star, 1, 3), (1300, 0), left), far()]);
            b.units[1].max_hp *= 100;
            b.units[1].hp *= 100;
            go(&r, &mut b, 14);
            assert_eq!(dead(&b, 1), down, "{star} stars, {left} left");
            assert_eq!(b.units[0].chewing(), down);
            go(&r, &mut b, 40);
            assert_eq!(b.units[1].up(), !down, "a sleepwalker does not get up in his belly");
        }
    }

    #[test]
    fn he_chews_three_seconds_or_half_of_it_in_the_light_and_is_better_afterwards() {
        let meal = |lit: bool| {
            // Somebody healthy right beside him has peace as long as he chews.
            let (r, mut b) = at(1, &[(Spawn::new(Normal, 1, 1, 3), (1200, 0), 100), (Spawn::new(Buckethead, 1, 1, 4), (0, 1300), 1000)]);
            (b.units[2].max_hp, b.units[2].hp) = (90_000_000, 90_000_000);
            if lit {
                let p = b.units[0].pos;
                (b.lights[0].lost, b.lights[0].pos, b.aims[0], b.lights[0].radius) = (false, p, p, mc(500));
            }
            let was = b.units[0].hp;
            let ev = go(&r, &mut b, 130);
            let when = |f: &dyn Fn(&Event) -> bool| ev.iter().find(|x| f(&x.1)).map(|x| x.0).unwrap();
            let (eaten, healed) = (when(&|e| matches!(e, Event::Hit { by: 0, to: 1, .. })), when(&|e| matches!(e, Event::Heal { by: 0, .. })));
            assert!(when(&|e| matches!(e, Event::Hit { by: 0, to: 2, .. })) > healed);
            assert_eq!(b.units[0].hp, was + b.units[0].max_hp / 4);
            healed - eaten
        };
        assert_eq!((meal(false), meal(true)), (CHEW_STEPS, CHEW_STEPS / 2));
    }

    #[test]
    fn the_big_and_the_five_star_ones_do_not_go_down_but_get_a_hard_bite() {
        for (foe, left, times) in [(Spawn::new(Gargantuar, 1, 1, 3), 200, 3), (Spawn::new(Charger, 5, 1, 3), 200, 3), (Spawn::new(Gargantuar, 1, 1, 3), 900, 1)] {
            let (r, mut b) = at(1, &[(foe, (1200, 0), left), far()]);
            (b.units[1].max_hp, b.units[1].hp, b.units[1].max_armor) = (b.units[1].max_hp * 100, b.units[1].hp * 100, 0);
            let was = b.units[1].hp;
            go(&r, &mut b, 14);
            assert_eq!((was - b.units[1].hp, b.units[0].chewing()), (b.units[0].atk * times, false));
        }
    }

    #[test]
    fn three_stars_fetch_the_weakest_within_three_cells() {
        let run = |left: i32, kind: Kind| {
            let (r, mut b) = at(3, &[(Spawn::new(kind, 3, 1, 3), (2900, 0), left), (Spawn::new(Buckethead, 3, 1, 6), (0, 2500), 1000), far()]);
            b.units.iter_mut().skip(1).for_each(|u| (u.max_hp, u.hp) = (u.max_hp * 100, u.hp * 100));
            b.units[0].energy = r.energy_full;
            let ev = go(&r, &mut b, r.cast_time + 14);
            assert!(ev.iter().any(|(_, e)| matches!(e, Event::Hit { by: 0, to: 1, cause: Cause::Skill, .. })));
            assert!(!ev.iter().any(|(_, e)| matches!(e, Event::Hit { to: 2, .. })));
            let far = b.units[1].pos.sub(b.units[0].pos).len() * 100 / CELL;
            (dead(&b, 1), far)
        };
        assert!(run(200, Normal).0);
        let (gone, near) = run(800, Normal);
        assert!(!gone && (95..=115).contains(&near), "put down at his mouth: {near}");
        let (gone, half) = run(100, Gargantuar);
        assert!(!gone && half > 160, "too heavy to be drawn all the way: {half}");
    }

    #[test]
    fn four_stars_spit_the_bone_through_a_whole_line_and_five_have_two() {
        let run = |star: u8| {
            let mut foes = vec![(Spawn::new(Normal, 3, 1, 3), (1200, 0), 100), (Spawn::new(Buckethead, 3, 2, 3), (3500, 0), 1000), (Spawn::new(Buckethead, 3, 4, 3), (5000, 0), 1000)];
            foes.push((Spawn::new(Normal, 3, 1, 4), (0, 1200), 100));
            let (r, mut b) = at(star, &foes);
            for n in [2, 3] {
                (b.units[n].max_hp, b.units[n].hp) = (90_000_000, 90_000_000);
            }
            let (mut struck, mut meals) = ([0, 0], 0);
            for _ in 0..170 {
                b.units[0].energy = 0;
                let was = b.units[0].belly().len();
                for (_, e) in go(&r, &mut b, 1) {
                    if let Event::Hit { by: 0, to: to @ (2 | 3), cause: Cause::Skill, .. } = e {
                        struck[to as usize - 2] += 1;
                    }
                }
                meals = meals.max(was);
            }
            assert_eq!(Battle::load(&b.save()).unwrap(), b);
            (struck, meals)
        };
        assert_eq!(run(3), ([0, 0], 1));
        assert_eq!(run(4), ([1, 1], 1));
        assert_eq!(run(5), ([2, 2], 2));
    }

    #[test]
    fn five_stars_shut_the_mouth_when_nobody_else_comes() {
        let (r, mut b) = at(5, &[(Spawn::new(Normal, 3, 1, 3), (1200, 0), 100), far()]);
        go(&r, &mut b, 13);
        assert!(dead(&b, 1) && !b.units[0].chewing());
        go(&r, &mut b, SECOND_STEPS + 2);
        assert!(b.units[0].chewing());
    }

    #[test]
    fn he_draws_in_whoever_stands_where_the_light_points_and_bites_once() {
        // Two weak ones and a healthy one before him, one behind him, and a giant.
        let foes = [(Spawn::new(Normal, 2, 1, 3), (4500, 300), 400), (Spawn::new(Charger, 2, 1, 4), (4000, -900), 450), (Spawn::new(Buckethead, 2, 1, 5), (3500, 0), 1000), (Spawn::new(Normal, 2, 1, 6), (-1500, 2500), 300), (Spawn::new(Gargantuar, 2, 1, 2), (3000, 900), 300)];
        let (r, mut b) = at(5, &foes);
        for n in [3, 5] {
            (b.units[n].max_hp, b.units[n].hp) = (b.units[n].max_hp * 1000, b.units[n].hp * 1000);
        }
        b.units[0].ult = 1;
        let (goal, back) = (b.units[1].pos, b.units[4].pos);
        let (mut bites, mut end, mut met) = (vec![], false, vec![]);
        for _ in 0..200 {
            let mut now = vec![];
            b.step(&r, &[Input::light(goal), Input::default()], &mut now);
            for e in &now {
                if let Event::Hit { by: 0, to, cause: Cause::Ult, .. } = e {
                    bites.push(b.tick);
                    met.push(*to);
                }
                end |= matches!(e, Event::UltEnd { kills: 2, .. });
            }
            if end {
                break;
            }
        }
        met.sort();
        assert_eq!(met, [1, 2, 3, 5]);
        assert!(end && bites.iter().all(|t| *t == bites[0]), "all in one bite: {bites:?}");
        assert!(dead(&b, 1) && dead(&b, 2) && b.units[3].up() && b.units[5].up());
        assert_eq!((b.units[4].pos, b.units[4].hp), (back, b.units[4].hp));
        assert!(b.units[0].chewing() && b.units[0].belly().len() == 2);
    }

    #[test]
    fn a_fight_against_him_alone_always_ends() {
        for kind in [Normal, Buckethead, Gargantuar, Digger, Catapult, Charger, Newspaper] {
            for star in [1, 5] {
                let r = Rules { dawn: 100_000, ..Rules::flat() };
                let mut b = Battle::new(&r, &Setup { units: vec![Spawn::new(Chomper, star, 1, 3), Spawn::new(kind, star, 2, 5)], side_towers: [2, 2], ..Setup::default() });
                go(&r, &mut b, 3000);
                assert!(b.over, "{kind:?} with {star} stars");
            }
        }
    }
}
