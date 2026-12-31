//! One running match: ticks the rules 30 times a second, takes orders, reports what happened.
//! The interface and the field read `Session`; only this crate changes it.
pub mod bot;
pub mod field;
pub mod fx;
pub mod lan;
pub mod merge;
pub mod scenery;
pub use sim;
use bevy::prelude::*;
use sim::{Input, Rules, Side, V2, battle::Battle, bots::planner::Bot as Mind, data::Kind, game::{Cmd, Deck, Deny, Fighter, Match, MatchEvent, Mode, Phase, Toy}};
use stage::{look::CELL, pointer::{Flow, Pointer}};

pub const STEP: f32 = 1.0 / 30.0;

/// Ask for something. The answer is a changed `Session`, or `Refused` with the reason.
#[derive(Message, Clone, Copy, Debug)]
pub enum Order {
    /** A planning command of the player. */ Plan(Cmd), /** The toy box. */ Toy(Toy),
    Pause(bool), /** One step while paused. */ StepOnce, /** 0.1 to 3 */ Speed(f32),
    /** Back to the plan as it was when the player last said ready. */ Rewind, /** The player goes on with the other side; the match stays. */ SwitchSide,
    /** A new match; the player takes this side. */ Restart(Side),
}
#[derive(Message, Clone, Copy, Debug)]
pub struct Refused(pub Order, pub Deny);
#[derive(Message, Clone, Copy, Debug)]
pub struct Happened(pub MatchEvent);

/// Present only in the 3D workbench. Increment to discard old corpses, animations and projectiles.
#[derive(Resource,Default)]
pub struct LabEpoch(pub u64);

#[derive(Resource)]
pub struct Session {
    pub rules: Rules, pub game: Match,
    transitions: Vec<MatchEvent>,
    /** The side this player controls. */ pub me: Side,
    /** Who plays the other side; also the own side with `--auto`. */ pub computer: [Option<bot::Bot>; 2],
    pub speed: f32, pub paused: bool,
    /** 0 to 1: how far the picture is between the last two steps. */ pub blend: f32,
    /** Positions of the units of the fight one step ago. */ pub before: Vec<V2>, /** and of the lights */ pub lights_before: [V2; 2], /** and of the lights of the side towers */ pub beams_before: [[V2; 2]; 2],
    /** Steps since the match began. */ pub ticks: u64,
    /** Any cheat was used. */ pub cheated: bool,
    /** Set by the interface to replace the plain mouse, for example while aiming a skill. */ pub steer: Option<Input>,
    /** How far the field draws each unit of the fight away from its place in the rules, so that bodies chest to chest can be told apart. Metres. */ pub drawn: Vec<Vec2>,
    /** Films only: the own light goes here whoever holds it, the computer included. Rules units. */ pub force_aim: Option<V2>,
    seed: u64, clock: f32, one: bool, before_fight: Option<Vec<u8>>, aim: Option<V2>, down: bool,
}

/// Half the board, in cells.
const HALF: Vec2 = Vec2::new(sim::board::COLS as f32, sim::board::ROWS as f32 / 2.0);
/// Metres on the ground to rule units and back. Going in, this is the only place where a float becomes an integer.
pub fn to_rules(g: Vec2) -> V2 { let c = g / CELL + HALF; let u = sim::CELL as f32; V2::new(((c.x * u) as i32).clamp(0, sim::board::WIDTH), ((c.y * u) as i32).clamp(0, sim::board::HEIGHT)) }
pub fn to_ground(p: V2) -> Vec2 { let [x, y] = p.to_cells(); (Vec2::new(x, y) - HALF) * CELL }
pub fn cell_ground(c: sim::Cell, side: Side) -> Vec2 { to_ground(c.center(side)) }
/// Zero-based screen coordinates (`Pointer::cell`) to a one-based cell on `side`.
pub fn cell_of(side: Side, column: usize, row: usize) -> Option<sim::Cell> {
    let half = sim::board::COLS as usize;
    if column >= 2 * half || row >= sim::board::ROWS as usize { return None; }
    let col = match side {
        Side::Plants if column < half => half - column,
        Side::Zombies if column >= half => column - half + 1,
        _ => return None,
    };
    Some(sim::Cell::new(col as u8, row as u8 + 1))
}

