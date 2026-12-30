//! The coffin thrower: slow, heavy, one at a time. Everything he throws is a `Lob`; what a coffin does besides its damage is here.

use super::super::{star, Battle, Blow, Cause, Event, Lob, Make, Spawn, Ult};
use crate::board::{HEIGHT, WIDTH};
use crate::data::{Kind, Rules, Skill, Trait, COFFIN_CLOSE, COFFIN_FLIGHT, COFFIN_GRIP, COFFIN_PIN, COFFIN_SECOND, DREAM_CROWD, ZIP_AT, ZIP_FLIGHT, ZIP_LAST, ZIP_LONG};
use crate::fx::{mc, pm, V2};

/// Share of his plain blow that is left when somebody stands right in front of him.
const POKE: i32 = 200;
/// The two coffins of a throw at five stars, each in permille of the attack.
const PAIR: i32 = 700;
/// His ultimate: what a coffin of the line and the last one do, how far they reach, and how long they daze.
const ZIP_DAMAGE: [i32; 2] = [400, 1400];
const ZIP_RADIUS: [i32; 2] = [1000, 2200];
const ZIP_DAZE: [i32; 2] = [8, 40];

impl Battle {
    /// The line his ultimate lays through `to`: along the way from him, moved so that both ends lie on the board.
    pub fn coffin_line(from: V2, to: V2) -> [V2; 2] {
        let way = if to == from { V2::new(-1000, 0) } else { to.sub(from) };
        let half = way.with_len(mc(ZIP_LONG) / 2);
        let back = |p: V2| V2::new(p.x.clamp(0, WIDTH) - p.x, p.y.clamp(0, HEIGHT) - p.y);
        let (a, b) = (to.sub(half), to.add(half));
        // The far end first; what the near end still sticks out is cut off.
        let shift = back(b);
        let a = a.add(shift);
        [a.add(back(a)), b.add(shift)]
    }

    /// A plain throw. Too close for the machine he can only poke with it.
    pub(crate) fn hurl(&mut self, r: &Rules, i: usize, t: usize, blows: &mut Vec<Blow>, ev: &mut Vec<Event>) {
        self.units[i].focus_n = 1; // This engine has used its opening volley.
        let me = &self.units[i];
        let (by, side, from, atk, five, to) = (i as u16, me.side, me.pos, me.atk, me.star >= 5, self.units[t].pos);
        if from.within(to, mc(COFFIN_CLOSE)) {
            blows.push(Blow { by, to: t as u16, amount: pm(atk, POKE), dir: to.sub(from), cause: Cause::Melee });
            return;
        }
        let radius = if let Trait::Splash { radius } = &r.unit(me.kind).special { mc(star(radius, me.star)) } else { mc(700) };
        let one = Lob { id: 0, by, side, from, to, left: COFFIN_FLIGHT, damage: if five { pm(atk, PAIR) } else { atk }, radius, make: Make::Plain, hops: 0 };
        // The second one is for whoever stands closest to the first victim; alone he gets both.
        let next = self.foes(side).filter(|(n, f)| *n != t && f.hp > 0 && !from.within(f.pos, mc(COFFIN_CLOSE))).min_by_key(|(n, f)| (f.pos.dist2(to), *n)).map_or(to, |(_, f)| f.pos);
        self.lob(one, ev);
        if five {
            self.lob(Lob { to: next, left: COFFIN_FLIGHT + COFFIN_SECOND, ..one }, ev);
        }
    }

    /// A coffin has come down: it pins whom it fell on, a big one everybody around, and from four stars on somebody climbs out.
    pub(crate) fn coffin_landed(&mut self, r: &Rules, l: Lob, ev: &mut Vec<Event>) {
        let u = &self.units[l.by as usize];
        let (true, stars) = (u.kind == Kind::Catapult, u.star) else { return };
        let mut near: Vec<(i64, usize)> = self.foes(l.side).filter(|(_, f)| f.hp > 0 && f.pos.within(l.to, l.radius)).map(|(n, f)| (f.pos.dist2(l.to), n)).collect();
        near.sort();
        let steps = match (l.make, u.kind.skill()) {
            (Make::Plain, _) => {
                near.truncate(1);
                star(&COFFIN_PIN, stars)
            }
            (Make::Heavy, Skill::Coffin { daze, .. }) => daze[(stars.max(3) as usize - 3).min(2)],
            (Make::Giant, _) => ZIP_DAZE[1],
            _ => ZIP_DAZE[0],
        };
        for (_, n) in near {
            self.stun(r, n, steps, ev);
        }
        if l.make == Make::Heavy && stars >= 4 {
            self.climb_out(r, l, stars, ev);
        }
    }

