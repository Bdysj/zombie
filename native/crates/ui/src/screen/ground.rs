//! Marks on the ground: where something may go, whom it will strike, who strikes it first, the line to hold.
//! Colours and shapes keep one meaning each: broad gold = I strike; thin pale red = strikes me; red dashes =
//! comes from below; cold white = nobody guards this row; red stones = they get in here.
use super::Screen;
use crate::desk::{fits, row_z};
use crate::foresight::Answer;
use crate::types::*;
use bevy::prelude::*;
use play::{Session, cell_ground, field::Body, scenery::tower_at, to_ground};
use sim::{Kind, Side, board::{Cell, COLS, LINE_X, ROWS}, data::{BEAM_REACH, BED_REACH, BELL_AHEAD, BELL_BLOWS, MOLE_HALF, ROLL_REACH, TUB_REACH}, game::Phase as Stage, preview::{Area, Blow}};
use stage::{actor::{self, Actor, STAR_SIZE}, look::{CELL, Look}, pointer::Pointer, quads::{Decals, Layer}, roster::Roster};

const fn ink(r: f32, g: f32, b: f32, a: f32) -> LinearRgba {
    LinearRgba::new(r, g, b, a)
}
const GOLD: LinearRgba = ink(1.0, 0.66, 0.16, 0.9);
const PALE: LinearRgba = ink(1.0, 0.86, 0.5, 0.9);
const THREAT: LinearRgba = ink(1.0, 0.27, 0.2, 0.9);
const HELP: LinearRgba = ink(0.27, 0.65, 0.12, 0.55);
const COLD: LinearRgba = ink(0.72, 0.8, 1.0, 0.95);

/// The character that follows the hand.
#[derive(Component)]
pub struct Ghost(Kind, u8);

fn held_kind(s: &Screen, session: &Session) -> Option<(Kind, u8)> {
    let me = &session.game.players[session.me.i()];
    if let Some(p) = s.seat.hands.picked() {
        return Some((p.kind, p.star));
    }
    match s.seat.hands.holding()? {
        Held::Card(i) => me.hand.get(i as usize).map(|k| (*k, me.level)),
        Held::Unit(u) => me.units.iter().find(|x| x.id as u16 == u).map(|x| (x.kind, x.star)),
        Held::Bench(i) => me.bench.get(i as usize).map(|x| (x.kind, x.star)),
        Held::Core => None,
    }
}

/// The one of mine whose place the thing in the hand would take right now.
pub fn ousted(s: &Screen, session: &Session) -> Option<sim::game::Fighter> {
    // Nobody makes room while the bench is full.
    if s.blocked == Some(Reason::Bench) { return None; }
    let me = &session.game.players[session.me.i()];
    let (h, Spot::Unit(id)) = s.seat.hands.trial()? else { return None };
    me.units.iter().find(|u| u.id as u16 == id && crate::desk::ousts(me, h)).copied()
}