pub fn small_decks() -> [Deck; 2] {
    Deck::garden(Kind::Pea, Kind::Charger)
}

// Read and validate once. Offline sessions, previews and hosted rooms use these immutable
// rules; a LAN guest borrows the host's for one match.
static PROFILE: std::sync::OnceLock<Rules> = std::sync::OnceLock::new();

fn read_profile(folder: &std::path::Path) -> Result<Rules, String> {
    let path = folder.join("garden.json");
    match std::fs::read_to_string(path) {
        Ok(text) => sim::tactics::Config::parse(text.trim_start_matches('\u{feff}'))?.rules(),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            let mut cfg = sim::tactics::Config::factory();
            match std::fs::read_to_string(folder.join("balance.txt")) {
                Ok(text) => cfg.balance = text,
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
                Err(e) => return Err(e.to_string()),
            }
            cfg.rules()
        }
        Err(e) => Err(e.to_string()),
    }
}

pub fn configure_garden(folder: &std::path::Path) -> Result<(), String> {
    let rules = read_profile(folder)?;
    PROFILE.set(rules).map_err(|_| "战斗配置已经载入，请重启游戏".to_owned())
}

fn session_rules() -> Rules { PROFILE.get().cloned().unwrap_or_default() }

fn fingerprint(rules: &Rules) -> u64 {
    sim::codec::hash(format!("{} {rules:?}", env!("CARGO_PKG_VERSION")).as_bytes())
}

pub fn save_stem() -> String {
    format!("match-workshop-{:016x}", fingerprint(&session_rules()))
}