    /// A small sleepwalker sits up in the coffin and clings to those around: for a while they hit nobody but him. He belongs to
    /// this night only, see `Unit::dreamt`, and does not come when his side is a crowd already.
    fn climb_out(&mut self, r: &Rules, l: Lob, stars: u8, ev: &mut Vec<Event>) {
        let Skill::Coffin { guest, grip, .. } = self.units[l.by as usize].kind.skill() else { return };
        if self.units.iter().filter(|f| f.side == l.side && f.alive()).count() >= DREAM_CROWD {
            return;
        }
        let fwd = l.side.forward();
        let places = [(0, 0), (-800, 0), (-600, 700), (-600, -700), (0, 900), (0, -900), (800, 0)].map(|(x, y)| l.to.add(V2::mc(x * fwd, y)));
        let free = |p: &V2| (0..=WIDTH).contains(&p.x) && (0..=HEIGHT).contains(&p.y) && self.units.iter().all(|f| !f.up() || !f.pos.within(*p, mc(700)));
        let Some(at) = places.into_iter().find(free) else { return };
        let home = self.units[l.by as usize].home;
        let n = self.join(r, &Spawn { kind: Kind::Normal, star: if stars >= 5 { 2 } else { 1 }, ace: false, cell: home, bud: None, who: None }, at, ev);
        let f = &mut self.units[n as usize];
        // He is over the line without having walked there, and first has to get his legs out.
        (f.hp, f.risen, f.focus, f.wait, f.turned, f.crossed) = (pm(f.max_hp, guest), true, l.by, 15_000, true, true);
        let held: Vec<usize> = self.foes(l.side).filter(|(_, f)| f.hp > 0 && f.pos.within(at, mc(grip))).map(|(n, _)| n).collect();
        for m in held {
            if self.units[m].unstoppable() { continue; }
            (self.units[m].taunt, self.units[m].taunt_by) = (COFFIN_GRIP, n);
            ev.push(Event::Taunted { unit: m as u16, by: n, steps: COFFIN_GRIP });
        }
    }

    /// A line of coffins through the spot the light points at, faster and faster, and the last one, a giant, on the spot itself.
    pub(crate) fn zip(&mut self, r: &Rules, i: usize, u: &Ult, t: i32, aim: Option<V2>, ev: &mut Vec<Event>) {
        let pos = self.units[i].pos;
        let Some(to) = aim.or_else(|| u.trail.last().copied()) else { return };
        let way = to.sub(pos);
        if way != V2::default() {
            self.units[i].face = way.with_len(1000);
        }
        let last = t == ZIP_LAST;
        let Some(n) = ZIP_AT.iter().position(|x| *x == t).or(last.then_some(0)) else { return };
        let [a, b] = Battle::coffin_line(pos, to);
        let span = b.sub(a);
        let part = |v: i32| (v as i64 * n as i64 / (ZIP_AT.len() as i64 - 1)) as i32;
        let spot = if last { to } else { a.add(V2::new(part(span.x), part(span.y))) };
        if last {
            ev.push(Event::UltLast { unit: i as u16, from: pos, dir: self.units[i].face, hit_in: ZIP_FLIGHT[1] });
        } else {
            ev.push(Event::UltStroke { unit: i as u16, from: pos, dir: way });
        }
        let k = last as usize;
        let l = Lob { id: 0, by: i as u16, side: self.units[i].side, from: pos, to: spot, left: ZIP_FLIGHT[k], damage: pm(self.power(r, i), ZIP_DAMAGE[k]), radius: mc(ZIP_RADIUS[k]), make: if last { Make::Giant } else { Make::Stream }, hops: 0 };
        self.lob(l, ev);
    }
}