/// The held character stands in the cell, leaning a little towards the mouse, or hangs from the pointer.
pub fn ghost(mut commands: Commands, s: Res<Screen>, session: Res<Session>, roster: Res<Roster>, pointer: Res<Pointer>, mut look: ResMut<Look>, mut ghosts: Query<(Entity, &Ghost, &mut Transform, &Actor)>, mut bodies: Query<(&Body, &Actor, &mut Transform), Without<Ghost>>) {
    let want = held_kind(&s, &session);
    let mut there = false;
    let out = ousted(&s, &session);
    for (e, g, mut t, a) in &mut ghosts {
        if want != Some((g.0, g.1)) {
            commands.entity(e).despawn();
            continue;
        }
        there = true;
        let mouse = pointer.ground.unwrap_or_default();
        let side = g.0.side();
        let (at, up) = match s.seat.hands.trial() {
            // From the trainer: into the free cell of its own half, out of sight over a panel.
            None if s.seat.hands.picked().is_some() => match s.over {
                Hit::Cell(c) if side == session.me => (cell_ground(c, side), 0.12),
                Hit::FoeCell(c) if side != session.me => (cell_ground(c, side), 0.12),
                _ if pointer.over_ui => (Vec2::new(0.0, 400.0), 0.0),
                _ => (mouse, 0.35),
            },
            Some((_, at @ Spot::Cell(c))) if s.seat.places.contains(&at) => { let c = cell_ground(c, session.me); (c + (mouse - c).clamp_length_max(0.25 * CELL), 0.12) }
            // Beside the one whose place he takes.
            _ if out.is_some() => (cell_ground(out.unwrap().cell, session.me) + Vec2::new(-0.62 * session.me.forward() as f32, 0.45), 0.12),
            // On the one it melts into the promised stars say enough.
            Some((_, Spot::Unit(_))) if !matches!(s.seat.hands.holding(), Some(Held::Unit(_))) => (Vec2::new(0.0, 400.0), 0.0),
            _ => (mouse, 0.35),
        };
        let turn = if side == Side::Plants { 1.0 } else { -1.0 } * std::f32::consts::FRAC_PI_2;
        *t = Transform::from_xyz(at.x, up, at.y).with_rotation(Quat::from_rotation_y(turn));
        look.units[a.slot.value as usize].tint = if s.blocked.is_some() { [0.55, 0.12, 0.1, 0.6] } else { [0.85, 0.92, 1.0, 0.32] };
    }
    if let (Some((k, star)), false) = (want, there) {
        let far = Transform::from_xyz(0.0, 0.0, 400.0);
        if let Some(e) = actor::spawn(&mut commands, &roster, &mut look, k.id(), star, far) {
            commands.entity(e).insert(Ghost(k, star));
        }
    }
    // Whoever the thing in the hand would raise lights up.
    if let Some(h @ (Held::Card(_) | Held::Core | Held::Bench(_))) = s.seat.hands.holding() {
        let me = &session.game.players[session.me.i()];
        let k = 0.4 + 0.2 * (s.time * 6.0).sin();
        for (b, a, _) in bodies.iter().filter(|x| x.0.side == session.me) {
            if me.units.iter().any(|u| u.id == b.id && fits(me, h, u)) { look.units[a.slot.value as usize].tint = [1.0, 0.82, 0.35, k]; }
        }
    }
    // Whoever would have to go is lifted off his cell.
    if let Some(u) = out && let Some((b, a, mut t)) = bodies.iter_mut().find(|x| x.0.side == session.me && x.0.id == u.id) {
        t.translation += Vec3::new(0.3 * session.me.forward() as f32, 0.5 + 0.05 * (s.time * 5.0).sin(), -0.15);
        look.units[a.slot.value as usize].tint = [0.75, 0.8, 1.0, 0.25];
        let _ = b;
    }
    // The place it was taken from fades.
    if let Some(Held::Unit(u)) = s.seat.hands.holding() {
        for (b, a, _) in &bodies {
            if b.side == session.me && b.id as u16 == u {
                let l = &mut look.units[a.slot.value as usize];
                (l.gray, l.tint) = (0.9, [0.1, 0.1, 0.16, 0.6]);
            }
        }
    }
}

/// Broad chevrons from the attacker that end in a bar at the body that stops them.
fn strike(l: &mut Layer, from: Vec2, to: Vec2, flow: f32, strong: f32) {
    let d = to - from;
    let (len, dir) = (d.length(), d.normalize_or_zero());
    let end = len - 0.6;
    let mut x = 0.55 + (flow * 0.9).fract() * 0.36;
    while x < end {
        l.arrow(from + dir * x, dir, 0.19, GOLD.with_alpha(strong * (0.35 + 0.55 * x / end.max(0.1))));
        x += 0.36;
    }
    if end > 0.3 {
        let side = dir.perp();
        let stop = from + dir * end;
        l.line(stop - side * 0.4, stop + side * 0.4, 0.09, 0.0, 0.0, PALE.with_alpha(strong), 0.0);
    }
    l.ring(to, 0.6, 0.07, PALE.with_alpha(strong));
}

/// Thin and red, arrowheads pointing at the one who will be struck.
fn threat(l: &mut Layer, from: Vec2, to: Vec2, first: bool, time: f32) {
    let d = to - from;
    let (len, dir) = (d.length(), d.normalize_or_zero());
    if len < 0.9 {
        return;
    }
    let c = THREAT.with_alpha(if first { 0.95 } else { 0.4 });
    let (a, b) = (from + dir * 0.45, to - dir * 0.55);
    l.line(a, b, if first { 0.05 } else { 0.03 }, 0.0, 0.0, c, time);
    let mut x = 0.5 + (time * 0.8).fract() * 0.7;
    while x < len - 0.7 {
        l.arrow(from + dir * x, dir, if first { 0.15 } else { 0.1 }, c);
        x += 0.7;
    }
    l.ring(from, 0.55, if first { 0.06 } else { 0.035 }, c);
}

/// Comes up from below: dashes along its row to the hole behind the victim.
fn burrow(l: &mut Layer, from: Vec2, hole: Vec2, c: LinearRgba, time: f32) {
    let low = Vec2::new(0.0, 0.42);
    l.line(from + low, Vec2::new(hole.x, from.y) + low, 0.08, 0.34, 0.8, c, time);
    l.ring(hole, 0.36, 0.06, c);
    for i in 0..7 {
        let d = Vec2::from_angle(i as f32 * 0.898);
        l.arrow(hole + d * 0.5, d, 0.08, c);
    }
}

