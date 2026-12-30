//! Steering of ultimates. `stand_in` plays for somebody who does nothing: it aims at the nearest enemy half a second
//! late and never looks for a line. `medium` and `good` are hands for computer opponents and for tests.

use crate::battle::{Battle, Input, Ult, Unit};
use crate::board::{Side, HEIGHT, WIDTH};
use crate::data::{Kind, BEAM_REACH, BELL_AHEAD, BELL_BLOWS, TUB_REACH};
use crate::fx::{mc, sweep, CELL, V2};

/// Looks at the board only every third of a second, as a hand would.
const PACE: i32 = 10;

/// How late the stand-in is, in steps.
const LAG: usize = 15;

/// Notes where the nearest enemy is; for the sunflower the friend worst off, as long as somebody needs her.
pub fn watch(b: &Battle, side: Side, u: &mut Ult) {
    let me = b.units[u.by as usize].pos;
    let near = b.units.iter().enumerate().filter(|(_, f)| f.side != side && f.up()).min_by_key(|(n, f)| (f.pos.dist2(me), *n)).map(|(_, f)| f.pos);
    let hurt = || b.units.iter().enumerate().filter(|(_, f)| f.side == side && f.up() && missing(f) >= 50).max_by_key(|(n, f)| (missing(f), std::cmp::Reverse(*n))).map(|(_, f)| f.pos);
    let near = match b.units[u.by as usize].kind {
        Kind::MistBell | Kind::ChronoBloom | Kind::MirrorOrchid => hurt().or(Some(me)),
        Kind::StitchDoc => Some(me),
        Kind::Sunflower => hurt().or(near),
        _ => near,
    };
    if let Some(p) = near.or(u.trail.last().copied()) {
        u.trail.push(p);
    }
    if u.trail.len() > LAG {
        u.trail.remove(0);
    }
}

/// Lost life in permille.
fn missing(f: &Unit) -> i64 {
    1000 - f.hp.max(0) as i64 * 1000 / f.max_hp.max(1) as i64
}

pub fn stand_in(b: &Battle, side: Side, u: &Ult) -> Input {
    let me = &b.units[u.by as usize];
    let Some(p) = u.trail.first().copied() else { return Input::default() };
    let hold = |m: V2, down: bool| Input { mouse: Some(m), down, ..Input::default() };
    match me.kind {
        Kind::Chomper | Kind::Pea | Kind::MelonPult | Kind::Gargantuar | Kind::Sunflower | Kind::PotatoMine | Kind::Newspaper | Kind::Catapult | Kind::LanternBerry | Kind::MothCatcher | Kind::StormIris | Kind::FistRadish | Kind::DrumZombie | Kind::SickleZombie => hold(p, true),
        k if k.trio() || k.talented() => hold(p, true),
        // One tap every half second.
        Kind::Frost => hold(p, u.t % 16 < 8),
        Kind::Charger => {
            let way = p.sub(me.pos);
            let way = if way == V2::default() { V2::new(side.forward(), 0) } else { way };
            hold(me.pos.add(way.with_len(-3 * CELL)), u.t % (PACE + 15) < PACE + 12)
        }
        Kind::Buckethead => shaker(u, p, 11),
        Kind::Nut | Kind::Digger | Kind::Normal => hold(through(me.pos, p, side), true),
        _ => Input::default(),
    }
}

/// A point beyond `at`, so that the rolling walnut does not brake in front of him.
fn through(me: V2, at: V2, side: Side) -> V2 {
    let way = if at == me { V2::new(side.forward(), 0) } else { at.sub(me) };
    let to = at.add(way.with_len(CELL * 3 / 2));
    V2::new(to.x.clamp(0, WIDTH), to.y.clamp(0, HEIGHT))
}

/// Holds the tub over `at`; once it is down, shakes it to and fro every `pace` steps.
fn shaker(u: &Ult, at: V2, pace: i32) -> Input {
    let side = if u.fly_left / pace % 2 == 0 { 700 } else { -700 };
    Input { mouse: Some(if u.fly_left > 0 { u.fly.add(V2::new(mc(side), 0)) } else { at }), down: true, ..Input::default() }
}