#[cfg(test)]
mod tests {
    use super::super::super::*;
    use crate::data::{Kind, Kind::*, COFFIN_CLOSE, COFFIN_GRIP, DREAM_CROWD, ZIP_AT, ZIP_FLIGHT, ZIP_LAST};
    use crate::fx::{mc, V2};
    use crate::Rules;

    fn field(r: &Rules, units: Vec<Spawn>) -> Battle {
        Battle::new(r, &Setup { units, side_towers: [2, 2], ..Setup::default() })
    }
    fn run(r: &Rules, b: &mut Battle, steps: i32, input: Input) -> Vec<Event> {
        let mut ev = vec![];
        for _ in 0..steps {
            b.step(r, &[Input::default(), input], &mut ev);
        }
        ev
    }
    fn thrown(ev: &[Event]) -> Vec<(V2, i32)> {
        ev.iter().filter_map(|e| if let Event::LobThrown { to, radius, .. } = e { Some((*to, *radius)) } else { None }).collect()
    }

    #[test]
    fn screened_he_stays_where_he_is_and_throws_over_the_front_at_the_last_one() {
        let r = Rules::flat();
        let mut b = field(&r, vec![Spawn::new(Catapult, 1, 5, 4), Spawn::new(Sunflower, 1, 5, 4), Spawn::new(Nut, 1, 1, 4), Spawn::new(Normal, 1, 4, 4)]);
        let (home, back) = (b.units[0].pos, b.units[1].pos);
        let ev = run(&r, &mut b, 75, Input::default());
        assert_eq!(b.units[0].pos, home);
        assert_eq!(thrown(&ev)[0].0, back);
        assert!(ev.iter().any(|e| matches!(e, Event::Stunned { unit: 1, .. })) && !ev.iter().any(|e| matches!(e, Event::Hit { to: 2, by: 0, .. })));
    }
    #[test]
    fn from_every_corner_somebody_is_reached_and_the_fight_ends() {
        let r = Rules::flat();
        for (mine, his) in [(1, 7), (7, 1), (4, 4)] {
            let mut b = field(&r, vec![Spawn::new(Catapult, 1, 5, mine), Spawn::new(Sunflower, 1, 5, his)]);
            run(&r, &mut b, 1500, Input::default());
            assert!(b.over && b.winner == Some(crate::Side::Zombies));
            assert!(b.units[0].pos.x > crate::board::LINE_X, "he never leaves his own half");
        }
    }
    #[test]
    fn live_rules_last_chomper_reaches_the_corner_slinger_before_dawn() {
        let r = Rules::default();
        let mut b = field(&r, vec![Spawn::new(Catapult, 1, 5, 7), Spawn::new(Chomper, 1, 5, 3)]);
        let plant = b.units[1].pos;
        let mut opening = 0;
        let mut contact = None;
        let mut first_bite = None;
        for t in 1..r.dawn {
            let ev = run(&r, &mut b, 1, Input::default());
            if b.units[0].pos.within(plant, mc(r.unit(Chomper).range)) { contact.get_or_insert(t); }
            opening += thrown(&ev).len();
            if ev.iter().any(|e| matches!(e, Event::Hit { by: 1, to: 0, .. })) { first_bite = Some(t); break; }
            if b.over { break; }
        }
        assert_eq!(opening, 1);
        assert!(contact.is_some() && first_bite.is_some());
        println!("throw={opening}, contact={contact:?}, first bite={first_bite:?}");
    }
    #[test]
    fn unscreened_catapult_lets_every_rooted_fighter_answer_even_across_rows() {
        let r = Rules::flat();
        for k in [Nut, Chomper, PotatoMine, FistRadish, Pea, StormIris, PrismLotus, ThornPod] {
            for (a, z) in [(1, 7), (7, 1), (4, 4)] {
                let mut b = field(&r, vec![Spawn::new(Catapult, 1, 5, z), Spawn::new(k, 1, 5, a)]);
                let home = b.units[1].pos;
                let mut volleys = 0;
                let mut answered = false;
                for _ in 0..480 {
                    for e in run(&r, &mut b, 1, Input::default()) {
                        if let Event::LobThrown { by: 0, from, .. } = e {
                            volleys += 1;
                            assert!(volleys <= 1 || from.within(home, mc(r.unit(k).range)), "{k:?}");
                        }
                        if let Event::Hit { by: 1, to: 0, .. } = e { answered = true; }
                    }
                    if answered || b.over { break; }
                }
                assert!(answered, "{k:?} {a}/{z} did not retaliate, {volleys} volleys at {:?}", b.units[0].pos);
                assert_eq!(b.units[1].pos, home);
            }
        }
    }
    #[test]
    fn advance_stops_at_the_longest_range_instead_of_approaching_the_front_guard() {
        use crate::board::COLS;
        let r = Rules::flat();
        for (row, other) in [(4, 4), (1, 7), (7, 1)] {
            let mut b = field(&r, vec![Spawn::new(Catapult, 1, COLS, row), Spawn::new(Nut, 1, 1, row),
                Spawn::new(MelonPult, 1, COLS, other), Spawn::new(MistBell, 1, 1, other)]);
            b.units[0].focus_n = 1;
            let melon = b.units[2].pos;
            assert_eq!(b.siege_advance(&r, 0), Some(2));
            for _ in 0..350 {
                if b.siege_advance(&r, 0).is_none() { break; }
                b.walk(&r, &mut vec![], &mut vec![]);
            }
            let stop = b.units[0].pos;
            let distance = stop.sub(melon).len();
            assert!((mc(8000)-5..=mc(8000)).contains(&distance), "{row}/{other}: {distance}");
            assert!(!stop.within(b.units[1].pos, mc(r.unit(Nut).range)));
            for _ in 0..30 { b.walk(&r, &mut vec![], &mut vec![]); }
            assert_eq!(stop, b.units[0].pos);
            b.units[2].life = Life::Dead;
            assert_eq!(b.siege_advance(&r, 0), Some(1));
        }
    }
    #[test]
    fn siege_engines_do_not_screen_one_another_and_advance_after_the_guard_falls() {
        let r = Rules::flat();
        let mut b = field(&r, vec![Spawn::new(Catapult, 1, 5, 1), Spawn::new(Catapult, 1, 5, 7), Spawn::new(Nut, 4, 5, 4), Spawn::new(Normal, 1, 2, 4)]);
        let home = b.units[0].pos;
        run(&r, &mut b, 50, Input::default());
        assert_eq!(b.units[0].pos, home);
        b.units[3].life = Life::Dead;
        let corner = b.units[1].pos;
        let ev = run(&r, &mut b, 60, Input::default());
        assert!(thrown(&ev).is_empty());
        assert!(b.units[0].pos.x < home.x && b.units[1].pos.x < corner.x);
        assert!(b.units[0].pos.y > home.y && b.units[1].pos.y < corner.y);
    }
    #[test]
    fn close_up_he_can_only_poke() {
        let r = Rules::flat();
        let mut b = field(&r, vec![Spawn::new(Catapult, 1, 5, 4), Spawn::new(Nut, 1, 1, 4)]);
        b.units[1].pos = b.units[0].pos.sub(V2::new(mc(COFFIN_CLOSE) - 10, 0));
        let ev = run(&r, &mut b, 40, Input::default());
        assert!(thrown(&ev).is_empty());
        assert!(ev.iter().any(|e| matches!(e, Event::Hit { by: 0, to: 1, cause: Cause::Melee, .. })));
    }
    #[test]
    fn five_stars_throw_two_at_once_at_two_enemies() {
        let r = Rules { ults: false, skills: false, ..Rules::flat() };
        let mut b = field(&r, vec![Spawn::new(Catapult, 5, 5, 4), Spawn::new(Sunflower, 5, 5, 4), Spawn::new(Sunflower, 5, 4, 4)]);
        let spots = [b.units[1].pos, b.units[2].pos];
        let ev = run(&r, &mut b, 30, Input::default());
        assert_eq!(thrown(&ev).iter().map(|x| x.0).collect::<Vec<_>>(), spots);
    }
    #[test]
    fn the_big_coffin_dazes_all_around_and_from_four_stars_on_somebody_climbs_out() {
        let r = Rules { ults: false, ..Rules::flat() };
        for star in 3..=5 {
            let mut b = field(&r, vec![Spawn::new(Catapult, star, 5, 4), Spawn::new(Nut, 5, 3, 4), Spawn::new(Nut, 5, 3, 5)]);
            b.units[0].energy = r.energy_full;
            let ev = run(&r, &mut b, 75, Input::default());
            for n in 1..=2 {
                assert!(ev.iter().any(|e| matches!(e, Event::Stunned { unit, .. } if *unit == n)), "{star} stars, {n}");
            }
            let guest = ev.iter().find_map(|e| if let Event::Joined { unit, .. } = e { Some(*unit) } else { None });
            assert_eq!(guest.is_some(), star >= 4);
            if let Some(g) = guest {
                assert!(b.units[g as usize].dreamt());
                assert!(ev.iter().any(|e| matches!(e, Event::Taunted { by, steps, .. } if *by == g && *steps == COFFIN_GRIP)));
            }
        }
    }
    #[test]
    fn the_ground_takes_half_of_a_coffin_and_a_full_mouth_nothing() {
        let r = Rules { ults: false, skills: false, ..Rules::flat() };
        // What the first coffin takes from the only plant, and whether it holds him.
        let first = |kind: Kind, chews: bool| {
            let mut b = field(&r, vec![Spawn::new(Catapult, 1, 5, 4), Spawn::new(kind, 3, 5, 4)]);
            if chews {
                b.units[1].focus_n = 90;
            }
            let ev = run(&r, &mut b, 60, Input::default());
            let hit = ev.iter().find_map(|e| if let Event::Hit { by: 0, to: 1, lost, cause: Cause::Lob, .. } = e { Some(*lost) } else { None }).unwrap();
            (hit, ev.iter().any(|e| matches!(e, Event::Stunned { unit: 1, .. })), b.units[1].buried())
        };
        let whole = first(Nut, false).0;
        assert_eq!(first(Chomper, false), (whole, true, false));
        assert_eq!(first(Chomper, true), (whole, true, false));
        let (lost, held, below) = first(PotatoMine, false);
        assert_eq!((lost, below), (whole / 2, true));
        assert!(!held, "nobody can be pinned in the ground");
    }
    #[test]
    fn nobody_climbs_out_into_a_crowd() {
        let r = Rules { ults: false, ..Rules::flat() };
        let mut units = vec![Spawn::new(Catapult, 4, 5, 4), Spawn::new(Nut, 5, 3, 4)];
        units.extend((0..DREAM_CROWD as u8 - 1).map(|n| Spawn::new(Catapult, 1, 4 - n / 5, n % 5 + 1)));
        let mut b = field(&r, units);
        b.units[0].energy = r.energy_full;
        assert!(!run(&r, &mut b, 75, Input::default()).iter().any(|e| matches!(e, Event::Joined { .. })));
    }
    #[test]
    fn the_ultimate_lays_a_line_through_the_light_faster_and_faster_and_ends_with_a_giant() {
        assert!(ZIP_AT.windows(3).all(|w| w[2] - w[1] <= w[1] - w[0]) && ZIP_AT[ZIP_AT.len() - 1] < ZIP_LAST);
        let r = Rules::flat();
        let mut b = field(&r, vec![Spawn::new(Catapult, 5, 5, 4), Spawn::new(Nut, 5, 3, 4), Spawn::new(Nut, 5, 5, 4)]);
        b.units[0].ult = 1;
        let aim = b.units[1].pos;
        let ev = run(&r, &mut b, r.ult_intro + ZIP_LAST + ZIP_FLIGHT[1] + 6, Input::light(aim));
        let at = ev.iter().position(|e| matches!(e, Event::UltStart { unit: 0, .. })).unwrap();
        let all = thrown(&ev[at..]);
        assert_eq!(all.len(), ZIP_AT.len() + 1);
        assert_eq!(all[ZIP_AT.len()].0, aim);
        assert!(all[..ZIP_AT.len()].windows(2).all(|w| w[1].0.x < w[0].0.x) && all.iter().all(|x| x.0.x >= 0 && x.0.y == aim.y));
        assert!(all[ZIP_AT.len()].1 > all[0].1 && ev.iter().any(|e| matches!(e, Event::UltEnd { unit: 0, .. })));
        let hurt = |n: usize| b.units[n].taken;
        assert!(hurt(1) > 0 && hurt(2) > 0);
    }
}