impl Session {
    pub fn new(seed: u64, me: Side, auto: bool, out: &mut Vec<MatchEvent>) -> Session {
        let mut computer = [None, None]; computer[me.foe().i()] = Some(bot::Bot::new(Mind::Thinker, seed ^ 0x9E37, auto)); if auto { computer[me.i()] = Some(bot::Bot::new(Mind::Thinker, seed ^ 0x51F1, auto)); }
        Self::start(session_rules(), seed, me, Mode::COMPUTER, computer, out)
    }
    fn start(rules: Rules, seed: u64, me: Side, mode: Mode, computer: [Option<bot::Bot>; 2], out: &mut Vec<MatchEvent>) -> Session {
        let game = Match::new(&rules, seed, small_decks(), mode, out);
        Session { rules, game, me, computer, transitions: vec![], speed: 1.0, paused: false, blend: 1.0, before: vec![], lights_before: [V2::default(); 2], beams_before: [[V2::default(); 2]; 2], ticks: 0, cheated: false, steer: None, drawn: vec![], force_aim: None, seed, clock: 0.0, one: false, before_fight: None, aim: None, down: false }
    }
    /// The whole session in bytes, to go on after a restart. Belongs to one version of the rules.
    pub fn save(&self) -> Vec<u8> {
        let mut v = Self::mark(); v.extend([self.me.i() as u8, self.cheated as u8]); v.extend(self.seed.to_le_bytes()); v.extend(self.ticks.to_le_bytes());
        for part in [Some(self.game.save()), self.before_fight.clone()] { let p = part.unwrap_or_default(); v.extend((p.len() as u32).to_le_bytes()); v.extend(p); } v
    }
    /// Numbers of the rules as a fingerprint: a save from other numbers is not used.
    fn mark() -> Vec<u8> {
        let mut v = b"NIGHT10".to_vec();
        v.extend(fingerprint(&session_rules()).to_le_bytes());
        v
    }
    pub fn restore(&mut self, bytes: &[u8]) -> bool {
        let m = Self::mark(); let Some(b) = bytes.strip_prefix(&m[..]) else { return false }; if b.len() < 22 { return false; }
        let long = |at: usize| u64::from_le_bytes(b[at..at + 8].try_into().unwrap()); let part = |at: usize| -> Option<&[u8]> { let n = u32::from_le_bytes(b.get(at..at + 4)?.try_into().ok()?) as usize; b.get(at + 4..at + 4 + n) };
        let Some(g) = part(18) else { return false }; let Some(game) = Match::load(g) else { return false }; if game.mode.online || game.phase == Phase::Over { return false; }
        self.before_fight = part(22 + g.len()).filter(|p| !p.is_empty()).map(<[u8]>::to_vec); let me = if b[0] == 0 { Side::Plants } else { Side::Zombies }; if me != self.me { self.computer.swap(0, 1); self.me = me; }
        self.cheated = b[1] != 0; self.seed = long(2); self.ticks = long(10); self.game = game; self.before.clear(); self.clock = 0.0; for c in self.computer.iter_mut().flatten() { c.forget(); } true
    }
    pub fn phase(&self) -> Phase { self.game.phase }
    pub fn battle(&self) -> Option<&Battle> { self.game.battle.as_ref().filter(|_| matches!(self.game.phase, Phase::Fight | Phase::Settle | Phase::Over)) }
    /// Layout of one side as this player may see it now. The hand and tonight's changes of the enemy stay hidden while planning.
    pub fn visible(&self, side: Side) -> &[Fighter] { if side != self.me && self.game.phase == Phase::Plan { &self.game.seen[side.i()] } else { &self.game.players[side.i()].units } }
    /// Where a unit of the fight is drawn, in metres: its smooth place in the rules plus the field's push apart.
    /// Everything painted on or over a unit uses this, so a sight or a line lands on the body the player sees.
    pub fn unit_at(&self, n: usize) -> Vec2 { self.rule_at(n) + self.drawn.get(n).copied().unwrap_or(Vec2::ZERO) }
    /// Smooth position of a unit of the fight in the rules, in metres.
    pub fn rule_at(&self, n: usize) -> Vec2 { let Some(b) = &self.game.battle else { return Vec2::ZERO }; let now = to_ground(b.units[n].pos); self.before.get(n).map_or(now, |p| to_ground(*p).lerp(now, self.blend)) }
    pub fn light_at(&self, side: Side) -> Vec2 { let Some(b) = &self.game.battle else { return Vec2::ZERO }; let at = to_ground(self.lights_before[side.i()]).lerp(to_ground(b.lights[side.i()].pos), self.blend);
        // On somebody, the light stands where his body is drawn; it slides over as it closes in.
        let n = b.held[side.i()] as usize; if n >= b.units.len() { return at; } let near = (1.0 - self.rule_at(n).distance(at) / 0.6).clamp(0.0, 1.0); at + self.drawn.get(n).copied().unwrap_or(Vec2::ZERO) * near }
    /// Smooth place of the light of a side tower, upper 0 or lower 1.
    pub fn beam_at(&self, side: Side, n: usize) -> Vec2 { let Some(b) = &self.game.battle else { return Vec2::ZERO }; to_ground(self.beams_before[side.i()][n]).lerp(to_ground(b.beams[side.i()][n].pos), self.blend) }
    pub fn step_part(&self) -> f32 { self.blend }

    fn hand(&self) -> Input { self.steer.unwrap_or(Input { mouse: self.aim, down: self.down, ..Input::default() }) }

    fn tick(&mut self, out: &mut Vec<MatchEvent>) {
        for i in 0..2 { if let Some(mut b) = self.computer[i].take() { b.plan(self, Side::BOTH[i], out); self.computer[i] = Some(b); } }
        let mut input = [Input::default(); 2]; input[self.me.i()] = self.hand();
        if self.game.phase == Phase::Fight && let Some(b) = &self.game.battle {
            for (i, hand) in input.iter_mut().enumerate() {
                if let Some(c) = &self.computer[i] { *hand = c.hand(&self.rules, b, Side::BOTH[i]); }
            }
        }
        if let Some(p) = self.force_aim { input[self.me.i()].mouse = Some(p); }
        self.simulate(input, out);
    }

    fn simulate(&mut self, input: [Input; 2], out: &mut Vec<MatchEvent>) {
        if matches!(self.game.phase, Phase::Fight | Phase::Settle | Phase::Over) { self.remember_positions(); }
        let was = self.game.phase;
        self.game.step(&self.rules, &input, out); self.ticks += 1;
        if was != Phase::Fight && self.game.phase == Phase::Fight && let Some(b) = &mut self.game.battle {
            // the light starts where the mouse already is
            for (i, hand) in input.iter().enumerate() {
                let aim = if self.game.mode.online { hand.mouse } else { self.aim };
                if let Some(c) = &self.computer[i] { c.start(b, Side::BOTH[i]); }
                else if let Some(p) = aim { b.lights[i].pos = p; b.aims[i] = p; }
            }
            self.remember_positions();
        }
    }