struct Sight<'a> { a: &'a Answer, home: Vec<Vec2> }
impl<'a> Sight<'a> {
    fn new(a: &'a Answer, session: &Session, trial: Option<(Held, Spot)>) -> Sight<'a> {
        let me = &session.game.players[session.me.i()];
        let foe = &session.game.seen[session.me.foe().i()];
        let home = a.ids.iter().map(|id| {
            let own = me.units.iter().find(|u| u.id as u16 == *id);
            let put = |c: Cell| cell_ground(c, session.me);
            match trial {
                Some((Held::Unit(u), Spot::Cell(c))) if u == *id => put(c),
                Some((Held::Unit(u), Spot::Unit(o))) if u == *id => me.units.iter().find(|x| x.id as u16 == o).map_or(Vec2::ZERO, |x| put(x.cell)),
                Some((Held::Unit(u), Spot::Unit(o))) if o == *id => me.units.iter().find(|x| x.id as u16 == u).map_or(Vec2::ZERO, |x| put(x.cell)),
                Some((Held::Card(_) | Held::Bench(_), Spot::Cell(c))) if own.is_none() && *id < 1000 => put(c),
                Some((Held::Card(_) | Held::Bench(_), Spot::Unit(o))) if own.is_none() && *id < 1000 => me.units.iter().find(|x| x.id as u16 == o).map_or(Vec2::ZERO, |x| put(x.cell)),
                _ => own.map(|u| put(u.cell)).or(foe.iter().find(|u| crate::desk::foe_id(u.id) == *id).map(|u| cell_ground(u.cell, session.me.foe()))).unwrap_or_default(),
            }
        }).collect();
        Sight { a, home }
    }
    /// Which unit of the preview the hand is about.
    fn held(&self, session: &Session, trial: (Held, Spot)) -> Option<usize> {
        let me = &session.game.players[session.me.i()];
        let id = match trial {
            (Held::Unit(u), _) => u,
            (_, Spot::Unit(u)) if self.a.ids.contains(&u) => u,
            _ => return self.a.ids.iter().position(|id| *id < 1000 && me.units.iter().all(|u| u.id as u16 != *id)),
        };
        self.a.ids.iter().position(|x| *x == id)
    }
    fn blow(&self, l: &mut Layer, b: &Blow, mine: bool, first: bool, strong: f32, time: f32) {
        let (from, to) = (self.home[b.by as usize], self.home[b.to as usize]);
        if b.flank {
            let c = if mine { GOLD.with_alpha(strong) } else { THREAT.with_alpha(if first { 0.95 } else { 0.4 }) };
            burrow(l, from, to_ground(b.from), c, time);
        } else if mine {
            strike(l, from, to, time, strong);
        } else {
            threat(l, from, to, first, time);
        }
        if b.radius > 0 {
            l.ring(to_ground(b.at), b.radius as f32 / sim::CELL as f32 * CELL, 0.05, if mine { GOLD } else { THREAT });
        }
    }
}

pub fn marks(s: Res<Screen>, session: Res<Session>, pointer: Res<Pointer>, bodies: Query<&Body>, mut decals: ResMut<Decals>) {
    let g = &session.game;
    let (me, time) = (session.me, s.time);
    let d = &mut *decals;
    if g.phase == Stage::Plan {
        places(d, &s, &session);
    }
    if let Some(p) = s.seat.hands.picked() {
        let (side, foe) = (p.kind.side(), session.me.foe());
        let c = match s.over { Hit::Cell(c) if side == session.me => Some(c), Hit::FoeCell(c) if side == foe => Some(c), _ => None };
        if let Some(c) = c {
            d.paint.cell(cell_ground(c, side), 1.19, 0.34, 0.055, ink(1.0, 0.87, 0.55, 0.95));
        }
    }
    // The line to hold is part of the garden. Here only what is special about a row: they get in, or they did.
    for row in 1..=ROWS {
        let z = row_z(row);
        let (red, gone) = (g.phase == Stage::Plan && s.red.contains_key(&row), s.broken[row as usize]);
        if !red && !gone {
            continue;
        }
        if red { footprints(d, &session, row, time); if !gone { continue; } }
        let x = to_ground(sim::V2::new(LINE_X, 0)).x;
        // Only light: the stones themselves stand there, and lie about once somebody has walked over them.
        let k = if gone { 0.16 } else { 0.75 };
        d.light.spot(Vec2::new(x, z), 0.8, ink(1.0, 0.12, 0.03, k));
        d.light.line(Vec2::new(x, z - 0.6), Vec2::new(x, z + 0.6), 0.34, 0.0, 0.0, ink(1.0, 0.1, 0.03, k), 0.0);
    }
    // The enemy closes somebody up in a bud: it goes through the whole field like the stroke of a bell.
    if let Some((cell, at)) = s.alarm && g.phase == Stage::Plan && let Some(t) = s.since(at, 1.2) {
        let from = cell_ground(cell, me.foe());
        for i in 0..3 {
            let k = t / 1.2 - i as f32 * 0.14;
            if k > 0.0 {
                d.light.ring(from, 0.6 + 6.0 * k, 0.13, ink(1.0, 0.25, 0.6, (1.0 - k) * 0.9));
            }
        }
    }
    // The ace stands on a gold crown.
    for b in &bodies {
        // Several may be of that kind: the best of them carries the light.
        let crowned = match b.unit {
            Some(n) => g.battle.as_ref().and_then(|x| x.units.get(n)).is_some_and(|u| u.ace && u.up()),
            None => session.visible(b.side).iter().filter(|u| u.kind == g.players[b.side.i()].deck.ace).max_by_key(|u| (u.star, u.bud, std::cmp::Reverse(u.id))).is_some_and(|u| u.id == b.id),
        };
        if crowned {
            let c = if g.phase == Stage::Plan && b.side != me { ink(0.5, 0.33, 0.12, 0.7) } else { ink(1.0, 0.5, 0.03, 1.0) };
            for i in 0..11 {
                let a = Vec2::from_angle(i as f32 / 11.0 * std::f32::consts::TAU);
                d.paint.arrow(b.ground + a * 0.6, a, 0.115, c);
            }
            d.paint.ring(b.ground, 0.53, 0.04, c);
        }
    }
    match g.phase {
        Stage::Plan => plan(d, &s, &session, time),
        Stage::Fight => fight(d, &s, &session, &pointer, time),
        _ => {}
    }
    if let Some(l) = s.line.as_ref().filter(|_| matches!(g.phase, Stage::Settle | Stage::Over)) {
        for c in &l.cells {
            let at = cell_ground(*c, me);
            d.light.spot(at, 0.8, ink(1.0, 0.25, 0.12, 0.45 + 0.15 * (time * 4.0).sin()));
            d.paint.cell(at, 1.19, 0.12, 0.05, PALE);
        }
    }
}

/// Where the thing in the hand may go. Drawn first, so that the stones and all lines lie on top.
fn places(d: &mut Decals, s: &Screen, session: &Session) {
    let me = &session.game.players[session.me.i()];
    let hands = &s.seat.hands;
    let trial = hands.trial();
    if let Some(h) = hands.holding() {
        if h != Held::Core {
            for c in s.seat.places.iter().filter_map(|p| if let Spot::Cell(c) = p { Some(*c) } else { None }) {
                let on = trial.is_some_and(|t| t.1 == Spot::Cell(c));
                if s.blocked.is_some() { continue; }
                d.paint.cell(cell_ground(c, session.me), 1.19, if on { 0.34 } else { 0.13 }, if on { 0.055 } else { 0.025 }, ink(1.0, 0.87, 0.55, if on { 0.95 } else { 0.45 }));
            }
        }
        if let Some(why) = s.blocked { blocked(d, s, session, why); }
        if let Some(u) = ousted(s, session) {
            // Two arrows round each other: in with this one, out with that one.
            let at = cell_ground(u.cell, session.me);
            d.paint.cell(at, 1.19, 0.2, 0.055, GOLD);
            for way in [-1.0, 1.0] {
                let on = |k: f32| at + Vec2::from_angle(k) * Vec2::new(0.95, 0.72) * way;
                for i in 0..6 { let (a, b) = (on(0.35 + 0.33 * i as f32), on(0.35 + 0.33 * (i + 1) as f32)); d.paint.line(a, b, 0.13, 0.0, 0.0, if way > 0.0 { PALE } else { GOLD }, 0.0); }
                d.paint.arrow(on(2.45), on(2.6) - on(2.3), 0.27, if way > 0.0 { PALE } else { GOLD });
            }
        }
        let beat = (s.time * 1.6).fract();
        for u in me.units.iter().filter(|u| fits(me, h, u)) {
            let at = cell_ground(u.cell, session.me);
            d.paint.ring(at, 0.68, 0.08, GOLD);
            d.light.spot(at, 0.9, GOLD.with_alpha(0.55));
            d.light.ring(at, 0.55 + 0.55 * beat, 0.08, GOLD.with_alpha(1.0 - beat));
            // A stream of light from the card to the one it will melt into, wherever it is let go.
            if let (Held::Card(_) | Held::Bench(_), Some(from)) = (h, s.point) && from.distance(at) > 0.5 {
                d.light.arc(from, at, 1.6, 0.2, 0.0, 0.0, GOLD.with_alpha(0.35), s.time);
                d.light.arc(from, at, 1.6, 0.1, 0.34, 1.8, PALE, s.time);
            }
        }
    }
}

/// It cannot stand anywhere now. No cell invites; the one under the hand is barred, and whatever is the cause moves: a
/// full team stamps its feet, the light trembles in the strip.
fn blocked(d: &mut Decals, s: &Screen, session: &Session, why: Reason) {
    let me = &session.game.players[session.me.i()];
    let beat = (s.time * 1.6).fract();
    let under = match (s.over, s.seat.hands.trial()) {
        (Hit::Cell(c), _) => Some(c),
        // He would need a seat on the bench, and there is none.
        (_, Some((_, Spot::Unit(id)))) if why == Reason::Bench => me.units.iter().find(|u| u.id as u16 == id).map(|u| u.cell),
        _ => None,
    };
    if let Some(c) = under {
        let at = cell_ground(c, session.me);
        let c = ink(0.95, 0.2, 0.12, 0.85);
        d.paint.cell(at, 1.19, 0.10, 0.05, c);
        for k in [-1.0, 1.0] { d.paint.line(at + Vec2::new(-0.3, -0.3 * k), at + Vec2::new(0.3, 0.3 * k), 0.12, 0.0, 0.0, c, 0.0); }
    }
    for u in me.units.iter().filter(|_| why == Reason::Full) {
        d.light.ring(cell_ground(u.cell, session.me), 0.5 + 0.35 * beat, 0.07, ink(1.0, 0.35, 0.2, 0.9 * (1.0 - beat)));
    }
}

/// Somebody walks in here: a trail of footprints comes along the row, over the stones and on to the first one behind them.
fn footprints(d: &mut Decals, session: &Session, row: u8, time: f32) {
    let z = row_z(row);
    // Bad for the plants, a chance for the zombies.
    let c = if session.me == Side::Plants { ink(1.0, 0.2, 0.08, 1.0) } else { ink(0.8, 0.5, 1.0, 1.0) };
    let (start, end) = (0.6 * CELL, -(COLS as f32 - 0.4) * CELL);
    let steps = (COLS as usize * 5 + 1) / 2;
    let walk = (time * 0.42 + row as f32 * 0.37).fract() * (steps as f32 + 5.0);
    for i in 0..steps {
        let age = walk - i as f32;
        if !(0.0..6.0).contains(&age) { continue; }
        let k = (1.0 - age / 6.0) * (age * 5.0).min(1.0);
        let side = if i % 2 == 0 { 0.17 } else { -0.17 };
        let at = Vec2::new(start + (end - start) * i as f32 / (steps - 1) as f32, z + side);
        let press = 1.0 + 0.5 * (1.0 - age * 4.0).max(0.0);
        d.paint.line(at + Vec2::new(0.09, 0.0), at - Vec2::new(0.05, 0.0), 0.19 * press, 0.0, 0.0, c.with_alpha(0.9 * k), 0.0);
        d.paint.disc(at + Vec2::new(0.23, 0.0), 0.085 * press, c.with_alpha(0.9 * k));
        d.light.spot(at, 0.32, c.with_alpha(0.35 * k));
    }
}

fn plan(d: &mut Decals, s: &Screen, session: &Session, time: f32) {
    let hands = &s.seat.hands;
    let forward = session.me.forward() as f32;
    for (row, at) in &s.gaps {
        // Twice within 0.9 seconds, before any line of a preview is there.
        let Some(t) = s.since(*at, 0.9) else { continue };
        let k = (t / 0.45 * std::f32::consts::PI).sin().abs();
        let z = row_z(*row);
        let edge = COLS as f32 * CELL;
        for i in 0..4 {
            d.paint.arrow(Vec2::new(-forward * (edge - 0.9 - i as f32 * 0.5), z), Vec2::new(-forward, 0.0), 0.2, COLD.with_alpha(k * (0.95 - 0.2 * i as f32)));
        }
        for side in [-1.0, 1.0] {
            let x = -forward * (edge - 0.35);
            d.paint.line(Vec2::new(x, z + side * 0.24), Vec2::new(x, z + side * 0.52), 0.1, 0.0, 0.0, COLD.with_alpha(k), 0.0);
        }
    }
    let trial = hands.trial();
    // Hold V: the first blow of everybody. With something in the hand: only what it is about.
    if s.rehearse.is_some() {
        if let Some(a) = s.seat.foresight.get(trial).filter(|a| a.preview.is_some()).or(s.seat.foresight.get(None)) {
            let sight = Sight::new(a, session, trial.filter(|t| s.seat.foresight.get(Some(*t)).is_some()));
            // The fallback board need not contain the card hovering over the field.
            // Use ownership recorded by that preview, not the live team size.
            for (i, u) in a.preview.iter().flat_map(|p| p.units.iter().enumerate()) {
                let mine = a.ids.get(i).is_some_and(|id| *id < crate::desk::foe_id(0));
                if let Some(b) = &u.first_hit {
                    sight.blow(if mine { &mut d.paint } else { &mut d.light }, b, mine, true, 0.9, time);
                }
            }
        }
        return;
    }
    let Some(trial) = trial.filter(|t| s.blocked.is_none() || matches!(t.1, Spot::Unit(_))) else { return };
    let Some(a) = s.seat.foresight.get(Some(trial)) else { return };
    let Some(p) = &a.preview else { return };
    let sight = Sight::new(a, session, Some(trial));
    let Some(i) = sight.held(session, trial) else { return };
    let (u, at) = (&p.units[i], sight.home[i]);
    for e in &u.effects {
        for c in &e.cells {
            let c = cell_ground(*c, session.me);
            match e.area {
                Area::Heal => d.paint.cell(c, 1.13, 0.5, 0.03, HELP),
                // Everyone who walks in here stops at its doors.
                Area::Intercept => {
                    d.paint.cell(c, 1.13, 0.3, 0.03, GOLD.with_alpha(0.5));
                    let x = c.x + forward * 0.66;
                    d.paint.line(Vec2::new(x, c.y - 0.55), Vec2::new(x, c.y + 0.55), 0.13, 0.0, 0.0, PALE, 0.0);
                }
            }
        }
        if e.area == Area::Heal {
            for f in &e.units {
                d.paint.arrow(sight.home[*f as usize] + Vec2::new(0.0, 0.62), Vec2::new(0.0, -1.0), 0.17, HELP.with_alpha(1.0));
            }
        }
    }
    for (n, b) in u.first_hit_by.iter().enumerate() {
        sight.blow(&mut d.light, b, false, n == 0, 1.0, time);
    }
    if let Some(b) = &u.first_hit {
        sight.blow(&mut d.paint, b, true, true, 0.95, time);
    }
    let (t, _) = tower_at(session.me.foe(), u.tower.0);
    let foot = Vec2::new(t.x, t.z);
    d.light.spot(foot, 1.9, ink(1.0, 0.72, 0.3, 0.42 + 0.12 * (time * 5.0).sin()));
    d.paint.ring(foot, 1.12, 0.07, GOLD.with_alpha(0.8));
    d.light.arc(at, Vec2::new(t.x, t.z), 2.6, 0.05, 0.3, 1.2, ink(1.0, 0.8, 0.45, 0.45), time);
}

fn fight(d: &mut Decals, s: &Screen, session: &Session, pointer: &Pointer, time: f32) {
    let Some(b) = &session.game.battle else { return };
    // The small point that the light runs after.
    if let Some(m) = s.point {
        d.light.spot(m, 0.17, ink(1.0, 0.93, 0.7, 1.0));
    }
    // The effective radius grows with the night and depends on the surviving side towers.
    // Follow the actual lamp, not its faster mouse target.
    let lamp = &b.lights[session.me.i()];
    if lamp.on() {
        let radius = lamp.radius as f32 / sim::CELL as f32 * CELL;
        d.paint.ring(session.light_at(session.me), radius, 0.035, super::halo::tint(session.me).with_alpha(0.48));
    }
    for (n, u) in b.units.iter().enumerate().filter(|(_, u)| u.up()) {
        let at = session.unit_at(n);
        if u.hp * 10 < u.max_hp * 3 {
            d.paint.ring(at, 0.58 * STAR_SIZE[u.star as usize - 1], 0.09, ink(1.0, 0.1, 0.07, 0.55 + 0.4 * (time * 12.6).sin()));
        }
        // Fills clockwise on the foot ring; whoever stands in the light fills visibly brighter. Of the enemy only
        // what is about to happen or what the player points at.
        // Full it stays and beats until it is used; what is in store for a second time runs round outside.
        let store = u.energy as f32 / session.rules.energy_full as f32;
        let part = store.min(1.0);
        let shown = u.side == session.me || part > 0.8 || s.over == Hit::Unit(n as u16);
        if u.star >= 3 && part > 0.0 && shown {
            let c = match (u.side == session.me, u.lit) { (true, true) => ink(0.45, 0.95, 1.0, 1.0), (true, false) => ink(0.1, 0.5, 0.85, 0.95), (false, _) => ink(0.75, 0.3, 1.0, 0.95) };
            let (r, wide) = (0.42 * STAR_SIZE[u.star as usize - 1] * 1.16, if u.lit { 0.085 } else { 0.06 });
            let beat = 0.5 + 0.5 * (time * 6.0).sin();
            d.paint.dial(at, r, wide + if part >= 1.0 { 0.03 * beat } else { 0.0 }, part, c);
            if part >= 1.0 { d.light.ring(at, r + 0.03, 0.16, c.with_alpha(0.25 + 0.45 * beat)); }
            if store > 1.0 { d.paint.dial(at, r + 0.17, 0.075, store - 1.0, c); }
        }
    }
    // My light points at somebody: a sight closes around him, not around the light, whose middle may well be one of
    // mine. Grey when nobody can reach him. The longer it holds him, the closer and hotter. The enemy's light on one of
    // mine shows the same in the colour of the enemy.
    for by in [session.me.foe(), session.me] {
    let side = by.i();
    if let Some(n) = b.pointed.get(side).map(|n| *n as usize).filter(|n| *n < b.units.len() && b.lights[side].on()) {
        let heard = b.sights(&session.rules, n as u16).iter().any(|x| x.reach);
        let hot = super::burn::part(session, &b.units[n]);
        let c = if heard { super::burn::heat(by, session.me, hot) } else { ink(0.35, 0.35, 0.42, 0.9) };
        // Snaps shut within 0.15 seconds.
        let shut = if by == session.me { 1.0 - s.since(s.named_at, 0.15).map_or(1.0, |t| t / 0.15) } else { 0.0 };
        let (at, r) = (session.unit_at(n), (1.12 - 0.42 * hot) * STAR_SIZE[b.units[n].star as usize - 1] * (1.0 + 0.9 * shut));
        d.paint.ring(at, r, 0.08 + 0.05 * hot, c);
        if heard { d.light.ring(at, r, 0.3, c.with_alpha(0.55 * hot * hot)); }
        for i in 0..4 {
            // Half a turn on the way, so that it can be seen working.
            let a = Vec2::from_angle((i as f32 + 2.0 * hot) * std::f32::consts::FRAC_PI_2);
            d.paint.line(at + a * (r - 0.24), at + a * (r + 0.26), 0.15, 0.0, 0.0, c, 0.0);
        }
    }
    }
    // How long the main light has held the same one: a dial round him that closes when the side lights come. On a friend it is
    // the only mark, in the colour of his side; on an enemy it runs round the sight.
    for by in [session.me.foe(), session.me] {
        let i = by.i();
        let Some(u) = b.units.get(b.held[i] as usize).filter(|u| u.up() && b.lights[i].on() && b.locked[i] > 6) else { continue };
        let at = session.unit_at(b.held[i] as usize);
        let k = ((b.locked[i] as f32 + session.blend - 1.0) / session.rules.lock_steps.max(1) as f32).clamp(0.0, 1.0);
        let friend = u.side == by;
        let c = if friend { super::halo::tint(by) } else { super::burn::heat(by, session.me, 0.25 + 0.35 * k) };
        let r = if friend { 0.95 } else { 1.34 - 0.42 * k } * STAR_SIZE[u.star as usize - 1];
        let mine = if by == session.me { 1.0 } else { 0.7 };
        d.paint.ring(at, r, 0.05, ink(0.02, 0.02, 0.05, 0.45 * mine));
        d.paint.dial(at, r, if k >= 1.0 { 0.11 } else { 0.08 }, k, c.with_alpha(0.95 * mine));
        if k >= 1.0 { d.light.ring(at, r, 0.26, c.with_alpha((0.3 + 0.12 * (time * 5.0).sin()) * mine)); }
    }
    // Everyone who heard it: a gold line to the target that is gone again at once, cut short where a body is in the way.
    for c in &s.calls {
        let k = 1.0 - (time - c.at) / super::feedback::CALL_TIME;
        if k <= 0.0 {
            continue;
        }
        let (from, to) = (session.unit_at(c.from as usize), session.unit_at(c.blocked.unwrap_or(c.to) as usize));
        let way = (to - from).normalize_or_zero();
        d.light.streak(from + way * 0.3, to - way * if c.blocked.is_some() { 0.6 } else { 0.1 }, 0.15, ink(1.0, 0.72, 0.2, k));
        if c.blocked.is_some() {
            d.light.spot(to, 0.8, ink(1.0, 0.8, 0.4, k));
        }
    }
    // My ultimate goes where the light points: whoever is near the mouse, else the spot itself, as the rules see it.
    if let (Some(u), Some(m)) = (b.ult_of(session.me), pointer.ground) {
        let n = u.by as usize;
        let at = session.unit_at(n);
        let to = u.trail.first().map_or(m, |p| b.units.iter().position(|f| f.side != session.me && f.up() && f.pos == *p).map_or(to_ground(*p), |f| session.unit_at(f)));
        let way = (to - at).normalize_or_zero();
        let whole = sim::battle::ult_length(b.units[n].kind).unwrap_or(1) + session.rules.ult_intro;
        let left = 1.0 - (u.t as f32 / whole as f32).clamp(0.0, 1.0);
        d.paint.ring(m, 0.5, 0.15, ink(0.02, 0.02, 0.05, 0.6));
        d.paint.dial(m, 0.5, 0.1, left, if left < 0.2 { ink(1.0, 0.1, 0.05, 1.0) } else { GOLD });
        let beat = 1.0 + 0.04 * (time * 8.0).sin();
        let mut spot = |at: Vec2, reach: i32| { let r = reach as f32 / 1000.0 * CELL * beat; d.light.disc(at, r, ink(1.0, 0.72, 0.25, 0.14)); d.paint.ring(at, r, 0.07, GOLD); };
        let reach = sim::board::BOARD_REACH as f32 * CELL / sim::CELL as f32;
        match b.units[n].kind {
            Kind::StitchDoc => spot(at, sim::tactics::talent_radius(Kind::StitchDoc, Some(&session.rules))),
            k if k.talented() => spot(to, sim::tactics::talent_radius(k, Some(&session.rules))),
            Kind::Pea => d.light.sector(at, reach, way, 0.05, ink(1.0, 0.75, 0.25, 0.3)),
            Kind::Charger => if u.fly_left <= 0 { route(&mut d.paint, &play::sling_path(at, at - way * 3.0 * CELL), time) },
            Kind::Newspaper => d.light.sector(at, reach, way, 0.09, ink(1.0, 0.45, 0.12, 0.3)),
            Kind::Gargantuar => spot(at + way * BELL_AHEAD as f32 / 1000.0 * CELL, BELL_BLOWS[1].reach),
            Kind::Buckethead => spot(to, TUB_REACH),
            Kind::Sunflower => spot(to, BEAM_REACH),
            Kind::MelonPult => spot(to, 1500),
            Kind::LanternBerry => spot(to, sim::data::RAIN_RADIUS),
            Kind::MothCatcher => spot(to, sim::data::NET_RADIUS),
            Kind::PrismLotus => d.light.sector(at, reach, way, 0.065, ink(0.38, 0.92, 1.0, 0.25)),
            Kind::ThornPod => spot(to, 1550),
            Kind::MistBell => spot(to, 1900),
            Kind::LanternGuard => spot(to, 1750),
            Kind::FrostSmith => spot(to, 1600),
            Kind::BellRunner => spot(to, 1200),
            Kind::StormIris => spot(to, 1350),
            Kind::FistRadish => spot(to, 1050),
            Kind::DrumZombie => spot(to, 1900),
            Kind::SickleZombie => spot(to, 1650),
            // the line itself is drawn with his coffins, see play/src/fx/zombies.rs
            Kind::Catapult => spot(to, 2200),
            Kind::Frost => spot(to, 1600),
            Kind::PotatoMine => spot(to, 1500),
            Kind::Chomper => d.light.sector(at, sim::data::GAPE_REACH as f32 / 1000.0 * CELL, way, 0.70, ink(1.0, 0.45, 0.2, 0.22)),
            k => {
                spot(to, match k { Kind::Nut => ROLL_REACH, Kind::Digger => MOLE_HALF, _ => BED_REACH });
                if at.distance(to) > 0.8 { route(&mut d.paint, &[at, to], time); }
            }
        }
    }
}

/// A way with corners: chevrons all along, a ring where it bounces and where it ends.
fn route(l: &mut Layer, way: &[Vec2], time: f32) {
    let mut x = 0.55 + (time * 0.9).fract() * 0.4;
    for (i, p) in way.windows(2).enumerate() {
        let (len, dir) = (p[0].distance(p[1]), (p[1] - p[0]).normalize_or_zero());
        while x < len {
            l.arrow(p[0] + dir * x, dir, 0.2, GOLD);
            x += 0.4;
        }
        x -= len;
        let last = i + 2 == way.len();
        l.ring(p[1], if last { 0.6 } else { 0.2 }, 0.07, PALE);
    }
}