/// Use the real radius for a match. Diagnostic stand-ins only know the board.
pub(super) fn talent_aim(b: &Battle, me: &Unit, rules: Option<&crate::Rules>) -> Option<V2> {
    let k = me.kind;
    if k == Kind::StitchDoc { return Some(me.pos); }
    let friendly = matches!(k, Kind::ChronoBloom | Kind::MirrorOrchid);
    let pool = || b.units.iter().filter(|f| f.up() && (f.side == me.side) == friendly);
    let radius = mc(crate::tactics::talent_radius(k, rules));
    let value = |p: V2| pool().filter(|f| f.pos.within(p, radius)).map(|f| match k {
        Kind::ChronoBloom => 1 + missing(f),
        Kind::PuppetMaster | Kind::SwapMage => i64::from(f.star),
        _ => 1,
    }).sum::<i64>();
    pool().max_by_key(|f| (value(f.pos), if friendly { missing(f) } else { 0 }, -me.pos.dist2(f.pos)))
        .map(|f| f.pos)
}

/// A practised hand: always the line that meets most enemies, the weakest first; the slingshot off the edges too.
pub fn good(b: &Battle, side: Side, u: &Ult) -> Input {
    let me = &b.units[u.by as usize];
    let foes = || b.units.iter().filter(|f| f.side != side && f.up());
    let hold = |m: V2, down: bool| Input { mouse: Some(m), down, ..Input::default() };
    match me.kind {
        k if k.talented() => talent_aim(b, me, None).map_or(Input::default(), |p| hold(p, true)),
        Kind::Pea | Kind::PrismLotus => {
            let value = |d: V2| foes().filter(|f| sweep(me.pos, d.with_len(12 * CELL), f.pos, CELL * 2 / 5).is_some()).map(|f| 1000 + 1000 - (f.hp as i64 * 1000 / f.max_hp.max(1) as i64)).sum::<i64>();
            let best = foes().map(|f| f.pos.sub(me.pos)).filter(|d| *d != V2::default()).max_by_key(|d| (value(*d), -d.len2(), d.x, d.y));
            best.map_or(Input::default(), |d| hold(me.pos.add(d), true))
        }
        // The line on which a blade cuts most of them, the weakest first.
        Kind::Newspaper => {
            let value = |d: V2| foes().filter(|f| sweep(me.pos, d.with_len(12 * CELL), f.pos, CELL * 7 / 10).is_some()).map(|f| 1000 + missing(f)).sum::<i64>();
            foes().map(|f| f.pos.sub(me.pos)).filter(|d| *d != V2::default()).max_by_key(|d| (value(*d), -d.len2(), d.x, d.y)).map_or(Input::default(), |d| hold(me.pos.add(d), true))
        }
        // Count enemies inside the actual impact radius.
        Kind::MelonPult | Kind::LanternBerry | Kind::MothCatcher | Kind::StormIris | Kind::FistRadish | Kind::DrumZombie | Kind::SickleZombie | Kind::ThornPod | Kind::LanternGuard | Kind::FrostSmith | Kind::BellRunner => {
            let radius = mc(match me.kind {
                Kind::LanternBerry => crate::data::RAIN_RADIUS,
                Kind::MothCatcher => crate::data::NET_RADIUS,
                Kind::StormIris => 2400, Kind::FistRadish => 1050,
                Kind::DrumZombie => 1900, Kind::SickleZombie => 1650,
                Kind::ThornPod => 1550, Kind::LanternGuard => 1750,
                Kind::FrostSmith => 1600, Kind::BellRunner => 1200,
                _ => 1500,
            });
            foes().map(|f| f.pos).max_by_key(|p| (foes().filter(|f| f.pos.within(*p, radius)).count(), -me.pos.dist2(*p))).map_or(Input::default(), |p| hold(p, true))
        }
        // The line of coffins that meets most of them; the last one counts twice.
        Kind::Catapult => {
            let value = |p: V2| {
                let [a, z] = Battle::coffin_line(me.pos, p);
                foes().filter(|f| sweep(a, z.sub(a), f.pos, CELL * 9 / 10).is_some()).count() + foes().filter(|f| f.pos.within(p, CELL * 3 / 2)).count()
            };
            foes().map(|f| f.pos).max_by_key(|p| (value(*p), -me.pos.dist2(*p), p.x, p.y)).map_or(Input::default(), |p| hold(p, true))
        }
        Kind::Charger => {
            // Sixty-four directions, followed over the edges.
            let count = |d: V2| {
                let (mut p, mut v) = (me.pos, d.with_len(CELL / 3));
                let mut met: Vec<usize> = Vec::new();
                for _ in 0..24 {
                    p = p.add(v);
                    if p.x < 0 || p.x > WIDTH {
                        v.x = -v.x;
                    }
                    if p.y < 0 || p.y > HEIGHT {
                        v.y = -v.y;
                    }
                    met.extend(b.units.iter().enumerate().filter(|(n, f)| f.side != side && f.up() && f.pos.within(p, CELL * 9 / 10) && !met.contains(n)).map(|(n, _)| n).collect::<Vec<_>>());
                }
                met.len()
            };
            let ring = (0..64).map(|k| {
                // Points around a square: integers only.
                let (s, t) = (k / 16, (k % 16) * 1000 - 8000);
                [V2::new(8000, t), V2::new(-t, 8000), V2::new(-8000, -t), V2::new(t, -8000)][s as usize]
            });
            let best = ring.max_by_key(|d| (count(*d), d.x * side.forward(), d.y)).unwrap_or(V2::new(side.forward(), 0));
            hold(me.pos.add(best.with_len(-3 * CELL)), u.t % (PACE + 8) < PACE + 5)
        }
        // Whoever has most friends around him, the weakest of equals.
        Kind::Frost => foes().max_by_key(|f| (foes().filter(|o| o.pos.within(f.pos, mc(1600))).count(), std::cmp::Reverse(f.hp), f.pos.x, f.pos.y)).map_or(Input::default(), |f| hold(f.pos, u.t % 12 < 6)),
        Kind::Gargantuar => bell_spot(b, side, u).map_or(Input::default(), |m| hold(m, true)),
        // Whoever has not just been hit and has most friends around him.
        Kind::Nut | Kind::Digger | Kind::Normal => {
            let fresh = |n: usize| !u.hit.iter().any(|x| x & 255 == n as u16);
            let all = b.units.iter().enumerate().filter(|(_, f)| f.side != side && f.up());
            all.max_by_key(|(n, f)| (fresh(*n), foes().filter(|o| o.pos.within(f.pos, mc(1500))).count(), -me.pos.dist2(f.pos), *n)).map_or(Input::default(), |(_, f)| hold(through(me.pos, f.pos, side), true))
        }
        // Where the light does most: wounds under it first, and enemies as well.
        Kind::MistBell => {
            let allies = || b.units.iter().filter(|f| f.side == side && f.up());
            let value = |p: V2| allies().filter(|f| f.pos.within(p, mc(1900))).map(|f| missing(f) + 1).sum::<i64>();
            allies().map(|f| f.pos).max_by_key(|p| (value(*p), -me.pos.dist2(*p))).map_or(Input::default(), |p| hold(p, true))
        }
        Kind::Sunflower => {
            let lit = |p: V2| b.units.iter().filter(move |f| f.up() && f.pos.within(p, mc(BEAM_REACH)));
            let value = |p: V2| lit(p).map(|f| if f.side == side { missing(f) } else { 300 }).sum::<i64>();
            let spots = b.units.iter().filter(|f| f.up()).map(|f| f.pos);
            spots.max_by_key(|p| (value(*p), -u.fly.dist2(*p), p.x, p.y)).map_or(Input::default(), |p| hold(p, true))
        }
        // Where the wave meets most of them, the strongest first.
        Kind::PotatoMine => foes().max_by_key(|p| (foes().filter(|f| f.pos.within(p.pos, 5 * CELL / 2)).count(), p.hp, p.pos.x, p.pos.y)).map_or(Input::default(), |f| hold(f.pos, true)),
        // The way in which he draws in most of them, the nearest of equals.
        Kind::Chomper => foes().map(|f| f.pos).filter(|p| *p != me.pos).max_by_key(|p| (b.drawn_in(side, me.pos, *p), -me.pos.dist2(*p), p.x, p.y)).map_or(Input::default(), |p| hold(p, true)),
        // Where most of them fit under the tub.
        Kind::Buckethead => foes().map(|f| f.pos).max_by_key(|p| (foes().filter(|f| f.pos.within(*p, mc(TUB_REACH))).count(), -me.pos.dist2(*p))).map_or(Input::default(), |p| shaker(u, p, 7)),
        _ => Input::default(),
    }
}