    /// Replay has no visual clock. Retain only lifetime transitions which would
    /// otherwise leave a corpse standing, an ultimate looping or the next night
    /// wearing the previous night’s broken wall. Never repeat attacks or floats.
    fn remember_transitions(&mut self, missed: Vec<MatchEvent>) {
        use sim::Event::*;
        self.transitions.extend(missed.into_iter().filter(|e| matches!(e,
            MatchEvent::NightBegins { .. } | MatchEvent::NightEnds { .. } | MatchEvent::Over { .. }
            | MatchEvent::Revealed | MatchEvent::Fight(Death { .. } | Fall { .. } | Rise { .. }
                | Removed { .. } | LineCrossed { .. } | End { .. } | CastBroken { .. } | UltEnd { .. })
        )));
    }

    fn remember_positions(&mut self) {
        let Some(b) = &self.game.battle else { return };
        self.before.clear();
        self.before.extend(b.units.iter().map(|u| u.pos));
        self.lights_before = [b.lights[0].pos, b.lights[1].pos];
        self.beams_before = b.beams.map(|x| x.map(|x| x.pos));
    }
}

fn orders(mut s: ResMut<Session>, mut lan: ResMut<lan::Lan>, mut inbox: MessageReader<Order>, mut out: MessageWriter<Happened>, mut no: MessageWriter<Refused>) {
    for o in inbox.read() {
        if !matches!(lan.status(), lan::LanStatus::Idle) {
            if !lan.queue(*o) { no.write(Refused(*o, Deny::NotNow)); }
            continue;
        }
        let mut ev = Vec::new(); let s = &mut *s;
        match *o {
            Order::Plan(c) => { let was = (c == Cmd::Ready && s.game.phase == Phase::Plan).then(|| s.game.save()); match s.game.command(&s.rules, s.me, c, &mut ev) { Ok(_) => if was.is_some() { s.before_fight = was; }, Err(e) => { no.write(Refused(*o, e)); } } }
            Order::Toy(t) => match s.game.toy(&s.rules, t, &mut ev) { Ok(()) => s.cheated = true, Err(e) => { no.write(Refused(*o, e)); } },
            Order::Pause(p) => s.paused = p, Order::StepOnce => s.one = true, Order::Speed(x) => s.speed = x.clamp(0.1, 3.0),
            Order::Rewind => if let Some(m) = s.before_fight.as_deref().and_then(Match::load) { s.game = m; s.game.toyed = true; s.before.clear(); s.clock = 0.0; s.cheated = true; for c in s.computer.iter_mut().flatten() { c.forget(); } },
            Order::SwitchSide => { s.me = s.me.foe(); s.computer.swap(0, 1); s.cheated = true; s.game.toyed = true; for c in s.computer.iter_mut().flatten() { c.forget(); } }
            Order::Restart(me) => { let auto = s.computer[s.me.i()].is_some(); let seed = s.seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1); *s = Session::new(seed, me, auto, &mut ev); }
        }
        for e in ev { out.write(Happened(e)); }
    }
}

fn advance(mut s: ResMut<Session>, mut lan: ResMut<lan::Lan>, mut no: MessageWriter<Refused>, time: Res<Time<Real>>, pointer: Res<Pointer>, mouse: Res<ButtonInput<MouseButton>>, mut out: MessageWriter<Happened>) {
    let s = &mut *s; s.aim = pointer.ground.map(to_rules); s.down = mouse.pressed(MouseButton::Left) && !pointer.over_ui;
    let mut ev = Vec::new();
    if !matches!(lan.status(), lan::LanStatus::Idle) {
        let mut refused = Vec::new();
        lan.advance(s, time.delta_secs(), &mut ev, &mut refused);
        if matches!(lan.status(), lan::LanStatus::Playing) { ev.append(&mut s.transitions); }
        for r in refused { no.write(r); }
    } else if s.paused { if std::mem::take(&mut s.one) { s.tick(&mut ev); } s.blend = 1.0; }
    else {
        // after a hitch the match slows down for a moment instead of jumping
        s.clock += time.delta_secs().min(0.1) * s.speed;
        while s.clock >= STEP { s.clock -= STEP; s.tick(&mut ev); }
        s.blend = s.clock / STEP;
    }
    for e in ev { out.write(Happened(e)); }
}