/// The enemy around whom the next blow of the bell meets most of them.
fn bell_spot(b: &Battle, side: Side, u: &Ult) -> Option<V2> {
    let me = b.units[u.by as usize].pos;
    let blow = BELL_BLOWS[(3 - u.tries).clamp(0, 2) as usize];
    let foes = || b.units.iter().filter(|f| f.side != side && f.up()).map(|f| f.pos);
    let met = |p: V2| {
        let spot = me.add(p.sub(me).with_len(mc(BELL_AHEAD)));
        foes().filter(|f| f.within(spot, mc(blow.reach + 400))).count()
    };
    foes().filter(|p| *p != me).max_by_key(|p| (met(*p), std::cmp::Reverse(me.dist2(*p)), p.x, p.y))
}

pub fn medium(b: &Battle, side: Side, u: &Ult) -> Input {
    let me = &b.units[u.by as usize];
    let foes = || b.units.iter().filter(|f| f.side != side && f.up());
    let hold = |m: V2, down: bool| Input { mouse: Some(m), down, ..Input::default() };
    match me.kind {
        Kind::Pea => {
            // Sweeps from one enemy to the next, nearest first, moving on every third of a second.
            let mut order: Vec<_> = foes().map(|f| (me.pos.dist2(f.pos), f.pos)).collect();
            order.sort_by_key(|x| (x.0, x.1.x, x.1.y));
            match order.get((u.t / PACE) as usize % order.len().max(1)) {
                Some((_, p)) => hold(*p, true),
                None => hold(me.pos.add(V2::new(side.forward() * CELL, 0)), false),
            }
        }
        Kind::MelonPult => foes().map(|f| f.pos).min_by_key(|p| me.pos.dist2(*p)).map_or(Input::default(), |p| hold(p, true)),
        Kind::Charger => {
            // Pulls for half a second, then lets go along the line that meets most enemies.
            let count = |d: V2| foes().filter(|f| sweep(me.pos, d.with_len(8 * CELL), f.pos, CELL * 9 / 10).is_some()).count();
            let best = foes().map(|f| f.pos.sub(me.pos)).filter(|d| *d != V2::default()).max_by_key(|d| (count(*d), -d.len2()));
            let back = best.unwrap_or(V2::new(side.forward(), 0)).with_len(-3 * CELL);
            hold(me.pos.add(back), u.t % (PACE + 15) < PACE + 12)
        }
        Kind::Frost => u.trail.last().map_or(Input::default(), |p| hold(*p, u.t % 16 < 8)),
        // Whoever is nearest right now.
        Kind::Chomper | Kind::Gargantuar | Kind::Sunflower | Kind::PotatoMine | Kind::Newspaper | Kind::Catapult | Kind::LanternBerry | Kind::MothCatcher | Kind::StormIris | Kind::FistRadish | Kind::DrumZombie | Kind::SickleZombie => u.trail.last().map_or(Input::default(), |p| hold(*p, true)),
        k if k.trio() || k.talented() => u.trail.last().map_or(Input::default(), |p| hold(*p, true)),
        Kind::Buckethead => u.trail.last().map_or(Input::default(), |p| shaker(u, *p, 9)),
        Kind::Nut | Kind::Digger | Kind::Normal => u.trail.last().map_or(Input::default(), |p| hold(through(me.pos, *p, side), true)),
        _ => Input::default(),
    }
}