pub struct PlayPlugin { pub seed: u64, pub me: Side, pub auto: bool }
impl Plugin for PlayPlugin {
    fn build(&self, app: &mut App) {
        let mut ev = Vec::new(); let s = Session::new(self.seed, self.me, self.auto, &mut ev);
        app.insert_resource(s).init_resource::<lan::Lan>().add_message::<lan::LanRequest>()
            .add_message::<Order>().add_message::<Refused>().add_message::<Happened>().add_systems(Update, (lan::requests, orders, advance).chain().in_set(Flow::Rules));
        for e in ev { app.world_mut().write_message(Happened(e)); }
    }
}

/// The way of a slingshot on the ground, bounces included: from where it stands, pulled back to `mouse`. Metres.
pub fn sling_path(at: Vec2, mouse: Vec2) -> Vec<Vec2> { let pull = (at - mouse) / CELL; let far = pull.length().min(3.0); if far <= 0.2 { return vec![at]; } fly_path(at, pull.normalize_or_zero(), 8.0 * far / 3.0 * CELL) }
/// A straight flight of `left` metres that bounces off the edges of the board.
pub fn fly_path(at: Vec2, dir: Vec2, mut left: f32) -> Vec<Vec2> {
    let half = HALF * CELL; let (mut p, mut d, mut out) = (at, dir, vec![at]);
    while left > 0.01 && out.len() < 8 && d != Vec2::ZERO {
        let to = |p: f32, d: f32, h: f32| if d > 1e-4 { (h - p) / d } else if d < -1e-4 { (-h - p) / d } else { f32::MAX }; let (x, y) = (to(p.x, d.x, half.x).max(0.0), to(p.y, d.y, half.y).max(0.0)); let run = x.min(y).min(left);
        p += d * run; left -= run; out.push(p); if left <= 0.01 { break; } if x <= y { d.x = -d.x; } if y <= x { d.y = -d.y; }
    }
    out
}

#[cfg(test)]
mod garden_cards {
    use super::*;

    #[test]
    fn published_rules_bind_save_and_lan_to_every_effect() {
        let cfg = sim::tactics::Config::factory();
        let sig = fingerprint(&cfg.rules().unwrap());
        let mut diff = cfg.clone();
        diff.statuses[0].duration += 1;
        assert_ne!(sig, fingerprint(&diff.rules().unwrap()));
        let mut diff = cfg.clone();
        diff.bonds[0].enabled = !diff.bonds[0].enabled;
        assert_ne!(sig, fingerprint(&diff.rules().unwrap()));
        let mut diff = cfg;
        diff.units[0].atk += 1;
        assert_ne!(sig, fingerprint(&diff.rules().unwrap()));
    }

    #[test]
    fn silent_catchup_keeps_lifetimes_not_old_attacks_and_numbers() {
        use sim::Event;
        let mut s = Session::new(7, Side::Zombies, false, &mut vec![]);
        let down = MatchEvent::Fight(Event::Death { unit: 0, by: Some(1), at: V2::default() });
        let next = MatchEvent::NightBegins { night: 2 };
        s.remember_transitions(vec![MatchEvent::Fight(Event::AttackStart { unit: 1, target: Some(0), hit_in: 2 }),
            MatchEvent::Fight(Event::Heal { by: 1, to: 1, amount: 5 }), down]);
        s.remember_transitions(vec![next]);
        assert_eq!(s.transitions, [down, next]);
    }

    #[test]
    fn every_square_matches_the_pointer_rig_and_rule_space() {
        use sim::board::{COLS, ROWS, WIDTH, HEIGHT};
        assert_eq!((COLS, ROWS), (7, 7));
        for side in Side::BOTH {
            for cell in sim::Cell::all() {
                let x = if side == Side::Plants { COLS - cell.col } else { COLS + cell.col - 1 };
                let (x, y) = (x as usize, (cell.row - 1) as usize);
                assert_eq!(cell_of(side, x, y), Some(cell));
                assert_eq!(cell_of(side.foe(), x, y), None);
                let ground = cell_ground(cell, side);
                let at = stage::rig::cell(x as f32, y as f32);
                assert!(ground.distance(Vec2::new(at.x, at.z)) < 1e-5);
                assert!(to_rules(ground).within(cell.center(side), 2));
            }
            assert_eq!(cell_of(side, 2 * COLS as usize, 0), None);
            assert_eq!(cell_of(side, COLS as usize - 1 + side.i(), ROWS as usize), None);
            assert_eq!(cell_of(side, usize::MAX, usize::MAX), None);
        }
        assert_eq!(to_rules(Vec2::splat(-100.0)), V2::default());
        assert_eq!(to_rules(Vec2::splat(100.0)), V2::new(WIDTH, HEIGHT));
    }

    #[test]
    fn light_reaches_the_farthest_cells_and_grows_with_the_night() {
        let mut s = Session::new(1, Side::Plants, false, &mut vec![]);
        let mut setup = s.game.setup();
        setup.night = 8;
        setup.units = vec![sim::Spawn::new(Kind::Pea, 3, 7, 1), sim::Spawn::new(Kind::Normal, 3, 7, 7)];
        s.game.battle = Some(Battle::new(&s.rules, &setup));
        s.remember_positions();
        let b = s.game.battle.as_ref().unwrap();
        for side in Side::BOTH {
            let i = side.i();
            assert_eq!(s.light_at(side), cell_ground(setup.units[i].cell, side));
            assert_eq!(b.lights[i].radius, sim::fx::mc(s.rules.light_radius_at(8, 2)));
            for tower in 0..2 {
                assert_eq!(b.beams[i][tower].radius, sim::fx::mc(s.rules.beam_radius_at(8)));
                assert_eq!(s.beam_at(side, tower), to_ground(b.beams[i][tower].pos));
            }
        }
    }

    #[test]
    fn default_decks_draw_and_field_the_new_cards() {
        let cards = [Kind::LanternBerry, Kind::MothCatcher, Kind::StormIris, Kind::FistRadish, Kind::DrumZombie, Kind::SickleZombie,
            Kind::PrismLotus, Kind::ThornPod, Kind::MistBell, Kind::LanternGuard, Kind::FrostSmith, Kind::BellRunner,
            Kind::ChronoBloom, Kind::SnareVine, Kind::HiveTree, Kind::MirrorOrchid, Kind::VoidCap,
            Kind::StitchDoc, Kind::SwapMage, Kind::PuppetMaster, Kind::BlastEngineer, Kind::DirgeBard];
        let mut seen = vec![false; cards.len()];
        for seed in 1..=18 {
            let mut ev = vec![];
            let mut s = Session::new(seed, Side::Plants, true, &mut ev);
            for kind in cards {
                let side = kind.side();
                let bag = &s.game.players[side.i()].deck.bag;
                assert_eq!(bag.len(), 36);
                assert_eq!(bag.iter().filter(|k| **k == kind).count(), 2);
                assert!(bag.iter().all(|k| k.side() == side));
            }
            // Seed 2 takes 30,862 ticks across 20 nights. Bound each night instead,
            // as in the two-peer test, so a stalled fight fails at the offending seed.
            let mut night = s.game.night;
            let mut started = s.ticks;
            while s.phase() != Phase::Over {
                if s.game.night != night {
                    assert_eq!(s.game.night, night + 1);
                    night = s.game.night;
                    started = s.ticks;
                }
                assert!(night <= s.rules.last_night && s.ticks - started < 5_000,
                    "seed {seed}, night {night}, phase {:?}", s.phase());
                ev.clear();
                s.tick(&mut ev);
                if let Some(b) = s.battle() {
                    for event in &ev {
                        if let MatchEvent::Fight(sim::Event::AttackStart { unit, .. }) = event {
                            if let Some(i) = cards.iter().position(|k| *k == b.units[*unit as usize].kind) { seen[i] = true; }
                        }
                    }
                }
            }
            if seen.iter().all(|b| *b) { break; }
        }
        for (kind, used) in cards.into_iter().zip(seen) { assert!(used, "never attacked: {kind:?}"); }
    }
}
